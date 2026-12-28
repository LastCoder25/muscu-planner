// Les dessins de « Rester fort », dans un repère 120 × 130 (sol à y = 122). Chaque mouvement, à
// chaque étape et dans les deux lieux, est dessiné : de côté (personnage tourné vers la droite), et
// de face quand le profil ne montre pas l'essentiel (écart des pieds et des mains, bras, tête).
// Trois couleurs, reprises par la légende : le personnage, la charge (`loads`), l'appui (`props`).
// ⚠️ Pas de photo : des sportifs en salle avec banc et haltères ne parlent pas à ce public.
import type { Place } from './stayStrong';

export interface Frame {
  head: readonly [number, number];
  /** Le premier trait part des épaules : le cou s'y raccroche. */
  body: readonly string[];
  props: readonly string[];
  loads: readonly string[];
  /** Le membre qui aide, d’une autre teinte que le corps. */
  helps?: readonly string[];
}
export interface Pose {
  label: string;
  /** Quand la première vue n’est pas de côté. */
  sideLabel?: string;
  side: readonly [Frame, Frame];
  front?: readonly [Frame, Frame];
}

const frame = (
  head: readonly [number, number],
  body: readonly string[],
  props: readonly string[] = [],
  loads: readonly string[] = [],
): Frame => ({ head, body, props, loads });

/** Une charge : un petit bloc plein (sac, seau, bouteille, bûche). */
const box = (x: number, y: number, w = 14, h = 12) =>
  `M${x} ${y}L${x + w} ${y}L${x + w} ${y + h}L${x} ${y + h}Z`;

const chair = 'M22 122L22 88L48 88L48 122M22 88L22 56';
const counter = 'M84 122L84 74L112 74M108 74L108 122';
const low = 'M78 122L78 96L112 96M108 96L108 122';
const stair = 'M64 122L64 104L116 104';
const wall = 'M110 122L110 10';
const support = 'M92 122L92 88L112 88L112 122M92 88L92 62';

// ── S'accroupir ──
const squatSide = (step: number): [Frame, Frame] => {
  const props = step === 0 ? [chair] : [];
  const held = (x: number, y: number) => (step === 0 ? [] : [box(x, y)]);
  return [
    frame([64, 24], ['M63 36L61 74L63 98L61 120', 'M63 42L68 60L74 58'], props, held(68, 48)),
    frame([70, 44], ['M67 55L46 84L75 92L66 120', 'M66 60L78 74L80 66'], props, held(72, 56)),
  ];
};
const squatFront = (step: number): [Frame, Frame] => {
  const seat = step === 0 ? ['M42 96L78 96M45 96L45 122M75 96L75 122'] : [];
  const held = (y: number) => (step === 0 ? [] : [box(52, y, 16, 14)]);
  return [
    frame(
      [60, 22],
      [
        'M60 34L60 76',
        'M46 42L74 42',
        'M53 76L67 76',
        'M53 76L48 98L45 120L37 121',
        'M67 76L72 98L75 120L83 121',
        'M46 42L42 60L55 62',
        'M74 42L78 60L65 62',
      ],
      seat,
      held(54),
    ),
    frame(
      [60, 42],
      [
        'M60 54L60 90',
        'M46 62L74 62',
        'M53 90L67 90',
        'M53 90L35 95L45 120L37 121',
        'M67 90L85 95L75 120L83 121',
        'M46 62L42 78L55 80',
        'M74 62L78 78L65 80',
      ],
      seat,
      held(72),
    ),
  ];
};

