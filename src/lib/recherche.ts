// Recherche d'un thème ou d'un candidat (quick 261211-3qg). Ce module construit la liste des résultats possibles,
// écrite en HTML par src/components/Recherche.astro ; src/scripts/recherche.js la filtre dans le navigateur.
// Aucune requête, aucun fichier d'index : la liste est faite de vrais liens, vérifiés par check-dist comme les autres.
// Pur : aucun import d'Astro ni du contenu, la forme des données suffit.

/** Libellé visible du champ. */
export const LIBELLE_RECHERCHE = 'Rechercher un thème ou un candidat';
/** Indication affichée dans le champ vide. */
export const INDICATION_RECHERCHE = 'Un nom ou un thème';
/** Mot affiché à côté de chaque résultat : même présentation pour tous, jamais de parti. */
export const MOTS_RECHERCHE = { theme: 'Thème', candidat: 'Candidat' } as const;

export interface EntreeRecherche {
  type: 'theme' | 'candidat';
  id: string;
  nom: string;
  url: string;
}

/** Ce que le constructeur lit du corpus : les thèmes qui ont une page et les candidats listés sur /candidats/. */
export interface SourceRecherche {
  themes: readonly { theme: { id: string; nom: string } }[];
  candidats: readonly { id: string; nomAffiche: string }[];
}

const collator = new Intl.Collator('fr');

function verifier(type: EntreeRecherche['type'], id: string, nom: string, vus: Set<string>): void {
  if (id === '' || id.includes('/') || id.includes('"')) throw new Error(`recherche : identifiant « ${id} » refusé (${type}) : vide, ou contenant « / » ou « " »`);
  if (nom.trim() === '') throw new Error(`recherche : nom vide pour ${type} « ${id} »`);
  if (vus.has(id)) throw new Error(`recherche : identifiant « ${id} » en double (${type})`);
  vus.add(id);
}

/**
 * Thèmes d'abord, par ordre alphabétique du nom, puis candidats dans l'ordre de `corpus.candidats` (alphabétique du
 * `nom_tri`). Jamais classés par pertinence ni selon la saisie : le script ne réordonne rien, il masque.
 */
export function indexRecherche(corpus: SourceRecherche): EntreeRecherche[] {
  const vusThemes = new Set<string>();
  const themes = corpus.themes
    .map(({ theme }) => {
      verifier('theme', theme.id, theme.nom, vusThemes);
      return { type: 'theme', id: theme.id, nom: theme.nom, url: `/themes/${theme.id}/` } satisfies EntreeRecherche;
    })
    .sort((a, b) => collator.compare(a.nom, b.nom) || collator.compare(a.id, b.id));
  const vusCandidats = new Set<string>();
  const candidats = corpus.candidats.map((c) => {
    verifier('candidat', c.id, c.nomAffiche, vusCandidats);
    return { type: 'candidat', id: c.id, nom: c.nomAffiche, url: `/candidats/${c.id}/` } satisfies EntreeRecherche;
  });
  return [...themes, ...candidats];
}
