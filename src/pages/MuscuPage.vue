<template>
  <component :is="embedded ? 'div' : 'q-page'" class="muscu-page" :class="{ embedded }">
    <h1 class="page-title font-display">Muscu</h1>
    <p class="page-sub text-dim">Séance libre, import IA ou ton programme.</p>

    <div class="seg">
      <button class="seg-b" :class="{ on: tab === 'act' }" @click="tab = 'act'">
        <q-icon name="fitness_center" size="18px" /> Séances
      </button>
      <button class="seg-b" :class="{ on: tab === 'hist' }" @click="showHistory">
        <q-icon name="history" size="18px" /> Historique
      </button>
    </div>

    <div v-if="tab === 'act'" class="tiles">
      <button class="tile" @click="renfoOpen = true">
        <q-icon name="auto_awesome" size="30px" />
        <span>Renfo débutant</span>
        <small>Générée selon ton temps</small>
      </button>
      <button class="tile" @click="go('/free')">
        <q-icon name="bolt" size="30px" />
        <span>Séance libre</span>
        <small>Au fil de l'eau</small>
      </button>
      <button class="tile" @click="go('/import')">
        <q-icon name="smart_toy" size="30px" />
        <span>Séance IA</span>
        <small>Importer un JSON</small>
      </button>
      <button class="tile" @click="go('/program')">
        <q-icon name="fitness_center" size="30px" />
        <span>Mon programme</span>
        <small>Séances générées</small>
      </button>
      <button class="tile" @click="go('/stats?scope=muscu')">
        <q-icon name="insights" size="30px" />
        <span>Mes stats</span>
        <small>Volume, corps, progression</small>
      </button>
    </div>

    <section v-if="tab === 'act'" class="quick">
      <div class="quick-head">
        <q-icon name="timer" size="20px" />
        <div>
          <div class="quick-title font-display">Séance rapide</div>
          <div class="quick-desc">
            Juste la durée → XP. Muscu compte en Muscu ; crossfit/hyrox en Spécifique.
          </div>
        </div>
      </div>
      <div class="quick-row">
        <span class="quick-lbl">Type</span>
        <div class="disc-chips">
          <button
            v-for="d in DISCIPLINES"
            :key="d.value"
            class="disc-chip"
            :class="{ on: qDiscipline === d.value }"
            @click="qDiscipline = d.value"
          >
            {{ d.label }}
          </button>
        </div>
      </div>
      <div class="quick-row">
        <span class="quick-lbl">Date</span>
        <q-input v-model="qDate" type="date" filled dense style="max-width: 180px" />
      </div>
      <div class="quick-row">
        <span class="quick-lbl">Durée</span>
        <q-input
          v-model.number="qHours"
          type="number"
          filled
          dense
          suffix="h"
          style="max-width: 90px"
        />
        <q-input
          v-model.number="qMinutes"
          type="number"
          filled
          dense
          suffix="min"
          style="max-width: 100px"
        />
      </div>
      <q-btn
        class="full-width q-mt-sm"
        color="primary"
        text-color="dark"
        no-caps
        icon="check"
        label="Enregistrer la séance"
        :loading="saving"
        @click="saveQuick"
      />
    </section>

    <template v-else>
      <div v-if="loading" class="column items-center q-mt-lg">
        <q-spinner color="primary" size="28px" />
      </div>
      <div v-else-if="!filteredRows.length" class="empty">
        {{
          activeFilter
            ? 'Aucune séance pour ce sport.'
            : "Aucune séance enregistrée pour l'instant."
        }}
      </div>

      <div v-if="activeFilter" class="filter-banner">
        <span
          >Historique : <b>{{ filterLabel }}</b></span
        >
        <button class="filter-clear" @click="clearFilter">Tout voir ✕</button>
      </div>

      <div v-if="filteredRows.length" class="hist-sub">Séances</div>
      <div v-for="r in filteredRows" :key="r.id" class="log-card" @click="open(r.id)">
        <div class="log-main">
          <div class="log-name">{{ r.payload.name || 'Séance' }}</div>
          <div class="log-meta">
            {{ fmtDate(r.performed_at) }} ·
            {{ volume(r) > 0 ? volume(r) + ' kg' : (r.payload.duration_min || 0) + ' min'
            }}<template v-if="r.payload.global_difficulty">
              · note {{ r.payload.global_difficulty }}/4</template
            >
            · <span class="log-xp">+{{ sessXp(r) }} XP</span> ·
            <span class="log-en">+{{ sessXp(r) }} ⚡</span>
          </div>
        </div>
        <button class="log-del" aria-label="Supprimer" @click.stop="confirmDelete(r)">
          <q-icon name="delete_outline" size="18px" />
        </button>
        <q-icon name="chevron_right" color="grey-6" size="20px" />
      </div>
      <!-- Les défis ne sont PAS listés ici (doublon) : ils ont leur écran dédié (Challenges). -->
    </template>

    <!-- Générateur de séance renfo débutant : temps dispo + matériel → séance générée. -->
    <q-dialog v-model="renfoOpen" position="bottom">
      <q-card class="renfo-card">
        <div class="renfo-title font-display">Renfo débutant 🌱</div>
        <div class="renfo-desc">
          Une séance full-body générée selon ton temps et ton matériel — au poids du corps ou avec
          des haltères.
        </div>

        <div class="renfo-lbl">Temps dispo</div>
        <div class="renfo-chips">
          <button
            v-for="t in RENFO_TIMES"
            :key="t"
            class="renfo-chip"
            :class="{ on: renfoMinutes === t }"
            @click="renfoMinutes = t"
          >
            {{ t }} min
          </button>
        </div>

        <div class="renfo-lbl">Matériel</div>
        <div class="renfo-chips">
          <button
            class="renfo-chip"
            :class="{ on: renfoEquip === 'bodyweight' }"
            @click="renfoEquip = 'bodyweight'"
          >
            🤸 Poids du corps
          </button>
          <button
            class="renfo-chip"
            :class="{ on: renfoEquip === 'dumbbells' }"
            @click="renfoEquip = 'dumbbells'"
          >
            🏋️ Haltères
          </button>
        </div>

        <q-btn
          class="renfo-cta"
          color="primary"
          text-color="dark"
          no-caps
          unelevated
          :loading="renfoBusy"
          label="Générer ma séance"
          @click="generateRenfo"
        />
      </q-card>
    </q-dialog>
  </component>
