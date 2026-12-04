// @vitest-environment happy-dom
//
// 🧩 Écran de création du Défi 360 : choix du mode, mode groupe de bout en bout, et répartition
// éditable (total du groupe fixe) en mode exo. Rendu CLIENT (pas de SSR : les `watch` y sont inertes).
// ⚠️ `quasar` est simulé : l'écran notifie après la création, et sans plugin `$q` est vide.
import { describe, it, expect, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';

vi.mock('quasar', () => ({ useQuasar: () => ({ notify: vi.fn(), dialog: vi.fn() }) }));

const ex = (id: string, name: string, muscle: string) => ({
  id,
  name,
  muscle_primary: muscle,
  muscle_secondary: [],
  equipment: [],
  equipment_required: [],
  difficulty: 1,
  unit: 'reps',
  tags: [],
  category: 'muscu',
  retired: false,
});
const LIB = [
  ex('bench', 'Développé couché', 'pectoraux'),
  ex('pushup', 'Pompes', 'pectoraux'),
  ex('row', 'Rowing', 'dos'),
  ex('pullup', 'Tractions', 'dos'),
];

async function run(
  act: (host: HTMLElement, created: { input: any }) => Promise<void>,
  seed: { combo?: unknown; query?: string; level?: string; lib?: unknown[] } = {},
): Promise<{ host: HTMLElement; created: { input: any }; err: unknown }> {
  localStorage.clear();
  const pinia = createPinia();
  setActivePinia(pinia);
  const { default: ComboNewPage } = await import('@/pages/ComboNewPage.vue');
  const { useAuthStore } = await import('@/stores/auth');
  const { useProfileStore } = await import('@/stores/profile');
  const { useLibraryStore } = await import('@/stores/library');
  const { useComboStore } = await import('@/stores/combo');
  const { useChallengesStore } = await import('@/stores/challenges');
  const { useLogsStore } = await import('@/stores/logs');
  (useAuthStore() as any).user = { id: 'me' };
  (useProfileStore() as any).profile = {
    experience: { level: seed.level ?? 'intermediaire' },
    objective: 'hypertrophie',
    available_equipment: [],
    sports: [],
    favorite_exercises: [],
  };
  (useLibraryStore() as any).fetchAll = async () => seed.lib ?? LIB;
  const created = { input: null as any };
  const cs = useComboStore() as any;
  cs.list = seed.combo ? [seed.combo] : [];
  cs.fetchMine = async () => [];
  cs.create = async (input: unknown) => {
    created.input = input;
    return { id: 'new' };
  };
  const ch = useChallengesStore() as any;
  ch.list = [];
  ch.fetchMine = async () => [];
  (useLogsStore() as any).fetchAll = async () => undefined;
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:all(.*)*', component: { render: () => null } }],
  });
  await router.replace('/' + (seed.query ?? ''));
  await router.isReady();
  const app = createApp({ render: () => h(ComboNewPage) });
  app.use(pinia);
  app.use(router);
  app.config.warnHandler = () => {};
  let err: unknown = null;
  app.config.errorHandler = (e) => (err = e);
  const host = document.createElement('div');
  app.mount(host);
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 5));
  await nextTick();
  await act(host, created);
  app.unmount();
  return { host, created, err };
}
const tick = async () => {
  await nextTick();
  await new Promise((r) => setTimeout(r, 5));
  await nextTick();
};
const click = async (host: HTMLElement, sel: string) => {
  const el = host.querySelector(sel) as HTMLElement | null;
  expect(el, sel).not.toBeNull();
  el!.click();
  await tick();
};
/** Du réglage jusqu'au récap : « Choisir mes exercices », puis « Suivant » à chaque groupe. */
async function toRecap(host: HTMLElement) {
  await click(host, '.foot-cta');
  for (let i = 0; i < 12 && !host.querySelector('.slot-card'); i++)
    await click(host, '.draft-foot q-btn');
}

