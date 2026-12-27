// `advanceWorld` reconstruit la carte champ par champ : un champ oublié disparaît au tick suivant
// (les trajets d'attaque, qui font reprendre des forces à l'ennemi, ont disparu ainsi).
import { describe, expect, it } from 'vitest';
import { healWear } from '@/lib/enemyWear';
import { advanceWorld, createMap, recordDeparture, type ExpeditionMap } from '@/lib/expedition';

const NOW = Date.UTC(2026, 9, 2, 12);
const H = 3600_000;

describe('🗺️ ce que le tick de la carte garde', () => {
  it('les trajets d’attaque survivent, et l’ennemi reprend des forces', () => {
    const base = createMap(5, NOW, 30, 3);
    const poi = {
      ...base.pois[0]!,
      expiresAt: NOW + 100 * H,
      control: {
        ...({ kind: 'mine', owner: 'enemy', size: 2 } as NonNullable<
          ExpeditionMap['pois'][0]['control']
        >),
        wear: { share: 0.5, from: NOW },
      },
    };
    const hit = recordDeparture({ ...base, pois: [poi] }, NOW, NOW + 2 * H, true);
    const later = NOW + 3 * H;
    const ticked = advanceWorld(hit, later, 30, 3, poi.id);
    expect(ticked.attackTrips).toEqual([NOW + 2 * H]);
    expect(
      healWear(ticked, later).pois.find((p) => p.id === poi.id)!.control!.wear!.share,
    ).toBeLessThan(0.5);
  });
  it('un trajet vieux de plus de 7 jours est oublié', () => {
    const map = { ...createMap(5, NOW, 30, 3), attackTrips: [NOW - 8 * 24 * H] };
    expect(advanceWorld(map, NOW + H, 30, 3).attackTrips).toBeUndefined();
  });
});
