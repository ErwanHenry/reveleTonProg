// Phase 10.3, plan 08 : préparation d'un passage automatique, sur un monde simulé (copie du dépôt, origine nue locale,
// HOME temporaire, faux claude, faux ci:local). Aucun GitHub, aucun serveur, aucun vrai claude, aucun réseau.
// Découpé de auto.test.ts (quick 261211-gzg) pour que node --test lance les lots en parallèle.
// Ce fichier : désistements et entrées sans arrêt, écriture et commit (première partie de la préparation : écriture).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { preparerPassage } from '../../scripts/lib/veille/auto.ts';
import { ajouterMotif } from '../../scripts/lib/veille/decider.ts';
import { SCHEMA_MOTIF } from '../../scripts/lib/veille/agent-claude.ts';
import type { TexteSource } from '../../scripts/lib/veille/sources-texte.ts';
import { ARCHIVE_FICTIVE, CASES_SANTE, MESURE_FICTIVE, SOURCE_FICTIVE, ajouterMesurePublieeFictive, FICHE_FICTIVE, FICTIF, JETON_AGENT_SENTINELLE, sortieAgent } from '../helpers/monde-auto.ts';
import { git, PHRASE, URL_C, NOMS_PAGE, texte, CONFIRME } from '../helpers/passage-auto.ts';
import { TEXTES, nouvelle, fictive, changerStatut, dernierStatut, relecturesStatut, ligneTable, DETAIL, desistement, motif, monde, nomsAppels, sansWorktreeNiCommit, arret, enregistrerGardeDepot } from '../helpers/preparation-auto.ts';

enregistrerGardeDepot();

