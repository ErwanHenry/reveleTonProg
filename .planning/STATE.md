---
gsd_state_version: 1.0
milestone: v1.1
milestone_name: "Lot 3 : hébergement et mise en ligne"
status: executing
stopped_at: Phase 9 closed (verification passed with the PUB-01 derogation) ; next phase 10 (10-05 import of 10 to 13 December 2026)
last_updated: "2026-11-23T08:00:00.000Z"
last_activity: "2026-11-23 (phase 9 close : revues de code des phases 9 et 9.2 corrigées, six textes publics alignés, dérogation PUB-01 acceptée, vérification passed ; 3702f7f en production ; sauvegarde du marqueur appliquée sur le serveur)"
progress:
  total_phases: 8
  completed_phases: 5
  total_plans: 61
  completed_plans: 60
  percent: 50
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-11-04)

**Core value:** Un visiteur choisit un thème et lit, en moins de 3 minutes, la position de chaque candidat au niveau de détail qui lui convient, chaque mesure affichée étant rattachée à une source primaire datée, sans jamais prendre parti.
**Current focus:** Phase 6, diagnostic du VPS et décision (en parallèle de la Phase 7)
**Milestone:** v1.1 Lot 3 : hébergement et mise en ligne (Phases 6 à 10)

## Current Position

