// Les photos de « Rester fort » (free-exercise-db, domaine public). ⚠️ Une photo n'est montrée
// que si elle montre VRAIMENT le geste de l'étape : sinon le dessin reste (chaise à toucher,
// marche avec la rampe, pompes au mur, pointes de pieds et équilibre avec un appui).
import type { Place } from './stayStrong';

const pair = (name: string) => [`/rester-fort/${name}.jpg`, `/rester-fort/${name}-1.jpg`];
const one = (name: string) => [`/rester-fort/${name}.jpg`];

const ALL = [0, 1, 2];

/** Quoi retenir de la photo quand le matériel y diffère du vôtre. */
const TIPS: Record<string, string> = {
  squat: 'Tenez votre sac ou votre seau comme le poids de la photo.',
  push: 'La caisse de la photo, c’est votre appui.',
  row: 'Votre sac, bidon ou seau remplace l’haltère.',
  hinge: 'Vos deux charges remplacent les haltères, posez-les au sol.',
  press: 'Vos bouteilles ou vos bûches remplacent les haltères.',
  carry: 'Vos sacs, bidons ou seaux remplacent les haltères.',
};
export const stayStrongTip = (key: string): string | undefined => TIPS[key];
/** Mouvement → pour chaque photo, les étapes (par lieu) qu'elle montre. */
const PHOTOS: Record<string, { src: string[]; steps: Record<Place, readonly number[]> }[]> = {
  squat: [{ src: pair('squat'), steps: { maison: [1, 2], jardin: [1, 2] } }],
  push: [{ src: pair('push'), steps: { maison: [1, 2], jardin: [1, 2] } }],
  row: [{ src: pair('row'), steps: { maison: ALL, jardin: ALL } }],
  hinge: [{ src: one('hinge'), steps: { maison: [1, 2], jardin: [1, 2] } }],
  press: [{ src: pair('press'), steps: { maison: ALL, jardin: ALL } }],
  carry: [{ src: one('carry'), steps: { maison: [0, 1], jardin: [0, 1] } }],
  bridge: [
    { src: pair('bridge'), steps: { maison: [0, 1], jardin: [0, 1] } },
    { src: pair('bridge-one'), steps: { maison: [2], jardin: [2] } },
  ],
};

export function stayStrongPhotos(key: string, place: Place, step: number): string[] | null {
  return PHOTOS[key]?.find((p) => p.steps[place].includes(step))?.src ?? null;
}
