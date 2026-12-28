// « Rester fort » : le contenu du programme (préserver son muscle avec l'âge).
// Pour des personnes ACTIVES qui ne se musclent pas : la marche reste, on ajoute ce qu'elle ne
// travaille pas. Deux séances, chaque mouvement en 3 étapes, à la maison ou au jardin.
// `id` = un exercice de la bibliothèque (image et muscle) ; les libellés sont propres au programme.

export type Place = 'maison' | 'jardin';

export interface Move {
  /** Clé stable du mouvement : la progression est suivie sur elle. */
  key: string;
  id: string;
  muscle: string;
  /** Ce que ça sert au quotidien. */
  why: string;
  /** « secondes » pour une tenue ou un port, sinon des répétitions. */
  unit?: 'sec';
  /** Un côté puis l'autre. */
  side?: boolean;
  /** Les 3 étapes, de la plus facile à la plus dure. */
  steps: Record<Place, readonly [string, string, string]>;
  how: string;
  /** Consigne propre à une étape (0 à 2), à la place de `how`. */
  stepHow?: Partial<Record<number, string>>;
  /** Sollicite la hanche ou le genou : précaution affichée. */
  joint?: boolean;
}

const squat: Move = {
  key: 'squat',
  joint: true,
  id: 'ex_goblet_squat_db',
  muscle: 'quadriceps',
  why: 'Se relever, monter, porter sans forcer sur le dos',
  steps: {
    maison: [
      'S’accroupir jusqu’à toucher une chaise',
      'S’accroupir en serrant un objet lourd contre vous',
      'S’accroupir avec l’objet lourd, 3 secondes à la descente',
    ],
    jardin: [
      'S’accroupir jusqu’à toucher un banc',
      'S’accroupir avec un objet lourd tenu contre vous',
      'S’accroupir avec un objet plus lourd, 3 secondes à la descente',
    ],
  },
  stepHow: {
    0: 'Pieds largeur des épaules. Descendez jusqu’à effleurer l’assise, pas plus bas que ce qui est confortable, puis relevez-vous.',
  },
  how: 'Pieds largeur des épaules. Poussez les fesses en arrière, dos droit, genoux dans l’axe des pieds.',
};

const stepUp: Move = {
  key: 'stepup',
  joint: true,
  id: 'ex_lunge_walking',
  muscle: 'quadriceps',
  why: 'Escaliers, chemins en pente, trottoirs',
  side: true,
  steps: {
    maison: [
      'Montée d’une marche, main sur la rampe',
      'Montée d’une marche avec un sac à dos, main sur la rampe',
      'Un grand pas en arrière, main près d’un appui',
    ],
    jardin: [
      'Montée sur une marche ou un muret bas stable',
      'Montée avec un sac à dos, une main sur un appui',
      'Un grand pas en arrière, sur sol plat',
    ],
  },
  how: 'Poussez dans le talon de la jambe qui monte, sans vous propulser avec l’autre.',
};

const push: Move = {
  key: 'push',
  id: 'ex_pushup_incline',
  muscle: 'pectoraux',
  why: 'Pousser, se rattraper, se relever du sol',
  steps: {
    maison: [
      'Pompes contre le plan de travail',
      'Pompes mains sur une table bien calée',
      'Pompes mains sur la 2ᵉ ou 3ᵉ marche',
    ],
    jardin: [
      'Pompes contre un muret haut',
      'Pompes mains sur un banc solide',
      'Pompes mains sur un muret bas',
    ],
  },
  how: 'Le corps reste droit des épaules aux talons. Plus l’appui est bas, plus c’est dur.',
};

const row: Move = {
  key: 'row',
  joint: true,
  id: 'ex_row_dumbbell',
  muscle: 'dos',
  why: 'Tirer, porter, se tenir droit',
  side: true,
  steps: {
    maison: [
      'Tirage d’un objet à anse, main sur la table',
      'Tirage d’un objet plus lourd',
      'Tirage d’un objet encore plus lourd',
    ],
    jardin: [
      'Tirage d’un objet à anse, main sur un banc',
      'Tirage d’un objet plus lourd',
      'Tirage d’un objet lourd, 2 secondes en haut',
    ],
  },
  how: 'Penché, dos plat, une main en appui. Ramenez le coude vers la hanche, sans tourner le buste.',
};

