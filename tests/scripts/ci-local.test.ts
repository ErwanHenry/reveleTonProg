// CI locale (LOC-01) : lanceur de processus (scripts/lib/processus.ts), puis exécution des étapes, reçu et verrou
// (scripts/lib/ci-local.ts, scripts/ci-local.ts). Aucun test ne touche le vrai ~/.cache/rtp : le dossier personnel
// est un dossier temporaire injecté.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { envDeBase, lancer, type Lancement, type Lanceur, type Resultat } from '../../scripts/lib/processus.ts';
import {
  ETAPES,
  MARQUEUR_DELAI_BUILD,
  baseIdsLock,
  cheminRecu,
  cheminSortieEtape,
  classerSortieTests,
  ecrireRecu,
  ecrireSortieEtape,
  executerEtapes,
  lireRecu,
  prendreVerrou,
  recuValidePourDeploiement,
  type Recu,
} from '../../scripts/lib/ci-local.ts';
import { executer, type Dependances } from '../../scripts/ci-local.ts';

const NODE = process.execPath;
const ENV_MIN = { PATH: process.env.PATH ?? '/usr/bin:/bin' };
const DELAI = 60_000;

describe('envDeBase', () => {
  it('garde la liste blanche, ajoute TZ et la télémétrie coupée, retire le reste', () => {
    const env = envDeBase({ PATH: 'p', HOME: 'h', SSH_AUTH_SOCK: 's', RTP_HOTE: 'x', GITHUB_TOKEN: 't' });
    assert.deepEqual(env, { PATH: 'p', HOME: 'h', TZ: 'Europe/Paris', ASTRO_TELEMETRY_DISABLED: '1' });
  });

  it('garde USER, LOGNAME, SHELL, TMPDIR, LANG, LC_ALL, LC_CTYPE, TERM', () => {
    const source = { USER: 'u', LOGNAME: 'l', SHELL: 's', TMPDIR: 't', LANG: 'fr', LC_ALL: 'a', LC_CTYPE: 'c', TERM: 'x', NPM_TOKEN: 'n' };
    const env = envDeBase(source);
    for (const k of Object.keys(source).filter((k) => k !== 'NPM_TOKEN')) assert.equal(env[k], source[k as keyof typeof source]);
    assert.equal(env.NPM_TOKEN, undefined);
  });
});

describe('lancer', () => {
  it('capture stdout, stderr et le code de sortie', async () => {
    const r = await lancer({
      commande: NODE,
      args: ['-e', 'process.stdout.write("sortie");process.stderr.write("erreur");process.exit(3)'],
      cwd: process.cwd(),
      env: ENV_MIN,
      delaiMs: DELAI,
      libelle: 'test',
    });
    assert.equal(r.code, 3);
    assert.equal(r.stdout, 'sortie');
    assert.equal(r.stderr, 'erreur');
    assert.equal(r.delaiDepasse, false);
    assert.ok(r.dureeMs >= 0);
  });

  it('tue le processus au-delà du délai', async () => {
    const r = await lancer({
      commande: NODE,
      args: ['-e', 'setTimeout(() => {}, 120000)'],
      cwd: process.cwd(),
      env: ENV_MIN,
      delaiMs: 500,
      libelle: 'attente',
    });
    assert.equal(r.delaiDepasse, true);
    assert.notEqual(r.code, 0);
  });

  it('écrit l’entrée sur stdin', async () => {
    const r = await lancer({
      commande: NODE,
      args: ['-e', 'process.stdin.pipe(process.stdout)'],
      cwd: process.cwd(),
      env: ENV_MIN,
      entree: 'bonjour',
      delaiMs: DELAI,
      libelle: 'stdin',
    });
    assert.equal(r.code, 0);
    assert.equal(r.stdout, 'bonjour');
  });

  it('passe exactement l’environnement donné, jamais process.env', async () => {
    process.env.SSH_AUTH_SOCK_TEST_CI_LOCAL = 'fuite';
    try {
      const r = await lancer({
        commande: NODE,
        args: ['-e', 'process.stdout.write(JSON.stringify(Object.keys(process.env).sort()))'],
        cwd: process.cwd(),
        env: { ...ENV_MIN, VARIABLE_DONNEE: '1' },
        delaiMs: DELAI,
        libelle: 'env',
      });
      // __CF_USER_TEXT_ENCODING est posée par macOS dans l'enfant lui-même (CoreFoundation), pas transmise par lancer.
      const cles = (JSON.parse(r.stdout) as string[]).filter((k) => k !== '__CF_USER_TEXT_ENCODING');
      assert.deepEqual(cles, ['PATH', 'VARIABLE_DONNEE']);
    } finally {
      delete process.env.SSH_AUTH_SOCK_TEST_CI_LOCAL;
    }
  });

  it('commande introuvable : code null et message, sans exception', async () => {
    const r = await lancer({
      commande: 'commande-qui-n-existe-pas-ci-local',
      args: [],
      cwd: process.cwd(),
      env: ENV_MIN,
      delaiMs: DELAI,
      libelle: 'absente',
    });
    assert.equal(r.code, null);
    assert.match(r.stderr, /introuvable|ENOENT/);
  });
});

// ---------- exécution, reçu, verrou, commande (tâche 2) ----------

interface Depot {
  racine: string;
  home: string;
  base: string;
}

