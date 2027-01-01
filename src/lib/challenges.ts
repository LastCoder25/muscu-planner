// challenges.ts — logique pure des défis (aucune dépendance Vue/Supabase).
// Calcul des objectifs par jour selon le format, suggestion de difficulté,
// statistiques (streak/complétion) et évaluation des succès.
import type { Level } from './types';
import { localDayIso } from './localDay';
import { REP_XP, assistMult, ASSIST_MULT, XP_MULT, cardioSessionXp } from './athlete';
import {
  defaultActivityForChallenge,
  isCardioChallengeExercise,
  REF_SPEED_KMH,
} from '@/data/cardio';
import type { CardioActivity, CardioLog } from './types';
import { fractionableExercise } from '@/data/combo';

export type ChallengeFormat =
  | 'fixed'
  | 'progressive'
  | 'ramp'
  | 'pyramid'
  | 'pyramid_progressive'
  | 'wave'
  | 'cumulative'
  // 🔁 « Découverte » : 7 jours, SANS objectif de reps. Réservé aux exos qui se fractionnent
  // (`fractionableExercise`). `daily_targets` = des zéros, donc tout le code qui lit un
  // objectif y voit des jours de repos : ni retard, ni « raté », ni division par zéro.
  | 'open';
export type ChallengeStatus = 'active' | 'done' | 'abandoned';

export interface ChallengeConfig {
  start: number;
  increment?: number;
  peak?: number;
  cycle_days?: number;
  deload_pct?: number; // part gardée le jour de décharge (0.5 = moitié)
  total?: number; // objectif cumulé (format 'cumulative')
  max?: number; // perf max de l'utilisateur (base du progressif)
  start_coef?: number; // J1 = start_coef × MAX (plage 1 → 3.5)
  inc_pct?: number; // + inc_pct % de MAX par jour (plage 3 → 15)
  variation?: number; // pyramidal progressif : % d'amplitude alternée entre pyramides (anti-monotonie)
  rest_weekdays?: number[]; // 0=dim … 6=sam
  reminder_time?: string; // « HH:MM »
  lapsed?: boolean; // clos à son terme sans avoir atteint le total
  resume_declined?: boolean; // « laisser clôturé » : on ne repropose plus de continuer
  carry_over?: boolean; // report du surplus/déficit d'un jour sur les suivants
  adaptive?: boolean; // difficulté auto : s'ajuste au ressenti + résultat (calibration implicite)
  capacity?: number; // échelle courante (pic) pilotée par l'autorégulation
  time_display?: 'sec' | 'mmss'; // temps au chrono (gainage/conditionnement) : affichage sec ou min:sec
  assisted?: boolean; // exo poids du corps fait ASSISTÉ (élastique/machine) → XP pondérée ×0,6
  count_mode?: 'reps' | 'sets'; // 'reps' (défaut) = objectif en reps ; 'sets' = en SÉRIES
  //   (saisie par série reps+poids+assisté façon Défi 360 ; tous les formats, échelle séries).
  bodyweight?: boolean; // exo au poids du corps → propose le toggle « assisté » à la saisie
  discipline?: 'tennis'; // exo d'entraînement TENNIS : voie de jetons et XP de la piste Tennis
  /** 🔁 Mode FRACTIONNÉ : saisie par « +1 / +2 / +3 » (les prises), avec ou sans objectif. Réservé
   *  aux exos qui se fractionnent. JSONB : aucune migration. Un défi Découverte (`format: 'open'`)
   *  est fractionné par nature, avec ou sans ce drapeau. */
  fraction?: boolean;
}

// Une série réalisée (mode 'sets', ou détail optionnel en mode 'reps') : reps +
// poids + assisté, comme le Défi 360.
export interface ChallengeSet {
  reps: number;
  weight?: number | null; // charge (kg) — poids du corps = vide
  assisted?: boolean; // poids du corps assisté (élastique/machine) → XP ×0,6
  sec?: number; // exo au TEMPS (chrono) : durée de cette « série » (secondes). reps = 0.
  /** 🔁 Prise du mode FRACTIONNÉ (« +1 », « +2 », « +3 ») : une mini-série, regroupée à
   *  l'affichage (« 7 reps · 6 prises »). Marquée SUR la série, comme `ComboSet.mini`. */
  mini?: true;
  /** Heure de la prise (ISO) : le bilan d'un défi Découverte en tire la répartition par heure. */
  at?: string;
}

/** Conseil de série dérivé de l'HISTORIQUE d'un exo (poids médian + fourchette de reps)
 *  → pré-remplit/oriente la saisie de série (ticket 5f5bad0f). `null` si pas d'historique. */
export interface SetSuggestion {
  weight: number | null; // poids conseillé (médian des séries chargées) ; null = poids du corps
  repMin: number;
  repMax: number;
  samples: number; // nb de séries analysées
}
const percentile = (sorted: number[], p: number): number =>
  sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)))]! : 0;
/** Analyse jusqu'aux `max` séries les plus RÉCENTES (reps > 0) d'un exo → poids médian +
 *  fourchette de reps (p20–p80 ; min/max si peu d'échantillons). */
export function suggestSetFromHistory(
  sets: { reps: number; weight?: number | null }[],
  max = 24,
): SetSuggestion | null {
  const withReps = sets.filter((s) => (s.reps ?? 0) > 0).slice(-max);
  if (!withReps.length) return null;
  const reps = withReps.map((s) => s.reps).sort((a, b) => a - b);
  const weights = withReps
    .map((s) => s.weight ?? 0)
    .filter((w) => w > 0)
    .sort((a, b) => a - b);
  const weight = weights.length ? Math.round(percentile(weights, 0.5) * 2) / 2 : null; // médiane (pas de 0,5 kg)
  const lo = withReps.length >= 4 ? percentile(reps, 0.2) : reps[0]!;
  const hi = withReps.length >= 4 ? percentile(reps, 0.8) : reps[reps.length - 1]!;
  return {
    weight,
    repMin: Math.round(lo),
    repMax: Math.max(Math.round(hi), Math.round(lo)),
    samples: withReps.length,
  };
}

// Progressif basé sur le MAX (cf. formule) : J1 = start_coef × MAX,
// puis chaque jour + (inc_pct % de MAX), minimum +1.
function progressiveDefaults(level: Level): { start_coef: number; inc_pct: number } {
  return {
    start_coef: level === 'debutant' ? 1 : level === 'avance' ? 3.5 : 2,
    inc_pct: level === 'debutant' ? 3 : level === 'avance' ? 15 : 8,
  };
}
export function progressiveApply(
  max: number,
  startCoef: number,
  incPct: number,
): { start: number; increment: number } {
  return {
    start: Math.max(1, Math.round(startCoef * max)),
    // + inc_pct % du MAX par jour, arrondi à la rep SUPÉRIEURE (min +1).
    increment: Math.max(1, Math.ceil((incPct / 100) * max)),
  };
}

export interface DayProgress {
  day: number; // index 0-based
  date: string; // YYYY-MM-DD
  target: number; // 0 = jour de repos
  done: number;
  elapsed_sec: number;
  completed: boolean;
  closed?: boolean; // « journée » clôturée par l'utilisateur (session finie)
  rpe?: 1 | 2 | 3; // ressenti à la clôture : 1=facile, 2=bien dosé, 3=très dur
  sets?: ChallengeSet[]; // détail par série (mode 'sets', ou détail optionnel en 'reps')
}

// « Jour d'entraînement » : bascule à 4 h du matin (local). Les reps faites
// après minuit (jusqu'à 4 h) comptent encore pour la veille — cf. clôture manuelle.
export function logicalToday(cutoffHour = 4): string {
  const now = new Date();
  now.setHours(now.getHours() - cutoffHour);
  return localDayIso(now);
}

export interface Challenge {
  id: string;
  exercise_id: string;
  exercise_name: string;
  muscle_primary?: string | null; // groupe musculaire (pour la limite « accessoire »)
  rep_weight?: number | null; // valeur d'une rep selon l'exo (isolation vs composé × charge)
  unit: 'reps' | 'time' | 'distance'; // distance = km (marche/course/vélo)
  format: ChallengeFormat;
  duration_days: number;
  start_date: string;
  config: ChallengeConfig;
  daily_targets: number[];
  progress: DayProgress[];
  status: ChallengeStatus;
  // Défi PARTAGÉ avec un ami : pointe la définition commune (`shared_challenges`).
  // Chacun garde SON défi — le partage n'est qu'un lien, la comparaison se fait à la
  // lecture. null / absent = défi solo.
  shared_id?: string | null;
}

// ── Dates (sans fuseau : dates « locales » à minuit) ────
function dayFromIso(iso: string): Date {
  return new Date(`${iso}T00:00:00`);
}
export function addDaysIso(iso: string, d: number): string {
  const dt = dayFromIso(iso);
  dt.setDate(dt.getDate() + d);
  // ⚠️ Date construite à minuit LOCAL → on la relit en LOCAL. `toISOString` rendait la
  // veille en France (repos décalés d'un jour, jours d'un défi datés de la veille).
  return localDayIso(dt);
}
function diffDays(fromIso: string, toIso: string): number {
  return Math.round((dayFromIso(toIso).getTime() - dayFromIso(fromIso).getTime()) / 86400000);
}
// Arrondi à 2 décimales pour éviter le bruit flottant (km : 0.4000000000036 → 0.4).
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function pyramidTarget(d: number, D: number, start: number, peak: number): number {
  if (D <= 1) return start;
  const mid = (D - 1) / 2;
  if (mid <= 0) return start;
  if (d <= mid) return start + (peak - start) * (d / mid);
  return peak - (peak - start) * ((d - mid) / (D - 1 - mid));
}

