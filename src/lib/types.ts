// types.ts — alignés sur le contrat JSON v1.0
export const SCHEMA_VERSION = '1.0';

export type Level = 'debutant' | 'intermediaire' | 'avance';
export type Objective =
  | 'force'
  | 'hypertrophie'
  | 'endurance'
  | 'remise_en_forme'
  | 'perte_de_gras';
export type Equipment = 'salle_complete' | 'home_gym' | 'halteres' | 'poids_du_corps';
export type Progression = 'double' | 'linear' | 'rir' | 'fixed';
export type Difficulty = 1 | 2 | 3 | 4;

// Matériel détaillé (atomes). Un exercice requiert un ENSEMBLE de ces atomes
// (cf. exercises.equipment_required) ; le poids du corps = ensemble vide.
export type EquipmentItem =
  | 'barbell'
  | 'rack'
  | 'ez_bar'
  | 'trap_bar'
  | 'bench'
  | 'dumbbells'
  | 'kettlebell'
  | 'bands'
  | 'cable'
  | 'machine'
  | 'pullup_bar'
  | 'dip_station'
  | 'ab_wheel'
  // Cardio & combat : aucun exercice de la bibliothèque ne les requiert encore, mais ils
  // voyagent avec le profil jusqu'à l'export IA (coach_request), qui peut s'en servir.
  | 'rower'
  | 'punching_bag'
  // Prépa tennis (exos d'entraînement solo : challenges tennis, prépa physique).
  | 'medicine_ball'
  | 'cones'
  | 'agility_ladder'
  | 'plyo_box';

// Sport pratiqué en parallèle (sert à l'équilibrage du volume musculaire).
export interface SportPractice {
  name: string;
  sessions_per_week: number;
  intensity?: 'faible' | 'moderee' | 'elevee';
}

export interface Profile {
  schema_version: string;
  type: 'profile';
  identity: {
    name: string;
    sex?: 'homme' | 'femme' | 'autre';
    birth_year?: number;
    height_cm?: number;
    weight_kg?: number;
  };
  experience: { level: Level; training_months?: number; known_1rm_kg?: Record<string, number> };
  objective: Objective;
  availability: {
    sessions_per_week: number;
    session_duration_min?: number;
    preferred_days?: string[];
  };
  equipment: Equipment; // résumé grossier (dérivé de available_equipment)
  available_equipment?: EquipmentItem[]; // matériel détaillé réellement dispo
  sports?: SportPractice[]; // pratiques sportives en parallèle
  favorite_exercises?: string[]; // ids d'exos à prioriser si pertinents
  disliked_exercises?: string[]; // ids d'exos « aimés moins » : évités si une alternative existe (pas exclus)
  constraints?: { injuries?: string[]; avoid_exercises?: string[] };
  preferences?: {
    priority_muscles?: string[];
    units?: 'kg' | 'lb';
    tracking_frequency?: 'day' | 'week' | 'month';
    tracking_day?: number; // semaine : 0=dim..6=sam ; mois : 1..28
    tracking_time?: string; // « HH:MM » pour le rappel
    court_equipment?: string[]; // matériel de tennis possédé (panier, machine, mur…)
    vma?: number; // Vitesse Maximale Aérobie (km/h) — base des allures cardio
    hills?: { length_m: number; grade_pct?: number; elevation_m?: number }[]; // côtes dispo (trail)
    /** « Rester fort » : accueil simplifié + programme de renforcement (maison ou jardin). */
    stay_strong?: {
      on: boolean;
      place: 'maison' | 'jardin';
      /** « Que faites-vous déjà ? » Absent : pas encore demandé ; vide : passé. */
      already?: ('marche' | 'dehors' | 'peu')[];
    };
    /** Défi mobilité de la semaine ; `area` absent = tout le corps (jamais de raison enregistrée). */
    mobility?: {
      sport: 'sportif' | 'douceur';
      area?: 'corps' | 'haut' | 'bas';
      started_at: string;
    };
    /** Niveau (1 à 3) choisi par mouvement de mobilité, gardé d'un défi à l'autre. */
    mobility_levels?: Record<string, number>;
  };
}

export interface LevelConfig {
  schema_version: string;
  type: 'level_config';
  derived_from: Level;
  default_progression: Progression;
  effort_signal: 'simple' | 'rir_optional' | 'rir';
  coach_history_depth: number;
  program_mode: 'guided' | 'assisted' | 'free';
  // ⚠️ `overridable` a été RETIRÉ aussi (v0.1202) : il promettait qu'on pourrait écraser
  // n'importe quel champ, et aucun écran ni aucun code ne le permettait. Le niveau décide.
  // ⚠️ `ui_density` et `auto_deload` ont été RETIRÉS du contrat (v0.1099). Ils étaient
  // dérivés, écrits en base, et lus par PERSONNE : un débutant et un avancé voyaient
  // exactement la même interface, et aucune décharge ne se déclenchait d'elle-même. Le
  // contrat promettait donc deux comportements que le code ne tenait pas — et les laisser
  // était le pire des trois choix : soit on branche, soit on retire. Les colonnes JSONB
  // existantes les portent encore, sans effet : `deriveLevelConfig` réécrit `level_config`
  // à chaque sauvegarde de profil, donc elles se nettoient d'elles-mêmes.
  // ⚠️ Pour en rajouter un : `test/levelConfig.test.ts` EXIGE qu'un champ ait un lecteur.
}

