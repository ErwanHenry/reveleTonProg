---
phase: quick-261204-ibm-serveurs-e2e-orphelins
plan: 01
status: complete
subsystem: ci-locale
tags: [processus, ci-local, e2e, playwright, automate]
requirements: [LOC-01, AUTO-01, AUTO-02]
key-files:
  created:
    - scripts/lib/ports-e2e.ts
    - tests/scripts/ports-e2e.test.ts
  modified:
    - scripts/lib/processus.ts
    - tests/scripts/processus.test.ts
    - scripts/lib/veille/auto.ts
    - tests/veille/auto.test.ts
    - scripts/lib/ci-local.ts
    - scripts/ci-local.ts
    - tests/scripts/ci-local.test.ts
    - scripts/e2e.ts
    - docs/RUNBOOK.md
    - tests/repo/docs.test.ts
decisions:
  - "Arrêt par l'arbre de parenté relevé par ps avant le premier signal (groupe et session ne suffisent pas : Playwright lance son webServer et ses navigateurs avec setsid)"
  - "SIGKILL de phase 2 seulement si le pid a la même date de départ (lstart) qu'au relevé"
  - "Port e2e : seul un serveur e2e orphelin de ce worktree est arrêté ; un ascendant Playwright vivant (jusqu'à 4 niveaux, à cause de /bin/sh -c) donne « en cours », jamais un arrêt"
completed: 2026-12-04
---

# Quick 261204-ibm : serveurs e2e orphelins et arrêt de l'arbre complet

Un délai ou un signal d'arrêt tue désormais l'arbre complet des descendants (relevé `ps` avant le premier signal, SIGTERM puis SIGKILL aux survivants de même date de départ), les étapes de `ci:local` tournent en session isolée, `ci:local` arrête son arbre sur SIGINT ou SIGTERM, et `npm run e2e` libère un serveur e2e orphelin de ce worktree ou refuse tout autre occupant des ports 4173 et 4174 avant le premier build.

## Mécanisme confirmé

- Playwright 1.64.1 lance le webServer et les navigateurs par `launchProcess` avec `detached: true` (setsid : nouvelle session, nouveau groupe). Le runner ne les tue qu'en fin normale ou sur SIGINT ; tué par SIGTERM ou SIGKILL, il les laisse vivants.
- L'automate tuait le groupe de `ci-local` (`process.kill(-pid)`) : npm, e2e.ts, Playwright et ses workers mouraient, jamais le webServer ni les navigateurs. C'est l'origine des deux serveurs vus le 2026-12-04 sur 4173 et 4174.
- `ci-local` lançait ses étapes sans isolement (seul `npm` tué au délai) et sortait sur signal sans tuer ses descendants.

## Méthode

- `scripts/lib/processus.ts` : `lireProcessus` (`ps -A -o pid=,ppid=,pgid=,lstart=`, LC_ALL=C, sans shell), `arbreDe` pur (fermeture par ppid et par groupes menés par un membre ; jamais le processus courant ni ses ancêtres, jamais les pid 0 et 1 ; racine ancêtre du processus courant : rien ; groupe du processus courant jamais visé), `arreterArbre` et `arreterArbreSync` (Atomics.wait). `lancer` : un seul arrêt en deux phases, phase 2 plus tôt dès que tout le relevé est mort (pas de 100 ms), résolution de la promesse après la phase 2 ; filet de sortie d'un lancement isolé élargi aux descendants des restes du groupe. ps illisible : avertissement sur stderr et repli sur l'ancien comportement.
- `scripts/lib/ci-local.ts` : `isole: true` pour chaque étape de `lancerEtape` (git et `gitleaks version` inchangés).
- `scripts/ci-local.ts` : `surSignal` appelle `arreterArbreSync(process.pid, { inclureRacine: false, graceMs: 3_000 })` dans un try, puis rend le verrou et sort en 130 ou 143.
- `scripts/lib/ports-e2e.ts` : `portLibre`, `classerEcouteur` (pur), `libererPortsE2e`, `MESSAGE_ETRANGER`, `MESSAGE_EN_COURS` ; lecture par `lsof` et `ps` sans shell, env minimal, délai.
- `scripts/e2e.ts` : `await libererPortsE2e(...)` avant `materialiserCorpusM1` et tout build, sauf avec `E2E_BASE_URL` ; `process.exit(1)` si refus.
- RUNBOOK : puce e2e, puce « Délai d'une étape » de `ci:local`, panne « Port e2e pris », puce `ci_inachevee` (« tout l'arbre de processus »). Test de documentation épinglé sur les constantes du code.

## Tests ajoutés (durées mesurées sur ce Mac)

