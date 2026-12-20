-- 0127 — « Pompes en déficit (mains surélevées) » (migr. 0125) RETIRÉ : mains surélevées = pompes inclinées
-- (plus faciles), et « pieds surélevés » (plus dur) existe déjà (`ex_pushup_decline`). Le doublon était mal
-- nommé et mal classé. `retired` l'écarte des NOUVELLES sélections ; il reste résoluble par id.
update public.exercises set retired = true where id = 'ex_pushup_deficit';
