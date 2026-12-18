// @vitest-environment happy-dom
//
// 🗂️ Défi 360 « PAR GROUPE » : un groupe bouclé est REPLIÉ par défaut (et grisé), un toucher sur
// son en-tête le rouvre ; les groupes en cours restent ouverts.
import { afterEach, describe, expect, it } from 'vitest';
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
  return { body, toggle };
}

describe('🗂️ bloc « par groupe » : groupe bouclé replié', () => {
  it('un groupe bouclé est replié par défaut, un groupe en cours reste ouvert', async () => {
    const m = await mountBlock(combo({ crunch: 3 }));
    expect(m.toggle('core').getAttribute('aria-expanded')).toBe('false');
    expect(m.body('core').style.display).toBe('none');
    expect(m.toggle('biceps').getAttribute('aria-expanded')).toBe('true');
    expect(m.body('biceps').style.display).not.toBe('none');
  });
  it('un toucher sur l’en-tête rouvre le groupe bouclé, un second le referme', async () => {
    const m = await mountBlock(combo({ crunch: 3 }));
    m.toggle('core').click();
    await nextTick();
    expect(m.toggle('core').getAttribute('aria-expanded')).toBe('true');
    expect(m.body('core').style.display).not.toBe('none');
    m.toggle('core').click();
    await nextTick();
    expect(m.body('core').style.display).toBe('none');
  });
  it('on peut aussi replier un groupe en cours', async () => {
    const m = await mountBlock(combo({}));
    m.toggle('biceps').click();
    await nextTick();
    expect(m.body('biceps').style.display).toBe('none');
  });
});
