---
phase: quick-261204-rcu-abandon-de-l-import-manuel
plan: 01
status: complete
requirements: [IMP-03, AUTO-02]
commits: [7b96886, 022b949, 3c44ecc]
completed: 2026-12-04
---

# Quick 261204-rcu : abandon de l'import manuel de décembre

Décision d'Erwan du 2026-12-04 : « Drop the manual import ». La retenue de l'automate (10 au 15 décembre 2026) et le gel d'import (13 au 15 décembre 2026) sont supprimés. Seuls les gels des scrutins de `scripts/garde-gel.ts` arrêtent encore l'automate, `deploy:auto` et `npm run veille -- preparer`.

## Commits

- 7b96886 fix(auto) : `gel-auto.ts` réduit à `decisionGel` (plus de `GEL_AUTO`), `GEL_IMPORT` retiré de `preparer.ts`, textes de `deploiement/auto.ts`, tests `auto.test.ts` (bloc « gel de l'automate », `EN_GEL` au 2027-04-18), `preparer.test.ts`, `auto-passage.test.ts`.
- 022b949 docs(runbook) : section renommée « Import de décembre (remplacé par l'automate) », « Gel d'import » supprimée, D-04, réponse n° 1, veille, codes mis à jour ; amendement d'ADR-065 du 2026-12-04 ; `tests/repo/docs.test.ts` adapté.
- 3c44ecc docs(roadmap) : phase 10 cochée et close, 10-05 et 10-06 remplacés, Piste 0 caduque, IMP-03 et AUTO-02, `10-CLOSURE.md`.

## Vérifications légères lancées (TZ=Europe/Paris, Node 24, concurrence 1)

- `tests/veille/preparer.test.ts` : 16/16.
- `tests/deploiement/auto.test.ts`, bloc « gel de l'automate » seul : 3/3.
- `tests/repo/deploiement-local.test.ts` : 20/20.
- `tests/repo/docs.test.ts` : 131/131.
- Greps du plan : plus de `GEL_AUTO`/`GEL_IMPORT` dans `scripts` et `tests` ; `scripts/garde-gel.ts`, `scripts/lib/veille/auto.ts`, `scripts/lib/deploiement/gardes.ts`, `src/` et `.planning/STATE.md` inchangés ; comptes de tirets inchangés (RUNBOOK 2, ARCHITECTURE 4, docs.test.ts 14, ROADMAP 84, CLOSURE 0).

## Écrit mais NON lancé (suites lourdes, réservées à l'orchestrateur)

- `tests/veille/auto-passage.test.ts` : 5 instants de gel déplacés du 2026-12-12 au 2027-04-18 (+02:00), test de gel renommé, nouveau test « marqueur présent le 2026-12-12 : plus de retenue de décembre (décision du 2026-12-04), publié ».
- `tests/deploiement/auto.test.ts` hors bloc « gel de l'automate » : `EN_GEL` passe au 2027-04-18T12:00+02:00 (tests code 7, gel au départ, pendant la préparation, avant activer, CR-01).

À lancer après le feu vert, dans l'ordre : `tests/deploiement/auto.test.ts` (entier), `tests/veille/auto-passage.test.ts`, `tests/veille/auto*.test.ts`, `npm run check` (disparition de `GEL_AUTO`/`GEL_IMPORT`, imports inutilisés), `npm test`, puis `ci:local` si utile.

## Écarts

- Hors plan, mineur : retrait de deux imports devenus inutilisés dans `tests/repo/docs.test.ts` (`spawnSync`, `os`: deux imports) après suppression du test WR-06, pour ne pas casser un `tsc` strict. Le test passe toujours.
- Pas d'autre écart : le plan a été suivi tel quel.

## Self-Check: PASSED

Commits 7b96886, 022b949, 3c44ecc présents ; `10-CLOSURE.md` présent.
