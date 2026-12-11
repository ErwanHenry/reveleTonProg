# Architecture — reveleTonProg

## Vue d'ensemble

```mermaid
flowchart LR
  subgraph Repo[GitHub ErwanHenry/reveleTonProg]
    C[src/content/*.yaml<br/>candidats, thèmes, mesures, sources,<br/>couverture, glossaire, journal]
    S[schemas/*.schema.json<br/>JSON Schema 2020-12 v1]
    A[archives/ extraits .txt]
    subgraph Core[src/lib/content-core]
      CC[load, ajv, diagnostics, migrate]
      subgraph Regles[rules/ : trois niveaux, config.ts exportable]
        RF[règles de fichier<br/>champs non importables]
        RE[règles d'entrée<br/>neutralité, longueurs, chiffres,<br/>citations, sondages]
        RC[règles de corpus<br/>sources, archives, références,<br/>ids.lock, équité]
      end
    end
    K[rules/config.ts<br/>CATALOGUE, HYPOTHESES,<br/>listes et seuils]
    V[scripts/validate.ts<br/>CI et poste local]
    M[scripts/migrate.ts<br/>runner de migrations]
    L[astro-loader.ts<br/>loader Astro d'objets]
  end
  PR[(Dépôt privé reveleTonProg-archives<br/>PDF et HTML rendu)]
  C --> CC
  S --> CC
  CC -->|après Ajv : Finding| RF
  RF --> RE
  RE --> RC
  K -.-> RF
  K -.-> RE
  K -.-> RC
  RC -->|Diagnostic fichier:ligne:code| V
  CC --> V
  CC --> M
  CC --> L
  A -. preuve des sources .-> C
  PR -. binaires hors dépôt public .-> A
  L --> GC[getCorpus / construireCorpus<br/>seul lecteur de RTP_MODE]
  GC --> PG[pages M1 : vues-modèles pures]
  PG --> B[astro build → dist/<br/>zéro JS par défaut]
  B --> CD[scripts/check-dist.ts<br/>poids, tiers, sources datées, cellules]
  V -->|échec = build refusé| B
  B -->|GitHub Actions rsync SSH, lot 3| VPS[Caddy sur VPS Hetzner]
  SY[config/site.yml<br/>domaine, contact] --> B
  SY --> RCY[scripts/render-caddy.ts]
  RCY --> DC[deploy/caddy/site.caddy<br/>CSP en en-tête, journal]
  DC -.->|appliqué en Phase 8| VPS
  IM[data/import/ + scripts/import-datagouv.ts<br/>instantané haché, correspondances] -->|fiches brouillon| C
  AR[scripts/archive-source.ts<br/>fetch, pdftotext, --file] -->|extrait + sha256| A
  AR -->|binaire| PR
  AR -->|corroboration| WB[(Wayback, non bloquant)]
  CT[data/couverture-themes.yaml<br/>scripts/couverture-scan.ts] -->|3 thèmes pilotes| C
  E2E[npm run e2e : scripts/e2e.ts<br/>build fixture et corpus réel] --> SRV[e2e/serveur.ts, gzip comme Caddy]
  SRV --> PW[Playwright, axe, 4G par CDP]
  B -->|dist-preview, job verifier| ART[(artefact site-preview<br/>URL de test, 14 jours)]
  Cron[collecte cron VPS, lot 5] -->|pull requests brouillon| Repo
  VPS --> U((Visiteurs))
```

Le module `content-core` est la seule implémentation de « lire un fichier YAML et le valider » : le validateur de la CI et le loader Astro l'appellent tous les deux, donc une donnée acceptée en CI est acceptée par le build, et inversement.

## Composants

| Composant | Rôle | Tech | Hébergement |
|-----------|------|------|-------------|
| Contenu | Candidats, thèmes, mesures (4 rédactions), sources, couverture, glossaire, journal, sondages | YAML | Dépôt Git |
| Schémas | Source de vérité de la forme des données | JSON Schema 2020-12 | Dépôt Git |
| content-core | Chargement YAML, validation Ajv, diagnostics fichier:ligne:colonne, migrations | TypeScript natif (Node 24) | Dépôt Git |
| Règles éditoriales | `content-core/rules/` : trois niveaux (fichier, entrée, corpus), codes stables, `config.ts` exportable pour la page Méthode | TypeScript natif | Dépôt Git |
| Validation | `scripts/validate.ts` (CI et local, `--mode`), `scripts/migrate.ts`, `scripts/ids.ts` (verrou des identifiants) | Node, Ajv, yaml | CI GitHub Actions |
| Pièges §12 | `tests/fixtures/pieges/<CODE>/attendu.json`, rejoués sur une copie de `corpus-valide` | `node:test` | CI GitHub Actions |
| Site | Pages thème / candidat, bascule de niveau | Astro statique | Caddy (VPS) |
| Archives | Extraits `.txt` des sources (public), binaires (privé) | Fichiers + dépôt privé | Dépôt Git / `reveleTonProg-archives` |
| Collecte | Notices sondages, statuts candidats | Script Node cron | VPS (lot 5) |

## Correspondance décisions D-n et ADR

| Décision | ADR | Sujet |
|----------|-----|-------|
| D-1 | ADR-004 | Vocabulaire des statuts |
| D-2 | ADR-005 | Périmètre d'équité |
| D-3 | ADR-006 | Presse comme source de statut |
| D-4 | ADR-007 | Mentions légales |
| D-5 | ADR-008 | Node 24 LTS |
| D-6 | ADR-009 | Poids de page |
| D-7 | ADR-010 | Collections supplémentaires |
| D-8 | ADR-011 | Stockage des archives |
| D-9 | ADR-012 | Licences |
| D-10 | ADR-013 | Lisibilité |
| D-11 | ADR-014 | Ordre aléatoire |
| D-12 | ADR-015 | Pas de photos |
| D-13 | ADR-016 | Historique Git et convention de contenu |

Les ADR techniques de la phase 1 (sans D-n) vont de l'ADR-017 à l'ADR-026 ; ceux de la phase 2 (règles éditoriales et pièges) de l'ADR-027 à l'ADR-033.

## Décisions clés (ADR courts)

### ADR-001 : pas de base de données
- **Contexte** : VPS saturé (RAM 3,7 Go, disque 90 % en juillet 2026), besoin de traçabilité publique.
- **Décision** : tout le contenu vit en YAML dans Git ; le journal public découle de l'historique Git.
- **Conséquence** : pas de recherche serveur ; relecture = revue de pull request.

### ADR-002 : bascule de niveau sans JavaScript obligatoire
- **Contexte** : M1 doit fonctionner sans JS, la bascule doit se faire sans rechargement.
- **Décision** : les 4 rédactions sont dans le HTML ; la bascule est un groupe de boutons radio + CSS `:has()`. Un petit script mémorise le choix dans localStorage (amélioration progressive).
- **Conséquence** : poids de page légèrement supérieur (4 textes), reste très sous 500 Ko.

### ADR-003 : JSON Schema source de vérité, validé par content-core
- **Contexte** : la spec impose JSON Schema validé en CI, et la CI comme le build doivent appliquer exactement les mêmes règles.
- **Décision** : `schemas/*.schema.json` est la seule source de vérité. Ajv strict est appelé uniquement depuis `src/lib/content-core`, lui-même appelé par `scripts/validate.ts` (CI) et par le loader d'objets Astro, sans Zod par champ. Les scripts `.ts` s'exécutent nativement avec Node 24 (pas de tsx).
- **Conséquence** : le build échoue si une donnée est invalide, avec le même diagnostic qu'en CI. Les interfaces TypeScript du view-model sont écrites à la main.

### ADR-004 (D-1) : statuts = les 5 codes du jeu de données
- **Contexte** : la spec parle de « retiré », le jeu de données amont utilise `declare`, `primaire`, `pressenti`, `empeche`, `renonce`. Appeler « retiré » un candidat éliminé en primaire serait inexact.
- **Décision** : on stocke les 5 codes amont. `renonce` est affiché « Ne se présente pas » et exige un `motif` (`retrait`, `elimine_primaire`, `ralliement`, `non_candidat`). L'historique `statuts[]` est en ajout seul.
- **Conséquence** : l'import amont est sans perte et son diff reste trivial. Divergence assumée avec le mot « retiré » de la spec.

### ADR-005 (D-2) : l'équité couvre `declare` et `primaire`
- **Contexte** : il faut dire quels statuts doivent être couverts avant qu'un thème soit `publie`.
- **Décision** : `declare` + `primaire`, piloté par la configuration, pas en dur dans le code.
- **Conséquence** : les `pressenti` ont une page candidat mais ne bloquent pas une publication ; la règle est appliquée en phase 3.

### ADR-006 (D-3) : la presse peut sourcer un statut, jamais une mesure
- **Contexte** : sans la presse, la plupart des statuts n'auraient aucune source affichable aujourd'hui.
- **Décision** : `source.type: presse` est autorisé pour un statut uniquement, affiché sur le badge, remplacé dès qu'une source candidat, parti ou institution existe.
- **Conséquence** : une mesure ne peut jamais s'appuyer sur la presse ; la règle est vérifiée en phase 2.

### ADR-007 (D-4) : éditeur non professionnel
- **Contexte** : site politique pendant une campagne présidentielle, risque de harcèlement si l'adresse personnelle est publiée.
- **Décision** : mentions légales de l'éditeur non professionnel (LCEN art. 1-1 II) : nom donné volontairement, identité complète de l'hébergeur, alias de contact dédié, **aucune adresse personnelle**, procédure de droit de réponse.
- **Conséquence** : valable seulement sans promotion freelance, lien de don ou marque cliente sur le site. Contrôle juridique recommandé avant le lancement public (lot 3).

### ADR-008 (D-5) : Node 24 LTS
- **Contexte** : Node 20 est en fin de vie et ne peut pas exécuter Astro 7 ; Node 22 sort de support entre les deux tours.
- **Décision** : `.nvmrc` = 24, `engines >=24.12`, `engine-strict`. Exécution locale avec `fnm exec --using=24`. Exception au défaut Node 20 d'Erwan, propre à ce projet.
- **Conséquence** : le TypeScript natif de Node 24 évite tout transpileur ; la CI lit `.nvmrc` pour rester alignée.

### ADR-009 (D-6) : poids de page mesuré de deux façons
- **Contexte** : « moins de 500 Ko par page » ne dit pas si c'est compressé ou non.
- **Décision** : double garde en CI : HTML brut + ressources de même origine ≤ 500 Ko (audio exclu) **et** gzip ≤ 100 Ko, plus un test de chargement à froid de la page la plus lourde (`e2e/4g.spec.ts`, profils de `src/lib/profil-4g.ts`).
- **Conséquence** : si le brut approche du plafond, on découpe par sous-thème plutôt que de charger en JS ; la vérification arrive en phase 5.
- **Révision (revue de la phase 5, WR-04)** : la latence CDP s'applique par requête, pas par aller-retour de paquet ; « 150 ms, 1,6 Mbit/s » était donc plus doux que le Slow 4G de Lighthouse. Deux profils sont mesurés, chacun dans un contexte de navigateur neuf : `latence-150` (150 ms par requête, 1,6 Mbit/s), budget 1 s, mesuré vers 0,35 à 0,45 s ; `slow-4g-lighthouse` (équivalent DevTools du Slow 4G : 562,5 ms par requête, 1,44 Mbit/s), budget 1,5 s, mesuré vers 1,17 à 1,27 s le 2026-11-04. Avec un HTML et une feuille de style chargés l'un après l'autre, la latence seule fait 1 125 ms sur ce second profil : moins d'une seconde n'y est pas atteignable sans mettre le CSS dans la page. Le cahier des charges (« < 1 s sur 4G ») ne fixe pas le profil : le choix entre les deux lectures reste à arbitrer. La page Méthode publie les deux profils et leurs budgets.
- **Révision (Phase 8, D-13, 2026-11-08)** : arbitrage d'Erwan « Critère 4G à 1 s ». Depuis l'ADR-056, une page est une seule requête HTML et `slow-4g-lighthouse` mesure environ 730 ms (07-05) : son budget passe de 1,5 s à 1 s, comme `latence-150`. Il est publié sous le nom « Slow 4G simulé » (Méthode, README, RUNBOOK). Si une mesure dépasse 1 s, l'écart est signalé, le budget n'est pas relevé.

