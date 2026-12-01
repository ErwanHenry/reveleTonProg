---
phase: quick-261201-f0h-motif-automatique-desistements
plan: 01
status: complete
subsystem: veille / mise à jour autonome des statuts
tags: [automate, desistement, motif, reserves, agents]
requires: [phase 10.3]
provides: [motif automatique des désistements, réserves non bloquantes, garde de périmètre étroite sur correspondances.yaml]
affects: [scripts/lib/veille/*, docs/RUNBOOK.md, docs/ARCHITECTURE.md]
key-files:
  created:
    - scripts/lib/veille/reserves-auto.ts
    - tests/veille/reserves-auto.test.ts
  modified:
    - scripts/lib/veille/agent-claude.ts
    - scripts/lib/veille/identite.ts
    - scripts/lib/veille/alertes-auto.ts
    - scripts/lib/veille/etat-auto.ts
    - scripts/lib/veille/auto.ts
    - scripts/lib/veille/codes-auto.ts
    - scripts/lib/veille/decider.ts
    - scripts/lib/veille/ecriture-auto.ts
    - scripts/lib/veille/perimetre-ecriture.ts
    - tests/helpers/monde-auto.ts
    - tests/veille/agent-claude.test.ts
    - tests/veille/identite.test.ts
    - tests/veille/alertes-auto.test.ts
    - tests/veille/etat-auto.test.ts
    - tests/veille/auto.test.ts
    - tests/veille/auto-passage.test.ts
    - tests/veille/perimetre-ecriture.test.ts
    - tests/veille/ecriture-auto.test.ts
    - docs/RUNBOOK.md
    - docs/ARCHITECTURE.md
    - tests/repo/docs.test.ts
decisions:
  - "2026-12-01 (Erwan) : une entrée ou un désistement n'arrête plus l'automate ; motif des deux agents s'ils s'accordent, sinon retrait (dernier statut relu declare ou primaire) ou non_candidat"
  - "Statut non confirmé ou daté au mois : importé en brouillon, jamais marqué relu, réserve dans l'alerte"
  - "Seule modification admise d'une ligne existante de correspondances.yaml : une ligne motif fermée dans une ligne sans motif"
metrics:
  completed: 2026-12-01
  tasks: 3
  commits: 3
---

# Quick 261201-f0h : motif automatique des désistements

Un désistement sans motif d'une personne connue ne bloque plus l'automate. Deux agents `claude -p` sans outil proposent un motif fermé, et le code doit retrouver la citation. S'ils ne s'accordent pas, un défaut déterministe s'applique : `retrait` ou `non_candidat`. Les statuts non confirmés ou datés au mois sont importés en brouillon. Chaque choix fait sans Erwan apparaît dans l'alerte sur une ligne `réserve :` à vocabulaire fermé.

## Commits

| Tâche | Commit | Objet |
|---|---|---|
| 1 | b0f9754 | réserves, motif par deux agents, repli d'identité, lignes d'alerte et état |
| 2 | 1e5dec8 | écriture du motif, garde de périmètre étroite, passage sans arrêt |
| 3 | cf52c72 | RUNBOOK (réponse n° 4), ADR-065 amendé, tests de documentation |

## Tableau des arrêts (tel qu'implémenté, à reprendre dans la PR)

| Arrêt (code) | Gardé ou converti | Raison |
|---|---|---|
| `motif_a_decider` | Converti, code retiré de `CODES_ARRET` et de `LIBELLES` | Décision éditoriale tranchée par Erwan le 2026-12-01. Motif des deux agents s'ils s'accordent (citation retrouvée, motif cohérent avec l'historique), sinon défaut fixe : `retrait` si le dernier statut relu est `declare` ou `primaire`, `non_candidat` sinon. Alerte `réserve : motif <fiche> <motif> (agents\|défaut)`. |
| `date_au_mois` | Converti, code retiré | Compléter la date reviendrait à l'inventer. Le statut est importé en brouillon et jamais marqué relu ; la production garde l'ancien statut relu. Aucun agent n'est appelé. Alerte `réserve : statut non relu <fiche> (date_au_mois)`. |
| `doute_agent` sur le statut lui-même (insuffisant, infirmé, désaccord, citation introuvable, nom absent, date de page incohérente, sortie invalide, délai, échec) | Converti | Ce n'est pas une garde de sécurité. Statut en brouillon, jamais relu. Alerte `réserve : statut non relu <fiche> (doute_agent)`. |
| `identite_ambigue` : découpage prénom et nom ambigu | Converti (règle de repli) | Nom affiché identique au nom public. Prénom = mots avant le plus petit découpage admis, ou le premier mot. Alerte `réserve : identité par repli <fiche>`. |
| `identite_ambigue` : identifiant déjà pris (homonyme) | Gardé | Conflit d'identifiant |
| `identite_ambigue` : nom malformé (hors alphabet, tiret long ou moyen, majuscules, un seul mot, plus de 5 mots, espaces doubles, identifiant invalide) | Gardé | Aucun défaut possible sans toucher au nom public |
| `programme_signale` | Gardé | Aucune case valide sans lecture éditoriale (réponse n° 3 maintenue) |
| `doute_agent` sur le constat « programme non publié » | Gardé | Une case non vérifiée affirmerait un constat non sourcé |
| `conflit_import` | Gardé | L'import refuse lui-même d'écrire |
| `garde_volume`, `volume_anormal` | Gardés | Gardes de volume |
| `controle_rouge`, `ci_rouge`, `perimetre_ecriture` | Gardés | Contrôles rouges |
| `gel` | Gardé | Gel et retenue de décembre |
| `serveur_non_restreint` | Gardé | Garde de la clé automatique |
| `smoke_echec_retour_ok`, `smoke_echec_retour_ko` | Gardés | Sécurité de mise en ligne |
| `source_inaccessible`, `hors_ligne`, `verrou_pris`, `main_non_deploye`, `main_a_avance`, `push_echec`, `config_absente`, `deploiement_refuse`, `reprise_a_blanc`, `desactive` | Gardés | Arrêts transitoires ou interrupteur |
| Retour en campagne | Aucun arrêt propre | Suit les règles d'une entrée |
| Personne nouvelle jamais déclarée qui renonce | Aucun arrêt (D-02) | `non_candidat`, aucun appel d'agent, réserve `motif <fiche> non_candidat (défaut)` |

## Tests

- Tâche 1 : 166 tests sur 166 réussis dans reserves-auto, agent-claude, identite, alertes-auto, etat-auto et auto. Le crochet « dépôt réel inchangé » a échoué une fois, parce que j'ai modifié l'arbre pendant l'exécution. Ce n'était pas un défaut du code.
- Tâche 2 : `tests/veille/*.test.ts` et `tests/repo/import-personnes-fictives.test.ts` réussissent, 336 sur 336.
- Tâche 3 : docs, import-personnes-fictives, yaml-plafonne, auto-statique, hote-en-dur et scaffold réussissent, 223 sur 223.
- `npx tsc --noEmit -p .` est propre. Aucun tiret long ni moyen n'a été ajouté (le compteur sur le diff affiche 0).
- Non lancés, comme l'orchestrateur l'a demandé : `npm test` complet et `npm run check`.

## Deviations from Plan

1. **[Rule 3] Constante pour la raison de réserve.** auto.ts aurait gardé la chaîne `'date_au_mois'` comme raison de réserve, ce qui fait échouer le contrôle `! grep "'date_au_mois'"` du plan. reserves-auto.ts exporte donc `RAISON_NON_RELU` (`doute`, `dateAuMois`), et auto.ts utilise ces constantes.
2. **Ordre des contrôles dans classerMotifAvecDeuxAgents.** La citation du second agent est vérifiée avant la comparaison des motifs. Deux motifs différents dont l'un a une citation introuvable donnent donc `citation_introuvable`. Les deux issues mènent au même défaut.
3. **Tests en plus.** Une identité par repli dans le monde simulé, et des refus en plus pour la garde de correspondances : motif avec espace final, deux motifs pour la même ligne dans ecrireMotifs.
4. **Moment d'écriture de `p.etat.reserves`.** Comme le plan le prévoit, elles sont écrites seulement au moment de l'intention de poussée. En mode à blanc, l'alerte porte les réserves mais l'état garde celles du dernier passage publié.

## Known Stubs

None.

## Threat Flags

None : aucune surface nouvelle hors du registre du plan. Le `statut_detail` amont n'entre que dans le bloc non fiable du prompt de motif. Un test vérifie qu'il n'apparaît pas dans `src/content/`.

## Self-Check: PASSED

- Fichiers créés présents : scripts/lib/veille/reserves-auto.ts, tests/veille/reserves-auto.test.ts.
- Commits présents : b0f9754, 1e5dec8, cf52c72.
