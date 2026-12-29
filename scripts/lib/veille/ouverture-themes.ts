// Ouverture automatique des thèmes (quick 261211-4n4, PR B). Demande d'Erwan du 2026-12-11 (« I want automatic
// review », choix « Review, then open themes ») ; 2026-12-12 : mode strict d'abord. L'automate ouvre lui-même au
// public un thème dont tout le périmètre est relu, sans geste humain. Fail-closed : une mesure correcte peut rester
// cachée, jamais l'inverse ; dans le doute, rien n'est ouvert.
// Ce module ne fait que lire et appeler `publier` (bibliothèque) : il n'importe ni auto.ts ni etat-auto.ts.
//
// OUV-2 : l'évaluation passe par analyserPublier (mêmes contrôles que la commande humaine, liste supposée) ;
//   l'écriture par publier() après l'ajout textuel de la ligne à themes_ouverts (même lot, même validation de
//   production d'après écriture, même journal).
// OUV-3 : cases `mesures` par règle fixe dérivée de REGLE-08 (non_precise ou programme_non_publie et au moins une
//   mesure relue ou publiée non écartée de la personne sur le thème).
// OUV-5 : jamais de réouverture ; toute ligne theme:<id> au journal de relecture exclut le thème.
// OUV-6 : bloqueurs par cible, raison fermée, caractère définitif ; empreinte des blocages définitifs.
// OUV-7 : écartement présent mais désactivé par défaut (config/automate.yml, ecartement_autorise: false).

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { loadPublicationConfig } from '../../../src/lib/publication-config.ts';
import { analyserPublier, publier } from '../relecture/commandes/publier.ts';
import type { AnalysePublier, RefusPublier } from '../relecture/commandes/publier.ts';
import { chargerCorpus, entreesDe, etatRelecture } from '../relecture/etat.ts';
import type { Contexte, Corpus, EtatTheme } from '../relecture/etat.ts';
import { lireJournal } from '../relecture/registre.ts';
import { RELECTEUR_MESURES } from './ecriture-auto.ts';
import { TENTATIVES_MAX } from './reprise-brouillons.ts';
import type { RepriseBrouillon } from './reprise-brouillons.ts';
import { AVERTISSEMENTS_TOLERES, REVUE_TENTATIVES_MAX, examinerMesures, tentativesRevue } from './revue-mesures.ts';
import type { RaisonEcartMesure, RevueMesure } from './revue-mesures.ts';

export const SUJET_OUVERTURE = (id: string): string => `publication(theme): ${id}`;

export function corpsCommitOuverture(id: string, n: number, cases: number, ecartees: number): string {
  return `ouverture automatique du thème ${id} : ${n} mesure(s) publiée(s), ${cases} case(s) passée(s) à mesures${ecartees > 0 ? `, ${ecartees} mesure(s) écartée(s)` : ''}`;
}

/** Raisons de mesure issues de la revue des mesures (revue-mesures.ts), en liste fermée. */
const RAISONS_MESURE: readonly RaisonEcartMesure[] = [
  'note_ouverte',
  'deja_au_journal',
  'hors_perimetre',
  'theme_absent',
  'source_absente',
  'source_non_primaire',
  'source_non_datee',
  'source_autre_personne',
  'archive_absente',
  'archive_alteree',
  'texte_source_hors_archive',
  'extrait_introuvable',
  'niveaux_incomplets',
  'diagnostic',
  'nombre_hors_source',
  'mois_hors_source',
  'mot_interdit',
  'illisible',
];

/** OUV-6 : raisons fermées de blocage (plus tout code de diagnostic du validateur, voir RE_CODE_DIAGNOSTIC). */
export const RAISONS_BLOCAGE: readonly string[] = [
  ...RAISONS_MESURE,
  'en_revue',
  'revue_epuisee',
  'mesure_a_revoir',
  'statut_absent',
  'statut_non_relu',
  'statut_en_reprise',
  'statut_reprise_epuisee',
  'statut_a_revoir',
  'case_absente',
  'case_non_relue',
  'case_a_revoir',
  'case_a_decider',
  'validation_apres_ecriture',
];

