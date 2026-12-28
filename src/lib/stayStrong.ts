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
import { moveTitle } from '@/data/stayStrongGuide';

const PROGRAM_ID = 'rester_fort';
/** Deux séances par semaine suffisent au repère de renforcement de l'OMS. */
export const WEEK_GOAL = 2;
/** Âge à partir duquel le programme est PROPOSÉ (jamais imposé). */
const OFFER_AGE = 60;

export type Feel = 'facile' | 'bien' | 'dur';
const FEEL_DIFFICULTY: Record<Feel, Difficulty> = { facile: 1, bien: 2, dur: 4 };

export interface MoveResult {
  move: Move;
  /** Étape faite (0 à 2). */
  step: number;
  /** Absent : arrêté avant la fin (douleur sans série faite). */
  feel?: Feel;
  pain?: boolean;
  /** Séries réellement faites quand on s'arrête avant la fin. */
  sets?: number;
  /** La personne a accepté le cran au-dessus. */
  up?: boolean;
  /** Version douce choisie (hanche, genou) : ne compte ni pour « plus dur » ni pour la
   *  3ᵉ série. */
  soft?: boolean;
}

export const isStayStrong = (p: Profile | null | undefined): boolean =>
  !!p?.preferences?.stay_strong?.on;

export function shouldOffer(birthYear: number | null | undefined, year: number): boolean {
  return !!birthYear && year - birthYear >= OFFER_AGE;
}

const programLogs = (logs: readonly SessionLog[]): SessionLog[] =>
  logs
    .filter((l) => l.program?.id === PROGRAM_ID)
    .sort((a, b) => (a.ended_at ?? '').localeCompare(b.ended_at ?? ''));

/** Lundi (AAAA-MM-JJ, heure locale) de la semaine d'une date. */
export function weekOf(d: Date): string {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  return `${m.getFullYear()}-${m.getMonth() + 1}-${m.getDate()}`;
}

/** Les séances de force où l'on a vraiment fait quelque chose (une douleur seule n'est pas une
 *  séance, et l'équilibre du 3ᵉ jour se compte à part). */
export const doneLogs = (logs: readonly SessionLog[]): SessionLog[] =>
  programLogs(logs).filter((l) => l.exercises.length > 0 && l.program!.session !== 'E');

/** Mini-séances d'équilibre faites depuis lundi. */
export function balanceWeek(logs: readonly SessionLog[], now: Date): number {
  const week = weekOf(now);
  return programLogs(logs).filter(
    (l) =>
      l.program!.session === 'E' &&
      l.exercises.length > 0 &&
      l.ended_at &&
      weekOf(new Date(l.ended_at)) === week,
  ).length;
}

/** En dessous, la séance est enregistrée mais ne compte pas pour la semaine. */
export const WEEK_MIN_MOVES = 3;
const weekLogs = (logs: readonly SessionLog[]): SessionLog[] =>
  doneLogs(logs).filter((l) => l.exercises.length >= WEEK_MIN_MOVES);

/** Ce qu'on garde d'une séance qu'on n'enregistre pas : les douleurs notées, sans série. */
export const painOnly = (results: readonly MoveResult[]): MoveResult[] =>
  results
    .filter((r) => r.pain)
    .map((r) => ({ move: r.move, step: r.step, pain: true, ...(r.soft ? { soft: true } : {}) }));

/** Ce qui s'est passé la dernière fois sur ce mouvement. */
export function lastMove(logs: readonly SessionLog[], key: string) {
  return programLogs(logs)
    .map((l) => l.program!.moves[key])
    .filter((m) => m !== undefined)
    .at(-1);
}

/** Séances faites depuis lundi. */
export function weekDone(logs: readonly SessionLog[], now: Date): number {
  const week = weekOf(now);
  return weekLogs(logs).filter((l) => l.ended_at && weekOf(new Date(l.ended_at)) === week).length;
}

