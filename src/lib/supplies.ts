/**
 * 🎒 LES CONSOMMABLES D'EXPÉDITION — gagnés en butin, fabriqués à l’atelier ou échangés aux événements, jamais
 * achetés en or (décision de
 * l'utilisateur, 2026-09-24 : « pas de boutique, juste en butin » ; « tout accessible
 * partout » ; « pas de limite par voyage » ; « pris en compte sur le % de réussite »).
 *
 * ⚠️ AUCUN SYSTÈME NEUF : chaque consommable agit par une mécanique qui existe déjà (rôles de
 * convoi, force des ennemis, convalescence, âge d'une faille). Et il passe par le MÊME
 * chemin que ce qu'il modifie : l'objet `road` (`EscortKit`) suit le groupe du pronostic à
 * la résolution, donc le 🎯 % et le vrai combat voient forcément les mêmes consommables.
 *
 * ⚠️ UN DE CHAQUE TYPE PAR VOYAGE : sinon cinq rations empilées font −75 % de trajet. On
 * peut en emporter plusieurs différents, jamais deux fois le même.
 *
 * ⚠️ LES RÔLES GARDENT LEUR VALEUR : rations, carte et bâts partagent le PLAFOND du rôle
 * qu'ils remplacent (🧭 trajet, 👁️ embuscades, 🐫 cargaison). Un convoi qui a déjà ses
 * éclaireurs ne gagne presque rien à en ajouter : l'objet comble un trou, il ne dépasse pas.
 *
 * ⚠️ JAMAIS D'ÉNERGIE, D'XP DU HÉROS NI DE RARETÉ DE BUTIN : ce serait acheter ce que le sport
 * paie. (Les tomes 📘 donnent de l'XP aux CHAMPIONS, que les missions paient déjà.)
 */
import { mulberry32, type Combatant } from './combat';
import type { Poi, PoiType } from './expedition';
import { WARD, WARD_CUT } from './controlWard';

export type SupplyId =
  | 'rations'
  | 'carte'
  | 'bats'
  | 'trousse'
  | 'fumigene'
  | 'potion'
  | 'pierre'
  | 'lanterne'
  | 'sceau'
  | 'palissade'
  | 'bastion'
  | 'sel'
  | 'boost5'
  | 'boost10'
  | 'boost15'
  | 'boost30'
  | 'boost60'
  | 'tome100'
  | 'tome250'
  | 'tome600'
  | 'tome1500'
  | 'tome4000';

export interface SupplyDef {
  emoji: string;
  name: string;
  /** Ce qu'il fait, en une phrase — affiché sur la tuile et dans l'info-bulle. */
  what: string;
  /** Emporté par un voyage (sinon : utilisé sur la carte, comme le sceau de brèche). */
  voyage: boolean;
}

/** ⚠️ L'ORDRE EST CELUI DE L'ÉCRAN : ce qui sert partout d'abord, le plus rare à la fin. */
export const SUPPLY_IDS: readonly SupplyId[] = [
  'rations',
  'potion',
  'pierre',
  'trousse',
  'fumigene',
  'carte',
  'bats',
  'lanterne',
  'sceau',
  'palissade',
  'bastion',
  'sel',
  'boost5',
  'boost10',
  'boost15',
  'boost30',
  'boost60',
  'tome100',
  'tome250',
  'tome600',
  'tome1500',
  'tome4000',
];

/** ⚡ LES BOOSTS DE VITESSE (2026-09-30, demandé : « des boosts de vitesse d'expédition en
 *  minutes, 5 min, 10 min, 15 min, 30 min, 1 h »). Ils ne partent PAS avec un voyage : on les
 *  utilise sur un voyage EN COURS, et ils avancent son étape en cours (aller ou retour) —
 *  cf. `speedBoost.ts`. Leur durée, en minutes. */
export const BOOST_MIN = {
  boost5: 5,
  boost10: 10,
  boost15: 15,
  boost30: 30,
  boost60: 60,
} as const satisfies Partial<Record<SupplyId, number>>;
export type BoostId = keyof typeof BOOST_MIN;
export const BOOST_IDS = Object.keys(BOOST_MIN) as BoostId[];
export const isBoostId = (id: string): id is BoostId => id in BOOST_MIN;

