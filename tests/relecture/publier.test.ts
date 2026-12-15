import { describe, it, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { loadAll } from '../../src/lib/content-core/load.ts';
import type { LoadOptions } from '../../src/lib/content-core/load.ts';
import { PHRASE_ABSENT_LISTE, analyserPublier, publier } from '../../scripts/lib/relecture/commandes/publier.ts';
import type { OptionsPublier } from '../../scripts/lib/relecture/commandes/publier.ts';
import { appliquerLot } from '../../scripts/lib/relecture/lot.ts';
import { chargerCorpus, etatRelecture } from '../../scripts/lib/relecture/etat.ts';
import { relecturesPerimees } from '../../scripts/lib/check-dist.ts';
import { lireJournal } from '../../scripts/lib/relecture/registre.ts';
import { corpusRelecture, nettoyerCorpusRelecture } from '../helpers/corpus-relecture.ts';
import type { CorpusRelecture } from '../helpers/corpus-relecture.ts';
import { REPO_ROOT } from '../helpers/validate-yaml.ts';
import { DATE, FICHIER_COUVERTURE, FICHIER_THEME, MESURE_ELISE, MESURE_MARIE_1, MESURE_MARIE_2, THEME, contexteTest, themePret, themePublie } from './etat-publie.ts';

// Commande `publier` (09-06, PUB-02) sur une copie temporaire du corpus fictif M1 : deuxième temps de la relecture,
// tout ou rien, jamais sur le vrai corpus.

after(() => nettoyerCorpusRelecture());

const OPTIONS: OptionsPublier = { relecteur: 'Erwan Henry', date: '2026-11-25', dryRun: false };
const NOTE_LISTE = 'themes_ouverts: []\n';

function lancer(c: CorpusRelecture, options = OPTIONS, charger?: (r: string, o: LoadOptions) => ReturnType<typeof loadAll>) {
  const t = contexteTest(c.racine);
  const code = publier(THEME, options, charger ? { ctx: t.ctx, charger } : { ctx: t.ctx });
  return { code, sortie: t.sortie, erreur: t.erreur };
}

describe('relecture publier (corpus M1 temporaire)', () => {
  let c: CorpusRelecture;
  beforeEach(() => {
    c = corpusRelecture();
    themePret(c);
  });

  it('chemin nominal : seules les lignes attendues changent, la validation de production ne signale aucune erreur', () => {
    const avant = c.arbre();
    const r = lancer(c);
    assert.equal(r.code, 0, r.erreur.join('\n'));
    assert.match(r.sortie.join('\n'), /^3 mesures publiées, thème logement publié$/m);
    const apres = c.arbre();
    const modifies = [...apres.keys()].filter((k) => avant.get(k) !== apres.get(k)).sort();
    assert.deepEqual(modifies, [FICHIER_THEME, MESURE_ELISE, MESURE_MARIE_1, MESURE_MARIE_2].sort());
    for (const f of [MESURE_ELISE, MESURE_MARIE_1, MESURE_MARIE_2]) {
      assert.deepEqual(apres.get(f)!.split('\n'), avant.get(f)!.replace('statut_relecture: relu\n', 'statut_relecture: publie\n').split('\n'));
    }
    const theme = apres.get(FICHIER_THEME)!;
    assert.match(theme, /^statut_relecture: publie$/m);
    assert.match(theme, /^relecteur: Erwan Henry$/m);
    assert.match(theme, /^date_relecture: 2026-11-25$/m);
    const prod = loadAll(c.racine, { mode: 'production', schemasDir: contexteTest(c.racine).ctx.schemasDir });
    assert.deepEqual(prod.diagnostics.filter((d) => d.severity === 'error'), []);
    const publies = lireJournal(c.racine).filter((l) => l.action === 'publier').map((l) => l.cible).sort();
    assert.deepEqual(publies, ['mesure:elise-erard/guichet-unique', 'mesure:marie-fictive/aide-construction', 'mesure:marie-fictive/encadrement-loyers', 'theme:logement']);
  });

  it('idempotent : le second passage ne change rien et dit « déjà publié »', () => {
    assert.equal(lancer(c).code, 0);
    const apres = c.arbre();
    const r = lancer(c);
    assert.equal(r.code, 0, r.erreur.join('\n'));
    assert.match(r.sortie.join('\n'), /déjà publié/);
    assert.deepEqual(c.arbre(), apres);
  });

  it('--dry-run : décrit ce qui changerait, n’écrit rien (ni fichier ni registre)', () => {
    const avant = c.arbre();
    const journal = lireJournal(c.racine).length;
    const r = lancer(c, { ...OPTIONS, dryRun: true });
    assert.equal(r.code, 0);
    assert.match(r.sortie.join('\n'), /3 mesure\(s\) passeraient à publie/);
    assert.deepEqual(c.arbre(), avant);
    assert.equal(lireJournal(c.racine).length, journal);
  });

  const refus: [string, (c: CorpusRelecture) => void, RegExp][] = [
    ['thème absent de la liste blanche', (k) => k.ecrire('config/publication.yml', NOTE_LISTE), /thème absent de config\/publication\.yml/],
    ['une mesure pas encore relue', (k) => k.ecrire(MESURE_ELISE, k.lire(MESURE_ELISE).replace('statut_relecture: relu\n', 'statut_relecture: brouillon\n')), /mesure:elise-erard\/guichet-unique : mesure pas encore relue/],
    ['un texte modifié depuis la relecture (a_revoir)', (k) => k.ecrire(MESURE_ELISE, k.lire(MESURE_ELISE).replace(/^(\s+resume: .*)$/m, '$1 Précision.')), /texte modifié depuis la relecture/],
    ['un statut déclaré pas relu', (k) => k.ecrire('src/content/candidats/elise-erard.yaml', k.lire('src/content/candidats/elise-erard.yaml').replace('statut_relecture: relu', 'statut_relecture: brouillon')), /statut:elise-erard/],
    [
      'une case de couverture modifiée depuis sa relecture (WR-01)',
      (k) => k.ecrire(FICHIER_COUVERTURE, k.lire(FICHIER_COUVERTURE).replace('  - candidat: jean-imaginaire\n    etat: programme_non_publie\n', '  - candidat: jean-imaginaire\n    etat: non_precise\n    sources_consultees:\n      - programme-commun-fictif\n')),
      /case:logement\/jean-imaginaire : texte modifié depuis la relecture/,
    ],
    ['une note ouverte', (k) => appendFileSync(`${k.racine}/relecture/notes.jsonl`, `${JSON.stringify({ horodatage: '2026-11-21T10:00:00.000Z', cible: 'mesure:marie-fictive/aide-construction', texte: 'à corriger', etat: 'ouverte' })}\n`), /1 note\(s\) ouverte\(s\)/],
  ];
  for (const [nom, preparer, motif] of refus) {
    it(`refuse (code 1, rien d’écrit) : ${nom}`, () => {
      preparer(c);
      const avant = c.arbre();
      const r = lancer(c);
      assert.equal(r.code, 1);
      assert.match(r.erreur.join('\n'), motif);
      assert.deepEqual(c.arbre(), avant);
    });
  }

  it('cases signées par deux relecteurs différents : publiable, l’état vient du registre (WR-01)', () => {
    const r1 = c.lancer('marquer', 'case', THEME, 'paul-de-villefranche', '--date', DATE, '--relecteur', 'Anne Relectrice');
    assert.equal(r1.code, 0, r1.stderr);
    assert.match(c.lire(FICHIER_COUVERTURE), /verifie_par: Anne Relectrice/);
    const r = lancer(c);
    assert.equal(r.code, 0, r.erreur.join('\n'));
  });

  it('ignore une mesure d’une personne hors du périmètre d’équité (sortie des thèmes, ADR-066)', () => {
    // Une mesure de plus du thème, relue, au nom d’une personne hors périmètre (luc-retire a renoncé).
    const f = 'src/content/mesures/luc-retire/une-mesure.yaml';
    mkdirSync(c.chemin('src/content/mesures/luc-retire'), { recursive: true });
    c.ecrire(f, c.lire(MESURE_ELISE).replace('id: elise-erard/guichet-unique', 'id: luc-retire/une-mesure').replace('candidat: elise-erard', 'candidat: luc-retire'));
    // La source du programme commun compte aussi luc-retire, pour que la mesure ne soit refusée que par son périmètre.
    const SOURCE = 'src/content/sources/programme-commun-fictif.yaml';
    c.ecrire(SOURCE, c.lire(SOURCE).replace('  - jean-imaginaire\n', '  - jean-imaginaire\n  - luc-retire\n'));
    const octets = c.lire(f);
    assert.match(octets, /^statut_relecture: relu$/m);
    const avant = c.arbre();
    const r = lancer(c);
    assert.equal(r.code, 0, r.erreur.join('\n'));
    const sortie = r.sortie.join('\n');
    assert.match(sortie, /mesures ignorées \(personne hors du périmètre d’équité, sortie des thèmes\) : 1 \(luc-retire\/une-mesure\)/);
    assert.match(sortie, /^3 mesures publiées, thème logement publié$/m);
    assert.equal(c.lire(f), octets, 'la mesure ignorée n’est jamais écrite');
    const apres = c.arbre();
    for (const m of [MESURE_ELISE, MESURE_MARIE_1, MESURE_MARIE_2]) {
      assert.equal(apres.get(m), avant.get(m)!.replace('statut_relecture: relu\n', 'statut_relecture: publie\n'));
    }
  });

  it('une personne fictive avec mesures publiées renonce : publier un autre candidat du même thème passe', () => {
    // Thème déjà publié : Marie a 2 mesures publiées et sa case dit « mesures ».
    c = corpusRelecture();
    themePublie(c);
    const MARIE = 'src/content/candidats/marie-fictive.yaml';
    const blocLuc = c.lire('src/content/candidats/luc-retire.yaml');
    const debut = blocLuc.indexOf('  - code: renonce');
    assert.ok(debut > 0, 'bloc renonce de luc-retire');
    const renonce = blocLuc
      .slice(debut)
      .replace('date: 2026-10-25', 'date: 2026-11-19')
      .replace('statut_relecture: relu', 'statut_relecture: brouillon')
      .replace(/^ {4}relecteur: .*\n/m, '')
      .replace(/^ {4}date_relecture: .*\n?/m, '');
    const marie = c.lire(MARIE);
    c.ecrire(MARIE, `${marie.endsWith('\n') ? marie : `${marie}\n`}${renonce.endsWith('\n') ? renonce : `${renonce}\n`}`);
    const rs = c.lancer('marquer', 'statut', 'marie-fictive', '--hors-perimetre', '--date', DATE, '--relecteur', 'Erwan Henry');
    assert.equal(rs.code, 0, rs.stderr);

    const BIS = 'src/content/mesures/elise-erard/guichet-unique-bis.yaml';
    c.ecrire(
      BIS,
      c
        .lire(MESURE_ELISE)
        .replace('id: elise-erard/guichet-unique', 'id: elise-erard/guichet-unique-bis')
        .replace(/^titre: .*$/m, 'titre: Second guichet départemental du logement social (fictif)')
        .replace(/^statut_relecture: publie\n(relecteur: .*\n)?(date_relecture: .*\n)?/m, 'statut_relecture: brouillon\n'),
    );
    const rm = c.lancer('marquer', 'mesure', 'elise-erard/guichet-unique-bis', '--date', DATE, '--relecteur', 'Erwan Henry');
    assert.equal(rm.code, 0, rm.stderr);

    const avant = c.arbre();
    const r = lancer(c);
    assert.equal(r.code, 0, r.erreur.join('\n'));
    assert.match(r.sortie.join('\n'), /mesures ignorées \(personne hors du périmètre d’équité, sortie des thèmes\) : 2 \(marie-fictive\/aide-construction, marie-fictive\/encadrement-loyers\)/);
    const apres = c.arbre();
    assert.match(apres.get(BIS)!, /^statut_relecture: publie$/m);
    for (const f of [MESURE_MARIE_1, MESURE_MARIE_2, FICHIER_COUVERTURE, MARIE]) assert.equal(apres.get(f), avant.get(f), `${f} inchangé`);
    const prod = loadAll(c.racine, { mode: 'production', schemasDir: contexteTest(c.racine).ctx.schemasDir });
    assert.deepEqual(prod.diagnostics.filter((d) => d.severity === 'error'), []);
  });

  it('--dry-run applique la validation de production d’après écriture, sur une copie : refus annoncé, rien d’écrit (IN-04)', () => {
    const avant = c.arbre();
    const journal = lireJournal(c.racine).length;
    const racines: string[] = [];
    // Chargeur qui, une fois le thème publié dans la racine qu'on lui donne, déclare une erreur d'équité.
    const charger = (racine: string, opts: LoadOptions): ReturnType<typeof loadAll> => {
      const r = loadAll(racine, opts);
      if (opts.mode === 'production' && readFileSync(path.join(racine, FICHIER_THEME), 'utf8').includes('statut_relecture: publie')) {
        racines.push(racine);
        return { ...r, diagnostics: [...r.diagnostics, { code: 'EQUITE_CANDIDAT_MANQUANT', severity: 'error', file: path.join(racine, FICHIER_THEME), line: 1, col: 1, pointer: '', message: 'candidat sans mesure ni case' }] };
      }
      return r;
    };
    const r = lancer(c, { ...OPTIONS, dryRun: true }, charger);
    assert.equal(r.code, 1, r.sortie.join('\n'));
    assert.match(r.erreur.join('\n'), /EQUITE_CANDIDAT_MANQUANT/);
    assert.match(r.erreur.join('\n'), /serait refusée après écriture/);
    assert.equal(racines.length, 1);
    assert.notEqual(path.resolve(racines[0]!), path.resolve(c.racine));
    assert.equal(existsSync(racines[0]!), false, 'copie temporaire effacée');
    assert.deepEqual(c.arbre(), avant);
    assert.equal(lireJournal(c.racine).length, journal);
  });

  it('échec après les écritures : chaque fichier retrouve ses octets et le registre reste intact', () => {
    const avant = c.arbre();
    const journal = lireJournal(c.racine).length;
    let faux = false;
    // Chargeur qui, une fois le thème publié sur disque, déclare une erreur d’équité (le périmètre perd un candidat).
    const charger = (racine: string, opts: LoadOptions): ReturnType<typeof loadAll> => {
      const r = loadAll(racine, opts);
      if (opts.mode === 'production' && c.lire(FICHIER_THEME).includes('statut_relecture: publie')) {
        faux = true;
        return { ...r, diagnostics: [...r.diagnostics, { code: 'EQUITE_CANDIDAT_MANQUANT', severity: 'error', file: c.chemin(FICHIER_THEME), line: 1, col: 1, pointer: '', message: 'candidat sans mesure ni case' }] };
      }
      return r;
    };
    const r = lancer(c, OPTIONS, charger);
    assert.ok(faux, 'le chargeur de vérification n’a pas été appelé après écriture');
    assert.equal(r.code, 1);
    assert.match(r.erreur.join('\n'), /EQUITE_CANDIDAT_MANQUANT/);
    assert.match(r.erreur.join('\n'), /fichiers restaurés/);
    assert.deepEqual(c.arbre(), avant);
    assert.equal(lireJournal(c.racine).length, journal);
  });

  it('case qui ne dit pas « mesures » pour une personne qui publie : refus avant écriture qui nomme --case-mesures ; avec l’option, la case change dans le même lot (WR-03)', () => {
    const couv = c.lire(FICHIER_COUVERTURE);
    c.ecrire(FICHIER_COUVERTURE, couv.replace('  - candidat: elise-erard\n    etat: mesures\n', '  - candidat: elise-erard\n    etat: programme_non_publie\n'));
    // Case relue de nouveau dans cet état (sinon publier la refuse comme « à revoir », WR-01).
    const relue = c.lancer('marquer', 'case', THEME, 'elise-erard', '--date', DATE, '--relecteur', 'Erwan Henry');
    assert.equal(relue.code, 0, relue.stderr);
    const avant = c.arbre();
    const r = lancer(c);
    assert.equal(r.code, 1);
    assert.match(r.erreur.join('\n'), /case:logement\/elise-erard : la case dit « programme_non_publie ».*--case-mesures elise-erard/);
    assert.deepEqual(c.arbre(), avant);
    const ok = lancer(c, { ...OPTIONS, caseMesures: ['elise-erard'] });
    assert.equal(ok.code, 0, ok.erreur.join('\n'));
    assert.match(c.lire(FICHIER_COUVERTURE), /  - candidat: elise-erard\n    etat: mesures\n    verifie_le: 2026-11-25\n    verifie_par: Erwan Henry\n/);
    assert.equal(etatRelecture(c.racine, contexteTest(c.racine).ctx.schemasDir, THEME).reste, 0);
  });

  it('--case-mesures sans objet (case déjà « mesures », personne inconnue) : refus, rien d’écrit', () => {
    const avant = c.arbre();
    const r = lancer(c, { ...OPTIONS, caseMesures: ['marie-fictive', 'inconnu'] });
    assert.equal(r.code, 1);
    assert.match(r.erreur.join('\n'), /--case-mesures marie-fictive : aucune case à changer/);
    assert.match(r.erreur.join('\n'), /--case-mesures inconnu : aucune case à changer/);
    assert.deepEqual(c.arbre(), avant);
  });
});

describe('relecture publier sur un thème déjà publié (WR-03)', () => {
  it('première mesure d’une personne « programme non publié » : publiée avec --case-mesures, sans retirer le thème', () => {
    const c = corpusRelecture();
    themePublie(c);
    const nouvelle = 'src/content/mesures/jean-imaginaire/guichet-unique.yaml';
    mkdirSync(path.dirname(c.chemin(nouvelle)), { recursive: true });
    c.ecrire(nouvelle, c.lire(MESURE_ELISE).replaceAll('elise-erard', 'jean-imaginaire').replaceAll('Élise Érard', 'Jean Imaginaire').replace('statut_relecture: publie\n', 'statut_relecture: brouillon\n'));
    const m = c.lancer('marquer', 'mesure', 'jean-imaginaire/guichet-unique', '--date', DATE, '--relecteur', 'Anne Relectrice');
    assert.equal(m.code, 0, m.stderr);
    const refus = lancer(c, { ...OPTIONS, relecteur: 'Anne Relectrice' });
    assert.equal(refus.code, 1);
    assert.match(refus.erreur.join('\n'), /--case-mesures jean-imaginaire/);
    const seche = lancer(c, { ...OPTIONS, relecteur: 'Anne Relectrice', caseMesures: ['jean-imaginaire'], dryRun: true });
    assert.equal(seche.code, 0, seche.erreur.join('\n'));
    assert.match(seche.sortie.join('\n'), /1 case\(s\) à « mesures » \(jean-imaginaire\)/);
    const r = lancer(c, { ...OPTIONS, relecteur: 'Anne Relectrice', caseMesures: ['jean-imaginaire'] });
    assert.equal(r.code, 0, r.erreur.join('\n'));
    assert.match(c.lire(nouvelle), /^statut_relecture: publie$/m);
    assert.match(c.lire(FICHIER_COUVERTURE), /  - candidat: jean-imaginaire\n    etat: mesures\n    verifie_le: 2026-11-25\n    verifie_par: Anne Relectrice\n/);
    assert.ok(lireJournal(c.racine).some((l) => l.cible === 'case:logement/jean-imaginaire' && l.action === 'publier'));
    const prod = loadAll(c.racine, { mode: 'production', schemasDir: contexteTest(c.racine).ctx.schemasDir });
    assert.deepEqual(prod.diagnostics.filter((d) => d.severity === 'error').map((d) => d.code), []);
    // Le registre suit : rien de « relu » dont le texte diffère (CR-01), plus rien à relire.
    assert.deepEqual(relecturesPerimees(c.racine, REPO_ROOT, { registreObligatoire: true }).filter((x) => x.cible.startsWith('case:logement/') || x.cible === 'mesure:jean-imaginaire/guichet-unique').map((x) => x.cible), []);
    assert.equal(etatRelecture(c.racine, contexteTest(c.racine).ctx.schemasDir, THEME).reste, 0);
  });
});

describe('appliquerLot', () => {
  it('deux éditions sur le même fichier s’appliquent à la suite ; un refus en mémoire n’écrit rien', () => {
    const c = corpusRelecture();
    const fichier = c.chemin(MESURE_ELISE);
    const avant = c.lire(MESURE_ELISE);
    const refus = appliquerLot(c.racine, [{ fichier, chemin: [], champs: [{ cle: 'statut_relecture', valeur: 'relu' }] }, { fichier, chemin: [], champs: [{ cle: 'statut_relecture', valeur: 'nimporte' }] }], () => []);
    assert.equal(refus.ok, false);
    assert.equal(c.lire(MESURE_ELISE), avant);
    const ok = appliquerLot(c.racine, [{ fichier, chemin: [], champs: [{ cle: 'statut_relecture', valeur: 'relu' }] }, { fichier, chemin: [], champs: [{ cle: 'relecteur', valeur: 'Anne Relectrice' }, { cle: 'date_relecture', valeur: DATE }] }], () => []);
    assert.equal(ok.ok, true);
    assert.match(c.lire(MESURE_ELISE), /statut_relecture: relu\nrelecteur: Anne Relectrice\ndate_relecture: 2026-11-20\n/);
  });

  it('une écriture qui échoue au deuxième fichier : le premier retrouve ses octets, l’erreur d’origine est rendue (WR-04)', () => {
    const c = corpusRelecture();
    const avant = c.arbre();
    const dossier = path.dirname(c.chemin(MESURE_MARIE_1));
    chmodSync(dossier, 0o555);
    let r: ReturnType<typeof appliquerLot>;
    try {
      r = appliquerLot(
        c.racine,
        [
          { fichier: c.chemin(MESURE_ELISE), chemin: [], champs: [{ cle: 'statut_relecture', valeur: 'relu' }] },
          { fichier: c.chemin(MESURE_MARIE_1), chemin: [], champs: [{ cle: 'statut_relecture', valeur: 'relu' }] },
        ],
        () => [],
      );
    } finally {
      chmodSync(dossier, 0o755);
    }
    assert.equal(r.ok, false);
    assert.deepEqual(r.fichiers, [c.chemin(MESURE_ELISE)]);
    assert.match(r.erreurs[0] ?? '', /EACCES|permission/i);
    assert.equal(r.erreurs.length, 1, r.erreurs.join('\n'));
    assert.deepEqual(c.arbre(), avant);
  });

  it('une vérification qui lève restaure tout', () => {
    const c = corpusRelecture();
    const avant = c.arbre();
    const r = appliquerLot(c.racine, [{ fichier: c.chemin(MESURE_ELISE), chemin: [], champs: [{ cle: 'statut_relecture', valeur: 'relu' }] }], () => {
      throw new Error('boum');
    });
    assert.equal(r.ok, false);
    assert.deepEqual(r.erreurs, ['boum']);
    assert.deepEqual(c.arbre(), avant);
  });
});

describe('relecture publier (outil en ligne de commande)', () => {
  it('sur un thème de la liste blanche mais pas relu : refus code 1, thème absent de la liste cité en clair', () => {
    const c = corpusRelecture();
    c.ecrire('config/publication.yml', NOTE_LISTE);
    const r = c.lancer('publier', '--theme', 'logement', '--dry-run', '--relecteur', 'Erwan Henry');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /thème absent de config\/publication\.yml/);
    assert.equal(c.lancer('publier').code, 2);
    assert.equal(c.lancer('publier', '--theme', '../x').code, 2);
    void REPO_ROOT;
  });
});

