// 💡 Ma journée : la part du jour d'un Défi 360 « par groupe », répartie sur des exos précis.
import { describe, expect, it } from 'vitest';
import type { ComboChallenge, ComboLeg } from '@/lib/combo';
import { comboDayPlan } from '@/lib/comboDayPlan';

const D1 = '2099-01-05';
const D2 = '2099-01-06';
const D3 = '2099-01-07';
const leg = (id: string, slot: string, dates: string[] = []): ComboLeg => ({
  slot,
  exercise_id: id,
  exercise_name: id,
  muscle_primary: 'triceps',
  rep_weight: 1,
  target: 0,
  count_mode: 'sets',
  rep_min: 8,
  rep_max: 12,
  sets: dates.map((date) => ({ date, reps: 10, weight: null })),
});
const combo = (
  groups: { slot: string; target: number }[],
  legs: ComboLeg[],
  extra: Record<string, unknown> = {},
  status = 'active',
) =>
  ({
    id: 'c',
    name: 'Défi 360',
    start_date: D1,
    duration_days: 7,
    status,
    config: { mode: 'group', groups, ...extra },
    legs,
  }) as unknown as ComboChallenge;
const setsOf = (c: ComboChallenge, day: string, dem: string[] = []) =>
  Object.fromEntries(
    (comboDayPlan(c, day, new Set(dem))?.items ?? []).map((i) => [i.leg.exercise_id, i.sets]),
  );

describe('part du jour', () => {
  it('jour 1 : la tranche du jour, une série par exo', () => {
    const c = combo([{ slot: 'triceps', target: 14 }], [leg('a', 'triceps'), leg('b', 'triceps')]);
    expect(setsOf(c, D1)).toEqual({ a: 1, b: 1 });
    expect(comboDayPlan(c, D1)!.total).toBe(2);
  });
  it('jour 2 sans rien faire : le retard s’ajoute (4 séries), un tour de plus sur les exos', () => {
    const c = combo([{ slot: 'triceps', target: 14 }], [leg('a', 'triceps'), leg('b', 'triceps')]);
    expect(setsOf(c, D2)).toEqual({ a: 2, b: 2 });
  });
  it('le surplus de retard reste pour demain : 5 séries par groupe au plus', () => {
    const c = combo([{ slot: 'triceps', target: 70 }], [leg('a', 'triceps'), leg('b', 'triceps')]);
    expect(comboDayPlan(c, D1)!.total).toBe(5);
  });
  it('le plafond du jour du défi borne la part', () => {
    const c = combo([{ slot: 'triceps', target: 70 }], [leg('a', 'triceps')], { day_cap: 3 });
    expect(comboDayPlan(c, D1)!.total).toBe(3);
  });
  it('jamais plus que ce qu’il reste de l’objectif du groupe', () => {
    const c = combo([{ slot: 'triceps', target: 3 }], [leg('a', 'triceps', [D1, D1, D1])]);
    expect(comboDayPlan(c, D3)).toBeNull();
  });
});

describe('stabilité pendant la journée', () => {
  it('une série faite aujourd’hui ne fait pas fondre le plan : elle le coche', () => {
    const avant = combo([{ slot: 'triceps', target: 14 }], [leg('a', 'triceps'), leg('b', 'triceps')]);
    const apres = combo([{ slot: 'triceps', target: 14 }], [leg('a', 'triceps', [D2]), leg('b', 'triceps')]);
    expect(setsOf(apres, D2)).toEqual(setsOf(avant, D2));
    const p = comboDayPlan(apres, D2)!;
    expect(p.total).toBe(4);
    expect(p.done).toBe(1);
    expect(p.items.find((i) => i.leg.exercise_id === 'a')!.done).toBe(1);
  });
  it('les séries d’un exo hors plan comptent pour le groupe, plafonnées à la part', () => {
    const c = combo([{ slot: 'triceps', target: 14 }], [leg('a', 'triceps', [D1, D1, D1, D1]), leg('b', 'triceps')]);
    expect(comboDayPlan(c, D1)!.done).toBe(2);
  });
});

describe('répartition et ordre', () => {
  it('l’exo le moins travaillé passe d’abord (variété)', () => {
    const c = combo(
      [{ slot: 'triceps', target: 14 }],
      [leg('a', 'triceps', ['2098-12-01']), leg('b', 'triceps')],
    );
    expect(setsOf(c, D1)).toEqual({ b: 1 });
  });
  it('un exo exigeant passe en premier, même d’un groupe plus loin dans l’ordre', () => {
    const c = combo(
      [{ slot: 'biceps', target: 7 }, { slot: 'triceps', target: 7 }],
      [leg('curl', 'biceps'), leg('deadlift', 'triceps')],
    );
    expect(comboDayPlan(c, D1)!.items.map((i) => i.leg.exercise_id)).toEqual(['curl', 'deadlift']);
    expect(comboDayPlan(c, D1, new Set(['deadlift']))!.items.map((i) => i.leg.exercise_id)).toEqual([
      'deadlift',
      'curl',
    ]);
  });
});

describe('pas de plan', () => {
  const legs = [leg('a', 'triceps')];
  it('défi par exercice, pas commencé, terminé', () => {
    expect(comboDayPlan(combo([{ slot: 'triceps', target: 14 }], legs, { mode: 'exo' }), D1)).toBeNull();
    expect(comboDayPlan(combo([{ slot: 'triceps', target: 14 }], legs), '2098-12-31')).toBeNull();
    expect(comboDayPlan(combo([{ slot: 'triceps', target: 14 }], legs, {}, 'done'), D1)).toBeNull();
  });
});
