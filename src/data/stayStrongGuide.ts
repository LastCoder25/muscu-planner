// « Rester fort » : ce qu'on explique à quelqu'un qui n'a jamais fait ces gestes.
// Par mouvement : ce qui travaille, pourquoi on l'a choisi, comment faire pas à pas, l'erreur à
// éviter, une version plus facile, et deux autres façons de l'installer par étape et par lieu.
// ⚠️ Jamais d'appui qui roule, bascule ou glisse dans les « autres façons ».
import type { Move, Place } from './stayStrong';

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
  /** Mouvement qui sollicite la hanche ou le genou : la version douce, dite dans l'alerte. */
  soft?: Record<Place, string>;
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
    soft: {
      maison:
        'Asseyez-vous puis relevez-vous d’un siège haut et stable, en vous aidant des mains. Ne descendez pas plus bas.',
      jardin:
        'Asseyez-vous puis relevez-vous d’un siège haut et stable, en vous aidant des mains. Ne descendez pas plus bas.',
    },
    gain: 'Des cuisses plus fortes',
    muscles: 'vos cuisses et vos fesses',
    goal: 'Cuisses et fesses sont vos plus gros muscles. Les renforcer entretient la masse musculaire, soutient les genoux et aide le corps à bien utiliser le sucre. Au fil des mois, marcher et monter demandent moins d’effort.',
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
        'Serrez l’objet contre votre poitrine, à deux bras, pendant tout le mouvement.',
      'maison-2': 'Gardez l’objet contre la poitrine et comptez 3 en descendant.',
      'jardin-1': 'Tenez l’objet à deux mains contre votre ventre, pendant tout le mouvement.',
      'jardin-2': 'Tenez l’objet contre vous et comptez 3 en descendant.',
    },
    others: {
      maison: [
        [
          'Dos à un mur, à un petit pas : descendez jusqu’à le toucher avec les fesses',
          'Devant le bord du lit',
          'Devant une chaise avec un coussin dessus (plus haut, plus facile)',
        ],
        ['En serrant contre vous un pack de bouteilles d’eau', 'En tenant un bidon à deux mains'],
        ['Même geste, en comptant 3 en descendant', 'En marquant un arrêt d’une seconde en bas'],
      ],
      jardin: [
        [
          'Dos à un mur, à un petit pas : descendez jusqu’à le toucher avec les fesses',
          'Devant une chaise de jardin stable, calée contre un mur',
          'Devant un muret à hauteur de chaise',
        ],
        ['En tenant une bûche contre vous', 'En tenant un sac de terreau à deux bras'],
        ['En comptant 3 en descendant', 'Dos à un mur : touchez-le avec les fesses en bas'],
      ],
    },
  },
  stepup: {
    soft: {
      maison:
        'Assis sur une chaise stable, levez le pied de quelques centimètres seulement, sans tendre le genou à fond, tenez 2 secondes, reposez. Puis l’autre.',
      jardin:
        'Assis sur un banc, levez le pied de quelques centimètres seulement, sans tendre le genou à fond, tenez 2 secondes, reposez. Puis l’autre.',
    },
    gain: 'Des jambes solides',
    muscles: 'vos cuisses et vos fesses, une jambe à la fois',
    goal: 'Travailler une jambe à la fois rééquilibre les deux côtés. Vous gagnez en puissance et en stabilité, au profit de vos longues marches.',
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
    gain: 'Un haut du corps tonique',
    muscles: 'votre poitrine, vos épaules et l’arrière de vos bras',
    goal: 'La marche sollicite peu la poitrine, les épaules et les bras. Les renforcer complète votre activité et stimule aussi les os des bras et des poignets.',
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
    soft: {
      maison:
        'Assis sur une chaise stable, dos droit, sans charge ou avec une petite bouteille : ramenez les coudes vers l’arrière.',
      jardin:
        'Assis sur un banc, dos droit, sans charge ou avec une petite bouteille : ramenez les coudes vers l’arrière.',
    },
    gain: 'Un dos plus fort',
    muscles: 'votre dos et le devant de vos bras',
    goal: 'Tirer renforce les muscles qui vous tiennent droit et équilibre le travail de la poitrine. Avec le temps, la posture y gagne.',
    steps: [
      'Une main posée sur l’appui, penchez-vous en gardant le dos plat, genoux un peu pliés.',
      'De l’autre main, prenez la charge et ramenez le coude vers la hanche.',
      'Redescendez lentement. Faites un côté, puis l’autre.',
    ],
    breathe: 'Soufflez en tirant.',
    avoid: 'Ne tournez pas le buste pour aider, et n’arrondissez pas le dos.',
    easier: 'Prenez moins lourd : une seule bouteille suffit pour apprendre le geste.',
    notes: {
      'maison-1': 'Si c’est un récipient, commencez à moitié plein, puis remplissez-le au fil des séances.',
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
    soft: {
      maison:
        'Debout, une main sur un appui, sans charge : penchez le buste de quelques centimètres seulement, puis redressez-vous.',
      jardin:
        'Debout, une main sur un appui, sans charge : penchez le buste de quelques centimètres seulement, puis redressez-vous.',
    },
    gain: 'Un dos bien soutenu',
    muscles: 'l’arrière de vos cuisses, vos fesses et le bas du dos',
    goal: 'Ce geste renforce tout l’arrière du corps. À la longue, des hanches et un dos plus forts encaissent mieux les efforts, du jardinage au bricolage.',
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
    gain: 'Des épaules solides',
    muscles: 'vos épaules et l’arrière de vos bras',
    goal: 'Des épaules renforcées en douceur restent stables et mobiles. Vous entretenez votre liberté de mouvement au-dessus de la tête.',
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
    soft: {
      maison:
        'Assis sur une chaise, une bouteille dans chaque main, bras le long du corps : serrez fort et tenez-vous droit.',
      jardin:
        'Assis sur un banc, une bouteille dans chaque main, bras le long du corps : serrez fort et tenez-vous droit.',
    },
    gain: 'Poigne et gainage',
    muscles: 'vos mains, vos épaules, votre ventre et vos jambes',
    goal: 'Porter en marchant fait travailler tout le corps à la fois : mains, ventre, dos et jambes. Vous gagnez en endurance de force.',
    steps: [
      'Pliez les genoux pour prendre les charges, puis redressez-vous.',
      'Marchez à petits pas, épaules basses, regard devant.',
      'Posez les charges en pliant les genoux.',
    ],
    breathe: 'Respirez normalement, sans bloquer.',
    avoid: 'Ne haussez pas les épaules et ne marchez pas penché.',
    easier: 'Portez moins lourd et restez près d’un plan de travail ou d’un mur.',
    notes: {
      'maison-1': 'Avec des récipients, vous pouvez commencer à moitié pleins.',
      'maison-2':
        'Un seul côté chargé : restez bien droit, et changez de main quand le minuteur le dit.',
      'jardin-2':
        'Un seul côté chargé : restez bien droit, et changez de main quand le minuteur le dit.',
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
    soft: {
      maison:
        'Sans aller au sol : assis sur une chaise stable, serrez les fesses 3 secondes, puis relâchez.',
      jardin: 'Sans aller au sol : assis sur un banc, serrez les fesses 3 secondes, puis relâchez.',
    },
    gain: 'Des fessiers forts',
    muscles: 'vos fesses et l’arrière de vos cuisses',
    goal: 'Des fesses solides stabilisent le bassin et soulagent le bas du dos. Elles sont aussi un moteur de la marche en côte.',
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
      'jardin-1': 'Posez l’objet sur le bas du ventre et tenez-le à deux mains.',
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
    soft: {
      maison:
        'Assis sur une chaise stable, pieds à plat : levez seulement les talons, les pointes restent au sol.',
      jardin:
        'Assis sur un banc stable, pieds à plat : levez seulement les talons, les pointes restent au sol.',
    },
    gain: 'Des chevilles toniques',
    muscles: 'vos mollets et vos chevilles',
    goal: 'Les mollets propulsent chaque pas et stabilisent les chevilles. Les entretenir garde une foulée dynamique sur tous les terrains.',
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
    soft: {
      maison: 'Les deux pieds au sol, une main sur l’appui : rapprochez les pieds et tenez.',
      jardin: 'Les deux pieds au sol, une main sur l’appui : rapprochez les pieds et tenez.',
    },
    gain: 'Un meilleur équilibre',
    muscles: 'vos chevilles, vos hanches et votre sens de l’équilibre',
    goal: 'L’équilibre progresse avec la pratique, à tout âge. Des appuis plus sûrs sur les chemins, et moins de risques de chute.',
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

/** Quel appui chercher : sa hauteur, sa forme, et qu'il ne bouge pas. Dit avant le geste. */
const SUPPORTS: Record<string, Record<Place, string>> = {
  squat: {
    maison: 'Un siège qui ne roule pas et ne bascule pas : calez la chaise contre un mur.',
    jardin:
      'Un support plat, bas et fixe, à hauteur d’assise : un banc, un muret bas ou une grosse souche bien posée.',
  },
  stepup: {
    maison: 'Une marche stable, avec une rampe ou un mur pour la main.',
    jardin: 'Une marche, une bordure ou un muret bas, large comme tout le pied, qui ne bouge pas.',
  },
  push: {
    maison:
      'Un support haut, lourd et fixe, à hauteur de hanches : plan de travail ou table calée contre un mur.',
    jardin:
      'Un support haut et fixe, à hauteur de hanches : un muret, une rambarde solide ou une table de pique-nique lourde.',
  },
  row: {
    maison: 'Une table ou un plan de travail, pour poser la main libre.',
    jardin: 'Un support fixe, à hauteur de cuisse, pour la main libre : banc, muret ou rambarde.',
  },
  hinge: {
    maison: 'Une chaise stable, pour poser l’objet en hauteur.',
    jardin: 'Un support plat et fixe, à hauteur de genoux, pour poser la charge : banc ou muret.',
  },
  calf: {
    maison: 'Un appui fixe pour les mains. Sur une marche, tenez toujours la rampe.',
    jardin: 'Un muret, un arbre ou une rambarde pour la main. La marche doit être large et stable.',
  },
  balance: {
    maison: 'Un appui lourd et fixe à portée de main : plan de travail ou table.',
    jardin: 'Un mur, une rambarde ou un arbre à portée de main.',
  },
};

export function supportFor(key: string, place: Place, step: number): string | null {
  // On ne pose la charge en hauteur qu'à la première étape : ensuite elle part du sol.
  if (key === 'hinge' && step > 0) return null;
  // Le grand pas en arrière se fait au sol : il lui faut un appui, pas une marche.
  if (key === 'stepup' && step === 2)
    return 'Un appui fixe à côté de vous : meuble, mur ou rambarde.';
  return SUPPORTS[key]?.[place] ?? null;
}

/** La version douce est un AUTRE geste : son titre, son appui, ce qu'il faut éviter. Le texte
 *  du geste est `soft` du guide. */
interface SoftInfo {
  title: string;
  support: Record<Place, string>;
  avoid: string;
  breathe: string;
}
const SEAT: Record<Place, string> = {
  maison: 'Une chaise stable, qui ne roule pas.',
  jardin: 'Un banc fixe, bien posé.',
};
const NO_BLOCK = 'Respirez normalement, sans bloquer.';
const SOFT: Record<string, SoftInfo> = {
  squat: {
    title: 'Se lever d’un siège haut',
    support: {
      maison: 'Un siège haut qui ne roule pas : calez-le contre un mur.',
      jardin: 'Un banc ou un muret fixe, plus haut qu’une chaise.',
    },
    avoid: 'Ne vous laissez pas tomber sur le siège, et ne laissez pas les genoux rentrer.',
    breathe: 'Inspirez en descendant, soufflez en remontant.',
  },
  stepup: {
    title: 'Assis, lever un pied',
    support: SEAT,
    avoid: 'Ne tendez pas le genou à fond, et ne donnez pas d’élan.',
    breathe: NO_BLOCK,
  },
  row: {
    title: 'Assis, tirer les coudes',
    support: SEAT,
    avoid: 'Ne haussez pas les épaules et n’arrondissez pas le dos.',
    breathe: 'Soufflez en tirant.',
  },
  hinge: {
    title: 'Pencher un peu le buste',
    support: {
      maison: 'Un appui lourd et fixe pour la main : plan de travail ou table.',
      jardin: 'Une rambarde ou un muret fixe pour la main.',
    },
    avoid: 'N’arrondissez pas le dos, et ne descendez que de quelques centimètres.',
    breathe: NO_BLOCK,
  },
  carry: {
    title: 'Assis, serrer deux bouteilles',
    support: SEAT,
    avoid: 'Ne haussez pas les épaules et ne vous penchez pas.',
    breathe: NO_BLOCK,
  },
  bridge: {
    title: 'Assis, serrer les fesses',
    support: SEAT,
    avoid: 'Ne cambrez pas le bas du dos et ne forcez pas.',
    breathe: NO_BLOCK,
  },
  calf: {
    title: 'Assis, lever les talons',
    support: SEAT,
    avoid: 'Ne soulevez pas les pointes, et reposez les talons en douceur.',
    breathe: NO_BLOCK,
  },
  balance: {
    title: 'Pieds rapprochés, avec appui',
    support: {
      maison: 'Un appui lourd et fixe à portée de main : plan de travail ou table.',
      jardin: 'Un mur, une rambarde ou un arbre à portée de main.',
    },
    avoid: 'Ne lâchez pas l’appui, et pas en chaussettes sur un sol lisse.',
    breathe: 'Respirez tranquillement.',
  },
};

export function softFor(key: string, place: Place) {
  const info = SOFT[key];
  const text = STAY_STRONG_GUIDE[key]?.soft?.[place];
  if (!info || !text) return null;
  return { ...info, support: info.support[place], text };
}

/** Le titre de ce qu'on fait vraiment. */
export const moveTitle = (move: Move, place: Place, step: number, soft?: boolean): string =>
  (soft ? softFor(move.key, place)?.title : undefined) ?? move.steps[place][step]!;

/** Le geste à montrer pour cette étape, dans ce lieu. */
export function gestureFor(key: string, place: Place, step: number): Gesture {
  const g = STAY_STRONG_GUIDE[key]!;
  return g.variants?.[`${place}-${step}`] ?? g;
}
