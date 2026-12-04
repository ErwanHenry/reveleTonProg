---
phase: quick-261204-ibm-serveurs-e2e-orphelins
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - scripts/lib/processus.ts
  - tests/scripts/processus.test.ts
  - scripts/lib/veille/auto.ts
  - tests/veille/auto.test.ts
  - scripts/lib/ci-local.ts
  - scripts/ci-local.ts
  - tests/scripts/ci-local.test.ts
  - scripts/lib/ports-e2e.ts
  - tests/scripts/ports-e2e.test.ts
  - scripts/e2e.ts
  - docs/RUNBOOK.md
  - tests/repo/docs.test.ts
autonomous: true
requirements: [LOC-01, AUTO-01, AUTO-02]

must_haves:
  truths:
    - "Quand lancer() arrête un processus (délai dépassé ou signal d'arrêt), TOUS ses descendants meurent, y compris ceux qui ont changé de groupe ou de session (serveur webServer de Playwright, navigateurs) : relevé de l'arbre AVANT le premier signal, SIGTERM à tout le relevé, puis SIGKILL aux survivants après 5 s"
    - "Un processus qui n'est ni la racine ni un descendant relevé (ni le lanceur lui-même ni ses ancêtres) ne reçoit jamais de signal ; un pid réutilisé (date de départ différente) n'est jamais tué"
    - "Chaque étape de ci:local tourne en groupe isolé ; un délai d'étape tue l'arbre entier de l'étape (npm, node scripts/e2e.ts, Playwright, serveurs e2e, astro build)"
    - "ci-local qui reçoit SIGINT ou SIGTERM tue d'abord l'arbre de ses descendants (SIGTERM, SIGKILL après 3 s) puis rend le verrou et sort en 130 ou 143"
    - "Avant le premier build, scripts/e2e.ts vérifie les ports des jeux demandés : port libre, rien ; serveur e2e orphelin de CE worktree (node e2e/serveur.ts, dossier de travail égal à la racine, dist sous la racine, parent qui n'est pas un Playwright vivant), arrêté puis port revérifié ; tout autre processus : échec immédiat, code 1, message fixe avec port, pid et « processus étranger à ce worktree, non arrêté »"
    - "Les tests créent leurs propres processus et ports libres (jamais 4173 ni 4174), ne tuent que ces processus, et les tuent tous à la fin même en échec"
    - "Le RUNBOOK dit la panne « port e2e pris » et l'arrêt de l'arbre complet ; un test de documentation l'épingle sur les constantes du code"
  artifacts:
    - path: "scripts/lib/processus.ts"
      provides: "lireProcessus, arbreDe (pur), arreterArbre (asynchrone), arreterArbreSync ; lancer tue l'arbre relevé"
      contains: "export function arbreDe"
    - path: "scripts/lib/ports-e2e.ts"
      provides: "portLibre, classerEcouteur (pur), libererPortsE2e, MESSAGE_ETRANGER"
      contains: "export const MESSAGE_ETRANGER"
    - path: "tests/scripts/ports-e2e.test.ts"
      provides: "orphelin du worktree libéré, processus étranger non tué et message clair, vrais processus"
    - path: "tests/scripts/processus.test.ts"
      provides: "petit-enfant dans une autre session tué au délai, voisin non descendant épargné, arbreDe pur"
    - path: "docs/RUNBOOK.md"
      provides: "panne « port e2e pris », arrêt de l'arbre complet"
  key_links:
    - from: "scripts/lib/ci-local.ts lancerEtape"
      to: "lancer() de scripts/lib/processus.ts"
      via: "option isole: true"
      pattern: "isole: true"
    - from: "scripts/ci-local.ts surSignal"
      to: "arreterArbreSync(process.pid"
      via: "appel synchrone avant rendre() et process.exit"
      pattern: "arreterArbreSync\\(process\\.pid"
    - from: "scripts/e2e.ts (avant materialiserCorpusM1 et tout build)"
      to: "libererPortsE2e de scripts/lib/ports-e2e.ts"
      via: "await au niveau du module, exit(1) si refus"
      pattern: "libererPortsE2e\\("
    - from: "lancer() arreter()"
      to: "arbreDe(lireProcessus(), enfant.pid, ...)"
      via: "relevé avant SIGTERM"
      pattern: "arbreDe\\("
---

<objective>
Plus aucun processus orphelin quand l'automate ou `ci:local` arrête une exécution sur délai ou sur signal (serveurs e2e, builds astro, Playwright et navigateurs compris), et ports e2e 4173/4174 libérés (orphelin de ce worktree) ou erreur claire (processus étranger) avant l'étape e2e.

Purpose: le passage de l'automate du 2026-12-04 (d66566c) a échoué en e2e sur « http://127.0.0.1:4173/ is already used » (et 4174) : deux `node e2e/serveur.ts …/veille/auto/dist-e2e/m1` et `/reel` vivaient depuis 12 et 14 h, laissés par des `ci:local` tués par leur délai.

