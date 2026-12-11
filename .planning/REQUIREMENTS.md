# Requirements: reveleTonProg

**Defined:** 2026-11-06
**Milestone:** v1.1 Lot 3 : hébergement et mise en ligne
**Core Value:** Un visiteur choisit un thème et lit, en moins de 3 minutes, la position de chaque candidat au niveau de détail qui lui convient — chaque mesure affichée étant rattachée à une source primaire datée, sans jamais prendre parti.

Les exigences v1.0 (53, toutes validées) sont archivées dans `milestones/v1.0-REQUIREMENTS.md`.

## v1.1 Requirements

### VPS (diagnostic et décision)

- [x] **HEB-03**: Erwan dispose d'un rapport chiffré sur le VPS (mémoire, disque, services, version de Caddy, rrsync, IPv6, ports 80/443, sauvegardes Hetzner) obtenu par un script en lecture seule versionné, avec une recommandation (libérer, monter en gamme, isoler) et sa décision écrite
- [x] **HEB-04**: Un instantané (snapshot) du VPS existe avant toute modification de la machine, et la marge libre retenue après décision est d'au moins 30 % du disque

### Domaine et configuration

- [x] **HEB-05**: Le domaine est déclaré une seule fois (`config/site.yml`) et alimente `site` Astro, l'URL canonique de chaque page, `sitemap.xml`, `robots.txt` et le bloc Caddy ; un test refuse tout nom d'hôte écrit en dur ailleurs
- [x] **HEB-06**: Un domaine provisoire (`.invalid`) fait échouer la build sous `RTP_DEPLOIEMENT=1`, comme le contact provisoire
- [x] **HEB-07**: `/version.json` indique le commit et la date de la version servie

### Serveur (Caddy, HTTPS)

- [x] **HEB-01**: Le site est servi en HTTPS sur le domaine par un bloc Caddy dédié, généré depuis la configuration et vérifié par un test de dérive, appliqué par `caddy validate` puis `reload` sans couper les autres sites du VPS
- [x] **HEB-08**: Les réponses portent des en-têtes de sécurité (CSP compatible avec la CSP par page, `frame-ancestors`, `X-Content-Type-Options`, `Referrer-Policy`), la compression, `no-cache` sur le HTML et un cache long sur les fichiers hachés
- [x] **HEB-09**: Le journal d'accès garde au plus 14 jours, avec IP masquée (/24 en IPv4, /48 en IPv6), sans User-Agent ni Referer, et les Mentions légales décrivent exactement cette politique

### Déploiement

- [x] **HEB-02**: Un push sur `main` dont les jobs de vérification, e2e et secrets sont verts déploie la build de production reconstruite sous `RTP_DEPLOIEMENT=1` vers `releases/<sha>/` puis bascule `current` de façon atomique, avec un test de fumée après bascule
- [x] **HEB-10**: La clé de déploiement est dédiée et restreinte (utilisateur sans sudo, commande forcée), l'empreinte du serveur est épinglée, les secrets vivent dans l'Environment `production` limité à `main`, et un test de dépôt refuse `pull_request_target`, `RTP_MODE` et le déploiement d'un artefact preview
- [x] **HEB-11**: Un retour à la version précédente se fait en moins de 2 minutes par bascule de lien (`workflow_dispatch`), testé lors d'un aller-retour chronométré
- [x] **HEB-12**: Chaque déploiement en production attend l'approbation d'Erwan dans GitHub (Environment `production`)
- [x] **HEB-13**: Le workflow refuse de déployer pendant les fenêtres électorales (17 au 19 avril et 1er au 3 mai 2027), sauf retrait d'urgence documenté
- [x] **HEB-14**: Un hôte technique protégé par mot de passe reçoit les déploiements d'essai avant l'ouverture ; il est retiré à l'ouverture et le job de production ne contourne jamais la garde

### Performance (Slow 4G simulé)

