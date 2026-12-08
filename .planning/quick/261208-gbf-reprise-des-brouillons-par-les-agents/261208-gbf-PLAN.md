---
phase: quick-261208-gbf
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - scripts/lib/veille/reprise-brouillons.ts
  - scripts/lib/veille/etat-auto.ts
  - scripts/lib/veille/reserves-auto.ts
  - scripts/lib/veille/codes-auto.ts
  - scripts/lib/veille/alertes-auto.ts
  - scripts/lib/veille/perimetre-ecriture.ts
  - scripts/lib/veille/auto.ts
  - tests/veille/reprise-brouillons.test.ts
  - tests/veille/etat-auto.test.ts
  - tests/veille/reserves-auto.test.ts
  - tests/veille/alertes-auto.test.ts
  - tests/veille/perimetre-ecriture.test.ts
  - tests/veille/auto-passage.test.ts
  - tests/helpers/monde-auto.ts
  - tests/repo/docs.test.ts
  - docs/RUNBOOK.md
  - .planning/quick/261208-gbf-reprise-des-brouillons-par-les-agents/261208-gbf-SUMMARY.md
autonomous: true
requirements: [QUICK-261208-GBF]
must_haves:
  truths:
    - "Un statut retenu (le plus récent) laissé en brouillon par un commit d'import de l'automate est revu par les deux agents en mode publication, quand le passage n'a sinon rien à faire"
    - "Un brouillon écrit, ou touché ensuite, par un commit humain n'est jamais revu ni modifié (marqueur git blame, fail-closed)"
    - "Statut confirmé par les deux agents avec citations retrouvées mot pour mot : écrit relu par relireParAgent (relecteur l'agent d'IA Claude, journal de relecture), un seul commit, ci:local, push, déploiement par la chaîne normale"
    - "Refus des agents : aucun commit, compteur incrémenté dans etat-auto.json ; au troisième refus une seule alerte reprise_epuisee avec la réserve `statut non relu <fiche> (reprise_epuisee)` ; plus aucune tentative avant --reprendre, qui remet les compteurs à zéro"
    - "La garde de périmètre de la reprise n'admet que statut_relecture brouillon vers relu, relecteur, date_relecture du statut ciblé et une ligne de journal `statut:<fiche>` ; tout le reste est refusé (perimetre_ecriture)"
    - "Mode à blanc : recensement écrit au journal seulement, aucun agent, aucun compteur, aucune écriture"
  artifacts:
    - path: "scripts/lib/veille/reprise-brouillons.ts"
      provides: "Recensement des brouillons de l'automate (git blame), compteurs, constantes d'identité"
      exports: ["IDENTITE_AUTOMATE", "SUJET_IMPORT_AUTO", "SUJET_REPRISE", "TENTATIVES_MAX", "REPRISES_MAX_PAR_PASSAGE", "recenserBrouillonsAuto", "lireReprises", "aTenter", "noterRefus", "epuiser", "elaguer"]
    - path: "scripts/lib/veille/perimetre-ecriture.ts"
      provides: "verifierPerimetreReprise, garde étroite du commit de reprise"
      contains: "export function verifierPerimetreReprise"
    - path: "scripts/lib/veille/etat-auto.ts"
      provides: "champ reprisesBrouillons, lecture tolérante"
      contains: "reprisesBrouillons"
    - path: "tests/veille/reprise-brouillons.test.ts"
      provides: "tests légers du recensement et des compteurs (dépôt git temporaire, personnes fictives)"
  key_links:
    - from: "scripts/lib/veille/auto.ts (executerPassageAuto, sansJeu)"
      to: "reprendreBrouillons"
      via: "appel en mode publier après mettreMainEnLigne, seulement quand le jeu n'a rien à faire"
      pattern: "reprendreBrouillons\\("
    - from: "reprendreBrouillons"
      to: "verifierAvecDeuxAgents + relireParAgent + verifierPerimetreReprise + ciLocalSurCommit"
      via: "mêmes fonctions que l'étape (7) et (11) de l'import"
      pattern: "verifierPerimetreReprise\\("
    - from: "commit d'import (étape 12)"
      to: "SUJET_IMPORT_AUTO / IDENTITE_AUTOMATE"
      via: "message et identité construits depuis les constantes du marqueur"
      pattern: "SUJET_IMPORT_AUTO"
---

<objective>
Nouvelle tentative, par les deux mêmes agents, des statuts que l'AUTOMATE a laissés en brouillon (cas réel : joel-cheve, `declare` du 2026-11-25, brouillon écrit par le commit d'import d718d4f de l'automate). Aujourd'hui l'automate ne fait relire un statut que si le jeu data.gouv change pour la personne ; un refus des agents laisse le brouillon pour toujours et `--reprendre` répond « rien à faire ».

Purpose : finir le travail de l'automate sans jamais toucher un brouillon décidé par un humain ni affaiblir une garde.
Output : module `reprise-brouillons.ts`, champ `reprisesBrouillons` d'etat-auto.json, code d'issue `reprise_epuisee`, raison de réserve `reprise_epuisee`, garde de périmètre étroite, branchement dans `executerPassageAuto`, tests (personnes fictives seulement), RUNBOOK, SUMMARY.

Déjà fait, à NE PAS refaire : citation continue sans `[...]` (PR #36), raison du refus de déploiement au journal (#35), build depuis un worktree lié (#37). Le cas Chevé n'est PAS traité ici (aucune donnée réelle modifiée) : l'automate le reprendra après fusion.
</objective>

<decisions>
Choix du planificateur (à reprendre tels quels dans le code, les commentaires et le RUNBOOK) :

**M-1 Marqueur « brouillon de l'automate » : git blame, fail-closed.** Pour une fiche `src/content/candidats/<id>.yaml` (champ `id` égal au nom du fichier), on prend le statut RETENU en preview (`statutRetenu(statuts, 'preview')`, celui que `marquer statut` relit). Il est candidat seulement si : `statut_relecture: brouillon` ; date au jour (AAAA-MM-JJ, jamais AAAA-MM) ; code dans `LIBELLES_CODE` ; la fiche figure une et une seule fois dans `data/import/correspondances.yaml` (id amont et nom de famille). Puis `git blame --root --porcelain -L <début>,<fin> HEAD -- <fichier>` sur les lignes du bloc de ce statut (de `  - code:` à la ligne précédant l'item suivant ou la clé suivante de premier niveau) : soit B le commit de la ligne exacte `    statut_relecture: brouillon` du bloc ; B doit avoir `author-mail <automate@exemple.invalid>` ET un `summary` qui commence par `import(statuts): mise à jour autonome` ET ne pas être `boundary` ; chaque autre ligne du bloc doit venir de B ou d'un ancêtre de B (`git merge-base --is-ancestor X B`, statut 0). Toute autre situation (blame illisible, nombre d'items du texte différent du nombre de statuts, ligne venue d'un commit humain postérieur, identité ou sujet différent) : écarté, jamais touché.
Pourquoi : c'est le seul marqueur qui reconnaît les brouillons DÉJÀ existants (Chevé : tout son bloc vient de d718d4f, auteur `automate reveleTonProg <automate@exemple.invalid>`, sujet `import(statuts): mise à jour autonome, jeu data.gouv du 2026-11-01 (9de68e57845e)`) sans amorçage manuel, il est vérifiable par Erwan avec `git blame`, il survit à la perte ou à l'illisibilité d'etat-auto.json, et toute intervention humaine sur le bloc (y compris garder le brouillon en modifiant une ligne) retire le statut de la reprise. Les brouillons importés à la main par Erwan (Faure, Barnier, etc.) ont ses commits pour auteur : jamais retenus. Une liste dans etat-auto.json a été écartée : elle ne couvre pas Chevé sans écriture manuelle dans `~/.cache/rtp` (interdite) et disparaît avec un état illisible. Risque accepté et dit au RUNBOOK : l'identité `automate@exemple.invalid` est réservée à l'automate ; un commit humain qui la prendrait serait cru. Le message du commit d'import est désormais construit depuis la constante `SUJET_IMPORT_AUTO` et l'identité depuis `IDENTITE_AUTOMATE` (mêmes valeurs qu'aujourd'hui), pour que marqueur et écriture ne divergent jamais.

