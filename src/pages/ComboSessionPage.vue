<template>
  <q-page class="combo-session">
    <header class="top">
      <button
        class="iconbtn"
        aria-label="Retour"
        @click="phase === 'run' ? cancel() : backOr(router, '/challenges')"
      >
        ‹
      </button>
      <div class="top-title font-display">Séance · Défi 360</div>
      <div class="top-spacer" />
    </header>

    <div v-if="!c" class="row flex-center q-pa-lg"><q-spinner color="primary" /></div>

    <!-- 🧩 Défi « par groupe » : la séance générée est calée sur des cibles PAR EXO, qui n'existent
         pas ici — on renvoie vers le défi, où chaque exo s'ajoute en un geste. -->
    <div v-else-if="isGroupMode" class="group-note" data-test="group-note">
      <p>
        Ce Défi 360 compte <b>par groupe musculaire</b> : pas de séance générée pour l'instant.
        Ajoute tes séries directement sur les exos de chaque groupe.
      </p>
      <q-btn
        color="primary"
        text-color="dark"
        no-caps
        icon="arrow_back"
        label="Retour au défi"
        @click="backOr(router, `/combo/${c.id}`)"
      />
    </div>

    <!-- Configuration de la séance -->
    <template v-else-if="phase === 'config'">
      <p class="intro">
        Choisis le nombre de séries <b>pour chaque exercice</b>, ou une <b>durée</b> pour les exos
        chronométrés (gainage, chaise…). Chaque série ≈ 40 s d'exécution + le repos choisi.
        <b>Coche</b> les exos à faire dans cette séance (1 série chacun au départ).
      </p>
      <!-- 🎯 Mon quota du jour : ce qu'il manque pour être dans les temps ce soir (plafonné).
           Il coche la liste ci-dessous, qui reste modifiable. -->
      <div v-if="quotaExos" class="express quota" :class="{ on: quotaOn }">
        <div class="ex-head">
          <span class="ex-title font-display">🎯 Mon quota du jour</span>
          <span class="ex-sub"
            >Ce qu'il manque pour être dans les temps ce soir, au plus
            {{ COMBO_QUOTA_MAX_SETS }} séries par exo : le reste de ton retard attend demain</span
          >
        </div>
        <button
          type="button"
          class="chip quota-chip"
          :class="{ on: quotaOn }"
          :aria-pressed="quotaOn"
          @click="applyQuota"
        >
          {{ quotaExos }} exo{{ quotaExos > 1 ? 's' : '' }} · {{ quotaSets }} série{{
            quotaSets > 1 ? 's' : ''
          }}
        </button>
      </div>
      <div v-else-if="c && c.status === 'active'" class="quota-ok">
        ✅ Tu es dans les temps : aucun quota en retard aujourd'hui
      </div>
      <!-- ⚡ Circuit express (v1.271) : N exos qui ne se fatiguent pas entre eux, une série de
           chaque, enchaînées sans repos. Il coche la liste ci-dessous, qui reste modifiable. -->
      <div v-if="expressMax >= 2" class="express" :class="{ on: expressN != null }">
        <div class="ex-head">
          <span class="ex-title font-display">⚡ Circuit express</span>
          <span class="ex-sub"
            >1 série de chaque, enchaînées sans repos, avec des exos qui ne travaillent pas les
            mêmes muscles</span
          >
        </div>
        <div class="chips">
          <button
            v-for="n in EXPRESS_SIZES"
            :key="n"
            type="button"
            class="chip ex-chip"
            :class="{ on: expressN === n }"
            :disabled="n > expressMax"
            :aria-pressed="expressN === n"
            @click="applyExpress(n)"
          >
            {{ n }} exos
          </button>
        </div>
        <div v-if="expressN != null" class="ex-foot">
          <span v-if="expressShort" class="ex-note"
            >{{ expressShort }} exos compatibles seulement aujourd’hui</span
          >
          <button type="button" class="ex-reroll" @click="rerollExpress">
            🎲 Autre combinaison
          </button>
        </div>
      </div>
      <div class="cfg">
        <div class="cfg-lbl">Exercices à faire</div>
        <div v-if="!availableLegs.length" class="empty">Tout est déjà fait cette semaine 🎉</div>
        <div
          v-for="leg in availableLegs"
          :key="leg.exercise_id"
          class="exo-row"
          :class="{ off: !included[leg.exercise_id] }"
        >
          <button
            type="button"
            class="exo-check"
            :class="{ on: included[leg.exercise_id] }"
            :aria-pressed="included[leg.exercise_id]"
            :title="
              included[leg.exercise_id] ? 'Retirer de cette séance' : 'Ajouter à cette séance'
            "
            @click="toggleIncluded(leg.exercise_id)"
          >
            {{ included[leg.exercise_id] ? '☑' : '☐' }}
          </button>
          <div class="exo-main">
            <span class="exo-name" :class="{ struck: !included[leg.exercise_id] }">{{
              leg.exercise_name
            }}</span>
            <HoldMuscleChip :muscle="leg.muscle_primary" :time="legIsHold(leg)" />
            <span class="exo-rem"
              >reste {{ legRemaining(leg) }} {{ legUnitLabel(leg)
              }}<template v-if="legMode(leg) === 'time' && included[leg.exercise_id]">
                · {{ timeSplitLabel(leg) }}</template
              ></span
            >
          </div>
          <div class="stepper">
            <button
              type="button"
              :disabled="
                !included[leg.exercise_id] || (counts[leg.exercise_id] ?? 0) <= stepFor(leg)
              "
              @click="bumpCount(leg.exercise_id, -1)"
            >
              −
            </button>
            <span class="stp-v font-display"
              >{{ countLabel(leg).v }}<span class="stp-u">{{ countLabel(leg).u }}</span></span
            >
            <button
              type="button"
              :disabled="
                !included[leg.exercise_id] || (counts[leg.exercise_id] ?? 0) >= maxCount(leg)
              "
              @click="bumpCount(leg.exercise_id, 1)"
            >
              ＋
            </button>
          </div>
        </div>
      </div>
      <div class="cfg">
        <div class="cfg-lbl">Ordre des séries</div>
        <div class="cfg-hint">
          🧠 Calculé pour toi : les groupes musculaires s’alternent, jamais deux séries de suite sur
          le même, pour arriver frais à chacune.
        </div>
        <ol v-if="previewOrder.length" class="order-list" aria-label="Ordre prévu des séries">
          <li v-for="(name, k) in previewOrder" :key="k" class="order-pill">
            <span class="op-n">{{ k + 1 }}</span>
            <span class="op-name">{{ name }}</span>
          </li>
        </ol>
      </div>
      <div class="cfg">
        <div class="cfg-lbl">Repos entre séries</div>
        <div class="chips">
          <button
            v-for="r in RESTS"
            :key="r"
            class="chip"
            :class="{ on: restSec === r }"
            @click="restSec = r"
          >
            {{ r ? `${r} s` : 'Sans repos' }}
          </button>
        </div>
      </div>
      <div v-if="previewExos > 0" class="preview">
        <b>{{ previewSets }}</b> série{{ previewSets > 1 ? 's' : '' }} · ~{{ previewMinutes }} min ·
        {{ previewExos }} exo{{ previewExos > 1 ? 's' : '' }}
      </div>
      <!-- Rien n'est coché par défaut : l'état vide dit quoi faire, pas « tout est fait ». -->
      <div v-if="previewExos === 0 && availableLegs.length" class="empty">
        Coche les exos à faire pour composer ta séance.
      </div>
      <q-btn
        v-else
        class="full-width q-mt-md"
        color="primary"
        text-color="dark"
        no-caps
        size="lg"
        icon="play_arrow"
        label="Commencer la séance"
        @click="start"
      />
    </template>

    <!-- Runner -->
    <template v-else>
      <div class="run-head">
        <span class="rh-time font-display">{{ elapsedLabel }}</span>
        <span class="rh-sets">{{ validatedCount }}/{{ totalSets }} séries</span>
      </div>
      <div v-if="restLeft > 0" class="rest-banner">Repos · {{ restLeft }} s</div>
      <!-- Série SUIVANTE de l'ordre calculé : c'est elle qui dit où aller. -->
      <button v-if="nextStep" type="button" class="next-banner" @click="goNext">
        <span class="nb-lbl">▶ Suivante</span>
        <span class="nb-exo">{{ session[nextStep.exo]?.exercise_name }}</span>
        <span class="nb-set"
          >série {{ nextStep.set + 1 }}/{{ session[nextStep.exo]?.sets.length }}</span
        >
      </button>
      <div v-if="thenNames.length" class="then-row">
        <span class="then-lbl">Puis</span>
        <span v-for="(name, k) in thenNames" :key="k" class="order-pill">
          <span class="op-name">{{ name }}</span>
        </span>
      </div>

      <div
        v-for="{ exo, i } in listed"
        :key="exo.exercise_id"
        class="s-exo"
        :class="{ next: nextStep?.exo === i }"
      >
        <!-- Vignette animée de l'exécution (toucher = la fiche en grand), comme sur la
             fiche du défi : c'est pendant la séance qu'on a besoin de revoir le geste. -->
        <div class="se-top">
          <ExerciseDemo :exercise-id="exo.exercise_id" :name="exo.exercise_name" :size="56" />
          <div class="se-head">
            <span class="se-name">{{ exo.exercise_name }}</span>
            <HoldMuscleChip :muscle="legOf(exo)?.muscle_primary" :time="!!exo.time" />
            <!-- Fourchette conseillée : c’est ICI qu’elle compte — le seul moment du 360 où
               on lit une consigne AVANT de faire la série. -->
            <span class="se-range">🎯 {{ exoRangeLabel(exo) }}</span>
            <span v-if="exo.weight_kg" class="se-kg">{{ exo.weight_kg }} kg</span>
            <!-- Fatigue du groupe : un conseil, jamais un blocage (même pastille que la fiche). -->
            <span
              v-if="exoFatigueText(i)"
              class="se-fat"
              :class="exoFatigueOf(i)?.level"
              :title="exoFatigueText(i)?.title"
              >{{ exoFatigueText(i)?.text }}</span
            >
          </div>
        </div>
        <!-- 🧱 Lest d'une tenue (planche, chaise, pont fessier) : choisi ici, il part avec la
             prochaine série chronométrée. -->
        <HoldLestStepper
          v-if="exo.time && legOf(exo) && legHoldLoadable(legOf(exo)!)"
          :combo-id="id"
          :leg="legOf(exo)!"
        />
        <!-- Exo de DURÉE (gainage) : chrono ou minuteur (chaque tenue valide une série) au lieu de reps. -->
        <div v-if="exo.time" class="se-sets">
          <HoldTimerButton
            :ref="(el) => setTimerRef(i, el)"
            variant="inline"
            :label="exo.exercise_name"
            :suggested="nextTimeTarget(i)"
            @finish="(sec: number) => validateTimeSet(i, sec)"
          />
          <span class="ec-prog" :class="{ 'set-flash': isFlashExo(i) }"
            >{{ doneCount(i) }}/{{ exo.sets.length }} séries<template v-if="nextTimeTarget(i)">
              · vise {{ nextTimeTarget(i) }} s</template
            ></span
          >
          <button
            class="s-adj"
            :disabled="!canAddSlot(i)"
            :title="canAddSlot(i) ? 'Une série de plus' : 'Objectif de l’exo atteint'"
            @click="addSetSlot(i)"
          >
            ＋
          </button>
          <button
            class="s-adj"
            :disabled="!canRemoveSlot(i)"
            title="Retirer la dernière série (non faite)"
            @click="removeSetSlot(i)"
          >
            −
          </button>
        </div>
        <div v-else class="se-sets">
          <button
            v-for="(reps, j) in exo.sets"
            :key="j"
            class="s-set"
            :class="{
              done: isDone(i, j),
              next: nextStep?.exo === i && nextStep?.set === j,
              'set-flash': flashKey === `${i}-${j}`,
            }"
            @click="validate(i, j, reps)"
          >
            <span v-if="isDone(i, j)">✓ {{ doneReps(i, j) }}</span>
            <template v-else>{{ reps }}</template>
          </button>
          <!-- Ajuster le nb de séries de cet exo (en faire plus / moins). -->
          <button
            class="s-adj"
            :disabled="!canAddSlot(i)"
            :title="canAddSlot(i) ? 'Une série de plus' : 'Objectif de l’exo atteint'"
            @click="addSetSlot(i)"
          >
            ＋
          </button>
          <button
            class="s-adj"
            :disabled="!canRemoveSlot(i)"
            title="Retirer la dernière série (non faite)"
            @click="removeSetSlot(i)"
          >
            −
          </button>
        </div>
      </div>

      <!-- Tout est fait : un tour de plus (une série de chaque exo qui en a encore à faire). -->
      <q-btn
        v-if="canRedoRound"
        class="full-width q-mt-md"
        outline
        color="primary"
        no-caps
        size="lg"
        icon="replay"
        label="Refaire un tour"
        @click="redoRound"
      />
      <q-btn
        class="full-width q-mt-md"
        color="primary"
        text-color="dark"
        no-caps
        size="lg"
        icon="check"
        label="Terminer la séance"
        @click="finish"
      />
      <button class="cancel-btn" @click="cancel">Annuler la séance</button>
    </template>

    <SetLogDialog
      v-model="logOpen"
      :title="logExoName"
      :assistable="logAssistable"
      :hint="logHint"
      :day-count="dayCountOf"
      :demanding="demandingOf"
      :prep="prepOf"
      @mute-demanding="demandingPref.enabled.value = false"
      :initial-reps="logReps"
      :initial-weight="logWeight"
      :initial-assisted="logAssisted"
      :rep-options="logRepOptions"
      :bandable="logAssistable"
      :initial-band="logBand"
      @save="onLogSave"
    />
  </q-page>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted, nextTick, watch } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { backOr, backOrReplace } from '@/lib/nav';
