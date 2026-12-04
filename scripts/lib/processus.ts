// Lancement de processus pour la CI et le déploiement depuis le Mac (phase 9.2, D-01, D-05) : jamais de shell,
// un environnement donné explicitement (jamais fusionné avec process.env), un délai au-delà duquel le processus est
// tué, et une ligne de progression toutes les minutes sur stderr pour les étapes longues d'une machine chargée.
// Arrêt sur délai ou sur demande (quick 261204-ibm) : l'ARBRE complet des descendants est tué, y compris ceux qui ont
// changé de groupe ou de session (le webServer de Playwright et ses navigateurs sont lancés `detached`). Le relevé
// (ps) est fait AVANT le premier signal, tant que la parenté est connue ; SIGTERM à tout le relevé, puis SIGKILL aux
// survivants (même pid ET même date de départ) après le délai de grâce. Jamais un processus hors du relevé, jamais
// le processus courant ni ses ancêtres.
// N'importe que des modules node: (le processus qui tiendra la clé de déploiement l'importe aussi).
import { spawn, spawnSync, type StdioOptions } from 'node:child_process';

export interface Lancement {
  commande: string;
  args: string[];
  cwd: string;
  env: Record<string, string>;
  /** Texte écrit sur l'entrée standard du processus, puis fermée. Absent : entrée standard fermée. */
  entree?: string;
  delaiMs: number;
  libelle: string;
  /**
   * Sorties héritées (affichées en direct, jamais capturées) : garde la priorité sur `copier`, parce que
   * deploiement/agent.ts a besoin du terminal pour la phrase de passe.
   */
  heriter?: boolean;
  /**
   * Sorties capturées comme en pipe ET recopiées en direct sur process.stdout / process.stderr au fil des données :
   * pour les étapes longues dont Erwan lit la sortie et dont ci:local doit garder la sortie (quick 261203-jlz).
   */
  copier?: boolean;
  /**
   * Nouvelle session et nouveau groupe de processus (setsid) : le processus n'a plus de terminal de contrôle, les
   * signaux du terminal (Ctrl-C) ne l'atteignent pas, et tout son groupe est tué dès qu'il se termine, comme à
   * l'expiration du délai ou à l'arrêt demandé. Revue de la phase 9.2 : CR-01 (un descendant resté dans le groupe ne
   * survit pas à l'étape), WR-04 (un Ctrl-C ne coupe pas un appel au serveur en vol), WR-07 (pas de terminal de
   * contrôle pour la build). À la sortie du processus, les restes du groupe ET leurs descendants d'une autre session
   * sont tués (quick 261204-ibm). Seul y échappe le descendant d'un processus déjà sorti normalement, dont la parenté
   * est perdue (rattaché à launchd) : c'est un filet, pas une garantie. Sur délai ou arrêt, l'arbre complet est tué.
   */
  isole?: boolean;
  /** Arrêt demandé (WR-05, signal reçu avant l'activation) : le processus et l'arbre de ses descendants sont tués. */
  arret?: AbortSignal;
}

export interface Resultat {
  code: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  dureeMs: number;
  delaiDepasse: boolean;
}

export type Lanceur = (l: Lancement) => Promise<Resultat>;

/** Variables gardées de l'environnement du terminal : ni agent SSH, ni jeton, ni variable RTP_. */
const VARIABLES_GARDEES = ['PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'TMPDIR', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TERM'] as const;

/** Environnement de base d'un processus enfant : liste blanche, plus le fuseau de Paris et la télémétrie Astro coupée. */
export function envDeBase(source: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const env: Record<string, string> = {};
  for (const k of VARIABLES_GARDEES) {
    const v = source[k];
    if (typeof v === 'string') env[k] = v;
  }
  env.TZ = 'Europe/Paris';
  env.ASTRO_TELEMETRY_DISABLED = '1';
  return env;
}

