// Les photos du défi mobilité, depuis free-exercise-db (domaine public / Unlicense)
// → public/mobility/<mouvement>.jpg, et <mouvement>-1.jpg quand il faut voir deux positions.
// Usage : node scripts/fetch-mobility-photos.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';

const BASE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';
// mouvement → [dossier source, poses à garder]
const MAP = {
  ankle: ['Standing_Soleus_And_Achilles_Stretch', [0]],
  calf: ['Calf_Stretch_Hands_Against_Wall', [0]],
  hipflexor: ['Kneeling_Hip_Flexor', [0]],
  hamstring: ['90_90_Hamstring', [1]],
  quad: ['On_Your_Side_Quad_Stretch', [1]],
  glute: ['Ankle_On_The_Knee', [1]],
  hips: ['Knee_Across_The_Body', [1]],
  squat: ['Bodyweight_Squat', [1]],
  catcow: ['Cat_Stretch', [0, 1]],
  openbook: ['Dancers_Stretch', [0]],
  wallslide: ['Overhead_Stretch', [1]],
  doorway: ['Dynamic_Chest_Stretch', [0, 1]],
  crossarm: ['Shoulder_Stretch', [1]],
  wrist: ['Kneeling_Forearm_Stretch', [1]],
  neck: ['Side_Neck_Stretch', [1]],
  legswing: ['Front_Leg_Raises', [0, 1]],
  armcircle: ['Arm_Circles', [0]],
  lunge: ['Worlds_Greatest_Stretch', [0, 1]],
  twist: ['Torso_Rotation', [0, 1]],
  bridge: ['Butt_Lift_Bridge', [1]],
  toetouch: ['Standing_Toe_Touches', [1]],
  hipcircle: ['Standing_Hip_Circles', [0, 1]],
  anklecircle: ['Ankle_Circles', [1]],
  hipfront: ['Standing_Hip_Flexors', [1]],
  pelvis: ['Standing_Pelvic_Tilt', [0, 1]],
};

mkdirSync('public/mobility', { recursive: true });
for (const [key, [src, poses]] of Object.entries(MAP))
  for (const [i, pose] of poses.entries()) {
    const r = await fetch(`${BASE}${src}/${pose}.jpg`);
    if (!r.ok) throw new Error(`${src}/${pose} : ${r.status}`);
    const jpg = await sharp(Buffer.from(await r.arrayBuffer()))
      .resize({ width: 640, withoutEnlargement: true })
      .jpeg({ quality: 75, mozjpeg: true })
      .toBuffer();
    writeFileSync(`public/mobility/${key}${i ? '-1' : ''}.jpg`, jpg);
  }
