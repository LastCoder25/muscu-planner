// gouffre.ts — 🕳️ LE GOUFFRE : le donjon à étages des CHAMPIONS, sur la carte.
//
// Une équipe de 1 à 3 champions (jamais le héros) y CAMPE et descend seule, un étage par heure.
// On revient voir, relever les fatigués, rappeler. Il est de passage (~10 jours) ; ses étages
// franchis restent acquis jusqu'à sa disparition ; un coffre tous les 5 étages, payé UNE fois.
//
// ## Les règles qui tiennent le reste
//
// 1. ⚠️ **RIEN NE DÉPEND DE L'HEURE OÙ L'APP S'OUVRE.** Les étages se jouent aux instants PRÉVUS
//    (`clock` + 1 h), avec une graine tirée de l'id, de l'étage et de la tentative. Régler deux
//    fois ne change rien, et une longue absence donne exactement ce que donnent dix ticks.
// 2. ⚠️ **ON RÈGLE AVANT DE CHANGER.** Relever, rappeler, partir : l'appelant passe d'abord par
//    `settleGouffre(…, now)`. Et l'équipe combat avec un INSTANTANÉ de ses combattants
//    (`GouffreCamper.unit`) : une pièce changée aujourd'hui ne rejoue pas les étages d'hier.
// 3. ⚠️ **L'USURE RESTE** (`wear`) : aucun regain de PV sur place, et un champion retiré ne
//    revient pas frais dans CE Gouffre. Il est à pleine forme partout ailleurs. C'est la
//    profondeur du VIVIER qui décide, pas le temps (30 étages = 30 h sur 240).
// 4. ⚠️ **IL NE VIT PAS DANS `map.pois`** mais dans `map.archipel.gouffre` : `advanceWorld`
//    reconstruit la carte et perdrait un champ posé à côté, et tout ce qui parcourt les lieux
//    (planificateur 🪄, quotas, embuscades) l'ignore par construction.
// 5. Les combats sont ceux des failles (`riftBout`, `riftFoe`) : aucun second moteur.

import { mulberry32, seedOf, survivalOf, type Combatant } from './combat';
import { HERO_UNIT_ID, partyAllies, spareInjured, type EscortKit } from './caravan';
import {
  ARCHIPEL_TRAVEL_LEVEL,
  drawSite,
  harvestGold,
  mapReach,
  type ExpeditionMap,
  type ExpeditionMessage,
  type PartyResult,
  type Poi,
} from './expedition';
import { mapPlayerLevel } from './archipelago';
import { EMBER } from './islandConquest';
import { interpolate } from './proceduralContent';
import { TOWN } from './islandShape';
import { fuseUnits, type SkirmishUnit } from './skirmish';
import {
  bossReplaySteps,
  RIFT_BOSS_STEPS,
  riftBout,
  riftFoe,
  riftFoeIdentity,
  weakened,
  type RiftBossReplay,
} from './rift';
import type { RaidFaction } from './raid';
import { trialXpBase, SKIRMISH } from './skirmish';
import { grantAdvXp, type Adventurer } from './adventurers';
import type { SupplyStock } from './supplies';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export const GOUFFRE = {
  floors: 30,
  /** Un étage par heure de camp. */
  floorMs: HOUR,
  /** Un gardien, et un coffre, tous les 5 étages. */
  bossEvery: 5,
  lifeMs: 10 * DAY,
  /** Le suivant arrive 3 à 5 jours après la disparition PRÉVUE du précédent. */
  gapMinMs: 3 * DAY,
  gapMaxMs: 5 * DAY,
  seats: 3,
  /** Le premier attend qu'on ait de quoi envoyer une équipe. */
  minRoster: 3,
  /** Un seul champion sous cette part de ses PV arrête l'équipe, et n'entre plus. */
  stopAt: 0.35,
  /** Force d'un ennemi de l'étage 1 (croissance : `GOUFFRE_GROW`) (× un premier monstre de
   *  faille du même niveau). Le gardien a sa propre échelle : il pèse déjà quatre corps.
   *  ⚠️ Des monstres COSTAUDS dès le premier étage, qui durcissent peu : c'est l'USURE qui
   *  arrête. Faibles au départ et vite durs (mesuré, 0,5 puis +5 % par étage), la première
   *  équipe allait à 25 et les suivantes butaient toutes sur le même mur : relever ne
   *  servait à rien. */
  foeBase: 1.35,
  bossBase: 0.32,
  /** L'or d'un coffre : cette part d'une mine de son niveau. */
  goldMult: 0.3,
  /** 🎓 L'XP d'un étage franchi, pour chaque champion présent : cette part d'une épreuve.
   *  Mesuré (équipe de référence, niveaux 3 à 80) : 18 à 60 % de l'XP par heure d'un camp
   *  pris en équipe ; une descente de 14 étages vaut 9 à 13 % d'un niveau. */
  xpShare: 0.1,
} as const;

/**
 * Le réglage par niveau, bisecté pour qu'une équipe de RÉFÉRENCE (trois champions du niveau,
 * équipés) s'arrête en moyenne à l'étage 14, à tous les niveaux. `RIFT_RELIEF` ne suffit pas :
 * il est calé sur treize combats d'affilée AVEC regain de PV et vol de vie.
 * La profondeur atteinte dépend aussi de `GOUFFRE_GROW` (mesures là-bas). Calé avec 1,2 % par
 * étage, une équipe de référence s'arrêtait d'elle-même 1 999 fois sur 2 000, sans tomber.
 */
