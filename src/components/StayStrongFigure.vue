<template>
  <!-- Le geste en dessins : de côté, et de face quand le profil ne montre pas l'essentiel. -->
  <PoseFigure
    v-if="pose && views.length"
    :views="views"
    :label="pose.label"
    load-label="La charge"
    help-label="Ce qui serre"
    prefix="rf"
    :mini="mini"
    :data-test="mini ? 'rf-thumb' : 'rf-figure'"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue';
import PoseFigure from '@/components/PoseFigure.vue';
import { stayStrongPose, stayStrongSoftPose } from '@/data/stayStrongPoses';
import type { Place } from '@/data/stayStrong';

const props = defineProps<{
  moveKey: string;
  place: Place;
  step: number;
  mini?: boolean;
  /** Une seule des deux vues ; sans précision, les deux. */
  view?: 'side' | 'front' | undefined;
  /** Le geste de la version douce, qui n’a pas d’étape. */
  soft?: boolean | undefined;
}>();
const pose = computed(() =>
  props.soft
    ? stayStrongSoftPose(props.moveKey, props.place)
    : stayStrongPose(props.moveKey, props.place, props.step),
);
const views = computed(() => {
  const p = pose.value;
  if (!p) return [];
  return [
    ...(props.view !== 'front' ? [{ label: p.sideLabel ?? 'Vu de côté', frames: p.side }] : []),
    ...(props.view !== 'side' && p.front ? [{ label: 'Vu de face', frames: p.front }] : []),
  ];
});
</script>
