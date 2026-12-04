// @vitest-environment happy-dom
//
// 🎖️ « Faire avancer les quêtes » dans le planificateur (v1.383.0) : la passe pure (`planQuestTrips`),
// son croisement avec les VRAIES règles de quête (`questHitOf` / `recordQuest`) et le montage de
// la pastille avec le vrai composable.
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { computed, createApp, defineComponent, h, nextTick, ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';
import {
  planQuestTrips,
  type PlanDeps,
  type PlanUnit,
  type QuestSpec,
} from '@/lib/expeditionPlanner';
import { QUESTS, questHitOf, recordQuest } from '@/lib/vocation';
import type { PartyResult } from '@/lib/expedition';
import type { Adventurer } from '@/lib/adventurers';

vi.mock('quasar', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  useQuasar: () => ({ notify: () => undefined }),
}));

const src = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');

type T = { id: string; type: string; far: number };
const U = (id: string, power: number, origin = 'base', hero = false): PlanUnit => ({
  id,
  hero,
  origin,
  power,
});
/** Des lieux de plus en plus loin ; la chance monte de 20 points par membre. */
const deps = (over: Partial<PlanDeps<T>> = {}): PlanDeps<T> => ({
  fits: () => true,
  win: (_t, team) => 0.5 + 0.2 * team.length,
  tripMin: (t) => 2 * t.far,
  xp: () => 100,
  ...over,
});
const spec = (unitId: string, over: Partial<QuestSpec<T>> = {}): QuestSpec<T> => ({
  unitId,
  maxEscort: 2,
  matches: (t) => t.type === 'den',
  label: '🐾 Traqueur',
  ...over,
});
const run = (
  targets: T[],
  units: PlanUnit[],
  quests: QuestSpec<T>[],
  threshold = 0.85,
  d = deps(),
) => planQuestTrips(targets, units, quests, { threshold, deps: d });

describe('🎖️ planQuestTrips : le champion de la quête part en tête, sans le héros', () => {
  const targets: T[] = [
    { id: 'far', type: 'den', far: 90 },
    { id: 'near', type: 'den', far: 20 },
    { id: 'camp', type: 'camp', far: 5 },
  ];
  const units = [U('hero', 999, 'base', true), U('a', 10), U('b', 50), U('c', 30)];

  it('le champion est EN TÊTE, suivi du plus fort libre ; jamais le héros ; le plus proche qui compte', async () => {
    const r = await run(targets, units, [spec('a')]);
    expect(r).toHaveLength(1);
    expect(r[0]!.units.map((u) => u.id)).toEqual(['a', 'b']); // 0,5 + 0,4 = 0,9 ≥ 0,85
    expect(r[0]!.target.id).toBe('near'); // pas « camp » (ne compte pas), pas « far »
    expect(r[0]!.quest).toBe('🐾 Traqueur');
    expect(r[0]!.units.some((u) => u.hero)).toBe(false);
    expect(r[0]!.tripMin).toBe(40);
    expect(r[0]!.kit).toEqual([]);
  });

  it('seul quand ça passe déjà ; on n’ajoute personne de trop', async () => {
    const r = await run(targets, units, [spec('a')], 0.65);
    expect(r[0]!.units.map((u) => u.id)).toEqual(['a']);
  });

  it('⚠️ jamais une équipe plus grande que la quête n’en admet (elle ne compterait pas)', async () => {
    // Il faudrait 3 membres pour 0,95 : la quête n’en admet que 2 (lui + 1).
    expect(await run(targets, units, [spec('a', { maxEscort: 1 })], 0.95)).toEqual([]);
    expect(await run(targets, units, [spec('a', { maxEscort: 2 })], 0.95)).toHaveLength(1);
  });

  it('ses compagnons viennent du MÊME point de départ que lui', async () => {
    const mixed = [U('a', 10, 'fort'), U('b', 50, 'base'), U('c', 30, 'fort')];
    const r = await run(targets, mixed, [spec('a')]);
    expect(r[0]!.units.map((u) => u.id)).toEqual(['a', 'c']);
  });

  it('un champion ou un lieu ne sert qu’une fois ; chaque quête a son voyage', async () => {
    const r = await run(
      targets,
      [U('a', 10), U('b', 50), U('c', 30), U('d', 20)],
      [spec('a'), spec('d', { label: '🐾 Autre' })],
    );
    expect(r).toHaveLength(2);
    expect(new Set(r.map((t) => t.target.id)).size).toBe(2);
    const ids = r.flatMap((t) => t.units.map((u) => u.id));
    expect(new Set(ids).size).toBe(ids.length);
    // la 1ʳᵉ quête a pris le lieu le plus proche et le plus fort (b) ; la 2ᵉ, le lieu restant avec c
    expect(r.map((t) => t.target.id)).toEqual(['near', 'far']);
    expect(r.map((t) => t.units.map((u) => u.id))).toEqual([
      ['a', 'b'],
      ['d', 'c'],
    ]);
  });

  it('rien à proposer : aucun lieu qui compte, héros désigné, champion absent, aucune équipe qui passe', async () => {
    expect(await run([{ id: 'x', type: 'camp', far: 1 }], units, [spec('a')])).toEqual([]);
    expect(await run(targets, units, [spec('hero')])).toEqual([]);
    expect(await run(targets, units, [spec('zzz')])).toEqual([]);
    expect(await run(targets, units, [spec('a')], 0.85, deps({ win: () => 0.5 }))).toEqual([]);
  });

  it('`fits` refusé = pas de voyage ; « rien à combattre » (win nul) passe', async () => {
    expect(await run(targets, units, [spec('a')], 0.85, deps({ fits: () => false }))).toEqual([]);
    const r = await run(targets, units, [spec('a')], 0.99, deps({ win: () => null }));
    expect(r[0]!.win).toBe(1);
    expect(r[0]!.units.map((u) => u.id)).toEqual(['a']);
  });

  it('un calcul annulé s’arrête', async () => {
    const r = await planQuestTrips(targets, units, [spec('a')], {
      threshold: 0.85,
      deps: deps(),
      cancelled: () => true,
    });
    expect(r).toEqual([]);
  });
});

