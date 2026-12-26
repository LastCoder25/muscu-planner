// Les dessins de « Rester fort », dans un repère 120 × 130 (sol à y = 122), personnage tourné
// vers la droite. ⚠️ Un dessin n'est rendu que pour les étapes dont il montre VRAIMENT le geste :
// une image d'une autre variante induit en erreur (c'est pour ça que les photos ont été retirées).
import type { Place } from './stayStrong';

interface Frame {
  head: readonly [number, number];
  body: readonly string[];
  props: readonly string[];
  loads: readonly string[];
}
export interface Pose {
  label: string;
  frames: readonly [Frame, Frame];
}

export const frame = (
  head: readonly [number, number],
  body: readonly string[],
  props: readonly string[] = [],
  loads: readonly string[] = [],
): Frame => ({ head, body, props, loads });

const chair = 'M22 122V88H48V122M22 88V56';
const counter = 'M84 122V74H112M108 74V122';
const step = 'M64 122V104H116';
const wall = 'M110 122V10';

const squat: Pose = {
  label: 's’accroupir devant un siège',
  frames: [
    frame([64, 24], ['M63 36L61 74L63 98L61 120', 'M63 42L68 60L74 74'], [chair]),
    frame([70, 44], ['M67 55L46 84L75 92L66 120', 'M66 60L80 72L96 70'], [chair]),
  ],
};
const stepUp: Pose = {
  label: 'montée sur une marche',
  frames: [
    frame(
      [46, 24],
      ['M45 36L44 74L46 98L44 120', 'M45 74L68 80L74 104', 'M45 42L52 58L62 68'],
      [step],
    ),
    frame(
      [80, 10],
      ['M78 22L76 58L76 80L76 102', 'M76 58L68 80L58 96', 'M78 28L86 44L96 52'],
      [step],
    ),
  ],
};
const push: Pose = {
  label: 'pompes mains sur un appui',
  frames: [
    frame([66, 32], ['M61 43L47 72L36 96L24 120', 'M59 48L72 62L86 72'], [counter]),
    frame([80, 46], ['M72 54L52 78L38 100L24 120', 'M70 57L68 76L86 73'], [counter]),
  ],
};
const table = 'M70 122V78H110M106 78V122';
const row: Pose = {
  label: 'tirage, une main en appui',
  frames: [
    frame(
      [80, 40],
      ['M71 47L38 70L48 96L40 120', 'M68 51L76 66L82 76', 'M64 53L62 74L62 92'],
      [table],
      ['M56 98H68'],
    ),
    frame(
      [80, 40],
      ['M71 47L38 70L48 96L40 120', 'M68 51L76 66L82 76', 'M64 53L44 52L58 68'],
      [table],
      ['M52 73H64'],
    ),
  ],
};
const hinge: Pose = {
  label: 'ramasser le dos plat',
  frames: [
    frame([84, 46], ['M74 52L40 70L58 94L50 120', 'M70 56L70 78L70 98'], [], ['M62 108H80']),
    frame([58, 24], ['M57 36L55 74L57 98L55 120', 'M57 42L60 60L62 76'], [], ['M54 86H72']),
  ],
};
const press: Pose = {
  label: 'lever les bras au-dessus de la tête',
  frames: [
    frame([60, 30], ['M60 42L60 78L62 100L60 120', 'M60 48L74 62L76 50'], [], ['M70 48H84']),
    frame([56, 30], ['M60 42L60 78L62 100L60 120', 'M60 46L70 30L70 12'], [], ['M62 8H78']),
  ],
};
const carry: Pose = {
  label: 'marcher avec une charge dans chaque main',
  frames: [
    frame([60, 24], ['M60 36L60 74L60 98L60 120', 'M60 42L62 60L63 78'], [], ['M56 90H72']),
    frame(
      [64, 24],
      ['M63 36L60 74L76 96L82 120', 'M60 74L50 98L36 118', 'M63 42L65 60L66 78'],
      [],
      ['M58 90H76'],
    ),
  ],
};
const bridge: Pose = {
  label: 'pont fessier, allongé sur le dos',
  frames: [
    frame([18, 108], ['M30 114L66 116L84 90L96 118', 'M36 115L58 119']),
    frame([18, 108], ['M30 114L64 92L88 90L96 118', 'M36 115L58 119']),
  ],
};
const calf: Pose = {
  label: 'monter sur la pointe des pieds',
  frames: [
    frame([60, 24], ['M60 36L60 74L60 98L60 120H72', 'M60 42L76 56L94 62'], [wall, 'M110 62H92']),
    frame(
      [60, 14],
      ['M60 26L60 64L60 88L62 110L72 120', 'M60 32L76 48L94 58'],
      [wall, 'M110 58H92'],
    ),
  ],
};
const support = 'M92 122V88H112V122M92 88V62';
const oneFoot: Pose = {
  label: 'tenir sur un pied près d’un appui',
  frames: [
    frame([60, 24], ['M60 36L60 74L60 98L60 120', 'M60 42L74 58L90 66'], [support]),
    frame(
      [60, 24],
      ['M60 36L60 74L60 98L60 120', 'M60 74L76 86L60 102', 'M60 42L74 58L90 66'],
      [support],
    ),
  ],
};

