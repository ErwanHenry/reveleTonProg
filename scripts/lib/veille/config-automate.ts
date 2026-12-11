// Drapeaux de l'automate (quick 261211-4n4, OUV-1) : config/automate.yml, fichier versionné distinct de
// config/publication.yml (que lisent la build, REGLE-13 et check-dist ; la garde d'ouverture n'y admet qu'une ligne
// ajoutée). Lecture fail-closed : fichier absent, YAML refusé, clé manquante ou inconnue, valeur non booléenne,
// fichier trop gros : rien n'est ouvert ni écarté. Ne lève jamais.

import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { lireYamlPlafonne } from '../../../src/lib/content-core/yaml-plafonne.ts';

export const FICHIER_AUTOMATE = 'config/automate.yml';
const TAILLE_MAX = 4096;
const CLES = ['ecartement_autorise', 'ouverture_automatique'];

export interface ConfigAutomate {
  ouverture: boolean;
  ecartement: boolean;
}

const FERME: ConfigAutomate = { ouverture: false, ecartement: false };

export function lireConfigAutomate(racine: string): ConfigAutomate {
  try {
    const fichier = path.join(racine, FICHIER_AUTOMATE);
    if (statSync(fichier).size > TAILLE_MAX) return { ...FERME };
    const doc = lireYamlPlafonne(readFileSync(fichier, 'utf8'), FICHIER_AUTOMATE);
    if (Object.keys(doc).sort().join(',') !== CLES.join(',')) return { ...FERME };
    const o = doc.ouverture_automatique;
    const e = doc.ecartement_autorise;
    if ((o !== true && o !== false) || (e !== true && e !== false)) return { ...FERME };
    return { ouverture: o, ecartement: e };
  } catch {
    return { ...FERME };
  }
}
