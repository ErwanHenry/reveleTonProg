// Phase 10.3, plan 08 : préparation d'un passage automatique, sur un monde simulé (copie du dépôt, origine nue locale,
// HOME temporaire, faux claude, faux ci:local). Aucun GitHub, aucun serveur, aucun vrai claude, aucun réseau.
// Découpé de auto.test.ts (quick 261211-gzg) pour que node --test lance les lots en parallèle.
// Ce fichier : délais, écritures parasites, ci:local et verrous, liste fermée des codes (seconde partie de la préparation : écriture).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { DELAIS_AUTO, preparerPassage } from '../../scripts/lib/veille/auto.ts';
import { CODES_ARRET } from '../../scripts/lib/veille/codes-auto.ts';
import { DELAIS_MONDE } from '../helpers/monde-auto.ts';
import { git } from '../helpers/passage-auto.ts';
import { nouvelle, monde, nomsAppels, sansWorktreeNiCommit, arret, enregistrerGardeDepot } from '../helpers/preparation-auto.ts';
import { REPO_ROOT } from '../helpers/validate-yaml.ts';

enregistrerGardeDepot();

describe('préparation : écriture, garde de périmètre, commit et ci:local', () => {
  // Quick 261203-jlz : sous charge, les vrais scripts dépassaient leur délai et l'automate s'arrêtait en controle_rouge
  // définitif. Une sous-commande tuée par son délai donne désormais controle_inacheve (transitoire).
  it('délais de production inchangés ; le gabarit du monde simulé coupe la maintenance automatique de git', () => {
    assert.deepEqual(DELAIS_AUTO, { gitMs: 120_000, npmCiMs: 600_000, importMs: 300_000, controleMs: 300_000, validationMs: 600_000 });
    const m = monde();
    assert.equal(git(m.depot, ['config', '--get', 'maintenance.auto']), 'false');
    assert.equal(git(m.depot, ['config', '--get', 'gc.auto']), '0');
    assert.equal(git(m.origine, ['config', '--get', 'receive.autogc']), 'false');
  });

  for (const [nom, delais] of [
    ["répétition à blanc de l'import", { importMs: 1 }],
    ['validation de production', { validationMs: 1 }],
  ] as const) {
    it(`${nom} tuée par son délai (vrai script, spawnSync) : controle_inacheve transitoire, aucun commit`, async () => {
      const m = monde({ modifierAmont: nouvelle(), delais: { ...DELAIS_MONDE, ...delais } });
      const avant = git(m.depot, ['rev-parse', 'HEAD']);
      const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
      assert.equal(r.code, 'controle_inacheve', JSON.stringify(r));
      assert.match(readFileSync(r.code === 'controle_inacheve' ? (r.rapport ?? '') : '', 'utf8'), new RegExp(`${nom} : délai de 0 s dépassé`));
      sansWorktreeNiCommit(m, avant);
    });
  }

  it('contrôle ids.lock tué par son délai : controle_inacheve ; le même contrôle en échec sans délai reste controle_rouge', async () => {
    for (const [resultat, attendu] of [
      [{ status: null, stdout: '', stderr: '', delaiDepasse: true }, 'controle_inacheve'],
      [{ status: 1, stdout: '', stderr: 'ids en échec', delaiDepasse: false }, 'controle_rouge'],
    ] as const) {
      const m = monde({ modifierAmont: nouvelle() });
      const base = m.deps.executer;
      const deps = { ...m.deps, executer: ((c, a, o) => ((a[0] ?? '').endsWith('scripts/ids.ts') ? resultat : base(c, a, o))) as typeof base };
      const r = await preparerPassage(deps, { mode: 'a_blanc' });
      assert.equal(r.code, attendu, JSON.stringify(r));
    }
  });

  const parasites: [string, (wt: string) => void][] = [
    ['page du site modifiée', (wt) => appendFileSync(path.join(wt, 'src/pages/index.astro'), '\n<!-- parasite -->\n')],
    [
      'ligne texte_source modifiée',
      (wt) => {
        const dir = path.join(wt, 'src/content/mesures');
        const f = readdirSync(dir, { recursive: true }).map(String).find((x) => x.endsWith('.yaml')) as string;
        appendFileSync(path.join(dir, f), '\ntexte_source: modifié\n');
      },
    ],
    ['tiret long ajouté à la couverture', (wt) => appendFileSync(path.join(wt, 'data/couverture-themes.yaml'), '# note \u2014 parasite\n')],
    [
      'relecture d’une mesure ajoutée au journal (WR-06)',
      (wt) =>
        appendFileSync(
          path.join(wt, 'relecture/journal.jsonl'),
          `${JSON.stringify({ horodatage: '2026-11-26T09:00:00.000Z', action: 'marquer', cible: 'mesure:essai-fictif/sante-mesure-fictive', relecteur: "l'agent d'IA Claude", date: '2026-11-26', sha256: 'a'.repeat(64) })}\n`,
        ),
    ],
    ['archive ajoutée', (wt) => {
      mkdirSync(path.join(wt, 'archives'), { recursive: true });
      writeFileSync(path.join(wt, 'archives', 'parasite.txt'), 'x');
    }],
  ];
  for (const [nom, parasite] of parasites) {
    it(`écriture parasite (${nom}) : perimetre_ecriture, aucun commit`, async () => {
      const m = monde({ modifierAmont: nouvelle() });
      m.deps.apresEcriture = parasite;
      const r = await arret(m);
      assert.equal(r.code, 'perimetre_ecriture');
      assert.equal(git(m.worktree, ['status', '--porcelain']), '');
    });
  }

  it('ci:local rouge : ci_rouge, le commit local existe, rien n’est poussé', async () => {
    const m = monde({ modifierAmont: nouvelle(), ciLocal: 'rouge' });
    const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'ci_rouge');
    assert.notEqual(git(m.worktree, ['rev-parse', 'HEAD']), git(m.depot, ['rev-parse', 'origin/main']));
    assert.equal(git(m.origine, ['rev-parse', 'refs/heads/main']), git(m.depot, ['rev-parse', 'origin/main']));
  });

  it('verrou de ci:local tenu avant le lancement : verrou_pris, ci:local non lancé', async () => {
    const m = monde({ modifierAmont: nouvelle() });
    const verrou = path.join(m.home, '.cache', 'rtp', 'ci', '.verrou');
    mkdirSync(verrou, { recursive: true });
    writeFileSync(path.join(verrou, 'pid'), `${process.pid}\n`);
    const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'verrou_pris');
    assert.ok(!nomsAppels(m).some((l) => l.includes('ci-local.ts')));
  });

  it('verrou de ci:local apparu pendant le lancement : verrou_pris', async () => {
    const m = monde({ modifierAmont: nouvelle(), ciLocal: 'verrou' });
    assert.equal((await preparerPassage(m.deps, { mode: 'a_blanc' })).code, 'verrou_pris');
  });

  it('WR-08 : verrou relâché avant la relecture, message réel de ci:local : verrou_pris, jamais ci_rouge', async () => {
    const m = monde({ modifierAmont: nouvelle(), ciLocal: 'verrou_fini' });
    assert.equal((await preparerPassage(m.deps, { mode: 'a_blanc' })).code, 'verrou_pris');
  });

  it('WR-08 : verrou tout juste créé, sans fichier pid : verrou_pris, ci:local non lancé', async () => {
    const m = monde({ modifierAmont: nouvelle() });
    mkdirSync(path.join(m.home, '.cache', 'rtp', 'ci', '.verrou'), { recursive: true });
    const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'verrou_pris');
    assert.ok(!nomsAppels(m).some((l) => l.includes('ci-local.ts')));
  });

  it('tous les codes d’arrêt renvoyés appartiennent à la liste fermée', () => {
    for (const c of ['garde_volume', 'conflit_import', 'identite_ambigue', 'programme_signale', 'volume_anormal', 'doute_agent', 'source_inaccessible', 'controle_rouge', 'perimetre_ecriture', 'ci_rouge', 'ci_inachevee', 'verrou_pris', 'hors_ligne', 'main_non_deploye']) {
      assert.ok((CODES_ARRET as readonly string[]).includes(c), c);
    }
    // Décision d'Erwan du 2026-12-01 : ces deux codes ne sont plus jamais émis.
    for (const c of ['motif_a_decider', 'date_au_mois']) assert.ok(!(CODES_ARRET as readonly string[]).includes(c), c);
    const src = readFileSync(path.join(REPO_ROOT, 'scripts', 'lib', 'veille', 'auto.ts'), 'utf8');
    assert.ok(!src.includes("'motif_a_decider'") && !src.includes("'date_au_mois'"));
  });
});
