<template>
  <!-- En-tête d'un exo du Défi 360, partagé par l'onglet 🎯 et la fiche du défi.
       UNE ligne quand le nom et l'avancement tiennent côte à côte, DEUX sinon : l'avancement
       passe alors dessous, collé à droite. Le nom n'est jamais tronqué pour lui faire de la
       place (avant, la pastille lui volait la moitié de la ligne et il partait sur deux ou
       trois lignes). Fourchette de reps, conseil de charge et séries restent TOUJOURS sur une
       même ligne : le conseil de charge passe sur deux lignes dans sa case si besoin. -->
  <div class="lh" :class="{ 'lh-can-swap': swappable }">
    <div class="lh-thumb">
      <ExerciseDemo :exercise-id="leg.exercise_id" :name="leg.exercise_name" :size="size">
        <span class="lh-emo">{{ fallback }}</span>
      </ExerciseDemo>
    </div>
    <div class="lh-body">
      <div class="lh-name" :title="leg.exercise_name">
        {{ leg.exercise_name
        }}<span v-if="bodyweight" class="lh-bw" title="Poids du corps (aucun matériel)">🤸</span
        ><HoldMuscleChip :muscle="leg.muscle_primary" :time="legIsHold(leg)" /><span
          v-if="stars"
          class="lh-stars"
          :class="stars.tone ? 'tone-' + stars.tone : ''"
          role="img"
          :title="stars.title"
          :aria-label="stars.title"
          data-test="lh-stars"
          >{{ stars.text }}</span
        >
      </div>
      <!-- Toute la ligne ouvre les séries faites : une cible large, pas une pastille de 20 px. -->
      <button
        class="lh-meta"
        :aria-label="`Séries faites : ${leg.exercise_name}`"
        @click="emit('history')"
      >
        <span class="lh-range" :title="`Fourchette conseillée : ${range}`"
          >🎯 {{ rangeShort }}</span
        >
        <!-- Conseil de charge, relu après chaque série (cf. legLoadAdvice). -->
        <span v-if="load" class="lh-load" :class="load.call" :title="load.title">{{
          load.text
        }}</span>
        <span class="lh-count" :class="{ ok: legComplete(leg) }" :style="{ '--mc': color }">
          {{ legDone(leg) }}/{{ leg.target }} {{ legUnitLabel(leg) }}
          <span v-if="extra > 0" class="lh-extra">+{{ extra }}</span>
        </span>
      </button>
      <!-- Fatigue du groupe : un CONSEIL discret (jamais un grisé — le gris veut déjà dire
           « exo terminé »), avec la raison écrite. Rien quand les muscles sont reposés. -->
      <!-- ↩ Les séries faites AVANT un changement d'unité (« compter autrement ») : conservées, montrées
           à part au lieu d'être fondues dans la nouvelle unité. -->
      <span v-if="beforeSets.length" class="lh-before" data-test="lh-before">
        ↩ Avant le changement : {{ beforeSets.length }} série{{ beforeSets.length > 1 ? 's' : '' }}
        · {{ beforeLabels }}
      </span>
      <span v-if="fatigueText" class="lh-fat" :class="fatigue?.level" :title="fatigueText.title">{{
        fatigueText.text
      }}</span>
    </div>
    <!-- ⇄ Changer d'exo en cours de défi : seulement là où on peut agir (défi en cours). -->
    <button
      v-if="swappable"
      class="lh-swap"
      type="button"
      :aria-label="`Changer d’exo : ${leg.exercise_name}`"
      title="Changer d’exo"
      @click="emit('swap')"
    >
      ⇄
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import ExerciseDemo from './ExerciseDemo.vue';
import HoldMuscleChip from './HoldMuscleChip.vue';
import {
  legComplete,
  legDone,
  legIsHold,
  legLoadAdvice,
  LOAD_ADVICE,
  legRepRange,
  legUnitLabel,
  legBeforeSets,
  setCellLabel,
  type ComboChallenge,
  type ComboLeg,
} from '@/lib/combo';
import { repRangeLabel } from '@/lib/repScheme';
import { comboLegColor } from '@/lib/volume';
import { fatigueLabel, type ExoFatigue } from '@/lib/muscleFatigue';
import {
  exerciseInterest,
  interestKindOf,
  interestStars,
  interestTone,
  INTEREST_LEGEND,
} from '@/data/exerciseInterest';
import type { Objective } from '@/lib/types';

