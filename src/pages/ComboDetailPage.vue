<template>
  <q-page class="combo-detail">
    <header class="top">
      <button class="iconbtn" aria-label="Retour" @click="backOr(router, '/challenges')">‹</button>
      <div class="top-title font-display">Défi 360</div>
      <button class="iconbtn danger" aria-label="Supprimer" @click="confirmStop">🗑</button>
    </header>

    <div v-if="!c" class="row flex-center q-pa-lg"><q-spinner color="primary" /></div>

    <template v-else>
      <div class="head-card" :class="{ done: c.status === 'done' }">
        <div class="hc-top">
          <span class="hc-pct font-display">{{ fmtPct(pct) }}%</span>
          <span class="hc-days">{{ daysLeftLabel }}</span>
        </div>
        <div class="hc-week">📅 Semaine du {{ comboWeek }}</div>
        <!-- Barre de 0 à 100 % : avancement, retard (rose) et repère « dans les temps ». -->
        <ComboProgressBar :pace="pace" :slices="slices" :off="offFlags" :today-off="todayOff" />
        <div v-if="notStarted" class="not-started">
          <span>📅</span>
          <span
            >Démarre <b>{{ startTxt }}</b></span
          >
          <span class="ns-sub">rien à faire d'ici là</span>
        </div>
        <div v-if="showOnTime" class="hc-pace" :class="onTimeState">
          🎯 Dans les temps : <b>{{ onTimePct }}%</b>
          <span class="hc-pace-tag">{{
            onTimeState === 'ahead' ? '✓ en avance' : `⏳ en retard (tu es à ${fmtPct(pct)}%)`
          }}</span>
        </div>
        <div v-if="c.status === 'done'" class="hc-done">
          {{ completeInTime ? '🎉 Défi 360 bouclé — bravo !' : '⏱ Défi 360 terminé' }}
        </div>
        <ComboChestView v-if="c.chest" :combo-id="c.id" :chest="c.chest" />
      </div>

      <!-- 📊 Bilan de répartition : seulement une fois le défi clôturé (terminé, jamais abandonné). -->
      <ComboDebrief v-if="c.status === 'done'" :combo="c" />

      <div v-if="c.status === 'active'" class="cta-row q-mb-md">
        <q-btn
          v-if="!isGroupMode"
          class="cta-grow"
          outline
          color="primary"
          no-caps
          icon="fitness_center"
          label="Générer une séance"
          :to="`/combo/${c.id}/session`"
        />
        <q-btn
          outline
          color="primary"
          no-caps
          icon="ios_share"
          label="Exporter"
          title="Exporter le Défi 360 complet détaillé"
          @click="exportCombo"
        />
      </div>

      <!-- 📅 Jours indisponibles (reporter / annuler), tous modes. -->
      <ComboOffDays :combo="c" />

      <!-- 💡 Ma journée (défi « par groupe ») : la part du jour, répartie sur des exos précis. -->
      <ComboDayPlan v-if="isGroupMode && c.status === 'active'" :combo="c" @add="addFromPlan" />

      <!-- 🧩 Défi « par groupe » : un bloc par groupe (jauge + exos au menu, sans cible par exo). -->
      <ComboGroupBlock
        v-if="isGroupMode"
        :combo="c"
        :editable="c.status === 'active'"
        @add="(l: ComboLeg) => openSet(l, 1)"
        @hold="doAddSeconds"
        @history="openHistory"
        @add-exo="openAdd"
      />
      <template v-else>
        <div
          v-for="leg in shownLegs"
          :key="leg.exercise_id"
          class="leg"
          :class="{ done: legComplete(leg) }"
        >
          <!-- Même en-tête que l'onglet 🎯 Défi 360. La vignette d'exécution remplace l'emoji
             du groupe quand l'exo a une illustration. -->
          <ComboLegHead
            :leg="leg"
            :objective="profileStore.profile?.objective"
            :bodyweight="noEquipIds.has(leg.exercise_id)"
            :fallback="slotEmoji(leg.slot)"
            :history="combo.list"
            :swappable="c.status === 'active'"
            :fatigue="legFatigue(leg)"
            @history="openHistory(leg)"
            @swap="openSwap(leg)"
          />
          <!-- Mode séries : segments par série ; mode reps : barre de progression simple.
             ⚠️ TOUCHER LA BARRE AJOUTE UNE SÉRIE : les boutons « ＋ 1 série » et « ↩ »
             prenaient une ligne entière par exo. La prochaine case vide porte le « ＋ »,
             et le retrait vit dans la fenêtre de saisie. Objectif atteint : plus d'ajout
             (v1.53) — on peut encore corriger une série. -->
          <div
            v-if="legMode(leg) === 'sets'"
            class="seg-bar"
            :class="{ tap: !legComplete(leg) && !legIsHold(leg) }"
            :role="legComplete(leg) || legIsHold(leg) ? undefined : 'button'"
            :tabindex="legComplete(leg) || legIsHold(leg) ? undefined : 0"
            :aria-label="
              legComplete(leg) || legIsHold(leg)
                ? undefined
                : `Ajouter une série : ${leg.exercise_name}`
            "
            @click="addFromBar(leg)"
            @keydown.enter="addFromBar(leg)"
          >
            <span
              v-for="n in segCount(leg)"
              :key="n"
              class="seg"
              :class="{
                on: n <= legDone(leg),
                next: n === legDone(leg) + 1,
                beyond: n > leg.target,
                moved: !!legSets(leg)[n - 1]?.origin,
                today: isDoneToday(leg, n),
                'set-flash': isJustAdded(combo.justAdded, leg.exercise_id, n),
              }"
              :aria-label="n <= legDone(leg) ? `Corriger la série ${n}` : undefined"
              :title="
                legSets(leg)[n - 1] && setOriginLabel(leg, legSets(leg)[n - 1]!)
                  ? `Faite en ${setOriginLabel(leg, legSets(leg)[n - 1]!)}`
                  : undefined
              "
              @click.stop="onSeg(leg, n)"
            >
              <template v-if="n <= legDone(leg)">{{
                segSetLabel(legSets(leg)[n - 1], legIsHold(leg))
              }}</template>
              <template v-else-if="n === legDone(leg) + 1 && !legIsHold(leg)">＋</template>
            </span>
          </div>
          <div
            v-else-if="legMode(leg) === 'reps'"
            class="bar-tap"
            :class="{ tap: !legComplete(leg) }"
            :role="legComplete(leg) ? undefined : 'button'"
            :tabindex="legComplete(leg) ? undefined : 0"
            :aria-label="legComplete(leg) ? undefined : `Ajouter une série : ${leg.exercise_name}`"
            @click="addFromBar(leg)"
            @keydown.enter="addFromBar(leg)"
          >
            <div class="reps-bar">
              <span class="reps-fill" :style="{ width: bar(leg).fillPct + '%' }" />
              <span
                class="reps-over"
                :style="{ left: bar(leg).objPct + '%', width: bar(leg).overPct + '%' }"
              />
              <span class="reps-mark" :style="{ left: bar(leg).objPct + '%' }" />
            </div>
            <span v-if="!legComplete(leg)" class="bar-plus" aria-hidden="true">＋</span>
          </div>
          <!-- Mode DURÉE : les mêmes bulles que les séries (1 bulle = 30 s, remplie à la durée tenue). -->
          <ComboTimeBubbles v-else :leg="leg" />
          <!-- 🧱 Lest d'une tenue (planche, chaise) : choisi ici, il part avec la prochaine série. -->
          <HoldLestStepper
            v-if="legHoldLoadable(leg) && !legComplete(leg)"
            :combo-id="id"
            :leg="leg"
          />
          <!-- Exo AU TEMPS (durée ou séries de tenues) : chrono / minuteur avec départ différé, OU ajout
             manuel d'une durée. -->
          <div v-if="legIsHold(leg)" class="leg-actions">
            <template v-if="!legComplete(leg)">
              <HoldTimerButton
                :label="leg.exercise_name"
                @finish="(sec: number) => doAddSeconds(leg, sec)"
              />
            </template>
            <button class="add corr" :disabled="!legSetsDone(leg)" @click="undoSet(leg)">↩</button>
          </div>
          <!-- Ajout manuel d'une durée sans chrono. -->
          <div v-if="legIsHold(leg) && !legComplete(leg)" class="dur-adds">
            <span class="da-lbl">Ajouter :</span>
            <button
              v-for="s in DUR_QUICK_ADDS"
              :key="s"
              class="da-btn"
              @click="doAddSeconds(leg, s)"
            >
              +{{ fmtDurShort(s) }}
            </button>
          </div>
          <!-- Détail des séries faites (secondes en durée / reps en mode reps). En mode
             séries, le détail est DANS les cellules jaunes → on ne le répète pas ici. -->
          <div v-if="legSets(leg).length && legMode(leg) !== 'sets'" class="leg-sets">
            <span
              v-for="(l, i) in groupSetLines(legSets(leg))"
              :key="i"
              class="leg-set-chip"
              :class="{ tap: legIsHold(leg) && l.kind === 'set' }"
              :role="legIsHold(leg) && l.kind === 'set' ? 'button' : undefined"
              :tabindex="legIsHold(leg) && l.kind === 'set' ? 0 : undefined"
              :aria-label="
                legIsHold(leg) && l.kind === 'set'
                  ? `Corriger la série ${l.index + 1} : ${leg.exercise_name}`
                  : undefined
              "
              :data-test="legIsHold(leg) && l.kind === 'set' ? 'hold-set-chip' : undefined"
              @click="legIsHold(leg) && l.kind === 'set' && openHoldEdit(leg, l.index)"
              @keydown.enter="legIsHold(leg) && l.kind === 'set' && openHoldEdit(leg, l.index)"
            >
              <template v-if="l.kind === 'mini'">{{ miniLineLabel(l) }}</template>
              <template v-else-if="legIsHold(leg)"
                >{{ l.set.reps }} s<template v-if="l.set.lest">
                  · {{ holdLestLabel(l.set) }}</template
                ></template
              >
              <template v-else
                >{{ l.set.reps }}<template v-if="l.set.weight">×{{ l.set.weight }} kg</template
                ><template v-if="l.set.assisted"> 🟧</template
                ><template v-else-if="l.set.band"> 🟦</template></template
              >
            </span>
          </div>
        </div>
      </template>

      <div v-if="isGroupMode" class="foot">
        Fais tes séries quand tu veux pendant le défi, sur les exos de ton choix. Le volume de
        <b>chaque</b> groupe atteint = Défi 360 bouclé. Chaque série alimente ta piste Muscu (reps +
        poids).
      </div>
      <div v-else class="foot">
        Fais tes séries quand tu veux pendant le défi. Toutes les séries prévues pour
        <b>tous</b> les exos = Défi 360 bouclé. Chaque série alimente ta piste Muscu (reps + poids).
      </div>

      <!-- ⚠️ MÊME ACTION QUE LE 🗑 DE L'EN-TÊTE, et il le DIT. Ce bouton abandonnait
           TOUJOURS, même un 360 vierge, pendant que le 🗑 le supprimait : deux contrôles,
           deux résultats, sur le même écran. Un 360 créé par erreur finissait donc archivé
           à vie selon le bouton qu'on avait sous les yeux. -->
      <button v-if="c.status !== 'abandoned'" class="abandon" @click="confirmStop">
        {{ stopPlan.ok }}
      </button>
    </template>

    <ComboSetHistory
      v-model="histOpen"
      :leg="histLeg"
      :combo="c"
      :editable="c?.status === 'active'"
      @edit="onHistoryEdit"
      @add="onHistoryAdd"
    />
    <!-- ✏️ Corriger une série de tenue (secondes + lest) : puce de la série ou ligne d'historique. -->
    <HoldSetEditor
      v-model="holdEditOpen"
      :combo-id="id"
      :leg="holdEditLeg"
      :index="holdEditIndex"
      @add="(sec: number, lest: number) => holdEditLeg && doAddSeconds(holdEditLeg, sec, lest)"
    />
    <ComboSwapSheet
      v-model="swapOpen"
      :combo-id="c?.id ?? null"
      :exercise-id="swapId"
      :add-slot="addSlot"
      @done="onSwapped"
    />

    <!-- Saisie d'une série (reps + poids + assisté), dialogue partagé -->
    <SetLogDialog
      v-model="setOpen"
      :title="setLeg?.exercise_name ?? ''"
      :desc="
        editIndex !== null
          ? `Série ${editIndex + 1} · corriger`
          : `${setCount > 1 ? setCount + ' séries' : '1 série'} · reps & poids`
      "
      :assistable="setLeg?.assistable"
      :hint="setLeg ? rangeLabel(setLeg) : undefined"
      :rep-options="setRepOptions"
      :initial-reps="setInitReps"
      :initial-weight="setInitWeight"
      :initial-assisted="setInitAssisted"
      :bandable="setLeg?.assistable"
      :initial-band="setInitBand"
      :undo-label="undoLabel"
      :save-label="editIndex !== null ? 'Enregistrer' : undefined"
      @save="onSetSave"
      @undo="setLeg && undoSet(setLeg, editIndex ?? undefined)"
      :day-count="dayCountOf"
      :demanding="demandingOf"
      :prep="prepOf"
      @mute-demanding="demandingPref.enabled.value = false"
    />
  </q-page>
