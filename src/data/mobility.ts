// Défi mobilité : 4 semaines, 3 séances d'environ 8 minutes par semaine, choisies selon le sport.
// Chaque mouvement se tient ou se répète en douceur pendant 30 secondes (par côté s'il y en a un).

export type MobilitySport = 'course' | 'muscu' | 'tennis' | 'marche' | 'general';

export interface MobilityMove {
  name: string;
  /** Ce que ça fait bouger. */
  zone: string;
  why: string;
  how: readonly string[];
  easier: string;
  side?: boolean;
  /** 2 quand une seule photo ne montre pas le geste. */
  photos?: 2;
}

export const MOBILITY_MOVES = {
  ankle: {
    name: 'Genoux pliés, talon au sol',
    zone: 'les chevilles',
    why: 'Une cheville qui plie bien aide à s’accroupir et à dérouler le pied.',
    how: [
      'Debout, un pied devant l’autre, près d’un appui.',
      'Pliez les deux genoux en gardant le talon arrière au sol.',
      'Tenez dès que ça tire au bas du mollet.',
    ],
    easier: 'Pliez à peine.',
    side: true,
  },
  calf: {
    name: 'Mollet contre le mur',
    zone: 'les mollets',
    why: 'Des mollets souples soulagent la marche et la course.',
    how: [
      'Les mains contre le mur, une jambe loin derrière.',
      'Gardez la jambe arrière tendue et le talon au sol.',
      'Pliez la jambe de devant jusqu’à sentir le mollet, puis tenez.',
    ],
    easier: 'Reculez moins le pied arrière.',
    side: true,
  },
  hipflexor: {
    name: 'Avant de la hanche, un genou au sol',
    zone: 'l’avant des hanches',
    why: 'Rester assis raccourcit l’avant de la hanche et tire sur le bas du dos.',
    how: [
      'Un genou au sol sur un coussin, l’autre pied à plat devant.',
      'Serrez la fesse du genou posé et avancez un peu le bassin.',
      'Buste droit, respirez.',
    ],
    easier: 'Tenez-vous à une chaise et avancez à peine.',
    side: true,
  },
  hamstring: {
    name: 'Jambe vers le plafond, allongé',
    zone: 'l’arrière des cuisses',
    why: 'Pour se pencher et allonger la foulée sans tirer sur le dos.',
    how: [
      'Allongé sur le dos, attrapez l’arrière d’une cuisse avec les deux mains.',
      'Tendez doucement la jambe vers le plafond.',
      'Arrêtez-vous dès que ça tire, et tenez.',
    ],
    easier: 'Gardez le genou un peu plié.',
    side: true,
  },
  quad: {
    name: 'Talon vers la fesse, couché sur le côté',
    zone: 'l’avant des cuisses',
    why: 'L’avant de la cuisse travaille à chaque pas, en montée comme en descente.',
    how: [
      'Couché sur le côté, la tête posée sur le bras.',
      'Attrapez la cheville du dessus et amenez le talon vers la fesse.',
      'Genoux l’un contre l’autre, sans cambrer.',
    ],
    easier: 'Passez une serviette autour de la cheville pour l’attraper.',
    side: true,
  },
  glute: {
    name: 'Cheville sur le genou, allongé',
    zone: 'les fesses',
    why: 'Des fesses raides gênent la hanche et le bas du dos.',
    how: [
      'Allongé sur le dos, genoux pliés.',
      'Posez une cheville sur l’autre genou.',
      'Ramenez la jambe du dessous vers vous avec les deux mains.',
    ],
    easier: 'Faites-le assis : cheville sur le genou, buste un peu penché.',
    side: true,
  },
  hips: {
    name: 'Genou en travers, allongé',
    zone: 'les hanches et le bas du dos',
    why: 'Des hanches qui tournent bien protègent les genoux dans les changements d’appui.',
    how: [
      'Allongé sur le dos, bras en croix.',
      'Pliez un genou et laissez-le passer de l’autre côté du corps.',
      'Gardez les épaules au sol, regardez à l’opposé.',
    ],
    easier: 'Descendez le genou moins bas, sur un coussin.',
    side: true,
  },
  squat: {
    name: 'S’accroupir et rester en bas',
    zone: 'les hanches et les chevilles',
    why: 'La position qu’on perd le plus vite quand on ne la fait plus.',
    how: [
      'Pieds un peu plus larges que les hanches, bras devant ou mains derrière la tête.',
      'Descendez les fesses aussi bas que c’est confortable, talons au sol.',
      'Respirez en bas, puis remontez.',
    ],
    easier: 'Tenez-vous à un meuble lourd et descendez à mi-hauteur.',
  },
  catcow: {
    name: 'Dos rond puis plat, à quatre pattes',
    zone: 'toute la colonne',
    why: 'Pour dérouiller le dos en douceur.',
    how: [
      'À quatre pattes, mains sous les épaules, genoux sous les hanches.',
      'Arrondissez le dos en soufflant.',
      'En inspirant, revenez dos plat, ou creusez-le à peine.',
    ],
    easier: 'Faites-le assis sur une chaise, mains sur les genoux.',
    photos: 2,
  },
  openbook: {
    name: 'Tourner le dos, assis au sol',
    zone: 'le milieu du dos',
    why: 'La rotation du dos sert à servir, frapper, et regarder derrière soi.',
    how: [
      'Assis au sol, une jambe pliée, une main posée derrière vous.',
      'Tournez doucement le buste vers la main posée.',
      'Grandissez-vous et respirez.',
    ],
    easier: 'Faites-le assis sur une chaise, en tenant le dossier.',
    side: true,
  },
  child: {
    name: 'Fesses vers les talons, bras devant',
    zone: 'le dos et les épaules',
    why: 'Un moment pour relâcher le dos et respirer.',
    how: [
      'À genoux, reculez les fesses vers les talons.',
      'Allongez les bras devant vous, front vers le sol.',
      'Respirez lentement.',
    ],
    easier: 'Posez le front sur un coussin, fesses plus hautes.',
  },
  wallslide: {
    name: 'Bras vers le ciel, mains croisées',
    zone: 'les épaules et les côtés',
    why: 'Pour lever les bras sans cambrer.',
    how: [
      'Debout, mains croisées, pieds écartés comme les hanches.',
      'Montez les bras au-dessus de la tête, paumes vers le ciel.',
      'Grandissez-vous sans cambrer, et tenez.',
    ],
    easier: 'Ne montez que jusqu’à hauteur du front.',
  },
  doorway: {
    name: 'Ouvrir les bras en grand',
    zone: 'la poitrine et l’avant des épaules',
    why: 'Pour ne pas finir les épaules enroulées vers l’avant.',
    how: [
      'Debout, mains jointes devant vous, à hauteur d’épaules.',
      'Ouvrez les bras en grand sur les côtés.',
      'Revenez, puis recommencez lentement.',
    ],
    easier: 'Ouvrez moins loin, les bras plus bas.',
    photos: 2,
  },
  crossarm: {
    name: 'Bras en travers de la poitrine',
    zone: 'l’arrière des épaules',
    why: 'L’arrière de l’épaule se raidit avec les frappes et les tirages.',
    how: [
      'Passez un bras tendu devant la poitrine.',
      'Avec l’autre bras, ramenez-le doucement vers vous.',
      'Épaules basses.',
    ],
    easier: 'Pliez un peu le bras tiré.',
    side: true,
  },
  wrist: {
    name: 'Poignets, doigts vers soi',
    zone: 'les poignets et les avant-bras',
    why: 'Pour les appuis, les barres et la raquette.',
    how: [
      'À quatre pattes, paumes au sol, doigts tournés vers vos genoux.',
      'Reculez un peu le poids jusqu’à sentir les avant-bras.',
      'Revenez dès que ça tire trop.',
    ],
    easier: 'Debout, les mains sur une table.',
  },
  neck: {
    name: 'Oreille vers l’épaule',
    zone: 'la nuque',
    why: 'Pour relâcher une nuque crispée.',
    how: [
      'Debout ou assis, épaules basses.',
      'Penchez l’oreille vers une épaule, sans tourner la tête.',
      'La main posée sur la tête, sans tirer.',
    ],
    easier: 'Penchez à peine, sans la main.',
    side: true,
  },
  legswing: {
    name: 'Balancer la jambe',
    zone: 'les hanches',
    why: 'Pour réveiller la hanche en mouvement.',
    how: [
      'Une main sur un appui, debout sur une jambe.',
      'Balancez l’autre jambe d’avant en arrière.',
      'Petit au début, puis un peu plus grand. Buste droit.',
    ],
    easier: 'Faites de petits balancements.',
    side: true,
    photos: 2,
  },
  armcircle: {
    name: 'Grands cercles de bras',
    zone: 'les épaules',
    why: 'Pour réveiller les épaules.',
    how: [
      'Debout, bras tendus sur les côtés.',
      'Faites des cercles, petits puis grands.',
      'Changez de sens à mi-temps.',
    ],
    easier: 'Gardez des cercles petits.',
  },
  lunge: {
    name: 'Grande fente, mains au sol',
    zone: 'les hanches',
    why: 'Un grand mouvement qui ouvre les hanches et réveille les jambes.',
    how: [
      'Un grand pas en avant, les deux mains au sol près du pied.',
      'Jambe arrière longue, laissez le bassin descendre.',
      'Respirez, puis remontez et recommencez.',
    ],
    easier: 'Posez le genou arrière au sol et les mains sur une marche.',
    side: true,
    photos: 2,
  },
  twist: {
    name: 'Tourner le buste, debout',
    zone: 'le dos',
    why: 'La rotation sert à chaque frappe et à chaque foulée.',
    how: [
      'Debout, bras tendus devant vous, mains jointes, genoux souples.',
      'Tournez le buste d’un côté, puis de l’autre (le ballon de la photo est facultatif).',
      'Le bassin reste presque face à vous.',
    ],
    easier: 'Tournez moins loin.',
    photos: 2,
  },
} satisfies Record<string, MobilityMove>;