- [x] **PERF-01**: Le CSS et les scripts de niveau et d'ordre sont dans chaque page, couverts par une CSP à empreintes sha256 sans `unsafe-inline` sur les scripts ; check-dist vérifie que chaque script en ligne est identique octet pour octet à sa source et que son empreinte figure dans la CSP
- [x] **PERF-02**: Un chargement à froid de la page la plus lourde tient sous 1 s sur le profil « Slow 4G simulé » (Lighthouse), le site reste complet sans JS, et Méthode, README et RUNBOOK publient ce libellé ainsi qu'une mesure réelle consignée

### Publication (contenu relu)

- [x] **PUB-01** (atteinte par dérogation acceptée par Erwan le 2026-11-22 : la relecture est faite par un agent d'IA nommé sur chaque mesure, et non par Erwan, selon sa décision du 2026-11-17 et l'avenant signé à la note de risques ; l'outil et l'enregistrement du relecteur et de la date sont livrés): Erwan relit les mesures d'un thème avec une commande qui liste ce qui reste à relire et passe une mesure en `relu` en enregistrant relecteur et date
- [x] **PUB-02**: Un thème entièrement relu pour tous les candidats de son périmètre est publié en production ; aucun brouillon n'y apparaît (garde d'équité et liste blanche de publication)
- [x] **PUB-03**: Chaque mesure publiée affiche son relecteur et sa date de relecture
- [x] **PUB-04**: Les sources citées par les mesures publiées ont toutes une copie Wayback, ou une exception motivée (données personnelles) acceptée par la règle

### Ouverture (juridique)

- [x] **LEG-01**: Les Mentions légales finales portent le régime d'éditeur validé, l'hébergeur `actif`, l'adresse de contact réelle testée de bout en bout, la politique de journal et la base légale exacte du droit de réponse (vérifiée sur Légifrance)
- [x] **LEG-02**: Une relecture juridique a eu lieu avant l'ouverture, ou Erwan a consigné par écrit le risque accepté
- [x] **LEG-03**: Le RUNBOOK décrit le retrait d'urgence d'une mesure en moins d'une heure et le calendrier de gel des scrutins de 2027

### Supervision et sauvegardes

