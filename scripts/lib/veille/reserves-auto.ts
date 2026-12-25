// Réserves de l'automate (quick 261201-f0h) : choix faits sans Erwan, jamais bloquants, toujours dits dans l'alerte.
//
// Décision d'Erwan du 2026-12-01, ses mots : « Ça ne me va pas. Les décisions de désistement ou d'entrée en campagne
// devraient provoquer une mise à jour automatique de la base de données du site. »
//
// Chaque réserve est une valeur fermée (genre, identifiant de fiche, motif ou raison de la liste) : aucune ne porte un
// nom ni un texte produit par un agent. Le motif d'un désistement est celui des deux agents s'ils s'accordent et qu'il
// est cohérent avec l'historique relu, sinon un défaut fixe (motifParDefaut). Module pur.
// Réserve de sortie des thèmes (quick 261201-wmq, ADR-066) : fiche et nombre de mesures publiées, calculés par le code.
import { MOTIFS_RENONCEMENT } from '../rapport-import.ts';
import { statutRetenu } from '../../../src/lib/content-core/rules/equite.ts';
import { ID_CANDIDAT } from './identite.ts';
import { ID_MESURE } from './revue-mesures.ts';
import { estRaisonBlocage } from './ouverture-themes.ts';

export type MotifRenoncement = (typeof MOTIFS_RENONCEMENT)[number];

export type ReserveAuto =
  | { genre: 'motif'; fiche: string; motif: MotifRenoncement; origine: 'agents' | 'defaut' }
  | { genre: 'statut_non_relu'; fiche: string; raison: 'doute_agent' | 'date_au_mois' | 'reprise_epuisee' }
  | { genre: 'identite_repli'; fiche: string }
  | { genre: 'mesures_retirees'; fiche: string; nombre: number }
  /** Quick 261211-3o6 : mesure laissée en brouillon par la revue des agents ; `mesure` commence par `<fiche>/`. */
  | { genre: 'mesure_non_relue'; fiche: string; mesure: string; raison: 'revue_epuisee' | 'ecriture_refusee' }
  /** Quick 261211-4n4 (OUV-8) : thème ouvert par l'automate, nombre de mesures publiées. Sans fiche. */
  | { genre: 'theme_ouvert'; theme: string; nombre: number }
  /** Quick 261211-4n4 (OUV-6) : thème qui reste fermé, une réserve par cible bloquante et sa raison fermée. Sans fiche. */
  | { genre: 'theme_bloque'; theme: string; cible: string; raison: string };

export const RESERVES_MAX = 50;

/** Plafond du nombre de mesures dit par la réserve de sortie des thèmes (entier de 1 à 999). */
export const NOMBRE_MESURES_MAX = 999;

/** Raisons fermées d'un statut laissé non relu (constantes : l'orchestrateur ne porte aucun ancien code d'arrêt). */
// `reprise_epuisee` (quick 261208-gbf) : brouillon de l'automate non confirmé par les deux agents après trois tentatives.
export const RAISON_NON_RELU = { doute: 'doute_agent', dateAuMois: 'date_au_mois', repriseEpuisee: 'reprise_epuisee' } as const;

/**
 * Raisons fermées d'une mesure laissée en brouillon par la revue des agents (quick 261211-3o6) : `revue_epuisee`, non
 * confirmée par les deux agents après trois tentatives ; `ecriture_refusee`, confirmée mais refusée par marquer.
 */
export const RAISON_MESURE = { revueEpuisee: 'revue_epuisee', ecritureRefusee: 'ecriture_refusee' } as const;

export const estMotifRenoncement = (v: unknown): v is MotifRenoncement => typeof v === 'string' && (MOTIFS_RENONCEMENT as readonly string[]).includes(v);

/**
 * Motif par défaut : `retrait` si le dernier statut relu (production) est `declare` ou `primaire` (le site a affiché la
 * personne comme candidate), `non_candidat` sinon (aucun statut relu, ou dernier statut relu hors campagne).
 */
export function motifParDefaut(avant: unknown): MotifRenoncement {
  const code = statutRetenu(avant, 'production')?.code;
  return code === 'declare' || code === 'primaire' ? 'retrait' : 'non_candidat';
}

/** Faux seulement pour `non_candidat` d'une personne affichée comme candidate : « non-candidature » serait faux. */
export function motifCoherent(motif: MotifRenoncement, avant: unknown): boolean {
  return !(motif === 'non_candidat' && motifParDefaut(avant) === 'retrait');
}

export function choisirMotif(res: { ok: true; motif: MotifRenoncement } | { ok: false }, avant: unknown): { motif: MotifRenoncement; origine: 'agents' | 'defaut' } {
  if (res.ok && motifCoherent(res.motif, avant)) return { motif: res.motif, origine: 'agents' };
  return { motif: motifParDefaut(avant), origine: 'defaut' };
}

