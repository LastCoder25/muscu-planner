<template>
  <!-- ⇄ Changer d'exo en cours de Défi 360. Deux destinations, un seul geste : un exo déjà
       dans le défi (même groupe), ou un exo neuf du même groupe. Deux portées : TOUT (l'exo
       quitté disparaît, son objectif et ses séries passent sur la cible) ou SEULEMENT LE RESTE
       (l'exo reste avec ses séries faites, ce qui manquait passe sur la cible). -->
  <q-dialog :model-value="modelValue" @update:model-value="emit('update:modelValue', $event)">
    <q-card v-if="c && (leg || adding)" class="sw-card">
      <div class="sw-head">
        <div v-if="leg" class="sw-title">⇄ Changer « {{ leg.exercise_name }} »</div>
        <div v-else class="sw-title">➕ Ajouter · {{ adding?.emoji }} {{ adding?.label }}</div>
        <q-btn flat round dense icon="close" aria-label="Fermer" @click="close" />
      </div>
      <!-- 🔁 Correction des séries basculées : chacune prend des valeurs de l'exo cible
           (dernière série, sinon milieu de sa fourchette), corrigeables une par une. -->
      <template v-if="leg && pending && plan && plan.scope === 'rest'">
        <p class="sw-note">
          <b>{{ plan.moved ?? restCount }} {{ unitWord }} à faire</b> de
          {{ leg.exercise_name }} passent sur <b>{{ pending.name }}</b
          >.
          <template v-if="(plan.moved ?? restCount) < restCount">
            {{ leg.exercise_name }} reste dans ton défi avec ses {{ doneCount }} {{ unitWord }} déjà
            faites et {{ restCount - (plan.moved ?? restCount) }} encore à faire.
          </template>
          <template v-else>
            {{ leg.exercise_name }} reste dans ton défi avec ses {{ doneCount }} {{ unitWord }}
            déjà faites (objectif atteint).
          </template>
        </p>
        <!-- ⏱️ Vers une tenue neuve, depuis un exo compté en séries : en SÉRIES de tenues (N tenues,
             saisies en secondes) ou en DURÉE (N × 30 s à tenir au total). -->
        <div
          v-if="canPickTimeUnit"
          class="sw-unit"
          role="radiogroup"
          aria-label="Compter en"
          data-test="sw-unit"
        >
          <span class="sw-unit-lbl">Compter en</span>
          <button
            type="button"
            class="sw-unit-b"
            :class="{ on: !asTime }"
            role="radio"
            :aria-checked="!asTime"
            data-test="sw-unit-sets"
            @click="setAsTime(false)"
          >
            Séries
          </button>
          <button
            type="button"
            class="sw-unit-b"
            :class="{ on: asTime }"
            role="radio"
            :aria-checked="asTime"
            data-test="sw-unit-time"
            @click="setAsTime(true)"
          >
            Durée
          </button>
        </div>
        <div v-if="!isSets || plan.asTime" class="sw-row sw-target">
          <div class="sw-row-from">À faire sur {{ pending.name }}</div>
          <div class="sw-row-ctl">
            <div class="sw-step">
              <q-btn flat round dense icon="remove" aria-label="Moins" @click="stepTarget(-1)" />
              <span class="sw-val"
                ><b>{{ plan.target }}</b
                ><small>{{ plan.asTime ? 's' : unitShort }}</small></span
              >
              <q-btn flat round dense icon="add" aria-label="Plus" @click="stepTarget(1)" />
            </div>
          </div>
        </div>
        <p v-if="pending.warn" class="sw-note sw-warn">{{ pending.warn }}</p>
        <div class="sw-actions">
          <q-btn flat no-caps label="‹ Retour" :disabled="busy" @click="cancelPending" />
          <q-btn
            unelevated
            no-caps
            color="primary"
            text-color="dark"
            label="Basculer le reste"
            :loading="busy"
            @click="confirmPending"
          />
        </div>
      </template>
      <template v-else-if="leg && pending && plan">
        <p class="sw-note">
          Vers <b>{{ pending.name }}</b
          >. Chaque série prend des valeurs de cet exo : corrige-les si besoin. Ton XP reste celle
          de ce que tu as vraiment fait.
        </p>
        <div v-if="plan.sets.length > 1" class="sw-row sw-all">
          <div class="sw-row-from">Toutes les séries</div>
          <div class="sw-row-ctl">
            <div class="sw-step">
              <q-btn
                flat
                round
                dense
                icon="remove"
                aria-label="Moins"
                @click="stepAll('reps', -1)"
              />
              <span class="sw-val">{{ unitShort }}</span>
              <q-btn flat round dense icon="add" aria-label="Plus" @click="stepAll('reps', 1)" />
            </div>
            <div v-if="!isTime" class="sw-step">
              <q-btn
                flat
                round
                dense
                icon="remove"
                aria-label="Moins lourd"
                @click="stepAll('weight', -1)"
              />
              <span class="sw-val">kg</span>
              <q-btn
                flat
                round
                dense
                icon="add"
                aria-label="Plus lourd"
                @click="stepAll('weight', 1)"
              />
            </div>
          </div>
        </div>
        <div v-for="(p, i) in plan.sets" :key="i" class="sw-row">
          <div class="sw-row-from">
            <span class="sw-row-n">{{ i + 1 }}</span>
            {{ fromLabel(i) }}
          </div>
          <div class="sw-row-ctl">
            <div class="sw-step">
              <q-btn flat round dense icon="remove" aria-label="Moins" @click="stepReps(p, -1)" />
              <span class="sw-val"
                ><b>{{ p.reps }}</b
                ><small>{{ unitShort }}</small></span
              >
              <q-btn flat round dense icon="add" aria-label="Plus" @click="stepReps(p, 1)" />
            </div>
            <div v-if="!isTime" class="sw-step">
              <q-btn
                flat
                round
                dense
                icon="remove"
                aria-label="Moins lourd"
                @click="stepWeight(p, -1)"
              />
              <span class="sw-val"
                ><b>{{ p.weight ? fmtKg(p.weight) : '—' }}</b
                ><small>kg</small></span
              >
              <q-btn
                flat
                round
                dense
                icon="add"
                aria-label="Plus lourd"
                @click="stepWeight(p, 1)"
              />
            </div>
            <button
              v-if="destAssistable"
              type="button"
              class="sw-asst"
              :class="{ on: p.assisted }"
              :aria-pressed="!!p.assisted"
              @click="p.assisted = !p.assisted"
            >
              assisté
            </button>
          </div>
        </div>
        <div v-if="!isSets" class="sw-row sw-target">
          <div class="sw-row-from">
            Objectif de {{ leg.target }} {{ unitWord }} de {{ leg.exercise_name }} → à ajouter sur
            {{ pending.name }}
          </div>
          <div class="sw-row-ctl">
            <div class="sw-step">
              <q-btn flat round dense icon="remove" aria-label="Moins" @click="stepTarget(-1)" />
              <span class="sw-val"
                ><b>{{ plan.target }}</b
                ><small>{{ unitShort }}</small></span
              >
              <q-btn flat round dense icon="add" aria-label="Plus" @click="stepTarget(1)" />
            </div>
          </div>
        </div>
        <p v-if="pending.warn" class="sw-note sw-warn">{{ pending.warn }}</p>
        <p class="sw-note">
          {{ leg.exercise_name }} quitte le défi. On ne peut pas revenir en arrière.
        </p>
        <div class="sw-actions">
          <q-btn flat no-caps label="‹ Retour" :disabled="busy" @click="cancelPending" />
          <q-btn
            unelevated
            no-caps
            color="primary"
            text-color="dark"
            label="Changer"
            :loading="busy"
            @click="confirmPending"
          />
        </div>
      </template>
      <template v-else>
        <!-- 🔁 LE MÊME EXO, COMPTÉ AUTREMENT : le reste change d'unité (séries ↔ durée pour une tenue,
             séries ↔ reps sinon), ce qui est fait ne bouge pas. Une seule unité par exo. -->
        <div v-if="unitOptions.length" class="sw-switch" data-test="sw-switch">
          <div class="sw-grp">🔁 Le même exo, compté autrement</div>
          <button
            v-for="o in unitOptions"
            :key="o.mode"
            type="button"
            class="sw-switch-b"
            :disabled="busy"
            :data-test="'sw-switch-' + o.mode"
            @click="switchUnit(o.mode)"
          >
            <b>{{ o.label }}</b>
            <span>{{ o.preview }}</span>
          </button>
        </div>
        <div v-if="leg && canRest" class="sw-scope" role="radiogroup" aria-label="Ce qui bascule">
          <button
            type="button"
            class="sw-scope-b"
            :class="{ on: scope === 'rest' }"
            role="radio"
            :aria-checked="scope === 'rest'"
            @click="scope = 'rest'"
          >
            <b>Seulement le reste</b>
            <span>{{ restCount }} {{ unitWord }} · {{ leg.exercise_name }} reste</span>
          </button>
          <button
            type="button"
            class="sw-scope-b"
            :class="{ on: scope === 'all' }"
            role="radio"
            :aria-checked="scope === 'all'"
            @click="scope = 'all'"
          >
            <b>Tout l'exo</b>
            <span>{{ leg.exercise_name }} quitte le défi</span>
          </button>
        </div>
        <!-- 🔀 Combien du reste basculer : tout, ou une part (le surplus reste sur l'exo, et se
             répartit ensuite sur un second exo). -->
        <div v-if="effScope === 'rest'" class="sw-amount" data-test="sw-amount">
          <div class="sw-amount-lbl">Combien basculer ?</div>
          <div class="sw-step">
            <q-btn
              flat
              round
              dense
              icon="remove"
              aria-label="Moins"
              :disable="amountEff <= 1"
              @click="stepAmount(-1)"
            />
            <span class="sw-val"
              ><b data-test="sw-amount-val">{{ amountEff }}</b
              ><small>{{ unitWord }}</small></span
            >
            <q-btn
              flat
              round
              dense
              icon="add"
              aria-label="Plus"
              :disable="amountEff >= amountMax"
              @click="stepAmount(1)"
            />
          </div>
          <button
            v-if="amountEff < amountMax"
            type="button"
            class="sw-all-chip"
            @click="amount = amountMax"
          >
            Tout ({{ amountMax }})
          </button>
        </div>
        <p v-if="!leg" class="sw-note">
          L’objectif du groupe ne change pas : tu répartis ses séries comme tu veux.
        </p>
        <p v-else-if="scope === 'rest'" class="sw-note">
          <template v-if="amountEff < restCount">
            {{ amountEff }} {{ unitWord }} sur {{ restCount }} passent sur l'exo choisi ;
            {{ leg.exercise_name }} garde les {{ restCount - amountEff }} autres, à répartir sur un
            second exo si tu veux.
          </template>
          <template v-else>
            Les {{ restCount }} {{ unitWord }} qui te manquent passent sur l'exo choisi.
            {{ leg.exercise_name }} garde ses {{ doneCount }} {{ unitWord }} déjà faites.
          </template>
        </p>
        <p v-else class="sw-note">
          <template v-if="doneCount">
            Tes {{ doneCount }} {{ unitWord }} déjà faites et ton objectif de {{ leg.target }}
            passent sur l'exo choisi. Elles gardent la valeur de l'exo sur lequel tu les as faites.
          </template>
          <template v-else>
            Ton objectif de {{ leg.target }} {{ unitWord }} passe sur l'exo choisi.
          </template>
        </p>

        <div v-if="inCombo.length" class="sw-grp">Déjà dans ton défi</div>
        <div v-if="leg && inCombo.length" class="sw-grid">
          <div v-for="l in inCombo" :key="l.exercise_id" class="sw-cell">
            <button
              type="button"
              class="sw-tile"
              :disabled="busy"
              @click="pick({ leg: l.exercise_id }, l.exercise_name)"
            >
              <div class="sw-media">
                <ExerciseAnim
                  v-if="hasAnim(l.exercise_id)"
                  :exercise-id="l.exercise_id"
                  :size="72"
                  :title="l.exercise_name"
                />
                <img
                  v-else-if="exImg(l.exercise_id)"
                  :src="exImg(l.exercise_id)"
                  :alt="l.exercise_name"
                  loading="lazy"
                />
                <q-icon v-else name="fitness_center" size="24px" />
              </div>
              <div class="sw-name">
                {{ l.exercise_name }}
                <HoldMuscleChip :muscle="l.muscle_primary" :time="legIsHold(l)" />
              </div>
              <div v-if="groupOf(l.slot)" class="sw-grp-tag">{{ groupOf(l.slot) }}</div>
              <div class="sw-sub">
                <template v-if="scope === 'rest'"
                  >{{ legDone(l) }}/{{ l.target }} → {{ legDone(l) }}/{{
                    l.target + amountEff
                  }}</template
                >
                <template v-else
                  >{{ legDone(l) }}/{{ l.target }} → {{ legDone(l) + doneCount }}/{{
                    l.target + leg.target
                  }}</template
                >
              </div>
            </button>
            <span class="sw-cell-zoom">
              <ExerciseZoom :exercise-id="l.exercise_id" :name="l.exercise_name" />
            </span>
          </div>
        </div>

        <div v-if="leg" class="sw-grp">
          {{ inCombo.length ? 'Ou un autre exo du groupe' : 'Un autre exo du groupe' }}
        </div>
        <p v-if="entryHidden > 0" class="sw-note" data-test="sw-entry-hint">
          💡 {{ entryHidden }} exo{{ entryHidden > 1 ? 's' : '' }} se saisi{{
            entryHidden > 1 ? 'ssent' : 't'
          }}
          autrement (reps ↔ secondes) : choisis « Seulement le reste » pour
          {{ entryHidden > 1 ? 'les' : 'le' }} voir.
        </p>
        <div v-if="loading" class="sw-empty">Chargement…</div>
        <div v-else-if="!fresh.length" class="sw-empty">
          Aucun autre exo de ce groupe n'est disponible (déjà pris par un défi, ou compté
          autrement).
        </div>
        <div v-else class="sw-grid">
          <template v-for="b in freshBlocks" :key="b.key">
            <ExerciseFamily
              v-if="b.kind === 'family'"
              :fam-key="b.key"
              :label="b.label"
              :ladder="b.ladder"
              :steps="familySteps(b.items)"
              :selected="[]"
              @pick="pickById"
            />
            <!-- Un exo seul : `[b.item]` redonne son nom `e` à la tuile d'origine. -->
            <div v-for="e in b.kind === 'single' ? [b.item] : []" :key="e.id" class="sw-cell">
              <button
                type="button"
                class="sw-tile"
                :disabled="busy"
                :data-test="'sw-new-' + e.id"
                @click="pick({ exercise: newExercise(e) }, e.name)"
              >
                <div class="sw-media">
                  <ExerciseAnim
                    v-if="hasAnim(e.id)"
                    :exercise-id="e.id"
                    :size="72"
                    :title="e.name"
                  />
                  <img v-else-if="exImg(e.id)" :src="exImg(e.id)" :alt="e.name" loading="lazy" />
                  <q-icon v-else name="fitness_center" size="24px" />
                  <span
                    v-if="isNoEquipmentExercise(e.equipment_required, e.tags)"
                    class="sw-bw"
                    title="Poids du corps (aucun matériel)"
                    >🤸</span
                  >
                </div>
                <div class="sw-name">
                  {{ e.name }}
                  <HoldMuscleChip :muscle="e.muscle_primary" :time="e.unit === 'time'" />
                </div>
                <div v-if="groupOf(slotOf(e))" class="sw-grp-tag">{{ groupOf(slotOf(e)) }}</div>
              </button>
              <span class="sw-cell-zoom">
                <ExerciseZoom :exercise-id="e.id" :name="e.name" />
              </span>
            </div>
          </template>
        </div>
      </template>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import ExerciseZoom from '@/components/ExerciseZoom.vue';
