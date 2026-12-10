import { describe, it, expect } from 'vitest';
import { comboSetsLeft, comboSlices, type ComboChallenge, type ComboLeg } from '@/lib/combo';

const leg = (id: string, target: number, done: number, over: Partial<ComboLeg> = {}): ComboLeg => ({
  slot: 'push',
  exercise_id: id,
  exercise_name: id,
  rep_weight: 1,
  target,
  sets: Array.from({ length: done }, () => ({ date: '2026-12-01', reps: 10 })),
  ...over,
});
const combo = (legs: ComboLeg[], days = 5): ComboChallenge => ({
  id: 'c',
  name: '360',
  start_date: '2026-12-01',
  duration_days: days,
  status: 'active',
  legs,
});
const lefts = (c: ComboChallenge) => comboSlices(c).map((s) => (s.full ? '✓' : s.left));
const sum = (c: ComboChallenge) => comboSlices(c).reduce((a, s) => a + s.left, 0);

describe('🔢 les séries restantes dans chaque carré de la barre du 360', () => {
  it('rien de fait : le total est réparti à parts égales', () => {
    expect(lefts(combo([leg('a', 10, 0), leg('b', 10, 0)]))).toEqual([4, 4, 4, 4, 4]);
  });

  it('un carré rempli porte ✓, le carré entamé seulement sa part vide', () => {
    // 6 séries sur 20 = 30 % : 1er carré plein, 2e à moitié.
    expect(lefts(combo([leg('a', 10, 3), leg('b', 10, 3)]))).toEqual(['✓', 2, 4, 4, 4]);
  });

  it('la somme des carrés vaut toujours les séries restantes', () => {
    for (let a = 0; a <= 9; a++)
      for (let b = 0; b <= 7; b++)
        for (const days of [3, 5, 7]) {
          const c = combo([leg('a', 9, a), leg('b', 7, b)], days);
          expect(sum(c)).toBe(16 - a - b);
          expect(comboSlices(c)).toHaveLength(days);
        }
  });

  it('un carré pas tout à fait plein n’affiche jamais 0', () => {
    // 74,5 % : le 4e carré n'a qu'un quart de vide, sa part des 2 séries restantes arrondit à 0.
    const s = comboSlices(combo([leg('a', 2, 1), leg('b', 100, 99)]));
    expect(s[3]).toEqual({ full: false, left: 1 });
  });

  it('défi bouclé : que des ✓', () => {
    expect(lefts(combo([leg('a', 4, 4)], 3))).toEqual(['✓', '✓', '✓']);
  });

  it('défi d’un seul jour : tout le reste dans l’unique carré', () => {
    expect(lefts(combo([leg('a', 8, 3)], 1))).toEqual([5]);
  });

  it('des séries en trop sur un exo ne retirent rien aux autres', () => {
    expect(comboSetsLeft(combo([leg('a', 3, 6), leg('b', 5, 1)]))).toBe(4);
  });

  it('un objectif en reps ou en durée est converti en séries', () => {
    // Fourchette 8-12 : une série = 10 reps → 45 reps restantes = 5 séries.
    const reps = leg('r', 55, 0, {
      count_mode: 'reps',
      rep_min: 8,
      rep_max: 12,
      sets: [{ date: '2026-12-01', reps: 10 }],
    });
    // 120 s, 45 tenues : 75 s restantes = 3 bulles de 30 s.
    const time = leg('t', 120, 0, { count_mode: 'time', sets: [{ date: '2026-12-01', reps: 45 }] });
    expect(comboSetsLeft(combo([reps]))).toBe(5);
    expect(comboSetsLeft(combo([time]))).toBe(3);
  });

  it('mode « par groupe » : les séries du groupe, quel que soit l’exo', () => {
    const c = combo([leg('a', 0, 2), leg('b', 0, 1)]);
    c.config = { mode: 'group', groups: [{ slot: 'push', target: 10 }] };
    expect(comboSetsLeft(c)).toBe(7);
  });
});
