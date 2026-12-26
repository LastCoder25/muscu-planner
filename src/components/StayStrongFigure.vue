<template>
  <!-- Des photos quand elles montrent vraiment le geste. -->
  <div v-if="photos" class="rff-photos" data-test="rf-photos">
    <figure v-for="(src, i) in photos" :key="src" class="rff-photo">
      <img :src="src" width="640" height="427" :alt="`Le geste en photo ${i + 1}`" />
    </figure>
    <p v-if="stayStrongTip(moveKey)" class="rff-tip">{{ stayStrongTip(moveKey) }}</p>
  </div>
  <!-- Sinon, le geste en deux dessins : « départ » puis « le mouvement ». Des traits épais et un seul
       personnage de profil, pour se lire d'un coup d'œil et sans salle de sport en décor. -->
  <figure v-else-if="pose" class="rff" data-test="rf-figure">
    <div v-for="(f, i) in pose.frames" :key="i" class="rff-frame">
      <svg
        viewBox="0 0 120 130"
        role="img"
        :aria-label="`${i ? 'Le mouvement' : 'Départ'} : ${pose.label}`"
      >
        <path class="rff-ground" d="M4 122H116" />
        <path v-for="(p, k) in f.props" :key="'p' + k" class="rff-prop" :d="p" />
        <path v-for="(l, k) in f.body" :key="'b' + k" class="rff-body" :d="l" />
        <path class="rff-body" :d="neck(f)" />
        <circle class="rff-head" :cx="f.head[0]" :cy="f.head[1]" r="9" />
        <path v-for="(l, k) in f.loads" :key="'w' + k" class="rff-load" :d="l" />
      </svg>
      <figcaption>{{ i ? '2. Le mouvement' : '1. Départ' }}</figcaption>
    </div>
  </figure>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { stayStrongPhotos, stayStrongTip } from '@/data/stayStrongPhotos';
import { stayStrongPose } from '@/data/stayStrongPoses';
import type { Place } from '@/data/stayStrong';

const props = defineProps<{ moveKey: string; place: Place; step: number }>();
const photos = computed(() => stayStrongPhotos(props.moveKey, props.place, props.step));
const pose = computed(() => stayStrongPose(props.moveKey, props.place, props.step));
/** Le cou : de la tête aux épaules, pour qu'elle ne flotte pas au-dessus du corps. */
const neck = (f: { head: readonly [number, number]; body: readonly string[] }) =>
  f.body[0]!.replace(/^M([\d.]+) ([\d.]+).*$/, `M${f.head[0]} ${f.head[1]}L$1 $2`);
</script>

<style scoped lang="scss">
.rff {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin: 0 0 14px;
}
.rff-photos {
  display: grid;
  gap: 8px;
  margin: 0 0 14px;
}
.rff-photo {
  margin: 0;
  img {
    display: block;
    width: 100%;
    height: auto;
    border-radius: 14px;
  }
}
.rff-tip {
  color: var(--dim);
  font-size: 16px;
  margin: 0;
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
