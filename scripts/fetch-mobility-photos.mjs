// Les images du défi mobilité → public/mobility/. Deux sources, toutes deux à licence libre :
//  - free-exercise-db (domaine public / Unlicense) : <mouvement>.jpg, et <mouvement>-1.jpg quand il
//    faut voir deux positions ;
//  - Wikimedia Commons (CC BY-SA) : à créditer à l'écran, cf. src/data/mobilityCredits.ts, qui
//    doit citer chaque fichier de COMMONS ci-dessous.
// Usage : node scripts/fetch-mobility-photos.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';

const BASE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';
const UA = { 'User-Agent': 'exercise-image-fetch/1.0 (generic client)' };
// fichier → [dossier source, poses à garder, recadrage éventuel en fractions [x, y, l, h]]
const MAP = {
  ankle: ['Standing_Soleus_And_Achilles_Stretch', [0]],
  calf: ['Calf_Stretch_Hands_Against_Wall', [0]],
  hipflexor: ['Kneeling_Hip_Flexor', [0]],
  hamstring: ['90_90_Hamstring', [1]],
  quad: ['On_Your_Side_Quad_Stretch', [1]],
  glute: ['Ankle_On_The_Knee', [1]],
  hips: ['Knee_Across_The_Body', [1]],
  catcow: ['Cat_Stretch', [0, 1]],
  openbook: ['Dancers_Stretch', [0]],
  doorway: ['Dynamic_Chest_Stretch', [0, 1]],
  crossarm: ['Shoulder_Stretch', [1]],
  wrist: ['Kneeling_Forearm_Stretch', [1]],
  neck: ['Side_Neck_Stretch', [1]],
  legswing: ['Front_Leg_Raises', [0, 1]],
  lunge: ['Worlds_Greatest_Stretch', [0, 1]],
  // Recadré : la salle et ses disques restent hors champ.
  bridge: ['Butt_Lift_Bridge', [1], [0.07, 0.3, 0.74, 0.68]],
  'bridge-n3': ['Single_Leg_Glute_Bridge', [1]],
  toetouch: ['Standing_Toe_Touches', [1]],
  hipcircle: ['Standing_Hip_Circles', [0, 1]],
  hipfront: ['Standing_Hip_Flexors', [1]],
  pelvis: ['Standing_Pelvic_Tilt', [0, 1]],
};
// fichier → [nom du fichier sur Commons, recadrage éventuel]
const COMMONS = {
  // La moitié gauche : la demi-descente devant la chaise, sans le titre.
  'squat-n1': ['Exercise Chair Squat.png', [0, 0, 0.53, 0.915]],
  'anklecircle-n1': ['Exercise Ankle Rotation.png'],
  twist: ['6.Wirbelsäule drehen.png'],
  wallslide: ['1.Ausstrecken.png'],
  // Debout dans un salon : remplace la photo en salle de musculation.
  armcircle: ['Man standing with arms extended in a living room during a stretching exercise.jpg'],
};

async function save(name, url, crop) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${name} : ${r.status}`);
  let img = sharp(Buffer.from(await r.arrayBuffer()));
  if (crop) {
    const { width: w, height: h } = await img.metadata();
    const [x, y, cw, ch] = crop;
    img = img.extract({
      left: Math.round(x * w),
      top: Math.round(y * h),
      width: Math.round(cw * w),
      height: Math.round(ch * h),
    });
  }
  const jpg = await img
    .flatten({ background: '#fff' })
    .resize({ width: 640, withoutEnlargement: true })
    .jpeg({ quality: 75, mozjpeg: true })
    .toBuffer();
  writeFileSync(`public/mobility/${name}.jpg`, jpg);
}

mkdirSync('public/mobility', { recursive: true });
for (const [name, [src, poses, crop]] of Object.entries(MAP))
  for (const [i, pose] of poses.entries())
    await save(`${name}${i ? '-1' : ''}`, `${BASE}${src}/${pose}.jpg`, crop);

for (const [name, [file, crop]] of Object.entries(COMMONS)) {
  const api = new URL('https://commons.wikimedia.org/w/api.php');
  api.search = new URLSearchParams({
    action: 'query',
    format: 'json',
    titles: `File:${file}`,
    prop: 'imageinfo',
    iiprop: 'url',
  });
  const info = await (await fetch(api, { headers: UA })).json();
  await save(name, Object.values(info.query.pages)[0].imageinfo[0].url, crop);
  // Wikimedia refuse les appels en rafale.
  await new Promise((done) => setTimeout(done, 5000));
}
