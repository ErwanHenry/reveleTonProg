---
phase: quick-261203-0kr-sources-longues-et-delai-ci
plan: 01
status: complete
subsystem: veille / automate des statuts
tags: [veille, agent, ci-local, automate]
requirements: [AUTO-01, AUTO-02]
key-files:
  created: []
  modified:
    - scripts/lib/veille/sources-texte.ts
    - scripts/lib/veille/agent-claude.ts
    - scripts/lib/veille/auto.ts
    - scripts/lib/veille/codes-auto.ts
    - scripts/lib/veille/alertes-auto.ts
    - tests/helpers/monde-auto.ts
    - tests/veille/sources-texte.test.ts
    - tests/veille/agent-claude.test.ts
    - tests/veille/auto.test.ts
    - tests/veille/auto-passage.test.ts
    - tests/veille/alertes-auto.test.ts
    - tests/repo/docs.test.ts
    - docs/RUNBOOK.md
decisions:
  - "Texte entier des sources gardé (plafond mémoire 2 000 000), contrôles du nom et des citations sur le texte complet, extraits autour du nom pour le prompt seulement"
  - "ci:local lancé par d.lancer en groupe isolé ; délai dépassé jamais ci_rouge : un nouvel essai (75 puis 90 min), puis ci_inachevee transitoire"
completed: 2026-12-03
---

# Quick 261203-0kr : sources longues et délai de ci:local

Deux défauts du premier passage réel corrigés : les pages longues sont lues autour de chaque mention du nom (contrôles sur la page entière), et un délai dépassé de ci:local donne un nouvel essai unique puis un arrêt transitoire `ci_inachevee`, jamais `ci_rouge`.

## Commits

| Tâche | Commit | Message |
|---|---|---|
| 1 | d26dc1b | fix(veille): extraits autour du nom et contrôles sur le texte complet des sources longues |
| 2 | a0566ae | fix(veille): noms de famille pour le motif et le programme, citation refusée au rapport local |
| 3 | 9c721d6 | fix(veille): délai de ci:local jamais rouge, nouvel essai unique puis arrêt transitoire ci_inachevee |

## Ce qui a été fait

- `recupererTexte` ne coupe plus à 30 000 caractères (`TEXTE_SOURCE_MAX = 2_000_000`).
- `positionsNom` (pliage qui garde les index, regex linéaire), `nomDansTexte` réécrit dessus, `extraitsAutourDuNom` (fenêtres 1 500/3 500, 750/1 750, 300/700, jamais au-delà du budget), `assemblerSources(textes, noms)` avec `complets`.
- `verifierAvecDeuxAgents` et `classerMotifAvecDeuxAgents` : citations et `nom_absent` sur le texte complet ; `citation` portée par un échec `citation_introuvable`, écrite au rapport local seulement.
- Guillemets et points de suspension unifiés dans la comparaison des citations.
- auto.ts : `nomFamille` aux étapes (7 bis) et (10) ; `DELAI_CI_MS`, `DELAI_CI_REESSAI_MS`, `lancementCiLocal`, `issueCiLocal`, nouvel essai unique sur un worktree remis sur le commit exact, verrou partagé jamais supprimé.
- Code `ci_inachevee` (arrêt, transitoire), libellé d'alerte, RUNBOOK (statut, codes, pannes), monde simulé (`ciLocal` en liste, faux ci:local dans `lancer`, garde dans `executer`).

## Vérifications

- Tâche 1 : `agent-claude.test.ts` et `sources-texte.test.ts` : 75/75.
- Ensemble ciblé `tests/veille/*.test.ts tests/repo/docs.test.ts tests/repo/import-personnes-fictives.test.ts tests/repo/yaml-plafonne.test.ts tests/repo/auto-statique.test.ts tests/repo/hote-en-dur.test.ts tests/scripts/*.test.ts` : 864/864.
- `tsc --noEmit` sans erreur ; `npm run check` : 0 erreur, 0 avertissement.
- Contrat avec de vrais processus : le petit-enfant (qui ignore SIGTERM) d'un faux ci-local est tué avec le groupe ; aucun processus restant (`pgrep`).
- `npm test` complet non lancé ici (fait par l'orchestrateur, consigne).

## Deviations from Plan

1. **[Prudence] NFC avant la neutralisation des bornes** dans `assemblerSources` (le plan disait neutraliser puis NFC) : un texte NFD pourrait former une borne `données_non_fiables` après composition ; NFC d'abord l'empêche. Le prompt reneutralise de toute façon.
2. **[Prudence] `nom_absent` reste propre au statut** : `nomFamille` d'une question de programme ne sert qu'à choisir les extraits, sans nouveau refus (comportement inchangé du constat).
3. **[Personnes réelles] Tests de `positionsNom`** écrits avec des noms fictifs (Jeanne Duval, Hélène Exemple) au lieu de l'exemple Massard du plan (règle : pas de personne réelle dans les nouveaux tests).
4. **[Test plus fort] Contrat processus réels** : le petit-enfant ignore SIGTERM, pour prouver le SIGKILL du groupe (sinon le SIGTERM de groupe le tuait seul).
5. **Tests ajoutés en plus du plan** : motif et constat de programme où seul le nom de famille figure près du passage (rouge avant le branchement de `nomFamille`).
6. **[Rule 1] Correction d'un test de la tâche 2** dans le commit de la tâche 3 : `texteAlerteAuto` appelé avec `code: 'pret'` (hors `CodeAuto`, refusé par tsc), remplacé par `pret_a_blanc`.
7. La première exécution des tests de la tâche 2 a eu un seul échec, le garde « dépôt réel inchangé », dû à mes éditions de la tâche 3 pendant la course ; les 206 autres tests étaient verts, et la course finale de 864 tests est verte.

## Known Stubs

Aucun.

## Self-Check: PASSED

Commits d26dc1b, a0566ae, 9c721d6 présents ; fichiers modifiés présents.
