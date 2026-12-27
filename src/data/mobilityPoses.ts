// Les dessins du Défi mobilité : ce que la photo ne montre pas d'un niveau (appui, assise,
// amplitude). Repère 120 × 130, sol à y = 122 ; de côté le personnage est tourné vers la droite.
// Couleurs : le personnage, l'appui (`props`), la flèche du mouvement (`loads`).
import type { MobilityKey, MobilityLevel } from './mobility';
import type { Frame } from './stayStrongPoses';

export interface PoseView {
  label: string;
  frames: readonly [Frame, Frame];
  /** Vue du dessus : pas de ligne de sol. */
  noGround?: boolean;
  /** Vue du dessus d’une personne allongée : le tapis autour du corps. */
  mat?: boolean;
}
export interface MobilityPose {
  label: string;
  propLabel?: string;
  helpLabel?: string;
  views: readonly PoseView[];
}

type Point = readonly [number, number];

const f = (
  head: Point,
  body: readonly string[],
  props: readonly string[] = [],
  loads: readonly string[] = [],
): Frame => ({ head, body, props, loads });

const line = (...p: Point[]) => p.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join('');
const round = (n: number) => Math.round(n * 10) / 10;

/** Une flèche, droite ou courbée par `via` ; la pointe suit la fin du trait. */
function arrow(from: Point, to: Point, via?: Point): string {
  const [px, py] = via ?? from;
  const angle = Math.atan2(to[1] - py, to[0] - px);
  const tip = (turn: number) =>
    `${round(to[0] - 6 * Math.cos(angle + turn))} ${round(to[1] - 6 * Math.sin(angle + turn))}`;
  const stroke = via
    ? `M${from[0]} ${from[1]}Q${via[0]} ${via[1]} ${to[0]} ${to[1]}`
    : line(from, to);
  return `${stroke}M${tip(0.55)}L${to[0]} ${to[1]}L${tip(-0.55)}`;
}

/** Un tour presque complet, avec sa pointe. */
const loop = (cx: number, cy: number, r: number) =>
  `M${cx + r} ${cy}A${r} ${r} 0 1 1 ${cx} ${cy - r}M${cx - 5} ${cy - r - 4}L${cx} ${cy - r}L${cx - 5} ${cy - r + 4}`;

const pick = <T>(level: MobilityLevel, values: readonly [T, T, T]): T => values[level - 1]!;

// ── Appuis ──
const chair = 'M22 122L22 88L52 88L52 122M22 88L22 54';
const chairFront = ['M34 90L86 90M38 90L38 122M82 90L82 122', 'M38 90L38 58M82 90L82 58'];
const support = 'M106 122L106 66M98 66L114 66';
const wall = 'M112 122L112 8';
const cushion = (x: number, h: number) =>
  `M${x} 122L${x} ${122 - h}L${x + 20} ${122 - h}L${x + 20} 122`;

// ── Assis sur une chaise, de côté ──
const sitLegs = 'M38 84L68 86L68 120L78 120';

// ── Assis sur une chaise, de face ──
const SL: Point = [46, 50];
const SR: Point = [74, 50];
const lap = [line(SL, [42, 70], [50, 84]), line(SR, [78, 70], [70, 84])];
const seated = (
  arms: readonly string[],
  loads: readonly string[] = [],
  head: Point = [60, 32],
  extra: readonly string[] = [],
): Frame =>
  f(
    head,
    [
      'M60 48L60 86',
      line(SL, SR),
      'M50 86L70 86',
      'M50 86L44 98L44 120',
      'M70 86L76 98L76 120',
      ...arms,
      ...extra,
    ],
    chairFront,
    loads,
  );

// ── Vu de dessus : le visage regarde vers le haut du dessin ──
const seat = 'M40 62L80 62L80 98L40 98Z';
const backrest = 'M36 104L84 104';
/** Les épaules, la tête et les bras seuls : les jambes brouilleraient le dessin. */
function top(
  arms: (at: (side: number, front: number) => Point) => readonly string[],
  loads: readonly string[] = [],
): Frame {
  const at = (side: number, front: number): Point => [60 + side, 64 - front];
  const nose = line(at(-3, 8), at(0, 14), at(3, 8));
  return f([60, 64], [line(at(-20, 0), at(20, 0)), nose, ...arms(at)], [seat, backrest], loads);
}
/** Une vue de dessus avec le bras qui aide à part. */
function helped(
  help: (at: (side: number, front: number) => Point) => string,
  arms: (at: (side: number, front: number) => Point) => readonly string[],
  loads: readonly string[],
): Frame {
  const at = (side: number, front: number): Point => [60 + side, 64 - front];
  return { ...top(arms, loads), helps: [help(at)] };
}
const reach = (at: (side: number, front: number) => Point) => [
  line(at(-20, 0), at(0, 36)),
  line(at(20, 0), at(0, 36)),
];

