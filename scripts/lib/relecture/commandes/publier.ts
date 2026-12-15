// `relecture publier --theme <id>` : second temps de la relecture (D-07, PUB-02). Les mesures `relu` du thème
// passent à `publie`, le thème aussi (relecteur et date), en une seule opération tout ou rien. La commande ne
// marque jamais rien `relu` elle-même et refuse tant que le périmètre du thème n'est pas entièrement relu.
// Elle n'écrit jamais config/publication.yml. L'automate (quick 261211-4n4, ouverture automatique des thèmes) l'appelle
// en bibliothèque après avoir ajouté lui-même la ligne à la liste blanche (analyserPublier, publier).
// `--ecarter <candidat/slug,…>` (quick 261211-4n4, OUV-7) : des mesures en brouillon du thème restent de côté, non
// publiées ; la règle « ni mesure ni case » ne les compte pas.
// `--case-mesures <candidat,…>` (revue de la phase 9, WR-03) : sur un thème où une personne publie sa première mesure,
// sa case de couverture passe à `mesures` dans le même lot (sinon EQUITE_COUVERTURE_INCOHERENTE fait tout refuser).
// Le choix reste explicite, comme `--case` de retirer : sans l'option, la commande refuse en nommant la case.
// Une mesure d'une personne hors du périmètre d'équité est ignorée et comptée, jamais publiée (décision du 2026-12-01, ADR-066).

import { parseArgs } from 'node:util';
import { loadAll } from '../../../../src/lib/content-core/load.ts';
import { loadPublicationConfig } from '../../../../src/lib/publication-config.ts';
import { RE_SEGMENT, RELECTEUR_OBLIGATOIRE, chargerCorpus, empreinteCase, empreinteMesure, empreinteStatut, entreesDe, erreursDuTheme, etatRelecture } from '../etat.ts';
import type { Contexte, Corpus } from '../etat.ts';
import { dateValide, relecteurValide } from '../editer.ts';
import { afficherDiagnostic, appliquerLot, essayerLot } from '../lot.ts';
import type { Edition } from '../lot.ts';
import { ajouterJournal } from '../registre.ts';
import { aujourdhuiParis } from './marquer.ts';
import type { Dependances } from './marquer.ts';

export interface OptionsPublier {
  relecteur: string;
  date: string;
  dryRun: boolean;
  /** Personnes dont la case passe à `mesures` dans le même lot (WR-03). */
  caseMesures?: readonly string[];
  /**
   * Mesures en brouillon du thème laissées de côté (quick 261211-4n4, OUV-7) : ni signalées, ni publiées, ni
   * journalisées ; elles restent en brouillon. La règle « ni mesure ni case » ne les compte pas (REGLE-08 intacte).
   */
  ecarter?: readonly string[];
}

export const PHRASE_ABSENT_LISTE = 'thème absent de config/publication.yml';

/** Raisons de refus typées (quick 261211-4n4, OUV-2) ; le message est la chaîne imprimée par la commande. */
export type CodeRefusPublier =
  | 'theme_inexistant'
  | 'absent_liste'
  | 'liste_illisible'
  | 'mesure_non_relue'
  | 'a_revoir'
  | 'note_ouverte'
  | 'archive_wayback_absente'
  | 'statut_absent'
  | 'statut_non_relu'
  | 'case_non_relue'
  | 'case_absente'
  | 'case_a_decider'
  | 'case_mesures_sans_objet'
  | 'validation'
  | 'ecarter_refuse';

export interface RefusPublier {
  code: CodeRefusPublier;
  /** `mesure:<id>`, `statut:<id>`, `case:<theme>/<id>` ou `theme:<id>`. */
  cible: string;
  message: string;
  /** Code du diagnostic du validateur (refus `validation` seulement). */
  diagnostic?: string;
}

export interface AnalysePublier {
  refus: RefusPublier[];
  /** Éditions du lot (vide si refus). */
  editions: Edition[];
  aPublier: { id: string; file: string; data: Record<string, unknown> }[];
  casesAChanger: { candidat: string; file: string; index: number }[];
  ignorees: string[];
  ecartees: string[];
  dejaPublie: boolean;
  /** Fichier du thème (absent si le thème n'existe pas). */
  fichierTheme: string | undefined;
  donneesTheme: Record<string, unknown> | undefined;
}

