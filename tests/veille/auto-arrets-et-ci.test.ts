// Phase 10.3, plan 08 : préparation d'un passage automatique, sur un monde simulé (copie du dépôt, origine nue locale,
// HOME temporaire, faux claude, faux ci:local). Aucun GitHub, aucun serveur, aucun vrai claude, aucun réseau.
// Découpé de auto.test.ts (quick 261211-gzg) pour que node --test lance les lots en parallèle.
// Ce fichier : arrêts avant tout calcul coûteux, sources longues, ci:local délai et nouvel essai, verrou de ci:local.
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DELAI_CI_MS, DELAI_CI_REESSAI_MS, MESSAGE_VERROU_CI, issueCiLocal, lancementCiLocal, preparerPassage, MAX_PERSONNES, sortieVerrouCi, verrouTenu } from '../../scripts/lib/veille/auto.ts';
import { envDeBase, lancer as lancerReel } from '../../scripts/lib/processus.ts';
import { executer as executerCiLocal } from '../../scripts/ci-local.ts';
import { cheminsLocaux } from '../../scripts/lib/deploiement/config.ts';
import type { TexteSource } from '../../scripts/lib/veille/sources-texte.ts';
import { FICHE_FICTIVE, ligneFictive, sortieAgent } from '../helpers/monde-auto.ts';
import type { JeuAmont, MondeAuto } from '../helpers/monde-auto.ts';
import { git, PHRASE, URL_S, URL_C, texte, CONFIRME } from '../helpers/passage-auto.ts';
import { TEXTES, nouvelle, fictive, changerStatut, relecturesStatut, URL_D, motif, monde, arret, enregistrerGardeDepot } from '../helpers/preparation-auto.ts';
import { REPO_ROOT } from '../helpers/validate-yaml.ts';
import { texteAlerteAuto } from '../../scripts/lib/veille/alertes-auto.ts';

enregistrerGardeDepot();

