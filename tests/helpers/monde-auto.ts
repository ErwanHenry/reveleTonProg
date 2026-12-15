// Monde simulé de l'automate (phase 10.3, plan 08) : tout ce que la préparation touche, en version jetable.
//
// - `depot` : copie des fichiers SUIVIS du dépôt réel dans un dépôt git temporaire (identité locale fixée), un commit ;
// - `origine` : dépôt nu local, remote `origin` de `depot` (aucun GitHub) ;
// - `home` et `dossier` (~/.cache/rtp/veille) temporaires : aucune écriture dans ~/.config/rtp réel ;
// - jeu amont fictif : l'instantané pointé par data/dataset-datagouv.yaml, modifié par une fonction, nouvelle mise à jour ;
// - faux claude (tests/helpers/faux-claude.ts), textes de sources injectés (aucun réseau) ;
// - executer de test : `npm ci`, `scripts/deploy-auto.ts`, security et osascript sont remplacés ; git, import-datagouv,
//   ids et validate tournent pour de vrai sur la copie ;
// - lancer de test : `scripts/ci-local.ts` (lancé par d.lancer depuis le quick 261203-0kr) est remplacé ; tout autre
//   lancement (faux claude, git de siteTouche) passe au vrai lancer.
// Valeurs factices seulement. Rien de ce fichier ne contacte le serveur, GitHub, Telegram ou data.gouv.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ETAPES, ecrireRecu } from '../../scripts/lib/ci-local.ts';
import { CODES_SORTIE_AUTO, type ResultatAuto } from '../../scripts/lib/deploiement/auto.ts';
import { cheminsLocaux } from '../../scripts/lib/deploiement/config.ts';
import { envDeBase, lancer, type Lanceur, type Resultat } from '../../scripts/lib/processus.ts';
import type { DelaisAuto, DependancesAuto } from '../../scripts/lib/veille/auto.ts';
import type { TexteSource } from '../../scripts/lib/veille/sources-texte.ts';
import { ecrireEtat, ETAT_VIDE } from '../../scripts/lib/veille/etat.ts';
import { cheminsAuto } from '../../scripts/lib/veille/mode-auto.ts';
import { ecrireCasesManquantes, relireMesuresParAgents, relireParAgent, synchroniserCouverture } from '../../scripts/lib/veille/ecriture-auto.ts';
import { creerFauxClaude, type FauxClaude, type ScenarioClaude } from './faux-claude.ts';
import { REPO_ROOT } from './validate-yaml.ts';

export const JETON_AGENT_SENTINELLE = 'JETON-AGENT-SENTINELLE-0b7';
export const IDENTITE_GIT = { nom: 'Monde Auto Test', email: 'monde-auto@exemple.invalid' };

export interface JeuAmont {
  mise_a_jour: string;
  candidats: Record<string, unknown>[];
}

export interface OptionsMonde {
  modifierAmont?: (jeu: JeuAmont) => void;
  /** Instant de la préparation (ISO). */
  maintenant?: string;
  marqueurActif?: boolean;
  scenariosClaude?: ScenarioClaude[];
  /** Textes des sources par URL ; une URL absente est inaccessible. */
  textes?: Record<string, TexteSource>;
  /**
   * Faux ci:local : une valeur pour tous les lancements, ou une liste lue dans l'ordre des lancements (la dernière se
   * répète). vert, rouge (code 1), verrou (verrou tenu par un processus vivant, message réel de ci-local, code 2),
   * verrou_fini (code 2 et message réel, mais l'exécution qui tenait le verrou a fini avant la relecture : plus de
   * verrou), delai (code 143, délai dépassé), delai_sale (comme delai, et laisse un fichier non suivi `ci-orphelin.txt`
   * dans le worktree et un verrou de ci:local au pid d'un processus fini), interrompue (code 143 sans délai dépassé),
   * delai_etape (sortie 3 de ci:local : étape ou build de test interrompu par un délai, sans délai dépassé de notre
   * côté ni reçu, quick 261203-jlz).
   */
  ciLocal?: ValeurCiLocal | ValeurCiLocal[];
  /** Délais des sous-commandes de l'automate ; défaut DELAIS_MONDE (60 min chacun, quick 261203-jlz). */
  delais?: Partial<DelaisAuto>;
  /** Sorties scriptées de `deploy-auto.ts etat` (une par appel, la dernière se répète). */
  deployAuto?: string[][];
  telegram?: boolean;
  /** Commit mis en ligne d'après le journal local de déploiement (mode à blanc). */
  journalEnLigne?: string;
  /** Pas de configuration de l'agent dans le HOME temporaire. */
  sansConfigAgent?: boolean;
}

export type ValeurCiLocal = 'vert' | 'rouge' | 'verrou' | 'verrou_fini' | 'delai' | 'delai_sale' | 'delai_etape' | 'interrompue';

export interface AppelMonde {
  commande: string;
  args: string[];
  /** Lancements par d.lancer seulement (faux ci:local). */
  delaiMs?: number;
  isole?: boolean;
}