// ── Monter sur une marche, ou grand pas en arrière ──
const stepUpSide = (place: Place, step: number): [Frame, Frame] => {
  const props = place === 'maison' ? [stair, 'M58 72L108 48'] : [stair];
  const bag = (x: number, y: number) => (step === 1 ? [box(x, y, 12, 22)] : []);
  return [
    frame(
      [46, 24],
      ['M45 36L44 74L46 98L44 120', 'M45 74L68 80L74 104', 'M45 42L52 58L62 70'],
      props,
      bag(30, 42),
    ),
    frame(
      [80, 10],
      ['M78 22L76 58L76 80L76 102', 'M76 58L68 80L58 96', 'M78 28L86 44L96 53'],
      props,
      bag(63, 28),
    ),
  ];
};
const lungeSide = (place: Place): [Frame, Frame] => {
  const props = place === 'maison' ? [support] : [];
  return [
    frame([62, 24], ['M62 36L62 74L62 98L62 120L70 120', 'M62 42L76 56L90 64'], props),
    frame(
      [62, 42],
      ['M62 54L60 90L84 94L82 120L90 120', 'M60 90L40 112L24 118', 'M62 60L76 70L90 68'],
      props,
    ),
  ];
};

// ── Pompes sur un appui ──
const pushSide = (step: number): [Frame, Frame] =>
  step < 2
    ? [
        frame([66, 32], ['M61 43L47 72L36 96L24 120', 'M59 48L72 62L86 72'], [counter]),
        frame([80, 46], ['M72 54L52 78L38 100L24 120', 'M70 57L68 76L86 73'], [counter]),
      ]
    : [
        frame([86, 68], ['M76 78L52 98L38 110L24 120', 'M74 80L80 88L84 96'], [low]),
        frame([94, 82], ['M82 90L54 104L40 113L24 120', 'M80 90L68 90L84 96'], [low]),
      ];
const pushFront = (step: number): [Frame, Frame] => {
  const [top, hands, legs, down] = step < 2 ? [44, 74, 78, 14] : [70, 96, 100, 10];
  const at = (dy: number, arms: readonly string[]) =>
    frame(
      [60, top - 18 + dy],
      [
        `M60 ${top - 6 + dy}L60 ${legs + dy / 2}`,
        `M46 ${top + dy}L74 ${top + dy}`,
        `M60 ${legs + dy / 2}L52 120`,
        `M60 ${legs + dy / 2}L68 120`,
        ...arms,
      ],
      [`M12 ${hands}L108 ${hands}`],
    );
  const mid = (top + hands) / 2;
  const elbow = top + down + 3;
  return [
    at(0, [`M46 ${top}L36 ${mid}L30 ${hands}`, `M74 ${top}L84 ${mid}L90 ${hands}`]),
    at(down, [
      `M46 ${top + down}L24 ${elbow}L30 ${hands}`,
      `M74 ${top + down}L96 ${elbow}L90 ${hands}`,
    ]),
  ];
};

// ── Tirage, une main en appui ──
const table = 'M70 122L70 78L110 78M106 78L106 122';
const rowSide: [Frame, Frame] = [
  frame(
    [80, 40],
    ['M71 47L38 70L48 96L40 120', 'M68 51L76 66L82 76', 'M64 53L62 74L62 90'],
    [table],
    [box(54, 90, 16, 14)],
  ),
  frame(
    [80, 40],
    ['M71 47L38 70L48 96L40 120', 'M68 51L76 66L82 76', 'M64 53L44 52L56 66'],
    [table],
    [box(48, 66, 16, 14)],
  ),
];

// ── Ramasser, le dos plat ──
const hingeSide = (step: number): [Frame, Frame] =>
  step === 0
    ? [
        frame(
          [78, 40],
          ['M68 47L40 66L58 92L50 120', 'M65 52L76 66L88 78'],
          [support],
          [box(82, 76, 16, 12)],
        ),
        frame(
          [58, 24],
          ['M57 36L55 74L57 98L55 120', 'M57 42L62 60L68 72'],
          [support],
          [box(62, 70, 16, 12)],
        ),
      ]
    : [
        frame(
          [84, 46],
          ['M74 52L40 70L58 94L50 120', 'M70 56L70 80L70 102'],
          [],
          [box(61, 104, 18, 16)],
        ),
        frame(
          [58, 24],
          ['M57 36L55 74L57 98L55 120', 'M57 42L60 60L62 76'],
          [],
          [box(54, 78, 18, 16)],
        ),
      ];
