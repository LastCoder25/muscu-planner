import { describe, expect, it } from 'vitest';
import {
  buildLog,
  dose,
  nextSession,
  shouldOffer,
  stepFor,
  weekDone,
  type Feel,
} from '@/lib/stayStrong';
import { STAY_STRONG_SESSIONS, type SessionKey } from '@/data/stayStrong';
import { emptyProfileForm, formToProfile } from '@/lib/profileForm';
import type { Profile, SessionLog } from '@/lib/types';
import { existsSync } from 'node:fs';
import { exerciseImage } from '@/data/exerciseImages';

const squat = STAY_STRONG_SESSIONS.A.moves[0]!;
/** Une séance faite le jour donné (midi), squat à l'étape et au ressenti voulus. */
const done = (
  day: number,
  session: SessionKey = 'A',
  step = 0,
  feel: Feel = 'bien',
  logs: SessionLog[] = [],
) => {
  const at = new Date(2026, 11, day, 12);
  return buildLog(session, [{ move: squat, step, feel }], logs, at, at);
};

describe('Rester fort : la semaine et l’alternance', () => {
  it('compte depuis lundi, et seulement le programme', () => {
    // 2026-12-21 est un lundi.
    const logs = [done(20), done(21), done(24)];
    const other = { ...done(22), program: undefined };
    expect(weekDone([...logs, other], new Date(2026, 11, 27, 20))).toBe(2);
    expect(weekDone(logs, new Date(2026, 11, 28, 8))).toBe(0);
  });
  it('A puis B, puis A', () => {
    expect(nextSession([])).toBe('A');
    expect(nextSession([done(21, 'A')])).toBe('B');
    expect(nextSession([done(23, 'B'), done(21, 'A')])).toBe('A');
  });
});

describe('Rester fort : la progression', () => {
  it('facile monte d’un cran, dur descend, bien reste, borné à 0..2', () => {
    expect(stepFor([], 'squat')).toBe(0);
    expect(stepFor([done(21, 'A', 0, 'facile')], 'squat')).toBe(1);
    expect(stepFor([done(21, 'A', 1, 'bien')], 'squat')).toBe(1);
    expect(stepFor([done(21, 'A', 1, 'dur')], 'squat')).toBe(0);
    expect(stepFor([done(21, 'A', 0, 'dur')], 'squat')).toBe(0);
    expect(stepFor([done(21, 'A', 2, 'facile')], 'squat')).toBe(2);
  });
  it('lit la DERNIÈRE séance, quel que soit l’ordre reçu, même sans ce mouvement depuis', () => {
    const old = done(14, 'A', 0, 'facile');
    const recent = done(21, 'A', 1, 'facile');
    const without = buildLog('B', [], [], new Date(2026, 11, 23), new Date(2026, 11, 23));
    expect(stepFor([without, recent, old], 'squat')).toBe(2);
  });
  it('2 séries les deux premières séances, puis 3', () => {
    expect(dose(squat, []).sets).toBe(2);
    expect(dose(squat, [done(14), done(16)]).sets).toBe(3);
  });
});

describe('Rester fort : contenu et proposition', () => {
  it('chaque geste illustré a son image', () => {
    for (const s of Object.values(STAY_STRONG_SESSIONS))
      for (const m of s.moves) {
        if (m.noImage) continue;
        const src = exerciseImage(m.id);
        expect(src, m.id).toBeTruthy();
        expect(existsSync('public/' + src!.replace(/^\//, '')), m.id).toBe(true);
      }
  });
  it('proposé à partir de 60 ans', () => {
    expect(shouldOffer(1966, 2026)).toBe(true);
    expect(shouldOffer(1967, 2026)).toBe(false);
    expect(shouldOffer(undefined, 2026)).toBe(false);
  });
});

describe('enregistrer le profil ne perd pas les réglages que le formulaire ignore', () => {
  const base = {
    preferences: {
      units: 'lb',
      priority_muscles: ['dos'],
      stay_strong: { on: true, place: 'jardin' },
      vma: 14,
      court_equipment: ['mur'],
    },
  } as unknown as Profile;
  it('garde programme, VMA et matériel de tennis', () => {
    const p = formToProfile(emptyProfileForm(), base);
    expect(p.preferences).toMatchObject({
      stay_strong: { on: true, place: 'jardin' },
      vma: 14,
      court_equipment: ['mur'],
    });
  });
  it('ce que le formulaire possède reste le sien : priorités vidées, unité changée', () => {
    const p = formToProfile(emptyProfileForm(), base);
    expect(p.preferences?.priority_muscles).toBeUndefined();
    expect(p.preferences?.units).toBe('kg');
  });
});