export interface MondeAuto {
  racine: string;
  home: string;
  dossier: string;
  depot: string;
  origine: string;
  worktree: string;
  deps: DependancesAuto;
  fauxClaude: FauxClaude;
  journal: string[];
  appels(): AppelMonde[];
  telegramEnvoyes(): string[];
  /** Sha de refs/heads/main de l'origine nue. */
  shaOrigine(): string;
  /** Ajoute un commit sur l'origine (via `depot`, remis ensuite sur son état d'avant) et renvoie son sha. */
  commitOrigine(fichier: string, contenu: string, message: string): string;
  /**
   * Comme commitOrigine, avec plusieurs fichiers (chemins relatifs) dans un seul commit. `auteur` (quick 261208-gbf) :
   * identité du commit, sinon celle du monde.
   */
  commitOrigineFichiers(fichiers: Record<string, string>, message: string, auteur?: { nom: string; email: string }): string;
  /** Empreinte (sha256) du jeu amont gardé par la veille, et chemin de ses octets. */
  empreinte: string;
  amont: string;
  /** Instantané pointé, tel quel (sans la ligne fictive, ajoutée au jeu simulé avant `modifierAmont`). */
  jeuDeBase: JeuAmont;
  detruire(): void;
}

/** 60 min par sous-commande : le monde simulé ne dépend pas de la charge de la machine (quick 261203-jlz). */
export const DELAIS_MONDE: DelaisAuto = { gitMs: 60 * 60_000, npmCiMs: 60 * 60_000, importMs: 60 * 60_000, controleMs: 60 * 60_000, validationMs: 60 * 60_000 };

const sh = (cwd: string, args: string[]): string => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...envDeBase(), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' } });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} : ${r.stderr}`);
  return r.stdout.trim();
};

function configurerIdentite(depot: string): void {
  sh(depot, ['config', 'user.name', IDENTITE_GIT.nom]);
  sh(depot, ['config', 'user.email', IDENTITE_GIT.email]);
  sh(depot, ['config', 'commit.gpgsign', 'false']);
}

// WR-11 (garde du projet) : le dépôt est public. Un changement de statut, un désistement ou une date inventés ne
// portent jamais sur une personne réelle du jeu : ils portent sur `essai-fictif`, personne fictive connue du monde
// simulé (ligne amont, ligne de correspondances, fiche relue, ligne de couverture, cases des thèmes pilotes et ids.lock,
// écrits dans la copie temporaire seulement, par les gabarits de l'automate eux-mêmes).
export const FICTIF = 'essai-fictif';
export const FICHE_FICTIVE = 'essai-fictif';
export const URL_FICTIVE = 'https://exemple.test/essai-fictif/annonce';

/** Ligne amont fictive, complète : aucun champ recopié d'une ligne réelle. */
export function ligneFictive(surcharge: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: FICTIF,
    nom: 'Essai Fictif',
    parti: '',
    bloc: '',
    statut: 'declare',
    statut_detail: '',
    source: { titre: 'Annonce (fictive)', url: URL_FICTIVE, date: '2026-10-01' },
    propositions: [],
    liens: {},
    verifie_le: '2026-11-09',
    ...surcharge,
  };
}

/** Ligne amont fictive du jeu simulé (pour la modifier dans `modifierAmont`). */
export const lignePersonneFictive = (jeu: JeuAmont): Record<string, unknown> => {
  const l = jeu.candidats.find((c) => c.id === FICTIF);
  if (l === undefined) throw new Error('ligne fictive absente du jeu simulé');
  return l;
};

// Quick 261201-wmq : une mesure publiée de la personne fictive (thème santé), pour la sortie des thèmes (ADR-066).
export const MESURE_FICTIVE = 'src/content/mesures/essai-fictif/guichet-unique.yaml';
export const SOURCE_FICTIVE = 'src/content/sources/essai-fictif-programme.yaml';
export const ARCHIVE_FICTIVE = 'archives/essai-fictif-programme/c3107ed7287b.txt';
export const CASES_SANTE = 'src/content/couverture/sante.yaml';
const FIXTURE_M1 = path.join(REPO_ROOT, 'tests', 'fixtures', 'corpus-m1');

/**
 * Ajoute à l'origine du monde simulé (jamais au dépôt réel), en un seul commit : une source et son archive copiées de la
 * fixture M1, une mesure publiée d'essai-fictif sur le thème santé, et sa case santé passée à `mesures`.
 */