export interface ExerciseTarget {
  sets: number;
  reps_min: number; // si unit='time', exprimé en SECONDES
  reps_max: number; // idem
  unit?: 'reps' | 'time'; // défaut 'reps' ; 'time' = gainage & co (secondes)
  load_kg?: number; // charge classique
  load?: 'bodyweight'; // poids du corps
  added_kg?: number; // lest éventuel
  rir_target?: number;
}

// Série prescrite (charge/reps fixées par série) — ex. pyramide importée.
/* Challenges : voir src/lib/challenges.ts (tables challenges/achievements, migr. 0012/0013). */

export interface PrescribedSet {
  reps: number;
  load_kg?: number;
  rest_seconds?: number; // repos propre à cette série (pyramide importée : repos croissant)
}

export interface PlannedExercise {
  id: string; // slug stable
  name: string;
  muscle_primary?: string;
  muscle_secondary?: string[];
  equipment?: string;
  progression: Progression;
  rest_seconds: number;
  target: ExerciseTarget;
  prescription?: PrescribedSet[]; // séries détaillées (sinon dérivées de target)
  alternatives?: string[];
  notes?: string;
  unilateral?: boolean; // travaillé un côté à la fois → « / côté », durée ×2
}

export interface Session {
  schema_version: string;
  type: 'session';
  id: string;
  name: string;
  split?: string;
  objective?: Objective;
  level?: Level;
  // Nature de la séance : musculation (défaut) ou prépa physique. La prépa
  // réutilise tout le moteur muscu (runner/bilan/stats) mais est listée à part.
  discipline?: 'musculation' | 'prepa_physique' | 'crossfit' | 'hyrox' | 'mobilite';
  estimated_duration_min?: number;
  source?: 'app' | 'user' | 'template' | 'ai' | 'engine';
  created_at?: string;
  exercises: PlannedExercise[];
}

export interface PerformedSet {
  set: number;
  load_kg: number;
  reps: number;
  difficulty: Difficulty; // la note 1–4
  rir?: number; // optionnel, niveau avancé
  comment?: string;
}

export interface LoggedExercise {
  id: string;
  name: string;
  swapped_from?: string | null;
  muscle_primary?: string;
  planned: Partial<ExerciseTarget>;
  performed: PerformedSet[];
  exercise_comment?: string;
  unilateral?: boolean;
}

export interface SessionLog {
  schema_version: string;
  type: 'session_log';
  id: string;
  session_id?: string;
  name?: string;
  started_at?: string;
  ended_at?: string;
  duration_min?: number;
  global_difficulty?: Difficulty;
  global_comment?: string;
  readiness?: number; // forme du jour 1–5 (5 = top) — check pré-séance
  /** Séance d'un programme fixe (« rester_fort ») : laquelle, et par mouvement l'étape faite,
   *  le ressenti, la douleur signalée et le passage accepté au cran au-dessus, d'où se déduit
   *  l'étape suivante. Une douleur sans série faite n'a pas de ressenti. */
  program?: {
    id: string;
    /** « E » : la mini-séance d'équilibre du 3ᵉ jour. */
    session: 'A' | 'B' | 'E';
    place?: 'maison' | 'jardin';
    moves: Record<
      string,
      {
        step: number;
        feel?: 'facile' | 'bien' | 'dur';
        pain?: boolean;
        up?: boolean;
        soft?: boolean;
      }
    >;
  };
  // Discipline portée par le log lui-même (log rapide sans séance : crossfit/hyrox/
  // mobilité → comptent dans le Spécifique ; autre_sport → compte dans le GLOBAL/énergie).
  // Absent = musculation.
  discipline?: 'musculation' | 'prepa_physique' | 'crossfit' | 'hyrox' | 'mobilite' | 'autre_sport';
  /** Défi mobilité, un bilan par jour : un élément de `moves` par passage (aucune série,
   *  `exercises` vide). `session` : anciens bilans seulement. `levels` : niveau fait par mouvement.
   *  `run` : dernier envoi ajouté, pour ne pas le compter deux fois. */
  mobility?: {
    sport: string;
    session?: 'A' | 'B';
    area?: 'corps' | 'haut' | 'bas';
    moves: string[];
    levels?: Record<string, number>;
    run?: string;
  };
  exercises: LoggedExercise[];
}

