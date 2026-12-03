---
phase: quick-261203-jlz-faux-rouge-des-builds-sous-charge
plan: 01
status: complete
subsystem: ci:local / harnais tests/dist / automate des statuts
tags: [ci-local, tests, automate, charge]
requirements: [LOC-01, AUTO-01, AUTO-02]
key-files:
  created:
    - tests/scripts/harnais-dist.test.ts
  modified:
    - tests/dist/contexte.ts
    - tests/dist/site.test.ts
    - scripts/lib/ci-local.ts
    - scripts/lib/processus.ts
    - scripts/ci-local.ts
    - scripts/lib/veille/auto.ts
    - scripts/lib/veille/codes-auto.ts
    - scripts/lib/veille/alertes-auto.ts
    - scripts/lib/veille/pousser.ts
    - scripts/veille.ts
    - tests/helpers/monde-auto.ts
    - tests/scripts/ci-local.test.ts
    - tests/veille/auto.test.ts
    - tests/veille/auto-passage.test.ts
    - tests/veille/alertes-auto.test.ts
    - docs/RUNBOOK.md
decisions:
  - "Build de tests/dist tué par le délai du harnais (600 s) : erreur marquée [rtp:delai-build-depasse], jamais un faux succès ni un faux refus ; étape test classée delai seulement si tous ses tests en échec en viennent"
  - "Étape de ci:local tuée par son propre délai : delai, jamais echec ; ci:local sort en 3 ; l'automate lit 3 comme un délai (nouvel essai, puis ci_inachevee)"
  - "Sous-commande de la préparation de l'automate tuée par son délai : nouvel arrêt transitoire controle_inacheve, jamais controle_rouge ; délais injectables, défauts de production inchangés"
  - "Gabarit du monde simulé sans maintenance automatique de git (git 2.55 tasse les objets en arrière-plan pendant cpSync)"
completed: 2026-12-03
---

# Quick 261203-jlz : faux rouge de l'étape test de ci:local sous charge

L'hypothèse du plan (builds astro de tests/dist tués à 120 s) est **réfutée** par la mesure. Le faux rouge venait de deux causes dans les tests de l'automate, corrigées à la racine : une course entre la maintenance détachée de git 2.55 et la copie du gabarit du monde simulé (abandon de deux fichiers de test entiers), et des sous-commandes de l'automate tuées par leur délai sous charge, lues comme `controle_rouge` définitif. Les corrections des tâches 1 et 2 restent : un build tué ne passe plus jamais pour un succès ou un refus, une étape tuée par un délai est `delai` (sortie 3), et la sortie de toute étape non verte est gardée.

## Commits

| Tâche | Commit | Message |
|---|---|---|
| 1 (RED) | 365f95d | test(quick-261203-jlz): tests en échec du build tué marqué et du classement delai |
| 1 | 64691df | fix(quick-261203-jlz): build tué marqué dans le harnais tests/dist, résultat delai dans ci:local |
| 2 (RED) | 49bbc8a | test(quick-261203-jlz): tests en échec de la sortie gardée et de la sortie 3 lue par l'automate |
| 2 | af5436e | fix(quick-261203-jlz): sortie gardée d'une étape non verte, sortie 3 lue comme un délai par l'automate |
| 3 | 6965725 | fix(quick-261203-jlz): sous-commande de l'automate tuée par son délai, arrêt transitoire controle_inacheve ; gabarit sans maintenance git |

## Mesures

