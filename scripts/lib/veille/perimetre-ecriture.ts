// Garde de périmètre d'écriture : filet appliqué au diff INDEXÉ avant tout commit de l'automate (T-10.3-34, T-10.3-37).
// Même en cas de bug de l'orchestrateur, rien ne part hors de la liste blanche, et jamais un texte_source, une archive,
// une mesure, une source, une décision existante de correspondances.yaml, ni une ligne ajoutée par gabarit qui contient
// un tiret long ou moyen ou un mot interdit. Les raisons citent des chemins, jamais le contenu des lignes.
// correspondances.yaml (décision d'Erwan du 2026-12-01, quick 261201-f0h) : HEAD et index sont comparés par
// ecartCorrespondancesAutorise ; seules modifications admises : nouvelles lignes en fin, et une ligne `motif` fermée
// insérée dans une ligne existante sans motif. Toute autre modification d'une ligne existante est refusée.

import { isDeepStrictEqual } from 'node:util';
import { statutRetenu } from '../../../src/lib/content-core/rules/equite.ts';
import { motsInterdits } from '../../../src/lib/content-core/rules/text/forbidden.ts';
import { lireYamlPlafonne } from '../../../src/lib/content-core/yaml-plafonne.ts';
import type { Executer } from './alertes.ts';
import { ecartCorrespondancesAutorise } from './decider.ts';
import { RELECTEUR_AGENT, RELECTEUR_MESURES } from './ecriture-auto.ts';
import { ID_CANDIDAT } from './identite.ts';
import { ID_MESURE } from './revue-mesures.ts';

export const CHEMINS_AUTORISES = [
  'data/import/',
  'data/dataset-datagouv.yaml',
  'data/couverture-themes.yaml',
  'src/content/candidats/',
  'src/content/couverture/',
  'relecture/',
  'ids.lock',
  'LICENSE',
] as const;

/** Fichiers dont les lignes ajoutées viennent des gabarits du code (le texte amont de data/import/ reste tel quel). */
export const FICHIERS_GABARITS = ['data/couverture-themes.yaml', 'src/content/couverture/', 'data/import/correspondances.yaml'] as const;

export type RaisonPerimetre =
  | 'hors_liste'
  | 'archives'
  | 'mesures'
  | 'sources'
  | 'texte_source'
  | 'correspondances_existantes'
  | 'tiret'
  | 'mot_interdit'
  | 'suppression'
  | 'relecture'
  | 'reprise'
  | 'revue_mesures'
  /** Quick 261211-4n4 : commit d'ouverture d'un thème (verifierPerimetreOuverture). */
  | 'ouverture';

const CORRESPONDANCES = 'data/import/correspondances.yaml';
/** Seul fichier écrit par l'automate sous relecture/ (WR-06, revue 10.3) ; tout autre fichier du dossier est hors liste. */
export const JOURNAL_RELECTURE = 'relecture/journal.jsonl';
const THEME = /^[a-z][a-z0-9-]*$/;

/**
 * Vrai si une ligne ajoutée au journal de relecture est une relecture que l'automate a le droit d'écrire : action
 * `marquer`, cible `statut:<id>` ou `case:<thème>/<id>`, relecteur « l'agent d'IA Claude ». Une relecture de mesure
 * (`mesure:…`), un autre relecteur ou une ligne illisible sont refusés : l'import ne
 * relit jamais une mesure, même si l'orchestrateur appelait `marquer` par erreur (D-01 d'origine, renversé le
 * 2026-12-11 pour la revue des mesures seulement). Cette garde est celle de l'import et refuse toujours `mesure:` ; la revue des mesures par les agents (quick 261211-3o6) a sa propre garde, verifierPerimetreMesures.
 */
export function ligneRelectureAutorisee(ligne: string): boolean {
  let o: unknown;
  try {
    o = JSON.parse(ligne);
  } catch {
    return false;
  }
  if (typeof o !== 'object' || o === null || Array.isArray(o)) return false;
  const { action, cible, relecteur } = o as Record<string, unknown>;
  if (action !== 'marquer' || relecteur !== RELECTEUR_AGENT || typeof cible !== 'string') return false;
  const statut = /^statut:(.+)$/.exec(cible);
  if (statut !== null) return ID_CANDIDAT.test(statut[1] as string);
  const kase = /^case:([^/]+)\/(.+)$/.exec(cible);
  return kase !== null && THEME.test(kase[1] as string) && ID_CANDIDAT.test(kase[2] as string);
}
const correspond = (fichier: string, motifs: readonly string[]): boolean => motifs.some((m) => (m.endsWith('/') ? fichier.startsWith(m) : fichier === m));

