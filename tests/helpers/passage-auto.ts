// Helpers du passage complet de l'automate, partagés par tests/veille/auto-passage-*.test.ts (quick 261211-g6z).
// node --test lance chaque fichier de test dans son propre processus : `mondes`, `vues` et le relevé du dépôt réel
// sont donc propres à chaque fichier. Aucun GitHub, aucun serveur, aucun vrai claude, aucun réseau, aucun Telegram réel.
// Les constantes de base (git, statutReel, PHRASE, URL_S, URL_C, NOMS_PAGE, texte, CONFIRME) et la garde du dépôt réel
// sont aussi utilisées par tests/helpers/preparation-auto.ts (quick 261211-gzg).
import { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { CODES_SORTIE_AUTO } from '../../scripts/lib/deploiement/auto.ts';
import type { ResultatAuto as ResultatDeploiement } from '../../scripts/lib/deploiement/auto.ts';
import { cheminsLocaux } from '../../scripts/lib/deploiement/config.ts';
import { executerPassageAuto } from '../../scripts/lib/veille/auto.ts';
import type { DependancesAuto, OptionsAuto } from '../../scripts/lib/veille/auto.ts';
import { ETAT_AUTO_VIDE, ecrireEtatAuto, lireEtatAuto } from '../../scripts/lib/veille/etat-auto.ts';
import type { TexteSource } from '../../scripts/lib/veille/sources-texte.ts';
import { creerMondeAuto, sortieAgent } from './monde-auto.ts';
import type { AppelMonde, JeuAmont, MondeAuto, OptionsMonde } from './monde-auto.ts';
import { REPO_ROOT } from './validate-yaml.ts';

export const git = (cwd: string, args: string[]): string => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')} : ${r.stderr}`);
  return r.stdout.trim();
};
export const statutReel = (): string => git(REPO_ROOT, ['status', '--porcelain']);

export const PHRASE = "Cette page officielle présente la personne et sa démarche pour l'élection présidentielle de deux mille vingt-sept.";
export const URL_S = 'https://exemple.test/s';
export const URL_C = 'https://jeanne2027.example/';
// WR-04 : le nom de famille de la personne vérifiée figure dans la source (personnes fictives seulement).
export const NOMS_PAGE = 'Page de Jeanne Duval ; mention de Essai Fictif.';
export const texte = (url: string): TexteSource => ({ ok: true, url, texte: `Titre de la page. ${NOMS_PAGE} ${PHRASE} Fin du texte.`, tronque: false });
export const TEXTES: Record<string, TexteSource> = { [URL_S]: texte(URL_S), [URL_C]: texte(URL_C) };
export const CONFIRME = { stdout: sortieAgent('confirme', PHRASE) };

export const nouvelle = (j: JeuAmont): void => {
  j.candidats.push({
    id: 'duval',
    nom: 'Jeanne Duval',
    parti: 'Parti Fictif',
    bloc: 'centre',
    statut: 'declare',
    statut_detail: 'STATUT-DETAIL-SENTINELLE',
    source: { titre: 'Titre', url: URL_S, date: '2026-11-19' },
    propositions: ['PROPOSITION-SENTINELLE'],
    liens: { campagne: URL_C },
    verifie_le: '2026-11-19',
  });
};

const mondes: MondeAuto[] = [];
export function monde(o: OptionsMonde = {}): MondeAuto {
  const m = creerMondeAuto({ textes: TEXTES, scenariosClaude: [CONFIRME], telegram: true, ...o });
  mondes.push(m);
  return m;
}
/** Monde avec une nouvelle personne déclarée, prêt à produire un commit. */
export const avecPersonne = (o: OptionsMonde = {}): MondeAuto => monde({ modifierAmont: nouvelle, ...o });

let statutAvant = '';
/**
 * Garde du dépôt réel : relève `git status --porcelain` avant les tests du fichier, vérifie qu'il est inchangé après,
 * puis détruit les mondes créés. À appeler une fois, au niveau du module de chaque fichier de test, avant le premier
 * describe.
 */
export function enregistrerGardeDepot(): void {
  before(() => {
    statutAvant = statutReel();
  });
  after(() => {
    assert.equal(statutReel(), statutAvant, 'le dépôt réel est inchangé par les tests');
    for (const m of mondes) m.detruire();
  });
}

