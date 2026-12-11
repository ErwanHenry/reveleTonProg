// Mesures avant/après de la quick task 261211-dei (page thème, page candidat, accueil).
// usage : node mesures.mjs <dist-avant> <dist-apres>   (builds de production, vrai corpus)
// Poids : octets bruts et gzip niveau 6 du HTML (CSS et scripts sont dans la page, ADR-056), texte des <style>.
// Hauteur : du haut de la page au haut de la première carte (li.cellule) de /themes/sante/, par Playwright (Chromium).
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { chromium } from '../../../../node_modules/@playwright/test/index.mjs';
import { creerServeur } from '../../../../e2e/serveur.ts';

const [avant, apres] = process.argv.slice(2);
const PAGES = ['/themes/sante/', '/candidats/nathalie-arthaud/', '/'];
const fichier = (dist, url) => `${dist}${url}index.html`;
const styles = (html) => [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('');

const poids = {};
for (const [nom, dist] of [['avant', avant], ['apres', apres]]) {
  poids[nom] = {};
  for (const url of PAGES) {
    const html = readFileSync(fichier(dist, url));
    const css = styles(html.toString('utf8'));
    poids[nom][url] = {
      brut: html.length,
      gzip6: gzipSync(html, { level: 6 }).length,
      cssBrut: Buffer.byteLength(css),
      cssGzip6: gzipSync(Buffer.from(css), { level: 6 }).length,
      identique: undefined,
    };
  }
}
for (const url of PAGES) {
  poids.apres[url].identique = readFileSync(fichier(avant, url)).equals(readFileSync(fichier(apres, url)));
}

const hauteurs = {};
const b = await chromium.launch();
let port = 4370;
for (const [nom, dist] of [['avant', avant], ['apres', apres]]) {
  const serveur = creerServeur(dist);
  await new Promise((ok) => serveur.listen(port, '127.0.0.1', ok));
  hauteurs[nom] = {};
  for (const [id, w, h] of [['1280', 1280, 800], ['375', 375, 812]]) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    await p.goto(`http://127.0.0.1:${port}/themes/sante/`);
    const m = await p.evaluate(() => {
      const c = document.querySelector('li.cellule').getBoundingClientRect();
      return { hautCarte: Math.round(c.top + window.scrollY), largeurDoc: document.documentElement.scrollWidth, hauteurPage: document.documentElement.scrollHeight };
    });
    hauteurs[nom][id] = m;
    await p.close();
  }
  serveur.close();
  port++;
}
await b.close();
console.log(JSON.stringify({ poids, hauteurs }, null, 2));