// Pyramides répétées dont le pic monte à chaque cycle (creux = décharge).
// `variation` (%) alterne l'amplitude d'une pyramide à l'autre pour casser la monotonie :
// un cycle plus haut, le suivant plus bas, tout en gardant la tendance montante.
function pyramidProgressiveTarget(d: number, cfg: ChallengeConfig): number {
  const cycle = cfg.cycle_days || 7;
  const c = Math.floor(d / cycle);
  const p = d % cycle;
  const v = (cfg.variation ?? 0) / 100;
  const sign = c % 2 === 0 ? 1 : -1;
  const basePeak = (cfg.peak ?? cfg.start * 1.5) + (cfg.increment ?? 0) * c;
  const peak = Math.max(cfg.start, basePeak * (1 + sign * v));
  const mid = (cycle - 1) / 2;
  if (mid <= 0) return cfg.start;
  if (p <= mid) return cfg.start + (peak - cfg.start) * (p / mid);
  return peak - (peak - cfg.start) * ((p - mid) / (cycle - 1 - mid));
}

function waveTarget(d: number, cfg: ChallengeConfig): number {
  const cycle = cfg.cycle_days || 7;
  const deload = cfg.deload_pct ?? 0.5;
  const inc = cfg.increment || 0;
  const c = Math.floor(d / cycle);
  const p = d % cycle;
  const floor = cfg.start + inc * c;
  return p === cycle - 1 ? floor * deload : floor;
}

/** Objectif de chaque jour du défi (0 = repos). Le format « cumulative » n'a pas d'objectif par jour. */
export function computeDailyTargets(
  format: ChallengeFormat,
  cfg: ChallengeConfig,
  durationDays: number,
  startDate: string,
): number[] {
  const rest = cfg.rest_weekdays ?? [];
  const out: number[] = [];
  for (let d = 0; d < durationDays; d++) {
    if (rest.includes(dayFromIso(addDaysIso(startDate, d)).getDay())) {
      out.push(0);
      continue;
    }
    let t: number;
    switch (format) {
      case 'fixed':
        t = cfg.start;
        break;
      case 'progressive':
        t = cfg.start + (cfg.increment ?? 0) * d;
        break;
      case 'ramp': {
        // Rampe linéaire de min (start) à max (peak) sur la durée.
        const peak = cfg.peak ?? cfg.start;
        t = durationDays <= 1 ? peak : cfg.start + (peak - cfg.start) * (d / (durationDays - 1));
        break;
      }
      case 'pyramid':
        t = pyramidTarget(d, durationDays, cfg.start, cfg.peak ?? cfg.start * 2);
        break;
      case 'pyramid_progressive':
        t = pyramidProgressiveTarget(d, cfg);
        break;
      case 'wave':
        t = waveTarget(d, cfg);
        break;
      case 'cumulative':
      case 'open':
        t = 0;
        break;
      default:
        t = cfg.start;
    }
    out.push(Math.max(0, Math.round(t)));
  }
  return out;
}

// ── Suggestion de difficulté (départ / incrément / pic) ──
function repsBase(level: Level): number {
  return level === 'debutant' ? 25 : level === 'avance' ? 70 : 45;
}
// Gainage (secondes/JOUR) : volume stimulant = plusieurs séries de 30-60 s.
// (avant : 20-60 s/j = ridicule, une seule série pas même à l'échec).
function gainageSecBase(level: Level): number {
  return level === 'debutant' ? 90 : level === 'avance' ? 210 : 150;
}
// Cardio en temps (MINUTES/jour) — vélo/course/marche.
function cardioMinBase(level: Level): number {
  return level === 'debutant' ? 20 : level === 'avance' ? 50 : 35;
}
function incBase(level: Level): number {
  return level === 'debutant' ? 2 : level === 'avance' ? 5 : 3;
}
function exerciseFactor(exerciseId: string): number {
  const id = exerciseId.toLowerCase();
  if (/pullup|traction|dips|muscle.?up/.test(id)) return 0.16; // dur
  if (/squat|mollet|calf|lunge|fente|crunch|leg_raise|releve|superman|glute|bridge|band/.test(id))
    return 1.6; // facile/haut volume
  return 1; // moyen (pompes…)
}

// Distance de base par jour (km) selon l'activité et le niveau.
function distanceBase(level: Level, exerciseId: string): number {
  const id = exerciseId.toLowerCase();
  // vélo ~20 ; marche ~5 ; marche ou course ~6 ; course ~7 (km/jour, avant niveau).
  const per = id.includes('velo')
    ? 20
    : id.includes('marche_course')
      ? 6
      : id.includes('marche')
        ? 5
        : 7;
  const f = level === 'debutant' ? 0.7 : level === 'avance' ? 1.3 : 1;
  return Math.max(2, Math.round(per * f));
}

export function suggestConfig(
  unit: 'reps' | 'time' | 'distance',
  level: Level,
  format: ChallengeFormat,
  durationDays: number,
  exerciseId: string,
): ChallengeConfig {
  // 🔁 Découverte : aucun objectif à régler.
  if (format === 'open') return { start: 0 };
  let max: number;
  if (unit === 'time')
    // TEMPS : seules les VRAIES SORTIES cardio (marche/course/vélo) sont en MINUTES ; le
    // gainage (planche…) ET le conditionnement (corde, burpees…) sont en SECONDES + chrono
    // (ticket 6fdff311). Doit matcher l'unité du wizard/affichage.
    max = isCardioChallengeExercise(exerciseId) ? cardioMinBase(level) : gainageSecBase(level);
  else if (unit === 'distance') max = distanceBase(level, exerciseId);
  else max = Math.max(3, Math.round(repsBase(level) * exerciseFactor(exerciseId)));
  const common = {
    max,
    cycle_days: 7,
    deload_pct: 0.5,
    total: Math.round(max * durationDays * 0.9),
    rest_weekdays: [] as number[],
  };
  if (format === 'progressive') {
    const { start_coef, inc_pct } = progressiveDefaults(level);
    const { start, increment } = progressiveApply(max, start_coef, inc_pct);
    return { ...common, start_coef, inc_pct, start, increment, peak: Math.round(start * 1.8) };
  }
  if (format === 'ramp') {
    // min ~ 40 % du max, max = perf ; l'utilisateur ajuste ensuite.
    return { ...common, start: Math.max(1, Math.round(max * 0.4)), peak: max };
  }
  let increment: number;
  if (unit === 'time') increment = 5;
  else if (unit === 'distance') increment = Math.max(1, Math.round(max * 0.12));
  else increment = Math.max(1, Math.round(incBase(level)));
  const variation = format === 'pyramid_progressive' ? 15 : 0;
  return { ...common, start: max, increment, peak: Math.round(max * 1.8), variation };
}

// ── Report réserve/dette ────────────────────────────────
/** Solde de report avant un jour : Σ (réalisé − objectif de base) sur les jours actifs passés.
 *  > 0 = réserve (avance), < 0 = dette (retard). */
function carryBalance(ch: Challenge, beforeDay: number): number {
  if (ch.format === 'cumulative' || !ch.config.carry_over) return 0;
  const map = progByDay(ch);
  let bal = 0;
  const end = Math.min(beforeDay, ch.duration_days);
  for (let d = 0; d < end; d++) {
    const base = ch.daily_targets[d] ?? 0;
    if (base === 0) continue;
    bal += (map.get(d)?.done ?? 0) - base;
  }
  return bal;
}
/** Objectif du défi sur les jours de [startIso, endIso), dans son unité (reps, séries,
 *  secondes…). Cumulé : pas de cible par jour → le total au prorata des jours couverts.
 *  Objectif de BASE (sans report) : c'est ce que le défi engage, pas un solde. */
export function challengeTargetBetween(ch: Challenge, startIso: string, endIso: string): number {
  const from = Math.max(0, diffDays(ch.start_date, startIso));
  const to = Math.min(ch.duration_days, diffDays(ch.start_date, endIso));
  if (to <= from) return 0;
  if (ch.format === 'cumulative')
    return ((ch.config.total ?? 0) * (to - from)) / Math.max(1, ch.duration_days);
  let v = 0;
  for (let d = from; d < to; d++) v += ch.daily_targets[d] ?? 0;
  return v;
}

/** Objectif effectif d'un jour quand le report est activé (sinon = objectif de base). */
export function effectiveTarget(ch: Challenge, day: number): number {
  const base = ch.daily_targets[day] ?? 0;
  if (base === 0 || ch.format === 'cumulative' || !ch.config.carry_over) return base;
  return Math.max(0, base - carryBalance(ch, day));
}

/** Avance (>0) / retard (<0) courant vs le plan, TOUS défis (indépendant du report).
 *  Solde à l'entrée d'aujourd'hui = Σ (réalisé − objectif) sur les jours passés.
 *  Cumulé : réalisé − part attendue au prorata des jours écoulés. Unité = ch.unit. */
function challengeBalance(ch: Challenge, todayIso = logicalToday()): number {
  const dayIndex = diffDays(ch.start_date, todayIso);
  if (ch.format === 'cumulative') {
    const elapsed = Math.min(Math.max(0, dayIndex), ch.duration_days);
    const expected = Math.round(((ch.config.total || 0) * elapsed) / (ch.duration_days || 1));
    const doneTotal = ch.progress.reduce((a, p) => a + (p.done || 0), 0);
    return round2(doneTotal - expected);
  }
  const map = progByDay(ch);
  let bal = 0;
  const end = Math.min(Math.max(0, dayIndex), ch.duration_days);
  for (let d = 0; d < end; d++) {
    const base = ch.daily_targets[d] ?? 0;
    if (base === 0) continue;
    bal += (map.get(d)?.done ?? 0) - base;
  }
  return round2(bal);
}

