<template>
  <div v-if="plan" class="cdp">
    <!-- 💡 Tuile : le quota du jour en un coup d'œil ; un toucher ouvre la liste détaillée. -->
    <button type="button" class="cdp-tile" data-test="dayplan-open" @click="open = true">
      <span class="cdp-emo" aria-hidden="true">💡</span>
      <span class="cdp-txt">
        <span class="cdp-title font-display">Ma journée</span>
        <span class="cdp-sub">{{ summary }}</span>
      </span>
      <span class="cdp-chev" aria-hidden="true">›</span>
    </button>

    <q-dialog v-model="open" position="bottom">
      <q-card class="cdp-card" data-test="dayplan-sheet">
        <header class="cdp-head">
          <div class="cdp-h font-display">💡 Ma journée</div>
          <div class="cdp-hsub">{{ summary }}</div>
        </header>

        <!-- Deux formats au choix (retenu) : des exos précis, ou le nombre de séries par groupe. -->
        <div class="cdp-views" role="group" aria-label="Format de la liste">
          <button
            type="button"
            :class="{ on: view === 'exos' }"
            :aria-pressed="view === 'exos'"
            data-test="dayplan-view-exos"
            @click="setView('exos')"
          >
            Exercices
          </button>
          <button
            type="button"
            :class="{ on: view === 'groups' }"
            :aria-pressed="view === 'groups'"
            data-test="dayplan-view-groups"
            @click="setView('groups')"
          >
            Par groupe
          </button>
        </div>

        <ul v-if="view === 'groups'" class="cdp-list">
          <li v-for="g in plan.groups" :key="g.slot">
            <button
              type="button"
              class="cdp-row cdp-group"
              :aria-expanded="!!opened[g.slot]"
              :data-test="'dayplan-group-' + g.slot"
              @click="opened[g.slot] = !opened[g.slot]"
            >
              <span aria-hidden="true">{{ g.emoji }}</span>
              <span class="cdp-name">{{ g.label }}</span>
              <span
                class="cdp-n font-display"
                :class="{ ok: g.done >= g.need }"
                :data-test="'dayplan-count-' + g.slot"
                >{{ g.done >= g.need ? '✓' : g.need - g.done }}</span
              >
              <span aria-hidden="true">{{ opened[g.slot] ? '▾' : '▸' }}</span>
            </button>
            <ul v-if="opened[g.slot]" class="cdp-list cdp-sublist">
              <li v-for="leg in legsOf(g.slot)" :key="leg.exercise_id">
                <button
                  type="button"
                  class="cdp-row"
                  :data-test="'dayplan-' + leg.exercise_id"
                  @click="pick(leg)"
                >
                  <span class="cdp-name">
                    {{ leg.exercise_name }}
                    <span v-if="legIsHold(leg)" class="cdp-flag" title="Se fait au chrono">⏱</span>
                  </span>
                  <span class="cdp-plus" aria-hidden="true">＋</span>
                </button>
              </li>
            </ul>
          </li>
        </ul>

        <div v-if="view === 'exos'" class="cdp-pills" role="list" aria-label="Séries restantes par groupe">
          <span
            v-for="g in plan.groups"
            :key="g.slot"
            class="cdp-pill"
            :class="{ done: g.done >= g.need }"
            role="listitem"
          >
            {{ g.emoji }} {{ g.label }} {{ g.done >= g.need ? '✓' : g.need - g.done }}
          </span>
        </div>

        <ul v-if="view === 'exos'" class="cdp-list cdp-todo">
          <li v-for="it in todo" :key="it.leg.exercise_id">
            <button
              type="button"
              class="cdp-row"
              :data-test="'dayplan-' + it.leg.exercise_id"
              @click="pick(it.leg)"
            >
              <span class="cdp-name">
                {{ it.leg.exercise_name }}
                <span v-if="it.demanding" class="cdp-flag" title="Exo exigeant : fais-le en premier"
                  >🛡️</span
                >
                <span v-if="legIsHold(it.leg)" class="cdp-flag" title="Se fait au chrono">⏱</span>
              </span>
              <span class="cdp-n font-display">× {{ it.sets - it.done }}</span>
            </button>
          </li>
        </ul>

        <template v-if="view === 'exos' && finished.length">
          <button
            type="button"
            class="cdp-fold"
            data-test="dayplan-done"
            :aria-expanded="showDone"
            @click="showDone = !showDone"
          >
            <span>✓ Exos bouclés ({{ finished.length }})</span>
            <span aria-hidden="true">{{ showDone ? '▾' : '▸' }}</span>
          </button>
          <ul v-if="showDone" class="cdp-list">
            <li v-for="it in finished" :key="it.leg.exercise_id">
              <button
                type="button"
                class="cdp-row done"
                :data-test="'dayplan-' + it.leg.exercise_id"
                @click="pick(it.leg)"
              >
                <span class="cdp-check" aria-hidden="true">✓</span>
                <span class="cdp-name">{{ it.leg.exercise_name }}</span>
              </button>
            </li>
          </ul>
        </template>

        <p class="cdp-note">
          Un conseil, rien n'est enregistré : touche un exo pour saisir sa série.<template
            v-if="view === 'exos'"
          >
            Les exos exigeants passent en premier, tant que tu es frais.</template
          >
        </p>
        <q-btn flat no-caps class="cdp-close" label="Fermer" @click="open = false" />
      </q-card>
    </q-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { comboDayPlan } from '@/lib/comboDayPlan';