</template>

<script setup lang="ts">
defineProps<{ embedded?: boolean }>();
import { ref, computed, onMounted, nextTick } from 'vue';
import { localDayIso } from '@/lib/localDay';
import { useProgress } from '@/composables/useProgress';
import { useXpFx, xpRing } from '@/composables/useXpFx';
import { useRouter, useRoute } from 'vue-router';
import { useQuasar } from 'quasar';
import { useLogsStore, type LogRow } from '@/stores/logs';
import { useSessionsStore } from '@/stores/sessions';
import { useLibraryStore } from '@/stores/library';
import { useAuthStore } from '@/stores/auth';
import { buildBeginnerSession } from '@/lib/programBuilder';
import { sessionXp, otherSportXp } from '@/lib/athlete';
import { logTonnage } from '@/lib/loadedHold';
import { SCHEMA_VERSION, type SessionLog } from '@/lib/types';

const router = useRouter();
const route = useRoute();
const $q = useQuasar();
const logs = useLogsStore();
const sessions = useSessionsStore();
// Séances NON musculation (prépa physique / crossfit / hyrox…) → leur historique n'est
// PAS l'historique muscu. On repère leurs LOGS par session_id (les vieux logs n'ont pas
// forcément `discipline` en payload — bug historique corrigé côté live.ts pour les neufs).
const specifiqueSessionIds = computed(
  () =>
    new Set(
      sessions.list
        .filter((s) => (s.payload.discipline ?? 'musculation') !== 'musculation')
        .map((s) => s.id),
    ),
);
function isSpecifiqueLog(r: LogRow): boolean {
  const d = r.payload.discipline;
  if (d === 'autre_sport') return true; // « autre sport » a sa propre tuile
  if (d && d !== 'musculation') return true; // prépa/crossfit/hyrox explicite
  return !!r.payload.session_id && specifiqueSessionIds.value.has(r.payload.session_id);
}
const auth = useAuthStore();
const library = useLibraryStore();
const progress = useProgress();
const xpFx = useXpFx();

