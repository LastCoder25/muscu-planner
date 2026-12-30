// @vitest-environment happy-dom
//
// 🗂️ Défi 360 « PAR GROUPE » : les groupes sont repliés par défaut, et chacun dit ses séries du jour.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia } from 'pinia';
import ComboGroupBlock from '@/components/ComboGroupBlock.vue';
import type { ComboChallenge, ComboLeg } from '@/lib/combo';

const D = '2099-01-05';
const leg = (id: string, slot: string, done = 0): ComboLeg => ({
  slot,
  exercise_id: id,
  exercise_name: id,
  muscle_primary: slot === 'core' ? 'abdominaux' : 'biceps',
  rep_weight: 1,
  target: 0,
  count_mode: 'sets',
  rep_min: 8,
  rep_max: 12,
  sets: Array.from({ length: done }, () => ({ date: D, reps: 10, weight: null })),
});
const combo = (done: Record<string, number>) =>
  ({
    id: 'c1',
    name: 'Défi 360',
    start_date: D,
    duration_days: 7,
    status: 'active',
    config: {
      mode: 'group',
      groups: [
        { slot: 'core', target: 3 },
        { slot: 'biceps', target: 4 },
      ],
    },
    legs: [leg('crunch', 'core', done.crunch), leg('curl', 'biceps', done.curl)],
  }) as ComboChallenge;

let stop: (() => void) | null = null;
afterEach(() => {
  stop?.();
  stop = null;
  document.body.innerHTML = '';
});

async function mountBlock(c: ComboChallenge) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp({ render: () => h(ComboGroupBlock, { combo: c, editable: true }) });
  app.config.warnHandler = () => {};
  app.use(createPinia());
  app.mount(host);
  stop = () => app.unmount();
  await nextTick();
  const body = (slot: string) => host.querySelector(`#cgb-body-${slot}`) as HTMLElement;
  const toggle = (slot: string) => host.querySelector(`[data-test="toggle-${slot}"]`) as HTMLElement;
  const today = (slot: string) =>
    host.querySelector(`[data-test="today-${slot}"]`)?.textContent?.trim() ?? null;
  return { body, toggle, today };
}

describe('🗂️ bloc « par groupe » : replié par défaut', () => {
  it('tous les groupes sont repliés, bouclés ou non', async () => {
    const m = await mountBlock(combo({ crunch: 3 }));
    for (const slot of ['core', 'biceps']) {
      expect(m.toggle(slot).getAttribute('aria-expanded')).toBe('false');
      expect(m.body(slot).style.display).toBe('none');
    }
  });
  it('un toucher sur l’en-tête ouvre le groupe, un second le referme', async () => {
    const m = await mountBlock(combo({}));
    m.toggle('biceps').click();
    await nextTick();
    expect(m.toggle('biceps').getAttribute('aria-expanded')).toBe('true');
    expect(m.body('biceps').style.display).not.toBe('none');
    m.toggle('biceps').click();
    await nextTick();
    expect(m.body('biceps').style.display).toBe('none');
  });
  it('chaque groupe porte ses séries du jour, ✓ une fois faites', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${D}T12:00:00`));
    try {
      // 7 séries sur 7 jours : 1 ce soir. Le gainage est fait, les biceps non.
      const m = await mountBlock(combo({ crunch: 1 }));
      expect(m.today('core')).toBe('✓ jour');
      expect(m.today('biceps')).toBeNull();
      const n = await mountBlock(combo({}));
      expect(n.today('biceps')).toBe('1 auj.');
    } finally {
      vi.useRealTimers();
    }
  });
});
