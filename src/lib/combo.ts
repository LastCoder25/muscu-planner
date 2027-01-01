// combo.ts — logique pure du Défi 360 (défi combiné hebdo full-body). Pur/testable.
// Modèle SÉRIES : l'objectif d'un exo = un nombre de SÉRIES/semaine (repère
// hypertrophie), chaque série enregistrée porte ses reps + son poids. XP façon
// séance : Σ reps×REP_XP×poids-de-rep + tonnage/500 + prime de bouclage.
import { REP_XP, assistMult, XP_MULT, MUSCU_MIN_XP } from './athlete';
// ⚠️ La règle d'arrêt est COMMUNE aux deux familles de défis : un 360 n'est qu'un défi
// d'une autre forme, et l'utilisateur attend le même comportement (« on garde les séries
// faites s'il a été commencé, comme pour les challenges »).
import { stopPlan, type StopPlan } from './challenges';
import { daysBetweenIso } from './loginStreak';
import { localDayIso } from './localDay';
import { bodyweightLoad } from './bodyweightLoad';
import { holdLoadable } from './loadedHold';
import { addDaysUtcIso } from './startDate';
import { COMBO_SLOTS, comboSlot, comboSlotRank, swapSlotsOf } from '@/data/combo';
import { activeDayCount, activeElapsed, comboDates, offDaysOf } from '@/lib/comboOffDays';
import type { Level, Objective, SportPractice } from './types';
import type { ComboChestRecord } from './comboChest';
import {
  repRangeFor,
  repRangeForExercise,
  correctForExercise,
  prescribedReps,
  TIME_RANGE,
  OBJECTIVE_SCHEME,
  type RepRange,
} from './repScheme';

/** 🟦 RÉSISTANCE PAR ÉLASTIQUE : un NIVEAU de bande, pas des kg (la tension dépend de
 *  l'étirement). À l'opposé de l'assistance : l'élastique y rend l'exo plus DUR. */
export type ElasticBand = 'light' | 'medium' | 'strong' | 'xstrong';
export const ELASTIC_BANDS: readonly { id: ElasticBand; label: string }[] = [
  { id: 'light', label: 'Léger' },
  { id: 'medium', label: 'Moyen' },
  { id: 'strong', label: 'Fort' },
  { id: 'xstrong', label: 'Très fort' },
];
export function elasticBandLabel(b?: ElasticBand | null): string {
  return ELASTIC_BANDS.find((x) => x.id === b)?.label ?? '';
}

export interface ComboSet {
  date: string; // YYYY-MM-DD
  reps: number;
  weight?: number | null; // charge de la série (kg) — poids du corps = vide
  assisted?: boolean; // exo poids du corps fait assisté (élastique/machine) → XP ×0,6
  /** Élastique de RÉSISTANCE (niveau de bande). ⚠️ Exclusif avec `assisted` : un élastique
   *  aide OU résiste. Absent = aucun. N'entre pas dans l'XP (non mesuré). */
  band?: ElasticBand;
  /** Heure de saisie (ISO) : distingue les séries enchaînées des séries étalées pour le
   *  conseil de charge. Absente des séries saisies avant la v0.1159. */
  at?: string;
  /** 🧱 LEST (kg) d'une tenue lestable (planche, chaise : `legHoldLoadable`). Champ À PART de
   *  `weight` : des kg × secondes ne sont pas des kg soulevés, donc ni tonnage, ni 1RM, ni XP
   *  ne le lisent (décision v1.320.0 : aucune XP pour le lest). Pur affichage et mémoire. */
  lest?: number;
  /** 🔁 MINI-SÉRIE du mode FRACTIONNÉ (« grease the groove » : une traction toutes les 10-30
   *  min), posée par les boutons « +1 / +2 / +3 », jamais par la fenêtre de saisie. Le
   *  marqueur est sur la SÉRIE et non sur l'exo : l'XP et les conseils lisent la série, donc
   *  régler un exo en fractionné ne réécrit jamais l'XP déjà versée. */
  mini?: true;
  /** ↩ Série faite AVANT un changement d'unité de l'exo (« compter autrement », v1.367.0) : elle
   *  reste enregistrée avec ses vraies valeurs et compte toujours pour l'avancement, mais la fiche
   *  la montre à part (« Avant le changement : 2 séries ») au lieu de la fondre dans la nouvelle unité. */
  before?: true;
  /** Série FAITE SUR UN AUTRE EXO puis basculée ici par un changement d'exo en cours de
   *  défi (`transferComboLeg`). Elle compte pour l'avancement et les paliers de l'exo qui
   *  la porte, mais son XP, son tonnage et ses muscles restent ceux de l'exo d'origine :
   *  sans cette trace, 3 séries de squat barre deviendraient rétroactivement 3 séries de
   *  fentes, et l'XP déjà versée changerait. Absente = faite sur l'exo qui la porte. */
  origin?: ComboSetOrigin;
}
/** Ce qu'une série déplacée garde de l'exo sur lequel elle a été faite. */
export interface ComboSetOrigin {
  exercise_id: string;
  exercise_name: string;
  muscle_primary?: string | null;
  rep_weight: number;
  /** Charge mémorisée de l'exo d'origine : une série sans charge propre la reprenait pour
   *  le tonnage (`s.weight ?? leg.weight_kg`). La garder rend l'XP identique au bit près. */
  weight_kg?: number | null;
  /** Ce qui a VRAIMENT été fait, quand la série a été convertie à la bascule (reps, charge
   *  et assistance de l'exo d'origine). La série, elle, porte les valeurs de l'exo cible :
   *  c'est ce qui compte pour l'avancement et ce qui s'affiche dans son suivi (12 dips
   *  deviennent 5 reps de développé couché). Absente = série basculée avant la conversion
   *  (v0.1386) : ses valeurs sont alors celles de l'exo d'origine. */
  done?: ComboSetWork;
}
/** Reps (ou secondes), charge et assistance d'une série. */
export interface ComboSetWork {
  reps: number;
  weight?: number | null;
  assisted?: boolean;
}
// Ancien format (reps cumulées/jour) — lu pour migration des défis existants.
interface ComboLegEntry {
  date: string;
  reps: number;
}
// Mode de comptage d'un exo : par SÉRIES (target = nb de séries/sem, défaut), par
// REPS (target = total de reps/sem) ou par DURÉE (target = total de SECONDES/sem — gainage :
// les secondes sont stockées dans le champ `reps` de chaque série, comme les défis solo).
export type ComboCountMode = 'sets' | 'reps' | 'time';

export interface ComboLeg {
  slot: string;
  exercise_id: string;
  exercise_name: string;
  muscle_primary?: string | null;
  rep_weight: number; // poids de rep de l'exo (pour l'XP)
  target: number; // objectif : SÉRIES (mode 'sets') OU total REPS (mode 'reps') sur la sem
  count_mode?: ComboCountMode; // défaut 'sets' (rétro-compat)
  /** ⏱️ L'exo se SAISIT en secondes (tenue : gainage, chaise…), quel que soit ce qu'on COMPTE
   *  vers l'objectif (`count_mode`) : 'time' = total de secondes (bulles de 30 s), 'sets' = N
   *  tenues, chacune une série saisie en secondes. Absent = « saisi en secondes si compté en
   *  durée » (360 d'avant) — `legIsHold` est la seule lecture. */
  hold?: boolean;
  weight_kg?: number | null; // dernier poids utilisé → préremplissage de la prochaine série
  /** 🧱 Dernier lest choisi sur une tenue lestable : préremplit la série suivante. */
  lest_kg?: number | null;
  // Fourchette de reps CONSEILLÉE pour cet exo, FIGÉE à la création depuis l’objectif
  // d’entraînement (force / hypertrophie / endurance…) et corrigée par la nature de
  // l’exo (gainage → secondes, isolation → plancher relevé). Figée, et non relue du
  // profil à l’affichage : un 360 est le contrat de la semaine, il ne doit pas changer
  // sous les pieds du joueur qui édite son objectif en cours de route. Absente des 360
  // créés avant — cf. le repli de legRepRange.
  rep_min?: number;
  rep_max?: number;
  assistable?: boolean; // exo au poids du corps → propose l'option « assisté »
  /** ⚠️ LEGACY — LU, JAMAIS ÉCRIT. Le mode fractionné du 360 (v1.312.0) a été retiré : il vit
   *  désormais dans les challenges (format « Découverte »). Des 360 créés pendant cette
   *  version portent encore ce drapeau et des mini-séries (`ComboSet.mini`) : on les lit
   *  (affichage regroupé, XP déjà versée inchangée, dont la part dégressive au-delà de
   *  l'objectif) mais plus aucun écran ne les crée ni ne saisit de « +1 ». */
  fractional?: boolean;
  sets?: ComboSet[]; // séries réalisées (modèle courant)
  progress?: ComboLegEntry[]; // legacy (migration)
}
export interface ComboChallenge {
  id: string;
  name: string;
  start_date: string;
  duration_days: number;
  status: 'active' | 'done' | 'abandoned';
  legs: ComboLeg[];
  /** Contenu du coffre de fin, conservé au bouclage (migr. 0064). */
  chest?: ComboChestRecord | null;
  /** Réglages du défi. ⚠️ La colonne `config` jsonb existe déjà en base et était VIDE
   *  partout (mesuré) : y poser une marque ne demande aucune migration. */
  config?: ComboConfig | null;
}

/** 🧩 MODE « PAR GROUPE » (v1.357.0) : l'objectif est un VOLUME DE SÉRIES PAR GROUPE MUSCULAIRE,
 *  réparti librement entre les exos du groupe. Absent = « par exercice » (tous les 360 d'avant). */
export type ComboMode = 'exo' | 'group';
/** Objectif d'un groupe en mode groupe : séries sur la durée du défi (déjà au prorata). */
interface ComboGroupGoal {
  slot: string;
  target: number;
}
interface ComboConfig {
  /** Mode du défi. Absent = 'exo'. En mode 'group', les `legs` sont les exos AU MENU de chaque
   *  groupe (`target` 0, sans objectif propre) et `groups` porte l'objectif de chacun. */
  mode?: ComboMode;
  groups?: ComboGroupGoal[];
  /** 🎯 L'objectif choisi à la création (mode groupe, depuis la v1.374) : lu par
   *  `comboObjective`, qui sait le déduire des fourchettes pour les défis d'avant. */
  objective?: Objective;
  /** Le joueur a CLÔTURÉ lui-même (bouton retiré en v1.53 : le 360 se ferme seul à
   *  l'objectif). Encore lu pour les 360 clôturés ainsi avant. */
  closed_by_user?: boolean;
  /** 🗓️ Plafond de séries par GROUPE et par jour (informatif) et minimum de séries par JOUR : absents
   *  = aucune règle (`comboDayRules.ts`). Posés à la création, jamais sur un défi en cours. */
  day_cap?: number | null;
  day_min?: number | null;
  /** 📅 Jours indisponibles (reporter / annuler), et objectifs d'origine gardés tant qu'un jour est
   *  annulé : `comboOffDays.ts`. Absents = tous les jours comptent. */
  off_days?: { date: string; mode: 'skip' | 'spread' }[];
  base_targets?: { groups?: Record<string, number>; legs?: Record<string, number> } | null;
}

// Reps supposées par série pour l'estimation du volume planifié (prime de bouclage).
export const COMBO_PLAN_REPS = 10;

// ── DURÉE CHOISIE À LA CRÉATION (semaine en déplacement, week-end pris…) ─────────────
// De 3 jours (un groupe peut encore être travaillé deux fois, 48 h d'écart) à 7. Les
// objectifs hebdomadaires sont mis AU PRORATA des jours — tasser le volume d'une semaine
// en 3 jours sauterait la récupération —, et donc la prime de bouclage, qui suit l'objectif.
// Le coffre de fin aussi (`comboChestReward`) : deux défis de 3 jours ne doivent pas
// rapporter plus qu'une semaine au même rythme.
export const COMBO_MIN_DAYS = 3;
export const COMBO_MAX_DAYS = 7;

/** Part de semaine que couvre un défi de `days` jours (bornée 3/7 → 1). */
export function comboDayShare(days: number): number {
  const d = Math.min(COMBO_MAX_DAYS, Math.max(COMBO_MIN_DAYS, Math.round(days)));
  return d / 7;
}

/** Objectif hebdomadaire ramené à la durée du défi, jamais sous `min`. */
export function comboProrata(weekly: number, days: number, min = 1): number {
  return Math.max(min, Math.round(weekly * comboDayShare(days)));
}

/** Retire UNE série précise (celle qu'on a touchée), pas forcément la dernière.
 *  Rend une NOUVELLE liste ; un index hors limites (négatif, trop grand, décimal) ne
 *  retire rien, par construction du filtre — un double tap sur une case qui vient de
 *  disparaître ne doit pas emporter la voisine. */
export function removeSetAt(sets: readonly ComboSet[], index: number): ComboSet[] {
  return sets.filter((_, i) => i !== index);
}
/** Corrige UNE série (la case touchée) : reps, charge et assistance changent, le JOUR reste
 *  celui où elle a été faite — c’est lui qui décide si elle compte dans les temps. Un index
 *  hors limites ne change rien. */
export function updateSetAt(
  sets: readonly ComboSet[],
  index: number,
  patch: { reps: number; weight: number | null; assisted: boolean; band?: ElasticBand | null },
): ComboSet[] {
  return sets.map((s, i) => {
    if (i !== index) return s;
    const rest = { ...s };
    delete rest.band; // l’ancienne bande ne survit pas à la correction
    const band = patch.assisted ? null : patch.band;
    return {
      ...rest,
      reps: patch.reps,
      weight: patch.weight ?? null,
      assisted: patch.assisted,
      ...(band ? { band } : {}),
    };
  });
}

/** Séries réalisées (avec repli : convertit l'ancien `progress` en séries). */
export function legSets(leg: ComboLeg): ComboSet[] {
  if (leg.sets) return leg.sets;
  if (leg.progress)
    return leg.progress.map((p) => ({ date: p.date, reps: p.reps, weight: leg.weight_kg ?? null }));
  return [];
}
/** L'exo sur lequel une série a VRAIMENT été faite : son origine si elle a été basculée,
 *  sinon l'exo qui la porte. Source unique de l'XP, du tonnage, des muscles et de
 *  l'historique d'une série — tout lecteur qui lit `leg.rep_weight` ou `leg.exercise_id`
 *  pour une série doit passer par ici. */
export function setOrigin(leg: ComboLeg, s: ComboSet): ComboSetOrigin {
  return (
    s.origin ?? {
      exercise_id: leg.exercise_id,
      exercise_name: leg.exercise_name,
      muscle_primary: leg.muscle_primary ?? null,
      rep_weight: leg.rep_weight ?? 1,
      weight_kg: leg.weight_kg ?? null,
    }
  );
}
/** Ce qui a VRAIMENT été fait pendant une série : ses valeurs, ou celles d'origine si elle
 *  a été convertie à la bascule. Source unique de l'XP, du tonnage, des statistiques et de
 *  l'agenda — l'avancement, lui, lit la série telle qu'elle est posée sur l'exo. */
export function setWork(leg: ComboLeg, s: ComboSet): ComboSetWork {
  return setOrigin(leg, s).done ?? s;
}
/** Charge d'une série pour le tonnage (repli sur la charge mémorisée de SON exo). */
function setLoad(leg: ComboLeg, s: ComboSet): number {
  return setWork(leg, s).weight ?? setOrigin(leg, s).weight_kg ?? 0;
}
/**
 * 💪 LES REPS D'UNE SÉRIE EN « ÉQUIVALENT-REPS » (2026-10-10, demandé : « ma série de 5
 * tractions, très dure, rapporte bien moins que des séries faciles de 20 reps »).
 *
 * La part reps de l'XP payait le NOMBRE de reps : 20 ponts fessiers valaient plus de trois
 * fois 6 tractions, alors qu'une série menée près de l'échec est un stimulus comparable
 * qu'elle compte 6 ou 20 reps. On compresse donc en RACINE autour de la série de référence
 * (`COMBO_PLAN_REPS`, 10 reps) : 10 reps valent toujours 10, 6 en valent 7,7, 20 en valent
 * 14,1. Faire plus de reps paie encore, mais un exercice dur à reps basses n'est plus écrasé.
 * ⚠️ Pas pour les exos au TEMPS : leurs « reps » sont des secondes, barème à part.
 */
export function repsEquivalent(reps: number): number {
  if (!(reps > 0)) return 0;
  return COMBO_PLAN_REPS * Math.sqrt(reps / COMBO_PLAN_REPS);
}
/**
 * ⚠️ PAS RÉTROACTIF (2026-10-10, signalé : « mon niveau a baissé »). Appliquée à tout
 * l'historique, la racine retirait ~1 450 XP au compte (beaucoup de séries à 12-18 reps) et
 * le faisait redescendre d'un niveau. Seules les séries faites à partir de cette date
 * comptent en équivalent-reps ; les séries d'avant gardent le barème linéaire avec lequel
 * elles ont été jouées. Une date absente (série très ancienne) = barème d'avant.
 */
const REPS_EQUIVALENT_FROM = '2026-10-11';
/** Reps d'une série telles que l'XP les compte : compressées (séries récentes), sauf au
 *  temps. */
function setRepUnits(leg: ComboLeg, reps: number, date?: string | null, mini = false): number {
  if (legIsHold(leg)) return Math.max(0, reps);
  // 🔁 Mini-série : la racine par série n'a aucun sens sur 1 rep (30 mini-séries d'1 rep
  // valaient 30 × 3,16 = 95 contre 30 pour 3 × 10, mesuré). Les reps comptent comme celles
  // de séries pleines de la fourchette de l'exo : reps × √(10 ÷ milieu), c'est-à-dire ce
  // que ces mêmes reps vaudraient rangées en séries de milieu de fourchette.
  if (mini) return Math.max(0, reps) * Math.sqrt(COMBO_PLAN_REPS / legMidReps(leg));
  if (!date || date < REPS_EQUIVALENT_FROM) return Math.max(0, reps);
  return repsEquivalent(reps);
}
/** XP « reps » d'une série (pré-XP_MULT), sur ce qui a VRAIMENT été fait : reps (en
 *  équivalent-reps) × poids de rep de son exo d'origine × assistance. */
function setRepXp(leg: ComboLeg, s: ComboSet): number {
  const w = setWork(leg, s);
  return (
    setRepUnits(leg, w.reps || 0, s.date, !!s.mini) *
    REP_XP *
    setOrigin(leg, s).rep_weight *
    assistMult(w.assisted)
  );
}
/** Tonnage d'une série (reps × charge), sur ce qui a vraiment été fait. La charge comprend
 *  la part du POIDS DU CORPS des polyarticulaires sans matériel (`bodyweightLoad`). */
function setTonnage(leg: ComboLeg, s: ComboSet, bodyKg?: number | null): number {
  const w = setWork(leg, s);
  const body = bodyweightLoad(setOrigin(leg, s).exercise_id, bodyKg, assistMult(w.assisted));
  return (w.reps || 0) * (setLoad(leg, s) + body);
}
/** Part de travail réel par unité comptée : 12 dips posés comme 5 reps de développé couché
 *  valent 12/5. 1 pour une série qui n'a pas été convertie. */