- `tests/scripts/processus.test.ts`, describe « arbre des descendants (quick 261204-ibm) » : 3 cas purs `arbreDe` (moins de 2 ms), `lireProcessus` (0,1 s), délai non isolé (8,2 s), délai isolé (8,2 s), intermédiaire qui ignore SIGTERM (8,2 s, signal SIGKILL), voisin non descendant épargné (8,3 s), arrêt par AbortSignal (5,3 s), `arreterArbreSync` sans la racine (3,4 s). Le cas existant « un descendant qui crée sa propre session … ne bloque pas la fin » reste vrai (descendant vivant après une fin normale).
- `tests/veille/auto.test.ts` : « délai dépassé : un petit-enfant d'une autre session (comme le webServer de Playwright) est tué aussi » (6,8 s). Rouge vérifié sur l'ancien code avant l'implémentation.
- `tests/scripts/ci-local.test.ts` : étapes npm et npx isolées, `gitleaks version` non isolé (2,3 s).
- `tests/scripts/ports-e2e.test.ts` : 3 groupes de cas purs `classerEcouteur` (dont worktree imbriqué, dist avec espace, `--sans-entete-csp`, ascendant Playwright), puis vrais processus sur des ports choisis par le système (jamais 4173 ni 4174) : port libre, orphelin arrêté et port libéré, serveur e2e d'une autre racine non tué, autre script dans ce worktree non tué (2,6 s au total).
- `tests/repo/docs.test.ts` : « port e2e pris (quick 261204-ibm) ».

## Commits

- 5de5efb fix(quick-261204-ibm): lancer() tue l'arbre complet des descendants sur délai ou arrêt
- 49e7a70 fix(quick-261204-ibm): étapes de ci:local isolées, arbre arrêté sur signal, ports e2e vérifiés avant le build
- 03c1f49 docs(quick-261204-ibm): RUNBOOK, panne port e2e pris et arrêt de l'arbre complet

## Deviations from Plan

1. **Ascendants Playwright (ajout accepté par l'orchestrateur)** : `commandeParent` porte les commandes des ascendants vivants, quatre niveaux au plus, une par ligne, et non le seul parent : le webServer passe par `/bin/sh -c`, le runner Playwright peut donc être le grand-parent. Plus prudent : un serveur dont un ascendant Playwright vit n'est jamais arrêté.
2. **Délai des tests réels de processus.ts** : 3 000 ms au lieu de 1 500 ms dans `tests/scripts/processus.test.ts`, pour que l'intermédiaire ait lancé ses petits-enfants même sur une machine chargée (faux rouge évité). Le cas de `auto.test.ts` garde 1 500 ms comme son voisin existant.
3. **Prudences ajoutées dans arbreDe** : une racine ancêtre du processus courant ne donne rien, et le groupe du processus courant n'est jamais pris comme graine ni signalé (`-groupe`). En phase 2, un groupe dont le meneur a un pid réutilisé (autre date de départ) est ignoré.
4. **RUNBOOK, message de Playwright** : écrit « …:4173/ is already used » (adresse locale de la boucle) au lieu de l'URL complète, parce que le test existant de la section « CI et déploiement depuis le Mac » refuse toute adresse IPv4 écrite. Le test de documentation épingle bien `is already used`.
5. Un commit par tâche (pas de commit RED séparé) comme le demandait le plan ; le rouge a été constaté avant l'implémentation.

## Known Stubs

Aucun.

## Threat Flags

Aucun nouveau : la surface (signaux, lecture ps et lsof) est celle du modèle de menaces du plan (T-ibm-01 à T-ibm-05), avec les mitigations appliquées.

## Vérification

- Tâche 1 : `processus`, `ci-local`, `auto`, `lancer`, `agent` : 173 tests verts (auto.test.ts environ 21 min sur cette machine) ; tsc propre.
- Tâche 2 : `ports-e2e`, `ci-local`, `ci-local-parite`, `processus`, `e2e-serveur` : 125 tests verts ; tsc propre.
- Tâche 3 : `docs.test.ts` 138 tests verts ; tirets longs du RUNBOOK : 2 (inchangé) ; `auto-statique` et `hote-en-dur` verts.
- Suite finale (`tests/scripts/*.test.ts tests/veille/auto*.test.ts tests/veille/lancer.test.ts tests/deploiement/agent.test.ts tests/repo/ci-local-parite.test.ts tests/repo/docs.test.ts tests/repo/auto-statique.test.ts tests/repo/hote-en-dur.test.ts`) : 694 tests, 692 verts. Les 2 échecs sont les crochets `after` « le dépôt réel est inchangé par les tests » de `tests/veille/auto.test.ts` et `tests/veille/auto-passage.test.ts`, qui ont vu ce SUMMARY, écrit par l'exécuteur pendant la suite et pas encore commité (`?? …/261204-ibm-SUMMARY.md`). Ce n'est pas un défaut du code ; l'arbre est propre après ce commit, et la suite complète de l'orchestrateur le confirmera.
- `npm run check` : 0 erreur, 0 avertissement.
- Le vrai `ci:local` n'a pas été lancé ; le verrou réel n'a été ni pris ni supprimé ; rien sous `~/.cache/rtp/` ni `~/.config/rtp/` ; ports 4173 et 4174 jamais touchés par les tests.
