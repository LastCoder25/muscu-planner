import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  CHEST_REF_SETS,
  chestKeyShare,
  comboChestPlan,
  comboChestReward,
  comboKeyShare,
  priorKeyShare,
} from '@/lib/comboChest';
import {
  COMBO_MAX_DAYS,
  COMBO_MIN_DAYS,
  comboDayShare,
  comboTieredBonus,
  type ComboChallenge,
  type ComboLeg,
} from '@/lib/combo';

// 🔑 La clé du coffre est AU PRORATA et se CUMULE d'un 360 au suivant ; 🏁 la prime d'avance ne
// compte plus en dessous de la durée minimale (v1.382.0, simulation d'un joueur chevronné).

describe('🔑 la part de clé d’un 360', () => {
  it('une semaine : 76 séries bien remplies = une clé, comme avant', () => {
    expect(comboKeyShare(CHEST_REF_SETS, 7)).toBe(1);
    expect(comboKeyShare(200, 7)).toBe(1); // jamais plus
    expect(comboKeyShare(CHEST_REF_SETS - 1, 7)).toBe(0);
  });

  it('au PRORATA de la durée : 3 jours = 3/7, 5 jours = 5/7 — plus de falaise', () => {
    // Avant : 3 et 4 jours ne donnaient JAMAIS de clé, un 5 jours exigeait 76 séries.
    const need = (d: number) => Math.ceil(CHEST_REF_SETS * comboDayShare(d));
    for (let d = COMBO_MIN_DAYS; d <= COMBO_MAX_DAYS; d++) {
      expect(comboKeyShare(need(d), d), `${d} j`).toBeCloseTo(d / 7, 9);
      expect(comboKeyShare(need(d) - 2, d), `${d} j, trop peu`).toBe(0);
    }
    expect(comboKeyShare(Math.ceil((CHEST_REF_SETS * 5) / 7), 5)).toBeCloseTo(5 / 7, 9);
  });

  it('⚠️ jamais plus d’une clé par semaine de défi, quelle que soit la découpe', () => {
    for (let d = COMBO_MIN_DAYS; d <= COMBO_MAX_DAYS; d++)
      expect(comboKeyShare(999, d) / d).toBeLessThanOrEqual(1 / 7 + 1e-9);
  });
});

describe('🔑 le cumul d’un 360 à l’autre', () => {
  const sets3 = Math.ceil((CHEST_REF_SETS * 3) / 7);
  it('trois défis de 3 jours bien remplis : la clé tombe au troisième (3 × 3/7 = 1,29)', () => {
    let prior = 0;
    const keys: number[] = [];
    for (let i = 0; i < 3; i++) {
      const c = comboChestReward(sets3, 26, 3, prior);
      keys.push(c.keys);
      prior += c.keyShare!;
    }
    expect(keys).toEqual([0, 0, 1]);
  });

  it('jamais deux clés d’un coup, jamais de clé perdue', () => {
    let prior = 0;
    let total = 0;
    for (let i = 0; i < 40; i++) {
      const c = comboChestReward(sets3, 26, 3, prior);
      expect(c.keys).toBeLessThanOrEqual(1);
      total += c.keys;
      prior += c.keyShare!;
    }
    expect(total).toBe(Math.floor(prior + 1e-9));
  });

  it('priorKeyShare : les AUTRES défis seulement ; un ancien coffre vaut ses clés entières', () => {
    const list = [
      { id: 'a', chest: { keys: 1 } },
      { id: 'b', chest: { keys: 0, keyShare: 3 / 7 } },
      { id: 'c', chest: null },
      { id: 'd' },
      { id: 'me', chest: { keys: 1, keyShare: 1 } },
    ];
    expect(priorKeyShare(list, 'me')).toBeCloseTo(1 + 3 / 7, 9);
    expect(chestKeyShare({ keys: 1 })).toBe(1);
    expect(chestKeyShare({ keys: 0, keyShare: 0.5 })).toBe(0.5);
  });

  it('le plan du coffre passe le cumul, et le garde sur l’enregistrement', () => {
    const plan = comboChestPlan({ id: 'x' }, [], sets3, 26, 1, 3, 0.7);
    expect(plan?.record.keyShare).toBeCloseTo(3 / 7, 9);
    expect(plan?.record.keys).toBe(1); // 0,7 + 0,43 = 1,13
    expect(comboChestPlan({ id: 'x' }, [], sets3, 26, 1, 3)?.record.keys).toBe(0);
  });
});

describe('🏁 la prime d’avance ne compte pas sous la durée minimale', () => {
  const leg = (date: string): ComboLeg => ({
    slot: 'push',
    exercise_id: 'ex_pushup',
    exercise_name: 'Pompes',
    rep_weight: 1,
    target: 2,
    sets: [
      { date, reps: 10, weight: null },
      { date, reps: 10, weight: null },
    ],
  });
  const combo = (done: string, days: number): ComboChallenge => ({
    id: 'c',
    name: 'Défi 360',
    start_date: '2026-01-05',
    duration_days: days,
    status: 'active',
    legs: [leg(done)],
  });
  const prime = (done: string, days: number) =>
    comboTieredBonus(combo(done, days), undefined, '2027-01-01');

  it('7 jours : tout au 1er jour vaut exactement tout au 3ᵉ (×1,57, plus ×1,86)', () => {
    const last = prime('2026-01-11', 7); // 7ᵉ jour : aucune avance
    expect(prime('2026-01-05', 7) / last).toBeCloseTo(1 + 4 / 7, 6);
    expect(prime('2026-01-07', 7) / last).toBeCloseTo(1 + 4 / 7, 6);
    expect(prime('2026-01-08', 7) / last).toBeCloseTo(1 + 3 / 7, 6);
  });

  it('l’avance au-delà du plancher se paie toujours, par jour gagné', () => {
    const last = prime('2026-01-11', 7);
    expect(prime('2026-01-09', 7)).toBeGreaterThan(last);
    expect(prime('2026-01-08', 7)).toBeGreaterThan(prime('2026-01-09', 7));
  });

  it('3 jours : aucune avance possible (c’est déjà la durée minimale)', () => {
    expect(prime('2026-01-05', 3)).toBeCloseTo(prime('2026-01-07', 3), 9);
  });
});

describe('🔌 le câblage du versement', () => {
  it('le dépôt du coffre passe le cumul des AUTRES défis (sinon chaque 360 repartirait de zéro)', () => {
    const src = readFileSync(resolve(__dirname, '..', 'src/composables/useComboChest.ts'), 'utf8');
    expect(src).toContain('priorKeyShare(combo.list, c.id)');
  });
});

describe('🔑 la pastille de la création lit la règle du coffre', () => {
  const page = readFileSync(resolve(__dirname, '..', 'src/pages/ComboNewPage.vue'), 'utf8');
  it('part de clé = comboKeyShare(séries prévues, durée choisie) ; le seuil est dit quand il manque', () => {
    expect(page).toContain('comboKeyShare(plannedSets.value, duration.value)');
    expect(page).toContain('CHEST_REF_SETS * comboDayShare(duration.value)');
    expect(page).toContain(':class="{ dim: !keyPart }"');
    // En mode reps, la cible est un total de reps : on lit les séries (`setsTarget`).
    expect(page).toMatch(/count_mode === 'reps' \? \(p\?\.setsTarget \?\? 0\)/);
  });
});
