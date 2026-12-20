-- 0126 — BARRE HEXAGONALE : nouveau matériel cochable au profil (atome `trap_bar`). Les deux soulevés de
-- terre à la barre hexagonale (migr. 0125) l'exigeaient faute d'atome (`barbell`, la plus proche) : ils
-- exigent désormais `trap_bar`, donc ne sont plus proposés à qui n'a qu'une barre droite.
-- Additif : aucune colonne nouvelle.
update public.exercises
   set equipment_required = '{trap_bar}'
 where id in ('ex_trapbar_squat', 'ex_trapbar_hinge');

-- Audit du matériel (v1.406.0) : « Dips sur banc » n'exigeait rien alors qu'il se fait sur un banc.
update public.exercises set equipment_required = '{bench}' where id = 'ex_dips_bench';
