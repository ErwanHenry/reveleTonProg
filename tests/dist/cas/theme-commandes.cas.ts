// Bloc de commandes de la page thème (quick 261211-dei) : une barre (niveau de lecture, ordre des candidats), la
// description du niveau coché, l'accès direct aux candidats dans la rangée de repères. Ce que ces cas verrouillent :
//  - les quatre descriptions de la page thème sont égales, mot pour mot, à celles de l'accueil et viennent d'UNE
//    constante (DESCRIPTIONS_NIVEAUX) : une description écrite à la main dans une page fait échouer le cas ;
//  - chaque radio de niveau de la page thème est relié à sa description par aria-describedby ;
//  - l'ordre du DOM de la page thème est l'ordre de lecture de la barre : commandes, « Ce qui me concerne », cartes ;
//  - les pages candidat et l'accueil gardent leur ordre DOM d'avant (aucune des nouveautés n'y apparaît).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { analyserHtml, aClasse, texte, trouver } from '../../../scripts/lib/html.ts';
import type { Noeud } from '../../../scripts/lib/html.ts';
import { materialiserCorpusM1 } from '../../helpers/corpus-m1.ts';
import { DESCRIPTIONS_NIVEAUX, LIBELLES_NIVEAUX, NIVEAUX } from '../../../src/lib/corpus/vue.ts';
import type { ContexteSite } from '../contexte.ts';

const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();
const elements = (n: Noeud): Noeud[] => n.enfants.filter((e): e is Noeud => typeof e !== 'string');

