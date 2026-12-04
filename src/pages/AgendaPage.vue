<template>
  <component :is="embedded ? 'div' : 'q-page'" class="agenda-page" :class="{ embedded }">
    <h1 class="page-title font-display">Agenda</h1>
    <div class="week-nav">
      <button class="wk-btn" aria-label="Semaine précédente" @click="weekOffset--">‹</button>
      <div class="wk-mid">
        <div class="wk-label">{{ weekOffset === 0 ? 'Cette semaine' : weekLabel }}</div>
        <div class="wk-sub text-dim">{{ total }} activité{{ total > 1 ? 's' : '' }}</div>
      </div>
      <button
        class="wk-btn"
        aria-label="Semaine suivante"
        :disabled="weekOffset >= 0"
        @click="weekOffset++"
      >
        ›
      </button>
    </div>

    <!-- Filtre par sport : consulter l'historique d'un sport dans l'agenda. -->
    <div class="filters">
      <button
        v-for="f in FILTERS"
        :key="f.key"
        class="flt"
        :class="{ on: filter === f.key }"
        @click="filter = f.key"
      >
        {{ f.label }}
      </button>
    </div>

    <div v-if="loading" class="column items-center q-mt-xl">
      <q-spinner color="primary" size="32px" />
    </div>

    <template v-else>
      <div v-if="total === 0" class="wk-empty" data-test="week-empty">
        <span class="we-emo" aria-hidden="true">📅</span>
        <span class="we-txt">Rien d’enregistré {{ weekOffset === 0 ? 'cette semaine' : 'cette semaine-là' }}.</span>
        <button v-if="weekOffset === 0" type="button" class="we-go" @click="router.push('/muscu')">
          Enregistrer une séance
        </button>
      </div>
      <div
        v-for="d in days"
        :key="d.iso"
        class="day"
        :class="{ today: d.iso === todayIso, empty: !d.entries.length }"
      >
        <div class="day-head">
          <span class="day-name">{{ d.label }}</span>
          <span v-if="d.iso === todayIso" class="day-today">aujourd'hui</span>
          <span v-if="!d.entries.length" class="day-empty">—</span>
        </div>
        <!-- 📅 REGROUPÉ PAR SOURCE (v0.967, demandé). Un jour de Défi 360 produit une
             entrée par EXO : la pastille de provenance se répétait sept fois au lieu de
             titrer le bloc une seule fois. L'en-tête porte en plus le TOTAL du groupe —
             ce que le regroupement rend possible, et qu'aucune ligne ne disait.
             ⚠️ Les entrées gardent leur liseré `k-*` : une même source peut porter deux
             natures (un challenge de sortie est un `kind` cardio), et l'en-tête ne doit
             pas trancher à leur place. -->
        <template v-if="d.entries.length">
          <div v-for="g in d.groups" :key="g.source" class="src-group">
            <div class="src-head">
              <q-icon :name="g.icon" size="16px" />
              <span class="src-name">{{ g.source }}</span>
              <span v-if="g.entries.length > 1" class="src-n">{{ g.entries.length }}</span>
              <span v-if="g.xp > 0" class="src-xp font-display">+{{ g.xp }} XP</span>
            </div>
            <div class="day-entries">
              <component
                :is="e.link ? 'button' : 'div'"
                v-for="(e, i) in g.entries"
                :key="i"
                class="entry"
                :class="['k-' + e.kind, { clickable: !!e.link }]"
                @click="goEntry(e)"
              >
                <q-icon :name="e.icon" size="20px" class="entry-ic" />
                <div class="entry-main">
                  <div class="entry-top">
                    <span class="entry-title">{{ e.title }}</span>
                    <q-icon v-if="e.link" name="chevron_right" size="16px" class="entry-go" />
                  </div>
                  <div v-if="e.meta" class="entry-meta">{{ e.meta }}</div>
                  <div v-if="e.xp > 0" class="entry-gain">
                    <span class="eg-xp">+{{ e.xp }} XP</span>
                    <span v-if="e.energy > 0" class="eg-en">+{{ e.energy }} ⚡</span>
                  </div>
                </div>
              </component>
            </div>
          </div>
        </template>
      </div>
    </template>
  </component>
