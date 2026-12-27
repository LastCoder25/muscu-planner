<template>
  <q-dialog
    :model-value="modelValue"
    position="bottom"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <q-card class="ev">
      <template v-if="event">
        <h2 class="ev-t font-display">{{ event.emoji }} {{ event.title }}</h2>
        <p class="ev-text">
          {{ event.text }}<template v-if="campName"> ({{ campName }})</template>
        </p>
        <p class="ev-end">Encore {{ hoursLeft }} h</p>
        <button
          v-for="(c, i) in event.choices"
          :key="c.label"
          type="button"
          class="ev-choice"
          :disabled="!!why(i) || busy"
          :data-test="`ev-${i}`"
          @click="choose(i)"
        >
          <b>{{ c.label }}</b>
          <span>{{ c.gain }}</span>
          <span class="ev-cost">{{ c.cost ? `${c.cost} consommables en trop` : 'gratuit' }}</span>
          <span v-if="why(i)" class="ev-why">{{ why(i) }}</span>
        </button>
      </template>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useQuasar } from 'quasar';
import { poiLabel } from '@/lib/expedition';
import { eventBlocker, type MapEvent } from '@/lib/mapEvents';
import { useAuthStore } from '@/stores/auth';
import { useCharacterStore } from '@/stores/character';

const props = defineProps<{ modelValue: boolean; event: MapEvent | null; now: number }>();
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>();
const $q = useQuasar();
const auth = useAuthStore();
const char = useCharacterStore();
const busy = ref(false);

const hoursLeft = computed(() =>
  props.event ? Math.max(1, Math.ceil((props.event.endsAt - props.now) / 3600_000)) : 0,
);
const campName = computed(() => {
  const p = char.row?.expedition_map?.pois.find((x) => x.id === props.event?.target);
  return p ? poiLabel(p) : '';
});
const why = (i: number) =>
  props.event ? eventBlocker(props.event.choices[i]!, char.row?.supplies ?? {}) : null;

async function choose(i: number) {
  const userId = auth.user?.id;
  const e = props.event;
  if (!userId || !e || busy.value) return;
  busy.value = true;
  try {
    const refused = await char.playMapEvent(userId, e.slot, i);
    if (refused) $q.notify({ type: 'negative', message: `Impossible : ${refused}.` });
    else {
      emit('update:modelValue', false);
      $q.notify({ type: 'positive', message: `${e.emoji} ${e.choices[i]!.gain}` });
    }
  } catch {
    $q.notify({ type: 'negative', message: 'Rien n’a été enregistré. Réessaie.' });
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped lang="scss">
.ev {
  width: 100%;
  max-width: 560px;
  padding: 16px;
  background: var(--surface);
  color: var(--text);
}
.ev-t {
  margin: 0 0 6px;
  font-size: 21px;
  line-height: 1.25;
}
.ev-text {
  margin: 0 0 4px;
  font-size: 14px;
}
.ev-end {
  margin: 0 0 12px;
  font-size: 12px;
  color: var(--dim);
}
.ev-choice {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  min-height: 44px;
  margin-bottom: 8px;
  padding: 10px 12px;
  border: 1px solid var(--accent);
  border-radius: 12px;
  background: transparent;
  color: var(--text);
  text-align: left;
  font-size: 13px;
  cursor: pointer;
  b {
    font-size: 15px;
    color: var(--accent);
  }
  &:disabled {
    border-color: var(--line);
    cursor: default;
    b {
      color: var(--dim);
    }
  }
}
.ev-cost {
  color: var(--dim);
}
.ev-why {
  color: var(--d4);
}
</style>
