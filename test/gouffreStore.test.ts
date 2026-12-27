// @vitest-environment happy-dom
//
// 🕳️ Le Gouffre dans le VRAI store : une écriture par geste, les étages réglés avant la relève,
// les pièces du coffre créditées une fois.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { gouffreChest, tickGouffre, withGouffre } from '@/lib/gouffre';
import { startCrossing } from '@/lib/crossing';
import { createMap } from '@/lib/expedition';
import { archipelOn } from '@/lib/archipelago';
import { refAdvGear, refChampionAdv } from '@/lib/caravan';
import { normalizeCharacterRow, type CharacterRow } from '@/lib/characterRow';
import { advTotalXp, type Adventurer } from '@/lib/adventurers';

const H = 3600_000;
const T0 = Date.UTC(2026, 11, 1, 8);
const base = globalThis.fetch;
let sent: Record<string, unknown>[] = [];

beforeEach(() => {
  vi.useFakeTimers({ now: T0, toFake: ['Date'] });
  sent = [];
  globalThis.fetch = vi.fn((_i: RequestInfo | URL, init?: RequestInit) => {
    if (init?.body) sent.push(JSON.parse(String(init.body)) as Record<string, unknown>);
    return Promise.resolve(
      new Response(JSON.stringify({ updated_at: '2026-01-01T00:00:00Z' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
  }) as typeof fetch;
});
afterEach(() => {
  vi.useRealTimers();
  globalThis.fetch = base;
});

async function setup(extra: object = {}) {
  const PANTHEON = { typeId: 'pantheon', level: 10, slot: 0, collectedAt: 0 };
  setActivePinia(createPinia());
  const { useCharacterStore } = await import('@/stores/character');
  const char = useCharacterStore();
  const advs = [0, 1, 2, 0, 1, 2].map((slot, i) => ({
    ...refChampionAdv(30, slot),
    id: `c${i}`,
  })) as Adventurer[];
  const map = tickGouffre(
    createMap(42, T0, 30, 3, undefined, archipelOn(3)),
    30,
    { advGear: [] },
    { now: T0, advs, hurtMs: 0, pantheonLevel: 40, heroLevel: 40 },
  ).map;
  (char as unknown as { row: unknown }).row = normalizeCharacterRow({
    user_id: 'u1',
    gold: 0,
    login_energy: 0,
    keys: 0,
    summon_stones: 0,
    mana: 0,
    gacha_tickets: 0,
    inventory: [],
    messages: [],
    buildings: [PANTHEON],
    adventurers: advs,
    adv_gear: { stock: refAdvGear(30) },
    expedition_map: map,
    ...extra,
  } as unknown as CharacterRow).row;
  const run = () => char.row!.expedition_map!.archipel!.gouffre!.run!;
  const advance = (now: number) => {
    vi.setSystemTime(now);
  };
  return { char, run, advance };
}

describe('🕳️ le Gouffre dans le store', { timeout: 60000 }, () => {
  it('envoyer : équipe, champions postés et trajet dans UNE écriture', async () => {
    const { char, run } = await setup();
    expect(await char.gouffreTeam('u1', [], ['c0', 'c1', 'c2'], T0)).toBeNull();
    expect(sent).toHaveLength(1);
    expect(Object.keys(sent[0]!).sort()).toEqual(
      expect.arrayContaining(['adventurers', 'expedition_map']),
    );
    expect(run().team.map((c) => c.id)).toEqual(['c0', 'c1', 'c2']);
    const a = char.row!.adventurers.find((x) => x.id === 'c0')!;
    expect(a.posted).toBe(run().id);
    expect(a.busyUntil).toBe(run().team[0]!.at);
    // Déjà pris : refusé, rien d'écrit.
    expect(await char.gouffreTeam('u1', ['c1'], ['c0'], T0)).toBeTruthy();
    expect(sent).toHaveLength(1);
  });

  it('un champion pris ailleurs est refusé, sans rien écrire', async () => {
    const { char, run } = await setup();
    const advs = char.row!.adventurers.map((a) =>
      a.id === 'c1' ? { ...a, busyUntil: T0 + H } : a,
    );
    (char as unknown as { row: unknown }).row = { ...char.row!, adventurers: advs };
    expect(await char.gouffreTeam('u1', [], ['c0', 'c1'], T0)).toContain('disponible');
    expect(run().team).toEqual([]);
    expect(sent).toHaveLength(0);
  });

  it('⚠️ la relève règle d’abord les étages écoulés, avec l’ancienne équipe', async () => {
    const { char, run, advance } = await setup();
    await char.gouffreTeam('u1', [], ['c0', 'c1', 'c2'], T0);
    const arrived = run().team[0]!.at;
    const now = arrived + 5 * H;
    advance(now);
    expect(await char.gouffreTeam('u1', ['c0', 'c1', 'c2'], ['c3', 'c4', 'c5'], now)).toBeNull();
    expect(run().floor).toBe(5);
    expect(run().wear.c0).toBeLessThan(1);
    expect(run().wear.c3).toBeUndefined();
    expect(run().team.map((c) => c.id)).toEqual(['c3', 'c4', 'c5']);
    // Le coffre de l'étage 5 part dans la même écriture.
    expect(sent).toHaveLength(2);
    expect(char.row!.messages.map((m) => m.id)).toEqual([`${run().id}_f5`]);
  });

  it('le tick règle app fermée : carte, champions et coffres ensemble', async () => {
    const { char, run, advance } = await setup();
    await char.gouffreTeam('u1', [], ['c0', 'c1', 'c2'], T0);
    const now = run().team[0]!.at + 5 * H;
    advance(now);
    await char.expeSyncMap('u1', now, 30);
    expect(run().floor).toBe(5);
    expect(sent).toHaveLength(2);
    expect(Object.keys(sent[1]!)).toEqual(expect.arrayContaining(['expedition_map', 'messages']));
  });

  it('🎁 le coffre se crédite UNE fois, sans aucune pièce de champion', async () => {
    const chest = gouffreChest({ id: 'gouffre_42_0', level: 30 }, 30, T0 - 1, 3);
    const { char } = await setup({ messages: [chest] });
    const stock = char.row!.adv_gear!.stock!.length;
    const runes = char.row!.runes.runes;
    expect(await char.expeClaim('u1', chest.id, T0)).toBeTruthy();
    expect(char.row!.adv_gear!.stock!).toHaveLength(stock);
    expect(char.row!.runes.runes).toBe(runes + 5);
    expect(char.row!.supplies.sel).toBe(2);
    expect(char.row!.gold).toBe(chest.gold);
    expect(await char.expeClaim('u1', chest.id, T0)).toBeNull();
    expect(char.row!.runes.runes).toBe(runes + 5);
  });

  it('⚠️ expiration : le tick libère les champions en base, XP comprise', async () => {
    const { char, run, advance } = await setup();
    await char.gouffreTeam('u1', [], ['c0', 'c1', 'c2'], T0);
    const before = char.row!.adventurers.map(advTotalXp);
    const now = run().expiresAt + H;
    advance(now);
    await char.expeSyncMap('u1', now, 30);
    expect(char.row!.expedition_map!.archipel!.gouffre!.run).toBeUndefined();
    const wrote = sent.at(-1)!.adventurers as Adventurer[];
    expect(wrote.map((a) => a.posted)).toEqual(Array(6).fill(undefined));
    expect(advTotalXp(wrote[0]!)).toBeGreaterThan(before[0]!);
    expect(advTotalXp(wrote[3]!)).toBe(before[3]!);
  });

  it('⚠️ chute : le tick écrit les champions libérés et blessés', async () => {
    const { char, run, advance } = await setup();
    await char.gouffreTeam('u1', [], ['c0', 'c1', 'c2'], T0);
    const map = char.row!.expedition_map!;
    (char as unknown as { row: unknown }).row = {
      ...char.row!,
      expedition_map: withGouffre(map, { ...run(), level: 95 }),
    };
    const now = run().team[0]!.at + H;
    advance(now);
    await char.expeSyncMap('u1', now, 30);
    expect(run().fell?.floor).toBe(1);
    expect(run().team).toEqual([]);
    const wrote = sent.at(-1)!.adventurers as Adventurer[];
    expect(wrote.every((a) => a.posted === undefined)).toBe(true);
    expect(wrote.some((a) => (a.hurtUntil ?? 0) > now)).toBe(true);
  });

  it('⛵ ⚠️ app fermée pendant la traversée : la descente s’arrête au débarquement', async () => {
    // Trois heures de camp, puis le héros prend la mer (2 h) et l'app reste fermée 40 h.
    const play = async (hours: number[]) => {
      const { char, run, advance } = await setup();
      await char.gouffreTeam('u1', [], ['c0', 'c1', 'c2'], T0);
      const sail = run().team[0]!.at + 3 * H;
      advance(sail);
      await char.expeSyncMap('u1', sail, 30);
      (char as unknown as { row: unknown }).row = {
        ...char.row!,
        expedition_map: startCrossing(char.row!.expedition_map!, 4, [], sail),
      };
      for (const h of hours) {
        advance(sail + h * H);
        for (let i = 0; i < 4; i++) await char.expeSyncMap('u1', sail + h * H, 30);
      }
      expect(char.row!.expedition_map!.archipel!.island).toBe(4);
      expect(char.row!.adventurers.every((a) => a.posted === undefined)).toBe(true);
      const { floor, wear, attempt, team } = run();
      const chests = char.row!.messages.filter((m) => m.id.startsWith('gouffre_')).map((m) => m.id);
      return { floor, wear, attempt, team, chests };
    };
    const once = await play([40]);
    expect(once).toEqual(await play(Array.from({ length: 80 }, (_, i) => (i + 1) / 2)));
    expect(once.floor).toBe(5);
  });

  it('rappeler : tous rentrent, le Gouffre reste', async () => {
    const { char, run, advance } = await setup();
    await char.gouffreTeam('u1', [], ['c0'], T0);
    const map = char.row!.expedition_map!;
    expect(withGouffre(map, run()).archipel!.gouffre!.run).toBe(run());
    advance(T0 + 1000);
    expect(await char.gouffreTeam('u1', ['c0'], [], T0 + 1000)).toBeNull();
    expect(run().team).toEqual([]);
    expect(char.row!.adventurers.every((a) => a.posted === undefined)).toBe(true);
  });
});
