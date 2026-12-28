// @vitest-environment happy-dom
// Un bilan « Rester fort » qui ne garde qu'une douleur ne compte nulle part.
import { describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useLogsStore } from '@/stores/logs';
import { supabase } from '@/lib/supabase';
import { countsAsActivity } from '@/lib/countedLog';
import { sessionXp } from '@/lib/athlete';
import { buildLog } from '@/lib/stayStrong';
import { STAY_STRONG_SESSIONS } from '@/data/stayStrong';

const squat = STAY_STRONG_SESSIONS.A.moves[0]!;
const at = new Date(2026, 11, 22, 10);
const end = new Date(2026, 11, 22, 10, 20);
const pain = buildLog('A', [{ move: squat, step: 0, pain: true }], [], at, end);
const real = buildLog('A', [{ move: squat, step: 0, feel: 'bien' }], [], at, end);
const row = (l: typeof pain) => ({ id: l.id, name: null, performed_at: l.ended_at, payload: l });

describe('une douleur seule n’est pas une séance', () => {
  it('le prédicat n’écarte que « Rester fort » sans exercice', () => {
    // Sans filtre, il rapporterait de l’XP.
    expect(sessionXp(pain)).toBeGreaterThan(0);
    expect(countsAsActivity(pain)).toBe(false);
    expect(countsAsActivity(real)).toBe(true);
    // La mobilité n’a jamais de série et compte.
    expect(countsAsActivity({ ...pain, program: undefined })).toBe(true);
  });

  it('les trois lectures du store l’écartent, « Rester fort » la garde', async () => {
    setActivePinia(createPinia());
    const data = [row(pain), row(real)];
    const answer = { data, error: null };
    const chain = {
      select: () => chain,
      order: () => chain,
      limit: () => chain,
      then: (ok: (v: typeof answer) => unknown) => ok(answer),
    };
    const spy = vi.spyOn(supabase, 'from').mockReturnValue(chain as never);
    const store = useLogsStore();
    expect((await store.fetchAll()).map((r) => r.id)).toEqual([real.id]);
    expect(store.every).toHaveLength(2);
    expect((await store.fetchRecent()).map((r) => r.id)).toEqual([real.id]);
    expect((await store.fetchHistory(5)).map((l) => l.id)).toEqual([real.id]);
    spy.mockRestore();
  });
});
