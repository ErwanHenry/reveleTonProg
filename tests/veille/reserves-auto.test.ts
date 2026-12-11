// Quick 261201-f0h : réserves de l'automate (motif par défaut, cohérence, lignes d'alerte, relecture stricte).
// Statuts jouets écrits à la main ; personne fictive seulement.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NOMBRE_MESURES_MAX, RAISON_MESURE, RAISON_NON_RELU, choisirMotif, ligneReserve, lireReserves, motifCoherent, motifParDefaut, type ReserveAuto } from '../../scripts/lib/veille/reserves-auto.ts';

const st = (code: string, date: string, statut_relecture = 'relu'): Record<string, unknown> => ({ code, date, statut_relecture });
const FICHE = 'essai-fictif';

describe('motifParDefaut', () => {
  it('retrait si le dernier statut relu est declare ou primaire, non_candidat sinon', () => {
    assert.equal(motifParDefaut(null), 'non_candidat');
    assert.equal(motifParDefaut([st('declare', '2026-10-01')]), 'retrait');
    assert.equal(motifParDefaut([st('primaire', '2026-10-01')]), 'retrait');
    assert.equal(motifParDefaut([st('declare', '2026-10-01', 'brouillon')]), 'non_candidat', 'un brouillon n\'est pas relu');
    assert.equal(motifParDefaut([st('pressenti', '2026-10-01')]), 'non_candidat');
    assert.equal(motifParDefaut([st('declare', '2026-10-01'), st('pressenti', '2026-11-01')]), 'non_candidat');
    assert.equal(motifParDefaut([st('declare', '2026-10-01', 'publie')]), 'retrait');
  });
});

describe('motifCoherent et choisirMotif', () => {
  it('non_candidat incohérent pour une personne affichée candidate ; les autres motifs toujours cohérents', () => {
    assert.equal(motifCoherent('non_candidat', [st('declare', '2026-10-01')]), false);
    assert.equal(motifCoherent('non_candidat', null), true);
    for (const m of ['retrait', 'ralliement', 'elimine_primaire'] as const) {
      for (const avant of [null, [st('declare', '2026-10-01')], [st('pressenti', '2026-10-01')]]) assert.equal(motifCoherent(m, avant), true);
    }
  });
  it('agents retenus s\'ils sont d\'accord et cohérents, défaut sinon', () => {
    const avant = [st('declare', '2026-10-01')];
    assert.deepEqual(choisirMotif({ ok: true, motif: 'ralliement' }, avant), { motif: 'ralliement', origine: 'agents' });
    assert.deepEqual(choisirMotif({ ok: false }, avant), { motif: 'retrait', origine: 'defaut' });
    assert.deepEqual(choisirMotif({ ok: true, motif: 'non_candidat' }, avant), { motif: 'retrait', origine: 'defaut' });
    assert.deepEqual(choisirMotif({ ok: false }, null), { motif: 'non_candidat', origine: 'defaut' });
  });
});

describe('ligneReserve', () => {
  it('cinq formes exactes', () => {
    assert.equal(ligneReserve({ genre: 'motif', fiche: FICHE, motif: 'retrait', origine: 'agents' }), 'motif essai-fictif retrait (agents)');
    assert.equal(ligneReserve({ genre: 'motif', fiche: FICHE, motif: 'retrait', origine: 'defaut' }), 'motif essai-fictif retrait (défaut)');
    assert.equal(ligneReserve({ genre: 'statut_non_relu', fiche: FICHE, raison: 'doute_agent' }), 'statut non relu essai-fictif (doute_agent)');
    assert.equal(ligneReserve({ genre: 'statut_non_relu', fiche: FICHE, raison: 'date_au_mois' }), 'statut non relu essai-fictif (date_au_mois)');
    assert.equal(ligneReserve({ genre: 'identite_repli', fiche: FICHE }), 'identité par repli essai-fictif');
  });
  it('reprise épuisée (quick 261208-gbf) : raison fermée, relue, ligne exacte', () => {
    const r: ReserveAuto = { genre: 'statut_non_relu', fiche: FICHE, raison: RAISON_NON_RELU.repriseEpuisee };
    assert.equal(ligneReserve(r), 'statut non relu essai-fictif (reprise_epuisee)');
    assert.deepEqual(lireReserves([r, { genre: 'statut_non_relu', fiche: FICHE, raison: 'reprise_epuise' }]), [r]);
  });
});

