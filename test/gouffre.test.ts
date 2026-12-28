// 🕳️ Le Gouffre : chaque garantie du donjon des champions a son test, vu rouge par mutation.
import { describe, expect, it } from 'vitest';
import {
  GOUFFRE,
  GOUFFRE_LOOT,
  changeGouffreTeam,
  gouffreReturns,
  gouffreChest,
  gouffreChestId,
  gouffreFloorXp,
  gouffreForecast,
  gouffreFoe,
  gouffreReplay,
  gouffreStatus,
  gouffreStopAt,
  gouffreTeamBlocker,
  gouffreWear,
  refreshGouffre,
  settleGouffre,
  tickGouffre,
  withGouffre,
  type GouffreRun,
  type GouffreState,
} from '@/lib/gouffre';
import { HERO_UNIT_ID, refAdvGear, refChampionAdv, type EscortKit } from '@/lib/caravan';
import { SUPPLIES } from '@/lib/supplies';
import { advAvailable, advTotalXp, type Adventurer } from '@/lib/adventurers';
import {
  advanceWorld,
  createMap,
  haulPills,
  type ExpeditionMap,
  type ExpeditionMessage,
} from '@/lib/expedition';
import { landCrossing, startCrossing } from '@/lib/crossing';
import { archipelOn } from '@/lib/archipelago';
import { onIsland } from '@/lib/islandShape';
import { normalizeCharacterRow, type CharacterRow } from '@/lib/characterRow';
import { buildRiftStage, riftStageInputOf } from '@/lib/riftStage';
import { planPushes, type PushContext } from '@/lib/push';
import { TOWN } from '@/lib/islandShape';

const H = 3600_000;
const T0 = Date.UTC(2026, 11, 1, 8);
const LV = 30;
/** Panthéon et héros au-dessus des champions : l'XP a où aller. */
const CAPS = { pantheonLevel: 40, heroLevel: 40 };

/** Trois champions de référence, équipés, au niveau donné. */
function squad(tag: string, level = LV): { advs: Adventurer[]; kit: EscortKit } {
  const advs = [0, 1, 2].map((i) => ({
    ...refChampionAdv(level, i),
    id: `${tag}${i}`,
    gear: Object.fromEntries(
      ['weapon', 'armor', 'accessory', 'relic'].map((s) => [s, `${tag}_refGear${i}${s}`]),
    ),
  })) as Adventurer[];
  return {
    advs,
    kit: { advGear: refAdvGear(level).map((g) => ({ ...g, id: `${tag}_${g.id}` })) },
  };
}
const A = squad('a');
const B = squad('b', 26);
const KIT: EscortKit = { advGear: [...A.kit.advGear, ...B.kit.advGear] };
const ROSTER = [...A.advs, ...B.advs];

function openMap(seed = 42, island = 3, now = T0): ExpeditionMap {
  const m = createMap(seed, now, LV, 3, undefined, archipelOn(island));
  return tickGouffre(m, LV, KIT, { now, advs: ROSTER, hurtMs: 4 * H, ...CAPS }).map;
}
const runOf = (m: ExpeditionMap): GouffreRun => m.archipel!.gouffre!.run!;

interface World {
  map: ExpeditionMap;
  advs: Adventurer[];
  msgs: ExpeditionMessage[];
}
/** Un tick, avec l'aller-retour par la base (JSON, clés triées à l'envers comme jsonb). */
function tick(w: World, now: number, kit = KIT): World {
  const t = tickGouffre(w.map, LV, kit, { now, advs: w.advs, hurtMs: 4 * H, ...CAPS });
  return { map: viaDb(t.map), advs: viaDb(t.advs), msgs: [...w.msgs, ...t.messages] };
}
function viaDb<T>(v: T): T {
  return JSON.parse(
    JSON.stringify(v, (_k, x: unknown) =>
      x && typeof x === 'object' && !Array.isArray(x)
        ? Object.fromEntries(Object.entries(x).reverse())
        : x,
    ),
  ) as T;
}
function send(w: World, ids: string[], now: number, out: string[] = [], legMs = 2 * H): World {
  const s = tick(w, now);
  const add = ids.map((id) => ({ adv: s.advs.find((a) => a.id === id)!, legMs }));
  const c = changeGouffreTeam(runOf(s.map), s.advs, out, add, KIT, { now, ...CAPS });
  return { ...s, map: withGouffre(s.map, c.run), advs: c.advs };
}
const start = (seed?: number, island?: number): World => ({
  map: openMap(seed, island),
  advs: ROSTER,
  msgs: [],
});
const TEAM = ['a0', 'a1', 'a2'];

