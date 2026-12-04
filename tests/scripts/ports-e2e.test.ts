// Ports e2e vérifiés avant le build (scripts/lib/ports-e2e.ts, quick 261204-ibm) : classement pur des écouteurs, puis
// vrais processus sur des ports libres choisis par le test (jamais 4173 ni 4174), dans des racines temporaires. Seuls
// les processus lancés ici sont tués, tous, à la fin, même en échec. Aucun réseau hors 127.0.0.1.
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { MESSAGE_EN_COURS, MESSAGE_ETRANGER, classerEcouteur, libererPortsE2e, portLibre, type Ecouteur } from '../../scripts/lib/ports-e2e.ts';

const dossiers: string[] = [];
const pids: number[] = [];
after(() => {
  for (const p of pids) {
    try {
      process.kill(-p, 'SIGKILL');
    } catch {
      // pas de groupe
    }
    try {
      process.kill(p, 'SIGKILL');
    } catch {
      // déjà mort
    }
  }
  for (const d of dossiers) rmSync(d, { recursive: true, force: true });
});

describe('classerEcouteur (pur)', () => {
  const R = '/r/wt';
  const e = (commande: string, autres: Partial<Ecouteur> = {}): Ecouteur => ({ pid: 4242, commande, cwd: R, ppid: 1, commandeParent: null, ...autres });
  const verdict = (x: Ecouteur, port = 4173): string => classerEcouteur(x, port, R).verdict;

  it('serveur e2e de ce worktree rattaché à launchd : orphelin, sous toutes ses formes', () => {
    assert.equal(verdict(e(`node e2e/serveur.ts ${R}/dist-e2e/m1 4173`)), 'orphelin');
    assert.equal(verdict(e(`/Users/x/.local/share/fnm/node-versions/v24/installation/bin/node e2e/serveur.ts ${R}/dist-e2e/m1 4173`)), 'orphelin');
    assert.equal(verdict(e(`node ${R}/e2e/serveur.ts ${R}/dist-e2e/m1 4173`)), 'orphelin');
    assert.equal(verdict(e('node e2e/serveur.ts dist-e2e/reel 4174'), 4174), 'orphelin');
    assert.equal(verdict(e(`node e2e/serveur.ts ${R}/dist-e2e/reel 4174 --sans-entete-csp`), 4174), 'orphelin');
    assert.equal(verdict(e(`node --no-warnings e2e/serveur.ts ${R}/dist-e2e/m1 4173`)), 'orphelin');
    assert.equal(verdict(e(`node e2e/serveur.ts ${R}/dist e2e/m1 4173`)), 'orphelin', 'dist avec une espace');
  });

  it('tout le reste : étranger, avec un motif', () => {
    const nid = `${R}/.claude/worktrees/x`;
    assert.equal(verdict(e('node e2e/serveur.ts /ailleurs/dist-e2e/m1 4173')), 'etranger');
    assert.equal(classerEcouteur(e('node e2e/serveur.ts /ailleurs/dist-e2e/m1 4173'), 4173, R).motif, 'dist hors du worktree');
    assert.equal(verdict(e(`node e2e/serveur.ts ${nid}/dist-e2e/m1 4173`, { cwd: nid })), 'etranger', 'worktree imbriqué sous la racine');
    assert.equal(classerEcouteur(e(`node e2e/serveur.ts ${R}/dist-e2e/m1 4173`, { cwd: '/autre' }), 4173, R).motif, 'dossier de travail différent');
    assert.equal(verdict(e(`node e2e/serveur.ts ${R}/dist-e2e/m1 4173`, { cwd: null })), 'etranger');
    assert.equal(classerEcouteur(e(`node e2e/serveur.ts ${R}/dist-e2e/m1 4174`), 4173, R).motif, 'port différent');
    assert.equal(classerEcouteur(e(`node scripts/autre.ts ${R}/dist-e2e/m1 4173`), 4173, R).motif, 'pas un serveur e2e');
    assert.equal(verdict(e(`python3 e2e/serveur.ts ${R}/dist-e2e/m1 4173`)), 'etranger');
    assert.equal(verdict(e(`node e2e/serveur.ts  4173`)), 'etranger', 'dist vide');
    assert.equal(verdict(e('')), 'etranger');
    assert.equal(verdict(e(`node e2e/serveur.ts ${R} 4173`)), 'etranger', 'la racine elle-même n\'est pas sous la racine');
  });

  it('Playwright vivant parmi les ascendants : en cours, jamais orphelin', () => {
    const parent = '/bin/sh -c node e2e/serveur.ts "/r/wt/dist-e2e/m1" 4173\nnode /r/wt/node_modules/.bin/playwright test';
    assert.equal(verdict(e(`node e2e/serveur.ts ${R}/dist-e2e/m1 4173`, { ppid: 999, commandeParent: parent })), 'en_cours');
    assert.equal(verdict(e(`node e2e/serveur.ts ${R}/dist-e2e/m1 4173`, { ppid: 999, commandeParent: 'node scripts/e2e.ts' })), 'orphelin');
    assert.equal(verdict(e('node -e x 4173', { commandeParent: parent })), 'etranger');
  });
});

