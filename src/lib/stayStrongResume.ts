// « Rester fort » : une séance interrompue (autre écran, retour, page rechargée) se reprend le
// jour même ; le lendemain, on peut seulement enregistrer ce qui avait été fait. Gardée sur le
// téléphone seulement, par utilisateur, effacée à l'enregistrement, à l'abandon, à la
// déconnexion, et passé le lendemain.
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
  /** Dernier geste : c'est l'heure de fin d'une séance enregistrée le lendemain. */
  last?: Date;
  /** La dernière série de l'exercice en cours est faite, il reste le ressenti. */
  full?: boolean;
  /** Version douce choisie pour l'exercice en cours. */
  soft?: boolean;
  /** Étape et séries gardées jusqu'à l'exercice suivant (douleur effacée en cours de route). */
  frozen?: { key: string; step: number; sets: number };
  /** Identifiant du bilan « douleur seule », posé au premier essai d'envoi : jamais celui de
   *  la séance, qui serait alors prise pour déjà enregistrée. */
  painId?: string;
}

export function packRun(run: SavedRun): string {
  return JSON.stringify({
    ...run,
    start: run.start.toISOString(),
    last: run.last?.toISOString(),
    results: run.results.map((r) => ({ ...r, move: r.move.key })),
  });
}

/** Au démarrage de l'app : ce qui n'est plus proposé (périmé, illisible) quitte le téléphone,
 *  même si l'écran « Rester fort » n'est pas ouvert (il peut noter une douleur). */
export function purgeResume(now: Date) {
  for (const k of Object.keys(localStorage))
    if (k.startsWith(RESUME_PREFIX) && !unpackRun(localStorage.getItem(k), now))
      localStorage.removeItem(k);
}

/** Commencée un jour précédent : elle ne se reprend plus, elle s'enregistre. */
export const isPastRun = (run: SavedRun, now: Date): boolean =>
  run.start.toDateString() !== now.toDateString();

/** La séance interrompue, ou null : illisible, plus ancienne que la veille, ou sans rien à
 *  reprendre (ni à enregistrer, pour celle de la veille). */
export function unpackRun(raw: string | null, now: Date): SavedRun | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw);
    const moves = STAY_STRONG_SESSIONS[o.session as SessionKey]?.moves;
    const start = new Date(o.start);
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const past = start.toDateString() === yesterday.toDateString();
    if (!moves || (!past && start.toDateString() !== now.toDateString())) return null;
    if (typeof o.id !== 'string') return null;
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
    // Rien de commencé, tout passé, ou (la veille) rien de fait : rien à proposer.
    const nothing = !results.length && set === 1;
    if (nothing && (past || !index || index === moves.length)) return null;
    const last = o.last ? new Date(o.last) : null;
    return {
      session: o.session,
      index,
      set,
      results,
      start,
      id: o.id,
      ...(last && !Number.isNaN(last.getTime()) ? { last } : {}),
      ...(o.full === true ? { full: true } : {}),
      ...(o.soft === true ? { soft: true } : {}),
      ...(o.frozen ? { frozen: o.frozen } : {}),
      ...(typeof o.painId === 'string' ? { painId: o.painId } : {}),
    };
  } catch {
    return null;
  }
}
