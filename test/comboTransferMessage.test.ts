// ⇄ Le message après une bascule d'exo dit CE QUI a bougé (signalé : « j'ai basculé deux séries,
// j'ai l'impression qu'elles ne se sont pas rajoutées » — seul l'objectif était passé, mais le
// message disait « Tes séries sont passées sur… »).
import { describe, expect, it } from 'vitest';
import {
  comboTransferMessage,
  comboTransferPlan,
  transferComboLeg,
  type ComboChallenge,
  type ComboLeg,
  type ComboTransferScope,
} from '@/lib/combo';

const D1 = '2099-01-05';
const leg = (id: string, done: number, over: Partial<ComboLeg> = {}): ComboLeg => ({
  slot: 'triceps',
  exercise_id: id,
  exercise_name: id,
  muscle_primary: 'triceps',
  rep_weight: 1,
  target: 5,
  count_mode: 'sets',
  sets: Array.from({ length: done }, () => ({ date: D1, reps: 10, weight: null })),
  ...over,
});
const message = (legs: ComboLeg[], scope: ComboTransferScope, amount?: number) => {
  const c: ComboChallenge = {
    id: 'c1',
    name: '360',
    start_date: D1,
    duration_days: 7,
    status: 'active',
    legs,
  };
  const to = { leg: legs[1]!.exercise_id };
  const plan = comboTransferPlan(c, legs[0]!.exercise_id, to, null, scope, amount);
  const after = transferComboLeg(c, legs[0]!.exercise_id, to, plan);
  return comboTransferMessage(after, to, plan, 'Poulie');
};

describe('⇄ comboTransferMessage', () => {
  it('bascule du reste : des séries À FAIRE, et l’avancement de la cible', () => {
    expect(message([leg('a', 3), leg('b', 4)], 'rest')).toBe(
      '⇄ 2 séries à faire ajoutées sur Poulie : 4/7.',
    );
  });
  it('une seule série : au singulier', () => {
    expect(message([leg('a', 3), leg('b', 4)], 'rest', 1)).toBe(
      '⇄ 1 série à faire ajoutée sur Poulie : 4/6.',
    );
  });
  it('compté en reps ou en durée : l’unité de la cible', () => {
    const reps = { count_mode: 'reps' as const, target: 50, rep_min: 10, rep_max: 10 };
    expect(message([leg('a', 3, reps), leg('b', 4, reps)], 'rest')).toBe(
      '⇄ 20 reps à faire ajoutées sur Poulie : 40/70.',
    );
    const time = { count_mode: 'time' as const, hold: true, target: 50, rep_min: 10, rep_max: 10 };
    expect(message([leg('a', 3, time), leg('b', 4, time)], 'rest')).toBe(
      '⇄ 20 secondes à faire ajoutées sur Poulie : 40/70.',
    );
  });
  it('tout l’exo avec des séries faites : elles sont annoncées comme faites', () => {
    expect(message([leg('a', 3), leg('b', 4)], 'all')).toBe(
      '⇄ 3 séries faites passées sur Poulie : 7/10.',
    );
    expect(message([leg('a', 1), leg('b', 4)], 'all')).toBe(
      '⇄ 1 série faite passée sur Poulie : 5/10.',
    );
  });
  it('tout l’exo sans rien de fait : seul l’objectif passe, donc « à faire »', () => {
    expect(message([leg('a', 0), leg('b', 4)], 'all')).toBe(
      '⇄ 5 séries à faire ajoutées sur Poulie : 4/10.',
    );
  });
});
