// @vitest-environment happy-dom
//
// 🚀 Relance rapide de la carte : le VRAI composable, un calcul simulé. Un geste calcule ET envoie
// avec les derniers critères (mémorisés), une fois, sans toucher à la case « départ automatique ».
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computed, createApp, defineComponent, h, nextTick, ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';

const notify = vi.fn();
vi.mock('quasar', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  useQuasar: () => ({ notify }),
}));
afterEach(() => {
  vi.restoreAllMocks();
  notify.mockClear();
  trips = ['p1'];
});
/** Les lieux que le calcul simulé propose. */
let trips = ['p1'];
vi.mock('@/lib/expeditionPlanner', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  planInPasses: vi.fn(async () => ({
    trips: trips.map((id) => ({
      target: { id, type: 'mine', x: 1, y: 1, level: 1 },
      units: [{ id: '__hero', hero: true, origin: 'base', power: 10 }],
      win: 0.95,
      tripMin: 60,
      xp: 0,
      kit: [],
    })),
    tripModes: trips.map(() => 'events'),
    unreachable: [],
  })),
}));

async function setup(auto: boolean, keep = false) {
  if (!keep) localStorage.clear();
  if (auto) localStorage.setItem('muscu:planner:autolaunch', '1');
  const { useExpeditionPlanner } = await import('@/composables/useExpeditionPlanner');
  const { useCharacterStore } = await import('@/stores/character');
  const { useAuthStore } = await import('@/stores/auth');
  const pinia = createPinia();
  setActivePinia(pinia);
  const char = useCharacterStore();
  /** Chaque départ : le lot est-il ouvert, que montre l'écran, à quelle heure. */
  const seen: { grouped: boolean; listed: unknown; now: number }[] = [];
  let open = false;
  const sendParty = vi.fn(
    async (_u: string, poi: { id: string }, o: { now: number }): Promise<string | null> => {
      seen.push({ grouped: open, listed: planner.rows.value, now: o.now });
      return poi.id === refuse.id ? 'plus de place' : null;
    },
  );
  const refuse = { id: '' };
  const batches = { n: 0, fail: false };
  const fetchMine = vi.fn(async () => null);
  Object.assign(char as unknown as Record<string, unknown>, {
    sendParty,
    fetchMine,
    groupedWrites: async (run: () => Promise<void>) => {
      batches.n++;
      open = true;
      try {
        await run();
      } finally {
        open = false;
      }
      if (batches.fail) throw new Error('hors ligne');
    },
  });
  (useAuthStore() as unknown as { user: unknown }).user = { id: 'u1' };
  const R = <T>(v: T) => computed(() => v);
  let planner!: ReturnType<typeof useExpeditionPlanner>;
  const Host = defineComponent({
    setup() {
      planner = useExpeditionPlanner({
        targets: ref(trips.map((id) => ({ id, type: 'mine' }))) as never,
        freeStable: ref([]),
        now: R(0),
        coarseNow: R(0),
        heroLevel: R(1),
        progressionLevel: R(1),
        fighter: R({}) as never,
        heroHealIn: R(0),
        outpostBuilt: R(true),
        travelMult: R(1),
        roadCtx: R({}) as never,
        base: R(null),
        cap: R(8),
        settleDueSiege: async () => undefined,
      });
      return () => h('div');
    },
  });
  const app = createApp(Host);
  app.use(pinia);
  app.mount(document.createElement('div'));
  await nextTick();
  return { planner, sendParty, app, seen, refuse, batches, fetchMine };
}

const src = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');

