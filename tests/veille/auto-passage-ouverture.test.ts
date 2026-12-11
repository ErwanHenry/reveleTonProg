// Phase 10.3, plan 09 : passage complet de l'automate (mode, verrou, boîte d'envoi, reprise, préparation, poussée,
// déploiement, alertes, état) sur le monde simulé du plan 08 : copie du dépôt, origine nue locale, HOME temporaire,
// faux claude, faux ci:local, lignes de deploy:auto scriptées, faux fetch Telegram. Aucun GitHub, aucun serveur,
// aucun vrai claude, aucun réseau, aucun Telegram réel.
// Porté de auto-passage.test.ts (PR #44, quick 261211-4n4) après son découpage (quick 261211-g6z).
// Ce fichier : ouverture automatique des thèmes.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { LIBELLES } from '../../scripts/lib/veille/alertes-auto.ts';
import { ETAT_AUTO_VIDE, ecrireEtatAuto, lireEtatAuto } from '../../scripts/lib/veille/etat-auto.ts';
import { ajouterThemeFictifPret, FICHE_FICTIVE, THEME_FICTIF } from '../helpers/monde-auto.ts';
import { IDENTITE_AUTOMATE } from '../../scripts/lib/veille/reprise-brouillons.ts';
import type { AppelMonde, MondeAuto, OptionsMonde } from '../helpers/monde-auto.ts';
import { git, TEXTES, monde, enregistrerGardeDepot, alertes, noter, scripter, passer } from '../helpers/passage-auto.ts';

enregistrerGardeDepot();

