// Phase 10.3, plan 09 : passage complet de l'automate (mode, verrou, boîte d'envoi, reprise, préparation, poussée,
// déploiement, alertes, état) sur le monde simulé du plan 08 : copie du dépôt, origine nue locale, HOME temporaire,
// faux claude, faux ci:local, lignes de deploy:auto scriptées, faux fetch Telegram. Aucun GitHub, aucun serveur,
// aucun vrai claude, aucun réseau, aucun Telegram réel.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { CODES_SORTIE_AUTO, RESULTATS_DEPLOIEMENT_AUTO } from '../../scripts/lib/deploiement/auto.ts';
import type { ResultatAuto as ResultatDeploiement } from '../../scripts/lib/deploiement/auto.ts';
import { cheminsLocaux } from '../../scripts/lib/deploiement/config.ts';
import { verifierRecu } from '../../scripts/lib/deploiement/gardes.ts';
import { DELAI_CI_MS, DELAI_CI_REESSAI_MS, executerPassageAuto, lireResultat, raisonDeploiement, SUITE_DEPLOIEMENT } from '../../scripts/lib/veille/auto.ts';
import type { DependancesAuto, OptionsAuto } from '../../scripts/lib/veille/auto.ts';
import { LIBELLES } from '../../scripts/lib/veille/alertes-auto.ts';
import { CODES_ARRET, CODES_ISSUE } from '../../scripts/lib/veille/codes-auto.ts';
import type { CodeAuto } from '../../scripts/lib/veille/codes-auto.ts';
import { ETAT_AUTO_VIDE, cheminEtatAuto, ecrireEtatAuto, lireEtatAuto, lireReportsVerrou } from '../../scripts/lib/veille/etat-auto.ts';
import { dossierVerrou } from '../../scripts/lib/veille/etat.ts';
import { cheminsAuto } from '../../scripts/lib/veille/mode-auto.ts';
import type { TexteSource } from '../../scripts/lib/veille/sources-texte.ts';
import { ajouterMesuresBrouillonFictives, ajouterThemeFictifPret, creerMondeAuto, DELAIS_MONDE, FICHE_FICTIVE, IDENTITE_GIT, THEME_FICTIF, URL_FICTIVE, lignePersonneFictive, sortieAgent, sortieMotif } from '../helpers/monde-auto.ts';
import { SUJET_REVUE_MESURES } from '../../scripts/lib/veille/revue-mesures.ts';
import { IDENTITE_AUTOMATE, SUJET_IMPORT_AUTO, SUJET_REPRISE } from '../../scripts/lib/veille/reprise-brouillons.ts';
import type { AppelMonde, JeuAmont, MondeAuto, OptionsMonde } from '../helpers/monde-auto.ts';
import { REPO_ROOT } from '../helpers/validate-yaml.ts';

const git = (cwd: string, args: string[]): string => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')} : ${r.stderr}`);
  return r.stdout.trim();
};
const statutReel = (): string => git(REPO_ROOT, ['status', '--porcelain']);

const PHRASE = "Cette page officielle présente la personne et sa démarche pour l'élection présidentielle de deux mille vingt-sept.";
const URL_S = 'https://exemple.test/s';
const URL_C = 'https://jeanne2027.example/';
// WR-04 : le nom de famille de la personne vérifiée figure dans la source (personnes fictives seulement).
const NOMS_PAGE = 'Page de Jeanne Duval ; mention de Essai Fictif.';
const texte = (url: string): TexteSource => ({ ok: true, url, texte: `Titre de la page. ${NOMS_PAGE} ${PHRASE} Fin du texte.`, tronque: false });
const TEXTES: Record<string, TexteSource> = { [URL_S]: texte(URL_S), [URL_C]: texte(URL_C) };
const CONFIRME = { stdout: sortieAgent('confirme', PHRASE) };

const nouvelle = (j: JeuAmont): void => {
  j.candidats.push({
    id: 'duval',
    nom: 'Jeanne Duval',
    parti: 'Parti Fictif',
    bloc: 'centre',
    statut: 'declare',
    statut_detail: 'STATUT-DETAIL-SENTINELLE',
    source: { titre: 'Titre', url: URL_S, date: '2026-11-19' },
    propositions: ['PROPOSITION-SENTINELLE'],
    liens: { campagne: URL_C },
    verifie_le: '2026-11-19',
  });
};

const mondes: MondeAuto[] = [];
function monde(o: OptionsMonde = {}): MondeAuto {
  const m = creerMondeAuto({ textes: TEXTES, scenariosClaude: [CONFIRME], telegram: true, ...o });
  mondes.push(m);
  return m;
}
/** Monde avec une nouvelle personne déclarée, prêt à produire un commit. */
const avecPersonne = (o: OptionsMonde = {}): MondeAuto => monde({ modifierAmont: nouvelle, ...o });

let statutAvant = '';
before(() => {
  statutAvant = statutReel();
});
after(() => {
  assert.equal(statutReel(), statutAvant, 'le dépôt réel est inchangé par les tests');
  for (const m of mondes) m.detruire();
});

// Alertes observées, par code, pour la table finale.
const vues = new Map<string, string>();
const alertes = (m: MondeAuto): string[] => m.telegramEnvoyes().map((b) => (JSON.parse(b) as { text: string }).text);
const noter = (m: MondeAuto): void => {
  for (const t of alertes(m)) {
    const code = /^code : (\w+)$/m.exec(t)?.[1];
    if (code !== undefined) vues.set(code, t);
  }
};

interface Scripts {
  /** Lignes de `deploy-auto deployer` par appel (la dernière se répète). */
  deployer?: string[][];
  /** Lignes de `deploy-auto etat` par appel (la dernière se répète). Défaut : courant = main de l'origine. */
  etat?: string[][];
  /** Commit courant servi par défaut à `etat`. */
  courant?: string;
}
interface Suivi {
  deployer: { sha: string; phase: string }[];
  etat: number;
}
/**
 * Format réel de `deploy-auto deployer` (CR-01, revue 10.3) : la dernière ligne est `resultat=<code> sha=<12 hex>`
 * (scripts/lib/deploiement/auto.ts). Une ligne scriptée `resultat=<code>` nue reçoit le suffixe du commit déployé ;
 * une ligne déjà suffixée est gardée telle quelle.
 */
const formatReel = (lignes: string[], sha: string): string[] => lignes.map((l) => (/^resultat=\w+$/.test(l) ? `${l} sha=${sha.slice(0, 12)}` : l));
/** Code de sortie réel de deploy-auto pour la dernière ligne `resultat=` (1 pour un résultat inconnu, comme le repli). */
const statusDe = (lignes: string[]): number => {
  const r = /^resultat=(\w+)(?: sha=[0-9a-f]{12})?$/.exec(lignes[lignes.length - 1] ?? '')?.[1] ?? '';
  return Object.hasOwn(CODES_SORTIE_AUTO, r) ? CODES_SORTIE_AUTO[r as ResultatDeploiement] : 1;
};

/** Dépendances du monde avec deploy:auto scripté ; relève l'état de l'automate au moment de chaque déploiement. */
function scripter(m: MondeAuto, s: Scripts = {}, surcharge: Partial<DependancesAuto> = {}): { deps: DependancesAuto; suivi: Suivi } {
  const base = m.deps.executer;
  const suivi: Suivi = { deployer: [], etat: 0 };
  const choisir = (liste: string[][], n: number): string[] => liste[Math.min(n, liste.length - 1)] as string[];
  const deps: DependancesAuto = {
    ...m.deps,
    ...surcharge,
    executer: (c, a, o) => {
      if ((a[0] ?? '').endsWith('scripts/deploy-auto.ts')) {
        let lignes: string[];
        if (a[1] === 'deployer') {
          suivi.deployer.push({ sha: a[2] ?? '', phase: lireEtatAuto(m.dossier).phase });
          lignes = formatReel(choisir(s.deployer ?? [['resultat=publie']], suivi.deployer.length - 1), a[2] ?? '');
        } else {
          lignes = choisir(s.etat ?? [[`courant=${s.courant ?? m.shaOrigine()} restreint=oui`, 'resultat=etat_lu']], suivi.etat);
          suivi.etat++;
        }
        return { status: statusDe(lignes), stdout: `${lignes.join('\n')}\n`, stderr: '' };
      }
      return surcharge.executer !== undefined ? surcharge.executer(c, a, o) : base(c, a, o);
    },
  };
  return { deps, suivi };
}

/** Remplace la poussée git par une réponse fictive (aucun réseau). */
function poussee(m: MondeAuto, status: number, stderr: string, base: DependancesAuto['executer'] = m.deps.executer): DependancesAuto['executer'] {
  return (c, a, o) => (c === 'git' && a.includes('--porcelain') && a.some((x) => x === 'push') ? { status, stdout: '', stderr } : base(c, a, o));
}

const passer = (m: MondeAuto, deps: DependancesAuto = m.deps, o: OptionsAuto = {}): ReturnType<typeof executerPassageAuto> => executerPassageAuto(deps, o);
const nbAppelsDeploy = (m: MondeAuto): number => m.appels().filter((a) => a.args.some((x) => x.endsWith('deploy-auto.ts'))).length;