/** Taille maximale gardée de chaque sortie capturée (la fin est gardée, c'est elle qu'on affiche en cas d'échec). */
const SORTIE_MAX = 4 * 1024 * 1024;
const PROGRESSION_MS = 60_000;
const GRACE_KILL_MS = 5_000;
/** Pas de l'attente entre SIGTERM et SIGKILL : la phase 2 part dès que tout le relevé est mort. */
const PAS_MS = 100;

/** Un processus vu par `ps` : la date de départ (lstart) distingue un pid réutilisé. */
export interface ProcessusVu {
  pid: number;
  ppid: number;
  pgid: number;
  debut: string;
}

/** Table des processus de la machine (`ps -A`), ou null si ps est illisible. Jamais de shell. */
export function lireProcessus(): ProcessusVu[] | null {
  const r = spawnSync('ps', ['-A', '-o', 'pid=,ppid=,pgid=,lstart='], {
    shell: false,
    encoding: 'utf8',
    timeout: 10_000,
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', LC_ALL: 'C' },
  });
  if (r.error !== undefined || r.status !== 0 || typeof r.stdout !== 'string' || r.stdout.trim() === '') return null;
  const table: ProcessusVu[] = [];
  for (const brute of r.stdout.split('\n')) {
    const m = /^(\d+)\s+(\d+)\s+(\d+)\s+(.+)$/.exec(brute.trim());
    if (m === null) continue;
    table.push({ pid: Number(m[1]), ppid: Number(m[2]), pgid: Number(m[3]), debut: (m[4] ?? '').trim() });
  }
  return table.length > 0 ? table : null;
}

export interface OptionsArbre {
  /** Groupe dont tous les membres sont aussi des graines (lancement isolé : pgid = pid de l'enfant). */
  groupe?: number;
  inclureRacine: boolean;
}

/** Le processus courant et la chaîne de ses ancêtres : jamais visés. */
function exclusDe(table: readonly ProcessusVu[]): Set<number> {
  const parPid = new Map(table.map((p) => [p.pid, p]));
  const exclus = new Set<number>([process.pid, process.ppid]);
  let courant = parPid.get(process.pid)?.ppid ?? process.ppid;
  while (courant > 1 && exclus.size <= table.length + 2) {
    exclus.add(courant);
    const suivant = parPid.get(courant)?.ppid;
    if (suivant === undefined || exclus.has(suivant)) break;
    courant = suivant;
  }
  return exclus;
}

/**
 * Fermeture jusqu'à point fixe : un processus entre si son parent est dans l'ensemble, ou si son groupe est mené par un
 * membre de l'ensemble (meneur : pgid === pid). Les exclus n'entrent jamais (et ne propagent donc rien), sauf les
 * graines elles-mêmes.
 *
 * Pourquoi l'inclusion par groupe mené reste sûre : un groupe ne contient que des processus de la même session que son
 * meneur, le meneur est un descendant relevé, et un pgid n'est pas réutilisé tant que le groupe a un membre. Elle
 * rattrape l'enfant d'un intermédiaire déjà mort (rattaché à launchd, parenté perdue) resté dans le groupe.
 */
function fermeture(table: readonly ProcessusVu[], graines: Iterable<number>, exclus: ReadonlySet<number>): Set<number> {
  const parPid = new Map(table.map((p) => [p.pid, p]));
  const ensemble = new Set<number>(graines);
  const meneurs = new Set<number>();
  for (const pid of ensemble) {
    const p = parPid.get(pid);
    if (p !== undefined && p.pgid === p.pid) meneurs.add(pid);
  }
  let change = true;
  while (change) {
    change = false;
    for (const p of table) {
      if (p.pid <= 1 || ensemble.has(p.pid) || exclus.has(p.pid)) continue;
      if (ensemble.has(p.ppid) || meneurs.has(p.pgid)) {
        ensemble.add(p.pid);
        if (p.pgid === p.pid) meneurs.add(p.pid);
        change = true;
      }
    }
  }
  return ensemble;
}