/** 📘 LES TOMES D'EXPÉRIENCE (2026-10-03, demandé : « des consommables qui donnent de l'XP à
 *  un champion et son équipement, plusieurs quantités pour aider les champions de tout
 *  rang »). Ils ne partent PAS avec un voyage : on les ouvre sur un champion, depuis sa fiche
 *  (`xpTome.ts`). Leur XP, en points d'XP de champion.
 *
 *  ⚠️ CALÉS SUR LA COURBE `advXpToNext` (40 + 22 × niveau) : le plus petit vaut ~1,5 niveau
 *  d'un Bronze, le plus gros ~2 niveaux au niveau 90 — chaque rang a SON tome utile, comme
 *  chaque étape de voyage a son boost. ⚠️ Ce n'est PAS de l'XP du héros (celle-là, seul le
 *  sport la paie) : les champions apprennent déjà de leurs missions, le tome en avance une. */
export const TOME_XP = {
  tome100: 100,
  tome250: 250,
  tome600: 600,
  tome1500: 1500,
  tome4000: 4000,
} as const satisfies Partial<Record<SupplyId, number>>;
export type TomeId = keyof typeof TOME_XP;
export const TOME_IDS = Object.keys(TOME_XP) as TomeId[];
export const isTomeId = (id: string): id is TomeId => id in TOME_XP;

/** Le POIDS de chaque consommable dans un tirage de butin. Les consommables d'avant valent 1
 *  (ils restent équiprobables entre eux) ; plus un boost est long, plus il est rare. */
export const SUPPLY_WEIGHT: Record<SupplyId, number> = {
  rations: 1,
  potion: 1,
  pierre: 1,
  trousse: 1,
  fumigene: 1,
  carte: 1,
  bats: 1,
  lanterne: 1,
  sceau: 1,
  // 🪵 La plus forte est deux fois plus rare (même échelle que les boosts).
  palissade: 1,
  bastion: 0.5,
  sel: 0.5,
  boost5: 1,
  boost10: 0.7,
  boost15: 0.5,
  boost30: 0.25,
  boost60: 0.1,
  // 📘 Même échelle de rareté que les boosts : plus un tome est gros, plus il est rare.
  tome100: 1,
  tome250: 0.7,
  tome600: 0.5,
  tome1500: 0.25,
  tome4000: 0.1,
};
/** 🎒 Les CONSOMMABLES au sens strict : tout sauf les boosts de vitesse et les tomes d'XP.
 *  ⚠️ Boosts et tomes sont des DROPS INDÉPENDANTS (v1.52, demandé : « traiter les boosts de
 *  trajet et d'XP comme des drops indépendants des consommables ») : ils ont chacun leur
 *  propre chance par voyage (`SUPPLY.boostDropChance` / `tomeDropChance`) au lieu de prendre
 *  la place d'un consommable dans le même tirage. */
export const CONSUMABLE_IDS: readonly SupplyId[] = SUPPLY_IDS.filter(
  (id) => !isBoostId(id) && !isTomeId(id),
);

/** Tirage pondéré parmi `ids` (SUPPLY_WEIGHT), un seul tirage uniforme `r` ∈ [0, 1). */
function pickWeighted<T extends SupplyId>(ids: readonly T[], r: number): T {
  const total = ids.reduce((t, id) => t + SUPPLY_WEIGHT[id], 0);
  let x = r * total;
  for (const id of ids) {
    x -= SUPPLY_WEIGHT[id];
    if (x < 0) return id;
  }
  return ids[ids.length - 1]!;
}

/** 🧪 Le BOOST désigné par un tirage uniforme `r` ∈ [0, 1), aux mêmes poids que dans le butin
 *  (un boost de 5 min est dix fois plus fréquent qu'un boost d'1 h). La distillerie. */
export function pickBoost(r: number): BoostId {
  return pickWeighted(BOOST_IDS, r);
}

/** 📘 Le TOME désigné par un tirage uniforme `r` (plus il est gros, plus il est rare). */
export function pickTome(r: number): TomeId {
  return pickWeighted(TOME_IDS, r);
}

/** Le CONSOMMABLE (jamais un boost ni un tome) désigné par un tirage uniforme `r` ∈ [0, 1)
 *  — UN seul tirage : aucun autre tirage de la résolution n'est décalé. SOURCE UNIQUE des
 *  butins de consommable (voyage, bêtes d'un camp, ruines d'un héros tombé, jardin). */
