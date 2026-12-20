// 🪜 L'escalier de difficulté d'une famille d'exercices (v1.393.0).
import { describe, expect, it } from 'vitest';
import { FAMILY_CATALOG, familyBlocksBy, ladderStepOf } from '@/data/combo';

const { families, ladders, labels } = FAMILY_CATALOG;

describe('🪜 escaliers de difficulté', () => {
  it('chaque escalier contient EXACTEMENT les membres de sa famille', () => {
    for (const [key, ladder] of Object.entries(ladders)) {
      const fam = families.find((f) => f[0] === key);
      expect(fam, `famille ${key}`).toBeDefined();
      expect([...ladder].sort()).toEqual([...fam!].sort());
      expect(new Set(ladder).size).toBe(ladder.length);
    }
  });
  it('chaque famille a un nom à afficher', () => {
    for (const fam of families) expect(labels[fam[0]!], fam[0]).toBeTruthy();
  });
  it('un exo dit son rang dans l’escalier, et seulement s’il en a un', () => {
    expect(ladderStepOf('ex_pushup_knees')).toEqual({ step: 1, of: 10 });
    expect(ladderStepOf('ex_pushup')).toEqual({ step: 3, of: 10 });
    expect(ladderStepOf('ex_pushup_archer')).toEqual({ step: 10, of: 10 });
    expect(ladderStepOf('ex_curl_barbell')).toBeNull(); // variantes de matériel, pas de difficulté
    expect(ladderStepOf('ex_inconnu')).toBeNull();
  });
});

describe('🪜 familyBlocksBy', () => {
  const ids = (xs: { id: string }[]) => xs.map((x) => x.id);
  it('regroupe par famille, au rang du premier membre, du plus facile au plus dur', () => {
    const list = [
      { id: 'ex_pushup_archer' },
      { id: 'ex_plank' },
      { id: 'ex_pushup' },
      { id: 'ex_pushup_knees' },
    ];
    const b = familyBlocksBy(list, (e) => e.id);
    expect(b.map((x) => x.kind)).toEqual(['family', 'single']);
    const fam = b[0]!;
    if (fam.kind !== 'family') throw new Error('famille attendue');
    expect(fam.label).toBe('Pompes');
    expect(fam.ladder).toBe(true);
    expect(ids(fam.items)).toEqual(['ex_pushup_knees', 'ex_pushup', 'ex_pushup_archer']);
  });
  it('un seul membre présent : un bloc seul, rien à déplier', () => {
    const b = familyBlocksBy([{ id: 'ex_dips' }], (e) => e.id);
    expect(b).toEqual([{ kind: 'single', key: 'ex_dips', item: { id: 'ex_dips' } }]);
  });
  it('une famille sans escalier se regroupe sans numéros', () => {
    const b = familyBlocksBy([{ id: 'ex_band_curl' }, { id: 'ex_curl_barbell' }], (e) => e.id);
    const fam = b[0]!;
    if (fam.kind !== 'family') throw new Error('famille attendue');
    expect(fam.ladder).toBe(false);
    expect(fam.items).toHaveLength(2);
  });
  it('les relevés de jambes (sol puis barre) tiennent dans UNE famille, genoux au sol d’abord', () => {
    const list = ['ex_hanging_leg_raise', 'ex_leg_raise_floor', 'ex_knee_raise_floor'].map(
      (id) => ({ id }),
    );
    const fam = familyBlocksBy(list, (e) => e.id)[0]!;
    if (fam.kind !== 'family') throw new Error('famille attendue');
    expect(ids(fam.items)).toEqual([
      'ex_knee_raise_floor',
      'ex_leg_raise_floor',
      'ex_hanging_leg_raise',
    ]);
  });
});
