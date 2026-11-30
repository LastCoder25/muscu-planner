import { describe, expect, it } from 'vitest';
import { comboObjective, type ComboChallenge, type ComboLeg } from '@/lib/combo';
import { comboRepeatDraft, comboRepeatInput } from '@/lib/comboRepeat';
import { repRangeForExercise } from '@/lib/repScheme';
import type { Objective } from '@/lib/types';

/** Une jambe dont la fourchette est figée comme à la création, pour `objective`. */
function leg(id: string, muscle: string, objective: Objective, over: Partial<ComboLeg> = {}) {
  const r = repRangeForExercise(objective, { muscle_primary: muscle, id });
  return {
    slot: 'pull',
    exercise_id: id,
    exercise_name: id,
    muscle_primary: muscle,
    rep_weight: 1,
    target: 0,
    count_mode: 'sets',
    rep_min: r.min,
    rep_max: r.max,
    sets: [],
    ...over,
  } as ComboLeg;
}
const combo = (legs: ComboLeg[], config?: ComboChallenge['config']): ComboChallenge => ({
  id: 'c',
  name: 'Défi 360',
  start_date: '2026-11-30',
  duration_days: 7,
  status: 'active',
  legs,
  config,
});

describe('🎯 l’objectif d’un Défi 360', () => {
  it('celui enregistré à la création fait foi, même si les fourchettes disent autre chose', () => {
    const c = combo([leg('ex_row_barbell', 'dos', 'hypertrophie')], {
      mode: 'group',
      groups: [],
      objective: 'force',
    });
    expect(comboObjective(c)).toBe('force');
  });

  it('sans enregistrement, le seul objectif qui explique toutes les fourchettes', () => {
    for (const o of [
      'force',
      'hypertrophie',
      'endurance',
      'remise_en_forme',
      'perte_de_gras',
    ] as const)
      expect(
        comboObjective(
          combo([
            leg('ex_row_barbell', 'dos', o),
            leg('ex_curl_ez', 'biceps', o),
            leg('ex_pushup', 'pectoraux', o),
          ]),
        ),
        o,
      ).toBe(o);
  });

  it('plusieurs objectifs possibles : on ne devine pas', () => {
    // En isolation, « force » est relevé à 8-12, comme « me sculpter ».
    expect(comboObjective(combo([leg('ex_curl_ez', 'biceps', 'hypertrophie')]))).toBeNull();
  });

  it('des fourchettes qui ne collent à aucun objectif unique : rien', () => {
    expect(
      comboObjective(
        combo([
          leg('ex_row_barbell', 'dos', 'hypertrophie'),
          leg('ex_pullup', 'dos', 'endurance'),
        ]),
      ),
    ).toBeNull();
  });

  it('les tenues (secondes) et les exos sans fourchette ne comptent pas', () => {
    const hold = leg('ex_plank', 'abdominaux', 'hypertrophie', {
      hold: true,
      rep_min: 30,
      rep_max: 60,
    });
    const bare = leg('ex_pullup', 'dos', 'force', { rep_min: undefined, rep_max: undefined });
    expect(comboObjective(combo([hold, bare]))).toBeNull();
    expect(comboObjective(combo([hold, bare, leg('ex_row_barbell', 'dos', 'endurance')]))).toBe(
      'endurance',
    );
    expect(comboObjective(combo([]))).toBeNull();
  });

  it('une valeur enregistrée inconnue est ignorée', () => {
    const c = combo([leg('ex_row_barbell', 'dos', 'endurance')], {
      objective: 'n_importe' as Objective,
    });
    expect(comboObjective(c)).toBe('endurance');
  });
});

describe('🎯 relancer garde l’objectif', () => {
  const group = combo([leg('ex_row_barbell', 'dos', 'force')], {
    mode: 'group',
    groups: [{ slot: 'pull', target: 8 }],
    objective: 'force',
  });

  it('« tel quel » : la configuration, objectif compris, est recopiée', () => {
    expect(comboRepeatInput(group, '2026-12-07').config?.objective).toBe('force');
  });
  it('« ajuster avant » : l’écran de création reçoit l’objectif, déduit au besoin', () => {
    expect(comboRepeatDraft(group, new Set(['ex_row_barbell'])).objective).toBe('force');
    const older = combo([leg('ex_row_barbell', 'dos', 'endurance')]);
    expect(comboRepeatDraft(older, new Set(['ex_row_barbell'])).objective).toBe('endurance');
    const unknown = combo([leg('ex_curl_ez', 'biceps', 'hypertrophie')]);
    expect(comboRepeatDraft(unknown, new Set(['ex_curl_ez'])).objective).toBeNull();
  });
});