import { computed, ref, watch } from 'vue';
import { useQuasar } from 'quasar';
import ExerciseAnim from './ExerciseAnim.vue';
import HoldMuscleChip from './HoldMuscleChip.vue';
import { exerciseImage, exerciseFrames } from '@/data/exerciseImages';
import { comboSlot, familyBlocksBy, groupVariantFamilies, ladderStepOf } from '@/data/combo';
import { exerciseInterest } from '@/data/exerciseInterest';
import ExerciseFamily, { type FamilyStep } from './ExerciseFamily.vue';
import { exoAvailability, occupantsOf } from '@/lib/exoExclusivity';
import {
  comboTransferBlocker,
  comboTransferMessage,
  comboTransferPlan,
  comboUnitBlocker,
  legUnitChoices,
  switchLegUnit,
  type ComboCountMode,
  legDone,
  legRemaining,
  legSets,
  legMode,
  legIsHold,
  COMBO_TRANSFER_BLOCK_LABEL,
  transferSlotFor,
  type ComboChallenge,
  type ComboLeg,
  type ComboNewExercise,
  type ComboSetWork,
  type ComboTransferPlan,
  type ComboTransferScope,
  type ComboTransferTarget,
} from '@/lib/combo';
import { repRangeForExercise, DEFAULT_OBJECTIVE } from '@/lib/repScheme';
import {
  repWeightFromExercise,
  isBodyweightExercise,
  isNoEquipmentExercise,
} from '@/lib/challenges';
import { isTennisExercise } from '@/lib/tennisTraining';
import { useLibraryStore, type ExerciseRow } from '@/stores/library';
import { useChallengesStore, isCardioChallengeRow } from '@/stores/challenges';
import { useComboStore } from '@/stores/combo';
import { useProfileStore } from '@/stores/profile';

