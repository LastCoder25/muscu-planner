<template>
  <component :is="embedded ? 'div' : 'q-page'" class="hist-page" :class="{ embedded }">
    <h1 class="p-title font-display">Historique</h1>

    <div v-if="loading" class="column items-center q-mt-xl">
      <q-spinner color="primary" size="32px" />
    </div>

    <template v-else>
      <div v-if="rows.length === 0" class="empty">Aucune séance enregistrée pour l'instant.</div>

      <div v-for="r in rows" :key="r.id" class="log-card" @click="open(r.id)">
        <div class="row items-center justify-between no-wrap">
          <div class="min-w-0">
            <div class="log-name">{{ title(r) }}</div>
            <div class="log-meta">
              <span class="lm-chip">📅 {{ fmtDate(r.performed_at) }}</span>
              <span class="lm-chip">🏋️ {{ volume(r) }} kg</span>
              <span
                v-if="r.payload.global_difficulty"
                class="lm-chip lm-note"
                :class="'d' + r.payload.global_difficulty"
                >note {{ r.payload.global_difficulty }}/4</span
              >
            </div>
          </div>
          <div class="row items-center no-wrap" style="gap: 2px">
            <q-btn
              flat
              round
              dense
              class="hit44"
              icon="delete_outline"
              color="negative"
              aria-label="Supprimer"
              @click.stop="confirmDelete(r)"
            />
            <q-icon name="chevron_right" color="grey-6" size="20px" />
          </div>
        </div>
      </div>
    </template>
  </component>
</template>

<script setup lang="ts">
defineProps<{ embedded?: boolean }>();
import { ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useQuasar } from 'quasar';
import { useLogsStore, type LogRow } from '@/stores/logs';
import { logTonnage } from '@/lib/loadedHold';

const router = useRouter();
const $q = useQuasar();
const logs = useLogsStore();

const loading = ref(true);
const rows = ref<LogRow[]>([]);

/** Un titre qui distingue deux séances : le nom, sinon le nombre d'exercices. */
function title(r: LogRow): string {
  if (r.payload.name) return r.payload.name;
  const n = r.payload.exercises?.length ?? 0;
  return n ? `Séance · ${n} exo${n > 1 ? 's' : ''}` : 'Séance';
}
function volume(r: LogRow): number {
  return logTonnage(r.payload);
}
function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
async function open(id: string) {
  await router.push(`/bilan/${id}?h=1`);
}

function confirmDelete(r: LogRow) {
  $q.dialog({
    title: 'Supprimer la séance',
    message: `« ${r.payload.name || 'Séance'} » du ${fmtDate(r.performed_at)} sera supprimée définitivement.`,
    cancel: { label: 'Annuler', flat: true },
    ok: { label: 'Supprimer', color: 'negative' },
  }).onOk(() => {
    $q.loading.show({ message: 'Suppression…' });
    logs
      .remove(r.id)
      .then(() => {
        rows.value = rows.value.filter((x) => x.id !== r.id);
        $q.notify({ type: 'positive', message: 'Séance supprimée.' });
      })
      .catch((e: unknown) =>
        $q.notify({ type: 'negative', message: e instanceof Error ? e.message : 'Échec.' }),
      )
      .finally(() => $q.loading.hide());
  });
}

onMounted(async () => {
  try {
    rows.value = await logs.fetchRecent(50);
  } catch (e) {
    $q.notify({
      type: 'negative',
      message: e instanceof Error ? e.message : 'Chargement impossible.',
    });
  } finally {
    loading.value = false;
  }
});
</script>

<style scoped lang="scss">
.hist-page {
  background: var(--bg);
  min-height: 100vh;
  padding: 20px 16px 32px;
}
.hist-page.embedded {
  min-height: 0;
}
.p-title {
  font-size: 28px;
  font-weight: 700;
  color: var(--text);
  margin: 4px 0 20px;
}
.empty {
  color: var(--dim);
  padding: 24px 0;
}
.min-w-0 {
  min-width: 0;
}
.log-card {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 16px;
  margin-bottom: 10px;
  cursor: pointer;
}
.log-card:active {
  border-color: var(--accent);
}
.log-name {
  font-weight: 600;
  font-size: 16px;
  color: var(--text);
}
.log-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
}
.lm-chip {
  padding: 2px 9px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--text) 5%, transparent);
  color: var(--dim);
  font-size: 12px;
  font-weight: 600;
}
.lm-note.d1 {
  color: var(--d1);
  border-color: var(--d1);
}
.lm-note.d2 {
  color: var(--d2);
  border-color: var(--d2);
}
.lm-note.d3 {
  color: var(--d3);
  border-color: var(--d3);
}
.lm-note.d4 {
  color: var(--d4);
  border-color: var(--d4);
}
</style>
