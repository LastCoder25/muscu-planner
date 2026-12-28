// La marche, vue de « Rester fort » : saisir, voir la semaine, effacer une erreur.
import { computed, ref } from 'vue';
import { buildWalk, walkWeek, type WalkForm } from '@/lib/stayStrongWalk';
import { within } from '@/lib/within';
import { useAuthStore } from '@/stores/auth';
import { useCardioStore } from '@/stores/cardio';

const blank = (): WalkForm => ({
  id: crypto.randomUUID(),
  activity: 'marche',
  minutes: 30,
  km: '',
  climb: '',
  ago: 0,
});

export function useStayStrongWalk() {
  const auth = useAuthStore();
  const cardio = useCardioStore();

  /** La saisie en cours ; null : fermée. */
  const form = ref<WalkForm | null>(null);
  const more = ref(false);
  const busy = ref(false);
  const error = ref('');
  /** Les sorties n'ont pas pu être relues : le total affiché serait faux. */
  const unread = ref(false);
  /** La sortie qu'on demande à effacer. */
  const removing = ref<string | null>(null);
  const listOpen = ref(false);
  const saved = ref(false);
  const week = computed(() =>
    walkWeek(
      cardio.logs.map((r) => r.payload),
      new Date(),
    ),
  );

  async function load() {
    try {
      await cardio.fetchLogs();
      unread.value = false;
    } catch {
      unread.value = true;
    }
  }
  function open() {
    error.value = '';
    more.value = false;
    saved.value = false;
    form.value = blank();
  }
  function close() {
    form.value = null;
  }
  async function save() {
    const f = form.value;
    const userId = auth.user?.id;
    if (!f || !userId || busy.value) return;
    const log = buildWalk(f, new Date());
    if (!log) {
      error.value = 'Un nombre ne se comprend pas. Écrivez par exemple 4,5 ou laissez vide.';
      return;
    }
    busy.value = true;
    error.value = '';
    try {
      try {
        await within(cardio.addLog(userId, log));
      } catch (e) {
        // Déjà enregistrée au premier essai, dont la réponse s'est perdue.
        if ((e as { code?: string }).code !== '23505') throw e;
        await load();
      }
      saved.value = true;
      close();
    } catch {
      error.value = 'La marche n’est pas enregistrée. Vérifiez la connexion, puis réessayez.';
    } finally {
      busy.value = false;
    }
  }
  async function remove() {
    const id = removing.value;
    if (!id || busy.value) return;
    busy.value = true;
    error.value = '';
    try {
      await within(cardio.remove(id));
      removing.value = null;
      saved.value = false;
    } catch {
      error.value = 'Pas effacée. Vérifiez la connexion, puis réessayez.';
    } finally {
      busy.value = false;
    }
  }

  return {
    form,
    more,
    busy,
    error,
    unread,
    removing,
    listOpen,
    saved,
    week,
    load,
    open,
    close,
    save,
    remove,
  };
}