// ── Le buste qui tourne, vu de face : épaules de biais, nez vers le côté ──
function turnedFront(
  deg: number,
  arms: (l: Point, r: Point) => readonly string[],
  loads: readonly string[] = [],
): Frame {
  const a = (deg * Math.PI) / 180;
  const w = round(14 * Math.cos(a) + 4);
  const l: Point = [60 - w, 50];
  const r: Point = [60 + w, 50];
  const nose = deg ? [line([68, 33], [round(70 + 7 * Math.sin(a)), 34])] : [];
  return f(
    [60, 32],
    [
      'M60 48L60 86',
      line(l, r),
      'M50 86L70 86',
      'M50 86L44 98L44 120',
      'M70 86L76 98L76 120',
      ...nose,
      ...arms(l, r),
    ],
    chairFront,
    loads,
  );
}
const turnArrow = arrow([50, 14], [90, 30], [86, 6]);

const one = (label: string, frames: [Frame, Frame], extra: Partial<PoseView> = {}): PoseView => ({
  label,
  frames,
  ...extra,
});
const side = (frames: [Frame, Frame]) => one('Vu de côté', frames);
const front = (frames: [Frame, Frame]) => one('Vu de face', frames);
const above = (frames: [Frame, Frame]) => one('Vu de dessus', frames, { noGround: true });

// ── Chevilles et mollets ──
function ankle(l: MobilityLevel): MobilityPose {
  const bx = pick(l, [40, 46, 56]);
  const dy = pick(l, [5, 11, 19]);
  const k = pick(l, [8, 15, 22]);
  const fx = pick(l, [72, 74, 84]);
  const stand = (d: number, bend: number) =>
    f(
      [66, 24 + d],
      [
        line([64, 38 + d], [62, 72 + d]),
        line([62, 72 + d], [bx + 4 + bend, 96 + d / 2], [bx, 119], [bx + 10, 120]),
        line([62, 72 + d], [fx + 2 + bend / 2, 96 + d / 2], [fx, 119], [fx + 10, 120]),
        line([64, 42 + d], [84, 62], [105, 66]),
      ],
      [support],
      d
        ? [
            arrow([bx + 6 + bend, 92 + d / 2], [bx + 18 + bend, 100 + d / 2]),
            arrow([bx - 8, 104], [bx - 8, 122]),
          ]
        : [],
    );
  return {
    label: 'plier les genoux, talon arrière au sol, une main sur l’appui',
    views: [side([stand(0, 0), stand(dy, k)])],
  };
}
function calf(l: MobilityLevel): MobilityPose {
  const bx = pick(l, [44, 30, 14]);
  const hx = Math.round((bx + 76) / 2);
  const stand = (hip: number, knee: number, done: boolean) =>
    f(
      [hip + 14, done ? 32 : 26],
      [
        line([hip + 10, done ? 46 : 40], [hip, done ? 78 : 72]),
        line([hip, done ? 78 : 72], [bx, 119], [bx + 10, 120]),
        line([hip, done ? 78 : 72], [knee, 98], [76, 119], [86, 120]),
        line([hip + 10, done ? 48 : 42], [hip + 30, 60], [111, 52]),
      ],
      [wall],
      done ? [arrow([bx - 9, 102], [bx - 9, 122]), arrow([hip - 8, 62], [hip + 8, 62])] : [],
    );
  return {
    label: 'mains au mur, jambe arrière tendue, talon au sol',
    views: [side([stand(hx, 76, false), stand(hx + 12, 92, true)])],
  };
}
function anklecircle(l: MobilityLevel): MobilityPose {
  const sit = (ring: number) =>
    f(
      [37, 38],
      [
        'M37 52L38 84',
        'M38 84L66 86L66 120L76 120',
        'M38 84L70 80L92 100L102 102',
        'M37 56L46 74L52 86',
      ],
      [chair],
      ring ? [loop(100, 100, ring)] : [],
    );
  const stand = (ring: number) =>
    f(
      [52, 22],
      [
        'M52 36L52 72',
        'M52 72L52 96L52 120L62 120',
        'M52 72L68 88L86 100L94 98',
        'M52 42L76 62L105 66',
      ],
      [support],
      ring ? [loop(94, 98, ring)] : [],
    );
  const draw = l === 3 ? stand : sit;
  return {
    label:
      l === 3
        ? 'debout sur une jambe, une main sur l’appui, ronds de cheville'
        : 'assis, ronds de cheville',
    views: [side([draw(0), draw(pick(l, [7, 11, 16]))])],
  };
}

