import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOGUE, HYPOTHESES } from '../../src/lib/content-core/rules/config.ts';
import { CODES_CHECK_DIST } from '../../scripts/lib/check-dist.ts';
import { MESURE_SERVEUR_4G } from '../../src/lib/profil-4g.ts';
import { motsInterdits } from '../../src/lib/content-core/rules/text/forbidden.ts';
import { COMMANDES } from '../../scripts/relecture.ts';
import { FENETRES_GEL } from '../../scripts/garde-gel.ts';
import { CLES_CONFIG } from '../../scripts/lib/deploiement/config.ts';
import { loadSiteConfig } from '../../src/lib/site-config.ts';
import { SOUS_COMMANDES_VEILLE } from '../../scripts/lib/veille/commandes.ts';
import { SERVICES } from '../../scripts/lib/veille/alertes.ts';
import { HEURES, LABEL } from '../../scripts/lib/veille/launchd.ts';
import { MOTIFS_RENONCEMENT } from '../../scripts/lib/rapport-import.ts';
import { CODES_ARRET, CODES_ISSUE } from '../../scripts/lib/veille/codes-auto.ts';
import { DELAI_CI_MS, DELAI_CI_REESSAI_MS } from '../../scripts/lib/veille/auto.ts';
import { REPRISES_MAX_PAR_PASSAGE, TENTATIVES_MAX } from '../../scripts/lib/veille/reprise-brouillons.ts';
import { BUDGET_REVUE_MESURES_USD, REVUE_MESURES_MAX_PAR_PASSAGE, REVUE_TENTATIVES_MAX } from '../../scripts/lib/veille/revue-mesures.ts';
import { MESSAGE_EN_COURS, MESSAGE_ETRANGER } from '../../scripts/lib/ports-e2e.ts';
import { SEUILS_ECARTEMENT, SUJET_OUVERTURE } from '../../scripts/lib/veille/ouverture-themes.ts';
import { RELECTEUR_MESURES } from '../../scripts/lib/veille/ecriture-auto.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f: string): string => fs.readFileSync(path.join(ROOT, f), 'utf8');

const license = read('LICENSE');
const readme = read('README.md');
const architecture = read('docs/ARCHITECTURE.md');
const runbook = read('docs/RUNBOOK.md');
const envExample = read('.env.example');
const archivesReadme = read('archives/README.md');
const editorconfig = read('.editorconfig');

describe('LICENSE', () => {
  it('contient le texte MIT, la Licence Ouverte 2.0 et les exclusions', () => {
    for (const needle of [
      'MIT',
      'Permission is hereby granted',
      'Erwan Henry',
      'Licence Ouverte',
      '2.0',
      'Etalab-2.0',
      'archives/',
      'droits réservés à leurs auteurs',
    ]) {
      assert.ok(license.includes(needle), `LICENSE doit contenir « ${needle} »`);
    }
  });

  it('le texte MIT n’apparaît qu’une fois', () => {
    assert.equal(license.split('Permission is hereby granted').length - 1, 1);
  });
});

