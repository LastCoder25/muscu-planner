// 🔢 Saisie d'une série : les pastilles de reps sont celles que le joueur fait le plus souvent.
import { describe, expect, it } from 'vitest';
import { repHabitPicks } from '@/lib/combo';

const h = (...reps: number[]) => reps.map((r) => ({ reps: r }));

describe('repHabitPicks', () => {
  it('les 3 valeurs les plus fréquentes, par ordre croissant (pompes : 10, 12, 15)', () => {
    expect(repHabitPicks(h(15, 12, 15, 10, 12, 15, 10, 12, 9, 20), 8, 12)).toEqual([10, 12, 15]);
  });
  it('à égalité, la plus récente gagne', () => {
    expect(repHabitPicks(h(8, 9, 10, 11), 8, 12)).toEqual([9, 10, 11]);
  });
  it('moins de 3 valeurs : complétées par la fourchette, sans doublon', () => {
    expect(repHabitPicks(h(15, 15, 12), 8, 12)).toEqual([8, 12, 15]);
  });
  it('aucun historique : la fourchette habituelle', () => {
    expect(repHabitPicks([], 8, 12)).toEqual([8, 9, 10, 11, 12]);
  });
  it('une durée : aucune pastille', () => {
    expect(repHabitPicks(h(40, 40), 30, 60, true)).toEqual([]);
  });
  it('ignore les reps nulles', () => {
    expect(repHabitPicks(h(0, 10, 10), 8, 12)).toEqual([8, 9, 10]);
  });
});
