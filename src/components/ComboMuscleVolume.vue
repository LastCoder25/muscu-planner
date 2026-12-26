<template>
  <!-- 📊 Le volume PAR MUSCLE du défi en préparation : les groupes sont des mouvements, un tirage
       fait aussi les biceps. Une pastille par muscle (séries / repère) et, s'il y a mieux à total
       égal, une proposition à appliquer d'un geste. Rien n'est bloqué. -->
  <section v-if="rows.length" class="mvol" data-test="muscle-volume">
    <h3 class="mvol-title font-display">📊 Volume par muscle</h3>
    <p class="mvol-hint">
      Séries de ton défi : 1 pour le muscle principal, ½ pour ceux qui aident. Après la barre, le
      repère.<template v-if="even">
        Les séries d’un groupe sont comptées à parts égales entre ses exercices.</template
      >
    </p>
    <ul class="mvol-chips">
      <li
        v-for="r in rows"
        :key="r.muscle"
        class="mvol-chip"
        :class="r.state"
        :data-test="'muscle-' + r.muscle"
      >
        <span class="mvol-name">{{ cap(r.muscle) }}</span>
        <b>{{ fmtSets(r.value) }}</b>
        <span class="mvol-target">/ {{ r.target }}</span>
        <span v-if="r.state !== 'ok'" class="mvol-flag">{{
          r.state === 'low' ? '▼ peu' : '▲ beaucoup'
        }}</span>
      </li>
    </ul>
    <p v-if="unreached" class="mvol-note" data-test="volume-unreached">
      Aucun exercice choisi ne vise : {{ unreached }}.
    </p>
    <div role="status">
      <p v-if="canUndo" class="mvol-note" data-test="volume-applied">
        ✓ Proposition appliquée à tes volumes.
      </p>
      <!-- Une seule retouche à la fois : en enchaîner cumulerait la limite de 40 % par groupe. -->
      <div v-else-if="proposal" class="mvol-prop" data-test="volume-proposal">
        <p class="mvol-prop-title">Pour t’approcher des repères, à total égal :</p>
        <ul class="mvol-moves">
          <li v-for="m in proposal.moves" :key="m.slot" :data-test="'move-' + m.slot">
            {{ label(m.slot) }} <b>{{ m.from }} → {{ m.to }}</b>
          </li>
        </ul>
        <button
          type="button"
          class="mvol-btn"
          data-test="volume-apply"
          @click="emit('apply', proposal.sets)"
        >
          Appliquer
        </button>
      </div>
    </div>
    <button
      v-if="!canUndo && fill"
      type="button"
      class="mvol-btn"
      data-test="volume-fill"
      @click="emit('apply', fill.sets)"
    >
      Atteindre tous les repères (+{{ fill.added }} série{{ fill.added > 1 ? 's' : '' }})
    </button>
    <button
      v-if="canUndo"
      type="button"
      class="mvol-btn ghost"
      data-test="volume-undo"
      @click="emit('undo')"
    >
      ↺ Revenir à mes volumes
    </button>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { comboSlot } from '@/data/combo';
import { fillTargets, suggestRebalance, volumeRows, type PlanGroup } from '@/lib/muscleVolume';
import { fmtSets } from '@/lib/volume';

const props = defineProps<{
  groups: readonly PlanGroup[];
  /** Repères par muscle, déjà ramenés à la durée du défi et à la zone du corps. */
  targets: Readonly<Record<string, number>>;
  /** Plancher de séries d'un groupe pour la durée choisie. */
  minSets: number;
  /** Mode « par groupe » : la répartition entre exos n'est pas connue d'avance. */
  even: boolean;
  /** La dernière proposition appliquée peut encore être annulée. */
  canUndo: boolean;
}>();
const emit = defineEmits<{
  (e: 'apply', sets: Record<string, number>): void;
  (e: 'undo'): void;
}>();

const rows = computed(() => volumeRows(props.groups, props.targets));
const fill = computed(() => fillTargets(props.groups, props.targets));
const proposal = computed(() => suggestRebalance(props.groups, props.targets, props.minSets));
const cap = (m: string) => m.charAt(0).toUpperCase() + m.slice(1);
const unreached = computed(() =>
  rows.value
    .filter((r) => !r.reachable)
    .map((r) => r.muscle)
    .join(', '),
);
const label = (slot: string) => comboSlot(slot)?.label ?? slot;
</script>

<style scoped>
.mvol {
  margin-top: 12px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--surface);
}
.mvol-title {
  margin: 0;
  font-size: 17px;
  line-height: 1.2;
}
.mvol-hint {
  margin: 4px 0 10px;
  font-size: 12px;
  color: var(--dim);
}
.mvol-chips,
.mvol-moves {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.mvol-chip {
  display: flex;
  align-items: baseline;
  gap: 4px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}
.mvol-chip.low,
.mvol-chip.high {
  border-color: var(--d3);
}
.mvol-chip.low {
  border-style: dashed;
}
.mvol-target {
  color: var(--dim);
}
.mvol-flag {
  font-size: 11px;
  font-weight: 700;
  color: var(--d3);
}
.mvol-note {
  margin: 8px 0 0;
  font-size: 12.5px;
}
.mvol-prop {
  margin-top: 10px;
  padding: 10px;
  border-radius: 12px;
  border: 1px solid var(--accent);
}
.mvol-prop-title {
  margin: 0 0 8px;
  font-size: 13px;
}
.mvol-moves li {
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--surface-2);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}
.mvol-btn {
  width: 100%;
  min-height: 44px;
  margin-top: 10px;
  border: 0;
  border-radius: 12px;
  background: var(--accent);
  color: var(--bg);
  font-family: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}
.mvol-btn.ghost {
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
}
</style>