describe('🕳️ la descente', () => {
  it('un étage par heure de camp, à compter de l’arrivée', () => {
    let w = send(start(), TEAM, T0);
    w = tick(w, T0 + 2 * H + 59 * 60_000);
    expect(runOf(w.map).floor).toBe(0);
    w = tick(w, T0 + 3 * H);
    expect(runOf(w.map).floor).toBe(1);
    w = tick(w, T0 + 5 * H);
    expect(runOf(w.map).floor).toBe(3);
  });

  it('⚠️ régler deux fois ne change rien (mêmes références)', () => {
    let w = send(start(), TEAM, T0);
    w = tick(w, T0 + 9 * H);
    const again = tickGouffre(w.map, LV, KIT, {
      now: T0 + 9 * H,
      advs: w.advs,
      hurtMs: 4 * H,
      ...CAPS,
    });
    expect(again.map).toBe(w.map);
    expect(again.advs).toBe(w.advs);
    expect(again.messages).toEqual([]);
  });

  it('⚠️ une longue absence = des ticks chaque heure, renfort en route compris', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const w0 = send(send(start(seed), ['a0', 'a1'], T0), ['a2'], T0 + 3 * H, [], 1.2 * H);
      let steps = w0;
      for (let h = 3.5; h <= 60; h += 0.75) steps = tick(steps, T0 + h * H);
      steps = tick(steps, T0 + 60 * H);
      const once = tick(w0, T0 + 60 * H);
      expect(runOf(once.map).floor).toBeGreaterThan(5);
      expect(once.map.archipel!.gouffre).toEqual(steps.map.archipel!.gouffre);
      expect(once.advs).toEqual(steps.advs);
      expect(once.msgs.map((m) => m.id)).toEqual(steps.msgs.map((m) => m.id));
    }
  });

  it('l’équipe s’arrête sous le seuil, attend sans rien perdre, et le dit', () => {
    let w = tick(send(start(), TEAM, T0), T0 + 60 * H);
    const run = runOf(w.map);
    expect(gouffreStatus(run, T0 + 60 * H)).toBe('stopped');
    expect(run.attempt).toBe(0);
    expect(TEAM.some((id) => gouffreWear(run, id) < GOUFFRE.stopAt)).toBe(true);
    expect(w.advs.filter((a) => a.posted === run.id)).toHaveLength(3);
    w = tick(w, T0 + 90 * H);
    expect(runOf(w.map).floor).toBe(run.floor);
  });

  it('⚠️ l’attente d’une équipe arrêtée ne se rattrape pas en étages', () => {
    const w = tick(send(start(), TEAM, T0), T0 + 60 * H);
    const f = runOf(w.map).floor;
    // La relève part 60 h plus tard, arrive en 2 h : un étage une heure après, pas soixante.
    const r = send(w, ['b0', 'b1', 'b2'], T0 + 120 * H, TEAM);
    expect(runOf(tick(r, T0 + 122.9 * H).map).floor).toBe(f);
    expect(runOf(tick(r, T0 + 123 * H).map).floor).toBe(f + 1);
    // Un seul épuisé, rappelé sans remplaçant : les deux autres repartent de MAINTENANT.
    const run = { ...runOf(w.map), wear: { a0: 0.2, a1: 0.9, a2: 0.9 } };
    const left = send({ ...w, map: withGouffre(w.map, run) }, [], T0 + 120 * H, ['a0']);
    expect(runOf(tick(left, T0 + 120.9 * H).map).floor).toBe(f);
    expect(runOf(tick(left, T0 + 121 * H).map).floor).toBe(f + 1);
  });

  it('une tombée : infirmerie datée de l’étage, équipe libérée, étages gardés', () => {
    const w = send(start(), TEAM, T0);
    // Un étage 1 hors d'atteinte : on monte le niveau figé.
    const run = { ...runOf(w.map), level: 90, floor: 3 };
    const t = tick({ ...w, map: withGouffre(w.map, run) }, T0 + 50 * H);
    const after = runOf(t.map);
    expect(after.fell).toEqual({ floor: 4, at: T0 + 3 * H });
    expect(after.floor).toBe(3);
    expect(after.attempt).toBe(1);
    expect(after.team).toEqual([]);
    for (const id of TEAM) {
      const a = t.advs.find((x) => x.id === id)!;
      expect(a.posted).toBeUndefined();
      expect(a.busyUntil).toBe(T0 + 5 * H); // l'étage, puis le chemin du retour
      expect(gouffreWear(after, id)).toBe(0);
      expect(a.hurtUntil ?? 0).toBeLessThanOrEqual(T0 + 9 * H);
    }
    expect(t.advs.some((a) => a.hurtUntil === T0 + 9 * H)).toBe(true);
    // La relève efface la nouvelle de la chute : la fiche ne la redira pas à son rappel.
    expect(runOf(send(t, ['b0'], T0 + 51 * H).map).fell).toBeUndefined();
  });
});