/** Port libre choisi par le système (jamais 4173 ni 4174). */
async function portAuHasard(): Promise<number> {
  for (;;) {
    const port = await new Promise<number>((resolve, reject) => {
      const s = createServer();
      s.once('error', reject);
      s.listen(0, '127.0.0.1', () => {
        const a = s.address();
        const p = typeof a === 'object' && a !== null ? a.port : 0;
        s.close(() => resolve(p));
      });
    });
    if (port !== 4173 && port !== 4174 && port > 0) return port;
  }
}

/** Racine temporaire réelle avec un e2e/serveur.ts minimal et un dist-e2e/m1. */
function racineTemp(): string {
  const r = realpathSync(mkdtempSync(path.join(tmpdir(), 'rtp-ports-e2e-')));
  dossiers.push(r);
  mkdirSync(path.join(r, 'e2e'), { recursive: true });
  mkdirSync(path.join(r, 'dist-e2e', 'm1'), { recursive: true });
  writeFileSync(
    path.join(r, 'e2e', 'serveur.ts'),
    "import { createServer } from 'node:http';\ncreateServer((_q, r) => r.end('ok')).listen(Number(process.argv[3]), '127.0.0.1');\n",
  );
  return r;
}

const vivant = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
};

async function lancerServeur(args: string[], cwd: string, port: number): Promise<number> {
  const c = spawn(process.execPath, args, { cwd, detached: true, stdio: 'ignore' });
  c.unref();
  assert.ok(c.pid !== undefined);
  pids.push(c.pid);
  const fin = Date.now() + 10_000;
  while ((await portLibre(port)) && Date.now() < fin) await new Promise((r) => setTimeout(r, 100));
  assert.equal(await portLibre(port), false, 'le faux serveur n\'écoute pas');
  return c.pid;
}

const lsofAbsent = process.platform !== 'darwin' && (spawnSync('lsof', ['-v']).error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT';

describe('libererPortsE2e (vrais processus)', () => {
  it('port libre : ok, aucun message', async () => {
    const r = racineTemp();
    const port = await portAuHasard();
    const lignes: string[] = [];
    const res = await libererPortsE2e([port], r, (l) => lignes.push(l));
    assert.deepEqual(res, { ok: true, messages: [] });
    assert.deepEqual(lignes, []);
  });

  it('serveur e2e orphelin de ce worktree : arrêté, port libéré', { skip: lsofAbsent ? 'lsof absent' : false }, async () => {
    const r = racineTemp();
    const port = await portAuHasard();
    const pid = await lancerServeur(['e2e/serveur.ts', path.join(r, 'dist-e2e', 'm1'), String(port)], r, port);
    const lignes: string[] = [];
    const res = await libererPortsE2e([port], r, (l) => lignes.push(l));
    assert.equal(res.ok, true, res.messages.join('\n'));
    assert.deepEqual(res.messages, [`e2e : serveur e2e orphelin de ce worktree arrêté (port ${port}, pid ${pid})`]);
    assert.deepEqual(lignes, res.messages);
    assert.equal(await portLibre(port), true);
    assert.equal(vivant(pid), false);
  });

  it('serveur e2e d\'une autre racine : non arrêté, message avec port, pid et processus étranger', { skip: lsofAbsent ? 'lsof absent' : false }, async () => {
    const r = racineTemp();
    const autre = racineTemp();
    const port = await portAuHasard();
    const pid = await lancerServeur(['e2e/serveur.ts', path.join(autre, 'dist-e2e', 'm1'), String(port)], autre, port);
    const res = await libererPortsE2e([port], r, () => {});
    assert.equal(res.ok, false);
    assert.equal(res.messages.length, 1);
    const m = res.messages[0] ?? '';
    assert.ok(m.includes(`port ${port}`), m);
    assert.ok(m.includes(`pid ${pid}`), m);
    assert.ok(m.includes(MESSAGE_ETRANGER), m);
    assert.ok(!m.includes(MESSAGE_EN_COURS), m);
    assert.ok(vivant(pid), 'le processus étranger a été tué');
    assert.equal(await portLibre(port), false);
  });

  it('autre script dans ce worktree : non arrêté, processus étranger', { skip: lsofAbsent ? 'lsof absent' : false }, async () => {
    const r = racineTemp();
    const port = await portAuHasard();
    const pid = await lancerServeur(['-e', "require('node:net').createServer().listen(Number(process.argv[1]), '127.0.0.1')", String(port), r], r, port);
    const res = await libererPortsE2e([port], r, () => {});
    assert.equal(res.ok, false);
    const m = res.messages.join('\n');
    assert.ok(m.includes(`port ${port}`) && m.includes(`pid ${pid}`) && m.includes(MESSAGE_ETRANGER), m);
    assert.ok(vivant(pid), 'le processus étranger a été tué');
  });
});
