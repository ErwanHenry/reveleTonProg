import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lireCouverture } from '../../scripts/lib/couverture.ts';
import {
  NOTE_GABARIT,
  RELECTEUR_AGENT,
  RELECTEUR_MESURES,
  CasesNonVerifiees,
  ecartsCouverture,
  ecrireCasesManquantes,
  ecrireCorrespondances,
  ecrireMotifs,
  EcritureRefusee,
  relireMesuresParAgents,
  relireParAgent,
  synchroniserCouverture,
} from '../../scripts/lib/veille/ecriture-auto.ts';
import { lireYamlPlafonne } from '../../src/lib/content-core/yaml-plafonne.ts';
import { empreinteMesure } from '../../scripts/lib/relecture/etat.ts';
import { relecteurValide } from '../../scripts/lib/relecture/editer.ts';
import { corpusRelecture, nettoyerCorpusRelecture } from '../helpers/corpus-relecture.ts';
import { THEMES_SPEC } from '../../scripts/lib/couverture.ts';

// Tout se passe sur une COPIE du corpus réel dans un dossier temporaire : le dépôt n'est jamais modifié.

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const dossiers: string[] = [];
after(() => {
  for (const d of dossiers) rmSync(d, { recursive: true, force: true });
});

function copie(): string {
  const racine = mkdtempSync(path.join(tmpdir(), 'rtp-ecriture-'));
  dossiers.push(racine);
  for (const p of ['data', 'src/content', 'schemas', 'relecture', 'ids.lock']) {
    cpSync(path.join(REPO, p), path.join(racine, p), { recursive: true });
  }
  return racine;
}
const lire = (racine: string, rel: string): string => readFileSync(path.join(racine, rel), 'utf8');
/** Personne examinée par les deux agents dans le passage simulé (WR-05). */
const VERIFIE: ReadonlySet<string> = new Set(['jean-dupont']);

function ficheFictive(statut: string, date: string, relu: boolean): string {
  return [
    'version_schema: 1',
    'id: jean-dupont',
    'prenom: Jean',
    'nom: Dupont',
    'nom_tri: Dupont',
    'parti: Parti fictif',
    'parti_source:',
    '  type: parti',
    '  url: https://exemple.invalid/parti',
    '  date_consultation: 2026-10-28',
    'statuts:',
    `  - code: ${statut}`,
    `    date: ${date}`,
    '    source:',
    '      type: parti',
    '      titre: Parti fictif',
    '      url: https://exemple.invalid/annonce',
    '      date_publication: 2026-06-01',
    '      date_consultation: 2026-10-28',
    `    statut_relecture: ${relu ? 'relu' : 'brouillon'}`,
    ...(relu ? ["    relecteur: l'agent d'IA Claude", '    date_relecture: 2026-11-17'] : []),
    '',
  ].join('\n');
}
function ajouterFiche(racine: string, statut = 'declare', date = '2026-11-20'): void {
  writeFileSync(path.join(racine, 'src/content/candidats/jean-dupont.yaml'), ficheFictive(statut, date, false));
  appendFileSync(path.join(racine, 'ids.lock'), 'jean-dupont\n');
}

/** Blocs `  - id:` du fichier de couverture, par identifiant. */
function blocs(texte: string): Map<string, string> {
  const out = new Map<string, string>();
  const l = texte.split('\n');
  const idx = l.map((x, i) => (/^ {2}- id: /.test(x) ? i : -1)).filter((i) => i >= 0);
  const fin = l.findIndex((x) => x === 'pilote:');
  idx.forEach((d, k) => out.set((l[d] as string).slice(8).trim(), l.slice(d, idx[k + 1] ?? fin).join('\n')));
  return out;
}

