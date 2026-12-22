// 📅 Jours indisponibles d'un Défi 360 : reporter (le volume passe sur les autres jours) ou annuler
// (les objectifs baissent d'autant).
import { describe, expect, it } from 'vitest';
import { comboDayQuota, comboPace, comboSlices, type ComboChallenge, type ComboLeg } from '@/lib/combo';
import { comboDayPlan } from '@/lib/comboDayPlan';
import { comboDebrief } from '@/lib/comboDebrief';
import {
  activeDayCount,
  activeElapsed,
  applyOffDays,
  offDayBlocker,
  offDaysOf,
} from '@/lib/comboOffDays';

const D = (n: number) => `2099-01-0${n}`; // D(1) … D(7) : un défi de 7 jours
const leg = (id: string, slot: string, target = 0, dates: string[] = []): ComboLeg => ({
  slot,
  exercise_id: id,
  exercise_name: id,
  muscle_primary: 'dos',
  rep_weight: 1,
  target,
  count_mode: 'sets',
  rep_min: 8,
  rep_max: 12,
  sets: dates.map((date) => ({ date, reps: 10, weight: null })),
});
const group = (off: { date: string; mode: string }[] = [], extra: Record<string, unknown> = {}) =>
  ({
    id: 'c',
    name: 'Défi 360',
    start_date: D(1),
    duration_days: 7,
    status: 'active',
    config: { mode: 'group', groups: [{ slot: 'pull', target: 14 }, { slot: 'hinge', target: 7 }], off_days: off, ...extra },
    legs: [leg('a', 'pull'), leg('b', 'hinge')],
  }) as unknown as ComboChallenge;

describe('les jours déclarés', () => {
  it('doublons, dates hors défi et valeurs absurdes sont ignorés ; mode inconnu = reporter', () => {
    const c = group([
      { date: D(3), mode: 'skip' },
      { date: D(3), mode: 'spread' },
      { date: '2098-01-01', mode: 'skip' },
      { date: D(5), mode: 'nimporte' },
    ]);
    expect(offDaysOf(c)).toEqual([
      { date: D(3), mode: 'skip' },
      { date: D(5), mode: 'spread' },
    ]);
  });
  it('jours actifs = durée − jours déclarés, jamais moins de 1', () => {
    expect(activeDayCount(group())).toBe(7);
    expect(activeDayCount(group([{ date: D(3), mode: 'spread' }]))).toBe(6);
  });
  it('jours actifs écoulés : un jour indisponible passé ne compte pas', () => {
    const c = group([{ date: D(2), mode: 'spread' }]);
    expect(activeElapsed(c, D(1))).toBe(1);
    expect(activeElapsed(c, D(3))).toBe(2); // jour 1 et jour 3, pas le 2
    expect(activeElapsed(c, '2098-12-30')).toBe(0);
    expect(activeElapsed(c, '2099-02-01')).toBe(6); // jamais au-delà du total
  });
  it('refus : passé, déjà déclaré, hors défi, dernier jour actif, défi fini', () => {
    const c = group([{ date: D(5), mode: 'spread' }]);
    expect(offDayBlocker(c, D(2), D(3))).toMatch(/passé/);
    expect(offDayBlocker(c, D(5), D(3))).toMatch(/déjà/);
    expect(offDayBlocker(c, '2099-03-01', D(3))).toMatch(/pas dans/);
    expect(offDayBlocker(c, D(6), D(3))).toBeNull();
    expect(offDayBlocker({ ...c, status: 'done' } as ComboChallenge, D(6), D(3))).toMatch(/plus en cours/);
    const presque = group([1, 2, 3, 4, 5, 6].map((n) => ({ date: D(n), mode: 'spread' })));
    expect(offDayBlocker(presque, D(7), D(1))).toMatch(/au moins un jour/);
  });
});

describe('le rythme suit les jours actifs', () => {
  it('reporter : le jour 3 sur 6 jours actifs = 50 % attendu (43 % sans jour off)', () => {
    expect(comboPace(group(), D(3)).onTimePct).toBe(43);
    const p = comboPace(group([{ date: D(5), mode: 'spread' }]), D(3));
    expect(p.onTimePct).toBe(50);
    expect(p.days).toBe(6);
  });
  it('un jour indisponible DÉJÀ PASSÉ ne compte pas dans le rythme attendu', () => {
    // Jour 4 avec le jour 2 off : 3 jours actifs écoulés sur 6 = 50 % (et non 4 sur 6 = 67 %).
    expect(comboPace(group([{ date: D(2), mode: 'spread' }]), D(4)).onTimePct).toBe(50);
  });
  it('la barre compte un carré par jour actif', () => {
    expect(comboSlices(group()).length).toBe(7);
    expect(comboSlices(group([{ date: D(5), mode: 'spread' }])).length).toBe(6);
  });
  it('quota par exercice : le retard monte avec un jour de moins', () => {
    const exo = (off: { date: string; mode: string }[]) =>
      ({
        ...group(off),
        config: { off_days: off },
        legs: [leg('a', 'pull', 14)],
      }) as unknown as ComboChallenge;
    expect(comboDayQuota(exo([]), D(2))).toEqual({ a: 4 });
    expect(comboDayQuota(exo([{ date: D(5), mode: 'spread' }]), D(2))).toEqual({ a: 5 }); // 14×2/6 = 4,67
  });
});

