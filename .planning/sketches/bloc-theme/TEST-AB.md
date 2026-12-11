# Test A/B du bloc de commandes de la page thème (2026-12-11)

Demande d'Erwan sur `/themes/sante/` : « Je trouve cette partie là du design très confusante, il faut retravailler ça. »

## Limite à garder en tête

Ce sont des lecteurs **simulés** (agents Sonnet 5.5), pas des visiteurs, qui lisent des **captures statiques**. Le test sert à trouver des défauts et à comparer des directions, pas à mesurer une audience. Un vrai test A/B sur le site est exclu : il demanderait un traceur, que le site s'interdit.

## Protocole

- Quatre versions : la page actuelle (« avant ») et trois maquettes `a` (Regrouper : mêmes mots, un seul cadre, ordre collé à la liste), `b` (Expliquer : chaque niveau en carte avec sa description de l'accueil), `c` (Alléger : une barre, niveau à gauche et ordre à droite, description du niveau coché seul).
- Quatre profils, un agent neuf par profil : Lina, 18 ans, téléphone ; Bernard, 71 ans, vue fatiguée, ordinateur ; Claire, 45 ans, journaliste de vérification, ordinateur ; Karim, 38 ans, téléphone.
- À l'aveugle : versions nommées version-1 à version-4, ordre tiré au sort par profil (`CARTE-SECRETE.json`, jamais montrée aux agents), aucune mention de la variante ni de la préférence d'Erwan. Captures du haut de page, 1280 px (ordinateur) ou 375 px (téléphone).
- Tâches : lire pour un enfant de 10 ans, gros caractères, version courte, trouver François Asselineau, ordre de la liste et possibilité de le changer, sens d'« En détail » ou de « Gros caractères », chiffres de couverture. Quatre notes sur 10 et classement.

## Résultats (classement de chaque lecteur, du meilleur au moins bon)

| Profil | 1er | 2e | 3e | 4e |
|---|---|---|---|---|
| Lina | a | c | b | avant |
| Bernard | b | c | a | avant |
| Claire | c | a | b | avant |
| Karim | c | avant | b | a |

Points par rang (4, 3, 2, 1) : **c 14**, a 10, b 10, avant 6. La page actuelle est dernière pour trois lecteurs sur quatre ; c est première pour deux et seconde pour deux.

## Ce que les lecteurs ont dit

- **Gagne : c** (une barre, ordre avec son explication à droite, cartes visibles dès le premier écran sur ordinateur).
- **Les niveaux ne sont pas compris avant de cliquer** : la description d'une ligne aide (Bernard et Lina préfèrent b pour cela), mais quatre cartes allongent trop la page. La description du seul niveau coché (c) est un compromis que Karim juge net.
- **Les quatre lecteurs lisent la description de « Gros caractères » comme une orientation** (« les thèmes qui touchent souvent les retraités en premier » : ils croient que l'ordre ou les thèmes vont changer, et se sentent catégorisés). La phrase est celle de l'accueil, déjà en ligne : à faire arbitrer par Erwan.
- « Gros caractères » est rangé avec des niveaux de contenu : on ne sait pas s'il change seulement la taille.
- Le déroulant « Aller à un candidat » replié ressemble à du texte (triangle sans bord) ; un bouton à bord net est reconnu.
- La phrase sur l'ordre doit être juste après ses boutons ; « à chaque chargement » est ambigu (mélange-t-on en cliquant ?).
- La mention « Ce choix s'applique à toutes les mesures de la page » manquait dans c.
- Les chiffres de couverture sont mieux vus encadrés ou mis en avant que noyés dans une ligne.
- Hors périmètre, relevé par tous : césures dans les titres de mesures, jargon du bloc source (« agent d'IA Claude », empreinte d'extrait, « GitHub »).

## Retenu

Variante c, corrigée par ces retours : voir `.planning/quick/261211-dei-bloc-commandes-theme/`. Résultat du tour 2 ci-dessous.

## Tour 2 : la page actuelle contre la version réalisée (2026-12-11)

Même protocole : quatre agents neufs, deux captures réelles par profil (page actuelle « avant », version réalisée « après », build de production du vrai corpus), noms version-X et version-Y, ordre tiré au sort par profil (`CARTE-SECRETE-2.json`), tâches adaptées à chaque profil.

| Profil | Préférée | Notes avant (envie, clarté, lecture, neutralité) | Notes après |
|---|---|---|---|
| Lina (téléphone) | après | 7, 6, 7, 7 | 6, 7, 7, 8 |
| Bernard (ordinateur) | après | 6, 6, 7, 7 | 7, 7, 7, 8 |
| Claire (ordinateur) | après | 6, 6, 6, 7 | 7, 8, 7, 8 |
| Karim (téléphone) | après | 6, 6, 7, 7 | 7, 8, 7, 8 |

La version réalisée est préférée 4 sur 4. Ce qui gagne : la ligne qui décrit le niveau coché, l'ordre avec son explication dans le même cadre, « Aller à un candidat » reconnu comme un bouton, des commandes regroupées.

Défauts restants relevés par les lecteurs (non traités ici) :

- « Gros caractères » reste rangé avec des niveaux de contenu (le filet de séparation aide un peu) ; seuls les niveaux cochés sont décrits.
- Les phrases d'aide (« Ce choix s'applique… », phrase de l'ordre) sont jugées petites et pâles par Bernard : à revoir si Erwan veut les rendre plus lisibles.
- Phrase de couverture : « position publiée » contre « programme publié », « rien de précisé » mal compris, pas de date : texte validé par Erwan, à lui de dire s'il veut le revoir.
- Sur téléphone la hauteur avant la première carte ne baisse pas (1071 contre 1075 px) : Karim voudrait moins de préambule.
- Hors périmètre, relevés par tous : bloc source jargonneux (empreinte d'extrait, « GitHub », « agent d'IA Claude »), césures dans les titres, cartes de hauteurs inégales.