/** Codes de diagnostic du validateur (vocabulaire fixe du dépôt). */
export const RE_CODE_DIAGNOSTIC = /^[A-Z][A-Z0-9_]{2,40}$/;

export const estRaisonBlocage = (v: unknown): v is string => typeof v === 'string' && (RAISONS_BLOCAGE.includes(v) || RE_CODE_DIAGNOSTIC.test(v));

/** Raisons non définitives : jamais en alerte, rapport seulement. */
const NON_DEFINITIVES = new Set(['en_revue', 'statut_en_reprise']);

/** OUV-7 : seuils de l'écartement (désactivé par défaut). */
export const SEUILS_ECARTEMENT = { partThemeMax: 0.2, partPersonneMax: 0.5 } as const;

/** Raisons de mesure qui ne sont jamais écartables : elles demandent une décision humaine. */
const NON_ECARTABLES = new Set(['note_ouverte', 'deja_au_journal', 'hors_perimetre', 'theme_absent', 'illisible', 'mesure_a_revoir']);

export interface Bloqueur {
  cible: string;
  raison: string;
  definitif: boolean;
}

export interface EvaluationTheme {
  theme: string;
  pret: boolean;
  /** Prêt : mesures à publier ; sinon mesures du périmètre sur le thème. */
  mesures: number;
  caseMesures: string[];
  /** Prêt : ids des mesures qui passeront de relu à publie (garde de périmètre) ; sinon []. */
  aPublier: string[];
  ecartees: string[];
  bloqueurs: Bloqueur[];
  bloqueVie: boolean;
  empreinte: string | null;
}

export interface OptionsEvaluation {
  filtre: (id: string) => boolean;
  revuesMesures: readonly RevueMesure[];
  reprisesBrouillons: readonly RepriseBrouillon[];
  ecartementAutorise: boolean;
  date: string;
  maintenant: Date;
  schemasDir?: string;
}

const ctxMuet = (racine: string, schemasDir: string, maintenant: Date): Contexte => ({ racine, schemasDir, sortie: () => {}, erreur: () => {}, maintenant: () => maintenant });

/** Empreinte des blocages définitifs : sha256 du JSON trié des couples (cible, raison). */
export function empreinteBlocage(bloqueurs: readonly Bloqueur[]): string {
  const couples = bloqueurs
    .filter((b) => b.definitif)
    .map((b) => [b.cible, b.raison])
    .sort((a, b) => (a[0]! + '\u0000' + a[1]! < b[0]! + '\u0000' + b[1]! ? -1 : 1));
  return createHash('sha256').update(JSON.stringify(couples), 'utf8').digest('hex');
}

/** OUV-3 : personnes dont la case passe à `mesures`. */
function casesAMesures(etat: EtatTheme, ecartees: ReadonlySet<string>): string[] {
  return etat.candidats
    .filter((c) => c.case !== undefined && (c.case.etat_case === 'non_precise' || c.case.etat_case === 'programme_non_publie'))
    .filter((c) => c.mesures.some((m) => !ecartees.has(m.id) && (m.etat === 'relu' || m.etat === 'publie')))
    .map((c) => c.id);
}

interface Donnees {
  corpus: Corpus;
  racine: string;
  schemasDir: string;
  o: OptionsEvaluation;
}