export function verifierPerimetre(racine: string, executer: Executer): { ok: true } | { ok: false; raisons: { raison: RaisonPerimetre; fichier: string }[] } {
  const raisons: { raison: RaisonPerimetre; fichier: string }[] = [];
  const noter = (raison: RaisonPerimetre, fichier: string): void => {
    if (!raisons.some((r) => r.raison === raison && r.fichier === fichier)) raisons.push({ raison, fichier });
  };
  const git = (args: string[]): { ok: boolean; stdout: string } => {
    const r = executer('git', args, { cwd: racine, timeoutMs: 60_000 });
    return { ok: r.status === 0, stdout: r.stdout };
  };

  const liste = git(['diff', '--cached', '--no-renames', '--name-status', '-z']);
  if (!liste.ok) return { ok: false, raisons: [{ raison: 'hors_liste', fichier: '(diff indexé illisible)' }] };
  const parts = liste.stdout.split('\0').filter((p) => p !== '');
  const fichiers: string[] = [];
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const statut = parts[i] as string;
    const fichier = parts[i + 1] as string;
    fichiers.push(fichier);
    if (statut.startsWith('D') || statut.startsWith('R')) noter('suppression', fichier);
  }

  for (const fichier of fichiers) {
    if (fichier.startsWith('archives/')) noter('archives', fichier);
    else if (fichier.startsWith('src/content/mesures/')) noter('mesures', fichier);
    else if (fichier.startsWith('src/content/sources/')) noter('sources', fichier);
    else if (!correspond(fichier, CHEMINS_AUTORISES)) noter('hors_liste', fichier);
    else if (fichier.startsWith('relecture/') && fichier !== JOURNAL_RELECTURE) noter('hors_liste', fichier);

    if (fichier === CORRESPONDANCES) {
      const tete = git(['show', `HEAD:${CORRESPONDANCES}`]);
      const index = git(['show', `:${CORRESPONDANCES}`]);
      if (!index.ok || !ecartCorrespondancesAutorise(tete.ok ? tete.stdout : '', index.stdout)) noter('correspondances_existantes', fichier);
    }

    const d = git(['diff', '--cached', '-U0', '--no-color', '--', fichier]);
    if (!d.ok) {
      noter('hors_liste', fichier);
      continue;
    }
    const gabarit = correspond(fichier, FICHIERS_GABARITS);
    for (const ligne of d.stdout.split('\n')) {
      if (ligne.startsWith('+++') || ligne.startsWith('---')) continue;
      const signe = ligne[0];
      if (signe !== '+' && signe !== '-') continue;
      const corps = ligne.slice(1);
      if (fichier === CORRESPONDANCES && signe === '-') noter('correspondances_existantes', fichier);
      if (fichier === JOURNAL_RELECTURE && (signe === '-' || !ligneRelectureAutorisee(corps))) noter('relecture', fichier);
      if (/\btexte_source:/.test(corps)) noter('texte_source', fichier);
      if (gabarit && signe === '+') {
        // Tirets long et moyen écrits par échappements : la règle projet les interdit dans le dépôt (IN-02).
        if (/[\u2013\u2014]/.test(corps)) noter('tiret', fichier);
        if (motsInterdits(corps, { exempterCitations: false }).length > 0) noter('mot_interdit', fichier);
      }
    }
  }
  return raisons.length === 0 ? { ok: true } : { ok: false, raisons };
}

const FICHE_CANDIDAT = /^src\/content\/candidats\/([^/]+)\.yaml$/;
const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const LIGNE_BROUILLON = '    statut_relecture: brouillon';
const AJOUTS_REPRISE: ((l: string) => boolean)[] = [
  (l) => l === '    statut_relecture: relu',
  (l) => l === `    relecteur: ${RELECTEUR_AGENT}`,
  (l) => /^ {4}date_relecture: \d{4}-\d{2}-\d{2}$/.test(l),
];