const GOUFFRE_RELIEF: [number, number][] = [
  [1, 0.7],
  [8, 0.7],
  [9, 1.18],
  [10, 1.18],
  [11, 1.09],
  [20, 1.08],
  [21, 0.96],
  [30, 1.022],
  [40, 1.19],
  [41, 1.18],
  [50, 1.15],
  [51, 1.02],
  [60, 1.07],
  [61, 1.14],
  [90, 1.17],
  [100, 1.15],
];

/** Croissance de la force par étage. ⚠️ Plus raide sous le niveau 9 : la 2ᵉ et la 3ᵉ équipe y
 *  valent la première (90 % du niveau 5, c'est encore 5), et trois équipes touchaient le fond
 *  neuf fois sur dix. À +4 %, jamais ; quatre équipes, 4 à 80 % du temps. Niveaux 9 à 30 durcis (v1.445.1, demandé) :
 *  avec 1,2 %, quatre équipes y touchaient le fond 15 à 73 % du temps ; désormais 0 à 10 %, et
 *  deux équipes vont à l’étage 16 à 19 (80 Gouffres sondés sur une île sans plafond).
 *  Niveau 31 et plus durci à son tour (v1.447.0, demandé) : à 1,2 % partout, quatre équipes
 *  touchaient le fond jusqu’à 48 % du temps (niveau 60) ; désormais 0 à 4 %. ⚠️ Les creux à
 *  1,2 % (41-43, 61-75) sont voulus : la relève y perd un rang (90 % du niveau, c’est le rang
 *  d’en dessous) et les équipes s’y arrêtent déjà plus tôt. */
const GOUFFRE_GROW: [number, number][] = [
  [1, 1.04],
  [8, 1.04],
  [9, 1.018],
  [12, 1.018],
  [20, 1.022],
  [30, 1.022],
  [31, 1.022],
  [35, 1.022],
  [40, 1.018],
  [41, 1.012],
  [43, 1.012],
  [45, 1.018],
  [50, 1.018],
  [51, 1.022],
  [60, 1.022],
  [61, 1.012],
  [70, 1.012],
  [75, 1.012],
  [80, 1.016],
  [90, 1.018],
  [100, 1.016],
];

/** Un champion au Gouffre, en route (`at` > maintenant) ou arrivé. */
interface GouffreCamper {
  id: string;
  /** Son arrivée. */
  at: number;
  /** Son trajet, gardé pour le retour (le retour vaut l'aller). */
  legMs: number;
  /** ⚠️ Son combattant tel qu'il était au dernier règlement (cf. règle 2). */
  unit: SkirmishUnit;
  /** 🎓 L'XP apprise dans cette descente, VERSÉE À SA SORTIE (`release`). ⚠️ Versée étage par
   *  étage, elle changerait son instantané selon le nombre d'ouvertures de l'app. */
  xp?: number;
}

/** Le dernier gardien affronté : le seul combat gardé, pour le rejeu. */
interface GouffreDuel {
  floor: number;
  at: number;
  win: boolean;
  escort: { id: string; name: string }[];
  maxPv: number;
  startPv: number;
  endPv: number;
  boss: RiftBossReplay;
}

export interface GouffreRun {
  id: string;
  /** Niveau de ses monstres, FIGÉ à l'apparition. */
  level: number;
  faction: RaidFaction;
  x: number;
  y: number;
  distNorm: number;
  spawnedAt: number;
  expiresAt: number;
  /** Étages franchis : acquis, jamais refaits. */
  floor: number;
  /** Tentatives perdues : change la graine de l'étage où l'on est tombé. */
  attempt: number;
  /** Le dernier instant réglé de la descente : l'étage suivant tombe à `clock` + 1 h. */
  clock: number;
  team: GouffreCamper[];
  /** Part de PV restante de chaque champion déjà entré (absent = jamais venu). */
  wear: Record<string, number>;
  /** 🔰 Ce qui reste de la barrière de départ (absent = intacte). */
  shield?: number;
  /** ✨ Le Second souffle a servi. */
  stand?: true;
  duel?: GouffreDuel;
  /** La dernière défaite (étage, heure) : dite sur la fiche. */
  fell?: { floor: number; at: number };
}

export interface GouffreState {
  /** Combien sont apparus. */
  n: number;
  /** Le prochain, quand il n'y en a pas (ou après celui-ci). */
  nextAt: number;
  /** 🏅 Record de profondeur, gardé d'un Gouffre à l'autre. */
  best: number;
  lastFaction?: RaidFaction;
  run?: GouffreRun;
  /** 🏠 Les champions en chemin vers la ville : de quoi dessiner leur trajet. */
  returns?: GouffreReturn[];
}

/** Un champion qui rentre : parti à `from` de (`x`, `y`), à la base à `at`. */
export interface GouffreReturn {
  id: string;
  from: number;
  at: number;
  x: number;
  y: number;
}