import { useQuasar } from 'quasar';
import { recallWeight, rememberWeight } from '@/lib/weightMemory';
import { useComboStore } from '@/stores/combo';
import { groupDayCount, demandingReminderDue } from '@/lib/comboDayRules';
import { useDemanding } from '@/composables/useDemanding';
import { warmupPrepFor, warmupPrepText } from '@/data/warmupPrep';
import {
  buildComboSessionFromCounts,
  comboMode,
  comboSessionDurationMin,
  legRemaining,
  legsByGroup,
  legUnitLabel,
  legMode,
  legIsHold,
  legHoldLoadable,
  legHoldLest,
  legLastReps,
  comboStepMs,
  comboTimeSets,
  comboDefaultCount,
  legTimePerSet,
  legSetsLeft,
  legLastBand,
  lastEnteredSet,
  exerciseHistorySets,
  ownSets,
  repHabitPicks,
  type ElasticBand,
  comboDayQuota,
  COMBO_QUOTA_MAX_SETS,
  COMBO_TIME_STEP,
  type ComboLeg,
  type ComboSessionExo,
} from '@/lib/combo';
import { logicalToday } from '@/lib/challenges';
import { repRangeLabel, prescribedReps } from '@/lib/repScheme';
import { useProfileStore } from '@/stores/profile';
import { useLibraryStore } from '@/stores/library';
import SetLogDialog from '@/components/SetLogDialog.vue';
import ExerciseDemo from '@/components/ExerciseDemo.vue';
import HoldMuscleChip from '@/components/HoldMuscleChip.vue';
import HoldLestStepper from '@/components/HoldLestStepper.vue';
import HoldTimerButton from '@/components/HoldTimerButton.vue';
import { useProgress } from '@/composables/useProgress';
import { useXpFx, xpRing } from '@/composables/useXpFx';
import { useComboFatigue } from '@/composables/useComboFatigue';
import {
  fatigueLabel,
  displayOrder,
  muscleGroupOf,
  planSessionOrder,
  type FatigueHit,
} from '@/lib/muscleFatigue';
import { pickExpressCircuit } from '@/lib/expressCircuit';

