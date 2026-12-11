// Quick 261211-3o6 : revue des mesures par les agents, partie sans agent. Recensement des mesures en brouillon,
// contrôles déterministes fermés (DEC-1, DEC-2, DEC-5, DEC-6), compteurs et plafonds (DEC-4). Copie temporaire du
// corpus fictif M1 seulement : le dépôt réel n'est jamais lu ni écrit, aucune personne réelle.
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadAll } from '../../src/lib/content-core/load.ts';
import { MOTS_INTERDITS, VERBES_CONNOTES } from '../../src/lib/content-core/rules/config.ts';
import { lireYamlPlafonne } from '../../src/lib/content-core/yaml-plafonne.ts';
import { empreinteMesure } from '../../scripts/lib/relecture/etat.ts';
import {
  AVERTISSEMENTS_TOLERES,
  BUDGET_REVUE_MESURES_USD,
  REVUES_MAX,
  REVUE_MESURES_MAX_PAR_PASSAGE,
  REVUE_TENTATIVES_MAX,
  SUJET_REVUE_MESURES,
  aTenterRevue,
  continuerLot,
  elaguerRevues,
  epuiserRevue,
  examinerMesures,
  lireRevues,
  noterRefusRevue,
  recenserMesuresBrouillon,
  tentativesRevue,
  type RaisonEcartMesure,
} from '../../scripts/lib/veille/revue-mesures.ts';
import { revueMesuresActive } from '../../scripts/lib/veille/revue-mesures.ts';
import { corpusRelecture, nettoyerCorpusRelecture, type CorpusRelecture } from '../helpers/corpus-relecture.ts';
import { SCHEMAS_DIR } from '../helpers/validate-yaml.ts';

after(() => nettoyerCorpusRelecture());

const ID = 'elise-erard/guichet-unique';
const MESURE = 'src/content/mesures/elise-erard/guichet-unique.yaml';
const SOURCE = 'src/content/sources/programme-commun-fictif.yaml';
const ARCHIVE = 'archives/programme-commun-fictif/c3107ed7287b.txt';
const FICHE = 'src/content/candidats/elise-erard.yaml';

const modifier = (c: CorpusRelecture, rel: string, avant: string, apres: string): void => {
  const t = c.lire(rel);
  assert.ok(t.includes(avant), `« ${avant} » absent de ${rel}`);
  c.ecrire(rel, t.replace(avant, apres));
};

/** Réécrit l'archive et son empreinte dans la source (archive cohérente). */
const remplacerArchive = (c: CorpusRelecture, texte: string): void => {
  const ancien = createHash('sha256').update(readFileSync(c.chemin(ARCHIVE))).digest('hex');
  c.ecrire(ARCHIVE, texte);
  modifier(c, SOURCE, ancien, createHash('sha256').update(Buffer.from(texte, 'utf8')).digest('hex'));
};

const examiner = (c: CorpusRelecture): ReturnType<typeof examinerMesures> => examinerMesures(c.racine, [ID], SCHEMAS_DIR);

const ecartee = (c: CorpusRelecture, raison: RaisonEcartMesure): void => {
  const r = examiner(c);
  assert.deepEqual(r.mesures, []);
  assert.deepEqual(r.ecartees, [{ mesure: ID, raison }]);
};

const enregistrer = (c: CorpusRelecture, fichier: string, ligne: object): void => {
  mkdirSync(c.chemin('relecture'), { recursive: true });
  writeFileSync(c.chemin(`relecture/${fichier}`), `${JSON.stringify(ligne)}\n`);
};