/** 🏠 Les retours de ces campeurs, partis à `at`. Rappelés en chemin, ils repartent d'où ils
 *  étaient. */
function returnsOf(
  run: Pick<GouffreRun, 'x' | 'y'>,
  out: readonly GouffreCamper[],
  at: number,
): GouffreReturn[] {
  return out.flatMap((c) => {
    const back = homeAt(c, at);
    if (back <= at) return [];
    const share = (back - at) / c.legMs;
    const x = TOWN + (run.x - TOWN) * share;
    const y = TOWN + (run.y - TOWN) * share;
    return [{ id: c.id, from: at, at: back, x, y }];
  });
}

/** Ajoute des retours, en oubliant ceux déjà arrivés à `now` et les précédents des mêmes. */
function addReturns(g: GouffreState, more: readonly GouffreReturn[], now: number): GouffreState {
  if (!more.length) return g;
  const ids = new Set(more.map((r) => r.id));
  const kept = (g.returns ?? []).filter((r) => r.at > now && !ids.has(r.id));
  return { ...g, returns: [...kept, ...more] };
}

/** 🏠 Les équipes qui rentrent à `now`, une par départ et par arrivée. */
export function gouffreReturns(
  g: Pick<GouffreState, 'returns'> | undefined,
  now: number,
): { sentAt: number; returnAt: number; members: string[]; x: number; y: number }[] {
  const trips = new Map<
    string,
    { sentAt: number; returnAt: number; members: string[]; x: number; y: number }
  >();
  for (const r of g?.returns ?? []) {
    if (r.at <= now) continue;
    const key = `${r.from}>${r.at}`;
    const t = trips.get(key);
    if (t) t.members.push(r.id);
    else trips.set(key, { sentAt: r.from, returnAt: r.at, members: [r.id], x: r.x, y: r.y });
  }
  return [...trips.values()];
}

const rngOf = (text: string) => mulberry32(seedOf(text));

const isGuardianFloor = (floor: number): boolean => floor % GOUFFRE.bossEvery === 0;

/** Tous les champions d'un étage : leur nom vient de la règle des failles, leur force d'ici. */
export function gouffreFoe(run: Pick<GouffreRun, 'level' | 'faction'>, floor: number) {
  const boss = isGuardianFloor(floor);
  const mult =
    (boss ? GOUFFRE.bossBase : GOUFFRE.foeBase) *
    interpolate(GOUFFRE_GROW, run.level) ** (floor - 1) *
    interpolate(GOUFFRE_RELIEF, run.level);
  // ⚠️ L'index 0 pour la FORCE (la rampe des failles sature à leur dernier monstre), l'étage
  // pour l'IDENTITÉ : le rejeu la relit avec le même index.
  return {
    ...weakened(riftFoe(run.level, run.faction, 0, boss), mult),
    ...riftFoeIdentity(run.faction, floor - 1, boss),
  };
}

const fightSeed = (run: GouffreRun, floor: number): number =>
  seedOf(`${run.id}:${floor}:${run.attempt}`);

/** La part de PV avec laquelle un champion entrerait (1 = frais). */
export const gouffreWear = (run: Pick<GouffreRun, 'wear'>, id: string): number => run.wear[id] ?? 1;

/** Trop usé pour y (re)tourner. */
export const gouffreSpent = (run: Pick<GouffreRun, 'wear'>, id: string): boolean =>
  gouffreWear(run, id) < GOUFFRE.stopAt;

/** Où en est l'équipe à l'instant `at`. */
export type GouffreStatus = 'empty' | 'walking' | 'marching' | 'stopped';
export function gouffreStatus(run: GouffreRun, at: number): GouffreStatus {
  if (!run.team.length) return 'empty';
  const here = run.team.filter((c) => c.at <= at);
  if (!here.length) return 'walking';
  return here.some((c) => gouffreSpent(run, c.id)) ? 'stopped' : 'marching';
}

/** L'heure du prochain étage, ou `null` si l'équipe n'avance pas. */
export function nextFloorAt(run: GouffreRun): number | null {
  if (gouffreStatus(run, run.clock) !== 'marching') return null;
  const at = run.clock + GOUFFRE.floorMs;
  return at <= run.expiresAt ? at : null;
}

/** 🥾 Le lieu tel que les règles de trajet le lisent (`partyLegMin`). Jamais posé sur la carte. */
export function gouffrePoi(run: GouffreRun): Poi {
  return {
    id: run.id,
    type: 'rift',
    x: run.x,
    y: run.y,
    distNorm: run.distNorm,
    level: run.level,
    travelLevel: ARCHIPEL_TRAVEL_LEVEL,
    spawnedAt: run.spawnedAt,
    expiresAt: run.expiresAt,
    perilous: false,
  };
}

// ── 🚶 LES CHAMPIONS : posés, libérés ───────────────────────────────────────────────────────

/** Rentrer du Gouffre : il a marché `at − départ` au plus, il remarche autant. */
function homeAt(c: GouffreCamper, at: number): number {
  return at + Math.max(0, Math.min(c.legMs, at - (c.at - c.legMs)));
}

/** Ce que `grantAdvXp` doit savoir pour borner l'XP. */
interface XpCaps {
  pantheonLevel: number;
  heroLevel: number;
}