const router = useRouter();
const progress = useProgress();
const xpFx = useXpFx();
const route = useRoute();
const $q = useQuasar();
const combo = useComboStore();
const profileStore = useProfileStore();
const library = useLibraryStore();

const id = String(route.params.id);
const c = computed(() => combo.list.find((x) => x.id === id) ?? null);
const isGroupMode = computed(() => !!c.value && comboMode(c.value) === 'group');

const RESTS = [0, 30, 60, 90];
const EXPRESS_SIZES = [2, 3, 4, 5];

// L'ordre des séries n'est plus un choix (v1.249) : il est calculé (`planSessionOrder`).
const restSec = ref(60);
// ⚡ Circuit express choisi (nb d'exos) et son ordre — déclarés tôt : l'aperçu les lit.
const expressN = ref<number | null>(null);
const expressOrder = ref<string[]>([]);
const phase = ref<'config' | 'run'>('config');

// Exos encore à faire cette semaine (candidats à la séance), par GROUPE puis alphabétique —
// la MÊME règle que la fiche du défi et l'onglet 🎯 (`legsByGroup`).
// ⚠️ Cela ne touche QUE cette liste de cases à cocher : l'ordre des séries DANS la séance
// est CALCULÉ au démarrage (`planSessionOrder`, v1.249), et `counts` est
// indexé par `exercise_id` — trier l'affichage ne déplace donc rien de ce qui a été coché.
const availableLegs = computed(() =>
  legsByGroup((c.value?.legs ?? []).filter((l) => legRemaining(l) > 0)),
);
// Coché = à faire dans la séance ; compteur = nb de séries (mode 'sets'), de reps
// (mode 'reps') OU une DURÉE en secondes (mode 'time', v1.250) par exo. Clé = exercise_id.
const included = reactive<Record<string, boolean>>({});
const counts = reactive<Record<string, number>>({});
// Pas d'incrément selon le mode (1 série, 5 reps, ou 15 s).
function stepFor(leg: ComboLeg): number {
  const m = legMode(leg);
  return m === 'reps' ? 5 : m === 'time' ? COMBO_TIME_STEP : 1;
}
// Plafond dans l'unité de l'exo (séries ou reps restantes).
function maxCount(leg: ComboLeg): number {
  return legRemaining(leg);
}
function bumpCount(exId: string, dir: number) {
  const leg = availableLegs.value.find((l) => l.exercise_id === exId);
  if (!leg) return;
  const step = stepFor(leg);
  const cur = counts[exId] ?? 0;
  const max = maxCount(leg);
  // Plancher = un pas, sauf s'il reste moins (ex. 10 s de gainage) : jamais au-delà du restant.
  counts[exId] = Math.min(max, Math.max(Math.min(step, max), cur + dir * step));
}
// Défaut (v1.262, demandé par l'utilisateur) : rien de coché, UNE série par exo (les reps
// d'une série, ou 30 s en durée) — on coche ce qu'on fait aujourd'hui, puis on ajuste.
function initCounts() {
  for (const leg of availableLegs.value) {
    included[leg.exercise_id] = false;
    counts[leg.exercise_id] = comboDefaultCount(legMode(leg), legLastReps(leg), maxCount(leg));
  }
}
/** Durée d'une série d'un exo de durée (découpe la durée choisie en séries). */
function perSetOf(leg: ComboLeg): number {
  return legTimePerSet(leg, profileStore.profile?.objective);
}
/** Valeur du réglage, affichée : séries « s », reps « r », durée « 45 s » ou « 1:30 min ». */
function countLabel(leg: ComboLeg): { v: string; u: string } {
  const n = counts[leg.exercise_id] ?? 0;
  const m = legMode(leg);
  // ⏱️ Une tenue comptée en séries se règle en séries : « 1 s » se lirait « 1 seconde ».
  if (m !== 'time') return { v: String(n), u: m === 'reps' ? 'r' : legIsHold(leg) ? 'sér.' : 's' };
  return n < 60
    ? { v: String(n), u: 's' }
    : { v: `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`, u: 'min' };
}
/** Comment la durée choisie se découpe : « 2 × 45 s » (ou « 30 s + 25 s » si inégal). */
function timeSplitLabel(leg: ComboLeg): string {
  const sets = comboTimeSets(counts[leg.exercise_id] ?? 0, perSetOf(leg));
  if (!sets.length) return '';
  const first = sets[0]!;
  return sets.every((v) => v === first)
    ? `${sets.length} × ${first} s`
    : sets.map((v) => `${v} s`).join(' + ');
}
// Compteurs pour la construction : exos cochés seulement ; en mode reps on convertit les
// reps voulues en nb de séries (~reps de la dernière série). Une DURÉE passe telle quelle
// (secondes) : `buildComboSessionFromCounts` la découpe en séries.
const buildCounts = computed<Record<string, number>>(() => {
  const out: Record<string, number> = {};
  for (const leg of availableLegs.value) {
    if (!included[leg.exercise_id]) continue;
    const n = counts[leg.exercise_id] ?? 0;
    if (n <= 0) continue;
    out[leg.exercise_id] =
      legMode(leg) === 'reps' ? Math.max(1, Math.ceil(n / Math.max(1, legLastReps(leg)))) : n;
  }
  return out;
});

