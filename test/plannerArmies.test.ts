import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { interceptLeg, interceptTooLate, meetAll, plannedMeet } from '@/lib/party';
import { EXPE, travelOneWayMin, warbandAt, type Poi } from '@/lib/expedition';

const src = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');
const T0 = 1_700_000_000_000;
const H = 3600_000;
const band = (over: Partial<Poi> = {}): Poi => ({
  id: 'r1_war',
  type: 'warband',
  level: 30,
  faction: 'betes',
  from: { x: EXPE.town.x + 60, y: EXPE.town.y - 20 },
  x: EXPE.town.x + 60,
  y: EXPE.town.y - 20,
  distNorm: 0.9,
  spawnedAt: T0,
  expiresAt: T0 + EXPE.lifespanMs.warband,
  ...over,
});
const leg = (p: Poi) => travelOneWayMin(p.level, p.distNorm);

describe('🪄⚔️ plannedMeet : le rendez-vous du plan est celui de l’envoi', () => {
  it('un lieu immobile : le plus long trajet, jamais trop tard', () => {
    const camp = { id: 'c', type: 'camp', level: 10, distNorm: 0.5 } as unknown as Poi;
    expect(plannedMeet(camp, T0, [() => 30, () => 90])).toMatchObject({ min: 90, late: false });
    expect(plannedMeet(camp, T0, [() => 0]).min).toBe(1);
  });

  it('un seul groupe : exactement interceptLeg, et « trop tard » = interceptTooLate', () => {
    for (const h of [0, 3, 9, 15, 21]) {
      const now = T0 + h * H;
      const p = warbandAt(band(), now);
      const m = plannedMeet(p, now, [leg]);
      const ref = interceptLeg(p, now, leg);
      expect(m.min, 'h' + h).toBe(ref.legMin);
      expect(m.poi.x).toBe(ref.poi.x);
      expect(m.late, 'h' + h).toBe(interceptTooLate(p, now, ref.legMin));
    }
  });

  it('une attaque combinée : exactement meetAll, injoignable = trop tard', () => {
    const now = T0 + 2 * H;
    const p = warbandAt(band(), now);
    const slow = (q: Poi) => leg(q) * 2;
    const m = plannedMeet(p, now, [leg, slow]);
    const ref = meetAll(p, now, [leg, slow]);
    expect(m.min).toBe(ref.min);
    expect(m.late).toBe(!ref.joined || interceptTooLate(p, now, ref.min));
    expect(plannedMeet(p, now, [() => 10_000, leg]).late).toBe(true);
  });

  it('une équipe trop lente pour croiser l’armée à temps est écartée', () => {
    const now = T0 + 20 * H; // l'armée touche presque aux murs
    const p = warbandAt(band(), now);
    expect(plannedMeet(p, now, [() => 10_000]).late).toBe(true);
    expect(plannedMeet(p, now, [() => 1]).late).toBe(false);
  });
});

describe('🪄⚔️ la pastille « armées en marche »', () => {
  const c = src('src/composables/useExpeditionPlanner.ts');
  it('éteinte par défaut, persistée, et relancée au changement', () => {
    expect(c).toContain("ref(readStr(ARMIES_KEY) === '1')");
    expect(c).toContain("save(ARMIES_KEY, v ? '1' : '0')");
    expect(c).toMatch(
      /withControls,\s*withArmies,\s*withQuests,\s*allowedSupplies,?\s*\],\s*reset/,
    );
  });
  it('les armées ne sont calculées que pastille allumée', () => {
    expect(c).toContain('withArmies.value || !isWarbandPoi(p)');
  });
  it('fits et tripMin lisent le rendez-vous (plannedMeet), pas le lieu où on l’a vue', () => {
    expect(c).toContain('!plannedMeet(t, now, legOfsOf(us, [])).late');
    expect(c).toContain('2 * plannedMeet(t, now, legOfsOf(us, kit)).min');
  });
  it('la page propose les armées aux cibles et l’écran porte la pastille', () => {
    expect(src('src/pages/ExpeditionMapPage.vue')).toContain(
      '[...placePois.value, ...armyPois.value].filter(',
    );
    expect(src('src/components/ExpeditionPlanner.vue')).toContain('data-test="with-armies"');
  });
});
