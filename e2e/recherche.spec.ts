// Recherche d'un thème ou d'un candidat (quick 261211-3qg), avec JavaScript : le champ du composant src/components/Recherche.astro
// est montré par src/scripts/recherche.js sur l'accueil, /candidats/ et /themes/. Aucun nom en dur : les cas sont calculés
// sur les liens que la page contient (le vrai corpus et la fixture n'ont ni les mêmes noms ni les mêmes thèmes), et le résultat
// attendu d'une saisie est recalculé ici par un oracle écrit à part (pas la fonction du script).
// Sans JavaScript : e2e/recherche-sans-js.spec.ts.
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { premierePage } from './pages.ts';

const URLS = [
  { nom: 'accueil', url: premierePage((p) => p.url === '/', 'l’accueil').url },
  { nom: '/candidats/', url: premierePage((p) => p.url === '/candidats/', '/candidats/').url },
  { nom: '/themes/', url: premierePage((p) => p.url === '/themes/', '/themes/').url },
] as const;

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

interface Entree {
  nom: string;
  href: string;
  type: string;
}

/** Les résultats possibles, dans l'ordre du HTML (cachés ou non). */
async function entrees(page: Page): Promise<Entree[]> {
  return page.locator('.recherche-resultat').evaluateAll((lis) =>
    lis.map((li) => ({
      nom: li.querySelector('a')?.textContent ?? '',
      href: li.querySelector('a')?.getAttribute('href') ?? '',
      type: li.querySelector('.recherche-type')?.textContent ?? '',
    })),
  );
}

async function visibles(page: Page): Promise<string[]> {
  return page.locator('.recherche-resultat a:visible').evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
}

/** Oracle : mots d'un texte sans accent, sans casse, sans ponctuation (écrit ici, indépendamment de recherche.js). */
function mots(s: string): string[] {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .split(/[^a-z0-9]+/)
    .filter((m) => m !== '');
}

/** Hrefs attendus pour une saisie : chaque mot saisi commence un mot du nom, dans n'importe quel ordre. */
function attendus(tous: Entree[], saisie: string): string[] {
  const q = mots(saisie);
  if (q.length === 0) return [];
  return tous.filter((e) => q.every((m) => mots(e.nom).some((w) => w.startsWith(m)))).map((e) => e.href);
}

/** Première lettre qui commence un mot dans le plus grand nombre de noms : une saisie qui retient plusieurs résultats. */
async function saisieCommune(page: Page): Promise<string> {
  const tous = await entrees(page);
  const comptes = new Map<string, number>();
  for (const e of tous) for (const l of new Set(mots(e.nom).map((w) => w.charAt(0)))) comptes.set(l, (comptes.get(l) ?? 0) + 1);
  const [lettre = '', n = 0] = [...comptes.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] ?? [];
  expect(n, `lettre qui commence un mot dans au moins deux noms (« ${lettre} »)`).toBeGreaterThan(1);
  return lettre;
}

const aUnAccent = (s: string): boolean => /\p{M}/u.test(s.normalize('NFD'));

/** Nombre de résultats tel que la zone d'état doit l'annoncer. */
const annonce = (n: number): string => (n === 0 ? 'Aucun résultat' : n === 1 ? '1 résultat' : `${n} résultats`);

