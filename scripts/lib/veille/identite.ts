// Règles fixes D-02 (phase 10.3) : pour une nouvelle personne du jeu public, la ligne de data/import/correspondances.yaml
// (identifiant de fiche, prénom, nom, nom de tri) est dérivée sans texte libre ni agent. Nom malformé ou identifiant
// déjà pris : refus `identite_ambigue`, jamais une ligne devinée. Découpage prénom et nom ambigu (décision d'Erwan du
// 2026-12-01, quick 261201-f0h) : règle de repli fixe, nom affiché identique au nom public amont, `repli: true` pour
// que l'alerte le dise. Module pur (seul idsPris lit le disque).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { lireYamlPlafonne } from '../../../src/lib/content-core/yaml-plafonne.ts';
import { lireCorrespondances } from '../datagouv.ts';
import { typeSourceStatut } from './type-source.ts';
import type { ReglesTypeSource } from './type-source.ts';
import type { LigneAmont, TYPES_SOURCE } from './decider.ts';

export const ID_CANDIDAT = /^[a-z][a-z0-9]*(-[a-z0-9]+)+$/;
/** Particules en minuscules : gardées dans `nom`, retirées de `nom_tri`. « Le » (majuscule) est un mot du nom. */
export const PARTICULES = ['de', 'du', 'des', "d'", 'von', 'van', 'der', 'den', 'ben', 'el', 'al'] as const;
const ID_MAX = 80;
// Tirets long et moyen écrits par échappements : la règle projet les interdit dans le dépôt.
const TIRET_LONG_OU_MOYEN = /[\u2013\u2014]/;
const ALPHABET = /^[\p{L}\p{M}' ’-]+$/u;

export interface Identite {
  id: string;
  prenom: string;
  nom: string;
  nom_tri: string;
  /** Découpage prénom et nom par la règle de repli (aucun découpage admis, ou plusieurs) : dit dans l'alerte. */
  repli?: true;
}
export type RefusIdentite = { refus: 'identite_ambigue'; raison: string };

const refus = (raison: string): RefusIdentite => ({ refus: 'identite_ambigue', raison });

export function slug(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’\s]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Retire les particules minuscules de tête (mot entier, ou préfixe « d' » collé au mot). */
function sansParticules(mots: readonly string[]): string[] {
  const out = [...mots];
  for (;;) {
    const m = out[0];
    if (m === undefined || out.length < 2 && !/^d['’]./.test(m)) break;
    if ((PARTICULES as readonly string[]).includes(m) && out.length > 1) {
      out.shift();
      continue;
    }
    const d = /^d['’](.+)$/.exec(m);
    if (d !== null) {
      out[0] = d[1] as string;
      continue;
    }
    break;
  }
  return out;
}

function estParticule(m: string): boolean {
  return (PARTICULES as readonly string[]).includes(m);
}

export function deriverIdentite(ligne: { id: string; nom: string }, pris: ReadonlySet<string>): Identite | RefusIdentite {
  const brut = ligne.nom;
  if (TIRET_LONG_OU_MOYEN.test(brut)) return refus('tiret long ou moyen dans le nom');
  if (!ALPHABET.test(brut)) return refus('caractère hors lettres, espace, trait d’union et apostrophe');
  const mots = brut.split(' ');
  if (mots.some((m) => m === '')) return refus('espaces en double, en tête ou en queue');
  if (mots.length < 2) return refus('un seul mot : prénom et nom indistinguables');
  if (mots.length > 5) return refus('plus de 5 mots');
  for (const m of mots) {
    const lettres = m.replace(/['’-]/g, '');
    if (lettres.length >= 2 && lettres === lettres.toUpperCase() && lettres !== lettres.toLowerCase()) return refus('mot entièrement en majuscules');
  }
  const ks: number[] = [];
  for (let k = 1; k < mots.length; k++) {
    const reste = mots.slice(k);
    if (slug(reste.join(' ')) === ligne.id || slug(sansParticules(reste).join(' ')) === ligne.id) ks.push(k);
  }
  let k: number;
  let repli = false;
  if (ks.length === 0) {
    // Repli : aucun découpage ne correspond à l'identifiant amont, prénom = premier mot.
    k = 1;
    repli = true;
  } else if (ks.length === 1) k = ks[0] as number;
  else {
    // Plusieurs découpages : sans ambiguïté s'ils ne diffèrent que par des particules minuscules de tête ; sinon
    // repli sur le plus petit découpage admis. Dans les deux cas, prénom = mots avant le plus petit découpage.
    const plus = Math.max(...ks);
    const moins = Math.min(...ks);
    const entre = mots.slice(moins, plus);
    if (!entre.every(estParticule) || ks.length !== plus - moins + 1) repli = true;
    k = moins;
  }
  const prenom = mots.slice(0, k).join(' ');
  const nomMots = mots.slice(k);
  const nom = nomMots.join(' ');
  const nom_tri = sansParticules(nomMots).join(' ');
  const id = slug(`${prenom} ${nom}`);
  if (!ID_CANDIDAT.test(id) || id.length > ID_MAX) return refus('identifiant de fiche dérivé invalide');
  if (pris.has(id)) return refus('identifiant de fiche déjà pris (homonyme)');
  return repli ? { id, prenom, nom, nom_tri, repli: true } : { id, prenom, nom, nom_tri };
}

/** Identifiants déjà pris : table de correspondances, ids.lock, fiches existantes. */
export function idsPris(racine: string): Set<string> {
  const pris = new Set<string>();
  const table = path.join(racine, 'data/import/correspondances.yaml');
  if (existsSync(table)) {
    for (const c of Object.values(lireCorrespondances(lireYamlPlafonne(readFileSync(table, 'utf8'), 'correspondances.yaml')))) pris.add(c.id);
  }
  const lock = path.join(racine, 'ids.lock');
  if (existsSync(lock)) {
    for (const l of readFileSync(lock, 'utf8').split('\n')) {
      const t = l.trim();
      if (t !== '' && !t.startsWith('#')) pris.add(t);
    }
  }
  const dossier = path.join(racine, 'src/content/candidats');
  if (existsSync(dossier)) {
    for (const f of readdirSync(dossier)) if (f.endsWith('.yaml')) pris.add(f.slice(0, -'.yaml'.length));
  }
  return pris;
}

export type LigneCorrespondanceAuto = {
  idAmont: string;
  /** Identité dérivée par la règle de repli (réserve `identite_repli` dans l'alerte). */
  repli?: true;
  entree: { id: string; prenom: string; nom: string; nom_tri: string; motif?: 'non_candidat'; type_source_statut: (typeof TYPES_SOURCE)[number] };
};
export type RefusProgramme = { refus: 'programme_signale'; raison: string };

/**
 * Ligne de correspondances d'une personne NOUVELLE. Motif : `non_candidat` seulement si le statut amont est `renonce`
 * (règle D-02). Le motif d'une personne déjà connue n'est jamais produit ici : l'automate le choisit à part (décision
 * d'Erwan du 2026-12-01 : classerMotifAvecDeuxAgents dans agent-claude.ts, défaut fixe dans reserves-auto.ts).
 */
export function ligneCorrespondance(
  ligne: LigneAmont & { liens?: Record<string, string> },
  pris: ReadonlySet<string>,
  regles: ReglesTypeSource,
): LigneCorrespondanceAuto | RefusIdentite | RefusProgramme {
  if (ligne.liens?.programme !== undefined && (ligne.statut === 'declare' || ligne.statut === 'primaire')) {
    return { refus: 'programme_signale', raison: 'le jeu amont signale un programme : cas réservé' };
  }
  const id = deriverIdentite(ligne, pris);
  if ('refus' in id) return id;
  const entree: LigneCorrespondanceAuto['entree'] = { id: id.id, prenom: id.prenom, nom: id.nom, nom_tri: id.nom_tri, type_source_statut: typeSourceStatut(ligne, regles) };
  if (ligne.statut === 'renonce') entree.motif = 'non_candidat';
  return id.repli === true ? { idAmont: ligne.id, repli: true, entree } : { idAmont: ligne.id, entree };
}