describe('README', () => {
  it('répond aux cinq questions', () => {
    assert.match(readme, /^# reveleTonProg$/m);
    assert.match(readme, /^> Site pédagogique/m);
    for (const heading of ['## Pour qui', '## Stack', '## Lancer en local', '## Où sont les secrets']) {
      assert.ok(readme.includes(`\n${heading}\n`), `titre manquant : ${heading}`);
    }
  });

  it('parle de Node 24 et jamais de l’ancienne version', () => {
    assert.ok(readme.includes('Node 24'));
    assert.doesNotMatch(readme, /Node 20/);
  });

  it('donne la séquence FOND-01 et la variable RTP_CONTENT_ROOT', () => {
    assert.ok(readme.includes('npm install && npm run validate && npm test && npm run build'));
    assert.ok(readme.includes('RTP_CONTENT_ROOT'));
  });

  it('justifie chacune des huit dépendances sur une ligne', () => {
    for (const dep of ['astro', 'ajv', 'yaml', '@astrojs/check', 'typescript', '@types/node', '@playwright/test', '@axe-core/playwright']) {
      const line = readme.split('\n').find((l) => l.startsWith(`| \`${dep}\` |`));
      assert.ok(line, `ligne de justification absente pour ${dep}`);
      assert.ok(line.length > 40, `justification trop courte pour ${dep}`);
    }
  });

  it('documente l’action utilisateur dans les réglages GitHub', () => {
    assert.ok(readme.includes('Dependabot alerts'));
    assert.ok(readme.includes('Settings > Code security'));
  });
});

describe('README (phase 2)', () => {
  it('documente les modes de validation et le verrou des identifiants', () => {
    for (const needle of [
      'npm run validate -- --mode preview',
      '--mode production',
      'RTP_MODE',
      'npm run ids -- --write',
      'npm run ids -- --check',
    ]) {
      assert.ok(readme.includes(needle), `README doit contenir « ${needle} »`);
    }
  });
});

describe('docs/ARCHITECTURE.md', () => {
  it('a un diagramme Mermaid avec content-core', () => {
    const block = architecture.match(/```mermaid\n([\s\S]*?)```/);
    assert.ok(block, 'bloc mermaid absent');
    assert.ok(block[1]?.includes('content-core'));
  });

  it('a exactement un ADR par décision D-1 à D-13', () => {
    for (let n = 1; n <= 13; n += 1) {
      const re = new RegExp(`^### ADR-\\d{3} \\(D-${n}\\) : `, 'gm');
      const found = architecture.match(re) ?? [];
      assert.equal(found.length, 1, `ADR de D-${n} : ${found.length} trouvé(s)`);
    }
  });

  it('cite le validateur TypeScript et wayback_url, pas l’ancien .mjs', () => {
    assert.ok(architecture.includes('scripts/validate.ts'));
    assert.ok(architecture.includes('wayback_url'));
    assert.ok(!architecture.includes('validate.mjs'));
  });
});

describe('docs/ARCHITECTURE.md (phase 2)', () => {
  it('montre les trois niveaux de règles dans le diagramme Mermaid', () => {
    const block = architecture.match(/```mermaid\n([\s\S]*?)```/);
    assert.ok(block, 'bloc mermaid absent');
    for (const tier of ['règles de fichier', 'règles d\'entrée', 'règles de corpus']) {
      assert.ok(block[1]?.includes(tier), `le diagramme doit montrer « ${tier} »`);
    }
  });

  it('a les ADR 027 à 031 au minimum, sans référence à une décision D-n', () => {
    for (let n = 27; n <= 31; n += 1) {
      assert.match(architecture, new RegExp(`^### ADR-0${n} : `, 'm'), `ADR-0${n} manquant`);
    }
    const adrs = architecture.match(/^### ADR-0(?:2[7-9]|[3-9]\d).*$/gm) ?? [];
    assert.ok(adrs.length >= 5);
    for (const titre of adrs) assert.ok(!titre.includes('(D-'), `titre d'ADR avec (D- : ${titre}`);
  });

  it('consigne les ADR de la phase 4 (pages M1, check-dist, structure fixe)', () => {
    const titres = [
      'cartes à structure fixe, pas à hauteur fixe',
      'pages M1 en vue-modèle pure',
      'statuts, périmètre et copie archivée',
      'pages compatibles CSP',
      'contrôle post-build `check-dist` sans dépendance',
      'un seul fichier de test lance `astro build`',
      'niveaux de lecture par boutons radio',
    ];
    for (const t of titres) {
      assert.match(architecture, new RegExp(`^### ADR-\\d{3} : ${t.replace(/[`.*+?^${}()|[\]\\]/g, '\\$&')}`, 'm'), `ADR « ${t} » manquant`);
    }
    assert.match(architecture, /structure fixe[\s\S]{0,1200}160 %[\s\S]{0,400}Gros caractères/);
    assert.ok(architecture.includes('check-dist'));
  });

  it('consigne chacune des hypothèses A1 à A12 et renvoie à HYPOTHESES', () => {
    assert.ok(architecture.includes('HYPOTHESES'));
    for (const h of HYPOTHESES) {
      assert.ok(new RegExp(`\\*\\*${h.id}\\*\\*`).test(architecture), `hypothèse ${h.id} absente d'ARCHITECTURE`);
    }
    assert.equal(HYPOTHESES.length, 12);
  });

  it('WR-10 : la dette « sondage encore affiché pendant une fenêtre » est consignée comme différée', () => {
    assert.match(architecture, /Dette différée[^\n]*WR-10/);
    assert.match(HYPOTHESES.find((h) => h.id === 'A10')?.choix ?? '', /dette différée/);
  });
});

describe('docs/RUNBOOK.md', () => {
  it('a les bons chemins et commandes', () => {
    for (const needle of [
      'mesures/<candidat>/<slug>.yaml',
      'npm run migrate -- --check',
      'npm run migrate -- --write',
      'gitleaks',
      'droit de réponse',
    ]) {
      assert.ok(runbook.includes(needle), `RUNBOOK doit contenir « ${needle} »`);
    }
    assert.ok(!runbook.includes('<candidat>-<theme>-<slug>'));
  });

  it('documente l’action utilisateur dans les réglages GitHub', () => {
    assert.ok(runbook.includes('Dependabot alerts'));
    assert.ok(runbook.includes('Settings > Code security'));
  });
});

describe('docs/RUNBOOK.md (phase 2)', () => {
  it('a les sections du validateur', () => {
    for (const heading of [
      'Codes du validateur',
      'Verrouiller un identifiant de candidat',
      'Ajouter un piège',
      "Faux positif d'une règle",
      'Mode preview',
    ]) {
      assert.match(runbook, new RegExp(`^#{2,4} ${heading}$`, 'm'), `titre manquant : ${heading}`);
    }
  });

  it('mentionne chaque code du catalogue au moins une fois', () => {
    const manquants = CATALOGUE.map((e) => e.code).filter((code) => !runbook.includes(`\`${code}\``));
    assert.deepEqual(manquants, [], `codes absents du RUNBOOK : ${manquants.join(', ')}`);
  });

  it('explique le verrou append-only vérifié par la CI et les commandes associées', () => {
    for (const needle of ['npm run ids -- --write', 'npm run ids -- --check', '--base', 'attendu.json', 'RTP_MODE']) {
      assert.ok(runbook.includes(needle), `RUNBOOK doit contenir « ${needle} »`);
    }
  });
});

describe('docs/RUNBOOK.md (phase 3, archivage)', () => {
  it('documente l’outil d’archivage et le dépôt privé', () => {
    for (const needle of ['Archiver une source', 'RTP_ARCHIVES_DIR', '--wayback-missing', '--sync-private', '--file']) {
      assert.ok(runbook.includes(needle), `RUNBOOK doit contenir « ${needle} »`);
    }
    assert.match(runbook, /^#{2,4} Archiver une source$/m);
  });
});

describe('fichiers annexes', () => {
  it('.env.example ne fixe plus NODE_VERSION=20', () => {
    assert.ok(!envExample.includes('NODE_VERSION=20'));
  });

  it('archives/README.md renvoie au dépôt privé et au plafond', () => {
    assert.ok(archivesReadme.includes('reveleTonProg-archives'));
    assert.ok(archivesReadme.includes('5 Mo'));
  });

  it('.editorconfig impose 2 espaces', () => {
    assert.ok(editorconfig.includes('indent_size = 2'));
  });
});

describe('phase 3 : documentation', () => {
  it('le README décrit la racine réelle par défaut, l’import et l’archive', () => {
    for (const needle of ['npm run import:datagouv', 'npm run archive', 'RTP_CONTENT_ROOT', 'tests/fixtures/corpus-valide']) {
      assert.ok(readme.includes(needle), `README doit contenir « ${needle} »`);
    }
    assert.ok(/par défaut[^\n]*vrai corpus/i.test(readme), 'README doit dire que le défaut est le vrai corpus');
  });

  it('le RUNBOOK documente import, couverture, archivage et ouverture de la relecture', () => {
    for (const needle of ['Importer les statuts data.gouv', 'Mesurer la couverture', 'Archiver une source', 'Ouvrir la relecture', 'relecture_ouverte']) {
      assert.ok(runbook.includes(needle), `RUNBOOK doit contenir « ${needle} »`);
    }
    assert.ok(!runbook.includes('<candidat>-<theme>-<slug>'));
  });

  it('l’ARCHITECTURE porte les ADR de la phase 3 et le défaut réel dans .env.example', () => {
    for (const n of ['042', '043', '044', '045', '046']) assert.ok(architecture.includes(`### ADR-${n} :`), `ADR-${n} absent`);
    assert.ok(architecture.includes('### ADR-042 : racine par défaut = corpus réel, fixture explicite'));
    assert.ok(/^# RTP_CONTENT_ROOT=tests\/fixtures\/corpus-valide$/m.test(envExample));
    assert.ok(envExample.includes('RTP_ARCHIVES_DIR'));
  });
});

describe('documentation (phase 5)', () => {
  it('README : tests navigateur et URL de test', () => {
    for (const needle of ['npm run e2e', 'npx playwright install chromium', 'site-preview', 'node e2e/serveur.ts']) {
      assert.ok(readme.includes(needle), `README doit contenir « ${needle} »`);
    }
    assert.doesNotMatch(readme, /alignd|spikeelabs/i);
  });

  it('RUNBOOK : e2e, URL de test, droit de réponse complété, étapes juridiques du lot 3', () => {
    for (const needle of ['### Tests navigateur (e2e)', '### URL de test', 'trois jours', 'trois mois', 'article 1-1', 'statut: actif', 'juriste', 'Hetzner Online GmbH']) {
      assert.ok(runbook.includes(needle), `RUNBOOK doit contenir « ${needle} »`);
    }
    const droit = runbook.split('### Droit de réponse')[1]?.split('\n## ')[0] ?? '';
    assert.ok(droit.length > 200 && !droit.includes('À compléter'), 'Droit de réponse non complété');
    assert.doesNotMatch(runbook, /alignd|spikeelabs/i);
  });

  it('ARCHITECTURE : ADR de la phase 5 sans (D- et schéma e2e', () => {
    const titres = [
      'tests navigateur hors de npm test, Chromium seul, serveur gzip maison',
      'pages institutionnelles générées depuis la configuration du validateur',
      'hébergeur prévu ou actif, garde de déploiement',
      'écart du jeu de données : annonce dans un fichier de données, comptes calculés depuis l’instantané haché',
      'URL de test = artefact CI de la build preview, aucun hébergement avant le Lot 3',
      'test croisé simulé : banc journalisé, scénario écrit avant les résultats',
    ];
    for (const t of titres) {
      const re = new RegExp(`^### ADR-\\d{3} : ${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'm');
      assert.match(architecture, re, `ADR « ${t} » manquant`);
    }
    assert.ok(architecture.includes('e2e'));
    assert.ok(architecture.includes('site-preview'));
    assert.doesNotMatch(architecture, /alignd|spikeelabs/i);
  });
});

describe('docs/AUDIT-TEST-CROISE.md (QUAL-06)', () => {
  const audit = read('docs/AUDIT-TEST-CROISE.md');

  it('nomme les trois personas', () => {
    for (const p of ['enfant-10-ans', 'retraite-72-ans', 'journaliste']) assert.ok(audit.includes(`\`${p}\``), `persona ${p} absente`);
  });

  it('tableau des pièges : 7 lignes, une par code §12, sans « à remplir »', () => {
    const table = audit.split('## Données piégées')[1]?.split('\n## ')[0] ?? '';
    const lignes = table.split('\n').filter((l) => /^\| [^|-]/.test(l) && l.includes('--test-name-pattern'));
    assert.equal(lignes.length, 7);
    const codes = ['SOURCE_ABSENTE', 'MOT_INTERDIT', 'SONDAGE_NOTICE_ABSENTE', 'SONDAGE_SOMME_HORS_BORNES', 'SONDAGE_TOUR2_EN_TOUR1', 'CHIFFRE_HORS_SOURCE', 'SONDAGE_FENETRE_BLOCAGE'];
    for (const c of codes) assert.ok(lignes.some((l) => l.includes(`\`${c}\``)), `piège ${c} absent`);
    assert.ok(!table.includes('à remplir'), 'résultat de piège non rempli');
  });

  it('contient un verdict, ni tiret long ni demi-cadratin, aucune mention externe', () => {
    assert.match(audit, /^## Verdict\n\n.*\b(prêt|pas prêt)\b/m);
    assert.doesNotMatch(audit, /[–—]/);
    assert.doesNotMatch(audit, /alignd|spikeelabs/i);
  });

  it('audit/journal.jsonl : non vide, chaque ligne a exactement les 6 clés autorisées', () => {
    const lignes = read('audit/journal.jsonl').trim().split('\n');
    assert.ok(lignes.length > 0 && lignes[0] !== '');
    for (const [i, l] of lignes.entries()) {
      const o = JSON.parse(l) as Record<string, unknown>;
      assert.equal(Object.keys(o).sort().join(), 'chemin,horodatage,niveau,octets,persona,sha256', `ligne ${i + 1}`);
    }
  });

  // DETTE-04 (plan 09-13) : passe refaite sur la build réellement en ligne ; le journal de la première passe est gardé.
  it('passe sur la build en ligne : section, commit de 40 caractères, empreinte de 64, preuves d’identité', () => {
    const debut = audit.indexOf('## Passe du 22 novembre 2026 : build en ligne');
    assert.ok(debut >= 0, 'section de la passe sur la build en ligne absente');
    const section = audit.slice(debut, audit.indexOf('\n## ', debut + 1));
    assert.match(section, /`[0-9a-f]{40}`/, 'commit complet absent');
    assert.match(section, /`[0-9a-f]{64}`/, 'empreinte complète absente');
    assert.ok(section.includes('audit-lire.ts --dist'), 'commande de l’empreinte absente');
    assert.ok(section.includes('0 différence'), 'preuve d’identité avec les pages servies absente');
    assert.ok(section.includes('audit/journal-2026-11-04.jsonl'), 'renvoi au journal de la première passe absent');
  });

  it('audit/journal-2026-11-04.jsonl : 131 lignes à 6 clés ; le journal courant nomme les trois personas', () => {
    const ancien = read('audit/journal-2026-11-04.jsonl').trim().split('\n');
    assert.equal(ancien.length, 131);
    for (const [i, l] of ancien.entries()) {
      assert.equal(Object.keys(JSON.parse(l) as Record<string, unknown>).sort().join(), 'chemin,horodatage,niveau,octets,persona,sha256', `ligne ${i + 1}`);
    }
    const personas = new Set(read('audit/journal.jsonl').trim().split('\n').map((l) => (JSON.parse(l) as { persona: string }).persona));
    for (const p of ['enfant-10-ans', 'retraite-72-ans', 'journaliste']) assert.ok(personas.has(p), `persona ${p} absente du journal courant`);
  });
});

/** Texte d'un ADR : de son titre au titre `### ` suivant (ou à la section `## ` suivante). */
function sectionAdr(numero: string): string {
  const debut = architecture.search(new RegExp(`^### ADR-${numero} : `, 'm'));
  assert.ok(debut >= 0, `ADR-${numero} absent`);
  const finTitre = architecture.indexOf('\n', debut);
  const reste = architecture.slice(debut, finTitre < 0 ? undefined : finTitre + 1);
  const corps = finTitre < 0 ? '' : architecture.slice(finTitre + 1);
  const fin = corps.search(/^#{2,3} /m);
  return reste + (fin < 0 ? corps : corps.slice(0, fin));
}

describe('documentation (phase 7)', () => {
  it('ARCHITECTURE : ADR-053 et ADR-056 de la phase 7 (054, 055, 057 et 058 consignés par la phase 8)', () => {
    assert.match(architecture, /^### ADR-053 : domaine déclaré une seule fois/m);
    assert.match(architecture, /^### ADR-056 : CSS et scripts dans la page, CSP à empreintes/m);
  });

  it('ARCHITECTURE : l\'ADR-037 est marqué remplacé par l\'ADR-056 et garde son début de titre', () => {
    const titre = architecture.match(/^### ADR-037 : .*$/m)?.[0] ?? '';
    assert.ok(titre.startsWith('### ADR-037 : pages compatibles CSP'), titre);
    assert.ok(titre.includes("(remplacée par l'ADR-056)"), titre);
  });

  it('ARCHITECTURE : l\'ADR-056 dit que l\'en-tête Caddy couvre le script d\'ordre, pas la meta', () => {
    const adr = sectionAdr('056');
    for (const needle of ['deploy/caddy/site.caddy', 'en-tête', "script d'ordre", 'insertScriptHash', 'bypassCSP']) {
      assert.ok(adr.includes(needle), `ADR-056 doit contenir « ${needle} »`);
    }
    assert.doesNotMatch(adr, /meta[^.\n]{0,80}(couvre|protège) (le|aussi le) script d'ordre/);
  });

  it('ARCHITECTURE : l\'ADR-051 note que le dépôt est public depuis le 2026-11-04', () => {
    const adr = sectionAdr('051');
    for (const needle of ['2026-11-04', 'public', 'site-preview', 'jamais déployée']) {
      assert.ok(adr.includes(needle), `ADR-051 doit contenir « ${needle} »`);
    }
  });

  it('ARCHITECTURE : l\'ADR-053 décrit la source unique du domaine et sa garde', () => {
    const adr = sectionAdr('053');
    for (const needle of ['config/site.yml', 'RTP_DEPLOIEMENT=1', 'sitemap.xml', 'node scripts/render-caddy.ts']) {
      assert.ok(adr.includes(needle), `ADR-053 doit contenir « ${needle} »`);
    }
  });

  it('RUNBOOK : changer de domaine, bloc Caddy, e2e CSP et bfcache, astro dev', () => {
    assert.match(runbook, /^### Changer de domaine$/m);
    for (const needle of ['node scripts/render-caddy.ts', "channel: 'chromium'", 'bypassCSP', 'astro dev']) {
      assert.ok(runbook.includes(needle), `RUNBOOK doit contenir « ${needle} »`);
    }
  });

  it('RUNBOOK : chaque code de check-dist est documenté', () => {
    const manquants = CODES_CHECK_DIST.filter((code) => !runbook.includes(`\`${code}\``));
    assert.deepEqual(manquants, [], `codes check-dist absents du RUNBOOK : ${manquants.join(', ')}`);
  });

  it('README : domaine dans config/site.yml, bloc Caddy généré', () => {
    for (const needle of ['config/site.yml', 'deploy/caddy/site.caddy']) {
      assert.ok(readme.includes(needle), `README doit contenir « ${needle} »`);
    }
  });
});

/** Texte d'une section du RUNBOOK : de son titre au titre suivant de même niveau ou plus haut. */
function sectionRunbook(titre: string): string {
  const echappe = titre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = runbook.match(new RegExp(`^(#{2,3}) ${echappe}$`, 'm'));
  assert.ok(m && m.index !== undefined, `section « ${titre} » absente du RUNBOOK`);
  const niveau = m[1]?.length ?? 2;
  const corps = runbook.slice(m.index + m[0].length);
  const fin = corps.search(new RegExp(`^#{2,${niveau}} `, 'm'));
  return m[0] + (fin < 0 ? corps : corps.slice(0, fin));
}

describe('documentation (phase 8) : RUNBOOK', () => {
  const titres = [
    '## Déploiement',
    '### Retour arrière',
    "### Gel des scrutins et retrait d'urgence",
    '### Hôte technique (essai)',
    '### Serveur : installer et vérifier',
    '### Environments GitHub',
    '### Bloc Caddy (Phase 8)',
    '## Restauration',
    '## Monitoring',
  ];

  it('a les titres de la chaîne de livraison, sans « (lot 3, à venir) »', () => {
    for (const t of titres) {
      const echappe = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      assert.match(runbook, new RegExp(`^${echappe}$`, 'm'), `titre manquant : ${t}`);
    }
    assert.doesNotMatch(runbook, /lot 3, à venir/);
  });

  it('donne les commandes des scripts et workflows de la Phase 8', () => {
    for (const needle of [
      'rollback.yml',
      'runuser -u deploy',
      'deploy-production',
      'DEPLOY_CIBLE',
      'retrait_urgence',
      'ops/installer-serveur.sh --verifier',
      'ops/valider-caddy.sh',
      'ops/verifier-sites.sh',
      'rtp-tester-restauration',
      'docker compose up -d --no-deps --force-recreate caddy',
      'import /etc/caddy/sites.d/*.caddy',
      'prevent self-review',
    ]) {
      assert.ok(runbook.includes(needle), `RUNBOOK doit contenir « ${needle} »`);
    }
  });

  it('retour arrière : commandes, attente d\'approbation, repli sans GitHub', () => {
    const s = sectionRunbook('Retour arrière');
    for (const needle of [
      'gh workflow run rollback.yml -f cible=essai',
      '-f version=<sha>',
      '/version.json',
      'retour-production',
      'le **rejeter**',
      `ssh keel-vps 'SSH_ORIGINAL_COMMAND="retour essai" runuser -u deploy -- /usr/local/sbin/rtp-deploy-command'`,
      '2 min',
    ]) {
      assert.ok(s.includes(needle), `Retour arrière doit contenir « ${needle} »`);
    }
  });

  it('gel : fenêtres de Paris et retrait d\'urgence justifié', () => {
    const s = sectionRunbook("Gel des scrutins et retrait d'urgence");
    for (const needle of ['17 au 19 avril', '1er au 3 mai 2027', 'heure de Paris', '-f retrait_urgence=true', '-f justification=', '20 caractères']) {
      assert.ok(s.includes(needle), `Gel doit contenir « ${needle} »`);
    }
  });

  it('hôte technique : utilisateurs, noindex, et le point de la Phase 9 sur les Mentions légales', () => {
    const s = sectionRunbook('Hôte technique (essai)');
    for (const needle of ['essai', 'sonde', 'noindex', 'robots.txt', 'Phase 9', 'aucun serveur de l\'éditeur ne reçoit vos visites', 'prevu', 'actif']) {
      assert.ok(s.includes(needle), `Hôte technique doit contenir « ${needle} »`);
    }
  });

  it('serveur : règle D-01, étapes, procédure de recréation et piège du -f seul', () => {
    const s = sectionRunbook('Serveur : installer et vérifier');
    for (const needle of ['--appliquer', '--etape', '/opt/rtp/depot', 'rtp-deploy-command', 'docker-compose.override.yml', '-f docker-compose.yml']) {
      assert.ok(s.includes(needle), `Serveur doit contenir « ${needle} »`);
    }
  });

  it('Environments GitHub : production et sonde, noms des secrets et variables', () => {
    const s = sectionRunbook('Environments GitHub');
    for (const needle of ['production', 'sonde', 'DEPLOY_SSH_KEY', 'DEPLOY_KNOWN_HOSTS', 'DEPLOY_SMOKE_PASS', 'SONDE_PING_URL', 'SONDE_URL', 'main']) {
      assert.ok(s.includes(needle), `Environments GitHub doit contenir « ${needle} »`);
    }
  });

  it('bloc Caddy : faits du serveur réel, plus d\'hypothèses ni d\'Uptime Kuma', () => {
    const s = sectionRunbook('Bloc Caddy (Phase 8)');
    for (const needle of ['2.11.2', 'inode', 'HASH_FACTICE', 'Phase 9']) {
      assert.ok(s.includes(needle), `Bloc Caddy doit contenir « ${needle} »`);
    }
    assert.doesNotMatch(runbook, /Uptime Kuma/);
    assert.doesNotMatch(runbook, /rsync -az --delete/);
    assert.doesNotMatch(s, /Hypothèses à confirmer/);
  });

  it('restauration et monitoring : archive, Vaultwarden, contrôles et alertes simulées', () => {
    const r = sectionRunbook('Restauration');
    for (const needle of ['rtp-sauvegarder', 'rtp-tester-restauration', 'Vaultwarden', 'Hetzner', 'ops/installer-serveur.sh']) {
      assert.ok(r.includes(needle), `Restauration doit contenir « ${needle} »`);
    }
    const m = sectionRunbook('Monitoring');
    for (const needle of ['Healthchecks', 'Telegram', 'vps-battement', 'vps-disque-85', 'vps-disque-92', 'vps-certificat', 'sonde-externe', 'restauration-mensuelle', 'RTP_SEUIL1', 'RTP_SEUIL2', 'RTP_CERT_JOURS', '60 jours']) {
      assert.ok(m.includes(needle), `Monitoring doit contenir « ${needle} »`);
    }
  });

  it('revue mensuelle : lancer le test de restauration et noter le résultat', () => {
    const s = sectionRunbook("Revue mensuelle d'hygiène (15 min, notes dans RETROSPECTIVE.md)");
    assert.ok(s.includes('rtp-tester-restauration'), 'la revue mensuelle doit lancer rtp-tester-restauration');
    assert.ok(s.includes('RETROSPECTIVE.md'));
  });

  it('les sections nouvelles ou réécrites n\'ont ni tiret long ni demi-cadratin', () => {
    for (const t of ['Déploiement', 'Restauration', 'Monitoring']) {
      assert.doesNotMatch(sectionRunbook(t), /[–—]/, `tiret long ou demi-cadratin dans « ${t} »`);
    }
  });
});

describe('documentation (phase 8) : ADR et README', () => {
  it('ARCHITECTURE : ADR-054, 055, 057 et 058, dans l\'ordre numérique autour de l\'ADR-056', () => {
    const position = (n: string): number => architecture.search(new RegExp(`^### ADR-${n} : `, 'm'));
    for (const n of ['054', '055', '057', '058']) assert.ok(position(n) >= 0, `ADR-${n} absent`);
    const ordre = ['053', '054', '055', '056', '057', '058'].map(position);
    assert.deepEqual([...ordre].sort((a, b) => a - b), ordre, 'ADR-053 à 058 hors de l\'ordre numérique');
    assert.equal((architecture.match(/^### ADR-05[4578] : /gm) ?? []).length, 4);
  });

  it('ARCHITECTURE : chaque ADR de la phase 8 a Contexte, Décision, Conséquences et ses mots clés', () => {
    const attendus: Record<string, string[]> = {
      '054': ['releases/<sha>', 'mv -T', 'ids.lock'],
      '055': ['environment', 'RTP_DEPLOIEMENT=1', 'essai', 'DEPLOY_CIBLE'],
      '057': ['caddy validate', 'docker-compose.override.yml', 'sites.d', 'cache long'],
      '058': ['Healthchecks', 'Telegram', 'rtp-tester-restauration'],
    };
    for (const [n, needles] of Object.entries(attendus)) {
      const adr = sectionAdr(n);
      for (const rubrique of ['**Contexte**', '**Décision**', '**Conséquence']) {
        assert.ok(adr.includes(rubrique), `ADR-${n} sans ${rubrique}`);
      }
      for (const needle of needles) assert.ok(adr.includes(needle), `ADR-${n} doit contenir « ${needle} »`);
      assert.doesNotMatch(adr, /[–—]/, `tiret long ou demi-cadratin dans l\'ADR-${n}`);
    }
  });

  it('README : où sont les secrets de la phase 8, sans valeur', () => {
    const s = readme.split('## Où sont les secrets\n')[1]?.split('\n## ')[0] ?? '';
    for (const needle of [
      'production',
      'sonde',
      'DEPLOY_SSH_KEY',
      'DEPLOY_SMOKE_PASS',
      'SONDE_PING_URL',
      '/opt/vaultwarden/.env',
      '/etc/rtp/battement.env',
      '/etc/rtp/restauration.env',
      'Vaultwarden',
    ]) {
      assert.ok(s.includes(needle), `README (secrets) doit contenir « ${needle} »`);
    }
    assert.doesNotMatch(s, /Aucun secret pour l'instant/);
    assert.doesNotMatch(s, /\$2[aby]\$|hc-ping\.com\/[0-9a-f-]{8}|BEGIN OPENSSH/);
    assert.doesNotMatch(s, /[–—]/);
  });
});

describe('documentation (phase 8) : mesure 4G derrière le serveur réel (PERF-02, 08-14)', () => {
  const M = MESURE_SERVEUR_4G;
  const pire = (id: string): number => Math.max(...(M.profils.find((p) => p.id === id)?.mesuresMs ?? [Number.NaN]));
  const attendus = [
    M.date,
    `${pire('slow-4g-lighthouse')} ms au plus en « Slow 4G simulé »`,
    `FCP ${M.lighthouse.fcpMs} ms`,
    `LCP ${M.lighthouse.lcpMs} ms`,
    `Lighthouse ${M.lighthouse.version}`,
    'MESURE_SERVEUR_4G',
  ];
  for (const [nom, doc] of [['README', readme], ['RUNBOOK', runbook]] as const) {
    it(`${nom} : une phrase reprend la date, le pire chiffre « Slow 4G simulé » et Lighthouse (FCP, LCP)`, () => {
      const lignes = doc.split('\n').filter((l) => l.includes(M.date) && l.includes('« Slow 4G simulé »'));
      assert.equal(lignes.length, 1, `${nom} : ${lignes.length} ligne(s) avec ${M.date} et « Slow 4G simulé »`);
      const ligne = lignes[0] as string;
      for (const needle of attendus) assert.ok(ligne.includes(needle), `${nom} doit contenir « ${needle} » dans la phrase de mesure`);
      assert.doesNotMatch(ligne, /[–—]/, `tiret long ou demi-cadratin dans la phrase de mesure du ${nom}`);
    });
  }
});

describe('documentation (phase 9) : RUNBOOK (LEG-03, PUB-01, PUB-02)', () => {
  const TITRES = [
    '### Relire un thème',
    '### Publier un thème',
    "### Retrait d'urgence d'une mesure (moins d'une heure)",
    '### Ouverture publique (Phase 9)',
  ];
  const nom = (t: string): string => t.replace(/^#+ /, '');

  it('a les quatre titres, une fois chacun', () => {
    for (const t of TITRES) {
      const echappe = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      assert.equal((runbook.match(new RegExp(`^${echappe}$`, 'gm')) ?? []).length, 1, `titre absent ou en double : ${t}`);
    }
    assert.equal((runbook.match(/^### Retrait d'urgence d'une mesure/gm) ?? []).length, 1);
    assert.equal((runbook.match(/^### Ouverture publique/gm) ?? []).length, 1);
  });

  it('le retrait d\'urgence est sous « Incidents fréquents » et l\'ancienne section y renvoie', () => {
    const incidents = runbook.split('\n## Incidents fréquents\n')[1]?.split('\n## ')[0] ?? '';
    assert.ok(incidents.includes("### Retrait d'urgence d'une mesure (moins d'une heure)"));
    assert.ok(sectionRunbook('Une mesure publiée sans source').includes("Retrait d'urgence d'une mesure"));
  });

  it('retrait d\'urgence : trois voies dans l\'ordre, piège de la couverture, budget, gel, retour de la mesure', () => {
    const s = sectionRunbook("Retrait d'urgence d'une mesure (moins d'une heure)");
    const ordre = ['rollback.yml', 'relecture -- retirer <candidat>/<slug>', 'relecture -- retirer --theme <id>'].map((n) => s.indexOf(n));
    assert.ok(ordre.every((i) => i >= 0), `une des trois voies manque : ${ordre.join(', ')}`);
    assert.deepEqual([...ordre].sort((a, b) => a - b), ordre, 'les trois voies ne sont pas dans l\'ordre');
    for (const needle of [
      '--case non_precise --sources',
      '--case programme_non_publie',
      'EQUITE_COUVERTURE_INCOHERENTE',
      '-f retrait_urgence=true',
      '-f justification=',
      'Review deployments',
      'Rejeter',
      'relecture -- publier',
      'relecture -- marquer',
      'moins d\'une heure',
      'Budget',
      '| Étape |',
      'secondes',
      'issue',
    ]) {
      assert.ok(s.includes(needle), `Retrait d'urgence doit contenir « ${needle} »`);
    }
  });

  it('gel : calendrier 2027 des deux tours, dernier déploiement sûr, source des dates', () => {
    const s = sectionRunbook("Gel des scrutins et retrait d'urgence");
    for (const needle of ['dimanche 18 avril 2027', 'samedi 17 avril 2027', 'lundi 19 avril 2027', 'dimanche 2 mai 2027', 'samedi 1er mai 2027', 'lundi 3 mai 2027', 'vendredi 16 avril 2027', 'vendredi 30 avril 2027', 'src/lib/dates-tours.ts']) {
      assert.ok(s.includes(needle), `Gel doit contenir « ${needle} »`);
    }
    assert.deepEqual(FENETRES_GEL.map((f) => [f.debut, f.fin]), [['2027-04-17', '2027-04-19'], ['2027-05-01', '2027-05-03']]);
  });

  it('relire un thème : worktree, commandes, registre, notes, cas de dates, cas de travail encore ouverts', () => {
    const s = sectionRunbook('Relire un thème');
    for (const needle of [
      'git worktree add',
      'relecture -- liste',
      'relecture -- servir',
      'relecture -- marquer mesure',
      'relecture -- marquer statut',
      'relecture -- marquer case',
      'relecture -- note',
      '--resoudre',
      'relecture/journal.jsonl',
      'a_revoir',
      'COUVERTURE_VERIFIEE_AVANT_SOURCE',
      'clara-egger',
      'benoit-mathieu',
      'manolo-mlekuz',
      'antoine-mikolajczak',
      'natacha-polony',
      'travail',
    ]) {
      assert.ok(s.includes(needle), `Relire un thème doit contenir « ${needle} »`);
    }
  });

  it('publier un thème : liste blanche, publier, refus, personnes sans statut relu, ligne du relecteur', () => {
    const s = sectionRunbook('Publier un thème');
    for (const needle of [
      'config/publication.yml',
      'themes_ouverts',
      'relecture -- publier',
      '--dry-run',
      'PUBLICATION_THEME_NON_OUVERT',
      'RELECTURE_ABSENTE',
      'CANDIDAT_NON_RELU_EN_PRODUCTION',
      'THEME_HORS_LISTE_BLANCHE',
      'Relue par',
      'Pull request',
      'Review deployments',
    ]) {
      assert.ok(s.includes(needle), `Publier un thème doit contenir « ${needle} »`);
    }
  });

  it('archivage : adoption d\'un instantané Wayback, exception motivée, site qui refuse l\'agent (403)', () => {
    const s = sectionRunbook('Archiver une source');
    for (const needle of ['--wayback-adopter', '--instantane', '--nouvelle-url', 'wayback_exception', 'decide_par', 'tests/rules/sources-wayback.test.ts', 'erwan-rohou-programme-mei', '403', '--file']) {
      assert.ok(s.includes(needle), `Archiver une source doit contenir « ${needle} »`);
    }
  });

  it('droit de réponse : décret 2007-1527, 200 lignes, trois mois, trois jours, art. 1-1', () => {
    const s = sectionRunbook('Droit de réponse');
    for (const needle of ['2007-1527', '200 lignes', 'trois mois', 'trois jours', '1-1', 'accusé de réception', 'prouvant', '3 750 euros', 'issue']) {
      assert.ok(s.includes(needle), `Droit de réponse doit contenir « ${needle} »`);
    }
    assert.doesNotMatch(s, /valeur provisoire en `\.invalid`/);
  });

  it('étapes juridiques : chaque étape est marquée faite, remplacée ou à faire avec son plan', () => {
    const liste = runbook.split('Étapes juridiques')[1]?.split('### Retour arrière')[0] ?? '';
    for (const needle of ['09-08', '09-11', '09-04', 'note de risques signée']) {
      assert.ok(liste.includes(needle), `Étapes juridiques doit contenir « ${needle} »`);
    }
    const etapes = liste.split('\n').filter((l) => /^\d+\. /.test(l));
    assert.equal(etapes.length, 9);
    for (const e of etapes) assert.match(e, /^\d+\. \*\*(Fait|Remplacé|À faire|Sans objet)/, `étape sans marque : ${e.slice(0, 60)}`);
  });

  it('autres sections mises à jour : relecture ouverte, garde de déploiement, git archive, sonde à un jour', () => {
    assert.match(sectionRunbook('Ouvrir la relecture'), /vaut `true` depuis le premier commit de la phase 9/);
    assert.doesNotMatch(runbook, /vaut `false` pendant la phase 3/);
    assert.doesNotMatch(runbook, /Tant que le domaine n'est pas acheté, `config\/site\.yml` garde/);
    const serveur = sectionRunbook('Serveur : installer et vérifier');
    assert.ok(serveur.includes('git archive --format=tar.gz HEAD ops deploy'));
    assert.doesNotMatch(runbook, /tar -C \. -cz ops deploy/);
    const m = sectionRunbook('Monitoring');
    for (const needle of ['1 jour', 'OPS-01', 'battement']) assert.ok(m.includes(needle), `Monitoring doit contenir « ${needle} »`);
  });

  it('ouverture publique : réglages GitHub, écritures du serveur dans l\'ordre, contrôles, suites datées', () => {
    const s = sectionRunbook('Ouverture publique (Phase 9)');
    const ordre = [
      'gh variable delete DEPLOY_URL --env production',
      'gh variable set DEPLOY_CIBLE --body production',
      '-f deployer=true',
      'git archive --format=tar.gz HEAD ops deploy',
      '--etape site-public',
      'ops/valider-caddy.sh',
      'caddy validate',
      'caddy reload',
      'gh variable set DEPLOY_URL --env production --body https://<domaine>',
      'gh variable set SONDE_URL',
      '--etape battement',
      'touch /opt/rtp/essai-retire',
      'rtp-tester-restauration',
    ].map((n) => s.indexOf(n));
    assert.ok(ordre.every((i) => i >= 0), `commande absente : ${ordre.join(', ')}`);
    assert.deepEqual([...ordre].sort((a, b) => a - b), ordre, 'les commandes ne sont pas dans l\'ordre');
    for (const needle of [
      'DEPLOY_CIBLE',
      'DEPLOY_SMOKE_USER',
      'DEPLOY_SMOKE_PASS',
      'SONDE_USER',
      'SONDE_PASS',
      'RTP_HOTE',
      '[ok: retiré]',
      'verifier-sites.sh',
      'www',
      'robots.txt',
      'sitemap.xml',
      'noindex',
      'version.json',
      '31536000',
      'includeSubDomains',
      'preload',
      '7 jours',
      'AAAA',
      'accord',
      'Retour arrière',
    ]) {
      assert.ok(s.includes(needle), `Ouverture publique doit contenir « ${needle} »`);
    }
  });

  it('les commandes du RUNBOOK existent : commandes de relecture, entrées des workflows, options d\'archivage', () => {
    for (const m of runbook.matchAll(/relecture -- (?:--root \S+ )?([a-z]+)/g)) {
      assert.ok((COMMANDES as readonly string[]).includes(m[1] as string), `commande de relecture inconnue : ${m[1]}`);
    }
    const ci = read('.github/workflows/ci.yml');
    const rollback = read('.github/workflows/rollback.yml');
    for (const entree of ['deployer', 'retrait_urgence', 'justification']) assert.match(ci, new RegExp(`^      ${entree}:`, 'm'), `ci.yml sans l'entrée ${entree}`);
    for (const entree of ['cible', 'version', 'retrait_urgence', 'justification']) assert.match(rollback, new RegExp(`^      ${entree}:`, 'm'), `rollback.yml sans l'entrée ${entree}`);
    const archive = read('scripts/archive-source.ts');
    for (const option of ['--wayback-adopter', '--instantane', '--nouvelle-url']) assert.ok(archive.includes(option), `archive-source.ts sans ${option}`);
    const installateur = read('ops/installer-serveur.sh');
    for (const etape of ['site-public', 'battement', 'depot']) assert.ok(installateur.includes(etape));
  });

  it('table check-dist : chaque code y figure une seule fois', () => {
    const table = runbook.split('### Contrôle post-build (check-dist)')[1]?.split('\n### ')[0] ?? '';
    for (const code of CODES_CHECK_DIST) {
      const lignes = table.split('\n').filter((l) => l.startsWith(`| \`${code}\` |`));
      assert.equal(lignes.length, 1, `${code} : ${lignes.length} ligne(s) dans la table check-dist`);
    }
  });

  it('aucun secret, hash, adresse de ping ni adresse IP dans les sections de la phase 9', () => {
    const sections = [...TITRES.map(nom), 'Archiver une source', 'Droit de réponse'].map((t) => sectionRunbook(t)).join('\n');
    assert.doesNotMatch(sections.replaceAll('127.0.0.1', 'boucle-locale').replaceAll('1.1.1.1', 'resolveur-a').replaceAll('9.9.9.9', 'resolveur-b'), /\$2[aby]\$|hc-ping\.com\/[0-9a-f-]{8}|BEGIN OPENSSH|\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/);
  });

  it('les sections nouvelles ou réécrites n\'ont ni tiret long ni demi-cadratin, ni mot interdit', () => {
    const noms = [...TITRES.map(nom), "Gel des scrutins et retrait d'urgence", 'Droit de réponse', 'Archiver une source', 'Serveur : installer et vérifier', 'Ouvrir la relecture'];
    for (const t of noms) {
      const s = sectionRunbook(t);
      assert.doesNotMatch(s, /[–—]/, `tiret long ou demi-cadratin dans « ${t} »`);
      assert.deepEqual(motsInterdits(s, { exempterCitations: false }), [], `mot interdit dans « ${t} »`);
    }
    const liste = runbook.split('Étapes juridiques')[1]?.split('### Retour arrière')[0] ?? '';
    assert.doesNotMatch(liste, /[–—]/);
  });
});

describe('documentation (phase 9) : ADR', () => {
  const ATTENDUS: Record<string, { titre: string; needles: string[] }> = {
    '059': { titre: 'outil de relecture local', needles: ['relecture/journal.jsonl', 'node.range', 'relu', 'publie', 'hors de src/content'] },
    '060': { titre: 'liste blanche de publication', needles: ['config/publication.yml', 'PUBLICATION_THEME_NON_OUVERT', 'THEME_HORS_LISTE_BLANCHE', 'ADR-041', 'CANDIDAT_NON_RELU_EN_PRODUCTION'] },
    '061': { titre: 'exception Wayback motivée', needles: ['wayback_exception', '--wayback-adopter', 'paragraphe'] },
    '062': { titre: 'éditeur non professionnel', needles: ['1-1', 'note de risques', 'domiciliation', 'Hetzner'] },
  };

  it('ARCHITECTURE : ADR-059 à 062 après l\'ADR-058 et avant les dépendances externes, dans l\'ordre', () => {
    const position = (n: string): number => architecture.search(new RegExp(`^### ADR-${n} : `, 'm'));
    const ordre = ['058', '059', '060', '061', '062'].map(position);
    assert.ok(ordre.every((i) => i >= 0), `ADR absent : ${ordre.join(', ')}`);
    assert.deepEqual([...ordre].sort((a, b) => a - b), ordre);
    assert.ok(position('062') < architecture.indexOf('## Dépendances externes critiques'));
    for (const n of Object.keys(ATTENDUS)) assert.equal((architecture.match(new RegExp(`^### ADR-${n} : `, 'gm')) ?? []).length, 1, `ADR-${n} en double`);
  });

  for (const [n, { titre, needles }] of Object.entries(ATTENDUS)) {
    it(`ADR-${n} : titre, Contexte, Décision, Conséquence, mots clés, aucun tiret long`, () => {
      const adr = sectionAdr(n);
      assert.ok(adr.split('\n')[0]?.includes(titre), `titre de l'ADR-${n} sans « ${titre} »`);
      for (const rubrique of ['**Contexte**', '**Décision**', '**Conséquence']) assert.ok(adr.includes(rubrique), `ADR-${n} sans ${rubrique}`);
      for (const needle of needles) assert.ok(adr.includes(needle), `ADR-${n} doit contenir « ${needle} »`);
      assert.doesNotMatch(adr, /[–—]/);
      assert.deepEqual(motsInterdits(adr, { exempterCitations: false }), []);
    });
  }

  it('ADR-049 : note de la phase 9, `actif` conditionne aussi la phrase d\'identité et celle de la sortie d\'erreur', () => {
    const adr = sectionAdr('049');
    assert.ok(adr.includes('Note de la phase 9'));
    assert.ok(adr.includes('phrase d\'identité'));
    assert.ok(adr.includes('sortie d\'erreur'));
  });

  it('le schéma Mermaid reste fermé et unique', () => {
    assert.equal((architecture.match(/^```mermaid$/gm) ?? []).length, 1);
    assert.equal((architecture.match(/^```$/gm) ?? []).length, 1);
  });
});

describe('documentation (phase 10) : import de décembre (IMP-03)', () => {
  const IMPORT = "Import de décembre (remplacé par l'automate)";
  const ANCIEN = 'Importer les statuts data.gouv';
  const script = read('scripts/import-datagouv.ts');
  const scriptsNpm = (JSON.parse(read('package.json')) as { scripts: Record<string, string> }).scripts;

  it('les fenêtres de gel de 2027 restent exactement les deux fenêtres des tours (D-09 : règle écrite, pas de garde technique)', () => {
    assert.deepEqual(FENETRES_GEL.map((f) => [f.debut, f.fin]), [['2027-04-17', '2027-04-19'], ['2027-05-01', '2027-05-03']]);
  });

  it('la liste de contrôle des mises à jour à la main compte huit points et nomme la délégation des points 6 et 7 à l’agent d’IA', () => {
    const s = sectionRunbook(IMPORT);
    const debut = s.indexOf('Liste de contrôle');
    assert.ok(debut >= 0, 'liste de contrôle absente');
    const liste = s.slice(debut);
    const points = [...liste.matchAll(/^\s*(\d+)\.\s+`/gm)].map((m) => Number(m[1]));
    assert.deepEqual(points.slice(0, 8), [1, 2, 3, 4, 5, 6, 7, 8]);
    // Délégation d'Erwan du 2026-11-24 : points 6 et 7 écrits par un agent d'IA, revérifiés par un second agent.
    assert.ok(liste.includes("délégués à l'agent d'IA par Erwan le 2026-11-24"), 'le point 6 doit dater la délégation d’Erwan');
    assert.ok(liste.includes('second agent les revérifie'), 'le point 6 doit exiger la revérification par un second agent');
    assert.ok(liste.includes("Délégué à l'agent d'IA, comme le point 6"), 'le point 7 doit renvoyer à la délégation du point 6');
    for (const f of ['data/dataset-datagouv.yaml', 'data/import/ATTRIBUTION.md', 'LICENSE', 'tests/corpus/dataset-datagouv.test.ts', 'tests/dist/cas/methode.cas.ts', 'README.md', 'docs/COUVERTURE-THEMES.md']) {
      assert.ok(liste.includes(f), `${f} absent de la liste de contrôle`);
    }
  });

  it('chaque option et chaque script cités dans l’import existent dans le code', () => {
    for (const titre of [IMPORT, ANCIEN]) {
      const s = sectionRunbook(titre);
      // Les options qui suivent la commande, jusqu'à la fin du bloc de code en ligne ou de la ligne.
      for (const cmd of s.matchAll(/import:datagouv([^`\n>)]*)/g)) {
        for (const o of (cmd[1] ?? '').matchAll(/(?<![\w-])--([a-z][a-z-]*)/g)) {
          assert.ok(new RegExp(`['\\s{,]${o[1]}'?\\s*:\\s*\\{ type:`).test(script), `option --${o[1]} (section « ${titre} ») absente de scripts/import-datagouv.ts`);
        }
      }
      for (const m of s.matchAll(/npm run (?:-s )?([a-z:-]+)/g)) assert.ok(m[1] !== undefined && m[1] in scriptsNpm, `script npm inconnu : ${m[1]}`);
      for (const m of s.matchAll(/npm run relecture -- (?:--[a-z-]+ \S+ )?([a-z]+)/g)) {
        assert.ok((COMMANDES as readonly string[]).includes(m[1] as string), `commande de relecture inconnue : ${m[1]}`);
      }
    }
  });

  it("l'ancienne section décrit l'outil actuel : --dry-run, --format markdown, --check, « Nouveaux à décider », « Absents du jeu amont »", () => {
    const s = sectionRunbook(ANCIEN);
    for (const needle of ['--dry-run', '--format markdown', '--check', 'Nouveaux à décider', 'Absents du jeu amont']) {
      assert.ok(s.includes(needle), `« ${needle} » absent de la section « ${ANCIEN} »`);
    }
  });

  it('WR-10 : la garde de volume et son option --accepter-absents sont documentées, décision d’Erwan seul', () => {
    const ancien = sectionRunbook(ANCIEN);
    for (const needle of ['--accepter-absents', '20 %', 'jeu vide', 'garde de volume']) assert.ok(ancien.includes(needle), `« ${needle} » absent de « ${ANCIEN} »`);
    const imp = sectionRunbook(IMPORT);
    assert.ok(imp.includes('--accepter-absents'), `--accepter-absents absent de « ${IMPORT} »`);
    const ligne = imp.split('\n').find((l) => l.includes('--accepter-absents')) ?? '';
    assert.match(ligne, /Erwan/);
    assert.match(ligne, /un agent n'ajoute jamais cette option/);
  });

  it('IN-08 : aucun compte de lignes en dur dans la liste de contrôle de l’audit, et l’étape 8 n’annonce pas un nombre périmé', () => {
    // les critères R1 à R11 servent à chaque audit : aucun compte de lignes en dur (le journal daté garde les siens)
    const criteres = read('docs/AUDIT-TEST-CROISE.md').split('\n').filter((l) => /^\| R\d+ \|/.test(l));
    assert.ok(criteres.length >= 11);
    for (const l of criteres) assert.doesNotMatch(l, /\b\d+ sur \d+\b/, l);
  });

  it('WR-02 : une date amont qui recule pour un statut inchangé est une information, et les écarts restants ont leur issue', () => {
    const s = sectionRunbook(ANCIEN);
    for (const needle of ['date amont qui recule', 'information', 'Dérives de source', 'ids_externes.2027etmoi', 'data/dataset-datagouv.yaml']) {
      assert.ok(s.includes(needle), `« ${needle} » absent de la section « ${ANCIEN} »`);
    }
    assert.doesNotMatch(s, /\bE5\b/, 'E5 n’existe plus');
    assert.doesNotMatch(read('scripts/lib/instantane.ts'), /champ: 'date'/, 'plus aucune erreur « date » dans la cohérence');
  });

  it('décision du 2026-12-04 : import à la main abandonné, retenue et gel de décembre retirés', () => {
    const s = sectionRunbook(IMPORT);
    for (const needle of ['2026-12-04', '« Drop the manual import »', 'Mise à jour autonome des statuts']) {
      assert.ok(s.includes(needle), `« ${needle} » absent de la section « ${IMPORT} »`);
    }
    assert.doesNotMatch(runbook, /^### Gel d'import/m);
    for (const interdit of ['13 décembre 2026 à 18:00', '10 décembre 2026 00:00', '15 décembre 2026 à 23:59', 'git worktree add -b import/statuts-2026-12']) {
      assert.ok(!runbook.includes(interdit), `« ${interdit} » ne doit plus figurer dans le RUNBOOK`);
    }
    const debut = architecture.indexOf('### ADR-065 : ');
    const fin = architecture.indexOf('\n## ', debut);
    const adr = architecture.slice(debut, fin < 0 ? undefined : fin);
    assert.ok(adr.includes('Amendement du 2026-12-04'));
  });

  it('aucun tiret long ni demi-long, aucun mot interdit, aucun secret dans les sections de l’import', () => {
    for (const titre of [IMPORT, ANCIEN]) {
      const s = sectionRunbook(titre);
      assert.doesNotMatch(s, /[–—]/, `tiret long ou demi-long dans « ${titre} »`);
      assert.deepEqual(motsInterdits(s, { exempterCitations: false }), [], `mot interdit dans « ${titre} »`);
      assert.doesNotMatch(s, /ghp_|github_pat_|-----BEGIN|password\s*[:=]/i);
    }
  });
});

// IN-08 (revue 09.1) : l'amendement d'ADR-034 nomme la règle qu'il modifie, celle de 04-UI-SPEC (§C4, « equal height
// within a row »), et ne l'attribue pas au texte de M1-08, qui ne parle que de « taille fixe ».
describe('docs/ARCHITECTURE.md : amendement d’ADR-034 (IN-08, revue 09.1)', () => {
  const debut = architecture.indexOf('- **Amendement du 2026-11-13');
  const amendement = architecture.slice(debut, architecture.indexOf('\n', debut));

  it('nomme la règle de hauteur égale de 04-UI-SPEC et dit qu’elle est remplacée', () => {
    assert.ok(debut > 0, 'amendement absent');
    assert.match(amendement, /04-UI-SPEC/);
    assert.match(amendement, /equal height within a row/);
    assert.match(amendement, /remplacée/);
  });

  it('n’attribue pas la hauteur égale au texte de M1-08', () => {
    assert.doesNotMatch(amendement, /l'exigence M1-08, verrouillée à l'origine, est modifiée/);
    assert.match(amendement, /M1-08[^.]*ne parle que de « taille fixe »/);
  });
});

// Phase 9.2 (plan 07, D-12, LOC-04) : CI et déploiement depuis le Mac. La section décrit le code réel : chaque clé de
// CLES_CONFIG, les options et sous-commandes de deploy:local, les codes 0 à 5, et la limite honnête de la phrase tapée.
describe('documentation (phase 9.2) : CI et déploiement depuis le Mac', () => {
  const TITRE = 'CI et déploiement depuis le Mac';
  const section = (): string => sectionRunbook(TITRE);

  it('section de niveau 2, avant « Incidents fréquents », pointée depuis Déploiement et Retour arrière', () => {
    assert.match(runbook, /^## CI et déploiement depuis le Mac$/m);
    assert.ok(runbook.indexOf('\n## CI et déploiement depuis le Mac\n') < runbook.indexOf('\n## Incidents fréquents\n'));
    assert.ok(sectionRunbook('Déploiement').includes('« CI et déploiement depuis le Mac »'));
    assert.ok(sectionRunbook('Retour arrière').includes('npm run deploy:local -- retour'));
  });

  it('commandes, options, fichiers locaux, prérequis et règle D-11', () => {
    const s = section();
    for (const needle of [
      'npm run ci:local',
      'npm run deploy:local',
      '--dry-run',
      '-- etat',
      '-- retour',
      '--forcer',
      '--urgence',
      '--justification',
      'deploiement.env',
      'rtp-deploy-mac',
      'known_hosts-deploy',
      'ssh-keygen -t ed25519',
      'phrase de passe',
      'brew install gitleaks',
      'brew install rsync',
      'RTP_RSYNC',
      'sandbox-exec',
      'deploiements.jsonl',
      '~/.cache/rtp/ci/<commit>.json',
      'D-11',
      '2026-11-18',
      'gratuites',
      '--cle-publique',
      'deux lignes au plus',
      'accord explicite',
      'deployer en production <sha7>',
      'ADR-063',
    ]) {
      assert.ok(s.includes(needle), `${TITRE} doit contenir « ${needle} »`);
    }
  });

  it('chaque clé du fichier local (CLES_CONFIG) figure dans la section, valeurs factices en .invalid', () => {
    const s = section();
    for (const cle of CLES_CONFIG) assert.ok(s.includes(`\`${cle}\``), `clé ${cle} absente de la section`);
    assert.match(s, /RTP_HOTE=[a-z.-]+\.invalid/);
  });

  it('codes de sortie 0 à 5 du déploiement, et ceux de ci:local, etat et retour', () => {
    const s = section();
    const codes = s.split('Codes de sortie de `deploy:local`')[1]?.split('\n')[0] ?? '';
    for (const n of ['0', '1', '2', '3', '4', '5']) assert.match(codes, new RegExp(`(: |; )${n} `), `code ${n} absent de la ligne des codes`);
    assert.ok(s.includes('Codes : 0 toutes les étapes lancées sont vertes'));
    assert.ok(s.includes('Codes : 0 état lu et cohérent'));
    assert.ok(s.includes('Codes : 0 fait et vérifié'));
  });

  it('dit que la répétition à blanc ne contacte jamais le serveur, et la règle pour les agents', () => {
    const s = section();
    assert.ok(s.includes('La répétition à blanc ne contacte jamais le serveur'));
    const agents = sectionRunbook('Règle pour les agents');
    for (const needle of ['--dry-run', '`script`', '`expect`', 'pseudo-terminal', 'premier `etat` réel', 'Erwan']) {
      assert.ok(agents.includes(needle), `Règle pour les agents doit contenir « ${needle} »`);
    }
  });

  it('limites connues écrites : sandbox-exec déprécié, nettoyage sur Ctrl-C (WR-05), reçu partiel, tests sautés sous Linux', () => {
    const s = section();
    for (const needle of ['déprécié', 'retire le worktree temporaire et la copie de la build', 'reçu partiel (`--etapes`) écrase le reçu complet', 'sous Linux']) {
      assert.ok(s.includes(needle), `${TITRE} doit contenir « ${needle} »`);
    }
  });

  it('aucune adresse IPv4, aucun domaine du site, ni tiret long, ni demi-cadratin, ni mot interdit', () => {
    const s = section();
    assert.doesNotMatch(s, /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/);
    const domaine = loadSiteConfig(ROOT).domaine;
    assert.ok(!s.toLowerCase().includes(domaine.toLowerCase()), 'le domaine du site apparaît dans la section');
    assert.doesNotMatch(s, /[–—]/);
    assert.deepEqual(motsInterdits(s, { exempterCitations: false }), []);
  });

  it('ADR-063 après l’ADR-062 : choix d’Erwan, barrière réelle, limite honnête de la phrase, D-11', () => {
    const position = (n: string): number => architecture.search(new RegExp(`^### ADR-${n} : `, 'm'));
    assert.ok(position('062') < position('063'));
    assert.ok(position('063') < architecture.indexOf('## Dépendances externes critiques'));
    assert.equal((architecture.match(/^### ADR-063 : /gm) ?? []).length, 1);
    const adr = sectionAdr('063');
    for (const rubrique of ['**Contexte**', '**Décision**', '**Conséquence']) assert.ok(adr.includes(rubrique), `ADR-063 sans ${rubrique}`);
    for (const needle of [
      'protège contre l\'erreur, pas contre un attaquant',
      'La barrière réelle est la phrase de passe de la clé',
      'sandbox-exec',
      'rsync 3',
      'deux lignes au plus',
      'ne contacte jamais le serveur',
      'D-11',
      'gratuites',
    ]) {
      assert.ok(adr.includes(needle), `ADR-063 doit contenir « ${needle} »`);
    }
    assert.doesNotMatch(adr, /[–—]/);
    assert.deepEqual(motsInterdits(adr, { exempterCitations: false }), []);
  });

  it('README : les deux commandes, le renvoi au RUNBOOK, le fichier local et la clé à phrase de passe', () => {
    for (const needle of ['npm run ci:local', 'npm run deploy:local', '« CI et déploiement depuis le Mac »', '~/.config/rtp/deploiement.env', 'rtp-deploy-mac', 'phrase de passe']) {
      assert.ok(readme.includes(needle), `README doit contenir « ${needle} »`);
    }
  });

  it('port e2e pris (quick 261204-ibm) : messages du code, arrêt de tout l\'arbre, ci_inachevee à jour', () => {
    const s = section();
    for (const needle of [MESSAGE_ETRANGER, MESSAGE_EN_COURS, 'is already used', '4173', '4174', 'lsof -nP -iTCP:4173 -sTCP:LISTEN', "tout l'arbre"]) {
      assert.ok(s.includes(needle), `section « ${TITRE} » doit contenir « ${needle} »`);
    }
    assert.ok(sectionRunbook('Tests navigateur (e2e)').includes(MESSAGE_ETRANGER));
    assert.ok(!sectionRunbook('Mise à jour autonome des statuts').includes('tout le groupe de processus de la première exécution'));
  });
});

describe('documentation (phase 10.1) : veille des candidatures', () => {
  const section = (): string => sectionRunbook('Veille des candidatures');

  it('section de niveau 2 avant « Incidents fréquents », sous-sections attendues', () => {
    assert.match(runbook, /^## Veille des candidatures$/m);
    assert.ok(runbook.indexOf('\n## Veille des candidatures\n') < runbook.indexOf('\n## Incidents fréquents\n'));
    for (const t of ['Ce que fait la veille', 'Lire le rapport', 'Alertes', 'Installer (Erwan, une fois)', 'De la décision à la pull request', 'Pannes', 'Retirer', 'Règle pour les agents']) {
      assert.match(section(), new RegExp(`^### ${t.replace(/[()]/g, '\\$&')}$`, 'm'), t);
    }
  });

  it('chaque sous-commande citée existe, et chaque sous-commande est documentée', () => {
    const s = section();
    const citees = [...s.matchAll(/npm run veille -- ([a-z]+)/g)].map((m) => m[1] as string);
    assert.ok(citees.length > 0);
    for (const c of citees) assert.ok((SOUS_COMMANDES_VEILLE as readonly string[]).includes(c), `sous-commande inconnue : ${c}`);
    for (const c of SOUS_COMMANDES_VEILLE.filter((x) => x !== 'lancer')) assert.ok(s.includes(`npm run veille -- ${c}`), `${c} non documentée`);
  });

  it('heures, étiquette launchd, services du Trousseau et motifs conformes au code, plus de gel d’import', () => {
    const s = section();
    for (const h of HEURES) assert.ok(s.includes(`${h} h`), `${h} h`);
    assert.ok(s.includes(LABEL));
    for (const v of Object.values(SERVICES)) assert.ok(s.includes(v), v);
    for (const m of MOTIFS_RENONCEMENT) assert.ok(s.includes(`\`${m}\``), m);
    assert.ok(!s.includes('13 décembre 2026'));
    assert.ok(s.includes('ralliement') && s.includes('sans nommer la candidature soutenue'));
  });

  it('aucun secret, aucun tiret long, aucun mot interdit ; la règle des agents interdit decider', () => {
    const s = section();
    assert.doesNotMatch(s, /[–—]/);
    assert.deepEqual(motsInterdits(s, { exempterCitations: false }), []);
    assert.doesNotMatch(s, /\b\d{6,}:[A-Za-z0-9_-]{20,}\b/, 'jeton Telegram');
    assert.doesNotMatch(s, /hc-ping\.com\/[0-9a-f-]{20,}/, 'adresse de ping');
    assert.match(section().slice(section().indexOf('### Règle pour les agents')), /ne lance jamais `decider`/);
  });

  it('ADR-064, README, contrôle Healthchecks du Monitoring', () => {
    assert.match(architecture, /^### ADR-064 : veille des candidatures/m);
    for (const n of ['npm run veille', '« Veille des candidatures »', 'rtp-veille-telegram-jeton']) assert.ok(readme.includes(n), n);
    assert.ok(sectionRunbook('Monitoring').includes('`veille-candidatures`'));
  });
});

describe('documentation (phase 10.3) : règles d’écriture et comptes', () => {
  const titre = "Import de décembre (remplacé par l'automate)";
  it('le README n’annonce aucun compte écrit en dur', () => {
    assert.doesNotMatch(readme, /\b\d+ (candidats importés|personnalités)\b/);
  });
  it('le RUNBOOK cite D-02 et la délégation, et garde l’interdiction pour les agents interactifs', () => {
    assert.ok(!runbook.includes("Aucun agent n'écrit jamais une entrée sur une personne"));
    const s = sectionRunbook(titre);
    assert.ok(s.includes("Aucun agent interactif n'écrit une entrée sur une personne"));
    assert.ok(s.includes('D-02'));
    assert.ok(s.includes('2026-11-24'));
  });
  it('les paragraphes modifiés n’ont ni tiret long ni mot interdit', () => {
    const l = runbook.split('\n').filter((x) => x.includes("Aucun agent interactif n'écrit") || x.includes('Pour une nouvelle personne, la ligne de'));
    assert.equal(l.length, 2);
    for (const x of l) {
      assert.doesNotMatch(x, /[–—]/);
      assert.deepEqual(motsInterdits(x, { exempterCitations: false }), []);
    }
  });
});

describe('documentation (phase 10.3) : mise à jour autonome des statuts', () => {
  const titre = 'Mise à jour autonome des statuts';
  const section = sectionRunbook(titre);
  const sousTitres = [
    "Ce que fait l'automate",
    'Codes et alertes',
    "Mise en service (session principale, accord d'Erwan)",
    "Interrupteur d'arrêt",
    'Retirer la clé automatique',
    'Pannes',
    'Reprise des brouillons',
    'Revue des mesures',
    'Ouverture des thèmes',
    'Questions à confirmer par Erwan',
    'Règle pour les agents',
  ];
  const sous = (t: string): string => {
    const m = section.match(new RegExp(`^### ${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'));
    assert.ok(m && m.index !== undefined, `sous-section « ${t} » absente de « ${titre} »`);
    const corps = section.slice(m.index + m[0].length);
    const fin = corps.search(/^### /m);
    return fin < 0 ? corps : corps.slice(0, fin);
  };

  it('la section est entre « Veille des candidatures » et « Incidents fréquents », sous-sections dans l’ordre', () => {
    const pos = (t: string): number => runbook.search(new RegExp(`^## ${t}$`, 'm'));
    assert.ok(pos('Veille des candidatures') < pos(titre), 'après la veille');
    assert.ok(pos(titre) < pos('Incidents fréquents'), 'avant les incidents');
    let dernier = -1;
    for (const t of sousTitres) {
      const i = section.indexOf(`\n### ${t}\n`);
      assert.ok(i > dernier, `sous-section « ${t} » absente ou hors ordre`);
      dernier = i;
    }
  });

  it('sources longues (quick 261203-0kr) : extraits autour du nom, contrôles sur la page entière', () => {
    const s = sous("Ce que fait l'automate");
    assert.ok(s.includes('page entière'), '« page entière » absent');
    assert.ok(s.includes('autour de chaque mention du nom'), '« autour de chaque mention du nom » absent');
  });

  it('ci:local (quick 261203-0kr) : ci_inachevee, délais de 105 puis 120 min dits dans Pannes et conformes au code', () => {
    const s = sous('Pannes');
    for (const x of ['ci_inachevee', '105 min', '120 min']) assert.ok(s.includes(x), `« ${x} » absent de « Pannes »`);
    assert.equal(DELAI_CI_MS, 105 * 60_000);
    assert.equal(DELAI_CI_REESSAI_MS, 120 * 60_000);
  });

  it('mise en ligne de main (quick 261203-ch6) : décision datée, codes, pannes, constat CHEMINS_HORS_SITE', () => {
    const f = sous("Ce que fait l'automate");
    for (const x of ['2026-12-03', 'Let the automation deploy']) assert.ok(f.includes(x), `« ${x} » absent de « Ce que fait l'automate »`);
    const c = sous('Codes et alertes');
    assert.ok(c.includes('`main_en_ligne`'), 'code main_en_ligne absent du tableau');
    assert.ok(!c.includes('mise en ligne manuelle `deploy:local` d\'abord'), 'ancienne consigne de main_non_deploye encore présente');
    const p = sous('Pannes');
    for (const x of ['main_non_deploye', 'CHEMINS_HORS_SITE', 'scripts/lib/veille/']) assert.ok(p.includes(x), `« ${x} » absent de « Pannes »`);
    assert.ok(!section.includes('la garde `main_non_deploye` bloque l\'automate'), 'ancienne phrase sur main_non_deploye encore présente');
  });

  it('reprise des brouillons (quick 261208-gbf) : marqueur, compteurs, --reprendre, alerte unique, conformes au code', () => {
    const s = sous('Reprise des brouillons');
    for (const x of ['2026-12-08', 'reprise_epuisee', '--reprendre', 'git blame', 'automate@exemple.invalid', '3 tentatives', 'à blanc', 'npm run relecture -- marquer statut']) {
      assert.ok(s.includes(x), `« ${x} » absent de « Reprise des brouillons »`);
    }
    assert.equal(TENTATIVES_MAX, 3);
    assert.equal(REPRISES_MAX_PAR_PASSAGE, 3);
    assert.ok(sous('Pannes').includes('Reprise des brouillons'), 'renvoi depuis « Pannes »');
    assert.ok(section.includes('`réserve : statut non relu <fiche> (reprise_epuisee)`'), 'ligne de réserve absente du tableau');
  });

  it('revue des mesures (quick 261211-3o6) : demande datée, plafonds, compteurs, relecteur, conformes au code', () => {
    const s = sous('Revue des mesures');
    for (const x of ['2026-12-11', 'revue_epuisee', '--reprendre', '15 mesures', '3 USD', "deux agents d'IA Claude", 'à blanc', 'npm run relecture -- marquer mesure']) {
      assert.ok(s.includes(x), `« ${x} » absent de « Revue des mesures »`);
    }
    for (const x of ['revue_mesures_active', '2026-12-12', 'revue des mesures désactivée', 'auto-desactive', 'échec fermé']) {
      assert.ok(s.includes(x), `« ${x} » absent de « Revue des mesures » (interrupteur)`);
    }
    assert.equal(REVUE_MESURES_MAX_PAR_PASSAGE, 15);
    assert.equal(BUDGET_REVUE_MESURES_USD, 3);
    assert.equal(REVUE_TENTATIVES_MAX, 3);
    assert.ok(sous('Pannes').includes('Revue des mesures'), 'renvoi depuis « Pannes »');
    assert.ok(section.includes('`réserve : mesure non relue <mesure> (revue_epuisee)`'), 'ligne de réserve absente du tableau');
    assert.ok(section.includes('`réserve : mesure non relue <mesure> (ecriture_refusee)`'), 'ligne de réserve ecriture_refusee absente du tableau');
    assert.doesNotMatch(s, /[\u2013\u2014]/);
    assert.deepEqual(motsInterdits(s, { exempterCitations: false }), []);
  });

  it('ouverture des thèmes (quick 261211-4n4) : demande datée, drapeaux, sujet, blocage, retour arrière', () => {
    const s = sous('Ouverture des thèmes');
    for (const x of ['2026-12-11', 'theme_ouvert', 'theme_bloque', 'config/automate.yml', 'ouverture_automatique', 'ecartement_autorise', 'publication(theme):', '--reprendre', 'à blanc', 'retirer --theme']) {
      assert.ok(s.includes(x), `« ${x} » absent de « Ouverture des thèmes »`);
    }
    assert.ok(s.includes('`réserve : thème bloqué <id> : <cible> (<raison>)`'), 'ligne de réserve absente de « Ouverture des thèmes »');
    assert.ok(section.includes('`réserve : thème ouvert <id> : <n> mesure(s)`'), 'ligne de réserve theme_ouvert absente du tableau');
    assert.ok(sous('Pannes').includes('Ouverture des thèmes'), 'renvoi depuis « Pannes »');
    assert.doesNotMatch(s, /[\u2013\u2014]/);
    assert.deepEqual(motsInterdits(s, { exempterCitations: false }), []);
  });

  it('chaque code de l’automate figure entre backquotes dans « Codes et alertes »', () => {
    const s = sous('Codes et alertes');
    for (const c of [...CODES_ISSUE, ...CODES_ARRET]) assert.ok(s.includes(`\`${c}\``), `code « ${c} » absent de « Codes et alertes »`);
  });

  it('chaque option, script et sous-commande cités existent dans le code', () => {
    const installeur = read('ops/installer-serveur.sh');
    const veille = read('scripts/veille.ts');
    const pkg = read('package.json');
    for (const o of ['--cle-publique-auto', '--etape']) assert.ok(installeur.includes(o), `${o} absent de ops/installer-serveur.sh`);
    for (const o of ['--reprendre', '--sonde-agent', '--sonde-push', '--sans-alerte']) {
      assert.ok(section.includes(o), `${o} non cité au RUNBOOK`);
      assert.ok(veille.includes(o), `${o} absent de scripts/veille.ts`);
    }
    assert.ok(pkg.includes('"deploy:auto"'), 'script npm deploy:auto absent');
    assert.ok(installeur.includes('rtp-capacite: auto-v1'), 'marqueur de capacité absent du script serveur');
    const citees = [...section.matchAll(/npm run veille -- ([a-z]+)/g)].map((m) => m[1] ?? '');
    assert.ok(citees.length > 0);
    for (const c of citees) assert.ok((SOUS_COMMANDES_VEILLE as readonly string[]).includes(c), `sous-commande inconnue : ${c}`);
  });

  it('mise en service : étape commande avant la clé automatique, sondes avant le marqueur, marqueur en dernier', () => {
    const s = sous("Mise en service (session principale, accord d'Erwan)");
    assert.ok(s.includes('son retour arrière sont montrés à Erwan'), 'retour arrière montré avant chaque écriture serveur');
    const iCommande = s.indexOf('--etape commande');
    const iAuto = s.indexOf('--cle-publique-auto');
    assert.ok(iCommande >= 0 && iAuto >= 0 && iCommande < iAuto, '--etape commande doit précéder --cle-publique-auto');
    const iMarqueur = s.indexOf('touch ~/.config/rtp/auto-actif');
    assert.ok(iMarqueur > s.indexOf('--sonde-agent') && iMarqueur > s.indexOf('--sonde-push'), 'sondes avant le marqueur');
    const etapes = [...s.matchAll(/^(\d+)\. (.*)$/gm)];
    const derniere = etapes[etapes.length - 1];
    assert.ok(derniere?.[2]?.includes('auto-actif'), 'le marqueur est créé à la dernière étape');
    assert.equal(etapes.filter((e) => e[2]?.includes('touch ~/.config/rtp/auto-actif')).length, 1);
  });

  it('retrait de la clé automatique : commande sans --cle-publique-auto, fichiers, marqueur, interrupteur, launchd', () => {
    const s = sous('Retirer la clé automatique');
    const lignes = s.split('\n').filter((l) => l.includes('--etape utilisateur'));
    assert.ok(lignes.length >= 1, 'commande --etape utilisateur absente');
    for (const l of lignes) assert.ok(!l.includes('--cle-publique-auto'), 'la commande de retrait ne doit pas citer --cle-publique-auto');
    for (const n of ['rtp-deploy-auto', 'deploiement-auto.env', 'push-auto.env', 'agent-claude.env', 'auto-actif', 'auto-desactive', 'launchctl']) {
      assert.ok(s.includes(n), `« ${n} » absent de « Retirer la clé automatique »`);
    }
  });

  it('questions : réponse n° 1 tranchée le 2026-12-04, plus de retenue de décembre', () => {
    const q = sous('Questions à confirmer par Erwan');
    assert.ok(q.includes('2026-12-04') && q.includes('« Drop the manual import »'));
    assert.ok(!section.includes('10 décembre 2026 00:00'));
    assert.ok(!sous('Codes et alertes').includes('retenue en cours'));
  });

  it('la section n’a ni tiret long ni mot interdit, ni jeton, ni valeur de jeton d’agent', () => {
    assert.doesNotMatch(section, /[–—]/);
    assert.deepEqual(motsInterdits(section, { exempterCitations: false }), []);
    assert.doesNotMatch(section, /\b\d{6,}:[A-Za-z0-9_-]{20,}\b/);
    assert.doesNotMatch(section, /CLAUDE_CODE_OAUTH_TOKEN=[^<\s`]/);
    assert.ok(sous('Règle pour les agents').includes('ne crée ni `auto-actif` ni la clé'));
  });

  it('ADR-065 unique, après ADR-064, avec les décisions et le risque résiduel', () => {
    assert.equal((architecture.match(/^### ADR-065 : /gm) ?? []).length, 1);
    assert.ok(architecture.indexOf('### ADR-065 : ') > architecture.indexOf('### ADR-064 : '));
    const debut = architecture.indexOf('### ADR-065 : ');
    const fin = architecture.indexOf('\n## ', debut);
    const adr = architecture.slice(debut, fin < 0 ? undefined : fin);
    for (const n of ['**Contexte**', '**Décision**', '**Conséquence**', 'D-01', 'D-02', 'D-03', 'D-04', '--auto', 'avance rapide', '--tools', 'risque résiduel']) {
      assert.ok(adr.includes(n), `ADR-065 doit contenir « ${n} »`);
    }
  });

  // Quick 261201-f0h : réponse n° 4 tranchée par Erwan le 2026-12-01.
  it('questions : réponse n° 4 tranchée le 2026-12-01, citation exacte, règle par défaut', () => {
    const q = sous('Questions à confirmer par Erwan');
    assert.ok(q.includes('2026-12-01'));
    assert.ok(q.includes("« Ça ne me va pas. Les décisions de désistement ou d'entrée en campagne devraient provoquer une mise à jour automatique de la base de données du site. »"));
    assert.ok(q.includes('`retrait`') && q.includes('`non_candidat`'));
    assert.ok(!q.includes('réservé à Erwan'));
  });

  it('codes et alertes : plus de ligne motif_a_decider ni date_au_mois, réserves documentées', () => {
    const s = sous('Codes et alertes');
    assert.doesNotMatch(s, /^\| `motif_a_decider`/m);
    assert.doesNotMatch(s, /^\| `date_au_mois`/m);
    assert.ok(s.includes('réserve : motif'));
    for (const l of ['réserve : statut non relu', 'réserve : identité par repli']) assert.ok(s.includes(l), l);
  });

  it('règle des agents de la veille : decider interdit, motifs écrits par l’automate seul', () => {
    const r = sectionRunbook('Veille des candidatures');
    const regle = r.slice(r.indexOf('### Règle pour les agents'));
    assert.match(regle, /ne lance jamais `decider`/);
    assert.ok(regle.includes('jamais par un agent interactif'));
    assert.ok(regle.includes('2026-12-01'));
  });

  it('ADR-065 : amendement du 2026-12-01', () => {
    const debut = architecture.indexOf('### ADR-065 : ');
    const fin = architecture.indexOf('\n## ', debut);
    const adr = architecture.slice(debut, fin < 0 ? undefined : fin);
    assert.ok(adr.includes('Amendement du 2026-12-01'));
    assert.doesNotMatch(adr, /[\u2013\u2014]/);
    assert.deepEqual(motsInterdits(adr, { exempterCitations: false }), []);
  });

  it('REQUIREMENTS : AUTO-01 à AUTO-04 dans le texte et la traçabilité', () => {
    const req = read('.planning/REQUIREMENTS.md');
    for (const i of [1, 2, 3, 4]) {
      assert.ok(req.includes(`**AUTO-0${i}**`), `AUTO-0${i} absente du texte`);
      assert.match(req, new RegExp(`\\| AUTO-0${i} \\| Phase 10\\.3 \\|`));
    }
  });
});

// Quick 261201-wmq : sortie des thèmes après un désistement (ADR-066).
describe('documentation (quick 261201-wmq) : sortie des thèmes après un désistement', () => {
  it('RUNBOOK : section dédiée, distincte du retrait d’urgence, sans tiret long ni mot interdit', () => {
    assert.equal((runbook.match(/^### Sortie des thèmes après un désistement$/gm) ?? []).length, 1);
    const s = sectionRunbook('Sortie des thèmes après un désistement');
    for (const needle of ["Retrait d'urgence d'une mesure (moins d'une heure)", 'mesures ignorées', 'réserve : mesures retirées des thèmes', 'Automate it, then publish', 'ADR-041', 'Ne se présente pas']) {
      assert.ok(s.includes(needle), `Sortie des thèmes doit contenir « ${needle} »`);
    }
    assert.doesNotMatch(s, /[\u2013\u2014]/);
    assert.deepEqual(motsInterdits(s, { exempterCitations: false }), []);
    // Placée dans la partie « Publier un thème », juste avant « Archiver une source ».
    assert.ok(runbook.indexOf('### Publier un thème') < runbook.indexOf('### Sortie des thèmes après un désistement'));
    assert.ok(runbook.indexOf('### Sortie des thèmes après un désistement') < runbook.indexOf('### Archiver une source'));
  });

  it('RUNBOOK : publier ne refuse plus une mesure hors périmètre, la table des réserves a la ligne de sortie', () => {
    const p = sectionRunbook('Publier un thème');
    assert.ok(!p.includes("mesure d'un candidat hors du périmètre d'équité"));
    assert.ok(p.includes('mesures ignorées'));
    const codes = sectionRunbook('Codes et alertes');
    assert.ok(codes.includes('| `réserve : mesures retirées des thèmes <fiche> : <N>` |'));
    assert.ok(sectionRunbook('Lire le rapport').includes('Sortie des thèmes après un désistement'));
  });

  it('ADR-066 : unique, entre l’ADR-065 et les dépendances externes, rubriques et mots clés', () => {
    assert.equal((architecture.match(/^### ADR-066 : /gm) ?? []).length, 1);
    const position = (n: string): number => architecture.search(new RegExp(`^### ADR-${n} : `, 'm'));
    assert.ok(position('065') < position('066'));
    assert.ok(position('066') < architecture.indexOf('## Dépendances externes critiques'));
    const adr = sectionAdr('066');
    assert.ok(adr.split('\n')[0]?.includes('sortie des thèmes après un désistement'));
    for (const rubrique of ['**Contexte**', '**Décision**', '**Conséquence**']) assert.ok(adr.includes(rubrique), `ADR-066 sans ${rubrique}`);
    for (const needle of ['cases gardées', 'dansPerimetre', 'mesures_retirees', 'PILOTE_HORS_PERIMETRE', '2026-12-01', 'ADR-041']) assert.ok(adr.includes(needle), `ADR-066 doit contenir « ${needle} »`);
    assert.doesNotMatch(adr, /[\u2013\u2014]/);
    assert.deepEqual(motsInterdits(adr, { exempterCitations: false }), []);
  });
});

// Quick 261211-3qg : recherche d'un thème ou d'un candidat (ADR-067).
describe('documentation (quick 261211-3qg) : recherche d’un thème ou d’un candidat', () => {
  it('ADR-067 : unique, après l’ADR-066 et avant les dépendances externes, rubriques et mots clés', () => {
    assert.equal((architecture.match(/^### ADR-067 : /gm) ?? []).length, 1);
    const position = (n: string): number => architecture.search(new RegExp(`^### ADR-${n} : `, 'm'));
    assert.ok(position('066') < position('067'));
    assert.ok(position('067') < architecture.indexOf('## Dépendances externes critiques'));
    const adr = sectionAdr('067');
    assert.ok(adr.split('\n')[0]?.includes('recherche d'));
    for (const rubrique of ['**Contexte**', '**Décision**', '**Conséquence**']) assert.ok(adr.includes(rubrique), `ADR-067 sans ${rubrique}`);
    for (const needle of ['Index en HTML plutôt qu', 'Repli sans JavaScript', 'ni `name` ni `action`', 'Même ensemble que `/candidats/`', 'Ordre non classé', 'render-caddy.ts', 'AVANT la mise en ligne', 'dégradation douce', 'RUNBOOK']) {
      assert.ok(adr.includes(needle), `ADR-067 doit contenir « ${needle} »`);
    }
    assert.doesNotMatch(adr, /[–—]/);
    assert.deepEqual(motsInterdits(adr, { exempterCitations: false }), []);
  });

  it('RUNBOOK : la section des scripts dit que le bloc Caddy du serveur doit porter la nouvelle empreinte avant la mise en ligne', () => {
    const s = sectionRunbook('Modifier un script de src/scripts/');
    for (const needle of ['AVANT la mise en ligne', 'ADR-067', 'Bloc Caddy (Phase 8)', 'site-public', 'caddy reload']) assert.ok(s.includes(needle), `section des scripts : « ${needle} » manquant`);
    assert.doesNotMatch(s, /[–—]/);
  });
});

describe('documentation (quick 261211-dei) : bloc de commandes de la page thème', () => {
  it('ADR-068 : unique, après l’ADR-067 et avant les dépendances externes, rubriques et mots clés', () => {
    assert.equal((architecture.match(/^### ADR-068 : /gm) ?? []).length, 1);
    const position = (n: string): number => architecture.search(new RegExp(`^### ADR-${n} : `, 'm'));
    assert.ok(position('067') < position('068'));
    assert.ok(position('068') < architecture.indexOf('## Dépendances externes critiques'));
    const adr = sectionAdr('068');
    assert.ok(adr.split('\n')[0]?.includes('une barre'));
    for (const rubrique of ['**Contexte**', '**Décision**', '**Conséquence**']) assert.ok(adr.includes(rubrique), `ADR-068 sans ${rubrique}`);
    for (const needle of ['Une barre plutôt que quatre blocs', 'DESCRIPTIONS_NIVEAUX', 'Aucun ordre CSS', '`commandes`', 'bouton à bord net', 'agents simulés', '2 681 octets', 'Deux propositions de texte']) {
      assert.ok(adr.includes(needle) || adr.toLowerCase().includes(needle.toLowerCase()), `ADR-068 doit contenir « ${needle} »`);
    }
    assert.doesNotMatch(adr, /[–—]/);
    assert.deepEqual(motsInterdits(adr, { exempterCitations: false }), []);
  });
});

// Quick 261211-c19 : documentation de la revue et de l'ouverture automatiques (PR C, ADR-069 ; numéro 067 pris par la recherche, quick 261211-3qg).
describe('documentation (quick 261211-c19) : revue et ouverture automatiques', () => {
  const titre = 'Revue et ouverture automatiques';
  const statuts = sectionRunbook('Mise à jour autonome des statuts');
  const sousStatuts = (t: string): string => {
    const m = statuts.match(new RegExp(`^### ${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'));
    assert.ok(m && m.index !== undefined, `sous-section « ${t} » absente de « Mise à jour autonome des statuts »`);
    const corps = statuts.slice(m.index + m[0].length);
    const fin = corps.search(/^### /m);
    return fin < 0 ? corps : corps.slice(0, fin);
  };
  const s = sousStatuts(titre);
  const adr069 = (): string => sectionAdr('069');

  it('sous-section unique, entre « Pannes » et « Reprise des brouillons », décision citée et datée', () => {
    assert.equal((runbook.match(/^### Revue et ouverture automatiques$/gm) ?? []).length, 1);
    const i = statuts.indexOf(`\n### ${titre}\n`);
    assert.ok(statuts.indexOf('\n### Pannes\n') < i, 'après « Pannes »');
    assert.ok(i < statuts.indexOf('\n### Reprise des brouillons\n'), 'avant « Reprise des brouillons »');
    for (const x of ['2026-12-11', '2026-12-12', '« I want automatic review »', '« Review, then open themes »', "strict d'abord", 'niveau 3', 'ADR-069']) {
      assert.ok(s.includes(x), `« ${x} » absent de « ${titre} »`);
    }
  });

  it('interrupteurs et retour arrière d’un thème', () => {
    for (const x of ['revue_mesures_active', 'ouverture_automatique', 'ecartement_autorise', 'auto-desactive', 'npm run relecture -- retirer --theme <id> --relecteur <nom>', 'PUBLICATION_THEME_NON_OUVERT', 'themes_ouverts']) {
      assert.ok(s.includes(x), `« ${x} » absent de « ${titre} »`);
    }
  });

  it('ce qui n’est pas automatisé et la limite de la garantie', () => {
    for (const x of ['rédaction', 'choix des sources', "ouverture d'un thème bloqué", "pas que les textes du site n'ajoutent rien", "moins forte qu'une lecture humaine", 'Risque accepté']) {
      assert.ok(s.includes(x), `« ${x} » absent de « ${titre} »`);
    }
  });

  it('renvois vers des sections qui existent', () => {
    for (const t of ['Reprise des brouillons', 'Revue des mesures', 'Ouverture des thèmes', 'Codes et alertes', "Interrupteur d'arrêt", "Retrait d'urgence d'une mesure (moins d'une heure)"]) {
      assert.ok(s.includes(`« ${t} »`), `renvoi « ${t} » absent`);
      assert.match(runbook, new RegExp(`^### ${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'), `section « ${t} » absente du RUNBOOK`);
    }
  });

  it('constantes citées conformes au code et à la configuration', () => {
    for (const x of ['15 mesures', '3 USD', '3 essais', '20 %', 'moitié', "deux agents d'IA Claude"]) {
      assert.ok(s.includes(x), `« ${x} » absent de « ${titre} »`);
    }
    assert.equal(REVUE_MESURES_MAX_PAR_PASSAGE, 15);
    assert.equal(BUDGET_REVUE_MESURES_USD, 3);
    assert.equal(REVUE_TENTATIVES_MAX, 3);
    assert.equal(SEUILS_ECARTEMENT.partThemeMax, 0.2);
    assert.equal(SEUILS_ECARTEMENT.partPersonneMax, 0.5);
    assert.equal(RELECTEUR_MESURES, "deux agents d'IA Claude");
    assert.equal(SUJET_OUVERTURE('x'), 'publication(theme): x');
    const automate = read('config/automate.yml');
    assert.match(automate, /^ouverture_automatique: true$/m);
    assert.match(automate, /^ecartement_autorise: false$/m);
  });

  it('textes publics prêts : phrase d’écartement dans le RUNBOOK, jamais sur la page Méthode', () => {
    assert.ok(s.includes('#### Textes publics prêts'));
    const phrase = "peut être laissée de côté à l'ouverture d'un thème";
    assert.ok(s.includes(phrase), 'phrase d’écartement absente du RUNBOOK');
    assert.ok(!read('src/pages/methode.astro').includes(phrase), 'phrase d’écartement présente sur la page Méthode');
  });

  it('plus de passage contraire, questions 8 à 12, règle des agents', () => {
    assert.doesNotMatch(runbook, /rest(?:e|ent) relu(?:e)?s? par Erwan/);
    assert.ok(!runbook.includes('viendront avec la PR C'));
    const q = sousStatuts('Questions à confirmer par Erwan');
    for (const x of ['Douze questions', '8.', '12.', '20 %', 'Textes publics prêts']) assert.ok(q.includes(x), `« ${x} » absent des questions`);
    assert.ok(q.toLowerCase().includes('relecteur public'), '« relecteur public » absent des questions');
    assert.ok(sousStatuts('Règle pour les agents').includes('ecartement_autorise'));
  });

  it('ADR-069 : unique, après ADR-068, avant les dépendances externes, rubriques et mots clés', () => {
    assert.equal((architecture.match(/^### ADR-069 : /gm) ?? []).length, 1);
    const position = (n: string): number => architecture.search(new RegExp(`^### ADR-${n} : `, 'm'));
    assert.ok(position('068') < position('069'));
    assert.ok(position('069') < architecture.indexOf('## Dépendances externes critiques'));
    const adr = adr069();
    for (const rubrique of ['- **Contexte** :', '- **Décision** :', '- **Conséquence** :']) assert.ok(adr.includes(rubrique), `ADR-069 sans ${rubrique}`);
    for (const x of ['I want automatic review', 'Review, then open themes', '2026-12-12', 'niveau 3', 'revue_mesures_active', 'ouverture_automatique', 'ecartement_autorise', 'citation']) {
      assert.ok(adr.includes(x), `ADR-069 doit contenir « ${x} »`);
    }
    assert.ok(adr.toLowerCase().includes('risque accepté'));
    for (const n of ['059', '060', '065']) assert.ok(sectionAdr(n).includes('ADR-069'), `ADR-${n} sans renvoi à ADR-069`);
  });

  it('suivi : CONTEXT de la phase 10.3 et REQUIREMENTS annotés', () => {
    assert.ok(read('.planning/phases/10.3-mise-a-jour-autonome-des-statuts/10.3-CONTEXT.md').includes('Renversé le 2026-12-11'));
    assert.ok(read('.planning/REQUIREMENTS.md').includes('renversé le 2026-12-11'));
  });

  it('hygiène : ni tiret long ni mot interdit dans la sous-section et dans ADR-069', () => {
    for (const texte of [s, adr069()]) {
      assert.doesNotMatch(texte, /[\u2013\u2014]/);
      assert.deepEqual(motsInterdits(texte, { exempterCitations: false }), []);
    }
  });
});
