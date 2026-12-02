// @vitest-environment happy-dom
//
// ✏️ Défi 360 « PAR GROUPE » : toute série se corrige ou se supprime depuis la fenêtre des séries de
// l'exo (signalé : « avec ce nouveau format d'affichage, je ne peux plus supprimer de série »). Il
// n'y avait que le ＋ (« Retirer la dernière »), grisé quand le groupe est bouclé, et plus rien sur
// un exo en durée dont le chrono a pris la place du ＋.
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import ComboSetHistory from '@/components/ComboSetHistory.vue';
import type { ComboChallenge, ComboLeg } from '@/lib/combo';

const D = '2099-01-05';
const leg = (id: string, hold: boolean, done: number): ComboLeg => ({
  slot: 'core',
  exercise_id: id,
  exercise_name: id,
  muscle_primary: 'abdominaux',
  rep_weight: 1,
  target: 0,
  count_mode: 'sets',
  hold,
  sets: Array.from({ length: done }, (_, i) => ({ date: D, reps: 10 + i, weight: null })),
});
const combo = (done = 3, over: Partial<ComboChallenge> = {}) =>
  ({
    id: 'c1',
    name: 'Défi 360',
    start_date: D,
    duration_days: 7,
    status: 'active',
    config: { mode: 'group', groups: [{ slot: 'core', target: 6 }] },
    legs: [leg('crunch', false, done), leg('plank', true, 2)],
    ...over,
  }) as ComboChallenge;

let stop: (() => void) | null = null;
afterEach(() => {
  stop?.();
  stop = null;
  document.body.innerHTML = '';
});
async function open(c: ComboChallenge, id: string, editable = true) {
  const edits: number[] = [];
  const host = document.createElement('div');
  document.body.appendChild(host);
  const pinia = createPinia();
  setActivePinia(pinia);
  const app = createApp({
    render: () =>
      h(ComboSetHistory, {
        modelValue: true,
        leg: c.legs.find((l) => l.exercise_id === id)!,
        editable,
        combo: c,
        onEdit: (i: number) => edits.push(i),
      }),
  });
  app.config.warnHandler = () => {};
  app.use(pinia);
  app.mount(host);
  stop = () => app.unmount();
  await nextTick();
  const rows = () => [...host.querySelectorAll('[data-test="hist-set-row"]')] as HTMLElement[];
  return { edits, rows, host };
}

describe('✏️ fenêtre des séries : corriger ou supprimer une série (mode par groupe)', () => {
  it('chaque série d’un exo en reps est touchable et émet SON index (la plus récente en tête)', async () => {
    const m = await open(combo(), 'crunch');
    expect(m.rows()).toHaveLength(3);
    m.rows()[0]!.click(); // la plus récente : index 2
    m.rows()[2]!.click(); // la plus ancienne : index 0
    expect(m.edits).toEqual([2, 0]);
  });
  it('touchable aussi quand le groupe est bouclé (le ＋ est alors grisé)', async () => {
    const m = await open(combo(4), 'crunch'); // 4 + 2 = 6 = objectif du groupe
    expect(m.rows()).toHaveLength(4);
  });
  it('les séries d’une tenue gardent leur éditeur (aucun doublon de lignes)', async () => {
    const m = await open(combo(), 'plank');
    expect(m.rows()).toHaveLength(0);
    expect(m.host.querySelectorAll('[data-test="hist-hold-row"]')).toHaveLength(2);
  });
  it('mode « par exercice », défi clos : rien n’est touchable', async () => {
    const exo = await open(combo(3, { config: {} }), 'crunch');
    expect(exo.rows()).toHaveLength(0);
    expect(exo.host.querySelector('[data-test="hist-hint"]')).toBeNull();
    stop?.();
    expect((await open(combo(3, { status: 'done' }), 'crunch', false)).rows()).toHaveLength(0);
  });
  it('un crayon signale les lignes touchables', async () => {
    const m = await open(combo(), 'crunch');
    expect(m.rows().every((r) => r.textContent!.includes('✏️'))).toBe(true);
    expect(m.host.querySelector('[data-test="hist-hint"]')!.textContent).toContain(
      'Touche une série',
    );
  });
});