### ADR-010 (D-7) : collections en plus des cinq de la spec
- **Contexte** : une source de programme appuie une trentaine de mesures ; l'équité et les définitions enfant doivent être vérifiables.
- **Décision** : ajout de `sources`, `couverture` et `glossaire` ; les partis sont des entrées de `glossaire` avec `type: parti` et une auto-description sourcée. `absences` = `couverture`.
- **Conséquence** : huit loaders partagent un même chargement ; pas de quatrième collection pour les partis.

### ADR-011 (D-8) : archives en extrait texte, binaires en dépôt privé
- **Contexte** : la spec prévoit une copie archivée dans le dépôt, ce qui expose à un risque de droit d'auteur et alourdit le dépôt et le disque du VPS.
- **Décision** : on commite `archives/<candidat>/<sha12>.txt` (extrait texte) avec sha256, date de capture et URL Wayback optionnelle ; PDF et HTML rendu vont dans le dépôt privé `reveleTonProg-archives` ; plafond de 5 Mo par fichier ; un contact de retrait sera publié.
- **Conséquence** : divergence avec la spec (« copie archivée dans le dépôt ») ; la preuve de ce qui était publié à la date de consultation reste établie.

### ADR-012 (D-9) : licences
- **Contexte** : le dépôt doit avoir des licences claires avant d'être public.
- **Décision** : code MIT, contenu éditorial Licence Ouverte 2.0 (cohérent avec les données amont), `archives/` et textes des candidats exclus (droits réservés à leurs auteurs, reproduits à titre de preuve et de citation). Un seul fichier `LICENSE`.
- **Conséquence** : les réutilisateurs savent ce qu'ils peuvent reprendre ; le code de 2027etmoi n'a aucune licence, la nôtre est un avantage de crédibilité.

### ADR-013 (D-10) : lisibilité, avertissement et erreur
- **Contexte** : un indice de lisibilité approximatif ne doit pas bloquer une publication à tort.
- **Décision** : l'alerte Kandel-Moles est un avertissement seulement ; une phrase « enfant » de plus de 15 mots est une erreur pour un contenu `publie`.
- **Conséquence** : la règle de longueur est ferme, l'indice reste informatif ; appliqué en phase 3.

### ADR-014 (D-11) : l'ordre aléatoire mémorise le mode, jamais la permutation
- **Contexte** : l'ordre des candidats doit être équitable, sans pister le visiteur.
- **Décision** : on mémorise `rtp:ordre = aleatoire`, jamais la permutation ; nouveau tirage à chaque chargement.
- **Conséquence** : c'est une personnalisation d'interface exemptée par la CNIL, cohérente avec la mémoire du niveau ; phase 6.

### ADR-015 (D-12) : aucune photo en v1.0
- **Contexte** : la disponibilité des photos varie selon les 59 personnes, ce qui serait une rupture visible de neutralité ; droits de la personnalité et attribution à gérer.
- **Décision** : aucune photo en v1.0, un même pictogramme neutre pour tous.
- **Conséquence** : pas de dette de licence d'image ; à rouvrir après la v1.0 si nécessaire.

### ADR-016 (D-13) : convention de contenu dès le premier commit
- **Contexte** : une publication de l'historique Git avant lancement n'est peu coûteuse que si la convention existe depuis le début.
- **Décision** : aucun commentaire informel de relecture dans les fichiers de contenu, gitleaks en CI sur tout l'historique ; la décision de squash est reportée au lot 3.
- **Conséquence** : l'historique reste publiable ; les remarques de relecture vivent dans les pull requests.

### ADR-017 : options de parsing YAML
- **Contexte** : le loader `file()` d'Astro lit les dates en `Date` et résout les fusions de clés ; la CI doit parser comme le build, avec les lignes.
- **Décision** : `parseDocument(text, { schema: 'core', uniqueKeys: true, merge: false, lineCounter })`, sans le tag `timestamp`, avec `toJS({ maxAliasCount: 0 })` (aucun alias) ; les avertissements comptent comme des erreurs.
- **Conséquence** : les dates sont des chaînes, `no` reste une chaîne, les clés dupliquées sont refusées ; le loader Astro `file()` n'est jamais utilisé.

### ADR-018 : Ajv 2020 strict avec `unevaluatedProperties: false`
- **Contexte** : une faute de frappe dans un champ ou dans un schéma ne doit pas passer silencieusement.
- **Décision** : `ajv/dist/2020.js` en mode strict, `allErrors`, `$id` en URN, `unevaluatedProperties: false` sur chaque objet, trois formats maison (`date`, `date-time`, `https-url`), pas d'`ajv-formats`.
- **Conséquence** : une propriété inconnue est un diagnostic ; une erreur de schéma lève dès le chargement.

### ADR-019 : loader Astro d'objets, sans schéma, mémo partagé
- **Contexte** : Astro prend des données pour des références de contenu si on lui donne un schéma, et ses erreurs sont opaques.
- **Décision** : un loader qui appelle content-core, enregistre des objets dans le store sans `schema`, avec un mémo partagé entre les huit loaders (un seul chargement par build).
- **Conséquence** : le build échoue avec les diagnostics de content-core ; pas de Zod par champ.

### ADR-020 : `compressHTML: true`
- **Contexte** : la valeur par défaut d'Astro 7 (`'jsx'`) colle les mots voisins en supprimant les espaces entre balises en ligne.
- **Décision** : `compressHTML: true`, vérifié par le test de squelette qui garde les espaces entre éléments en ligne.
- **Conséquence** : HTML lisible par les lecteurs d'écran et plus léger.

### ADR-021 : champs de relecture sur chaque entrée de `statuts[]` (hypothèse A1)
- **Contexte** : la règle « date partielle seulement en brouillon » a besoin d'un point d'accroche.
- **Décision** : `statut_relecture`, `relecteur` et `date_relecture` vivent sur chaque entrée de `statuts[]`, pas au niveau candidat.
- **Conséquence** : si la relecture doit être portée au niveau candidat, une migration de schéma sera nécessaire après le gel.

### ADR-022 : `relu` exige un relecteur et une date (hypothèse A2)
- **Contexte** : DATA-03 n'exige enfant et aîné que pour `publie`.
- **Décision** : `relu` exige aussi `relecteur` et `date_relecture`.
- **Conséquence** : un peu plus strict que la spec, facile à assouplir.

### ADR-023 : `archive.sha256` et `wayback_url` (hypothèse A3)
- **Contexte** : le service de capture Wayback peut échouer ou être bloqué par robots.txt.
- **Décision** : `archive.sha256` est le hash de l'extrait `.txt` commité ; `archive.binaire_sha256` est optionnel (binaire du dépôt privé) ; `archive.wayback_url` est optionnel dans le schéma v1. Règle phase 2 : `archive.wayback_url` obligatoire pour toute source citée par une mesure `statut_relecture: publie`.
- **Conséquence** : la règle est appliquée par le code de phase 2, sans montée de version du schéma.

### ADR-024 : `source.candidats[]` obligatoire, champs du journal (hypothèse A4)
- **Contexte** : les règles de la phase 2 doivent relier une source à son candidat (auteur, soutien) et vérifier `mesure.candidat ∈ source.candidats`.
- **Décision** : `source.candidats[]` est requis ; les entrées du journal pointent avec `collection_cible` et `id_cible` (jamais `collection`, mot réservé par Astro).
- **Conséquence** : le lien source-candidat est vérifiable ; les noms de champs du journal ne heurtent pas le store Astro.

### ADR-025 : racine de contenu par défaut = la fixture (remplacée par l'ADR-042)
- **Contexte** : le dépôt n'a aucun contenu réel avant la phase 3, mais `npm run validate && npm test && npm run build` doit fonctionner dès le clonage.
- **Décision** : `RTP_CONTENT_ROOT` vaut par défaut `tests/fixtures/corpus-valide` (corpus fictif) ; `RTP_CONTENT_ROOT=.` cible le vrai corpus, que la CI valide aussi.
- **Conséquence** : le défaut change en phase 3, lorsque le vrai corpus devient la racine (voir l'ADR-042, qui garde celui-ci comme historique).

### ADR-026 : gitleaks en binaire MIT avec somme de contrôle
- **Contexte** : `gitleaks-action` est sous licence propriétaire depuis la v2.
- **Décision** : le binaire gitleaks 8.30.1 est téléchargé en CI avec son sha256 épinglé, vérifié par `sha256sum -c` avant extraction, puis lance `gitleaks git` sur tout l'historique.
- **Conséquence** : Dependabot ne met pas ce pin à jour ; la revue mensuelle d'hygiène le fait (voir le runbook).

### ADR-027 : trois niveaux de règles, une seule voie vers le diagnostic
- **Contexte** : les règles éditoriales ne se réduisent pas à la forme d'un fichier : certaines lisent un fichier, d'autres une entrée validée, d'autres tout le corpus (références, équité, `ids.lock`).
- **Décision** : `loadAll` appelle, après Ajv, des règles de **fichier** (document YAML, même invalide), d'**entrée** (une entrée valide) et de **corpus** (une fois, sur l'ensemble). Une règle renvoie des `Finding` ; le moteur seul les convertit en `Diagnostic` (position par pointeur JSON ou ligne explicite). Une règle qui plante donne `REGLE_ECHEC` et la validation échoue : jamais de passage en silence. Tous les seuils, listes et le catalogue des codes vivent dans `rules/config.ts`, module pur exportable pour la page Méthode.
- **Conséquence** : CI et loader Astro appliquent les mêmes règles ; une règle ajoutée ne touche ni le schéma ni le CLI ; chaque code est catalogué et testé.

### ADR-028 : mode de validation fail-closed, seule l'équité en dépend
- **Contexte** : rédiger un thème candidat par candidat laisse des trous d'équité transitoires, qui ne doivent pas bloquer le travail local mais jamais la publication.
- **Décision** : `--mode preview|production`, puis `RTP_MODE`, puis `production` par défaut ; une valeur inconnue est une erreur d'usage (code 2). Seuls les codes de sévérité « selon le mode » passent en avertissement en preview : `EQUITE_CANDIDAT_MANQUANT`, `EQUITE_COUVERTURE_INCOHERENTE`, `EQUITE_PERIMETRE_VIDE` (ajouté au v1.0 pour un thème publié au périmètre vide) et `TEXTE_SOURCE_TROP_LONG`. La CI passe `--mode production` à chaque étape `validate`, vérifié par `tests/repo/ci.test.ts`.
- **Conséquence** : un oubli de réglage ne peut qu'aggraver la sévérité ; le build Astro et le CLI résolvent le mode par la même fonction.

### ADR-029 : pièges de données en surcouche, comparaison exacte
- **Contexte** : le cahier des charges §12 exige sept données piégées qui doivent échouer ; une fixture fautive par piège dupliquerait le corpus et dériverait.
- **Décision** : un piège est un `attendu.json` (patches `remplacer` appliqués une seule fois, `supprimer`, fichiers de surcouche) rejoué sur une copie temporaire de `corpus-valide`, avec égalité d'ensembles exacte sur (code, sévérité, fichier, pointeur) et ligne optionnelle. Un test de couverture échoue si un piège §12 manque, si un code n'est jamais testé ou si `config.ts` cesse d'être exportable.
- **Conséquence** : un piège qui passe, qui disparaît ou qui produit un diagnostic de trop casse `npm test` ; des variantes `--…-ok` figent les faux positifs corrigés.

### ADR-030 : syllabes comptées par heuristique calibrée sur Lexique 3.83, sans textstat
- **Contexte** : l'indice Kandel-Moles de la rédaction enfant exige un décompte de syllabes français ; les paquets npm de lisibilité sont anglophones, textstat est en Python.
- **Décision** : une heuristique maison d'une trentaine de lignes, dont le résultat est figé par une table d'environ 170 mots tirés de Lexique 3.83 (CC BY-SA 4.0, crédité dans le test) et par des exceptions connues documentées. Aucune dépendance ajoutée. L'indice reste un avertissement (seuil 80), la longueur de phrase (15 mots) est l'erreur.
- **Conséquence** : calibrage reproductible et auditable ; si l'écart devient trop grand, `hyphen` pourra le remplacer avec sa propre justification (DIFF-01).

