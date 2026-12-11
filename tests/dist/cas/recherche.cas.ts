// Recherche d'un thème ou d'un candidat (quick 261211-3qg) vérifiée sur les builds réelles du corpus fictif corpus-m1,
// en production et en preview : un seul composant, caché dans le HTML, sur l'accueil, /candidats/ et /themes/ et nulle
// part ailleurs ; une entrée par candidat de /candidats/ et par thème de /themes/, dans l'ordre (thèmes puis candidats) ;
// des liens qui existent dans le dist ; aucun nom écrit à la main ; script en ligne identique au fichier source ;
// aucun champ qui parte dans l'adresse. Réutilise « m1-production » et « m1-preview » (aucune build en plus).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { aClasse, analyserHtml, texte, trouver } from '../../../scripts/lib/html.ts';
import type { Noeud } from '../../../scripts/lib/html.ts';
import { materialiserCorpusM1 } from '../../helpers/corpus-m1.ts';
import { INDICATION_RECHERCHE, LIBELLE_RECHERCHE, MOTS_RECHERCHE } from '../../../src/lib/recherche.ts';
import type { ContexteSite } from '../contexte.ts';

const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();
const elements = (n: Noeud): Noeud[] => n.enfants.filter((e): e is Noeud => typeof e !== 'string');
const collator = new Intl.Collator('fr');
const PAGES = ['index.html', 'candidats/index.html', 'themes/index.html'] as const;

interface Entree {
  href: string;
  nom: string;
  mot: string;
}