</template>

<script setup lang="ts">
import { startLabel } from '@/lib/startDate';
import { ref, computed, onMounted } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { backOr } from '@/lib/nav';
import { useQuasar } from 'quasar';
import { useAuthStore } from '@/stores/auth';
import { useComboStore } from '@/stores/combo';
import { groupDayCount, demandingReminderDue } from '@/lib/comboDayRules';
import { useDemanding } from '@/composables/useDemanding';
import { warmupPrepFor, warmupPrepText } from '@/data/warmupPrep';
import { useGameFx } from '@/composables/useGameFx';
import {
  comboProgressPct,
  comboMode,
  fmtPct,
  legBarGeometry,
  legSetsDone,
  comboStopPlan,
  comboPace,
  comboSlices,
  NO_PACE,
  type ComboChallenge,
  legDone,
  legComplete,
  legsByGroup,
  legsDoneLast,
  legMode,
  legIsHold,
  legSets,
  setIsToday,
  isJustAdded,
  groupSetLines,
  miniLineLabel,
  setOriginLabel,
  ownSets,
  legLastReps,
  legLastWeight,
  legLastAssisted,
  legLastBand,
  lastEnteredSet,
  repHabitPicks,
  exerciseHistorySets,
  setCellLabel,
  holdLestLabel,
  legHoldLoadable,
  legHoldLest,
  type ElasticBand,
  legRepRange,
  comboExportText,
  comboBonusXp,
  comboCompleteInTime,
  type ComboLeg,
  type ComboSet,
  comboOffFlags,
} from '@/lib/combo';
import { isOffDay } from '@/lib/comboOffDays';
import { comboSlot } from '@/data/combo';
import ComboProgressBar from '@/components/ComboProgressBar.vue';
import ComboTimeBubbles from '@/components/ComboTimeBubbles.vue';
import ComboChestView from '@/components/ComboChestView.vue';
import ComboDebrief from '@/components/ComboDebrief.vue';
import ComboSetHistory from '@/components/ComboSetHistory.vue';
import HoldSetEditor from '@/components/HoldSetEditor.vue';
import ComboLegHead from '@/components/ComboLegHead.vue';
import ComboGroupBlock from '@/components/ComboGroupBlock.vue';
import ComboDayPlan from '@/components/ComboDayPlan.vue';
import ComboOffDays from '@/components/ComboOffDays.vue';
import ComboSwapSheet from '@/components/ComboSwapSheet.vue';
import {
  logicalToday,
  addDaysIso,
  suggestSetFromHistory,
  isNoEquipmentExercise,
} from '@/lib/challenges';
import SetLogDialog from '@/components/SetLogDialog.vue';
import HoldLestStepper from '@/components/HoldLestStepper.vue';
import HoldTimerButton from '@/components/HoldTimerButton.vue';
import { recallWeight, rememberWeight } from '@/lib/weightMemory';
import { useLibraryStore } from '@/stores/library';
import { repRangeLabel, prescribedReps } from '@/lib/repScheme';
import { useProfileStore } from '@/stores/profile';
import { useComboFatigue } from '@/composables/useComboFatigue';

