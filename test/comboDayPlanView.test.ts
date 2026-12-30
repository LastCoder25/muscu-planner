// @vitest-environment happy-dom
// Signalé : « si je fais des séries hors liste, elle doit me reproposer seulement ce qu'il reste ».
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia } from 'pinia';
import ComboDayPlan from '@/components/ComboDayPlan.vue';
import type { ComboChallenge, ComboLeg } from '@/lib/combo';

const slot = (_: unknown, { slots }: { slots: { default?: () => unknown } }) => slots.default?.();
const TODAY = '2099-01-05';
const leg = (id: string, sets = 0): ComboLeg =>
  ({
    slot: 'push',
    exercise_id: id,
    exercise_name: id,
    muscle_primary: 'chest',
    target: 0,
    count_mode: 'sets',
    sets: Array.from({ length: sets }, () => ({ date: TODAY, reps: 10, weight: null })),
  }) as unknown as ComboLeg;
const combo = (legs: ComboLeg[]) =>
  ({
    id: 'c',
    start_date: TODAY,
    duration_days: 7,
    status: 'active',
    config: { mode: 'group', groups: [{ slot: 'push', target: 28 }] },
    legs,
  }) as unknown as ComboChallenge;

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

async function show(legs: ComboLeg[]) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T12:00:00`));
  const app = createApp({ render: () => h(ComboDayPlan, { combo: combo(legs) }) });
  app
    .use(createPinia())
    .component('QDialog', slot as never)
    .component('QCard', slot as never)
    .component('QBtn', slot as never);
  const host = document.createElement('div');
  document.body.appendChild(host);
  app.mount(host);
  await nextTick();
  const text = (sel: string) =>
    (host.querySelector(sel)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const todo = () => [...host.querySelectorAll('.cdp-todo li')].map((li) => li.textContent!.replace(/\s+/g, ' ').trim());
  return { host, text, todo };
}

describe('ComboDayPlan : le reste d’abord', () => {
  it('2 séries hors liste : la tuile et la liste ne proposent plus que les 2 restantes', async () => {
    // Part du jour : 4 séries (a, b, c, d) ; e et f ne sont pas listés.
    const { text, todo } = await show(['a', 'b', 'c', 'd'].map((x) => leg(x)).concat(leg('e', 1), leg('f', 1)));
    expect(text('.cdp-sub')).toBe('Reste 2 séries · 2 faites aujourd’hui');
    expect(text('.cdp-hsub')).toBe('Reste 2 séries · 2 faites aujourd’hui');
    expect(todo()).toEqual(['a × 1', 'b × 1']);
  });
  it('les exos faits sortent de la liste, repliés à part et toujours touchables', async () => {
    const { host, todo } = await show([leg('a', 1), leg('b'), leg('c'), leg('d')]);
    expect(todo()).toEqual(['b × 1', 'c × 1', 'd × 1']);
    expect(host.querySelector('[data-test="dayplan-a"]')).toBeNull();
    host.querySelector<HTMLElement>('[data-test="dayplan-done"]')!.click();
    await nextTick();
    expect(host.querySelector('[data-test="dayplan-a"]')).not.toBeNull();
  });
  it('tout fait : journée bouclée', async () => {
    const { text, todo } = await show(['a', 'b', 'c', 'd'].map((x) => leg(x, 1)));
    expect(text('.cdp-sub')).toBe('Journée bouclée ✓ · 4 faites aujourd’hui');
    expect(todo()).toEqual([]);
  });
});