const objet = (v: unknown): Record<string, unknown> | null => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/**
 * Quick 261208-gbf : garde du commit de reprise des brouillons de l'automate, plus étroite que verifierPerimetre (qui
 * reste celle de l'import, inchangée). Seules modifications admises : pour chaque fiche ciblée, le statut retenu en
 * preview passe de `brouillon` à `relu` avec relecteur « l'agent d'IA Claude » et date_relecture au jour (comparaison
 * structurelle HEAD contre index, puis contrôle ligne à ligne) ; au journal de relecture, exactement une ligne
 * `statut:<fiche>` par fiche modifiée, écrite par l'agent. Tout le reste : `reprise` (`suppression` pour D ou R).
 * Les raisons citent des chemins, jamais le contenu des lignes.
 */
export function verifierPerimetreReprise(racine: string, executer: Executer, fiches: readonly string[]): { ok: true } | { ok: false; raisons: { raison: RaisonPerimetre; fichier: string }[] } {
  const raisons: { raison: RaisonPerimetre; fichier: string }[] = [];
  const noter = (raison: RaisonPerimetre, fichier: string): void => {
    if (!raisons.some((r) => r.raison === raison && r.fichier === fichier)) raisons.push({ raison, fichier });
  };
  const git = (args: string[]): { ok: boolean; stdout: string } => {
    const r = executer('git', args, { cwd: racine, timeoutMs: 60_000 });
    return { ok: r.status === 0, stdout: r.stdout };
  };
  const cibles = new Set(fiches.filter((f) => ID_CANDIDAT.test(f)));
  if (cibles.size !== fiches.length) noter('reprise', '(fiches ciblées invalides)');

  const liste = git(['diff', '--cached', '--no-renames', '--name-status', '-z']);
  if (!liste.ok) return { ok: false, raisons: [{ raison: 'reprise', fichier: '(diff indexé illisible)' }] };
  const parts = liste.stdout.split('\0').filter((p) => p !== '');
  const modifiees: string[] = [];
  let journal = false;
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const statut = parts[i] as string;
    const fichier = parts[i + 1] as string;
    const d = git(['diff', '--cached', '-U0', '--no-color', '--', fichier]);
    if (!d.ok) noter('reprise', fichier);
    const ajoutees: string[] = [];
    const retirees: string[] = [];
    for (const ligne of d.ok ? d.stdout.split('\n') : []) {
      if (ligne.startsWith('+++') || ligne.startsWith('---')) continue;
      if (ligne[0] === '+') ajoutees.push(ligne.slice(1));
      else if (ligne[0] === '-') retirees.push(ligne.slice(1));
    }
    // Règle texte_source de verifierPerimetre, reprise telle quelle.
    if ([...ajoutees, ...retirees].some((l) => /\btexte_source:/.test(l))) noter('texte_source', fichier);
    if (statut.startsWith('D') || statut.startsWith('R')) {
      noter('suppression', fichier);
      continue;
    }
    if (statut !== 'M') {
      noter('reprise', fichier);
      continue;
    }
    if (fichier === JOURNAL_RELECTURE) {
      journal = true;
      continue;
    }
    const m = FICHE_CANDIDAT.exec(fichier);
    const fiche = m?.[1];
    if (fiche === undefined || !cibles.has(fiche)) {
      noter('reprise', fichier);
      continue;
    }
    modifiees.push(fiche);
    if (!ficheRepriseAutorisee(git, fichier) || !lignesRepriseAutorisees(ajoutees, retirees)) noter('reprise', fichier);
  }

  // Journal : aucune ligne retirée, une ligne `statut:<fiche>` de l'agent par fiche modifiée, rien d'autre.
  if (journal || modifiees.length > 0) {
    const d = journal ? git(['diff', '--cached', '-U0', '--no-color', '--', JOURNAL_RELECTURE]) : { ok: true, stdout: '' };
    if (!d.ok) noter('reprise', JOURNAL_RELECTURE);
    const vus = new Map<string, number>();
    for (const ligne of d.stdout.split('\n')) {
      if (ligne.startsWith('+++') || ligne.startsWith('---')) continue;
      if (ligne[0] === '-') noter('reprise', JOURNAL_RELECTURE);
      if (ligne[0] !== '+') continue;
      const corps = ligne.slice(1);
      let cible: unknown;
      try {
        cible = (JSON.parse(corps) as Record<string, unknown>).cible;
      } catch {
        cible = null;
      }
      const f = typeof cible === 'string' && cible.startsWith('statut:') ? cible.slice('statut:'.length) : null;
      if (!ligneRelectureAutorisee(corps) || f === null || !modifiees.includes(f)) noter('reprise', JOURNAL_RELECTURE);
      else vus.set(f, (vus.get(f) ?? 0) + 1);
    }
    if (modifiees.some((f) => vus.get(f) !== 1)) noter('reprise', JOURNAL_RELECTURE);
  }
  return raisons.length === 0 ? { ok: true } : { ok: false, raisons };
}

