// Phase 10.3 plan 05 : codes fermés et alertes de l'automate. Faux executer, faux fetch, aucun réseau.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CODES_ARRET, CODES_ISSUE, CODES_TRANSITOIRES, estCodeAuto } from '../../scripts/lib/veille/codes-auto.ts';
import { LIBELLES, PREFIXES_ALERTE, ajouterBoite, envoyerAlerteAuto, texteAlerteAuto, viderBoite } from '../../scripts/lib/veille/alertes-auto.ts';
import type { Alerte } from '../../scripts/lib/veille/alertes-auto.ts';
import type { Executer, Fetch } from '../../scripts/lib/veille/alertes.ts';
import { motsInterdits } from '../../src/lib/content-core/rules/text/forbidden.ts';

const JETON = '123456:SECRET-jeton-auto-fictif';
const CONV = '555000111';
const HOME = '/Users/test';
const SHA = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';

const alerte = (o: Partial<Alerte> = {}): Alerte => ({ code: 'publie', mode: 'publier', comptes: '1 entrée', sha: SHA, rapport: `${HOME}/.cache/rtp/veille/rapports-auto/x.md`, fiches: ['jean-dupont'], home: HOME, ...o });

function fauxExecuter(): { executer: Executer; appels: string[][] } {
  const appels: string[][] = [];
  const executer: Executer = (cmd, args) => {
    appels.push([cmd, ...args]);
    if (cmd === '/usr/bin/security') return { status: 0, stdout: `${args.includes('rtp-veille-telegram-jeton') ? JETON : CONV}\n`, stderr: '' };
    return { status: 0, stdout: '', stderr: '' };
  };
  return { executer, appels };
}

describe('codes fermés', () => {
  it('25 arrêts (controle_inacheve ajouté par le quick 261203-jlz), 9 issues (main_en_ligne ajoutée par le quick 261203-ch6, reprise_epuisee par le quick 261208-gbf, revue_epuisee par le quick 261211-3o6, theme_ouvert et theme_bloque par le quick 261211-4n4), disjoints ; motif_a_decider et date_au_mois retirés (décision du 2026-12-01)', () => {
    assert.equal(CODES_ARRET.length, 25);
    for (const c of ['motif_a_decider', 'date_au_mois']) {
      assert.ok(!(CODES_ARRET as readonly string[]).includes(c), c);
      assert.ok(!Object.hasOwn(LIBELLES, c), c);
      assert.ok(!estCodeAuto(c), c);
    }
    assert.equal(CODES_ISSUE.length, 9);
    assert.ok((CODES_ISSUE as readonly string[]).includes('revue_epuisee'));
    assert.ok(!CODES_TRANSITOIRES.includes('revue_epuisee'));
    assert.equal(LIBELLES.revue_epuisee, 'mesure laissée en brouillon : non confirmée par les deux agents après trois tentatives, relecture humaine requise');
    assert.ok((CODES_ISSUE as readonly string[]).includes('reprise_epuisee'));
    assert.ok(!CODES_TRANSITOIRES.includes('reprise_epuisee'));
    assert.equal(LIBELLES.reprise_epuisee, "statut laissé en brouillon par l'automate : non confirmé par les deux agents après trois tentatives, relecture humaine requise");
    assert.ok((CODES_ISSUE as readonly string[]).includes('main_en_ligne'));
    for (const c of CODES_ISSUE) assert.ok(!(CODES_ARRET as readonly string[]).includes(c));
    assert.equal(Object.keys(LIBELLES).length, 34);
    // Quick 261203-ch6 : libellés de la mise en ligne de main par l'automate et de la version en ligne non située.
    assert.equal(LIBELLES.main_en_ligne, 'main mise en ligne (tête de main vérifiée par ci:local)');
    assert.equal(LIBELLES.main_non_deploye, "version en ligne inconnue ou hors de la lignée de main : l'automate ne la remplace pas sans examen");
  });
  it('IN-03 : perimetre_ecriture n\'accuse pas l\'agent ; reprise sans marqueur dite « mode à blanc », pas « gel »', () => {
    assert.doesNotMatch(LIBELLES.perimetre_ecriture, /agent/);
    assert.match(LIBELLES.perimetre_ecriture, /automate/);
    assert.match(LIBELLES.reprise_a_blanc, /mode à blanc/);
    assert.doesNotMatch(LIBELLES.reprise_a_blanc, /gel/);
  });
  it('estCodeAuto et transitoires', () => {
    assert.ok(estCodeAuto('publie') && estCodeAuto('hors_ligne'));
    assert.ok(!estCodeAuto('autre') && !estCodeAuto(3));
    assert.equal(CODES_TRANSITOIRES.length, 13);
    assert.ok(CODES_TRANSITOIRES.includes('reprise_a_blanc'));
    // Quick 261203-0kr : ci:local inachevé (délai, signal) reprend au passage suivant ; une étape rouge reste définitive.
    assert.ok(CODES_TRANSITOIRES.includes('ci_inachevee'));
    assert.ok(!CODES_TRANSITOIRES.includes('ci_rouge'));
    // Quick 261203-jlz : sous-commande tuée par son délai, transitoire ; une sortie non nulle reste controle_rouge.
    assert.ok(CODES_TRANSITOIRES.includes('controle_inacheve'));
    assert.ok(!CODES_TRANSITOIRES.includes('controle_rouge'));
    assert.ok(!CODES_TRANSITOIRES.includes('doute_agent'));
  });
});