// ── Générateur de séance renfo débutant (poids du corps / haltères, calé sur le temps) ──
const renfoOpen = ref(false);
const renfoMinutes = ref(30);
const renfoEquip = ref<'bodyweight' | 'dumbbells'>('bodyweight');
const renfoBusy = ref(false);
const RENFO_TIMES = [15, 20, 30, 45] as const;
async function generateRenfo() {
  if (!auth.user?.id || renfoBusy.value) return;
  renfoBusy.value = true;
  try {
    const lib = await library.fetchAll();
    const session = buildBeginnerSession(lib, {
      minutes: renfoMinutes.value,
      equipment: renfoEquip.value,
    });
    if (!session.exercises.length) {
      $q.notify({
        type: 'warning',
        message: 'Aucun exercice disponible pour cette configuration.',
      });
      return;
    }
    const id = await sessions.insert(auth.user.id, session);
    renfoOpen.value = false;
    await router.push(`/session/${id}/detail`);
  } catch (e) {
    $q.notify({
      type: 'negative',
      message: e instanceof Error ? e.message : 'Génération impossible.',
    });
  } finally {
    renfoBusy.value = false;
  }
}

const tab = ref<'act' | 'hist'>('act');
const loading = ref(false);
const rows = ref<LogRow[]>([]);
let fetched = false;

function todayIso(): string {
  return localDayIso(new Date());
}
function performedAtIso(dateIso: string): string {
  const [y, m, dd] = dateIso.split('-').map((n) => Number(n) || 0);
  const now = new Date();
  const dt = new Date(
    y!,
    (m ?? 1) - 1,
    dd ?? 1,
    now.getHours(),
    now.getMinutes(),
    now.getSeconds(),
  );
  return dt.toISOString();
}

type QuickDiscipline = 'musculation' | 'crossfit' | 'hyrox' | 'mobilite';
// Crossfit / Hyrox sont désormais des « Autre sport » (accueil → global + stats via
// signature). Ici on garde juste Muscu et Mobilité.
const DISCIPLINES: { value: QuickDiscipline; label: string }[] = [
  { value: 'musculation', label: 'Muscu' },
  { value: 'mobilite', label: 'Mobilité' },
];
const qDate = ref(todayIso());
const qHours = ref<number>(1);
const qMinutes = ref<number>(0);
const qDiscipline = ref<QuickDiscipline>('musculation');
const saving = ref(false);

async function saveQuick() {
  const uid = auth.user?.id;
  if (!uid) return;
  const totalMin = (qHours.value || 0) * 60 + (qMinutes.value || 0);
  if (totalMin <= 0) {
    $q.notify({ type: 'warning', message: 'Renseigne une durée.' });
    return;
  }
  saving.value = true;
  // Snapshot AVANT pour l'animation : le niveau de la TUILE d'accueil de la discipline
  // (celui qu'on retrouve ensuite), pas la piste Muscu calculée sur l'XP.
  const disc = qDiscipline.value;
  const tile = progress.sessionTile(disc === 'musculation' ? {} : { discipline: disc });
  const beforeM = progress.tileSnapshot(tile.key);
  const beforeG = progress.global.value;
  try {
    const iso = performedAtIso(qDate.value);
    const label = DISCIPLINES.find((d) => d.value === disc)?.label ?? 'Muscu';
    const log: SessionLog = {
      schema_version: SCHEMA_VERSION,
      type: 'session_log',
      id: crypto.randomUUID(),
      name: `Séance ${label.toLowerCase()}`,
      started_at: iso,
      ended_at: iso,
      duration_min: totalMin,
      exercises: [],
      // musculation = piste Muscu ; crossfit/hyrox = piste Spécifique (cf. useProgress).
      ...(disc !== 'musculation' ? { discipline: disc } : {}),
    };
    await logs.insert(uid, log);
    $q.notify({
      type: 'positive',
      message: `Séance enregistrée — XP ${disc === 'musculation' ? 'muscu' : 'spécifique'} gagné.`,
    });
    await nextTick();
    xpFx.show([
      xpRing('muscu', '🏋️', tile.label, beforeM, progress.tileSnapshot(tile.key)),
      xpRing('global', '🌍', 'Global', beforeG, progress.global.value),
    ]);
    qDate.value = todayIso();
    qHours.value = 1;
    qMinutes.value = 0;
    qDiscipline.value = 'musculation';
    fetched = false; // l'historique se rechargera à la prochaine ouverture
    // Saisie enregistrée → retour à l'accueil (comme le cardio ; l'animation d'XP est un
    // overlay global, elle continue par-dessus).
    void router.push('/');
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : 'Échec.' });
  } finally {
    saving.value = false;
  }
}

