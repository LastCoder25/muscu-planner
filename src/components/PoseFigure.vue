<template>
  <!-- Le geste en dessins, une ou plusieurs vues de deux positions. `mini` : la position seule. -->
  <figure class="rff" :class="{ mini }">
    <ul v-if="!mini" class="rff-legend" :data-test="`${prefix}-legend`">
      <li v-for="l in legend" :key="l.kind">
        <span class="rff-dot" :class="'d-' + l.kind" aria-hidden="true" />{{ l.label }}
      </li>
    </ul>
    <div v-for="view in shown" :key="view.label" class="rff-view">
      <p v-if="!mini && (views.length > 1 || view.noGround)" class="rff-title">{{ view.label }}</p>
      <figure
        v-for="(f, i) in mini ? view.frames.slice(1) : view.frames"
        :key="i"
        class="rff-frame"
      >
        <svg
          viewBox="0 0 120 130"
          role="img"
          :aria-label="`${view.label}, ${mini || i ? 'le mouvement' : 'départ'} : ${label}`"
        >
          <path v-if="!view.noGround" class="rff-ground" d="M4 122H116" />
          <path v-if="view.mat" class="rff-mat" d="M4 4H116V128H4Z" />
          <path v-for="(p, k) in f.props" :key="'p' + k" class="rff-prop" :d="p" />
          <path v-for="(l, k) in f.body" :key="'b' + k" class="rff-body" :d="l" />
          <path class="rff-body" :d="neck(f)" />
          <circle class="rff-head" :cx="f.head[0]" :cy="f.head[1]" r="9" />
          <path v-for="(l, k) in f.helps ?? []" :key="'h' + k" class="rff-help" :d="l" />
          <path
            v-for="(l, k) in f.loads"
            :key="'w' + k"
            class="rff-load"
            :class="{ open: !l.endsWith('Z') }"
            :d="l"
          />
        </svg>
        <figcaption v-if="!mini">{{ i ? '2. Le mouvement' : '1. Départ' }}</figcaption>
      </figure>
    </div>
  </figure>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { Frame } from '@/data/stayStrongPoses';

const props = defineProps<{
  views: readonly { label: string; frames: readonly Frame[]; noGround?: boolean; mat?: boolean }[];
  /** Le geste dit en mots, pour les lecteurs d’écran. */
  label: string;
  loadLabel: string;
  propLabel?: string;
  helpLabel?: string;
  prefix: string;
  mini?: boolean;
}>();
const shown = computed(() => (props.mini ? props.views.slice(0, 1) : props.views));
/** La légende ne cite que les couleurs présentes sur ces dessins. */
const legend = computed(() => {
  const frames = props.views.flatMap((v) => v.frames);
  return [
    { kind: 'body', label: 'Vous' },
    ...(frames.some((f) => f.helps?.length)
      ? [{ kind: 'help', label: props.helpLabel ?? 'Le membre qui aide' }]
      : []),
    ...(frames.some((f) => f.loads.length) ? [{ kind: 'load', label: props.loadLabel }] : []),
    ...(frames.some((f) => f.props.length)
      ? [{ kind: 'prop', label: props.propLabel ?? 'L’appui' }]
      : []),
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
  --rff-help: #7bc86c;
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
  &.d-help {
    background: var(--rff-help);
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
.mini {
  margin: 0;
  width: 100%;
  .rff-view {
    grid-template-columns: 1fr;
  }
  .rff-frame {
    padding: 0;
  }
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
.rff-mat {
  stroke: var(--line);
  stroke-width: 3;
}
/* Un liseré détache la tête du bras posé dessus. */
.rff-head {
  paint-order: stroke;
  stroke: var(--surface);
  stroke-width: 4;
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
.rff-help {
  stroke: var(--rff-help);
  stroke-width: 6;
}
.rff-load {
  stroke: var(--rff-load);
  fill: var(--rff-load);
  stroke-width: 3;
}
/* Une flèche est un trait : la remplir en ferait une tache. */
.rff-load.open {
  fill: none;
}
figcaption {
  font-size: 16px;
  font-weight: 700;
}
</style>
