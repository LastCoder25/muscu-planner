// ⚒️ L'ATELIER DE CAMPAGNE : de l'énergie et des consommables en trop deviennent un consommable
// utile. ⚠️ Aucune puissance ne s'achète ici (le sport reste le plafond) : seulement des objets
// qui existaient déjà en butin, plus le Sel de cendres.
import { CONSUMABLE_IDS, type SupplyId, type SupplyStock } from './supplies';

export interface Recipe {
  id: SupplyId;
  energy: number;
  /** Consommables en trop rendus. */
  surplus: number;
}

/** Premier calage : à ajuster à l'usage. */
export const RECIPES: readonly Recipe[] = [
  { id: 'sel', energy: 1500, surplus: 3 },
  { id: 'sceau', energy: 1000, surplus: 3 },
  { id: 'bastion', energy: 1000, surplus: 3 },
];

/** On n'entame jamais les derniers exemplaires d'un consommable. */
export const WORKSHOP_KEEP = 5;

/** Les consommables rendus : les plus abondants d'abord, jamais l'objet fabriqué ni le Sel.
 *  `null` s'il n'y en a pas assez en trop. */
export function spare(stock: SupplyStock, out: SupplyId | null, n: number): SupplyStock | null {
  const next = { ...stock };
  for (let i = 0; i < n; i++) {
    let best: SupplyId | null = null;
    for (const id of CONSUMABLE_IDS) {
      if (id === out || id === 'sel' || (next[id] ?? 0) <= WORKSHOP_KEEP) continue;
      if (!best || next[id]! > next[best]!) best = id;
    }
    if (!best) return null;
    next[best] = next[best]! - 1;
  }
  return next;
}

export function craftBlocker(r: Recipe, stock: SupplyStock, energy: number): string | null {
  if (energy < r.energy) return 'pas assez d’énergie';
  if (!spare(stock, r.id, r.surplus)) return 'pas assez de consommables en trop';
  return null;
}

/** Le stock après fabrication, `null` si impossible. */
export function craft(r: Recipe, stock: SupplyStock, energy: number): SupplyStock | null {
  if (craftBlocker(r, stock, energy)) return null;
  const next = spare(stock, r.id, r.surplus)!;
  next[r.id] = (next[r.id] ?? 0) + 1;
  return next;
}
