<template>
  <!-- Historique des séries d'un exo du Défi 360. S'ouvre en touchant l'avancement
       « 2/12 séries », sur la fiche du 360 comme sur l'onglet 🎯 Défi 360 : un seul
       composant, sinon les deux listes finiraient par ne plus montrer la même chose. -->
  <q-dialog :model-value="modelValue" @update:model-value="emit('update:modelValue', $event)">
    <q-card class="hist-card">
      <div class="hist-title font-display">{{ leg?.exercise_name }}</div>
      <div class="hist-desc">
        {{ plainCount }} série{{ plainCount > 1 ? 's' : '' }}
        <template v-if="miniReps"> · {{ miniReps }} reps en mini-séries</template>
      </div>
      <div v-if="!lines.length" class="hist-empty">Aucune série enregistrée.</div>
      <p v-else-if="tappable" class="hist-hint" data-test="hist-hint">
        Touche une série pour la corriger ou la retirer.
      </p>
      <div v-if="lines.length" class="hist-list">
        <div
          v-for="(l, i) in lines"
          :key="i"
          class="hist-row"
          :class="{ tap: tappable && l.kind === 'set' }"
          :role="tappable && l.kind === 'set' ? 'button' : undefined"
          :tabindex="tappable && l.kind === 'set' ? 0 : undefined"
          :aria-label="
            tappable && l.kind === 'set'
              ? `Corriger ou retirer la série ${l.index + 1} : ${leg?.exercise_name}`
              : undefined
          "
          :data-test="
            tappable && l.kind === 'set' ? (isHold ? 'hist-hold-row' : 'hist-set-row') : undefined
          "
          @click="tappable && l.kind === 'set' && emit('edit', l.index)"
          @keydown.enter="tappable && l.kind === 'set' && emit('edit', l.index)"
        >
          <span class="hist-n">{{ lines.length - i }}</span>
          <!-- Mini-séries (« +1 ») d'un jour : UNE ligne, pas une par prise. -->
          <span v-if="l.kind === 'mini'" class="hist-main"
            >{{ miniLineLabel(l) }} <span class="hist-pill hist-mini">🔁 fractionné</span></span
          >
          <span v-else class="hist-main">
            {{ l.set.reps }} {{ unit }}
            <span v-if="l.set.weight" class="hist-pill hist-kg">{{ l.set.weight }} kg</span>
            <span v-if="l.set.lest" class="hist-pill hist-kg">🧱 {{ holdLestLabel(l.set) }}</span>
            <span v-if="l.set.assisted" class="hist-pill hist-asst">🟧 assisté</span>
            <span v-else-if="l.set.band" class="hist-pill hist-band"
              >🟦 élastique {{ elasticBandLabel(l.set.band).toLowerCase() }}</span
            >
            <!-- Série faite sur un autre exo, basculée ici par un changement d'exo. -->
            <span v-if="l.set.before" class="hist-origin" data-test="hist-before"
              >↩ avant le changement d’unité</span
            >
            <span v-if="l.set.origin" class="hist-origin">↪ {{ setOriginLabel(leg!, l.set) }}</span>
          </span>
          <span v-if="tappable && l.kind === 'set'" class="hist-edit" aria-hidden="true">✏️</span>
          <span class="hist-date">{{ fmtDay(l.kind === 'mini' ? l.date : l.set.date) }}</span>
        </div>
      </div>
      <!-- ⏱ Un exo en durée n'a plus de ＋ sur sa ligne (le chrono l'a remplacé) : la saisie à la main
           passe par ici. -->
      <div v-if="manualAdd" class="hist-manual">
        <q-btn
          class="hist-remove-btn full-width"
          outline
          no-caps
          color="primary"
          label="＋ Saisir une durée à la main"
          data-test="hist-add"
          @click="emit('add', leg!)"
        />
      </div>
      <!-- 🗑 Un exo ajouté en trop (défi « par groupe » en cours) : retrait en DEUX gestes. -->
      <div v-if="removal" class="hist-remove">
        <p v-if="removal.reason" class="hist-remove-note" data-test="hist-remove-reason">
          🗑 {{ removal.reason }}
        </p>
        <template v-else-if="confirming">
          <p class="hist-remove-note" role="status">
            L’objectif du groupe ne change pas. Tant que ce défi dure, tu ne pourras pas l’y
            remettre.
          </p>
          <div class="hist-remove-row">
            <q-btn
              class="hist-remove-btn"
              flat
              no-caps
              label="Garder"
              data-test="hist-remove-cancel"
              @click="confirming = false"
            />
            <q-btn
              class="hist-remove-btn"
              unelevated
              no-caps
              color="negative"
              label="Oui, le retirer"
              :loading="removing"
              data-test="hist-remove-confirm"
              @click="remove"
            />
          </div>
        </template>
        <q-btn
          v-else
          class="hist-remove-btn full-width"
          outline
          no-caps
          color="negative"
          label="🗑 Retirer l’exercice du défi"
          data-test="hist-remove"
          @click="confirming = true"
        />
      </div>
      <div class="hist-actions">
        <q-btn flat no-caps label="Fermer" @click="emit('update:modelValue', false)" />
      </div>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useQuasar } from 'quasar';