describe('ecrireCorrespondances', () => {
  const ligne = { idAmont: 'dupont-j', entree: { id: 'jean-dupont', prenom: 'Jean', nom: 'Dupont', nom_tri: 'Dupont', type_source_statut: 'parti' as const } };

  it('ajoute en fin sans toucher aux octets d’avant', () => {
    const racine = copie();
    const avant = lire(racine, 'data/import/correspondances.yaml');
    ecrireCorrespondances(racine, [ligne]);
    const apres = lire(racine, 'data/import/correspondances.yaml');
    assert.ok(apres.startsWith(avant));
    assert.match(apres.slice(avant.length), /^ {2}dupont-j:\n {4}id: jean-dupont\n/);
  });

  it('refuse un idAmont déjà présent et laisse le fichier inchangé', () => {
    const racine = copie();
    ecrireCorrespondances(racine, [ligne]);
    const avant = lire(racine, 'data/import/correspondances.yaml');
    assert.throws(() => ecrireCorrespondances(racine, [ligne]), /existe déjà/);
    assert.equal(lire(racine, 'data/import/correspondances.yaml'), avant);
  });

  it('refuse un identifiant de fiche déjà pris', () => {
    const racine = copie();
    const avant = lire(racine, 'data/import/correspondances.yaml');
    assert.throws(() => ecrireCorrespondances(racine, [{ ...ligne, idAmont: 'autre-amont', entree: { ...ligne.entree, id: 'olivier-faure' } }]), /existe déjà/);
    assert.equal(lire(racine, 'data/import/correspondances.yaml'), avant);
  });
});

// Quick 261201-f0h : motif d'un désistement écrit par gabarit dans une ligne existante sans motif. Table jouette.
describe('ecrireMotifs', () => {
  const TABLE = [
    'version: 1',
    'correspondances:',
    '  a:',
    '    id: essai-fictif',
    '    prenom: Essai',
    '    nom: Fictif',
    '    nom_tri: Fictif',
    '    type_source_statut: presse',
    '  b:',
    '    id: autre-fictif',
    '    prenom: Autre',
    '    nom: Fictif',
    '    nom_tri: Fictif',
    '    motif: retrait',
    '    type_source_statut: presse',
    '',
  ].join('\n');
  function jouet(): string {
    const racine = mkdtempSync(path.join(tmpdir(), 'rtp-motifs-'));
    dossiers.push(racine);
    mkdirSync(path.join(racine, 'data', 'import'), { recursive: true });
    writeFileSync(path.join(racine, 'data/import/correspondances.yaml'), TABLE);
    return racine;
  }

  it('écrit la ligne motif avant type_source_statut, octets du reste inchangés', () => {
    const racine = jouet();
    ecrireMotifs(racine, [{ idAmont: 'a', motif: 'ralliement' }]);
    const apres = lire(racine, 'data/import/correspondances.yaml');
    assert.equal(apres, TABLE.replace('    nom_tri: Fictif\n    type_source_statut: presse\n  b:', '    nom_tri: Fictif\n    motif: ralliement\n    type_source_statut: presse\n  b:'));
    assert.equal(apres.replace('    motif: ralliement\n', ''), TABLE);
  });

  for (const [nom, motifs] of [
    ['ligne absente', [{ idAmont: 'z', motif: 'retrait' }]],
    ['ligne qui a déjà un motif', [{ idAmont: 'b', motif: 'ralliement' }]],
    ['valeur hors liste', [{ idAmont: 'a', motif: 'autre' }]],
    ['deux motifs pour la même ligne', [{ idAmont: 'a', motif: 'retrait' }, { idAmont: 'a', motif: 'ralliement' }]],
  ] as const) {
    it(`refuse (${nom}) et laisse le fichier inchangé`, () => {
      const racine = jouet();
      assert.throws(() => ecrireMotifs(racine, motifs as unknown as Parameters<typeof ecrireMotifs>[1]), EcritureRefusee);
      assert.equal(lire(racine, 'data/import/correspondances.yaml'), TABLE);
    });
  }
});