const router = useRouter();
const route = useRoute();
const $q = useQuasar();
const auth = useAuthStore();
const combo = useComboStore();
const library = useLibraryStore();
const profileStore = useProfileStore();
const gameFx = useGameFx();
// Séries faites d'un exo (toucher l'avancement « 2/12 séries »).
const histOpen = ref(false);
const histLeg = ref<ComboLeg | null>(null);
// ✏️ Correction d'une série de tenue.
const holdEditOpen = ref(false);
const holdEditLeg = ref<ComboLeg | null>(null);
const holdEditIndex = ref<number | null>(null);
function openHoldEdit(leg: ComboLeg, index: number) {
  holdEditLeg.value = leg;
  holdEditIndex.value = index;
  holdEditOpen.value = true;
}
/** Une ligne d'historique d'une tenue touchée : l'historique se ferme, l'éditeur s'ouvre. */
function onHistoryEdit(index: number) {
  const leg = histLeg.value;
  if (!leg) return;
  histOpen.value = false;
  // Une tenue s'ouvre dans son éditeur (secondes + lest), une série de reps dans la fenêtre de
  // saisie en correction (« 🗑 Retirer » y vit).
  if (legIsHold(leg)) openHoldEdit(leg, index);
  else openEdit(leg, index);
}
function openHistory(leg: ComboLeg) {
  histLeg.value = leg;
  histOpen.value = true;
}
/** ⏱ « Saisir une durée à la main » depuis l'historique d'un exo en durée. */
function onHistoryAdd(leg: ComboLeg) {
  histOpen.value = false;
  openSet(leg, 1);
}

