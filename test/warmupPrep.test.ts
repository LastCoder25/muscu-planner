import { describe, it, expect } from 'vitest';
import { warmupPrepFor, warmupPrepText } from '@/data/warmupPrep';

describe('préparation avant un exo exigeant', () => {
  it('soulevé de terre → pont fessier puis superman, au poids du corps', () => {
    expect(warmupPrepFor('ex_deadlift').map((p) => p.id)).toEqual(['ex_glute_bridge', 'ex_superman']);
  });
  it('squat barre → squat poids du corps ; rowing → superman puis bird-dog', () => {
    expect(warmupPrepFor('ex_squat_barbell')[0]?.id).toBe('ex_bw_squat');
    expect(warmupPrepFor('ex_row_barbell').map((p) => p.id)).toEqual(['ex_superman', 'ex_pp_bird_dog']);
  });
  it('un exo exigeant inconnu garde le pont fessier', () => {
    expect(warmupPrepFor('ex_nouveau').map((p) => p.id)).toEqual(['ex_glute_bridge']);
  });
  it('le texte affiché enchaîne les exos avec leurs reps', () => {
    expect(warmupPrepText(warmupPrepFor('ex_deadlift'))).toBe('Pont fessier (12 reps), puis Superman (10 reps)');
  });
  it('les 9 exos tagués « exigeant » en base ont leur propre préparation (pas le repli)', () => {
    // liste lue en base le 2026-12-21 (migration 0125 + tags d'origine) ; en ajouter un = l'ajouter ici
    const exigeants = ['ex_deadlift', 'ex_romanian_deadlift', 'ex_rdl_single', 'ex_row_barbell', 'ex_row_bent_supinated',
      'ex_row_wide_rear', 'ex_squat_barbell', 'ex_trapbar_hinge', 'ex_trapbar_squat'];
    const repli = warmupPrepFor('ex_inconnu');
    for (const id of exigeants) expect(warmupPrepFor(id), id).not.toEqual(repli);
  });
});
