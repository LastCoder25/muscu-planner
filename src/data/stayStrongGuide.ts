// « Rester fort » : ce qu'on explique à quelqu'un qui n'a jamais fait ces gestes.
// Par mouvement : ce qui travaille, pourquoi on l'a choisi, comment faire pas à pas, l'erreur à
// éviter, une version plus facile, et deux autres façons de l'installer par étape et par lieu.
// ⚠️ Jamais d'appui qui roule, bascule ou glisse dans les « autres façons ».
import type { Place } from './stayStrong';

export interface Gesture {
  /** Se placer, faire le mouvement, revenir : une phrase chacun. */
  steps: readonly string[];
  breathe: string;
  avoid: string;
  /** Version plus facile propre à ce geste, à la place de celle du mouvement. */
  easier?: string;
}

export interface MoveGuide extends Gesture {
  /** Les muscles, en mots de tous les jours (« vos cuisses et vos fesses »). */
  muscles: string;
  /** En trois mots, ce qu'on vient d'entraîner. */
  gain: string;
  /** Pourquoi CET exercice : ce qu'il change dans la vie. */
  goal: string;
  /** Si c'est trop difficile aujourd'hui. */
  easier: string;
  /** Un geste différent pour une étape (0 à 2), pour les deux lieux ou un seul. */
  variants?: Partial<Record<`${Place}-${number}`, Gesture>>;
  /** Ce que le titre de l'étape ajoute au geste : comment tenir la charge, le rythme. */
  notes?: Partial<Record<`${Place}-${number}`, string>>;
  /** Deux autres façons d'installer chacune des 3 étapes. */
  others: Record<Place, readonly [readonly string[], readonly string[], readonly string[]]>;
}

const lunge: Gesture = {
  steps: [
    'Tenez-vous debout à côté d’un appui solide (meuble, mur, rambarde), une main posée dessus, pieds écartés comme vos hanches.',
    'Faites un grand pas en arrière et descendez doucement : les deux genoux plient.',
    'Poussez dans la jambe de devant pour revenir. Faites un côté, puis l’autre.',
  ],
  breathe: 'Inspirez en descendant, soufflez en remontant.',
  avoid: 'Ne descendez pas plus bas que ce qui est confortable, et ne penchez pas le buste.',
  easier: 'Faites un petit pas en arrière et pliez à peine les genoux, la main sur le meuble.',
};

const oneLegBridge: Gesture = {
  steps: [
    'Allongez-vous sur le dos, un pied à plat, l’autre jambe tendue.',
    'Poussez dans le pied posé et montez les fesses. Gardez les deux hanches à la même hauteur.',
    'Redescendez lentement. Faites un côté, puis l’autre.',
  ],
  breathe: 'Soufflez en montant, inspirez en descendant.',
  avoid: 'Ne cambrez pas le bas du dos : montez moins haut si besoin.',
};

const oneLegCalf: Gesture = {
  steps: [
    'Posez l’avant d’un seul pied sur le bord d’une marche, les deux mains près d’un appui.',
    'Montez sur la pointe de ce pied, tenez une seconde.',
    'Redescendez lentement. Faites un côté, puis l’autre.',
  ],
  breathe: 'Respirez normalement, sans bloquer.',
  avoid: 'Ne rebondissez pas en bas, et gardez une main sur l’appui.',
};

const heelToe: Gesture = {
  steps: [
    'Placez-vous le long d’un mur, une main prête à le toucher.',
    'Avancez en posant le talon juste devant la pointe de l’autre pied.',
    'Faites une dizaine de pas, demi-tour, et revenez.',
  ],
  breathe: 'Respirez tranquillement.',
  avoid: 'Ne regardez pas vos pieds en permanence : fixez un point devant vous.',
  easier: 'Gardez la main sur le mur et laissez un petit espace entre le talon et la pointe.',
};

const stepCalf: Gesture = {
  steps: [
    'Tenez la rampe ou un appui solide, et posez l’avant des deux pieds sur le bord de la marche, talons dans le vide.',
    'Montez sur la pointe des pieds et tenez une seconde.',
    'Redescendez lentement, à peine plus bas que la marche.',
  ],
  breathe: 'Respirez normalement, sans bloquer.',
  avoid: 'Ne lâchez jamais l’appui et ne rebondissez pas en bas.',
  easier: 'Restez au sol, les deux pieds à plat, une main sur l’appui.',
};