describe('🩸 l’usure', () => {
  it('⚠️ un champion retiré ne revient pas frais, et les PV ne remontent jamais', () => {
    let w = tick(send(start(), TEAM, T0), T0 + 10 * H);
    const worn = gouffreWear(runOf(w.map), 'a0');
    expect(worn).toBeLessThan(1);
    w = send(w, [], T0 + 10 * H, ['a0']);
    expect(w.advs.find((a) => a.id === 'a0')!.posted).toBeUndefined();
    w = tick(w, T0 + 100 * H);
    expect(gouffreWear(runOf(w.map), 'a0')).toBe(worn);
    let prev = 1;
    let x = send(start(7), TEAM, T0);
    for (let h = 3; h < 40; h++) {
      x = tick(x, T0 + h * H);
      const now = gouffreWear(runOf(x.map), 'a0');
      expect(now).toBeLessThanOrEqual(prev);
      prev = now;
    }
  });

  it('un champion trop épuisé est refusé, avec sa raison ; le héros et le 4ᵉ aussi', () => {
    const w = tick(send(start(), TEAM, T0), T0 + 60 * H);
    const run = runOf(w.map);
    const spent = TEAM.find((id) => gouffreWear(run, id) < GOUFFRE.stopAt)!;
    const now = T0 + 60 * H;
    expect(gouffreTeamBlocker(run, TEAM, [spent], now)).toContain('épuisé');
    expect(gouffreTeamBlocker(run, TEAM, ['b0'], now)).toBeNull();
    expect(gouffreTeamBlocker(run, [], ['b0'], now)).toContain('3 champions');
    expect(gouffreTeamBlocker(run, TEAM, [HERO_UNIT_ID], now)).toContain('héros');
    expect(gouffreTeamBlocker(run, [], [], now)).toBeTruthy();
    expect(gouffreTeamBlocker(run, TEAM, ['b0'], run.expiresAt)).toContain('disparu');
  });

  it('⚠️ barrière et Second souffle ne se rechargent pas en relevant un déjà-venu', () => {
    const w = start();
    const camp = (id: string, extra: object): GouffreRun['team'][0] => ({
      ...changeGouffreTeam(
        runOf(w.map),
        ROSTER,
        [],
        [{ adv: ROSTER.find((a) => a.id === id)!, legMs: 0 }],
        KIT,
        { now: T0, ...CAPS },
      ).run.team[0]!,
      ...extra,
    });
    const tough = camp('a0', {});
    tough.unit = {
      ...tough.unit,
      combatant: { ...tough.unit.combatant, startShield: 0.5, lastStand: 0.3 },
    };
    const g = (run: GouffreRun): GouffreState => ({ n: 1, nextAt: 0, best: 0, run });
    const posted = ROSTER.map((a) =>
      a.id === 'a0' || a.id === 'a1' ? { ...a, posted: runOf(w.map).id } : a,
    );
    const step = (run: GouffreRun, now: number) =>
      settleGouffre(g(run), { now, advs: posted, hurtMs: 0, island: 3 }).g.run!;
    // Déjà venu (il porte une usure) et tout dépensé : l'étage suivant ne rend rien.
    const used = step(
      { ...runOf(w.map), team: [tough], wear: { a0: 0.9 }, shield: 0, stand: true },
      T0 + H,
    );
    expect(used.floor + used.attempt).toBe(1);
    expect(used.shield).toBe(0);
    expect(used.stand).toBe(true);
    // Un champion JAMAIS venu rejoint : la barrière repart (et s'entame).
    const fresh = step(
      { ...runOf(w.map), team: [tough, camp('a1', {})], wear: { a0: 0.9 }, shield: 0, stand: true },
      T0 + H,
    );
    expect(fresh.shield).toBeGreaterThan(0);
    expect(fresh.stand).toBeUndefined();
  });
});

describe('🗡️ l’instantané de l’équipe', () => {
  it('⚠️ changer d’équipement ne rejoue pas les étages déjà écoulés', () => {
    const w = send(start(), TEAM, T0);
    const naked = tick(w, T0 + 12 * H, { advGear: [] });
    const dressed = tick(w, T0 + 12 * H);
    expect(runOf(naked.map).wear).toEqual(runOf(dressed.map).wear);
    // … mais compte pour la suite.
    expect(runOf(naked.map).team[0]!.unit.combatant.pv).toBeLessThan(
      runOf(dressed.map).team[0]!.unit.combatant.pv,
    );
  });
  it('rien n’a changé : même référence, aucune écriture à vide', () => {
    const w = send(start(), TEAM, T0);
    const g = viaDb(w.map.archipel!.gouffre!);
    expect(refreshGouffre(g, w.advs, KIT)).toBe(g);
  });
});