**M-2 Cohérence avec le jeu amont (fail-closed, non compté).** Octets amont de la veille (`lireEtat(d.dossier).dernierAmont`, empreinte sha256 revérifiée comme à l'étape (1)) ; indisponibles ou empreinte différente : aucune tentative, journal. La ligne amont de l'id (ligneAmont, `RefusDecider` attrapé) doit exister (sinon « absente du jeu », cas de la personne sortie du jeu) et sa source doit donner la même URL et la même date que le statut, par la même dérivation que l'import (`sourceDe` de scripts/lib/rapport-import.ts : url `urlAmont(src.url)`, date `date_publication ?? date`) ; sinon écarté pour ce passage (« jeu différent » : l'import s'en chargera). La question aux agents est EXACTEMENT celle de l'étape (7) : `{ genre: 'statut', personne: <nom de la ligne amont>, code, date, nomFamille: <nom de la table> }`, texte par `d.recupererTexte(<url du statut>)`, `verifierAvecDeuxAgents({ cfg, question, texte, lancer: d.lancer })`, `cfg = lireConfigAgent(d.home, d.dossier)` (même budget `--max-budget-usd` par appel, même délai d'agent).

**M-3 Compteurs.** Champ `reprisesBrouillons: { fiche, code, date, tentatives }[]` dans etat-auto.json, clé (fiche, code, date) : un nouveau statut (autre date) repart de zéro. Lecture tolérante comme `mainRefusee` : absent, pas un tableau ou entrée hors forme : ignoré ; au plus 50 entrées ; `tentatives` entier ; supérieur à 3 lu comme 3 ; non entier ou inférieur à 1 : entrée écartée. Compté : tout résultat `ok: false` de `verifierAvecDeuxAgents`, quelle que soit la raison (`citation_introuvable`, `insuffisant`, `nom_absent`, `delai`, `echec_processus`...) : coût borné. Non compté : source inaccessible (`recupererTexte` en échec : écarté pour ce passage, aucun agent), configuration de l'agent absente, statut écarté par M-1 ou M-2, statut confirmé puis passage arrêté par un code transitoire (`ci_inachevee`, `main_a_avance`, `push_echec`, `hors_ligne`...) : nouvel essai au passage suivant. Statut confirmé puis arrêt DÉFINITIF (code hors `CODES_TRANSITOIRES` : `ci_rouge`, `controle_rouge`, `perimetre_ecriture`...) : ses compteurs passent à 3 (épuisés, plus de relance avant `--reprendre`), l'alerte du code d'arrêt part comme d'habitude. Au plus 3 tentatives au total par statut (`TENTATIVES_MAX = 3`), au plus 1 par statut et par passage (une seule boucle par passage), au plus `REPRISES_MAX_PAR_PASSAGE = 3` statuts tentés par passage (tri par identifiant de fiche ; les suivants attendent le passage suivant), donc au plus 6 appels d'agent par passage. Après un recensement complet réussi, les entrées dont la clé n'est plus un brouillon recensé sont retirées (relecture humaine arrivée entre-temps, statut remplacé, personne sortie).

**M-4 `--reprendre` remet les compteurs à zéro** (`reprisesBrouillons = []`, dans le même bloc que `mainRefusee = null`) : c'est le geste d'Erwan après examen ; chaque brouillon encore marqué de l'automate a droit à 3 nouvelles tentatives. Pour sortir définitivement un statut de la reprise, un commit humain sur son bloc suffit (M-1), ou `npm run relecture -- marquer statut <candidat> --relecteur <nom>`.

**M-5 Alerte une seule fois.** Au 3e refus : réserve fermée `{ genre: 'statut_non_relu', fiche, raison: 'reprise_epuisee' }` (nouvelle raison de `RAISON_NON_RELU`, relue par `lireReserves`), ligne d'alerte `réserve : statut non relu <fiche> (reprise_epuisee)`, jamais de nom ni de texte d'agent. Si le passage publie aussi un commit de reprise, la réserve part dans l'alerte `publie`. Sinon nouvelle alerte d'issue `reprise_epuisee` (ajoutée à `CODES_ISSUE` et à `TOUJOURS_ANNONCEES` dans auto.ts : deux statuts épuisés sous la même empreinte ne doivent pas être dédupliqués ; l'unicité vient du compteur), sortie 0, libellé fixe : `statut laissé en brouillon par l'automate : non confirmé par les deux agents après trois tentatives, relecture humaine requise`. Refus 1 et 2 : journal et rapport local seulement (raison fermée), aucune alerte.

**M-6 Point d'accroche.** Dans `executerPassageAuto`, seulement en mode `publier`, APRÈS `mettreMainEnLigne`, à la place des deux `return sansJeu()` : (6) aucun jeu ou jeu déjà traité, et (7) `prep.code === 'rien_a_faire'`. Jamais quand le jeu produit un commit ou un arrêt (au plus un commit par passage), jamais en phase `pousse_non_deploye`, `retenu` ou `poussee_en_cours` (ces branches rendent la main avant). Code final sans commit : `main_en_ligne` si la tête vient d'être mise en ligne, sinon `rien_a_faire`, ou `reprise_epuisee` si une réserve d'épuisement est née.

**M-7 Pré-examen sans coût.** `reprendreBrouillons` fait d'abord un recensement sur le worktree dédié tel quel (déjà remis sur origin/main par `mettreMainEnLigne` ou la préparation), avec `d.executer` et le délai `gitMs`, sans `Arret` : toute erreur vaut « aucun candidat ». Aucun candidat à tenter : retour immédiat, ni fetch ni `deploy-auto etat` supplémentaires (les tests existants qui scriptent la suite des appels `etat` restent inchangés). Au moins un candidat : `worktreeSurMain`, garde de version en ligne identique à l'étape (3) (`situerEnLigne` ; `en_retard` : `main_a_avance` ; `inconnu` : `main_non_deploye`), puis recensement de référence (élagage des compteurs), puis tentatives.

**M-8 Mode à blanc : journal seulement.** Pré-examen du worktree tel quel, une ligne `auto : à blanc : <n> brouillon(s) de l'automate seraient revus par les agents (<fiches>)` ; aucun agent (aucun coût), aucun compteur, aucune écriture, jamais d'arrêt.

**M-9 Écriture et publication.** Statuts confirmés du passage : `relireParAgent(wt, { cases: [], statuts: confirmes.map(b => ({ candidat: b.fiche, code: b.code })) }, aujourdhui, d.maintenant)` (même `marquer`, même relecteur, `horsPerimetre` selon `codeDansPerimetre`, même journal) ; refus : `controle_rouge`. Sortie des thèmes (ADR-066) comme à l'étape (11) : `perimetreProduction` avant et après, réserve `mesures_retirees` si des mesures publiées quittent les thèmes. Validation de production (`scripts/validate.ts --root wt --mode production`, délai `validationMs`), `d.apresEcriture?.(wt)`, `git add --all -- src/content/candidats relecture`, `verifierPerimetreReprise` + contrôle des fichiers non indexés (même règle que l'étape 12), commit `IDENTITE_AUTOMATE`, `-c commit.gpgsign=false`, sujet `SUJET_REPRISE` = `relecture(statuts): reprise des brouillons de l'automate par les agents`, second paragraphe = comptes `reprise des brouillons : <n> confirmé(s), <m> refusé(s)`, puis `ciLocalSurCommit`. Publication : la fin actuelle de l'étape (9) (gel rejoué, moyen de push, intention `poussee_en_cours`, avance rapide, `pousse_non_deploye`, `deployer`) est extraite dans une fonction partagée par le jeu et la reprise, avec l'empreinte `p.etat.empreinteTraitee` pour la reprise (le jeu traité ne change pas).

**M-10 Rapport local.** Fichier `rapports-auto/<AAAA-MM-JJ>-reprise-<HHMMSS>.md` (0600, `ecrirePrive`, réutilise `rapportMarkdown`) écrit dès qu'un agent a été appelé ou qu'un arrêt survient : verdicts (`resumeVerdict`, noms et citations permis dans ce rapport hors dépôt seulement), compteurs, coût. Journal, alerte, état : identifiants de fiche et nombres seulement.
</decisions>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@./CLAUDE.md
@.planning/STATE.md
@scripts/lib/veille/auto.ts
@scripts/lib/veille/etat-auto.ts
@scripts/lib/veille/ecriture-auto.ts
@scripts/lib/veille/perimetre-ecriture.ts
@scripts/lib/veille/reserves-auto.ts

<interfaces>
Extraits du code actuel (base a53427b) ; l'exécuteur s'en sert sans exploration.

scripts/lib/veille/auto.ts (privés, à réutiliser dans le même fichier) :
- `class Arret extends Error { code: CodeArret; fiches: string[] }`
- `executerControle(d, quoi, commande, args, options, fiches?)` : délai dépassé donne `Arret('controle_inacheve')`
- `worktreeSurMain(d, chemins, note): string` (sha de la tête), `situerEnLigne(d, mode, wt, tete): Promise<Situation>`
- `ciLocalSurCommit(d, chemins, sha, note, fiches): Promise<void>`
- `rapportMarkdown(d, j, code, mode, empreinte, erreur)`, `resumeVerdict(nom, q, r)`, `interface Journal { lignes, verdicts, coutUsd, comptes, fiches, aNettoyer, reserves }`
- `alerter(p, ContenuAlerte)`, `termine(p, code, sortie, sha, rapport)`, `TOUJOURS_ANNONCEES`, `deployer(p, sha)`
- Étape 12 : commit `gitWt(['-c', 'user.name=automate reveleTonProg', '-c', 'user.email=automate@exemple.invalid', '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', message, '-m', j.comptes])`, message `import(statuts): mise à jour autonome, jeu data.gouv du ${miseAJour} (${empreinte.slice(0, 12)})`
- executerPassageAuto : `const sansJeu = (): ResultatAuto => termine(p, mainDeployee !== null ? 'main_en_ligne' : 'rien_a_faire', 0, mainDeployee, null);` appelé en (6) et après `prep.code === 'rien_a_faire'` ; bloc `--reprendre` qui remet `mainRefusee = null`.
- Test de garde existant (auto-passage.test.ts l.1064) : le source d'auto.ts doit garder `p.etat.phase = 'pousse_non_deploye'` AVANT `return await deployer(p, prep.sha)` (garder ces deux textes exacts dans la fonction extraite, paramètre nommé `prep`).

scripts/lib/veille/agent-claude.ts :
- `type CodeStatut = 'declare' | 'primaire' | 'pressenti' | 'empeche' | 'renonce'`, `LIBELLES_CODE: Record<CodeStatut, string>`
- `verifierAvecDeuxAgents(o: { cfg; question: QuestionAgent; texte: string | readonly string[]; lancer }): Promise<ResultatDouble>`
- `ResultatDouble = { ok: true; citations; dates; coutUsd } | { ok: false; raison: RaisonEchec; coutUsd; citation? }`
- `lireConfigAgent(home, dossierVeille): ConfigAgent` (lève si absente)

scripts/lib/veille/ecriture-auto.ts : `RELECTEUR_AGENT = "l'agent d'IA Claude"`, `relireParAgent(racine, { cases, statuts: { candidat, code }[] }, date, maintenant): { ok: true; relus } | { ok: false; refus; messages }`, `perimetreProduction(racine): Set<string>`, `mesuresPubliees(racine, id): number`.

scripts/lib/relecture/commandes/marquer.ts : la cible `statut` relit `statutRetenu(statuts, 'preview')` (le plus récent), écrit `statut_relecture: relu`, `relecteur`, `date_relecture` (forme réelle : `    statut_relecture: relu` / `    relecteur: l'agent d'IA Claude` / `    date_relecture: 2026-12-08`), puis ajoute au journal `{"horodatage":…,"action":"marquer","cible":"statut:<id>","relecteur":"l'agent d'IA Claude","date":…,"sha256":…}`.

src/lib/content-core/rules/equite.ts : `statutRetenu(statuts: unknown, mode: 'preview' | 'production'): Record<string, unknown> | undefined`.
scripts/lib/relecture/etat.ts : `codeDansPerimetre(code)`.
scripts/lib/veille/decider.ts : `ligneAmont(octets, idAmont): { id; nom; statut; source: { url; date } ; statut_detail? }` (lève `RefusDecider` si absente).
scripts/lib/datagouv.ts : `lireCorrespondances(data)` : `Record<idAmont, { id; prenom; nom; nom_tri; motif?; type_source_statut? }>`.
scripts/lib/veille/perimetre-ecriture.ts : `verifierPerimetre(racine, executer)`, `ligneRelectureAutorisee(ligne)`, `JOURNAL_RELECTURE`, `type RaisonPerimetre`.
scripts/lib/veille/etat-auto.ts : `EtatAuto`, `ETAT_AUTO_VIDE`, `lireEtatAuto` (modèle `mainRefusee: sha40(j.mainRefusee)`), `lignesEtatAuto`.
scripts/lib/veille/reserves-auto.ts : `ReserveAuto`, `RAISON_NON_RELU = { doute: 'doute_agent', dateAuMois: 'date_au_mois' }`, `lireReserve` (raison fermée).
tests/helpers/monde-auto.ts : `creerMondeAuto(o)`, `commitOrigineFichiers(fichiers, message)` (identité `Monde Auto Test`), `FICHE_FICTIVE = 'essai-fictif'` (statut `declare` du 2026-10-01 relu dans la base, source `URL_FICTIVE`, ligne amont `ligneFictive()` de même date et URL), `sortieAgent(verdict, citation)`. La base du monde simulé est UN commit `Monde Auto Test` : les vraies fiches (dont joel-cheve) n'y sont jamais des brouillons de l'automate.
tests/veille/auto-passage.test.ts : helpers `monde(o)`, `serveur(m, enLigneDepart)`, `scripter(m, s)`, `passer(m, deps, o)`, `alertes(m)`, `TEXTES`, `PHRASE`, `NOMS_PAGE`, `CONFIRME`.
</interfaces>
</context>

<charge_machine>
Le Mac est lent et court en mémoire. Règles pour TOUTES les commandes de test :
- Préfixe : `cd /Users/erwanhenry/claude-projects/reveleTonProg/.claude/worktrees/admiring-torvalds-b343d6 && PATH=/opt/homebrew/bin:$PATH fnm exec --using=24 env TZ=Europe/Paris node --test --test-concurrency=1 <UN fichier>`.
- Un seul fichier à la fois, jamais deux commandes node en parallèle, jamais `npm test` complet, jamais e2e, jamais build, jamais `npm run ci:local`.
- Légers (secondes) : tests/veille/reprise-brouillons.test.ts, etat-auto.test.ts, reserves-auto.test.ts, alertes-auto.test.ts, perimetre-ecriture.test.ts (petit dépôt git temporaire), tests/repo/docs.test.ts.
- LOURDS (monde simulé : copie du dépôt, vrai git, scripts d'import et de validation, plusieurs minutes) : tests/veille/auto-passage.test.ts et tests/veille/auto.test.ts. auto-passage seulement avec `--test-name-pattern` ciblé ; auto.test.ts jamais (laissé à la CI GitHub).
- `npm run check` (astro check, typage) : au plus une fois, en dernier, seul sur la machine ; s'il dépasse 10 min ou si la machine est chargée, le laisser à la CI et le dire dans le SUMMARY.
- Interdits : `npm run veille -- auto` (aucun passage réel), toucher `~/.cache/rtp` (ne jamais le vider) ou `~/.cache/rtp/veille/auto` ou `~/.config/rtp/`, tout accès serveur, tout vrai `claude`, Telegram ou réseau dans les tests, toute modification de `texte_source`, `archives/**`, d'une décision de `data/import/correspondances.yaml` ou des données réelles (`src/content/**`, `relecture/journal.jsonl`). Tests : personnes FICTIVES seulement (`essai-fictif`, ou fiches inventées dans un dépôt temporaire), jamais Chevé ni une personne réelle.
- Textes français : aucun tiret long ni moyen, aucun mot interdit du projet (liste dans CLAUDE.md), aucun texte public nouveau (src/ n'est pas touché).
</charge_machine>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1 : module reprise-brouillons (marqueur git blame, compteurs) et champ reprisesBrouillons d'etat-auto.json</name>
  <files>scripts/lib/veille/reprise-brouillons.ts, tests/veille/reprise-brouillons.test.ts, scripts/lib/veille/etat-auto.ts, tests/veille/etat-auto.test.ts</files>
  <read_first>
    - scripts/lib/veille/etat-auto.ts (modèle mainRefusee, lecture tolérante)
    - scripts/lib/veille/ecriture-auto.ts l.92-121 (lireFiches, perimetre, style « au texte »)
    - src/lib/content-core/rules/equite.ts (statutRetenu)
    - scripts/lib/veille/identite.ts (ID_CANDIDAT)
    - scripts/lib/datagouv.ts (lireCorrespondances) et src/lib/content-core/yaml-plafonne.ts (lireYamlPlafonne)
    - tests/veille/perimetre-ecriture.test.ts l.1-60 (dépôt git temporaire, identité locale, GIT_CONFIG_GLOBAL)
    - tests/veille/etat-auto.test.ts
  </read_first>
  <behavior>
    - recenser : fiche fictive dont le dernier statut `declare` daté au jour est en brouillon, bloc entier écrit par un commit d'identité `automate reveleTonProg <automate@exemple.invalid>` au sujet `import(statuts): mise à jour autonome, jeu ...` : retenue, avec fiche, idAmont, code, date, url, nomFamille tirés de la fiche et de correspondances.yaml
    - même fiche mais brouillon écrit par une autre identité : écartée `pas_automate`
    - identité de l'automate mais sujet `relecture(statuts): ...` : écartée `pas_automate`
    - brouillon de l'automate puis commit humain qui change une ligne du bloc (ex. `date_consultation`) : écartée `modifie_apres`
    - brouillon de l'automate puis commit humain hors du bloc (autre clé de premier niveau, ou statut plus ancien) : toujours retenue
    - bloc dont les lignes anciennes viennent d'un commit racine humain, ancêtre du commit de l'automate qui a seulement écrit la ligne `statut_relecture: brouillon` : retenue (cas du monde simulé)
    - date au mois (`2026-11`) : écartée `date_au_mois` ; statut retenu relu avec un statut plus ancien en brouillon : non candidate ; fiche absente de la table : `hors_table` ; code inconnu : `code_inconnu` ; nombre d'items du texte différent du nombre de statuts : `blocs_illisibles` ; blame en échec : `blame_illisible`
    - compteurs : lireReprises tolère absent, non tableau, entrée hors forme (écartée), tentatives 7 lu 3, 0 ou 1.5 écartée, 51 entrées tronquées à 50 ; noterRefus 0 puis 1, 2, 3 ; epuiser met 3 ; elaguer garde seulement les clés recensées ; aTenter exclut tentatives = 3, trie par fiche, garde 3 au plus
    - etat-auto : ancien fichier sans le champ lu `reprisesBrouillons: []` ; aller-retour écrire puis lire conservé ; lignesEtatAuto contient `Brouillons de l'automate en reprise : 2, dont 1 épuisé(s)`
  </behavior>
  <action>
Créer `scripts/lib/veille/reprise-brouillons.ts` (module sans import d'auto.ts, pour éviter un cycle ; en-tête de commentaire qui cite la demande d'Erwan du 2026-12-08 et les choix M-1 à M-4 du plan) :
- Constantes exportées : `IDENTITE_AUTOMATE = { nom: 'automate reveleTonProg', email: 'automate@exemple.invalid' }`, `SUJET_IMPORT_AUTO = 'import(statuts): mise à jour autonome'`, `SUJET_REPRISE = "relecture(statuts): reprise des brouillons de l'automate par les agents"`, `TENTATIVES_MAX = 3`, `REPRISES_MAX_PAR_PASSAGE = 3`, `REPRISES_MAX = 50`.
- Types : `BrouillonAuto { fiche; idAmont; code: CodeStatut; date; url; nomFamille }`, `RaisonEcart = 'date_au_mois' | 'code_inconnu' | 'hors_table' | 'blocs_illisibles' | 'blame_illisible' | 'pas_automate' | 'modifie_apres'`, `Recensement { brouillons: BrouillonAuto[]; ecartes: { fiche: string; raison: RaisonEcart }[] }`, `RepriseBrouillon { fiche; code: CodeStatut; date; tentatives: number }`, `GitLecture = (args: string[]) => { status: number | null; stdout: string }`.
- `blocsStatuts(texte: string): { debut: number; fin: number }[]` (numéros de ligne 1-indexés, bornes incluses) : lignes après la ligne `statuts:` de premier niveau ; un item commence par une ligne `  - ` ; il finit avant l'item suivant ou avant la première ligne non vide d'indentation nulle ; lignes vides de fin exclues. Purement textuel (même esprit que `blocsCouverture`).
- `lireBlame(porcelain: string): { lignes: string[]; commits: Map<string, { mail: string; sujet: string; boundary: boolean }> }` : en-têtes `^[0-9a-f]{40} \d+ \d+`, clés `author-mail`, `summary`, `boundary`, lignes de contenu préfixées d'une tabulation.
- `recenserBrouillonsAuto(racine, git: GitLecture): Recensement` : pour chaque `src/content/candidats/*.yaml` trié (lu par `lireYamlPlafonne`, `id` égal au nom du fichier sinon ignoré) ; `retenu = statutRetenu(statuts, 'preview')` ; ignoré sauf `statut_relecture === 'brouillon'` ; puis les écarts dans l'ordre : date non AAAA-MM-JJ, code hors `LIBELLES_CODE`, fiche absente ou en double dans `lireCorrespondances(...)` (reverse id vers idAmont), `blocsStatuts` de longueur différente de `statuts.length`, ligne `    statut_relecture: brouillon` absente du bloc d'index `statuts.indexOf(retenu)`, `git(['blame', '--root', '--porcelain', '-L', `${debut},${fin}`, 'HEAD', '--', <chemin relatif>])` en échec ou illisible ; règle M-1 avec `git(['merge-base', '--is-ancestor', X, B])` (statut 0 seulement). URL = `retenu.source.url` (chaîne https, sinon `blocs_illisibles`). Aucun `throw` vers l'appelant : toute exception de lecture d'une fiche donne un écart de cette fiche (fail-closed).
- Compteurs, purs : `lireReprises(v: unknown): RepriseBrouillon[]` (clés exactes, fiche `ID_CANDIDAT`, code `LIBELLES_CODE`, date AAAA-MM-JJ, tentatives selon M-3, 50 au plus), `cleEgale`, `tentativesDe(liste, b)`, `noterRefus(liste, b): { liste; tentatives }`, `epuiser(liste, b)`, `elaguer(liste, brouillons)`, `aTenter(brouillons, liste)`.
Dans `etat-auto.ts` : champ `reprisesBrouillons: RepriseBrouillon[]` avec commentaire (quick 261208-gbf, compteurs de la reprise, remis à zéro par `--reprendre`, ancien fichier lu `[]`), `ETAT_AUTO_VIDE.reprisesBrouillons = []`, lecture `lireReprises(j.reprisesBrouillons)`, ligne `Brouillons de l'automate en reprise : <n>, dont <m> épuisé(s)` ajoutée à `lignesEtatAuto`. Attention : `ETAT_AUTO_VIDE` est copié par `{ ...ETAT_AUTO_VIDE }` : le tableau partagé ne doit jamais être muté en place (les fonctions de compteurs rendent une nouvelle liste).
Tests légers dans `tests/veille/reprise-brouillons.test.ts` : dépôt git temporaire (mkdtemp, `GIT_CONFIG_GLOBAL=/dev/null`, commits avec `-c user.name=... -c user.email=...`), fiches inventées (`essai-un`, `essai-deux`...) et `data/import/correspondances.yaml` minimal ; `git` injecté = spawnSync dans ce dépôt. Écrire les tests d'abord (rouges), puis le module.
  </action>
  <verify>
    <automated>cd /Users/erwanhenry/claude-projects/reveleTonProg/.claude/worktrees/admiring-torvalds-b343d6 && PATH=/opt/homebrew/bin:$PATH fnm exec --using=24 env TZ=Europe/Paris node --test --test-concurrency=1 tests/veille/reprise-brouillons.test.ts && PATH=/opt/homebrew/bin:$PATH fnm exec --using=24 env TZ=Europe/Paris node --test --test-concurrency=1 tests/veille/etat-auto.test.ts</automated>
  </verify>
  <done>Les deux fichiers de test passent ; reprise-brouillons.ts n'importe pas auto.ts ; aucun test ne nomme une personne réelle (`grep -ci "chev" tests/veille/reprise-brouillons.test.ts` donne 0).</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2 : garde de périmètre étroite de la reprise, raison de réserve et code d'issue reprise_epuisee</name>
  <files>scripts/lib/veille/perimetre-ecriture.ts, tests/veille/perimetre-ecriture.test.ts, scripts/lib/veille/reserves-auto.ts, tests/veille/reserves-auto.test.ts, scripts/lib/veille/codes-auto.ts, scripts/lib/veille/alertes-auto.ts, tests/veille/alertes-auto.test.ts</files>
  <read_first>
    - scripts/lib/veille/perimetre-ecriture.ts (verifierPerimetre, ligneRelectureAutorisee)
    - tests/veille/perimetre-ecriture.test.ts (fabrique du dépôt temporaire, indexer)
    - scripts/lib/veille/reserves-auto.ts, tests/veille/reserves-auto.test.ts
    - scripts/lib/veille/codes-auto.ts, scripts/lib/veille/alertes-auto.ts, tests/veille/alertes-auto.test.ts l.25-45 (comptes de codes figés)
  </read_first>
  <behavior>
    - verifierPerimetreReprise accepte : fiche fictive ciblée dont seul le statut retenu passe de brouillon à relu avec relecteur `l'agent d'IA Claude` et date_relecture AAAA-MM-JJ, plus une ligne de journal `statut:<fiche>` par l'agent
    - refuse (raison `reprise`) : fiche non ciblée modifiée ; autre champ du statut ciblé modifié (date, source, motif) ; autre statut de la fiche modifié ; clé de premier niveau modifiée ; relecteur différent ; statut déjà relu dans HEAD ; ligne de journal `case:...` ou `statut:<autre fiche>` ou relecteur différent ; deux lignes de journal pour une fiche ; ligne de journal retirée ; fichier hors des deux chemins (ex. data/couverture-themes.yaml, ids.lock, correspondances.yaml) ; fichier ajouté, supprimé ou renommé ; texte_source ajouté
    - raisons : chemins seulement, jamais le contenu d'une ligne
    - réserve `{ genre: 'statut_non_relu', fiche, raison: 'reprise_epuisee' }` relue par lireReserves et écrite `statut non relu <fiche> (reprise_epuisee)` ; une raison inconnue reste écartée
    - codes : 6 issues dont `reprise_epuisee`, 25 arrêts inchangés, 31 libellés ; `reprise_epuisee` n'est pas transitoire ; libellé exact du plan (M-5)
  </behavior>
  <action>
Dans `perimetre-ecriture.ts`, ajouter `'reprise'` à `RaisonPerimetre` et exporter `verifierPerimetreReprise(racine: string, executer: Executer, fiches: readonly string[]): { ok: true } | { ok: false; raisons }` (commentaire : quick 261208-gbf, garde du commit de reprise, plus étroite que `verifierPerimetre` qui reste inchangée). Règles, toutes cumulées :
(a) `git diff --cached --no-renames --name-status -z` : chaque entrée doit avoir le statut `M` et le chemin `src/content/candidats/<f>.yaml` pour `f` dans `fiches` (chaque `f` conforme à `ID_CANDIDAT`) ou `relecture/journal.jsonl` ; sinon `reprise` (ou `suppression` pour D/R, comme aujourd'hui).
(b) Fiche : `git show HEAD:<chemin>` et `git show :<chemin>` lus par `lireYamlPlafonne` ; `i = statuts.indexOf(statutRetenu(statutsHEAD, 'preview'))` ; dans HEAD, statut i en `brouillon` sans `relecteur` ni `date_relecture` ; dans l'index, statut i avec `statut_relecture: 'relu'`, `relecteur === RELECTEUR_AGENT`, `date_relecture` AAAA-MM-JJ ; le statut i de l'index privé de ces trois clés et reporté à `brouillon` doit être `isDeepStrictEqual` (node:util) au statut i de HEAD ; tout le reste du document (autres clés, autres statuts, longueur) `isDeepStrictEqual`. En plus, au niveau des lignes (`git diff --cached -U0`) : exactement une ligne retirée `    statut_relecture: brouillon` et des lignes ajoutées parmi `    statut_relecture: relu`, `    relecteur: l'agent d'IA Claude`, `    date_relecture: AAAA-MM-JJ`, chacune au plus une fois. Sinon `reprise`.
(c) Journal : aucune ligne retirée ; chaque ligne ajoutée passe `ligneRelectureAutorisee` ET a `cible === 'statut:<f>'` avec `f` dans les fiches modifiées ; exactement une ligne par fiche modifiée. Sinon `reprise`.
(d) Règle `texte_source` de `verifierPerimetre` reprise telle quelle. Raisons dédupliquées, chemins seulement.
Dans `reserves-auto.ts` : `RAISON_NON_RELU.repriseEpuisee = 'reprise_epuisee'`, type de la raison élargi, `lireReserve` accepte la nouvelle valeur. Dans `codes-auto.ts` : `reprise_epuisee` ajouté à la fin de `CODES_ISSUE` avec commentaire (quick 261208-gbf). Dans `alertes-auto.ts` : `LIBELLES.reprise_epuisee` = le libellé exact de M-5. Mettre à jour `tests/veille/alertes-auto.test.ts` (6 issues, 31 libellés, titre du test à jour) et ajouter les cas listés aux tests de réserves et de périmètre (fixtures : fiche inventée dans le dépôt temporaire du test de périmètre, jamais une vraie fiche).
  </action>
  <verify>
    <automated>cd /Users/erwanhenry/claude-projects/reveleTonProg/.claude/worktrees/admiring-torvalds-b343d6 && for f in tests/veille/perimetre-ecriture.test.ts tests/veille/reserves-auto.test.ts tests/veille/alertes-auto.test.ts; do PATH=/opt/homebrew/bin:$PATH fnm exec --using=24 env TZ=Europe/Paris node --test --test-concurrency=1 "$f" || exit 1; done</automated>
  </verify>
  <done>Les trois fichiers passent, lancés l'un après l'autre ; `verifierPerimetre` (chemin de l'import) est inchangée (ses tests existants passent sans modification de leurs attentes).</done>
</task>

<task type="auto">
  <name>Task 3 : branchement dans le passage (reprendreBrouillons, publication partagée), tests du monde simulé, RUNBOOK, SUMMARY</name>
  <files>scripts/lib/veille/auto.ts, tests/helpers/monde-auto.ts, tests/veille/auto-passage.test.ts, docs/RUNBOOK.md, tests/repo/docs.test.ts, .planning/quick/261208-gbf-reprise-des-brouillons-par-les-agents/261208-gbf-SUMMARY.md</files>
  <read_first>
    - scripts/lib/veille/auto.ts l.255-291 (preparerPassage), l.495-532 (étape 7), l.603-657 (étapes 11 à 14), l.951-1179 (mettreMainEnLigne, executerPassageAuto)
    - tests/helpers/monde-auto.ts l.288-360 (creerMondeAuto, commitFichiers)
    - tests/veille/auto-passage.test.ts l.1-143 et l.760-873 (helpers, serveur, test « jeu sans rien à faire »)
    - docs/RUNBOOK.md l.969-1118 (section Mise à jour autonome des statuts)
    - tests/repo/docs.test.ts l.1190-1270
  </read_first>
  <action>
**auto.ts.** (1) Étape 12 : identité depuis `IDENTITE_AUTOMATE` et message `${SUJET_IMPORT_AUTO}, jeu data.gouv du ...` (texte produit identique à aujourd'hui). (2) Ajouter `'reprise_epuisee'` à `TOUJOURS_ANNONCEES`. (3) Extraire la fin de l'étape (9) (de `const gelTardif` à `return await deployer(p, prep.sha)`) dans `async function publierCommit(p, prep: { sha; comptes; fiches; rapport; empreinte: string | null; reserves }, ...)` appelée par le jeu (empreinte du jeu) et par la reprise (`p.etat.empreinteTraitee`), sans changer le comportement du jeu ; garder les textes `p.etat.phase = 'pousse_non_deploye'` puis `return await deployer(p, prep.sha)` (test de garde). (4) `async function reprendreBrouillons(p: Passage): Promise<{ code: 'rien'; rapport: string | null; reserves: ReserveAuto[] } | { code: 'pret'; sha; comptes; fiches; rapport; reserves } | { code: CodeArret; fiches; rapport }>` selon M-2, M-3, M-7, M-9, M-10 : pré-examen sans `Arret` ; si `aTenter` est vide, retour `rien` sans rapport ; sinon `worktreeSurMain`, `j.aNettoyer = true`, `situerEnLigne` (mêmes arrêts que l'étape 3), recensement de référence avec `executerControle` et `gitMs`, `p.etat.reprisesBrouillons = elaguer(...)`, octets amont (M-2), `lireConfigAgent` (échec : `Arret('config_absente')`), boucle sur `aTenter(...)` (au plus 3) : `recupererTexte` (échec : journal `source inaccessible, non compté`, suivant), question M-2, `verifierAvecDeuxAgents`, `j.coutUsd`, `resumeVerdict` dans `j.verdicts` ; refus : `noterRefus`, journal `auto : reprise <fiche> refusée (<raison>), tentative <n>/3`, et au 3e la réserve M-5 ; confirmé : ajouté à `confirmes`. Aucun confirmé : rapport écrit si un agent a été appelé, retour `rien` avec les réserves, worktree remis sur origin/main. Sinon écriture et commit M-9, `ciLocalSurCommit`, retour `pret` (`fiches` = fiches confirmées plus fiches des réserves). `catch` : nettoyage du worktree comme `preparerPassage` ; code hors `CODES_TRANSITOIRES` : `epuiser` chaque confirmé ; rapport ; retour du code. (5) `executerPassageAuto` : `sansJeu` devient asynchrone selon M-6 et M-8 : à blanc, pré-examen et ligne de journal seulement ; en publication, `reprendreBrouillons` : `rien` sans réserve, code de base ; `rien` avec réserve, `alerter({ code: 'reprise_epuisee', empreinte: empreinteVeille(), fiches, reserves, rapport, mode: 'publier' })` puis `termine(p, 'reprise_epuisee', 0, mainDeployee, rapport)` ; arrêt, `alerter` puis `termine(p, code, 3, null, rapport)` sans toucher `empreinteTraitee` ; `pret`, `publierCommit`. Les deux appels deviennent `return await sansJeu()`. (6) Bloc `--reprendre` : `p.etat.reprisesBrouillons = []`. (7) Commentaire d'en-tête du fichier : une ligne sur la reprise (quick 261208-gbf, demande d'Erwan du 2026-12-08).
**monde-auto.ts.** `commitOrigineFichiers(fichiers, message, auteur?: { nom: string; email: string })` (interface et `commitFichiers`) : si `auteur` est donné, commit avec `-c user.name=<nom> -c user.email=<email>`. Aucun autre changement du gabarit.
**auto-passage.test.ts.** Nouveau `describe('reprise des brouillons de l’automate (quick 261208-gbf)')`, personne fictive `essai-fictif` seulement. Fixture : `brouillonAutomate(m)` = commit sur l'origine, auteur `IDENTITE_AUTOMATE`, message `${SUJET_IMPORT_AUTO}, jeu data.gouv du 2026-11-20 (essai)`, qui remplace dans `src/content/candidats/essai-fictif.yaml` les trois lignes `statut_relecture: relu` / `relecteur` / `date_relecture` du statut par `    statut_relecture: brouillon` ; état préparé avec `ecrireEtatAuto(m.dossier, { ...ETAT_AUTO_VIDE, empreinteTraitee: m.empreinte })` (jeu déjà traité) ; textes avec `URL_FICTIVE` qui contient `Essai Fictif`, `Fictif` et `PHRASE` ; dépendances par `scripter(m)` (version en ligne = tête de l'origine). Cas :
  1. confirmé : code `publie`, un ci:local, un commit sur l'origine d'auteur `automate@exemple.invalid` et de sujet `SUJET_REPRISE`, fiche relue (`statut_relecture: relu`, `relecteur: l'agent d'IA Claude`), une ligne `statut:essai-fictif` ajoutée au journal, `reprisesBrouillons` vide, alerte `publie` sans nom ni citation ; deux appels d'agent.
  2. trois refus (`sortieAgent('insuffisant', '')`) sur trois passages : aucun commit, aucun ci:local, `tentatives` 1, 2, 3 ; aucune alerte aux deux premiers ; au 3e une alerte `reprise_epuisee` avec `réserve : statut non relu essai-fictif (reprise_epuisee)` ; 4e passage : aucun appel d'agent, aucune alerte ; puis `--reprendre` : compteurs vides et agents rappelés.
  3. brouillon écrit par l'identité du monde (`Monde Auto Test`) : aucun appel d'agent, code `rien_a_faire`.
  4. brouillon de l'automate puis commit humain qui change `date_consultation` du bloc : aucun appel d'agent.
  5. source inaccessible (URL absente des textes) : aucun appel d'agent, compteur absent, code `rien_a_faire`.
  6. à blanc (sans `marqueurActif`) : journal `à blanc` avec `essai-fictif`, aucun appel d'agent, aucun commit, `reprisesBrouillons` vide.
  7. ci:local `rouge` sur le commit de reprise : `ci_rouge`, rien poussé, compteur de essai-fictif à 3 (épuisé), `empreinteTraitee` inchangée.
  Dans chaque cas : `m.fauxClaude` n'a jamais reçu un prompt contenant `Chevé` (garde de la personne réelle).
**RUNBOOK.** Dans « Mise à jour autonome des statuts » : nouvelle sous-section `### Reprise des brouillons` placée juste après `### Pannes` (avant « Questions à confirmer par Erwan ») qui dit : la demande du 2026-12-08 ; le marqueur (M-1, avec la commande `git blame` qu'Erwan peut lancer et le risque accepté de l'identité) ; la cohérence avec le jeu (M-2) ; les compteurs et ce qui est compté ou non (M-3) ; l'effet de `--reprendre` (M-4) ; l'alerte unique (M-5) ; le moment du passage (M-6) ; le mode à blanc (M-8) ; comment sortir un statut de la reprise (commit humain sur le bloc, ou `npm run relecture -- marquer statut <candidat> --relecteur <nom>`). Ligne `reprise_epuisee` dans le tableau « Codes et alertes » et ligne `réserve : statut non relu <fiche> (reprise_epuisee)` dans le tableau des réserves. Un point dans « Pannes » qui renvoie à la sous-section. Aucun tiret long ni moyen : le compte `perl -CSD -ne '$n++ if /[\x{2013}\x{2014}]/; END{print $n+0}' docs/RUNBOOK.md` reste 2.
**docs.test.ts.** Ajouter `'Reprise des brouillons'` à `sousTitres` après `'Pannes'` ; nouveau test : la sous-section contient `reprise_epuisee`, `--reprendre`, `git blame`, `automate@exemple.invalid` et `3` tentatives, et `TENTATIVES_MAX === 3`, `REPRISES_MAX_PAR_PASSAGE === 3` (importés de reprise-brouillons.ts).
**SUMMARY.** Écrire `261208-gbf-SUMMARY.md` (même forme courte que 261208-c4k-SUMMARY.md) : choix M-1 à M-10, fichiers, tests lancés et leur résultat, tests laissés à la CI, rien de réel modifié.
**Commit.** Un seul commit sur la branche `auto/reprise-des-brouillons`, message en français `feat(veille): reprise des brouillons de l'automate par les deux agents` suivi d'un paragraphe court et terminé par `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pas de push, pas de PR, pas de fusion : la session principale s'en charge.
  </action>
  <verify>
    <automated>cd /Users/erwanhenry/claude-projects/reveleTonProg/.claude/worktrees/admiring-torvalds-b343d6 && PATH=/opt/homebrew/bin:$PATH fnm exec --using=24 env TZ=Europe/Paris node --test --test-concurrency=1 --test-name-pattern="reprise des brouillons" tests/veille/auto-passage.test.ts && PATH=/opt/homebrew/bin:$PATH fnm exec --using=24 env TZ=Europe/Paris node --test --test-concurrency=1 --test-name-pattern="jeu sans rien à faire|marqueur présent, hors gel" tests/veille/auto-passage.test.ts && PATH=/opt/homebrew/bin:$PATH fnm exec --using=24 env TZ=Europe/Paris node --test --test-concurrency=1 tests/repo/docs.test.ts && test "$(perl -CSD -ne '$n++ if /[\x{2013}\x{2014}]/; END{print $n+0}' docs/RUNBOOK.md)" = 2 && git status --porcelain -- src/content relecture data archives | wc -l | grep -qx ' *0'</automated>
  </verify>
  <done>Les tests ciblés passent (nouveau describe, deux régressions de publication, docs) ; aucune donnée réelle modifiée (src/content, relecture, data, archives propres) ; RUNBOOK sans nouveau tiret ; un seul commit avec la ligne Co-Authored-By demandée ; SUMMARY écrit ; le reste des suites (auto.test.ts, auto-passage complet, npm test, e2e) est laissé à la CI GitHub et dit dans le SUMMARY.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| historique git vers automate | le marqueur M-1 lit l'auteur et le sujet des commits : un commit sur main décide de ce qui est repris |
| page source vers agents | texte de page non fiable entre dans le prompt (inchangé : bornes neutralisées, citation retrouvée par le code) |
| agents vers dépôt | verdict d'agent transformé en écriture `relu` |
| etat-auto.json vers automate | compteurs relus d'un fichier local |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-gbf-01 | Tampering | recenserBrouillonsAuto | mitigate | identité ET sujet d'import exigés, bloc entier venu de B ou de ses ancêtres, `--root`, toute ligne `boundary` ou erreur de blame écarte (fail-closed) |
| T-gbf-02 | Spoofing | identité `automate@exemple.invalid` | accept | seul l'automate s'en sert (constante IDENTITE_AUTOMATE partagée) ; un commit humain qui la prendrait est déjà du code de confiance sur main (frontière IN-04 du RUNBOOK) ; dit au RUNBOOK |
| T-gbf-03 | Elevation | verifierPerimetreReprise | mitigate | seuls brouillon vers relu, relecteur, date_relecture du statut retenu de la fiche ciblée et une ligne de journal `statut:<fiche>` ; comparaison structurelle HEAD contre index plus contrôle ligne à ligne |
| T-gbf-04 | Tampering | verdict des agents | mitigate | même `verifierAvecDeuxAgents` (nom de famille dans la page, citations mot pour mot, date de page, deux agents indépendants), aucun texte d'agent écrit dans le dépôt |
| T-gbf-05 | Denial of service | coût des agents | mitigate | 3 tentatives au plus par statut, 3 statuts au plus par passage, budget par appel inchangé ; source inaccessible sans appel |
| T-gbf-06 | Information disclosure | alertes, journal, état | mitigate | identifiants de fiche et valeurs fermées seulement ; noms et citations au seul rapport local 0600 |
| T-gbf-07 | Tampering | etat-auto.json | mitigate | lecture stricte `lireReprises` ; un fichier abîmé ne peut que retarder ou rejouer au plus 3 tentatives, jamais écrire sans les agents |
| T-gbf-SC | Tampering | dépendances npm | accept | aucune dépendance ajoutée (node:util, git déjà présents) |
</threat_model>

<verification>
- Tests ciblés des trois tâches verts, lancés un par un selon `<charge_machine>`.
- `git diff --stat origin/main` ne montre que les fichiers de `files_modified` (plus le PLAN déjà présent).
- `grep -n "SUJET_IMPORT_AUTO\|IDENTITE_AUTOMATE" scripts/lib/veille/auto.ts` : commit d'import et commit de reprise construits depuis les constantes.
- `grep -n "reprisesBrouillons = \[\]" scripts/lib/veille/auto.ts` : remise à zéro par `--reprendre`.
- Aucun `src/content/**`, `relecture/journal.jsonl`, `data/**`, `archives/**` modifié dans le commit.
</verification>

<success_criteria>
- En mode publication, un brouillon d'import de l'automate (bloc venu de son commit d'import) est soumis aux deux agents au plus une fois par passage et trois fois au total, puis écrit relu et publié par la chaîne normale s'ils confirment.
- Un brouillon humain n'est jamais lu par les agents ni modifié.
- Au troisième refus, une alerte unique `reprise_epuisee` avec réserve fermée ; plus rien ensuite avant `--reprendre`.
- Aucune garde affaiblie : `verifierPerimetre` de l'import inchangée, nouvelle garde plus étroite, gel, ci_rouge et ci_inachevee traités comme pour le jeu.
- RUNBOOK documenté et testé, SUMMARY écrit, un commit.
</success_criteria>

<output>
Créer `.planning/quick/261208-gbf-reprise-des-brouillons-par-les-agents/261208-gbf-SUMMARY.md` à la fin.
</output>
