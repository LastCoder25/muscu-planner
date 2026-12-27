// 🎲 LES ÉVÉNEMENTS À CHOIX de la carte : un par demi-journée, à saisir ou à laisser passer. Payés
// en consommables EN TROP (jamais en or ni en puissance), et branchés sur des mécanismes qui
// existent déjà : usure d'une troupe ennemie, horloges de sorties, butin de consommables.
// ⚠️ Rien n'est stocké tant qu'on n'a pas choisi : l'événement se déduit de la carte et de l'heure
// (déterministe) ; `map.archipel.eventDone` retient le créneau déjà joué. ⚠️ Dans `archipel` :
// `advanceWorld` reconstruit la carte et perdait un champ posé à côté (événement rejouable à l'infini).
import { mulberry32, seedOf } from './combat';
import { addWear } from './enemyWear';
import type { ExpeditionMap, Poi } from './expedition';
import { EMBER } from './islandConquest';
import { freshSortieClock } from './sortieClock';
import { pickSupply, SUPPLIES, type SupplyId, type SupplyStock } from './supplies';
import { spare } from './workshop';

export const EVENT = {
  slotMs: 12 * 3600_000,
  /** La part de sa troupe qu'un camp en fête perd. */
  feastWear: 0.4,
} as const;

export type EventKind = 'deserteurs' | 'marchand' | 'fete' | 'treve';

export interface EventChoice {
  label: string;
  /** Consommables en trop à donner. */
  cost: number;
  /** Ce qu'on reçoit, ou ce qui se passe, en une phrase. */
  gain: string;
}

export interface MapEvent {
  slot: number;
  kind: EventKind;
  emoji: string;
  title: string;
  text: string;
  endsAt: number;
  choices: EventChoice[];
  /** Le camp visé (fête). */
  target?: string;
}

const camps = (map: ExpeditionMap): Poi[] =>
  map.pois.filter((p) => p.control?.owner === 'enemy' && p.control.kind === 'objective');

/** Les horloges du seigneur de guerre (île 4), tant qu'il lui reste un camp allumé. */
const hasTruce = (map: ExpeditionMap): boolean =>
  camps(map).length > 0 && !!(map.archipel?.sorties?.warlord || map.archipel?.sorties?.convoy);

/** Le Sel ne sert que là où des camps s'éteignent ; ailleurs, un Sceau de brèche. */
const desertersGift = (map: ExpeditionMap): SupplyId =>
  EMBER.islands.has(map.archipel?.island ?? 0) ? 'sel' : 'sceau';

