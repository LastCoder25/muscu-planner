// @vitest-environment happy-dom
//
// 🗑 Retirer un exo d'un Défi 360 « par groupe » EN COURS (demandé : « si j'en ai rajouté un en
// trop par erreur, que je puisse le supprimer »).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import ComboSetHistory from '@/components/ComboSetHistory.vue';
import { useComboStore } from '@/stores/combo';
import {
  comboGoals,
  comboLegRemoveBlocker,
  comboLegRemoveReason,
  removeComboLeg,
  type ComboChallenge,
  type ComboLeg,
} from '@/lib/combo';

const db = vi.hoisted(() => ({
  writes: [] as { patch: Record<string, unknown>; id: unknown }[],
  fail: false,
  notify: [] as { type?: string }[],
}));
vi.mock('quasar', () => ({
  useQuasar: () => ({ notify: (n: { type?: string }) => db.notify.push(n) }),
}));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      update: (patch: Record<string, unknown>) => ({
        eq: (_: string, id: unknown) => {
          if (db.fail) return Promise.resolve({ error: new Error('réseau') });
          db.writes.push({ patch: JSON.parse(JSON.stringify(patch)), id });
          return Promise.resolve({ error: null });
        },
      }),
    }),
  },
}));

const D = '2099-01-05';
const leg = (id: string, slot: string, done = 0): ComboLeg => ({
  slot,
  exercise_id: id,
  exercise_name: id,
  muscle_primary: slot === 'push' ? 'pectoraux' : 'dos',
  rep_weight: 1,
  target: 0,
  count_mode: 'sets',
  sets: Array.from({ length: done }, () => ({ date: D, reps: 10, weight: null })),
});
/** Poussée : 3 exos au menu (6 séries) ; Tirage : 1 seul. */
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
        { slot: 'push', target: 6 },
        { slot: 'pull', target: 4 },
      ],
    },
    legs: [
      leg('dips', 'push', done.dips),
      leg('pompes', 'push', done.pompes),
      leg('couche', 'push', done.couche),
      leg('rowing', 'pull', done.rowing),
    ],
    ...over,
  }) as ComboChallenge;
const ids = (legs: readonly ComboLeg[]) => legs.map((l) => l.exercise_id);

describe('comboLegRemoveBlocker', () => {
  it('un exo sans série, dans un groupe qui en garde d’autres : retirable', () => {
    expect(comboLegRemoveBlocker(combo(), 'pompes')).toBeNull();
    expect(comboLegRemoveReason(combo(), 'pompes')).toBeNull();
  });
  it('défi terminé ou abandonné : refusé', () => {
    expect(comboLegRemoveBlocker(combo({}, { status: 'done' }), 'pompes')).toBe('notActive');
    expect(comboLegRemoveBlocker(combo({}, { status: 'abandoned' }), 'pompes')).toBe('notActive');
  });
  it('exo absent du défi : refusé', () => {
    expect(comboLegRemoveBlocker(combo(), 'inconnu')).toBe('noLeg');
  });
  it('mode « par exercice » (chaque exo porte son objectif) : refusé', () => {
    expect(comboLegRemoveBlocker(combo({}, { config: {} }), 'pompes')).toBe('notGroup');
  });
  it('dernier exo de son groupe : refusé, sinon l’objectif du groupe devient infaisable', () => {
    expect(comboLegRemoveBlocker(combo(), 'rowing')).toBe('lastInGroup');
    // Même avec des séries : retirer les séries n'y changerait rien, on le dit d'emblée.
    expect(comboLegRemoveBlocker(combo({ rowing: 1 }), 'rowing')).toBe('lastInGroup');
    expect(comboLegRemoveReason(combo(), 'rowing')).toContain('seul exercice');
  });
  it('un exo avec des séries : refusé, aucune série ne se perd en silence', () => {
    expect(comboLegRemoveBlocker(combo({ pompes: 2 }), 'pompes')).toBe('hasSets');
    expect(comboLegRemoveReason(combo({ pompes: 2 }), 'pompes')).toBe(
      'Pour le retirer, enlève d’abord ses 2 séries (＋, puis « Retirer la dernière »).',
    );
    expect(comboLegRemoveReason(combo({ pompes: 1 }), 'pompes')).toBe(
      'Pour le retirer, enlève d’abord sa série (＋, puis « Retirer la dernière »).',
    );
  });
  it('des séries sur un groupe bouclé : le ＋ est grisé, on ne renvoie pas vers lui', () => {
    const reason = comboLegRemoveReason(combo({ pompes: 6 }), 'pompes')!;
    expect(reason).not.toContain('＋');
    expect(reason).toBe(
      'Il reste au menu : ses 6 séries comptent dans l’objectif du groupe, déjà atteint.',
    );
  });
  it('un ancien format (`progress`) compte comme des séries faites', () => {
    const c = combo();
    c.legs[1] = { ...c.legs[1]!, sets: undefined, progress: [{ date: D, reps: 10 }] };
    expect(comboLegRemoveBlocker(c, 'pompes')).toBe('hasSets');
  });
});

