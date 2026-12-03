// Harnais tests/dist (quick 261203-jlz) : interpreterBuild, fonction pure qui lit le résultat d'un spawnSync
// d'`astro build`. Un build tué par le délai du harnais lève une erreur marquée (jamais un faux succès ni un faux
// refus) ; un build en échec garde son code. Ce fichier ne lance jamais astro et n'écrit jamais sur le vrai stderr.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { interpreterBuild } from '../dist/contexte.ts';
import { MARQUEUR_DELAI_BUILD } from '../../scripts/lib/ci-local.ts';

const options = (lignes: string[], delaiMs = 120_000, dureeMs = 4_321) => ({ delaiMs, dureeMs, ecrire: (l: string) => lignes.push(l) });

describe('interpreterBuild (quick 261203-jlz)', () => {
  it('build réussi : status 0 rendu, une ligne [rtp:duree-build]', () => {
    const lignes: string[] = [];
    assert.deepEqual(interpreterBuild('k', { status: 0, signal: null }, options(lignes)), { status: 0 });
    assert.deepEqual(lignes, ['[rtp:duree-build] « k » code 0 en 4.3 s']);
  });

  it('build refusé (status 1) : rendu tel quel, sans marqueur (un vrai refus reste un refus)', () => {
    const lignes: string[] = [];
    assert.deepEqual(interpreterBuild('k', { status: 1, signal: null }, options(lignes)), { status: 1 });
    assert.ok(!lignes.some((l) => l.includes(MARQUEUR_DELAI_BUILD)));
  });

  it('build tué par le délai (ETIMEDOUT) : erreur marquée et une ligne de build tué', () => {
    const lignes: string[] = [];
    assert.throws(
      () => interpreterBuild('k', { status: null, signal: 'SIGTERM', error: { code: 'ETIMEDOUT', message: 'spawnSync astro ETIMEDOUT' } }, options(lignes)),
      (e: unknown) => e instanceof Error && e.message.startsWith(`${MARQUEUR_DELAI_BUILD} build « k » `) && e.message.includes('120 s'),
    );
    assert.equal(lignes.length, 1);
    assert.ok(lignes[0]?.startsWith(`${MARQUEUR_DELAI_BUILD} build « k » tuée après 120 s`), lignes[0]);
  });

  it('ETIMEDOUT avec un code de sortie (processus qui intercepte SIGTERM) : erreur marquée, jamais un refus', () => {
    const lignes: string[] = [];
    assert.throws(
      () => interpreterBuild('k', { status: 1, signal: null, error: { code: 'ETIMEDOUT' } }, options(lignes)),
      (e: unknown) => e instanceof Error && e.message.startsWith(MARQUEUR_DELAI_BUILD),
    );
  });

  it('autre arrêt par signal (SIGKILL sans ETIMEDOUT) : erreur SANS marqueur', () => {
    const lignes: string[] = [];
    assert.throws(
      () => interpreterBuild('k', { status: null, signal: 'SIGKILL' }, options(lignes)),
      (e: unknown) => e instanceof Error && !e.message.includes(MARQUEUR_DELAI_BUILD) && e.message.includes('SIGKILL'),
    );
    assert.ok(!lignes.some((l) => l.includes(MARQUEUR_DELAI_BUILD)));
  });

  it('lancement impossible (ENOBUFS, ENOENT) : erreur sans marqueur, message gardé', () => {
    assert.throws(
      () => interpreterBuild('k', { status: null, signal: 'SIGTERM', error: { code: 'ENOBUFS', message: 'spawnSync astro ENOBUFS' } }, options([])),
      (e: unknown) => e instanceof Error && !e.message.includes(MARQUEUR_DELAI_BUILD) && e.message.includes('ENOBUFS'),
    );
  });
});