// ── Hanches, à genoux ou debout ──
/** De face : le genou posé à gauche, le buste penché de l'autre côté. */
function hipflexorLean(): PoseView {
  const legs = ['M54 80L66 80', 'M54 80L46 113', 'M66 80L82 94L80 120L92 120'];
  const still = f(
    [60, 30],
    ['M60 46L60 80', 'M46 50L74 50', 'M46 50L40 66L54 80', 'M74 50L80 66L66 80', ...legs],
    [cushion(36, 6)],
  );
  const lean = f(
    [76, 37],
    ['M70 52L60 80', 'M57 47L83 57', 'M57 47L42 66L54 80', 'M83 57L86 72L66 80', ...legs],
    [cushion(36, 6)],
    [arrow([60, 14], [98, 32], [90, 8])],
  );
  return one('Vu de face : buste penché à l’opposé du genou posé', [still, lean]);
}
function hipflexor(l: MobilityLevel): MobilityPose {
  const high = pick(l, [8, 4, 4]);
  const knee: Point = [46, 120 - high];
  const fx = pick(l, [78, 82, 94]);
  const pose = (hip: number, done: boolean) =>
    f(
      [hip, 40],
      [
        line([hip, 54], [hip, 84]),
        line([hip, 84], knee, [20, 119]),
        line([hip, 84], [fx, 90], [fx, 119], [fx + 10, 120]),
        line([hip, 58], [hip + 12, 76], [fx - 8, 88]),
      ],
      [cushion(36, high)],
      done ? [arrow([hip - 4, 100], [hip + 16, 100])] : [],
    );
  return {
    label:
      l === 3
        ? 'un genou sur un coussin, avancer le bassin et pencher le buste à l’opposé'
        : 'un genou sur un coussin, avancer le bassin',
    propLabel: 'Le coussin',
    views: [
      side([pose(48, false), pose(pick(l, [53, 60, 70]), true)]),
      ...(l === 3 ? [hipflexorLean()] : []),
    ],
  };
}
function hipfront(l: MobilityLevel): MobilityPose {
  const bx = pick(l, [46, 36, 20]);
  const fx = pick(l, [72, 78, 86]);
  const pose = (hy: number, done: boolean) => {
    const hx = Math.round((bx + fx) / 2) + (done ? 4 : 0);
    return f(
      [hx, hy - 48],
      [
        line([hx, hy - 34], [hx, hy]),
        line([hx, hy], [bx + 10, done && l === 3 ? 108 : (hy + 120) / 2], [bx, 119], [bx + 9, 120]),
        line([hx, hy], [fx + (done ? 6 : 0), (hy + 122) / 2], [fx, 119], [fx + 10, 120]),
        line([hx, hy - 30], [hx + 22, 58], [105, 66]),
      ],
      [support],
      done ? [arrow([hx - 14, hy - 4], [hx, hy + 2], [hx - 8, hy + 6])] : [],
    );
  };
  return {
    label: pick(l, [
      'petite fente debout, petit pas, une main sur l’appui',
      'fente debout, une main sur l’appui',
      'fente debout, grand pas, une main sur l’appui',
    ]),
    views: [side([pose(pick(l, [72, 73, 76]), false), pose(pick(l, [75, 82, 94]), true)])],
  };
}
function lunge(l: MobilityLevel): MobilityPose {
  const step = 'M84 122L84 100L116 100L116 122';
  const hand: Point = l === 1 ? [90, 99] : [80, 119];
  const pose = (done: boolean) =>
    f(
      done ? [80, 62] : [56, 28],
      [
        done ? 'M70 68L48 90' : 'M56 42L54 74',
        done ? line([48, 90], [30, l === 1 ? 118 : 102], [10, 118]) : 'M54 74L44 96L36 120',
        done ? 'M48 90L76 92L74 119L84 120' : 'M54 74L68 96L70 119L80 120',
        done ? line([70, 68], [hand[0] - 6, 92], hand) : 'M56 46L62 62L66 78',
        ...(done && l === 3 ? ['M70 68L66 40L62 16'] : []),
      ],
      l === 1 ? [step] : [],
      done ? [l === 3 ? arrow([84, 36], [74, 12], [86, 20]) : arrow([44, 66], [46, 82])] : [],
    );
  return {
    label: pick(l, [
      'grande fente, mains sur une marche, genou arrière posé',
      'grande fente, mains au sol, jambe arrière longue',
      'grande fente, un bras ouvert vers le ciel',
    ]),
    propLabel: 'La marche',
    views: [side([pose(false), pose(true)])],
  };
}