// Avance/retard « en direct » : le solde des jours passés (challengeBalance) +
// le SURPLUS du jour courant (au-delà de l'objectif). Le jour en cours n'est
// jamais compté en retard tant qu'il n'est pas fini (pas de « retard » le matin) ;
// dépasser l'objectif du jour fait grimper l'avance tout de suite. Pour le cumulé,
// challengeBalance inclut déjà tout le réalisé → on le renvoie tel quel.
export function challengeLiveBalance(ch: Challenge, todayIso = logicalToday()): number {
  // 🔁 Découverte : pas d'objectif, donc ni avance ni retard (sans ce garde, les reps du jour
  // se lisaient comme un « surplus » sur un objectif de 0).
  if (ch.format === 'open') return 0;
  const base = challengeBalance(ch, todayIso);
  if (ch.format === 'cumulative') return base;
  const dayIndex = diffDays(ch.start_date, todayIso);
  if (dayIndex < 0 || dayIndex >= ch.duration_days) return base;
  const target = ch.daily_targets[dayIndex] ?? 0;
  const entry = progByDay(ch).get(dayIndex);
  const done = entry?.done ?? 0;
  // Jour CLÔTURÉ → on fige son delta complet (déficit inclus) tout de suite.
  // Jour en cours → on ne compte que le surplus (pas de retard tant qu'il tourne).
  const delta = entry?.closed ? done - target : Math.max(0, done - target);
  return round2(base + delta);
}

// ── Recalibrage de difficulté en cours ──────────────────
/** Valeur de référence (« max ») d'un défi : total pour cumulé, sinon le pic. */
export function challengeRefValue(ch: Challenge): number {
  if (ch.format === 'cumulative') return ch.config.total ?? 0;
  return Math.max(1, ...ch.daily_targets);
}

export interface RecalSuggestion {
  dir: 'up' | 'down'; // up = trop facile (monter) ; down = trop dur (alléger)
  streak: number; // nb de jours d'affilée dans le même sens
  refCur: number; // pic actuel
  refNew: number; // pic suggéré
  fromDay: number; // 1er jour à régénérer (demain)
}

/** Suggère un recalibrage si l'utilisateur dépasse OU rate régulièrement l'objectif.
 *  Conditions : défi actif, non cumulé, PAS de report, ≥ 3 jours actifs consécutifs
 *  de même sens (≥ 15 % au-dessus = monter, ≤ 15 % en-dessous = alléger), jours restants. */
export function recalibrationSuggestion(
  ch: Challenge,
  todayIso = logicalToday(),
): RecalSuggestion | null {
  // Adaptatif : l'autorégulation quotidienne s'en charge → pas de bannière manuelle.
  if (
    ch.status !== 'active' ||
    ch.format === 'cumulative' ||
    ch.config.carry_over ||
    ch.config.adaptive
  )
    return null;
  const dayIndex = diffDays(ch.start_date, todayIso);
  const fromDay = dayIndex + 1; // on régénère demain → aujourd'hui inchangé
  if (dayIndex < 3 || fromDay >= ch.duration_days) return null;

  const map = progByDay(ch);
  const margin = 0.15;
  let dir: 'up' | 'down' | null = null;
  let streak = 0;
  const ratios: number[] = [];
  for (let d = Math.min(dayIndex, ch.duration_days) - 1; d >= 0; d--) {
    const t = ch.daily_targets[d] ?? 0;
    if (t === 0) continue; // repos : neutre
    const p = map.get(d);
    const doneD = p?.done ?? 0;
    const over = !!p?.completed && doneD >= t * (1 + margin);
    const under = doneD <= t * (1 - margin); // inclut les jours non faits (0)
    const dayDir = over ? 'up' : under ? 'down' : null;
    if (dayDir === null) break; // dans la cible → fin de série
    if (dir === null) dir = dayDir;
    else if (dir !== dayDir) break;
    streak++;
    ratios.push(doneD / t);
  }
  if (!dir || streak < 3) return null;

  const refCur = challengeRefValue(ch);
  const avg = ratios.reduce((a, b) => a + b, 0) / ratios.length;
  let refNew: number;
  if (dir === 'up') {
    const bump = Math.min(1.5, Math.max(1.1, avg)); // +10 % à +50 %
    refNew = Math.max(refCur + 1, Math.round(refCur * bump));
  } else {
    const cut = Math.min(0.9, Math.max(0.5, avg)); // −10 % à −50 %
    refNew = Math.max(1, Math.min(refCur - 1, Math.round(refCur * cut)));
  }
  return { dir, streak, refCur, refNew, fromDay };
}

/** Régénère les objectifs à partir de `fromDay` en visant un nouveau pic `refNew`.
 *  Le passé (jours < fromDay) est figé ; les jours restants sont mis à l'échelle. */
export function rescaleRemaining(
  ch: Challenge,
  fromDay: number,
  refNew: number,
): { daily_targets: number[]; config: ChallengeConfig } {
  const refCur = challengeRefValue(ch);
  const factor = refCur > 0 ? refNew / refCur : 1;
  if (ch.format === 'cumulative') {
    return { daily_targets: ch.daily_targets, config: { ...ch.config, total: Math.round(refNew) } };
  }
  const daily_targets = ch.daily_targets.map((t, d) => {
    if (d < fromDay || t === 0) return t;
    return Math.max(1, Math.round(t * factor));
  });
  const config = { ...ch.config };
  if (config.max) config.max = Math.round(config.max * factor);
  if (config.peak) config.peak = Math.round(config.peak * factor);
  if (config.start && ch.format !== 'ramp') config.start = Math.round(config.start * factor);
  return { daily_targets, config };
}

// ── Autorégulation (mode adaptatif) ─────────────────────
/** Ajustement d'échelle d'UN jour, à partir du résultat (réalisé/cible) et du
 *  ressenti (1=facile, 2=bien, 3=très dur). > 0 = monter, < 0 = alléger.
 *  Overload doux par défaut (bien dosé + réussi → +2 %). Borné, appliqué aux
 *  jours restants à la clôture. Le ressenti prime, le résultat corrige. */
export function adaptiveDayAdjustment(ratio: number, rpe?: 1 | 2 | 3): number {
  const hit = ratio >= 1;
  if (rpe === 3 || ratio < 0.8) return -0.08; // très dur ou raté → alléger
  if (rpe === 1 && hit) return 0.06; // trop facile → monter
  if (hit) return 0.02; // bien dosé + réussi → overload doux
  return -0.02; // proche mais pas atteint → léger repli
}

/** Met à l'échelle les jours restants (≥ fromDay) par `factor` (1 = inchangé).
 *  Passé + aujourd'hui figés ; met à jour capacity/max/peak/start pour cohérence. */
export function scaleRemaining(
  ch: Challenge,
  fromDay: number,
  factor: number,
): { daily_targets: number[]; config: ChallengeConfig } {
  const f = Math.max(0.5, Math.min(1.5, factor));
  const config = { ...ch.config };
  if (config.capacity) config.capacity = Math.max(1, Math.round(config.capacity * f));
  if (config.max) config.max = Math.max(1, Math.round(config.max * f));
  if (config.peak) config.peak = Math.max(1, Math.round(config.peak * f));
  if (config.start && ch.format !== 'ramp')
    config.start = Math.max(1, Math.round(config.start * f));
  if (ch.format === 'cumulative') {
    if (config.total) config.total = Math.max(1, Math.round(config.total * f));
    return { daily_targets: ch.daily_targets, config };
  }
  const daily_targets = ch.daily_targets.map((t, d) => {
    if (d < fromDay || t === 0) return t;
    return Math.max(1, Math.round(t * f));
  });
  return { daily_targets, config };
}

/** Prolonge un défi de `addDays` jours : le passé est intact, on ajoute des jours
 *  au niveau courant (respecte les jours de repos). Cumulé : total au prorata.
 *  Terme déjà passé (`todayIso`) : les jours écoulés depuis sont à 0 (pas de dette) et les
 *  `addDays` jours partent d'AUJOURD'HUI — sinon « +3 j » resterait expiré.
 *  La prime de complétion se recalcule d'elle-même sur la durée totale finale. */
export function extendChallenge(
  ch: Challenge,
  addDays: number,
  todayIso?: string,
): { duration_days: number; daily_targets: number[]; config: ChallengeConfig } {
  const add = Math.max(1, Math.round(addDays));
  const gap = todayIso ? Math.max(0, diffDays(ch.start_date, todayIso) - ch.duration_days) : 0;
  const newDuration = ch.duration_days + gap + add;
  const kept: ChallengeConfig = { ...ch.config };
  delete kept.lapsed;
  delete kept.resume_declined;
  const idle: number[] = Array(gap).fill(0);
  if (ch.format === 'cumulative') {
    const total = Math.round(
      ((ch.config.total ?? 0) * (ch.duration_days + add)) / (ch.duration_days || 1),
    );
    return {
      duration_days: newDuration,
      // Le cumulatif a un daily_targets de zéros LONG de duration_days (pour le
      // calendrier) → on l'allonge aussi, sinon l'affichage des jours ne s'adapte pas.
      daily_targets: [...ch.daily_targets, ...Array(gap + add).fill(0)],
      config: { ...kept, total },
    };
  }
  // Niveau courant = dernier objectif non nul (ou capacité/départ).
  const lastTarget =
    [...ch.daily_targets].reverse().find((t) => t > 0) ??
    ch.config.capacity ??
    ch.config.start ??
    1;
  const rest = ch.config.rest_weekdays ?? [];
  const extra: number[] = [];
  for (let d = ch.duration_days + gap; d < newDuration; d++) {
    const isRest = rest.includes(dayFromIso(addDaysIso(ch.start_date, d)).getDay());
    extra.push(isRest ? 0 : Math.max(1, Math.round(lastTarget)));
  }
  return {
    duration_days: newDuration,
    daily_targets: [...ch.daily_targets, ...idle, ...extra],
    config: kept,
  };
}

