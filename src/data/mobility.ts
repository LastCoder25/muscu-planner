// Défi mobilité de la semaine : 6 mouvements, 3 passages chacun, un programme pour les sportifs,
// un autre, sans aller au sol, pour ceux qui bougent peu. Au choix : tout le corps, le haut ou le bas.
// Un passage = le mouvement tenu ou répété en douceur pendant 30 secondes (par côté s'il y en a un).
// Chaque mouvement a 3 niveaux. ⚠️ Progressions par amplitude et appui, NON validées par un
// kinésithérapeute (sources et limites : docs/domaines/sport.md).

export type MobilitySport = 'sportif' | 'douceur';
/** La partie du corps travaillée. Seul ce choix est enregistré, jamais sa raison. */
export type MobilityArea = 'corps' | 'haut' | 'bas';
export type MobilityLevel = 1 | 2 | 3;

export interface MobilityLevelText {
  how: readonly string[];
}

export interface MobilityMove {
  name: string;
  /** Ce que ça fait bouger. */
  zone: string;
  why: string;
  /** Niveau 2. */
  how: readonly string[];
  easy: MobilityLevelText;
  hard: MobilityLevelText;
  /** Les repères pour monter : du niveau 1 au 2, puis du 2 au 3. */
  goals: readonly [string, string];
  side?: boolean;
  /** 2 quand une seule photo ne montre pas le geste ; 0 quand le mouvement n'a pas sa photo. */
  photos?: 0 | 2;
  /** Les niveaux que cette photo montre fidèlement (appui, assise, amplitude) ; absent : le 2. */
  photoLevels?: readonly MobilityLevel[];
  /** L'image propre à un niveau (`<file>.jpg`) ; `exact: false` quand elle ne le suit pas. */
  levelPhotos?: Partial<Record<MobilityLevel, { file: string; exact: boolean }>>;
}

/** Les images d'un mouvement à un niveau. `exact: false` : d'une autre version, à dire à l'écran
 *  et à compléter par le dessin (`mobilityPoses.ts`). */
export interface MobilityImages {
  srcs: string[];
  exact: boolean;
}

