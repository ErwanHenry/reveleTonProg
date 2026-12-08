// Quick 261208-gbf : recensement des brouillons de l'automate (marqueur git blame, fail-closed) et compteurs de la
// reprise. Dépôt git temporaire, fiches inventées seulement (essai-un, essai-deux...), identité git fixée à chaque commit.
import { after, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  IDENTITE_AUTOMATE,
  REPRISES_MAX,
  SUJET_IMPORT_AUTO,
  TENTATIVES_MAX,
  aTenter,
  blocsStatuts,
  elaguer,
  epuiser,
  lireReprises,
  noterRefus,
  recenserBrouillonsAuto,
  tentativesDe,
  type BrouillonAuto,
  type GitLecture,
} from '../../scripts/lib/veille/reprise-brouillons.ts';

const racine = mkdtempSync(path.join(tmpdir(), 'rtp-reprise-'));
after(() => rmSync(racine, { recursive: true, force: true }));

const ENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
const git: GitLecture = (args) => {
  const r = spawnSync('git', args, { cwd: racine, encoding: 'utf8', env: ENV });
  return { status: r.status, stdout: r.stdout };
};
const gitOk = (...args: string[]): void => {
  const r = spawnSync('git', args, { cwd: racine, encoding: 'utf8', env: ENV });
  assert.equal(r.status, 0, r.stderr);
};
const HUMAIN = { nom: 'Humain Test', email: 'humain@exemple.invalid' };
const SUJET = `${SUJET_IMPORT_AUTO}, jeu data.gouv du 2026-11-20 (essai)`;
const commit = (message: string, auteur: { nom: string; email: string } = HUMAIN): void => {
  gitOk('add', '--all');
  gitOk('-c', `user.name=${auteur.nom}`, '-c', `user.email=${auteur.email}`, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', message);
};
const ecrire = (rel: string, texte: string): void => {
  mkdirSync(path.dirname(path.join(racine, rel)), { recursive: true });
  writeFileSync(path.join(racine, rel), texte);
};
const lire = (rel: string): string => readFileSync(path.join(racine, rel), 'utf8');

const TABLE = `version: 1
correspondances:
  un:
    id: essai-un
    prenom: Essai
    nom: Un
    nom_tri: Un
    type_source_statut: presse
  deux:
    id: essai-deux
    prenom: Essai
    nom: Deux
    nom_tri: Deux
    type_source_statut: presse
`;

const RELU = '    statut_relecture: relu\n    relecteur: Humain Test\n    date_relecture: 2026-11-21\n';
const BROUILLON = '    statut_relecture: brouillon\n';
const statut = (code: string, date: string, fin: string, consultation = '2026-11-20'): string => `  - code: ${code}
    date: ${date}
    source:
      type: presse
      titre: Essai
      url: https://exemple.invalid/${date}
      date_publication: ${date}
      date_consultation: ${consultation}
${fin}`;
const fiche = (id: string, statuts: string): string =>
  `version_schema: 1\nid: ${id}\nprenom: Essai\nnom: Un\nnom_tri: Un\nstatuts:\n${statuts}site_officiel: https://exemple.invalid/\n`;
const CHEMIN_UN = 'src/content/candidats/essai-un.yaml';
const ANCIEN = statut('pressenti', '2026-06-01', RELU);

beforeEach(() => {
  rmSync(racine, { recursive: true, force: true });
  mkdirSync(racine, { recursive: true });
  gitOk('init', '-q', '-b', 'main');
  ecrire('data/import/correspondances.yaml', TABLE);
  ecrire(CHEMIN_UN, fiche('essai-un', ANCIEN));
  commit('base');
});

const ATTENDU: BrouillonAuto = { fiche: 'essai-un', idAmont: 'un', code: 'declare', date: '2026-11-25', url: 'https://exemple.invalid/2026-11-25', dateSource: '2026-11-25', nomFamille: 'Un' };

describe('blocs des statuts (au texte)', () => {
  it('bornes 1-indexées incluses, fin avant la clé de premier niveau suivante, lignes vides de fin exclues', () => {
    const t = fiche('essai-un', `${ANCIEN}\n${statut('declare', '2026-11-25', BROUILLON)}`);
    const b = blocsStatuts(t);
    assert.equal(b.length, 2);
    assert.deepEqual(b[0], { debut: 7, fin: 17 });
    const lignes = t.split('\n');
    assert.equal(lignes[(b[1]?.debut ?? 0) - 1], '  - code: declare');
    assert.equal(lignes[(b[1]?.fin ?? 0) - 1], '    statut_relecture: brouillon');
    assert.equal(lignes[(b[0]?.fin ?? 0) - 1], '    date_relecture: 2026-11-21');
  });
  it('liste en flux ou absente : aucun bloc', () => {
    assert.deepEqual(blocsStatuts('id: a-b\nstatuts: []\n'), []);
    assert.deepEqual(blocsStatuts('id: a-b\n'), []);
  });
});

describe('recensement des brouillons de l’automate', () => {
  const ajoutAutomate = (texteStatut: string, message = SUJET, auteur: { nom: string; email: string } = IDENTITE_AUTOMATE): void => {
    ecrire(CHEMIN_UN, fiche('essai-un', ANCIEN + texteStatut));
    commit(message, auteur);
  };

  it('brouillon écrit par le commit d’import de l’automate : retenu', () => {
    ajoutAutomate(statut('declare', '2026-11-25', BROUILLON));
    assert.deepEqual(recenserBrouillonsAuto(racine, git), { brouillons: [ATTENDU], ecartes: [] });
  });
  it('autre identité : pas_automate', () => {
    ajoutAutomate(statut('declare', '2026-11-25', BROUILLON), SUJET, HUMAIN);
    assert.deepEqual(recenserBrouillonsAuto(racine, git), { brouillons: [], ecartes: [{ fiche: 'essai-un', raison: 'pas_automate' }] });
  });
  it('identité de l’automate mais autre sujet : pas_automate', () => {
    ajoutAutomate(statut('declare', '2026-11-25', BROUILLON), 'relecture(statuts): autre chose');
    assert.deepEqual(recenserBrouillonsAuto(racine, git).ecartes, [{ fiche: 'essai-un', raison: 'pas_automate' }]);
  });
  it('commit humain postérieur qui change une ligne du bloc : modifie_apres', () => {
    ajoutAutomate(statut('declare', '2026-11-25', BROUILLON));
    ecrire(CHEMIN_UN, fiche('essai-un', ANCIEN + statut('declare', '2026-11-25', BROUILLON, '2026-11-30')));
    commit('humain : date de consultation');
    assert.deepEqual(recenserBrouillonsAuto(racine, git), { brouillons: [], ecartes: [{ fiche: 'essai-un', raison: 'modifie_apres' }] });
  });
  it('commit humain postérieur hors du bloc (clé de premier niveau, statut plus ancien) : toujours retenu', () => {
    ajoutAutomate(statut('declare', '2026-11-25', BROUILLON));
    ecrire(CHEMIN_UN, lire(CHEMIN_UN).replace('site_officiel: https://exemple.invalid/', 'site_officiel: https://exemple.invalid/autre'));
    commit('humain : site');
    ecrire(CHEMIN_UN, lire(CHEMIN_UN).replace('date_consultation: 2026-11-20\n    statut_relecture: relu', 'date_consultation: 2026-11-19\n    statut_relecture: relu'));
    commit('humain : ancien statut');
    assert.deepEqual(recenserBrouillonsAuto(racine, git), { brouillons: [ATTENDU], ecartes: [] });
  });
  it('lignes anciennes venues d’un commit humain ancêtre, ligne brouillon de l’automate : retenu', () => {
    ecrire(CHEMIN_UN, fiche('essai-un', ANCIEN + statut('declare', '2026-11-25', RELU)));
    commit('humain : statut relu');
    ecrire(CHEMIN_UN, lire(CHEMIN_UN).replace(`2026-11-25\n      date_consultation: 2026-11-20\n${RELU}`, `2026-11-25\n      date_consultation: 2026-11-20\n${BROUILLON}`));
    commit(SUJET, IDENTITE_AUTOMATE);
    assert.deepEqual(recenserBrouillonsAuto(racine, git), { brouillons: [ATTENDU], ecartes: [] });
  });
  it('date au mois, code inconnu, hors table, blocs illisibles, blame en échec', () => {
    ajoutAutomate(statut('declare', '2026-11', BROUILLON));
    assert.deepEqual(recenserBrouillonsAuto(racine, git).ecartes, [{ fiche: 'essai-un', raison: 'date_au_mois' }]);
    ajoutAutomate(statut('inconnu', '2026-11-25', BROUILLON));
    assert.deepEqual(recenserBrouillonsAuto(racine, git).ecartes, [{ fiche: 'essai-un', raison: 'code_inconnu' }]);
    ecrire('src/content/candidats/essai-trois.yaml', fiche('essai-trois', statut('declare', '2026-11-25', BROUILLON)));
    ajoutAutomate(statut('declare', '2026-11-25', BROUILLON));
    // La ligne brouillon de essai-un vient du premier commit de l'automate, d'autres lignes du bloc d'un commit
    // postérieur (même de l'automate) : modifie_apres, fail-closed.
    assert.deepEqual(recenserBrouillonsAuto(racine, git).ecartes, [
      { fiche: 'essai-trois', raison: 'hors_table' },
      { fiche: 'essai-un', raison: 'modifie_apres' },
    ]);
    rmSync(path.join(racine, 'src/content/candidats/essai-trois.yaml'));
    commit('retrait');
    const enFlux = 'version_schema: 1\nid: essai-un\nstatuts: [{code: declare, date: 2026-11-25, source: {url: "https://exemple.invalid/"}, statut_relecture: brouillon}]\n';
    ecrire(CHEMIN_UN, enFlux);
    commit(SUJET, IDENTITE_AUTOMATE);
    assert.deepEqual(recenserBrouillonsAuto(racine, git).ecartes, [{ fiche: 'essai-un', raison: 'blocs_illisibles' }]);
    ajoutAutomate(statut('declare', '2026-11-25', BROUILLON));
    const enEchec: GitLecture = () => ({ status: 128, stdout: '' });
    assert.deepEqual(recenserBrouillonsAuto(racine, enEchec), { brouillons: [], ecartes: [{ fiche: 'essai-un', raison: 'blame_illisible' }] });
  });
  it('statut retenu relu avec un statut plus ancien en brouillon : non candidat', () => {
    ecrire(CHEMIN_UN, fiche('essai-un', statut('pressenti', '2026-06-01', BROUILLON) + statut('declare', '2026-11-25', RELU)));
    commit(SUJET, IDENTITE_AUTOMATE);
    assert.deepEqual(recenserBrouillonsAuto(racine, git), { brouillons: [], ecartes: [] });
  });
  it('copie de travail différente de HEAD dans le bloc : blame_illisible (fail-closed)', () => {
    ajoutAutomate(statut('declare', '2026-11-25', BROUILLON));
    ecrire(CHEMIN_UN, fiche('essai-un', ANCIEN + statut('declare', '2026-11-25', BROUILLON, '2026-12-01')));
    assert.deepEqual(recenserBrouillonsAuto(racine, git).ecartes, [{ fiche: 'essai-un', raison: 'blame_illisible' }]);
  });
});

describe('compteurs de la reprise', () => {
  const b = { fiche: 'essai-un', code: 'declare' as const, date: '2026-11-25' };
  const b2 = { fiche: 'essai-deux', code: 'declare' as const, date: '2026-11-25' };
  it('lecture tolérante', () => {
    assert.deepEqual(lireReprises(undefined), []);
    assert.deepEqual(lireReprises({}), []);
    assert.deepEqual(
      lireReprises([
        { ...b, tentatives: 7 },
        { ...b2, tentatives: 0 },
        { ...b2, tentatives: 1.5 },
        { ...b2, tentatives: 2, autre: 1 },
        { ...b2, fiche: 'Essai Deux', tentatives: 1 },
        { ...b2, code: 'bizarre', tentatives: 1 },
        { ...b2, date: '2026-11', tentatives: 1 },
        'x',
        { ...b2, tentatives: 2 },
      ]),
      [
        { ...b, tentatives: 3 },
        { ...b2, tentatives: 2 },
      ],
    );
    const beaucoup = Array.from({ length: 51 }, (_, i) => ({ fiche: `essai-n${i}`, code: 'declare', date: '2026-11-25', tentatives: 1 }));
    assert.equal(lireReprises(beaucoup).length, REPRISES_MAX);
  });
  it('refus comptés, épuisement, élagage, sans muter la liste reçue', () => {
    const vide: never[] = [];
    let r = noterRefus(vide, b);
    assert.equal(r.tentatives, 1);
    assert.deepEqual(vide, []);
    r = noterRefus(r.liste, b);
    assert.equal(r.tentatives, 2);
    r = noterRefus(r.liste, b);
    assert.equal(r.tentatives, TENTATIVES_MAX);
    assert.equal(noterRefus(r.liste, b).tentatives, 3);
    assert.equal(tentativesDe(r.liste, { ...b, date: '2026-11-26' }), 0);
    const e = epuiser([], b2);
    assert.deepEqual(e, [{ ...b2, tentatives: 3 }]);
    assert.deepEqual(elaguer([...r.liste, ...e], [{ ...ATTENDU }]), r.liste);
  });
  it('à tenter : non épuisés, triés par fiche, trois au plus', () => {
    const mk = (fiche: string): BrouillonAuto => ({ ...ATTENDU, fiche });
    const brouillons = [mk('essai-e'), mk('essai-d'), mk('essai-c'), mk('essai-b'), mk('essai-a')];
    const liste = [{ fiche: 'essai-a', code: 'declare' as const, date: '2026-11-25', tentatives: 3 }, { fiche: 'essai-b', code: 'declare' as const, date: '2026-11-25', tentatives: 2 }];
    assert.deepEqual(aTenter(brouillons, liste).map((x) => x.fiche), ['essai-b', 'essai-c', 'essai-d']);
  });
});