Mécanisme confirmé dans le code installé (lu par le planificateur) :
- `node_modules/playwright/lib/runner/index.js` (1.64.1, lignes 870 à 893) : le webServer est lancé par `launchProcess` de `playwright-core/lib/coreBundle.js` (ligne 10023) avec `detached: process.platform !== "win32"` et `shell: true` : setsid, donc nouvelle SESSION et nouveau groupe. Il n'est tué que par `gracefullyClose` (fin normale) ou par le gestionnaire `exit` de Node ; le runner n'installe un gestionnaire que pour SIGINT (FixedNodeSIGINTHandler), pas pour SIGTERM. Un Playwright tué par SIGTERM (sans gestionnaire : aucun `exit`) ou SIGKILL laisse son serveur vivant. Les navigateurs passent par le même `launchProcess` (session à part). Les workers sont lancés `detached: false` (même groupe que le runner).
- `scripts/lib/ci-local.ts` lancerEtape (ligne 659) : étapes lancées sans `isole` ; `lancer()` non isolé ne tue que `enfant.kill(signal)` (le seul `npm`). `node scripts/e2e.ts` lance Playwright et astro par `spawnSync` : tué, il laisse ses enfants.
- `scripts/lib/veille/auto.ts` lancementCiLocal (ligne 157) : `isole: true`, donc `process.kill(-pid)` du groupe de ci-local : atteint npm, e2e.ts, Playwright et ses workers, jamais le webServer ni les navigateurs (autre session). C'est l'origine des deux serveurs vus le 2026-12-04.
- `scripts/ci-local.ts` surSignal : `process.exit` immédiat, aucun descendant tué.

Méthode choisie (et pourquoi) : un groupe ou une session ne suffit pas, puisque Playwright crée lui-même une nouvelle session ; seule la parenté (ppid) relie le serveur à l'étape, et elle se perd dès que le parent meurt (rattachement à launchd). Donc : relevé `ps -A -o pid=,ppid=,pgid=,lstart=` AVANT le premier signal, fermeture par ppid et par groupes menés par un membre du relevé, SIGTERM à tous, puis SIGKILL après 5 s aux seuls membres du relevé encore là avec la même date de départ (pid non réutilisé) et à leurs nouveaux descendants. Chaque étape de ci-local est EN PLUS lancée en groupe isolé (filet CR-01 existant : à la sortie de l'étape, les restes de son groupe et leurs descendants sont tués), et ci-local tue l'arbre de ses descendants sur signal. Les ports sont vérifiés à part, dans `scripts/e2e.ts`, pour les orphelins plus anciens que ce correctif (ou laissés par un `kill -9` de l'automate lui-même).

Output: tueur d'arbre dans processus.ts, ci-local câblé, module ports-e2e.ts appelé par e2e.ts, tests avec de vrais processus, RUNBOOK et test de documentation.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@./CLAUDE.md
@scripts/lib/processus.ts
@scripts/lib/ci-local.ts
@scripts/ci-local.ts
@scripts/e2e.ts
@playwright.config.ts
@e2e/serveur.ts
@tests/scripts/processus.test.ts

