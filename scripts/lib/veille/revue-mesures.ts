// Revue des mesures par les agents (quick 261211-3o6, PR A). Demande d'Erwan du 2026-12-11 (« I want automatic
// review », puis « Review, then open themes ») : l'automate fait relire par les deux mêmes agents d'IA les mesures en
// `brouillon` et marque `relu` celles qu'ils confirment. Une mesure `relu` reste invisible en production (seul
// `publie` l'est). Fail-closed : tout doute laisse la mesure en brouillon, jamais l'inverse.
// Ce module ne fait que lire (fichiers du dépôt, registre de relecture) : il n'importe ni auto.ts ni etat-auto.ts.
//
// DEC-1 : un échec des contrôles déterministes n'est pas compté (il se reproduit à l'identique, ne coûte rien, laisse
//   la mesure en brouillon) ; il n'occupe aucune place du lot et ne déclenche aucune alerte (rapport local et comptes
//   par raison dans le journal du passage seulement).
// DEC-2 : nombres, nombres en lettres et noms de mois des champs titre, resume, detaille, enfant et aine comparés
//   STRICTEMENT à texte_source et chiffrage.texte (eux-mêmes retrouvés mot pour mot dans l'archive), avec les
//   extracteurs du site (numbers.ts, word-numbers.ts) ; tout écart bloque, là où REGLE-04 ne donne parfois qu'un
//   avertissement.
// DEC-4 : 15 mesures et 3 USD par passage (continuerLot), budget distinct de celui de la reprise des statuts.
// DEC-5 : écarts supplémentaires (deja_au_journal, niveaux_incomplets, source_autre_personne, extrait_introuvable).
// DEC-6 : un seul loadAll en production ; toute erreur et tout avertissement sur le fichier de la mesure ou de sa
//   source bloque, sauf la liste fermée AVERTISSEMENTS_TOLERES ; mots interdits et verbes connotés cherchés aussi dans
//   les citations entre guillemets.
// DEC-7 : le recensement reçoit un filtre (injection de test du monde simulé : mesures fictives seulement).
// Compteurs : etat-auto.json, clé (mesure, empreinte du contenu), REVUE_TENTATIVES_MAX au total, une par passage.
// Fonctions pures : elles rendent toujours une nouvelle liste.

import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { checkContained, loadAll, type Entry } from '../../../src/lib/content-core/load.ts';
import { ARCHIVE_TAILLE_MAX } from '../../../src/lib/content-core/rules/config.ts';
import { dansPerimetre } from '../../../src/lib/content-core/rules/equite.ts';
import { motsInterdits, verbesConnotes } from '../../../src/lib/content-core/rules/text/forbidden.ts';
import { foldKey, sansMarqueurs } from '../../../src/lib/content-core/rules/text/normalize.ts';
import { extractNumberWords, extractNumbers } from '../../../src/lib/content-core/rules/text/numbers.ts';
import { haystack, quoteIn } from '../../../src/lib/content-core/rules/text/verbatim.ts';
import { extractWordNumbers } from '../../../src/lib/content-core/rules/text/word-numbers.ts';
import { words } from '../../../src/lib/content-core/rules/text/words.ts';
import { lireYamlPlafonne } from '../../../src/lib/content-core/yaml-plafonne.ts';
import { loadPublicationConfig } from '../../../src/lib/publication-config.ts';
import { empreinteMesure } from '../relecture/etat.ts';
import { lireJournal, lireNotes, notesOuvertes } from '../relecture/registre.ts';
import { neutraliserBornes, nomsExtraitsMesure, positionsNom } from './agent-claude.ts';
import { ID_CANDIDAT } from './identite.ts';
import { TEXTE_MAX } from './sources-texte.ts';

export const REVUE_TENTATIVES_MAX = 3;
/**
 * Interrupteur de la revue des mesures (décision d'Erwan du 2026-12-12) : drapeau `revue_mesures_active` de
 * config/publication.yml, lu à la racine donnée (le worktree aligné sur origin/main). Clé absente : actif. Valeur
 * illisible, fichier illisible ou toute erreur de lecture : INACTIF (échec fermé). Les statuts et le reste de
 * l'automate ne dépendent pas de ce drapeau.
 */
export function revueMesuresActive(racine: string): boolean {
  try {
    return loadPublicationConfig(racine).revueMesuresActive;
  } catch {
    return false;
  }
}