const id = String(route.params.id);
const c = computed(() => combo.list.find((x) => x.id === id) ?? null);

// ⇄ Changer d'exo en cours de défi (cf. ComboSwapSheet / transferComboLeg).
const swapOpen = ref(false);
const swapId = ref<string | null>(null);
/** ➕ La même feuille, sans exo à quitter : elle ajoute au groupe. */
const addSlot = ref<string | null>(null);
function openAdd(slot: string) {
  swapId.value = null;
  addSlot.value = slot;
  swapOpen.value = true;
}
function openSwap(leg: ComboLeg) {
  addSlot.value = null;
  swapId.value = leg.exercise_id;
  swapOpen.value = true;
}
function onSwapped(message: string) {
  $q.notify({ type: 'positive', message });
}
const pct = computed(() => (c.value ? comboProgressPct(c.value) : 0));
// Paliers (secondaire / objectif) par exo.
// Nombre de cases affichées : l'objectif (au-delà seulement sur un 360 d'avant la v1.53).
// Géométrie de la barre continue (reps/durée).
function bar(l: ComboLeg): { objPct: number; fillPct: number; overPct: number } {
  return legBarGeometry(l);
}
function segCount(l: ComboLeg): number {
  return Math.max(l.target, legDone(l));
}
// Ordre d'affichage : par GROUPE MUSCULAIRE (l'ordre des emplacements du 360), puis
// alphabétique dans un groupe (`legsByGroup` — la MÊME règle sur la fiche, l'onglet 🎯 et la
// préparation de séance). Un exo fini reste à sa place, grisé : les filtres de zone servent à
// isoler ce qui reste (v0.1390, remplace le renvoi en bas de liste de la v0.921).
const orderedLegs = computed(() => legsByGroup(c.value?.legs ?? []));
// 🔎 Toucher une barre d’avancement filtre les exos de sa zone — ne déplace rien.
const shownLegs = computed(() => legsDoneLast(orderedLegs.value));
// Fatigue des groupes : un conseil sur ce qu'on peut enchaîner (défi en cours seulement).
const fatigue = useComboFatigue(computed(() => c.value?.legs ?? []));
function legFatigue(leg: ComboLeg) {
  return c.value?.status === 'active' && !legComplete(leg) ? fatigue.fatigueOf(leg) : null;
}

function fmtDM(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
  });
}
// Semaine concernée (début → fin) du Défi 360.
/** Bouclé dans les temps — la seule chose qui dit « bravo » et ouvre un coffre. */
const isGroupMode = computed(() => !!c.value && comboMode(c.value) === 'group');
const completeInTime = computed(() => (c.value ? comboCompleteInTime(c.value) : false));
const comboWeek = computed(() => {
  if (!c.value) return '';
  return `${fmtDM(c.value.start_date)} → ${fmtDM(addDaysIso(c.value.start_date, c.value.duration_days - 1))}`;
});

const daysLeftLabel = computed(() => {
  if (!c.value) return '';
  const end = addDaysIso(c.value.start_date, c.value.duration_days - 1);
  const today = logicalToday();
  if (today > end) return 'défi terminé';
  // jours restants inclus aujourd'hui
  let n = 0;
  for (let d = 0; d < c.value.duration_days; d++) {
    if (addDaysIso(c.value.start_date, d) >= today) n++;
  }
  return `${n} j restant${n > 1 ? 's' : ''}`;
});

