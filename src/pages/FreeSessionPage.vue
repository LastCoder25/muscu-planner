<template>
  <q-page class="free-page">
    <header class="top">
      <button class="iconbtn" aria-label="Quitter" @click="quit">‹</button>
      <div class="top-mid">
        <div class="top-title font-display">Séance libre</div>
        <div class="top-sub">
          {{ clock
          }}<template v-if="run">
            · {{ run.exercises.length }} exo{{ run.exercises.length > 1 ? 's' : '' }} · vol
            {{ totalVolume }} kg</template
          >
        </div>
      </div>
      <q-btn
        flat
        round
        dense
        class="hit44"
        icon="stop"
        aria-label="Terminer"
        :disable="!canFinish"
        @click="openFinish"
      />
    </header>

    <!-- État vide -->
    <div v-if="!run || run.exercises.length === 0" class="scroll empty-wrap">
      <div class="empty">
        <q-icon name="fitness_center" size="40px" class="text-dim" />
        <p>Choisis un exercice, fais-le, note ton ressenti, repos… puis l'exercice suivant.</p>
        <button class="cta" @click="openPicker">Choisir un exercice</button>
      </div>
    </div>

    <template v-else>
      <!-- Exos ajoutés (🟩 fait · 🟨 en cours · 🟥 à faire) -->
      <div class="dots">
        <button
          v-for="(e, i) in run.exercises"
          :key="i"
          class="dot"
          :class="{
            cur: i === run.exIndex,
            done: exDone(e),
            todo: i !== run.exIndex && !exDone(e),
          }"
          :aria-label="`Exercice ${i + 1}`"
          @click="goTo(i)"
        >
          {{ i + 1 }}
        </button>
      </div>

      <div ref="scrollEl" class="scroll">
        <div v-if="ex" class="exo">
          <div class="exo-top">
            <ExerciseAnim
              v-if="exAnim"
              :exercise-id="ex.id"
              :size="76"
              :title="ex.name"
              class="exo-img"
            />
            <img v-else-if="exImg" :src="exImg" :alt="ex.name" class="exo-img" />
            <div class="exo-id">
              <div class="exo-name font-display">{{ ex.name }}</div>
              <div class="exo-meta">
                <span v-if="ex.muscle_primary" class="chip">{{ ex.muscle_primary }}</span>
                <span v-if="ex.unilateral" class="chip uni">par côté</span>
                <span v-if="ex.equipment" class="chip">{{ ex.equipment }}</span>
              </div>
            </div>
          </div>

          <!-- 🏋️ LE CONSEIL DU MOTEUR (v0.1105). ⚠️ Il DIT la consigne autant que le
               verdict : sans la fourchette, « +2,5 kg » tombe du ciel — et sans le verdict,
               on ne saurait pas qu'on tourne en rond depuis trois séances. -->
          <div v-if="advice" class="advice">
            <span class="adv-range">🎯 {{ repRangeLabel(advice.range, isTimeEx) }}</span>
            <span v-if="adviceText" class="adv-verdict" :class="adviceText.tone">
              {{ adviceText.text }}
            </span>
            <span v-if="adviceIsNew" class="adv-new">première fois</span>
          </div>

          <!-- Progression des séries (🟩 faite · 🟨 en cours · 🟥 à faire) -->
          <div v-if="ex.sets.length" class="set-tiles">
            <div
              v-for="(s, i) in ex.sets"
              :key="s.uid ?? i"
              class="stile"
              :class="s.done ? 'done' : i === curSetIndex ? 'cur' : 'todo'"
            >
              {{ i + 1 }}
            </div>
          </div>

          <!-- Timer de repos -->
          <div v-if="resting" class="timer">
            <div class="timer-label">Repos en cours</div>
            <div class="ring-wrap">
              <svg width="170" height="170" viewBox="0 0 184 184">
                <circle class="ring-bg" cx="92" cy="92" r="82" />
                <circle
                  class="ring-fg"
                  cx="92"
                  cy="92"
                  r="82"
                  stroke-dasharray="515"
                  :stroke-dashoffset="515 * (1 - ringFrac)"
                />
              </svg>
              <div class="ring-num">
                <div class="ring-time font-display">{{ restDisplay }}</div>
              </div>
            </div>
            <div class="timer-btns">
              <button class="tbtn skip" @click="skipRest">Terminer le repos</button>
            </div>
          </div>

          <!-- Séries -->
          <div class="sec-h">
            <span>Séries</span>
            <div class="vol">
              Volume <b>{{ volume }}</b> kg
            </div>
          </div>
          <div
            v-for="(s, i) in ex.sets"
            :key="s.uid ?? i"
            class="set"
            :class="{ done: s.done, cur: i === curSetIndex, noload: !showLoad }"
          >
            <div class="set-idx font-display">{{ i + 1 }}</div>
            <div v-if="showLoad">
              <div class="cell-lbl">{{ ex.bodyweight ? 'Lest' : 'Charge' }}</div>
              <div class="val-line">
                <button
                  v-if="i === curSetIndex || i === editIdx"
                  class="stepper"
                  @click="adj(s, 'load_kg', -2.5)"
                >
                  −
                </button>
                <input
                  v-if="i === curSetIndex || i === editIdx"
                  v-model.number="s.load_kg"
                  type="number"
                  inputmode="decimal"
                  min="0"
                  step="0.5"
                  class="valin font-display"
                  aria-label="Charge en kg"
                  @change="live.persist()"
                />
                <div v-else class="val font-display">{{ s.load_kg }}<small>kg</small></div>
                <button
                  v-if="i === curSetIndex || i === editIdx"
                  class="stepper"
                  @click="adj(s, 'load_kg', 2.5)"
                >
                  +
                </button>
              </div>
            </div>
            <div>
              <div class="cell-lbl">{{ isTimeEx ? 'Sec' : 'Reps' }}</div>
              <div class="val-line">
                <button
                  v-if="i === curSetIndex || i === editIdx"
                  class="stepper"
                  @click="adj(s, 'reps', isTimeEx ? -5 : -1)"
                >
                  −
                </button>
                <input
                  v-if="i === curSetIndex || i === editIdx"
                  v-model.number="s.reps"
                  type="number"
                  inputmode="numeric"
                  min="0"
                  class="valin font-display"
                  :aria-label="isTimeEx ? 'Secondes' : 'Répétitions'"
                  @change="live.persist()"
                />
                <div v-else class="val font-display">{{ s.reps }}</div>
                <button
                  v-if="i === curSetIndex || i === editIdx"
                  class="stepper"
                  @click="adj(s, 'reps', isTimeEx ? 5 : 1)"
                >
                  +
                </button>
              </div>
              <!-- ⏱ Une tenue : chrono ou minuteur (départ différé) qui remplit les secondes. -->
              <HoldTimerButton
                v-if="isTimeEx && (i === curSetIndex || i === editIdx)"
                variant="chip"
                :label="ex.name"
                @finish="(sec: number) => setHeld(s, sec)"
              />
            </div>
            <div>
              <button
                v-if="i === editIdx"
                class="okedit"
                aria-label="Terminer la modification"
                @click="editIdx = -1"
              >
                ✓
              </button>
              <button
                v-else-if="s.done"
                class="dpill editable"
                :class="'d' + (s.difficulty || 2)"
                aria-label="Modifier la série"
                @click="editIdx = i"
              >
                {{ s.difficulty || '✎' }}
              </button>
              <button
                v-else-if="i === curSetIndex && ex.sets.length > 1"
                class="rm"
                aria-label="Retirer la série"
                @click="live.removeSet(i)"
              >
                ✕
              </button>
            </div>
            <div v-if="i === editIdx" class="edit-diff">
              <span class="edit-lbl">Difficulté</span>
              <button
                v-for="d in DIFFS"
                :key="d.n"
                class="ediff"
                :class="['d' + d.n, { sel: s.difficulty === d.n }]"
                @click="
                  s.difficulty = d.n;
                  live.persist();
                "
              >
                {{ d.n }}
              </button>
              <button
                v-if="ex.sets.length > 1"
                class="ediff rm"
                aria-label="Supprimer la série"
                @click="removeAt(i)"
              >
                ✕
              </button>
            </div>
          </div>

          <!-- Ressenti de la série courante (après l'avoir faite) -->
          <!-- Ressenti de la série VALIDÉE (pendant le repos / une fois faite) -->
          <div v-if="rateTarget" class="comment">
            <div class="comment-head">
              <span>Ressenti de la série faite</span><em>optionnel</em>
            </div>
            <div class="diff-row">
              <button
                v-for="d in DIFFS"
                :key="d.n"
                class="diff-btn"
                :class="['d' + d.n, { sel: rateTarget.difficulty === d.n }]"
                @click="
                  rateTarget.difficulty = d.n;
                  live.persist();
                "
              >
                <b>{{ d.n }}</b
                ><span>{{ d.label }}</span>
              </button>
            </div>
            <div v-if="showRir" class="rir-row">
              <span class="rir-lbl">RIR (reps en réserve)</span>
              <q-input
                v-model.number="rateTarget.rir"
                type="number"
                dense
                filled
                class="rir-input"
                @update:model-value="live.persist()"
              />
            </div>
            <div class="cbox">
              <textarea
                v-model="rateTarget.comment"
                class="cfield"
                aria-label="Commentaire de la série"
                placeholder="Note libre (optionnel)…"
                @change="live.persist()"
              />
              <button
                class="mic"
                :class="{ rec: recording }"
                aria-label="Dictée"
                @click="toggleMic"
              >
                🎤
              </button>
            </div>
          </div>

          <button v-if="!curSet" class="addset" @click="addSeries">+ Ajouter une série</button>
        </div>
      </div>

      <!-- CTA collant -->
      <div class="cta-wrap">
        <button v-if="curSet" class="cta" @click="validateSet">Valider la série</button>
        <template v-else>
          <button v-if="resting" class="cta ghost" @click="skipRest">Terminer le repos</button>
          <button class="cta" @click="openPicker">Exercice suivant</button>
        </template>
      </div>
    </template>

    <!-- Picker d'exercices -->
    <q-dialog v-model="pickerOpen" position="bottom">
      <div class="sheet">
        <div class="grab" />
        <div class="picker-head">
          <h3 class="font-display">Ajouter un exercice</h3>
          <div class="view-toggle">
            <button
              :class="{ on: pickerView === 'list' }"
              aria-label="Liste"
              @click="setView('list')"
            >
              <q-icon name="view_list" size="18px" />
            </button>
            <button
              :class="{ on: pickerView === 'tiles' }"
              aria-label="Tuiles"
              @click="setView('tiles')"
            >
              <q-icon name="grid_view" size="18px" />
            </button>
          </div>
        </div>
        <q-input
          v-model="search"
          filled
          dense
          placeholder="Rechercher…"
          class="q-mb-sm"
          clearable
        />
        <div class="mus-filter">
          <button class="mchip" :class="{ on: muscleFilter === '' }" @click="muscleFilter = ''">
            Tous
          </button>
          <button
            v-for="m in MUSCLE_GROUPS"
            :key="m"
            class="mchip"
            :class="{ on: muscleFilter === m }"
            @click="muscleFilter = m"
          >
            {{ m }}
          </button>
        </div>
        <div v-if="picked.length" class="picked-note">
          {{ picked.length }} exo{{ picked.length > 1 ? 's' : '' }} ajouté{{
            picked.length > 1 ? 's' : ''
          }}
        </div>
        <div v-if="loadingLib" class="row flex-center q-pa-md"><q-spinner color="primary" /></div>

        <div v-else-if="pickerView === 'tiles'" class="tiles">
          <button
            v-for="{ ex: e, tag } in filteredLib"
            :key="e.id"
            class="tile"
            :style="{ borderTopColor: exColor(e) }"
            @click="pick(e)"
          >
            <img
              v-if="exerciseImage(e.id)"
              :src="exerciseImage(e.id)"
              :alt="e.name"
              class="tile-img"
              loading="lazy"
            />
            <span
              v-else
              class="tile-badge"
              :style="{ background: exColor(e) + '22', color: exColor(e) }"
              ><q-icon :name="exIcon(e)" size="26px"
            /></span>
            <div class="tile-name">
              <span v-if="tag" class="pk-tag">{{ tag === 'fav' ? '★' : '🕘' }}</span
              >{{ e.name }}
            </div>
            <div v-if="e.muscle_primary" class="tile-mus" :style="{ color: exColor(e) }">
              {{ e.muscle_primary }}
            </div>
            <q-icon
              name="info_outline"
              size="18px"
              class="tile-info"
              role="button"
              aria-label="Fiche"
              @click.stop="openExercise(e.id)"
            />
          </button>
        </div>

        <template v-else>
          <button v-for="{ ex: e, tag } in filteredLib" :key="e.id" class="alt" @click="pick(e)">
            <span class="alt-badge" :style="{ background: exColor(e) + '22', color: exColor(e) }"
              ><q-icon :name="exIcon(e)" size="20px"
            /></span>
            <div class="alt-main">
              <div class="alt-name">
                <span v-if="tag" class="pk-tag">{{ tag === 'fav' ? '★' : '🕘' }}</span
                >{{ e.name }}
              </div>
              <div class="alt-meta">
                {{ e.muscle_primary
                }}<template v-if="e.equipment"> · {{ equipmentLabel(e.equipment) }}</template>
              </div>
            </div>
            <q-icon
              name="info_outline"
              size="20px"
              color="grey-6"
              class="alt-info"
              role="button"
              aria-label="Fiche"
              @click.stop="openExercise(e.id)"
            />
            <div class="alt-go">+</div>
          </button>
        </template>

        <button v-if="picked.length" class="cta q-mt-sm" @click="pickerOpen = false">
          Terminé ({{ picked.length }})
        </button>
      </div>
    </q-dialog>

    <!-- Quitter la séance libre : pause / terminer / annuler -->
    <q-dialog v-model="quitOpen" position="bottom">
      <div class="sheet">
        <div class="grab" />
        <h3 class="font-display">Quitter la séance</h3>
        <p class="muted">Que veux-tu faire ?</p>
        <button class="cta ghost q-mb-sm" @click="pauseSession">
          Mettre en pause<small> (reprendre plus tard)</small>
        </button>
        <button v-if="canFinish" class="cta q-mb-sm" @click="finishFromQuit">
          Terminer et enregistrer
        </button>
        <button
          class="cta danger"
          @click="
            quitOpen = false;
            cancelFree();
          "
        >
          Annuler la séance
        </button>
        <button class="skip" @click="quitOpen = false">Continuer la séance</button>
      </div>
    </q-dialog>

    <!-- Fin de séance -->
    <q-dialog v-model="finishOpen" position="bottom">
      <div class="sheet">
        <div class="grab" />
        <h3 class="font-display">Fin de séance</h3>
        <p class="muted">Comment était la séance ?</p>
        <div class="diff-row">
          <button
            v-for="d in DIFFS"
            :key="d.n"
            class="diff-btn"
            :class="['d' + d.n, { sel: globalDiff === d.n }]"
            @click="globalDiff = d.n"
          >
            <b>{{ d.n }}</b
            ><span>{{ d.label }}</span>
          </button>
        </div>
        <textarea
          v-model="globalComment"
          class="cfield"
          aria-label="Commentaire global"
          placeholder="Commentaire global (optionnel)"
        />
        <button class="cta q-mt-md" :disabled="saving" @click="finish">
          {{ saving ? 'Enregistrement…' : 'Enregistrer' }}
        </button>
      </div>
    </q-dialog>
  </q-page>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import { useQuasar } from 'quasar';
import { useAuthStore } from '@/stores/auth';
import { useProfileStore } from '@/stores/profile';
import { useLiveStore, type LiveSet, type LiveExercise } from '@/stores/live';
import { useLogsStore } from '@/stores/logs';
import { useLibraryStore, type ExerciseRow } from '@/stores/library';
import { setAdvice, instancesOf, verdictLabel, type SetAdvice } from '@/lib/progression';
import { holdLoadable, isTimeExercise, workTonnage } from '@/lib/loadedHold';
import { repRangeForExercise, repRangeLabel } from '@/lib/repScheme';
import { exerciseImage, exerciseFrames } from '@/data/exerciseImages';
import { groupVariantFamiliesBy } from '@/data/combo';
import ExerciseAnim from '@/components/ExerciseAnim.vue';
import HoldTimerButton from '@/components/HoldTimerButton.vue';
import {
  equipmentLabel,
  isUnloadedEquipment,
  pickerOrder,
  recentExerciseIds,
} from '@/lib/freePicker';

const router = useRouter();
const $q = useQuasar();
const auth = useAuthStore();
const profileStore = useProfileStore();
const live = useLiveStore();
const logs = useLogsStore();
const libraryStore = useLibraryStore();

const DIFFS = [
  { n: 1, label: 'Facile' },
  { n: 2, label: 'Modéré' },
  { n: 3, label: 'Dur' },
  { n: 4, label: 'Max' },
];

const run = computed(() => live.run);
const ex = computed(() => live.current);
const exImg = computed(() => (ex.value ? exerciseImage(ex.value.id) : undefined));
const exAnim = computed(() => (ex.value ? !!exerciseFrames(ex.value.id) : false));
const curSetIndex = computed(() => ex.value?.sets.findIndex((s) => !s.done) ?? -1);
const curSet = computed(() => (curSetIndex.value >= 0 ? ex.value!.sets[curSetIndex.value]! : null));
// Série la plus récemment validée — c'est elle qu'on note (pendant le repos / une fois faite).
const lastDone = computed(() => {
  const done = ex.value?.sets.filter((s) => s.done) ?? [];
  return done.length ? done[done.length - 1]! : null;
});
// Bloc « ressenti » visible quand une série vient d'être validée (repos) ou quand tout est fait.
const rateTarget = computed(() => (resting.value || !curSet.value ? lastDone.value : null));
const volume = computed(() =>
  ex.value
    ? workTonnage(
        ex.value.sets.filter((s) => s.done),
        isTimeEx.value,
      )
    : 0,
);
const totalVolume = computed(() =>
  run.value
    ? run.value.exercises.reduce(
        (a, e) =>
          a +
          workTonnage(
            e.sets.filter((s) => s.done),
            isTimeExercise(e),
          ),
        0,
      )
    : 0,
);
const showRir = computed(() => profileStore.levelConfig?.effort_signal === 'rir');
/** Le conseil du moteur, par exercice ajouté — gardé pour le DIRE tant qu'on est dessus.
 *  ⚠️ Calculé À L'AJOUT et non à l'affichage : il juge les séances PASSÉES, et le
 *  recalculer pendant qu'on travaille le ferait changer sous les yeux du joueur. */
const advices = ref<Record<string, SetAdvice>>({});
const advice = computed(() => (ex.value ? advices.value[ex.value.id] : undefined));
/** ⚠️ Rien à DIRE quand l'exercice n'a jamais été fait : `verdictLabel` annoncerait
 *  « maintenu », ce qui laisserait croire à une décision alors qu'il n'y a aucune séance
 *  à juger. C'est `window === 0` — donc aucune instance — qui le distingue. */
const adviceText = computed(() => {
  const a = advice.value;
  return a && a.verdict.window > 0 ? verdictLabel(a.verdict, isTimeEx.value) : null;
});
const adviceIsNew = computed(() => !!advice.value && advice.value.verdict.window === 0);
const isTimeEx = computed(() => ex.value?.planned.unit === 'time');
/** Le stepper de charge/lest : un exo au temps n'en a que s'il accepte un lest. */
const showLoad = computed(() => !isTimeEx.value || holdLoadable(ex.value?.id));
const canFinish = computed(
  () => !!run.value && run.value.exercises.some((e) => e.sets.some((s) => s.done)),
);
function exDone(e: LiveExercise) {
  return e.sets.length > 0 && e.sets.every((s) => s.done);
}

const scrollEl = ref<HTMLElement | null>(null);
// Série en cours de modification (corriger une série déjà faite).
const editIdx = ref(-1);
function removeAt(i: number) {
  live.removeSet(i);
  editIdx.value = -1;
}
function scrollTop() {
  nextTick(() => scrollEl.value?.scrollTo({ top: 0, behavior: 'smooth' })).catch(() => undefined);
}

// ── Horloge globale ─────────────────────────────────────
const now = ref(Date.now());
let clockInt: ReturnType<typeof setInterval> | undefined;
const clock = computed(() => {
  if (!run.value) return '0:00';
  const sec = Math.max(
    0,
    Math.floor((now.value - new Date(run.value.started_at).getTime()) / 1000),
  );
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
});

// ── Chrono de repos (compte à la hausse : on ne fixe pas la durée à l'avance) ──
const resting = ref(false);
const restElapsed = ref(0);
let restInt: ReturnType<typeof setInterval> | undefined;
const restDisplay = computed(
  () => `${Math.floor(restElapsed.value / 60)}:${String(restElapsed.value % 60).padStart(2, '0')}`,
);
// Anneau indicatif : se remplit sur ~3 min puis reste plein.
const ringFrac = computed(() => Math.min(restElapsed.value / 180, 1));
function startRest() {
  resting.value = true;
  restElapsed.value = 0;
  clearInterval(restInt);
  restInt = setInterval(() => {
    restElapsed.value++;
  }, 1000);
  scrollTop();
}
function skipRest() {
  clearInterval(restInt);
  resting.value = false;
}

// ── Séries ──────────────────────────────────────────────
function adj(s: LiveSet, key: 'load_kg' | 'reps', d: number) {
  s[key] = Math.max(0, Math.round((s[key] + d) * 10) / 10);
  live.persist();
}
/** ⏱ La tenue chronométrée remplit les secondes de la série ; on la valide ensuite comme les autres. */
function setHeld(s: LiveSet, sec: number) {
  s.reps = Math.max(0, Math.round(sec));
  live.persist();
}
function validateSet() {
  const s = curSet.value;
  if (!s) return;
  s.done = true; // pas de note requise : on note pendant le repos
  editIdx.value = -1;
  live.persist();
  startRest();
}
function addSeries() {
  skipRest();
  editIdx.value = -1;
  live.addSet();
  scrollTop();
}
function goTo(i: number) {
  skipRest();
  editIdx.value = -1;
  live.goToExercise(i);
  scrollTop();
}

// ── Picker bibliothèque ─────────────────────────────────
const pickerOpen = ref(false);
const search = ref('');
const lib = ref<ExerciseRow[]>([]);
const loadingLib = ref(false);
const MUSCLE_GROUPS = [
  'pectoraux',
  'dos',
  'épaules',
  'biceps',
  'triceps',
  'quadriceps',
  'ischio-jambiers',
  'mollets',
  'abdominaux',
];
const muscleFilter = ref('');
const picked = ref<string[]>([]); // exos ajoutés pendant l'ouverture du picker
function openPicker() {
  picked.value = [];
  pickerOpen.value = true;
}
const VIEW_KEY = 'muscu:free:pickerView';
const pickerView = ref<'list' | 'tiles'>(
  localStorage.getItem(VIEW_KEY) === 'tiles' ? 'tiles' : 'list',
);
function setView(v: 'list' | 'tiles') {
  pickerView.value = v;
  localStorage.setItem(VIEW_KEY, v);
}
const filteredLib = computed(() => {
  const n = search.value.trim().toLowerCase();
  let base = lib.value;
  if (muscleFilter.value) base = base.filter((e) => e.muscle_primary === muscleFilter.value);
  if (n)
    base = base.filter(
      (e) => e.name.toLowerCase().includes(n) || (e.muscle_primary ?? '').toLowerCase().includes(n),
    );
  // ★ Favoris puis 🕘 faits récemment devant (audit 2026-10-15) : on retrouve ses exos
  // habituels sans les chercher parmi la centaine de la bibliothèque.
  // 🧩 Les variantes à côté de leur exo de base : on regroupe AVANT de couper à 60.
  return groupVariantFamiliesBy(
    pickerOrder(
      base,
      profileStore.profile?.favorite_exercises ?? [],
      recentExerciseIds(logs.all.map((r) => r.payload)),
    ),
    (x) => x.ex.id,
  ).slice(0, 60);
});
function exIcon(e: ExerciseRow): string {
  const q = (e.equipment ?? '').toLowerCase();
  if (/barre|barbell/.test(q)) return 'mdi-weight-lifter';
  if (/halter|dumbbell/.test(q)) return 'mdi-dumbbell';
  if (/kettlebell/.test(q)) return 'mdi-kettlebell';
  if (/machine/.test(q)) return 'mdi-cog';
  if (/poulie|cable|câble/.test(q)) return 'mdi-vector-line';
  if (/élast|elast|band/.test(q)) return 'mdi-arrow-expand-horizontal';
  if (/corps|poids du corps|bodyweight/.test(q)) return 'mdi-human-handsup';
  return 'mdi-dumbbell';
}
const MUSCLE_COLORS: Record<string, string> = {
  pectoraux: '#FF6A45',
  épaules: '#FFB23F',
  triceps: '#C6D24A',
  biceps: '#7BC86C',
  dos: '#46C7F0',
  quadriceps: '#B388FF',
  'ischio-jambiers': '#8E5CF0',
  mollets: '#57D996',
  abdominaux: '#FF4D6D',
};
function exColor(e: ExerciseRow): string {
  return MUSCLE_COLORS[(e.muscle_primary ?? '').toLowerCase()] ?? '#9A8F7E';
}
/**
 * 🏋️ CE QUE LE MOTEUR CONSEILLE pour cet exercice (v0.1105).
 *
 * ⚠️ La séance libre ouvrait à **0 kg et 8 reps en dur** : elle ne relisait RIEN de la
 * dernière fois, donc double progression, plateau et décharge ne s'y appliquaient jamais —
 * alors que c'est ainsi qu'on s'entraîne vraiment. Le moteur, lui, savait tout dire.
 *
 * ⚠️ La fourchette vient de l'OBJECTIF du profil et de la nature de l'exo
 * (`repRangeForExercise`) : c'est elle qui rend le verdict sensé, faute de plan.
 */
function adviceFor(e: ExerciseRow): SetAdvice {
  const range = repRangeForExercise(profileStore.profile?.objective, {
    time: e.unit === 'time',
    muscle_primary: e.muscle_primary,
    id: e.id,
  });
  return setAdvice({
    instances: instancesOf(
      e.id,
      logs.all.map((r) => r.payload),
    ),
    range,
    scheme: profileStore.levelConfig?.default_progression ?? 'double',
    musclePrimary: e.muscle_primary,
    bodyweight: isUnloadedEquipment(e.equipment),
    holdLoadable: holdLoadable(e.id),
  });
}
function pick(e: ExerciseRow) {
  const a = adviceFor(e);
  advices.value[e.id] = a;
  live.addExercise({
    id: e.id,
    name: e.name,
    muscle_primary: e.muscle_primary ?? undefined,
    equipment: e.equipment ?? undefined,
    unit: e.unit ?? undefined,
    unilateral: e.unilateral ?? undefined,
    start: { load: a.load, reps: a.reps },
  });
  skipRest();
  editIdx.value = -1;
  live.goToExercise(run.value!.exercises.length - 1);
  picked.value.push(e.id); // multi-ajout : le picker reste ouvert, « Terminé » ferme
  $q.notify({ type: 'positive', message: `${e.name} ajouté`, timeout: 800 });
}
async function openExercise(id: string) {
  pickerOpen.value = false;
  await router.push(`/exercise/${id}`);
}

// ── Dictée (Web Speech API) ─────────────────────────────
const recording = ref(false);
interface SpeechRec {
  lang: string;
  interimResults: boolean;
  start(): void;
  stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
}
let rec: SpeechRec | null = null;
function toggleMic() {
  const w = globalThis as unknown as {
    webkitSpeechRecognition?: new () => SpeechRec;
    SpeechRecognition?: new () => SpeechRec;
  };
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Ctor) {
    $q.notify({ type: 'warning', message: 'Dictée non supportée par ce navigateur.' });
    return;
  }
  if (recording.value) {
    rec?.stop();
    return;
  }
  rec = new Ctor();
  rec.lang = 'fr-FR';
  rec.interimResults = false;
  rec.onresult = (e) => {
    const txt = e.results[e.results.length - 1]?.[0]?.transcript ?? '';
    if (curSet.value) {
      curSet.value.comment = (curSet.value.comment ? curSet.value.comment + ' ' : '') + txt.trim();
      live.persist();
    }
  };
  rec.onend = () => {
    recording.value = false;
  };
  recording.value = true;
  rec.start();
}

