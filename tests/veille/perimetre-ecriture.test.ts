import { describe, it, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ligneRelectureAutorisee, ligneRelectureMesureAutorisee, verifierPerimetre, verifierPerimetreMesures, verifierPerimetreOuverture, verifierPerimetreReprise } from '../../scripts/lib/veille/perimetre-ecriture.ts';
import { ajouterMotif, ecartCorrespondancesAutorise } from '../../scripts/lib/veille/decider.ts';
import type { Executer } from '../../scripts/lib/veille/alertes.ts';

const executer: Executer = (commande, args, options) => {
  const r = spawnSync(commande, args, { cwd: options?.cwd, encoding: 'utf8' });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
};

const racine = mkdtempSync(path.join(tmpdir(), 'rtp-perimetre-'));
after(() => rmSync(racine, { recursive: true, force: true }));

const git = (...args: string[]): void => {
  const r = spawnSync('git', args, { cwd: racine, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
};
const ecrire = (rel: string, texte: string): void => {
  mkdirSync(path.dirname(path.join(racine, rel)), { recursive: true });
  writeFileSync(path.join(racine, rel), texte);
};
const indexer = (...rels: string[]): void => git('add', '--', ...rels);

const BASE: Record<string, string> = {
  'data/import/correspondances.yaml': 'version: 1\ncorrespondances:\n  a:\n    id: a-b\n',
  'data/couverture-themes.yaml': 'version: 1\ncandidats:\n  - id: a-b\n',
  'src/content/candidats/a.yaml': 'id: a-b\n',
  'src/content/couverture/sante.yaml': 'cases:\n  - candidat: a-b\n',
  'src/content/mesures/a/x.yaml': 'texte_source: "abc"\n',
  'src/content/sources/s.yaml': 'url: https://exemple.invalid/\n',
  'archives/x.txt': 'archive\n',
  'relecture/journal.jsonl': '{}\n',
  'ids.lock': 'a-b\n',
  LICENSE: 'licence\n',
  'src/pages/index.astro': '<p>x</p>\n',
};

beforeEach(() => {
  rmSync(path.join(racine, '.git'), { recursive: true, force: true });
  for (const [rel, texte] of Object.entries(BASE)) ecrire(rel, texte);
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
});

const AGENT = "l'agent d'IA Claude";
const relecture = (cible: string, relecteur = AGENT, action = 'marquer'): string =>
  JSON.stringify({ horodatage: '2026-11-26T10:00:00.000Z', action, cible, relecteur, date: '2026-11-26', sha256: 'a'.repeat(64) });

const raisonsDe = (): string[] => {
  const r = verifierPerimetre(racine, executer);
  return r.ok ? [] : r.raisons.map((x) => x.raison);
};

describe('verifierPerimetre', () => {
  it('accepte les écritures de l’automate', () => {
    ecrire('data/import/correspondances.yaml', `${BASE['data/import/correspondances.yaml']}  b:\n    id: c-d\n`);
    ecrire('src/content/candidats/c-d.yaml', 'id: c-d\n');
    ecrire('data/couverture-themes.yaml', `${BASE['data/couverture-themes.yaml']}  - id: c-d\n`);
    ecrire('relecture/journal.jsonl', `{}\n${relecture('case:sante/c-d')}\n${relecture('statut:c-d')}\n`);
    ecrire('ids.lock', 'a-b\nc-d\n');
    ecrire('data/dataset-datagouv.yaml', 'x: 1\n');
    ecrire('data/import/2027etmoi-candidats-2026-11-26-abc.json', '{"texte":"extrêmement — enfin"}\n');
    indexer('data', 'src/content/candidats', 'relecture', 'ids.lock');
    assert.deepEqual(verifierPerimetre(racine, executer), { ok: true });
  });

  it('refuse un fichier hors liste', () => {
    ecrire('src/pages/index.astro', '<p>y</p>\n');
    indexer('src/pages/index.astro');
    assert.deepEqual(raisonsDe(), ['hors_liste']);
  });

  it('refuse une archive modifiée', () => {
    ecrire('archives/x.txt', 'autre\n');
    indexer('archives/x.txt');
    assert.deepEqual(raisonsDe(), ['archives']);
  });

  it('refuse une mesure modifiée', () => {
    ecrire('src/content/mesures/a/x.yaml', 'titre: y\n');
    indexer('src/content/mesures/a/x.yaml');
    assert.ok(raisonsDe().includes('mesures'));
  });

  it('refuse une source modifiée', () => {
    ecrire('src/content/sources/s.yaml', 'url: https://exemple.invalid/b\n');
    indexer('src/content/sources/s.yaml');
    assert.ok(raisonsDe().includes('sources'));
  });

  it('refuse un texte_source ajouté dans un fichier autorisé', () => {
    ecrire('src/content/candidats/a.yaml', 'id: a-b\ntexte_source: "x"\n');
    indexer('src/content/candidats/a.yaml');
    assert.deepEqual(raisonsDe(), ['texte_source']);
  });

  it('refuse un texte_source retiré', () => {
    ecrire('src/content/mesures/a/x.yaml', 'a: 1\n');
    indexer('src/content/mesures/a/x.yaml');
    const r = raisonsDe();
    assert.ok(r.includes('texte_source') && r.includes('mesures'));
  });

  it('refuse une ligne existante de correspondances modifiée', () => {
    ecrire('data/import/correspondances.yaml', BASE['data/import/correspondances.yaml']?.replace('a-b', 'z-z') as string);
    indexer('data/import/correspondances.yaml');
    assert.deepEqual(raisonsDe(), ['correspondances_existantes']);
  });

  it('refuse une ligne existante de correspondances supprimée', () => {
    ecrire('data/import/correspondances.yaml', 'version: 1\ncorrespondances:\n');
    indexer('data/import/correspondances.yaml');
    assert.deepEqual(raisonsDe(), ['correspondances_existantes']);
  });

  it('refuse un tiret long ou moyen dans une ligne de gabarit', () => {
    ecrire('data/couverture-themes.yaml', `${BASE['data/couverture-themes.yaml']}    note: a \u2014 b\n`);
    indexer('data/couverture-themes.yaml');
    assert.deepEqual(raisonsDe(), ['tiret']);
    git('reset', '-q');
    ecrire('src/content/couverture/sante.yaml', `${BASE['src/content/couverture/sante.yaml']}    verifie_par: a \u2013 b\n`);
    indexer('src/content/couverture/sante.yaml');
    assert.deepEqual(raisonsDe(), ['tiret']);
  });

  it('refuse un mot interdit dans une ligne de gabarit', () => {
    ecrire('data/couverture-themes.yaml', `${BASE['data/couverture-themes.yaml']}    note: enfin une note\n`);
    indexer('data/couverture-themes.yaml');
    assert.deepEqual(raisonsDe(), ['mot_interdit']);
    git('reset', '-q');
    ecrire('data/couverture-themes.yaml', `${BASE['data/couverture-themes.yaml']}    note: extrêmement\n`);
    indexer('data/couverture-themes.yaml');
    assert.deepEqual(raisonsDe(), ['mot_interdit']);
  });

  it('refuse un fichier supprimé ou renommé', () => {
    rmSync(path.join(racine, 'src/content/candidats/a.yaml'));
    indexer('src/content/candidats/a.yaml');
    assert.deepEqual(raisonsDe(), ['suppression']);
    git('reset', '-q', '--hard');
    renameSync(path.join(racine, 'src/content/candidats/a.yaml'), path.join(racine, 'src/content/candidats/b.yaml'));
    git('add', '-A', 'src/content/candidats');
    assert.ok(raisonsDe().includes('suppression'));
  });

  it('WR-06 : sous relecture/, seules des relectures de statut ou de case par l\'agent sont acceptées', () => {
    assert.equal(ligneRelectureAutorisee(relecture('statut:c-d')), true);
    assert.equal(ligneRelectureAutorisee(relecture('case:sante/c-d')), true);
    assert.equal(ligneRelectureAutorisee(relecture('case:europe-et-monde/c-d')), true);
    for (const l of [
      relecture('mesure:c-d/sante-une-mesure'),
      relecture('statut:c-d', 'Erwan Henry'),
      relecture('statut:c-d', AGENT, 'retirer'),
      relecture('case:sante'),
      relecture('case:/c-d'),
      relecture('statut:'),
      relecture('statut:C D'),
      relecture('source:c-d'),
      '{}',
      'pas du JSON',
      '[1]',
    ]) assert.equal(ligneRelectureAutorisee(l), false, l);
  });

  for (const [nom, ligne] of [
    ['relecture d\'une mesure', relecture('mesure:a-b/sante-une-mesure')],
    ['autre relecteur', relecture('statut:a-b', 'Erwan Henry')],
    ['ligne illisible', 'pas du JSON'],
  ] as const) {
    it(`WR-06 : refuse une ligne ajoutée au journal de relecture (${nom})`, () => {
      ecrire('relecture/journal.jsonl', `${BASE['relecture/journal.jsonl']}${relecture('statut:a-b')}\n${ligne}\n`);
      indexer('relecture/journal.jsonl');
      assert.deepEqual(raisonsDe(), ['relecture']);
    });
  }

  it('WR-06 : refuse une ligne retirée du journal et tout autre fichier sous relecture/', () => {
    ecrire('relecture/journal.jsonl', '');
    indexer('relecture/journal.jsonl');
    assert.deepEqual(raisonsDe(), ['relecture']);
    git('reset', '-q', '--hard');
    ecrire('relecture/notes.jsonl', `${relecture('statut:a-b')}\n`);
    indexer('relecture/notes.jsonl');
    assert.deepEqual(raisonsDe(), ['hors_liste']);
  });

  it('ne cite jamais le contenu des lignes dans ses raisons', () => {
    ecrire('data/couverture-themes.yaml', `${BASE['data/couverture-themes.yaml']}    note: SECRETXYZ \u2014\n`);
    indexer('data/couverture-themes.yaml');
    const r = verifierPerimetre(racine, executer);
    assert.ok(!JSON.stringify(r).includes('SECRETXYZ'));
  });
});

// Quick 261201-f0h : seule modification admise d'une ligne existante de correspondances.yaml, l'ajout d'un motif fermé
// dans une ligne sans motif (décision d'Erwan du 2026-12-01). Clés jouets `a`, `b` seulement.
const TABLE = 'version: 1\ncorrespondances:\n  a:\n    id: a-b\n    prenom: A\n    type_source_statut: presse\n  b:\n    id: c-d\n    motif: retrait\n    type_source_statut: presse\n';
const NOUVELLE = '  e:\n    id: e-f\n    type_source_statut: presse\n';
const dansA = (ligne: string): string => TABLE.replace('    prenom: A\n', `    prenom: A\n${ligne}\n`);
const REFUS: [string, string][] = [
  ['valeur hors liste', dansA('    motif: autre')],
  ['deux lignes motif dans la même ligne', dansA('    motif: retrait\n    motif: ralliement')],
  ['motif inséré dans une ligne qui en a déjà un', TABLE.replace('    id: c-d\n', '    id: c-d\n    motif: ralliement\n')],
  ['autre ligne insérée dans une ligne existante', dansA('    prenom: X')],
  ['ligne existante modifiée', TABLE.replace('id: a-b', 'id: z-z')],
  ['ligne existante supprimée', TABLE.replace('    prenom: A\n', '')],
  ['motif inséré hors de tout bloc', TABLE.replace('correspondances:\n', '    motif: retrait\ncorrespondances:\n')],
  ['clé existante ajoutée de nouveau en fin', `${TABLE}  a:\n    id: a-b\n`],
  ['motif avec espace final', dansA('    motif: retrait ')],
];

describe('ecartCorrespondancesAutorise', () => {
  it('admis : inchangé, ajout en fin, motif fermé inséré dans une ligne sans motif', () => {
    assert.equal(ecartCorrespondancesAutorise(TABLE, TABLE), true);
    assert.equal(ecartCorrespondancesAutorise(TABLE, `${TABLE}${NOUVELLE}`), true);
    const motif = ajouterMotif(TABLE, 'a', 'retrait');
    assert.match(motif, /prenom: A\n {4}motif: retrait\n {4}type_source_statut: presse\n {2}b:/);
    assert.equal(ecartCorrespondancesAutorise(TABLE, motif), true);
    assert.equal(ecartCorrespondancesAutorise(TABLE, `${motif}${NOUVELLE}`), true);
    for (const m of ['retrait', 'elimine_primaire', 'ralliement', 'non_candidat']) assert.equal(ecartCorrespondancesAutorise(TABLE, dansA(`    motif: ${m}`)), true, m);
  });
  it('admis : motif en fin de bloc d\'une ligne sans type_source_statut, au milieu ou en fin de fichier', () => {
    const fin = 'version: 1\ncorrespondances:\n  a:\n    id: a-b\n';
    assert.equal(ecartCorrespondancesAutorise(fin, ajouterMotif(fin, 'a', 'ralliement')), true);
    assert.equal(ecartCorrespondancesAutorise(fin, `${ajouterMotif(fin, 'a', 'ralliement')}${NOUVELLE}`), true);
    const milieu = `${fin}  b:\n    id: c-d\n`;
    assert.equal(ecartCorrespondancesAutorise(milieu, ajouterMotif(milieu, 'a', 'non_candidat')), true);
  });
  for (const [nom, apres] of REFUS) {
    it(`refus : ${nom}`, () => {
      assert.equal(ecartCorrespondancesAutorise(TABLE, apres), false);
    });
  }
});

describe('verifierPerimetre : motif inséré dans correspondances.yaml', () => {
  const poserTable = (): void => {
    ecrire('data/import/correspondances.yaml', TABLE);
    indexer('data/import/correspondances.yaml');
    git('commit', '-q', '-m', 'table jouette');
  };
  it('insertion d\'un motif fermé dans `a` : acceptée, avec ou sans nouvelle ligne en fin', () => {
    poserTable();
    ecrire('data/import/correspondances.yaml', ajouterMotif(TABLE, 'a', 'ralliement'));
    indexer('data/import/correspondances.yaml');
    assert.deepEqual(verifierPerimetre(racine, executer), { ok: true });
    ecrire('data/import/correspondances.yaml', `${ajouterMotif(TABLE, 'a', 'ralliement')}${NOUVELLE}`);
    indexer('data/import/correspondances.yaml');
    assert.deepEqual(verifierPerimetre(racine, executer), { ok: true });
  });
  for (const [nom, apres] of REFUS) {
    it(`refus noté correspondances_existantes : ${nom}`, () => {
      poserTable();
      ecrire('data/import/correspondances.yaml', apres);
      indexer('data/import/correspondances.yaml');
      assert.ok(raisonsDe().includes('correspondances_existantes'));
    });
  }
});

// Quick 261208-gbf : garde étroite du commit de reprise des brouillons de l'automate. Fiche inventée `essai-un`.
describe('verifierPerimetreReprise', () => {
  const CHEMIN = 'src/content/candidats/essai-un.yaml';
  const FICHE = `id: essai-un
statuts:
  - code: pressenti
    date: 2026-06-01
    source:
      url: https://exemple.invalid/a
    statut_relecture: relu
    relecteur: Test
    date_relecture: 2026-06-02
  - code: declare
    date: 2026-11-25
    source:
      url: https://exemple.invalid/b
      date_consultation: 2026-11-20
    statut_relecture: brouillon
site_officiel: https://exemple.invalid/
`;
  const relue = (relecteur = AGENT): string =>
    FICHE.replace('date_consultation: 2026-11-20\n    statut_relecture: brouillon\n', `date_consultation: 2026-11-20\n    statut_relecture: relu\n    relecteur: ${relecteur}\n    date_relecture: 2026-12-08\n`);
  const JOURNAL = `${BASE['relecture/journal.jsonl']}${relecture('statut:essai-un')}\n`;
  const poser = (fiche = FICHE): void => {
    ecrire(CHEMIN, fiche);
    indexer(CHEMIN);
    git('commit', '-q', '-m', 'fiche jouette');
  };
  const reprise = (fiche: string, journal = JOURNAL, fiches: readonly string[] = ['essai-un']): string[] => {
    ecrire(CHEMIN, fiche);
    ecrire('relecture/journal.jsonl', journal);
    indexer(CHEMIN, 'relecture/journal.jsonl');
    const r = verifierPerimetreReprise(racine, executer, fiches);
    return r.ok ? [] : [...new Set(r.raisons.map((x) => x.raison))];
  };

  it('accepte brouillon vers relu du statut retenu, plus une ligne de journal statut:<fiche>', () => {
    poser();
    assert.deepEqual(reprise(relue()), []);
  });
  it('refuse : fiche non ciblée modifiée', () => {
    poser();
    ecrire('src/content/candidats/a.yaml', 'id: a-b\nnom: X\n');
    indexer('src/content/candidats/a.yaml');
    assert.deepEqual(reprise(relue()), ['reprise']);
    git('reset', '-q', '--hard');
    assert.deepEqual(reprise(relue(), JOURNAL, []), ['reprise']);
  });
  for (const [nom, fiche] of [
    ['autre champ du statut ciblé', relue().replace('date_consultation: 2026-11-20', 'date_consultation: 2026-11-21')],
    ['date du statut ciblé', relue().replace('date: 2026-11-25', 'date: 2026-11-26')],
    ['source du statut ciblé', relue().replace('https://exemple.invalid/b', 'https://exemple.invalid/c')],
    ['motif ajouté au statut ciblé', relue().replace('  - code: declare\n', '  - code: declare\n    motif: retrait\n')],
    ['autre statut de la fiche', relue().replace('relecteur: Test', 'relecteur: Autre')],
    ['clé de premier niveau', relue().replace('site_officiel: https://exemple.invalid/', 'site_officiel: https://exemple.invalid/x')],
    ['relecteur différent', relue('Erwan Henry')],
    ['statut laissé en brouillon', FICHE.replace('site_officiel', 'nom: X\nsite_officiel')],
  ] as const) {
    it(`refuse : ${nom}`, () => {
      poser();
      assert.deepEqual(reprise(fiche), ['reprise']);
    });
  }
  it('refuse : statut déjà relu dans HEAD', () => {
    poser(relue());
    assert.deepEqual(reprise(relue().replace('date_relecture: 2026-12-08', 'date_relecture: 2026-12-09'), JOURNAL), ['reprise']);
  });
  for (const [nom, journal] of [
    ['relecture d\'une case', `${BASE['relecture/journal.jsonl']}${relecture('case:sante/essai-un')}\n`],
    ['statut d\'une autre fiche', `${BASE['relecture/journal.jsonl']}${relecture('statut:a-b')}\n`],
    ['autre relecteur', `${BASE['relecture/journal.jsonl']}${relecture('statut:essai-un', 'Erwan Henry')}\n`],
    ['deux lignes pour la fiche', `${JOURNAL}${relecture('statut:essai-un')}\n`],
    ['ligne retirée', relecture('statut:essai-un') + '\n'],
    ['aucune ligne', BASE['relecture/journal.jsonl'] as string],
  ] as const) {
    it(`refuse au journal : ${nom}`, () => {
      poser();
      assert.deepEqual(reprise(relue(), journal), ['reprise']);
    });
  }
  for (const rel of ['data/couverture-themes.yaml', 'ids.lock', 'data/import/correspondances.yaml']) {
    it(`refuse un fichier hors des deux chemins : ${rel}`, () => {
      poser();
      ecrire(rel, `${BASE[rel]}x: 1\n`);
      indexer(rel);
      assert.deepEqual(reprise(relue()), ['reprise']);
    });
  }
  it('refuse un fichier ajouté, supprimé ou renommé', () => {
    poser();
    ecrire('src/content/candidats/essai-deux.yaml', 'id: essai-deux\n');
    indexer('src/content/candidats/essai-deux.yaml');
    assert.deepEqual(reprise(relue(), JOURNAL, ['essai-un', 'essai-deux']), ['reprise']);
    git('reset', '-q', '--hard');
    rmSync(path.join(racine, 'src/content/candidats/a.yaml'));
    indexer('src/content/candidats/a.yaml');
    assert.ok(reprise(relue()).includes('suppression'));
    git('reset', '-q', '--hard');
    renameSync(path.join(racine, CHEMIN), path.join(racine, 'src/content/candidats/essai-trois.yaml'));
    git('add', '-A', 'src/content/candidats');
    const r = verifierPerimetreReprise(racine, executer, ['essai-un']);
    assert.ok(!r.ok && r.raisons.some((x) => x.raison === 'suppression'));
  });
  it('refuse un texte_source ajouté, sans citer le contenu des lignes', () => {
    poser();
    const r = reprise(`${relue()}texte_source: "SECRETXYZ"\n`);
    assert.ok(r.includes('texte_source') && r.includes('reprise'));
    assert.ok(!JSON.stringify(verifierPerimetreReprise(racine, executer, ['essai-un'])).includes('SECRETXYZ'));
  });
});

describe('verifierPerimetreMesures (quick 261211-3o6)', () => {
  const DEUX = "deux agents d'IA Claude";
  const ID = 'essai-fictif/guichet-essai';
  const CHEMIN = `src/content/mesures/${ID}.yaml`;
  const MESURE = `version_schema: 1
id: ${ID}
candidat: essai-fictif
theme: sante
titre: Guichet fictif
texte_source: Nous ouvrirons un guichet fictif dans chaque ville de test.
source: source-fictive
redactions:
  resume: Résumé fictif.
statut_relecture: brouillon
`;
  const relue = (relecteur = DEUX, m = MESURE): string =>
    m.replace('statut_relecture: brouillon\n', `statut_relecture: relu\nrelecteur: ${relecteur}\ndate_relecture: 2026-12-11\n`);
  const ligne = (cible = `mesure:${ID}`, relecteur = DEUX, action = 'marquer'): string =>
    JSON.stringify({ horodatage: '2026-12-11T10:00:00.000Z', action, cible, relecteur, date: '2026-12-11', sha256: 'b'.repeat(64) });
  const JOURNAL = `${BASE['relecture/journal.jsonl']}${ligne()}\n`;
  const poser = (m = MESURE): void => {
    ecrire(CHEMIN, m);
    indexer(CHEMIN);
    git('commit', '-q', '-m', 'mesure jouette');
  };
  const revue = (m: string, journal = JOURNAL, ids: readonly string[] = [ID]): string[] => {
    ecrire(CHEMIN, m);
    ecrire('relecture/journal.jsonl', journal);
    indexer(CHEMIN, 'relecture/journal.jsonl');
    const r = verifierPerimetreMesures(racine, executer, ids);
    return r.ok ? [] : [...new Set(r.raisons.map((x) => x.raison))];
  };

  it('accepte exactement les trois lignes et une ligne de journal par mesure', () => {
    poser();
    assert.deepEqual(revue(relue()), []);
    assert.equal(ligneRelectureMesureAutorisee(ligne()), true);
  });
  for (const [nom, m] of [
    ['relecteur différent', relue("l'agent d'IA Claude")],
    ['titre modifié', relue().replace('titre: Guichet fictif', 'titre: Guichet fictif bis')],
    ['résumé modifié', relue().replace('resume: Résumé fictif.', 'resume: Résumé fictif modifié.')],
    ['id interne différent du chemin', relue(DEUX, MESURE.replace(`id: ${ID}`, 'id: essai-fictif/autre-essai'))],
    ['mesure laissée en brouillon avec un autre champ', MESURE.replace('theme: sante', 'theme: travail')],
  ] as const) {
    it(`refuse : ${nom}`, () => {
      poser();
      assert.deepEqual(revue(m), ['revue_mesures']);
    });
  }
  it('refuse : texte_source touché (raison texte_source)', () => {
    poser();
    const r = revue(relue().replace('chaque ville de test', 'chaque ville'));
    assert.ok(r.includes('texte_source') && r.includes('revue_mesures'));
  });
  it('refuse : statut avant différent de brouillon', () => {
    poser(MESURE.replace('statut_relecture: brouillon', 'statut_relecture: relu\nrelecteur: Test\ndate_relecture: 2026-12-01'));
    assert.deepEqual(revue(relue().replace('relecteur: Test\n', '')), ['revue_mesures']);
  });
  it('refuse : mesure non ciblée, fichier hors src/content/mesures', () => {
    poser();
    assert.deepEqual(revue(relue(), JOURNAL, ['essai-fictif/autre-essai']), ['revue_mesures']);
    git('reset', '-q', '--hard');
    ecrire('src/content/candidats/a.yaml', 'id: a-b\nnom: X\n');
    indexer('src/content/candidats/a.yaml');
    assert.deepEqual(revue(relue()), ['revue_mesures']);
  });
  for (const [nom, journal] of [
    ['ligne en double', `${JOURNAL}${ligne()}\n`],
    ['ligne d\'une autre cible', `${BASE['relecture/journal.jsonl']}${ligne('mesure:essai-fictif/autre-essai')}\n`],
    ['ligne d\'un statut', `${BASE['relecture/journal.jsonl']}${ligne('statut:essai-fictif')}\n`],
    ['autre relecteur', `${BASE['relecture/journal.jsonl']}${ligne(`mesure:${ID}`, 'Erwan Henry')}\n`],
    ['autre action', `${BASE['relecture/journal.jsonl']}${ligne(`mesure:${ID}`, DEUX, 'retirer')}\n`],
    ['ligne retirée', `${ligne()}\n`],
    ['aucune ligne', BASE['relecture/journal.jsonl'] as string],
  ] as const) {
    it(`refuse au journal : ${nom}`, () => {
      poser();
      assert.deepEqual(revue(relue(), journal), ['revue_mesures']);
    });
  }
  it('refuse : suppression (raison suppression)', () => {
    poser();
    rmSync(path.join(racine, 'src/content/mesures/a/x.yaml'));
    indexer('src/content/mesures/a/x.yaml');
    assert.ok(revue(relue()).includes('suppression'));
  });
  it('ligneRelectureAutorisee refuse toujours une ligne mesure: (garde de l\'import inchangée)', () => {
    assert.equal(ligneRelectureAutorisee(ligne()), false);
    assert.equal(ligneRelectureAutorisee(ligne(`mesure:${ID}`, AGENT)), false);
  });
});

describe('verifierPerimetreOuverture (quick 261211-4n4)', () => {
  const DEUX = "deux agents d'IA Claude";
  const T = 'essai-theme';
  const ID = 'essai-fictif/guichet-essai';
  const MES = `src/content/mesures/${ID}.yaml`;
  const THEME_F = `src/content/themes/${T}.yaml`;
  const COUV = `src/content/couverture/${T}.yaml`;
  const LISTE = 'config/publication.yml';
  const LISTE_AVANT = '# liste\nthemes_ouverts:\n  - sante\n\nrevue_mesures_active: true\n';
  const LISTE_APRES = '# liste\nthemes_ouverts:\n  - sante\n  - essai-theme\n\nrevue_mesures_active: true\n';
  const THEME_AVANT = `version_schema: 1\nid: ${T}\nnom: Thème d'essai fictif\nordre: 99\nstatut_relecture: brouillon\n`;
  const THEME_APRES = `version_schema: 1\nid: ${T}\nnom: Thème d'essai fictif\nordre: 99\nstatut_relecture: publie\nrelecteur: ${DEUX}\ndate_relecture: 2026-12-11\n`;
  const MESURE = `version_schema: 1\nid: ${ID}\ncandidat: essai-fictif\ntheme: ${T}\ntitre: Guichet fictif\ntexte_source: Nous ouvrirons un guichet fictif.\nsource: source-fictive\nstatut_relecture: relu\nrelecteur: ${DEUX}\ndate_relecture: 2026-12-10\n`;
  const MESURE_PUBLIEE = MESURE.replace('statut_relecture: relu\n', 'statut_relecture: publie\n');
  const COUV_AVANT = `version_schema: 1\nid: ${T}\ntheme: ${T}\ncases:\n  - candidat: essai-fictif\n    etat: programme_non_publie\n    verifie_le: 2026-12-01\n    verifie_par: ${DEUX}\n  - candidat: essai-autre\n    etat: programme_non_publie\n    verifie_le: 2026-12-01\n    verifie_par: ${DEUX}\n`;
  const COUV_APRES = COUV_AVANT.replace('  - candidat: essai-fictif\n    etat: programme_non_publie\n    verifie_le: 2026-12-01\n', '  - candidat: essai-fictif\n    etat: mesures\n    verifie_le: 2026-12-11\n');
  const ligne = (cible: string, relecteur = DEUX, action = 'publier'): string =>
    JSON.stringify({ horodatage: '2026-12-11T10:00:00.000Z', action, cible, relecteur, date: '2026-12-11', sha256: 'c'.repeat(64) });
  const JOURNAL = (...cibles: string[]): string => `${BASE['relecture/journal.jsonl']}${cibles.map((c) => `${ligne(c)}\n`).join('')}`;
  const CIBLES = [`mesure:${ID}`, `theme:${T}`];
  const poser = (avec: Record<string, string> = {}): void => {
    const f = { [LISTE]: LISTE_AVANT, [THEME_F]: THEME_AVANT, [MES]: MESURE, [COUV]: COUV_AVANT, ...avec };
    for (const [rel, t] of Object.entries(f)) ecrire(rel, t);
    indexer(...Object.keys(f));
    git('commit', '-q', '-m', 'thème jouet');
  };
  const ouvrir = (fichiers: Record<string, string>, cible: { mesures?: string[]; cases?: string[] } = {}): string[] => {
    for (const [rel, t] of Object.entries(fichiers)) ecrire(rel, t);
    indexer(...Object.keys(fichiers));
    const r = verifierPerimetreOuverture(racine, executer, { theme: T, mesures: cible.mesures ?? [ID], cases: cible.cases ?? [] });
    return r.ok ? [] : [...new Set(r.raisons.map((x) => x.raison))];
  };
  const NOMINAL = (): Record<string, string> => ({ [LISTE]: LISTE_APRES, [THEME_F]: THEME_APRES, [MES]: MESURE_PUBLIEE, 'relecture/journal.jsonl': JOURNAL(...CIBLES) });

  it('accepte : une ligne de liste, thème publié, mesure relu -> publie, journal publier', () => {
    poser();
    assert.deepEqual(ouvrir(NOMINAL()), []);
  });
  it('accepte : liste vide en flux remplacée par la liste d’un élément', () => {
    poser({ [LISTE]: 'themes_ouverts: []\n' });
    assert.deepEqual(ouvrir({ ...NOMINAL(), [LISTE]: 'themes_ouverts:\n  - essai-theme\n' }), []);
  });
  it('accepte : case listée passée à mesures, avec sa ligne de journal', () => {
    poser();
    assert.deepEqual(ouvrir({ ...NOMINAL(), [COUV]: COUV_APRES, 'relecture/journal.jsonl': JOURNAL(...CIBLES, `case:${T}/essai-fictif`) }, { cases: ['essai-fictif'] }), []);
  });

  const REFUS: [string, () => Record<string, string>, { mesures?: string[]; cases?: string[] }?][] = [
    ['autre fichier (source)', () => ({ ...NOMINAL(), 'src/content/sources/s.yaml': 'url: https://exemple.invalid/x\n' })],
    ['archive', () => ({ ...NOMINAL(), 'archives/x.txt': 'autre\n' })],
    ['autre thème', () => ({ ...NOMINAL(), 'src/content/couverture/sante.yaml': 'cases:\n  - candidat: c-d\n' })],
    ['autre mesure', () => ({ ...NOMINAL(), 'src/content/mesures/a/x.yaml': 'texte_source: "abc"\nx: 1\n' })],
    ['data/', () => ({ ...NOMINAL(), 'data/couverture-themes.yaml': 'version: 1\ncandidats: []\n' })],
    ['deux lignes ajoutées à la liste', () => ({ ...NOMINAL(), [LISTE]: LISTE_APRES.replace('  - essai-theme\n', '  - essai-theme\n  - autre\n') })],
    ['une ligne retirée de la liste', () => ({ ...NOMINAL(), [LISTE]: LISTE_APRES.replace('  - sante\n', '') })],
    ['mesure d’un autre thème', () => ({ ...NOMINAL(), [MES]: MESURE_PUBLIEE.replace(`theme: ${T}`, 'theme: sante') })],
    ['autre champ de la mesure changé', () => ({ ...NOMINAL(), [MES]: MESURE_PUBLIEE.replace('titre: Guichet fictif', 'titre: Guichet fictif bis') })],
    ['texte_source touché', () => ({ ...NOMINAL(), [MES]: MESURE_PUBLIEE.replace('guichet fictif.', 'guichet.') })],
    ['case non listée changée', () => ({ ...NOMINAL(), [COUV]: COUV_APRES, 'relecture/journal.jsonl': JOURNAL(...CIBLES, `case:${T}/essai-fictif`) })],
    ['autre relecteur du thème', () => ({ ...NOMINAL(), [THEME_F]: THEME_APRES.replace(`relecteur: ${DEUX}`, 'relecteur: Erwan Henry') })],
    ['autre champ du thème', () => ({ ...NOMINAL(), [THEME_F]: THEME_APRES.replace('ordre: 99', 'ordre: 1') })],
    ['journal : ligne en double', () => ({ ...NOMINAL(), 'relecture/journal.jsonl': JOURNAL(...CIBLES, `theme:${T}`) })],
    ['journal : ligne manquante', () => ({ ...NOMINAL(), 'relecture/journal.jsonl': JOURNAL(`theme:${T}`) })],
    ['journal : autre action', () => ({ ...NOMINAL(), 'relecture/journal.jsonl': `${BASE['relecture/journal.jsonl']}${ligne(`mesure:${ID}`, DEUX, 'marquer')}\n${ligne(`theme:${T}`)}\n` })],
    ['journal : autre relecteur', () => ({ ...NOMINAL(), 'relecture/journal.jsonl': `${BASE['relecture/journal.jsonl']}${ligne(`mesure:${ID}`, 'Erwan Henry')}\n${ligne(`theme:${T}`)}\n` })],
    ['journal : ligne retirée', () => ({ ...NOMINAL(), 'relecture/journal.jsonl': CIBLES.map((c) => `${ligne(c)}\n`).join('') })],
  ];
  for (const [nom, fichiers, cible] of REFUS) {
    it(`refuse : ${nom}`, () => {
      poser();
      const r = ouvrir(fichiers(), cible);
      assert.ok(r.length > 0 && r.every((x) => x === 'ouverture' || x === 'texte_source'), r.join(','));
      if (nom === 'texte_source touché') assert.ok(r.includes('texte_source'));
    });
  }
  it('refuse : mesure qui passe de brouillon à publie', () => {
    poser({ [MES]: MESURE.replace(`statut_relecture: relu\nrelecteur: ${DEUX}\ndate_relecture: 2026-12-10\n`, 'statut_relecture: brouillon\n') });
    assert.deepEqual(ouvrir(NOMINAL()), ['ouverture']);
  });
  it('refuse : fichier supprimé ou renommé (raison suppression)', () => {
    poser();
    rmSync(path.join(racine, 'src/content/mesures/a/x.yaml'));
    indexer('src/content/mesures/a/x.yaml');
    assert.ok(ouvrir(NOMINAL()).includes('suppression'));
    git('reset', '-q', '--hard');
    renameSync(path.join(racine, 'archives/x.txt'), path.join(racine, 'archives/y.txt'));
    git('add', '-A', '--', 'archives');
    assert.ok(ouvrir(NOMINAL()).includes('suppression'));
  });
});