describe('recensement des mesures en brouillon', () => {
  it('rend la mesure en brouillon, jamais la mesure publiée ; tri par thème puis id', () => {
    const c = corpusRelecture();
    const t = c.lire(MESURE).replace(`id: ${ID}`, 'id: elise-erard/autre-guichet').replace('theme: logement\nsous_theme: loyers', 'theme: climat\nsous_theme: energie');
    c.ecrire('src/content/mesures/elise-erard/autre-guichet.yaml', t);
    const r = recenserMesuresBrouillon(c.racine);
    assert.deepEqual(
      r.map((m) => [m.theme, m.id]),
      [
        ['climat', 'elise-erard/autre-guichet'],
        ['logement', ID],
      ],
    );
    assert.equal(r[1]?.fichier, MESURE);
    assert.ok(!r.some((m) => m.id.startsWith('marie-fictive/')));
  });
  it('filtre qui refuse tout : [] ; fichier illisible ignoré ; dossier absent : []', () => {
    const c = corpusRelecture();
    assert.deepEqual(recenserMesuresBrouillon(c.racine, () => false), []);
    c.ecrire('src/content/mesures/elise-erard/casse.yaml', 'id: [\n  : :\n');
    assert.deepEqual(
      recenserMesuresBrouillon(c.racine).map((m) => m.id),
      [ID],
    );
    assert.deepEqual(recenserMesuresBrouillon(path.join(c.racine, 'absent')), []);
  });
});