function workRatio(leg: ComboLeg, s: ComboSet): number {
  const w = setWork(leg, s).reps || 0;
  return s.reps > 0 ? w / s.reps : 1;
}
/** « ↪ Dips · 12 reps · 20 kg » : l'exo et les vraies valeurs d'une série basculée.
 *  `null` pour une série faite sur l'exo qui la porte. */
export function setOriginLabel(leg: ComboLeg, s: ComboSet): string | null {
  if (!s.origin) return null;
  const w = setWork(leg, s);
  const unit = legIsHold(leg) ? 's' : 'reps';
  let t = `${s.origin.exercise_name} · ${w.reps} ${unit}`;
  if (w.weight) t += ` · ${w.weight} kg`;
  if (w.assisted) t += ' · assisté';
  return t;
}
/** Séries faites sur l'exo lui-même (sans celles basculées d'un autre) : c'est elles qui
 *  préremplissent la série suivante et nourrissent le conseil de charge — 40 kg de
 *  développé couché ne disent rien de la charge des dips. */
export function ownSets(leg: ComboLeg): ComboSet[] {
  // ⚠️ Sans les mini-séries (« +1 ») : une série d'1 rep ne dit rien de ce qu'on fait à
  // fond. Préremplir une série avec 1 rep, ou conseiller « allège » parce que tous les
  // « blocs » valent 1, serait faux — c'est cette liste qui nourrit les deux.
  return legSets(leg).filter((s) => !s.origin && !s.mini);
}
/** 🔵 Une série faite AUJOURD'HUI (today = logicalToday(), le jour d'entraînement : il bascule à 4 h,
 *  comme la date que addSet pose sur chaque série). Demandé : voir d'une AUTRE couleur ce qu'on a
 *  fait dans la journée, et que le lendemain tout revienne à la couleur normale. Rien n'est stocké :
 *  c'est la date de la série comparée à celle d'aujourd'hui, donc la bascule se fait toute seule. */
export function setIsToday(s: ComboSet, today: string): boolean {
  return s.date === today;
}
/** ✨ La série qu'on vient d'ajouter (halo de quelques secondes). index = rang dans legSets(). */
export interface JustAdded {
  exerciseId: string;
  index: number;
  /** Numéro croissant : distingue deux ajouts de suite sur la même case. */
  key: number;
}
/** La série n°n (à partir de 1) de cet exo est-elle celle qu'on vient d'ajouter ? */
export function isJustAdded(
  j: JustAdded | null | undefined,
  exerciseId: string,
  n: number,
): boolean {
  return !!j && j.exerciseId === exerciseId && j.index === n - 1;
}
/** Les secondes (de, à) que couvre la série d'index i d'un exo en durée, dans le cumul des
 *  bulles : elle commence là où s'arrêtait la somme des séries précédentes. */
export function setSpan(l: ComboLeg, index: number): [number, number] {
  const sets = legSets(l);
  let from = 0;
  for (let k = 0; k < index && k < sets.length; k++) from += sets[k]!.reps || 0;
  return [from, from + (sets[index]?.reps || 0)];
}
/** La bulle b (30 s chacune) est-elle touchée par la tranche de secondes span ? Les bornes
 *  qui se touchent seulement (une série de 0 à 30 s, la bulle suivante commence à 30) ne comptent pas. */
export function bubbleInSpan(
  b: { n: number; cap: number },
  span: [number, number] | null,
): boolean {
  if (!span) return false;
  const start = (b.n - 1) * COMBO_HOLD_SEC;
  return span[1] > start && span[0] < start + b.cap;
}
/** Nombre de séries faites. */
export function legSetsDone(leg: ComboLeg): number {
  return legSets(leg).length;
}
/**
 * 🛑 ARRÊTER UN DÉFI 360 : ce que ça doit faire, et comment le dire.
 *
 * ⚠️ DEUX ISSUES, ET LA DIFFÉRENCE COMPTE. Des séries déjà faites ont alimenté l’XP et
 * l’énergie : on ne peut pas les effacer sans retirer au joueur un effort réel, donc le
 * défi passe en **abandonné** et son travail reste compté. Un 360 VIERGE, lui, n’a rien
 * produit — le supprimer ne coûte rien à personne, et le laisser traîner en « abandonné »
 * salit un historique qu’on relit.
 *
 * ⚠️ C’EST EXACTEMENT LE CAS SIGNALÉ : un 360 créé par erreur (pour montrer à quoi ça
 * ressemble) doit **disparaître**, pas s’installer dans les archives.
 *
 * ⚠️ UNE SEULE DÉFINITION, LIBELLÉS COMPRIS. La règle vivait déjà dans l’écran de détail,
 * et elle y était CONTREDITE par le bouton voisin : le 🗑 supprimait un 360 vierge tandis
 * que « Abandonner », juste en dessous, l’archivait toujours. Deux contrôles pour une
 * action, deux résultats — et l’écran où l’on consulte réellement son défi (l’onglet
 * 🎯 Défi 360) n’en proposait aucun.
 */
export function comboStopPlan(c: ComboChallenge): StopPlan {
  // 🗑 DÉJÀ ABANDONNÉ : le seul geste qui reste est de le SUPPRIMER (audit 2026-10-15 : le 🗑
  // le ré-abandonnait, donc un 360 abandonné ne pouvait plus quitter la liste). ⚠️ Ses séries
  // ont rapporté de l'XP et de l'énergie : les effacer les retire, et on le DIT avant.
  if (c.status === 'abandoned') {
    const n = (c.legs ?? []).reduce((a, l) => a + legSetsDone(l), 0);
    return {
      kind: 'delete',
      title: 'Supprimer ce Défi 360 ?',
      message:
        n > 0
          ? `Il est effacé définitivement, avec ses ${n} série${n > 1 ? 's' : ''} : l'XP et l'énergie qu'elles ont rapportées te sont retirées.`
          : 'Aucune série faite : il est supprimé définitivement, sans laisser de trace.',
      ok: 'Supprimer',
    };
  }
  // ⚠️ `legSetsDone` et non `legDone` : il compte les ENTRÉES, donc il voit la progression
  // dans les deux modes (séries ET reps, `legSets` repliant l’ancien `progress`). Avec
  // `legDone`, un exo en mode reps dont toutes les entrées valent 0 passerait pour vierge.
  return stopPlan(
    (c.legs ?? []).some((l) => legSetsDone(l) > 0),
    'ce Défi 360',
  );
}

/** Reps totales réalisées (pour l'XP / la séance générée). */
export function legReps(leg: ComboLeg): number {
  return legSets(leg).reduce((a, s) => a + (s.reps || 0), 0);
}
/** Mode de comptage de l'exo (défaut 'sets' pour les défis existants). */
export function legMode(leg: ComboLeg): ComboCountMode {
  return leg.count_mode ?? 'sets';
}
/** ⏱️ L'exo se SAISIT en secondes (chrono, fenêtre de secondes, lest, « s ») ? À ne pas
 *  confondre avec `legMode(leg) === 'time'`, qui dit COMMENT ON COMPTE (total de secondes,
 *  bulles de 30 s) : une tenue comptée en SÉRIES se saisit en secondes sans être en durée.
 *  Un 360 d'avant (sans `hold`) : saisi en secondes ⇔ compté en durée, comme toujours. */
export function legIsHold(leg: ComboLeg): boolean {
  return leg.hold ?? legMode(leg) === 'time';
}

/** 📑 L'ORDRE D'AFFICHAGE DES EXOS D'UN DÉFI 360 : PAR GROUPE MUSCULAIRE (demandé par
 *  l'utilisateur), dans l'ordre des emplacements (`COMBO_SLOTS` : Poussée, Tirage, Squat,
 *  Charnière, Gainage, Biceps, Triceps, Épaules & mollets), puis ALPHABÉTIQUE dans chaque
 *  groupe. L'ancien « Bras » se range avec les bras, un emplacement inconnu en dernier
 *  (`comboSlotRank`).
 *
 *  ⚠️ L'ORDRE EST STABLE : il ne dépend PAS de l'avancement. Avant la v0.903 les écrans
 *  triaient par avancement, donc la liste se réordonnait PENDANT la saisie et on perdait sa
 *  place au milieu d'une séance. Un exo fini ne descend en bas que SANS filtre actif
 *  (`filterLegsByZone`, 'all'), et seulement une fois son objectif atteint.
 *
 *  ⚠️ NE RÉORDONNE JAMAIS `legs` — la copie est délibérée. La séance générée indexe les
 *  emplacements (`buildComboSessionFromCounts` reçoit un `counts` par exo, le runner
 *  numérote les séries) : trier la source déplacerait ce que le joueur a coché.
 *
 *  `localeCompare` en français : les accents se rangent comme on les lit, et `numeric`
 *  met « Pompes 2 » avant « Pompes 10 ». Source unique des trois écrans (fiche du 360,
 *  onglet 🎯, préparation de séance). */
export function legsByGroup<T extends { exercise_name: string; slot: string }>(
  legs: readonly T[],
): T[] {
  return [...legs].sort(
    (a, b) =>
      comboSlotRank(a.slot) - comboSlotRank(b.slot) ||
      a.exercise_name.localeCompare(b.exercise_name, 'fr', { numeric: true, sensitivity: 'base' }),
  );
}
/** Libellé de l'unité de l'objectif (séries / reps / sec) selon le mode.
 *
 *  ⚠️ NE PAS l'unifier avec `challengeValueUnit` (petits défis), malgré la ressemblance :
 *  ici « time » veut TOUJOURS dire des SECONDES au chrono, parce qu'un exo de SORTIE
 *  (marche/course/vélo) ne peut pas être un emplacement du 360 — les slots se mappent sur
 *  `muscle_primary`, et « cardio » n'en est pas un. Le mode vient du LEG, pas de l'unité
 *  de l'exercice : les deux fonctions ne répondent pas à la même question. */
export function legUnitLabel(leg: ComboLeg): string {
  const m = legMode(leg);
  return m === 'reps' ? 'reps' : m === 'time' ? 'sec' : 'séries';
}
/** Avancement réalisé dans l'UNITÉ de l'objectif (séries faites, reps OU secondes cumulées).
 *  reps ET time somment le champ `reps` des séries (= reps, ou secondes en mode durée). */
export function legDone(leg: ComboLeg): number {
  return legMode(leg) === 'sets' ? legSetsDone(leg) : legReps(leg);
}
/** Restant avant l'objectif, dans l'unité du mode (séries ou reps). */
export function legRemaining(leg: ComboLeg): number {
  return Math.max(0, leg.target - legDone(leg));
}
export function legComplete(leg: ComboLeg): boolean {
  return leg.target > 0 && legDone(leg) >= leg.target;
}
/** Poids de préremplissage : dernier poids saisi (sinon poids de l'exo). */
export function legLastWeight(leg: ComboLeg): number | null {
  const s = ownSets(leg);
  return s.length ? (s[s.length - 1]!.weight ?? null) : (leg.weight_kg ?? null);
}
/** Reps de préremplissage : reps de la dernière série (sinon défaut). */
export function legLastReps(leg: ComboLeg, fallback = COMBO_PLAN_REPS): number {
  const s = ownSets(leg);
  return s.length ? s[s.length - 1]!.reps : fallback;
}
/** État « assisté » de préremplissage : celui de la dernière série. */
export function legLastAssisted(leg: ComboLeg): boolean {
  const s = ownSets(leg);
  return s.length ? !!s[s.length - 1]!.assisted : false;
}

/** Étiquette COMPACTE d'une série dans une cellule d'avancement : « 12 », « 12×15kg », puis
 *  🟧 si l'élastique aide, 🟦 s'il rend l'exo plus dur (le détail est dans l'historique).
 *  ⚠️ Une seule règle, lue par la fiche du 360 ET l'onglet 🎯 (elle y était recopiée). */
export function setCellLabel(s: ComboSet | undefined, hold = false): string {
  if (!s) return '';
  // ⏱️ Une tenue (exo saisi en secondes) : « 45 s », lestée « 45 s +5 kg ».
  if (hold) return [`${s.reps} s`, holdLestLabel(s)].filter(Boolean).join(' ');
  const base = s.weight ? `${s.reps}×${s.weight}kg` : `${s.reps}`;
  return s.assisted ? `${base} 🟧` : s.band ? `${base} 🟦` : base;
}

/** Séries faites sur CET exo dans tous les défis 360 (hors séries basculées d'un autre exo). */
export function exerciseHistorySets(
  list: readonly ComboChallenge[],
  exerciseId: string,
): ComboSet[] {
  return list.flatMap((c) =>
    c.legs.filter((l) => l.exercise_id === exerciseId).flatMap((l) => ownSets(l)),
  );
}

/** 🕘 LA DERNIÈRE SÉRIE SAISIE (reps > 0), la plus récente par heure — sinon par jour. Sert à
 *  préremplir la PREMIÈRE série d'un nouveau défi : reps, charge, assistance et bande de la
 *  dernière fois, pas une moyenne. ⚠️ Indépendant de l'ordre de la liste (plusieurs défis,
 *  rangés comme ils viennent) ; à égalité, la dernière de la liste. */
export function lastEnteredSet(sets: readonly ComboSet[]): ComboSet | null {
  let best: ComboSet | null = null;
  let bestKey = '';
  for (const s of sets) {
    if (!(s.reps > 0)) continue;
    const key = s.at ?? `${s.date}T12:00:00.000Z`;
    if (best === null || key >= bestKey) {
      best = s;
      bestKey = key;
    }
  }
  return best;
}

/** ➕ Pas du stepper de charge : ±2,5 kg (charte), arrondi au demi-kilo ; revenir à
 *  0 rend `null` = poids du corps (le champ vide). */
const WEIGHT_STEP_KG = 2.5;
export function stepWeight(current: number | null | undefined, dir: 1 | -1): number | null {
  const next = Math.round(((current ?? 0) + dir * WEIGHT_STEP_KG) * 2) / 2; // ≤ 0 → vide
  return next > 0 ? next : null;
}

/** 🔢 REPS À PORTÉE DE POUCE : les valeurs proposées en pastilles dans la saisie d'une série.
 *  Toute la fourchette de l'exo quand elle tient en 6 pastilles ; au-delà, 6 valeurs réparties
 *  (bornes comprises). Sans fourchette : 8 à 12. Un exo de durée (secondes) : aucune. */
export function repQuickPicks(min?: number | null, max?: number | null, time = false): number[] {
  if (time) return [];
  const lo = Math.max(1, Math.round(min ?? 8));
  const hi = Math.max(lo, Math.round(max ?? 12));
  const n = hi - lo + 1;
  if (n <= 6) return Array.from({ length: n }, (_, i) => lo + i);
  const out = new Set<number>();
  for (let i = 0; i < 6; i++) out.add(Math.round(lo + ((hi - lo) * i) / 5));
  return [...out];
}

/** 🔢 REPS HABITUELLES : les valeurs que le joueur fait LE PLUS SOUVENT sur cet exo (tous défis
 *  confondus, `exerciseHistorySets`), jusqu'à 3, par ordre croissant — ex. pompes : 10, 12, 15.
 *  À égalité, la plus récente gagne. Moins de 3 valeurs distinctes : on complète avec la
 *  fourchette de l'exo (`repQuickPicks`) ; aucun historique : la fourchette seule. Une durée :
 *  aucune pastille. */
export function repHabitPicks(
  history: readonly { reps: number }[],
  min?: number | null,
  max?: number | null,
  time = false,
): number[] {
  if (time) return [];
  const seen = new Map<number, { n: number; last: number }>();
  history.forEach((s, i) => {
    const r = Math.round(s.reps);
    if (!(r >= 1)) return;
    seen.set(r, { n: (seen.get(r)?.n ?? 0) + 1, last: i });
  });
  if (!seen.size) return repQuickPicks(min, max);
  const top = [...seen.entries()]
    .sort((a, b) => b[1].n - a[1].n || b[1].last - a[1].last)
    .slice(0, 3)
    .map(([r]) => r);
  for (const r of repQuickPicks(min, max)) {
    if (top.length >= 3) break;
    if (!top.includes(r)) top.push(r);
  }
  return top.sort((a, b) => a - b);
}

/** Niveau d'élastique de résistance de préremplissage : celui de la dernière série. */
export function legLastBand(leg: ComboLeg): ElasticBand | null {
  const s = ownSets(leg);
  return s.length ? (s[s.length - 1]!.band ?? null) : null;
}

/** Fourchette de reps conseillée d’un exo. Repli pour les 360 créés avant qu’elle
 *  existe : on recalcule depuis l’objectif passé en second (sinon le défaut du schéma).
 *  Ne renvoie JAMAIS null → aucun écran n’a de cas particulier à gérer. */
export function legRepRange(leg: ComboLeg, objective?: Objective | null): RepRange {
  const time = legIsHold(leg);
  // Figée à la création, mais CORRIGÉE à la lecture pour les exos qui ont leur propre
  // fourchette (burpees, pompes…) : la valeur figée par une version d’avant était fausse.
  if (leg.rep_min != null && leg.rep_max != null)
    return time
      ? { min: leg.rep_min, max: leg.rep_max, rest: TIME_RANGE.rest }
      : correctForExercise(
          { min: leg.rep_min, max: leg.rep_max, rest: repRangeFor(objective).rest },
          leg.exercise_id,
        );
  return repRangeForExercise(objective, {
    time,
    muscle_primary: leg.muscle_primary,
    id: leg.exercise_id,
  });
}

/** 🎯 L'objectif d'un 360 : celui enregistré à la création ; sinon (défis d'avant) le SEUL
 *  objectif qui explique toutes les fourchettes figées de ses exos en reps. `null` si aucun
 *  ou plusieurs : mieux vaut ne rien afficher qu'afficher un objectif jamais choisi. */
export function comboObjective(c: ComboChallenge): Objective | null {
  const saved = c.config?.objective;
  if (saved && Object.hasOwn(OBJECTIVE_SCHEME, saved)) return saved;
  const legs = c.legs.filter((l) => !legIsHold(l) && l.rep_min != null && l.rep_max != null);
  if (!legs.length) return null;
  const matches = (Object.keys(OBJECTIVE_SCHEME) as Objective[]).filter((o) =>
    legs.every((l) => {
      const r = repRangeForExercise(o, { muscle_primary: l.muscle_primary, id: l.exercise_id });
      return r.min === l.rep_min && r.max === l.rep_max;
    }),
  );
  return matches.length === 1 ? matches[0]! : null;
}

// ── 🧩 LES OBJECTIFS DU DÉFI : UN PAR EXO, OU UN PAR GROUPE (v1.357.0) ─────────────────
// « Par exercice » (le mode d'origine) : chaque exo a sa cible. « Par groupe » : le joueur se
// donne un volume de séries par groupe musculaire et le répartit LIBREMENT entre les exos du
// groupe. Tout ce qui mesure un avancement (%, retard, paliers, prime, clôture, coffre, blocage
// des séries en trop, équilibre du corps) lit ces objectifs : une seule règle par sujet.