// ── Statistiques d'un défi ──────────────────────────────
export interface ChallengeStats {
  dayIndex: number; // -1 = pas commencé ; >= durationDays = fini
  todayTarget: number; // objectif du jour (0 = repos/hors période)
  todayDone: number;
  isDoneToday: boolean;
  streak: number;
  completionPct: number; // 0..100
  totalDone: number;
  activeDays: number;
  completedDays: number;
  daysLeft: number;
}

function progByDay(ch: Challenge): Map<number, DayProgress> {
  const m = new Map<number, DayProgress>();
  for (const p of ch.progress) m.set(p.day, p);
  return m;
}

export function challengeStats(ch: Challenge, todayIso = logicalToday()): ChallengeStats {
  const D = ch.duration_days;
  const dayIndex = diffDays(ch.start_date, todayIso);
  const map = progByDay(ch);
  const totalDone = round2(ch.progress.reduce((a, p) => a + (p.done || 0), 0));
  const activeDays = ch.format === 'cumulative' ? D : ch.daily_targets.filter((t) => t > 0).length;
  const completedDays = ch.progress.filter((p) => p.completed).length;

  const inRange = dayIndex >= 0 && dayIndex < D;
  const todayTarget = inRange ? (ch.daily_targets[dayIndex] ?? 0) : 0;
  const todayDone = map.get(dayIndex)?.done ?? 0;

  let isDoneToday: boolean;
  let completionPct: number;
  if (ch.format === 'cumulative') {
    const total = ch.config.total || 1;
    completionPct = Math.min(100, Math.round((totalDone / total) * 100));
    isDoneToday = todayDone > 0;
  } else {
    completionPct = activeDays ? Math.round((completedDays / activeDays) * 100) : 0;
    // « À jour » dès que l'objectif du jour est atteint (via reps saisies) OU la journée
    // clôturée OU repos — pas seulement le flag `completed` (sinon le badge « à faire »
    // reste alors que les reps du jour sont faites).
    isDoneToday =
      inRange &&
      (todayTarget === 0 || (map.get(dayIndex)?.completed ?? false) || todayDone >= todayTarget);
  }

  // Streak : jours actifs consécutifs complétés jusqu'à aujourd'hui (les repos ne cassent pas).
  let streak = 0;
  for (let d = Math.min(dayIndex, D - 1); d >= 0; d--) {
    const tgt = ch.daily_targets[d] ?? 0;
    if (ch.format !== 'cumulative' && tgt === 0) continue; // repos : neutre
    const p = map.get(d);
    if (ch.format === 'cumulative') {
      if ((p?.done ?? 0) > 0) streak++;
      else break;
    } else if (p?.completed) streak++;
    else break;
  }

  return {
    dayIndex,
    todayTarget,
    todayDone,
    isDoneToday,
    streak,
    completionPct,
    totalDone,
    activeDays,
    completedDays,
    daysLeft: Math.max(0, D - Math.max(0, dayIndex)),
  };
}

/**
 * 🛑 ARRÊTER UN DÉFI : ce que ça doit faire, et comment le dire.
 *
 * ⚠️ DEUX ISSUES, ET LA DIFFÉRENCE COMPTE. Ce qui a été FAIT a déjà alimenté l’XP et
 * l’énergie : on ne peut pas l’effacer sans retirer au joueur un effort réel — le défi
 * passe donc en **abandonné** et son travail reste compté. Un défi **VIERGE**, lui, n’a rien
 * produit : le supprimer ne coûte rien, et le laisser traîner en « abandonné » salit un
 * historique qu’on relit. C’est le cas du défi créé par erreur, pour montrer à quoi ça
 * ressemble.
 *
 * ⚠️ UNE SEULE RÈGLE POUR LES DEUX FAMILLES (défi solo et Défi 360), LIBELLÉS COMPRIS.
 * Elle vivait en TROIS exemplaires — le 🗑 du détail solo, le 🗑 du détail 360, et
 * `comboStopPlan` — et dans chaque écran elle était CONTREDITE par le bouton voisin :
 * « Abandonner » archivait TOUJOURS, même un défi vierge. Deux gestes pour une action,
 * deux résultats, donc le défi créé par erreur restait dans les archives selon le bouton
 * qu’on avait sous les yeux.
 */
export interface StopPlan {
  kind: 'delete' | 'abandon';
  title: string;
  message: string;
  ok: string;
}
export function stopPlan(started: boolean, what: string): StopPlan {
  return started
    ? {
        kind: 'abandon',
        title: `Abandonner ${what} ?`,
        message:
          'Tu as déjà fait des séries : il passe en « abandonné » et ton effort reste compté.',
        ok: 'Abandonner',
      }
    : {
        kind: 'delete',
        title: `Supprimer ${what} ?`,
        message: 'Aucune série faite : il est supprimé définitivement, sans laisser de trace.',
        ok: 'Supprimer',
      };
}

/** Ce qu’arrêter CE défi solo fera. ⚠️ `p.done > 0` : c’est la progression, quelle que soit
 *  son unité (reps, secondes, km) — la même que lit `isChallengeComplete`. */
export function challengeStopPlan(ch: Challenge): StopPlan {
  return stopPlan(
    (ch.progress ?? []).some((p) => (p.done || 0) > 0),
    'ce challenge',
  );
}

/** Un défi est-il terminé (à marquer 'done') ? */
// Modèle TOTAL : le défi est « terminé » dès que le TOTAL prévu est atteint
// (peu importe la répartition par jour → avance/rattrapage/jours de repos OK).
// Peut donc se déclencher avant le dernier jour si on a tout fait en avance.
export function isChallengeComplete(ch: Challenge): boolean {
  const total = plannedEffort(ch);
  if (total <= 0) return false;
  const done = ch.progress.reduce((a, p) => a + (p.done || 0), 0);
  // ⚠️ MÊME facteur que l’objectif : le ratio est inchangé, donc la complétion aussi.
  return done * effortUnit(ch) >= total;
}

// Ajoute une contribution externe (ex. une sortie cardio) au jour du défi
// correspondant à `dateIso`. `amount` est dans l'unité du défi : km (distance),
// secondes (time) ou reps. Renvoie la nouvelle liste de progression (le jour est
// créé au besoin, `done` cumulé, `completed` recalculé), ou null si la date tombe
// hors de la plage du défi ou si `amount` <= 0. Pur/testable.
export function addContribution(
  ch: Challenge,
  dateIso: string,
  amount: number,
): DayProgress[] | null {
  const day = diffDays(ch.start_date, dateIso);
  if (day < 0 || day >= ch.duration_days || amount <= 0) return null;
  const progress = ch.progress.map((p) => ({ ...p }));
  let e = progress.find((p) => p.day === day);
  if (!e) {
    e = {
      day,
      date: dateIso,
      target: ch.daily_targets[day] ?? 0,
      done: 0,
      elapsed_sec: 0,
      completed: false,
    };
    progress.push(e);
  }
  e.done = Math.round((e.done + amount) * 100) / 100;
  const base = ch.daily_targets[day] ?? 0;
  if (ch.format !== 'cumulative' && base > 0) e.completed = e.done >= e.target;
  return progress;
}

/** RETIRE une contribution (miroir d'addContribution) : soustrait `amount` du jour
 *  correspondant (plancher 0), recalcule `completed`. Utilisé quand une sortie cardio
 *  qui alimentait le défi est SUPPRIMÉE → le défi n'affiche plus de faux surplus.
 *  Renvoie null si la date est hors plage, `amount` ≤ 0, ou le jour n'a rien. */
export function removeContribution(
  ch: Challenge,
  dateIso: string,
  amount: number,
): DayProgress[] | null {
  const day = diffDays(ch.start_date, dateIso);
  if (day < 0 || day >= ch.duration_days || amount <= 0) return null;
  const progress = ch.progress.map((p) => ({ ...p }));
  const e = progress.find((p) => p.day === day);
  if (!e || (e.done || 0) <= 0) return null;
  e.done = Math.max(0, Math.round((e.done - amount) * 100) / 100);
  const base = ch.daily_targets[day] ?? 0;
  if (ch.format !== 'cumulative' && base > 0) e.completed = e.done >= e.target;
  return progress;
}

// ── Succès (codes ; catalogue statique côté front) ──────
const ALL_FORMATS: ChallengeFormat[] = [
  'fixed',
  'progressive',
  'ramp',
  'pyramid',
  'pyramid_progressive',
  'wave',
  'cumulative',
];

