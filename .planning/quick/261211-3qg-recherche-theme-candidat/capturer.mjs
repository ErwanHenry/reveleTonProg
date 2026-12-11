// Captures de la recherche (quick 261211-3qg), sur un dist construit en production avec le vrai corpus.
// Usage : fnm exec --using=24 node capturer.mjs --dist <dossier> --sortie <dossier> [--port <n>] [--mot <saisie>]
// Sert le dist avec le serveur des tests navigateur (e2e/serveur.ts, mêmes en-têtes CSP que Caddy) ; JavaScript actif
// cette fois : accueil et /candidats/, bureau (1280 x 900) et téléphone (375 x 812), champ vide, puis saisie, puis
// « Aucun résultat » sur téléphone. Sortie en PNG, à réduire ensuite par sips (JPEG).
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { creerServeur } from '../../../e2e/serveur.ts';

const a = process.argv.slice(2);
const val = (n, d) => (a.includes(n) ? a[a.indexOf(n) + 1] : d);
const dist = path.resolve(val('--dist'));
const sortie = path.resolve(val('--sortie'));
const port = Number(val('--port', '4343'));
let mot = val('--mot', 'cheve');
mkdirSync(sortie, { recursive: true });

const serveur = creerServeur(dist);
await new Promise((ok, ko) => serveur.once('error', ko).listen(port, '127.0.0.1', ok));
const browser = await chromium.launch();
try {
  const FORMATS = [['bureau', 1280, 900], ['mobile', 375, 812]];
  const PAGES = [['accueil', '/'], ['candidats', '/candidats/']];
  for (const [format, w, h] of FORMATS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, locale: 'fr-FR' });
    const page = await ctx.newPage();
    for (const [nom, url] of PAGES) {
      await page.goto(`http://127.0.0.1:${port}${url}`, { waitUntil: 'load' });
      const champ = page.getByRole('searchbox');
      await champ.waitFor({ state: 'visible' });
      if (format === 'bureau' && nom === 'accueil') {
        // Si la saisie voulue ne trouve rien, repli sur le premier nom accentué de l'index
        await champ.fill(mot);
        if ((await page.locator('.recherche-resultat a:visible').count()) === 0) {
          mot = await page.locator('.recherche-resultat a').evaluateAll((as) => {
            const n = as.map((x) => x.textContent ?? '').find((t) => /\p{M}/u.test(t.normalize('NFD'))) ?? '';
            return (n.split(/[\s'’-]+/).find((w) => /\p{M}/u.test(w.normalize('NFD'))) ?? n).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
          });
          console.log(`saisie de repli : ${mot}`);
        }
        await champ.fill('');
      }
      await page.screenshot({ path: path.join(sortie, `${format}-${nom}-vide.png`) });
      await champ.fill(mot);
      await champ.focus();
      await page.screenshot({ path: path.join(sortie, `${format}-${nom}-saisie.png`) });
      if (format === 'mobile') {
        await champ.fill('zzzzqx');
        await page.screenshot({ path: path.join(sortie, `${format}-${nom}-aucun-resultat.png`) });
      }
    }
    await ctx.close();
  }
} finally {
  await browser.close();
  serveur.close();
}
console.log(`captures écrites dans ${sortie}, saisie : ${mot}`);