// ── Fin / annulation ────────────────────────────────────
const finishOpen = ref(false);
const globalDiff = ref(0);
const globalComment = ref('');
const saving = ref(false);
function openFinish() {
  if (!canFinish.value) return;
  skipRest();
  finishOpen.value = true;
}
async function finish() {
  const userId = auth.user?.id;
  if (!userId) return;
  saving.value = true;
  try {
    const log = live.buildLog({
      difficulty: globalDiff.value,
      comment: globalComment.value.trim(),
    });
    await logs.insert(userId, log);
    live.clear();
    await router.push(`/bilan/${log.id}`);
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : 'Échec.' });
  } finally {
    saving.value = false;
  }
}
function cancelFree() {
  $q.dialog({
    title: 'Annuler la séance',
    message: 'La séance libre en cours sera supprimée (rien ne sera enregistré). Continuer ?',
    cancel: { label: 'Retour', flat: true },
    ok: { label: 'Annuler la séance', color: 'negative' },
  }).onOk(() => {
    live.clear();
    router.push('/').catch(() => undefined);
  });
}
const quitOpen = ref(false);
async function quit() {
  // Retour : si une séance est en cours, proposer pause / terminer / annuler.
  if (run.value && run.value.exercises.length > 0) {
    quitOpen.value = true;
    return;
  }
  await router.push('/');
}
async function pauseSession() {
  // Met en pause : l'état reste sauvegardé (reprise via la bannière d'accueil).
  quitOpen.value = false;
  await router.push('/');
}
function finishFromQuit() {
  quitOpen.value = false;
  openFinish();
}