</template>

<script setup lang="ts">
defineProps<{ embedded?: boolean }>();
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useDatedXp, type Entry } from '@/composables/useDatedXp';
import { groupBySource } from '@/lib/agendaGroups';
import { localDayIso } from '@/lib/volume';

const router = useRouter();
const loading = ref(true);

function goEntry(e: Entry): void {
  if (e.link) void router.push(e.link);
}

// ⚠️ `localDayIso` vit dans la lib : une seconde clé de jour écrite ici finirait par ne
// plus dire le même jour que les calculs de volume (et `toISOString` décale en France).
const isoDay = localDayIso;

const now = new Date();
const todayIso = isoDay(now);
// Lundi de la semaine courante (00:00).
const baseMonday = new Date(now);
baseMonday.setHours(0, 0, 0, 0);
baseMonday.setDate(baseMonday.getDate() - ((now.getDay() + 6) % 7));

// Navigation d'historique : 0 = semaine en cours, négatif = semaines passées.
const weekOffset = ref(0);
const weekStart = computed(() => baseMonday.getTime() + weekOffset.value * 7 * 86400000);
const weekEnd = computed(() => weekStart.value + 7 * 86400000);

const weekLabel = computed(() => {
  const f = (t: number) =>
    new Date(t).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
  return `${f(weekStart.value)} – ${f(weekStart.value + 6 * 86400000)}`;
});

// Toutes les activités (composable partagé avec la saison), puis la fenêtre de la semaine.
const { entries: allEntries, load: loadEntries } = useDatedXp();
const entries = computed<Entry[]>(() =>
  allEntries.value.filter((e) => e.ts >= weekStart.value && e.ts < weekEnd.value),
);

// Filtre par sport → consulter l'historique d'un sport dans l'agenda.
type FilterKey = 'all' | Entry['kind'];
const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'all', label: 'Tous' },
  { key: 'muscu', label: '💪 Muscu' },
  { key: 'cardio', label: '🏃 Cardio' },
  { key: 'tennis', label: '🎾 Tennis' },
  { key: 'challenge', label: '🏆 Défis' },
  { key: 'combo', label: '🎯 360' },
  { key: 'boss', label: '🐉 Boss' },
];
const filter = ref<FilterKey>('all');
const filteredEntries = computed(() =>
  filter.value === 'all' ? entries.value : entries.value.filter((e) => e.kind === filter.value),
);
const total = computed(() => filteredEntries.value.length);

const days = computed(() => {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart.value + i * 86400000);
    const iso = isoDay(d);
    const dayEntries = filteredEntries.value
      .filter((e) => isoDay(new Date(e.ts)) === iso)
      .sort((a, b) => a.ts - b.ts);
    return {
      iso,
      label: d.toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: 'short' }),
      entries: dayEntries,
      // ⚠️ La règle vit en LIB : cet écran n'est vu par aucune porte, et « rien ne se
      // perd au regroupement » est le genre de garantie qui casse en silence.
      groups: groupBySource(dayEntries),
    };
  });
});

onMounted(async () => {
  try {
    await loadEntries();
  } finally {
    loading.value = false;
  }
});
</script>

