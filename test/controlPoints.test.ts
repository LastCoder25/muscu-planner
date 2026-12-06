// 🏰 Les points de contrôle (2026-09-27) : fixes, pris en groupe, tenus, repris par l'ennemi.
import { describe, expect, it } from 'vitest';
import {
  CONTROL,
  captureControl,
  collectControl,
  controlIdOf,
  controlStock,
  dueRetakes,
  ensureControls,
  heldControls,
  holdControl,
  loseControl,
  withLastAttack,
  markAssault,
  retakeCalmMs,
  CITADEL,
  retakeForce,
  controlTravelMult,
  controlDetectBoost,
  gardenStock,
  trainingCapLevel,
  trainingRoom,
  trainingStock,
  seatsOf,
  controlGoldPerHour,
  tierYieldMult,
  tripOriginPoi,
} from '@/lib/controlPoints';
import { advAscensionReady, advXpToNext, grantAdvXp } from '@/lib/adventurers';
import { rankStartLevel } from '@/lib/characterRank';
import {
  EXPE,
  createMap,
  advanceWorld,
  revealRadius,
  recordDeparture,
  recentDepartures,
  isClaimable,
  type ExpeditionMessage,
} from '@/lib/expedition';
import { poiOffers, refAdvGear, refChampionAdv, escortGear, roadUnits } from '@/lib/caravan';
import { partyCapFor, partySendBlocker, partyHeroBlocker } from '@/lib/party';
import { advUnavailableReason, type Adventurer } from '@/lib/adventurers';
import { CONTROL_WARN_MS, planPushes } from '@/lib/push';
import { fuseUnits } from '@/lib/skirmish';
import { campFoe } from '@/lib/camp';
import { simulateCombat } from '@/lib/combat';
import { SORTIE_EVENTS, sortieThreshold } from '@/lib/sortieClock';

const H = 3600_000;
const D = 24 * H;
const ID = controlIdOf('mine');
const mapAt = (seed: number, L = 30) => ensureControls(createMap(seed, 0, L, 1), 0, L, 100);
const ctl = (m: ReturnType<typeof mapAt>) => m.pois.find((p) => p.id === ID)!;

describe('🏰 un point de contrôle est FIXE', () => {
  it('pose une mine, toujours au même endroit pour une carte donnée', () => {
    const a = ctl(mapAt(42));
    const b = ctl(ensureControls(createMap(42, 5 * H, 80, 30), 5 * H, 80));
    expect(a.type).toBe('control');
    expect(a.control!.owner).toBe('enemy');
    expect({ x: a.x, y: a.y }).toEqual({ x: b.x, y: b.y });
    // Visible dès le départ, sans Avant-poste.
    expect(Math.hypot(a.x - EXPE.town.x, a.y - EXPE.town.y)).toBeLessThanOrEqual(revealRadius(1));
  });
  it('ne se double pas, et la carte ne change pas quand rien ne manque', () => {
    const m = mapAt(7);
    expect(ensureControls(m, H, 30)).toBe(m);
    expect(
      m.pois.filter((p) => p.type === 'control' && p.control?.kind !== 'citadel'),
    ).toHaveLength(CONTROL.kinds.length);
  });
  it('survit au monde qui avance (hors quota, jamais expiré)', () => {
    let m = mapAt(9);
    for (let t = H; t <= 20 * 24 * H; t += 6 * H) m = advanceWorld(m, t, 30, 1);
    expect(m.pois.some((p) => p.id === ID)).toBe(true);
  });
  it('son rang est TIRÉ, pas lié à la distance : il varie d’une carte à l’autre', () => {
    const lv = new Set<number>();
    for (let s = 1; s <= 40; s++) lv.add(ctl(mapAt(s * 131, 60)).level);
    expect(lv.size).toBeGreaterThan(5);
  });
});

