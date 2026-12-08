// Reprise des brouillons de l'automate (quick 261208-gbf). Demande d'Erwan du 2026-12-08 : un statut que l'automate a
// laissé en brouillon (refus des deux agents) restait brouillon pour toujours, et `--reprendre` répondait « rien à
// faire ». L'automate retente désormais ces statuts, par les deux mêmes agents, sans jamais toucher un brouillon décidé
// par un humain. Ce module ne fait que lire (git, fiches, table) : il n'importe pas auto.ts (pas de cycle).
//
// M-1, marqueur « brouillon de l'automate » : git blame, fail-closed. Statut retenu en preview (statutRetenu, celui que
// `marquer statut` relit) en brouillon, daté au jour, code connu, fiche une seule fois dans correspondances.yaml. La
// ligne `    statut_relecture: brouillon` de son bloc doit venir d'un commit B d'identité IDENTITE_AUTOMATE dont le sujet
// commence par SUJET_IMPORT_AUTO ; chaque autre ligne du bloc vient de B ou d'un ancêtre de B. Tout autre cas (blame
// illisible, texte et données en désaccord, ligne venue d'un commit humain postérieur) : écarté, jamais touché.
// Risque accepté (RUNBOOK) : l'identité automate@exemple.invalid est réservée à l'automate ; un commit humain qui la
// prendrait serait cru.
// M-3, compteurs : etat-auto.json, clé (fiche, code, date), TENTATIVES_MAX au total, une par passage,
// REPRISES_MAX_PAR_PASSAGE statuts par passage. Fonctions pures : elles rendent toujours une nouvelle liste.
// M-4 : `--reprendre` remet les compteurs à zéro (auto.ts).

import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { statutRetenu } from '../../../src/lib/content-core/rules/equite.ts';
import { lireYamlPlafonne } from '../../../src/lib/content-core/yaml-plafonne.ts';
import { lireCorrespondances } from '../datagouv.ts';
import { LIBELLES_CODE, type CodeStatut } from './agent-claude.ts';
import { ID_CANDIDAT } from './identite.ts';

export const IDENTITE_AUTOMATE = { nom: 'automate reveleTonProg', email: 'automate@exemple.invalid' } as const;
export const SUJET_IMPORT_AUTO = 'import(statuts): mise à jour autonome';
export const SUJET_REPRISE = "relecture(statuts): reprise des brouillons de l'automate par les agents";
export const TENTATIVES_MAX = 3;
export const REPRISES_MAX_PAR_PASSAGE = 3;
export const REPRISES_MAX = 50;

const DOSSIER_CANDIDATS = 'src/content/candidats';
const FICHIER_CORRESPONDANCES = 'data/import/correspondances.yaml';
const LIGNE_BROUILLON = '    statut_relecture: brouillon';
const JOUR = /^\d{4}-\d{2}-\d{2}$/;

export interface BrouillonAuto {
  fiche: string;
  idAmont: string;
  code: CodeStatut;
  date: string;
  url: string;
  /** Date de la source (`date_publication`, à défaut `date`), dérivée comme le rapport d'import (sourceDe) : cohérence avec le jeu (M-2). */
  dateSource: string;
  nomFamille: string;
}

export type RaisonEcart = 'date_au_mois' | 'code_inconnu' | 'hors_table' | 'blocs_illisibles' | 'blame_illisible' | 'pas_automate' | 'modifie_apres';

export interface Recensement {
  brouillons: BrouillonAuto[];
  ecartes: { fiche: string; raison: RaisonEcart }[];
}

export interface RepriseBrouillon {
  fiche: string;
  code: CodeStatut;
  date: string;
  tentatives: number;
}

export type GitLecture = (args: string[]) => { status: number | null; stdout: string };

export const estCodeStatut = (v: unknown): v is CodeStatut => typeof v === 'string' && Object.hasOwn(LIBELLES_CODE, v);