export const MOBILITY_MOVES = {
  ankle: {
    name: 'Genoux pliés, talon au sol',
    zone: 'les chevilles',
    why: 'Une cheville qui plie bien aide à s’accroupir et à dérouler le pied.',
    how: [
      'Debout près d’un appui, la main posée, un pied devant l’autre.',
      'Pliez les deux genoux en gardant le talon arrière au sol.',
      'Tenez dès que ça tire au bas du mollet.',
    ],
    easy: {
      how: [
        'Debout près d’un appui, la main posée, un pied devant l’autre.',
        'Pliez à peine les genoux, talons au sol.',
      ],
    },
    hard: {
      how: [
        'Debout près d’un appui, la main posée, le pied arrière presque à côté de celui de devant.',
        'Pliez le genou arrière le plus loin possible, talon collé au sol.',
      ],
    },
    goals: [
      'Vous tenez 30 secondes genoux bien pliés, sans décoller le talon.',
      'Le genou arrière dépasse vos orteils, talon au sol, pendant 30 secondes.',
    ],
    side: true,
    photoLevels: [],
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
    easy: {
      how: [
        'Les mains contre le mur, le pied arrière peu reculé.',
        'Jambe arrière tendue, talon au sol.',
      ],
    },
    hard: {
      how: [
        'Les mains contre le mur, reculez le pied arrière d’une demi-longueur de plus.',
        'Jambe arrière tendue, talon au sol, hanches vers le mur.',
      ],
    },
    goals: [
      'Le talon reste au sol 30 secondes, jambe arrière tendue.',
      'Jambe de devant bien pliée, hanches vers le mur : 30 secondes, talon arrière au sol.',
    ],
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
    easy: {
      how: [
        'Un genou sur un coussin épais, l’autre pied à plat devant.',
        'Restez droit et avancez à peine le bassin.',
      ],
    },
    hard: {
      how: [
        'Un genou au sol sur un coussin, le pied de devant un peu plus loin.',
        'Serrez la fesse, avancez plus loin et penchez le buste à l’opposé du genou posé.',
      ],
    },
    goals: [
      'Vous tenez 30 secondes droit, sans cambrer.',
      'Fesse serrée et bassin avancé 30 secondes, sans gêne dans le dos.',
    ],
    side: true,
    photoLevels: [],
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
    easy: {
      how: [
        'Allongé sur le dos, attrapez l’arrière d’une cuisse.',
        'Montez la jambe en gardant le genou un peu plié.',
      ],
    },
    hard: {
      how: [
        'Allongé sur le dos, l’autre jambe allongée au sol.',
        'Montez la jambe tendue sans les mains, aussi haut que possible, et tenez.',
      ],
    },
    goals: [
      'La jambe se tend presque entièrement, 30 secondes.',
      'La jambe tendue arrive à la verticale au-dessus de la hanche.',
    ],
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
    easy: {
      how: [
        'Couché sur le côté, passez une serviette autour de la cheville du dessus.',
        'Tirez doucement le talon vers la fesse.',
      ],
    },
    hard: {
      how: [
        'Couché sur le côté, attrapez la cheville du dessus.',
        'Talon à la fesse, reculez un peu le genou en serrant la fesse.',
      ],
    },
    goals: ['Vous attrapez la cheville sans serviette.', 'Le talon touche la fesse sans cambrer.'],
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
    easy: {
      how: [
        'Assis sur une chaise, posez une cheville sur l’autre genou.',
        'Penchez un peu le buste.',
      ],
    },
    hard: {
      how: [
        'Allongé sur le dos, une cheville sur l’autre genou.',
        'Ramenez la jambe du dessous près de la poitrine, tête et épaules au sol.',
      ],
    },
    goals: [
      'Assis, vous penchez le buste sans gêne pendant 30 secondes.',
      'La cuisse arrive près de la poitrine, épaules au sol.',
    ],
    side: true,
  },
  hips: {
    name: 'Genou en travers, allongé',
    zone: 'les hanches et le bas du dos',
    why: 'Des hanches qui tournent bien protègent les genoux dans les changements d’appui.',
    how: [
      'Allongé sur le dos, les bras posés où c’est confortable.',
      'Pliez un genou et laissez-le passer de l’autre côté du corps.',
      'Laissez le dos suivre autant que c’est agréable, et respirez.',
    ],
    easy: {
      how: [
        'Allongé sur le dos, les bras posés où c’est confortable. Un coussin à côté de la hanche.',
        'Laissez le genou plié descendre jusqu’au coussin, pas plus bas.',
      ],
    },
    hard: {
      how: [
        'Allongé sur le dos, les bras posés où c’est confortable.',
        'Passez la jambe tendue de l’autre côté du corps, sans forcer.',
      ],
    },
    goals: [
      'Le genou va jusqu’au sol sans gêne.',
      'Vous tenez 30 secondes le genou au sol sans forcer.',
    ],
    side: true,
    photoLevels: [],
  },
  squat: {
    name: 'S’accroupir et rester en bas',
    zone: 'les hanches et les chevilles',
    why: 'La position qu’on perd le plus vite quand on ne la fait plus.',
    how: [
      'Pieds un peu plus larges que les hanches, les bras où ils sont à l’aise.',
      'Descendez les fesses aussi bas que c’est confortable, talons au sol.',
      'Respirez en bas, puis remontez.',
    ],
    easy: {
      how: [
        'Devant une chaise, pieds un peu plus larges que les hanches.',
        'Descendez à mi-hauteur, talons au sol, puis remontez.',
      ],
    },
    hard: {
      how: [
        'Descendez le plus bas possible, talons au sol, buste relevé.',
        'Restez en bas les 30 secondes en respirant.',
      ],
    },
    goals: [
      'Les cuisses arrivent à l’horizontale, talons au sol.',
      'Vous restez 30 secondes en bas, talons au sol, sans appui.',
    ],
    photos: 0,
    levelPhotos: { 1: { file: 'squat-n1', exact: true } },
  },
  bridge: {
    name: 'Monter le bassin, allongé',
    zone: 'l’avant des hanches et les fesses',
    why: 'Pour ouvrir l’avant des hanches sans se mettre à genoux.',
    how: [
      'Allongé sur le dos, genoux pliés, pieds à plat, bras posés le long du corps.',
      'Poussez dans les pieds et montez le bassin.',
      'Tenez en serrant les fesses, sans cambrer.',
    ],
    easy: {
      how: [
        'Allongé sur le dos, genoux pliés.',
        'Décollez à peine le bassin, puis reposez, lentement.',
      ],
    },
    hard: {
      how: [
        'Allongé sur le dos, montez le bassin, puis tendez une jambe.',
        'Tenez 15 secondes de chaque jambe, bassin à l’horizontale.',
      ],
    },
    goals: [
      'Vous montez jusqu’à aligner épaules, hanches et genoux.',
      'Vous tenez 30 secondes aligné sans que le bassin redescende.',
    ],
    levelPhotos: { 3: { file: 'bridge-n3', exact: true } },
  },
  toetouch: {
    name: 'Se pencher en avant, debout',
    zone: 'l’arrière des cuisses',
    why: 'Pour se pencher et allonger la foulée sans tirer sur le dos.',
    how: [
      'Debout, pieds écartés comme les hanches, genoux un peu pliés.',
      'Penchez-vous en avant, les bras pendent, jusqu’aux tibias.',
      'Remontez lentement, en déroulant le dos.',
    ],
    easy: {
      how: [
        'Debout, genoux pliés.',
        'Penchez-vous à peine, les bras pendent jusqu’aux genoux, puis remontez.',
      ],
    },
    hard: {
      how: [
        'Debout, jambes presque tendues.',
        'Penchez-vous, les bras pendent vers le sol, sans à-coups, puis remontez lentement.',
      ],
    },
    goals: [
      'Les doigts arrivent aux tibias sans vertige ni gêne.',
      'Les doigts approchent du sol, genoux à peine pliés.',
    ],
    photoLevels: [3],
  },
  hipcircle: {
    name: 'Ronds de genou, sur une jambe',
    zone: 'les hanches',
    why: 'Pour réveiller la hanche dans tous les sens.',
    how: [
      'Debout sur une jambe, une main sur un appui pour l’équilibre.',
      'Levez l’autre genou et dessinez de grands ronds lents.',
      'Changez de sens à mi-temps.',
    ],
    easy: {
      how: ['Debout, une main sur un appui.', 'Levez un peu le genou et dessinez de petits ronds.'],
    },
    hard: {
      how: [
        'Debout sur une jambe, sans appui.',
        'Dessinez de grands ronds très lents avec le genou levé.',
      ],
    },
    goals: [
      'Le genou monte à hauteur de hanche, 30 secondes.',
      'Vous ne posez plus la main sur l’appui de toute la série.',
    ],
    side: true,
    photos: 2,
    photoLevels: [3],
  },
  anklecircle: {
    name: 'Ronds de cheville',
    zone: 'les chevilles',
    why: 'Pour garder des chevilles mobiles et sûres à la marche.',
    how: [
      'Assis, ou debout près d’un appui, la main posée, un pied décollé du sol.',
      'Dessinez des ronds lents avec la pointe du pied.',
      'Changez de sens à mi-temps.',
    ],
    easy: {
      how: ['Assis sur une chaise, un pied décollé.', 'Faites de petits ronds lents.'],
    },
    hard: {
      how: [
        'Debout sur une jambe, une main sur un appui, l’autre pied devant.',
        'Dessinez les plus grands ronds possibles, jambe immobile.',
      ],
    },
    goals: [
      'Les ronds sont larges et réguliers dans les deux sens.',
      'Vous tenez 30 secondes debout sur une jambe.',
    ],
    side: true,
    photos: 0,
    levelPhotos: {
      1: { file: 'anklecircle-n1', exact: true },
      2: { file: 'anklecircle-n1', exact: true },
    },
  },
  hipfront: {
    name: 'Petite fente debout',
    zone: 'l’avant des hanches',
    why: 'Rester assis raccourcit l’avant de la hanche.',
    how: [
      'Debout près d’un appui, la main posée, faites un pas en avant.',
      'Pliez la jambe de devant, serrez la fesse arrière et avancez le bassin.',
      'Buste droit, respirez.',
    ],
    easy: {
      how: [
        'Debout près d’un appui, la main posée, faites un petit pas en avant.',
        'Pliez à peine, serrez la fesse arrière.',
      ],
    },
    hard: {
      how: [
        'Debout près d’un appui, la main posée, faites un grand pas en avant.',
        'Descendez le genou arrière vers le sol sans le toucher, buste droit.',
      ],
    },
    goals: [
      'Vous tenez 30 secondes droit, sans chercher votre équilibre.',
      'La jambe de devant se plie à angle droit sans déséquilibre.',
    ],
    side: true,
    photoLevels: [],
  },
  pelvis: {
    name: 'Basculer le bassin, debout',
    zone: 'le bas du dos et les hanches',
    why: 'Pour dérouiller le bas du dos en douceur.',
    how: [
      'Debout, mains sur les hanches, genoux souples.',
      'Rentrez les fesses sous vous, puis laissez-les repartir en arrière.',
      'Lentement, sans bouger les épaules.',
    ],
    easy: {
      how: [
        'Assis sur une chaise, mains sur les hanches.',
        'Basculez le bassin d’avant en arrière.',
      ],
    },
    hard: {
      how: [
        'Debout, mains sur les hanches, genoux souples.',
        'Dessinez de grands cercles lents avec le bassin, dans les deux sens.',
      ],
    },
    goals: [
      'Le bassin bouge sans que les épaules suivent.',
      'La bascule est ample et fluide pendant 30 secondes.',
    ],
    photos: 2,
  },
  seatedham: {
    name: 'Jambe tendue, assis sur une chaise',
    zone: 'l’arrière des cuisses',
    why: 'Pour se pencher sans tirer sur le dos, sans se mettre au sol.',
    how: [
      'Assis au bord d’une chaise stable, une jambe tendue, talon posé.',
      'Dos droit, penchez le buste vers l’avant jusqu’à sentir l’arrière de la cuisse.',
      'Tenez en respirant.',
    ],
    easy: {
      how: ['Assis sur une chaise, une jambe devant, genou un peu plié.', 'Penchez à peine.'],
    },
    hard: {
      how: [
        'Assis au bord d’une chaise, jambe tendue, pointe du pied ramenée vers vous.',
        'Penchez le buste, dos droit.',
      ],
    },
    goals: [
      'La jambe se tend entièrement, 30 secondes.',
      'Vous penchez franchement le buste, dos toujours droit.',
    ],
    side: true,
    photos: 0,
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
    easy: {
      how: [
        'Assis sur une chaise, mains sur les genoux.',
        'Arrondissez le dos en soufflant, puis redressez-vous.',
      ],
    },
    hard: {
      how: [
        'À quatre pattes, bougez une vertèbre après l’autre, du bassin à la nuque.',
        'Très lentement : une respiration pour chaque sens.',
      ],
    },
    goals: [
      'Vous bougez le dos sans plier les coudes, à quatre pattes sans gêne.',
      'Vous déroulez le dos lentement, segment par segment.',
    ],
    photos: 2,
    photoLevels: [2, 3],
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
    easy: {
      how: ['Assis sur une chaise, tenez le dossier.', 'Tournez doucement le buste.'],
    },
    hard: {
      how: [
        'Assis au sol, une jambe pliée, une main derrière vous.',
        'Tournez plus loin en soufflant, l’autre bras contre le genou, sans forcer.',
      ],
    },
    goals: [
      'Vos épaules tournent d’un quart de tour sur la chaise.',
      'Vous regardez derrière vous, dos grandi, sans à-coup.',
    ],
    side: true,
    levelPhotos: { 1: { file: 'twist', exact: false } },
  },
  wallslide: {
    name: 'Bras vers le ciel, mains croisées',
    zone: 'les épaules et les côtés',
    why: 'Pour lever les bras sans cambrer.',
    how: [
      'Assis sur une chaise, mains croisées.',
      'Montez les bras au-dessus de la tête, paumes vers le ciel.',
      'Grandissez-vous sans cambrer, et tenez.',
    ],
    easy: {
      how: ['Assis sur une chaise, mains croisées.', 'Ne montez que jusqu’à hauteur du front.'],
    },
    hard: {
      how: [
        'Assis sur une chaise, bien droit, mains croisées, bras montés au-dessus de la tête.',
        'Amenez les bras derrière les oreilles, sans cambrer.',
      ],
    },
    goals: [
      'Les bras montent au-dessus de la tête, coudes presque tendus.',
      'Les bras passent à hauteur des oreilles sans cambrer.',
    ],
  },
  doorway: {
    name: 'Ouvrir les bras en grand',
    zone: 'la poitrine et l’avant des épaules',
    why: 'Pour ne pas finir les épaules enroulées vers l’avant.',
    how: [
      'Assis sur une chaise, au bord, mains jointes devant vous, à hauteur d’épaules.',
      'Ouvrez les bras en grand sur les côtés.',
      'Revenez, puis recommencez lentement.',
    ],
    easy: {
      how: [
        'Assis sur une chaise, mains devant vous, un peu plus bas.',
        'Ouvrez moins loin, lentement.',
      ],
    },
    hard: {
      how: [
        'Assis sur une chaise, au bord, bras ouverts à hauteur d’épaules.',
        'Serrez les omoplates et tenez les bras ouverts 3 secondes à chaque fois.',
      ],
    },
    goals: [
      'Les bras s’ouvrent dans l’alignement des épaules.',
      'Les mains passent un peu derrière les épaules sans cambrer.',
    ],
    photos: 2,
    photoLevels: [],
  },
  crossarm: {
    name: 'Bras en travers de la poitrine',
    zone: 'l’arrière des épaules',
    why: 'L’arrière de l’épaule se raidit avec les frappes et les tirages.',
    how: [
      'Assis sur une chaise, passez un bras tendu devant la poitrine.',
      'Avec l’autre bras, ramenez-le doucement vers vous.',
      'Épaules basses.',
    ],
    easy: {
      how: [
        'Assis sur une chaise, un bras devant la poitrine, coude un peu plié.',
        'Ramenez à peine.',
      ],
    },
    hard: {
      how: [
        'Assis sur une chaise, bien droit, bras tendu devant la poitrine.',
        'Rapprochez-le, épaule basse, sans tourner le buste.',
      ],
    },
    goals: [
      'Le bras reste tendu 30 secondes, épaule basse.',
      'Le bras touche presque la poitrine, buste immobile.',
    ],
    side: true,
    photoLevels: [],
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
    easy: {
      how: ['Debout, les mains à plat sur une table, doigts vers vous.', 'Reculez à peine.'],
    },
    hard: {
      how: [
        'À quatre pattes, doigts vers les genoux, paumes entièrement au sol.',
        'Reculez le bassin plus loin, lentement.',
      ],
    },
    goals: [
      'Les paumes restent à plat sur la table sans douleur.',
      'Les paumes restent au sol quand vous reculez, 30 secondes.',
    ],
    photoLevels: [2, 3],
  },
  neck: {
    name: 'Oreille vers l’épaule',
    zone: 'la nuque',
    why: 'Pour relâcher une nuque crispée.',
    how: [
      'Assis sur une chaise, épaules basses.',
      'Penchez l’oreille vers une épaule, sans tourner la tête.',
      'La main posée sur la tête, sans tirer.',
    ],
    easy: {
      how: ['Assis sur une chaise, épaules basses.', 'Penchez à peine la tête, sans la main.'],
    },
    hard: {
      how: [
        'Assis sur une chaise, épaules basses, tenez le bord de l’assise avec la main opposée.',
        'Penchez l’oreille vers l’épaule, l’autre main posée sans tirer.',
      ],
    },
    goals: [
      'La tête penche sans que l’épaule monte, 30 secondes.',
      'Vous penchez les deux côtés de la même façon, sans tension.',
    ],
    side: true,
    photoLevels: [],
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
    easy: {
      how: ['Une main sur un appui.', 'Faites de petits balancements, buste droit.'],
    },
    hard: {
      how: [
        'Une main sur un appui.',
        'Balancez plus haut devant et derrière, sans bouger le buste.',
      ],
    },
    goals: [
      'Le pied monte sans que le buste bouge.',
      'La jambe arrive à hauteur de hanche devant, sans à-coup.',
    ],
    side: true,
    photos: 2,
    photoLevels: [2, 3],
  },
  armcircle: {
    name: 'Grands cercles de bras',
    zone: 'les épaules',
    why: 'Pour réveiller les épaules.',
    how: [
      'Assis sur une chaise, bras tendus sur les côtés.',
      'Faites des cercles, petits puis grands.',
      'Changez de sens à mi-temps.',
    ],
    easy: { how: ['Assis sur une chaise, bras sur les côtés.', 'Gardez des cercles petits.'] },
    hard: {
      how: [
        'Assis sur une chaise, bien droit, bras tendus.',
        'Faites les plus grands cercles possibles, lentement, dans les deux sens.',
      ],
    },
    goals: [
      'Vous gardez les bras à l’horizontale 30 secondes.',
      'Les bras montent près des oreilles sans cambrer.',
    ],
    photoLevels: [],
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
    easy: {
      how: [
        'Un grand pas en avant, genou arrière posé, mains sur une marche.',
        'Laissez le bassin descendre doucement.',
      ],
    },
    hard: {
      how: [
        'En grande fente, une main au sol à l’intérieur du pied.',
        'Ouvrez l’autre bras vers le ciel, puis reposez-le.',
      ],
    },
    goals: [
      'Vous posez les mains au sol, genou arrière posé.',
      'Vous tenez la fente jambe arrière longue, sans appui du genou.',
    ],
    side: true,
    photos: 2,
  },
  twist: {
    name: 'Tourner le buste',
    zone: 'le dos',
    why: 'La rotation sert à chaque frappe et à chaque foulée.',
    how: [
      'Assis sur une chaise, bras tendus devant vous, mains jointes.',
      'Tournez le buste d’un côté, puis de l’autre.',
      'Le bassin reste presque face à vous.',
    ],
    easy: {
      how: [
        'Assis sur une chaise, mains croisées sur la poitrine.',
        'Tournez moins loin, lentement.',
      ],
    },
    hard: {
      how: [
        'Assis sur une chaise, au bord, bras tendus, mains jointes.',
        'Tournez plus loin et tenez 3 secondes de chaque côté, sans à-coup.',
      ],
    },
    goals: [
      'Les épaules tournent d’un quart de tour sans que le bassin suive.',
      'Vous voyez derrière vous sans forcer, bassin de face.',
    ],
    photoLevels: [],
  },
} satisfies Record<string, MobilityMove>;