/** Texte fermé d'une réserve (lignes `réserve : ` des alertes et du rapport local). */
export function ligneReserve(r: ReserveAuto): string {
  switch (r.genre) {
    case 'motif':
      return `motif ${r.fiche} ${r.motif} (${r.origine === 'agents' ? 'agents' : 'défaut'})`;
    case 'statut_non_relu':
      return `statut non relu ${r.fiche} (${r.raison})`;
    case 'identite_repli':
      return `identité par repli ${r.fiche}`;
    case 'mesures_retirees':
      return `mesures retirées des thèmes ${r.fiche} : ${r.nombre}`;
    case 'mesure_non_relue':
      return `mesure non relue ${r.mesure} (${r.raison})`;
    case 'theme_ouvert':
      return `thème ouvert ${r.theme} : ${r.nombre} mesure(s)`;
    case 'theme_bloque':
      return `thème bloqué ${r.theme} : ${r.cible} (${r.raison})`;
  }
}

const clesExactes = (o: Record<string, unknown>, cles: readonly string[]): boolean => {
  const k = Object.keys(o).sort();
  const a = [...cles].sort();
  return k.length === a.length && k.every((c, i) => c === a[i]);
};

const SLUG_THEME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const slugTheme = (v: unknown): v is string => typeof v === 'string' && v.length <= 80 && SLUG_THEME.test(v);
const SEG_MESURE = ID_MESURE.source.replace(/^\^/, '').replace(/\$$/, '');
const SEG_FICHE = ID_CANDIDAT.source.replace(/^\^/, '').replace(/\$$/, '');
const RE_CIBLE_BLOCAGE = new RegExp(`^(?:mesure:(?:${SEG_MESURE})|statut:(?:${SEG_FICHE})|case:(?<tc>[a-z0-9]+(?:-[a-z0-9]+)*)/(?:${SEG_FICHE})|theme:(?<tt>[a-z0-9]+(?:-[a-z0-9]+)*))$`);

/** Quick 261211-4n4 : cible bloquante d'un thème ; pour case et theme, le thème de la cible est celui de la réserve. */
function cibleBlocageValide(cible: unknown, theme: string): cible is string {
  if (typeof cible !== 'string' || cible.length > 200) return false;
  const m = RE_CIBLE_BLOCAGE.exec(cible);
  if (m === null) return false;
  const t = m.groups?.tc ?? m.groups?.tt;
  return t === undefined || t === theme;
}

function lireReserve(v: unknown): ReserveAuto | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  // Quick 261211-4n4 : réserves de thème, sans fiche, lues avant le contrôle de `fiche`.
  if (o.genre === 'theme_ouvert') {
    if (!clesExactes(o, ['genre', 'theme', 'nombre']) || !slugTheme(o.theme)) return null;
    const n = o.nombre;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > NOMBRE_MESURES_MAX) return null;
    return { genre: 'theme_ouvert', theme: o.theme, nombre: n };
  }
  if (o.genre === 'theme_bloque') {
    if (!clesExactes(o, ['genre', 'theme', 'cible', 'raison']) || !slugTheme(o.theme)) return null;
    if (!cibleBlocageValide(o.cible, o.theme) || !estRaisonBlocage(o.raison)) return null;
    return { genre: 'theme_bloque', theme: o.theme, cible: o.cible, raison: o.raison };
  }
  if (typeof o.fiche !== 'string' || !ID_CANDIDAT.test(o.fiche)) return null;
  const fiche = o.fiche;
  if (o.genre === 'motif') {
    if (!clesExactes(o, ['genre', 'fiche', 'motif', 'origine'])) return null;
    if (!estMotifRenoncement(o.motif) || (o.origine !== 'agents' && o.origine !== 'defaut')) return null;
    return { genre: 'motif', fiche, motif: o.motif, origine: o.origine };
  }
  if (o.genre === 'statut_non_relu') {
    if (!clesExactes(o, ['genre', 'fiche', 'raison'])) return null;
    if (o.raison !== 'doute_agent' && o.raison !== 'date_au_mois' && o.raison !== 'reprise_epuisee') return null;
    return { genre: 'statut_non_relu', fiche, raison: o.raison };
  }
  if (o.genre === 'identite_repli') {
    if (!clesExactes(o, ['genre', 'fiche'])) return null;
    return { genre: 'identite_repli', fiche };
  }
  if (o.genre === 'mesures_retirees') {
    if (!clesExactes(o, ['genre', 'fiche', 'nombre'])) return null;
    const n = o.nombre;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > NOMBRE_MESURES_MAX) return null;
    return { genre: 'mesures_retirees', fiche, nombre: n };
  }
  if (o.genre === 'mesure_non_relue') {
    if (!clesExactes(o, ['genre', 'fiche', 'mesure', 'raison'])) return null;
    if (typeof o.mesure !== 'string' || !ID_MESURE.test(o.mesure) || !o.mesure.startsWith(`${fiche}/`)) return null;
    if (o.raison !== 'revue_epuisee' && o.raison !== 'ecriture_refusee') return null;
    return { genre: 'mesure_non_relue', fiche, mesure: o.mesure, raison: o.raison };
  }
  return null;
}

/** Relecture stricte (état persistant, alertes) : toute entrée hors forme est écartée ; 50 au plus. */
export function lireReserves(v: unknown): ReserveAuto[] {
  if (!Array.isArray(v)) return [];
  const out: ReserveAuto[] = [];
  for (const x of v) {
    const r = lireReserve(x);
    if (r !== null) out.push(r);
    if (out.length >= RESERVES_MAX) break;
  }
  return out;
}
