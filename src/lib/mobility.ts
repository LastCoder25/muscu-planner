// Le défi mobilité de la semaine : 7 jours à partir de sa création, 3 séances d'environ 8 minutes.
// On en crée un nouveau chaque semaine, comme un Défi 360.
import { MOBILITY_MOVES, MOBILITY_SPORTS, type MobilityKey } from '@/data/mobility';
import type { MobilitySession, MobilitySport } from '@/data/mobility';
import { SCHEMA_VERSION, type SessionLog } from './types';
import type { TimerPart } from './stayStrong';

export const MOBILITY_DAYS = 7;
export const MOBILITY_PER_WEEK = 3;

export interface MobilityChallenge {
  sport: MobilitySport;
  /** Le moment du départ, en ISO : une séance faite avant ne compte pas. */
  started_at: string;
}

export function newChallenge(sport: MobilitySport, now: Date): MobilityChallenge {
  return { sport, started_at: now.toISOString() };
}

/** Rang du jour dans le défi (0 = le jour du départ) ; insensible au changement d'heure. */
function dayOf(c: MobilityChallenge, at: Date): number {
  const start = new Date(c.started_at);
  const utc = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((utc(at) - utc(start)) / 86_400_000);
}

export interface MobilityProgress {
  /** Séances comptées, au plus 3. */
  done: number;
  today: boolean;
  /** Jours qui restent, celui-ci compris ; 0 une fois la semaine passée. */
  daysLeft: number;
  /** La semaine est passée : il est temps de créer le suivant. */
  over: boolean;
  /** A et B alternent d'une semaine à l'autre aussi. */
  next: MobilitySession;
}

export function mobilityProgress(
  logs: readonly SessionLog[],
  c: MobilityChallenge,
  now: Date,
): MobilityProgress {
  let done = 0;
  let ever = 0;
  let today = false;
  const day = dayOf(c, now);
  for (const l of logs) {
    if (!l.mobility || !l.ended_at) continue;
    ever++;
    const d = dayOf(c, new Date(l.ended_at));
    if (l.ended_at < c.started_at || d >= MOBILITY_DAYS) continue;
    done++;
    if (d === day) today = true;
  }
  return {
    done: Math.min(MOBILITY_PER_WEEK, done),
    today,
    daysLeft: Math.max(0, MOBILITY_DAYS - day),
    over: day >= MOBILITY_DAYS,
    next: ever % 2 ? 'B' : 'A',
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