const hingeFront = (step: number): [Frame, Frame] => {
  const block = step === 0 ? ['M42 92L78 92M45 92L45 122M75 92L75 122'] : [];
  const low = step === 0 ? 80 : 106;
  const two = step === 2;
  const loads = (y: number) => (two ? [box(36, y), box(70, y)] : [box(50, y, 20, 12)]);
  const [left, right] = two ? [43, 77] : [53, 67];
  return [
    frame(
      [60, 48],
      [
        'M60 60L60 80',
        'M46 64L74 64',
        'M53 80L67 80',
        'M53 80L50 100L50 120L43 121',
        'M67 80L70 100L70 120L77 121',
        `M46 64L44 80L${left} ${low}`,
        `M74 64L76 80L${right} ${low}`,
      ],
      block,
      loads(low),
    ),
    frame(
      [60, 22],
      [
        'M60 34L60 76',
        'M46 42L74 42',
        'M53 76L67 76',
        'M53 76L51 98L50 120L43 121',
        'M67 76L69 98L70 120L77 121',
        `M46 42L43 60L${left} 76`,
        `M74 42L77 60L${right} 76`,
      ],
      block,
      loads(76),
    ),
  ];
};

// ── Lever au-dessus de la tête ──
const pressSide: [Frame, Frame] = [
  frame([60, 30], ['M60 42L60 78L62 100L60 120', 'M60 48L74 62L76 48'], [], [box(70, 38, 12, 10)]),
  frame([56, 30], ['M60 42L60 78L62 100L60 120', 'M60 46L70 30L70 14'], [], [box(64, 4, 12, 10)]),
];
const apart = ['M53 76L50 98L48 120L41 121', 'M67 76L70 98L72 120L79 121'];
const pressBody = (arms: readonly string[]) => [
  'M60 36L60 76',
  'M46 44L74 44',
  'M53 76L67 76',
  ...apart,
  ...arms,
];
const pressFront: [Frame, Frame] = [
  frame(
    [60, 24],
    pressBody(['M46 44L32 58L36 40', 'M74 44L88 58L84 40']),
    [],
    [box(30, 30, 12, 10), box(78, 30, 12, 10)],
  ),
  frame(
    [60, 24],
    pressBody(['M46 44L40 28L40 14', 'M74 44L80 28L80 14']),
    [],
    [box(34, 4, 12, 10), box(74, 4, 12, 10)],
  ),
];

// ── Porter en marchant ──
const carrySide: [Frame, Frame] = [
  frame([60, 24], ['M60 36L60 74L60 98L60 120', 'M60 42L62 60L63 78'], [], [box(55, 80, 16, 16)]),
  frame(
    [64, 24],
    ['M63 36L60 74L76 96L82 120', 'M60 74L50 98L36 118', 'M63 42L65 60L66 78'],
    [],
    [box(58, 80, 16, 16)],
  ),
];
const carryFront = (step: number): [Frame, Frame] => {
  const one = step === 2;
  const loads = one ? [box(30, 80, 16, 18)] : [box(30, 80, 16, 18), box(74, 80, 16, 18)];
  const body = (legs: readonly string[]) => [
    'M60 36L60 76',
    'M46 44L74 44',
    'M53 76L67 76',
    ...legs,
    'M46 44L40 62L38 80',
    one ? 'M74 44L82 60L86 74' : 'M74 44L80 62L82 80',
  ];
  return [
    frame([60, 24], body(['M53 76L53 98L53 120L46 121', 'M67 76L67 98L67 120L74 121']), [], loads),
    frame([60, 24], body(['M53 76L54 98L55 120L48 121', 'M67 76L66 96L65 112L72 113']), [], loads),
  ];
};

