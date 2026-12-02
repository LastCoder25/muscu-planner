// @vitest-environment happy-dom
//
// ⏱ Défi 360 « PAR GROUPE » : un exo en DURÉE a son chrono / minuteur, comme en mode « par exercice »
// (signalé : « sur les exercices par durée, j'ai perdu la fenêtre de minuteur et de chrono »).
// Le bloc par groupe ne proposait qu'un ＋ (saisie de reps) : le chrono n'y avait jamais été branché.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import ComboGroupBlock from '@/components/ComboGroupBlock.vue';
import ComboSetHistory from '@/components/ComboSetHistory.vue';
import { DEFAULT_HOLD_SETTINGS } from '@/lib/holdTimer';
import type { ComboChallenge, ComboLeg } from '@/lib/combo';

const D = '2099-01-05';
const leg = (id: string, slot: string, hold: boolean, done = 0): ComboLeg => ({
  slot,
  exercise_id: id,
  exercise_name: id,
  muscle_primary: slot === 'core' ? 'abdominaux' : 'biceps',
  rep_weight: 1,
  target: 0,
  count_mode: 'sets',
  hold,
  rep_min: hold ? 30 : 8,
  rep_max: hold ? 60 : 12,
  sets: Array.from({ length: done }, () => ({ date: D, reps: hold ? 40 : 10, weight: null })),
});
/** Gainage : deux tenues (planche, relevé tenu) et un exo en reps ; Biceps : un exo en reps. */
const combo = (done: Record<string, number> = {}, over: Partial<ComboChallenge> = {}) =>
  ({
    id: 'c1',
    name: 'Défi 360',
    start_date: D,
    duration_days: 7,
    status: 'active',
    config: {
      mode: 'group',
      groups: [
        { slot: 'core', target: 6 },
        { slot: 'biceps', target: 4 },
      ],
    },
    legs: [
      leg('plank', 'core', true, done.plank),
      leg('raise_held', 'core', true, done.raise_held),
      leg('crunch', 'core', false, done.crunch),
      leg('curl', 'biceps', false, done.curl),
    ],
    ...over,
  }) as ComboChallenge;

let stop: (() => void) | null = null;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-27T10:00:00Z'));
  localStorage.clear();
  // Chrono, départ immédiat : la tenue démarre au toucher.
  localStorage.setItem(
    'muscu:hold:settings',
    JSON.stringify({ ...DEFAULT_HOLD_SETTINGS, mode: 'chrono', prepSec: 0 }),
  );
});
afterEach(() => {
  stop?.();
  stop = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

async function mountBlock(c: ComboChallenge, props: Record<string, unknown> = {}) {
  const holds: { id: string; sec: number }[] = [];
  const adds: string[] = [];
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp({
    render: () =>
      h(ComboGroupBlock, {
        combo: c,
        editable: true,
        onHold: (l: ComboLeg, sec: number) => holds.push({ id: l.exercise_id, sec }),
        onAdd: (l: ComboLeg) => adds.push(l.exercise_id),
        ...props,
      }),
  });
  app.config.warnHandler = () => {};
  app.use(createPinia());
  app.mount(host);
  stop = () => app.unmount();
  await nextTick();
  const row = (id: string) => host.querySelector(`[data-test="n-${id}"]`)!.closest('.cgb-leg')!;
  const q = (id: string, t: string) =>
    row(id).querySelector(`[data-test="${t}"]`) as HTMLElement | null;
  return { host, holds, adds, row, q };
}

describe('⏱ bloc « par groupe » : le chrono d’un exo en durée', () => {
  it('un exo en durée a le chrono À LA PLACE du ＋ ; un exo en reps garde son ＋', async () => {
    const m = await mountBlock(combo());
    expect(m.q('plank', 'hold-open')).not.toBeNull();
    expect(m.q('plank', 'add-plank')).toBeNull();
    expect(m.q('crunch', 'add-crunch')).not.toBeNull();
    expect(m.q('crunch', 'hold-open')).toBeNull();
  });
  it('le chrono est la case carrée du ＋ (variante « square »)', async () => {
    const m = await mountBlock(combo());
    expect(m.q('plank', 'hold-open')!.classList.contains('square')).toBe(true);
  });
  it('le bouton du chrono est annoncé avec le nom de l’exo (aucun texte visible dans la case)', async () => {
    const m = await mountBlock(combo());
    expect(m.q('plank', 'hold-open')!.getAttribute('aria-label')).toBe('Tenue : plank');
  });
  it('terminé : la durée remonte avec CET exo seulement (plusieurs tenues dans le groupe)', async () => {
    const m = await mountBlock(combo());
    m.q('raise_held', 'hold-start')!.click();
    await nextTick();
    vi.advanceTimersByTime(20_000);
    await nextTick();
    m.q('raise_held', 'hold-stop')!.click();
    await nextTick();
    expect(m.holds).toEqual([]); // le chrono se contrôle avant d'enregistrer
    m.q('raise_held', 'hold-review-ok')!.click();
    await nextTick();
    expect(m.holds).toEqual([{ id: 'raise_held', sec: 20 }]);
    expect(m.adds).toEqual([]);
  });
  it('groupe bouclé : le même bouton grisé qu’un ＋, pas de chrono', async () => {
    const m = await mountBlock(combo({ plank: 3, crunch: 3 }));
    expect(m.q('raise_held', 'hold-open')).toBeNull();
    const add = m.q('raise_held', 'add-raise_held') as HTMLButtonElement;
    expect(add.disabled).toBe(true);
  });
  it('défi clos (non éditable) : ni chrono ni ＋', async () => {
    const m = await mountBlock(combo(), { editable: false });
    expect(m.q('plank', 'hold-open')).toBeNull();
    expect(m.q('plank', 'add-plank')).toBeNull();
  });
  it('la case du chrono a la taille du ＋ : les lignes restent alignées', async () => {
    const src = readFileSync('src/components/HoldTimerButton.vue', 'utf8');
    expect(src).toMatch(/&\.square\s*\{[^}]*width:\s*48px[^}]*height:\s*48px/);
  });
});

describe('＋ Saisir une durée à la main (fenêtre des séries)', () => {
  async function open(c: ComboChallenge, id: string) {
    const adds: string[] = [];
    const host = document.createElement('div');
    document.body.appendChild(host);
    const pinia = createPinia();
    setActivePinia(pinia);
    const app = createApp({
      render: () =>
        h(ComboSetHistory, {
          modelValue: true,
          leg: c.legs.find((l) => l.exercise_id === id)!,
          editable: true,
          combo: c,
          onAdd: (l: ComboLeg) => adds.push(l.exercise_id),
        }),
    });
    app.config.warnHandler = () => {};
    app.use(pinia);
    app.mount(host);
    stop = () => app.unmount();
    await nextTick();
    return { adds, btn: () => host.querySelector('[data-test="hist-add"]') as HTMLElement | null };
  }
  it('un exo en durée : le bouton propose la saisie, et émet l’exo', async () => {
    const m = await open(combo(), 'plank');
    expect(m.btn()).not.toBeNull();
    m.btn()!.click();
    expect(m.adds).toEqual(['plank']);
  });
  it('un exo en reps, un groupe bouclé, un mode « par exercice » : rien', async () => {
    expect((await open(combo(), 'crunch')).btn()).toBeNull();
    stop?.();
    expect((await open(combo({ plank: 3, crunch: 3 }), 'plank')).btn()).toBeNull();
    stop?.();
    expect((await open(combo({}, { config: {} }), 'plank')).btn()).toBeNull();
  });
});
