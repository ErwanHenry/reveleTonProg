// Mise à jour autonome des statuts (phase 10.3) : liste fermée des issues et des arrêts de l'automate.
// Aucune dépendance. Chaque code a un libellé fixe (alertes-auto.ts) ; aucun texte libre ne sort de l'automate.

// `main_en_ligne` (quick 261203-ch6, décision d'Erwan du 2026-12-03) : la tête de main, vérifiée par ci:local, a été mise
// en ligne par l'automate avant le traitement du jeu.
// `reprise_epuisee` (quick 261208-gbf, demande d'Erwan du 2026-12-08) : un statut laissé en brouillon par l'automate
// n'a pas été confirmé par les deux agents après trois tentatives ; alerte unique, relecture humaine requise.
// `revue_epuisee` (quick 261211-3o6, demande d'Erwan du 2026-12-11) : une mesure en brouillon n'a pas été confirmée
// par les deux agents après trois tentatives ; alerte unique, relecture humaine requise. Non transitoire.
// `theme_ouvert` et `theme_bloque` (quick 261211-4n4, décision d'Erwan du 2026-12-11) : un thème entièrement relu a été
// ouvert au public par l'automate et mis en ligne ; un thème reste fermé, bloqué à vie (décision humaine requise),
// annoncé une fois par empreinte de blocage. Ni l'un ni l'autre n'est transitoire.
export const CODES_ISSUE = ['publie', 'pret_a_blanc', 'rien_a_faire', 'deja_en_ligne', 'main_en_ligne', 'reprise_epuisee', 'revue_epuisee', 'theme_ouvert', 'theme_bloque'] as const;

// `motif_a_decider` et `date_au_mois` retirés le 2026-12-01 (quick 261201-f0h, décision d'Erwan) : un désistement ou
// une date au mois ne s'arrêtent plus, ils deviennent des réserves (reserves-auto.ts). Un ancien état qui les porte les
// lit à null (estCodeAuto).
export const CODES_ARRET = [
  'gel',
  'main_non_deploye',
  'garde_volume',
  'conflit_import',
  'identite_ambigue',
  'volume_anormal',
  'programme_signale',
  'controle_rouge',
  // Quick 261203-jlz : une sous-commande de la préparation (git, npm ci, import, contrôle, validation) tuée par son
  // délai, sous charge ; jamais une sortie non nulle (qui reste `controle_rouge`). Transitoire.
  'controle_inacheve',
  'doute_agent',
  'source_inaccessible',
  'ci_rouge',
  // Quick 261203-0kr : délai de ci:local dépassé deux fois, ou ci:local arrêté par un signal venu de l'extérieur ;
  // jamais un résultat de test (une étape rouge reste `ci_rouge`). Transitoire : le passage suivant reprend tout.
  'ci_inachevee',
  'perimetre_ecriture',
  'main_a_avance',
  'push_echec',
  'verrou_pris',
  'config_absente',
  'serveur_non_restreint',
  'deploiement_refuse',
  'smoke_echec_retour_ok',
  'smoke_echec_retour_ko',
  'hors_ligne',
  'desactive',
  'reprise_a_blanc',
] as const;

export type CodeIssue = (typeof CODES_ISSUE)[number];
export type CodeArret = (typeof CODES_ARRET)[number];
export type CodeAuto = CodeIssue | CodeArret;

/** Arrêts qui se résolvent seuls ou par une action simple : le passage suivant réessaie. Les autres sont définitifs. */
export const CODES_TRANSITOIRES: readonly CodeAuto[] = [
  'gel',
  'main_non_deploye',
  'source_inaccessible',
  'main_a_avance',
  'push_echec',
  'verrou_pris',
  'ci_inachevee',
  'controle_inacheve',
  'config_absente',
  'deploiement_refuse',
  'hors_ligne',
  'desactive',
  'reprise_a_blanc',
];

export function estCodeAuto(v: unknown): v is CodeAuto {
  return typeof v === 'string' && ((CODES_ISSUE as readonly string[]).includes(v) || (CODES_ARRET as readonly string[]).includes(v));
}
