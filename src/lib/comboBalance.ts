// comboBalance.ts — ⚖️ L'ÉQUILIBRE À L'INTÉRIEUR D'UN GROUPE (Défi 360 « par groupe »).
//
// Dans ce mode, les séries d'un groupe se répartissent librement entre ses exos : rien
// n'empêche de tout faire dans un seul sens. Trois groupes mêlent deux travaux différents :
//  • le TIRAGE : vertical (tractions, tirage vertical) et horizontal (rowings) ;
//  • la CHARNIÈRE : fessiers (ponts, hip thrust) et ischios (soulevés de terre, leg curl) ;
//  • « ÉPAULES & MOLLETS » : deux muscles sans rapport sous un même objectif.
// On les COMPTE et on conseille, sans rien bloquer : ni l'avancement ni l'XP n'en dépendent.
//
// La prise (pronation, supination, neutre) ne sépare pas deux côtés : ce sont des variantes du
// même tirage. Pur/testable.
import { variantFamilyKey } from '@/data/combo';

export type ComboSide =
  'vertical' | 'horizontal' | 'glutes' | 'hamstrings' | 'shoulders' | 'calves';

export interface ComboBalanceEntry {
  exercise_id: string;
  muscle_primary?: string | null;
  /** Séries faites sur cet exo (0 à la création). */
  sets?: number;
}

interface SideRule {
  key: ComboSide;
  label: string;
  icon: string;
  /** Le sens n'a aucun exercice au menu. */
  missing: string;
  /** Il manque de séries face à l'autre sens. */
  catchUp: string;
}

interface SlotRule {
  sides: [SideRule, SideRule];
  /** Ni l'un ni l'autre au menu. */
  neither: string;
}

const RULES: Record<string, SlotRule> = {
  pull: {
    sides: [
      {
        key: 'vertical',
        label: 'Vertical',
        icon: '↕',
        missing: 'Aucune traction ni tirage vertical au menu : le grand dorsal travaillera moins.',
        catchUp: 'pense à des tractions',
      },
      {
        key: 'horizontal',
        label: 'Horizontal',
        icon: '↔',
        missing: 'Aucun rowing au menu : le milieu du dos travaillera moins.',
        catchUp: 'pense à des rowings',
      },
    ],
    neither: 'Ni traction ni rowing au menu : le dos travaillera peu.',
  },
  hinge: {
    sides: [
      {
        key: 'glutes',
        label: 'Fessiers',
        icon: '🍑',
        missing:
          'Aucun pont fessier ni hip thrust au menu : les fessiers travailleront moins.',
        catchUp: 'pense aux fessiers (pont fessier, hip thrust)',
      },
      {
        key: 'hamstrings',
        label: 'Ischios',
        icon: '🦵',
        missing:
          'Aucun soulevé de terre ni leg curl au menu (soulevé de terre roumain, par exemple) : l’arrière des cuisses travaillera moins.',
        catchUp: 'pense aux ischios (soulevé de terre roumain, leg curl)',
      },
    ],
    neither: 'Rien au menu ne cible les fessiers ni les ischios.',
  },
  shoulders: {
    sides: [
      {
        key: 'shoulders',
        label: 'Épaules',
        icon: '🏋️',
        missing: 'Aucun exercice d’épaules au menu : ce groupe ne les travaillera pas.',
        catchUp: 'pense aux épaules',
      },
      {
        key: 'calves',
        label: 'Mollets',
        icon: '🦶',
        missing: 'Aucun exercice de mollets au menu : ce groupe ne les travaillera pas.',
        catchUp: 'pense aux mollets',
      },
    ],
    neither: 'Ni épaules ni mollets au menu.',
  },
};

/** Charnière : les familles de variantes, plus les exos isolés. Un exo qui sollicite les deux
 *  à parts comparables (swing) n'est d'aucun côté. */
const GLUTE_EXOS = ['ex_glute_machine', 'ex_abductors'];
const HAMSTRING_EXOS = ['ex_deadlift', 'ex_leg_curl'];

/** Au-delà de cette part des séries d'un seul côté, on le dit. */
const LOPSIDED_SHARE = 0.75;