function ficheRepriseAutorisee(git: (args: string[]) => { ok: boolean; stdout: string }, fichier: string): boolean {
  const tete = git(['show', `HEAD:${fichier}`]);
  const index = git(['show', `:${fichier}`]);
  if (!tete.ok || !index.ok) return false;
  let h: Record<string, unknown>;
  let x: Record<string, unknown>;
  try {
    h = lireYamlPlafonne(tete.stdout, fichier);
    x = lireYamlPlafonne(index.stdout, fichier);
  } catch {
    return false;
  }
  if (!Array.isArray(h.statuts) || !Array.isArray(x.statuts) || h.statuts.length !== x.statuts.length) return false;
  const sh = h.statuts as unknown[];
  const sx = x.statuts as unknown[];
  const i = sh.indexOf(statutRetenu(sh, 'preview'));
  const avant = objet(sh[i]);
  const apres = objet(sx[i]);
  if (i < 0 || avant === null || apres === null) return false;
  if (avant.statut_relecture !== 'brouillon' || Object.hasOwn(avant, 'relecteur') || Object.hasOwn(avant, 'date_relecture')) return false;
  if (apres.statut_relecture !== 'relu' || apres.relecteur !== RELECTEUR_AGENT || typeof apres.date_relecture !== 'string' || !JOUR.test(apres.date_relecture)) return false;
  const reste: Record<string, unknown> = { ...apres, statut_relecture: 'brouillon' };
  delete reste.relecteur;
  delete reste.date_relecture;
  if (!isDeepStrictEqual(reste, avant)) return false;
  return isDeepStrictEqual({ ...x, statuts: sx.map((s, k) => (k === i ? avant : s)) }, h);
}

function lignesRepriseAutorisees(ajoutees: readonly string[], retirees: readonly string[]): boolean {
  if (retirees.length !== 1 || retirees[0] !== LIGNE_BROUILLON) return false;
  const pris = new Set<number>();
  for (const l of ajoutees) {
    const k = AJOUTS_REPRISE.findIndex((ok) => ok(l));
    if (k < 0 || pris.has(k)) return false;
    pris.add(k);
  }
  return pris.has(0);
}

// ---- Revue des mesures (quick 261211-3o6) ----

const FICHIER_MESURE = /^src\/content\/mesures\/([^/]+)\/([^/]+)\.yaml$/;
const LIGNE_BROUILLON_MESURE = 'statut_relecture: brouillon';
const AJOUTS_MESURE: ((l: string) => boolean)[] = [
  (l) => l === 'statut_relecture: relu',
  (l) => l === `relecteur: ${RELECTEUR_MESURES}`,
  (l) => /^date_relecture: \d{4}-\d{2}-\d{2}$/.test(l),
];

/** Id de la mesure d'une ligne de journal écrite par la revue des mesures, ou null si la ligne n'en est pas une. */
function mesureDeLigne(ligne: string): string | null {
  let o: unknown;
  try {
    o = JSON.parse(ligne);
  } catch {
    return null;
  }
  const r = objet(o);
  if (r === null) return null;
  if (r.action !== 'marquer' || r.relecteur !== RELECTEUR_MESURES || typeof r.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(r.sha256)) return null;
  const m = typeof r.cible === 'string' ? /^mesure:(.+)$/.exec(r.cible) : null;
  const id = m?.[1];
  return id !== undefined && ID_MESURE.test(id) ? id : null;
}

/** Vrai si une ligne ajoutée au journal est une relecture de mesure par les deux agents (action marquer, empreinte). */
export const ligneRelectureMesureAutorisee = (ligne: string): boolean => mesureDeLigne(ligne) !== null;