export function ajouterMesurePublieeFictive(m: MondeAuto): void {
  const urlFictive = 'https://exemple.test/essai-fictif/programme';
  const source = readFileSync(path.join(FIXTURE_M1, 'src/content/sources/programme-commun-fictif.yaml'), 'utf8')
    .replace('id: programme-commun-fictif', 'id: essai-fictif-programme')
    .replace('auteur: coalition', 'auteur: candidat')
    .replace('candidats:\n  - elise-erard\n  - jean-imaginaire\n', `candidats:\n  - ${FICHE_FICTIVE}\n`)
    .replace(/^titre: .*$/m, "titre: Programme fictif d'Essai Fictif")
    .replace(/^url: .*$/m, `url: ${urlFictive}`)
    .replace(/^ {2}extrait: .*$/m, `  extrait: ${ARCHIVE_FICTIVE}`)
    .replace(/^ {2}wayback_url: .*$/m, `  wayback_url: https://web.archive.org/web/20261024100000/${urlFictive}`);
  const archive = readFileSync(path.join(FIXTURE_M1, 'archives/programme-commun-fictif/c3107ed7287b.txt'), 'utf8');
  const theme = readFileSync(path.join(m.depot, 'src/content/themes/sante.yaml'), 'utf8');
  const sousTheme = /^sous_themes:\n {2}- id: ([a-z0-9-]+)$/m.exec(theme)?.[1];
  if (sousTheme === undefined) throw new Error('sous-thème de santé introuvable');
  const mesure = readFileSync(path.join(FIXTURE_M1, 'src/content/mesures/elise-erard/guichet-unique.yaml'), 'utf8')
    .replace('id: elise-erard/guichet-unique', `id: ${FICHE_FICTIVE}/guichet-unique`)
    .replace('candidat: elise-erard', `candidat: ${FICHE_FICTIVE}`)
    .replace('theme: logement', 'theme: sante')
    .replace(/^sous_theme: .*$/m, `sous_theme: ${sousTheme}`)
    .replace('source: programme-commun-fictif', 'source: essai-fictif-programme')
    .replace("Dans le programme commun fictif qu'elle présente avec Jean Imaginaire, ", 'Dans son programme fictif, ')
    .replaceAll('Élise Érard', 'Essai Fictif')
    .replace('statut_relecture: brouillon', "statut_relecture: publie\nrelecteur: l'agent d'IA Claude\ndate_relecture: 2026-11-10");
  const cases = readFileSync(path.join(m.depot, CASES_SANTE), 'utf8');
  const bloc = new RegExp(`^ {2}- candidat: ${FICHE_FICTIVE}\n {4}etat: programme_non_publie\n`, 'm');
  if (!bloc.test(cases)) throw new Error('case santé de la personne fictive inattendue');
  m.commitOrigineFichiers(
    {
      [SOURCE_FICTIVE]: source,
      [ARCHIVE_FICTIVE]: archive,
      [MESURE_FICTIVE]: mesure,
      [CASES_SANTE]: cases.replace(bloc, `  - candidat: ${FICHE_FICTIVE}\n    etat: mesures\n`),
    },
    'test: mesure publiée fictive',
  );
}

/**
 * Quick 261211-3o6 : ajoute à l'origine du monde simulé (jamais au dépôt réel), en un seul commit, des mesures FICTIVES
 * d'essai-fictif en brouillon (copies de la mesure M1, une par thème au plus pour respecter le plafond du pilote), avec
 * la source et l'archive fictives (ajoutées une fois). Pour un thème non publié, la case d'essai-fictif passe à
 * `mesures`. `modifier` change le texte YAML de la mesure (cas d'écart déterministe).
 */
export function ajouterMesuresBrouillonFictives(m: MondeAuto, mesures: { slug: string; theme: string; modifier?: (yaml: string) => string }[]): string {
  // Dépôt de travail aligné sur l'origine : commitOrigineFichiers repart de sa tête.
  sh(m.depot, ['fetch', '-q', 'origin']);
  sh(m.depot, ['reset', '-q', '--hard', 'origin/main']);
  const themes = new Set<string>();
  const fichiers: Record<string, string> = {};
  if (!existsSync(path.join(m.depot, SOURCE_FICTIVE))) {
    const s = sourceEtArchiveFictives();
    fichiers[SOURCE_FICTIVE] = s.source;
    fichiers[ARCHIVE_FICTIVE] = s.archive;
  }
  for (const { slug, theme, modifier } of mesures) {
    if (themes.has(theme)) throw new Error(`une mesure fictive par thème au plus (${theme})`);
    themes.add(theme);
    const texteTheme = readFileSync(path.join(m.depot, `src/content/themes/${theme}.yaml`), 'utf8');
    const sousTheme = /^sous_themes:\n {2}- id: ([a-z0-9-]+)$/m.exec(texteTheme)?.[1];
    if (sousTheme === undefined) throw new Error(`sous-thème de ${theme} introuvable`);
    const mesure = readFileSync(path.join(FIXTURE_M1, 'src/content/mesures/elise-erard/guichet-unique.yaml'), 'utf8')
      .replace('id: elise-erard/guichet-unique', `id: ${FICHE_FICTIVE}/${slug}`)
      .replace('candidat: elise-erard', `candidat: ${FICHE_FICTIVE}`)
      .replace('theme: logement', `theme: ${theme}`)
      .replace(/^sous_theme: .*$/m, `sous_theme: ${sousTheme}`)
      .replace('source: programme-commun-fictif', 'source: essai-fictif-programme')
      .replace("Dans le programme commun fictif qu'elle présente avec Jean Imaginaire, ", 'Dans son programme fictif, ')
      .replaceAll('Élise Érard', 'Essai Fictif');
    fichiers[`src/content/mesures/${FICHE_FICTIVE}/${slug}.yaml`] = modifier === undefined ? mesure : modifier(mesure);
    if (!/^statut_relecture: publie$/m.test(texteTheme)) {
      const rel = `src/content/couverture/${theme}.yaml`;
      const cases = readFileSync(path.join(m.depot, rel), 'utf8');
      const bloc = new RegExp(`^ {2}- candidat: ${FICHE_FICTIVE}\n {4}etat: [a-z_]+\n`, 'm');
      if (!bloc.test(cases)) throw new Error(`case ${theme} de la personne fictive introuvable`);
      fichiers[rel] = cases.replace(bloc, `  - candidat: ${FICHE_FICTIVE}\n    etat: mesures\n`);
    }
  }
  return m.commitOrigineFichiers(fichiers, 'test: mesures fictives en brouillon');
}

