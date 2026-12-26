/**
 * 🏅 LA SAISON (v1.384.0 ; demandé par l'utilisateur après la simulation d'un joueur chevronné :
 * « rien à anticiper, pas de rythme » — la piste 10, « saison de 4 semaines », gardée en réserve).
 *
 * Décisions (validées une à une) :
 * - **Calendrier commun** : 4 semaines pleines (lundi → dimanche), une FONCTION PURE de la date
 *   (comme `islandCondition`) — rien n'est stocké, rien à migrer, tout le monde sur la même
 *   saison, on peut se comparer.
 * - **Un thème de sport** : un type d'effort compte DOUBLE dans les points. Il pousse à varier le
 *   sport sans toucher à l'énergie ni à la puissance : les points ne sont qu'un SCORE.
 * - **Les points = l'XP de sport de la période** : la liste datée de l'Agenda (`useDatedXp`), donc
 *   rien n'est compté deux fois et aucune saisie de plus. ⚠️ Cette XP n'est PAS de l'énergie : le
 *   thème ×2 ne rapporte aucune énergie de plus.
 * - **Titre et trophée, rien d'autre** : ni % de puissance, ni XP, ni or, ni rune. Un palier
 *   atteint se lit sur la page et se garde dans l'historique (relu à chaque fois : les saisons
 *   passées se recalculent sur les mêmes séances).
 *
 * ⚠️ MESURÉ (simulation d'un joueur chevronné, XP/jour : 256, 462, 1 066) : une saison de 28 jours
 * pèse ~7 200, ~12 900 et ~29 800 points sans thème. Les paliers (3 000 · 7 000 · 14 000 · 28 000)
 * cadrent ces trois profils (Bronze → Argent → Or → Diamant). Premier calage, à ajuster sur ce
 * que les joueurs font vraiment.
 */

/** Saison masquée à la demande de l'utilisateur (v1.424.1) : repasser à `true` pour la remontrer.
 *  La page `/season` et le calcul restent en place. */
export const SEASON_VISIBLE: boolean = false;

/** Longueur d'une saison : quatre semaines. */
export const SEASON_DAYS = 28;
export const SEASON_WEEKS = 4;
/** Un lundi : la saison 0 commence ici, les suivantes toutes les 28 jours. */
const EPOCH = '2026-01-05';

/** Les types d'efforts de l'Agenda (`Entry['kind']`). */
export type SeasonKind = 'muscu' | 'tennis' | 'cardio' | 'challenge' | 'combo' | 'boss';

export type ThemeId = 'force' | 'endurance' | 'raquette' | 'libre';

export interface SeasonTheme {
  id: ThemeId;
  emoji: string;
  /** « Saison de la Force » */
  name: string;
  /** Ce qui compte double (vide = rien, la saison libre). */
  boosted: readonly SeasonKind[];
  /** La règle en une phrase. */
  rule: string;
}

/** La rotation : une saison, un thème, dans cet ordre. */
export const SEASON_THEMES: readonly SeasonTheme[] = [
  {
    id: 'force',
    emoji: '🏋️',
    name: 'Saison de la Force',
    boosted: ['muscu', 'combo'],
    rule: 'Les séances de muscu et le Défi 360 comptent double.',
  },
  {
    id: 'endurance',
    emoji: '🏃',
    name: 'Saison de l’Endurance',
    boosted: ['cardio'],
    rule: 'Le cardio (course, vélo, marche…) compte double.',
  },
  {
    id: 'raquette',
    emoji: '🎾',
    name: 'Saison de la Raquette',
    boosted: ['tennis'],
    rule: 'Le tennis (court et prépa) compte double.',
  },
  {
    id: 'libre',
    emoji: '🌀',
    name: 'Saison libre',
    boosted: [],
    rule: 'Aucun bonus : tout ce que tu fais compte pareil.',
  },
];

/** Multiplicateur d'un effort mis en avant. */
export const SEASON_BOOST = 2;

export interface SeasonTier {
  id: 'bronze' | 'argent' | 'or' | 'diamant';
  emoji: string;
  label: string;
  /** Points pour l'atteindre. */
  at: number;
}

export const SEASON_TIERS: readonly SeasonTier[] = [
  { id: 'bronze', emoji: '🥉', label: 'Bronze', at: 3000 },
  { id: 'argent', emoji: '🥈', label: 'Argent', at: 7000 },
  { id: 'or', emoji: '🥇', label: 'Or', at: 14000 },
  { id: 'diamant', emoji: '💎', label: 'Diamant', at: 28000 },
];

export interface Season {
  /** Numéro (0 = la première, depuis le lundi 2026-01-05). */
  index: number;
  /** « Saison N » : l'index + 1, ce que le joueur lit. */
  number: number;
  theme: SeasonTheme;
  /** Premier et dernier jour (inclus), AAAA-MM-JJ. */
  start: string;
  end: string;
}