/** 🎓 L'XP d'UN étage franchi. ⚠️ Même marge que les missions (`carryMargin`) : une recrue
 *  emmenée par deux vétérans n'apprend pas au niveau du Gouffre. */
export const gouffreFloorXp = (level: number, advLevel: number): number =>
  Math.max(
    1,
    Math.round(GOUFFRE.xpShare * trialXpBase(Math.min(level, advLevel + SKIRMISH.carryMargin))),
  );

/** ⚠️ LE SEUL point de sortie : `posted` levé, XP versée, retour à pied daté de l'événement. */
function release(
  advs: Adventurer[],
  runId: string,
  out: readonly GouffreCamper[],
  at: number,
  caps: XpCaps,
  hurt?: { ids: ReadonlySet<string>; ms: number },
): Adventurer[] {
  const byId = new Map(out.map((c) => [c.id, c]));
  if (!byId.size) return advs;
  return advs.map((a) => {
    const c = byId.get(a.id);
    if (!c || a.posted !== runId) return a;
    const { posted: _p, ...rest } = c.xp
      ? grantAdvXp(a, c.xp, caps.pantheonLevel, caps.heroLevel)
      : a;
    void _p;
    const back = homeAt(c, at);
    return {
      ...rest,
      busyUntil: back,
      ...(hurt?.ids.has(a.id) ? { hurtUntil: Math.max(a.hurtUntil ?? 0, back + hurt.ms) } : {}),
    };
  });
}

// ── 🎁 LES COFFRES ──────────────────────────────────────────────────────────────────────────

interface GouffreLoot {
  runes: number;
  /** Sel de cendres (îles 3 et 4), Sceau de brèche ailleurs. */
  salt: number;
}

/**
 * Le lot de chaque palier. ⚠️ Payé une seule fois : c'est l'étage franchi qui fait foi.
 * Mesuré sur un cycle (10 jours + 4 d'attente) : jusqu'à l'étage 20, 7 runes (le Scriptorium à
 * trois copistes en fait 14), 1 Sel, et 0,1 à 3 % de l'or du même temps ; vidé jusqu'au fond,
 * 15 runes et 4 Sels. ⚠️ JAMAIS de pièce d'équipement de champion (décision de l'utilisateur) :
 * elles ne viennent que de l'invocation. Leur place est prise par des runes.
 */
export const GOUFFRE_LOOT: Record<number, GouffreLoot> = {
  5: { runes: 1, salt: 0 },
  10: { runes: 2, salt: 0 },
  15: { runes: 1, salt: 1 },
  20: { runes: 3, salt: 0 },
  25: { runes: 3, salt: 1 },
  30: { runes: 5, salt: 2 },
};

export const gouffreChestId = (runId: string, floor: number): string => `${runId}_f${floor}`;

/** ⚠️ Le Sel ne sert que là où des camps s'éteignent (`desertersGift`, même règle). */
const saltOf = (island: number, n: number): SupplyStock =>
  n <= 0 ? {} : EMBER.islands.has(island) ? { sel: n } : { sceau: n };

export function gouffreChest(
  run: Pick<GouffreRun, 'id' | 'level'>,
  floor: number,
  at: number,
  island: number,
): ExpeditionMessage {
  const loot = GOUFFRE_LOOT[floor]!;
  const last = floor >= GOUFFRE.floors;
  const supplies = saltOf(island, loot.salt);
  return {
    id: gouffreChestId(run.id, floor),
    chest: true,
    title: last ? '🕳️ Le fond du Gouffre' : `🕳️ Coffre du Gouffre, étage ${floor}`,
    level: run.level,
    win: true,
    text: last
      ? 'Ton équipe a touché le fond. Le Gouffre se referme derrière elle.'
      : `Le gardien de l’étage ${floor} est tombé.`,
    gold: Math.round(
      GOUFFRE.goldMult *
        harvestGold(
          { id: gouffreChestId(run.id, floor), type: 'mine', level: run.level },
          undefined,
        ),
    ),
    energy: 0,
    runes: loot.runes,
    ...(Object.keys(supplies).length ? { supplies } : {}),
    key: 0,
    resolvedAt: at,
    claimAt: at,
    claimed: false,
    read: false,
  };
}

// ── ⚔️ LA DESCENTE ──────────────────────────────────────────────────────────────────────────

/** Le groupe présent, et la part de PV avec laquelle il entre. */
function groupOf(run: GouffreRun, here: readonly GouffreCamper[]) {
  const units = here.map((c) => c.unit);
  const fused = fuseUnits(units, 'Équipe');
  // 🩸 Pas de vol de vie au Gouffre : « aucun regain de PV sur place ». Mesuré avec lui, un
  // monstre ordinaire ne coûtait plus rien dès le niveau 12 et l'usure n'existait pas.
  const fighter: Combatant = {
    ...fused,
    lifesteal: 0,
    ...(run.stand ? { lastStand: 0 } : {}),
  };
  let total = 0;
  let left = 0;
  for (const c of here) {
    const s = survivalOf(c.unit.combatant);
    total += s;
    left += s * gouffreWear(run, c.id);
  }
  const pv = Math.max(1, Math.round(fused.pv * (total > 0 ? left / total : 1)));
  return { fighter, maxPv: fused.pv, pv };
}

