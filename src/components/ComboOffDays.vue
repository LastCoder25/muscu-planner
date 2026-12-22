<template>
  <div v-if="combo.status === 'active'" class="cod">
    <!-- 📅 Pastille d'entrée : un toucher ouvre la feuille (jours déjà déclarés en pastille). -->
    <button type="button" class="cod-btn" data-test="offdays-open" @click="open = true">
      <span aria-hidden="true">📅</span>
      <span>Un jour indisponible ?</span>
      <span v-if="declared.length" class="cod-count" data-test="offdays-count">{{ declared.length }}</span>
    </button>
    <div v-if="todayOff" class="cod-today" data-test="offdays-today">
      <p>🛋️ Aujourd’hui est un jour indisponible : rien à faire, profite.</p>
      <!-- 🔓 v1.423.0 : finalement on peut s'entraîner → un toucher rouvre le jour (objectifs d'origine). -->
      <button
        type="button"
        class="cod-reopen"
        :disabled="busy"
        data-test="offday-reopen"
        @click="remove(logicalToday())"
      >
        🔓 Finalement, je peux m’entraîner
      </button>
    </div>

    <q-dialog v-model="open" position="bottom">
      <q-card class="cod-card" data-test="offdays-sheet">
        <header class="cod-head">
          <div class="cod-h font-display">📅 Jour indisponible</div>
          <div class="cod-hsub">Choisis le jour, puis ce que devient son volume.</div>
        </header>

        <div class="cod-lbl">Quel jour ?</div>
        <div v-if="choices.length" class="cod-days" role="group" aria-label="Jours du défi">
          <button
            v-for="d in choices"
            :key="d.date"
            type="button"
            class="cod-day"
            :class="{ on: picked === d.date }"
            :aria-pressed="picked === d.date"
            :data-test="'offday-' + d.date"
            @click="picked = d.date"
          >
            <span class="cod-dow">{{ d.dow }}</span>
            <span class="cod-dn font-display">{{ d.num }}</span>
            <span v-if="d.today" class="cod-tag">aujourd’hui</span>
          </button>
        </div>
        <p v-else class="cod-none">Aucun jour restant à déclarer : il faut garder au moins un jour actif.</p>

        <template v-if="picked">
          <div class="cod-lbl">Son volume ?</div>
          <div class="cod-modes" role="group" aria-label="Que devient le volume du jour">
            <button
              type="button"
              class="cod-mode"
              :class="{ on: mode === 'spread' }"
              :aria-pressed="mode === 'spread'"
              data-test="offmode-spread"
              @click="mode = 'spread'"
            >
              <b>↪ Le reporter</b>
              <small>Mêmes objectifs, répartis sur les {{ activeAfter }} jours qui restent.</small>
            </button>
            <button
              type="button"
              class="cod-mode"
              :class="{ on: mode === 'skip' }"
              :aria-pressed="mode === 'skip'"
              data-test="offmode-skip"
              @click="mode = 'skip'"
            >
              <b>✂️ L’annuler</b>
              <small>Objectifs réduits d’autant (≈ −{{ cutPct }} %), rythme inchangé.</small>
            </button>
          </div>
          <q-btn
            unelevated
            no-caps
            color="primary"
            text-color="dark"
            class="cod-ok"
            :loading="busy"
            data-test="offday-confirm"
            label="Confirmer ce jour"
            @click="confirm"
          />
        </template>

        <template v-if="declared.length">
          <div class="cod-lbl">Déjà déclarés · rouvre un jour si tu peux finalement t’entraîner</div>
          <ul class="cod-list">
            <li v-for="o in declared" :key="o.date" class="cod-row">
              <span class="cod-rd">{{ label(o.date) }}</span>
              <span class="cod-rm">{{ o.mode === 'skip' ? '✂️ annulé' : '↪ reporté' }}</span>
              <button
                type="button"
                class="cod-rm-btn"
                :data-test="'offremove-' + o.date"
                @click="remove(o.date)"
              >
                🔓 Rouvrir
              </button>
            </li>
          </ul>
        </template>

        <q-btn flat no-caps class="cod-close" label="Fermer" @click="open = false" />
      </q-card>
    </q-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useQuasar } from 'quasar';
import type { ComboChallenge } from '@/lib/combo';
import {
  activeDayCount,
  comboDates,
  offDayBlocker,
  offDaysOf,
  type OffMode,
} from '@/lib/comboOffDays';
import { logicalToday } from '@/lib/challenges';
import { useComboStore } from '@/stores/combo';

const props = defineProps<{ combo: ComboChallenge }>();
const $q = useQuasar();
const store = useComboStore();

const open = ref(false);
const picked = ref<string | null>(null);
const mode = ref<OffMode>('spread');
const busy = ref(false);