describe('relecture publier --ecarter et analyserPublier (quick 261211-4n4)', () => {
  let c: CorpusRelecture;
  const BROUILLON = 'marie-fictive/aide-construction';
  beforeEach(() => {
    c = corpusRelecture();
    themePret(c);
  });
  const enBrouillon = (k: CorpusRelecture, f: string): void => k.ecrire(f, k.lire(f).replace('statut_relecture: relu\n', 'statut_relecture: brouillon\n'));
  const lignesJournal = (k: CorpusRelecture): string => readFileSync(k.chemin('relecture/journal.jsonl'), 'utf8');

  it('écarte une mesure brouillon : publication réussie, la mesure reste octet pour octet, aucune ligne de journal pour elle', () => {
    enBrouillon(c, MESURE_MARIE_1);
    const octets = c.lire(MESURE_MARIE_1);
    const journalAvant = lignesJournal(c);
    const r = lancer(c, { ...OPTIONS, ecarter: [BROUILLON] });
    assert.equal(r.code, 0, r.erreur.join('\n'));
    assert.match(r.sortie.join('\n'), /^mesures écartées \(restent en brouillon, non publiées\) : 1 \(marie-fictive\/aide-construction\)$/m);
    assert.match(r.sortie.join('\n'), /^2 mesures publiées, thème logement publié$/m);
    assert.equal(c.lire(MESURE_MARIE_1), octets);
    const ajoutees = lignesJournal(c).slice(journalAvant.length);
    assert.ok(!ajoutees.includes(`mesure:${BROUILLON}`), ajoutees);
    assert.match(ajoutees, /"cible":"theme:logement"/);
  });

  const refusEcarter: [string, (k: CorpusRelecture) => string][] = [
    ['une mesure relue', () => 'marie-fictive/encadrement-loyers'],
    ['une mesure inconnue', () => 'marie-fictive/inconnue'],
    [
      'une mesure d’un autre thème',
      (k) => {
        const f = 'src/content/mesures/elise-erard/autre-theme.yaml';
        k.ecrire(f, k.lire(MESURE_ELISE).replace('id: elise-erard/guichet-unique', 'id: elise-erard/autre-theme').replace('theme: logement', 'theme: climat').replace('statut_relecture: relu\n', 'statut_relecture: brouillon\n'));
        return 'elise-erard/autre-theme';
      },
    ],
  ];
  for (const [nom, preparer] of refusEcarter) {
    it(`--ecarter refuse ${nom} : refus qui nomme l’option, rien d’écrit`, () => {
      const id = preparer(c);
      const avant = c.arbre();
      const journal = lireJournal(c.racine).length;
      const r = lancer(c, { ...OPTIONS, ecarter: [id] });
      assert.equal(r.code, 1);
      assert.match(r.erreur.join('\n'), new RegExp(`--ecarter ${id.replace('/', '\\/')} : aucune mesure en brouillon de ce thème à écarter`));
      assert.deepEqual(c.arbre(), avant);
      assert.equal(lireJournal(c.racine).length, journal);
    });
  }

  it('--ecarter de toutes les mesures d’une personne sans case : refus « ni mesure ni case » (REGLE-08 jamais affaiblie)', () => {
    const couv = c.lire(FICHIER_COUVERTURE);
    const sansElise = couv.replace(/^ {2}- candidat: elise-erard\n(?: {4}.*\n)*/m, '');
    assert.notEqual(sansElise, couv);
    c.ecrire(FICHIER_COUVERTURE, sansElise);
    enBrouillon(c, MESURE_ELISE);
    const avant = c.arbre();
    const r = lancer(c, { ...OPTIONS, ecarter: ['elise-erard/guichet-unique'] });
    assert.equal(r.code, 1);
    assert.match(r.erreur.join('\n'), /case:logement\/elise-erard : ni mesure ni case/);
    assert.deepEqual(c.arbre(), avant);
  });

  it('analyserPublier : listeSupposee saute seulement le refus absent_liste', () => {
    writeFileSync(c.chemin('config/publication.yml'), NOTE_LISTE);
    const t = contexteTest(c.racine);
    const corpus = chargerCorpus(c.racine, t.ctx.schemasDir);
    const sans = analyserPublier(THEME, { ...OPTIONS, dryRun: true }, corpus, t.ctx);
    const absent = sans.refus.filter((r) => r.code === 'absent_liste');
    assert.equal(absent.length, 1);
    assert.ok(absent[0]!.message.includes(PHRASE_ABSENT_LISTE));
    assert.equal(absent[0]!.cible, 'theme:logement');
    const avec = analyserPublier(THEME, { ...OPTIONS, dryRun: true }, corpus, t.ctx, { listeSupposee: true });
    assert.deepEqual(avec.refus, []);
    assert.equal(avec.aPublier.length, 3);
    assert.deepEqual(t.sortie, []);
    assert.deepEqual(t.erreur, []);
  });

  it('outil en ligne de commande : --ecarter hors forme donne l’usage (code 2)', () => {
    assert.equal(c.lancer('publier', '--theme', 'logement', '--relecteur', 'Erwan Henry', '--ecarter', 'pas-de-slash').code, 2);
    assert.equal(c.lancer('publier', '--theme', 'logement', '--relecteur', 'Erwan Henry', '--ecarter', '../x/y').code, 2);
  });
});
