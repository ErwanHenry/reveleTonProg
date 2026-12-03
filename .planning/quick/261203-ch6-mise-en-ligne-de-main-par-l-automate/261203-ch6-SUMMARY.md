---
phase: quick-261203-ch6-mise-en-ligne-de-main-par-l-automate
plan: 01
status: complete
subsystem: veille / mise à jour autonome des statuts
tags: [automate, deploiement, ci-local, runbook]
requirements: [AUTO-01, AUTO-02]
dependency_graph:
  requires: [quick-261203-0kr]
  provides: [mise en ligne de main par l'automate, issue main_en_ligne, champ d'état mainRefusee]
  affects: [scripts/lib/veille/auto.ts, docs/RUNBOOK.md]
tech_stack:
  added: []
  patterns: [extraction worktreeSurMain / ciLocalSurCommit / situerEnLigne, serveur deploy:auto scripté à état dans les tests]
key_files:
  created: []
  modified:
    - scripts/lib/veille/codes-auto.ts
    - scripts/lib/veille/alertes-auto.ts
    - scripts/lib/veille/etat-auto.ts
    - scripts/lib/veille/auto.ts
    - tests/veille/alertes-auto.test.ts
    - tests/veille/etat-auto.test.ts
    - tests/veille/auto.test.ts
    - tests/veille/auto-passage.test.ts
    - tests/repo/docs.test.ts
    - docs/RUNBOOK.md
decisions:
  - "Décision d'Erwan du 2026-12-03 (« Let the automation deploy ») : en mode publication, l'automate met lui-même en ligne la tête d'origin/main avant le jeu"
  - "main_non_deploye ne reste qu'en publication, pour une version en ligne qu'on ne sait pas situer ; à blanc, journal seulement"
  - "Tête de main au ci:local rouge retenue dans mainRefusee, non relancée avant --reprendre"
metrics:
  completed: 2026-12-03
  tasks: 3
  files: 10
---

# Quick 261203-ch6 : mise en ligne de main par l'automate

L'automate vérifie la tête d'origin/main par un ci:local complet, la met en ligne par `deploy-auto deployer <tête>` après un refetch et un contrôle `origin/main == tête`, alerte `main_en_ligne`, puis traite le jeu sur cette tête. Plus d'arrêt `main_non_deploye` en attente d'un `deploy:local` manuel.

## Commits

| Tâche | Commit | Contenu |
|---|---|---|
| 1 | a2a8646 | codes, libellés, état `mainRefusee`, `worktreeSurMain`, `ciLocalSurCommit`, `situerEnLigne`, `mettreMainEnLigne`, étape (5 bis) du passage |
| 2 | 5166610 | tests de préparation (auto.test.ts) et neuf cas de passage (auto-passage.test.ts) |
| 3 | 7c84476 | RUNBOOK (décision datée, codes, pannes, constat CHEMINS_HORS_SITE) et test de documentation |

## Choix arrêtés (à reprendre dans la PR)

1. **rien_a_faire** : en mode publication, main est mise en ligne même si le jeu n'a rien à faire (jeu déjà traité à l'étape (6) ou `rien_a_faire` de la préparation). La vérification se place avant l'étape (6) et coûte un `deploy-auto etat` par passage quand main est déjà en ligne. Code final : `main_en_ligne` (sortie 0) si le jeu n'a rien fait d'autre. À blanc : journal seulement, aucun ci:local pour main, rien mis en ligne.
2. **Sort de `main_non_deploye`** : le code reste, en publication seulement, pour une version en ligne qu'on ne sait pas situer (`courant=aucun`, commit absent de l'historique local, ou pas ancêtre de la tête). À blanc, il n'arrête plus rien (avertissement au journal). Nouveau libellé : « version en ligne inconnue ou hors de la lignée de main : l'automate ne la remplace pas sans examen ».
3. **Contrôle de la tête** : `git fetch --quiet origin` puis `git rev-parse origin/main` égal au sha vérifié, et HEAD du worktree égal à ce sha, juste avant `deploy-auto deployer` ; sinon `main_a_avance` (transitoire) ou `controle_rouge`, rien déployé. Dans la préparation qui suit, une tête de nouveau en avance donne `main_a_avance` en publication. deploy:auto garde ses propres gardes (teteAdmise, reçu du commit exact, gel, sonde de restriction).
4. **Reçu réutilisable ?** Non : reçu par SHA (`verifierRecu(home, sha)`) ; le commit du jeu passe son propre ci:local. Deux ci:local par passage sont normaux.
5. **Durée du pire passage** : mise en ligne de main environ 3 h 55 (fetch 2 min, npm ci 10, `deploy-auto etat` 10, ci:local 75 + 90, refetch 2, `deploy-auto deployer` 45) ; jeu hors agents environ 4 h 15 ; total environ 8 h 10 hors agents, borne théorique d'environ 11 h avec 36 appels d'agent à 5 min. Cas courant : environ 1 h. Écart entre passages : 11 h et 13 h ; un débordement fait reporter le suivant par le verrou de la veille (`verrou_pris`), jamais deux passages en même temps ; le gel est rejoué après chaque ci:local.
6. **Tête refusée** : champ d'état `mainRefusee` (sha40 ou null). Une tête au ci:local rouge n'est pas relancée ; arrêt `ci_rouge` immédiat et silencieux (alerte dédoublonnée) tant qu'elle reste la tête ; `--reprendre` l'efface ; une nouvelle tête est revérifiée et son échec annoncé (`derniereAlerte` remise à null).
7. **Alerte** : issue `main_en_ligne`, libellé fixe « main mise en ligne (tête de main vérifiée par ci:local) », ligne `commit : <12 premiers caractères>`, toujours annoncée (ajoutée à `TOUJOURS_ANNONCEES`).