export function evaluateAchievements(challenges: Challenge[]): string[] {
  const codes = new Set<string>();
  // Un défi Découverte n'a pas d'objectif : ni réussite ni échec, il ne débloque aucun succès
  // de complétion (sinon on en lancerait un par semaine pour les badges). Ses reps comptent
  // quand même dans les paliers de reps ci-dessous.
  const scored = challenges.filter((c) => c.format !== 'open');
  const done = scored.filter((c) => c.status === 'done' && !isLapsedChallenge(c));
  const abandoned = scored.filter((c) => c.status === 'abandoned');
  // Seuls les défis en REPS comptent pour les paliers de reps : le temps (gainage)
  // ne doit pas gonfler les compteurs (anti-triche « laisser traîner le chrono »).
  const totalReps = challenges.reduce(
    (a, c) => a + (c.unit === 'reps' ? c.progress.reduce((b, p) => b + (p.done || 0), 0) : 0),
    0,
  );
  const distinctExos = new Set(challenges.map((c) => c.exercise_id)).size;
  const maxStreak = Math.max(0, ...challenges.map((c) => challengeStats(c).streak));
  const activeCount = challenges.filter((c) => c.status === 'active').length;

  // Refaire : nb max de défis TERMINÉS sur un même exercice.
  const doneByExo = new Map<string, number>();
  for (const c of done) doneByExo.set(c.exercise_id, (doneByExo.get(c.exercise_id) ?? 0) + 1);
  const maxRepeatExo = Math.max(0, ...doneByExo.values());

  // Dépassement : record perso battu (défi terminé plus dur qu'un précédent, même exo).
  const peaksByExo = new Map<string, { date: string; peak: number }[]>();
  for (const c of done) {
    const peak = Math.max(0, ...c.daily_targets);
    const arr = peaksByExo.get(c.exercise_id) ?? [];
    arr.push({ date: c.start_date, peak });
    peaksByExo.set(c.exercise_id, arr);
  }
  let beatRecord = false;
  for (const arr of peaksByExo.values()) {
    arr.sort((a, b) => a.date.localeCompare(b.date));
    let maxBefore = 0;
    for (const { peak } of arr) {
      if (maxBefore > 0 && peak > maxBefore) beatRecord = true;
      maxBefore = Math.max(maxBefore, peak);
    }
  }

  const doneFormats = new Set(done.map((c) => c.format));
  const allFormatsDone = ALL_FORMATS.every((f) => doneFormats.has(f));

  // Dépassement / cachés : au niveau d'un jour réalisé.
  let bullseye = false; // done === cible exactement
  let surrégime = false; // ≥ 2× la cible (reps uniquement)
  let bigDay = false; // ≥ 200 reps sur une journée (reps uniquement)
  for (const c of challenges) {
    const isReps = c.unit === 'reps';
    for (const p of c.progress) {
      if (p.target > 0 && p.completed && p.done === p.target) bullseye = true;
      if (isReps && p.target > 0 && p.done >= p.target * 2) surrégime = true;
      if (isReps && (p.done || 0) >= 200) bigDay = true;
    }
  }

  // Paliers reps
  if (totalReps >= 1000) codes.add('reps_1000');
  if (totalReps >= 5000) codes.add('reps_5000');
  if (totalReps >= 20000) codes.add('reps_20000');
  if (totalReps >= 50000) codes.add('reps_50000');
  if (totalReps >= 100000) codes.add('reps_100000');
  // Paliers série
  if (maxStreak >= 3) codes.add('streak_3');
  if (maxStreak >= 7) codes.add('streak_7');
  if (maxStreak >= 30) codes.add('streak_30');
  if (maxStreak >= 100) codes.add('streak_100');
  if (maxStreak >= 365) codes.add('streak_365');
  // Paliers défis terminés
  if (done.length >= 1) codes.add('first_done');
  if (done.length >= 5) codes.add('five_done');
  if (done.length >= 10) codes.add('ten_done');
  if (done.length >= 25) codes.add('done_25');
  if (done.length >= 50) codes.add('done_50');
  // Refaire / régularité
  if (maxRepeatExo >= 3) codes.add('repeat_3');
  if (maxRepeatExo >= 5) codes.add('repeat_5');
  if (maxRepeatExo >= 10) codes.add('repeat_10');
  if (done.length >= 1 && abandoned.length >= 1) codes.add('phoenix');
  // Variété
  if (distinctExos >= 3) codes.add('variety_3');
  if (distinctExos >= 5) codes.add('variety_5');
  if (distinctExos >= 8) codes.add('variety_8');
  if (allFormatsDone) codes.add('all_formats');
  if (activeCount >= 3) codes.add('multi_active');
  // Dépassement / cachés
  if (beatRecord) codes.add('beat_record');
  if (bullseye) codes.add('bullseye');
  if (surrégime) codes.add('surregime');
  if (bigDay) codes.add('big_day');

  for (const c of done) {
    const perfect = c.progress.every((p) => p.target === 0 || p.completed);
    if (c.duration_days >= 100) codes.add('century');
    if (c.duration_days >= 60) codes.add('marathon');
    if (c.duration_days >= 30 && perfect) codes.add('perfect_month');
    if (perfect) codes.add('perfectionist');
    if (c.format === 'pyramid') codes.add('pyramid_done');
    if (c.format === 'pyramid_progressive') codes.add('pyramid_progressive_done');
    if (c.format === 'wave') codes.add('wave_done');
    if (c.format === 'ramp') codes.add('ramp_done');
    if (c.format === 'cumulative') codes.add('cumulative_done');
    if (c.config.carry_over) codes.add('carry_master');
    if (c.progress.some((p) => p.target > 0 && !p.completed)) codes.add('comeback');
  }
  return [...codes];
}

// ── XP des challenges (le niveau numérique est calculé via src/lib/levels.ts) ──

/** « Effort planifié » d'un défi (unité-neutre) : total des objectifs, le TEMPS
 *  ramené à ~1 point / 4 s pour comparer reps et gainage. Basé sur le PLAN (pas
 *  l'écoulé) → non farmable au chrono, et réduit si on allège le défi. */
/** ⚖️ CE QUE VAUT **UNE UNITÉ** DE CE DÉFI, en « équivalent-reps » — l’unité dans
 *  laquelle la prime de complétion est calculée.
 *
 *  ⚠️ SIGNALÉ PAR L’UTILISATEUR : un défi « 150 km en un mois », bouclé en deux
 *  semaines, ne rapportait que **115 XP** de prime. Mesuré, la cause était une UNITÉ :
 *  la prime valait `0,25 × le nombre de l${Q}objectif`, donc **150** pour des kilomètres
 *  contre **3000** pour un défi de pompes. Un kilomètre comptait comme une pompe.
 *
 *  ⚠️ ET LE TEMPS DE SORTIE AVAIT LE MÊME DÉFAUT, en pire : le `/4` vient du gainage,
 *  où une unité est une SECONDE (4 s = 1 rep). Appliqué à un défi cardio dont les
 *  unités sont des MINUTES, il faisait valoir une minute de course un quart de pompe.
 *
 *  ⚠️ LES FACTEURS SONT DÉRIVÉS de `cardioSessionXp`, jamais écrits à la main : si les
 *  intensités d’activité bougent, la conversion suit. Mesuré : ~95 équivalent-reps par
 *  km de marche, ~100 en course, ~41 à vélo (deux fois plus vite, donc deux fois moins
 *  de temps en zone pour la même distance).
 *
 *  ⚠️ APPLIQUÉ DES DEUX CÔTÉS — objectif ET réalisé (`isChallengeComplete`) : le ratio
 *  reste identique, donc **aucun défi ne change d’état**. Ne convertir qu’un côté aurait
 *  rendu tous les défis en km instantanément terminés (ou jamais). */
/** L’EFFORT DE CE DÉFI EST-IL DÉJÀ PAYÉ AILLEURS ?
 *
 *  Une sortie marche/course/vélo crédite son XP par le journal Cardio (`cardioSessionXp`),
 *  et le défi n’en recrédite rien (`effortXpRaw` rend 0) — précisément pour ne pas compter
 *  deux fois. Un défi de pompes, lui, est le SEUL enregistrement de son effort.
 *
 *  ⚠️ Cette asymétrie décide de la PRIME, et c’est tout l’objet de la v0.769. */
export function effortPaidByOutings(ch: Challenge): boolean {
  return (
    ch.unit === 'distance' || (ch.unit === 'time' && isCardioChallengeExercise(ch.exercise_id))
  );
}

/** 🏷️ L’UNITÉ D’UNE VALEUR MESURÉE — la SEULE définition, pour tous les écrans.
 *
 *  ⚠️ `unit === 'time'` est HOMONYME : une vraie SORTIE (marche/course/vélo) se compte en
 *  MINUTES, le gainage et le conditionnement en SECONDES au chrono (v0.558) — deux unités
 *  homonymes, deux barèmes, comme `effortUnit` le dit déjà pour l’XP.
 *
 *  ⚠️ LA RÈGLE VIVAIT EN CINQ COPIES dans les écrans, et DEUX avaient dérivé : la fiche
 *  d’un défi et le cumul des séries écrivaient « sec » en dur, donc « 25 sec » là où le
 *  joueur avait marché 25 MINUTES (signalé sur un compte réel : 1 km en 25 min, reporté
 *  automatiquement depuis son journal Cardio). Le commentaire posé juste au-dessus du site
 *  fautif disait pourtant « doit matcher le wizard sinon l’unité est incohérente » :
 *  l’avertissement ne suffit pas, il faut une seule implémentation. */
export function challengeValueUnit(unit: Challenge['unit'], exerciseId: string): string {
  if (unit === 'distance') return 'km';
  if (unit === 'time') return isCardioChallengeExercise(exerciseId) ? 'min' : 'sec';
  return 'reps';
}

