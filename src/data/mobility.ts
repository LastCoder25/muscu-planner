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
}

export const MOBILITY_MOVES = {
  ankle: {
    name: 'Genou vers le mur',
    zone: 'les chevilles',
    why: 'Une cheville qui plie bien aide à s’accroupir et à dérouler le pied.',
    how: [
      'Face au mur, les mains posées dessus, un pied devant l’autre.',
      'Avancez le genou de devant vers le mur sans décoller le talon.',
      'Revenez, puis recommencez lentement.',
    ],
    easier: 'Rapprochez le pied du mur.',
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
    name: 'Arrière de la cuisse, talon sur une marche',
    zone: 'l’arrière des cuisses',
    why: 'Pour se pencher et allonger la foulée sans tirer sur le dos.',
    how: [
      'Posez un talon sur une marche basse, jambe presque tendue.',
      'Dos droit, penchez-vous doucement en avant depuis les hanches.',
      'Arrêtez-vous dès que ça tire un peu, et tenez.',
    ],
    easier: 'Posez le talon au sol, sans marche.',
    side: true,
  },
  quad: {
    name: 'Talon vers la fesse',
    zone: 'l’avant des cuisses',
    why: 'L’avant de la cuisse travaille à chaque pas, en montée comme en descente.',
    how: [
      'Debout, une main sur un appui.',
      'Attrapez votre cheville et amenez le talon vers la fesse.',
      'Genoux côte à côte, bassin droit.',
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
    name: 'Les genoux d’un côté puis de l’autre, assis',
    zone: 'les hanches',
    why: 'Des hanches qui tournent bien protègent les genoux dans les changements d’appui.',
    how: [
      'Assis au sol, mains derrière vous, pieds écartés, genoux pliés.',
      'Laissez les deux genoux descendre d’un côté.',
      'Remontez et passez de l’autre côté, sans forcer.',
    ],
    easier: 'Reculez les mains et descendez moins.',
  },
  squat: {
    name: 'Accroupi en se tenant',
    zone: 'les hanches et les chevilles',
    why: 'La position qu’on perd le plus vite quand on ne la fait plus.',
    how: [
      'Tenez-vous à un meuble lourd ou à une rampe.',
      'Descendez les fesses aussi bas que c’est confortable, talons au sol.',
      'Respirez en bas, puis remontez en vous aidant des bras.',
    ],
    easier: 'Descendez à mi-hauteur seulement.',
  },
  catcow: {
    name: 'Dos rond, dos creux à quatre pattes',
    zone: 'toute la colonne',
    why: 'Pour dérouiller le dos en douceur.',
    how: [
      'À quatre pattes, mains sous les épaules, genoux sous les hanches.',
      'Arrondissez le dos en soufflant.',
      'Creusez-le doucement en inspirant.',
    ],
    easier: 'Faites-le assis sur une chaise, mains sur les genoux.',
  },
  openbook: {
    name: 'Ouvrir le bras, couché sur le côté',
    zone: 'le milieu du dos',
    why: 'La rotation du dos sert à servir, frapper, et regarder derrière soi.',
    how: [
      'Couché sur le côté, genoux pliés, bras tendus devant.',
      'Ouvrez le bras du dessus vers l’arrière en le suivant des yeux.',
      'Gardez les genoux au sol, puis revenez.',
    ],
    easier: 'Ouvrez moins loin.',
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
    name: 'Bras qui glissent contre le mur',
    zone: 'les épaules',
    why: 'Pour lever les bras sans cambrer.',
    how: [
      'Dos au mur, coudes pliés à hauteur des épaules.',
      'Faites glisser les bras vers le haut aussi loin que c’est confortable.',
      'Redescendez lentement.',
    ],
    easier: 'Décollez un peu les bras du mur.',
  },
  doorway: {
    name: 'Poitrine, avant-bras sur le mur',
    zone: 'la poitrine et l’avant des épaules',
    why: 'Pour ne pas finir les épaules enroulées vers l’avant.',
    how: [
      'Posez l’avant-bras contre un montant de porte, coude à hauteur d’épaule.',
      'Tournez doucement le buste à l’opposé.',
      'Tenez, sans hausser l’épaule.',
    ],
    easier: 'Posez le coude plus bas.',
    side: true,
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
      'Assis ou debout, épaules basses.',
      'Penchez l’oreille vers une épaule, sans tourner la tête.',
      'Laissez le poids de la tête faire, sans tirer avec la main.',
    ],
    easier: 'Penchez à peine.',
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
    name: 'Grande fente, un bras vers le ciel',
    zone: 'les hanches et le dos',
    why: 'Un seul mouvement qui ouvre les hanches et tourne le dos.',
    how: [
      'Un grand pas en avant, les deux mains au sol près du pied.',
      'Levez vers le ciel le bras du côté du pied avancé.',
      'Reposez la main, puis recommencez.',
    ],
    easier: 'Posez le genou arrière au sol et les mains sur une marche.',
    side: true,
  },
  twist: {
    name: 'Tourner le buste, debout',
    zone: 'le dos',
    why: 'La rotation sert à chaque frappe et à chaque foulée.',
    how: [
      'Debout, pieds écartés comme les hanches, genoux souples.',
      'Tournez le buste à droite puis à gauche, bras relâchés.',
      'Le bassin reste presque face à vous.',
    ],
    easier: 'Croisez les bras sur la poitrine et tournez moins.',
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