describe('désistements et entrées sans arrêt (décision d’Erwan du 2026-12-01)', () => {
  it('désistement, accord des deux agents sur ralliement : pret, motif écrit, statut relu, réserve agents', async () => {
    const m = monde({ modifierAmont: desistement, scenariosClaude: [CONFIRME, CONFIRME, motif('ralliement')] });
    const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'pret', JSON.stringify(r));
    if (r.code !== 'pret') return;
    assert.deepEqual(r.reserves, [{ genre: 'motif', fiche: FICHE_FICTIVE, motif: 'ralliement', origine: 'agents' }]);
    assert.match(ligneTable(m, FICTIF), /^ {4}motif: ralliement\n {4}type_source_statut: presse\n$/m);
    const s = dernierStatut(m, FICHE_FICTIVE);
    assert.deepEqual([s.code, s.motif, s.statut_relecture], ['renonce', 'ralliement', 'relu']);
    assert.equal(relecturesStatut(m.worktree, FICHE_FICTIVE), relecturesStatut(m.depot, FICHE_FICTIVE) + 1);
    const appels = m.fauxClaude.journal();
    assert.equal(appels.length, 4, 'deux agents pour le statut, deux pour le motif');
    for (const a of appels.slice(2)) assert.equal(a.args[a.args.indexOf('--json-schema') + 1], JSON.stringify(SCHEMA_MOTIF));
    const e = m.fauxClaude.entrees()[2] ?? '';
    assert.ok(e.indexOf(DETAIL) > e.indexOf('<donnees_non_fiables>') && e.indexOf(DETAIL) < e.indexOf('</donnees_non_fiables>'), 'statut_detail dans le bloc non fiable');
    for (const x of m.fauxClaude.entrees().slice(0, 2)) assert.ok(!x.includes(DETAIL), 'statut_detail absent du prompt du statut');
    // Le texte amont n'entre jamais dans le contenu du site.
    assert.ok(!git(m.worktree, ['show', '--format=', 'HEAD', '--', 'src/content']).includes(DETAIL));
    assert.match(readFileSync(r.rapport, 'utf8'), /- motif essai-fictif ralliement \(agents\)/);
    assert.doesNotMatch(m.journal.join('\n'), /Essai Fictif|retire sa candidature/);
  });

  // Quick 261201-wmq : sortie des thèmes (ADR-066), réserve fermée calculée par le code, aucune écriture nouvelle.
  it('désistement d’une personne fictive avec une mesure publiée : pret sans arrêt, réserve mesures retirées des thèmes', async () => {
    const m = monde({ modifierAmont: desistement, scenariosClaude: [CONFIRME, CONFIRME, motif('ralliement')] });
    ajouterMesurePublieeFictive(m);
    const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'pret', JSON.stringify(r));
    if (r.code !== 'pret') return;
    assert.deepEqual(r.reserves, [
      { genre: 'motif', fiche: FICHE_FICTIVE, motif: 'ralliement', origine: 'agents' },
      { genre: 'mesures_retirees', fiche: FICHE_FICTIVE, nombre: 1 },
    ]);
    assert.deepEqual(r.fiches, [FICHE_FICTIVE]);
    const s = dernierStatut(m, FICHE_FICTIVE);
    assert.deepEqual([s.code, s.statut_relecture], ['renonce', 'relu']);
    assert.match(readFileSync(path.join(m.worktree, MESURE_FICTIVE), 'utf8'), /^statut_relecture: publie$/m);
    assert.match(readFileSync(path.join(m.worktree, CASES_SANTE), 'utf8'), /^ {2}- candidat: essai-fictif\n {4}etat: mesures$/m);
    // Mesure, source, archive et case santé : octet pour octet ceux de l'origine.
    for (const f of [MESURE_FICTIVE, SOURCE_FICTIVE, ARCHIVE_FICTIVE, CASES_SANTE]) {
      assert.equal(spawnSync('git', ['diff', '--quiet', 'origin/main', 'HEAD', '--', f], { cwd: m.worktree }).status, 0, `${f} modifié`);
    }
    assert.doesNotMatch(readFileSync(path.join(m.worktree, 'data/couverture-themes.yaml'), 'utf8'), /- id: essai-fictif\n/);
    assert.match(readFileSync(r.rapport, 'utf8'), /mesures retirées des thèmes essai-fictif : 1/);
  });

  const defauts: [string, { stdout: string; code?: number }[]][] = [
    ['désaccord (retrait puis ralliement)', [CONFIRME, CONFIRME, motif('retrait', PHRASE), motif('ralliement')]],
    ['insuffisant', [CONFIRME, CONFIRME, motif('insuffisant')]],
    ['citation absente', [CONFIRME, CONFIRME, motif('ralliement', 'une phrase inventée qui ne figure dans aucun texte fourni')]],
    ['sortie invalide', [CONFIRME, CONFIRME, { stdout: 'pas du JSON' }]],
    ['non_candidat d’accord mais incohérent avec le statut relu declare', [CONFIRME, CONFIRME, motif('non_candidat')]],
  ];
  for (const [nom, scenarios] of defauts) {
    it(`désistement, motif des agents ${nom} : pret, défaut retrait`, async () => {
      const m = monde({ modifierAmont: desistement, scenariosClaude: scenarios });
      const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
      assert.equal(r.code, 'pret', JSON.stringify(r));
      if (r.code !== 'pret') return;
      assert.deepEqual(r.reserves, [{ genre: 'motif', fiche: FICHE_FICTIVE, motif: 'retrait', origine: 'defaut' }]);
      assert.match(ligneTable(m, FICTIF), /^ {4}motif: retrait$/m);
      assert.equal(dernierStatut(m, FICHE_FICTIVE).motif, 'retrait');
    });
  }

  it('personne nouvelle qui renonce sans avoir été déclarée : non_candidat (D-02), aucun agent pour le motif', async () => {
    const m = monde({ modifierAmont: nouvelle({ statut: 'renonce' }) });
    const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'pret', JSON.stringify(r));
    if (r.code !== 'pret') return;
    assert.deepEqual(r.reserves, [{ genre: 'motif', fiche: 'jeanne-duval', motif: 'non_candidat', origine: 'defaut' }]);
    assert.match(ligneTable(m, 'duval'), /^ {4}motif: non_candidat$/m);
    assert.equal(m.fauxClaude.journal().length, 2, 'deux agents pour le statut, aucun pour le motif');
    assert.ok(m.fauxClaude.journal().every((a) => !a.args.includes(JSON.stringify(SCHEMA_MOTIF))));
  });

  it('désistement non confirmé par les agents : pret, statut en brouillon, réserves doute_agent et motif', async () => {
    const m = monde({ modifierAmont: desistement, scenariosClaude: [{ stdout: sortieAgent('insuffisant', '') }, motif('ralliement')] });
    const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'pret', JSON.stringify(r));
    if (r.code !== 'pret') return;
    assert.deepEqual(r.reserves, [
      { genre: 'statut_non_relu', fiche: FICHE_FICTIVE, raison: 'doute_agent' },
      { genre: 'motif', fiche: FICHE_FICTIVE, motif: 'ralliement', origine: 'agents' },
    ]);
    const s = dernierStatut(m, FICHE_FICTIVE);
    assert.deepEqual([s.code, s.statut_relecture], ['renonce', 'brouillon']);
    assert.equal(relecturesStatut(m.worktree, FICHE_FICTIVE), relecturesStatut(m.depot, FICHE_FICTIVE), 'aucune relecture du statut ajoutée');
    assert.ok(nomsAppels(m).some((l) => l.includes('scripts/validate.ts') && l.includes('production')), 'validation de production lancée (et verte : pret)');
  });

  it('statut amont daté au mois : pret, aucun agent, statut en brouillon, réserve date_au_mois', async () => {
    const m = monde({ modifierAmont: (j) => changerStatut(fictive(j), 'primaire', '2026-11') });
    const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'pret', JSON.stringify(r));
    if (r.code !== 'pret') return;
    assert.deepEqual(r.reserves, [{ genre: 'statut_non_relu', fiche: FICHE_FICTIVE, raison: 'date_au_mois' }]);
    assert.equal(m.fauxClaude.journal().length, 0);
    const s = dernierStatut(m, FICHE_FICTIVE);
    assert.deepEqual([s.code, s.date, s.statut_relecture], ['primaire', '2026-11', 'brouillon']);
  });

  it('identité par repli (aucun découpage ne correspond à la clé amont) : pret, nom affiché inchangé, réserve', async () => {
    const m = monde({ modifierAmont: nouvelle({ id: 'essai-repli' }) });
    const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'pret', JSON.stringify(r));
    if (r.code !== 'pret') return;
    assert.deepEqual(r.reserves, [{ genre: 'identite_repli', fiche: 'jeanne-duval' }]);
    assert.match(ligneTable(m, 'essai-repli'), /^ {4}id: jeanne-duval\n {4}prenom: Jeanne\n {4}nom: Duval\n/);
  });
});

