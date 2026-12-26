// Les photos de « Rester fort », depuis free-exercise-db (domaine public / Unlicense)
// → public/rester-fort/. Usage : node scripts/fetch-rester-fort-photos.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';

const BASE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';
// nom → [dossier source, poses à garder]
const MAP = {
  squat: ['Goblet_Squat', [0, 1]],
  push: ['Incline_Push-Up', [1, 0]],
  row: ['One-Arm_Dumbbell_Row', [0, 1]],
  hinge: ['Stiff-Legged_Dumbbell_Deadlift', [1]],
  press: ['Standing_Dumbbell_Press', [0, 1]],
  carry: ['Farmers_Walk', [1]],
  bridge: ['Butt_Lift_Bridge', [0, 1]],
  'bridge-one': ['Single_Leg_Glute_Bridge', [0, 1]],
};

mkdirSync('public/rester-fort', { recursive: true });
for (const [name, [src, poses]] of Object.entries(MAP))
  for (const [i, pose] of poses.entries()) {
    const r = await fetch(`${BASE}${src}/${pose}.jpg`);
    if (!r.ok) throw new Error(`${src}/${pose} : ${r.status}`);
    const jpg = await sharp(Buffer.from(await r.arrayBuffer()))
      .resize({ width: 640, withoutEnlargement: true })
      .jpeg({ quality: 75, mozjpeg: true })
      .toBuffer();
    writeFileSync(`public/rester-fort/${name}${i ? '-1' : ''}.jpg`, jpg);
  }
