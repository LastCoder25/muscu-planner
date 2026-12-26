// « Rester fort » : les règles (pur, testable). Les séances faites sont des bilans ordinaires
// (`session_logs`) marqués `program.id = 'rester_fort'` : aucune table de plus, l'historique,
// l'export et la suppression les couvrent déjà. La progression se lit sur ces bilans.

import { SCHEMA_VERSION, type Profile, type SessionLog, type Difficulty } from './types';
import {
  STAY_STRONG_SESSIONS,
  TIPS,
  type Move,
  type Place,
  type SessionKey,
} from '@/data/stayStrong';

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

/** Faut-il faire l'étape d'un côté puis de l'autre ? Une étape « sur une jambe » le demande même
 *  quand le mouvement ne le demande pas ; la marche talon contre pointe, jamais. */
export function bothSides(move: Move, label: string): boolean {
  if (/talon contre pointe/.test(label)) return false;
  return !!move.side || /une jambe|un seul pied/.test(label);
}

/** Une séance par jour de repos : faite aujourd'hui ou hier, mieux vaut attendre. */
export function restNeeded(logs: readonly SessionLog[], now: Date): 'today' | 'yesterday' | null {
  const last = programLogs(logs).at(-1)?.ended_at;
  if (!last) return null;
  const day = new Date(last).toDateString();
  if (day === now.toDateString()) return 'today';
  const before = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return day === before.toDateString() ? 'yesterday' : null;
}

/** Le jour à partir duquel refaire une séance après celle de `last` (un jour de repos entre). */
export function nextDayName(last: Date): string {
  const d = new Date(last.getFullYear(), last.getMonth(), last.getDate() + 2);
  return d.toLocaleDateString('fr-FR', { weekday: 'long' });
}

/** Ce qui change la prochaine fois, d'après le ressenti (les 3 étapes bornent) ; sinon null. */
export function nextChange(r: MoveResult, place: Place): { up: boolean; label: string } | null {
  const step = Math.min(
    2,
    Math.max(0, r.step + (r.feel === 'facile' ? 1 : r.feel === 'dur' ? -1 : 0)),
  );
  return step === r.step ? null : { up: step > r.step, label: r.move.steps[place][step]! };
}

export interface TimerPart {
  label: string;
  sec: number;
}

/** Le minuteur d'une tenue : le temps de se placer, puis 30 secondes (et l'autre côté). */
export function holdPlan(sides: boolean): TimerPart[] {
  const hold = { label: 'C’est parti', sec: 30 };
  const ready = { label: 'Posez le téléphone et placez-vous', sec: 10 };
  return sides ? [ready, hold, { label: 'Changez de côté', sec: 10 }, hold] : [ready, hold];
}

/** Où en est le minuteur après `elapsed` secondes ; null quand il est fini. */
export function timerAt(
  plan: readonly TimerPart[],
  elapsed: number,
): { index: number; left: number } | null {
  let end = 0;
  for (const [index, part] of plan.entries()) {
    end += part.sec;
    if (elapsed < end) return { index, left: Math.ceil(end - elapsed) };
  }
  return null;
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