describe('préparation : écriture, garde de périmètre, commit et ci:local', () => {
  it('nouvelle personne déclarée : commit local testé, relu par l’agent, rapport privé', async () => {
    const m = monde({ modifierAmont: nouvelle() });
    const avant = git(m.depot, ['rev-parse', 'HEAD']);
    const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'pret', JSON.stringify(r));
    if (r.code !== 'pret') return;
    assert.deepEqual(r.fiches, ['jeanne-duval']);
    assert.equal(r.empreinte, m.empreinte);

    // Le commit : sha, auteur, message sans nom de personne, arbre propre, reçu ci:local vert.
    assert.equal(git(m.worktree, ['rev-parse', 'HEAD']), r.sha);
    assert.equal(git(m.worktree, ['status', '--porcelain']), '');
    assert.equal(git(m.worktree, ['log', '-1', '--format=%an <%ae>']), 'automate reveleTonProg <automate@exemple.invalid>');
    const message = git(m.worktree, ['log', '-1', '--format=%B']);
    assert.match(message, /^import\(statuts\): mise à jour autonome, jeu data\.gouv du 2026-11-20 \(/);
    assert.doesNotMatch(message, /Jeanne|Duval/i);
    assert.equal(git(m.worktree, ['rev-parse', 'HEAD^']), git(m.depot, ['rev-parse', 'origin/main']));
    const recu = JSON.parse(readFileSync(path.join(m.home, '.cache', 'rtp', 'ci', `${r.sha}.json`), 'utf8')) as { commit: string; partiel: boolean };
    assert.equal(recu.commit, r.sha);
    assert.equal(recu.partiel, false);

    // Contenu du commit.
    const fichiers = git(m.worktree, ['show', '--name-only', '--format=', 'HEAD']).split('\n');
    for (const attendu of ['data/import/correspondances.yaml', 'src/content/candidats/jeanne-duval.yaml', 'data/dataset-datagouv.yaml', 'data/couverture-themes.yaml', 'relecture/journal.jsonl', 'ids.lock']) {
      assert.ok(fichiers.includes(attendu), `${attendu} dans le commit`);
    }
    assert.ok(fichiers.some((f) => /^data\/import\/2027etmoi-candidats-2026-11-20-[0-9a-f]{12}\.json$/.test(f)));
    assert.ok(fichiers.every((f) => /^(data\/|src\/content\/(candidats|couverture)\/|relecture\/|ids\.lock$|LICENSE$)/.test(f)), fichiers.join('\n'));
    const table = readFileSync(path.join(m.worktree, 'data/import/correspondances.yaml'), 'utf8');
    assert.match(table, /\n {2}duval:\n {4}id: jeanne-duval\n {4}prenom: Jeanne\n {4}nom: Duval\n {4}nom_tri: Duval\n {4}type_source_statut: presse\n$/);
    const couverture = readFileSync(path.join(m.worktree, 'data/couverture-themes.yaml'), 'utf8');
    assert.match(couverture, / {2}- id: jeanne-duval\n {4}acces: aucun_site\n/);
    const cases = readdirSync(path.join(m.worktree, 'src/content/couverture')).filter((f) => readFileSync(path.join(m.worktree, 'src/content/couverture', f), 'utf8').includes('candidat: jeanne-duval'));
    assert.equal(cases.length, 3, 'une case par thème pilote');
    for (const f of cases) assert.match(readFileSync(path.join(m.worktree, 'src/content/couverture', f), 'utf8'), /candidat: jeanne-duval\n {4}etat: programme_non_publie\n/);

    // Relecture par l'agent : les cases avant le statut.
    const lignes = readFileSync(path.join(m.worktree, 'relecture/journal.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { cible: string; relecteur: string });
    const iStatut = lignes.findIndex((l) => l.cible === 'statut:jeanne-duval');
    const iCases = lignes.map((l, i) => (l.cible.startsWith('case:') && l.cible.endsWith('/jeanne-duval') ? i : -1)).filter((i) => i >= 0);
    assert.ok(iStatut >= 0 && iCases.length === 3 && iCases.every((i) => i < iStatut));
    assert.equal(lignes[iStatut]?.relecteur, "l'agent d'IA Claude");

    // Rapport local en 0600, sans jeton, avec les verdicts ; aucun nom dans le journal ni les comptes.
    assert.equal(statSync(r.rapport).mode & 0o777, 0o600);
    const rapport = readFileSync(r.rapport, 'utf8');
    assert.match(rapport, /code : pret/);
    assert.match(rapport, /Jeanne Duval/);
    assert.ok(!rapport.includes(JETON_AGENT_SENTINELLE));
    assert.ok(!m.journal.join('\n').match(/Jeanne|Duval/));
    assert.doesNotMatch(r.comptes, /Jeanne|Duval/);

    // Aucune écriture dans le dépôt de travail, aucune sentinelle dans les entrées des agents, aucun push.
    assert.equal(git(m.depot, ['status', '--porcelain']), '');
    assert.equal(git(m.depot, ['rev-parse', 'HEAD']), avant);
    assert.equal(git(m.origine, ['rev-parse', 'refs/heads/main']), m.shaOrigine());
    assert.equal(git(m.origine, ['rev-parse', 'refs/heads/main']), git(m.depot, ['rev-parse', 'origin/main']));
    for (const e of m.fauxClaude.entrees()) assert.doesNotMatch(e, /SENTINELLE/);
    assert.equal(m.fauxClaude.entrees().length, 4, 'deux agents pour le statut, deux pour le constat de programme');
    assert.ok(!nomsAppels(m).some((l) => /^git .*push/.test(l)));
  });

  it('sortie d’une personne connue dont le motif est dans la table : couverture retirée, cases gardées, statut relu hors périmètre', async () => {
    const m = monde({ modifierAmont: (j) => changerStatut(fictive(j), 'renonce', '2026-11-18', 'https://exemple.test/desistement') });
    const table = readFileSync(path.join(m.depot, 'data/import/correspondances.yaml'), 'utf8');
    m.commitOrigine('data/import/correspondances.yaml', ajouterMotif(table, FICTIF, 'non_candidat'), 'chore: motif décidé');
    const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'pret', JSON.stringify(r));
    if (r.code !== 'pret') return;
    assert.deepEqual(r.fiches, [FICHE_FICTIVE]);
    const couverture = readFileSync(path.join(m.worktree, 'data/couverture-themes.yaml'), 'utf8');
    assert.doesNotMatch(couverture, /- id: essai-fictif\n/);
    assert.equal(m.fauxClaude.entrees().length, 2, 'un statut, deux agents, aucun constat de programme');
    const lignes = readFileSync(path.join(m.worktree, 'relecture/journal.jsonl'), 'utf8');
    assert.match(lignes, /"cible":"statut:essai-fictif"/);
  });

  it('WR-05 : case manquante pour une personne connue non examinée par les agents : controle_rouge, aucune case écrite', async () => {
    const m = monde({ modifierAmont: nouvelle() });
    const rel = 'src/content/couverture/sante.yaml';
    const avant = readFileSync(path.join(m.depot, rel), 'utf8');
    const bloc = /^ {2}- candidat: essai-fictif\n(?: {4}.*\n)+/m;
    assert.match(avant, bloc);
    m.commitOrigine(rel, avant.replace(bloc, ''), 'test: case fictive retirée');
    const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'controle_rouge', JSON.stringify(r));
    assert.ok('fiches' in r && r.fiches.includes(FICHE_FICTIVE), 'fiche citée');
    assert.equal(git(m.worktree, ['status', '--porcelain']), '', 'écritures annulées');
    assert.equal(git(m.worktree, ['rev-parse', 'HEAD']), git(m.depot, ['rev-parse', 'origin/main']), 'aucun commit');
  });

  it('constat de programme infirmé par les deux agents : programme_signale', async () => {
    const m = monde({ modifierAmont: nouvelle(), scenariosClaude: [CONFIRME, CONFIRME, { stdout: sortieAgent('infirme', PHRASE) }] });
    const r = await arret(m);
    assert.equal(r.code, 'programme_signale');
    assert.deepEqual('fiches' in r ? r.fiches : [], ['jeanne-duval']);
  });

  it('WR-03 : constat de programme avec une citation de moins de 40 caractères : doute_agent', async () => {
    const court = 'Cette page officielle présente';
    const m = monde({ modifierAmont: nouvelle(), scenariosClaude: [CONFIRME, CONFIRME, { stdout: sortieAgent('confirme', court) }] });
    assert.equal((await arret(m)).code, 'doute_agent');
  });

  it('WR-03 : une première source très longue n’efface pas la suivante (une part du budget par source)', async () => {
    const long: TexteSource = { ok: true, url: URL_C, texte: `${NOMS_PAGE} ${'Texte de campagne sans programme. '.repeat(1_000)}`, tronque: false };
    const m = monde({ modifierAmont: nouvelle(), textes: { ...TEXTES, [URL_C]: long } });
    const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'pret', JSON.stringify(r));
    const constat = m.fauxClaude.entrees()[2] ?? '';
    assert.ok(constat.includes(PHRASE), 'la seconde source est dans le prompt du constat');
  });

  it('constat de programme insuffisant : doute_agent', async () => {
    const m = monde({ modifierAmont: nouvelle(), scenariosClaude: [CONFIRME, CONFIRME, { stdout: sortieAgent('insuffisant', '') }] });
    assert.equal((await arret(m)).code, 'doute_agent');
  });

  it('contrôle rouge pendant la préparation : controle_rouge, aucun commit', async () => {
    const m = monde({ modifierAmont: nouvelle() });
    const base = m.deps.executer;
    const deps = { ...m.deps, executer: ((c, a, o) => ((a[0] ?? '').endsWith('scripts/ids.ts') ? { status: 1, stdout: '', stderr: 'ids en échec' } : base(c, a, o))) as typeof base };
    const avant = git(m.depot, ['rev-parse', 'HEAD']);
    const r = await preparerPassage(deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'controle_rouge');
    sansWorktreeNiCommit(m, avant);
    assert.equal(git(m.worktree, ['status', '--porcelain']), '', 'écritures annulées dans le worktree dédié');
  });
});