/**
 * Arbre des descendants de `racine` dans `table` (pure) : graines = la racine si elle est présente, plus, si `groupe`
 * est donné, tous les membres de ce groupe ; puis fermeture par parenté et par groupes menés. Jamais le processus
 * courant ni ses ancêtres, jamais les pid 0 et 1 ; une racine ancêtre du processus courant ne donne rien ; un groupe
 * qui contient le processus courant n'est pas pris comme graine.
 */
export function arbreDe(table: readonly ProcessusVu[], racine: number, options: OptionsArbre): ProcessusVu[] {
  const exclus = exclusDe(table);
  if (racine <= 1 || (exclus.has(racine) && racine !== process.pid)) return [];
  const graines = new Set<number>();
  if (table.some((p) => p.pid === racine)) graines.add(racine);
  const groupe = options.groupe;
  const groupeDeSoi = table.find((p) => p.pid === process.pid)?.pgid;
  if (groupe !== undefined && groupe > 1 && groupe !== groupeDeSoi) {
    for (const p of table) if (p.pgid === groupe && p.pid > 1 && !exclus.has(p.pid)) graines.add(p.pid);
  }
  const ensemble = fermeture(table, graines, exclus);
  return table.filter((p) => ensemble.has(p.pid) && p.pid > 1 && !exclus.has(p.pid) && (options.inclureRacine || p.pid !== racine));
}

/** Signal à un pid (ou à un groupe si négatif) ; ESRCH et EPERM ignorés. */
function envoyer(cible: number, signal: NodeJS.Signals): void {
  try {
    process.kill(cible, signal);
  } catch {
    // Déjà mort, ou pas à nous : rien à faire.
  }
}

