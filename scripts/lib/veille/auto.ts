// Mise à jour autonome des statuts (phase 10.3, plan 08) : préparation d'un passage, du jeu amont gardé par la veille
// jusqu'à un commit LOCAL couvert par un reçu complet de ci:local. La publication (push, déploiement, reprise,
// alertes, état) est le plan 10.3-09, qui appelle `preparerPassage`.
//
// Principes :
//   - tout se fait dans le worktree dédié ~/.cache/rtp/veille/auto, jamais dans le dossier de travail d'Erwan ;
//   - chaque garde de sécurité arrête la préparation AVANT tout commit (sauf ci_rouge, verrou_pris et ci_inachevee,
//     qui suivent le commit et précèdent toute publication), avec un code fermé de codes-auto.ts ;
//   - ci:local est lancé en groupe de processus isolé ; un délai dépassé n'est jamais `ci_rouge` : un seul nouvel
//     essai plus long, puis arrêt transitoire `ci_inachevee` (quick 261203-0kr). Cela vaut pour le délai de ci:local
//     comme pour la sortie 3 de ci:local, une étape ou un build de test interrompu par son délai (quick 261203-jlz) ;
//   - de même, une sous-commande de la préparation tuée par son délai n'est jamais `controle_rouge` : arrêt
//     transitoire `controle_inacheve` (quick 261203-jlz, délais injectables par DependancesAuto.delais) ;
//   - rien n'est deviné : identités par règles fixes, statuts et constats de programme vérifiés par deux agents dont
//     les citations sont retrouvées par le code, écritures par gabarits, garde de périmètre sur le diff indexé ;
//   - décision d'Erwan du 2026-12-01 (quick 261201-f0h) : une entrée ou un désistement n'arrête plus jamais
//     l'automate. Motif d'un désistement (deux agents d'accord, sinon défaut fixe), statut non confirmé ou daté au mois
//     (importé en brouillon, jamais marqué relu), identité par repli : réserves non bloquantes, dites dans l'alerte ;
//   - le rapport local (noms, citations, coûts, raisons) reste hors dépôt, en 0600 ; le journal, les comptes et les
//     fiches renvoyés ne contiennent que des identifiants de fiche et des nombres ;
//   - décision d'Erwan du 2026-12-03 (quick 261203-ch6, « Let the automation deploy ») : en mode publication, la tête
//     de main qui n'est pas en ligne est vérifiée par ci:local puis mise en ligne par l'automate avant le jeu
//     (mettreMainEnLigne) ; une version en ligne qu'on ne sait pas situer reste un arrêt `main_non_deploye` ;
//   - demande d'Erwan du 2026-12-08 (quick 261208-gbf) : quand le jeu n'a rien à faire, les statuts laissés en brouillon
//     par l'automate (marqueur git blame, reprise-brouillons.ts) sont revus par les deux mêmes agents (reprendreBrouillons).
//   - demande d'Erwan du 2026-12-11 (quick 261211-3o6, PR A) : quand ni le jeu ni la reprise n'ont rien commité, les
//     mesures en brouillon qui passent tous les contrôles déterministes (revue-mesures.ts) sont relues par les deux
//     mêmes agents et marquées `relu` si les deux confirment (reviserMesures) ; `relu` reste invisible en production.
//   - demande d'Erwan du 2026-12-11 (quick 261211-4n4, PR B, mode strict d'abord) : quand ni la reprise ni la revue des
//     mesures n'ont rien commité ni rien à annoncer, un thème fermé dont tout le périmètre est relu est ouvert au public
//     (ouvrirThemePret : ligne de config/publication.yml, publier en bibliothèque, garde étroite, commit
//     `publication(theme): <id>`) ; drapeau config/automate.yml, échec fermé ; un blocage durable donne une alerte unique.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { motsInterdits } from '../../../src/lib/content-core/rules/text/forbidden.ts';
import { lireYamlPlafonne } from '../../../src/lib/content-core/yaml-plafonne.ts';
import { lireLigneResultat } from '../deploiement/auto.ts';
import { evaluerGelAuto } from '../deploiement/gel-auto.ts';
import { prendreVerrou, VerrouPris } from '../ci-local.ts';
import { lireCheminsHorsSite, siteTouche, verifierRecu } from '../deploiement/gardes.ts';
import { dernierCommitEnLigne } from '../deploiement/journal.ts';
import { lireCorrespondances } from '../datagouv.ts';
import { envDeBase, type Lancement, type Lanceur, type Resultat } from '../processus.ts';
import { enCode, urlAmont } from '../rapport-import.ts';
import type { EntreeRapport, MotifADecider } from '../rapport-import.ts';
import { classerMotifAvecDeuxAgents, lireConfigAgent, verifierAvecDeuxAgents, LIBELLES_CODE } from './agent-claude.ts';
import type { CodeStatut, ConfigAgent, QuestionAgent, ResultatDouble, ResultatMotif } from './agent-claude.ts';
import type { Fetch } from './alertes.ts';
import { classerVeille, comptesVeille } from './classer.ts';
import type { ClassementVeille, Mouvement } from './classer.ts';
import { CODES_TRANSITOIRES } from './codes-auto.ts';
import type { CodeArret, CodeAuto } from './codes-auto.ts';
import { ajouterBoite, envoyerAlerteAuto, texteAlerteAuto, viderBoite } from './alertes-auto.ts';
import { BLOCAGES_MAX, ecrireEtatAuto, ecrireReportsVerrou, lireEtatAuto, lireReportsVerrou } from './etat-auto.ts';
import { lireConfigAutomate } from './config-automate.ts';
import { SUJET_OUVERTURE, corpsCommitOuverture, empreinteBlocage, evaluerThemes, ouvrirTheme } from './ouverture-themes.ts';
import type { EvaluationTheme } from './ouverture-themes.ts';
import type { EtatAuto } from './etat-auto.ts';
import { RefusDecider, ligneAmont } from './decider.ts';
import { dossierVerrou, ecrirePrive, lireEtat } from './etat.ts';
import { ID_CANDIDAT, idsPris, ligneCorrespondance } from './identite.ts';
import type { LigneCorrespondanceAuto } from './identite.ts';
import {
  CasesNonVerifiees,
  ecartsCouverture,
  ecrireCasesManquantes,
  ecrireCorrespondances,
  ecrireMotifs,
  mesuresPubliees,
  perimetreProduction,
  relireMesuresParAgents,
  relireParAgent,
  synchroniserCouverture,
} from './ecriture-auto.ts';
import { cheminsAuto, modeAuto } from './mode-auto.ts';
import { verifierPerimetre, verifierPerimetreMesures, verifierPerimetreOuverture, verifierPerimetreReprise } from './perimetre-ecriture.ts';
import {
  REVUE_TENTATIVES_MAX,
  SUJET_REVUE_MESURES,
  aTenterRevue,
  continuerLot,
  elaguerRevues,
  epuiserRevue,
  examinerMesures,
  noterRefusRevue,
  recenserMesuresBrouillon,
  type MesureARevoir,
  revueMesuresActive,
} from './revue-mesures.ts';
import {
  IDENTITE_AUTOMATE,
  SUJET_IMPORT_AUTO,
  SUJET_REPRISE,
  TENTATIVES_MAX,
  aTenter,
  elaguer,
  epuiser,
  noterRefus as noterRefusReprise,
  recenserBrouillonsAuto,
  type BrouillonAuto,
  type GitLecture,
} from './reprise-brouillons.ts';
import { miseAJourMecanique } from './preparer.ts';
import { lireConfigPush, preparerPush, pousserAvanceRapide } from './pousser.ts';
import type { ExecuterEnv } from './pousser.ts';
import { lireReglesTypeSource } from './type-source.ts';
import { NOMBRE_MESURES_MAX, RAISON_MESURE, RAISON_NON_RELU, choisirMotif, ligneReserve } from './reserves-auto.ts';
import type { MotifRenoncement, ReserveAuto } from './reserves-auto.ts';
import type { TexteSource } from './sources-texte.ts';

/** Au plus 6 personnes par passage : au-delà, le jeu amont est trop surprenant pour être pris sans regard humain. */
export const MAX_PERSONNES = 6;

export interface DependancesAuto {
  dossier: string;
  /** Dépôt git commun (le dossier de travail d'Erwan) : seuls son `.git` et ses refs servent, jamais son contenu. */
  depot: string;
  home: string;
  executer: ExecuterEnv;
  /** Délais des sous-commandes de la préparation (tests du monde simulé) ; défaut DELAIS_AUTO. */
  delais?: Partial<DelaisAuto>;
  lancer: Lanceur;
  recupererTexte: (url: string) => Promise<TexteSource>;
  fetch: Fetch;
  maintenant: () => Date;
  node: string;
  journal: (ligne: string) => void;
  /** Injection de test (plan 09) : moyen de push. Jamais exposée par la CLI. */
  push?: () => { destination: string; env: Record<string, string>; configGit: string[] };
  /** Injection de test : appelée après l'écriture, avant la garde de périmètre. Jamais exposée par la CLI. */
  apresEcriture?: (worktree: string) => void;
  /**
   * Quick 261211-3o6 (DEC-7) : filtre des mesures soumises à la revue des agents. Injection de test : jamais exposée par
   * la CLI ; défaut toutes.
   */
  mesuresRevisables?: (id: string) => boolean;
  /**
   * Quick 261211-4n4 (OUV-9) : filtre des thèmes que l'ouverture automatique examine. Injection de test, jamais exposée
   * par la CLI ; défaut tous.
   */
  themesOuvrables?: (id: string) => boolean;
}

export type Preparation =
  | { code: 'pret'; sha: string; comptes: string; fiches: string[]; rapport: string; empreinte: string; reserves: ReserveAuto[] }
  | { code: 'rien_a_faire'; empreinte: string }
  | { code: CodeArret; comptes: string | null; fiches: string[]; rapport: string | null; empreinte: string };

class Arret extends Error {
  readonly code: CodeArret;
  readonly fiches: string[];
  constructor(code: CodeArret, message: string, fiches: string[] = []) {
    super(message);
    this.code = code;
    this.fiches = fiches;
  }
}

const DATE_JOUR = /^\d{4}-\d{2}-\d{2}$/;
const MIN = 60_000;

/**
 * Délais de ci:local (quick 261203-0kr). ci:local dure environ 22 min ; il a dépassé 60 min sous charge (une autre
 * suite npm test en parallèle). Un délai trop court gaspille toute l'exécution ; 105 min reste près de cinq fois la
 * durée normale et détecte encore un blocage. Depuis le quick 261203-ch6, un passage peut lancer deux ci:local (tête
 * de main, puis commit du jeu), chacun au plus 105 + 120 = 225 min : pire cas d'environ 10 h 10 hors agents, sous les
 * écarts de 11 h et 13 h entre les passages de 8 h et 19 h ; un débordement fait reporter le passage suivant par le
 * verrou de la veille (`verrou_pris`), jamais deux passages en même temps.
 */
export const DELAI_CI_MS = 105 * MIN;
export const DELAI_CI_REESSAI_MS = 120 * MIN;

/**
 * Délais des sous-commandes de la préparation (quick 261203-jlz), injectables par DependancesAuto.delais ; défauts de
 * production inchangés. Une sous-commande tuée par son délai donne l'arrêt transitoire `controle_inacheve`, jamais
 * `controle_rouge` : sous charge, les scripts d'import, de contrôle et de validation dépassaient leur délai et l'arrêt
 * définitif bloquait l'automate jusqu'à `--reprendre`.
 */
export interface DelaisAuto {
  gitMs: number;
  npmCiMs: number;
  importMs: number;
  controleMs: number;
  validationMs: number;
}
export const DELAIS_AUTO: DelaisAuto = { gitMs: 2 * MIN, npmCiMs: 10 * MIN, importMs: 5 * MIN, controleMs: 5 * MIN, validationMs: 10 * MIN };
const delaisDe = (d: DependancesAuto): DelaisAuto => ({ ...DELAIS_AUTO, ...d.delais });

/**
 * Sous-commande de la préparation : tuée par son délai, arrêt transitoire `controle_inacheve` (le passage suivant
 * reprend tout) ; sinon le résultat est rendu tel quel, et une sortie non nulle reste au jugement de l'appelant
 * (`controle_rouge` en général).
 */
function executerControle(
  d: DependancesAuto,
  quoi: string,
  commande: string,
  args: string[],
  options: NonNullable<Parameters<ExecuterEnv>[2]>,
  fiches: string[] = [],
): ReturnType<ExecuterEnv> {
  const r = d.executer(commande, args, options);
  if (r.delaiDepasse === true) {
    const delai = options.timeoutMs !== undefined ? ` de ${Math.round(options.timeoutMs / 1000)} s` : '';
    throw new Arret('controle_inacheve', `${quoi} : délai${delai} dépassé, sous-commande arrêtée`, fiches);
  }
  return r;
}

/**
 * Lancement de ci:local dans le worktree dédié, en groupe de processus isolé : à l'expiration du délai, tout l'ARBRE de
 * ci-local est tué (ci-local et ses étapes : npm test, build, Playwright), descendants sortis du groupe compris (serveur
 * web et navigateurs de Playwright, lancés dans leur propre session, quick 261204-ibm) : SIGTERM, SIGKILL après 5 s.
 * Avec spawnSync, seul ci-local recevait SIGTERM et ses étapes restaient orphelines.
 */
export function lancementCiLocal(node: string, worktree: string, env: Record<string, string>, delaiMs: number): Lancement {
  return { commande: node, args: ['scripts/ci-local.ts'], cwd: worktree, env, delaiMs, libelle: 'ci:local', isole: true };
}

/**
 * Issue d'une exécution de ci:local, dans cet ordre : délai dépassé (quel que soit le code), vert (0), délai (3 : une
 * étape ou un build de test interrompu par un délai, quick 261203-jlz), verrou (code 2 avec le message du verrou ou
 * verrou tenu), interrompue (130 ou 143, ou signal, sans délai dépassé), sinon rouge.
 *
 * Cas 143 sans délai : ci-local ne renvoie de lui-même que 0, 1, 2 ou 3, et 130 ou 143 seulement sur un signal reçu
 * (surSignal). Une sortie 143 sans délai de notre côté est donc un arrêt venu d'ailleurs (Erwan, arrêt du système,
 * manque de mémoire), pas un test rouge : `ci_rouge` définitif serait faux et bloquerait jusqu'à `--reprendre`. Pas de
 * nouvel essai immédiat, pour ne pas relancer contre un arrêt voulu ; arrêt transitoire, le passage suivant reprend
 * tout. Dans tous les cas rien n'est poussé sans reçu complet et vert, et l'interrupteur d'arrêt reste le moyen
 * d'arrêter l'automate.
 */
export function issueCiLocal(r: Pick<Resultat, 'code' | 'signal' | 'delaiDepasse' | 'stdout' | 'stderr'>, dossierVerrou: string): 'vert' | 'verrou' | 'delai' | 'interrompue' | 'rouge' {
  if (r.delaiDepasse) return 'delai';
  if (r.code === 0) return 'vert';
  if (r.code === 3) return 'delai';
  if (r.code === 2 && sortieVerrouCi(`${r.stdout}\n${r.stderr}`, dossierVerrou)) return 'verrou';
  if (r.code === 143 || r.code === 130 || r.signal !== null) return 'interrompue';
  return 'rouge';
}

const dateParis = (t: Date): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
const sha256 = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex');

interface Sortie {
  version: number;
  entree: EntreeRapport;
  motifsADecider: MotifADecider[];
  markdown: string;
}