// ── Soulever les fesses ──
const arm = 'M36 115L58 119';
const bridgeSide = (place: Place, step: number): [Frame, Frame] => {
  if (step === 2)
    return [
      frame([18, 108], ['M30 114L66 116L84 90L96 118', 'M66 116L90 102L112 90', arm]),
      frame([18, 108], ['M30 114L64 92L88 90L96 118', 'M64 92L90 80L112 68', arm]),
    ];
  const belly = (y: number) => (place === 'jardin' && step === 1 ? [box(52, y, 18, 12)] : []);
  return [
    frame([18, 108], ['M30 114L66 116L84 90L96 118', arm], [], belly(100)),
    frame([18, 108], ['M30 114L64 92L88 90L96 118', arm], [], belly(76)),
  ];
};

// ── Pointe des pieds ──
const edge = 'M62 122L62 108L116 108';
const calfSide = (step: number): [Frame, Frame] => {
  if (step === 0)
    return [
      frame(
        [60, 24],
        ['M60 36L60 74L60 98L60 120L72 120', 'M60 42L76 56L94 62'],
        [wall, 'M110 62L92 62'],
      ),
      frame(
        [60, 14],
        ['M60 26L60 64L60 88L62 110L72 120', 'M60 32L76 48L94 58'],
        [wall, 'M110 58L92 58'],
      ),
    ];
  // Au bord d'une marche : l'avant du pied posé, le talon dans le vide.
  const rail = [edge, 'M96 108L96 50'];
  const bent = (d: string) => (step === 2 ? [d] : []);
  return [
    frame(
      [56, 18],
      ['M56 30L56 68L56 92L54 112L66 108', 'M56 36L74 50L96 56', ...bent('M56 70L48 92L34 96')],
      rail,
    ),
    frame(
      [56, 11],
      ['M56 20L56 58L57 80L58 98L66 108', 'M56 26L74 42L96 52', ...bent('M56 58L48 80L34 84')],
      rail,
    ),
  ];
};
const calfFront = (step: number): [Frame, Frame] => {
  const floor = step === 0 ? 120 : 106;
  const props = step === 0 ? [] : [`M28 122L28 ${floor + 2}L92 ${floor + 2}L92 122`];
  const at = (up: number) => {
    const legs =
      step === 2
        ? [`M53 ${62 + up}L52 ${floor}`, `M67 ${62 + up}L76 ${80 + up}L64 ${92 + up}`]
        : [`M53 ${62 + up}L49 ${floor}`, `M67 ${62 + up}L71 ${floor}`];
    return frame(
      [60, 14 + up],
      [
        `M60 ${26 + up}L60 ${62 + up}`,
        `M46 ${32 + up}L74 ${32 + up}`,
        `M53 ${62 + up}L67 ${62 + up}`,
        ...legs,
        `M46 ${32 + up}L38 ${48 + up}L34 ${60 + up}`,
        `M74 ${32 + up}L84 ${46 + up}L96 ${54 + up}`,
      ],
      [...props, `M96 ${floor}L96 ${50 + up}`],
    );
  };
  return step === 0 ? [at(12), at(2)] : [at(4), at(-4)];
};

// ── Équilibre ──
const oneFootSide: [Frame, Frame] = [
  frame([60, 24], ['M60 36L60 74L60 98L60 120', 'M60 42L74 58L90 66'], [support]),
  frame(
    [60, 24],
    ['M60 36L60 74L60 98L60 120', 'M60 74L76 86L60 102', 'M60 42L74 58L90 66'],
    [support],
  ),
];
const heelToeSide: [Frame, Frame] = [
  frame(
    [56, 24],
    ['M56 36L56 74L50 98L46 120L58 120', 'M56 74L64 96L58 120L70 120', 'M56 42L76 54L96 56'],
    [wall],
  ),
  frame(
    [64, 24],
    ['M64 36L64 74L60 98L58 120L70 120', 'M64 74L74 96L70 120L82 120', 'M64 42L82 54L104 56'],
    [wall],
  ),
];
const rest = 'M96 122L96 76L116 76L116 122';
/** `nose` : la tête est tournée (un nez dépasse sur le côté). */
const standing = (lift: boolean, arms: 'appui' | 'bas' | 'ecartes', nose = false): Frame => {
  const [left, right] = {
    appui: ['M40 42L36 58L34 74', 'M68 42L84 58L96 76'],
    bas: ['M40 42L36 58L34 74', 'M68 42L72 58L74 74'],
    ecartes: ['M40 42L24 44L8 46', 'M68 42L84 44L100 46'],
  }[arms] as [string, string];
  return frame(
    [54, 22],
    [
      'M54 34L54 74',
      'M40 42L68 42',
      'M47 74L61 74',
      'M47 74L46 98L46 120L39 121',
      lift ? 'M61 74L70 92L60 102' : 'M61 74L62 98L62 120L69 121',
      left,
      right,
      ...(nose ? ['M62 22L70 22'] : []),
    ],
    [rest],
  );
};
const armsFront: [Frame, Frame] = [standing(true, 'bas'), standing(true, 'ecartes')];
const headFront: [Frame, Frame] = [standing(true, 'appui'), standing(true, 'appui', true)];
const footFront: [Frame, Frame] = [standing(false, 'appui'), standing(true, 'appui')];