/** Un objectif du défi : un exo (mode exo) ou un groupe musculaire (mode groupe). */
export interface ComboGoalRow {
  /** Identifiant stable : l'exo, ou l'emplacement du groupe. */
  key: string;
  slot: string;
  /** Fait, dans l'unité de la cible : unité du mode de l'exo (mode exo), séries (mode groupe). */
  done: number;
  target: number;
  /** Les exos concernés : lui seul en mode exo, tous ceux du menu du groupe en mode groupe. */
  legs: ComboLeg[];
  group: boolean;
}

export function comboMode(c: ComboChallenge): ComboMode {
  return c.config?.mode === 'group' && Array.isArray(c.config.groups) ? 'group' : 'exo';
}

export function comboGoals(c: ComboChallenge): ComboGoalRow[] {
  if (comboMode(c) === 'group') {
    return (c.config?.groups ?? []).map((g) => {
      const legs = c.legs.filter((l) => l.slot === g.slot);
      // ⚠️ Une série = une ENTRÉE, quel que soit l'exo : une tenue au temps vaut une série.
      return {
        key: g.slot,
        slot: g.slot,
        done: legs.reduce((a, l) => a + legSetsDone(l), 0),
        target: g.target,
        legs,
        group: true,
      };
    });
  }
  return c.legs.map((l) => ({
    key: l.exercise_id,
    slot: l.slot,
    done: legDone(l),
    target: l.target,
    legs: [l],
    group: false,
  }));
}

export function goalComplete(g: ComboGoalRow): boolean {
  return g.target > 0 && g.done >= g.target;
}

/** Combien d'objectifs restent à boucler (exos ou groupes selon le mode). */
export function comboGoalsLeft(c: ComboChallenge): number {
  return comboGoals(c).filter((g) => !goalComplete(g)).length;
}

/** Cet exo ne peut plus recevoir de série : son objectif (le sien, ou celui de son groupe) est
 *  atteint (v1.53 : pas de séries en plus ; qui veut en faire davantage lance un challenge). */
export function comboLegBlocked(c: ComboChallenge, leg: ComboLeg): boolean {
  const g = comboGoals(c).find((x) => x.legs.some((l) => l.exercise_id === leg.exercise_id));
  return !!g && goalComplete(g);
}

/** Avancement global = MOYENNE des fractions de complétion par exo (mode-neutre :
 *  chaque exo compte pour 1, quel que soit son unité séries/reps → on peut mélanger).
 *  Au DIXIÈME près (demandé : le % exact). ⚠️ L’arrondi ne ment jamais aux bornes : un
 *  défi incomplet ne s’affiche pas 100 %, un défi entamé ne s’affiche pas 0 %. */
export function comboProgressPct(c: ComboChallenge): number {
  // ⚠️ Lu sur les OBJECTIFS (`comboGoals`) : un par exo en mode « par exercice », un par groupe
  // en mode « par groupe ». Une seule règle, deux modes.
  const goals = comboGoals(c);
  if (!goals.length) return 0;
  // ⚠️ Chaque objectif est borné à 100 % : un exo d'avant la v1.53 qui a dépassé son objectif
  // ne compense pas le retard d'un autre (il n'y a plus de séries bonus).
  const frac = goals.reduce((a, g) => {
    if (g.target <= 0) return a;
    return a + Math.min(1, g.done / g.target);
  }, 0);
  const exact = (frac / goals.length) * 100;
  const pct = Math.round(exact * 10) / 10;
  if (pct >= 100 && exact < 100) return 99.9;
  if (pct <= 0 && exact > 0) return 0.1;
  return pct;
}
/** Un pourcentage à la française, décimale seulement si besoin : 75 → « 75 », 66,7 → « 66,7 ». */
export function fmtPct(pct: number): string {
  return (Math.round(pct * 10) / 10).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
}
export function comboComplete(c: ComboChallenge): boolean {
  const goals = comboGoals(c);
  return goals.length > 0 && goals.every(goalComplete);
}

// ── 📅 LE DÉLAI ET LA FERMETURE (v0.825 ; décisions de l'utilisateur) ─────────────────
// Un 360 se ferme à sa DATE DE FIN, ou plus tôt dès que TOUS ses exos ont atteint leur
// objectif (v1.53 : plus de palier maximal à 120 % ni de séries en plus — qui veut en faire
// davantage lance un challenge à part).
//
// ⚠️ LA SAISIE RESTE OUVERTE APRÈS LA FIN, mais seules les séries FAITES DANS LES TEMPS
// comptent pour la prime et le coffre (choix de l'utilisateur, plutôt que figer la saisie).
// Sans ce filtre, un 360 bouclé en retard était payé comme à l'heure.

/** Dernier jour du défi (inclus), en UTC explicite. */
export function comboEndDate(c: ComboChallenge): string {
  return addDaysUtcIso(c.start_date, Math.max(1, c.duration_days) - 1);
}
/** Le défi tel qu'il était à sa date de fin : seules les séries faites dans les temps. */
export function comboInDeadline(c: ComboChallenge): ComboChallenge {
  return c.duration_days > 0 ? comboUpTo(c, comboEndDate(c)) : c;
}
/** Objectif atteint partout DANS LES TEMPS — le vrai « bouclé ». */
export function comboCompleteInTime(c: ComboChallenge): boolean {
  return comboComplete(comboInDeadline(c));
}
/** Le défi est-il FERMÉ : date de fin passée, ou tous les objectifs atteints dans les temps ? */
export function comboClosed(c: ComboChallenge, today: string): boolean {
  if (c.duration_days > 0 && today > comboEndDate(c)) return true;
  return comboCompleteInTime(c);
}
/** Le joueur a-t-il clôturé lui-même ? (v0.964) — privé : seul `comboNextStatus` s'en sert. */
function comboClosedByUser(c: ComboChallenge): boolean {
  return c.config?.closed_by_user === true;
}
/** Statut qu'un 360 doit porter après une saisie (ou au chargement). Un abandon est définitif.
 *
 *  ⚠️ **UNE DÉCISION DU JOUEUR NE SE RECALCULE PAS** (v0.964) : sans ce garde, un 360
 *  clôturé à l'objectif serait ROUVERT au chargement suivant par la règle de la v0.825,
 *  qui existe pour rattraper les 360 fermés à tort par une version d'avant. Les deux
 *  fermetures sont indistinguables par l'état seul — d'où la marque.
 *
 *  ⚠️ Et on NE rend PAS `done` terminal pour autant, alors que la mesure le permettrait
 *  (zéro 360 `done` dont la période court encore, en base le 2026-09-20) : une fermeture
 *  AUTOMATIQUE doit rester réversible, sinon corriger une série après coup — le geste
 *  que la v0.852 a ajouté — bloquerait la saisie pour toujours. */
export function comboNextStatus(c: ComboChallenge, today: string): ComboChallenge['status'] {
  if (c.status === 'abandoned') return 'abandoned';
  if (comboClosedByUser(c)) return 'done';
  return comboClosed(c, today) ? 'done' : 'active';
}
/** 🎯 LE DÉFI 360 EN COURS d'un joueur — SOURCE UNIQUE (v0.905). La règle vivait en TROIS
 *  exemplaires : le store, l'onglet 🎯 et l'écran d'avancement d'un ami.
 *
 *  ⚠️ `list` doit être triée du PLUS RÉCENT au plus ancien (`created_at desc`, ce que font
 *  les requêtes) : on rend le plus récent encore en cours. C'est ce que le propriétaire voit
 *  sur son propre écran, et un écran qui regarde son voisin doit montrer la même chose.
 *
 *  ⚠️ ON RECALCULE LE STATUT au lieu de lire le champ stocké. Le balayage de fermeture ne
 *  tourne QUE chez le propriétaire (`combo.fetchMine`) : le 360 d'un ami dont la période est
 *  passée reste « actif » en base tant qu'il n'a pas rouvert l'app, et il masque le nouveau.
 *  Signalé : « quand je regarde l'avancement du Défi 360 de Cypher, je ne vois pas son
 *  dernier en date mais l'ancien, déjà à 100 % » — il en avait bien DEUX en base. */
export function activeCombo<T extends ComboChallenge>(list: readonly T[], today: string): T | null {
  return list.find((c) => comboNextStatus(c, today) === 'active') ?? null;
}

/** Le coffre de fin ne récompense qu'un 360 BOUCLÉ dans les temps (choix de l'utilisateur :
 *  pas de coffre pour un 360 partiel) et jamais un abandon. */
export function comboChestEligible(c: ComboChallenge): boolean {
  return c.status !== 'abandoned' && comboCompleteInTime(c);
}

/** Fraction d'avance d'un Défi 360 terminé : jours gagnés / durée (0..~1).
 *  ⚠️ Mesurée au jour où l'objectif a été ATTEINT, pas à la dernière série (un 360 d'avant
 *  la v1.53 a pu recevoir des séries bonus après). */
function comboEarlyFraction(c: ComboChallenge): number {
  if (!comboComplete(c) || c.duration_days <= 0) return 0;
  const dates = [...new Set(c.legs.flatMap((l) => legSets(l).map((s) => s.date)))]
    .filter(Boolean)
    .sort();
  if (!dates.length) return 0;
  const last = dates.find((d) => comboComplete(comboUpTo(c, d))) ?? dates[dates.length - 1]!;
  // ⚠️ Jamais en dessous de COMBO_MIN_DAYS jours (v1.382.0) : tout faire le premier jour ne
  // « gagnait » 6 jours sur 7 (prime ×1,86) qu'en sautant la récupération que la durée minimale
  // protège (deux passes sur un groupe, 48 h d'écart). L'avance compte jusqu'à ce plancher.
  const daysUsed = Math.max(
    daysBetweenIso(c.start_date, last) + 1,
    Math.min(COMBO_MIN_DAYS, c.duration_days),
  );
  const saved = Math.max(0, c.duration_days - daysUsed);
  return saved / c.duration_days;
}

// ── Objectifs À PALIERS (secondaire / principal) ──────────────────────────────
// Un exo a 2 paliers dérivés de sa cible (= le PRINCIPAL) : SECONDAIRE (plancher, une
// semaine chargée, 80 %) et PRINCIPAL (l'objectif). Chaque palier débloque une part
// CUMULÉE de la prime de bouclage de cet exo (fini le tout-ou-rien ; un exo à la traîne ne
// bloque plus les autres).
// ⚠️ PLUS DE PALIER MAXIMAL (120 %) NI DE SÉRIES EN PLUS (v1.53, décision de l'utilisateur) :
// un exo qui a atteint son objectif n'accepte plus de série ; qui veut en faire davantage
// lance un challenge à part. Mesuré avant de le retirer : un seul joueur l'utilisait.
const COMBO_TIER_SECONDARY = 0.8; // secondaire = 80 % de la cible
const COMBO_TIER_SHARE = { none: 0, secondary: 0.15, principal: 1 } as const;
export type ComboTier = keyof typeof COMBO_TIER_SHARE;

/** Palier atteint par un exo d'après son avancement (fait / cible). */
export function legTier(l: ComboLeg): ComboTier {
  return tierOf(legDone(l), l.target);
}
function tierOf(done: number, target: number): ComboTier {
  if (target <= 0) return 'none';
  const frac = done / target;
  if (frac >= 1) return 'principal';
  if (frac >= COMBO_TIER_SECONDARY) return 'secondary';
  return 'none';
}
/** Palier atteint par un objectif (exo ou groupe) : mêmes seuils, 80 % → 15 %, 100 % → entier. */
function goalTierShare(g: ComboGoalRow): number {
  return COMBO_TIER_SHARE[tierOf(g.done, g.target)];
}
/** Part CUMULÉE de la prime de l'exo débloquée par le palier atteint (0..1). */
export function legTierShare(l: ComboLeg): number {
  return COMBO_TIER_SHARE[legTier(l)];
}
/** Repères des paliers d'un exo (nombre de séries/reps/secondes à atteindre). `ceil` et NON
 *  `round` : atteindre le nombre affiché doit RÉELLEMENT décrocher le palier (9 → « sec. 8 »,
 *  pas 7 : 7/9 = 78 % < 80 %). Plus aucune couleur de palier à l'écran (v1.343.0) : ne sert
 *  qu'à l'export texte du défi. */
export function legTierMarks(l: ComboLeg): { sec: number; principal: number } {
  const t = Math.max(0, l.target);
  return { sec: Math.max(1, Math.ceil(t * COMBO_TIER_SECONDARY)), principal: t };
}

/**
 * 📅 OÙ L’ON DEVRAIT EN ÊTRE, et ce que la barre doit en montrer.
 *
 * ⚠️ UN SEUL DRAPEAU SERVAIT À TROIS CHOSES, et il n’était juste que pour une.
 * `showOnTime` exigeait `onTimePct < 100` — écrit pour le TRAIT 🎯 (« à 100 %, il se
 * confond avec le bout de la barre »), puis réutilisé tel quel pour la ZONE ROSE et pour
 * la ligne « en retard ». Or le DERNIER JOUR l’attendu vaut exactement 100 : le rose
 * s’éteignait donc précisément le jour où tout ce qui reste EST du retard, et la ligne qui
 * l’annonce disparaissait avec lui. Signalé par l’utilisateur (« ça affiche bien en rose les
 * autres jours sauf le dernier »).
 *
 * ⚠️ DEUX ÉCRANS PEIGNAIENT LA MÊME BARRE, chacun sa copie (l’onglet 🎯 Défi 360 et
 * `ComboDetailPage`) — donc le même défaut deux fois. La règle vit ici, les écrans peignent.
 *
 * ⚠️ DATES EN UTC EXPLICITE : le projet s’est déjà fait décaler d’un jour en France par un
 * aller-retour local↔UTC (cf. `startDate.ts`).
 */
export interface ComboPace {
  /** Où l’on devrait en être (0..100). Vaut 100 le dernier jour. */
  onTimePct: number;
  /** Part réellement faite (0..100). */
  donePct: number;
  /** Le RETARD, à peindre en rose — 0 dès qu’on est dans les temps. */
  latePct: number;
  /** Le trait 🎯. ⚠️ Caché à 0 ET à 100 : il s’y confondrait avec un bord de barre. */
  showMark: boolean;
  /** La ligne « en avance / en retard ». Elle, doit rester au dernier jour. */
  showPace: boolean;
  state: 'ahead' | 'behind';
  /** Durée choisie (jours) et jour en cours (0 = pas commencé) : la barre en dessine la découpe. */
  days: number;
  day: number;
}
/** Rien à dire : pas de défi chargé. ⚠️ Dans la LIB, pas recopié par chaque écran —
 *  les deux qui peignent cette barre en avaient déjà chacun leur exemplaire. */
export const NO_PACE: ComboPace = {
  onTimePct: 0,
  donePct: 0,
  latePct: 0,
  showMark: false,
  showPace: false,
  state: 'ahead',
  days: 1,
  day: 0,
};

/**
 * 🧮 MODE « PAR GROUPE » : TOUT CE QUI DIT « QUOI FAIRE » COMPTE EN SÉRIES. Le grand pourcentage
 * reste la moyenne des groupes, mais une moyenne fait peser une série d'un petit groupe plus lourd
 * qu'une série d'un grand : la barre annonçait 2 séries de retard quand il en manquait 4, et
 * « Ma journée », qui comptait en séries, disait autre chose.
 */
export function comboGroupSets(c: ComboChallenge): { total: number; done: number } {
  const goals = comboGoals(c);
  return {
    total: goals.reduce((a, g) => a + g.target, 0),
    done: goals.reduce((a, g) => a + Math.min(g.target, g.done), 0),
  };
}

/** Les séries attendues au soir du jour `day` (sur `days` jours actifs). */
export function comboSetsDue(total: number, day: number, days: number): number {
  return Math.round((total * Math.max(0, Math.min(days, day))) / Math.max(1, days));
}

export function comboPace(c: ComboChallenge, today: string): ComboPace {
  const sets = comboMode(c) === 'group' ? comboGroupSets(c) : null;
  const donePct =
    sets && sets.total > 0
      ? (sets.done / sets.total) * 100
      : Math.max(0, Math.min(100, comboProgressPct(c)));
  // 📅 Les jours indisponibles sortent du calendrier : on compte les jours ACTIFS (`comboOffDays`).
  const jours = activeDayCount(c);
  const ecoules = activeElapsed(c, today);
  const onTimePct = Math.round((Math.max(0, Math.min(jours, ecoules)) / jours) * 100);
  // ⚠️ LE PREMIER JOUR, PERSONNE N'EST EN RETARD (audit 2026-10-15) : « en retard » à
  // l'ouverture d'un défi tout neuf décourage pour rien. Le trait de l'attendu reste (il dit
  // où on devrait être ce soir), le rose et l'alerte attendent demain. Sauf pour un défi d'un
  // seul jour : ce premier jour est aussi le dernier.
  const day1 = ecoules <= 1 && jours > 1;
  const latePct = day1 ? 0 : Math.max(0, onTimePct - donePct);
  return {
    onTimePct,
    donePct,
    latePct,
    showMark: onTimePct > 0 && onTimePct < 100,
    // ⚠️ Pas de `< 100` ici : c’était le défaut. On se tait quand le défi n’a pas commencé,
    // et quand il est bouclé — plus rien n’est en retard, la barre est pleine.
    showPace: c.status === 'active' && !day1 && onTimePct > 0 && donePct < 100,
    state: day1 || donePct >= onTimePct ? 'ahead' : 'behind',
    days: jours,
    day: Math.max(0, Math.min(jours, ecoules)),
  };
}

/** 🎨 LA BARRE DU 360 : UNE SEULE BARRE (v1.343.0 ; demandé : avec la variété d'exos, les cibles
 *  par exo sont petites et la zone « secondaire » n'est plus qu'une miette — elle n'avait plus
 *  d'intérêt). Remplissage = l'avancement (le même chiffre que le grand pourcentage), rose = le
 *  RETARD réel (`comboPace`) juste après, trait 🎯 = où l'on devrait en être. Tout en % de la
 *  largeur. Pur. */
export interface ComboBarState {
  fill: number;
  late: number;
  mark: number | null;
  /** 📅 La découpe théorique choisie : un trait à chaque frontière de jour (en %), N-1 pour N jours. */
  ticks: number[];
  /** Le jour en cours, en tranche teintée [de, à] en % (null : pas commencé, ou défi d'un jour). */
  today: { from: number; to: number } | null;
  /** 🟥 Les jours INDISPONIBLES gardés dans la frise (v1.418.0) : une case rouge sans chiffre chacune. */
  offCells: { from: number; to: number }[];
}
/** Les jours du calendrier du défi, `true` = indisponible (dans l'ordre, du premier au dernier). */
export function comboOffFlags(c: ComboChallenge): boolean[] {
  const off = new Set(offDaysOf(c).map((o) => o.date));
  return comboDates(c).map((d) => off.has(d));
}
/** 🎨 `off` = le calendrier entier (`comboOffFlags`) : la barre garde TOUS les jours, les jours
 *  indisponibles y sont des cases rouges, et l'avancement (compté sur les jours actifs) est reporté
 *  sur les seules cases actives. Sans `off` (ou aucun jour indisponible) : la barre d'avant. */
