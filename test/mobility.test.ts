import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { MOBILITY_MOVES, MOBILITY_SPORTS, mobilityPhotos, type MobilityKey } from '@/data/mobility';
import {
  MOBILITY_GOAL,
  mobilityLog,
  mobilityPlan,
  mobilityProgress,
  newChallenge,
} from '@/lib/mobility';

const c = newChallenge('course', new Date(2026, 2, 16, 8));
/** Une séance le `day`-ième jour du défi (0 = le départ). */
const at = (day: number, hour = 9) =>
  mobilityLog(
    'course',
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
  it('chaque sport a deux séances de 6 mouvements différents', () => {
    for (const s of Object.values(MOBILITY_SPORTS))
      for (const list of Object.values(s.sessions)) expect(new Set(list).size).toBe(6);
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
  it('une semaine compte au plus 3 séances', () => {
    const p = progress([0, 1, 2, 3, 4], 5);
    expect(p.done).toBe(3);
    expect(p.weeks).toEqual([3, 0, 0, 0]);
  });
  it('la semaine change le 7e jour, même au passage à l’heure d’été', () => {
    expect(progress([6, 7, 13, 14], 14).weeks).toEqual([1, 2, 1, 0]);
    expect(progress([], 14).week).toBe(2);
  });
  it('les séances d’avant le défi ou d’après ne comptent pas', () => {
    expect(progress([-1, 28], 27).done).toBe(0);
  });
  it('A puis B en alternance', () => {
    expect(progress([], 0).next).toBe('A');
    expect(progress([0], 1).next).toBe('B');
    expect(progress([0, 2], 3).next).toBe('A');
  });
  it('terminé à 12 séances ou après 28 jours', () => {
    const all = [0, 1, 2, 7, 8, 9, 14, 15, 16, 21, 22, 23];
    expect(progress(all, 23)).toMatchObject({ done: MOBILITY_GOAL, finished: true });
    expect(progress(all.slice(1), 23).finished).toBe(false);
    expect(progress([], 27).finished).toBe(false);
    expect(progress([], 28).finished).toBe(true);
  });
  it('le bilan ne porte aucune série et sa durée est bornée', () => {
    const l = mobilityLog(
      'tennis',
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
    const again = newChallenge('course', new Date(2026, 2, 16, 12));
    const p = mobilityProgress([at(0, 9)], again, new Date(2026, 2, 16, 13));
    expect(p).toMatchObject({ done: 0, today: false, next: 'A' });
  });
});