// ── Les versions douces : assis, ou debout sur les deux pieds ──
const seatSide: Record<Place, string> = {
  maison: 'M26 122L26 88L66 88L66 122M26 88L26 54',
  jardin: 'M24 88L70 88M30 88L30 122M64 88L64 122',
};
const sitLegs = 'M50 84L78 86L78 120L88 120';
/** Assis de côté : `upper` = bras ou jambe qui bouge. */
const sit = (
  place: Place,
  upper: readonly string[],
  loads: readonly string[] = [],
  legs: readonly string[] = [sitLegs],
): Frame => frame([50, 34], ['M50 46L50 84', ...legs, ...upper], [seatSide[place]], loads);
const lapArm = 'M50 52L54 70L68 80';
const softSquat = (place: Place): [Frame, Frame] => {
  const seat = [
    place === 'maison'
      ? 'M16 122L16 80L48 80L48 122M16 80L16 46'
      : 'M14 80L52 80M20 80L20 122M46 80L46 122',
  ];
  return [
    frame([58, 18], ['M57 30L54 68L58 94L56 120L68 120', 'M57 36L52 54L52 68'], seat),
    frame([34, 30], ['M34 42L34 78L62 80L62 120L72 120', 'M34 50L26 64L38 78'], seat),
  ];
};
const softStepup = (place: Place): [Frame, Frame] => [
  sit(place, [lapArm]),
  // Le pied ne monte que de quelques centimètres, le genou reste plié.
  sit(place, [lapArm], [], [sitLegs, 'M50 84L78 82L94 102L103 98']),
];
const softRow = (place: Place): [Frame, Frame] => [
  sit(place, ['M50 52L66 64L86 62'], [box(84, 54, 8, 16)]),
  sit(place, ['M50 52L32 68L56 70'], [box(55, 62, 8, 16)]),
];
const softBridge = (place: Place): [Frame, Frame] => [
  sit(place, [lapArm]),
  { ...sit(place, [lapArm]), helps: ['M32 70L42 77', 'M30 82L41 82', 'M32 96L42 90'] },
];
const softCalf = (place: Place): [Frame, Frame] => [
  sit(place, [lapArm]),
  // Les pointes restent au sol, les talons montent.
  sit(place, [lapArm], [], ['M50 84L80 76L78 104L88 120']),
];
const softHinge: [Frame, Frame] = [
  frame([62, 24], ['M62 36L62 74L62 98L62 120L72 120', 'M62 42L76 56L92 64'], [support]),
  frame([78, 30], ['M74 40L58 74L62 98L62 120L72 120', 'M73 46L82 60L92 64'], [support]),
];
const seatFront = ['M32 84L88 84M38 84L38 122M82 84L82 122', 'M38 84L38 46M82 84L82 46'];
const softCarry: [Frame, Frame] = (() => {
  const sat = frame(
    [60, 24],
    [
      'M60 36L60 80',
      'M46 44L74 44',
      'M50 80L70 80',
      'M50 80L48 98L48 120L41 121',
      'M70 80L72 98L72 120L79 121',
      'M46 44L32 62L28 80',
      'M74 44L88 62L92 80',
    ],
    seatFront,
    [box(23, 78, 10, 18), box(87, 78, 10, 18)],
  );
  return [
    sat,
    {
      ...sat,
      helps: ['M10 78L18 83', 'M10 98L18 93', 'M110 78L102 83', 'M110 98L102 93'],
    },
  ];
})();
/** Deux pieds au sol, une main sur l’appui ; les pieds se rapprochent. */
const feet = (left: number, right: number): Frame =>
  frame(
    [54, 22],
    [
      'M54 34L54 74',
      'M40 42L68 42',
      'M47 74L61 74',
      `M47 74L${left} 98L${left} 120L${left - 7} 121`,
      `M61 74L${right} 98L${right} 120L${right + 7} 121`,
      'M40 42L36 58L34 74',
      'M68 42L84 58L96 76',
    ],
    [rest],
  );