export function comboBar(
  pace: ComboPace,
  off?: readonly boolean[],
  todayOff = false,
): ComboBarState {
  const fillA = Math.max(0, Math.min(100, pace.donePct));
  const lateA = Math.max(0, Math.min(100 - fillA, pace.latePct));
  const n = Math.max(1, Math.round(pace.days));
  const hasOff = !!off && off.some(Boolean) && off.length > n;
  if (!hasOff) {
    const ticks = Array.from({ length: n - 1 }, (_, i) => ((i + 1) / n) * 100);
    const today =
      n > 1 && pace.day >= 1 && pace.day <= n
        ? { from: ((pace.day - 1) / n) * 100, to: (pace.day / n) * 100 }
        : null;
    return {
      fill: fillA,
      late: lateA,
      mark: pace.showMark ? pace.onTimePct : null,
      ticks,
      today,
      offCells: [],
    };
  }
  const N = off.length;
  const act: number[] = [];
  off.forEach((o, i) => {
    if (!o) act.push(i);
  });
  const A = act.length;
  // Une part (0..100) comptée sur les jours actifs → sa place sur la frise complète.
  const toCal = (pct: number): number => {
    const a = (Math.max(0, Math.min(100, pct)) / 100) * A;
    const k = Math.min(A, Math.floor(a + 1e-9));
    const frac = a - k;
    if (k >= A) return 100;
    if (frac < 1e-9) return k === 0 ? 0 : ((act[k - 1]! + 1) / N) * 100;
    return ((act[k]! + frac) / N) * 100;
  };
  const fill = toCal(fillA);
  const late = Math.max(0, toCal(fillA + lateA) - fill);
  const ticks = Array.from({ length: N - 1 }, (_, i) => ((i + 1) / N) * 100);
  const idx = pace.day >= 1 && pace.day <= A ? act[pace.day - 1]! : -1;
  const today =
    !todayOff && N > 1 && idx >= 0 ? { from: (idx / N) * 100, to: ((idx + 1) / N) * 100 } : null;
  const offCells: { from: number; to: number }[] = [];
  off.forEach((o, i) => {
    if (o) offCells.push({ from: (i / N) * 100, to: ((i + 1) / N) * 100 });
  });
  return {
    fill,
    late,
    mark: pace.showMark ? toCal(pace.onTimePct) : null,
    ticks,
    today,
    offCells,
  };
}

/** Séries qu'il reste à faire sur tout le défi. Un objectif en reps ou en durée est converti :
 *  une série = le milieu de la fourchette de reps, ou une bulle de `COMBO_HOLD_SEC` secondes
 *  (les mêmes équivalences que « compter autrement »). Pur. */
export function comboSetsLeft(c: ComboChallenge): number {
  return comboGoals(c).reduce((a, g) => {
    const rem = Math.max(0, g.target - g.done);
    const leg = g.legs[0];
    if (g.group || !leg || legMode(leg) === 'sets') return a + rem;
    return a + Math.ceil(rem / (legMode(leg) === 'time' ? COMBO_HOLD_SEC : legMidReps(leg)));
  }, 0);
}

/** Un carré de la barre : rempli, ou les séries qu'il faut encore pour le remplir. */
export interface ComboSlice {
  full: boolean;
  left: number;
}

/** 🔢 UN CARRÉ PAR JOUR, ET CE QU'IL LUI MANQUE. Les séries restantes du défi sont réparties sur
 *  la partie VIDE de la barre : la somme des carrés vaut exactement `comboSetsLeft`, un carré
 *  rempli n'a rien à afficher, et le carré entamé annonce sa seule part vide (au moins 1). La
 *  barre étant une moyenne par objectif, ce n'est pas « telle série de tel exo » : c'est le
 *  volume qu'il reste, découpé comme la barre. Pur.
 *
 *  En mode « par groupe », la case d'un jour porte ce qu'il manque pour atteindre le cumul de ce
 *  soir-là (`comboSetsDue`) : les cases jusqu'à aujourd'hui sont exactement ce que « Ma journée »
 *  demande, et chaque série saisie en retire une. */
export function comboSlices(c: ComboChallenge): ComboSlice[] {
  const n = activeDayCount(c);
  if (comboMode(c) === 'group') {
    const { total, done } = comboGroupSets(c);
    return Array.from({ length: n }, (_, i) => {
      const end = comboSetsDue(total, i + 1, n);
      return {
        full: done >= end,
        left: Math.max(0, end - Math.max(done, comboSetsDue(total, i, n))),
      };
    });
  }
  const filled = (Math.max(0, Math.min(100, comboProgressPct(c))) / 100) * n;
  const empty = Array.from({ length: n }, (_, i) => Math.max(0, Math.min(1, i + 1 - filled)));
  const total = empty.reduce((a, e) => a + e, 0);
  const sets = comboSetsLeft(c);
  const first = empty.findIndex((e) => e > 1e-9);
  if (first < 0 || sets <= 0) return empty.map((e) => ({ full: e <= 1e-9, left: 0 }));
  // Le carré entamé d'abord (jamais « 0 » tant qu'il n'est pas plein), le reste à parts égales.
  const head = Math.min(sets, Math.max(1, Math.round((sets * empty[first]!) / total)));
  const after = n - first - 1;
  const share = (k: number) => (after ? Math.round(((sets - head) * k) / after) : 0);
  return empty.map((e, i) => {
    if (i < first) return { full: true, left: 0 };
    if (i === first) return { full: false, left: after ? head : sets };
    return { full: false, left: share(i - first) - share(i - first - 1) };
  });
}

/** Les exos TERMINÉS (objectif atteint) passent en bas de la liste, chacun dans son ordre
 *  d'origine (demandé par l'utilisateur) : ce qui reste à faire est en tête. Copie, jamais en
 *  place. */
export function legsDoneLast<T extends ComboLeg>(legs: readonly T[]): T[] {
  return [...legs.filter((l) => !legComplete(l)), ...legs.filter((l) => legComplete(l))];
}

/** Géométrie de la barre continue (modes REPS et DURÉE), rapportée à l'objectif : `fillPct`
 *  = la part faite. `overPct` ne sert qu'aux 360 d'avant la v1.53, qui ont pu dépasser
 *  l'objectif (l'échelle s'étend alors à ce qui a été fait). */
export function legBarGeometry(l: ComboLeg): {
  objPct: number;
  fillPct: number;
  overPct: number;
} {
  const scale = Math.max(l.target, legDone(l), 1);
  const objPct = Math.min(100, (Math.max(0, l.target) / scale) * 100);
  const donePct = Math.min(100, (Math.max(0, legDone(l)) / scale) * 100);
  return { objPct, fillPct: Math.min(donePct, objPct), overPct: Math.max(0, donePct - objPct) };
}

/** 🫧 Durée d'une BULLE d'un exo en durée (gainage…) : une « série » de 30 s (demandé : « la
 *  majorité des gens font des séries de gainage de 30 secondes »). Source unique : le plan d'un
 *  nouveau 360 (`ComboNewPage`) vise N séries × cette durée, donc N bulles. */
export const COMBO_HOLD_SEC = 30;

/** Une bulle d'un exo en durée : `cap` = ses secondes à tenir (30, sauf la dernière quand
 *  l'objectif n'est pas un multiple de 30), `held` = ce qui y est déjà tenu, `fill` = `held / cap`
 *  (0..1). */
export interface TimeBubble {
  n: number;
  cap: number;
  held: number;
  fill: number;
  /** Part de held tenue AUJOURD'HUI (0 si today n'est pas donné). */
  heldToday: number;
  /** Au-delà de l'objectif (360 d'avant la v1.53). */
  beyond: boolean;
}

/** 🫧 Les BULLES d'un exo en DURÉE, comme les cases des exos en séries (demandé : « le même
 *  système de séries, une bulle = 30 s ; quand on arrête le chrono on remplit ce qui a été
 *  fait : 45 s = la première bulle pleine et la seconde à moitié »). Le temps tenu est CUMULÉ
 *  (`legDone`, en secondes) et rempli bulle après bulle : une série de 90 s remplit trois bulles,
 *  les séries elles-mêmes restent listées en pastilles sous la barre. Objectif non multiple de
 *  30 (anciens 360 à 40 s/série) : la dernière bulle est plus courte et se remplit sur SA durée.
 *  Au-delà de l'objectif (360 d'avant la v1.53) : des bulles `beyond`. Aucune couleur de palier. */
export function legTimeBubbles(l: ComboLeg, today?: string): TimeBubble[] {
  const target = Math.max(0, l.target);
  const done = Math.max(0, legDone(l));
  // Les secondes tenues AUJOURD'HUI sont les dernières du cumul (les séries se posent à la suite) :
  // before = ce qui était déjà tenu les jours précédents, la part du jour vient après.
  const todaySec = today
    ? legSets(l).reduce((a, x) => a + (setIsToday(x, today) ? x.reps || 0 : 0), 0)
    : 0;
  const before = Math.max(0, done - todaySec);
  const total = Math.max(target, done);
  const out: TimeBubble[] = [];
  for (let start = 0, n = 1; start < total; start += COMBO_HOLD_SEC, n++) {
    const inTarget = start < target;
    const cap = inTarget ? Math.min(COMBO_HOLD_SEC, target - start) : COMBO_HOLD_SEC;
    const held = Math.min(cap, Math.max(0, done - start));
    const heldToday = Math.max(0, held - Math.min(cap, Math.max(0, before - start)));
    out.push({ n, cap, held, fill: cap > 0 ? held / cap : 0, heldToday, beyond: !inTarget });
  }
  return out;
}

/** Travail crédité au plus, dans l'unité de saisie : la cible (reps, ou secondes en durée) ; pour
 *  des tenues comptées en SÉRIES, N × `COMBO_HOLD_SEC` secondes — le total d'une durée de N bulles. */
function creditCapOf(l: ComboLeg): number {
  return legMode(l) === 'sets' && legIsHold(l) ? l.target * COMBO_HOLD_SEC : l.target;
}
/** Effort PLANIFIÉ d'un exo jusqu'à sa cible (base de sa part de prime) = reps réelles
 *  des séries comptées × poids-de-rep, plan figé (COMBO_PLAN_REPS) pour les séries
 *  manquantes. Correctif 135fa252 : symétrique avec les petits défis (prime ∝ effort réel). */
function legPlannedEffort(l: ComboLeg): number {
  const sets = legSets(l);
  // ⚠️ Chaque série pèse le poids de rep de l'exo sur lequel elle a été FAITE (setOrigin) :
  // une série basculée d'un autre exo garde sa valeur. Sans série basculée, c'est
  // exactement l'ancien calcul (un seul poids de rep pour tout l'exo).
  const w = (s: ComboSet) => setOrigin(l, s).rep_weight;
  if (legMode(l) !== 'sets' || legIsHold(l)) {
    // Mode REPS/DURÉE : effort = reps (ou secondes) réalisées jusqu'à l'objectif. ⏱️ Tenues
    // comptées en séries : MÊME règle, plafonnée au total de la durée (N × 30 s) — aucune tenue
    // manquante n'est planifiée, une tenue ne rapporte ni plus ni moins selon l'unité.
    let left = l.target > 0 ? creditCapOf(l) : Infinity;
    let effort = 0;
    for (const s of sets) {
      if (left <= 0) break;
      const take = Math.min(s.reps || 0, left);
      // Une série convertie compte dans l'unité de la cible, mais son effort est celui qu'elle
      // a vraiment coûté (12 dips posés comme 5 reps valent 12 dips).
      // ⚠️ Compressé comme l'XP des séries (`setRepUnits`) : la prime suit le même barème.
      effort += setRepUnits(l, take * workRatio(l, s), s.date, !!s.mini) * w(s);
      left -= take;
    }
    return effort;
  }
  const counted = l.target > 0 ? sets.slice(0, l.target) : sets;
  const done = counted.reduce(
    (a, s) => a + (setRepUnits(l, setWork(l, s).reps || 0, s.date) || COMBO_PLAN_REPS) * w(s),
    0,
  );
  const missing = Math.max(0, l.target - counted.length);
  return done + missing * COMBO_PLAN_REPS * (l.rep_weight ?? 1);
}

/** Effort planifié d'un GROUPE : celui des séries faites, plus ce qui manque à sa cible au
 *  poids de rep MOYEN de ses exos (le joueur n'a pas encore choisi sur lequel il les fera).
 *  ⚠️ BIAIS CONNU : choisir l'exo au plus gros poids de rep fait grimper l'XP de CHAQUE série
 *  (inchangé) et, tant que le groupe n'est pas bouclé, la prime des séries manquantes. */
function goalPlannedEffort(g: ComboGoalRow): number {
  let effort = 0;
  for (const l of g.legs) effort += legPlannedEffort(l);
  const missing = Math.max(0, g.target - g.done);
  const mean = g.legs.length
    ? g.legs.reduce((a, l) => a + (l.rep_weight ?? 1), 0) / g.legs.length
    : 1;
  return effort + missing * COMBO_PLAN_REPS * mean;
}

/** Prime de bouclage À PALIERS (pré-XP_MULT). Par exo : sa part de prime `0,25 ×
 *  effort planifié` × la part CUMULÉE du palier atteint (15 / 100 %). Remplace
 *  l'ancienne prime tout-ou-rien.
 *  Un 360 entièrement bouclé « en avance » est amplifié par (1 + fraction d'avance). */
/** Le défi est-il TERMINÉ — bouclé, ou sa période écoulée ? C'est ce moment qui déclenche
 *  le versement de la prime, et lui seul. `today` est passé pour rester pur (le projet
 *  s'est déjà fait piéger par un aller-retour local↔UTC sur les dates de défi). */
export function comboEnded(c: ComboChallenge, today = localDayIso(new Date())): boolean {
  if (comboCompleteInTime(c)) return true;
  if (c.duration_days <= 0) return false;
  return today > addDaysUtcIso(c.start_date, c.duration_days - 1);
}

export function comboTieredBonus(
  c: ComboChallenge,
  shareOf: (l: ComboLeg) => number = legTierShare,
  /** ⚠️ Jour courant, EXPLICITE. La prime dépend désormais de la date (elle ne tombe qu'à
   *  la fin du défi) : laisser la fonction lire l'horloge en douce la rendrait impossible
   *  à tester et sensible au fuseau — deux pièges que ce projet a déjà payés. Le défaut
   *  reste la date du jour pour les appelants qui n'ont rien à décider. */
  today = localDayIso(new Date()),
): number {
  // ⚠️ VERSÉE À LA FIN DU DÉFI (v0.717), pas au fil des séries. Avant, la prime tombait
  // par petits bouts à chaque série qui décrochait un palier : l'énergie montait en
  // continu et le bouclage n'était plus un moment, juste la dernière miette d'un
  // versement étalé.
  //
  // ⚠️ « LA FIN » = bouclé OU période écoulée — surtout pas « bouclé » seul. Un premier
  // essai ne payait qu'à la complétion : il rendait la prime TOUT-OU-RIEN et annulait
  // exactement ce que la v0.621 avait corrigé (un exo à la traîne faisait perdre tous les
  // autres). Deux tests l'ont refusé, à juste titre. Le bouclage PARTIEL reste donc
  // récompensé : à la fin de la semaine, on touche la prime des paliers atteints.
  // ⚠️ ABANDONNÉ = PAS DE PRIME (choix de l'utilisateur). L'XP des séries faites reste :
  // c'est du travail réel, et l'énergie qu'elle a donnée ne se reprend pas.
  if (c.status === 'abandoned') return 0;
  if (!comboEnded(c, today)) return 0;
  // Paliers et avance lus sur les séries faites DANS LES TEMPS.
  const d = comboInDeadline(c);
  const early = 1 + comboEarlyFraction(d);
  let sum = 0;
  if (comboMode(d) === 'group') {
    // Par GROUPE : la part du palier atteint par le groupe, sur l'effort planifié du groupe.
    for (const g of comboGoals(d)) sum += 0.25 * goalPlannedEffort(g) * goalTierShare(g);
  } else {
    for (const l of d.legs) {
      sum += 0.25 * legPlannedEffort(l) * shareOf(l);
    }
  }
  return sum * early;
}

// Minutes de séance créditées par SÉRIE comptée (jusqu'à l'objectif). Le Défi 360
// REPRÉSENTE les séances muscu de la semaine, or `sessionXp` fait porter l'essentiel
// de l'XP par la DURÉE (durée×MUSCU_MIN_XP). Sans terme de durée, boucler son volume
// hebdo via le 360 ne rapportait que ~36 % d'une semaine loggée en séances (le même
// volume !). On crédite ~3,5 min de séance par série (exécution + repos), un cran sous
// une séance « pleine » (~4 min/série avec échauffement) → format efficace, honnête.
// PLAFONNÉ à l'objectif (comboCountedSets) : une série au-delà (360 d'avant la v1.53) ne
// rapporte que ses reps.
export const COMBO_SET_MIN = 3.5;

/** Séries d'UN exo comptées vers son objectif (mode-aware), plafonnées à sa cible. */
function legCountedSets(l: ComboLeg): number {
  if (legMode(l) !== 'sets' || legIsHold(l)) {
    // Reps ou durée → « séries » équivalentes, plafonnées à l'objectif. Le plafond se lit
    // dans l'unité de la cible, le crédit sur le travail réel (série convertie comprise).
    const work = legCountedWork(l).reduce((a, w) => a + w, 0);
    return Math.ceil(work / COMBO_PLAN_REPS - 1e-9);
  }
  const done = legSetsDone(l);
  return l.target > 0 ? Math.min(done, l.target) : done;
}
/** Mode reps/durée : le travail de chaque série retenu vers l'objectif (0 au-delà). */
function legCountedWork(l: ComboLeg): number[] {
  let left = l.target > 0 ? creditCapOf(l) : Infinity;
  return legSets(l).map((s) => {
    if (left <= 0) return 0;
    const take = Math.min(s.reps || 0, left);
    left -= take;
    return take * workRatio(l, s);
  });
}
/** La part de « série comptée » de CHAQUE série d'un exo (même ordre que `legSets`) : leur
 *  somme vaut exactement `legCountedSets(l)`. Sert à attribuer le terme de durée série par
 *  série, sans seconde règle de plafond. */
function legSetDurationShares(l: ComboLeg): number[] {
  const sets = legSets(l);
  const counted = legCountedSets(l);
  if (legMode(l) === 'sets' && !legIsHold(l)) return sets.map((_, i) => (i < counted ? 1 : 0));
  const work = legCountedWork(l);
  const total = work.reduce((a, w) => a + w, 0);
  return work.map((w) => (total > 0 ? (w / total) * counted : 0));
}

