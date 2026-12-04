// Ports des serveurs e2e (4173 pour m1, 4174 pour reel), vérifiés par scripts/e2e.ts avant le premier build
// (quick 261204-ibm). Constat du 2026-12-04 : le passage de l'automate a échoué en e2e sur « http://127.0.0.1:4173/ is
// already used » (et 4174) ; deux `node e2e/serveur.ts …/veille/auto/dist-e2e/m1` et `/reel` vivaient depuis 12 et
// 14 h, laissés par des `ci:local` tués par leur délai quand seul leur groupe était arrêté.
// Règle : seul un serveur e2e orphelin de CE worktree est arrêté (commande `node e2e/serveur.ts <dist> <port>`,
// dossier de travail égal à la racine, dist sous la racine, aucun Playwright vivant parmi ses ascendants). Jamais un
// processus étranger au worktree : échec immédiat avec un message qui nomme le port et le pid.
// N'importe que des modules node: et processus.ts.
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { arreterArbre } from './processus.ts';

export const MESSAGE_ETRANGER = 'processus étranger à ce worktree, non arrêté';
export const MESSAGE_EN_COURS = "serveur e2e d'une exécution Playwright en cours, non arrêté";

export interface Ecouteur {
  pid: number;
  commande: string;
  cwd: string | null;
  ppid: number;
  /**
   * Commandes des ascendants vivants (parent, puis grand-parent, quatre niveaux au plus, jusqu'à launchd exclu), une
   * par ligne : le webServer de Playwright passe par `/bin/sh -c`, le runner peut donc être le grand-parent. Null si le
   * processus est rattaché à launchd (ppid 1) ou si aucun ascendant n'est lisible.
   */
  commandeParent: string | null;
}

/** Le port est-il libre sur 127.0.0.1 ? Rejet sur toute autre erreur que EADDRINUSE. */
export function portLibre(port: number): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.once('error', (e: NodeJS.ErrnoException) => {
      if (e.code === 'EADDRINUSE') resolve(false);
      else reject(e);
    });
    s.once('listening', () => s.close(() => resolve(true)));
    s.listen({ port, host: '127.0.0.1', exclusive: true });
  });
}

const ENV_OUTILS = { PATH: `${process.env.PATH ?? '/usr/bin:/bin'}:/usr/sbin:/sbin`, LC_ALL: 'C' };

/** Outil système, jamais de shell : arguments en tableau, environnement minimal, délai. */
function outil(commande: string, args: string[]): string | null {
  const r = spawnSync(commande, args, { shell: false, encoding: 'utf8', timeout: 20_000, env: ENV_OUTILS });
  if (r.error !== undefined || typeof r.stdout !== 'string') return null;
  return r.stdout;
}

function commandeDe(pid: number): string | null {
  const s = outil('ps', ['-ww', '-o', 'command=', '-p', String(pid)])?.trim();
  return s === undefined || s === '' ? null : s;
}

function ppidDe(pid: number): number {
  const n = Number.parseInt(outil('ps', ['-o', 'ppid=', '-p', String(pid)])?.trim() ?? '', 10);
  return Number.isInteger(n) ? n : 0;
}

function cwdDe(pid: number): string | null {
  const s = outil('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn']);
  if (s === null) return null;
  const ligne = s.split('\n').find((l) => l.startsWith('n'));
  return ligne === undefined || ligne.length < 2 ? null : ligne.slice(1);
}

/** Pids qui écoutent en TCP sur le port (lsof ; code 1 si personne n'écoute). */
function pidsEcoutant(port: number): number[] {
  const s = outil('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fp']) ?? '';
  const pids = new Set<number>();
  for (const l of s.split('\n')) {
    const m = /^p(\d+)$/.exec(l.trim());
    if (m !== null) pids.add(Number(m[1]));
  }
  return [...pids];
}

function lireEcouteur(pid: number): Ecouteur {
  const ppid = ppidDe(pid);
  const ascendants: string[] = [];
  let courant = ppid;
  for (let i = 0; i < 4 && courant > 1; i++) {
    const c = commandeDe(courant);
    if (c === null) break;
    ascendants.push(c);
    courant = ppidDe(courant);
  }
  return { pid, commande: commandeDe(pid) ?? '', cwd: cwdDe(pid), ppid, commandeParent: ascendants.length > 0 ? ascendants.join('\n') : null };
}

