// Store profile — la ligne `profiles` de l'utilisateur courant.
// payload = objet Profile complet (contrat v1.0) ; level_config dérivé.
import { defineStore, acceptHMRUpdate } from 'pinia';
import { ref, computed, toRaw } from 'vue';
import type { Profile, LevelConfig } from '@/lib/types';
import { deriveLevelConfig } from '@/lib/levelConfig';
import { supabase } from '@/lib/supabase';

export const useProfileStore = defineStore('profile', () => {
  const profile = ref<Profile | null>(null);
  const levelConfig = ref<LevelConfig | null>(null);
  const loaded = ref(false);
  /** Poids du joueur (kg) : la charge des exos au poids du corps dans l'XP du Défi 360. */
  const bodyKg = computed(() => profile.value?.identity?.weight_kg ?? null);

  async function fetch(userId: string) {
    const { data, error } = await supabase
      .from('profiles')
      .select('payload, level_config')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    profile.value = (data?.payload as Profile) ?? null;
    levelConfig.value = (data?.level_config as LevelConfig) ?? null;
    loaded.value = true;
    return profile.value;
  }

  // Écrit la ligne profiles : payload complet + colonnes extraites + level_config.
  async function save(userId: string, p: Profile) {
    const cfg = deriveLevelConfig(p.experience.level);
    const row = {
      user_id: userId,
      level: p.experience.level,
      objective: p.objective,
      sessions_per_week: p.availability.sessions_per_week,
      units: p.preferences?.units ?? 'kg',
      payload: p,
      level_config: cfg,
    };
    const { error } = await supabase.from('profiles').insert(row);
    if (error) throw error;
    profile.value = p;
    levelConfig.value = cfg;
    loaded.value = true;
  }

  // Met à jour la ligne profiles existante (édition depuis l'écran Profil).
  async function update(userId: string, p: Profile) {
    const cfg = deriveLevelConfig(p.experience.level);
    const row = {
      level: p.experience.level,
      objective: p.objective,
      sessions_per_week: p.availability.sessions_per_week,
      units: p.preferences?.units ?? 'kg',
      payload: p,
      level_config: cfg,
    };
    const { error } = await supabase.from('profiles').update(row).eq('user_id', userId);
    if (error) throw error;
    profile.value = p;
    levelConfig.value = cfg;
    loaded.value = true;
  }

  /** Active, coupe ou règle « Rester fort » sans toucher au reste du profil. */
  async function setStayStrong(
    userId: string,
    value: NonNullable<NonNullable<Profile['preferences']>['stay_strong']>,
  ) {
    if (!profile.value) return;
    const before = profile.value;
    const next: Profile = {
      ...before,
      preferences: {
        ...before.preferences,
        // Fusion : changer de lieu ou quitter ne doit pas effacer « ce que je fais déjà ».
        stay_strong: { ...before.preferences?.stay_strong, ...value },
      },
    };
    // L'écran change tout de suite : attendre la base laissait « Je commence » sans effet
    // pendant plusieurs secondes. Un refus remet le profil d'avant.
    profile.value = next;
    try {
      await update(userId, next);
    } catch (e) {
      if (toRaw(profile.value) === next) profile.value = before;
      throw e;
    }
  }

  async function setMobility(
    userId: string,
    value: NonNullable<Profile['preferences']>['mobility'],
  ) {
    if (!profile.value) return;
    const preferences = { ...profile.value.preferences };
    if (value) preferences.mobility = value;
    else delete preferences.mobility;
    await update(userId, { ...profile.value, preferences });
  }

  /** Les écritures de niveau passent une par une : chacune part du profil que la précédente
   *  a écrit, sinon deux « J'y arrive » de suite s'effaceraient l'un l'autre. */
  let levelWrites: Promise<unknown> = Promise.resolve();
  function setMobilityLevel(userId: string, key: string, level: number): Promise<void> {
    const write = levelWrites.then(async () => {
      if (!profile.value) return;
      const mobility_levels = { ...profile.value.preferences?.mobility_levels, [key]: level };
      await update(userId, {
        ...profile.value,
        preferences: { ...profile.value.preferences, mobility_levels },
      });
    });
    levelWrites = write.catch(() => {});
    return write;
  }

  function reset() {
    profile.value = null;
    levelConfig.value = null;
    loaded.value = false;
  }

  return {
    profile,
    levelConfig,
    loaded,
    bodyKg,
    fetch,
    save,
    update,
    setStayStrong,
    setMobility,
    setMobilityLevel,
    reset,
  };
});

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useProfileStore, import.meta.hot));
}