describe('🎁 les coffres', () => {
  it('un tous les 5 étages, une seule fois, à id stable', () => {
    const w = tick(send(start(), TEAM, T0), T0 + 60 * H);
    const run = runOf(w.map);
    const want = Object.keys(GOUFFRE_LOOT)
      .map(Number)
      .filter((f) => f <= run.floor);
    expect(want.length).toBeGreaterThan(0);
    expect(w.msgs.map((m) => m.id)).toEqual(want.map((f) => gouffreChestId(run.id, f)));
    for (const m of w.msgs) {
      expect(m.chest).toBe(true);
      expect(m.claimed).toBe(false);
      expect(m.energy).toBe(0);
      expect(m.runes).toBeGreaterThan(0);
    }
    // ⚠️ La boîte purgée ne les fait pas revenir : c'est l'étage franchi qui fait foi.
    const r = tick(send({ ...w, msgs: [] }, ['b0', 'b1', 'b2'], T0 + 61 * H, TEAM), T0 + 64 * H);
    expect(runOf(r.map).floor).toBe(run.floor + 1);
    expect(r.msgs.every((m) => !want.some((f) => m.id === gouffreChestId(run.id, f)))).toBe(true);
  });
  it('tous les 5 étages ont leur lot, et le fond le meilleur', () => {
    expect(Object.keys(GOUFFRE_LOOT).map(Number)).toEqual([5, 10, 15, 20, 25, 30]);
    const runes = Object.values(GOUFFRE_LOOT).map((l) => l.runes);
    expect(Math.max(...runes)).toBe(runes.at(-1));
    // ⚠️ Jamais de pièce de champion (décision de l'utilisateur) : runes, Sel ou Sceau, or.
    const names = new Set(
      Object.keys(GOUFFRE_LOOT).flatMap((f) =>
        haulPills(gouffreChest({ id: 'g', level: LV }, Number(f), T0, 3)).map((p) => p.emoji),
      ),
    );
    expect([...names].sort()).toEqual(['🪙', '🪬', SUPPLIES.sel.emoji].sort());
  });
  it('🧂 le Sel là où des camps s’éteignent, un Sceau de brèche ailleurs', () => {
    const at15 = (island: number) => {
      const w = send(start(42, island), TEAM, T0);
      const map = withGouffre(w.map, { ...runOf(w.map), floor: 14, level: 1 });
      return tick({ ...w, map }, T0 + 3 * H).msgs[0]!.supplies;
    };
    expect(at15(3)).toEqual({ sel: 1 });
    expect(at15(1)).toEqual({ sceau: 1 });
  });
});

describe('🎓 l’XP des étages', () => {
  const per = gouffreFloorXp(LV, LV);
  const xpOf = (w: World, id: string) =>
    advTotalXp(w.advs.find((a) => a.id === id)!) - advTotalXp(ROSTER.find((a) => a.id === id)!);

  it('⚠️ comptée à chaque étage, versée à la SORTIE, à ceux qui étaient là', () => {
    let w = send(send(start(), ['a0', 'a1'], T0), ['a2'], T0 + 4 * H, [], 1.5 * H);
    w = tick(w, T0 + 6 * H);
    expect(runOf(w.map).floor).toBe(4);
    // Deux étages franchis avant l'arrivée du troisième : il n'apprend que des siens.
    expect(runOf(w.map).team.map((c) => c.xp)).toEqual([4 * per, 4 * per, per]);
    expect(xpOf(w, 'a0')).toBe(0);
    w = send(w, [], T0 + 6 * H, ['a0']);
    expect(xpOf(w, 'a0')).toBe(4 * per);
    expect(xpOf(w, 'a1')).toBe(0);
    // Resté une heure de plus, puis tout le monde rentre avec la disparition du Gouffre.
    const end = tick(w, runOf(w.map).expiresAt);
    expect(xpOf(end, 'a0')).toBe(4 * per);
    expect(xpOf(end, 'a1')).toBeGreaterThan(4 * per);
  });
  it('⚠️ une chute paie les étages franchis, pas celui où l’on tombe', () => {
    const w = tick(send(start(), TEAM, T0), T0 + 5 * H);
    const t = tick({ ...w, map: withGouffre(w.map, { ...runOf(w.map), level: 95 }) }, T0 + 6 * H);
    expect(runOf(t.map).fell).toBeDefined();
    expect(xpOf(t, 'a0')).toBe(3 * per);
  });
  it('⛵ le débarquement la verse aussi, sans chemin de retour', () => {
    const w = tick(send(start(42, 1), TEAM, T0), T0 + 5 * H);
    const map = startCrossing(w.map, 2, [], T0 + 5 * H);
    const { arriveAt } = map.crossing!;
    const t = tick({ ...w, map }, arriveAt + 30 * H);
    expect(runOf(t.map).team).toEqual([]);
    expect(xpOf(t, 'a0')).toBe(runOf(t.map).floor * gouffreFloorXp(runOf(t.map).level, LV));
    expect(t.advs.every((a) => a.posted === undefined && (a.busyUntil ?? 0) <= arriveAt)).toBe(
      true,
    );
  });
  it('bornée par le héros, et par la marge de portage pour une recrue', () => {
    expect(gouffreFloorXp(60, 10)).toBe(gouffreFloorXp(15, 15));
    const w = tick(send(start(), TEAM, T0), T0 + 8 * H);
    const c = changeGouffreTeam(runOf(w.map), w.advs, TEAM, [], KIT, {
      now: T0 + 8 * H,
      pantheonLevel: LV,
      heroLevel: LV,
    });
    expect(xpOf({ ...w, advs: c.advs }, 'a0')).toBeLessThan(6 * per);
  });
});

