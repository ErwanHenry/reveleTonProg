// Phase 10.3, plan 09 : passage complet de l'automate (mode, verrou, boîte d'envoi, reprise, préparation, poussée,
// déploiement, alertes, état) sur le monde simulé du plan 08 : copie du dépôt, origine nue locale, HOME temporaire,
// faux claude, faux ci:local, lignes de deploy:auto scriptées, faux fetch Telegram. Aucun GitHub, aucun serveur,
// aucun vrai claude, aucun réseau, aucun Telegram réel.
// Découpé de auto-passage.test.ts (quick 261211-g6z) pour que node --test lance les lots en parallèle.
// Ce fichier : intention de poussée sous verrou (WR-09), revue des mesures par les agents.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { LIBELLES } from '../../scripts/lib/veille/alertes-auto.ts';
import { ETAT_AUTO_VIDE, cheminEtatAuto, ecrireEtatAuto, lireEtatAuto } from '../../scripts/lib/veille/etat-auto.ts';
import { dossierVerrou } from '../../scripts/lib/veille/etat.ts';
import { cheminsAuto } from '../../scripts/lib/veille/mode-auto.ts';
import { ajouterMesuresBrouillonFictives, FICHE_FICTIVE, URL_FICTIVE, sortieAgent } from '../helpers/monde-auto.ts';
import { SUJET_REVUE_MESURES } from '../../scripts/lib/veille/revue-mesures.ts';
import { IDENTITE_AUTOMATE, SUJET_IMPORT_AUTO } from '../../scripts/lib/veille/reprise-brouillons.ts';
import type { AppelMonde, MondeAuto, OptionsMonde } from '../helpers/monde-auto.ts';
import { git, texte, TEXTES, monde, avecPersonne, enregistrerGardeDepot, alertes, scripter, poussee, passer, semerPousse, parent } from '../helpers/passage-auto.ts';

enregistrerGardeDepot();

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
