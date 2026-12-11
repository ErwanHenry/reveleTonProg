// Recherche d'un thème ou d'un candidat (quick 261211-3qg) : le constructeur de la liste des résultats possibles
// (src/lib/recherche.ts) et le script du navigateur (src/scripts/recherche.js), dont la normalisation est extraite
// par node:vm entre les commentaires /*norm*/ et /*fin*/ puis comparée à la même fonction écrite à part.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { indexRecherche, INDICATION_RECHERCHE, LIBELLE_RECHERCHE, MOTS_RECHERCHE } from '../../src/lib/recherche.ts';
import type { SourceRecherche } from '../../src/lib/recherche.ts';
import { LIMITES } from '../../scripts/lib/check-dist.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const FICHIER = path.join(ROOT, 'src', 'scripts', 'recherche.js');

const theme = (id: string, nom: string) => ({ theme: { id, nom } });
const candidat = (id: string, nomAffiche: string) => ({ id, nomAffiche });

const corpus: SourceRecherche = {
  // Volontairement hors ordre alphabétique : le constructeur trie les thèmes.
  themes: [theme('travail', 'Travail'), theme('europe-et-monde', 'Europe et monde'), theme('ecole', 'École'), theme('logement', 'Logement')],
  // Déjà dans l'ordre de nom_tri (rang) : le constructeur ne le change pas, même si le nom affiché ne trie pas pareil.
  candidats: [candidat('jean-luc-melenchon', 'Jean-Luc Mélenchon'), candidat('luc-chevé', 'Luc Chevé'), candidat('alice-d-artagnan', 'Alice d’Artagnan'), candidat('zoe-aaron', 'Zoé Aaron')],
};

describe('indexRecherche', () => {
  const index = indexRecherche(corpus);

  it('thèmes d’abord, triés par nom (Intl.Collator fr, accents compris), puis candidats dans l’ordre du corpus', () => {
    assert.deepEqual(
      index.map((e) => `${e.type}:${e.id}`),
      ['theme:ecole', 'theme:europe-et-monde', 'theme:logement', 'theme:travail', 'candidat:jean-luc-melenchon', 'candidat:luc-chevé', 'candidat:alice-d-artagnan', 'candidat:zoe-aaron'],
    );
  });

  it('les candidats sont exactement ceux du corpus, dans le même ordre, avec leur nom affiché', () => {
    const c = index.filter((e) => e.type === 'candidat');
    assert.deepEqual(c.map((e) => e.id), corpus.candidats.map((x) => x.id));
    assert.deepEqual(c.map((e) => e.nom), corpus.candidats.map((x) => x.nomAffiche));
  });

  it('URL /themes/<id>/ et /candidats/<id>/, noms avec accents et apostrophes conservés tels quels', () => {
    for (const e of index) assert.equal(e.url, `/${e.type === 'theme' ? 'themes' : 'candidats'}/${e.id}/`);
    assert.ok(index.some((e) => e.nom === 'Alice d’Artagnan'));
    assert.ok(index.some((e) => e.nom === 'École'));
  });

  it('ne change pas la source et ne classe jamais : même résultat à chaque appel', () => {
    const avant = JSON.stringify(corpus);
    assert.deepEqual(indexRecherche(corpus), index);
    assert.equal(JSON.stringify(corpus), avant);
  });

  it('un corpus vide donne un index vide', () => {
    assert.deepEqual(indexRecherche({ themes: [], candidats: [] }), []);
  });

  it('refuse un nom vide, un identifiant en double, vide, ou contenant « / » ou « " »', () => {
    assert.throws(() => indexRecherche({ themes: [theme('a', '  ')], candidats: [] }), /nom vide/);
    assert.throws(() => indexRecherche({ themes: [], candidats: [candidat('a', '')] }), /nom vide/);
    assert.throws(() => indexRecherche({ themes: [theme('a', 'A'), theme('a', 'B')], candidats: [] }), /en double/);
    assert.throws(() => indexRecherche({ themes: [], candidats: [candidat('a', 'A'), candidat('a', 'B')] }), /en double/);
    assert.throws(() => indexRecherche({ themes: [theme('a/b', 'A')], candidats: [] }), /refusé/);
    assert.throws(() => indexRecherche({ themes: [], candidats: [candidat('a"b', 'A')] }), /refusé/);
    assert.throws(() => indexRecherche({ themes: [theme('', 'A')], candidats: [] }), /refusé/);
  });

  it('textes publics', () => {
    assert.equal(LIBELLE_RECHERCHE, 'Rechercher un thème ou un candidat');
    assert.equal(INDICATION_RECHERCHE, 'Un nom ou un thème');
    assert.deepEqual({ ...MOTS_RECHERCHE }, { theme: 'Thème', candidat: 'Candidat' });
  });
});