const texte = (v: unknown): string => (typeof v === 'string' ? v : v === undefined ? '' : String(v));

/**
 * Analyse sans rien écrire ni imprimer (quick 261211-4n4, OUV-2) : tout le contrôle de `publier` jusqu'à la
 * construction des éditions. `listeSupposee` saute seulement le contrôle « thème absent de la liste » (évaluation
 * de l'automate avant qu'il n'ajoute la ligne lui-même).
 */
export function analyserPublier(theme: string, options: OptionsPublier, corpus: Corpus, ctx: Contexte, o: { listeSupposee?: boolean } = {}): AnalysePublier {
  const etat = etatRelecture(ctx.racine, ctx.schemasDir, theme, { corpus });
  const refus: RefusPublier[] = [];
  const cibleTheme = `theme:${theme}`;

  const entreeTheme = entreesDe(corpus.preview, 'themes').find((e) => e.id === theme);
  if (entreeTheme === undefined) refus.push({ code: 'theme_inexistant', cible: cibleTheme, message: `le thème « ${theme} » n’existe pas` });

  try {
    if (!loadPublicationConfig(ctx.racine).themesOuverts.includes(theme) && o.listeSupposee !== true) {
      refus.push({ code: 'absent_liste', cible: cibleTheme, message: `${PHRASE_ABSENT_LISTE} : l’ouverture d’un thème est une décision à part (commit dédié, jamais faite par cet outil)` });
    }
  } catch (e) {
    refus.push({ code: 'liste_illisible', cible: cibleTheme, message: e instanceof Error ? e.message : String(e) });
  }

  // Sortie des thèmes (ADR-066) : la mesure d'une personne hors du périmètre d'équité est ignorée, jamais refusée,
  // jamais écrite ; une ligne la compte.
  const perimetre = new Set(etat.candidats.map((c) => c.id));
  const ignorees = entreesDe(corpus.preview, 'mesures')
    .filter((m) => m.data.theme === theme && !perimetre.has(texte(m.data.candidat)))
    .map((m) => m.id)
    .sort();

  // Écartement (OUV-7) : chaque id désigne une mesure en brouillon d'une personne du périmètre, sur ce thème.
  const ecartees = [...new Set(options.ecarter ?? [])];
  const brouillons = new Set(etat.candidats.flatMap((c) => c.mesures.filter((m) => m.etat === 'a_relire').map((m) => m.id)));
  for (const id of ecartees) {
    if (!brouillons.has(id)) {
      refus.push({ code: 'ecarter_refuse', cible: `mesure:${id}`, message: `--ecarter ${id} : aucune mesure en brouillon de ce thème à écarter (inconnue, d’un autre thème, hors du périmètre, déjà relue ou publiée)` });
    }
  }
  const ecarte = new Set(ecartees);

  const aPublier: { id: string; file: string; data: Record<string, unknown> }[] = [];
  const mesures = new Map(entreesDe(corpus.preview, 'mesures').map((m) => [m.id, m]));
  const signaler = (
    cible: string,
    etatCible: string,
    notes: number,
    alertes: readonly { code: string; message: string }[],
    attendu: string,
    code: CodeRefusPublier,
  ): void => {
    if (etatCible !== 'relu' && etatCible !== 'publie') {
      refus.push(etatCible === 'a_revoir' ? { code: 'a_revoir', cible, message: `${cible} : texte modifié depuis la relecture (à revoir)` } : { code, cible, message: `${cible} : ${attendu}` });
    }
    if (notes > 0) refus.push({ code: 'note_ouverte', cible, message: `${cible} : ${notes} note(s) ouverte(s)` });
    for (const a of alertes) if (a.code === 'ARCHIVE_WAYBACK_ABSENTE') refus.push({ code: 'archive_wayback_absente', cible, message: `${cible} : ${a.message}` });
  };
  // Cases à passer à `mesures` (WR-03) : seulement pour une personne qui aura au moins une mesure publiée sur le thème
  // après l'opération et dont la case dit autre chose ; toute autre demande est refusée.
  const demandees = new Set(options.caseMesures ?? []);
  const casesAChanger: { candidat: string; file: string; index: number }[] = [];
  for (const c of etat.candidats) {
    const aura = c.mesures.some((m) => m.etat === 'relu' || m.etat === 'publie');
    if (c.case === undefined || c.case.etat_case === 'mesures' || !aura) continue;
    if (demandees.has(c.id)) casesAChanger.push({ candidat: c.id, file: c.case.file, index: c.case.index });
    else {
      refus.push({
        code: 'case_a_decider',
        cible: c.case.cible,
        message: `${c.case.cible} : la case dit « ${c.case.etat_case} » alors que ${c.id} aura une mesure publiée sur ce thème : relancer avec --case-mesures ${c.id} (la case passe à « mesures » dans la même opération)`,
      });
    }
  }
  const changees = new Set(casesAChanger.map((k) => k.candidat));
  for (const id of demandees) {
    if (!changees.has(id)) {
      refus.push({
        code: 'case_mesures_sans_objet',
        cible: `case:${theme}/${id}`,
        message: `--case-mesures ${id} : aucune case à changer (personne hors du périmètre, sans case, case déjà « mesures », ou aucune mesure relue ou publiée sur ce thème)`,
      });
    }
  }

  const fichiersMesuresTheme = new Map<string, string>();
  for (const c of etat.candidats) {
    const gardees = c.mesures.filter((m) => !ecarte.has(m.id));
    for (const m of c.mesures) fichiersMesuresTheme.set(m.file, m.id);
    for (const m of gardees) {
      signaler(m.cible, m.etat, m.notes.length, m.alertes, 'mesure pas encore relue', 'mesure_non_relue');
      const e = mesures.get(m.id);
      if (m.etat === 'relu' && e) aPublier.push({ id: m.id, file: e.file, data: e.data });
    }
    if (c.statut === undefined) refus.push({ code: 'statut_absent', cible: `statut:${c.id}`, message: `statut:${c.id} : aucun statut` });
    else signaler(c.statut.cible, c.statut.etat, c.statut.notes.length, c.statut.alertes, 'statut déclaré pas encore relu', 'statut_non_relu');
    if (c.case === undefined) {
      if (gardees.length === 0) refus.push({ code: 'case_absente', cible: `case:${theme}/${c.id}`, message: `case:${theme}/${c.id} : ni mesure ni case de couverture pour ce candidat du périmètre` });
    } else if (changees.has(c.id)) {
      // Case redécidée par cette opération : son ancien état de relecture ne compte plus, ses notes ouvertes si.
      signaler(c.case.cible, 'relu', c.case.notes.length, c.case.alertes, '', 'case_non_relue');
    } else {
      signaler(c.case.cible, c.case.etat, c.case.notes.length, c.case.alertes, 'case de couverture pas encore relue', 'case_non_relue');
    }
  }
  for (const d of erreursDuTheme(corpus, theme)) {
    const id = fichiersMesuresTheme.get(d.file);
    refus.push({ code: 'validation', cible: id === undefined ? cibleTheme : `mesure:${id}`, message: `validation : ${afficherDiagnostic(ctx.racine, d)}`, diagnostic: d.code });
  }

  const dejaPublie = entreeTheme?.data.statut_relecture === 'publie';
  const editions: Edition[] = [];
  if (refus.length === 0 && entreeTheme !== undefined) {
    for (const m of aPublier) editions.push({ fichier: m.file, chemin: [], champs: [{ cle: 'statut_relecture', valeur: 'publie' }] });
    for (const k of casesAChanger) {
      editions.push({
        fichier: k.file,
        chemin: ['cases', k.index],
        champs: [
          { cle: 'etat', valeur: 'mesures' },
          { cle: 'verifie_le', valeur: options.date },
          { cle: 'verifie_par', valeur: options.relecteur },
        ],
      });
    }
    editions.push({
      fichier: entreeTheme.file,
      chemin: [],
      champs: [
        { cle: 'statut_relecture', valeur: 'publie' },
        { cle: 'relecteur', valeur: options.relecteur },
        { cle: 'date_relecture', valeur: options.date },
      ],
    });
  }
  return { refus, editions, aPublier, casesAChanger, ignorees, ecartees, dejaPublie, fichierTheme: entreeTheme?.file, donneesTheme: entreeTheme?.data };
}

