import { describe, expect, it } from 'vitest';
import {
  buildLog,
  dose,
  nextSession,
  shouldOffer,
  stepFor,
  weekDone,
  type Feel,
  bothSides,
  holdPlan,
  timerAt,
  restNeeded,
  nextDayName,
  nextChange,
} from '@/lib/stayStrong';
import { STAY_STRONG_SESSIONS, type SessionKey } from '@/data/stayStrong';
import { STAY_STRONG_GUIDE, gestureFor } from '@/data/stayStrongGuide';
import { stayStrongPose } from '@/data/stayStrongPoses';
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

describe('lecture pour le public visé', () => {
  it('« de chaque côté » suit l’étape, pas seulement le mouvement', () => {
    const m = STAY_STRONG_SESSIONS.B.moves.find((x) => x.key === 'bridge')!;
    expect(bothSides(m, m.steps.maison[0])).toBe(false);
    expect(bothSides(m, m.steps.maison[2])).toBe(true);
    const b = STAY_STRONG_SESSIONS.A.moves.find((x) => x.key === 'balance')!;
    expect(bothSides(b, b.steps.jardin[0])).toBe(false);
  });

  it('ne dit ce qui change que quand l’étape change', () => {
    const move = STAY_STRONG_SESSIONS.A.moves[0]!;
    const r = (step: number, feel: 'facile' | 'bien' | 'dur') =>
      nextChange({ move, step, feel }, 'maison');
    expect(r(0, 'facile')).toEqual({ up: true, label: move.steps.maison[1] });
    expect(r(1, 'dur')).toEqual({ up: false, label: move.steps.maison[0] });
    expect(r(2, 'facile')).toBeNull();
    expect(r(0, 'dur')).toBeNull();
    expect(r(1, 'bien')).toBeNull();
  });

  it('minuteur : le temps de se placer, 30 secondes, puis l’autre côté', () => {
    expect(timerAt(holdPlan(false), 0)).toEqual({ index: 0, left: 10 });
    expect(timerAt(holdPlan(false), 10)).toEqual({ index: 1, left: 30 });
    expect(timerAt(holdPlan(false), 40)).toBeNull();
    expect(timerAt(holdPlan(true), 45)).toEqual({ index: 2, left: 5 });
    expect(timerAt(holdPlan(true), 79)).toEqual({ index: 3, left: 1 });
    expect(timerAt(holdPlan(true), 80)).toBeNull();
  });

  it('un jour de repos entre deux séances, et on dit à partir de quand', () => {
    const log = (at: Date) =>
      ({
        ended_at: at.toISOString(),
        program: { id: 'rester_fort', session: 'A', moves: {} },
      }) as never;
    const mon = new Date(2026, 11, 28, 10); // lundi
    expect(restNeeded([], mon)).toBeNull();
    expect(restNeeded([log(mon)], mon)).toBe('today');
    expect(restNeeded([log(mon)], new Date(2026, 11, 29, 8))).toBe('yesterday');
    expect(restNeeded([log(mon)], new Date(2026, 11, 30, 8))).toBeNull();
    expect(nextDayName(mon)).toBe('mercredi');
  });
});

describe('Rester fort : tout est expliqué', () => {
  const moves = [
    ...new Set([...STAY_STRONG_SESSIONS.A.moves, ...STAY_STRONG_SESSIONS.B.moves]),
  ];
  it('chaque mouvement dit ce qu’il travaille, pourquoi, et comment pas à pas', () => {
    for (const m of moves) {
      const g = STAY_STRONG_GUIDE[m.key]!;
      expect(g, m.key).toBeDefined();
      for (const t of [g.muscles, g.goal, g.easier, g.breathe, g.avoid])
        expect(t.length, m.key).toBeGreaterThan(10);
      expect(g.steps.length, m.key).toBeGreaterThanOrEqual(3);
    }
  });
  it('propose deux autres façons à chaque étape, dans les deux lieux', () => {
    for (const m of moves)
      for (const place of ['maison', 'jardin'] as const)
        for (const step of [0, 1, 2]) {
          const others = STAY_STRONG_GUIDE[m.key]!.others[place][step]!;
          expect(new Set(others).size, `${m.key} ${place} ${step}`).toBe(2);
        }
  });
  it('un geste différent a ses propres consignes et pas le dessin d’un autre', () => {
    // Fentes, pont et mollet sur une jambe, marche talon-pointe, tête qui tourne.
    for (const [key, place, step] of [
      ['stepup', 'maison', 2],
      ['bridge', 'maison', 2],
      ['calf', 'jardin', 2],
      ['balance', 'jardin', 0],
      ['balance', 'maison', 1],
    ] as const) {
      expect(gestureFor(key, place, step).steps).not.toEqual(STAY_STRONG_GUIDE[key]!.steps);
      expect(stayStrongPose(key, place, step), `${key} ${place} ${step}`).toBeNull();
    }
    // La chaise n'est dessinée qu'à l'étape qui l'utilise.
    expect(stayStrongPose('squat', 'maison', 0)).not.toBeNull();
    expect(stayStrongPose('squat', 'maison', 1)).toBeNull();
  });
  it('chaque mouvement a un dessin à sa première étape ou à la suivante', () => {
    for (const m of moves)
      expect(
        stayStrongPose(m.key, 'maison', 0) ?? stayStrongPose(m.key, 'maison', 1),
        m.key,
      ).not.toBeNull();
  });
});