onMounted(async () => {
  live.startFree(true);
  clockInt = setInterval(() => {
    now.value = Date.now();
  }, 1000);
  loadingLib.value = true;
  try {
    lib.value = await libraryStore.fetchAll();
  } catch {
    $q.notify({ type: 'negative', message: 'Bibliothèque indisponible.' });
  } finally {
    loadingLib.value = false;
  }
  // 🏋️ L historique sert le conseil de progression (setAdvice). ⚠️ En tâche de fond et
  // APRÈS la bibliothèque : sans lui on ouvre à 0 kg comme avant, avec lui on ouvre à ce
  // que le moteur décide — mais jamais au prix d un écran qui attend pour s afficher.
  // fetchAll est mise en cache et dédoublonne les appels concurrents.
  logs.fetchAll().catch(() => undefined);
});

onBeforeUnmount(() => {
  clearInterval(clockInt);
  clearInterval(restInt);
});
</script>

<style scoped lang="scss">
.free-page {
  background: var(--bg);
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}
.top {
  padding: 14px 16px 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  border-bottom: 1px solid var(--line-soft);
}
.iconbtn {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text);
  font-size: 18px;
  display: grid;
  place-items: center;
  cursor: pointer;
  flex: none;
}
.top-mid {
  flex: 1;
  min-width: 0;
}
.top-title {
  font-weight: 600;
  font-size: 18px;
  text-transform: uppercase;
}
.top-sub {
  font-size: 11.5px;
  color: var(--dim);
  margin-top: 2px;
  font-variant-numeric: tabular-nums;
}

