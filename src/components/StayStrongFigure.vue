<template>
  <!-- Le geste en dessins : de côté, et de face quand le profil ne montre pas l'essentiel. -->
  <figure v-if="pose" class="rff" data-test="rf-figure">
    <ul class="rff-legend" data-test="rf-legend">
      <li v-for="l in legend" :key="l.kind">
        <span class="rff-dot" :class="'d-' + l.kind" aria-hidden="true" />{{ l.label }}
      </li>
    </ul>
    <div v-for="view in views" :key="view.label" class="rff-view">
      <p v-if="views.length > 1" class="rff-title">{{ view.label }}</p>
      <figure v-for="(f, i) in view.frames" :key="i" class="rff-frame">
        <svg
          viewBox="0 0 120 130"
          role="img"
          :aria-label="`${view.label}, ${i ? 'le mouvement' : 'départ'} : ${pose.label}`"
        >
          <path class="rff-ground" d="M4 122H116" />
          <path v-for="(p, k) in f.props" :key="'p' + k" class="rff-prop" :d="p" />
          <path v-for="(l, k) in f.body" :key="'b' + k" class="rff-body" :d="l" />
          <path class="rff-body" :d="neck(f)" />
          <circle class="rff-head" :cx="f.head[0]" :cy="f.head[1]" r="9" />
          <path v-for="(l, k) in f.loads" :key="'w' + k" class="rff-load" :d="l" />
        </svg>
        <figcaption>{{ i ? '2. Le mouvement' : '1. Départ' }}</figcaption>
      </figure>
    </div>
  </figure>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { stayStrongPose, type Frame } from '@/data/stayStrongPoses';
import type { Place } from '@/data/stayStrong';

const props = defineProps<{ moveKey: string; place: Place; step: number }>();
const pose = computed(() => stayStrongPose(props.moveKey, props.place, props.step));
const views = computed(() => {
  const p = pose.value;
  if (!p) return [];
  return [
    { label: 'Vu de côté', frames: p.side },
    ...(p.front ? [{ label: 'Vu de face', frames: p.front }] : []),
  ];
});
/** La légende ne cite que les couleurs présentes sur ces dessins. */
const legend = computed(() => {
  const frames = views.value.flatMap((v) => v.frames);
  return [
    { kind: 'body', label: 'Vous' },
    ...(frames.some((f) => f.loads.length) ? [{ kind: 'load', label: 'La charge' }] : []),
    ...(frames.some((f) => f.props.length) ? [{ kind: 'prop', label: 'L’appui' }] : []),
  ];
});
/** Le cou : de la tête aux épaules, pour qu'elle ne flotte pas au-dessus du corps. */
const neck = (f: Frame) =>
  f.body[0]!.replace(/^M([\d.]+) ([\d.]+).*$/, `M${f.head[0]} ${f.head[1]}L$1 $2`);
</script>

<style scoped lang="scss">
.rff {
  --rff-load: var(--accent);
  --rff-prop: #4f9fe0;
  display: grid;
  gap: 8px;
  margin: 0 0 14px;
}
.rff-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 16px;
  li {
    display: flex;
    align-items: center;
    gap: 6px;
  }
}
.rff-dot {
  width: 16px;
  height: 16px;
  border-radius: 4px;
  &.d-body {
    background: var(--text);
  }
  &.d-load {
    background: var(--rff-load);
  }
  &.d-prop {
    background: var(--rff-prop);
  }
}
.rff-view {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.rff-title {
  grid-column: 1 / -1;
  margin: 4px 0 0;
  font-size: 16px;
  font-weight: 700;
}
.rff-frame {
  margin: 0;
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
  stroke: var(--rff-prop);
  stroke-width: 4;
}
.rff-body {
  stroke: var(--text);
  stroke-width: 6;
}
.rff-head {
  fill: var(--text);
}
.rff-load {
  stroke: var(--rff-load);
  fill: var(--rff-load);
  stroke-width: 3;
}
figcaption {
  font-size: 16px;
  font-weight: 700;
}
</style>
