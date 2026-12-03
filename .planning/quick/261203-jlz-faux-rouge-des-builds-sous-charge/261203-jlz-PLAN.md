---
phase: quick-261203-jlz-faux-rouge-des-builds-sous-charge
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - tests/dist/site.test.ts
  - tests/dist/contexte.ts
  - scripts/lib/ci-local.ts
  - scripts/lib/processus.ts
  - scripts/ci-local.ts
  - scripts/lib/veille/auto.ts
  - tests/helpers/monde-auto.ts
  - tests/scripts/ci-local.test.ts
  - tests/scripts/harnais-dist.test.ts
  - tests/veille/auto.test.ts
  - tests/veille/auto-passage.test.ts
  - docs/RUNBOOK.md
autonomous: false
requirements: [LOC-01, AUTO-01, AUTO-02]

must_haves:
  truths:
    - "Un build de tests/dist tué par le délai du harnais n'est plus jamais lu comme un build réussi ni comme un build refusé : construire() lève une erreur qui commence par le marqueur fixe [rtp:delai-build-depasse] et écrit une ligne de ce marqueur sur stderr ; un build qui sort avec un code non nul est rendu tel quel (status non nul) et les cas restent rouges"
    - "Le délai d'un build du harnais passe de 120 s à 600 s (RTP_TEST_DELAI_BUILD_MS, entier >= 1000, ne sert qu'à la mesure ; jamais transmis par ci:local, dont envDeBase retire toute variable RTP_)"
    - "Étape test de ci:local en échec dont TOUS les tests en échec sont des cas de tests/dist tombés sur le marqueur, avec au moins un build tué : résultat `delai` dans le reçu ; marqueur + un seul autre test en échec, résumé introuvable, cancelled > 0, ou compte incohérent : `echec`"
    - "Une étape tuée par son propre délai (delaiDepasse) a le résultat `delai`, jamais `echec`"
    - "ci:local sort en 3 quand aucune étape n'est en `echec` et qu'au moins une est en `delai` ; en 1 dès qu'une étape est en `echec` ; un reçu portant `delai` est refusé pour un déploiement"
    - "L'automate lit la sortie 3 de ci:local comme un délai : un seul nouvel essai (90 min), puis `ci_inachevee` transitoire ; jamais `ci_rouge`, jamais `mainRefusee`"
    - "La sortie de l'étape test est affichée en direct ET capturée ; les 200 dernières lignes de stdout et de stderr d'une étape en `echec` ou `delai` sont gardées dans ~/.cache/rtp/ci/<commit>.<id>.sortie.txt (0600, dossier 0700)"
    - "Les durées avant et après sous charge simulée sont mesurées après le feu vert « passage fini » et consignées dans le SUMMARY, avec la cause confirmée ou non"
  artifacts:
    - path: "tests/dist/contexte.ts"
      provides: "interpreterBuild (pur) : status rendu, ETIMEDOUT -> erreur marquée, autre arrêt par signal -> erreur non marquée"
      contains: "export function interpreterBuild"
    - path: "tests/dist/site.test.ts"
      provides: "délai de build 600 s, mémoire des builds tués, ligne [rtp:duree-build] par build"
      contains: "RTP_TEST_DELAI_BUILD_MS"
    - path: "scripts/lib/ci-local.ts"
      provides: "MARQUEUR_DELAI_BUILD, ResultatEtape avec 'delai', classerSortieTests, ecrireSortieEtape, cheminSortieEtape, test 45 min"
      contains: "export function classerSortieTests"
    - path: "scripts/lib/processus.ts"
      provides: "option copier : sortie capturée et recopiée en direct"
      contains: "copier"
    - path: "scripts/ci-local.ts"
      provides: "code de sortie 3, bilan avec délais, chemin de la sortie gardée"
    - path: "scripts/lib/veille/auto.ts"
      provides: "issueCiLocal : code 3 -> 'delai'"
    - path: "tests/scripts/harnais-dist.test.ts"
      provides: "tests purs de interpreterBuild"
    - path: "docs/RUNBOOK.md"
      provides: "code 3, résultat delai, sortie gardée, délai des builds du harnais, ci_inachevee élargi"
  key_links:
    - from: "tests/dist/site.test.ts construire()"
      to: "MARQUEUR_DELAI_BUILD de scripts/lib/ci-local.ts"
      via: "interpreterBuild de tests/dist/contexte.ts"
      pattern: "interpreterBuild\\("
    - from: "scripts/lib/ci-local.ts executerEtapes (étape test)"
      to: "classerSortieTests sur stdout + stderr capturés"
      via: "lancer({ copier: true })"
      pattern: "classerSortieTests\\("
    - from: "scripts/ci-local.ts"
      to: "scripts/lib/veille/auto.ts issueCiLocal"
      via: "code de sortie 3"
      pattern: "code === 3"
---

<objective>
Supprimer le faux rouge de l'étape `test` de `ci:local` sous charge, qui arrête l'automate pour de bon (`ci_rouge`), sans jamais rendre vert un vrai rouge.