describe('⚖️ les bas niveaux', () => {
  it('⚠️ sous le niveau 9, trois équipes n’atteignent pas le fond', () => {
    for (const level of [1, 3, 5, 8]) {
      const teams = [1, 0.9, 0.8].map((p, i) =>
        squad('xyz'[i]!, Math.max(1, Math.round(level * p))),
      );
      const kit = { advGear: teams.flatMap((t) => t.kit.advGear) };
      const advs = teams.flatMap((t) => t.advs);
      for (let seed = 1; seed <= 8; seed++) {
        let w: World = {
          map: tickGouffre(createMap(seed, T0, level, 3, undefined, archipelOn(1)), level, kit, {
            now: T0,
            advs,
            hurtMs: 0,
            ...CAPS,
          }).map,
          advs,
          msgs: [],
        };
        const floors: number[] = [];
        teams.forEach((t, i) => {
          const run = runOf(w.map);
          const c = changeGouffreTeam(
            run,
            w.advs,
            run.team.map((x) => x.id),
            t.advs.map((adv) => ({ adv, legMs: 0 })),
            kit,
            { now: T0 + i * 60 * H, ...CAPS },
          );
          w = tick(
            { ...w, map: withGouffre(w.map, c.run), advs: c.advs },
            T0 + (i + 1) * 60 * H,
            kit,
          );
          floors.push(w.map.archipel!.gouffre!.run?.floor ?? GOUFFRE.floors);
        });
        // Seule 10 à 16, et chaque relève avance encore.
        expect(floors[0]).toBeGreaterThanOrEqual(10);
        expect(floors[0]).toBeLessThanOrEqual(16);
        expect(floors[1]).toBeGreaterThan(floors[0]!);
        expect(floors[2]).toBeGreaterThan(floors[1]!);
        expect(floors[2]).toBeLessThan(GOUFFRE.floors);
      }
    }
  });
});