.dots {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  padding: 12px 16px 0;
}
.dot {
  min-width: 26px;
  height: 26px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--dim);
  font-family: var(--font-display);
  font-size: 12px;
  cursor: pointer;
  padding: 0 6px;
}
.dot.done {
  background: var(--d1);
  color: var(--accent-ink);
  border-color: var(--d1);
}
.dot.cur {
  background: var(--accent);
  color: var(--accent-ink);
  border-color: var(--accent);
}
.dot.todo {
  color: #e5544b;
  border-color: #e5544b55;
  background: #e5544b22;
}
.set-tiles {
  display: flex;
  gap: 5px;
  flex-wrap: wrap;
  margin-top: 12px;
}
.stile {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  display: grid;
  place-items: center;
  font-family: var(--font-display);
  font-weight: 600;
  font-size: 12px;
}
.stile.done {
  background: var(--d1);
  color: var(--accent-ink);
}
.stile.cur {
  background: var(--accent);
  color: var(--accent-ink);
  box-shadow: 0 0 0 2px #ffd23f44;
}
.stile.todo {
  background: #e5544b22;
  color: #e5544b;
  border: 1px solid #e5544b55;
}

.scroll {
  flex: 1;
  overflow-y: auto;
  padding: 14px 16px 120px;
}
.empty-wrap {
  display: flex;
}
.empty {
  margin: auto;
  text-align: center;
  color: var(--dim);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  max-width: 320px;
  p {
    font-size: 14px;
    line-height: 1.5;
  }
}

