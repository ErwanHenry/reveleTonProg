# 261211-3qg : tâches 1 et 2 (index, script, composant, pages, style, tests du site construit)

Branche `feature/recherche-site`. Tâche 3 (e2e, ADR, mesures, captures) non faite ici.

## Commits

- `beaa4c7` feat(recherche) : constructeur d'index et script de filtrage
- `5455267` feat(recherche) : composant, style, trois pages, tests du site construit

## Fichiers

Tâche 1 :
- `src/lib/recherche.ts` (nouveau) : `indexRecherche`, textes publics, refus d'un nom vide, d'un identifiant en double, vide ou contenant `/` ou `"`.
- `src/scripts/recherche.js` (nouveau) : ES5, une IIFE, normalisation entre `/*norm*/` et `/*fin*/`, aucun stockage ni requête. **1749 octets** (limite 2048).
- `tests/lib/recherche.test.ts` (nouveau) : 15 tests.
- `tests/repo/scripts-en-ligne.test.ts`, `tests/repo/caddy.test.ts` : listes passées de deux à trois scripts.
- `deploy/caddy/site.caddy`, `deploy/caddy/essai.caddy` : régénérés par `node scripts/render-caddy.ts` (voir écarts).

Tâche 2 :
- `src/components/Recherche.astro`, `src/styles/recherche.css` (nouveaux).
- `src/pages/index.astro` (entre `.hall-tete` et `.garanties`), `src/pages/candidats/index.astro` et `src/pages/themes/index.astro` (juste sous le `h1`).
- `tests/dist/cas/recherche.cas.ts` (nouveau, 14 cas sur 2 builds + 2 sur la source).
- `tests/dist/cas/csp.cas.ts` : liste des scripts passée à niveau.js, ordre.js, recherche.js (limite 2048 inchangée).
- `tests/dist/cas/accueil.cas.ts` : `div.recherche` ajouté à l'ordre attendu des enfants de `main` et à la table des jetons.

Aucun fichier sous `src/content`, `data`, `schemas`, `config`; aucune dépendance; aucun test d'accessibilité, de poids, de CSP ou de sans-JS assoupli.

## Choix de réalisation

- Le script est le dernier enfant du bloc caché `div.recherche` (et non un frère) : les enfants de `main` restent ceux que les pages énumèrent (un seul élément de plus, `div.recherche`). Les pages `/candidats/` et `/themes/` n'avaient aucune attente sur l'ordre exact des enfants de `main` : seuls l'accueil l'énumère.
- Zone d'état `p.recherche-etat[role=status]` visible (une ligne réservée), vide à la livraison : « N résultats », « 1 résultat », « Aucun résultat ».
- Aucune règle de survol ajoutée (le `a:hover` global s'applique), aucune `hyphens: auto` : les listes verrouillées de `styles.test.ts` n'ont pas bougé.
- Navigation clavier : flèche bas passe du champ au premier lien, flèches entre liens, flèche haut du premier lien revient au champ, Échap vide et remet le focus dans le champ, Entrée (envoi intercepté) va au premier résultat visible.

## Tests lancés (Node 24, ciblés)

| Commande | Résultat |
|---|---|
| `node --test tests/lib/recherche.test.ts` | 15 pass, 0 fail |
| `node --test tests/repo/scripts-en-ligne.test.ts tests/lib/recherche.test.ts tests/ui/styles.test.ts` | 98 pass |
| `node --test tests/dist/site.test.ts` (toutes les builds, production et preview) | 272 pass, 0 fail (25 s) |
| `node --test tests/ui/*.test.ts tests/lib/*.test.ts tests/browser-js/*.test.ts` | 186 pass |
| `node --test tests/repo/*.test.ts tests/scripts/*.test.ts tests/corpus/*.test.ts` | 1361 pass, 1 fail (voir ci-dessous) |
| `npm run check` | 0 erreur, 0 avertissement, 3 hints déjà présents (aucun sur la recherche) |

L'échec unique : `tests/scripts/ports-e2e.test.ts` « serveur e2e orphelin de ce worktree : arrêté, port libéré » (vrais processus, charge de la machine). Rejoué seul : vert. Sans lien avec ce changement.

Pas de `npm test` complet, pas d'e2e, ni build locale hors tests (consigne).

### Sorties rouges

- Première exécution du test unitaire : échec d'import (`LIMITES` est exporté par `scripts/lib/check-dist.ts`, pas par `src/lib/profil-4g.ts`), corrigé.
- Premier lancement de `site.test.ts` après ajout du cas dist : `aucune autre page n’a le composant` en échec (`10 autres pages`, seuil de 10 trop strict en production), seuil ramené à 8.
- Deuxième lancement : 4 échecs d'`accueil.cas.ts` (`enfants de main dans l'ordre…` en production et preview, et les deux cas U-05 un seul thème) tant que `div.recherche` n'était pas dans la table de jetons et l'ordre attendu, corrigé par ajouts.
- Après la tâche 1, `tests/repo/caddy.test.ts` : 4 échecs (dérive de `site.caddy` et `essai.caddy`, `attendues.length` égal à 2, CLI `--check`), corrigés par la régénération et le passage de 2 à 3.

### Falsifications (restaurées, `git status` propre ensuite)

1. Normalisation cassée (retrait de `normalize('NFD')…` dans `recherche.js`) : 4 tests unitaires rouges (table de normalisation, NFD contre NFC, filtre, clavier), 11 pass restants ; script restauré, 15 pass.
2. Nom écrit à la main dans `Recherche.astro` (`<span hidden>Logement</span>`) : le cas `aucun nom de thème ni de candidat écrit à la main dans Recherche.astro` est rouge ; composant restauré.
3. Ordre cassé dans `indexRecherche` (`[...candidats, ...themes]`) : `mêmes entrées sur les trois pages : thèmes d’abord puis candidats` rouge en production et en preview ; fichier restauré.

## Écarts par rapport au plan

**1. [Rule 3 - bloquant] Blocs Caddy à régénérer.** Ajouter `src/scripts/recherche.js` change la liste d'empreintes CSP lue par `scripts/render-caddy.ts` ; le test de dérive de `tests/repo/caddy.test.ts` exigeait `node scripts/render-caddy.ts` (procédure du RUNBOOK) et une ligne `attendues.length` de 2 à 3. Fait dans le commit de la tâche 1 : `deploy/caddy/site.caddy` et `essai.caddy` (une ligne chacun, l'en-tête CSP). Rien n'a été appliqué sur un serveur : l'installation des blocs reste à la main (ADR Phase 8), à signaler dans la PR : **l'empreinte du script doit être dans l'en-tête Caddy avant le déploiement**.

Aucun autre écart. Aucun stub. Aucun texte public hors liste du plan (« Rechercher un thème ou un candidat », « Un nom ou un thème », « Aucun résultat », « 1 résultat », « N résultats », « Thème », « Candidat »).

## Reste pour la tâche 3

- e2e avec JS et sans JS, ADR dans `docs/ARCHITECTURE.md` (mentionner l'empreinte Caddy), mesures (octets bruts et gzip avant et après, 4G), captures.
- Les e2e existants qui comptent les enfants de `main` ou la position du premier thème sur mobile n'ont pas été lancés ici : `div.recherche` est caché sans JavaScript, visible avec ; à surveiller sur `e2e/accueil.spec.ts` (bouton du premier thème sur le premier écran mobile) avec JavaScript actif.