describe('🏰 les quatre points', () => {
  it('mine, camp d’entraînement, jardin, tour : un de chaque, bien écartés, tous visibles', () => {
    for (let s = 1; s <= 20; s++) {
      const pts = mapAt(s * 977).pois.filter((p) => p.control && p.control.kind !== 'citadel');
      expect(pts.map((p) => p.control!.kind).sort()).toEqual([...CONTROL.kinds].sort());
      for (const p of pts)
        expect(Math.hypot(p.x - EXPE.town.x, p.y - EXPE.town.y)).toBeLessThanOrEqual(
          revealRadius(1),
        );
      for (let i = 0; i < pts.length; i++)
        for (let j = i + 1; j < pts.length; j++)
          expect(Math.hypot(pts[i]!.x - pts[j]!.x, pts[i]!.y - pts[j]!.y)).toBeGreaterThan(
            EXPE.minDistPoi,
          );
    }
  });
  const held = (kind: string, garrison = ['a0', 'a1', 'a2']) => {
    const m = mapAt(11);
    const id = `ctl_${kind}`;
    const t = captureControl(m, id, garrison, 0, 7);
    const p = t.pois.find((x) => x.id === id)!;
    return { map: t, id, p: { ...p, control: { ...p.control!, attackAt: 9e15 } } };
  };
  it('🎯 le camp plafonne au ★5 du rang juste sous le héros (rien pour un héros Bronze)', () => {
    expect(trainingCapLevel(5)).toBe(0);
    expect(trainingCapLevel(25)).toBe(rankStartLevel(2) - 1);
    const adv = { ...refChampionAdv(30, 0), id: 'a0', level: rankStartLevel(2) - 3, xp: 0 };
    const room = trainingRoom(adv, 25, 100);
    expect(room).toBe(advXpToNext(adv.level) + advXpToNext(adv.level + 1));
    expect(trainingRoom({ ...adv, level: rankStartLevel(2) - 1 }, 25, 100)).toBe(0);
    expect(trainingRoom(adv, 5, 100)).toBe(0);
    // Le Panthéon borne aussi.
    expect(trainingRoom(adv, 25, adv.level)).toBe(0);
  });
  it('🎯 bloqué par son ascension, le camp laisse REMPLIR son ★5 — et pas une goutte de plus', () => {
    const adv = { ...refChampionAdv(9, 0), id: 'a1', level: 9, xp: 0, ascended: 0 };
    const room = trainingRoom(adv, 25, 100);
    expect(room).toBe(advXpToNext(9) + advXpToNext(10));
    expect(advAscensionReady(grantAdvXp(adv, room, 100))).toBe(true);
    expect(advAscensionReady(grantAdvXp(adv, room - 1, 100))).toBe(false);
  });
  it('🎯 l’XP du camp s’accumule par champion, sans plafond de temps', () => {
    const { p } = held('training');
    expect(trainingStock(p, 6 * H, 30)).toBeGreaterThan(0);
    expect(trainingStock(p, 40 * H, 30)).toBeGreaterThan(trainingStock(p, 24 * H, 30));
  });
  it('🌿 le jardin cueille 2 consommables par jour à un jardinier, plus vite à plusieurs', () => {
    expect(gardenStock(held('garden', ['a0']).p, 24 * H)).toBe(2);
    // Trois jardiniers : 1 / 0,5 = ×2 ; cinq : 1,3 / 0,5 = ×2,6 (`garrisonShare`).
    expect(gardenStock(held('garden').p, 24 * H)).toBe(4);
    expect(gardenStock(held('garden', ['a0', 'a1', 'a2', 'a3', 'a4']).p, 24 * H)).toBe(5);
  });
  it('🌿 cueillir garde la fraction d’un consommable en cours', () => {
    const { map, id } = held('garden', ['a0']);
    const c = collectControl(map, id, 15 * H, 30);
    expect(Object.values(c.supplies).reduce((s, n) => s + (n ?? 0), 0)).toBe(1);
    const cc = c.map.pois.find((x) => x.id === id)!.control!;
    expect(cc.collectedAt).toBe(15 * H);
    expect(cc.banked).toBeCloseTo(0.25, 5);
  });
});