export default function recherche(ctx: ContexteSite): void {
  const racine = materialiserCorpusM1(path.join(ctx.tmp(), 'corpus-m1-recherche'));
  const construit = (cle: 'm1-production' | 'm1-preview') => {
    const b = ctx.construire(cle, { racine, mode: cle === 'm1-production' ? 'production' : 'preview' });
    assert.equal(b.status, 0, `astro build (${cle}) a échoué :\n${b.output}`);
    return b;
  };
  const arbre = (outDir: string, page: string): Noeud => analyserHtml(ctx.lire(outDir, page));
  const blocs = (a: Noeud): Noeud[] => trouver(a, (n) => n.attrs['data-recherche'] !== undefined);
  const entrees = (bloc: Noeud): Entree[] =>
    trouver(bloc, (n) => n.tag === 'li').map((li) => {
      const [a, span] = [trouver(li, (n) => n.tag === 'a')[0] as Noeud, trouver(li, (n) => n.tag === 'span')[0] as Noeud];
      return { href: a.attrs.href ?? '', nom: norm(texte(a)), mot: norm(texte(span)) };
    });

  for (const cle of ['m1-production', 'm1-preview'] as const) {
    describe(`recherche (${cle})`, () => {
      it('accueil, /candidats/ et /themes/ portent un seul composant, caché dans le HTML, enfant direct de main', () => {
        const { outDir } = construit(cle);
        for (const page of PAGES) {
          const a = arbre(outDir, page);
          const b = blocs(a);
          assert.equal(b.length, 1, `${page} : un seul [data-recherche]`);
          const bloc = b[0] as Noeud;
          assert.equal(bloc.tag, 'div', page);
          assert.ok(aClasse(bloc, 'recherche'), page);
          assert.notEqual(bloc.attrs.hidden, undefined, `${page} : caché dans le HTML (sans JavaScript, aucun champ)`);
          assert.equal(bloc.parent?.tag, 'main', `${page} : enfant direct de main`);
        }
      });

      it('aucune autre page n’a le composant, sa feuille ni son script', () => {
        const { outDir } = construit(cle);
        const source = fs.readFileSync(path.join(ctx.repoRoot, 'src', 'scripts', 'recherche.js'), 'utf8');
        const trois = new Set<string>(PAGES.map((p) => path.join(outDir, ...p.split('/'))));
        const autres = ctx.pagesHtml(outDir).filter((f) => !trois.has(f));
        assert.ok(autres.length >= 8, `${autres.length} autres pages`);
        for (const f of autres) {
          const rel = path.relative(outDir, f);
          const html = fs.readFileSync(f, 'utf8');
          const a = analyserHtml(html);
          assert.equal(blocs(a).length, 0, `${rel} : composant de recherche`);
          assert.equal(trouver(a, (n) => n.tag === 'script' && texte(n) === source).length, 0, `${rel} : script de recherche`);
          assert.equal(trouver(a, (n) => n.tag === 'input' && n.attrs.type === 'search').length, 0, `${rel} : champ de recherche`);
        }
      });

      it('formulaire role="search" nommé par son libellé visible, champ type=search sans name, sans action, sans méthode', () => {
        const { outDir } = construit(cle);
        for (const page of PAGES) {
          const bloc = blocs(arbre(outDir, page))[0] as Noeud;
          const forms = trouver(bloc, (n) => n.tag === 'form');
          assert.equal(forms.length, 1, page);
          const form = forms[0] as Noeud;
          assert.equal(form.attrs.role, 'search', page);
          assert.deepEqual(Object.keys(form.attrs).sort(), ['aria-labelledby', 'class', 'role'], `${page} : le formulaire n'a ni action ni method`);
          const etiquette = trouver(form, (n) => n.tag === 'label')[0] as Noeud;
          assert.equal(form.attrs['aria-labelledby'], etiquette.attrs.id, page);
          assert.equal(norm(texte(etiquette)), LIBELLE_RECHERCHE, page);
          const champs = trouver(form, (n) => n.tag === 'input');
          assert.equal(champs.length, 1, page);
          const champ = champs[0] as Noeud;
          assert.equal(champ.attrs.type, 'search', page);
          assert.equal(champ.attrs.id, etiquette.attrs.for, `${page} : label for`);
          assert.equal(champ.attrs.placeholder, INDICATION_RECHERCHE, page);
          assert.equal(champ.attrs.name, undefined, `${page} : un champ nommé partirait dans l'adresse`);
          assert.equal(champ.attrs.value, undefined, page);
          const etat = trouver(bloc, (n) => n.attrs.role === 'status');
          assert.equal(etat.length, 1, `${page} : une zone d'état`);
          assert.equal(norm(texte(etat[0] as Noeud)), '', `${page} : zone d'état vide à la livraison`);
        }
      });

      it('mêmes entrées sur les trois pages : thèmes d’abord puis candidats, un mot « Thème » ou « Candidat » par ligne', () => {
        const { outDir } = construit(cle);
        const parPage = PAGES.map((p) => entrees(blocs(arbre(outDir, p))[0] as Noeud));
        assert.deepEqual(parPage[1], parPage[0], '/candidats/ comme l’accueil');
        assert.deepEqual(parPage[2], parPage[0], '/themes/ comme l’accueil');
        const liste = parPage[0] as Entree[];
        assert.ok(liste.length >= 5, `${liste.length} entrées`);
        const nThemes = liste.filter((e) => e.href.startsWith('/themes/')).length;
        assert.ok(nThemes >= 2, `${nThemes} thèmes`);
        assert.ok(liste.slice(0, nThemes).every((e) => e.href.startsWith('/themes/') && e.mot === MOTS_RECHERCHE.theme), 'thèmes en tête');
        assert.ok(liste.slice(nThemes).every((e) => e.href.startsWith('/candidats/') && e.mot === MOTS_RECHERCHE.candidat), 'candidats ensuite');
        const noms = liste.slice(0, nThemes).map((e) => e.nom);
        assert.deepEqual(noms, [...noms].sort(collator.compare), 'thèmes par ordre alphabétique du nom');
      });

      it('une entrée par candidat de /candidats/ (mêmes identifiants, même ordre, même nom) et par thème de /themes/', () => {
        const { outDir } = construit(cle);
        const liste = entrees(blocs(arbre(outDir, 'index.html'))[0] as Noeud);
        const lignes = trouver(arbre(outDir, 'candidats/index.html'), (n) => aClasse(n, 'ligne-nom')).map((p) => trouver(p, (n) => n.tag === 'a')[0] as Noeud);
        assert.ok(lignes.length >= 3, `${lignes.length} candidats listés`);
        assert.deepEqual(
          liste.filter((e) => e.href.startsWith('/candidats/')).map((e) => [e.href, e.nom]),
          lignes.map((a) => [a.attrs.href, norm(texte(a))]),
        );
        const tuiles = trouver(arbre(outDir, 'themes/index.html'), (n) => n.tag === 'li' && n.attrs['data-theme'] !== undefined).map((n) => `/themes/${n.attrs['data-theme']}/`);
        assert.ok(tuiles.length >= 2, `${tuiles.length} thèmes listés`);
        assert.deepEqual(
          liste.filter((e) => e.href.startsWith('/themes/')).map((e) => e.href).sort(),
          [...tuiles].sort(),
          'aucune entrée vers un thème absent de /themes/, aucun thème de /themes/ oublié',
        );
      });

      it('chaque lien de la liste mène à une page du dist', () => {
        const { outDir } = construit(cle);
        for (const e of entrees(blocs(arbre(outDir, 'index.html'))[0] as Noeud)) {
          assert.ok(/^\/(themes|candidats)\/[^/"]+\/$/.test(e.href), e.href);
          assert.ok(fs.existsSync(path.join(outDir, ...e.href.split('/').filter(Boolean), 'index.html')), `${e.href} : page absente du dist`);
        }
      });

      it('le script en ligne est identique octet pour octet à src/scripts/recherche.js, dans le bloc, après la liste', () => {
        const { outDir } = construit(cle);
        const source = fs.readFileSync(path.join(ctx.repoRoot, 'src', 'scripts', 'recherche.js'), 'utf8');
        assert.ok(Buffer.byteLength(source) <= 2048, `${Buffer.byteLength(source)} octets`);
        for (const page of PAGES) {
          const a = arbre(outDir, page);
          const scripts = trouver(a, (n) => n.tag === 'script' && texte(n) === source);
          assert.equal(scripts.length, 1, `${page} : un seul script de recherche`);
          const s = scripts[0] as Noeud;
          assert.deepEqual(Object.keys(s.attrs), [], `${page} : script sans attribut`);
          const bloc = blocs(a)[0] as Noeud;
          assert.equal(s.parent, bloc, `${page} : le script est dans le bloc`);
          const fils = elements(bloc);
          assert.equal(fils[fils.length - 1], s, `${page} : dernier enfant du bloc, donc après la liste`);
          assert.equal(trouver(trouver(a, (n) => n.tag === 'head')[0] as Noeud, (n) => n.tag === 'script' && texte(n) === source).length, 0, `${page} : pas dans <head>`);
        }
      });
    });
  }

  describe('recherche : source du composant', () => {
    it('aucun nom de thème ni de candidat écrit à la main dans Recherche.astro', () => {
      const { outDir } = construit('m1-production');
      const source = fs.readFileSync(path.join(ctx.repoRoot, 'src', 'components', 'Recherche.astro'), 'utf8');
      const liste = entrees(blocs(arbre(outDir, 'index.html'))[0] as Noeud);
      assert.ok(liste.length >= 5);
      for (const e of liste) {
        assert.ok(!source.toLowerCase().includes(e.nom.toLowerCase()), `« ${e.nom} » écrit dans Recherche.astro`);
        const id = e.href.split('/').filter(Boolean)[1] as string;
        assert.ok(!source.includes(id), `identifiant « ${id} » écrit dans Recherche.astro`);
      }
      assert.ok(!/href="\//.test(source), 'adresse écrite à la main');
    });

    it('les pages n’énumèrent aucun nom : elles appellent seulement <Recherche />', () => {
      for (const f of ['index.astro', path.join('candidats', 'index.astro'), path.join('themes', 'index.astro')]) {
        const source = fs.readFileSync(path.join(ctx.repoRoot, 'src', 'pages', f), 'utf8');
        assert.equal(source.split('<Recherche />').length - 1, 1, `${f} : un seul <Recherche />`);
      }
    });
  });
}