/** De quel côté tombe un exo dans son groupe ; `null` = aucun (pull-over, superman…). */
export function comboSideOf(slot: string, entry: ComboBalanceEntry): ComboSide | null {
  if (slot === 'pull') {
    // Les familles de variantes font foi : une variante ajoutée est classée sans rien écrire ici.
    const family = variantFamilyKey(entry.exercise_id);
    if (family === 'ex_pullup') return 'vertical';
    if (family === 'ex_row_barbell') return 'horizontal';
    return null;
  }
  if (slot === 'hinge') {
    const family = variantFamilyKey(entry.exercise_id);
    if (family === 'ex_glute_bridge' || GLUTE_EXOS.includes(entry.exercise_id)) return 'glutes';
    if (family === 'ex_romanian_deadlift' || HAMSTRING_EXOS.includes(entry.exercise_id))
      return 'hamstrings';
    return null;
  }
  if (slot === 'shoulders') {
    if (entry.muscle_primary === 'épaules') return 'shoulders';
    if (entry.muscle_primary === 'mollets') return 'calves';
  }
  return null;
}

export interface ComboGroupBalance {
  sides: { key: ComboSide; label: string; icon: string; menu: number; sets: number }[];
  /** Séries faites sur des exos du groupe qui ne sont d'aucun côté. */
  others: number;
  advice: string | null;
}

/** `create` : on compose le menu, parmi les exos `offered` au choix. `run` : on lit les séries
 *  faites vers l'objectif du groupe ; `complete` = groupe bouclé ou défi clos. */
export type ComboBalanceWhen =
  | { when: 'create'; offered: readonly ComboBalanceEntry[] }
  | { when: 'run'; target: number; complete: boolean };

/** Le repère d'un groupe, ou `null` si ce groupe n'en a pas. */
export function comboGroupBalance(
  slot: string,
  entries: readonly ComboBalanceEntry[],
  moment: ComboBalanceWhen,
): ComboGroupBalance | null {
  const rule = RULES[slot];
  if (!rule) return null;
  // ⚠️ Un sens qu'on ne PEUT pas choisir (zone « haut » ou « bas », exos pris par un autre
  // défi) : réclamer des mollets à qui a exclu les jambes serait faux — aucun repère.
  if (
    moment.when === 'create' &&
    rule.sides.some((r) => !moment.offered.some((e) => comboSideOf(slot, e) === r.key))
  )
    return null;
  const sides = rule.sides.map((r) => {
    const mine = entries.filter((e) => comboSideOf(slot, e) === r.key);
    return {
      key: r.key,
      label: r.label,
      icon: r.icon,
      menu: mine.length,
      sets: mine.reduce((a, e) => a + (e.sets ?? 0), 0),
    };
  });
  const counted = sides.reduce((a, s) => a + s.sets, 0);
  const others = entries.reduce((a, e) => a + (e.sets ?? 0), 0) - counted;
  return { sides, others, advice: adviceFor(rule, sides, entries.length, moment) };
}

function adviceFor(
  rule: SlotRule,
  sides: ComboGroupBalance['sides'],
  menuSize: number,
  moment: ComboBalanceWhen,
): string | null {
  if (!menuSize || (moment.when === 'run' && moment.complete)) return null;
  const absent = sides.flatMap((s, i) => (s.menu ? [] : [rule.sides[i]!]));
  if (absent.length) {
    // ⚠️ Pendant le défi, le menu ne se change plus (et la zone choisie n'est pas gardée) : un
    // conseil resterait affiché sans rien à faire. La pastille à zéro suffit.
    if (moment.when === 'run') return null;
    const text = absent.length > 1 ? rule.neither : absent[0]!.missing;
    // Espaces insécables : les guillemets ne se séparent pas du mot à la coupure de ligne.
    return `${text} «\u00a0Modifier\u00a0» permet d’en ajouter.`;
  }
  if (moment.when !== 'run') return null;
  const counted = sides[0]!.sets + sides[1]!.sets;
  // Pas avant la moitié du volume : 1 série sur 14 est toujours « 100 % d'un seul côté ».
  if (counted < Math.ceil(moment.target / 2)) return null;
  const heavy = sides.findIndex((s) => s.sets > counted * LOPSIDED_SHARE);
  if (heavy < 0) return null;
  const light = rule.sides[1 - heavy]!;
  return `${sides[heavy]!.label} : plus des trois quarts de tes séries. Pour équilibrer, ${light.catchUp}.`;
}