import { useComboStore } from '@/stores/combo';
import {
  comboLegBlocked,
  comboLegRemoveReason,
  comboMode,
  groupSetLines,
  holdLestLabel,
  legIsHold,
  legSets,
  miniLineLabel,
  setOriginLabel,
  elasticBandLabel,
  type ComboChallenge,
  type ComboLeg,
} from '@/lib/combo';

const props = defineProps<{
  modelValue: boolean;
  leg: ComboLeg | null;
  /** Défi en cours : une série de TENUE se corrige en touchant sa ligne (événement `edit`). */
  editable?: boolean;
  /** Le défi de cet exo : « par groupe » et en cours, la fenêtre propose de retirer l'exo. */
  combo?: ComboChallenge | null;
}>();
const emit = defineEmits<{
  'update:modelValue': [boolean];
  edit: [index: number];
  /** Saisir une durée à la main sur cet exo (la fenêtre de saisie s'ouvre côté écran). */
  add: [leg: ComboLeg];
}>();
const isHold = computed(() => !!props.editable && !!props.leg && legIsHold(props.leg));
/** Une série se touche pour être corrigée ou retirée : toujours pour une tenue, et pour toute série
 *  d'un défi « par groupe » (sa ligne n'a plus de case de série à toucher : seul le ＋ retirait la
 *  dernière, grisé dès que le groupe est bouclé). Le mode « par exercice » garde ses bulles. */
const tappable = computed(
  () =>
    !!props.editable &&
    !!props.leg &&
    (legIsHold(props.leg) || (!!props.combo && comboMode(props.combo) === 'group')),
);

/** La section « retirer » : absente hors défi « par groupe » en cours, et dès que l'exo est parti
 *  (la fenêtre se ferme encore). `reason` = pourquoi c'est refusé, `null` si c'est possible. */
const removal = computed(() => {
  const c = props.combo;
  const id = props.leg?.exercise_id;
  if (!c || !id || c.status !== 'active' || comboMode(c) !== 'group') return null;
  if (!c.legs.some((l) => l.exercise_id === id)) return null;
  return { reason: comboLegRemoveReason(c, id) };
});
/** Saisie à la main d'une durée : un exo en durée d'un défi « par groupe » en cours dont le groupe
 *  n'est pas bouclé (son ＋ a laissé la place au chrono). */
