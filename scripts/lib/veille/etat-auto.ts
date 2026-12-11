// Mise à jour autonome des statuts (phase 10.3) : état persistant de l'automate, fichier séparé etat-auto.json.
// Ne lit ni n'écrit etat.json de la veille. Valeurs par défaut si le fichier est absent, illisible ou d'une autre version.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { estCodeAuto } from './codes-auto.ts';
import type { CodeAuto } from './codes-auto.ts';
import { ecrirePrive } from './etat.ts';
import { ID_CANDIDAT } from './identite.ts';
import { lireReserves, type ReserveAuto } from './reserves-auto.ts';
import { TENTATIVES_MAX, lireReprises, type RepriseBrouillon } from './reprise-brouillons.ts';
import { REVUE_TENTATIVES_MAX, lireRevues, type RevueMesure } from './revue-mesures.ts';

export interface EtatAuto {
  version: 1;
  /**
   * `poussee_en_cours` (WR-09, revue 10.3) : intention écrite AVANT la poussée, avec le sha ; le passage suivant la
   * résout (commit présent sur origin/main : reprise comme `pousse_non_deploye` ; sinon intention nettoyée).
   */
  phase: 'repos' | 'poussee_en_cours' | 'pousse_non_deploye' | 'retenu';
  sha: string | null;
  empreinteTraitee: string | null;
  empreinteEnCours: string | null;
  dernierCode: CodeAuto | null;
  dernierPassage: string | null;
  derniereAlerte: { code: CodeAuto; empreinte: string | null } | null;
  boite: string[];
  perdues: number;
  fiches: string[];
  comptes: string | null;
  rapport: string | null;
  /** Réserves du dernier passage préparé (quick 261201-f0h), relues par lireReserves. */
  reserves: ReserveAuto[];
  /**
   * Quick 261203-ch6 : sha de la tête de main dont ci:local a été rouge. Non revérifiée tant qu'elle reste la tête ;
   * effacé par `--reprendre` et par une mise en ligne réussie. Un ancien fichier sans ce champ le lit à null.
   */
  mainRefusee: string | null;
  /**
   * Quick 261208-gbf : compteurs de la reprise des brouillons de l'automate, clé (fiche, code, date). Remis à zéro par
   * `--reprendre` ; un ancien fichier sans ce champ le lit `[]` ; lecture tolérante (lireReprises).
   */
  reprisesBrouillons: RepriseBrouillon[];
  /**
   * Quick 261211-3o6 : compteurs de la revue des mesures par les agents, clé (mesure, empreinte du contenu). Remis à
   * zéro par `--reprendre` ; un ancien fichier sans ce champ le lit `[]` ; lecture tolérante (lireRevues).
   */
  revuesMesures: RevueMesure[];
  /**
   * Quick 261211-4n4 (OUV-6) : thèmes bloqués à vie déjà annoncés, avec l'empreinte de leur blocage. Une alerte
   * theme_bloque seulement si l'empreinte change ; vidé par `--reprendre` ; un ancien fichier sans ce champ le lit `[]`.
   */
  blocagesThemes: BlocageTheme[];
}

export interface BlocageTheme {
  theme: string;
  empreinte: string;
}

export const BLOCAGES_MAX = 100;

export const ETAT_AUTO_VIDE: EtatAuto = {
  version: 1,
  phase: 'repos',
  sha: null,
  empreinteTraitee: null,
  empreinteEnCours: null,
  dernierCode: null,
  dernierPassage: null,
  derniereAlerte: null,
  boite: [],
  perdues: 0,
  fiches: [],
  comptes: null,
  rapport: null,
  reserves: [],
  mainRefusee: null,
  // Tableau partagé par les copies `{ ...ETAT_AUTO_VIDE }` : jamais muté en place (les compteurs rendent une nouvelle liste).
  reprisesBrouillons: [],
  revuesMesures: [],
  blocagesThemes: [],
};

export const cheminEtatAuto = (dossier: string): string => path.join(dossier, 'etat-auto.json');

const sha40 = (v: unknown): string | null => (typeof v === 'string' && /^[0-9a-f]{40}$/.test(v) ? v : null);
const sha64 = (v: unknown): string | null => (typeof v === 'string' && /^[0-9a-f]{64}$/.test(v) ? v : null);
const texte = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length <= max ? v : null);
const entier = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0);

/** Lecture tolérante des blocages annoncés : slug, sha256, sans doublon de thème, BLOCAGES_MAX au plus. */
export function lireBlocages(v: unknown): BlocageTheme[] {
  if (!Array.isArray(v)) return [];
  const out: BlocageTheme[] = [];
  for (const x of v) {
    if (out.length >= BLOCAGES_MAX) break;
    if (typeof x !== 'object' || x === null || Array.isArray(x)) continue;
    const o = x as Record<string, unknown>;
    if (Object.keys(o).sort().join(',') !== 'empreinte,theme') continue;
    if (typeof o.theme !== 'string' || o.theme.length > 80 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(o.theme)) continue;
    const e = sha64(o.empreinte);
    if (e === null || out.some((b) => b.theme === o.theme)) continue;
    out.push({ theme: o.theme, empreinte: e });
  }
  return out;
}

