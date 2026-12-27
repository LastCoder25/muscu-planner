// Les images du défi mobilité sous licence Creative Commons : l'auteur, la licence et la page du
// fichier, montrés à l'écran. Les autres photos viennent de free-exercise-db (domaine public).
export interface ImageCredit {
  /** Les fichiers de `public/mobility/`, sans `.jpg`. */
  files: readonly string[];
  title: string;
  author: string;
  license: string;
  licenseUrl: string;
  url: string;
}

const BY_SA_4 = 'https://creativecommons.org/licenses/by-sa/4.0/';
const BY_SA_3 = 'https://creativecommons.org/licenses/by-sa/3.0/';
const BY_2 = 'https://creativecommons.org/licenses/by/2.0/';
const COMMONS = 'https://commons.wikimedia.org/wiki/File:';

export const MOBILITY_CREDITS: readonly ImageCredit[] = [
  {
    files: ['squat-n1'],
    title: 'Exercise Chair Squat',
    author: 'BruceBlaus',
    license: 'CC BY-SA 4.0',
    licenseUrl: BY_SA_4,
    url: `${COMMONS}Exercise_Chair_Squat.png`,
  },
  {
    files: ['anklecircle-n1'],
    title: 'Exercise Ankle Rotation',
    author: 'BruceBlaus',
    license: 'CC BY-SA 4.0',
    licenseUrl: BY_SA_4,
    url: `${COMMONS}Exercise_Ankle_Rotation.png`,
  },
  {
    files: ['twist'],
    title: '6. Wirbelsäule drehen',
    author: 'Nobody60',
    license: 'CC BY-SA 3.0',
    licenseUrl: BY_SA_3,
    url: `${COMMONS}6.Wirbels%C3%A4ule_drehen.png`,
  },
  {
    files: ['wallslide'],
    title: '1. Ausstrecken',
    author: 'Nobody60',
    license: 'CC BY-SA 3.0',
    licenseUrl: BY_SA_3,
    url: `${COMMONS}1.Ausstrecken.png`,
  },
  {
    files: ['armcircle'],
    title: 'Man standing with arms extended in a living room during a stretching exercise',
    author: 'Shixart1985',
    license: 'CC BY 2.0',
    licenseUrl: BY_2,
    url: `${COMMONS}Man_standing_with_arms_extended_in_a_living_room_during_a_stretching_exercise.jpg`,
  },
];

export const creditOf = (src: string) =>
  MOBILITY_CREDITS.find((c) => c.files.some((f) => src === `/mobility/${f}.jpg`));