function existe(cible: number): boolean {
  try {
    process.kill(cible, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** Le groupe peut-il être visé ? Jamais celui du processus courant. */
function groupeVisable(table: readonly ProcessusVu[] | null, groupe: number | undefined): groupe is number {
  if (groupe === undefined || groupe <= 1) return false;
  if (table === null) return true;
  return table.find((p) => p.pid === process.pid)?.pgid !== groupe;
}

interface Releve {
  table: ProcessusVu[] | null;
  membres: ProcessusVu[];
}

/** Phase 1 : relevé de l'arbre puis SIGTERM à chacun (et au groupe s'il est donné). */
function phaseTerm(racine: number, options: OptionsArbre): Releve {
  const table = lireProcessus();
  if (table === null) {
    process.stderr.write('relevé des processus impossible (ps) : seul le processus et son groupe sont arrêtés\n');
    if (groupeVisable(null, options.groupe)) envoyer(-options.groupe, 'SIGTERM');
    else if (options.inclureRacine) envoyer(racine, 'SIGTERM');
    return { table: null, membres: [] };
  }
  const membres = arbreDe(table, racine, options);
  for (const p of membres) envoyer(p.pid, 'SIGTERM');
  if (groupeVisable(table, options.groupe)) envoyer(-options.groupe, 'SIGTERM');
  return { table, membres };
}

/** Un membre du relevé (ou, sans relevé, la racine ou son groupe) est-il encore là ? Sans appel à ps. */
function encorePresent(releve: Releve, racine: number, options: OptionsArbre): boolean {
  if (releve.table === null) {
    if (groupeVisable(null, options.groupe)) return existe(-options.groupe);
    return options.inclureRacine && existe(racine);
  }
  return releve.membres.some((p) => existe(p.pid));
}

/**
 * Phase 2 : SIGKILL aux membres du relevé encore là avec la même date de départ (pid non réutilisé), à leurs
 * descendants actuels, et aux membres des groupes menés par un membre du relevé (sauf si le pid du meneur a été
 * réutilisé) ; puis au groupe s'il est donné.
 */
function phaseKill(racine: number, options: OptionsArbre, releve: Releve): void {
  if (releve.table === null) {
    if (groupeVisable(null, options.groupe)) envoyer(-options.groupe, 'SIGKILL');
    else if (options.inclureRacine) envoyer(racine, 'SIGKILL');
    return;
  }
  const table = lireProcessus();
  if (table === null) {
    for (const p of releve.membres) envoyer(p.pid, 'SIGKILL');
    if (groupeVisable(releve.table, options.groupe)) envoyer(-options.groupe, 'SIGKILL');
    return;
  }
  const parPid = new Map(table.map((p) => [p.pid, p]));
  const exclus = exclusDe(table);
  const graines = new Set<number>();
  for (const m of releve.membres) {
    const actuel = parPid.get(m.pid);
    if (actuel !== undefined && actuel.debut === m.debut) graines.add(m.pid);
    if (m.pgid !== m.pid) continue;
    if (actuel !== undefined && actuel.debut !== m.debut) continue; // pid du meneur réutilisé : groupe étranger
    for (const p of table) if (p.pgid === m.pid && p.pid > 1 && !exclus.has(p.pid)) graines.add(p.pid);
  }
  for (const pid of fermeture(table, graines, exclus)) {
    if (pid > 1 && !exclus.has(pid)) envoyer(pid, 'SIGKILL');
  }
  if (groupeVisable(table, options.groupe)) envoyer(-options.groupe, 'SIGKILL');
}

export interface OptionsArret extends OptionsArbre {
  graceMs: number;
}

/** Arrête l'arbre de `racine` : SIGTERM au relevé, puis SIGKILL aux survivants après `graceMs` au plus. */
export async function arreterArbre(racine: number, options: OptionsArret): Promise<void> {
  const releve = phaseTerm(racine, options);
  const limite = Date.now() + options.graceMs;
  while (Date.now() < limite && encorePresent(releve, racine, options)) await new Promise((r) => setTimeout(r, PAS_MS));
  phaseKill(racine, options, releve);
}

/**
 * Même chose, bloquant (Atomics.wait) : sert dans un gestionnaire de signal juste avant process.exit, quand plus
 * aucune boucle d'événements ne tournera.
 */
export function arreterArbreSync(racine: number, options: OptionsArret): void {
  const releve = phaseTerm(racine, options);
  const limite = Date.now() + options.graceMs;
  const veille = new Int32Array(new SharedArrayBuffer(4));
  while (Date.now() < limite && encorePresent(releve, racine, options)) Atomics.wait(veille, 0, 0, PAS_MS);
  phaseKill(racine, options, releve);
}

/** Filet CR-01 élargi : restes du groupe d'un processus sorti, et leurs descendants d'une autre session. */
function tuerRestesDuGroupe(pid: number): void {
  const table = lireProcessus();
  if (table !== null) for (const p of arbreDe(table, pid, { groupe: pid, inclureRacine: false })) envoyer(p.pid, 'SIGKILL');
  if (groupeVisable(table, pid)) envoyer(-pid, 'SIGKILL');
}

const garderFin = (texte: string): string => (texte.length > SORTIE_MAX ? texte.slice(texte.length - SORTIE_MAX) : texte);

export const lancer: Lanceur = (l) =>
  new Promise<Resultat>((resolve) => {
    const debut = Date.now();
    let stdout = '';
    let stderr = '';
    let delaiDepasse = false;
    let fini = false;
    if (l.arret?.aborted === true) {
      resolve({ code: null, signal: null, stdout: '', stderr: `${l.libelle} : arrêt demandé, non lancé\n`, dureeMs: 0, delaiDepasse: false });
      return;
    }
    const isole = l.isole === true;
    const sortie = l.heriter === true ? 'inherit' : 'pipe';
    const stdio: StdioOptions = [l.entree === undefined ? 'ignore' : 'pipe', sortie, sortie];
    const enfant = spawn(l.commande, l.args, { cwd: l.cwd, env: l.env, stdio, shell: false, detached: isole });

    const progression = setInterval(() => {
      const minutes = Math.round((Date.now() - debut) / 60_000);
      process.stderr.write(`… ${l.libelle} en cours depuis ${minutes} min\n`);
    }, PROGRESSION_MS);
    progression.unref();

    // Arrêt en deux phases, déclenché une seule fois. Le minuteur de la phase 2 n'est pas unref (sinon Node peut sortir
    // avant elle) et la fin du processus ne l'annule pas : la promesse n'est résolue qu'après la phase 2.
    let arretEnCours = false;
    let arretFini = false;
    let enAttente: { code: number | null; signal: NodeJS.Signals | null } | undefined;
    const arreter = (): void => {
      const racine = enfant.pid;
      if (arretEnCours || racine === undefined) return;
      arretEnCours = true;
      const options: OptionsArbre = { inclureRacine: true, ...(isole ? { groupe: racine } : {}) };
      const releve = phaseTerm(racine, options);
      const limite = Date.now() + GRACE_KILL_MS;
      const pas = (): void => {
        if (Date.now() < limite && encorePresent(releve, racine, options)) {
          setTimeout(pas, PAS_MS);
          return;
        }
        phaseKill(racine, options, releve);
        arretFini = true;
        if (enAttente !== undefined) resolve({ ...enAttente, stdout, stderr, dureeMs: Date.now() - debut, delaiDepasse });
      };
      setTimeout(pas, PAS_MS);
    };
    const minuteur = setTimeout(() => {
      delaiDepasse = true;
      arreter();
    }, l.delaiMs);
    const surArret = (): void => arreter();
    l.arret?.addEventListener('abort', surArret, { once: true });
    let attenteFermeture: NodeJS.Timeout | undefined;

    const terminer = (code: number | null, signal: NodeJS.Signals | null): void => {
      if (fini) return;
      fini = true;
      clearInterval(progression);
      clearTimeout(minuteur);
      if (attenteFermeture !== undefined) clearTimeout(attenteFermeture);
      l.arret?.removeEventListener('abort', surArret);
      if (arretEnCours && !arretFini) {
        enAttente = { code, signal };
        return;
      }
      resolve({ code, signal, stdout, stderr, dureeMs: Date.now() - debut, delaiDepasse });
    };

    enfant.stdout?.setEncoding('utf8');
    enfant.stderr?.setEncoding('utf8');
    const copier = l.copier === true && l.heriter !== true;
    enfant.stdout?.on('data', (d: string) => {
      stdout = garderFin(stdout + d);
      if (copier) process.stdout.write(d);
    });
    enfant.stderr?.on('data', (d: string) => {
      stderr = garderFin(stderr + d);
      if (copier) process.stderr.write(d);
    });
    enfant.on('error', (e: NodeJS.ErrnoException) => {
      const raison = e.code === 'ENOENT' ? `commande introuvable : ${l.commande} (ENOENT)` : `lancement impossible : ${e.message}`;
      stderr = garderFin(`${stderr}${raison}\n`);
      terminer(null, null);
    });
    enfant.on('close', (code, signal) => terminer(code, signal));
    if (isole) {
      enfant.on('exit', (code, signal) => {
        // CR-01 : ce qui reste du groupe ne survit pas au processus, ni les descendants de ces restes partis dans une
        // autre session (ex. le webServer d'un Playwright encore vivant, quick 261204-ibm). Un descendant sorti du
        // groupe qui garderait les sorties ouvertes ne bloque pas la fin : elles sont fermées après un délai de grâce.
        if (enfant.pid !== undefined) tuerRestesDuGroupe(enfant.pid);
        attenteFermeture = setTimeout(() => {
          enfant.stdout?.destroy();
          enfant.stderr?.destroy();
          terminer(code, signal);
        }, GRACE_KILL_MS);
      });
    }

    if (l.entree !== undefined && enfant.stdin) {
      enfant.stdin.on('error', () => {
        // Processus fermé avant d'avoir tout lu : son code de sortie dira ce qui s'est passé.
      });
      enfant.stdin.end(l.entree);
    }
  });