describe('🏰 prise, production, reprise', () => {
  const taken = () => captureControl(mapAt(3), ID, ['a0', 'a1', 'a2', 'a3', 'a4', 'a5'], 0, 7);
  it('pris : la garnison (5 au plus à la mine) y reste, une attaque est tirée au rythme calme', () => {
    const p = ctl(taken());
    expect(p.control!.owner).toBe('player');
    expect(p.control!.garrison).toEqual(['a0', 'a1', 'a2', 'a3', 'a4']);
    const calmLo = CONTROL.retakeMaxMs * (1 - CONTROL.retakeJitter);
    expect(p.control!.attackAt).toBeGreaterThanOrEqual(calmLo);
    expect(p.control!.attackAt).toBeLessThanOrEqual(CONTROL.retakeMaxMs);
    // Son horloge de sorties part de la prise.
    expect(p.control!.sorties).toEqual({ from: 0, charge: 0, fired: 0, last: 0 });
  });
  it('le délai calme : de 2 j 6 h à 3 j, tiré (jamais un rendez-vous fixe), × le facteur du point', () => {
    const at = (hidden = false) =>
      Array.from({ length: 300 }, (_, i) =>
        retakeCalmMs(ID, i * 977, hidden ? CITADEL.hiddenSlow : 1),
      );
    const d = at();
    expect(Math.min(...d)).toBeGreaterThanOrEqual(CONTROL.retakeMaxMs * (1 - CONTROL.retakeJitter));
    expect(Math.max(...d)).toBeLessThanOrEqual(CONTROL.retakeMaxMs);
    expect(new Set(d.map((x) => Math.round(x / H))).size).toBeGreaterThan(5);
    // 🌫️ Citadelle cachée : exactement le double.
    at(true).forEach((x, i) =>
      expect(Math.abs(x - d[i]! * CITADEL.hiddenSlow)).toBeLessThanOrEqual(2),
    );
  });
  it('🗺️ tes sorties rapprochent la reprise (v1.67.0) : à la N-ième, l’armée sort et attend 1 à 3 h', () => {
    const m = taken();
    const calm = ctl(m).control!.attackAt!;
    const k = sortieThreshold(m.seed, 'retake', 0, 1, ID);
    expect(k).toBeGreaterThanOrEqual(SORTIE_EVENTS.retake.min);
    expect(k).toBeLessThanOrEqual(SORTIE_EVENTS.retake.max);
    const dep = Array.from({ length: k }, (_, i) => D + (i + 1) * H);
    const t = dep[k - 1]!;
    // Une sortie de moins : la charge monte, rien ne part.
    const short = ensureControls({ ...m, departures: dep.slice(0, -1) }, t, 30, 100);
    expect(ctl(short).control!.sorties).toMatchObject({ charge: k - 1, fired: 0 });
    void calm;
    const x = ensureControls({ ...m, departures: dep }, t, 30, 100);
    const a = ctl(x).control!.attackAt!;
    // (un raid de citadelle peut tomber plus tôt encore : jamais plus tard)
    expect(a).toBeLessThanOrEqual(t + 3 * H);
    expect(ctl(x).control!.sorties).toMatchObject({ charge: 0, fired: 1, last: t });
    // Sans citadelle découverte, l'attente seule décide : 1 à 3 h.
    const own = ctl(x).control!.attackAt!;
    if (own > t) expect(own).toBeGreaterThanOrEqual(t + H);
  });
  it('🗺️ jamais à moins d’un jour de la prise, ni plus d’une fois par jour', () => {
    const m = taken();
    const calm = ctl(m).control!.attackAt!;
    // Vingt sorties dans les 20 premières heures : trop tôt, la reprise reste calme.
    void calm;
    const early = Array.from({ length: 20 }, (_, i) => (i + 1) * H - 1);
    expect(
      ctl(ensureControls({ ...m, departures: early }, 20 * H, 30, 100)).control!.sorties!.fired,
    ).toBe(0);
    // Sortir sans cesse : au plus un rapprochement par jour.
    let x = m;
    const fires: number[] = [];
    for (let t = H; t < 3 * D; t += H) {
      x = ensureControls({ ...x, departures: [...(x.departures ?? []), t] }, t, 30, 100);
      const last = ctl(x).control!.sorties?.last;
      if (last !== undefined && last > 0 && !fires.includes(last)) fires.push(last);
      if (ctl(x).control!.attackAt! <= t) break;
    }
    for (let i = 1; i < fires.length; i++)
      expect(fires[i]! - fires[i - 1]!).toBeGreaterThanOrEqual(SORTIE_EVENTS.retake.minGapMs);
  });
  it('🗺️ qui ne sort pas garde la reprise calme', () => {
    const m = taken();
    const calm = ctl(m).control!.attackAt;
    const x = ensureControls(m, 2 * D, 30, 100);
    expect(ctl(x).control!.attackAt).toBe(calm);
    expect(ctl(x).control!.sorties!.fired).toBe(0);
  });
  it('🗺️ les départs survivent à l’avancée du monde, et ne comptent qu’à l’arrivée', () => {
    let x = mapAt(3);
    for (let i = 0; i < 80; i++) x = recordDeparture(x, 10 * D + i * H);
    // Au-delà de 7 jours, les départs s'oublient ; ceux encore EN ROUTE (datés de leur
    // arrivée, dans le futur) sont gardés.
    const kept = advanceWorld(x, 12 * D, 30, 3).departures ?? [];
    expect(kept.length).toBe(x.departures!.filter((t) => t > 12 * D - 7 * D).length);
    expect(kept.some((t) => t > 12 * D)).toBe(true);
    expect(recentDepartures({ departures: kept }, 12 * D).every((t) => t <= 12 * D)).toBe(true);
  });
  it('produit de l’or, sans plafond de temps, arrêté à l’attaque, plus avec plus de monde', () => {
    const m = captureControl(mapAt(3), ID, ['a0', 'a1', 'a2'], 0, 7);
    const p = { ...ctl(m), control: { ...ctl(m).control!, attackAt: 9e15 } };
    expect(controlStock(p, 0, 30)).toBe(0);
    const s6 = controlStock(p, 6 * H, 30);
    expect(s6).toBeGreaterThan(0);
    // Sans plafond (2026-09-29) : 72 h rendent 72 h de production — chaque jour à SON cran
    // (🏅 +1 par 24 h tenues, 2026-09-30).
    const perH = controlGoldPerHour(p, 3, 30);
    const days = 24 * (tierYieldMult(0) + tierYieldMult(1) + tierYieldMult(2));
    expect(Math.abs(controlStock(p, 72 * H, 30) - perH * days)).toBeLessThanOrEqual(1);
    const solo = { ...p, control: { ...p.control, garrison: ['a0'] } };
    expect(controlStock(solo, 6 * H, 30)).toBeLessThan(s6);
    // Jusqu'à 5 : chaque présent de plus rapporte, toujours moins que le précédent.
    const gold = (n: number) =>
      controlStock(
        { ...p, control: { ...p.control, garrison: ['a0', 'a1', 'a2', 'a3', 'a4'].slice(0, n) } },
        6 * H,
        30,
      );
    for (let n = 1; n <= 5; n++) expect(gold(n)).toBeGreaterThan(gold(n - 1));
    for (let n = 2; n <= 5; n++)
      // (+1 : l'or est arrondi à l'unité)
      expect(gold(n) - gold(n - 1)).toBeLessThanOrEqual(gold(n - 1) - gold(Math.max(0, n - 2)) + 1);
    const cut = { ...p, control: { ...p.control, attackAt: 3 * H } };
    expect(controlStock(cut, 20 * H, 30)).toBe(controlStock(p, 3 * H, 30));
    expect(controlStock(ctl(mapAt(3)), 6 * H, 30)).toBe(0); // ennemi : rien
  });
  it('récolter vide la réserve', () => {
    const m = captureControl(mapAt(3), ID, ['a0'], 0, 7);
    const c = collectControl(m, ID, 5 * H, 30);
    expect(c.gold).toBeGreaterThan(0);
    expect(controlStock(ctl(c.map), 5 * H, 30)).toBe(0);
  });
  it('l’attaque est due à son heure ; repoussée, une nouvelle se prépare', () => {
    const m = taken();
    const at = ctl(m).control!.attackAt!;
    expect(dueRetakes(m, at - 1)).toHaveLength(0);
    expect(dueRetakes(m, at)).toHaveLength(1);
    const held = ctl(holdControl(m, ID, at, 7)).control!;
    expect(held.attackAt!).toBeGreaterThanOrEqual(
      at + CONTROL.retakeMaxMs * (1 - CONTROL.retakeJitter),
    );
    // La charge repart de zéro, et l'écart minimal se compte depuis la défense.
    expect(held.sorties).toMatchObject({ charge: 0, last: at });
    expect(heldControls(holdControl(m, ID, at, 7))).toHaveLength(1);
  });
  it('perdu : le lieu redevient ennemi, sa troupe et son compteur changent', () => {
    const p = ctl(loseControl(taken(), ID, 30, 0));
    expect(p.control!.owner).toBe('enemy');
    expect(p.control!.garrison).toEqual([]);
    expect(p.control!.retakes).toBe(1);
  });
  it('la force ennemie est ALÉATOIRE d’une attaque à l’autre', () => {
    const sizes = new Set<number>();
    for (let i = 0; i < 40; i++)
      sizes.add(
        retakeForce(
          { ...ctl(taken()), control: { ...ctl(taken()).control!, attackAt: i * 7777 } },
          1,
        ).size,
      );
    expect(sizes.size).toBeGreaterThan(2);
  });
  it('⚔️ une garnison de 3 ne gagne pas toujours, et 1 champion tient moins bien que 3', () => {
    const L = 30;
    const team = (n: number): Adventurer[] =>
      Array.from({ length: n }, (_, i) => ({
        ...refChampionAdv(L, i),
        id: `a${i}`,
        gear: {
          weapon: `refGear${i}weapon`,
          armor: `refGear${i}armor`,
          accessory: `refGear${i}accessory`,
          relic: `refGear${i}relic`,
        },
      }));
    const rate = (n: number) => {
      const esc = team(n);
      const g = fuseUnits(roadUnits(esc, escortGear(esc, { advGear: refAdvGear(L, n) })), 'g');
      let w = 0;
      let k = 0;
      for (const size of CONTROL.sizes)
        for (let s = 0; s < 150; s++, k++) {
          const f = campFoe({ ...ctl(mapAt(3, L)), level: L }, { faction: 'bandits', size });
          if (simulateCombat(g, f, { seed: s * 211 + 7, goldOnWin: 0 }).win) w++;
        }
      return w / k;
    };
    // Mesuré : 23 % / 62 % / 86 % (troupes [1 · 1,5 · 2,5 · 4,5], équipement à l'échelle du
    // héros). Chaque effectif a sa chance ET son risque.
    const [r1, r2, r3] = [rate(1), rate(2), rate(3)];
    expect(r1).toBeGreaterThan(0.02);
    expect(r1).toBeLessThan(0.25);
    expect(r2).toBeGreaterThan(r1 + 0.2);
    expect(r3).toBeGreaterThan(r2 + 0.1);
    expect(r3).toBeLessThan(0.93);
  }, 60_000);
});