Constat (lecture seule, 2026-12-03, aucune reproduction : un passage réel de l'automate occupait la machine) :
- Reçu réel 0f128ed : étape `test` en `echec` après 1 497 s, sous son délai de 30 min ; aucune sortie gardée, parce que l'étape `test` a `heriter: true` (sortie héritée, jamais capturée).
- Durées de l'étape `test` dans les 18 reçus de ~/.cache/rtp/ci : 347 à 505 s jusqu'au 22/11, puis 606 à 1 497 s ; `echec` le 21/11 (460 s), le 27/11 (961 s), le 01/12 (1 800 s, donc le délai de 30 min de l'étape elle-même) et le 03/12 (1 497 s).
- tests/dist/site.test.ts lance `astro build` avec spawnSync et `timeout: 120_000`. Un build tué rend `status: null`, mémorisé par clé : chaque cas de cette clé échoue (`assert.equal(b.status, 0)`). Pire encore, un cas qui attend un refus (`fixture-cassee`, `assert.notEqual(b.status, 0)`) passerait sur un build tué. Il y a environ 14 clés distinctes (m1-production, m1-preview, reel-production, racine-vide, ordre-*, niveaux-production, m1-deploiement, fixture-cassee, enfant-production, corpus-valide, accueil-un-theme*). Un build seul dure 4 à 10 s (reçus : build-fictif 9 s, build-reel 4 s). La machine a 8 cœurs, `node --test` lance 7 fichiers en parallèle, et la charge observée va de 12 à 19.
- Seul tests/dist/site.test.ts lance astro pendant `npm test` (grep de ASTRO_BIN). Les autres `timeout: 120_000` (tests/helpers/monde-auto.ts, tests/archive/archive-e2e.test.ts) bornent des git et des scripts courts.
- Format du lanceur Node 24 vérifié sur un exemple jouet (sortie redirigée) : le reporter reste `spec` hors terminal, le stderr des fichiers de test est recopié tel quel, le résumé porte `ℹ fail N` et `ℹ cancelled N` (les suites ne comptent pas), puis `✖ failing tests:` avec un bloc par test en échec, qui commence par `test at <chemin relatif>:<ligne>:<col>` et contient `  Error: <message>`.

Cause : PROBABLE, à confirmer à l'exécution (tâche 3, après le feu vert). Des builds de tests/dist dépassent 120 s sous charge. Quatorze builds tués à 120 s font jusqu'à 28 min, ce qui colle avec les 25 min du 03/12.

Choix (justifiés) :
1. Délai du harnais porté à 600 s, plutôt que proportionnel : un build normal dure moins de 10 s, 600 s laisse une marge de 60 fois et détecte encore un build bloqué. La borne extérieure reste le délai de l'étape. Rejetés : `--test-concurrency` (ralentit toute la suite, y compris la CI GitHub qui partage `npm test`) et un lancement séparé de tests/dist (casse la parité `npm test` avec ci.yml, vérifiée par tests/repo/ci-local-parite.test.ts). Les builds sont déjà mémorisés par clé (un build par clé, séquentiel) : rien à gagner de ce côté.
2. Build tué : construire() LÈVE une erreur marquée au lieu de rendre `status: null`. Chaque test qui en dépend échoue avec le marqueur en tête de son erreur, et un build tué ne passe plus pour un refus. Un autre arrêt par signal (sans ETIMEDOUT) lève une erreur non marquée et reste donc `echec`.
3. Reconnaissance stricte dans ci:local (classerSortieTests, fonction pure) : `delai` seulement si au moins une ligne de build tué existe, si `ℹ fail N` vaut au moins 1, si `ℹ cancelled 0`, si `✖ failing tests:` liste exactement N blocs, et si CHAQUE bloc est situé sous tests/dist/ et porte `Error: [rtp:delai-build-depasse] `. Tout le reste donne `echec`. Le doute va toujours vers `echec`.
4. Écart assumé à « toute autre cause reste echec », à signaler au retour : une étape tuée par SON délai (delaiDepasse) devient aussi `delai`. Avec des builds à 600 s, le délai de l'étape devient la limite qui compte. Sans ce changement, le faux rouge se déplace simplement (cas du 01/12 : étape tuée à 1 800 s, lue `ci_rouge`). C'est la même nature que le délai de ci:local que l'automate traite déjà comme un délai. Le délai de l'étape `test` passe de 30 à 45 min : environ trois fois la durée sous charge (16 min), même règle que DELAI_CI_MS (75 = 3 x 22). Le test de parité exige seulement >= 30 min.
5. Code de sortie 3 de ci:local (aucun `echec`, au moins un `delai`). Pour l'automate, issueCiLocal lit 3 comme 'delai' : nouvel essai unique, puis `ci_inachevee`. Le reçu `delai` est refusé pour un déploiement.
6. La sortie de l'étape test est capturée tout en restant affichée (nouvelle option `copier` de `lancer`). `heriter` reste inchangé pour scripts/lib/deploiement/agent.ts, qui a besoin du terminal pour la phrase de passe.

Purpose: l'automate ne s'arrête plus pour de bon à cause de la charge de la machine ; un vrai test rouge reste `ci_rouge` ; le prochain faux rouge se diagnostique sans reproduction.
Output: harnais tests/dist corrigé, classement `delai` dans ci:local (reçu, code 3, sortie gardée), automate, tests, RUNBOOK, mesures avant/après dans le SUMMARY.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@./CLAUDE.md
@.planning/STATE.md
@.planning/quick/261203-0kr-sources-longues-et-delai-ci/261203-0kr-SUMMARY.md

Contraintes de la demande (toutes les tâches) : Node 24 (`fnm exec --using=24`), node:test, aucune dépendance npm, aucun appel réel réseau, serveur, claude ou Telegram dans les tests. Pas de tiret long ni moyen, aucun mot interdit (extrême, populiste, irresponsable, courageux, enfin), aucun texte public nouveau. Ne pas toucher src/content, archives/**, data/** ni au contenu du site. Ne JAMAIS lancer le vrai `npm run ci:local`, la mesure n'en a pas besoin. Ni fusion, ni déploiement, ni `--reprendre`, ni accès serveur, aucune écriture dans ~/.config/rtp/. Les tests qui créent de la charge tuent leurs processus. Branche `ci/builds-dist-sous-charge` du worktree courant. Chaque commit se termine par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

CONSIGNE DE CHARGE (orchestrateur) : tant que le feu vert « passage fini » n'est pas transmis, AUCUNE commande lourde : ni npm test, ni `node --test tests/dist`, ni astro build ou astro check, ni e2e, ni brûleur. Les tâches 1 et 2 ne lancent que les fichiers de test ciblés de leur <verify>, avec `--test-concurrency=1`. Aucun de ces fichiers ne lance astro.

<interfaces>
Existant, extrait du code :

tests/dist/contexte.ts
- interface Build { status: number | null; output: string; outDir: string }  (doc actuelle : « null si tué par le délai »)
- interface ContexteSite { construire(cle, { racine, mode?, env? }): Build; lire; fichiers; pagesHtml; tmp; repoRoot }

tests/dist/site.test.ts (ligne 68)
- const res = spawnSync(ASTRO_BIN, ['build', '--outDir', outDir], { cwd: REPO_ROOT, env, encoding: 'utf8', timeout: 120_000 });
- const build: Build = { status: res.status, output: stdout + stderr, outDir }; builds.set(cle, build);
- les cas appellent ctx.construire DANS des it() (aucun before() dans tests/dist/cas : vérifié par grep).

scripts/lib/processus.ts
- interface Lancement { commande; args; cwd; env; entree?; delaiMs; libelle; heriter?: boolean; isole?: boolean; arret?: AbortSignal }
- interface Resultat { code: number | null; signal; stdout: string; stderr: string; dureeMs: number; delaiDepasse: boolean }
- const sortie = l.heriter === true ? 'inherit' : 'pipe'; captures limitées à SORTIE_MAX (4 Mio, la fin est gardée)

scripts/lib/ci-local.ts
- interface EtapeLocale { id; job; nomCi; commande; env; parite; raison?; special?; delaiMs; heriter?: true }
- étape { id: 'test', commande: ['npm','test'], delaiMs: 30 * MIN, heriter: true }
- export type ResultatEtape = 'ok' | 'echec' | 'non_executee'; const RESULTATS = ['ok','echec','non_executee']
- export const dossierRecus = (home) => path.join(home, '.cache', 'rtp', 'ci'); cheminRecu(home, sha); ecrireRecu(home, recu) (0700 / 0600, renommage atomique)
- recuValidePourDeploiement(recu, sha) : refuse toute étape dont resultat !== 'ok' (motif « étape en échec » / « non exécutée »)
- executerEtapes(etapes, { lancer, racine, ecrire }) : lancerEtape(e, commande): Promise<boolean> avec ok = r.code === 0 && !r.delaiDepasse ; passe heriter: e.heriter === true
- ce module n'importe que des modules node: et processus.ts (à garder ainsi)

scripts/ci-local.ts
- return echecs.length > 0 ? 1 : 0 ; AIDE : « Codes de sortie : 0 ..., 1 une étape a échoué, 2 usage, ... »

scripts/lib/veille/auto.ts
- issueCiLocal(r, dossierVerrou): 'vert' | 'verrou' | 'delai' | 'interrompue' | 'rouge' (ordre : delaiDepasse, 0, 2+verrou, 130/143/signal, sinon rouge)
- ciLocalSurCommit : issue 'delai' -> note, reset du worktree, nouvel essai DELAI_CI_REESSAI_MS (90 min) ; second 'delai' -> Arret('ci_inachevee', ...)
- mettreMainEnLigne : seul `ci_rouge` pose p.etat.mainRefusee

tests/helpers/monde-auto.ts
- export type ValeurCiLocal = 'vert' | 'rouge' | 'verrou' | 'verrou_fini' | 'delai' | 'delai_sale' | 'interrompue'
- 'rouge' -> res(1, '', 'étape en échec') ; 'delai' -> res(143, '', '', true)
</interfaces>
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Tâche 1 : build tué marqué dans le harnais tests/dist, classement `delai` dans ci:local (reçu, code 3, sortie capturée)</name>
  <files>tests/dist/contexte.ts, tests/dist/site.test.ts, scripts/lib/ci-local.ts, scripts/lib/processus.ts, scripts/ci-local.ts, tests/scripts/harnais-dist.test.ts, tests/scripts/ci-local.test.ts</files>
  <read_first>
    - tests/dist/site.test.ts (entier, 96 lignes)
    - tests/dist/contexte.ts (entier)
    - scripts/lib/ci-local.ts lignes 1-45 (EtapeLocale), 180-190 (étape test), 330-420 (reçu, recuValidePourDeploiement), 465-560 (executerEtapes)
    - scripts/lib/processus.ts lignes 1-40 et 60-150 (lancer)
    - scripts/ci-local.ts lignes 25-35 (AIDE) et 125-175 (bilan, code de sortie)
    - tests/scripts/ci-local.test.ts lignes 1-120 (lanceur, faux lanceurs) et 213-295 (exécution complète)
    - tests/dist/cas/squelette.cas.ts et tests/dist/cas/domaine.cas.ts (cas qui attendent un refus : status non nul)
  </read_first>
  <behavior>
    - interpreterBuild('k', { status: 0, signal: null }) rend { status: 0 } ; avec status 1, rend { status: 1 } sans marqueur (un vrai refus reste un refus)
    - interpreterBuild('k', { status: null, signal: 'SIGTERM', error: ETIMEDOUT }, { delaiMs: 120000, ... }) lève une Error dont le message commence par `[rtp:delai-build-depasse] build « k » ` et appelle ecrire une fois avec une ligne qui commence par `[rtp:delai-build-depasse] build « k » tuée après 120 s`
    - interpreterBuild avec status null, signal SIGKILL et sans ETIMEDOUT lève une Error SANS le marqueur
    - classerSortieTests : (a) marqueur seul (ligne de build tué, `ℹ fail 2`, `ℹ cancelled 0`, deux blocs `test at tests/dist/cas/x.cas.ts:..` avec `Error: [rtp:delai-build-depasse] ...`) donne 'delai' ; (b) les mêmes blocs plus un bloc `test at tests/veille/auto.test.ts:..` avec `Error: vrai`, et `ℹ fail 3`, donne 'echec' ; (c) build réellement en échec (bloc sous tests/dist avec `AssertionError [ERR_ASSERTION]: astro build (m1-production) a échoué`, sans marqueur) donne 'echec' ; (d) aucune ligne de build tué donne 'echec' ; (e) `ℹ fail 3` avec deux blocs donne 'echec' ; (f) `ℹ cancelled 1` donne 'echec' ; (g) bloc marqué mais situé hors de tests/dist (tests/scripts/ci-local.test.ts) donne 'echec' ; (h) la même sortie que (a) colorée (séquences ANSI) donne 'delai' ; (i) résumé absent donne 'echec'
    - executerEtapes : étape test, code 1 et sortie (a) donne 'delai' ; code 1 et sortie (b) donne 'echec' ; une autre étape (check) avec code 1 et la sortie (a) donne 'echec' (le classement ne vaut que pour l'étape test) ; n'importe quelle étape avec delaiDepasse donne 'delai'
    - executer : seule une étape en `delai` donne le code 3 et un reçu qui la porte ; `delai` + `echec` donne 1 ; recuValidePourDeploiement refuse un reçu `delai` avec un motif qui contient « délai » et le nomCi
    - lancer avec copier: true capture stdout et stderr (`node -e` qui écrit sur les deux) ; Resultat identique à pipe
  </behavior>
  <action>
Écrire d'abord les tests (RED), puis le code (GREEN).

A. scripts/lib/ci-local.ts
- Exporter `MARQUEUR_DELAI_BUILD = '[rtp:delai-build-depasse]'` (constante unique, importée par le harnais et par les tests ; ne jamais la recopier en littéral ailleurs que dans les fixtures de test).
- `ResultatEtape = 'ok' | 'echec' | 'delai' | 'non_executee'` ; ajouter 'delai' à RESULTATS (formeDeRecu l'accepte). Le reçu garde `version: 1` : la forme ne change pas, une valeur s'ajoute, et un lecteur ancien refuse déjà tout ce qui n'est pas 'ok'.
- recuValidePourDeploiement : pour une étape `delai`, motif `étape interrompue par un délai : ${nomCi} (relancer npm run ci:local sur une machine moins chargée)` ; pour secrets === 'delai', motif dédié avec le mot « délai ».
- Étape `test` : delaiMs 45 * MIN (choix 4 de l'objectif, à rappeler dans un commentaire d'une ligne). Le champ `heriter` des étapes garde son nom, avec une doc modifiée : « sortie affichée en direct et capturée ».
- Nouvelle fonction pure exportée `classerSortieTests(sortie: string): { resultat: 'delai' | 'echec'; motif: string }`, qui applique dans cet ordre (le premier défaut donne 'echec' avec son motif) :
  1. retirer les séquences ANSI (expression régulière sur ESC `[` chiffres et points-virgules puis une lettre), découper en lignes (CRLF accepté) ;
  2. lignes de build tué : celles qui commencent par `${MARQUEUR_DELAI_BUILD} build « ` et contiennent ` tuée après ` ; il en faut au moins une, et les clés entre « » servent au motif ;
  3. dernier `^ℹ fail (\d+)$` : présent et >= 1 ; dernier `^ℹ cancelled (\d+)$` : présent et égal à 0 ;
  4. dernière ligne exactement `✖ failing tests:` : présente ; à partir de la suivante, découper en blocs qui commencent chacun par une ligne `^test at (.+):\d+:\d+$` (lignes avant le premier bloc ignorées) ;
  5. nombre de blocs égal à N de `ℹ fail N` ;
  6. pour chaque bloc : chemin (barres obliques inverses converties, préfixe `file://` retiré) qui correspond à `(^|/)tests/dist/`, et au moins une ligne `^\s*Error: ` suivie exactement du marqueur et d'une espace ;
  7. sinon 'delai', motif `${N} test(s) en échec, tous dus à ${k} build(s) de tests/dist tués par le délai du harnais (${clés})`.
- executerEtapes : lancerEtape rend `{ resultat: ResultatEtape; r: Resultat }`. Ordre : `r.delaiDepasse` donne 'delai' (garder la ligne « délai de N min dépassé : processus arrêté ») ; `r.code === 0` donne 'ok' ; `e.id === 'test'` donne classerSortieTests(`${r.stdout}\n${r.stderr}`) (motif ajouté aux détails de l'étape) ; sinon 'echec'. Passer `copier: e.heriter === true` au lanceur, plus `heriter`. Le chemin ids-lock garde son comportement (il appelle lancerEtape). Marque d'affichage `[délai]` pour 'delai'. bilan.secrets prend le résultat de l'étape gitleaks tel quel ('delai' compris).
- Mettre à jour le commentaire d'en-tête : ce module n'importe toujours que des modules node: et processus.ts.

B. scripts/lib/processus.ts : option `copier?: boolean` dans Lancement (doc : sorties capturées comme en pipe ET recopiées en direct sur process.stdout / process.stderr au fil des données ; pour les étapes longues dont Erwan lit la sortie et dont ci:local doit garder la sortie). `heriter: true` garde la priorité (inherit), parce que deploiement/agent.ts en a besoin pour la phrase de passe. Aucun autre changement de comportement.

C. scripts/ci-local.ts : `delais = bilan.etapes.filter(resultat === 'delai')` ; ligne de bilan `Bilan : X étape(s) sans échec, Y en échec, Z interrompue(s) par un délai, durée totale ...` ; une ligne `interrompue par un délai : ${nomCi}` par étape ; code `echecs.length > 0 ? 1 : delais.length > 0 ? 3 : 0`. Dans AIDE et dans le commentaire d'en-tête : « 3 aucune étape en échec mais au moins une interrompue par un délai (étape, ou build de test tué par le délai du harnais tests/dist) ».

D. tests/dist/contexte.ts : `Build.status: number` (plus de null) avec la doc correspondante. Ajouter une fonction exportée `interpreterBuild(cle, res: { status: number | null; signal: NodeJS.Signals | null; error?: { code?: string; message?: string } }, o: { delaiMs: number; dureeMs: number; ecrire: (ligne: string) => void }): { status: number }`. Elle importe MARQUEUR_DELAI_BUILD depuis '../../scripts/lib/ci-local.ts'. Règles :
  - status non null : écrire `[rtp:duree-build] « ${cle} » code ${status} en ${s} s` (s = dureeMs/1000 arrondi au dixième), rendre { status } ;
  - `error?.code === 'ETIMEDOUT'` : écrire `${MARQUEUR} build « ${cle} » tuée après ${délai en s} s (délai du harnais tests/dist)`, puis lever `new Error(`${MARQUEUR} build « ${cle} » tuée par le délai de ${s} s du harnais tests/dist : charge de la machine, pas un échec du site`)` ;
  - sinon lever `new Error(`astro build « ${cle} » arrêté par le signal ${signal ?? 'inconnu'}${error?.message ? ` (${error.message})` : ''}`)`, sans marqueur.
  Mettre à jour le commentaire de tête : construire lève une erreur sur un build tué.

E. tests/dist/site.test.ts : `DELAI_BUILD_MS` lu dans `process.env.RTP_TEST_DELAI_BUILD_MS`. Absent : 600_000 ; présent : chaîne d'entiers >= 1000, sinon assert.fail au chargement avec un message clair. Commentaire : ne sert qu'à la mesure ; ci:local ne le transmet jamais (envDeBase retire les RTP_). La mémoire devient `Map<string, Build | Error>`. Un build tué est mémorisé comme Error, et chaque appel suivant de la même clé lève `new Error(memo.message)` sans reconstruire ni réécrire la ligne de build tué. Mesurer la durée avec Date.now() autour de spawnSync, appeler interpreterBuild avec `ecrire: (l) => process.stderr.write(`${l}\n`)`, et construire le Build avec le status rendu. Mettre à jour le commentaire d'en-tête (délai 600 s, marqueur, quick 261203-jlz).

F. Tests :
  - nouveau tests/scripts/harnais-dist.test.ts : cas purs de interpreterBuild du bloc behavior, avec `ecrire` injecté qui remplit un tableau. N'écrit JAMAIS sur le vrai stderr, ne lance JAMAIS astro.
  - tests/scripts/ci-local.test.ts : nouveau describe « classerSortieTests (quick 261203-jlz) » avec les fixtures (a) à (i), construites dans le test avec MARQUEUR_DELAI_BUILD importé, en suivant le format réel de spec décrit dans l'objectif ; executerEtapes et executer avec les faux lanceurs existants (code 1 + sortie (a) sur l'étape test donne 'delai' et le code 3 ; mixte donne 1 ; check + (a) donne 'echec' ; delaiDepasse donne 'delai') ; recuValidePourDeploiement sur 'delai' ; lancer avec copier: true. Adapter les tests existants qui attendaient `heriter: true` dans le Lancement de l'étape test (ils attendent désormais `copier: true`).
  </action>
  <verify>
    <automated>cd /Users/erwanhenry/claude-projects/reveleTonProg/.claude/worktrees/admiring-torvalds-b343d6 && TZ=Europe/Paris fnm exec --using=24 node --test --test-concurrency=1 tests/scripts/harnais-dist.test.ts tests/scripts/ci-local.test.ts tests/repo/ci-local-parite.test.ts tests/deploiement/gardes.test.ts tests/deploiement/deployer.test.ts && grep -v '^\s*//' tests/dist/site.test.ts | grep -c 'timeout: 120_000' | grep -qx 0 && grep -c "MARQUEUR_DELAI_BUILD" scripts/lib/ci-local.ts tests/dist/contexte.ts</automated>
  </verify>
  <done>Tests ciblés verts ; plus aucun `timeout: 120_000` actif dans le harnais ; un build tué lève une erreur marquée, un build en échec garde son code ; l'étape test n'est `delai` que si tous ses tests en échec sont des cas tests/dist marqués ; ci:local sort en 3 sur un délai seul ; un reçu `delai` est refusé au déploiement ; commit `fix(quick-261203-jlz): ...` signé.</done>
</task>

<task type="auto" tdd="true">
  <name>Tâche 2 : sortie gardée d'une étape non verte, automate (code 3 = délai), RUNBOOK</name>
  <files>scripts/lib/ci-local.ts, scripts/ci-local.ts, scripts/lib/veille/auto.ts, tests/helpers/monde-auto.ts, tests/scripts/ci-local.test.ts, tests/veille/auto.test.ts, tests/veille/auto-passage.test.ts, docs/RUNBOOK.md</files>
  <read_first>
    - scripts/lib/ci-local.ts (état laissé par la tâche 1 : executerEtapes, ecrireRecu)
    - scripts/lib/veille/auto.ts lignes 1-30 (en-tête), 96-135 (DELAI_CI_MS, issueCiLocal) et 285-325 (ciLocalSurCommit)
    - tests/helpers/monde-auto.ts lignes 50-70 et 360-410 (faux ci:local)
    - tests/veille/auto.test.ts lignes 715-745 (issueCiLocal)
    - tests/veille/auto-passage.test.ts lignes 690-760 (délai et nouvel essai) et les tests de mise en ligne de main du quick 261203-ch6 (grep `mainRefusee`)
    - docs/RUNBOOK.md lignes 878-886 (ci:local), 914-927 (Pannes), 1075-1080 (tableau des codes), 1140-1160 (Pannes de l'automate)
  </read_first>
  <behavior>
    - Étape en `echec` ou `delai` avec un commit de 40 hexadécimaux : fichier ~/.cache/rtp/ci/<sha>.<id>.sortie.txt (home injecté dans les tests), mode 0600, dossier 0700. Il contient un en-tête (commit, étape, nomCi, résultat, durée, date, motif), une section « lignes repérées » (au plus 200 : lignes du marqueur, `[rtp:duree-build]`, `ℹ tests|pass|fail|cancelled`, `test at `), puis « fin de stdout » et « fin de stderr », 200 dernières lignes chacune. La ligne `    sortie gardée : <chemin>` est écrite dans la console.
    - Étape `ok` : un fichier de sortie existant pour ce commit et cette étape est supprimé.
    - cheminSortieEtape refuse un commit qui n'a pas 40 hexadécimaux et un id hors `^[a-z0-9-]+$`.
    - issueCiLocal : code 3 sans délai donne 'delai' ; code 1 reste 'rouge' ; code 2 sans verrou reste 'rouge'.
    - Passage : ciLocal ['delai_etape', 'vert'] publie, avec deux lancements isolés [75 min, 90 min] ; ['delai_etape', 'delai_etape'] donne `ci_inachevee` (sortie 3, rien poussé, jeu non marqué traité), et le passage suivant publie ; ['delai_etape', 'rouge'] donne `ci_rouge`.
    - Mise en ligne de main : 'delai_etape' deux fois donne `ci_inachevee` et laisse mainRefusee à null.
  </behavior>
  <action>
A. scripts/lib/ci-local.ts : exporter `cheminSortieEtape(home, sha, id)`, qui donne path.join(dossierRecus(home), `${sha}.${id}.sortie.txt`) (sha validé comme cheminRecu, id par `^[a-z0-9-]+$`). Exporter aussi `ecrireSortieEtape(home, sha, e: { id; nomCi }, x: { resultat; dureeMs; motif?: string; stdout; stderr; date: string }): string`, qui suit le format du bloc behavior avec les mêmes droits et le même renommage atomique que ecrireRecu, et rend le chemin. Exporter enfin `supprimerSortieEtape(home, sha, id)` (rmSync force). ContexteExecution prend un champ optionnel `sorties?: { home: string; sha: string }`. Quand il est présent, executerEtapes écrit le fichier pour toute étape lancée par lancerEtape dont le résultat est 'echec' ou 'delai' (y compris ids-lock), écrit `    sortie gardée : ${chemin}`, et supprime le fichier pour un résultat 'ok'. Les étapes gitleaks n'utilisent que gitleaks --redact, et l'environnement d'une étape est la liste blanche envDeBase (aucun jeton) : ces fichiers ne contiennent aucun secret. Le dire dans un commentaire.

B. scripts/ci-local.ts : passer `sorties: { home, sha: head }` à executerEtapes quand head fait 40 hexadécimaux, même si l'arbre n'est pas propre (le diagnostic ne vaut pas reçu). Le dossier ~/.cache/rtp/ci est créé 0700 par la fonction.

C. scripts/lib/veille/auto.ts : dans issueCiLocal, juste après `if (r.code === 0) return 'vert';`, ajouter `if (r.code === 3) return 'delai';`. Mettre à jour la doc de issueCiLocal (« ci-local ne renvoie de lui-même que 0, 1, 2 ou 3 », 3 = étape ou build de test interrompu par un délai, quick 261203-jlz) et l'en-tête du fichier (point « un délai dépassé n'est jamais ci_rouge »). Dans ciLocalSurCommit, quand l'issue 'delai' vient de `ci.code === 3` sans delaiDepasse, noter `ci:local : une étape ou un build de test a dépassé son délai (sortie 3), processus arrêtés, nouvel essai avec 90 min`. Les messages existants du cas delaiDepasse restent identiques au caractère près. Le motif du second délai reste « délai dépassé deux fois », complété de « (délai de ci:local, d'une étape ou d'un build de test) » seulement si l'une des deux issues vient du code 3. Ne rien changer à mainRefusee : seul `ci_rouge` la pose.

D. tests/helpers/monde-auto.ts : ajouter 'delai_etape' à ValeurCiLocal, qui donne `res(3, '', 'interrompue par un délai : Lancer les tests\n')` (pas de delaiDepasse, pas de reçu).

E. Tests : tests/veille/auto.test.ts (issueCiLocal : r(3) donne 'delai', r(1) donne 'rouge') ; tests/veille/auto-passage.test.ts, nouveau describe « ci:local sortie 3 (quick 261203-jlz) » avec les cas du bloc behavior, sur le modèle des tests 'delai' existants (lancementsCi, alertes, LIBELLES.ci_inachevee) ; tests/scripts/ci-local.test.ts (sortie gardée : droits, contenu, 200 lignes au plus par section, suppression sur ok, chemins refusés).

F. docs/RUNBOOK.md, section « Contrôler : npm run ci:local » :
  - codes : ajouter « 3 aucune étape en échec, au moins une interrompue par un délai (le reçu porte `delai`, il ne permet pas de déployer) » ;
  - nouvelle puce « Délai d'un build de test » : les builds astro de tests/dist ont 600 s chacun (quick 261203-jlz) ; un build tué écrit `[rtp:delai-build-depasse] build « clé » tuée après N s` et ses cas échouent avec ce marqueur ; si TOUS les tests en échec viennent de là, l'étape test est `delai`, sinon `echec` ; `[rtp:duree-build]` donne la durée de chaque build ;
  - nouvelle puce « Sortie gardée » : ~/.cache/rtp/ci/<commit>.<étape>.sortie.txt, en-tête, lignes repérées, 200 dernières lignes de stdout et de stderr ; lire ce fichier avant toute reproduction ;
  - délai de l'étape test : 45 min.
  Tableau des codes de l'automate : `ci_rouge` devient « une étape de ci:local en échec ; jamais un délai dépassé (ni celui de ci:local, ni celui d'une étape, ni celui d'un build de test) » ; `ci_inachevee` devient « délai dépassé deux fois (ci:local, une étape ou un build de test), ou arrêt venu de l'extérieur ». Même mise à jour dans la puce de Pannes `ci_inachevee`, avec le renvoi au fichier de sortie gardée. Ni tiret long ni moyen, aucun mot interdit.
  </action>
  <verify>
    <automated>cd /Users/erwanhenry/claude-projects/reveleTonProg/.claude/worktrees/admiring-torvalds-b343d6 && TZ=Europe/Paris fnm exec --using=24 node --test --test-concurrency=1 tests/scripts/ci-local.test.ts tests/veille/auto.test.ts tests/veille/auto-passage.test.ts tests/repo/docs.test.ts tests/repo/ci-local-parite.test.ts && grep -c "code === 3" scripts/lib/veille/auto.ts && grep -c "sortie.txt" docs/RUNBOOK.md && test "$(grep -c -e $'\xe2\x80\x93' -e $'\xe2\x80\x94' docs/RUNBOOK.md)" = 2 && ! grep -n -e $'\xe2\x80\x93' -e $'\xe2\x80\x94' scripts/lib/ci-local.ts scripts/ci-local.ts scripts/lib/veille/auto.ts tests/dist/site.test.ts tests/dist/contexte.ts</automated>
  </verify>
  <done>Tests ciblés verts ; la sortie 3 de ci:local mène à un nouvel essai puis à `ci_inachevee`, jamais à `ci_rouge` ni à mainRefusee ; toute étape non verte laisse ~/.cache/rtp/ci/<sha>.<id>.sortie.txt ; RUNBOOK à jour sans nouveau tiret long ni moyen (les 2 existants, titre et ligne Hetzner, restent comptés) ; commit signé.</done>
</task>

<task type="checkpoint:human-action" gate="blocking">
  <name>Tâche 3 : feu vert « passage fini », puis reproduction sous charge, mesures avant/après et contrôles lourds</name>
  <files>.planning/quick/261203-jlz-faux-rouge-des-builds-sous-charge/261203-jlz-SUMMARY.md</files>
  <read_first>
    - tests/dist/site.test.ts et scripts/lib/ci-local.ts (état final des tâches 1 et 2)
    - ~/.cache/rtp/ci/0f128edce04ff24e6fa98d611144b0cb626cc39d.json (lecture seule)
  </read_first>
  <what-built>Tâches 1 et 2 commitées. Rien de lourd n'a été lancé : la cause reste « probable, à confirmer ».</what-built>
  <how-to-verify>Attendre que l'orchestrateur transmette « passage fini » (le passage réel de l'automate est terminé et la machine est libre). Avant ce signal, NE RIEN LANCER de la suite ci-dessous.</how-to-verify>
  <resume-signal>« passage fini »</resume-signal>
  <action>
Après le signal seulement :

0. Préalables, en lecture seule. `pgrep -fl 'scripts/ci-local.ts|astro|node --test|playwright'` ne montre aucun processus de l'automate ni d'Erwan. ~/.cache/rtp/ci/.verrou est absent, ou son pid est mort (`kill -0` échoue). Ne jamais prendre ni supprimer ce verrou. Noter `uptime` et l'heure. Le prochain passage planifié est à 19 h : si l'ensemble ne peut pas finir avant 18 h 30, s'arrêter et le signaler. Le vrai ci:local n'est PAS lancé : il n'est pas indispensable à la mesure.

1. Brûleur. Hors du dépôt, dans un nouveau dossier `mktemp -d /tmp/rtp-brulure-XXXX`, écrire un script node `bruleur.mjs` qui boucle à vide jusqu'à `Date.now() + Number(process.argv[2])` puis sort (plafond 45 min, il s'arrête donc seul). Le lancer en N exemplaires en arrière-plan, depuis un script bash qui note les pid dans un fichier et pose `trap 'kill $(cat pids) 2>/dev/null' EXIT INT TERM`. Après chaque mesure : `pkill -f rtp-brulure`, puis vérifier que `pgrep -f rtp-brulure` est vide. N = 12 par défaut (1,5 fois les 8 cœurs, charge observée de 12 à 19).

