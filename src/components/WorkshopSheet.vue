<template>
  <q-dialog
    :model-value="modelValue"
    position="bottom"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <q-card class="ws">
      <h2 class="ws-t font-display">⚒️ Atelier de campagne</h2>
      <p class="ws-sub">
        ⚡ {{ energy.toLocaleString('fr-FR') }} d’énergie. Les consommables rendus sont pris dans
        tes plus gros stocks (on t’en laisse {{ WORKSHOP_KEEP }} de chaque).
      </p>
      <div v-for="r in recipes" :key="r.id" class="ws-row" :data-test="`ws-${r.id}`">
        <span class="ws-emo" aria-hidden="true">{{ r.def.emoji }}</span>
        <span class="ws-main">
          <b>{{ r.def.name }} · {{ r.stock }} en stock</b>
          <span>{{ r.def.what }}</span>
          <span class="ws-cost"
            >⚡ {{ r.energy.toLocaleString('fr-FR') }} + {{ r.surplus }} consommables</span
          >
          <span v-if="r.why" class="ws-why">{{ r.why }}</span>
        </span>
        <button type="button" class="ws-btn" :disabled="!!r.why || busy" @click="make(r.id)">
          Fabriquer
        </button>
      </div>
      <template v-if="embers.length">
        <h3 class="ws-h">🕯️ Camps éteints · 🧂 {{ salt }} en stock</h3>
        <div v-for="e in embers" :key="e.id" class="ws-row">
          <span class="ws-emo" aria-hidden="true">{{ e.emoji }}</span>
          <span class="ws-main">
            <b>{{ e.name }}</b>
            <span>{{ emberText(e, now) }}</span>
          </span>
          <button
            type="button"
            class="ws-btn"
            :disabled="!!e.why || !salt || busy"
            :data-test="`ws-salt-${e.id}`"
            @click="pour(e.id)"
          >
            {{ e.salted ? 'Salé' : 'Saler' }}
          </button>
        </div>
      </template>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useQuasar } from 'quasar';
import { emberStatus, emberText, saltBlocker } from '@/lib/islandConquest';
import { SUPPLIES, type SupplyId } from '@/lib/supplies';
import { craftBlocker, RECIPES, WORKSHOP_KEEP } from '@/lib/workshop';
import { useAuthStore } from '@/stores/auth';
import { useCharacterStore } from '@/stores/character';

const props = defineProps<{ modelValue: boolean; energy: number; now: number }>();
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>();
const $q = useQuasar();
const auth = useAuthStore();
const char = useCharacterStore();
const busy = ref(false);

const stock = computed(() => char.row?.supplies ?? {});
const salt = computed(() => stock.value.sel ?? 0);
const recipes = computed(() =>
  RECIPES.map((r) => ({
    ...r,
    def: SUPPLIES[r.id],
    stock: stock.value[r.id] ?? 0,
    why: craftBlocker(r, stock.value, props.energy),
  })),
);
const embers = computed(() =>
  emberStatus(char.row?.expedition_map).map((e) => ({
    ...e,
    why: saltBlocker(char.row?.expedition_map, e.id),
  })),
);

async function run(action: (userId: string) => Promise<string | null>) {
  const userId = auth.user?.id;
  if (!userId || busy.value) return;
  busy.value = true;
  try {
    const refused = await action(userId);
    if (refused) $q.notify({ type: 'negative', message: `Impossible : ${refused}.` });
  } catch {
    $q.notify({ type: 'negative', message: 'Rien n’a été enregistré. Réessaie.' });
  } finally {
    busy.value = false;
  }
}
const make = (id: SupplyId) => run((u) => char.craftSupply(u, id, props.energy));
const pour = (id: string) => run((u) => char.saltCamp(u, id));
</script>

<style scoped lang="scss">
.ws {
  width: 100%;
  max-width: 560px;
  padding: 16px;
  background: var(--surface);
  color: var(--text);
}
.ws-t {
  margin: 0 0 4px;
  font-size: 21px;
  line-height: 1.2;
}
.ws-h {
  margin: 16px 0 6px;
  font-size: 15px;
  line-height: 1.2;
}
.ws-sub {
  margin: 0 0 10px;
  font-size: 12.5px;
  color: var(--dim);
}
.ws-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 0;
  border-top: 1px solid var(--line);
}
.ws-emo {
  flex: none;
  font-size: 26px;
}
.ws-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  font-size: 12.5px;
  color: var(--dim);
  b {
    font-size: 13.5px;
    color: var(--text);
  }
}
.ws-cost {
  color: var(--accent);
}
.ws-why {
  color: var(--d4);
}
.ws-btn {
  flex: none;
  min-width: 88px;
  min-height: 44px;
  border: 0;
  border-radius: 10px;
  background: var(--accent);
  color: #15120e;
  font-weight: 700;
  cursor: pointer;
  &:disabled {
    background: var(--surface-2);
    color: var(--dim);
    cursor: default;
  }
}
</style>