/** 🏷️ L’UNITÉ DE L’OBJECTIF affiché : en mode SÉRIES l’objectif se compte en séries,
 *  sinon c’est l’unité de la valeur.
 *
 *  ⚠️ NE PAS l’employer pour le cumul des séries : le champ `reps` d’une série porte une
 *  VALEUR (des reps, des secondes ou des minutes), jamais un nombre de séries — c’est
 *  `challengeValueUnit` qu’il faut là. */
export function challengeUnitLabel(
  unit: Challenge['unit'],
  exerciseId: string,
  countMode?: 'reps' | 'sets',
): string {
  return countMode === 'sets' ? 'séries' : challengeValueUnit(unit, exerciseId);
}

/** ⚖️ CE QUE LA PRIME DE COMPLÉTION AJOUTE, rapporté à l’effort planifié.
 *
 *  ⚠️ SIGNALÉ PAR L’UTILISATEUR — « 24k d’XP ??? ». Corriger l’unité (v0.768) rendait aux
 *  défis en kilomètres une prime arithmétiquement cohérente… et **+24 100 XP d’un coup**
 *  sur un compte réel, soit **+24 100 d’énergie** — 602 runs de donjon offerts, alors que
 *  toute la doctrine tient sur « l’énergie lie le jeu au volume d’entraînement ».
 *
 *  ⚠️ LA CONVERSION N’ÉTAIT POURTANT PAS TROP GÉNÉREUSE : mesuré, la marche était payée
 *  **2,8× son effort** contre **3,5×** pour les pompes. Le chiffre était énorme parce que
 *  158 km, c’est 31 heures d’activité. Le vrai déséquilibre est ailleurs : pour un défi
 *  de pompes, la prime est la RÉCOMPENSE PRINCIPALE (rien d’autre ne paie ces reps) ;
 *  pour une sortie, l’effort est DÉJÀ intégralement payé par le journal Cardio, donc la
 *  prime n’est qu’un BONUS D’ENGAGEMENT — pas une seconde paie.
 *
 *  ⚠️ `OUTING_BONUS_PCT` EST EXPRIMÉ COMME ON LE PENSE (« 10 % de l’XP que le défi a fait
 *  gagner », formulation de l’utilisateur) et CONVERTI en coefficient d’effort planifié par
 *  `REP_XP` — jamais un second nombre écrit à la main qui pourrait dériver du premier. */
const COMPLETION_SHARE = 0.25;
const OUTING_BONUS_PCT = 0.1;
const COMPLETION_OUTING = OUTING_BONUS_PCT * REP_XP;
function completionShare(ch: Challenge): number {
  return effortPaidByOutings(ch) ? COMPLETION_OUTING : COMPLETION_SHARE;
}

function effortUnit(ch: Challenge): number {
  if (ch.unit === 'distance') return kmEffort(ch.exercise_id);
  if (ch.unit === 'time') {
    // Une vraie SORTIE se compte en MINUTES ; le gainage et le conditionnement, en
    // SECONDES au chrono — deux unités homonymes, deux barèmes.
    return isCardioChallengeExercise(ch.exercise_id)
      ? minEffort(ch.exercise_id)
      : 1 / GAINAGE_SEC_PER_REP;
  }
  return 1;
}
/** Secondes de gainage qui valent une rep. ⚠️ C’était un `/4` nu ; le nommer évite
 *  qu’on le reprenne un jour pour des minutes, ce qui est exactement ce qui s’est passé. */
const GAINAGE_SEC_PER_REP = 4;
/** Équivalent-reps d’un kilomètre, et d’une minute de sortie. DÉRIVÉS de la formule
 *  d’XP des sorties : une seule source de vérité pour « ce que vaut un effort ». */
function kmEffort(exerciseId: string): number {
  const a = defaultActivityForChallenge(exerciseId);
  return refOutingXp(a, 1, 60 / REF_SPEED_KMH[a]);
}
function minEffort(exerciseId: string): number {
  const a = defaultActivityForChallenge(exerciseId);
  return refOutingXp(a, REF_SPEED_KMH[a] / 60, 1);
}
/** L’XP d’une sortie de référence, ramenée en équivalent-reps (points bruts ÷ REP_XP). */
function refOutingXp(activity: CardioActivity, km: number, min: number): number {
  const xp = cardioSessionXp({
    schema_version: '1.0',
    activity,
    distance_km: km,
    duration_min: min,
  } as CardioLog);
  return xp / XP_MULT / REP_XP;
}

/**
 * LA PART RÉELLEMENT FAITE, plafonnée à 1.
 *
 * ⚠️ Un défi marqué `'done'` touchait la prime calculée sur l’effort PLANIFIÉ, quelle que
 * soit la part accomplie — mesuré sur le compte réel, des défis à effort quasi nul
 * sortaient à un rapport prime/effort de **15 à 27** quand la bande normale va de 1,2 à
 * 2,16. La règle « un défi `'done'` ajusté sous le total garde sa prime » visait juste (le
 * moteur adaptatif peut abaisser les jours restants APRÈS coup, et on ne doit pas punir
 * ça), mais elle ouvrait la porte à une prime pleine pour un travail qui n’a pas eu lieu.
 *
 * ⚠️ UN DÉFI RÉELLEMENT COMPLÉTÉ NE PERD RIEN : `isChallengeComplete` teste exactement
 * `done × effortUnit >= total`, donc ce quotient y vaut 1 par construction. Le correctif
 * ne mord QUE sur l’écart entre « marqué terminé » et « fait ».
 */
function doneShare(ch: Challenge): number {
  const total = plannedEffort(ch);
  if (total <= 0) return 0;
  const done = ch.progress.reduce((a, x) => a + (x.done || 0), 0) * effortUnit(ch);
  return Math.min(1, Math.max(0, done / total));
}

/** La prime de complétion d’UN défi, en points bruts (avant `XP_MULT`).
 *  ⚠️ UNE SEULE implémentation : elle vivait en DEUX exemplaires — le cumul global et la
 *  décomposition affichée — recopiés à l’identique. Deux copies d’une formule d’XP finissent
 *  par diverger, et c’est l’écran qui ment en dernier. */
function completionBonusOf(ch: Challenge): number {
  // 🔁 Découverte : pas d'objectif à réussir, donc PAS de prime (sinon on en lancerait un par
  // semaine pour la prime). Les reps rapportent leur XP normale (`effortXpRaw`).
  if (ch.format === 'open') return 0;
  // ⌛ Arrivé à terme sans son total : la clôture automatique ne verse rien de plus.
  if (isLapsedChallenge(ch)) return 0;
  const total = plannedEffort(ch);
  if (total <= 0 || !(isChallengeComplete(ch) || ch.status === 'done')) return 0;
  // Prime adaptée au format. Le poids de rep pondère la magnitude (pas la complétion).
  // - CUMULÉ (reps globales) = objectif de VOLUME → prime ∝ reps × (1 + avance).
  // - X/jour = objectif de RÉGULARITÉ → × multiplicateur des jours réellement tenus.
  const mult =
    ch.format === 'cumulative' ? 1 + earlyFinishFraction(ch) : durationMultiplier(activeDaysOf(ch));
  // Base : en mode SÉRIES l'effort réel est en REPS (pas en nb de séries).
  const base = ch.config.count_mode === 'sets' ? challengeTotalReps(ch) : total;
  const weight = (ch.unit === 'reps' ? (ch.rep_weight ?? 1) : 1) * assistMult(ch.config.assisted);
  return completionShare(ch) * base * weight * mult * doneShare(ch);
}

function plannedEffort(ch: Challenge): number {
  const raw =
    ch.format === 'cumulative'
      ? (ch.config.total ?? 0)
      : ch.daily_targets.reduce((a, t) => a + t, 0);
  return raw * effortUnit(ch);
}

/** Multiplicateur de durée sur la prime : plus le défi est long, plus la prime
 *  croît vite (super-linéaire) → aller au bout d'un long défi est nettement plus
 *  rentable que de découper en petits. Plafonné (×5 à 120 j).
 *  Basé sur les JOURS ACTIFS (non repos), pas le calendrier : bourrer de jours de
 *  repos ne gonfle pas le multiplicateur pour un même travail réel (anti-faille). */
function durationMultiplier(activeDays: number): number {
  return 1 + Math.min(Math.max(0, activeDays), 120) / 30;
}

/**
 * Nombre de jours RÉELLEMENT actifs (où l'on a progressé), plafonné à la durée.
 * Anti-abus : on ne se base PAS sur la durée planifiée — sinon choisir une longue
 * durée puis finir en 1 jour donnerait le gros multiplicateur sans l'engagement.
 * La prime récompense donc l'assiduité réelle (jours travaillés), pas la durée affichée.
 */
export function activeDaysOf(ch: Challenge): number {
  const worked = ch.progress.filter((p) => (p.done || 0) > 0).length;
  return Math.min(worked, ch.duration_days);
}

// Matériel qui ajoute une CHARGE externe (≠ structurel : pullup_bar, dip_station,
// bench, rack ne portent pas de charge → poids du corps).
// (`ez_bar` y manquait : un curl barre EZ était traité « poids du corps » — option « assisté » absurde, rep sans le facteur de charge.)
const LOADED_EQUIPMENT = [
  'barbell',
  'ez_bar',
  'trap_bar',
  'dumbbells',
  'kettlebell',
  'machine',
  'cable',
];