for (const { nom, url } of URLS) {
  test.describe(`recherche, ${nom}`, () => {
    test('le champ est visible, nommé, dans un formulaire de recherche, sans name ni action', async ({ page }) => {
      await page.goto(url);
      const champ = page.getByRole('searchbox', { name: 'Rechercher un thème ou un candidat' });
      await expect(champ).toBeVisible();
      await expect(page.getByRole('search')).toHaveCount(1);
      await expect(champ).toHaveAttribute('placeholder', 'Un nom ou un thème');
      expect(await champ.getAttribute('name'), 'name du champ').toBeNull();
      expect(await page.locator('.recherche form').getAttribute('action'), 'action du formulaire').toBeNull();
      expect(await page.locator('.recherche form').getAttribute('method'), 'method du formulaire').toBeNull();
      // Rien n'est affiché avant la saisie : ni liste, ni état.
      expect(await visibles(page)).toEqual([]);
      await expect(page.locator('.recherche [role=status]')).toHaveText('');
    });

    test('les résultats possibles : thèmes d’abord puis candidats, chacun alphabétique, mêmes candidats que /candidats/', async ({ page }) => {
      await page.goto(url);
      const tous = await entrees(page);
      expect(tous.length, 'entrées').toBeGreaterThan(0);
      const themes = tous.filter((e) => e.type === 'Thème');
      const candidats = tous.filter((e) => e.type === 'Candidat');
      expect(tous.map((e) => e.type), 'thèmes avant candidats').toEqual([...themes, ...candidats].map((e) => e.type));
      expect(tous.length).toBe(themes.length + candidats.length);
      const collator = new Intl.Collator('fr');
      expect(themes.map((e) => e.nom), 'thèmes alphabétiques').toEqual([...themes.map((e) => e.nom)].sort((a, b) => collator.compare(a, b)));
      // Source indépendante : le HTML de /candidats/ et de /themes/ dans le dist servi.
      const sourceCandidats = premierePage((p) => p.url === '/candidats/', '/candidats/').fichier;
      const liensCandidats = [...readFileSync(sourceCandidats, 'utf8').matchAll(/<p class="ligne-nom"><a href="([^"]+)">/g)].map((m) => m[1]);
      expect(candidats.map((e) => e.href), 'candidats : ceux de /candidats/, dans son ordre').toEqual(liensCandidats);
      const sourceThemes = premierePage((p) => p.url === '/themes/', '/themes/').fichier;
      const liensThemes = [...readFileSync(sourceThemes, 'utf8').matchAll(/<a class="tuile-lien" href="([^"]+)">/g)].map((m) => m[1]);
      expect([...themes.map((e) => e.href)].sort(), 'thèmes : ceux de /themes/').toEqual([...liensThemes].sort());
    });

    test('accents, majuscules, trait d’union, apostrophe, mots dans le désordre', async ({ page }) => {
      await page.goto(url);
      const tous = await entrees(page);
      const champ = page.getByRole('searchbox');
      const accentue = tous.find((e) => aUnAccent(e.nom));
      expect(accentue, 'aucun nom accentué dans le jeu : le cas accent ne peut pas être calculé').toBeDefined();
      const mot = accentue!.nom.split(/[\s'’-]+/).find((w) => aUnAccent(w)) as string;
      const sansAccent = mot.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
      // « cheve » trouve « Chevé » : sans accent, accentuée, en majuscules, début de mot seulement
      for (const saisie of [sansAccent, mot, mot.toUpperCase(), sansAccent.slice(0, 3)]) {
        await champ.fill(saisie);
        const vus = await visibles(page);
        expect(vus, `« ${saisie} » doit trouver ${accentue!.nom}`).toContain(accentue!.href);
        expect(vus, `« ${saisie} » : les résultats attendus, rien de plus`).toEqual(attendus(tous, saisie));
      }
      // Un milieu de mot ne trouve rien de plus : « hevé » n'est pas le début d'un mot
      await champ.fill(sansAccent.slice(1));
      expect(await visibles(page), 'milieu de mot').toEqual(attendus(tous, sansAccent.slice(1)));

      // Noms de plus d'un mot : désordre, trait d'union et apostrophes saisis à la place des espaces
      const composes = tous.filter((e) => mots(e.nom).length >= 2).slice(0, 6);
      expect(composes.length, 'noms de plusieurs mots').toBeGreaterThan(0);
      for (const e of composes) {
        const m = mots(e.nom);
        for (const saisie of [[...m].reverse().join(' '), m.join('-'), m.join('’'), m.join("'"), `  ${m.join('  ')}  `, e.nom]) {
          await champ.fill(saisie);
          const vus = await visibles(page);
          expect(vus, `« ${saisie} » doit trouver ${e.nom}`).toContain(e.href);
          expect(vus, `« ${saisie} »`).toEqual(attendus(tous, saisie));
        }
      }
      // Un nom écrit avec trait d'union ou apostrophe dans le jeu se trouve aussi par ses morceaux
      for (const e of tous.filter((x) => /['’-]/.test(x.nom)).slice(0, 4)) {
        for (const morceau of e.nom.split(/['’-]/)) {
          await champ.fill(morceau);
          expect(await visibles(page), `« ${morceau} » (morceau de ${e.nom})`).toContain(e.href);
        }
      }
    });

    test('table de saisies : les résultats visibles sont exactement ceux de l’oracle', async ({ page }) => {
      await page.goto(url);
      const tous = await entrees(page);
      const champ = page.getByRole('searchbox');
      const saisies = [await saisieCommune(page), 'e', 'a', 'i', 'o', 'ar', 'th', 'zzzzqx', '   ', '', '12', '--', 'é', 'œ', ...tous.map((e) => e.nom.split(/\s+/)[0] ?? '')];
      for (const saisie of saisies) {
        await champ.fill(saisie);
        const vus = await visibles(page);
        expect(vus, `saisie « ${saisie} »`).toEqual(attendus(tous, saisie));
        await expect(page.locator('.recherche [role=status]')).toHaveText(saisie === '' || mots(saisie).length === 0 ? '' : annonce(vus.length));
        // La liste n'est visible que s'il y a au moins un résultat
        await expect(page.locator('.recherche-liste')).toBeVisible({ visible: vus.length > 0 });
      }
    });

    test('ordre des résultats : celui de la liste, jamais celui de la saisie ni de la pertinence', async ({ page }) => {
      await page.goto(url);
      const tous = await entrees(page);
      const champ = page.getByRole('searchbox');
      const positions = new Map(tous.map((e, i) => [e.href, i]));
      const saisies = [await saisieCommune(page), 'e', 'a', 'a e', 'e a', 'r', 'n', 'o l', 'l o', ...tous.slice(-3).map((e) => [...mots(e.nom)].reverse().join(' '))];
      for (const saisie of saisies) {
        await champ.fill(saisie);
        const vus = (await visibles(page)).map((h) => positions.get(h) ?? -1);
        expect(vus, `saisie « ${saisie} » : résultats dans l'ordre de la liste`).toEqual([...vus].sort((a, b) => a - b));
        expect(vus).not.toContain(-1);
        const types = (await page.locator('.recherche-resultat:visible .recherche-type').allTextContents());
        expect(types, `saisie « ${saisie} » : thèmes avant candidats`).toEqual([...types].sort((a, b) => (a === b ? 0 : a === 'Thème' ? -1 : 1)));
      }
      // Même ordre quand la saisie est le nom entier d'un candidat placé en fin de liste : il n'est pas remonté
      const dernier = tous[tous.length - 1];
      expect(dernier).toBeDefined();
      await champ.fill(mots(dernier?.nom ?? '')[0] ?? '');
      const vus = await visibles(page);
      const premier = tous.find((e) => vus.includes(e.href));
      expect(vus[0], 'le premier résultat est le premier de la liste, pas le plus proche de la saisie').toBe(premier?.href);
    });

    test('aucun résultat : annoncé dans la zone role=status, liste cachée, Entrée ne va nulle part', async ({ page }) => {
      await page.goto(url);
      const champ = page.getByRole('searchbox');
      const etat = page.getByRole('status').filter({ hasText: /./ });
      await champ.fill('zzzzqx');
      await expect(page.locator('.recherche [role=status]')).toHaveText('Aucun résultat');
      await expect(page.locator('.recherche [role=status]')).toBeVisible();
      expect(await visibles(page)).toEqual([]);
      await expect(page.locator('.recherche-liste')).toBeHidden();
      await expect(etat).toHaveCount(1);
      await champ.press('Enter');
      expect(new URL(page.url()).pathname, 'Entrée sans résultat : on reste sur la page').toBe(url);
      await expect(champ).toHaveValue('zzzzqx');
    });

    test('Entrée va à la page du premier résultat', async ({ page }) => {
      await page.goto(url);
      const tous = await entrees(page);
      const champ = page.getByRole('searchbox');
      // Saisie qui retient plusieurs résultats : le premier de la liste
      const commune = await saisieCommune(page);
      await champ.fill(commune);
      const vus = await visibles(page);
      expect(vus.length, `plusieurs résultats pour « ${commune} »`).toBeGreaterThan(1);
      await Promise.all([page.waitForURL((u) => u.pathname === vus[0]), champ.press('Enter')]);
      expect(tous.map((e) => e.href)).toContain(vus[0]);
      await expect(page.locator('h1')).toBeVisible();
      // Saisie qui n'en retient qu'un : celui-là
      await page.goto(url);
      const cible = tous[tous.length - 1];
      expect(cible).toBeDefined();
      const nomCible = cible?.nom ?? '';
      await page.getByRole('searchbox').fill(nomCible);
      expect(await visibles(page)).toEqual(attendus(tous, nomCible));
      const premier = (await visibles(page))[0];
      await Promise.all([page.waitForURL((u) => u.pathname === premier), page.getByRole('searchbox').press('Enter')]);
    });

    test('un clic sur un résultat ouvre sa page', async ({ page }) => {
      await page.goto(url);
      const champ = page.getByRole('searchbox');
      await champ.fill('e');
      const liens = page.locator('.recherche-resultat a:visible');
      const dernier = liens.last();
      const href = await dernier.getAttribute('href');
      await Promise.all([page.waitForURL((u) => u.pathname === href), dernier.click()]);
      await expect(page.locator('h1')).toBeVisible();
    });

    test('Échap vide le champ, masque les résultats et l’état, et garde le focus dans le champ', async ({ page }) => {
      await page.goto(url);
      const champ = page.getByRole('searchbox');
      await champ.fill('e');
      expect((await visibles(page)).length).toBeGreaterThan(0);
      await champ.press('Escape');
      await expect(champ).toHaveValue('');
      await expect(champ).toBeFocused();
      expect(await visibles(page)).toEqual([]);
      await expect(page.locator('.recherche-liste')).toBeHidden();
      await expect(page.locator('.recherche [role=status]')).toHaveText('');
      // Échap depuis un résultat : revient au champ vidé
      await champ.fill('e');
      await champ.press('ArrowDown');
      await page.keyboard.press('Escape');
      await expect(champ).toBeFocused();
      await expect(champ).toHaveValue('');
      expect(await visibles(page)).toEqual([]);
    });

    test('clavier : Tab puis flèches bas et haut entre le champ et les résultats', async ({ page }) => {
      await page.goto(url);
      const champ = page.getByRole('searchbox');
      await champ.fill(await saisieCommune(page));
      const vus = await visibles(page);
      expect(vus.length).toBeGreaterThan(1);
      const actif = (): Promise<string | null> => page.evaluate(() => document.activeElement?.getAttribute('href') ?? document.activeElement?.tagName ?? null);
      // Tab seul suffit : du champ au premier résultat, puis au suivant
      await champ.focus();
      await page.keyboard.press('Tab');
      expect(await actif(), 'Tab depuis le champ : le premier résultat').toBe(vus[0]);
      await page.keyboard.press('Tab');
      expect(await actif(), 'Tab : le deuxième résultat').toBe(vus[1]);
      // Flèches
      await champ.focus();
      await page.keyboard.press('ArrowDown');
      expect(await actif(), 'flèche bas depuis le champ').toBe(vus[0]);
      await page.keyboard.press('ArrowDown');
      expect(await actif(), 'flèche bas').toBe(vus[1]);
      await page.keyboard.press('ArrowUp');
      expect(await actif(), 'flèche haut').toBe(vus[0]);
      await page.keyboard.press('ArrowUp');
      expect(await actif(), 'flèche haut du premier résultat : le champ').toBe('INPUT');
      // Fin de liste : la dernière flèche bas reste sur le dernier résultat
      await champ.focus();
      for (let i = 0; i < vus.length + 2; i++) await page.keyboard.press('ArrowDown');
      expect(await actif(), 'flèche bas au-delà du dernier').toBe(vus[vus.length - 1]);
      // Entrée sur un résultat suit le lien
      await Promise.all([page.waitForURL((u) => u.pathname === vus[vus.length - 1]), page.keyboard.press('Enter')]);
    });

    for (const viewport of [{ width: 1280, height: 900 }, { width: 375, height: 812 }]) {
      test(`cibles d’au moins 44 px (${viewport.width} px) : champ et résultats`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.goto(url);
        const champ = page.getByRole('searchbox');
        const boiteChamp = await champ.boundingBox();
        expect(boiteChamp!.height, 'hauteur du champ').toBeGreaterThanOrEqual(44);
        await champ.fill(await saisieCommune(page));
        const liens = page.locator('.recherche-resultat a:visible');
        const n = await liens.count();
        expect(n).toBeGreaterThan(1);
        for (let i = 0; i < n; i++) {
          const b = await liens.nth(i).boundingBox();
          expect(b!.height, `résultat ${i} : ${await liens.nth(i).textContent()}`).toBeGreaterThanOrEqual(43.5);
          expect(b!.width, `résultat ${i} : largeur`).toBeGreaterThanOrEqual(44);
        }
      });
    }

    test('aucune requête réseau après le chargement, quoi qu’on saisisse', async ({ page }) => {
      await page.goto(url, { waitUntil: 'load' });
      const requetes: string[] = [];
      page.on('request', (r) => requetes.push(`${r.method()} ${r.url()}`));
      const champ = page.getByRole('searchbox');
      await champ.pressSequentially('ma', { delay: 20 });
      await champ.fill('e');
      await champ.press('ArrowDown');
      await page.keyboard.press('ArrowUp');
      await champ.fill('zzzzqx');
      await champ.press('Enter');
      await champ.press('Escape');
      await champ.fill('e');
      await page.waitForTimeout(300);
      expect(requetes, 'requêtes parties après le chargement').toEqual([]);
    });

    test('rien n’est mémorisé : ni localStorage, ni sessionStorage, ni cookie ; l’adresse ne change pas', async ({ page, context }) => {
      await page.goto(url);
      const mesurer = (): Promise<{ local: number; session: number; cookie: string; adresse: string; hash: string; search: string }> =>
        page.evaluate(() => ({
          local: localStorage.length,
          session: sessionStorage.length,
          cookie: document.cookie,
          adresse: location.href,
          hash: location.hash,
          search: location.search,
        }));
      const avant = await mesurer();
      const champ = page.getByRole('searchbox');
      await champ.pressSequentially('ma', { delay: 20 });
      expect((await mesurer()).adresse, 'adresse après saisie').toBe(avant.adresse);
      await champ.fill('e');
      await champ.press('ArrowDown');
      await page.keyboard.press('ArrowUp');
      await champ.fill('zzzzqx');
      await champ.press('Enter');
      await champ.press('Escape');
      await champ.fill('Jean Luc');
      const apres = await mesurer();
      expect(apres, 'état après saisies').toEqual(avant);
      expect(apres.local, 'localStorage').toBe(0);
      expect(apres.session, 'sessionStorage').toBe(0);
      expect(apres.cookie, 'document.cookie').toBe('');
      expect(apres.hash).toBe('');
      expect(apres.search).toBe('');
      expect(await context.cookies(), 'cookies du contexte').toEqual([]);
    });

    test('audit axe avec des résultats affichés, à 1280 puis 375 px', async ({ page }) => {
      for (const largeur of [1280, 375]) {
        await page.setViewportSize({ width: largeur, height: largeur === 1280 ? 900 : 812 });
        await page.goto(url);
        const champ = page.getByRole('searchbox');
        for (const saisie of [await saisieCommune(page), 'zzzzqx']) {
          await champ.fill(saisie);
          const res = await new AxeBuilder({ page }).withTags(TAGS).analyze();
          const graves = res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
          expect(
            graves,
            `${largeur} px, « ${saisie} » : ${graves.map((v) => `${v.id} : ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`).join('\n')}`,
          ).toEqual([]);
        }
      }
    });

    test('reflow : à 320 px et texte à 160 %, résultats affichés, aucun défilement horizontal ni texte coupé', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      await page.goto(url);
      await page.addStyleTag({ content: 'html { font-size: 160% !important }' });
      await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important }' });
      const champ = page.getByRole('searchbox');
      for (const saisie of [await saisieCommune(page), 'zzzzqx']) {
        await champ.fill(saisie);
        const defauts = await page.evaluate(() => {
          const out: string[] = [];
          const de = document.documentElement;
          if (de.scrollWidth > de.clientWidth) out.push(`défilement horizontal : ${de.scrollWidth} > ${de.clientWidth}`);
          for (const el of document.querySelectorAll<HTMLElement>('.recherche *')) {
            const r = el.getBoundingClientRect();
            if (r.width <= 1 || r.height <= 1) continue;
            if (r.right > window.innerWidth + 0.5 || r.left < -0.5) out.push(`hors écran : <${el.tagName.toLowerCase()} class="${el.className}"> de ${Math.round(r.left)} à ${Math.round(r.right)}`);
            const cs = getComputedStyle(el);
            if ((cs.overflowX === 'hidden' || cs.textOverflow === 'ellipsis') && el.scrollWidth > el.clientWidth + 1) out.push(`texte coupé : <${el.tagName.toLowerCase()}>`);
          }
          return out;
        });
        expect(defauts, `saisie « ${saisie} » : ${defauts.join(' ; ')}`).toEqual([]);
      }
    });
  });
}