- [x] **OPS-01**: Une sonde externe vérifie que le site répond avec son contenu attendu et alerte sur Telegram après 3 échecs consécutifs, avec message de rétablissement, testée par une panne simulée
- [x] **OPS-02**: Un battement de cœur depuis le VPS alerte si la machine tombe, si le disque dépasse 85 % puis 92 %, ou si le certificat expire dans moins de 14 jours
- [x] **OPS-03**: La configuration serveur (Caddy, cron, clés autorisées, script d'installation idempotent) est dans le dépôt ou sauvegardée, et une restauration réelle a été faite avant l'ouverture, puis chaque 1er du mois

### Import de décembre

- [x] **IMP-01**: Les lectures YAML des outils d'import et d'archivage passent par un analyseur plafonné (alias, clés en double), comme content-core
- [x] **IMP-02**: La CI vérifie la cohérence entre l'instantané data.gouv et les fichiers candidats, et un piège couvre « l'import ajoute un candidat déclaré à un thème publié »
- [x] **IMP-03**: L'import des statuts de décembre passe par une répétition à blanc puis une pull request dédiée dont le diff (nouveaux, retirés, changés) est relu par Erwan ; la production n'en est affectée qu'après relecture ; remplacée le 2026-12-04 par l'automate de la phase 10.3 (décision d'Erwan, « Drop the manual import »)

### Finitions visuelles (ajoutées le 2026-11-12, décision d'Erwan « Audit puis finitions »)

- [x] **FIN-01**: Les défauts de l'audit visuel sont corrigés : page 404 en français dans la mise en page du site, plus de césure automatique dans les textes des mesures et du glossaire, survol non collant sur écran tactile, texte et barre de thème corrigés
- [x] **FIN-02**: Un lien partagé affiche titre, description et image du site (balises de partage, couleur de barre du navigateur, image de partage admise par check-dist et jamais chargée par le visiteur)
- [x] **FIN-03**: L'accueil, l'en-tête et le pied de page disent en quelques secondes ce qu'est le site et pourquoi lui faire confiance ; leurs textes sont validés par Erwan sur un aperçu avant fusion
- [x] **FIN-04** (atteint avec la cible abaissée : 24 038 px au lieu de 21 500 px, variante 2b refusée, décision d'Erwan du 2026-11-13 « Suis ton avis » ; la cible d'origine n'est pas atteinte) : La page d'un thème est plus courte et plus facile à parcourir (bloc source compact, accès direct à un candidat, grille sans grands vides), sans perdre la source ni la date, avec la validation d'Erwan pour toute règle verrouillée du contrat de design, et tous les garde-fous restent verts (accessibilité AA, 320 px, sans JS, poids, 4G, check-dist)

### CI et déploiement depuis le Mac (ajoutées le 2026-11-18, décision d'Erwan « Script sur le Mac »)

- [x] **LOC-01**: Une commande locale rejoue les contrôles de la CI (validation, types, tests, builds, check-dist, tests navigateur, recherche de secrets) et laisse un reçu pour le commit ; un test empêche sa liste d'étapes de diverger de celle de la CI GitHub
- [x] **LOC-02**: Une commande locale construit et déploie un commit poussé, propre, contrôlé et hors gel, avec les gardes du pipeline (build cloisonnée, empreinte, version servie vérifiée, retour automatique) et une confirmation tapée par Erwan dans un terminal, qu'aucun agent ne peut donner
- [x] **LOC-03** (essai réel le 2026-11-21, exercice de retrait du plan 09-11): Une commande locale remet en ligne la version précédente ou une version donnée, avec la même confirmation
- [x] **LOC-04**: La clé de déploiement du Mac est dédiée, hors dépôt et limitée par la commande forcée du serveur ; l'installation, l'usage, les pannes et le retrait d'urgence sont au RUNBOOK ; chaque déploiement est journalisé localement

### Veille des candidatures (ajoutées le 2026-11-20, demande d'Erwan « watchdog »)

- [x] **VEI-01**: Une veille planifiée deux fois par jour sur le Mac lit le jeu data.gouv, dédoublonne sur l'empreinte, n'écrit rien dans le dépôt et laisse un rapport daté et un état hors dépôt
- [x] **VEI-02**: Le rapport classe les changements en sorties, entrées, retours et décisions à prendre, avec l'effet sur les thèmes publiés ; un désistement sans motif décidé y figure au lieu d'arrêter la répétition à blanc
- [x] **VEI-03**: Alerte par notification macOS et Telegram (bot dédié, secrets dans le Trousseau) seulement s'il y a du nouveau à décider ; un contrôle Healthchecks signale une veille qui ne tourne plus
- [x] **VEI-04**: Les décisions sur une personne (correspondance, motif) ne peuvent être saisies que par Erwan dans un terminal interactif
- [x] **VEI-05**: Une commande prépare la branche d'import locale (import réel, pointeur, dates, contrôles, corps de pull request) sans pousser et refuse pendant un gel ; un import réel ne casse plus de test à compteur en dur
- [x] **VEI-06**: Installation, retrait, pannes et lecture du rapport sont au RUNBOOK, gardés par un test de documentation

### Charte graphique D (ajoutées le 2026-11-24, choix d'Erwan après le test A/B des maquettes)

- [x] **CHA-01**: Toutes les pages appliquent la charte D (fond blanc, bleu nuit pour la structure, titres à empattements de polices système, casse normale, pastilles et cadres nets, encadrés de source teintés), sans imitation de la charte de l'État (ni Marianne, ni bloc « République française », ni drapeau, cocarde ou filet tricolore)
- [x] **CHA-02**: Le rouge reste un accent (filet, soulignement, numéro), jamais en aplat, sur un titre de mesure ni sur un état lié à un candidat ; toutes les cartes de candidats ont le même cadre, avec ou sans programme ; zones à toucher d'au moins 44 px
- [x] **CHA-03**: Aucun texte publié, aucune donnée ni structure de données ne change ; aucun JS, police, script externe ni dépendance npm ajoutés ; tout texte public nouveau est soumis à Erwan avant mise en ligne
- [x] **CHA-04**: Tous les garde-fous restent verts (npm test, npm run e2e avec axe AA, sans JS, 320 px, poids et Slow 4G simulé, check-dist et CSP à empreintes, CI GitHub), contrastes du texte au moins 4,5:1, et la pull request montre des captures avant et après sur bureau et mobile
- [ ] **CHA-05**: Les textes P-01 à P-08 acceptés par Erwan le 2026-11-27 sont en ligne (étiquettes des garanties, bloc 2027, numéros de tuiles, bouton et pastille « Lire », thèmes à venir, logo « R », surtitre, vignettes à initiales), chacun calculé depuis les données ou la configuration quand une donnée existe (dates des tours, thèmes, comptes, initiales), jamais écrit à la main
- [ ] **CHA-06**: Le titre principal est plus grand par des jetons de taille mis à jour avec leurs tests (P-09), le mode Gros caractères reste cohérent et le premier écran mobile garde l'accès au thème ; l'image de partage est aux couleurs de la charte D (P-10)
- [ ] **CHA-07**: Tous les garde-fous de CHA-04 restent verts après P-01 à P-10, et la pull request montre des captures avant et après sur bureau et mobile, sans fusion ni déploiement par Claude

### Mise à jour autonome des statuts (ajoutées le 2026-11-26, D-01 à D-04)

- [ ] **AUTO-01**: Un passage planifié détecte un changement de statut amont, l'écrit par règles fixes et gabarits, le fait relire par deux agents sans outil, passe `ci:local` complet, pousse en avance rapide et déploie, sans toucher un texte de mesure
- [ ] **AUTO-02**: L'automate s'arrête avec une alerte à code fermé au moindre doute (cas réservés, gel des scrutins, contrôle rouge ; retenue de décembre supprimée le 2026-12-04, décision d'Erwan) et livre désactivé : à blanc tant que le marqueur d'activation est absent
- [ ] **AUTO-03**: La clé de déploiement automatique est distincte et restreinte côté serveur par `--auto`, installée après la mise à jour du script serveur, avec une sonde de restriction
- [ ] **AUTO-04**: Aucun secret ne fuit, un interrupteur d'arrêt existe et la procédure de retrait de la clé automatique est au RUNBOOK, gardée par un test de documentation

### Dette de l'audit v1.0

- [x] **DETTE-01**: En preview, la phrase de couverture ne présente pas des brouillons comme des positions publiées (W3)
- [x] **DETTE-02**: Un test navigateur suit le parcours par clics : niveau gardé d'une page à l'autre et après un retour arrière (W4)
- [x] **DETTE-03**: Les « Sources consultées » des cases vides donnent lien, date et extrait archivé (W10)
- [x] **DETTE-04**: Le journal d'audit et ses empreintes sont refaits sur la build réellement mise en ligne (W8)
- [x] **DETTE-05**: Un test compare les types de vue écrits à la main aux schémas JSON (W7)

## Future Requirements

- **SOND-01** : sondages M2 (Lot 4)
- **PIPE-01** : pipeline quotidien, paliers A à D, journal public M5 (Lot 5)
- **EXP-01**, **EXT-01** : expérience M3/M4 (Lot 6), votes et extension (Lot 7)
- **DIFF-01**, **DIFF-02** : lisibilité Kandel-Moles bloquante après calibrage, feuille de style impression
- Relecture des deux autres thèmes pilotes (travail, Europe et monde) après l'ouverture
- Page de statut publique, `security.txt`, re-import par cron

## Out of Scope

| Feature | Reason |
|---------|--------|
| CDN, analytics, bandeau cookies | Vie privée : aucun service tiers, aucun cookie |
| Uptime Kuma ou Healthchecks auto-hébergés sur le VPS | RAM saturée ; une sonde sur la machine tombe avec elle |
| Docker, Ansible, runner auto-hébergé | Inutile pour un site statique, coût mémoire |
| HSTS preload dès l'ouverture | Irréversible à court terme ; HSTS simple d'abord |
| Promotion automatique brouillon vers relu | Relecture humaine obligatoire (palier C) ; renversé le 2026-12-11, revue par deux agents d'IA (ADR-067) |
| Build sur le VPS | Disque et RAM saturés ; la build se fait en CI |
| Achat du domaine, paiement Hetzner, relecture juridique | Actions d'Erwan (paiement, avis humain), suivies en piste 0 |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| HEB-03 | Phase 6 | Complete |
| HEB-04 | Phase 6 | Complete |
| DETTE-01 | Phase 7 | Complete |
| DETTE-02 | Phase 7 | Complete |
| DETTE-03 | Phase 7 | Complete |
| DETTE-05 | Phase 7 | Complete |
| HEB-05 | Phase 7 | Complete |
| HEB-06 | Phase 7 | Complete |
| PERF-01 | Phase 7 | Complete |
| HEB-01 | Phase 8 | Complete |
| HEB-02 | Phase 8 | Complete |
| HEB-07 | Phase 8 | Complete |
| HEB-08 | Phase 8 | Complete |
| HEB-09 | Phase 8 | Complete |
| HEB-10 | Phase 8 | Complete |
| HEB-11 | Phase 8 | Complete |
| HEB-12 | Phase 8 | Complete |
| HEB-13 | Phase 8 | Complete |
| HEB-14 | Phase 8 | Complete |
| OPS-01 | Phase 8 | Complete |
| OPS-02 | Phase 8 | Complete |
| OPS-03 | Phase 8 | Complete |
| PERF-02 | Phase 8 | Complete |
| DETTE-04 | Phase 9 | Complete |
| LEG-01 | Phase 9 | Complete |
| LEG-02 | Phase 9 | Complete |
| LEG-03 | Phase 9 | Complete |
| PUB-01 | Phase 9 | Complete (dérogation) |
| PUB-02 | Phase 9 | Complete |
| PUB-03 | Phase 9 | Complete |
| PUB-04 | Phase 9 | Complete |
| FIN-01 | Phase 9.1 | Complete |
| FIN-02 | Phase 9.1 | Complete |
| FIN-03 | Phase 9.1 | Complete |
| FIN-04 | Phase 9.1 | Complete |
| LOC-01 | Phase 9.2 | Complete |
| LOC-02 | Phase 9.2 | Complete |
| LOC-03 | Phase 9.2 | Complete |
| LOC-04 | Phase 9.2 | Complete |
| IMP-01 | Phase 10 | Complete |
| IMP-02 | Phase 10 | Complete |
| IMP-03 | Phase 10 | Superseded by Phase 10.3 (2026-12-04) |
| VEI-01 | Phase 10.1 | Complete |
| VEI-02 | Phase 10.1 | Complete |
| VEI-03 | Phase 10.1 | Complete |
| VEI-04 | Phase 10.1 | Complete |
| VEI-05 | Phase 10.1 | Complete |
| VEI-06 | Phase 10.1 | Complete |
| CHA-01 | Phase 10.2 | Complete |
| CHA-02 | Phase 10.2 | Complete |
| CHA-03 | Phase 10.2 | Complete |
| CHA-04 | Phase 10.2 | Complete |
| CHA-05 | Phase 10.4 | Pending |
| CHA-06 | Phase 10.4 | Pending |
| CHA-07 | Phase 10.4 | Pending |
| AUTO-01 | Phase 10.3 | Code livré (mise en service en attente) |
| AUTO-02 | Phase 10.3 | Code livré (mise en service en attente) |
| AUTO-03 | Phase 10.3 | Code livré (mise en service en attente) |
| AUTO-04 | Phase 10.3 | Code livré (mise en service en attente) |

**Coverage:**

- v1.1 requirements: 38 total (34 at definition, 4 added on 2026-11-12 for Phase 9.1)
- Mapped to phases: 38
- Unmapped: 0

---
*Requirements defined: 2026-11-06*