export const REVUE_MESURES_MAX_PAR_PASSAGE = 15;
export const BUDGET_REVUE_MESURES_USD = 3;
export const REVUES_MAX = 500;
/** Motif du champ `id` de schemas/mesure.schema.json. */
export const ID_MESURE = /^[a-z][a-z0-9]*(-[a-z0-9]+)+\/[a-z0-9]+(-[a-z0-9]+)*$/;
/** DEC-6 : seuls avertissements tolérés (qualité rédactionnelle, jamais neutralité ni sourçage). */
export const AVERTISSEMENTS_TOLERES: readonly string[] = ['LISIBILITE_ENFANT_FAIBLE'];
export const SUJET_REVUE_MESURES = (n: number): string => `relecture(mesures): relu par deux agents d'IA Claude (${n} mesure(s))`;
/** Noms des mois, forme foldKey. */
export const MOIS: readonly string[] = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];

export type RaisonEcartMesure =
  | 'note_ouverte'
  | 'deja_au_journal'
  | 'hors_perimetre'
  | 'theme_absent'
  | 'source_absente'
  | 'source_non_primaire'
  | 'source_non_datee'
  | 'source_autre_personne'
  | 'archive_absente'
  | 'archive_alteree'
  | 'texte_source_hors_archive'
  | 'extrait_introuvable'
  | 'niveaux_incomplets'
  | 'diagnostic'
  | 'nombre_hors_source'
  | 'mois_hors_source'
  | 'mot_interdit'
  | 'illisible';

export interface MesureRecensee {
  id: string;
  theme: string;
  candidat: string;
  fichier: string;
}

export interface MesureARevoir {
  id: string;
  candidat: string;
  theme: string;
  empreinte: string;
  personne: string;
  nomFamille: string;
  titre: string;
  texteSource: string;
  redactions: { resume: string; detaille: string; enfant: string; aine: string };
  chiffrage: string | null;
  /** Texte de l'archive, UTF-8 en NFC. */
  archive: string;
}

export interface ExamenMesures {
  mesures: MesureARevoir[];
  ecartees: { mesure: string; raison: RaisonEcartMesure }[];
  /** Toutes les mesures examinées (écartées comprises), pour l'élagage des compteurs. */
  empreintes: { mesure: string; empreinte: string }[];
}

const DOSSIER_MESURES = 'src/content/mesures';
const TYPES_SOURCE = ['programme', 'site_candidat', 'site_parti', 'discours', 'tribune', 'depot_cc'];
const AUTEURS_SOURCE = ['candidat', 'parti_du_candidat', 'coalition'];
const DATE_PUBLICATION = /^\d{4}(-\d{2}(-\d{2})?)?$/;
const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const NIVEAUX = ['resume', 'detaille', 'enfant', 'aine'] as const;

const parTheme = <T extends { theme: string; id: string }>(a: T, b: T): number =>
  a.theme < b.theme ? -1 : a.theme > b.theme ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

const objet = (v: unknown): Record<string, unknown> | null => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const chaine = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/**
 * Recensement bon marché (sans loadAll) des mesures en brouillon : id conforme, segment candidat conforme, filtre vrai.
 * Tri par thème puis id. Ne lève jamais : un fichier illisible est ignoré, un dossier absent donne [].
 */