// ── Allongé ──
function hamstring(l: MobilityLevel): MobilityPose {
  const hands = l === 3 ? 'M34 115L56 119' : 'M34 114L52 96L66 92';
  const pose = (knee: Point, foot: Point, loads: readonly string[]) =>
    f(
      [18, 108],
      ['M30 114L62 116', 'M62 116L88 118L112 118', line([62, 116], knee, foot), hands],
      [],
      loads,
    );
  return {
    label:
      l === 3
        ? 'allongé, jambe tendue montée sans les mains'
        : 'allongé, mains derrière la cuisse, monter la jambe',
    views: [
      side([
        pose([72, 92], [98, 94], []),
        pick(l, [
          pose([70, 82], [92, 66], [arrow([104, 90], [100, 68], [108, 78])]),
          pose([69, 84], [76, 52], [arrow([104, 92], [88, 56], [104, 70])]),
          pose([62, 82], [62, 48], [arrow([104, 92], [74, 46], [102, 56])]),
        ]),
      ]),
    ],
  };
}
function bridge(l: MobilityLevel): MobilityPose {
  const arms = 'M36 115L58 119';
  const down = f([18, 108], ['M30 114L66 116L84 90L96 118', arms]);
  const up = pick(l, [
    f([18, 108], ['M30 114L65 105L84 90L96 118', arms], [], [arrow([60, 100], [60, 84])]),
    f([18, 108], ['M30 114L62 92L86 88L96 118', arms], [], [arrow([60, 82], [60, 62])]),
    f(
      [18, 108],
      ['M30 114L62 92L86 88L96 118', 'M62 92L88 80L112 70', arms],
      [],
      [arrow([60, 82], [60, 62])],
    ),
  ]);
  return {
    label:
      l === 3 ? 'allongé, bassin monté, une jambe tendue' : 'allongé sur le dos, monter le bassin',
    views: [side([down, up])],
  };
}
function quad(l: MobilityLevel): MobilityPose {
  const lying = (knee: Point, ankle: Point, towel: boolean, loads: readonly string[]) =>
    f(
      [18, 100],
      [
        'M30 108L64 112',
        'M64 114L90 117L112 118',
        line([64, 110], knee, ankle),
        towel ? 'M36 108L50 92L62 82' : line([36, 108], [52, 92], ankle),
        'M30 108L14 116L8 104',
      ],
      towel ? [line([62, 82], ankle)] : [],
      loads,
    );
  return {
    label:
      l === 1
        ? 'sur le côté, tirer le talon avec une serviette'
        : 'sur le côté, talon vers la fesse',
    propLabel: 'La serviette',
    views: [
      side([
        lying([92, 110], [114, 104], l === 1, []),
        pick(l, [
          lying([92, 110], [88, 84], true, [arrow([112, 100], [96, 78], [112, 84])]),
          lying([92, 110], [72, 96], false, [arrow([110, 100], [84, 84], [106, 82])]),
          lying([86, 112], [66, 102], false, [arrow([92, 98], [72, 96], [84, 92])]),
        ]),
      ]),
    ],
  };
}
function glute(l: MobilityLevel): MobilityPose {
  if (l === 1) {
    const sit = (lean: number) =>
      f(
        [37 + lean * 1.4, 38 + lean / 2],
        [
          line([37 + lean, 52 + lean / 2], [38, 84]),
          sitLegs,
          'M38 84L58 68L70 84',
          line([37 + lean, 56 + lean / 2], [46 + lean, 74], [58, 72]),
        ],
        [chair],
        lean ? [arrow([50, 24], [76, 40], [68, 24])] : [],
      );
    // La jambe droite n'est pas au sol : genou ouvert, cheville sur l'autre genou.
    const crossed = (head: Point, arms: readonly string[], loads: readonly string[] = []) =>
      f(
        head,
        [
          'M60 48L60 86',
          line(SL, SR),
          'M50 86L70 86',
          'M50 86L44 98L44 120',
          'M70 86L96 80L46 97',
          ...arms,
        ],
        chairFront,
        loads,
      );
    const cross = crossed([60, 32], lap);
    const bend = crossed(
      [60, 42],
      [line(SL, [40, 72], [48, 90]), line(SR, [86, 68], [84, 82])],
      [arrow([98, 34], [98, 60])],
    );
    return {
      label: 'assis, cheville sur le genou, pencher le buste',
      views: [side([sit(0), sit(12)]), front([cross, bend])],
    };
  }
  const lying = (knee: Point, foot: Point, over: Point, hands: boolean, loads: readonly string[]) =>
    f(
      [18, 108],
      [
        'M30 114L62 116',
        line([62, 116], knee, foot),
        line([62, 116], over, knee),
        hands
          ? line([34, 114], [46, 98], [(62 + knee[0]) / 2, (116 + knee[1]) / 2])
          : 'M34 115L56 119',
      ],
      [],
      loads,
    );
  return {
    label: 'allongé, cheville sur le genou, ramener la jambe',
    views: [
      side([
        lying([82, 88], [96, 118], [62, 84], false, []),
        l === 3
          ? lying([46, 82], [72, 84], [70, 76], true, [arrow([98, 84], [66, 62], [92, 62])])
          : lying([62, 82], [88, 84], [80, 76], true, [arrow([104, 90], [86, 66], [104, 70])]),
      ]),
    ],
  };
}
function hips(l: MobilityLevel): MobilityPose {
  const pillow = 'M18 68L38 68L38 92L18 92Z';
  const lying = (leg: string, props: readonly string[], loads: readonly string[]) =>
    f(
      [60, 16],
      [
        'M60 30L60 70',
        'M42 32L78 32',
        'M52 70L68 70',
        'M52 70L52 98L52 126',
        leg,
        'M42 32L24 50L14 64',
        'M78 32L96 50L106 64',
      ],
      props,
      loads,
    );
  const start = lying('M68 70L92 90L76 114', l === 1 ? [pillow] : [], []);
  const end = pick(l, [
    lying('M68 70L30 80L42 100', [pillow], [arrow([72, 92], [44, 66], [66, 68])]),
    lying('M68 70L24 80L38 102', [], [arrow([76, 92], [28, 66], [66, 56])]),
    lying('M68 70L40 84L10 94', [], [arrow([76, 92], [22, 108], [60, 118])]),
  ]);
  return {
    label: pick(l, [
      'allongé, le genou plié passe de l’autre côté jusqu’à un coussin',
      'allongé, le genou plié passe de l’autre côté',
      'allongé, la jambe tendue passe de l’autre côté',
    ]),
    propLabel: 'Le coussin',
    views: [one('Vu de dessus, allongé', [start, end], { noGround: true, mat: true })],
  };
}

