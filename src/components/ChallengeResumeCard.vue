<template>
  <!-- ⌛ Un défi arrivé à terme sans son total : il est clos, on propose de continuer. -->
  <div class="rs" data-test="resume-card">
    <div class="rs-title">
      ⌛ <template v-if="named">{{ ch.exercise_name }} · </template>arrivé à terme
      <span class="rs-pct">{{ pct }} %</span>
    </div>
    <template v-if="open">
      <div class="rs-hint">
        Clôturé. Tu veux le continuer encore un peu, à partir d’aujourd’hui ?
      </div>
      <div class="rs-row">
        <button
          v-for="d in RESUME_CHOICES"
          :key="d"
          type="button"
          class="rs-go"
          :disabled="busy"
          :data-test="'resume-' + d"
          @click="go(d)"
        >
          +{{ d }} jours
        </button>
        <button type="button" class="rs-no" :disabled="busy" data-test="resume-no" @click="no">
          Laisser clôturé
        </button>
      </div>
    </template>
    <div v-else class="rs-hint">Clôturé : tes reps restent acquises.</div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useQuasar } from 'quasar';
import {
  canResumeChallenge,
  challengeStats,
  logicalToday,
  RESUME_CHOICES,
  type Challenge,
} from '@/lib/challenges';
import { useChallengesStore } from '@/stores/challenges';

const props = defineProps<{ ch: Challenge; named?: boolean }>();
const store = useChallengesStore();
const $q = useQuasar();
const busy = ref(false);

const open = computed(() => canResumeChallenge(props.ch, logicalToday()));
const pct = computed(() => challengeStats(props.ch, logicalToday()).completionPct);

async function run(action: () => Promise<void>, done?: string) {
  busy.value = true;
  try {
    await action();
    if (done) $q.notify({ type: 'positive', message: done });
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : 'Échec.' });
  } finally {
    busy.value = false;
  }
}
const go = (days: number) =>
  run(() => store.resume(props.ch.id, days), `C’est reparti pour ${days} jours 💪`);
const no = () => run(() => store.declineResume(props.ch.id));
</script>

<style scoped lang="scss">
.rs {
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--surface);
  padding: 12px 14px;
  margin-bottom: 12px;
}
.rs-title {
  font-weight: 700;
  overflow-wrap: anywhere;
}
.rs-pct {
  margin-left: 6px;
  padding: 1px 8px;
  border-radius: 999px;
  border: 1px solid var(--line);
  font-size: 12px;
}
.rs-hint {
  margin-top: 4px;
  font-size: 13px;
  color: var(--dim);
}
.rs-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}
.rs-go,
.rs-no {
  min-height: 44px;
  padding: 0 16px;
  border-radius: 12px;
  font-weight: 700;
  cursor: pointer;
}
.rs-go {
  border: 0;
  background: var(--accent);
  color: var(--bg);
}
.rs-no {
  border: 1px solid var(--line);
  background: transparent;
  color: var(--dim);
}
</style>