describe('contrôles déterministes avant les agents', () => {
  it('mesure correcte : à revoir, empreinte du contenu, personne, archive en NFC', () => {
    const c = corpusRelecture();
    const r = examiner(c);
    assert.deepEqual(r.ecartees, []);
    assert.equal(r.mesures.length, 1);
    const m = r.mesures[0]!;
    const data = lireYamlPlafonne(c.lire(MESURE), MESURE);
    assert.equal(m.id, ID);
    assert.equal(m.theme, 'logement');
    assert.equal(m.candidat, 'elise-erard');
    assert.equal(m.empreinte, empreinteMesure(data));
    assert.equal(m.personne, 'Élise Érard');
    assert.equal(m.nomFamille, 'Érard');
    assert.equal(m.chiffrage, null);
    assert.equal(m.archive, readFileSync(c.chemin(ARCHIVE), 'utf8').normalize('NFC'));
    assert.ok(m.archive.includes('Nous créerons un guichet unique départemental'));
    assert.deepEqual(r.empreintes, [{ mesure: ID, empreinte: m.empreinte }]);
  });
  it('mesure inconnue : illisible', () => {
    const c = corpusRelecture();
    const r = examinerMesures(c.racine, ['elise-erard/inconnue'], SCHEMAS_DIR);
    assert.deepEqual(r.ecartees, [{ mesure: 'elise-erard/inconnue', raison: 'illisible' }]);
  });
  it('note ouverte : note_ouverte', () => {
    const c = corpusRelecture();
    enregistrer(c, 'notes.jsonl', { horodatage: '2026-12-11T10:00:00+01:00', cible: `mesure:${ID}`, texte: 'à reprendre', etat: 'ouverte' });
    ecartee(c, 'note_ouverte');
  });
  it('ligne déjà au journal (même retirée) : deja_au_journal', () => {
    const c = corpusRelecture();
    enregistrer(c, 'journal.jsonl', { horodatage: '2026-12-11T10:00:00+01:00', action: 'retirer', cible: `mesure:${ID}`, relecteur: 'Personne Fictive', date: '2026-12-11', sha256: 'a'.repeat(64) });
    ecartee(c, 'deja_au_journal');
  });
  it('candidat dont le statut n’est pas relu : hors_perimetre', () => {
    const c = corpusRelecture();
    modifier(c, FICHE, 'statut_relecture: relu', 'statut_relecture: brouillon');
    ecartee(c, 'hors_perimetre');
  });
  it('thème sans fichier : theme_absent', () => {
    const c = corpusRelecture();
    modifier(c, MESURE, 'theme: logement', 'theme: sante');
    ecartee(c, 'theme_absent');
  });
  it('auteur de source hors liste : écartée (le schéma refuse la source, qui sort du corpus : source_absente)', () => {
    // source_non_primaire n'est atteignable que si le schéma laisse passer un type ou un auteur hors liste : le
    // contrôle est gardé par défense en profondeur, et l'écart est ici produit plus tôt par le schéma.
    const c = corpusRelecture();
    modifier(c, SOURCE, 'auteur: coalition', 'auteur: presse');
    ecartee(c, 'source_absente');
  });
  it('source qui ne cite pas la personne : source_autre_personne', () => {
    const c = corpusRelecture();
    modifier(c, SOURCE, '  - elise-erard\n', '');
    ecartee(c, 'source_autre_personne');
  });
  it('archive absente : archive_absente', () => {
    const c = corpusRelecture();
    rmSync(c.chemin(ARCHIVE));
    ecartee(c, 'archive_absente');
  });
  it('un octet de l’archive changé : archive_alteree', () => {
    const c = corpusRelecture();
    c.ecrire(ARCHIVE, c.lire(ARCHIVE).replace('Fin de l', 'fin de l'));
    ecartee(c, 'archive_alteree');
  });
  it('texte_source absent de l’archive : texte_source_hors_archive', () => {
    const c = corpusRelecture();
    modifier(c, MESURE, 'un guichet unique départemental pour', 'un guichet unique régional pour');
    ecartee(c, 'texte_source_hors_archive');
  });
  it('niveau aîné retiré : niveaux_incomplets', () => {
    const c = corpusRelecture();
    const t = c.lire(MESURE);
    const debut = t.indexOf('  aine: >-');
    const fin = t.indexOf('statut_relecture:');
    c.ecrire(MESURE, t.slice(0, debut) + t.slice(fin));
    ecartee(c, 'niveaux_incomplets');
  });
  it('archive longue où texte_source n’est pas localisable par les extraits : extrait_introuvable', () => {
    const c = corpusRelecture();
    const remplissage = 'Texte de remplissage sans rapport avec la mesure. '.repeat(700);
    remplacerArchive(c, `${c.lire(ARCHIVE)}\nLe guichet sera au coeur du dispositif départemental.\n${remplissage}`);
    modifier(c, MESURE, 'texte_source: Nous créerons un guichet unique départemental pour toutes les demandes de logement social.', 'texte_source: Le guichet sera au cœur du dispositif départemental.');
    ecartee(c, 'extrait_introuvable');
  });
  it('mot interdit entre guillemets dans le résumé : mot_interdit (les guillemets n’exemptent pas)', () => {
    const c = corpusRelecture();
    const mot = MOTS_INTERDITS[3]!.exemples[1]!;
    modifier(c, MESURE, 'de logement social.\n  detaille', `de logement social, un choix « ${mot} ».\n  detaille`);
    ecartee(c, 'mot_interdit');
  });
  it('verbe connoté dans le résumé : mot_interdit', () => {
    const c = corpusRelecture();
    modifier(c, MESURE, 'resume: Élise Érard propose de créer', `resume: Élise Érard ${VERBES_CONNOTES[0]!} de créer`);
    ecartee(c, 'mot_interdit');
  });
  it('« en 2031 » ajouté au détaillé : nombre_hors_source (REGLE-04 n’y donne qu’un avertissement)', () => {
    const c = corpusRelecture();
    modifier(c, MESURE, 'detaille: >-\n    Dans le programme', 'detaille: >-\n    En 2031, dans le programme');
    ecartee(c, 'nombre_hors_source');
  });
  it('« trois guichets » au détaillé : nombre_hors_source', () => {
    const c = corpusRelecture();
    modifier(c, MESURE, 'detaille: >-\n    Dans le programme', 'detaille: >-\n    Il évoque trois guichets. Dans le programme');
    ecartee(c, 'nombre_hors_source');
  });
  it('« en janvier » au détaillé : mois_hors_source', () => {
    const c = corpusRelecture();
    modifier(c, MESURE, 'detaille: >-\n    Dans le programme', 'detaille: >-\n    En janvier, dans le programme');
    ecartee(c, 'mois_hors_source');
  });
  it('phrase enfant trop longue (avertissement en brouillon) : diagnostic', () => {
    const c = corpusRelecture();
    modifier(
      c,
      MESURE,
      'Élise Érard veut créer un guichet unique dans chaque département.',
      'Élise Érard veut créer un guichet unique dans chaque département pour toutes les personnes qui cherchent un logement social près de chez elles.',
    );
    ecartee(c, 'diagnostic');
  });
  it('LISIBILITE_ENFANT_FAIBLE seul ne bloque pas', () => {
    const c = corpusRelecture();
    const t = c.lire(MESURE);
    const debut = t.indexOf('  enfant: >-');
    const fin = t.indexOf('  aine: >-');
    c.ecrire(
      MESURE,
      `${t.slice(0, debut)}  enfant: >-\n    Élise Érard souhaiterait institutionnaliser une administration départementale centralisée. Les candidatures seraient réceptionnées administrativement. Cette organisation simplifierait considérablement les démarches des familles. Les associations représentatives participeraient préalablement aux consultations. Les modalités opérationnelles demeureraient indéterminées. Le calendrier resterait également imprécis pour les habitants.\n${t.slice(fin)}`,
    );
    const diags = loadAll(c.racine, { schemasDir: SCHEMAS_DIR, mode: 'production' }).diagnostics.filter((d) => d.file === c.chemin(MESURE));
    assert.deepEqual(
      diags.map((d) => d.code),
      ['LISIBILITE_ENFANT_FAIBLE'],
    );
    assert.deepEqual(AVERTISSEMENTS_TOLERES, ['LISIBILITE_ENFANT_FAIBLE']);
    const r = examiner(c);
    assert.deepEqual(r.ecartees, []);
    assert.equal(r.mesures.length, 1);
  });
});