describe('🏰 qui peut partir, et comment', () => {
  const enemy = ctl(mapAt(5));
  const owned = ctl(captureControl(mapAt(5), ID, ['a0'], 0, 7));
  const opts = { heroAway: false, comptoirLevel: 0, advsAvailable: 3 };
  it('se prend en groupe, jamais par le héros seul ; tenu, rien à envoyer', () => {
    expect(poiOffers(enemy, opts)).toMatchObject({ hero: false, party: true });
    expect(poiOffers(owned, opts)).toMatchObject({ hero: false, party: false });
    const marching = ctl(markAssault(mapAt(5), ID, true));
    // ⚔️ Une équipe y marche déjà : on peut en envoyer une autre (la première qui le prend l'emporte).
    expect(poiOffers(marching, opts).party).toBe(true);
    expect(partySendBlocker(marching, 1, false, 20, 0.5)).toBeNull();
  });
  it('autant de champions qu’on veut, héros compris — un champion ou le héros pour occuper', () => {
    // Plus de plafond propre au point : celui du Panthéon seul.
    expect(partyCapFor(20, enemy, false)).toBe(20);
    expect(partyCapFor(20, enemy, true)).toBe(20);
    expect(partySendBlocker(enemy, 8, false, 20, 0.5)).toBeNull();
    expect(partySendBlocker(enemy, 6, true, 20, 0.5)).toBeNull();
    expect(partySendBlocker(enemy, 21, false, 20, 0.5)).toBe('tooMany');
    // 🧝 Le héros seul peut l'occuper (étape 6 bis) : il y reste. Personne, non.
    expect(partySendBlocker(enemy, 0, true, 20, 0.5)).toBeNull();
    expect(partySendBlocker(enemy, 0, false, 20, 0.5)).toBe('controlEmpty');
    expect(partySendBlocker(owned, 1, false, 20, 0.5)).toBe('controlHeld');
    expect(partyHeroBlocker({ onExpedition: false, healMs: 0, outpost: true })).toBeNull();
  });
  it('pris avec une grosse équipe : seuls les choisis restent, aux places du point', () => {
    const m = captureControl(mapAt(3), ID, ['c', 'a', 'f', 'b', 'e', 'd'], 0, 7);
    expect(ctl(m).control!.garrison).toEqual(['c', 'a', 'f', 'b', 'e']);
    // Le camp et la forge, qui forment CHAQUE champion, gardent 3 places.
    const camp = captureControl(mapAt(3), controlIdOf('training'), ['c', 'a', 'f', 'b'], 0, 7);
    expect(camp.pois.find((q) => q.id === controlIdOf('training'))!.control!.garrison).toEqual([
      'c',
      'a',
      'f',
    ]);
  });
  it('un champion posté n’est disponible pour rien d’autre', () => {
    const a = { ...refChampionAdv(30, 0), id: 'a0', posted: ID } as Adventurer;
    expect(advUnavailableReason(a, 0)).toBe('posted');
    expect(advUnavailableReason({ ...a, posted: undefined }, 0)).toBeNull();
  });
});

