---
phase: quick-261211-g6z
plan: 01
status: complete
subsystem: tests
tags: [tests, ci-local, node-test, parallelisme]
requires: []
provides:
  - tests/helpers/passage-auto.ts (helpers partagés du passage complet de l'automate, enregistrerGardeDepot)
  - cinq fichiers tests/veille/auto-passage-*.test.ts lancés en parallèle par node --test
affects:
  - étape test de ci:local (queue raccourcie)
tech-stack:
  added: []
  patterns:
    - module d'aide de test à état par processus, garde du dépôt réel enregistrée par fichier
key-files:
  created:
    - tests/helpers/passage-auto.ts
    - tests/veille/auto-passage-codes.test.ts
    - tests/veille/auto-passage-publication.test.ts
    - tests/veille/auto-passage-mise-en-ligne.test.ts
    - tests/veille/auto-passage-reprises.test.ts
    - tests/veille/auto-passage-revue-mesures.test.ts
  modified: []
  deleted:
    - tests/veille/auto-passage.test.ts
decisions:
  - "auto-passage.test.ts découpé en 5 fichiers selon la répartition du plan, sans écart"
  - "auto.test.ts non découpé : 559 s seul, sous le seuil de 900 s du plan ; il devient le plus long fichier de la suite (à surveiller)"
requirements-completed: [QUICK-261211-G6Z]
metrics:
  completed: 2026-12-11
  tests_avant: 77
  tests_apres: 77
---

# Quick 261211-g6z : découpage de auto-passage.test.ts

`tests/veille/auto-passage.test.ts` (77 tests, 685 s lancé seul, un seul processus) est remplacé par cinq fichiers de 102 à 160 s lancés seuls, que `node --test` exécute en parallèle, avec un module d'aide `tests/helpers/passage-auto.ts` ; mêmes 77 tests, même liste de chemins « describe > it », 0 échec.

## Réalisation

- Les helpers de module (l.29-144, `semerPousse`, `parent`, `journalEnLigneApres`, `serveur`) et les constantes du describe 9 (`lancementsCi`, `PAGE`, `avancerMain`, `auPremierCi`) sont déplacés à l'identique dans `tests/helpers/passage-auto.ts` et exportés ; `mondes` reste privé. Le bloc `before`/`after` devient `enregistrerGardeDepot()`, même assertion, même message, même ordre.
- Les describe sont recopiés par un script de découpe (hors dépôt) qui prend les lignes exactes de bd2b96c. Contrôle : le multiensemble des lignes non vides des cinq fichiers (après `enregistrerGardeDepot();`) égale celui de l'ancien fichier, à quatre lignes près (deux en-têtes de describe et deux `});` des describe scindés d1 et d9).
- Imports par fichier : seulement ceux utilisés (contrôle `imports.mjs` : 0 inutilisé ; `astro check` : 0 erreur).
- Le describe « table des codes après commit et garde-fous du code » est le dernier du fichier `auto-passage-codes.test.ts`, qui contient toutes les sources des 12 codes (d1 morceau A, d3, d8, d9 morceau A) : le test « chaque code possible après le commit a donné une alerte au libellé fixe » passe.

## 1. Durées par describe (lancé seul, même Mac)

| # | Describe | Tests | Avant (s) | Après (s) | Fichier cible |
|---|----------|-------|-----------|-----------|---------------|
| 1 | passage : interrupteur, à blanc, publication | 9 | 128,6 | 54,9 (A, 2 tests) + 73,1 (B, 7 tests) | codes (A), publication (B) |
| 2 | passage : verrou, boîte d'envoi, répétitions | 4 | 26,6 | 21,4 | publication |
| 3 | déploiement : retenue, reprise, état pousse_non_deploye | 12 | 50,6 | 43,3 | codes |
| 4 | intention de poussée et état sous verrou (WR-09) | 5 | 38,7 | 43,6 | revue-mesures |
| 5 | --reprendre fait retraiter le jeu courant (CR-02) | 3 | 35,5 | 46,2 | reprises |
| 6 | désistement sans arrêt (décision d’Erwan du 2026-12-01) | 1 | 12,3 | 20,9 | mise-en-ligne |
| 7 | contrat de la ligne resultat= de deploy:auto (CR-01) | 5 | 9,3 | 7,5 | mise-en-ligne |
| 8 | ci:local : délai dépassé et nouvel essai (quick 261203-0kr) | 3 | 41,3 | 36,6 | codes |
| 9 | mise en ligne de main par l'automate (quick 261203-ch6) | 9 | 115,5 | 9,6 (A, 1 test) + 90,9 (B, 8 tests) | codes (A), mise-en-ligne (B) |
| 10 | table des codes après commit et garde-fous du code | 3 | 0,005 | 0,002 | codes (dernier) |
| 11 | ci:local sortie 3 (quick 261203-jlz) | 4 | 48,6 | 41,2 | reprises |
| 12 | sous-commande de la préparation tuée par son délai (quick 261203-jlz) | 1 | 16,1 | 16,4 | mise-en-ligne |
| 13 | reprise des brouillons de l’automate (quick 261208-gbf) | 7 | 44,0 | 44,4 | reprises |
| 14 | revue des mesures par les agents (quick 261211-3o6) | 8 | 63,4 | 57,5 | revue-mesures |

Le premier describe de chaque fichier porte en plus la construction du gabarit de `monde-auto.ts` (une fois par processus), d'où d6 (premier de mise-en-ligne) à 20,9 s contre 12,3 s et d1 A plus lourd que prévu (54,9 s contre 45,3 s). Aucun test n'est plus de 2 fois plus lent qu'avant (le plus grand rapport est d6, 1,7).

## 2. Par fichier

| Fichier | ℹ tests | ℹ duration_ms | Mur (s) | exit |
|---------|---------|---------------|---------|------|
| AVANT tests/veille/auto-passage.test.ts | 77 | 685397 | 685 | 0 |
| AVANT tests/veille/auto.test.ts (non découpé) | 84 | 559372 | 559 | 0 |
| auto-passage-codes | 22 | 159828 | 160 | 0 |
| auto-passage-mise-en-ligne | 16 | 148035 | 148 | 0 |
| auto-passage-reprises | 14 | 142020 | 142 | 0 |
| auto-passage-revue-mesures | 14 | 110833 | 111 | 0 |
| auto-passage-publication | 11 | 102035 | 102 | 0 |
| Somme après | 77 | 662751 | 663 | |

Moyenne des lots : 132,5 s ; plus gros lot : 159,8 s, soit 1,21 fois la moyenne (critère : au plus 1,5).

## 3. Preuve d'égalité

Commandes exactes du plan (logs dans `$TMPDIR/rtp-103/`, chaque fichier lancé seul par `mesure-apres.sh`, l'un après l'autre, après `avant.fini`) :

```bash
L=$TMPDIR/rtp-103
avant_n=$(grep -E '^ℹ tests ' $L/avant-auto-passage.log | awk '{print $3}')
apres_n=$(cat $L/apres-auto-passage-*.log | grep -E '^ℹ tests ' | awk '{s+=$3} END {print s}')
echo "avant=$avant_n apres=$apres_n"; test "$avant_n" = "$apres_n"
LC_ALL=C awk -f $L/noms.awk $L/avant-auto-passage.log | LC_ALL=C sort > $L/noms-avant.txt
for f in $L/apres-auto-passage-*.log; do LC_ALL=C awk -f $L/noms.awk "$f"; done | LC_ALL=C sort > $L/noms-apres.txt
wc -l $L/noms-avant.txt $L/noms-apres.txt; diff $L/noms-avant.txt $L/noms-apres.txt && echo "LISTES IDENTIQUES"
grep -hE '^ℹ (fail|cancelled) ' $L/apres-auto-passage-*.log
```

Résultat :

- `avant=77 apres=77`
- `wc -l` : 77 et 77 (égal à `avant_n` : extraction cohérente)
- diff vide : **LISTES IDENTIQUES**
- 5 fois `ℹ fail 0`, 5 fois `ℹ cancelled 0`, 5 fois `exit=0`
- `npm run check` (astro check, 400 fichiers) : 0 erreur, 0 avertissement bloquant, 3 indices préexistants hors de ce quick (scripts/lib/deploiement/auto.ts, tests/deploiement/auto.test.ts, tests/repo/installer-serveur.test.ts)

## 4. Concurrence et mémoire

`node --test` lance les FICHIERS en parallèle, avec `--test-concurrency` par défaut égal à `os.availableParallelism() - 1`, soit 7 sur ce Mac (8 cœurs, 16 Go) ; les tests d'un même fichier restent en série. Avec 4 à 5 fichiers lourds simultanés, chaque processus de test tient environ 0,3 Go plus un sous-processus node transitoire (import, validate) de 0,1 à 0,2 Go, soit 2 à 3 Go au total : raisonnable. Ne pas dépasser 6 fichiers lourds simultanés. Aucun changement de package.json ni de `--test-concurrency`.

## 5. Durée attendue de l'étape test (hypothèse, non mesurée)

- Facteur de contention k = 3514 s (auto-passage dans la suite complète sur e222be8) / 685 s (seul) = 5,13.
- Queue d'auto-passage attendue = k × 159,8 s = 819 s (13,7 min).
- Formule du plan : max(819 s, 4499 s moins 3514 s plus 3514 s / 7) = max(819, 985 + 502) = 1487 s, environ 25 min.
- Réserve importante : `tests/veille/auto.test.ts` (559 s seul) devient le plus long fichier. Avec le même k, il durerait environ 5,13 × 559 = 2868 s dans la suite. L'étape attendue est donc plutôt de l'ordre de **48 min**, sous la limite de 75 min mais avec auto.test.ts comme nouvelle queue.
- Seule une vraie exécution de `ci:local` par l'orchestrateur confirmera ce chiffre (non lancée ici, interdit par le plan).

## 6. Lenteurs

Aucune lenteur évidemment réparable : la copie du gabarit prend moins de 2 s, la préparation réelle (import-datagouv, ids, validate en sous-processus) est voulue par le monde simulé, aucun sommeil ni pause Telegram dans ces tests. Aucun test après n'est plus de 2 fois plus lent que avant.

## 7. Références

Aucun fichier vivant (tests, docs, scripts, .github) ne nommait `auto-passage.test.ts` (vérifié par grep). Pièces historiques de `.planning` laissées telles quelles : PLAN et SUMMARY de quicks passés, `10.3-VALIDATION.md`, `10.3-VERIFICATION.md`, `10.3-REVIEW.md`, `10.3-09-PLAN.md`.

## 8. Écarts au plan

1. **auto.test.ts non découpé, mais son rang contredit la justification prévue.** Mesure avant : 559 372 ms seul, sous le seuil de 900 000 ms, donc pas de découpage (règle du plan). La raison prévue par le plan (« sa part de la queue devient inférieure à celle du plus gros lot, ou comparable ») ne tient pas : 559 s contre 160 s pour le plus gros lot d'auto-passage. Il devient le plus long fichier de l'étape (environ 48 min estimées en suite complète, sous 75 min). Option prudente retenue : appliquer le seuil et le signaler ; si la marge ne suffit pas, un quick suivant pourra le découper avec son propre module `tests/helpers/preparation-auto.ts`.
2. **Import `AppelMonde` ajouté au helper** (absent de la liste du plan) : nécessaire au type de `lancementsCi` (`AppelMonde[]`) déplacé.
3. **Sources de `main_en_ligne`** : le test de la l.817 (d9 morceau B) note aussi `main_en_ligne` dans l'ancien fichier, contrairement à ce que dit le plan ; sans effet, le test de la l.845 (morceau A) reste dans le fichier des codes et suffit.
4. `lancementsCi` n'est importé que par les fichiers qui portent un morceau de d9 (codes, mise-en-ligne) ; les autres describe gardent leur définition locale.

## Commits

- 13a956b : test(quick-261211-g6z): découpe auto-passage.test.ts en cinq fichiers et un module d'aide partagé
- commit du présent SUMMARY : docs(quick-261211-g6z)

## Self-Check: PASSED

Fichiers créés présents, ancien fichier supprimé, commit 13a956b présent, preuve d'égalité obtenue.