/** Thème FICTIF de l'ouverture automatique (quick 261211-4n4). */
export const THEME_FICTIF = 'essai-theme';

/**
 * Quick 261211-4n4 : ajoute à l'origine du monde simulé (jamais au dépôt réel), en un seul commit, le thème FICTIF
 * `essai-theme` en brouillon (copie de travail.yaml), sa couverture (copie de celle de travail : chaque case en
 * `programme_non_publie` sans sources, celle d'essai-fictif en `mesures`), une mesure FICTIVE d'essai-fictif (relue par
 * les deux agents si `mesureRelue`, sinon en brouillon), la source et l'archive fictives, et la relecture de toutes les
 * cases par l'agent. La validation (preview) doit être sans erreur, sinon le helper lève. Rend le sha de l'origine.
 */
export function ajouterThemeFictifPret(m: MondeAuto, o: { slug: string; mesureRelue: boolean; modifier?: (yaml: string) => string }): string {
  sh(m.depot, ['fetch', '-q', 'origin']);
  sh(m.depot, ['reset', '-q', '--hard', 'origin/main']);
  sh(m.depot, ['clean', '-fdq']);
  const ecrireDepot = (rel: string, texte: string): void => {
    mkdirSync(path.dirname(path.join(m.depot, rel)), { recursive: true });
    writeFileSync(path.join(m.depot, rel), texte);
  };
  const travail = readFileSync(path.join(m.depot, 'src/content/themes/travail.yaml'), 'utf8');
  const theme = travail
    .replace(/^id: travail$/m, `id: ${THEME_FICTIF}`)
    .replace(/^nom: .*$/m, "nom: Thème d'essai fictif")
    .replace(/^ordre: .*$/m, 'ordre: 99')
    .replace(/^statut_relecture: .*$/m, 'statut_relecture: brouillon');
  if (theme === travail || !/^statut_relecture: brouillon$/m.test(theme)) throw new Error('thème travail inattendu');
  ecrireDepot(`src/content/themes/${THEME_FICTIF}.yaml`, theme);
  const couv = readFileSync(path.join(m.depot, 'src/content/couverture/travail.yaml'), 'utf8');
  const entete = couv.slice(0, couv.indexOf('cases:\n')).replace(/^id: travail$/m, `id: ${THEME_FICTIF}`).replace(/^theme: travail$/m, `theme: ${THEME_FICTIF}`);
  const personnes = [...couv.matchAll(/^ {2}- candidat: ([a-z0-9-]+)$/gm)].map((x) => x[1] as string);
  if (!personnes.includes(FICHE_FICTIVE)) throw new Error('case travail de la personne fictive introuvable');
  const cases = personnes
    .map((c) => `  - candidat: ${c}\n    etat: ${c === FICHE_FICTIVE ? 'mesures' : 'programme_non_publie'}\n    verifie_le: 2026-11-10\n    verifie_par: Monde Auto Test\n`)
    .join('');
  ecrireDepot(`src/content/couverture/${THEME_FICTIF}.yaml`, `${entete}cases:\n${cases}`);
  if (!existsSync(path.join(m.depot, SOURCE_FICTIVE))) {
    const s = sourceEtArchiveFictives();
    ecrireDepot(SOURCE_FICTIVE, s.source);
    ecrireDepot(ARCHIVE_FICTIVE, s.archive);
  }
  const sousTheme = /^sous_themes:\n {2}- id: ([a-z0-9-]+)$/m.exec(theme)?.[1];
  if (sousTheme === undefined) throw new Error('sous-thème du thème fictif introuvable');
  const id = `${FICHE_FICTIVE}/${o.slug}`;
  const mesure = readFileSync(path.join(FIXTURE_M1, 'src/content/mesures/elise-erard/guichet-unique.yaml'), 'utf8')
    .replace('id: elise-erard/guichet-unique', `id: ${id}`)
    .replace('candidat: elise-erard', `candidat: ${FICHE_FICTIVE}`)
    .replace('theme: logement', `theme: ${THEME_FICTIF}`)
    .replace(/^sous_theme: .*$/m, `sous_theme: ${sousTheme}`)
    .replace('source: programme-commun-fictif', 'source: essai-fictif-programme')
    .replace("Dans le programme commun fictif qu'elle présente avec Jean Imaginaire, ", 'Dans son programme fictif, ')
    .replaceAll('Élise Érard', 'Essai Fictif');
  ecrireDepot(`src/content/mesures/${id}.yaml`, o.modifier === undefined ? mesure : o.modifier(mesure));
  const date = '2026-11-12';
  const maintenant = (): Date => new Date('2026-11-12T10:00:00Z');
  const r = relireParAgent(m.depot, { cases: personnes.map((c) => ({ theme: THEME_FICTIF, candidat: c })), statuts: [] }, date, maintenant);
  if (!r.ok) throw new Error(`relecture des cases du thème fictif refusée : ${r.messages.join(' ; ')}`);
  if (o.mesureRelue) {
    const rm = relireMesuresParAgents(m.depot, [id], date, maintenant);
    if (rm.relus.length !== 1) throw new Error(`relecture de la mesure fictive refusée : ${rm.messages.join(' ; ')}`);
  }
  // Lancé depuis le dépôt réel (ses node_modules), mais ne lit que la copie : --root vise le dépôt temporaire.
  const v = spawnSync(process.execPath, [path.join(REPO_ROOT, 'scripts', 'validate.ts'), '--root', m.depot, '--mode', 'preview'], { cwd: REPO_ROOT, encoding: 'utf8', env: envDeBase(), maxBuffer: 64 * 1024 * 1024 });
  if (v.status !== 0) throw new Error(`thème fictif invalide en preview : ${v.stdout.slice(-3000)} ${v.stderr.slice(-2000)}`);
  const fichiers: Record<string, string> = {};
  sh(m.depot, ['add', '--all']);
  for (const rel of sh(m.depot, ['diff', '--cached', '--name-only']).split('\n')) {
    if (rel !== '') fichiers[rel] = readFileSync(path.join(m.depot, rel), 'utf8');
  }
  return m.commitOrigineFichiers(fichiers, 'test: thème fictif prêt');
}

