<template>
  <!-- 🪜 UNE FAMILLE D'EXERCICES = UNE TUILE (v1.393.0 ; demandé : « regrouper les exercices avec
       leurs variantes, du plus facile au plus dur »). Repliée : le nom, le nombre de niveaux et ce
       qui est choisi ; dépliée : l'escalier, un niveau par ligne (44 px). Les niveaux dont le
       matériel manque restent visibles (on voit la suite de la progression), estompés, avec le
       matériel à avoir. Elle ne décide rien : elle rend l'identifiant touché. -->
  <div class="fam" :class="{ open }" data-test="family">
    <button
      type="button"
      class="fam-head"
      :aria-expanded="open"
      :data-test="`family-${famKey}`"
      @click="open = !open"
    >
      <span class="fam-thumb" aria-hidden="true">
        <img v-if="headImg" :src="headImg" alt="" loading="lazy" />
        <span v-else class="fam-emo">{{ ladder ? '🪜' : '🧩' }}</span>
      </span>
      <span class="fam-main">
        <span class="fam-name">{{ label }}</span>
        <span class="fam-sub">
          {{ steps.length }} {{ ladder ? 'niveaux · du plus facile au plus dur' : 'variantes' }}
        </span>
      </span>
      <span v-if="nSel" class="fam-n">{{ nSel }} ✓</span>
      <q-icon :name="open ? 'expand_less' : 'expand_more'" size="22px" class="fam-chev" />
    </button>
    <div v-if="open" class="fam-steps" role="group" :aria-label="label">
      <p v-if="legend" class="fam-legend" data-test="interest-legend">{{ legend }}</p>
      <div
        v-for="s in steps"
        :key="s.id"
        class="fam-line"
      >
        <button
          type="button"
          class="fam-step"
          :class="{ on: selected.includes(s.id), muted: !!s.gear }"
          :aria-pressed="selected.includes(s.id)"
          :data-test="`step-${s.id}`"
          @click="$emit('pick', s.id)"
        >
          <span class="fam-pic" aria-hidden="true">
            <img v-if="exerciseImage(s.id)" :src="exerciseImage(s.id)" alt="" loading="lazy" />
            <q-icon v-else name="fitness_center" size="20px" />
          </span>
          <span v-if="ladder" class="fam-lvl">{{ s.step ?? '·' }}</span>
          <span class="fam-sname">
            {{ s.name }}
            <q-icon v-if="s.fav" name="star" size="13px" class="fam-fav" />
          </span>
          <span
            v-if="s.interest"
            class="fam-interest"
            :class="interestTone(s.id, s.interest) ? 'tone-' + interestTone(s.id, s.interest) : ''"
            :title="`${s.interest} étoile${s.interest > 1 ? 's' : ''} sur 3 — ${legend}`"
            :aria-label="`Intérêt ${s.interest} sur 3`"
            :data-test="`interest-${s.id}`"
            >{{ interestStars(s.interest) }}</span
          >
          <span v-if="s.time" class="fam-chip">tenue</span>
          <span v-if="s.gear" class="fam-chip gear">{{ s.gear }}</span>
          <q-icon v-if="selected.includes(s.id)" name="check_circle" size="20px" class="fam-ok" />
        </button>
        <span class="fam-line-zoom">
          <ExerciseZoom :exercise-id="s.id" :name="s.name" />
        </span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import ExerciseZoom from '@/components/ExerciseZoom.vue';
import { computed, ref } from 'vue';
import { exerciseImage } from '@/data/exerciseImages';
import {
  INTEREST_LEGEND,
  interestKindOf,
  interestStars,
  interestTone,
  type Interest,
} from '@/data/exerciseInterest';

export interface FamilyStep {
  id: string;
  name: string;
  /** Rang dans l'escalier (1 = le plus facile) ; `null` hors escalier. */
  step: number | null;
  /** Le matériel qui manque, à afficher ; absent = faisable chez soi. */
  gear?: string | null;
  fav?: boolean;
  /** Intérêt dans la famille (1 à 3 étoiles), absent = non noté. */
  interest?: Interest | null;
  /** Exercice tenu (au temps). */
  time?: boolean;
}

