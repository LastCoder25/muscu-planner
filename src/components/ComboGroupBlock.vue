<template>
  <!-- 🧩 Défi 360 « PAR GROUPE » : un bloc par groupe musculaire, sa jauge « 8 / 12 séries », et
       dessous les exos au menu avec LEUR nombre de séries faites — jamais « 3/0 », un exo n'a pas
       d'objectif propre : on répartit les séries du groupe comme on veut. Partagé par l'onglet 🎯
       et la fiche du défi. Le mode « par exercice » ne passe pas par ici (il reste tel quel). -->
  <div class="cgb">
    <p v-if="objective" class="cgb-objective" data-test="objective">
      <span aria-hidden="true">{{ objective.emoji }}</span> Objectif : <b>{{ objective.label }}</b>
    </p>
    <section
      v-for="g in rows"
      :key="g.key"
      class="cgb-group"
      :class="{ done: g.complete, closed: !isOpen(g) }"
      :style="{ '--mc': g.color }"
      :data-test="'group-' + g.key"
    >
      <!-- Tous repliés par défaut (demandé) : un toucher ouvre le groupe. Bouclé : grisé. -->
      <button
        type="button"
        class="cgb-head"
        :aria-expanded="isOpen(g)"
        :aria-controls="'cgb-body-' + g.key"
        :data-test="'toggle-' + g.key"
        @click="toggle(g)"
      >
        <span class="cgb-emo">{{ g.emoji }}</span>
        <span class="cgb-name font-display">{{ g.label }}</span>
        <!-- Ce que ce groupe doit encore AUJOURD'HUI (même calcul que « Ma journée »). -->
        <span
          v-if="today[g.key] !== undefined"
          class="cgb-today"
          :class="{ ok: !today[g.key] }"
          :data-test="'today-' + g.key"
          >{{ today[g.key] ? today[g.key] + ' auj.' : '✓ jour' }}</span
        >
        <span class="cgb-count" :data-test="'count-' + g.key"
          >{{ g.done }} / {{ g.target }} séries<template v-if="g.complete"> ✓</template></span
        >
        <span class="cgb-chev" :class="{ open: isOpen(g) }" aria-hidden="true">▾</span>
      </button>
      <div
        class="cgb-bar"
        role="progressbar"
        :aria-valuenow="g.done"
        :aria-valuemin="0"
        :aria-valuemax="g.target"
        :aria-label="`${g.label} : ${g.done} séries sur ${g.target}`"
      >
        <i :style="{ width: g.pct + '%' }" />
      </div>
      <ComboGroupBalance v-if="g.balance && isOpen(g)" :balance="g.balance" of="sets" />
      <ul v-show="isOpen(g)" :id="'cgb-body-' + g.key" class="cgb-legs">
        <li v-for="l in g.legs" :key="l.exercise_id" class="cgb-leg">
          <!-- Même forme sur toutes les lignes : vignette · nom (toute la largeur, place pour deux
               lignes) au-dessus de la fourchette et du compteur · ＋. Le compteur à droite du nom
               lui prenait une largeur variable : les lignes faisaient de 1 à 5 lignes. -->
          <span class="cgb-thumb">
            <ExerciseDemo :exercise-id="l.exercise_id" :name="l.exercise_name" :size="36">
              <span class="cgb-fb" aria-hidden="true">{{ g.emoji }}</span>
            </ExerciseDemo>
          </span>
          <button
            type="button"
            class="cgb-main"
            :aria-label="`Séries faites : ${l.exercise_name}, ${nLabel(l)}`"
            @click="emit('history', l)"
          >
            <span class="cgb-leg-name">
              <span class="cgb-leg-text">{{ l.exercise_name }}</span>
            </span>
            <span class="cgb-leg-meta">
              <span class="cgb-leg-range" :data-test="'range-' + l.exercise_id">{{
                rangeLabel(l)
              }}</span>
              <span
                class="cgb-leg-n"
                :class="{ none: !legSetsDone(l) }"
                :data-test="'n-' + l.exercise_id"
                >{{ nLabel(l) }}</span
              >
            </span>
          </button>
          <!-- ⏱ Un exo en DURÉE : le chrono / minuteur prend la place du ＋ (même case de 48 px).
               La durée tenue part en série sur cet exo (`hold`). Groupe bouclé : la case grisée. -->
          <HoldTimerButton
            v-if="editable && legIsHold(l) && !g.complete"
            variant="square"
            :label="l.exercise_name"
            @finish="(sec: number) => emit('hold', l, sec)"
          />
          <button
            v-else-if="editable"
            type="button"
            class="cgb-add"
            :disabled="g.complete"
            :title="g.complete ? 'Objectif du groupe atteint' : 'Une série de plus'"
            :aria-label="`Ajouter une série : ${l.exercise_name}`"
            :data-test="'add-' + l.exercise_id"
            @click="emit('add', l)"
          >
            ＋
          </button>
        </li>
        <!-- ➕ Un exo de plus au menu de ce groupe (jamais sur un groupe bouclé). -->
        <li v-if="editable && !g.complete" class="cgb-more">
          <button
            type="button"
            class="cgb-more-b"
            :data-test="'more-' + g.key"
            @click="emit('add-exo', g.key)"
          >
            ＋ Ajouter un exercice
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive } from 'vue';
import ExerciseDemo from './ExerciseDemo.vue';
import ComboGroupBalance from './ComboGroupBalance.vue';
import HoldTimerButton from './HoldTimerButton.vue';
import { comboGroupBalance } from '@/lib/comboBalance';
import {
  comboGoals,
  comboObjective,
  goalComplete,
  legIsHold,
  legRepRange,
  legSetsDone,
  legsByGroup,
  type ComboChallenge,
  type ComboLeg,
} from '@/lib/combo';
import { comboDayPlan } from '@/lib/comboDayPlan';
import { logicalToday } from '@/lib/challenges';
import { comboSlot, comboSlotRank, COMBO_OBJECTIVES } from '@/data/combo';
import { repRangeLabel } from '@/lib/repScheme';
import { comboLegColor } from '@/lib/volume';

