// Phase 10.3, plan 09 : passage complet de l'automate (mode, verrou, boîte d'envoi, reprise, préparation, poussée,
// déploiement, alertes, état) sur le monde simulé du plan 08 : copie du dépôt, origine nue locale, HOME temporaire,
// faux claude, faux ci:local, lignes de deploy:auto scriptées, faux fetch Telegram. Aucun GitHub, aucun serveur,
// aucun vrai claude, aucun réseau, aucun Telegram réel.
// Découpé de auto-passage.test.ts (quick 261211-g6z) pour que node --test lance les lots en parallèle.
// Ce fichier : --reprendre, ci:local sortie 3, reprise des brouillons de l'automate.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DELAI_CI_MS, DELAI_CI_REESSAI_MS } from '../../scripts/lib/veille/auto.ts';
import { LIBELLES } from '../../scripts/lib/veille/alertes-auto.ts';
import { ETAT_AUTO_VIDE, ecrireEtatAuto, lireEtatAuto } from '../../scripts/lib/veille/etat-auto.ts';
import { cheminsAuto } from '../../scripts/lib/veille/mode-auto.ts';
import type { TexteSource } from '../../scripts/lib/veille/sources-texte.ts';
import { FICHE_FICTIVE, IDENTITE_GIT, URL_FICTIVE, sortieAgent } from '../helpers/monde-auto.ts';
import { IDENTITE_AUTOMATE, SUJET_IMPORT_AUTO, SUJET_REPRISE } from '../../scripts/lib/veille/reprise-brouillons.ts';
import type { AppelMonde, MondeAuto, OptionsMonde } from '../helpers/monde-auto.ts';
import { git, texte, TEXTES, CONFIRME, monde, avecPersonne, enregistrerGardeDepot, alertes, noter, scripter, passer, semerPousse, parent, serveur } from '../helpers/passage-auto.ts';

enregistrerGardeDepot();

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