describe('couverture réalignée sur le périmètre', () => {
  it('le dépôt réel est aligné', () => {
    assert.deepEqual(ecartsCouverture(copie()), { aAjouter: [], aRetirer: [] });
  });

  it('ajoute une personne entrée à sa place en collation française, le reste inchangé octet pour octet', () => {
    const racine = copie();
    const avant = lire(racine, 'data/couverture-themes.yaml');
    ajouterFiche(racine);
    assert.deepEqual(ecartsCouverture(racine).aAjouter, ['jean-dupont']);
    const r = synchroniserCouverture(racine, { 'jean-dupont': ['https://exemple.invalid/a'] }, '2026-11-26');
    assert.deepEqual(r, { ajoutes: ['jean-dupont'], retires: [] });
    const apres = lire(racine, 'data/couverture-themes.yaml');
    assert.deepEqual(lireCouverture(apres).problemes, []);
    const ids = [...blocs(apres).keys()];
    const i = ids.indexOf('jean-dupont');
    assert.ok(i > 0 && i < ids.length - 1);
    const avantBlocs = blocs(avant);
    const apresBlocs = blocs(apres);
    for (const [id, b] of avantBlocs) assert.equal(apresBlocs.get(id), b, id);
    assert.equal(apresBlocs.size, avantBlocs.size + 1);
    assert.deepEqual(ecartsCouverture(racine), { aAjouter: [], aRetirer: [] });
  });

  it('écrit un bloc gabarit : aucun_site, dix cellules aucun avec la note gabarit', () => {
    const racine = copie();
    ajouterFiche(racine);
    synchroniserCouverture(racine, { 'jean-dupont': ['https://exemple.invalid/a'] }, '2026-11-26');
    const { data } = lireCouverture(lire(racine, 'data/couverture-themes.yaml'));
    const c = data.candidats.find((x) => x.id === 'jean-dupont');
    assert.ok(c);
    assert.equal(c.acces, 'aucun_site');
    assert.deepEqual(c.urls_bloquees, []);
    assert.deepEqual(c.sources, []);
    assert.deepEqual(c.urls_consultees, ['https://exemple.invalid/a']);
    for (const t of THEMES_SPEC) {
      assert.equal(c.cellules[t.id]?.niveau, 'aucun');
      assert.equal(c.cellules[t.id]?.note, NOTE_GABARIT('2026-11-26'));
    }
  });

  it('retire le bloc d’une personne sortie du périmètre, le reste inchangé', () => {
    const racine = copie();
    const avant = lire(racine, 'data/couverture-themes.yaml');
    const fiche = path.join(racine, 'src/content/candidats/anasse-kazib.yaml');
    writeFileSync(
      fiche,
      `${readFileSync(fiche, 'utf8')}  - code: renonce\n    date: 2026-11-20\n    source:\n      type: parti\n      titre: Parti\n      url: https://exemple.invalid/x\n      date_publication: 2026-11-20\n      date_consultation: 2026-11-26\n    statut_relecture: brouillon\n`,
    );
    assert.deepEqual(ecartsCouverture(racine).aRetirer, ['anasse-kazib']);
    const r = synchroniserCouverture(racine, {}, '2026-11-26');
    assert.deepEqual(r.retires, ['anasse-kazib']);
    const apres = lire(racine, 'data/couverture-themes.yaml');
    const avantBlocs = blocs(avant);
    const apresBlocs = blocs(apres);
    assert.equal(apresBlocs.has('anasse-kazib'), false);
    for (const [id, b] of apresBlocs) assert.equal(avantBlocs.get(id), b, id);
    assert.equal(apresBlocs.size, avantBlocs.size - 1);
    assert.deepEqual(lireCouverture(apres).problemes, []);
  });

  it('refuse une personne à ajouter sans URL, fichier inchangé', () => {
    const racine = copie();
    const avant = lire(racine, 'data/couverture-themes.yaml');
    ajouterFiche(racine);
    assert.throws(() => synchroniserCouverture(racine, {}, '2026-11-26'), /urls_consultees/);
    assert.equal(lire(racine, 'data/couverture-themes.yaml'), avant);
  });

  it('retire les URL non https, refuse s’il n’en reste aucune', () => {
    const racine = copie();
    ajouterFiche(racine);
    const avant = lire(racine, 'data/couverture-themes.yaml');
    assert.throws(() => synchroniserCouverture(racine, { 'jean-dupont': ['http://exemple.invalid/a', 'javascript:alert(1)'] }, '2026-11-26'), /urls_consultees/);
    assert.equal(lire(racine, 'data/couverture-themes.yaml'), avant);
    synchroniserCouverture(racine, { 'jean-dupont': ['http://exemple.invalid/a', 'https://exemple.invalid/b'] }, '2026-11-26');
    const c = lireCouverture(lire(racine, 'data/couverture-themes.yaml')).data.candidats.find((x) => x.id === 'jean-dupont');
    assert.deepEqual(c?.urls_consultees, ['https://exemple.invalid/b']);
  });
});

