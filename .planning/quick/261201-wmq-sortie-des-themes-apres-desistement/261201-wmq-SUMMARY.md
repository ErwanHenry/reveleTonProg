---
phase: quick-261201-wmq-sortie-des-themes-apres-desistement
plan: 01
status: complete
subsystem: corpus, relecture, pilote, veille-auto, docs
tags: [equite, desistement, automate, ADR-066]
requirements: [PUB-02, AUTO-01, AUTO-02]
key-files:
  created:
    - tests/corpus/sortie-des-themes.test.ts
  modified:
    - src/lib/corpus/vue.ts (commentaires seulement)
    - scripts/lib/relecture/commandes/publier.ts
    - scripts/lib/pilote.ts
    - scripts/lib/veille/reserves-auto.ts
    - scripts/lib/veille/ecriture-auto.ts
    - scripts/lib/veille/auto.ts
    - tests/helpers/monde-auto.ts
    - tests/rules/equite.test.ts
    - tests/relecture/publier.test.ts
    - tests/couverture/pilote.test.ts
    - tests/veille/reserves-auto.test.ts
    - tests/veille/alertes-auto.test.ts
    - tests/veille/auto.test.ts
    - tests/repo/docs.test.ts
    - docs/RUNBOOK.md
    - docs/ARCHITECTURE.md
decisions:
  - "Cases de couverture gardées et ignorées, jamais supprimées (retour en campagne réversible sans geste)"
  - "Amendement de l'orchestrateur appliqué : la page candidat d'une personne sortie garde ses mesures publiées ; la sortie touche pages thème, comptes, équité, publier, pilote"
  - "PILOTE_HORS_PERIMETRE supprimé ; cohérence des cases sautée hors périmètre du mode"
  - "Réserve fermée mesures_retirees (entier 1 à 999) calculée par le code, sans arrêt"
completed: 2026-12-02
---

# Quick 261201-wmq : sortie des thèmes après un désistement

Une personne hors du périmètre d'équité du mode (statut retenu, ADR-041, `dansPerimetre`) quitte les pages thème, les comptes, l'équité et `publier` ; l'automate le dit par `réserve : mesures retirées des thèmes <fiche> : <N>` sans arrêt ; aucun fichier de mesure, source, archive ni case n'est modifié.

## Voie choisie

- **Cases gardées et ignorées** (voie du plan) : rien ne les lit pour l'affichage, l'équité les trouve cohérentes, un retour en campagne les rend valables sans geste.
- **Mesures ignorées, pas déplacées** : `publier` les compte sur une ligne « mesures ignorées (personne hors du périmètre d’équité, sortie des thèmes) : N (ids) », jamais écrites ni refusées.
- **Statut retenu par mode** : un renoncement en brouillon ne sort la personne qu'en preview (testé).

## Comportement public

Aucun texte public nouveau, aucun `.astro` modifié. Suivant l'amendement de l'orchestrateur, **la page candidat ne change pas** : une personne sortie garde ses mesures publiées sur sa page (branche hors périmètre du plan 04-06), et n'apparaît plus dans les cellules des thèmes (déjà le cas avant, les cellules ne sont construites que pour le périmètre). Option qu'Erwan peut inverser (signalée dans RUNBOOK et ADR-066).

## Tâches et commits

| Tâche | Commit | Contenu |
|---|---|---|
| 1 | b576137 | tests de la vue (deux modes, brouillon, non-régression), cas d'équité, commentaires ADR-066 dans vue.ts |
| 2 | eb1e708 | publier ignore et compte, pilote aligné, RUNBOOK (section + 4 retouches), ADR-066, docs.test |
| 2 bis | 0163da5 | motifs de tiret long des tests docs écrits en échappements unicode (garde n° 7 du plan) |
| 3 | c48f1b8 | réserve `mesures_retirees`, `perimetreProduction`, `mesuresPubliees`, étape de l'automate, monde simulé |

## Vérifications

- Tests ciblés des trois tâches : verts (publier, retirer, pilote couverture et corpus, glossaire, docs).
- `tests/corpus/*.test.ts tests/rules/*.test.ts tests/relecture/*.test.ts tests/repo/docs.test.ts tests/repo/import-personnes-fictives.test.ts tests/repo/yaml-plafonne.test.ts tests/repo/auto-statique.test.ts tests/couverture/pilote.test.ts` : 815/815.
- `tests/veille/{reserves-auto,alertes-auto,etat-auto,ecriture-auto,perimetre-ecriture,auto,auto-passage}.test.ts tests/repo/import-personnes-fictives.test.ts` : 201/201.
- `npx tsc --noEmit -p .` : 0 erreur. `npm run check` : 0 erreur, 0 avertissement.
- `node scripts/validate.ts --mode production` : 0 erreur (18 avertissements préexistants).
- `git diff --stat 0c1d320 -- archives src/content data scripts/lib/relecture/commandes/retirer.ts` : vide ; section RUNBOOK « Retrait d'urgence d'une mesure (moins d'une heure) » identique ; aucun `from 'yaml'` ajouté ; aucun tiret long ou demi-cadratin ajouté hors `.planning` ; `src/` : seul `src/lib/corpus/vue.ts` (4 lignes de commentaire).
- Non lancés (orchestrateur) : `npm test` complet, `npm run e2e`.

## Deviations from Plan

1. **[Amendement] Tâche 1 sans changement de logique dans vue.ts.** Avec l'amendement (page candidat inchangée), le filtre `perimetre.has(m.candidat)` sur `mesures` aurait vidé la page candidat ; il n'est pas ajouté. Les cellules étaient déjà restreintes au périmètre du mode : les tests de sortie-des-themes.test.ts passent sans RED (comportement déjà tenu), vue.ts ne reçoit que des commentaires. Test A adapté : `pageCandidat('marie-fictive').sections` non vide (thème logement, 2 mesures) dans les deux modes.
2. **[Rule 3] Test publier « ignore une mesure hors périmètre ».** La copie de la mesure d'Élise au nom de luc-retire portait encore l'id d'Élise et une source qui n'est pas celle de Luc (SOURCE_AUTRE_CANDIDAT) : le test renomme l'id et ajoute luc-retire aux candidats de la source, dans la copie temporaire seulement, pour que seul le périmètre soit en jeu.
3. **[Rule 1] Tirets longs dans des motifs de test.** Les nouvelles assertions docs utilisaient les deux caractères en clair dans le motif, contraire à la garde n° 7 du plan : réécrites avec les échappements unicode 2013 et 2014.
4. Tests pilote : en plus des cas du plan, vérification que les contrôles de contenu (sigle enfant) restent actifs sur les fichiers d'une personne sortie.

## Known Stubs

Aucun.

## Self-Check: PASSED

Fichiers présents (tests/corpus/sortie-des-themes.test.ts, ce SUMMARY) ; commits b576137, eb1e708, 0163da5, c48f1b8 présents sur `auto/sortie-des-themes`.