/** Source et archive fictives d'essai-fictif, copiées de la fixture M1. */
function sourceEtArchiveFictives(): { source: string; archive: string } {
  const urlFictive = 'https://exemple.test/essai-fictif/programme';
  const source = readFileSync(path.join(FIXTURE_M1, 'src/content/sources/programme-commun-fictif.yaml'), 'utf8')
    .replace('id: programme-commun-fictif', 'id: essai-fictif-programme')
    .replace('auteur: coalition', 'auteur: candidat')
    .replace('candidats:\n  - elise-erard\n  - jean-imaginaire\n', `candidats:\n  - ${FICHE_FICTIVE}\n`)
    .replace(/^titre: .*$/m, "titre: Programme fictif d'Essai Fictif")
    .replace(/^url: .*$/m, `url: ${urlFictive}`)
    .replace(/^ {2}extrait: .*$/m, `  extrait: ${ARCHIVE_FICTIVE}`)
    .replace(/^ {2}wayback_url: .*$/m, `  wayback_url: https://web.archive.org/web/20261024100000/${urlFictive}`);
  const archive = readFileSync(path.join(FIXTURE_M1, 'archives/programme-commun-fictif/c3107ed7287b.txt'), 'utf8');
  return { source, archive };
}

/** Ajoute la personne fictive connue au dépôt temporaire, dans l'état d'une personne déjà importée et relue. */
function ajouterPersonneFictive(depot: string): void {
  const table = path.join(depot, 'data', 'import', 'correspondances.yaml');
  writeFileSync(table, `${readFileSync(table, 'utf8')}  ${FICTIF}:\n    id: ${FICHE_FICTIVE}\n    prenom: Essai\n    nom: Fictif\n    nom_tri: Fictif\n    type_source_statut: presse\n`);
  writeFileSync(
    path.join(depot, 'src', 'content', 'candidats', `${FICHE_FICTIVE}.yaml`),
    [
      'version_schema: 1',
      `id: ${FICHE_FICTIVE}`,
      'prenom: Essai',
      'nom: Fictif',
      'nom_tri: Fictif',
      'parti: null',
      'ids_externes:',
      `  2027etmoi: ${FICTIF}`,
      'statuts:',
      '  - code: declare',
      '    date: 2026-10-01',
      '    source:',
      '      type: presse',
      '      titre: Annonce (fictive)',
      `      url: ${URL_FICTIVE}`,
      '      date_publication: 2026-10-01',
      '      date_consultation: 2026-11-09',
      '    statut_relecture: brouillon',
      '',
    ].join('\n'),
  );
  // Lancé depuis le dépôt réel (ses node_modules), mais n'écrit que dans la copie : --root vise le dépôt temporaire.
  const ids = spawnSync(process.execPath, [path.join(REPO_ROOT, 'scripts', 'ids.ts'), '--root', depot, '--write'], { cwd: REPO_ROOT, encoding: 'utf8', env: envDeBase() });
  if (ids.status !== 0) throw new Error(`ids.lock de la personne fictive : ${ids.stderr}`);
  const date = '2026-11-10';
  synchroniserCouverture(depot, { [FICHE_FICTIVE]: ['https://exemple.test/essai-fictif/'] }, date);
  const cases = ecrireCasesManquantes(depot, date, new Set([FICHE_FICTIVE]));
  const r = relireParAgent(depot, { cases, statuts: [{ candidat: FICHE_FICTIVE, code: 'declare' }] }, date, () => new Date('2026-11-10T10:00:00Z'));
  if (!r.ok) throw new Error(`relecture de la personne fictive refusée : ${r.messages.join(' ; ')}`);
}