// % THÉORIQUE « dans les temps » : à un rythme régulier, la part que tu devrais avoir faite
// pour finir pile le dernier jour = jours écoulés (aujourd'hui inclus) / durée. Marqueur 🎯
// sur la barre → tu vois d'un coup d'œil si tu es en avance (barre au-delà) ou en retard.
// Un 360 peut être programmé pour plus tard (départ choisi à la création).
const notStarted = computed(() => !!c.value && logicalToday() < c.value.start_date);
const startTxt = computed(() => (c.value ? startLabel(c.value.start_date, logicalToday()) : ''));
/** Où l’on devrait en être — règle et bornes dans la lib, partagées avec l’onglet
 *  🎯 Défi 360 : les deux écrans peignaient la même barre, chacun sa copie. */
const pace = computed(() => (c.value ? comboPace(c.value, logicalToday()) : NO_PACE));
// Seulement en cours : sur un défi arrêté, ces séries ne sont plus à faire.
const slices = computed(() => (c.value?.status === 'active' ? comboSlices(c.value) : []));
const offFlags = computed(() => (c.value ? comboOffFlags(c.value) : []));
const todayOff = computed(() => (c.value ? isOffDay(c.value, logicalToday()) : false));
const onTimePct = computed(() => pace.value.onTimePct);
const showOnTime = computed(() => pace.value.showPace);
const onTimeState = computed(() => pace.value.state);

// Fourchette de reps conseillée d’un exo, telle qu’elle a été figée à la création du
// défi. L’objectif du profil ne sert que de repli pour les 360 créés avant qu’elle existe.
function legRange(leg: ComboLeg) {
  return legRepRange(leg, profileStore.profile?.objective);
}
function rangeLabel(leg: ComboLeg): string {
  return repRangeLabel(legRange(leg), legIsHold(leg));
}

function slotEmoji(key: string) {
  return comboSlot(key)?.emoji ?? '💪';
}
// Détail d'une série affiché DANS sa cellule jaune : « 12×15kg » (ou « 12 » au poids
// du corps, « 12·a » si assisté). Vide si la série n'existe pas (cellule à faire).
/** Libellé du retrait dans la fenêtre de saisie : dit QUELLE série part (« 12×20kg »),
 *  absent s'il n'y a rien à retirer. En correction, c’est la série ouverte qui part. */
const undoLabel = computed(() => {
  if (editIndex.value !== null) return '🗑 Retirer';
  const sets = setLeg.value ? legSets(setLeg.value) : [];
  const last = sets[sets.length - 1];
  return last
    ? `↩ Retirer la dernière (${segSetLabel(last, !!setLeg.value && legIsHold(setLeg.value))})`
    : undefined;
});

const segSetLabel = (s: ComboSet | undefined, hold = false) => setCellLabel(s, hold);

// Saisie d'une série via le dialogue partagé, préremplie avec la dernière série.
const setOpen = ref(false);
const setLeg = ref<ComboLeg | null>(null);
const setRepOptions = computed(() => {
  const l = setLeg.value;
  if (!l) return undefined;
  const r = legRange(l);
  return repHabitPicks(exerciseHistorySets(combo.list, l.exercise_id), r.min, r.max, legIsHold(l));
});
const setCount = ref(1);
const setInitReps = ref(10);
const setInitWeight = ref<number | null>(null);
const setInitAssisted = ref(false);
const setInitBand = ref<ElasticBand | null>(null);
/** Série en cours de CORRECTION (index), ou null quand on en ajoute une. */
const editIndex = ref<number | null>(null);
// 🗓️ Plafond du jour (informatif) et 🛡️ rappel « exo exigeant » : jamais en corrigeant une série.
const demandingPref = useDemanding();
const dayCountOf = computed(() =>
  c.value && setLeg.value && editIndex.value === null
    ? groupDayCount(c.value, setLeg.value, logicalToday())
    : null,
);
const demandingOf = computed(
  () =>
    !!setLeg.value &&
    editIndex.value === null &&
    demandingReminderDue(
      setLeg.value,
      logicalToday(),
      demandingPref.ids.value,
      demandingPref.enabled.value,
    ),
);
/** 🔥 Préparation au poids du corps proposée avec le rappel exigeant. */
const prepOf = computed(() =>
  demandingOf.value && setLeg.value
    ? warmupPrepText(warmupPrepFor(setLeg.value.exercise_id))
    : undefined,
);
/** Case FAITE touchée : la fenêtre s’ouvre sur CETTE série, préremplie, pour la corriger
 *  ou la retirer (avant, on ne pouvait que la retirer). */