describe('cases des thèmes pilotes', () => {
  it('insère une case programme_non_publie par thème, dans l’ordre, sans toucher aux autres lignes', () => {
    const racine = copie();
    ajouterFiche(racine);
    const dir = path.join(racine, 'src/content/couverture');
    const avant = new Map(readdirSync(dir).map((f) => [f, readFileSync(path.join(dir, f), 'utf8')]));
    const ecrites = ecrireCasesManquantes(racine, '2026-11-26', VERIFIE);
    assert.equal(ecrites.length, avant.size);
    assert.ok(ecrites.every((e) => e.candidat === 'jean-dupont'));
    for (const [f, ancien] of avant) {
      const nouveau = readFileSync(path.join(dir, f), 'utf8');
      const bloc = `  - candidat: jean-dupont\n    etat: programme_non_publie\n    verifie_le: 2026-11-26\n    verifie_par: ${RELECTEUR_AGENT}\n`;
      assert.ok(nouveau.includes(bloc), f);
      assert.equal(nouveau.replace(bloc, ''), ancien, f);
    }
    assert.deepEqual(ecrireCasesManquantes(racine, '2026-11-26', VERIFIE), []);
  });

  it('WR-05 : une case manquante pour une personne non examinée par les deux agents arrête tout, sans rien écrire', () => {
    const racine = copie();
    ajouterFiche(racine);
    const dir = path.join(racine, 'src/content/couverture');
    const avant = new Map(readdirSync(dir).map((f) => [f, readFileSync(path.join(dir, f), 'utf8')]));
    for (const verifies of [new Set<string>(), new Set(['autre-personne'])]) {
      assert.throws(() => ecrireCasesManquantes(racine, '2026-11-26', verifies), (e: unknown) => e instanceof CasesNonVerifiees && e.ids.join(',') === 'jean-dupont');
      for (const [f, ancien] of avant) assert.equal(readFileSync(path.join(dir, f), 'utf8'), ancien, f);
    }
  });
});

describe('relireParAgent', () => {
  const maintenant = (): Date => new Date('2026-11-26T10:00:00Z');

  it('relit les cases puis les statuts, hors périmètre décidé par codeDansPerimetre', () => {
    const vus: string[] = [];
    const faux = ((cible: { type: string; candidat: string }, o: { horsPerimetre: boolean; relecteur: string }) => {
      vus.push(`${cible.type}:${cible.candidat}:${o.horsPerimetre}:${o.relecteur}`);
      return 0;
    }) as never;
    const r = relireParAgent(
      '/inexistant',
      { cases: [{ theme: 'sante', candidat: 'a' }], statuts: ['declare', 'primaire', 'renonce', 'empeche', 'pressenti'].map((code) => ({ candidat: code, code })) },
      '2026-11-26',
      maintenant,
      faux,
    );
    assert.deepEqual(r, { ok: true, relus: 6 });
    assert.deepEqual(vus, [
      `case:a:false:${RELECTEUR_AGENT}`,
      `statut:declare:false:${RELECTEUR_AGENT}`,
      `statut:primaire:false:${RELECTEUR_AGENT}`,
      `statut:renonce:true:${RELECTEUR_AGENT}`,
      `statut:empeche:true:${RELECTEUR_AGENT}`,
      `statut:pressenti:true:${RELECTEUR_AGENT}`,
    ]);
  });

  it('s’arrête au premier refus', () => {
    let appels = 0;
    const faux = (() => {
      appels += 1;
      return appels === 2 ? 1 : 0;
    }) as never;
    const r = relireParAgent('/x', { cases: [{ theme: 'sante', candidat: 'a' }, { theme: 'travail', candidat: 'a' }], statuts: [{ candidat: 'a', code: 'declare' }] }, '2026-11-26', maintenant, faux);
    assert.equal(r.ok, false);
    assert.equal(appels, 2);
    if (!r.ok) assert.equal(r.refus, 'case travail a');
  });

  it('relit pour de vrai sur la copie : cases puis statut, le journal gagne des lignes', () => {
    const racine = copie();
    ajouterFiche(racine);
    synchroniserCouverture(racine, { 'jean-dupont': ['https://exemple.invalid/a'] }, '2026-11-26');
    const cases = ecrireCasesManquantes(racine, '2026-11-26', VERIFIE);
    const journalAvant = lire(racine, 'relecture/journal.jsonl').split('\n').filter(Boolean).length;
    const r = relireParAgent(racine, { cases, statuts: [{ candidat: 'jean-dupont', code: 'declare' }] }, '2026-11-26', maintenant);
    assert.deepEqual(r.ok ? r : r.messages, { ok: true, relus: cases.length + 1 });
    const journal = lire(racine, 'relecture/journal.jsonl').split('\n').filter(Boolean);
    assert.equal(journal.length, journalAvant + cases.length + 1);
    assert.match(lire(racine, 'src/content/candidats/jean-dupont.yaml'), /statut_relecture: relu/);
  });

  it('refuse un statut daté du mois seul, sans rien écrire pour ce statut', () => {
    const racine = copie();
    ajouterFiche(racine, 'declare', '2027-01');
    const avant = lire(racine, 'src/content/candidats/jean-dupont.yaml');
    const r = relireParAgent(racine, { cases: [], statuts: [{ candidat: 'jean-dupont', code: 'declare' }] }, '2026-11-26', maintenant);
    assert.equal(r.ok, false);
    assert.equal(lire(racine, 'src/content/candidats/jean-dupont.yaml'), avant);
  });
});