interface Journal {
  lignes: string[];
  verdicts: string[];
  coutUsd: number;
  comptes: string | null;
  fiches: string[];
  aNettoyer: boolean;
  /** Choix faits sans Erwan (décision du 2026-12-01) : jamais bloquants, dits dans l'alerte et le rapport local. */
  reserves: ReserveAuto[];
}

/** Version en ligne : journal local à blanc, `deploy-auto etat` en mode publier. Un échec devient le code d'arrêt de même nom. */
export async function versionEnLigne(d: DependancesAuto, mode: 'a_blanc' | 'publier', worktree: string): Promise<{ ok: true; courant: string | null } | { ok: false; code: CodeArret }> {
  if (mode === 'a_blanc') return { ok: true, courant: dernierCommitEnLigne(d.home, 'production') };
  const r = d.executer(d.node, ['scripts/deploy-auto.ts', 'etat'], { cwd: worktree, timeoutMs: 600_000, env: envDeBase() });
  const sortie = `${r.stdout}\n${r.stderr}`;
  const resultat = lireLigneResultat(sortie)?.resultat;
  if (resultat === 'etat_lu') {
    const courant = /^courant=([0-9a-f]{40}|aucun)(?: |$)/m.exec(sortie)?.[1];
    if (courant === undefined) return { ok: false, code: 'deploiement_refuse' };
    return { ok: true, courant: courant === 'aucun' ? null : courant };
  }
  const codes: Record<string, CodeArret> = {
    gel: 'gel',
    serveur_non_restreint: 'serveur_non_restreint',
    verrou_pris: 'verrou_pris',
    hors_ligne: 'hors_ligne',
    config_absente: 'config_absente',
    smoke_echec_retour_ok: 'smoke_echec_retour_ok',
    smoke_echec_retour_ko: 'smoke_echec_retour_ko',
  };
  return { ok: false, code: codes[resultat ?? ''] ?? 'deploiement_refuse' };
}

const codeSansMotif = (apres: string): string => apres.split('/')[0] ?? apres;
const ficheValide = (id: string): string[] => (ID_CANDIDAT.test(id) ? [id] : []);

function rapportMarkdown(d: DependancesAuto, j: Journal, code: string, mode: string, empreinte: string, erreur: string | null): string {
  const out = [`# Passage automatique du ${dateParis(d.maintenant())}, jeu ${empreinte.slice(0, 12)}`, ''];
  out.push(`- mode : ${mode}`, `- code : ${code}`, `- comptes : ${j.comptes ?? 'non calculés'}`, `- fiches concernées : ${j.fiches.length > 0 ? j.fiches.join(', ') : 'aucune'}`, `- coût des agents : ${j.coutUsd.toFixed(4)} USD`);
  if (erreur !== null) out.push(`- raison : ${enCode(erreur)}`);
  out.push('', '## Déroulé', '', ...(j.lignes.length > 0 ? j.lignes.map((l) => `- ${l}`) : ['aucune étape']), '', '## Verdicts des agents (rapport local, jamais publié)', '', ...(j.verdicts.length > 0 ? j.verdicts : ['aucun']), '');
  out.push('## Réserves (sans arrêt)', '', ...(j.reserves.length > 0 ? j.reserves.map((r) => `- ${ligneReserve(r)}`) : ['aucune']), '');
  return out.join('\n');
}

/**
 * Citation refusée d'un agent (quick 261203-0kr, diagnostic) : écrite dans les verdicts du rapport local seulement
 * (0600, hors dépôt), jamais dans le journal, l'alerte ni l'état.
 */
const citationRefusee = (r: { ok: false; citation?: string }): string => (r.citation === undefined ? '' : ` ; citation refusée ${enCode(r.citation)}`);

function resumeMotif(nom: string, r: ResultatMotif, choix: { motif: MotifRenoncement; origine: 'agents' | 'defaut' }): string {
  const base = `- motif du désistement ${enCode(nom)} : `;
  const agents = r.ok ? `${enCode(r.motif)} pour les deux agents ; citations ${r.citations.map((c) => enCode(c)).join(' et ')}` : `non concluant (${r.raison})${citationRefusee(r)}`;
  return `${base}${agents} ; retenu ${enCode(choix.motif)} (${choix.origine === 'agents' ? 'agents' : 'défaut'}) ; coût ${r.coutUsd.toFixed(4)} USD`;
}

function resumeVerdict(nom: string, q: string, r: ResultatDouble): string {
  const base = `- ${q} ${enCode(nom)} : `;
  return r.ok ? `${base}confirmé ; citations ${r.citations.map((c) => enCode(c)).join(' et ')} ; coût ${r.coutUsd.toFixed(4)} USD` : `${base}refusé (${r.raison})${citationRefusee(r)} ; coût ${r.coutUsd.toFixed(4)} USD`;
}

export async function preparerPassage(d: DependancesAuto, p: { mode: 'a_blanc' | 'publier' }): Promise<Preparation> {
  const j: Journal = { lignes: [], verdicts: [], coutUsd: 0, comptes: null, fiches: [], aNettoyer: false, reserves: [] };
  const etat = lireEtat(d.dossier);
  const empreinte = etat.derniereEmpreinte ?? '';
  const chemins = cheminsAuto(d.home, d.dossier);
  const note = (l: string): void => {
    j.lignes.push(l);
    d.journal(l);
  };
  const ecrireRapport = (code: string, erreur: string | null): string => {
    const f = path.join(chemins.rapports, `${dateParis(d.maintenant())}-${empreinte.slice(0, 12) || 'sans-empreinte'}.md`);
    ecrirePrive(f, rapportMarkdown(d, j, code, p.mode, empreinte, erreur));
    return f;
  };
  try {
    const r = await executerPassage(d, p, j, note, empreinte, chemins);
    if (r.code === 'rien_a_faire') return r;
    return { ...r, rapport: ecrireRapport(r.code, null) } as Preparation;
  } catch (e) {
    const code: CodeArret = e instanceof Arret ? e.code : 'controle_rouge';
    const message = e instanceof Error ? e.message : String(e);
    if (j.aNettoyer) {
      d.executer('git', ['reset', '--hard', '--quiet', 'origin/main'], { cwd: chemins.worktree, timeoutMs: 120_000 });
      d.executer('git', ['clean', '-fdq'], { cwd: chemins.worktree, timeoutMs: 120_000 });
    }
    const fiches = [...new Set([...j.fiches, ...(e instanceof Arret ? e.fiches : [])])];
    j.fiches = fiches;
    d.journal(`arrêt : ${code}`);
    let rapport: string | null = null;
    try {
      rapport = ecrireRapport(code, message);
    } catch {
      rapport = null;
    }
    return { code, comptes: j.comptes, fiches, rapport, empreinte };
  }
}

const VERSION_INCONNUE = 'version en ligne inconnue';

/**
 * Dépôt à jour et worktree dédié sur origin/main, dépendances installées sans scripts si le verrou npm a changé.
 * Lève `Arret` ; rend le sha de la tête d'origin/main. Sert à la préparation du jeu et à la mise en ligne de main.
 */
function worktreeSurMain(d: DependancesAuto, chemins: ReturnType<typeof cheminsAuto>, note: (l: string) => void): string {
  const wt = chemins.worktree;
  const delais = delaisDe(d);
  const gitDepot = (args: string[]): { status: number | null; stdout: string; stderr: string } => executerControle(d, `git ${args[0] ?? ''}`, 'git', args, { cwd: d.depot, timeoutMs: delais.gitMs });
  const gitWt = (args: string[]): { status: number | null; stdout: string; stderr: string } => executerControle(d, `git ${args[0] ?? ''}`, 'git', args, { cwd: wt, timeoutMs: delais.gitMs });
  if (gitDepot(['fetch', '--quiet', 'origin']).status !== 0) throw new Arret('hors_ligne', 'git fetch origin impossible');
  const tete = gitDepot(['rev-parse', 'origin/main']);
  if (tete.status !== 0) throw new Arret('controle_rouge', 'origin/main introuvable');
  const teteSha = tete.stdout.trim();
  if (existsSync(path.join(wt, '.git'))) {
    if (gitWt(['reset', '--hard', '--quiet', 'origin/main']).status !== 0) throw new Arret('controle_rouge', 'remise à zéro du worktree impossible');
    gitWt(['clean', '-fdq']);
  } else {
    if (existsSync(wt)) {
      gitDepot(['worktree', 'prune']);
      rmSync(wt, { recursive: true, force: true });
    }
    if (gitDepot(['worktree', 'add', '--quiet', '--detach', wt, 'origin/main']).status !== 0) throw new Arret('controle_rouge', 'création du worktree dédié impossible');
  }
  note(`worktree dédié prêt sur origin/main (${teteSha.slice(0, 12)})`);
  const verrouNpm = sha256(readFileSync(path.join(wt, 'package-lock.json')));
  let gardeNpm = '';
  try {
    gardeNpm = readFileSync(chemins.lockNpm, 'utf8').trim();
  } catch {
    gardeNpm = '';
  }
  if (gardeNpm !== verrouNpm || !existsSync(path.join(wt, 'node_modules'))) {
    const ci = executerControle(d, 'npm ci', 'npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund', '--silent'], { cwd: wt, timeoutMs: delais.npmCiMs, env: envDeBase() });
    if (ci.status !== 0) throw new Arret('controle_rouge', 'npm ci a échoué dans le worktree dédié');
    ecrirePrive(chemins.lockNpm, `${verrouNpm}\n`);
    note('dépendances installées (npm ci sans scripts)');
  }
  return teteSha;
}

/**
 * ci:local complet sur un commit exact du worktree dédié, sauf si une exécution manuelle tient le verrou. Groupe de
 * processus isolé ; délai dépassé : un seul nouvel essai plus long, puis arrêt transitoire (quick 261203-0kr).
 * L'automate ne supprime jamais le dossier du verrou partagé : un verrou au pid mort est repris par ci-local lui-même
 * (IN-05). Le reçu est par SHA : celui de la tête de main ne couvre jamais le commit du jeu (quick 261203-ch6).
 */
async function ciLocalSurCommit(d: DependancesAuto, chemins: ReturnType<typeof cheminsAuto>, sha: string, note: (l: string) => void, fiches: string[]): Promise<void> {
  const wt = chemins.worktree;
  const env = envDeBase();
  const gitMs = delaisDe(d).gitMs;
  const gitWt = (args: string[]): { status: number | null; stdout: string; stderr: string } => executerControle(d, `git ${args[0] ?? ''}`, 'git', args, { cwd: wt, timeoutMs: gitMs }, fiches);
  if (verrouTenu(chemins.verrouCi)) throw new Arret('verrou_pris', 'ci:local est déjà en cours (verrou tenu)', fiches);
  let ci = await d.lancer(lancementCiLocal(d.node, wt, env, DELAI_CI_MS));
  let issue = issueCiLocal(ci, chemins.verrouCi);
  /** Une issue 'delai' vient-elle de la sortie 3 de ci:local (étape ou build de test), sans délai dépassé de notre côté ? */
  const sortie3 = (r: typeof ci): boolean => r.code === 3 && !r.delaiDepasse;
  if (issue === 'delai') {
    const premiereSortie3 = sortie3(ci);
    // Le Lanceur isolé a déjà tué tout le groupe de la première exécution avant de rendre son résultat.
    if (premiereSortie3) {
      note(`ci:local : une étape ou un build de test a dépassé son délai (sortie 3), processus arrêtés, nouvel essai avec ${DELAI_CI_REESSAI_MS / MIN} min`);
    } else {
      note(`ci:local : délai de ${DELAI_CI_MS / MIN} min dépassé, processus arrêtés, nouvel essai avec ${DELAI_CI_REESSAI_MS / MIN} min`);
    }
    if (verrouTenu(chemins.verrouCi)) throw new Arret('verrou_pris', 'ci:local : verrou tenu par une autre exécution avant le nouvel essai', fiches);
    if (gitWt(['reset', '--hard', '--quiet', sha]).status !== 0) throw new Arret('controle_rouge', 'remise du worktree sur le commit impossible avant le nouvel essai', fiches);
    gitWt(['clean', '-fdq']);
    const reste = gitWt(['status', '--porcelain', '--untracked-files=all']);
    const tete = gitWt(['rev-parse', 'HEAD']);
    if (reste.status !== 0 || reste.stdout.trim() !== '' || tete.stdout.trim() !== sha) throw new Arret('controle_rouge', 'worktree non propre ou hors du commit avant le nouvel essai de ci:local', fiches);
    ci = await d.lancer(lancementCiLocal(d.node, wt, env, DELAI_CI_REESSAI_MS));
    issue = issueCiLocal(ci, chemins.verrouCi);
    if (issue === 'delai') {
      const precision = premiereSortie3 || sortie3(ci) ? " (délai de ci:local, d'une étape ou d'un build de test)" : '';
      throw new Arret('ci_inachevee', `ci:local : délai dépassé deux fois (${DELAI_CI_MS / MIN} puis ${DELAI_CI_REESSAI_MS / MIN} min)${precision}`, fiches);
    }
  }
  if (issue === 'verrou') throw new Arret('verrou_pris', 'ci:local a trouvé le verrou tenu', fiches);
  if (issue === 'interrompue') throw new Arret('ci_inachevee', `ci:local arrêté de l'extérieur (code ${String(ci.code)}, signal ${String(ci.signal)})`, fiches);
  if (issue === 'rouge') throw new Arret('ci_rouge', `ci:local en échec (code ${String(ci.code)})`, fiches);
  const recu = verifierRecu(d.home, sha);
  if (!recu.ok) throw new Arret('ci_rouge', `reçu de ci:local refusé : ${recu.motif}`, fiches);
  note('ci:local complet et vert sur ce commit');
}

type Situation = { etat: 'a_jour' } | { etat: 'en_retard'; courant: string; raison: string } | { etat: 'inconnu'; raison: string };

/**
 * Situe la version en ligne par rapport à la tête de main (quick 261203-ch6). `a_jour` : la tête est en ligne, ou le
 * site n'a pas changé depuis la version en ligne. `en_retard` : version en ligne ancêtre connu de la tête et site
 * changé depuis. `inconnu` : aucune version courante, commit absent de l'historique ou hors de la lignée de la tête.
 */
async function situerEnLigne(d: DependancesAuto, mode: 'a_blanc' | 'publier', wt: string, tete: string): Promise<Situation> {
  const enLigne = await versionEnLigne(d, mode, wt);
  if (!enLigne.ok) throw new Arret(enLigne.code, 'version en ligne illisible');
  const courant = enLigne.courant;
  if (courant === null) return { etat: 'inconnu', raison: VERSION_INCONNUE };
  if (courant === tete) return { etat: 'a_jour' };
  if (d.executer('git', ['merge-base', '--is-ancestor', courant, tete], { cwd: wt, timeoutMs: 120_000 }).status !== 0) {
    return { etat: 'inconnu', raison: `version en ligne ${courant.slice(0, 12)} absente de l'historique ou hors de la lignée de main` };
  }
  const horsSite = lireCheminsHorsSite(readFileSync(path.join(wt, '.github', 'workflows', 'ci.yml'), 'utf8'));
  const t = await siteTouche(d.lancer, wt, courant, tete, horsSite);
  return t.touche ? { etat: 'en_retard', courant, raison: t.raison } : { etat: 'a_jour' };
}

type SansRapport = Exclude<Preparation, { code: CodeArret }> | { code: 'pret'; sha: string; comptes: string; fiches: string[]; rapport: string; empreinte: string; reserves: ReserveAuto[] };

