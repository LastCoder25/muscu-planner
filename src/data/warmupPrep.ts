// 🔥 PRÉPARER LES EXOS CHARGÉS (v1.410.0 ; demandé : « arriver chaud sur le deadlift ou le rowing, sans
// perdre de temps »). Décision de l'utilisateur : PAS de série d'approche à charge réduite — les barres
// restent chargées, on ne change aucun disque entre deux séries. On propose donc 1 ou 2 séries d'un
// AUTRE exo, toujours au poids du corps (rien à régler, aucun matériel à vérifier).
// Simple conseil, ne s'enregistre pas : aucun effet sur les compteurs, plafonds ni conseils du défi.
// Déclenché avec le rappel « exo exigeant » (tag `exigeant`, une fois par jour et par exo).

export interface WarmupPrep {
  id: string;
  label: string;
  /** Reps conseillées (légères, 1 série). */
  reps: number;
}

const BRIDGE: WarmupPrep = { id: 'ex_glute_bridge', label: 'Pont fessier', reps: 12 };
const SUPERMAN: WarmupPrep = { id: 'ex_superman', label: 'Superman', reps: 10 };
const BW_SQUAT: WarmupPrep = { id: 'ex_bw_squat', label: 'Squat poids du corps', reps: 12 };
const BIRD_DOG: WarmupPrep = { id: 'ex_pp_bird_dog', label: 'Bird-dog', reps: 8 };

/** Mouvement → préparation : la charnière de hanche (soulevés), le squat, le tirage (rowings). */
const HINGE = [BRIDGE, SUPERMAN];
const SQUAT = [BW_SQUAT, BRIDGE];
const ROW = [SUPERMAN, BIRD_DOG];

const PREP: Record<string, WarmupPrep[]> = {
  ex_deadlift: HINGE,
  ex_romanian_deadlift: HINGE,
  ex_rdl_single: HINGE,
  ex_trapbar_hinge: HINGE,
  ex_squat_barbell: SQUAT,
  ex_trapbar_squat: SQUAT,
  ex_row_barbell: ROW,
  ex_row_bent_supinated: ROW,
  ex_row_wide_rear: ROW,
};

/** Préparation conseillée avant un exo exigeant ; un exo exigeant inconnu garde le pont fessier. */
export const warmupPrepFor = (exerciseId: string): WarmupPrep[] => PREP[exerciseId] ?? [BRIDGE];

/** « Pont fessier (12 reps), puis Superman (10 reps) » — 1 série de chaque. */
export function warmupPrepText(prep: readonly WarmupPrep[]): string {
  return prep.map((p) => `${p.label} (${p.reps} reps)`).join(', puis ');
}
