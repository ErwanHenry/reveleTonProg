// Quick 261211-dei : bloc de commandes de la page thème. Une barre (niveau de lecture, ordre des candidats), la
// description du seul niveau coché, « Aller à un candidat » dans la rangée de repères, et l'ordre de tabulation qui
// suit l'ordre visuel. Les deux corpus ; polices larges imposées comme e2e/texte.spec.ts (polices Linux de la CI).
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { NIVEAUX, premierePage } from './pages.ts';

const theme = premierePage((p) => p.estTheme && readFileSync(p.fichier, 'utf8').includes('class="acces-candidats"'), 'une page thème avec la liste et des cartes');
const POLICE_LARGE = '* { font-family: Verdana, "DejaVu Sans", sans-serif !important }';

interface Boite {
  x: number;
  y: number;
  w: number;
  h: number;
}

async function boite(page: Page, sel: string): Promise<Boite> {
  const b = await page.locator(sel).first().boundingBox();
  expect(b, `${sel} visible`).not.toBeNull();
  const { x, y, width, height } = b as { x: number; y: number; width: number; height: number };
  return { x, y, w: width, h: height };
}

async function ouvrir(page: Page, largeur: number, hauteur: number): Promise<void> {
  await page.setViewportSize({ width: largeur, height: hauteur });
  await page.goto(theme.url);
}

