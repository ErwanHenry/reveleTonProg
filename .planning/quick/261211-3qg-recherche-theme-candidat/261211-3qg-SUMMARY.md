---
quick_id: 261211-3qg
slug: recherche-theme-candidat
date: 2026-12-11
branch: feature/recherche-site
base: 3887f7f (merge-base avec origin/main)
status: complete
---

# 261211-3qg : recherche de thème ou de candidat (tâches 1 à 3)

Champ de recherche sur l'accueil, `/candidats/` et `/themes/` : un seul composant, un index en HTML (vrais liens cachés), un script ES5 de 1749 octets, un repli sans JavaScript (le composant n'apparaît pas), rien mémorisé ni envoyé. Détail des tâches 1 et 2 : `261211-3qg-SUMMARY-1.md`.

## Commits

| Tâche | Commit | Objet |
|---|---|---|
| 1 | `beaa4c7` | constructeur d'index, script, tests unitaires (+ blocs Caddy régénérés) |
| 2 | `5455267` | composant, style, trois pages, tests du site construit |
| 3 | `db7bc10` | e2e avec JavaScript et sans JavaScript |
| 3 | `6647a1e` | `e2e/cibles-accueil.ts` : liens de résultat non rendus ignorés (voir écarts) |
| 3 | `a514877`, `6bf58e2` | ADR-067, RUNBOOK, deux tests de documentation, coût mesuré de l'index |
| 3 | dernier commit | captures, scripts de capture et de mesure, STATE, ce SUMMARY |

## Tâche 3 : tests lancés (Node 24, ciblés, un fichier ou une famille à la fois)

| Commande | Résultat |
|---|---|
| `node --test tests/repo/docs.test.ts tests/lib/recherche.test.ts tests/repo/caddy.test.ts tests/repo/scripts-en-ligne.test.ts` | 219 pass, 0 fail, 1 skipped (déjà présent) |
| `e2e --jeu m1` : `recherche`, `recherche-sans-js` | 54 pass (48 avec JS, 6 sans JS) |
| `e2e --jeu reel` : `recherche`, `recherche-sans-js` | 54 pass |
| `e2e --jeu m1` : `accueil`, `accueil-sans-js`, `clavier`, `csp`, `csp-sans-js`, `charte` | 92 pass, 2 échecs avant correction du helper (voir écarts), puis `accueil` et `accueil-sans-js` : 7 pass |
| `e2e --jeu reel` : mêmes spécifications | 271 pass |
| `e2e --jeu m1` : `axe`, `texte` | 102 pass |
| `e2e --jeu reel` : `axe`, `texte` (4,7 min) | 751 pass |
| `e2e --jeu reel` : `4g` | 3 pass |

Pas de `npm test` ni de `npm run e2e` complets (consigne : la CI GitHub fait les suites complètes). `cibles-accueil.ts` est un helper, pas une spécification : il est exercé par `accueil` et `accueil-sans-js`.

### Ce que les e2e de la recherche couvrent (par page : accueil, `/candidats/`, `/themes/`)

16 cas avec JS : champ visible, nommé « Rechercher un thème ou un candidat », dans `role="search"`, sans `name` ni `action` ; entrées possibles (thèmes puis candidats, alphabétiques, mêmes candidats et même ordre que `/candidats/` lus dans le HTML du dist, mêmes thèmes que `/themes/`) ; accents, majuscules, trait d'union, apostrophes droite et courbe, mots dans le désordre (cas calculés depuis les noms de la page, jamais en dur) ; table de saisies comparée à un oracle écrit à part dans la spécification (pas la fonction du script) ; ordre des résultats indépendant de la saisie ; « Aucun résultat » dans `role="status"`, Entrée sans résultat reste sur la page ; Entrée va au premier résultat ; clic ; Échap (vide, masque, garde le focus) ; Tab, flèches bas et haut ; cibles de 44 px à 1280 et 375 px ; aucune requête après le chargement (`page.on('request')`) ; `localStorage`, `sessionStorage`, `document.cookie` et cookies du contexte vides, adresse inchangée ; axe avec résultats affichés et avec « Aucun résultat », à 1280 et 375 px ; reflow à 320 px avec texte à 160 % et résultats affichés.