describe('préparation : arrêts avant tout calcul coûteux', () => {
  it('jeu inchangé : rien_a_faire, aucun commit, aucun agent, aucun rapport', async () => {
    const m = monde();
    const r = await arret(m);
    assert.equal(r.code, 'rien_a_faire');
    assert.equal(m.fauxClaude.journal().length, 0);
    assert.ok(!existsSync(path.join(m.dossier, 'rapports-auto')));
  });

  it(`plus de ${MAX_PERSONNES} personnes : volume_anormal`, async () => {
    const m = monde({
      modifierAmont: (j) => {
        // Personnes fictives nouvelles, en nombre : aucune ligne réelle n'est modifiée.
        for (let i = 0; i <= MAX_PERSONNES; i++) j.candidats.push(ligneFictive({ id: `essai-volume-${i}`, nom: `Essai Volume${'a'.repeat(i + 1)}`, source: { titre: 'Annonce (fictive)', url: `https://exemple.test/essai-volume-${i}`, date: '2026-11-18' } }));
      },
    });
    const r = await arret(m);
    assert.equal(r.code, 'volume_anormal');
    assert.equal(m.fauxClaude.journal().length, 0);
  });

  it('beaucoup de lignes retirées du jeu : garde_volume', async () => {
    const m = monde({ modifierAmont: (j) => (j.candidats = j.candidats.slice(0, 10)) });
    assert.equal((await arret(m)).code, 'garde_volume');
  });

  it('régression de date d’un statut : conflit_import', async () => {
    const m = monde({ modifierAmont: (j) => changerStatut(fictive(j), 'primaire', '2020-01-01') });
    assert.equal((await arret(m)).code, 'conflit_import');
  });

  it('origine injoignable : hors_ligne', async () => {
    const m = monde();
    git(m.depot, ['remote', 'set-url', 'origin', path.join(m.racine, 'inexistant.git')]);
    assert.equal((await arret(m)).code, 'hors_ligne');
  });

  it('octets amont altérés depuis la veille : controle_rouge', async () => {
    const m = monde();
    appendFileSync(m.amont, ' ');
    assert.equal((await arret(m)).code, 'controle_rouge');
  });

  // Quick 261203-ch6 : en mode publier, la tête de main est mise en ligne par le passage (mettreMainEnLigne) avant la
  // préparation ; une tête encore en avance ici est une course entre les deux, donc `main_a_avance` transitoire.
  it('mode publier, main contient des changements du site non déployés : main_a_avance (la mise en ligne de main est faite par le passage avant la préparation, quick 261203-ch6)', async () => {
    const m = monde();
    const ancien = m.shaOrigine();
    m.commitOrigine('src/pages/nouvelle-page.astro', '---\n---\n<p>autre session</p>\n', 'feat: page d’une autre session');
    const deps = creerSecondeVersion(m, [[`courant=${ancien} restreint=oui`, 'resultat=etat_lu']]);
    const r = await preparerPassage(deps, { mode: 'publier' });
    assert.equal(r.code, 'main_a_avance');
    assert.equal(m.fauxClaude.journal().length, 0);
  });

  it('mode publier, version en ligne absente de l’historique (quick 261203-ch6) : main_non_deploye', async () => {
    const m = monde();
    const deps = creerSecondeVersion(m, [[`courant=${'a'.repeat(40)} restreint=oui`, 'resultat=etat_lu']]);
    const r = await preparerPassage(deps, { mode: 'publier' });
    assert.equal(r.code, 'main_non_deploye');
    assert.equal(m.fauxClaude.journal().length, 0);
  });

  it('mode publier, seule la documentation a changé depuis la version en ligne : la préparation continue', async () => {
    const m = monde();
    const ancien = m.shaOrigine();
    m.commitOrigine('docs/note-de-test.md', 'note\n', 'docs: note');
    const deps = creerSecondeVersion(m, [[`courant=${ancien} restreint=oui`, 'resultat=etat_lu']]);
    const r = await preparerPassage(deps, { mode: 'publier' });
    assert.equal(r.code, 'rien_a_faire');
  });

  it('mode publier, version en ligne inconnue : main_non_deploye', async () => {
    const m = monde({ deployAuto: [['courant=aucun restreint=oui', 'resultat=etat_lu']] });
    assert.equal((await arret(m, 'publier')).code, 'main_non_deploye');
  });

  it('mode publier, serveur non restreint : serveur_non_restreint', async () => {
    const m = monde({ deployAuto: [['resultat=serveur_non_restreint']] });
    assert.equal((await arret(m, 'publier')).code, 'serveur_non_restreint');
  });

  it('mode à blanc, journal local sans ligne : avertissement, la préparation continue', async () => {
    const m = monde();
    const r = await arret(m);
    assert.equal(r.code, 'rien_a_faire');
    assert.ok(m.journal.some((l) => /avertissement : version en ligne inconnue/.test(l)));
  });

  // Quick 261203-ch6 : à blanc, la garde n'arrête plus rien ; elle dit au journal ce que ferait le mode publication.
  it('à blanc, journal local à jour mais page du site changée depuis : la préparation continue, le journal le dit (quick 261203-ch6)', async () => {
    const m = monde();
    const journal = cheminsLocaux(m.home).journal;
    mkdirSync(path.dirname(journal), { recursive: true });
    appendFileSync(journal, `${JSON.stringify({ date: '2026-11-19T10:00:00Z', action: 'deployer-auto', cible: 'production', commit: m.shaOrigine(), precedent: null, resultat: 'succes', urgence: false })}\n`);
    m.commitOrigine('src/pages/autre.astro', '---\n---\n<p>x</p>\n', 'feat: page');
    const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'rien_a_faire');
    assert.ok(m.journal.some((l) => l.includes("en mode publication, l'automate la mettrait en ligne avant le jeu")));
  });
});