interface FloorOutcome {
  run: GouffreRun;
  win: boolean;
  here: GouffreCamper[];
}

/** UN étage, à l'instant `at`, avec les champions arrivés. Pur : le même appel rend le même. */
function playFloor(run0: GouffreRun, at: number): FloorOutcome {
  const here = run0.team.filter((c) => c.at <= at);
  const fresh = here.filter((c) => run0.wear[c.id] === undefined);
  // 🔰 Barrière et Second souffle : une fois par descente, rendus par un champion JAMAIS venu.
  // Les rendre à chaque relève ferait d'un aller-retour une recharge.
  const run: GouffreRun = { ...run0, wear: { ...run0.wear } };
  if (fresh.length) {
    delete run.shield;
    delete run.stand;
    for (const c of fresh) run.wear[c.id] = 1;
  }
  const floor = run.floor + 1;
  const boss = isGuardianFloor(floor);
  const foe = gouffreFoe(run, floor);
  const { fighter, maxPv, pv } = groupOf(run, here);
  const barrier = !!fighter.startShield;
  const res = riftBout(fighter, foe, pv, barrier ? run.shield : undefined, fightSeed(run, floor));
  if (barrier && res.shield !== undefined) run.shield = res.shield;
  if (res.lastStandUsed) run.stand = true;
  // ⚠️ JAMAIS PLUS qu'à l'entrée : le vol de vie soigne pendant le combat, il ne rend pas des
  // forces au camp (« aucun regain de PV sur place »).
  const end = res.win ? Math.min(pv, Math.max(1, res.log.at(-1)?.playerPv ?? pv)) : 0;
  for (const c of here) run.wear[c.id] = round4(run.wear[c.id]! * (end / pv));
  run.clock = at;
  if (boss)
    run.duel = {
      floor,
      at,
      win: res.win,
      escort: here.map((c) => ({ id: c.id, name: c.unit.name })),
      maxPv,
      startPv: pv,
      endPv: end,
      boss: { maxPv: foe.pv, steps: bossReplaySteps(res.log, RIFT_BOSS_STEPS) },
    };
  if (res.win) {
    run.floor = floor;
    const ids = new Set(here.map((c) => c.id));
    run.team = run.team.map((c) =>
      ids.has(c.id) ? { ...c, xp: (c.xp ?? 0) + gouffreFloorXp(run.level, c.unit.level) } : c,
    );
  } else {
    run.attempt++;
    run.fell = { floor, at };
  }
  return { run, win: res.win, here };
}

const round4 = (v: number): number => Math.round(v * 10_000) / 10_000;

export interface GouffreContext extends XpCaps {
  now: number;
  advs: Adventurer[];
  /** Durée d'infirmerie (`caravanHurtMs` × hospice). */
  hurtMs: number;
  island: number;
}

export interface GouffreSettled {
  g: GouffreState;
  advs: Adventurer[];
  messages: ExpeditionMessage[];
}

/** Les campeurs qui n'existent plus dans le vivier (ou qu'un autre geste a déjà repris) quittent
 *  l'équipe ; un champion « posé » au Gouffre sans y être rentre. Les deux sens, sinon un
 *  champion resterait occupé pour toujours. */
function heal(g: GouffreState, advs: Adventurer[]): { g: GouffreState; advs: Adventurer[] } {
  const run = g.run;
  const byId = new Map(advs.map((a) => [a.id, a]));
  const team = run?.team.filter((c) => byId.get(c.id)?.posted === run.id) ?? [];
  const inTeam = new Set(team.map((c) => c.id));
  const ghost = (a: Adventurer) => isGouffreId(a.posted) && !inTeam.has(a.id);
  return {
    g: run && team.length !== run.team.length ? { ...g, run: { ...run, team } } : g,
    advs: advs.some(ghost)
      ? advs.map((a) => {
          if (!ghost(a)) return a;
          const { posted: _p, ...rest } = a;
          void _p;
          return rest;
        })
      : advs,
  };
}

const GOUFFRE_ID = 'gouffre_';
export const isGouffreId = (id: string | undefined): boolean => !!id?.startsWith(GOUFFRE_ID);

/** L'arrivée du suivant : comptée depuis la disparition PRÉVUE, même s'il a été vidé avant —
 *  finir tôt ne fait pas venir le prochain plus vite. */
function nextGouffreAt(run: Pick<GouffreRun, 'id' | 'expiresAt'>): number {
  const r = rngOf(`${run.id}:next`)();
  return Math.round(run.expiresAt + GOUFFRE.gapMinMs + r * (GOUFFRE.gapMaxMs - GOUFFRE.gapMinMs));
}

/**
 * ⏱️ RÉGLER jusqu'à `now` : étages écoulés, coffres, chute, disparition. Idempotent ; rend les
 * MÊMES références quand rien n'a bougé (l'appelant n'écrit pas à vide).
 */