/**
 * Quick 261211-3o6 : garde du commit de la revue des mesures, plus étroite que verifierPerimetre (inchangée, qui refuse
 * toute mesure). Seules modifications admises : pour chaque mesure ciblée, `statut_relecture` passe de `brouillon` à
 * `relu` avec relecteur « deux agents d'IA Claude » et date_relecture au jour, rien d'autre (comparaison structurelle
 * HEAD contre index, puis contrôle ligne à ligne) ; au journal de relecture, exactement une ligne `mesure:<id>` par
 * mesure modifiée. Tout le reste : `revue_mesures` (`suppression` pour D ou R). Les raisons citent des chemins, jamais
 * le contenu des lignes.
 */
export function verifierPerimetreMesures(racine: string, executer: Executer, ids: readonly string[]): { ok: true } | { ok: false; raisons: { raison: RaisonPerimetre; fichier: string }[] } {
  const raisons: { raison: RaisonPerimetre; fichier: string }[] = [];
  const noter = (raison: RaisonPerimetre, fichier: string): void => {
    if (!raisons.some((r) => r.raison === raison && r.fichier === fichier)) raisons.push({ raison, fichier });
  };
  const git = (args: string[]): { ok: boolean; stdout: string } => {
    const r = executer('git', args, { cwd: racine, timeoutMs: 60_000 });
    return { ok: r.status === 0, stdout: r.stdout };
  };
  const cibles = new Set(ids.filter((id) => ID_MESURE.test(id)));
  if (cibles.size !== ids.length) noter('revue_mesures', '(mesures ciblées invalides)');

  const liste = git(['diff', '--cached', '--no-renames', '--name-status', '-z']);
  if (!liste.ok) return { ok: false, raisons: [{ raison: 'revue_mesures', fichier: '(diff indexé illisible)' }] };
  const parts = liste.stdout.split('\0').filter((p) => p !== '');
  const modifiees: string[] = [];
  let journal = false;
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const statut = parts[i] as string;
    const fichier = parts[i + 1] as string;
    const d = git(['diff', '--cached', '-U0', '--no-color', '--', fichier]);
    if (!d.ok) noter('revue_mesures', fichier);
    const ajoutees: string[] = [];
    const retirees: string[] = [];
    for (const ligne of d.ok ? d.stdout.split('\n') : []) {
      if (ligne.startsWith('+++') || ligne.startsWith('---')) continue;
      if (ligne[0] === '+') ajoutees.push(ligne.slice(1));
      else if (ligne[0] === '-') retirees.push(ligne.slice(1));
    }
    // Règle texte_source de verifierPerimetre, reprise telle quelle.
    if ([...ajoutees, ...retirees].some((l) => /\btexte_source:/.test(l))) noter('texte_source', fichier);
    if (statut.startsWith('D') || statut.startsWith('R')) {
      noter('suppression', fichier);
      continue;
    }
    if (statut !== 'M') {
      noter('revue_mesures', fichier);
      continue;
    }
    if (fichier === JOURNAL_RELECTURE) {
      journal = true;
      continue;
    }
    const m = FICHIER_MESURE.exec(fichier);
    const id = m === null ? undefined : `${m[1]}/${m[2]}`;
    if (id === undefined || !cibles.has(id)) {
      noter('revue_mesures', fichier);
      continue;
    }
    modifiees.push(id);
    if (!mesureRevueAutorisee(git, fichier, id) || !lignesMesureAutorisees(ajoutees, retirees)) noter('revue_mesures', fichier);
  }

  // Journal : aucune ligne retirée, une ligne `mesure:<id>` des deux agents par mesure modifiée, rien d'autre.
  if (journal || modifiees.length > 0) {
    const d = journal ? git(['diff', '--cached', '-U0', '--no-color', '--', JOURNAL_RELECTURE]) : { ok: true, stdout: '' };
    if (!d.ok) noter('revue_mesures', JOURNAL_RELECTURE);
    const vus = new Map<string, number>();
    for (const ligne of d.stdout.split('\n')) {
      if (ligne.startsWith('+++') || ligne.startsWith('---')) continue;
      if (ligne[0] === '-') noter('revue_mesures', JOURNAL_RELECTURE);
      if (ligne[0] !== '+') continue;
      const id = mesureDeLigne(ligne.slice(1));
      if (id === null || !modifiees.includes(id)) noter('revue_mesures', JOURNAL_RELECTURE);
      else vus.set(id, (vus.get(id) ?? 0) + 1);
    }
    if (modifiees.some((id) => vus.get(id) !== 1)) noter('revue_mesures', JOURNAL_RELECTURE);
  }
  return raisons.length === 0 ? { ok: true } : { ok: false, raisons };
}