export function recenserMesuresBrouillon(racine: string, filtre: (id: string) => boolean = () => true): MesureRecensee[] {
  const out: MesureRecensee[] = [];
  let dossiers: string[];
  try {
    dossiers = readdirSync(path.join(racine, DOSSIER_MESURES), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
  } catch {
    return [];
  }
  for (const candidat of dossiers) {
    if (!ID_CANDIDAT.test(candidat)) continue;
    let fichiers: string[];
    try {
      fichiers = readdirSync(path.join(racine, DOSSIER_MESURES, candidat)).filter((f) => f.endsWith('.yaml')).sort();
    } catch {
      continue;
    }
    for (const f of fichiers) {
      const rel = `${DOSSIER_MESURES}/${candidat}/${f}`;
      try {
        const doc = lireYamlPlafonne(readFileSync(path.join(racine, rel), 'utf8'), rel);
        if (doc.statut_relecture !== 'brouillon') continue;
        const id = doc.id;
        if (typeof id !== 'string' || !ID_MESURE.test(id) || id !== `${candidat}/${f.slice(0, -'.yaml'.length)}`) continue;
        if (typeof doc.theme !== 'string') continue;
        if (!filtre(id)) continue;
        out.push({ id, theme: doc.theme, candidat, fichier: rel });
      } catch {
        // fichier illisible : ignoré
      }
    }
  }
  return out.sort(parTheme);
}

/** Mots (forme foldKey) d'un texte qui sont des noms de mois. */
const moisDe = (s: string): string[] => words(s).map(foldKey).filter((w) => MOIS.includes(w));

/** DEC-2 : vrai si un nombre, un nombre en lettres ou une quantité d'un champ n'est pas établi par la base. */
function nombreHorsSource(champs: readonly string[], base: string): boolean {
  const nombres = new Set([...extractNumbers(base), ...extractWordNumbers(base).map((n) => n.valeur)]);
  const motsNombres = new Set(extractNumberWords(base));
  for (const brut of champs) {
    const texte = sansMarqueurs(brut);
    if (extractNumbers(texte).some((v) => !nombres.has(v))) return true;
    const couverts = new Set<string>();
    for (const { valeur, mots } of extractWordNumbers(texte)) {
      for (const m of mots) couverts.add(m);
      if (!nombres.has(valeur)) return true;
    }
    if (extractNumberWords(texte).some((m) => !couverts.has(m) && !motsNombres.has(m))) return true;
  }
  return false;
}

/** Chemin d'archive relatif, sous archives/, sans remontée ni chemin absolu, confiné sous la racine. */
function lireOctetsArchive(racine: string, extrait: unknown): Buffer | null {
  if (typeof extrait !== 'string' || extrait === '' || path.isAbsolute(extrait) || extrait.includes('\\')) return null;
  const segments = extrait.split('/');
  if (segments[0] !== 'archives' || segments.some((s) => s === '..' || s === '.' || s === '')) return null;
  const fichier = path.join(racine, ...segments);
  if (checkContained(racine, fichier) !== undefined) return null;
  try {
    if (statSync(fichier).size > ARCHIVE_TAILLE_MAX) return null;
    return readFileSync(fichier);
  } catch {
    return null;
  }
}

type Issue = { ok: true; mesure: MesureARevoir } | { ok: false; raison: RaisonEcartMesure };

interface Contexte {
  racine: string;
  entrees: Map<string, Entry>;
  diagnostics: { code: string; severity: string; file: string }[];
  journal: Set<string>;
  notes: Map<string, unknown[]>;
}

function examinerUne(c: Contexte, id: string): Issue {
  const ecart = (raison: RaisonEcartMesure): Issue => ({ ok: false, raison });
  const e = c.entrees.get(`mesures:${id}`);
  const d = e === undefined ? null : objet(e.data);
  if (e === undefined || d === null) return ecart('illisible');
  const cible = `mesure:${id}`;
  if ((c.notes.get(cible) ?? []).length > 0) return ecart('note_ouverte');
  if (c.journal.has(cible)) return ecart('deja_au_journal');

  const candidat = chaine(d.candidat);
  const fiche = candidat === null ? undefined : c.entrees.get(`candidats:${candidat}`);
  if (candidat === null || fiche === undefined || !dansPerimetre(fiche.data.statuts, 'production')) return ecart('hors_perimetre');
  const theme = chaine(d.theme);
  if (theme === null || !c.entrees.has(`themes:${theme}`)) return ecart('theme_absent');

  const sourceId = chaine(d.source);
  const source = sourceId === null ? undefined : c.entrees.get(`sources:${sourceId}`);
  if (source === undefined) return ecart('source_absente');
  const s = source.data;
  if (!TYPES_SOURCE.includes(String(s.type)) || !AUTEURS_SOURCE.includes(String(s.auteur))) return ecart('source_non_primaire');
  if (typeof s.date_publication !== 'string' || !DATE_PUBLICATION.test(s.date_publication)) return ecart('source_non_datee');
  if (typeof s.date_consultation !== 'string' || !JOUR.test(s.date_consultation)) return ecart('source_non_datee');
  if (!Array.isArray(s.candidats) || !s.candidats.includes(candidat)) return ecart('source_autre_personne');

  const archive = objet(s.archive);
  const octets = archive === null ? null : lireOctetsArchive(c.racine, archive.extrait);
  if (archive === null || octets === null) return ecart('archive_absente');
  if (createHash('sha256').update(octets).digest('hex') !== archive.sha256) return ecart('archive_alteree');
  const texteArchive = octets.toString('utf8');
  const hay = haystack(texteArchive);
  const texteSourceBrut = chaine(d.texte_source);
  const ch = objet(d.chiffrage);
  const chiffrage = ch === null ? null : chaine(ch.texte);
  if (ch !== null && chiffrage === null) return ecart('texte_source_hors_archive');
  if (texteSourceBrut === null || !quoteIn(sansMarqueurs(texteSourceBrut), hay)) return ecart('texte_source_hors_archive');
  if (chiffrage !== null && !quoteIn(sansMarqueurs(chiffrage), hay)) return ecart('texte_source_hors_archive');

  const red = objet(d.redactions);
  const niveaux = NIVEAUX.map((n) => (red === null ? null : chaine(red[n])));
  if (niveaux.some((t) => t === null || t.trim() === '')) return ecart('niveaux_incomplets');
  const [resume, detaille, enfant, aine] = niveaux as [string, string, string, string];

  const archiveNfc = texteArchive.normalize('NFC');
  if (archiveNfc.length > TEXTE_MAX && positionsNom(neutraliserBornes(archiveNfc), nomsExtraitsMesure(texteSourceBrut)).length === 0) {
    return ecart('extrait_introuvable');
  }

  const titre = chaine(d.titre) ?? '';
  const controles = [titre, resume, detaille, enfant, aine, ...(chiffrage === null ? [] : [chiffrage])];
  if (controles.some((t) => motsInterdits(t, { exempterCitations: false }).length > 0 || verbesConnotes(t, { exempterCitations: false }).length > 0)) {
    return ecart('mot_interdit');
  }
  const base = [sansMarqueurs(texteSourceBrut), ...(chiffrage === null ? [] : [sansMarqueurs(chiffrage)])].join(' ');
  const champs = [titre, resume, detaille, enfant, aine];
  if (nombreHorsSource(champs, base)) return ecart('nombre_hors_source');
  const moisBase = new Set(moisDe(base));
  if (champs.some((t) => moisDe(sansMarqueurs(t)).some((m) => !moisBase.has(m)))) return ecart('mois_hors_source');

  const bloquant = c.diagnostics.some(
    (x) => (x.file === e.file || x.file === source.file) && (x.severity === 'error' || !AVERTISSEMENTS_TOLERES.includes(x.code)),
  );
  if (bloquant) return ecart('diagnostic');

  return {
    ok: true,
    mesure: {
      id,
      candidat,
      theme,
      empreinte: empreinteMesure(d),
      personne: `${String(fiche.data.prenom ?? '')} ${String(fiche.data.nom ?? '')}`.trim(),
      nomFamille: String(fiche.data.nom ?? ''),
      titre,
      texteSource: texteSourceBrut,
      redactions: { resume, detaille, enfant, aine },
      chiffrage,
      archive: archiveNfc,
    },
  };
}

/**
 * Contrôles déterministes, dans l'ordre, avant tout appel d'agent : la première raison qui échoue écarte la mesure.
 * Un seul loadAll en production ; journal et notes lus une fois. Ne lève jamais.
 */
export function examinerMesures(racine: string, ids: readonly string[], schemasDir: string = path.join(racine, 'schemas')): ExamenMesures {
  const out: ExamenMesures = { mesures: [], ecartees: [], empreintes: [] };
  if (ids.length === 0) return out;
  let c: Contexte;
  try {
    const res = loadAll(racine, { schemasDir, mode: 'production' });
    c = {
      racine,
      entrees: new Map(res.entries.map((e) => [`${e.collection}:${e.id}`, e])),
      diagnostics: res.diagnostics,
      journal: new Set(lireJournal(racine).map((l) => l.cible)),
      notes: notesOuvertes(lireNotes(racine)),
    };
  } catch {
    for (const id of ids) out.ecartees.push({ mesure: id, raison: 'illisible' });
    return out;
  }
  for (const id of ids) {
    let r: Issue;
    try {
      r = examinerUne(c, id);
    } catch {
      r = { ok: false, raison: 'illisible' };
    }
    const e = c.entrees.get(`mesures:${id}`);
    if (e !== undefined) {
      try {
        out.empreintes.push({ mesure: id, empreinte: empreinteMesure(e.data) });
      } catch {
        // empreinte incalculable : la mesure sort des compteurs
      }
    }
    if (r.ok) out.mesures.push(r.mesure);
    else out.ecartees.push({ mesure: id, raison: r.raison });
  }
  return out;
}

// ---- Compteurs, purs ----

export interface RevueMesure {
  mesure: string;
  empreinte: string;
  tentatives: number;
}

type Cle = { mesure: string; empreinte: string };

const cleEgale = (a: Cle, b: Cle): boolean => a.mesure === b.mesure && a.empreinte === b.empreinte;

/** Lecture tolérante : toute entrée hors forme est écartée ; tentatives > 3 lu 3 ; REVUES_MAX au plus. */
export function lireRevues(v: unknown): RevueMesure[] {
  if (!Array.isArray(v)) return [];
  const out: RevueMesure[] = [];
  for (const x of v) {
    if (out.length >= REVUES_MAX) break;
    const o = objet(x);
    if (o === null) continue;
    if (Object.keys(o).sort().join(',') !== 'empreinte,mesure,tentatives') continue;
    if (typeof o.mesure !== 'string' || !ID_MESURE.test(o.mesure)) continue;
    if (typeof o.empreinte !== 'string' || !/^[0-9a-f]{64}$/.test(o.empreinte)) continue;
    const t = o.tentatives;
    if (typeof t !== 'number' || !Number.isInteger(t) || t < 1) continue;
    const e: RevueMesure = { mesure: o.mesure, empreinte: o.empreinte, tentatives: Math.min(t, REVUE_TENTATIVES_MAX) };
    if (out.some((y) => cleEgale(y, e))) continue;
    out.push(e);
  }
  return out;
}

export const tentativesRevue = (liste: readonly RevueMesure[], cle: Cle): number => liste.find((e) => cleEgale(e, cle))?.tentatives ?? 0;

function poser(liste: readonly RevueMesure[], cle: Cle, tentatives: number): RevueMesure[] {
  const e: RevueMesure = { mesure: cle.mesure, empreinte: cle.empreinte, tentatives };
  return liste.some((x) => cleEgale(x, cle)) ? liste.map((x) => (cleEgale(x, cle) ? e : { ...x })) : [...liste.map((x) => ({ ...x })), e];
}

/** Un refus des agents de plus (3 au plus). */
export function noterRefusRevue(liste: readonly RevueMesure[], cle: Cle): { liste: RevueMesure[]; tentatives: number } {
  const tentatives = Math.min(tentativesRevue(liste, cle) + 1, REVUE_TENTATIVES_MAX);
  return { liste: poser(liste, cle, tentatives), tentatives };
}

/** Mesure confirmée mais non écrite, ou passage arrêté de façon définitive : plus d'agent avant `--reprendre`. */
export const epuiserRevue = (liste: readonly RevueMesure[], cle: Cle): RevueMesure[] => poser(liste, cle, REVUE_TENTATIVES_MAX);

/** Après un examen complet : seuls restent les couples (mesure, empreinte) encore recensés. */
export const elaguerRevues = (liste: readonly RevueMesure[], empreintes: readonly Cle[]): RevueMesure[] =>
  liste.filter((e) => empreintes.some((b) => cleEgale(e, b))).map((e) => ({ ...e }));

/** Mesures à tenter ce passage : non épuisées, triées par thème puis id, REVUE_MESURES_MAX_PAR_PASSAGE au plus. */
export const aTenterRevue = <T extends { id: string; theme: string; empreinte: string }>(mesures: readonly T[], liste: readonly RevueMesure[]): T[] =>
  mesures
    .filter((m) => tentativesRevue(liste, { mesure: m.id, empreinte: m.empreinte }) < REVUE_TENTATIVES_MAX)
    .sort(parTheme)
    .slice(0, REVUE_MESURES_MAX_PAR_PASSAGE);

/** DEC-4 : appelée avant chaque mesure ; la première limite atteinte arrête le lot. */
export const continuerLot = (o: { revues: number; depense: number }): boolean =>
  o.revues < REVUE_MESURES_MAX_PAR_PASSAGE && o.depense < BUDGET_REVUE_MESURES_USD;
