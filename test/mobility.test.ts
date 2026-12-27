import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import {
  MOBILITY_MOVES,
  MOBILITY_SPORTS,
  mobilityPhotos,
  mobilityProfileOf,
  type MobilityKey,
} from '@/data/mobility';
import {
  MOBILITY_PER_WEEK,
  mobilityLog,
  mobilityPlan,
  mobilityProgress,
  newChallenge,
} from '@/lib/mobility';

const c = newChallenge('sportif', new Date(2026, 2, 16, 8));
/** Une séance le `day`-ième jour du défi (0 = le départ). */
const at = (day: number, hour = 9) =>
  mobilityLog(
    'sportif',
    'A',
    ['ankle'],
    new Date(2026, 2, 16 + day, hour),
    new Date(2026, 2, 16 + day, hour, 8),
  );
const progress = (days: number[], now: number) =>
  mobilityProgress(
    days.map((d) => at(d)),
    c,
    new Date(2026, 2, 16 + now, 20),
  );

describe('Défi mobilité : le contenu', () => {
  it('chaque programme a deux séances de 6 mouvements différents', () => {
    for (const s of Object.values(MOBILITY_SPORTS))
      for (const list of Object.values(s.sessions)) expect(new Set(list).size).toBe(6);
  });
  it('le programme doux ne demande jamais d’aller au sol', () => {
    for (const k of Object.values(MOBILITY_SPORTS.douceur.sessions).flat())
      expect(MOBILITY_MOVES[k].how.join(' '), k).not.toMatch(
        /au sol sur|allongé|couché|à genoux|à quatre pattes|assis au sol|un genou au sol|mains au sol/i,
      );
  });
  it('un défi lancé avec un nom de sport devient « sportif »', () => {
    for (const v of ['course', 'general', undefined]) expect(mobilityProfileOf(v)).toBe('sportif');
    expect(mobilityProfileOf('douceur')).toBe('douceur');
  });
  it('chaque mouvement sert, est expliqué et photographié', () => {
    const used = new Set(
      Object.values(MOBILITY_SPORTS).flatMap((s) => Object.values(s.sessions).flat()),
    );
    for (const k of Object.keys(MOBILITY_MOVES) as MobilityKey[]) {
      expect(used.has(k), k).toBe(true);
      expect(MOBILITY_MOVES[k].how.length, k).toBeGreaterThanOrEqual(3);
      for (const src of mobilityPhotos(k)) expect(existsSync('public' + src), src).toBe(true);
    }
  });
  it('les deux côtés passent au minuteur', () => {
    expect(mobilityPlan(false).map((p) => p.sec)).toEqual([10, 30]);
    expect(mobilityPlan(true).map((p) => p.sec)).toEqual([10, 30, 10, 30]);
  });
});

describe('Défi mobilité : l’avancée', () => {
  it('la semaine compte au plus 3 séances', () => {
    expect(progress([0, 1, 2, 3], 3).done).toBe(MOBILITY_PER_WEEK);
  });
  it('dure 7 jours, même au passage à l’heure d’été', () => {
    const summer = newChallenge('sportif', new Date(2026, 2, 27, 8));
    const p = (d: number) => mobilityProgress([], summer, new Date(2026, 2, 27 + d, 20));
    expect(p(0)).toMatchObject({ daysLeft: 7, over: false });
    expect(p(6)).toMatchObject({ daysLeft: 1, over: false });
    expect(p(7)).toMatchObject({ daysLeft: 0, over: true });
  });
  it('les séances d’avant le défi ou d’après ne comptent pas', () => {
    expect(progress([-1, 7], 6).done).toBe(0);
  });
  it('A puis B en alternance, d’une semaine à l’autre aussi', () => {
    expect(progress([], 0).next).toBe('A');
    expect(progress([0], 1).next).toBe('B');
    expect(progress([0, 2], 3).next).toBe('A');
    expect(progress([-5], 0).next).toBe('B');
  });
  it('le bilan ne porte aucune série et sa durée est bornée', () => {
    const l = mobilityLog(
      'sportif',
      'B',
      ['twist'],
      new Date(2026, 2, 16, 9),
      new Date(2026, 2, 16, 14),
    );
    expect(l).toMatchObject({ discipline: 'mobilite', exercises: [], duration_min: 15 });
  });
});

describe('Défi mobilité : recommencer le même jour', () => {
  it('la séance faite avant le nouveau départ ne compte pas', () => {
    const again = newChallenge('sportif', new Date(2026, 2, 16, 12));
    const p = mobilityProgress([at(0, 9)], again, new Date(2026, 2, 16, 13));
    expect(p).toMatchObject({ done: 0, today: false, next: 'B' });
  });
});
