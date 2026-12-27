import { describe, expect, it } from 'vitest';
import { archipelOn, ISLAND_OUTPOST_LEVEL } from '@/lib/archipelago';
import { createMap, type ExpeditionMap } from '@/lib/expedition';
import { EMBER, emberStatus, saltBlocker, saltEmber } from '@/lib/islandConquest';
import { craft, craftBlocker, RECIPES, WORKSHOP_KEEP } from '@/lib/workshop';

const NOW = Date.UTC(2026, 9, 2, 12);
const H = 3600_000;
const sel = RECIPES.find((r) => r.id === 'sel')!;

describe('⚒️ l’atelier de campagne', () => {
  it('prend les plus gros stocks, jamais les derniers exemplaires', () => {
    const out = craft(sel, { potion: 40, pierre: 7, rations: WORKSHOP_KEEP }, 1500)!;
    expect(out).toEqual({ potion: 37, pierre: 7, rations: WORKSHOP_KEEP, sel: 1 });
  });
  it('refuse sans énergie ou sans surplus', () => {
    expect(craft(sel, { potion: 40 }, 1499)).toBeNull();
    expect(craftBlocker(sel, { potion: WORKSHOP_KEEP + 2 }, 9999)).toMatch('consommables');
  });
});

describe('🧂 le Sel de cendres', () => {
  const map = (): ExpeditionMap => {
    const m = createMap(5, NOW, 70, ISLAND_OUTPOST_LEVEL, undefined, archipelOn(4));
    const ember = { at: NOW, need: 6, charge: 0 };
    return {
      ...m,
      archipel: {
        ...m.archipel!,
        embers: { isl_obj_0: ember, isl_obj_1: ember, isl_obj_2: ember },
      },
    };
  };
  it('repousse le plancher de 48 h', () => {
    const e = emberStatus(saltEmber(map(), 'isl_obj_0')!).find((x) => x.id === 'isl_obj_0')!;
    expect(e.floorAt).toBe(NOW + EMBER.floorMs + 48 * H);
    expect(e.salted).toBe(true);
  });
  it('une seule fois par camp, et jamais tous les camps', () => {
    const one = saltEmber(map(), 'isl_obj_0')!;
    expect(saltEmber(one, 'isl_obj_0')).toBeNull();
    const two = saltEmber(one, 'isl_obj_1')!;
    expect(saltBlocker(two, 'isl_obj_2')).toMatch('au plus');
    expect(saltEmber(two, 'isl_obj_2')).toBeNull();
  });
});