describe('⏳ de passage', () => {
  it('⚠️ à la disparition tout le monde rentre, blessé par rien', () => {
    const w = send(start(), TEAM, T0);
    const run = runOf(w.map);
    const t = tick(w, run.expiresAt + 30 * H);
    expect(t.map.archipel!.gouffre!.run).toBeUndefined();
    expect(t.map.archipel!.gouffre!.best).toBeGreaterThan(0);
    for (const a of t.advs) expect(a.posted).toBeUndefined();
    expect(t.advs.every((a) => advAvailable(a, run.expiresAt + 30 * H))).toBe(true);
  });
  it('⚠️ au rappel aussi ; un champion encore en route fait demi-tour', () => {
    const w = send(start(), TEAM, T0, [], 4 * H);
    const r = send(w, [], T0 + H, TEAM);
    expect(runOf(r.map).team).toEqual([]);
    const a = r.advs.find((x) => x.id === 'a0')!;
    expect(a.posted).toBeUndefined();
    expect(a.busyUntil).toBe(T0 + 2 * H); // 1 h de marche, 1 h de retour
  });
  it('le fond atteint : dernier coffre, retour, et pas de Gouffre plus tôt pour autant', () => {
    const w = send(start(), TEAM, T0);
    const run = { ...runOf(w.map), floor: 29, level: 1 };
    const t = tick({ ...w, map: withGouffre(w.map, run) }, T0 + 4 * H);
    const g = t.map.archipel!.gouffre!;
    expect(t.msgs.map((m) => m.id)).toEqual([gouffreChestId(run.id, 30)]);
    expect(g.run).toBeUndefined();
    expect(g.best).toBe(30);
    expect(t.advs.every((a) => a.posted === undefined)).toBe(true);
    expect(g.nextAt).toBeGreaterThanOrEqual(run.expiresAt + GOUFFRE.gapMinMs);
    expect(g.nextAt).toBeLessThanOrEqual(run.expiresAt + GOUFFRE.gapMaxMs);
  });
  it('le suivant vient à son heure, d’une autre faction, de zéro ; un manqué est sauté', () => {
    for (let seed = 1; seed < 12; seed++) {
      const w = start(seed);
      const first = runOf(w.map);
      const gone = tick(w, first.expiresAt);
      const { nextAt } = gone.map.archipel!.gouffre!;
      expect(tick(gone, nextAt - 1).map.archipel!.gouffre!.run).toBeUndefined();
      const next = runOf(tick(gone, nextAt).map);
      expect(next.faction).not.toBe(first.faction);
      expect(next.id).not.toBe(first.id);
      expect([next.floor, next.spawnedAt, next.wear]).toEqual([0, nextAt, {}]);
      const late = tick(gone, nextAt + 40 * 24 * H).map.archipel!.gouffre!;
      expect(late.n).toBeGreaterThan(2);
      if (late.run) expect(late.run.expiresAt).toBeGreaterThan(nextAt + 40 * 24 * H);
    }
  });
  it('attend d’avoir de quoi envoyer une équipe', () => {
    const m = createMap(42, T0, LV, 3, undefined, archipelOn(1));
    const t = tickGouffre(m, LV, KIT, { now: T0, advs: ROSTER.slice(0, 2), hurtMs: 0, ...CAPS });
    expect(t.map).toBe(m);
  });
  it('niveau figé à l’apparition', () => {
    const w = start();
    const later = tickGouffre(w.map, 90, KIT, { now: T0 + H, advs: ROSTER, hurtMs: 0, ...CAPS });
    expect(runOf(later.map).level).toBe(runOf(w.map).level);
  });
});

describe('👻 aucun champion oublié', () => {
  it('⚠️ un champion « posé » au Gouffre sans y être est libéré', () => {
    const w = start();
    const id = runOf(w.map).id;
    const advs = ROSTER.map((a) => (a.id === 'a0' ? { ...a, posted: id } : a));
    expect(tick({ ...w, advs }, T0 + H).advs[0]!.posted).toBeUndefined();
    // Un poste de la carte, lui, n'est pas touché.
    const held = ROSTER.map((a) => (a.id === 'a0' ? { ...a, posted: 'ctl_mine' } : a));
    expect(tick({ ...w, advs: held }, T0 + H).advs[0]!.posted).toBe('ctl_mine');
  });
  it('un campeur parti du vivier quitte l’équipe', () => {
    const w = send(start(), TEAM, T0);
    const t = tick({ ...w, advs: w.advs.filter((a) => a.id !== 'a1') }, T0 + H);
    expect(runOf(t.map).team.map((c) => c.id)).toEqual(['a0', 'a2']);
  });
  it('un campeur n’est disponible nulle part ailleurs', () => {
    const w = tick(send(start(), TEAM, T0), T0 + 5 * H);
    expect(advAvailable(w.advs.find((a) => a.id === 'a0')!, T0 + 5 * H)).toBe(false);
  });
});