const props = defineProps<{
  modelValue: boolean;
  /** Id du Défi 360 : on relit la version du store, toujours à jour. */
  comboId: string | null;
  /** Exo à quitter (son id). */
  exerciseId: string | null;
  /** ➕ Sans exo à quitter : le groupe auquel AJOUTER un exo (défi « par groupe »). */
  addSlot?: string | null;
}>();
const emit = defineEmits<{ 'update:modelValue': [v: boolean]; done: [message: string] }>();

const $q = useQuasar();
const library = useLibraryStore();
const challenges = useChallengesStore();
const combo = useComboStore();
const profile = useProfileStore();

const c = computed<ComboChallenge | null>(
  () => combo.list.find((x) => x.id === props.comboId) ?? null,
);
const leg = computed<ComboLeg | null>(
  () => c.value?.legs.find((l) => l.exercise_id === props.exerciseId) ?? null,
);
const doneCount = computed(() => (leg.value ? legDone(leg.value) : 0));
const restCount = computed(() => (leg.value ? legRemaining(leg.value) : 0));
/** Basculer le reste : il faut du restant, et soit du fait (l'exo garde son objectif atteint),
 *  soit au moins 2 restants (une PART du reste laisse un objectif > 0 à l'exo). */
const canRest = computed(() => (doneCount.value > 0 ? restCount.value > 0 : restCount.value > 1));
/** 🔀 Combien du reste on peut basculer : tout si l'exo est entamé, sinon tout sauf 1 (l'exo
 *  ne peut pas rester avec un objectif nul). */