describe('annuler : les objectifs baissent, retirer les remet', () => {
  it('par groupe : 6 jours sur 7 → 14 devient 12 et 7 devient 6', () => {
    const { config } = applyOffDays(group(), [{ date: D(5), mode: 'skip' }]);
    expect(config.groups).toEqual([{ slot: 'pull', target: 12 }, { slot: 'hinge', target: 6 }]);
    expect(config.base_targets?.groups).toEqual({ pull: 14, hinge: 7 });
  });
  it('reporter ne touche à aucun objectif et ne garde aucune copie', () => {
    const { config, legs } = applyOffDays(group(), [{ date: D(5), mode: 'spread' }]);
    expect(config.groups).toEqual([{ slot: 'pull', target: 14 }, { slot: 'hinge', target: 7 }]);
    expect(config.base_targets).toBeUndefined();
    expect(legs.map((l) => l.target)).toEqual([0, 0]);
  });
  it('retirer le jour annulé remet les objectifs d’origine, aussi après deux annulations', () => {
    const un = applyOffDays(group(), [{ date: D(5), mode: 'skip' }]);
    const apresUn = { ...group(), config: un.config, legs: un.legs } as ComboChallenge;
    const deux = applyOffDays(apresUn, [{ date: D(5), mode: 'skip' }, { date: D(6), mode: 'skip' }]);
    expect(deux.config.groups).toEqual([{ slot: 'pull', target: 10 }, { slot: 'hinge', target: 5 }]); // 14×5/7
    const apresDeux = { ...group(), config: deux.config, legs: deux.legs } as ComboChallenge;
    const rien = applyOffDays(apresDeux, []);
    expect(rien.config.groups).toEqual([{ slot: 'pull', target: 14 }, { slot: 'hinge', target: 7 }]);
    expect(rien.config.off_days).toBeUndefined();
    expect(rien.config.base_targets).toBeUndefined();
  });
  it('par exercice : la cible de chaque exo est réduite, jamais sous 1', () => {
    const c = { ...group(), config: {}, legs: [leg('a', 'pull', 14), leg('b', 'hinge', 1)] } as unknown as ComboChallenge;
    const { legs } = applyOffDays(c, [{ date: D(5), mode: 'skip' }]);
    expect(legs.map((l) => l.target)).toEqual([12, 1]);
  });
  it('un jour reporté et un jour annulé ensemble : seuls les annulés baissent les objectifs', () => {
    const { config } = applyOffDays(group(), [{ date: D(5), mode: 'skip' }, { date: D(6), mode: 'spread' }]);
    expect(config.groups![0]!.target).toBe(12);
    expect(activeDayCount({ ...group(), config } as ComboChallenge)).toBe(5);
  });
});

describe('Ma journée et le bilan', () => {
  it('aujourd’hui indisponible : aucun conseil', () => {
    expect(comboDayPlan(group([{ date: D(2), mode: 'spread' }]), D(2))).toBeNull();
    expect(comboDayPlan(group(), D(2))).not.toBeNull();
  });
  it('reporter augmente la part du jour (4,67 au lieu de 4 pour le groupe de 14)', () => {
    const sans = comboDayPlan(group(), D(2))!.groups.find((g) => g.slot === 'pull')!.need;
    const avec = comboDayPlan(group([{ date: D(5), mode: 'spread' }]), D(2))!.groups.find((g) => g.slot === 'pull')!.need;
    expect(sans).toBe(4);
    expect(avec).toBe(5);
  });
  it('annuler garde le même rythme par jour : la part du jour ne bouge pas', () => {
    const { config } = applyOffDays(group(), [{ date: D(5), mode: 'skip' }]);
    const c = { ...group(), config } as ComboChallenge;
    expect(comboDayPlan(c, D(2))!.groups.find((g) => g.slot === 'pull')!.need).toBe(4); // 12×2÷6
  });
  it('bilan : un jour indisponible compte comme minimum tenu', () => {
    const c = { ...group([{ date: D(2), mode: 'spread' }], { day_min: 3 }), legs: [leg('a', 'pull', 0, [D(1)]), leg('b', 'hinge')] } as ComboChallenge;
    const d = comboDebrief(c)!;
    expect(d.days.find((x) => x.date === D(2))!.metMin).toBe(true);
    expect(d.days.find((x) => x.date === D(3))!.metMin).toBe(false);
  });
});