async function go(path: string) {
  await router.push(path);
}
function showHistory() {
  tab.value = 'hist';
  void loadHistory();
}

function volume(r: LogRow): number {
  return logTonnage(r.payload);
}
const sessXp = (r: LogRow) =>
  r.payload.discipline === 'autre_sport'
    ? otherSportXp(r.payload.duration_min ?? 0, r.payload.name)
    : sessionXp(r.payload);

// Filtre d'historique (arrive depuis une tuile d'accueil : disc:<x> ou sport:<nom>).
const DISC_FILTER_LABEL: Record<string, string> = {
  musculation: 'Muscu',
  crossfit: 'Crossfit',
  hyrox: 'Hyrox',
  mobilite: 'Mobilité',
  prepa_physique: 'Prépa physique',
};
const activeFilter = computed(() => (route.query.filter as string) || '');
const filterLabel = computed(() => {
  const f = activeFilter.value;
  if (f.startsWith('sport:')) return f.slice(6);
  if (f.startsWith('disc:')) return DISC_FILTER_LABEL[f.slice(5)] ?? f.slice(5);
  return '';
});
function matchesFilter(r: LogRow): boolean {
  const f = activeFilter.value;
  const disc = r.payload.discipline ?? 'musculation';
  // Défaut (sans filtre) : l'historique muscu = MUSCULATION PURE. On exclut prépa/tennis/
  // crossfit/hyrox/« autre sport » — repérés par leur discipline OU leur session (les
  // vieux logs n'ont pas `discipline` en payload). Un filtre `disc:…` explicite réaffiche.
  if (!f) return !isSpecifiqueLog(r);
  if (f.startsWith('disc:')) return disc === f.slice(5);
  if (f.startsWith('sport:'))
    return disc === 'autre_sport' && (r.payload.name || 'Autre') === f.slice(6);
  return true;
}
const filteredRows = computed(() => rows.value.filter(matchesFilter));
function clearFilter() {
  void router.replace({ query: { tab: 'hist' } });
}
function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
async function open(id: string) {
  await router.push(`/bilan/${id}?h=1`);
}

function confirmDelete(r: LogRow) {
  $q.dialog({
    title: 'Supprimer la séance',
    message: `« ${r.payload.name || 'Séance'} » du ${fmtDate(r.performed_at)} sera supprimée définitivement.`,
    cancel: { label: 'Annuler', flat: true },
    ok: { label: 'Supprimer', color: 'negative' },
  }).onOk(() => {
    $q.loading.show({ message: 'Suppression…' });
    logs
      .remove(r.id)
      .then(() => {
        rows.value = rows.value.filter((x) => x.id !== r.id);
        $q.notify({ type: 'positive', message: 'Séance supprimée.' });
      })
      .catch((e: unknown) =>
        $q.notify({ type: 'negative', message: e instanceof Error ? e.message : 'Échec.' }),
      )
      .finally(() => $q.loading.hide());
  });
}

async function loadHistory() {
  if (fetched) return;
  fetched = true;
  loading.value = true;
  try {
    // Les séances (pour repérer les logs de prépa/tennis par session_id) + l'historique.
    const [r] = await Promise.all([logs.fetchRecent(50), sessions.fetchMine()]);
    rows.value = r;
  } catch (e) {
    $q.notify({
      type: 'negative',
      message: e instanceof Error ? e.message : 'Chargement impossible.',
    });
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  if (route.query.tab === 'hist') tab.value = 'hist';
  if (tab.value === 'hist') void loadHistory();
});
</script>

