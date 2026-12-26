import { describe, it, expect } from 'vitest';
import { comboTile } from '@/lib/defisHome';
import { comboProgressPct, type ComboChallenge } from '@/lib/combo';

const TODAY = '2026-09-20';

/** ⚠️ `series` = un NOMBRE DE SÉRIES, pas de reps : en mode « sets » (le défaut) chaque
 *  entrée de `progress` EST une série. Un premier jet mettait `reps: 12` dans UNE entrée
 *  et comptait donc 1 série — le fixture mentait, pas le code. */
function leg(target: number, series: number) {
  return {
    slot: 'push',
    exercise_id: 'e',
    exercise_name: 'Pompes',
    rep_weight: 1,
    target,
    progress: Array.from({ length: series }, () => ({ date: TODAY, reps: 10 })),
  };
}
function combo(over: Partial<ComboChallenge> = {}): ComboChallenge {
  return {
    id: 'k1',
    name: 'Full-body',
    start_date: TODAY,
    duration_days: 7,
    status: 'active',
    // 10/10 est PILE à l'objectif : il est fini, comme le 12/10 (360 d'avant la v1.53).
    legs: [leg(10, 0), leg(10, 12), leg(10, 5), leg(10, 10)],
    config: {},
    ...over,
  } as ComboChallenge;
}

describe('🎯 la tuile Défi 360 de l’accueil', () => {
  it('son nom, son avancement, et ce qu’il RESTE à travailler', () => {
    const t = comboTile([combo()], TODAY);
    expect(t?.name).toBe('Full-body');
    // Ce qui n'a pas atteint son objectif : 0/10 et 5/10.
    expect(t?.left).toBe(2);
    // Non arrondi : la tuile formate au dixième (fmtPct), comme la fiche du 360.
    expect(t?.pct).toBe(comboProgressPct(combo()));
  });

  it('les jours restants comptent aujourd’hui : 7 le premier jour, 1 le dernier', () => {
    expect(comboTile([combo()], TODAY)?.daysLeft).toBe(7);
    expect(comboTile([combo()], '2026-09-26')?.daysLeft).toBe(1);
  });

  it('⚠️ un 360 ABANDONNÉ ou hors période n’est plus « en cours »', () => {
    expect(comboTile([combo({ status: 'abandoned' })], TODAY)).toBeNull();
    expect(comboTile([combo({ start_date: '2026-01-01' })], TODAY)).toBeNull();
    // Un 360 marqué « done » dont la période court encore reste affiché (v0.825).
    expect(comboTile([combo({ status: 'done' })], TODAY)).not.toBeNull();
  });

  it('aucun 360 : null', () => {
    expect(comboTile([], TODAY)).toBeNull();
  });
});