function openEdit(leg: ComboLeg, index: number) {
  const s = legSets(leg)[index];
  if (!s) return;
  setLeg.value = leg;
  setCount.value = 1;
  editIndex.value = index;
  setInitReps.value = s.reps;
  setInitWeight.value = s.weight ?? null;
  setInitAssisted.value = !!s.assisted;
  setInitBand.value = s.band ?? null;
  setOpen.value = true;
}
function openSet(leg: ComboLeg, count: number) {
  setLeg.value = leg;
  setCount.value = count;
  editIndex.value = null;
  // Séries faites sur CET exo : celles basculées d'un autre exo ne préremplissent rien.
  const last = ownSets(leg);
  if (last.length) {
    setInitReps.value = legLastReps(leg);
    setInitWeight.value = legLastWeight(leg) ?? recallWeight(leg.exercise_id);
    setInitAssisted.value = legLastAssisted(leg);
    setInitBand.value = legLastBand(leg);
  } else {
    // Aucune série encore sur cet exo dans ce 360 → poids mémorisé pour cet exo (toutes
    // activités, ticket efa49f4f), sinon conseil dérivé de l'historique (ticket 5f5bad0f).
    const hist = combo.list
      .flatMap((cc) => cc.legs)
      .filter((l) => l.exercise_id === leg.exercise_id)
      .flatMap((l) => ownSets(l));
    // 🕘 Première série d'un nouveau défi : ce qui a été saisi LA DERNIÈRE FOIS (reps, charge,
    // élastique), pas une moyenne de l'historique.
    const lastH = lastEnteredSet(hist);
    if (lastH) {
      setInitReps.value = lastH.reps;
      // Exo au poids du corps : « sans charge » est une vraie réponse ; sinon on reprend le
      // dernier poids mémorisé plutôt que de laisser le champ vide.
      setInitWeight.value =
        lastH.weight ??
        (leg.assistable ? null : (recallWeight(leg.exercise_id) ?? legLastWeight(leg)));
      setInitAssisted.value = !!lastH.assisted;
      setInitBand.value = lastH.band ?? null;
    } else {
      const sug = suggestSetFromHistory(hist);
      setInitReps.value = sug?.repMax ?? legLastReps(leg, prescribedReps(legRange(leg)));
      setInitWeight.value = recallWeight(leg.exercise_id) ?? sug?.weight ?? legLastWeight(leg);
      setInitAssisted.value = false;
      setInitBand.value = null;
    }
  }
  setOpen.value = true;
}
/** L'objectif vient d'être atteint dans les temps : le 360 se ferme et son coffre tombe. */
function celebrateObjective(co: ComboChallenge) {
  gameFx.celebrate({
    kind: 'generic',
    emoji: '🎯',
    title: 'Objectif du Défi 360 atteint !',
    subtitle: `Prime +${comboBonusXp(co)} ⚡ — ton coffre t’attend dans ta boîte 📬`,
    rarity: 'divin',
  });
}
function onSetSave(v: {
  reps: number;
  weight: number | null;
  assisted: boolean;
  band: ElasticBand | null;
}) {
  const leg = setLeg.value;
  if (!auth.user?.id || !c.value || !leg) return;
  rememberWeight(leg.exercise_id, v.weight); // mémorise le poids pour cet exo (ticket efa49f4f)
  const before = comboCompleteInTime(c.value);
  if (editIndex.value !== null) {
    combo.updateSet(id, leg.exercise_id, editIndex.value, v.reps, v.weight, v.assisted, v.band);
  } else {
    for (let i = 0; i < setCount.value; i++) {
      combo.addSet(id, leg.exercise_id, logicalToday(), v.reps, v.weight, v.assisted, v.band);
    }
  }
  if (!before && comboCompleteInTime(c.value)) celebrateObjective(c.value);
}
// Ajouts rapides de durée (gainage) sans chrono (ticket 9ecad885).
const DUR_QUICK_ADDS = [15, 30, 60] as const;
function fmtDurShort(sec: number): string {
  return sec >= 60 ? `${Math.round(sec / 60)} min` : `${sec} s`;
}
// Mode DURÉE (gainage) : ajoute directement une « série » de N secondes (stockées dans
// le champ reps ; pas de poids) → pas de dialogue reps+poids inadapté au gainage.
/** « Ma journée » : une tenue se saisit en secondes (et lest), le reste en répétitions. */
function addFromPlan(leg: ComboLeg) {
  if (!legIsHold(leg)) return openSet(leg, 1);
  holdEditLeg.value = leg;
  holdEditIndex.value = null;
  holdEditOpen.value = true;
}
function doAddSeconds(leg: ComboLeg, sec: number, lest = legHoldLest(leg)) {
  if (!auth.user?.id || !c.value) return;
  const before = comboCompleteInTime(c.value);
  combo.addSet(id, leg.exercise_id, logicalToday(), sec, null, false, null, undefined, lest);
  if (!before && comboCompleteInTime(c.value)) celebrateObjective(c.value);
}
/** Retire UNE série (par défaut la dernière) — celle dont on a touché la case.
 *  La confirmation dit laquelle (numéro + contenu) : un tap raté ne coûte rien. */
function undoSet(leg: ComboLeg, index = legSets(leg).length - 1) {
  const s = legSets(leg)[index];
  if (!s) return;
  $q.dialog({
    title: `Retirer la série ${index + 1} ?`,
    message: `« ${leg.exercise_name} » — ${segSetLabel(s, legIsHold(leg))}`,
    cancel: { label: 'Annuler', flat: true },
    ok: { label: 'Retirer', color: 'negative' },
  }).onOk(() => combo.removeSet(id, leg.exercise_id, index));
}
/** Case de série touchée : une case FAITE s’ouvre pour être corrigée ou retirée, une case
 *  vide ajoute une série. */
/** 🔵 La série n°n a été faite AUJOURD'HUI (couleur à part ; demain elle redevient normale). */
function isDoneToday(leg: ComboLeg, n: number): boolean {
  const s = legSets(leg)[n - 1];
  return !!s && setIsToday(s, logicalToday());
}
function onSeg(leg: ComboLeg, n: number) {
  if (n <= legSetsDone(leg)) {
    if (legIsHold(leg)) openHoldEdit(leg, n - 1);
    else openEdit(leg, n - 1);
  } else addFromBar(leg);
}
/** Toucher la barre ajoute une série — sauf objectif atteint : le 360 n'accepte plus de
 *  série en plus (v1.53), qui veut en faire davantage lance un challenge à part. */
