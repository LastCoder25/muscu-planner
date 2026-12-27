import { describe, expect, it } from 'vitest';
import { archipelOn, ISLAND_OUTPOST_LEVEL } from '@/lib/archipelago';
import { ensureControls } from '@/lib/controlPoints';
import { createMap, type ExpeditionMap } from '@/lib/expedition';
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
      const out = resolveEvent(map, { potion: 40 }, e.slot, 0, at)!;
      expect(currentEvent(out.map, at)).toBeNull();
      expect(currentEvent(out.map, at + EVENT.slotMs)).not.toBeNull();
      expect(resolveEvent(out.map, { potion: 40 }, e.slot, 0, at)).toBeNull();
    }
  });
  it('la fête use la troupe du camp visé', () => {
    const at = when('fete');
    const e = currentEvent(map, at)!;
    const out = resolveEvent(map, { potion: 40 }, e.slot, 0, at)!;
    expect(out.map.pois.find((p) => p.id === e.target)!.control!.wear!.share).toBeCloseTo(0.4);
    expect(out.stock.potion).toBe(36);
  });
  it('la trêve remet les horloges à zéro sans oublier les départs passés', () => {
    const at = when('treve');
    const out = resolveEvent(map, { potion: 40 }, currentEvent(map, at)!.slot, 0, at)!;
    expect(out.map.archipel!.sorties!.convoy).toEqual({ from: at, charge: 0, fired: 3, last: at });
  });
  it('sans surplus, rien ne se passe ; aucun événement d’un créneau passé', () => {
    const at = when('marchand');
    const e = currentEvent(map, at)!;
    expect(resolveEvent(map, { potion: 3 }, e.slot, 0, at)).toBeNull();
    expect(resolveEvent(map, { potion: 40 }, e.slot, 0, at + EVENT.slotMs)).toBeNull();
  });
});
