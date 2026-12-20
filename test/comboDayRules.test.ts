// 🗓️ Règles du jour d'un Défi 360 : plafond par groupe (informatif), minimum par jour, rappel exigeant.
import { describe, expect, it } from 'vitest';
import type { ComboChallenge, ComboLeg } from '@/lib/combo';
import {
  comboDayCap,
  comboDayMin,
  dayMinMet,
  demandingReminderDue,
  groupDayCount,
  groupSetsOnDay,
} from '@/lib/comboDayRules';
import { comboDebrief } from '@/lib/comboDebrief';

const D1 = '2099-01-05';
const D2 = '2099-01-06';
const leg = (id: string, slot: string, dates: string[]): ComboLeg => ({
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
const combo = (config: Record<string, unknown>, legs: ComboLeg[]) =>
  ({
    id: 'c',
    name: 'Défi 360',
    start_date: D1,
    duration_days: 7,
    status: 'active',
    config: { mode: 'group', groups: [{ slot: 'triceps', target: 12 }], ...config },
    legs,
  }) as unknown as ComboChallenge;

describe('réglages absents = aucune règle (défis d’avant)', () => {
  it('ni plafond ni minimum, valeurs absurdes ignorées', () => {
    expect(comboDayCap(combo({}, []))).toBeNull();
    expect(comboDayMin(combo({}, []))).toBeNull();
    expect(comboDayCap(combo({ day_cap: 0 }, []))).toBeNull();
    expect(comboDayCap(combo({ day_cap: 99 }, []))).toBeNull();
    expect(comboDayCap(combo({ day_cap: 5 }, []))).toBe(5);
    expect(comboDayMin(combo({ day_min: 6 }, []))).toBe(6);
  });
});

describe('plafond par groupe et par jour (informatif)', () => {
  const l1 = leg('ext', 'triceps', [D1, D1, D1, D2]);
  const l2 = leg('dips', 'triceps', [D1]);
  const other = leg('curl', 'biceps', [D1, D1]);
  const c = combo({ day_cap: 5 }, [l1, l2, other]);
  it('compte les séries du GROUPE ce jour-là, tous exos confondus', () => {
    expect(groupSetsOnDay(c, 'triceps', D1)).toBe(4);
    expect(groupSetsOnDay(c, 'triceps', D2)).toBe(1);
    expect(groupSetsOnDay(c, 'biceps', D1)).toBe(2);
  });
  it('« Triceps 4/5 aujourd’hui », pas encore au-dessus', () => {
    const k = groupDayCount(c, l1, D1)!;
    expect(k.label).toBe('Triceps 4/5 aujourd’hui');
    expect(k.over).toBe(false);
  });
  it('au plafond : la prochaine série le dépasse (information)', () => {
    expect(groupDayCount(c, l1, D1, 1)!.over).toBe(true);
  });
  it('les séries déjà faites mais pas encore écrites comptent', () => {
    expect(groupDayCount(c, l1, D1, 1)!.done).toBe(5);
  });
  it('sans plafond : rien à afficher', () => {
    expect(groupDayCount(combo({}, [l1]), l1, D1)).toBeNull();
  });
});

describe('minimum par jour', () => {
  it('un jour atteint le minimum à égalité', () => {
    expect(dayMinMet(6, 6)).toBe(true);
    expect(dayMinMet(5, 6)).toBe(false);
    expect(dayMinMet(50, null)).toBe(false);
  });
  it('le bilan compte les jours au minimum', () => {
    const c = combo({ day_min: 3 }, [leg('ext', 'triceps', [D1, D1, D1, D2])]);
    const d = comboDebrief(c)!;
    expect(d.dayMin).toBe(3);
    expect(d.daysAtMin).toBe(1);
    expect(d.days[0]!.metMin).toBe(true);
    expect(d.days[1]!.metMin).toBe(false);
  });
  it('sans minimum : aucune pastille', () => {
    const d = comboDebrief(combo({}, [leg('ext', 'triceps', [D1])]))!;
    expect(d.dayMin).toBeNull();
    expect(d.daysAtMin).toBe(0);
  });
});

describe('rappel « exo exigeant »', () => {
  const ids = new Set(['dead']);
  it('avant la 1re série du jour seulement', () => {
    expect(demandingReminderDue(leg('dead', 'hinge', []), D1, ids, true)).toBe(true);
    expect(demandingReminderDue(leg('dead', 'hinge', [D2]), D1, ids, true)).toBe(true);
    expect(demandingReminderDue(leg('dead', 'hinge', [D1]), D1, ids, true)).toBe(false);
  });
  it('jamais si coupé, si l’exo n’est pas exigeant, ou si la séance en cours en a déjà fait', () => {
    expect(demandingReminderDue(leg('dead', 'hinge', []), D1, ids, false)).toBe(false);
    expect(demandingReminderDue(leg('curl', 'biceps', []), D1, ids, true)).toBe(false);
    expect(demandingReminderDue(leg('dead', 'hinge', []), D1, ids, true, 1)).toBe(false);
  });
});