Sans JS : composant dans le HTML mais caché, absent de l'arbre d'accessibilité (`getByRole`, `ariaSnapshot`), hauteur nulle ; les liens de l'index sont tous des liens visibles de `/candidats/` (même ordre) et de `/themes/` ; l'accueil garde ses liens vers `/candidats/` et `/themes/`.

### Falsifications (sur le dist de la fixture, restauré ensuite)

Chaque défaut a été injecté dans `dist-e2e/m1/candidats/index.html` (HTML généré, hors dépôt) puis la spécification relancée sur `/candidats/` :

| Défaut injecté | Résultat |
|---|---|
| `localStorage.setItem` à chaque saisie | 1 rouge : « rien n'est mémorisé » |
| retrait de la normalisation NFD (accents) | 4 rouges : accents, table, clic, Échap |
| `fetch('/version.json')` à chaque saisie | 1 rouge : « aucune requête réseau » |
| composant sans l'attribut `hidden` (sans JS) | 1 rouge : « ni visible ni dans l'arbre d'accessibilité » |
| liens de résultat à `min-height: 1rem` | 2 rouges : cibles de 44 px (1280 et 375 px) |
| déplacement du premier `li` après chaque saisie | 0 rouge : la mutation était trop faible, car la fixture n'a que des résultats uniques pour les saisies d'alors |
| inversion de l'ordre des `li` à chaque saisie | 0 rouge au premier essai (l'inversion s'annulait une saisie sur deux), puis après ajout de la saisie « lettre commune » (au moins deux résultats) : 2 rouges, table et ordre |

Les deux derniers essais ont révélé une faiblesse des tests, corrigée : `saisieCommune` calcule une lettre qui commence un mot dans au moins deux noms et est ajoutée aux tables de saisies. Le reste des e2e de la recherche n'est pas affaibli.

Sortie rouge conservée, premier lancement de `recherche.spec.ts` : 12 échecs, tous la même hypothèse fausse de la spécification (« e » retient plusieurs résultats : dans la fixture un seul nom a un mot qui commence par « e ») ; 3 échecs de `recherche-sans-js` (`getByText` ignore la visibilité), corrigés dans les spécifications, pas dans le composant.

## Mesures (production, vrai corpus, `RTP_MODE=production`, `astro build --outDir /tmp/...`)

Avant : `git archive 3887f7f` extrait dans `/tmp/rech-base` (merge-base de la branche : `origin/main` a avancé depuis, `4cd4fa5`, avec `base.css` et une spécification en plus), `node_modules` en lien symbolique. Après : cette branche. 49 pages dans les deux builds ; `check-dist` : 0 erreur, 0 avertissement sur les deux ; 43 entrées d'index (1 thème, 42 candidats).

Octets (HTML, CSS et script sont dans la page, gzip niveau 6 comme `check-dist` et le serveur de test) :

| Page | Brut avant | Brut après | Écart | Gzip avant | Gzip après | Écart |
|---|---|---|---|---|---|---|
| `/` | 31 047 | 40 843 | +9 796 | 8 276 | 10 435 | +2 159 |
| `/candidats/` | 35 073 | 44 869 | +9 796 | 8 318 | 9 705 | +1 387 |
| `/themes/` | 20 785 | 30 635 | +9 850 | 6 048 | 8 136 | +2 088 |