const amountMax = computed(() =>
  doneCount.value > 0 ? restCount.value : Math.max(1, restCount.value - 1),
);
/** La part choisie (par défaut tout), toujours dans [1, amountMax]. */
const amount = ref(0);
const amountEff = computed(() =>
  Math.min(amountMax.value, Math.max(1, amount.value || amountMax.value)),
);
const amountStep = computed(() => {
  const m = leg.value ? legMode(leg.value) : 'sets';
  return m === 'sets' ? 1 : m === 'time' ? 10 : 5;
});
function stepAmount(d: number) {
  amount.value = Math.min(amountMax.value, Math.max(1, amountEff.value + d * amountStep.value));
}
/** Portée choisie : le reste par défaut dès que l'exo est entamé (le cas courant : finir ses
 *  séries manquantes sur un autre exo), sinon tout. Remise à chaque ouverture. */
const scope = ref<ComboTransferScope>('all');
watch(
  () => [props.modelValue, props.exerciseId] as const,
  ([open]) => {
    if (!open) return;
    scope.value = canRest.value && doneCount.value > 0 ? 'rest' : 'all';
    amount.value = 0;
  },
  { immediate: true },
);
const effScope = computed<ComboTransferScope>(() => (canRest.value ? scope.value : 'all'));
/** La part à passer au blocage / au plan : seulement en portée `rest`. */
const moveAmount = computed(() => (effScope.value === 'rest' ? amountEff.value : undefined));
const unitWord = computed(() => {
  const m = leg.value ? legMode(leg.value) : 'sets';
  return m === 'sets' ? 'séries' : m === 'time' ? 'secondes' : 'reps';
});