### ADR-031 : `ids.lock` en ajout seul, contrôlé par le script et par la CI
- **Contexte** : une URL de candidat est permanente ; renommer ou supprimer un identifiant casse les liens, et supprimer la ligne **avec** le fichier du candidat échappe à une vérification locale.
- **Décision** : `<racine>/ids.lock` liste les identifiants triés, un par ligne ; `npm run ids -- --write` ne fait qu'ajouter et refuse toute disparition ; `--check` compare le verrou aux candidats ; en CI, une étape dédiée lance `npm run ids -- --check --base <ids.lock du commit de base>` (branche cible d'une pull request, ou commit précédent d'un push) et échoue avec `ID_VERROUILLE_DISPARU` pour toute ligne retirée.
- **Conséquence** : la suppression silencieuse d'un candidat verrouillé est bloquée avant fusion ; l'importeur de la phase 3 réutilise la même routine d'ajout.

### ADR-032 : chaque chiffre et chaque citation remontent à l'archive, mot pour mot
- **Contexte** : une rédaction simplifiée peut inventer un chiffre ou déguiser une phrase en citation entre « », et un `texte_source` ou un `chiffrage` peut ne pas être dans la source réellement archivée.
- **Décision** : tout nombre de résumé, enfant et aîné doit figurer dans `texte_source` ou `chiffrage.texte` (comparaison décimale canonique, sans flottant ; nombres en lettres en avertissement) ; chaque `« … »` d'un champ éditorial doit être dans `texte_source` ; `texte_source` et `chiffrage.texte` doivent être dans l'extrait archivé (casse et ponctuation ignorées, accents significatifs). Le chiffrage n'est cru qu'une fois lui-même retrouvé dans l'archive. Le filtre de mots interdits n'exempte un passage entre « » que parce que ce passage est vérifié.
- **Conséquence** : aucun chiffre ni citation ne peut entrer sans source primaire archivée ; une archive déjà signalée cassée n'ajoute pas d'erreurs en cascade.

### ADR-033 : hypothèses P2-A1 à P2-A12, choix par défaut fail-closed
- **Contexte** : douze points n'étaient pas tranchés par les décisions de l'éditeur ; chacun a reçu un défaut, consigné dans `HYPOTHESES` (`rules/config.ts`) pour que la page Méthode et la relecture puissent les citer.
- **Décision** : les défauts et leur risque si le choix est mauvais :
  - **A1** : environ 170 couples mot/syllabes de Lexique 3.83 figés dans un test, avec crédit. Risque faible (des faits, un extrait minime) ; sinon régénérer la table à la main.
  - **A2** : syntaxe `[[affiché]]` ou `[[affiché|id]]` pour le glossaire, remplacée par son texte avant tout décompte. Risque moyen : la phase 4 peut en choisir une autre ; seuls `references.ts` et un pré-traitement changent.
  - **A3** : `relu` traité comme `publie` pour `PHRASE_ENFANT_LONGUE` (erreur) ; seul `brouillon` rétrograde en avertissement. Risque faible.
  - **A4** : `LONGUEUR_HORS_BORNES` est une erreur quel que soit le statut. Risque moyen : les brouillons collectés par agents en phase 3 doivent déjà respecter les bornes.
  - **A5** : un candidat absent de `ids.lock` est une erreur (`ID_NON_VERROUILLE`). Risque faible : un seul geste, `npm run ids -- --write`.
  - **A6** (amendée par ADR-041) : le périmètre d'équité se lit sur le statut le plus récent par date de `statuts[]` (à date égale, le dernier de la liste), parmi les statuts relus ou publiés en production, tous en preview.
  - **A7** : un duel au premier tour = exactement deux scores dont la somme atteint au moins 99 ou dont « autres » est sous 5 %, ou un nom évoquant le second tour (deuxième tour, ballottage, finale, T2) ; seuils et motif en configuration. Risque moyen (heuristique) : deux scores avec 5 % ou plus d'« autres » restent admis au premier tour, car le corpus fictif n'a que deux candidats. Verrouillé par un piège et des variantes négatives.
  - **A8** : une fenêtre de blocage inclut son début et exclut sa fin (20h00 pile autorisé). Risque faible : une seconde d'ambiguïté.
  - **A9** : GitHub limite les annotations à 10 erreurs et 10 avertissements par étape ; le journal texte reste complet. Risque faible : n'affecte que l'affichage.
  - **A10** : les bornes 00h00 et 20h00 viennent du cahier des charges (§6), pas du texte de l'article 11 de la loi 77-808 ; le vote du samedi outre-mer n'est pas couvert par ces fenêtres. Risque faible : le cahier des charges fait foi. **Dette différée (relecture de code, WR-10)** : la règle ne juge que `date_publication`, pas l'instant où le site est construit ou servi. Un sondage publié le 10 avril et encore affiché le 17 avril serait conforme pour le validateur mais pas pour l'esprit de la loi. À traiter à l'affichage des sondages (lot 4) : masquer les sondages, ou faire échouer le build de production, quand l'horloge de build tombe dans une fenêtre (horloge injectable pour les tests).
  - **A11** : « mot pour mot » = casse et ponctuation ignorées, accents significatifs. Risque moyen : une lecture plus stricte rejetterait plus de citations ; il suffit de resserrer `tokens()`.
  - **A12** : seuil Kandel-Moles à 80, avertissement seulement, même si la fixture saine a demandé une retouche. Risque faible : la calibration est renvoyée à DIFF-01.
- **Conséquence** : tout changement de défaut passe par `HYPOTHESES` et `rules/config.ts`, relu en pull request, avec un piège qui fige le nouveau comportement.