/** Séries comptées vers l'objectif (mode-aware), plafonnées à la cible par exo. */
export function comboCountedSets(c: ComboChallenge): number {
  return c.legs.reduce((n, l) => n + legCountedSets(l), 0);
}

/** Minutes de séance équivalentes au volume bouclé (terme de durée de l'XP). */
export function comboImpliedMinutes(c: ComboChallenge): number {
  return comboCountedSets(c) * COMBO_SET_MIN;
}

/** Prime de bouclage (paliers) en XP — la MÊME valeur que celle déjà incluse dans
 *  comboXpPoints, isolée pour pouvoir l'AFFICHER (célébration de fin, historique
 *  d'énergie) au lieu de la noyer dans le total. */
export function comboBonusXp(c: ComboChallenge): number {
  return Math.round(comboTieredBonus(c) * XP_MULT);
}

export interface ComboDayXp {
  date: string; // YYYY-MM-DD
  effort: number; // reps + tonnage + durée impliquée, au prorata des séries du jour
  bonus: number; // prime de bouclage — portée par le DERNIER jour actif
}

/** Copie du défi ne gardant que les séries faites JUSQU'AU jour `date` inclus. */
function comboUpTo(c: ComboChallenge, date: string): ComboChallenge {
  return {
    ...c,
    legs: c.legs.map((l) => ({ ...l, sets: legSets(l).filter((s) => s.date <= date) })),
  };
}

/** Ventile l'XP d'un Défi 360 par JOUR (l'historique d'énergie est journalier).
 *  Méthode : on REJOUE l'état du défi jour après jour et on prend le DELTA. C'est la
 *  seule attribution fidèle, car la prime à paliers n'est PAS versée à la fin : chaque
 *  exo débloque sa part dès qu'il franchit un palier (80 % → 15 %, 100 % → 95 %), et le
 *  multiplicateur « fini en avance » ne tombe qu'au bouclage. La somme des jours vaut
 *  donc exactement comboXpPoints([c]).
 *  NB : un delta peut être négatif (une série sous les reps supposées baisse l'effort
 *  planifié) — l'appelant filtre les valeurs ≤ 0 à l'affichage. */
export function comboXpByDay(c: ComboChallenge, bodyKg?: number | null): ComboDayXp[] {
  const dates = [...new Set(c.legs.flatMap((l) => legSets(l).map((s) => s.date))).values()]
    .filter(Boolean)
    .sort();
  if (!dates.length) return [];
  const out: ComboDayXp[] = [];
  let prevTotal = 0;
  let prevBonus = 0;
  for (const date of dates) {
    const upTo = comboUpTo(c, date);
    const total = comboXpPoints([upTo], bodyKg);
    const bonus = comboBonusXp(upTo);
    out.push({ date, effort: total - prevTotal - (bonus - prevBonus), bonus: bonus - prevBonus });
    prevTotal = total;
    prevBonus = bonus;
  }
  return out;
}

/**
 * 📉 LEGACY (360 de la v1.312.0, exos `fractional`) — AU-DELÀ DE L'OBJECTIF, L'XP ÉTAIT
 * DÉGRESSIVE. Conservé UNIQUEMENT pour ne pas réécrire l'XP déjà versée à ceux qui l'ont
 * utilisé : aucun écran ne produit plus de reps au-delà de l'objectif d'un 360.
 *
 * ⚠️ Elles étaient DÉJÀ moins payées : le terme de durée (3,5 min × 3 XP par série) est
 * plafonné à l'objectif (`legCountedWork`), donc une rep en trop ne touchait que sa part
 * « reps ». MESURÉ (pompes/tractions, rep_weight 1, fourchette 8-12, objectif 20 reps) : les
 * 20 premières reps rapportent 50 XP (durée comprise), les 20 suivantes 8 sans cette règle
 * (déjà 16 %), 4 avec ce ×0,5. 4 fois l'objectif = 50 + 3 × 4 = 62 XP au lieu de 74. Le
 * hors-objectif reste donc un bonus de volume, jamais un moyen de farmer. Non rétroactif :
 * réservé au mode fractionné.
 */
const OVER_TARGET_XP = 0.5;
/** Facteur d'XP de CHAQUE série d'un exo (même ordre que `legSets`) : 1 en deçà de l'objectif,
 *  `OVER_TARGET_XP` pour la part de reps qui le dépasse (une série à cheval est pondérée). */
function legOverFactors(l: ComboLeg): number[] {
  const sets = legSets(l);
  if (legMode(l) === 'sets' && legIsHold(l) && l.target > 0) {
    // ⏱️ Tenues en séries : seules les N × 30 premières secondes sont CRÉDITÉES (même total
    // maximal qu'en durée) ; l'avancement, lui, reste tenues / N.
    const cap = creditCapOf(l);
    let cum = 0;
    return sets.map((s) => {
      const r = Math.max(0, s.reps || 0);
      const take = Math.min(r, Math.max(0, cap - cum));
      cum += r;
      return r > 0 ? take / r : 1;
    });
  }
  if (!l.fractional || !(l.target > 0)) return sets.map(() => 1);
  let cum = 0;
  return sets.map((s) => {
    const r = Math.max(0, s.reps || 0);
    const over = Math.min(r, Math.max(0, cum + r - l.target));
    cum += r;
    return r > 0 ? 1 - (over / r) * (1 - OVER_TARGET_XP) : 1;
  });
}

/** Points BRUTS (pré-XP_MULT) des séries d'un défi : reps (équivalent-reps) et tonnage. */
function comboWorkPoints(c: ComboChallenge, bodyKg?: number | null): number {
  let reps = 0;
  let tonnage = 0;
  for (const l of c.legs) {
    const f = legOverFactors(l);
    legSets(l).forEach((s, i) => {
      reps += setRepXp(l, s) * f[i]!;
      tonnage += setTonnage(l, s, bodyKg) * f[i]!;
    });
  }
  return reps + tonnage / 500;
}

/** Décompose l'XP d'UN Défi 360 : durée (volume bouclé), reps (+ tonnage), prime de
 *  bouclage (pour l'affichage sur les défis terminés). Mêmes formules que
 *  comboXpPoints. */
export function comboXpBreakdown(
  c: ComboChallenge,
  bodyKg?: number | null,
): {
  reps: number;
  duration: number;
  bonus: number;
  total: number;
} {
  const durationXp = Math.round(comboImpliedMinutes(c) * MUSCU_MIN_XP * XP_MULT);
  const repsXp = Math.round(comboWorkPoints(c, bodyKg) * XP_MULT);
  const bonusXp = comboBonusXp(c);
  return {
    reps: repsXp,
    duration: durationXp,
    bonus: bonusXp,
    total: repsXp + durationXp + bonusXp,
  };
}

/** XP d'un ensemble de Défis 360 (façon séance : durée + reps + prime de bouclage).
 *  `bodyKg` : poids du joueur, pour la charge des exos au poids du corps (sans lui, rien). */
export function comboXpPoints(combos: ComboChallenge[], bodyKg?: number | null): number {
  return combos.reduce((a, c) => {
    const duration = comboImpliedMinutes(c) * MUSCU_MIN_XP;
    // Prime À PALIERS (bouclage partiel récompensé).
    const bonus = comboTieredBonus(c);
    return a + Math.round((comboWorkPoints(c, bodyKg) + duration + bonus) * XP_MULT);
  }, 0);
}

/** Une ligne de l'Agenda : les séries d'UN exo (celui où elles ont été FAITES) un jour. */
export interface ComboExoDayXp {
  exerciseId: string;
  exerciseName: string;
  date: string;
  mode: ComboCountMode;
  /** L'exo se saisit en secondes (`legIsHold`) : ses séries sont des tenues, pas des reps. */
  hold: boolean;
  /** Ce qui a vraiment été fait (série convertie : ses valeurs d'origine). */
  sets: ComboSet[];
  /** XP d'EFFORT de ces séries : durée créditée + reps + tonnage — hors prime de fin. */
  xp: number;
}

/**
 * 📅 L'XP d'un Défi 360 PAR EXO ET PAR JOUR (2026-10-10, signalé : l'Agenda annonçait
 * « 1 XP » pour une série de tractions qui en rapporte ~24). L'Agenda refaisait son propre
 * calcul, amputé du terme de DURÉE (l'essentiel de l'XP d'une série) et du ×XP_MULT.
 * ⚠️ Mêmes briques que `comboXpPoints` (`setRepXp`, `setTonnage`, `legSetDurationShares`) :
 * la somme des lignes vaut l'XP du défi hors prime, à l'arrondi de chaque ligne près.
 */
export function comboXpByExoDay(c: ComboChallenge, bodyKg?: number | null): ComboExoDayXp[] {
  const groups = new Map<string, ComboExoDayXp & { raw: number }>();
  for (const l of c.legs) {
    const shares = legSetDurationShares(l);
    const over = legOverFactors(l);
    legSets(l).forEach((s, i) => {
      if (!s.date) return;
      const o = setOrigin(l, s);
      const key = o.exercise_id + '|' + s.date;
      let g = groups.get(key);
      if (!g) {
        g = {
          exerciseId: o.exercise_id,
          exerciseName: o.exercise_name,
          date: s.date,
          mode: legMode(l),
          hold: legIsHold(l),
          sets: [],
          xp: 0,
          raw: 0,
        };
        groups.set(key, g);
      }
      g.sets.push({ ...s, ...setWork(l, s) });
      g.raw +=
        (setRepXp(l, s) + setTonnage(l, s, bodyKg) / 500) * over[i]! +
        (shares[i] ?? 0) * COMBO_SET_MIN * MUSCU_MIN_XP;
    });
  }
  return [...groups.values()].map(({ raw, ...g }) => ({ ...g, xp: Math.round(raw * XP_MULT) }));
}

export interface ComboSessionExo {
  exercise_id: string;
  exercise_name: string;
  weight_kg?: number | null;
  sets: number[]; // reps par série (ou SECONDES si `time`)
  time?: boolean; // exo de DURÉE (gainage) → chrono au lieu de reps/poids
  rep_min: number; // fourchette conseillée — affichée AVANT la série, sur l’en-tête de l’exo
  rep_max: number;
}

const COMBO_EXEC_SEC = 40; // durée d'exécution moyenne d'une série
/** Changer de poste prend du temps même « sans repos » (circuit express, v1.271) : un
 *  repos plus court compte pour cette transition. */
const COMBO_TRANSITION_SEC = 15;
function restOrTransition(restSec: number): number {
  return Math.max(COMBO_TRANSITION_SEC, restSec);
}

/** Durée estimée (min) d'une séance (exécution + repos) : une série de reps compte
 *  ~40 s d'exécution, une série de DURÉE compte ses secondes. */
export function comboSessionDurationMin(
  session: readonly Pick<ComboSessionExo, 'sets' | 'time'>[],
  restSec: number,
): number {
  let sec = 0;
  for (const e of session)
    for (const v of e.sets)
      sec += (e.time ? Math.max(0, v) : COMBO_EXEC_SEC) + restOrTransition(restSec);
  return Math.max(1, Math.round(sec / 60));
}

/** Séries qu'il reste à faire cette semaine, en SÉRIES quel que soit le mode (reps et
 *  secondes divisées par une série type) : la priorité du circuit express. */
export function legSetsLeft(leg: ComboLeg, objective?: Objective | null): number {
  const left = legRemaining(leg);
  const m = legMode(leg);
  if (m === 'sets') return left;
  const per = m === 'time' ? legTimePerSet(leg, objective) : Math.max(1, legLastReps(leg));
  return Math.ceil(left / per);
}

/** Pas du réglage d'un exo de DURÉE dans la préparation de séance (secondes). */
export const COMBO_TIME_STEP = 15;

/** Durée d'UNE série d'un exo de durée : la dernière faite, sinon le haut de la fourchette
 *  conseillée (secondes). C'est elle qui découpe la durée choisie en séries. */
export function legTimePerSet(leg: ComboLeg, objective?: Objective | null): number {
  return Math.max(5, legLastReps(leg, prescribedReps(legRepRange(leg, objective))));
}

/** Découpe une durée totale en séries de ~`perSetSec` (v1.250 : pour un exo de durée, on
 *  choisit une DURÉE, pas un nombre de séries). Séries aussi égales que possible, par
 *  tranches de 5 s quand la durée s'y prête (« 85 s + 80 s », pas « 83 s + 82 s »), dont
 *  la somme vaut exactement la durée choisie (elle ne dépasse donc jamais le restant). */
export function comboTimeSets(totalSec: number, perSetSec: number): number[] {
  const total = Math.max(0, Math.round(totalSec));
  if (!total) return [];
  const n = Math.max(1, Math.round(total / Math.max(5, perSetSec)));
  const unit = total % 5 === 0 ? 5 : 1;
  const k = total / unit;
  const base = Math.floor(k / n);
  const extra = k - base * n;
  return Array.from({ length: n }, (_v, i) => (base + (i < extra ? 1 : 0)) * unit);
}

/** Durée par défaut d'un exo de durée dans la préparation de séance : une série de 30 s,
 *  la série type d'un débutant (décision de l'utilisateur, v1.262). */
export const COMBO_DEFAULT_TIME_SEC = 30;

/** Réglage par défaut d'un exo dans la préparation de séance : UNE série (v1.262, demandé
 *  par l'utilisateur), dans l'unité du réglage — 1 en séries, les reps d'une série en
 *  reps (`repsPerSet`), 30 s en durée. Jamais plus que ce qu'il reste à faire. */
export function comboDefaultCount(
  mode: ComboCountMode,
  repsPerSet: number,
  remaining: number,
): number {
  const want =
    mode === 'sets'
      ? 1
      : mode === 'time'
        ? COMBO_DEFAULT_TIME_SEC
        : Math.max(1, Math.round(repsPerSet));
  return Math.max(0, Math.min(remaining, want));
}

/** 🎯 PLAFOND DU QUOTA DU JOUR, en séries par exo (décision de l'utilisateur : « dans les temps
 *  + plafond »). Après des jours d'absence, tout tasser en une séance sauterait la récupération
 *  sur laquelle le 360 est fondé : le surplus de retard reste pour demain. */
export const COMBO_QUOTA_MAX_SETS = 5;

/** Jours écoulés depuis le début du défi, aujourd'hui compris (0 avant le départ, jamais
 *  au-delà de la durée). Même règle que `comboPace`. */
function comboDaysElapsed(c: ComboChallenge, today: string): number {
  return activeElapsed(c, today);
}

/** 🎯 « MON QUOTA DU JOUR » : par exo, ce qu'il manque pour être DANS LES TEMPS ce soir —
 *  `ceil(objectif × jours écoulés ÷ durée) − déjà fait` —, borné au restant et à
 *  `COMBO_QUOTA_MAX_SETS` séries. Rendu dans l'unité du compteur de la préparation de séance
 *  (séries, reps ou secondes) ; un exo déjà dans les temps est absent. ⚠️ Le jour 1, c'est la
 *  tranche du jour, pas un rattrapage : personne n'est en retard à l'ouverture. */
export function comboDayQuota(
  c: ComboChallenge,
  today: string,
  objective?: Objective | null,
): Record<string, number> {
  const out: Record<string, number> = {};
  const jours = activeDayCount(c);
  const elapsed = comboDaysElapsed(c, today);
  if (elapsed <= 0) return out;
  // (Mode groupe : les exos n'ont pas de cible → `leg.target <= 0` les écarte, aucun quota.)
  for (const leg of c.legs) {
    const left = legRemaining(leg);
    if (left <= 0 || leg.target <= 0) continue;
    const owed = Math.ceil((leg.target * elapsed) / jours) - legDone(leg);
    if (owed <= 0) continue;
    const m = legMode(leg);
    const per =
      m === 'sets'
        ? 1
        : m === 'time'
          ? legTimePerSet(leg, objective)
          : Math.max(1, legLastReps(leg));
    let n = Math.min(owed, COMBO_QUOTA_MAX_SETS * per);
    // Une durée se règle par pas de 15 s : jamais au-delà du restant.
    if (m === 'time') n = Math.min(left, Math.ceil(n / COMBO_TIME_STEP) * COMBO_TIME_STEP);
    out[leg.exercise_id] = n;
  }
  return out;
}

/** Construit une séance à partir de ce qui est CHOISI PAR EXO (indépendant).
 *  `counts` = { exercise_id: nb de séries } — sauf un exo de DURÉE, pour qui c'est une
 *  durée totale en SECONDES, découpée en séries (`comboTimeSets`). Chaque série reprend
 *  les reps (ou secondes) de la dernière faite, sinon le haut de la fourchette conseillée.
 *  Ordre = celui des legs du défi. Pur/testable. */
export function buildComboSessionFromCounts(
  c: ComboChallenge,
  counts: Record<string, number>,
  objective?: Objective | null,
): ComboSessionExo[] {
  const out: ComboSessionExo[] = [];
  for (const l of c.legs) {
    const n = Math.max(0, Math.floor(counts[l.exercise_id] ?? 0));
    if (n <= 0) continue;
    const range = legRepRange(l, objective);
    const time = legIsHold(l);
    const reps = legLastReps(l, prescribedReps(range));
    out.push({
      exercise_id: l.exercise_id,
      exercise_name: l.exercise_name,
      weight_kg: legLastWeight(l),
      sets:
        legMode(l) === 'time'
          ? comboTimeSets(n, legTimePerSet(l, objective))
          : Array.from({ length: n }, () => reps),
      time,
      rep_min: range.min,
      rep_max: range.max,
    });
  }
  return out;
}

/** Durée d'une série dans la séance, repos compris (ms) : le pas de la simulation qui
 *  écrit l'ordre des séries (`planSessionOrder`, lib/muscleFatigue). L'ordre n'est plus un
 *  choix depuis la v1.249 (Standard / Alterné / Aléatoire / Par groupe retirés). */
export function comboStepMs(restSec: number): number {
  return (COMBO_EXEC_SEC + restOrTransition(restSec)) * 1000;
}

// ── 🔁 MODE FRACTIONNÉ : saisie par mini-séries (« +1 ») ─────────────────────────────
// « Une traction toutes les 10-30 minutes » (grease the groove) : du volume sans jamais
// faire de série. Pas de minuteur ni de notification — un gros « +1 » et un compteur du jour.
// L'objectif est UN total de reps ; mini-séries et vraies séries s'additionnent dedans.

/** Milieu de la fourchette de reps de l'exo : ce que vaut UNE série quand on convertit des
 *  reps en séries (même règle que l'équilibre du corps). */
export function legMidReps(leg: ComboLeg): number {
  const r = legRepRange(leg);
  return Math.max(1, (r.min + r.max) / 2);
}

/** Les mini-séries d'UN jour regroupées en nombre de séries équivalentes (≥ 1 si des reps),
 *  reps réparties au plus juste : 30 reps sur une fourchette de 10 → [10, 10, 10]. Sert aux
 *  statistiques de volume, où 30 « séries » d'1 rep gonfleraient le nombre de séries. */