export function lireEtatAuto(dossier: string): EtatAuto {
  let j: Record<string, unknown>;
  try {
    const brut: unknown = JSON.parse(readFileSync(cheminEtatAuto(dossier), 'utf8'));
    if (typeof brut !== 'object' || brut === null || Array.isArray(brut)) return { ...ETAT_AUTO_VIDE };
    j = brut as Record<string, unknown>;
  } catch {
    return { ...ETAT_AUTO_VIDE };
  }
  if (j.version !== 1) return { ...ETAT_AUTO_VIDE };
  const phase = j.phase === 'poussee_en_cours' || j.phase === 'pousse_non_deploye' || j.phase === 'retenu' ? j.phase : 'repos';
  const da = j.derniereAlerte as { code?: unknown; empreinte?: unknown } | null | undefined;
  return {
    version: 1,
    phase,
    sha: sha40(j.sha),
    empreinteTraitee: sha64(j.empreinteTraitee),
    empreinteEnCours: sha64(j.empreinteEnCours),
    dernierCode: estCodeAuto(j.dernierCode) ? j.dernierCode : null,
    dernierPassage: texte(j.dernierPassage, 40),
    derniereAlerte: da !== null && da !== undefined && typeof da === 'object' && estCodeAuto(da.code) ? { code: da.code, empreinte: sha64(da.empreinte) } : null,
    boite: Array.isArray(j.boite) ? j.boite.filter((t): t is string => typeof t === 'string' && t.length <= 2000) : [],
    perdues: entier(j.perdues),
    fiches: Array.isArray(j.fiches) ? j.fiches.filter((f): f is string => typeof f === 'string' && ID_CANDIDAT.test(f)) : [],
    comptes: texte(j.comptes, 200),
    rapport: texte(j.rapport, 500),
    reserves: lireReserves(j.reserves),
    mainRefusee: sha40(j.mainRefusee),
    reprisesBrouillons: lireReprises(j.reprisesBrouillons),
    revuesMesures: lireRevues(j.revuesMesures),
    blocagesThemes: lireBlocages(j.blocagesThemes),
  };
}

/** À n'appeler que sous le verrou de l'automate (WR-09) : un passage bloqué par le verrou n'écrit jamais cet état. */
export function ecrireEtatAuto(dossier: string, etat: EtatAuto): void {
  ecrirePrive(cheminEtatAuto(dossier), `${JSON.stringify(etat, null, 2)}\n`);
}

/**
 * Compteur des passages reportés faute de verrou (WR-09) : fichier séparé, seul écrit par un passage qui ne tient pas
 * le verrou, pour ne jamais réécrire etat-auto.json (et écraser un `pousse_non_deploye` écrit par le détenteur).
 * Remis à zéro par le passage qui tient le verrou.
 */
export const cheminReportsVerrou = (dossier: string): string => path.join(dossier, 'reports-verrou-auto.json');

export function lireReportsVerrou(dossier: string): number {
  try {
    const j: unknown = JSON.parse(readFileSync(cheminReportsVerrou(dossier), 'utf8'));
    return typeof j === 'object' && j !== null ? entier((j as Record<string, unknown>).reports) : 0;
  } catch {
    return 0;
  }
}

export function ecrireReportsVerrou(dossier: string, reports: number): void {
  ecrirePrive(cheminReportsVerrou(dossier), `${JSON.stringify({ reports })}\n`);
}

/** Lignes d'affichage : aucune valeur de secret, aucun chemin de configuration. */
export function lignesEtatAuto(e: EtatAuto): string[] {
  return [
    `Phase de l'automate : ${e.phase}`,
    `Dernier code : ${e.dernierCode ?? 'aucun'}`,
    `Dernier passage : ${e.dernierPassage ?? 'jamais'}`,
    `Commit en attente : ${e.sha === null ? 'aucun' : e.sha.slice(0, 12)}`,
    `Alertes en boîte d'envoi : ${e.boite.length}`,
    `Tête de main refusée par ci:local : ${e.mainRefusee === null ? 'aucune' : e.mainRefusee.slice(0, 12)}`,
    `Brouillons de l'automate en reprise : ${e.reprisesBrouillons.length}, dont ${e.reprisesBrouillons.filter((r) => r.tentatives >= TENTATIVES_MAX).length} épuisé(s)`,
    `Mesures en revue par les agents : ${e.revuesMesures.length}, dont ${e.revuesMesures.filter((r) => r.tentatives >= REVUE_TENTATIVES_MAX).length} épuisée(s)`,
    `Thèmes bloqués annoncés : ${e.blocagesThemes.length}`,
  ];
}
