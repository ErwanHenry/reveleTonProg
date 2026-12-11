// Phase 10.3, plan 09 : passage complet de l'automate (mode, verrou, boîte d'envoi, reprise, préparation, poussée,
// déploiement, alertes, état) sur le monde simulé du plan 08 : copie du dépôt, origine nue locale, HOME temporaire,
// faux claude, faux ci:local, lignes de deploy:auto scriptées, faux fetch Telegram. Aucun GitHub, aucun serveur,
// aucun vrai claude, aucun réseau, aucun Telegram réel.
// Découpé de auto-passage.test.ts (quick 261211-g6z) pour que node --test lance les lots en parallèle.
// Ce fichier : codes de sortie et alertes : tous les codes possibles après le commit sont notés ici avant la table des codes, qui reste le dernier describe.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { RESULTATS_DEPLOIEMENT_AUTO } from '../../scripts/lib/deploiement/auto.ts';
import { DELAI_CI_MS, DELAI_CI_REESSAI_MS, SUITE_DEPLOIEMENT } from '../../scripts/lib/veille/auto.ts';
import { LIBELLES } from '../../scripts/lib/veille/alertes-auto.ts';
import { CODES_ARRET, CODES_ISSUE } from '../../scripts/lib/veille/codes-auto.ts';
import type { CodeAuto } from '../../scripts/lib/veille/codes-auto.ts';
import { ETAT_AUTO_VIDE, ecrireEtatAuto, lireEtatAuto } from '../../scripts/lib/veille/etat-auto.ts';
import type { MondeAuto } from '../helpers/monde-auto.ts';
import { git, monde, avecPersonne, enregistrerGardeDepot, vues, alertes, noter, scripter, poussee, passer, semerPousse, parent, serveur, lancementsCi, avancerMain } from '../helpers/passage-auto.ts';
import { REPO_ROOT } from '../helpers/validate-yaml.ts';

enregistrerGardeDepot();

describe('passage : interrupteur, à blanc, publication', () => {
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

describe("mise en ligne de main par l'automate (quick 261203-ch6)", () => {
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