describe('compteurs et plafonds de la revue', () => {
  const e1 = 'a'.repeat(64);
  const e2 = 'b'.repeat(64);
  const cle = { mesure: 'essai-fictif/guichet-essai', empreinte: e1 };
  it('constantes : 15 mesures, 3 USD, 3 essais ; sujet du commit', () => {
    assert.equal(REVUE_MESURES_MAX_PAR_PASSAGE, 15);
    assert.equal(BUDGET_REVUE_MESURES_USD, 3);
    assert.equal(REVUE_TENTATIVES_MAX, 3);
    assert.equal(REVUES_MAX, 500);
    assert.equal(SUJET_REVUE_MESURES(2), "relecture(mesures): relu par deux agents d'IA Claude (2 mesure(s))");
  });
  it('lecture tolérante', () => {
    assert.deepEqual(lireRevues(undefined), []);
    assert.deepEqual(lireRevues({}), []);
    const v = [
      { mesure: cle.mesure, empreinte: e1, tentatives: 7 },
      { mesure: cle.mesure, empreinte: e1, tentatives: 1 },
      { mesure: cle.mesure, empreinte: e2, tentatives: 2 },
      { mesure: 'Pas Un Id', empreinte: e1, tentatives: 1 },
      { mesure: cle.mesure, empreinte: 'court', tentatives: 1 },
      { mesure: cle.mesure, empreinte: e1, tentatives: 0 },
      { mesure: cle.mesure, empreinte: e1, tentatives: 1.5 },
      { mesure: cle.mesure, empreinte: e1, tentatives: 1, autre: true },
      null,
      'texte',
    ];
    assert.deepEqual(lireRevues(v), [
      { mesure: cle.mesure, empreinte: e1, tentatives: 3 },
      { mesure: cle.mesure, empreinte: e2, tentatives: 2 },
    ]);
    const beaucoup = Array.from({ length: 600 }, (_, i) => ({ mesure: cle.mesure, empreinte: i.toString(16).padStart(64, '0'), tentatives: 1 }));
    assert.equal(lireRevues(beaucoup).length, REVUES_MAX);
  });
  it('refus comptés jusqu’à 3, empreinte différente repartant de 0, épuisement, élagage, sans muter la liste reçue', () => {
    const vide: never[] = [];
    let r = noterRefusRevue(vide, cle);
    assert.equal(r.tentatives, 1);
    r = noterRefusRevue(r.liste, cle);
    assert.equal(r.tentatives, 2);
    r = noterRefusRevue(r.liste, cle);
    assert.equal(r.tentatives, 3);
    const fige = r.liste;
    r = noterRefusRevue(fige, cle);
    assert.equal(r.tentatives, 3);
    assert.notEqual(r.liste, fige);
    assert.deepEqual(vide, []);
    assert.equal(tentativesRevue(r.liste, { ...cle, empreinte: e2 }), 0);
    const ep = epuiserRevue([], { ...cle, empreinte: e2 });
    assert.equal(tentativesRevue(ep, { ...cle, empreinte: e2 }), 3);
    const liste = [...r.liste, ...ep];
    assert.deepEqual(elaguerRevues(liste, [{ mesure: cle.mesure, empreinte: e2 }]), ep);
    assert.deepEqual(elaguerRevues(liste, []), []);
  });
  it('à tenter : non épuisées, triées par thème puis id, 15 au plus', () => {
    const m = (id: string, theme: string): { id: string; theme: string; empreinte: string } => ({ id, theme, empreinte: e1 });
    const mesures = [m('essai-fictif/zeta', 'climat'), m('essai-fictif/alpha', 'sante'), m('essai-fictif/beta', 'climat'), m('essai-fictif/epuisee', 'climat')];
    const liste = epuiserRevue([], { mesure: 'essai-fictif/epuisee', empreinte: e1 });
    assert.deepEqual(
      aTenterRevue(mesures, liste).map((x) => x.id),
      ['essai-fictif/beta', 'essai-fictif/zeta', 'essai-fictif/alpha'],
    );
    const nombreuses = Array.from({ length: 20 }, (_, i) => m(`essai-fictif/m${String(i).padStart(2, '0')}`, 'climat'));
    assert.equal(aTenterRevue(nombreuses, []).length, 15);
  });
  it('continuerLot : première limite atteinte', () => {
    assert.equal(continuerLot({ revues: 0, depense: 0 }), true);
    assert.equal(continuerLot({ revues: 14, depense: 0 }), true);
    assert.equal(continuerLot({ revues: 15, depense: 0 }), false);
    assert.equal(continuerLot({ revues: 1, depense: 2.99 }), true);
    assert.equal(continuerLot({ revues: 1, depense: 3 }), false);
  });
});