// Aperçu (avant de commencer) — d'après les compteurs par exo. Les exos d'un circuit express
// passent dans l'ordre du circuit (haut / bas / tronc alternés) : `planSessionOrder` le
// garde à fatigue égale.
const previewSession = computed(() => {
  if (!c.value) return [];
  const built = buildComboSessionFromCounts(
    c.value,
    buildCounts.value,
    profileStore.profile?.objective,
  );
  const rank = (e: ComboSessionExo) => {
    const k = expressOrder.value.indexOf(e.exercise_id);
    return k < 0 ? expressOrder.value.length : k; // hors circuit : après, dans leur ordre
  };
  return [...built].sort((a, b) => rank(a) - rank(b));
});
const previewSets = computed(() => previewSession.value.reduce((a, e) => a + e.sets.length, 0));
const previewMinutes = computed(() => comboSessionDurationMin(previewSession.value, restSec.value));
const previewExos = computed(() => previewSession.value.length);

// Séance générée au démarrage. Les séries validées sont accumulées LOCALEMENT
// (pas d'enregistrement en direct) → on ne commite qu'à la fin (ou au choix à
// l'annulation). Le nb de séries par exo est ajustable pendant la séance.
function exoRangeLabel(e: ComboSessionExo): string {
  return repRangeLabel({ min: e.rep_min, max: e.rep_max }, e.time);
}

const session = ref<ComboSessionExo[]>([]);
/** 📋 L'ordre d'AFFICHAGE des exos, figé au démarrage dans l'ordre d'exécution (le plan se
 *  recalcule après chaque série : la liste, elle, ne doit pas bouger sous le doigt). */
const listOrder = ref<number[]>([]);
const listed = computed(() =>
  listOrder.value.flatMap((i) => (session.value[i] ? [{ exo: session.value[i], i }] : [])),
);
// Séries validées, clé `i-j` → { reps, weight, assisted } saisis par l'utilisateur.
// `at` = l'heure où la série a été faite : elle part au défi telle quelle (sinon toutes les
// séries de la séance porteraient l'heure de l'enregistrement) et nourrit la fatigue.
interface LoggedSet {
  reps: number;
  weight: number | null;
  assisted: boolean;
  band?: ElasticBand | null;
  /** 🧱 Lest (kg) d'une tenue lestable : champ à part, jamais du poids (ni XP ni tonnage). */
  lest?: number;
  at: number;
}
const logged = ref<Record<string, LoggedSet>>({});
const totalSets = computed(() => session.value.reduce((a, e) => a + e.sets.length, 0));
const validatedCount = computed(() => Object.keys(logged.value).length);
function isDone(i: number, j: number) {
  return `${i}-${j}` in logged.value;
}
function doneReps(i: number, j: number) {
  return logged.value[`${i}-${j}`]?.reps ?? 0;
}
// ── Fatigue des groupes : les séries du défi déjà faites aujourd'hui + celles de la séance
// (pas encore enregistrées). Sert à l'ordre des séries et à la pastille de chaque exo.
function legOf(exo: ComboSessionExo | undefined): ComboLeg | undefined {
  return exo ? c.value?.legs.find((l) => l.exercise_id === exo.exercise_id) : undefined;
}
const sessionHits = computed<FatigueHit[]>(() =>
  Object.entries(logged.value).flatMap(([key, v]) => {
    const leg = legOf(session.value[Number(key.split('-')[0])]);
    return leg ? [{ at: v.at, profile: fatigue.legProfile(leg) }] : [];
  }),
);
const fatigue = useComboFatigue(
  computed(() => c.value?.legs ?? []),
  sessionHits,
);