/** Bloqueurs d'une analyse refusée (OUV-6), sans doublon (cible, raison). */
function bloqueursDe(d: Donnees, theme: string, etat: EtatTheme, refus: readonly RefusPublier[]): Bloqueur[] {
  const out: Bloqueur[] = [];
  const poser = (cible: string, raison: string): void => {
    if (!out.some((b) => b.cible === cible && b.raison === raison)) out.push({ cible, raison, definitif: !NON_DEFINITIVES.has(raison) });
  };
  // Raisons de la revue des mesures pour les mesures non relues du thème (un seul examen).
  const nonRelues = refus.filter((r) => r.code === 'mesure_non_relue').map((r) => r.cible.slice('mesure:'.length));
  const examen = nonRelues.length > 0 ? examinerMesures(d.racine, nonRelues, d.schemasDir) : { mesures: [], ecartees: [], empreintes: [] };
  const raisonExamen = new Map(examen.ecartees.map((e) => [e.mesure, e.raison]));
  const empreintes = new Map(examen.empreintes.map((e) => [e.mesure, e.empreinte]));
  const diagnosticDe = (id: string): string | undefined => {
    const m = entreesDe(d.corpus.preview, 'mesures').find((e) => e.id === id);
    if (m === undefined) return undefined;
    const source = entreesDe(d.corpus.preview, 'sources').find((s) => s.id === m.data.source);
    const fichiers = new Set([m.file, ...(source === undefined ? [] : [source.file])]);
    const codes = d.corpus.production.diagnostics
      .filter((x) => fichiers.has(x.file) && (x.severity === 'error' || !AVERTISSEMENTS_TOLERES.includes(x.code)))
      .map((x) => x.code)
      .filter((c) => RE_CODE_DIAGNOSTIC.test(c))
      .sort();
    return codes[0];
  };
  for (const r of refus) {
    switch (r.code) {
      case 'mesure_non_relue': {
        const id = r.cible.slice('mesure:'.length);
        const raison = raisonExamen.get(id);
        if (raison === 'diagnostic') poser(r.cible, diagnosticDe(id) ?? 'diagnostic');
        else if (raison !== undefined) poser(r.cible, raison);
        else {
          const empreinte = empreintes.get(id);
          const t = empreinte === undefined ? REVUE_TENTATIVES_MAX : tentativesRevue(d.o.revuesMesures, { mesure: id, empreinte });
          poser(r.cible, t >= REVUE_TENTATIVES_MAX ? 'revue_epuisee' : 'en_revue');
        }
        break;
      }
      case 'a_revoir':
        poser(r.cible, r.cible.startsWith('mesure:') ? 'mesure_a_revoir' : r.cible.startsWith('statut:') ? 'statut_a_revoir' : 'case_a_revoir');
        break;
      case 'note_ouverte':
        poser(r.cible, 'note_ouverte');
        break;
      case 'archive_wayback_absente':
        poser(r.cible, 'ARCHIVE_WAYBACK_ABSENTE');
        break;
      case 'statut_absent':
        poser(r.cible, 'statut_absent');
        break;
      case 'statut_non_relu': {
        const fiche = r.cible.slice('statut:'.length);
        const reprises = d.o.reprisesBrouillons.filter((x) => x.fiche === fiche);
        if (reprises.some((x) => x.tentatives < TENTATIVES_MAX)) poser(r.cible, 'statut_en_reprise');
        else if (reprises.length > 0) poser(r.cible, 'statut_reprise_epuisee');
        else poser(r.cible, 'statut_non_relu');
        break;
      }
      case 'case_non_relue':
        poser(r.cible, 'case_non_relue');
        break;
      case 'case_absente':
        poser(r.cible, 'case_absente');
        break;
      case 'case_a_decider':
      case 'case_mesures_sans_objet':
        poser(r.cible, 'case_a_decider');
        break;
      case 'validation':
        poser(r.cible, r.diagnostic !== undefined && RE_CODE_DIAGNOSTIC.test(r.diagnostic) ? r.diagnostic : 'illisible');
        break;
      default:
        poser(r.cible.startsWith('mesure:') ? r.cible : `theme:${theme}`, 'illisible');
    }
  }
  if (etat.candidats.length === 0) poser(`theme:${theme}`, 'EQUITE_PERIMETRE_VIDE');
  return out.sort((a, b) => (a.cible < b.cible ? -1 : a.cible > b.cible ? 1 : a.raison < b.raison ? -1 : a.raison > b.raison ? 1 : 0));
}