describe('🗺️ sur la carte', () => {
  it('⚠️ survit au tick de la carte et à la relecture de la ligne', () => {
    const w = tick(send(start(), TEAM, T0), T0 + 6 * H);
    const g = w.map.archipel!.gouffre;
    expect(advanceWorld(w.map, T0 + 7 * H, LV, 3).archipel!.gouffre).toEqual(g);
    const { row } = normalizeCharacterRow({
      expedition_map: w.map,
      adventurers: w.advs,
    } as unknown as CharacterRow);
    expect(row.expedition_map!.archipel!.gouffre).toEqual(g);
  });
  it('⚠️ les tirages de la carte ne bougent pas, et il n’est pas un lieu (hors planificateur)', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const bare = createMap(seed, T0, LV, 3, undefined, archipelOn(3));
      const withG = tickGouffre(bare, LV, KIT, { now: T0, advs: ROSTER, hurtMs: 0, ...CAPS }).map;
      expect(withG.pois).toBe(bare.pois);
      let a = bare;
      let b = withG;
      for (let h = 1; h <= 48; h++) {
        a = advanceWorld(a, T0 + h * H, LV, 3);
        b = advanceWorld(b, T0 + h * H, LV, 3);
      }
      // Même suite d'apparitions. (Seule la PLACE d'un lieu tiré sur le Gouffre s'écarte.)
      expect(b.spawnCount).toBe(a.spawnCount);
      expect(b.pois.map((p) => [p.id, p.type])).toEqual(a.pois.map((p) => [p.id, p.type]));
    }
  });
  it('se pose sur la terre ferme', () => {
    for (let seed = 1; seed <= 20; seed++)
      for (const isl of [1, 2, 3, 4, 5]) {
        const r = runOf(openMap(seed, isl));
        expect(onIsland(isl, r.x, r.y)).toBe(true);
      }
  });
  it('⛵ change d’île avec le joueur : étages, usure et record gardés, équipe rentrée', () => {
    const w0 = tick(send(start(42, 1), TEAM, T0), T0 + 8 * H);
    const before = runOf(w0.map);
    expect(before.floor).toBeGreaterThan(0);
    const sail = { ...startCrossing(w0.map, 2, [], T0 + 8 * H) } as ExpeditionMap;
    const { map } = landCrossing(sail, sail.crossing!.arriveAt, LV, null);
    const g = map.archipel!.gouffre!;
    expect(map.archipel!.island).toBe(2);
    expect(map.islands!['1']!.archipel!.gouffre).toBeUndefined();
    expect(g.run).toMatchObject({
      id: before.id,
      floor: before.floor,
      wear: before.wear,
      team: [],
    });
    expect(g.best).toBe(before.floor);
    expect(onIsland(2, g.run!.x, g.run!.y)).toBe(true);
    // Les campeurs débarquent avec le héros : aucun fantôme.
    const t = tick({ ...w0, map }, sail.crossing!.arriveAt);
    expect(t.advs.every((a) => a.posted === undefined)).toBe(true);
  });
});

describe('🔔 ce qui s’annonce', () => {
  const kinds = (map: ExpeditionMap, now: number, muted: string[] = []) =>
    planPushes(
      {
        base: null,
        expedition: null,
        parties: [],
        controls: [],
        armies: [],
        condition: null,
        plunder: null,
        gouffre: gouffreForecast(map),
      } as unknown as PushContext,
      now,
      muted,
    );
  it('⚠️ l’heure de l’arrêt annoncée est celle où l’équipe s’arrêtera', () => {
    for (const seed of [1, 2, 3, 4]) {
      const w = send(start(seed), TEAM, T0);
      const at = gouffreStopAt(runOf(w.map))!;
      expect(gouffreStatus(runOf(tick(w, at - 1).map), at - 1)).toBe('marching');
      expect(gouffreStatus(runOf(tick(w, at).map), at)).not.toBe('marching');
      const plan = kinds(w.map, T0).find((p) => p.kind === 'gouffre_stop')!;
      expect(plan.sendAt).toBe(at);
      expect(`${plan.title} ${plan.body}`).not.toMatch(/tomb|bless|fatigu/);
    }
  });
  it('le suivant et la fin prochaine ; rien d’un arrêt déjà passé ; réglable', () => {
    const w = start();
    const run = runOf(w.map);
    const p = kinds(w.map, T0);
    expect(p.map((x) => x.kind)).toEqual(['gouffre_new', 'gouffre_end']);
    expect(p[1]!.sendAt).toBe(run.expiresAt - 24 * H);
    const gone = tick(w, run.expiresAt).map;
    expect(p[0]!.sendAt).toBe(gone.archipel!.gouffre!.nextAt);
    // La même clé avant et après la disparition : jamais annoncé deux fois.
    expect(kinds(gone, run.expiresAt)[0]!.dedupe).toBe(p[0]!.dedupe);
    expect(kinds(w.map, T0, ['gouffre_new', 'gouffre_end'])).toEqual([]);
  });
});

describe('🎬 le rejeu du gardien', () => {
  it('montre le gardien réellement combattu, avec les PV d’entrée', () => {
    const w = tick(send(start(), TEAM, T0), T0 + 7 * H);
    const run = runOf(w.map);
    const party = gouffreReplay(run)!;
    const stage = buildRiftStage(riftStageInputOf(party)!, 1);
    expect(stage.foes).toHaveLength(1);
    expect(stage.foes[0]!.name).toBe(gouffreFoe(run, 5).name);
    expect(stage.beats.at(-1)!.pvBefore).toBe(run.duel!.startPv);
    expect(run.duel!.startPv).toBeLessThan(run.duel!.maxPv);
    expect(stage.cleared).toBe(true);
  });
});

/** Quatre équipes (100, 90, 80, 70 %) qui se relaient : l'étage atteint après la 1ʳᵉ et la 4ᵉ,
 *  graine par graine. */
