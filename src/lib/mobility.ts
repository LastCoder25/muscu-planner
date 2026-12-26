// Le défi mobilité : 4 semaines à 3 séances. Une semaine ne compte jamais plus de 3 séances,
// pour qu'un rattrapage en masse ne boucle pas le défi.
import { MOBILITY_MOVES, MOBILITY_SPORTS, type MobilityKey } from '@/data/mobility';
import type { MobilitySession, MobilitySport } from '@/data/mobility';
import { SCHEMA_VERSION, type SessionLog } from './types';
import type { TimerPart } from './stayStrong';

export const MOBILITY_WEEKS = 4;
export const MOBILITY_PER_WEEK = 3;
export const MOBILITY_GOAL = MOBILITY_WEEKS * MOBILITY_PER_WEEK;

export interface MobilityChallenge {
  sport: MobilitySport;
  /** Jour de départ, à minuit, en ISO. */
  started_at: string;
}

export function newChallenge(sport: MobilitySport, now: Date): MobilityChallenge {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return { sport, started_at: day.toISOString() };
}

/** Rang du jour dans le défi (0 = le jour du départ) ; insensible au changement d'heure. */
function dayOf(c: MobilityChallenge, at: Date): number {
  const start = new Date(c.started_at);
  const utc = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((utc(at) - utc(start)) / 86_400_000);
}

export interface MobilityProgress {
  /** Séances comptées, au plus 3 par semaine. */
  done: number;
  weeks: number[];
  /** Semaine en cours, de 0 à 3. */
  week: number;
  today: boolean;
  finished: boolean;
  next: MobilitySession;
}

export function mobilityProgress(
  logs: readonly SessionLog[],
  c: MobilityChallenge,
  now: Date,
): MobilityProgress {
  const weeks = Array<number>(MOBILITY_WEEKS).fill(0);
  let total = 0;
  let today = false;
  for (const l of logs) {
    if (!l.mobility || !l.ended_at) continue;
    const at = new Date(l.ended_at);
    const day = dayOf(c, at);
    if (day < 0 || day >= MOBILITY_WEEKS * 7) continue;
    total++;
    const w = Math.floor(day / 7);
    weeks[w] = Math.min(MOBILITY_PER_WEEK, weeks[w]! + 1);
    if (day === dayOf(c, now)) today = true;
  }
  const done = weeks.reduce((s, n) => s + n, 0);
  const day = dayOf(c, now);
  return {
    done,
    weeks,
    week: Math.min(MOBILITY_WEEKS - 1, Math.max(0, Math.floor(day / 7))),
    today,
    finished: done >= MOBILITY_GOAL || day >= MOBILITY_WEEKS * 7,
    next: total % 2 ? 'B' : 'A',
  };
}

export function mobilityMoves(sport: MobilitySport, session: MobilitySession): MobilityKey[] {
  return MOBILITY_SPORTS[sport].sessions[session];
}

/** Le temps de se placer, 30 secondes, et l'autre côté s'il y en a un. */
export function mobilityPlan(sides: boolean): TimerPart[] {
  const hold = { label: 'C’est parti', sec: 30 };
  const ready = { label: 'Placez-vous', sec: 10 };
  return sides ? [ready, hold, { label: 'Changez de côté', sec: 10 }, hold] : [ready, hold];
}

export function mobilityLog(
  sport: MobilitySport,
  session: MobilitySession,
  moves: readonly MobilityKey[],
  start: Date,
  end: Date,
  id: string = crypto.randomUUID(),
): SessionLog {
  const minutes = Math.round((end.getTime() - start.getTime()) / 60_000);
  return {
    schema_version: SCHEMA_VERSION,
    type: 'session_log',
    id,
    name: `Mobilité · ${MOBILITY_SPORTS[sport].label}`,
    started_at: start.toISOString(),
    ended_at: end.toISOString(),
    // Plafonnée : un écran laissé ouvert ne fait pas gagner d'XP.
    duration_min: Math.min(15, Math.max(1, minutes)),
    discipline: 'mobilite',
    mobility: { sport, session, moves: moves.filter((k) => k in MOBILITY_MOVES) },
    // Aucune série : la mobilité ne compte pas dans le volume de musculation.
    exercises: [],
  };
}
