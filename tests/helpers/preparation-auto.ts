// Helpers de la préparation d'un passage automatique, partagés par les 4 fichiers tests/veille/auto-*.test.ts découpés
// de auto.test.ts (quick 261211-gzg). Les constantes identiques (git, PHRASE, URL_S, URL_C, texte, CONFIRME...) sont
// importées de passage-auto.ts. node --test lance chaque fichier de test dans son propre processus : `mondes` et le
// relevé du dépôt réel sont donc propres à chaque fichier. Aucun GitHub, aucun serveur, aucun vrai claude, aucun réseau.
import { after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { preparerPassage } from '../../scripts/lib/veille/auto.ts';
import type { Preparation } from '../../scripts/lib/veille/auto.ts';
import { lireYamlPlafonne } from '../../src/lib/content-core/yaml-plafonne.ts';
import type { TexteSource } from '../../scripts/lib/veille/sources-texte.ts';
import { creerMondeAuto, lignePersonneFictive, sortieMotif } from './monde-auto.ts';
import type { JeuAmont, MondeAuto, OptionsMonde } from './monde-auto.ts';
import { CONFIRME, URL_C, URL_S, enregistrerGardeDepot as gardeDepotPassage, git, texte } from './passage-auto.ts';

export const TEXTES: Record<string, TexteSource> = { [URL_S]: texte(URL_S), [URL_C]: texte(URL_C), 'https://exemple.test/desistement': texte('https://exemple.test/desistement') };
type Ligne = Record<string, unknown>;
export const nouvelle =
  (surcharge: Ligne = {}) =>
  (j: JeuAmont): void => {
    j.candidats.push({
      id: 'duval',
      nom: 'Jeanne Duval',
      parti: 'Parti Fictif',
      bloc: 'centre',
      statut: 'declare',
      statut_detail: 'STATUT-DETAIL-SENTINELLE',
      source: { titre: 'Titre', url: URL_S, date: '2026-11-19' },
      propositions: ['PROPOSITION-SENTINELLE'],
      liens: { campagne: URL_C },
      verifie_le: '2026-11-19',
      ...surcharge,
    });
  };
// WR-11 (garde du projet) : les changements de statut inventés portent sur la personne fictive connue du monde simulé
// (`essai-fictif`, tests/helpers/monde-auto.ts), jamais sur une personne réelle du jeu.
export const fictive = (j: JeuAmont): Ligne => lignePersonneFictive(j);
export const changerStatut = (c: Ligne, statut: string, date: string, url = URL_S): void => {
  c.statut = statut;
  c.source = { titre: 'Titre', url, date };
};

/** Dernier statut (dans l'ordre du fichier) de la fiche écrite dans le worktree dédié. */
export const dernierStatut = (m: MondeAuto, id: string): Record<string, unknown> => {
  const f = lireYamlPlafonne(readFileSync(path.join(m.worktree, 'src/content/candidats', `${id}.yaml`), 'utf8'), `${id}.yaml`) as { statuts: Record<string, unknown>[] };
  return f.statuts[f.statuts.length - 1] ?? {};
};
export const relecturesStatut = (racine: string, id: string): number => (readFileSync(path.join(racine, 'relecture/journal.jsonl'), 'utf8').match(new RegExp(`"cible":"statut:${id}"`, 'g')) ?? []).length;
export const ligneTable = (m: MondeAuto, cle: string): string => {
  const t = readFileSync(path.join(m.worktree, 'data/import/correspondances.yaml'), 'utf8');
  return new RegExp(`\\n {2}${cle}:\\n((?: {4}.*\\n)+)`).exec(t)?.[1] ?? '';
};
// Désistement de la personne fictive : texte amont `statut_detail` fictif, citation des agents tirée de ce texte.
export const DETAIL = 'Essai Fictif retire sa candidature pour soutenir une autre candidature fictive.';
export const CIT_DETAIL = 'retire sa candidature pour soutenir une autre candidature fictive';
export const URL_D = 'https://exemple.test/desistement';
export const desistement = (j: JeuAmont): void => {
  const c = fictive(j);
  changerStatut(c, 'renonce', '2026-11-18', URL_D);
  c.statut_detail = DETAIL;
};
export const motif = (m: 'retrait' | 'elimine_primaire' | 'ralliement' | 'non_candidat' | 'insuffisant', citation = CIT_DETAIL): { stdout: string } => ({ stdout: sortieMotif(m, citation) });

const mondes: MondeAuto[] = [];
export function monde(o: OptionsMonde = {}): MondeAuto {
  const m = creerMondeAuto({ textes: TEXTES, scenariosClaude: [CONFIRME], ...o });
  mondes.push(m);
  return m;
}
export const nomsAppels = (m: MondeAuto): string[] => m.appels().map((a) => `${a.commande} ${a.args.join(' ')}`);
export const sansWorktreeNiCommit = (m: MondeAuto, avant: string): void => {
  assert.equal(git(m.depot, ['status', '--porcelain']), '', 'le dépôt de travail est intact');
  assert.equal(git(m.depot, ['rev-parse', 'HEAD']), avant, 'HEAD du dépôt de travail inchangé');
  if (existsSync(path.join(m.worktree, '.git'))) assert.equal(git(m.worktree, ['rev-parse', 'HEAD']), git(m.depot, ['rev-parse', 'origin/main']), 'aucun commit dans le worktree dédié');
};
export async function arret(m: MondeAuto, mode: 'a_blanc' | 'publier' = 'a_blanc'): Promise<Preparation> {
  const avant = git(m.depot, ['rev-parse', 'HEAD']);
  const r = await preparerPassage(m.deps, { mode });
  sansWorktreeNiCommit(m, avant);
  return r;
}

/**
 * Garde du dépôt réel : à appeler une fois, au niveau du module de chaque fichier de test, avant le premier describe.
 * Le relevé et le contrôle du dépôt réel sont délégués à passage-auto.ts, puis les mondes de ce module sont détruits,
 * dans cet ordre, comme avant le découpage.
 */
export function enregistrerGardeDepot(): void {
  gardeDepotPassage();
  after(() => {
    for (const m of mondes) m.detruire();
  });
}
