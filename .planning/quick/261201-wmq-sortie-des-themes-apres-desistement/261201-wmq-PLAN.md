---
phase: quick-261201-wmq-sortie-des-themes-apres-desistement
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - src/lib/corpus/vue.ts
  - tests/corpus/sortie-des-themes.test.ts
  - tests/rules/equite.test.ts
  - scripts/lib/relecture/commandes/publier.ts
  - scripts/lib/pilote.ts
  - tests/relecture/publier.test.ts
  - tests/couverture/pilote.test.ts
  - docs/RUNBOOK.md
  - docs/ARCHITECTURE.md
  - tests/repo/docs.test.ts
  - scripts/lib/veille/reserves-auto.ts
  - scripts/lib/veille/ecriture-auto.ts
  - scripts/lib/veille/auto.ts
  - tests/helpers/monde-auto.ts
  - tests/veille/reserves-auto.test.ts
  - tests/veille/alertes-auto.test.ts
  - tests/veille/auto.test.ts
autonomous: true
requirements: [PUB-02, AUTO-01, AUTO-02]

must_haves:
  truths:
    - "Une personne dont le statut retenu du mode (relu ou publié en production, le plus récent en preview, statutRetenu) est hors de PERIMETRE_EQUITE n'a plus aucune mesure affichée : ni dans les cellules des pages thème, ni sur sa page candidat, en preview comme en production"
    - "Sa fiche et sa page restent : statut « Ne se présente pas », listée sous « Ne se présentent pas » des pages thème, phrase existante « Aucune mesure n'est présentée pour cette personnalité : les thèmes couvrent les candidatures déclarées et les candidatures à une primaire. »"
    - "Le compte « Voir les N candidats » de l'accueil baisse de 1 (corpus.perimetre.size), sans changement de src/pages/index.astro"
    - "`relecture publier --theme <id>` publie les autres candidats d'un thème où une personne sortie a des mesures : ses mesures sont ignorées (une ligne de sortie les compte), jamais refusées, jamais écrites"
    - "Ni l'équité (validateur) ni le contrôle du pilote n'exigent ni ne signalent une case ou une mesure d'une personne sortie (PILOTE_HORS_PERIMETRE supprimé, cohérence des cases sautée hors périmètre du mode)"
    - "Un désistement relu par l'automate d'une personne qui avait N mesures publiées va jusqu'à `pret` sans arrêt ni décision, avec la ligne d'alerte `réserve : mesures retirées des thèmes <fiche> : <N>`"
    - "Aucun fichier de mesure, de source, d'archive ni de case de couverture n'est modifié par la sortie ; `retirer` et la section RUNBOOK « Retrait d'urgence d'une mesure (moins d'une heure) » sont inchangés"
  artifacts:
    - path: "src/lib/corpus/vue.ts"
      provides: "filtre des mesures sur le périmètre du mode, dans les deux modes"
      contains: "perimetre.has(m.candidat)"
    - path: "scripts/lib/relecture/commandes/publier.ts"
      provides: "mesures hors périmètre ignorées et comptées"
      contains: "mesures ignorées"
    - path: "scripts/lib/veille/reserves-auto.ts"
      provides: "réserve fermée mesures_retirees"
      contains: "mesures_retirees"
    - path: "tests/corpus/sortie-des-themes.test.ts"
      provides: "vue des deux modes pour une personne fictive sortie"
    - path: "docs/RUNBOOK.md"
      provides: "section « Sortie des thèmes après un désistement »"
      contains: "Sortie des thèmes après un désistement"
    - path: "docs/ARCHITECTURE.md"
      provides: "ADR-066"
      contains: "### ADR-066 : "
  key_links:
    - from: "src/lib/corpus/vue.ts"
      to: "dansPerimetre (src/lib/content-core/rules/equite.ts)"
      via: "VueCandidat.perimetre, déjà calculé par dansPerimetre(c.statuts, mode)"
      pattern: "perimetre\\.has\\(m\\.candidat\\)"
    - from: "scripts/lib/veille/auto.ts"
      to: "scripts/lib/veille/ecriture-auto.ts"
      via: "perimetreProduction(wt) avant l'import et après la relecture, mesuresPubliees(wt, id)"
      pattern: "mesures_retirees"
    - from: "scripts/lib/veille/alertes-auto.ts"
      to: "ligneReserve / lireReserves"
      via: "lignes `réserve : ` déjà produites pour toute réserve relue strictement"
      pattern: "ligneReserve"
---

<objective>
Sortie automatique des thèmes d'une personne qui se désiste (décision d'Erwan du 2026-12-01, « Automate it, then publish », prolongement de sa règle du même jour : « Les décisions de désistement ou d'entrée en campagne devraient provoquer une mise à jour automatique de la base de données du site. »).

Constat : une personne qui passe à `renonce` (statut relu, hors périmètre) alors qu'elle a des mesures publiées bloque `relecture publier` (« candidat hors du périmètre d'équité ... »), déclenche PILOTE_HORS_PERIMETRE, et sa page candidat continue d'afficher ses mesures alors qu'elle n'est plus dans les cellules des thèmes.

Purpose : une seule règle, identique dans les deux modes : hors du périmètre d'équité du mode (statut retenu, ADR-041) = hors des thèmes. Les mesures sont ignorées partout (affichage, équité, publier, pilote), jamais modifiées.
Output : vue.ts filtrée, publier et pilote alignés, réserve fermée de l'automate, RUNBOOK et ADR-066, tests sur personnes fictives.
</objective>