const hinge: Move = {
  key: 'hinge',
  joint: true,
  id: 'ex_romanian_deadlift',
  muscle: 'ischio-jambiers',
  why: 'Ramasser au sol sans se faire mal au dos',
  steps: {
    maison: [
      'Soulever un objet posé sur une chaise',
      'Soulever un objet lourd posé au sol',
      'Soulever deux objets lourds posés au sol',
    ],
    jardin: [
      'Soulever un objet posé en hauteur',
      'Soulever un objet lourd posé au sol',
      'Soulever deux objets lourds posés au sol',
    ],
  },
  how: 'Genoux un peu pliés, fesses en arrière, dos plat, charge collée aux jambes. Ne tournez pas avec la charge.',
};

const press: Move = {
  key: 'press',
  id: 'ex_shoulder_press_db',
  muscle: 'épaules',
  why: 'Ranger en hauteur, lever les bras chargés',
  steps: {
    maison: [
      'Lever un objet léger dans chaque main',
      'Lever deux objets de 1 à 2 kg',
      'Lever deux objets plus lourds',
    ],
    jardin: [
      'Lever un objet léger dans chaque main',
      'Lever deux objets un peu plus lourds',
      'Lever deux objets, 3 secondes à la descente',
    ],
  },
  how: 'Debout, ventre serré, sans cambrer. Arrêtez-vous avant si l’épaule fait mal.',
};

const carry: Move = {
  key: 'carry',
  joint: true,
  id: 'ex_farmer_hold',
  muscle: 'abdominaux',
  why: 'Les courses, les seaux, les valises',
  unit: 'sec',
  steps: {
    maison: [
      'Marcher avec un objet lourd dans chaque main',
      'Marcher avec deux objets plus lourds',
      'Marcher avec un seul objet lourd, sans pencher (changez de main)',
    ],
    jardin: [
      'Marcher avec un objet lourd dans chaque main',
      'Marcher avec deux objets plus lourds',
      'Marcher avec un seul objet lourd, sans pencher (changez de main)',
    ],
  },
  how: 'Épaules basses, regard devant, petits pas réguliers.',
};

const bridge: Move = {
  key: 'bridge',
  joint: true,
  id: 'ex_glute_bridge',
  muscle: 'ischio-jambiers',
  why: 'Fessiers : la marche en côte et le bas du dos',
  steps: {
    maison: [
      'Soulever les fesses, allongé au sol',
      'Soulever les fesses, 3 secondes en haut',
      'Soulever les fesses sur une jambe',
    ],
    jardin: [
      'Soulever les fesses, allongé sur un tapis',
      'Soulever les fesses avec un objet lourd sur le bas du ventre',
      'Soulever les fesses sur une jambe',
    ],
  },
  how: 'Allongé, pieds à plat. Montez le bassin en serrant les fesses, sans cambrer.',
};

const calf: Move = {
  key: 'calf',
  joint: true,
  id: 'ex_calf_raise_bw',
  muscle: 'mollets',
  why: 'Une marche sûre et des chevilles solides',
  steps: {
    maison: [
      'Pointe des pieds, main sur un appui',
      'Pointe des pieds au bord d’une marche',
      'Pointe d’un seul pied au bord d’une marche',
    ],
    jardin: [
      'Pointe des pieds, main sur un muret',
      'Pointe des pieds au bord d’une marche',
      'Pointe d’un seul pied au bord d’une marche',
    ],
  },
  how: 'Montez haut, tenez une seconde, redescendez lentement.',
};