const declared = computed(() => offDaysOf(props.combo));
const todayOff = computed(() => declared.value.some((o) => o.date === logicalToday()));

const dateOf = (iso: string) => new Date(`${iso}T12:00:00`);
function label(iso: string): string {
  return dateOf(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}
/** Les jours qu'on peut encore déclarer : aujourd'hui et la suite, hors jours déjà déclarés. */
const choices = computed(() => {
  const today = logicalToday();
  return comboDates(props.combo)
    .filter((d) => offDayBlocker(props.combo, d, today) === null)
    .map((date) => ({
      date,
      today: date === today,
      dow: dateOf(date).toLocaleDateString('fr-FR', { weekday: 'short' }),
      num: dateOf(date).getDate(),
    }));
});
const activeAfter = computed(() => activeDayCount(props.combo) - 1);
const cutPct = computed(() => Math.round(100 / Math.max(1, props.combo.duration_days)));

async function apply(list: { date: string; mode: OffMode }[], done: string) {
  busy.value = true;
  try {
    await store.setOffDays(props.combo.id, list);
    $q.notify({ type: 'positive', message: done });
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : 'Enregistrement impossible.' });
  } finally {
    busy.value = false;
  }
}
async function confirm() {
  const date = picked.value;
  if (!date) return;
  const m = mode.value;
  await apply(
    [...declared.value, { date, mode: m }],
    m === 'skip' ? 'Jour annulé : objectifs réduits.' : 'Jour reporté : le volume passe sur les autres jours.',
  );
  picked.value = null;
}
async function remove(date: string) {
  await apply(
    declared.value.filter((o) => o.date !== date),
    'Jour rouvert : objectifs et rythme d’origine.',
  );
}
</script>

<style scoped lang="scss">
.cod {
  margin-bottom: 12px;
}
.cod-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
  font-family: inherit;
  font-size: 13px;
  cursor: pointer;
}
.cod-today {
  margin: 8px 0 0;
  font-size: 13px;
  color: var(--dim);
  p {
    margin: 0 0 6px;
  }
}
.cod-reopen {
  min-height: 44px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid var(--accent, #ffd23f);
  background: transparent;
  color: var(--accent, #ffd23f);
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.cod-count {
  min-width: 20px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--accent, #ffd23f);
  color: var(--accent-ink, #1a1605);
  font-size: 12px;
  text-align: center;
}
.cod-card {
  background: var(--surface);
  color: var(--text);
  width: 100%;
  max-width: 560px;
  max-height: 90vh;
  overflow-y: auto;
  padding: 16px 14px 12px;
  border-radius: 20px 20px 0 0;
}
.cod-h {
  font-size: 22px;
}
.cod-hsub {
  font-size: 13px;
  color: var(--dim);
  margin-bottom: 8px;
}
.cod-lbl {
  margin: 12px 0 6px;
  font-size: 12px;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--dim);
}
.cod-days {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(64px, 1fr));
  gap: 8px;
}
.cod-day {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-height: 64px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
  font-family: inherit;
  cursor: pointer;
}
.cod-day.on,
.cod-mode.on {
  border-color: var(--accent, #ffd23f);
  background: color-mix(in srgb, var(--accent, #ffd23f) 14%, var(--surface-2));
}
.cod-dow {
  font-size: 12px;
  color: var(--dim);
  text-transform: capitalize;
}
.cod-dn {
  font-size: 22px;
  line-height: 1;
}
.cod-tag {
  font-size: 10px;
  color: var(--accent, #ffd23f);
}
.cod-none {
  font-size: 13px;
  color: var(--dim);
}
.cod-modes {
  display: grid;
  gap: 8px;
}
.cod-mode {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-height: 56px;
  padding: 8px 12px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}
.cod-mode small {
  font-size: 12px;
  color: var(--dim);
  line-height: 1.35;
}
.cod-ok {
  width: 100%;
  min-height: 48px;
  margin-top: 10px;
}
.cod-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.cod-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 48px;
  padding: 4px 10px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  font-size: 13px;
}
.cod-rd {
  flex: 1;
  min-width: 0;
}
/* Majuscule au jour seulement : « Jeudi 24 décembre », pas « Décembre ». */
.cod-rd::first-letter {
  text-transform: uppercase;
}
.cod-rm {
  color: var(--dim);
}
.cod-rm-btn {
  min-height: 44px;
  padding: 0 6px;
  background: none;
  border: 0;
  color: var(--accent, #ffd23f);
  font-family: inherit;
  font-size: 13px;
  text-decoration: underline;
  cursor: pointer;
}
.cod-close {
  width: 100%;
  min-height: 44px;
  margin-top: 8px;
}
</style>