/**
 * Bornes (1-indexées, incluses) des items de la liste `statuts:` de premier niveau, au texte : un item commence par une
 * ligne `  - ` et finit avant l'item suivant ou avant la première ligne non vide d'indentation nulle ; lignes vides de
 * fin exclues. Une liste en flux ou une autre indentation donne un nombre d'items faux, donc un écart (fail-closed).
 */
export function blocsStatuts(texte: string): { debut: number; fin: number }[] {
  const lignes = texte.split('\n');
  const i0 = lignes.findIndex((l) => /^statuts:\s*$/.test(l));
  if (i0 < 0) return [];
  const blocs: { debut: number; fin: number }[] = [];
  let courant: { debut: number; fin: number } | null = null;
  for (let i = i0 + 1; i < lignes.length; i++) {
    const l = lignes[i] as string;
    if (l.trim() !== '' && !/^\s/.test(l)) break;
    if (l.startsWith('  - ')) {
      if (courant !== null) blocs.push(courant);
      courant = { debut: i + 1, fin: i + 1 };
    } else if (courant !== null && l.trim() !== '') {
      courant.fin = i + 1;
    }
  }
  if (courant !== null) blocs.push(courant);
  return blocs;
}

export interface CommitBlame {
  mail: string;
  sujet: string;
  boundary: boolean;
}

/** Lecture de `git blame --porcelain` : une entrée par ligne de contenu (sha, texte), et les commits rencontrés. */
export function lireBlame(porcelain: string): { lignes: { sha: string; texte: string }[]; commits: Map<string, CommitBlame> } {
  const lignes: { sha: string; texte: string }[] = [];
  const commits = new Map<string, CommitBlame>();
  let sha: string | null = null;
  for (const l of porcelain.split('\n')) {
    const entete = /^([0-9a-f]{40}) \d+ \d+(?: \d+)?$/.exec(l);
    if (entete !== null) {
      sha = entete[1] as string;
      if (!commits.has(sha)) commits.set(sha, { mail: '', sujet: '', boundary: false });
      continue;
    }
    if (sha === null) continue;
    if (l.startsWith('\t')) {
      lignes.push({ sha, texte: l.slice(1) });
      continue;
    }
    const c = commits.get(sha) as CommitBlame;
    if (l.startsWith('author-mail ')) c.mail = l.slice('author-mail '.length);
    else if (l.startsWith('summary ')) c.sujet = l.slice('summary '.length);
    else if (l === 'boundary') c.boundary = true;
  }
  return { lignes, commits };
}

type Verdict = { ok: true; brouillon: BrouillonAuto } | { ok: false; raison: RaisonEcart } | null;

