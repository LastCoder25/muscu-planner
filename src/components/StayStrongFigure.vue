<template>
  <!-- Le geste en dessins : de côté, et de face quand le profil ne montre pas l'essentiel. -->
  <PoseFigure
    v-if="pose"
    :views="views"
    :label="pose.label"
    load-label="La charge"
    prefix="rf"
    :mini="mini"
    :data-test="mini ? 'rf-thumb' : 'rf-figure'"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue';
import PoseFigure from '@/components/PoseFigure.vue';
import { stayStrongPose } from '@/data/stayStrongPoses';
import type { Place } from '@/data/stayStrong';

const props = defineProps<{ moveKey: string; place: Place; step: number; mini?: boolean }>();
const pose = computed(() => stayStrongPose(props.moveKey, props.place, props.step));
const views = computed(() => {
  const p = pose.value;
  if (!p) return [];
  return [
    { label: 'Vu de côté', frames: p.side },
    ...(p.front ? [{ label: 'Vu de face', frames: p.front }] : []),
  ];
});
</script>
