---
phase: quick-261211-gzg
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - tests/helpers/preparation-auto.ts
  - tests/helpers/passage-auto.ts
  - tests/veille/auto.test.ts
  - tests/veille/auto-arrets-et-ci.test.ts
  - tests/veille/auto-identites.test.ts
  - tests/veille/auto-desistements-commit.test.ts
  - tests/veille/auto-perimetre.test.ts
  - .planning/quick/261211-gzg-decoupage-de-auto-test/261211-gzg-SUMMARY.md
autonomous: true
requirements: [QUICK-261211-GZG]

must_haves:
  truths:
    - "tests/veille/auto.test.ts n'existe plus ; ses 7 describe vivent dans 4 fichiers tests/veille/auto-{arrets-et-ci,identites,desistements-commit,perimetre}.test.ts, chacun sous environ 180 s lancé seul, aucun au-dessus de 1,3 fois la moyenne des quatre"
    - "La somme des « ℹ tests N » des 4 logs après vaut 84 (log avant : ℹ tests 84), chaque log après porte « ℹ fail 0 », « ℹ cancelled 0 » et exit=0"
    - "La liste triée des chemins « describe > it » des 4 logs après est identique à celle de avant-auto.log (diff vide, 84 lignes)"
    - "Les constantes identiques à celles de passage-auto.ts (git, statutReel, PHRASE, URL_S, URL_C, NOMS_PAGE, texte, CONFIRME) sont importées de tests/helpers/passage-auto.ts, sans copie ; les helpers propres à la préparation existent une seule fois, dans tests/helpers/preparation-auto.ts ; chaque fichier de test appelle enregistrerGardeDepot() une fois"
    - "auto-secrets.test.ts est mesuré seul et sa durée est écrite au SUMMARY avec la décision (non découpé sous environ 100 s)"
    - "Aucun fichier sous scripts/, src/, data/, config/, archives/, relecture/, ni package.json, tests/helpers/monde-auto.ts, tests/helpers/faux-claude.ts, ni aucun tests/veille/auto-passage-*.test.ts n'est modifié"
  artifacts:
    - path: "tests/helpers/preparation-auto.ts"
      provides: "helpers de la préparation (TEXTES à trois URL, nouvelle(surcharge), fictive, changerStatut, dernierStatut, relecturesStatut, ligneTable, DETAIL, CIT_DETAIL, URL_D, desistement, motif, monde, nomsAppels, sansWorktreeNiCommit, arret) ; mondes propre au processus ; enregistrerGardeDepot()"
      exports: ["TEXTES", "nouvelle", "fictive", "changerStatut", "dernierStatut", "relecturesStatut", "ligneTable", "DETAIL", "CIT_DETAIL", "URL_D", "desistement", "motif", "monde", "nomsAppels", "sansWorktreeNiCommit", "arret", "enregistrerGardeDepot"]
    - path: "tests/veille/auto-arrets-et-ci.test.ts"
      provides: "d1 arrêts avant calcul (13 tests) + creerSecondeVersion + d5 sources longues (5) + d6 ci:local délai et nouvel essai (12, describe imbriqué compris) + d7 verrou WR-08 (3) : 33 tests, environ 156 s"
    - path: "tests/veille/auto-identites.test.ts"
      provides: "d2 identités, sources, deux agents (17 tests), environ 119 s"
    - path: "tests/veille/auto-desistements-commit.test.ts"
      provides: "d3 désistements (11) + d4 morceau A (8 tests, l.440-567) : 19 tests, environ 137 s"
    - path: "tests/veille/auto-perimetre.test.ts"
      provides: "d4 morceau B (15 tests, l.569-684 : délais, écritures parasites, ci:local et verrous, liste fermée des codes), environ 131 s"
  key_links:
    - from: "tests/veille/auto-*.test.ts (les 4 nouveaux)"
      to: "tests/helpers/preparation-auto.ts"
      via: "import des helpers et appel enregistrerGardeDepot() au niveau du module"
      pattern: "^enregistrerGardeDepot\\(\\);"
    - from: "tests/helpers/preparation-auto.ts"
      to: "tests/helpers/passage-auto.ts"
      via: "import de git, texte, URL_S, URL_C, CONFIRME et de enregistrerGardeDepot (relevé et contrôle du dépôt réel)"
      pattern: "from './passage-auto.ts'"
---