/** Dépendances du monde avec des sorties scriptées pour `deploy-auto etat`. */
function creerSecondeVersion(m: MondeAuto, scripts: string[][]): MondeAuto['deps'] {
  const base = m.deps.executer;
  return {
    ...m.deps,
    executer: (c, a, o) => {
      if ((a[0] ?? '').endsWith('scripts/deploy-auto.ts')) {
        const lignes = scripts[0] as string[];
        return { status: 0, stdout: `${lignes.join('\n')}\n`, stderr: '' };
      }
      return base(c, a, o);
    },
  };
}

describe('sources longues (quick 261203-0kr)', () => {
  const REMPLI = (n: number): string => 'Texte de remplissage sans rapport. '.repeat(Math.ceil(n / 35) + 1).slice(0, n);
  const long = (url: string, suite: string): TexteSource => ({ ok: true, url, texte: `${REMPLI(35_000)} ${suite}`, tronque: false });

  it('statut d\'une personne nouvelle dont le nom n\'apparaît qu\'après 35 000 caractères : confirmé et relu', async () => {
    const m = monde({ modifierAmont: nouvelle(), textes: { ...TEXTES, [URL_S]: long(URL_S, `Page de Jeanne Duval. ${PHRASE}`) } });
    const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'pret', JSON.stringify(r));
    if (r.code !== 'pret') return;
    assert.ok(!r.reserves.some((x) => x.genre === 'statut_non_relu' && x.fiche === 'jeanne-duval'), JSON.stringify(r.reserves));
    assert.equal(relecturesStatut(m.worktree, 'jeanne-duval'), 1);
    assert.ok((m.fauxClaude.entrees()[0] ?? '').includes(PHRASE));
  });

  const RENONCE = 'Essai Fictif annonce retirer sa candidature à la présidentielle de 2027, sans autre précision.';
  const CIT_RENONCE = 'annonce retirer sa candidature à la présidentielle de 2027';
  const desistementLong = (j: JeuAmont): void => {
    const c = fictive(j);
    changerStatut(c, 'renonce', '2026-11-18', URL_D);
    c.statut_detail = '';
  };

  it('désistement dont la source n\'a le nom et le renoncement qu\'après 30 000 caractères : statut confirmé, motif retrait des agents', async () => {
    const m = monde({
      modifierAmont: desistementLong,
      textes: { ...TEXTES, [URL_D]: long(URL_D, RENONCE) },
      scenariosClaude: [{ stdout: sortieAgent('confirme', CIT_RENONCE) }, { stdout: sortieAgent('confirme', CIT_RENONCE) }, motif('retrait', CIT_RENONCE)],
    });
    const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'pret', JSON.stringify(r));
    if (r.code !== 'pret') return;
    assert.deepEqual(r.reserves, [{ genre: 'motif', fiche: FICHE_FICTIVE, motif: 'retrait', origine: 'agents' }]);
    assert.ok((m.fauxClaude.entrees()[2] ?? '').includes(RENONCE), 'renoncement dans le prompt du motif');
  });

  it('motif : seul le nom de famille figure près du renoncement : extrait autour du nom de famille', async () => {
    const seulNom = 'Le candidat Fictif annonce retirer sa candidature à la présidentielle de 2027.';
    const m = monde({
      modifierAmont: desistementLong,
      textes: { ...TEXTES, [URL_D]: long(URL_D, seulNom) },
      scenariosClaude: [{ stdout: sortieAgent('confirme', CIT_RENONCE) }, { stdout: sortieAgent('confirme', CIT_RENONCE) }, motif('retrait', CIT_RENONCE)],
    });
    const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'pret', JSON.stringify(r));
    assert.ok((m.fauxClaude.entrees()[2] ?? '').includes(seulNom), 'phrase près du nom de famille dans le prompt du motif');
  });

  it('constat de programme : seul le nom de famille figure dans une page longue : extrait autour du nom de famille', async () => {
    const PROG = 'Mme Duval présente ici sa démarche de campagne, sans programme publié à ce jour.';
    const m = monde({ modifierAmont: nouvelle(), textes: { ...TEXTES, [URL_C]: long(URL_C, PROG) } });
    const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'pret', JSON.stringify(r));
    assert.ok((m.fauxClaude.entrees()[2] ?? '').includes(PROG), 'passage près du nom de famille dans le prompt du constat');
  });

  it('statut refusé citation_introuvable : citation refusée au rapport local seulement, jamais au journal ni à l\'alerte', async () => {
    const inventee = 'Citation fictive inventée par le premier agent, absente de la page';
    const m = monde({ modifierAmont: nouvelle(), scenariosClaude: [{ stdout: sortieAgent('confirme', inventee) }, CONFIRME] });
    const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'pret', JSON.stringify(r));
    if (r.code !== 'pret') return;
    assert.match(readFileSync(r.rapport, 'utf8'), new RegExp(`refusé \\(citation_introuvable\\) ; citation refusée \`${inventee}\``));
    assert.ok(!m.journal.join('\n').includes(inventee));
    const alerte = texteAlerteAuto({ code: 'pret_a_blanc', mode: 'a_blanc', comptes: r.comptes, sha: r.sha, rapport: r.rapport, fiches: r.fiches, home: m.home, reserves: r.reserves });
    assert.ok(!alerte.includes(inventee));
  });
});