function mesureRevueAutorisee(git: (args: string[]) => { ok: boolean; stdout: string }, fichier: string, id: string): boolean {
  const tete = git(['show', `HEAD:${fichier}`]);
  const index = git(['show', `:${fichier}`]);
  if (!tete.ok || !index.ok) return false;
  let avant: Record<string, unknown>;
  let apres: Record<string, unknown>;
  try {
    avant = lireYamlPlafonne(tete.stdout, fichier);
    apres = lireYamlPlafonne(index.stdout, fichier);
  } catch {
    return false;
  }
  if (avant.id !== id || apres.id !== id) return false;
  if (avant.statut_relecture !== 'brouillon' || Object.hasOwn(avant, 'relecteur') || Object.hasOwn(avant, 'date_relecture')) return false;
  if (apres.statut_relecture !== 'relu' || apres.relecteur !== RELECTEUR_MESURES || typeof apres.date_relecture !== 'string' || !JOUR.test(apres.date_relecture)) return false;
  const reste: Record<string, unknown> = { ...apres, statut_relecture: 'brouillon' };
  delete reste.relecteur;
  delete reste.date_relecture;
  return isDeepStrictEqual(reste, avant);
}

function lignesMesureAutorisees(ajoutees: readonly string[], retirees: readonly string[]): boolean {
  if (retirees.length !== 1 || retirees[0] !== LIGNE_BROUILLON_MESURE) return false;
  if (ajoutees.length !== AJOUTS_MESURE.length) return false;
  const pris = new Set<number>();
  for (const l of ajoutees) {
    const k = AJOUTS_MESURE.findIndex((ok) => ok(l));
    if (k < 0 || pris.has(k)) return false;
    pris.add(k);
  }
  return pris.size === AJOUTS_MESURE.length;
}

// ---- Ouverture des thèmes (quick 261211-4n4) ----

const LISTE_PUBLICATION = 'config/publication.yml';
const SLUG_THEME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Ligne ajoutée au journal par l'ouverture : action publier, relecteur des deux agents, empreinte, date du jour. */
function cibleOuverture(ligne: string): string | null {
  let o: unknown;
  try {
    o = JSON.parse(ligne);
  } catch {
    return null;
  }
  const r = objet(o);
  if (r === null) return null;
  if (r.action !== 'publier' || r.relecteur !== RELECTEUR_MESURES || typeof r.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(r.sha256)) return null;
  if (typeof r.date !== 'string' || !JOUR.test(r.date) || typeof r.cible !== 'string') return null;
  return r.cible;
}

/**
 * Quick 261211-4n4 (T-4n4-01) : garde du commit d'ouverture d'un thème. Fichiers admis, rien d'autre :
 * config/publication.yml (une ligne `  - <theme>` ajoutée, ou `themes_ouverts: []` remplacé par la liste d'un élément) ;
 * le fichier du thème (brouillon -> publie, relecteur des deux agents, date au jour, tout le reste égal) ; chaque mesure
 * ciblée (relu -> publie sur ce thème, tout le reste égal) ; la couverture du thème si des cases sont listées (seules
 * ces cases changent, etat -> mesures, verifie_le, verifie_par) ; le journal (aucune ligne retirée, exactement une ligne
 * publier par mesure, par case listée et pour le thème). Raison `ouverture` (`suppression` pour D ou R). Les raisons
 * citent des chemins, jamais le contenu des lignes.
 */