// ── Dates (UTC sur des chaînes AAAA-MM-JJ : aucun fuseau, aucun changement d'heure) ───────────
const DAY_MS = 86_400_000;
const utc = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y!, (m ?? 1) - 1, d ?? 1);
};
const isoOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const addDays = (iso: string, n: number) => isoOf(utc(iso) + n * DAY_MS);
/** Jours entre deux dates (b − a). */
const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / DAY_MS);

/** La saison qui contient ce jour (les jours d'avant la saison 0 ont des index négatifs, valides). */
export function seasonOf(day: string): Season {
  const index = Math.floor(daysBetween(EPOCH, day) / SEASON_DAYS);
  const start = addDays(EPOCH, index * SEASON_DAYS);
  const themes = SEASON_THEMES.length;
  return {
    index,
    number: index + 1,
    theme: SEASON_THEMES[((index % themes) + themes) % themes]!,
    start,
    end: addDays(start, SEASON_DAYS - 1),
  };
}

/** Où l'on en est ce jour-là : jour 1..28, semaine 1..4, jours restants (0 le dernier jour). */
export function seasonProgress(
  season: Season,
  day: string,
): { dayNo: number; week: number; daysLeft: number; over: boolean; notStarted: boolean } {
  const dayNo = daysBetween(season.start, day) + 1;
  const clamped = Math.min(SEASON_DAYS, Math.max(1, dayNo));
  return {
    dayNo: clamped,
    week: Math.floor((clamped - 1) / 7) + 1,
    daysLeft: Math.max(0, SEASON_DAYS - dayNo),
    over: dayNo > SEASON_DAYS,
    notStarted: dayNo < 1,
  };
}

/** Le strict nécessaire d'une activité : un instant, son type, son XP. */
export interface SeasonEntry {
  ts: number;
  kind: SeasonKind;
  xp: number;
}

export interface SeasonScore {
  /** Points de la saison (thème compris), arrondis. */
  total: number;
  /** Points par semaine (4 cases). */
  weeks: number[];
  /** Ce que le thème a ajouté en plus de l'XP brute. */
  bonus: number;
}

/** Le jour local d'un instant (le jour du joueur, pas celui d'un serveur en UTC). */
function localDay(ts: number): string {
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** Les points d'une saison : l'XP de chaque activité DATÉE dans la saison, ×2 si son type est mis
 *  en avant par le thème. Une activité hors saison, ou sans XP, ne compte pas. */
export function seasonScore(entries: readonly SeasonEntry[], season: Season): SeasonScore {
  const weeks = [0, 0, 0, 0];
  let bonus = 0;
  for (const e of entries) {
    if (!(e.xp > 0)) continue;
    const day = localDay(e.ts);
    if (day < season.start || day > season.end) continue;
    const week = Math.min(SEASON_WEEKS, Math.floor(daysBetween(season.start, day) / 7) + 1) - 1;
    const boosted = season.theme.boosted.includes(e.kind);
    const pts = e.xp * (boosted ? SEASON_BOOST : 1);
    if (boosted) bonus += e.xp * (SEASON_BOOST - 1);
    weeks[week]! += pts;
  }
  const w = weeks.map((x) => Math.round(x));
  return { total: w.reduce((a, b) => a + b, 0), weeks: w, bonus: Math.round(bonus) };
}

/** Le plus haut palier atteint, ou `null` sous le Bronze. */
export function seasonTier(points: number): SeasonTier | null {
  let best: SeasonTier | null = null;
  for (const t of SEASON_TIERS) if (points >= t.at) best = t;
  return best;
}

/** Le palier suivant et ce qu'il reste à faire, ou `null` au sommet. */
export function nextSeasonTier(points: number): { tier: SeasonTier; missing: number } | null {
  const t = SEASON_TIERS.find((x) => points < x.at);
  return t ? { tier: t, missing: t.at - points } : null;
}

/** Le titre du palier gagné : « 🥈 Argent · Saison de la Force ». */
export function seasonTitle(tier: SeasonTier, season: Season): string {
  return `${tier.emoji} ${tier.label} · ${season.theme.name}`;
}

export interface PastSeason {
  season: Season;
  total: number;
  tier: SeasonTier | null;
}

/**
 * Les saisons TERMINÉES, de la plus récente à la plus ancienne, avec ce qu'elles ont rapporté —
 * recalculées sur les séances à chaque fois (aucun état). On ne montre pas une saison vide.
 */
export function seasonHistory(
  entries: readonly SeasonEntry[],
  today: string,
  max = 6,
): PastSeason[] {
  const current = seasonOf(today).index;
  const dated = entries.filter((e) => e.xp > 0);
  if (!dated.length) return [];
  const first = seasonOf(localDay(Math.min(...dated.map((e) => e.ts)))).index;
  const out: PastSeason[] = [];
  for (let i = current - 1; i >= first && out.length < max; i--) {
    const season = seasonOf(addDays(EPOCH, i * SEASON_DAYS));
    const { total } = seasonScore(entries, season);
    if (total > 0) out.push({ season, total, tier: seasonTier(total) });
  }
  return out;
}