/**
 * Cœur de la commande (exporté pour les tests, qui injectent un chargeur). Renvoie le code de sortie :
 * 0 publié, déjà publié ou essai à blanc possible, 1 refusé pour une raison de contenu.
 */
export function publier(theme: string, options: OptionsPublier, deps: Dependances): number {
  const { ctx } = deps;
  const charger = deps.charger ?? loadAll;
  const corpus = chargerCorpus(ctx.racine, ctx.schemasDir, charger);
  const a = analyserPublier(theme, options, corpus, ctx);
  const { aPublier, casesAChanger, editions, ecartees } = a;
  if (a.ignorees.length > 0) ctx.sortie(`mesures ignorées (personne hors du périmètre d’équité, sortie des thèmes) : ${a.ignorees.length} (${a.ignorees.join(', ')})`);

  if (a.refus.length > 0) {
    for (const r of a.refus) ctx.erreur(`refusé : ${r.message}`);
    ctx.erreur(`publier ${theme} : ${a.refus.length} raison(s) de refus, rien n’a été écrit`);
    return 1;
  }
  if (aPublier.length === 0 && a.dejaPublie) {
    ctx.sortie(`thème ${theme} : déjà publié, rien à changer`);
    return 0;
  }
  const ligneEcartees = (): void => {
    if (ecartees.length > 0) ctx.sortie(`mesures écartées (restent en brouillon, non publiées) : ${ecartees.length} (${[...ecartees].sort().join(', ')})`);
  };

  const validationProduction = (racine: string): string[] =>
    charger(racine, { schemasDir: ctx.schemasDir, mode: 'production' })
      .diagnostics.filter((d) => d.severity === 'error')
      .map((d) => afficherDiagnostic(racine, d));
  if (options.dryRun) {
    // Même validation de production d'après écriture que la vraie commande, sur une copie (IN-04) : l'essai à blanc
    // n'annonce plus un succès que la vraie commande refuserait.
    const essai = essayerLot(ctx.racine, editions, validationProduction);
    if (!essai.ok) {
      for (const e of essai.erreurs) ctx.erreur(`erreur : ${e}`);
      ctx.erreur(`essai à blanc : la publication de ${theme} serait refusée après écriture (validation de production) ; rien n’est écrit`);
      return 1;
    }
    ctx.sortie(`essai à blanc : ${aPublier.length} mesure(s) passeraient à publie, le thème ${theme} aussi${casesAChanger.length > 0 ? `, ${casesAChanger.length} case(s) à « mesures » (${casesAChanger.map((k) => k.candidat).join(', ')})` : ''} (${options.relecteur}, ${options.date}) ; rien n’est écrit`);
    ligneEcartees();
    for (const e of editions) ctx.sortie(`  ${e.fichier.slice(ctx.racine.length + 1)}`);
    return 0;
  }

  const lot = appliquerLot(ctx.racine, editions, () => validationProduction(ctx.racine));
  if (!lot.ok) {
    for (const e of lot.erreurs) ctx.erreur(`erreur : ${e}`);
    ctx.erreur(`refusé : publication de ${theme} annulée, ${lot.fichiers.length > 0 ? 'fichiers restaurés' : 'rien n’a été écrit'}`);
    return 1;
  }
  const horodatage = ctx.maintenant().toISOString();
  for (const m of aPublier) {
    ajouterJournal(ctx.racine, { horodatage, action: 'publier', cible: `mesure:${m.id}`, relecteur: options.relecteur, date: options.date, sha256: empreinteMesure(m.data) });
  }
  if (casesAChanger.length > 0) {
    // Empreinte de la case après écriture (son contenu a changé), comme retirer.
    const apres = charger(ctx.racine, { schemasDir: ctx.schemasDir, mode: 'production' });
    const couv = entreesDe(apres, 'couverture').find((e) => e.data.theme === theme);
    const cases = Array.isArray(couv?.data.cases) ? (couv.data.cases as Record<string, unknown>[]) : [];
    for (const k of casesAChanger) {
      const laCase = cases.find((x) => x.candidat === k.candidat) ?? {};
      ajouterJournal(ctx.racine, { horodatage, action: 'publier', cible: `case:${theme}/${k.candidat}`, relecteur: options.relecteur, date: options.date, sha256: empreinteCase(laCase) });
    }
  }
  ajouterJournal(ctx.racine, { horodatage, action: 'publier', cible: `theme:${theme}`, relecteur: options.relecteur, date: options.date, sha256: empreinteStatut(a.donneesTheme!) });
  ctx.sortie(`${aPublier.length} mesures publiées, thème ${theme} publié${casesAChanger.length > 0 ? `, ${casesAChanger.length} case(s) passée(s) à « mesures »` : ''}`);
  ligneEcartees();
  ctx.sortie('étapes suivantes : relire le diff, commiter, pousser, puis npm run ci:local et npm run deploy:local.');
  return 0;
}

