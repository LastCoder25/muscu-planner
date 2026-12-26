// Génère les 2 poses (départ/fin) de chaque exo depuis free-exercise-db
// (domaine public / Unlicense) → public/exercises/<id>.jpg (pose 0) + <id>-1.jpg (pose 1).
// Usage : node scripts/fetch-exercise-frames.mjs
// Ces images animent l'exécution (bascule 0↔1) via src/components/ExerciseAnim.vue.
import { writeFileSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';
// ⚠️ ALLÉGÉES AU TÉLÉCHARGEMENT (v0.1033) : la plus grande vue fait 440 px CSS (~880 px réels) ;
// 640 px en qualité 75 divise le poids par deux sans différence visible. Le service worker ne
// cache rien : chaque octet est resservi par Vercel.
export const SHRINK = { width: 640, quality: 75 };
const BASE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';
// exo interne → dossier source (free-exercise-db)
const MAP = {
  ex_band_curl: 'Close-Grip_EZ-Bar_Curl_with_Band',
  ex_band_pull_apart: 'Band_Pull_Apart',
  ex_band_row: 'Seated_Cable_Rows',
  ex_band_squat: 'Squats_-_With_Bands',
  ex_bench_barbell: 'Barbell_Bench_Press_-_Medium_Grip',
  ex_bench_dumbbell: 'Dumbbell_Bench_Press',
  ex_bw_lunge: 'Bodyweight_Walking_Lunge',
  ex_bw_squat: 'Bodyweight_Squat',
  ex_calf_raise: 'Standing_Calf_Raises',
  ex_calf_raise_bw: 'Rocking_Standing_Calf_Raise',
  ex_chest_fly_cable: 'Flat_Bench_Cable_Flyes',
  ex_curl_barbell: 'Barbell_Curl',
  ex_curl_dumbbell: 'Dumbbell_Alternate_Bicep_Curl',
  ex_diamond_pushup: 'Close-Grip_Push-Up_off_of_a_Dumbbell',
  ex_dips: 'Dips_-_Triceps_Version',
  ex_dips_assisted: 'Dip_Machine',
  ex_face_pull: 'Face_Pull',
  ex_glute_bridge: 'Butt_Lift_Bridge',
  ex_hanging_leg_raise: 'Hanging_Leg_Raise',
  ex_incline_dumbbell: 'Incline_Dumbbell_Press',
  ex_incline_machine: 'Leverage_Incline_Chest_Press',
  ex_kb_goblet_squat: 'Goblet_Squat',
  ex_kb_press: 'Alternating_Kettlebell_Press',
  ex_kb_row: 'Alternating_Kettlebell_Row',
  ex_kb_swing: 'One-Arm_Kettlebell_Swings',
  ex_lat_pulldown: 'Wide-Grip_Lat_Pulldown',
  ex_lateral_raise: 'Side_Lateral_Raise',
  ex_leg_curl: 'Lying_Leg_Curls',
  ex_leg_extension: 'Leg_Extensions',
  ex_leg_press: 'Leg_Press',
  ex_ohp_barbell: 'Standing_Military_Press',
  ex_pec_deck: 'Butterfly',
  ex_plank: 'Plank',
  ex_pullup: 'Pullups',
  ex_pullup_assisted: 'Band_Assisted_Pull-Up',
  ex_pushup: 'Pushups',
  ex_romanian_deadlift: 'Romanian_Deadlift',
  ex_row_barbell: 'Bent_Over_Barbell_Row',
  ex_row_dumbbell: 'One-Arm_Dumbbell_Row',
  ex_seated_row: 'Seated_Cable_Rows',
  ex_shoulder_press_db: 'Dumbbell_One-Arm_Shoulder_Press',
  ex_skullcrusher: 'Lying_Close-Grip_Barbell_Triceps_Extension_Behind_The_Head',
  ex_squat_barbell: 'Barbell_Full_Squat',
  ex_superman: 'Superman',
  ex_triceps_pushdown: 'Reverse_Grip_Triceps_Pushdown',
  ex_crunch: 'Cross-Body_Crunch',
  ex_mountain_climbers: 'Mountain_Climbers',
  ex_squat_jump: 'Freehand_Jump_Squat',
  ex_abductors: 'Thigh_Abductor',
  ex_adductors: 'Thigh_Adductor',
  ex_glute_machine: 'Glute_Kickback',
  ex_pp_arm_circles: 'Arm_Circles',
  ex_pp_broad_jump: 'Standing_Long_Jump',
  ex_pp_lateral_bound: 'Lateral_Bound',
  ex_pp_medball_rot_throw: 'Standing_Cable_Wood_Chop',
  ex_pp_medball_slam: 'Overhead_Slam',
  ex_pp_pallof_press: 'Pallof_Press',
  ex_pp_russian_twist: 'Russian_Twist',
  ex_pp_side_plank: 'Side_Bridge',
  ex_pp_squat_jump: 'Freehand_Jump_Squat',
  // Ajouts (audit couverture) : 8 exos de muscu qui n avaient aucune illustration,
  // dont le Souleve de terre — un compose majeur present dans les programmes et le 360.
  ex_deadlift: 'Barbell_Deadlift',
  ex_hammer_curl: 'Hammer_Curls',
  ex_chest_fly_dumbbell: 'Dumbbell_Flyes',
  ex_front_raise: 'Front_Dumbbell_Raise',
  ex_overhead_triceps: 'Standing_Dumbbell_Triceps_Extension',
  ex_triceps_kickback: 'Tricep_Dumbbell_Kickback',
  ex_seated_calf: 'Seated_Calf_Raise',
  ex_rear_delt_fly: 'Reverse_Flyes',
  // Ajouts 2026-09 (exos du Défi 360 et de la prépa sans animation). Choisis sur planche :
  // star jump = variante proche des jumping jacks, skipping = montées de genoux.
  // Rien de fidèle dans la base pour pas chassés, split-step, balancements de jambe,
  // chaise, échelle d'agilité. Burpees (2 poses) et bird-dog (photo fixe) viennent de
  // Wikimedia Commons, HORS de ce script, sous licence CC — crédits obligatoires dans
  // EXERCISE_IMAGE_CREDITS (src/data/exerciseImages.ts) :
  //   Burpee_3_Hands_Grounded.jpg + Burpee_5_Thrust.jpg (Taco fleur, CC BY-SA 4.0)
  //   Bird_dog_exercise.jpg (PTPioneer, CC BY 2.0) — Special:FilePath/<nom>?width=640
  ex_jump_rope: 'Rope_Jumping',
  ex_pp_single_leg_rdl: 'Kettlebell_One-Legged_Deadlift',
  ex_pp_cone_sprint: 'Single-Cone_Sprint_Drill',
  ex_ch_marche_course: 'Trail_Running_Walking',
  ex_ch_velo: 'Bicycling_Stationary',
  ex_jumping_jacks: 'Star_Jump',
  ex_high_knees: 'Fast_Skipping',
  // Ajouts 2026-09 (exos tennis solo, v0.844). Choisis sur planche. Variantes proches :
  // coup droit à l'élastique = rotation contre résistance au câble ; Y-T-W = la position T
  // allongé ; fente arrière montrée avec haltères ; balancements de jambe = jambe tendue
  // avant/arrière appuyé sur une chaise. Rien de fidèle pour : balle contre le mur, spider
  // drill, déplacements à vide, geste à vide raquette, fente latérale, pronation raquette,
  // pas chassés, split-step, échelle (Wikimedia Commons non plus). Planche et mollets sur
  // une jambe réutilisent ex_plank / ex_calf_raise_bw (cf. exerciseImages.ts).
  ex_tn_tuck_jump: 'Knee_Tuck_Jump',
  ex_tn_single_leg_hop: 'Single-Leg_Hop_Progression',
  ex_tn_box_jump: 'Front_Box_Jump',
  ex_tn_line_hops: 'Lateral_Cone_Hops',
  ex_tn_dead_bug: 'Dead_Bug',
  ex_tn_reverse_lunge: 'Dumbbell_Rear_Lunge',
  ex_tn_band_external_rotation: 'External_Rotation_with_Band',
  ex_tn_band_internal_rotation: 'Internal_Rotation_with_Band',
  ex_tn_ytw: 'Lying_Rear_Delt_Raise',
  ex_tn_wrist_curl: 'Seated_One-Arm_Dumbbell_Palms-Up_Wrist_Curl',
  ex_pp_leg_swings: 'Front_Leg_Raises',
  // Barre EZ (v1.303.0) + variantes d'exercices (v1.304.0). Seulement les clichés FIDÈLES : rien
  // de bon pour pompes archer, squat bulgare, pistol assisté, squat sumo au poids du corps,
  // fentes arrière sans croisement, mollets à une jambe au sol, roumain à une jambe aux haltères
  // — mieux vaut l'icône qu'une image fausse.
  ex_curl_ez: 'EZ-Bar_Curl',
  ex_curl_reverse_ez: 'Reverse_Barbell_Curl',
  ex_skullcrusher_ez: 'EZ-Bar_Skullcrusher',
  ex_close_bench_ez: 'Close-Grip_EZ-Bar_Press',
  ex_pushup_incline: 'Incline_Push-Up',
  ex_pushup_decline: 'Decline_Push-Up',
  ex_pushup_wide: 'Push-Up_Wide',
  ex_dips_bench: 'Bench_Dips',
  ex_lunge_walking: 'Bodyweight_Walking_Lunge',
  ex_glute_bridge_single: 'Single_Leg_Glute_Bridge',
  ex_hip_thrust: 'Barbell_Hip_Thrust',
  ex_curl_concentration: 'Concentration_Curls',
  ex_curl_incline: 'Incline_Dumbbell_Curl',
  ex_curl_preacher_ez: 'Preacher_Curl',
  ex_arnold_press: 'Arnold_Dumbbell_Press',
  ex_lateral_raise_band: 'Lateral_Raise_-_With_Bands',
  ex_row_bent_supinated: 'Reverse_Grip_Bent-Over_Rows',
  ex_upright_row: 'Standing_Dumbbell_Upright_Row',
  ex_pullover_db: 'Straight-Arm_Dumbbell_Pullover',
  ex_plank_side: 'Side_Bridge',
  ex_ab_wheel_knees: 'Ab_Roller',
  ex_dead_bug: 'Dead_Bug',
  ex_farmer_hold: 'Farmers_Walk',
  ex_bicycle_crunch: 'Air_Bike',
  ex_leg_raise_floor: 'Flat_Bench_Lying_Leg_Raise',
  ex_knee_raise_floor: 'Leg_Pull-In',
  ex_chinup: 'Chin-Up',
  ex_pullup_neutral: 'V-Bar_Pullup',
  ex_pullup_wide: 'Wide-Grip_Rear_Pull-Up',
  ex_goblet_squat_db: 'Goblet_Squat',
  ex_trapbar_hinge: 'Trap_Bar_Deadlift',
  ex_trapbar_squat: 'Trap_Bar_Deadlift',
  ex_squat_bulgarian: 'Split_Squat_with_Dumbbells',
  ex_squat_sumo: 'Plie_Dumbbell_Squat',
  ex_lunge_reverse: 'Dumbbell_Rear_Lunge',
  ex_row_wide_rear: 'Barbell_Rear_Delt_Row',
  ex_rdl_single: 'Kettlebell_One-Legged_Deadlift',
};
// Usage ciblé : `node scripts/fetch-exercise-frames.mjs ex_a ex_b` ne retélécharge que ces exos.
const ONLY = new Set(process.argv.slice(2));
mkdirSync('public/exercises', { recursive: true });
let ok = 0,
  fail = 0;
for (const [id, src] of Object.entries(MAP)) {
  if (ONLY.size && !ONLY.has(id)) continue;
  for (const [frame, out] of [
    [0, id + '.jpg'],
    [1, id + '-1.jpg'],
  ]) {
    try {
      const r = await fetch(BASE + src + '/' + frame + '.jpg');
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const buf = await sharp(Buffer.from(await r.arrayBuffer()))
        .resize({ width: SHRINK.width, withoutEnlargement: true })
        .jpeg({ quality: SHRINK.quality, mozjpeg: true, progressive: true })
        .toBuffer();
      writeFileSync('public/exercises/' + out, buf);
      ok++;
    } catch (e) {
      console.log('FAIL', id, frame, src, e.message);
      fail++;
    }
  }
}
console.log('done — ok', ok, 'fail', fail);