.exo-top {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 14px;
}
.exo-img {
  width: 64px;
  height: 64px;
  object-fit: contain;
  background: #fff;
  border-radius: 12px;
  flex: none;
}
.exo-id {
  min-width: 0;
}
.exo-name {
  font-size: 20px;
  font-weight: 600;
  color: var(--text);
}
.exo-meta {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 6px;
}
.chip {
  font-size: 11px;
  font-weight: 600;
  text-transform: capitalize;
  color: var(--dim);
  background: var(--surface);
  border: 1px solid var(--line-soft);
  padding: 4px 9px;
  border-radius: 8px;
}
.chip.uni {
  color: var(--accent);
  border-color: var(--accent);
  text-transform: none;
}

/* 🏋️ LE CONSEIL DU MOTEUR — mêmes teintes que le verdict du Bilan (`.prog-delta`) : le
   même verdict doit se lire pareil sur les deux écrans. Le plateau est ORANGE et non
   rouge — le rouge dit « ça a raté », un plateau est un constat qui appelle une décision. */
.advice {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
  margin: 10px 0 2px;
  font-size: 13px;
}
.adv-range {
  color: var(--dim);
}
.adv-verdict {
  font-family: var(--font-display);
  font-weight: 600;
}
.adv-verdict.up {
  color: var(--d1);
}
.adv-verdict.down {
  color: var(--d4);
}
.adv-verdict.warn {
  color: var(--d3);
}
.adv-verdict.same {
  color: var(--dim-2);
}
.adv-new {
  color: var(--dim-2);
}

