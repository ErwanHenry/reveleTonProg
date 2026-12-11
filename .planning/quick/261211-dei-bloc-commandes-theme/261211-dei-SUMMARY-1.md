# 261211-dei, exécution 1 (tâches 1 et 2) : barre de commandes de la page thème

Branche `design/bloc-theme-lisible` (base : PR #43). Tâche 3 (mesures avant/après, captures versionnées, ADR, ligne STATE) non faite : à un autre exécuteur.

## Commits

| Commit | Contenu |
|---|---|
| `863e4aa` feat(theme) | balisage, composants, `theme-commandes.css` |
| `9b598f9` fix(theme) | colonnes de la barre en fractions (débordement de 4 px à 160 % de texte, trouvé par `texte.spec`) |
| `9874d46` test(theme) | cas dist, e2e, adaptation des tests dont le DOM change volontairement |
| `8311373` fix(theme) | rapport 61/39 : les deux pastilles d'ordre restent côte à côte à 1280 px |

## Fichiers

Créés : `src/styles/theme-commandes.css` (4,9 Ko source commenté), `tests/dist/cas/theme-commandes.cas.ts` (9 cas), `e2e/theme-commandes.spec.ts` (12 tests).
Modifiés : `src/lib/corpus/vue.ts` (`DESCRIPTIONS_NIVEAUX`, exportée par `index.ts` via `export *`), `src/pages/index.astro` (lit la constante, rendu identique), `src/components/LecteurNiveaux.astro` (prop `descriptions`, fente `commandes`), `src/components/OrdreCandidats.astro` (bloc caché d'abord, puis les deux phrases), `src/pages/themes/[id].astro`, `src/styles/ordre.css` (`.ordre` : marge basse 1,5 rem vers 0,5 rem, la phrase est maintenant sous les pastilles, y compris sur `/candidats/`), tests `acces-candidats.cas`, `niveaux.cas`, `ordre.cas`, `e2e/acces-candidats.spec.ts`.

## Ce qui est fait (décisions du plan)

- Barre unique : niveau à gauche, ordre à droite dès 64 em (colonnes 61/39), empilés dessous ; plein bord (filets haut et bas) sous 37,5 em, cadre arrondi au-dessus. `.lecteur-contenu` en `display: contents` sur la page thème seulement ; aucune propriété `order`.
- Descriptions : constante unique `DESCRIPTIONS_NIVEAUX` ; seule celle du niveau coché est visible (`@supports selector(:has(*))`, sinon les quatre) ; `aria-describedby` de chaque radio. « Ce choix s'applique à toutes les mesures de la page. » reste visible (correction 1).
- Rangée de repères `div.reperes` (enfant de `main`, avant `.lecteur`) : phrase de couverture (filet gauche 4 px `--nuit`, texte courant, sortie de l'encadré gris) puis `details.acces-candidats` à droite (sous la phrase sur téléphone). Le bouton a un bord net, un chevron, 44 px au moins ; la liste s'ouvre en panneau absolu sous la rangée (max 60 vh, défilable), sans décaler la barre.
- « Gros caractères » séparé des trois autres par un filet vertical, dès 48 em et hors Gros caractères coché (quand il est coché, les pastilles passent à la ligne et le filet resterait orphelin). Sur téléphone la grille de 2 colonnes reste.
- Fente `commandes` : sur la page thème le DOM est `ordre` puis `Ce qui me concerne` puis `Les candidats` puis les cartes ; accueil et pages candidat gardent leur ordre (ConcerneAine premier).

## Écarts

1. **CSS ajouté : 2681 octets bruts (443 octets gzip) contre 2 Ko demandés.** Mesure : texte des `<style>` de `/themes/sante/` après moins avant (builds production, vrai corpus). La maquette c valait 2,0 Ko sans les corrections du test A/B (description toujours visible, séparateur, style de la couverture, panneau défilable, repli sans `:has()`). J'ai retiré : survol du bouton, masque du marqueur webkit, arrière-plan du résumé, fond/couleur redondants, préfixes `.lecteur` ; reste 0,6 Ko de trop. Décision à prendre : accepter le dépassement ou retirer une correction (le séparateur coûte 159 octets, la rotation du chevron 61).
2. **Le `details` n'est plus un enfant direct de `main`** : il est dans `div.reperes` (enfant de `main`, juste avant `.lecteur`) car la phrase de couverture et le bouton doivent partager une rangée sans toucher à `main`. Le test `acces-candidats.cas` est adapté (même contrôle : fermé, avant `.lecteur`, après l'introduction, un lien par carte, ordre alphabétique).
3. Bloc d'ordre enveloppé dans `div.ordre-bloc` (passé par la fente) sur la page thème seulement : donne une cellule de grille à l'ordre sans envelopper `OrdreCandidats` (qui reste « trois frères directs » sur `/candidats/`).
4. `e2e/acces-candidats.spec.ts` : le panneau ouvert recouvre la barre (c'est voulu), le test le referme avant de cocher Gros caractères puis le rouvre ; les mesures de cibles sont inchangées.
5. `.ordre { margin-bottom }` change aussi sur `/candidats/` (phrase sous les pastilles, DOM identique à la page thème). CSS de `/candidats/` : 1 octet de moins ; accueil et page candidat : CSS strictement identique (tailles comparées), HTML identique à des espaces près (fente vide).

## Tests

Rouge gardé : avant adaptation, `tests/dist/site.test.ts` complet (272 tests) = 4 échecs, tous des structures changées volontairement (`/tmp/charte/site-rouge.log`) : `acces-candidats` (le `details` entre l'intro et le lecteur), `niveaux` (« Ce qui me concerne » premier ×2), `ordre` (couverture dans `.lecteur-contenu`).

Vert final : `node --test tests/dist/site.test.ts` 281/281 ; `tests/ui/styles.test.ts` + `tests/corpus/vue.test.ts` + `tests/browser-js/ordre.test.ts` 142/142 ; `npm run check` 0 erreur, 0 avertissement.
e2e (deux commandes séparées, jeu `m1` puis `reel`) : `theme-commandes` 12/12 sur les deux jeux ; jeu `reel` : acces-candidats, clavier, charte, accueil, axe, sans-js, parcours, retour, recherche, theme-commandes (597 passés, 1 échec corrigé par l'adaptation 4, rejoué vert), puis texte, contraste, finitions, finitions-sans-js, csp, csp-sans-js, mouvement (768 passés), puis texte + axe + acces-candidats + theme-commandes en final (767 passés) ; jeu `m1` : les mêmes séries (173 passés, puis 176 passés dont 2 échecs `texte` 160 % corrigés par le commit 9b598f9, puis texte + theme-commandes 81 passés).
`cibles-accueil` est un module d'aide de `accueil.spec`, couvert par lui.

## Falsifications (restaurées, `git diff` vide ensuite)

1. Description « Une phrase par mesure. » écrite à la main dans `LecteurNiveaux.astro` pour le niveau resume : rouge sur « une seule définition : le texte vit dans vue.ts, jamais écrit à la main… » (`LecteurNiveaux.astro : « Une phrase par mesure. » ne doit pas être écrit à la main`).
2. `ConcerneAine` replacé avant la fente `commandes` : 3 rouges (`ordre DOM : 1,0,2,3`, « les commandes précèdent Ce qui me concerne », test climat) ; la page candidat reste verte.

## Ce que j'ai regardé sur les captures

`/tmp/charte/bloc/apres-bureau.jpg`, `apres-mobile.jpg`, plus Pour les enfants, Gros caractères et liste ouverte (`etat-*.jpg`, script `/tmp/charte/outils/cap-etats.mjs`). Corrigé après un premier rendu : colonne de gauche vide sous la description (pastilles d'ordre côte à côte, colonnes 61/39) ; sur téléphone le cadre complet faisait passer « Pour les enfants » et « Gros caractères » sur deux lignes (retour au plein bord, comme la maquette) ; filet orphelin de « Gros caractères » quand il est coché (séparateur retiré dans cet état). Pas de chevauchement du panneau avec l'en-tête ; il recouvre la barre et les premières cartes, par construction. Hauteur jusqu'à la première carte à 1280 px : bas de la barre à 573 px, carte à 650 px (maquette c : 688). Page candidat et accueil : CSS identique à la build d'avant, HTML identique.

## Textes publics

Aucun texte nouveau (les quatre descriptions sont celles de l'accueil). Deux reformulations à soumettre à Erwan, non appliquées :
(a) description de « Gros caractères », lue par les quatre lecteurs simulés comme une orientation (« les thèmes qui touchent souvent les retraités en premier ») : par exemple « Un texte plus grand, et les thèmes pensions, santé, dépendance, succession et logement mis en avant. »
(b) « L'ordre aléatoire change à chaque chargement de la page. » est ambigu (mélange-t-on en cliquant ?) : par exemple « En ordre aléatoire, l'ordre change chaque fois que vous ouvrez ou rechargez la page. »

## Reste pour la tâche 3

Mesures avant/après (hauteur jusqu'à la première carte, poids brut et gzip de `/themes/sante/` et d'une page candidat, 4G simulée), captures JPEG versionnées sous `captures/`, ADR dans `docs/ARCHITECTURE.md` (motifs de `tests/repo/docs.test.ts`), ligne STATE.md.
Non fait par moi : build de référence « avant » dans `/tmp/charte/bloc-avant` (déjà présente) ; builds de contrôle `/tmp/charte/bloc-apres`.

## Self-Check

- Commits `863e4aa`, `9b598f9`, `9874d46`, `8311373` présents dans `git log`.
- Fichiers créés présents : `src/styles/theme-commandes.css`, `tests/dist/cas/theme-commandes.cas.ts`, `e2e/theme-commandes.spec.ts`.
- Aucun fichier sous `src/content`, `data`, `schemas`, `config`, ni `package.json` modifié ; aucun JS ajouté ; aucun tiret long ni moyen dans les ajouts.