export function miniEquivalentSets(totalReps: number, mid: number): number[] {
  if (!(totalReps > 0)) return [];
  const n = Math.max(1, Math.round(totalReps / Math.max(1, mid)));
  const base = Math.floor(totalReps / n);
  const extra = totalReps - base * n;
  return Array.from({ length: n }, (_, i) => base + (i >= n - extra ? 1 : 0));
}

/** Une ligne d'historique : une série pleine, ou toutes les mini-séries d'un jour. */
export type SetLine =
  | { kind: 'set'; set: ComboSet; index: number }
  | { kind: 'mini'; date: string; reps: number; takes: number };

/** Regroupe les mini-séries d'un même jour en UNE ligne (« 7 reps · 6 prises »), dans l'ordre
 *  où elles sont apparues ; les séries pleines restent une ligne chacune. */
export function groupSetLines(sets: readonly ComboSet[]): SetLine[] {
  const out: SetLine[] = [];
  sets.forEach((s, index) => {
    if (!s.mini) return void out.push({ kind: 'set', set: s, index });
    const g = out.find((l) => l.kind === 'mini' && l.date === s.date);
    if (g && g.kind === 'mini') {
      g.reps += s.reps || 0;
      g.takes += 1;
    } else out.push({ kind: 'mini', date: s.date, reps: s.reps || 0, takes: 1 });
  });
  return out;
}
/** « 7 reps · 6 prises » (singulier compris). */
export function miniLineLabel(l: { reps: number; takes: number }): string {
  return `${l.reps} rep${l.reps > 1 ? 's' : ''} · ${l.takes} prise${l.takes > 1 ? 's' : ''}`;
}

// --- Dimensionnement FULL-BODY par volume + variété ------------------------
// Le Défi 360 renforce TOUT le corps (tous les groupes), sans notion de séances
// ni de split (on fait ses séries quand on veut dans la semaine). Deux réglages
// honnêtes : le VOLUME (léger/modéré/intense → séries/groupe) et la VARIÉTÉ
// (peu/moyen/beaucoup → nb d'exos/groupe). TOUS les groupes sont proposés à tous les
// niveaux (v1.425.0) : le niveau ne règle que le volume.

export type ComboVolume = 'light' | 'moderate' | 'intense';
export type ComboVariety = 'low' | 'med' | 'high';
const VOLUME_MULT: Record<ComboVolume, number> = { light: 0.6, moderate: 1, intense: 1.4 };
// La variété est un PLAFOND d'exos/groupe ; le nombre réel découle du volume
// (on vise ~SETS_PER_EXO séries par exo → un gros volume = plus d'exos, jamais
// 13 séries d'un seul mouvement).
const VARIETY_CAP: Record<ComboVariety, number> = { low: 1, med: 2, high: 3 };
const SETS_PER_EXO = 5;

/** 🧱 Pas du lest d'une tenue (kg) — le même que les autres steppers de charge. */
export const HOLD_LEST_STEP = 2.5;
/** Plafond du lest saisissable (kg) : au-delà, c'est une faute de frappe. */
export const HOLD_LEST_MAX = 100;
/** ✏️ Pas des secondes d'une tenue corrigée (le pas du chrono et des ajouts rapides). */
export const HOLD_SEC_STEP = 5;
/** ✏️ Corrige UNE série de tenue : ses secondes (dans `reps`) et son lest. Un lest nul ou absent
 *  RETIRE le champ (poids du corps) ; `weight`, `assisted`, `band`, l'heure et l'origine de la série
 *  ne bougent pas. Pur : renvoie un nouveau tableau. */
export function updateHoldSetAt(
  sets: readonly ComboSet[],
  index: number,
  patch: { sec: number; lest: number },
): ComboSet[] {
  return sets.map((s, i) => {
    if (i !== index) return s;
    const next: ComboSet = { ...s, reps: patch.sec };
    delete next.lest;
    if (patch.lest > 0) next.lest = patch.lest;
    return next;
  });
}
/** Un exo du défi accepte-t-il un lest ? Une TENUE (mode durée) de la table `LOADABLE_HOLD_IDS`
 *  (planche, chaise) — jamais le gainage latéral ni un exo en reps (qui a son poids). */
export function legHoldLoadable(leg: ComboLeg): boolean {
  return legIsHold(leg) && holdLoadable(leg.exercise_id);
}
/** Le lest proposé pour la prochaine série : celui de la dernière série lestée, sinon le
 *  dernier choisi sur l'exo, sinon 0. 0 si l'exo n'accepte pas de lest. */
export function legHoldLest(leg: ComboLeg): number {
  if (!legHoldLoadable(leg)) return 0;
  const own = legSets(leg).filter((s) => !s.origin);
  const last = own.at(-1);
  return Math.max(0, last ? (last.lest ?? 0) : (leg.lest_kg ?? 0));
}
/** « +10 kg » : le lest d'une série, vide sans lest. Source unique des puces d'historique. */
export function holdLestLabel(s: Pick<ComboSet, 'lest'> | undefined): string {
  return s?.lest && s.lest > 0
    ? `+${String(Math.round(s.lest * 10) / 10).replace('.', ',')} kg`
    : '';
}

/** Un emplacement du Défi 360 en cours de choix (la part de l'écran de création qui compte). */
export interface ComboPick {
  exercise_ids: string[];
  /** Objectif du groupe (séries, ou reps selon `count_mode`) = somme des parts de ses exos. */
  target: number;
  /** Objectif en séries, gardé quand on passe en reps. */
  setsTarget: number;
  count_mode: ComboCountMode;
  /** Répartition CHOISIE par l'utilisateur (exo → part, dans l'unité du groupe). Absente = la
   *  répartition par défaut, à parts égales. */
  alloc?: Record<string, number>;
}

/** 🍰 Répartit un objectif entre des exos : à parts égales par défaut, ou au prorata de `weights`
 *  (un exo sans poids prend la moyenne des autres). Chaque exo reçoit au moins `min`, et la
 *  somme est EXACTEMENT le total (le plus grand reste d'abord, puis l'ordre des exos). Pur. */
export function comboSplit(
  total: number,
  ids: string[],
  weights: Record<string, number> = {},
  min = 1,
): Record<string, number> {
  const n = ids.length;
  const out: Record<string, number> = {};
  if (!n) return out;
  const T = Math.max(Math.round(total), n * min);
  const known = ids.map((id) => weights[id] ?? 0).filter((w) => w > 0);
  const mean = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 1;
  const w = ids.map((id) => ((weights[id] ?? 0) > 0 ? (weights[id] as number) : mean));
  const sw = w.reduce((a, b) => a + b, 0);
  const q = w.map((x) => (T * x) / sw);
  const v = q.map((x) => Math.max(min, Math.floor(x)));
  let diff = T - v.reduce((a, b) => a + b, 0);
  const order = ids
    .map((_, k) => k)
    .sort((a, b) => q[b]! - Math.floor(q[b]!) - (q[a]! - Math.floor(q[a]!)) || a - b);
  while (diff > 0) {
    for (const k of order) {
      if (diff <= 0) break;
      v[k]!++;
      diff--;
    }
  }
  while (diff < 0) {
    let k = -1;
    for (let m = 0; m < n; m++) if (v[m]! > min && (k < 0 || v[m]! > v[k]!)) k = m;
    if (k < 0) break;
    v[k]!--;
    diff++;
  }
  ids.forEach((id, k) => (out[id] = v[k]!));
  return out;
}

/** ➕➖ Ajoute ou retire un exo d'un groupe, SANS PLAFOND (v1.340.0 ; demandé : « je ne sais pas
 *  combien d'exos je veux, et je veux pouvoir prendre des variantes — rowing barre ET haltères,
 *  pompes ET pompes sur genoux »). Deux variantes d'un même mouvement sont deux exos à part
 *  entière. Le volume du groupe reste le même et se répartit entre tous les exos choisis ; en
 *  séries, il ne descend jamais sous 1 série par exo. Une répartition choisie (`alloc`) est
 *  gardée : l'exo retiré rend sa part aux autres, l'exo ajouté prend une part moyenne. Pur :
 *  rend le nouvel état. */
export function comboTogglePick(
  p: ComboPick,
  exerciseId: string,
): Pick<ComboPick, 'exercise_ids' | 'target' | 'setsTarget' | 'alloc'> {
  const ids = p.exercise_ids.includes(exerciseId)
    ? p.exercise_ids.filter((id) => id !== exerciseId)
    : [...p.exercise_ids, exerciseId];
  const sets = p.count_mode === 'sets';
  const target = sets ? Math.max(p.target, ids.length) : p.target;
  return {
    exercise_ids: ids,
    target,
    setsTarget: sets ? Math.max(p.setsTarget, ids.length) : p.setsTarget,
    alloc: p.alloc && ids.length ? comboSplit(target, ids, p.alloc) : undefined,
  };
}

/** ✏️ Change la part d'UN exo (`delta` pas de `step`, jamais sous `step`) : l'objectif du groupe
 *  devient la somme des parts. Part de départ = la répartition en cours. Pur. */
export function comboNudgeShare(
  p: ComboPick,
  exerciseId: string,
  delta: number,
  step: number,
): Pick<ComboPick, 'target' | 'setsTarget' | 'alloc'> {
  const cur = comboSplit(p.target, p.exercise_ids, p.alloc, 1);
  cur[exerciseId] = Math.max(step, (cur[exerciseId] ?? step) + delta * step);
  const target = Object.values(cur).reduce((a, b) => a + b, 0);
  return {
    target,
    setsTarget: p.count_mode === 'sets' ? target : p.setsTarget,
    alloc: cur,
  };
}

/** ⇄ DÉPLACE une part d'un exo à un autre, TOTAL DU GROUPE FIXE (v1.357.0 ; demandé : « montrer la
 *  répartition à la validation et la laisser éditer, la somme reste égale au volume du groupe »).
 *  `delta` +1 : l'exo prend `step` à l'exo qui en a le plus ; −1 : il en rend `step` à celui qui en
 *  a le moins. Aucun exo ne descend sous 1 série (sous `step` en reps) : si le donneur n'a rien à
 *  donner, rien ne bouge. Rend le même état que `comboNudgeShare` ; la somme ne change JAMAIS. Pur. */
export function comboMoveShare(
  p: ComboPick,
  exerciseId: string,
  delta: 1 | -1,
  step: number,
): Pick<ComboPick, 'target' | 'setsTarget' | 'alloc'> {
  const cur = comboSplit(p.target, p.exercise_ids, p.alloc, 1);
  const keep = { target: p.target, setsTarget: p.setsTarget, alloc: p.alloc };
  const min = step > 1 ? step : 1;
  const others = p.exercise_ids.filter((id) => id !== exerciseId);
  if (!others.length || cur[exerciseId] === undefined) return keep;
  let from: string | undefined;
  let to: string | undefined;
  if (delta > 0) {
    // Le donneur : le plus gros des autres (le premier en cas d'égalité) qui peut encore donner.
    from = others
      .filter((id) => (cur[id] ?? 0) - step >= min)
      .reduce<
        string | undefined
      >((b, id) => (b === undefined || cur[id]! > cur[b]! ? id : b), undefined);
    to = exerciseId;
  } else {
    if (cur[exerciseId] - step < min) return keep;
    from = exerciseId;
    to = others.reduce((b, id) => (cur[id]! < cur[b]! ? id : b), others[0]!);
  }
  if (from === undefined || to === undefined) return keep;
  const take = comboNudgeShare(p, from, -1, step);
  const give = comboNudgeShare({ ...p, ...take }, to, 1, step);
  return give;
}

/** Volume hebdo de base par muscle (séries) selon le niveau (repère hypertrophie). */
function comboBaseWeekly(level: Level): number {
  return level === 'debutant' ? 9 : level === 'avance' ? 15 : 12;
}
/** Séries/sem cible pour un groupe selon niveau + volume (essentiel ×1, accessoire ×0.7). */
export function comboWeeklySets(level: Level, volume: ComboVolume, essential = true): number {
  return Math.max(
    3,
    Math.round(comboBaseWeekly(level) * VOLUME_MULT[volume] * (essential ? 1 : 0.7)),
  );
}

// Zone du corps ciblée (pour les blessés ou ceux qui zappent une partie).
export type ComboZone = 'full' | 'haut' | 'bas';
const HAUT_MUSCLES = new Set(['pectoraux', 'dos', 'épaules', 'biceps', 'triceps']);
const BAS_MUSCLES = new Set(['quadriceps', 'ischio-jambiers', 'mollets', 'fessiers']);
/** Un muscle est-il dans la zone choisie ? Le tronc (abdos/lombaires) compte dans
 *  les deux (haut = tout sauf le bas ; bas = tout sauf le haut). */
export function comboMuscleInZone(muscle: string | null | undefined, zone: ComboZone): boolean {
  if (zone === 'full') return true;
  const m = muscle ?? '';
  return zone === 'haut' ? !BAS_MUSCLES.has(m) : !HAUT_MUSCLES.has(m);
}

export interface ComboSlotSpec {
  key: string;
  muscles: string[];
  essential: boolean;
}
export interface ComboSlotPlan {
  slot: string;
  active: boolean; // groupe inclus dans le défi
  nExos: number; // nb d'exos suggérés (variété)
  weeklySets: number; // séries/sem pour le groupe (total)
  setsPerExo: number; // séries/sem par exo (= weeklySets / nExos)
}

// ── Emphase par groupe : objectif physique + complémentarité avec les sports ──
// Le Défi 360 s'adapte : un objectif « sculpter » booste les groupes esthétiques ;
// les sports d'endurance (course/trail…) matraquant déjà les jambes, on RÉDUIT leur
// volume muscu (anti-surmenage) et on renforce le haut + fessiers/gainage. Pur.
export type ComboGoal = 'sculpt' | 'perf' | 'balanced';

// muscle_primary → emplacement du 360.
const MUSCLE_SLOT: Record<string, string> = {
  pectoraux: 'push',
  dos: 'pull',
  quadriceps: 'squat',
  'ischio-jambiers': 'hinge',
  fessiers: 'hinge',
  abdominaux: 'core',
  lombaires: 'core',
  biceps: 'biceps',
  triceps: 'triceps',
  épaules: 'delts',
  mollets: 'calves',
};
// Multiplicateur de volume par emplacement selon l'objectif.
const GOAL_SLOT_MULT: Record<ComboGoal, Record<string, number>> = {
  // Esthétique : haut du corps + fessiers + abdos ; jambes un cran plus bas.
  sculpt: {
    push: 1.15,
    pull: 1.15,
    squat: 0.9,
    hinge: 1.15,
    core: 1.1,
    biceps: 1.2,
    triceps: 1.2,
    delts: 1.15,
    calves: 1.15,
  },
  // Perf/fonctionnel : chaîne postérieure + gainage + composés ; moins d'isolation.
  perf: {
    push: 1.0,
    pull: 1.1,
    squat: 1.1,
    hinge: 1.2,
    core: 1.2,
    biceps: 0.8,
    triceps: 0.8,
    delts: 0.95,
    calves: 0.95,
  },
  balanced: {},
};
// Groupes musculaires déjà sollicités par un sport (nom → muscle_primary).
const SPORT_LOADS: Record<string, string[]> = {
  Course: ['quadriceps', 'ischio-jambiers', 'mollets'],
  Trail: ['quadriceps', 'ischio-jambiers', 'mollets'],
  Marche: ['quadriceps', 'mollets'],
  Randonnée: ['quadriceps', 'mollets'],
  Vélo: ['quadriceps'],
  "Vélo d'appart": ['quadriceps'],
  Tennis: ['épaules', 'abdominaux', 'quadriceps'],
  Padel: ['épaules', 'abdominaux'],
  Squash: ['épaules', 'abdominaux', 'quadriceps'],
  Badminton: ['épaules', 'abdominaux'],
  Natation: ['dos', 'épaules'],
  Football: ['quadriceps', 'ischio-jambiers'],
  Basket: ['quadriceps', 'mollets'],
  Aviron: ['dos', 'ischio-jambiers'],
  Escalade: ['dos', 'biceps'],
};

/** Objectif de profil → objectif de défi (préréglage). */
export function objectiveToGoal(o?: Objective | null): ComboGoal {
  if (o === 'force' || o === 'endurance') return 'perf';
  if (o === 'remise_en_forme') return 'balanced';
  return 'sculpt'; // hypertrophie / perte_de_gras / défaut
}

/** Poids de volume par emplacement : objectif × complémentarité sports × prioritaires.
 *  Borné [0.6, 1.45] pour rester raisonnable. Pur/testable. */
export function comboEmphasis(
  goal: ComboGoal,
  sports?: SportPractice[] | null,
  priorityMuscles?: string[] | null,
): Record<string, number> {
  const slots = COMBO_SLOTS.map((s) => s.key);
  const w: Record<string, number> = {};
  for (const s of slots) w[s] = GOAL_SLOT_MULT[goal][s] ?? 1;
  // Sports : réduit les emplacements déjà chargés (∝ fréquence × intensité).
  for (const sp of sports ?? []) {
    const factor =
      (sp.sessions_per_week || 1) *
      (sp.intensity === 'elevee' ? 1.3 : sp.intensity === 'faible' ? 0.6 : 1);
    for (const m of SPORT_LOADS[sp.name] ?? []) {
      const slot = MUSCLE_SLOT[m];
      if (slot) w[slot]! *= 1 - Math.min(0.28, 0.05 * factor);
    }
  }
  // Muscles prioritaires (profil) : boost.
  for (const m of priorityMuscles ?? []) {
    const slot = MUSCLE_SLOT[m.trim().toLowerCase()];
    if (slot) w[slot]! *= 1.2;
  }
  for (const s of slots) w[s] = Math.round(Math.max(0.6, Math.min(1.45, w[s]!)) * 100) / 100;
  return w;
}

/**
 * Plan FULL-BODY : TOUS les groupes sont actifs, à tous les niveaux (v1.425.0 ; demandé :
 * un débutant n'avait rien pour les épaules et devait lancer des challenges à part). Le niveau
 * et `volume` règlent les séries par groupe, `variety` le nb d'exos, `emphasis` (optionnel) module
 * le volume par emplacement (objectif + sports). Pur/testable.
 */
export function suggestFullBodyPlan(
  level: Level,
  volume: ComboVolume,
  variety: ComboVariety,
  slots: ComboSlotSpec[],
  emphasis?: Record<string, number>,
): ComboSlotPlan[] {
  const cap = VARIETY_CAP[variety];
  return slots.map((s) => {
    const mult = emphasis?.[s.key] ?? 1;
    const weeklySets = Math.max(3, Math.round(comboWeeklySets(level, volume, s.essential) * mult));
    // Nb d'exos = volume / ~5 séries, borné par le plafond de variété — accessoires
    // compris : c'est ce qui permet curl + curl marteau dans le même 360 (demandé).
    const wanted = Math.max(1, Math.round(weeklySets / SETS_PER_EXO));
    const nExos = Math.min(cap, wanted);
    const setsPerExo = Math.max(1, Math.round(weeklySets / nExos));
    return { slot: s.key, active: true, nExos, weeklySets, setsPerExo };
  });
}