.timer {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  margin: 6px 0 18px;
}
.timer-label {
  font-family: var(--font-display);
  letter-spacing: 2px;
  text-transform: uppercase;
  color: var(--accent);
  font-size: 13px;
}
.ring-wrap {
  position: relative;
  width: 170px;
  height: 170px;
}
.ring-bg {
  fill: none;
  stroke: var(--line);
  stroke-width: 12;
}
.ring-fg {
  fill: none;
  stroke: var(--accent);
  stroke-width: 12;
  stroke-linecap: round;
  transform: rotate(-90deg);
  transform-origin: 92px 92px;
  transition: stroke-dashoffset 1s linear;
}
.ring-num {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
}
.ring-time {
  font-size: 40px;
  font-weight: 700;
  color: var(--text);
}
.timer-btns {
  display: flex;
  gap: 10px;
}
.tbtn {
  padding: 9px 16px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
  font-size: 13px;
  cursor: pointer;
  &.skip {
    color: var(--accent);
  }
}

.sec-h {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 6px 0 8px;
  font-family: var(--font-display);
  text-transform: uppercase;
  letter-spacing: 1px;
  font-size: 13px;
  color: var(--dim);
}
.vol b {
  color: var(--accent);
}

.set.noload {
  grid-template-columns: 28px minmax(0, 1fr) 36px;
}
.set {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr) minmax(0, 1fr) 36px;
  align-items: center;
  gap: 10px;
  padding: 10px 0;
  border-bottom: 1px solid var(--line-soft);
}
.set.cur {
  background: var(--surface-2);
  border-radius: 12px;
  padding: 12px 8px;
  border-bottom: none;
}
.set-idx {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  font-weight: 600;
  font-size: 14px;
  background: var(--surface-2);
  color: var(--dim);
}
.set.cur .set-idx {
  background: var(--accent);
  color: var(--accent-ink);
}
/* En couleur de texte, pas en gris : sur fond de série courante (`--surface-2`) le `--dim-2`
   se lisait mal, et c'est précisément la série qu'on est en train de régler. */