<objective>
Restructuration DE TESTS SEULEMENT. Découper `tests/veille/auto.test.ts` (995 lignes, 7 describe, 84 tests, 559 s lancé seul, un seul processus) en 4 fichiers de durée équilibrée, pour que `node --test "tests/**/*.test.ts"` les lance en parallèle. Après le quick 261211-g6z (PR #47), ce fichier est la nouvelle queue de l'étape test de `ci:local` : 559 s seul contre 160 s pour le plus gros lot d'auto-passage, soit environ 48 min estimées en suite complète (facteur de contention 5,13).

Output : `tests/helpers/preparation-auto.ts`, 4 fichiers `tests/veille/auto-*.test.ts`, ancien fichier supprimé, preuve d'égalité (comptage et liste des noms), mesure seule de `auto-secrets.test.ts`, SUMMARY avec les durées avant et après. La ligne de STATE est écrite par l'orchestrateur, pas par l'exécuteur.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@./CLAUDE.md
@.planning/quick/261211-g6z-decoupage-de-auto-passage/261211-g6z-PLAN.md
@.planning/quick/261211-g6z-decoupage-de-auto-passage/261211-g6z-SUMMARY.md
@tests/veille/auto.test.ts
@tests/helpers/passage-auto.ts

## Règles de charge (Mac à court de mémoire)

- Aucun test pendant les tâches 1 et 2 : lecture, écriture, grep, git, et le script `imports.mjs` (lecture seule) seulement.
- Tâche 3 : un fichier à la fois, en arrière-plan, sortie dans un fichier, commande exacte : `fnm exec --using=24 env TZ=Europe/Paris node --test --test-concurrency=1 --test-reporter=spec --test-timeout=7200000 <fichier>`, PATH avec `/opt/homebrew/bin` en premier. Jamais `npm test` complet, jamais e2e (ports 4173/4174 interdits), jamais build. `npm run check` une seule fois, seul, à la fin. Ne pas relancer `mesure-avant.sh` : la mesure avant est faite (`$TMPDIR/rtp-103/avant.fini` existe).
- Interdits : rien sous scripts/, src/, data/, config/, archives/, relecture/ ; pas package.json (le glob `tests/**/*.test.ts` prend les nouveaux fichiers tels quels) ; pas `tests/helpers/monde-auto.ts`, `tests/helpers/faux-claude.ts`, ni les `tests/veille/auto-passage-*.test.ts` ; ne pas toucher `~/.cache/rtp` ni `~/.config/rtp/` ; aucun accès serveur ; aucun passage réel ; aucun push ; aucune fusion ; aucune dépendance. Branche `ci/decoupage-auto` du worktree courant (empilée sur `ci/decoupage-auto-passage`, PR #47).
- Textes français ajoutés : ni tiret long ni tiret moyen ; aucun mot interdit (extrême, populiste, irresponsable, courageux, enfin). Commits terminés par `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Faits établis à la planification (code et log avant lus le 2026-12-11)

Fichier de référence : `785ac67:tests/veille/auto.test.ts` (995 lignes ; dernier commit qui le touche : 2310c6c). Numéros de ligne ci-dessous = ce fichier.

| # | Lignes | Nom exact du describe | Tests | Durée seule (avant-auto.log) | Fichier cible |
|---|--------|------------------------|-------|------------------------------|---------------|
| 1 | 115-215 | préparation : arrêts avant tout calcul coûteux | 13 | 48,0 s (dont environ 11,5 s de gabarit au 1er test, 13,2 s contre 1,6 à 3,7 s pour les autres) | arrets-et-ci |
| - | 217-230 | (fonction de module `creerSecondeVersion`, avec son JSDoc ; utilisée par d1 seulement) | | | arrets-et-ci, après d1 |
| 2 | 232-324 | préparation : identités, sources et vérification par deux agents | 17 | 107,8 s | identites |
| 3 | 326-437 | désistements et entrées sans arrêt (décision d’Erwan du 2026-12-01) | 11 | 72,8 s | desistements-commit |
| 4 | 439-685 | préparation : écriture, garde de périmètre, commit et ci:local | 23 | 171,7 s | SCINDÉ : A l.440-567 (8 tests, 52,2 s) dans desistements-commit ; B l.569-684 (15 tests, 119,5 s) dans perimetre |
| 5 | 687-753 | sources longues (quick 261203-0kr) | 5 | 41,7 s | arrets-et-ci |
| 6 | 755-947 | ci:local : délai et nouvel essai (quick 261203-0kr) | 12 (dont 2 dans le describe imbriqué « contrat avec de vrais processus », l.865-940) | 65,8 s | arrets-et-ci |
| 7 | 949-995 | verrou de ci:local (WR-08) | 3 (purs ou presque) | 0,06 s | arrets-et-ci |

Log avant : `ℹ tests 84`, `ℹ suites 8`, `ℹ pass 84`, `ℹ fail 0`, `ℹ cancelled 0`, `ℹ duration_ms 559372`, exit=0. Somme des describe : 507,9 s ; les 51 s restantes sont le démarrage et le `after` de module qui détruit environ 70 mondes ; elles se répartissent entre les fichiers.

Morceaux de d4 (durées du log avant) : A = l.440 « nouvelle personne déclarée » 10,2 ; « sortie d’une personne connue » 7,0 ; WR-05 5,9 ; « constat de programme infirmé » 5,0 ; WR-03 citation 4,6 ; WR-03 source longue 9,2 ; « constat de programme insuffisant » 5,4 ; « contrôle rouge pendant la préparation » 4,9 (fin l.567 `  });`, l.568 vide). B = commentaire l.569-570 (quick 261203-jlz) puis l.571 « délais de production inchangés » jusqu'à l.684 « tous les codes d’arrêt renvoyés appartiennent à la liste fermée » (boucle de 2 délais, ids.lock, boucle de 5 parasites, ci:local rouge, 4 verrous, liste fermée). Le describe d4 se ferme l.685.

Durées attendues seules (gabarit environ 11,5 s ajouté au premier test de chaque fichier qui ne commence pas par d1) : arrets-et-ci 48,0 + 41,7 + 65,8 + 0,1 = 155,6 s ; identites 107,8 + 11,5 = 119,3 s ; desistements-commit 72,8 + 52,2 + 11,5 = 136,5 s ; perimetre 119,5 + 11,5 = 131,0 s. Moyenne 135,6 s ; plus gros 1,15 fois la moyenne (critère 1,3) ; chacun sous 180 s même avec sa part des 51 s. `ℹ suites` passe de 8 à 9 (d4 apparaît deux fois) : attendu, ce n'est pas un test.

- **Aucune dépendance d'état entre describe.** Contrairement à auto-passage (Map `vues` lue par la table des codes), auto.test.ts n'a aucun état de module lu par un test d'un autre describe : `mondes` ne sert qu'au nettoyage ; `creerSecondeVersion` n'est appelé que par d1 ; les états locaux (`base` et `n` de d7, `dossier` et `pids` du describe imbriqué de d6, avec leurs `after` propres, `lancementsCi`, `sansPoussee`, `verrouCi` de d6, `REMPLI`, `long`, `RENONCE`, `CIT_RENONCE`, `desistementLong` de d5, `doutes` de d2, `defauts` de d3, `parasites` de d4 B) restent dans leur describe. Les tests purs de la liste fermée des codes (l.676) et de d7 ne lisent rien d'autre. La répartition est donc libre : elle suit les durées. L'ordre d'origine est gardé dans chaque fichier.
- **Réutilisation de passage-auto.ts, vérifiée.** `diff <(sed -n '24,36p;38p' tests/veille/auto.test.ts) <(sed -n '20,32p;34p' tests/helpers/passage-auto.ts | sed 's/^export //')` est vide : `git`, `statutReel`, `PHRASE`, `URL_S`, `URL_C`, le commentaire WR-04, `NOMS_PAGE`, `texte`, `CONFIRME` sont identiques octet pour octet. Ils sont IMPORTÉS de passage-auto.ts (aucune copie). DIFFÉRENTS, donc propres à preparation-auto.ts : `TEXTES` (3e URL `https://exemple.test/desistement`), `nouvelle` (prend une surcharge : `nouvelle(surcharge)(j)`), `monde` (sans `telegram: true`). `mondes` de passage-auto.ts est privé et ne contient que les mondes de passage-auto ; preparation-auto.ts a donc son propre `mondes` privé.
- **Garde du dépôt réel sans copie.** `enregistrerGardeDepot()` de preparation-auto.ts appelle d'abord celui de passage-auto.ts (importé sous le nom `gardeDepotPassage`), qui enregistre le `before` (relevé `statutReel()`) et le `after` (assertion « le dépôt réel est inchangé par les tests », puis destruction des mondes de passage-auto, aucun ici), puis enregistre un second `after(() => { for (const m of mondes) m.detruire(); })` pour ses propres mondes. node:test exécute les hooks `after` d'une même suite dans l'ordre d'enregistrement : l'ordre d'origine (assertion puis destruction) est conservé. passage-auto.ts n'est PAS modifié sauf son commentaire d'en-tête (tâche 2).
- **État de module par processus.** `node --test` lance chaque fichier dans son propre processus : `mondes`, le relevé du dépôt et le gabarit de monde-auto.ts sont propres à chaque fichier.
- **Références vivantes à `tests/veille/auto.test.ts`** (`git grep` hors .planning) : une seule, `tests/scripts/ci-local.test.ts` l.610, chemin d'exemple dans une sortie de test FABRIQUÉE (`bloc('tests/veille/auto.test.ts', 'vrai rouge', 'Error: vrai')`) ; seul `classerSortieTests(...).resultat === 'echec'` est vérifié, le chemin n'est jamais ouvert. Ce n'est pas un renvoi au fichier : NE PAS le changer (cela toucherait un test sans rapport). RUNBOOK, docs, scripts, .github : aucune mention (les `veille/auto` de RUNBOOK et ARCHITECTURE désignent le worktree `~/.cache/rtp/veille/auto`). Pièces historiques de `.planning` (10.3-RESEARCH, 10.3-09-SUMMARY, SUMMARY de quicks) : ne pas les réécrire.
- **auto-secrets.test.ts** : 171 lignes, 1 describe (« SC-4 : aucune sentinelle dans les sorties de l'automate »), 4 tests, son propre `creerMondeAuto` ; jamais mesuré seul. Probablement léger ; à mesurer en tâche 3, découpage seulement s'il dépasse environ 100 s (alors : le signaler au SUMMARY et ne PAS le découper dans ce quick, il n'a qu'un describe de 4 tests ; proposer un quick suivant).
- **Types.** tsconfig étend `astro/tsconfigs/strict` : `verbatimModuleSyntax` (`import type` pour tout type), pas de `noUnusedLocals` : les imports inutiles sont contrôlés par `$TMPDIR/rtp-103/imports.mjs` (lecture seule, ne gère que les imports sur une ligne : garder tous les imports sur une ligne). Le type `Ligne` (l.40) reste non exporté (seuls `nouvelle` et `fictive` s'en servent, dans le helper).

## Extraction et comparaison (réutiliser `$TMPDIR/rtp-103/noms.awk`, déjà présent, sans le modifier)

Préfixe des logs de ce quick : `gzg-` (NE PAS utiliser `apres-auto-*`, qui attraperait les logs `apres-auto-passage-*` de g6z).

```bash
L=$TMPDIR/rtp-103
avant_n=$(grep -E '^ℹ tests ' $L/avant-auto.log | awk '{print $3}')
apres_n=$(cat $L/gzg-apres-auto-*.log | grep -E '^ℹ tests ' | awk '{s+=$3} END {print s}')
echo "avant=$avant_n apres=$apres_n"; test "$avant_n" = "$apres_n"
LC_ALL=C awk -f $L/noms.awk $L/avant-auto.log | LC_ALL=C sort > $L/gzg-noms-avant.txt
for f in $L/gzg-apres-auto-*.log; do LC_ALL=C awk -f $L/noms.awk "$f"; done | LC_ALL=C sort > $L/gzg-noms-apres.txt
wc -l $L/gzg-noms-avant.txt $L/gzg-noms-apres.txt; diff $L/gzg-noms-avant.txt $L/gzg-noms-apres.txt && echo "LISTES IDENTIQUES"
grep -hE '^ℹ (fail|cancelled) ' $L/gzg-apres-auto-*.log   # toutes à 0
```

`gzg-apres-auto-*.log` ne doit contenir QUE les 4 nouveaux fichiers : le log d'auto-secrets s'appelle `gzg-seul-auto-secrets.log`. Contrôle de cohérence : `wc -l gzg-noms-avant.txt` = 84.

<interfaces>
tests/helpers/passage-auto.ts (INCHANGÉ hors commentaire d'en-tête) exporte, entre autres : git(cwd, args): string ; statutReel(): string ; PHRASE ; URL_S ; URL_C ; NOMS_PAGE ; texte(url): TexteSource ; CONFIRME ; enregistrerGardeDepot(): void (before : relevé ; after : assertion du dépôt réel puis destruction de SES mondes). Ne PAS importer de passage-auto.ts : TEXTES, nouvelle, monde, avecPersonne (différents ou sans objet ici).
tests/helpers/monde-auto.ts (INCHANGÉ) : creerMondeAuto ; lignePersonneFictive ; sortieAgent ; sortieMotif ; ligneFictive ; ajouterMesurePublieeFictive ; ARCHIVE_FICTIVE, CASES_SANTE, MESURE_FICTIVE, SOURCE_FICTIVE, FICHE_FICTIVE, FICTIF, JETON_AGENT_SENTINELLE, DELAIS_MONDE ; types JeuAmont, MondeAuto, OptionsMonde.
Les imports l.3-22 de l'ancien fichier sont la liste de référence : chaque nouveau fichier ne garde que ceux qu'il utilise.
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1 : module tests/helpers/preparation-auto.ts et répartition des 7 describe en 4 fichiers (lecture et écriture seulement, aucun test lancé)</name>
  <read_first>
    - tests/veille/auto.test.ts (EN ENTIER, une seule lecture ; ou `git show 785ac67:tests/veille/auto.test.ts`)
    - tests/helpers/passage-auto.ts l.1-74 (exports réutilisés et enregistrerGardeDepot)
    - $TMPDIR/rtp-103/decoupe.py (modèle du script de découpe de g6z : lecture par plages de lignes depuis git show, assertions d'ancrage)
    - $TMPDIR/rtp-103/imports.mjs (contrôle des imports inutilisés)
  </read_first>
  <files>tests/helpers/preparation-auto.ts, tests/veille/auto-arrets-et-ci.test.ts, tests/veille/auto-identites.test.ts, tests/veille/auto-desistements-commit.test.ts, tests/veille/auto-perimetre.test.ts, tests/veille/auto.test.ts (git rm)</files>
  <action>
Interdit dans cette tâche : lancer un test, `astro check`, un build ou e2e.

A. Écrire hors dépôt `$TMPDIR/rtp-103/decoupe-auto.py` sur le modèle de decoupe.py : source = `git -C <worktree> show 785ac67:tests/veille/auto.test.ts`, assertions d'ancrage (995 lignes ; l.115 commence par `describe('préparation : arrêts`, l.232 `describe('préparation : identités`, l.326 `describe('désistements`, l.439 `describe('préparation : écriture`, l.567 vaut `  });`, l.569 commence par `  // Quick 261203-jlz`, l.685 vaut `});`, l.687 `describe('sources longues`, l.755 `describe('ci:local : délai`, l.949 `describe('verrou de ci:local`). Les corps sont pris CARACTÈRE POUR CARACTÈRE par plages de lignes (aucune réécriture de nom, de corps, de commentaire).

B. `tests/helpers/preparation-auto.ts`. En-tête de commentaire en français : helpers de la préparation d'un passage automatique, partagés par les 4 fichiers tests/veille/auto-*.test.ts découpés de auto.test.ts (quick 261211-gzg) ; constantes identiques importées de passage-auto.ts ; un fichier de test est un processus, donc `mondes` et le relevé du dépôt réel sont propres à chaque fichier ; reprendre « Aucun GitHub, aucun serveur, aucun vrai claude, aucun réseau ». Imports sur une ligne chacun : `after` de node:test ; assert ; `existsSync`, `readFileSync` de node:fs ; path ; `preparerPassage` et `import type { Preparation }` de `../../scripts/lib/veille/auto.ts` ; `lireYamlPlafonne` de `../../src/lib/content-core/yaml-plafonne.ts` ; `import type { TexteSource }` ; `creerMondeAuto`, `lignePersonneFictive`, `sortieMotif` et `import type { JeuAmont, MondeAuto, OptionsMonde }` de `./monde-auto.ts` ; `CONFIRME`, `URL_C`, `URL_S`, `enregistrerGardeDepot as gardeDepotPassage`, `git`, `texte` de `./passage-auto.ts` (ajuster au strict nécessaire avec imports.mjs). Corps, à l'identique et dans l'ordre, avec `export ` devant `const`/`function` (sauf `mondes` et `type Ligne`, privés) : l.37 (`TEXTES`), l.40-104 (`type Ligne`, `nouvelle`, commentaire WR-11, `fictive`, `changerStatut`, JSDoc et `dernierStatut`, `relecturesStatut`, `ligneTable`, commentaire et `DETAIL`, `CIT_DETAIL`, `URL_D`, `desistement`, `motif`, `mondes`, `monde`, `nomsAppels`, `sansWorktreeNiCommit`, `arret`). Puis `export function enregistrerGardeDepot(): void` avec JSDoc (à appeler une fois au niveau du module de chaque fichier de test, avant le premier describe ; relevé et contrôle du dépôt réel délégués à passage-auto.ts, puis destruction des mondes de ce module, dans cet ordre comme avant le découpage) : corps `gardeDepotPassage();` puis `after(() => { for (const m of mondes) m.detruire(); });`. Les l.24-36 et 38 NE SONT PAS copiées (importées).

C. Créer 4 fichiers. Chacun : en-tête (l.1-2 de l'ancien fichier, puis « Découpé de auto.test.ts (quick 261211-gzg) pour que node --test lance les lots en parallèle » et le thème) ; imports dont IL a besoin, un par ligne de source comme l'ancien fichier (`../helpers/preparation-auto.ts` pour les helpers propres, `../helpers/passage-auto.ts` pour `git`, `PHRASE`, `URL_S`, `URL_C`, `NOMS_PAGE`, `CONFIRME`, `texte` s'ils sont utilisés, le reste comme l.3-22 ; `import type` pour tout type) ; `enregistrerGardeDepot();` (celui de preparation-auto.ts) au niveau du module AVANT le premier describe ; puis les plages :
  - `tests/veille/auto-arrets-et-ci.test.ts` (environ 156 s, 33 tests) : l.115-215 (d1), l.216-230 (`creerSecondeVersion` et son JSDoc, à sa place après d1), l.687-753 (d5), l.755-947 (d6, describe imbriqué compris), l.949-995 (d7).
  - `tests/veille/auto-identites.test.ts` (environ 119 s, 17 tests) : l.232-324 (d2).
  - `tests/veille/auto-desistements-commit.test.ts` (environ 137 s, 19 tests) : l.326-437 (d3) ; puis d4 morceau A = l.439 (en-tête du describe, même chaîne exacte) + l.440-567 + une ligne `});`.
  - `tests/veille/auto-perimetre.test.ts` (environ 131 s, 15 tests) : d4 morceau B = l.439 (même en-tête, même chaîne, mêmes apostrophes) + l.569-685.
Un describe scindé apparaît donc dans deux fichiers sous un nom EXACTEMENT identique, chaque morceau gardant ses tests dans l'ordre d'origine ; les chemins « describe > it » ne changent pas. Aucun autre écart sans le justifier au SUMMARY par les durées.

D. `git rm tests/veille/auto.test.ts`. Contrôles sans lancer de test : (1) `node $TMPDIR/rtp-103/imports.mjs tests/helpers/preparation-auto.ts tests/veille/auto-arrets-et-ci.test.ts tests/veille/auto-identites.test.ts tests/veille/auto-desistements-commit.test.ts tests/veille/auto-perimetre.test.ts` n'imprime aucune ligne `INUTILISE` ; (2) pour chaque export de preparation-auto.ts et chacun de `git PHRASE URL_S URL_C NOMS_PAGE CONFIRME texte`, `grep -w` dans chaque fichier de test : un nom utilisé hors import doit être importé ; (3) multiensemble : les lignes non vides des 4 fichiers après `enregistrerGardeDepot();`, plus les lignes de corps de preparation-auto.ts sans le préfixe `export `, égalent les lignes non vides de l.24-995 de l'ancien fichier hors l.106-113 (ancienne garde) et hors l.24-36 et 38 (importées), à 2 lignes près en plus (un en-tête de describe d4 et un `});` du describe scindé), et à la nouvelle fonction `enregistrerGardeDepot` près (script jetable hors dépôt, sortie « MULTIENSEMBLE OK » ou la liste des écarts).

Commit : `test(quick-261211-gzg): découpe auto.test.ts en quatre fichiers et un module d'aide de la préparation` (dernière ligne `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`).
  </action>
  <verify>
    <automated>cd /Users/erwanhenry/claude-projects/reveleTonProg/.claude/worktrees/admiring-torvalds-b343d6 && N="tests/veille/auto-arrets-et-ci.test.ts tests/veille/auto-identites.test.ts tests/veille/auto-desistements-commit.test.ts tests/veille/auto-perimetre.test.ts" && test ! -e tests/veille/auto.test.ts && test "$(cat $N | grep -Ec '^ +it\(')" -eq "$(git show 785ac67:tests/veille/auto.test.ts | grep -Ec '^ +it\(')" && for f in $N; do test "$(grep -c '^enregistrerGardeDepot();' $f)" -eq 1 || echo "GARDE ABSENTE $f"; done && test "$(grep -h "^describe('préparation : écriture, garde de périmètre, commit et ci:local'" $N | wc -l)" -eq 2 && test "$(node $TMPDIR/rtp-103/imports.mjs tests/helpers/preparation-auto.ts $N | grep -c INUTILISE)" -eq 0 && ! grep -nE "^(export )?const (git|statutReel|PHRASE|URL_S|URL_C|NOMS_PAGE|texte|CONFIRME) =" tests/helpers/preparation-auto.ts && test "$(git diff --name-only 785ac67 -- scripts src data config archives relecture package.json tests/helpers/monde-auto.ts tests/helpers/faux-claude.ts 'tests/veille/auto-passage-*.test.ts' | wc -l)" -eq 0 && echo OK</automated>
  </verify>
  <done>Ancien fichier supprimé ; 4 fichiers dont le total des lignes `it(` égale celui de 785ac67 ; d4 présent deux fois sous le même nom ; un seul module d'aide propre, constantes identiques importées de passage-auto.ts sans copie ; chaque fichier appelle enregistrerGardeDepot() une fois ; aucun import inutile ; multiensemble vérifié ; aucun fichier interdit touché ; commit fait.</done>
</task>

<task type="auto">
  <name>Task 2 : références vivantes à auto.test.ts et commentaire d'en-tête de passage-auto.ts</name>
  <read_first>
    - tests/helpers/passage-auto.ts l.1-3 (en-tête)
    - tests/scripts/ci-local.test.ts l.590-625 (sortie fabriquée qui cite le chemin)
  </read_first>
  <files>tests/helpers/passage-auto.ts (commentaire d'en-tête seulement)</files>
  <action>
A. `tests/helpers/passage-auto.ts` l.1 : compléter le commentaire d'en-tête pour dire que les constantes de base (`git`, `statutReel`, `PHRASE`, `URL_S`, `URL_C`, `NOMS_PAGE`, `texte`, `CONFIRME`) et la garde du dépôt réel sont aussi utilisées par tests/helpers/preparation-auto.ts (quick 261211-gzg). Commentaire seulement : aucune ligne de code de ce fichier ne change (contrôle : `git diff 785ac67 -- tests/helpers/passage-auto.ts | grep -E '^[+-][^+-]' | grep -vE '^[+-]//'` vide).

B. Références : relancer `git grep -n "veille/auto\.test\|auto\.test\.ts" -- ':!.planning' | grep -v deploiement/auto.test`. Seule ligne attendue : `tests/scripts/ci-local.test.ts:610` (chemin d'exemple dans une sortie fabriquée, jamais ouvert ; ne pas la modifier, raison au SUMMARY). Toute autre ligne trouvée dans docs/, RUNBOOK, scripts/ (lecture seule : ne pas modifier scripts/, le signaler), .github/ ou un commentaire de tests/ est mise à jour vers le ou les nouveaux fichiers. Pièces historiques de `.planning` : ne pas réécrire.

Commit : `test(quick-261211-gzg): en-tête de passage-auto.ts et références au découpage de auto.test.ts` (même ligne Co-Authored-By).
  </action>
  <verify>
    <automated>cd /Users/erwanhenry/claude-projects/reveleTonProg/.claude/worktrees/admiring-torvalds-b343d6 && test -z "$(git diff 785ac67 -- tests/helpers/passage-auto.ts | grep -E '^[+-][^+-]' | grep -vE '^[+-]//')" && grep -q 'preparation-auto' tests/helpers/passage-auto.ts && test "$(git grep -n 'veille/auto\.test\|auto\.test\.ts' -- ':!.planning' | grep -v deploiement/auto.test | grep -v '^tests/scripts/ci-local.test.ts:610:' | wc -l)" -eq 0 && echo OK</automated>
  </verify>
  <done>En-tête de passage-auto.ts à jour, aucune ligne de code changée ; plus aucune référence vivante à tests/veille/auto.test.ts hors la sortie fabriquée de ci-local.test.ts, laissée telle quelle avec sa raison.</done>
</task>

<task type="auto">
  <name>Task 3 : mesure après (4 fichiers et auto-secrets, un à la fois), preuve d'égalité, astro check, SUMMARY</name>
  <read_first>
    - $TMPDIR/rtp-103/mesure-apres.sh (modèle du lanceur de g6z)
    - $TMPDIR/rtp-103/avant-auto.log (lignes `^✔ `, `^ℹ`, `exit=`)
    - .planning/quick/261211-g6z-decoupage-de-auto-passage/261211-g6z-SUMMARY.md (plan du SUMMARY et chiffres de contention : k = 5,13, étape 4499 s sur e222be8)
    - $HOME/.claude/get-shit-done/templates/summary.md
  </read_first>
  <files>.planning/quick/261211-gzg-decoupage-de-auto-test/261211-gzg-SUMMARY.md, fichiers hors dépôt sous $TMPDIR/rtp-103/</files>
  <action>
A. Écrire hors dépôt `$TMPDIR/rtp-103/mesure-gzg.sh` (bash, sur le modèle de mesure-apres.sh) : `export PATH=/opt/homebrew/bin:$PATH` ; `cd` dans le worktree courant (chemin absolu) ; `L=$TMPDIR/rtp-103` ; liste EXPLICITE et ordonnée : `auto-arrets-et-ci auto-identites auto-desistements-commit auto-perimetre` puis `auto-secrets` ; pour chacun, l'un après l'autre : préfixe `gzg-apres-` pour les 4 nouveaux, `gzg-seul-` pour auto-secrets ; `date +%s > $L/<préfixe><n>.debut`, `fnm exec --using=24 env TZ=Europe/Paris node --test --test-concurrency=1 --test-reporter=spec --test-timeout=7200000 tests/veille/<n>.test.ts > $L/<préfixe><n>.log 2>&1`, `echo "exit=$?" >> $L/<préfixe><n>.log`, `date +%s > $L/<préfixe><n>.fin` ; à la fin `echo FINI > $L/gzg.fini`. Le lancer en arrière-plan (run_in_background), sans aucun autre test en même temps, et attendre la notification de fin (environ 10 à 11 min). Coupure de session : relancer le script, il refait tout.

B. Quand `gzg.fini` existe : lancer la comparaison du contexte. Exiger : `avant=84 apres=84` ; « LISTES IDENTIQUES » ; `wc -l gzg-noms-avant.txt` = 84 ; 4 fois `ℹ fail 0` et `ℹ cancelled 0` ; 4 fois `exit=0` ; log d'auto-secrets : `ℹ fail 0`, exit=0. Puis lancer UNE fois `npm run check` (astro check, seul processus lourd du moment) et exiger 0 erreur.

C. Échec d'un test après découpage : comparer avec la ligne du même test dans avant-auto.log ; s'il passait avant, c'est le découpage (import manquant, plage mal coupée) : corriger les fichiers de tests, jamais une assertion, puis relancer SEUL le fichier concerné (même commande, même nom de log). S'il échouait déjà avant : ne rien corriger, le signaler.

D. auto-secrets : lire `ℹ duration_ms` de `gzg-seul-auto-secrets.log`. Sous environ 100 000 ms : non découpé, le dire. Au-dessus : NE PAS le découper ici (1 describe, 4 tests), le signaler au SUMMARY avec la durée de chaque test et proposer un quick suivant.

E. SUMMARY `.planning/quick/261211-gzg-decoupage-de-auto-test/261211-gzg-SUMMARY.md` (frontmatter du gabarit GSD, `requirements-completed: [QUICK-261211-GZG]`, `metrics.tests_avant: 84`, `tests_apres: 84`). Contenu obligatoire :
1. Tableau « describe, tests, durée seule avant, durée seule après, fichier cible » pour les 7 describe (d4 en deux morceaux A et B).
2. Tableau par fichier : `ℹ tests`, `ℹ suites`, `ℹ duration_ms`, exit ; ligne AVANT auto.test.ts (84, 8, 559372, 0) ; moyenne et rapport plus gros / moyenne (critère 1,3) ; ligne auto-secrets.
3. Preuve : commandes exactes du contexte, `avant=84 apres=84`, « LISTES IDENTIQUES », fail 0, cancelled 0, `npm run check` 0 erreur.
4. Dépendances d'état : aucune entre describe (raison du contexte) ; garde du dépôt réel : relevé et assertion par passage-auto.ts puis destruction des mondes de preparation-auto.ts, ordre conservé.
5. Durée attendue de l'étape test, hypothèse explicite : k = 5,13 (g6z) ; queue d'auto.test.ts avant = 5,13 × 559 = 2868 s ; après = 5,13 × plus gros lot après ; nouvelle queue de l'étape = max des fichiers lourds (comparer avec auto-passage-codes 160 s seul, et auto-secrets) ; dire que seule une vraie exécution de `ci:local` par l'orchestrateur le confirmera (non lancée ici).
6. Lenteurs : tests après plus de 2 fois plus lents qu'avant (même Mac, lancés seuls), s'il y en a ; le premier test de chaque fichier porte la construction du gabarit (environ 11 s).
7. Références : seule `tests/scripts/ci-local.test.ts:610` cite encore le chemin, dans une sortie fabriquée, laissée telle quelle (raison) ; en-tête de passage-auto.ts mis à jour ; pièces historiques de `.planning` laissées.
8. Écarts au plan, s'il y en a.
Ne pas écrire STATE.md (l'orchestrateur le fait). Commit : `docs(quick-261211-gzg): résumé, durées avant et après, preuve d'égalité des tests` (même ligne Co-Authored-By). Ne pas pousser.
  </action>
  <verify>
    <automated>L=$TMPDIR/rtp-103; f=/Users/erwanhenry/claude-projects/reveleTonProg/.claude/worktrees/admiring-torvalds-b343d6/.planning/quick/261211-gzg-decoupage-de-auto-test/261211-gzg-SUMMARY.md; test -f $L/gzg.fini && test "$(ls $L/gzg-apres-auto-*.log | wc -l)" -eq 4 && test "$(grep -E '^ℹ tests ' $L/avant-auto.log | awk '{print $3}')" = "$(cat $L/gzg-apres-auto-*.log | grep -E '^ℹ tests ' | awk '{s+=$3} END {print s}')" && diff <(LC_ALL=C awk -f $L/noms.awk $L/avant-auto.log | LC_ALL=C sort) <(for x in $L/gzg-apres-auto-*.log; do LC_ALL=C awk -f $L/noms.awk "$x"; done | LC_ALL=C sort) && test "$(cat $L/gzg-apres-auto-*.log | grep -E '^ℹ (fail|cancelled) ' | awk '{s+=$3} END {print s+0}')" -eq 0 && test "$(cat $L/gzg-apres-auto-*.log | grep -c '^exit=0$')" -eq 4 && grep -q '^exit=0$' $L/gzg-seul-auto-secrets.log && test -f $f && grep -q 'LISTES IDENTIQUES' $f && grep -q 'auto-secrets' $f && ! grep -nE '–|—' $f && ! grep -niwE 'extrême|populiste|irresponsable|courageux|enfin' $f && echo EGALITE_PROUVEE</automated>
  </verify>
  <done>Mesure après faite fichier par fichier, seul ; 84 = 84, listes identiques, 0 échec, 0 annulé, exit=0 partout ; auto-secrets mesuré et décision écrite ; astro check sans erreur ; SUMMARY committé avec durées avant et après, durée attendue de l'étape chiffrée et son hypothèse ; STATE.md non touché.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| tests → dépôt réel | les tests travaillent sur des copies temporaires ; la garde before/after vérifie que `git status --porcelain` du dépôt réel est inchangé |
| tests → réseau, serveur, Telegram, claude | tout est simulé par monde-auto.ts et faux-claude.ts, inchangés |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-gzg-01 | Tampering | garde du dépôt réel perdue au découpage | mitigate | `enregistrerGardeDepot()` de preparation-auto.ts appelé une fois par fichier (grep, tâche 1) ; il délègue relevé et assertion à passage-auto.ts (même message) puis détruit ses mondes, dans l'ordre d'origine |
| T-gzg-02 | Repudiation | test supprimé ou affaibli en silence | mitigate | égalité stricte `ℹ tests` 84 = 84, diff vide des chemins « describe > it », multiensemble des lignes (tâche 1 D), aucune assertion modifiée |
| T-gzg-03 | Information disclosure | données réelles dans les tests | accept | aucune donnée nouvelle : corps recopiés à l'identique, personnes fictives seulement |
| T-gzg-04 | Denial of service | Mac à court de mémoire pendant la mesure | mitigate | aucun test en tâches 1 et 2 ; puis un fichier à la fois, `--test-concurrency=1`, en arrière-plan ; `npm run check` seul à la fin |
</threat_model>

<verification>
- Tâche 1 : structure (4 fichiers, ancien supprimé, nombre de `it(` égal, d4 deux fois, garde, imports, aucune copie des constantes de passage-auto.ts, fichiers interdits intacts).
- Tâche 2 : en-tête de passage-auto.ts, plus de référence vivante hors sortie fabriquée.
- Tâche 3 : `EGALITE_PROUVEE`, astro check sans erreur, SUMMARY complet.
</verification>

<success_criteria>
- 4 fichiers remplacent auto.test.ts ; chacun sous environ 180 s seul ; plus gros au plus 1,3 fois la moyenne (attendu environ 1,15).
- Même nombre de tests (84) et même liste triée de chemins « describe > it » avant et après.
- Aucun fichier hors tests/**, .planning/** modifié ; dans tests/, seuls les fichiers listés.
- auto-secrets mesuré seul, décision écrite.
- Durée attendue de l'étape test chiffrée avec son hypothèse.
</success_criteria>

<output>
Créer `.planning/quick/261211-gzg-decoupage-de-auto-test/261211-gzg-SUMMARY.md` à la fin (tâche 3).
</output>
</content>
</invoke>