<style scoped lang="scss">
.muscu-page {
  background: var(--bg);
  min-height: 100vh;
  padding: 20px 16px 32px;
}
.muscu-page.embedded {
  min-height: 0;
}
.page-title {
  font-size: 30px;
  font-weight: 700;
  color: var(--text);
  margin: 0;
}
.page-sub {
  margin: 4px 0 20px;
}
.text-dim {
  color: var(--dim);
}
.seg {
  display: flex;
  gap: 6px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 4px;
  margin-bottom: 16px;
}
.seg-b {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 9px 8px;
  border: none;
  border-radius: 9px;
  background: transparent;
  color: var(--dim);
  font-family: var(--font-display);
  font-weight: 600;
  font-size: 13px;
  cursor: pointer;
  transition:
    background 0.12s,
    color 0.12s;
}
.seg-b.on {
  background: var(--accent);
  color: var(--accent-ink, #15120e);
}
.tiles {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
/* Nombre impair : la dernière tuile prend toute la largeur. */
.tiles > .tile:last-child:nth-child(odd) {
  grid-column: 1 / -1;
}
.quick {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 16px;
  padding: 16px;
  margin-top: 12px;
}
.quick-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}
.quick-head .q-icon {
  color: var(--accent);
}
.quick-title {
  font-weight: 600;
  color: var(--text);
}
.quick-desc {
  font-size: 12px;
  color: var(--dim);
}
.quick-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}
.quick-lbl {
  font-size: 13px;
  color: var(--dim);
  min-width: 48px;
}
.disc-chips {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.disc-chip {
  min-height: 44px;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--dim);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}
.disc-chip.on {
  border-color: var(--accent);
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 14%, transparent);
}
/* Dialogue « Renfo débutant » (temps + matériel → génération). */
.renfo-card {
  width: 100%;
  max-width: 480px;
  padding: 20px 18px 24px;
  border-radius: 18px 18px 0 0;
  background: var(--surface);
}
.renfo-title {
  font-size: 20px;
  font-weight: 700;
  color: var(--text);
}
.renfo-desc {
  font-size: 13px;
  color: var(--dim);
  line-height: 1.4;
  margin: 4px 0 6px;
}
.renfo-lbl {
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.4px;
  color: var(--dim);
  margin: 16px 0 8px;
}
.renfo-chips {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.renfo-chip {
  padding: 9px 14px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
}
.renfo-chip.on {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 16%, transparent);
}
.renfo-cta {
  width: 100%;
  height: 50px;
  margin-top: 22px;
  border-radius: 14px;
  font-weight: 700;
  font-size: 15px;
}
.tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 96px;
  padding: 12px 10px;
  border-radius: 16px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
  font-family: var(--font-display);
  font-weight: 600;
  font-size: 16px;
  cursor: pointer;
  transition: transform 0.08s;
}
.tile .q-icon {
  color: var(--accent);
}
.tile small {
  font-family: var(--font-body, inherit);
  font-weight: 400;
  font-size: 12px;
  color: var(--dim);
}
.tile:active {
  transform: scale(0.98);
  border-color: var(--accent);
}
.tile span {
  text-align: center;
}
.tile small {
  text-align: center;
}
.empty {
  color: var(--dim);
  padding: 24px 4px;
}
.log-card {
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 14px 16px;
  margin-bottom: 10px;
  cursor: pointer;
}
.log-card:active {
  border-color: var(--accent);
}
.log-card.static {
  cursor: default;
}
.log-card.static:active {
  border-color: var(--line);
}
.hist-sub {
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--dim);
  margin: 6px 2px 8px;
}
.filter-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  background: var(--surface);
  border: 1px solid var(--accent);
  border-radius: 10px;
  padding: 8px 12px;
  margin-bottom: 10px;
  font-size: 13px;
}
.filter-clear {
  border: none;
  background: transparent;
  color: var(--accent);
  font-weight: 700;
  font-size: 12px;
  cursor: pointer;
  flex-shrink: 0;
}
.log-xp {
  color: var(--accent);
  font-weight: 700;
}
.log-en {
  color: var(--text);
  opacity: 0.75;
  font-weight: 700;
}
.log-main {
  flex: 1;
  min-width: 0;
}
.log-name {
  font-weight: 600;
  font-size: 16px;
  color: var(--text);
}
.log-meta {
  color: var(--dim);
  font-size: 13px;
  margin-top: 4px;
}
.log-del {
  background: none;
  border: none;
  color: var(--d4);
  cursor: pointer;
  padding: 2px;
}
</style>