Aucun brûleur CPU : sa création a été refusée par le classificateur de permissions de la session, et rien n'a été fait pour le contourner. M1 et M2 lancent donc la suite complète telle que l'étape test la lance (`node --test "tests/**/*.test.ts"`, 7 fichiers en parallèle). Elle charge la machine à elle seule, comme lors du vrai passage (charge 11 à 16 rapportée par l'orchestrateur, bien plus ici). Le vrai `ci:local` n'a jamais été lancé et le verrou `~/.cache/rtp/ci/.verrou` n'a été ni pris ni supprimé.

| Mesure | Commande | Durée | Charge (1 min) | Builds tués | Build : médiane / max | Résultat |
|---|---|---|---|---|---|---|
| M0 (repos) | `node --test tests/dist/site.test.ts`, délai par défaut | 49 s | 10 à 13 | 0 | 2,0 s / 10,2 s (15 builds) | 256/256 |
| M1 (avant) | suite complète, `RTP_TEST_DELAI_BUILD_MS=120000`, avant le commit 6965725 | 2 h 03 min 42 s | max relevé 172, moyenne 72 (relevés partiels) | **0** | 7,0 s / 8,9 s (16 builds) | 3 868 tests, **5 fail**, 0 cancelled |
| M2 (après) | suite complète, délai par défaut (600 s), après 6965725 | 28 min 20 s | max 93, moyenne 30 | 0 | 5,1 s / 26,1 s (16 builds) | 3 933 tests, **0 fail**, 0 cancelled |

Réserve : la charge de M2 est plus basse que celle de M1, en partie parce que les tests du monde simulé de M1 tournaient de 15 à 44 min chacun et s'empilaient. M2 n'est donc pas une preuve à charge identique ; il montre la suite complète verte sous sa propre charge, avec des mondes simulés qui ne dépendent plus du délai de leurs sous-commandes.

### Sortie brute de M1 (preuve pour la PR)

- Fichier local hors dépôt : `$TMPDIR/rtp-jlz-M1-sortie.txt` (`/var/folders/62/65v9dzls7xxd3n77s7bxtbbm0000gn/T/rtp-jlz-M1-sortie.txt`, 5 387 lignes). Celle de M2 est à côté : `$TMPDIR/rtp-jlz-M2-sortie.txt`.
- Lignes `[rtp:delai-build-depasse]` : **0**, aucun build tué ; 16 lignes `[rtp:duree-build]`, de 4,7 à 8,9 s.
- `classerSortieTests` sur ce fichier : **`echec`**, motif « aucun build de tests/dist tué par le délai du harnais ». Ce ne sont donc PAS des délais de build : le classement `delai` n'aurait pas masqué ce rouge.
- Les 5 échecs : `tests/veille/auto-passage.test.ts` et `tests/veille/auto-secrets.test.ts` (fichier entier, « test failed » vers 140 s) ; `tests/veille/auto.test.ts:178`, `:544` et `:594` (`controle_rouge` au lieu de `rien_a_faire`, `pret` et `perimetre_ecriture`, après 904 à 934 s chacun).

## Cause réelle

1. **Abandon de auto-passage et auto-secrets (confirmé).** Juste avant chaque échec, la sortie porte `libc++abi: terminating due to uncaught exception of type std::__1::__fs::filesystem::filesystem_error: ... directory_iterator ... No such file or directory [".../rtp-monde-auto-gabarit-XXXX/depot/.git/objects/b2"]`. Reproduit à part : avec git 2.55, `git commit` lance `git maintenance run --auto --quiet --detach`, qui a tassé les 1 725 objets libres du gabarit en un seul pack et supprimé les dossiers `objects/xx`. Sous charge, cette maintenance tourne encore quand `cpSync` copie le gabarit vers le premier monde ; un dossier disparaît en pleine copie et le processus de test abandonne avant son premier cas. Correction : `maintenance.auto false`, `gc.auto 0` et `receive.autogc false` dans le gabarit et son origine (la configuration est copiée dans chaque monde).
2. **`controle_rouge` dans auto.test.ts (probable, fortement étayé).** Le faux executer du monde simulé lance les vrais scripts (import-datagouv, contrôles, validate, git) avec les délais de production (2 à 10 min). Un script tué par spawnSync rendait `status: null`, lu comme un contrôle rouge définitif. Le message exact n'a pas pu être relu (rapports des mondes dans des dossiers temporaires supprimés). Mais les durées (15 min environ) concordent, M2 est vert avec des délais de 60 min dans le monde simulé, et des délais courts injectés reproduisent exactement l'arrêt (nouveaux tests). Le même défaut existait dans l'automate réel : une machine chargée à l'heure d'un passage l'arrêtait en `controle_rouge` jusqu'à `--reprendre`.
3. **Builds de tests/dist (réfuté).** 0 build tué en M1, et le plus long build fait 8,9 s pour une limite de 120 s.

Historique des durées de l'étape test (reçus de `~/.cache/rtp/ci`, lecture seule) : 347 à 505 s jusqu'au 22/11, puis de 606 à 1 800 s ; `echec` le 21/11 (460 s), le 27/11 (961 s), le 01/12 (1 800 s, soit le délai de 30 min de l'étape elle-même) et le 03/12 (1 497 s au constat du plan, 1 030 s au passage de 13 h 06 qui a réécrit le reçu de 0f128ed). Les durées montent avec l'arrivée des tests du monde simulé de l'automate (phase 10.3, quicks du 01/12 au 03/12).

## Ce qui change

- **Harnais tests/dist** : délai de 600 s par build (`RTP_TEST_DELAI_BUILD_MS` pour la mesure seulement ; ci:local ne transmet aucune variable `RTP_`). `interpreterBuild` regarde ETIMEDOUT en premier : un build tué lève une erreur marquée `[rtp:delai-build-depasse]`, jamais un status (un cas qui attend un refus ne passe plus sur un build tué). Ligne `[rtp:duree-build]` par build.
- **ci:local** : résultat `delai` (étape tuée par son délai ; étape test dont tous les tests en échec sont des cas tests/dist marqués, `classerSortieTests`, le doute allant toujours à `echec`). Étape test à 45 min. Sortie 3 quand aucune étape n'est en échec et qu'au moins une est en `delai` ; reçu `delai` refusé au déploiement. Sortie de l'étape test affichée en direct ET capturée (option `copier`).
- **Sortie gardée** : `~/.cache/rtp/ci/<commit>.<étape>.sortie.txt` (0600, dossier 0700) pour toute étape en `echec` ou `delai`, supprimé quand l'étape repasse au vert ; en-tête, lignes repérées, 200 dernières lignes de stdout et de stderr.
- **Automate** : sortie 3 de ci:local lue comme un délai (un nouvel essai de 90 min, puis `ci_inachevee`, jamais `ci_rouge` ni `mainRefusee`). Nouveau code fermé transitoire `controle_inacheve` : une sous-commande de la préparation (git, `npm ci`, import, contrôles, validation, garde de périmètre) tuée par son délai ; une sortie non nulle sans délai reste `controle_rouge`. `ExecuterEnv` expose `delaiDepasse` ; délais injectables par `DependancesAuto.delais` (`DELAIS_AUTO` inchangés en production, 60 min dans le monde simulé).
- **RUNBOOK** : code 3, délais des étapes et des builds de test, sortie gardée, `ci_rouge` et `ci_inachevee` précisés, `controle_inacheve` dans le tableau et dans Pannes. Toujours 2 tirets longs ou moyens (titre et ligne Hetzner).

## Vérifications

- Tâche 1 : harnais-dist (6), ci-local (51), ci-local-parite (16), gardes (28), deployer (50), un fichier à la fois avec `--test-concurrency=1`, tous verts.
- Tâche 2 : ci-local (56), docs (137), ci-local-parite (16), auto (79), auto-passage (58), tous verts.
- Tâche 3 : alertes-auto (16), docs (137), nouveaux cas d'auto.test.ts (15) ; puis M2, suite complète verte (3 933 tests, 0 échec) ; `npm run check` : 0 erreur, 0 avertissement (3 indications) ; `npx tsc --noEmit -p .` propre.
- Aucun fichier sous `src/content`, `archives/` ou `data/` modifié ; aucun processus de test, de brûleur ni d'astro restant (`pgrep` vide).

## Deviations from Plan

1. **[Choix 4, accepté par l'orchestrateur]** Une étape tuée par son propre délai devient `delai`, pas `echec`.
2. **[Rule 1] ETIMEDOUT regardé avant le status dans `interpreterBuild`** : un processus qui intercepterait SIGTERM et sortirait en 1 aurait passé pour un refus. Tâche 1, commit 64691df.
3. **[Rule 3] tsc lancé trois fois en fin de tâche 2 au lieu d'une** : le premier passage a trouvé un rétrécissement de type (variable affectée dans une closure) ; correction par une fonction de lecture. Commande légère (7 s).
4. **[Brûleur refusé] Tâche 3 sans charge artificielle** : M1 et M2 mesurés sous la seule charge de la suite complète (voir Mesures). Le plan prévoyait 12 brûleurs.
5. **[Rule 1, demandé par l'orchestrateur après M1] Cause réelle corrigée** : hypothèse des builds réfutée ; ajout de `controle_inacheve`, des délais injectables et de la coupure de la maintenance git dans le gabarit (commit 6965725). Fichiers hors de la liste du plan : `codes-auto.ts`, `alertes-auto.ts`, `pousser.ts`, `scripts/veille.ts`, `alertes-auto.test.ts`.

## Reste hors périmètre

- Les commandes git et `deploy-auto` de la phase de publication (après le commit, `push`, déploiement, mise en ligne de main) gardent leurs délais et leur traitement ; une commande git tuée là n'est pas encore distinguée d'un échec.
- La suite complète dure encore de 28 min (M2) à plus de 2 h (M1) sous forte charge, surtout à cause des tests du monde simulé ; le délai de 45 min de l'étape test peut encore être atteint sur une machine très chargée (ce sera alors `delai`, plus jamais `ci_rouge`). Piste : réduire le coût des mondes simulés.

## Self-Check: PASSED

Commits 365f95d, 64691df, 49bbc8a, af5436e et 6965725 présents ; fichiers créés et modifiés présents.
