// « Rester fort » : la marche (pur, testable). Ce sont des sorties cardio ordinaires
// (`cardio_logs`, « marche » ou « rando ») : l'historique, l'export et la suppression les
// couvrent déjà. La durée suffit, le reste est facultatif.

import { SCHEMA_VERSION, type CardioActivity, type CardioLog } from './types';
import { weekOf } from './stayStrong';

export const WALK_KINDS: { id: CardioActivity; label: string; icon: string }[] = [
  { id: 'marche', label: 'Balade', icon: 'directions_walk' },
  { id: 'rando', label: 'Randonnée', icon: 'hiking' },
];
export const WALK_MINUTES: readonly number[] = [20, 30, 45, 60, 90, 120];
const MAX_MINUTES = 720;
const MAX_KM = 100;
const MAX_CLIMB = 4000;
/** Repère de l'OMS : au moins 150 minutes d'activité modérée par semaine. */
export const WALK_WEEK_GOAL = 150;

export interface WalkForm {
  /** Fixé à l'ouverture : un second envoi ne crée pas une seconde sortie. */
  id: string;
  activity: CardioActivity;
  minutes: number;
  km: string;
  climb: string;
  /** 0 = aujourd'hui, 1 = hier. */
  ago: number;
}

export const clampMinutes = (n: number): number => Math.min(MAX_MINUTES, Math.max(5, n));

/** Une saisie libre (virgule acceptée) : `undefined` si vide, `null` si illisible ou hors
 *  bornes. */
export function parseAmount(raw: string, max: number): number | null | undefined {
  const text = raw.trim().replace(',', '.');
  if (!text) return undefined;
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
}

/** La sortie à enregistrer, ou null si une valeur ne se comprend pas. */
export function buildWalk(form: WalkForm, now: Date): CardioLog | null {
  const km = parseAmount(form.km, MAX_KM);
  const climb = parseAmount(form.climb, MAX_CLIMB);
  if (km === null || climb === null) return null;
  if (!(form.minutes > 0 && form.minutes <= MAX_MINUTES)) return null;
  const at = new Date(now);
  at.setDate(at.getDate() - form.ago);
  return {
    schema_version: SCHEMA_VERSION,
    type: 'cardio_log',
    id: form.id,
    activity: form.activity,
    duration_min: Math.round(form.minutes),
    performed_at: at.toISOString(),
    ...(km ? { distance_km: km } : {}),
    ...(climb ? { elevation_m: Math.round(climb) } : {}),
  };
}

/** Les marches de la semaine (lundi à dimanche), la plus récente d'abord. */
export function walkWeek(logs: readonly CardioLog[], now: Date) {
  const week = weekOf(now);
  const walks = logs
    .filter((l) => WALK_KINDS.some((k) => k.id === l.activity))
    .filter((l) => l.performed_at && weekOf(new Date(l.performed_at)) === week)
    .sort((a, b) => b.performed_at!.localeCompare(a.performed_at!));
  return { walks, minutes: walks.reduce((sum, l) => sum + (l.duration_min ?? 0), 0) };
}