### ADR-034 : cartes à structure fixe, pas à hauteur fixe (règle des 160 %)
- **Statut** : décidé le 2026-11-03 par l'orchestrateur au nom d'Erwan, à sa demande de trancher en autonomie (ce n'était pas une question de point de contrôle).
- **Contexte** : l'exigence M1-08 parle de cartes « de taille fixe » par cellule thème × candidat.
- **Décision** : « taille fixe » veut dire **structure fixe** : exactement une mesure plus la ligne « N autres mesures », les mêmes zones dans le même ordre, des largeurs égales, des rangées alignées, avec une **hauteur variable**. Une hauteur fixe en pixels couperait ou ferait déborder le texte à 160 % de zoom du texte et en « Gros caractères » (WCAG 1.4.4 et 1.4.10). La règle d'une seule mesure par cellule garde aussi les pages thème sous le budget de 100 Ko gzip.
- **Conséquence** : aucun `height` ni `max-height` en px, aucune troncature sur les cartes, ce que `tests/ui/styles.test.ts` impose.
- **Amendement du 2026-11-13 (Phase 9.1, proposition 4, hauteur égale des cartes)** : la règle de hauteur égale du contrat d'interface verrouillé (04-UI-SPEC, §C4 : « equal height within a row (grid stretch + … `margin-top: auto`) ») est remplacée, avec l'accord explicite d'Erwan Henry ; le texte de l'exigence M1-08 ne parle que de « taille fixe » et reste satisfait par la structure fixe décidée ci-dessus. Un lecteur de 04-UI-SPEC doit suivre cet amendement, pas la phrase d'origine. Les cartes d'une rangée ne sont plus étirées à la hauteur de la plus haute : `align-items: start` sur `.cellules`, chaque carte à sa hauteur, sans grand vide à côté d'une case courte. La structure fixe, les largeurs égales et l'absence de `height` et de `max-height` en px restent. Question posée par l'orchestrateur le 2026-11-12 : « Soit "suis ton avis" : je garde 1, 5, 2, 3, 4, 6 avec les brouillons tels quels, je refuse 2b, j'abaisse la cible de hauteur. » (proposition 4 : touche la règle verrouillée M1-08, acceptée). Réponse d'Erwan le 2026-11-13 : « Suis ton avis ».

### ADR-035 : pages M1 en vue-modèle pure, `getCorpus` seul lecteur de `RTP_MODE`, production en échec fermé
- **Contexte** : les pages doivent afficher les mêmes données en preview (brouillons visibles, pastillées) et en production (publié seulement) sans qu'un composant décide seul de ce qui est visible.
- **Décision** : les composants ne reçoivent que des vues-modèles pures calculées par `src/lib/corpus` ; `getCorpus` est le seul code qui lit `RTP_MODE`. Sans mode demandé, c'est la production, et un corpus invalide fait échouer le build.
- **Conséquence** : un brouillon ne peut pas fuiter en production par oubli dans une page ; ajouter une page ne touche pas à la logique de visibilité.

### ADR-036 : statuts, périmètre et copie archivée : dernier statut relu, cases pour déclaré ou primaire, badges de prévisualisation, Wayback et extrait GitHub
- **Contexte** : hypothèses A1 à A4 de la recherche de la phase 4, adoptées par défaut en attendant la relecture d'Erwan.
- **Décision** : A1, le statut affiché en production est celui de la dernière entrée relue, sinon « Statut en cours de vérification » ; A2, des cartes seulement pour les statuts `declare` et `primaire`, `renonce` dans la section repliée, les autres comptés sur une seule ligne ; A3, textes des badges « brouillon, non relu » et « relu, pas encore publié » ; A4, copie archivée = lien Wayback plus lien vers l'extrait (sha256) sur GitHub, en 404 tant que le dépôt n'est pas public.
- **Conséquence** : chaque défaut est modifiable à un seul endroit ; la liste est reprise dans le SUMMARY 04-09 pour la relecture d'Erwan.

### ADR-037 : pages compatibles CSP, CSS et scripts externes hachés, aucun code en ligne (remplacée par l'ADR-056)
- **Contexte** : vie privée et sécurité imposent zéro script externe ; une politique CSP stricte du lot 3 ne doit pas casser les pages.
- **Décision** : aucun `<script>` ni `style=` en ligne, CSS et scripts servis depuis `/_astro/` avec un nom haché, seules clés `localStorage` : `rtp:niveau` et `rtp:ordre`. `check-dist` rejette `SCRIPT_EN_LIGNE`, `STYLE_EN_LIGNE`, `SCRIPT_DATA_URI` et `RESSOURCE_TIERCE`.
- **Conséquence** : la CSP du lot 3 peut interdire `unsafe-inline` ; un script de plus de 2 Ko échoue au contrôle.
- **Remplacée** (Phase 7) : CSS et scripts sont désormais dans la page, sous une CSP à empreintes (ADR-056). Les clés `localStorage`, le plafond de 2 Ko et le refus de `unsafe-inline` restent.

### ADR-038 : contrôle post-build `check-dist` sans dépendance, gzip d'abord
- **Contexte** : le budget de poids et les règles de page doivent échouer en CI, sur ce qui est réellement servi.
- **Décision** : `scripts/check-dist.ts` lit `dist/` avec un petit analyseur HTML maison (`scripts/lib/html.ts`) et `node:zlib`. La limite de 100 Ko gzip par page (HTML plus CSS et JS liés) mord avant celle de 500 Ko bruts. La CI l'exécute juste après `npm run build`, en production.
- **Conséquence** : aucune dépendance ajoutée ; un brouillon, un tiers, une source sans date ou une cellule incohérente fait échouer le job.

### ADR-039 : un seul fichier de test lance `astro build`, tranches en modules `.cas.ts`, `corpus-m1` en surcouche
- **Contexte** : un build coûte plusieurs secondes ; chaque tranche voulait le sien.
- **Décision** : `tests/dist/site.test.ts` est le seul à lancer `astro build`, mémorise chaque build par clé et charge tous les `tests/dist/cas/*.cas.ts`. Le corpus fictif `corpus-m1` est matérialisé en surcouche de `corpus-valide` dans un dossier temporaire.
- **Conséquence** : deux builds (production et preview) servent toutes les tranches ; ajouter des assertions ne relance pas de build.

### ADR-040 : niveaux de lecture par boutons radio et `:has()`, `autocomplete="off"`, ordre aléatoire à la demande
- **Contexte** : le choix du niveau doit marcher sans JavaScript, et l'ordre des candidats ne doit jamais suivre les sondages.
- **Décision** : le niveau est un groupe de boutons radio dont `:has(:checked)` pilote l'affichage en CSS pur, avec `autocomplete="off"` pour que le navigateur ne restaure pas un état contradictoire ; un petit script mémorise `rtp:niveau`. L'ordre par défaut est alphabétique ; l'ordre aléatoire (Fisher-Yates) n'existe que sur demande, avec JavaScript, mémorisé dans `rtp:ordre`.
- **Conséquence** : sans JavaScript, tout fonctionne sauf la mémoire du niveau et l'ordre aléatoire, annoncé comme tel.

### ADR-041 : une seule définition du statut qui fait foi (périmètre d'équité et statut affiché)
- **Contexte** : la revue de la phase 4 (WR-01, WR-02) a trouvé deux notions de « statut actuel » : le périmètre d'équité retenait le plus récent de tous les statuts, brouillons compris, alors que la page affichait le plus récent des statuts relus ou publiés. Un brouillon pouvait donc changer qui figure dans la grille tout en laissant la page dire l'inverse.
- **Décision** : en production, le statut qui fait foi est le plus récent des statuts dont `statut_relecture` vaut `relu` ou `publie` (cohérent avec ADR-036 A1 : un statut relu est montré comme un fait, sans pastille). En preview, c'est le plus récent de tous. Cette définition est la fonction `statutRetenu` de `content-core/rules/equite.ts`, utilisée par la règle d'équité REGLE-08, par le view-model (`statutAffiche` et `perimetre`) et par `cellulesAttendues` de `check-dist`. Ce n'est donc plus fail-closed sur les brouillons (ancienne hypothèse A6) : un brouillon n'oblige plus à couvrir un candidat et n'en retire aucun.
- **Conséquence** : validateur, pages et contrôle post-build ne peuvent plus diverger ; les tests Phase 2 sur les brouillons ajoutés en dernier ont été déplacés en preview (là où le brouillon compte) et complétés par leur contrepartie en production.

### ADR-042 : racine par défaut = corpus réel, fixture explicite
- **Contexte** : la phase 3 apporte le vrai contenu (59 candidats, 3 thèmes pilotes en brouillon) ; l'ADR-025 faisait de la fixture fictive la racine par défaut tant que le dépôt était vide.
- **Décision** : `DEFAULT_CONTENT_ROOT` vaut `.`. La fixture `tests/fixtures/corpus-valide` est toujours désignée explicitement (`RTP_CONTENT_ROOT` ou `--root`) dans les tests et dans les étapes « corpus fictif » de la CI, qui valide et construit les deux corpus. L'ADR-025 reste comme historique.
- **Conséquence** : `npm run validate`, `migrate`, `ids` et `build` travaillent sur le vrai contenu sans option ; un test épingle le défaut et la règle « variable vide = variable absente ».

### ADR-043 : import data.gouv par table de correspondance, instantané haché, historique de statuts en ajout seul
- **Contexte** : le jeu « statuts sourcés » est une source tierce qui change (des mises à jour sont attendues en décembre) et dont les identifiants et noms ne sont pas ceux du dépôt.
- **Décision** : une table de correspondance écrite à la main relie chaque identifiant amont à un identifiant du dépôt ; l'octet reçu est conservé dans un instantané nommé par sa date et son sha256 ; un statut qui change s'ajoute à la fin de `statuts[]`, rien d'ancien n'est modifié ; un conflit arrête tout sans écrire ; les champs `bloc`, `propositions` et `statut_detail` n'entrent jamais dans `src/content/`.
- **Conséquence** : l'import est rejouable hors ligne et sans effet de bord ; chaque fiche importée est un brouillon sans relecteur.

### ADR-044 : archivage sans Playwright, capture manuelle, binaires dans un dépôt privé, Wayback non bloquant
- **Contexte** : chaque mesure doit remonter à une source primaire archivée (cahier des charges §5), mais le dépôt public ne doit contenir ni binaires ni données personnelles, et Playwright n'est pas une dépendance du runtime.
- **Décision** : `npm run archive` récupère par `fetch` et extrait le texte (`pdftotext` pour les PDF) ; une page qui refuse les robots ou publie des données de particuliers passe par `--file` (saisie manuelle expurgée). L'extrait et son sha256 vivent dans `archives/`, les binaires dans le dépôt privé `reveleTonProg-archives` (`RTP_ARCHIVES_DIR`, `--sync-private`). Wayback corrobore sans jamais bloquer : un échec est un avertissement.
- **Conséquence** : aucune dépendance de plus ; les sources sans instantané Wayback sont listées pour relecture (Batho, Rohou à ce jour).

### ADR-045 : thèmes pilotes par couverture mesurée, marge de 2, départage Aîné, plafond de 2 mesures
- **Contexte** : le choix des trois thèmes pilotes ne doit pas dépendre d'un jugement éditorial (CONT-04), et les dix thèmes ne sont séparés que par quelques positions.
- **Décision** : la couverture est mesurée case par case dans `data/couverture-themes.yaml` ; deux thèmes à 2 candidats ou moins d'écart sont à égalité, départagés d'abord par le caractère prioritaire pour les aînés ; le « top 3 littéral » est affiché à côté. Chaque candidat a au plus 2 mesures par thème pilote, les deux premières de la source.
- **Conséquence** : le choix est recalculable (`--check-data`) et la page Méthode peut l'expliquer ; une dérogation exige raison, décideur et date.

### ADR-046 : hypothèses de phase 3 P3-A3 et P3-A4 (à ne pas confondre avec A3 et A4 de la phase 2)
- **Contexte** : le jeu data.gouv ne donne pas de date de consultation propre, et ne rattache pas toutes les personnes à un parti ou à un site de campagne.
- **Décision** : **P3-A3** — la `date_consultation` d'un statut importé est la date `verifie_le` du jeu amont (vérification faite par les éditeurs du jeu ; l'autre choix serait la date d'import). **P3-A4** — `parti` vaut `null` pour les 24 lignes sans lien de parti ni de campagne ; `parti_source` vient de `liens.parti`, à défaut de `liens.campagne`, sans jamais inférer un parti depuis la presse.
- **Conséquence** : ces deux hypothèses sont à relire par Erwan avant toute valeur `relu` ; elles figurent dans la liste de relecture du résumé du plan 03-09.

### ADR-047 : tests navigateur hors de npm test, Chromium seul, serveur gzip maison
- **Contexte** : sans JS, clavier, axe, 160 %, sans animation et 4G lente ne se prouvent que dans un navigateur ; `npm test` doit rester rapide et sans navigateur.
- **Décision** : les specs vivent dans `e2e/` (hors du glob `tests/**/*.test.ts`), lancées par `npm run e2e` qui construit ses propres dist l'une après l'autre. Chromium seul (la limitation CDP de la 4G est propre à Chromium). Un serveur statique minimal (`e2e/serveur.ts`) compresse en gzip comme Caddy, car `astro preview` ne compresse pas. Job CI `e2e` séparé du job `verifier`.
- **Conséquence** : deux outils en devDependencies (`@playwright/test`, `@axe-core/playwright`), jamais lancés en même temps que `npm test` en local (cache `.astro` partagé).

### ADR-048 : pages institutionnelles générées depuis la configuration du validateur
- **Contexte** : la page Méthode doit décrire ce que le validateur applique réellement (mots interdits, seuils, profil 4G), sans recopier ces valeurs à la main.
- **Décision** : les pages lisent la configuration du validateur et `scripts/lib/couverture.ts` directement (import d'un module de script depuis une page, assumé : une seule source de vérité plutôt qu'une copie qui dérive).
- **Conséquence** : modifier un seuil modifie la page au prochain build ; un test échoue si la page et la configuration divergent.

### ADR-049 : hébergeur prévu ou actif, garde de déploiement
- **Contexte** : la page Mentions légales ne doit pas affirmer qu'un hébergeur héberge un site qui n'est pas encore en ligne.
- **Décision** : `config/hebergeur.yml` porte un `statut` (`prevu` ou `actif`). `prevu` produit une formulation honnête ; un build avec `RTP_DEPLOIEMENT=1` échoue tant que le statut n'est pas `actif`.
- **Conséquence** : le passage à `actif` est un geste explicite du commit de déploiement, après communication de l'identité de l'éditeur à l'hébergeur (RUNBOOK, lot 3).
- **Note de la phase 9** : `actif` conditionne aussi, dans les Mentions légales, la phrase d'identité transmise à l'hébergeur et la phrase sur la sortie d'erreur du conteneur (chiffres lus dans `src/lib/journal-acces.ts`, liés par un test à `deploy/compose/docker-compose.override.yml`) ; `prevu` ne les affiche pas (plan 09-04, ADR-062).

### ADR-050 : écart du jeu de données : annonce dans un fichier de données, comptes calculés depuis l’instantané haché
- **Contexte** : le jeu data.gouv annonce un nombre de personnalités différent de celui effectivement importé ; l'écart doit être visible sans être minimisé.
- **Décision** : l'écart annoncé est consigné dans un fichier de données versionné, et tous les comptes affichés sont calculés depuis l'instantané haché de l'import, jamais saisis à la main.
- **Conséquence** : le site ne peut pas afficher un compte que l'instantané ne produit pas ; changer d'instantané change les comptes et le hash.

### ADR-051 : URL de test = artefact CI de la build preview, aucun hébergement avant le Lot 3
- **Contexte** : le Lot 2 exige une URL de test, mais aucun nom de domaine ni hébergement n'est prévu avant le Lot 3.
- **Décision** : le job `verifier` téléverse `dist-preview` (déjà contrôlé `noindex` et `robots.txt`) comme artefact `site-preview`, conservé 14 jours, servi en local avec `e2e/serveur.ts`. Action `upload-artifact` épinglée par SHA, droits `contents: read`.
- **Conséquence** : rien n'est exposé publiquement ; l'accès suit la visibilité du dépôt ; l'artefact expire et doit être régénéré.
- **Note du 2026-11-07 (Phase 7)** : le dépôt est public depuis le 2026-11-04. Les brouillons de `src/content/` et l'artefact `site-preview` (téléchargeable par toute personne connectée à GitHub) sont donc lisibles par tout le monde : « rien n'est exposé » ne vaut plus que pour l'hébergement. La build preview reste `noindex` et n'est jamais déployée ; la Phase 8 vérifie qu'aucun fichier de la build preview n'arrive dans le déploiement.

### ADR-052 : test croisé simulé : banc journalisé, scénario écrit avant les résultats
- **Contexte** : les relectures par des lecteurs d'âges différents ne peuvent pas être menées avant le Lot 3, mais la lisibilité doit être éprouvée.
- **Décision** : un lecteur simulé (`npm run audit:lire`) lit le site construit en texte brut sous un identifiant de persona et journalise chaque lecture (horodatage, chemin, niveau, empreinte) ; le scénario et les critères sont écrits avant d'observer les résultats. Il ne remplace pas un test avec de vraies personnes.
- **Conséquence** : le résultat est présenté comme une simulation, jamais comme une validation d'usage.

### ADR-053 : domaine déclaré une seule fois dans config/site.yml : site, canonique, sitemap, robots et bloc Caddy rendus
- **Contexte** : le nom de domaine n'est pas encore acheté. Le jour où il l'est, il doit changer à un seul endroit, sans URL oubliée dans une page, un fichier du serveur ou un test.
- **Décision** : le champ `domaine` de `config/site.yml` (valeur provisoire en `.invalid`) est lu par un lecteur strict (nom d'hôte en minuscules, au moins deux labels, pas de `www.`, pas de schéma ni de port). Il donne `site` dans `astro.config.mjs`, un `<link rel="canonical">` par page et `sitemap.xml` en production seulement (aucun des deux en preview), et la ligne `Sitemap:` de `robots.txt` en production. `node scripts/render-caddy.ts` rend `deploy/caddy/site.caddy` depuis le même champ, et un test de dérive de `npm test` compare le fichier commité à un rendu neuf. Le test `tests/repo/hote-en-dur.test.ts` refuse le nom d'hôte (et ses sous-domaines) dans tout fichier suivi hors de `config/site.yml` et des exclusions documentées. `check-dist` contrôle canonique, sitemap et robots (`CANONIQUE_ABSENT`, `CANONIQUE_INCORRECT`, `SITEMAP_INCOHERENT`, `ROBOTS_SANS_SITEMAP`) et signale `DOMAINE_PROVISOIRE`. Avec `RTP_DEPLOIEMENT=1`, le build échoue sur un domaine ou un contact provisoire, avec une seule erreur qui nomme les deux : « config/site.yml : domaine provisoire (TLD réservé : .invalid, .test, .example, .localhost) refusé quand RTP_DEPLOIEMENT=1 : renseigner le vrai domaine avant de déployer ; contact provisoire (TLD réservé…) refusé… ». Tous les TLD réservés (RFC 2606, RFC 6761) comptent comme provisoires, pas seulement `.invalid` (IN-04 de la revue de la phase 7). Sans la variable, un seul avertissement nomme les valeurs provisoires.
- **Conséquence** : changer de domaine = modifier `config/site.yml`, relancer `node scripts/render-caddy.ts`, lancer `npm test`, commiter, puis appliquer le bloc en Phase 8 (RUNBOOK, « Changer de domaine »). Aucune dépendance ajoutée (pas de `@astrojs/sitemap`).

### ADR-054 : déploiement par versions et lien symbolique, retour arrière par bascule, jamais de git revert pour le contenu
- **Contexte** : le site est servi par le Caddy partagé du VPS. Un déploiement ne doit jamais laisser un état à moitié copié, un retour arrière doit prendre moins de 2 minutes (HEB-11), et `ids.lock` est en ajout seul (ADR-031) : un `git revert` d'un commit de contenu retirerait des identifiants du verrou (CI en échec) ou republierait un ancien état éditorial sans relecture.
- **Décision** : chaque build arrive par rsync sans suppression dans `incoming/<cible>/<sha>/` (rrsync `-wo -no-del -munge`, client `rsync -rt` sans `-l`), puis le verbe `activer` refuse tout envoi qui contient autre chose que des fichiers ordinaires et des dossiers (lien symbolique, fichier spécial, lien physique multiple : Caddy suivrait un lien dans son propre conteneur, revue de code CR-01), vérifie `index.html` et le commit de `version.json`, la range dans `releases/<sha>/` (commit complet) et bascule le lien relatif `current` par `ln -s releases/<sha> .current.tmp` puis `mv -T .current.tmp current` (un renommage, atomique ; `ln -sfn` ne l'est pas). Le lien est relatif pour se résoudre aussi dans le montage du conteneur Caddy. `.historique` est en ajout seul ; `retour` rebascule sur la version précédente ou sur un commit encore présent ; la rotation garde 5 versions plus la courante et la précédente. Tout passe par une seule commande forcée (`ops/commande-deploiement.sh`, verbes `rsync`, `activer`, `retour`, `etat`, sous verrou `flock`), seule commande de la clé `deploy`. Un contenu fautif se retire par bascule (`rollback.yml`) ou par un nouveau commit qui le corrige (mesure en `brouillon`), jamais par `git revert`.
- **Conséquences** : la bascule prend moins d'une demi-seconde côté serveur (288 ms et 329 ms en boucle locale, 08-10). Un retour arrière ne change pas `main` : le déploiement suivant remet la tête de `main`, qu'il faut donc corriger avant de redéployer. Au plus sept versions restent disponibles pour un retour à un commit précis.

### ADR-055 : job deploy dans ci.yml derrière l'Environment production, build refaite, cible choisie par DEPLOY_CIBLE
- **Contexte** : ne livrer que ce que la CI a vérifié, avec l'approbation d'Erwan, sans exposer la clé à une pull request ni déployer la build preview (D-08, D-11). L'hôte technique doit éprouver la chaîne avant que le domaine, le contact et l'hébergeur soient définitifs, alors que `RTP_DEPLOIEMENT=1` refuse chacun d'eux tant qu'il est provisoire.
- **Décision** : jobs `gel` et `deploy` à la fin de `.github/workflows/ci.yml`. `deploy` a `needs: [verifier, e2e, secrets, changements, gel, construire]`, `environment: production` (Erwan seul relecteur, « prevent self-review » désactivé, branche `main` seulement) et la concurrence `deploy-production` sans annulation. Il rejoue la garde de gel en première étape, après l'approbation (révision du 2026-11-10, revue de code CR-02 : le job `gel` s'évalue avant l'attente de l'Environment, qui peut durer 30 jours). Il refuse une approbation périmée (commit qui n'est plus la tête de `main`, sauf tête qui en descend et ne change que des chemins hors site, révision du 2026-11-10), déploie la build du job `construire` (révision du 2026-11-10, revue de code WR-04 : build et `check-dist` depuis le commit du run dans un job sans secret ni Environment, `npm ci --ignore-scripts`, artefact `site-deploiement-<tentative>` dont `deploy` vérifie l'empreinte de l'arbre, la cible et le commit de `version.json` ; le job qui reçoit la clé SSH n'exécute ni npm ni code de dépendance), envoie, active, contrôle `etat`, fait un test de fumée HTTPS et revient en arrière seul si une étape échoue après l'activation, vers la version exacte notée par `etat` juste avant `activer` (rien si ce run n'a pas changé `current`, jamais pour un retrait d'urgence ; revue de code WR-01). Ni `pull_request_target` ni `RTP_MODE` dans le job. La variable de dépôt `DEPLOY_CIBLE` choisit la cible ; absente, les deux jobs sont sautés. Le job `changements` (`ops/site-touche.sh`, liste `CHEMINS_HORS_SITE` définie une fois dans `ci.yml`) fait sauter `gel` et `deploy` pour un push qui ne touche que la documentation, la planification, les tests, l'outillage ou les workflows ; `gh workflow run ci.yml --ref main -f deployer=true` force un déploiement. Cible `production` : build sous `RTP_DEPLOIEMENT=1`, donc toutes les gardes de déploiement public. Cible `essai` (D-07 révisée) : build de production sans `RTP_DEPLOIEMENT`, sur un hôte privé sous `basic_auth` et non indexé ; la garde reste entière pour la production et aucune garde nouvelle n'est inventée (pas de `SITE_VIDE`). `rollback.yml` partage l'Environment mais a son propre groupe de concurrence, `retour-production`, jamais annulé (révision du 2026-11-10, revue de code WR-02) : partager `deploy-production` exposait un retour en attente à l'annulation silencieuse par un push (un seul job en attente par groupe). Le verrou `flock` de la commande forcée sérialise les verbes sur le serveur, et le retour automatique de `deploy` ne rebascule que si `current` pointe encore le commit qu'il a activé, donc ne défait jamais un retour manuel. La question A6 de 08-13 (un run en attente retient-il le groupe ?) ne concerne plus les retours.
- **Conséquences** : chaque mise en ligne coûte une approbation, et un run en attente doit être tranché (il retient le groupe `deploy-production` des déploiements, pas celui des retours). La version servie est celle du commit : `version.json` porte `GITHUB_SHA`, contrôlé par `check-dist` puis par le test de fumée. La sonde a son propre Environment `sonde`, sans relecteur (ADR-058).

### ADR-056 : CSS et scripts dans la page, CSP à empreintes (remplace l'ADR-037)
- **Contexte** : sur la connexion « Slow 4G », chaque fichier externe coûte un aller-retour. La mesure de la Phase 7 sur `/themes/sante/` passe de 1257 ms à environ 730 ms quand la feuille de style et les deux scripts sont dans la page. Le refus de `unsafe-inline` de l'ADR-037 doit rester vrai.
- **Décision** : `build.inlineStylesheets: 'always'` et `assetsInlineLimit: 0` ; les scripts `src/scripts/ordre.js` et `niveau.js` sont importés en `?raw` et écrits par `<script is:inline set:html>` aux mêmes places qu'avant (script d'ordre en tête de `<head>`, script de niveau juste après `</fieldset>`), bloquants. `security.csp` d'Astro écrit une meta CSP par page ; `scriptDirective.hashes` reçoit les empreintes sha256 calculées sur les fichiers sources par `src/lib/csp-empreintes.ts`, seul calcul d'empreinte du dépôt. `check-dist` remplace l'interdit du code en ligne par une règle d'identité et d'empreinte : un script en ligne doit être identique octet pour octet à un fichier de `src/scripts/` (`SCRIPT_EN_LIGNE` sinon), son empreinte doit figurer dans la directive effective (`SCRIPT_SANS_EMPREINTE`), celle de chaque `<style>` aussi (`STYLE_SANS_EMPREINTE`), la meta doit exister une fois dans `<head>` (`CSP_ABSENTE`) et chaque jeton de chaque directive est `'self'`, `'none'` ou une empreinte sha256 (`CSP_TROP_PERMISSIVE` sinon : aucun `unsafe-*`, joker ni schéma). Astro ajoute 5 empreintes de directives d'îlots : `check-dist` exige l'inclusion des empreintes de la page, jamais l'égalité.
- **Limite** : Astro place la meta en fin de `<head>`, après le script d'ordre. Une CSP en meta ne s'applique qu'aux éléments qui la suivent, donc la meta ne protège pas ce premier script. C'est l'en-tête `Content-Security-Policy` de `deploy/caddy/site.caddy` (les deux empreintes, `frame-ancestors 'none'`, sans `default-src` pour ne pas bloquer le `<style>` haché de la meta) qui le couvre dès le premier octet, une fois le bloc appliqué en Phase 8. Jusque-là, aucun serveur n'envoie cet en-tête.
- **Alternatives** : la variante d'exécution `Astro.csp.insertScriptHash`, page par page, donnerait le moindre privilège (la page sans sélecteur n'aurait pas l'empreinte du script de niveau) ; gardée en réserve. Le repli « option B » (CSP en en-tête seulement) n'a pas été nécessaire.
- **Tests** : `bypassCSP: true` dans `playwright.config.ts` (texte.spec injecte des styles), `bypassCSP: false` dans `e2e/csp.spec.ts` et `e2e/csp-sans-js.spec.ts`, qui exigent zéro violation sur chaque page avec et sans JavaScript. Le projet `parcours` (`channel: 'chromium'`, bfcache actif) prouve le retour arrière restauré du bfcache.
- **Conséquence** : une requête de moins par page, pas de dossier `/_astro/`, budgets publiés inchangés. Modifier un fichier de `src/scripts/` change son empreinte : redémarrer `astro dev`, relancer `node scripts/render-caddy.ts` et commiter le bloc (le test de dérive échoue sinon).

### ADR-057 : configuration Caddy appliquée hors CI, blocs générés, validés puis rechargés
- **Contexte** : le Caddy du VPS sert d'autres sites depuis un seul Caddyfile monté (sans `import` à l'origine). Une erreur de configuration les coupe tous, et la CI ne doit avoir aucun droit sur la configuration du serveur.
- **Décision** : la CI ne livre que des fichiers statiques. La configuration Caddy s'applique à la main, par Erwan ou par la session principale avec son accord, une écriture approuvée à la fois (D-01). Les blocs sont générés (`node scripts/render-caddy.ts`, test de dérive) et installés dans `sites.d/`, importé par une seule ligne ajoutée sur place à la fin du Caddyfile (`import /etc/caddy/sites.d/*.caddy`, inode inchangé). Montages, variables d'empreinte et plafond des journaux du conteneur passent par `docker-compose.override.yml`, posé à côté du fichier de composition d'origine qui reste intact ; le conteneur a été recréé une seule fois (2026-11-09). Ordre de toute modification : `ops/valider-caddy.sh` (conteneur jetable de la même image, sans réseau, avec et sans variables), puis `caddy validate` et `caddy reload` dans le conteneur, jamais de redémarrage ; instantané HTTP de chaque site avant et après (`ops/verifier-sites.sh`). Aucune règle de cache long : la clause de HEB-08 sur les fichiers hachés est vide depuis l'intégration du CSS et des scripts dans la page (ADR-056), et `check-dist` la garde par `TYPE_FICHIER_INATTENDU`.
- **Conséquences** : aucun droit root ni secret serveur dans GitHub. Changer de domaine ou d'en-têtes revient à régénérer, commiter et appliquer par la procédure du RUNBOOK (« Bloc Caddy (Phase 8) »). Un fichier CSS, JS ou une police séparés exigeraient d'abord une règle de cache dans le rendu, puis l'extension dans `check-dist`.

