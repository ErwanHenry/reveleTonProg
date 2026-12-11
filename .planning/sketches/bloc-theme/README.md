# Bloc de commandes de la page thème : trois maquettes

Retour d'Erwan sur /themes/sante/ : « Je trouve cette partie là du design très confusante, il faut retravailler ça. »
La zone en cause va du haut de page jusqu'à la première carte de candidat.

`a.html`, `b.html`, `c.html` : pages autonomes, sans JavaScript, construites par `generer.py` à partir de la build réelle
(`/tmp/charte/bloc-avant/themes/sante/index.html`) : CSS du site inliné, vrai balisage, 3 premières cartes réelles.
On voit l'état « avec JavaScript » (choix de l'ordre visible, phrases « sans JavaScript » masquées). La CSP de la build
est retirée des maquettes : elle bloquait la feuille ajoutée. Captures : `/tmp/charte/bloc/var/`.

Mécanisme inchangé dans les trois : 4 radios `#niv-*` dans `fieldset.niveaux`, enfant direct de `.lecteur`, enfant direct
de `main` ; toutes les règles `:has()` de `niveaux.css` marchent (vérifié en cochant Pour les enfants et Gros caractères).

## a, « Regrouper » (CSS ajouté : 1,3 Ko)

- La couverture passe juste après la phrase d'introduction (l'information avant les réglages).
- « Aller à un candidat (39) » devient un bouton à bord net (rayon de bloc, chevron), plus un faux titre. Les pastilles
  rondes restent réservées aux choix.
- « Niveau de lecture » dans un seul cadre fin, ajusté à son contenu (bandes haut et bas sur téléphone).
- Sous « Les candidats » : le choix de l'ordre, sa légende sur la même ligne (ordinateur), puis sa phrase d'aide, collés
  à la liste qu'ils ordonnent.
- Aucun texte nouveau ni changé.

## b, « Expliquer » (1,9 Ko)

- Comme a, mais chaque niveau est une carte-radio avec sa description d'une ligne (celles de l'accueil, mot pour mot).
- « Gros caractères » n'est pas mis à part : ce n'est pas qu'une taille de texte, c'est une rédaction distincte (texte
  aîné, plus long que En bref, mots techniques expliqués) plus un grand corps et « Ce qui me concerne ». Seul son nom est
  composé plus grand, comme un aperçu.
- Aucun texte nouveau ; les 4 descriptions de l'accueil sont reprises (nouvelles sur cette page).

## c, « Alléger » (2,0 Ko)

- Couverture en simple ligne de texte, sans encadré.
- Une seule barre encadrée : niveau à gauche, ordre à droite sur ordinateur (à partir de 64em), empilés sur téléphone.
  Technique : `.lecteur[data-contexte=theme]` en grille et `.lecteur-contenu` en `display: contents` (pages candidat
  non touchées).
- Sous les pastilles de niveau, seule la description du niveau coché est affichée (`:has()`, sans JS ; reliée au radio
  par `aria-describedby`). La phrase « Ce choix s'applique à toutes les mesures de la page. » est masquée.
- « Aller à un candidat » est sur la ligne du titre « Les candidats » (pas dans la barre : la barre est pleine à 1280 px) ;
  la liste s'ouvre en panneau par-dessus les cartes.
- Sur ordinateur, les cartes commencent dans le premier écran (688 px).

## Textes nouveaux ou changés

| Variante | Texte | Avant |
|---|---|---|
| a | aucun | |
| b | Les 4 descriptions de l'accueil, dans les pastilles | absentes de la page thème |
| c | Les 4 descriptions de l'accueil, une seule visible | absentes de la page thème |
| c | « Ce choix s'applique à toutes les mesures de la page. » masquée à l'écran | visible |

## Hauteur jusqu'au haut de la première carte (px)

| | Bureau 1280 | Mobile 375 |
|---|---|---|
| Avant | 756 | 1075 |
| a | 758 | 1109 |
| b | 858 | 1446 |
| c | 688 | 1071 |

## Limites

- a et b ne raccourcissent pas la page : le gain est l'ordre de lecture, pas la hauteur. b l'allonge (+370 px sur mobile).
- c : en Gros caractères, « Ce qui me concerne » s'affiche sous la barre, mais dans le DOM il est entre les niveaux et
  l'ordre. L'ordre de tabulation ne suit donc pas l'ordre visuel dans ce seul mode. Correctif à l'implémentation : sortir
  `ConcerneAine` du début de `.lecteur-contenu`.
- c utilise l'imbrication CSS (`&`) pour tenir sous 2 Ko ; la build Astro/Vite peut l'aplatir.
- c : la colonne de gauche de la barre reste vide sous la description à 1280 px.
- b et c changent `LecteurNiveaux` (descriptions), donc aussi les pages candidat ; à vérifier là-bas.
- Liens du fil d'Ariane à 18 px de haut : c'est déjà le cas sur le site, non traité ici.
- Sans JavaScript : le bloc d'ordre reste caché, on voit seulement la phrase d'aide et « L'ordre aléatoire demande
  JavaScript. » à sa place (sous « Les candidats » en a et b, dans la colonne de droite de la barre en c).
