// combo.ts — données du Défi 360 (défi combiné hebdo full-body).
// Emplacements par PATTERN musculaire → couverture complète (= 3-4 séances/sem).
// Les composés couvrent plusieurs muscles ; les optionnels ajoutent de l'isolation.
import type { Objective } from '@/lib/types';

/** 🎯 Les objectifs d'un Défi 360 : choisis à la création, rappelés sur le défi. */
export const COMBO_OBJECTIVES: { id: Objective; emoji: string; label: string; sub: string }[] = [
  { id: 'hypertrophie', emoji: '🏛️', label: 'Me sculpter', sub: 'prise de muscle' },
  { id: 'force', emoji: '🥋', label: 'Gagner en force', sub: 'lourd, peu de reps' },
  { id: 'endurance', emoji: '🏃', label: 'Booster mes sports', sub: 'léger, beaucoup de reps' },
  { id: 'perte_de_gras', emoji: '🔥', label: 'Perdre du gras', sub: 'volume et peu de repos' },
  {
    id: 'remise_en_forme',
    emoji: '⚖️',
    label: 'Me remettre en forme',
    sub: 'tout le corps, en douceur',
  },
];

export interface ComboSlot {
  key: string;
  label: string;
  emoji: string;
  muscles: string[]; // valeurs muscle_primary éligibles pour cet emplacement
  essential: boolean; // true = emplacement du full-body de base
  hint: string;
}

export const COMBO_SLOTS: ComboSlot[] = [
  {
    key: 'push',
    label: 'Poussée',
    emoji: '🙌',
    muscles: ['pectoraux'],
    essential: true,
    hint: 'Pecto, triceps, épaules — pompes, dips, développés.',
  },
  {
    key: 'pull',
    label: 'Tirage',
    emoji: '🧗',
    muscles: ['dos'],
    essential: true,
    hint: 'Dos, biceps — tractions, rowing.',
  },
  {
    key: 'squat',
    label: 'Squat',
    emoji: '🦵',
    muscles: ['quadriceps'],
    essential: true,
    hint: 'Quadriceps, fessiers — squats, fentes.',
  },
  {
    key: 'hinge',
    label: 'Charnière',
    emoji: '🍑',
    muscles: ['ischio-jambiers'],
    essential: true,
    hint: 'Ischios, fessiers — hip thrust, good morning.',
  },
  {
    key: 'core',
    label: 'Gainage',
    emoji: '🧘',
    muscles: ['abdominaux'],
    essential: true,
    hint: 'Abdos, gainage — planche, crunch.',
  },
  // Biceps et triceps sont DEUX groupes (demandé : curl + curl marteau d'un côté, dips ou
  // extension de l'autre). Fondus en un seul « Bras », ils partageaient un exo et un
  // volume : choisir un curl interdisait tout travail direct des triceps.
  {
    key: 'biceps',
    label: 'Biceps',
    emoji: '💪',
    muscles: ['biceps'],
    essential: false,
    hint: 'Isolation biceps — curls, curl marteau, tractions en supination.',
  },
  {
    key: 'triceps',
    label: 'Triceps',
    emoji: '🦾',
    muscles: ['triceps'],
    essential: false,
    hint: 'Isolation triceps — extensions, barre au front.',
  },
  // Épaules et mollets sont DEUX groupes (v1.426.0, demandé : « pas du tout le même groupe
  // musculaire ») : réunis, ils partageaient un volume et les épaules en recevaient peu.
  {
    key: 'delts',
    label: 'Épaules',
    emoji: '🏋️',
    muscles: ['épaules'],
    essential: false,
    hint: 'Développés et élévations.',
  },
  {
    key: 'calves',
    label: 'Mollets',
    emoji: '🦶',
    muscles: ['mollets'],
    essential: false,
    hint: 'Montées sur la pointe des pieds.',
  },
];

// Emplacements RETIRÉS, encore portés par les 360 créés avant : on les relit (libellé,
// emoji, muscles, ordre) sans plus jamais les proposer à la création.
const LEGACY_SLOTS: (ComboSlot & { after: string })[] = [
  {
    key: 'arms',
    label: 'Bras',
    emoji: '💪',
    muscles: ['biceps', 'triceps'],
    essential: false,
    hint: 'Isolation bras — curls, extensions.',
    after: 'biceps', // se range là où il vivait : avec les bras
  },
  {
    key: 'shoulders',
    label: 'Épaules & mollets',
    emoji: '🏋️',
    muscles: ['épaules', 'mollets'],
    essential: false,
    hint: 'Finitions — élévations, mollets.',
    after: 'delts',
  },
];

