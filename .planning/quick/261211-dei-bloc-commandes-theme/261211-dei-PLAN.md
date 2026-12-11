---
quick_id: 261211-dei
slug: bloc-commandes-theme
date: 2026-12-11
branch: design/bloc-theme-lisible
base: feature/recherche-site (PR #43), dfc5d3b
autonomous: true
requirements: []
---

# Bloc de commandes de la page thème plus lisible

Demande d'Erwan du 2026-12-12 sur `/themes/sante/` : « Je trouve cette partie là du design très confusante, il faut retravailler ça. » Diagnostic confirmé sur la vraie page, trois maquettes (`.planning/sketches/bloc-theme/`), test A/B à l'aveugle (`TEST-AB.md` du même dossier : c gagne, 14 points contre 10, 10 et 6 pour la page actuelle). Ce plan met en œuvre **c, corrigée par les retours des lecteurs**.

## Ce qui est gardé de la maquette c (`.planning/sketches/bloc-theme/c.html`, `generer.py`)

- Page thème : une barre encadrée unique : « Niveau de lecture » à gauche, « Ordre des candidats » à droite à partir de 64em, empilés sur téléphone. Technique de la maquette : `.lecteur[data-contexte="theme"]` en grille et `.lecteur-contenu` en `display: contents` ; les pages candidat et l'accueil ne sont pas touchées.
- Sous les pastilles de niveau, seule la description du niveau coché s'affiche (`:has()`, sans JS), reliée au radio par `aria-describedby` ; sans `:has()` les quatre descriptions restent affichées. Les descriptions sont **les quatre de l'accueil, mot pour mot**, désormais définies une seule fois (nouvelle constante partagée, par exemple `DESCRIPTIONS_NIVEAUX` à côté de `LIBELLES_NIVEAUX` dans `src/lib/corpus/vue.ts`) et lues par l'accueil comme par la page thème : le texte de l'accueil ne change pas d'un octet.
- La phrase d'ordre est **sous** les pastilles d'ordre, dans le même bloc : le DOM de `OrdreCandidats.astro` passe à « bloc de choix caché d'abord, puis les deux phrases d'aide » (aucune propriété CSS `order` : le DOM est l'ordre de lecture). `ordre.js` n'est pas touché.
- « Ce qui me concerne » (`ConcerneAine`) ne doit pas se retrouver visuellement sous la barre alors qu'il est avant l'ordre dans le DOM (le clavier suivrait un autre ordre qu'à l'écran) : `LecteurNiveaux.astro` reçoit une fente nommée `commandes` rendue avant `ConcerneAine` ; la page thème y met `OrdreCandidats`. Les autres pages (accueil, candidat, `/candidats/`) restent inchangées dans leur ordre DOM.

## Corrections issues du test (ce que les lecteurs ont dit)

1. **« Ce choix s'applique à toutes les mesures de la page. » reste visible** (c l'avait masquée : deux lecteurs l'ont regrettée), sous la description du niveau coché, en texte secondaire.
2. **« Aller à un candidat (N) » monte au repère de la page** : dans la rangée qui suit la phrase d'introduction, à côté de la phrase de couverture (la phrase à gauche, le bouton à droite sur ordinateur ; empilés sur téléphone, le bouton sous la phrase). Le `<details>` reste un enfant de `main` AVANT `.lecteur` dans le DOM (c'est sa place actuelle), mais devient un **bouton à bord net avec chevron** (rayon `--rayon-bloc`, pas de forme de pastille : les pastilles restent aux choix), 44 px de haut au moins ; sa liste s'ouvre en panneau sous le bouton, par-dessus la page, sans décaler la barre. Libellé inchangé.
3. **La phrase de couverture** (`phraseCouverture`, texte inchangé) sort de l'encadré gris : texte courant lisible (`--t-corps`, encre), filet gauche de 4 px `--nuit` pour la repérer ; elle n'est plus entre les commandes.
4. **« Gros caractères » mis à part visuellement** des trois niveaux de contenu : un séparateur (filet vertical ou espace marqué) avant la quatrième pastille quand la rangée tient sur une ligne ; sur téléphone la grille de deux colonnes reste. Libellé et mécanisme inchangés (4 radios, un seul fieldset).
5. **Barre équilibrée** : la colonne de gauche (légende, pastilles, description, aide) et celle de droite (légende, deux pastilles, phrase) ne laissent pas un grand vide ; si les deux pastilles d'ordre tiennent côte à côte dans la colonne droite à 1280 px, elles le sont.
6. Pas de nouveau texte public. Les deux reformulations que les lecteurs demandent sont des **propositions à soumettre à Erwan, non appliquées** : (a) la description de « Gros caractères » (phrase de l'accueil, lue par les quatre lecteurs comme une orientation : « les thèmes qui touchent souvent les retraités en premier ») ; (b) « L'ordre aléatoire change à chaque chargement de la page. » (ambigu : mélange-t-on en cliquant ?). Les écrire dans la section « Textes publics » du SUMMARY et de la PR.

## Contraintes dures

Zéro JS ajouté (le script `niveau.js` n'est pas touché), sans JS tout fonctionne (radios natifs, `:has()` avec repli), clavier et axe AA, cibles d'au moins 44 px (48 px en Gros caractères), contrastes AA, aucun rouge sur un état lié à un candidat (aucun rouge nouveau), même carte pour tous, ordre alphabétique par défaut inchangé, aucun classement, pas de dépendance, pas de police ni de ressource externe, `tests/ui/styles.test.ts` respecté (échelle d'espacement, tailles en jetons, pas de `!important`, pas de transition, survol sous `@media (hover: hover)`, `box-shadow` réservé au focus, rayons en jetons), CSS ajouté au plus 2 Ko bruts. Le mécanisme du sélecteur de niveau doit continuer de marcher sur les pages candidat et l'accueil (tests existants verts).

## Tâches

### Tâche 1 : balisage, composants, style

Fichiers : `src/pages/themes/[id].astro`, `src/components/LecteurNiveaux.astro` (prop facultative `descriptions` activée seulement par la page thème, fente nommée `commandes`), `src/components/OrdreCandidats.astro`, `src/lib/corpus/vue.ts` (constante des descriptions) et son export dans `src/lib/corpus/index.ts`, `src/pages/index.astro` (utilise la constante, rendu identique), `src/styles/niveaux.css`, `src/styles/ordre.css`, `src/styles/pages.css` (ou une nouvelle feuille `theme-commandes.css` importée par la page thème). S'inspirer de `.planning/sketches/bloc-theme/generer.py` (`C_CSS`, `CSS_ACCES`, `lecteur()`), pas de copie aveugle : respecter les règles de style verrouillées.

### Tâche 2 : tests

Mettre à jour (jamais assouplir) les tests dist et unitaires qui décrivent l'ancienne structure : `tests/dist/cas/acces-candidats.cas.ts` (le `details` est toujours fermé, avant `.lecteur`, un lien par carte vers `#c-<id>`, ordre alphabétique ; sa place relative à la couverture change), `tests/dist/cas/ordre.cas.ts` (bloc caché avant les phrases d'aide ; sur `/candidats/` aussi), `tests/dist/cas/theme.cas.ts`, `accueil.cas.ts` (descriptions de l'accueil identiques), `tests/ui/styles.test.ts` et les cas qui comptent les enfants de `.lecteur-contenu`. Ajouter : un cas dist « les quatre descriptions de la page thème sont égales mot pour mot à celles de l'accueil et viennent d'une seule constante » (échoue si l'une est écrite à la main), « chaque radio de niveau de la page thème a un `aria-describedby` qui désigne sa description », « ConcerneAine, ordre et cartes dans cet ordre DOM sur la page thème », « la page candidat garde le même ordre DOM qu'avant » ; et des e2e ciblés (`e2e/theme-commandes.spec.ts`) : avec JS à 1280 et 375 px : seule la description du niveau coché est visible, la phrase « Ce choix s'applique… » est visible, la barre tient sur une rangée à 1280 px (niveau et ordre côte à côte) et en pile à 375 px, la première carte commence dans le premier écran à 1280 x 800, le bouton « Aller à un candidat » et son panneau s'ouvrent au clavier et ne dépassent pas l'écran à 375 px, cibles ≥ 44 px (48 px en Gros caractères), aucun défilement horizontal à 320 px et à 160 % de texte, ordre de tabulation = ordre visuel (y compris « Gros caractères » avec « Ce qui me concerne »), sans JS le bloc d'ordre reste caché et la phrase « L'ordre aléatoire demande JavaScript. » s'affiche.

### Tâche 3 : mesures, captures, documentation

Mesures avant/après (build de production, vrai corpus) : hauteur du haut de page jusqu'à la première carte à 1280 et 375 px, poids brut et gzip de `/themes/sante/` et d'une page candidat, CSS ajouté, « Slow 4G simulé » de `/themes/sante/` (e2e/4g.spec.ts). Captures réelles avant/après de `/themes/sante/` (bureau 1280, mobile 375, avec « Pour les enfants » et « Gros caractères » cochés en plus, liste « Aller à un candidat » ouverte), JPEG réduits (moins de 1 Mo en tout) sous `.planning/quick/261211-dei-bloc-commandes-theme/captures/`. Court ADR dans `docs/ARCHITECTURE.md` (numéro suivant, motifs de `tests/repo/docs.test.ts`) : pourquoi une barre, pourquoi les descriptions une seule fois, pourquoi aucun ordre CSS. Ligne STATE.md.

## Vérification

Tests ciblés en local (Mac lent : pas de `npm test` ni de `npm run e2e` complets, la CI GitHub les fait), `npm run check` à 0 erreur, aucun fichier sous `src/content` ni `config/publication.yml`, aucun test d'accessibilité, de poids, de CSP ou de sans-JS assoupli, pas de tiret long ni moyen.