export default function themeCommandes(ctx: ContexteSite): void {
  const racine = materialiserCorpusM1(path.join(ctx.tmp(), 'theme-commandes'));
  const production = () => {
    const b = ctx.construire('theme-commandes-production', { racine, mode: 'production' });
    assert.equal(b.status, 0, `astro build (production) a échoué :\n${b.output}`);
    return b;
  };
  const html = (chemin: string): string => ctx.lire(production().outDir, chemin);
  const page = (chemin: string): Noeud => analyserHtml(html(chemin));
  const radios = (arbre: Noeud): Noeud[] => trouver(arbre, (n) => n.tag === 'input' && n.attrs.name === 'niveau');
  const source = (rel: string): string => fs.readFileSync(path.join(ctx.repoRoot, rel), 'utf8');

  describe('page thème : descriptions des niveaux', () => {
    it('quatre descriptions, égales mot pour mot à celles de l’accueil et à DESCRIPTIONS_NIVEAUX', () => {
      const theme = page('themes/logement/index.html');
      const accueil = page('index.html');
      const hall = trouver(accueil, (n) => n.tag === 'dl' && aClasse(n, 'niveaux-hall'))[0] as Noeud;
      const dtDd = elements(hall).map((d) => [norm(texte(trouver(d, (n) => n.tag === 'dt')[0] as Noeud)), norm(texte(trouver(d, (n) => n.tag === 'dd')[0] as Noeud))]);
      assert.equal(dtDd.length, 4);
      const descs = trouver(theme, (n) => n.tag === 'p' && aClasse(n, 'niveau-desc'));
      assert.equal(descs.length, 4, 'une description par niveau sur la page thème');
      NIVEAUX.forEach((niveau, i) => {
        const d = descs[i] as Noeud;
        assert.equal(d.attrs.id, `niv-${niveau}-desc`);
        assert.equal(norm(texte(d)), DESCRIPTIONS_NIVEAUX[niveau], `${niveau} : texte de la constante`);
        assert.deepEqual(dtDd[i], [LIBELLES_NIVEAUX[niveau], DESCRIPTIONS_NIVEAUX[niveau]], `${niveau} : texte de l'accueil`);
      });
    });

    it('une seule définition : le texte vit dans vue.ts, jamais écrit à la main dans une page ou un composant', () => {
      const dans = ['src/lib/corpus/vue.ts'];
      const ailleurs = ['src/pages/index.astro', 'src/pages/themes/[id].astro', 'src/components/LecteurNiveaux.astro', 'src/components/OrdreCandidats.astro', 'src/components/ConcerneAine.astro'];
      for (const niveau of NIVEAUX) {
        const texteNiveau = DESCRIPTIONS_NIVEAUX[niveau];
        for (const f of dans) assert.equal(source(f).split(texteNiveau).length - 1, 1, `${f} : « ${texteNiveau} » défini une fois`);
        for (const f of ailleurs) assert.ok(!source(f).includes(texteNiveau), `${f} : « ${texteNiveau} » ne doit pas être écrit à la main`);
      }
    });

    it('chaque radio de niveau a un aria-describedby qui désigne sa description', () => {
      for (const chemin of ['themes/logement/index.html', 'themes/climat/index.html']) {
        const arbre = page(chemin);
        const rs = radios(arbre);
        assert.equal(rs.length, 4, chemin);
        for (const r of rs) {
          const id = r.attrs['aria-describedby'];
          assert.equal(id, `niv-${r.attrs.value}-desc`, `${chemin} : ${r.attrs.id}`);
          const cible = trouver(arbre, (n) => n.attrs.id === id);
          assert.equal(cible.length, 1, `${chemin} : ${id} existe une fois`);
          assert.equal(norm(texte(cible[0] as Noeud)), DESCRIPTIONS_NIVEAUX[r.attrs.value as (typeof NIVEAUX)[number]]);
        }
      }
    });

    it('la phrase « Ce choix s’applique… » reste affichée et décrit le fieldset', () => {
      const arbre = page('themes/logement/index.html');
      const f = trouver(arbre, (n) => n.tag === 'fieldset' && aClasse(n, 'niveaux'))[0] as Noeud;
      const aide = trouver(f, (n) => n.attrs.id === 'niveaux-aide')[0] as Noeud;
      assert.equal(norm(texte(aide)), "Ce choix s'applique à toutes les mesures de la page.");
      assert.equal(f.attrs['aria-describedby'], 'niveaux-aide');
      assert.equal(aide.attrs.hidden, undefined);
    });
  });

  describe('page thème : ordre du DOM = ordre de lecture', () => {
    it('.lecteur : le fieldset, son script, puis le contenu ; .lecteur-contenu : ordre, « Ce qui me concerne », « Les candidats », cartes', () => {
      const arbre = page('themes/logement/index.html');
      const lecteur = trouver(arbre, (n) => aClasse(n, 'lecteur'))[0] as Noeud;
      assert.deepEqual(
        elements(lecteur).map((n) => n.tag),
        ['fieldset', 'script', 'div'],
      );
      const fils = elements(trouver(arbre, (n) => aClasse(n, 'lecteur-contenu'))[0] as Noeud);
      const iOrdre = fils.findIndex((n) => aClasse(n, 'ordre-bloc'));
      const iConcerne = fils.findIndex((n) => aClasse(n, 'concerne-aine'));
      const iTitre = fils.findIndex((n) => n.tag === 'h2' && norm(texte(n)) === 'Les candidats');
      const iCartes = fils.findIndex((n) => n.tag === 'ul' && aClasse(n, 'cellules'));
      assert.ok(iOrdre === 0 && iOrdre < iConcerne && iConcerne < iTitre && iTitre < iCartes, `ordre DOM : ${[iOrdre, iConcerne, iTitre, iCartes]}`);
    });

    it('la rangée de repères (couverture, accès aux candidats) précède le lecteur ; elle ne contient ni niveau ni ordre', () => {
      const arbre = page('themes/logement/index.html');
      const main = trouver(arbre, (n) => n.tag === 'main')[0] as Noeud;
      const fils = elements(main);
      const iRepères = fils.findIndex((n) => aClasse(n, 'reperes'));
      const iLecteur = fils.findIndex((n) => aClasse(n, 'lecteur'));
      assert.ok(iRepères > 0 && iRepères + 1 === iLecteur, 'la rangée précède immédiatement le lecteur');
      const reperes = fils[iRepères] as Noeud;
      assert.deepEqual(
        elements(reperes).map((n) => `${n.tag}${aClasse(n, 'couverture') ? '.couverture' : aClasse(n, 'acces-candidats') ? '.acces-candidats' : ''}`),
        ['p.couverture', 'details.acces-candidats'],
      );
      assert.equal(trouver(reperes, (n) => n.tag === 'input').length, 0);
    });
  });

  describe('autres pages : ordre DOM et balisage inchangés', () => {
    it('page candidat : « Ce qui me concerne » premier dans .lecteur-contenu, ni commandes, ni descriptions, ni rangée de repères', () => {
      const chemin = 'candidats/marie-fictive/index.html';
      const arbre = page(chemin);
      const contenu = trouver(arbre, (n) => aClasse(n, 'lecteur-contenu'))[0] as Noeud;
      assert.ok(aClasse(elements(contenu)[0] as Noeud, 'concerne-aine'), 'ConcerneAine en premier, comme avant');
      for (const classe of ['ordre-bloc', 'niveau-desc', 'reperes']) {
        assert.equal(trouver(arbre, (n) => aClasse(n, classe)).length, 0, `${chemin} : .${classe}`);
      }
      for (const r of radios(arbre)) assert.equal(r.attrs['aria-describedby'], undefined, `${chemin} : ${r.attrs.id} sans description`);
    });

    it('accueil : mêmes quatre descriptions dans la liste, aucun bloc de commandes ni description sous les pastilles', () => {
      const arbre = page('index.html');
      assert.equal(trouver(arbre, (n) => aClasse(n, 'niveau-desc') || aClasse(n, 'ordre-bloc')).length, 0);
      for (const r of radios(arbre)) assert.equal(r.attrs['aria-describedby'], undefined);
      const hall = trouver(arbre, (n) => n.tag === 'dl' && aClasse(n, 'niveaux-hall'))[0] as Noeud;
      assert.deepEqual(
        elements(hall).map((d) => norm(texte(trouver(d, (n) => n.tag === 'dd')[0] as Noeud))),
        NIVEAUX.map((n) => DESCRIPTIONS_NIVEAUX[n]),
      );
    });

    it('seule la page thème embarque la feuille de la barre (pages candidat et accueil : aucune règle .ordre-bloc)', () => {
      for (const chemin of ['index.html', 'candidats/marie-fictive/index.html', 'candidats/index.html']) {
        assert.ok(!html(chemin).includes('.ordre-bloc'), `${chemin} : CSS de la barre de commandes absent`);
      }
      assert.ok(html('themes/logement/index.html').includes('.ordre-bloc'), 'la page thème embarque la feuille de la barre');
    });
  });
}
