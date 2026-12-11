// Recherche d'un thème ou d'un candidat (quick 261211-3qg), sans JavaScript (projet « sans-js », javaScriptEnabled: false) :
// tout le composant est caché dans le HTML et c'est le script qui le montre. Sans script, aucun champ mort : il n'est ni
// visible ni dans l'arbre d'accessibilité, et le repli est la liste complète déjà présente (/candidats/ et /themes/,
// liées depuis l'accueil). Aucun texte propre au sans-JS n'est ajouté.
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { premierePage } from './pages.ts';

const accueil = premierePage((p) => p.url === '/', 'l’accueil');
const candidats = premierePage((p) => p.url === '/candidats/', '/candidats/');
const themes = premierePage((p) => p.url === '/themes/', '/themes/');

for (const p of [accueil, candidats, themes]) {
  test(`${p.url} : le composant est dans le HTML mais ni visible ni dans l’arbre d’accessibilité`, async ({ page }) => {
    await page.goto(p.url);
    expect(await page.evaluate(() => document.documentElement.hasAttribute('data-js-niveau')), 'JavaScript coupé').toBe(false);
    await expect(page.locator('[data-recherche]')).toHaveCount(1);
    await expect(page.locator('[data-recherche]')).toBeHidden();
    await expect(page.locator('[data-recherche]')).toHaveAttribute('hidden', '');
    for (const sel of ['.recherche-champ', '.recherche-etiquette', '.recherche-liste', '.recherche-etat', '.recherche-resultat a']) {
      for (const el of await page.locator(sel).all()) await expect(el, sel).toBeHidden();
    }
    expect(await page.locator('.recherche-champ').isVisible()).toBe(false);
    // Arbre d'accessibilité : ni champ de recherche, ni région de recherche, ni zone d'état, ni libellé, ni lien de résultat
    await expect(page.getByRole('searchbox')).toHaveCount(0);
    await expect(page.getByRole('search')).toHaveCount(0);
    await expect(page.getByText('Rechercher un thème ou un candidat').filter({ visible: true })).toHaveCount(0);
    await expect(page.getByText('Aucun résultat').filter({ visible: true })).toHaveCount(0);
    const arbre = await page.locator('body').ariaSnapshot();
    expect(arbre, 'arbre d’accessibilité').not.toMatch(/Rechercher un thème|searchbox|search\b|Un nom ou un thème/i);
    // Le composant n'a aucune place visible : aucune hauteur
    const hauteur = await page.evaluate(() => document.querySelector('[data-recherche]')?.getBoundingClientRect().height ?? -1);
    expect(hauteur, 'hauteur du composant caché').toBe(0);
  });
}

test('/candidats/ sans JavaScript : tous les candidats de l’index sont des liens visibles de la liste', async ({ page }) => {
  await page.goto(candidats.url);
  const dansIndex = await page.locator('.recherche-resultat a[href^="/candidats/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
  expect(dansIndex.length, 'candidats de l’index').toBeGreaterThan(0);
  const liste = page.locator('main ul.lignes .ligne-nom a');
  const visibles = await liste.evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
  expect(visibles, 'la liste lisible est celle de l’index, dans le même ordre').toEqual(dansIndex);
  for (const lien of await liste.all()) await expect(lien).toBeVisible();
  await expect(page.locator('h1')).toHaveText('Les candidats');
  // Source indépendante : le HTML du dist
  const html = readFileSync(candidats.fichier, 'utf8');
  expect([...html.matchAll(/<p class="ligne-nom"><a href="([^"]+)">/g)].map((m) => m[1])).toEqual(dansIndex);
});

test('/themes/ sans JavaScript : tous les thèmes de l’index sont des tuiles lisibles', async ({ page }) => {
  await page.goto(themes.url);
  const dansIndex = await page.locator('.recherche-resultat a[href^="/themes/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
  expect(dansIndex.length, 'thèmes de l’index').toBeGreaterThan(0);
  const tuiles = page.locator('main .tuiles a.tuile-lien');
  const visibles = await tuiles.evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
  expect([...visibles].sort(), 'les tuiles lisibles sont les thèmes de l’index').toEqual([...dansIndex].sort());
  for (const lien of await tuiles.all()) await expect(lien).toBeVisible();
  await expect(page.locator('h1')).toHaveText('Les thèmes');
});

test('accueil sans JavaScript : les liens vers /candidats/ et /themes/ sont visibles dans main', async ({ page }) => {
  await page.goto(accueil.url);
  await expect(page.locator('main a[href="/candidats/"]').first()).toBeVisible();
  await expect(page.locator('a[href="/themes/"]').first()).toBeVisible();
});