const lib = ref<ExerciseRow[]>([]);
const loading = ref(false);
const busy = ref(false);
watch(
  () => props.modelValue,
  async (open) => {
    if (!open || lib.value.length) return;
    loading.value = true;
    try {
      if (challenges.list.length === 0) await challenges.fetchMine();
      lib.value = await library.fetchAll();
    } finally {
      loading.value = false;
    }
  },
  { immediate: true },
);

const adding = computed(() =>
  !leg.value && props.addSlot ? (comboSlot(props.addSlot) ?? null) : null,
);

/** Un exo neuf : construit comme l'assistant de création le pose sur un exo. */
function newExercise(e: ExerciseRow): ComboNewExercise {
  const time = e.unit === 'time';
  const range = repRangeForExercise(profile.profile?.objective ?? DEFAULT_OBJECTIVE, {
    time,
    muscle_primary: e.muscle_primary,
    id: e.id,
  });
  return {
    exercise_id: e.id,
    exercise_name: e.name,
    muscle_primary: e.muscle_primary,
    rep_weight: repWeightFromExercise(e.muscle_secondary, e.equipment_required, e.name),
    time,
    assistable: !time && isBodyweightExercise(e.equipment_required, e.name),
    rep_min: range.min,
    rep_max: range.max,
  };
}

/** Les autres exos du défi vers lesquels on peut basculer (même groupe, même comptage). */
const inCombo = computed(() => {
  const cc = c.value;
  const l = leg.value;
  if (!cc || !l) return [];
  return cc.legs.filter(
    (x) =>
      x !== l &&
      comboTransferBlocker(
        cc,
        l.exercise_id,
        { leg: x.exercise_id },
        effScope.value,
        moveAmount.value,
      ) === null,
  );
});

/** 💡 Les exos que seule la bascule du RESTE permet (reps ↔ secondes, `entryUnit`) : en bascule
 *  entière ils sont absents, on le dit au lieu de laisser croire qu'il n'y en a pas. */
const entryHidden = computed(() => {
  const cc = c.value;
  const l = leg.value;
  if (!cc || !l || effScope.value !== 'all' || !canRest.value) return 0;
  const occ = occupantsOf(
    challenges.list.filter((ch) => !isCardioChallengeRow(ch)),
    [],
  );
  return lib.value.filter(
    (e) =>
      !isTennisExercise(e) &&
      !exoAvailability(e.id, occ).classic &&
      comboTransferBlocker(cc, l.exercise_id, { exercise: newExercise(e) }, 'all') === 'entryUnit',
  ).length;
});

/** Exos neufs du groupe : même règle que l'assistant de création (muscle de l'emplacement,
 *  pas de tennis, pas un exo déjà pris par un challenge muscu actif), puis le blocage de la
 *  lib (même comptage, mouvement pas déjà ailleurs dans le défi). Favoris en tête. */
const fresh = computed(() => {
  const cc = c.value;
  const l = leg.value;
  const add = adding.value;
  if (!cc || (!l && !add)) return [];
  // Un exo pris par un challenge actif n'est pas proposé — sauf un exo qui se fractionne occupé
  // par un challenge FRACTIONNÉ (exception de l'exclusivité, cf. `exoExclusivity`).
  const occ = occupantsOf(
    challenges.list.filter((ch) => !isCardioChallengeRow(ch)),
    [],
  );
  const fav = new Set(profile.profile?.favorite_exercises ?? []);
  const all = lib.value
    .filter(
      (e) =>
        !isTennisExercise(e) &&
        !exoAvailability(e.id, occ).classic &&
        (l
          ? comboTransferBlocker(
              cc,
              l.exercise_id,
              { exercise: newExercise(e) },
              effScope.value,
              moveAmount.value,
            ) === null
          : add!.muscles.includes(e.muscle_primary ?? '') &&
            !cc.legs.some((x) => x.exercise_id === e.id)),
    )
    .sort(
      (a, b) =>
        (fav.has(b.id) ? 1 : 0) - (fav.has(a.id) ? 1 : 0) ||
        (a.tags?.includes('variante') ? 1 : 0) - (b.tags?.includes('variante') ? 1 : 0),
    );
  // ⚠️ Seulement ce que tu peux faire avec TON matériel (signalé : des machines de salle chez
  // quelqu'un qui n'y va pas). Rien de faisable → on montre tout plutôt qu'une feuille vide.
  const owned = new Set<string>(profile.profile?.available_equipment ?? []);
  const mine = all.filter((e) => (e.equipment_required ?? []).every((r) => owned.has(r)));
  // 🧩 Les variantes à côté de leur exo de base (la famille prend la place de son premier membre).
  return groupVariantFamilies(mine.length ? mine : all);
});

