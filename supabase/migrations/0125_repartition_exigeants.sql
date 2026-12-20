-- 0125 — Défi 360 : exos manquants + attribut « exigeant » (v1.404.0).
-- Additif : aucune colonne nouvelle. Le tag `exigeant` déclenche, côté client, un rappel discret avant la
-- première série du jour (« quelques reps lentes avant, garde 2-3 reps en réserve »). Le tag `variante`
-- écarte les nouveaux exos des programmes GÉNÉRÉS : ils restent des choix manuels (Défi 360, séance libre).
-- ⚠️ La barre hexagonale n'est pas un atome de matériel : on exige `barbell` (la plus proche).
insert into public.exercises
  (id, name, muscle_primary, muscle_secondary, equipment, equipment_required, difficulty, unit, unilateral, category, tags)
values
  ('ex_pushup_deficit', 'Pompes en déficit (mains surélevées)', 'pectoraux', '{triceps,"épaules"}', 'poids_du_corps', '{}', 3, 'reps', false, 'musculation', '{variante}'),
  ('ex_goblet_squat_db', 'Goblet squat (haltère)', 'quadriceps', '{fessiers}', 'halteres', '{dumbbells}', 1, 'reps', false, 'musculation', '{variante}'),
  ('ex_trapbar_squat', 'Soulevé de terre barre hexagonale (façon squat)', 'quadriceps', '{fessiers,dos}', 'barre', '{barbell}', 2, 'reps', false, 'musculation', '{variante,exigeant}'),
  ('ex_trapbar_hinge', 'Soulevé de terre barre hexagonale (façon roumain)', 'ischio-jambiers', '{fessiers,dos}', 'barre', '{barbell}', 2, 'reps', false, 'musculation', '{variante,exigeant}'),
  ('ex_row_wide_rear', 'Rowing barre prise large, coudes ouverts', 'épaules', '{dos}', 'barre', '{barbell}', 2, 'reps', false, 'musculation', '{variante,exigeant}')
on conflict (id) do nothing;

-- Exos EXIGEANTS déjà au catalogue : soulevé de terre et variantes, rowing barre, squat chargé.
update public.exercises
   set tags = array_append(coalesce(tags, '{}'), 'exigeant')
 where id in ('ex_deadlift', 'ex_romanian_deadlift', 'ex_rdl_single', 'ex_row_barbell', 'ex_row_bent_supinated', 'ex_squat_barbell')
   and not ('exigeant' = any(coalesce(tags, '{}')));