describe('lireReserves', () => {
  const bonnes: ReserveAuto[] = [
    { genre: 'motif', fiche: FICHE, motif: 'ralliement', origine: 'agents' },
    { genre: 'statut_non_relu', fiche: FICHE, raison: 'date_au_mois' },
    { genre: 'identite_repli', fiche: FICHE },
  ];
  it('garde les entrées valides, dans l\'ordre', () => {
    assert.deepEqual(lireReserves(bonnes), bonnes);
    assert.deepEqual(lireReserves(undefined), []);
    assert.deepEqual(lireReserves('x'), []);
  });
  it('écarte fiche invalide, motif, origine ou raison hors liste, clé en trop, genre inconnu', () => {
    const mauvaises = [
      { genre: 'motif', fiche: 'Essai Fictif', motif: 'retrait', origine: 'agents' },
      { genre: 'motif', fiche: '../x', motif: 'retrait', origine: 'agents' },
      { genre: 'motif', fiche: FICHE, motif: 'autre', origine: 'agents' },
      { genre: 'motif', fiche: FICHE, motif: 'retrait', origine: 'agent' },
      { genre: 'motif', fiche: FICHE, motif: 'retrait', origine: 'agents', citation: 'texte' },
      { genre: 'statut_non_relu', fiche: FICHE, raison: 'autre' },
      { genre: 'identite_repli', fiche: FICHE, nom: 'Essai Fictif' },
      { genre: 'autre', fiche: FICHE },
      null,
      'motif essai-fictif retrait (agents)',
      [],
    ];
    assert.deepEqual(lireReserves(mauvaises), []);
  });
  it('50 entrées au plus', () => {
    const r = lireReserves(Array.from({ length: 70 }, () => ({ genre: 'identite_repli', fiche: FICHE })));
    assert.equal(r.length, 50);
  });});

// Quick 261201-wmq : réserve de sortie des thèmes (ADR-066), calculée par le code.
describe('réserve mesures_retirees', () => {
  it('ligne exacte', () => {
    assert.equal(ligneReserve({ genre: 'mesures_retirees', fiche: FICHE, nombre: 2 }), 'mesures retirées des thèmes essai-fictif : 2');
    assert.equal(NOMBRE_MESURES_MAX, 999);
  });
  it('relecture stricte : entier de 1 à 999, clés exactes, fiche conforme', () => {
    const bonne = { genre: 'mesures_retirees', fiche: FICHE, nombre: 1 };
    assert.deepEqual(lireReserves([bonne]), [bonne]);
    assert.deepEqual(lireReserves([{ ...bonne, nombre: 999 }]), [{ ...bonne, nombre: 999 }]);
    const mauvaises = [
      { ...bonne, nombre: 0 },
      { ...bonne, nombre: -1 },
      { ...bonne, nombre: 1.5 },
      { ...bonne, nombre: '2' },
      { ...bonne, nombre: 1000 },
      { ...bonne, nombre: Number.NaN },
      { ...bonne, titre: 'Mesure fictive' },
      { genre: 'mesures_retirees', fiche: FICHE },
      { ...bonne, fiche: 'Essai Fictif' },
      { ...bonne, fiche: '../x' },
    ];
    assert.deepEqual(lireReserves(mauvaises), []);
  });
});