describe('🔔 les notifications d’un point de contrôle', () => {
  const base = {
    base: null,
    expedition: null,
    parties: [],
    watchtowerLevel: 0,
    fortSightMs: () => 0,
    activeDays7: 0,
    playerLevel: 30,
    plunder: null,

    armies: [],
    condition: null,
  };
  it('prévient 10 min avant l’attaque, puis dit l’attaque, jamais son issue', () => {
    const plans = planPushes(
      { ...base, controls: [{ id: ID, attackAt: 10 * H, label: 'Mine fortifiée' }] },
      0,
    );
    const atk = plans.find((p) => p.kind === 'control_attack')!;
    const warn = plans.find((p) => p.kind === 'control_warn')!;
    // Seul le rappel part avant l'attaque, et pas plus tôt que 10 min.
    expect(plans.filter((p) => p.sendAt < 10 * H)).toEqual([warn]);
    expect(warn.sendAt).toBe(10 * H - CONTROL_WARN_MS);
    expect(CONTROL_WARN_MS).toBe(10 * 60_000);
    expect(warn.dedupe).toBe(`control_warn:${ID}:${10 * H}`);
    expect(`${warn.title} ${warn.body}`).not.toMatch(/reprise|repouss|perdu/i);
    expect(atk.sendAt).toBe(10 * H);
    expect(atk.dedupe).toBe(`control_attack:${ID}:${10 * H}`);
    expect(`${atk.title} ${atk.body}`).not.toMatch(/reprise|repouss|perdu/i);
  });
  it('à moins de 10 min de l’attaque, le rappel ne part plus (passé), l’attaque si', () => {
    const plans = planPushes(
      { ...base, controls: [{ id: ID, attackAt: 10 * H, label: 'Mine fortifiée' }] },
      10 * H - 5 * 60_000,
    );
    expect(plans.map((p) => p.kind)).toEqual(['control_attack']);
  });
  it('rien dans le passé', () => {
    expect(
      planPushes({ ...base, controls: [{ id: ID, attackAt: H, label: 'Mine fortifiée' }] }, 2 * H),
    ).toEqual([]);
  });
});