export function pickSupply(r: number): SupplyId {
  return pickWeighted(CONSUMABLE_IDS, r);
}

/** Les réglages, en un seul endroit. Premier calage : à ajuster à l'usage. */
export const SUPPLY = {
  /** 🥖 part du trajet retirée (plafond partagé avec le rôle 🧭 pour les champions). */
  speed: 0.15,
  /** 🗺️ part des embuscades évitées (plafond partagé avec le rôle 👁️). */
  scout: 0.25,
  /** 🧺 cargaison en plus (plafond partagé avec le rôle 🐫). */
  haul: 0.2,
  /** 🔥 force (PV et dégâts) des défenseurs d'un camp ou des gardes d'un lieu de récolte. */
  guardMult: 0.9,
  /** 🧪 PV du groupe en plus. */
  pv: 0.1,
  /** 🪨 dégâts du groupe en plus. */
  dmg: 0.1,
  /** 🕯️ force des monstres d'une faille… */
  riftFoeMult: 0.85,
  /** …et de son gardien (v0.1165, demandé : la lanterne ne changeait rien au % sur une
   *  faille jeune). ⚠️ Mesuré : presque toutes les défaites se jouent contre le GARDIEN ; ne
   *  toucher que les monstres donnait +0 à +1 point sur une faille de 2 jours, +0 à +6 à
   *  5 jours — un objet payé pour rien. Moins fort que sur les monstres : le gardien reste
   *  le verrou de la faille. */
  riftBossMult: 0.9,
  /** 🧿 répit rendu à une faille. */
  sealMs: 24 * 3600_000,
  /** Chance qu'un voyage rapporte un consommable (un seul, tiré uniformément). ⚠️ Visé :
   *  un consommable pour 2 à 3 voyages — assez pour en avoir souvent, pas pour tout couvrir. */
  dropChance: 0.45,
  /** ⚡ Chance INDÉPENDANTE qu'un voyage rapporte un boost de vitesse. ⚠️ Calée sur leur part
   *  d'avant (≈ 0,45 × 2,55 / 15,1 ≈ 7,6 %) : on les sort du tirage, pas plus fréquents. */
  boostDropChance: 0.08,
  /** 📘 Chance INDÉPENDANTE qu'un voyage rapporte un tome d'XP (même calage). */
  tomeDropChance: 0.08,
} as const;

export const SUPPLIES: Record<SupplyId, SupplyDef> = {
  rations: {
    emoji: '🥖',
    name: 'Rations de route',
    what: `Trajet −${pct(SUPPLY.speed)} (comme un éclaireur 🧭, même plafond)`,
    voyage: true,
  },
  carte: {
    emoji: '🗺️',
    name: 'Carte de contrebandier',
    what: `Embuscades −${pct(SUPPLY.scout)} sur la route d'une récolte (comme un 👁️, même plafond)`,
    voyage: true,
  },
  bats: {
    emoji: '🧺',
    name: 'Bâts supplémentaires',
    what: `Cargaison d'une récolte +${pct(SUPPLY.haul)} (comme un porteur 🐫, même plafond)`,
    voyage: true,
  },
  trousse: {
    emoji: '🩹',
    name: 'Trousse de soins',
    what: 'Protège des blessures : en cas de défaite, on rentre soigné à son point de départ',
    voyage: true,
  },
  fumigene: {
    emoji: '🔥',
    name: 'Fumigène',
    what: `Défenseurs d'un camp ou gardes d'une récolte −${pct(1 - SUPPLY.guardMult)}`,
    voyage: true,
  },
  potion: {
    emoji: '🧪',
    name: 'Potion de vigueur',
    what: `PV du groupe +${pct(SUPPLY.pv)}`,
    voyage: true,
  },
  pierre: {
    emoji: '🪨',
    name: 'Pierre à aiguiser',
    what: `Dégâts du groupe +${pct(SUPPLY.dmg)}`,
    voyage: true,
  },
  lanterne: {
    emoji: '🕯️',
    name: 'Lanterne de faille',
    what: `Monstres d'une faille −${pct(1 - SUPPLY.riftFoeMult)}, gardien −${pct(1 - SUPPLY.riftBossMult)}`,
    voyage: true,
  },
  sceau: {
    emoji: '🧿',
    name: 'Sceau de brèche',
    what: 'Rend 24 h de répit à une faille : débordement repoussé, effectif rajeuni (une fois par faille)',
    voyage: false,
  },
  palissade: wardDef('🪵', 'Palissade', WARD_CUT.palissade),
  bastion: wardDef('🛡️', 'Bastion de fortune', WARD_CUT.bastion),
  sel: {
    emoji: '🧂',
    name: 'Sel de cendres',
    what: 'Sur un camp ennemi éteint, depuis l’atelier : il ne se rallume pas avant 72 h au lieu de 24',
    voyage: false,
  },
  boost5: boostDef(5),
  boost10: boostDef(10),
  boost15: boostDef(15),
  boost30: boostDef(30),
  boost60: boostDef(60),
  tome100: tomeDef(100),
  tome250: tomeDef(250),
  tome600: tomeDef(600),
  tome1500: tomeDef(1500),
  tome4000: tomeDef(4000),
};