// ── ⚡ Circuit express (v1.271) : la règle vit dans `lib/expressCircuit`. ──
// Le repos choisi avant le circuit, rendu quand on en sort en cochant à la main.
let restBeforeExpress = 60;
// Circuits déjà proposés par « 🎲 Autre combinaison » : on les repousse en dernier recours.
let expressSeen = new Set<string>();
function circuitCands() {
  const obj = profileStore.profile?.objective;
  return availableLegs.value.map((l) => ({
    key: l.exercise_id,
    profile: fatigue.legProfile(l),
    setsLeft: legSetsLeft(l, obj),
  }));
}
function pickCircuit(n: number, avoid?: ReadonlySet<string>): string[] {
  return pickExpressCircuit(circuitCands(), n, {
    load: fatigue.load.value,
    ...(avoid ? { avoid } : {}),
  });
}
/** Le plus grand circuit possible aujourd'hui : au-delà, les pastilles sont grisées. */
const expressMax = computed(() => pickCircuit(EXPRESS_SIZES[EXPRESS_SIZES.length - 1]!).length);
const expressShort = computed(() =>
  expressN.value != null && expressOrder.value.length < expressN.value
    ? expressOrder.value.length
    : 0,
);
function setCircuit(n: number, keys: string[]) {
  quotaOn.value = false;
  for (const leg of availableLegs.value) {
    const on = keys.includes(leg.exercise_id);
    included[leg.exercise_id] = on;
    if (on)
      counts[leg.exercise_id] = comboDefaultCount(legMode(leg), legLastReps(leg), maxCount(leg));
  }
  if (expressN.value == null) restBeforeExpress = restSec.value;
  expressN.value = n;
  expressOrder.value = keys;
  restSec.value = 0;
}
function applyExpress(n: number) {
  const keys = pickCircuit(n);
  if (!keys.length) return;
  expressSeen = new Set(keys);
  setCircuit(n, keys);
}
function rerollExpress() {
  const n = expressN.value;
  if (n == null) return;
  let keys = pickCircuit(n, expressSeen);
  if (!keys.length) return;
  // Plus rien de neuf : on repart du circuit affiché.
  if (keys.every((k) => expressSeen.has(k))) {
    expressSeen = new Set(expressOrder.value);
    keys = pickCircuit(n, expressSeen);
  }
  const same =
    keys.length === expressOrder.value.length && keys.every((k) => expressOrder.value.includes(k));
  if (same) $q.notify({ message: 'Pas d’autre combinaison possible aujourd’hui' });
  for (const k of keys) expressSeen.add(k);
  setCircuit(n, keys);
}
// 🎯 Quota du jour : calculé d'après l'état du défi (ce qu'il manque pour être dans les temps).
const quota = computed(() =>
  c.value ? comboDayQuota(c.value, logicalToday(), profileStore.profile?.objective) : {},
);
const quotaOn = ref(false);
const quotaExos = computed(() => Object.keys(quota.value).length);
/** Nombre de séries du quota (reps et durées ramenées en séries). */
const quotaSets = computed(() =>
  availableLegs.value.reduce((a, l) => {
    const n = quota.value[l.exercise_id];
    if (!n) return a;
    const m = legMode(l);
    const per = m === 'sets' ? 1 : m === 'time' ? perSetOf(l) : Math.max(1, legLastReps(l));
    return a + Math.max(1, Math.ceil(n / per));
  }, 0),
);
function applyQuota() {
  for (const leg of availableLegs.value) {
    const n = quota.value[leg.exercise_id];
    included[leg.exercise_id] = !!n;
    if (n) counts[leg.exercise_id] = Math.min(n, maxCount(leg));
  }
  if (expressN.value != null) {
    expressN.value = null;
    expressOrder.value = [];
    restSec.value = restBeforeExpress;
  }
  quotaOn.value = true;
}
/** Cocher à la main sort du circuit express (la pastille se rallume en en choisissant un). */
function toggleIncluded(exId: string) {
  included[exId] = !included[exId];
  quotaOn.value = false;
  if (expressN.value == null) return;
  expressN.value = null;
  expressOrder.value = [];
  restSec.value = restBeforeExpress;
}
// Les muscles secondaires arrivent après l'ouverture : un circuit tiré avant ne voyait que
// les muscles principaux (pompes + dips seraient passés). On le retire à leur arrivée.
watch(
  () => library.secondaries,
  () => {
    const n = expressN.value;
    if (n != null) applyExpress(n);
  },
);

function exoFatigueOf(i: number) {
  const leg = legOf(session.value[i]);
  return leg && firstOpenSet(i) >= 0 ? fatigue.fatigueOf(leg) : null;
}
function exoFatigueText(i: number) {
  const f = exoFatigueOf(i);
  return f ? fatigueLabel(f) : null;
}
/** Première série non faite d'un exo (-1 si toutes faites). */
function firstOpenSet(i: number): number {
  return session.value[i]?.sets.findIndex((_v: number, j: number) => !isDone(i, j)) ?? -1;
}
/** L'exo de la dernière série faite : la suivante ne travaille pas le même groupe. */
const lastExo = computed(() => {
  let best: { exo: number; at: number } | null = null;
  for (const [key, v] of Object.entries(logged.value))
    if (!best || v.at > best.at) best = { exo: Number(key.split('-')[0]), at: v.at };
  return best?.exo;
});
function profileOfExo(e: ComboSessionExo) {
  const leg = legOf(e);
  return leg ? fatigue.legProfile(leg) : { primary: '', secondaries: [] };
}
/** L'ordre des séries restantes (index d'exo, une entrée par série), CALCULÉ : groupes
 *  alternés, muscles les plus reposés d'abord (`planSessionOrder`). Il tient compte des
 *  séries du défi déjà faites aujourd'hui et se recalcule après chaque série. */
function orderOf(
  exos: readonly ComboSessionExo[],
  remaining: (i: number) => number,
  last?: number,
) {
  const lastE = last == null ? undefined : exos[last];
  return planSessionOrder(
    exos.map((e, i) => ({ key: i, profile: profileOfExo(e), remaining: remaining(i) })),
    {
      hits: fatigue.hits.value,
      now: Math.max(fatigue.now.value, Date.now()),
      stepMs: comboStepMs(restSec.value),
      ...(lastE ? { lastGroup: muscleGroupOf(String(last), profileOfExo(lastE)) } : {}),
    },
  );
}
const plan = computed(() =>
  orderOf(
    session.value,
    (i) => session.value[i]!.sets.filter((_r, j) => !isDone(i, j)).length,
    lastExo.value,
  ),
);
const nextStep = computed(() => {
  const exo = plan.value[0];
  return exo == null ? null : { exo, set: firstOpenSet(exo) };
});
/** Les quelques séries qui suivent la prochaine (pastilles « Puis »). */
const thenNames = computed(() =>
  plan.value.slice(1, 4).map((i) => session.value[i]?.exercise_name ?? ''),
);
/** L'ordre prévu, montré avant de commencer. */
const previewOrder = computed(() =>
  orderOf(previewSession.value, (i) => previewSession.value[i]!.sets.length).map(
    (i) => previewSession.value[i]?.exercise_name ?? '',
  ),
);
/** Les boutons de tenue par exo : « Prochaine série » ouvre celui de l'exo visé. */
const timerRefs = new Map<number, { openPanel: () => void }>();
function setTimerRef(i: number, el: unknown) {
  if (el) timerRefs.set(i, el as { openPanel: () => void });
  else timerRefs.delete(i);
}
function goNext() {
  const st = nextStep.value;
  const exo = st ? session.value[st.exo] : undefined;
  if (!st || !exo) return;
  if (exo.time) timerRefs.get(st.exo)?.openPanel();
  else validate(st.exo, st.set, exo.sets[st.set] ?? 0);
}
function canRemoveSlot(i: number) {
  const exo = session.value[i];
  if (!exo || exo.sets.length === 0) return false;
  return !isDone(i, exo.sets.length - 1); // on ne retire pas une série déjà faite
}
/** Une série de plus ne peut pas dépasser ce qu'il reste avant l'objectif de l'exo : le 360
 *  n'accepte plus de série au-delà (v1.53). Compté dans l'unité de l'exo (séries, ou reps /
 *  secondes planifiées). */
