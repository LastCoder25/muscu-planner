import { describe, it, expect } from 'vitest';
import { feedWhen, friendCard, sortFriendCards, type FriendTraining } from '@/lib/friendFeed';
import type { Challenge } from '@/lib/challenges';
import type { ComboChallenge } from '@/lib/combo';

const NOW = '2026-09-10T12:00:00.000Z';
const TODAY = '2026-09-10';

function ch(o: Partial<Challenge> & { id: string }): Challenge {
  return {
    exercise_id: 'ex_pushup',
    exercise_name: '100 pompes',
    unit: 'reps',
    format: 'fixed',
    duration_days: 7,
    start_date: '2026-09-04',
    config: {},
    daily_targets: [20, 20, 20, 20, 20, 20, 20],
    progress: [],
    status: 'active',
    created_at: '2026-09-04T08:00:00.000Z',
    updated_at: '2026-09-09T18:00:00.000Z',
    ...o,
  } as unknown as Challenge;
}
function co(o: Partial<ComboChallenge> & { id: string }): ComboChallenge {
  return {
    name: 'Défi 360',
    start_date: '2026-09-04',
    duration_days: 7,
    status: 'active',
    legs: [
      { slot: 'push', exercise_id: 'ex', target: 10, count_mode: 'sets', sets: [], progress: [] },
    ],
    created_at: '2026-09-04T08:00:00.000Z',
    updated_at: '2026-09-09T18:00:00.000Z',
    ...o,
  } as unknown as ComboChallenge;
}
function friend(o: Partial<FriendTraining> = {}): FriendTraining {
  return { userId: 'u1', pseudo: 'Marie', challenges: [], combos: [], ...o };
}

describe('friendCard', () => {
  /** Un challenge dont les `days` premiers jours (sur 7) sont faits. */
  const pushed = (days: number) =>
    ch({
      id: 'p' + days,
      progress: Array.from({ length: days }, (_, i) => ({
        day: i,
        date: '2026-09-0' + (4 + i),
        target: 20,
        done: 20,
        elapsed_sec: 0,
        completed: true,
      })),
    });
  it('le Défi 360 en cours donne le pourcentage, même avec des challenges à côté', () => {
    const card = friendCard(friend({ challenges: [pushed(1)], combos: [co({ id: 'c' })] }), TODAY);
    expect([card.source, card.pct, card.challenges]).toEqual(['combo', 0, 1]);
  });
  it('sans 360 : la moyenne des challenges en cours, le « Découverte » exclu', () => {
    const open = ch({ id: 'o', format: 'open' });
    const card = friendCard(friend({ challenges: [pushed(6), pushed(0), open] }), TODAY);
    expect([card.source, card.pct, card.challenges]).toEqual(['challenges', 43, 3]);
  });
  it('rien en cours : pas de pourcentage, mais la dernière activité reste', () => {
    const card = friendCard(friend({ challenges: [ch({ id: 'd', status: 'done' })] }), TODAY);
    expect([card.source, card.pct, card.lastAt]).toEqual([null, null, '2026-09-09T18:00:00.000Z']);
  });
  it('un défi abandonné ne compte pas comme activité', () => {
    const card = friendCard(friend({ challenges: [ch({ id: 'a', status: 'abandoned' })] }), TODAY);
    expect(card.lastAt).toBeNull();
  });
  it('le 360 lu est le plus RÉCENT, quel que soit l’ordre reçu', () => {
    const old = co({
      id: 'old',
      created_at: '2026-09-04T07:00:00.000Z',
      legs: [
        {
          slot: 'push',
          exercise_id: 'ex',
          target: 1,
          count_mode: 'sets',
          sets: [{ date: TODAY, reps: 5 }],
        },
      ] as never,
      duration_days: 30,
    });
    const recent = co({ id: 'new', created_at: '2026-09-05T07:00:00.000Z' });
    expect(friendCard(friend({ combos: [old, recent] }), TODAY).pct).toBe(0);
  });
  it('un 360 bouclé reste à 100 % tant que sa période court, plus après', () => {
    const done = co({
      id: 'full',
      legs: [
        {
          slot: 'push',
          exercise_id: 'ex',
          target: 1,
          count_mode: 'sets',
          sets: [{ date: TODAY, reps: 5 }],
        },
      ] as never,
    });
    expect(friendCard(friend({ combos: [done] }), TODAY).pct).toBe(100);
    expect(friendCard(friend({ combos: [done] }), '2026-09-20').pct).toBeNull();
  });
  it('les amis récemment actifs d’abord, puis par pseudo', () => {
    const card = (pseudo: string, lastAt: string | null) =>
      ({ userId: pseudo, pseudo, pct: null, source: null, challenges: 0, lastAt }) as const;
    const sorted = sortFriendCards([
      card('Zoé', null),
      card('Ana', null),
      card('Bob', '2026-09-01T00:00:00Z'),
    ]);
    expect(sorted.map((c) => c.pseudo)).toEqual(['Bob', 'Ana', 'Zoé']);
  });
});

describe('feedWhen', () => {
  it('se lit d’un coup d’œil', () => {
    expect(feedWhen('2026-09-10T11:59:40.000Z', NOW)).toBe("à l'instant");
    expect(feedWhen('2026-09-10T11:30:00.000Z', NOW)).toBe('il y a 30 min');
    expect(feedWhen('2026-09-10T09:00:00.000Z', NOW)).toBe('il y a 3 h');
    expect(feedWhen('2026-09-09T09:00:00.000Z', NOW)).toBe('hier');
    expect(feedWhen('2026-09-06T09:00:00.000Z', NOW)).toBe('il y a 4 j');
  });
});