export function currentEvent(map: ExpeditionMap | null | undefined, now: number): MapEvent | null {
  if (!map?.archipel) return null;
  const slot = Math.floor(now / EVENT.slotMs);
  if ((map.archipel.eventDone ?? -1) >= slot) return null;
  const r = mulberry32((seedOf(`${map.seed}:event:${slot}`) ^ 0x6a09e667) >>> 0 || 1);
  const standing = camps(map);
  const kinds: EventKind[] = ['deserteurs', 'marchand'];
  // Une troupe déjà affaiblie ne fête pas : les −40 % se cumulaient jusqu'à presque rien.
  const fresh = standing.filter((p) => !p.control?.wear?.share);
  if (fresh.length) kinds.push('fete');
  if (hasTruce(map)) kinds.push('treve');
  const kind = kinds[Math.floor(r() * kinds.length)]!;
  const base = { slot, kind, endsAt: (slot + 1) * EVENT.slotMs };
  switch (kind) {
    case 'deserteurs': {
      const gift = desertersGift(map);
      return {
        ...base,
        emoji: '🏳️',
        title: 'Des déserteurs à tes portes',
        text: 'Trois hommes ont quitté les rangs ennemis. Ils ont faim, et des sacs bien remplis.',
        choices: [
          {
            label: 'Les nourrir',
            cost: 3,
            gain: `Ils te laissent 1 ${SUPPLIES[gift].emoji} ${SUPPLIES[gift].name}`,
          },
          { label: 'Prendre leurs sacs', cost: 0, gain: '2 consommables au hasard' },
        ],
      };
    }
    case 'marchand':
      return {
        ...base,
        emoji: '🧳',
        title: 'Un marchand ambulant',
        text: 'Il reprend tes surplus et repart ce soir.',
        choices: [
          { label: 'Contre de la vitesse', cost: 5, gain: '1 ⚡ Boost de 1 h' },
          { label: 'Contre du savoir', cost: 5, gain: '1 📘 Tome d’expérience 1 500' },
        ],
      };
    case 'fete': {
      const camp = fresh[Math.floor(r() * fresh.length)]!;
      return {
        ...base,
        target: camp.id,
        emoji: '🍻',
        title: 'Un camp ennemi fait la fête',
        text: 'La garde est relâchée. Quelques tonneaux de plus et la moitié ne se relèvera pas.',
        choices: [
          {
            label: 'Envoyer des tonneaux',
            cost: 4,
            gain: `Sa troupe −${Math.round(EVENT.feastWear * 100)} % (elle se reforme au fil de tes attaques)`,
          },
          { label: 'Piller ses réserves', cost: 0, gain: '1 consommable au hasard' },
        ],
      };
    }
    case 'treve':
      return {
        ...base,
        emoji: '🕊️',
        title: 'Un émissaire propose une trêve',
        text: 'Contre des vivres, le seigneur de guerre fait patienter ses troupes.',
        choices: [
          {
            label: 'Acheter la trêve',
            cost: 5,
            gain: 'Prochaine armée et prochain convoi repartent de zéro',
          },
          { label: 'Le renvoyer', cost: 0, gain: 'Rien ne change' },
        ],
      };
  }
}

export function eventBlocker(c: EventChoice, stock: SupplyStock): string | null {
  return c.cost && !spare(stock, null, c.cost) ? 'pas assez de consommables en trop' : null;
}

/** Applique un choix. `null` si l'événement affiché (`shown`) est passé ou a changé, ou si le
 *  surplus est insuffisant. */
export function resolveEvent(
  map: ExpeditionMap,
  stock: SupplyStock,
  shown: Pick<MapEvent, 'slot' | 'kind' | 'target'>,
  choice: number,
  now: number,
): { map: ExpeditionMap; stock: SupplyStock; gained: SupplyStock } | null {
  const e = currentEvent(map, now);
  const c = e?.choices[choice];
  if (!e || !c || e.slot !== shown.slot || e.kind !== shown.kind || e.target !== shown.target)
    return null;
  const slot = e.slot;
  const left = c.cost ? spare(stock, null, c.cost) : { ...stock };
  if (!left) return null;
  const gained: SupplyStock = {};
  const give = (id: SupplyId) => {
    left[id] = (left[id] ?? 0) + 1;
    gained[id] = (gained[id] ?? 0) + 1;
  };
  const r = mulberry32((seedOf(`${map.seed}:eventLoot:${slot}`) ^ 0xbb67ae85) >>> 0 || 1);
  let next: ExpeditionMap = { ...map, archipel: { ...map.archipel!, eventDone: slot } };
  switch (e.kind) {
    case 'deserteurs':
      if (choice === 0) give(desertersGift(map));
      else {
        give(pickSupply(r()));
        give(pickSupply(r()));
      }
      break;
    case 'marchand':
      give(choice === 0 ? 'boost60' : 'tome1500');
      break;
    case 'fete':
      if (choice === 1) give(pickSupply(r()));
      else
        next = {
          ...next,
          pois: next.pois.map((p) => {
            if (p.id !== e.target || !p.control) return p;
            const wear = addWear(p.control.wear, EVENT.feastWear, now);
            return { ...p, control: { ...p.control, ...(wear ? { wear } : {}) } };
          }),
        };
      break;
    case 'treve':
      if (choice === 0) {
        const a = next.archipel!;
        const sorties = { ...a.sorties };
        for (const k of ['warlord', 'convoy'] as const) {
          const old = sorties[k];
          if (old) sorties[k] = { ...freshSortieClock(now, now), fired: old.fired };
        }
        next = { ...next, archipel: { ...a, sorties } };
      }
      break;
  }
  return { map: next, stock: left, gained };
}