function git(cwd: string, ...args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} : ${r.stderr}`);
  return r.stdout.trim();
}

/** Dépôt temporaire : un commit sans ids.lock, un commit qui l'ajoute, poussés sur un origin nu local. */
function depot(): Depot {
  const base = mkdtempSync(path.join(tmpdir(), 'ci-local-'));
  const origin = path.join(base, 'origin.git');
  git(base, 'init', '-q', '--bare', '-b', 'main', origin);
  const racine = path.join(base, 'travail');
  mkdirSync(racine);
  git(racine, 'init', '-q', '-b', 'main');
  git(racine, 'config', 'user.email', 't@exemple.invalid');
  git(racine, 'config', 'user.name', 'Test');
  git(racine, 'config', 'commit.gpgsign', 'false');
  writeFileSync(path.join(racine, '.gitignore'), 'dist/\n');
  writeFileSync(path.join(racine, 'README.md'), 'un\n');
  git(racine, 'add', '.');
  git(racine, 'commit', '-q', '-m', 'un');
  writeFileSync(path.join(racine, 'ids.lock'), 'id-a\n');
  git(racine, 'add', '.');
  git(racine, 'commit', '-q', '-m', 'deux');
  git(racine, 'remote', 'add', 'origin', origin);
  git(racine, 'push', '-q', '-u', 'origin', 'main');
  const home = path.join(base, 'home');
  mkdirSync(home);
  return { racine, home, base };
}

function commitLocal(d: Depot, fichier: string, contenu: string): string {
  writeFileSync(path.join(d.racine, fichier), contenu);
  git(d.racine, 'add', fichier);
  git(d.racine, 'commit', '-q', '-m', `modifie ${fichier}`);
  return git(d.racine, 'rev-parse', 'HEAD');
}

interface OptionsFaux {
  echec?: (ligne: string) => boolean;
  avant?: (ligne: string, l: Lancement) => Promise<void> | void;
  gitleaksAbsent?: boolean;
  git?: (l: Lancement) => Resultat | undefined;
}

/** Lanceur injecté : git passe par le vrai lanceur, toute autre commande est simulée (ok sauf indication). */
function fauxLanceur(o: OptionsFaux = {}): { lancer: Lanceur; appels: Lancement[]; lignes: () => string[] } {
  const appels: Lancement[] = [];
  const f: Lanceur = async (l) => {
    if (l.commande === 'git') {
      const r = o.git?.(l);
      return r ?? lancer(l);
    }
    const ligne = [l.commande, ...l.args].join(' ');
    appels.push(l);
    await o.avant?.(ligne, l);
    const absent = o.gitleaksAbsent === true && l.commande === 'gitleaks';
    const echec = absent || o.echec?.(ligne) === true;
    return {
      code: absent ? null : echec ? 1 : 0,
      signal: null,
      stdout: ligne === 'gitleaks version' && !absent ? '8.30.1\n' : '',
      stderr: echec ? 'échec simulé\n' : '',
      dureeMs: 5,
      delaiDepasse: false,
    };
  };
  return { lancer: f, appels, lignes: () => appels.map((a) => [a.commande, ...a.args].join(' ')) };
}

async function ciLocale(d: Depot, f: { lancer: Lanceur }, argv: string[] = [], extra: Partial<Dependances> = {}): Promise<{ code: number; texte: string }> {
  const sortie: string[] = [];
  const code = await executer(argv, {
    lancer: f.lancer,
    home: d.home,
    racine: d.racine,
    ecrire: (l) => sortie.push(l),
    maintenant: () => new Date('2026-11-18T10:00:00Z'),
    versionNode: 'v24.22.2',
    ...extra,
  });
  return { code, texte: sortie.join('\n') };
}

const recuDe = (d: Depot): Recu | null => lireRecu(d.home, git(d.racine, 'rev-parse', 'HEAD'));
const GARDEES = new Set(['PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'TMPDIR', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TERM', 'TZ', 'ASTRO_TELEMETRY_DISABLED', 'RTP_CONTENT_ROOT', 'RTP_MODE']);

describe('ci:local : exécution complète', () => {
  it('chaque étape npm ou npx est lancée isolée, l\'appel gitleaks version ne l\'est pas (quick 261204-ibm)', async () => {
    const d = depot();
    const f = fauxLanceur();
    const { code, texte } = await ciLocale(d, f);
    assert.equal(code, 0, texte);
    const etapes = f.appels.filter((a) => a.commande === 'npm' || a.commande === 'npx');
    assert.ok(etapes.length >= 3, `étapes npm ou npx : ${etapes.length}`);
    for (const a of etapes) assert.equal(a.isole, true, [a.commande, ...a.args].join(' '));
    const version = f.appels.find((a) => a.commande === 'gitleaks' && a.args[0] === 'version');
    assert.ok(version !== undefined, 'gitleaks version non appelé');
    assert.notEqual(version.isole, true);
  });

  it('tout vert sur un arbre propre : code 0, une ligne par étape, reçu 0700/0600 valide', async () => {
    const d = depot();
    const f = fauxLanceur();
    const avantAgent = process.env.SSH_AUTH_SOCK;
    process.env.SSH_AUTH_SOCK = '/tmp/agent-factice';
    const { code, texte } = await ciLocale(d, f).finally(() => {
      if (avantAgent === undefined) delete process.env.SSH_AUTH_SOCK;
      else process.env.SSH_AUTH_SOCK = avantAgent;
    });
    assert.equal(code, 0, texte);
    for (const e of ETAPES) assert.match(texte, new RegExp(`\\[ok\\] ${e.nomCi.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\(`));
    const sha = git(d.racine, 'rev-parse', 'HEAD');
    const chemin = cheminRecu(d.home, sha);
    assert.equal(statSync(chemin).mode & 0o777, 0o600);
    assert.equal(statSync(path.dirname(chemin)).mode & 0o777, 0o700);
    const recu = recuDe(d);
    assert.ok(recu);
    assert.match(recu.commit, /^[0-9a-f]{40}$/);
    assert.equal(recu.commit, sha);
    assert.equal(recu.arbre_propre, true);
    assert.equal(recu.partiel, false);
    assert.equal(recu.date, '2026-11-18T10:00:00.000Z');
    assert.equal(recu.node, 'v24.22.2');
    assert.equal(recu.secrets, 'ok');
    assert.equal(recu.gitleaks, '8.30.1');
    assert.equal(recu.etapes.length, ETAPES.length);
    assert.equal(recuValidePourDeploiement(recu, sha).ok, true);
    assert.match(texte, /reçu écrit : /);
    // HEAD = origin/main (commit déjà poussé) : base = premier parent, qui n'a pas de ids.lock.
    assert.equal(recu.base_ids, git(d.racine, 'rev-parse', 'HEAD^1'));
    assert.match(texte, /ids\.lock n'existe pas dans le commit de base/);
    assert.ok(!f.lignes().some((l) => l.startsWith('npm run ids')));
    // Environnement : envDeBase() plus les variables de l'étape, jamais process.env tel quel.
    for (const a of f.appels) {
      for (const k of Object.keys(a.env)) assert.ok(GARDEES.has(k), `variable ${k} transmise à ${a.commande}`);
      assert.equal(a.env.TZ, 'Europe/Paris');
      assert.equal(a.cwd, d.racine);
    }
    assert.equal(f.appels.find((a) => a.args.includes('dist-preview') && a.args.includes('build'))?.env.RTP_MODE, 'preview');
  });

  it('une étape échoue : code 1, les suivantes tournent, le reçu la note en échec et il est refusé', async () => {
    const d = depot();
    const f = fauxLanceur({ echec: (l) => l === 'npm run check' });
    const { code, texte } = await ciLocale(d, f);
    assert.equal(code, 1);
    assert.match(texte, /\[échec\] Vérifier les types \(astro check\)/);
    assert.ok(f.lignes().includes('npm test'));
    assert.ok(f.lignes().includes('npm run e2e'));
    const recu = recuDe(d);
    assert.equal(recu?.etapes.find((e) => e.id === 'check')?.resultat, 'echec');
    const v = recuValidePourDeploiement(recu, git(d.racine, 'rev-parse', 'HEAD'));
    assert.equal(v.ok, false);
    assert.match(v.motif, /Vérifier les types \(astro check\)/);
  });

  it('échec e2e : rappel du rapport Playwright', async () => {
    const d = depot();
    const { code, texte } = await ciLocale(d, fauxLanceur({ echec: (l) => l === 'npm run e2e' }));
    assert.equal(code, 1);
    assert.match(texte, /playwright-report/);
  });

  it('gitleaks absent : « non exécutée » en toutes lettres, code 0, reçu refusé en nommant gitleaks', async () => {
    const d = depot();
    const f = fauxLanceur({ gitleaksAbsent: true });
    const { code, texte } = await ciLocale(d, f);
    assert.equal(code, 0, texte);
    assert.match(texte, /\[non exécutée\] Chercher des secrets : gitleaks absent \(brew install gitleaks\)/);
    assert.match(texte, /recherche de secrets non exécutée : ce reçu ne permet pas de déployer/);
    assert.ok(!f.lignes().some((l) => l.startsWith('gitleaks git')));
    assert.ok(f.lignes().includes('npm run e2e'), 'le reste est quand même vérifié');
    const recu = recuDe(d);
    assert.equal(recu?.secrets, 'non_executee');
    assert.equal(recu?.gitleaks, null);
    const v = recuValidePourDeploiement(recu, git(d.racine, 'rev-parse', 'HEAD'));
    assert.equal(v.ok, false);
    assert.match(v.motif, /gitleaks/);
  });
});

describe('ci:local : arbre propre et HEAD immobile', () => {
  it('fichier non suivi et non ignoré au départ : étapes lancées, aucun reçu', async () => {
    const d = depot();
    writeFileSync(path.join(d.racine, 'nouveau.txt'), 'x\n');
    const f = fauxLanceur();
    const { texte } = await ciLocale(d, f);
    assert.ok(f.lignes().length > 0);
    assert.match(texte, /arbre de travail non propre : aucun reçu/);
    assert.equal(recuDe(d), null);
  });

  it('fichier ignoré par .gitignore : reçu écrit', async () => {
    const d = depot();
    mkdirSync(path.join(d.racine, 'dist'));
    writeFileSync(path.join(d.racine, 'dist', 'x'), 'x\n');
    const { code } = await ciLocale(d, fauxLanceur());
    assert.equal(code, 0);
    assert.equal(recuDe(d)?.arbre_propre, true);
  });

  it('fichier créé par une étape pendant l’exécution : aucun reçu', async () => {
    const d = depot();
    const f = fauxLanceur({
      avant: (l) => {
        if (l === 'npm test') writeFileSync(path.join(d.racine, 'trace.txt'), 'x\n');
      },
    });
    const { texte } = await ciLocale(d, f);
    assert.match(texte, /arbre de travail non propre : aucun reçu/);
    assert.equal(recuDe(d), null);
    rmSync(path.join(d.racine, 'trace.txt'));
    assert.equal(recuDe(d), null);
  });

  it('HEAD déplacé pendant l’exécution : aucun reçu, ni pour l’ancien ni pour le nouveau commit', async () => {
    const d = depot();
    const avant = git(d.racine, 'rev-parse', 'HEAD');
    const f = fauxLanceur({
      avant: (l) => {
        if (l === 'npm test') commitLocal(d, 'autre.txt', 'y\n');
      },
    });
    const { texte } = await ciLocale(d, f);
    assert.match(texte, /HEAD a changé pendant l'exécution : aucun reçu/);
    assert.equal(lireRecu(d.home, avant), null);
    assert.equal(recuDe(d), null);
  });
});

describe('ci:local : exécution partielle et options', () => {
  it('--etapes migrate-fictif,check : seules ces deux étapes, reçu partiel refusé', async () => {
    const d = depot();
    const f = fauxLanceur();
    const { code } = await ciLocale(d, f, ['--etapes', 'migrate-fictif,check']);
    assert.equal(code, 0);
    assert.deepEqual(f.lignes(), ['npm run migrate -- --check', 'npm run check']);
    const recu = recuDe(d);
    assert.equal(recu?.partiel, true);
    const v = recuValidePourDeploiement(recu, git(d.racine, 'rev-parse', 'HEAD'));
    assert.equal(v.ok, false);
    assert.match(v.motif, /partiel/);
  });

  it('--etapes avec un identifiant inconnu : code 2 et liste des identifiants', async () => {
    const d = depot();
    const f = fauxLanceur();
    const { code, texte } = await ciLocale(d, f, ['--etapes', 'check,inconnue']);
    assert.equal(code, 2);
    assert.match(texte, /inconnue/);
    for (const e of ETAPES) assert.ok(texte.includes(e.id), e.id);
    assert.deepEqual(f.lignes(), []);
  });

  it('option inconnue (--oui) : code 2 ; --liste : chaque identifiant et son nom ci.yml', async () => {
    const d = depot();
    assert.equal((await ciLocale(d, fauxLanceur(), ['--oui'])).code, 2);
    const { code, texte } = await ciLocale(d, fauxLanceur(), ['--liste']);
    assert.equal(code, 0);
    for (const e of ETAPES) assert.ok(texte.includes(e.id) && texte.includes(e.nomCi), e.id);
  });

  it('Node autre que 24 : code 2', async () => {
    const d = depot();
    const f = fauxLanceur();
    const { code, texte } = await ciLocale(d, f, [], { versionNode: 'v22.23.3' });
    assert.equal(code, 2);
    assert.match(texte, /Node 24/);
    assert.deepEqual(f.lignes(), []);
  });

  it('pas un dépôt git : code 2', async () => {
    const d = depot();
    const vide = mkdtempSync(path.join(tmpdir(), 'ci-local-vide-'));
    const { code } = await ciLocale({ ...d, racine: vide }, fauxLanceur());
    assert.equal(code, 2);
  });
});

describe('ci:local : base de ids.lock', () => {
  it('HEAD en avance sur origin/main : base = merge-base, ids.lock de la base passé à npm run ids', async () => {
    const d = depot();
    const pousse = git(d.racine, 'rev-parse', 'HEAD');
    commitLocal(d, 'ids.lock', 'id-a\nid-b\n');
    let contenuBase = '';
    const f = fauxLanceur({
      avant: (l, lt) => {
        if (l.startsWith('npm run ids')) contenuBase = readFileSync(lt.args[lt.args.length - 1] ?? '', 'utf8');
      },
    });
    const r = await baseIdsLock(f.lancer, d.racine);
    assert.equal(r.base, pousse);
    const { code } = await ciLocale(d, f, ['--etapes', 'ids-lock']);
    assert.equal(code, 0);
    assert.equal(contenuBase, 'id-a\n');
    assert.equal(recuDe(d)?.base_ids, pousse);
    const ids = f.lignes().find((l) => l.startsWith('npm run ids'));
    assert.match(ids ?? '', /^npm run ids -- --check --base \S+$/);
  });

  it('HEAD égal à origin/main : base = HEAD^1', async () => {
    const d = depot();
    const r = await baseIdsLock(fauxLanceur().lancer, d.racine);
    assert.equal(r.base, git(d.racine, 'rev-parse', 'HEAD^1'));
  });

  it('commit de base introuvable : étape en échec (échec fermé)', async () => {
    const d = depot();
    const f = fauxLanceur({
      git: (l) =>
        l.args[0] === 'merge-base'
          ? { code: 0, signal: null, stdout: `${'d'.repeat(40)}\n`, stderr: '', dureeMs: 1, delaiDepasse: false }
          : undefined,
    });
    const { code, texte } = await ciLocale(d, f, ['--etapes', 'ids-lock']);
    assert.equal(code, 1);
    assert.match(texte, /introuvable/);
    assert.equal(recuDe(d)?.etapes[0]?.resultat, 'echec');
  });

  it('origin/main absent : base introuvable, étape en échec', async () => {
    const d = depot();
    git(d.racine, 'remote', 'remove', 'origin');
    const { code } = await ciLocale(d, fauxLanceur(), ['--etapes', 'ids-lock']);
    assert.equal(code, 1);
  });
});

describe('recuValidePourDeploiement', () => {
  const sha = 'a'.repeat(40);
  const vert = (): Recu => ({
    version: 1,
    commit: sha,
    date: '2026-11-18T10:00:00.000Z',
    node: 'v24.22.2',
    arbre_propre: true,
    partiel: false,
    base_ids: 'b'.repeat(40),
    secrets: 'ok',
    gitleaks: '8.30.1',
    etapes: ETAPES.map((e) => ({ id: e.id, nomCi: e.nomCi, resultat: 'ok' as const, duree_ms: 1 })),
  });

  it('reçu complet et vert pour ce commit : accepté', () => {
    assert.equal(recuValidePourDeploiement(vert(), sha).ok, true);
  });

  it('chaque défaut est refusé avec son propre motif', () => {
    const motifs = new Set<string>();
    const cas: [string, Recu | null][] = [
      ['aucun', null],
      ['autre commit', { ...vert(), commit: 'c'.repeat(40) }],
      ['version', { ...vert(), version: 2 as unknown as 1 }],
      ['partiel', { ...vert(), partiel: true }],
      ['arbre', { ...vert(), arbre_propre: false }],
      ['secrets', { ...vert(), secrets: 'non_executee' }],
      ['étape', { ...vert(), etapes: vert().etapes.map((e) => (e.id === 'test' ? { ...e, resultat: 'echec' as const } : e)) }],
      ['étape manquante', { ...vert(), etapes: vert().etapes.filter((e) => e.id !== 'e2e') }],
    ];
    for (const [nom, recu] of cas) {
      const v = recuValidePourDeploiement(recu, sha);
      assert.equal(v.ok, false, nom);
      assert.ok(v.motif.length > 0, nom);
      motifs.add(v.motif);
    }
    assert.equal(motifs.size, cas.length);
  });

  it('lireRecu : JSON invalide ou forme inattendue donnent null', () => {
    const home = mkdtempSync(path.join(tmpdir(), 'ci-local-recu-'));
    const chemin = cheminRecu(home, sha);
    mkdirSync(path.dirname(chemin), { recursive: true });
    writeFileSync(chemin, '{pas du json');
    assert.equal(lireRecu(home, sha), null);
    writeFileSync(chemin, JSON.stringify({ version: 1, commit: sha }));
    assert.equal(lireRecu(home, sha), null);
    ecrireRecu(home, vert());
    assert.deepEqual(lireRecu(home, sha), vert());
  });

  it('cheminRecu refuse un commit qui n’a pas 40 hexadécimaux', () => {
    assert.throws(() => cheminRecu('/tmp', '../../etc'));
  });
});

describe('ci:local : verrou', () => {
  it('deux exécutions ne se chevauchent pas : la seconde sort en 2 en nommant le pid', async () => {
    const d = depot();
    let liberer: () => void = () => {};
    let demarre: () => void = () => {};
    const enCours = new Promise<void>((r) => {
      demarre = r;
    });
    const attente = new Promise<void>((r) => {
      liberer = r;
    });
    const premier = ciLocale(d, fauxLanceur({ avant: async (l) => { if (l === 'npm run check') { demarre(); await attente; } } }), ['--etapes', 'check']);
    await enCours;
    const second = await ciLocale(d, fauxLanceur(), ['--etapes', 'check']);
    liberer();
    assert.equal(second.code, 2);
    assert.match(second.texte, new RegExp(String(process.pid)));
    assert.equal((await premier).code, 0);
    // Verrou rendu : une troisième exécution passe.
    assert.equal((await ciLocale(d, fauxLanceur(), ['--etapes', 'check'])).code, 0);
  });

  it('verrou laissé par un processus mort : repris avec un avertissement', async () => {
    const d = depot();
    const mort = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' });
    const dossier = path.join(d.home, '.cache', 'rtp', 'ci', '.verrou');
    mkdirSync(dossier, { recursive: true });
    writeFileSync(path.join(dossier, 'pid'), mort.stdout);
    const { code, texte } = await ciLocale(d, fauxLanceur(), ['--etapes', 'check']);
    assert.equal(code, 0, texte);
    assert.match(texte, /repris/);
  });

  it('prendreVerrou : pris, refusé tant qu’il est tenu, rendu', () => {
    const home = mkdtempSync(path.join(tmpdir(), 'ci-local-verrou-'));
    const dossier = path.join(home, 'v');
    const rendre = prendreVerrou(dossier);
    assert.throws(() => prendreVerrou(dossier), new RegExp(String(process.pid)));
    rendre();
    prendreVerrou(dossier)();
  });

  it('IN-05 : verrou abandonné repris par renommage, sans reste ; un verrou repris entre-temps par un autre est rendu', () => {
    const home = mkdtempSync(path.join(tmpdir(), 'ci-local-verrou-'));
    const dossier = path.join(home, 'v');
    const mort = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' });
    mkdirSync(dossier, { recursive: true });
    writeFileSync(path.join(dossier, 'pid'), mort.stdout);
    const avertissements: string[] = [];
    const rendre = prendreVerrou(dossier, (m) => avertissements.push(m));
    assert.match(avertissements.join('\n'), /repris/);
    assert.equal(readFileSync(path.join(dossier, 'pid'), 'utf8'), String(process.pid));
    assert.deepEqual(readdirSync(home).filter((n) => n.includes('.abandon-')), [], 'aucun verrou renommé laissé');
    rendre();

    // Course : le verrou mort est remplacé par celui d'un processus vivant juste avant le renommage. Le pid relu
    // après le renommage n'est plus le pid mort : le verrou est rendu à son détenteur, VerrouPris.
    mkdirSync(dossier, { recursive: true });
    writeFileSync(path.join(dossier, 'pid'), mort.stdout);
    const vivant = String(process.ppid);
    let premiere = true;
    // Le second processus a repris : son pid est déjà écrit quand le premier renomme.
    const avertir = (): void => {
      if (premiere) writeFileSync(path.join(dossier, 'pid'), vivant);
      premiere = false;
    };
    assert.throws(() => prendreVerrou(dossier, avertir), /une autre exécution tourne déjà/);
    assert.equal(readFileSync(path.join(dossier, 'pid'), 'utf8'), vivant, 'verrou du second processus rendu intact');
    assert.deepEqual(readdirSync(home).filter((n) => n.includes('.abandon-')), []);
  });
});

// ---------- faux rouge des builds sous charge (quick 261203-jlz) ----------

/** Bloc de la liste « ✖ failing tests: » du reporter spec de Node 24 (format relevé sur une sortie redirigée). */
const bloc = (chemin: string, nom: string, erreur: string): string =>
  [`test at ${chemin}:12:5`, `✖ ${nom} (3.2ms)`, `  ${erreur}`, '      at TestContext.<anonymous> (file:///depot/x.ts:1:1)', '      at Test.run (node:internal/test_runner/test:1402:25)', ''].join('\n');

/** Sortie complète de npm test : lignes de build tué, résumé, puis la liste des tests en échec. */
function sortieTests(o: { tues?: string[]; fail: number; cancelled?: number; blocs: string[]; resume?: boolean }): string {
  const lignes = ['> reveletonprog@0.0.0 test', '> node --test "tests/**/*.test.ts"', '', '▶ squelette', '  ✔ un cas (1ms)'];
  for (const cle of o.tues ?? []) lignes.push(`${MARQUEUR_DELAI_BUILD} build « ${cle} » tuée après 120 s (délai du harnais tests/dist)`);
  lignes.push('[rtp:duree-build] « m1-preview » code 0 en 8.4 s');
  if (o.resume !== false) {
    lignes.push(`ℹ tests 812`, 'ℹ suites 140', `ℹ pass ${812 - o.fail}`, `ℹ fail ${o.fail}`, `ℹ cancelled ${o.cancelled ?? 0}`, 'ℹ skipped 0', 'ℹ todo 0', 'ℹ duration_ms 1497000', '');
    lignes.push('✖ failing tests:', '', ...o.blocs);
  }
  return lignes.join('\n');
}

const marque = (cle: string): string => `Error: ${MARQUEUR_DELAI_BUILD} build « ${cle} » tuée par le délai de 120 s du harnais tests/dist : charge de la machine, pas un échec du site`;
const BLOCS_MARQUES = [bloc('tests/dist/cas/squelette.cas.ts', 'page 404', marque('m1-production')), bloc('tests/dist/cas/niveaux.cas.ts', 'quatre niveaux', marque('niveaux-production'))];
const SORTIE_A = sortieTests({ tues: ['m1-production', 'niveaux-production'], fail: 2, blocs: BLOCS_MARQUES });
const SORTIE_B = sortieTests({ tues: ['m1-production', 'niveaux-production'], fail: 3, blocs: [...BLOCS_MARQUES, bloc('tests/veille/auto.test.ts', 'vrai rouge', 'Error: vrai')] });

describe('classerSortieTests (quick 261203-jlz)', () => {
  it('(a) tous les tests en échec sont des cas tests/dist marqués : delai, avec les clés dans le motif', () => {
    const c = classerSortieTests(SORTIE_A);
    assert.equal(c.resultat, 'delai', c.motif);
    assert.match(c.motif, /2 test\(s\) en échec/);
    assert.match(c.motif, /m1-production/);
    assert.match(c.motif, /niveaux-production/);
  });

  it('(b) un vrai test rouge en plus des cas marqués : echec', () => {
    assert.equal(classerSortieTests(SORTIE_B).resultat, 'echec');
  });

  it('(c) build réellement en échec (assertion, sans marqueur) : echec', () => {
    const s = sortieTests({ tues: ['m1-production'], fail: 1, blocs: [bloc('tests/dist/cas/squelette.cas.ts', 'build', 'AssertionError [ERR_ASSERTION]: astro build (m1-production) a échoué')] });
    assert.equal(classerSortieTests(s).resultat, 'echec');
  });

  it('(d) aucune ligne de build tué : echec', () => {
    assert.equal(classerSortieTests(sortieTests({ fail: 2, blocs: BLOCS_MARQUES })).resultat, 'echec');
  });

  it('(e) compte incohérent (ℹ fail 3, deux blocs) : echec', () => {
    assert.equal(classerSortieTests(sortieTests({ tues: ['m1-production'], fail: 3, blocs: BLOCS_MARQUES })).resultat, 'echec');
  });

  it('(f) ℹ cancelled 1 : echec', () => {
    assert.equal(classerSortieTests(sortieTests({ tues: ['m1-production'], fail: 2, cancelled: 1, blocs: BLOCS_MARQUES })).resultat, 'echec');
  });

  it('(g) bloc marqué hors de tests/dist : echec', () => {
    const s = sortieTests({ tues: ['m1-production'], fail: 1, blocs: [bloc('tests/scripts/ci-local.test.ts', 'imite le marqueur', marque('m1-production'))] });
    assert.equal(classerSortieTests(s).resultat, 'echec');
  });

  it('(h) même sortie que (a), colorée (séquences ANSI) et en CRLF : delai', () => {
    const couleur = SORTIE_A.replace(/^(✖|ℹ|test at)/gm, '\x1b[31m$1\x1b[39m').replace(/\n/g, '\r\n');
    assert.notEqual(couleur, SORTIE_A);
    assert.equal(classerSortieTests(couleur).resultat, 'delai');
  });

  it('(i) résumé absent : echec', () => {
    assert.equal(classerSortieTests(sortieTests({ tues: ['m1-production'], fail: 2, blocs: BLOCS_MARQUES, resume: false })).resultat, 'echec');
  });

  it('ℹ fail 0, marqueur après un autre texte dans l’erreur, ou chemin file:// sous tests/dist : cas limites', () => {
    assert.equal(classerSortieTests(sortieTests({ tues: ['k'], fail: 0, blocs: [] })).resultat, 'echec');
    const tardif = sortieTests({ tues: ['k'], fail: 1, blocs: [bloc('tests/dist/cas/x.cas.ts', 'x', `Error: autre chose ${MARQUEUR_DELAI_BUILD} build`)] });
    assert.equal(classerSortieTests(tardif).resultat, 'echec');
    const url = sortieTests({ tues: ['k'], fail: 1, blocs: [bloc('file:///depot/tests/dist/cas/x.cas.ts', 'x', marque('k'))] });
    assert.equal(classerSortieTests(url).resultat, 'delai');
  });
});

/** Lanceur dont l'étape `npm test` (ou une autre commande) rend un code et une sortie choisis. */
function lanceurSortie(o: { commande: string; code: number | null; stdout?: string; delaiDepasse?: boolean; echec?: (ligne: string) => boolean }): ReturnType<typeof fauxLanceur> {
  const base = fauxLanceur({ echec: o.echec });
  const f: Lanceur = async (l) => {
    const ligne = [l.commande, ...l.args].join(' ');
    if (ligne !== o.commande) return base.lancer(l);
    base.appels.push(l);
    return { code: o.code, signal: null, stdout: o.stdout ?? '', stderr: '', dureeMs: 5, delaiDepasse: o.delaiDepasse === true };
  };
  return { ...base, lancer: f };
}

const ETAPE_TEST = ETAPES.filter((e) => e.id === 'test');
const ETAPE_CHECK = ETAPES.filter((e) => e.id === 'check');

describe('executerEtapes : classement delai (quick 261203-jlz)', () => {
  const executerUne = async (etapes: typeof ETAPES, f: { lancer: Lanceur }) => {
    const lignes: string[] = [];
    const bilan = await executerEtapes(etapes, { lancer: f.lancer, racine: process.cwd(), ecrire: (l) => lignes.push(l) });
    return { bilan, texte: lignes.join('\n') };
  };

  it('étape test, code 1, sortie (a) : delai, marque [délai] et motif dans les détails', async () => {
    const { bilan, texte } = await executerUne(ETAPE_TEST, lanceurSortie({ commande: 'npm test', code: 1, stdout: SORTIE_A }));
    assert.equal(bilan.etapes[0]?.resultat, 'delai');
    assert.match(texte, /\[délai\] Lancer les tests/);
    assert.match(texte, /tués par le délai du harnais/);
  });

  it('étape test, code 1, sortie (b) : echec', async () => {
    const { bilan } = await executerUne(ETAPE_TEST, lanceurSortie({ commande: 'npm test', code: 1, stdout: SORTIE_B }));
    assert.equal(bilan.etapes[0]?.resultat, 'echec');
  });

  it('autre étape (check), code 1, sortie (a) : echec (le classement ne vaut que pour l’étape test)', async () => {
    const { bilan } = await executerUne(ETAPE_CHECK, lanceurSortie({ commande: 'npm run check', code: 1, stdout: SORTIE_A }));
    assert.equal(bilan.etapes[0]?.resultat, 'echec');
  });

  it('étape tuée par son propre délai (delaiDepasse) : delai, quelle que soit l’étape', async () => {
    for (const [etapes, commande] of [[ETAPE_TEST, 'npm test'], [ETAPE_CHECK, 'npm run check']] as const) {
      const { bilan, texte } = await executerUne(etapes, lanceurSortie({ commande, code: null, delaiDepasse: true }));
      assert.equal(bilan.etapes[0]?.resultat, 'delai', commande);
      assert.match(texte, /délai de \d+ min dépassé : processus arrêté/);
    }
  });

  it('étape test : sortie capturée et recopiée (copier: true), jamais héritée ; délai de 45 min', async () => {
    const f = fauxLanceur();
    await executerUne(ETAPE_TEST, f);
    const l = f.appels.find((a) => a.commande === 'npm' && a.args[0] === 'test');
    assert.equal(l?.copier, true);
    assert.notEqual(l?.heriter, true);
    assert.equal(l?.delaiMs, 45 * 60_000);
  });
});

describe('ci:local : sortie 3 et reçu delai (quick 261203-jlz)', () => {
  it('seule l’étape test en delai : code 3, reçu qui la porte, refusé au déploiement avec « délai » et le nomCi', async () => {
    const d = depot();
    const { code, texte } = await ciLocale(d, lanceurSortie({ commande: 'npm test', code: 1, stdout: SORTIE_A }));
    assert.equal(code, 3, texte);
    assert.match(texte, /1 interrompue\(s\) par un délai/);
    assert.match(texte, /interrompue par un délai : Lancer les tests/);
    const recu = recuDe(d);
    assert.equal(recu?.etapes.find((e) => e.id === 'test')?.resultat, 'delai');
    const v = recuValidePourDeploiement(recu, git(d.racine, 'rev-parse', 'HEAD'));
    assert.equal(v.ok, false);
    assert.match(v.motif, /délai/);
    assert.match(v.motif, /Lancer les tests/);
  });

  it('delai et echec ensemble : code 1', async () => {
    const d = depot();
    const { code } = await ciLocale(d, lanceurSortie({ commande: 'npm test', code: 1, stdout: SORTIE_A, echec: (l) => l === 'npm run check' }));
    assert.equal(code, 1);
  });

  it('recuValidePourDeploiement : secrets en delai refusé avec « délai »', () => {
    const sha = 'a'.repeat(40);
    const recu: Recu = {
      version: 1,
      commit: sha,
      date: '2026-12-03T10:00:00.000Z',
      node: 'v24.22.2',
      arbre_propre: true,
      partiel: false,
      base_ids: null,
      secrets: 'delai',
      gitleaks: '8.30.1',
      etapes: ETAPES.map((e) => ({ id: e.id, nomCi: e.nomCi, resultat: 'ok' as const, duree_ms: 1 })),
    };
    const v = recuValidePourDeploiement(recu, sha);
    assert.equal(v.ok, false);
    assert.match(v.motif, /délai/);
  });
});

describe('lancer : option copier (quick 261203-jlz)', () => {
  it('capture stdout et stderr comme en pipe, et le résultat est identique', async () => {
    const l = {
      commande: NODE,
      args: ['-e', 'process.stdout.write("sortie-copiee\\n");process.stderr.write("erreur-copiee\\n");process.exit(1)'],
      cwd: process.cwd(),
      env: ENV_MIN,
      delaiMs: DELAI,
      libelle: 'copier',
    };
    const avecCopie = await lancer({ ...l, copier: true });
    const sansCopie = await lancer(l);
    assert.equal(avecCopie.code, 1);
    assert.equal(avecCopie.stdout, 'sortie-copiee\n');
    assert.equal(avecCopie.stderr, 'erreur-copiee\n');
    assert.deepEqual({ ...avecCopie, dureeMs: 0 }, { ...sansCopie, dureeMs: 0 });
  });
});

describe('sortie gardée d’une étape non verte (quick 261203-jlz)', () => {
  const SHA = 'e'.repeat(40);
  const longue = (prefixe: string, n: number): string => Array.from({ length: n }, (_, i) => `${prefixe} ${i + 1}`).join('\n');

  it('cheminSortieEtape : commit de 40 hexadécimaux et identifiant ^[a-z0-9-]+$ seulement', () => {
    assert.equal(cheminSortieEtape('/h', SHA, 'test'), path.join('/h', '.cache', 'rtp', 'ci', `${SHA}.test.sortie.txt`));
    assert.throws(() => cheminSortieEtape('/h', '../../etc', 'test'));
    assert.throws(() => cheminSortieEtape('/h', SHA, '../x'));
    assert.throws(() => cheminSortieEtape('/h', SHA, 'Test'));
    assert.throws(() => cheminSortieEtape('/h', SHA, ''));
  });

  it('ecrireSortieEtape : 0600 dans un dossier 0700, en-tête, lignes repérées, 200 dernières lignes par section', () => {
    const home = mkdtempSync(path.join(tmpdir(), 'ci-local-sortie-'));
    const stdout = [longue('ligne', 450), SORTIE_A].join('\n');
    const chemin = ecrireSortieEtape(home, SHA, { id: 'test', nomCi: 'Lancer les tests' }, {
      resultat: 'delai',
      dureeMs: 1_497_000,
      motif: 'motif du classement',
      stdout,
      stderr: longue('erreur', 300),
      date: '2026-12-03T10:00:00.000Z',
    });
    assert.equal(chemin, cheminSortieEtape(home, SHA, 'test'));
    assert.equal(statSync(chemin).mode & 0o777, 0o600);
    assert.equal(statSync(path.dirname(chemin)).mode & 0o777, 0o700);
    const texte = readFileSync(chemin, 'utf8');
    for (const attendu of [SHA, 'test', 'Lancer les tests', 'delai', '24 min 57 s', '2026-12-03T10:00:00.000Z', 'motif du classement']) assert.ok(texte.includes(attendu), attendu);
    const sections = texte.split(/^== /m);
    const section = (nom: string): string[] => (sections.find((s) => s.startsWith(nom)) ?? '').split('\n').slice(1).filter((l) => l !== '');
    const reperees = section('lignes repérées');
    assert.ok(reperees.some((l) => l.startsWith(`${MARQUEUR_DELAI_BUILD} build « m1-production »`)));
    assert.ok(reperees.some((l) => l.startsWith('[rtp:duree-build]')));
    assert.ok(reperees.some((l) => l === 'ℹ fail 2'));
    assert.ok(reperees.some((l) => l.startsWith('test at tests/dist/cas/squelette.cas.ts')));
    assert.ok(!reperees.some((l) => l.startsWith('ligne ')));
    const finStdout = section('fin de stdout');
    const finStderr = section('fin de stderr');
    assert.ok(finStdout.length <= 200 && finStdout.length > 0, String(finStdout.length));
    assert.equal(finStderr.length, 200);
    assert.equal(finStderr[0], 'erreur 101');
    assert.equal(finStderr[199], 'erreur 300');
    assert.ok(reperees.length <= 200);
    assert.deepEqual(readdirSync(path.dirname(chemin)).filter((n) => n.includes('provisoire')), []);
  });

  it('lignes repérées plafonnées à 200', () => {
    const home = mkdtempSync(path.join(tmpdir(), 'ci-local-sortie-'));
    const chemin = ecrireSortieEtape(home, SHA, { id: 'test', nomCi: 'x' }, { resultat: 'echec', dureeMs: 1, stdout: longue('test at tests/a.ts:1:1 n°', 500), stderr: '', date: 'd' });
    const texte = readFileSync(chemin, 'utf8');
    const reperees = (texte.split(/^== /m).find((s) => s.startsWith('lignes repérées')) ?? '').split('\n').slice(1).filter((l) => l !== '');
    assert.equal(reperees.length, 200);
  });

  it('executerEtapes : fichier écrit pour delai et echec, ligne « sortie gardée », supprimé quand l’étape repasse ok', async () => {
    const home = mkdtempSync(path.join(tmpdir(), 'ci-local-sortie-'));
    const lignes: string[] = [];
    const ctx = (f: { lancer: Lanceur }) => ({ lancer: f.lancer, racine: process.cwd(), ecrire: (l: string) => lignes.push(l), sorties: { home, sha: SHA } });
    await executerEtapes(ETAPE_TEST, ctx(lanceurSortie({ commande: 'npm test', code: 1, stdout: SORTIE_A })));
    const cheminTest = cheminSortieEtape(home, SHA, 'test');
    assert.match(readFileSync(cheminTest, 'utf8'), /delai/);
    assert.ok(lignes.includes(`    sortie gardée : ${cheminTest}`), lignes.join('\n'));
    await executerEtapes(ETAPE_CHECK, ctx(lanceurSortie({ commande: 'npm run check', code: 1, stdout: 'erreur de type\n' })));
    assert.match(readFileSync(cheminSortieEtape(home, SHA, 'check'), 'utf8'), /erreur de type/);
    await executerEtapes(ETAPE_TEST, ctx(fauxLanceur()));
    assert.throws(() => statSync(cheminTest), /ENOENT/);
  });

  it('ci:local : la sortie de l’étape test en delai est gardée pour le commit courant', async () => {
    const d = depot();
    const { code } = await ciLocale(d, lanceurSortie({ commande: 'npm test', code: 1, stdout: SORTIE_A }));
    assert.equal(code, 3);
    const chemin = cheminSortieEtape(d.home, git(d.racine, 'rev-parse', 'HEAD'), 'test');
    assert.match(readFileSync(chemin, 'utf8'), /tués par le délai du harnais/);
  });
});
