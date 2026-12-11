// Phase 10.3, plan 09 : passage complet de l'automate (mode, verrou, boîte d'envoi, reprise, préparation, poussée,
// déploiement, alertes, état) sur le monde simulé du plan 08 : copie du dépôt, origine nue locale, HOME temporaire,
// faux claude, faux ci:local, lignes de deploy:auto scriptées, faux fetch Telegram. Aucun GitHub, aucun serveur,
// aucun vrai claude, aucun réseau, aucun Telegram réel.
// Découpé de auto-passage.test.ts (quick 261211-g6z) pour que node --test lance les lots en parallèle.
// Ce fichier : désistement, contrat de deploy:auto, mise en ligne de main, sous-commande tuée par son délai.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { verifierRecu } from '../../scripts/lib/deploiement/gardes.ts';
import { lireResultat, raisonDeploiement } from '../../scripts/lib/veille/auto.ts';
import { LIBELLES } from '../../scripts/lib/veille/alertes-auto.ts';
import type { CodeAuto } from '../../scripts/lib/veille/codes-auto.ts';
import { lireEtatAuto } from '../../scripts/lib/veille/etat-auto.ts';
import { cheminsAuto } from '../../scripts/lib/veille/mode-auto.ts';
import { DELAIS_MONDE, lignePersonneFictive, sortieMotif } from '../helpers/monde-auto.ts';
import { git, URL_S, CONFIRME, monde, avecPersonne, enregistrerGardeDepot, alertes, noter, scripter, passer, nbAppelsDeploy, semerPousse, parent, journalEnLigneApres, serveur, lancementsCi, avancerMain, auPremierCi } from '../helpers/passage-auto.ts';

enregistrerGardeDepot();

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

describe("mise en ligne de main par l'automate (quick 261203-ch6)", () => {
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
