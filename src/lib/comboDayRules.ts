// 🗓️ RÈGLES DU JOUR D'UN DÉFI 360 (v1.404.0 ; demandé : « des utilisateurs repoussent leurs séries au
// week-end : 33 séries le dimanche, 8 séries du même exo d'affilée »). Deux réglages du DÉFI, tous
// deux ÉTEINTS par défaut (décision de l'utilisateur) et lus dans `config` (jsonb, sans migration) :
//  · `day_cap` — plafond de séries par GROUPE et par jour. INFORMATIF : on affiche « Triceps 4/5
//    aujourd'hui », jamais un blocage, et rien n'est retiré de l'avancement ;
//  · `day_min` — minimum de séries par jour, tous groupes confondus (pastille du bilan).
// Absents (tous les défis d'avant) = aucune règle. Pur, testé.
import { legSets, type ComboChallenge, type ComboLeg } from '@/lib/combo';
import { comboSlot } from '@/data/combo';

/** Valeurs proposées à l'activation, et bornes du réglage. */
export const COMBO_DAY_CAP_DEFAULT = 5;
export const COMBO_DAY_MIN_DEFAULT = 6;
export const COMBO_DAY_RULE_MAX = 20;

const rule = (v: unknown): number | null => {
  const n = typeof v === 'number' ? Math.round(v) : NaN;
  return n >= 1 && n <= COMBO_DAY_RULE_MAX ? n : null;
};
/** Plafond par groupe et par jour, ou `null` (aucun). */
export const comboDayCap = (c: ComboChallenge): number | null => rule(c.config?.day_cap);
/** Minimum par jour, ou `null` (aucun). */
export const comboDayMin = (c: ComboChallenge): number | null => rule(c.config?.day_min);

/** Séries d'un GROUPE faites un jour donné (toutes les séries comptent, mini-séries comprises). */
export function groupSetsOnDay(c: ComboChallenge, slot: string, day: string): number {
  let n = 0;
  for (const l of c.legs) if (l.slot === slot) n += legSets(l).filter((s) => s.date === day).length;
  return n;
}

export interface DayCount {
  /** « Triceps 4/5 aujourd'hui » */
  label: string;
  done: number;
  cap: number;
  /** La série qu'on s'apprête à saisir dépasse le plafond (information, pas un refus). */
  over: boolean;
}
/** Où en est le groupe de cet exo aujourd'hui, si le défi a un plafond. */
export function groupDayCount(
  c: ComboChallenge,
  leg: ComboLeg,
  day: string,
  /** Séries déjà faites mais pas encore écrites dans le défi (séance générée en cours). */
  pending = 0,
): DayCount | null {
  const cap = comboDayCap(c);
  if (cap === null) return null;
  const done = groupSetsOnDay(c, leg.slot, day) + pending;
  const name = comboSlot(leg.slot)?.label ?? leg.slot;
  return { label: `${name} ${done}/${cap} aujourd’hui`, done, cap, over: done >= cap };
}

/** Un jour atteint-il le minimum ? Sans minimum, jamais (rien à valider). */
export const dayMinMet = (total: number, min: number | null): boolean =>
  min !== null && total >= min;

/** 🛡️ Rappel avant un exo EXIGEANT : une seule fois par jour et par exo (avant la 1re série du
 *  jour), et seulement si le joueur ne l'a pas coupé. */
export function demandingReminderDue(
  leg: ComboLeg,
  day: string,
  demandingIds: ReadonlySet<string>,
  enabled: boolean,
  /** Séries de cet exo déjà faites dans la séance en cours, pas encore écrites dans le défi. */
  pending = 0,
): boolean {
  return (
    enabled &&
    demandingIds.has(leg.exercise_id) &&
    pending === 0 &&
    !legSets(leg).some((s) => s.date === day)
  );
}