2. Mesures (`fnm exec --using=24`, TZ=Europe/Paris, depuis le worktree, chaque sortie redirigée dans /tmp/rtp-mesure-<horodatage>/<nom>.txt, durée lue avec `/usr/bin/time -p`) :
   - M0, au repos, sans brûleur : `node --test tests/dist/site.test.ts` (délai par défaut). Relever la durée, puis le maximum et la médiane des `[rtp:duree-build]`.
   - M1 « avant », 12 brûleurs : `RTP_TEST_DELAI_BUILD_MS=120000 node --test "tests/**/*.test.ts"`, c'est-à-dire l'ancien délai et la suite complète comme dans l'étape test. Relever la durée, les lignes `[rtp:delai-build-depasse]` (clés, nombre), `ℹ fail` et `ℹ cancelled`, la plus longue `[rtp:duree-build]`, puis le résultat de classerSortieTests sur ce fichier (`node -e` qui importe scripts/lib/ci-local.ts et lit le fichier). Cause CONFIRMÉE s'il y a au moins une ligne de build tué et si les échecs sont des cas tests/dist marqués (classement 'delai'). Si aucun build n'est tué : refaire M1 une fois avec 16 brûleurs. Si toujours aucun, cause NON CONFIRMÉE : relever les tests en échec éventuels et la plus longue durée de build, et le dire tel quel.
   - M2 « après », 12 brûleurs (16 si M1 a dû monter) : `node --test "tests/**/*.test.ts"` avec le délai par défaut de 600 s. Relever la durée, `ℹ fail` (0 attendu), et le maximum et la médiane des `[rtp:duree-build]`. Si des tests hors tests/dist échouent sous charge, les nommer, puis relancer `npm test` sans brûleur pour prouver que la suite est verte au repos.
   - Contrôles lourds différés : `fnm exec --using=24 npm run check` (astro check, Build.status passé à number), vert.