const props = defineProps<{
  combo: ComboChallenge;
  /** Défi en cours : les boutons d'ajout sont proposés. */
  editable?: boolean;
}>();
const emit = defineEmits<{
  (e: 'add', leg: ComboLeg): void;
  (e: 'history', leg: ComboLeg): void;
  /** Une tenue chronométrée est terminée : `sec` secondes à enregistrer sur cet exo. */
  (e: 'hold', leg: ComboLeg, sec: number): void;
  /** Ajouter un exo au menu du groupe `slot`. */
  (e: 'add-exo', slot: string): void;
}>();

const objective = computed(() => {
  const id = comboObjective(props.combo);
  return COMBO_OBJECTIVES.find((o) => o.id === id) ?? null;
});

/** La fourchette conseillée de l'exo (figée à la création, selon l'objectif du défi). */
function rangeLabel(l: ComboLeg): string {
  return repRangeLabel(legRepRange(l, objective.value?.id), legIsHold(l));
}

function nLabel(l: ComboLeg): string {
  const n = legSetsDone(l);
  return `${n} série${n > 1 ? 's' : ''}`;
}

/** Ouverture choisie par le joueur, par groupe. Sans choix : replié. */
const toggled = reactive<Record<string, boolean>>({});
function isOpen(g: { key: string }): boolean {
  return toggled[g.key] ?? false;
}
function toggle(g: { key: string }): void {
  toggled[g.key] = !isOpen(g);
}

/** Les séries qu'il reste à chaque groupe aujourd'hui (absent : rien de prévu pour lui). */
const today = computed<Record<string, number>>(() => {
  const plan = props.editable ? comboDayPlan(props.combo, logicalToday()) : null;
  return Object.fromEntries((plan?.groups ?? []).map((g) => [g.slot, g.need - g.done]));
});

/** Les groupes dans l'ordre des emplacements, ceux qui sont BOUCLÉS en bas (comme les exos finis
 *  du mode exo) ; dans chaque groupe, les exos par ordre alphabétique (`legsByGroup`). */
const rows = computed(() => {
  const all = comboGoals(props.combo)
    .map((g) => {
      const slot = comboSlot(g.slot);
      return {
        key: g.key,
        label: slot?.label ?? g.slot,
        emoji: slot?.emoji ?? '🏋️',
        color: comboLegColor({ slot: g.slot }),
        done: g.done,
        target: g.target,
        complete: goalComplete(g),
        pct: g.target > 0 ? Math.min(100, (g.done / g.target) * 100) : 0,
        legs: legsByGroup(g.legs),
        balance: comboGroupBalance(
          g.slot,
          g.legs.map((l) => ({
            exercise_id: l.exercise_id,
            muscle_primary: l.muscle_primary,
            sets: legSetsDone(l),
          })),
          { when: 'run', target: g.target, complete: goalComplete(g) || !props.editable },
        ),
        rank: comboSlotRank(g.slot),
      };
    })
    .sort((a, b) => a.rank - b.rank);
  return [...all.filter((g) => !g.complete), ...all.filter((g) => g.complete)];
});
</script>