const manualAdd = computed(() => {
  const c = props.combo;
  const l = props.leg;
  if (!c || !l || c.status !== 'active' || comboMode(c) !== 'group') return false;
  const mine = c.legs.find((x) => x.exercise_id === l.exercise_id);
  return !!mine && legIsHold(mine) && !comboLegBlocked(c, mine);
});
const $q = useQuasar();
const store = useComboStore();
const confirming = ref(false);
const removing = ref(false);
// Une nouvelle ouverture (ou un autre exo) repart de la demande, jamais de la confirmation.
watch(
  () => [props.modelValue, props.leg?.exercise_id],
  () => (confirming.value = false),
);
async function remove() {
  const c = props.combo;
  const leg = props.leg;
  if (!c || !leg || removing.value) return;
  removing.value = true;
  try {
    await store.removeLeg(c.id, leg.exercise_id);
    emit('update:modelValue', false);
    $q.notify({ type: 'positive', message: `« ${leg.exercise_name} » retiré du défi.` });
  } catch {
    $q.notify({ type: 'negative', message: 'Retrait impossible, réessaie dans un instant.' });
  } finally {
    removing.value = false;
  }
}

// Les plus récentes en tête : c'est la dernière série qu'on vient vérifier.
// Mini-séries du fractionné regroupées par jour : une ligne « 7 reps · 6 prises ».
const lines = computed(() => (props.leg ? groupSetLines(legSets(props.leg)).reverse() : []));
const plainCount = computed(() => lines.value.filter((l) => l.kind === 'set').length);
const miniReps = computed(() =>
  lines.value.reduce((a, l) => a + (l.kind === 'mini' ? l.reps : 0), 0),
);
// Un exo au TEMPS (gainage) compte des secondes, pas des reps.
const unit = computed(() => (props.leg && legIsHold(props.leg) ? 's' : 'reps'));

function fmtDay(iso: string): string {
  return new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
  });
}
</script>

<style scoped lang="scss">
.hist-card {
  background: var(--surface);
  color: var(--text);
  padding: 18px 16px;
  border-radius: 16px;
  width: 320px;
  max-width: 92vw;
}
.hist-title {
  font-size: 18px;
  font-weight: 700;
}
.hist-desc {
  font-size: 12.5px;
  color: var(--dim);
  margin: 4px 0 14px;
}
.hist-hint {
  margin: -6px 0 10px;
  font-size: 12px;
  color: var(--dim);
}
.hist-empty {
  color: var(--dim);
  font-size: 13px;
  padding: 8px 0;
}
.hist-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 300px;
  overflow-y: auto;
}
.hist-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 9px;
  border-radius: 8px;
  background: var(--surface-2);
}
.hist-row.tap {
  min-height: 44px;
  cursor: pointer;
}
.hist-edit {
  font-size: 13px;
  opacity: 0.7;
}
.hist-n {
  min-width: 20px;
  font-family: var(--font-display);
  font-weight: 700;
  color: var(--accent);
}
.hist-main {
  flex: 1;
  font-size: 13px;
  color: var(--text);
}
.hist-pill {
  display: inline-block;
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
  padding: 4px 8px;
  margin-left: 6px;
  border-radius: 999px;
  border: 1px solid var(--line);
  white-space: nowrap;
}
.hist-kg {
  color: var(--text);
}
.hist-band {
  color: var(--accent);
  border-color: var(--accent);
}
.hist-mini {
  color: var(--accent);
  border-color: var(--accent);
}
.hist-asst {
  color: var(--d3, #ffb23f);
  border-color: var(--d3, #ffb23f);
}
.hist-origin {
  display: block;
  font-size: 11px;
  color: var(--dim);
}
.hist-date {
  font-size: 11px;
  color: var(--dim);
}
.hist-manual {
  margin-top: 14px;
}
.hist-remove {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
}
.hist-remove-note {
  margin: 0 0 8px;
  font-size: 12.5px;
  line-height: 1.35;
  color: var(--dim);
}
.hist-remove-row {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.hist-remove-btn {
  min-height: 44px;
}
.hist-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 8px;
}
</style>