export function settleGouffre(g0: GouffreState, ctx: GouffreContext): GouffreSettled {
  const healed = heal(g0, ctx.advs);
  let { g, advs } = healed;
  const messages: ExpeditionMessage[] = [];
  let run = g.run;
  if (!run) return { g, advs, messages };
  const limit = Math.min(ctx.now, run.expiresAt);
  let changed = false;
  for (;;) {
    if (gouffreStatus(run, run.clock) !== 'marching') {
      // Personne ne marche : seule une ARRIVÉE peut relancer la descente, à son heure.
      const { clock } = run;
      const arrival = Math.min(...run.team.filter((c) => c.at > clock).map((c) => c.at));
      if (arrival > limit) break;
      run = { ...run, clock: arrival };
      changed = true;
      continue;
    }
    const at = run.clock + GOUFFRE.floorMs;
    if (at > limit) break;
    const f = playFloor(run, at);
    run = f.run;
    changed = true;
    if (f.win) {
      if (GOUFFRE_LOOT[run.floor]) messages.push(gouffreChest(run, run.floor, at, ctx.island));
      if (run.floor < GOUFFRE.floors) continue;
      // Le fond : tout le monde rentre, le Gouffre se referme.
      return close(g, run, advs, messages, at, ctx);
    }
    // 💀 Tombée : infirmerie datée de l'étage, tout le monde est libéré (les suivants en route
    // continuent : ils arriveront dans un camp vide).
    const ids = f.here.map((c) => c.id);
    const roster = advs.filter((a) => ids.includes(a.id));
    const hurt = new Set(
      spareInjured(roster, ids, fightSeed({ ...run, attempt: run.attempt - 1 }, run.floor + 1)),
    );
    advs = release(advs, run.id, f.here, at, ctx, { ids: hurt, ms: ctx.hurtMs });
    g = addReturns(g, returnsOf(run, f.here, at), at);
    run = { ...run, team: run.team.filter((c) => !ids.includes(c.id)) };
  }
  if (ctx.now >= run.expiresAt) return close(g, run, advs, messages, run.expiresAt, ctx);
  if (changed) g = { ...g, run, best: Math.max(g.best, run.floor) };
  return { g, advs, messages };
}

function close(
  g: GouffreState,
  run: GouffreRun,
  advs: Adventurer[],
  messages: ExpeditionMessage[],
  at: number,
  caps: XpCaps,
): GouffreSettled {
  const { run: _r, ...rest } = addReturns(g, returnsOf(run, run.team, at), at);
  void _r;
  return {
    g: {
      ...rest,
      best: Math.max(g.best, run.floor),
      lastFaction: run.faction,
      nextAt: nextGouffreAt(run),
    },
    advs: release(advs, run.id, run.team, at, caps),
    messages,
  };
}

// ── 👥 L'ÉQUIPE ─────────────────────────────────────────────────────────────────────────────

/** Pourquoi ce changement d'équipe est refusé, ou `null`. SOURCE UNIQUE écran / store.
 *  ⚠️ La disponibilité (`advAvailable`) se vérifie chez l'appelant, qui connaît le vivier. */
export function gouffreTeamBlocker(
  run: GouffreRun | undefined,
  out: readonly string[],
  add: readonly string[],
  now: number,
): string | null {
  if (!run || now >= run.expiresAt) return 'Le Gouffre a disparu.';
  if (!out.length && !add.length) return 'Choisis au moins un champion.';
  const stay = run.team.filter((c) => !out.includes(c.id));
  if (stay.length + add.length > GOUFFRE.seats) return `${GOUFFRE.seats} champions au plus.`;
  if (add.some((id) => id === HERO_UNIT_ID)) return 'Le héros ne descend pas au Gouffre.';
  if (add.some((id) => stay.some((c) => c.id === id))) return 'Déjà au Gouffre.';
  if (add.some((id) => gouffreSpent(run, id))) return 'Trop épuisé pour ce Gouffre.';
  return null;
}

/**
 * 🔁 CHANGER L'ÉQUIPE à `now` : `out` rentre à pied, `add` part. ⚠️ L'état doit être RÉGLÉ à
 * `now` avant (cf. règle 2) — sinon les étages déjà écoulés se joueraient avec la nouvelle.
 */
export function changeGouffreTeam(
  run: GouffreRun,
  advs: Adventurer[],
  out: readonly string[],
  add: readonly { adv: Adventurer; legMs: number }[],
  kit: EscortKit,
  { now, ...caps }: XpCaps & { now: number },
): { run: GouffreRun; advs: Adventurer[]; back: GouffreReturn[] } {
  // Une relève part : la dernière défaite n'est plus la nouvelle du jour.
  const { fell: _f, ...rest } = run;
  void _f;
  const leaving = run.team.filter((c) => out.includes(c.id));
  const marching = gouffreStatus(run, now) === 'marching';
  const joining: GouffreCamper[] = add.map((x) => ({
    id: x.adv.id,
    at: now + x.legMs,
    legMs: x.legMs,
    unit: partyAllies([x.adv], kit, null)[0]!,
  }));
  const byId = new Map(joining.map((c) => [c.id, c]));
  return {
    run: {
      ...(joining.length ? rest : run),
      team: [...run.team.filter((c) => !out.includes(c.id)), ...joining],
      // L'équipe était arrêtée : le temps d'attente ne se rattrape pas en étages.
      ...(marching ? {} : { clock: Math.max(run.clock, now) }),
    },
    advs: release(advs, run.id, leaving, now, caps).map((a) => {
      const c = byId.get(a.id);
      return c ? { ...a, posted: run.id, busyUntil: c.at } : a;
    }),
    back: returnsOf(run, leaving, now),
  };
}