function examinerFiche(racine: string, nomFichier: string, table: Map<string, { idAmont: string; nom: string }[]> | null, git: GitLecture): { fiche: string; verdict: Verdict } | null {
  const fiche = nomFichier.slice(0, -'.yaml'.length);
  const rel = `${DOSSIER_CANDIDATS}/${nomFichier}`;
  let texte: string;
  let doc: Record<string, unknown>;
  try {
    texte = readFileSync(path.join(racine, rel), 'utf8');
    doc = lireYamlPlafonne(texte, rel);
  } catch {
    return null;
  }
  if (doc.id !== fiche || !ID_CANDIDAT.test(fiche)) return null;
  const statuts = Array.isArray(doc.statuts) ? (doc.statuts as unknown[]) : [];
  const retenu = statutRetenu(statuts, 'preview');
  if (retenu === undefined || retenu.statut_relecture !== 'brouillon') return { fiche, verdict: null };
  const ecart = (raison: RaisonEcart): { fiche: string; verdict: Verdict } => ({ fiche, verdict: { ok: false, raison } });

  if (typeof retenu.date !== 'string' || !JOUR.test(retenu.date)) return ecart('date_au_mois');
  if (!estCodeStatut(retenu.code)) return ecart('code_inconnu');
  const entrees = table?.get(fiche) ?? [];
  if (entrees.length !== 1) return ecart('hors_table');
  const entree = entrees[0] as { idAmont: string; nom: string };

  const blocs = blocsStatuts(texte);
  const index = statuts.indexOf(retenu);
  if (blocs.length !== statuts.length || index < 0) return ecart('blocs_illisibles');
  const bloc = blocs[index] as { debut: number; fin: number };
  const lignesTexte = texte.split('\n').slice(bloc.debut - 1, bloc.fin);
  if (lignesTexte.filter((l) => l === LIGNE_BROUILLON).length !== 1) return ecart('blocs_illisibles');
  const source = retenu.source !== null && typeof retenu.source === 'object' ? (retenu.source as Record<string, unknown>) : {};
  const url = source.url;
  if (typeof url !== 'string' || !URL.canParse(url) || new URL(url).protocol !== 'https:') return ecart('blocs_illisibles');

  const r = git(['blame', '--root', '--porcelain', '-L', `${bloc.debut},${bloc.fin}`, 'HEAD', '--', rel]);
  if (r.status !== 0) return ecart('blame_illisible');
  const blame = lireBlame(r.stdout);
  // La copie de travail doit être celle de HEAD sur tout le bloc : sinon les numéros de ligne ne disent rien.
  if (blame.lignes.length !== lignesTexte.length || blame.lignes.some((l, i) => l.texte !== lignesTexte[i])) return ecart('blame_illisible');
  const b = blame.lignes.find((l) => l.texte === LIGNE_BROUILLON)?.sha as string;
  const cb = blame.commits.get(b);
  if (cb === undefined) return ecart('blame_illisible');
  if (cb.boundary || cb.mail !== `<${IDENTITE_AUTOMATE.email}>` || !cb.sujet.startsWith(SUJET_IMPORT_AUTO)) return ecart('pas_automate');
  const vus = new Map<string, boolean>();
  for (const { sha } of blame.lignes) {
    if (sha === b) continue;
    if (!vus.has(sha)) vus.set(sha, git(['merge-base', '--is-ancestor', sha, b]).status === 0);
    if (vus.get(sha) !== true) return ecart('modifie_apres');
  }
  const dateSource = String(source.date_publication ?? retenu.date);
  return { fiche, verdict: { ok: true, brouillon: { fiche, idAmont: entree.idAmont, code: retenu.code, date: retenu.date, url, dateSource, nomFamille: entree.nom } } };
}

/** Recensement des brouillons de l'automate (M-1). Ne lève jamais : toute erreur de lecture écarte la fiche. */
export function recenserBrouillonsAuto(racine: string, git: GitLecture): Recensement {
  const out: Recensement = { brouillons: [], ecartes: [] };
  let table: Map<string, { idAmont: string; nom: string }[]> | null = null;
  try {
    const t = lireCorrespondances(lireYamlPlafonne(readFileSync(path.join(racine, FICHIER_CORRESPONDANCES), 'utf8'), FICHIER_CORRESPONDANCES));
    table = new Map();
    for (const [idAmont, e] of Object.entries(t)) table.set(e.id, [...(table.get(e.id) ?? []), { idAmont, nom: e.nom }]);
  } catch {
    table = null;
  }
  let fichiers: string[];
  try {
    fichiers = readdirSync(path.join(racine, DOSSIER_CANDIDATS)).filter((f) => f.endsWith('.yaml')).sort();
  } catch {
    return out;
  }
  for (const f of fichiers) {
    let r: { fiche: string; verdict: Verdict } | null;
    try {
      r = examinerFiche(racine, f, table, git);
    } catch {
      r = { fiche: f.slice(0, -'.yaml'.length), verdict: { ok: false, raison: 'blame_illisible' } };
    }
    if (r === null || r.verdict === null) continue;
    if (r.verdict.ok) out.brouillons.push(r.verdict.brouillon);
    else out.ecartes.push({ fiche: r.fiche, raison: r.verdict.raison });
  }
  return out;
}