/** Semaines (lundi) où les séances prévues ont été faites. */
export function weeksWon(logs: readonly SessionLog[]): number {
  const count = new Map<string, number>();
  for (const l of weekLogs(logs)) {
    if (!l.ended_at) continue;
    const week = weekOf(new Date(l.ended_at));
    count.set(week, (count.get(week) ?? 0) + 1);
  }
  return [...count.values()].filter((n) => n >= WEEK_GOAL).length;
}

/** A et B alternent. */
export function nextSession(logs: readonly SessionLog[]): SessionKey {
  return doneLogs(logs).at(-1)?.program?.session === 'A' ? 'B' : 'A';
}

const clamp = (step: number) => Math.min(2, Math.max(0, step));

/** L'étape après une exécution : on descend après « trop dur » ou une douleur, et on ne monte
 *  QUE si la personne l'a accepté. */
export const stepAfter = (m: { step: number; feel?: Feel; pain?: boolean; up?: boolean }): number =>
  clamp(m.step + (m.pain || m.feel === 'dur' ? -1 : m.up ? 1 : 0));

export function stepFor(logs: readonly SessionLog[], key: string): number {
  const last = lastMove(logs, key);
  return last ? stepAfter(last) : 0;
}

/** Au plus deux mouvements proposés à monter par séance. */
const MAX_OFFERS = 2;

/** Les mouvements à qui proposer le cran au-dessus : « facile » aujourd'hui ET la fois d'avant,
 *  à la même étape, sans douleur. */
export function upOffers(
  results: readonly MoveResult[],
  logs: readonly SessionLog[],
): MoveResult[] {
  return results
    .filter((r) => {
      const last = lastMove(logs, r.move.key);
      return (
        r.feel === 'facile' &&
        !r.pain &&
        !r.soft &&
        !last?.soft &&
        r.step < 2 &&
        last?.feel === 'facile' &&
        !last.pain &&
        last.step === r.step
      );
    })
    .slice(0, MAX_OFFERS);
}

/** Faut-il faire l'étape d'un côté puis de l'autre ? Une étape « sur une jambe » le demande même
 *  quand le mouvement ne le demande pas ; la marche talon contre pointe, jamais. */
export function bothSides(move: Move, label: string): boolean {
  if (/talon contre pointe/.test(label)) return false;
  return !!move.side || /une jambe|un seul (pied|seau|bidon)/.test(label);
}

