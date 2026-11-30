import { describe, expect, it } from 'vitest';
import { comboGroupBalance, comboSideOf, type ComboBalanceEntry } from '@/lib/comboBalance';

const pull = (exercise_id: string, sets = 0): ComboBalanceEntry => ({
  exercise_id,
  muscle_primary: 'dos',
  sets,
});
const delts = (sets = 0): ComboBalanceEntry => ({
  exercise_id: 'ex_lateral_raise',
  muscle_primary: 'épaules',
  sets,
});
const calves = (sets = 0): ComboBalanceEntry => ({
  exercise_id: 'ex_calf_raise',
  muscle_primary: 'mollets',
  sets,
});
const run = (target: number, complete = false) =>
  ({ when: 'run', target, complete }) as const;
/** Tout est proposé au choix : les deux sens de chaque groupe. */
const OFFERED = [pull('ex_pullup'), pull('ex_row_barbell'), delts(), calves()];
const create = { when: 'create', offered: OFFERED } as const;

describe('⚖️ de quel côté tombe un exo', () => {
  it('les tractions, quelle que soit la prise, sont verticales ; les rowings horizontaux', () => {
    for (const id of [
      'ex_pullup',
      'ex_chinup',
      'ex_pullup_neutral',
      'ex_pullup_wide',
      'ex_lat_pulldown',
      'ex_chinup_hold',
    ])
      expect(comboSideOf('pull', pull(id)), id).toBe('vertical');
    for (const id of [
      'ex_row_barbell',
      'ex_row_dumbbell',
      'ex_kb_row',
      'ex_band_row',
      'ex_seated_row',
      'ex_row_bent_supinated',
    ])
      expect(comboSideOf('pull', pull(id)), id).toBe('horizontal');
  });
  it('un exo de dos qui n’est ni l’un ni l’autre ne compte d’aucun côté', () => {
    for (const id of ['ex_pullover_db', 'ex_superman', 'ex_dead_hang', 'ex_farmer_hold'])
      expect(comboSideOf('pull', pull(id)), id).toBeNull();
  });
  it('épaules et mollets se lisent sur le muscle', () => {
    expect(comboSideOf('shoulders', delts())).toBe('shoulders');
    expect(comboSideOf('shoulders', calves())).toBe('calves');
  });
});

const ham = (exercise_id: string, sets = 0): ComboBalanceEntry => ({
  exercise_id,
  muscle_primary: 'ischio-jambiers',
  sets,
});

describe('⚖️ Charnière : fessiers ou ischios', () => {
  it('ponts, hip thrust, machine fessiers et abducteurs vont aux fessiers', () => {
    for (const id of [
      'ex_glute_bridge',
      'ex_glute_bridge_hold',
      'ex_glute_bridge_single',
      'ex_glute_bridge_single_hold',
      'ex_hip_thrust',
      'ex_glute_machine',
      'ex_abductors',
    ])
      expect(comboSideOf('hinge', ham(id)), id).toBe('glutes');
  });
  it('soulevés de terre et leg curl vont aux ischios', () => {
    for (const id of ['ex_romanian_deadlift', 'ex_rdl_single', 'ex_deadlift', 'ex_leg_curl'])
      expect(comboSideOf('hinge', ham(id)), id).toBe('hamstrings');
  });
  it('un exercice qui sollicite les deux (swing) ne compte d’aucun côté', () => {
    expect(comboSideOf('hinge', ham('ex_kb_swing'))).toBeNull();
  });
  it('signale les ischios absents du menu, avec des exemples', () => {
    const offered = [ham('ex_glute_bridge'), ham('ex_leg_curl')];
    const b = comboGroupBalance('hinge', [ham('ex_glute_bridge')], { when: 'create', offered })!;
    expect(b.sides.map((s) => [s.label, s.menu])).toEqual([
      ['Fessiers', 1],
      ['Ischios', 0],
    ]);
    expect(b.advice).toContain('soulevé de terre roumain');
  });
  it('pendant le défi, conseille le côté délaissé', () => {
    const both = [ham('ex_hip_thrust', 8), ham('ex_romanian_deadlift', 1)];
    expect(comboGroupBalance('hinge', both, run(13))!.advice).toContain('ischios');
    const other = [ham('ex_hip_thrust', 1), ham('ex_romanian_deadlift', 8)];
    expect(comboGroupBalance('hinge', other, run(13))!.advice).toContain('fessiers');
  });
});

describe('⚖️ les groupes concernés', () => {
  it('seuls le tirage, la charnière et « épaules & mollets » ont un repère', () => {
    for (const slot of ['push', 'squat', 'core', 'biceps', 'triceps', 'arms'])
      expect(comboGroupBalance(slot, [pull('ex_pullup', 3)], create), slot).toBeNull();
    expect(comboGroupBalance('pull', [pull('ex_pullup')], create)).not.toBeNull();
    expect(comboGroupBalance('shoulders', [delts()], create)).not.toBeNull();
  });
});