<voie_choisie>
**Cases de couverture : GARDÉES ET IGNORÉES, jamais supprimées.** Raisons :
1. C'est déjà le comportement de l'automate (test « sortie d'une personne connue ... : couverture retirée, cases gardées », tests/veille/auto.test.ts) : seule la ligne de `data/couverture-themes.yaml` part ; aucun nouveau chemin d'écriture, la garde de périmètre d'écriture de l'automate reste inchangée.
2. Réversible sans geste : si la personne revient en campagne, sa case `mesures` et ses mesures `publie` redeviennent cohérentes d'elles-mêmes. Une case supprimée imposerait de la réécrire ; or `ecrireCasesManquantes` écrirait `programme_non_publie`, incohérent avec ses mesures publiées (EQUITE_COUVERTURE_INCOHERENTE, arrêt `controle_rouge`).
3. Rien ne lit ces cases pour l'affichage : les cellules ne sont construites que pour le périmètre du mode (vue.ts), et `check-dist` ne compare que les cases des personnes visibles. L'équité les trouve déjà cohérentes (case `mesures` + mesures publiées), donc REGLE-08 ne change pas (test seulement).
4. Historique : comme les fichiers de mesures, la case reste dans le dépôt, sans modification.

**Mesures : ignorées, pas déplacées.** Filtre unique dans le view-model (`perimetre.has(m.candidat)`, dans les deux modes) ; publier les saute et les compte ; pilote ne les signale plus. Aucun fichier sous `src/content/mesures/`, `src/content/sources/`, `archives/**` n'est touché.

**Statut retenu par mode (point 2 de la demande)** : la règle passe toujours par `dansPerimetre(statuts, mode)`. Production : statut relu le plus récent ; preview : le plus récent. Conséquence voulue et testée : un `renonce` encore en brouillon (doute des agents) sort la personne en preview seulement ; la production la garde avec ses mesures jusqu'à la relecture du statut. `publier` travaille sur le périmètre preview (inchangé) puis valide en production (inchangé).

**Impacts sur src/** : seul `src/lib/corpus/vue.ts` change. Aucun `.astro` modifié. **Aucun texte public nouveau** : la page d'une personne sortie affiche la phrase déjà publiée (SANS_MESURE, cas de Christine Lagarde). Changement de comportement public à signaler : la page candidat d'une personne hors périmètre n'affiche plus de mesures (avant : elle les affichait, branche « hors périmètre » de `pageCandidat` depuis 04-06). Sur le corpus réel du 2026-12-01, aucune personne hors périmètre n'a de mesure (vérifié en preview et en production) : le dist de production actuel ne change pas.

**PILOTE_HORS_PERIMETRE supprimé (choix laissé au planificateur)** : son seul objet était de signaler une case ou une mesure hors périmètre ; avec la règle, ces fichiers sont inertes (jamais publiés, jamais affichés). Les contrôles de contenu du pilote sur les fichiers de mesures (plafond, hôte interdit, glossaire, sigles) restent, puisque les fichiers restent dans le dépôt.
</voie_choisie>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@./CLAUDE.md
@.planning/STATE.md
@.planning/quick/261201-f0h-motif-automatique-desistements/261201-f0h-SUMMARY.md

Contraintes de la session (non négociables) :
- Node 24 : toutes les commandes passent par `fnm exec --using=24 ...`. Tests en `node:test`. Aucune dépendance npm.
- Personnes FICTIVES seulement dans les tests (`marie-fictive`, `luc-retire`, `elise-erard`, `jean-imaginaire` du corpus M1 ; `essai-fictif` du monde de l'automate). Jamais un identifiant réel (garde tests/repo/import-personnes-fictives.test.ts).
- Pas de `parse` importé de 'yaml' dans le code livré (scripts/, src/) : lire par `lireYamlPlafonne`. Pas de tiret long ni demi-cadratin. Mots interdits (« extrême », « populiste », « irresponsable », « courageux », « enfin » et dérivés) proscrits dans les docs.
- Ne jamais modifier `scripts/lib/relecture/commandes/retirer.ts`, `archives/**`, le contenu d'un fichier de mesure ou `texte_source`. Ni fusion, ni déploiement, ni accès serveur, ni écriture dans `~/.config/rtp/` (donc pas de `npm run ci:local`, qui écrit un reçu). Ne pas toucher le worktree `/Users/erwanhenry/claude-projects/reveleTonProg-villepin`.
- Branche `auto/sortie-des-themes` (base main 0c1d320). Commits terminés par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

<interfaces>
Extraits du code (à utiliser tels quels, sans exploration supplémentaire) :

src/lib/content-core/rules/equite.ts :
- `statutRetenu(statuts: unknown, mode: Mode): Record<string, unknown> | undefined` (production : relu|publie seulement)
- `dansPerimetre(statuts: unknown, mode: Mode): boolean` (code du statut retenu dans PERIMETRE_EQUITE = ['declare','primaire'])
- regleEquite : périmètre = dansPerimetre(c.data.statuts, ctx.mode) ; EQUITE_CANDIDAT_MANQUANT seulement pour le périmètre ; EQUITE_COUVERTURE_INCOHERENTE pour toute case (case `mesures` + mesure publiée = cohérent).

src/lib/corpus/vue.ts, construireCorpus(brut, mode, themesOuverts?) :
- l. 314 `const perimetre = new Set(candidats.filter((c) => c.perimetre).map((c) => c.id));` (déclaré AVANT `mesures`)
- l. 321-323 `const mesures = brut.mesures.filter((m) => idsThemesVisibles.has(m.theme) && (!production || (m.statut_relecture === 'publie' && parId.has(m.candidat))))` avec le commentaire « Défense en profondeur ... »
- l. 380-410 `pageCandidat(id)` : si `candidat.perimetre`, sections = cellules ; sinon branche qui construit des sections à partir des mesures de la personne (branche qui deviendra vide).
- `renonces = candidats.filter((c) => !c.perimetre && c.statutAffiche?.code === 'renonce')` ; `Corpus.perimetre` (Set) lu par src/pages/index.astro (`nCandidats = corpus.perimetre.size`, « Voir les N candidats »).

scripts/lib/relecture/commandes/publier.ts, publier(theme, options, deps) :
- l. 55-60 : `const perimetre = new Set(etat.candidats.map((c) => c.id));` puis boucle sur les mesures du thème qui pousse dans `raisons` « mesure X : candidat hors du périmètre d’équité (à retirer du thème ou à traiter à la main) ».
- `aPublier` n'est rempli qu'à partir de `etat.candidats` (périmètre preview) : une mesure hors périmètre n'est jamais publiée.
- sorties : `ctx.sortie(...)`, refus : `ctx.erreur(...)`.

scripts/lib/pilote.ts, verifierPilote(entries, couverture) :
- `perimetre` (MODE_PILOTE = 'preview') et `perimetreProduction` ; `themePublie(theme)`.
- l. 178-180 avert PILOTE_HORS_PERIMETRE sur une case ; l. 216-219 avert PILOTE_HORS_PERIMETRE sur une mesure.
- l. 188 `const attendus = themePublie(theme) ? perimetreProduction : perimetre;` ; l. 193-210 boucle des cases : PILOTE_INCOHERENCE, PILOTE_ECART_MESURE.
- `PERIMETRE_EQUITE` n'est importé que pour ces deux messages.

scripts/lib/veille/reserves-auto.ts :
- `type ReserveAuto = {genre:'motif';fiche;motif;origine} | {genre:'statut_non_relu';fiche;raison} | {genre:'identite_repli';fiche}`
- `ligneReserve(r)` (switch exhaustif) ; `lireReserve(v)` privé, `clesExactes`, `ID_CANDIDAT` ; `lireReserves(v)` (50 au plus).

scripts/lib/veille/ecriture-auto.ts :
- `lireFiches(racine): Fiche[]` (privé ; lit src/content/candidats/*.yaml par lireYamlPlafonne) ; `perimetre(racine)` (MODE_PILOTE).

scripts/lib/veille/auto.ts (préparation, fonction qui contient les étapes 5 à 14) :
- `reserver(r)` défini à l'étape (7) (pousse dans `j.reserves` si `ID_CANDIDAT.test(r.fiche)`).
- étape (8) l. ~372 `if (motifs.length > 0) ecrireMotifs(wt, motifs);` : première écriture.
- étape (11) l. ~424-431 `relireParAgent(...)` puis `if (!relecture.ok) throw ...` puis `note(... relu(s) par l'agent)` puis `if (j.reserves.length > 0) note(...)`.

tests/helpers/monde-auto.ts : `creerMondeAuto(o)`, `MondeAuto.commitOrigine(fichier, contenu, message)` (un seul fichier : écrit, commit, push, puis `reset --hard` au commit d'avant, donc deux appels successifs ne s'enchaînent pas), `FICTIF`, `FICHE_FICTIVE` ; la personne fictive a une case `programme_non_publie` sur chaque thème pilote (écrite par ecrireCasesManquantes, `verifie_par: l'agent d'IA Claude`).

tests/veille/auto.test.ts : `monde(o)`, `desistement` (essai-fictif passe à renonce au 2026-11-18, URL_D), `CONFIRME`, `motif('ralliement')`, `preparerPassage(m.deps, { mode: 'a_blanc' })`, `dernierStatut(m, id)`, test l. 312 « désistement, accord des deux agents sur ralliement ».

Fixtures fictives réutilisables : tests/fixtures/corpus-m1/src/content/mesures/elise-erard/guichet-unique.yaml, tests/fixtures/corpus-m1/src/content/sources/programme-commun-fictif.yaml, tests/fixtures/corpus-m1/archives/programme-commun-fictif/c3107ed7287b.txt ; tests/relecture/etat-publie.ts (`themePret`, `themePublie`, `contexteTest`, `MESURE_MARIE_1`, `MESURE_MARIE_2`, `MESURE_ELISE`, `FICHIER_COUVERTURE`, `DATE`).
</interfaces>
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1 : view-model, une personne hors périmètre du mode n'a plus aucune mesure affichée (deux modes)</name>
  <read_first>
    - src/lib/corpus/vue.ts (lignes 280-420 : construireCorpus, mesures, renonces, cellules, pageCandidat)
    - src/pages/candidats/[id].astro (branche `sections.length === 0` et phrase hors périmètre, à NE PAS modifier)
    - src/pages/index.astro (l. 26-34, `nCandidats = corpus.perimetre.size`, à NE PAS modifier)
    - tests/corpus/vue.test.ts (l. 1-60 : construction de `brut` depuis materialiserCorpusM1 ; l. 195-230 et 420-430 : renoncements relus et brouillons)
    - tests/corpus/vue-candidat.test.ts (l. 70-115)
    - tests/rules/equite.test.ts (l. 1-60 : helper `equite(remplacer, mode)`)
  </read_first>
  <files>src/lib/corpus/vue.ts, tests/corpus/sortie-des-themes.test.ts, tests/rules/equite.test.ts</files>
  <behavior>
    - Nouveau fichier tests/corpus/sortie-des-themes.test.ts, même préparation que vue.test.ts (materialiserCorpusM1, loadAll preview, `brut`, `copie()` par structuredClone, `after(nettoyerCorpusM1)`). Personne fictive : `marie-fictive` (périmètre, mesures publiées sur logement dans M1).
    - Test A (renoncement relu, production ET preview, même assertions dans une boucle sur les deux modes) : ajouter à `marie-fictive.statuts` une copie du statut renonce relu de `luc-retire` (code renonce, motif, source, `statut_relecture: relu`, relecteur, date_relecture) avec une date postérieure à tous ses statuts. Attendus : `c.perimetre.has('marie-fictive') === false` ; `c.perimetre.size` = taille sans la modification moins 1 ; aucune entrée de `c.mesures` avec `mesure.candidat === 'marie-fictive'` ; dans `c.theme('logement').cellules`, aucune cellule de marie ; `c.theme('logement').renonces` contient marie ; `c.candidat('marie-fictive')` existe ; `c.pageCandidat('marie-fictive').sections` vaut `[]` et `.statut?.code === 'renonce'`.
    - Test B (statut retenu par mode) : même ajout mais `statut_relecture: brouillon` (sans relecteur ni date_relecture). Preview : marie hors périmètre, aucune mesure d'elle, sections `[]`. Production : marie dans le périmètre, ses mesures publiées présentes dans sa cellule logement. Ce test prouve que la règle suit `dansPerimetre(statuts, mode)` dans chaque mode, sans branche propre à un mode.
    - Test C (non-régression) : sans modification, `pageCandidat('marie-fictive').sections` est non vide en production (ses mesures restent sur sa page tant qu'elle est candidate).
    - tests/rules/equite.test.ts, nouveau cas « sortie des thèmes : candidat avec mesures publiées qui renonce » : remplacer dans le fichier de marie (`src/content/candidats/marie-fictive.yaml` du corpus M1, retrouver le bloc exact à remplacer en lisant le fichier materialisé) son dernier `code: declare` par `code: renonce` + `motif: retrait`, sa case et ses mesures inchangées ; attendu `equite([...], 'production')` et `equite([...], 'preview')` égaux à `[]` (ni EQUITE_CANDIDAT_MANQUANT ni EQUITE_COUVERTURE_INCOHERENTE). Si le remplacement direct casse le schéma (motif exigé, statut relu exigé), ajouter plutôt un statut complet copié de luc-retire. Aucune modification de src/lib/content-core/rules/equite.ts.
  </behavior>
  <action>
    Écrire d'abord les tests (RED attendu sur Test A : aujourd'hui `pageCandidat` construit des sections pour une personne hors périmètre, et `c.mesures` contient ses mesures).

    Puis, dans src/lib/corpus/vue.ts, construireCorpus : changer le filtre de `mesures` (l. 321-323) pour exiger `perimetre.has(m.candidat)` dans les deux modes, en gardant `idsThemesVisibles.has(m.theme)` et, en production seulement, `m.statut_relecture === 'publie'` (le test `parId.has` devient redondant puisque `perimetre` est inclus dans `parId` ; le retirer). Remplacer le commentaire « Défense en profondeur ... » par une phrase qui dit la règle : sortie des thèmes, une personne hors du périmètre d'équité du mode (statut retenu, ADR-041, dansPerimetre) n'a aucune mesure affichée, ni dans les cellules ni sur sa page, en preview comme en production ; décision d'Erwan du 2026-12-01, quick 261201-wmq, ADR-066. Dans `pageCandidat`, supprimer la branche hors périmètre devenue morte (celle qui fabrique une cellule `etat: 'mesures'` à partir de `siennes`) : pour une personne hors périmètre, `sections` reste vide ; garder intacts `statut`, `miseAJour` (dates du statut), `badgeStatut`. Ne modifier ni src/pages/candidats/[id].astro ni src/pages/index.astro ni aucun composant : la phrase affichée est celle qui existe déjà (aucun texte public nouveau). Ne pas toucher equite.ts.

    Ne pas utiliser de tiret long ni demi-cadratin dans les commentaires. Pas de personne réelle dans les tests.
  </action>
  <verify>
    <automated>fnm exec --using=24 node --test tests/corpus/sortie-des-themes.test.ts tests/corpus/vue.test.ts tests/corpus/vue-candidat.test.ts tests/rules/equite.test.ts && fnm exec --using=24 npm run check</automated>
  </verify>
  <done>Les trois tests de sortie-des-themes.test.ts et le nouveau cas d'équité passent ; vue.test.ts et vue-candidat.test.ts restent verts sans modification ; `astro check` sans erreur ; `git diff 0c1d320 --stat -- src` ne montre que src/lib/corpus/vue.ts.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2 : publier ignore les mesures d'une personne sortie, le pilote ne les signale plus, RUNBOOK et ADR-066</name>
  <read_first>
    - scripts/lib/relecture/commandes/publier.ts (en entier, 207 lignes)
    - scripts/lib/pilote.ts (l. 75-220)
    - tests/relecture/publier.test.ts (l. 1-140, en particulier le test l. 110 « refuse une mesure d’un candidat hors du périmètre d’équité »)
    - tests/relecture/etat-publie.ts (themePret, themePublie, contexteTest)
    - tests/couverture/pilote.test.ts (helpers `copie`, `trouve`, `avec`, `couverture` ; tests l. 386-402)
    - docs/RUNBOOK.md (l. 423-445 « Publier un thème » ; l. 955-968 « Lire le rapport » de la veille ; l. 1015-1086 « Mise à jour autonome des statuts », table « Réserves (sans arrêt) » ; section « Retrait d'urgence d'une mesure (moins d'une heure) » l. 1157, à NE PAS modifier)
    - docs/ARCHITECTURE.md (l. 441-450 : ADR-065 et son amendement, puis « ## Dépendances externes critiques »)
    - tests/repo/docs.test.ts (l. 820-870 : listes de sections, ATTENDUS des ADR, `sectionRunbook`, `sectionAdr`, `motsInterdits`)
  </read_first>
  <files>scripts/lib/relecture/commandes/publier.ts, scripts/lib/pilote.ts, tests/relecture/publier.test.ts, tests/couverture/pilote.test.ts, docs/RUNBOOK.md, docs/ARCHITECTURE.md, tests/repo/docs.test.ts</files>
  <behavior>
    - publier.test.ts : le test « refuse une mesure d’un candidat hors du périmètre d’équité » devient « ignore une mesure d’une personne hors du périmètre d’équité (sortie des thèmes) » : même préparation (mesure relue copiée au nom de luc-retire) ; attendu code 0, sortie contenant « mesures ignorées » et `luc-retire/une-mesure`, le fichier de luc-retire octet pour octet identique (toujours `statut_relecture: relu`), les trois mesures du périmètre passées à `publie`.
    - publier.test.ts, nouveau test « une personne fictive avec mesures publiées renonce : publier un autre candidat du même thème passe » : `themePublie(c)` (Marie a 2 mesures publiées) ; ajouter à la fiche de marie un statut `renonce` (motif `retrait`, date postérieure, copie du bloc de statut de luc-retire) en brouillon puis le relire par `c.lancer('marquer', 'statut', 'marie-fictive', '--hors-perimetre', '--date', DATE, '--relecteur', 'Erwan Henry')` ; créer une seconde mesure d'Élise (copie de MESURE_ELISE, id et nom de fichier `elise-erard/guichet-unique-bis`, titre distinct, `statut_relecture: brouillon`) puis `c.lancer('marquer', 'mesure', 'elise-erard/guichet-unique-bis', ...)` ; lancer publier : code 0, la mesure bis passe à `publie`, MESURE_MARIE_1, MESURE_MARIE_2, la fiche de couverture et la fiche de marie (hors ajout du statut) inchangées octet pour octet entre avant et après publier, validation de production sans erreur, sortie « mesures ignorées » qui compte 2.
    - pilote.test.ts : les deux tests PILOTE_HORS_PERIMETRE deviennent : (1) jean-imaginaire passé à `pressenti` : aucun problème dont le message cite jean-imaginaire parmi les codes PILOTE_HORS_PERIMETRE, PILOTE_CASE_MANQUANTE, PILOTE_INCOHERENCE, PILOTE_ECART_MESURE ; (2) marie-fictive dont le dernier statut passe à `renonce` : aucun problème de ces codes ne cite marie-fictive, y compris avec `couverture({ niveaux: { 'marie-fictive': 'aucun' } })` (l'écart de niveau d'une personne sortie n'est plus signalé). Ajouter un test : `verifierPilote` ne produit plus jamais le code PILOTE_HORS_PERIMETRE.
    - docs.test.ts : la section RUNBOOK « Sortie des thèmes après un désistement » existe, cite « Retrait d'urgence d'une mesure (moins d'une heure) » comme procédure distincte, contient « mesures ignorées » et « réserve : mesures retirées des thèmes », sans tiret long ni demi-cadratin ni mot interdit ; ADR-066 entre ADR-065 et « ## Dépendances externes critiques », avec Contexte, Décision, Conséquence, sans tiret long (ajouter « 066 » à ATTENDUS avec titre et mots clés `cases gardées`, `dansPerimetre`, `mesures_retirees`, si ce tableau est le mécanisme en place).
  </behavior>
  <action>
    publier.ts : remplacer le refus des l. 55-60 par une collecte : les mesures du thème dont le candidat n'est pas dans `etat.candidats` (périmètre preview, inchangé) sont ignorées, jamais ajoutées à `raisons` ni à `aPublier`, jamais écrites. Si elles existent, émettre une ligne par `ctx.sortie` avant le résultat (en essai à blanc comme en vrai, et aussi dans le cas « déjà publié ») : « mesures ignorées (personne hors du périmètre d’équité, sortie des thèmes) : N (id1, id2) », ids triés. Mettre à jour le commentaire d'en-tête du fichier (une phrase : une mesure d'une personne hors du périmètre d'équité est ignorée, décision du 2026-12-01, ADR-066). Ne rien changer d'autre (option --case-mesures, signaler, validation de production d'après écriture, journal). Ne pas modifier retirer.ts.

    pilote.ts : supprimer les deux `avert('PILOTE_HORS_PERIMETRE', ...)` (case l. 178-180, mesure l. 216-219) et l'import devenu inutile de PERIMETRE_EQUITE. Dans la boucle des cases d'un thème livré (l. 193), sauter les contrôles PILOTE_INCOHERENCE et PILOTE_ECART_MESURE pour une personne absente de `attendus` (même ensemble que PILOTE_CASE_MANQUANTE : `perimetreProduction` pour un thème publié, `perimetre` sinon, donc le statut retenu du mode qui fait foi pour l'affichage). Garder PILOTE_CASE_DOUBLE, PILOTE_SOURCE_CONSULTEE et tous les contrôles de contenu des mesures (plafond, hôte, parti, terme, sigle). Mettre à jour le commentaire de tête de section (« Cases de couverture ») par une phrase sur la sortie des thèmes.

    RUNBOOK (texte interne, pas public) :
    1. Nouvelle section `### Sortie des thèmes après un désistement` placée juste après le paragraphe « Personnes sans statut relu (décision D-06, « 2a ») » de « Publier un thème ». Contenu : règle d'Erwan du 2026-12-01 (« Automate it, then publish ») ; une personne dont le statut retenu (relu en production, le plus récent en prévisualisation) est hors du périmètre d'équité sort des thèmes, dans les deux modes ; ses mesures ne s'affichent plus (cellules et page candidat), ne comptent plus dans l'équité, `publier` les ignore et les compte (« mesures ignorées ... ») ; ses cases restent dans les fichiers de couverture, ni exigées ni signalées, et pourquoi elles ne sont pas supprimées (retour en campagne réversible sans geste) ; fichiers de mesures, sources et archives jamais modifiés ; sa fiche et sa page restent (« Ne se présente pas », phrase de page existante) ; le compte « Voir les N candidats » baisse seul ; un renoncement encore en brouillon ne sort la personne qu'en prévisualisation ; l'automate dit la sortie par `réserve : mesures retirées des thèmes <fiche> : <N>`. Dernière phrase : retirer une mesure précise du site reste la procédure distincte « Retrait d'urgence d'une mesure (moins d'une heure) », inchangée.
    2. Dans « Publier un thème », point 3 : retirer « mesure d'un candidat hors du périmètre d'équité » de la liste des refus et ajouter une phrase : les mesures d'une personne hors du périmètre sont ignorées, comptées sur une ligne, voir « Sortie des thèmes après un désistement ».
    3. Dans « Lire le rapport » de la veille (puce « Effet sur les thèmes publiés ») : préciser que ses mesures quittent les cellules et sa page, sans geste.
    4. Table « Réserves (sans arrêt) » : ajouter la ligne `réserve : mesures retirées des thèmes <fiche> : <N>` | la personne sort du périmètre d'équité en production (statut hors périmètre relu par l'automate) : ses N mesures publiées ne s'affichent plus, fichiers inchangés | aucune ; un retour en campagne les fait réapparaître ; un statut erroné se corrige sur la fiche par un commit relu.
    Ne pas modifier la section « Retrait d'urgence d'une mesure (moins d'une heure) » ni « Gel des scrutins et retrait d'urgence ».

    ARCHITECTURE.md : ajouter `### ADR-066 : sortie des thèmes après un désistement, mesures ignorées, cases gardées` après l'ADR-065 (et son amendement) et avant « ## Dépendances externes critiques », trois puces **Contexte** (cas d'un désistement avec mesures publiées qui bloquait publier ; décision d'Erwan du 2026-12-01 citée), **Décision** (une seule définition, dansPerimetre du mode ; filtre du view-model dans les deux modes ; publier ignore ; PILOTE_HORS_PERIMETRE supprimé ; cases gardées et pourquoi ; réserve fermée `mesures_retirees` de l'automate), **Conséquence** (la page d'une personne hors périmètre n'affiche plus de mesure, phrase existante ; réversible ; retrait d'urgence inchangé ; divergence voulue preview/production tant qu'un renoncement n'est pas relu, ADR-041).

    Aucun tiret long ni demi-cadratin, aucun mot interdit (attention à « enfin », « courage », « extrêm »).
  </action>
  <verify>
    <automated>fnm exec --using=24 node --test tests/relecture/publier.test.ts tests/relecture/retirer.test.ts tests/couverture/pilote.test.ts tests/corpus/pilote.test.ts tests/corpus/glossaire.test.ts tests/repo/docs.test.ts && git diff --quiet 0c1d320 -- scripts/lib/relecture/commandes/retirer.ts && diff <(git show 0c1d320:docs/RUNBOOK.md | awk '/^### Retrait d.urgence d.une mesure/{f=1;print;next} /^##/{f=0} f') <(awk '/^### Retrait d.urgence d.une mesure/{f=1;print;next} /^##/{f=0} f' docs/RUNBOOK.md) && test "$(grep -v '^\s*//' scripts/lib/pilote.ts | grep -c PILOTE_HORS_PERIMETRE)" = "0"</automated>
  </verify>
  <done>publier passe sur un thème où une personne fictive sortie a des mesures publiées ou relues, sans écrire ses fichiers, et le dit sur une ligne ; le pilote ne produit plus PILOTE_HORS_PERIMETRE ni d'incohérence ou d'écart pour une personne hors du périmètre du mode ; RUNBOOK (nouvelle section, quatre retouches) et ADR-066 en place, docs.test.ts vert ; retirer.ts et la section « Retrait d'urgence d'une mesure (moins d'une heure) » identiques à 0c1d320.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 3 : automate, réserve fermée « mesures retirées des thèmes » sur un désistement relu, sans arrêt</name>
  <read_first>
    - scripts/lib/veille/reserves-auto.ts (en entier)
    - scripts/lib/veille/alertes-auto.ts (l. 44-81 : Alerte, texteAlerteAuto)
    - scripts/lib/veille/ecriture-auto.ts (l. 1-30 et 91-123 : lireFiches, perimetre, ecartsCouverture)
    - scripts/lib/veille/auto.ts (l. 280-462 : étapes 5 à 14 de la préparation)
    - tests/veille/reserves-auto.test.ts, tests/veille/alertes-auto.test.ts (forme des tests existants de ligneReserve, lireReserves, texteAlerteAuto)
    - tests/veille/auto.test.ts (l. 1-90 helpers ; l. 311-380 désistements ; l. 463-477 « sortie d’une personne connue ... cases gardées »)
    - tests/helpers/monde-auto.ts (l. 63-160 et 330-365 : interface MondeAuto, ajouterPersonneFictive, commitOrigine)
    - tests/fixtures/corpus-m1/src/content/mesures/elise-erard/guichet-unique.yaml, tests/fixtures/corpus-m1/src/content/sources/programme-commun-fictif.yaml, src/content/themes/sante.yaml (ids de `sous_themes`)
  </read_first>
  <files>scripts/lib/veille/reserves-auto.ts, scripts/lib/veille/ecriture-auto.ts, scripts/lib/veille/auto.ts, tests/helpers/monde-auto.ts, tests/veille/reserves-auto.test.ts, tests/veille/alertes-auto.test.ts, tests/veille/auto.test.ts</files>
  <behavior>
    - reserves-auto.test.ts : `ligneReserve({ genre: 'mesures_retirees', fiche: 'essai-fictif', nombre: 2 })` vaut exactement `mesures retirées des thèmes essai-fictif : 2` ; `lireReserves` garde `{ genre: 'mesures_retirees', fiche: 'essai-fictif', nombre: 1 }` et écarte : nombre 0, -1, 1.5, '2' (chaîne), 1000, clé en trop, fiche hors ID_CANDIDAT.
    - alertes-auto.test.ts : `texteAlerteAuto` avec cette réserve contient la ligne `réserve : mesures retirées des thèmes essai-fictif : 1`, aucun nom complet.
    - auto.test.ts, nouveau test « désistement d’une personne fictive avec une mesure publiée : pret sans arrêt, réserve mesures retirées des thèmes » : monde avec `desistement` et `scenariosClaude: [CONFIRME, CONFIRME, motif('ralliement')]` ; avant le passage, `ajouterMesurePublieeFictive(m)` ; `preparerPassage(m.deps, { mode: 'a_blanc' })` donne `code === 'pret'` ; `r.reserves` contient `{ genre: 'mesures_retirees', fiche: 'essai-fictif', nombre: 1 }` (en plus de la réserve de motif) ; dernier statut d'essai-fictif `renonce` relu ; le fichier de mesure, la source, l'archive et `src/content/couverture/sante.yaml` du worktree sont identiques octet pour octet à ceux d'origin/main (`git diff --quiet origin/main HEAD -- <chemins>` dans m.worktree) ; la ligne d'essai-fictif a quitté `data/couverture-themes.yaml`.
    - auto.test.ts, non-régression : le test existant « désistement, accord des deux agents sur ralliement » (personne sans mesure) garde `r.reserves` égal à la seule réserve de motif (aucune réserve `mesures_retirees` quand N = 0) ; le cas « désistement non confirmé par les agents » (statut laissé en brouillon, production inchangée) ne produit pas de réserve `mesures_retirees`.
  </behavior>
  <action>
    reserves-auto.ts : ajouter au type ReserveAuto la variante `{ genre: 'mesures_retirees'; fiche: string; nombre: number }` ; `ligneReserve` renvoie « mesures retirées des thèmes <fiche> : <nombre> » ; `lireReserve` l'accepte seulement avec les clés exactes genre, fiche, nombre et `Number.isInteger(nombre) && nombre >= 1 && nombre <= 999` ; exporter une constante `NOMBRE_MESURES_MAX = 999`. Mettre à jour le commentaire de tête (une ligne : réserve de sortie des thèmes, quick 261201-wmq). La valeur est calculée par le code, jamais par un agent.

    ecriture-auto.ts : exporter `perimetreProduction(racine): Set<string>` (fiches de `lireFiches` dont `dansPerimetre(f.statuts, 'production')`) et `mesuresPubliees(racine, id): number` (parcours récursif de `src/content/mesures/**/*.yaml` par `readdirSync(..., { recursive: true })`, lecture par `lireYamlPlafonne`, compte des entrées où `candidat === id` et `statut_relecture === 'publie'`). Lecture seule, aucun `parse` de 'yaml'.

    auto.ts, préparation : juste avant l'étape (8) (première écriture, `ecrireMotifs`), mémoriser `const perimetreAvant = perimetreProduction(wt);`. Juste après le contrôle `if (!relecture.ok) throw ...` de l'étape (11), et avant `note(... réserve(s) sans arrêt)`, calculer `perimetreProduction(wt)` à nouveau ; pour chaque id de `perimetreAvant` absent du nouveau périmètre, trié, `n = mesuresPubliees(wt, id)` ; si `n > 0`, `reserver({ genre: 'mesures_retirees', fiche: id, nombre: Math.min(n, NOMBRE_MESURES_MAX) })`, ajouter l'id à `j.fiches` (dédoublonné) et `note(...)` d'une ligne fermée. Aucun arrêt, aucune écriture nouvelle, aucun appel d'agent. Le rapport local et les alertes reprennent la réserve par `ligneReserve` sans autre changement (alertes-auto.ts et etat-auto.ts inchangés : ils relisent par `lireReserves`). Commentaire d'une ligne citant la décision du 2026-12-01 et ADR-066.

    monde-auto.ts : ajouter à MondeAuto une méthode `commitOrigineFichiers(fichiers: Record<string, string>, message: string): string` (même mécanique que commitOrigine, tous les fichiers dans un seul commit) et exporter `ajouterMesurePublieeFictive(m: MondeAuto): void` qui, en un seul commit sur l'origine du monde simulé (jamais dans le dépôt réel), ajoute : la source `src/content/sources/essai-fictif-programme.yaml` copiée de la source fixture programme-commun-fictif (id `essai-fictif-programme`, `candidats: [essai-fictif]`, titre « Programme fictif d'Essai Fictif », url `https://exemple.test/essai-fictif/programme`, `archive.extrait` `archives/essai-fictif-programme/c3107ed7287b.txt`, même sha256, wayback_url pointant vers la nouvelle url) ; l'archive fixture copiée à ce chemin (dans la copie temporaire seulement) ; la mesure `src/content/mesures/essai-fictif/guichet-unique.yaml` copiée de la fixture guichet-unique (id `essai-fictif/guichet-unique`, `candidat: essai-fictif`, `theme: sante`, `sous_theme` = premier id de `sous_themes` lu dans src/content/themes/sante.yaml de la copie, `source: essai-fictif-programme`, noms « Élise Érard » remplacés par « Essai Fictif » et mention de la coalition retirée si une règle le demande, `statut_relecture: publie`, `relecteur: l'agent d'IA Claude`, `date_relecture: 2026-11-10`) ; la case d'essai-fictif de `src/content/couverture/sante.yaml` passée de `programme_non_publie` à `mesures` (verifie_le et verifie_par gardés). Si la validation de production de l'automate refuse la mesure, lancer `fnm exec --using=24 node scripts/validate.ts --root <depot du monde> --mode production` pour lire le diagnostic et ajuster la mesure fictive (jamais la règle). Personne réelle interdite dans ces textes.

    Tests : écrire d'abord ceux de reserves-auto et alertes-auto (RED), puis le test d'intégration.
  </action>
  <verify>
    <automated>fnm exec --using=24 node --test tests/veille/reserves-auto.test.ts tests/veille/alertes-auto.test.ts tests/veille/etat-auto.test.ts tests/veille/ecriture-auto.test.ts tests/veille/perimetre-ecriture.test.ts tests/veille/auto.test.ts tests/veille/auto-passage.test.ts tests/repo/import-personnes-fictives.test.ts</automated>
  </verify>
  <done>Un désistement relu d'essai-fictif avec une mesure publiée donne `pret` sans arrêt, la réserve `mesures_retirees` nombre 1 et la ligne d'alerte `réserve : mesures retirées des thèmes essai-fictif : 1` ; aucun fichier de mesure, source, archive ou case n'est écrit par l'automate ; les désistements sans mesure publiée et les statuts laissés en brouillon ne produisent pas cette réserve ; toutes les suites de veille listées restent vertes.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| agents `claude -p` vers automate | verdicts et motifs non fiables ; la nouvelle réserve n'en dépend pas (nombre et fiche calculés par le code) |
| automate vers alerte Telegram et notification macOS | texte sortant du Mac : vocabulaire fermé seulement |
| contenu YAML vers build publique | une mesure d'une personne sortie ne doit atteindre aucune page |
| opérateur vers `relecture publier` | une mesure ignorée ne doit jamais être écrite ni publiée en silence |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-wmq-01 | Information disclosure | alertes-auto.ts via ligneReserve | mitigate | réserve `mesures_retirees` relue par `lireReserve` (clés exactes, fiche conforme à ID_CANDIDAT, entier 1 à 999) ; aucun nom, aucun titre de mesure ; test alertes-auto |
| T-wmq-02 | Tampering | fichiers de mesures, sources, `archives/**`, cases | mitigate | aucune écriture nouvelle : publier n'ajoute jamais une mesure ignorée à ses éditions ; l'automate ne fait que lire ; tests octet pour octet (publier.test.ts, auto.test.ts) ; garde de périmètre d'écriture de l'automate inchangée |
| T-wmq-03 | Spoofing (affichage trompeur) | src/lib/corpus/vue.ts | mitigate | filtre unique `perimetre.has(m.candidat)` fondé sur dansPerimetre(statuts, mode) ; tests des deux modes et du renoncement en brouillon (sortie-des-themes.test.ts) |
| T-wmq-04 | Repudiation | publier | mitigate | ligne « mesures ignorées ... : N (ids) » à chaque passage, essai à blanc compris ; journal de relecture inchangé |
| T-wmq-05 | Denial of service (garde affaiblie) | pilote.ts, suppression de PILOTE_HORS_PERIMETRE | accept | les fichiers hors périmètre sont inertes (ni publiés ni affichés) ; les contrôles de contenu (plafond, hôte interdit, glossaire, sigles) restent actifs sur ces fichiers |
| T-wmq-06 | Elevation (décision éditoriale prise par le code) | sortie automatique | accept | décision explicite d'Erwan du 2026-12-01 ; réversible sans geste (cases gardées) ; `retirer` reste la seule voie de retrait d'une mesure précise, choix de case réservé à Erwan |
</threat_model>

<verification>
Depuis la racine du worktree, Node 24 :
1. `fnm exec --using=24 npm test` : suite complète verte (inclut les builds de tests/dist).
2. `fnm exec --using=24 npm run validate -- --mode production` : zéro erreur sur le corpus réel.
3. `fnm exec --using=24 npm run check` : zéro erreur.
4. `fnm exec --using=24 npm run e2e` : vert (src/lib/corpus/vue.ts modifié).
5. `git diff --stat 0c1d320 -- archives src/content data scripts/lib/relecture/commandes/retirer.ts` : vide.
6. `git diff 0c1d320 -- scripts src | grep -E "^\+.*from 'yaml'"` : vide (aucun `parse` de 'yaml' ajouté dans le code livré).
7. `git diff 0c1d320 -- . ':!.planning' | grep -E "^\+.*[–—]"` : vide.
8. `git diff --stat 0c1d320 -- src` : seulement src/lib/corpus/vue.ts.
Interdits : `npm run ci:local` (écrit un reçu hors du dépôt), tout déploiement, toute fusion.
</verification>

<success_criteria>
- Une personne fictive avec mesures publiées qui renonce (statut relu) n'a plus aucune mesure sur les pages thème ni sur sa page, en production comme en preview ; sa page et sa fiche restent ; `corpus.perimetre.size` baisse de 1.
- Un renoncement en brouillon ne la sort qu'en preview (statut retenu du mode).
- `relecture publier` publie un autre candidat du même thème : code 0, mesures de la personne sortie ignorées et comptées, fichiers intacts.
- Ni équité ni pilote n'exigent ni ne signalent ses cases ou ses mesures ; PILOTE_HORS_PERIMETRE n'existe plus.
- L'automate va jusqu'à `pret` sans arrêt ni décision et dit `réserve : mesures retirées des thèmes <fiche> : <N>`.
- RUNBOOK : section « Sortie des thèmes après un désistement », quatre retouches, « Retrait d'urgence d'une mesure (moins d'une heure) » inchangée ; ADR-066.
- Aucun texte public nouveau ; aucune dépendance ; aucune personne réelle dans les tests.
</success_criteria>

<output>
Créer `.planning/quick/261201-wmq-sortie-des-themes-apres-desistement/261201-wmq-SUMMARY.md` à la fin, avec : voie choisie (cases gardées et ignorées), changement de comportement public signalé (page candidat d'une personne hors périmètre sans mesures, phrase existante), résultats des commandes de vérification, commits.
</output>

## Amendement de l'orchestrateur (2026-12-01, avant exécution)

Périmètre de l'affichage ramené à la demande : la sortie s'applique aux pages thème, aux comptes et à l'équité seulement. La page de la personne (`pageCandidat`) garde son comportement actuel (branche hors périmètre du plan 04-06 qui présente ses mesures publiées) : aucun changement de la page candidat, aucune phrase nouvelle. Le filtre de `vue.ts` ne doit donc pas vider cette branche ; ajouter un test qui le prouve (personne fictive sortie : `pageCandidat(...).sections` non vide en production, et absente des pages thème). Ce choix est signalé dans la PR comme une option qu'Erwan peut inverser.