export function verifierPerimetreOuverture(
  racine: string,
  executer: Executer,
  cible: { theme: string; mesures: readonly string[]; cases: readonly string[] },
): { ok: true } | { ok: false; raisons: { raison: RaisonPerimetre; fichier: string }[] } {
  const raisons: { raison: RaisonPerimetre; fichier: string }[] = [];
  const noter = (raison: RaisonPerimetre, fichier: string): void => {
    if (!raisons.some((r) => r.raison === raison && r.fichier === fichier)) raisons.push({ raison, fichier });
  };
  const git = (args: string[]): { ok: boolean; stdout: string } => {
    const r = executer('git', args, { cwd: racine, timeoutMs: 60_000 });
    return { ok: r.status === 0, stdout: r.stdout };
  };
  const theme = cible.theme;
  if (!SLUG_THEME.test(theme) || !cible.mesures.every((id) => ID_MESURE.test(id)) || !cible.cases.every((id) => ID_CANDIDAT.test(id))) {
    return { ok: false, raisons: [{ raison: 'ouverture', fichier: '(cible invalide)' }] };
  }
  const fichierTheme = `src/content/themes/${theme}.yaml`;
  const fichierCouverture = `src/content/couverture/${theme}.yaml`;
  const fichiersMesures = new Map(cible.mesures.map((id) => [`src/content/mesures/${id}.yaml`, id]));

  const liste = git(['diff', '--cached', '--no-renames', '--name-status', '-z']);
  if (!liste.ok) return { ok: false, raisons: [{ raison: 'ouverture', fichier: '(diff indexé illisible)' }] };
  const parts = liste.stdout.split('\0').filter((p) => p !== '');
  let themeVu = false;
  let journal = false;
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const statut = parts[i] as string;
    const fichier = parts[i + 1] as string;
    const d = git(['diff', '--cached', '-U0', '--no-color', '--', fichier]);
    if (!d.ok) noter('ouverture', fichier);
    const ajoutees: string[] = [];
    const retirees: string[] = [];
    for (const ligne of d.ok ? d.stdout.split('\n') : []) {
      if (ligne.startsWith('+++') || ligne.startsWith('---')) continue;
      if (ligne[0] === '+') ajoutees.push(ligne.slice(1));
      else if (ligne[0] === '-') retirees.push(ligne.slice(1));
    }
    // Règle texte_source de verifierPerimetre, reprise telle quelle.
    if ([...ajoutees, ...retirees].some((l) => /\btexte_source:/.test(l))) noter('texte_source', fichier);
    if (statut.startsWith('D') || statut.startsWith('R')) {
      noter('suppression', fichier);
      continue;
    }
    if (statut !== 'M') {
      noter('ouverture', fichier);
      continue;
    }
    if (fichier === LISTE_PUBLICATION) {
      const ligne = `  - ${theme}`;
      const ajout = retirees.length === 0 && ajoutees.length === 1 && ajoutees[0] === ligne;
      const depuisVide = retirees.length === 1 && retirees[0] === 'themes_ouverts: []' && ajoutees.length === 2 && ajoutees[0] === 'themes_ouverts:' && ajoutees[1] === ligne;
      if (!ajout && !depuisVide) noter('ouverture', fichier);
      continue;
    }
    if (fichier === JOURNAL_RELECTURE) {
      journal = true;
      continue;
    }
    if (fichier === fichierTheme) {
      themeVu = true;
      if (!themeOuvertAutorise(git, fichier, theme)) noter('ouverture', fichier);
      continue;
    }
    const id = fichiersMesures.get(fichier);
    if (id !== undefined) {
      if (!mesurePublieeAutorisee(git, fichier, id, theme) || retirees.length !== 1 || retirees[0] !== 'statut_relecture: relu' || ajoutees.length !== 1 || ajoutees[0] !== 'statut_relecture: publie') {
        noter('ouverture', fichier);
      }
      continue;
    }
    if (fichier === fichierCouverture && cible.cases.length > 0) {
      if (!casesAutorisees(git, fichier, theme, cible.cases)) noter('ouverture', fichier);
      continue;
    }
    noter('ouverture', fichier);
  }
  if (!themeVu) noter('ouverture', fichierTheme);

  // Journal : aucune ligne retirée ; exactement une ligne publier par mesure, par case listée et pour le thème.
  const attendues = [...cible.mesures.map((id) => `mesure:${id}`), ...cible.cases.map((id) => `case:${theme}/${id}`), `theme:${theme}`];
  const d = journal ? git(['diff', '--cached', '-U0', '--no-color', '--', JOURNAL_RELECTURE]) : { ok: true, stdout: '' };
  if (!d.ok) noter('ouverture', JOURNAL_RELECTURE);
  const vus = new Map<string, number>();
  for (const ligne of d.stdout.split('\n')) {
    if (ligne.startsWith('+++') || ligne.startsWith('---')) continue;
    if (ligne[0] === '-') noter('ouverture', JOURNAL_RELECTURE);
    if (ligne[0] !== '+') continue;
    const c = cibleOuverture(ligne.slice(1));
    if (c === null || !attendues.includes(c)) noter('ouverture', JOURNAL_RELECTURE);
    else vus.set(c, (vus.get(c) ?? 0) + 1);
  }
  if (attendues.some((c) => vus.get(c) !== 1)) noter('ouverture', JOURNAL_RELECTURE);
  return raisons.length === 0 ? { ok: true } : { ok: false, raisons };
}