// ── Debout ou accroupi ──
function squat(l: MobilityLevel): MobilityPose {
  const props = l === 1 ? ['M20 122L20 92L48 92L48 122M20 92L20 60'] : [];
  const stand = f(
    [64, 24],
    ['M63 38L61 74', 'M61 74L63 98L61 120L72 120', 'M63 42L68 60L74 66'],
    props,
  );
  const low = pick(l, [
    f([72, 32], ['M68 46L54 78', 'M54 78L76 94L66 120L78 120', 'M68 50L82 62L94 64'], props, [
      arrow([38, 50], [44, 72]),
    ]),
    f([72, 46], ['M66 58L44 90', 'M44 90L76 92L66 120L78 120', 'M66 62L82 72L96 70'], props, [
      arrow([30, 54], [34, 80]),
    ]),
    f([72, 58], ['M66 70L50 108', 'M50 108L82 94L66 120L78 120', 'M66 74L82 82L96 80'], props, [
      arrow([30, 68], [34, 102]),
    ]),
  ]);
  return {
    label: pick(l, [
      'descendre à mi-hauteur devant une chaise',
      's’accroupir, talons au sol',
      's’accroupir le plus bas possible',
    ]),
    propLabel: 'La chaise',
    views: [side([stand, low])],
  };
}
function toetouch(l: MobilityLevel): MobilityPose {
  const stand = f([58, 22], ['M57 36L54 74', 'M54 74L58 98L56 120L68 120', 'M57 42L60 60L62 76']);
  const bent = pick(l, [
    f(
      [78, 40],
      ['M70 50L48 76', 'M48 76L66 96L56 120L68 120', 'M70 50L70 70L68 92'],
      [],
      [arrow([82, 56], [88, 84])],
    ),
    f(
      [86, 70],
      ['M76 68L46 74', 'M46 74L62 96L56 120L68 120', 'M76 68L72 88L68 104'],
      [],
      [arrow([92, 80], [88, 104])],
    ),
    f(
      [82, 94],
      ['M74 86L48 68', 'M48 68L58 94L56 120L68 120', 'M74 86L70 102L70 118'],
      [],
      [arrow([98, 94], [92, 118])],
    ),
  ]);
  return {
    label: pick(l, [
      'se pencher jusqu’aux genoux',
      'se pencher jusqu’aux tibias',
      'se pencher vers le sol, jambes presque tendues',
    ]),
    views: [side([stand, bent])],
  };
}
function hipcircle(l: MobilityLevel): MobilityPose {
  const knee: Point = l === 1 ? [70, 90] : [78, 76];
  const arm = l === 3 ? 'M52 42L58 60L62 76' : 'M52 42L76 62L105 66';
  const props = l === 3 ? [] : [support];
  const pose = (leg: string, loads: readonly string[]) =>
    f([52, 22], ['M52 36L52 72', 'M52 72L52 96L52 120L62 120', leg, arm], props, loads);
  return {
    label:
      l === 3
        ? 'sur une jambe sans appui, ronds de genou'
        : 'sur une jambe, une main sur l’appui, ronds de genou',
    views: [
      side([
        pose('M52 72L56 96L54 118', []),
        pose(line([52, 72], knee, [knee[0] - 6, knee[1] + 24]), [
          loop(knee[0], knee[1], pick(l, [8, 14, 14])),
        ]),
      ]),
    ],
  };
}
function legswing(l: MobilityLevel): MobilityPose {
  const back = pick<Point>(l, [
    [44, 116],
    [30, 108],
    [20, 92],
  ]);
  const ahead = pick<Point>(l, [
    [68, 116],
    [84, 104],
    [96, 80],
  ]);
  const pose = (foot: Point, loads: readonly string[]) =>
    f(
      [52, 22],
      ['M52 36L52 72', 'M52 72L52 96L52 120L62 120', line([52, 72], foot), 'M52 42L76 62L105 66'],
      [support],
      loads,
    );
  return {
    label: 'balancer la jambe, une main sur l’appui',
    views: [
      side([pose(back, []), pose(ahead, [arrow(back, [ahead[0] + 2, ahead[1] - 8], [56, 126])])]),
    ],
  };
}
function pelvis(l: MobilityLevel): MobilityPose {
  if (l === 1) {
    const sit = (back: string, loads: readonly string[]) =>
      f([38, 36], [back, sitLegs, 'M38 54L24 66L38 80'], [chair], loads);
    return {
      label: 'assis, basculer le bassin d’avant en arrière',
      views: [
        side([
          sit('M38 50Q52 68 38 84', [arrow([60, 82], [52, 96], [60, 94])]),
          sit('M38 50Q26 68 38 84', [arrow([52, 96], [62, 80], [64, 94])]),
        ]),
      ],
    };
  }
  const stand = (back: string, loads: readonly string[]) =>
    f([60, 22], [back, 'M60 74L64 96L60 120L72 120', 'M60 42L46 58L58 70'], [], loads);
  if (l === 2)
    return {
      label: 'debout, mains sur les hanches, basculer le bassin',
      views: [
        side([
          stand('M60 36Q72 58 60 74', [arrow([82, 70], [72, 88], [84, 86])]),
          stand('M60 36Q46 58 60 74', [arrow([40, 88], [32, 70], [28, 86])]),
        ]),
      ],
    };
  const face = (dx: number, loads: readonly string[]) =>
    f(
      [60, 22],
      [
        line([60, 36], [60 + dx, 74]),
        'M46 42L74 42',
        line([53 + dx, 74], [67 + dx, 74]),
        line([53 + dx, 74], [50, 98], [48, 120], [41, 121]),
        line([67 + dx, 74], [70, 98], [72, 120], [79, 121]),
        line([46, 42], [34, 58], [52 + dx, 72]),
        line([74, 42], [86, 58], [68 + dx, 72]),
      ],
      [],
      loads,
    );
  return {
    label: 'debout, mains sur les hanches, grands cercles du bassin',
    views: [front([face(-8, []), face(8, [loop(60, 88, 16)])])],
  };
}
function seatedham(l: MobilityLevel): MobilityPose {
  const leg = pick(l, [
    'M38 84L70 88L88 118L98 116',
    'M38 84L102 117L108 106',
    'M38 84L102 117L100 102',
  ]);
  const pose = (lean: number, loads: readonly string[]) =>
    f(
      [37 + lean * 1.3, 38 + lean * 0.6],
      [
        line([37 + lean, 52 + lean * 0.5], [38, 84]),
        'M38 84L62 88L56 120L66 120',
        leg,
        line([37 + lean, 56 + lean * 0.5], [42 + lean, 76], [58, 84]),
      ],
      [chair],
      loads,
    );
  const lean = pick(l, [6, 16, 28]);
  return {
    label: 'assis, une jambe devant, pencher le buste dos droit',
    views: [side([pose(0, []), pose(lean, [arrow([52, 24], [66 + lean, 40], [62 + lean, 22])])])],
  };
}