/** Exo INTRINSÈQUEMENT assisté (variante « (élastique) » : tractions/dips assistés).
 *  Détecté par le nom → sa rep vaut moins (comme une rep « assisté » cochée), et on
 *  ne propose PAS l'option « assisté » dessus (elle est déjà dans l'exo). */
export function isAssistedExercise(name?: string | null): boolean {
  return /assist[ée]/i.test(name ?? '');
}

/** Exo au poids du corps (aucune charge externe) → l'option « assisté » a du sens.
 *  Sauf les variantes DÉJÀ assistées (l'assistance est intrinsèque → pas de case). */
export function isBodyweightExercise(
  equipmentRequired?: string[] | null,
  name?: string | null,
): boolean {
  if (isAssistedExercise(name)) return false;
  return !(equipmentRequired ?? []).some((e) => LOADED_EQUIPMENT.includes(e));
}

/** VRAI poids du corps : AUCUN matériel requis (equipment_required vide) → pompes, gainage,
 *  squat, abdos… Plus STRICT que isBodyweightExercise (qui tolère élastique / barre de
 *  traction). Sert à distinguer visuellement les exos « zéro matériel » (défis / Défi 360).
 *  Exclut les activités CARDIO (course/marche/vélo, tag `cardio`) : ce ne sont pas des exos
 *  « poids du corps » (le vélo demande un vélo) → pas de badge dessus. */
export function isNoEquipmentExercise(
  equipmentRequired?: string[] | null,
  tags?: string[] | null,
): boolean {
  if ((tags ?? []).includes('cardio')) return false;
  return (equipmentRequired ?? []).length === 0;
}

/**
 * Poids d'une rep selon l'exo (XP juste) : facteur muscles (isolation vs composé,
 * via le nb de muscles travaillés) × facteur charge (résisté ou poids du corps).
 * Dérivé automatiquement de la biblio, figé sur le défi à la création.
 *  - 1 muscle → 0,6 · 2 → 1,0 · 3+ → 1,3 ; chargé → ×1,25.
 * Variante INTRINSÈQUEMENT assistée (nom « assisté ») → × ASSIST_MULT : une rep
 * assistée vaut moins, comme « exo non-assisté + case cochée » (pas de double compte).
 */
export function repWeightFromExercise(
  muscleSecondary?: string[] | null,
  equipmentRequired?: string[] | null,
  name?: string | null,
): number {
  const muscles = 1 + (muscleSecondary?.length ?? 0);
  const muscleFactor = muscles <= 1 ? 0.6 : muscles === 2 ? 1 : 1.3;
  const loaded = (equipmentRequired ?? []).some((e) => LOADED_EQUIPMENT.includes(e));
  const assist = isAssistedExercise(name) ? ASSIST_MULT : 1;
  return Math.round(muscleFactor * (loaded ? 1.25 : 1) * assist * 100) / 100;
}

/** Jour (index 0-based) où un défi CUMULÉ atteint son total ; -1 si pas atteint. */
function cumulativeCompletionDay(ch: Challenge): number {
  const total = ch.config.total ?? 0;
  if (total <= 0) return -1;
  const sorted = [...ch.progress].filter((p) => p.day >= 0).sort((a, b) => a.day - b.day);
  let sum = 0;
  for (const p of sorted) {
    sum += p.done || 0;
    if (sum >= total) return p.day;
  }
  return -1;
}

/** Fraction d'avance d'un défi cumulé terminé : jours gagnés / durée (0..~1). */
function earlyFinishFraction(ch: Challenge): number {
  if (ch.format !== 'cumulative' || ch.duration_days <= 0) return 0;
  const cd = cumulativeCompletionDay(ch);
  if (cd < 0) return 0;
  const daysSaved = Math.max(0, ch.duration_days - (cd + 1));
  return daysSaved / ch.duration_days;
}

/** Séries réalisées d'un jour (mode 'sets', ou détail optionnel en mode 'reps'). */
function daySets(p: DayProgress): ChallengeSet[] {
  return p.sets ?? [];
}
/** Reps totales réalisées (pour l'XP) : Σ reps des séries en mode 'sets' (où `done`
 *  = nb de séries), sinon `done` (mode 'reps', où done = reps). */
export function challengeTotalReps(c: Challenge): number {
  if (c.config.count_mode === 'sets')
    return c.progress.reduce((a, p) => a + daySets(p).reduce((b, s) => b + (s.reps || 0), 0), 0);
  return c.progress.reduce((a, p) => a + (p.done || 0), 0);
}
/** Reps pondérées par l'assistance : per-série en mode 'sets', flag global en 'reps'. */
function assistedReps(c: Challenge): number {
  if (c.config.count_mode === 'sets')
    return c.progress.reduce(
      (a, p) => a + daySets(p).reduce((b, s) => b + (s.reps || 0) * assistMult(s.assisted), 0),
      0,
    );
  return challengeTotalReps(c) * assistMult(c.config.assisted);
}
/** Tonnage réalisé (Σ reps×poids) — issu des séries (poids saisi). */
function challengeTonnage(c: Challenge): number {
  return c.progress.reduce(
    (a, p) => a + daySets(p).reduce((b, s) => b + (s.reps || 0) * (s.weight || 0), 0),
    0,
  );
}

/** XP d'EFFORT brute (avant XP_MULT) d'un défi, quel que soit le format :
 *  - reps → Σ reps assistées × REP_XP × poids-de-rep + tonnage/500 ;
 *  - TEMPS au chrono (gainage OU conditionnement) → 1 pt / 4 s × REP_XP ;
 *  - VRAIE sortie cardio (temps=minutes ou distance) → 0 (compté via les sorties, pas de doublon).
 *  La piste (muscu/cardio) est décidée en aval par `isCardioTrackChallenge` (useProgress). */
function effortXpRaw(c: Challenge): number {
  if (c.unit === 'reps')
    return assistedReps(c) * REP_XP * (c.rep_weight ?? 1) + challengeTonnage(c) / 500;
  if (c.unit === 'time' && !isCardioChallengeExercise(c.exercise_id)) {
    const secs = c.progress.reduce((a, p) => a + (p.done || 0), 0);
    return (secs / 4) * REP_XP;
  }
  return 0;
}

/** XP « d'effort » d'une journée de défi — sert à afficher l'XP gagnée jour par
 *  jour dans les historiques. Depuis les SÉRIES si présentes (reps assistées +
 *  tonnage), sinon depuis `done` (reps mode). La prime de complétion n'est PAS
 *  répartie par jour (cf. `challengeXpPoints`). Gainage (temps) → 0 par jour. */
export function challengeDayXp(ch: Challenge, p: DayProgress): number {
  if (ch.unit === 'time') {
    // Temps au chrono (gainage/conditionnement) → XP selon le temps (1 pt / 4 s) ; les
    // vraies sorties cardio (minutes) sont comptées via les sorties.
    if (isCardioChallengeExercise(ch.exercise_id)) return 0;
    const secs = p.done || 0;
    return secs > 0 ? Math.round((secs / 4) * REP_XP * XP_MULT) : 0;
  }
  if (ch.unit !== 'reps') return 0;
  const sets = daySets(p);
  if (sets.length) {
    const reps = sets.reduce((a, s) => a + (s.reps || 0) * assistMult(s.assisted), 0);
    const ton = sets.reduce((a, s) => a + (s.reps || 0) * (s.weight || 0), 0);
    return Math.round((reps * REP_XP * (ch.rep_weight ?? 1) + ton / 500) * XP_MULT);
  }
  const done = p.done || 0;
  if (done <= 0) return 0;
  return Math.round(done * REP_XP * (ch.rep_weight ?? 1) * XP_MULT);
}

/** Points d'XP issus des CHALLENGES (modèle « total ») :
 *  - reps réalisées × REP_XP (défis en reps ; le cardio est compté via les sorties) ;
 *  - PRIME de complétion versée UNIQUEMENT quand le TOTAL est atteint (souple : jours
 *    de repos/rattrapage OK) = 25 % de l'effort planifié × multiplicateur de durée.
 *  Pas de bonus « par jour » (parité avec le sport libre). */
export function challengeXpPoints(challenges: Challenge[]): number {
  // XP d'effort : reps (Σ reps + tonnage) OU gainage (temps) — cf. effortXpRaw.
  // ⚠️ LE TOTAL EST LA SOMME DE CE QUE CHAQUE DÉFI VAUT À L’ÉCRAN. On arrondissait la
  // prime en points BRUTS avant de la multiplier par XP_MULT, quand la décomposition
  // affichée arrondissait après : les deux lectures pouvaient différer d’un point sur le
  // MÊME défi, donc la somme des parts ne faisait pas le tout. Un seul arrondi, un seul
  // endroit — et une seule implémentation de la prime (cf. `completionBonusOf`).
  return challenges.reduce((a, c) => a + challengeXpBreakdown(c).total, 0);
}

/** Décompose l'XP d'UN défi : part des reps vs prime de complétion (pour l'affichage
 *  sur les défis terminés). Mêmes formules que challengeXpPoints, mais par défi. */
export function challengeXpBreakdown(c: Challenge): { reps: number; bonus: number; total: number } {
  const repsXp = effortXpRaw(c);
  const bonusXp = completionBonusOf(c);
  const reps = Math.round(repsXp * XP_MULT);
  const bonus = Math.round(bonusXp * XP_MULT);
  return { reps, bonus, total: reps + bonus };
}

/** Jour où la PRIME de complétion d'un défi est tombée (YYYY-MM-DD), ou null si le défi
 *  n'en verse pas. Cumulé : le jour où le total a été atteint ; sinon le dernier jour
 *  travaillé. Sert à dater la prime dans l'historique d'énergie, qui ne la montrait nulle
 *  part (seul l'effort jour par jour y figurait). */
