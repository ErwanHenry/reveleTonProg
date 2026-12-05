---
phase: quick-261204-rcu-abandon-de-l-import-manuel
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - scripts/lib/deploiement/gel-auto.ts
  - scripts/lib/deploiement/auto.ts
  - scripts/lib/veille/preparer.ts
  - tests/deploiement/auto.test.ts
  - tests/veille/preparer.test.ts
  - tests/veille/auto-passage.test.ts
  - docs/RUNBOOK.md
  - docs/ARCHITECTURE.md
  - tests/repo/docs.test.ts
  - .planning/ROADMAP.md
  - .planning/REQUIREMENTS.md
  - .planning/phases/10-import-de-d-cembre/10-CLOSURE.md
autonomous: true
requirements: [IMP-03, AUTO-02]

must_haves:
  truths:
    - "evaluerGelAuto ne gèle plus rien en décembre 2026 : 2026-12-10 00:00, 2026-12-12, 2026-12-14 et 2026-12-15 23:59:59 (heure de Paris) donnent gele false"
    - "evaluerGelAuto gèle toujours les fenêtres légales de scripts/garde-gel.ts : 2027-04-18 et 2027-05-02 (et les bornes de chaque FENETRES_GEL) donnent gele true, avec la même décision que evaluerGel(instant, false, '')"
    - "npm run veille -- preparer ne refuse plus du 13 au 15 décembre 2026 (verifierGel ne lève rien le 2026-12-14) et refuse toujours, code 5, pendant les gels des scrutins (2027-04-18, 2027-05-02)"
    - "deploy:auto renvoie toujours le code 7 (gel) pendant un gel des scrutins ; deploy:local n'a pas changé ; scripts/garde-gel.ts n'a pas changé"
    - "Le RUNBOOK ne cite plus ni la retenue de l'automate du 10 au 15 décembre 2026 ni le gel d'import du 13 au 15 décembre 2026 comme règles en vigueur ; la décision d'Erwan du 2026-12-04 (« Drop the manual import ») y est datée et citée ; la procédure « Import de décembre » est marquée remplacée par l'automate"
    - "ROADMAP : phase 10 cochée et close le 2026-12-04, plans 10-05 et 10-06 marqués remplacés par l'automate (phase 10.3), ligne Piste 0 du diff d'import caduque, plus aucun gel du 13 au 15 présenté comme en vigueur ; 10-CLOSURE.md consigne la clôture"
  artifacts:
    - path: "scripts/lib/deploiement/gel-auto.ts"
      provides: "evaluerGelAuto réduit aux gels légaux (délègue à decisionGel), plus d'export GEL_AUTO"
      contains: "decisionGel(instant, false, '')"
    - path: "scripts/lib/veille/preparer.ts"
      provides: "verifierGel réduit aux fenêtres de garde-gel.ts, plus d'export GEL_IMPORT"
    - path: ".planning/phases/10-import-de-d-cembre/10-CLOSURE.md"
      provides: "Clôture de la phase 10 sur la décision du 2026-12-04"
  key_links:
    - from: "scripts/lib/deploiement/auto.ts et scripts/lib/veille/auto.ts"
      to: "scripts/lib/deploiement/gel-auto.ts"
      via: "evaluerGelAuto (appels inchangés)"
      pattern: "evaluerGelAuto\\("
    - from: "scripts/lib/deploiement/gel-auto.ts"
      to: "scripts/garde-gel.ts"
      via: "decisionGel de gardes.ts, qui appelle evaluerGel"
      pattern: "decisionGel"
---

<objective>
Appliquer la décision d'Erwan du 2026-12-04, ses mots : « Drop the manual import ». L'import manuel de décembre est remplacé par l'automate (phase 10.3). Il faut supprimer la retenue de l'automate du 10 au 15 décembre 2026 et le gel d'import du 13 au 15 décembre 2026, sans rien changer aux gels légaux des scrutins. Il faut aussi mettre à jour le RUNBOOK, ADR-065 et les tests de documentation, puis clore la phase 10 dans la ROADMAP.

Purpose: la retenue et le gel de décembre n'existaient que pour protéger l'import à la main. Sans cet import, ils bloqueraient l'automate pour rien du 10 au 15 décembre.
Output: code réduit aux gels légaux, tests adaptés, RUNBOOK, ARCHITECTURE, ROADMAP, REQUIREMENTS et 10-CLOSURE.md à jour, en 3 commits sur la branche `auto/sans-import-manuel`.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@./CLAUDE.md
@.planning/STATE.md

## Contrainte de charge (IMPORTANTE, à respecter strictement)

Un passage planifié de l'automate tourne en ce moment, avec un `ci:local` lourd. L'exécuteur ne lance QUE les commandes légères listées dans les `<verify>` : `grep`, et `node --test --test-concurrency=1` sur `tests/veille/preparer.test.ts`, `tests/repo/docs.test.ts`, `tests/repo/deploiement-local.test.ts` et le seul bloc « gel de l'automate » de `tests/deploiement/auto.test.ts` (via `--test-name-pattern`). INTERDIT à l'exécuteur : `npm test`, `npm run check`, `npm run build`, e2e, `ci:local`, `tests/veille/auto*.test.ts`, `tests/dist`, et le fichier `tests/deploiement/auto.test.ts` en entier. Il écrit `tests/veille/auto-passage.test.ts` sans le lancer et le signale dans le SUMMARY. Il ne fait ni fusion, ni déploiement, ni `--reprendre`, ni accès au serveur, et n'écrit rien dans `~/.config/rtp/` ni dans `~/.cache/rtp/`. Il ne touche pas à `scripts/garde-gel.ts`.