describe('removeComboLeg', () => {
  it('retire CET exo seulement ; les objectifs des groupes ne bougent pas', () => {
    const c = combo({ dips: 2 });
    const legs = removeComboLeg(c, 'pompes');
    expect(ids(legs)).toEqual(['dips', 'couche', 'rowing']);
    expect(ids(c.legs)).toHaveLength(4); // pas de modification en place
    expect(comboGoals({ ...c, legs }).map((g) => [g.slot, g.done, g.target])).toEqual([
      ['push', 2, 6],
      ['pull', 0, 4],
    ]);
  });
  it('lève avec la raison quand c’est refusé', () => {
    expect(() => removeComboLeg(combo(), 'rowing')).toThrow('seul exercice');
    expect(() => removeComboLeg(combo({ dips: 1 }), 'dips')).toThrow('sa série');
  });
});

describe('store.removeLeg', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    db.writes.length = 0;
    db.fail = false;
  });
  const setup = (done: Record<string, number> = {}) => {
    const s = useComboStore();
    s.list = [combo(done)] as never;
    return s;
  };
  it('enregistre le défi sans l’exo et met la liste à jour', async () => {
    const s = setup();
    await s.removeLeg('c1', 'pompes');
    expect(db.writes).toHaveLength(1);
    expect(db.writes[0]!.id).toBe('c1');
    expect(ids(db.writes[0]!.patch.legs as ComboLeg[])).toEqual(['dips', 'couche', 'rowing']);
    expect('config' in db.writes[0]!.patch).toBe(false);
    expect(ids(s.list[0]!.legs)).toEqual(['dips', 'couche', 'rowing']);
  });
  it('refusé : rien n’est écrit', async () => {
    const s = setup({ pompes: 1 });
    await expect(s.removeLeg('c1', 'pompes')).rejects.toThrow('sa série');
    expect(db.writes).toHaveLength(0);
    expect(s.list[0]!.legs).toHaveLength(4);
  });
  it('écriture en échec : l’exo reste à l’écran', async () => {
    const s = setup();
    db.fail = true;
    await expect(s.removeLeg('c1', 'pompes')).rejects.toThrow('réseau');
    expect(s.list[0]!.legs).toHaveLength(4);
  });
});

describe('fenêtre des séries : « Retirer l’exercice »', () => {
  let stop: (() => void) | null = null;
  beforeEach(() => {
    db.writes.length = 0;
    db.notify.length = 0;
    db.fail = false;
  });
  afterEach(() => {
    stop?.();
    stop = null;
    document.body.innerHTML = '';
  });
  const settle = async () => {
    for (let i = 0; i < 5; i++) {
      await new Promise((r) => setTimeout(r, 0));
      await nextTick();
    }
  };
  async function open(c: ComboChallenge, id: string, withCombo = true) {
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = useComboStore();
    store.list = [c] as never;
    const closed: boolean[] = [];
    const el = document.createElement('div');
    document.body.appendChild(el);
    const app = createApp({
      render: () =>
        h(ComboSetHistory, {
          modelValue: true,
          leg: c.legs.find((l) => l.exercise_id === id)!,
          editable: true,
          combo: withCombo ? store.list[0]! : null,
          'onUpdate:modelValue': (v: boolean) => closed.push(v),
        }),
    });
    app.use(pinia);
    app.mount(el);
    stop = () => app.unmount();
    await settle();
    const q = (t: string) =>
      document.body.querySelector(`[data-test="${t}"]`) as HTMLElement | null;
    return { store, closed, q };
  }

  it('deux gestes : la demande, puis la confirmation qui retire et ferme', async () => {
    const t = await open(combo(), 'pompes');
    expect(t.q('hist-remove-confirm')).toBeNull();
    t.q('hist-remove')!.click();
    await settle();
    expect(db.writes).toHaveLength(0); // un seul toucher ne retire rien
    expect(document.body.textContent).toContain('ne pourras pas l’y remettre');
    t.q('hist-remove-confirm')!.click();
    await settle();
    expect(ids(t.store.list[0]!.legs)).toEqual(['dips', 'couche', 'rowing']);
    expect(t.closed).toContain(false);
    expect(db.notify.map((n) => n.type)).toEqual(['positive']);
  });
  it('« Garder » annule', async () => {
    const t = await open(combo(), 'pompes');
    t.q('hist-remove')!.click();
    await settle();
    t.q('hist-remove-cancel')!.click();
    await settle();
    expect(t.q('hist-remove-confirm')).toBeNull();
    expect(t.q('hist-remove')).not.toBeNull();
    expect(db.writes).toHaveLength(0);
  });
  it('refusé : la raison est écrite, pas de bouton', async () => {
    const t = await open(combo({ pompes: 2 }), 'pompes');
    expect(t.q('hist-remove')).toBeNull();
    expect(t.q('hist-remove-reason')!.textContent).toContain('ses 2 séries');
  });
  it('mode « par exercice », défi clos ou fenêtre sans défi : rien de neuf', async () => {
    for (const [c, withCombo] of [
      [combo({}, { config: {} }), true],
      [combo({}, { status: 'done' }), true],
      [combo(), false],
    ] as const) {
      const t = await open(c, 'pompes', withCombo);
      expect(t.q('hist-remove')).toBeNull();
      expect(t.q('hist-remove-reason')).toBeNull();
      stop?.();
      stop = null;
      document.body.innerHTML = '';
    }
  });
  it('écriture en échec : la fenêtre reste ouverte', async () => {
    const t = await open(combo(), 'pompes');
    db.fail = true;
    t.q('hist-remove')!.click();
    await settle();
    t.q('hist-remove-confirm')!.click();
    await settle();
    expect(t.closed).not.toContain(false);
    expect(db.notify.map((n) => n.type)).toEqual(['negative']);
    expect(t.store.list[0]!.legs).toHaveLength(4);
  });
});