// Interrupteur de la revue des mesures (décision d'Erwan du 2026-12-12) : lu par la fonction que le passage appelle.
describe('revueMesuresActive (interrupteur, échec fermé)', () => {
  const racines: string[] = [];
  after(() => {
    for (const r of racines) rmSync(r, { recursive: true, force: true });
  });
  const racine = (contenu: string | undefined): string => {
    const r = mkdtempSync(path.join(os.tmpdir(), 'rtp-drapeau-'));
    racines.push(r);
    if (contenu !== undefined) {
      mkdirSync(path.join(r, 'config'));
      writeFileSync(path.join(r, 'config', 'publication.yml'), contenu);
    }
    return r;
  };
  it('actif : drapeau true, clé absente, fichier absent', () => {
    assert.equal(revueMesuresActive(racine('themes_ouverts: []\nrevue_mesures_active: true\n')), true);
    assert.equal(revueMesuresActive(racine('themes_ouverts: []\n')), true);
    assert.equal(revueMesuresActive(racine(undefined)), true);
  });
  it('inactif : drapeau false, valeur illisible, fichier illisible', () => {
    assert.equal(revueMesuresActive(racine('themes_ouverts: []\nrevue_mesures_active: false\n')), false);
    assert.equal(revueMesuresActive(racine('themes_ouverts: []\nrevue_mesures_active: peut-etre\n')), false);
    assert.equal(revueMesuresActive(racine('themes_ouverts: [a\n')), false);
    assert.equal(revueMesuresActive(racine('themes_ouverts: []\nautre: 1\n')), false);
  });
});
