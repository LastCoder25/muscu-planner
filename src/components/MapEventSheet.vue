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
  <!-- 🎁 Ce qui vient d'entrer en réserve : les tirages au hasard doivent se voir. -->
  <q-dialog v-model="wonOpen">
    <q-card class="ev ev-won" data-test="ev-won">
      <h2 class="ev-t font-display">🎁 Tu as obtenu</h2>
      <ul class="ev-loot">
        <li v-for="g in won" :key="g.id">
          <span class="ev-emo" aria-hidden="true">{{ g.emoji }}</span>
          <span class="ev-name">{{ g.name }}</span>
          <b>×{{ g.n }}</b>
        </li>
      </ul>
      <button type="button" class="ev-ok" @click="wonOpen = false">Ranger au sac</button>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useQuasar } from 'quasar';
import { poiLabel } from '@/lib/expedition';
import { eventBlocker, type MapEvent } from '@/lib/mapEvents';
import { SUPPLIES, type SupplyId } from '@/lib/supplies';
import { useAuthStore } from '@/stores/auth';
import { useCharacterStore } from '@/stores/character';

const props = defineProps<{ modelValue: boolean; event: MapEvent | null; now: number }>();
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>();
const $q = useQuasar();
const auth = useAuthStore();
const char = useCharacterStore();
const busy = ref(false);
const wonOpen = ref(false);
const won = ref<{ id: string; emoji: string; name: string; n: number }[]>([]);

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
    const out = await char.playMapEvent(userId, e, i);
    if ('refused' in out) $q.notify({ type: 'negative', message: `Impossible : ${out.refused}.` });
    else {
      emit('update:modelValue', false);
      won.value = (Object.entries(out.gained) as [SupplyId, number][]).map(([id, n]) => ({
        id,
        emoji: SUPPLIES[id].emoji,
        name: SUPPLIES[id].name,
        n,
      }));
      if (won.value.length) wonOpen.value = true;
      else $q.notify({ type: 'positive', message: `${e.emoji} ${e.choices[i]!.gain}` });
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
.ev-won {
  max-width: 340px;
}
.ev-loot {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin: 8px 0 12px;
  padding: 0;
  list-style: none;
}
.ev-loot li {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  flex: 1 1 120px;
  padding: 10px 8px;
  border: 1px solid var(--line);
  border-radius: 12px;
  text-align: center;
  font-size: 13px;
  b {
    font-size: 16px;
    color: var(--accent);
  }
}
.ev-emo {
  font-size: 30px;
}
.ev-ok {
  width: 100%;
  min-height: 44px;
  border: 0;
  border-radius: 12px;
  background: var(--accent);
  color: #1a1408;
  font-weight: 700;
  cursor: pointer;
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
