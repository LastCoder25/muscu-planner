// muscleVolume.ts — 📊 LE VOLUME PAR MUSCLE d'un plan de Défi 360, travail indirect compris.
//
// Une série compte 1 pour le muscle principal et ½ pour chaque muscle qui aide (`creditSets`,
// la règle de l'onglet Équilibre). Les groupes du 360, eux, sont des mouvements : sans cette
// vue, les tirages et les poussées font déborder les bras sans que rien ne le montre.
//
// Les repères d'ici sont ceux du programme (`computeMuscleTargets`, pensés en séries
// DIRECTES) relevés de ce que les autres exercices apportent. Pur/testable.
import { creditSets } from './bodyBalance';
import { normMuscle } from './muscles';
import { computeMuscleTargets } from './programBuilder';
import { volumeState, type VolumeState } from './volume';
import type { Profile } from './types';

/**
 * Part indirecte attendue, par muscle : `repère indirect compris = repère direct × facteur`.
 * MESURÉ sur la bibliothèque de musculation (131 exercices, 2026-11) : facteur
 * = 1 + ½ × Σ sur les autres muscles P (poids de P × part des exos de P qui citent ce muscle
 * en secondaire) ÷ poids du muscle. Ex. : 65 % des exos du dos et 60 % des pectoraux en
 * font respectivement travailler les biceps et les triceps.
 */
const INDIRECT_FACTOR: Record<string, number> = {
  pectoraux: 1.16,
  dos: 1.24,
  quadriceps: 1.01,
  'ischio-jambiers': 1.23,
  épaules: 1.47,
  biceps: 1.58,
  triceps: 1.77,
  mollets: 1.05,
  abdominaux: 1.09,
};

/** Repères hebdomadaires par muscle, séries indirectes comprises. */
export function balanceTargets(profile: Profile): Record<string, number> {
  return Object.fromEntries(
    Object.entries(computeMuscleTargets(profile)).map(([m, t]) => [
      m,
      Math.round(t * (INDIRECT_FACTOR[m] ?? 1)),
    ]),
  );
}

interface PlanExo {
  primary: string | null | undefined;
  secondary: readonly string[] | null | undefined;
  /** Part de l'exo dans son groupe (1 pour tous = parts égales). */
  weight: number;
}

export interface PlanGroup {
  slot: string;
  /** Séries du groupe sur la durée du défi. */
  sets: number;
  exos: PlanExo[];
  /** Compté autrement qu'en séries : la proposition ne le touche pas. */
  locked?: boolean;
  /** Plancher propre au groupe (au moins 1 série par exo quand chacun a sa cible). */
  min?: number;
}

/** Séries par muscle (clés normalisées) qu'apporte le plan. */
export function projectMuscleVolume(groups: readonly PlanGroup[]): Record<string, number> {
  const tally: Record<string, number> = {};
  for (const g of groups) {
    const all = g.exos.reduce((a, e) => a + e.weight, 0);
    if (!(all > 0)) continue;
    for (const e of g.exos)
      creditSets(tally, e.primary, e.secondary, (g.sets * e.weight) / all);
  }
  return tally;
}

export interface VolumeRow {
  muscle: string;
  value: number;
  target: number;
  state: VolumeState;
  /** Faux : aucun exercice du menu ne vise ce muscle, même en aide. */
  reachable: boolean;
}

/** Une ligne par repère, dans l'ordre des repères. */
export function volumeRows(
  groups: readonly PlanGroup[],
  targets: Readonly<Record<string, number>>,
): VolumeRow[] {
  const v = projectMuscleVolume(groups);
  return Object.entries(targets)
    .filter(([, target]) => target > 0)
    .map(([muscle, target]) => {
      const raw = v[normMuscle(muscle)] ?? 0;
      return {
        muscle,
        value: Math.round(raw * 10) / 10,
        target,
        state: volumeState(raw / target),
        reachable: raw > 0,
      };
    });
}

/** Écart d'un plan à ses repères : somme des carrés des écarts relatifs. */
function distance(
  groups: readonly PlanGroup[],
  targets: Readonly<Record<string, number>>,
): number {
  const v = projectMuscleVolume(groups);
  return Object.entries(targets).reduce(
    (a, [m, t]) => (t > 0 ? a + (((v[normMuscle(m)] ?? 0) - t) / t) ** 2 : a),
    0,
  );
}

/** Un échange est refusé s'il met un muscle de plus en excès ou en manque, ou aggrave un
 *  excès ou un manque déjà là. */