function canAddSlot(i: number): boolean {
  const exo = session.value[i];
  const leg = c.value?.legs.find((l) => l.exercise_id === exo?.exercise_id);
  if (!exo || !leg) return false;
  const planned = legMode(leg) === 'sets' ? exo.sets.length : exo.sets.reduce((a, r) => a + r, 0);
  return planned < legRemaining(leg);
}
function addSetSlot(i: number) {
  const exo = session.value[i];
  if (!exo || !canAddSlot(i)) return;
  exo.sets.push(exo.sets[exo.sets.length - 1] ?? 10); // même reps que la dernière
}
function removeSetSlot(i: number) {
  if (!canRemoveSlot(i)) return;
  session.value[i]!.sets.pop();
}
/** Tout est fait et un exo a encore de quoi faire : « Refaire un tour » (une série de chaque). */
const canRedoRound = computed(
  () =>
    totalSets.value > 0 &&
    validatedCount.value >= totalSets.value &&
    session.value.some((_e, i) => canAddSlot(i)),
);
function redoRound() {
  session.value.forEach((_e, i) => {
    if (canAddSlot(i)) addSetSlot(i);
  });
}

// Chrono séance + repos.
const elapsed = ref(0);
const restLeft = ref(0);
let tick: ReturnType<typeof setInterval> | undefined;
const elapsedLabel = computed(
  () => `${Math.floor(elapsed.value / 60)}:${String(elapsed.value % 60).padStart(2, '0')}`,
);

function start() {
  // Copie profonde des sets (tableaux mutables → ajout/retrait de séries).
  session.value = previewSession.value.map((e) => ({ ...e, sets: [...e.sets] }));
  logged.value = {};
  listOrder.value = displayOrder(plan.value, session.value.length);
  phase.value = 'run';
  tick = setInterval(() => {
    elapsed.value++;
    if (restLeft.value > 0) restLeft.value--;
  }, 1000);
}

// Ouverture du dialogue de saisie (reps + poids + assisté) pour une série.
const logOpen = ref(false);
const logSlot = ref<{ i: number; j: number } | null>(null);
const logExoName = ref('');
const logReps = ref(10);
const logWeight = ref<number | null>(null);
const logAssisted = ref(false);
const logBand = ref<ElasticBand | null>(null);
const logAssistable = ref(false);
const logHint = ref('');
// 🗓️ Plafond du jour (informatif) et 🛡️ rappel « exo exigeant », pour l'exo qu'on saisit.
const logLeg = ref<ComboLeg | null>(null);
const demandingPref = useDemanding();
/** Séries validées dans cette séance (écrites dans le défi seulement à la fin), pour les exos `match`. */
function loggedSets(match: (exo: ComboSessionExo) => boolean): number {
  return Object.keys(logged.value).filter((k) => {
    const exo = session.value[Number(k.split('-')[0])];
    return !!exo && match(exo);
  }).length;
}
const dayCountOf = computed(() => {
  const leg = logLeg.value;
  if (!c.value || !leg) return null;
  const pending = loggedSets((e) => legOf(e)?.slot === leg.slot);
  return groupDayCount(c.value, leg, logicalToday(), pending);
});
const demandingOf = computed(
  () =>
    !!logLeg.value &&
    demandingReminderDue(
      logLeg.value,
      logicalToday(),
      demandingPref.ids.value,
      demandingPref.enabled.value,
      loggedSets((e) => e.exercise_id === logLeg.value?.exercise_id),
    ),
);
/** 🔥 Préparation au poids du corps proposée avec le rappel exigeant. */
const prepOf = computed(() =>
  demandingOf.value && logLeg.value ? warmupPrepText(warmupPrepFor(logLeg.value.exercise_id)) : undefined,
);
const logRepOptions = ref<number[] | undefined>(undefined);

// ✨ Halo sur la série qu'on vient de valider (cette séance n'écrit dans le 360 qu'à la fin : le
// halo du store ne peut pas servir ici, il est local à l'écran).
const flashKey = ref<string | null>(null);
let flashTimer: ReturnType<typeof setTimeout> | undefined;
function flash(key: string) {
  flashKey.value = key;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => (flashKey.value = null), 2200);
}
function isFlashExo(i: number): boolean {
  return flashKey.value?.startsWith(`${i}-`) ?? false;
}
function validate(i: number, j: number, reps: number) {
  const exo = session.value[i];
  if (!exo) return;
  const leg = c.value?.legs.find((l) => l.exercise_id === exo.exercise_id);
  const prev = logged.value[`${i}-${j}`];
  logSlot.value = { i, j };
  logExoName.value = exo.exercise_name;
  // Valeurs de départ : la série déjà saisie ici, sinon la DERNIÈRE saisie de la séance sur cet
  // exo, sinon (première série d'un nouveau défi) la dernière saisie d'un défi précédent.
  let before: LoggedSet | undefined;
  for (let k = j - 1; k >= 0 && !before; k--) before = logged.value[`${i}-${k}`];
  const hist =
    !prev && !before && leg && !ownSets(leg).length
      ? lastEnteredSet(exerciseHistorySets(combo.list, leg.exercise_id))
      : null;
  const seed = prev ?? before ?? (hist ? { ...hist, assisted: !!hist.assisted } : null);
  logReps.value = seed?.reps ?? reps ?? prescribedReps({ min: exo.rep_min, max: exo.rep_max });
  logWeight.value = seed
    ? (seed.weight ??
      (leg?.assistable ? null : (recallWeight(exo.exercise_id) ?? exo.weight_kg ?? null)))
    : (exo.weight_kg ?? recallWeight(exo.exercise_id));
  logAssisted.value = seed?.assisted ?? false;
  logBand.value = seed ? (seed.band ?? null) : leg ? legLastBand(leg) : null;
  logRepOptions.value = repHabitPicks(
    exerciseHistorySets(combo.list, exo.exercise_id),
    exo.rep_min,
    exo.rep_max,
    !!leg && legIsHold(leg),
  );
  logAssistable.value = !!leg?.assistable;
  logHint.value = exoRangeLabel(exo);
  logLeg.value = leg ?? null;
  logOpen.value = true;
}
function onLogSave(v: {
  reps: number;
  weight: number | null;
  assisted: boolean;
  band: ElasticBand | null;
}) {
  const slot = logSlot.value;
  if (!slot) return;
  const key = `${slot.i}-${slot.j}`;
  const prev = logged.value[key];
  const wasDone = !!prev;
  // Corriger une série ne change pas l'heure où elle a été faite.
  logged.value = { ...logged.value, [key]: { ...v, at: prev?.at ?? Date.now() } };
  flash(key);
  if (!wasDone) restLeft.value = restSec.value; // repos après une NOUVELLE série
  if (validatedCount.value >= totalSets.value) {
    $q.notify({ type: 'positive', message: 'Toutes les séries faites 💪' });
  }
}

