// @vitest-environment happy-dom
// ⚡ Labyrinthe en série : ni carte ni modale, les runs se résolvent d'un trait, puis le bilan.
import { describe, it, expect, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';
import ExpeditionPage from '@/pages/ExpeditionPage.vue';
import { useCharacterStore } from '@/stores/character';
import { useAuthStore } from '@/stores/auth';
import { LABYRINTHS, labyClearId, labyKeyCost } from '@/data/labyrinths';

vi.mock('quasar', async (orig) => ({
  ...(await orig<typeof import('quasar')>()),
  useQuasar: () => ({ notify: () => undefined, dialog: () => ({ onOk: () => undefined }) }),
}));

const hero = vi.hoisted(() => ({ xp: 2000 }));
vi.mock('@/composables/useProgress', async () => {
  const { ref } = await import('vue');
  const n = () => ref(hero.xp);
  return {
    useProgress: () => ({
      ready: ref(true),
      powerXp: n(),
      enduranceXp: n(),
      agilityXp: n(),
      energyEarned: n(),
    }),
  };
});

describe('labyrinthe en série', () => {
  it.each([
    ['héros solide', 2000, 0],
    ['héros trop faible, sur le palier le plus profond', 0, LABYRINTHS.length - 1],
  ])('%s : 3 runs sans jamais montrer la carte, puis le bilan', async (_nom, xp, tier) => {
    hero.xp = xp;
    const laby = LABYRINTHS[tier]!;
    localStorage.clear();
    localStorage.setItem('muscu:laby:noanim', '0'); // même « avec animation », rien ne se joue
    const pinia = createPinia();
    setActivePinia(pinia);
    const char = useCharacterStore();
    const auth = useAuthStore();
    (auth as unknown as { user: unknown }).user = { id: 'u' };
    const cost = labyKeyCost(laby.id);
    (char as unknown as { row: unknown }).row = {
      pseudo: 'A',
      keys: cost * 3,
      gold: 0,
      inventory: [],
      equipped: {},
      talents: [],
      buildings: [{ id: 'b', typeId: 'labyrinth_gate', level: 1 }],
      cleared_dungeons: LABYRINTHS.slice(0, tier).map((l) => labyClearId(l.id)),
      laby_stats: {},
      set_pieces_seen: {},
      base: {},
      adventurers: [],
    };
    const app = createApp({ render: () => h(ExpeditionPage, { embedded: true }) });
    app.use(pinia);
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:all(.*)*', component: { render: () => null } }],
    });
    await router.replace('/');
    app.use(router);
    app.config.warnHandler = () => {};
    let err: unknown = null;
    app.config.errorHandler = (e) => (err = e);
    const host = document.createElement('div');
    app.mount(host);
    await nextTick();
    const page = (app._instance!.subTree.component as unknown as { setupState: Record<string, never> })
      .setupState as unknown as {
      startSeries: (l: unknown, n: number) => Promise<void>;
      seriesRecap: { done: number; total: number } | null;
      progress: unknown;
    };
    let mapSeen = false;
    const watch = setInterval(() => {
      if (host.querySelector('.map-wrap')) mapSeen = true;
    }, 1);
    await page.startSeries(laby, 3);
    await vi.waitFor(() => expect(page.seriesRecap).not.toBeNull(), { timeout: 4000 });
    await nextTick();
    clearInterval(watch);
    expect(err).toBeNull();
    expect(mapSeen).toBe(false);
    expect(host.querySelector('.map-wrap')).toBeNull();
    expect(page.seriesRecap).toMatchObject({ done: 3, total: 3 });
    expect((char as unknown as { row: { keys: number } }).row.keys).toBe(0);
    const recap = page.seriesRecap as unknown as { cleared: number; dead: number; loot: unknown[] };
    if (xp === 0) {
      expect(recap.cleared).toBe(0);
      if (recap.dead === 3) expect(recap.loot).toHaveLength(0);
    } else expect(recap.cleared).toBe(3);
    console.log('BILAN', xp, recap.cleared, recap.dead, recap.loot.length);
    app.unmount();
  });
});