CONTRAINTES (orchestrateur, non négociables) :
- Node 24 seulement : toute commande par `fnm exec --using=24 …`. node:test. Aucune dépendance npm, aucun appel réseau externe (les tests n'écoutent que sur 127.0.0.1).
- Ne jamais lancer le vrai `ci:local` (ni `npm run ci:local`), ne jamais prendre ni supprimer `~/.cache/rtp/ci/.verrou`. Aucune écriture dans `~/.config/rtp/` ni `~/.cache/rtp/` (les tests passent `home` vers un dossier temporaire). Ni fusion, ni déploiement, ni `--reprendre`, ni accès serveur. Ne pas lancer `npm run e2e` complet (builds astro lourds) : e2e.ts est vérifié par `tsc` et grep.
- Ne tuer AUCUN processus réel hors de ceux créés par les tests. Ne pas toucher aux ports 4173/4174 dans les tests.
- Hors périmètre : `tests/repo/deploiement-local.test.ts` (corrigé ailleurs, branche fix/test-graphe-imports-veille) ; s'il échoue, ne pas le modifier.
- Ni tiret long ni demi-cadratin dans le code, les tests et les textes ajoutés ; mots interdits (« extrême », « populiste », « irresponsable », « courageux », « enfin ») exclus ; aucun texte public nouveau (rien sous src/).
- processus.ts et ports-e2e.ts n'importent que des modules `node:` (ports-e2e.ts importe aussi processus.ts) : le processus de déploiement importe processus.ts.
- Branche `ci/groupe-processus-e2e` du worktree courant. Un commit par tâche, message `fix(quick-261204-ibm): …` (tâche 3 : `docs(quick-261204-ibm): …`), terminé par la ligne `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Pas de push.

Formats vérifiés sur ce Mac par le planificateur :
- `LC_ALL=C ps -A -o pid=,ppid=,pgid=,lstart=` : lignes du type `  117     1   117 Tue Nov 10 19:11:17 2026    ` (espaces en fin de ligne : trim). procps (Linux, CI GitHub) accepte les mêmes mots-clés.
- `ps -ww -o command= -p <pid>` : ligne de commande complète.
- `lsof -a -p <pid> -d cwd -Fn` : lignes `p<pid>`, `fcwd`, `n<chemin>` (chemin réel). `lsof -nP -iTCP:<port> -sTCP:LISTEN -Fp` : lignes `p<pid>`, code 1 si personne n'écoute. lsof 4.91 dans /usr/sbin.
- Le webServer de playwright.config.ts est `node e2e/serveur.ts "<dist>" <port>` lancé par `/bin/sh -c` avec cwd = racine du dépôt ; e2e.ts passe un dist absolu `path.join(REPO_ROOT, 'dist-e2e', jeu)`. La ligne vue par ps est donc `node e2e/serveur.ts /chemin/absolu/dist-e2e/m1 4173` (guillemets retirés par le shell).

<interfaces>
Existant, scripts/lib/processus.ts :
- `export interface Lancement { commande; args; cwd; env; entree?; delaiMs; libelle; heriter?; copier?; isole?; arret?: AbortSignal }`
- `export interface Resultat { code; signal; stdout; stderr; dureeMs; delaiDepasse }`
- `export type Lanceur = (l: Lancement) => Promise<Resultat>` ; `export const lancer: Lanceur` ; `export function envDeBase(source?)` ; constante interne `GRACE_KILL_MS = 5_000`.

À créer dans scripts/lib/processus.ts (contrats utilisés par les tâches 2 et 3) :
- `export interface ProcessusVu { pid: number; ppid: number; pgid: number; debut: string }`
- `export function lireProcessus(): ProcessusVu[] | null`
- `export function arbreDe(table: readonly ProcessusVu[], racine: number, options: { groupe?: number; inclureRacine: boolean }): ProcessusVu[]`
- `export function arreterArbre(racine: number, options: { groupe?: number; inclureRacine: boolean; graceMs: number }): Promise<void>`
- `export function arreterArbreSync(racine: number, options: { groupe?: number; inclureRacine: boolean; graceMs: number }): void`

À créer dans scripts/lib/ports-e2e.ts :
- `export const MESSAGE_ETRANGER = 'processus étranger à ce worktree, non arrêté'`
- `export const MESSAGE_EN_COURS = "serveur e2e d'une exécution Playwright en cours, non arrêté"`
- `export interface Ecouteur { pid: number; commande: string; cwd: string | null; ppid: number; commandeParent: string | null }`
- `export function portLibre(port: number): Promise<boolean>`
- `export function classerEcouteur(e: Ecouteur, port: number, racine: string): { verdict: 'orphelin' | 'en_cours' | 'etranger'; motif: string }`
- `export function libererPortsE2e(ports: readonly number[], racine: string, ecrire?: (l: string) => void): Promise<{ ok: boolean; messages: string[] }>`
</interfaces>
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Tâche 1 : tuer l'arbre complet des descendants dans lancer() (relevé avant signal, SIGTERM puis SIGKILL)</name>
  <files>scripts/lib/processus.ts, tests/scripts/processus.test.ts, scripts/lib/veille/auto.ts, tests/veille/auto.test.ts</files>
  <read_first>
    - scripts/lib/processus.ts (en entier : tuer, arreter, minuteur, terminer, branche isole sur 'exit', attenteFermeture)
    - tests/scripts/processus.test.ts (en entier : helpers temp, vivant, pgid, lirePid, attendreMort, nettoyage after ; le cas « descendant qui crée sa propre session … ne bloque pas la fin » qui affirme que ce descendant RESTE vivant après une fin normale : il doit rester vrai)
    - scripts/lib/veille/auto.ts lignes 150 à 170 (commentaire de lancementCiLocal) et tests/veille/auto.test.ts lignes 860 à 915 (test réel « délai dépassé : tout le groupe de ci-local est tué, petit-enfant compris »)
    - node_modules/playwright-core/lib/coreBundle.js lignes 10023 à 10040 (spawn detached du webServer et des navigateurs)
  </read_first>
  <behavior>
    - arbreDe (pur, table factice) : racine 100 ; 101 (ppid 100) ; 102 (ppid 101, pgid 102, nouvelle session) ; 103 (ppid 1, pgid 102 : enfant de 102 dont le parent intermédiaire est mort) ; 200 (ppid 1, sans lien) ; le processus courant et ses ancêtres. Attendu avec inclureRacine true : 100, 101, 102, 103 ; jamais 200, jamais process.pid ni ses ancêtres. Avec inclureRacine false : 101, 102, 103. Avec groupe 100 : un 104 (ppid 1, pgid 100) est inclus, ainsi que ses descendants.
    - lancer non isolé, délai 1 500 ms, enfant node qui lance un petit-enfant `detached: true` (nouvelle session, comme le webServer) qui IGNORE SIGTERM et un second petit-enfant ordinaire : delaiDepasse true, les deux petits-enfants morts au plus 10 s après la résolution.
    - même cas avec isole: true.
    - l'enfant intermédiaire ignore SIGTERM et meurt seulement au SIGKILL : son petit-enfant d'une autre session est mort aussi (relevé fait avant le premier signal).
    - un voisin non descendant (sleep lancé par le test lui-même, detached) reste vivant après le délai d'un autre lancement.
    - arrêt par AbortSignal (WR-05) : petit-enfant d'une autre session tué aussi.
    - arreterArbreSync(pid d'un processus réel, inclureRacine false) : enfant et petit-enfant d'une autre session morts au retour, la racine vivante.
    - existant inchangé : un descendant sorti du groupe d'un processus qui se termine NORMALEMENT (sans délai ni arrêt) reste vivant (limite documentée du filet de fin, ppid déjà perdu).
    - auto.test.ts : nouveau cas réel à côté de celui de la ligne 887 : faux ci-local qui lance un petit-enfant `detached: true` ignorant SIGTERM (comme le webServer de Playwright) et sort en 143 sur SIGTERM ; lancementCiLocal(…, 1_500) : issue `delai`, petit-enfant mort.
  </behavior>
  <action>
Dans scripts/lib/processus.ts, n'importer que des modules node: (ajouter spawnSync de node:child_process). Ajouter :

1. `lireProcessus()` : spawnSync de `ps` avec les arguments `-A`, `-o`, `pid=,ppid=,pgid=,lstart=`, shell false, encoding utf8, timeout 10 000 ms, env `{ PATH: process.env.PATH ?? '/usr/bin:/bin', LC_ALL: 'C' }`. Code non nul, erreur ou sortie vide : null. Chaque ligne trimée, lue par l'expression `^(\d+)\s+(\d+)\s+(\d+)\s+(.+)$` (debut = 4e groupe trimé) ; lignes illisibles ignorées.

2. `arbreDe(table, racine, { groupe, inclureRacine })` pure : graines = la racine si présente dans la table, plus, si `groupe` est défini, tous les processus de pgid égal à `groupe`. Fermeture jusqu'à point fixe : un processus entre si son ppid est un pid de l'ensemble, OU si son pgid est le pid d'un membre de l'ensemble qui mène son groupe (membre.pgid === membre.pid). Exclure toujours process.pid et la chaîne de ses ancêtres (remontée par ppid dans la table jusqu'à 1 ou 0), et les pid 0 et 1. Retirer la racine du résultat si inclureRacine est false (elle reste une graine pour la fermeture). Commentaire : pourquoi l'inclusion par groupe mené reste sûre (un groupe ne contient que des processus de la même session que son meneur ; le meneur est un descendant relevé ; un pgid n'est pas réutilisé tant que le groupe a un membre).

3. Phases d'arrêt partagées (fonctions internes) :
   - phase 1 : table = lireProcessus() ; relevé = arbreDe(table, racine, options) ; envoyer SIGTERM à chaque pid du relevé (process.kill, ESRCH et EPERM ignorés) ; si `groupe` est défini, aussi process.kill(-groupe, 'SIGTERM') (ignoré si le groupe est vide) ; si la table est null (ps absent), avertissement sur stderr « relevé des processus impossible (ps) : seul le processus et son groupe sont arrêtés » puis repli sur l'ancien comportement (groupe si défini, sinon la racine seule).
   - phase 2 : nouvelle table ; survivants = membres du relevé encore présents avec le MÊME `debut` (pid non réutilisé) ; cibles = survivants plus arbreDe de chaque survivant (inclureRacine true) plus les processus dont le pgid est le pid d'un meneur de groupe du relevé de phase 1 ; SIGKILL à chaque cible (erreurs ignorées), et SIGKILL au groupe `-groupe` si défini.
   - `arreterArbre` (asynchrone) : phase 1, puis attente par pas de 100 ms jusqu'à graceMs ou jusqu'à ce qu'aucun membre du relevé ne soit encore présent avec le même debut (lecture `process.kill(pid, 0)` à chaque pas, une table `ps` seulement à la fin), puis phase 2.
   - `arreterArbreSync` : même chose, attente par Atomics.wait sur un Int32Array(SharedArrayBuffer(4)) par pas de 100 ms (bloque volontairement : sert dans un gestionnaire de signal juste avant process.exit).

4. Dans `lancer` : remplacer la fonction `tuer` et `arreter` par un seul arrêt en deux phases, déclenché une seule fois (drapeau), avec racine = enfant.pid, inclureRacine true, groupe = enfant.pid si isole. Le délai entre les phases reste GRACE_KILL_MS (5 000 ms) mais la phase 2 part plus tôt dès que tout le relevé est mort (pas de 100 ms). Le minuteur de la phase 2 n'est PAS unref (sinon Node peut sortir avant la phase 2) et `terminer` ne l'annule plus : si un arrêt est en cours, la résolution de la promesse attend la fin de la phase 2 (terminer mémorise code et signal, la phase 2 résout). Branche isole sur 'exit' : au lieu du seul process.kill(-pid, 'SIGKILL'), relever arbreDe(table, enfant.pid, { groupe: enfant.pid, inclureRacine: false }) et envoyer SIGKILL à chacun puis au groupe (filet CR-01 élargi : les restes du groupe ET leurs descendants d'une autre session, ex. le webServer d'un Playwright encore vivant) ; le délai attenteFermeture reste. Mettre à jour le commentaire de l'option `isole` (le filet ne rate plus que le descendant d'un processus déjà sorti normalement, dont la parenté est perdue) et l'en-tête du fichier.

5. scripts/lib/veille/auto.ts : seulement le commentaire au-dessus de lancementCiLocal (lignes 152 à 154) : à l'expiration du délai, tout l'ARBRE de ci-local est tué, descendants sortis du groupe compris (serveur web et navigateurs de Playwright, quick 261204-ibm). Aucun changement de code ni de délai.

6. Tests : ajouter à tests/scripts/processus.test.ts les cas du bloc behavior (describe « arbre des descendants (quick 261204-ibm) »), avec processus factices `process.execPath -e …` écrivant leurs pid dans des fichiers d'un dossier temp() ; chaque pid lu par lirePid (donc tué dans after) ; dans after, tuer aussi les groupes (`process.kill(-pid, 'SIGKILL')` entouré de try) pour les processus détachés. Ajouter à tests/veille/auto.test.ts le cas réel du petit-enfant détaché (même structure que le test de la ligne 887, le pid poussé dans `pids`). Écrire les tests d'abord (rouges sur l'ancien code pour le petit-enfant détaché), puis le code.
  </action>
  <verify>
    <automated>cd /Users/erwanhenry/claude-projects/reveleTonProg/.claude/worktrees/admiring-torvalds-b343d6 && TZ=Europe/Paris fnm exec --using=24 node --test --test-concurrency=1 tests/scripts/processus.test.ts tests/scripts/ci-local.test.ts tests/veille/auto.test.ts tests/veille/lancer.test.ts tests/deploiement/agent.test.ts && grep -c "export function arbreDe" scripts/lib/processus.ts && ! grep -n -e $'\xe2\x80\x93' -e $'\xe2\x80\x94' scripts/lib/processus.ts tests/scripts/processus.test.ts scripts/lib/veille/auto.ts && fnm exec --using=24 npx tsc --noEmit -p .</automated>
  </verify>
  <done>Tests verts ; un petit-enfant d'une autre session (comme le webServer de Playwright) meurt au délai et à l'arrêt, que le lancement soit isolé ou non ; un voisin non descendant survit ; arreterArbreSync exporté et testé ; tsc propre ; aucun processus de test restant (`pgrep -f rtp-processus-` vide).</done>
</task>

<task type="auto" tdd="true">
  <name>Tâche 2 : étapes de ci:local isolées, arrêt de l'arbre sur signal, ports e2e libérés ou refusés avant le build</name>
  <files>scripts/lib/ci-local.ts, scripts/ci-local.ts, tests/scripts/ci-local.test.ts, scripts/lib/ports-e2e.ts, tests/scripts/ports-e2e.test.ts, scripts/e2e.ts</files>
  <read_first>
    - scripts/lib/ci-local.ts lignes 640 à 700 (lancerEtape) et lignes 1 à 16 (en-tête)
    - scripts/ci-local.ts (surSignal, lignes 125 à 135)
    - tests/scripts/ci-local.test.ts lignes 160 à 235 (fauxLanceur, ciLocale)
    - scripts/e2e.ts (en entier) et playwright.config.ts lignes 1 à 10 et 70 à 80 (E2E_BASE_URL, webServer)
    - tests/helpers/validate-yaml.ts ligne 7 (REPO_ROOT)
    - scripts/lib/processus.ts tel que livré par la tâche 1 (arreterArbre, arreterArbreSync, lireProcessus)
  </read_first>
  <behavior>
    - ci-local : toute étape lancée par lancerEtape (commandes npm et npx, y compris `npm run ids … --base`) reçoit `isole: true` ; les appels git et `gitleaks version` restent sans isole.
    - classerEcouteur (pur) : commande `node e2e/serveur.ts <racine>/dist-e2e/m1 4173`, cwd = racine, ppid 1 : orphelin ; même chose avec `/chemin/vers/node`, avec `<racine>/e2e/serveur.ts`, avec un dist relatif `dist-e2e/reel` ou suivi de ` --sans-entete-csp` : orphelin ; dist hors de la racine, cwd différent (autre worktree, y compris un worktree imbriqué sous la racine), cwd null, port de la ligne différent du port vérifié, autre script, autre exécutable : etranger ; parent vivant dont la commande contient `playwright` : en_cours.
    - libererPortsE2e, vrai processus : port libre choisi par le test : ok, aucun message, aucun lsof nécessaire.
    - orphelin du worktree : faux serveur lancé `detached` avec cwd = racine temporaire (copie minimale `e2e/serveur.ts` qui écoute sur 127.0.0.1), dist sous la racine : arrêté, port libre après, message « serveur e2e orphelin de ce worktree arrêté (port N, pid P) », ok true.
    - processus étranger (même faux serveur mais cwd et dist dans une AUTRE racine temporaire ; et un second cas : serveur `node -e` quelconque avec cwd = racine) : ok false, message qui contient le port, le pid et MESSAGE_ETRANGER, processus toujours vivant après l'appel.
  </behavior>
  <action>
1. scripts/lib/ci-local.ts, lancerEtape : ajouter `isole: true` au Lancement des étapes (nouvelle session et groupe par étape ; le délai d'une étape tue maintenant son arbre complet via la tâche 1). Une ligne de commentaire : pourquoi (quick 261204-ibm : le webServer de Playwright change de session ; un délai d'étape ne tuait que npm). Ajouter dans tests/scripts/ci-local.test.ts un test : exécution complète avec fauxLanceur, chaque appel dont la commande est `npm` ou `npx` a `isole === true`, l'appel `gitleaks version` n'a pas isole.

2. scripts/ci-local.ts, surSignal : avant `rendre()`, appeler `arreterArbreSync(process.pid, { inclureRacine: false, graceMs: 3_000 })` entouré d'un try/catch qui n'empêche jamais la sortie. Commentaire : 3 s, plus court que les 5 s de l'automate, pour rendre le verrou avant son SIGKILL ; les étapes isolées ne reçoivent plus le Ctrl-C du terminal, c'est ci-local qui les arrête. Mettre à jour la phrase de l'AIDE seulement si elle parle des signaux (sinon ne pas y toucher).

3. Créer scripts/lib/ports-e2e.ts (imports node: et ../lib/processus.ts seulement ; en-tête qui cite le constat du 2026-12-04 et la règle : jamais tuer un processus étranger au worktree) :
   - `portLibre(port)` : net.createServer().listen({ port, host: '127.0.0.1', exclusive: true }) ; 'listening' : fermer puis true ; erreur EADDRINUSE : false ; autre erreur : rejet.
   - lecture d'un écouteur : `lsof -nP -iTCP:<port> -sTCP:LISTEN -Fp` (spawnSync, timeout 20 000 ms, env PATH avec /usr/sbin ajouté) → pids des lignes `p<n>` ; pour chacun, commande par `ps -ww -o command= -p <pid>`, ppid par `ps -o ppid= -p <pid>`, cwd par `lsof -a -p <pid> -d cwd -Fn` (ligne `n…`, null sinon), commandeParent par ps sur le ppid si ppid > 1 (null sinon).
   - `classerEcouteur(e, port, racine)` pur, racine déjà réelle (realpath fait par l'appelant) : orphelin seulement si TOUT est vrai : le premier mot de la commande a pour nom de base `node` ; la commande contient, après ce premier mot et d'éventuelles options commençant par `-`, le script `e2e/serveur.ts` ou `<racine>/e2e/serveur.ts` suivi d'une espace ; le reste, une fois retiré un ` --sans-entete-csp` final, se termine par une espace puis exactement `String(port)` ; le dist (entre les deux, trimé, non vide) résolu par path.resolve(cwd, dist) commence par racine + path.sep ; cwd === racine. Puis, si commandeParent n'est pas null et contient `playwright` : en_cours (jamais tué : exécution vivante). Sinon tout autre cas : etranger, avec un motif court (« dossier de travail différent », « dist hors du worktree », « pas un serveur e2e », « port différent »).
   - `libererPortsE2e(ports, racine, ecrire = console.error)` : racine = realpathSync(racine). Pour chaque port : portLibre true → rien. Sinon lire les écouteurs ; aucun pid lisible → message `e2e : port N pris, processus introuvable par lsof : non arrêté`, ok false. Si UN écouteur n'est pas orphelin → aucun arrêt pour ce port, message `e2e : port N pris par le pid P (<commande>) : MESSAGE_ETRANGER` (ou MESSAGE_EN_COURS), ok false. Si tous orphelins → `arreterArbre(pid, { inclureRacine: true, graceMs: 5_000 })` pour chacun, puis attendre portLibre jusqu'à 10 s (pas de 200 ms) ; message `e2e : serveur e2e orphelin de ce worktree arrêté (port N, pid P)` ; port encore pris → `e2e : port N toujours pris après l'arrêt du serveur orphelin (pid P)`, ok false. Chaque message passe aussi par `ecrire`. Retour { ok, messages }.

4. scripts/e2e.ts : après le calcul de `jeux` et AVANT le `try` (donc avant materialiserCorpusM1 et tout build), si `process.env.E2E_BASE_URL` est absent ou vide (sinon aucun serveur local, playwright.config.ts mode distant) : `const ports = await libererPortsE2e(jeux.map((j) => PORTS[j]), REPO_ROOT)` ; si `!ports.ok`, `process.exit(1)` (le message est déjà écrit). Mettre à jour le commentaire d'en-tête (ports vérifiés avant le build, orphelin de ce worktree arrêté, processus étranger refusé). Sur la CI GitHub les ports sont libres : lsof n'est jamais appelé.

5. Créer tests/scripts/ports-e2e.test.ts : tests purs de classerEcouteur (cas du bloc behavior, racine factice `/r/wt` et worktree imbriqué `/r/wt/.claude/worktrees/x`) ; tests avec vrais processus : ports choisis par `net.createServer().listen(0, '127.0.0.1')` puis fermés (jamais 4173 ni 4174) ; racines temporaires réelles (realpathSync(mkdtempSync(path.join(tmpdir(), 'rtp-ports-e2e-')))) contenant `e2e/serveur.ts` minimal (createServer de node:http qui répond `ok`, listen sur Number(process.argv[3]) et 127.0.0.1) et `dist-e2e/m1/` ; faux serveurs lancés `spawn(process.execPath, ['e2e/serveur.ts', dist, String(port)], { cwd, detached: true, stdio: 'ignore' })` puis unref, attente que portLibre devienne false (10 s au plus) ; pid noté et, dans after, `process.kill(-pid, 'SIGKILL')` et `process.kill(pid, 'SIGKILL')` entourés de try, puis rmSync des dossiers. Les cas qui ont besoin de lsof sont sautés avec la raison « lsof absent » seulement hors macOS quand spawnSync('lsof', ['-v']) rend ENOENT ; sur macOS jamais sautés.
  </action>
  <verify>
    <automated>cd /Users/erwanhenry/claude-projects/reveleTonProg/.claude/worktrees/admiring-torvalds-b343d6 && TZ=Europe/Paris fnm exec --using=24 node --test --test-concurrency=1 tests/scripts/ports-e2e.test.ts tests/scripts/ci-local.test.ts tests/repo/ci-local-parite.test.ts tests/scripts/processus.test.ts tests/scripts/e2e-serveur.test.ts && grep -c "isole: true" scripts/lib/ci-local.ts && grep -c "arreterArbreSync(process.pid" scripts/ci-local.ts && grep -c "libererPortsE2e(" scripts/e2e.ts && ! grep -n -e $'\xe2\x80\x93' -e $'\xe2\x80\x94' scripts/lib/ports-e2e.ts tests/scripts/ports-e2e.test.ts scripts/e2e.ts scripts/ci-local.ts scripts/lib/ci-local.ts && fnm exec --using=24 npx tsc --noEmit -p . && test -z "$(pgrep -f rtp-ports-e2e-)"</automated>
  </verify>
  <done>Étapes de ci-local isolées (test) ; surSignal tue l'arbre avant de rendre le verrou ; orphelin du worktree arrêté et port libéré, processus étranger vivant et message fixe avec port, pid et « processus étranger à ce worktree, non arrêté » (tests avec vrais processus) ; e2e.ts vérifie les ports avant tout build, sauf en mode distant ; aucun processus de test restant.</done>
</task>

<task type="auto">
  <name>Tâche 3 : RUNBOOK (panne « port e2e pris », arrêt de l'arbre) et test de documentation</name>
  <files>docs/RUNBOOK.md, tests/repo/docs.test.ts</files>
  <read_first>
    - docs/RUNBOOK.md lignes 151 à 165 (« Tests navigateur (e2e) »), 878 à 888 (« Contrôler : npm run ci:local »), 917 à 930 (« Pannes » de « CI et déploiement depuis le Mac »), 1146 à 1150 (« Pannes » de l'automate, puce `ci_inachevee` qui dit « tout le groupe de processus »)
    - tests/repo/docs.test.ts lignes 1 à 30 (imports), 415 à 430 (sectionRunbook), 1115 à 1170 (describe « documentation (phase 9.2) : CI et déploiement depuis le Mac »), 1337 à 1342 (modèle d'un test qui épingle une constante du code)
    - scripts/lib/ports-e2e.ts (MESSAGE_ETRANGER, MESSAGE_EN_COURS) livré par la tâche 2
  </read_first>
  <action>
1. docs/RUNBOOK.md, « Tests navigateur (e2e) » : une puce : avant le premier build, `npm run e2e` vérifie les ports 4173 (m1) et 4174 (reel) ; un serveur `node e2e/serveur.ts` orphelin de ce worktree (dossier de travail égal au worktree, dist sous le worktree, aucun Playwright vivant pour parent) est arrêté ; tout autre processus fait échouer tout de suite avec le message « processus étranger à ce worktree, non arrêté » (port et pid nommés) ; rien n'est vérifié en mode distant (`E2E_BASE_URL`).

2. « Contrôler : npm run ci:local » : dans la puce « Délai d'une étape », ajouter : chaque étape tourne dans sa propre session ; à son délai, ou sur Ctrl-C ou SIGTERM reçu par `ci:local`, tout l'arbre de ses descendants est arrêté (SIGTERM, SIGKILL après 5 s pour une étape, 3 s pour `ci:local` lui-même), serveurs e2e, builds astro, Playwright et navigateurs compris, même s'ils ont changé de groupe ou de session (quick 261204-ibm). Jamais un processus qui n'en descend pas.

3. « Pannes » de « CI et déploiement depuis le Mac » : nouvelle puce « Port e2e pris » : cite le message de Playwright « http://127.0.0.1:4173/ is already used » (constat du 2026-12-04 : deux serveurs `node e2e/serveur.ts …/veille/auto/dist-e2e/m1` et `/reel` laissés depuis 12 et 14 h par des `ci:local` de l'automate tués par leur délai, quand seul leur groupe était arrêté) ; depuis le quick 261204-ibm, l'orphelin de ce worktree est arrêté seul ; le message « processus étranger à ce worktree, non arrêté » nomme le port et le pid : identifier le processus (`lsof -nP -iTCP:4173 -sTCP:LISTEN`, puis `ps -ww -o command= -p <pid>` et `lsof -a -p <pid> -d cwd`), et s'il s'agit d'un serveur e2e d'un autre worktree (celui de l'automate, `~/.cache/rtp/veille/auto`, ou un worktree d'agent), l'arrêter avec `kill <pid>` seulement après avoir vérifié qu'aucun `ci:local` ni `npm run e2e` n'y tourne ; « serveur e2e d'une exécution Playwright en cours, non arrêté » : attendre la fin de l'autre exécution.

4. « Pannes » de l'automate, puce `ci_inachevee` : remplacer « tout le groupe de processus de la première exécution est arrêté » par « tout l'arbre de processus de la première exécution est arrêté, serveurs e2e et navigateurs compris (quick 261204-ibm) ». Ne rien changer d'autre (75 min et 90 min restent).

5. tests/repo/docs.test.ts : importer MESSAGE_ETRANGER et MESSAGE_EN_COURS de ../../scripts/lib/ports-e2e.ts ; dans le describe « documentation (phase 9.2) : CI et déploiement depuis le Mac », ajouter un test « port e2e pris (quick 261204-ibm) » : la section contient MESSAGE_ETRANGER, MESSAGE_EN_COURS, `is already used`, `4173`, `4174`, `lsof -nP -iTCP:4173 -sTCP:LISTEN`, et « tout l'arbre » ; sectionRunbook('Tests navigateur (e2e)') contient MESSAGE_ETRANGER ; la section « Mise à jour autonome des statuts » ne contient plus « tout le groupe de processus de la première exécution ». Aucun tiret long ni demi-cadratin ajouté : le compte total du RUNBOOK reste 2 (titre et ligne Hetzner, déjà présents).
  </action>
  <verify>
    <automated>cd /Users/erwanhenry/claude-projects/reveleTonProg/.claude/worktrees/admiring-torvalds-b343d6 && TZ=Europe/Paris fnm exec --using=24 node --test --test-concurrency=1 tests/repo/docs.test.ts tests/scripts/ports-e2e.test.ts tests/scripts/processus.test.ts tests/scripts/ci-local.test.ts tests/veille/auto.test.ts && test "$(grep -c -e $'\xe2\x80\x93' -e $'\xe2\x80\x94' docs/RUNBOOK.md)" = 2 && grep -c "processus étranger à ce worktree, non arrêté" docs/RUNBOOK.md && ! grep -n "tout le groupe de processus de la première exécution" docs/RUNBOOK.md && fnm exec --using=24 npx tsc --noEmit -p .</automated>
  </verify>
  <done>RUNBOOK à jour (e2e, ci:local, Pannes, ci_inachevee) ; test de documentation qui épingle les messages du code ; tirets longs inchangés (2) ; tous les fichiers de test ciblés verts.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| processus de test ou d'étape → autres processus du Mac | un signal envoyé hors de l'arbre relevé tuerait un travail d'Erwan, de l'automate ou d'un autre worktree |
| sortie de ps et lsof → décision de tuer | données lues du système, pid réutilisables entre deux lectures |
| ligne de commande d'un écouteur → classement orphelin | chemins avec espaces, worktree imbriqué sous la racine (ce worktree est sous .claude/worktrees du dépôt principal) |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-ibm-01 | Denial of service | arbreDe / phases d'arrêt (processus.ts) | mitigate | relevé avant le premier signal ; seuls la racine, ses descendants par ppid et les membres des groupes menés par un membre ; process.pid et ses ancêtres exclus ; SIGKILL seulement si le même pid a la même date de départ (lstart) ; test « voisin non descendant reste vivant » |
| T-ibm-02 | Denial of service | libererPortsE2e (ports-e2e.ts) | mitigate | arrêt seulement si cwd === racine réelle ET dist résolu sous la racine ET script e2e/serveur.ts ET port identique ET aucun parent Playwright vivant ; un seul écouteur douteux sur le port : aucun arrêt ; tests « étranger non tué » (autre racine, autre script) et cas pur du worktree imbriqué |
| T-ibm-03 | Tampering | lecture ps/lsof | accept | outils système de /bin et /usr/sbin, aucune entrée d'un tiers ; ps absent : repli sur l'ancien comportement (groupe), jamais une liste vide traitée comme « tout » |
| T-ibm-04 | Repudiation | arrêt d'un orphelin | mitigate | chaque arrêt écrit `e2e : serveur e2e orphelin de ce worktree arrêté (port N, pid P)` dans la sortie de l'étape, gardée par ci:local en cas d'échec |
| T-ibm-05 | Elevation of privilege | spawnSync de ps et lsof | mitigate | shell false, arguments en tableau, env minimal (PATH, LC_ALL=C), timeout ; aucun pid ni chemin interpolé dans une chaîne de shell |
| T-ibm-SC | Tampering | installs npm | accept | aucune dépendance ajoutée (modules node: seulement) |
</threat_model>

<verification>
- `TZ=Europe/Paris fnm exec --using=24 node --test --test-concurrency=1 tests/scripts/processus.test.ts tests/scripts/ports-e2e.test.ts tests/scripts/ci-local.test.ts tests/repo/ci-local-parite.test.ts tests/veille/auto.test.ts tests/veille/lancer.test.ts tests/deploiement/agent.test.ts tests/repo/docs.test.ts` vert.
- `fnm exec --using=24 npx tsc --noEmit -p .` propre.
- `pgrep -f "rtp-processus-|rtp-ports-e2e-"` vide après les tests ; les ports 4173 et 4174 n'ont jamais été touchés par les tests.
- Le vrai `ci:local` n'a pas été lancé ; `~/.cache/rtp/ci/.verrou` ni pris ni supprimé.
- Optionnel, si la machine n'est pas chargée : suite complète `TZ=Europe/Paris fnm exec --using=24 npm test` ; un échec de `tests/repo/deploiement-local.test.ts` (« graphe d'imports ») est hors périmètre et seulement signalé.
</verification>

<success_criteria>
- Un délai ou un signal d'arrêt tue l'arbre complet (petit-enfant d'une autre session compris), prouvé par de vrais processus, pour lancer() isolé et non isolé, et pour le lancement de ci:local par l'automate.
- ci-local lance ses étapes isolées et tue ses descendants sur SIGINT/SIGTERM avant de sortir.
- `npm run e2e` libère un orphelin de ce worktree et refuse tout autre occupant avec un message fixe, avant tout build.
- RUNBOOK et test de documentation à jour ; aucun tiret long ajouté ; aucun processus de test restant.
</success_criteria>

<output>
Create `.planning/quick/261204-ibm-serveurs-e2e-orphelins/261204-ibm-SUMMARY.md` when done (mécanisme confirmé, méthode, tests ajoutés avec leurs durées, écarts éventuels).
</output>