// Alertes observées, par code, pour la table finale.
export const vues = new Map<string, string>();
export const alertes = (m: MondeAuto): string[] => m.telegramEnvoyes().map((b) => (JSON.parse(b) as { text: string }).text);
export const noter = (m: MondeAuto): void => {
  for (const t of alertes(m)) {
    const code = /^code : (\w+)$/m.exec(t)?.[1];
    if (code !== undefined) vues.set(code, t);
  }
};

export interface Scripts {
  /** Lignes de `deploy-auto deployer` par appel (la dernière se répète). */
  deployer?: string[][];
  /** Lignes de `deploy-auto etat` par appel (la dernière se répète). Défaut : courant = main de l'origine. */
  etat?: string[][];
  /** Commit courant servi par défaut à `etat`. */
  courant?: string;
}
export interface Suivi {
  deployer: { sha: string; phase: string }[];
  etat: number;
}
/**
 * Format réel de `deploy-auto deployer` (CR-01, revue 10.3) : la dernière ligne est `resultat=<code> sha=<12 hex>`
 * (scripts/lib/deploiement/auto.ts). Une ligne scriptée `resultat=<code>` nue reçoit le suffixe du commit déployé ;
 * une ligne déjà suffixée est gardée telle quelle.
 */
export const formatReel = (lignes: string[], sha: string): string[] => lignes.map((l) => (/^resultat=\w+$/.test(l) ? `${l} sha=${sha.slice(0, 12)}` : l));
/** Code de sortie réel de deploy-auto pour la dernière ligne `resultat=` (1 pour un résultat inconnu, comme le repli). */
export const statusDe = (lignes: string[]): number => {
  const r = /^resultat=(\w+)(?: sha=[0-9a-f]{12})?$/.exec(lignes[lignes.length - 1] ?? '')?.[1] ?? '';
  return Object.hasOwn(CODES_SORTIE_AUTO, r) ? CODES_SORTIE_AUTO[r as ResultatDeploiement] : 1;
};

/** Dépendances du monde avec deploy:auto scripté ; relève l'état de l'automate au moment de chaque déploiement. */
export function scripter(m: MondeAuto, s: Scripts = {}, surcharge: Partial<DependancesAuto> = {}): { deps: DependancesAuto; suivi: Suivi } {
  const base = m.deps.executer;
  const suivi: Suivi = { deployer: [], etat: 0 };
  const choisir = (liste: string[][], n: number): string[] => liste[Math.min(n, liste.length - 1)] as string[];
  const deps: DependancesAuto = {
    ...m.deps,
    ...surcharge,
    executer: (c, a, o) => {
      if ((a[0] ?? '').endsWith('scripts/deploy-auto.ts')) {
        let lignes: string[];
        if (a[1] === 'deployer') {
          suivi.deployer.push({ sha: a[2] ?? '', phase: lireEtatAuto(m.dossier).phase });
          lignes = formatReel(choisir(s.deployer ?? [['resultat=publie']], suivi.deployer.length - 1), a[2] ?? '');
        } else {
          lignes = choisir(s.etat ?? [[`courant=${s.courant ?? m.shaOrigine()} restreint=oui`, 'resultat=etat_lu']], suivi.etat);
          suivi.etat++;
        }
        return { status: statusDe(lignes), stdout: `${lignes.join('\n')}\n`, stderr: '' };
      }
      return surcharge.executer !== undefined ? surcharge.executer(c, a, o) : base(c, a, o);
    },
  };
  return { deps, suivi };
}

/** Remplace la poussée git par une réponse fictive (aucun réseau). */
export function poussee(m: MondeAuto, status: number, stderr: string, base: DependancesAuto['executer'] = m.deps.executer): DependancesAuto['executer'] {
  return (c, a, o) => (c === 'git' && a.includes('--porcelain') && a.some((x) => x === 'push') ? { status, stdout: '', stderr } : base(c, a, o));
}

export const passer = (m: MondeAuto, deps: DependancesAuto = m.deps, o: OptionsAuto = {}): ReturnType<typeof executerPassageAuto> => executerPassageAuto(deps, o);
export const nbAppelsDeploy = (m: MondeAuto): number => m.appels().filter((a) => a.args.some((x) => x.endsWith('deploy-auto.ts'))).length;

