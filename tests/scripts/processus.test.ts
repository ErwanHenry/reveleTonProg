// Lancement isolé et arrêt demandé (scripts/lib/processus.ts ; revue de la phase 9.2 : CR-01, WR-04, WR-05, WR-07).
// Processus factices (sh, sleep, node) dans un dossier temporaire ; aucun réseau. Chaque processus laissé en vie par
// un cas est tué à la fin, même en échec.
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { arbreDe, arreterArbreSync, lancer, lireProcessus, type ProcessusVu } from '../../scripts/lib/processus.ts';

const ENV = { PATH: process.env.PATH ?? '/usr/bin:/bin' };
const DELAI = 120_000;
const dossiers: string[] = [];
const pids: number[] = [];
after(() => {
  for (const p of pids) {
    try {
      process.kill(p, 'SIGKILL');
    } catch {
      // déjà mort
    }
    try {
      // Processus détachés : leur groupe aussi (jamais un groupe qui n'a pas été créé par ces tests).
      process.kill(-p, 'SIGKILL');
    } catch {
      // pas de groupe à ce pid
    }
  }
  for (const d of dossiers) rmSync(d, { recursive: true, force: true });
});
function temp(): string {
  const d = realpathSync(mkdtempSync(path.join(tmpdir(), 'rtp-processus-')));
  dossiers.push(d);
  return d;
}
const vivant = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const pgid = (pid: number): string => spawnSync('ps', ['-o', 'pgid=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim();
const lirePid = (f: string): number => {
  const n = Number.parseInt(readFileSync(f, 'utf8').trim(), 10);
  pids.push(n);
  return n;
};
async function attendreMort(pid: number, ms = 10_000): Promise<boolean> {
  const fin = Date.now() + ms;
  while (vivant(pid) && Date.now() < fin) await new Promise((r) => setTimeout(r, 100));
  return !vivant(pid);
}

describe('lancer isolé (CR-01, WR-04, WR-07)', () => {
  it('nouveau groupe et nouvelle session : pgid égal à son pid, différent de celui du parent', async () => {
    const r = await lancer({ commande: 'sh', args: ['-c', 'echo $$; ps -o pgid= -p $$'], cwd: '/', env: ENV, delaiMs: DELAI, libelle: 'groupe', isole: true });
    const [pid, groupe] = r.stdout.trim().split(/\s+/);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(groupe, pid);
    assert.notEqual(groupe, pgid(process.pid));
  });

  it('sans isolement : même groupe que le parent', async () => {
    const r = await lancer({ commande: 'sh', args: ['-c', 'ps -o pgid= -p $$'], cwd: '/', env: ENV, delaiMs: DELAI, libelle: 'groupe' });
    assert.equal(r.stdout.trim(), pgid(process.pid));
  });

  it('un descendant resté dans le groupe est tué quand le processus se termine, même s\'il garde la sortie ouverte', async () => {
    const d = temp();
    const f = path.join(d, 'pid');
    const debut = Date.now();
    const r = await lancer({ commande: 'sh', args: ['-c', `sleep 300 & echo $! > '${f}'; exit 0`], cwd: '/', env: ENV, delaiMs: DELAI, libelle: 'survivant', isole: true });
    assert.equal(r.code, 0, r.stderr);
    assert.ok(Date.now() - debut < 60_000, 'lancer n\'a pas attendu le descendant');
    assert.ok(await attendreMort(lirePid(f)), 'descendant encore vivant');
  });

  it('un descendant qui crée sa propre session et garde la sortie ouverte ne bloque pas la fin (délai de grâce)', async () => {
    const d = temp();
    const f = path.join(d, 'pid');
    const script = `const c = require('child_process').spawn('sleep', ['300'], { detached: true, stdio: ['ignore', 'inherit', 'inherit'] }); require('fs').writeFileSync(${JSON.stringify(f)}, String(c.pid)); c.unref();`;
    const debut = Date.now();
    const r = await lancer({ commande: process.execPath, args: ['-e', script], cwd: '/', env: ENV, delaiMs: DELAI, libelle: 'évadé', isole: true });
    assert.equal(r.code, 0, r.stderr);
    assert.ok(Date.now() - debut < 60_000, 'lancer a attendu la fin du descendant évadé');
    const p = lirePid(f);
    assert.ok(vivant(p), 'le filet ne prétend pas tuer un descendant sorti du groupe');
  });
});

describe('arrêt demandé (WR-05)', () => {
  it('signal d\'arrêt pendant l\'exécution : le processus et son groupe sont tués', async () => {
    const d = temp();
    const f = path.join(d, 'pid');
    const arret = new AbortController();
    const p = lancer({ commande: 'sh', args: ['-c', `sleep 300 & echo $! > '${f}'; wait`], cwd: '/', env: ENV, delaiMs: DELAI, libelle: 'long', isole: true, arret: arret.signal });
    const fin = Date.now() + 30_000;
    while (!existsSync(f) && Date.now() < fin) await new Promise((r) => setTimeout(r, 50));
    arret.abort();
    const r = await p;
    assert.notEqual(r.code, 0);
    assert.ok(await attendreMort(lirePid(f)), 'petit-enfant encore vivant');
  });

  it('arrêt déjà demandé : rien n\'est lancé', async () => {
    const d = temp();
    const f = path.join(d, 'temoin');
    const arret = new AbortController();
    arret.abort();
    const r = await lancer({ commande: 'sh', args: ['-c', `: > '${f}'`], cwd: '/', env: ENV, delaiMs: DELAI, libelle: 'jamais', arret: arret.signal });
    assert.equal(r.code, null);
    assert.match(r.stderr, /arrêt demandé, non lancé/);
    assert.equal(existsSync(f), false);
  });
});

// Quick 261204-ibm : le webServer de Playwright et ses navigateurs sont lancés `detached` (nouvelle session) ; un
// arrêt qui ne visait que le processus ou son groupe les laissait vivants (serveurs e2e orphelins sur 4173 et 4174).
describe('arbre des descendants (quick 261204-ibm)', () => {
  const vu = (pid: number, ppid: number, pgid: number): ProcessusVu => ({ pid, ppid, pgid, debut: `Thu Dec  3 10:00:${String(pid % 60).padStart(2, '0')} 2026` });
  // Le processus courant (300 pour parent, sans lien avec 100) et ses ancêtres sont dans la table, jamais dans le résultat.
  const soi = [vu(process.pid, 300, 300), vu(300, 1, 100)];
  const table: ProcessusVu[] = [
    vu(1, 0, 1),
    vu(100, 50, 50),
    vu(101, 100, 50),
    vu(102, 101, 102), // nouvelle session, comme le webServer de Playwright
    vu(103, 1, 102), // enfant de 102 dont le parent intermédiaire est mort : rattaché à 1, resté dans le groupe de 102
    vu(200, 1, 200), // sans lien
    ...soi,
  ];
  const pidsDe = (l: readonly ProcessusVu[]): number[] => l.map((p) => p.pid).sort((a, b) => a - b);

  it('arbreDe (pur) : descendants par parenté et par groupe mené, racine comprise ou non, jamais un voisin ni soi', () => {
    assert.deepEqual(pidsDe(arbreDe(table, 100, { inclureRacine: true })), [100, 101, 102, 103]);
    assert.deepEqual(pidsDe(arbreDe(table, 100, { inclureRacine: false })), [101, 102, 103]);
  });

  it('arbreDe (pur) : avec un groupe, ses membres rattachés à 1 et leurs descendants, racine déjà sortie', () => {
    const t = [vu(104, 1, 100), vu(105, 104, 100), vu(106, 105, 106), vu(107, 106, 106), vu(200, 1, 200), ...soi];
    assert.deepEqual(pidsDe(arbreDe(t, 100, { groupe: 100, inclureRacine: false })), [104, 105, 106, 107]);
    assert.deepEqual(pidsDe(arbreDe([...table, vu(104, 1, 100), vu(105, 104, 100)], 100, { groupe: 100, inclureRacine: true })), [100, 101, 102, 103, 104, 105]);
  });

  it('arbreDe (pur) : une racine ancêtre du processus courant ne donne rien, pid 0 et 1 jamais', () => {
    const t = [vu(400, 1, 400), vu(process.pid, 400, 400), vu(401, 400, 400)];
    assert.deepEqual(arbreDe(t, 400, { inclureRacine: true }), []);
    assert.deepEqual(arbreDe(table, 1, { inclureRacine: true }), []);
  });

  it('lireProcessus lit ce processus avec son parent et son groupe', () => {
    const t = lireProcessus();
    assert.ok(t !== null, 'ps illisible');
    const moi = t.find((p) => p.pid === process.pid);
    assert.ok(moi !== undefined);
    assert.equal(moi.ppid, process.ppid);
    assert.equal(String(moi.pgid), pgid(process.pid));
    assert.ok(moi.debut.length > 0);
  });

  /**
   * Script d'un processus intermédiaire : lance un petit-enfant `detached` (nouvelle session) qui ignore SIGTERM et un
   * petit-enfant ordinaire, écrit leurs pid, puis attend. Le dossier temporaire est dans la ligne de commande de chacun
   * (repérage par `pgrep -f rtp-processus-`).
   */
  const intermediaire = (d: string, ignorerTerm: boolean): string =>
    [
      "const { spawn } = require('child_process');",
      "const fs = require('fs');",
      `const d = ${JSON.stringify(d)};`,
      "const a = spawn(process.execPath, ['-e', \"process.on('SIGTERM', () => {}); setInterval(() => {}, 1000);\", d], { detached: true, stdio: 'ignore' });",
      'a.unref();',
      "const b = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000);', d], { stdio: 'ignore' });",
      "fs.writeFileSync(d + '/b.pid', String(b.pid));",
      "fs.writeFileSync(d + '/a.pid', String(a.pid));",
      ignorerTerm ? "process.on('SIGTERM', () => {});" : '',
      'setInterval(() => {}, 1000);',
    ].join('\n');
  async function attendreFichier(f: string, ms = 30_000): Promise<void> {
    const fin = Date.now() + ms;
    while (!existsSync(f) && Date.now() < fin) await new Promise((r) => setTimeout(r, 50));
  }
  /** Délai assez long pour que l'intermédiaire ait lancé ses petits-enfants même sur une machine chargée. */
  const DELAI_COURT = 3_000;

  for (const isole of [false, true]) {
    it(`délai dépassé (${isole ? 'isolé' : 'non isolé'}) : le petit-enfant d'une autre session et le petit-enfant ordinaire sont tués`, async () => {
      const d = temp();
      const r = await lancer({ commande: process.execPath, args: ['-e', intermediaire(d, false), d], cwd: '/', env: ENV, delaiMs: DELAI_COURT, libelle: 'arbre', isole });
      assert.equal(r.delaiDepasse, true);
      const a = lirePid(path.join(d, 'a.pid'));
      const b = lirePid(path.join(d, 'b.pid'));
      assert.ok(await attendreMort(a), 'petit-enfant détaché encore vivant');
      assert.ok(await attendreMort(b), 'petit-enfant ordinaire encore vivant');
    });
  }

  it('intermédiaire qui ignore SIGTERM : tué au SIGKILL, son petit-enfant d\'une autre session aussi (relevé avant le premier signal)', async () => {
    const d = temp();
    const r = await lancer({ commande: process.execPath, args: ['-e', intermediaire(d, true), d], cwd: '/', env: ENV, delaiMs: DELAI_COURT, libelle: 'têtu' });
    assert.equal(r.delaiDepasse, true);
    assert.equal(r.signal, 'SIGKILL');
    assert.ok(await attendreMort(lirePid(path.join(d, 'a.pid'))), 'petit-enfant détaché encore vivant');
    assert.ok(await attendreMort(lirePid(path.join(d, 'b.pid'))), 'petit-enfant ordinaire encore vivant');
  });

  it('un voisin non descendant reste vivant après le délai d\'un autre lancement', async () => {
    const d = temp();
    const voisin = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000);', d], { detached: true, stdio: 'ignore' });
    voisin.unref();
    assert.ok(voisin.pid !== undefined);
    pids.push(voisin.pid);
    const r = await lancer({ commande: process.execPath, args: ['-e', intermediaire(d, false), d], cwd: '/', env: ENV, delaiMs: DELAI_COURT, libelle: 'arbre' });
    assert.equal(r.delaiDepasse, true);
    assert.ok(await attendreMort(lirePid(path.join(d, 'a.pid'))));
    assert.ok(vivant(voisin.pid), 'le voisin a été tué');
  });

  it('arrêt demandé (WR-05) : le petit-enfant d\'une autre session est tué aussi', async () => {
    const d = temp();
    const arret = new AbortController();
    const p = lancer({ commande: process.execPath, args: ['-e', intermediaire(d, false), d], cwd: '/', env: ENV, delaiMs: DELAI, libelle: 'long', arret: arret.signal });
    await attendreFichier(path.join(d, 'a.pid'));
    arret.abort();
    const r = await p;
    assert.notEqual(r.code, 0);
    assert.ok(await attendreMort(lirePid(path.join(d, 'a.pid'))), 'petit-enfant détaché encore vivant');
    assert.ok(await attendreMort(lirePid(path.join(d, 'b.pid'))), 'petit-enfant ordinaire encore vivant');
  });

  it('arreterArbreSync sans la racine : enfant et petit-enfant d\'une autre session morts, la racine vivante', async () => {
    const d = temp();
    // Racine : lance un enfant qui est lui-même l'intermédiaire (petit-enfant détaché + petit-enfant ordinaire).
    const racine = spawn(process.execPath, ['-e', `const c = require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(intermediaire(d, false))}, ${JSON.stringify(d)}], { stdio: 'ignore' }); require('fs').writeFileSync(${JSON.stringify(d)} + '/c.pid', String(c.pid)); setInterval(() => {}, 1000);`, d], { detached: true, stdio: 'ignore' });
    racine.unref();
    assert.ok(racine.pid !== undefined);
    pids.push(racine.pid);
    await attendreFichier(path.join(d, 'a.pid'));
    await attendreFichier(path.join(d, 'c.pid'));
    const c = lirePid(path.join(d, 'c.pid'));
    const a = lirePid(path.join(d, 'a.pid'));
    const b = lirePid(path.join(d, 'b.pid'));
    arreterArbreSync(racine.pid, { inclureRacine: false, graceMs: 3_000 });
    assert.ok(await attendreMort(a, 2_000), 'petit-enfant détaché encore vivant');
    assert.ok(await attendreMort(b, 2_000), 'petit-enfant ordinaire encore vivant');
    assert.ok(await attendreMort(c, 2_000), 'enfant encore vivant');
    assert.ok(vivant(racine.pid), 'la racine a été tuée');
  });
});
