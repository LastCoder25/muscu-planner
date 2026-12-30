// 💡 Ma journée : la part du jour d'un Défi 360 « par groupe », répartie sur des exos précis.
import { describe, expect, it } from 'vitest';
import type { ComboChallenge, ComboLeg } from '@/lib/combo';
import { comboDayPlan } from '@/lib/comboDayPlan';

const D1 = '2099-01-05';
const D2 = '2099-01-06';
const D3 = '2099-01-07';
const leg = (id: string, slot: string, dates: string[] = []): ComboLeg => ({
  slot,
  exercise_id: id,
  exercise_name: id,
  muscle_primary: 'triceps',
  rep_weight: 1,
  target: 0,
  count_mode: 'sets',
  rep_min: 8,
  rep_max: 12,
  sets: dates.map((date) => ({ date, reps: 10, weight: null })),
});
const combo = (
  groups: { slot: string; target: number }[],
  legs: ComboLeg[],
  extra: Record<string, unknown> = {},
  status = 'active',
) =>
  ({
    id: 'c',
    name: 'Défi 360',
    start_date: D1,
    duration_days: 7,
    status,
    config: { mode: 'group', groups, ...extra },
    legs,
  }) as unknown as ComboChallenge;
const setsOf = (c: ComboChallenge, day: string, dem: string[] = []) =>
  Object.fromEntries(
    (comboDayPlan(c, day, new Set(dem))?.items ?? []).map((i) => [i.leg.exercise_id, i.sets]),
  );

describe('part du jour', () => {
  it('jour 1 : la tranche du jour, une série par exo', () => {
    const c = combo([{ slot: 'triceps', target: 14 }], [leg('a', 'triceps'), leg('b', 'triceps')]);
    expect(setsOf(c, D1)).toEqual({ a: 1, b: 1 });
    expect(comboDayPlan(c, D1)!.total).toBe(2);
  });
  it('jour 2 sans rien faire : le retard s’ajoute (4 séries), un tour de plus sur les exos', () => {
    const c = combo([{ slot: 'triceps', target: 14 }], [leg('a', 'triceps'), leg('b', 'triceps')]);
    expect(setsOf(c, D2)).toEqual({ a: 2, b: 2 });
  });
  it('le surplus de retard reste pour demain : 5 séries par groupe au plus', () => {
    const c = combo([{ slot: 'triceps', target: 70 }], [leg('a', 'triceps'), leg('b', 'triceps')]);
    expect(comboDayPlan(c, D1)!.total).toBe(5);
  });
  it('le plafond du jour du défi borne la part', () => {
    const c = combo([{ slot: 'triceps', target: 70 }], [leg('a', 'triceps')], { day_cap: 3 });
    expect(comboDayPlan(c, D1)!.total).toBe(3);
  });
  it('jamais plus que ce qu’il reste de l’objectif du groupe', () => {
    const c = combo([{ slot: 'triceps', target: 3 }], [leg('a', 'triceps', [D1, D1, D1])]);
    expect(comboDayPlan(c, D3)).toBeNull();
  });
});

describe('stabilité pendant la journée', () => {
  it('une série faite aujourd’hui ne fait pas fondre le plan : elle le coche', () => {
    const avant = combo([{ slot: 'triceps', target: 14 }], [leg('a', 'triceps'), leg('b', 'triceps')]);
    const apres = combo([{ slot: 'triceps', target: 14 }], [leg('a', 'triceps', [D2]), leg('b', 'triceps')]);
    expect(setsOf(apres, D2)).toEqual(setsOf(avant, D2));
    const p = comboDayPlan(apres, D2)!;
    expect(p.total).toBe(4);
    expect(p.done).toBe(1);
    expect(p.items.find((i) => i.leg.exercise_id === 'a')!.done).toBe(1);
  });
  it('les séries d’un exo hors plan comptent pour le groupe, plafonnées à la part', () => {
    const c = combo([{ slot: 'triceps', target: 14 }], [leg('a', 'triceps', [D1, D1, D1, D1]), leg('b', 'triceps')]);
    expect(comboDayPlan(c, D1)!.done).toBe(2);
  });
});

describe('répartition et ordre', () => {
  it('l’exo le moins travaillé passe d’abord (variété)', () => {
    const c = combo(
      [{ slot: 'triceps', target: 14 }],
      [leg('a', 'triceps', ['2098-12-01']), leg('b', 'triceps')],
    );
    expect(setsOf(c, D1)).toEqual({ b: 1 });
  });
  it('un exo exigeant passe en premier, même d’un groupe plus loin dans l’ordre', () => {
    const c = combo(
      [{ slot: 'biceps', target: 7 }, { slot: 'triceps', target: 7 }],
      [leg('curl', 'biceps'), leg('deadlift', 'triceps')],
    );
    expect(comboDayPlan(c, D1)!.items.map((i) => i.leg.exercise_id)).toEqual(['curl', 'deadlift']);
    expect(comboDayPlan(c, D1, new Set(['deadlift']))!.items.map((i) => i.leg.exercise_id)).toEqual([
      'deadlift',
      'curl',
    ]);
  });
});