Décomposition brute (composant de `/candidats/`, 8 520 octets) : script en ligne 1 766 (source 1 749 octets, limite 2 048), 43 entrées 6 225 octets (145 octets bruts chacune, environ 22 en gzip, 944 octets gzip pour les 43), formulaire, état et liste 529, CSS environ 1 270 octets (le reste de l'écart). L'estimation du plan (environ 70 octets bruts par entrée) était trop basse de moitié ; l'ADR dit la valeur mesurée.

Les autres pages ne portent pas le composant mais chacune gagne l'empreinte du nouveau script dans la `<meta>` CSP : `/themes/sante/` (page la plus lourde, mesurée par `e2e/4g.spec.ts`) passe de 33 040 à 33 130 octets gzip (+90).

Chargement à froid, mesuré par `.planning/quick/261211-3qg-recherche-theme-candidat/mesurer-4g.mjs` (protocole de `e2e/4g.spec.ts`, contexte neuf, 7 mesures, médiane, budget 1 000 ms) :

| Page | Profil | Avant (ms) | Après (ms) |
|---|---|---|---|
| `/` | latence 150 ms | 206 | 216 |
| `/` | Slow 4G simulé | 626 | 632 |
| `/candidats/` | latence 150 ms | 215 | 211 |
| `/candidats/` | Slow 4G simulé | 632 | 629 |
| `/themes/` | latence 150 ms | 191 | 203 |
| `/themes/` | Slow 4G simulé | 607 | 625 |

`e2e/4g.spec.ts` (page la plus lourde, `/themes/sante/`, vrai corpus en préversion) : « Slow 4G simulé » 761 / 761 / 753 ms avant, 753 / 752 / 755 ms après ; latence 150 ms : 332 / 326 / 327 avant, 329 / 319 / 329 après. Le budget de 1 000 ms n'a pas bougé. L'accueil passe de 626 à 632 ms en « Slow 4G simulé » (+6 ms, dans le bruit de la machine).

Premier écran mobile de l'accueil (`e2e/accueil.spec.ts`, 375 x 812, police large de la CI) : bas du bouton du premier thème à 561 px (titres en serif : 522 px), marge restante 251 px (290 px), identique avant et après, et identique en préversion (660 px avec le bandeau de 99 px). Le composant est caché sans JS et placé sous le bouton avec JS : il ne pousse pas le bouton.

## Captures

`captures/` : 10 JPEG réduits (`sips -Z 800 -s formatOptions 45`), 468 Ko au total (limite 1 Mo), prises par `capturer.mjs` sur le build de production du vrai corpus, JavaScript actif. Accueil et `/candidats/`, 1280 x 900 et 375 x 812 : `*-vide` (champ vide), `*-saisie` (« cheve », un résultat : Joël Chevé), et sur téléphone `mobile-*-aucun-resultat`.

Anomalies relevées à l'œil (aucune ne bloque) :

1. Aucun débordement, aucun chevauchement : les résultats s'insèrent dans le flux et repoussent le contenu vers le bas, ils ne le recouvrent pas. Sur `/candidats/`, la liste de résultats précède la liste complète (doublon visuel voulu tant que la saisie est là).
2. Le champ `type="search"` affiche le bouton « × » natif de Chromium (et de Safari), d'environ 16 px : plus petit que les 44 px visés pour le reste. Échap vide le champ au clavier. Axe ne le signale pas (pseudo-élément natif). Choix possible pour Erwan : le masquer (`::-webkit-search-cancel-button`) ou le garder.
3. La ligne d'état est réservée (une ligne vide d'environ 24 px sous le champ tant que rien n'est saisi) : sur le téléphone, un blanc léger sous le champ, voulu pour que l'annonce ne fasse pas sauter la page.
4. Une saisie très courte (une lettre) peut afficher jusqu'à 43 liens de 44 px : environ 1 900 px de liste sur téléphone, qui repoussent le reste de la page. Pas d'anomalie de contraste vue (texte « Candidat » et état en `--encre-douce`, couleurs de la charte).

## Écarts par rapport au plan

**1. [Rule 1 - bug du test existant] `e2e/cibles-accueil.ts` mesurait les liens cachés du composant.** `verifierCibles` parcourt tous les `main a` : les liens de résultat de `data-recherche` sont dans le HTML mais non rendus (hauteur 0), donc `accueil` et `accueil-sans-js` échouaient (« lien « Climat » : 0 px »). Correction minimale : un lien de `[data-recherche]` n'est mesuré que s'il est rendu (`checkVisibility()`). Tout autre lien de `main` reste mesuré, rendu ou non ; les seuils 44 px et 48 px n'ont pas bougé ; les résultats affichés sont mesurés à 44 px par `recherche.spec.ts`. Commit `6647a1e`.

**2. [Rule 2 - correction de l'estimation] Coût de l'index.** Plan : environ 70 octets bruts par entrée. Mesuré : 145 octets bruts (22 en gzip). ADR-067 corrigé avec les valeurs mesurées.

**3. Base de mesure.** `origin/main` a avancé depuis le départ de la branche (`4cd4fa5`) ; l'avant est le merge-base `3887f7f`, pour ne mesurer que ce changement.

**4. Mesure 4G de l'accueil.** `e2e/4g.spec.ts` ne mesure que la page la plus lourde (`/themes/sante/`), qui n'a pas le composant : les chiffres de l'accueil viennent de `mesurer-4g.mjs` (même protocole, non lancé par la CI).

Aucun test d'accessibilité, de poids, de CSP ou de sans-JS assoupli. Aucune dépendance, aucun fichier sous `src/content`, `data`, `schemas`, `config`. Aucun composant modifié par la tâche 3 : aucun e2e n'a révélé de défaut du composant, du style ou du script.

## Points pour le déploiement (à mettre dans la pull request)

- **L'empreinte CSP du script doit être posée sur le serveur AVANT la mise en ligne.** `deploy/caddy/site.caddy` et `essai.caddy` sont régénérés (tâche 1). Si le bloc Caddy du serveur garde l'ancienne liste d'empreintes, l'en-tête bloque `recherche.js` : le champ reste caché (dégradation douce, pas de panne) et la recherche n'apparaît pas. Procédure : RUNBOOK, « Modifier un script de src/scripts/ » puis « Bloc Caddy (Phase 8) » (`site-public`, `ops/valider-caddy.sh`, `caddy validate`, `caddy reload`).
- Le déploiement automatique de l'automate (`deploy:auto`) envoie des fichiers du site, pas le bloc Caddy : il ne pose pas l'empreinte. À faire à la main par Erwan (ou une session qui a ses accès) avant de fusionner.
- Textes publics nouveaux : « Rechercher un thème ou un candidat », « Un nom ou un thème », « Aucun résultat », « 1 résultat », « N résultats », « Thème », « Candidat ».
- Chaque page du site gagne une empreinte de plus dans sa `<meta>` CSP (+90 octets gzip) ; l'accueil, `/candidats/` et `/themes/` gagnent entre 1 387 et 2 159 octets gzip.

## Fichiers de la tâche 3

- `e2e/recherche.spec.ts`, `e2e/recherche-sans-js.spec.ts` (nouveaux), `e2e/cibles-accueil.ts` (modifié).
- `docs/ARCHITECTURE.md` (ADR-067), `docs/RUNBOOK.md` (section des scripts), `tests/repo/docs.test.ts` (deux cas).
- `.planning/quick/261211-3qg-recherche-theme-candidat/` : `capturer.mjs`, `mesurer-4g.mjs`, `captures/`, ce SUMMARY ; `.planning/STATE.md` (ligne du tableau « Quick Tasks Completed », ajoutée à la main : aucun handler `gsd-sdk` ne l'écrit).

## Self-Check: PASSED

Les fichiers nommés ci-dessus existent ; les commits `db7bc10`, `6647a1e`, `a514877`, `6bf58e2` sont dans `git log`.