Phase: 9 of 10 (contenu relu, juridique et ouverture)
Plan: 09-01 à 09-10, 09-14 et 09-15 done (dernier : 09-10, relecture du thème santé par agents d'IA, fusionnée le 2026-11-18) ; reste 09-11 (publication sur l'hôte d'essai, bloquée tant que la source erwan-rohou-programme-mei n'a pas de copie Wayback lisible ou d'exception décidée par Erwan), puis 09-12 et 09-13
Status: Phases 9, 9.1, 9.2 et 10.1 closes ; phase 10 restante (10-05 du 10 au 11 décembre, 10-06 ensuite) ; durcissement serveur de deploy:local reporté après l'import
Last activity: 2026-11-23 (phase 9 close : revues de code des phases 9 et 9.2 corrigées, six textes publics alignés, dérogation PUB-01 acceptée, vérification passed ; 3702f7f en production ; sauvegarde du marqueur appliquée sur le serveur)

Progress v1.1: [..........] 0/5 phases, 0 plans

## Performance Metrics

**Velocity:**

- Total plans completed: 64 (v1.0)
- v1.1 plans completed: 0

**By Phase (v1.0):**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 1 | 7 | - | - |
| 2 | 7 | - | - |
| 4 | 9 | - | - |
| 3 | 9 | - | - |
| 05 | 8 | - | - |
| 07 | 8 | - | - |
| 06 | 1 | - | - |
| 08 | 15 | - | - |

*Updated after each plan completion*

## Accumulated Context

### Roadmap Evolution

- Phase 10.1 inserted after Phase 10: Veille des candidatures (watchdog), demande d'Erwan du 2026-11-20 ; cadrage validé le même jour
- Phase 10.2 inserted after Phase 10.1: Charte graphique D (bleu blanc rouge), choisie par Erwan le 2026-11-24 après un test A/B à l'aveugle par lecteurs simulés ; branche design/charte-d
- Phase 10.4 inserted after Phase 10.3: Charte D, textes acceptés P-01 à P-10 (accord d'Erwan du 2026-11-27, « Oui, comme conseillé ») ; branche design/charte-d-textes
- Phase 10.3 inserted 2026-11-26 : mise à jour autonome des statuts (niveau 2) ; 11 plans exécutés et vérifiés le 2026-11-27, code livré désactivé, mise en service (clé automatique, ligne authorized_keys, jeton de l'agent, moyen de push, veille installer, marqueur auto-actif) par la session principale avec l'accord d'Erwan

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [Init]: D-1 codes statut du dataset (`declare|primaire|pressenti|empeche|renonce`), `renonce` affiché « Ne se présente pas » + `motif`
- [Init]: D-2 périmètre d'équité = `declare` + `primaire`
- [Init]: D-4 mentions légales éditeur non professionnel (LCEN art. 1-1 II, pas d'adresse perso), à faire valider (Phase 9)
- [Init]: D-5 Node 24 LTS (exception au défaut Node 20 d'Erwan)
- [Roadmap v1.1]: 5 phases (6 à 10) ; Phases 6 et 7 parallélisables ; Phase 8 dépend de la décision VPS et du domaine (piste 0)
- [Roadmap v1.1]: PERF-02 et HEB-07 en Phase 8 (mesure réelle et version servie exigent un hôte déployé) ; DETTE-04 en Phase 9 (audit sur la build mise en ligne)
- [Roadmap v1.1]: critère 4G lu comme « Slow 4G simulé » (Lighthouse), mesure réelle consignée
- [Roadmap v1.1]: déploiement par releases datées + lien `current`, job dans `ci.yml`, build de production reconstruite, jamais d'artefact preview
- [Roadmap v1.1]: dépôt public depuis le 2026-11-04 : réviser l'ADR-051, la preview n'est jamais servie
- [09-05]: page de relecture locale = node:http sur 127.0.0.1 seulement, Host exact, Origin, jeton par lancement ; « Valider » appelle le même `marquer` que la ligne de commande ; un refus répond 409 avec le message, jamais d'écriture
- [10-04]: Erwan (2026-11-13, « Tout par défaut ») : D-08 option B (avertissement STATUT_PLUS_RECENT_NON_RELU, statuts qui changent relus dans la pull request avant fusion), D-09 règle au RUNBOOK seule, gel du 2026-12-13 18:00 au 2026-12-15 23:59, aucune recréation de la branche d'import après le 2026-12-13 12:00, fusion avec nouvelles personnes en brouillon permise, repli et relecture non fusionnée : reporter, import avant la fin de l'ouverture permis ; bloc « Décisions enregistrées » dans 10-04-SUMMARY.md
- [09.1-09]: Erwan (2026-11-13, « Suis ton avis ») a gardé P1, P5, P2, P3, P4 et P6 avec les textes du brouillon, refusé P2b et accepté la modification de M1-08 (hauteur égale des cartes) ; santé 375 px En bref 24 038 px, cible FIN-04 abaissée à cette valeur (21 500 px non atteints)
- [09.1-06]: marqueur de la sonde et du battement séparé du nom affiché (MARQUEUR_SONDE dans <meta name="generator">, proposition 5) ; premier écran de l'accueil testé avec la police large de la CI et sans le bandeau de préversion, lien vers la Méthode après les thèmes (proposition 1)
- [09.1-07]: bloc source compact (P2) garde titre et date en texte visible, liens du document en ligne, signalements « Signaler une erreur : par courriel, sur GitHub » (libellés en brouillon, mentions légales et Méthode alignées) ; P2 manque FIN-04 de 2 478 px, variante 2b construite (liens repliés derrière « Vérifier la source », touche C5) et manque encore de 982 px ; P4 (align-items: start) touche M1-08 ; décisions d'Erwan en 09.1-09
- [09.1-05]: le sélecteur de niveau reste sur toute page candidat, même sans mesure (M1-09 : gros caractères et niveau mémorisé en dépendent) ; seul l'accueil perd le rappel « Changer le niveau de lecture » ; pied : signalement, liens, puis informations, textes inchangés
- [09.1-04]: og:url et le lien canonique partagent une seule valeur (production, hors 404, depuis Astro.site) ; PARTAGE_INCORRECT refuse aussi toute image de partage qui serait chargée par une page ; aucune image avant 09.1-08
- [09.1-03]: nom du site dans `NOM_SITE` (src/lib/identite.ts), valeur inchangée ; la changer est la décision d'Erwan (lot B, proposition 5)
- [09.1-02]: page 404 publique par `@introuvable not file {path} {path}/` puis `rewrite * /404.html` et `file_server { status 404 }`, jamais `handle_errors` (aucune route d'erreur, niveau du journal des autres sites inchangé) ; 09-12 compare les drapeaux `errors` de `caddy adapt` avant et après
- [09-07]: le bloc public n'arrive sur le serveur que par l'étape site-public (codes 6 et 7) ; après le retrait de l'hôte technique, le marqueur /opt/rtp/essai-retire neutralise site-essai ; le test de restauration déduit ses étapes des blocs restaurés ; favicon.ico généré par scripts/favicon.ts, seul .ico admis par check-dist, servi en no-cache (no-store casse le bfcache)
- [Phase 9]: 09-15 : en production, une personne sans statut relu ou publié est absente (filtre statutAffiche === null dans construireCorpus, CANDIDAT_NON_RELU_EN_PRODUCTION dans check-dist, même définition ADR-041)
- [10-01]: les scripts lisent le YAML du dépôt par src/lib/content-core/yaml-plafonne.ts (copie légère de parseYaml, load.ts non importé pour garder ajv hors de la page Méthode, équivalence testée) ; liste blanche de huit fichiers dans tests/repo/yaml-plafonne.test.ts ; --wayback-missing s'arrête sur une source refusée

### Pending Todos

None yet.

### Blockers/Concerns

- Chemin critique humain (voir « Piste 0 » dans ROADMAP.md) : décision VPS (13 nov.), domaine et DNS (16 nov.), identité d'éditeur à Hetzner (16 nov.), relecture du thème santé (fin 1er déc.), juriste (avis 2 déc.)
- VPS Hetzner saturé (RAM 3,7 Go, disque 90 %) : aucun déploiement avant la décision et le snapshot
- Churn des statuts data.gouv autour du 10-13 déc. 2026 : import par PR relue (Phase 10), gel du 13 au 15
- Jalon spec : lots 1 à 3 avant le 2026-12-15 ; ouverture visée vers le 2026-12-05
- Base légale du droit de réponse (art. 6 IV ou 1-1 LCEN) et régime d'éditeur à vérifier avec un juriste

### Quick Tasks Completed

| # | Description | Date | Commit | Directory |
|---|-------------|------|--------|-----------|
| 261201-f0h | Motif automatique des désistements, aucun arrêt pour une décision d'entrée ou de désistement (décision d'Erwan du 2026-12-01) | 2026-12-01 | 5344d58 | [261201-f0h-motif-automatique-desistements](./quick/261201-f0h-motif-automatique-desistements/) |
| 261201-wmq | Sortie automatique des thèmes d'une personne qui se désiste : publier ignore ses mesures, pilote aligné, réserve de l'automate (décision d'Erwan du 2026-12-01) | 2026-12-02 | cca1ced | [261201-wmq-sortie-des-themes-apres-desistement](./quick/261201-wmq-sortie-des-themes-apres-desistement/) |
| 261203-0kr | Sources longues (extraits autour du nom, contrôles sur le texte complet) et délai de ci:local jamais rouge (réessai unique, arrêt transitoire ci_inachevee) | 2026-12-03 | 08c621e | [261203-0kr-sources-longues-et-delai-ci](./quick/261203-0kr-sources-longues-et-delai-ci/) |
| 261203-ch6 | L'automate met lui-même main en ligne (ci:local sur la tête, deploy:auto, alerte main_en_ligne) avant de traiter le jeu (décision d'Erwan du 2026-12-03) | 2026-12-03 | 7d873cb | [261203-ch6-mise-en-ligne-de-main-par-l-automate](./quick/261203-ch6-mise-en-ligne-de-main-par-l-automate/) |
| 261203-jlz | Faux rouges sous charge : maintenance git du gabarit de test coupée, sous-commande de l'automate tuée par délai = arrêt transitoire controle_inacheve, sortie gardée et code 3 de ci:local | 2026-12-03 | f857aec | [261203-jlz-faux-rouge-des-builds-sous-charge](./quick/261203-jlz-faux-rouge-des-builds-sous-charge/) |
| 261204-ibm | Aucun orphelin après un arrêt sur délai (arbre des descendants tué, étapes de ci:local isolées) et ports e2e libérés ou refus clair | 2026-12-04 | 9ffdf3b | [261204-ibm-serveurs-e2e-orphelins](./quick/261204-ibm-serveurs-e2e-orphelins/) |
| 261204-rcu | Import manuel de décembre remplacé par l'automate : retenue du 10 au 15 et gel d'import du 13 au 15 décembre supprimés, gels légaux inchangés, phase 10 close (décision d'Erwan du 2026-12-04) | 2026-12-04 | 37cb36d | [261204-rcu-abandon-de-l-import-manuel](./quick/261204-rcu-abandon-de-l-import-manuel/) |
| 261208-gbf | Reprise des brouillons : l'automate retente les deux agents sur les statuts qu'il a lui-même laissés en brouillon (marqueur git blame, 3 essais au plus, 1 par passage) | 2026-12-08 | ea5a8d6 | [261208-gbf-reprise-des-brouillons-par-les-agents](./quick/261208-gbf-reprise-des-brouillons-par-les-agents/) |
| 261211-3o6 | PR A : revue des mesures en brouillon par deux agents (relu, relecteur « deux agents d'IA Claude »), 15 mesures et 3 USD par passage (décision d'Erwan du 2026-12-11) | 2026-12-11 | 0a7e3f5 | [261211-3o6-revue-des-mesures-par-les-agents](./quick/261211-3o6-revue-des-mesures-par-les-agents/) |
| 261211-4n4 | PR B : ouverture automatique d'un thème quand tout est relu (un thème par passage, commit « publication(theme): <id> », strict d'abord, écartement désactivé) (décisions d'Erwan des 2026-12-11 et 2026-12-12) | 2026-12-12 | d25ade6 | [261211-4n4-ouverture-automatique-des-themes](./quick/261211-4n4-ouverture-automatique-des-themes/) |
| 261205-u6a | Le lanceur de la veille attend le réseau (30 essais au plus) avant le premier git fetch : plus de passage hors_ligne au réveil du Mac | 2026-12-05 | à fusionner | [261205-u6a-lanceur-attend-le-reseau](./quick/261205-u6a-lanceur-attend-le-reseau/) |
| 261205-w3k | Délais de ci:local élargis pour un Mac lent : étapes test et e2e 75 min, ci:local 105 puis 120 min, pire passage 4 h 55 (main) et 10 h 10 (avec le jeu) | 2026-12-05 | à fusionner | [261205-w3k-delais-ci-local-mac-lent](./quick/261205-w3k-delais-ci-local-mac-lent/) |
| 261208-c4k | Les agents citent une phrase continue, sans [...] (déclaration de Chevé restée en brouillon par citation_introuvable) | 2026-12-08 | à fusionner | [261208-c4k-citation-continue-sans-ellipse](./quick/261208-c4k-citation-continue-sans-ellipse/) |
| 261208-r7t | Le journal de la veille dit la raison d'un refus de déploiement (deux dernières lignes de deploy:auto avant resultat=) | 2026-12-08 | à fusionner | [261208-r7t-journal-raison-refus-deploiement](./quick/261208-r7t-journal-raison-refus-deploiement/) |
| 261208-w9d | La build de déploiement accepte une racine qui est un worktree lié (cause des deploiement_refuse de l'automate le 2026-12-08) | 2026-12-08 | à fusionner | [261208-w9d-build-deploiement-worktree-lie](./quick/261208-w9d-build-deploiement-worktree-lie/) |
| 261208-p5s | Les agents citent une phrase entière, sans aucun point de suspension (la reprise de Chevé a contourné [...] par […]) | 2026-12-08 | à fusionner | [261208-p5s-citation-une-phrase-entiere](./quick/261208-p5s-citation-une-phrase-entiere/) |
| 261211-k3m | Le lanceur attend un Mac calme (charge 5 min sous 10, aucun pytest, 2 h au plus) avant le fetch ; Mac éveillé sur secteur pour 8 h et 19 h | 2026-12-11 | à fusionner | [261211-k3m-lanceur-attend-un-mac-calme](./quick/261211-k3m-lanceur-attend-un-mac-calme/) |
| 261211-tc4 | Cibles tactiles de 44 px : noms de la grille d'un thème, liens « autres mesures » et fil d'Ariane (écran tactile ou étroit) | 2026-12-11 | à fusionner | [261211-tc4-cibles-tactiles-44px](./quick/261211-tc4-cibles-tactiles-44px/) |
| 261211-3qg | Recherche de thème ou de candidat sur le site public (champ sur l'accueil, /candidats/ et /themes/, index en HTML, repli sans JS, rien mémorisé ni envoyé) | 2026-12-11 | 6bf58e2 | [261211-3qg-recherche-theme-candidat](./quick/261211-3qg-recherche-theme-candidat/) |
| 261211-dei | Bloc de commandes de la page thème plus lisible (barre unique niveau et ordre, descriptions des niveaux, « Aller à un candidat » en bouton ; variante c du test A/B, décision d'Erwan du 2026-12-12) | 2026-12-11 | 8311373 | [261211-dei-bloc-commandes-theme](./quick/261211-dei-bloc-commandes-theme/) |
| 261211-g6z | Découpage de tests/veille/auto-passage.test.ts en 5 fichiers de durée équilibrée (77 tests, mêmes noms) pour que l'étape test de ci:local repasse sous sa limite | 2026-12-11 | ef730e3 | [261211-g6z-decoupage-de-auto-passage](./quick/261211-g6z-decoupage-de-auto-passage/) |
| 261211-pp7 | Plist de l'automate sans ProcessType Background (priorité la plus basse de macOS) : ci:local planifié 4 à 5 fois plus lent que lancé à la main | 2026-12-11 | à fusionner | [261211-pp7-planification-sans-priorite-basse](./quick/261211-pp7-planification-sans-priorite-basse/) |
| 261211-gzg | Découpage de tests/veille/auto.test.ts en 4 fichiers de durée équilibrée (84 tests, mêmes noms), après celui d'auto-passage : ci:local sous sa limite | 2026-12-11 | bdba9c2 | [261211-gzg-decoupage-de-auto-test](./quick/261211-gzg-decoupage-de-auto-test/) |
| 261212-fd1 | Le lanceur relève la limite de fichiers ouverts de launchd (256 contre 1 048 576 en terminal) : étape e2e de ci:local à 66 min et en échec dans le passage planifié | 2026-12-12 | à fusionner | [261212-fd1-limite-fichiers-ouverts-lanceur](./quick/261212-fd1-limite-fichiers-ouverts-lanceur/) |

## Deferred Items

Items acknowledged and deferred at v1.0 close on 2026-11-04 (Erwan: « Fix, then close »):

| Category | Item | Status |
|----------|------|--------|
| uat_gap | 03-HUMAN-UAT.md (relecture éditoriale du corpus, 3 scénarios) | partial |
| uat_gap | 05-HUMAN-UAT.md (critère 4G, parcours d'Erwan, constats S1/S2/S3, relecture) | partial |
| verification_gap | 03-VERIFICATION.md | human_needed |
| verification_gap | 05-VERIFICATION.md | human_needed |
| tech_debt | Wayback de erwan-rohou-programme-mei et erwan-rohou-communique-mei-candidature : instantanés du 2026-11-17 indexés mais illisibles, à relancer (--wayback-only) avant 09-11 ; l'outil n'en vérifie pas la lecture | open |
| tech_debt | W9 : Wayback des 3 sources Batho (HTTP 520 puis 429, à relancer), à résoudre avant de publier les mesures concernées (Phase 9) | open |

## Session Continuity

Last session: 2026-11-12T18:00:00.000Z
Stopped at: Completed 10-01-PLAN.md (commits locaux, non poussés : push groupé avec 10-02)
Resume file: None

## Operator Next Steps

- `/gsd:plan-phase 6` (et `/gsd:plan-phase 7` en parallèle)