import {
  comboLegBlocked,
  legIsHold,
  legsByGroup,
  type ComboChallenge,
  type ComboLeg,
} from '@/lib/combo';
import { useDemanding } from '@/composables/useDemanding';
import { logicalToday } from '@/lib/challenges';

const props = defineProps<{ combo: ComboChallenge }>();
const emit = defineEmits<{ add: [leg: ComboLeg] }>();

const demanding = useDemanding();
const open = ref(false);
const plan = computed(() => comboDayPlan(props.combo, logicalToday(), demanding.ids.value));

const showDone = ref(false);
const VIEW_KEY = 'muscu:dayplan:view';
const view = ref<'exos' | 'groups'>(readView());
function readView(): 'exos' | 'groups' {
  try {
    return localStorage.getItem(VIEW_KEY) === 'groups' ? 'groups' : 'exos';
  } catch {
    return 'exos';
  }
}
function setView(v: 'exos' | 'groups') {
  view.value = v;
  try {
    localStorage.setItem(VIEW_KEY, v);
  } catch {
    /* stockage indisponible : le format n'est retenu que pour cette visite */
  }
}
/** Groupes ouverts dans la vue « par groupe » (tous repliés au départ). */
const opened = reactive<Record<string, boolean>>({});
const legsOf = (slot: string): ComboLeg[] =>
  legsByGroup(props.combo.legs.filter((l) => l.slot === slot && !comboLegBlocked(props.combo, l)));
const todo = computed(() => plan.value?.items.filter((i) => i.done < i.sets) ?? []);
const finished = computed(() => plan.value?.items.filter((i) => i.done >= i.sets) ?? []);
// Le reste d'abord : c'est la question qu'on se pose en rouvrant la liste.
const summary = computed(() => {
  const p = plan.value;
  if (!p) return '';
  const left = p.remaining ? `Reste ${p.remaining} série${p.remaining > 1 ? 's' : ''}` : 'Journée bouclée ✓';
  if (!p.doneToday) return left;
  return `${left} · ${p.doneToday} faite${p.doneToday > 1 ? 's' : ''} aujourd’hui`;
});

function pick(leg: ComboLeg) {
  open.value = false;
  // La page ouvre la saisie qui convient : répétitions, ou secondes pour une tenue.
  emit('add', leg);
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
.cdp-views {
  display: flex;
  gap: 4px;
  padding: 4px;
  margin-bottom: 10px;
  border: 1px solid var(--line);
  border-radius: 12px;
}
.cdp-views button {
  flex: 1;
  min-height: 44px;
  border: 0;
  border-radius: 9px;
  background: none;
  color: var(--dim);
  font-family: inherit;
  font-weight: 700;
  cursor: pointer;
}
.cdp-views button.on {
  background: var(--accent, #ffd23f);
  color: #15120e;
}
.cdp-sublist {
  margin: 6px 0 4px 14px;
}
.cdp-n.ok {
  color: var(--d1, #7bc86c);
}
.cdp-plus {
  flex: none;
  color: var(--dim);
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
.cdp-fold {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  min-height: 44px;
  margin-top: 8px;
  padding: 0 10px;
  border: 0;
  background: none;
  color: var(--dim);
  font-family: inherit;
  font-size: 13px;
  cursor: pointer;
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