export type MobilityKey = keyof typeof MOBILITY_MOVES;

export const MOBILITY_AREAS: Record<
  MobilityArea,
  /** `note` : la règle de la zone, rappelée à chaque mouvement. */
  { label: string; icon: string; note?: string }
> = {
  corps: { label: 'Tout le corps', icon: 'accessibility_new' },
  haut: {
    label: 'Haut du corps',
    icon: 'front_hand',
    note: 'Haut du corps : restez assis, sans appui sur les jambes.',
  },
  bas: {
    label: 'Bas du corps',
    icon: 'directions_walk',
    note: 'Bas du corps : une main posée pour l’équilibre seulement, sans vous y appuyer. Bras ou épaule blessés : tenez l’appui avec le côté sain ou passez.',
  },
};

// Le haut est le même pour les deux programmes : seul le niveau de départ change.
const HAUT: MobilityKey[] = ['neck', 'armcircle', 'doorway', 'wallslide', 'crossarm', 'twist'];

export const MOBILITY_SPORTS: Record<
  MobilitySport,
  { label: string; icon: string; goal: string; moves: Record<MobilityArea, MobilityKey[]> }
> = {
  sportif: {
    label: 'Pour sportifs',
    icon: 'directions_run',
    goal: 'Quel que soit votre sport : hanches, dos, épaules et jambes',
    moves: {
      corps: ['catcow', 'squat', 'hipflexor', 'hamstring', 'openbook', 'doorway'],
      haut: HAUT,
      bas: ['squat', 'hipflexor', 'bridge', 'toetouch', 'hips', 'hipcircle'],
    },
  },
  douceur: {
    label: 'Bouger en douceur',
    icon: 'self_improvement',
    goal: 'Vous bougez peu : tout se fait sans vous mettre au sol',
    moves: {
      corps: ['neck', 'doorway', 'wallslide', 'twist', 'ankle', 'calf'],
      haut: HAUT,
      bas: ['ankle', 'anklecircle', 'hipfront', 'pelvis', 'seatedham', 'hipcircle'],
    },
  },
};