describe('texte d\'alerte', () => {
  it('lignes à préfixes fermés, SHA court, chemin en ~/', () => {
    const t = texteAlerteAuto(alerte());
    for (const l of t.split('\n')) assert.ok(PREFIXES_ALERTE.some((p) => l.startsWith(p)), l);
    assert.match(t, /commit : a1b2c3d4e5f6$/m);
    assert.match(t, /rapport : ~\/\.cache\/rtp\/veille\/rapports-auto\/x\.md$/m);
    assert.ok(!t.includes(SHA));
  });
  it('retire les fiches invalides et borne à 10', () => {
    const t = texteAlerteAuto(alerte({ fiches: ['Jean Dupont', '../x', ...Array.from({ length: 12 }, (_, i) => `perso-${String.fromCharCode(97 + i)}`)] }));
    assert.doesNotMatch(t, /Jean|\.\.\//);
    assert.match(t, /\(\+2\)/);
    assert.equal((t.match(/perso-/g) ?? []).length, 10);
  });
  it('un SHA invalide n\'est pas affiché', () => {
    assert.doesNotMatch(texteAlerteAuto(alerte({ sha: 'pas un sha' })), /commit/);
  });
  it('réserves : une ligne fermée par réserve valide, avant le rapport, sans nom ni texte libre', () => {
    const reserves = [
      { genre: 'motif', fiche: 'essai-fictif', motif: 'retrait', origine: 'defaut' },
      { genre: 'statut_non_relu', fiche: 'essai-fictif', raison: 'doute_agent' },
      { genre: 'identite_repli', fiche: 'Essai Fictif' },
      { genre: 'motif', fiche: 'essai-fictif', motif: 'retrait', origine: 'agents', citation: 'Essai Fictif renonce' },
    ] as unknown as Alerte['reserves'];
    const t = texteAlerteAuto(alerte({ reserves }));
    for (const l of t.split('\n')) assert.ok(PREFIXES_ALERTE.some((p) => l.startsWith(p)), l);
    const lignes = t.split('\n');
    assert.deepEqual(lignes.filter((l) => l.startsWith('réserve : ')), ['réserve : motif essai-fictif retrait (défaut)', 'réserve : statut non relu essai-fictif (doute_agent)']);
    assert.ok(lignes.findIndex((l) => l.startsWith('réserve : ')) < lignes.findIndex((l) => l.startsWith('rapport : ')));
    assert.doesNotMatch(t, /Essai Fictif/);
  });
  it('réserve de sortie des thèmes : ligne fermée, sans nom (quick 261201-wmq)', () => {
    const reserves = [{ genre: 'mesures_retirees', fiche: 'essai-fictif', nombre: 1 }] as Alerte['reserves'];
    const t = texteAlerteAuto(alerte({ reserves }));
    for (const l of t.split('\n')) assert.ok(PREFIXES_ALERTE.some((p) => l.startsWith(p)), l);
    assert.deepEqual(t.split('\n').filter((l) => l.startsWith('réserve : ')), ['réserve : mesures retirées des thèmes essai-fictif : 1']);
    assert.doesNotMatch(t, /Essai Fictif/);
  });
  it('réserves bornées à 10, puis « réserve : +N »', () => {
    const reserves = Array.from({ length: 13 }, () => ({ genre: 'identite_repli' as const, fiche: 'essai-fictif' }));
    const t = texteAlerteAuto(alerte({ reserves }));
    assert.equal((t.match(/^réserve : identité par repli essai-fictif$/gm) ?? []).length, 10);
    assert.match(t, /^réserve : \+3$/m);
  });
  it('sans réserves : texte identique à celui d\'une alerte sans le champ', () => {
    const { reserves: _r, ...sans } = alerte({ reserves: [] });
    assert.equal(texteAlerteAuto(alerte({ reserves: [] })), texteAlerteAuto(sans as Alerte));
    assert.doesNotMatch(texteAlerteAuto(alerte()), /réserve/);
  });
  it('libellés sans tiret long ni moyen ni mot interdit', () => {
    for (const [c, l] of Object.entries(LIBELLES)) {
      assert.doesNotMatch(l, /[–—]/, c);
      assert.deepEqual(motsInterdits(l), [], c);
    }
    assert.doesNotMatch(readFileSync(new URL('../../scripts/lib/veille/alertes-auto.ts', import.meta.url), 'utf8'), /[–—]/);
  });
});

describe('envoi', () => {
  it('Telegram ok et notification macOS', async () => {
    const { executer, appels } = fauxExecuter();
    const fetch: Fetch = async () => ({ ok: true, status: 200 });
    const r = await envoyerAlerteAuto('texte', { executer, fetch, sansAlerte: false });
    assert.deepEqual(r, { telegram: true, mac: true, incident: null });
    assert.ok(appels.some((a) => a[0] === '/usr/bin/osascript'));
  });
  it('Telegram en panne : telegram faux, incident masqué', async () => {
    const { executer } = fauxExecuter();
    const fetch: Fetch = async (url) => {
      throw new Error(`échec ${url}`);
    };
    const r = await envoyerAlerteAuto('texte', { executer, fetch, sansAlerte: false, pause: async () => {} });
    assert.equal(r.telegram, false);
    assert.ok(r.incident !== null && !r.incident.includes(JETON));
  });
  it('sansAlerte : rien n\'est envoyé', async () => {
    const { executer, appels } = fauxExecuter();
    const r = await envoyerAlerteAuto('t', { executer, fetch: async () => ({ ok: true, status: 200 }), sansAlerte: true });
    assert.deepEqual(r, { telegram: false, mac: false, incident: null });
    assert.equal(appels.length, 0);
  });
});

describe('boîte d\'envoi', () => {
  it('plafond de 20, perdues comptées', () => {
    let b: string[] = [];
    let perdues = 0;
    for (let i = 0; i < 23; i++) {
      const r = ajouterBoite(b, `m${i}`);
      b = r.boite;
      perdues += r.perdues;
    }
    assert.equal(b.length, 20);
    assert.equal(perdues, 3);
    assert.equal(b[0], 'm3');
  });
  it('viderBoite dans l\'ordre, s\'arrête au premier échec', async () => {
    const vus: string[] = [];
    const r = await viderBoite(['a', 'b', 'c'], async (t) => {
      vus.push(t);
      return t !== 'b';
    });
    assert.deepEqual(vus, ['a', 'b']);
    assert.deepEqual(r, { restantes: ['b', 'c'], envoyees: 1 });
  });
});

describe('ouverture des thèmes (quick 261211-4n4)', () => {
  it('codes theme_ouvert et theme_bloque : issues non transitoires, libellés fixes', () => {
    for (const c of ['theme_ouvert', 'theme_bloque'] as const) {
      assert.ok((CODES_ISSUE as readonly string[]).includes(c));
      assert.ok(!CODES_TRANSITOIRES.includes(c));
      assert.ok(estCodeAuto(c));
    }
    assert.equal(LIBELLES.theme_ouvert, "thème ouvert au public par l'automate et mis en ligne (tout son périmètre était relu)");
    assert.equal(LIBELLES.theme_bloque, 'thème qui reste fermé : des mesures ou des relectures le bloquent, décision humaine requise, voir les lignes réserve et le rapport local');
  });
  it('texteAlerteAuto : libellé en première ligne, lignes réserve, ni tiret long ou moyen ni mot interdit', () => {
    const ouvert = texteAlerteAuto(alerte({ code: 'theme_ouvert', fiches: [], reserves: [{ genre: 'theme_ouvert', theme: 'essai-theme', nombre: 3 }] }));
    assert.equal(ouvert.split('\n')[0], `${PREFIXES_ALERTE[0]}${LIBELLES.theme_ouvert}`);
    assert.ok(ouvert.split('\n').includes('réserve : thème ouvert essai-theme : 3 mesure(s)'), ouvert);
    const bloque = texteAlerteAuto(alerte({ code: 'theme_bloque', sha: null, fiches: [], reserves: [{ genre: 'theme_bloque', theme: 'essai-theme', cible: 'mesure:essai-fictif/guichet-essai', raison: 'nombre_hors_source' }] }));
    assert.equal(bloque.split('\n')[0], `${PREFIXES_ALERTE[0]}${LIBELLES.theme_bloque}`);
    assert.ok(bloque.split('\n').includes('réserve : thème bloqué essai-theme : mesure:essai-fictif/guichet-essai (nombre_hors_source)'), bloque);
    for (const t of [ouvert, bloque]) {
      assert.ok(!t.includes('\u2013') && !t.includes('\u2014'));
      assert.deepEqual(motsInterdits(t, { exempterCitations: false }), []);
    }
  });
});
