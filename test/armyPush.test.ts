// ⚔️ Une armée sort de chaque faille qui déborde : on la notifie à l'heure exacte (v1.392.0).
import { describe, expect, it } from 'vitest';
import { EXPE, advanceWorld, armyForecast, createMap } from '@/lib/expedition';
import { planPushes, type PushContext } from '@/lib/push';

const H = 3600_000;
const base: PushContext = {
  base: null,
  expedition: null,
  parties: [],
  watchtowerLevel: 0,
  towerBoost: 0,
  fortSightMs: () => 0,
  activeDays7: 0,
  pacified: false,
  playerLevel: 30,
  plunder: null,
  armies: [],
  condition: null,
  controls: [],
};

describe('⚔️ la notification d’une armée en marche', () => {
  it('annonce EXACTEMENT l’heure où le jeu met l’armée en marche', () => {
    let checked = 0;
    for (let seed = 1; seed <= 30; seed++) {
      let m = createMap(seed * 7919, 0, 30, 30);
      for (let t = H; t <= 12 * H; t += H) m = advanceWorld(m, t, 30, 30);
      for (const a of armyForecast(m)) {
        // On rejoue la carte jusqu'au débordement : l'armée naît datée de `at`.
        const after = advanceWorld(m, a.at + 1, 30, 30);
        const war = after.pois.find((p) => p.id === `${a.id}_war`);
        if (war) {
          expect(war.spawnedAt).toBe(a.at);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(3); // sans ce compte, le test ne vérifierait rien
  });

  it('programme un message par faille, au débordement, sans dire quoi', () => {
    const plans = planPushes(
      {
        ...base,
        armies: [
          { id: 'rift_a', at: 5 * H },
          { id: 'rift_b', at: 9 * H },
        ],
      },
      0,
    );
    const arm = plans.filter((p) => p.kind === 'army');
    expect(arm.map((p) => p.sendAt)).toEqual([5 * H, 9 * H]);
    expect(arm[0]!.dedupe).toBe('army:rift_a');
    expect(arm[0]!.body).not.toMatch(/bandits|bêtes|morts/i); // avare : ni faction ni effectif
  });

  it('jamais dans le passé, et muet quand le joueur l’a coupé', () => {
    const ctx = { ...base, armies: [{ id: 'rift_a', at: 5 * H }] };
    expect(planPushes(ctx, 6 * H)).toEqual([]);
    expect(planPushes(ctx, 0, ['army'])).toEqual([]);
  });

  it('une faille ouverte porte bien la durée de vie du jeu', () => {
    const m = createMap(7919, 0, 30, 30);
    for (const a of armyForecast(m)) {
      const p = m.pois.find((x) => x.id === a.id)!;
      expect(a.at).toBe(p.spawnedAt + EXPE.lifespanMs.rift);
    }
  });
});
