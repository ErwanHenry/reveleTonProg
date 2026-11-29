// Fenêtres de blocage légal des sondages (loi 77-808, art. 11) calculées depuis les dates des tours (TOURS), jamais
// écrites à la main : veille 00h00 au jour du scrutin 20h00, heure de Paris, quel que soit le fuseau du processus.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { TOURS, fenetresBlocage } from '../../src/lib/dates-tours.ts';
import { FENETRES_BLOCAGE } from '../../src/lib/content-core/rules/config.ts';
import { REPO_ROOT } from '../helpers/validate-yaml.ts';

describe('fenêtres de blocage tirées des dates des tours', () => {
  it('FENETRES_BLOCAGE est la fenêtre calculée de chaque tour de TOURS', () => {
    assert.deepEqual(FENETRES_BLOCAGE, fenetresBlocage(TOURS));
    assert.equal(FENETRES_BLOCAGE.length, TOURS.length);
  });

  it('tours fictifs de 2032 : heure d\'été, heure d\'hiver et changement d\'heure la nuit du scrutin', () => {
    const f = fenetresBlocage([
      { numero: 1, date: '2032-04-11' },
      { numero: 2, date: '2032-01-11' },
      { numero: 3, date: '2032-10-31' },
    ]);
    assert.deepEqual(f, [
      {
        debut: Date.UTC(2032, 3, 9, 22, 0),
        fin: Date.UTC(2032, 3, 11, 18, 0),
        libelle: 'du samedi 10 avril 2032 00h00 au dimanche 11 avril 20h00 (heure de Paris)',
      },
      {
        debut: Date.UTC(2032, 0, 9, 23, 0),
        fin: Date.UTC(2032, 0, 11, 19, 0),
        libelle: 'du samedi 10 janvier 2032 00h00 au dimanche 11 janvier 20h00 (heure de Paris)',
      },
      {
        debut: Date.UTC(2032, 9, 29, 22, 0),
        fin: Date.UTC(2032, 9, 31, 19, 0),
        libelle: 'du samedi 30 octobre 2032 00h00 au dimanche 31 octobre 20h00 (heure de Paris)',
      },
    ]);
  });

  it('ordre des numéros, pas de la position ; veille au premier du mois', () => {
    const f = fenetresBlocage([
      { numero: 2, date: '2032-05-02' },
      { numero: 1, date: '2032-04-01' },
    ]);
    assert.equal(f[0]?.libelle, 'du mercredi 31 mars 2032 00h00 au jeudi 1er avril 20h00 (heure de Paris)');
    assert.equal(f[1]?.libelle, 'du samedi 1er mai 2032 00h00 au dimanche 2 mai 20h00 (heure de Paris)');
  });

  it('même résultat sous cinq fuseaux de processus', () => {
    const url = pathToFileURL(path.join(REPO_ROOT, 'src', 'lib', 'content-core', 'rules', 'config.ts')).href;
    const script = `import { FENETRES_BLOCAGE } from ${JSON.stringify(url)}; console.log(JSON.stringify(FENETRES_BLOCAGE));`;
    const sorties = ['UTC', 'Europe/Paris', 'America/Los_Angeles', 'Asia/Tokyo', 'Pacific/Kiritimati'].map((tz) =>
      execFileSync(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, TZ: tz }, encoding: 'utf8' }).trim(),
    );
    for (const s of sorties) assert.equal(s, JSON.stringify(FENETRES_BLOCAGE));
  });

  it('aucune date ni année écrite à la main dans la définition de FENETRES_BLOCAGE', () => {
    const src = readFileSync(path.join(REPO_ROOT, 'src', 'lib', 'content-core', 'rules', 'config.ts'), 'utf8');
    const i = src.indexOf('export const FENETRES_BLOCAGE');
    assert.ok(i >= 0, 'FENETRES_BLOCAGE introuvable');
    const definition = src.slice(i, src.indexOf('fenetresBlocage();', i) + 'fenetresBlocage();'.length);
    assert.match(definition, /fenetresBlocage\(\)/);
    assert.ok(!/Date\.UTC|\b20\d\d\b|avril|mai/.test(definition), `date écrite dans la définition : ${definition}`);
  });
});