## Constat CHEMINS_HORS_SITE (tel quel, pour la PR)

Entre 81d64f50ce7d et cf087d8, les seuls fichiers comptés comme « site » par ops/site-touche.sh sont sous `scripts/lib/veille/` (code de l'automate, jamais servi) ; `CHEMINS_HORS_SITE` (.github/workflows/ci.yml ligne 45 : `.planning/ docs/ tests/ e2e/ audit/ ops/ deploy/ .github/ README.md LICENSE *.md .editorconfig`) ne les exclut pas. Règle inchangée : ci.yml et ops/site-touche.sh ne sont pas modifiés (`git diff --quiet origin/main -- .github/workflows/ci.yml ops/site-touche.sh` vérifié). Conséquence : une fusion qui ne touche que le code de l'automate déclenche désormais une mise en ligne de main par l'automate, sans effet visible, puisque le site construit est le même.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocage] Commits successifs sur l'origine dans les tests**
- **Trouvé pendant :** tâche 2 (cas 3 et 4)
- **Problème :** `m.commitOrigine` part du HEAD du dépôt temporaire, que le helper remet ensuite dans son état d'avant ; un second appel est donc refusé (pas d'avance rapide).
- **Correction :** le helper local `avancerMain` du nouveau describe aligne d'abord le dépôt temporaire sur `origin/main` (`fetch` puis `reset --hard`, copie temporaire seulement). tests/helpers/monde-auto.ts n'est pas modifié.
- **Commit :** 5166610

### Écarts mineurs

- `executerPassage` ne garde plus son `gitDepot` local (déplacé dans `worktreeSurMain`).
- `mettreMainEnLigne` écrit aussi au journal `main <12> mise en ligne` ou `main <12> déjà en ligne` (lignes de journal seulement, aucune alerte de plus).
- `npm test` complet non lancé ici (consigne de l'orchestrateur, qui le lance) ; la vérification de la tâche 3 a été faite avec la batterie ciblée ci-dessous.

## Tests existants adaptés

- tests/veille/alertes-auto.test.ts : 5 issues et 29 libellés, libellés de `main_en_ligne` et de `main_non_deploye` vérifiés. Raison : vocabulaire fermé élargi par la décision.
- tests/veille/etat-auto.test.ts : aller-retour avec `mainRefusee`, valeur invalide ou absente lue à null, ligne d'affichage. Raison : nouveau champ d'état.
- tests/veille/auto.test.ts : « main contient des changements du site non déployés » attend `main_a_avance`, car la mise en ligne de main est faite par le passage avant la préparation ; « à blanc, page du site changée » attend `rien_a_faire` et la note du journal, car à blanc la garde n'arrête plus rien ; nouveau cas de version en ligne hors historique (`main_non_deploye`). Raison : conséquences directes de la décision du 2026-12-03.
- tests/veille/auto-passage.test.ts : `main_en_ligne` ajouté à la table des codes observés. Aucun autre test existant n'a cassé.

## Vérifications

- `TZ=Europe/Paris node --test` sur tests/veille/*.test.ts, tests/deploiement/*.test.ts, tests/repo/docs.test.ts, import-personnes-fictives, yaml-plafonne, auto-statique, hote-en-dur, deploiement-local : 939 tests, 939 passent, 0 en échec.
- `npx tsc --noEmit -p .` : sans erreur.
- `npm run check` : 0 erreur, 0 avertissement (3 indications).
- `grep "'deployer', tete"` : une occurrence dans `mettreMainEnLigne`, précédée du refetch et de `rev-parse', 'origin/main'`.
- Aucun appel réel à claude, Telegram, réseau ou serveur ; aucune écriture dans `~/.config/rtp/` ni `~/.cache/rtp/` réels.

## Known Stubs

Aucun.

## Threat Flags

Aucune surface nouvelle hors du registre du plan. T-ch6-01 à T-ch6-06 sont traités : ci:local sur la tête exacte, refetch et contrôle de la tête, refus d'une version non située, `mainRefusee`, libellé fixe, alerte toujours envoyée.

## Self-Check: PASSED

Fichiers modifiés présents ; commits a2a8646, 5166610 et 7c84476 présents sur la branche `auto/mise-en-ligne-de-main`.