function wardDef(emoji: string, name: string, cut: number): SupplyDef {
  return {
    emoji,
    name,
    what: `Sur un lieu fixe tenu, depuis sa fiche : troupe qui l’attaque −${pct(cut)} pendant 24 h (${pct(WARD.max)} au plus par lieu)`,
    voyage: false,
  };
}

function tomeDef(xp: number): SupplyDef {
  const n = xp.toLocaleString('fr-FR');
  return {
    emoji: '📘',
    name: `Tome d’expérience ${n}`,
    what: `Sur un champion : +${n} XP, à lui et à l’équipement qu’il porte`,
    voyage: false,
  };
}

function boostDef(min: number): SupplyDef {
  const label = min >= 60 ? `${min / 60} h` : `${min} min`;
  return {
    emoji: '⚡',
    name: `Boost de vitesse ${label}`,
    what: `Sur un voyage en cours : son étape (aller ou retour) finit ${label} plus tôt`,
    voyage: false,
  };
}

function pct(x: number): string {
  return `${Math.round(x * 100)} %`;
}

/** Le stock du joueur (`characters.supplies`, migr. 0090) : un compte par consommable. */
export type SupplyStock = Partial<Record<SupplyId, number>>;

const IS_ID = new Set<string>(SUPPLY_IDS);
const isSupplyId = (s: unknown): s is SupplyId => typeof s === 'string' && IS_ID.has(s);

/** 📯 LE COR DE RETRAITE, RETIRÉ (v1.242.0, demandé : « ça n'a pas trop d'intérêt ») : il
 *  gardait 50 % du butin d'un camp perdu. Chaque cor encore en stock (ou dans un butin de la
 *  boîte 📬) devient, à la relecture, UN consommable par cor (`RETIRED_PACK`), tiré comme un
 *  butin (`pickSupply`). ⚠️ Graine = le stock lui-même : relire deux fois le même stock avant
 *  son écriture rend le même pack. */
const RETIRED_ID = 'cor';
const RETIRED_PACK = 1;