describe('ouverture automatique des thèmes (quick 261211-4n4)', () => {
  // Thème FICTIF essai-theme et mesure FICTIVE d'essai-fictif seulement ; le filtre du monde (OUV-9) cache les thèmes
  // réels copiés du dépôt.
  const SLUG = 'guichet-essai';
  const ID = `${FICHE_FICTIVE}/${SLUG}`;
  const CHEMIN_M = `src/content/mesures/${ID}.yaml`;
  const preparer = (o: OptionsMonde = {}, jeuTraite = true): MondeAuto => {
    const m = monde({ textes: TEXTES, marqueurActif: true, ...o });
    if (jeuTraite) ecrireEtatAuto(m.dossier, { ...ETAT_AUTO_VIDE, empreinteTraitee: m.empreinte });
    return m;
  };
  const lancementsCi = (m: MondeAuto): AppelMonde[] => m.appels().filter((a) => (a.args[0] ?? '').endsWith('scripts/ci-local.ts'));
  const EN_2031 = (y: string): string => y.replace('detaille: >-\n    Dans son programme', 'detaille: >-\n    En 2031, dans son programme');
  const ouverts = (m: MondeAuto): string[] => [...git(m.origine, ['show', 'main:config/publication.yml']).matchAll(/^ {2}- ([a-z0-9-]+)$/gm)].map((x) => x[1] as string);

  it('thème fictif prêt : un commit « publication(theme): essai-theme » de l’automate, vérifié puis publié, alerte theme_ouvert', async () => {
    const m = preparer();
    ajouterThemeFictifPret(m, { slug: SLUG, mesureRelue: true });
    const avant = ouverts(m);
    assert.ok(!avant.includes(THEME_FICTIF));
    const { deps, suivi } = scripter(m);
    const r = await passer(m, deps);
    assert.equal(r.code, 'theme_ouvert', `${JSON.stringify(r)}\n${m.journal.join('\n')}`);
    assert.equal(r.sortie, 0);
    const tete = m.shaOrigine();
    assert.deepEqual(suivi.deployer.map((x) => x.sha).slice(-1), [tete]);
    assert.equal(git(m.origine, ['log', '-1', '--format=%ae']), IDENTITE_AUTOMATE.email);
    assert.equal(git(m.origine, ['log', '-1', '--format=%s']), `publication(theme): ${THEME_FICTIF}`);
    assert.deepEqual(git(m.origine, ['diff', '--name-only', 'main^', 'main']).split('\n').sort(), ['config/publication.yml', 'relecture/journal.jsonl', CHEMIN_M, `src/content/themes/${THEME_FICTIF}.yaml`].sort());
    const diffListe = git(m.origine, ['diff', '-U0', 'main^', 'main', '--', 'config/publication.yml']).split('\n').filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---)/.test(l));
    assert.deepEqual(diffListe, [`+  - ${THEME_FICTIF}`]);
    assert.deepEqual(ouverts(m), [...avant, THEME_FICTIF], 'aucun thème réel ouvert');
    assert.match(git(m.origine, ['show', `main:${CHEMIN_M}`]), /^statut_relecture: publie$/m);
    assert.match(git(m.origine, ['show', `main:src/content/themes/${THEME_FICTIF}.yaml`]), /^relecteur: deux agents d'IA Claude$/m);
    const a = alertes(m);
    const derniere = a[a.length - 1] as string;
    assert.match(derniere, /^code : theme_ouvert$/m);
    assert.ok(derniere.split('\n').includes(`réserve : thème ouvert ${THEME_FICTIF} : 1 mesure(s)`), derniere);
    assert.equal(derniere.split('\n')[0], `Mise à jour autonome : ${LIBELLES.theme_ouvert}`);
    assert.ok(lancementsCi(m).length >= 1);
    noter(m);
  });

  it('à blanc (marqueur absent) : aucun commit, une ligne de journal', async () => {
    const m = preparer({ marqueurActif: false }, false);
    const sha = ajouterThemeFictifPret(m, { slug: SLUG, mesureRelue: true });
    const r = await passer(m, scripter(m).deps);
    assert.equal(r.sortie, 0, JSON.stringify(r));
    assert.ok(m.journal.includes(`auto : à blanc : thème ${THEME_FICTIF} prêt à l'ouverture (1 mesure(s))`), m.journal.join('\n'));
    assert.equal(m.shaOrigine(), sha);
  });

  it('ouverture_automatique: false sur l’origine : aucun commit d’ouverture, rien_a_faire', async () => {
    const m = preparer();
    ajouterThemeFictifPret(m, { slug: SLUG, mesureRelue: true });
    git(m.depot, ['fetch', '-q', 'origin']);
    git(m.depot, ['reset', '-q', '--hard', 'origin/main']);
    const cfg = readFileSync(path.join(m.depot, 'config/automate.yml'), 'utf8').replace(/^ouverture_automatique: true$/m, 'ouverture_automatique: false');
    const sha = m.commitOrigineFichiers({ 'config/automate.yml': cfg }, 'test: ouverture automatique coupée');
    const r = await passer(m, scripter(m).deps);
    assert.equal(r.code, 'rien_a_faire', `${JSON.stringify(r)}\n${m.journal.join('\n')}`);
    assert.equal(m.shaOrigine(), sha, 'aucun commit');
    assert.ok(m.journal.includes('auto : ouverture automatique désactivée ou illisible (config/automate.yml)'), m.journal.join('\n'));
  });

  it('mesure fictive bloquée (« En 2031 ») : une alerte theme_bloque, rien au passage suivant, de nouveau après --reprendre', async () => {
    const m = preparer();
    const sha = ajouterThemeFictifPret(m, { slug: SLUG, mesureRelue: false, modifier: EN_2031 });
    const { deps } = scripter(m);
    const ligne = `réserve : thème bloqué ${THEME_FICTIF} : mesure:${ID} (nombre_hors_source)`;
    const r1 = await passer(m, deps);
    assert.equal(r1.code, 'theme_bloque', `${JSON.stringify(r1)}\n${m.journal.join('\n')}`);
    assert.equal(r1.sortie, 0);
    const a1 = alertes(m);
    assert.equal(a1.length, 1, a1.join('\n----\n'));
    assert.match(a1[0] as string, /^code : theme_bloque$/m);
    assert.ok((a1[0] as string).split('\n').includes(ligne), a1[0]);
    assert.equal(lireEtatAuto(m.dossier).blocagesThemes.map((b) => b.theme).join(','), THEME_FICTIF);
    const r2 = await passer(m, deps);
    assert.equal(r2.code, 'rien_a_faire', JSON.stringify(r2));
    assert.equal(alertes(m).length, 1, 'aucune nouvelle alerte');
    await passer(m, deps, { reprendre: true });
    const a3 = alertes(m).slice(1);
    assert.ok(a3.some((t) => /^code : theme_bloque$/m.test(t) && t.split('\n').includes(ligne)), a3.join('\n----\n'));
    assert.equal(m.shaOrigine(), sha, 'aucun commit');
    noter(m);
  });
});
