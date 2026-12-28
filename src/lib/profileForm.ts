// profileForm.ts — modèle de formulaire profil + conversions Profile <-> form.
// Partagé par l'onboarding et l'écran Profil pour éviter toute divergence.
import type { Level, Objective, Equipment, EquipmentItem, SportPractice, Profile } from './types';
import { SCHEMA_VERSION } from './types';

export interface ProfileForm {
  name: string;
  sex: 'homme' | 'femme' | 'autre' | undefined;
  birth_year: number | undefined;
  height_cm: number | undefined;
  weight_kg: number | undefined;
  level: Level;
  training_months: number | undefined;
  objective: Objective;
  sessions_per_week: number;
  session_duration_min: number;
  preferred_days: string[];
  available_equipment: EquipmentItem[];
  sports: SportPractice[];
  favorite_exercises: string[];
  disliked_exercises: string[];
  injuries: string[];
  avoid_exercises: string[];
  priority_muscles: string[];
  units: 'kg' | 'lb';
}

export function emptyProfileForm(): ProfileForm {
  return {
    name: '',
    sex: undefined,
    birth_year: undefined,
    height_cm: undefined,
    weight_kg: undefined,
    level: 'debutant',
    training_months: undefined,
    objective: 'remise_en_forme',
    sessions_per_week: 3,
    session_duration_min: 60,
    preferred_days: [],
    available_equipment: [],
    sports: [],
    favorite_exercises: [],
    disliked_exercises: [],
    injuries: [],
    avoid_exercises: [],
    priority_muscles: [],
    units: 'kg',
  };
}

// Pré-remplit le formulaire depuis un Profile existant (édition).
export function profileToForm(p: Profile): ProfileForm {
  return {
    name: p.identity.name,
    sex: p.identity.sex,
    birth_year: p.identity.birth_year,
    height_cm: p.identity.height_cm,
    weight_kg: p.identity.weight_kg,
    level: p.experience.level,
    training_months: p.experience.training_months,
    objective: p.objective,
    sessions_per_week: p.availability.sessions_per_week,
    session_duration_min: p.availability.session_duration_min ?? 60,
    preferred_days: [...(p.availability.preferred_days ?? [])],
    available_equipment: migrateEquipment(p.available_equipment ?? []),
    sports: (p.sports ?? []).map((s) => ({ ...s })),
    favorite_exercises: [...(p.favorite_exercises ?? [])],
    disliked_exercises: [...(p.disliked_exercises ?? [])],
    injuries: [...(p.constraints?.injuries ?? [])],
    avoid_exercises: [...(p.constraints?.avoid_exercises ?? [])],
    priority_muscles: [...(p.preferences?.priority_muscles ?? [])],
    units: p.preferences?.units ?? 'kg',
  };
}

// Résumé grossier du matériel (rétro-compat avec le champ `equipment`).
function deriveCoarseEquipment(items: EquipmentItem[]): Equipment {
  const has = (x: EquipmentItem) => items.includes(x);
  if (has('machine') && has('cable') && has('barbell')) return 'salle_complete';
  if (has('barbell') || has('trap_bar') || has('machine') || has('cable') || has('rack'))
    return 'home_gym';
  if (has('dumbbells') || has('kettlebell') || has('bands') || has('ez_bar')) return 'halteres';
  return 'poids_du_corps';
}

// Migration des anciens atomes (avant 0003) vers les nouveaux atomes détaillés.
const LEGACY_EQUIPMENT: Record<string, EquipmentItem[]> = {
  barre: ['barbell'],
  halteres: ['dumbbells'],
  machine: ['machine'],
  poulie: ['cable'],
  poids_du_corps: [],
};
// ⚠️ EXHAUSTIF PAR CONSTRUCTION : `migrateEquipment` JETTE tout atome absent d'ici au
// rechargement du profil. Une liste écrite à la main aurait laissé cocher un matériel
// ajouté (rameur, sac de frappe) puis l'aurait perdu en silence ; un `Record` sur le type
// fait échouer la compilation tant qu'un nouvel atome n'y figure pas.
const VALID_EQUIPMENT_SET: Record<EquipmentItem, true> = {
  barbell: true,
  rack: true,
  ez_bar: true,
  trap_bar: true,
  bench: true,
  dumbbells: true,
  kettlebell: true,
  bands: true,
  cable: true,
  machine: true,
  pullup_bar: true,
  dip_station: true,
  ab_wheel: true,
  rower: true,
  punching_bag: true,
  medicine_ball: true,
  cones: true,
  agility_ladder: true,
  plyo_box: true,
};
const VALID_EQUIPMENT = Object.keys(VALID_EQUIPMENT_SET) as EquipmentItem[];

function migrateEquipment(items: readonly string[]): EquipmentItem[] {
  const out = new Set<EquipmentItem>();
  for (const it of items) {
    if ((VALID_EQUIPMENT as string[]).includes(it)) {
      out.add(it as EquipmentItem);
    } else if (LEGACY_EQUIPMENT[it]) {
      for (const m of LEGACY_EQUIPMENT[it]) out.add(m);
    }
  }
  return [...out];
}

/** Année de naissance saisie : vide accepté (facultative), sinon entre 1900 et il y a 10 ans.
 *  Rend le message à afficher, ou null. */
export function birthYearError(value: unknown, year: number): string | null {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 1900 && n <= year - 10 ? null : 'Vérifiez l’année';
}

// Construit l'objet Profile (contrat v1.0) depuis le formulaire.
/** `base` = le profil en place : les réglages que le formulaire ne connaît pas (programme
 *  « Rester fort », suivi, VMA, côtes, matériel de tennis) sont gardés. Sans lui, chaque
 *  enregistrement du profil les effaçait. */
export function formToProfile(form: ProfileForm, base?: Profile | null): Profile {
  const identity: Profile['identity'] = { name: form.name.trim() };
  if (form.sex) identity.sex = form.sex;
  if (form.birth_year) identity.birth_year = form.birth_year;
  if (form.height_cm) identity.height_cm = form.height_cm;
  if (form.weight_kg) identity.weight_kg = form.weight_kg;

  const experience: Profile['experience'] = { level: form.level };
  if (form.training_months != null) experience.training_months = form.training_months;

  const availability: Profile['availability'] = { sessions_per_week: form.sessions_per_week };
  if (form.session_duration_min) availability.session_duration_min = form.session_duration_min;
  if (form.preferred_days.length) availability.preferred_days = [...form.preferred_days];

  const kept = { ...base?.preferences };
  delete kept.units;
  delete kept.priority_muscles;
  const preferences: NonNullable<Profile['preferences']> = { ...kept, units: form.units };
  if (form.priority_muscles.length) preferences.priority_muscles = [...form.priority_muscles];

  const profile: Profile = {
    schema_version: SCHEMA_VERSION,
    type: 'profile',
    identity,
    experience,
    objective: form.objective,
    availability,
    equipment: deriveCoarseEquipment(form.available_equipment),
    preferences,
  };

  if (form.available_equipment.length) profile.available_equipment = [...form.available_equipment];
  if (form.sports.length) profile.sports = form.sports.map((s) => ({ ...s }));
  if (form.favorite_exercises.length) profile.favorite_exercises = [...form.favorite_exercises];
  if (form.disliked_exercises.length) profile.disliked_exercises = [...form.disliked_exercises];

  const constraints: NonNullable<Profile['constraints']> = {};
  if (form.injuries.length) constraints.injuries = [...form.injuries];
  if (form.avoid_exercises.length) constraints.avoid_exercises = [...form.avoid_exercises];
  if (Object.keys(constraints).length) profile.constraints = constraints;

  return profile;
}