3. Tuer tous les brûleurs, vérifier qu'il ne reste ni brûleur ni astro (`pgrep -fl 'rtp-brulure|astro build'` vide) et supprimer les dossiers /tmp/rtp-brulure-* et /tmp/rtp-mesure-* après avoir reporté les chiffres.
4. SUMMARY : cause confirmée ou non, avec la preuve (lignes de build tué de M1, classement) ; tableau M0, M1, M2 (durée de tests/dist ou de la suite, builds tués, durée max et médiane d'un build, fail) ; historique des durées de l'étape test tiré des reçus (347 à 1 497 s, quatre `echec`) ; chemin de la sortie gardée (~/.cache/rtp/ci/<commit>.<étape>.sortie.txt) ; l'écart assumé du choix 4 (delaiDepasse d'une étape donne `delai`) ; et, si M2 montre un build au-delà de 300 s, la recommandation de revoir le délai ou la concurrence. Commit du SUMMARY signé, sans fusion, sans push si non demandé.
  </action>
  <verify>
    <automated>pgrep -f rtp-brulure || echo "aucun brûleur restant"; test -f /Users/erwanhenry/claude-projects/reveleTonProg/.claude/worktrees/admiring-torvalds-b343d6/.planning/quick/261203-jlz-faux-rouge-des-builds-sous-charge/261203-jlz-SUMMARY.md && grep -c "M1\|M2" /Users/erwanhenry/claude-projects/reveleTonProg/.claude/worktrees/admiring-torvalds-b343d6/.planning/quick/261203-jlz-faux-rouge-des-builds-sous-charge/261203-jlz-SUMMARY.md</automated>
  </verify>
  <done>Mesures M0, M1, M2 consignées avec la cause confirmée ou non ; suite complète verte (M2 ou au repos) ; astro check vert ; aucun processus de charge restant ; vrai ci:local jamais lancé.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| sortie de npm test vers ci:local | texte produit par du code du dépôt et des dépendances npm, lu pour classer l'étape |
