// Simulations de « Rester fort » : cent utilisateurs tirés au sort sur un an, et ce
// qui doit rester vrai à chaque séance. Le hasard est semé : un échec se rejoue à l'identique.
import { describe, expect, it } from 'vitest';
import { STAY_STRONG_SESSIONS, type Move, type Place, type SessionKey } from '@/data/stayStrong';
import { STAY_STRONG_GUIDE, gestureFor } from '@/data/stayStrongGuide';
import {
  WEEK_GOAL,
  WEEK_MIN_MOVES,
  bothSides,
  buildLog,
  dose,
  doneLogs,
  lastMove,
  upOffers,
  holdPlan,
  nextChange,
  nextDayName,
  nextSession,
  restNeeded,
  stepFor,
  timerAt,
  weekDone,
  type Feel,
  type MoveResult,
} from '@/lib/stayStrong';
import type { SessionLog } from '@/lib/types';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FEELS: readonly Feel[] = ['facile', 'bien', 'dur'];
const PLACES: readonly Place[] = ['maison', 'jardin'];

/** Un an d'une personne : elle saute, abandonne, change de lieu, répond n'importe quoi. */
function year(seed: number, check: (s: Step) => void) {
  const r = rng(seed);
  const logs: SessionLog[] = [];
  let day = new Date(2027, 0, 1, 9 + Math.floor(r() * 12), Math.floor(r() * 60));
  for (let n = 0; n < 90 && day.getFullYear() === 2027; n++) {
    const session = nextSession(logs);
    const place = PLACES[r() < 0.7 ? 0 : 1]!;
    const stopAt = r() < 0.15 ? 1 + Math.floor(r() * 5) : 6;
    const results: MoveResult[] = [];
    for (const move of STAY_STRONG_SESSIONS[session].moves.slice(0, stopAt)) {
      if (r() < 0.1) continue; // passé, ou « j'ai eu mal » sans ressenti
      const step = stepFor(logs, move.key);
      if (r() < 0.07) results.push({ move, step, pain: true });
      else results.push({ move, step, feel: FEELS[Math.floor(r() * 3)]! });
    }
    // Une offre sur deux est acceptée.
    for (const o of upOffers(results, logs)) if (r() < 0.5) o.up = true;
    if (results.length) {
      const end = new Date(day.getTime() + 20 * 60_000);
      const log = buildLog(session, results, logs, day, end, place);
      check({ logs: [...logs], log, results, session, place, day, end });
      logs.push(log);
    }
    const gap = [0, 1, 1, 2, 2, 2, 3, 3, 4, 7, 15][Math.floor(r() * 11)]!;
    day = new Date(
      day.getFullYear(),
      day.getMonth(),
      day.getDate() + gap,
      day.getHours(),
      day.getMinutes() + 30,
    );
  }
  return logs;
}

interface Step {
  logs: SessionLog[];
  log: SessionLog;
  results: MoveResult[];
  session: SessionKey;
  place: Place;
  day: Date;
  end: Date;
}

const each = (check: (s: Step) => void) => {
  let total = 0;
  for (let seed = 1; seed <= 100; seed++)
    year(seed, (s) => {
      total++;
      check(s);
    });
  return total;
};

