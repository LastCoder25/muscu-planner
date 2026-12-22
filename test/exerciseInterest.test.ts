// ⭐ Intérêt d'un exo dans sa famille : affichage + conseil du bilan, jamais un compteur.
import { describe, expect, it } from 'vitest';
import { FAMILY_CATALOG, variantFamilyKey } from '@/data/combo';
import {
  INTEREST_IDS,
  bestOfFamily,
  exerciseInterest,
  interestKindOf,
  interestStars,
} from '@/data/exerciseInterest';
import { comboDebrief } from '@/lib/comboDebrief';
import type { ComboChallenge, ComboLeg } from '@/lib/combo';

describe('le barème', () => {
  it('chaque exo noté est dans une vraie famille, qui compte au moins deux niveaux et une référence ★★★', () => {
    const fams = new Set(INTEREST_IDS.map((id) => variantFamilyKey(id)));
    for (const id of INTEREST_IDS) {
      const fam = FAMILY_CATALOG.families.find((f) => f.includes(id));
      expect(fam, id).toBeTruthy();
    }
    for (const key of fams) {
      const members = FAMILY_CATALOG.families.find((f) => f[0] === key)!;
      const rated = members.map((id) => exerciseInterest(id)).filter((n) => n !== null);
      expect(new Set(rated).size, key).toBeGreaterThanOrEqual(2);
      expect(rated, key).toContain(3);
      const best = bestOfFamily(members[0]!);
      expect(best, key).not.toBeNull();
      expect(exerciseInterest(best!.id), key).toBe(3);
    }
  });
  it('l’exo de référence d’une famille est bien noté ★★★', () => {
    expect(exerciseInterest('ex_hip_thrust')).toBe(3);
    expect(exerciseInterest('ex_glute_bridge')).toBe(1);
    expect(exerciseInterest('ex_curl_barbell')).toBeNull(); // famille non notée
  });
  it('🙌 pompes : mains surélevées plus faciles, pieds surélevés plus durs', () => {
    expect(exerciseInterest('ex_pushup_incline')).toBeLessThan(exerciseInterest('ex_pushup')!);
    expect(exerciseInterest('ex_pushup')).toBeLessThan(exerciseInterest('ex_pushup_decline')!);
  });
  it('🧭 pompes, gainage, roue, relevés : étoiles de DIFFICULTÉ ; les autres : marge de charge', () => {
    for (const id of ['ex_pushup', 'ex_plank_knees', 'ex_ab_wheel', 'ex_knee_raise_floor'])
      expect(interestKindOf(id), id).toBe('difficulty');
    for (const id of ['ex_glute_bridge', 'ex_squat_barbell', 'ex_pullup'])
      expect(interestKindOf(id), id).toBe('load');
    expect(exerciseInterest('ex_plank_knees')).toBeLessThan(exerciseInterest('ex_plank_high_long')!);
  });
  it('les étoiles', () => {
    expect(interestStars(1)).toBe('★☆☆');
    expect(interestStars(3)).toBe('★★★');
  });
});

const D = '2099-01-05';
const leg = (id: string, slot: string, n: number): ComboLeg => ({
  slot,
  exercise_id: id,
  exercise_name: id === 'ex_hip_thrust' ? 'Hip thrust' : 'Pont fessier',
  muscle_primary: 'ischio-jambiers',
  rep_weight: 1,
  target: 0,
  count_mode: 'sets',
  rep_min: 8,
  rep_max: 12,
  sets: Array.from({ length: n }, () => ({ date: D, reps: 10, weight: null })),
});
const combo = (legs: ComboLeg[]) =>
  ({
    id: 'c',
    name: 'Défi 360',
    start_date: D,
    duration_days: 7,
    status: 'active',
    config: { mode: 'group', groups: [{ slot: 'hinge', target: 12 }] },
    legs,
  }) as unknown as ComboChallenge;
const tip = (c: ComboChallenge) => comboDebrief(c)?.tips.find((t) => t.id === 'lowInterest');

describe('le conseil du bilan', () => {
  it('presque tout en pont fessier (★), le hip thrust absent : conseil', () => {
    const t = tip(combo([leg('ex_glute_bridge', 'hinge', 9), leg('ex_glute_bridge_single', 'hinge', 1)]));
    expect(t?.text).toContain('90 %');
    expect(t?.text).toContain('Hip thrust (★★★)');
    expect(t?.slots).toEqual(['hinge']);
  });
  it('gainage : le conseil parle de difficulté, pas de rentabilité', () => {
    const legP = (n: number): ComboLeg => ({ ...leg('ex_plank_knees', 'core', n), exercise_name: 'Planche sur les genoux' });
    const c = combo([legP(9)]);
    c.config = { mode: 'group', groups: [{ slot: 'core', target: 12 }] };
    const t = tip(c);
    expect(t?.text).toContain('variantes les plus faciles');
    expect(t?.text).toContain('Planche haute mains avancées (★★★)');
  });
  it('le hip thrust est déjà au menu et travaillé : rien', () => {
    expect(tip(combo([leg('ex_glute_bridge', 'hinge', 9), leg('ex_hip_thrust', 'hinge', 2)]))).toBeUndefined();
  });
  it('trop peu de séries, ou une part ★ trop faible : rien', () => {
    expect(tip(combo([leg('ex_glute_bridge', 'hinge', 5)]))).toBeUndefined();
    expect(tip(combo([leg('ex_glute_bridge', 'hinge', 5), leg('ex_glute_bridge_single', 'hinge', 5)]))).toBeUndefined();
  });
});

describe('🚦 couleur des étoiles (v1.416.0)', () => {
  it('familles « difficulté » : 1 vert, 2 orange, 3 rouge', async () => {
    const { interestTone } = await import('@/data/exerciseInterest');
    expect(interestTone('ex_pushup_knees', 1)).toBe('easy');
    expect(interestTone('ex_pushup', 2)).toBe('medium');
    expect(interestTone('ex_pushup_archer', 3)).toBe('hard');
    expect(interestTone('ex_plank', 2)).toBe('medium');
  });
  it('familles « charge » : aucune couleur (3 étoiles = le meilleur choix, pas un danger)', async () => {
    const { interestTone } = await import('@/data/exerciseInterest');
    expect(interestTone('ex_hip_thrust', 3)).toBeNull();
    expect(interestTone('ex_glute_bridge', 1)).toBeNull();
  });
});
