// @vitest-environment happy-dom
//
// 🪄⚔️ Armées en marche dans le planificateur : le VRAI composable, avec un calcul simulé qui
// laisse voir ce qu'il lui demande (cibles par mode, `fits`, `tripMin`). La pastille filtre les
// cibles, et le plan vise le RENDEZ-VOUS avec l'armée, pas le lieu où on l'a vue.
import { describe, expect, it, vi } from 'vitest';
import { computed, createApp, defineComponent, h, nextTick, ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { EXPE, warbandAt, type Poi } from '@/lib/expedition';
import { interceptLeg, partyLegMin } from '@/lib/party';

vi.mock('quasar', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  useQuasar: () => ({ notify: () => undefined }),
}));
// biome-ignore lint/suspicious/noExplicitAny: capture du dernier appel simulé
let captured: any = null;
vi.mock('@/lib/expeditionPlanner', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  planInPasses: vi.fn(async (_units: unknown, opts: unknown) => {
    captured = opts;
    return { trips: [], tripModes: [], unreachable: [] };
  }),
}));

const T0 = 1_700_000_000_000;
const H = 3600_000;
const army = (): Poi => ({
  id: 'r1_war',
  type: 'warband',
  level: 30,
  faction: 'betes',
  from: { x: EXPE.town.x + 60, y: EXPE.town.y - 20 },
  x: EXPE.town.x + 60,
  y: EXPE.town.y - 20,
  distNorm: 0.9,
  spawnedAt: T0,
  expiresAt: T0 + EXPE.lifespanMs.warband,
});
const camp = { id: 'c1', type: 'camp', level: 10, x: 10, y: 10, distNorm: 0.4 } as unknown as Poi;

async function setup(now: number, armies: boolean) {
  localStorage.clear();
  if (armies) localStorage.setItem('muscu:planner:mode', 'armies,events');
  const { useExpeditionPlanner } = await import('@/composables/useExpeditionPlanner');
  const pinia = createPinia();
  setActivePinia(pinia);
  const R = <T>(v: T) => computed(() => v);
  const seen = warbandAt(army(), now);
  let planner!: ReturnType<typeof useExpeditionPlanner>;
  const Host = defineComponent({
    setup() {
      planner = useExpeditionPlanner({
        targets: ref([camp, seen]) as never,
        freeStable: ref([]),
        now: R(now),
        coarseNow: R(now),
        heroLevel: R(1),
        progressionLevel: R(1),
        fighter: R({}) as never,
        heroHealIn: R(0),
        outpostBuilt: R(true),
        travelMult: R(1),
        roadCtx: R({ advGear: [] }) as never,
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
  return { planner, app, seen };
}
const heroUnit = { id: '__hero', hero: true, origin: 'base', power: 10 };

describe('🪄⚔️ planificateur : armées en marche', { timeout: 60000 }, () => {
  it('priorité absente (défaut) : l’armée n’est pas calculée, le camp l’est', async () => {
    const { planner, app } = await setup(T0 + 2 * H, false);
    expect(planner.modes.value).not.toContain('armies');
    await planner.compute();
    expect(captured.targetsOf('events').map((p: Poi) => p.id)).toEqual(['c1']);
    expect(captured.targetsOf('armies')).toEqual([]);
    app.unmount();
  });

  it('priorité choisie : l’armée n’a QUE sa passe, et la préférence se mémorise', async () => {
    const { planner, app } = await setup(T0 + 2 * H, true);
    await planner.compute();
    expect(captured.targetsOf('armies').map((p: Poi) => p.id)).toEqual(['r1_war']);
    expect(captured.targetsOf('events').map((p: Poi) => p.id)).toEqual(['c1']);
    planner.toggleMode('armies');
    await nextTick();
    expect(localStorage.getItem('muscu:planner:mode')).toBe('events');
    app.unmount();
  });

  it('ancienne pastille « En marche » allumée : devient la 1re priorité, une seule fois', async () => {
    localStorage.clear();
    localStorage.setItem('muscu:planner:armies', '1');
    localStorage.setItem('muscu:planner:controls', '1');
    localStorage.setItem('muscu:planner:mode', 'rifts');
    const { useExpeditionPlanner } = await import('@/composables/useExpeditionPlanner');
    setActivePinia(createPinia());
    const R = <T>(v: T) => computed(() => v);
    const p = useExpeditionPlanner({
      targets: ref([]) as never,
      freeStable: ref([]),
      now: R(T0),
      coarseNow: R(T0),
      heroLevel: R(1),
      progressionLevel: R(1),
      fighter: R({}) as never,
      heroHealIn: R(0),
      outpostBuilt: R(true),
      travelMult: R(1),
      roadCtx: R({ advGear: [] }) as never,
      base: R(null),
      cap: R(8),
      settleDueSiege: async () => undefined,
    });
    expect(p.modes.value).toEqual(['armies', 'controls', 'rifts']);
    expect(localStorage.getItem('muscu:planner:mode')).toBe('armies,controls,rifts');
    expect(localStorage.getItem('muscu:planner:armies')).toBe('0');
    expect(localStorage.getItem('muscu:planner:controls')).toBe('0');
  });

  it('⚠️ la durée annoncée est celle du RENDEZ-VOUS (interceptLeg), pas du lieu vu', async () => {
    const now = T0 + 2 * H;
    const { planner, app, seen } = await setup(now, true);
    await planner.compute();
    const legOf = (p: Poi) =>
      partyLegMin(p, [], { hero: true, travelMult: 1, gearSpeed: 0, supplies: [] });
    const meet = interceptLeg(seen, now, legOf).legMin;
    const naive = legOf(seen);
    expect(meet).toBeLessThan(naive); // le fixture est bien un cas où ça compte
    expect(captured.deps.tripMin(seen, [heroUnit], [])).toBe(2 * meet);
    // Un lieu immobile garde son aller-retour habituel.
    expect(captured.deps.tripMin(camp, [heroUnit], [])).toBe(2 * legOf(camp));
    app.unmount();
  });

  it('⚠️ une armée qu’on ne peut plus rejoindre à temps n’est pas proposée (comme au départ)', async () => {
    const now = T0 + 20 * H; // elle touche presque aux murs
    const { planner, app, seen } = await setup(now, true);
    await planner.compute();
    const late = { ...seen, expiresAt: now + 60_000 }; // arrive dans 1 min : injoignable
    expect(captured.deps.fits(late, [heroUnit])).toBe(false);
    expect(captured.deps.fits(camp, [heroUnit])).toBe(true);
    app.unmount();
  });
});