describe('🚀 relance rapide du planificateur', { timeout: 60000 }, () => {
  it('un geste : le plan est calculé et part, sans relecture ; la case auto reste éteinte', async () => {
    const { planner, sendParty, app } = await setup(false);
    expect(planner.autoLaunch.value).toBe(false);
    await planner.quickRelaunch();
    expect(sendParty).toHaveBeenCalledTimes(1);
    expect(planner.rows.value).toBeNull();
    expect(planner.sentCount.value).toBe(1);
    expect(planner.autoLaunch.value).toBe(false); // un envoi unique, pas un réglage
    app.unmount();
  });

  it('le calcul normal (clic « Calculer ») ne part toujours pas tout seul', async () => {
    const { planner, sendParty, app } = await setup(false);
    await planner.compute();
    expect(sendParty).not.toHaveBeenCalled();
    expect(planner.rows.value).toHaveLength(1);
    app.unmount();
  });

  it('rien à proposer : on le dit, rien ne part', async () => {
    trips = [];
    const { planner, sendParty, app } = await setup(false);
    await planner.quickRelaunch();
    expect(sendParty).not.toHaveBeenCalled();
    expect(notify.mock.calls.map((c) => c[0].type)).toEqual(['info']);
    expect(notify.mock.calls[0]![0].message).toContain('Aucune expédition possible');
    app.unmount();
  });

  it('un départ refusé reste proposé (pas de message « rien à proposer »)', async () => {
    trips = ['p1', 'p2'];
    const { planner, app, refuse } = await setup(false);
    refuse.id = 'p2';
    await planner.quickRelaunch();
    expect(planner.rows.value?.map((r) => r.poi.id)).toEqual(['p2']);
    expect(notify.mock.calls.every((c) => c[0].type !== 'info')).toBe(true);
    app.unmount();
  });

  it('un calcul en cours : un second geste est ignoré', async () => {
    const { planInPasses } = await import('@/lib/expeditionPlanner');
    vi.mocked(planInPasses).mockClear();
    const { planner, sendParty, app } = await setup(false);
    const first = planner.quickRelaunch();
    await planner.quickRelaunch(); // même tick : `running` est déjà vrai
    await first;
    expect(sendParty).toHaveBeenCalledTimes(1);
    expect(planInPasses).toHaveBeenCalledTimes(1); // le second geste n'a pas relancé un calcul
    app.unmount();
  });

  it('la bulle dit les critères mémorisés, dans l’ordre des priorités', async () => {
    localStorage.setItem('muscu:planner:mode', 'events,rifts');
    localStorage.setItem('muscu:planner:threshold', '95');
    localStorage.setItem('muscu:planner:controls', '1');
    localStorage.setItem('muscu:planner:armies', '1');
    const { planner, app } = await setup(false, true);
    expect(planner.criteria.value).toBe(
      '95 % · Lieux → Failles · points ennemis · armées en marche',
    );
    app.unmount();
  });

  it('câblage : l’icône est épinglée en haut à droite et l’archipel lui laisse le coin', () => {
    const page = src('src/pages/ExpeditionMapPage.vue');
    expect(page).toContain('data-test="quick-plan"');
    expect(page).toContain('@click="planner.quickRelaunch()"');
    expect(page).toContain('inset v-on="archOn"');
    expect(page).toMatch(
      /\.quick-plan \{[^}]*top: 8px;[^}]*right: 8px;[^}]*width: 44px;[^}]*height: 44px;/,
    );
    const arch = src('src/components/ArchipelPanel.vue');
    expect(arch).toMatch(/\.arch\.inset \{[^}]*right: 60px;/);
    // Replié, la pastille ne recouvre pas la colonne « dispo » (≈ 72 px + 2 × 8 px) ; déplié, la
    // fiche passe par-dessus (on l'a ouverte exprès).
    expect(arch).toMatch(/\.arch\.inset \{[^}]*max-width: calc\(100% - 148px\);/);
    expect(arch).toMatch(/\.arch\.inset\.open \{[^}]*max-width: calc\(100% - 68px\);/);
  });

  it('le résumé « Pendant ton absence » n’existe plus : rien ne s’ouvre à l’arrivée sur la carte', () => {
    const page = src('src/pages/ExpeditionMapPage.vue');
    expect(page).not.toContain('AbsenceCard');
    expect(page).not.toContain("'absence'");
    expect(page).not.toContain('muscu:map:lastSeen');
  });
});