const softBalance: [Frame, Frame] = [feet(36, 72), feet(51, 57)];

export function stayStrongSoftPose(key: string, place: Place): Pose | null {
  const face = (label: string, frames: [Frame, Frame]): Pose => ({
    label,
    side: frames,
    sideLabel: 'Vu de face',
  });
  switch (key) {
    case 'squat':
      return pose('s’asseoir sur un siège haut et se relever', softSquat(place));
    case 'stepup':
      return pose('assis, lever un pied de quelques centimètres', softStepup(place));
    case 'row':
      return pose('assis, ramener les coudes vers l’arrière', softRow(place));
    case 'hinge':
      return pose('debout, pencher un peu le buste, une main en appui', softHinge);
    case 'carry':
      return face('assis, serrer une bouteille dans chaque main', softCarry);
    case 'bridge':
      return pose('assis, serrer les fesses', softBridge(place));
    case 'calf':
      return pose('assis, lever les talons', softCalf(place));
    case 'balance':
      return face('debout, rapprocher les pieds, une main en appui', softBalance);
    default:
      return null;
  }
}

const pose = (label: string, side: [Frame, Frame], front?: [Frame, Frame]): Pose => ({
  label,
  side,
  ...(front && { front }),
});

export function stayStrongPose(key: string, place: Place, step: number): Pose | null {
  switch (key) {
    case 'squat':
      return pose(
        step === 0 ? 's’accroupir devant un siège' : 's’accroupir en tenant la charge contre soi',
        squatSide(step),
        squatFront(step),
      );
    case 'stepup':
      return step === 2
        ? pose('grand pas en arrière', lungeSide(place))
        : pose('montée sur une marche', stepUpSide(place, step));
    case 'push':
      return pose('pompes mains sur un appui', pushSide(step), pushFront(step));
    case 'row':
      return pose('tirage, une main en appui', rowSide);
    case 'hinge':
      return pose('ramasser le dos plat', hingeSide(step), hingeFront(step));
    case 'press':
      return pose('lever les bras au-dessus de la tête', pressSide, pressFront);
    case 'carry':
      return pose(
        step === 2 ? 'marcher avec une seule charge' : 'marcher avec une charge dans chaque main',
        carrySide,
        carryFront(step),
      );
    case 'bridge':
      return pose(
        step === 2
          ? 'soulever les fesses sur une jambe'
          : 'soulever les fesses, allongé sur le dos',
        bridgeSide(place, step),
      );
    case 'calf':
      return pose('monter sur la pointe des pieds', calfSide(step), calfFront(step));
    case 'balance':
      if (place === 'jardin' && step === 0)
        return pose('marcher talon contre pointe le long d’un mur', heelToeSide);
      if (place === 'maison' && step === 2)
        return pose('sur un pied en bougeant les bras', oneFootSide, armsFront);
      if (step === 2 || (place === 'maison' && step === 1))
        return pose('sur un pied en tournant la tête', oneFootSide, headFront);
      return pose('tenir sur un pied près d’un appui', oneFootSide, footFront);
    default:
      return null;
  }
}