const bagOnChair: Pose = {
  label: 'soulever un sac posé sur une chaise',
  frames: [
    frame([78, 40], ['M68 47L40 66L58 92L50 120', 'M65 52L76 66L88 80'], [support], ['M82 85H96']),
    frame([58, 24], ['M57 36L55 74L57 98L55 120', 'M57 42L62 60L68 74'], [support], ['M62 80H78']),
  ],
};
const heelToeWalk: Pose = {
  label: 'marcher talon contre pointe le long d’un mur',
  frames: [
    frame(
      [56, 24],
      ['M56 36L56 74L50 98L46 120H58', 'M56 74L64 96L58 120H70', 'M56 42L76 54L96 56'],
      [wall],
    ),
    frame(
      [64, 24],
      ['M64 36L64 74L60 98L58 120H70', 'M64 74L74 96L70 120H82', 'M64 42L82 54L104 56'],
      [wall],
    ),
  ],
};

/** Mouvement → son dessin, et les étapes (par lieu) où le geste est celui dessiné. */
const DRAWN: Record<string, { pose: Pose; steps: Record<Place, readonly number[]> }> = {
  squat: { pose: squat, steps: { maison: [0], jardin: [0] } },
  stepup: { pose: stepUp, steps: { maison: [0], jardin: [0] } },
  push: { pose: push, steps: { maison: [0, 1], jardin: [0, 1] } },
  row: { pose: row, steps: { maison: [0, 1, 2], jardin: [0, 1, 2] } },
  hinge: { pose: hinge, steps: { maison: [1, 2], jardin: [1, 2] } },
  press: { pose: press, steps: { maison: [0, 1, 2], jardin: [0, 1, 2] } },
  carry: { pose: carry, steps: { maison: [0, 1], jardin: [0, 1] } },
  bridge: { pose: bridge, steps: { maison: [0, 1], jardin: [0, 1] } },
  calf: { pose: calf, steps: { maison: [0], jardin: [0] } },
  balance: { pose: oneFoot, steps: { maison: [0], jardin: [1] } },
};

/** Une étape dont le geste diffère et qui a son propre dessin. */
const OTHER: Record<string, Pose> = {
  'hinge-maison-0': bagOnChair,
  'hinge-jardin-0': { ...bagOnChair, label: 'soulever une bûche posée en hauteur' },
  'balance-jardin-0': heelToeWalk,
};

export function stayStrongPose(key: string, place: Place, stepIndex: number): Pose | null {
  const own = OTHER[`${key}-${place}-${stepIndex}`];
  if (own) return own;
  const d = DRAWN[key];
  return d && d.steps[place].includes(stepIndex) ? d.pose : null;
}
