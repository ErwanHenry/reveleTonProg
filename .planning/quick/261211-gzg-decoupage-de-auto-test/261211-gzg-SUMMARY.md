---
phase: quick-261211-gzg
plan: 01
status: complete
subsystem: tests
tags: [tests, ci-local, node-test, parallelisme]
requires:
  - quick-261211-g6z (tests/helpers/passage-auto.ts, PR #47)
provides:
  - tests/helpers/preparation-auto.ts (helpers de la préparation, enregistrerGardeDepot qui délègue à passage-auto.ts)
  - quatre fichiers tests/veille/auto-*.test.ts lancés en parallèle par node --test
affects:
  - étape test de ci:local (queue raccourcie)
tech-stack:
  added: []
  patterns:
    - module d'aide qui réutilise les constantes et la garde de passage-auto.ts sans copie
key-files:
  created:
    - tests/helpers/preparation-auto.ts
    - tests/veille/auto-arrets-et-ci.test.ts
    - tests/veille/auto-identites.test.ts
    - tests/veille/auto-desistements-commit.test.ts
    - tests/veille/auto-perimetre.test.ts
  modified:
    - tests/helpers/passage-auto.ts (commentaire d'en-tête seulement)
  deleted:
    - tests/veille/auto.test.ts
decisions:
  - "auto.test.ts découpé en 4 fichiers selon la répartition du plan, sans écart de répartition"
  - "auto-secrets.test.ts non découpé : 51,7 s seul, sous le seuil d'environ 100 s"
requirements-completed: [QUICK-261211-GZG]
metrics:
  completed: 2026-12-11
  tests_avant: 84
  tests_apres: 84
---

# Quick 261211-gzg : découpage de auto.test.ts

`tests/veille/auto.test.ts` (84 tests, 559 s seul, un seul processus) est remplacé par quatre fichiers de 119 à 180 s lancés seuls, avec un module d'aide `tests/helpers/preparation-auto.ts` qui importe de passage-auto.ts les constantes identiques ; mêmes 84 tests, même liste de chemins « describe > it », 0 échec.

## Réalisation

- Script de découpe hors dépôt (`$TMPDIR/rtp-103/decoupe-auto.py`) : plages de lignes exactes de `785ac67:tests/veille/auto.test.ts`, assertions d'ancrage (995 lignes, en-têtes des 7 describe, l.567, l.569, l.685).
- `preparation-auto.ts` : `TEXTES` (3 URL), `nouvelle(surcharge)`, `fictive`, `changerStatut`, `dernierStatut`, `relecturesStatut`, `ligneTable`, `DETAIL`, `CIT_DETAIL`, `URL_D`, `desistement`, `motif`, `monde` (sans Telegram), `nomsAppels`, `sansWorktreeNiCommit`, `arret` ; `type Ligne` et `mondes` privés. `git`, `URL_S`, `URL_C`, `texte`, `CONFIRME` importés de passage-auto.ts (aucune copie).
- Multiensemble des lignes : les lignes non vides des 4 fichiers (après `enregistrerGardeDepot();`) plus le corps du helper sans `export ` égalent celles de l'ancien fichier (l.24-995 hors l.24-36, l.38 et l.106-113), à deux lignes près (en-tête et `});` du d4 scindé) et à la nouvelle fonction `enregistrerGardeDepot` près : contrôle réussi.

## 1. Durées par describe (lancé seul, même Mac)

| # | Describe | Tests | Avant (s) | Après (s) | Fichier cible |
|---|----------|-------|-----------|-----------|---------------|
| 1 | préparation : arrêts avant tout calcul coûteux | 13 | 48,0 | 55,1 | arrets-et-ci |
| 2 | préparation : identités, sources et vérification par deux agents | 17 | 107,8 | 106,8 | identites |
| 3 | désistements et entrées sans arrêt (décision d’Erwan du 2026-12-01) | 11 | 72,8 | 76,7 | desistements-commit |
| 4 A | préparation : écriture, garde de périmètre, commit et ci:local (l.440-567) | 8 | 52,2 (somme des tests) | 49,2 | desistements-commit |
| 4 B | préparation : écriture, garde de périmètre, commit et ci:local (l.569-684) | 15 | 119,5 (somme des tests) | 126,8 | perimetre |
| 5 | sources longues (quick 261203-0kr) | 5 | 41,7 | 42,2 | arrets-et-ci |
| 6 | ci:local : délai et nouvel essai (quick 261203-0kr) | 12 | 65,8 | 65,2 | arrets-et-ci |
| 7 | verrou de ci:local (WR-08) | 3 | 0,06 | 0,06 | arrets-et-ci |

Avant, d4 entier : 171,7 s.

## 2. Par fichier

| Fichier | ℹ tests | ℹ suites | ℹ duration_ms | exit |
|---------|---------|----------|---------------|------|
| AVANT tests/veille/auto.test.ts | 84 | 8 | 559372 | 0 |
| auto-arrets-et-ci | 33 | 5 | 179638 | 0 |
| auto-desistements-commit | 19 | 2 | 140057 | 0 |
| auto-perimetre | 15 | 1 | 138127 | 0 |
| auto-identites | 17 | 1 | 118678 | 0 |
| Somme après | 84 | 9 | 576500 | |
| auto-secrets (seul, non découpé) | 4 | 1 | 51741 | 0 |

Moyenne des quatre : 144,1 s ; plus gros (auto-arrets-et-ci) : 179,6 s, soit 1,25 fois la moyenne (critère 1,3 respecté ; attendu 1,15). Chacun reste sous environ 180 s, de justesse pour auto-arrets-et-ci (d1 a pris 7 s de plus qu'avant). `ℹ suites` passe de 8 à 9 : d4 apparaît deux fois, attendu.

auto-secrets.test.ts : 51,7 s seul (tests : 0,002 ; 26,1 ; 7,9 ; 14,4 s), sous le seuil d'environ 100 s : non découpé.

## 3. Preuve d'égalité

```bash
L=$TMPDIR/rtp-103
avant_n=$(grep -E '^ℹ tests ' $L/avant-auto.log | awk '{print $3}')
apres_n=$(cat $L/gzg-apres-auto-*.log | grep -E '^ℹ tests ' | awk '{s+=$3} END {print s}')
echo "avant=$avant_n apres=$apres_n"; test "$avant_n" = "$apres_n"
LC_ALL=C awk -f $L/noms.awk $L/avant-auto.log | LC_ALL=C sort > $L/gzg-noms-avant.txt
for f in $L/gzg-apres-auto-*.log; do LC_ALL=C awk -f $L/noms.awk "$f"; done | LC_ALL=C sort > $L/gzg-noms-apres.txt
wc -l $L/gzg-noms-avant.txt $L/gzg-noms-apres.txt; diff $L/gzg-noms-avant.txt $L/gzg-noms-apres.txt && echo "LISTES IDENTIQUES"
grep -hE '^ℹ (fail|cancelled) ' $L/gzg-apres-auto-*.log
```

Résultat : `avant=84 apres=84` ; `wc -l` 84 et 84 ; diff vide, **LISTES IDENTIQUES** ; 4 fois `ℹ fail 0`, 4 fois `ℹ cancelled 0`, 4 fois `exit=0` ; auto-secrets : fail 0, exit=0.

`npm run check` (une seule fois, seul, 404 fichiers) : 0 erreur, 0 avertissement. Il a relevé en indices 4 imports inutilisés dans les nouveaux fichiers (voir écart 2), retirés ensuite ; les 3 autres indices existaient avant ce quick.

## 4. Dépendances d'état et garde du dépôt réel

Aucun état de module n'est lu d'un describe à l'autre (contrairement à la Map `vues` d'auto-passage) : `mondes` ne sert qu'au nettoyage, `creerSecondeVersion` n'est appelé que par d1 (il le suit dans auto-arrets-et-ci), les états locaux restent dans leur describe. Garde : `enregistrerGardeDepot()` de preparation-auto.ts appelle celui de passage-auto.ts (before : relevé ; after : assertion « le dépôt réel est inchangé par les tests »), puis enregistre un `after` qui détruit ses propres mondes ; les hooks `after` s'exécutent dans l'ordre d'enregistrement, donc assertion puis destruction comme avant.

## 5. Durée attendue de l'étape test (hypothèse, non mesurée)

- k = 5,13 (facteur de contention établi en g6z sur e222be8).
- Queue d'auto.test.ts avant : 5,13 × 559 s = 2868 s (47,8 min).
- Après : plus gros lot auto-arrets-et-ci 5,13 × 179,6 s = 921 s (15,4 min) ; auto-passage-codes (160 s seul) 821 s ; auto-secrets 5,13 × 51,7 = 265 s.
- Nouvelle queue des fichiers de l'automate : environ 15 min. L'étape entière dépend alors des autres fichiers de la suite ; avec la formule de g6z (4499 s moins 3514 s, plus la part redistribuée sur 7 emplacements), environ 25 min.
- Seule une vraie exécution de `ci:local` par l'orchestrateur confirmera ces chiffres (non lancée ici).

## 6. Lenteurs

Tests plus de 2 fois plus lents qu'avant : exactement les premiers tests de trois fichiers, qui portent la construction du gabarit de monde-auto.ts (environ 9 à 11 s), attendu :

- identites, « nom ambigu : identite_ambigue, aucun agent appelé » : 4,1 s avant, 12,8 s après.
- desistements-commit, « désistement, accord des deux agents sur ralliement… » : 6,5 s avant, 15,1 s après.
- perimetre, « délais de production inchangés ; le gabarit du monde simulé coupe la maintenance automatique de git » : 1,5 s avant, 10,5 s après.

Aucun autre test ne ralentit de plus de 2 fois.

## 7. Références

`git grep` hors .planning : seule `tests/scripts/ci-local.test.ts:610` cite encore `tests/veille/auto.test.ts`, comme chemin d'exemple dans une sortie de test fabriquée (jamais ouvert, seul `resultat === 'echec'` est vérifié) : laissée telle quelle. Les en-têtes des 4 nouveaux fichiers et de preparation-auto.ts disent aussi « Découpé de auto.test.ts » (provenance, texte imposé par le plan). En-tête de passage-auto.ts complété (commentaire seulement, aucune ligne de code changée). Pièces historiques de `.planning` laissées.

## 8. Écarts au plan

1. **Contrôle de références de la tâche 2** : sa commande `git grep` attrape aussi les commentaires de provenance « Découpé de auto.test.ts » que le plan impose lui-même en tâche 1 (4 fichiers et preparation-auto.ts). Ce ne sont pas des renvois vivants : laissés, la seule référence à un chemin reste ci-local.test.ts:610.
2. **Imports inutilisés après la mesure** : le script de découpe a gardé `texte` (clé de propriété `texte:` seulement) dans 3 fichiers et `DETAIL` (présent seulement dans l'expression régulière `/STATUT-DETAIL-SENTINELLE/`) dans auto-identites ; `imports.mjs` ne les voyait pas, `astro check` les a signalés en indices (6133). Retirés au commit 0f61aeb, après la mesure. Retrait sûr (TypeScript confirme que ces liaisons ne sont jamais lues) ; les fichiers n'ont pas été relancés et `npm run check` n'a pas été relancé, pour tenir la règle « une seule fois ».
3. Constantes importées de passage-auto.ts par le helper : `CONFIRME`, `URL_C`, `URL_S`, `git`, `texte` (et la garde), comme prévu ; `PHRASE` et `NOMS_PAGE` sont importés par les fichiers de test qui les utilisent.

## Commits

- 982e243 : test(quick-261211-gzg): découpe auto.test.ts en quatre fichiers et un module d'aide de la préparation
- 20346c7 : test(quick-261211-gzg): en-tête de passage-auto.ts et références au découpage de auto.test.ts
- 0f61aeb : test(quick-261211-gzg): retire trois imports inutilisés relevés par astro check
- commit du présent SUMMARY : docs(quick-261211-gzg)

## Self-Check: PASSED

Fichiers créés présents, ancien fichier supprimé, commits présents, preuve d'égalité obtenue.