describe('src/scripts/recherche.js', () => {
  const source = fs.existsSync(FICHIER) ? fs.readFileSync(FICHIER, 'utf8') : '';

  const norm = (() => {
    const m = /\/\*norm\*\/([\s\S]*?)\/\*fin\*\//.exec(source);
    assert.ok(m, 'normalisation introuvable entre /*norm*/ et /*fin*/');
    const bac: { norm?: (s: string) => string } = {};
    vm.runInNewContext(`${m[1]}\nbac.norm = norm;`, { bac });
    return bac.norm as (s: string) => string;
  })();

  it('normalisation : minuscules, sans accents, œ et æ, tout non alphanumérique devient une espace', () => {
    const table: Array<[string, string]> = [
      ['Chevé', 'cheve'],
      ['Jean-Luc', 'jean luc'],
      ['d’Artagnan', 'd artagnan'],
      ["d'Artagnan", 'd artagnan'],
      ['Œuvre', 'oeuvre'],
      ['œuvre', 'oeuvre'],
      ['Æsir', 'aesir'],
      ['ÉCOLE', 'ecole'],
      ['École', 'ecole'],
      ['  Europe   et  monde ', 'europe et monde'],
      ['Mélenchon', 'melenchon'],
      ['Zoé', 'zoe'],
      ['François-Xavier', 'francois xavier'],
      ['', ''],
      ['   ', ''],
      ['--', ''],
      ['Loi 2027', 'loi 2027'],
    ];
    for (const [entree, attendu] of table) assert.equal(norm(entree), attendu, `norm(${JSON.stringify(entree)})`);
  });

  it('normalisation : une forme décomposée (NFD) et une forme composée (NFC) donnent la même clé', () => {
    assert.equal(norm('Chevé'.normalize('NFD')), norm('Chevé'.normalize('NFC')));
  });

  it(`pèse moins de ${LIMITES.script} octets, sans retour chariot ni BOM`, () => {
    const octets = fs.readFileSync(FICHIER);
    assert.ok(octets.length < LIMITES.script, `${octets.length} octets (limite ${LIMITES.script})`);
    assert.ok(!octets.includes(0x0d), 'retour chariot');
  });

  it('aucun stockage, aucun cookie, aucune requête réseau', () => {
    for (const interdit of ['localStorage', 'sessionStorage', 'document.cookie', 'fetch', 'XMLHttpRequest', 'sendBeacon', 'indexedDB', 'WebSocket', 'history.', 'location.search', 'location.hash']) {
      assert.ok(!source.includes(interdit), `« ${interdit} » dans recherche.js`);
    }
  });

  it('quitte sans rien faire sans [data-recherche]', () => {
    let touche = 0;
    const document = { querySelector: () => null, addEventListener: () => (touche += 1) };
    vm.runInNewContext(source, { document });
    assert.equal(touche, 0);
  });

  /** Faux DOM minimal : la liste des liens, un champ, une zone d'état ; renvoie de quoi saisir et lire l'état. */
  function monter(noms: string[]) {
    type Ev = (e: Record<string, unknown>) => void;
    const lis = noms.map((nom) => {
      const a = { textContent: nom, href: `https://exemple.test/${nom}/`, focus() { actif.courant = a; } };
      return { hidden: true, a, querySelector: () => a };
    });
    const actif: { courant: unknown } = { courant: null };
    const champ = { value: '', focus() { actif.courant = champ; }, ecouteurs: new Map<string, Ev>(), addEventListener(t: string, f: Ev) { champ.ecouteurs.set(t, f); } };
    const liste = {
      hidden: true,
      children: lis,
      querySelectorAll: () => lis.filter((l) => !l.hidden).map((l) => l.a),
    };
    const etat = { textContent: '' };
    const form = { ecouteurs: new Map<string, Ev>(), addEventListener(t: string, f: Ev) { form.ecouteurs.set(t, f); } };
    const racine = {
      hidden: true,
      ecouteurs: new Map<string, Ev>(),
      addEventListener(t: string, f: Ev) { racine.ecouteurs.set(t, f); },
      querySelector: (sel: string) => (sel === 'input' ? champ : sel === 'ul' ? liste : sel === 'form' ? form : sel === '[role=status]' ? etat : null),
    };
    let allerA = '';
    const document = {
      querySelector: (sel: string) => (sel === '[data-recherche]' ? racine : null),
      get activeElement() { return actif.courant; },
    };
    vm.runInNewContext(source, { document, location: { assign: (u: string) => { allerA = u; } } });
    const saisir = (v: string) => { champ.value = v; (champ.ecouteurs.get('input') as Ev)({}); };
    const touche = (key: string) => {
      let empeche = false;
      (racine.ecouteurs.get('keydown') as Ev)({ key, preventDefault: () => { empeche = true; } });
      return empeche;
    };
    const envoyer = () => (form.ecouteurs.get('submit') as Ev)({ preventDefault() {} });
    const visibles = () => lis.filter((l) => !l.hidden).map((l) => l.a.textContent);
    return { racine, liste, etat, champ, lis, actif, saisir, touche, envoyer, visibles, allerA: () => allerA };
  }

  it('filtre : début de mot, accents et casse ignorés, mots dans le désordre, ordre du HTML jamais changé', () => {
    const d = monter(['Logement', 'Jean-Luc Mélenchon', 'Luc Chevé', 'Alice d’Artagnan', 'Europe et monde']);
    assert.equal(d.racine.hidden, false, 'le composant est montré en dernier');
    d.saisir('cheve');
    assert.deepEqual(d.visibles(), ['Luc Chevé']);
    assert.equal(d.etat.textContent, '1 résultat');
    assert.equal(d.liste.hidden, false);
    d.saisir('LUC jean');
    assert.deepEqual(d.visibles(), ['Jean-Luc Mélenchon']);
    d.saisir('luc');
    assert.deepEqual(d.visibles(), ['Jean-Luc Mélenchon', 'Luc Chevé']);
    assert.equal(d.etat.textContent, '2 résultats');
    d.saisir("d'art");
    assert.deepEqual(d.visibles(), ['Alice d’Artagnan']);
    d.saisir('onde');
    assert.deepEqual(d.visibles(), [], 'début de mot seulement : « onde » n’est pas le début de « monde »');
    assert.equal(d.etat.textContent, 'Aucun résultat');
    assert.equal(d.liste.hidden, true);
    d.saisir('  ');
    assert.equal(d.etat.textContent, '');
    assert.equal(d.liste.hidden, true);
    assert.deepEqual(d.lis.map((l) => l.a.textContent), ['Logement', 'Jean-Luc Mélenchon', 'Luc Chevé', 'Alice d’Artagnan', 'Europe et monde']);
  });

  it('clavier : Entrée va au premier résultat, flèches champ et liens, Échap vide', () => {
    const d = monter(['Alice Martin', 'Alain Dupont', 'Bob Durand']);
    d.saisir('al');
    d.envoyer();
    assert.equal(d.allerA(), 'https://exemple.test/Alice Martin/');
    d.saisir('zzz');
    const avant = d.allerA();
    d.envoyer();
    assert.equal(d.allerA(), avant, 'sans résultat, Entrée ne va nulle part');
    d.saisir('al');
    d.champ.focus();
    assert.equal(d.touche('ArrowDown'), true);
    assert.equal((d.actif.courant as { textContent: string }).textContent, 'Alice Martin');
    d.touche('ArrowDown');
    assert.equal((d.actif.courant as { textContent: string }).textContent, 'Alain Dupont');
    d.touche('ArrowDown');
    assert.equal((d.actif.courant as { textContent: string }).textContent, 'Alain Dupont', 'bloqué sur le dernier');
    d.touche('ArrowUp');
    d.touche('ArrowUp');
    assert.equal(d.actif.courant, d.champ, 'retour au champ');
    assert.equal(d.touche('a'), false, 'les autres touches ne sont pas retenues');
    d.touche('Escape');
    assert.equal(d.champ.value, '');
    assert.equal(d.etat.textContent, '');
    assert.deepEqual(d.visibles(), []);
    assert.equal(d.actif.courant, d.champ);
  });

  it('ES5 : aucune flèche, const, let ni gabarit', () => {
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/=>|\bconst\b|\blet\b|`/.test(code), 'syntaxe postérieure à ES5');
  });
});