export type MobilityKey = keyof typeof MOBILITY_MOVES;
export type MobilitySession = 'A' | 'B';

export const MOBILITY_SPORTS: Record<
  MobilitySport,
  { label: string; icon: string; goal: string; sessions: Record<MobilitySession, MobilityKey[]> }
> = {
  course: {
    label: 'Course',
    icon: 'directions_run',
    goal: 'Chevilles, hanches et cuisses pour une foulée plus libre',
    sessions: {
      A: ['legswing', 'ankle', 'calf', 'hipflexor', 'hamstring', 'glute'],
      B: ['lunge', 'calf', 'quad', 'hips', 'twist', 'hamstring'],
    },
  },
  muscu: {
    label: 'Musculation',
    icon: 'fitness_center',
    goal: 'Épaules, hanches et chevilles pour mieux bouger sous la charge',
    sessions: {
      A: ['catcow', 'squat', 'ankle', 'wallslide', 'doorway', 'hipflexor'],
      B: ['armcircle', 'openbook', 'wrist', 'crossarm', 'hips', 'child'],
    },
  },
  tennis: {
    label: 'Tennis',
    icon: 'sports_tennis',
    goal: 'Rotation du dos, épaules et appuis',
    sessions: {
      A: ['armcircle', 'openbook', 'crossarm', 'doorway', 'hips', 'ankle'],
      B: ['twist', 'lunge', 'wrist', 'wallslide', 'glute', 'calf'],
    },
  },
  marche: {
    label: 'Marche',
    icon: 'hiking',
    goal: 'Mollets, hanches et dos pour marcher longtemps à l’aise',
    sessions: {
      A: ['ankle', 'calf', 'quad', 'hipflexor', 'twist', 'neck'],
      B: ['legswing', 'hamstring', 'calf', 'glute', 'catcow', 'doorway'],
    },
  },
  general: {
    label: 'Tout le corps',
    icon: 'self_improvement',
    goal: 'Un peu de tout, pour se sentir moins raide',
    sessions: {
      A: ['catcow', 'child', 'hipflexor', 'hamstring', 'doorway', 'neck'],
      B: ['squat', 'openbook', 'wallslide', 'glute', 'calf', 'twist'],
    },
  },
};

/** Les photos d'un mouvement (`public/mobility/`, cf. scripts/fetch-mobility-photos.mjs). */
export function mobilityPhotos(key: MobilityKey): string[] {
  const move: MobilityMove = MOBILITY_MOVES[key];
  return (move.photos ? ['', '-1'] : ['']).map((n) => `/mobility/${key}${n}.jpg`);
}