/**
 * OUV-7 (pur) : mesures à écarter pour rendre le thème prêt, ou [] si l'écartement n'est pas permis. Aucune raison
 * non définitive ; tous les bloqueurs sont des mesures en brouillon de raison écartable ; 20 % au plus des mesures du
 * périmètre du thème ; pour chaque personne touchée, la moitié de ses mesures au plus et au moins une mesure relue
 * restante.
 */
export function choisirEcartement(ev: EvaluationTheme, etat: EtatTheme): string[] {
  if (ev.bloqueurs.length === 0 || ev.bloqueurs.some((b) => !b.definitif)) return [];
  const brouillons = new Map(etat.candidats.flatMap((c) => c.mesures.filter((m) => m.etat === 'a_relire').map((m) => [m.id, c.id] as const)));
  for (const b of ev.bloqueurs) {
    if (!b.cible.startsWith('mesure:')) return [];
    if (NON_ECARTABLES.has(b.raison)) return [];
    const ecartable = (RAISONS_MESURE as readonly string[]).includes(b.raison) || b.raison === 'revue_epuisee' || (RE_CODE_DIAGNOSTIC.test(b.raison) && b.raison !== 'ARCHIVE_WAYBACK_ABSENTE');
    if (!ecartable) return [];
    if (!brouillons.has(b.cible.slice('mesure:'.length))) return [];
  }
  const ids = [...new Set(ev.bloqueurs.map((b) => b.cible.slice('mesure:'.length)))].sort();
  const total = etat.candidats.reduce((n, c) => n + c.mesures.length, 0);
  if (ids.length === 0 || ids.length > total * SEUILS_ECARTEMENT.partThemeMax) return [];
  const ecarte = new Set(ids);
  for (const c of etat.candidats) {
    const siennes = c.mesures.filter((m) => ecarte.has(m.id)).length;
    if (siennes === 0) continue;
    if (siennes > c.mesures.length * SEUILS_ECARTEMENT.partPersonneMax) return [];
    if (!c.mesures.some((m) => !ecarte.has(m.id) && (m.etat === 'relu' || m.etat === 'publie'))) return [];
  }
  return ids;
}

function evaluerUn(d: Donnees, theme: string, etat: EtatTheme): EvaluationTheme {
  const total = etat.candidats.reduce((n, c) => n + c.mesures.length, 0);
  const ctx = ctxMuet(d.racine, d.schemasDir, d.o.maintenant);
  const analyser = (ecarter: readonly string[]): { a: AnalysePublier; caseMesures: string[] } => {
    const caseMesures = casesAMesures(etat, new Set(ecarter));
    const a = analyserPublier(theme, { relecteur: RELECTEUR_MESURES, date: d.o.date, dryRun: true, caseMesures, ...(ecarter.length > 0 ? { ecarter } : {}) }, d.corpus, ctx, { listeSupposee: true });
    return { a, caseMesures };
  };
  const { a, caseMesures } = analyser([]);
  if (a.refus.length === 0 && a.aPublier.length > 0 && etat.candidats.length > 0) {
    return { theme, pret: true, mesures: a.aPublier.length, caseMesures, aPublier: a.aPublier.map((m) => m.id).sort(), ecartees: [], bloqueurs: [], bloqueVie: false, empreinte: null };
  }
  const bloqueurs = bloqueursDe(d, theme, etat, a.refus);
  const bloqueVie = total > 0 && bloqueurs.length > 0 && bloqueurs.every((b) => b.definitif);
  const ev: EvaluationTheme = { theme, pret: false, mesures: total, caseMesures, aPublier: [], ecartees: [], bloqueurs, bloqueVie, empreinte: bloqueVie ? empreinteBlocage(bloqueurs) : null };
  if (d.o.ecartementAutorise) {
    const ecartees = choisirEcartement(ev, etat);
    if (ecartees.length > 0) {
      const b = analyser(ecartees);
      if (b.a.refus.length === 0 && b.a.aPublier.length > 0) {
        return { theme, pret: true, mesures: b.a.aPublier.length, caseMesures: b.caseMesures, aPublier: b.a.aPublier.map((m) => m.id).sort(), ecartees, bloqueurs: [], bloqueVie: false, empreinte: null };
      }
    }
  }
  return ev;
}

