<template>
  <div v-if="plan" class="cdp">
    <!-- 💡 Tuile : le quota du jour en un coup d'œil ; un toucher ouvre la liste détaillée. -->
    <button type="button" class="cdp-tile" data-test="dayplan-open" @click="open = true">
      <span class="cdp-emo" aria-hidden="true">💡</span>
      <span class="cdp-txt">
        <span class="cdp-title font-display">Ma journée</span>
        <span class="cdp-sub"
          >{{ plan.done }} / {{ plan.total }} séries · {{ plan.items.length }} exos conseillés</span
        >
      </span>
      <span class="cdp-chev" aria-hidden="true">›</span>
    </button>

    <q-dialog v-model="open" position="bottom">
      <q-card class="cdp-card" data-test="dayplan-sheet">
        <header class="cdp-head">
          <div class="cdp-h font-display">💡 Ma journée</div>
          <div class="cdp-hsub">
            {{ plan.total }} séries pour rester dans les temps — {{ plan.done }} {{ plan.done > 1 ? 'faites' : 'faite' }}.
          </div>
        </header>

        <div class="cdp-pills" role="list" aria-label="Séries par groupe">
          <span
            v-for="g in plan.groups"
            :key="g.slot"
            class="cdp-pill"
            :class="{ done: g.done >= g.need }"
            role="listitem"
          >
            {{ g.emoji }} {{ g.label }} {{ g.done }}/{{ g.need }}
          </span>
        </div>

        <ul class="cdp-list">
          <li v-for="it in plan.items" :key="it.leg.exercise_id">
            <button
              type="button"
              class="cdp-row"
              :class="{ done: it.done >= it.sets }"
              :data-test="'dayplan-' + it.leg.exercise_id"
              @click="pick(it.leg)"
            >
              <span class="cdp-check" aria-hidden="true">{{ it.done >= it.sets ? '✓' : '' }}</span>
              <span class="cdp-name">
                {{ it.leg.exercise_name }}
                <span v-if="it.demanding" class="cdp-flag" title="Exo exigeant : fais-le en premier"
                  >🛡️</span
                >
                <span v-if="legIsHold(it.leg)" class="cdp-flag" title="Se fait au chrono">⏱</span>
              </span>
              <span class="cdp-n font-display">{{ it.done }}/{{ it.sets }}</span>
            </button>
          </li>
        </ul>

        <p class="cdp-note">
          Un conseil, rien n'est enregistré : touche un exo pour saisir sa série. Les exos exigeants
          passent en premier, tant que tu es frais.
        </p>
        <q-btn flat no-caps class="cdp-close" label="Fermer" @click="open = false" />
      </q-card>
    </q-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { comboDayPlan } from '@/lib/comboDayPlan';
import { legIsHold, type ComboChallenge, type ComboLeg } from '@/lib/combo';
import { useDemanding } from '@/composables/useDemanding';
import { logicalToday } from '@/lib/challenges';

const props = defineProps<{ combo: ComboChallenge }>();
const emit = defineEmits<{ add: [leg: ComboLeg] }>();

const demanding = useDemanding();
const open = ref(false);
const plan = computed(() => comboDayPlan(props.combo, logicalToday(), demanding.ids.value));

function pick(leg: ComboLeg) {
  open.value = false;
  // Une tenue au chrono se lance depuis son groupe ; les autres ouvrent la saisie d'une série.
  if (!legIsHold(leg)) emit('add', leg);
}
</script>

<style scoped lang="scss">
.cdp {
  margin-bottom: 12px;
}
.cdp-tile {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 56px;
  padding: 8px 14px;
  border-radius: 14px;
  border: 1px solid color-mix(in srgb, var(--accent, #ffd23f) 55%, var(--line));
  background: color-mix(in srgb, var(--accent, #ffd23f) 10%, var(--surface));
  color: var(--text);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}
.cdp-emo {
  font-size: 22px;
}
.cdp-txt {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}
.cdp-title {
  font-size: 18px;
  letter-spacing: 0.02em;
}
.cdp-sub {
  font-size: 12px;
  color: var(--dim);
}
.cdp-chev {
  font-size: 24px;
  color: var(--dim);
}
.cdp-card {
  background: var(--surface);
  color: var(--text);
  width: 100%;
  max-width: 560px;
  max-height: 88vh;
  overflow-y: auto;
  padding: 16px 14px 12px;
  border-radius: 20px 20px 0 0;
}
.cdp-h {
  font-size: 22px;
}
.cdp-hsub {
  font-size: 13px;
  color: var(--dim);
  margin-bottom: 10px;
}
.cdp-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 10px;
}
.cdp-pill {
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--line);
  font-size: 12px;
  background: var(--surface-2);
}
.cdp-pill.done {
  color: var(--d1, #7bc86c);
  border-color: var(--d1, #7bc86c);
}
.cdp-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.cdp-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 48px;
  padding: 6px 10px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}
.cdp-row.done {
  opacity: 0.55;
}
.cdp-check {
  flex: none;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 1px solid var(--line);
  display: grid;
  place-items: center;
  font-size: 14px;
  color: var(--d1, #7bc86c);
}
.cdp-name {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 14px;
  line-height: 1.25;
}
.cdp-flag {
  margin-left: 4px;
}
.cdp-n {
  flex: none;
  font-size: 18px;
  color: var(--accent, #ffd23f);
}
.cdp-note {
  margin: 10px 0 4px;
  font-size: 12px;
  line-height: 1.4;
  color: var(--dim);
}
.cdp-close {
  width: 100%;
  min-height: 44px;
}
</style>
