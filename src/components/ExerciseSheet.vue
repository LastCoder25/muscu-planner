<template>
  <!-- La fiche d'exécution en grand : animation + étapes + conseil. Une seule implémentation,
       ouverte par la vignette (ExerciseDemo) et par le bouton ⤢ des tuiles (ExerciseZoom). -->
  <q-dialog :model-value="modelValue" @update:model-value="emit('update:modelValue', $event)">
    <q-card class="exo-modal">
      <div class="exo-modal-title font-display">{{ name }}</div>
      <p v-if="!img" class="exo-noimg">
        Pas encore de photo fidèle pour ce mouvement : voici comment le faire.
      </p>
      <div v-else class="exo-modal-media">
        <ExerciseAnim v-if="frames" :exercise-id="exerciseId" :size="300" :title="name" />
        <img v-else-if="img" :src="img" :alt="name" />
      </div>
      <!-- Licence Creative Commons : l'auteur doit être crédité là où l'image est montrée. -->
      <div v-if="credit" class="exo-credit">
        Photo :
        <a :href="credit.source" target="_blank" rel="noopener">{{ credit.author }}</a>
        · {{ credit.license }} · Wikimedia Commons
      </div>
      <ol v-if="steps?.steps?.length" class="exo-steps">
        <li v-for="(s, i) in steps.steps" :key="i">{{ s }}</li>
      </ol>
      <div v-if="steps?.tip" class="exo-tip">💡 {{ steps.tip }}</div>
      <q-btn
        class="exo-modal-close"
        no-caps
        unelevated
        color="primary"
        text-color="dark"
        label="Fermer"
        @click="emit('update:modelValue', false)"
      />
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import ExerciseAnim from '@/components/ExerciseAnim.vue';
import { exerciseImage, exerciseFrames, exerciseImageCredit } from '@/data/exerciseImages';
import { exerciseInstructions } from '@/data/exerciseInstructions';

const props = defineProps<{ modelValue: boolean; exerciseId: string; name: string }>();
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>();

const img = computed(() => exerciseImage(props.exerciseId));
const frames = computed(() => exerciseFrames(props.exerciseId));
const steps = computed(() => exerciseInstructions(props.exerciseId));
const credit = computed(() => exerciseImageCredit(props.exerciseId));
</script>

<style scoped>
.exo-modal {
  padding: 16px;
  max-width: 440px;
  width: 92vw;
  border-radius: 16px;
  background: var(--surface);
}
.exo-modal-title {
  font-weight: 700;
  font-size: 18px;
  text-transform: uppercase;
  margin-bottom: 12px;
}
.exo-modal-media {
  border-radius: 12px;
  overflow: hidden;
  background: var(--bg);
  display: grid;
  place-items: center;
  padding: 8px;
}
.exo-modal-media img {
  max-width: 100%;
  border-radius: 8px;
}
.exo-noimg {
  margin: 0;
  font-size: 13px;
  color: var(--dim);
}
.exo-credit {
  margin-top: 6px;
  font-size: 11px;
  color: var(--dim);
}
.exo-credit a {
  color: inherit;
}
.exo-steps {
  margin: 14px 0 0;
  padding-left: 20px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 14px;
}
.exo-tip {
  margin-top: 10px;
  font-size: 13px;
  color: var(--dim);
}
.exo-modal-close {
  margin-top: 16px;
  width: 100%;
}
</style>
