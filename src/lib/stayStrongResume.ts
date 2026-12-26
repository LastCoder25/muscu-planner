// « Rester fort » : une séance interrompue (autre écran, retour, page rechargée) se reprend.
// Gardée sur le téléphone seulement, par utilisateur, le jour même, effacée à l'enregistrement,
// à l'abandon et à la déconnexion.
import { STAY_STRONG_SESSIONS, type SessionKey } from '@/data/stayStrong';
import type { MoveResult } from './stayStrong';

export const RESUME_PREFIX = 'rf:run:';

/** Rien ne reste sur le téléphone (déconnexion, suppression du compte). */
export function clearResume() {
  for (const k of Object.keys(localStorage))
    if (k.startsWith(RESUME_PREFIX)) localStorage.removeItem(k);
}

export interface SavedRun {
  session: SessionKey;
  index: number;
  set: number;
  results: MoveResult[];
  start: Date;
  id: string;
}

export function packRun(run: SavedRun): string {
  return JSON.stringify({
    ...run,
    start: run.start.toISOString(),
    results: run.results.map((r) => ({ ...r, move: r.move.key })),
  });
}

/** La séance à reprendre, ou null : illisible, d'un autre jour, ou rien n'y était commencé. */
export function unpackRun(raw: string | null, now: Date): SavedRun | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw);
    const moves = STAY_STRONG_SESSIONS[o.session as SessionKey]?.moves;
    const start = new Date(o.start);
    if (!moves || start.toDateString() !== now.toDateString() || typeof o.id !== 'string')
      return null;
    const index = Number(o.index);
    const set = Number(o.set);
    if (!Number.isInteger(index) || index < 0 || index > moves.length) return null;
    if (!Number.isInteger(set) || set < 1 || set > 3) return null;
    const results: MoveResult[] = [];
    for (const r of o.results) {
      const move = moves.find((m) => m.key === r.move);
      if (!move || ![0, 1, 2].includes(r.step)) return null;
      results.push({ ...r, move });
    }
    if (!index && set === 1 && !results.length) return null;
    return { session: o.session, index, set, results, start, id: o.id };
  } catch {
    return null;
  }
}