/**
 * Thèmes fermés candidats à l'ouverture, triés par id, avec leur évaluation. Un seul chargement du corpus. Liste
 * blanche ou journal illisible : []. Ne lève jamais.
 */
export function evaluerThemes(racine: string, o: OptionsEvaluation): EvaluationTheme[] {
  const schemasDir = o.schemasDir ?? path.join(racine, 'schemas');
  let corpus: Corpus;
  let ouverts: string[];
  let journal: Set<string>;
  try {
    ouverts = loadPublicationConfig(racine).themesOuverts;
    journal = new Set(lireJournal(racine).map((l) => l.cible));
    corpus = chargerCorpus(racine, schemasDir);
  } catch {
    return [];
  }
  const d: Donnees = { corpus, racine, schemasDir, o };
  const out: EvaluationTheme[] = [];
  const themes = entreesDe(corpus.preview, 'themes')
    .filter((t) => t.data.statut_relecture !== 'publie' && !ouverts.includes(t.id) && !journal.has(`theme:${t.id}`))
    .map((t) => t.id)
    .sort();
  for (const theme of themes) {
    try {
      if (!o.filtre(theme)) continue;
      const etat = etatRelecture(racine, schemasDir, theme, { corpus });
      if (!etat.candidats.some((c) => c.mesures.length > 0)) continue;
      out.push(evaluerUn(d, theme, etat));
    } catch {
      const bloqueurs: Bloqueur[] = [{ cible: `theme:${theme}`, raison: 'illisible', definitif: true }];
      out.push({ theme, pret: false, mesures: 0, caseMesures: [], aPublier: [], ecartees: [], bloqueurs, bloqueVie: true, empreinte: empreinteBlocage(bloqueurs) });
    }
  }
  return out;
}

const FICHIER_LISTE = 'config/publication.yml';
const RE_ELEMENT = /^ {2}- [a-z0-9]+(-[a-z0-9]+)*$/;
const RE_SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export type AjoutTheme = { ok: true; avant: Buffer } | { ok: false; raison: string };

/**
 * Insertion textuelle contrôlée d'une ligne `  - <id>` dans themes_ouverts (OUV-2, T-4n4-03), sans re-sérialiser.
 * Cas 1 : `themes_ouverts:` suivi d'au moins un élément en bloc ; la ligne va après le dernier. Après le bloc, seules
 * des lignes vides, des commentaires ou une clé de premier niveau. Cas 2 : `themes_ouverts: []` devient deux lignes.
 * Tout autre cas : refus sans écrire. Relecture obligatoire : la liste doit valoir [...avant, id], sinon les octets
 * d'origine sont réécrits.
 */