// ── Export TEXTE détaillé d'un Défi 360 complet (partagé par ComboDetailPage ET
//    l'onglet Défi 360 de ChallengesPage → une seule source, pas de divergence). ──
function fmtDM(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}
/** Le détail des séries d'un exo pour l'export texte (reps×poids, ou secondes). */
function legSetsDetail(leg: ComboLeg): string {
  const sets = legSets(leg);
  return legIsHold(leg)
    ? sets
        .map((s) => {
          const o = setOriginLabel(leg, s);
          return o ? `${s.reps}s (↪ ${o})` : `${s.reps}s`;
        })
        .join(', ')
    : groupSetLines(sets)
        .map((l) => {
          // Mini-séries d'un jour : une mention, pas une par prise.
          if (l.kind === 'mini') return miniLineLabel(l);
          const s = l.set;
          const b = s.weight ? `${s.reps}×${s.weight}kg` : `${s.reps}`;
          const a = s.assisted ? `${b}·a` : b;
          const o = setOriginLabel(leg, s);
          return o ? `${a} (↪ ${o})` : a;
        })
        .join(', ');
}

/** Texte détaillé du défi complet : entête (semaine, %, théorique) + chaque exo
 *  (cible/réalisé, paliers) avec le détail de chaque série faite (reps×poids / secondes).
 *  `today` = jour logique courant (pour l'avancement théorique). */