function addFromBar(leg: ComboLeg) {
  // ⏱️ Une tenue se pose au chrono (ou au bouton « + 30 s »), pas dans la fenêtre reps & poids.
  if (!legComplete(leg) && !legIsHold(leg)) openSet(leg, 1);
}

// Exporte : partage natif (mobile) si dispo, sinon copie dans le presse-papier.
// Le texte détaillé est construit par la lib partagée (même rendu sur les 2 écrans).
async function exportCombo() {
  if (!c.value) return;
  const text = comboExportText(c.value, logicalToday());
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: 'Défi 360', text });
    } catch {
      /* partage annulé */
    }
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    $q.notify({ type: 'positive', message: 'Défi 360 copié dans le presse-papier.' });
  } catch {
    $q.notify({ type: 'negative', message: 'Copie impossible sur cet appareil.' });
  }
}

/** Ce qu’arrêter ce 360 fera — la règle ET ses mots viennent de la lib, pour que les
 *  deux contrôles de cette page et l’onglet 🎯 Défi 360 ne puissent pas se contredire. */
const stopPlan = computed(() =>
  comboStopPlan(c.value ?? ({ legs: [] } as unknown as ComboChallenge)),
);
function confirmStop() {
  const plan = stopPlan.value;
  $q.dialog({
    title: plan.title,
    message: plan.message,
    cancel: { label: 'Annuler', flat: true },
    ok: { label: plan.ok, color: 'negative' },
  }).onOk(() => {
    void (plan.kind === 'abandon' ? combo.setStatus(id, 'abandoned') : combo.remove(id)).then(() =>
      backOr(router, '/challenges'),
    );
  });
}

// Exos SANS AUCUN matériel (poids du corps pur : pompes, gainage…) → liseré distinct.
const noEquipIds = ref<Set<string>>(new Set());
async function loadEquip() {
  const ids = [...new Set((c.value?.legs ?? []).map((l) => l.exercise_id))];
  if (!ids.length) return;
  const rows = await library.fetchByIds(ids).catch(() => []);
  noEquipIds.value = new Set(
    rows.filter((r) => isNoEquipmentExercise(r.equipment_required, r.tags)).map((r) => r.id),
  );
}
onMounted(async () => {
  if (!combo.loaded) await combo.fetchMine().catch(() => undefined);
  await loadEquip();
});
</script>

<style scoped lang="scss">
/* Défi pas encore commencé : sans ça, il ressemble à un défi en panne (0 %, rien à
   faire, aucune explication). */
.not-started {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 10px 0;
  padding: 9px 11px;
  border: 1px solid color-mix(in srgb, var(--accent) 35%, var(--line));
  border-radius: 10px;
  background: color-mix(in srgb, var(--accent) 8%, var(--surface));
  font-size: 13px;
}
.ns-sub {
  margin-left: auto;
  color: var(--dim);
  font-size: 12px;
}

.combo-detail {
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
.iconbtn.danger {
  font-size: 18px;
}
.top-title {
  flex: 1;
  text-align: center;
  font-size: 18px;
  font-weight: 700;
}
.head-card {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 14px;
  margin-bottom: 14px;
}
.head-card.done {
  border-color: var(--accent);
}
.hc-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}
.hc-pct {
  font-size: 30px;
  font-weight: 800;
  color: var(--accent);
}
.hc-days {
  font-size: 12.5px;
  color: var(--dim);
}
.hc-week {
  font-size: 12.5px;
  color: var(--dim);
  font-variant-numeric: tabular-nums;
  margin: 2px 0 8px;
}
.hc-pace {
  margin-top: 6px;
  font-size: 12px;
  color: var(--dim);
}
.hc-pace b {
  color: var(--text);
  font-variant-numeric: tabular-nums;
}
.hc-pace-tag {
  margin-left: 6px;
  font-weight: 700;
}
.hc-pace.ahead .hc-pace-tag {
  color: var(--d1);
}
.hc-pace.behind .hc-pace-tag {
  color: var(--d3);
}
.hc-done {
  margin-top: 8px;
  font-size: 13px;
  color: var(--accent);
  font-weight: 600;
}
/* Ligne d'actions : « Générer une séance » (extensible) + « Exporter ». */
.cta-row {
  display: flex;
  gap: 8px;
}
.cta-grow {
  flex: 1;
  min-width: 0;
}
.leg {
  position: relative;
  background: var(--surface);
  border: 1px solid var(--line-soft);
  border-radius: 14px;
  padding: 9px 12px;
  margin-bottom: 8px;
}
/* ✅ Exo FINI (objectif atteint) : il reste à sa place et se grise — plus rien à y faire.
   ⚠️ L'opacité ne descend pas plus bas : ça reste du travail accompli, qu'on doit pouvoir
   relire (l'historique des séries s'ouvre toujours). Et la CARTE seule est atténuée, pas ses
   boutons en `pointer-events` : on peut encore corriger une série saisie par erreur. */
.leg.done {
  border-color: var(--line-soft);
  background: var(--surface-2);
  opacity: 0.62;
}
.bar {
  height: 8px;
  background: var(--surface-2);
  border-radius: 5px;
  overflow: hidden;
  margin: 9px 0;
}
.bar span {
  display: block;
  height: 100%;
  background: var(--accent);
}
/* Grille de cellules UNIFORMES (mêmes dimensions pour faites/à faire) qui se
   répartissent proprement sur plusieurs lignes ; chaque colonne accueille « 12×15kg ». */
