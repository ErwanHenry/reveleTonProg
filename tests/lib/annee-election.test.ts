// L'année de l'élection vient des dates des tours (src/lib/dates-tours.ts, TOURS), jamais d'un littéral : sous-titre de
// l'en-tête, phrase de l'image de partage, titre, h1 et présentation de l'accueil (demande d'Erwan, « rien en dur »).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ANNEE_ELECTION, TOURS, libellesTours } from '../../src/lib/dates-tours.ts';
import { SOUS_TITRE } from '../../src/lib/identite.ts';
import { ALT_PARTAGE, PROMESSE_PARTAGE } from '../../src/lib/partage.ts';
import { REPO_ROOT } from '../helpers/validate-yaml.ts';

const lire = (rel: string): string => readFileSync(path.join(REPO_ROOT, rel), 'utf8');
/** Source sans commentaires (// …, /* … *\/ et {/* … *\/} d'Astro) : seuls le code et les textes comptent. */
const sansCommentaires = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const ANNEE_LITTERALE = /\b20\d\d\b/;

describe('année de l\'élection tirée des dates des tours', () => {
  it('ANNEE_ELECTION est l\'année des deux tours', () => {
    assert.match(ANNEE_ELECTION, /^\d{4}$/);
    for (const t of TOURS) assert.equal(t.date.slice(0, 4), ANNEE_ELECTION);
    assert.equal(libellesTours().annee, ANNEE_ELECTION);
  });

  it('sous-titre et phrase de partage contiennent l\'année calculée', () => {
    assert.ok(SOUS_TITRE.includes(ANNEE_ELECTION), SOUS_TITRE);
    assert.ok(PROMESSE_PARTAGE.includes(ANNEE_ELECTION), PROMESSE_PARTAGE);
    assert.equal(ALT_PARTAGE, PROMESSE_PARTAGE);
  });

  it('aucune année écrite à la main dans les sources de ces textes', () => {
    const identite = sansCommentaires(lire('src/lib/identite.ts'))
      .split('\n')
      // Seule exception : l'intitulé public du jeu data.gouv.fr, nom d'une source extérieure, pas un texte du site.
      .filter((l) => !l.includes('NOM_JEU_DATAGOUV'))
      .join('\n');
    for (const [fichier, src] of [
      ['src/lib/identite.ts', identite],
      ['src/lib/partage.ts', sansCommentaires(lire('src/lib/partage.ts'))],
      ['src/pages/index.astro', sansCommentaires(lire('src/pages/index.astro'))],
    ] as const) {
      const m = ANNEE_LITTERALE.exec(src);
      assert.equal(m, null, `${fichier} : année écrite à la main (${m?.[0]}) ; utiliser ANNEE_ELECTION ou libellesTours().annee`);
    }
  });

  it('les sources passent par ANNEE_ELECTION ou libellesTours', () => {
    assert.match(lire('src/lib/identite.ts'), /export const SOUS_TITRE = `Présidentielle \$\{ANNEE_ELECTION\} :/);
    assert.match(lire('src/lib/partage.ts'), /export const PROMESSE_PARTAGE = `Les programmes de la présidentielle \$\{ANNEE_ELECTION\},/);
    const accueil = lire('src/pages/index.astro');
    assert.match(accueil, /les programmes de la présidentielle \$\{tours\.annee\}`/);
    assert.match(accueil, /<h1>Les programmes de la présidentielle \{tours\.annee\}, à votre niveau<\/h1>/);
    assert.match(accueil, /l'élection présidentielle de \{tours\.annee\}, un thème à la fois/);
  });
});