describe('🏰 un point se prend à son niveau (signalé : une tour « légendaire » imprenable)', () => {
  const L = 30;
  const team = (n: number): Adventurer[] =>
    Array.from({ length: n }, (_, i) => ({
      ...refChampionAdv(L, i),
      id: `a${i}`,
      gear: {
        weapon: `refGear${i}weapon`,
        armor: `refGear${i}armor`,
        accessory: `refGear${i}accessory`,
        relic: `refGear${i}relic`,
      },
    }));
  const winRate = (n: number, level: number, sizes: readonly number[]) => {
    const esc = team(n);
    const g = fuseUnits(roadUnits(esc, escortGear(esc, { advGear: refAdvGear(L, n) })), 'g');
    let w = 0;
    let k = 0;
    for (const size of sizes)
      for (let s = 0; s < 150; s++, k++) {
        const f = campFoe({ ...ctl(mapAt(3, L)), level }, { faction: 'bandits', size });
        if (simulateCombat(g, f, { seed: s * 211 + 7, goldOnWin: 0 }).win) w++;
      }
    return w / k;
  };

  it('jamais un niveau au-dessus du joueur, jamais une troupe plus grosse qu’une équipe', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8])
      for (const lv of [3, 12, 30, 70]) {
        const m = mapAt(seed, lv);
        for (const q of m.pois.filter((x) => x.control && x.control.kind !== 'citadel')) {
          expect(q.level).toBeLessThanOrEqual(lv);
          expect(q.control!.size).toBeLessThanOrEqual(Math.max(...CONTROL.captureSizes));
        }
      }
  });

  it('🩹 un point posé avant la règle (trop haut, trop gros) est re-tiré au chargement', () => {
    const m = mapAt(9, L);
    const bad = {
      ...m,
      pois: m.pois.map((q) =>
        q.control ? { ...q, level: L + 12, control: { ...q.control, size: 3.5 } } : q,
      ),
    };
    const healed = ensureControls(bad, 0, L);
    for (const q of healed.pois.filter((x) => x.control && x.control.kind !== 'citadel')) {
      expect(q.level).toBeLessThanOrEqual(L);
      expect(q.control!.size).toBeLessThanOrEqual(Math.max(...CONTROL.captureSizes));
    }
    // Idempotent : une carte saine ressort telle quelle.
    expect(ensureControls(healed, 0, L)).toBe(healed);
  });

  it('⚔️ trois champions de ton niveau prennent le point le plus dur la plupart du temps', () => {
    const top = Math.max(...CONTROL.captureSizes);
    expect(winRate(3, L, [top])).toBeGreaterThan(0.7);
  }, 60_000);

  it('🏰 5 places là où l’on produit ou agit pour le joueur, 3 là où chacun apprend pour lui', () => {
    for (const k of ['mine', 'garden', 'tower', 'scriptorium'] as const) expect(seatsOf(k)).toBe(5);
    expect(seatsOf('training')).toBe(3);
  });

  it('⚔️ l’ennemi se cale sur une garnison de 3 : en poster 5 ne le fait pas grossir', () => {
    const m = captureControl(mapAt(4, L), controlIdOf('garden'), ['a', 'b', 'c', 'd', 'e'], 0, 7);
    const g = m.pois.find((q) => q.id === controlIdOf('garden'))!;
    expect(g.control!.garrison).toHaveLength(5);
    for (let t = 0; t < 30; t++) {
      const f = retakeForce({ ...g, control: { ...g.control!, attackAt: t * 7919 } }, 1);
      expect(f.size).toBeLessThanOrEqual(Math.max(...CONTROL.sizes));
    }
  });
});

