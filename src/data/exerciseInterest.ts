// ⭐ L'INTÉRÊT D'UN EXERCICE DANS SA FAMILLE (v1.405.0 ; demandé : « le hip thrust est bien plus
// intéressant que le pont fessier » — décision : affichage + conseil, AUCUN effet sur les compteurs).
//
// ⚠️ Un JUGEMENT ÉDITORIAL, pas une mesure. Il ne compare que des exos d'une MÊME famille de mouvement
// (`EXERCISE_VARIANT_FAMILIES`) : une chaise (tenue) et un goblet squat (chargé) ne sont pas
// substituables, mais le pont fessier et le hip thrust le sont. Critère unique, simple à défendre :
// la capacité à PROGRESSER EN CHARGE (amplitude, facilité à charger, stabilité). 1 = peu de marge de
// progression, 3 = la référence de la famille. Une famille absente n'a pas d'étoiles : biceps, triceps,
// développés couché, élévations, gainage et relevés de jambes n'ont pas de marche nette entre leurs
// variantes (matériel différent, même stimulus), ou ce sont des tenues.
// Les tests verrouillent que chaque famille notée a au moins deux niveaux et un exo à 3.
import { variantFamilyKey, FAMILY_CATALOG } from '@/data/combo';

export type Interest = 1 | 2 | 3;

const INTEREST: Record<string, Interest> = {
  // Pont fessier : au poids du corps on plafonne vite ; le hip thrust se charge lourd, sur toute l'amplitude.
  ex_glute_bridge: 1,
  ex_glute_bridge_hold: 1,
  ex_glute_bridge_single: 2,
  ex_glute_bridge_single_hold: 1,
  ex_hip_thrust: 3,
  // Squat : tenue ou poids du corps = peu de marge ; chargé devant (goblet) = bien ; barre = la référence.
  ex_bw_squat: 1,
  ex_squat_hold: 1,
  ex_band_squat: 2,
  ex_kb_goblet_squat: 2,
  ex_goblet_squat_db: 2,
  ex_squat_sumo: 2,
  ex_squat_pistol_assisted: 2,
  ex_squat_barbell: 3,
  // Pompes : calées sur la DIFFICULTÉ (décision de l'utilisateur) — mains surélevées (inclinées) et à
  // genoux = plus faciles ; pieds surélevés (déclinées), piquées et archer = plus dures.
  ex_pushup_knees: 1,
  ex_pushup_incline: 1,
  ex_pushup: 2,
  ex_pushup_hold: 2,
  ex_pushup_wide: 2,
  ex_diamond_pushup: 2,
  ex_pushup_decline: 3,
  ex_pike_pushup: 3,
  ex_pushup_archer: 3,
  // Gainage : calé sur la DIFFICULTÉ (l'escalier), pas sur la charge — on n'y charge pas, on durcit le levier.
  ex_plank_knees: 1,
  ex_plank: 2,
  ex_plank_high: 2,
  ex_plank_side: 2,
  ex_plank_side_hand: 3,
  ex_plank_feet: 3,
  ex_plank_long: 3,
  ex_plank_high_long: 3,
  // Roue abdominale.
  ex_ab_wheel_knees: 1,
  ex_ab_wheel: 3,
  // Relevés de jambes : genoux au sol, puis jambes tendues, puis suspendu.
  ex_knee_raise_floor: 1,
  ex_knee_raise_floor_hold: 1,
  ex_leg_raise_floor: 2,
  ex_leg_raise_hold: 2,
  ex_knee_raise_hanging: 2,
  ex_knee_raise_hold: 2,
  ex_hanging_leg_raise: 3,
  ex_leg_raise_hang_hold: 3,
  // Tractions : les versions assistées ou tenues servent à y arriver, pas à progresser ; les
  // tractions strictes se lestent.
  ex_pullup_assisted: 1,
  ex_chinup_hold: 1,
  ex_lat_pulldown: 2,
  ex_chinup_biceps: 2,
  ex_chinup: 3,
  ex_pullup: 3,
  ex_pullup_neutral: 3,
  ex_pullup_wide: 3,
  // Dips : assistés ou sur banc = peu de marge ; les dips se lestent.
  ex_dips_bench: 1,
  ex_dips_assisted: 1,
  ex_dips: 3,
  // Rowing : l'élastique plafonne vite ; barre et haltère se chargent lourd.
  ex_band_row: 1,
  ex_kb_row: 2,
  ex_seated_row: 2,
  ex_row_barbell: 3,
  ex_row_dumbbell: 3,
  ex_row_bent_supinated: 3,
  // Fentes : le squat bulgare se charge bien plus lourd que les fentes au poids du corps.
  ex_bw_lunge: 1,
  ex_lunge_reverse: 1,
  ex_lunge_walking: 2,
  ex_squat_bulgarian: 3,
  // Soulevé de terre roumain : à deux jambes on charge lourd, à une jambe on s'équilibre avant tout.
  ex_rdl_single: 2,
  ex_romanian_deadlift: 3,
  // Mollets : au poids du corps ou tenus = peu de marge ; à la machine on charge.
  ex_calf_raise_hold: 1,
  ex_calf_raise_bw: 1,
  ex_calf_raise_single: 2,
  ex_calf_raise: 3,
  // Développé épaules : le kettlebell est plus limité en charge que haltères, barre et Arnold.
  ex_kb_press: 2,
  ex_shoulder_press_db: 3,
  ex_ohp_barbell: 3,
  ex_arnold_press: 3,
};