### ADR-058 : supervision externe par Healthchecks.io et Telegram, sauvegarde de la configuration et test de restauration mensuel
- **Contexte** : le VPS est une machine partagée de 4 Go. Erwan doit être prévenu par Telegram d'une panne de la machine, de Caddy ou du contenu, d'un disque presque plein et d'un certificat qui expire (OPS-01, OPS-02). La configuration propre au site sur le serveur doit se reconstruire, et la preuve doit en être faite chaque mois (OPS-03, règle d'hygiène 6).
- **Décision** : Healthchecks (compte d'Erwan) reçoit des pings et alerte par l'intégration Telegram native ; il ne sonde rien. Deux sources : la sonde externe `.github/workflows/sonde.yml`, planifiée toutes les 10 minutes dans l'Environment `sonde`, qui ne pingue qu'en cas de succès (période 10 min, grâce 20 min, donc environ trois échecs avant l'alerte) ; et le battement du VPS `rtp-battement` (cron root toutes les 5 minutes), qui nourrit `vps-battement` (machine, conteneur, contenu), `vps-disque-85`, `vps-disque-92` et `vps-certificat` (moins de 14 jours). Aucune sonde hébergée sur la machine : elle tomberait avec ce qu'elle surveille et prendrait de la mémoire au Caddy partagé. Sauvegarde : le contenu est dans Git et les certificats se redemandent, donc seuls les petits fichiers du site sur le serveur sont archivés chaque jour par `rtp-sauvegarder` (Caddyfile, composition et surcharge, `.env`, `sites.d/`, cron, `/etc/rtp/`, clé autorisée, scripts, clés d'hôte publiques, historiques), root 0600, 6 archives gardées, tirées sur le Mac (le serveur ne détient aucun identifiant sortant) ; les deux fichiers secrets sont aussi dans Vaultwarden. `rtp-tester-restauration`, le 1er du mois, restaure la dernière archive sur une copie jetable, vérifie les hachages, passe l'installateur en vérification et Caddy en validation, puis pingue `restauration-mensuelle`. restic n'est pas retenu pour quelques kilo-octets.
- **Conséquences** : la supervision dépend de deux services externes (Healthchecks.io, GitHub). La planification GitHub peut glisser de quelques minutes et s'arrête après 60 jours sans activité dans le dépôt : le contrôle `sonde-externe` le signale comme une panne. Les adresses de ping sont des secrets. La réponse sur les sauvegardes automatiques Hetzner est notée par 08-11.

### ADR-059 : outil de relecture local, écriture par positions, registre hors de src/content, deux temps relu puis publie
- **Contexte** : chaque mesure du thème d'ouverture doit être relue par Erwan avant d'être publiée (PUB-01), sans qu'un outil ne touche au texte ni ne reformate les fichiers : une réécriture complète d'un YAML changerait des lignes que personne n'a relues (D-04).
- **Décision** : `npm run relecture` (commandes `liste`, `marquer`, `note`, `servir`, `publier`, `retirer`) est un outil local, jamais déployé et jamais référencé par `src/` ni par Astro (test `tests/repo/relecture-hors-site.test.ts`). Il écrit seulement une liste fermée de clés (`statut_relecture`, `relecteur`, `date_relecture` ; `verifie_le`, `verifie_par`, et pour un retrait `etat` et `sources_consultees` de la case), par insertion de texte aux positions des nœuds du document (`node.range` de la bibliothèque `yaml`), jamais par re-sérialisation. Après chaque écriture, un contrôle compare le contenu sans les clés nommées et borne le différentiel de lignes, puis la validation de production tourne sur tout le corpus ; sur échec, les octets d'origine reviennent (lot tout ou rien). Le registre vit hors de `src/content` : `relecture/journal.jsonl` (empreinte sha256 du texte relu, d'où l'état « à revoir » quand le texte change) et `relecture/notes.jsonl`, en ajout seul. Deux temps : `relu` par Erwan, cible par cible (`marquer`), puis `publie` pour le thème entier (`publier`), quand tout le périmètre est relu ; `retirer` fait le chemin inverse en mettant à jour la case de couverture dans la même opération, ou repasse le thème à brouillon. La page `servir` écoute sur 127.0.0.1, refuse hôte et origine étrangers et exige un jeton par lancement.
- **Conséquence** : aucune dépendance ajoutée. Une correction de texte reste une modification manuelle du YAML, relue en pull request, puis une nouvelle relecture de la cible. Le registre est public avec le dépôt : une note ne contient aucune donnée personnelle. Le RUNBOOK décrit « Relire un thème », « Publier un thème » et « Retrait d'urgence d'une mesure (moins d'une heure) ».
- **Amendement du 2026-12-11 (ADR-069)** : une mesure peut aussi passer à `relu` par les deux agents de l'automate (même fonction `marquer`, relecteur « deux agents d'IA Claude »), et un thème à `publie` par l'automate (même fonction `publier`), dans les conditions strictes de l'ADR-067.

### ADR-060 : liste blanche de publication lue à la racine du contenu, sévérités asymétriques, filtre des personnes sans statut relu
- **Contexte** : un thème marqué `publie` ne doit pas devenir public sans une décision d'ouverture explicite (D-07), et les 22 personnes du jeu de données qui ne sont ni déclarées ni relues ne doivent pas apparaître en production (D-06, décision « 2a »).
- **Décision** : `config/publication.yml` (clé `themes_ouverts`) est lue depuis la racine du contenu par un lecteur strict (fichier absent égal liste vide, sans mémo). La règle REGLE-13 porte quatre codes : `PUBLICATION_THEME_NON_OUVERT` (thème `publie` hors liste : erreur en production), `PUBLICATION_THEME_OUVERT_NON_PUBLIE` (avertissement), `PUBLICATION_THEME_INCONNU` et `PUBLICATION_LISTE_INVALIDE` (erreurs). Les sévérités sont asymétriques : le sens dangereux bloque, le sens sûr avertit seulement, pour qu'un retrait d'urgence se déploie toujours. La défense est en profondeur, avec la même définition d'un thème ouvert (`estOuvert`) : le validateur, le view-model (`construireCorpus` reçoit la liste) et `check-dist` (`THEME_HORS_LISTE_BLANCHE`, `THEME_OUVERT_ABSENT`, `PUBLICATION_VIDE`). La liste ne fait que restreindre ce que `publie` montre. Le filtre des personnes suit la même définition du statut qui fait foi que l'ADR-041 : en production, une personne sans statut `relu` ou `publie` est écartée avant l'attribution des rangs (page, ligne de l'index, entrée du sitemap, lien) ; `check-dist` refuse un dist qui en expose une (`CANDIDAT_NON_RELU_EN_PRODUCTION`). La prévisualisation montre tout le monde.
- **Conséquence** : ouvrir un thème est une ligne d'un commit dédié relu par Erwan, que l'outil de relecture ne fait jamais. Le périmètre d'équité ne change pas, puisque les personnes écartées étaient déjà hors périmètre. Le site dit combien de personnes attendent la relecture de leur statut.
- **Amendement du 2026-12-11 (ADR-069)** : l'automate ajoute lui-même la ligne de `themes_ouverts` d'un thème entièrement relu, dans un commit `publication(theme): <id>` ; l'outil de relecture ne le fait toujours jamais.

### ADR-061 : exception Wayback motivée et adoption d'un instantané existant
- **Contexte** : PUB-04 exige, pour une source citée par une mesure publiée, une copie Wayback Machine. Trois pages de Delphine Batho avaient changé d'adresse (anciennes adresses en 404) alors qu'un instantané de la nouvelle adresse existait déjà ; la page de la source de Rohou publie en pied de page des données personnelles de particuliers.
- **Décision** : le champ `archive.wayback_exception` (`motif`, `decide_par`, `decide_le`) est exclusif de `wayback_url` (`if`/`then` avec `wayback_url: false`, car `dependentSchemas` rend toutes les clés « inconnues » sous `unevaluatedProperties`) et ne monte pas la version du schéma. `ARCHIVE_WAYBACK_ABSENTE` accepte l'exception d'une source citée par une mesure publiée. La liste des exceptions du corpus réel est épinglée par un test : en ajouter une exige de la déclarer à la main. `npm run archive -- --wayback-adopter <id> --instantane <horodatage> [--nouvelle-url <url>]` lit un instantané existant sans rien soumettre et ne l'adopte que si chaque paragraphe de l'extrait archivé s'y retrouve ; l'extrait, son sha256 et les dates ne changent pas.
- **Conséquence** : le motif de l'exception n'est affiché sur aucune page. Un futur `--refresh` d'une source dont le site refuse l'agent de l'outil (HTTP 403) demande `--file`. Une source portant une exception n'est jamais soumise ni adoptée.

### ADR-062 : éditeur non professionnel (régime II), note de risques signée à la place d'un juriste avant l'ouverture, bascule vers une domiciliation
- **Contexte** : le site ouvre sans juriste (D-03). La recherche du 2026-11-10 a établi que le régime de l'éditeur identifié (I) impose de publier un domicile et un téléphone, ce qui n'est pas retenu pour l'instant (D-02, révisée).
- **Décision** : régime de l'éditeur non professionnel (LCEN, art. 1-1 II) : les Mentions légales nomment l'hébergeur ; l'identité d'Erwan est transmise à l'hébergeur (Hetzner) avant l'ouverture (preuve datée conservée hors du dépôt, déclarée le 2026-11-10) ; le contact public est `contact@` du domaine. La note de risques `docs/RISQUES-JURIDIQUES.md` (R1 à R9) remplace la relecture par un juriste : Erwan l'a signée le 2026-11-11 avec la mention « risque accepté ». Une relecture par un juriste est prévue après l'ouverture, en commençant par R1. Bascule prévue vers une domiciliation (régime I avec une adresse de domiciliation et un numéro dédié) si l'audience devient notable ou reprise par la presse, si le site touche un revenu (don, partenariat, publicité), ou s'il se lie à l'activité de freelance d'Erwan ; la bascule ne vaut que pour l'avenir.
- **Conséquence** : aucune adresse postale n'est publiée ; les demandes de droit de réponse arrivent par courriel et les réponses partent de la boîte personnelle d'Erwan (limite acceptée par la signature). Les phrases des Mentions légales qui supposent un serveur en service (identité de l'hébergeur, journal d'accès, sortie d'erreur du conteneur) ne s'affichent qu'avec `statut: actif` (ADR-049).

### ADR-063 : CI et déploiement depuis le Mac, reçu de CI, build sous bac à sable, clé du Mac à phrase de passe
- **Contexte** : le 2026-11-18, Erwan a demandé de ne plus dépendre de GitHub Actions pour déployer et de monter la CI sur son Mac. Fait établi le même jour : le dépôt est public, ses workflows tournent sur les machines standard de GitHub, leurs minutes sont gratuites et les runs du jour avaient réussi. Erwan a choisi le script local en connaissance de cause. Sur GitHub, la build (code des dépendances npm) et la clé SSH vivent sur deux machines et l'approbation de l'Environment `production` sépare l'intention du geste (ADR-054, ADR-055, revue WR-04) ; sur le Mac, tout tourne sous le même utilisateur Unix.
- **Décision** : deux commandes npm, sans dépendance ajoutée. `npm run ci:local` rejoue les étapes des jobs `verifier`, `secrets` et `e2e` de `ci.yml` (un test de parité compare le catalogue aux étapes de `ci.yml`) et écrit un reçu daté `~/.cache/rtp/ci/<commit>.json`, valable seulement pour un arbre propre, complet et avec gitleaks exécuté. `npm run deploy:local` (sous-commandes `etat` et `retour`) rejoue les gardes du job `deploy` : garde de gel au départ et après la confirmation (CR-02), HEAD égal à `origin/main` après `git fetch`, reçu vert du commit (sans reçu : refus, `ci:local` n'est jamais lancé par `deploy:local`), classement `ops/site-touche.sh` (sinon `--forcer`), empreinte de la build et absence de lien (CR-01), version d'avant notée et retour automatique (WR-01, IN-07), verrou local commun au déploiement et au retour (WR-02). La build se fait dans un worktree temporaire du commit, sous `sandbox-exec` : écriture interdite hors du worktree, d'un dossier temporaire propre à la build et d'un cache npm propre à ces builds (jamais `~/.npm`, revue de la phase 9.2, CR-03), lecture interdite des secrets, de `~/.config/rtp`, `~/.ssh`, `~/.config/gh` et du dossier des agents ssh, connexion interdite à tout socket Unix hors du résolveur DNS, chaque étape dans sa propre session dont le groupe de processus est tué à la fin ; `dist/` est ensuite copié dans un dossier privé que le profil ne laisse pas écrire, le worktree est retiré, et l'empreinte, les contrôles et l'envoi portent sur cette copie (revue de la phase 9.2, CR-02) ; un instantané (exécutables d'envoi, `.git/config`, `.git/hooks`, fichiers de configuration) est comparé après la build et après la confirmation, et l'agent ssh ne démarre qu'après la build. Limite : le bac à sable et l'instantané réduisent ce qu'un code de dépendance peut faire sous le même utilisateur, ils ne valent pas deux machines. Clé dédiée au Mac, ed25519, créée par Erwan dans son terminal avec une phrase de passe ; une clé sans phrase de passe est refusée par toute sous-commande qui contacte le serveur. La clé n'est chargée dans l'agent de la commande que le temps des échanges avec le serveur : retirée pendant l'écran de confirmation, rechargée (phrase de passe tapée de nouveau) après la phrase tapée, et exigée avec 12 minutes devant elle avant `activer`, pour que la vérification et le retour automatique l'aient (revue de la phase 9.2, CR-04 : une confirmation tapée plus d'une heure après la phrase de passe a fait échouer un envoi en « Permission denied (publickey) »). Sur le serveur, elle est derrière la même commande forcée que la clé de GitHub : l'étape `utilisateur` de `ops/installer-serveur.sh` accepte deux lignes au plus, chacune avec le préfixe `restrict,command=` exact, sans clé en double. Avant tout envoi, une phrase tapée sur le terminal (`deployer en production <sha7>`) remplace le bouton d'approbation ; aucune option ne la contourne. La barrière réelle est la phrase de passe de la clé, que seul Erwan tape. La phrase de confirmation tapée protège contre l'erreur, pas contre un attaquant : tout code lancé sous l'utilisateur d'Erwan peut appeler la bibliothèque ou simuler un terminal. Pour un envoi réel, rsync 3 de Homebrew est obligatoire (openrsync refuse les options de la CI et n'a pas été essayé contre `rrsync`). La répétition à blanc (`--dry-run`) ne contacte jamais le serveur ; aucun agent ne contacte le serveur par ce chemin, pas même pour `etat`.
- **Conséquence** : les workflows GitHub ne sont pas modifiés ; leur mise en sommeil reste une décision séparée d'Erwan (D-11). Les deux chemins coexistent, sérialisés par le verrou du serveur ; un run GitHub en attente après un déploiement local est rejeté. Limites connues : `sandbox-exec` est déprécié par Apple ; un processus tué par `kill -9` peut laisser un worktree dans le dossier temporaire (un Ctrl-C, SIGTERM ou SIGHUP avant l'activation nettoie tout, revue de la phase 9.2, WR-05) ; un reçu partiel écrase le reçu complet du même commit ; gitleaks et rsync 3 sont installés par Erwan ; les tests du bac à sable sont sautés sous Linux. Le reçu de CI est falsifiable par un code local : il n'autorise rien à lui seul. `ci:local` fait tourner les dépendances npm sans aucun cloisonnement, sous l'utilisateur d'Erwan : c'est pourquoi `deploy:local` ne le lance plus (revue de la phase 9.2, CR-01), mais un processus laissé par `ci:local`, ou tout autre code local resté actif, peut utiliser la clé pendant qu'elle est chargée ; la phrase de passe protège la clé au repos, pas une clé déjà chargée. Le bac à sable protège les secrets du déploiement, pas tous les secrets de l'utilisateur (IN-02). Procédures : RUNBOOK, « CI et déploiement depuis le Mac ».

### ADR-064 : veille des candidatures sur le Mac, la veille détecte et Erwan décide
- **Contexte** : le 2026-11-20, Erwan a demandé une veille (« watchdog ») qui sorte les candidats qui se désistent, au profit d'un autre ou non, et ajoute ceux qui entrent dans la course. Faits établis le même jour : le jeu data.gouv change d'octets sans changer `mise_a_jour` ; un désistement amont d'une personne dont la ligne de `correspondances.yaml` n'a pas de motif faisait échouer la répétition à blanc ; le schéma ne nomme pas la candidature soutenue lors d'un ralliement ; le site retire déjà du périmètre d'équité une personne dont le statut `renonce` est relu. Règle du projet : aucun outil ni agent ne décide sur une personne.
- **Décision** : `npm run veille`, lancée par `launchd` sur le Mac d'Erwan à 8 h et 19 h (agent utilisateur `fr.reveletonprog.veille`), dans un worktree détaché qui lui est propre, aligné sur `origin/main` ; source unique, le jeu data.gouv ; dédoublonnage sur l'empreinte SHA-256 ; rapport daté et état hors dépôt (`~/.cache/rtp/veille`) ; classement en sorties, entrées, retours, autres changements et décisions à prendre, calculé depuis l'entrée du rapport d'import (`--format json`) et le périmètre de `rules/equite.ts` ; alerte macOS et Telegram (bot dédié, secrets dans le Trousseau) seulement s'il y a quelque chose à décider ou à relire, aucun nom dans le message ; ping Healthchecks de succès ou de panne de la veille elle-même. Un désistement sans motif décidé est listé au lieu d'arrêter la répétition à blanc ; l'import réel le refuse toujours. Les décisions sur une personne passent par `decider`, qui lit le terminal de contrôle et refuse sans lui ; `preparer` monte la branche d'import locale (refus pendant les gels), commite décisions puis import, et s'arrête : aucun push, aucune pull request ouverte ni fusionnée par l'outil. Un ralliement se traduit par le motif `ralliement`, sans nommer la candidature soutenue. Les tests qui figeaient les comptes de l'instantané les recalculent.
- **Conséquence** : la veille ne remplace ni la relecture ni la procédure d'import de décembre ; elle prépare. Limites : un Mac éteint ne veille pas (Healthchecks le signale après 2 jours) ; l'exigence de terminal protège contre l'erreur et l'automatisation, pas contre un code lancé sous l'utilisateur d'Erwan qui simulerait un terminal (même limite que la phrase tapée d'ADR-063) ; le lanceur exécute le code d'`origin/main`, que seul Erwan fusionne ; le texte amont non relu (`statut_detail`) reste dans le rapport local. Le Conseil constitutionnel (parrainages, liste officielle) est une seconde source à ajouter dans une phase ultérieure, avant fin février 2027. Procédures : RUNBOOK, « Veille des candidatures ».

### ADR-065 : mise à jour autonome des statuts (niveau 2), agents sans outil, clé automatique restreinte
- **Contexte** : le 2026-11-24 puis le 2026-11-26, Erwan a demandé que les mises à jour de statuts de personnes ne dépendent plus de quatre gestes manuels (décider, préparer, relire, publier). Exemple : un désistement de Teddy Riner est resté du 9 au 26 novembre sans être publié. Règle maintenue : les textes de mesures ne sont jamais touchés, et aucun agent ne décide d'une identité.
- **Décision** : D-01, publication sans relecture humaine préalable si tous les contrôles passent. D-02, identité décidée par des règles fixes, un cas ambigu s'arrête avec une alerte. D-03, deux agents `claude -p` lancés avec `--tools ""` (aucun outil, aucune session), la citation étant retrouvée par le code dans la source. D-04, clé de déploiement automatique distincte, restreinte côté serveur par `--auto`. Mécanique : sous-commande `veille auto` dans le même lanceur launchd ; worktree dédié `~/.cache/rtp/veille/auto` ; écriture par gabarits puis garde de périmètre ; `ci:local` complet puis push en avance rapide sur `main`, sans pull request, parce qu'une fusion change le SHA du reçu ; `deploy:auto` distinct de `deploy:local` ; marqueur de capacité `# rtp-capacite: auto-v1` du script serveur vérifié par l'installateur, et sonde `restreint=oui` à chaque passage ; retenue du 10 décembre 2026 au 15 décembre 2026 ; livré désactivé (marqueur `auto-actif` créé en dernier, après des passages à blanc).
- **Conséquence** : risque résiduel accepté : la clé automatique n'a pas de phrase de passe, elle permet d'activer un envoi arbitraire en production ; elle est limitée par `--auto` côté serveur (production seulement, `activer` limité au dernier envoi noté par le serveur, `retour` limité à la version précédente) et ce risque est détecté par l'alerte émise à chaque publication. La CI GitHub devient un contrôle a posteriori pour ces publications. Écarts connus : nom de tri de Lagarde, type de source de Retailleau. Frontière de confiance : l'automate exécute le code de `origin/main` avec la clé automatique, la configuration de l'agent et le moyen de push à portée ; tout commit sur `main` est donc du code de confiance. Mesures en place : une seule personne pousse sur `main`, clé restreinte par `--auto`, push en avance rapide sans forçage, agents sans outil, alerte à chaque publication, interrupteur d'arrêt ; risque accepté, protection de `main` côté GitHub à envisager. La mise en service est faite par la session principale avec l'accord d'Erwan. Procédures : RUNBOOK, « Mise à jour autonome des statuts ».
- **Amendement du 2026-12-01** : décision d'Erwan, « Ça ne me va pas. Les décisions de désistement ou d'entrée en campagne devraient provoquer une mise à jour automatique de la base de données du site. » Une entrée ou un désistement n'arrête plus l'automate : motif d'un désistement par les deux agents s'ils s'accordent (citation retrouvée, motif cohérent avec l'historique relu), sinon défaut fixe (`retrait` si le dernier statut relu est `declare` ou `primaire`, `non_candidat` sinon) ; statut non confirmé ou daté au mois importé en brouillon, jamais marqué relu ; découpage prénom et nom ambigu traité par une règle de repli. Ces choix sont des réserves non bloquantes, dites dans l'alerte et corrigeables. Codes `motif_a_decider` et `date_au_mois` retirés. Gardes maintenues : volume, conflit d'import, nom malformé ou homonyme, programme signalé, constat de programme non concluant, contrôles rouges, périmètre (seul ajout admis dans une ligne existante de `correspondances.yaml` : une ligne `motif` fermée), gel, clé restreinte, mise en ligne.
- **Amendement du 2026-12-04** : décision d'Erwan, « Drop the manual import » : l'import à la main de décembre est remplacé par l'automate, la retenue du 10 au 15 décembre 2026 et le gel d'import du 13 au 15 décembre 2026 sont supprimés, et seuls les gels des scrutins de `scripts/garde-gel.ts` arrêtent encore l'automate.
- **Amendement du 2026-12-11 (ADR-069)** : le niveau 3 écarté le 2026-11-26 est renversé pour la relecture des mesures et l'ouverture des thèmes ; l'automate ne rédige ni ne modifie toujours aucun texte de mesure.

### ADR-066 : sortie des thèmes après un désistement, mesures ignorées, cases gardées
- **Contexte** : une personne qui passe à `renonce` (statut relu, hors du périmètre d'équité) alors qu'elle a des mesures publiées bloquait `relecture publier` (« candidat hors du périmètre d’équité »), déclenchait `PILOTE_HORS_PERIMETRE` et demandait un geste à la main. Décision d'Erwan du 2026-12-01 : « Automate it, then publish », prolongement de sa règle du même jour, « Les décisions de désistement ou d'entrée en campagne devraient provoquer une mise à jour automatique de la base de données du site. »
- **Décision** : une seule définition, `dansPerimetre(statuts, mode)` (statut retenu du mode, ADR-041) : hors du périmètre d'équité du mode, hors des thèmes. Le view-model ne construit de cellule que pour le périmètre, dans les deux modes, donc aucune mesure de la personne sur les pages thème ni dans les comptes. `relecture publier` ignore ses mesures, ne les écrit jamais et les compte sur une ligne « mesures ignorées ». `PILOTE_HORS_PERIMETRE` est supprimé ; le pilote saute la cohérence des cases d'une personne hors du périmètre du mode et garde les contrôles de contenu de ses fichiers. Les cases de couverture sont gardées et ignorées, jamais supprimées : rien ne les lit pour l'affichage, l'équité les trouve cohérentes, et un retour en campagne les rend de nouveau valables sans geste, alors qu'une case supprimée devrait être réécrite. L'automate dit la sortie par une réserve fermée `mesures_retirees` (fiche et nombre de mesures publiées calculés par le code, entier de 1 à 999), ligne `réserve : mesures retirées des thèmes <fiche> : <N>`, sans arrêt.
- **Conséquence** : aucun fichier de mesure, de source, d'archive ni de case n'est modifié par la sortie ; elle est réversible par le seul statut. La page de la personne reste, avec le statut « Ne se présente pas » et ses mesures publiées hors des thèmes (choix de l'orchestrateur du 2026-12-01, qu'Erwan peut inverser). Le retrait d'une mesure précise reste la procédure « Retrait d'urgence d'une mesure (moins d'une heure) », inchangée. Divergence voulue entre prévisualisation et production tant qu'un renoncement n'est pas relu (ADR-041) : la prévisualisation sort la personne, la production la garde avec ses mesures. Procédure : RUNBOOK, « Sortie des thèmes après un désistement ».

### ADR-067 : recherche d'un thème ou d'un candidat, index en HTML, repli sans JavaScript, rien mémorisé ni envoyé
- **Contexte** : le 2026-12-11, Erwan a signalé qu'il manquait une option de recherche d'un thème ou d'un candidat. Contraintes du projet : zéro JavaScript par défaut, aucun cookie ni script externe, aucune donnée personnelle, un budget de 2048 octets par script et un profil 4G mesuré sur l'accueil, des liens vérifiés par `check-dist`, et la règle de neutralité (aucun classement implicite, même présentation pour tous).
- **Décision** : un seul composant, `src/components/Recherche.astro`, sur l'accueil, `/candidats/` et `/themes/`. (1) **Index en HTML plutôt qu'en JSON** : la liste des résultats possibles est un `<ul>` de vrais liens (`/themes/<id>/`, `/candidats/<id>/`), cachés tant que la saisie ne les retient pas. Aucune requête réseau, aucun nouveau type de fichier dans `dist/` (`check-dist` en tient la liste), les liens sont vérifiés comme tous les autres, et la clé de recherche est calculée dans le navigateur depuis le texte du lien par la même fonction que la saisie : aucune dérive possible entre une clé précalculée et la requête. Coût mesuré en production avec le vrai corpus (43 entrées) : environ 145 octets bruts par entrée, environ 22 en gzip, sur trois pages seulement ; chiffres complets dans le SUMMARY de la tâche 261211-3qg. (2) **Repli sans JavaScript** : tout le composant porte l'attribut `hidden` dans le HTML et c'est `src/scripts/recherche.js` (ES5, moins de 2048 octets, limite jamais relevée) qui le montre. Sans script, aucun champ mort ni texte en plus : le repli est la liste complète déjà présente, `/candidats/` (tous les candidats) et `/themes/` (toutes les tuiles), liées depuis l'accueil. (3) **Confidentialité** : le champ n'a ni `name` ni `action`, l'envoi est intercepté et sert seulement à aller au premier résultat ; rien n'est écrit dans `localStorage`, `sessionStorage`, un cookie ni l'adresse ; aucune requête après le chargement. Les tests le prouvent dans un navigateur (`e2e/recherche.spec.ts`) et sur la source du script (`tests/lib/recherche.test.ts`). (4) **Même ensemble que `/candidats/`** : les candidats sont ceux de `corpus.candidats`, dans le même ordre, sans règle nouvelle ; les thèmes sont ceux qui ont une page (`/themes/`), jamais un thème à venir. (5) **Ordre non classé** : thèmes d'abord, puis candidats, chacun par ordre alphabétique, quelle que soit la saisie ; le script masque et ne réordonne jamais ; chaque résultat montre le nom et le mot « Thème » ou « Candidat », sans parti. Correspondance : insensible à la casse, aux accents, aux traits d'union et aux apostrophes ; chaque mot saisi doit commencer un mot du nom, dans n'importe quel ordre.
- **Conséquence** : le script en ligne ajoute une empreinte à la CSP : `scriptsEnLigne` lit tout `src/scripts/*.js`, donc `deploy/caddy/site.caddy` et `deploy/caddy/essai.caddy` sont régénérés par `node scripts/render-caddy.ts` (le test de dérive l'exige). **Le bloc Caddy du serveur doit porter la nouvelle empreinte AVANT la mise en ligne du site** : sinon l'en-tête CSP du serveur bloque le script, le champ reste caché et la recherche n'apparaît pas. C'est une dégradation douce (le repli sans JavaScript s'applique), pas une panne, mais la fonction ne serait pas livrée. Procédure : RUNBOOK, « Modifier un script de src/scripts/ » puis « Bloc Caddy (Phase 8) » (étape `site-public` de l'installateur, `ops/valider-caddy.sh`, `caddy validate`, `caddy reload`). Limites : la recherche ne couvre que les noms (pas le contenu des mesures) ; l'index en HTML grossit avec le nombre de thèmes et de candidats, à surveiller dans la mesure 4G de l'accueil si la liste dépasse quelques dizaines d'entrées par page.

### ADR-068 : bloc de commandes de la page thème en une barre, descriptions des niveaux définies une fois, aucun ordre CSS
- **Contexte** : le 2026-12-12, Erwan a jugé le haut de `/themes/sante/` « très confusant » : quatre blocs empilés (liste d'accès aux candidats, niveau de lecture, couverture, ordre des candidats) et, pour l'ordre, des pastilles séparées de leur phrase d'explication. Un test à l'aveugle sur trois maquettes et la page d'alors (`.planning/sketches/bloc-theme/TEST-AB.md`) a départagé les variantes : la barre unique (variante c) a eu 14 points contre 10, 10 et 6 pour la page actuelle. Limite à garder : les lecteurs étaient des agents simulés, qui lisaient des captures statiques ; le test sert à trouver des défauts et à comparer des directions, pas à mesurer une audience, et un vrai test A/B sur le site est exclu parce qu'il demanderait un traceur, que le site s'interdit.
- **Décision** : (1) **Une barre plutôt que quatre blocs** : « Niveau de lecture » à gauche et « Ordre des candidats » à droite dès 64 em (colonnes 61/39, pour que les deux pastilles d'ordre restent côte à côte à 1280 px), empilés dessous, en plein bord sous 37,5 em. `.lecteur-contenu` passe en `display: contents` sur la page thème seulement : les pages candidat et l'accueil gardent leur balisage et leur style. (2) **Descriptions des niveaux définies une fois** : `DESCRIPTIONS_NIVEAUX` dans `src/lib/corpus/vue.ts`, à côté de `LIBELLES_NIVEAUX`, lue par l'accueil et par la page thème (le texte de l'accueil ne change pas d'un octet). Sur la page thème, seule la description du niveau coché est visible, sans JavaScript (`:has()` sous `@supports selector(:has(*))`, sinon les quatre restent affichées) ; chaque radio la désigne par `aria-describedby`. Un cas dist échoue si l'une des descriptions est écrite à la main ailleurs. « Ce choix s'applique à toutes les mesures de la page. » reste visible, deux lecteurs ayant regretté sa disparition dans la maquette. (3) **Aucun ordre CSS** : le DOM est l'ordre de lecture et de tabulation. `LecteurNiveaux.astro` expose une fente nommée `commandes`, rendue avant « Ce qui me concerne » ; la page thème y met `OrdreCandidats`, dont le DOM devient « bloc de choix caché d'abord, puis les deux phrases d'aide » (`ordre.js` inchangé). Aucune propriété `order` ni placement de grille qui décale le visuel du clavier ; l'accueil et les pages candidat gardent leur ordre. (4) **« Aller à un candidat » en bouton au repère de la page** : le `<details>` reste fermé et avant `.lecteur`, mais il devient un bouton à bord net avec chevron (44 px au moins), à côté de la phrase de couverture, dans une rangée `div.reperes` ; sa liste s'ouvre en panneau par-dessus la page (60 vh au plus, défilable), sans décaler la barre. La phrase de couverture sort de l'encadré gris, avec un filet gauche de 4 px. (5) « Gros caractères » est séparé des trois niveaux de contenu par un filet vertical, tant qu'il n'est pas coché et que la rangée tient sur une ligne.
- **Conséquence** : zéro JavaScript ajouté (`niveau.js` et `ordre.js` inchangés), même carte et même ordre alphabétique par défaut pour tous. Coût mesuré en production avec le vrai corpus : `theme-commandes.css` ajoute 2 681 octets bruts (443 en gzip) au CSS de `/themes/sante/` (souhait de départ : 2 Ko ; dépassement accepté parce que le surplus vient des corrections issues du test : description du niveau coché, séparateur de « Gros caractères », style de la phrase de couverture, panneau défilable, repli sans `:has()`) ; la page passe de 32 562 à 33 384 octets gzip et le « Slow 4G simulé » de 752 à 754 ms (budget 1 000 ms) ; l'accueil et les pages candidat gardent un CSS strictement identique. Hauteur jusqu'à la première carte : 756 px vers 650 px à 1280 px, mais 1 075 px vers 1 163 px à 375 px (les descriptions et les filets de la barre prennent de la place sur téléphone). Mesures, captures avant et après et falsifications : `.planning/quick/261211-dei-bloc-commandes-theme/`. Deux propositions de texte sont laissées à Erwan, non appliquées : (a) la description de « Gros caractères » (phrase de l'accueil, lue par les quatre lecteurs simulés comme une orientation vers les thèmes des retraités) ; (b) « L'ordre aléatoire change à chaque chargement de la page. », ambigu (mélange-t-on en cliquant ?). Limite : le panneau ouvert de la liste recouvre la barre et les premières cartes, par construction.

### ADR-069 : revue des mesures et ouverture des thèmes automatiques, deux agents sans outil, ouverture stricte
- **Contexte** : le 2026-11-26, le niveau 3 (rédaction ou publication automatique de mesures) avait été écarté par Erwan (ADR-065). Le 2026-12-11, Erwan a écrit « I want automatic review », puis a choisi « Review, then open themes ». Le 2026-12-12, il a précisé : strict d'abord, écartement désactivé. Avant ces décisions, chaque mesure attendait une relecture humaine et chaque thème une ligne de `themes_ouverts` commitée à la main.
- **Décision** : le niveau 3 écarté est renversé pour la relecture des mesures et l'ouverture des thèmes, pas pour la rédaction. Garde-fous : contrôles déterministes stricts avant tout appel (source primaire datée, archive intègre, textes cités retrouvés, nombres et mois présents dans la source, aucun mot interdit) ; deux agents `claude -p` sans outil, un vérificateur puis un contradicteur, qui donnent un verdict seulement ; « confirme » exige une citation d'au moins 40 caractères retrouvée mot pour mot dans l'archive ; écriture étroite par `marquer` et `publier` (trois clés, journal de relecture) ; garde de périmètre ; un commit unique par passage, `ci:local`, poussée en avance rapide, `deploy:auto` ; ouverture stricte (mêmes refus que `publier`, jamais de réouverture après `retirer`) ; plafonds de 15 mesures et 3 USD par passage et de 3 essais par mesure ; interrupteurs `revue_mesures_active` (`config/publication.yml`), `ouverture_automatique` et `ecartement_autorise` (`config/automate.yml`, ce dernier livré `false`), et `auto-desactive` pour tout arrêter.
- **Conséquence** : limite de la garantie : une citation prouve que l'agent a lu un passage de la source, pas que les textes du site n'ajoutent rien ; c'est moins fort qu'une lecture humaine. Risque accepté par Erwan : un texte de mesure ou un thème peut devenir public sans lecture humaine ; une erreur reste possible et peut être signalée. Le relecteur public affiché est « deux agents d'IA Claude », et la page Méthode le dit. L'écartement de mesures et ses seuils (20 % du thème, la moitié des mesures d'une personne) restent à confirmer par Erwan avant activation. Procédures : RUNBOOK, « Revue et ouverture automatiques ».

## Dépendances externes critiques

- data.gouv.fr (statuts candidats) — risque si indispo : statuts non mis à jour, le site reste servi.
- Sites de campagne — risque : page modifiée ou supprimée → extrait texte dans `archives/` (binaires dans le dépôt privé `reveleTonProg-archives`) et URL Wayback quand elle existe (`wayback_url`).
