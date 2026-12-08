---
quick_id: 261208-gbf
status: complete
date: 2026-12-08
commits: [b5e343b, adaf85a, 55db238]
---

# Résumé

Les statuts que l'automate a laissés en brouillon (refus des deux agents) sont désormais retentés par les deux mêmes agents, quand le jeu n'a rien à faire, en mode publication, après la mise en ligne de main. Un brouillon écrit ou touché par un humain n'est jamais revu. Aucune donnée réelle modifiée : le cas réel sera repris par l'automate après fusion.

## Choix (plan M-1 à M-10)

- **M-1 marqueur** : `git blame --root --porcelain` sur le bloc du statut retenu ; la ligne `statut_relecture: brouillon` vient d'un commit `automate@exemple.invalid` au sujet `import(statuts): mise à jour autonome`, chaque autre ligne de ce commit ou d'un ancêtre. Fail-closed. Le commit d'import est construit depuis `IDENTITE_AUTOMATE` et `SUJET_IMPORT_AUTO` (texte identique).
- **M-2** : octets amont de la veille (empreinte revérifiée), même code, même URL (`urlAmont`), même date de source ; même question que l'étape (7).
- **M-3** : `reprisesBrouillons` dans etat-auto.json, clé (fiche, code, date), 3 tentatives, 1 par passage, 3 statuts par passage ; arrêt définitif après confirmation : épuisé.
- **M-4** : `--reprendre` remet `reprisesBrouillons` à `[]`.
- **M-5** : réserve `statut_non_relu (reprise_epuisee)`, code d'issue `reprise_epuisee` (toujours annoncé, sortie 0).
- **M-6** : `sansJeu` devenu asynchrone, aux deux points (jeu absent ou traité, `rien_a_faire`).
- **M-7** : pré-examen sans coût sur le worktree tel quel ; aucun candidat : ni fetch ni `deploy-auto etat` de plus.
- **M-8** : à blanc, une ligne de journal seulement.
- **M-9** : `relireParAgent`, sortie des thèmes, validation de production, `verifierPerimetreReprise`, commit `SUJET_REPRISE`, `ci:local`, puis `publierCommit` (fin de l'étape 9 extraite, partagée avec le jeu).
- **M-10** : rapport local `rapports-auto/<date>-reprise-<HHMMSS>.md`.

## Fichiers

Nouveaux : `scripts/lib/veille/reprise-brouillons.ts`, `tests/veille/reprise-brouillons.test.ts`.
Modifiés : `auto.ts`, `etat-auto.ts`, `perimetre-ecriture.ts` (`verifierPerimetre` inchangée), `reserves-auto.ts`, `codes-auto.ts`, `alertes-auto.ts`, `tests/helpers/monde-auto.ts` (`auteur` optionnel), tests associés, `docs/RUNBOOK.md` (sous-section « Reprise des brouillons », lignes des tableaux, renvoi dans Pannes ; 2 tirets, inchangé).

## Écarts

- `BrouillonAuto` porte un champ `dateSource` (`date_publication ?? date`), pour comparer à la date de source amont comme `sourceDe` sans modifier rapport-import.ts. La cohérence M-2 exige aussi le même code (plus prudent).
- `lireBlame` rend `lignes: { sha, texte }[]` (pas `string[]`) ; la copie de travail doit être identique à HEAD sur le bloc, sinon `blame_illisible`.
- Une ligne du bloc réécrite par un commit postérieur, même de l'automate, écarte le statut (`modifie_apres`), conforme à M-1 ; testé.
- Un refus du premier agent arrête la vérification (le second n'est pas appelé) : le test des trois refus compte au moins un appel par passage, pas deux.
- Recensement de référence : un délai git dépassé donne `controle_inacheve` (transitoire) au lieu d'écarter les fiches.
- Trois commits (un par tâche) au lieu d'un seul, selon la consigne de l'orchestrateur.

## Tests lancés (un fichier à la fois, Node 24)

- `tests/veille/reprise-brouillons.test.ts` : 14/14.
- `tests/veille/etat-auto.test.ts` : 14/14.
- `tests/veille/perimetre-ecriture.test.ts` : 61/61 (attentes existantes inchangées).
- `tests/veille/reserves-auto.test.ts` : 10/10 ; `tests/veille/alertes-auto.test.ts` : 16/16.
- `tests/veille/auto-passage.test.ts`, filtré « reprise des brouillons » : 7/7 (après correction du compte d'appels du cas des trois refus) ; « jeu sans rien à faire|marqueur présent, hors gel » : 2/2 ; « ni ping Healthchecks|résultats de deploy:auto » : 2/2.
- `tests/repo/docs.test.ts` : 132/132.
- `npm run check` (une fois) : 1 erreur de typage dans un test (paramètre par défaut typé par la constante littérale), corrigée ensuite par une annotation ; non relancé, laissé à la CI.

## Laissé à la CI GitHub

`tests/veille/auto.test.ts`, `auto-passage.test.ts` complet, `npm test`, e2e, build, `npm run check` final.

Rien de réel modifié : `src/content`, `relecture`, `data`, `archives` propres ; aucun passage réel, aucun accès à `~/.cache/rtp` ni `~/.config/rtp`.