export function comboExportText(c: ComboChallenge, today: string): string {
  const end = addDaysUtcIso(c.start_date, c.duration_days - 1);
  const pct = comboProgressPct(c);
  let onTime = 0;
  if (today >= c.start_date && c.duration_days > 0) {
    const elapsed =
      Math.round(
        (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${c.start_date}T00:00:00Z`)) / 86400000,
      ) + 1;
    onTime = Math.round((Math.max(0, Math.min(c.duration_days, elapsed)) / c.duration_days) * 100);
  }
  const showOnTime = c.status === 'active' && onTime > 0 && onTime < 100;
  const L: string[] = [];
  L.push(`🎯 Défi 360 — Semaine du ${fmtDM(c.start_date)} → ${fmtDM(end)}`);
  L.push(
    `Progression : ${fmtPct(pct)}%` +
      (showOnTime ? ` (théorique ${onTime}%)` : '') +
      (c.status === 'done' ? ' — bouclé ✅' : ''),
  );
  L.push('');
  if (comboMode(c) === 'group') {
    // Par GROUPE : le volume du groupe, puis ce qui a été fait sur chaque exo de son menu.
    for (const g of comboGoals(c)) {
      L.push(
        `• ${comboSlot(g.slot)?.label ?? g.slot} — ${g.done}/${g.target} séries${goalComplete(g) ? ' ✓' : ''}`,
      );
      for (const leg of g.legs) {
        const n = legSetsDone(leg);
        L.push(`   - ${leg.exercise_name} : ${n} série${n > 1 ? 's' : ''}`);
        if (n) L.push(`     séries : ${legSetsDetail(leg)}`);
      }
    }
    return L.join('\n');
  }
  for (const leg of c.legs) {
    const done = legDone(leg);
    const { sec } = legTierMarks(leg);
    L.push(
      `• ${leg.exercise_name}${leg.weight_kg ? ` (${leg.weight_kg} kg)` : ''} — ` +
        `${done}/${leg.target} ${legUnitLabel(leg)}${legComplete(leg) ? ' ✓' : ''}` +
        (done > leg.target ? ` (+${done - leg.target} en plus)` : ''),
    );
    L.push(`   paliers : sec. ${sec} · objectif ${leg.target}`);
    if (legSets(leg).length) L.push(`   séries : ${legSetsDetail(leg)}`);
  }
  return L.join('\n');
}

// --- Conseil de charge par exo -----------------------------------------------
// Une série se fait à 1 à 3 reps de l’échec : on part de ce principe, donc les reps
// réalisées DISENT si la charge est bonne. Toucher le haut de la fourchette à 1-3 reps
// de l’échec = on pourrait en faire au-delà → trop léger, on conseille de monter. Rester
// sous le bas alors qu’on est déjà près de l’échec = trop lourd. Entre les deux, la charge
// est la bonne : on vise une rep de plus.
// ⚠️ On ne dit JAMAIS de combien monter : le pas dépend de l’exo (haltère, barre, lest).
//
// ⚠️ LE 360 N’A PAS DE SÉANCE : les séries s’étalent dans la journée. On ne suppose donc
// pas qu’une série plus faible que la précédente l’est par fatigue — sauf si elles sont
// ENCHAÎNÉES (moins de `LOAD_ADVICE.chainMin` d’écart, lu sur `ComboSet.at`) : un bloc
// enchaîné ne compte que par sa meilleure série. Une série sans heure (saisie avant) est
// un bloc à elle seule. Puis on lit les `window` derniers blocs à la charge actuelle, et
// il en faut `agree` dans le même sens pour monter ou alléger : une série faite très en
// forme, ou ratée en fin de journée, ne suffit pas à changer de charge.

export const LOAD_ADVICE = { chainMin: 20, window: 3, agree: 2 } as const;

type LoadCall = 'up' | 'hold' | 'down';
export interface LegLoadAdvice {
  /** Charge de référence (kg) — null au poids du corps sans lest. */
  weight: number | null;
  /** La dernière série était assistée : « monter » veut dire moins d’assistance. */
  assisted: boolean;
  call: LoadCall;
  /** Reps à viser à cette charge (pour « hold »), bas de fourchette sinon. */
  reps: number;
  /** Séries STRICTES encore sous la fourchette : on garde les strictes et on complète le
   *  volume à l’élastique — jamais « plus facile », ce serait défaire la progression. */
  topUp?: boolean;
}

/** Séries de référence : celles de ce 360, sinon celles du dernier 360 qui a fait cet exo. */
function adviceSets(leg: ComboLeg, history: ComboChallenge[]): ComboSet[] {
  // Séries faites sur CET exo seulement : une série basculée d'un autre exo ne dit rien
  // de la charge de celui-ci.
  const own = ownSets(leg).filter((s) => s.reps > 0);
  if (own.length) return own;
  const past = [...history].sort((a, b) => (a.start_date < b.start_date ? 1 : -1));
  for (const c of past) {
    for (const l of c.legs) {
      if (l === leg || l.exercise_id !== leg.exercise_id || legIsHold(l)) continue;
      const s = ownSets(l).filter((x) => x.reps > 0);
      if (s.length) return s;
    }
  }
  return [];
}

const loadOf = (s: ComboSet) => (s.weight && s.weight > 0 ? s.weight : null);

/** Deux séries sont enchaînées si elles ont une heure et moins de `chainMin` d’écart. */
function chained(a: ComboSet, b: ComboSet): boolean {
  if (!a.at || !b.at) return false;
  const gap = Date.parse(b.at) - Date.parse(a.at);
  return gap >= 0 && gap <= LOAD_ADVICE.chainMin * 60_000;
}

/** Blocs (meilleure série de chaque bloc enchaîné) à la charge de la dernière série. */
export function loadBlocks(sets: readonly ComboSet[]): number[] {
  const last = sets[sets.length - 1];
  if (!last) return [];
  // Un autre niveau d'élastique est une autre charge : monter la bande remet les blocs à zéro.
  const same = sets.filter(
    (s) =>
      loadOf(s) === loadOf(last) &&
      !!s.assisted === !!last.assisted &&
      (s.band ?? null) === (last.band ?? null),
  );
  const blocks: number[] = [];
  same.forEach((s, i) => {
    if (i > 0 && chained(same[i - 1]!, s))
      blocks[blocks.length - 1] = Math.max(blocks[blocks.length - 1]!, s.reps);
    else blocks.push(s.reps);
  });
  return blocks;
}

export function legLoadAdvice(
  leg: ComboLeg,
  history: ComboChallenge[],
  range: { min: number; max: number },
): LegLoadAdvice | null {
  if (legIsHold(leg)) return null; // gainage : des secondes, pas de charge
  const sets = adviceSets(leg, history);
  const last = sets[sets.length - 1];
  if (!last) return null; // jamais fait : rien à juger
  const recent = loadBlocks(sets).slice(-LOAD_ADVICE.window);
  const base = { weight: loadOf(last), assisted: !!last.assisted };
  if (recent.filter((r) => r >= range.max).length >= LOAD_ADVICE.agree)
    return { ...base, call: 'up', reps: range.min };
  // ⚠️ Tractions, dips… faits SANS aide ni lest sur un exo qu’on peut assister : être sous
  // la fourchette n’y est pas « trop lourd », c’est le cap qu’on est en train de franchir.
  // On vise une stricte de plus et on complète à l’élastique ; revenir à l’assistance
  // pour TOUTES ses séries défairait exactement ce qu’on vient de gagner.
  const best = Math.max(...recent);
  if (leg.assistable && base.weight === null && !base.assisted && best < range.min)
    return { ...base, call: 'hold', reps: best + 1, topUp: true };
  if (recent.filter((r) => r < range.min).length >= LOAD_ADVICE.agree)
    return { ...base, call: 'down', reps: range.min };
  // Ta meilleure série récente dit ce que tu fais frais ; les moins bonnes = fatigue passagère.
  return { ...base, call: 'hold', reps: Math.min(range.max, best + 1) };
}

// --- Changer d'exo en cours de défi ---------------------------------------------
// On quitte un exo pour un autre DU MÊME GROUPE : un exo déjà présent dans le défi, ou un
// exo neuf. L'exo quitté DISPARAÎT, et TOUT ce qu'il portait bascule sur la cible — son
// objectif et ses séries déjà faites. L'objectif du groupe est donc conservé, et la cible
// recalcule ses paliers (secondaire, objectif) sur l'objectif fusionné.
//
// ⚠️ LES SÉRIES BASCULÉES GARDENT LEUR ORIGINE (`ComboSet.origin`). Elles comptent pour
// l'avancement et les paliers de la cible, mais leur XP, leur tonnage et leurs muscles
// restent ceux de l'exo sur lequel elles ont été faites. Sans cette trace, l'historique
// mentirait et l'XP déjà versée changerait.

/** Un exo neuf à mettre à la place : ce que l'assistant de création pose sur un exo. */
export interface ComboNewExercise {
  exercise_id: string;
  exercise_name: string;
  muscle_primary?: string | null;
  rep_weight: number;
  /** Exo au TEMPS (gainage) : il ne peut remplacer qu'un exo au temps, et inversement. */
  time: boolean;
  assistable: boolean;
  rep_min: number;
  rep_max: number;
}

/** Vers quoi basculer : un exo déjà dans le défi (son id), ou un exo neuf. */
export type ComboTransferTarget = { leg: string } | { exercise: ComboNewExercise };

/** Ce qui bascule (demandé par l'utilisateur) :
 *  - `all` : l'exo quitté disparaît, son objectif ET ses séries faites passent sur la cible ;
 *  - `rest` : l'exo RESTE avec ses séries faites, son objectif descend à ce qui est fait,
 *    et SEUL LE RESTE (ce qui manquait) passe sur la cible — « les 2 séries de développé
 *    couché qui me manquent, je les fais en pompes ». */
export type ComboTransferScope = 'all' | 'rest';

type ComboTransferBlock =
  | 'notActive'
  | 'noLeg'
  | 'sameLeg'
  | 'otherSlot'
  | 'modeMismatch'
  | 'entryUnit'
  | 'alreadyIn'
  | 'nothingDone'
  | 'nothingLeft';

export const COMBO_TRANSFER_BLOCK_LABEL: Record<ComboTransferBlock, string> = {
  notActive: 'Le défi n’est plus en cours.',
  noLeg: 'Exo introuvable dans le défi.',
  sameLeg: 'C’est déjà cet exo.',
  otherSlot: 'Seulement vers un exo du même groupe musculaire (ou des jambes entre elles).',
  modeMismatch: 'Les deux exos ne se comptent pas pareil (séries, reps ou durée).',
  entryUnit:
    'Un exo en reps et un exo au temps ne se saisissent pas pareil (reps ou secondes) : bascule seulement le reste, pas les séries déjà faites.',
  alreadyIn: 'Cet exo est déjà dans ton défi.',
  nothingDone: 'Rien n’est encore fait sur cet exo : bascule-le en entier.',
  nothingLeft: 'Cet exo a déjà atteint son objectif : il ne reste rien à basculer.',
};

/** L'exo neuf appartient-il au groupe de l'exo quitté ? */
/** L'emplacement où poser un exo neuf de ce muscle, parmi ceux vers lesquels l'exo quitté
 *  peut basculer (son groupe, ou les jambes entre elles) — `null` si aucun. Un exo d'un
 *  emplacement inconnu (360 ancien) ne bascule que vers le même muscle. */
export function transferSlotFor(from: ComboLeg, muscle: string | null | undefined): string | null {
  if (!comboSlot(from.slot)) return muscle === from.muscle_primary ? from.slot : null;
  for (const key of swapSlotsOf(from.slot))
    if (comboSlot(key)?.muscles.includes(muscle ?? '')) return key;
  return null;
}

/** 🔁 REPS ↔ SECONDES (v1.362.0 ; demandé : « remplacer des séries de relevés de jambes par le même
 *  exo en tenue »). Un exo qui se saisit en reps et un exo qui se saisit en secondes ne se mélangent
 *  pas dans une même jambe : leurs séries n'ont pas la même unité. Mais quand l'exo quitté se COMPTE
 *  EN SÉRIES (une série reste une série, peu importe ce qu'on y saisit) et qu'on ne bascule que le
 *  RESTE (aucune série déjà faite ne bouge), l'objectif passe tel quel : N séries à faire en tenues
 *  au lieu de N séries de reps. Sinon : `modeMismatch` (compté en reps ou en secondes totales, les
 *  deux unités ne se convertissent pas) ou `entryUnit` (séries déjà faites à convertir). */
function transferEntryUnit(
  from: ComboLeg,
  destHold: boolean,
  scope: ComboTransferScope,
): ComboTransferBlock | null {
  if (destHold === legIsHold(from)) return null;
  if (legMode(from) !== 'sets') return 'modeMismatch';
  // Aucune série déjà faite : rien à convertir, l'objectif passe aussi en bascule entière.
  return scope === 'rest' || legSetsDone(from) === 0 ? null : 'entryUnit';
}

/** Pourquoi on ne peut pas basculer — `null` si c'est possible. Source unique de l'écran
 *  (qui ne propose pas l'impossible) et du store (qui le refuse quand même). */
export function comboTransferBlocker(
  c: ComboChallenge,
  fromId: string,
  to: ComboTransferTarget,
  scope: ComboTransferScope = 'all',
  /** 🔀 Seulement une PART du reste (v1.328.0) : en unités de l'exo quitté. Une part stricte
   *  laisse un objectif > 0 à l'exo, donc il n'a pas besoin d'être entamé. */
  amount?: number,
  /** ⏱️ Compter l'exo neuf en DURÉE (secondes) plutôt qu'en séries : seulement le reste d'un exo
   *  compté en séries, vers un exo au temps neuf. */
  asTime = false,
): ComboTransferBlock | null {
  if (c.status !== 'active') return 'notActive';
  const from = c.legs.find((l) => l.exercise_id === fromId);
  if (!from) return 'noLeg';
  if (scope === 'rest') {
    const part = amount !== undefined && amount < legRemaining(from);
    // Sans rien de fait, l'exo resterait avec un objectif nul ; sans reste, rien à basculer.
    if (!part && legDone(from) <= 0) return 'nothingDone';
    if (legRemaining(from) <= 0) return 'nothingLeft';
  }
  if (asTime && 'leg' in to) return 'modeMismatch'; // la durée ne vaut que pour un exo NEUF
  if ('leg' in to) {
    if (to.leg === fromId) return 'sameLeg';
    const dest = c.legs.find((l) => l.exercise_id === to.leg);
    if (!dest) return 'noLeg';
    if (!swapSlotsOf(from.slot).includes(dest.slot)) return 'otherSlot';
    if (legMode(dest) !== legMode(from)) return 'modeMismatch';
    const unit = transferEntryUnit(from, legIsHold(dest), scope);
    if (unit) return unit;
    return null;
  }
  const e = to.exercise;
  if (asTime && (scope !== 'rest' || !e.time || legMode(from) !== 'sets')) return 'modeMismatch';
  if (e.exercise_id === fromId) return 'sameLeg';
  if (!transferSlotFor(from, e.muscle_primary)) return 'otherSlot';
  const unit = transferEntryUnit(from, e.time, scope);
  if (unit) return unit;
  // Le MÊME exo déjà présent dans le défi (v1.342.0 : une variante est un exo à part entière,
  // comme à la création — on peut passer des dips aux dips assistés, ou garder les deux).
  if (c.legs.some((l) => l.exercise_id === e.exercise_id)) return 'alreadyIn';
  return null;
}

/** Ordre chronologique (jour, puis heure de saisie) : les séries fusionnées se lisent dans
 *  l'ordre où elles ont été faites. Tri stable → deux séries sans heure gardent leur ordre. */
function chrono(sets: ComboSet[]): ComboSet[] {
  return [...sets].sort((a, b) =>
    a.date !== b.date
      ? a.date < b.date
        ? -1
        : 1
      : (a.at ?? '') < (b.at ?? '')
        ? -1
        : (a.at ?? '') > (b.at ?? '')
          ? 1
          : 0,
  );
}

/** 🔁 CE QUE DEVIENNENT LES SÉRIES À LA BASCULE (demandé par l'utilisateur). 12 dips ne font
 *  pas 12 reps de développé couché : chaque série basculée prend des valeurs de l'exo cible,
 *  que le joueur corrige avant de valider, et garde ses vraies valeurs dans son origine
 *  (`done`) pour l'XP, le tonnage et les statistiques.
 *
 *  Valeurs proposées : celles de la DERNIÈRE série de la cible (reps, charge, assistance),
 *  sinon le milieu de sa fourchette conseillée, sans charge ni assistance. En mode reps ou
 *  durée, l'objectif suit la même règle : 60 reps à ~10 par série font 6 séries, donc
 *  6 × les reps proposées. En mode séries, l'objectif ne change pas (une série reste une
 *  série). Chaque valeur reste corrigeable. */
export interface ComboTransferPlan {
  /** Une entrée par série de l'exo quitté, dans l'ordre de `legSets`. */
  sets: ComboSetWork[];
  /** Objectif ajouté à la cible, dans son unité. */
  target: number;
  /** Tout basculer (défaut) ou seulement le reste (`sets` est alors vide). */
  scope?: ComboTransferScope;
  /** 🔀 Portée `rest` : combien (en unités de l'exo quitté) passent sur la cible. Absent =
   *  tout le reste. Le reste du reste demeure sur l'exo quitté (on peut le répartir ensuite
   *  sur un second exo : « 7 séries de dips restantes → 4 ici, 3 là »). */
  moved?: number;
  /** ⏱️ Portée `rest`, exo neuf AU TEMPS : le reste passe en DURÉE (`target` en secondes, N séries
   *  → N × `COMBO_HOLD_SEC`) au lieu de rester en séries de tenues. */
  asTime?: boolean;
}

const midOf = (min: number, max: number) => Math.max(1, Math.round((min + max) / 2));

/** Les valeurs proposées à la bascule (cf. `ComboTransferPlan`). Lève si c'est bloqué. */
export function comboTransferPlan(
  c: ComboChallenge,
  fromId: string,
  to: ComboTransferTarget,
  objective?: Objective | null,
  scope: ComboTransferScope = 'all',
  /** 🔀 Portée `rest` : la part du reste qui bascule (par défaut tout le reste). */
  amount?: number,
  /** ⏱️ Voir `ComboTransferPlan.asTime`. */
  asTime = false,
): ComboTransferPlan {
  const block = comboTransferBlocker(c, fromId, to, scope, amount, asTime);
  if (block) throw new Error(COMBO_TRANSFER_BLOCK_LABEL[block]);
  const from = c.legs.find((l) => l.exercise_id === fromId)!;
  let base: ComboSetWork;
  if ('leg' in to) {
    const dest = c.legs.find((l) => l.exercise_id === to.leg)!;
    const last = legSets(dest).at(-1);
    const range = legRepRange(dest, objective);
    base = last
      ? {
          reps: last.reps,
          weight: last.weight ?? null,
          assisted: !!dest.assistable && !!last.assisted,
        }
      : { reps: midOf(range.min, range.max), weight: dest.weight_kg ?? null, assisted: false };
  } else {
    base = { reps: midOf(to.exercise.rep_min, to.exercise.rep_max), weight: null, assisted: false };
  }
  // 🔁 Une mini-série (1 rep) ne devient pas une série pleine : 30 « +1 » ne font pas 30 séries
  // de 10 reps sur la cible. Ses reps sont mises à l'échelle de la fourchette de l'exo cible
  // (1 rep sur une fourchette de 10 vaut 1 sur une cible de 10), au moins 1.
  const fromMid = legMidReps(from);
  const setPlan = (s: ComboSet): ComboSetWork =>
    s.mini
      ? { ...base, reps: Math.max(1, Math.round(((s.reps || 0) * base.reps) / fromMid)) }
      : { ...base };
  // Tout : l'objectif entier part ; le reste : seulement ce qui manquait.
  const rem = legRemaining(from);
  const part = scope === 'rest' ? Math.min(rem, Math.max(1, Math.round(amount ?? rem))) : 0;
  const moving = scope === 'rest' ? part : from.target;
  let target = moving;
  if (legMode(from) !== 'sets' && moving > 0) {
    const r = legRepRange(from, objective);
    target = Math.max(1, Math.round((moving / midOf(r.min, r.max)) * base.reps));
  }
  if (scope === 'rest') {
    // En durée, N séries restantes deviennent N × 30 s (une bulle chacune).
    if (asTime)
      return { sets: [], target: part * COMBO_HOLD_SEC, scope, moved: part, asTime: true };
    return { sets: [], target, scope, moved: part };
  }
  return { sets: legSets(from).map(setPlan), target };
}

/** Bascule du RESTE : l'exo quitté garde ses séries et son objectif descend à ce qui est
 *  fait ; la cible (existante ou neuve, posée juste après lui) reçoit l'objectif restant. */
function transferRest(
  c: ComboChallenge,
  from: ComboLeg,
  to: ComboTransferTarget,
  plan: ComboTransferPlan,
): ComboLeg[] {
  const addTarget = Math.max(1, Math.round(plan.target));
  // 🔀 Une part du reste : l'exo quitté garde le surplus (objectif − part) ; tout le reste :
  // il redescend à ce qui est fait.
  const rem = legRemaining(from);
  const part = Math.min(rem, Math.max(1, Math.round(plan.moved ?? rem)));
  const kept: ComboLeg = { ...from, target: part >= rem ? legDone(from) : from.target - part };
  if ('leg' in to) {
    return c.legs.map((l) =>
      l === from ? kept : l.exercise_id === to.leg ? { ...l, target: l.target + addTarget } : l,
    );
  }
  const e = to.exercise;
  const fresh: ComboLeg = {
    slot: transferSlotFor(from, e.muscle_primary) ?? from.slot,
    exercise_id: e.exercise_id,
    exercise_name: e.exercise_name,
    muscle_primary: e.muscle_primary ?? null,
    rep_weight: e.rep_weight,
    target: addTarget,
    // En durée, l'exo neuf est une tenue comptée en secondes (comme à la création du défi).
    ...(plan.asTime
      ? { count_mode: 'time' as const, hold: true }
      : { count_mode: from.count_mode ?? 'sets', ...freshHold(from, e) }),
    weight_kg: null,
    assistable: e.assistable,
    rep_min: e.rep_min,
    rep_max: e.rep_max,
    sets: [],
  };
  return c.legs.flatMap((l) => (l === from ? [kept, fresh] : [l]));
}

// ── 🔁 LE MÊME EXO, COMPTÉ AUTREMENT (v1.366.0 ; demandé : « remplacer un exo, ou une partie de son
// volume, par le même exo mais en séries ou en durée ») ───────────────────────────────────────────
// Une jambe du 360 n'a qu'UNE unité de comptage et son exo est sa clé partout : on ne peut pas garder
// deux lignes du même exo. On CONVERTIT donc l'unité de l'exo EN PLACE : ce qui reste à faire change
// d'unité, ce qui est fait ne bouge pas (les séries gardent leurs valeurs, en secondes pour une
// tenue). Une tenue : séries ↔ durée ; un autre exo : séries ↔ reps.
type ComboUnitBlock =
  | 'notActive'
  | 'noLeg'
  | 'groupMode'
  | 'sameUnit'
  | 'unsupported'
  | 'nothingLeft';

export const COMBO_UNIT_BLOCK_LABEL: Record<ComboUnitBlock, string> = {
  notActive: 'Le défi n’est plus en cours.',
  noLeg: 'Exo introuvable dans le défi.',
  groupMode: 'En mode par groupe, il n’y a pas d’unité par exo : seules les séries comptent.',
  sameUnit: 'Cet exo est déjà compté ainsi.',
  unsupported: 'Cet exo ne peut pas se compter ainsi.',
  nothingLeft: 'Cet exo a déjà atteint son objectif : il ne reste rien à convertir.',
};

/** Les unités vers lesquelles cet exo peut passer (hors l'actuelle) : une tenue compte en séries ou
 *  en durée, les autres en séries ou en reps. */
export function legUnitChoices(leg: ComboLeg): ComboCountMode[] {
  const all: ComboCountMode[] = legIsHold(leg) ? ['sets', 'time'] : ['sets', 'reps'];
  return all.filter((m) => m !== legMode(leg));
}

/** Pourquoi on ne peut pas changer l'unité de cet exo — `null` si c'est possible. Source unique de
 *  l'écran et du store (qui le re-vérifie). */
export function comboUnitBlocker(
  c: ComboChallenge,
  exerciseId: string,
  to: ComboCountMode,
): ComboUnitBlock | null {
  if (c.status !== 'active') return 'notActive';
  const leg = c.legs.find((l) => l.exercise_id === exerciseId);
  if (!leg) return 'noLeg';
  if (comboMode(c) === 'group') return 'groupMode';
  if (to === legMode(leg)) return 'sameUnit';
  if (!legUnitChoices(leg).includes(to)) return 'unsupported';
  if (legRemaining(leg) <= 0) return 'nothingLeft';
  return null;
}

/** L'exo après conversion de ce qui RESTE à faire. Séries → durée : chaque série restante vaut
 *  `COMBO_HOLD_SEC` s, ajoutées aux secondes déjà tenues ; durée → séries : les secondes restantes
 *  en séries de `COMBO_HOLD_SEC` s ; séries ↔ reps : une série vaut le milieu de la fourchette de
 *  reps de l'exo. Ce qui est fait ne change pas. Lève si c'est refusé. */
export function switchLegUnit(
  c: ComboChallenge,
  exerciseId: string,
  to: ComboCountMode,
): ComboLeg[] {
  const block = comboUnitBlocker(c, exerciseId, to);
  if (block) throw new Error(COMBO_UNIT_BLOCK_LABEL[block]);
  const leg = c.legs.find((l) => l.exercise_id === exerciseId)!;
  const from = legMode(leg);
  const rem = legRemaining(leg);
  let target: number;
  if (from === 'sets') {
    const per = to === 'time' ? COMBO_HOLD_SEC : legMidReps(leg);
    target = legReps(leg) + Math.max(1, Math.round(rem * per));
  } else {
    const per = from === 'time' ? COMBO_HOLD_SEC : legMidReps(leg);
    target = legSetsDone(leg) + Math.max(1, Math.ceil(rem / per));
  }
  // Une tenue reste une tenue (saisie en secondes) quel que soit son comptage : on le fixe, sinon un
  // exo hérité (sans `hold`) la perdrait en quittant la durée.
  // ↩ Les séries déjà faites sont CONSERVÉES et marquées « avant le changement » : leurs valeurs ne
  // bougent pas, la fiche les montre à part. (`legSets` lit aussi l'ancien format `progress`, qu'on
  // abandonne alors, comme à la bascule d'un exo.)
  const sets = legSets(leg).map((s) => (s.before ? s : { ...s, before: true as const }));
  const next: ComboLeg = {
    ...leg,
    count_mode: to,
    target,
    sets,
    ...(legIsHold(leg) ? { hold: true } : {}),
  };
  delete next.progress;
  return c.legs.map((l) => (l === leg ? next : l));
}

/** ↩ Les séries faites avant un changement d'unité de cet exo, dans l'ordre où elles ont été faites. */
export function legBeforeSets(leg: ComboLeg): ComboSet[] {
  return legSets(leg).filter((s) => s.before);
}

/** Le drapeau `hold` d'un exo neuf : celui de l'exo quitté, sauf quand on passe de reps à secondes
 *  (ou l'inverse) en séries (`transferEntryUnit`) : c'est alors l'exo neuf qui décide. */
function freshHold(from: ComboLeg, e: ComboNewExercise): { hold?: boolean } {
  if (legMode(from) === 'sets' && legIsHold(from) !== e.time) return { hold: e.time };
  return from.hold !== undefined ? { hold: from.hold } : {};
}

/** ⇄ Le message après une bascule : il dit CE QUI a bougé. Sans série faite à déplacer (bascule
 *  du reste, ou exo pas commencé), seul l'objectif passe : « N séries à faire ajoutées ». Annoncer
 *  « tes séries sont passées » faisait croire à des séries validées. `legs` = le défi APRÈS. */
export function comboTransferMessage(
  legs: readonly ComboLeg[],
  to: ComboTransferTarget,
  plan: ComboTransferPlan,
  name: string,
): string {
  const id = 'leg' in to ? to.leg : to.exercise.exercise_id;
  const dest = legs.find((l) => l.exercise_id === id);
  const progress = dest ? ` : ${legDone(dest)}/${dest.target}` : '';
  const moved = plan.sets.length;
  if (moved > 0) {
    const what = moved > 1 ? 'séries faites passées' : 'série faite passée';
    return `⇄ ${moved} ${what} sur ${name}${progress}.`;
  }
  const n = Math.max(1, Math.round(plan.target));
  const mode = dest ? legMode(dest) : 'sets';
  const unit = mode === 'sets' ? 'série' : mode === 'time' ? 'seconde' : 'rep';
  const s = n > 1 ? 's' : '';
  return `⇄ ${n} ${unit}${s} à faire ajoutée${s} sur ${name}${progress}.`;
}

/** Les exos du défi après la bascule (`plan.scope` = `rest` : cf. `transferRest`). L'exo quitté disparaît ; la cible porte son objectif
 *  en plus du sien et toutes ses séries, converties selon `plan` (par défaut les valeurs
 *  proposées) et marquées de leur origine. Lève si c'est bloqué. */
export function transferComboLeg(
  c: ComboChallenge,
  fromId: string,
  to: ComboTransferTarget,
  plan: ComboTransferPlan = comboTransferPlan(c, fromId, to),
): ComboLeg[] {
  const scope = plan.scope ?? 'all';
  const block = comboTransferBlocker(c, fromId, to, scope, plan.moved, !!plan.asTime);
  if (block) throw new Error(COMBO_TRANSFER_BLOCK_LABEL[block]);
  const from = c.legs.find((l) => l.exercise_id === fromId)!;
  if (scope === 'rest') return transferRest(c, from, to, plan);
  const fromSets = legSets(from);
  if (plan.sets.length !== fromSets.length)
    throw new Error('Les séries à basculer ne correspondent plus : rouvre le changement d’exo.');
  const assistable =
    'leg' in to
      ? !!c.legs.find((l) => l.exercise_id === to.leg)?.assistable
      : to.exercise.assistable;
  const moved = fromSets.map((s, i): ComboSet => {
    // Une série déjà basculée (bascule en chaîne) garde sa VRAIE origine et ses vraies
    // valeurs ; une série faite ici les fige avant d'être convertie.
    const o = setOrigin(from, s);
    const done: ComboSetWork = o.done ?? {
      reps: s.reps,
      weight: s.weight ?? null,
      assisted: !!s.assisted,
    };
    const p = plan.sets[i]!;
    const weight = p.weight != null && Number.isFinite(p.weight) && p.weight > 0 ? p.weight : null;
    return {
      ...s,
      reps: Math.max(0, Math.round(p.reps || 0)),
      weight,
      assisted: assistable && !!p.assisted,
      origin: { ...o, done },
    };
  });
  const addTarget = Math.max(0, Math.round(plan.target));

  if ('leg' in to) {
    return c.legs
      .filter((l) => l !== from)
      .map((l) => {
        if (l.exercise_id !== to.leg) return l;
        const next: ComboLeg = {
          ...l,
          target: l.target + addTarget,
          sets: chrono([...legSets(l), ...moved]),
        };
        delete next.progress; // ancien format : déjà converti par legSets
        return next;
      });
  }

  const e = to.exercise;
  const fresh: ComboLeg = {
    // Le groupe de l'exo neuf, pas celui du quitté : des squats remplacés par un soulevé de
    // terre roumain passent dans la Charnière.
    slot: transferSlotFor(from, e.muscle_primary) ?? from.slot,
    exercise_id: e.exercise_id,
    exercise_name: e.exercise_name,
    muscle_primary: e.muscle_primary ?? null,
    rep_weight: e.rep_weight,
    target: addTarget,
    count_mode: from.count_mode ?? 'sets',
    ...freshHold(from, e),
    weight_kg: null,
    assistable: e.assistable,
    rep_min: e.rep_min,
    rep_max: e.rep_max,
    sets: moved,
  };
  // À la place de l'exo quitté : la liste garde son ordre.
  return c.legs.map((l) => (l === from ? fresh : l));
}

// ── 🗑 RETIRER UN EXO DU MENU (mode « par groupe ») ─────────────────────────────────────
// Pour un exo ajouté en trop. Les objectifs sont ceux des GROUPES (`config.groups`) : ils ne
// bougent pas. En mode « par exercice » chaque exo porte son objectif : pas de retrait.

type ComboRemoveBlock = 'notActive' | 'noLeg' | 'notGroup' | 'lastInGroup' | 'hasSets';

/** Pourquoi cet exo ne peut pas être retiré — `null` si c'est possible. */
export function comboLegRemoveBlocker(
  c: ComboChallenge,
  exerciseId: string,
): ComboRemoveBlock | null {
  if (c.status !== 'active') return 'notActive';
  const leg = c.legs.find((l) => l.exercise_id === exerciseId);
  if (!leg) return 'noLeg';
  if (comboMode(c) !== 'group') return 'notGroup';
  // Un groupe sans aucun exo garderait son objectif : le défi ne pourrait plus se boucler.
  if (c.legs.filter((l) => l.slot === leg.slot).length <= 1) return 'lastInGroup';
  // Ses séries ont rapporté de l'XP et de l'énergie : on ne les efface pas en silence.
  if (legSetsDone(leg) > 0) return 'hasSets';
  return null;
}

/** La raison du refus, en clair — `null` si le retrait est possible. Source unique de l'écran
 *  et de l'erreur levée par `removeComboLeg`. */
export function comboLegRemoveReason(c: ComboChallenge, exerciseId: string): string | null {
  const block = comboLegRemoveBlocker(c, exerciseId);
  if (!block) return null;
  if (block === 'notActive') return 'Le défi n’est plus en cours.';
  if (block === 'noLeg') return 'Exo introuvable dans le défi.';
  if (block === 'notGroup') return 'En mode « par exercice », chaque exo porte son objectif.';
  if (block === 'lastInGroup')
    return 'Impossible de le retirer : c’est le seul exercice de son groupe, dont l’objectif ne pourrait plus être atteint.';
  const leg = c.legs.find((l) => l.exercise_id === exerciseId)!;
  const n = legSetsDone(leg);
  // Chaque série se touche dans la fenêtre de l'exo (groupe bouclé compris) : c'est là qu'on la retire.
  return n > 1
    ? `Pour le retirer, enlève d’abord ses ${n} séries (touche-les ci-dessus).`
    : 'Pour le retirer, enlève d’abord sa série (touche-la ci-dessus).';
}

/** Le menu sans cet exo. Pur (ne modifie pas `c`) ; lève avec la raison si c'est refusé. */
export function removeComboLeg(c: ComboChallenge, exerciseId: string): ComboLeg[] {
  const reason = comboLegRemoveReason(c, exerciseId);
  if (reason) throw new Error(reason);
  return c.legs.filter((l) => l.exercise_id !== exerciseId);
}

// ── ➕ AJOUTER UN EXO AU MENU (mode « par groupe ») ───────────────────────────────────
// Le pendant du retrait : le menu d'un groupe s'enrichit en cours de défi (signalé : « j'ai mis les
// pompes, je veux rajouter les pompes pieds surélevés »). L'objectif est celui du GROUPE : il ne
// bouge pas, et l'exo neuf n'a ni cible ni série.

/** Le menu avec cet exo dans le groupe `slot`. Pur (ne modifie pas `c`) ; lève si c'est refusé. */
export function addComboLeg(c: ComboChallenge, slot: string, e: ComboNewExercise): ComboLeg[] {
  if (c.status !== 'active') throw new Error('Le défi n’est plus en cours.');
  if (comboMode(c) !== 'group' || !c.config?.groups?.some((g) => g.slot === slot))
    throw new Error('Ce groupe ne fait pas partie du défi.');
  if (c.legs.some((l) => l.exercise_id === e.exercise_id))
    throw new Error('Cet exercice est déjà dans ton défi.');
  const leg: ComboLeg = {
    slot,
    exercise_id: e.exercise_id,
    exercise_name: e.exercise_name,
    muscle_primary: e.muscle_primary ?? null,
    rep_weight: e.rep_weight,
    target: 0,
    count_mode: 'sets',
    ...(e.time ? { hold: true } : {}),
    weight_kg: null,
    assistable: e.assistable,
    rep_min: e.rep_min,
    rep_max: e.rep_max,
    sets: [],
  };
  return [...c.legs, leg];
}