const hasAnim = (id: string) => !!exerciseFrames(id);
const exImg = (id: string) => exerciseImage(id);

/** Groupe d'un exo neuf dans le défi (celui où il serait posé). */
function slotOf(e: { muscle_primary?: string | null }): string | undefined {
  return leg.value ? (transferSlotFor(leg.value, e.muscle_primary) ?? undefined) : undefined;
}
/** Étiquette du groupe, seulement s'il diffère de celui de l'exo quitté (jambes). */
function groupOf(slot: string | undefined): string | null {
  if (!slot || !leg.value || slot === leg.value.slot) return null;
  const g = comboSlot(slot);
  return g ? `${g.emoji} ${g.label}` : null;
}

function close() {
  emit('update:modelValue', false);
}

/** 🪜 Les candidats en tuiles : une par famille (niveaux du plus facile au plus dur). */
const freshBlocks = computed(() => familyBlocksBy(fresh.value, (e) => e.id));
function familySteps(items: ExerciseRow[]): FamilyStep[] {
  const fav = new Set(profile.profile?.favorite_exercises ?? []);
  return items.map((e) => ({
    id: e.id,
    name: e.name,
    step: ladderStepOf(e.id)?.step ?? null,
    interest: exerciseInterest(e.id),
    fav: fav.has(e.id),
    time: e.unit === 'time',
  }));
}
function pickById(id: string) {
  const e = fresh.value.find((x) => x.id === id);
  if (e) pick({ exercise: newExercise(e) }, e.name);
}

function pick(to: ComboTransferTarget, name: string) {
  const cc = c.value;
  const l = leg.value;
  if (!cc) return;
  if (!l) {
    if ('exercise' in to) void addExo(to.exercise);
    return;
  }
  const block = comboTransferBlocker(cc, l.exercise_id, to, effScope.value, moveAmount.value);
  if (block) {
    $q.notify({ type: 'warning', message: COMBO_TRANSFER_BLOCK_LABEL[block] });
    return;
  }
  // Squat ↔ Charnière : le volume change de muscle, on le dit avant de valider.
  const toSlot =
    'leg' in to ? cc.legs.find((x) => x.exercise_id === to.leg)?.slot : slotOf(to.exercise);
  const fromG = comboSlot(l.slot);
  const toG = toSlot ? comboSlot(toSlot) : undefined;
  const warn =
    fromG && toG && fromG.key !== toG.key
      ? `Le volume passe du groupe ${fromG.label} (${fromG.muscles.join(', ')}) au groupe ${toG.label} (${toG.muscles.join(', ')}).`
      : null;
  plan.value = comboTransferPlan(
    cc,
    l.exercise_id,
    to,
    profile.profile?.objective ?? null,
    effScope.value,
    moveAmount.value,
  );
  pending.value = { to, name, warn };
}

async function addExo(e: ComboNewExercise) {
  const cc = c.value;
  if (!cc || !props.addSlot || busy.value) return;
  busy.value = true;
  try {
    await combo.addLeg(cc.id, props.addSlot, e);
    emit('done', `➕ ${e.exercise_name} ajouté à ton défi.`);
    close();
  } catch (err) {
    $q.notify({ type: 'negative', message: err instanceof Error ? err.message : 'Échec.' });
  } finally {
    busy.value = false;
  }
}

