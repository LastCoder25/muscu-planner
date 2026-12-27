// Le défi mobilité de la semaine : 7 jours à partir de sa création, 6 mouvements à faire 3 fois
// chacun, un par un ou enchaînés. On en crée un nouveau chaque semaine, comme un Défi 360.
import {
  MOBILITY_MOVES,
  MOBILITY_SPORTS,
  mobilityAreaOf,
  mobilityProfileOf,
  type MobilityArea,
  type MobilityKey,
  type MobilityLevel,
  type MobilitySport,
} from '@/data/mobility';
import { SCHEMA_VERSION, type SessionLog } from './types';
import type { TimerPart } from './stayStrong';

export const MOBILITY_DAYS = 7;
export const MOBILITY_PASSES = 3;

export interface MobilityChallenge {
  sport: MobilitySport;
  /** Absent (défis d'avant) : tout le corps. */
  area?: MobilityArea;
  /** Le moment du départ, en ISO : un passage fait avant ne compte pas. */
  started_at: string;
}

export function newChallenge(
  sport: MobilitySport,
  now: Date,
  area: MobilityArea = 'corps',
): MobilityChallenge {
  return { sport, area, started_at: now.toISOString() };
}

export function mobilityMoves(sport: MobilitySport, area: MobilityArea = 'corps'): MobilityKey[] {
  return MOBILITY_SPORTS[sport].moves[area];
}

/** Le niveau le plus haut proposé : « douceur » s'arrête au niveau 2, par prudence. */
export function levelCap(sport: MobilitySport): MobilityLevel {
  return sport === 'douceur' ? 2 : 3;
}

/** Le niveau d'un mouvement : celui choisi, sinon celui de départ du programme. */
export function levelOf(
  saved: Partial<Record<string, number>> | undefined,
  sport: MobilitySport,
  key: MobilityKey,
): MobilityLevel {
  const level = saved?.[key] ?? (sport === 'douceur' ? 1 : 2);
  return Math.max(1, Math.min(levelCap(sport), level)) as MobilityLevel;
}

/** Rang du jour dans le défi (0 = le jour du départ) ; insensible au changement d'heure. */
function dayOf(c: MobilityChallenge, at: Date): number {
  const start = new Date(c.started_at);
  const utc = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((utc(at) - utc(start)) / 86_400_000);
}

export interface MobilityProgress {
  moves: MobilityKey[];
  /** Passages comptés par mouvement, au plus 3. */
  passes: Partial<Record<MobilityKey, number>>;
  /** Passages comptés, sur `total`. */
  done: number;
  total: number;
  /** Les mouvements qui n'ont pas leurs 3 passages. */
  remaining: MobilityKey[];
  today: boolean;
  /** Jours qui restent, celui-ci compris ; 0 une fois la semaine passée. */
  daysLeft: number;
  /** La semaine est passée : il est temps de créer le suivant. */
  over: boolean;
}

export function mobilityProgress(
  logs: readonly SessionLog[],
  c: MobilityChallenge,
  now: Date,
): MobilityProgress {
  const moves = mobilityMoves(c.sport, c.area);
  const passes: Partial<Record<MobilityKey, number>> = {};
  for (const k of moves) passes[k] = 0;
  let today = false;
  const day = dayOf(c, now);
  for (const l of logs) {
    if (!l.mobility || !l.ended_at || l.ended_at < c.started_at) continue;
    const d = dayOf(c, new Date(l.ended_at));
    if (d >= MOBILITY_DAYS) continue;
    for (const k of l.mobility.moves as MobilityKey[]) {
      if (passes[k] === undefined) continue;
      passes[k] = Math.min(MOBILITY_PASSES, passes[k] + 1);
      if (d === day) today = true;
    }
  }
  return {
    moves,
    passes,
    done: moves.reduce((a, k) => a + passes[k]!, 0),
    total: moves.length * MOBILITY_PASSES,
    remaining: moves.filter((k) => passes[k]! < MOBILITY_PASSES),
    today,
    daysLeft: Math.max(0, MOBILITY_DAYS - day),
    over: day >= MOBILITY_DAYS,
  };
}

