import { describe, it, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { loadAll } from '../../src/lib/content-core/load.ts';
import { loadPublicationConfig } from '../../src/lib/publication-config.ts';
import { motsInterdits } from '../../src/lib/content-core/rules/text/forbidden.ts';
import { etatRelecture } from '../../scripts/lib/relecture/etat.ts';
import type { EtatTheme } from '../../scripts/lib/relecture/etat.ts';
import { lireJournal } from '../../scripts/lib/relecture/registre.ts';
import { lireConfigAutomate } from '../../scripts/lib/veille/config-automate.ts';
import { RELECTEUR_MESURES } from '../../scripts/lib/veille/ecriture-auto.ts';
import { examinerMesures } from '../../scripts/lib/veille/revue-mesures.ts';
import {
  SUJET_OUVERTURE,
  ajouterThemeOuvert,
  choisirEcartement,
  corpsCommitOuverture,
  evaluerThemes,
  ouvrirTheme,
} from '../../scripts/lib/veille/ouverture-themes.ts';
import type { EvaluationTheme, OptionsEvaluation } from '../../scripts/lib/veille/ouverture-themes.ts';
import { corpusRelecture, nettoyerCorpusRelecture } from '../helpers/corpus-relecture.ts';
import type { CorpusRelecture } from '../helpers/corpus-relecture.ts';
import { REPO_ROOT, SCHEMAS_DIR } from '../helpers/validate-yaml.ts';
import { DATE, FICHIER_COUVERTURE, FICHIER_THEME, MESURE_MARIE_1, THEME, themePret } from '../relecture/etat-publie.ts';

// Ouverture automatique des thèmes (quick 261211-4n4) sur une copie temporaire du corpus fictif M1 : thèmes, personnes
// et mesures fictifs seulement ; rien n'écrit dans le dépôt.

after(() => nettoyerCorpusRelecture());

const LISTE = 'config/publication.yml';
const MAINTENANT = new Date('2026-12-11T10:00:00+01:00');
const JOUR = '2026-12-11';
const ID_MARIE_1 = 'marie-fictive/aide-construction';
const options = (o: Partial<OptionsEvaluation> = {}): OptionsEvaluation => ({
  filtre: () => true,
  revuesMesures: [],
  reprisesBrouillons: [],
  ecartementAutorise: false,
  date: JOUR,
  maintenant: MAINTENANT,
  schemasDir: SCHEMAS_DIR,
  ...o,
});
const logement = (c: CorpusRelecture, o: Partial<OptionsEvaluation> = {}): EvaluationTheme | undefined => evaluerThemes(c.racine, options(o)).find((e) => e.theme === THEME);

/** Mesure de Marie repassée en brouillon, sans trace au journal (sinon deja_au_journal passe avant tout). */
function marieEnBrouillon(c: CorpusRelecture, modifier: (t: string) => string = (t) => t): void {
  c.ecrire(MESURE_MARIE_1, modifier(c.lire(MESURE_MARIE_1).replace('statut_relecture: relu\n', 'statut_relecture: brouillon\n')));
  const j = c.chemin('relecture/journal.jsonl');
  const lignes = readFileSync(j, 'utf8').split('\n').filter((l) => l !== '' && !l.includes(`"mesure:${ID_MARIE_1}"`));
  writeFileSync(j, `${lignes.join('\n')}\n`);
}
const EN_2031 = (t: string): string => t.replace('Dans son programme fictif, Marie Fictive prévoit', 'En 2031, dans son programme fictif, Marie Fictive prévoit');

describe('lireConfigAutomate (quick 261211-4n4, OUV-1)', () => {
  it('fichier livré : ouverture active, écartement désactivé', () => {
    assert.deepEqual(lireConfigAutomate(REPO_ROOT), { ouverture: true, ecartement: false });
  });
  const fermes: [string, string | null][] = [
    ['fichier absent', null],
    ['valeur non booléenne', 'ouverture_automatique: oui\necartement_autorise: false\n'],
    ['clé inconnue', 'ouverture_automatique: true\necartement_autorise: false\nautre: true\n'],
    ['alias', 'a: &x true\nouverture_automatique: *x\necartement_autorise: false\n'],
    ['clé manquante', 'ouverture_automatique: true\n'],
    ['YAML cassé', 'ouverture_automatique: [\n'],
  ];
  for (const [nom, texte] of fermes) {
    it(`échec fermé : ${nom}`, () => {
      const c = corpusRelecture();
      rmSync(c.chemin('config/automate.yml'), { force: true });
      if (texte !== null) c.ecrire('config/automate.yml', texte);
      assert.deepEqual(lireConfigAutomate(c.racine), { ouverture: false, ecartement: false });
    });
  }
});

describe('ajouterThemeOuvert (quick 261211-4n4)', () => {
  let c: CorpusRelecture;
  beforeEach(() => {
    c = corpusRelecture();
  });
  it('liste en bloc : une seule ligne ajoutée après le dernier élément, reste identique', () => {
    const avant = '# en-tête\nthemes_ouverts:\n  - climat\n\n# fin\nrevue_mesures_active: true\n';
    c.ecrire(LISTE, avant);
    const r = ajouterThemeOuvert(c.racine, 'logement');
    assert.equal(r.ok, true);
    assert.equal(c.lire(LISTE), '# en-tête\nthemes_ouverts:\n  - climat\n  - logement\n\n# fin\nrevue_mesures_active: true\n');
    assert.deepEqual(loadPublicationConfig(c.racine).themesOuverts, ['climat', 'logement']);
  });
  it('liste vide en flux : remplacée par deux lignes', () => {
    c.ecrire(LISTE, '# x\nthemes_ouverts: []\n');
    assert.equal(ajouterThemeOuvert(c.racine, 'logement').ok, true);
    assert.equal(c.lire(LISTE), '# x\nthemes_ouverts:\n  - logement\n');
  });
  const refus: [string, string][] = [
    ['liste en flux non vide', 'themes_ouverts: [climat]\n'],
    ['indentation inattendue', 'themes_ouverts:\n    - climat\n'],
    ['élément après un commentaire', 'themes_ouverts:\n  - climat\n# x\n  - sante\n'],
    ['thème déjà listé', 'themes_ouverts:\n  - logement\n'],
    ['sans fin de ligne', 'themes_ouverts:\n  - climat'],
  ];
  for (const [nom, texte] of refus) {
    it(`refus sans écrire : ${nom}`, () => {
      c.ecrire(LISTE, texte);
      const r = ajouterThemeOuvert(c.racine, 'logement');
      assert.equal(r.ok, false);
      assert.equal(c.lire(LISTE), texte);
    });
  }
});

describe('evaluerThemes et ouvrirTheme (corpus M1 temporaire, quick 261211-4n4)', () => {
  let c: CorpusRelecture;
  beforeEach(() => {
    c = corpusRelecture();
    themePret(c);
    c.ecrire(LISTE, 'themes_ouverts:\n  - climat\n');
  });

  it('logement prêt, climat ignoré (ouvert) ; filtre ou ligne theme:logement au journal : aucun candidat (OUV-5)', () => {
    const evs = evaluerThemes(c.racine, options());
    assert.deepEqual(evs.map((e) => e.theme), [THEME]);
    const ev = evs[0]!;
    assert.equal(ev.pret, true, JSON.stringify(ev.bloqueurs));
    assert.equal(ev.mesures, 3);
    assert.deepEqual(ev.caseMesures, []);
    assert.deepEqual(ev.ecartees, []);
    assert.deepEqual(evaluerThemes(c.racine, options({ filtre: (id) => id !== THEME })), []);
    appendFileSync(c.chemin('relecture/journal.jsonl'), `${JSON.stringify({ horodatage: '2026-12-01T10:00:00.000Z', action: 'retirer', cible: 'theme:logement', relecteur: 'Erwan Henry', date: '2026-12-01', sha256: 'a'.repeat(64) })}\n`);
    assert.deepEqual(evaluerThemes(c.racine, options()), []);
  });

  it('mesure en brouillon avec un nombre hors source : bloqueur définitif nombre_hors_source, empreinte stable puis différente', () => {
    marieEnBrouillon(c, EN_2031);
    const ev = logement(c)!;
    assert.equal(ev.pret, false);
    assert.ok(ev.bloqueurs.some((b) => b.cible === `mesure:${ID_MARIE_1}` && b.raison === 'nombre_hors_source' && b.definitif), JSON.stringify(ev.bloqueurs));
    assert.equal(ev.bloqueVie, true);
    assert.match(ev.empreinte ?? '', /^[0-9a-f]{64}$/);
    assert.equal(logement(c)!.empreinte, ev.empreinte);
    c.ecrire(MESURE_MARIE_1, c.lire(MESURE_MARIE_1).replace('En 2031, dans son programme fictif', 'Enfin, dans son programme fictif'));
    const autre = logement(c)!;
    assert.ok(autre.bloqueurs.some((b) => b.cible === `mesure:${ID_MARIE_1}` && b.raison === 'mot_interdit'), JSON.stringify(autre.bloqueurs));
    assert.notEqual(autre.empreinte, ev.empreinte);
  });

  it('mesure en brouillon sans écart : en_revue non définitif ; revues à 3 : revue_epuisee définitif', () => {
    marieEnBrouillon(c);
    const ev = logement(c)!;
    assert.deepEqual(ev.bloqueurs, [{ cible: `mesure:${ID_MARIE_1}`, raison: 'en_revue', definitif: false }]);
    assert.equal(ev.bloqueVie, false);
    assert.equal(ev.empreinte, null);
    const empreinte = examinerMesures(c.racine, [ID_MARIE_1], SCHEMAS_DIR).empreintes[0]!.empreinte;
    const epuisee = logement(c, { revuesMesures: [{ mesure: ID_MARIE_1, empreinte, tentatives: 3 }] })!;
    assert.deepEqual(epuisee.bloqueurs, [{ cible: `mesure:${ID_MARIE_1}`, raison: 'revue_epuisee', definitif: true }]);
    assert.equal(epuisee.bloqueVie, true);
  });

  it('case d’Élise en programme_non_publie avec sa mesure relue : prête avec caseMesures (OUV-3)', () => {
    const couv = c.lire(FICHIER_COUVERTURE);
    c.ecrire(FICHIER_COUVERTURE, couv.replace('  - candidat: elise-erard\n    etat: mesures\n', '  - candidat: elise-erard\n    etat: programme_non_publie\n'));
    const r = c.lancer('marquer', 'case', THEME, 'elise-erard', '--date', DATE, '--relecteur', 'Erwan Henry');
    assert.equal(r.code, 0, r.stderr);
    const ev = logement(c)!;
    assert.equal(ev.pret, true, JSON.stringify(ev.bloqueurs));
    assert.deepEqual(ev.caseMesures, ['elise-erard']);
  });

  it('ouvrirTheme : liste [climat, logement], thème et mesures publiés par les deux agents, journal, production sans erreur', () => {
    const ev = logement(c)!;
    const r = ouvrirTheme(c.racine, ev, { date: JOUR, maintenant: MAINTENANT, schemasDir: SCHEMAS_DIR });
    assert.deepEqual(r, { ok: true, mesures: 3, cases: 0 });
    assert.deepEqual(loadPublicationConfig(c.racine).themesOuverts, ['climat', THEME]);
    const theme = c.lire(FICHIER_THEME);
    assert.match(theme, /^statut_relecture: publie$/m);
    assert.ok(theme.includes(`relecteur: ${RELECTEUR_MESURES}`));
    assert.match(theme, new RegExp(`^date_relecture: ${JOUR}$`, 'm'));
    const etat = etatRelecture(c.racine, SCHEMAS_DIR, THEME);
    assert.equal(etat.candidats.flatMap((k) => k.mesures).filter((m) => m.etat === 'publie').length, 3);
    const publies = lireJournal(c.racine).filter((l) => l.action === 'publier');
    assert.deepEqual(publies.map((l) => l.cible).sort(), ['mesure:elise-erard/guichet-unique', 'mesure:marie-fictive/aide-construction', 'mesure:marie-fictive/encadrement-loyers', 'theme:logement']);
    assert.ok(publies.every((l) => l.relecteur === RELECTEUR_MESURES && l.date === JOUR));
    const prod = loadAll(c.racine, { mode: 'production', schemasDir: SCHEMAS_DIR });
    assert.deepEqual(prod.diagnostics.filter((d) => d.severity === 'error'), []);
  });

  it('ouvrirTheme quand publier refuse (note ouverte ajoutée après l’évaluation) : liste et contenu identiques octet pour octet', () => {
    const ev = logement(c)!;
    assert.equal(ev.pret, true);
    appendFileSync(c.chemin('relecture/notes.jsonl'), `${JSON.stringify({ horodatage: '2026-12-11T09:00:00.000Z', cible: `mesure:${ID_MARIE_1}`, texte: 'à corriger', etat: 'ouverte' })}\n`);
    const liste = c.lire(LISTE);
    const arbre = c.arbre();
    const r = ouvrirTheme(c.racine, ev, { date: JOUR, maintenant: MAINTENANT, schemasDir: SCHEMAS_DIR });
    assert.equal(r.ok, false);
    assert.equal(c.lire(LISTE), liste);
    assert.deepEqual(c.arbre(), arbre);
  });

  it('evaluerThemes sans écartement autorisé ne rend jamais d’écartée', () => {
    marieEnBrouillon(c, EN_2031);
    const ev = logement(c, { ecartementAutorise: false })!;
    assert.deepEqual(ev.ecartees, []);
    assert.equal(ev.pret, false);
  });
});

describe('choisirEcartement (quick 261211-4n4, OUV-7, pur)', () => {
  // Thème fictif : 5 mesures, deux personnes (a : 3 mesures, b : 2 mesures).
  const mesure = (id: string, etat: 'a_relire' | 'relu') => ({ type: 'mesure', id, cible: `mesure:${id}`, etat }) as unknown as EtatTheme['candidats'][number]['mesures'][number];
  const etat = (brouillons: string[]): EtatTheme =>
    ({
      theme: 'essai-theme',
      reste: 0,
      total: 0,
      candidats: [
        { id: 'essai-a', mesures: ['essai-a/m1', 'essai-a/m2', 'essai-a/m3'].map((id) => mesure(id, brouillons.includes(id) ? 'a_relire' : 'relu')) },
        { id: 'essai-b', mesures: ['essai-b/m1', 'essai-b/m2'].map((id) => mesure(id, brouillons.includes(id) ? 'a_relire' : 'relu')) },
      ],
    }) as unknown as EtatTheme;
  const ev = (bloqueurs: [string, string, boolean?][]): EvaluationTheme => ({
    theme: 'essai-theme',
    pret: false,
    mesures: 5,
    caseMesures: [],
    aPublier: [],
    ecartees: [],
    bloqueurs: bloqueurs.map(([id, raison, definitif]) => ({ cible: `mesure:${id}`, raison, definitif: definitif ?? true })),
    bloqueVie: true,
    empreinte: 'a'.repeat(64),
  });
  it('1 mesure bloquée sur 5 (20 %) : écartée', () => {
    assert.deepEqual(choisirEcartement(ev([['essai-a/m1', 'nombre_hors_source']]), etat(['essai-a/m1'])), ['essai-a/m1']);
  });
  it('2 sur 5 : refus', () => {
    assert.deepEqual(choisirEcartement(ev([['essai-a/m1', 'nombre_hors_source'], ['essai-b/m1', 'mot_interdit']]), etat(['essai-a/m1', 'essai-b/m1'])), []);
  });
  it('plus de la moitié des mesures d’une personne : refus', () => {
    // Thème plus grand pour que la part du thème passe : b a 2 mesures dont 2 écartées.
    const e = etat(['essai-b/m1', 'essai-b/m2']);
    e.candidats.push({ id: 'essai-c', mesures: Array.from({ length: 10 }, (_, i) => mesure(`essai-c/m${i}`, 'relu')) } as unknown as EtatTheme['candidats'][number]);
    assert.deepEqual(choisirEcartement(ev([['essai-b/m1', 'nombre_hors_source'], ['essai-b/m2', 'nombre_hors_source']]), e), []);
  });
  it('personne sans mesure relue restante : refus', () => {
    const e = etat(['essai-b/m1', 'essai-b/m2']);
    e.candidats[1] = { id: 'essai-b', mesures: [mesure('essai-b/m1', 'a_relire'), mesure('essai-b/m2', 'a_relire')] } as unknown as EtatTheme['candidats'][number];
    e.candidats.push({ id: 'essai-c', mesures: Array.from({ length: 10 }, (_, i) => mesure(`essai-c/m${i}`, 'relu')) } as unknown as EtatTheme['candidats'][number]);
    assert.deepEqual(choisirEcartement(ev([['essai-b/m1', 'nombre_hors_source']]), e), []);
  });
  for (const raison of ['note_ouverte', 'deja_au_journal', 'mesure_a_revoir']) {
    it(`raison ${raison} : jamais écartable`, () => {
      assert.deepEqual(choisirEcartement(ev([['essai-a/m1', raison]]), etat(['essai-a/m1'])), []);
    });
  }
  it('une mesure en_revue dans le thème : aucun écartement', () => {
    assert.deepEqual(choisirEcartement(ev([['essai-a/m1', 'nombre_hors_source'], ['essai-a/m2', 'en_revue', false]]), etat(['essai-a/m1', 'essai-a/m2'])), []);
  });
});

describe('sujet et corps du commit d’ouverture (quick 261211-4n4)', () => {
  it('sujet exact, sans mot interdit ni tiret long ou moyen', () => {
    assert.equal(SUJET_OUVERTURE('logement'), 'publication(theme): logement');
    const textes = [SUJET_OUVERTURE('logement'), corpsCommitOuverture('logement', 3, 1, 0), corpsCommitOuverture('logement', 3, 1, 2)];
    for (const t of textes) {
      assert.deepEqual(motsInterdits(t, { exempterCitations: false }), []);
      assert.ok(!t.includes('\u2013') && !t.includes('\u2014'), t);
    }
    assert.equal(corpsCommitOuverture('logement', 3, 1, 0), 'ouverture automatique du thème logement : 3 mesure(s) publiée(s), 1 case(s) passée(s) à mesures');
  });
});