<style scoped>
.cgb {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.cgb-today {
  flex: none;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--accent, #ffd23f);
  color: var(--accent, #ffd23f);
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
}
.cgb-today.ok {
  border-color: var(--d1, #7bc86c);
  color: var(--d1, #7bc86c);
}
.cgb-objective {
  align-self: flex-start;
  margin: 0;
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid var(--accent);
  background: var(--surface);
  font-size: 13px;
}
.cgb-group {
  border: 1px solid var(--line);
  border-left: 4px solid var(--mc, var(--line));
  border-radius: 12px;
  background: var(--surface);
  padding: 10px 10px 6px;
}
.cgb-group.done {
  opacity: 0.62;
}
.cgb-head {
  width: 100%;
  min-height: 44px;
  padding: 0;
  background: none;
  border: 0;
  color: inherit;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 8px;
}
.cgb-emo {
  font-size: 20px;
  line-height: 1;
}
.cgb-name {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 17px;
  font-weight: 700;
  overflow-wrap: anywhere;
}
.cgb-count {
  flex: none;
  padding: 1px 9px;
  border-radius: 999px;
  border: 1.5px solid var(--mc, var(--line));
  background: var(--surface-2);
  font-size: 12.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.cgb-chev {
  flex: none;
  color: var(--dim);
  font-size: 16px;
  transition: transform 0.15s;
  transform: rotate(-90deg);
}
.cgb-chev.open {
  transform: none;
}
@media (prefers-reduced-motion: reduce) {
  .cgb-chev {
    transition: none;
  }
}
.cgb-group.closed {
  padding-bottom: 10px;
}
.cgb-bar {
  margin: 8px 0 4px;
  height: 8px;
  border-radius: 999px;
  background: var(--surface-2);
  overflow: hidden;
}
.cgb-bar i {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: var(--mc, var(--accent));
}
.cgb-legs {
  list-style: none;
  margin: 0;
  padding: 0;
}
.cgb-leg {
  display: flex;
  align-items: center;
  gap: 6px;
  border-top: 1px solid var(--line-soft);
}
.cgb-leg:first-child {
  border-top: 0;
}
.cgb-main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 0;
  background: none;
  border: 0;
  color: var(--text);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}
.cgb-thumb {
  flex: none;
  width: 36px;
  height: 36px;
}
/* Sans photo : la même case que les vignettes, pour que toutes les lignes commencent pareil. */
.cgb-fb {
  width: 36px;
  height: 36px;
  display: grid;
  place-items: center;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface-2);
  font-size: 18px;
}
/* La place de DEUX lignes est toujours réservée (un nom court y est centré) : toutes les
   lignes ont la même hauteur. Le nom n'est jamais tronqué. */
.cgb-leg-name {
  display: flex;
  align-items: center;
  min-height: 2.5em;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.25;
}
.cgb-leg-text {
  min-width: 0;
  overflow-wrap: anywhere;
}
.cgb-leg-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}
.cgb-leg-range {
  font-size: 12px;
  color: var(--dim);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
/* Pastille de largeur fixe : les compteurs forment une colonne. */
.cgb-leg-n {
  flex: none;
  min-width: 68px;
  padding: 0 6px;
  border: 1.5px solid var(--mc, var(--line));
  border-radius: 999px;
  background: var(--surface-2);
  font-size: 12px;
  font-weight: 700;
  line-height: 17px;
  text-align: center;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.cgb-leg-n.none {
  border-color: var(--line);
  font-weight: 400;
  color: var(--dim);
}
.cgb-add {
  flex: none;
  width: 48px;
  height: 48px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--accent);
  font-size: 22px;
  font-weight: 700;
  cursor: pointer;
}
.cgb-more {
  border-top: 1px solid var(--line-soft);
  padding-top: 6px;
}
.cgb-more-b {
  width: 100%;
  min-height: 44px;
  border: 1px dashed var(--line);
  border-radius: 12px;
  background: none;
  color: var(--accent);
  font-family: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}
.cgb-add:disabled {
  color: var(--dim);
  cursor: default;
  opacity: 0.5;
}
</style>