/** Le temps de se placer, 30 secondes, et l'autre côté s'il y en a un. */
export function mobilityPlan(sides: boolean): TimerPart[] {
  const hold = { label: 'C’est parti', sec: 30 };
  const ready = { label: 'Placez-vous', sec: 10 };
  return sides ? [ready, hold, { label: 'Changez de côté', sec: 10 }, hold] : [ready, hold];
}

export interface MobilityRun {
  id: string;
  start: Date;
  done: readonly { key: MobilityKey; level: MobilityLevel }[];
}

/** Le bilan à enregistrer après un ou plusieurs passages. Il n'y en a qu'UN par jour et par défi :
 *  s'il existe déjà, on le complète (même `id`), pour que découper ne compte pas plusieurs séances.
 *  XP : 8 minutes au plus pour 6 passages (24 pour la semaine), jamais plus en découpant, et rien
 *  au-delà des 3 passages d'un mouvement. */
export function mobilityLog(
  logs: readonly SessionLog[],
  c: MobilityChallenge,
  run: MobilityRun,
  end: Date,
): SessionLog {
  const area = mobilityAreaOf(c.area);
  const before = logs.find(
    (l) =>
      l.mobility &&
      l.ended_at &&
      l.ended_at >= c.started_at &&
      new Date(l.ended_at).toDateString() === end.toDateString() &&
      mobilityProfileOf(l.mobility.sport) === c.sport &&
      mobilityAreaOf(l.mobility.area) === area,
  );
  // Déjà ajouté au premier essai, dont la réponse s'est perdue.
  if (before?.mobility?.run === run.id) return before;

  const passes = { ...mobilityProgress(logs, c, end).passes };
  const moves: string[] = [...(before?.mobility?.moves ?? [])];
  const levels: Record<string, number> = { ...before?.mobility?.levels };
  let counted = 0;
  for (const { key, level } of run.done) {
    if (!(key in MOBILITY_MOVES)) continue;
    moves.push(key);
    levels[key] = level;
    const n = passes[key];
    if (n !== undefined && n < MOBILITY_PASSES) {
      passes[key] = n + 1;
      counted++;
    }
  }
  // Bornées par le temps réel et par le nombre de passages (écran laissé ouvert).
  const clock = Math.max(1, Math.round((end.getTime() - run.start.getTime()) / 60_000));
  const gain = counted ? Math.min(clock, Math.floor((counted * 4) / 3)) : 0;
  return {
    schema_version: SCHEMA_VERSION,
    type: 'session_log',
    id: before?.id ?? run.id,
    name: `Mobilité · ${MOBILITY_SPORTS[c.sport].label}`,
    started_at: before?.started_at ?? run.start.toISOString(),
    ended_at: end.toISOString(),
    duration_min: (before?.duration_min ?? 0) + gain,
    discipline: 'mobilite',
    mobility: { sport: c.sport, area, moves, levels, run: run.id },
    // Aucune série : la mobilité ne compte pas dans le volume de musculation.
    exercises: [],
  };
}

export interface MobilityStep {
  date: string;
  level: MobilityLevel;
}

/** Les changements de niveau d'un mouvement, du plus ancien au plus récent. Les bilans d'avant
 *  les niveaux n'en disent rien. */
export function mobilityEvolution(logs: readonly SessionLog[], key: MobilityKey): MobilityStep[] {
  const steps: MobilityStep[] = [];
  const dated = logs
    .filter((l) => l.mobility?.levels?.[key] && l.ended_at)
    .sort((a, b) => a.ended_at!.localeCompare(b.ended_at!));
  for (const l of dated) {
    const level = l.mobility!.levels![key] as MobilityLevel;
    if (steps.at(-1)?.level !== level) steps.push({ date: l.ended_at!, level });
  }
  return steps;
}
