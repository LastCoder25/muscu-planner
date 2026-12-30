// 💡 « MA JOURNÉE » (v1.411.0 ; demandé : « 13 séries par jour, dis-moi quoi faire : une traction, un
// deadlift, un biceps… »). Défi 360 « PAR GROUPE » seulement : les exos n'y ont pas de cible, donc
// aucun quota par exo n'existait (`comboDayQuota` les écarte). Le mode « par exercice » a déjà son
// quota dans la préparation de séance.
//
// RÈGLE : un groupe doit avoir fait `objectif × jours écoulés ÷ durée` séries ce soir. La part du jour
// = cela, moins les séries faites AVANT aujourd'hui — donc STABLE pendant la journée (elle ne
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
import { isOffDay } from '@/lib/comboOffDays';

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
  /** Ce qu'il reste à faire aujourd'hui : la somme de ce que la liste propose encore. */
  remaining: number;
  /** Toutes les séries saisies aujourd'hui, qu'elles aient été conseillées ou non. */
  doneToday: number;
}

/** Tolérance des flottants (7 × 3 ÷ 7 ne doit pas valoir 3,0000000000000004). */
const EPS = 1e-9;
const doneOn = (leg: ComboLeg, day: string) => legSets(leg).filter((s) => s.date === day).length;

/** Le plan du jour, ou `null` : pas un défi « par groupe », pas actif, pas commencé, ou rien à faire. */
export function comboDayPlan(
  c: ComboChallenge,
  today: string,
  demandingIds: ReadonlySet<string> = new Set(),
): DayPlan | null {
  if (c.status !== 'active' || comboMode(c) !== 'group') return null;
  const pace = comboPace(c, today);
  if (pace.day <= 0 || isOffDay(c, today)) return null; // jour indisponible : rien à conseiller
  const cap = comboDayCap(c);

  // 1. Part EXACTE de chaque groupe (fractionnaire) et ce qu'il peut encore recevoir.
  const all = comboGoals(c)
    .filter((g) => g.legs.length)
    .map((g) => {
      const doneToday = g.legs.reduce((a, l) => a + doneOn(l, today), 0);
      const before = g.done - doneToday;
      const ideal = (g.target * pace.day) / pace.days - before;
      let room = Math.min(g.target - before, COMBO_QUOTA_MAX_SETS);
      if (cap !== null) room = Math.min(room, cap);
      return { g, doneToday, ideal, room, need: 0 };
    });
  const rows = all.filter((r) => r.ideal > EPS && r.room > 0);

  // 2. LE TOTAL EST ARRONDI UNE SEULE FOIS (v1.414.0 ; signalé : « 16 séries conseillées pour 13 par jour
  // + 2 de la veille »). Arrondir chaque groupe à l'entier supérieur ajoutait jusqu'à une série par
  // groupe. Puis on le répartit : d'abord la partie entière de chaque groupe, et chaque série restante
  // va au groupe qui a le plus de retard (plus grand reste), dans la limite de ce qu'il peut recevoir.
  let left = Math.min(
    rows.reduce((a, r) => a + r.room, 0),
    Math.ceil(rows.reduce((a, r) => a + r.ideal, 0) - EPS),
  );
  for (const r of rows) {
    r.need = Math.min(r.room, Math.floor(r.ideal + EPS));
    left -= r.need;
  }
  while (left > 0) {
    const next = rows
      .filter((r) => r.need < r.room)
      .sort((a, b) => b.ideal - b.need - (a.ideal - a.need))[0];
    if (!next) break;
    next.need += 1;
    left -= 1;
  }

  // 2 bis. LES SÉRIES « EN PLUS » RÉDUISENT LE TOTAL DU JOUR (v1.421.0 ; demandé : « réduis aussi le
  // total du jour »). Une série faite aujourd'hui dans un groupe qui n'avait aucune part (déjà en avance),
  // ou au-delà de la part d'un groupe, vaut pour la journée : elle retire une série à celui des autres
  // groupes qui en a le plus à faire (jamais sous ce qui y est déjà fait).
  let credit =
    all.filter((r) => !rows.includes(r)).reduce((a, r) => a + r.doneToday, 0) +
    rows.reduce((a, r) => a + Math.max(0, r.doneToday - r.need), 0);
  while (credit > 0) {
    const next = rows
      .filter((r) => r.need > r.doneToday)
      .sort((a, b) => b.need - b.doneToday - (a.need - a.doneToday))[0];
    if (!next) break;
    next.need -= 1;
    credit -= 1;
  }

  // 3. Les exos de chaque groupe.
  const items: DayPlanItem[] = [];
  const groups: DayPlanGroup[] = [];
  for (const { g, doneToday, need } of rows) {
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
    // 🔄 LE PLAN SUIT CE QUI EST FAIT (v1.420.0 ; demandé : « si je fais une série d'un exo qui n'est pas
    // listé, le bouton doit le prendre en compte »). Une série faite sur un exo hors plan, ou au-delà de
    // sa part, vient en déduction de la part du groupe : elle apparaît dans la liste (cochée) et ce qu'il
    // reste à faire fond d'autant — en commençant par les exos les moins prioritaires. Le total du jour
    // ne bouge pas (la part du groupe reste la même).
    const final = new Map<string, number>();
    for (const { leg } of order) {
      const p = share.get(leg.exercise_id) ?? 0;
      const d = doneOn(leg, today);
      if (p || d) final.set(leg.exercise_id, Math.max(p, d));
    }
    let excess = [...final.values()].reduce((a, n) => a + n, 0) - need;
    for (const { leg } of [...order].reverse()) {
      if (excess <= 0) break;
      const n = final.get(leg.exercise_id);
      if (n === undefined) continue;
      const cut = Math.min(excess, n - doneOn(leg, today));
      if (cut > 0) {
        final.set(leg.exercise_id, n - cut);
        excess -= cut;
      }
    }
    for (const { leg } of order) {
      const sets = final.get(leg.exercise_id);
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
  const logged = all.reduce((a, r) => a + r.doneToday, 0);
  // Tout a pu être couvert par des séries hors liste : la journée est bouclée, la tuile reste.
  if (!items.length && !logged) return null;

  items.sort(
    (a, b) => Number(b.demanding) - Number(a.demanding) || comboSlotRank(a.slot) - comboSlotRank(b.slot),
  );
  groups.sort((a, b) => comboSlotRank(a.slot) - comboSlotRank(b.slot));
  const total = groups.reduce((a, g) => a + g.need, 0);
  const done = groups.reduce((a, g) => a + g.done, 0);
  return { items, groups, total, done, remaining: total - done, doneToday: logged };
}
