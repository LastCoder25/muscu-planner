import { describe, expect, it } from 'vitest';
import {
  fillTargets,
  balanceTargets,
  projectMuscleVolume,
  suggestRebalance,
  volumeRows,
  type PlanGroup,
} from '@/lib/muscleVolume';
import { computeMuscleTargets } from '@/lib/programBuilder';
import { bodyBalance, muscleBreakdown } from '@/lib/bodyBalance';
import type { ComboChallenge } from '@/lib/combo';
import type { Profile } from '@/lib/types';

const profile = {
  objective: 'hypertrophie',
  experience: { level: 'intermediaire' },
  sports: [],
  preferences: {},
} as unknown as Profile;

const exo = (primary: string, secondary: string[] = [], weight = 1) => ({
  primary,
  secondary,
  weight,
});
const pull = (sets: number): PlanGroup => ({ slot: 'pull', sets, exos: [exo('dos', ['biceps'])] });
const biceps = (sets: number): PlanGroup => ({ slot: 'biceps', sets, exos: [exo('biceps')] });
const squat = (sets: number): PlanGroup => ({ slot: 'squat', sets, exos: [exo('quadriceps')] });
const total = (g: readonly PlanGroup[]) => g.reduce((a, x) => a + x.sets, 0);

describe('📊 les repères comptent le travail indirect', () => {
  it('partent des repères du programme, relevés surtout pour les bras et les épaules', () => {
    const direct = computeMuscleTargets(profile);
    const t = balanceTargets(profile);
    expect([direct.biceps, direct.triceps, direct.épaules]).toEqual([8, 8, 10]);
    expect([t.biceps, t.triceps, t.épaules]).toEqual([13, 14, 15]);
    expect([t.dos, t.pectoraux]).toEqual([17, 16]);
    expect([t.quadriceps, t.mollets]).toEqual([direct.quadriceps, direct.mollets]);
  });
  it('suivent l’objectif, le niveau et les sports comme avant', () => {
    expect(balanceTargets({ ...profile, objective: 'remise_en_forme' }).dos).toBeLessThan(
      balanceTargets(profile).dos,
    );
    const runner = { ...profile, sports: [{ name: 'Course', sessions_per_week: 3 }] };
    expect(balanceTargets(runner as Profile).quadriceps).toBeLessThan(
      balanceTargets(profile).quadriceps,
    );
  });
});

describe('📊 le volume par muscle d’un plan', () => {
  it('1 série au muscle principal, ½ à chaque muscle qui aide', () => {
    const v = projectMuscleVolume([pull(14), biceps(10)]);
    expect(v.dos).toBe(14);
    expect(v.biceps).toBe(17);
  });
  it('les séries d’un groupe se répartissent selon la part de chaque exo', () => {
    const g: PlanGroup = {
      slot: 'pull',
      sets: 12,
      exos: [exo('dos', ['biceps'], 3), exo('dos', [], 1)],
    };
    expect(projectMuscleVolume([g])).toMatchObject({ dos: 12, biceps: 4.5 });
  });
  it('un groupe sans exercice ne crédite rien', () => {
    expect(projectMuscleVolume([{ slot: 'core', sets: 6, exos: [] }])).toEqual({});
  });
  it('les lignes : un muscle par repère, son état, et « aucun exercice » quand rien ne le vise', () => {
    const rows = volumeRows([pull(14), biceps(10)], { dos: 17, biceps: 13, mollets: 5 });
    expect(rows.map((r) => [r.muscle, r.value, r.target, r.state, r.reachable])).toEqual([
      ['dos', 14, 17, 'ok', true],
      ['biceps', 17, 13, 'high', true],
      ['mollets', 0, 5, 'low', false],
    ]);
  });
});