test.describe('theme commandes : avec JavaScript', () => {
  test('1280 px : une seule description visible (celle du niveau coché), « Ce choix s’applique » visible', async ({ page }) => {
    await ouvrir(page, 1280, 800);
    await expect(page.locator('.niveau-desc:visible')).toHaveCount(1);
    await expect(page.locator('#niveaux-aide')).toBeVisible();
    for (const niveau of NIVEAUX) {
      await page.locator(`#niv-${niveau}`).check();
      await expect(page.locator('.niveau-desc:visible')).toHaveCount(1);
      await expect(page.locator(`#niv-${niveau}-desc`)).toBeVisible();
      await expect(page.locator(`#niv-${niveau}`)).toHaveAccessibleDescription(/\S/);
      await expect(page.locator('#niveaux-aide')).toBeVisible();
    }
  });

  test('1280 px : niveau et ordre côte à côte dans une même barre, la première carte dans le premier écran', async ({ page }) => {
    await ouvrir(page, 1280, 800);
    const niveau = await boite(page, 'fieldset.niveaux');
    const ordre = await boite(page, '.ordre-bloc');
    expect(ordre.x, 'ordre à droite du niveau').toBeGreaterThanOrEqual(niveau.x + niveau.w - 1);
    expect(Math.abs(ordre.y - niveau.y) < niveau.h && ordre.y + ordre.h > niveau.y, 'sur la même rangée').toBe(true);
    const carte = await boite(page, 'li.cellule');
    expect(carte.y, 'la première carte commence avant le bas du premier écran').toBeLessThan(800);
  });

  test('375 px : niveau puis ordre, empilés, sans défilement horizontal', async ({ page }) => {
    await ouvrir(page, 375, 812);
    await page.addStyleTag({ content: POLICE_LARGE });
    const niveau = await boite(page, 'fieldset.niveaux');
    const ordre = await boite(page, '.ordre-bloc');
    expect(ordre.y, 'ordre sous le niveau').toBeGreaterThanOrEqual(niveau.y + niveau.h - 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  test('« Aller à un candidat » : s’ouvre au clavier, le panneau reste dans l’écran à 375 px et ne décale pas la barre', async ({ page }) => {
    await ouvrir(page, 375, 812);
    await page.addStyleTag({ content: POLICE_LARGE });
    const avant = await boite(page, 'fieldset.niveaux');
    await page.locator('details.acces-candidats > summary').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('details.acces-candidats')).toHaveJSProperty('open', true);
    const panneau = await boite(page, 'details.acces-candidats nav');
    expect(panneau.x).toBeGreaterThanOrEqual(0);
    expect(panneau.x + panneau.w).toBeLessThanOrEqual(375);
    const apres = await boite(page, 'fieldset.niveaux');
    expect(apres.y, 'la barre n’a pas bougé').toBeCloseTo(avant.y, 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // Tab entre dans le panneau, sur le premier nom ; Espace referme depuis le résumé
    await page.keyboard.press('Tab');
    await expect(page.locator('details.acces-candidats a').first()).toBeFocused();
    await page.locator('details.acces-candidats > summary').focus();
    await page.keyboard.press('Space');
    await expect(page.locator('details.acces-candidats')).toHaveJSProperty('open', false);
  });

  test('320 px avec texte à 160 % : panneau ouvert, Gros caractères coché, aucun défilement horizontal', async ({ page }) => {
    await ouvrir(page, 320, 800);
    await page.addStyleTag({ content: `html { font-size: 160% !important } ${POLICE_LARGE}` });
    await page.locator('#niv-aine').check();
    await page.locator('details.acces-candidats > summary').click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    const panneau = await boite(page, 'details.acces-candidats nav');
    expect(panneau.x + panneau.w).toBeLessThanOrEqual(320.5);
  });

  for (const [largeur, hauteur] of [
    [1280, 800],
    [375, 812],
  ] as const) {
    test(`${largeur} px : cibles de 44 px au moins (48 px en Gros caractères) pour le bouton, les niveaux et l’ordre`, async ({ page }) => {
      await ouvrir(page, largeur, hauteur);
      await page.addStyleTag({ content: POLICE_LARGE });
      const hauteurs = async (): Promise<number[]> =>
        page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>('details.acces-candidats > summary, .niveau label, .ordre-option label')]
            .filter((e) => e.checkVisibility())
            .map((e) => e.getBoundingClientRect().height),
        );
      const normal = await hauteurs();
      expect(normal.length).toBe(7);
      expect(Math.min(...normal)).toBeGreaterThanOrEqual(44);
      await page.locator('#niv-aine').check();
      expect(Math.min(...(await hauteurs()))).toBeGreaterThanOrEqual(48);
    });
  }

  for (const [largeur, hauteur, aine] of [
    [1280, 800, false],
    [1280, 800, true],
    [375, 812, false],
    [375, 812, true],
  ] as const) {
    test(`${largeur} px${aine ? ', Gros caractères' : ''} : l’ordre de tabulation suit l’ordre visuel`, async ({ page }) => {
      await ouvrir(page, largeur, hauteur);
      if (aine) await page.locator('#niv-aine').check();
      await page.locator('details.acces-candidats > summary').focus();
      // Arrêts : bouton, niveau (un par groupe de radios), ordre, puis « Ce qui me concerne » s'il est affiché, puis la première carte
      // Chaque arrêt est jugé par sa région (le groupe de commandes qui le contient) : deux colonnes se lisent colonne
      // après colonne, un radio de niveau sur la 2e ligne de pastilles précède donc le choix de l'ordre qui est à droite.
      const arrets: { cle: string; haut: number; gauche: number; bas: number; droite: number }[] = [];
      const nb = aine ? 5 : 4;
      for (let i = 0; i < nb; i++) {
        arrets.push(
          await page.evaluate(() => {
            const el = document.activeElement as HTMLElement;
            const region = el.closest('fieldset.niveaux, .ordre-bloc, details.acces-candidats, .concerne-aine, li.cellule') ?? el;
            const r = region.getBoundingClientRect();
            const cle = el instanceof HTMLInputElement ? `${el.name}:${el.id}` : (el.closest('.concerne-aine') !== null ? 'concerne' : el.tagName.toLowerCase());
            return { cle, haut: r.top + window.scrollY, gauche: r.left, bas: r.bottom + window.scrollY, droite: r.right };
          }),
        );
        await page.keyboard.press('Tab');
      }
      const cles = arrets.map((a) => a.cle);
      expect(cles.slice(0, 3)).toEqual(['summary', expect.stringMatching(/^niveau:/), expect.stringMatching(/^ordre:/)]);
      if (aine) expect(cles[3]).toBe('concerne');
      // Chaque région est après la précédente à l'écran : plus bas, ou à droite sur la même rangée
      for (let i = 1; i < arrets.length; i++) {
        const a = arrets[i - 1]!;
        const b = arrets[i]!;
        const dessous = b.haut >= a.bas - 2;
        const adroite = b.gauche >= a.droite - 2 && b.haut < a.bas && b.bas > a.haut;
        expect(dessous || adroite, `arrêt ${i} (${b.cle}) après ${a.cle} : ${JSON.stringify([a, b])}`).toBe(true);
      }
    });
  }
});

test.describe('theme commandes : sans JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('le bloc d’ordre reste caché, « L’ordre aléatoire demande JavaScript. » s’affiche, les niveaux marchent', async ({ page }) => {
    await ouvrir(page, 1280, 800);
    await expect(page.locator('.ordre')).toBeHidden();
    await expect(page.locator('.ordre-aide-sansjs')).toBeVisible();
    await expect(page.locator('.ordre-aide-sansjs')).toHaveText("L'ordre aléatoire demande JavaScript.");
    await expect(page.locator('.niveau-desc:visible')).toHaveCount(1);
    await page.locator('#niv-enfant').check();
    await expect(page.locator('#niv-enfant-desc')).toBeVisible();
    await expect(page.locator('.niveau-desc:visible')).toHaveCount(1);
  });
});