/** Coupe la maintenance automatique de git (gc et maintenance --auto, y compris après une réception de push). */
function sansMaintenance(depotGit: string): void {
  const reglages: [string, string][] = [['maintenance.auto', 'false'], ['gc.auto', '0'], ['receive.autogc', 'false']];
  for (const [cle, valeur] of reglages) sh(depotGit, ['config', cle, valeur]);
}

let gabaritChemin: string | null = null;
function gabarit(): string {
  if (gabaritChemin !== null) return gabaritChemin;
  const g = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'rtp-monde-auto-gabarit-')));
  const depot = path.join(g, 'depot');
  mkdirSync(depot);
  const fichiers = spawnSync('git', ['ls-files', '-z'], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).stdout.split('\0').filter((f) => f !== '');
  for (const f of fichiers) {
    const src = path.join(REPO_ROOT, f);
    if (!existsSync(src)) continue;
    mkdirSync(path.dirname(path.join(depot, f)), { recursive: true });
    cpSync(src, path.join(depot, f), { dereference: false });
  }
  ajouterPersonneFictive(depot);
  sh(depot, ['init', '-q', '-b', 'main']);
  configurerIdentite(depot);
  writeFileSync(path.join(depot, '.git', 'info', 'exclude'), 'node_modules\n');
  // Quick 261203-jlz : aucune maintenance automatique de git dans le gabarit ni dans ses copies (la configuration est
  // copiée avec le dépôt). Depuis git 2.55, un commit lance `git maintenance run --auto --detach`, qui tasse tous les
  // objets libres en arrière-plan ; sous charge, il tourne encore quand cpSync copie le gabarit, un dossier
  // .git/objects/xx disparaît pendant la copie et le processus de test abandonne (libc++abi, filesystem_error).
  sansMaintenance(depot);
  sh(depot, ['add', '--all']);
  sh(depot, ['commit', '-q', '-m', 'base du monde simulé']);
  const origine = path.join(g, 'origine.git');
  sh(g, ['init', '-q', '--bare', '-b', 'main', origine]);
  sansMaintenance(origine);
  sh(depot, ['remote', 'add', 'origin', origine]);
  sh(depot, ['push', '-q', 'origin', 'main']);
  gabaritChemin = g;
  process.on('exit', () => rmSync(g, { recursive: true, force: true }));
  return g;
}

const sha256 = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex');

/** Sortie JSON de claude pour un verdict (forme `structured_output`, lue par lireSortieAgent). */
export function sortieAgent(verdict: 'confirme' | 'infirme' | 'insuffisant', citation: string, cout = 0.01, datePage: string | null = null): string {
  return JSON.stringify({ type: 'result', is_error: false, total_cost_usd: cout, structured_output: { verdict, citation: verdict === 'insuffisant' ? '' : citation, date_page: datePage } });
}

/** Sortie JSON de claude pour un motif de désistement (forme `structured_output`, lue par lireSortieMotif). */
export function sortieMotif(motif: 'retrait' | 'elimine_primaire' | 'ralliement' | 'non_candidat' | 'insuffisant', citation: string, cout = 0.01): string {
  return JSON.stringify({ type: 'result', is_error: false, total_cost_usd: cout, structured_output: { motif, citation: motif === 'insuffisant' ? '' : citation } });
}