<style scoped lang="scss">
.agenda-page {
  background: var(--bg);
  min-height: 100vh;
  padding: 20px 16px 32px;
}
.agenda-page.embedded {
  min-height: 0;
}
.page-title {
  font-size: 30px;
  font-weight: 700;
  color: var(--text);
  margin: 0;
}
.text-dim {
  color: var(--dim);
}
.week-nav {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 8px 0 12px;
}
/* Filtres par sport : puces défilables horizontalement. */
.filters {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 18px;
}
.flt {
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
.flt.on {
  border-color: var(--accent);
  background: var(--surface-2);
  color: var(--text);
}
.wk-btn {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text);
  font-size: 22px;
  cursor: pointer;
}
.wk-btn:disabled {
  color: var(--dim);
  opacity: 0.4;
  cursor: not-allowed;
}
.wk-mid {
  flex: 1;
  text-align: center;
}
.wk-label {
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 15px;
  color: var(--text);
}
.wk-sub {
  font-size: 12px;
}
.day {
  margin-bottom: 16px;
}
.day-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 8px;
}
.day-name {
  font-family: var(--font-display);
  font-weight: 600;
  color: var(--text);
  text-transform: capitalize;
}
.day.today .day-name {
  color: var(--accent);
}
.day-today {
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.4px;
  color: var(--accent-ink);
  background: var(--accent);
  border-radius: 999px;
  padding: 1px 8px;
}
.day-empty {
  color: var(--dim);
  font-size: 13px;
}
/* Un jour sans rien : une ligne, pas un bloc (6 jours vides = 600 px de vide avant). */
.day.empty {
  margin-bottom: 4px;
}
.day.empty .day-head {
  margin-bottom: 0;
  min-height: 32px;
  align-items: center;
}
.wk-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  margin-bottom: 14px;
  padding: 18px 16px;
  border-radius: 14px;
  border: 1px dashed var(--line);
  background: var(--surface);
}
.we-emo {
  font-size: 26px;
}
.we-txt {
  color: var(--dim);
  font-size: 13px;
}
.we-go {
  min-height: 44px;
  padding: 0 18px;
  border-radius: 12px;
  border: none;
  background: var(--accent);
  color: var(--accent-ink);
  font-weight: 800;
  font-size: 14px;
  cursor: pointer;
}
/* 📅 L'EN-TÊTE DE SOURCE : il TITRE le bloc, il ne concurrence pas les entrées — d'où
   une taille de note et l'accent réservé au seul chiffre qui compte (l'XP du groupe). */
.src-group + .src-group {
  margin-top: 10px;
}
.src-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 2px 4px;
  color: var(--dim);
  font-size: 11.5px;
}
.src-name {
  font-weight: 700;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* Combien d'exos dans ce bloc — affiché SEULEMENT s'il y en a plusieurs : « 1 » serait
   du bruit. */
.src-n {
  padding: 0 5px;
  border-radius: 999px;
  background: var(--surface-2);
  font-size: 10.5px;
}
.src-xp {
  margin-left: auto;
  color: var(--accent);
  font-size: 12px;
}
.day-entries {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 6px;
}
.entry {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-left: 3px solid var(--src-c, var(--accent));
  border-radius: 12px;
  background: var(--surface);
  width: 100%;
  text-align: left;
  font: inherit;
  color: inherit;
}
.entry.clickable {
  cursor: pointer;
}
.entry.clickable:active {
  transform: scale(0.99);
}
/* Couleur de source (liseré + puce + icône) par provenance. */
.entry.k-muscu {
  --src-c: var(--accent);
}
.entry.k-tennis {
  --src-c: #5fd0e0;
}
.entry.k-cardio {
  --src-c: #ff9d4d;
}
.entry.k-challenge {
  --src-c: var(--d2, #c6d24a);
}
.entry.k-combo {
  --src-c: #b98cff;
}
/* Rouge franc : distinct de l'orange du cardio (#ff9d4d) et du violet du 360 (#b98cff). */
.entry.k-boss {
  --src-c: #ff5d73;
}
.entry-ic {
  color: var(--src-c, var(--accent));
}
.entry-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 1px;
}
.entry-go {
  color: var(--dim);
  flex: none;
}
.entry-main {
  flex: 1;
  min-width: 0;
}
/* CEINTURE : `min-width: 0` sur le parent laisse rétrécir la BOÎTE, jamais le TEXTE — un
   mot sans espace (nom d'exercice à rallonge) déborderait encore. Les listes de séries,
   elles, se coupent déjà entre deux valeurs (cf. `numList`) : `anywhere` ne s'y déclenche
   donc jamais, il ne sert que de dernier recours. */
.entry-title {
  font-weight: 600;
  color: var(--text);
  overflow-wrap: anywhere;
}
.entry-meta {
  font-size: 12px;
  color: var(--dim);
  margin-top: 2px;
  overflow-wrap: anywhere;
}
.entry-gain {
  display: flex;
  gap: 8px;
  margin-top: 3px;
  font-size: 12px;
  font-weight: 700;
}
.eg-xp {
  color: var(--accent);
}
.eg-en {
  color: var(--text);
  opacity: 0.75;
}
</style>