/**
 * Classement pur d'un écouteur du port (racine déjà réelle : realpath fait par l'appelant). Orphelin seulement si tout
 * est vrai : exécutable `node` ; script `e2e/serveur.ts` (ou `<racine>/e2e/serveur.ts`) après d'éventuelles options ;
 * la ligne se termine par le port vérifié (après retrait d'un `--sans-entete-csp` final) ; dist non vide, résolu sous la
 * racine ; dossier de travail égal à la racine. Puis un ascendant vivant dont la commande contient `playwright` : en
 * cours. Tout le reste : étranger.
 */
export function classerEcouteur(e: Ecouteur, port: number, racine: string): { verdict: 'orphelin' | 'en_cours' | 'etranger'; motif: string } {
  const etranger = (motif: string): { verdict: 'etranger'; motif: string } => ({ verdict: 'etranger', motif });
  const commande = e.commande.trim();
  const premier = /^\S+/.exec(commande)?.[0] ?? '';
  if (path.basename(premier) !== 'node') return etranger('pas un serveur e2e');
  let reste = commande.slice(premier.length).trimStart();
  while (reste.startsWith('-')) reste = reste.replace(/^\S+\s*/, '');
  const script = ['e2e/serveur.ts ', `${racine}/e2e/serveur.ts `].find((s) => reste.startsWith(s));
  if (script === undefined) return etranger('pas un serveur e2e');
  reste = reste.slice(script.length).trimEnd();
  if (reste.endsWith(' --sans-entete-csp')) reste = reste.slice(0, -' --sans-entete-csp'.length).trimEnd();
  const fin = /\s(\d+)$/.exec(reste);
  if (fin === null) return etranger('pas un serveur e2e');
  if (fin[1] !== String(port)) return etranger('port différent');
  const dist = reste.slice(0, fin.index).trim();
  if (dist === '') return etranger('pas un serveur e2e');
  if (e.cwd === null || e.cwd !== racine) return etranger('dossier de travail différent');
  if (!path.resolve(e.cwd, dist).startsWith(racine + path.sep)) return etranger('dist hors du worktree');
  if (e.commandeParent !== null && e.commandeParent.includes('playwright')) return { verdict: 'en_cours', motif: 'Playwright vivant parmi les ascendants' };
  return { verdict: 'orphelin', motif: 'serveur e2e orphelin de ce worktree' };
}

const attendre = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * Pour chaque port : libre, rien ; pris par des serveurs e2e orphelins de ce worktree (tous), arrêtés puis port
 * revérifié (10 s au plus) ; pris par quoi que ce soit d'autre, aucun arrêt et échec. Chaque message passe par `ecrire`.
 */
export async function libererPortsE2e(ports: readonly number[], racine: string, ecrire: (l: string) => void = (l) => console.error(l)): Promise<{ ok: boolean; messages: string[] }> {
  const reelle = realpathSync(racine);
  const messages: string[] = [];
  const dire = (m: string): void => {
    messages.push(m);
    ecrire(m);
  };
  let ok = true;
  for (const port of ports) {
    if (await portLibre(port)) continue;
    const ecouteurs = pidsEcoutant(port).map(lireEcouteur);
    if (ecouteurs.length === 0) {
      dire(`e2e : port ${port} pris, processus introuvable par lsof : non arrêté`);
      ok = false;
      continue;
    }
    const classes = ecouteurs.map((e) => ({ e, c: classerEcouteur(e, port, reelle) }));
    const refus = classes.filter((x) => x.c.verdict !== 'orphelin');
    if (refus.length > 0) {
      for (const { e, c } of refus) dire(`e2e : port ${port} pris par le pid ${e.pid} (${e.commande}) : ${c.verdict === 'en_cours' ? MESSAGE_EN_COURS : MESSAGE_ETRANGER}`);
      ok = false;
      continue;
    }
    for (const { e } of classes) {
      await arreterArbre(e.pid, { inclureRacine: true, graceMs: 5_000 });
      dire(`e2e : serveur e2e orphelin de ce worktree arrêté (port ${port}, pid ${e.pid})`);
    }
    const limite = Date.now() + 10_000;
    let libre = await portLibre(port);
    while (!libre && Date.now() < limite) {
      await attendre(200);
      libre = await portLibre(port);
    }
    if (!libre) {
      dire(`e2e : port ${port} toujours pris après l'arrêt du serveur orphelin (pid ${classes.map((x) => x.e.pid).join(', ')})`);
      ok = false;
    }
  }
  return { ok, messages };
}
