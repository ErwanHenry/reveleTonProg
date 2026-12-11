// Mesure du chargement à froid de /, /candidats/ et /themes/ d'un dist, avec les deux profils de src/lib/profil-4g.ts
// (même protocole que e2e/4g.spec.ts : contexte neuf, cache coupé, CDP Network.emulateNetworkConditions, loadEventEnd).
// Usage : fnm exec --using=24 node mesurer-4g.mjs --dist <dossier> [--port <n>] [--n <mesures>]
// Serveur des tests navigateur sans en-tête CSP (la mesure compare des pages, pas des en-têtes), gzip niveau 6.
import path from 'node:path';
import { chromium } from '@playwright/test';
import { creerServeur } from '../../../e2e/serveur.ts';
import { PROFILS_4G } from '../../../src/lib/profil-4g.ts';

const a = process.argv.slice(2);
const val = (n, d) => (a.includes(n) ? a[a.indexOf(n) + 1] : d);
const dist = path.resolve(val('--dist'));
const port = Number(val('--port', '4345'));
const n = Number(val('--n', '7'));

const serveur = creerServeur(dist, { csp: null });
await new Promise((ok, ko) => serveur.once('error', ko).listen(port, '127.0.0.1', ok));
const browser = await chromium.launch();
try {
  for (const url of ['/', '/candidats/', '/themes/']) {
    for (const profil of PROFILS_4G) {
      const mesures = [];
      for (let i = 0; i < n; i++) {
        const context = await browser.newContext();
        try {
          const page = await context.newPage();
          const cdp = await context.newCDPSession(page);
          await cdp.send('Network.enable');
          await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
          await cdp.send('Network.emulateNetworkConditions', {
            offline: false,
            latency: profil.latenceRequeteMs,
            downloadThroughput: profil.debitDescendantOctetsParSeconde,
            uploadThroughput: profil.debitMontantOctetsParSeconde,
          });
          await page.goto(`http://127.0.0.1:${port}${url}`, { waitUntil: 'load' });
          mesures.push(Math.round(await page.evaluate(() => {
            const nav = performance.getEntriesByType('navigation')[0];
            return nav.loadEventEnd - nav.startTime;
          })));
        } finally {
          await context.close();
        }
      }
      const tri = [...mesures].sort((x, y) => x - y);
      console.log(`${url}\t${profil.id}\tmin ${tri[0]}\tmédiane ${tri[Math.floor(n / 2)]}\tmax ${tri[n - 1]} ms (budget ${profil.budgetMs})\t[${mesures.join(' ')}]`);
    }
  }
} finally {
  await browser.close();
  serveur.close();
}