/** 🥾 Les équipes EN MARCHE vers le Gouffre à `now`, une par départ (même heure d'arrivée) :
 *  de quoi dessiner leur trajet sur la carte. Arrivées, elles ne sont plus des voyageurs. */
export function gouffreWalks(
  run: Pick<GouffreRun, 'team'>,
  now: number,
): { sentAt: number; arriveAt: number; members: string[] }[] {
  const byArrival = new Map<number, { sentAt: number; arriveAt: number; members: string[] }>();
  for (const c of run.team) {
    if (c.at <= now) continue;
    const walk = byArrival.get(c.at);
    if (walk) walk.members.push(c.id);
    else byArrival.set(c.at, { sentAt: c.at - c.legMs, arriveAt: c.at, members: [c.id] });
  }
  return [...byArrival.values()];
}

/** Deux combattants identiques ? ⚠️ Champ par champ : la base (jsonb) réordonne les clés. */
function sameUnit(a: SkirmishUnit, b: SkirmishUnit): boolean {
  if (a.name !== b.name || a.emoji !== b.emoji || a.level !== b.level) return false;
  const x = a.combatant as unknown as Record<string, unknown>;
  const y = b.combatant as unknown as Record<string, unknown>;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => x[k] === y[k]);
}

/** 🗡️ Reprendre l'instantané des campeurs, APRÈS règlement : équipement, runes, niveau et éveil
 *  changés comptent pour les étages À VENIR seulement. Même référence si rien n'a bougé. */
export function refreshGouffre(g: GouffreState, advs: Adventurer[], kit: EscortKit): GouffreState {
  if (!g.run?.team.length) return g;
  const byId = new Map(advs.map((a) => [a.id, a]));
  let moved = false;
  const team = g.run.team.map((c) => {
    const adv = byId.get(c.id);
    const unit = adv && partyAllies([adv], kit, null)[0];
    if (!unit || sameUnit(unit, c.unit)) return c;
    moved = true;
    return { ...c, unit };
  });
  return moved ? { ...g, run: { ...g.run, team } } : g;
}

// ── 🗺️ SUR LA CARTE ─────────────────────────────────────────────────────────────────────────

const FACTIONS: readonly RaidFaction[] = ['bandits', 'betes', 'mortsvivants'];

const gouffreIdOf = (map: Pick<ExpeditionMap, 'seed'>, n: number): string =>
  `${GOUFFRE_ID}${map.seed}_${n}`;

function spawnRun(map: ExpeditionMap, g: GouffreState, playerLevel: number): GouffreRun {
  const id = gouffreIdOf(map, g.n);
  const rng = rngOf(`${id}:spawn`);
  const pool = FACTIONS.filter((f) => f !== g.lastFaction);
  const faction = pool[Math.floor(rng() * pool.length)]!;
  return {
    id,
    level: Math.max(1, mapPlayerLevel(map, playerLevel)),
    faction,
    ...drawSite(map, rng, mapReach(map, 1)),
    spawnedAt: g.nextAt,
    expiresAt: g.nextAt + GOUFFRE.lifeMs,
    floor: 0,
    attempt: 0,
    clock: g.nextAt,
    team: [],
    wear: {},
  };
}

export interface GouffreTick {
  map: ExpeditionMap;
  advs: Adventurer[];
  messages: ExpeditionMessage[];
}

/**
 * 🕳️ LE TICK DU GOUFFRE : régler, rafraîchir, faire apparaître. ⚠️ Un générateur À PART (id et
 * numéro), jamais `SPAWN_TABLE` ni `spawnCount` : mêmes apparitions de lieux (id et type)
 * qu'avant. Leur PLACE, elle, peut changer : `drawSite` les écarte du Gouffre, et chaque essai de
 * plus consomme le tirage de ce lieu (donc aussi son niveau).
 * Rend les mêmes références si rien ne change.
 */
export function tickGouffre(
  map: ExpeditionMap,
  playerLevel: number,
  kit: EscortKit,
  ctx0: Omit<GouffreContext, 'island'>,
): GouffreTick {
  // ⛵ ⚠️ JAMAIS AU-DELÀ DU DÉBARQUEMENT : tous les champions débarquent avec le héros. App fermée
  // pendant la traversée, l'équipe descendait encore des heures après l'avoir suivi.
  const ctx = { ...ctx0, now: Math.min(ctx0.now, map.crossing?.arriveAt ?? Infinity) };
  const a = map.archipel;
  if (!a) return { map, advs: ctx.advs, messages: [] };
  if (!a.gouffre && ctx.advs.length < GOUFFRE.minRoster)
    return { map, advs: ctx.advs, messages: [] };
  const g0: GouffreState = a.gouffre ?? { n: 0, nextAt: ctx.now, best: 0 };
  const settled = settleGouffre(g0, { ...ctx, island: a.island });
  let { advs } = settled;
  let g = refreshGouffre(settled.g, advs, kit);
  if (map.crossing && ctx0.now >= map.crossing.arriveAt && g.run?.team.length) {
    // Ils débarquent avec le héros : leur XP d'abord, et aucun chemin de retour (`legMs` 0).
    const team = g.run.team.map((c) => ({ ...c, at: Math.min(c.at, ctx.now), legMs: 0 }));
    advs = release(advs, g.run.id, team, ctx.now, ctx);
    g = { ...g, run: { ...g.run, team: [] } };
  }
  while (!g.run && ctx.now >= g.nextAt) {
    const run = spawnRun(map, g, playerLevel);
    // ⏳ Passé et disparu pendant l'absence : on compte, on ne le montre pas.
    g =
      run.expiresAt <= ctx.now
        ? { ...g, n: g.n + 1, lastFaction: run.faction, nextAt: nextGouffreAt(run) }
        : { ...g, n: g.n + 1, run };
  }
  return {
    map: g === a.gouffre ? map : { ...map, archipel: { ...a, gouffre: g } },
    advs,
    messages: settled.messages,
  };
}