describe('ci:local : délai et nouvel essai (quick 261203-0kr)', () => {
  const lancementsCi = (m: MondeAuto): { delaiMs?: number; isole?: boolean }[] => m.appels().filter((a) => (a.args[0] ?? '').endsWith('scripts/ci-local.ts'));
  const sansPoussee = (m: MondeAuto): void => assert.equal(git(m.origine, ['rev-parse', 'refs/heads/main']), git(m.depot, ['rev-parse', 'origin/main']), 'rien n\'est poussé');
  const verrouCi = (m: MondeAuto): string => path.join(m.home, '.cache', 'rtp', 'ci', '.verrou');

  it('issueCiLocal : délai d\'abord, puis vert, verrou, interrompue, sinon rouge', () => {
    const vide = path.join(tmpdir(), 'rtp-aucun-verrou-0kr', '.verrou');
    const r = (code: number | null, delaiDepasse = false, signal: NodeJS.Signals | null = null, stderr = ''): Parameters<typeof issueCiLocal>[0] => ({ code, signal, delaiDepasse, stdout: '', stderr });
    assert.equal(issueCiLocal(r(143, true), vide), 'delai');
    assert.equal(issueCiLocal(r(0, true), vide), 'delai');
    assert.equal(issueCiLocal(r(1, true), vide), 'delai');
    assert.equal(issueCiLocal(r(null, true, 'SIGKILL'), vide), 'delai');
    assert.equal(issueCiLocal(r(0), vide), 'vert');
    assert.equal(issueCiLocal(r(2, false, null, 'ci:local : une autre exécution tourne déjà (pid 12, verrou /x)\n'), vide), 'verrou');
    assert.equal(issueCiLocal(r(143), vide), 'interrompue');
    assert.equal(issueCiLocal(r(130), vide), 'interrompue');
    assert.equal(issueCiLocal(r(null, false, 'SIGTERM'), vide), 'interrompue');
    assert.equal(issueCiLocal(r(1), vide), 'rouge');
    assert.equal(issueCiLocal(r(2), vide), 'rouge');
    assert.equal(issueCiLocal(r(null), vide), 'rouge');
  });

  it('issueCiLocal : sortie 3 de ci:local (étape ou build de test interrompu par un délai) lue comme un délai (quick 261203-jlz)', () => {
    const vide = path.join(tmpdir(), 'rtp-aucun-verrou-jlz', '.verrou');
    const r = (code: number | null): Parameters<typeof issueCiLocal>[0] => ({ code, signal: null, delaiDepasse: false, stdout: '', stderr: '' });
    assert.equal(issueCiLocal(r(3), vide), 'delai');
    assert.equal(issueCiLocal(r(1), vide), 'rouge');
    assert.equal(issueCiLocal(r(2), vide), 'rouge');
  });

  it('lancementCiLocal : groupe isolé, script ci-local dans le worktree', () => {
    const l = lancementCiLocal('/chemin/node', '/wt', { PATH: '/bin' }, DELAI_CI_MS);
    assert.deepEqual(l, { commande: '/chemin/node', args: ['scripts/ci-local.ts'], cwd: '/wt', env: { PATH: '/bin' }, delaiMs: DELAI_CI_MS, libelle: 'ci:local', isole: true });
    assert.equal(DELAI_CI_MS, 105 * 60_000);
    assert.equal(DELAI_CI_REESSAI_MS, 120 * 60_000);
  });

  it('vraie étape rouge : ci_rouge, un seul lancement', async () => {
    const m = monde({ modifierAmont: nouvelle(), ciLocal: 'rouge' });
    const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'ci_rouge');
    assert.equal(lancementsCi(m).length, 1);
  });

  it('sortie 143 sans délai dépassé : ci_inachevee, un seul lancement', async () => {
    const m = monde({ modifierAmont: nouvelle(), ciLocal: 'interrompue' });
    const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'ci_inachevee');
    assert.equal(lancementsCi(m).length, 1);
    sansPoussee(m);
  });

  it('délai dépassé deux fois : ci_inachevee, deux lancements isolés (105 puis 120 min), commit local, rien poussé', async () => {
    const m = monde({ modifierAmont: nouvelle(), ciLocal: ['delai', 'delai'] });
    const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'ci_inachevee', JSON.stringify(r));
    assert.deepEqual(lancementsCi(m).map((a) => [a.delaiMs, a.isole]), [[DELAI_CI_MS, true], [DELAI_CI_REESSAI_MS, true]]);
    assert.notEqual(git(m.worktree, ['rev-parse', 'HEAD']), git(m.depot, ['rev-parse', 'origin/main']), 'commit local présent');
    sansPoussee(m);
    assert.match(readFileSync(r.code === 'ci_inachevee' ? (r.rapport ?? '') : '', 'utf8'), /délai dépassé deux fois \(105 puis 120 min\)/);
  });

  it('délai puis vert : pret, nouvel essai avec 120 min', async () => {
    const m = monde({ modifierAmont: nouvelle(), ciLocal: ['delai', 'vert'] });
    const r = await preparerPassage(m.deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'pret', JSON.stringify(r));
    assert.deepEqual(lancementsCi(m).map((a) => a.delaiMs), [DELAI_CI_MS, DELAI_CI_REESSAI_MS]);
  });

  it('première exécution sale (fichier non suivi, verrou au pid mort) : worktree remis au propre, verrou jamais supprimé, pret', async () => {
    const m = monde({ modifierAmont: nouvelle(), ciLocal: ['delai_sale', 'vert'] });
    const base = m.deps.lancer;
    let propreAuSecond: boolean | null = null;
    const deps = {
      ...m.deps,
      lancer: (async (l) => {
        if ((l.args[0] ?? '').endsWith('scripts/ci-local.ts') && lancementsCi(m).length === 1) {
          propreAuSecond = !existsSync(path.join(l.cwd, 'ci-orphelin.txt')) && existsSync(path.join(verrouCi(m), 'pid'));
        }
        return base(l);
      }) as typeof base,
    };
    const r = await preparerPassage(deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'pret', JSON.stringify(r));
    assert.equal(propreAuSecond, true, 'fichier non suivi retiré et verrou laissé en place avant le nouvel essai');
    assert.ok(!existsSync(path.join(m.worktree, 'ci-orphelin.txt')));
    assert.ok(existsSync(verrouCi(m)), 'le dossier du verrou n\'est jamais supprimé par l\'automate');
    assert.equal(lancementsCi(m).length, 2);
  });

  it('verrou tenu par un processus vivant après le premier essai : verrou_pris, pas de second lancement', async () => {
    const m = monde({ modifierAmont: nouvelle(), ciLocal: ['delai', 'vert'] });
    const base = m.deps.lancer;
    const deps = {
      ...m.deps,
      lancer: (async (l) => {
        const res = await base(l);
        if ((l.args[0] ?? '').endsWith('scripts/ci-local.ts')) {
          mkdirSync(verrouCi(m), { recursive: true });
          writeFileSync(path.join(verrouCi(m), 'pid'), `${process.pid}\n`);
        }
        return res;
      }) as typeof base,
    };
    const r = await preparerPassage(deps, { mode: 'a_blanc' });
    assert.equal(r.code, 'verrou_pris');
    assert.equal(lancementsCi(m).length, 1);
    assert.ok(existsSync(path.join(verrouCi(m), 'pid')), 'verrou d\'autrui laissé en place');
  });

  describe('contrat avec de vrais processus', () => {
    const dossier = mkdtempSync(path.join(tmpdir(), 'rtp-faux-ci-local-'));
    const pids: number[] = [];
    after(() => {
      for (const pid of pids) {
        try {
          process.kill(pid, 'SIGKILL');
        } catch {
          // déjà mort
        }
      }
      rmSync(dossier, { recursive: true, force: true });
    });
    const vivant = (pid: number): boolean => {
      try {
        process.kill(pid, 0);
        return true;
      } catch (e) {
        return (e as NodeJS.ErrnoException).code !== 'ESRCH';
      }
    };

    it('délai dépassé : tout le groupe de ci-local est tué, petit-enfant compris, et l\'issue est delai', async () => {
      mkdirSync(path.join(dossier, 'scripts'), { recursive: true });
      // Faux ci-local : lance un petit-enfant non détaché qui ignore SIGTERM, écrit son pid, et sort en 143 sur SIGTERM
      // sans le tuer (comme surSignal de scripts/ci-local.ts). Aucune commande réseau.
      writeFileSync(
        path.join(dossier, 'scripts', 'ci-local.ts'),
        [
          "import { spawn } from 'node:child_process';",
          "import { writeFileSync } from 'node:fs';",
          "const enfant = spawn(process.execPath, ['-e', \"process.on('SIGTERM', () => {}); setInterval(() => {}, 1000);\"], { stdio: 'ignore' });",
          "writeFileSync('petit-enfant.pid', String(enfant.pid));",
          "process.on('SIGTERM', () => process.exit(143));",
          'setInterval(() => {}, 1000);',
          '',
        ].join('\n'),
      );
      const r = await lancerReel(lancementCiLocal(process.execPath, dossier, envDeBase(), 1_500));
      const pid = Number.parseInt(readFileSync(path.join(dossier, 'petit-enfant.pid'), 'utf8'), 10);
      pids.push(pid);
      assert.equal(r.delaiDepasse, true);
      assert.equal(issueCiLocal(r, path.join(dossier, 'aucun-verrou')), 'delai');
      const fin = Date.now() + 5_000;
      while (vivant(pid) && Date.now() < fin) await new Promise((ok) => setTimeout(ok, 100));
      assert.equal(vivant(pid), false, 'le petit-enfant est mort');
    });

    it('délai dépassé : un petit-enfant d\'une autre session (comme le webServer de Playwright) est tué aussi (quick 261204-ibm)', async () => {
      const d = path.join(dossier, 'detache');
      mkdirSync(path.join(d, 'scripts'), { recursive: true });
      // Faux ci-local : lance un petit-enfant `detached` (setsid, comme launchProcess de Playwright) qui ignore SIGTERM,
      // écrit son pid, et sort en 143 sur SIGTERM sans le tuer. Aucune commande réseau.
      writeFileSync(
        path.join(d, 'scripts', 'ci-local.ts'),
        [
          "import { spawn } from 'node:child_process';",
          "import { writeFileSync } from 'node:fs';",
          "const enfant = spawn(process.execPath, ['-e', \"process.on('SIGTERM', () => {}); setInterval(() => {}, 1000);\"], { detached: true, stdio: 'ignore' });",
          'enfant.unref();',
          "writeFileSync('petit-enfant.pid', String(enfant.pid));",
          "process.on('SIGTERM', () => process.exit(143));",
          'setInterval(() => {}, 1000);',
          '',
        ].join('\n'),
      );
      const r = await lancerReel(lancementCiLocal(process.execPath, d, envDeBase(), 1_500));
      const pid = Number.parseInt(readFileSync(path.join(d, 'petit-enfant.pid'), 'utf8'), 10);
      pids.push(pid);
      assert.equal(r.delaiDepasse, true);
      assert.equal(issueCiLocal(r, path.join(d, 'aucun-verrou')), 'delai');
      const fin = Date.now() + 5_000;
      while (vivant(pid) && Date.now() < fin) await new Promise((ok) => setTimeout(ok, 100));
      assert.equal(vivant(pid), false, 'le petit-enfant détaché est mort');
    });
  });

  it('garde du code : ci:local ne passe plus par executer', () => {
    const src = readFileSync(path.join(REPO_ROOT, 'scripts', 'lib', 'veille', 'auto.ts'), 'utf8');
    assert.ok(!src.includes("'scripts/ci-local.ts'], { cwd"));
    assert.ok(src.includes('lancementCiLocal('));
  });
});