export function comboSlot(key: string): ComboSlot | undefined {
  return COMBO_SLOTS.find((s) => s.key === key) ?? LEGACY_SLOTS.find((s) => s.key === key);
}

/** Rang d'affichage d'un emplacement (ordre de `COMBO_SLOTS`) ; un emplacement retiré prend
 *  le rang de celui qui le remplace, un inconnu passe en dernier. */
export function comboSlotRank(key: string): number {
  const at = (k: string) => COMBO_SLOTS.findIndex((s) => s.key === k);
  const i = at(LEGACY_SLOTS.find((s) => s.key === key)?.after ?? key);
  return i < 0 ? COMBO_SLOTS.length : i;
}

// Emplacements INTERCHANGEABLES quand on change d'exo en cours de Défi 360. Par défaut un
// exo ne se remplace que dans son groupe ; seules les JAMBES sont ouvertes entre elles
// (squats sautés → soulevé de terre roumain, demandé par l'utilisateur) : Squat et
// Charnière travaillent le même bas du corps, et y basculer ne vide pas un groupe du haut.
// Le volume change quand même de muscle (quadriceps → ischios) : l'écran le dit.
const SWAP_FAMILIES: string[][] = [['squat', 'hinge']];

/** Les emplacements vers lesquels un exo de `slotKey` peut basculer (lui compris). */
export function swapSlotsOf(slotKey: string): string[] {
  return SWAP_FAMILIES.find((f) => f.includes(slotKey)) ?? [slotKey];
}

// Familles de MOUVEMENT : mêmes gestes déclinés en versions différentes (assistée,
// élastique, sur les genoux, à la barre / aux haltères / au poids du corps…).
// Deux exos d'une même famille = le même mouvement → redondants : on ne les propose
// jamais ensemble (Défi 360 : exclusifs dans un emplacement ; challenges : un seul
// défi par mouvement). Chaque groupe = ids d'un même mouvement.
const EXERCISE_VARIANT_FAMILIES: string[][] = [
  // Pompes : toutes les variations de pompes au sol.
  [
    'ex_pushup',
    'ex_pushup_knees',
    'ex_diamond_pushup',
    'ex_pike_pushup',
    'ex_pushup_incline',
    'ex_pushup_decline',
    'ex_pushup_wide',
    'ex_pushup_archer',
    'ex_pushup_hold', // tenu en bas
  ],
  ['ex_dips', 'ex_dips_assisted', 'ex_dips_bench'], // dips / assistés (élastique) / sur banc
  // Tractions / tirage vertical (tractions, assistées élastique, tirage machine).
  [
    'ex_pullup',
    'ex_pullup_assisted',
    'ex_lat_pulldown',
    'ex_chinup',
    'ex_chinup_biceps',
    'ex_pullup_neutral',
    'ex_pullup_wide',
    'ex_chinup_hold', // tenue menton au-dessus de la barre
  ],
  // Squat : au poids du corps, chargé, élastique, goblet.
  [
    'ex_squat_barbell',
    'ex_bw_squat',
    'ex_band_squat',
    'ex_kb_goblet_squat',
    'ex_goblet_squat_db',
    'ex_squat_sumo',
    'ex_squat_pistol_assisted',
    'ex_squat_hold', // tenu en bas
  ],
  // Fentes : avant, arrière, marchées, bulgare (pied arrière surélevé).
  ['ex_bw_lunge', 'ex_lunge_reverse', 'ex_lunge_walking', 'ex_squat_bulgarian'],
  // Pont fessier : deux jambes, une jambe, hip thrust, tenue statique.
  [
    'ex_glute_bridge',
    'ex_glute_bridge_single',
    'ex_hip_thrust',
    'ex_glute_bridge_hold',
    'ex_glute_bridge_single_hold',
  ],
  // Superman : en reps (lombaires) / tenu (gainage dorsal).
  ['ex_superman', 'ex_superman_hold'],
  // Soulevé de terre roumain : deux jambes / une jambe.
  ['ex_romanian_deadlift', 'ex_rdl_single'],
  // Rowing / tirage horizontal (barre, haltère, kettlebell, élastique, machine).
  [
    'ex_row_barbell',
    'ex_row_dumbbell',
    'ex_kb_row',
    'ex_band_row',
    'ex_seated_row',
    'ex_row_bent_supinated',
  ],
  // Curl biceps (barre, haltères, élastique).
  [
    'ex_curl_barbell',
    'ex_curl_dumbbell',
    'ex_band_curl',
    'ex_curl_ez',
    'ex_curl_concentration',
    'ex_curl_incline',
    'ex_curl_preacher_ez',
    'ex_curl_hold', // tenu à 90° (haltères)
    'ex_curl_ez_hold', // tenu à 90° (barre Z)
  ],
  // Triceps au front (barre droite / barre EZ).
  ['ex_skullcrusher', 'ex_skullcrusher_ez'],
  // Extension triceps à la poulie / élastique.
  ['ex_triceps_pushdown', 'ex_band_pushdown'],
  // Développé couché à plat (barre, haltères).
  ['ex_bench_barbell', 'ex_bench_dumbbell'],
  // Développé incliné (haltères, machine).
  ['ex_incline_dumbbell', 'ex_incline_machine'],
  // Développé épaules (haltères, kettlebell, militaire barre).
  ['ex_shoulder_press_db', 'ex_kb_press', 'ex_ohp_barbell', 'ex_arnold_press'],
  // Élévations latérales (haltères / élastique).
  ['ex_lateral_raise', 'ex_lateral_raise_band', 'ex_lateral_raise_hold'],
  // Gainage de face / latéral, et leurs variantes de levier (migr. 0121).
  [
    'ex_plank',
    'ex_plank_side',
    'ex_plank_knees',
    'ex_plank_high',
    'ex_plank_feet',
    'ex_plank_long',
    'ex_plank_high_long',
    'ex_plank_side_hand',
  ],
  // Roue abdominale : sur les genoux / debout (migr. 0122).
  ['ex_ab_wheel_knees', 'ex_ab_wheel'],
  // Crunch / bicycle crunch.
  ['ex_crunch', 'ex_bicycle_crunch'],
  // Relevé de jambes : suspendu / au sol.
  [
    'ex_hanging_leg_raise',
    'ex_leg_raise_floor',
    'ex_knee_raise_hold',
    'ex_leg_raise_hold',
    // Relevés de genoux (migr. 0123) : plus faciles que les jambes tendues.
    'ex_knee_raise_floor',
    'ex_knee_raise_floor_hold',
    'ex_knee_raise_hanging',
    'ex_leg_raise_hang_hold', // jambes tendues tenues, suspendu (migr. 0124)
  ],
  // Mollets debout (machine / poids du corps).
  ['ex_calf_raise', 'ex_calf_raise_bw', 'ex_calf_raise_single', 'ex_calf_raise_hold'],
];