describe('pas de plan', () => {
  const legs = [leg('a', 'triceps')];
  it('défi par exercice, pas commencé, terminé', () => {
    expect(comboDayPlan(combo([{ slot: 'triceps', target: 14 }], legs, { mode: 'exo' }), D1)).toBeNull();
    expect(comboDayPlan(combo([{ slot: 'triceps', target: 14 }], legs), '2098-12-31')).toBeNull();
    expect(comboDayPlan(combo([{ slot: 'triceps', target: 14 }], legs, {}, 'done'), D1)).toBeNull();
  });
});

describe('le total est arrondi une seule fois (v1.414.0)', () => {
  // 4 groupes de 5 séries sur 7 jours : 0,71 par groupe et par jour → 2,86 au total, soit 3.
  // Arrondi groupe par groupe, chacun passait à 1 : 4 séries conseillées pour 3 dues.
  const quatre = combo(
    ['pull', 'hinge', 'biceps', 'triceps'].map((slot) => ({ slot, target: 5 })),
    ['pull', 'hinge', 'biceps', 'triceps'].map((slot) => leg('ex_' + slot, slot)),
  );
  it('3 séries dues = 3 conseillées, pas une par groupe', () => {
    expect(comboDayPlan(quatre, D1)!.total).toBe(3);
  });
  it('la série en plus va au groupe qui a le plus de retard', () => {
    const c = combo(
      [
        { slot: 'pull', target: 6 },
        { slot: 'hinge', target: 5 },
        { slot: 'biceps', target: 5 },
        { slot: 'triceps', target: 1 },
      ],
      ['pull', 'hinge', 'biceps', 'triceps'].map((slot) => leg('ex_' + slot, slot)),
    );
    // 0,86 + 0,71 + 0,71 + 0,14 = 2,43 → 3 séries, aux trois plus gros restes.
    expect(setsOf(c, D1)).toEqual({ ex_pull: 1, ex_hinge: 1, ex_biceps: 1 });
  });
  it('un groupe en avance ne retire rien aux autres', () => {
    const c = combo(
      [
        { slot: 'pull', target: 7 },
        { slot: 'hinge', target: 7 },
      ],
      [leg('ex_pull', 'pull', [D1, D1, D1]), leg('ex_hinge', 'hinge')],
    );
    expect(setsOf(c, D2)).toEqual({ ex_hinge: 2 });
  });
  it('un groupe en avance à reste fractionnaire ne mange pas la série d’un autre', () => {
    // pull : 5×2÷7 = 1,43 dû, 2 déjà faites → en avance de 0,57 ; hinge : 1,43 dû → 2 ce soir.
    const c = combo(
      [
        { slot: 'pull', target: 5 },
        { slot: 'hinge', target: 5 },
      ],
      [leg('ex_pull', 'pull', [D1, D1]), leg('ex_hinge', 'hinge')],
    );
    expect(setsOf(c, D2)).toEqual({ ex_hinge: 2 });
  });
  it('le retard de la veille s’ajoute au quota : 13 par jour + 2 de la veille = 15', () => {
    // 91 séries sur 7 jours = 13 par jour, réparties sur 7 groupes de 13. Jour 2, 11 séries faites
    // le jour 1 (2 de moins que les 13 dus) : il en est dû 26 − 11 = 15.
    const slots = ['push', 'pull', 'squat', 'hinge', 'core', 'biceps', 'triceps'];
    const legs = slots.map((slot, i) => leg('ex_' + slot, slot, i < 4 ? [D1, D1] : [D1]));
    const c = combo(slots.map((slot) => ({ slot, target: 13 })), legs);
    // 4×2 + 3×1 = 11 faites hier. Chaque groupe doit 13×2/7 = 3,71 ce soir.
    const p = comboDayPlan(c, D2)!;
    expect(p.total).toBe(15);
    expect(p.groups.every((g) => g.need <= 5)).toBe(true);
  });
});

