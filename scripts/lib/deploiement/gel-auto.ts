// Gel propre à la tâche planifiée (10.3, D-04, SC-2) : égal aux gels des scrutins de garde-gel.ts, sans retrait
// d'urgence en automatique. Retenue du 10 au 15 décembre 2026 supprimée par décision d'Erwan du 2026-12-04,
// « Drop the manual import » (quick 261204-rcu) ; module gardé comme point d'entrée unique du gel de deploy:auto
// et de veille auto. N'importe que des modules relatifs.
import { decisionGel } from './gardes.ts';

/** L'automate peut-il publier à cet instant ? gele vrai : non, avec le motif en français. */
export function evaluerGelAuto(instant: Date): { gele: boolean; motif: string } {
  const d = decisionGel(instant, false, '');
  return { gele: d.gele, motif: d.motif };
}
