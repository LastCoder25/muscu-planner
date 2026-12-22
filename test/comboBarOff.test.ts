import { describe, expect, it } from 'vitest';
import { comboBar, NO_PACE, type ComboPace } from '../src/lib/combo';

const pace = (donePct: number, onTimePct: number, o: Partial<ComboPace> = {}): ComboPace => ({
  ...NO_PACE,
  donePct,
  onTimePct,
  latePct: Math.max(0, onTimePct - donePct),
  showMark: onTimePct > 0 && onTimePct < 100,
  ...o,
});
// 7 jours, le 3e (index 2) indisponible → 6 jours actifs.
const OFF = [false, false, true, false, false, false, false];

describe('frise du 360 avec jours indisponibles (v1.418.0)', () => {
  it('garde tous les jours : 6 traits pour 7 cases, une case rouge', () => {
    const b = comboBar(pace(0, 0, { days: 6, day: 0 }), OFF);
    expect(b.ticks).toHaveLength(6);
    expect(b.offCells).toHaveLength(1);
    expect(b.offCells[0]!.from).toBeCloseTo(200 / 7);
    expect(b.offCells[0]!.to).toBeCloseTo(300 / 7);
  });
  it('sans jour indisponible : la barre d’avant, aucune case rouge', () => {
    const b = comboBar(pace(40, 10, { days: 5, day: 2 }), [false, false, false, false, false]);
    expect(b.offCells).toEqual([]);
    expect(b.ticks).toHaveLength(4);
    expect(b.today).toEqual({ from: 20, to: 40 });
  });
  it('2 jours actifs faits sur 6 : le remplissage s’arrête avant la case rouge', () => {
    const b = comboBar(pace(100 / 3, 100 / 3, { days: 6, day: 2 }), OFF);
    expect(b.fill).toBeCloseTo(200 / 7);
  });
  it('3 jours actifs faits : le remplissage a traversé la case rouge', () => {
    const b = comboBar(pace(50, 50, { days: 6, day: 3 }), OFF);
    expect(b.fill).toBeCloseTo(400 / 7);
  });
  it('la tranche du jour saute la case rouge', () => {
    const b = comboBar(pace(0, 50, { days: 6, day: 3 }), OFF);
    expect(b.today!.from).toBeCloseTo(300 / 7);
    expect(b.today!.to).toBeCloseTo(400 / 7);
  });
  it('aujourd’hui indisponible : pas de tranche du jour', () => {
    expect(comboBar(pace(0, 33, { days: 6, day: 2 }), OFF, true).today).toBeNull();
  });
  it('défi fini : 100 % tout au bout', () => {
    expect(comboBar(pace(100, 100, { days: 6, day: 6 }), OFF).fill).toBe(100);
  });
});