function fourTeams(level: number, seeds: number) {
  const teams = [1, 0.9, 0.8, 0.7].map((p, i) => squad('mnop'[i]!, Math.round(level * p)));
  const kit = { advGear: teams.flatMap((t) => t.kit.advGear) };
  const advs = teams.flatMap((t) => t.advs);
  const caps = { pantheonLevel: 100, heroLevel: 100 };
  const first: number[] = [];
  const last: number[] = [];
  for (let seed = 1; seed <= seeds; seed++) {
    let map = tickGouffre(createMap(seed, T0, level, 3, undefined, archipelOn(5)), level, kit, {
      now: T0,
      advs,
      hurtMs: 0,
      ...caps,
    }).map;
    // ⚠️ Une île plafonne le niveau : la mesure ne vaudrait pas pour le niveau annoncé.
    expect(runOf(map).level).toBe(level);
    let crew = advs;
    let floor = 0;
    teams.forEach((t, i) => {
      const run = map.archipel!.gouffre!.run;
      if (run) {
        const c = changeGouffreTeam(
          run,
          crew,
          run.team.map((x) => x.id),
          t.advs.map((adv) => ({ adv, legMs: 0 })),
          kit,
          { now: T0 + i * 55 * H, ...caps },
        );
        const k = tickGouffre(withGouffre(map, c.run), level, kit, {
          now: T0 + (i + 1) * 55 * H,
          advs: c.advs,
          hurtMs: 0,
          ...caps,
        });
        map = k.map;
        crew = k.advs;
        floor = map.archipel!.gouffre!.run?.floor ?? GOUFFRE.floors;
      }
      if (i === 0) first.push(floor);
    });
    last.push(floor);
  }
  const median = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]!;
  return {
    bottom: last.filter((f) => f >= GOUFFRE.floors).length,
    first: median(first),
    last: median(last),
  };
}

describe('⚖️ les niveaux moyens', () => {
  it('⚠️ au niveau 20, quatre équipes ne touchent pas le fond à coup sûr', () => {
    expect(fourTeams(20, 12).bottom).toBeLessThanOrEqual(3);
  }, 120_000);
});

describe('⚖️ les hauts niveaux', () => {
  it('⚠️ au-dessus de 31, le fond reste rare sans que le Gouffre devienne un mur', () => {
    for (const level of [31, 60]) {
      const r = fourTeams(level, 40);
      expect(r.bottom).toBeLessThanOrEqual(3);
      expect(r.first).toBeGreaterThanOrEqual(11);
      expect(r.first).toBeLessThanOrEqual(16);
      expect(r.last).toBeGreaterThanOrEqual(20);
      expect(r.last).toBeLessThanOrEqual(26);
    }
  }, 120_000);
});

// Signalé : « j'ai rappelé les 3, je ne les vois pas rentrer ».
describe('🏠 le retour se dessine', () => {
  const recall = (now: number, legMs = 2 * H) => {
    const w = tick(send(start(), TEAM, T0, [], legMs), now);
    const c = changeGouffreTeam(runOf(w.map), w.advs, TEAM, [], KIT, { now, ...CAPS });
    return { run: runOf(w.map), advs: c.advs, map: withGouffre(w.map, c.run, c.back) };
  };
  it('un rappel depuis le camp laisse un trajet jusqu’à l’heure de retour', () => {
    const now = T0 + 6 * H;
    const r = recall(now);
    const g = viaDb(r.map.archipel!.gouffre!);
    expect(gouffreReturns(g, now)).toEqual([
      { sentAt: now, returnAt: now + 2 * H, members: TEAM, x: r.run.x, y: r.run.y },
    ]);
    expect(r.advs.find((a) => a.id === 'a0')!.busyUntil).toBe(now + 2 * H);
    expect(gouffreReturns(g, now + 2 * H)).toEqual([]);
  });
  it('rappelés en chemin, ils repartent d’où ils étaient', () => {
    const now = T0 + H;
    const r = recall(now);
    const [back] = gouffreReturns(r.map.archipel!.gouffre!, now);
    expect(back!.returnAt).toBe(now + H);
    expect(back!.x).toBeCloseTo((TOWN + r.run.x) / 2);
    expect(back!.y).toBeCloseTo((TOWN + r.run.y) / 2);
  });
  it('une disparition du Gouffre laisse aussi le retour visible', () => {
    const w0 = send(start(), TEAM, T0);
    const end = runOf(w0.map).expiresAt;
    const g = tick(w0, end + 60_000).map.archipel!.gouffre!;
    const members = gouffreReturns(g, end + 60_000).flatMap((b) => b.members);
    expect(members.length).toBeGreaterThan(0);
  });
});