/** État de l'automate après une poussée dont le déploiement n'a pas abouti. */
export function semerPousse(m: MondeAuto, sha: string): void {
  ecrireEtatAuto(m.dossier, { ...ETAT_AUTO_VIDE, phase: 'pousse_non_deploye', sha, empreinteEnCours: m.empreinte, fiches: ['jeanne-duval'], comptes: '1 entrée', rapport: null });
}
/** Version « précédemment en ligne » fictive : un commit inconnu du dépôt, donc ni le commit à reprendre ni un descendant. */
export const parent = (_m: MondeAuto): string => 'a'.repeat(40);

/** Journal local de déploiement (mode à blanc) : `sha` en ligne, écrit après la création du monde (copie temporaire). */
export function journalEnLigneApres(m: MondeAuto, sha: string): void {
  const j = cheminsLocaux(m.home).journal;
  mkdirSync(path.dirname(j), { recursive: true, mode: 0o700 });
  appendFileSync(j, `${JSON.stringify({ date: '2026-11-19T10:00:00Z', action: 'deployer-auto', cible: 'production', commit: sha, precedent: null, resultat: 'succes', urgence: false })}\n`);
}

/**
 * deploy:auto scripté avec un serveur à état (quick 261203-ch6) : `etat` rend la version en ligne courante ; un
 * `deployer` dont la réponse est `publie` la remplace par le commit déployé.
 */
export function serveur(m: MondeAuto, enLigneDepart: string, s: { deployer?: string[][] } = {}, surcharge: Partial<DependancesAuto> = {}): { deps: DependancesAuto; suivi: Suivi; enLigne: () => string } {
  let enLigne = enLigneDepart;
  const base = m.deps.executer;
  const suivi: Suivi = { deployer: [], etat: 0 };
  const choisir = (liste: string[][], n: number): string[] => liste[Math.min(n, liste.length - 1)] as string[];
  const deps: DependancesAuto = {
    ...m.deps,
    ...surcharge,
    executer: (c, a, o) => {
      if ((a[0] ?? '').endsWith('scripts/deploy-auto.ts')) {
        let lignes: string[];
        if (a[1] === 'deployer') {
          const sha = a[2] ?? '';
          suivi.deployer.push({ sha, phase: lireEtatAuto(m.dossier).phase });
          lignes = formatReel(choisir(s.deployer ?? [['resultat=publie']], suivi.deployer.length - 1), sha);
          if (/^resultat=publie(?: |$)/.test(lignes[lignes.length - 1] ?? '')) enLigne = sha;
        } else {
          lignes = [`courant=${enLigne} restreint=oui`, 'resultat=etat_lu'];
          suivi.etat++;
        }
        return { status: statusDe(lignes), stdout: `${lignes.join('\n')}\n`, stderr: '' };
      }
      return surcharge.executer !== undefined ? surcharge.executer(c, a, o) : base(c, a, o);
    },
  };
  return { deps, suivi, enLigne: () => enLigne };
}

// Constantes du describe « mise en ligne de main par l'automate », scindé entre deux fichiers de test.
export const lancementsCi = (m: MondeAuto): AppelMonde[] => m.appels().filter((a) => (a.args[0] ?? '').endsWith('scripts/ci-local.ts'));
export const PAGE = '---\n---\n<p>autre session</p>\n';
/**
 * Commit d'une autre session qui touche le site (page inventée, copie temporaire seulement). Le dépôt temporaire est
 * d'abord aligné sur l'origine : commitOrigine part de son HEAD, et deux appels ne s'enchaînent pas sans cela.
 */
export const avancerMain = (m: MondeAuto, nom = 'autre-session'): string => {
  git(m.depot, ['fetch', '-q', 'origin']);
  git(m.depot, ['reset', '-q', '--hard', 'origin/main']);
  return m.commitOrigine(`src/pages/${nom}.astro`, PAGE, `feat: page ${nom}`);
};
/** Lanceur qui produit un effet une seule fois, au premier lancement de ci:local, puis délègue au faux ci:local. */
export const auPremierCi = (m: MondeAuto, effet: () => void): DependancesAuto['lancer'] => {
  let fait = false;
  return async (l) => {
    if (!fait && (l.args[0] ?? '').endsWith('scripts/ci-local.ts')) {
      fait = true;
      effet();
    }
    return m.deps.lancer(l);
  };
};