const props = withDefaults(
  defineProps<{
    leg: ComboLeg;
    objective?: Objective | null;
    bodyweight?: boolean;
    size?: number;
    /** Emoji affiché quand l'exo n'a pas d'illustration. */
    fallback?: string;
    /** Défis 360 passés : le conseil de charge s'y rabat quand l'exo n'a pas encore de série. */
    history?: ComboChallenge[];
    /** Affiche le bouton ⇄ « changer d'exo » (défi en cours seulement). */
    swappable?: boolean;
    /** Fatigue des muscles de l'exo (useComboFatigue) : null = pas de conseil. */
    fatigue?: ExoFatigue | null;
  }>(),
  {
    objective: null,
    bodyweight: false,
    size: 38,
    fallback: '💪',
    history: () => [],
    swappable: false,
    fatigue: null,
  },
);
const emit = defineEmits<{ history: []; swap: [] }>();

const range = computed(() =>
  repRangeLabel(legRepRange(props.leg, props.objective), legIsHold(props.leg)),
);
/** Dans la rangée, « reps » est implicite : on garde la place pour le conseil de charge. */
const rangeShort = computed(() => range.value.replace(/ reps$/, ''));
/** Conseil de charge : on ne dit jamais de combien monter, le pas dépend de l'exo. */
const load = computed(() => {
  const a = legLoadAdvice(props.leg, props.history, legRepRange(props.leg, props.objective));
  if (!a) return null;
  const kg = a.weight != null ? `${String(a.weight).replace('.', ',')} kg` : null;
  if (a.call === 'up')
    return {
      call: a.call,
      text: a.assisted ? '🏋️ ↑ moins d’assistance' : kg ? `🏋️ ${kg} ↑ monte` : '🏋️ ↑ plus dur',
      title: a.assisted
        ? 'Tu touches le haut de la fourchette : prends un élastique plus fin, ou passe sans'
        : kg
          ? 'Tu touches le haut de la fourchette : monte la charge'
          : 'Tu touches le haut de la fourchette : ajoute du lest ou une variante plus dure',
    };
  if (a.call === 'down')
    return {
      call: a.call,
      text: a.assisted ? '🏋️ ↓ plus d’assistance' : kg ? `🏋️ ${kg} ↓ allège` : '🏋️ ↓ plus facile',
      title: a.assisted
        ? 'Tu restes sous la fourchette : prends un élastique plus épais'
        : 'Tu restes sous la fourchette : allège la charge',
    };
  if (a.topUp)
    return {
      call: a.call,
      text: `💪 ${a.reps} strictes + élastique`,
      title: `Bravo pour les strictes ! Vise ${a.reps} reps sans aide, puis complète ton volume avec l’élastique`,
    };
  return {
    call: a.call,
    text: kg ? `🏋️ ${kg} · ${a.reps}` : `🏋️ vise ${a.reps}`,
    title: `Garde cette charge et vise ${a.reps} reps (conseil tiré de tes ${LOAD_ADVICE.window} dernières séries à cette charge)`,
  };
});
/** ⭐ Les mêmes étoiles qu'au choix des exos (difficulté colorée, ou marge en charge). */
const stars = computed(() => {
  const id = props.leg.exercise_id;
  const n = exerciseInterest(id);
  if (!n) return null;
  return {
    text: interestStars(n),
    tone: interestTone(id, n),
    title: `${n} étoile${n > 1 ? 's' : ''} sur 3 — ${INTEREST_LEGEND[interestKindOf(id)]}`,
  };
});
const extra = computed(() => legDone(props.leg) - props.leg.target);
/** Couleur du groupe musculaire, celle de l'Équilibre du corps : on relie l'exo à sa barre. */
const color = computed(() => comboLegColor(props.leg));
const fatigueText = computed(() => (props.fatigue ? fatigueLabel(props.fatigue) : null));
// ↩ Séries faites avant un changement d'unité : « 40 s · 40 s » (au plus 6, puis « +N »).
const beforeSets = computed(() => legBeforeSets(props.leg));
const beforeLabels = computed(() => {
  const hold = legIsHold(props.leg);
  const all = beforeSets.value.map((s) => setCellLabel(s, hold));
  return all.length > 6 ? `${all.slice(0, 6).join(' · ')} · +${all.length - 6}` : all.join(' · ');
});
</script>

