# 261211-dei, tâche 4 : les deux textes arbitrés par Erwan (2026-12-12)

Erwan a arbitré les deux propositions de la PR #46 (message de la session principale du 2026-12-12). Les deux formulations sont appliquées telles qu'il les a retenues.

| Où | Avant | Après |
|---|---|---|
| Description de « Gros caractères » (`DESCRIPTIONS_NIVEAUX.aine`, accueil et page thème, une seule constante) | Un texte plus grand et les thèmes qui touchent souvent les retraités en premier. | Un texte plus grand, et un bloc « Ce qui me concerne » qui renvoie vers les thèmes publiés touchant souvent les retraités. |
| Phrase de l'ordre aléatoire (`OrdreCandidats.astro`, page thème et `/candidats/`) | L'ordre aléatoire change à chaque chargement de la page. | En ordre aléatoire, l'ordre change chaque fois que vous ouvrez ou rechargez la page. |

La première décrit le bloc tel qu'il apparaît : « Ce qui me concerne » ne renvoie que vers les thèmes publiés marqués `prioritaire_aine` (aujourd'hui Santé seule), donc la phrase ne cite aucun nom de thème. Aucun mot de plus de 9 lettres dans les deux phrases.

Tests qui épinglaient l'ancien texte, mis à jour : `tests/dist/cas/candidat.cas.ts` (descriptions de l'accueil), `tests/dist/cas/ordre.cas.ts` (phrase d'aide de l'ordre). Les cas de `theme-commandes.cas.ts` lisent la constante, ils n'ont pas bougé.

Vérifié : `tests/dist/site.test.ts`, `tests/repo/docs.test.ts` et `tests/corpus/vue.test.ts` 459 sur 459 ; e2e texte (320 px et 160 %), theme-commandes, accueil, axe, charte sur les jeux m1 (166) et réel (769 pour texte, theme-commandes, accueil, axe) ; la description plus longue passe sur deux lignes dans la barre sans la déséquilibrer ni déborder.

Non modifié, hors décision d'Erwan : le texte du bloc « Ce qui me concerne » lui-même (il cite encore « pensions, santé, dépendance, succession, logement »).
