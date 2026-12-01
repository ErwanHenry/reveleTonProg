// Quick 261201-f0h : réserves de l'automate (motif par défaut, cohérence, lignes d'alerte, relecture stricte).
// Statuts jouets écrits à la main ; personne fictive seulement.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { choisirMotif, ligneReserve, lireReserves, motifCoherent, motifParDefaut, type ReserveAuto } from '../../scripts/lib/veille/reserves-auto.ts';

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
  });
});