describe('🧭 tripOriginPoi — d’où part une troupe', () => {
  const pt = {
    id: 'ctl_mine',
    type: 'control',
    level: 5,
    x: 40,
    y: 60,
    control: { kind: 'mine' },
  } as unknown as Poi;
  const camp = { id: 'c1', type: 'camp', level: 5, x: 10, y: 10 } as unknown as Poi;
  it('sans origine : la base', () => {
    expect(tripOriginPoi([pt], undefined)).toBeNull();
  });
  it('à la place d’un point fixe : ce point', () => {
    expect(tripOriginPoi([camp, pt], { x: 40, y: 60 })).toBe(pt);
  });
  it('seuls les points fixes comptent, et plus de point là : la base', () => {
    expect(tripOriginPoi([camp], { x: 10, y: 10 })).toBeNull();
    expect(tripOriginPoi([pt], { x: 90, y: 90 })).toBeNull();
  });
});

describe('📜 le rapport de la dernière attaque reste sur la fiche du lieu', () => {
  it('gardé en copie encaissée, conservé quand on reprend le lieu', () => {
    const msg = {
      id: 'ctl_x',
      title: '🏰 Mine fortifiée reprise par l’ennemi',
      resolvedAt: 5 * H,
      claimAt: 5 * H,
      claimed: false,
    } as unknown as ExpeditionMessage;
    let m = captureControl(mapAt(3), ID, ['a0'], 0, 7);
    m = loseControl(m, ID, 30, 5 * H);
    m = withLastAttack(m, ID, msg);
    const kept = ctl(m).control!.lastAttack!;
    expect(kept.title).toBe(msg.title);
    // ⚠️ Jamais réclamable : le vrai rapport, dans la boîte, est le seul qu'on encaisse.
    expect(kept.claimed).toBe(true);
    expect(isClaimable(kept, 6 * H)).toBe(false);
    // Repris : la fiche garde le souvenir de la chute.
    const back = captureControl(m, ID, ['a0'], 6 * H, 7);
    expect(ctl(back).control!.lastAttack!.id).toBe('ctl_x');
  });
});