async function executerPassage(
  d: DependancesAuto,
  p: { mode: 'a_blanc' | 'publier' },
  j: Journal,
  note: (l: string) => void,
  empreinte: string,
  chemins: ReturnType<typeof cheminsAuto>,
): Promise<SansRapport> {
  const wt = chemins.worktree;
  const env = envDeBase();
  const delais = delaisDe(d);
  const gitWt = (args: string[]): { status: number | null; stdout: string; stderr: string } => executerControle(d, `git ${args[0] ?? ''}`, 'git', args, { cwd: wt, timeoutMs: delais.gitMs });
  const aujourdhui = dateParis(d.maintenant());

  // (1) Octets amont gardés par la veille, empreinte revérifiée.
  const etat = lireEtat(d.dossier);
  if (etat.dernierAmont === null || etat.derniereEmpreinte === null) return { code: 'rien_a_faire', empreinte: '' };
  if (!existsSync(etat.dernierAmont)) throw new Arret('controle_rouge', 'octets amont gardés introuvables');
  const octets = readFileSync(etat.dernierAmont);
  if (sha256(octets) !== etat.derniereEmpreinte) throw new Arret('controle_rouge', "empreinte des octets amont différente de celle de l'état de la veille");
  const amont = etat.dernierAmont;

  // (2) Dépôt à jour, worktree dédié sur origin/main, dépendances installées sans scripts.
  const teteSha = worktreeSurMain(d, chemins, note);
  j.aNettoyer = true;

  // (3) Garde de version en ligne (décision d'Erwan du 2026-12-03, quick 261203-ch6) : en mode publication, la tête de
  // main a déjà été mise en ligne par le passage (mettreMainEnLigne) avant la préparation. Une tête de nouveau en avance
  // ici (course entre les deux) donne `main_a_avance` ; une version en ligne qu'on ne sait pas situer donne
  // `main_non_deploye`. À blanc : journal seulement, jamais d'arrêt, pour une répétition fidèle au mode publication.
  const situation = await situerEnLigne(d, p.mode, wt, teteSha);
  if (situation.etat === 'inconnu') {
    if (p.mode === 'publier') throw new Arret('main_non_deploye', situation.raison);
    note(situation.raison === VERSION_INCONNUE ? 'avertissement : version en ligne inconnue (journal local sans ligne), poursuite à blanc' : `avertissement : ${situation.raison}, poursuite à blanc`);
  } else if (situation.etat === 'en_retard') {
    if (p.mode === 'publier') throw new Arret('main_a_avance', `${situation.raison} : main a avancé depuis sa vérification par ce passage`);
    note(`à blanc : main ${teteSha.slice(0, 12)} n'est pas en ligne (${situation.raison}) ; en mode publication, l'automate la mettrait en ligne avant le jeu`);
  }

  // (4) Répétition à blanc de l'import, gardes connues avant tout calcul coûteux. Depuis le 2026-12-01, un désistement
  // sans motif et une date au mois ne sont plus des arrêts : ils deviennent des réserves aux étapes (7) et (7 bis).
  const rb = executerControle(d, "répétition à blanc de l'import", d.node, ['scripts/import-datagouv.ts', '--dry-run', '--format', 'json', '--file', amont, '--root', wt], { cwd: wt, timeoutMs: delais.importMs, env });
  let sortie: Sortie;
  try {
    sortie = JSON.parse(rb.stdout) as Sortie;
  } catch {
    throw new Arret('controle_rouge', `répétition à blanc illisible (code ${String(rb.status)})`);
  }
  const entree = sortie.entree;
  const classement: ClassementVeille = classerVeille(entree);
  j.comptes = comptesVeille(classement);
  const mouvements: Mouvement[] = [];
  for (const m of [...classement.sorties, ...classement.entrees, ...classement.retours, ...classement.autres]) if (!mouvements.some((x) => x.idAmont === m.idAmont)) mouvements.push(m);
  if (entree.conflits.length > 0) throw new Arret('conflit_import', `${entree.conflits.length} conflit(s) signalé(s) par l'import`);
  if (entree.gardeVolume?.refus === true) throw new Arret('garde_volume', `${entree.gardeVolume.disparus} identifiant(s) disparu(s) sur ${entree.gardeVolume.precedent}`);
  if (rb.status !== 0) throw new Arret('controle_rouge', `répétition à blanc en échec (code ${String(rb.status)})`);
  // Mouvements datés au mois seulement (AAAA-MM) : importés en brouillon, jamais vérifiés ni marqués relus.
  const auMois = new Set([...mouvements.filter((m) => !DATE_JOUR.test(m.date)).map((m) => m.idAmont), ...classement.decisions.filter((x) => !DATE_JOUR.test(x.date)).map((x) => x.idAmont)]);
  const personnes = new Set([...mouvements.map((m) => m.idAmont), ...classement.decisions.map((x) => x.idAmont)]);
  if (personnes.size > MAX_PERSONNES) throw new Arret('volume_anormal', `${personnes.size} personnes concernées (au plus ${MAX_PERSONNES})`);
  if (!classement.notable && entree.plans.every((x) => x.avant !== null)) {
    note('aucun changement de statut ni personne nouvelle : rien à faire');
    return { code: 'rien_a_faire', empreinte };
  }
  note(`jeu du ${entree.instantane.miseAJour} : ${j.comptes}`);

  // (5) Lignes de correspondances des personnes nouvelles, par règles fixes.
  const pris = idsPris(wt);
  const regles = lireReglesTypeSource(wt);
  const lignes: LigneCorrespondanceAuto[] = [];
  for (const x of classement.decisions.filter((y) => y.genre === 'correspondance')) {
    const r = ligneCorrespondance(ligneAmont(octets, x.idAmont) as Parameters<typeof ligneCorrespondance>[0], pris, regles);
    if ('refus' in r) throw new Arret(r.refus, r.raison, []);
    pris.add(r.entree.id);
    lignes.push(r);
    j.fiches.push(r.entree.id);
    if (r.repli === true) j.reserves.push({ genre: 'identite_repli', fiche: r.entree.id });
    // Règle D-02 : personne nouvelle jamais déclarée qui renonce, motif fixe sans appel d'agent.
    if (r.entree.motif === 'non_candidat') j.reserves.push({ genre: 'motif', fiche: r.entree.id, motif: 'non_candidat', origine: 'defaut' });
  }
  const ficheDe = (idAmont: string, repli: string): string => lignes.find((l) => l.idAmont === idAmont)?.entree.id ?? repli;
  for (const m of mouvements) j.fiches.push(...ficheValide(ficheDe(m.idAmont, m.id)));
  j.fiches = [...new Set(j.fiches)];

  // (6) Configuration de l'agent.
  let cfg: ConfigAgent;
  try {
    cfg = lireConfigAgent(d.home, d.dossier);
  } catch {
    throw new Arret('config_absente', "configuration de l'agent absente ou refusée");
  }

  // (7) Statuts : deux agents par statut, sur le texte de la source récupéré par le code. Le nom de famille de la fiche
  // (ligne écrite par règles fixes, ou ligne existante de la table) doit figurer dans la source (WR-04). Un statut non
  // confirmé, ou daté au mois, n'arrête rien (décision du 2026-12-01) : importé en brouillon, jamais marqué relu, la
  // production garde l'ancien statut relu ; réserve dite dans l'alerte.
  const tableAvant = lireCorrespondances(lireYamlPlafonne(readFileSync(path.join(wt, 'data', 'import', 'correspondances.yaml'), 'utf8'), 'correspondances.yaml'));
  const aVerifier: { m: Mouvement; code: CodeStatut; nom: string; nomFamille: string; fiche: string }[] = [];
  for (const m of mouvements) {
    const code = codeSansMotif(m.apres);
    if (!Object.hasOwn(LIBELLES_CODE, code)) throw new Arret('controle_rouge', `code de statut amont inattendu : ${code}`);
    const nomFamille = lignes.find((l) => l.idAmont === m.idAmont)?.entree.nom ?? (Object.hasOwn(tableAvant, m.idAmont) ? tableAvant[m.idAmont]?.nom : undefined);
    if (nomFamille === undefined || nomFamille === '') throw new Arret('controle_rouge', 'nom de famille introuvable pour un statut à vérifier', ficheValide(ficheDe(m.idAmont, m.id)));
    aVerifier.push({ m, code: code as CodeStatut, nom: ligneAmont(octets, m.idAmont).nom, nomFamille, fiche: ficheDe(m.idAmont, m.id) });
  }
  const textesSource = new Map<string, string>();
  const confirmes: typeof aVerifier = [];
  const reserver = (r: ReserveAuto): void => {
    if ('fiche' in r && ID_CANDIDAT.test(r.fiche)) j.reserves.push(r);
  };
  for (const v of aVerifier) {
    const t = await d.recupererTexte(v.m.url);
    if (!t.ok) throw new Arret('source_inaccessible', `source du statut inaccessible (${t.echec})`, ficheValide(v.fiche));
    textesSource.set(v.m.idAmont, t.texte);
    if (auMois.has(v.m.idAmont)) {
      j.verdicts.push(`- statut ${enCode(v.code)} au ${enCode(v.m.date)} ${enCode(v.nom)} : date au mois, non vérifié, laissé en brouillon`);
      reserver({ genre: 'statut_non_relu', fiche: v.fiche, raison: RAISON_NON_RELU.dateAuMois });
      continue;
    }
    const q: QuestionAgent = { genre: 'statut', personne: v.nom, code: v.code, date: v.m.date, nomFamille: v.nomFamille };
    const res = await verifierAvecDeuxAgents({ cfg, question: q, texte: t.texte, lancer: d.lancer });
    j.coutUsd += res.coutUsd;
    j.verdicts.push(resumeVerdict(v.nom, `statut ${v.code} au ${v.m.date}`, res));
    if (!res.ok) {
      reserver({ genre: 'statut_non_relu', fiche: v.fiche, raison: RAISON_NON_RELU.doute });
      continue;
    }
    confirmes.push(v);
  }
  note(`${confirmes.length} statut(s) confirmé(s) par deux agents, ${aVerifier.length - confirmes.length} laissé(s) en brouillon`);

  // (7 bis) Motif de chaque désistement d'une personne connue sans motif dans la table : deux agents sur le texte de la
  // source et le texte amont `statut_detail` (bloc non fiable du prompt seulement), sinon défaut fixe (reserves-auto.ts).
  // Le nom de famille (comme à l'étape 7) sert à choisir les extraits d'une source longue ; absent : nom complet seul.
  const motifs: { idAmont: string; motif: MotifRenoncement }[] = [];
  for (const md of [...(entree.motifsADecider ?? [])].sort((a, b) => (a.idAmont < b.idAmont ? -1 : a.idAmont > b.idAmont ? 1 : 0))) {
    const l = ligneAmont(octets, md.idAmont);
    const textes = [textesSource.get(md.idAmont) ?? '', l.statut_detail ?? ''].filter((t) => t.trim() !== '');
    const nomFamille = lignes.find((x) => x.idAmont === md.idAmont)?.entree.nom ?? (Object.hasOwn(tableAvant, md.idAmont) ? tableAvant[md.idAmont]?.nom : undefined);
    const res: ResultatMotif =
      textes.length === 0
        ? { ok: false, raison: 'insuffisant', coutUsd: 0 }
        : await classerMotifAvecDeuxAgents({ cfg, personne: l.nom, ...(nomFamille !== undefined && nomFamille !== '' ? { nomFamille } : {}), textes, lancer: d.lancer });
    j.coutUsd += res.coutUsd;
    const choix = choisirMotif(res.ok ? { ok: true, motif: res.motif } : { ok: false }, md.avant);
    j.verdicts.push(resumeMotif(l.nom, res, choix));
    motifs.push({ idAmont: md.idAmont, motif: choix.motif });
    reserver({ genre: 'motif', fiche: md.id, motif: choix.motif, origine: choix.origine });
    j.fiches.push(...ficheValide(md.id));
  }
  j.fiches = [...new Set(j.fiches)];

  // Périmètre d'équité de production avant toute écriture, pour dire la sortie des thèmes (ADR-066).
  const perimetreAvant = perimetreProduction(wt);

  // (8) Motifs (seule écriture admise dans une ligne existante), correspondances, (9) import réel, mises à jour
  // mécaniques, contrôles.
  if (motifs.length > 0) ecrireMotifs(wt, motifs);
  if (lignes.length > 0) ecrireCorrespondances(wt, lignes);
  const imp = executerControle(d, 'import réel', d.node, ['scripts/import-datagouv.ts', '--file', amont, '--root', wt], { cwd: wt, timeoutMs: delais.importMs, env });
  if (imp.status !== 0) throw new Arret('controle_rouge', `import réel refusé (code ${String(imp.status)})`);
  miseAJourMecanique(wt, entree.instantane.nom, entree.instantane.miseAJour, entree.instantane.lignes);
  for (const [nom, args] of [
    ['cohérence instantané et fiches', ['scripts/import-datagouv.ts', '--check', '--root', wt]],
    ['ids.lock', ['scripts/ids.ts', '--root', wt, '--check']],
  ] as [string, string[]][]) {
    if (executerControle(d, `contrôle ${nom}`, d.node, args, { cwd: wt, timeoutMs: delais.controleMs, env }).status !== 0) throw new Arret('controle_rouge', `contrôle en échec : ${nom}`);
  }
  note('import écrit, contrôles de cohérence et ids.lock verts');

  // (10) Couverture : constat « programme non publié » par deux agents pour chaque personne qui entre dans le périmètre.
  const table = lireCorrespondances(lireYamlPlafonne(readFileSync(path.join(wt, 'data', 'import', 'correspondances.yaml'), 'utf8'), 'correspondances.yaml'));
  const idAmontDe = (id: string): string | null => Object.entries(table).find(([, e]) => e.id === id)?.[0] ?? null;
  const ecarts = ecartsCouverture(wt);
  const urls: Record<string, string[]> = {};
  for (const id of ecarts.aAjouter) {
    const idAmont = idAmontDe(id);
    if (idAmont === null) throw new Arret('controle_rouge', `fiche ${id} absente de la table de correspondances`, ficheValide(id));
    const l = ligneAmont(octets, idAmont) as { nom: string; source: { url: string }; liens?: Record<string, string> };
    const candidates = [l.liens?.campagne, l.liens?.parti, l.source.url].filter((u): u is string => typeof u === 'string' && u !== '');
    const textes: string[] = [];
    urls[id] = [];
    for (const u of [...new Set(candidates)]) {
      const t = await d.recupererTexte(u);
      if (!t.ok) throw new Arret('source_inaccessible', `source consultée pour le programme inaccessible (${t.echec})`, ficheValide(id));
      textes.push(t.texte);
      if (!urls[id].includes(t.url)) urls[id].push(t.url);
    }
    // Une part du budget de texte par source (WR-03) ; constat d'absence : appréciation des agents sur les pages lues.
    // Nom de famille de la table : extraits d'une page longue autour du nom (quick 261203-0kr).
    const nomFamille = Object.hasOwn(table, idAmont) ? table[idAmont]?.nom : undefined;
    const question: QuestionAgent = { genre: 'programme', personne: l.nom, ...(nomFamille !== undefined && nomFamille !== '' ? { nomFamille } : {}) };
    const res = await verifierAvecDeuxAgents({ cfg, question, texte: textes, lancer: d.lancer });
    j.coutUsd += res.coutUsd;
    j.verdicts.push(resumeVerdict(l.nom, 'programme non publié', res));
    if (!res.ok) throw new Arret(res.raison === 'infirme' ? 'programme_signale' : 'doute_agent', `constat de programme non confirmé (${res.raison})`, ficheValide(id));
    j.fiches.push(id);
  }
  j.fiches = [...new Set(j.fiches)];

  // (11) Couverture et cases par gabarits, relecture par l'agent (cases d'abord, statuts ensuite).
  synchroniserCouverture(wt, urls, aujourdhui);
  let cases: { theme: string; candidat: string }[];
  try {
    cases = ecrireCasesManquantes(wt, aujourdhui, new Set(ecarts.aAjouter));
  } catch (e) {
    if (e instanceof CasesNonVerifiees) throw new Arret('controle_rouge', e.message, e.ids.flatMap(ficheValide));
    throw e;
  }
  const relecture = relireParAgent(
    wt,
    { cases, statuts: confirmes.map((v) => ({ candidat: v.fiche, code: v.code })) },
    aujourdhui,
    d.maintenant,
  );
  if (!relecture.ok) throw new Arret('controle_rouge', `relecture refusée pour ${relecture.refus} : ${relecture.messages.slice(-1)[0] ?? ''}`);
  note(`${cases.length} case(s) écrite(s), ${relecture.relus} élément(s) relu(s) par l'agent`);
  // Sortie des thèmes (décision d'Erwan du 2026-12-01, ADR-066) : une personne sortie du périmètre de production qui
  // avait des mesures publiées est dite par une réserve fermée ; aucune écriture, aucun arrêt, aucun agent.
  const perimetreApres = perimetreProduction(wt);
  for (const id of [...perimetreAvant].filter((x) => !perimetreApres.has(x)).sort()) {
    const n = mesuresPubliees(wt, id);
    if (n === 0) continue;
    reserver({ genre: 'mesures_retirees', fiche: id, nombre: Math.min(n, NOMBRE_MESURES_MAX) });
    j.fiches.push(...ficheValide(id));
    note(`sortie des thèmes : ${n} mesure(s) publiée(s) ne sont plus affichées dans les thèmes`);
  }
  j.fiches = [...new Set(j.fiches)];
  if (j.reserves.length > 0) note(`${j.reserves.length} réserve(s) sans arrêt`);

  // (12) Validation de production, garde de périmètre sur le diff indexé, puis commit.
  if (executerControle(d, 'validation de production', d.node, ['scripts/validate.ts', '--root', wt, '--mode', 'production'], { cwd: wt, timeoutMs: delais.validationMs, env }).status !== 0) {
    throw new Arret('controle_rouge', 'validation de production en échec');
  }
  d.apresEcriture?.(wt);
  const ajout = gitWt(['add', '--all', '--', 'data', 'src/content/candidats', 'src/content/couverture', 'relecture', 'ids.lock', 'LICENSE']);
  if (ajout.status !== 0) throw new Arret('controle_rouge', 'git add impossible');
  const perimetre = verifierPerimetre(wt, (c, a, o) => executerControle(d, 'garde de périmètre', c, a, o ?? {}));
  const hors = gitWt(['status', '--porcelain', '--untracked-files=all']).stdout.split('\n').filter((l) => l !== '' && !/^[AMDR] /.test(l));
  if (!perimetre.ok || hors.length > 0) {
    const raisons = perimetre.ok ? [] : perimetre.raisons.map((r) => `${r.raison} : ${r.fichier}`);
    throw new Arret('perimetre_ecriture', [...raisons, ...hors.map((l) => `hors périmètre : ${l.slice(3)}`)].join(' ; '));
  }
  // Message et identité construits depuis les constantes du marqueur de reprise (quick 261208-gbf) : mêmes valeurs.
  const message = `${SUJET_IMPORT_AUTO}, jeu data.gouv du ${entree.instantane.miseAJour} (${empreinte.slice(0, 12)})`;
  const commit = gitWt(['-c', `user.name=${IDENTITE_AUTOMATE.nom}`, '-c', `user.email=${IDENTITE_AUTOMATE.email}`, '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', message, '-m', j.comptes]);
  if (commit.status !== 0) throw new Arret('controle_rouge', 'git commit impossible');
  const sha = gitWt(['rev-parse', 'HEAD']).stdout.trim();
  j.aNettoyer = false;
  note(`commit local ${sha.slice(0, 12)}`);

  // (14) ci:local complet sur ce commit exact (ciLocalSurCommit).
  await ciLocalSurCommit(d, chemins, sha, note, j.fiches);

  return { code: 'pret', sha, comptes: j.comptes, fiches: j.fiches, rapport: '', empreinte, reserves: j.reserves };
}