// ---- Compteurs (M-3), purs ----

type Cle = { fiche: string; code: string; date: string };

export const cleEgale = (a: Cle, b: Cle): boolean => a.fiche === b.fiche && a.code === b.code && a.date === b.date;

/** Lecture tolérante (comme mainRefusee) : toute entrée hors forme est écartée ; tentatives > 3 lu 3 ; 50 au plus. */
export function lireReprises(v: unknown): RepriseBrouillon[] {
  if (!Array.isArray(v)) return [];
  const out: RepriseBrouillon[] = [];
  for (const x of v) {
    if (out.length >= REPRISES_MAX) break;
    if (typeof x !== 'object' || x === null || Array.isArray(x)) continue;
    const o = x as Record<string, unknown>;
    const cles = Object.keys(o).sort();
    if (cles.join(',') !== 'code,date,fiche,tentatives') continue;
    if (typeof o.fiche !== 'string' || !ID_CANDIDAT.test(o.fiche)) continue;
    if (!estCodeStatut(o.code)) continue;
    if (typeof o.date !== 'string' || !JOUR.test(o.date)) continue;
    const t = o.tentatives;
    if (typeof t !== 'number' || !Number.isInteger(t) || t < 1) continue;
    const e: RepriseBrouillon = { fiche: o.fiche, code: o.code, date: o.date, tentatives: Math.min(t, TENTATIVES_MAX) };
    if (out.some((y) => cleEgale(y, e))) continue;
    out.push(e);
  }
  return out;
}

export const tentativesDe = (liste: readonly RepriseBrouillon[], b: Cle): number => liste.find((e) => cleEgale(e, b))?.tentatives ?? 0;

function poser(liste: readonly RepriseBrouillon[], b: Cle & { code: CodeStatut }, tentatives: number): RepriseBrouillon[] {
  const e: RepriseBrouillon = { fiche: b.fiche, code: b.code, date: b.date, tentatives };
  return liste.some((x) => cleEgale(x, b)) ? liste.map((x) => (cleEgale(x, b) ? e : { ...x })) : [...liste.map((x) => ({ ...x })), e];
}

/** Un refus des agents de plus (3 au plus). */
export function noterRefus(liste: readonly RepriseBrouillon[], b: Cle & { code: CodeStatut }): { liste: RepriseBrouillon[]; tentatives: number } {
  const tentatives = Math.min(tentativesDe(liste, b) + 1, TENTATIVES_MAX);
  return { liste: poser(liste, b, tentatives), tentatives };
}

/** Statut confirmé puis passage arrêté de façon définitive : plus de relance avant `--reprendre`. */
export const epuiser = (liste: readonly RepriseBrouillon[], b: Cle & { code: CodeStatut }): RepriseBrouillon[] => poser(liste, b, TENTATIVES_MAX);

/** Après un recensement complet : seules restent les clés encore recensées. */
export const elaguer = (liste: readonly RepriseBrouillon[], brouillons: readonly Cle[]): RepriseBrouillon[] =>
  liste.filter((e) => brouillons.some((b) => cleEgale(e, b))).map((e) => ({ ...e }));

/** Statuts à tenter ce passage : non épuisés, triés par identifiant de fiche, REPRISES_MAX_PAR_PASSAGE au plus. */
export const aTenter = (brouillons: readonly BrouillonAuto[], liste: readonly RepriseBrouillon[]): BrouillonAuto[] =>
  brouillons
    .filter((b) => tentativesDe(liste, b) < TENTATIVES_MAX)
    .sort((a, b) => (a.fiche < b.fiche ? -1 : a.fiche > b.fiche ? 1 : 0))
    .slice(0, REPRISES_MAX_PAR_PASSAGE);