function lireDeuxVersions(git: (args: string[]) => { ok: boolean; stdout: string }, fichier: string): { avant: Record<string, unknown>; apres: Record<string, unknown> } | null {
  const tete = git(['show', `HEAD:${fichier}`]);
  const index = git(['show', `:${fichier}`]);
  if (!tete.ok || !index.ok) return null;
  try {
    return { avant: lireYamlPlafonne(tete.stdout, fichier), apres: lireYamlPlafonne(index.stdout, fichier) };
  } catch {
    return null;
  }
}

function themeOuvertAutorise(git: (args: string[]) => { ok: boolean; stdout: string }, fichier: string, theme: string): boolean {
  const v = lireDeuxVersions(git, fichier);
  if (v === null) return false;
  const { avant, apres } = v;
  if (avant.id !== theme || apres.id !== theme) return false;
  if (avant.statut_relecture !== 'brouillon' || apres.statut_relecture !== 'publie') return false;
  if (apres.relecteur !== RELECTEUR_MESURES || typeof apres.date_relecture !== 'string' || !JOUR.test(apres.date_relecture)) return false;
  const sansRelecture = (o: Record<string, unknown>): Record<string, unknown> => {
    const r = { ...o };
    delete r.statut_relecture;
    delete r.relecteur;
    delete r.date_relecture;
    return r;
  };
  return isDeepStrictEqual(sansRelecture(avant), sansRelecture(apres));
}

function mesurePublieeAutorisee(git: (args: string[]) => { ok: boolean; stdout: string }, fichier: string, id: string, theme: string): boolean {
  const v = lireDeuxVersions(git, fichier);
  if (v === null) return false;
  const { avant, apres } = v;
  if (avant.id !== id || apres.id !== id || avant.theme !== theme) return false;
  if (avant.statut_relecture !== 'relu' || apres.statut_relecture !== 'publie') return false;
  return isDeepStrictEqual({ ...apres, statut_relecture: 'relu' }, avant);
}

function casesAutorisees(git: (args: string[]) => { ok: boolean; stdout: string }, fichier: string, theme: string, personnes: readonly string[]): boolean {
  const v = lireDeuxVersions(git, fichier);
  if (v === null) return false;
  const { avant, apres } = v;
  if (avant.theme !== theme || apres.theme !== theme) return false;
  const ca = avant.cases;
  const cp = apres.cases;
  if (!Array.isArray(ca) || !Array.isArray(cp) || ca.length !== cp.length) return false;
  const { cases: _a, ...restAvant } = avant;
  const { cases: _b, ...restApres } = apres;
  if (!isDeepStrictEqual(restAvant, restApres)) return false;
  const changees = new Set<string>();
  for (let i = 0; i < ca.length; i++) {
    const x = objet(ca[i]);
    const y = objet(cp[i]);
    if (x === null || y === null || x.candidat !== y.candidat) return false;
    if (isDeepStrictEqual(x, y)) continue;
    if (typeof x.candidat !== 'string' || !personnes.includes(x.candidat)) return false;
    if (x.etat === 'mesures' || y.etat !== 'mesures' || y.verifie_par !== RELECTEUR_MESURES || typeof y.verifie_le !== 'string' || !JOUR.test(y.verifie_le)) return false;
    if (!isDeepStrictEqual({ ...y, etat: x.etat, verifie_le: x.verifie_le, verifie_par: x.verifie_par }, x)) return false;
    changees.add(x.candidat);
  }
  return personnes.every((p) => changees.has(p));
}