// ── Le dos ──
function catcow(l: MobilityLevel): MobilityPose {
  if (l === 1) {
    const sit = (head: Point, back: string, loads: readonly string[]) =>
      f(head, [back, sitLegs, 'M40 54L52 72L66 84'], [chair], loads);
    return {
      label: 'assis, mains sur les genoux, dos rond puis droit',
      views: [
        side([
          sit([42, 38], 'M40 52Q44 68 38 84', []),
          sit([54, 48], 'M44 56Q20 58 38 84', [arrow([22, 80], [28, 46], [12, 60])]),
        ]),
      ],
    };
  }
  const four = (head: Point, back: string, loads: readonly string[]) =>
    f(head, [back, 'M80 76L80 119L88 120', 'M40 78L42 118L18 119'], [], loads);
  const ripple = l === 3 ? [arrow([30, 56], [78, 48], [54, 32])] : [arrow([60, 36], [60, 52])];
  return {
    label:
      l === 3
        ? 'à quatre pattes, dos rond puis plat, vertèbre par vertèbre'
        : 'à quatre pattes, dos rond puis plat',
    views: [
      side([four([96, 68], 'M82 76L40 78', []), four([94, 90], 'M80 76Q60 42 40 78', ripple)]),
    ],
  };
}
function openbook(l: MobilityLevel): MobilityPose {
  const label = pick(l, [
    'assis sur une chaise, tourner le buste en tenant le dossier',
    'assis au sol, tourner le buste vers la main posée',
    'assis au sol, tourner plus loin, l’autre bras contre le genou',
  ]);
  if (l === 1)
    return {
      label,
      propLabel: 'La chaise et son dossier',
      views: [
        front([
          turnedFront(0, () => lap),
          turnedFront(50, (a, b) => [line(a, [66, 72], [82, 66]), line(b, [86, 62], [82, 58])], [
            turnArrow,
          ]),
        ]),
      ],
    };
  const floor = ['M58 114L80 92L86 119L94 119', 'M58 114L86 118L112 118'];
  const sit = (nose: string, arms: readonly string[], loads: readonly string[]) =>
    f([56, 56], ['M56 70L58 114', ...floor, nose, ...arms], [], loads);
  return {
    label,
    views: [
      side([
        sit('M64 56L70 56', ['M56 74L68 90L78 98', 'M56 74L42 96L34 119'], []),
        sit(
          'M48 56L40 56',
          [
            l === 3 ? 'M56 74L76 94L84 76' : 'M56 74L68 90L78 96',
            l === 3 ? 'M56 74L32 94L26 119' : 'M56 74L40 96L34 119',
          ],
          [arrow([74, 46], [32, 46], l === 3 ? [52, 20] : [54, 30])],
        ),
      ]),
    ],
  };
}
function twist(l: MobilityLevel): MobilityPose {
  const deg = pick(l, [35, 55, 90]);
  const start =
    l === 1
      ? turnedFront(0, (a, b) => [line(a, [44, 66], [66, 58]), line(b, [76, 66], [54, 58])])
      : turnedFront(0, (a, b) => [line(a, [60, 64]), line(b, [60, 64])]);
  const hands: Point = l === 3 ? [112, 50] : [100, 58];
  const end = turnedFront(
    deg,
    (a, b) =>
      l === 1
        ? [line(a, [58, 68], [76, 58]), line(b, [84, 66], [64, 58])]
        : [line(a, hands), line(b, hands)],
    [turnArrow],
  );
  return {
    label:
      l === 1
        ? 'assis, mains sur la poitrine, tourner le buste'
        : 'assis, bras tendus mains jointes, tourner le buste',
    propLabel: 'La chaise',
    views: [front([start, end])],
  };
}