/**
 * Message de scripts/ci-local.ts quand son verrou est pris (code de sortie 2) : `ci:local : ` suivi du message de
 * VerrouPris (scripts/lib/ci-local.ts). Épinglé par un test de contrat qui lance le vrai `executer` de ci-local.
 */
export const MESSAGE_VERROU_CI = /^ci:local : une autre exécution tourne déjà /m;

/** Délai pendant lequel ci-local tient pour pris un verrou encore sans fichier pid (prendreVerrou, scripts/lib/ci-local.ts). */
const VERROU_SANS_PID_MS = MIN;

/**
 * Verrou de ci:local, lu comme ci-local le lit (WR-08) : dossier contenant le pid d'un processus vivant, ou dossier
 * sans pid lisible créé il y a moins d'une minute (le détenteur n'a pas encore écrit son pid).
 */
export function verrouTenu(dossier: string, maintenant: number = Date.now()): boolean {
  let creeLe: number;
  try {
    creeLe = statSync(dossier).mtimeMs;
  } catch {
    return false;
  }
  let pid: number | null = null;
  try {
    const n = Number.parseInt(readFileSync(path.join(dossier, 'pid'), 'utf8').trim(), 10);
    pid = Number.isInteger(n) && n > 0 ? n : null;
  } catch {
    pid = null;
  }
  if (pid === null) return maintenant - creeLe < VERROU_SANS_PID_MS;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/**
 * Sortie 2 de ci:local due au verrou (WR-08) : son message dédié (lu même si l'exécution manuelle qui tenait le verrou
 * a fini entre-temps), ou, en cas d'ambiguïté (sortie illisible), un verrou encore tenu au sens de ci-local, y compris
 * sans fichier pid. Le doute donne `verrou_pris`, transitoire, jamais `ci_rouge`.
 */
export function sortieVerrouCi(sortie: string, dossier: string, maintenant: number = Date.now()): boolean {
  return MESSAGE_VERROU_CI.test(sortie) || verrouTenu(dossier, maintenant);
}

// ---------------------------------------------------------------------------------------------------------------
// Plan 10.3-09 : passage complet (mode, verrou, boîte d'envoi, reprise, préparation, poussée, déploiement, alertes).
// Aucun pingHealthchecks ici : un contrôle partagé avec la veille masquerait la panne de l'une par le succès de l'autre.
// La supervision de l'automate passe par ses alertes et par `npm run veille -- etat`.
// ---------------------------------------------------------------------------------------------------------------

export interface OptionsAuto {
  reprendre?: boolean;
  sansAlerte?: boolean;
}

export interface ResultatAuto {
  code: CodeAuto;
  /** 0 issue (ou interrupteur), 3 arrêt, 1 exception inattendue rattrapée. */
  sortie: 0 | 1 | 3;
  sha: string | null;
  rapport: string | null;
}

type PhaseAuto = EtatAuto['phase'];

/** Traduction de la ligne `resultat=` de deploy:auto : code de l'automate et phase qui en découle. */
export const SUITE_DEPLOIEMENT: Record<string, { code: CodeAuto; phase: PhaseAuto }> = {
  publie: { code: 'publie', phase: 'repos' },
  deja_en_ligne: { code: 'deja_en_ligne', phase: 'repos' },
  smoke_echec_retour_ok: { code: 'smoke_echec_retour_ok', phase: 'retenu' },
  smoke_echec_retour_ko: { code: 'smoke_echec_retour_ko', phase: 'retenu' },
  serveur_non_restreint: { code: 'serveur_non_restreint', phase: 'retenu' },
  gel: { code: 'gel', phase: 'pousse_non_deploye' },
  verrou_pris: { code: 'verrou_pris', phase: 'pousse_non_deploye' },
  hors_ligne: { code: 'hors_ligne', phase: 'pousse_non_deploye' },
  deploiement_refuse: { code: 'deploiement_refuse', phase: 'pousse_non_deploye' },
  config_absente: { code: 'config_absente', phase: 'pousse_non_deploye' },
};

/** Issues qui sont annoncées à chaque fois (une publication n'est jamais « déjà dite »). */
// `reprise_epuisee` (quick 261208-gbf) : deux statuts épuisés sous la même empreinte sont deux alertes ; l'unicité vient
// du compteur de la reprise (une seule alerte par statut, au troisième refus).
// `revue_epuisee` (quick 261211-3o6) : de même, une alerte par mesure épuisée, au troisième refus.
// `theme_ouvert` et `theme_bloque` (quick 261211-4n4) : chaque ouverture est dite ; l'unicité d'un blocage vient de son
// empreinte gardée dans l'état (blocagesThemes), pas de la dernière alerte.
const TOUJOURS_ANNONCEES: readonly CodeAuto[] = ['publie', 'deja_en_ligne', 'main_en_ligne', 'reprise_epuisee', 'revue_epuisee', 'theme_ouvert', 'theme_bloque'];
const SHA40 = /^[0-9a-f]{40}$/;
const REPORTS_VERROU_ALERTE = 3;

interface Passage {
  d: DependancesAuto;
  o: OptionsAuto;
  etat: EtatAuto;
  mode: 'a_blanc' | 'publier';
  chemins: ReturnType<typeof cheminsAuto>;
}

const modeLisible = (m: 'a_blanc' | 'publier'): string => (m === 'publier' ? 'publication' : 'à blanc');

function sauver(p: Passage, code: CodeAuto): void {
  p.etat.dernierCode = code;
  p.etat.dernierPassage = p.d.maintenant().toISOString();
  ecrireEtatAuto(p.d.dossier, p.etat);
}

async function envoyerTexte(p: Passage, texte: string): Promise<boolean> {
  const r = await envoyerAlerteAuto(texte, { executer: p.d.executer, fetch: p.d.fetch, sansAlerte: false });
  // Telegram configuré : seul son succès compte. Non configuré : la notification macOS tient lieu d'envoi.
  return r.telegram || (r.incident === 'Telegram non configuré' && r.mac);
}

async function vider(p: Passage): Promise<void> {
  if (p.o.sansAlerte === true || p.etat.boite.length === 0) return;
  const r = await viderBoite(p.etat.boite, (t) => envoyerTexte(p, t));
  p.etat.boite = r.restantes;
}

interface ContenuAlerte {
  code: CodeAuto;
  empreinte: string | null;
  comptes?: string | null;
  sha?: string | null;
  rapport?: string | null;
  fiches?: string[];
  mode?: 'a_blanc' | 'publier';
  reserves?: ReserveAuto[];
}

/** Une même alerte (code, empreinte) n'est envoyée qu'une fois, sauf les publications. Un envoi raté va en boîte. */
async function alerter(p: Passage, a: ContenuAlerte): Promise<void> {
  if (p.o.sansAlerte === true) return;
  const dejaDit = !TOUJOURS_ANNONCEES.includes(a.code) && p.etat.derniereAlerte?.code === a.code && p.etat.derniereAlerte.empreinte === a.empreinte;
  if (dejaDit) return;
  const texte = texteAlerteAuto({ code: a.code, mode: a.mode ?? p.mode, comptes: a.comptes ?? null, sha: a.sha ?? null, rapport: a.rapport ?? null, fiches: a.fiches ?? [], home: p.d.home, reserves: a.reserves ?? [] });
  let envoye = false;
  try {
    envoye = await envoyerTexte(p, texte);
  } catch {
    envoye = false;
  }
  if (!envoye) {
    const b = ajouterBoite(p.etat.boite, texte);
    p.etat.boite = b.boite;
    p.etat.perdues += b.perdues;
  }
  p.etat.derniereAlerte = { code: a.code, empreinte: a.empreinte };
}

function termine(p: Passage, code: CodeAuto, sortie: 0 | 3, sha: string | null, rapport: string | null): ResultatAuto {
  sauver(p, code);
  p.d.journal(`auto : ${code} (${p.mode})${sha !== null ? ` commit ${sha.slice(0, 12)}` : ''}`);
  return { code, sortie, sha, rapport };
}

/**
 * Dernière ligne `resultat=` de deploy:auto ; tout autre texte devient un refus (aucune confiance dans le reste).
 * Double contrôle par le code de sortie, dans le seul sens prudent : une issue de succès (code de sortie 0 attendu,
 * `publie` ou `deja_en_ligne`) annoncée avec un autre code de sortie devient un refus, qui garde la phase
 * `pousse_non_deploye` et fait relire la version en ligne au passage suivant. Une issue d'échec est toujours crue.
 */
export function lireResultat(sortie: string, status: number | null = null): string {
  // Contrat unique avec scripts/lib/deploiement/auto.ts : même analyseur que l'écriture (aller-retour testé là-bas).
  const dernier = lireLigneResultat(sortie)?.resultat ?? '';
  if (!Object.hasOwn(SUITE_DEPLOIEMENT, dernier)) return 'deploiement_refuse';
  if (status !== null && (dernier === 'publie' || dernier === 'deja_en_ligne') && status !== 0) return 'deploiement_refuse';
  return dernier;
}

/**
 * Raison d'un refus de déploiement, pour le journal local : les deux dernières lignes de sortie avant `resultat=`
 * (deploy:auto n'y écrit ni hôte, ni utilisateur, ni URL, ni chemin de clé), 300 caractères au plus.
 */
export function raisonDeploiement(sortie: string): string {
  const lignes = sortie.split('\n').map((l) => l.trim()).filter((l) => l !== '' && !l.startsWith('resultat='));
  return lignes.slice(-2).join(' / ').replace(/sk-ant-[A-Za-z0-9_-]+/g, '<jeton>').slice(0, 300);
}

/** Écrit au journal la raison d'une issue de déploiement qui n'est pas un succès. */
function noterRefus(d: DependancesAuto, resultat: string, sortie: string): void {
  if (resultat === 'publie' || resultat === 'deja_en_ligne') return;
  d.journal(`auto : déploiement ${resultat} : ${raisonDeploiement(sortie) || 'aucune sortie'}`);
}

/** Applique un résultat de déploiement (ou un code d'arrêt équivalent) à l'état, alerte, et termine le passage. */
async function appliquerSuite(p: Passage, resultat: string, sha: string): Promise<ResultatAuto> {
  const suite = SUITE_DEPLOIEMENT[resultat] ?? (SUITE_DEPLOIEMENT.deploiement_refuse as { code: CodeAuto; phase: PhaseAuto });
  const e = p.etat;
  const empreinte = e.empreinteEnCours;
  p.etat.phase = suite.phase;
  if (suite.phase === 'repos') {
    e.empreinteTraitee = e.empreinteEnCours ?? e.empreinteTraitee;
    e.empreinteEnCours = null;
  }
  // Quick 261211-4n4 (OUV-8) : la mise en ligne d'un commit d'ouverture (y compris en reprise d'un pousse_non_deploye)
  // est dite `theme_ouvert`.
  const code: CodeAuto = suite.code === 'publie' && e.reserves.some((r) => r.genre === 'theme_ouvert') ? 'theme_ouvert' : suite.code;
  const contenu: ContenuAlerte = { code, empreinte, comptes: e.comptes, sha, rapport: e.rapport, fiches: e.fiches, mode: 'publier', reserves: e.reserves };
  await alerter(p, contenu);
  if (suite.phase === 'repos') e.sha = null;
  return termine(p, code, suite.phase === 'repos' ? 0 : 3, sha, e.rapport);
}

/** Lance deploy:auto deployer <sha> dans le worktree dédié et applique le résultat. */
async function deployer(p: Passage, sha: string): Promise<ResultatAuto> {
  const r = p.d.executer(p.d.node, ['scripts/deploy-auto.ts', 'deployer', sha], { cwd: p.chemins.worktree, timeoutMs: 45 * MIN, env: envDeBase() });
  const sortie = `${r.stdout}\n${r.stderr}`;
  const resultat = lireResultat(sortie, r.status);
  noterRefus(p.d, resultat, sortie);
  return appliquerSuite(p, resultat, sha);
}

/** Reprise d'un commit poussé mais non déployé : aucun nouveau commit, aucune réécriture d'historique. */
async function reprendreDeploiement(p: Passage, gel: { gele: boolean; motif: string }): Promise<ResultatAuto> {
  const { d, etat, chemins } = p;
  const sha = etat.sha;
  if (sha === null || !SHA40.test(sha)) {
    etat.phase = 'repos';
    return termine(p, 'rien_a_faire', 0, null, etat.rapport);
  }
  if (p.mode !== 'publier') {
    // IN-03 : un gel est un gel ; un marqueur d'activation absent (ou invalide) est le mode à blanc, pas un gel.
    const code: CodeAuto = gel.gele ? 'gel' : 'reprise_a_blanc';
    d.journal(`auto : reprise du déploiement suspendue (${gel.gele ? gel.motif : 'mode à blanc, automate non activé'})`);
    await alerter(p, { code, empreinte: etat.empreinteEnCours, comptes: etat.comptes, sha, rapport: etat.rapport, fiches: etat.fiches, mode: 'a_blanc', reserves: etat.reserves });
    return termine(p, code, 3, sha, etat.rapport);
  }
  const git = (args: string[], cwd: string): { status: number | null; stdout: string } => d.executer('git', args, { cwd, timeoutMs: 120_000 });
  if (git(['fetch', '--quiet', 'origin'], d.depot).status !== 0) return appliquerSuite(p, 'hors_ligne', sha);
  if (git(['merge-base', '--is-ancestor', sha, 'origin/main'], d.depot).status !== 0) return refuserReprise(p, sha);
  if (!existsSync(path.join(chemins.worktree, '.git'))) {
    git(['worktree', 'prune'], d.depot);
    if (git(['worktree', 'add', '--quiet', '--detach', chemins.worktree, sha], d.depot).status !== 0) return appliquerSuite(p, 'deploiement_refuse', sha);
  }
  const enLigne = await versionEnLigne(d, 'publier', chemins.worktree);
  if (!enLigne.ok) return appliquerSuite(p, enLigne.code, sha);
  if (enLigne.courant !== null && (enLigne.courant === sha || git(['merge-base', '--is-ancestor', sha, enLigne.courant], d.depot).status === 0)) {
    return appliquerSuite(p, 'deja_en_ligne', sha);
  }
  if (git(['checkout', '--quiet', '--detach', sha], chemins.worktree).status !== 0) return appliquerSuite(p, 'deploiement_refuse', sha);
  return deployer(p, sha);
}

function nettoyerIntention(p: Passage): void {
  p.etat.phase = 'repos';
  p.etat.sha = null;
  p.etat.empreinteEnCours = null;
}

/**
 * Intention `poussee_en_cours` laissée par un passage interrompu entre l'écriture de l'intention et celle de
 * `pousse_non_deploye` (WR-09). Commit présent sur origin/main (égal ou ancêtre de sa tête) : reprise comme
 * `pousse_non_deploye` ; sinon intention nettoyée et passage normal. Réseau coupé : intention gardée, `hors_ligne`.
 * Renvoie un résultat seulement si le passage s'arrête là.
 */
async function resoudreIntention(p: Passage): Promise<ResultatAuto | null> {
  const { d, etat } = p;
  if (etat.phase !== 'poussee_en_cours') return null;
  const sha = etat.sha;
  if (sha === null || !SHA40.test(sha)) {
    nettoyerIntention(p);
    return null;
  }
  const git = (args: string[]): number | null => d.executer('git', args, { cwd: d.depot, timeoutMs: 120_000 }).status;
  if (git(['fetch', '--quiet', 'origin']) !== 0) {
    await alerter(p, { code: 'hors_ligne', empreinte: etat.empreinteEnCours, comptes: etat.comptes, sha, rapport: etat.rapport, fiches: etat.fiches, mode: 'publier', reserves: etat.reserves });
    return termine(p, 'hors_ligne', 3, sha, etat.rapport);
  }
  if (git(['merge-base', '--is-ancestor', sha, 'origin/main']) === 0) {
    d.journal(`auto : intention de poussée retrouvée sur origin/main (${sha.slice(0, 12)}) : reprise du déploiement`);
    etat.phase = 'pousse_non_deploye';
  } else {
    d.journal(`auto : intention de poussée non suivie d'effet (${sha.slice(0, 12)}) : nettoyée`);
    nettoyerIntention(p);
  }
  sauver(p, etat.dernierCode ?? 'rien_a_faire');
  return null;
}

/** Historique d'origin/main réécrit : le commit à reprendre n'existe plus, plus aucune tentative avant `--reprendre`. */
async function refuserReprise(p: Passage, sha: string): Promise<ResultatAuto> {
  p.etat.phase = 'retenu';
  await alerter(p, { code: 'deploiement_refuse', empreinte: p.etat.empreinteEnCours, comptes: p.etat.comptes, sha, rapport: p.etat.rapport, fiches: p.etat.fiches, mode: 'publier', reserves: p.etat.reserves });
  return termine(p, 'deploiement_refuse', 3, sha, p.etat.rapport);
}

/**
 * Mise en ligne de la tête de main par l'automate (quick 261203-ch6). Décision d'Erwan du 2026-12-03, ses mots :
 * « Let the automation deploy ». En mode publication, quand la tête d'origin/main n'est pas la version en ligne et que
 * le site a changé depuis celle-ci (version en ligne ancêtre connu de la tête), l'automate lance ci:local complet sur
 * cette tête exacte, rejoue le gel, refait un fetch et vérifie qu'origin/main est toujours ce commit, puis lance
 * `deploy-auto deployer <tête>`. Ensuite seulement le jeu est traité, et son commit part de cette tête.
 *
 * Le reçu de ci:local est par SHA : il ne couvre jamais le commit du jeu, qui passe son propre ci:local. Durée du pire
 * passage (bornes des délais) : environ 4 h 55 pour main, environ 10 h 10 hors agents avec le jeu ; les passages sont
 * espacés de 11 h et 13 h, et un passage qui déborde fait reporter le suivant par le verrou de la veille.
 *
 * Un arrêt ici ne marque jamais le jeu traité (ni `empreinteTraitee` ni `empreinteEnCours` ne changent). Une tête dont
 * ci:local est rouge est retenue (`mainRefusee`) et n'est plus relancée tant qu'elle reste la tête, sauf `--reprendre`.
 */
async function mettreMainEnLigne(p: Passage): Promise<{ arret: ResultatAuto } | { deployee: string | null }> {
  const { d, chemins } = p;
  const note = (l: string): void => d.journal(`auto : ${l}`);
  const arreter = async (code: CodeAuto, sha: string | null): Promise<{ arret: ResultatAuto }> => {
    await alerter(p, { code, empreinte: lireEtat(d.dossier).derniereEmpreinte, sha, mode: 'publier' });
    return { arret: termine(p, code, 3, sha, null) };
  };
  let tete: string;
  let situation: Situation;
  try {
    tete = worktreeSurMain(d, chemins, note);
    situation = await situerEnLigne(d, 'publier', chemins.worktree, tete);
  } catch (e) {
    if (e instanceof Arret) return arreter(e.code, null);
    throw e;
  }
  if (situation.etat === 'a_jour') return { deployee: null };
  if (situation.etat === 'inconnu') {
    note(`${situation.raison} : l'automate ne remplace pas une version qu'il ne sait pas situer`);
    return arreter('main_non_deploye', tete);
  }
  if (p.etat.mainRefusee === tete) {
    note(`tête de main ${tete.slice(0, 12)} déjà refusée par ci:local : non revérifiée avant --reprendre`);
    return arreter('ci_rouge', tete);
  }
  note(`main ${tete.slice(0, 12)} n'est pas en ligne (${situation.raison}) : ci:local sur la tête, puis mise en ligne`);
  try {
    await ciLocalSurCommit(d, chemins, tete, note, []);
  } catch (e) {
    if (!(e instanceof Arret)) throw e;
    if (e.code === 'ci_rouge') {
      // Nouvelle tête refusée : toujours annoncée, même si la précédente l'a déjà été sous la même empreinte.
      p.etat.mainRefusee = tete;
      p.etat.derniereAlerte = null;
    }
    return arreter(e.code, tete);
  }
  // Gel rejoué après ci:local, avant toute mise en ligne.
  if (evaluerGelAuto(d.maintenant()).gele) return arreter('gel', tete);
  // Contrôle de la tête : jamais de déploiement d'un commit qui n'est pas la tête d'origin/main.
  const git = (args: string[], cwd: string): { status: number | null; stdout: string } => d.executer('git', args, { cwd, timeoutMs: 120_000 });
  if (git(['fetch', '--quiet', 'origin'], d.depot).status !== 0) return arreter('hors_ligne', tete);
  const origine = git(['rev-parse', 'origin/main'], d.depot);
  if (origine.status !== 0 || origine.stdout.trim() !== tete) {
    note("main a avancé pendant la vérification de sa tête : rien n'est mis en ligne");
    return arreter('main_a_avance', tete);
  }
  if (git(['rev-parse', 'HEAD'], chemins.worktree).stdout.trim() !== tete) return arreter('controle_rouge', tete);
  const r = d.executer(d.node, ['scripts/deploy-auto.ts', 'deployer', tete], { cwd: chemins.worktree, timeoutMs: 45 * MIN, env: envDeBase() });
  const sortie = `${r.stdout}\n${r.stderr}`;
  const resultat = lireResultat(sortie, r.status);
  noterRefus(d, resultat, sortie);
  if (resultat === 'publie') {
    p.etat.mainRefusee = null;
    await alerter(p, { code: 'main_en_ligne', empreinte: lireEtat(d.dossier).derniereEmpreinte, sha: tete, mode: 'publier' });
    sauver(p, 'main_en_ligne');
    note(`main ${tete.slice(0, 12)} mise en ligne`);
    return { deployee: tete };
  }
  if (resultat === 'deja_en_ligne') {
    note(`main ${tete.slice(0, 12)} déjà en ligne`);
    return { deployee: null };
  }
  const suite = SUITE_DEPLOIEMENT[resultat] ?? (SUITE_DEPLOIEMENT.deploiement_refuse as { code: CodeAuto; phase: PhaseAuto });
  if (suite.phase === 'retenu') {
    // Fumée en échec ou serveur non restreint : examen humain, comme pour un commit de l'automate.
    p.etat.phase = 'retenu';
    p.etat.sha = tete;
  }
  // Gel, verrou, hors ligne, refus, config absente : phase laissée au repos (aucun commit de l'automate à reprendre),
  // le passage suivant revérifie main.
  return arreter(suite.code, tete);
}

// ---------------------------------------------------------------------------------------------------------------
// Quick 261208-gbf : reprise des brouillons de l'automate (demande d'Erwan du 2026-12-08). Choix M-1 à M-10 du plan,
// dits au RUNBOOK (« Reprise des brouillons »). Seulement quand le jeu n'a rien à faire, après mettreMainEnLigne.
// ---------------------------------------------------------------------------------------------------------------

const heureParis = (t: Date): string =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(t).replace(/:/g, '');

/**
 * Pré-examen sans coût (M-7) : recensement sur le worktree dédié tel quel, sans `Arret` ; toute erreur (délai, git,
 * lecture) vaut « aucun candidat ». Rend les statuts à tenter ce passage selon les compteurs.
 */
function preExaminer(p: Passage): BrouillonAuto[] {
  const { d, chemins } = p;
  if (!existsSync(path.join(chemins.worktree, '.git'))) return [];
  let panne = false;
  const git: GitLecture = (args) => {
    const r = d.executer('git', args, { cwd: chemins.worktree, timeoutMs: delaisDe(d).gitMs });
    if (r.delaiDepasse === true) panne = true;
    return { status: r.status, stdout: r.stdout };
  };
  try {
    const rec = recenserBrouillonsAuto(chemins.worktree, git);
    return panne ? [] : aTenter(rec.brouillons, p.etat.reprisesBrouillons);
  } catch {
    return [];
  }
}

/** Mode à blanc (M-8) : journal seulement ; aucun agent, aucun compteur, aucune écriture, jamais d'arrêt. */
function preExaminerABlanc(p: Passage): void {
  const candidats = preExaminer(p);
  if (candidats.length > 0) p.d.journal(`auto : à blanc : ${candidats.length} brouillon(s) de l'automate seraient revus par les agents (${candidats.map((b) => b.fiche).join(', ')})`);
  // Quick 261211-3o6 : recensement bon marché des mesures en brouillon seulement (aucun agent, aucun compteur).
  const mesures = recenserMesuresAuto(p);
  if (mesures.length > 0) p.d.journal(`auto : à blanc : ${mesures.length} mesure(s) en brouillon seraient examinées pour la revue des agents`);
  // Quick 261211-4n4 : évaluation du worktree tel quel, aucune écriture, aucun état modifié, jamais d'arrêt.
  try {
    const wt = p.chemins.worktree;
    const cfg = themesFermes(p).length > 0 ? lireConfigAutomate(wt) : { ouverture: false, ecartement: false };
    if (cfg.ouverture) {
      const maintenant = p.d.maintenant();
      const pret = evaluerThemes(wt, {
        filtre: p.d.themesOuvrables ?? ((): boolean => true),
        revuesMesures: p.etat.revuesMesures,
        reprisesBrouillons: p.etat.reprisesBrouillons,
        ecartementAutorise: cfg.ecartement,
        date: dateParis(maintenant),
        maintenant,
      }).find((e) => e.pret);
      if (pret !== undefined) p.d.journal(`auto : à blanc : thème ${pret.theme} prêt à l'ouverture (${pret.mesures} mesure(s))`);
    }
  } catch {
    // pré-examen à blanc : jamais d'arrêt
  }
}

type IssueReprise =
  | { code: 'rien'; rapport: string | null; reserves: ReserveAuto[]; fiches: string[] }
  | { code: 'pret'; sha: string; comptes: string; fiches: string[]; rapport: string; reserves: ReserveAuto[] }
  | { code: CodeArret; fiches: string[]; rapport: string | null };

/**
 * Reprise des brouillons de l'automate en mode publication (M-2, M-3, M-7, M-9, M-10). Au plus 3 statuts par passage,
 * une tentative chacun ; les mêmes deux agents, la même question qu'à l'étape (7) ; écriture par relireParAgent, garde
 * de périmètre étroite (verifierPerimetreReprise), un commit de l'automate, ci:local sur ce commit. La publication
 * (publierCommit) est faite par l'appelant. Journal, état et alerte : identifiants de fiche et nombres seulement.
 */
async function reprendreBrouillons(p: Passage): Promise<IssueReprise> {
  const { d, chemins } = p;
  const wt = chemins.worktree;
  const delais = delaisDe(d);
  const env = envDeBase();
  if (preExaminer(p).length === 0) return { code: 'rien', rapport: null, reserves: [], fiches: [] };

  const j: Journal = { lignes: [], verdicts: [], coutUsd: 0, comptes: null, fiches: [], aNettoyer: false, reserves: [] };
  const note = (l: string): void => {
    j.lignes.push(l);
    d.journal(`auto : ${l}`);
  };
  const empreinteRapport = p.etat.empreinteTraitee ?? '';
  const ecrireRapport = (code: string, erreur: string | null): string => {
    const t = d.maintenant();
    const f = path.join(chemins.rapports, `${dateParis(t)}-reprise-${heureParis(t)}.md`);
    ecrirePrive(f, rapportMarkdown(d, j, code, 'publier', empreinteRapport, erreur));
    return f;
  };
  const gitWt = (args: string[]): { status: number | null; stdout: string; stderr: string } => executerControle(d, `git ${args[0] ?? ''}`, 'git', args, { cwd: wt, timeoutMs: delais.gitMs });
  const nettoyer = (): void => {
    d.executer('git', ['reset', '--hard', '--quiet', 'origin/main'], { cwd: wt, timeoutMs: 120_000 });
    d.executer('git', ['clean', '-fdq'], { cwd: wt, timeoutMs: 120_000 });
  };
  let agentAppele = false;
  const confirmes: BrouillonAuto[] = [];
  let refuses = 0;
  const rien = (): IssueReprise => {
    if (j.aNettoyer) nettoyer();
    let rapport: string | null = null;
    if (agentAppele) {
      try {
        rapport = ecrireRapport('rien', null);
      } catch {
        rapport = null;
      }
    }
    return { code: 'rien', rapport, reserves: j.reserves, fiches: [...new Set(j.fiches)] };
  };

  try {
    // Garde de version en ligne identique à l'étape (3) du jeu.
    const tete = worktreeSurMain(d, chemins, note);
    j.aNettoyer = true;
    const situation = await situerEnLigne(d, 'publier', wt, tete);
    if (situation.etat === 'inconnu') throw new Arret('main_non_deploye', situation.raison);
    if (situation.etat === 'en_retard') throw new Arret('main_a_avance', `${situation.raison} : main a avancé depuis sa vérification par ce passage`);

    // Recensement de référence : un délai dépassé est un arrêt transitoire ; élagage des compteurs (M-3).
    let delaiGit = false;
    const git: GitLecture = (args) => {
      const r = d.executer('git', args, { cwd: wt, timeoutMs: delais.gitMs });
      if (r.delaiDepasse === true) delaiGit = true;
      return { status: r.status, stdout: r.stdout };
    };
    const rec = recenserBrouillonsAuto(wt, git);
    if (delaiGit) throw new Arret('controle_inacheve', 'recensement des brouillons : délai git dépassé');
    p.etat.reprisesBrouillons = elaguer(p.etat.reprisesBrouillons, rec.brouillons);
    const aFaire = aTenter(rec.brouillons, p.etat.reprisesBrouillons);
    note(`reprise des brouillons : ${rec.brouillons.length} brouillon(s) de l'automate, ${aFaire.length} à revoir ce passage`);
    if (aFaire.length === 0) return rien();

    // M-2 : octets amont de la veille, empreinte revérifiée ; indisponibles : aucune tentative.
    const etatVeille = lireEtat(d.dossier);
    let octets: Buffer | null = null;
    if (etatVeille.dernierAmont !== null && etatVeille.derniereEmpreinte !== null && existsSync(etatVeille.dernierAmont)) {
      const o = readFileSync(etatVeille.dernierAmont);
      if (sha256(o) === etatVeille.derniereEmpreinte) octets = o;
    }
    if (octets === null) {
      note('reprise des brouillons : octets amont indisponibles ou empreinte différente, aucune tentative');
      return rien();
    }
    let cfg: ConfigAgent;
    try {
      cfg = lireConfigAgent(d.home, d.dossier);
    } catch {
      throw new Arret('config_absente', "configuration de l'agent absente ou refusée");
    }

    for (const b of aFaire) {
      let ligne: ReturnType<typeof ligneAmont>;
      try {
        ligne = ligneAmont(octets, b.idAmont);
      } catch (e) {
        if (!(e instanceof RefusDecider)) throw e;
        note(`reprise ${b.fiche} : absente du jeu, non comptée`);
        continue;
      }
      // Même dérivation que l'import (mapRow, sourceDe) : url de la source, date de la source, code sans motif.
      const src = (ligne as { source?: { url?: unknown; date?: unknown } }).source;
      const memeJeu = codeSansMotif(String(ligne.statut)) === b.code && urlAmont(src?.url) === urlAmont(b.url) && String(src?.date) === b.dateSource;
      if (!memeJeu) {
        note(`reprise ${b.fiche} : jeu différent, laissée à l'import, non comptée`);
        continue;
      }
      const t = await d.recupererTexte(b.url);
      if (!t.ok) {
        note(`reprise ${b.fiche} : source inaccessible, non comptée`);
        continue;
      }
      const q: QuestionAgent = { genre: 'statut', personne: ligne.nom, code: b.code, date: b.date, nomFamille: b.nomFamille };
      const res = await verifierAvecDeuxAgents({ cfg, question: q, texte: t.texte, lancer: d.lancer });
      agentAppele = true;
      j.coutUsd += res.coutUsd;
      j.verdicts.push(resumeVerdict(ligne.nom, `statut ${b.code} au ${b.date} (reprise)`, res));
      if (res.ok) {
        confirmes.push(b);
        continue;
      }
      refuses += 1;
      const n = noterRefusReprise(p.etat.reprisesBrouillons, b);
      p.etat.reprisesBrouillons = n.liste;
      note(`reprise ${b.fiche} refusée (${res.raison}), tentative ${n.tentatives}/${TENTATIVES_MAX}`);
      if (n.tentatives >= TENTATIVES_MAX) {
        j.reserves.push({ genre: 'statut_non_relu', fiche: b.fiche, raison: RAISON_NON_RELU.repriseEpuisee });
        j.fiches.push(b.fiche);
      }
    }
    j.comptes = `reprise des brouillons : ${confirmes.length} confirmé(s), ${refuses} refusé(s)`;
    if (confirmes.length === 0) return rien();
    j.fiches.push(...confirmes.map((b) => b.fiche));
    j.fiches = [...new Set(j.fiches)];

    // M-9 : écriture par relireParAgent, sortie des thèmes (ADR-066), validation, garde étroite, commit, ci:local.
    const aujourdhui = dateParis(d.maintenant());
    const perimetreAvant = perimetreProduction(wt);
    const relecture = relireParAgent(wt, { cases: [], statuts: confirmes.map((b) => ({ candidat: b.fiche, code: b.code })) }, aujourdhui, d.maintenant);
    if (!relecture.ok) throw new Arret('controle_rouge', `relecture refusée pour ${relecture.refus} : ${relecture.messages.slice(-1)[0] ?? ''}`, confirmes.map((b) => b.fiche));
    note(`${relecture.relus} statut(s) relu(s) par l'agent`);
    const perimetreApres = perimetreProduction(wt);
    for (const id of [...perimetreAvant].filter((x) => !perimetreApres.has(x)).sort()) {
      const nb = mesuresPubliees(wt, id);
      if (nb === 0 || !ID_CANDIDAT.test(id)) continue;
      j.reserves.push({ genre: 'mesures_retirees', fiche: id, nombre: Math.min(nb, NOMBRE_MESURES_MAX) });
      j.fiches.push(id);
      note(`sortie des thèmes : ${nb} mesure(s) publiée(s) ne sont plus affichées dans les thèmes`);
    }
    j.fiches = [...new Set(j.fiches)];
    if (executerControle(d, 'validation de production', d.node, ['scripts/validate.ts', '--root', wt, '--mode', 'production'], { cwd: wt, timeoutMs: delais.validationMs, env }).status !== 0) {
      throw new Arret('controle_rouge', 'validation de production en échec', j.fiches);
    }
    d.apresEcriture?.(wt);
    if (gitWt(['add', '--all', '--', 'src/content/candidats', 'relecture']).status !== 0) throw new Arret('controle_rouge', 'git add impossible', j.fiches);
    const perimetre = verifierPerimetreReprise(wt, (c, a, o) => executerControle(d, 'garde de périmètre', c, a, o ?? {}), confirmes.map((b) => b.fiche));
    const hors = gitWt(['status', '--porcelain', '--untracked-files=all']).stdout.split('\n').filter((l) => l !== '' && !/^[AMDR] /.test(l));
    if (!perimetre.ok || hors.length > 0) {
      const raisons = perimetre.ok ? [] : perimetre.raisons.map((r) => `${r.raison} : ${r.fichier}`);
      throw new Arret('perimetre_ecriture', [...raisons, ...hors.map((l) => `hors périmètre : ${l.slice(3)}`)].join(' ; '), j.fiches);
    }
    const commit = gitWt(['-c', `user.name=${IDENTITE_AUTOMATE.nom}`, '-c', `user.email=${IDENTITE_AUTOMATE.email}`, '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', SUJET_REPRISE, '-m', j.comptes]);
    if (commit.status !== 0) throw new Arret('controle_rouge', 'git commit impossible', j.fiches);
    const sha = gitWt(['rev-parse', 'HEAD']).stdout.trim();
    j.aNettoyer = false;
    note(`commit local ${sha.slice(0, 12)} (reprise des brouillons)`);
    await ciLocalSurCommit(d, chemins, sha, note, j.fiches);
    let rapport = '';
    try {
      rapport = ecrireRapport('pret', null);
    } catch {
      rapport = '';
    }
    return { code: 'pret', sha, comptes: j.comptes, fiches: j.fiches, rapport, reserves: j.reserves };
  } catch (e) {
    const code: CodeArret = e instanceof Arret ? e.code : 'controle_rouge';
    const message = e instanceof Error ? e.message : String(e);
    if (j.aNettoyer) nettoyer();
    // Statut confirmé puis arrêt définitif : épuisé (plus de relance avant --reprendre). Transitoire : nouvel essai.
    if (!CODES_TRANSITOIRES.includes(code)) for (const b of confirmes) p.etat.reprisesBrouillons = epuiser(p.etat.reprisesBrouillons, b);
    const fiches = [...new Set([...j.fiches, ...(e instanceof Arret ? e.fiches : [])])].filter((f) => ID_CANDIDAT.test(f));
    j.fiches = fiches;
    d.journal(`auto : reprise des brouillons : arrêt ${code}`);
    let rapport: string | null = null;
    try {
      rapport = ecrireRapport(code, message);
    } catch {
      rapport = null;
    }
    return { code, fiches, rapport };
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Quick 261211-3o6 : revue des mesures par les agents (demande d'Erwan du 2026-12-11, PR A). Choix DEC-1 à DEC-8 du
// plan, dits au RUNBOOK (« Revue des mesures »). Seulement en publication, quand ni le jeu ni la reprise des statuts
// n'ont commité : un commit par passage au plus.
// ---------------------------------------------------------------------------------------------------------------

/** Recensement bon marché des mesures en brouillon du worktree dédié tel quel (DEC-7 : filtre injecté). Jamais d'arrêt. */
function recenserMesuresAuto(p: Passage): { id: string; theme: string }[] {
  const wt = p.chemins.worktree;
  if (!existsSync(path.join(wt, '.git'))) return [];
  try {
    return recenserMesuresBrouillon(wt, p.d.mesuresRevisables ?? (() => true));
  } catch {
    return [];
  }
}

/**
 * Revue des mesures en mode publication : contrôles déterministes d'abord (aucun coût), puis au plus 15 mesures et
 * 3 USD d'agents par passage (continuerLot, budget distinct de celui des statuts) ; écriture par marquer
 * (relireMesuresParAgents), garde étroite (verifierPerimetreMesures), un commit de l'automate, ci:local sur ce commit.
 * La publication (publierCommit) est faite par l'appelant. Journal, état et alerte : identifiants et nombres seulement.
 */
async function reviserMesures(p: Passage): Promise<IssueReprise> {
  const { d, chemins } = p;
  const wt = chemins.worktree;
  const delais = delaisDe(d);
  const env = envDeBase();
  const filtre = d.mesuresRevisables ?? ((): boolean => true);
  if (recenserMesuresAuto(p).length === 0) return { code: 'rien', rapport: null, reserves: [], fiches: [] };

  const j: Journal = { lignes: [], verdicts: [], coutUsd: 0, comptes: null, fiches: [], aNettoyer: false, reserves: [] };
  const note = (l: string): void => {
    j.lignes.push(l);
    d.journal(`auto : ${l}`);
  };
  const empreinteRapport = p.etat.empreinteTraitee ?? '';
  const ecrireRapport = (code: string, erreur: string | null): string => {
    const t = d.maintenant();
    const f = path.join(chemins.rapports, `${dateParis(t)}-revue-${heureParis(t)}.md`);
    ecrirePrive(f, rapportMarkdown(d, j, code, 'publier', empreinteRapport, erreur));
    return f;
  };
  const gitWt = (args: string[]): { status: number | null; stdout: string; stderr: string } => executerControle(d, `git ${args[0] ?? ''}`, 'git', args, { cwd: wt, timeoutMs: delais.gitMs });
  const nettoyer = (): void => {
    d.executer('git', ['reset', '--hard', '--quiet', 'origin/main'], { cwd: wt, timeoutMs: 120_000 });
    d.executer('git', ['clean', '-fdq'], { cwd: wt, timeoutMs: 120_000 });
  };
  let examinees = false;
  const confirmees: MesureARevoir[] = [];
  let relusCePassage: MesureARevoir[] = [];
  const cle = (m: MesureARevoir): { mesure: string; empreinte: string } => ({ mesure: m.id, empreinte: m.empreinte });
  const rien = (): IssueReprise => {
    if (j.aNettoyer) nettoyer();
    let rapport: string | null = null;
    if (examinees) {
      try {
        rapport = ecrireRapport('rien', null);
      } catch {
        rapport = null;
      }
    }
    return { code: 'rien', rapport, reserves: j.reserves, fiches: [...new Set(j.fiches)] };
  };

  try {
    // Garde de version en ligne identique à l'étape (3) du jeu et à la reprise des brouillons.
    const tete = worktreeSurMain(d, chemins, note);
    j.aNettoyer = true;
    const situation = await situerEnLigne(d, 'publier', wt, tete);
    if (situation.etat === 'inconnu') throw new Arret('main_non_deploye', situation.raison);
    if (situation.etat === 'en_retard') throw new Arret('main_a_avance', `${situation.raison} : main a avancé depuis sa vérification par ce passage`);

    // Interrupteur de la revue des mesures (config/publication.yml, décision du 2026-12-12), lu sur origin/main, échec
    // fermé : désactivée, aucune mesure n'est examinée ni soumise aux agents, aucun coût, une ligne de journal.
    if (!revueMesuresActive(wt)) {
      note('revue des mesures désactivée');
      return rien();
    }

    // Examen de référence sur origin/main : contrôles déterministes (DEC-1 : écarts non comptés), élagage des compteurs.
    const recensees = recenserMesuresBrouillon(wt, filtre);
    const res = examinerMesures(wt, recensees.map((m) => m.id));
    examinees = recensees.length > 0;
    p.etat.revuesMesures = elaguerRevues(p.etat.revuesMesures, res.empreintes);
    const aFaire = aTenterRevue(res.mesures, p.etat.revuesMesures);
    note(`revue des mesures : ${recensees.length} en brouillon, ${res.ecartees.length} écartée(s) par contrôle, ${aFaire.length} à revoir ce passage`);
    if (res.ecartees.length > 0) {
      const parRaison = new Map<string, number>();
      for (const e of res.ecartees) parRaison.set(e.raison, (parRaison.get(e.raison) ?? 0) + 1);
      note(`écartées : ${[...parRaison.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([r, n]) => `${r} ${n}`).join(', ')}`);
      for (const e of res.ecartees) j.verdicts.push(`- mesure ${enCode(e.mesure)} : écartée par contrôle (${e.raison})`);
    }
    if (aFaire.length === 0) return rien();

    let cfg: ConfigAgent;
    try {
      cfg = lireConfigAgent(d.home, d.dossier);
    } catch {
      throw new Arret('config_absente', "configuration de l'agent absente ou refusée");
    }

    // DEC-4 : la première limite atteinte arrête le lot ; cumul propre à la revue des mesures.
    let revues = 0;
    let depense = 0;
    let refusees = 0;
    for (const m of aFaire) {
      if (!continuerLot({ revues, depense })) break;
      revues += 1;
      const q: QuestionAgent = {
        genre: 'mesure',
        personne: m.personne,
        nomFamille: m.nomFamille,
        textes: { titre: m.titre, texteSource: m.texteSource, resume: m.redactions.resume, detaille: m.redactions.detaille, enfant: m.redactions.enfant, aine: m.redactions.aine, chiffrage: m.chiffrage },
      };
      const r = await verifierAvecDeuxAgents({ cfg, question: q, texte: m.archive, lancer: d.lancer });
      depense += r.coutUsd;
      j.coutUsd += r.coutUsd;
      j.verdicts.push(resumeVerdict(m.id, 'mesure', r));
      if (r.ok) {
        confirmees.push(m);
        continue;
      }
      refusees += 1;
      const n = noterRefusRevue(p.etat.revuesMesures, cle(m));
      p.etat.revuesMesures = n.liste;
      note(`revue ${m.id} refusée (${r.raison}), tentative ${n.tentatives}/${REVUE_TENTATIVES_MAX}`);
      if (n.tentatives >= REVUE_TENTATIVES_MAX) {
        j.reserves.push({ genre: 'mesure_non_relue', fiche: m.candidat, mesure: m.id, raison: RAISON_MESURE.revueEpuisee });
        j.fiches.push(m.candidat);
      }
    }
    if (revues < aFaire.length) note(`plafond atteint : ${aFaire.length - revues} mesure(s) au passage suivant`);
    j.comptes = `revue des mesures : ${confirmees.length} relue(s), ${refusees} refusée(s)`;
    if (confirmees.length === 0) return rien();

    // Écriture par marquer ; un refus de marquer épuise la mesure (DEC-8) sans arrêter les suivantes.
    const aujourdhui = dateParis(d.maintenant());
    const ecriture = relireMesuresParAgents(wt, confirmees.map((m) => m.id), aujourdhui, d.maintenant);
    for (const id of ecriture.refus) {
      const m = confirmees.find((x) => x.id === id);
      if (m === undefined) continue;
      p.etat.revuesMesures = epuiserRevue(p.etat.revuesMesures, cle(m));
      j.reserves.push({ genre: 'mesure_non_relue', fiche: m.candidat, mesure: m.id, raison: RAISON_MESURE.ecritureRefusee });
      j.fiches.push(m.candidat);
      note(`revue ${m.id} : écriture refusée par marquer`);
    }
    relusCePassage = confirmees.filter((m) => ecriture.relus.includes(m.id));
    j.comptes = `revue des mesures : ${relusCePassage.length} relue(s), ${refusees} refusée(s)`;
    if (relusCePassage.length === 0) return rien();
    j.fiches.push(...relusCePassage.map((m) => m.candidat));
    j.fiches = [...new Set(j.fiches)];
    note(`${relusCePassage.length} mesure(s) relue(s) par les deux agents`);

    if (executerControle(d, 'validation de production', d.node, ['scripts/validate.ts', '--root', wt, '--mode', 'production'], { cwd: wt, timeoutMs: delais.validationMs, env }).status !== 0) {
      throw new Arret('controle_rouge', 'validation de production en échec', j.fiches);
    }
    d.apresEcriture?.(wt);
    if (gitWt(['add', '--all', '--', 'src/content/mesures', 'relecture']).status !== 0) throw new Arret('controle_rouge', 'git add impossible', j.fiches);
    const perimetre = verifierPerimetreMesures(wt, (c, a, o) => executerControle(d, 'garde de périmètre', c, a, o ?? {}), relusCePassage.map((m) => m.id));
    const hors = gitWt(['status', '--porcelain', '--untracked-files=all']).stdout.split('\n').filter((l) => l !== '' && !/^[AMDR] /.test(l));
    if (!perimetre.ok || hors.length > 0) {
      const raisons = perimetre.ok ? [] : perimetre.raisons.map((r) => `${r.raison} : ${r.fichier}`);
      throw new Arret('perimetre_ecriture', [...raisons, ...hors.map((l) => `hors périmètre : ${l.slice(3)}`)].join(' ; '), j.fiches);
    }
    const commit = gitWt([
      '-c',
      `user.name=${IDENTITE_AUTOMATE.nom}`,
      '-c',
      `user.email=${IDENTITE_AUTOMATE.email}`,
      '-c',
      'commit.gpgsign=false',
      'commit',
      '--quiet',
      '-m',
      SUJET_REVUE_MESURES(relusCePassage.length),
      '-m',
      j.comptes,
    ]);
    if (commit.status !== 0) throw new Arret('controle_rouge', 'git commit impossible', j.fiches);
    const sha = gitWt(['rev-parse', 'HEAD']).stdout.trim();
    j.aNettoyer = false;
    note(`commit local ${sha.slice(0, 12)} (revue des mesures)`);
    await ciLocalSurCommit(d, chemins, sha, note, j.fiches);
    let rapport = '';
    try {
      rapport = ecrireRapport('pret', null);
    } catch {
      rapport = '';
    }
    return { code: 'pret', sha, comptes: j.comptes, fiches: j.fiches, rapport, reserves: j.reserves };
  } catch (e) {
    const code: CodeArret = e instanceof Arret ? e.code : 'controle_rouge';
    const message = e instanceof Error ? e.message : String(e);
    if (j.aNettoyer) nettoyer();
    // Mesure relue ce passage puis arrêt définitif : épuisée (plus d'agent payé avant --reprendre ou une modification).
    if (!CODES_TRANSITOIRES.includes(code)) for (const m of relusCePassage) p.etat.revuesMesures = epuiserRevue(p.etat.revuesMesures, cle(m));
    const fiches = [...new Set([...j.fiches, ...(e instanceof Arret ? e.fiches : [])])].filter((f) => ID_CANDIDAT.test(f));
    j.fiches = fiches;
    d.journal(`auto : revue des mesures : arrêt ${code}`);
    let rapport: string | null = null;
    try {
      rapport = ecrireRapport(code, message);
    } catch {
      rapport = null;
    }
    return { code, fiches, rapport };
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Quick 261211-4n4 : ouverture automatique des thèmes (demande d'Erwan du 2026-12-11, choix « Review, then open
// themes » ; 2026-12-12 : mode strict d'abord). Choix OUV-1 à OUV-10 du plan, dits au RUNBOOK (« Ouverture des
// thèmes »). Seulement en publication, quand ni la reprise des statuts ni la revue des mesures n'ont rien commité ni
// rien à annoncer (OUV-4) : un commit et une alerte par passage au plus. Fail-closed : dans le doute, rien n'est ouvert.
// ---------------------------------------------------------------------------------------------------------------

const DOSSIER_THEMES = 'src/content/themes';
const RE_FICHIER_THEME = /^([a-z0-9]+(?:-[a-z0-9]+)*)\.yaml$/;

/** Pré-examen bon marché (OUV-4) : thèmes non publiés du worktree tel quel, filtre injecté (OUV-9). Jamais d'arrêt. */
function themesFermes(p: Passage): string[] {
  const wt = p.chemins.worktree;
  if (!existsSync(path.join(wt, '.git'))) return [];
  const filtre = p.d.themesOuvrables ?? ((): boolean => true);
  try {
    const out: string[] = [];
    for (const f of readdirSync(path.join(wt, DOSSIER_THEMES)).sort()) {
      const id = RE_FICHIER_THEME.exec(f)?.[1];
      if (id === undefined || !filtre(id)) continue;
      try {
        const rel = `${DOSSIER_THEMES}/${f}`;
        const doc = lireYamlPlafonne(readFileSync(path.join(wt, rel), 'utf8'), rel);
        if (doc.statut_relecture !== 'publie') out.push(id);
      } catch {
        // fichier illisible : ignoré par le pré-examen (la validation le refusera)
      }
    }
    return out;
  } catch {
    return [];
  }
}

/** Rapport local de l'ouverture (0600) : tous les thèmes examinés, bloqueurs définitifs ou non. */
function lignesOuverture(evs: readonly EvaluationTheme[]): string[] {
  const out: string[] = [];
  for (const ev of evs) {
    out.push(`- thème ${enCode(ev.theme)} : ${ev.pret ? 'prêt' : ev.bloqueVie ? 'bloqué (décision humaine requise)' : 'en attente'} (${ev.mesures} mesure(s))`);
    for (const b of ev.bloqueurs) out.push(`  - ${enCode(b.cible)} : ${b.raison}${b.definitif ? '' : ' (non définitif)'}`);
  }
  return out;
}

/**
 * Ouverture d'un thème prêt en mode publication : garde de gel, worktree sur main, version en ligne située, drapeau
 * config/automate.yml (OUV-1), évaluation stricte (OUV-2, OUV-3, OUV-5), écriture par ajouterThemeOuvert puis publier,
 * validation de production, garde étroite (verifierPerimetreOuverture), un commit de l'automate, ci:local sur ce
 * commit. La publication (publierCommit) est faite par l'appelant. Sans ouverture : blocages durables (OUV-6).
 * Journal, état et alerte : identifiants et nombres seulement.
 */
async function ouvrirThemePret(p: Passage): Promise<IssueReprise> {
  const { d, chemins } = p;
  const wt = chemins.worktree;
  const delais = delaisDe(d);
  const env = envDeBase();
  const filtre = d.themesOuvrables ?? ((): boolean => true);
  if (themesFermes(p).length === 0) return { code: 'rien', rapport: null, reserves: [], fiches: [] };
  if (evaluerGelAuto(d.maintenant()).gele) return { code: 'rien', rapport: null, reserves: [], fiches: [] };

  const j: Journal = { lignes: [], verdicts: [], coutUsd: 0, comptes: null, fiches: [], aNettoyer: false, reserves: [] };
  const note = (l: string): void => {
    j.lignes.push(l);
    d.journal(`auto : ${l}`);
  };
  const empreinteRapport = p.etat.empreinteTraitee ?? '';
  const ecrireRapport = (code: string, erreur: string | null): string => {
    const t = d.maintenant();
    const f = path.join(chemins.rapports, `${dateParis(t)}-ouverture-${heureParis(t)}.md`);
    ecrirePrive(f, rapportMarkdown(d, j, code, 'publier', empreinteRapport, erreur));
    return f;
  };
  const gitWt = (args: string[]): { status: number | null; stdout: string; stderr: string } => executerControle(d, `git ${args[0] ?? ''}`, 'git', args, { cwd: wt, timeoutMs: delais.gitMs });
  const nettoyer = (): void => {
    d.executer('git', ['reset', '--hard', '--quiet', 'origin/main'], { cwd: wt, timeoutMs: 120_000 });
    d.executer('git', ['clean', '-fdq'], { cwd: wt, timeoutMs: 120_000 });
  };
  const rapportSur = (code: string, erreur: string | null): string | null => {
    try {
      return ecrireRapport(code, erreur);
    } catch {
      return null;
    }
  };

  try {
    const tete = worktreeSurMain(d, chemins, note);
    j.aNettoyer = true;
    const situation = await situerEnLigne(d, 'publier', wt, tete);
    if (situation.etat === 'inconnu') throw new Arret('main_non_deploye', situation.raison);
    if (situation.etat === 'en_retard') throw new Arret('main_a_avance', `${situation.raison} : main a avancé depuis sa vérification par ce passage`);

    // OUV-1 : drapeau versionné, lu sur origin/main, échec fermé.
    const cfg = lireConfigAutomate(wt);
    if (!cfg.ouverture) {
      note('ouverture automatique désactivée ou illisible (config/automate.yml)');
      nettoyer();
      return { code: 'rien', rapport: null, reserves: [], fiches: [] };
    }
    const maintenant = d.maintenant();
    const date = dateParis(maintenant);
    const evs = evaluerThemes(wt, { filtre, revuesMesures: p.etat.revuesMesures, reprisesBrouillons: p.etat.reprisesBrouillons, ecartementAutorise: cfg.ecartement, date, maintenant });
    const prets = evs.filter((e) => e.pret);
    note(`ouverture des thèmes : ${evs.length} thème(s) fermé(s) examiné(s), ${prets.length} prêt(s)`);

    // OUV-4 : premier thème prêt par id ; un refus d'écriture restaure et passe au suivant (une ouverture au plus).
    for (const ev of prets) {
      const o = ouvrirTheme(wt, ev, { date, maintenant });
      if (!o.ok) {
        nettoyer();
        ev.pret = false;
        ev.bloqueurs = [...ev.bloqueurs, { cible: `theme:${ev.theme}`, raison: 'validation_apres_ecriture', definitif: true }];
        ev.bloqueVie = ev.mesures > 0 && ev.bloqueurs.every((b) => b.definitif);
        ev.empreinte = ev.bloqueVie ? empreinteBlocage(ev.bloqueurs) : null;
        note(`ouverture du thème ${ev.theme} refusée à l'écriture (validation_apres_ecriture)`);
        for (const r of o.raisons) j.verdicts.push(`- thème ${enCode(ev.theme)} : refus ${enCode(r.slice(0, 300))}`);
        continue;
      }
      j.verdicts.push(...lignesOuverture(evs));
      note(`thème ${ev.theme} ouvert : ${o.mesures} mesure(s), ${o.cases} case(s) passée(s) à mesures`);
      if (executerControle(d, 'validation de production', d.node, ['scripts/validate.ts', '--root', wt, '--mode', 'production'], { cwd: wt, timeoutMs: delais.validationMs, env }).status !== 0) {
        throw new Arret('controle_rouge', 'validation de production en échec');
      }
      d.apresEcriture?.(wt);
      if (gitWt(['add', '--all', '--', 'config/publication.yml', 'src/content/themes', 'src/content/mesures', 'src/content/couverture', 'relecture']).status !== 0) throw new Arret('controle_rouge', 'git add impossible');
      const perimetre = verifierPerimetreOuverture(wt, (c, a, op) => executerControle(d, 'garde de périmètre', c, a, op ?? {}), { theme: ev.theme, mesures: ev.aPublier, cases: ev.caseMesures });
      const hors = gitWt(['status', '--porcelain', '--untracked-files=all']).stdout.split('\n').filter((l) => l !== '' && !/^[AMDR] /.test(l));
      if (!perimetre.ok || hors.length > 0) {
        const raisons = perimetre.ok ? [] : perimetre.raisons.map((r) => `${r.raison} : ${r.fichier}`);
        throw new Arret('perimetre_ecriture', [...raisons, ...hors.map((l) => `hors périmètre : ${l.slice(3)}`)].join(' ; '));
      }
      const sujet = SUJET_OUVERTURE(ev.theme);
      const corps = corpsCommitOuverture(ev.theme, o.mesures, o.cases, ev.ecartees.length);
      for (const t of [sujet, corps]) {
        if (motsInterdits(t, { exempterCitations: false }).length > 0 || t.includes('\u2013') || t.includes('\u2014')) throw new Arret('controle_rouge', 'message de commit refusé');
      }
      const commit = gitWt(['-c', `user.name=${IDENTITE_AUTOMATE.nom}`, '-c', `user.email=${IDENTITE_AUTOMATE.email}`, '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', sujet, '-m', corps]);
      if (commit.status !== 0) throw new Arret('controle_rouge', 'git commit impossible');
      const sha = gitWt(['rev-parse', 'HEAD']).stdout.trim();
      j.aNettoyer = false;
      note(`commit local ${sha.slice(0, 12)} (ouverture du thème ${ev.theme})`);
      await ciLocalSurCommit(d, chemins, sha, note, []);
      const comptes = `ouverture du thème ${ev.theme} : ${o.mesures} mesure(s)`;
      j.comptes = comptes;
      const rapport = rapportSur('pret', null) ?? '';
      return { code: 'pret', sha, comptes, fiches: [], rapport, reserves: [{ genre: 'theme_ouvert', theme: ev.theme, nombre: o.mesures }] };
    }

    // Aucun thème ouvert : blocages durables (OUV-6), une alerte groupée par passage au plus.
    nettoyer();
    j.aNettoyer = false;
    const gardes = new Map(p.etat.blocagesThemes.map((b) => [b.theme, b.empreinte]));
    const reserves: ReserveAuto[] = [];
    for (const ev of evs) {
      if (!ev.bloqueVie || ev.empreinte === null || gardes.get(ev.theme) === ev.empreinte) continue;
      const definitifs = ev.bloqueurs.filter((b) => b.definitif).sort((a, b) => (a.cible < b.cible ? -1 : a.cible > b.cible ? 1 : 0));
      for (const b of definitifs) reserves.push({ genre: 'theme_bloque', theme: ev.theme, cible: b.cible, raison: b.raison });
    }
    p.etat.blocagesThemes = evs.filter((e) => e.bloqueVie && e.empreinte !== null).map((e) => ({ theme: e.theme, empreinte: e.empreinte as string })).slice(0, BLOCAGES_MAX);
    j.verdicts.push(...lignesOuverture(evs));
    if (reserves.length > 0) note(`ouverture des thèmes : ${new Set(reserves.map((r) => (r.genre === 'theme_bloque' ? r.theme : ''))).size} thème(s) nouvellement bloqué(s)`);
    const rapport = evs.length > 0 ? rapportSur('rien', null) : null;
    return { code: 'rien', rapport, reserves, fiches: [] };
  } catch (e) {
    const code: CodeArret = e instanceof Arret ? e.code : 'controle_rouge';
    const message = e instanceof Error ? e.message : String(e);
    if (j.aNettoyer) nettoyer();
    d.journal(`auto : ouverture des thèmes : arrêt ${code}`);
    return { code, fiches: [], rapport: rapportSur(code, message) };
  }
}

/**
 * Étape (9), publication d'un commit testé par ci:local : gel rejoué, moyen de poussée, intention `poussee_en_cours`,
 * avance rapide, `pousse_non_deploye`, déploiement. Partagée par le jeu et par la reprise des brouillons (quick
 * 261208-gbf), qui passe l'empreinte déjà traitée (le jeu traité ne change pas).
 */
async function publierCommit(
  p: Passage,
  prep: { sha: string; comptes: string | null; fiches: string[]; rapport: string | null; empreinte: string | null; reserves: ReserveAuto[] },
): Promise<ResultatAuto> {
  const { d, chemins } = p;
  const base = { empreinte: prep.empreinte, comptes: prep.comptes, sha: prep.sha, rapport: prep.rapport, fiches: prep.fiches, reserves: prep.reserves };
  const gelTardif = evaluerGelAuto(d.maintenant());
  if (gelTardif.gele) {
    await alerter(p, { ...base, code: 'gel' });
    return termine(p, 'gel', 3, prep.sha, prep.rapport);
  }
  let moyen: ReturnType<typeof preparerPush>;
  try {
    moyen = d.push?.() ?? preparerPush(lireConfigPush(d.home));
  } catch {
    await alerter(p, { ...base, code: 'config_absente' });
    return termine(p, 'config_absente', 3, prep.sha, prep.rapport);
  }
  // Intention écrite AVANT la poussée (WR-09) : un arrêt brutal entre la poussée et l'écriture de
  // `pousse_non_deploye` laisse une trace que le passage suivant résout contre origin/main.
  p.etat.phase = 'poussee_en_cours';
  p.etat.sha = prep.sha;
  p.etat.empreinteEnCours = prep.empreinte;
  p.etat.fiches = prep.fiches;
  p.etat.comptes = prep.comptes;
  p.etat.rapport = prep.rapport;
  p.etat.reserves = prep.reserves;
  sauver(p, p.etat.dernierCode ?? 'rien_a_faire');
  const issue = pousserAvanceRapide({ worktree: chemins.worktree, sha: prep.sha, destination: moyen.destination, env: moyen.env, configGit: moyen.configGit, executer: d.executer });
  if (issue !== 'pousse') {
    // Refus certain (main a avancé) : intention nettoyée. Échec ambigu (réseau, autre erreur) : la poussée a pu
    // aboutir côté distant, l'intention reste et le passage suivant la résout.
    if (issue === 'main_a_avance') nettoyerIntention(p);
    await alerter(p, { ...base, code: issue });
    return termine(p, issue, 3, prep.sha, prep.rapport);
  }
  p.etat.phase = 'pousse_non_deploye';
  sauver(p, p.etat.dernierCode ?? 'rien_a_faire');
  return await deployer(p, prep.sha);
}

export async function executerPassageAuto(d: DependancesAuto, o: OptionsAuto = {}): Promise<ResultatAuto> {
  const gel = evaluerGelAuto(d.maintenant());
  const calcul = modeAuto({ home: d.home, dossier: d.dossier, gel });
  const chemins = cheminsAuto(d.home, d.dossier);
  const empreinteVeille = (): string | null => lireEtat(d.dossier).derniereEmpreinte;

  // (1) Interrupteur : avant toute action, sans alerte. L'état n'est écrit que sous le verrou (WR-09).
  if (calcul.mode === 'desactive') {
    d.journal(`auto : desactive (${calcul.raison})`);
    let rendre0: (() => void) | null = null;
    try {
      rendre0 = prendreVerrou(dossierVerrou(d.dossier), (m) => d.journal(m));
    } catch (e) {
      if (!(e instanceof VerrouPris)) throw e;
    }
    if (rendre0 !== null) {
      try {
        sauver({ d, o, etat: lireEtatAuto(d.dossier), mode: 'a_blanc', chemins }, 'desactive');
      } finally {
        rendre0();
      }
    }
    return { code: 'desactive', sortie: 0, sha: null, rapport: null };
  }
  const mode: 'a_blanc' | 'publier' = calcul.mode;

  // (2) Verrou de la veille : un seul passage à la fois. Un passage bloqué ne touche jamais etat-auto.json (WR-09) :
  // il compte ses reports dans un fichier séparé et alerte une fois, au troisième report d'affilée.
  let rendre: () => void;
  try {
    rendre = prendreVerrou(dossierVerrou(d.dossier), (m) => d.journal(m));
  } catch (e) {
    if (!(e instanceof VerrouPris)) throw e;
    const reports = lireReportsVerrou(d.dossier) + 1;
    ecrireReportsVerrou(d.dossier, reports);
    d.journal(`auto : verrou_pris (${modeLisible(mode)}), report ${reports}`);
    if (reports === REPORTS_VERROU_ALERTE && o.sansAlerte !== true) {
      const texte = texteAlerteAuto({ code: 'verrou_pris', mode, comptes: null, sha: null, rapport: null, fiches: [], home: d.home });
      try {
        await envoyerAlerteAuto(texte, { executer: d.executer, fetch: d.fetch, sansAlerte: false });
      } catch {
        d.journal('auto : alerte verrou_pris non envoyée');
      }
    }
    return { code: 'verrou_pris', sortie: 3, sha: null, rapport: null };
  }
  const p: Passage = { d, o, etat: lireEtatAuto(d.dossier), mode, chemins };
  try {
    ecrireReportsVerrou(d.dossier, 0);
    // (3) Boîte d'envoi : les alertes en attente partent en premier.
    await vider(p);
    // (3 bis) Intention de poussée laissée par un passage interrompu (WR-09) : résolue avant tout le reste.
    const resolution = await resoudreIntention(p);
    if (resolution !== null) return resolution;
    // (4) --reprendre : fait retraiter le jeu courant quel que soit l'état non transitoire (repos après un passage à
    // blanc ou après un arrêt définitif, état retenu) en effaçant l'empreinte traitée. Un commit poussé mais non
    // déployé garde la priorité : sa reprise de mise en ligne passe d'abord, l'option n'y change rien.
    if (o.reprendre === true && p.etat.phase !== 'pousse_non_deploye') {
      d.journal(`auto : --reprendre (phase ${p.etat.phase}) : le jeu courant sera retraité`);
      p.etat.phase = 'repos';
      p.etat.sha = null;
      p.etat.empreinteEnCours = null;
      p.etat.empreinteTraitee = null;
      p.etat.derniereAlerte = null;
      p.etat.mainRefusee = null;
      // Quick 261208-gbf (M-4) : chaque brouillon encore marqué de l'automate a droit à trois nouvelles tentatives.
      p.etat.reprisesBrouillons = [];
      // Quick 261211-3o6 : chaque mesure en brouillon a droit à trois nouvelles revues par les agents.
      p.etat.revuesMesures = [];
      // Quick 261211-4n4 (OUV-6, 2026-12-11) : chaque thème bloqué à vie est de nouveau annoncé.
      p.etat.blocagesThemes = [];
    }
    // (5) Reprise d'un commit poussé mais non déployé, ou état retenu.
    if (p.etat.phase === 'pousse_non_deploye') return await reprendreDeploiement(p, gel);
    if (p.etat.phase === 'retenu') {
      const code = p.etat.dernierCode ?? 'deploiement_refuse';
      d.journal(`auto : retenu (${code}) : examiner puis npm run veille -- auto --reprendre`);
      sauver(p, code);
      return { code, sortie: 3, sha: p.etat.sha, rapport: p.etat.rapport };
    }
    // (5 bis) Mise en ligne de la tête de main si elle n'est pas en ligne (mode publication, quick 261203-ch6), même
    // quand le jeu n'a rien à faire. À blanc : rien ici, la préparation le dit au journal.
    let mainDeployee: string | null = null;
    if (mode === 'publier') {
      const mise = await mettreMainEnLigne(p);
      if ('arret' in mise) return mise.arret;
      mainDeployee = mise.deployee;
    }
    // Jeu sans rien à faire (quick 261208-gbf, M-6) : en mode publication, reprise des brouillons de l'automate, après
    // la mise en ligne de main, au plus un commit par passage ; à blanc, recensement au journal seulement (M-8).
    const sansJeu = async (): Promise<ResultatAuto> => {
      const codeBase: CodeAuto = mainDeployee !== null ? 'main_en_ligne' : 'rien_a_faire';
      if (mode !== 'publier') {
        preExaminerABlanc(p);
        return termine(p, codeBase, 0, mainDeployee, null);
      }
      const r = await reprendreBrouillons(p);
      if (r.code === 'pret') return await publierCommit(p, { sha: r.sha, comptes: r.comptes, fiches: r.fiches, rapport: r.rapport, empreinte: p.etat.empreinteTraitee, reserves: r.reserves });
      if (r.code !== 'rien') {
        await alerter(p, { code: r.code, empreinte: empreinteVeille(), fiches: r.fiches, rapport: r.rapport, mode: 'publier' });
        return termine(p, r.code, 3, null, r.rapport);
      }
      // Quick 261211-3o6 : la reprise n'a rien commité, revue des mesures (un commit par passage au plus).
      const v = await reviserMesures(p);
      const reserves = [...r.reserves, ...(v.code === 'rien' || v.code === 'pret' ? v.reserves : [])];
      const fiches = [...new Set([...r.fiches, ...v.fiches])];
      if (v.code === 'pret') return await publierCommit(p, { sha: v.sha, comptes: v.comptes, fiches, rapport: v.rapport, empreinte: p.etat.empreinteTraitee, reserves });
      if (v.code !== 'rien') {
        // Les réserves de la reprise (statut épuisé) restent dites avec l'arrêt de la revue.
        await alerter(p, { code: v.code, empreinte: empreinteVeille(), fiches, rapport: v.rapport, mode: 'publier', ...(reserves.length > 0 ? { reserves } : {}) });
        return termine(p, v.code, 3, null, v.rapport);
      }
      const rapport = v.rapport ?? r.rapport;
      // Quick 261211-4n4 (OUV-4) : ni la reprise ni la revue n'ont rien commité ni rien à annoncer : ouverture d'un
      // thème prêt (un commit et une alerte par passage au plus) ; sinon l'ouverture attend le passage suivant.
      if (reserves.length === 0) {
        const o = await ouvrirThemePret(p);
        if (o.code === 'pret') return await publierCommit(p, { sha: o.sha, comptes: o.comptes, fiches: [], rapport: o.rapport, empreinte: p.etat.empreinteTraitee, reserves: o.reserves });
        if (o.code !== 'rien') {
          await alerter(p, { code: o.code, empreinte: empreinteVeille(), fiches: o.fiches, rapport: o.rapport, mode: 'publier' });
          return termine(p, o.code, 3, null, o.rapport);
        }
        if (o.reserves.length > 0) {
          await alerter(p, { code: 'theme_bloque', empreinte: empreinteVeille(), fiches: [], reserves: o.reserves, rapport: o.rapport, mode: 'publier' });
          return termine(p, 'theme_bloque', 0, mainDeployee, o.rapport);
        }
        return termine(p, codeBase, 0, mainDeployee, o.rapport ?? rapport);
      }
      const code: CodeAuto = r.reserves.length > 0 ? 'reprise_epuisee' : 'revue_epuisee';
      await alerter(p, { code, empreinte: empreinteVeille(), fiches, reserves, rapport, mode: 'publier' });
      return termine(p, code, 0, mainDeployee, rapport);
    };
    // (6) Rien de nouveau depuis la veille, ou jeu déjà traité.
    const empreinte = empreinteVeille();
    if (empreinte === null || empreinte === p.etat.empreinteTraitee) return await sansJeu();

    // (7) Préparation jusqu'au commit testé.
    const prep = await preparerPassage(d, { mode });
    if (prep.code === 'rien_a_faire') {
      p.etat.empreinteTraitee = prep.empreinte || empreinte;
      return await sansJeu();
    }
    if (prep.code !== 'pret') {
      await alerter(p, { code: prep.code, empreinte: prep.empreinte, comptes: prep.comptes, rapport: prep.rapport, fiches: prep.fiches });
      if (!CODES_TRANSITOIRES.includes(prep.code)) p.etat.empreinteTraitee = prep.empreinte;
      return termine(p, prep.code, 3, null, prep.rapport);
    }
    const base = { empreinte: prep.empreinte, comptes: prep.comptes, sha: prep.sha, rapport: prep.rapport, fiches: prep.fiches, reserves: prep.reserves };
    // (8) Mode à blanc : tout est prêt, rien n'est poussé.
    if (mode === 'a_blanc') {
      const parGel = gel.gele && calcul.raison === gel.motif;
      const code: CodeAuto = parGel ? 'gel' : 'pret_a_blanc';
      await alerter(p, { ...base, code });
      if (!parGel) p.etat.empreinteTraitee = prep.empreinte;
      return termine(p, code, parGel ? 3 : 0, prep.sha, prep.rapport);
    }
    // (9) Publication (publierCommit, partagée avec la reprise des brouillons).
    return await publierCommit(p, prep);
  } catch (e) {
    d.journal(`auto : exception inattendue (${e instanceof Error ? e.name : 'inconnue'})`);
    try {
      await alerter(p, { code: 'controle_rouge', empreinte: empreinteVeille() });
    } catch {
      // l'alerte ne doit pas masquer l'exception
    }
    sauver(p, 'controle_rouge');
    return { code: 'controle_rouge', sortie: 1, sha: null, rapport: null };
  } finally {
    ecrireEtatAuto(d.dossier, p.etat);
    rendre();
  }
}