// ── Correction avant bascule ──────────────────────────────────────────────
const pending = ref<{ to: ComboTransferTarget; name: string; warn: string | null } | null>(null);
const plan = ref<ComboTransferPlan | null>(null);
watch(
  () => props.modelValue,
  (open) => {
    if (!open) cancelPending();
  },
);
// ⏱️ Saisie en secondes (tenue), qu'elle soit comptée en durée ou en séries ; `isSets` = on compte des séries.
const isTime = computed(() => !!leg.value && legIsHold(leg.value));
const isSets = computed(() => !leg.value || legMode(leg.value) === 'sets');
const unitShort = computed(() => (isTime.value ? 's' : 'reps'));
const destAssistable = computed(() => {
  const p = pending.value;
  if (!p) return false;
  if ('leg' in p.to) {
    const id = p.to.leg;
    return !!c.value?.legs.find((x) => x.exercise_id === id)?.assistable;
  }
  return p.to.exercise.assistable;
});
const KG_STEP = 2.5;
const fmtKg = (w: number) => String(Math.round(w * 10) / 10).replace('.', ',');
function stepReps(p: ComboSetWork, d: number) {
  p.reps = Math.max(1, (p.reps || 0) + d * (isTime.value ? 5 : 1));
}
function stepWeight(p: ComboSetWork, d: number) {
  const w = Math.max(0, (p.weight ?? 0) + d * KG_STEP);
  p.weight = w > 0 ? w : null;
}
function stepAll(what: 'reps' | 'weight', d: number) {
  for (const p of plan.value?.sets ?? []) (what === 'reps' ? stepReps : stepWeight)(p, d);
}
function stepTarget(d: number) {
  if (plan.value)
    plan.value.target = Math.max(
      1,
      plan.value.target + d * (isTime.value || plan.value.asTime ? 5 : 1),
    );
}
// 🔁 Le même exo, compté autrement : un bouton par unité possible, avec ce qu'il restera à faire.
const UNIT_LABEL: Record<ComboCountMode, string> = {
  sets: 'En séries',
  time: 'En durée',
  reps: 'En répétitions',
};
const UNIT_WORD: Record<ComboCountMode, string> = { sets: 'séries', time: 's', reps: 'reps' };
const unitOptions = computed(() => {
  const cc = c.value;
  const l = leg.value;
  if (!cc || !l) return [];
  return legUnitChoices(l)
    .filter((m) => comboUnitBlocker(cc, l.exercise_id, m) === null)
    .map((m) => {
      const after = switchLegUnit(cc, l.exercise_id, m).find(
        (x) => x.exercise_id === l.exercise_id,
      )!;
      return {
        mode: m,
        label: UNIT_LABEL[m],
        preview: `Il reste ${legRemaining(l)} ${UNIT_WORD[legMode(l)]} → ${legRemaining(after)} ${UNIT_WORD[m]}`,
      };
    });
});
async function switchUnit(m: ComboCountMode) {
  const cc = c.value;
  const l = leg.value;
  if (!cc || !l || busy.value) return;
  busy.value = true;
  try {
    await combo.switchUnit(cc.id, l.exercise_id, m);
    $q.notify({
      type: 'positive',
      message: `🔁 ${l.exercise_name} : ${UNIT_LABEL[m].toLowerCase()}.`,
    });
    close();
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : 'Échec.' });
  } finally {
    busy.value = false;
  }
}
// ⏱️ Compter la tenue neuve en durée plutôt qu'en séries (portée « reste », exo compté en séries).
const asTime = ref(false);
const canPickTimeUnit = computed(() => {
  const p = pending.value;
  return (
    !!p &&
    !!plan.value &&
    plan.value.scope === 'rest' &&
    'exercise' in p.to &&
    p.to.exercise.time &&
    !!leg.value &&
    legMode(leg.value) === 'sets'
  );
});
function setAsTime(v: boolean) {
  const p = pending.value;
  const cc = c.value;
  const l = leg.value;
  if (!p || !cc || !l) return;
  asTime.value = v;
  plan.value = comboTransferPlan(
    cc,
    l.exercise_id,
    p.to,
    profile.profile?.objective ?? null,
    effScope.value,
    moveAmount.value,
    v,
  );
}
/** « Dips · 12 reps · 20 kg » : ce qu'était la série i avant la bascule. */
function fromLabel(i: number): string {
  const l = leg.value;
  const st = l ? legSets(l)[i] : undefined;
  if (!l || !st) return '';
  const w = st.origin?.done ?? st;
  let t = `${st.origin?.exercise_name ?? l.exercise_name} · ${w.reps} ${unitShort.value}`;
  if (w.weight) t += ` · ${fmtKg(w.weight)} kg`;
  if (w.assisted) t += ' · assisté';
  return t;
}
function cancelPending() {
  pending.value = null;
  plan.value = null;
  asTime.value = false;
}
function confirmPending() {
  const p = pending.value;
  const cc = c.value;
  const l = leg.value;
  if (!p || !plan.value || !cc || !l) return;
  void apply(cc.id, l.exercise_id, p.to, p.name, plan.value);
}