import { comboProrata, comboWeeklySets } from '@/lib/combo';
import { comboKeyShare } from '@/lib/comboChest';

const titles = (h: HTMLElement) =>
  [...h.querySelectorAll('.set-title')].map((e) => e.textContent!.trim());
const tileSets = (h: HTMLElement) =>
  [...h.querySelectorAll('.obj-tile .obj-val b')].map((e) => Number(e.textContent));

describe('création du Défi 360 : la durée se choisit AVANT le volume', () => {
  it('« Départ et durée » précède « Volume d’entraînement », numéros 5 puis 6', async () => {
    const { host, err } = await run(async (h) => {
      const t = titles(h);
      expect(t.indexOf('Départ et durée')).toBeGreaterThan(-1);
      expect(t.indexOf('Départ et durée')).toBeLessThan(t.indexOf("Volume d'entraînement"));
      const nums = [...h.querySelectorAll('.set-card .set-num')].map((e) => e.textContent!.trim());
      expect(nums).toEqual(['1', '2', '3', '4', '5', '6']);
      // Le repère de volume suit le volume : il est dans la carte « Volume ».
      const volCard = [...h.querySelectorAll('.set-card')].find((c) =>
        c.textContent!.includes("Volume d'entraînement"),
      )!;
      expect(volCard.querySelector('.vol-advice-slot')).not.toBeNull();
    });
    expect(err).toBeNull();
    expect(host).toBeTruthy();
  });

  it('les tuiles de volume suivent la durée choisie, le rythme hebdo reste en petit', async () => {
    const { err } = await run(async (h) => {
      const week = (['light', 'moderate', 'intense'] as const).map((v) =>
        comboWeeklySets('intermediaire', v, true),
      );
      expect(tileSets(h)).toEqual(week); // 7 jours : inchangé
      expect(h.querySelector('.obj-week')).toBeNull();
      const tile3 = [...h.querySelectorAll('.dur-tile')].find((e) =>
        e.textContent!.includes('3 j'),
      ) as HTMLElement;
      tile3.click();
      await tick();
      expect(tileSets(h)).toEqual(week.map((w) => comboProrata(w, 3)));
      expect(tileSets(h).every((n) => n >= 1)).toBe(true);
      const weeks = [...h.querySelectorAll('.obj-week')].map((e) => e.textContent!.trim());
      expect(weeks).toEqual(week.map((w) => `≈ ${w}/sem.`));
    });
    expect(err).toBeNull();
  });
});

describe('🔑 la part de clé du défi s’affiche à la création', () => {
  const chip = (h: HTMLElement) => h.querySelector('[data-test="key-chip"]') as HTMLElement | null;
  const planned = (h: HTMLElement) =>
    Number(h.querySelector('.sum-chips .sum-chip b')!.textContent);
  const txt = (k: number) =>
    !k
      ? '0 clé'
      : k >= 0.995
        ? '1 clé'
        : `${(Math.round(k * 10) / 10).toString().replace('.', ',')} clé`;

  it('la pastille suit la règle du coffre, pour chaque durée, et dit le seuil quand elle est à 0', async () => {
    const seen: number[] = [];
    const { err } = await run(async (h) => {
      for (const d of [7, 5, 3]) {
        const tile = [...h.querySelectorAll('.dur-tile')].find((e) =>
          e.textContent!.includes(`${d} j`),
        ) as HTMLElement;
        tile.click();
        await tick();
        const c = chip(h)!;
        expect(c, `${d} j`).not.toBeNull();
        const k = comboKeyShare(planned(h), d);
        seen.push(k);
        expect(c.textContent!.replace(/\s+/g, ' ').trim(), `${d} j`).toBe(`🔑 ${txt(k)}`);
        if (!k) expect(c.getAttribute('title')).toContain(`${Math.ceil((76 * d) / 7)} séries`);
        else expect(c.getAttribute('title')).toContain('cumulent');
        expect(c.className.includes('dim')).toBe(!k);
      }
    });
    expect(err).toBeNull();
  });
});