describe('⚖️ à la création : le menu', () => {
  it('compte les exos de chaque côté, sans conseil quand les deux y sont', () => {
    const b = comboGroupBalance(
      'pull',
      [pull('ex_pullup'), pull('ex_chinup'), pull('ex_row_barbell')],
      create,
    )!;
    expect(b.sides.map((s) => [s.label, s.menu])).toEqual([
      ['Vertical', 2],
      ['Horizontal', 1],
    ]);
    expect(b.advice).toBeNull();
  });
  it('signale le sens absent du menu et comment y remédier', () => {
    const noRow = comboGroupBalance('pull', [pull('ex_pullup')], create)!;
    expect(noRow.advice).toContain('Aucun rowing au menu');
    expect(noRow.advice).toContain('Modifier');
    const noPull = comboGroupBalance('pull', [pull('ex_row_barbell')], create)!;
    expect(noPull.advice).toContain('Aucune traction');
    const noCalves = comboGroupBalance('shoulders', [delts()], create)!;
    expect(noCalves.advice).toContain('Aucun exercice de mollets');
    const noDelts = comboGroupBalance('shoulders', [calves()], create)!;
    expect(noDelts.advice).toContain('Aucun exercice d’épaules');
  });
  it('aucun des deux sens : le dit en une fois', () => {
    const b = comboGroupBalance('pull', [pull('ex_pullover_db')], create)!;
    expect(b.advice).toContain('Ni traction ni rowing');
  });
  it('un menu vide ne conseille rien', () => {
    expect(comboGroupBalance('pull', [], create)!.advice).toBeNull();
  });
  it('un sens qu’on ne peut pas choisir (zone du corps, exos pris) : aucun repère', () => {
    const upper = { when: 'create', offered: [delts()] } as const;
    expect(comboGroupBalance('shoulders', [delts()], upper)).toBeNull();
    const lower = { when: 'create', offered: [calves()] } as const;
    expect(comboGroupBalance('shoulders', [calves()], lower)).toBeNull();
    const noRow = { when: 'create', offered: [pull('ex_pullup')] } as const;
    expect(comboGroupBalance('pull', [pull('ex_pullup')], noRow)).toBeNull();
  });
});

describe('⚖️ pendant le défi : les séries faites', () => {
  const both = (v: number, h: number) => [pull('ex_pullup', v), pull('ex_row_barbell', h)];

  it('compte les séries par sens, les autres à part', () => {
    const b = comboGroupBalance(
      'pull',
      [...both(2, 1), pull('ex_chinup', 1), pull('ex_pullover_db', 2)],
      run(14),
    )!;
    expect(b.sides.map((s) => s.sets)).toEqual([3, 1]);
    expect(b.others).toBe(2);
  });
  it('ne dit rien avant la moitié de l’objectif', () => {
    expect(comboGroupBalance('pull', both(6, 0), run(14))!.advice).toBeNull();
    expect(comboGroupBalance('pull', both(7, 0), run(14))!.advice).not.toBeNull();
    // Objectif impair : la moitié s'arrondit au-dessus.
    expect(comboGroupBalance('pull', both(4, 0), run(9))!.advice).toBeNull();
    expect(comboGroupBalance('pull', both(5, 0), run(9))!.advice).not.toBeNull();
  });
  it('les exos hors des deux sens ne font pas atteindre la moitié', () => {
    const b = comboGroupBalance('pull', [...both(3, 0), pull('ex_pullover_db', 6)], run(14))!;
    expect(b.advice).toBeNull();
  });
  it('ne parle qu’au-delà des trois quarts, des deux côtés', () => {
    expect(comboGroupBalance('pull', both(6, 2), run(14))!.advice).toBeNull();
    expect(comboGroupBalance('pull', both(2, 6), run(14))!.advice).toBeNull();
    expect(comboGroupBalance('pull', both(7, 2), run(14))!.advice).toContain('des rowings');
    expect(comboGroupBalance('pull', both(2, 7), run(14))!.advice).toContain('des tractions');
  });
  it('épaules / mollets suivent la même règle', () => {
    expect(comboGroupBalance('shoulders', [delts(6), calves(2)], run(10))!.advice).toBeNull();
    expect(comboGroupBalance('shoulders', [delts(5), calves(0)], run(8))!.advice).toContain(
      'mollets',
    );
    expect(comboGroupBalance('shoulders', [delts(1), calves(5)], run(8))!.advice).toContain(
      'épaules',
    );
  });
  it('un sens absent du menu : le décompte à zéro, sans conseil (le menu ne se change plus)', () => {
    const none = comboGroupBalance('shoulders', [delts(0)], run(8))!;
    expect(none.sides.map((s) => [s.label, s.menu, s.sets])).toEqual([
      ['Épaules', 1, 0],
      ['Mollets', 0, 0],
    ]);
    expect(none.advice).toBeNull();
    // Même avec toutes les séries d'un côté : on ne demande pas ce que le menu ne permet pas.
    expect(comboGroupBalance('shoulders', [delts(6)], run(8))!.advice).toBeNull();
    expect(comboGroupBalance('pull', [pull('ex_pullup', 12)], run(14))!.advice).toBeNull();
  });
  it('groupe bouclé ou défi clos : le décompte reste, plus de conseil', () => {
    const b = comboGroupBalance('pull', both(14, 0), run(14, true))!;
    expect(b.sides[0]!.sets).toBe(14);
    expect(b.advice).toBeNull();
    expect(comboGroupBalance('shoulders', [delts(2)], run(8, true))!.advice).toBeNull();
  });
});
