// Store logs — bilans de séance (`session_logs`).
import { defineStore, acceptHMRUpdate } from 'pinia';
import { computed, ref } from 'vue';
import { countsAsActivity } from '@/lib/countedLog';
import type { SessionLog } from '@/lib/types';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/auth';

export interface LogRow {
  id: string;
  name: string | null;
  performed_at: string;
  payload: SessionLog;
}

export const useLogsStore = defineStore('logs', () => {
  const recent = ref<LogRow[]>([]);
  const every = ref<LogRow[]>([]); // tous les bilans, douleurs seules comprises
  const counted = (rows: LogRow[]) => rows.filter((r) => countsAsActivity(r.payload));
  /** Les séances qui comptent (XP, niveau d’athlète, listes) : la seule vue à lire. */
  const all = computed({
    get: () => counted(every.value),
    set: (rows: LogRow[]) => (every.value = rows),
  });
  const allLoaded = ref(false);
  let allPromise: Promise<LogRow[]> | null = null;

  // Tous les bilans de l'utilisateur (RLS own). Chargé à la demande, mis en cache
  // + dédup des appels concurrents (deux composables l'appellent au démarrage).
  async function fetchAll(force = false) {
    if (allLoaded.value && !force) return all.value;
    if (allPromise && !force) return allPromise;
    allPromise = (async () => {
      const { data, error } = await supabase
        .from('session_logs')
        .select('id, name, performed_at, payload')
        .order('performed_at', { ascending: false });
      if (error) throw error;
      every.value = data ?? [];
      allLoaded.value = true;
      return all.value;
    })();
    try {
      return await allPromise;
    } finally {
      allPromise = null;
    }
  }

  async function insert(userId: string, log: SessionLog) {
    const { error } = await supabase.from('session_logs').insert({
      id: log.id,
      user_id: userId,
      session_id: log.session_id ?? null,
      name: log.name ?? null,
      // La date du bilan, pas celle de l'envoi (séance de la veille enregistrée le lendemain).
      ...(log.ended_at ? { performed_at: log.ended_at } : {}),
      duration_min: log.duration_min ?? null,
      global_difficulty: log.global_difficulty ?? null,
      payload: log,
    });
    if (error) throw error;
    // Cache tenu à jour → le niveau d'athlète (XP) réagit + montée de niveau détectée.
    const row: LogRow = {
      id: log.id,
      name: log.name ?? null,
      performed_at: log.ended_at ?? new Date().toISOString(),
      payload: log,
    };
    if (allLoaded.value) every.value = [row, ...every.value];
  }

  /** Complète un bilan déjà enregistré (défi mobilité : un bilan par jour). RLS : own. */
  async function update(userId: string, log: SessionLog) {
    const { data, error } = await supabase
      .from('session_logs')
      .update({ duration_min: log.duration_min ?? null, payload: log })
      .eq('id', log.id)
      .eq('user_id', userId)
      .select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('Bilan introuvable');
    every.value = every.value.map((r) => (r.id === log.id ? { ...r, payload: log } : r));
  }

  async function fetchRecent(limit = 12) {
    const { data, error } = await supabase
      .from('session_logs')
      .select('id, name, performed_at, payload')
      .order('performed_at', { ascending: false })
      .limit(limit);
    if (error) throw error;
    recent.value = counted(data ?? []);
    return recent.value;
  }

  // Un bilan par son id (écran Bilan).
  async function fetchById(id: string): Promise<SessionLog | null> {
    const { data, error } = await supabase
      .from('session_logs')
      .select('payload')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return (data?.payload as SessionLog) ?? null;
  }

  // Les `depth` derniers bilans (depth = level_config.coach_history_depth)
  // → paramètre `history` du moteur et de coach.buildCoachRequest.
  async function fetchHistory(depth: number): Promise<SessionLog[]> {
    const { data, error } = await supabase
      .from('session_logs')
      .select('payload')
      .order('performed_at', { ascending: false })
      .limit(Math.max(1, depth));
    if (error) throw error;
    return ((data ?? []) as { payload: SessionLog }[])
      .map((r) => r.payload)
      .filter(countsAsActivity);
  }

  // Supprime un bilan (séance passée). RLS : own.
  async function remove(id: string) {
    const userId = useAuthStore().user?.id;
    if (!userId) throw new Error('Session expirée');
    const { error } = await supabase
      .from('session_logs')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);
    if (error) throw error;
    recent.value = recent.value.filter((r) => r.id !== id);
    // Le cache complet aussi : c'est lui que lit l'XP (`useProgress`), qui ne recharge plus
    // à chaque écran (2026-10-14).
    every.value = every.value.filter((r) => r.id !== id);
  }

  return {
    recent,
    all,
    every,
    allLoaded,
    insert,
    update,
    fetchRecent,
    fetchAll,
    fetchById,
    fetchHistory,
    remove,
  };
});

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useLogsStore, import.meta.hot));
}