// id de variante → clé de famille (= 1er id du groupe). Absent = pas de variante.
const VARIANT_FAMILY_OF: Record<string, string> = Object.fromEntries(
  EXERCISE_VARIANT_FAMILIES.flatMap((fam) => fam.map((id) => [id, fam[0] as string])),
);

/** Clé de famille de variantes d'un exo (lui-même si pas de variante). Deux exos
 *  de même clé sont le même mouvement à difficultés différentes → exclusifs. */
export function variantFamilyKey(exerciseId: string): string {
  return VARIANT_FAMILY_OF[exerciseId] ?? exerciseId;
}

// Rang d'un exo dans sa famille (0 = l'exo de base, listé en premier).
const VARIANT_RANK: Record<string, number> = Object.fromEntries(
  EXERCISE_VARIANT_FAMILIES.flatMap((fam) => fam.map((id, i) => [id, i])),
);

/** 🧩 RANGE LES VARIANTES À CÔTÉ DE LEUR EXO DE BASE dans une liste de choix (v1.364.0 ; demandé :
 *  « mets les variantes proches de l'exo de base dans les listings »). Une famille de variantes
 *  (`EXERCISE_VARIANT_FAMILIES`) forme un bloc posé À LA PLACE DE SON PREMIER MEMBRE de la liste
 *  d'entrée — donc l'ordre voulu par l'écran (favoris en tête, récents, pertinence…) est conservé
 *  d'une famille à l'autre — et ses membres s'y suivent dans l'ordre de la famille (l'exo de base
 *  d'abord, puis ses variantes). Un exo sans variante ne bouge pas. Pur, copie. ⚠️ Pour l'AFFICHAGE :
 *  une présélection (« les 2 premiers exos du groupe ») doit garder l'ordre d'origine, où un favori
 *  passe avant sa famille. */