/** Une séance par jour de repos : faite aujourd'hui ou hier, mieux vaut attendre. */
export function restNeeded(logs: readonly SessionLog[], now: Date): 'today' | 'yesterday' | null {
  const last = doneLogs(logs).at(-1)?.ended_at;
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

/** Ce qui sera vraiment différent la prochaine fois : l'étape plus douce, ou, déjà tout en
 *  bas, la version facile ; le cran au-dessus seulement s'il est accepté ; sinon null. */
export function nextChange(
  r: MoveResult,
): { up: boolean; easy: boolean; key: string; step: number } | null {
  const step = stepAfter(r);
  const hurt = r.pain || r.feel === 'dur';
  if (step === r.step && !hurt) return null;
  return { up: step > r.step, easy: step === r.step, key: r.move.key, step };
}

export interface TimerPart {
  label: string;
  sec: number;
}

/** Le minuteur d'une tenue : le temps de se placer, puis 30 secondes (et l'autre côté). */
export function holdPlan(sides: boolean, hands = false): TimerPart[] {
  const hold = { label: 'C’est parti', sec: 30 };
  const ready = { label: 'Posez le téléphone et placez-vous', sec: 10 };
  const change = { label: hands ? 'Changez de main' : 'Changez de côté', sec: 10 };
  return sides ? [ready, hold, change, hold] : [ready, hold];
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

/** 2 séries tant que CE mouvement n'a pas été fait 2 fois, puis 3 ; jamais de série en plus
 *  quand il était trop dur ou douloureux la dernière fois. `small` (« je bouge peu ») : une
 *  série les 2 premières fois, 2 les 2 suivantes, puis 3. */
export function dose(
  move: Move,
  logs: readonly SessionLog[],
  small = false,
): { sets: number; reps: string } {
  const passes = programLogs(logs)
    .map((l) => l.program!.moves[move.key])
    .filter((m) => m !== undefined);
  // Le dernier passage ET le dernier en version normale : un passage doux « Bien » ne dit pas
  // que la douleur du geste normal est passée.
  const gentle = [passes.at(-1), passes.filter((m) => !m.soft).at(-1)].some(
    (m) => m?.pain || m?.feel === 'dur',
  );
  const times = passes.filter((m) => m.feel && !m.soft).length;
  const usual = times < 2 || gentle ? 2 : 3;
  const sets = small ? Math.min(usual, times < 2 ? 1 : times < 4 ? 2 : 3) : usual;
  const reps = move.unit === 'sec' ? '30 secondes' : '8 à 12';
  return { sets, reps };
}

/** Le titre de la semaine. Le dimanche, plus question d'« encore 1 séance » : il faudrait
 *  attendre demain, qui est une autre semaine. */
export function weekHeading(done: number, now: Date): string {
  const n = WEEK_GOAL - done;
  if (n <= 0) return 'Bravo, semaine réussie';
  if (!done) return `Cette semaine : ${n} séances à faire`;
  return now.getDay() === 0
    ? `${done} séance sur ${WEEK_GOAL} cette semaine`
    : `Encore ${n} séance cette semaine`;
}

/** « C'était une erreur » : la dernière note de douleur de ce mouvement, effacée. Rend le bilan
 *  corrigé, `empty` s'il ne garde plus rien (ni série ni douleur), ou null sans note. */
export function forgetPain(
  logs: readonly SessionLog[],
  key: string,
): { log: SessionLog; empty: boolean } | null {
  const last = programLogs(logs)
    .filter((l) => l.program!.moves[key])
    .at(-1);
  const note = last?.program!.moves[key];
  if (!last || !note?.pain) return null;
  const kept = { ...note };
  delete kept.pain;
  const moves: NonNullable<SessionLog['program']>['moves'] = {
    ...last.program!.moves,
    [key]: kept,
  };
  return {
    log: { ...last, program: { ...last.program!, moves } },
    empty: !last.exercises.length && !Object.values(moves).some((m) => m.pain),
  };
}

export const tipOfDay = (d: Date): string =>
  TIPS[Math.floor(d.getTime() / 86_400_000) % TIPS.length]!;

export function buildLog(
  session: SessionKey,
  results: readonly MoveResult[],
  logs: readonly SessionLog[],
  start: Date,
  end: Date,
  place: Place = 'maison',
  id: string = crypto.randomUUID(),
  small = false,
): SessionLog {
  return {
    schema_version: SCHEMA_VERSION,
    type: 'session_log',
    id,
    name: `Rester fort · ${STAY_STRONG_SESSIONS[session].name}`,
    started_at: start.toISOString(),
    ended_at: end.toISOString(),
    // Plafonnée : une séance interrompue puis reprise ne dure pas la journée.
    duration_min: Math.min(60, Math.max(1, Math.round((end.getTime() - start.getTime()) / 60_000))),
    program: {
      id: PROGRAM_ID,
      session,
      place,
      moves: Object.fromEntries(
        results.map((r) => [
          r.move.key,
          {
            step: r.step,
            ...(r.feel ? { feel: r.feel } : {}),
            ...(r.pain ? { pain: true } : {}),
            ...(r.up ? { up: true } : {}),
            ...(r.soft ? { soft: true } : {}),
          },
        ]),
      ),
    },
    // Une douleur sans série faite ne crée aucune série.
    exercises: results
      .filter((r) => r.feel)
      .map((r) => {
        const sets = r.sets ?? dose(r.move, logs, small).sets;
        const reps = r.move.unit === 'sec' ? 30 : 10;
        return {
          id: r.move.id,
          name: moveTitle(r.move, place, r.step, r.soft) + (r.soft ? ' (version douce)' : ''),
          muscle_primary: r.move.muscle,
          planned: { sets, reps_min: reps, reps_max: reps },
          performed: Array.from({ length: sets }, (_, i) => ({
            set: i + 1,
            load_kg: 0,
            reps,
            difficulty: FEEL_DIFFICULTY[r.feel!],
          })),
        };
      }),
  };
}