<style scoped>
.lh {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  column-gap: 10px;
  align-items: center;
}
/* Une 3e colonne seulement si le bouton existe : vide, elle garderait sa gouttière. */
.lh.lh-can-swap {
  grid-template-columns: auto minmax(0, 1fr) auto;
  column-gap: 6px;
}
/* Discret (une icône), mais une cible de 44 px de haut : mains moites en salle. */
.lh-swap {
  width: 34px;
  min-height: 44px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--dim);
  font-size: 18px;
  cursor: pointer;
}
.lh-swap:hover,
.lh-swap:focus-visible {
  color: var(--accent);
}
.lh-thumb {
  display: flex;
  align-items: center;
  justify-content: center;
}
.lh-emo {
  font-size: 22px;
}
/* Le nom garde sa largeur naturelle : c'est l'avancement qui passe à la ligne s'il n'y a
   pas la place, jamais le nom qui se comprime. */
.lh-body {
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 8px;
}
.lh-name {
  flex: 0 1 auto;
  max-width: 100%;
  font-weight: 600;
  font-size: 14.5px;
  line-height: 1.25;
  color: var(--text);
  /* Un nom très long garde deux lignes au plus, sans pousser la carte. */
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.lh-bw {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  margin-left: 6px;
  font-size: 10px;
  line-height: 1;
  vertical-align: 1px;
  border-radius: 50%;
  background: rgba(95, 208, 224, 0.15);
  border: 1px solid #5fd0e0;
}
.lh-stars {
  margin-left: 6px;
  font-size: 11px;
  letter-spacing: 1px;
  white-space: nowrap;
  color: var(--accent);
}
.lh-stars.tone-easy {
  color: var(--d1);
}
.lh-stars.tone-medium {
  color: var(--d3);
}
.lh-stars.tone-hard {
  color: var(--d4);
}
.lh-meta {
  display: flex;
  /* Reps, charge et séries sur UNE ligne : rien ne se replie. */
  flex-wrap: nowrap;
  justify-content: flex-end;
  align-items: center;
  gap: 5px;
  margin: -7px 0 -7px auto;
  /* ⚠️ Jamais `flex: none` : la ligne se calerait sur son contenu et déborderait de
     l'écran dès que le conseil de charge s'allonge (115 px de trop à 344 px, vu au banc).
     Bornée à la largeur disponible, c'est le conseil de charge qui se replie dans sa case. */
  flex: 0 1 auto;
  max-width: 100%;
  padding: 7px 0;
  min-width: 0;
  background: none;
  border: none;
  font-family: inherit;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.lh-range {
  flex: none;
  font-size: 12px;
  font-weight: 600;
  color: var(--accent);
  white-space: nowrap;
}
.lh-load {
  font-size: 12px;
  font-weight: 600;
  color: var(--text);
  font-variant-numeric: tabular-nums;
  /* Le conseil peut être long : il passe sur deux lignes DANS sa case, entre la fourchette
     et les séries, au lieu de pousser la carte ou de replier la rangée. Jamais tronqué :
     c'est l'information qu'on vient lire (« 22,5 k… » ne dit plus rien). */
  flex: 0 1 auto;
  min-width: 0;
  line-height: 1.2;
  text-align: center;
}
.lh-load.up {
  color: var(--d1);
}
.lh-load.down {
  color: var(--d3);
}
.lh-count {
  flex: none;
  padding: 1px 8px;
  border-radius: 999px;
  /* Le contour porte la couleur du groupe musculaire (Équilibre du corps). */
  border: 1.5px solid var(--mc, var(--line));
  background: var(--surface-2);
  font-size: 12px;
  font-weight: 700;
  color: var(--text);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.lh-count.ok {
  color: #15120e;
  background: var(--d1);
}
.lh-extra {
  margin-left: 3px;
  color: var(--d1);
}
.lh-before {
  flex: 1 0 100%;
  font-size: 11.5px;
  line-height: 1.3;
  color: var(--dim);
}
.lh-fat {
  /* Sa propre ligne, sous le nom et l'avancement : elle ne vole la place de personne. */
  flex: 1 0 100%;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.25;
  color: var(--d2);
}
.lh-fat.hot {
  color: var(--d3);
}
.lh-count.ok .lh-extra {
  color: #15120e;
}
</style>