/** L'exo le plus intéressant de chaque famille notée, avec son nom, pour le conseil du bilan. */
const BEST: Record<string, { id: string; name: string }> = {
  ex_glute_bridge: { id: 'ex_hip_thrust', name: 'Hip thrust' },
  ex_squat_barbell: { id: 'ex_squat_barbell', name: 'Squat barre' },
  ex_pushup: { id: 'ex_pushup_decline', name: 'Pompes déclinées' },
  ex_plank: { id: 'ex_plank_high_long', name: 'Planche haute mains avancées' },
  ex_ab_wheel_knees: { id: 'ex_ab_wheel', name: 'Roue abdominale (debout)' },
  ex_hanging_leg_raise: { id: 'ex_hanging_leg_raise', name: 'Relevé de jambes suspendu' },
  ex_pullup: { id: 'ex_pullup', name: 'Tractions' },
  ex_dips: { id: 'ex_dips', name: 'Dips' },
  ex_row_barbell: { id: 'ex_row_barbell', name: 'Rowing barre' },
  ex_bw_lunge: { id: 'ex_squat_bulgarian', name: 'Squat bulgare' },
  ex_romanian_deadlift: { id: 'ex_romanian_deadlift', name: 'Soulevé de terre roumain' },
  ex_calf_raise: { id: 'ex_calf_raise', name: 'Mollets debout (machine)' },
  ex_shoulder_press_db: { id: 'ex_shoulder_press_db', name: 'Développé épaules haltères' },
};

/** Ce que disent les étoiles d'une famille : sa DIFFICULTÉ (exos au poids du corps ou tenus : on
 *  n'y charge pas, on durcit le levier) ou sa MARGE DE PROGRESSION EN CHARGE (les autres). */
export type InterestKind = 'difficulty' | 'load';
const DIFFICULTY_FAMILIES = new Set(['ex_pushup', 'ex_plank', 'ex_ab_wheel_knees', 'ex_hanging_leg_raise']);
export const interestKindOf = (id: string): InterestKind =>
  DIFFICULTY_FAMILIES.has(variantFamilyKey(id)) ? 'difficulty' : 'load';
/** La légende affichée sous les étoiles. */
export const INTEREST_LEGEND: Record<InterestKind, string> = {
  difficulty: '★ = difficulté, de la plus facile (★ vert) à la plus dure (★★★ rouge)',
  load: '★ = marge de progression en charge',
};

export const exerciseInterest = (id: string): Interest | null => INTEREST[id] ?? null;

/** L'exo de référence (★★★) de la famille d'un exo, s'il y en a une. */
export const bestOfFamily = (id: string): { id: string; name: string } | null =>
  BEST[variantFamilyKey(id)] ?? null;

/** 🚦 LA COULEUR DES ÉTOILES (v1.416.0 ; demandé : « 1 étoile en vert, 2 en orange, 3 en rouge, pour montrer
 *  l'intensité »). Seulement pour les familles dont les étoiles disent la DIFFICULTÉ : sur les autres,
 *  3 étoiles = la meilleure marge de progression, et un rouge y dirait « danger » à tort. */
export type InterestTone = 'easy' | 'medium' | 'hard';
export const interestTone = (id: string, n: Interest): InterestTone | null =>
  interestKindOf(id) === 'difficulty' ? (n === 1 ? 'easy' : n === 2 ? 'medium' : 'hard') : null;

export const interestStars = (n: Interest): string => '★'.repeat(n) + '☆'.repeat(3 - n);

/** Libellé de la famille d'un exo (pour le conseil). */
export const familyLabelOf = (id: string): string =>
  FAMILY_CATALOG.labels[variantFamilyKey(id)] ?? 'ce mouvement';

/** Pour les tests : les ids notés. */
export const INTEREST_IDS: readonly string[] = Object.keys(INTEREST);
