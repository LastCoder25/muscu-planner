// « Rester fort » : les règles (pur, testable). Les séances faites sont des bilans ordinaires
// (`session_logs`) marqués `program.id = 'rester_fort'` : aucune table de plus, l'historique,
// l'export et la suppression les couvrent déjà. La progression se lit sur ces bilans.

import { SCHEMA_VERSION, type Profile, type SessionLog, type Difficulty } from './types';
import { STAY_STRONG_SESSIONS, TIPS, type Move, type SessionKey } from '@/data/stayStrong';

export const PROGRAM_ID = 'rester_fort';
/** Deux séances par semaine suffisent au repère de renforcement de l'OMS. */
export const WEEK_GOAL = 2;
/** Âge à partir duquel le programme est PROPOSÉ (jamais imposé). */
export const OFFER_AGE = 60;

export type Feel = 'facile' | 'bien' | 'dur';
const FEEL_DIFFICULTY: Record<Feel, Difficulty> = { facile: 1, bien: 2, dur: 4 };

export interface MoveResult {
  move: Move;
  /** Étape faite (0 à 2). */
  step: number;
  feel: Feel;
}

export const isStayStrong = (p: Profile | null | undefined): boolean =>
  !!p?.preferences?.stay_strong?.on;

export function shouldOffer(birthYear: number | null | undefined, year: number): boolean {
  return !!birthYear && year - birthYear >= OFFER_AGE;
}

export const programLogs = (logs: readonly SessionLog[]): SessionLog[] =>
  logs
    .filter((l) => l.program?.id === PROGRAM_ID)
    .sort((a, b) => (a.ended_at ?? '').localeCompare(b.ended_at ?? ''));

/** Lundi (AAAA-MM-JJ, heure locale) de la semaine d'une date. */
function weekOf(d: Date): string {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  return `${m.getFullYear()}-${m.getMonth() + 1}-${m.getDate()}`;
}

/** Séances faites depuis lundi. */
export function weekDone(logs: readonly SessionLog[], now: Date): number {
  const week = weekOf(now);
  return programLogs(logs).filter((l) => l.ended_at && weekOf(new Date(l.ended_at)) === week)
    .length;
}

/** A et B alternent. */
export function nextSession(logs: readonly SessionLog[]): SessionKey {
  return programLogs(logs).at(-1)?.program?.session === 'A' ? 'B' : 'A';
}

/** L'étape à faire : la dernière, montée d'un cran si c'était facile, descendue si c'était dur. */
export function stepFor(logs: readonly SessionLog[], key: string): number {
  const last = programLogs(logs)
    .map((l) => l.program!.moves[key])
    .filter((m) => m !== undefined)
    .at(-1);
  if (!last) return 0;
  const step = last.step + (last.feel === 'facile' ? 1 : last.feel === 'dur' ? -1 : 0);
  return Math.min(2, Math.max(0, step));
}

/** Première semaine plus courte : 2 séries tant qu'on n'a pas fait 2 séances, puis 3. */
export function dose(move: Move, logs: readonly SessionLog[]): { sets: number; reps: string } {
  const sets = programLogs(logs).length < 2 ? 2 : 3;
  const reps = move.unit === 'sec' ? '30 secondes' : '8 à 12';
  return { sets, reps };
}

export const tipOfDay = (d: Date): string =>
  TIPS[Math.floor(d.getTime() / 86_400_000) % TIPS.length]!;

export function buildLog(
  session: SessionKey,
  results: readonly MoveResult[],
  logs: readonly SessionLog[],
  start: Date,
  end: Date,
): SessionLog {
  return {
    schema_version: SCHEMA_VERSION,
    type: 'session_log',
    id: crypto.randomUUID(),
    name: `Rester fort · ${STAY_STRONG_SESSIONS[session].name}`,
    started_at: start.toISOString(),
    ended_at: end.toISOString(),
    duration_min: Math.max(1, Math.round((end.getTime() - start.getTime()) / 60_000)),
    program: {
      id: PROGRAM_ID,
      session,
      moves: Object.fromEntries(results.map((r) => [r.move.key, { step: r.step, feel: r.feel }])),
    },
    exercises: results.map((r) => {
      const { sets } = dose(r.move, logs);
      const reps = r.move.unit === 'sec' ? 30 : 10;
      return {
        id: r.move.id,
        name: r.move.steps.maison[r.step]!,
        muscle_primary: r.move.muscle,
        planned: { sets, reps_min: reps, reps_max: reps },
        performed: Array.from({ length: sets }, (_, i) => ({
          set: i + 1,
          load_kg: 0,
          reps,
          difficulty: FEEL_DIFFICULTY[r.feel],
        })),
      };
    }),
  };
}
