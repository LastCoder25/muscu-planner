// ⌛ Un défi se clôt à son terme : ni affiché chez les amis, ni récompensé sans son total.
import { describe, it, expect } from 'vitest';
import {
  canResumeChallenge,
  challengeNextStatus,
  challengeXpBreakdown,
  evaluateAchievements,
  extendChallenge,
  isLapsedChallenge,
  type Challenge,
} from '../src/lib/challenges';
import { friendCard } from '../src/lib/friendFeed';

const D = (i: number) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
const day = (d: number, done: number) => ({
  day: d,
  date: D(d),
  target: 20,
  done,
  elapsed_sec: 0,
  completed: done >= 20,
});
const mk = (over: Partial<Challenge> = {}): Challenge =>
  ({
    id: 'x',
    exercise_id: 'ex_pushup',
    exercise_name: 'Pompes',
    unit: 'reps',
    format: 'fixed',
    duration_days: 7,
    start_date: D(0),
    config: { start: 20 },
    daily_targets: Array(7).fill(20),
    progress: [day(0, 20), day(1, 20)],
    status: 'active',
    ...over,
  }) as Challenge;
const lapsed = (over: Partial<Challenge> = {}) =>
  mk({ status: 'done', config: { start: 20, lapsed: true }, ...over });
const full = Array.from({ length: 7 }, (_, d) => day(d, 20));

describe('le terme', () => {
  it('le dernier jour reste en cours, le lendemain non', () => {
    expect(challengeNextStatus(mk(), D(6))).toBe('active');
    expect(challengeNextStatus(mk(), D(7))).toBe('done');
  });

  it('chez un ami, un défi périmé encore « actif » en base disparaît', () => {
    const row = { ...mk(), created_at: D(0), updated_at: D(1) };
    const f = { userId: 'u', pseudo: 'A', challenges: [row], combos: [] };
    expect(friendCard(f, D(6)).challenges).toBe(1);
    const after = friendCard(f, D(120));
    expect(after.challenges).toBe(0);
    expect(after.pct).toBeNull();
  });

  it('arrivé à terme sans son total : ni prime ni succès de complétion', () => {
    expect(isLapsedChallenge(lapsed())).toBe(true);
    expect(challengeXpBreakdown(lapsed()).bonus).toBe(0);
    expect(evaluateAchievements([lapsed()])).toEqual(evaluateAchievements([mk()]));
    // Abandonné ensuite : ce n'est plus « arrivé à terme ».
    expect(isLapsedChallenge(lapsed({ status: 'abandoned' }))).toBe(false);
    // Les jours rattrapés après coup atteignent le total : c'est une réussite.
    const caught = lapsed({ progress: full });
    expect(isLapsedChallenge(caught)).toBe(false);
    expect(challengeXpBreakdown(caught).bonus).toBeGreaterThan(0);
  });
});

describe('continuer après le terme', () => {
  it('proposé du lendemain au 7e jour, pas après, ni une fois refusé', () => {
    expect(canResumeChallenge(lapsed(), D(7))).toBe(true);
    expect(canResumeChallenge(lapsed(), D(13))).toBe(true);
    expect(canResumeChallenge(lapsed(), D(14))).toBe(false);
    expect(
      canResumeChallenge(lapsed({ config: { lapsed: true, resume_declined: true } }), D(7)),
    ).toBe(false);
    expect(canResumeChallenge(lapsed({ format: 'open' }), D(7))).toBe(false);
    expect(canResumeChallenge(lapsed({ progress: full }), D(7))).toBe(false);
  });

  it.each([7, 11])('les jours partent d’aujourd’hui (jour %i)', (today) => {
    const r = extendChallenge(lapsed(), 3, D(today));
    const next = mk({ ...r, status: 'active' });
    expect(r.duration_days).toBe(today + 3);
    expect(r.daily_targets.slice(7, today)).toEqual(Array(today - 7).fill(0));
    expect(r.daily_targets.slice(today)).toEqual([20, 20, 20]);
    expect(r.config.lapsed).toBeUndefined();
    expect(challengeNextStatus(next, D(today + 2))).toBe('active');
    expect(challengeNextStatus(next, D(today + 3))).toBe('done');
  });

  it('cumulé : le total ne grossit que des jours choisis', () => {
    const c = lapsed({
      format: 'cumulative',
      config: { total: 140, lapsed: true },
      daily_targets: Array(7).fill(0),
    });
    const r = extendChallenge(c, 7, D(10));
    expect(r.duration_days).toBe(17);
    expect(r.config.total).toBe(280);
    expect(r.daily_targets).toHaveLength(17);
  });
});
