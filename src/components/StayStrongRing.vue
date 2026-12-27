<template>
  <!-- L'anneau du repos et des tenues : ce qu'il reste, en très gros. -->
  <div class="rfr" role="timer">
    <svg viewBox="0 0 232 232" aria-hidden="true">
      <circle class="rfr-track" cx="116" cy="116" r="104" />
      <circle
        class="rfr-left"
        cx="116"
        cy="116"
        r="104"
        :stroke-dasharray="LENGTH"
        :stroke-dashoffset="offset"
      />
    </svg>
    <div class="rfr-in">
      <template v-if="left">
        <b>{{ left }}</b>
        <span>secondes</span>
      </template>
      <q-icon v-else name="check" size="96px" color="primary" aria-hidden="true" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{ left: number; total: number }>();
const LENGTH = 2 * Math.PI * 104;
/** Fini : l'anneau se montre plein. */
const offset = computed(() => (props.left ? LENGTH * (1 - props.left / props.total) : 0));
</script>

<style scoped lang="scss">
.rfr {
  position: relative;
  width: min(220px, 100%);
  aspect-ratio: 1;
  margin: 8px auto;
}
svg {
  display: block;
  width: 100%;
  height: 100%;
  fill: none;
  stroke-width: 12;
  transform: rotate(-90deg);
}
.rfr-track {
  stroke: var(--surface-3);
}
.rfr-left {
  stroke: var(--accent);
  stroke-linecap: round;
  transition: stroke-dashoffset 1s linear;
}
.rfr-in {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}
b {
  font: 700 88px/1 var(--font-display);
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}
span {
  font-size: 20px;
  font-weight: 700;
}
@media (prefers-reduced-motion: reduce) {
  .rfr-left {
    transition: none;
  }
}
</style>
