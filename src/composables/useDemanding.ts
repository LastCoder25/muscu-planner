import { ref, watch } from 'vue';
import { supabase } from '@/lib/supabase';

// 🛡️ EXOS EXIGEANTS : ceux du catalogue qui portent le tag `exigeant` (soulevé de terre et variantes,
// rowing barre, squat chargé) — leur id est lu une fois — et le réglage du joueur « me le rappeler »
// (allumé par défaut, retenu sur l'appareil). Module : une seule copie pour toute l'app.
const KEY = 'muscu:demanding:reminder';
function readEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
}
const enabled = ref(readEnabled());
watch(enabled, (v) => {
  try {
    localStorage.setItem(KEY, v ? '1' : '0');
  } catch {
    /* stockage indisponible : le réglage ne survit pas */
  }
});

const ids = ref<Set<string>>(new Set());
let loading: Promise<void> | null = null;
function load(): Promise<void> {
  loading ??= (async () => {
    const { data, error } = await supabase.from('exercises').select('id').contains('tags', ['exigeant']);
    if (!error && data) ids.value = new Set((data as { id: string }[]).map((r) => r.id));
  })().catch(() => {
    loading = null; // réseau absent : on réessaiera à la prochaine ouverture
  });
  return loading;
}

/** `enabled` : le rappel est voulu ; `ids` : les exos exigeants (chargés au premier appel). */
export function useDemanding() {
  void load();
  return { enabled, ids };
}