.cell-lbl {
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 1px;
  text-transform: uppercase;
  color: var(--text);
  margin-bottom: 1px;
}
.val-line {
  display: flex;
  align-items: center;
  gap: 7px;
}
/* Cible de 44 px : la ligne de série est serrée (4 colonnes), le dessin reste à 30 px et un
   halo invisible de 7 px (l’écart avec le champ voisin) porte la cible à 44. */
.stepper::after {
  content: '';
  position: absolute;
  inset: -7px;
}
.stepper {
  position: relative;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text);
  font-size: 16px;
  display: grid;
  place-items: center;
  cursor: pointer;
  flex: none;
}
.val {
  font-weight: 600;
  font-size: 19px;
  font-variant-numeric: tabular-nums;
  min-width: 28px;
  text-align: center;
  color: var(--accent);
  small {
    font-size: 11px;
    color: var(--dim);
    font-weight: 400;
  }
}
/* Le champ prend la place entre les deux steppers de 36 px : une largeur fixe débordait à 344 px. */
.val-line .valin {
  flex: 1 1 auto;
  width: auto;
  min-width: 0;
  max-width: 64px;
}
.valin {
  width: 64px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 8px;
  color: var(--accent);
  font-weight: 600;
  font-size: 18px;
  text-align: center;
  padding: 5px 2px;
  outline: none;
  -moz-appearance: textfield;
  appearance: textfield;
  &:focus {
    border-color: var(--accent);
  }
  &::-webkit-outer-spin-button,
  &::-webkit-inner-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }
}
.rm {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: transparent;
  color: var(--dim-2);
  cursor: pointer;
}
.dpill {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  font-family: var(--font-display);
  font-weight: 700;
  color: var(--accent-ink);
}
.dpill.d1 {
  background: var(--d1);
}
.dpill.d2 {
  background: var(--d2);
}
.dpill.d3 {
  background: var(--d3);
}
.dpill.d4 {
  background: var(--d4);
}
.dpill.editable {
  cursor: pointer;
  border: none;
}
.okedit {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  border: 1px solid var(--accent);
  background: var(--accent);
  color: var(--accent-ink);
  font-weight: 700;
  cursor: pointer;
}
.edit-diff {
  grid-column: 1/5;
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  flex-wrap: wrap;
}
.edit-lbl {
  font-size: 11px;
  color: var(--dim);
  margin-right: 2px;
}
.ediff {
  width: 34px;
  height: 30px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--dim);
  font-family: var(--font-display);
  font-weight: 600;
  cursor: pointer;
}
.ediff.d1.sel {
  background: var(--d1);
  border-color: var(--d1);
  color: var(--accent-ink);
}
.ediff.d2.sel {
  background: var(--d2);
  border-color: var(--d2);
  color: var(--accent-ink);
}
.ediff.d3.sel {
  background: var(--d3);
  border-color: var(--d3);
  color: var(--accent-ink);
}
.ediff.d4.sel {
  background: var(--d4);
  border-color: var(--d4);
  color: #fff;
}
.ediff.rm {
  color: var(--d4);
  border-color: var(--line);
  margin-left: auto;
}