const balance: Move = {
  key: 'balance',
  joint: true,
  id: 'ex_calf_raise_hold',
  muscle: 'mollets',
  why: 'L’équilibre, pour éviter les chutes',
  unit: 'sec',
  side: true,
  steps: {
    maison: [
      'Tenir sur un pied, près d’un appui',
      'Tenir sur un pied en tournant la tête',
      'Tenir sur un pied en bougeant les bras, près d’un appui',
    ],
    jardin: [
      'Marcher talon contre pointe le long d’un mur',
      'Tenir sur un pied sur l’herbe, près d’un appui',
      'Tenir sur un pied sur l’herbe en tournant la tête',
    ],
  },
  how: 'Gardez toujours un appui à portée de main.',
};

/** « E » : le 3ᵉ jour, court, pour l'équilibre. Il n'entre ni dans l'alternance ni dans les
 *  2 séances de force. */
export type SessionKey = 'A' | 'B' | 'E';

export const STAY_STRONG_SESSIONS: Record<SessionKey, { name: string; moves: readonly Move[] }> = {
  A: { name: 'Séance A', moves: [squat, push, row, hinge, carry, balance] },
  B: { name: 'Séance B', moves: [stepUp, press, row, bridge, calf, balance] },
  E: { name: 'Équilibre', moves: [balance, calf] },
};

/** Matériel à préparer, par séance et par lieu (sans les marches, ajoutées selon l'étape). */
const NEEDS: Record<SessionKey, Record<Place, readonly string[]>> = {
  A: {
    maison: [
      'une chaise stable',
      'une table ou un plan de travail',
      'un sac à dos',
      'deux objets lourds (sacs, bidons, packs d’eau…)',
    ],
    jardin: ['un banc', 'un muret', 'un mur', 'deux objets lourds (seaux, arrosoirs, terreau…)'],
  },
  B: {
    maison: [
      'une table bien calée',
      'un sac à dos',
      'un objet lourd (sac de courses, bidon…)',
      'deux objets légers (bouteilles, conserves…)',
      'un tapis',
      'un appui solide',
    ],
    jardin: [
      'un banc',
      'un sac à dos',
      'un objet lourd (seau, sac de terreau…)',
      'deux objets légers (petites bûches, bouteilles…)',
      'un tapis',
      'un mur',
    ],
  },
  E: {
    maison: ['un appui solide'],
    jardin: ['un mur', 'un appui solide'],
  },
};
const MARCHE: Record<Place, string> = {
  maison: 'une marche avec rampe',
  jardin: 'une marche ou un muret bas',
};

/** La liste à préparer. La marche ne sert ni au grand pas en arrière (étape 3) ni à la pointe
 *  des pieds de l'étape 1. */
export function needsFor(
  session: SessionKey,
  place: Place,
  stepOf: (key: string) => number,
): string[] {
  const marche =
    (session === 'B' && (stepOf('stepup') < 2 || stepOf('calf') > 0)) ||
    (session === 'E' && stepOf('calf') > 0);
  return [...NEEDS[session][place], ...(marche ? [MARCHE[place]] : [])];
}

/** Les rappels, un par jour. Chaque affirmation chiffrée a sa source dans `SOURCES`. */
export const TIPS: readonly string[] = [
  'Vous marchez : c’est très bien pour le cœur. Le renforcement ajoute la force, et les deux ensemble font plus que chacun seul.',
  'La force revient vite au début : les premiers progrès se sentent souvent en quelques semaines.',
  'Les muscles utilisent le sucre du sang : les entretenir est bon pour la santé sur le long terme.',
  'L’Organisation mondiale de la santé recommande du renforcement au moins 2 jours par semaine.',
  'Après 65 ans, l’OMS conseille aussi de travailler souvent l’équilibre : quelques minutes sur un pied les autres jours.',
  'Les deux dernières répétitions doivent être un peu difficiles. Trop facile : prenez un objet plus lourd.',
  'Jardiner, ranger le bois, porter les courses : tout cela compte, surtout quand ça devient un peu dur.',
  'Des protéines à chaque repas aident le muscle : laitages, œufs, poisson, viande, lentilles avec du pain ou du riz. Maladie des reins : demandez d’abord à votre médecin.',
  'Soufflez pendant l’effort, ne bloquez pas votre respiration.',
  'Laissez au moins un jour de repos entre deux séances.',
];

