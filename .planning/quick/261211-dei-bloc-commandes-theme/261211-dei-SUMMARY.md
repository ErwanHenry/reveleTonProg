---
quick_id: 261211-dei
slug: bloc-commandes-theme
date: 2026-12-11
branch: design/bloc-theme-lisible
base: feature/recherche-site (PR #43), dfc5d3b
status: complete
---

# 261211-dei : bloc de commandes de la page thème plus lisible

Barre unique (niveau de lecture à gauche, ordre des candidats à droite), descriptions des niveaux définies une fois, ordre DOM = ordre de lecture sans propriété `order`, « Aller à un candidat » en bouton au repère de la page. Variante c du test A/B, corrigée par les retours des lecteurs simulés (décision d'Erwan du 2026-12-12). Détail des tâches 1 et 2 : `261211-dei-SUMMARY-1.md`.

## Commits

| Tâche | Commit | Contenu |
|---|---|---|
| 1 | `863e4aa` feat(theme) | balisage, composants, `theme-commandes.css` |
| 1 | `9b598f9` fix(theme) | colonnes de la barre en fractions (débordement de 4 px à 160 % de texte) |
| 2 | `9874d46` test(theme) | cas dist, e2e `theme-commandes.spec.ts`, tests adaptés (structures changées volontairement) |
| 2 | `8311373` fix(theme) | rapport 61/39 : deux pastilles d'ordre côte à côte à 1280 px (dernier commit de code) |
| 2 | `97cdd10` docs | résumé des tâches 1 et 2 |
| 3 | `961379d` docs(theme) | ADR-068 et son test (`tests/repo/docs.test.ts`) |
| 3 | `5c33451` docs(theme) | captures avant et après, scripts de mesure et de capture |

## Mesures avant et après

Builds de production (`RTP_MODE=production`, vrai corpus, `astro build --outDir /tmp/...`). Avant : `git archive feature/recherche-site` dans `/tmp/bloc-base-src` (node_modules en lien symbolique), build hors du checkout principal. Après : cette branche. Script : `outils/mesures.mjs`.

**Hauteur du haut de page jusqu'au haut de la première carte de `/themes/sante/`** (Playwright, Chromium)

| Largeur | Avant | Après | Écart |
|---|---|---|---|
| 1280 px | 756 px | 650 px | moins 106 px (moins 14 %) |
| 375 px | 1075 px | 1163 px | plus 88 px (plus 8 %) |

Sur téléphone la page est donc plus longue avant la première carte : la phrase de couverture et le bouton sont empilés au-dessus de la barre, la barre a ses filets et ses descriptions, et l'ordre a sa phrase sous les pastilles. Gain net sur ordinateur (la carte entre dans le premier écran de 800 px, ce que testent les e2e), perte sur téléphone : à connaître, pas corrigé (aucune correction ne retire une demande du test A/B sans revenir sur un retour de lecteur). Aucun défilement horizontal (largeur du document = largeur de la fenêtre aux deux tailles).

**Poids (HTML, CSS et scripts sont dans la page, ADR-056)**

| Page | Brut avant | Brut après | Gzip 6 avant | Gzip 6 après | CSS (`<style>`) avant, après |
|---|---|---|---|---|---|
| `/themes/sante/` | 197 427 | 200 808 (plus 3 381) | 32 562 | 33 384 (plus 822) | 23 250, 25 931 (plus 2 681) |
| `/candidats/nathalie-arthaud/` | 36 913 | 36 969 (plus 56) | 10 052 | 10 094 (plus 42) | 21 378, 21 378 |
| `/` (accueil) | 41 093 | 41 149 (plus 56) | 10 499 | 10 542 (plus 43) | 22 545, 22 545 |

- **CSS ajouté : 2 681 octets bruts, 443 octets gzip (feuille seule ; 445 dans le bloc `<style>` de la page), pour un souhait de 2 Ko.** Dépassement accepté, consigné dans l'ADR-068. Raison : la maquette c valait 2,0 Ko sans les corrections du test A/B (description toujours visible du niveau coché avec repli sans `:has()`, séparateur de « Gros caractères », style de la phrase de couverture, panneau défilable de la liste) ; aucune correction n'a été retirée. Le séparateur coûte 159 octets, la rotation du chevron 61.
- Accueil et page candidat : CSS identique octet pour octet, rendu identique pixel pour pixel (captures pleine page à 1280 et 375 px comparées avant et après). Le HTML gagne 56 octets (liste des empreintes de la CSP, qui est commune au site, et quelques espaces de la fente `commandes` vide). Aucune autre page ne bouge, sauf `/candidats/` dont la phrase d'ordre passe sous les pastilles (même DOM que la page thème, voulu, vu sur capture à 1280 px).
- **« Slow 4G simulé » de `/themes/sante/`** (`e2e/4g.spec.ts`, page la plus lourde dans les deux builds, trois mesures, budget 1 000 ms) : avant 751 / 752 / 752 ms, après 754 / 754 / 754 ms. Profil « latence 150 ms » : 329 / 319 / 320 ms avant, 328 / 323 / 328 ms après. Lancé aussi par `npm run e2e -- --jeu reel -- e2e/4g.spec.ts` (build de prévisualisation, 34 005 octets gzip) : 760 ms, OK.

## Captures

Sous `captures/{avant,apres}/` : `defaut`, `enfant` (Pour les enfants coché), `gros` (Gros caractères coché), `liste` (« Aller à un candidat » ouvert), chacun `-bureau` (1280 px, haut de page sur 900 px) et `-mobile` (375 px, 1300 px). 16 JPEG, 739 Ko en tout (`sips -Z 800`, qualité 45). « Avant » = build de la base. Scripts : `outils/capturer.mjs`, `outils/capturer.sh`.

Anomalies relevées en regardant chacune des captures « après » (et les « avant » par défaut) :

1. **Liste ouverte : le panneau recouvre** la barre et le haut des cartes (voulu, ni décalage de la barre ni chevauchement de l'en-tête) ; à 1280 px le filet rouge du titre « Les candidats » dépasse sous le panneau, titre masqué ; à 375 px le panneau (60 vh, défilable) laisse voir deux lignes de la phrase d'ordre juste sous son bord. Cosmétique, propre à un panneau superposé.
2. **Gros caractères** : les quatre pastilles passent sur deux lignes (3 puis 1) à 1280 px, et à 375 px « Pour les enfants » et « Gros caractères » se mettent chacune sur deux lignes de texte dans leur cellule. Attendu avec la police agrandie, rien ne déborde.
3. **Mobile par défaut** : première carte à 1163 px contre 1075 avant (voir plus haut). Visuellement plus clair (trois blocs séparés par des filets : couverture et bouton, niveau, ordre), mais plus long.
4. Aucun chevauchement, aucun texte coupé, aucune colonne vide sur ordinateur (le vide de la colonne de gauche vu au premier rendu est corrigé par le rapport 61/39).

## Tests (tâche 3)

`node --test tests/repo/docs.test.ts` : 135/135 (dont le nouveau cas ADR-068 : un seul ADR-068, après le 067 et avant les dépendances externes, rubriques Contexte, Décision, Conséquence, mots clés, aucun tiret long ni moyen, aucun mot interdit). `npm run check` : 0 erreur, 0 avertissement. Les suites des tâches 1 et 2 ne sont pas relancées (aucun fichier de code touché depuis `8311373`) : `tests/dist/site.test.ts` 281/281, `tests/ui/styles.test.ts` + `vue.test.ts` + `ordre.test.ts` 142/142, e2e ciblés verts sur les jeux `m1` et `reel` (détail dans SUMMARY-1).

## Falsifications (tâche 2, restaurées)

1. Description « Une phrase par mesure. » écrite à la main dans `LecteurNiveaux.astro` : rouge sur « une seule définition ».
2. `ConcerneAine` replacé avant la fente `commandes` : trois rouges (ordre DOM 1,0,2,3 ; les commandes précèdent « Ce qui me concerne » ; test climat), page candidat restée verte.
3. Rouge gardé de la tâche 2 : `tests/dist/site.test.ts` avant adaptation = 4 échecs, tous des structures changées volontairement.

## Écarts

1. CSS ajouté 2 681 octets pour 2 Ko souhaités : accepté (voir plus haut, ADR-068).
2. `details.acces-candidats` est dans `div.reperes` (enfant de `main`, juste avant `.lecteur`), pas enfant direct de `main` ; `acces-candidats.cas` adapté sans assouplir.
3. Bloc d'ordre enveloppé dans `div.ordre-bloc` sur la page thème seulement.
4. `e2e/acces-candidats.spec.ts` : le panneau ouvert recouvre la barre ; le test le referme avant de cocher Gros caractères.
5. `.ordre { margin-bottom }` change aussi `/candidats/`.
6. Mesure de la tâche 3 : le 4G de `/themes/sante/` a été lancé aussi directement sur les deux builds de production (`playwright test e2e/4g.spec.ts` avec `E2E_DIST`) pour avoir un avant et un après comparables ; la commande demandée `npm run e2e -- --jeu reel` (build de prévisualisation) ne mesure que l'après.
7. Le garde « branche per-agent `worktree-agent-*` » de l'exécuteur n'a pas été appliqué : le worktree est dédié à la branche `design/bloc-theme-lisible` sur ordre de l'orchestrateur ; aucune branche protégée touchée, aucun push.

## Textes publics

**Aucun texte public nouveau** (les quatre descriptions sont celles de l'accueil, mot pour mot). Deux propositions de formulation à valider par Erwan, non appliquées :

- **(a) Description de « Gros caractères »** (phrase de l'accueil, lue par les quatre lecteurs simulés comme une orientation vers « les thèmes qui touchent souvent les retraités en premier ») : par exemple « Un texte plus grand, et les thèmes pensions, santé, dépendance, succession et logement mis en avant. »
- **(b) Phrase de l'ordre** (« L'ordre aléatoire change à chaque chargement de la page. », ambiguë : mélange-t-on en cliquant ?) : par exemple « En ordre aléatoire, l'ordre change chaque fois que vous ouvrez ou rechargez la page. »

Limite du test A/B à rappeler dans la PR : lecteurs simulés lisant des captures statiques, pas des visiteurs.

## Self-Check

- Commits `863e4aa`, `9b598f9`, `9874d46`, `8311373`, `961379d`, `5c33451` présents dans `git log`.
- Fichiers : `captures/avant` et `captures/apres` (8 JPEG chacun), `outils/mesures.mjs`, `outils/capturer.mjs`, `outils/capturer.sh`, ADR-068 dans `docs/ARCHITECTURE.md`, ligne `261211-dei` dans `.planning/STATE.md`.
- Aucun fichier sous `src/content`, `data`, `schemas`, `config`, ni `package.json` modifié ; aucune dépendance ; aucun JS ajouté ; aucun tiret long ni moyen dans les ajouts.
