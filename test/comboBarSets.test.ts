// Signalé : « la tuile dit 19, la barre dit 2 d'hier + 15 ». La barre comptait en moyenne de
// pourcentages par groupe, la tuile en séries : elles comptent maintenant toutes deux en séries.
import { describe, expect, it } from 'vitest';
import {
  comboPace,
  comboSetsLeft,
  comboSlices,
  type ComboChallenge,
  type ComboLeg,
} from '@/lib/combo';
import { comboDayPlan } from '@/lib/comboDayPlan';

const D = (i: number) => `2099-01-0${4 + i}`; // D(1) = premier jour
const SLOTS = ['push', 'pull', 'squat', 'hinge', 'core', 'biceps', 'triceps', 'delts', 'calves'];
const TARGETS = [16, 15, 12, 12, 11, 11, 11, 5, 6]; // 99 séries, le défi signalé

const make = (done: number[], offDays: number[] = [], dayCap?: number) => {
  const legs = SLOTS.flatMap((slot, g) =>
    [0, 1, 2].map(
      (n) =>
        ({
          slot,
          exercise_id: slot + n,
          exercise_name: slot + n,
          muscle_primary: 'chest',
          target: 0,
          count_mode: 'sets',
          sets: Array.from({ length: n === 0 ? done[g]! : 0 }, () => ({
            date: D(1),
            reps: 10,
            weight: null,
          })),
        }) as unknown as ComboLeg,
    ),
  );
  return {
    id: 'c',
    start_date: D(1),
    duration_days: 7,
    status: 'active',
    config: {
      mode: 'group',
      groups: SLOTS.map((slot, i) => ({ slot, target: TARGETS[i] })),
      ...(offDays.length ? { off_days: offDays.map((i) => ({ date: D(i), mode: 'spread' })) } : {}),
      ...(dayCap ? { day_cap: dayCap } : {}),
    },
    legs,
  } as unknown as ComboChallenge;
};
/** Ce que la barre demande d'ici ce soir : ses cases jusqu'à aujourd'hui. */
const barDue = (c: ComboChallenge, today: string) =>
  comboSlices(c)
    .slice(0, comboPace(c, today).day)
    .reduce((a, s) => a + s.left, 0);

describe('la barre et « Ma journée » comptent pareil', () => {
  // 24 séries faites, dont les deux petits groupes (deltoïdes, mollets) en avance.
  const reel = make([3, 2, 2, 2, 3, 2, 2, 4, 4]);

  it('le défi signalé : 4 séries d’hier + 14 aujourd’hui, et la tuile dit 18', () => {
    expect(comboSlices(reel).map((s) => (s.full ? '✓' : s.left))).toEqual(['✓', 4, 14, 15, 14, 14, 14]);
    expect(comboDayPlan(reel, D(3))!.remaining).toBe(18);
    expect(barDue(reel, D(3))).toBe(18);
  });

  it('au hasard, jours indisponibles compris : même chiffre, et chaque série en retire une', () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let k = 0; k < 3000; k++) {
      const done = TARGETS.map((t) => rnd(rnd(2) ? t + 1 : 4));
      const off = rnd(3) ? [] : [5 + rnd(3)];
      const day = 1 + rnd(4);
      const c = make(done, off);
      const due = barDue(c, D(day));
      const p = comboDayPlan(c, D(day));
      // Plafond de 5 séries par groupe : la tuile peut alors demander moins que la barre.
      if ((p?.remaining ?? 0) !== due) {
        expect(
          p!.groups.every(
            (g) => g.need >= Math.min(5, TARGETS[SLOTS.indexOf(g.slot)]! - (day > 1 ? done[SLOTS.indexOf(g.slot)]! : 0)),
          ),
        ).toBe(true);
        expect(p!.remaining).toBeLessThan(due);
      }
      expect(comboSlices(c).reduce((a, s) => a + s.left, 0)).toBe(comboSetsLeft(c));
      const g = rnd(9);
      if (done[g]! >= TARGETS[g]!) continue;
      const after = [...done];
      after[g] = done[g]! + 1;
      expect(barDue(make(after, off), D(day))).toBe(Math.max(0, due - 1));
    }
  });
});
