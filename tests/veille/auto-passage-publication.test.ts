// Phase 10.3, plan 09 : passage complet de l'automate (mode, verrou, boîte d'envoi, reprise, préparation, poussée,
// déploiement, alertes, état) sur le monde simulé du plan 08 : copie du dépôt, origine nue locale, HOME temporaire,
// faux claude, faux ci:local, lignes de deploy:auto scriptées, faux fetch Telegram. Aucun GitHub, aucun serveur,
// aucun vrai claude, aucun réseau, aucun Telegram réel.
// Découpé de auto-passage.test.ts (quick 261211-g6z) pour que node --test lance les lots en parallèle.
// Ce fichier : interrupteur, passage à blanc, publication, verrou et boîte d'envoi.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { lireEtatAuto, lireReportsVerrou } from '../../scripts/lib/veille/etat-auto.ts';
import { dossierVerrou } from '../../scripts/lib/veille/etat.ts';
import { cheminsAuto } from '../../scripts/lib/veille/mode-auto.ts';
import { sortieAgent } from '../helpers/monde-auto.ts';
import { git, monde, avecPersonne, enregistrerGardeDepot, alertes, noter, scripter, passer, nbAppelsDeploy } from '../helpers/passage-auto.ts';

enregistrerGardeDepot();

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