describe('Rester fort : 100 années simulées', () => {
  it('assez de séances pour que les règles soient éprouvées', () => {
    expect(each(() => {})).toBeGreaterThan(3_000);
  });

  it('les étapes restent entre 0 et 2 et ne montent qu’après accord', () => {
    each(({ logs, results }) => {
      for (const res of results) {
        const last = lastMove(logs, res.move.key);
        const before = last ? last.step : 0;
        expect([0, 1, 2]).toContain(res.step);
        expect(Math.abs(res.step - before)).toBeLessThanOrEqual(1);
        if (res.step > before) expect(last!.up).toBe(true);
        if (last && (last.pain || last.feel === 'dur'))
          expect(res.step).toBeLessThanOrEqual(before);
      }
      expect(results.filter((r) => r.up).length).toBeLessThanOrEqual(2);
    });
  });

  it('ce qu’on annonce pour la prochaine fois est ce qui sera proposé', () => {
    each(({ logs, log, results }) => {
      for (const res of results) {
        const next = stepFor([...logs, log], res.move.key);
        const said = nextChange(res);
        expect(next).toBe(said ? said.step : res.step);
        if (res.pain || res.feel === 'dur') expect(said).not.toBeNull();
      }
    });
  });

  it('A et B alternent ; jamais de série en plus après « trop dur » ou une douleur', () => {
    each(({ logs, log, session, results }) => {
      const done = doneLogs(logs);
      if (done.length) expect(session).not.toBe(done.at(-1)!.program!.session);
      for (const res of results) {
        const last = lastMove(logs, res.move.key);
        const gentle = !!last && (!!last.pain || last.feel === 'dur');
        const times = logs.filter((l) => l.program!.moves[res.move.key]?.feel).length;
        expect(dose(res.move, logs).sets).toBe(times < 2 || gentle ? 2 : 3);
      }
      expect(log.exercises).toHaveLength(results.filter((r) => r.feel).length);
    });
  });

  it('le repos annoncé est tenu, et le jour proposé ensuite est libre', () => {
    each(({ logs, log, end }) => {
      if (!log.exercises.length) return;
      const all = [...logs, log];
      expect(restNeeded(all, end)).toBe('today');
      const tomorrow = new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1, 8);
      expect(restNeeded(all, tomorrow)).toBe('yesterday');
      const free = new Date(end.getFullYear(), end.getMonth(), end.getDate() + 2, 8);
      expect(restNeeded(all, free)).toBeNull();
      expect(free.toLocaleDateString('fr-FR', { weekday: 'long' })).toBe(nextDayName(end));
    });
  });

  it('la semaine compte du lundi au dimanche, changements d’heure compris', () => {
    each(({ logs, log, end }) => {
      const all = [...logs, log];
      const monday = new Date(end.getFullYear(), end.getMonth(), end.getDate());
      while (monday.getDay() !== 1) monday.setDate(monday.getDate() - 1);
      const inWeek = doneLogs(all).filter(
        (l) => l.exercises.length >= WEEK_MIN_MOVES && new Date(l.ended_at!) >= monday,
      ).length;
      expect(weekDone(all, end)).toBe(inWeek);
      expect(WEEK_GOAL).toBe(2);
    });
  });
});

describe('Rester fort : chaque combinaison mouvement × lieu × étape', () => {
  const moves: Move[] = [
    ...new Set([...STAY_STRONG_SESSIONS.A.moves, ...STAY_STRONG_SESSIONS.B.moves]),
  ];
  const cases = moves.flatMap((move) =>
    PLACES.flatMap((place) => [0, 1, 2].map((step) => ({ move, place, step }))),
  );

  it('a un titre, trois consignes et deux autres façons différentes du titre', () => {
    for (const { move, place, step } of cases) {
      const label = move.steps[place][step]!;
      expect(label.length).toBeGreaterThan(8);
      expect(gestureFor(move.key, place, step).steps.length).toBeGreaterThanOrEqual(3);
      expect(STAY_STRONG_GUIDE[move.key]!.others[place][step]).not.toContain(label);
    }
  });

  it('un titre « une jambe / un seul pied » se fait des deux côtés et le dit', () => {
    for (const { move, place, step } of cases) {
      const label = move.steps[place][step]!;
      if (!/une jambe|un seul pied/.test(label)) continue;
      expect(bothSides(move, label), label).toBe(true);
      const text = gestureFor(move.key, place, step).steps.join(' ');
      expect(text, label).toMatch(/l’autre|changez de côté/);
    }
  });

  it('le minuteur va jusqu’au bout sans reculer', () => {
    for (const sides of [false, true]) {
      const plan = holdPlan(sides);
      const total = plan.reduce((s, p) => s + p.sec, 0);
      let index = 0;
      for (let t = 0; t < total; t += 0.25) {
        const at = timerAt(plan, t)!;
        expect(at.index).toBeGreaterThanOrEqual(index);
        expect(at.left).toBeGreaterThan(0);
        index = at.index;
      }
      expect(timerAt(plan, total)).toBeNull();
    }
  });
});
