// 💡 « MA JOURNÉE » (v1.411.0 ; demandé : « 13 séries par jour, dis-moi quoi faire : une traction, un
// deadlift, un biceps… »). Défi 360 « PAR GROUPE » seulement : les exos n'y ont pas de cible, donc
// aucun quota par exo n'existait (`comboDayQuota` les écarte). Le mode « par exercice » a déjà son
// quota dans la préparation de séance.
//
// RÈGLE : un groupe doit avoir fait `ceil(objectif × jours écoulés ÷ durée)` séries ce soir. La part
// du jour = cela, moins les séries faites AVANT aujourd'hui — donc STABLE pendant la journée (elle ne
// fond pas à mesure qu'on s'exécute : on coche, on ne recalcule pas). Bornée par ce qui reste de
// l'objectif du groupe, par `COMBO_QUOTA_MAX_SETS` (le surplus de retard reste pour demain, comme le
// quota par exo) et par le plafond du jour du défi s'il existe.
// RÉPARTITION dans un groupe : une série par exo, les exos les moins travaillés d'abord (variété),
// puis on refait un tour si la part dépasse le nombre d'exos. ORDRE du plan : les exos exigeants en
// premier (frais), puis l'ordre des groupes du 360. Conseil seulement : rien n'est écrit. Pur, testé.
import { comboSlot, comboSlotRank } from '@/data/combo';
import {
  COMBO_QUOTA_MAX_SETS,
  comboGoals,
  comboMode,
  comboPace,
  legSets,
  type ComboChallenge,
  type ComboLeg,
} from '@/lib/combo';
import { comboDayCap } from '@/lib/comboDayRules';

interface DayPlanItem {
  leg: ComboLeg;
  slot: string;
  /** Séries conseillées aujourd'hui sur cet exo. */
  sets: number;
  /** Séries déjà faites aujourd'hui sur cet exo (plafonnées à `sets`). */
  done: number;
  demanding: boolean;
}
interface DayPlanGroup {
  slot: string;
  label: string;
  emoji: string;
  /** Part du jour du groupe, et ce qui en est fait (séries du groupe aujourd'hui, plafonnées). */
  need: number;
  done: number;
}
export interface DayPlan {
  items: DayPlanItem[];
  groups: DayPlanGroup[];
  /** Total conseillé aujourd'hui, et ce qui en est fait. */
  total: number;
  done: number;
}

const doneOn = (leg: ComboLeg, day: string) => legSets(leg).filter((s) => s.date === day).length;

/** Le plan du jour, ou `null` : pas un défi « par groupe », pas actif, pas commencé, ou rien à faire. */
export function comboDayPlan(
  c: ComboChallenge,
  today: string,
  demandingIds: ReadonlySet<string> = new Set(),
): DayPlan | null {
  if (c.status !== 'active' || comboMode(c) !== 'group') return null;
  const pace = comboPace(c, today);
  if (pace.day <= 0) return null;
  const cap = comboDayCap(c);

  const items: DayPlanItem[] = [];
  const groups: DayPlanGroup[] = [];
  for (const g of comboGoals(c)) {
    if (!g.legs.length) continue;
    const doneToday = g.legs.reduce((a, l) => a + doneOn(l, today), 0);
    const before = g.done - doneToday;
    const owed = Math.ceil((g.target * pace.day) / pace.days) - before;
    let need = Math.min(owed, g.target - before, COMBO_QUOTA_MAX_SETS);
    if (cap !== null) need = Math.min(need, cap);
    if (need <= 0) continue;

    // Les moins travaillés d'abord (séries d'avant aujourd'hui), à égalité l'ordre du défi.
    const order = g.legs
      .map((leg, i) => ({ leg, i, past: legSets(leg).length - doneOn(leg, today) }))
      .sort((a, b) => a.past - b.past || a.i - b.i);
    const share = new Map<string, number>();
    for (let k = 0; k < need; k++) {
      const { leg } = order[k % order.length]!;
      share.set(leg.exercise_id, (share.get(leg.exercise_id) ?? 0) + 1);
    }
    for (const { leg } of order) {
      const sets = share.get(leg.exercise_id);
      if (!sets) continue;
      items.push({
        leg,
        slot: g.slot,
        sets,
        done: Math.min(sets, doneOn(leg, today)),
        demanding: demandingIds.has(leg.exercise_id),
      });
    }
    const meta = comboSlot(g.slot);
    groups.push({
      slot: g.slot,
      label: meta?.label ?? g.slot,
      emoji: meta?.emoji ?? '💪',
      need,
      done: Math.min(need, doneToday),
    });
  }
  if (!items.length) return null;

  items.sort(
    (a, b) => Number(b.demanding) - Number(a.demanding) || comboSlotRank(a.slot) - comboSlotRank(b.slot),
  );
  groups.sort((a, b) => comboSlotRank(a.slot) - comboSlotRank(b.slot));
  return {
    items,
    groups,
    total: groups.reduce((a, g) => a + g.need, 0),
    done: groups.reduce((a, g) => a + g.done, 0),
  };
}