| reçu de ci:local vers deploy:local / deploy:auto | le reçu décide s'il est permis de déployer |
| sortie gardée sur disque | fichier local lisible plus tard |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-jlz-01 | Tampering | classerSortieTests | mitigate | Un vrai rouge ne devient jamais `delai` : tous les blocs en échec doivent être sous tests/dist et porter le marqueur en tête d'Error, le compte doit égaler `ℹ fail N`, il faut `cancelled 0` et au moins une ligne de build tué. Tout doute donne `echec`. Un test qui imprime le marqueur hors de tests/dist ne compte pas. |
| T-jlz-02 | Elevation | recuValidePourDeploiement | mitigate | `delai` est refusé comme toute valeur autre que 'ok' ; testé. Code 3 : jamais de push ni de déploiement (l'automate exige un reçu vert). |
| T-jlz-03 | Denial of service | délai de build à 600 s | accept | Borné par le délai de l'étape (45 min), puis par celui de ci:local (75 et 90 min). Un blocage donne `ci_inachevee` transitoire, et des répétitions sont visibles dans les alertes. |
| T-jlz-04 | Information disclosure | ~/.cache/rtp/ci/*.sortie.txt | mitigate | Fichier 0600, dossier 0700, hors du dépôt. Environnement des étapes en liste blanche (envDeBase, sans jeton) et gitleaks en --redact. |
| T-jlz-05 | Denial of service | brûleur de la tâche 3 | mitigate | Lancé seulement après le feu vert, auto-arrêté à 45 min, tué par trap et pkill, vérifié par pgrep ; vrai ci:local jamais lancé, verrou jamais touché. |
</threat_model>

<verification>
- Tâches 1 et 2 : fichiers de test ciblés verts avec `--test-concurrency=1`, sans astro.
- Tâche 3, après le feu vert : M1 montre (ou non) des builds tués à 120 s classés `delai` ; M2 montre fail 0 avec un délai de 600 s ; suite complète et astro check verts.
- Aucun fichier sous src/content, archives/, data/ modifié (`git diff --stat main...HEAD`).
</verification>

<success_criteria>
- Un build tué par le délai n'est plus jamais un faux rouge définitif : `delai` dans le reçu, ci:local sort en 3, l'automate réessaie une fois puis s'arrête en `ci_inachevee`.
- Un vrai rouge (build qui échoue, test qui échoue ailleurs, ou mélange) reste `echec` / `ci_rouge`.
- Toute étape non verte laisse sa sortie dans ~/.cache/rtp/ci/<commit>.<étape>.sortie.txt.
- Les chiffres avant et après sous charge sont dans le SUMMARY, avec la cause confirmée ou non.
</success_criteria>

<output>
Create `.planning/quick/261203-jlz-faux-rouge-des-builds-sous-charge/261203-jlz-SUMMARY.md` when done
</output>