// ── Épaules, poitrine, nuque ──
function armcircle(l: MobilityLevel): MobilityPose {
  const r = pick(l, [5, 9, 20]);
  const cx = l === 3 ? 22 : 18;
  const out = ['M46 50L30 50L18 50', 'M74 50L90 50L102 50'];
  return {
    label: pick(l, [
      'assis, petits cercles de bras',
      'assis, cercles de bras de plus en plus grands',
      'assis, les plus grands cercles possibles',
    ]),
    propLabel: 'La chaise',
    views: [front([seated(out), seated(out, [loop(cx, 50, r), loop(120 - cx, 50, r)])])],
  };
}
function doorway(l: MobilityLevel): MobilityPose {
  const closed = l === 1 ? 70 : 58;
  const open = pick(l, ['M46 50L34 62L22 68', 'M46 50L28 50L10 50', 'M46 50L28 48L10 46']);
  const mirror = pick(l, ['M74 50L86 62L98 68', 'M74 50L92 50L110 50', 'M74 50L92 48L110 46']);
  const deg = (pick(l, [50, 90, 112]) * Math.PI) / 180;
  const spread = (at: (s: number, fr: number) => Point) =>
    [-1, 1].map((s) => line(at(20 * s, 0), at(s * (20 + 28 * Math.sin(deg)), 28 * Math.cos(deg))));
  const swing = [-1, 1].map((s) =>
    arrow(
      [60 + 8 * s, 22],
      [60 + s * (20 + 33 * Math.sin(deg)), 64 - 33 * Math.cos(deg)],
      [60 + s * 46, 24],
    ),
  );
  return {
    label: pick(l, [
      'assis, ouvrir un peu les bras, plus bas',
      'assis, ouvrir les bras à hauteur d’épaules',
      'assis, ouvrir les bras et serrer les omoplates',
    ]),
    propLabel: 'La chaise',
    views: [
      front([
        seated([
          line(SL, [46, closed], [59, closed - 4]),
          line(SR, [74, closed], [61, closed - 4]),
        ]),
        seated([open, mirror]),
      ]),
      above([top(reach), top(spread, swing)]),
    ],
  };
}
function wallslide(l: MobilityLevel): MobilityPose {
  const pose = (elbow: Point, hand: Point, loads: readonly string[]) =>
    f([44, 38], ['M42 52L38 84', sitLegs, line([42, 55], elbow, hand)], [chair], loads);
  const end = pick(l, [
    pose([62, 50], [58, 30], [arrow([74, 66], [70, 30], [80, 48])]),
    pose([56, 32], [46, 10], [arrow([76, 60], [62, 10], [84, 28])]),
    pose([40, 30], [28, 8], [arrow([76, 40], [42, 4], [72, 6])]),
  ]);
  return {
    label: pick(l, [
      'assis, mains croisées jusqu’au front',
      'assis, mains croisées au-dessus de la tête',
      'assis, bras derrière les oreilles',
    ]),
    propLabel: 'La chaise',
    views: [side([pose([54, 70], [66, 74], []), end])],
  };
}
function crossarm(l: MobilityLevel): MobilityPose {
  // Le bras étiré dépasse du corps ; l'autre passe par-dessous, coude bas, et le crochète.
  const across = pick(l, ['M74 50L52 72L22 60', 'M74 50L12 62', 'M74 50L12 50']);
  const help = pick(l, ['M46 50L22 82L36 62', 'M46 50L22 82L34 56', 'M46 50L22 76L32 48']);
  return {
    label:
      l === 1
        ? 'assis, un bras devant la poitrine, coude un peu plié'
        : 'assis, un bras tendu devant la poitrine',
    propLabel: 'La chaise',
    helpLabel: 'L’autre bras, qui ramène',
    views: [
      front([
        seated(lap),
        { ...seated([across], [arrow([44, 26], [20, 34], [28, 24])]), helps: [help] },
      ]),
      // Vu de dessus, on distingue le bras étiré (devant) de celui qui le ramène (crochet).
      above([
        top((at) => [line(at(-20, 0), at(-12, 18)), line(at(20, 0), at(12, 18))]),
        helped(
          (at) => line(at(-20, 0), at(-34, 8), at(-16, 27)),
          (at) => [
            line(
              at(20, 0),
              at(
                ...pick<Point>(l, [
                  [0, 32],
                  [14, 24],
                  [16, 19],
                ]),
              ),
              at(-36, 22 - l),
            ),
          ],
          [arrow([38, 16], [38, 32])],
        ),
      ]),
    ],
  };
}
function neck(l: MobilityLevel): MobilityPose {
  const head: Point = pick(l, [
    [54, 33],
    [48, 36],
    [46, 37],
  ]);
  const onHead = line(SL, [20, 28], [head[0], head[1] - 13]);
  const rest = line(SR, [78, 70], [70, 84]);
  const arms = pick(l, [lap, [onHead, rest], [onHead, line(SR, [84, 70], [82, 90])]]);
  return {
    label: pick(l, [
      'assis, pencher à peine la tête, sans la main',
      'assis, oreille vers l’épaule, la main posée',
      'assis, une main tient l’assise, oreille vers l’épaule',
    ]),
    propLabel: 'La chaise',
    views: [front([seated(lap), seated(arms, [arrow([72, 20], [40, 16], [56, 4])], head)])],
  };
}
function wrist(l: MobilityLevel): MobilityPose {
  if (l === 1) {
    const table = 'M70 122L70 80L112 80M108 80L108 122';
    const pose = (hx: number, loads: readonly string[]) =>
      f(
        [hx + 8, 34],
        [
          line([hx + 4, 48], [hx - 6, 78]),
          line([hx - 6, 78], [hx, 98], [hx - 6, 120], [hx + 6, 120]),
          line([hx + 4, 52], [80, 78], [72, 78]),
        ],
        [table],
        loads,
      );
    return {
      label: 'debout, mains à plat sur une table, doigts vers soi',
      propLabel: 'La table',
      views: [side([pose(52, []), pose(40, [arrow([34, 60], [16, 66])])])],
    };
  }
  const four = (hx: number, loads: readonly string[]) =>
    f(
      [hx + 56, 68],
      [
        line([hx + 40, 76], [hx, 80]),
        line([86, 118], [hx + 40, 76]),
        'M86 119L74 119',
        line([hx, 80], [36, 118], [14, 119]),
      ],
      [],
      loads,
    );
  return {
    label: 'à quatre pattes, doigts vers les genoux, reculer le bassin',
    views: [
      side([four(40, []), four(l === 3 ? 18 : 28, [arrow([46, 56], [l === 3 ? 12 : 26, 62])])]),
    ],
  };
}

const POSES: Record<MobilityKey, (level: MobilityLevel) => MobilityPose> = {
  ankle,
  calf,
  hipflexor,
  hamstring,
  quad,
  glute,
  hips,
  squat,
  bridge,
  toetouch,
  hipcircle,
  anklecircle,
  hipfront,
  pelvis,
  seatedham,
  catcow,
  openbook,
  wallslide,
  doorway,
  crossarm,
  wrist,
  neck,
  legswing,
  armcircle,
  lunge,
  twist,
};

export function mobilityPose(key: MobilityKey, level: MobilityLevel): MobilityPose {
  return POSES[key](level);
}
