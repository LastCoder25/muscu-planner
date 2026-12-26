<template>
  <!-- Vignette de l'exécution (animée si l'exo a ses deux poses) qui ouvre la fiche en
       grand : animation + étapes + conseil. Une seule implémentation pour la fiche d'un
       défi et les listes d'exos du Défi 360 — deux copies finiraient par diverger.
       Sans illustration mais avec des étapes écrites, la vignette reste cliquable (icône de
       repli + fiche) ; sans rien à montrer seulement, elle ne l'est pas. -->
  <button
    v-if="img || steps"
    type="button"
    class="exo-thumb"
    :style="{ width: size + 'px', height: size + 'px' }"
    :aria-label="`Voir l'exécution : ${name}`"
    @click.stop="open = true"
  >
    <ExerciseAnim v-if="frames" :exercise-id="exerciseId" :size="size" :title="name" />
    <img v-else-if="img" :src="img" alt="" />
    <span v-else class="exo-thumb-fb" aria-hidden="true"><slot>💪</slot></span>
    <span class="exo-thumb-zoom" aria-hidden="true">⤢</span>
  </button>
  <slot v-else />

  <ExerciseSheet v-model="open" :exercise-id="exerciseId" :name="name" />
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import ExerciseAnim from '@/components/ExerciseAnim.vue';
import ExerciseSheet from '@/components/ExerciseSheet.vue';
import { exerciseImage, exerciseFrames } from '@/data/exerciseImages';
import { exerciseInstructions } from '@/data/exerciseInstructions';

const props = withDefaults(defineProps<{ exerciseId: string; name: string; size?: number }>(), {
  size: 42,
});

const open = ref(false);
const img = computed(() => exerciseImage(props.exerciseId));
const frames = computed(() => exerciseFrames(props.exerciseId));
const steps = computed(() => exerciseInstructions(props.exerciseId));
</script>

<style scoped>
.exo-thumb {
  position: relative;
  flex: none;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid var(--accent);
  padding: 0;
  cursor: pointer;
  background: var(--surface);
}
.exo-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
/* Badge « agrandir » : signale que la vignette ouvre l'animation en grand. */
.exo-thumb-zoom {
  position: absolute;
  right: 1px;
  bottom: 1px;
  width: 15px;
  height: 15px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 5px;
  background: var(--accent);
  color: var(--accent-ink);
  font-size: 10px;
  font-weight: 800;
  line-height: 1;
}
.exo-thumb-fb {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  font-size: 20px;
}
</style>
