// @vitest-environment happy-dom
//
// ➕ Défi 360 « PAR GROUPE » : ajouter un exo au menu d'un groupe en cours de défi (signalé : « j'ai
// mis les pompes, je veux rajouter les pompes pieds surélevés »).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { addComboLeg, comboGoals, type ComboChallenge, type ComboLeg } from '@/lib/combo';
import ComboGroupBlock from '@/components/ComboGroupBlock.vue';
import ComboSwapSheet from '@/components/ComboSwapSheet.vue';
import { useComboStore } from '@/stores/combo';
import { useChallengesStore } from '@/stores/challenges';
import { useLibraryStore, type ExerciseRow } from '@/stores/library';

const D = '2099-01-05';
const leg = (id: string, slot: string, muscle: string, done = 0): ComboLeg => ({
  slot,
  exercise_id: id,
  exercise_name: id,
  muscle_primary: muscle,
  rep_weight: 1,
  target: 0,
  count_mode: 'sets',
  sets: Array.from({ length: done }, () => ({ date: D, reps: 10, weight: null })),
});
const combo = (done = 0, over: Partial<ComboChallenge> = {}) =>
  ({
    id: 'c1',
    name: 'Défi 360',
    start_date: D,
    duration_days: 7,
    status: 'active',
    config: { mode: 'group', groups: [{ slot: 'push', target: 6 }] },
    legs: [leg('ex_pushup', 'push', 'pectoraux', done)],
    ...over,
  }) as ComboChallenge;
const decline = {
  exercise_id: 'ex_pushup_decline',
  exercise_name: 'Pompes déclinées',
  muscle_primary: 'pectoraux',
  rep_weight: 1,
  time: false,
  assistable: true,
  rep_min: 8,
  rep_max: 12,
};

let stop: (() => void) | null = null;
afterEach(() => {
  stop?.();
  stop = null;
  document.body.innerHTML = '';
});

describe('➕ addComboLeg', () => {
  it('ajoute l’exo au groupe, sans toucher à l’objectif ni aux séries faites', () => {
    const c = combo(2);
    const legs = addComboLeg(c, 'push', decline);
    expect(legs.map((l) => l.exercise_id)).toEqual(['ex_pushup', 'ex_pushup_decline']);
    expect(c.legs).toHaveLength(1);
    const [g] = comboGoals({ ...c, legs });
    expect([g!.done, g!.target, g!.legs.length]).toEqual([2, 6, 2]);
  });
  it('refuse : déjà au menu, groupe absent, défi fini, mode « par exercice »', () => {
    const again = { ...decline, exercise_id: 'ex_pushup' };
    expect(() => addComboLeg(combo(), 'push', again)).toThrow('déjà');
    expect(() => addComboLeg(combo(), 'pull', decline)).toThrow('groupe');
    expect(() => addComboLeg(combo(0, { status: 'done' }), 'push', decline)).toThrow('cours');
    expect(() => addComboLeg(combo(0, { config: {} as never }), 'push', decline)).toThrow('groupe');
  });
});

async function mount(render: () => unknown, seed?: () => void) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const pinia = createPinia();
  setActivePinia(pinia);
  seed?.();
  const app = createApp({ render });
  app.config.warnHandler = () => {};
  app.use(pinia);
  app.mount(host);
  stop = () => app.unmount();
  await nextTick();
  return host;
}

describe('➕ bloc « par groupe »', () => {
  it('le bouton demande un ajout au groupe', async () => {
    const asked: string[] = [];
    const host = await mount(() =>
      h(ComboGroupBlock, {
        combo: combo(),
        editable: true,
        onAddExo: (s: string) => asked.push(s),
      }),
    );
    (host.querySelector('[data-test="more-push"]') as HTMLElement).click();
    expect(asked).toEqual(['push']);
  });
  it('absent sur un groupe bouclé', async () => {
    const host = await mount(() => h(ComboGroupBlock, { combo: combo(6), editable: true }));
    expect(host.querySelector('[data-test="more-push"]')).toBeNull();
  });
});

describe('➕ la feuille en mode ajout', () => {
  it('propose les exos du groupe absents du menu, et toucher l’ajoute', async () => {
    const added: unknown[] = [];
    const open = ref(false);
    const row = (id: string, name: string, muscle: string) =>
      ({
        id,
        name,
        muscle_primary: muscle,
        muscle_secondary: [],
        equipment_required: [],
        tags: [],
        unit: 'reps',
      }) as unknown as ExerciseRow;
    await mount(
      () =>
        h(ComboSwapSheet, {
          modelValue: open.value,
          comboId: 'c1',
          exerciseId: null,
          addSlot: 'push',
        }),
      () => {
        const store = useComboStore();
        store.list = [combo(1)] as never;
        store.addLeg = vi.fn(async (...a: unknown[]) => void added.push(a)) as never;
        useChallengesStore().list = [{ status: 'done', exercise_id: 'x' }] as never;
        useLibraryStore().fetchAll = () =>
          Promise.resolve([
            row('ex_pushup', 'Pompes', 'pectoraux'),
            row('ex_pushup_decline', 'Pompes déclinées', 'pectoraux'),
            row('ex_row', 'Rowing', 'dos'),
          ]);
      },
    );
    open.value = true;
    for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 20));
    const text = document.body.textContent ?? '';
    expect(text).toContain('Ajouter · ');
    expect(text).toContain('Pompes déclinées');
    expect(text).not.toContain('Rowing');
    const chip = [...document.body.querySelectorAll<HTMLElement>('button')].find((b) =>
      b.textContent?.includes('Pompes déclinées'),
    )!;
    chip.click();
    await nextTick();
    expect(added).toHaveLength(1);
    expect((added[0] as unknown[]).slice(0, 2)).toEqual(['c1', 'push']);
  });
});