async function apply(
  id: string,
  fromId: string,
  to: ComboTransferTarget,
  name: string,
  chosen: ComboTransferPlan,
) {
  busy.value = true;
  try {
    const legs = await combo.transferLeg(id, fromId, to, chosen);
    if (legs) emit('done', comboTransferMessage(legs, to, chosen, name));
    // 🔀 Une PART du reste est passée : il en reste sur l'exo, la feuille reste ouverte pour la
    // répartir sur un second exo d'un seul geste. Sinon elle se ferme.
    if (chosen.scope === 'rest' && leg.value && restCount.value > 0) {
      cancelPending();
      amount.value = 0;
      scope.value = 'rest';
    } else close();
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : 'Échec.' });
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.sw-switch {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 4px 0 10px;
}
.sw-switch-b {
  min-height: 52px;
  padding: 8px 12px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text);
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 2px;
  cursor: pointer;
  min-width: 0;
}
.sw-switch-b span {
  font-size: 11.5px;
  color: var(--dim);
}
.sw-switch-b:disabled {
  opacity: 0.5;
  cursor: default;
}
.sw-unit {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 4px 0 8px;
}
.sw-unit-lbl {
  font-size: 12.5px;
  color: var(--dim);
}
.sw-unit-b {
  min-height: 44px;
  min-width: 72px;
  padding: 6px 14px;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 10px;
  cursor: pointer;
}
.sw-unit-b.on {
  color: var(--accent-ink);
  background: var(--accent);
  border-color: var(--accent);
}
.sw-scope {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin: 4px 0 8px;
}
.sw-scope-b {
  min-height: 52px;
  padding: 8px 10px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text);
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 2px;
  cursor: pointer;
  min-width: 0;
}
.sw-scope-b span {
  font-size: 11.5px;
  color: var(--dim);
  overflow-wrap: anywhere;
}
.sw-amount {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  margin: 0 0 8px;
  padding: 6px 10px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface-2);
}
.sw-amount-lbl {
  flex: 1 1 100%;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--dim);
}
.sw-all-chip {
  min-height: 44px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text);
  font-size: 13px;
  cursor: pointer;
}
.sw-scope-b.on {
  border-color: var(--accent);
  box-shadow: inset 0 0 0 1px var(--accent);
}
.sw-card {
  width: min(520px, 94vw);
  max-height: 86vh;
  overflow: auto;
  padding: 14px 10px 18px;
  background: var(--surface);
}
.sw-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.sw-title {
  flex: 1;
  min-width: 0;
  font-family: 'Oswald', sans-serif;
  font-size: 18px;
  line-height: 1.2;
}
.sw-note {
  margin: 6px 0 12px;
  font-size: 13px;
  color: var(--dim);
  line-height: 1.4;
}
.sw-grp {
  margin: 12px 0 8px;
  font-size: 12px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--dim);
}
.sw-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.sw-tile {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 4px;
  min-height: 44px;
  padding: 8px;
  background: var(--bg);
  border: 2px solid var(--line-soft, var(--line));
  border-radius: 14px;
  color: var(--text);
  text-align: left;
  cursor: pointer;
}
.sw-tile:hover,
.sw-tile:focus-visible {
  border-color: var(--accent);
}
.sw-tile:disabled {
  opacity: 0.5;
  cursor: default;
}
.sw-cell {
  position: relative;
  display: grid;
}
/* Calque posé sur la vignette : le ⤢ en bas à gauche, loin de l'étoile, de 🤸 et de la coche. */
.sw-cell-zoom {
  position: absolute;
  top: 10px;
  left: 10px;
  right: 10px;
  height: 76px;
  display: flex;
  align-items: flex-end;
  pointer-events: none;
}
.sw-media {
  position: relative;
  display: grid;
  place-items: center;
  height: 76px;
  border-radius: 10px;
  overflow: hidden;
  background: var(--surface-2, var(--surface));
  color: var(--dim);
}
.sw-media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.sw-bw {
  position: absolute;
  top: 4px;
  right: 6px;
  font-size: 14px;
}
.sw-name {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.25;
  overflow-wrap: anywhere;
}
.sw-grp-tag {
  font-size: 11px;
  color: var(--accent);
}
.sw-sub {
  font-size: 12px;
  color: var(--dim);
  font-variant-numeric: tabular-nums;
}
.sw-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 0;
  border-top: 1px solid var(--line);
}
.sw-all {
  border-top: none;
}
.sw-target {
  border-top: 2px solid var(--line);
}
.sw-row-from {
  font-size: 12.5px;
  color: var(--dim);
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.sw-row-n {
  display: inline-block;
  min-width: 18px;
  font-weight: 700;
  color: var(--text);
}
.sw-row-ctl {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 4px;
}
.sw-step {
  display: inline-flex;
  align-items: center;
  gap: 0;
  background: var(--bg);
  border-radius: 12px;
}
.sw-step :deep(.q-btn) {
  min-width: 44px;
  min-height: 44px;
}
.sw-val {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 40px;
  line-height: 1.05;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
.sw-val b {
  font-family: 'Oswald', sans-serif;
  font-size: 17px;
}
.sw-val small {
  font-size: 10px;
  color: var(--dim);
}
.sw-asst {
  min-height: 44px;
  padding: 0 12px;
  border-radius: 12px;
  border: 1.5px solid var(--line);
  background: var(--bg);
  color: var(--dim);
  font-size: 13px;
  cursor: pointer;
}
.sw-asst.on {
  border-color: var(--accent);
  color: var(--text);
}
.sw-warn {
  color: var(--d3);
}
.sw-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 8px;
}
.sw-empty {
  font-size: 13px;
  color: var(--dim);
  padding: 6px 0;
}
</style>
