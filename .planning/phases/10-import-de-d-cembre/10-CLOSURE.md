# Phase 10 : clôture (2026-12-04)

## Décision

Le 2026-12-04, Erwan a décidé, ses mots : « Drop the manual import ». L'import à la main de décembre est remplacé par l'automate de mise à jour autonome des statuts (phase 10.3).

## Ce qui est clos

- 10-01 à 10-04 : exécutés.
- 10-05 (import réel sur `import/statuts-2026-12`) : remplacé par l'automate de la phase 10.3, non exécuté.
- 10-06 (relecture, fusion, déploiement approuvé, relevé du gel) : remplacé par l'automate de la phase 10.3, non exécuté.
- Les plans 10-05 et 10-06 restent en place pour l'historique.

## Retiré par le quick 261204-rcu

- La retenue de l'automate du 10 au 15 décembre 2026 (`GEL_AUTO` de `scripts/lib/deploiement/gel-auto.ts`).
- Le gel d'import du 13 au 15 décembre 2026 (`GEL_IMPORT` de `scripts/lib/veille/preparer.ts`).
- La section RUNBOOK « Gel d'import ».
- La procédure RUNBOOK est renommée « Import de décembre (remplacé par l'automate) » ; ADR-065 est amendé.

## Ce qui ne change pas

Les gels des scrutins de `scripts/garde-gel.ts` (17 au 19 avril et 1er au 3 mai 2027), appliqués à l'identique par l'automate, `deploy:auto` et `deploy:local`.

## Exigences

IMP-03 est remplacée par AUTO-01 à AUTO-04 (phase 10.3).

## Renvoi

`10-CONTEXT.md` reste l'enregistrement des décisions du 2026-11-12 et n'est pas modifié.