const USAGE = 'usage : relecture publier --theme <id> --relecteur <nom> [--case-mesures <candidat,…>] [--ecarter <candidat/slug,…>] [--date AAAA-MM-JJ] [--dry-run]';

export default async function commande(argv: string[], ctx: Contexte): Promise<number> {
  let v: { theme?: string; relecteur?: string; date?: string; 'dry-run'?: boolean; 'case-mesures'?: string; ecarter?: string };
  try {
    ({ values: v } = parseArgs({ args: argv, options: { theme: { type: 'string' }, relecteur: { type: 'string' }, date: { type: 'string' }, 'dry-run': { type: 'boolean' }, 'case-mesures': { type: 'string' }, ecarter: { type: 'string' } }, allowPositionals: false, strict: true }));
  } catch (e) {
    ctx.erreur(`publier : ${e instanceof Error ? e.message : String(e)}`);
    ctx.erreur(USAGE);
    return 2;
  }
  const usage = (message: string): number => {
    ctx.erreur(`publier : ${message}`);
    ctx.erreur(USAGE);
    return 2;
  };
  if (v.theme === undefined || !RE_SEGMENT.test(v.theme)) return usage('--theme <id> attendu (identifiant, jamais un chemin)');
  if (v.relecteur === undefined) return usage(RELECTEUR_OBLIGATOIRE);
  const relecteur = v.relecteur;
  if (!relecteurValide(relecteur)) return usage(`nom de relecteur refusé « ${relecteur} »`);
  const date = v.date ?? aujourdhuiParis(ctx.maintenant());
  if (!dateValide(date)) return usage(`date invalide « ${date} » (AAAA-MM-JJ)`);
  let caseMesures: string[] | undefined;
  if (v['case-mesures'] !== undefined) {
    caseMesures = v['case-mesures'].split(',').filter((s) => s !== '');
    if (caseMesures.length === 0 || !caseMesures.every((s) => RE_SEGMENT.test(s))) return usage('--case-mesures <candidat,…> : identifiants de candidats séparés par des virgules');
  }
  let ecarter: string[] | undefined;
  if (v.ecarter !== undefined) {
    ecarter = v.ecarter.split(',').filter((s) => s !== '');
    const forme = (s: string): boolean => {
      const morceaux = s.split('/');
      return morceaux.length === 2 && morceaux.every((x) => RE_SEGMENT.test(x));
    };
    if (ecarter.length === 0 || !ecarter.every(forme)) return usage('--ecarter <candidat/slug,…> : identifiants de mesures séparés par des virgules');
  }
  return publier(v.theme, { relecteur, date, dryRun: v['dry-run'] === true, ...(caseMesures !== undefined ? { caseMesures } : {}), ...(ecarter !== undefined ? { ecarter } : {}) }, { ctx });
}
