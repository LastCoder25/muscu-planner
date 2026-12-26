<template>
  <!-- Le geste en deux dessins : « départ » puis « le mouvement ». Des traits épais et un seul
       personnage de profil, pour se lire d'un coup d'œil et sans salle de sport en décor. -->
  <figure v-if="pose" class="rff" data-test="rf-figure">
    <div v-for="(f, i) in pose.frames" :key="i" class="rff-frame">
      <svg viewBox="0 0 120 130" role="img" :aria-label="`${i ? 'Le mouvement' : 'Départ'} : ${pose.label}`">
        <path class="rff-ground" d="M4 122H116" />
        <path v-for="(p, k) in f.props" :key="'p' + k" class="rff-prop" :d="p" />
        <path v-for="(l, k) in f.body" :key="'b' + k" class="rff-body" :d="l" />
        <circle class="rff-head" :cx="f.head[0]" :cy="f.head[1]" r="9" />
        <path v-for="(l, k) in f.loads" :key="'w' + k" class="rff-load" :d="l" />
      </svg>
      <figcaption>{{ i ? '2. Le mouvement' : '1. Départ' }}</figcaption>
    </div>
  </figure>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { stayStrongPose } from '@/data/stayStrongPoses';
import type { Place } from '@/data/stayStrong';

const props = defineProps<{ moveKey: string; place: Place; step: number }>();
const pose = computed(() => stayStrongPose(props.moveKey, props.place, props.step));
</script>

<style scoped>
.rff {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin: 0 0 14px;
}
.rff-frame {
  background: var(--surface);
  border-radius: 14px;
  padding: 8px;
  text-align: center;
}
svg {
  width: 100%;
  height: auto;
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.rff-ground {
  stroke: var(--line);
  stroke-width: 3;
}
.rff-prop {
  stroke: var(--dim);
  stroke-width: 4;
}
.rff-body {
  stroke: var(--text);
  stroke-width: 7;
}
.rff-head {
  fill: var(--text);
}
.rff-load {
  stroke: var(--accent);
  stroke-width: 9;
}
figcaption {
  font-size: 16px;
  font-weight: 700;
}
</style>