describe('le plan suit ce qui est fait (v1.420.0)', () => {
  const g = [{ slot: 'triceps', target: 14 }];
  it('une série sur un exo hors plan est listée, cochée, et fait fondre le reste', () => {
    // Jour 1 : part = 2 séries (1 sur a, 1 sur b). On fait 1 série sur c, hors plan.
    const c = combo(g, [leg('a', 'triceps'), leg('b', 'triceps'), leg('c', 'triceps', [D1])]);
    const p = comboDayPlan(c, D1)!;
    expect(p.total).toBe(2);
    expect(p.done).toBe(1);
    const row = (id: string) => p.items.find((i) => i.leg.exercise_id === id);
    expect(row('c')).toMatchObject({ sets: 1, done: 1 });
    // Il ne reste qu'UNE série à faire en tout sur a et b.
    const left = p.items.reduce((acc, i) => acc + (i.sets - i.done), 0);
    expect(left).toBe(1);
  });
  it('part du groupe atteinte avec des exos hors plan : plus rien à faire', () => {
    const c = combo(g, [leg('a', 'triceps'), leg('b', 'triceps'), leg('c', 'triceps', [D1, D1])]);
    const p = comboDayPlan(c, D1)!;
    expect(p.done).toBe(2);
    expect(p.items.reduce((acc, i) => acc + (i.sets - i.done), 0)).toBe(0);
    expect(p.items.map((i) => i.leg.exercise_id)).toEqual(['c']);
  });
  it('au-delà de sa part, un exo du plan garde ses séries faites', () => {
    const c = combo(g, [leg('a', 'triceps', [D1, D1]), leg('b', 'triceps')]);
    const p = comboDayPlan(c, D1)!;
    expect(p.items.find((i) => i.leg.exercise_id === 'a')).toMatchObject({ sets: 2, done: 2 });
    expect(p.items.find((i) => i.leg.exercise_id === 'b')).toBeUndefined();
  });
});

describe('les séries en plus réduisent le total du jour (v1.421.0)', () => {
  it('une série dans un groupe sans part aujourd’hui retire une série ailleurs', () => {
    // pecs en avance (7 séries faites la veille, objectif 14 sur 7 jours) : aucune part ; dos : 2 par jour.
    const base = (extra: string[]) =>
      combo(
        [
          { slot: 'triceps', target: 14 },
          { slot: 'biceps', target: 14 },
        ],
        [leg('t', 'triceps', [D1, D1, D1, D1, D1, D1, ...extra]), leg('b1', 'biceps'), leg('b2', 'biceps')],
      );
    const sans = comboDayPlan(base([]), D2)!;
    const avec = comboDayPlan(base([D2]), D2)!;
    expect(sans.total).toBe(4);
    expect(avec.total).toBe(3);
    expect(avec.items.some((i) => i.leg.exercise_id === 't')).toBe(false);
  });
  it('sans rien de plus, le total ne bouge pas', () => {
    const c = combo([{ slot: 'triceps', target: 14 }], [leg('a', 'triceps', [D2]), leg('b', 'triceps')]);
    expect(comboDayPlan(c, D2)!.total).toBe(4);
  });
});

// Signalé : « 15 séries à faire, 2 hors liste : la liste doit m'en reproposer 13 ».
describe('ce qu’il reste à faire', () => {
  const groups = [
    { slot: 'push', target: 35 },
    { slot: 'pull', target: 35 },
    { slot: 'squat', target: 35 },
    { slot: 'core', target: 7 },
  ];
  const make = (done: Record<string, string[]> = {}) =>
    combo(
      groups,
      [
        ...['push', 'pull', 'squat'].flatMap((s) =>
          [1, 2, 3, 4, 5, 6].map((n) => leg(`${s}${n}`, s, done[`${s}${n}`])),
        ),
        // Gainage en avance : sa part de la semaine est déjà faite, il n'a rien au programme du jour.
        leg('core1', 'core', [D1, D1, D1, ...(done.core1 ?? [])]),
      ],
    );
  const left = (c: ComboChallenge) =>
    comboDayPlan(c, D1 === D2 ? D1 : D2)!.items.reduce((a, i) => a + i.sets - i.done, 0);
  const before = make();
  const start = left(before);

  it('le reste annoncé est la somme de ce que la liste propose encore', () => {
    const p = comboDayPlan(before, D2)!;
    expect(p.remaining).toBe(start);
    expect(p.doneToday).toBe(0);
  });
  it.each([
    ['un exo non listé d’un groupe au programme', { push6: [D2, D2] }],
    ['un groupe sans part aujourd’hui', { core1: [D2, D2] }],
    ['au-delà de la part d’un exo', { push1: [D2, D2, D2] }, 3],
  ] as [string, Record<string, string[]>, number?][])('%s : chaque série retire une série', (_, done, n = 2) => {
    const c = make(done);
    const p = comboDayPlan(c, D2)!;
    expect(left(c)).toBe(start - n);
    expect(p.remaining).toBe(start - n);
    expect(p.doneToday).toBe(n);
  });
  it('tout couvert par des séries hors liste : la journée est dite bouclée, pas effacée', () => {
    const c = combo(
      [
        { slot: 'triceps', target: 7 },
        { slot: 'core', target: 7 },
      ],
      [leg('a', 'triceps'), leg('core1', 'core', [D1, D1, D1, D1, D1, D1, D2])],
    );
    const p = comboDayPlan(c, D2)!;
    expect(p.remaining).toBe(1);
    const fini = combo(
      [
        { slot: 'triceps', target: 7 },
        { slot: 'core', target: 14 },
      ],
      [leg('a', 'triceps', [D1]), leg('core1', 'core', [D1, D1, D1, D1, D2])],
    );
    expect(comboDayPlan(fini, D2)).toMatchObject({ remaining: 0, doneToday: 1 });
  });
});
