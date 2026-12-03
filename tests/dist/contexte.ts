// Contexte partagé par les modules de cas de tests/dist/cas/*.cas.ts.
//
// Seul tests/dist/site.test.ts lance `astro build` : node --test exécute les fichiers en parallèle et
// deux builds concurrents dans le même projet se corrompent (cache `.astro` partagé, un des deux
// échoue à chaque fois). Ajoutez vos assertions dans tests/dist/cas/<tranche>.cas.ts
// (export default (ctx: ContexteSite) => void, qui déclare des it()) ; ce fichier n'est pas un test
// (pas de suffixe .test.ts) et ne lance rien.
// Build tué (quick 261203-jlz) : `construire` LÈVE une erreur au lieu de rendre un status. Tué par le délai du
// harnais, l'erreur commence par MARQUEUR_DELAI_BUILD (ci:local classe alors l'étape test en `delai` si TOUS ses tests
// en échec en viennent) ; arrêté par un autre signal, l'erreur n'a pas le marqueur et reste un échec. Un build tué ne
// passe donc jamais pour un build réussi ni pour un build refusé.
import { MARQUEUR_DELAI_BUILD } from '../../scripts/lib/ci-local.ts';

export interface Build {
  /** Code de sortie d'`astro build` (un build tué lève une erreur, voir interpreterBuild). */
  status: number;
  /** stdout + stderr. */
  output: string;
  /** Dossier de sortie (temporaire, supprimé en fin d'exécution). */
  outDir: string;
}

export interface ContexteSite {
  /**
   * Construit le site pour `racine` (RTP_CONTENT_ROOT) et `mode` (RTP_MODE ; sans mode, la variable est
   * supprimée de l'environnement du build, jamais héritée de l'appelant). RTP_DEPLOIEMENT hérité est
   * toujours supprimé ; `env` est fusionné en dernier (ex. `{ RTP_DEPLOIEMENT: '1' }` pour la build de
   * déploiement). Les builds sont séquentiels et mémorisés par `cle` seule : deux appels avec la même clé
   * renvoient le même résultat sans reconstruire, quelles que soient leurs options. Un build tué lève une erreur
   * (marquée s'il est tué par le délai du harnais), relevée à nouveau à chaque appel de la même clé.
   */
  construire(cle: string, opts: { racine: string; mode?: 'preview' | 'production'; env?: Readonly<Record<string, string>> }): Build;
  /** Contenu texte d'un fichier du dist (chemin relatif, séparateurs « / »). */
  lire(outDir: string, chemin: string): string;
  /** Tous les fichiers du dist (chemins absolus, triés). */
  fichiers(outDir: string): string[];
  /** Toutes les pages .html du dist (chemins absolus, triés). */
  pagesHtml(outDir: string): string[];
  /** Nouveau dossier temporaire, supprimé en fin d'exécution. */
  tmp(): string;
  repoRoot: string;
}

/** Résultat de spawnSync utile à interpreterBuild. */
export interface ResultatSpawn {
  status: number | null;
  signal: NodeJS.Signals | null;
  error?: { code?: string; message?: string };
}

/**
 * Lit le résultat du spawnSync d'`astro build` pour la clé `cle` (quick 261203-jlz). Tué par le délai du harnais
 * (ETIMEDOUT, regardé en premier : un processus qui intercepterait SIGTERM et sortirait en 1 ne doit pas passer pour un
 * refus) : écrit une ligne de build tué puis lève une erreur qui commence par MARQUEUR_DELAI_BUILD. Code de sortie :
 * écrit une ligne `[rtp:duree-build]` et le rend tel quel. Autre arrêt (signal, lancement impossible) : erreur sans
 * marqueur. Fonction pure, sauf `ecrire`.
 */
export function interpreterBuild(
  cle: string,
  res: ResultatSpawn,
  o: { delaiMs: number; dureeMs: number; ecrire: (ligne: string) => void },
): { status: number } {
  const delaiS = Math.round(o.delaiMs / 1000);
  if (res.error?.code === 'ETIMEDOUT') {
    o.ecrire(`${MARQUEUR_DELAI_BUILD} build « ${cle} » tuée après ${delaiS} s (délai du harnais tests/dist)`);
    throw new Error(`${MARQUEUR_DELAI_BUILD} build « ${cle} » tuée par le délai de ${delaiS} s du harnais tests/dist : charge de la machine, pas un échec du site`);
  }
  if (res.status !== null) {
    o.ecrire(`[rtp:duree-build] « ${cle} » code ${res.status} en ${(Math.round(o.dureeMs / 100) / 10).toFixed(1)} s`);
    return { status: res.status };
  }
  const detail = res.error?.message ? ` (${res.error.message})` : '';
  throw new Error(`astro build « ${cle} » arrêté par le signal ${res.signal ?? 'inconnu'}${detail}`);
}