const armsBalance: Gesture = {
  steps: [
    'Placez-vous près d’un appui solide, assez près pour le saisir.',
    'Levez un pied et écartez lentement les bras, puis ramenez-les.',
    'Reposez le pied et changez de côté.',
  ],
  breathe: 'Respirez tranquillement.',
  avoid: 'Ne vous éloignez pas de l’appui. Si vous vacillez, reposez le pied.',
  easier: 'Gardez une main sur l’appui et ne bougez qu’un bras.',
};

const headTurn: Gesture = {
  steps: [
    'Placez-vous près d’un appui solide, une main prête à le saisir.',
    'Levez un pied, puis tournez lentement la tête à droite, puis à gauche.',
    'Reposez le pied et changez de côté.',
  ],
  breathe: 'Respirez tranquillement.',
  avoid: 'Ne tournez pas la tête vite. Si la tête tourne, reposez le pied et arrêtez.',
};

export const STAY_STRONG_GUIDE: Record<string, MoveGuide> = {
  squat: {
    gain: 'Se lever d’un fauteuil',
    muscles: 'vos cuisses et vos fesses',
    goal: 'Ce sont les muscles qui vous lèvent d’un fauteuil, des toilettes ou du sol du jardin. La marche les fait peu travailler à fond.',
    steps: [
      'Debout devant le siège, pieds écartés comme vos épaules, pointes un peu vers l’extérieur.',
      'Poussez les fesses en arrière et descendez lentement, comme pour vous asseoir, le dos droit.',
      'Remontez en poussant dans les talons, jusqu’à être bien droit.',
    ],
    breathe: 'Inspirez en descendant, soufflez en remontant.',
    avoid: 'Ne vous laissez pas tomber, et ne laissez pas les genoux rentrer vers l’intérieur.',
    easier: 'Asseyez-vous puis relevez-vous d’une chaise haute, en vous aidant des mains.',
    notes: {
      'maison-1':
        'Serrez le sac à dos contre votre poitrine, à deux bras, pendant tout le mouvement.',
      'maison-2': 'Gardez le sac contre la poitrine et comptez 3 en descendant.',
      'jardin-1': 'Tenez le seau à deux mains contre votre ventre, pendant tout le mouvement.',
      'jardin-2': 'Tenez le seau contre vous et comptez 3 en descendant.',
    },
    others: {
      maison: [
        [
          'Devant le bord du lit',
          'Devant une chaise avec un coussin dessus (plus haut, plus facile)',
        ],
        ['En serrant contre vous un pack de bouteilles d’eau', 'En tenant un bidon à deux mains'],
        ['Même geste, en comptant 3 en descendant', 'En marquant un arrêt d’une seconde en bas'],
      ],
      jardin: [
        [
          'Devant une chaise de jardin stable, calée contre un mur',
          'Devant un muret à hauteur de chaise',
        ],
        ['En tenant une bûche contre vous', 'En tenant un sac de terreau à deux bras'],
        ['En comptant 3 en descendant', 'En marquant un arrêt d’une seconde en bas'],
      ],
    },
  },
  stepup: {
    gain: 'Monter les escaliers',
    muscles: 'vos cuisses et vos fesses, une jambe à la fois',
    goal: 'Monter un escalier, un trottoir ou un chemin en pente, c’est porter tout son poids sur une seule jambe.',
    steps: [
      'Face à la marche, une main sur la rampe ou un appui.',
      'Posez tout le pied sur la marche, puis montez en poussant dans ce pied.',
      'Redescendez doucement. Faites un côté, puis l’autre.',
    ],
    breathe: 'Soufflez en montant.',
    avoid:
      'Ne posez pas que la pointe du pied, et ne vous propulsez pas avec la jambe restée en bas.',
    easier: 'Choisissez une marche plus basse, avec la rampe.',
    notes: {
      'maison-1': 'Mettez le sac sur le dos : la main reste libre pour la rampe.',
      'jardin-1': 'Mettez le sac sur le dos : la main reste libre pour vous tenir.',
    },
    variants: { 'maison-2': lunge, 'jardin-2': lunge },
    others: {
      maison: [
        [
          'La première marche de l’escalier',
          'Le seuil d’une porte avec une marche, en tenant le cadre',
        ],
        [
          'Avec une bouteille d’un litre dans chaque main',
          'Avec un sac à dos chargé, mains libres pour la rampe',
        ],
        [
          'Main posée sur le plan de travail',
          'Main posée sur le dossier d’une chaise calée contre le mur',
        ],
      ],
      jardin: [
        ['La marche de la terrasse', 'La marche d’entrée de la maison'],
        ['Avec un arrosoir à moitié plein dans chaque main', 'Avec un sac à dos chargé'],
        ['Le long d’une rambarde', 'Le long d’un mur, la main posée dessus'],
      ],
    },
  },
  push: {
    gain: 'Se rattraper',
    muscles: 'votre poitrine, vos épaules et l’arrière de vos bras',
    goal: 'Pousser une porte lourde ou une brouette, se rattraper quand on trébuche, se relever après être tombé.',
    steps: [
      'Posez les mains sur l’appui, un peu plus écartées que les épaules, puis reculez les pieds.',
      'Pliez les coudes pour approcher la poitrine de l’appui, le corps droit comme une planche.',
      'Repoussez jusqu’à avoir les bras tendus.',
    ],
    breathe: 'Inspirez en approchant, soufflez en repoussant.',
    avoid: 'Ne laissez pas le ventre tomber ni les fesses partir en l’air.',
    easier: 'Faites-les debout face à un mur, pieds tout près : c’est la version la plus douce.',
    others: {
      maison: [
        [
          'Contre un mur, pieds à un grand pas',
          'Contre le dossier d’un canapé lourd qui ne bouge pas',
        ],
        [
          'Sur le bord d’une commode lourde et stable',
          'Sur une rambarde intérieure solide, à hauteur de hanches',
        ],
        [
          'Sur l’assise d’une chaise solide calée contre le mur',
          'Sur le bord d’une table basse lourde et stable',
        ],
      ],
      jardin: [
        ['Contre le mur de la maison', 'Contre le tronc d’un grand arbre'],
        [
          'Sur une rambarde de terrasse solide',
          'Sur une table de jardin lourde, calée contre un mur',
        ],
        ['Sur une marche de la terrasse', 'Sur un gros rondin posé bien à plat, qui ne roule pas'],
      ],
    },
  },
  row: {
    gain: 'Tirer et se tenir droit',
    muscles: 'votre dos et le devant de vos bras',
    goal: 'Tirer et porter près du corps, et se tenir droit plus longtemps.',
    steps: [
      'Une main posée sur l’appui, penchez-vous en gardant le dos plat, genoux un peu pliés.',
      'De l’autre main, prenez la charge et ramenez le coude vers la hanche.',
      'Redescendez lentement. Faites un côté, puis l’autre.',
    ],
    breathe: 'Soufflez en tirant.',
    avoid: 'Ne tournez pas le buste pour aider, et n’arrondissez pas le dos.',
    easier: 'Prenez moins lourd : une seule bouteille suffit pour apprendre le geste.',
    notes: {
      'maison-1': 'Commencez avec le bidon à moitié plein, puis remplissez-le au fil des séances.',
      'jardin-2': 'Tenez la charge 2 secondes en haut avant de redescendre.',
    },
    others: {
      maison: [
        ['Avec un sac de courses et 2 bouteilles d’un litre', 'Avec un haltère de 2 kg'],
        [
          'Avec un pack de bouteilles tenu par son plastique épais',
          'Avec une caisse à poignée chargée',
        ],
        ['Avec un sac de voyage rempli de livres', 'Avec deux sacs à anses dans la même main'],
      ],
      jardin: [
        ['Avec un arrosoir à moitié plein', 'Avec une petite bûche tenue par le milieu'],
        ['Avec un arrosoir plein', 'Avec un sac de terreau entamé'],
        ['Avec un bidon bien rempli', 'Avec une bûche plus lourde'],
      ],
    },
  },
  hinge: {
    gain: 'Ramasser sans mal',
    muscles: 'l’arrière de vos cuisses, vos fesses et le bas du dos',
    goal: 'Apprendre à ramasser avec les jambes et les hanches, pour épargner le dos.',
    steps: [
      'Tenez-vous près de la charge, pieds écartés comme vos hanches.',
      'Pliez un peu les genoux, poussez les fesses en arrière, dos plat, et saisissez la charge.',
      'Redressez-vous en serrant les fesses, la charge collée aux jambes. Reposez de la même façon.',
    ],
    breathe: 'Soufflez en vous redressant.',
    avoid: 'N’arrondissez pas le dos et ne tournez pas avec la charge dans les mains.',
    easier: 'Faites le geste sans rien, les mains glissant le long des cuisses.',
    others: {
      maison: [
        ['Le sac posé sur un tabouret', 'Le sac posé sur le bord du lit'],
        ['Un panier à linge plein', 'Un pack de bouteilles d’eau'],
        ['Deux sacs de courses chargés', 'Une caisse à deux poignées chargée'],
      ],
      jardin: [
        ['La bûche posée sur un muret', 'Un arrosoir posé sur un banc'],
        ['Un sac de terreau', 'Une caisse de bois de chauffage'],
        ['Deux arrosoirs pleins', 'Un panier de jardin bien chargé'],
      ],
    },
  },
  press: {
    gain: 'Ranger en hauteur',
    muscles: 'vos épaules et l’arrière de vos bras',
    goal: 'Attraper et ranger en hauteur, mettre une valise dans un coffre, sans que les bras lâchent.',
    steps: [
      'Debout ou assis bien droit, une charge dans chaque main, à hauteur des épaules.',
      'Montez les deux mains vers le plafond, sans cambrer.',
      'Redescendez lentement jusqu’aux épaules.',
    ],
    breathe: 'Soufflez en montant.',
    avoid: 'Ne cambrez pas le dos. Arrêtez-vous plus bas si l’épaule fait mal.',
    easier: 'Faites-le assis, un seul bras à la fois, sans charge.',
    notes: { 'jardin-2': 'Comptez 3 en redescendant.' },
    others: {
      maison: [
        ['Deux petites boîtes de conserve', 'Deux bouteilles de 50 cl'],
        ['Deux bouteilles d’un litre et demi', 'Deux paquets de riz d’un kilo'],
        ['Deux bouteilles d’un litre et demi', 'Deux haltères de 2 kg'],
      ],
      jardin: [
        ['Deux petites bouteilles d’eau', 'Deux boîtes de conserve'],
        ['Deux bouteilles d’un litre', 'Deux bouteilles d’un litre et demi'],
        ['Deux bouteilles de deux litres', 'Deux haltères de 2 kg'],
      ],
    },
  },
  carry: {
    gain: 'Porter les courses',
    muscles: 'vos mains, vos épaules, votre ventre et vos jambes',
    goal: 'Porter les courses ou les seaux sans se tordre ni lâcher. La force de la poigne sert partout.',
    steps: [
      'Pliez les genoux pour prendre les charges, puis redressez-vous.',
      'Marchez à petits pas, épaules basses, regard devant.',
      'Posez les charges en pliant les genoux.',
    ],
    breathe: 'Respirez normalement, sans bloquer.',
    avoid: 'Ne haussez pas les épaules et ne marchez pas penché.',
    easier: 'Portez moins lourd et restez près d’un plan de travail ou d’un mur.',
    notes: {
      'maison-1': 'Vous pouvez commencer avec des bidons à moitié pleins.',
      'maison-2': 'Un seul côté chargé : restez bien droit, puis changez de main à mi-temps.',
      'jardin-2': 'Un seul côté chargé : restez bien droit, puis changez de main à mi-temps.',
    },
    others: {
      maison: [
        ['Deux cabas avec la même charge de chaque côté', 'Un panier à linge tenu contre vous'],
        ['Deux packs de petites bouteilles', 'Deux sacs de voyage chargés'],
        [
          'Un seul cabas lourd, puis changez de main',
          'Une seule valise chargée, puis changez de main',
        ],
      ],
      jardin: [
        ['Deux arrosoirs à moitié pleins', 'Deux paniers de bois'],
        ['Deux arrosoirs pleins', 'Une caisse de bois tenue contre vous'],
        ['Un seul arrosoir plein, puis changez de main', 'Un seul sac de terreau tenu d’une main'],
      ],
    },
  },
  bridge: {
    gain: 'Marcher en côte',
    muscles: 'vos fesses et l’arrière de vos cuisses',
    goal: 'Des fesses solides soulagent le bas du dos et aident à monter une côte.',
    steps: [
      'Allongez-vous sur le dos, genoux pliés, pieds à plat près des fesses.',
      'Serrez les fesses et montez le bassin jusqu’à aligner genoux, hanches et épaules.',
      'Redescendez lentement.',
    ],
    breathe: 'Soufflez en montant, inspirez en descendant.',
    avoid: 'Ne montez pas trop haut en cambrant, et ne poussez pas sur la nuque.',
    easier: 'Montez le bassin de quelques centimètres seulement.',
    notes: {
      'maison-1': 'En haut, comptez jusqu’à 3 avant de redescendre.',
      'jardin-1': 'Posez le sac sur le bas du ventre et tenez-le à deux mains.',
    },
    variants: { 'maison-2': oneLegBridge, 'jardin-2': oneLegBridge },
    others: {
      maison: [
        ['Sur un lit ferme', 'Sur une couverture pliée au sol'],
        ['En comptant 5 en haut', 'Avec un coussin serré entre les genoux'],
        ['Avec l’autre pied posé sur la cheville', 'Avec les mains au sol pour vous stabiliser'],
      ],
      jardin: [
        ['Sur l’herbe sèche, avec une serviette', 'Sur la terrasse, avec une couverture'],
        [
          'Avec un coussin lourd sur le bassin',
          'Avec une bouteille d’eau sur le bassin, tenue à deux mains',
        ],
        ['Avec l’autre pied posé sur la cheville', 'Avec les mains au sol pour vous stabiliser'],
      ],
    },
  },
  calf: {
    gain: 'Marcher d’un pas sûr',
    muscles: 'vos mollets et vos chevilles',
    goal: 'Ils vous propulsent à chaque pas et vous retiennent quand le sol est irrégulier.',
    steps: [
      'Debout, pieds écartés comme vos hanches, une main sur un appui.',
      'Montez sur la pointe des pieds le plus haut possible, tenez une seconde.',
      'Redescendez lentement jusqu’à poser les talons.',
    ],
    breathe: 'Respirez normalement, sans bloquer.',
    avoid: 'Ne vous penchez pas en avant et ne retombez pas sur les talons.',
    easier: 'Faites-le assis : montez seulement les talons, les pointes restent au sol.',
    variants: {
      'maison-1': stepCalf,
      'jardin-1': stepCalf,
      'maison-2': oneLegCalf,
      'jardin-2': oneLegCalf,
    },
    others: {
      maison: [
        ['En tenant le plan de travail', 'En tenant le dossier d’une chaise calée contre le mur'],
        [
          'Sur la première marche, en tenant la rampe',
          'Sur le seuil d’une porte, en tenant le cadre',
        ],
        ['En tenant la rampe à deux mains', 'En vous aidant de l’autre pied pour monter'],
      ],
      jardin: [
        ['En tenant une rambarde', 'En touchant le tronc d’un arbre'],
        [
          'Sur la marche de la terrasse, en tenant la rambarde',
          'Sur la marche d’entrée, en tenant le mur',
        ],
        ['En tenant la rambarde à deux mains', 'En vous aidant de l’autre pied pour monter'],
      ],
    },
  },
  balance: {
    gain: 'Garder l’équilibre',
    muscles: 'vos chevilles, vos hanches et votre sens de l’équilibre',
    goal: 'L’équilibre s’entretient comme la force. Il aide à éviter les chutes.',
    steps: [
      'Placez-vous près d’un appui solide, une main prête à le saisir.',
      'Levez un pied de quelques centimètres et tenez, le regard fixé sur un point devant vous.',
      'Reposez le pied et changez de côté.',
    ],
    breathe: 'Respirez tranquillement.',
    avoid: 'Ne faites jamais cet exercice loin d’un appui, ni en chaussettes sur un sol lisse.',
    easier: 'Gardez la main posée sur l’appui, ou laissez la pointe du pied levé toucher le sol.',
    variants: {
      'maison-1': headTurn,
      'maison-2': armsBalance,
      'jardin-0': heelToe,
      'jardin-2': headTurn,
    },
    others: {
      maison: [
        ['Devant le plan de travail', 'Dans un angle de pièce, dos aux deux murs'],
        ['Devant une table lourde', 'Dans l’encadrement d’une porte'],
        ['Devant le plan de travail', 'Dans un angle de pièce, dos aux deux murs'],
      ],
      jardin: [
        ['Le long d’une rambarde', 'Le long d’une clôture solide'],
        ['Près d’un arbre', 'Sur la terrasse, près de la rambarde'],
        ['Près d’un muret', 'Près d’une table de jardin lourde'],
      ],
    },
  },
};

/** Le geste à montrer pour cette étape, dans ce lieu. */
export function gestureFor(key: string, place: Place, step: number): Gesture {
  const g = STAY_STRONG_GUIDE[key]!;
  return g.variants?.[`${place}-${step}`] ?? g;
}
