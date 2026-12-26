<template>
  <!-- ⤢ Voir le geste SANS choisir l'exercice : à poser à CÔTÉ d'une tuile de choix (jamais
       dedans, un bouton dans un bouton est invalide). Rien à montrer = pas de bouton. -->
  <button
    v-if="has"
    type="button"
    class="exz"
    :aria-label="`Voir l'exécution : ${name}`"
    :data-test="`zoom-${exerciseId}`"
    @click.stop="show"
  >
    <span aria-hidden="true">⤢</span>
  </button>
  <!-- La fiche n'existe qu'une fois demandée : des dizaines de tuiles, pas autant de dialogues. -->
  <ExerciseSheet v-if="asked" v-model="open" :exercise-id="exerciseId" :name="name" />
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import ExerciseSheet from '@/components/ExerciseSheet.vue';
import { exerciseImage } from '@/data/exerciseImages';
import { exerciseInstructions } from '@/data/exerciseInstructions';

const props = defineProps<{ exerciseId: string; name: string }>();
const open = ref(false);
const asked = ref(false);
const has = computed(
  () => !!(exerciseImage(props.exerciseId) || exerciseInstructions(props.exerciseId)),
);
function show() {
  asked.value = true;
  open.value = true;
}
</script>

<style scoped>
/* Cible de 44 px, pastille visible plus petite. */
.exz {
  flex: none;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  background: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  pointer-events: auto;
}
.exz span {
  width: 26px;
  height: 26px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: var(--accent);
  color: var(--accent-ink);
  font-size: 15px;
  font-weight: 800;
  line-height: 1;
}
.exz:focus-visible span {
  outline: 2px solid var(--text);
}
</style>