export function groupVariantFamilies<T extends { id: string }>(list: readonly T[]): T[] {
  return groupVariantFamiliesBy(list, (e) => e.id);
}
/** Idem pour une liste dont les éléments ne portent pas l'identifiant à la racine (`{ ex, tag }`). */
export function groupVariantFamiliesBy<T>(list: readonly T[], idOf: (e: T) => string): T[] {
  const blocks = new Map<string, T[]>();
  for (const e of list) {
    const key = variantFamilyKey(idOf(e));
    const block = blocks.get(key);
    if (block) block.push(e);
    else blocks.set(key, [e]);
  }
  const out: T[] = [];
  for (const block of blocks.values())
    out.push(
      ...[...block].sort((a, b) => (VARIANT_RANK[idOf(a)] ?? 0) - (VARIANT_RANK[idOf(b)] ?? 0)),
    );
  return out;
}

// ── 🪜 L'ESCALIER DE DIFFICULTÉ D'UNE FAMILLE (v1.393.0 ; demandé par l'utilisateur : « je ne sais
// pas lesquels représentent quelle difficulté… regrouper les exercices avec leurs variantes, du
// plus facile au plus dur : pompes sur les genoux, puis normales, puis… ») ──────────────────────
//
// ⚠️ Un ORDRE ÉDITORIAL, du plus facile au plus dur, fait à la main : la colonne `difficulty` de la
// base (1 à 3) est trop grossière pour ranger 9 sortes de pompes. Il ne dit pas « combien de
// charge » mais « quel cran vient avant quel autre ». Une famille SANS escalier (rowing, curl, développés :
// des variantes de MATÉRIEL, pas de difficulté) se regroupe sans numéros. Les tests verrouillent
// qu'un escalier contient EXACTEMENT les membres de sa famille.
const LADDERS: Record<string, string[]> = {
  ex_pushup: [
    'ex_pushup_knees',
    'ex_pushup_incline',
    'ex_pushup',
    'ex_pushup_hold',
    'ex_pushup_wide',
    'ex_diamond_pushup',
    'ex_pushup_decline',
    'ex_pike_pushup',
    'ex_pushup_archer',
  ],
  ex_dips: ['ex_dips_bench', 'ex_dips_assisted', 'ex_dips'],
  ex_pullup: [
    'ex_lat_pulldown',
    'ex_pullup_assisted',
    'ex_chinup',
    'ex_chinup_biceps',
    'ex_pullup_neutral',
    'ex_pullup',
    'ex_pullup_wide',
    'ex_chinup_hold',
  ],
  ex_squat_barbell: [
    'ex_bw_squat',
    'ex_squat_hold',
    'ex_band_squat',
    'ex_kb_goblet_squat',
    'ex_goblet_squat_db',
    'ex_squat_sumo',
    'ex_squat_barbell',
    'ex_squat_pistol_assisted',
  ],
  ex_bw_lunge: ['ex_bw_lunge', 'ex_lunge_reverse', 'ex_lunge_walking', 'ex_squat_bulgarian'],
  ex_glute_bridge: [
    'ex_glute_bridge',
    'ex_glute_bridge_hold',
    'ex_glute_bridge_single',
    'ex_glute_bridge_single_hold',
    'ex_hip_thrust',
  ],
  ex_superman: ['ex_superman', 'ex_superman_hold'],
  ex_romanian_deadlift: ['ex_romanian_deadlift', 'ex_rdl_single'],
  ex_plank: [
    'ex_plank_knees',
    'ex_plank',
    'ex_plank_high',
    'ex_plank_side',
    'ex_plank_side_hand',
    'ex_plank_feet',
    'ex_plank_long',
    'ex_plank_high_long',
  ],
  ex_ab_wheel_knees: ['ex_ab_wheel_knees', 'ex_ab_wheel'],
  ex_hanging_leg_raise: [
    'ex_knee_raise_floor',
    'ex_knee_raise_floor_hold',
    'ex_leg_raise_floor',
    'ex_leg_raise_hold',
    'ex_knee_raise_hanging',
    'ex_knee_raise_hold',
    'ex_hanging_leg_raise',
    'ex_leg_raise_hang_hold',
  ],
};