describe('📊 la proposition à total égal', () => {
  const targets = { dos: 17, biceps: 13, quadriceps: 14, mollets: 5 };

  it('déplace des séries d’un muscle en trop vers un muscle en manque, total inchangé', () => {
    const plan = [pull(14), biceps(10), squat(9)];
    const s = suggestRebalance(plan, targets, 3)!;
    expect(s).not.toBeNull();
    expect(Object.values(s.sets).reduce((a, b) => a + b, 0)).toBe(total(plan));
    expect(s.sets.biceps).toBeLessThan(10);
    expect(s.sets.squat).toBeGreaterThan(9);
    expect(s.moves.find((m) => m.slot === 'biceps')).toMatchObject({ from: 10 });
    expect(s.moves.every((m) => m.from !== m.to)).toBe(true);
  });
  it('reste modérée : aucun groupe ne perd ou ne gagne plus de 40 %', () => {
    const plan = [pull(10), biceps(20), squat(5)];
    const s = suggestRebalance(plan, targets, 3)!;
    expect(s.sets.biceps).toBeGreaterThanOrEqual(12);
    expect(s.sets.squat).toBeLessThanOrEqual(7);
    expect(s.sets.pull).toBeLessThanOrEqual(14);
  });
  it('ne met aucun muscle de plus en excès pour en soulager un autre', () => {
    const hinge: PlanGroup = { slot: 'hinge', sets: 14, exos: [exo('ischio-jambiers')] };
    const push: PlanGroup = { slot: 'push', sets: 9, exos: [exo('pectoraux')] };
    const s = suggestRebalance([hinge, push], { 'ischio-jambiers': 6, pectoraux: 8 }, 3)!;
    // 10 séries de pectoraux pour un repère de 8 restent dans les clous, 11 non.
    expect(s.sets).toEqual({ hinge: 13, push: 10 });
  });
  it('ne vide pas davantage un muscle déjà en manque', () => {
    // Passer une série du tirage au squat rapprocherait des repères, mais le dos tomberait
    // sous les 60 % : on ne le propose pas.
    expect(suggestRebalance([squat(5), pull(12)], { quadriceps: 20, dos: 20 }, 3)).toBeNull();
    const ok = suggestRebalance([squat(5), pull(12)], { quadriceps: 20, dos: 12 }, 3)!;
    expect(ok.sets.squat).toBeGreaterThan(5);
  });
  it('respecte le plancher d’un groupe', () => {
    const s = suggestRebalance([biceps(8), squat(8)], { biceps: 1, quadriceps: 14 }, 7)!;
    expect(s.sets.biceps).toBe(7);
    expect(s.sets.squat).toBe(9);
  });
  it('respecte aussi le plancher propre à un groupe (1 série par exo)', () => {
    const s = suggestRebalance(
      [{ ...biceps(8), min: 8 }, squat(8)],
      { biceps: 1, quadriceps: 14 },
      3,
    );
    expect(s).toBeNull();
  });
  it('un groupe verrouillé (compté en répétitions) ne bouge pas', () => {
    const s = suggestRebalance(
      [pull(14), { ...biceps(10), locked: true }, squat(9)],
      targets,
      3,
    );
    expect(s?.sets.biceps ?? 10).toBe(10);
  });
  it('une retouche infime ne vaut pas d’être proposée', () => {
    // Passer une série des biceps au squat rapprocherait des repères, mais à peine.
    const near = { quadriceps: 22, biceps: 22 };
    expect(suggestRebalance([squat(20), biceps(24)], near, 3)).toBeNull();
    expect(suggestRebalance([squat(14), biceps(30)], near, 3)).not.toBeNull();
  });
  it('rien à proposer quand le plan est déjà au repère, ou qu’aucun échange n’aide', () => {
    expect(suggestRebalance([squat(14), pull(17)], { quadriceps: 14, dos: 17 }, 3)).toBeNull();
    expect(suggestRebalance([squat(9)], targets, 3)).toBeNull();
  });
});

describe('📊 l’onglet Équilibre compte le prévu d’un 360 par groupe comme la vue', () => {
  const combo: ComboChallenge = {
    id: 'g',
    name: 'Défi 360',
    start_date: '2026-09-14',
    duration_days: 7,
    status: 'active',
    config: { mode: 'group', groups: [{ slot: 'pull', target: 8 }] },
    legs: ['row', 'pullover'].map((id) => ({
      slot: 'pull',
      exercise_id: id,
      exercise_name: id,
      muscle_primary: 'dos',
      rep_weight: 1,
      target: 0,
      count_mode: 'sets' as const,
      sets: [],
    })),
  };
  const input = {
    sessions: [],
    combos: [combo],
    challenges: [],
    bossHits: [],
    targets: { dos: 17, biceps: 13 },
    objective: null,
    secondaries: (id: string) => (id === 'row' ? ['biceps'] : []),
    primaries: () => null,
    today: '2026-09-16',
  };
  it('les séries à faire d’un groupe se partagent entre ses exos, secondaires compris', () => {
    const rows = Object.fromEntries(bodyBalance(input, 'week').map((r) => [r.muscle, r.value]));
    expect(rows).toEqual({ dos: 8, biceps: 2 });
    expect(muscleBreakdown(input, 'biceps', 'week')).toEqual([
      { exerciseId: 'row', name: 'row', source: 'combo', share: 0.5, done: 0, planned: 2 },
    ]);
  });
});

describe('fillTargets — atteindre tous les repères', () => {
  it('ajoute des séries jusqu’à ce que chaque muscle visé soit à son repère', () => {
    const groups = [pull(6), squat(10)];
    const targets = { dos: 10, biceps: 5, quadriceps: 10, mollets: 4 };
    const f = fillTargets(groups, targets)!;
    expect(f.sets).toEqual({ pull: 10, squat: 10 });
    expect(f.added).toBe(4);
    expect(f.moves).toEqual([{ slot: 'pull', from: 6, to: 10 }]);
  });

  it('ne propose rien quand tout y est, ni quand aucun exercice ne vise le manque', () => {
    expect(fillTargets([pull(10)], { dos: 10, biceps: 5 })).toBeNull();
    expect(fillTargets([pull(10)], { mollets: 4 })).toBeNull();
  });
});