const props = defineProps<{
  famKey: string;
  label: string;
  /** Une famille à escalier de difficulté (numéros) ou de simples variantes (sans numéros). */
  ladder: boolean;
  steps: FamilyStep[];
  /** Les exercices déjà choisis (un seul pour un choix simple, plusieurs pour le Défi 360). */
  selected: readonly string[];
}>();
defineEmits<{ pick: [id: string] }>();

/** Ce que disent les étoiles de cette famille (difficulté ou charge), s'il y en a. */
const legend = computed(() => {
  const rated = props.steps.find((s) => s.interest);
  return rated ? INTEREST_LEGEND[interestKindOf(rated.id)] : '';
});
const nSel = computed(() => props.steps.filter((s) => props.selected.includes(s.id)).length);
/** L'illustration de la tuile repliée : celle du premier niveau qui en a une. */
const headImg = computed(() => {
  for (const s of props.steps) {
    const i = exerciseImage(s.id);
    if (i) return i;
  }
  return undefined;
});
/** Ouverte d'emblée quand elle porte déjà un choix : on retrouve ce qu'on a pris. */
const open = ref(props.selected.some((id) => props.steps.some((s) => s.id === id)));
</script>

<style scoped lang="scss">
.fam {
  grid-column: 1 / -1;
  border: 1.5px solid var(--line);
  border-radius: 14px;
  background: var(--surface);
  overflow: hidden;
  &.open {
    border-color: var(--accent);
  }
}
.fam-head {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 64px;
  padding: 8px 12px;
  border: 0;
  background: none;
  color: var(--text);
  text-align: left;
  cursor: pointer;
}
.fam-thumb,
.fam-pic {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-radius: 10px;
  background: var(--surface-2, var(--bg));
  color: var(--dim);
  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}
.fam-thumb {
  width: 48px;
  height: 48px;
}
.fam-pic {
  width: 44px;
  height: 44px;
}
.fam-emo {
  font-size: 22px;
}
.fam-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.fam-name {
  font-weight: 700;
  font-size: 14px;
}
.fam-sub {
  font-size: 12px;
  color: var(--dim);
}
.fam-n {
  padding: 2px 9px;
  border-radius: 999px;
  background: var(--accent);
  color: var(--accent-ink, #15120e);
  font-size: 12px;
  font-weight: 800;
}
.fam-chev {
  color: var(--dim);
}
.fam-steps {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 0 10px 10px;
}
.fam-line {
  display: flex;
  align-items: center;
  gap: 2px;
  .fam-step {
    flex: 1;
    min-width: 0;
  }
}
.fam-step {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 56px;
  padding: 6px 10px;
  border-radius: 12px;
  border: 1.5px solid var(--line);
  background: var(--surface-2, var(--surface));
  color: var(--text);
  text-align: left;
  cursor: pointer;
  &.on {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, var(--surface));
  }
  &.muted .fam-sname {
    opacity: 0.6;
  }
}
.fam-lvl {
  flex: none;
  width: 26px;
  height: 26px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  border: 1.5px solid var(--accent);
  color: var(--accent);
  font-weight: 800;
  font-size: 13px;
}
.fam-sname {
  flex: 1;
  min-width: 0;
  font-size: 13px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.fam-fav {
  color: var(--accent);
}
.fam-legend {
  margin: 0;
  padding: 6px 12px 2px;
  font-size: 11.5px;
  color: var(--dim);
}
.fam-interest {
  flex: none;
  color: var(--accent);
  font-size: 11px;
  letter-spacing: 1px;
  white-space: nowrap;
}
/* 🚦 Difficulté : vert (facile) · orange · rouge (dur). Les étoiles restent comptées, la couleur n'est qu'un plus. */
.fam-interest.tone-easy {
  color: var(--d1);
}
.fam-interest.tone-medium {
  color: var(--d3);
}
.fam-interest.tone-hard {
  color: var(--d4);
}
.fam-chip {
  flex: none;
  padding: 1px 8px;
  border-radius: 999px;
  border: 1px solid var(--line);
  color: var(--dim);
  font-size: 11px;
  font-weight: 600;
  &.gear {
    border-style: dashed;
  }
}
.fam-ok {
  flex: none;
  color: var(--accent);
}
</style>
