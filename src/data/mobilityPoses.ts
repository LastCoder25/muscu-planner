// Les dessins du défi mobilité, dans le même repère que ceux de « Rester fort »
// (120 × 130, sol à y = 122) : « départ » puis « le mouvement ».
import type { MobilityKey } from './mobility';
import { frame, type Pose } from './stayStrongPoses';

type P = readonly [number, number];
const two = (
  label: string,
  [h1, b1]: readonly [P, readonly string[]],
  [h2, b2]: readonly [P, readonly string[]],
  props: readonly string[] = [],
): Pose => ({ label, frames: [frame(h1, b1, props), frame(h2, b2, props)] });

const wall = 'M110 122V10';
const chair = 'M14 122V88H36M14 88V56';
const stair = 'M82 122V108H116';
const door = 'M92 122V10';

export const MOBILITY_POSES: Record<MobilityKey, Pose> = {
  ankle: two(
    'genou vers le mur',
    [
      [72, 24],
      ['M72 36L70 72L74 96L74 120H86', 'M70 72L56 96L44 120', 'M72 42L92 50L108 46'],
    ],
    [
      [82, 30],
      ['M80 42L74 76L94 98L74 120H86', 'M74 76L58 98L44 120', 'M80 48L96 54L108 48'],
    ],
    [wall],
  ),
  calf: two(
    'mollet contre le mur',
    [
      [70, 26],
      ['M70 38L64 74L66 98L64 120', 'M64 74L52 98L44 120', 'M70 44L90 50L108 46'],
    ],
    [
      [84, 40],
      ['M76 48L56 76L32 120', 'M56 76L84 94L78 120', 'M78 52L94 58L108 52'],
    ],
    [wall],
  ),
  hipflexor: two(
    'un genou au sol, bassin vers l’avant',
    [
      [50, 40],
      ['M50 52L52 86L84 90L84 120', 'M52 86L42 118L18 118', 'M50 58L60 72L72 84'],
    ],
    [
      [60, 40],
      ['M60 52L64 88L86 90L84 120', 'M64 88L44 118L18 118', 'M60 58L68 72L78 84'],
    ],
  ),
  hamstring: two(
    'talon sur une marche, buste penché',
    [
      [46, 24],
      ['M46 36L46 74L44 98L42 120', 'M46 74L68 90L90 108', 'M46 42L54 58L62 68'],
    ],
    [
      [66, 36],
      ['M60 44L44 76L42 98L42 120', 'M44 76L68 92L90 108', 'M58 50L68 68L74 86'],
    ],
    [stair],
  ),
  quad: two(
    'talon vers la fesse',
    [
      [60, 24],
      ['M60 36L60 74L60 98L60 120', 'M60 74L68 98L68 120', 'M60 42L40 58L24 56'],
    ],
    [
      [60, 24],
      [
        'M60 36L60 74L62 98L62 120',
        'M60 74L70 96L46 84',
        'M60 42L40 58L24 56',
        'M60 44L46 66L46 84',
      ],
    ],
    [chair],
  ),
  glute: two(
    'cheville sur le genou, allongé',
    [
      [18, 108],
      ['M30 112L66 114L84 90L96 118', 'M66 114L96 100L84 90', 'M36 112L54 116'],
    ],
    [
      [18, 108],
      ['M30 112L64 114L72 82L96 80', 'M64 114L90 70L72 82', 'M36 108L58 92L74 84'],
    ],
  ),
  hips: two(
    'assis, les genoux d’un côté puis de l’autre',
    [
      [46, 56],
      ['M48 68L56 112', 'M56 112L86 92L96 120', 'M48 74L36 96L28 120'],
    ],
    [
      [46, 56],
      ['M48 68L56 112', 'M56 112L90 116L98 92', 'M48 74L36 96L28 120'],
    ],
  ),
  squat: two(
    'accroupi en se tenant',
    [
      [50, 34],
      ['M50 46L48 82L62 100L56 120', 'M50 52L70 58L90 62'],
    ],
    [
      [54, 62],
      ['M50 74L34 104L66 98L52 120', 'M50 80L70 70L90 62'],
    ],
    ['M92 122V56'],
  ),
  catcow: two(
    'à quatre pattes, dos rond puis creux',
    [
      [98, 82],
      ['M32 86Q58 60 84 84', 'M84 84L86 120', 'M32 86L36 120L16 120'],
    ],
    [
      [98, 62],
      ['M32 82Q58 104 84 80', 'M84 80L86 120', 'M32 82L36 120L16 120'],
    ],
  ),
  openbook: two(
    'couché sur le côté, ouvrir le bras',
    [
      [20, 102],
      ['M32 108L66 112L88 96L104 118', 'M38 108L64 96'],
    ],
    [
      [20, 102],
      ['M32 108L66 112L88 96L104 118', 'M38 106L24 78L8 66'],
    ],
  ),
  child: two(
    'à genoux, fesses vers les talons',
    [
      [92, 74],
      ['M36 82L78 82', 'M78 82L80 120', 'M36 82L42 120L20 120'],
    ],
    [
      [86, 108],
      ['M38 100L74 108', 'M74 108L110 118', 'M38 100L60 120L28 118'],
    ],
  ),
  wallslide: two(
    'bras qui glissent contre le mur',
    [
      [84, 32],
      ['M90 44L92 80L86 100L86 120', 'M90 50L74 62L92 40'],
    ],
    [
      [84, 32],
      ['M90 44L92 80L86 100L86 120', 'M90 48L98 28L102 8'],
    ],
    ['M106 122V6'],
  ),
  doorway: two(
    'avant-bras sur le montant, buste tourné',
    [
      [68, 30],
      ['M68 42L68 76L68 98L68 120', 'M68 50L90 50L90 30'],
    ],
    [
      [56, 32],
      ['M58 44L62 76L64 98L64 120', 'M58 50L90 50L90 30'],
    ],
    [door],
  ),
  crossarm: two(
    'bras tendu en travers de la poitrine',
    [
      [60, 24],
      ['M60 36L60 74L52 98L50 120', 'M60 74L68 98L70 120', 'M60 44L80 48L98 50'],
    ],
    [
      [60, 24],
      [
        'M60 36L60 74L52 98L50 120',
        'M60 74L68 98L70 120',
        'M60 44L42 50L24 52',
        'M60 46L56 66L44 52',
      ],
    ],
  ),
  wrist: two(
    'à quatre pattes, poids vers l’arrière',
    [
      [96, 74],
      ['M38 84L82 80', 'M82 80L88 118L78 120', 'M38 84L40 120L20 120'],
    ],
    [
      [84, 78],
      ['M32 90L70 84', 'M70 84L88 118L78 120', 'M32 90L42 120L20 120'],
    ],
  ),
  neck: two(
    'oreille vers l’épaule',
    [
      [60, 24],
      ['M60 36L60 76L52 98L50 120', 'M60 76L68 98L70 120', 'M60 44L44 70', 'M60 44L76 70'],
    ],
    [
      [72, 28],
      ['M60 36L60 76L52 98L50 120', 'M60 76L68 98L70 120', 'M60 44L44 70', 'M60 44L76 70'],
    ],
  ),
  legswing: two(
    'balancer une jambe',
    [
      [60, 24],
      ['M60 36L60 74L60 98L60 120', 'M60 74L86 96L104 110', 'M60 42L40 56L24 56'],
    ],
    [
      [60, 24],
      ['M60 36L60 74L60 98L60 120', 'M60 74L44 98L28 108', 'M60 42L40 56L24 56'],
    ],
    [chair],
  ),
  armcircle: two(
    'grands cercles de bras',
    [
      [60, 24],
      ['M60 36L60 74L52 98L50 120', 'M60 74L68 98L70 120', 'M60 44L30 44', 'M60 44L90 44'],
    ],
    [
      [60, 24],
      ['M60 36L60 74L52 98L50 120', 'M60 74L68 98L70 120', 'M60 44L38 18', 'M60 44L82 70'],
    ],
  ),
  lunge: two(
    'grande fente, bras vers le ciel',
    [
      [86, 66],
      ['M76 72L50 88L12 118', 'M50 88L86 92L82 120', 'M76 76L80 98L78 120'],
    ],
    [
      [78, 56],
      ['M70 64L48 88L12 118', 'M48 88L86 92L82 120', 'M70 68L66 40L62 12', 'M70 70L76 96L76 120'],
    ],
  ),
  twist: two(
    'tourner le buste',
    [
      [60, 24],
      [
        'M60 36L60 74L48 98L46 120',
        'M60 74L72 98L74 120',
        'M60 44L40 60L30 66',
        'M60 44L78 58L90 54',
      ],
    ],
    [
      [60, 24],
      [
        'M60 36L60 74L48 98L46 120',
        'M60 74L72 98L74 120',
        'M60 44L42 58L30 54',
        'M60 44L80 60L90 66',
      ],
    ],
  ),
};
