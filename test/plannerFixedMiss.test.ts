// @vitest-environment happy-dom
//
// 🔎 Une priorité « points ennemis » que personne n'atteint ne reste pas MUETTE (signalé : « j'ai
// lancé mes expéditions automatiquement et ça n'a pas attaqué le point fixe ennemi alors qu'il
// est en priorité 2 »). Le VRAI composable et le VRAI calcul : le point est écarté au seuil, et
// le planificateur dit pourquoi (meilleure chance de l'équipe la plus forte), au panneau et par
// une notification en départ automatique.
import { describe, expect, it, vi } from 'vitest';
import { computed, createApp, defineComponent, h, nextTick, ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createMap } from '@/lib/expedition';
import { controlIdOf, ensureControls } from '@/lib/controlPoints';
import { refChampionAdv } from '@/lib/caravan';

const notify = vi.fn();
vi.mock('quasar', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  useQuasar: () => ({ notify }),
}));

async function setup(champLevel: number, auto: boolean, size = 4) {
  localStorage.clear();
  localStorage.setItem('muscu:planner:mode', 'armies,controls');
  if (auto) localStorage.setItem('muscu:planner:autolaunch', '1');
  notify.mockClear();
  const { useExpeditionPlanner } = await import('@/composables/useExpeditionPlanner');
  const pinia = createPinia();
  setActivePinia(pinia);
  const map = ensureControls(createMap(42, 0, 30, 1), 0, 30, 100);
  const poi = {
    ...map.pois.find((p) => p.id === controlIdOf('mine'))!,
    level: 80,
  };
  poi.control = { ...poi.control!, size };
  const advs = [0, 1, 2].map((i) => ({ ...refChampionAdv(champLevel, i), id: `a${i}` }));
  const R = <T>(v: T) => computed(() => v);
  let planner!: ReturnType<typeof useExpeditionPlanner>;
  const Host = defineComponent({
    setup() {
      planner = useExpeditionPlanner({
        targets: ref([poi]) as never,
        freeStable: ref(advs) as never,
        now: R(1000),
        coarseNow: R(1000),
        heroLevel: R(30),
        progressionLevel: R(30),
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
  planner.withHero.value = false;
  await nextTick();
  return { planner, app };
}

describe('🔎 une priorité sans départ le dit', { timeout: 120000 }, () => {
  it('point hors de portée : proposé nulle part, mais expliqué avec la meilleure chance', async () => {
    const { planner, app } = await setup(10, false);
    await planner.compute();
    expect(planner.rows.value).toEqual([]);
    expect(planner.fixedMiss.value).toHaveLength(1);
    expect(planner.fixedMiss.value[0]!.text).toMatch(
      /niv\. 80\) : ta meilleure équipe n'a que \d+ %/,
    );
    // Un réglage changé efface la note (comme la proposition).
    planner.threshold.value = 50;
    await nextTick();
    expect(planner.fixedMiss.value).toEqual([]);
    app.unmount();
  });

  it('⚠️ départ automatique : une notification l’annonce (il n’y a pas de liste)', async () => {
    const { planner, app } = await setup(10, true);
    await planner.compute();
    const msgs = notify.mock.calls.map((c) => String((c[0] as { message: string }).message));
    expect(msgs.some((m) => m.includes('Priorité sans départ') && m.includes('niv. 80'))).toBe(
      true,
    );
    app.unmount();
  });

  it('point à portée : proposé, rien à expliquer', async () => {
    const { planner, app } = await setup(80, false, 1);
    await planner.compute();
    expect(planner.fixedMiss.value).toEqual([]);
    expect(planner.rows.value!.length).toBe(1);
    app.unmount();
  });
});