.comment {
  margin-top: 14px;
  background: var(--surface);
  border: 1px solid var(--line-soft);
  border-radius: 14px;
  padding: 12px;
}
.comment-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 10px;
  span {
    font-weight: 600;
    color: var(--text);
    font-size: 14px;
  }
  em {
    color: var(--dim);
    font-size: 11px;
    font-style: normal;
  }
}
.diff-row {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}
.diff-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 9px 4px 7px;
  border-radius: 12px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  color: var(--dim);
  cursor: pointer;
  b {
    font-family: var(--font-display);
    font-size: 20px;
    line-height: 1;
  }
  span {
    font-size: 9.5px;
  }
}
.diff-btn.d1.sel {
  background: var(--d1);
  border-color: var(--d1);
  color: var(--accent-ink);
}
.diff-btn.d2.sel {
  background: var(--d2);
  border-color: var(--d2);
  color: var(--accent-ink);
}
.diff-btn.d3.sel {
  background: var(--d3);
  border-color: var(--d3);
  color: var(--accent-ink);
}
.diff-btn.d4.sel {
  background: var(--d4);
  border-color: var(--d4);
  color: #fff;
}
.rir-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 10px;
}
.rir-lbl {
  font-size: 12px;
  color: var(--dim);
}
.rir-input {
  width: 90px;
}
.cbox {
  position: relative;
  margin-top: 10px;
}
.cfield {
  width: 100%;
  min-height: 64px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 10px 44px 10px 12px;
  color: var(--text);
  font-family: var(--font-ui);
  font-size: 14px;
  resize: none;
  outline: none;
  &:focus {
    border-color: var(--accent);
  }
}
.mic {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 32px;
  height: 32px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  cursor: pointer;
  &.rec {
    background: var(--d4);
    border-color: var(--d4);
  }
}

.addset {
  width: 100%;
  height: 44px;
  margin-top: 14px;
  border-radius: 12px;
  border: 1px dashed var(--line);
  background: transparent;
  color: var(--dim);
  font-weight: 600;
  font-size: 13px;
  cursor: pointer;
}

.cta-wrap {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  max-width: 600px;
  margin: 0 auto;
  padding: 14px 16px 24px;
  background: linear-gradient(180deg, transparent, var(--bg) 30%);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.cta {
  width: 100%;
  height: 56px;
  border: none;
  border-radius: 16px;
  background: var(--accent);
  color: var(--accent-ink);
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 17px;
  letter-spacing: 0.5px;
  text-transform: uppercase;
  cursor: pointer;
  &:disabled {
    opacity: 0.5;
  }
  &.ghost {
    background: var(--surface-2);
    color: var(--text);
    border: 1px solid var(--line);
  }
  &.danger {
    background: var(--d4);
    color: #fff;
  }
  small {
    font-family: var(--font-ui);
    font-weight: 400;
    font-size: 11px;
    text-transform: none;
    opacity: 0.85;
  }
}
.skip {
  width: 100%;
  background: none;
  border: none;
  color: var(--dim);
  font-size: 13px;
  cursor: pointer;
  padding: 10px;
  margin-top: 4px;
}

.sheet {
  width: 100%;
  background: var(--surface);
  border-radius: 26px 26px 0 0;
  border-top: 1px solid var(--line);
  padding: 10px 18px 26px;
  max-height: 80vh;
  overflow-y: auto;
  h3 {
    font-size: 20px;
    text-transform: uppercase;
  }
}
.grab {
  width: 40px;
  height: 5px;
  border-radius: 3px;
  background: var(--line);
  margin: 6px auto 14px;
}
.muted {
  color: var(--dim);
  font-size: 12.5px;
  margin: 4px 0 14px;
}
.picker-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}
.view-toggle {
  display: flex;
  gap: 4px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 3px;
  flex: none;
}
.view-toggle button {
  width: 34px;
  height: 30px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--dim);
  display: grid;
  place-items: center;
  cursor: pointer;
  &.on {
    background: var(--accent);
    color: var(--accent-ink);
  }
}
.mus-filter {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding-bottom: 6px;
  margin-bottom: 8px;
}
.mchip {
  flex: none;
  padding: 6px 11px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--dim);
  font-size: 12px;
  text-transform: capitalize;
  cursor: pointer;
  &.on {
    border-color: var(--accent);
    color: var(--accent-ink);
    background: var(--accent);
  }
}
.picked-note {
  font-size: 12px;
  color: var(--accent);
  margin-bottom: 8px;
}
.tiles {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}
.tile {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 12px 8px 10px;
  border-radius: 12px;
  background: var(--surface-2);
  border: 1px solid var(--line-soft);
  border-top: 3px solid var(--line);
  cursor: pointer;
}
.tile-badge {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: grid;
  place-items: center;
}
.tile-img {
  width: 100%;
  height: 76px;
  object-fit: contain;
  background: #fff;
  border-radius: 8px;
}
.tile-name {
  font-size: 12px;
  font-weight: 600;
  color: var(--text);
  text-align: center;
  line-height: 1.15;
}
.tile-mus {
  font-size: 10px;
  text-align: center;
  text-transform: capitalize;
}
.tile-info {
  position: absolute;
  top: 5px;
  right: 5px;
  color: var(--dim-2);
}
.alt {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  text-align: left;
  padding: 11px 13px;
  border-radius: 12px;
  background: var(--surface-2);
  border: 1px solid var(--line-soft);
  margin-bottom: 8px;
  cursor: pointer;
}
.alt-badge {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  flex: none;
}
.alt-main {
  flex: 1;
  min-width: 0;
}
/* ★ favori · 🕘 fait récemment, devant le nom. */
.pk-tag {
  margin-right: 4px;
  color: var(--accent);
  font-size: 0.9em;
}
.alt-name {
  font-weight: 600;
  font-size: 14.5px;
  color: var(--text);
}
.alt-meta {
  font-size: 11.5px;
  color: var(--dim);
  margin-top: 2px;
}
.alt-info {
  cursor: pointer;
}
.alt-go {
  color: var(--accent);
  font-size: 22px;
}
</style>
