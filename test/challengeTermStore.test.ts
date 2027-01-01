// ⌛ Le store : clôture au chargement, « continuer », « laisser clôturé » (base simulée).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';

const db = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }));

vi.mock('@/lib/supabase', () => {
  const from = () => {
    const filters: [string, unknown][] = [];
    let patch: Record<string, unknown> | null = null;
    const run = () => {
      const hit = db.rows.filter((r) => filters.every(([k, v]) => r[k] === v));
      if (patch) hit.forEach((r) => Object.assign(r, structuredClone(patch)));
      return { data: structuredClone(hit), error: null };
    };
    const q = {
      select: () => q,
      order: () => q,
      update: (p: Record<string, unknown>) => ((patch = p), q),
      eq: (k: string, v: unknown) => (filters.push([k, v]), q),
      then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
    };
    return q;
  };
  return { supabase: { from } };
});
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 'u' } }) }));

import { useChallengesStore } from '@/stores/challenges';
import { canResumeChallenge, logicalToday } from '@/lib/challenges';
import { addDaysUtcIso } from '@/lib/startDate';

const row = () => ({
  id: 'c1',
  user_id: 'u',
  exercise_id: 'ex_pushup',
  exercise_name: 'Pompes',
  muscle_primary: 'pectoraux',
  unit: 'reps',
  format: 'fixed',
  duration_days: 7,
  start_date: addDaysUtcIso(logicalToday(), -8),
  config: { start: 20 },
  daily_targets: Array(7).fill(20),
  progress: [],
  status: 'active',
});

describe('store des challenges à leur terme', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    db.rows = [row()];
  });

  it('clôt au chargement, puis « continuer » le garde en cours au chargement suivant', async () => {
    const store = useChallengesStore();
    await store.fetchMine();
    expect(db.rows[0]).toMatchObject({ status: 'done', config: { lapsed: true } });
    expect(canResumeChallenge(store.list[0]!, logicalToday())).toBe(true);
    await store.resume('c1', 3);
    expect(db.rows[0]!.status).toBe('active');
    expect(db.rows[0]!.duration_days).toBe(11);
    expect((db.rows[0]!.config as { lapsed?: boolean }).lapsed).toBeUndefined();
    await store.fetchMine();
    expect(store.list[0]!.status).toBe('active');
  });

  it('« laisser clôturé » retire l’offre', async () => {
    const store = useChallengesStore();
    await store.fetchMine();
    await store.declineResume('c1');
    await store.fetchMine();
    expect(store.list[0]!.status).toBe('done');
    expect(canResumeChallenge(store.list[0]!, logicalToday())).toBe(false);
  });
});