export function challengeBonusDate(c: Challenge): string | null {
  if (challengeXpBreakdown(c).bonus <= 0) return null;
  const worked = c.progress.filter((p) => p.done > 0);
  if (c.format === 'cumulative') {
    const day = cumulativeCompletionDay(c);
    const hit = worked.find((p) => p.day === day);
    if (hit) return hit.date;
  }
  const dates = worked.map((p) => p.date).sort();
  return dates.length ? dates[dates.length - 1]! : null;
}

// ── 🔁 FRACTIONNÉ : « +1 » PAR PRISE, ET LE DÉFI « DÉCOUVERTE » ────────────────────────
// « Un challenge de tractions, et toute la semaine on rentre une traction à la fois. » Une
// prise ajoute ses reps au jour (comme n'importe quelle contribution : `done` est un total de
// reps) ET garde son détail (`sets` + `mini` + `at`).
//
// ⚠️ L'XP d'un challenge est LINÉAIRE en reps (`done × REP_XP × poids de rep`, sans la racine
// par série du 360 ni terme de durée) : 30 prises d'1 rep valent exactement 3 séries de 10.
// Rien à corriger ici — le test le garde.

/** Ce challenge est-il FRACTIONNÉ (choisi comme tel à la création) ? Un défi Découverte l'est
 *  toujours ; les autres formats portent `config.fraction`. */
export function isFractionChallenge(ch: Pick<Challenge, 'format' | 'config'>): boolean {
  return ch.format === 'open' || ch.config?.fraction === true;
}
/** Ce challenge se saisit-il par prises ? Des reps (pas des séries, pas du temps) sur un exo
 *  qui se fractionne, tant que le défi est en cours. ⚠️ « +1 » n'est offert QUE sur un défi
 *  fractionné — et sur un défi de reps classique qui contient déjà des prises (créé avant le
 *  choix du mode, v1.313.0) : on ne retire pas la saisie à qui l'utilisait. */
export function fractionAllowed(ch: Challenge): boolean {
  return (
    ch.status === 'active' &&
    ch.unit === 'reps' &&
    ch.config.count_mode !== 'sets' &&
    fractionableExercise(ch.exercise_id) &&
    (isFractionChallenge(ch) || ch.progress.some((p) => (p.sets ?? []).some((s) => s.mini)))
  );
}
export const isOpenChallenge = (ch: Pick<Challenge, 'format'>): boolean => ch.format === 'open';

/** Ajoute une prise de `n` reps au jour `dateIso` : progression mise à jour, ou null (hors
 *  plage, n ≤ 0, ou défi qui ne se fractionne pas). `tpl` = charge/assistance de la dernière
 *  série ; `at` = l'heure (ISO). Pur : ne modifie pas `ch`. */
export function addFractionTake(
  ch: Challenge,
  dateIso: string,
  n: number,
  tpl: { weight: number | null; assisted: boolean },
  at: string,
): DayProgress[] | null {
  if (ch.unit !== 'reps' || ch.config.count_mode === 'sets') return null;
  const next = addContribution(ch, dateIso, n);
  if (!next) return null;
  const e = next.find((p) => p.day === diffDays(ch.start_date, dateIso))!;
  e.sets = [
    ...(e.sets ?? []),
    { reps: n, weight: tpl.weight, assisted: tpl.assisted, mini: true, at },
  ];
  return next;
}

/** Retire la DERNIÈRE prise du jour (jamais une vraie série) et ses reps du total ; null s'il
 *  n'y en a pas. Pur. */
export function removeLastFractionTake(ch: Challenge, dateIso: string): DayProgress[] | null {
  const day = diffDays(ch.start_date, dateIso);
  if (day < 0 || day >= ch.duration_days) return null;
  const progress = ch.progress.map((p) => ({ ...p }));
  const e = progress.find((p) => p.day === day);
  const sets = e?.sets ?? [];
  let i = sets.length - 1;
  while (i >= 0 && !sets[i]!.mini) i--;
  if (!e || i < 0) return null;
  const removed = sets[i]!;
  e.sets = sets.filter((_, k) => k !== i);
  e.done = Math.max(0, Math.round((e.done - (removed.reps || 0)) * 100) / 100);
  if (ch.format !== 'cumulative' && (ch.daily_targets[day] ?? 0) > 0)
    e.completed = e.done >= e.target;
  return progress;
}

/** Le compteur du jour : toutes les reps (prises ET vraies séries : c'est le même total) et le
 *  nombre de prises. */
export function fractionDay(p: DayProgress | undefined): { reps: number; takes: number } {
  return {
    reps: p?.done || 0,
    takes: (p?.sets ?? []).filter((s) => s.mini).length,
  };
}

/** Une ligne d'historique : une série pleine, ou toutes les prises d'un jour (ou d'un lot). */
export type ChallengeSetLine<T> =
  | { kind: 'set'; set: T; index: number }
  | { kind: 'mini'; date: string; reps: number; takes: number };
/** Regroupe les prises d'un même jour en UNE ligne ; les séries pleines restent seules. */
export function groupChallengeSets<T extends { reps: number; mini?: true; date?: string }>(
  sets: readonly T[],
): ChallengeSetLine<T>[] {
  const out: ChallengeSetLine<T>[] = [];
  sets.forEach((s, index) => {
    if (!s.mini) return void out.push({ kind: 'set', set: s, index });
    const date = s.date ?? '';
    const g = out.find((l) => l.kind === 'mini' && l.date === date);
    if (g && g.kind === 'mini') {
      g.reps += s.reps || 0;
      g.takes += 1;
    } else out.push({ kind: 'mini', date, reps: s.reps || 0, takes: 1 });
  });
  return out;
}

/** Dernier jour (inclus) d'un défi. */
export function challengeEndDate(ch: Pick<Challenge, 'start_date' | 'duration_days'>): string {
  return addDaysIso(ch.start_date, Math.max(1, ch.duration_days) - 1);
}
/** LE statut réel d'un défi — SOURCE UNIQUE : passé son dernier jour (inclus), un défi « actif »
 *  est terminé. ⚠️ À LIRE chez un AMI au lieu du champ stocké : la clôture n'est écrite que quand
 *  son propriétaire ouvre l'app (même piège que `comboNextStatus`). */
export function challengeNextStatus(
  ch: Pick<Challenge, 'status' | 'start_date' | 'duration_days'>,
  todayIso: string,
): ChallengeStatus {
  return ch.status === 'active' && todayIso > challengeEndDate(ch) ? 'done' : ch.status;
}

/** Arrivé à son terme SANS atteindre son total : « terminé », mais ni réussite ni prime. */
export function isLapsedChallenge(ch: Challenge): boolean {
  // ⚠️ Le statut compte : un défi échu puis ABANDONNÉ garde la marque, mais c'est un abandon.
  return ch.status === 'done' && ch.config.lapsed === true && !isChallengeComplete(ch);
}

/** Pendant combien de jours après le terme on propose de continuer. */
export const RESUME_WINDOW_DAYS = 7;
/** Les rallonges proposées. */
export const RESUME_CHOICES = [3, 7] as const;

/** Peut-on encore proposer de continuer ce défi ? (jamais un Découverte : 7 jours, point) */
export function canResumeChallenge(ch: Challenge, todayIso: string): boolean {
  const since = diffDays(challengeEndDate(ch), todayIso);
  return (
    ch.format !== 'open' &&
    ch.status === 'done' &&
    isLapsedChallenge(ch) &&
    !ch.config.resume_declined &&
    since >= 1 &&
    since <= RESUME_WINDOW_DAYS
  );
}

/** Le bilan d'un défi Découverte. */
export interface OpenReport {
  total: number;
  /** Jours où l'on a fait au moins une rep, sur `days`. */
  activeDays: number;
  days: number;
  /** Meilleur jour (le plus récent à égalité) ; null si rien. */
  bestDay: { date: string; reps: number } | null;
  /** Reps par jour ACTIF (arrondi à 0,1). */
  avgPerActiveDay: number;
  takes: number;
  /** Reps par heure de la journée (24 cases, heure locale), d'après l'heure des prises ;
   *  null quand aucune prise n'en porte (défis saisis sans heure). */
  byHour: number[] | null;
}
export function openChallengeReport(ch: Challenge): OpenReport {
  const days = ch.progress.filter((p) => (p.done || 0) > 0);
  const total = Math.round(days.reduce((a, p) => a + p.done, 0) * 100) / 100;
  let best: OpenReport['bestDay'] = null;
  for (const p of [...days].sort((a, b) => (a.date < b.date ? -1 : 1)))
    if (!best || p.done >= best.reps) best = { date: p.date, reps: p.done };
  const stamped = days.flatMap((p) => (p.sets ?? []).filter((s) => s.at && s.reps > 0));
  let byHour: number[] | null = null;
  if (stamped.length) {
    byHour = Array.from({ length: 24 }, () => 0);
    for (const s of stamped) {
      const h = new Date(s.at!).getHours();
      if (Number.isFinite(h)) byHour[h] = byHour[h]! + s.reps;
    }
  }
  return {
    total,
    activeDays: days.length,
    days: ch.duration_days,
    bestDay: best,
    avgPerActiveDay: days.length ? Math.round((total / days.length) * 10) / 10 : 0,
    takes: days.reduce((a, p) => a + (p.sets ?? []).filter((s) => s.mini).length, 0),
    byHour,
  };
}