.tap,
.bar-tap {
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
/* Mode reps : la barre + un « ＋ » sur la même ligne, toute la hauteur tactile. */
.bar-tap {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 30px;
}
.bar-tap .reps-bar {
  flex: 1;
  margin: 0;
}
.bar-plus {
  flex: none;
  width: 28px;
  height: 26px;
  display: grid;
  place-items: center;
  border-radius: 7px;
  border: 1px solid var(--accent);
  color: var(--accent);
  font-weight: 800;
}
/* La prochaine case à faire porte le « ＋ » : c'est là qu'on touche pour ajouter. */
.seg.next {
  color: var(--text);
  font-weight: 800;
  font-size: 14px;
}
.seg-bar {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(48px, 1fr));
  gap: 4px;
  margin: 7px 0 0;
}
/* Mode reps : barre de progression continue (l'objectif en reps peut être élevé). */
.reps-bar {
  height: 8px;
  border-radius: 4px;
  background: var(--surface-2);
  overflow: hidden;
  margin: 9px 0;
  position: relative; /* les repères de dépassement sont positionnés dessus */
}
/* Part réalisée AU-DELÀ de l'objectif (360 d'avant la v1.53 seulement) → vert plein. */
.reps-over {
  position: absolute;
  top: 0;
  bottom: 0;
  background: var(--d1);
}
/* Trait de l'objectif. */
.reps-mark {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  background: var(--text);
  opacity: 0.5;
}

.reps-fill {
  display: block;
  height: 100%;
  background: var(--accent);
  border-radius: 4px;
}
/* Cellules « série » : chaque cellule faite (jaune) affiche son détail « 12×15kg ».
   Elles s'élargissent selon le contenu et passent à la ligne ; les cases à faire
   restent des repères vides. */
.seg {
  min-height: 24px;
  padding: 3px 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  background: var(--surface-2);
  border: 1px solid var(--line-soft);
  font-family: var(--font-display);
  font-size: 12px;
  font-weight: 700;
  line-height: 1;
  color: var(--dim);
  white-space: nowrap;
  overflow: hidden;
}
/* Une série faite est pleine ; au-delà de l'objectif (360 d'avant la v1.53) elle est verte. */
.seg.on {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-ink);
}
.seg.on.beyond {
  background: var(--d1);
  border-color: var(--d1);
  color: #10231a;
}
/* Série basculée d'un autre exo (changement d'exo en cours de défi) : fines hachures,
   lisibles sur toutes les couleurs de palier. Son détail dit sur quel exo elle a été faite. */
.seg.on.moved {
  background-image: repeating-linear-gradient(
    135deg,
    transparent 0 5px,
    rgba(0, 0, 0, 0.2) 5px 7px
  );
}
.seg.on.tier-beyond {
  background: var(--d1);
  border-style: solid;
  border-color: var(--d1);
  color: #10231a;
}
/* 🔵 Série faite AUJOURD'HUI : d'une autre couleur que celles d'avant (jaune). Après .beyond et
   .tier-beyond : le jour prime. Le lendemain la classe disparaît d'elle-même (date ≠ aujourd'hui). */
.seg.on.today {
  background: var(--today);
  border-color: var(--today);
  color: var(--today-ink);
}
.leg-actions {
  display: flex;
  gap: 6px;
}
/* Ajout manuel de durée (gainage) sans chrono — pastilles compactes. */
.dur-adds {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
.da-lbl {
  font-size: 11px;
  color: var(--dim);
}
.da-btn {
  padding: 4px 11px;
  border-radius: 999px;
  border: 1px solid var(--accent);
  background: transparent;
  color: var(--accent);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.da-btn:active {
  background: var(--accent);
  color: var(--accent-ink);
}
/* Détail des séries faites : petites puces reps×poids sous les boutons. */
.leg-sets {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 8px;
}
.leg-set-chip {
  font-size: 11px;
  color: var(--dim);
  background: var(--surface-2);
  border-radius: 6px;
  padding: 1px 6px;
  font-variant-numeric: tabular-nums;
}
/* ✏️ Puce de tenue : touchable pour corriger (cible ≥ 44 px, marge pour ne pas s'empiler). */
.leg-set-chip.tap {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0 12px;
  font-size: 13px;
  color: var(--text);
  border: 1px solid var(--line);
  border-radius: 999px;
  cursor: pointer;
}
.add {
  flex: 1;
  padding: 9px 0;
  border-radius: 9px;
  border: 1px solid var(--accent);
  background: transparent;
  color: var(--accent);
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 14px;
  cursor: pointer;
}
.add.neg {
  border-color: var(--d4);
  color: var(--d4);
}
.add.corr {
  flex: none;
  width: 48px;
  border-color: var(--d4);
  color: var(--d4);
  font-size: 16px;
}
.add.corr:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.add.chal {
  flex: 1 1 100%;
  border-color: var(--accent);
  color: var(--accent);
  font-weight: 700;
}
.foot {
  font-size: 11.5px;
  color: var(--dim);
  line-height: 1.5;
  margin: 14px 0;
}
.abandon {
  width: 100%;
  padding: 10px;
  background: none;
  border: 1px solid var(--line);
  border-radius: 10px;
  color: var(--dim);
  cursor: pointer;
}
</style>