// ── Exos de DURÉE (gainage) : chaque tenue (chrono ou minuteur) valide une série (secondes) ──
function doneCount(i: number): number {
  const exo = session.value[i];
  if (!exo) return 0;
  return exo.sets.filter((_v: number, j: number) => isDone(i, j)).length;
}
/** Durée visée pour la prochaine série d'un exo de durée (la découpe de la durée choisie). */
function nextTimeTarget(i: number): number | null {
  const j = firstOpenSet(i);
  return j >= 0 ? (session.value[i]?.sets[j] ?? null) : null;
}
// Valide la prochaine série NON faite de l'exo `i` avec `sec` secondes (reps = secondes).
function validateTimeSet(i: number, sec: number) {
  const exo = session.value[i];
  if (!exo || sec <= 0) return;
  let j = exo.sets.findIndex((_v: number, k: number) => !isDone(i, k));
  if (j < 0) {
    exo.sets.push(sec); // toutes faites → série bonus
    j = exo.sets.length - 1;
  }
  // 🧱 Le lest choisi (planche, chaise, pont fessier tenu) part avec la série.
  const lest = legHoldLest(legOf(exo) ?? ({} as ComboLeg));
  logged.value = {
    ...logged.value,
    [`${i}-${j}`]: {
      reps: sec,
      weight: null,
      assisted: false,
      ...(lest > 0 ? { lest } : {}),
      at: Date.now(),
    },
  };
  flash(`${i}-${j}`);
  restLeft.value = restSec.value;
  if (validatedCount.value >= totalSets.value)
    $q.notify({ type: 'positive', message: 'Toutes les séries faites 💪' });
}
// Enregistre au défi toutes les séries validées localement (à la fin / au choix).
// Enregistre les séries PUIS joue les anneaux d'XP (Muscu + Global), comme une séance
// live : le Défi 360 remplit la piste Muscu, sa fin de séance doit le montrer. addSet est
// optimiste (le store change tout de suite), donc l'« après » se lit au tick suivant.
// Sans données de fond chargées, l'« avant » serait faux : on se tait plutôt que de mentir.
async function commitWithXpFx() {
  const ok = progress.ready.value;
  const beforeM = progress.tileSnapshot('disc:musculation'); // tuile d'accueil, pas la piste
  const beforeG = progress.global.value;
  commitLogged();
  if (!ok) return;
  await nextTick();
  xpFx.show([
    xpRing('muscu', '🏋️', 'Muscu', beforeM, progress.tileSnapshot('disc:musculation')),
    xpRing('global', '🌍', 'Global', beforeG, progress.global.value),
  ]);
}
function commitLogged() {
  const today = logicalToday();
  // Dans l'ordre où elles ont été faites : l'ordre des séries d'un exo est celui du suivi.
  const entries = Object.entries(logged.value).sort((a, b) => a[1].at - b[1].at);
  for (const [key, v] of entries) {
    const i = Number(key.split('-')[0]);
    const exo = session.value[i];
    if (exo) {
      combo.addSet(
        id,
        exo.exercise_id,
        today,
        v.reps,
        v.weight,
        v.assisted,
        v.band ?? null,
        v.at,
        v.lest,
      );
      rememberWeight(exo.exercise_id, v.weight); // la fiche du 360 le faisait déjà, pas la séance
    }
  }
}
function finish() {
  const n = validatedCount.value;
  if (n > 0) void commitWithXpFx();
  $q.notify({ type: 'positive', message: `Séance terminée · ${n} série${n > 1 ? 's' : ''}` });
  backOrReplace(router, `/combo/${id}`);
}
function cancel() {
  const n = validatedCount.value;
  if (n === 0) {
    backOrReplace(router, `/combo/${id}`);
    return;
  }
  $q.dialog({
    title: 'Annuler la séance ?',
    message: `Tu as fait ${n} série${n > 1 ? 's' : ''}. Les conserver dans ton Défi 360 ?`,
    ok: { label: 'Conserver', color: 'primary' },
    cancel: { label: 'Jeter', flat: true, color: 'negative' },
  })
    .onOk(() => {
      void commitWithXpFx();
      $q.notify({
        type: 'positive',
        message: `${n} série${n > 1 ? 's' : ''} conservée${n > 1 ? 's' : ''}`,
      });
      backOrReplace(router, `/combo/${id}`);
    })
    .onCancel(() => {
      backOrReplace(router, `/combo/${id}`);
    });
}

onMounted(async () => {
  if (!combo.loaded) await combo.fetchMine().catch(() => undefined);
  initCounts(); // amorce les compteurs par exo (défaut ~2/exo)
});
onUnmounted(() => {
  clearInterval(tick);
});
</script>

