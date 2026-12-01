// Sortie des thèmes après un désistement (quick 261201-wmq, ADR-066) : une personne hors du périmètre d'équité du
// mode (statut retenu, ADR-041, dansPerimetre) quitte les pages thème et les comptes, dans les deux modes. Sa page
// candidat garde ses mesures publiées (amendement de l'orchestrateur du 2026-12-01 : aucun changement de la page).
// Personnes fictives seulement (surcouche corpus-m1).
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadAll } from '../../src/lib/content-core/load.ts';
import type { Brut } from '../../src/lib/corpus/vue.ts';
import { construireCorpus } from '../../src/lib/corpus/vue.ts';
import type { Candidat } from '../../src/lib/corpus/types.ts';
import type { Mode } from '../../src/lib/content-core/rules/types.ts';
import { materialiserCorpusM1 } from '../helpers/corpus-m1.ts';
import { SCHEMAS_DIR } from '../helpers/validate-yaml.ts';

let brut: Brut;
let dossier: string;

before(() => {
  // Racine dédiée (pas de nettoyerCorpusM1 global : il supprimerait les racines des autres modules).
  dossier = mkdtempSync(path.join(os.tmpdir(), 'rtp-sortie-themes-'));
  const racine = materialiserCorpusM1(path.join(dossier, 'corpus-m1'));
  const res = loadAll(racine, { schemasDir: SCHEMAS_DIR, mode: 'preview' });
  const de = <T>(collection: string): T[] => res.entries.filter((e) => e.collection === collection).map((e) => e.data as unknown as T);
  brut = {
    themes: de('themes'),
    candidats: de('candidats'),
    mesures: de('mesures'),
    sources: de('sources'),
    couverture: de('couverture'),
    glossaire: de('glossaire'),
  };
});
after(() => rmSync(dossier, { recursive: true, force: true }));

const MODES: readonly Mode[] = ['production', 'preview'];

/** Ajoute à marie-fictive le statut « renonce » de luc-retire, daté après tous ses statuts. */
function marieRenonce(relu: boolean): Brut {
  const b = structuredClone(brut);
  const luc = b.candidats.find((x) => x.id === 'luc-retire') as Candidat;
  const marie = b.candidats.find((x) => x.id === 'marie-fictive') as Candidat;
  const renonce = structuredClone(luc.statuts.find((s) => s.code === 'renonce'));
  assert.ok(renonce, 'le corpus M1 a un renoncement relu pour luc-retire');
  const statut: Record<string, unknown> = { ...renonce, date: '2026-11-20' };
  if (!relu) {
    statut.statut_relecture = 'brouillon';
    delete statut.relecteur;
    delete statut.date_relecture;
  }
  marie.statuts = [...marie.statuts, statut as unknown as Candidat['statuts'][number]];
  return b;
}

const deMarie = (xs: readonly { mesure: { candidat: string } }[]): number => xs.filter((m) => m.mesure.candidat === 'marie-fictive').length;

describe('sortie des thèmes : renoncement relu (deux modes)', () => {
  for (const mode of MODES) {
    it(`${mode} : hors des cellules et des comptes, listée parmi les renonces, page candidat inchangée`, () => {
      const avant = construireCorpus(brut, mode);
      assert.equal(avant.perimetre.has('marie-fictive'), true);
      const c = construireCorpus(marieRenonce(true), mode);
      assert.equal(c.perimetre.has('marie-fictive'), false);
      assert.equal(c.perimetre.size, avant.perimetre.size - 1, 'le compte « Voir les N candidats » baisse de 1');
      for (const t of c.themes) {
        assert.ok(!t.cellules.some((x) => x.candidat.id === 'marie-fictive'), `${t.theme.id} : aucune cellule de marie`);
        assert.ok(!t.cellules.some((x) => deMarie(x.mesures) > 0), `${t.theme.id} : aucune mesure de marie dans une cellule`);
        assert.equal(t.couverture.total, avant.theme(t.theme.id).couverture.total - 1);
      }
      assert.ok(c.theme('logement').renonces.some((v) => v.id === 'marie-fictive'));
      assert.ok(c.candidat('marie-fictive'));
      // Amendement : la page de la personne garde ses mesures publiées (branche hors périmètre du plan 04-06).
      const p = c.pageCandidat('marie-fictive');
      assert.equal(p.statut?.code, 'renonce');
      assert.ok(p.sections.length > 0, 'la page candidat garde ses sections');
      assert.deepEqual(
        p.sections.map((s) => s.theme.theme.id),
        ['logement'],
      );
      assert.equal(p.sections[0]?.cellule.etat, 'mesures');
      assert.equal(deMarie(p.sections[0]?.cellule.mesures ?? []), 2);
    });
  }
});

describe('sortie des thèmes : statut retenu par mode (ADR-041)', () => {
  it('renoncement en brouillon : sortie en preview seulement, la production garde marie et ses mesures', () => {
    const b = marieRenonce(false);
    const prev = construireCorpus(b, 'preview');
    assert.equal(prev.perimetre.has('marie-fictive'), false);
    assert.ok(!prev.theme('logement').cellules.some((x) => x.candidat.id === 'marie-fictive'));

    const prod = construireCorpus(b, 'production');
    assert.equal(prod.perimetre.has('marie-fictive'), true);
    const cellule = prod.theme('logement').cellules.find((x) => x.candidat.id === 'marie-fictive');
    assert.equal(cellule?.etat, 'mesures');
    assert.equal(deMarie(cellule?.mesures ?? []), 2);
  });
});

describe('sortie des thèmes : non-régression', () => {
  it('sans désistement, marie reste dans les cellules et sur sa page, en production', () => {
    const c = construireCorpus(brut, 'production');
    assert.ok(c.theme('logement').cellules.some((x) => x.candidat.id === 'marie-fictive'));
    assert.ok(c.pageCandidat('marie-fictive').sections.length > 0);
  });
});
