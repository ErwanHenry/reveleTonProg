// Seul fichier de test autorisé à lancer `astro build` (voir tests/dist/contexte.ts).
// Il construit un site à la fois (spawnSync), mémorise chaque build par clé, puis charge chaque module
// tests/dist/cas/*.cas.ts (ordre alphabétique) : les tranches suivantes ajoutent leurs assertions
// dans un nouveau module, sans toucher à ce fichier.
// Exception assumée (07-04, HEB-06) : `construire` accepte une option `env` (fusionnée en dernier, la clé de
// mémoire reste celle de l'appelant) et supprime un RTP_DEPLOIEMENT hérité du shell, comme RTP_MODE : un
// développeur qui a exporté RTP_DEPLOIEMENT=1 ne fait plus échouer toutes les builds de test, et le cas
// « build de déploiement refusée » demande la variable explicitement.
// Délai d'un build (quick 261203-jlz) : 600 s (un build normal dure moins de 10 s ; 120 s tuait des builds sous
// charge, et chaque cas de la clé échouait, en faux rouge). Un build tué lève une erreur qui commence par le marqueur
// [rtp:delai-build-depasse] (interpreterBuild), mémorisée et relevée pour chaque cas de la même clé ; chaque build
// écrit sa durée sur stderr (`[rtp:duree-build]`).
import { after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { interpreterBuild, type Build, type ContexteSite } from './contexte.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ASTRO_BIN = path.join(REPO_ROOT, 'node_modules', '.bin', 'astro');
const DOSSIER_CAS = path.join(REPO_ROOT, 'tests', 'dist', 'cas');

// RTP_TEST_DELAI_BUILD_MS ne sert qu'à la mesure (entier >= 1000) : ci:local ne le transmet jamais, son
// environnement (envDeBase) retire toute variable RTP_.
const DELAI_BUILD_BRUT = process.env.RTP_TEST_DELAI_BUILD_MS;
if (DELAI_BUILD_BRUT !== undefined && (!/^\d+$/.test(DELAI_BUILD_BRUT) || Number(DELAI_BUILD_BRUT) < 1000)) {
  assert.fail(`RTP_TEST_DELAI_BUILD_MS doit être un entier de millisecondes >= 1000 (reçu : « ${DELAI_BUILD_BRUT} »)`);
}
const DELAI_BUILD_MS = DELAI_BUILD_BRUT === undefined ? 600_000 : Number(DELAI_BUILD_BRUT);

const tmpDirs: string[] = [];
after(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
});

function tmp(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rtp-'));
  tmpDirs.push(dir);
  return dir;
}

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => {
      const p = path.join(dir, e.name);
      return e.isDirectory() ? walk(p) : [p];
    })
    .sort();
}

/** Build mémorisé par clé, ou l'erreur d'un build tué (relevée à chaque appel, sans reconstruire). */
const builds = new Map<string, Build | Error>();

const ctx: ContexteSite = {
  repoRoot: REPO_ROOT,
  tmp,
  construire(cle, { racine, mode, env: envCas }) {
    const memo = builds.get(cle);
    if (memo instanceof Error) throw new Error(memo.message);
    if (memo) return memo;
    assert.ok(
      fs.existsSync(ASTRO_BIN),
      `astro est introuvable (${ASTRO_BIN}) : lancez « npm install » avant ce test (build « ${cle} », RTP_CONTENT_ROOT=${racine})`,
    );
    const outDir = path.join(tmp(), 'dist');
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      RTP_CONTENT_ROOT: racine, // lu par content-core (root.ts)
      ASTRO_TELEMETRY_DISABLED: '1',
    };
    // Jamais de RTP_MODE hérité : sans mode demandé, le build prend le défaut fail-closed (production).
    if (mode === undefined) delete env.RTP_MODE;
    else env.RTP_MODE = mode;
    // Jamais de RTP_DEPLOIEMENT hérité : la garde de déploiement (config/site.yml) ferait échouer chaque build.
    delete env.RTP_DEPLOIEMENT;
    if (envCas !== undefined) Object.assign(env, envCas);
    const debut = Date.now();
    const res = spawnSync(ASTRO_BIN, ['build', '--outDir', outDir], { cwd: REPO_ROOT, env, encoding: 'utf8', timeout: DELAI_BUILD_MS });
    let status: number;
    try {
      ({ status } = interpreterBuild(
        cle,
        { status: res.status, signal: res.signal, error: res.error as NodeJS.ErrnoException | undefined },
        { delaiMs: DELAI_BUILD_MS, dureeMs: Date.now() - debut, ecrire: (l) => process.stderr.write(`${l}\n`) },
      ));
    } catch (e) {
      const erreur = e instanceof Error ? e : new Error(String(e));
      builds.set(cle, erreur);
      throw erreur;
    }
    const build: Build = { status, output: `${res.stdout ?? ''}${res.stderr ?? ''}`, outDir };
    builds.set(cle, build);
    return build;
  },
  lire: (outDir, chemin) => fs.readFileSync(path.join(outDir, chemin), 'utf8'),
  fichiers: (outDir) => walk(outDir),
  pagesHtml: (outDir) => walk(outDir).filter((f) => f.endsWith('.html')),
};

const modules = fs
  .readdirSync(DOSSIER_CAS)
  .filter((f) => f.endsWith('.cas.ts'))
  .sort();
assert.ok(modules.length > 0, `aucun module de cas dans ${DOSSIER_CAS}`);

// Tous les modules sont importés avant de déclarer la première suite. Alterner `await import()` et
// `describe()` laisse le test racine démarrer entre deux imports : si une suite entièrement filtrée par
// --test-name-pattern se termine alors qu'aucune autre n'est encore déclarée, la racine se croit finie,
// lance son `after` et supprime les dist mémorisés pendant que les suites suivantes en ont besoin.
const declarations: [string, (c: ContexteSite) => void][] = [];
for (const fichier of modules) {
  const mod = (await import(pathToFileURL(path.join(DOSSIER_CAS, fichier)).href)) as { default?: (c: ContexteSite) => void };
  assert.equal(typeof mod.default, 'function', `${fichier} doit exporter par défaut une fonction (ctx) => void`);
  declarations.push([fichier, mod.default as (c: ContexteSite) => void]);
}
for (const [fichier, declarer] of declarations) {
  describe(fichier.replace(/\.cas\.ts$/, ''), { concurrency: false }, () => declarer(ctx));
}