export function creerMondeAuto(o: OptionsMonde = {}): MondeAuto {
  const g = gabarit();
  const racine = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'rtp-monde-auto-')));
  cpSync(path.join(g, 'depot'), path.join(racine, 'depot'), { recursive: true, dereference: false });
  cpSync(path.join(g, 'origine.git'), path.join(racine, 'origine.git'), { recursive: true, dereference: false });
  const depot = path.join(racine, 'depot');
  const origine = path.join(racine, 'origine.git');
  sh(depot, ['remote', 'set-url', 'origin', origine]);

  const home = path.join(racine, 'home');
  const dossier = path.join(home, '.cache', 'rtp', 'veille');
  mkdirSync(dossier, { recursive: true, mode: 0o700 });
  const chemins = cheminsAuto(home, dossier);

  // Jeu amont : l'instantané pointé, modifié, avec une nouvelle date de mise à jour.
  const pointeur = readFileSync(path.join(depot, 'data', 'dataset-datagouv.yaml'), 'utf8');
  const relatif = /^instantane: (.+)$/m.exec(pointeur)?.[1] ?? '';
  const jeuDeBase = JSON.parse(readFileSync(path.join(depot, relatif), 'utf8')) as JeuAmont;
  const jeu = JSON.parse(JSON.stringify(jeuDeBase)) as JeuAmont;
  jeu.mise_a_jour = '2026-11-20';
  jeu.candidats.push(ligneFictive());
  o.modifierAmont?.(jeu);
  const octets = Buffer.from(`${JSON.stringify(jeu, null, 2)}\n`);
  const empreinte = sha256(octets);
  const amont = path.join(dossier, 'amont', `${empreinte}.json`);
  mkdirSync(path.dirname(amont), { recursive: true, mode: 0o700 });
  writeFileSync(amont, octets, { mode: 0o600 });
  ecrireEtat(dossier, { ...ETAT_VIDE, dernierCode: 'nouveau', derniereEmpreinte: empreinte, dernierAmont: amont, dernierPassage: '2026-11-20T08:00:00.000Z' });

  // Faux claude et sa configuration locale.
  const fauxClaude = creerFauxClaude(o.scenariosClaude ?? [{ stdout: sortieAgent('insuffisant', '') }], { garderEntree: true, secretAttendu: { nom: 'CLAUDE_CODE_OAUTH_TOKEN', valeur: JETON_AGENT_SENTINELLE } });
  if (o.sansConfigAgent !== true) {
    mkdirSync(path.join(home, '.config', 'rtp'), { recursive: true, mode: 0o700 });
    const f = path.join(home, '.config', 'rtp', 'agent-claude.env');
    writeFileSync(f, `RTP_CLAUDE=${fauxClaude.chemin}\nCLAUDE_CODE_OAUTH_TOKEN=${JETON_AGENT_SENTINELLE}\n`, { mode: 0o600 });
    chmodSync(f, 0o600);
  }
  if (o.marqueurActif === true) writeFileSync(chemins.actif, 'actif\n', { mode: 0o600 });

  if (o.journalEnLigne !== undefined) {
    const j = cheminsLocaux(home).journal;
    mkdirSync(path.dirname(j), { recursive: true, mode: 0o700 });
    appendFileSync(j, `${JSON.stringify({ date: '2026-11-19T10:00:00Z', action: 'deployer-auto', cible: 'production', commit: o.journalEnLigne, precedent: null, resultat: 'succes', urgence: false })}\n`);
  }

  const appels: AppelMonde[] = [];
  const journal: string[] = [];
  const telegram: string[] = [];
  const scripts = [...(o.deployAuto ?? [])];
  const nodeReel = process.execPath;
  const nodeModules = realpathSync(path.join(REPO_ROOT, 'node_modules'));
  const shaOrigine = (): string => sh(origine, ['rev-parse', 'refs/heads/main']);
  // Un commit sur l'origine via `depot`, puis `depot` revient à son état d'avant (deux appels ne s'enchaînent pas).
  const commitFichiers = (fichiers: Record<string, string>, message: string, auteur?: { nom: string; email: string }): string => {
    const avant = sh(depot, ['rev-parse', 'HEAD']);
    for (const [fichier, contenu] of Object.entries(fichiers)) {
      const cible = path.join(depot, fichier);
      mkdirSync(path.dirname(cible), { recursive: true });
      writeFileSync(cible, contenu);
      sh(depot, ['add', '--', fichier]);
    }
    sh(depot, [...(auteur !== undefined ? ['-c', `user.name=${auteur.nom}`, '-c', `user.email=${auteur.email}`] : []), 'commit', '-q', '-m', message]);
    sh(depot, ['push', '-q', 'origin', 'main']);
    const nouveau = sh(depot, ['rev-parse', 'HEAD']);
    sh(depot, ['reset', '-q', '--hard', avant]);
    return nouveau;
  };

  const executer: DependancesAuto['executer'] = (commande, args, options) => {
    appels.push({ commande, args: [...args] });
    const ok = (stdout = ''): { status: number; stdout: string; stderr: string } => ({ status: 0, stdout, stderr: '' });
    if (commande === 'npm' && args[0] === 'ci') {
      const lien = path.join(options?.cwd ?? depot, 'node_modules');
      if (!existsSync(lien)) symlinkSync(nodeModules, lien);
      return ok();
    }
    if (commande === '/usr/bin/security') return o.telegram === true ? ok('secret-fictif\n') : { status: 44, stdout: '', stderr: 'introuvable' };
    if (commande === '/usr/bin/osascript') return ok();
    // Garde : ci:local passe par d.lancer (groupe isolé, quick 261203-0kr), jamais par executer.
    if ((args[0] ?? '').endsWith('scripts/ci-local.ts')) throw new Error('ci:local lancé par executer : il doit passer par d.lancer');
    if (commande === nodeReel && (args[0] ?? '').endsWith('scripts/deploy-auto.ts')) {
      const lignes = scripts.length > 1 ? (scripts.shift() as string[]) : (scripts[0] ?? [`courant=${shaOrigine()} restreint=oui`, 'resultat=etat_lu']);
      const resultat = (/^resultat=(\w+)(?: sha=[0-9a-f]{12})?$/.exec(lignes[lignes.length - 1] ?? '')?.[1] ?? 'deploiement_refuse') as ResultatAuto;
      return { status: CODES_SORTIE_AUTO[resultat] ?? 1, stdout: `${lignes.join('\n')}\n`, stderr: '' };
    }
    const r = spawnSync(commande, args, {
      cwd: options?.cwd ?? depot,
      encoding: 'utf8',
      timeout: options?.timeoutMs ?? 120_000,
      env: { ...(options?.env ?? envDeBase()), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' },
      maxBuffer: 64 * 1024 * 1024,
    });
    // Comme l'executer réel de scripts/veille.ts : une commande tuée par son délai le dit (quick 261203-jlz).
    const delaiDepasse = (r.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT';
    return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', delaiDepasse };
  };

  // Faux ci:local, lancé par d.lancer (quick 261203-0kr).
  let lancementsCi = 0;
  const valeurCi = (): ValeurCiLocal => {
    const v = o.ciLocal ?? 'vert';
    if (!Array.isArray(v)) return v;
    const x = v[Math.min(lancementsCi, v.length - 1)] ?? 'vert';
    return x;
  };
  const lancerMonde: Lanceur = async (l) => {
    if (!(l.commande === nodeReel && (l.args[0] ?? '').endsWith('scripts/ci-local.ts'))) return lancer(l);
    appels.push({ commande: l.commande, args: [...l.args], delaiMs: l.delaiMs, isole: l.isole === true });
    const v = valeurCi();
    lancementsCi += 1;
    const res = (code: number | null, stdout = '', stderr = '', delaiDepasse = false): Resultat => ({ code, signal: null, stdout, stderr, dureeMs: 0, delaiDepasse });
    if (v === 'rouge') return res(1, '', 'étape en échec');
    if (v === 'interrompue') return res(143);
    if (v === 'delai_etape') return res(3, '', 'interrompue par un délai : Lancer les tests\n');
    if (v === 'delai' || v === 'delai_sale') {
      if (v === 'delai_sale') {
        writeFileSync(path.join(l.cwd, 'ci-orphelin.txt'), 'reste de la première exécution\n');
        mkdirSync(chemins.verrouCi, { recursive: true, mode: 0o700 });
        const fini = spawnSync(process.execPath, ['-e', '0']);
        writeFileSync(path.join(chemins.verrouCi, 'pid'), `${String(fini.pid)}\n`);
      }
      return res(143, '', '', true);
    }
    if (v === 'verrou' || v === 'verrou_fini') {
      // Message réel de scripts/ci-local.ts (Sortie 2 sur VerrouPris de scripts/lib/ci-local.ts).
      const message = `ci:local : une autre exécution tourne déjà (pid ${process.pid}, verrou ${chemins.verrouCi})`;
      if (v === 'verrou') {
        mkdirSync(chemins.verrouCi, { recursive: true, mode: 0o700 });
        writeFileSync(path.join(chemins.verrouCi, 'pid'), `${process.pid}\n`);
      }
      return res(2, '', `${message}\n`);
    }
    const commit = sh(l.cwd, ['rev-parse', 'HEAD']);
    ecrireRecu(home, {
      version: 1,
      commit,
      date: new Date().toISOString(),
      node: process.version,
      arbre_propre: true,
      partiel: false,
      base_ids: null,
      secrets: 'ok',
      gitleaks: 'faux',
      etapes: ETAPES.map((e) => ({ id: e.id, nomCi: e.nomCi, resultat: 'ok' as const, duree_ms: 1 })),
    });
    return res(0, 'ci:local simulé : vert\n');
  };

  const textes = o.textes ?? {};
  const deps: DependancesAuto = {
    dossier,
    depot,
    home,
    executer,
    lancer: lancerMonde,
    recupererTexte: async (url) => textes[url] ?? { ok: false, echec: 'inaccessible' },
    fetch: async (_url, init) => {
      telegram.push(init?.body ?? '');
      return { ok: true, status: 200 };
    },
    maintenant: () => new Date(o.maintenant ?? '2026-11-26T10:00:00+01:00'),
    node: nodeReel,
    journal: (l) => journal.push(l),
    push: () => ({ destination: origine, env: envDeBase(), configGit: [] }),
    // Délais larges pour les vrais scripts lancés par le monde simulé (quick 261203-jlz) : sous la charge de la suite
    // complète, les délais de production (2 à 10 min) tuaient import, contrôles ou validation. Les tests du délai
    // lui-même injectent leurs propres valeurs.
    delais: o.delais ?? DELAIS_MONDE,
    // Quick 261211-3o6 (DEC-7) : la revue des mesures ne voit que les mesures fictives d'essai-fictif, jamais les
    // mesures réelles copiées du dépôt.
    mesuresRevisables: (id) => id.startsWith(`${FICHE_FICTIVE}/`),
    // Quick 261211-4n4 (OUV-9) : l'ouverture automatique n'examine que les thèmes fictifs `essai-…`, jamais les thèmes
    // réels copiés du dépôt.
    themesOuvrables: (id) => id.startsWith('essai-'),
  };

  return {
    racine,
    home,
    dossier,
    depot,
    origine,
    worktree: chemins.worktree,
    deps,
    fauxClaude,
    journal,
    appels: () => appels,
    telegramEnvoyes: () => telegram,
    shaOrigine,
    commitOrigine: (fichier, contenu, message) => commitFichiers({ [fichier]: contenu }, message),
    commitOrigineFichiers: (fichiers, message, auteur) => commitFichiers(fichiers, message, auteur),
    empreinte,
    amont,
    jeuDeBase,
    detruire: () => {
      fauxClaude.detruire();
      rmSync(racine, { recursive: true, force: true });
    },
  };
}
