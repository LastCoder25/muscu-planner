import { describe, expect, it } from 'vitest';
import { archipelOn, ISLAND_OUTPOST_LEVEL } from '@/lib/archipelago';
import { ensureControls } from '@/lib/controlPoints';
import { advanceWorld, createMap, type ExpeditionMap } from '@/lib/expedition';
import { ensureIslandConquest } from '@/lib/islandConquest';
import { currentEvent, EVENT, resolveEvent, type EventKind } from '@/lib/mapEvents';

const NOW = Date.UTC(2026, 9, 2, 12);
const base = ensureIslandConquest(
  ensureControls(
    createMap(5, NOW, 70, ISLAND_OUTPOST_LEVEL, undefined, archipelOn(4)),
    NOW,
    70,
    ISLAND_OUTPOST_LEVEL,
  ),
  NOW,
  70,
);
const clock = { from: NOW - 1, charge: 2, fired: 3 };
const map: ExpeditionMap = {
  ...base,
  archipel: { ...base.archipel!, sorties: { warlord: clock, convoy: clock } },
};

/** Le premier instant où tombe un événement de ce genre. */
function when(kind: EventKind): number {
  for (let i = 0; i < 200; i++)
    if (currentEvent(map, NOW + i * EVENT.slotMs)?.kind === kind) return NOW + i * EVENT.slotMs;
  throw new Error('jamais : ' + kind);
}

describe('🎲 les événements à choix', () => {
  it('les quatre genres tombent, un par créneau, puis plus rien une fois joué', () => {
    for (const k of ['deserteurs', 'marchand', 'fete', 'treve'] as const) {
      const at = when(k);
      const e = currentEvent(map, at)!;
      expect(currentEvent(map, at + 1)!.kind).toBe(k);
      const out = resolveEvent(map, { potion: 40 }, e, 0, at)!;
      expect(currentEvent(out.map, at)).toBeNull();
      expect(currentEvent(out.map, at + EVENT.slotMs)).not.toBeNull();
      expect(resolveEvent(out.map, { potion: 40 }, e, 0, at)).toBeNull();
    }
  });
  it('joué, il ne revient pas après les ticks de la carte', () => {
    const at = when('deserteurs');
    const out = resolveEvent(map, {}, currentEvent(map, at)!, 1, at)!;
    const ticked = ensureIslandConquest(advanceWorld(out.map, at + 1000, 70, 3), at + 1000, 70);
    expect(currentEvent(ticked, at + 1000)).toBeNull();
  });
  it('refusé si l’événement a changé entre l’affichage et le choix', () => {
    const at = when('fete');
    const e = currentEvent(map, at)!;
    expect(resolveEvent(map, { potion: 40 }, { ...e, target: 'autre' }, 0, at)).toBeNull();
  });
  it('un camp déjà affaibli ne l’est pas une seconde fois', () => {
    const at = when('fete');
    let m = map;
    for (let i = 0; i < 200; i++) {
      const t = at + i * EVENT.slotMs;
      const e = currentEvent(m, t);
      if (e?.kind !== 'fete') continue;
      expect(m.pois.find((p) => p.id === e.target)!.control!.wear).toBeUndefined();
      m = resolveEvent(m, { potion: 40 }, e, 0, t)!.map;
    }
  });
  it('hors des îles à camps éteints, les déserteurs ne donnent pas de Sel', () => {
    const one: ExpeditionMap = { ...map, archipel: { ...map.archipel!, island: 1 } };
    for (let i = 0; i < 200; i++) {
      const t = NOW + i * EVENT.slotMs;
      const e = currentEvent(one, t);
      if (e?.kind !== 'deserteurs') continue;
      expect(resolveEvent(one, {}, e, 0, t)).toBeNull();
      expect(resolveEvent(one, { potion: 40 }, e, 0, t)!.stock.sel).toBeUndefined();
      return;
    }
    throw new Error('aucun déserteur');
  });
  it('la fête use la troupe du camp visé', () => {
    const at = when('fete');
    const e = currentEvent(map, at)!;
    const out = resolveEvent(map, { potion: 40 }, e, 0, at)!;
    expect(out.map.pois.find((p) => p.id === e.target)!.control!.wear!.share).toBeCloseTo(0.4);
    expect(out.stock.potion).toBe(36);
  });
  it('la trêve remet les horloges à zéro sans oublier les départs passés', () => {
    const at = when('treve');
    const out = resolveEvent(map, { potion: 40 }, currentEvent(map, at)!, 0, at)!;
    expect(out.map.archipel!.sorties!.convoy).toEqual({ from: at, charge: 0, fired: 3, last: at });
  });
  it('sans surplus, rien ne se passe ; aucun événement d’un créneau passé', () => {
    const at = when('marchand');
    const e = currentEvent(map, at)!;
    expect(resolveEvent(map, { potion: 3 }, e, 0, at)).toBeNull();
    expect(resolveEvent(map, { potion: 40 }, e, 0, at + EVENT.slotMs)).toBeNull();
  });
});

describe('🎁 les consommables gagnés sont rendus à l’écran', () => {
  it('le gain annoncé est exactement ce qui entre en réserve, hors coût', () => {
    for (const kind of ['deserteurs', 'marchand'] as const) {
      const at = when(kind);
      const e = currentEvent(map, at)!;
      for (const choice of [0, 1]) {
        const out = resolveEvent(map, { potion: 40 }, e, choice, at)!;
        const paid = e.choices[choice]!.cost;
        const expected: Record<string, number> = {};
        for (const [id, n] of Object.entries(out.stock) as [string, number][]) {
          const before = id === 'potion' ? 40 - paid : 0;
          if (n > before) expected[id] = n - before;
        }
        expect(out.gained).toEqual(expected);
        expect(Object.keys(out.gained).length).toBeGreaterThan(0);
      }
    }
  });
});