/** Le nom d'une famille, tel qu'on l'affiche sur sa tuile (clé = premier id du groupe). */
const FAMILY_LABEL: Record<string, string> = {
  ex_pushup: 'Pompes',
  ex_dips: 'Dips',
  ex_pullup: 'Tractions et tirage vertical',
  ex_squat_barbell: 'Squats',
  ex_bw_lunge: 'Fentes',
  ex_glute_bridge: 'Pont fessier',
  ex_superman: 'Superman',
  ex_romanian_deadlift: 'Soulevé de terre roumain',
  ex_row_barbell: 'Rowing',
  ex_curl_barbell: 'Curl biceps',
  ex_skullcrusher: 'Triceps au front',
  ex_triceps_pushdown: 'Extension triceps',
  ex_bench_barbell: 'Développé couché',
  ex_incline_dumbbell: 'Développé incliné',
  ex_shoulder_press_db: 'Développé épaules',
  ex_lateral_raise: 'Élévations latérales',
  ex_plank: 'Gainage',
  ex_ab_wheel_knees: 'Roue abdominale',
  ex_crunch: 'Crunchs',
  ex_hanging_leg_raise: 'Relevés de jambes et de genoux',
  ex_calf_raise: 'Mollets',
};

/** Le rang (1 = le plus facile) d'un exo dans l'escalier de sa famille, et la taille de l'escalier ;
 *  `null` pour un exo sans escalier (variante de matériel, ou sans famille). */
export function ladderStepOf(exerciseId: string): { step: number; of: number } | null {
  const ladder = LADDERS[variantFamilyKey(exerciseId)];
  const i = ladder ? ladder.indexOf(exerciseId) : -1;
  return ladder && i >= 0 ? { step: i + 1, of: ladder.length } : null;
}

/** Les familles de variantes et leurs escaliers, pour les tests. */
export const FAMILY_CATALOG = {
  families: EXERCISE_VARIANT_FAMILIES,
  ladders: LADDERS,
  labels: FAMILY_LABEL,
} as const;

/** Un bloc d'une liste de choix : un exo seul, ou une FAMILLE (≥ 2 membres présents), ses membres
 *  rangés du plus facile au plus dur. */
export type FamilyBlock<T> =
  | { kind: 'single'; key: string; item: T }
  | { kind: 'family'; key: string; label: string; ladder: boolean; items: T[] };

/** 🪜 Regroupe une liste de choix par FAMILLE : la famille prend la place de son premier membre,
 *  ses membres suivent l'escalier de difficulté (sinon l'ordre de la famille). Un exo sans variante
 *  présente reste seul. ⚠️ Pur, copie ; un seul membre présent = un bloc seul (rien à déplier). */
export function familyBlocksBy<T>(list: readonly T[], idOf: (e: T) => string): FamilyBlock<T>[] {
  const order: string[] = [];
  const by = new Map<string, T[]>();
  for (const e of list) {
    const key = variantFamilyKey(idOf(e));
    const block = by.get(key);
    if (block) block.push(e);
    else {
      by.set(key, [e]);
      order.push(key);
    }
  }
  return order.map((key): FamilyBlock<T> => {
    const items = by.get(key)!;
    if (items.length < 2) return { kind: 'single', key, item: items[0]! };
    const ladder = LADDERS[key];
    const rank = (e: T) => {
      const i = ladder ? ladder.indexOf(idOf(e)) : -1;
      return i >= 0 ? i : 1000 + (VARIANT_RANK[idOf(e)] ?? 0);
    };
    return {
      kind: 'family',
      key,
      label: FAMILY_LABEL[key] ?? 'Variantes',
      ladder: !!ladder,
      items: [...items].sort((a, b) => rank(a) - rank(b)),
    };
  });
}

// ── 🔁 EXOS QUI SE FRACTIONNENT (demandé par l'utilisateur : « une traction toutes les
// 10/20/30 minutes ») ─────────────────────────────────────────────────────────────────
// Seulement tractions, pompes et dips — et leurs variantes au poids du corps du même
// mouvement : une rep y est un geste court, sans matériel à régler, qu'on enchaîne en passant
// devant la barre. Ni les exos chargés (une série lourde ne se fractionne pas) ni le
// gainage à la durée. Les familles de variantes font foi ; le tirage vertical à la machine,
// rangé avec les tractions, est chargé : exclu.
const FRACTION_FAMILIES = new Set(['ex_pushup', 'ex_dips', 'ex_pullup']);
// Les TENUES (au temps) rangées dans ces familles ne se fractionnent pas : 30 s de tenue n'est pas un geste court.
const NOT_FRACTIONABLE = new Set(['ex_lat_pulldown', 'ex_pushup_hold', 'ex_chinup_hold']);
export function fractionableExercise(exerciseId: string): boolean {
  return FRACTION_FAMILIES.has(variantFamilyKey(exerciseId)) && !NOT_FRACTIONABLE.has(exerciseId);
}