describe('passage : interrupteur, à blanc, publication', () => {
  it('interrupteur présent : rien ne s\'exécute, aucune alerte, état desactive', async () => {
    const m = avecPersonne({ marqueurActif: true });
    const c = cheminsAuto(m.home, m.dossier);
    writeFileSync(c.desactive, 'stop\n');
    const r = await passer(m);
    assert.equal(r.code, 'desactive');
    assert.equal(r.sortie, 0);
    assert.equal(m.appels().length, 0, 'aucun appel git ni script');
    assert.equal(alertes(m).length, 0);
    assert.equal(lireEtatAuto(m.dossier).dernierCode, 'desactive');
  });

  it('sans marqueur : passage à blanc, rien poussé, une alerte ; le second passage ne dit plus rien', async () => {
    const m = avecPersonne();
    const avant = m.shaOrigine();
    const r = await passer(m);
    assert.equal(r.code, 'pret_a_blanc', JSON.stringify(r));
    assert.equal(r.sortie, 0);
    assert.equal(m.shaOrigine(), avant, 'main de l\'origine inchangé');
    assert.equal(nbAppelsDeploy(m), 0, 'aucun appel à deploy-auto');
    const a = alertes(m);
    assert.equal(a.length, 1);
    assert.match(a[0] as string, /^mode : à blanc$/m);
    assert.match(a[0] as string, /^fiches : jeanne-duval$/m);
    assert.equal(lireEtatAuto(m.dossier).empreinteTraitee, m.empreinte);
    noter(m);

    const r2 = await passer(m);
    assert.equal(r2.code, 'rien_a_faire');
    assert.equal(alertes(m).length, 1, 'aucune nouvelle alerte');
    assert.equal(m.shaOrigine(), avant);
  });

  it('marqueur présent, hors gel : poussée en avance rapide, état écrit avant le déploiement, alerte publié', async () => {
    const m = avecPersonne({ marqueurActif: true });
    const avant = m.shaOrigine();
    const { deps, suivi } = scripter(m);
    const r = await passer(m, deps);
    assert.equal(r.code, 'publie', JSON.stringify(r));
    assert.equal(r.sortie, 0);
    const sha = m.shaOrigine();
    assert.notEqual(sha, avant);
    assert.equal(r.sha, sha, 'le commit testé est celui qui est poussé');
    assert.equal(git(m.origine, ['rev-parse', 'refs/heads/main^']), avant, 'avance rapide : le parent est l\'ancien main');
    assert.equal(suivi.deployer.length, 1);
    assert.equal(suivi.deployer[0]?.sha, sha, 'deploy:auto reçoit le commit exact');
    assert.equal(suivi.deployer[0]?.phase, 'pousse_non_deploye', 'état écrit avant le déploiement');
    const e = lireEtatAuto(m.dossier);
    assert.equal(e.phase, 'repos');
    assert.equal(e.empreinteTraitee, m.empreinte);
    const a = alertes(m);
    assert.equal(a.length, 1);
    assert.match(a[0] as string, new RegExp(`^commit : ${sha.slice(0, 12)}$`, 'm'));
    assert.match(a[0] as string, /^fiches : jeanne-duval$/m);
    assert.match(a[0] as string, /^rapport : ~\/\.cache\/rtp\/veille\/rapports-auto\//m);
    assert.match(a[0] as string, /^mode : publication$/m);
    assert.doesNotMatch(a.join('\n'), /Jeanne|Duval/);
    noter(m);
  });

  it('marqueur présent le 2026-12-12 : plus de retenue de décembre (décision du 2026-12-04), publié', async () => {
    const m = avecPersonne({ marqueurActif: true, maintenant: '2026-12-12T09:00:00+01:00' });
    const { deps, suivi } = scripter(m);
    const r = await passer(m, deps);
    assert.equal(r.code, 'publie', JSON.stringify(r));
    assert.equal(r.sortie, 0);
    assert.equal(suivi.deployer.length, 1);
    noter(m);
  });

  it('marqueur présent pendant un gel des scrutins : gel, rien poussé, rien déployé', async () => {
    const m = avecPersonne({ marqueurActif: true, maintenant: '2027-04-18T09:00:00+02:00' });
    const avant = m.shaOrigine();
    const { deps, suivi } = scripter(m);
    const r = await passer(m, deps);
    assert.equal(r.code, 'gel', JSON.stringify(r));
    assert.equal(r.sortie, 3);
    assert.equal(m.shaOrigine(), avant);
    assert.equal(suivi.deployer.length, 0);
    assert.equal(lireEtatAuto(m.dossier).empreinteTraitee, null, 'le gel est transitoire : le jeu sera repris');
    noter(m);
  });

  it('gel qui commence entre la préparation et la poussée : gel, rien poussé', async () => {
    const m = avecPersonne({ marqueurActif: true });
    let t = new Date('2026-12-09T09:00:00+01:00');
    const avant = m.shaOrigine();
    const { deps, suivi } = scripter(m, {}, { maintenant: () => t, apresEcriture: () => (t = new Date('2027-04-18T09:00:00+02:00')) });
    const r = await passer(m, deps);
    assert.equal(r.code, 'gel', JSON.stringify(r));
    assert.equal(m.shaOrigine(), avant);
    assert.equal(suivi.deployer.length, 0);
  });

  it('moyen de poussée absent : config_absente, rien poussé', async () => {
    const m = avecPersonne({ marqueurActif: true });
    const avant = m.shaOrigine();
    const { deps, suivi } = scripter(m, {}, { push: undefined });
    const r = await passer(m, deps);
    assert.equal(r.code, 'config_absente', JSON.stringify(r));
    assert.equal(m.shaOrigine(), avant);
    assert.equal(suivi.deployer.length, 0);
    noter(m);
  });

  it('poussée refusée pour une autre raison : push_echec ; réseau coupé : hors_ligne ; jamais de déploiement', async () => {
    const m = avecPersonne({ marqueurActif: true });
    const { deps, suivi } = scripter(m, {}, { executer: poussee(m, 1, 'fatal: erreur inattendue') });
    const r = await passer(m, deps);
    assert.equal(r.code, 'push_echec', JSON.stringify(r));
    assert.equal(suivi.deployer.length, 0);
    noter(m);

    const m2 = avecPersonne({ marqueurActif: true });
    const s2 = scripter(m2, {}, { executer: poussee(m2, 128, 'fatal: Could not resolve host: exemple.invalid') });
    const r2 = await passer(m2, s2.deps);
    assert.equal(r2.code, 'hors_ligne', JSON.stringify(r2));
    assert.equal(s2.suivi.deployer.length, 0);
    noter(m2);
  });

  it('main avancé pendant la préparation : main_a_avance, jeu non marqué traité ; le passage suivant publie', async () => {
    const m = avecPersonne({ marqueurActif: true });
    let fait = false;
    const { deps } = scripter(m, {}, {
      apresEcriture: () => {
        if (fait) return;
        fait = true;
        m.commitOrigine('docs/autre-session.md', 'autre commit\n', 'docs: autre session');
      },
    });
    const r = await passer(m, deps);
    assert.equal(r.code, 'main_a_avance', JSON.stringify(r));
    assert.equal(r.sortie, 3);
    const autre = m.shaOrigine();
    assert.equal(lireEtatAuto(m.dossier).empreinteTraitee, null);
    assert.equal(lireEtatAuto(m.dossier).phase, 'repos');
    noter(m);

    const r2 = await passer(m, deps);
    assert.equal(r2.code, 'publie', JSON.stringify(r2));
    assert.equal(git(m.origine, ['rev-parse', 'refs/heads/main^']), autre, 'le commit est recalculé sur le nouveau main');
  });
});

describe('passage : verrou, boîte d\'envoi, répétitions', () => {
  it('verrou de veille tenu : reports comptés, alerte au troisième seulement, compteur remis à 0 ensuite', async () => {
    const m = monde();
    const verrou = dossierVerrou(m.dossier);
    mkdirSync(verrou, { recursive: true });
    writeFileSync(path.join(verrou, 'pid'), `${process.pid}\n`);
    for (let i = 1; i <= 3; i++) {
      const r = await passer(m);
      assert.equal(r.code, 'verrou_pris');
      assert.equal(lireReportsVerrou(m.dossier), i);
      assert.equal(alertes(m).length, i < 3 ? 0 : 1, `alertes après le report ${i}`);
    }
    assert.equal(m.appels().filter((a) => a.commande === 'git').length, 0, 'aucune action git tant que le verrou est tenu');
    noter(m);
    rmSync(verrou, { recursive: true, force: true });
    const r = await passer(m);
    assert.equal(r.code, 'rien_a_faire');
    assert.equal(lireReportsVerrou(m.dossier), 0);
  });

  it('Telegram en échec : l\'alerte va en boîte, puis part en premier au passage suivant', async () => {
    const m = avecPersonne();
    const { deps } = scripter(m, {}, { fetch: async () => ({ ok: false, status: 400 }) });
    const r = await passer(m, deps);
    assert.equal(r.code, 'pret_a_blanc', JSON.stringify(r));
    const e = lireEtatAuto(m.dossier);
    assert.equal(e.boite.length, 1);
    assert.match(e.boite[0] as string, /^code : pret_a_blanc$/m);
    assert.equal(alertes(m).length, 0);

    const r2 = await passer(m);
    assert.equal(r2.code, 'rien_a_faire');
    assert.equal(lireEtatAuto(m.dossier).boite.length, 0);
    assert.equal(alertes(m).length, 1);
    assert.match(alertes(m)[0] as string, /^code : pret_a_blanc$/m);
  });

  it('arrêt définitif (doute des agents) : une seule alerte, le jeu est marqué traité', async () => {
    const m = avecPersonne({ scenariosClaude: [{ stdout: sortieAgent('insuffisant', '') }] });
    const r = await passer(m);
    assert.equal(r.code, 'doute_agent', JSON.stringify(r));
    assert.equal(r.sortie, 3);
    assert.equal(lireEtatAuto(m.dossier).empreinteTraitee, m.empreinte);
    assert.equal(alertes(m).length, 1);
    const r2 = await passer(m);
    assert.equal(r2.code, 'rien_a_faire');
    assert.equal(alertes(m).length, 1, 'pas d\'alerte répétée');
    noter(m);
  });

  it('arrêt transitoire (source inaccessible) : retenté au passage suivant, alerte une seule fois', async () => {
    const m = avecPersonne({ textes: {} });
    const r = await passer(m);
    assert.equal(r.code, 'source_inaccessible', JSON.stringify(r));
    assert.equal(lireEtatAuto(m.dossier).empreinteTraitee, null);
    const r2 = await passer(m);
    assert.equal(r2.code, 'source_inaccessible', 'le jeu est retraité');
    assert.equal(alertes(m).length, 1, 'même code et même empreinte : une seule alerte');
    assert.ok(m.fauxClaude.journal().length === 0);
  });
});

/** État de l'automate après une poussée dont le déploiement n'a pas abouti. */
function semerPousse(m: MondeAuto, sha: string): void {
  ecrireEtatAuto(m.dossier, { ...ETAT_AUTO_VIDE, phase: 'pousse_non_deploye', sha, empreinteEnCours: m.empreinte, fiches: ['jeanne-duval'], comptes: '1 entrée', rapport: null });
}
/** Version « précédemment en ligne » fictive : un commit inconnu du dépôt, donc ni le commit à reprendre ni un descendant. */
const parent = (_m: MondeAuto): string => 'a'.repeat(40);

describe('déploiement : retenue, reprise, état pousse_non_deploye', () => {
  it('fumée en échec, retour en arrière impossible, après une vraie poussée : retenu, plus rien jusqu\'à --reprendre', async () => {
    const m = avecPersonne({ marqueurActif: true });
    const { deps, suivi } = scripter(m, { deployer: [['resultat=smoke_echec_retour_ko']] });
    const r = await passer(m, deps);
    assert.equal(r.code, 'smoke_echec_retour_ko', JSON.stringify(r));
    assert.equal(r.sortie, 3);
    assert.equal(lireEtatAuto(m.dossier).phase, 'retenu');
    assert.equal(alertes(m).length, 1);
    noter(m);
    const apres = await passer(m, deps);
    assert.equal(apres.sortie, 3);
    assert.equal(suivi.deployer.length, 1, 'aucune nouvelle tentative');
    assert.equal(alertes(m).length, 1, 'aucune alerte répétée');
  });

  it('smoke_echec_retour_ok : retenu ; --reprendre remet l\'automate au repos et fait retraiter le jeu', async () => {
    const m = monde({ marqueurActif: true });
    const sha = m.shaOrigine();
    semerPousse(m, sha);
    const { deps, suivi } = scripter(m, { courant: parent(m), deployer: [['resultat=smoke_echec_retour_ok']] });
    const r = await passer(m, deps);
    assert.equal(r.code, 'smoke_echec_retour_ok', JSON.stringify(r));
    assert.equal(lireEtatAuto(m.dossier).phase, 'retenu');
    noter(m);
    await passer(m, deps);
    assert.equal(suivi.deployer.length, 1);
    assert.equal(alertes(m).length, 1);
    // Après l'intervention humaine, la version en ligne est celle de main : le jeu est retraité sans reste.
    const apresIntervention = scripter(m).deps;
    const apres = await passer(m, apresIntervention, { reprendre: true });
    assert.equal(apres.code, 'rien_a_faire', JSON.stringify(apres));
    const e = lireEtatAuto(m.dossier);
    assert.equal(e.phase, 'repos');
    assert.equal(e.empreinteTraitee, m.empreinte, 'le jeu a été retraité');
  });

  it('serveur non restreint détecté à la reprise : retenu', async () => {
    const m = monde({ marqueurActif: true });
    semerPousse(m, m.shaOrigine());
    const { deps, suivi } = scripter(m, { etat: [['resultat=serveur_non_restreint']] });
    const r = await passer(m, deps);
    assert.equal(r.code, 'serveur_non_restreint');
    assert.equal(lireEtatAuto(m.dossier).phase, 'retenu');
    assert.equal(suivi.deployer.length, 0);
    noter(m);
  });

  for (const resultat of ['hors_ligne', 'verrou_pris', 'gel', 'deploiement_refuse', 'config_absente']) {
    it(`déploiement non abouti (${resultat}) : phase gardée, une alerte par code, repris au passage suivant`, async () => {
      const m = monde({ marqueurActif: true });
      const sha = m.shaOrigine();
      semerPousse(m, sha);
      const { deps, suivi } = scripter(m, { courant: parent(m), deployer: [[`resultat=${resultat}`]] });
      const r = await passer(m, deps);
      assert.equal(r.code, resultat);
      assert.equal(r.sortie, 3);
      assert.equal(lireEtatAuto(m.dossier).phase, 'pousse_non_deploye');
      assert.equal(alertes(m).length, 1);
      assert.equal(git(m.worktree, ['rev-parse', 'HEAD']), sha, 'worktree remis sur le commit exact');
      await passer(m, deps);
      assert.equal(suivi.deployer.length, 2, 'la reprise réessaie');
      assert.equal(alertes(m).length, 1, 'même code, même empreinte : pas de nouvelle alerte');
      noter(m);
    });
  }

  it('reprise réussie : publié, repos, jeu traité, alerte publié', async () => {
    const m = monde({ marqueurActif: true });
    const sha = m.shaOrigine();
    semerPousse(m, sha);
    const { deps, suivi } = scripter(m, { courant: parent(m), deployer: [['resultat=hors_ligne'], ['resultat=publie']] });
    assert.equal((await passer(m, deps)).code, 'hors_ligne');
    const r = await passer(m, deps);
    assert.equal(r.code, 'publie', JSON.stringify(r));
    assert.equal(r.sortie, 0);
    assert.equal(suivi.deployer.length, 2);
    const e = lireEtatAuto(m.dossier);
    assert.equal(e.phase, 'repos');
    assert.equal(e.empreinteTraitee, m.empreinte);
    assert.equal(e.empreinteEnCours, null);
    const a = alertes(m);
    assert.equal(a.length, 2);
    assert.match(a[1] as string, new RegExp(`^commit : ${sha.slice(0, 12)}$`, 'm'));
    assert.match(a[1] as string, /^code : publie$/m);
  });

  it('commit déjà mis en ligne par un autre déploiement (égal ou descendant) : deja_en_ligne, aucun déploiement', async () => {
    const m = monde({ marqueurActif: true });
    const sha = m.shaOrigine();
    semerPousse(m, sha);
    const egal = scripter(m, { courant: sha });
    const r = await passer(m, egal.deps);
    assert.equal(r.code, 'deja_en_ligne', JSON.stringify(r));
    assert.equal(egal.suivi.deployer.length, 0);
    assert.equal(lireEtatAuto(m.dossier).phase, 'repos');
    noter(m);

    const m2 = monde({ marqueurActif: true });
    semerPousse(m2, m2.shaOrigine());
    const descendant = m2.commitOrigine('docs/suite.md', 'suite\n', 'docs: suite');
    const s2 = scripter(m2, { courant: descendant });
    const r2 = await passer(m2, s2.deps);
    assert.equal(r2.code, 'deja_en_ligne', JSON.stringify(r2));
    assert.equal(s2.suivi.deployer.length, 0);
    assert.equal(lireEtatAuto(m2.dossier).empreinteTraitee, m2.empreinte);
  });

  it('reprise sans marqueur (mode à blanc) ou pendant un gel : rien n\'est déployé, phase inchangée, alerte dédupliquée', async () => {
    for (const [o, code] of [
      [{ marqueurActif: false }, 'reprise_a_blanc'],
      [{ marqueurActif: true, maintenant: '2027-04-18T09:00:00+02:00' }, 'gel'],
    ] as const) {
      const m = monde(o);
      semerPousse(m, m.shaOrigine());
      const { deps, suivi } = scripter(m);
      assert.equal((await passer(m, deps)).code, code);
      assert.equal((await passer(m, deps)).code, code);
      assert.equal(suivi.deployer.length, 0);
      assert.equal(suivi.etat, 0, 'aucun appel à deploy-auto');
      assert.equal(lireEtatAuto(m.dossier).phase, 'pousse_non_deploye');
      assert.equal(alertes(m).length, 1);
      noter(m);
    }
  });

  it('commit à reprendre absent de l\'historique d\'origin/main : deploiement_refuse et retenu', async () => {
    const m = monde({ marqueurActif: true });
    semerPousse(m, 'f'.repeat(40));
    const { deps, suivi } = scripter(m);
    const r = await passer(m, deps);
    assert.equal(r.code, 'deploiement_refuse');
    assert.equal(lireEtatAuto(m.dossier).phase, 'retenu');
    assert.equal(suivi.deployer.length, 0);
  });

  it('sortie illisible de deploy-auto : deploiement_refuse, phase inchangée', async () => {
    const m = monde({ marqueurActif: true });
    semerPousse(m, m.shaOrigine());
    const { deps } = scripter(m, { courant: parent(m), deployer: [['du texte quelconque', 'resultat=inconnu_au_catalogue']] });
    const r = await passer(m, deps);
    assert.equal(r.code, 'deploiement_refuse');
    assert.equal(lireEtatAuto(m.dossier).phase, 'pousse_non_deploye');
  });
});

describe('intention de poussée et état sous verrou (WR-09)', () => {
  it('l\'intention poussee_en_cours est écrite avec le sha avant la poussée', async () => {
    const m = avecPersonne({ marqueurActif: true });
    const vu: { phase: string; sha: string | null }[] = [];
    const base = m.deps.executer;
    const { deps } = scripter(m, {}, {
      executer: (c, a, o) => {
        if (c === 'git' && a.includes('push')) {
          const e = lireEtatAuto(m.dossier);
          vu.push({ phase: e.phase, sha: e.sha });
        }
        return base(c, a, o);
      },
    });
    const r = await passer(m, deps);
    assert.equal(r.code, 'publie', JSON.stringify(r));
    assert.equal(vu.length, 1);
    assert.equal(vu[0]?.phase, 'poussee_en_cours');
    assert.equal(vu[0]?.sha, r.sha);
  });

  it('arrêt brutal après une poussée réussie : le passage suivant reprend comme pousse_non_deploye et publie', async () => {
    const m = monde({ marqueurActif: true });
    const sha = m.shaOrigine();
    ecrireEtatAuto(m.dossier, { ...ETAT_AUTO_VIDE, phase: 'poussee_en_cours', sha, empreinteEnCours: m.empreinte, fiches: ['jeanne-duval'], comptes: '1 entrée' });
    const { deps, suivi } = scripter(m, { courant: parent(m) });
    const r = await passer(m, deps);
    assert.equal(r.code, 'publie', JSON.stringify(r));
    assert.equal(suivi.deployer.length, 1);
    assert.equal(suivi.deployer[0]?.sha, sha);
    assert.equal(suivi.deployer[0]?.phase, 'pousse_non_deploye', 'intention résolue et écrite avant le déploiement');
    assert.equal(lireEtatAuto(m.dossier).empreinteTraitee, m.empreinte);
  });

  it('intention non suivie d\'effet (commit absent d\'origin/main) : nettoyée, passage normal, rien déployé', async () => {
    const m = monde({ marqueurActif: true });
    ecrireEtatAuto(m.dossier, { ...ETAT_AUTO_VIDE, phase: 'poussee_en_cours', sha: 'f'.repeat(40), empreinteEnCours: m.empreinte });
    const { deps, suivi } = scripter(m);
    const r = await passer(m, deps);
    assert.equal(r.code, 'rien_a_faire', JSON.stringify(r));
    assert.equal(suivi.deployer.length, 0);
    const e = lireEtatAuto(m.dossier);
    assert.equal(e.phase, 'repos');
    assert.equal(e.sha, null);
    assert.equal(e.empreinteEnCours, null);
  });

  it('poussée en échec ambigu (réseau) : intention gardée, résolue au passage suivant qui publie', async () => {
    const m = avecPersonne({ marqueurActif: true });
    const s1 = scripter(m, {}, { executer: poussee(m, 128, 'fatal: Could not resolve host: exemple.invalid') });
    const r1 = await passer(m, s1.deps);
    assert.equal(r1.code, 'hors_ligne', JSON.stringify(r1));
    assert.equal(lireEtatAuto(m.dossier).phase, 'poussee_en_cours');
    const s2 = scripter(m);
    const r2 = await passer(m, s2.deps);
    assert.equal(r2.code, 'publie', JSON.stringify(r2));
    assert.equal(s2.suivi.deployer.length, 1);
  });

  it('passage bloqué par le verrou : etat-auto.json n\'est jamais réécrit', async () => {
    const m = monde({ marqueurActif: true });
    semerPousse(m, m.shaOrigine());
    const avant = readFileSync(cheminEtatAuto(m.dossier), 'utf8');
    const verrou = dossierVerrou(m.dossier);
    mkdirSync(verrou, { recursive: true });
    writeFileSync(path.join(verrou, 'pid'), `${process.pid}\n`);
    for (let i = 0; i < 3; i++) assert.equal((await passer(m)).code, 'verrou_pris');
    assert.equal(readFileSync(cheminEtatAuto(m.dossier), 'utf8'), avant, 'état du détenteur intact');
    writeFileSync(cheminsAuto(m.home, m.dossier).desactive, 'stop\n');
    assert.equal((await passer(m)).code, 'desactive');
    assert.equal(readFileSync(cheminEtatAuto(m.dossier), 'utf8'), avant, 'interrupteur sous verrou tenu : aucune écriture');
    rmSync(verrou, { recursive: true, force: true });
  });
});

describe('--reprendre fait retraiter le jeu courant (CR-02)', () => {
  it('à blanc, puis marqueur auto-actif, puis --reprendre : publié', async () => {
    const m = avecPersonne();
    const avant = m.shaOrigine();
    const { deps, suivi } = scripter(m);
    const r1 = await passer(m, deps);
    assert.equal(r1.code, 'pret_a_blanc', JSON.stringify(r1));
    assert.equal(lireEtatAuto(m.dossier).empreinteTraitee, m.empreinte);
    writeFileSync(cheminsAuto(m.home, m.dossier).actif, 'actif\n', { mode: 0o600 });
    const r2 = await passer(m, deps);
    assert.equal(r2.code, 'rien_a_faire', 'sans --reprendre, le jeu vu à blanc reste traité');
    const r3 = await passer(m, deps, { reprendre: true });
    assert.equal(r3.code, 'publie', JSON.stringify(r3));
    assert.notEqual(m.shaOrigine(), avant);
    assert.equal(suivi.deployer.length, 1);
    const e = lireEtatAuto(m.dossier);
    assert.equal(e.phase, 'repos');
    assert.equal(e.empreinteTraitee, m.empreinte);
  });

  it('arrêt définitif (doute des agents) puis --reprendre : le jeu est retraité', async () => {
    // Statut puis constat de programme non concluants : arrêt doute_agent sur le constat (le doute sur le statut seul
    // n'est plus qu'une réserve depuis le 2026-12-01) ; à la reprise, tout est confirmé.
    const m = avecPersonne({ scenariosClaude: [{ stdout: sortieAgent('insuffisant', '') }, { stdout: sortieAgent('insuffisant', '') }, CONFIRME] });
    const r1 = await passer(m);
    assert.equal(r1.code, 'doute_agent', JSON.stringify(r1));
    assert.equal((await passer(m)).code, 'rien_a_faire', 'arrêt définitif : jeu traité');
    const r3 = await passer(m, m.deps, { reprendre: true });
    assert.equal(r3.code, 'pret_a_blanc', JSON.stringify(r3));
    assert.equal(alertes(m).length, 2, 'doute_agent puis pret_a_blanc');
  });

  it('commit poussé non déployé : --reprendre laisse passer la reprise de mise en ligne d\'abord', async () => {
    const m = monde({ marqueurActif: true });
    const sha = m.shaOrigine();
    semerPousse(m, sha);
    const { deps, suivi } = scripter(m, { courant: parent(m) });
    const r = await passer(m, deps, { reprendre: true });
    assert.equal(r.code, 'publie', JSON.stringify(r));
    assert.equal(suivi.deployer.length, 1);
    assert.equal(suivi.deployer[0]?.sha, sha, 'le commit en attente est celui qui est mis en ligne');
    assert.equal(lireEtatAuto(m.dossier).empreinteTraitee, m.empreinte);
  });
});

describe('désistement sans arrêt (décision d’Erwan du 2026-12-01)', () => {
  it('passage à blanc puis publié : réserve du motif dans les deux alertes, sans nom ni citation, gardée dans l’état', async () => {
    const DETAIL = 'Essai Fictif retire sa candidature pour soutenir une autre candidature fictive.';
    const m = monde({
      modifierAmont: (j) => {
        const c = lignePersonneFictive(j);
        c.statut = 'renonce';
        c.source = { titre: 'Titre', url: URL_S, date: '2026-11-18' };
        c.statut_detail = DETAIL;
      },
      // Passage à blanc : statut confirmé, motif insuffisant (défaut) ; reprise : de même.
      scenariosClaude: [CONFIRME, CONFIRME, { stdout: sortieMotif('insuffisant', '') }, CONFIRME, CONFIRME, { stdout: sortieMotif('insuffisant', '') }],
    });
    const { deps, suivi } = scripter(m);
    const r1 = await passer(m, deps);
    assert.equal(r1.code, 'pret_a_blanc', JSON.stringify(r1));
    writeFileSync(cheminsAuto(m.home, m.dossier).actif, 'actif\n', { mode: 0o600 });
    const r2 = await passer(m, deps, { reprendre: true });
    assert.equal(r2.code, 'publie', JSON.stringify(r2));
    assert.equal(suivi.deployer.length, 1);
    const a = alertes(m);
    assert.equal(a.length, 2);
    assert.match(a[0] as string, /^code : pret_a_blanc$/m);
    assert.match(a[1] as string, /^code : publie$/m);
    for (const t of a) {
      assert.match(t, /^réserve : motif essai-fictif retrait \(défaut\)$/m);
      assert.doesNotMatch(t, /Essai Fictif|retire sa candidature|Cette page officielle/);
    }
    assert.deepEqual(lireEtatAuto(m.dossier).reserves, [{ genre: 'motif', fiche: 'essai-fictif', motif: 'retrait', origine: 'defaut' }]);
  });
});

describe('contrat de la ligne resultat= de deploy:auto (CR-01)', () => {
  const SHA12 = '0123456789ab';
  it('raisonDeploiement : deux dernières lignes avant resultat=, jeton masqué, 300 caractères au plus', () => {
    assert.equal(raisonDeploiement('a\nreçu de ci:local : absent ; rien n\'est déployé\nresultat=deploiement_refuse\n'), "a / reçu de ci:local : absent ; rien n'est déployé");
    assert.equal(raisonDeploiement('resultat=hors_ligne\n'), '');
    assert.ok(!raisonDeploiement('clé sk-ant-abc123_XYZ\nresultat=x').includes('sk-ant'));
    assert.equal(raisonDeploiement(`${'x'.repeat(500)}\nresultat=x`).length, 300);
  });

  it('lireResultat lit le format réel, avec ou sans suffixe sha, et refuse le reste', () => {
    assert.equal(lireResultat(`resultat=publie sha=${SHA12}\n`, 0), 'publie');
    assert.equal(lireResultat('resultat=etat_lu\n', 0), 'deploiement_refuse', 'etat_lu n\'est pas une issue de déploiement');
    assert.equal(lireResultat('resultat=hors_ligne\n', 9), 'hors_ligne');
    assert.equal(lireResultat(`du texte\nresultat=hors_ligne sha=${SHA12}\nresultat=smoke_echec_retour_ko sha=${SHA12}\n`, 5), 'smoke_echec_retour_ko', 'la dernière ligne compte');
    assert.equal(lireResultat(`resultat=smoke_echec_retour_ok sha=${SHA12}`, 4), 'smoke_echec_retour_ok');
    assert.equal(lireResultat(`resultat=publie sha=${SHA12} reste`, 0), 'deploiement_refuse', 'texte après le sha');
    assert.equal(lireResultat('resultat=publie sha=0123', 0), 'deploiement_refuse', 'sha tronqué');
    assert.equal(lireResultat(`  resultat=publie sha=${SHA12}`, 0), 'deploiement_refuse', 'ligne non ancrée');
    assert.equal(lireResultat(`resultat=publie sha=${SHA12}`, 1), 'deploiement_refuse', 'succès annoncé avec un code de sortie d\'échec');
    assert.equal(lireResultat(`resultat=smoke_echec_retour_ko sha=${SHA12}`, 0), 'smoke_echec_retour_ko', 'un échec annoncé est toujours cru');
  });

  const cas: [string, string, 'repos' | 'retenu', 0 | 3][] = [
    [`resultat=publie sha=${SHA12}`, 'publie', 'repos', 0],
    [`resultat=smoke_echec_retour_ko sha=${SHA12}`, 'smoke_echec_retour_ko', 'retenu', 3],
    [`resultat=smoke_echec_retour_ok sha=${SHA12}`, 'smoke_echec_retour_ok', 'retenu', 3],
  ];
  for (const [ligne, code, phase, sortie] of cas) {
    it(`deploy-auto écrit « ${ligne.replace(SHA12, '<12>')} » : ${code}, phase ${phase}, alerte au libellé de ${code}`, async () => {
      const m = monde({ marqueurActif: true });
      const sha = m.shaOrigine();
      semerPousse(m, sha);
      const { deps, suivi } = scripter(m, { courant: parent(m), deployer: [['déploiement en cours', ligne.replace(SHA12, sha.slice(0, 12))]] });
      const r = await passer(m, deps);
      assert.equal(r.code, code, JSON.stringify(r));
      assert.equal(r.sortie, sortie);
      assert.equal(lireEtatAuto(m.dossier).phase, phase);
      assert.equal(suivi.deployer.length, 1);
      const a = alertes(m);
      assert.equal(a.length, 1);
      assert.equal((a[0] as string).split('\n')[0], `Mise à jour autonome : ${LIBELLES[code as CodeAuto]}`);
      assert.match(a[0] as string, new RegExp(`^code : ${code}$`, 'm'));
      if (phase === 'retenu') {
        // Aucune nouvelle tentative au passage suivant : la version cassée n'est jamais tenue pour publiée.
        const r2 = await passer(m, deps);
        assert.notEqual(r2.code, 'deja_en_ligne');
        assert.equal(suivi.deployer.length, 1);
        assert.equal(lireEtatAuto(m.dossier).empreinteTraitee, null, 'le jeu n\'est pas marqué traité');
      }
    });
  }
});

describe('ci:local : délai dépassé et nouvel essai (quick 261203-0kr)', () => {
  const lancementsCi = (m: MondeAuto): { delaiMs?: number; isole?: boolean }[] => m.appels().filter((a) => (a.args[0] ?? '').endsWith('scripts/ci-local.ts'));

  it('délai dépassé puis vert : publié, deux lancements isolés (105 puis 120 min)', async () => {
    const m = avecPersonne({ marqueurActif: true, ciLocal: ['delai', 'vert'] });
    const avant = m.shaOrigine();
    const { deps } = scripter(m);
    const r = await passer(m, deps);
    assert.equal(r.code, 'publie', JSON.stringify(r));
    assert.notEqual(m.shaOrigine(), avant);
    assert.deepEqual(lancementsCi(m).map((a) => [a.delaiMs, a.isole]), [[DELAI_CI_MS, true], [DELAI_CI_REESSAI_MS, true]]);
  });

  it('délai dépassé deux fois : ci_inachevee transitoire (sortie 3, jeu non marqué traité), puis le passage suivant publie', async () => {
    const m = avecPersonne({ marqueurActif: true, ciLocal: ['delai', 'delai', 'vert'] });
    const avant = m.shaOrigine();
    const { deps } = scripter(m);
    const r = await passer(m, deps);
    assert.equal(r.code, 'ci_inachevee', JSON.stringify(r));
    assert.equal(r.sortie, 3);
    assert.equal(m.shaOrigine(), avant, 'rien poussé');
    assert.notEqual(lireEtatAuto(m.dossier).empreinteTraitee, m.empreinte, 'jeu non marqué traité');
    const a = alertes(m);
    assert.equal(a.length, 1);
    assert.equal((a[0] as string).split('\n')[0], `Mise à jour autonome : ${LIBELLES.ci_inachevee}`);
    noter(m);
    const r2 = await passer(m, deps);
    assert.equal(r2.code, 'publie', JSON.stringify(r2));
    assert.notEqual(m.shaOrigine(), avant);
    assert.equal(lancementsCi(m).length, 3);
  });

  it('vraie étape rouge : ci_rouge définitif, jeu marqué traité, un seul lancement', async () => {
    const m = avecPersonne({ marqueurActif: true, ciLocal: 'rouge' });
    const { deps } = scripter(m);
    const r = await passer(m, deps);
    assert.equal(r.code, 'ci_rouge', JSON.stringify(r));
    assert.equal(lireEtatAuto(m.dossier).empreinteTraitee, m.empreinte);
    assert.equal(lancementsCi(m).length, 1);
  });
});

/** Journal local de déploiement (mode à blanc) : `sha` en ligne, écrit après la création du monde (copie temporaire). */
function journalEnLigneApres(m: MondeAuto, sha: string): void {
  const j = cheminsLocaux(m.home).journal;
  mkdirSync(path.dirname(j), { recursive: true, mode: 0o700 });
  appendFileSync(j, `${JSON.stringify({ date: '2026-11-19T10:00:00Z', action: 'deployer-auto', cible: 'production', commit: sha, precedent: null, resultat: 'succes', urgence: false })}\n`);
}

/**
 * deploy:auto scripté avec un serveur à état (quick 261203-ch6) : `etat` rend la version en ligne courante ; un
 * `deployer` dont la réponse est `publie` la remplace par le commit déployé.
 */
function serveur(m: MondeAuto, enLigneDepart: string, s: { deployer?: string[][] } = {}, surcharge: Partial<DependancesAuto> = {}): { deps: DependancesAuto; suivi: Suivi; enLigne: () => string } {
  let enLigne = enLigneDepart;
  const base = m.deps.executer;
  const suivi: Suivi = { deployer: [], etat: 0 };
  const choisir = (liste: string[][], n: number): string[] => liste[Math.min(n, liste.length - 1)] as string[];
  const deps: DependancesAuto = {
    ...m.deps,
    ...surcharge,
    executer: (c, a, o) => {
      if ((a[0] ?? '').endsWith('scripts/deploy-auto.ts')) {
        let lignes: string[];
        if (a[1] === 'deployer') {
          const sha = a[2] ?? '';
          suivi.deployer.push({ sha, phase: lireEtatAuto(m.dossier).phase });
          lignes = formatReel(choisir(s.deployer ?? [['resultat=publie']], suivi.deployer.length - 1), sha);
          if (/^resultat=publie(?: |$)/.test(lignes[lignes.length - 1] ?? '')) enLigne = sha;
        } else {
          lignes = [`courant=${enLigne} restreint=oui`, 'resultat=etat_lu'];
          suivi.etat++;
        }
        return { status: statusDe(lignes), stdout: `${lignes.join('\n')}\n`, stderr: '' };
      }
      return surcharge.executer !== undefined ? surcharge.executer(c, a, o) : base(c, a, o);
    },
  };
  return { deps, suivi, enLigne: () => enLigne };
}

describe("mise en ligne de main par l'automate (quick 261203-ch6)", () => {
  const lancementsCi = (m: MondeAuto): AppelMonde[] => m.appels().filter((a) => (a.args[0] ?? '').endsWith('scripts/ci-local.ts'));
  const PAGE = '---\n---\n<p>autre session</p>\n';
  /**
   * Commit d'une autre session qui touche le site (page inventée, copie temporaire seulement). Le dépôt temporaire est
   * d'abord aligné sur l'origine : commitOrigine part de son HEAD, et deux appels ne s'enchaînent pas sans cela.
   */
  const avancerMain = (m: MondeAuto, nom = 'autre-session'): string => {
    git(m.depot, ['fetch', '-q', 'origin']);
    git(m.depot, ['reset', '-q', '--hard', 'origin/main']);
    return m.commitOrigine(`src/pages/${nom}.astro`, PAGE, `feat: page ${nom}`);
  };
  /** Lanceur qui produit un effet une seule fois, au premier lancement de ci:local, puis délègue au faux ci:local. */
  const auPremierCi = (m: MondeAuto, effet: () => void): DependancesAuto['lancer'] => {
    let fait = false;
    return async (l) => {
      if (!fait && (l.args[0] ?? '').endsWith('scripts/ci-local.ts')) {
        fait = true;
        effet();
      }
      return m.deps.lancer(l);
    };
  };

  it('main en avance non déployée, personne nouvelle : ci:local puis mise en ligne de la tête, ensuite le jeu publié sur elle', async () => {
    const m = avecPersonne({ marqueurActif: true });
    const ancien = m.shaOrigine();
    const tete = avancerMain(m);
    const { deps, suivi } = serveur(m, ancien);
    const r = await passer(m, deps);
    assert.equal(r.code, 'publie', JSON.stringify(r));
    assert.equal(r.sortie, 0);
    assert.equal(lancementsCi(m).length, 2, 'un ci:local pour la tête de main, un pour le commit du jeu');
    assert.ok(verifierRecu(m.home, tete).ok, 'reçu de ci:local pour la tête exacte');
    const jeu = m.shaOrigine();
    assert.equal(r.sha, jeu);
    assert.deepEqual(suivi.deployer.map((x) => x.sha), [tete, jeu], 'la tête est mise en ligne avant le commit du jeu');
    assert.equal(git(m.origine, ['rev-parse', 'refs/heads/main^']), tete, 'le commit du jeu part de la tête déployée');
    const a = alertes(m);
    assert.equal(a.length, 2);
    assert.equal((a[0] as string).split('\n')[0], `Mise à jour autonome : ${LIBELLES.main_en_ligne}`);
    assert.match(a[0] as string, /^code : main_en_ligne$/m);
    assert.match(a[0] as string, new RegExp(`^commit : ${tete.slice(0, 12)}$`, 'm'));
    assert.match(a[0] as string, /^mode : publication$/m);
    assert.match(a[1] as string, /^code : publie$/m);
    const e = lireEtatAuto(m.dossier);
    assert.equal(e.mainRefusee, null);
    assert.equal(e.empreinteTraitee, m.empreinte);
    assert.equal(e.phase, 'repos');
    noter(m);
  });

  it('jeu sans rien à faire, ou déjà traité : main mise en ligne quand même, code main_en_ligne ; le passage suivant ne refait rien', async () => {
    const m = monde({ marqueurActif: true });
    const ancien = m.shaOrigine();
    const tete = avancerMain(m);
    const { deps, suivi } = serveur(m, ancien);
    const r = await passer(m, deps);
    assert.equal(r.code, 'main_en_ligne', JSON.stringify(r));
    assert.equal(r.sortie, 0);
    assert.equal(r.sha, tete);
    assert.deepEqual(suivi.deployer.map((x) => x.sha), [tete]);
    assert.equal(alertes(m).length, 1);
    assert.equal(m.shaOrigine(), tete, 'rien poussé par l\'automate');
    assert.equal(lireEtatAuto(m.dossier).empreinteTraitee, m.empreinte);
    noter(m);

    const r2 = await passer(m, deps);
    assert.equal(r2.code, 'rien_a_faire', JSON.stringify(r2));
    assert.equal(lancementsCi(m).length, 1, 'aucun nouveau ci:local');
    assert.equal(suivi.deployer.length, 1);
    assert.equal(alertes(m).length, 1, 'aucune nouvelle alerte');

    const m2 = monde({ marqueurActif: true });
    ecrireEtatAuto(m2.dossier, { ...ETAT_AUTO_VIDE, empreinteTraitee: m2.empreinte });
    const ancien2 = m2.shaOrigine();
    const tete2 = avancerMain(m2);
    const s2 = serveur(m2, ancien2);
    const r3 = await passer(m2, s2.deps);
    assert.equal(r3.code, 'main_en_ligne', JSON.stringify(r3));
    assert.deepEqual(s2.suivi.deployer.map((x) => x.sha), [tete2]);
    assert.equal(m2.fauxClaude.journal().length, 0, 'jeu déjà traité : aucune préparation');
  });

  it('ci:local rouge sur la tête : ci_rouge, rien déployé ni poussé, tête refusée sans relance ; une nouvelle tête est revérifiée', async () => {
    const m = avecPersonne({ marqueurActif: true, ciLocal: ['rouge', 'vert'] });
    const ancien = m.shaOrigine();
    const tete = avancerMain(m);
    const { deps, suivi } = serveur(m, ancien);
    const r = await passer(m, deps);
    assert.equal(r.code, 'ci_rouge', JSON.stringify(r));
    assert.equal(r.sortie, 3);
    assert.equal(suivi.deployer.length, 0);
    assert.equal(m.shaOrigine(), tete, 'rien poussé');
    let e = lireEtatAuto(m.dossier);
    assert.equal(e.mainRefusee, tete);
    assert.equal(e.empreinteTraitee, null, 'jeu non marqué traité');
    assert.equal(alertes(m).length, 1);
    assert.match(alertes(m)[0] as string, new RegExp(`^commit : ${tete.slice(0, 12)}$`, 'm'));
    noter(m);

    const r2 = await passer(m, deps);
    assert.equal(r2.code, 'ci_rouge', JSON.stringify(r2));
    assert.equal(lancementsCi(m).length, 1, 'tête déjà refusée : aucun nouveau ci:local');
    assert.equal(alertes(m).length, 1, 'aucune nouvelle alerte');

    const tete2 = avancerMain(m, 'correctif');
    const r3 = await passer(m, deps);
    assert.equal(r3.code, 'publie', JSON.stringify(r3));
    assert.deepEqual(suivi.deployer.map((x) => x.sha), [tete2, m.shaOrigine()]);
    e = lireEtatAuto(m.dossier);
    assert.equal(e.mainRefusee, null);
    assert.equal(e.empreinteTraitee, m.empreinte);
  });

  it('--reprendre efface la tête refusée : la même tête est revérifiée', async () => {
    const m = monde({ marqueurActif: true, ciLocal: ['rouge', 'vert'] });
    const ancien = m.shaOrigine();
    const tete = avancerMain(m);
    const { deps, suivi } = serveur(m, ancien);
    assert.equal((await passer(m, deps)).code, 'ci_rouge');
    assert.equal(lireEtatAuto(m.dossier).mainRefusee, tete);
    const r = await passer(m, deps, { reprendre: true });
    assert.equal(r.code, 'main_en_ligne', JSON.stringify(r));
    assert.equal(lancementsCi(m).length, 2);
    assert.deepEqual(suivi.deployer.map((x) => x.sha), [tete]);
    assert.equal(lireEtatAuto(m.dossier).mainRefusee, null);
  });

  it('tête qui bouge pendant ci:local : main_a_avance, rien déployé ni poussé ; le passage suivant met la nouvelle tête en ligne', async () => {
    const m = avecPersonne({ marqueurActif: true });
    const ancien = m.shaOrigine();
    const tete = avancerMain(m);
    let pendant = '';
    const { deps, suivi } = serveur(m, ancien, {}, { lancer: auPremierCi(m, () => (pendant = avancerMain(m, 'pendant'))) });
    const r = await passer(m, deps);
    assert.equal(r.code, 'main_a_avance', JSON.stringify(r));
    assert.equal(r.sortie, 3);
    assert.equal(suivi.deployer.length, 0);
    assert.equal(m.shaOrigine(), pendant, 'l\'origine ne porte que le commit ajouté');
    assert.equal(git(m.origine, ['rev-parse', 'refs/heads/main^']), tete, 'rien poussé par l\'automate');
    assert.ok(m.journal.some((l) => l.includes('main a avancé pendant la vérification de sa tête')));
    assert.equal(lireEtatAuto(m.dossier).empreinteTraitee, null);
    noter(m);

    const r2 = await passer(m, deps);
    assert.equal(r2.code, 'publie', JSON.stringify(r2));
    assert.deepEqual(suivi.deployer.map((x) => x.sha), [pendant, m.shaOrigine()]);
    assert.equal(git(m.origine, ['rev-parse', 'refs/heads/main^']), pendant);
  });

  it('pousse_non_deploye prioritaire : reprise du commit de l\'automate seul, la tête de main au passage suivant', async () => {
    const m = monde({ marqueurActif: true });
    const shaAutomate = m.shaOrigine();
    semerPousse(m, shaAutomate);
    const tete = avancerMain(m);
    const { deps, suivi } = serveur(m, parent(m));
    const r = await passer(m, deps);
    assert.equal(r.code, 'publie', JSON.stringify(r));
    assert.deepEqual(suivi.deployer.map((x) => x.sha), [shaAutomate]);
    assert.equal(lancementsCi(m).length, 0);
    assert.ok(!alertes(m).some((t) => /^code : main_en_ligne$/m.test(t)));

    const r2 = await passer(m, deps);
    assert.equal(r2.code, 'main_en_ligne', JSON.stringify(r2));
    assert.deepEqual(suivi.deployer.map((x) => x.sha), [shaAutomate, tete]);
  });

  it('gel : rien pour main ; gel qui commence pendant ci:local de main : gel, rien déployé ni poussé', async () => {
    const m = avecPersonne({ marqueurActif: true, maintenant: '2027-04-18T09:00:00+02:00' });
    const ancien = m.shaOrigine();
    const tete = avancerMain(m);
    const { deps, suivi } = serveur(m, ancien);
    const r = await passer(m, deps);
    assert.equal(r.code, 'gel', JSON.stringify(r));
    assert.equal(suivi.deployer.length, 0);
    assert.equal(suivi.etat, 0, 'aucun deploy-auto en mode publication');
    assert.equal(lancementsCi(m).length, 1, 'seul le ci:local du jeu (à blanc)');
    assert.equal(m.shaOrigine(), tete);

    const m2 = avecPersonne({ marqueurActif: true });
    const ancien2 = m2.shaOrigine();
    const tete2 = avancerMain(m2);
    let t = new Date('2026-12-09T09:00:00+01:00');
    const s2 = serveur(m2, ancien2, {}, { maintenant: () => t, lancer: auPremierCi(m2, () => (t = new Date('2027-04-18T09:00:00+02:00'))) });
    const r2 = await passer(m2, s2.deps);
    assert.equal(r2.code, 'gel', JSON.stringify(r2));
    assert.equal(r2.sortie, 3);
    assert.equal(s2.suivi.deployer.length, 0);
    assert.equal(m2.shaOrigine(), tete2, 'rien poussé');
    noter(m2);
  });

  it('à blanc : main en avance, rien mis en ligne, un seul ci:local (le jeu), le journal le dit', async () => {
    const m = avecPersonne();
    journalEnLigneApres(m, m.shaOrigine());
    avancerMain(m);
    const r = await passer(m);
    assert.equal(r.code, 'pret_a_blanc', JSON.stringify(r));
    assert.equal(lancementsCi(m).length, 1);
    assert.equal(nbAppelsDeploy(m), 0);
    assert.ok(m.journal.some((l) => l.includes("l'automate la mettrait en ligne avant le jeu")));
  });

  it('déploiement de main en échec : fumée, retenu sans nouvel essai ; refus, repos puis mise en ligne au passage suivant', async () => {
    const m = avecPersonne({ marqueurActif: true });
    const ancien = m.shaOrigine();
    const tete = avancerMain(m);
    const { deps, suivi } = serveur(m, ancien, { deployer: [['resultat=smoke_echec_retour_ok']] });
    const r = await passer(m, deps);
    assert.equal(r.code, 'smoke_echec_retour_ok', JSON.stringify(r));
    assert.equal(r.sortie, 3);
    let e = lireEtatAuto(m.dossier);
    assert.equal(e.phase, 'retenu');
    assert.equal(e.sha, tete);
    assert.equal(e.empreinteTraitee, null);
    assert.equal(m.shaOrigine(), tete, 'rien poussé');
    noter(m);
    const r2 = await passer(m, deps);
    assert.equal(r2.code, 'smoke_echec_retour_ok');
    assert.equal(suivi.deployer.length, 1, 'retenu : aucun nouvel essai');

    const m2 = avecPersonne({ marqueurActif: true });
    const ancien2 = m2.shaOrigine();
    const tete2 = avancerMain(m2);
    const s2 = serveur(m2, ancien2, { deployer: [['resultat=deploiement_refuse'], ['resultat=publie']] });
    const r3 = await passer(m2, s2.deps);
    assert.equal(r3.code, 'deploiement_refuse', JSON.stringify(r3));
    assert.equal(r3.sortie, 3);
    e = lireEtatAuto(m2.dossier);
    assert.equal(e.phase, 'repos');
    assert.equal(e.empreinteTraitee, null);
    assert.equal(m2.shaOrigine(), tete2, 'rien poussé');
    noter(m2);
    const r4 = await passer(m2, s2.deps);
    assert.equal(r4.code, 'publie', JSON.stringify(r4));
    assert.deepEqual(s2.suivi.deployer.map((x) => x.sha), [tete2, tete2, m2.shaOrigine()]);
    assert.equal(git(m2.origine, ['rev-parse', 'refs/heads/main^']), tete2);
  });

  it('version en ligne inconnue (courant=aucun) en publication : main_non_deploye, ni ci:local ni déploiement', async () => {
    const m = avecPersonne({ marqueurActif: true });
    const { deps, suivi } = scripter(m, { etat: [['courant=aucun restreint=oui', 'resultat=etat_lu']] });
    const r = await passer(m, deps);
    assert.equal(r.code, 'main_non_deploye', JSON.stringify(r));
    assert.equal(r.sortie, 3);
    assert.equal(lancementsCi(m).length, 0);
    assert.equal(suivi.deployer.length, 0);
    assert.equal(lireEtatAuto(m.dossier).empreinteTraitee, null);
    noter(m);
  });
});

describe('table des codes après commit et garde-fous du code', () => {
  it('les résultats de deploy:auto (hors etat_lu) sont tous traduits, vers des codes connus', () => {
    for (const r of RESULTATS_DEPLOIEMENT_AUTO.filter((x) => x !== 'etat_lu')) {
      const s = SUITE_DEPLOIEMENT[r];
      assert.ok(s !== undefined, `résultat ${r} traduit`);
      assert.ok([...CODES_ISSUE, ...CODES_ARRET].includes(s.code as never), `code ${s.code} connu`);
    }
    for (const r of ['smoke_echec_retour_ok', 'smoke_echec_retour_ko', 'serveur_non_restreint']) assert.equal(SUITE_DEPLOIEMENT[r]?.phase, 'retenu');
  });

  it('chaque code possible après le commit a donné une alerte au libellé fixe', () => {
    const codes: CodeAuto[] = ['main_a_avance', 'push_echec', 'hors_ligne', 'config_absente', 'gel', 'serveur_non_restreint', 'deploiement_refuse', 'smoke_echec_retour_ok', 'smoke_echec_retour_ko', 'verrou_pris', 'ci_inachevee', 'main_en_ligne'];
    for (const code of codes) {
      const t = vues.get(code);
      assert.ok(t !== undefined, `alerte observée pour ${code}`);
      assert.equal((t as string).split('\n')[0], `Mise à jour autonome : ${LIBELLES[code]}`);
      assert.match(t as string, new RegExp(`^code : ${code}$`, 'm'));
    }
  });

  it('auto.ts : ni ping Healthchecks, ni force, ni rebase, état pousse_non_deploye avant le déploiement', () => {
    const src = readFileSync(path.join(REPO_ROOT, 'scripts', 'lib', 'veille', 'auto.ts'), 'utf8');
    assert.doesNotMatch(src, /pingHealthchecks\(/);
    assert.doesNotMatch(src, /'--force'|rebase/);
    const iEtat = src.indexOf("p.etat.phase = 'pousse_non_deploye'");
    const iDeploy = src.indexOf('return await deployer(p, prep.sha)');
    assert.ok(iEtat > 0 && iDeploy > iEtat);
    assert.ok(existsSync(path.join(REPO_ROOT, 'scripts', 'deploy-auto.ts')));
  });
});

describe('ci:local sortie 3 (quick 261203-jlz)', () => {
  const lancementsCi = (m: MondeAuto): AppelMonde[] => m.appels().filter((a) => (a.args[0] ?? '').endsWith('scripts/ci-local.ts'));

  it('sortie 3 puis vert : publié, deux lancements isolés (105 puis 120 min)', async () => {
    const m = avecPersonne({ marqueurActif: true, ciLocal: ['delai_etape', 'vert'] });
    const avant = m.shaOrigine();
    const { deps } = scripter(m);
    const r = await passer(m, deps);
    assert.equal(r.code, 'publie', JSON.stringify(r));
    assert.notEqual(m.shaOrigine(), avant);
    assert.deepEqual(lancementsCi(m).map((a) => [a.delaiMs, a.isole]), [[DELAI_CI_MS, true], [DELAI_CI_REESSAI_MS, true]]);
  });

  it('sortie 3 deux fois : ci_inachevee transitoire (sortie 3, rien poussé, jeu non marqué traité), puis le passage suivant publie', async () => {
    const m = avecPersonne({ marqueurActif: true, ciLocal: ['delai_etape', 'delai_etape', 'vert'] });
    const avant = m.shaOrigine();
    const { deps } = scripter(m);
    const r = await passer(m, deps);
    assert.equal(r.code, 'ci_inachevee', JSON.stringify(r));
    assert.equal(r.sortie, 3);
    assert.equal(m.shaOrigine(), avant, 'rien poussé');
    assert.notEqual(lireEtatAuto(m.dossier).empreinteTraitee, m.empreinte, 'jeu non marqué traité');
    const a = alertes(m);
    assert.equal(a.length, 1);
    assert.equal((a[0] as string).split('\n')[0], `Mise à jour autonome : ${LIBELLES.ci_inachevee}`);
    noter(m);
    const r2 = await passer(m, deps);
    assert.equal(r2.code, 'publie', JSON.stringify(r2));
    assert.notEqual(m.shaOrigine(), avant);
    assert.equal(lancementsCi(m).length, 3);
  });

  it('sortie 3 puis vraie étape rouge : ci_rouge', async () => {
    const m = avecPersonne({ marqueurActif: true, ciLocal: ['delai_etape', 'rouge'] });
    const { deps } = scripter(m);
    const r = await passer(m, deps);
    assert.equal(r.code, 'ci_rouge', JSON.stringify(r));
    assert.equal(lancementsCi(m).length, 2);
  });

  it('mise en ligne de main : sortie 3 deux fois sur la tête donne ci_inachevee, tête jamais refusée (mainRefusee reste null)', async () => {
    const m = avecPersonne({ marqueurActif: true, ciLocal: ['delai_etape', 'delai_etape', 'vert'] });
    const ancien = m.shaOrigine();
    git(m.depot, ['fetch', '-q', 'origin']);
    git(m.depot, ['reset', '-q', '--hard', 'origin/main']);
    const tete = m.commitOrigine('src/pages/autre-session-jlz.astro', '---\n---\n<p>autre session</p>\n', 'feat: page autre session');
    const { deps, suivi } = serveur(m, ancien);
    const r = await passer(m, deps);
    assert.equal(r.code, 'ci_inachevee', JSON.stringify(r));
    assert.equal(r.sortie, 3);
    assert.equal(suivi.deployer.length, 0, 'rien mis en ligne');
    assert.equal(m.shaOrigine(), tete, 'rien poussé');
    assert.equal(lireEtatAuto(m.dossier).mainRefusee, null);
    assert.equal(lancementsCi(m).length, 2);
  });
});

describe('sous-commande de la préparation tuée par son délai (quick 261203-jlz)', () => {
  it('controle_inacheve transitoire : rien poussé, jeu non marqué traité, alerte ; le passage suivant publie', async () => {
    const m = avecPersonne({ marqueurActif: true, delais: { ...DELAIS_MONDE, validationMs: 1 } });
    const avant = m.shaOrigine();
    const { deps } = scripter(m);
    const r = await passer(m, deps);
    assert.equal(r.code, 'controle_inacheve', JSON.stringify(r));
    assert.equal(r.sortie, 3);
    assert.equal(m.shaOrigine(), avant, 'rien poussé');
    assert.notEqual(lireEtatAuto(m.dossier).empreinteTraitee, m.empreinte, 'jeu non marqué traité');
    const a = alertes(m);
    assert.equal(a.length, 1);
    assert.equal((a[0] as string).split('\n')[0], `Mise à jour autonome : ${LIBELLES.controle_inacheve}`);
    noter(m);
    const r2 = await passer(m, { ...deps, delais: DELAIS_MONDE });
    assert.equal(r2.code, 'publie', JSON.stringify(r2));
    assert.notEqual(m.shaOrigine(), avant);
  });
});

// Quick 261208-gbf : reprise des brouillons de l'automate. Personne fictive `essai-fictif` seulement ; le brouillon est
// posé sur l'origine par un commit d'identité IDENTITE_AUTOMATE au sujet d'import (fixture), jeu déjà traité.
describe('reprise des brouillons de l’automate (quick 261208-gbf)', () => {
  const CHEMIN = `src/content/candidats/${FICHE_FICTIVE}.yaml`;
  const TEXTES_R: Record<string, TexteSource> = { ...TEXTES, [URL_FICTIVE]: texte(URL_FICTIVE) };
  const REFUS = { stdout: sortieAgent('insuffisant', '') };
  const lancementsCi = (m: MondeAuto): AppelMonde[] => m.appels().filter((a) => (a.args[0] ?? '').endsWith('scripts/ci-local.ts'));
  const aligner = (m: MondeAuto): void => {
    git(m.depot, ['fetch', '-q', 'origin']);
    git(m.depot, ['reset', '-q', '--hard', 'origin/main']);
  };
  /** Statut relu de la fiche fictive remis en brouillon par un commit (automate par défaut) sur l'origine. */
  const brouillon = (m: MondeAuto, auteur: { nom: string; email: string } = IDENTITE_AUTOMATE): string => {
    aligner(m);
    const avant = readFileSync(path.join(m.depot, CHEMIN), 'utf8');
    const apres = avant.replace(/^ {4}statut_relecture: relu\n {4}relecteur: .*\n {4}date_relecture: .*\n/m, '    statut_relecture: brouillon\n');
    assert.notEqual(apres, avant, 'fixture : statut relu trouvé');
    return m.commitOrigineFichiers({ [CHEMIN]: apres }, `${SUJET_IMPORT_AUTO}, jeu data.gouv du 2026-11-20 (essai)`, auteur);
  };
  const preparer = (o: OptionsMonde = {}, jeuTraite = true): MondeAuto => {
    const m = monde({ textes: TEXTES_R, marqueurActif: true, ...o });
    if (jeuTraite) ecrireEtatAuto(m.dossier, { ...ETAT_AUTO_VIDE, empreinteTraitee: m.empreinte });
    return m;
  };
  /** Garde : aucune personne réelle dans les prompts (le cas réel n'est jamais traité par ces tests). */
  const sansPersonneReelle = (m: MondeAuto): void => {
    for (const e of m.fauxClaude.entrees()) assert.doesNotMatch(e, /Chev\u00e9/);
  };
  const tentatives = (m: MondeAuto): number[] => lireEtatAuto(m.dossier).reprisesBrouillons.filter((x) => x.fiche === FICHE_FICTIVE).map((x) => x.tentatives);

  it('confirmé par les deux agents : un commit de l’automate, relu par l’agent, publié ; compteurs vides', async () => {
    const m = preparer();
    brouillon(m);
    const { deps, suivi } = scripter(m);
    const r = await passer(m, deps);
    assert.equal(r.code, 'publie', JSON.stringify(r));
    assert.equal(r.sortie, 0);
    assert.equal(lancementsCi(m).length, 1);
    assert.equal(m.fauxClaude.journal().length, 2, 'deux agents');
    const tete = m.shaOrigine();
    assert.equal(r.sha, tete);
    assert.deepEqual(suivi.deployer.map((x) => x.sha), [tete]);
    assert.equal(git(m.origine, ['log', '-1', '--format=%ae']), IDENTITE_AUTOMATE.email);
    assert.equal(git(m.origine, ['log', '-1', '--format=%s']), SUJET_REPRISE);
    const fiche = git(m.origine, ['show', `main:${CHEMIN}`]);
    assert.match(fiche, /^ {4}statut_relecture: relu$/m);
    assert.match(fiche, /^ {4}relecteur: l'agent d'IA Claude$/m);
    const ajouts = git(m.origine, ['diff', 'main^', 'main', '--', 'relecture/journal.jsonl']).split('\n').filter((l) => l.startsWith('+{'));
    assert.equal(ajouts.length, 1);
    assert.match(ajouts[0] as string, /"cible":"statut:essai-fictif"/);
    assert.deepEqual(git(m.origine, ['diff', '--name-only', 'main^', 'main']).split('\n').sort(), ['relecture/journal.jsonl', CHEMIN]);
    const e = lireEtatAuto(m.dossier);
    assert.deepEqual(e.reprisesBrouillons, []);
    assert.equal(e.empreinteTraitee, m.empreinte);
    const a = alertes(m);
    assert.equal(a.length, 1);
    assert.match(a[0] as string, /^code : publie$/m);
    assert.doesNotMatch(a[0] as string, /Fictif|Cette page officielle/);
    sansPersonneReelle(m);
  });

  it('trois refus sur trois passages : compteur 1, 2, 3, une seule alerte reprise_epuisee, puis plus rien avant --reprendre', async () => {
    const m = preparer({ scenariosClaude: [REFUS] });
    const sha = brouillon(m);
    const { deps } = scripter(m);
    for (const n of [1, 2]) {
      const r = await passer(m, deps);
      assert.equal(r.code, 'rien_a_faire', JSON.stringify(r));
      assert.deepEqual(tentatives(m), [n]);
      assert.equal(alertes(m).length, 0);
    }
    const r3 = await passer(m, deps);
    assert.equal(r3.code, 'reprise_epuisee', JSON.stringify(r3));
    assert.equal(r3.sortie, 0);
    assert.deepEqual(tentatives(m), [3]);
    const a = alertes(m);
    assert.equal(a.length, 1);
    assert.equal((a[0] as string).split('\n')[0], `Mise à jour autonome : ${LIBELLES.reprise_epuisee}`);
    assert.match(a[0] as string, /^réserve : statut non relu essai-fictif \(reprise_epuisee\)$/m);
    assert.doesNotMatch(a[0] as string, /Fictif/);
    // Un refus du premier agent suffit (le second n'est pas appelé) : au moins un appel par passage.
    const appels = m.fauxClaude.journal().length;
    assert.ok(appels >= 3 && appels <= 6, String(appels));
    const r4 = await passer(m, deps);
    assert.equal(r4.code, 'rien_a_faire', JSON.stringify(r4));
    assert.equal(m.fauxClaude.journal().length, appels, 'aucun appel d’agent');
    assert.equal(alertes(m).length, 1, 'aucune nouvelle alerte');
    assert.equal(lancementsCi(m).length, 0);
    assert.equal(m.shaOrigine(), sha, 'aucun commit');
    const r5 = await passer(m, deps, { reprendre: true });
    assert.ok(m.fauxClaude.journal().length > appels, 'agents rappelés après --reprendre');
    assert.deepEqual(tentatives(m), [1], JSON.stringify(r5));
    assert.equal(m.shaOrigine(), sha);
    sansPersonneReelle(m);
  });

  it('brouillon écrit par une autre identité : jamais revu', async () => {
    const m = preparer();
    brouillon(m, IDENTITE_GIT);
    const r = await passer(m, scripter(m).deps);
    assert.equal(r.code, 'rien_a_faire', JSON.stringify(r));
    assert.equal(m.fauxClaude.journal().length, 0);
    assert.deepEqual(lireEtatAuto(m.dossier).reprisesBrouillons, []);
  });

  it('brouillon de l’automate puis commit humain sur le bloc : jamais revu', async () => {
    const m = preparer();
    brouillon(m);
    aligner(m);
    const avant = readFileSync(path.join(m.depot, CHEMIN), 'utf8');
    const apres = avant.replace(/^( {6}date_consultation: )\S+$/m, '$12026-11-12');
    assert.notEqual(apres, avant);
    m.commitOrigineFichiers({ [CHEMIN]: apres }, 'relecture humaine : date de consultation');
    const r = await passer(m, scripter(m).deps);
    assert.equal(r.code, 'rien_a_faire', JSON.stringify(r));
    assert.equal(m.fauxClaude.journal().length, 0);
  });

  it('source inaccessible : aucun agent, rien compté', async () => {
    const m = preparer({ textes: TEXTES });
    brouillon(m);
    const r = await passer(m, scripter(m).deps);
    assert.equal(r.code, 'rien_a_faire', JSON.stringify(r));
    assert.equal(m.fauxClaude.journal().length, 0);
    assert.deepEqual(lireEtatAuto(m.dossier).reprisesBrouillons, []);
  });

  it('à blanc : recensement au journal seulement, aucun agent, aucun commit, aucun compteur', async () => {
    const m = preparer({ marqueurActif: false }, false);
    const sha = brouillon(m);
    const r = await passer(m, scripter(m).deps);
    assert.equal(r.sortie, 0, JSON.stringify(r));
    assert.ok(m.journal.some((l) => /à blanc : 1 brouillon\(s\) de l'automate seraient revus par les agents \(essai-fictif\)/.test(l)), m.journal.join('\n'));
    assert.equal(m.fauxClaude.journal().length, 0);
    assert.equal(m.shaOrigine(), sha);
    assert.deepEqual(lireEtatAuto(m.dossier).reprisesBrouillons, []);
  });

  it('ci:local rouge sur le commit de reprise : ci_rouge, rien poussé, statut épuisé, jeu traité inchangé', async () => {
    const m = preparer({ ciLocal: 'rouge' });
    const sha = brouillon(m);
    const { deps, suivi } = scripter(m);
    const r = await passer(m, deps);
    assert.equal(r.code, 'ci_rouge', JSON.stringify(r));
    assert.equal(r.sortie, 3);
    assert.equal(m.shaOrigine(), sha, 'rien poussé');
    assert.equal(suivi.deployer.length, 0);
    assert.deepEqual(tentatives(m), [3]);
    assert.equal(lireEtatAuto(m.dossier).empreinteTraitee, m.empreinte);
    assert.match(alertes(m)[0] as string, /^code : ci_rouge$/m);
    sansPersonneReelle(m);
  });
});

describe('revue des mesures par les agents (quick 261211-3o6)', () => {
  // Mesures FICTIVES d'essai-fictif seulement ; le filtre du monde (DEC-7) cache les mesures réelles copiées du dépôt.
  const PHRASE_M = 'Nous créerons un guichet unique départemental pour toutes les demandes de logement social.';
  const CONFIRME_M = (cout = 0.01): { stdout: string } => ({ stdout: sortieAgent('confirme', PHRASE_M, cout) });
  const REFUS = { stdout: sortieAgent('insuffisant', '') };
  const ID = `${FICHE_FICTIVE}/guichet-essai`;
  const CHEMIN_M = `src/content/mesures/${ID}.yaml`;
  const lancementsCi = (m: MondeAuto): AppelMonde[] => m.appels().filter((a) => (a.args[0] ?? '').endsWith('scripts/ci-local.ts'));
  const preparer = (o: OptionsMonde = {}, jeuTraite = true): MondeAuto => {
    const m = monde({ textes: TEXTES, marqueurActif: true, ...o });
    if (jeuTraite) ecrireEtatAuto(m.dossier, { ...ETAT_AUTO_VIDE, empreinteTraitee: m.empreinte });
    return m;
  };
  const revues = (m: MondeAuto): number[] => lireEtatAuto(m.dossier).revuesMesures.filter((x) => x.mesure === ID).map((x) => x.tentatives);
  /** Aucun prompt ne porte une personne réelle ; aucune mesure réelle n'est examinée (filtre DEC-7). */
  const sansReel = (m: MondeAuto): void => {
    for (const e of m.fauxClaude.entrees()) {
      assert.doesNotMatch(e, /Kazib|Chevé/);
      if (e.includes('texte cité par le site')) assert.match(e, /^personne : Essai Fictif$/m);
    }
    for (const x of lireEtatAuto(m.dossier).revuesMesures) assert.ok(x.mesure.startsWith(`${FICHE_FICTIVE}/`), x.mesure);
  };

  /** Écrit la valeur du drapeau `revue_mesures_active` dans l'origine du monde (un commit), jamais dans le dépôt réel. */
  const drapeau = (m: MondeAuto, valeur: string): void => {
    git(m.depot, ['fetch', '-q', 'origin']);
    git(m.depot, ['reset', '-q', '--hard', 'origin/main']);
    const texte = readFileSync(path.join(m.depot, 'config/publication.yml'), 'utf8').replace(/^revue_mesures_active: .*$/m, `revue_mesures_active: ${valeur}`);
    m.commitOrigineFichiers({ 'config/publication.yml': texte }, 'test: drapeau de la revue des mesures');
  };

  for (const [nom, valeur] of [
    ['false', 'false'],
    ['illisible', 'peut-etre'],
  ] as const) {
    it(`interrupteur ${nom} : aucune mesure soumise aux agents, aucun coût, aucun commit, une ligne de journal`, async () => {
      const m = preparer({ scenariosClaude: [CONFIRME_M()] });
      ajouterMesuresBrouillonFictives(m, [{ slug: 'guichet-essai', theme: 'sante' }]);
      drapeau(m, valeur);
      const tete = m.shaOrigine();
      const { deps } = scripter(m);
      const r = await passer(m, deps);
      assert.equal(r.code, 'rien_a_faire', JSON.stringify(r));
      assert.equal(m.fauxClaude.journal().length, 0, 'aucun agent appelé');
      assert.equal(m.shaOrigine(), tete, 'aucun commit');
      assert.deepEqual(revues(m), []);
      assert.equal(m.journal.filter((l) => l.includes('revue des mesures désactivée')).length, 1);
    });
  }

  it('une mesure fictive confirmée par les deux agents : un commit de l’automate, relue, publiée', async () => {
    const m = preparer({ scenariosClaude: [CONFIRME_M()] });
    ajouterMesuresBrouillonFictives(m, [{ slug: 'guichet-essai', theme: 'sante' }]);
    const { deps, suivi } = scripter(m);
    const r = await passer(m, deps);
    assert.equal(r.code, 'publie', `${JSON.stringify(r)}\n${m.journal.join('\n')}`);
    assert.equal(m.fauxClaude.journal().length, 2, 'deux agents');
    const tete = m.shaOrigine();
    assert.deepEqual(suivi.deployer.map((x) => x.sha).slice(-1), [tete]);
    assert.equal(git(m.origine, ['log', '-1', '--format=%ae']), IDENTITE_AUTOMATE.email);
    assert.equal(git(m.origine, ['log', '-1', '--format=%s']), SUJET_REVUE_MESURES(1));
    assert.equal(SUJET_REVUE_MESURES(1), "relecture(mesures): relu par deux agents d'IA Claude (1 mesure(s))");
    assert.deepEqual(git(m.origine, ['diff', '--name-only', 'main^', 'main']).split('\n').sort(), ['relecture/journal.jsonl', CHEMIN_M]);
    const mesure = git(m.origine, ['show', `main:${CHEMIN_M}`]);
    assert.match(mesure, /^statut_relecture: relu$/m);
    assert.match(mesure, /^relecteur: deux agents d'IA Claude$/m);
    const ajouts = git(m.origine, ['diff', 'main^', 'main', '--', 'relecture/journal.jsonl']).split('\n').filter((l) => l.startsWith('+{'));
    assert.equal(ajouts.length, 1);
    assert.match(ajouts[0] as string, /"cible":"mesure:essai-fictif\/guichet-essai"/);
    assert.match(ajouts[0] as string, /"relecteur":"deux agents d'IA Claude"/);
    assert.deepEqual(lireEtatAuto(m.dossier).revuesMesures, []);
    const a = alertes(m);
    assert.ok(a.length >= 1);
    const derniere = a[a.length - 1] as string;
    assert.match(derniere, /^code : publie$/m);
    assert.doesNotMatch(derniere, /Fictif|guichet unique d/);
    assert.ok(lancementsCi(m).length >= 1);
    sansReel(m);
  });

  it('trois refus sur trois passages : compteurs 1, 2, 3, une seule alerte revue_epuisee, puis plus rien avant --reprendre', async () => {
    const m = preparer({ scenariosClaude: [REFUS] });
    ajouterMesuresBrouillonFictives(m, [{ slug: 'guichet-essai', theme: 'sante' }]);
    const { deps } = scripter(m);
    const r0 = await passer(m, deps);
    assert.equal(r0.code, 'rien_a_faire', JSON.stringify(r0));
    assert.deepEqual(revues(m), [1]);
    const sha = m.shaOrigine();
    const r2 = await passer(m, deps);
    assert.equal(r2.code, 'rien_a_faire', JSON.stringify(r2));
    assert.deepEqual(revues(m), [2]);
    const avant = alertes(m).length;
    const r3 = await passer(m, deps);
    assert.equal(r3.code, 'revue_epuisee', JSON.stringify(r3));
    assert.equal(r3.sortie, 0);
    assert.deepEqual(revues(m), [3]);
    const a = alertes(m).slice(avant);
    assert.equal(a.length, 1);
    assert.equal((a[0] as string).split('\n')[0], `Mise à jour autonome : ${LIBELLES.revue_epuisee}`);
    assert.match(a[0] as string, /^réserve : mesure non relue essai-fictif\/guichet-essai \(revue_epuisee\)$/m);
    const appels = m.fauxClaude.journal().length;
    assert.equal(appels, 3, 'un refus du premier agent par passage');
    const r4 = await passer(m, deps);
    assert.equal(r4.code, 'rien_a_faire', JSON.stringify(r4));
    assert.equal(m.fauxClaude.journal().length, appels, 'aucun appel d’agent');
    assert.equal(alertes(m).length, avant + 1, 'aucune nouvelle alerte');
    assert.equal(m.shaOrigine(), sha, 'aucun commit');
    await passer(m, deps, { reprendre: true });
    assert.ok(m.fauxClaude.journal().length > appels, 'agents rappelés après --reprendre');
    assert.deepEqual(revues(m), [1]);
    sansReel(m);
  });

  it('échec déterministe (« en 2031 » au détaillé) : aucun agent, aucun compteur, aucune alerte, comptes par raison au journal', async () => {
    const m = preparer();
    ajouterMesuresBrouillonFictives(m, [{ slug: 'guichet-essai', theme: 'sante', modifier: (y) => y.replace('detaille: >-\n    Dans son programme', 'detaille: >-\n    En 2031, dans son programme') }]);
    const r = await passer(m, scripter(m).deps);
    assert.equal(r.code, 'rien_a_faire', JSON.stringify(r));
    assert.equal(m.fauxClaude.journal().length, 0);
    assert.deepEqual(lireEtatAuto(m.dossier).revuesMesures, []);
    assert.equal(alertes(m).length, 0);
    assert.ok(m.journal.some((l) => l === 'auto : écartées : nombre_hors_source 1'), m.journal.join('\n'));
  });

  it('plafond de coût : deux mesures relues dans un seul commit, la troisième reste en brouillon sans compteur', async () => {
    const m = preparer({ scenariosClaude: [CONFIRME_M(0.8)] });
    ajouterMesuresBrouillonFictives(m, [
      { slug: 'guichet-europe', theme: 'europe-et-monde' },
      { slug: 'guichet-sante', theme: 'sante' },
      { slug: 'guichet-travail', theme: 'travail' },
    ]);
    const { deps } = scripter(m);
    const r = await passer(m, deps);
    assert.equal(r.code, 'publie', `${JSON.stringify(r)}\n${m.journal.join('\n')}`);
    assert.equal(m.fauxClaude.journal().length, 4);
    assert.equal(git(m.origine, ['log', '-1', '--format=%s']), SUJET_REVUE_MESURES(2));
    assert.deepEqual(git(m.origine, ['diff', '--name-only', 'main^', 'main']).split('\n').sort(), [
      'relecture/journal.jsonl',
      `src/content/mesures/${FICHE_FICTIVE}/guichet-europe.yaml`,
      `src/content/mesures/${FICHE_FICTIVE}/guichet-sante.yaml`,
    ]);
    assert.match(git(m.origine, ['show', `main:src/content/mesures/${FICHE_FICTIVE}/guichet-travail.yaml`]), /^statut_relecture: brouillon$/m);
    assert.deepEqual(lireEtatAuto(m.dossier).revuesMesures, []);
    assert.ok(m.journal.includes('auto : plafond atteint : 1 mesure(s) au passage suivant'), m.journal.join('\n'));
    sansReel(m);
  });

  it('budgets séparés : statut refusé à 2,9 USD puis mesure confirmée dans le même passage, un seul commit', async () => {
    const CHEMIN = `src/content/candidats/${FICHE_FICTIVE}.yaml`;
    const m = preparer({ textes: { ...TEXTES, [URL_FICTIVE]: texte(URL_FICTIVE) }, scenariosClaude: [{ stdout: sortieAgent('insuffisant', '', 2.9) }, CONFIRME_M(), CONFIRME_M()] });
    ajouterMesuresBrouillonFictives(m, [{ slug: 'guichet-essai', theme: 'sante' }]);
    git(m.depot, ['fetch', '-q', 'origin']);
    git(m.depot, ['reset', '-q', '--hard', 'origin/main']);
    // La personne reste dans le périmètre de production (ancien statut relu) ; son statut le plus récent est un
    // brouillon de l'automate, revu par la reprise. Sans statut relu, la mesure serait écartée (hors_perimetre).
    const fiche = readFileSync(path.join(m.depot, CHEMIN), 'utf8');
    const bloc = /^ {2}- code: declare\n(?: {4}.*\n)*? {4}date_relecture: .*\n/m.exec(fiche)?.[0];
    assert.ok(bloc !== undefined, 'fixture : bloc du statut relu trouvé');
    const ancien = bloc.replace('    date: 2026-10-01', '    date: 2026-09-01').replace('      date_publication: 2026-10-01', '      date_publication: 2026-09-01');
    const nouveau = bloc.replace(/^ {4}statut_relecture: relu\n {4}relecteur: .*\n {4}date_relecture: .*\n/m, '    statut_relecture: brouillon\n');
    assert.notEqual(ancien, bloc);
    assert.notEqual(nouveau, bloc);
    const brouillonFiche = fiche.replace(bloc, `${ancien}${nouveau}`);
    const sha = m.commitOrigineFichiers({ [CHEMIN]: brouillonFiche }, `${SUJET_IMPORT_AUTO}, jeu data.gouv du 2026-11-20 (essai)`, IDENTITE_AUTOMATE);
    const { deps } = scripter(m);
    const r = await passer(m, deps);
    assert.equal(r.code, 'publie', `${JSON.stringify(r)}\n${m.journal.join('\n')}`);
    assert.equal(m.fauxClaude.journal().length, 3);
    assert.equal(git(m.origine, ['rev-parse', 'main^']), sha, 'un seul commit');
    assert.equal(git(m.origine, ['log', '-1', '--format=%s']), SUJET_REVUE_MESURES(1));
    assert.deepEqual(lireEtatAuto(m.dossier).reprisesBrouillons.map((x) => x.tentatives), [1]);
    sansReel(m);
  });

  it('à blanc : une ligne de journal, aucun agent, aucun compteur, aucun commit', async () => {
    const m = preparer({ marqueurActif: false }, false);
    const sha = ajouterMesuresBrouillonFictives(m, [{ slug: 'guichet-essai', theme: 'sante' }]);
    const r = await passer(m, scripter(m).deps);
    assert.equal(r.sortie, 0, JSON.stringify(r));
    assert.ok(m.journal.includes('auto : à blanc : 1 mesure(s) en brouillon seraient examinées pour la revue des agents'), m.journal.join('\n'));
    assert.equal(m.fauxClaude.journal().length, 0);
    assert.equal(m.shaOrigine(), sha);
    assert.deepEqual(lireEtatAuto(m.dossier).revuesMesures, []);
  });

  it('garde : un titre modifié dans le worktree après l’écriture donne perimetre_ecriture, rien poussé', async () => {
    const m = preparer({ scenariosClaude: [CONFIRME_M()] });
    const sha = ajouterMesuresBrouillonFictives(m, [{ slug: 'guichet-essai', theme: 'sante' }]);
    const { deps, suivi } = scripter(m, {}, {
      apresEcriture: (wt) => {
        const f = path.join(wt, CHEMIN_M);
        writeFileSync(f, readFileSync(f, 'utf8').replace(/^titre: (.*)$/m, 'titre: $1 modifié'));
      },
    });
    const r = await passer(m, deps);
    assert.equal(r.code, 'perimetre_ecriture', `${JSON.stringify(r)}\n${m.journal.join('\n')}`);
    assert.equal(r.sortie, 3);
    assert.equal(m.shaOrigine(), sha, 'rien poussé');
    assert.equal(suivi.deployer.filter((x) => x.sha !== sha).length, 0);
    assert.deepEqual(revues(m), [3], 'mesure épuisée après un arrêt définitif');
    sansReel(m);
  });
});

describe('ouverture automatique des thèmes (quick 261211-4n4)', () => {
  // Thème FICTIF essai-theme et mesure FICTIVE d'essai-fictif seulement ; le filtre du monde (OUV-9) cache les thèmes
  // réels copiés du dépôt.
  const SLUG = 'guichet-essai';
  const ID = `${FICHE_FICTIVE}/${SLUG}`;
  const CHEMIN_M = `src/content/mesures/${ID}.yaml`;
  const preparer = (o: OptionsMonde = {}, jeuTraite = true): MondeAuto => {
    const m = monde({ textes: TEXTES, marqueurActif: true, ...o });
    if (jeuTraite) ecrireEtatAuto(m.dossier, { ...ETAT_AUTO_VIDE, empreinteTraitee: m.empreinte });
    return m;
  };
  const lancementsCi = (m: MondeAuto): AppelMonde[] => m.appels().filter((a) => (a.args[0] ?? '').endsWith('scripts/ci-local.ts'));
  const EN_2031 = (y: string): string => y.replace('detaille: >-\n    Dans son programme', 'detaille: >-\n    En 2031, dans son programme');
  const ouverts = (m: MondeAuto): string[] => [...git(m.origine, ['show', 'main:config/publication.yml']).matchAll(/^ {2}- ([a-z0-9-]+)$/gm)].map((x) => x[1] as string);

  it('thème fictif prêt : un commit « publication(theme): essai-theme » de l’automate, vérifié puis publié, alerte theme_ouvert', async () => {
    const m = preparer();
    ajouterThemeFictifPret(m, { slug: SLUG, mesureRelue: true });
    const avant = ouverts(m);
    assert.ok(!avant.includes(THEME_FICTIF));
    const { deps, suivi } = scripter(m);
    const r = await passer(m, deps);
    assert.equal(r.code, 'theme_ouvert', `${JSON.stringify(r)}\n${m.journal.join('\n')}`);
    assert.equal(r.sortie, 0);
    const tete = m.shaOrigine();
    assert.deepEqual(suivi.deployer.map((x) => x.sha).slice(-1), [tete]);
    assert.equal(git(m.origine, ['log', '-1', '--format=%ae']), IDENTITE_AUTOMATE.email);
    assert.equal(git(m.origine, ['log', '-1', '--format=%s']), `publication(theme): ${THEME_FICTIF}`);
    assert.deepEqual(git(m.origine, ['diff', '--name-only', 'main^', 'main']).split('\n').sort(), ['config/publication.yml', 'relecture/journal.jsonl', CHEMIN_M, `src/content/themes/${THEME_FICTIF}.yaml`].sort());
    const diffListe = git(m.origine, ['diff', '-U0', 'main^', 'main', '--', 'config/publication.yml']).split('\n').filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---)/.test(l));
    assert.deepEqual(diffListe, [`+  - ${THEME_FICTIF}`]);
    assert.deepEqual(ouverts(m), [...avant, THEME_FICTIF], 'aucun thème réel ouvert');
    assert.match(git(m.origine, ['show', `main:${CHEMIN_M}`]), /^statut_relecture: publie$/m);
    assert.match(git(m.origine, ['show', `main:src/content/themes/${THEME_FICTIF}.yaml`]), /^relecteur: deux agents d'IA Claude$/m);
    const a = alertes(m);
    const derniere = a[a.length - 1] as string;
    assert.match(derniere, /^code : theme_ouvert$/m);
    assert.ok(derniere.split('\n').includes(`réserve : thème ouvert ${THEME_FICTIF} : 1 mesure(s)`), derniere);
    assert.equal(derniere.split('\n')[0], `Mise à jour autonome : ${LIBELLES.theme_ouvert}`);
    assert.ok(lancementsCi(m).length >= 1);
    noter(m);
  });

  it('à blanc (marqueur absent) : aucun commit, une ligne de journal', async () => {
    const m = preparer({ marqueurActif: false }, false);
    const sha = ajouterThemeFictifPret(m, { slug: SLUG, mesureRelue: true });
    const r = await passer(m, scripter(m).deps);
    assert.equal(r.sortie, 0, JSON.stringify(r));
    assert.ok(m.journal.includes(`auto : à blanc : thème ${THEME_FICTIF} prêt à l'ouverture (1 mesure(s))`), m.journal.join('\n'));
    assert.equal(m.shaOrigine(), sha);
  });

  it('ouverture_automatique: false sur l’origine : aucun commit d’ouverture, rien_a_faire', async () => {
    const m = preparer();
    ajouterThemeFictifPret(m, { slug: SLUG, mesureRelue: true });
    git(m.depot, ['fetch', '-q', 'origin']);
    git(m.depot, ['reset', '-q', '--hard', 'origin/main']);
    const cfg = readFileSync(path.join(m.depot, 'config/automate.yml'), 'utf8').replace(/^ouverture_automatique: true$/m, 'ouverture_automatique: false');
    const sha = m.commitOrigineFichiers({ 'config/automate.yml': cfg }, 'test: ouverture automatique coupée');
    const r = await passer(m, scripter(m).deps);
    assert.equal(r.code, 'rien_a_faire', `${JSON.stringify(r)}\n${m.journal.join('\n')}`);
    assert.equal(m.shaOrigine(), sha, 'aucun commit');
    assert.ok(m.journal.includes('auto : ouverture automatique désactivée ou illisible (config/automate.yml)'), m.journal.join('\n'));
  });

  it('mesure fictive bloquée (« En 2031 ») : une alerte theme_bloque, rien au passage suivant, de nouveau après --reprendre', async () => {
    const m = preparer();
    const sha = ajouterThemeFictifPret(m, { slug: SLUG, mesureRelue: false, modifier: EN_2031 });
    const { deps } = scripter(m);
    const ligne = `réserve : thème bloqué ${THEME_FICTIF} : mesure:${ID} (nombre_hors_source)`;
    const r1 = await passer(m, deps);
    assert.equal(r1.code, 'theme_bloque', `${JSON.stringify(r1)}\n${m.journal.join('\n')}`);
    assert.equal(r1.sortie, 0);
    const a1 = alertes(m);
    assert.equal(a1.length, 1, a1.join('\n----\n'));
    assert.match(a1[0] as string, /^code : theme_bloque$/m);
    assert.ok((a1[0] as string).split('\n').includes(ligne), a1[0]);
    assert.equal(lireEtatAuto(m.dossier).blocagesThemes.map((b) => b.theme).join(','), THEME_FICTIF);
    const r2 = await passer(m, deps);
    assert.equal(r2.code, 'rien_a_faire', JSON.stringify(r2));
    assert.equal(alertes(m).length, 1, 'aucune nouvelle alerte');
    await passer(m, deps, { reprendre: true });
    const a3 = alertes(m).slice(1);
    assert.ok(a3.some((t) => /^code : theme_bloque$/m.test(t) && t.split('\n').includes(ligne)), a3.join('\n----\n'));
    assert.equal(m.shaOrigine(), sha, 'aucun commit');
    noter(m);
  });
});