/** Remplacer l'état du Gouffre sur la carte. */
export const withGouffre = (
  map: ExpeditionMap,
  run: GouffreRun,
  back: readonly GouffreReturn[] = [],
): ExpeditionMap => ({
  ...map,
  archipel: {
    ...map.archipel!,
    gouffre: { ...addReturns(map.archipel!.gouffre!, back, back[0]?.from ?? 0), run },
  },
});

/**
 * ⛵ LE GOUFFRE SUIT LE JOUEUR D'UNE ÎLE À L'AUTRE : retiré de l'île quittée (qui se fige), il
 * se repose sur l'île d'arrivée avec ses étages, son usure et son record. ⚠️ Son équipe a été
 * réglée puis vidée : tous les champions débarquent avec le héros (`landAdventurers`).
 */
export function takeGouffre(map: ExpeditionMap): {
  map: ExpeditionMap;
  g: GouffreState | undefined;
} {
  if (!map.archipel?.gouffre) return { map, g: undefined };
  const { gouffre: full, ...archipel } = map.archipel;
  const { returns: _w, ...gouffre } = full;
  void _w;
  return {
    map: { ...map, archipel },
    g: gouffre.run ? { ...gouffre, run: { ...gouffre.run, team: [] } } : gouffre,
  };
}
export function placeGouffre(map: ExpeditionMap, g: GouffreState | undefined): ExpeditionMap {
  if (!g || !map.archipel) return map;
  const run = g.run && {
    ...g.run,
    ...drawSite(map, rngOf(`${g.run.id}:isle:${map.archipel.island}`), mapReach(map, 1)),
  };
  return { ...map, archipel: { ...map.archipel, gouffre: run ? { ...g, run } : g } };
}

// ── 🔔 CE QUI VIENT ─────────────────────────────────────────────────────────────────────────

/** Quand l'équipe s'arrêtera (fatigue OU chute), en rejouant la descente d'avance. `null` : elle
 *  ne marche pas, ou tient jusqu'au bout. ⚠️ L'issue ne se dit pas : seule l'heure sert. */
export function gouffreStopAt(run0: GouffreRun): number | null {
  let run = run0;
  if (gouffreStatus(run, run.clock) === 'walking')
    run = { ...run, clock: Math.min(...run.team.map((c) => c.at)) };
  while (run.floor < GOUFFRE.floors) {
    if (gouffreStatus(run, run.clock) !== 'marching') return run === run0 ? null : run.clock;
    const at = run.clock + GOUFFRE.floorMs;
    if (at > run.expiresAt) return null;
    const f = playFloor(run, at);
    if (!f.win) return at;
    run = f.run;
  }
  return run.clock;
}

/** 🔔 Ce que les notifications annoncent (`planPushes`). */
export interface GouffreForecast {
  id: string;
  /** Le prochain Gouffre à s'ouvrir, qu'il y en ait un maintenant ou non. */
  nextId: string;
  nextAt: number;
  stopAt: number | null;
  endAt: number | null;
}
export function gouffreForecast(map: ExpeditionMap | null | undefined): GouffreForecast | null {
  const g = map?.archipel?.gouffre;
  if (!map || !g) return null;
  return {
    id: g.run?.id ?? '',
    nextId: gouffreIdOf(map, g.n),
    nextAt: g.run ? nextGouffreAt(g.run) : g.nextAt,
    stopAt: g.run ? gouffreStopAt(g.run) : null,
    endAt: g.run ? g.run.expiresAt - DAY : null,
  };
}

/** 🎬 Le dernier gardien, en la forme que le rejeu des failles sait lire. Jamais déposé dans la
 *  boîte 📬 : il s'y lirait « faille refermée ». */
export function gouffreReplay(run: GouffreRun): PartyResult | null {
  const d = run.duel;
  if (!d) return null;
  return {
    hero: false,
    escort: d.escort.map((e) => e.id),
    faction: run.faction,
    foes: 0,
    slain: 0,
    kills: {},
    heroKills: 0,
    xp: {},
    hurt: [],
    journal: [],
    win: d.win,
    rift: {
      level: run.level,
      start: d.floor - 1,
      maxPv: d.maxPv,
      startPv: d.startPv,
      pvTrail: [d.endPv],
      boss: d.boss,
      floor: d.floor,
    },
  };
}