describe('relireMesuresParAgents (quick 261211-3o6)', () => {
  after(() => nettoyerCorpusRelecture());
  const maintenant = (): Date => new Date('2026-12-11T10:00:00Z');
  const ID = 'elise-erard/guichet-unique';
  const MESURE = 'src/content/mesures/elise-erard/guichet-unique.yaml';

  it('relecteur des mesures accepté par relecteurValide', () => {
    assert.equal(RELECTEUR_MESURES, "deux agents d'IA Claude");
    assert.equal(relecteurValide(RELECTEUR_MESURES), true);
  });

  it('marque relu sur une copie du corpus fictif M1 : trois champs et une ligne de journal', () => {
    const c = corpusRelecture();
    cpSync(path.join(REPO, 'schemas'), c.chemin('schemas'), { recursive: true });
    const avant = lireYamlPlafonne(c.lire(MESURE), MESURE);
    const r = relireMesuresParAgents(c.racine, [ID], '2026-12-11', maintenant);
    assert.deepEqual({ relus: r.relus, refus: r.refus }, { relus: [ID], refus: [] }, r.messages.join('\n'));
    const apres = lireYamlPlafonne(c.lire(MESURE), MESURE);
    assert.equal(apres.statut_relecture, 'relu');
    assert.equal(apres.relecteur, RELECTEUR_MESURES);
    assert.equal(apres.date_relecture, '2026-12-11');
    // Lignes exactes attendues par verifierPerimetreMesures.
    for (const l of ['statut_relecture: relu', `relecteur: ${RELECTEUR_MESURES}`, 'date_relecture: 2026-12-11']) assert.ok(c.lire(MESURE).split('\n').includes(l), l);
    const reste = { ...apres, statut_relecture: 'brouillon' } as Record<string, unknown>;
    delete reste.relecteur;
    delete reste.date_relecture;
    assert.deepEqual(reste, avant);
    const journal = c.lire('relecture/journal.jsonl').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>);
    assert.equal(journal.length, 1);
    assert.equal(journal[0]?.cible, `mesure:${ID}`);
    assert.equal(journal[0]?.action, 'marquer');
    assert.equal(journal[0]?.relecteur, RELECTEUR_MESURES);
    assert.equal(journal[0]?.sha256, empreinteMesure(avant));
  });

  it('un refus de marquer est noté sans arrêter les mesures suivantes', () => {
    const vus: string[] = [];
    const faux = ((cible: { type: string; id: string }, o: { relecteur: string; horsPerimetre: boolean; malgreNote: boolean }) => {
      vus.push(`${cible.type}:${cible.id}:${o.relecteur}:${o.horsPerimetre}:${o.malgreNote}`);
      return cible.id === 'essai-fictif/deux' ? 1 : 0;
    }) as never;
    const r = relireMesuresParAgents('/inexistant', ['essai-fictif/un', 'essai-fictif/deux', 'essai-fictif/trois'], '2026-12-11', maintenant, faux);
    assert.deepEqual(r.relus, ['essai-fictif/un', 'essai-fictif/trois']);
    assert.deepEqual(r.refus, ['essai-fictif/deux']);
    assert.deepEqual(vus, ['un', 'deux', 'trois'].map((s) => `mesure:essai-fictif/${s}:${RELECTEUR_MESURES}:false:false`));
  });
});
