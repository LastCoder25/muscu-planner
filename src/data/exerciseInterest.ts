// ⭐ L'INTÉRÊT D'UN EXERCICE DANS SA FAMILLE (v1.405.0 ; demandé : « le hip thrust est bien plus
// intéressant que le pont fessier » — décision : affichage + conseil, AUCUN effet sur les compteurs).
//
// ⚠️ Un JUGEMENT ÉDITORIAL, pas une mesure. Il ne compare que des exos d'une MÊME famille de mouvement
// (`EXERCISE_VARIANT_FAMILIES`) : une chaise (tenue) et un goblet squat (chargé) ne sont pas
// substituables, mais le pont fessier et le hip thrust le sont. Critère unique, simple à défendre :
// la capacité à PROGRESSER EN CHARGE (amplitude, facilité à charger, stabilité). 1 = peu de marge de
// progression, 3 = la référence de la famille. Une famille absente n'a pas d'étoiles.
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
};

/** L'exo le plus intéressant de chaque famille notée, avec son nom, pour le conseil du bilan. */
const BEST: Record<string, { id: string; name: string }> = {
  ex_glute_bridge: { id: 'ex_hip_thrust', name: 'Hip thrust' },
  ex_squat_barbell: { id: 'ex_squat_barbell', name: 'Squat barre' },
};

export const exerciseInterest = (id: string): Interest | null => INTEREST[id] ?? null;

/** L'exo de référence (★★★) de la famille d'un exo, s'il y en a une. */
export const bestOfFamily = (id: string): { id: string; name: string } | null =>
  BEST[variantFamilyKey(id)] ?? null;

export const interestStars = (n: Interest): string => '★'.repeat(n) + '☆'.repeat(3 - n);

/** Libellé de la famille d'un exo (pour le conseil). */
export const familyLabelOf = (id: string): string =>
  FAMILY_CATALOG.labels[variantFamilyKey(id)] ?? 'ce mouvement';

/** Pour les tests : les ids notés. */
export const INTEREST_IDS: readonly string[] = Object.keys(INTEREST);