export interface CoachRequest {
  schema_version: string;
  type: 'coach_request';
  profile: Profile;
  history: SessionLog[];
  last_session?: Session;
  instruction: string;
}

// ————————————————————————————————————————————————————————————————
// Drills sportifs sur le court (tennis) — extension additive du contrat (v1.1).
// Domaine distinct de la musculation : on raisonne par coup/figure/partenaire et
// non par muscle/charge. D'où des types dédiés (jamais réutiliser PlannedExercise).
// ————————————————————————————————————————————————————————————————

export type DrillCategory =
  | 'echauffement'
  | 'fond_de_court'
  | 'service_retour'
  | 'volee'
  | 'deplacement'
  | 'jeu'
  | 'retour_au_calme';

export type DrillShot = 'coup_droit' | 'revers' | 'service' | 'volee' | 'smash' | 'mixte';
type DrillPlayers = 'solo' | 'duo' | 'groupe';
type DrillFormatMode = 'reps' | 'time' | 'balls'; // time = secondes

export interface DrillFormat {
  mode: DrillFormatMode;
  value: number; // reps, secondes (time), ou nombre de balles
  sets: number;
}

// Entrée du catalogue global de drills (table `drills`).
/** @public — type du contrat, lu par la table même si aucun écran ne l'importe. */
export interface Drill {
  id: string;
  sport: string; // 'tennis' pour l'instant
  name: string;
  category: DrillCategory;
  shot?: DrillShot | null;
  pattern?: string | null; // diagonale, longue_ligne, croise, decroise, montee_volee…
  partner_required: boolean;
  players: DrillPlayers;
  equipment?: string[]; // raquette, balles, panier, cible, plots, mur, filet
  intensity?: 'faible' | 'moderee' | 'elevee';
  focus?: string[]; // technique, tactique, physique, regularite, puissance
  level?: number; // 1/2/3
  default_format: DrillFormat;
  description?: string;
  instructions?: string[];
  tips?: string;
}

// Drill prescrit dans une séance de court.
export interface PlannedDrill {
  id: string;
  name: string;
  category: DrillCategory;
  shot?: DrillShot | null;
  pattern?: string | null;
  partner_required: boolean;
  format: DrillFormat;
  rest_seconds: number;
  description?: string; // descriptif du drill (repris du catalogue)
  notes?: string; // conseil d'exécution (tips)
}

export interface DrillSession {
  schema_version: string;
  type: 'drill_session';
  id: string;
  name: string;
  sport: string;
  theme?: string; // coup_droit, revers, service, volee, jeu, physique, complet
  with_partner: boolean;
  level?: Level;
  estimated_duration_min?: number;
  source?: 'app' | 'user' | 'ai' | 'engine';
  created_at?: string;
  drills: PlannedDrill[];
}

export interface LoggedDrill {
  id: string;
  name: string;
  done: boolean;
  sets_done?: number;
  elapsed_sec?: number;
  difficulty?: Difficulty; // note de ressenti 1–4
  comment?: string;
}

export interface DrillLog {
  schema_version: string;
  type: 'drill_log';
  id: string;
  drill_session_id?: string;
  name?: string;
  sport: string;
  with_partner: boolean;
  started_at?: string;
  ended_at?: string;
  duration_min?: number;
  global_difficulty?: Difficulty;
  global_comment?: string;
  drills: LoggedDrill[];
}

// ————————————————————————————————————————————————————————————————
// Cardio — course/marche/vélo… (extension additive, v1.2).
// Log global d'une sortie : durée / distance / D+ / D- / ressenti.
// ————————————————————————————————————————————————————————————————

export type CardioActivity =
  | 'marche'
  | 'rando'
  | 'course'
  | 'trail'
  | 'velo'
  | 'velo_appart'
  | 'marche_tapis'
  | 'course_tapis';

// Bilan d'une sortie (saisie manuelle, log global).
export interface CardioLog {
  schema_version: string;
  type: 'cardio_log';
  id: string;
  activity: CardioActivity;
  distance_km?: number;
  duration_min?: number;
  steps?: number; // nombre de pas (marche/rando) — optionnel
  load_kg?: number; // charge portée (veste/sac lesté) → valorise le poids dans l'XP
  elevation_m?: number; // D+ (dénivelé positif)
  descent_m?: number; // D- (dénivelé négatif)
  incline_pct?: number; // pente / inclinaison du tapis en % (le D+ en est dérivé : distance × pente)
  rpe?: Difficulty; // ressenti 1–4
  performed_at?: string;
  comment?: string;
  // Lien vers un défi cardio : la sortie « reflète » un jour de défi (miroir).
  // Sert à dédupliquer (au plus une sortie par défi+jour) — voir cardio store.
  challenge_id?: string;
  challenge_day?: number;
}