<style scoped lang="scss">
.group-note {
  margin-top: 16px;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  font-size: 14px;
}
.combo-session {
  background: var(--bg);
  min-height: 100vh;
  padding: 0 16px 40px;
}
.top {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 0;
}
.iconbtn {
  background: none;
  border: none;
  color: var(--text);
  font-size: 26px;
  cursor: pointer;
  width: 32px;
}
.top-title {
  flex: 1;
  text-align: center;
  font-size: 17px;
  font-weight: 700;
}
.top-spacer {
  width: 32px;
}
.intro {
  font-size: 13px;
  color: var(--dim);
  line-height: 1.5;
}
.cfg {
  margin-bottom: 14px;
}
.cfg-hint {
  font-size: 11.5px;
  color: var(--dim);
  margin-top: 6px;
}
.order-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}
.order-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  min-width: 0;
  padding: 4px 9px 4px 4px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text);
  font-size: 12px;
}
.op-n {
  flex: none;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--accent) 18%, transparent);
  color: var(--accent);
  font-size: 11px;
  font-weight: 700;
  line-height: 18px;
  text-align: center;
}
.op-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.then-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: -4px 0 12px;
}
.then-row .order-pill {
  padding-left: 9px;
  color: var(--dim);
}
.then-lbl {
  font-size: 11.5px;
  color: var(--dim);
}
.next-banner {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 8px;
  width: 100%;
  min-height: 44px;
  margin-bottom: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--accent);
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.nb-lbl {
  color: var(--accent);
  font-weight: 700;
  font-size: 12.5px;
}
.nb-exo {
  flex: 1 1 auto;
  font-weight: 600;
  font-size: 14px;
}
.nb-set {
  font-size: 12px;
  color: var(--dim);
}
.s-exo.next {
  border-color: var(--accent);
}
.s-set.next {
  background: color-mix(in srgb, var(--accent) 22%, transparent);
  box-shadow: 0 0 0 2px var(--accent);
}
.cfg-lbl {
  font-size: 12.5px;
  color: var(--dim);
  margin-bottom: 6px;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.chip {
  padding: 8px 14px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--dim);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.chip.on {
  border-color: var(--accent);
  color: var(--accent);
}
/* ⚡ Circuit express : une tuile en tête, ses pastilles 2·3·4·5 exos. */
.express {
  margin: 12px 0 14px;
  padding: 12px;
  border-radius: 14px;
  border: 1px solid var(--line);
  background: var(--surface);
}
.express.on {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, var(--surface));
}
.ex-head {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-bottom: 10px;
}
.ex-title {
  font-size: 17px;
  color: var(--text);
}
.ex-sub {
  font-size: 12px;
  color: var(--dim);
  line-height: 1.4;
}
.express .chips {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.ex-chip {
  min-height: 44px;
  padding: 8px 4px;
  white-space: nowrap;
}
.quota-chip {
  min-height: 44px;
  width: 100%;
}
.quota-ok {
  margin: 12px 0 14px;
  font-size: 12.5px;
  color: var(--d1);
}
.ex-chip:disabled {
  opacity: 0.35;
  cursor: default;
}
.ex-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-top: 10px;
}
.ex-note {
  font-size: 12px;
  color: var(--dim);
}
.ex-reroll {
  min-height: 44px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: none;
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  margin-left: auto;
}
/* Coche l'exo + nb de séries (ou reps) PAR EXO */
.exo-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface);
  margin-bottom: 6px;
}
.exo-row.off {
  opacity: 0.5;
}
.exo-check {
  flex: none;
  border: none;
  background: none;
  color: var(--dim);
  font-size: 22px;
  line-height: 1;
  cursor: pointer;
  padding: 0;
}
.exo-check.on {
  color: var(--accent);
}
.stp-u {
  font-size: 11px;
  color: var(--dim);
  margin-left: 1px;
}
.exo-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.exo-name {
  font-weight: 600;
  font-size: 14px;
  color: var(--text);
}
.exo-name.struck {
  color: var(--dim);
}
.exo-rem {
  font-size: 11px;
  color: var(--dim);
}
.stepper {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
}
.stepper button {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background: var(--surface-2, #2a241c);
  color: var(--text);
  font-size: 18px;
  cursor: pointer;
}
.stepper button:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
.stp-v {
  min-width: 26px;
  text-align: center;
  font-size: 18px;
  font-weight: 700;
}
.preview {
  font-size: 13px;
  color: var(--text);
  margin-top: 6px;
}
.empty {
  color: var(--dim);
  padding: 16px 0;
  text-align: center;
}
.run-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 8px;
}
.rh-time {
  font-size: 26px;
  font-weight: 800;
  color: var(--accent);
}
.rh-sets {
  font-size: 13px;
  color: var(--dim);
}
.rest-banner {
  background: var(--surface-2);
  border: 1px solid var(--accent);
  border-radius: 10px;
  padding: 8px 12px;
  text-align: center;
  color: var(--accent);
  font-weight: 600;
  margin-bottom: 10px;
}
.s-exo {
  background: var(--surface);
  border: 1px solid var(--line-soft);
  border-radius: 14px;
  padding: 12px 14px;
  margin-bottom: 8px;
}
/* 3 éléments (nom, fourchette, charge) : wrap obligatoire — un nom d’exo long tient
   mal à côté des deux sur un écran plié (~344 px). */
.se-top {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}
.se-head {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 2px 8px;
}
.se-name {
  flex: 1 1 auto;
  font-weight: 600;
  font-size: 14.5px;
  color: var(--text);
}
.se-range {
  font-size: 12px;
  color: var(--accent);
  white-space: nowrap;
}
.se-kg {
  font-size: 11px;
  color: var(--dim);
}
.se-fat {
  flex: 1 0 100%;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--d2);
}
.se-fat.hot {
  color: var(--d3);
}
.se-sets {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.ec-prog {
  font-size: 12.5px;
  color: var(--dim);
  font-variant-numeric: tabular-nums;
}
.s-set {
  min-width: 52px;
  height: 46px;
  border-radius: 10px;
  border: 1px solid var(--accent);
  background: transparent;
  color: var(--accent);
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 16px;
  cursor: pointer;
}
.s-set.done {
  background: var(--d1);
  border-color: var(--d1);
  color: var(--accent-ink, #15120e);
  font-size: 13px;
}
.s-adj {
  min-width: 40px;
  height: 46px;
  border-radius: 10px;
  border: 1px dashed var(--line);
  background: transparent;
  color: var(--dim);
  font-size: 18px;
  font-weight: 700;
  cursor: pointer;
}
.s-adj:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
.cancel-btn {
  display: block;
  margin: 12px auto 0;
  background: none;
  border: none;
  color: var(--dim);
  font-size: 13px;
  text-decoration: underline;
  cursor: pointer;
}
</style>
