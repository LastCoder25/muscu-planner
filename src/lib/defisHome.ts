/**
 * 🎯 CE QUE LA TUILE DÉFI 360 DE L'ACCUEIL ANNONCE.
 *
 * En lib, pas dans un `computed` d'écran, pour que la règle soit testée. `today` est INJECTÉ
 * (`logicalToday()`, qui bascule à 4 h) : l'accueil n'invente pas sa propre notion de journée.
 */

import {
  activeCombo,
  comboEndDate,
  comboProgressPct,
  comboGoalsLeft,
  comboMode,
  type ComboChallenge,
} from './combo';
import { daysBetweenIso } from './loginStreak';

export interface ComboTileInfo {
  name: string;
  /** Avancement global, au dixième (affiché avec `fmtPct`). */
  pct: number;
  /** Objectifs non atteints — ce qu'il reste à travailler. */
  left: number;
  /** Mode « par groupe » : `left` compte des groupes musculaires, pas des exos. */
  group: boolean;
  /** Jours restants, aujourd'hui compris (1 = dernier jour). */
  daysLeft: number;
}

/** Le Défi 360 en cours, ou `null`. `activeCombo` est la source unique de « en cours ». */
export function comboTile(combos: readonly ComboChallenge[], today: string): ComboTileInfo | null {
  const c = activeCombo(combos, today);
  if (!c) return null;
  return {
    name: c.name,
    pct: comboProgressPct(c),
    left: comboGoalsLeft(c),
    group: comboMode(c) === 'group',
    daysLeft: Math.max(1, daysBetweenIso(today, comboEndDate(c)) + 1),
  };
}