/** Les défis lancés avant les deux programmes portent un nom de sport : ils sont « sportifs ». */
export function mobilityProfileOf(value: string | undefined): MobilitySport {
  return value === 'douceur' ? 'douceur' : 'sportif';
}

/** Sans choix enregistré (défis d'avant), c'est tout le corps. */
export function mobilityAreaOf(value: string | undefined): MobilityArea {
  return value === 'haut' || value === 'bas' ? value : 'corps';
}

const LEVELS: readonly MobilityLevel[] = [1, 2, 3];

/** Ce qui montre fidèlement ce niveau, s'il y a quelque chose. */
function faithful(key: MobilityKey, level: MobilityLevel): string[] | null {
  const move: MobilityMove = MOBILITY_MOVES[key];
  const own = move.levelPhotos?.[level];
  if (own) return own.exact ? [`/mobility/${own.file}.jpg`] : null;
  if (move.photos === 0 || !(move.photoLevels ?? [2]).includes(level)) return null;
  return base(key);
}
function base(key: MobilityKey): string[] {
  const move: MobilityMove = MOBILITY_MOVES[key];
  if (move.photos === 0) return [];
  return (move.photos ? ['', '-1'] : ['']).map((n) => `/mobility/${key}${n}.jpg`);
}

/** Les images d'un mouvement à un niveau (`public/mobility/`, cf. scripts/fetch-mobility-photos.mjs).
 *  À défaut d'image fidèle : celle du niveau le plus proche (le plus doux à égalité), sinon la
 *  photo du mouvement ; aucune quand il n'en a pas. */
export function mobilityImages(key: MobilityKey, level: MobilityLevel = 2): MobilityImages {
  const own = faithful(key, level);
  if (own) return { srcs: own, exact: true };
  const other = (MOBILITY_MOVES[key] as MobilityMove).levelPhotos?.[level];
  if (other) return { srcs: [`/mobility/${other.file}.jpg`], exact: false };
  const nearest = [...LEVELS]
    .sort((a, b) => Math.abs(a - level) - Math.abs(b - level) || a - b)
    .map((l) => faithful(key, l))
    .find(Boolean);
  return { srcs: nearest ?? base(key), exact: false };
}
