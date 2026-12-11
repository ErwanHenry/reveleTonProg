// Captures de /themes/sante/ pour la quick task 261211-dei : cinq états, bureau 1280 et mobile 375.
// usage : node capturer.mjs <dist> <dossier-sortie> <port>
// Sortie : JPEG bruts (qualité 70) ; la réduction (sips -Z 800 -s formatOptions 45) est faite par le script appelant.
import { mkdirSync } from 'node:fs';
import { chromium } from '../../../../node_modules/@playwright/test/index.mjs';
import { creerServeur } from '../../../../e2e/serveur.ts';

const [dist, sortie, port = '4390'] = process.argv.slice(2);
mkdirSync(sortie, { recursive: true });
const serveur = creerServeur(dist);
await new Promise((ok) => serveur.listen(Number(port), '127.0.0.1', ok));
const b = await chromium.launch();
const ETATS = [
  ['defaut', async () => {}],
  ['enfant', (p) => p.locator('#niv-enfant').check()],
  ['gros', (p) => p.locator('#niv-aine').check()],
  ['liste', (p) => p.locator('details.acces-candidats > summary').click()],
];
for (const [vue, w, h, haut] of [['bureau', 1280, 800, 900], ['mobile', 375, 812, 1300]]) {
  for (const [nom, agir] of ETATS) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    await p.goto(`http://127.0.0.1:${port}/themes/sante/`);
    await agir(p);
    await p.screenshot({ path: `${sortie}/${nom}-${vue}.jpg`, type: 'jpeg', quality: 70, clip: { x: 0, y: 0, width: w, height: haut }, fullPage: true });
    await p.close();
  }
}
await b.close();
serveur.close();
console.log('ok');