describe('verrou de ci:local (WR-08)', () => {
  const base = mkdtempSync(path.join(tmpdir(), 'rtp-verrou-ci-'));
  after(() => rmSync(base, { recursive: true, force: true }));
  let n = 0;
  const dossier = (): string => path.join(base, `v${n++}`, '.verrou');

  it('verrouTenu lit le verrou comme ci-local : pid vivant, ou dossier sans pid de moins d’une minute', () => {
    const absent = dossier();
    assert.equal(verrouTenu(absent), false);
    const vivant = dossier();
    mkdirSync(vivant, { recursive: true });
    writeFileSync(path.join(vivant, 'pid'), `${process.pid}\n`);
    assert.equal(verrouTenu(vivant), true);
    const mort = dossier();
    mkdirSync(mort, { recursive: true });
    const fini = spawnSync(process.execPath, ['-e', '0']);
    writeFileSync(path.join(mort, 'pid'), `${fini.pid}\n`);
    assert.equal(verrouTenu(mort), false, 'pid d’un processus terminé');
    const sansPid = dossier();
    mkdirSync(sansPid, { recursive: true });
    assert.equal(verrouTenu(sansPid), true, 'dossier sans pid tout juste créé');
    const ancien = new Date(Date.now() - 5 * 60_000);
    utimesSync(sansPid, ancien, ancien);
    assert.equal(verrouTenu(sansPid), false, 'dossier sans pid abandonné depuis plus d’une minute');
  });

  it('sortieVerrouCi : message de ci-local, sinon verrou encore tenu ; autre sortie 2 sans verrou : non', () => {
    assert.equal(sortieVerrouCi('ci:local : une autre exécution tourne déjà (pid 12, verrou /x)\n', dossier()), true);
    assert.equal(sortieVerrouCi('Node 24 exigé (version actuelle v22.0.0)', dossier()), false);
    const vivant = dossier();
    mkdirSync(vivant, { recursive: true });
    writeFileSync(path.join(vivant, 'pid'), `${process.pid}\n`);
    assert.equal(sortieVerrouCi('', vivant), true);
  });

  it('contrat : le vrai ci-local sort en 2 avec le message reconnu quand son verrou est tenu', async () => {
    const home = path.join(base, 'home');
    const verrou = path.join(home, '.cache', 'rtp', 'ci', '.verrou');
    mkdirSync(verrou, { recursive: true });
    writeFileSync(path.join(verrou, 'pid'), `${process.pid}\n`);
    const lignes: string[] = [];
    const code = await executerCiLocal([], { home, racine: REPO_ROOT, versionNode: 'v24.12.0', ecrire: (l) => lignes.push(l) });
    assert.equal(code, 2);
    assert.match(lignes.join('\n'), MESSAGE_VERROU_CI);
    assert.ok(existsSync(path.join(verrou, 'pid')), 'le verrou d’autrui est laissé en place');
  });
});