function aggravates(
  before: readonly PlanGroup[],
  after: readonly PlanGroup[],
  targets: Readonly<Record<string, number>>,
): boolean {
  const a = projectMuscleVolume(before);
  const b = projectMuscleVolume(after);
  return Object.entries(targets).some(([m, t]) => {
    if (!(t > 0)) return false;
    const was = (a[normMuscle(m)] ?? 0) / t;
    const is = (b[normMuscle(m)] ?? 0) / t;
    const state = volumeState(is);
    if (state === 'high') return is > was + 1e-9;
    return state === 'low' && is < was - 1e-9;
  });
}

/** Une proposition reste une retouche : un groupe ne bouge pas de plus de cette part. */
const MAX_SHIFT = 0.4;
/** Un déplacement doit rapprocher des repères d'au moins autant pour être proposé. */
const MIN_GAIN = 0.02;

export interface Rebalance {
  /** Les séries proposées, par groupe (tous les groupes). */
  sets: Record<string, number>;
  moves: { slot: string; from: number; to: number }[];
}

/**
 * Déplace des séries d'un groupe à l'autre, UNE à la fois (le meilleur échange à chaque pas),
 * pour rapprocher chaque muscle de son repère. ⚠️ Le TOTAL ne change jamais : ni la charge de
 * travail de la semaine, ni la prime qui en dépend. `null` si rien ne vaut d'être proposé.
 */
export function suggestRebalance(
  groups: readonly PlanGroup[],
  targets: Readonly<Record<string, number>>,
  minSets: number,
): Rebalance | null {
  const plan = groups.map((g) => ({ ...g }));
  const movable = plan.filter((g) => !g.locked && g.exos.length);
  const bounds = new Map(
    groups.map((g) => [
      g.slot,
      {
        low: Math.min(g.sets, Math.max(minSets, g.min ?? 0, Math.ceil(g.sets * (1 - MAX_SHIFT)))),
        high: Math.floor(g.sets * (1 + MAX_SHIFT)),
      },
    ]),
  );
  let current = distance(plan, targets);
  for (;;) {
    let best: { from: PlanGroup; to: PlanGroup; score: number } | null = null;
    for (const from of movable) {
      if (from.sets <= bounds.get(from.slot)!.low) continue;
      for (const to of movable) {
        if (to === from || to.sets >= bounds.get(to.slot)!.high) continue;
        const next = plan.map((g) =>
          g === from ? { ...g, sets: g.sets - 1 } : g === to ? { ...g, sets: g.sets + 1 } : g,
        );
        if (aggravates(plan, next, targets)) continue;
        const score = distance(next, targets);
        if (!best || score < best.score) best = { from, to, score };
      }
    }
    if (!best || current - best.score < MIN_GAIN) break;
    best.from.sets -= 1;
    best.to.sets += 1;
    current = best.score;
  }
  const moves = plan.flatMap((g, i) =>
    g.sets === groups[i]!.sets ? [] : [{ slot: g.slot, from: groups[i]!.sets, to: g.sets }],
  );
  if (!moves.length) return null;
  return { sets: Object.fromEntries(plan.map((g) => [g.slot, g.sets])), moves };
}

/** Manque total, en séries, sur les muscles que le menu peut atteindre. */
function shortfall(
  groups: readonly PlanGroup[],
  targets: Readonly<Record<string, number>>,
): number {
  const v = projectMuscleVolume(groups);
  return Object.entries(targets).reduce((a, [m, t]) => {
    const got = v[normMuscle(m)] ?? 0;
    return got > 0 ? a + Math.max(0, t - got) : a;
  }, 0);
}

/**
 * AJOUTE des séries, une à la fois, là où elles comblent le plus de manque, jusqu'à ce que
 * chaque muscle visé par le menu atteigne son repère. Contrairement à `suggestRebalance`, le
 * total monte : c'est un choix explicite de l'utilisateur. `null` si rien ne manque.
 */
export function fillTargets(
  groups: readonly PlanGroup[],
  targets: Readonly<Record<string, number>>,
): (Rebalance & { added: number }) | null {
  const plan = groups.map((g) => ({ ...g }));
  const movable = plan.filter((g) => !g.locked && g.exos.length);
  let current = shortfall(plan, targets);
  let added = 0;
  while (current > 1e-6 && added < 500) {
    let best: { group: PlanGroup; score: number } | null = null;
    for (const group of movable) {
      group.sets += 1;
      const score = shortfall(plan, targets);
      group.sets -= 1;
      if (score < current - 1e-9 && (!best || score < best.score)) best = { group, score };
    }
    if (!best) break;
    best.group.sets += 1;
    current = best.score;
    added += 1;
  }
  if (!added) return null;
  const moves = plan.flatMap((g, i) =>
    g.sets === groups[i]!.sets ? [] : [{ slot: g.slot, from: groups[i]!.sets, to: g.sets }],
  );
  return { sets: Object.fromEntries(plan.map((g) => [g.slot, g.sets])), moves, added };
}