describe('réserve mesure_non_relue (quick 261211-3o6)', () => {
  const bonne = { genre: 'mesure_non_relue', fiche: FICHE, mesure: 'essai-fictif/guichet-unique', raison: 'revue_epuisee' };
  it('ligne exacte, raisons fermées', () => {
    assert.equal(ligneReserve(bonne as ReserveAuto), 'mesure non relue essai-fictif/guichet-unique (revue_epuisee)');
    assert.equal(ligneReserve({ ...bonne, raison: 'ecriture_refusee' } as ReserveAuto), 'mesure non relue essai-fictif/guichet-unique (ecriture_refusee)');
    assert.deepEqual(RAISON_MESURE, { revueEpuisee: 'revue_epuisee', ecritureRefusee: 'ecriture_refusee' });
  });
  it('relecture stricte : mesure de la fiche, conforme à l\'id du schéma, clés exactes', () => {
    assert.deepEqual(lireReserves([bonne, { ...bonne, raison: 'ecriture_refusee' }]), [bonne, { ...bonne, raison: 'ecriture_refusee' }]);
    const mauvaises = [
      { ...bonne, mesure: 'autre-fiche/guichet-unique' },
      { ...bonne, mesure: 'essai-fictif' },
      { ...bonne, mesure: 'essai-fictif/../x' },
      { ...bonne, mesure: 'essai-fictif/Guichet' },
      { ...bonne, raison: 'doute_agent' },
      { ...bonne, titre: 'Mesure fictive' },
      { genre: 'mesure_non_relue', fiche: FICHE, raison: 'revue_epuisee' },
      { ...bonne, fiche: 'Essai Fictif' },
    ];
    assert.deepEqual(lireReserves(mauvaises), []);
  });
});

describe('réserves de thème (quick 261211-4n4)', () => {
  const ouvert = { genre: 'theme_ouvert', theme: 'essai-theme', nombre: 3 };
  const bloque = { genre: 'theme_bloque', theme: 'essai-theme', cible: 'mesure:essai-fictif/guichet-essai', raison: 'nombre_hors_source' };
  it('lignes exactes', () => {
    assert.equal(ligneReserve(ouvert as ReserveAuto), 'thème ouvert essai-theme : 3 mesure(s)');
    assert.equal(ligneReserve(bloque as ReserveAuto), 'thème bloqué essai-theme : mesure:essai-fictif/guichet-essai (nombre_hors_source)');
  });
  it('relecture stricte : lues sans fiche ; cibles, raisons fermées et codes de diagnostic', () => {
    const bonnes = [
      ouvert,
      { ...ouvert, nombre: NOMBRE_MESURES_MAX },
      bloque,
      { ...bloque, cible: 'statut:essai-fictif', raison: 'statut_reprise_epuisee' },
      { ...bloque, cible: 'case:essai-theme/essai-fictif', raison: 'case_non_relue' },
      { ...bloque, cible: 'theme:essai-theme', raison: 'EQUITE_PERIMETRE_VIDE' },
      { ...bloque, raison: 'VERBE_CONNOTE' },
    ];
    assert.deepEqual(lireReserves(bonnes), bonnes);
    const mauvaises = [
      { ...ouvert, nombre: 0 },
      { ...ouvert, nombre: 1000 },
      { ...ouvert, nombre: 1.5 },
      { ...ouvert, theme: 'Essai Theme' },
      { ...ouvert, theme: '../x' },
      { ...ouvert, fiche: FICHE },
      { ...bloque, theme: 'essai_theme' },
      { ...bloque, cible: 'mesure:essai-fictif' },
      { ...bloque, cible: 'case:autre-theme/essai-fictif' },
      { ...bloque, cible: 'theme:autre-theme' },
      { ...bloque, cible: 'fichier:src/x.yaml' },
      { ...bloque, raison: 'texte libre' },
      { ...bloque, raison: 'raison_inconnue' },
      { ...bloque, raison: 'X' },
      { ...bloque, titre: 'Mesure fictive' },
    ];
    assert.deepEqual(lireReserves(mauvaises), []);
  });
  it('genres existants inchangés : une réserve sans fiche d’un autre genre reste écartée', () => {
    assert.deepEqual(lireReserves([{ genre: 'identite_repli' }, { genre: 'mesures_retirees', nombre: 2 }]), []);
    assert.deepEqual(lireReserves([{ genre: 'identite_repli', fiche: FICHE }]), [{ genre: 'identite_repli', fiche: FICHE }]);
  });
});