Préfixe de toute commande node : `fnm exec --using=24 env TZ=Europe/Paris`.

## Règles d'écriture

Les textes français ne contiennent ni tiret long ni demi-cadratin. Le compte de ces tirets reste inchangé : docs/RUNBOOK.md = 2, docs/ARCHITECTURE.md = 4, .planning/ROADMAP.md = 84, tests/repo/docs.test.ts = 14. Aucun mot de `regles/mots-interdits.yaml` (« extrême », « populiste », « irresponsable », « courageux », « enfin »). Aucun texte public nouveau : rien sous `src/`. Chaque commit se termine par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Choix faits par le planificateur

- **gel-auto.ts est gardé, réduit aux gels légaux**, et n'est pas supprimé. C'est le choix le plus simple et le plus sûr : les 6 appels de `evaluerGelAuto` (3 dans scripts/lib/deploiement/auto.ts, 3 dans scripts/lib/veille/auto.ts) et `tests/repo/deploiement-local.test.ts`, qui liste `gel-auto.ts` dans ses contrôles, restent inchangés. Seul l'export `GEL_AUTO` disparaît.
- **Procédure « Import de décembre » : marquée remplacée, pas supprimée.** La section est renommée « Import de décembre (remplacé par l'automate) ». Le déroulé daté (conditions, étapes 1 à 12, recréation de branche, replis) est retiré et remplacé par la décision. Les règles encore valables restent : la règle des agents, la garde de volume, la nouvelle personne visible, la date au mois et la liste de contrôle en 8 points, qui sert toujours à `npm run veille -- preparer`. La section « Gel d'import (13 au 15 décembre 2026) » est supprimée.
- **Phase 10 : un nouveau fichier `10-CLOSURE.md`.** Le 10-CONTEXT.md existant n'est pas modifié, car c'est l'enregistrement des décisions du 2026-11-12. 10-05-PLAN.md et 10-06-PLAN.md restent en place pour l'historique.

## Interfaces (extraites du code)

scripts/lib/deploiement/gardes.ts exporte `decisionGel(instant: Date, urgence: boolean, justification: string): DecisionGel` (appelle `evaluerGel` de scripts/garde-gel.ts). `DecisionGel` contient `{ ok, gele, urgence, tour, date, motif }`.
scripts/garde-gel.ts exporte `FENETRES_GEL` (`[{debut:'2027-04-17',fin:'2027-04-19',tour:1},{debut:'2027-05-01',fin:'2027-05-03',tour:2}]`) et `evaluerGel(instant, urgence, justification)`.
Contenu actuel de scripts/lib/deploiement/gel-auto.ts : un commentaire d'en-tête de 6 lignes, `import { decisionGel } from './gardes.ts'`, `export const GEL_AUTO = { debut: 2026-12-10T00:00+01:00, fin: 2026-12-15T23:59:59+01:00 }` et `export function evaluerGelAuto(instant: Date): { gele: boolean; motif: string }`, qui renvoie la retenue si l'instant est dans GEL_AUTO et sinon `decisionGel(instant, false, '')`.
Dans scripts/lib/veille/preparer.ts : lignes 21-22 (commentaire et `export const GEL_IMPORT`), lignes 54-61 (`verifierGel` : test GEL_IMPORT puis `evaluerGel(instant, false, '')`).

Lecteurs de GEL_AUTO et GEL_IMPORT (tous à retirer) : tests/deploiement/auto.test.ts (imports des lignes 11 et 14, bloc `describe('gel de l\'automate')` des lignes 40-57), tests/repo/docs.test.ts (import de la ligne 22, test « retenue : mêmes dates que GEL_AUTO » vers la ligne 1410).

## Textes exacts à reprendre (RUNBOOK, ADR, ROADMAP)

T-A, premier paragraphe de la section renommée « ### Import de décembre (remplacé par l'automate) » :
> Procédure abandonnée le 2026-12-04, décision d'Erwan, ses mots : « Drop the manual import ». L'import à la main de décembre 2026 (worktree `../reveleTonProg-import`, branche `import/statuts-2026-12`, pull request relue, approbation) n'a plus cours : les statuts du jeu data.gouv entrent par l'automate (section « Mise à jour autonome des statuts », phase 10.3). La retenue de l'automate et le gel d'import de décembre sont supprimés ; seuls les gels des scrutins de `scripts/garde-gel.ts` arrêtent encore l'automate. L'ancien déroulé reste lisible dans l'historique Git : `git show 52e98ce:docs/RUNBOOK.md`.

T-B, deuxième paragraphe : l'actuel paragraphe de la ligne 296, sans sa première phrase « À suivre à la lettre, dans l'ordre. Règles décidées par Erwan le 2026-11-13 (réponse « Tout par défaut » à sept questions) ; elles sont reprises ici telles quelles. ». Il commence donc par « **Aucun agent interactif n'écrit une entrée sur une personne** : » et le reste est recopié mot pour mot (il contient D-02, 2026-11-26, 2026-11-24, D-03, 2026-12-01).

T-C, ligne de la garde de volume, gardée telle quelle depuis l'actuelle ligne 351 sous la forme d'un paragraphe :
> **Garde de volume.** L'import réel refuse un jeu vide ou tronqué (« garde de volume », plus de 20 % des identifiants disparus) : s'arrêter et montrer le rapport à Erwan. Lui seul décide de relancer avec `--accepter-absents` (jeu confirmé sur la page data.gouv), ou de reporter ; un agent n'ajoute jamais cette option de lui-même.

T-D : le paragraphe « **Nouvelle personne visible sur un thème publié.** » de l'actuelle ligne 353, inchangé.

T-E, qui remplace les lignes 355 à 358 :
> **Date au mois seulement.** Le jeu amont date parfois un statut au mois seulement (`AAAA-MM`) : l'automate l'importe en `brouillon`, jamais marqué relu, et la production garde l'ancien statut relu. **Aucun agent ne complète une date** sur une personne, ni n'en propose une ; seul Erwan complète une date, d'après la source primaire qu'il a lue.

T-F : la liste de contrôle des lignes 360 à 371 (« **Liste de contrôle : mises à jour à la main dans la même pull request** » jusqu'à « Ni `data/import/README.md` … ne demandent de changement. »), recopiée mot pour mot.

T-G, amendement d'ADR-065 (une puce ajoutée en dernière position d'ADR-065, juste avant « ### ADR-066 ») :
> - **Amendement du 2026-12-04** : décision d'Erwan, « Drop the manual import » : l'import à la main de décembre est remplacé par l'automate, la retenue du 10 au 15 décembre 2026 et le gel d'import du 13 au 15 décembre 2026 sont supprimés, et seuls les gels des scrutins de `scripts/garde-gel.ts` arrêtent encore l'automate.
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1: Code : retenue de décembre et GEL_IMPORT supprimés, gels légaux intacts, tests de code adaptés</name>
  <files>scripts/lib/deploiement/gel-auto.ts, scripts/lib/deploiement/auto.ts, scripts/lib/veille/preparer.ts, tests/deploiement/auto.test.ts, tests/veille/preparer.test.ts, tests/veille/auto-passage.test.ts</files>
  <read_first>
    - scripts/lib/deploiement/gel-auto.ts (fichier entier, 21 lignes)
    - scripts/lib/veille/preparer.ts lignes 1-62
    - scripts/lib/deploiement/auto.ts lignes 8-20 et 82-90
    - tests/deploiement/auto.test.ts lignes 1-60 et 130-136
    - tests/veille/preparer.test.ts lignes 186-207
    - tests/veille/auto-passage.test.ts lignes 176-230, 455-470, 940-966
  </read_first>
  <behavior>
    - evaluerGelAuto(2026-12-10T00:00:00+01:00), (2026-12-12T12:00:00+01:00), (2026-12-14T12:00:00+01:00), (2026-12-15T23:59:59+01:00) : gele false (plus de retenue, décision du 2026-12-04)
    - evaluerGelAuto(2027-04-18T12:00:00+02:00) et (2027-05-02T12:00:00+02:00) : gele true ; pour chaque FENETRES_GEL, debut et fin à 12:00 +02:00 : gele true ; 2027-04-16T12:00:00+02:00 et 2026-11-18T12:00:00Z : gele false
    - pour chacun des instants ci-dessus, evaluerGelAuto(i) donne les mêmes gele et motif que evaluerGel(i, false, '') de scripts/garde-gel.ts
    - verifierGel ne lève rien les 2026-12-12T12:00+01:00, 2026-12-13T18:00+01:00, 2026-12-14T12:00+01:00 et 2026-12-15T23:59+01:00 ; preparerImport lève ArretPreparer code 5 sans aucune commande les 2027-04-18T12:00+02:00 et 2027-05-02T12:00+02:00
  </behavior>
  <action>
Toutes les modifications suivent la décision d'Erwan du 2026-12-04 (« Drop the manual import »).

(1) scripts/lib/deploiement/gel-auto.ts : garder le module, réduit aux gels légaux (choix expliqué dans le contexte). Supprimer `export const GEL_AUTO` et la branche de retenue de `evaluerGelAuto`. La fonction garde la même signature et renvoie `{ gele, motif }` tirés de `decisionGel(instant, false, '')`. Réécrire le commentaire d'en-tête, sans tiret long, en 4 lignes au plus. Il dit : gel propre à la tâche planifiée (10.3, D-04, SC-2), égal aux gels des scrutins de garde-gel.ts, sans retrait d'urgence en automatique ; retenue du 10 au 15 décembre 2026 supprimée par décision d'Erwan du 2026-12-04, « Drop the manual import » (quick 261204-rcu) ; module gardé comme point d'entrée unique du gel de deploy:auto et de veille auto ; n'importe que des modules relatifs. Ne pas toucher scripts/lib/veille/auto.ts : ses 3 appels restent valides.

(2) scripts/lib/deploiement/auto.ts : n'en changer que le texte, pas la logique. Ligne 11 du commentaire : remplacer « gels des scrutins et retenue du 10 au 15 décembre 2026 (code 7) ; » par « gels des scrutins de garde-gel.ts (code 7), plus de retenue en décembre depuis le 2026-12-04 ; ». Ligne 87, chaîne `auto` de GARDES_AUTO : remplacer « (gels des scrutins et retenue du 10 au 15 décembre 2026) » par « (gels des scrutins de garde-gel.ts) ». La chaîne doit garder plus de 20 caractères (contrôle de tests/repo/deploiement-local.test.ts ligne 267).

(3) scripts/lib/veille/preparer.ts : supprimer les lignes 21-22 (commentaire « Gel d'import décidé le 2026-11-13 » et `export const GEL_IMPORT`). Dans `verifierGel`, supprimer le bloc `if (instant >= GEL_IMPORT.debut …) throw …`. Garder l'appel à `evaluerGel(instant, false, '')` et son `throw new ArretPreparer(5, …)` à l'identique. Nouveau docstring : « Refus pendant les fenêtres de garde-gel.ts (gels des scrutins de 2027) ; plus de gel d'import en décembre 2026 (décision d'Erwan du 2026-12-04). » L'import `evaluerGel` reste.

(4) tests/deploiement/auto.test.ts : retirer l'import de `GEL_IMPORT` (ligne 11) et réduire la ligne 14 à `import { evaluerGelAuto } from '../../scripts/lib/deploiement/gel-auto.ts';`. Ajouter `evaluerGel` à l'import existant de `../../scripts/garde-gel.ts`, qui donne alors `{ FENETRES_GEL, evaluerGel }`. Réécrire le bloc `describe('gel de l\'automate', …)`, en gardant ce nom de describe, avec trois tests qui reprennent exactement les dates du `<behavior>` : « plus de retenue en décembre 2026 (décision d'Erwan du 2026-12-04) », « les gels des scrutins de garde-gel.ts restent gelés » (2027-04-18, 2027-05-02, debut et fin de chaque FENETRES_GEL, plus deux instants hors gel) et « même décision que garde-gel.ts » (gele et motif égaux à `evaluerGel(i, false, '')` pour tous les instants des deux tests précédents). Ligne 134 : `const EN_GEL = new Date('2027-04-18T12:00:00+02:00');` (jour du premier tour, gel légal) au lieu du 2026-12-11. Rien d'autre ne change dans ce fichier.

(5) tests/veille/preparer.test.ts, test de la ligne 198 : le renommer « gels des tours : refus, code 5, aucune commande ; plus de gel d’import en décembre 2026 (décision du 2026-12-04) ». La boucle `quand` porte sur `['2027-04-18T12:00:00+02:00', '2027-05-02T12:00:00+02:00']`, avec les mêmes assertions (ArretPreparer code 5, `m.appels.length === 0`). Remplacer les deux `assert.doesNotThrow` par une boucle sur 2026-12-12T12:00:00+01:00, 2026-12-13T18:00:00+01:00, 2026-12-14T12:00:00+01:00 et 2026-12-15T23:59:00+01:00, plus le 2026-12-16T00:00:00+01:00 déjà présent.

(6) tests/veille/auto-passage.test.ts : l'ÉCRIRE SANS LE LANCER (suite lourde, réservée à l'orchestrateur). Remplacer chaque instant de gel de décembre `'2026-12-12T09:00:00+01:00'` par `'2027-04-18T09:00:00+02:00'`, dans les lignes 206, 222, 460, 943 et 958. Les instants de départ `'2026-12-09T09:00:00+01:00'` (lignes 220 et 956) restent : ils sont hors gel. Ligne 205, renommer le test « marqueur présent pendant un gel des scrutins : gel, rien poussé, rien déployé ». Ajouter, juste après le test de la ligne 178 « marqueur présent, hors gel : poussée en avance rapide… », un test « marqueur présent le 2026-12-12 : plus de retenue de décembre (décision du 2026-12-04), publié ». Ce test reprend `avecPersonne({ marqueurActif: true, maintenant: '2026-12-12T09:00:00+01:00' })` et `scripter(m)`, puis vérifie `r.code === 'publie'` (message `JSON.stringify(r)`), `r.sortie === 0` et `suivi.deployer.length === 1`, puis appelle `noter(m)` comme les tests voisins.

Commit : `fix(auto): retenue de décembre et gel d'import supprimés, gels des scrutins inchangés (quick 261204-rcu)`, terminé par la ligne Co-Authored-By.
  </action>
  <verify>
    <automated>cd /Users/erwanhenry/claude-projects/reveleTonProg/.claude/worktrees/admiring-torvalds-b343d6 && test -z "$(grep -rn 'GEL_AUTO\|GEL_IMPORT' scripts tests)" && test -z "$(grep -n '2026-12-1[0-5]\|retenue' scripts/lib/deploiement/gel-auto.ts scripts/lib/veille/preparer.ts | grep -v '^[^:]*:[0-9]*: *//\|/\*\*')" && test -z "$(git diff --name-only main -- scripts/garde-gel.ts scripts/lib/veille/auto.ts scripts/lib/deploiement/gardes.ts)" && test "$(grep -c '2026-12-12T09:00:00+01:00' tests/veille/auto-passage.test.ts)" = "1" && fnm exec --using=24 env TZ=Europe/Paris node --test --test-concurrency=1 tests/veille/preparer.test.ts && fnm exec --using=24 env TZ=Europe/Paris node --test --test-concurrency=1 --test-name-pattern="gel de l.automate" tests/deploiement/auto.test.ts && fnm exec --using=24 env TZ=Europe/Paris node --test --test-concurrency=1 tests/repo/deploiement-local.test.ts</automated>
  </verify>
  <done>GEL_AUTO et GEL_IMPORT n'existent plus. evaluerGelAuto rend la décision de garde-gel.ts et rien d'autre. Les tests légers sont verts : preparer, bloc « gel de l'automate », deploiement-local. auto-passage.test.ts est écrit, non lancé, et signalé. garde-gel.ts, gardes.ts et veille/auto.ts n'ont pas changé.</done>
</task>

<task type="auto">
  <name>Task 2: RUNBOOK, ADR-065 et tests de documentation : retenue et gel de décembre retirés, procédure marquée remplacée</name>
  <files>docs/RUNBOOK.md, docs/ARCHITECTURE.md, tests/repo/docs.test.ts</files>
  <read_first>
    - docs/RUNBOOK.md lignes 90-95, 286-372, 619-632, 1009-1018, 1040-1048, 1068-1075, 1165-1180
    - docs/ARCHITECTURE.md lignes 441-447
    - tests/repo/docs.test.ts lignes 1-25, 878-1095, 1255-1305, 1405-1420
  </read_first>
  <action>
Toutes les modifications citent la décision d'Erwan du 2026-12-04 (« Drop the manual import »). Utiliser Edit, pas sed. Aucun tiret long ajouté. Les comptes de tirets restent : RUNBOOK 2, ARCHITECTURE 4, docs.test.ts 14.

docs/RUNBOOK.md :
(a) Ligne 93, ligne STATUT_PLUS_RECENT_NON_RELU du tableau : remplacer « (cas typique : l'import de décembre ajoute un statut » par « (cas typique : un import ajoute un statut », et la phrase finale « Voir « Import de décembre (10 au 13 décembre 2026) ». » par « Voir « Mise à jour autonome des statuts ». ».
(b) Ligne 290 : remplacer « (liste de contrôle de l'import de décembre, point 1) » par « (liste de contrôle de l'import, point 1) ».
(c) Ligne 292 : remplacer la dernière phrase « Les changements de décembre suivent la procédure « Import de décembre (10 au 13 décembre 2026) ». » par « Depuis le 2026-12-04 (décision d'Erwan, « Drop the manual import »), les changements de statuts passent par l'automate (section « Mise à jour autonome des statuts ») ; la procédure à la main de décembre est abandonnée (« Import de décembre (remplacé par l'automate) »). ». Le début de la ligne, qui contient « Pour une nouvelle personne, la ligne de », reste inchangé.
(d) Lignes 294-371 : renommer le titre en « ### Import de décembre (remplacé par l'automate) ». Remplacer tout le corps, dans cet ordre, par les textes du contexte T-A, T-B, T-C, T-D, T-E et T-F, séparés par une ligne vide. Supprimer les « Conditions de départ », le « Déroulé » (étapes 1 à 12), « Si `main` avance, recréer la branche » avec son bloc bash et le paragraphe qui le suit, ainsi que les « Replis » (seule la garde de volume est reprise en T-C). Aucune autre ligne de la nouvelle section ne contient « Aucun agent interactif n'écrit » ni « Liste de contrôle » avant T-F.
(e) Lignes 621-632 : supprimer toute la section « ### Gel d'import (13 au 15 décembre 2026) », jusqu'à la ligne vide qui précède « ### Hôte technique (essai) ».
(f) Ligne 1011 : remplacer « refuse pendant le gel d'import (13 décembre 2026 à 18:00 au 15 décembre 2026 à 23:59) et pendant les fenêtres de `scripts/garde-gel.ts` ; » par « refuse pendant les fenêtres de `scripts/garde-gel.ts` (plus de gel d'import en décembre depuis le 2026-12-04) ; ».
(g) Ligne 1017 : remplacer « En décembre 2026, la procédure « Import de décembre » s'applique telle quelle ; la veille sert à la répétition du matin. » par « Depuis le 2026-12-04, il n'y a plus d'import de décembre à la main : l'automate s'en charge (décision d'Erwan, « Drop the manual import »). ».
(h) Ligne 1047, D-04 : « - **D-04** : la clé de déploiement automatique est distincte et restreinte côté serveur par `--auto`. La retenue de décembre est supprimée le 2026-12-04 (décision d'Erwan, « Drop the manual import ») : seuls les gels des scrutins de `scripts/garde-gel.ts` arrêtent l'automate. »
(i) Ligne 1073, code `gel` : colonne du sens « gel des scrutins en cours (transitoire) » au lieu de « gel ou retenue en cours (transitoire) ».
(j) Lignes 1169-1171, Questions à confirmer : la phrase d'introduction devient « Sept réponses par défaut ont été appliquées ; cinq restent à confirmer, la première et la quatrième sont tranchées : ». Le point 1 devient « 1. Retenue de l'automate autour de l'import de décembre : tranchée par Erwan le 2026-12-04, « Drop the manual import ». L'import à la main de décembre est remplacé par l'automate ; la retenue et le gel d'import de décembre sont supprimés, seuls les gels des scrutins de `scripts/garde-gel.ts` restent appliqués. »
(k) Grep final : `grep -n "décembre" docs/RUNBOOK.md` ne doit plus montrer de règle de retenue ou de gel de décembre en vigueur. Seuls restent les mentions qui datent leur suppression et les points datés sans rapport (« décembre » dans le texte de la décision par exemple).

docs/ARCHITECTURE.md : ajouter la puce T-G en dernière ligne d'ADR-065, après la puce « Amendement du 2026-12-01 » ou après le dernier amendement présent, avant la ligne vide qui précède « ### ADR-066 ». Ne pas modifier le reste d'ADR-065 : l'historique de la décision reste lisible et l'amendement le corrige.

tests/repo/docs.test.ts :
- Retirer l'import de `GEL_AUTO` (ligne 22).
- Dans `describe('documentation (phase 10) : import de décembre (IMP-03)')` : `const IMPORT = "Import de décembre (remplacé par l'automate)";` et supprimer la constante `GEL`. Supprimer ces tests : « section « Gel d'import » … », « le gel d’import suit immédiatement … », « section « Import de décembre » : branche, ordre de fusion, … », « WR-05 … », « WR-07 … », « WR-08 … », « WR-06 … » et « IN-07 … ». Le test IN-08 garde sa partie sur docs/AUDIT-TEST-CROISE.md et perd les 4 lignes sur `etape8`. Le test « aucun tiret long … » boucle sur `[IMPORT, ANCIEN]`. Gardés tels quels : « les fenêtres de gel de 2027 restent exactement … », la liste de contrôle en huit points, « chaque option et chaque script … », « l'ancienne section … », WR-10 (T-C garde la phrase attendue) et WR-02.
- Ajouter dans ce describe le test « décision du 2026-12-04 : import à la main abandonné, retenue et gel de décembre retirés ». Il vérifie que : sectionRunbook(IMPORT) contient « 2026-12-04 », « « Drop the manual import » » et « Mise à jour autonome des statuts » ; runbook ne correspond pas à /^### Gel d'import/m ; runbook ne contient aucune de ces chaînes : « 13 décembre 2026 à 18:00 », « 10 décembre 2026 00:00 », « 15 décembre 2026 à 23:59 », « git worktree add -b import/statuts-2026-12 » ; l'ADR-065 extrait (même découpage que le test « ADR-065 : amendement du 2026-12-01 ») contient « Amendement du 2026-12-04 ».
- Test « heures, étiquette launchd, … gel d’import conformes au code » (vers la ligne 1260) : le renommer « heures, étiquette launchd, services du Trousseau et motifs conformes au code, plus de gel d’import ». Remplacer l'assertion « 13 décembre 2026 à 18:00 » par `assert.ok(!s.includes('13 décembre 2026'))`.
- describe phase 10.3 « règles d’écriture et comptes » (vers la ligne 1287) : `const titre = "Import de décembre (remplacé par l'automate)";`.
- Test « retenue : mêmes dates que GEL_AUTO » (vers la ligne 1410) : le remplacer par « questions : réponse n° 1 tranchée le 2026-12-04, plus de retenue de décembre ». Il vérifie que `sous('Questions à confirmer par Erwan')` contient « 2026-12-04 » et « « Drop the manual import » », que `section` ne contient pas « 10 décembre 2026 00:00 » et que `sous("Codes et alertes")` ne contient pas « retenue en cours ».

Commit : `docs(runbook): import de décembre remplacé par l'automate, retenue et gel de décembre retirés (quick 261204-rcu)`, terminé par la ligne Co-Authored-By.
  </action>
  <verify>
    <automated>cd /Users/erwanhenry/claude-projects/reveleTonProg/.claude/worktrees/admiring-torvalds-b343d6 && test "$(grep -c '[–—]' docs/RUNBOOK.md)" = "2" && test "$(grep -c '[–—]' docs/ARCHITECTURE.md)" = "4" && test "$(grep -c '[–—]' tests/repo/docs.test.ts)" = "14" && test -z "$(grep -n "^### Gel d'import\|13 décembre 2026 à 18:00\|10 décembre 2026 00:00\|Import de décembre (10 au 13" docs/RUNBOOK.md)" && grep -q "Amendement du 2026-12-04" docs/ARCHITECTURE.md && fnm exec --using=24 env TZ=Europe/Paris node --test --test-concurrency=1 tests/repo/docs.test.ts</automated>
  </verify>
  <done>Le RUNBOOK ne présente plus ni la retenue ni le gel de décembre comme en vigueur. La décision du 2026-12-04 y est datée et citée dans la section renommée, en D-04, dans la réponse n° 1 et dans la veille. ADR-065 porte l'amendement du 2026-12-04. tests/repo/docs.test.ts est vert, avec les mêmes comptes de tirets.</done>
</task>

<task type="auto">
  <name>Task 3: ROADMAP, REQUIREMENTS et 10-CLOSURE.md : phase 10 close, 10-05 et 10-06 remplacés par l'automate</name>
  <files>.planning/ROADMAP.md, .planning/REQUIREMENTS.md, .planning/phases/10-import-de-d-cembre/10-CLOSURE.md</files>
  <read_first>
    - .planning/ROADMAP.md lignes 28-36, 44-53, 216-237, 330-352
    - .planning/REQUIREMENTS.md lignes 60-66, 100-105, 175-185
    - .planning/phases/10-import-de-d-cembre/10-CONTEXT.md lignes 1-15 (lecture seule, ne pas modifier)
  </read_first>
  <action>
Décision d'Erwan du 2026-12-04, « Drop the manual import ». Les « — » des lignes de plans de la ROADMAP restent en place, mais aucun tiret long n'est ajouté : le compte de la ROADMAP reste 84.

.planning/ROADMAP.md :
- Ligne 31 : « - [x] **Phase 10: Import de décembre** : analyseur plafonné, cohérence de l'instantané, import des statuts en pull request relue ; close le 2026-12-04, l'import à la main (10-05, 10-06) étant remplacé par l'automate de la phase 10.3 (décision d'Erwan, « Drop the manual import »), sans gel de décembre ».
- Ligne 52, Piste 0 : « | Caduc : relire le diff d'import des statuts et l'approuver | Phase 10 | 2026-12-13 | Remplacé par l'automate (phase 10.3), décision d'Erwan du 2026-12-04 (« Drop the manual import ») ; plus de gel du 13 au 15 |
- Ligne 225, critère 3 : « 3. Une répétition à blanc produit un diff (nouveaux, retirés, changés). L'import réel de décembre par pull request relue est remplacé le 2026-12-04 par l'automate de la phase 10.3 (décision d'Erwan, « Drop the manual import ») ; plus de gel du 13 au 15. »
- Ligne 227 : « **Plans**: 6 plans (10-01 à 10-04 exécutés ; 10-05 et 10-06 remplacés par l'automate de la phase 10.3 le 2026-12-04, non exécutés) ».
- Lignes 235 et 236 : passer `- [ ]` à `- [x]` et insérer juste après « — » le préfixe « remplacé par l'automate (phase 10.3) le 2026-12-04, non exécuté : ». Le reste de chaque ligne est gardé.
- Ligne 346, Progress : « | 10. Import de décembre | v1.1 | 4/6 | Complete (10-05 et 10-06 remplacés par l'automate, phase 10.3, décision d'Erwan du 2026-12-04) | 2026-12-04 | ».

.planning/REQUIREMENTS.md :
- Ligne 65, IMP-03 : passer à `- [x]` et ajouter à la fin de la ligne « ; remplacée le 2026-12-04 par l'automate de la phase 10.3 (décision d'Erwan, « Drop the manual import ») ».
- Ligne 181 : « | IMP-03 | Phase 10 | Superseded by Phase 10.3 (2026-12-04) | ».
- Ligne 103, AUTO-02 : remplacer « (cas réservés, gel, retenue du 10 au 15 décembre 2026, contrôle rouge) » par « (cas réservés, gel des scrutins, contrôle rouge ; retenue de décembre supprimée le 2026-12-04, décision d'Erwan) ».

Créer .planning/phases/10-import-de-d-cembre/10-CLOSURE.md, avec Write, entre 20 et 40 lignes, sans tiret long. Contenu :
- titre « # Phase 10 : clôture (2026-12-04) » ;
- la décision citée, avec la date et les mots d'Erwan « Drop the manual import » ;
- ce qui est clos : 10-01 à 10-04 exécutés ; 10-05 (import réel sur import/statuts-2026-12) et 10-06 (relecture, fusion, déploiement approuvé, relevé du gel) remplacés par l'automate de la phase 10.3, non exécutés, plans gardés pour l'historique ;
- ce qui est retiré du code et de la documentation par le quick 261204-rcu : retenue de l'automate du 10 au 15 décembre 2026 (GEL_AUTO de scripts/lib/deploiement/gel-auto.ts), gel d'import du 13 au 15 décembre 2026 (GEL_IMPORT de scripts/lib/veille/preparer.ts), section RUNBOOK « Gel d'import » ; procédure RUNBOOK renommée « Import de décembre (remplacé par l'automate) » ; ADR-065 amendé ;
- ce qui ne change pas : gels des scrutins de scripts/garde-gel.ts (17 au 19 avril et 1er au 3 mai 2027), appliqués à l'identique par l'automate, deploy:auto et deploy:local ;
- IMP-03 : remplacée par AUTO-01 à AUTO-04 (phase 10.3) ;
- renvoi : 10-CONTEXT.md reste l'enregistrement des décisions du 2026-11-12 et n'est pas modifié.

Ne pas modifier STATE.md : la ligne de tâche rapide est écrite par l'orchestrateur.

Commit : `docs(roadmap): phase 10 close, import à la main remplacé par l'automate (quick 261204-rcu)`, terminé par la ligne Co-Authored-By.
  </action>
  <verify>
    <automated>cd /Users/erwanhenry/claude-projects/reveleTonProg/.claude/worktrees/admiring-torvalds-b343d6 && test "$(grep -c '[–—]' .planning/ROADMAP.md)" = "84" && grep -q '^- \[x\] \*\*Phase 10: Import de décembre\*\*' .planning/ROADMAP.md && test "$(grep -c 'remplacé par l.automate (phase 10.3) le 2026-12-04, non exécuté' .planning/ROADMAP.md)" = "2" && grep -q '^| 10. Import de décembre | v1.1 | 4/6 | Complete' .planning/ROADMAP.md && grep -q '^| Caduc : relire le diff' .planning/ROADMAP.md && test -z "$(grep -n 'Gel des changements du 13 au 15\|gel du 13 au 15)' .planning/ROADMAP.md)" && test -z "$(grep -n 'retenue du 10 au 15' .planning/REQUIREMENTS.md)" && test -f .planning/phases/10-import-de-d-cembre/10-CLOSURE.md && grep -q 'Drop the manual import' .planning/phases/10-import-de-d-cembre/10-CLOSURE.md && test "$(grep -c '[–—]' .planning/phases/10-import-de-d-cembre/10-CLOSURE.md)" = "0" && test -z "$(git diff --name-only main -- .planning/phases/10-import-de-d-cembre/10-CONTEXT.md)"</automated>
  </verify>
  <done>La phase 10 est cochée et close le 2026-12-04 (ligne Progress à 4/6, Complete). 10-05 et 10-06 sont marqués remplacés par l'automate. La ligne Piste 0 est caduque. IMP-03 et AUTO-02 sont à jour. 10-CLOSURE.md existe. 10-CONTEXT.md n'a pas été touché.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| tâche planifiée (launchd) vers production | l'automate publie sans geste humain ; le gel décide s'il peut publier |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-261204-01 | Tampering | scripts/lib/deploiement/gel-auto.ts | mitigate | evaluerGelAuto délègue à decisionGel/evaluerGel. Un test vérifie que gele et motif sont égaux à evaluerGel(i, false, '') et que 2027-04-18 et 2027-05-02 sont gelés. scripts/garde-gel.ts n'est pas modifié (contrôle git diff dans verify). |
| T-261204-02 | Elevation | publication en décembre 2026 | accept | Décision d'Erwan du 2026-12-04 : l'automate publie désormais du 10 au 15 décembre, sous les mêmes contrôles (ci:local complet, deux agents, garde de volume, alerte à chaque publication). |
| T-261204-03 | Denial of service | passage planifié en cours (charge) | mitigate | L'exécuteur ne lance que des tests légers avec --test-concurrency=1. Les suites lourdes sont réservées à l'orchestrateur. |
</threat_model>

<verification>
Par l'exécuteur, en commandes légères seulement : les trois blocs `<automated>` ci-dessus.

Réservé à l'orchestrateur, après le feu vert « passage fini », dans cet ordre :
1. `fnm exec --using=24 env TZ=Europe/Paris node --test --test-concurrency=1 tests/deploiement/auto.test.ts` (fichier entier, dont les tests EN_GEL au 2027-04-18 : code 7, gel au départ, pendant la préparation, avant activer, CR-01)
2. `fnm exec --using=24 env TZ=Europe/Paris node --test --test-concurrency=1 tests/veille/auto-passage.test.ts` (gels déplacés au 2027-04-18 et nouveau test « publié le 2026-12-12 »)
3. `fnm exec --using=24 env TZ=Europe/Paris node --test --test-concurrency=1 "tests/veille/auto*.test.ts"` (les autres suites de l'automate)
4. `fnm exec --using=24 npm run check` (types, dont la disparition de GEL_AUTO et GEL_IMPORT)
5. `fnm exec --using=24 npm test`, puis `ci:local` si l'orchestrateur le juge utile
</verification>

<success_criteria>
- Plus aucune retenue en décembre 2026 : 2026-12-12 et 2026-12-14 donnent une publication permise (evaluerGelAuto false, verifierGel ne lève rien).
- Les gels légaux restent actifs : 2027-04-18 et 2027-05-02 sont refusés par l'automate, par deploy:auto (code 7), par preparer (code 5) et par deploy:local (non modifié).
- Le RUNBOOK, ADR-065, la ROADMAP, REQUIREMENTS et 10-CLOSURE.md disent la décision du 2026-12-04 avec la citation « Drop the manual import ».
- Les comptes de tirets longs sont inchangés, aucun mot interdit n'est ajouté, rien n'est modifié sous src/, et scripts/garde-gel.ts n'a pas bougé.
</success_criteria>

<output>
Create `.planning/quick/261204-rcu-abandon-de-l-import-manuel/261204-rcu-SUMMARY.md` when done. Il liste les tests lourds écrits mais non lancés (tests/veille/auto-passage.test.ts) et la liste de vérification réservée à l'orchestrateur.
</output>