export function ajouterThemeOuvert(racine: string, id: string): AjoutTheme {
  const fichier = path.join(racine, FICHIER_LISTE);
  if (!RE_SLUG.test(id) || id.length > 80) return { ok: false, raison: 'identifiant de thème hors forme' };
  let avant: Buffer;
  let config: ReturnType<typeof loadPublicationConfig>;
  try {
    config = loadPublicationConfig(racine);
    if (!config.present) return { ok: false, raison: `${FICHIER_LISTE} absent` };
    avant = readFileSync(fichier);
  } catch {
    return { ok: false, raison: `${FICHIER_LISTE} illisible` };
  }
  if (config.themesOuverts.includes(id)) return { ok: false, raison: `thème ${id} déjà listé` };
  const texte = avant.toString('utf8');
  if (!texte.endsWith('\n') || texte.includes('\r')) return { ok: false, raison: `${FICHIER_LISTE} : forme inattendue` };
  const lignes = texte.slice(0, -1).split('\n');
  const enBloc = lignes.flatMap((l, i) => (l === 'themes_ouverts:' ? [i] : []));
  const vide = lignes.flatMap((l, i) => (l === 'themes_ouverts: []' ? [i] : []));
  let nouvelles: string[];
  if (enBloc.length === 1 && vide.length === 0) {
    const i = enBloc[0]!;
    let j = i + 1;
    while (j < lignes.length && RE_ELEMENT.test(lignes[j]!)) j++;
    if (j === i + 1) return { ok: false, raison: `${FICHIER_LISTE} : forme inattendue` };
    for (let k = j; k < lignes.length; k++) {
      const l = lignes[k]!;
      if (l.trim() === '' || /^\s*#/.test(l)) continue;
      if (/^[a-z_]+:/.test(l)) break;
      return { ok: false, raison: `${FICHIER_LISTE} : forme inattendue` };
    }
    nouvelles = [...lignes.slice(0, j), `  - ${id}`, ...lignes.slice(j)];
  } else if (vide.length === 1 && enBloc.length === 0) {
    const i = vide[0]!;
    nouvelles = [...lignes.slice(0, i), 'themes_ouverts:', `  - ${id}`, ...lignes.slice(i + 1)];
  } else {
    return { ok: false, raison: `${FICHIER_LISTE} : forme inattendue` };
  }
  try {
    writeFileSync(fichier, `${nouvelles.join('\n')}\n`, 'utf8');
    const apres = loadPublicationConfig(racine);
    const attendu = [...config.themesOuverts, id];
    if (JSON.stringify(apres.themesOuverts) !== JSON.stringify(attendu) || apres.revueMesuresActive !== config.revueMesuresActive) throw new Error('liste inattendue');
  } catch {
    writeFileSync(fichier, avant);
    return { ok: false, raison: `${FICHIER_LISTE} : relecture après insertion refusée, octets restaurés` };
  }
  return { ok: true, avant };
}

export type OuvertureTheme = { ok: true; mesures: number; cases: number } | { ok: false; raisons: string[] };

/**
 * Écrit l'ouverture d'un thème prêt : ligne de la liste blanche, puis publier() (mesures relu -> publie, cases
 * listées, thème, journal ; validation de production d'après écriture). Tout refus restaure config/publication.yml
 * octet pour octet (appliquerLot a déjà restauré les siens).
 */
export function ouvrirTheme(racine: string, ev: EvaluationTheme, o: { date: string; maintenant: Date; schemasDir?: string }): OuvertureTheme {
  const ajout = ajouterThemeOuvert(racine, ev.theme);
  if (!ajout.ok) return { ok: false, raisons: [ajout.raison] };
  const sortie: string[] = [];
  const erreurs: string[] = [];
  const ctx: Contexte = {
    racine,
    schemasDir: o.schemasDir ?? path.join(racine, 'schemas'),
    sortie: (l) => sortie.push(l),
    erreur: (l) => erreurs.push(l),
    maintenant: () => o.maintenant,
  };
  let code: number;
  try {
    code = publier(ev.theme, { relecteur: RELECTEUR_MESURES, date: o.date, dryRun: false, caseMesures: ev.caseMesures, ...(ev.ecartees.length > 0 ? { ecarter: ev.ecartees } : {}) }, { ctx });
  } catch (e) {
    code = 1;
    erreurs.push(e instanceof Error ? e.message : String(e));
  }
  if (code !== 0) {
    writeFileSync(path.join(racine, FICHIER_LISTE), ajout.avant);
    return { ok: false, raisons: erreurs.length > 0 ? erreurs : ['publier a refusé'] };
  }
  return { ok: true, mesures: ev.mesures, cases: ev.caseMesures.length };
}