export const SOURCES: readonly { label: string; url: string }[] = [
  {
    label: 'OMS : activité physique, lignes directrices 2020',
    url: 'https://www.ncbi.nlm.nih.gov/books/NBK566046/',
  },
  {
    label: 'Renforcement et force après 60 ans (revue de 121 essais)',
    url: 'https://pubmed.ncbi.nlm.nih.gov/19588334/',
  },
  {
    label: 'L’exercice réduit les chutes d’environ 23 % (revue Cochrane)',
    url: 'https://pubmed.ncbi.nlm.nih.gov/30703272/',
  },
  {
    label: 'Protéines après 65 ans (société européenne de nutrition)',
    url: 'https://pubmed.ncbi.nlm.nih.gov/24814383/',
  },
  {
    label: 'Rester en forme après 65 ans (Santé.fr)',
    url: 'https://www.sante.fr/rester-en-forme-apres-65-ans',
  },
];

/** La règle pour choisir : ce qui compte est le poids, pas l'objet. */
export const LOAD_TIP =
  'Tout objet lourd fait l’affaire, s’il est facile à tenir et bien fermé. Commencez léger (environ 2 kg par main), prenez plus lourd quand c’est facile.';

const BACKPACK = 'des bouteilles d’eau, des livres, des paquets de riz, des boîtes de conserve';
/** Des idées d'objets par mouvement : on en propose plusieurs, personne n'est obligé d'avoir
 *  un seau. */
const LOAD_IDEAS: Record<string, Record<Place, string>> = {
  squat: {
    maison:
      'un sac à dos rempli de livres, un pack d’eau, un bidon de lessive, un sac de pommes de terre',
    jardin: 'un seau d’eau ou de terre, un sac de terreau, une grosse bûche, un arrosoir plein',
  },
  row: {
    maison: 'un sac de courses, un bidon de lessive, un sac à dos, une grande bouteille d’eau',
    jardin: 'un arrosoir, un seau, un sac de terreau entamé, une bûche tenue par le milieu',
  },
  hinge: {
    maison: 'un sac à dos chargé, un pack d’eau, un panier à linge plein, des sacs de courses',
    jardin: 'un seau, un sac de terreau, une caisse de bois, une grosse bûche',
  },
  press: {
    maison: 'deux bouteilles d’eau, deux boîtes de conserve, deux paquets de riz, deux haltères',
    jardin: 'deux petites bûches, deux bouteilles, deux petits sacs de terre, deux haltères',
  },
  carry: {
    maison: 'des sacs de courses, des packs d’eau, des bidons, des sacs de voyage',
    jardin: 'des seaux, des arrosoirs, des paniers de bois, des sacs de terreau',
  },
  bridge: {
    maison: 'un sac à dos chargé, un sac de riz, un pack d’eau',
    jardin: 'un sac à dos chargé, un sac de terreau, un sac de sable',
  },
};

/** Les idées pour cette étape, ou null quand elle se fait sans charge. */
export function loadIdeas(key: string, place: Place, step: number): string | null {
  if (key === 'stepup') return step === 1 ? `dans le sac à dos, ${BACKPACK}` : null;
  if (key === 'squat' && step === 0) return null;
  if (key === 'bridge' && !(place === 'jardin' && step === 1)) return null;
  return LOAD_IDEAS[key]?.[place] ?? null;
}

/** « Pourquoi » : ce qu'on y gagne, à long terme. */
export const WHY: readonly string[] = [
  'Se renforcer, c’est gagner en force et la garder : des muscles et des os entretenus, pour profiter longtemps de ce que vous aimez faire.',
  'Avec la régularité, l’activité physique aide aussi la tension, le taux de sucre, le sommeil et le moral.',
  'La marche travaille le souffle, ces exercices travaillent la force : les deux se complètent. L’OMS recommande du renforcement au moins 2 jours par semaine.',
];