function stockSeed(o: Record<string, unknown>): number {
  let h = 2166136261;
  for (const k of Object.keys(o).sort())
    for (const ch of `${k}=${String(o[k])};`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0 || 1;
}

/** Relit un stock venu du JSONB : ids inconnus écartés, comptes entiers et positifs ; un cor
 *  de retraite (retiré) est converti en un autre consommable, 1 pour 1. */
export function normalizeSupplies(v: unknown): SupplyStock {
  const out: SupplyStock = {};
  if (!v || typeof v !== 'object') return out;
  const o = v as Record<string, unknown>;
  for (const [k, n] of Object.entries(o)) {
    if (!isSupplyId(k) || typeof n !== 'number' || !Number.isFinite(n)) continue;
    const c = Math.floor(n);
    if (c > 0) out[k] = c;
  }
  const cor = o[RETIRED_ID];
  const retired = typeof cor === 'number' && Number.isFinite(cor) ? Math.floor(cor) : 0;
  if (retired > 0) {
    const next = mulberry32(stockSeed(o));
    for (let i = 0; i < retired * RETIRED_PACK; i++) {
      const id = pickSupply(next());
      out[id] = (out[id] ?? 0) + 1;
    }
  }
  return out;
}

/** Ajoute un butin au stock. Rend le MÊME objet quand il n'y a rien à ajouter. */
export function addSupplies(stock: SupplyStock, gained: SupplyStock | undefined): SupplyStock {
  const g = normalizeSupplies(gained);
  const ids = Object.keys(g) as SupplyId[];
  if (!ids.length) return stock;
  const out = { ...stock };
  for (const id of ids) out[id] = (out[id] ?? 0) + g[id]!;
  return out;
}

/** Retire UN de chaque consommable choisi. `null` si l'un d'eux manque (ou est en double) :
 *  on ne part pas avec un objet qu'on n'a pas. */
export function takeSupplies(stock: SupplyStock, ids: readonly SupplyId[]): SupplyStock | null {
  if (new Set(ids).size !== ids.length) return null;
  const out = { ...stock };
  for (const id of ids) {
    const n = out[id] ?? 0;
    if (n < 1) return null;
    if (n === 1) delete out[id];
    else out[id] = n - 1;
  }
  return out;
}

/** Les effets d'un jeu de consommables, prêts à appliquer. ⚠️ Un doublon ne compte qu'une
 *  fois — la règle « un de chaque type » tient même si un appelant l'oublie. */
export interface SupplyFx {
  speed: number;
  scout: number;
  haul: number;
  /** 🩹 La trousse : aucune blessure, une sortie rentre à son point de départ. */
  medkit: boolean;
  guardMult: number;
  pv: number;
  dmg: number;
  riftFoeMult: number;
  riftBossMult: number;
}

export function supplyFx(ids: readonly SupplyId[] | undefined): SupplyFx {
  const on = new Set(ids ?? []);
  return {
    speed: on.has('rations') ? SUPPLY.speed : 0,
    scout: on.has('carte') ? SUPPLY.scout : 0,
    haul: on.has('bats') ? SUPPLY.haul : 0,
    medkit: on.has('trousse'),
    guardMult: on.has('fumigene') ? SUPPLY.guardMult : 1,
    pv: on.has('potion') ? SUPPLY.pv : 0,
    dmg: on.has('pierre') ? SUPPLY.dmg : 0,
    riftFoeMult: on.has('lanterne') ? SUPPLY.riftFoeMult : 1,
    riftBossMult: on.has('lanterne') ? SUPPLY.riftBossMult : 1,
  };
}

/** 🧪🪨 Un combattant renforcé par la potion (PV) et la pierre (dégâts). Rend le MÊME objet
 *  sans l'un ni l'autre. */
export function boostCombatant(c: Combatant, fx: Pick<SupplyFx, 'pv' | 'dmg'>): Combatant {
  if (!fx.pv && !fx.dmg) return c;
  return {
    ...c,
    pv: Math.max(1, Math.round(c.pv * (1 + fx.pv))),
    damage: Math.max(1, Math.round(c.damage * (1 + fx.dmg))),
  };
}

/** Ce que le voyage offre aux consommables — de quoi dire lesquels servent à quelque chose. */
export interface SupplyTarget {
  type: PoiType;
  /** Le lieu se combat (camp, faille, bande, récolte gardée). */
  fights: boolean;
  /** C'est un lieu de RÉCOLTE (`HARVEST_TYPES`). ⚠️ Fourni par l'appelant (`supplyTarget`) :
   *  une copie locale de la liste avait oublié le filon (v1.8.4). */
  harvest: boolean;
  hero: boolean;
  /** Champions envoyés (le héros non compris). */
  escort: number;
}

const CAMPS = new Set<PoiType>(['camp', 'lair', 'den']);
/** Les lieux dont le butin n'est PAS une cargaison (sceaux, consommables trouvés sur place). */
const NO_CARGO = new Set<PoiType>(['ruins', 'fallen']);

/**
 * Pourquoi ce consommable ne servirait à RIEN sur ce voyage — `null` s'il sert.
 * ⚠️ L'écran grise la tuile ET dit pourquoi : emporter un objet qui ne fait rien le
 * gaspillerait, et un gris sans raison se lit comme une panne (leçon du gris de la carte).
 */
export function supplyUselessWhy(id: SupplyId, t: SupplyTarget): string | null {
  const harvest = t.harvest;
  // 🗡️ Une équipe SANS le héros traverse des embuscades sur la route d'une récolte, gardée ou
  // non (`resolveCaravan`) : potion, pierre et trousse y servent aussi.
  const road = harvest && !t.hero && t.escort > 0;
  const combat = t.fights || road;
  switch (id) {
    case 'rations':
      return null;
    case 'potion':
    case 'pierre':
      return combat ? null : 'aucun combat ici';
    case 'trousse':
      // 🤕 Le héros aussi peut revenir blessé d'une défaite (2026-10-07) : utile dès qu'on combat.
      return combat ? null : 'aucun combat ici';
    case 'fumigene':
      return CAMPS.has(t.type) || (harvest && t.fights) ? null : 'ni camp ni gardes ici';
    case 'carte':
      return !harvest
        ? 'seulement sur la route d’une récolte'
        : t.hero
          ? 'sans effet avec le héros'
          : null;
    case 'bats':
      return !harvest
        ? 'seulement sur un lieu de récolte'
        : NO_CARGO.has(t.type)
          ? 'rien à charger ici'
          : null;
    case 'lanterne':
      return t.type === 'rift' ? null : 'seulement dans une faille';
    case 'sceau':
      return 'se pose sur une faille, depuis sa fiche';
    case 'palissade':
    case 'bastion':
      return 'se pose sur un lieu fixe tenu, depuis sa fiche';
    case 'sel':
      return 's’utilise à l’atelier, sur un camp éteint';
    case 'boost5':
    case 'boost10':
    case 'boost15':
    case 'boost30':
    case 'boost60':
      return 's’utilise sur un voyage en cours';
    case 'tome100':
    case 'tome250':
    case 'tome600':
    case 'tome1500':
    case 'tome4000':
      return 's’ouvre sur un champion, depuis sa fiche';
  }
}

/** Butin d'un voyage : TROIS tirages indépendants — au plus un consommable (« tout
 *  partout », `pickSupply`), au plus un boost de vitesse (`pickBoost`), au plus un tome d'XP
 *  (`pickTome`). Un voyage peut donc rendre les trois.
 *  ⚠️ Tiré sur la graine du voyage : déterministe, chaque drop sur SON générateur (aucun ne
 *  décale l'autre, ni un autre tirage de la résolution). */
export function rollSupplyDrop(
  seed: number,
  /** 🌗 Condition d'île « Marchand itinérant » : multiplie la chance du CONSOMMABLE (pas des
   *  boosts ni des tomes). ⚠️ Même tirage, seuil plus haut : un drop obtenu à ×1 l'est aussi
   *  à ×2, et le consommable choisi ne change pas. */
  chanceMult = 1,
): SupplyStock {
  const out: SupplyStock = {};
  const roll = (salt: number, chance: number, pick: (r: number) => SupplyId) => {
    const next = mulberry32((seed ^ salt) >>> 0 || 1);
    if (next() < chance) out[pick(next())] = 1;
  };
  roll(0x2f6b0a13, Math.min(1, SUPPLY.dropChance * chanceMult), pickSupply);
  roll(0x5be0cd19, SUPPLY.boostDropChance, pickBoost);
  roll(0x1f83d9ab, SUPPLY.tomeDropChance, pickTome);
  return out;
}

/**
 * 🧿 LE SCEAU DE BRÈCHE — rend 24 h de répit à une faille.
 *
 * ⚠️ On RECULE SON ÂGE (`spawnedAt`, et `expiresAt` avec lui) au lieu d'ajouter une règle :
 * tout ce qui dépend de l'âge d'une faille le lit déjà (`riftMaturity`, `riftOverflows`,
 * l'effectif) — le débordement est donc repoussé ET l'effectif rajeunit d'un jour, sans
 * qu'aucun calcul ait à connaître le sceau. Une seule fois par faille (`sealed`), sinon un
 * stock suffirait à ne jamais laisser une faille déborder.
 * Rend `null` si ce n'est pas une faille, ou si elle est déjà scellée.
 */
export function sealRift<P extends Pick<Poi, 'type' | 'spawnedAt' | 'expiresAt' | 'sealed'>>(
  p: P,
): P | null {
  if (p.type !== 'rift' || p.sealed) return null;
  return {
    ...p,
    spawnedAt: p.spawnedAt + SUPPLY.sealMs,
    expiresAt: p.expiresAt + SUPPLY.sealMs,
    sealed: true,
  };
}