describe('🎖️ croisé avec les VRAIES règles de quête : le voyage proposé FAIT avancer la quête', () => {
  const adv = (id: string, championId: string): Adventurer =>
    ({
      id,
      name: id,
      seed: 1,
      path: [],
      level: 20,
      xp: 0,
      championId,
      copies: 1,
    }) as Adventurer;

  it('pour chaque lignée : l’ordre de l’équipe proposée fait compter la victoire du champion de tête', async () => {
    const CHAMP: Record<string, string> = {
      guerrier: 'roan',
      archer: 'sylve',
      mage: 'orsene',
      homme_armes: 'gorm',
      eclaireur: 'fila',
      caravanier: 'boulin',
    };
    for (const q of QUESTS) {
      const id = 'q-' + q.lineage;
      const target = { id: 't', type: q.types[0]!, far: 10 };
      const [trip] = await planQuestTrips(
        [target],
        [U(id, 10), U('x', 50), U('y', 40), U('z', 30)],
        [
          {
            unitId: id,
            maxEscort: q.maxEscort,
            matches: (t) => q.types.includes(t.type as never),
            label: q.label,
          },
        ],
        { threshold: 0.7, deps: deps() },
      ).then((r) => r);
      expect(trip, q.id).toBeDefined();
      const escort = trip!.units.map((u) => u.id);
      expect(escort[0]).toBe(id);
      const party = {
        win: true,
        faction: q.faction ?? 'bandits',
        late: false,
        convoy: false,
        defense: false,
        foes: 2,
        hero: false,
        escort,
      } as unknown as PartyResult;
      const head = adv(id, CHAMP[q.lineage]!);
      const after = recordQuest(head, questHitOf(party, target.type as never));
      expect(after.quest?.[q.id], q.id).toBe(1);
    }
  });
});

describe('🎖️ la pastille « Quêtes » : le vrai composable et le vrai composant', () => {
  async function mount(act: (host: HTMLElement) => Promise<void>) {
    localStorage.clear();
    const { useExpeditionPlanner } = await import('@/composables/useExpeditionPlanner');
    const { default: ExpeditionPlanner } = await import('@/components/ExpeditionPlanner.vue');
    const pinia = createPinia();
    setActivePinia(pinia);
    const R = <V>(v: V) => computed(() => v);
    let planner!: ReturnType<typeof useExpeditionPlanner>;
    const Host = defineComponent({
      setup() {
        planner = useExpeditionPlanner({
          targets: ref([]),
          freeStable: ref([]),
          now: R(0),
          coarseNow: R(0),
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
        return () => h(ExpeditionPlanner, { planner, section: 'plan' });
      },
    });
    const app = createApp(Host);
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
    await act(host);
    app.unmount();
    if (err) throw err;
    return planner;
  }

  it('éteinte par défaut, se mémorise, dit ce qu’elle fait, entre dans les critères du 🚀', async () => {
    await mount(async (host) => {
      const btn = host.querySelector('[data-test="with-quests"]') as HTMLElement;
      expect(btn).not.toBeNull();
      expect(btn.getAttribute('aria-pressed')).toBe('false');
      expect(host.querySelector('[data-test="with-quests-note"]')).toBeNull();
      btn.click();
      await nextTick();
      expect(btn.getAttribute('aria-pressed')).toBe('true');
      expect(host.querySelector('[data-test="with-quests-note"]')!.textContent).toContain(
        'EN TÊTE',
      );
      expect(localStorage.getItem('muscu:planner:quests')).toBe('1');
    });
    localStorage.setItem('muscu:planner:quests', '1');
    const p = await mount(async () => undefined).then(() => null);
    expect(p).toBeNull();
  });

  it('câblage : la passe « quêtes » passe AVANT le plan, ses champions et ses lieux en sortent', () => {
    const c = src('src/composables/useExpeditionPlanner.ts');
    expect(c).toContain("ref(readStr(QUESTS_KEY) === '1')");
    expect(c).toContain('planQuestTrips(targets.value, units, specs');
    expect(c).toContain('units.filter((u) => !questers.has(u.id))');
    expect(c).toContain('!questTargets.has(t.id)');
    expect(c).toMatch(/withArmies,\s*withQuests,\s*allowedSupplies,?\s*\],\s*reset/);
    expect(c).toContain("withQuests.value ? 'quêtes' : ''");
    expect(src('src/components/ExpeditionPlanner.vue')).toContain('data-test="row-quest"');
  });
});
