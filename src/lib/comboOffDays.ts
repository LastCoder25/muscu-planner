// 📅 JOURS INDISPONIBLES D'UN DÉFI 360 (v1.415.0 ; demandé : « la semaine de Noël, un jour où je suis dans
// la voiture : soit j'annule les séries de ce jour, soit je les répartis sur les jours qu'il reste »).
// Chaque jour déclaré a SON choix, rangé dans `config.off_days` (jsonb, aucune migration) :
//  · `spread` (reporter) : les objectifs ne bougent pas, le jour sort du calendrier → le même volume
//    se répartit sur moins de jours (le rythme du jour monte) ;
//  · `skip` (annuler)    : le jour sort du calendrier ET les objectifs baissent d'autant
//    (`durée − jours annulés` sur `durée`) : le rythme par jour ne change pas.
// Dans les deux cas, ce que lisent le rythme (`comboPace`), le quota du jour et « Ma journée » est le
// nombre de JOURS ACTIFS : `activeDayCount` / `activeElapsed`. Rien n'est jamais perdu : les objectifs
// d'origine sont gardés (`base_targets`) et retirer un jour les remet. Pur, testé.
// ⚠️ N'importe que des TYPES de `combo.ts` (qui importe ce module) : pas de dépendance circulaire.
import type { ComboChallenge, ComboLeg } from '@/lib/combo';
import { addDaysUtcIso } from '@/lib/startDate';

export type OffMode = 'skip' | 'spread';
export interface OffDay {
  date: string;
  mode: OffMode;
}
/** Objectifs d'origine, gardés tant qu'un jour est annulé : par groupe (mode groupe) ou par exo. */
interface BaseTargets {
  groups?: Record<string, number>;
  legs?: Record<string, number>;
}

/** Les dates du défi, du premier au dernier jour. */
export function comboDates(c: Pick<ComboChallenge, 'start_date' | 'duration_days'>): string[] {
  const n = Math.max(1, Math.round(c.duration_days));
  return Array.from({ length: n }, (_, i) => addDaysUtcIso(c.start_date, i));
}

/** Les jours indisponibles VALIDES (dans le défi, sans doublon), par date. */
export function offDaysOf(c: ComboChallenge): OffDay[] {
  const raw = c.config?.off_days;
  if (!Array.isArray(raw)) return [];
  const inside = new Set(comboDates(c));
  const seen = new Set<string>();
  const out: OffDay[] = [];
  for (const o of raw as Partial<OffDay>[]) {
    if (!o || typeof o.date !== 'string' || !inside.has(o.date) || seen.has(o.date)) continue;
    seen.add(o.date);
    out.push({ date: o.date, mode: o.mode === 'skip' ? 'skip' : 'spread' });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export const isOffDay = (c: ComboChallenge, date: string): boolean =>
  offDaysOf(c).some((o) => o.date === date);

/** Jours où l'on s'entraîne : la durée moins les jours indisponibles (jamais moins de 1). */
export function activeDayCount(c: ComboChallenge): number {
  return Math.max(1, Math.max(1, Math.round(c.duration_days)) - offDaysOf(c).length);
}

/** Jours ACTIFS écoulés, aujourd'hui compris (0 avant le départ, jamais au-delà du total). */
export function activeElapsed(c: ComboChallenge, today: string): number {
  if (today < c.start_date) return 0;
  const off = new Set(offDaysOf(c).map((o) => o.date));
  const n = comboDates(c).filter((d) => d <= today && !off.has(d)).length;
  return Math.min(activeDayCount(c), n);
}

/** Pourquoi on ne peut pas déclarer ce jour, ou `null` s'il peut l'être. */
export function offDayBlocker(c: ComboChallenge, date: string, today: string): string | null {
  if (c.status !== 'active') return 'Le défi n’est plus en cours.';
  if (!comboDates(c).includes(date)) return 'Ce jour n’est pas dans le défi.';
  if (date < today) return 'Ce jour est déjà passé : ses séries sont comptées telles quelles.';
  if (isOffDay(c, date)) return 'Ce jour est déjà indisponible.';
  if (activeDayCount(c) <= 1) return 'Il faut garder au moins un jour pour s’entraîner.';
  return null;
}

/** Les cibles à poser sur le défi : celles d'origine, réduites au prorata des jours ANNULÉS. */
function scaled(base: number, duration: number, skipped: number): number {
  return skipped <= 0 ? base : Math.max(1, Math.round((base * (duration - skipped)) / duration));
}

export interface OffDaysPatch {
  config: NonNullable<ComboChallenge['config']>;
  legs: ComboLeg[];
}

/** Applique une nouvelle liste de jours indisponibles : la liste elle-même, et les cibles — recalculées
 *  depuis les objectifs d'ORIGINE (gardés à la première annulation), donc retirer un jour les remet.
 *  Renvoie la config et les exos à enregistrer ; ne modifie pas le défi reçu. */
export function applyOffDays(c: ComboChallenge, offDays: readonly OffDay[]): OffDaysPatch {
  const cfg: NonNullable<ComboChallenge['config']> = { ...(c.config ?? {}) };
  const duration = Math.max(1, Math.round(c.duration_days));
  const skipped = offDays.filter((o) => o.mode === 'skip').length;
  const prev = c.config?.base_targets;
  const base: BaseTargets = prev ?? {
    ...(cfg.groups ? { groups: Object.fromEntries(cfg.groups.map((g) => [g.slot, g.target])) } : {}),
    legs: Object.fromEntries(c.legs.filter((l) => l.target > 0).map((l) => [l.exercise_id, l.target])),
  };

  if (offDays.length) cfg.off_days = [...offDays];
  else delete cfg.off_days;
  if (cfg.groups && base.groups) {
    cfg.groups = cfg.groups.map((g) => ({ ...g, target: scaled(base.groups![g.slot] ?? g.target, duration, skipped) }));
  }
  if (skipped > 0) cfg.base_targets = base;
  else delete cfg.base_targets;

  const legs = c.legs.map((l) => {
    const b = base.legs?.[l.exercise_id];
    return b !== undefined && l.target > 0 ? { ...l, target: scaled(b, duration, skipped) } : l;
  });
  return { config: cfg, legs };
}
