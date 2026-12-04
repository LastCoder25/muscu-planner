<template>
  <component :is="embedded ? 'div' : 'q-page'" class="stats-page" :class="{ embedded }">
    <h1 class="p-title font-display">{{ muscuScope ? 'Stats muscu' : 'Statistiques' }}</h1>

    <div v-if="loading" class="column items-center q-mt-xl">
      <q-spinner color="primary" size="32px" />
    </div>

    <template v-else>
      <!-- Niveaux : Global/Défis = effort (XP) ; par sport = pratique (temps). -->
      <div v-if="!muscuScope" class="lvl-note">
        Global &amp; Défis = effort · par sport = temps de pratique
      </div>
      <div class="lvl-list">
        <div
          v-for="c in levelCards"
          :key="c.key"
          class="lvl-card"
          :class="{ big: c.key === 'global' }"
        >
          <div class="lvl-head">
            <span class="lvl-name">{{ c.label }}</span>
            <span class="lvl-n font-display">Niv. {{ c.info.level }}</span>
          </div>
          <div class="lvl-bar">
            <div class="lvl-fill" :style="{ width: c.info.progressPct + '%' }" />
          </div>
          <div class="lvl-xp">
            {{ c.info.xpIntoLevel.toLocaleString('fr-FR') }} /
            {{ c.info.xpForLevel.toLocaleString('fr-FR') }} {{ c.unit }}
          </div>
        </div>
      </div>

      <div v-if="muscuSessionCount === 0" class="empty">
        Aucune série muscu enregistrée pour l’instant. Fais une <b>Séance libre</b>, suis ton
        <b>programme</b> ou remplis ton <b>Défi 360</b> — les séances rapides (durée seule) ne
        comptent pas de séries par muscle.
      </div>

      <template v-else>
        <div class="kpis">
          <div class="kpi">
            <span class="kpi-v font-display">{{ muscuSessionCount }}</span
            ><span class="kpi-l">séances</span>
          </div>
          <div class="kpi">
            <span class="kpi-v font-display">{{ fmtSets(totalSets) }}</span
            ><span class="kpi-l">séries</span>
          </div>
          <div class="kpi">
            <span class="kpi-v font-display">{{ exos.length }}</span
            ><span class="kpi-l">exos</span>
          </div>
        </div>

        <!-- Cette semaine : régularité -->
        <div class="sec-h">Cette semaine</div>
        <div class="kpis">
          <div class="kpi">
            <span class="kpi-v font-display">{{ fmtSets(weekSetsTotal) }}</span
            ><span class="kpi-l">séries</span>
          </div>
          <div class="kpi">
            <span class="kpi-v font-display">{{ muscuFreq30 }}</span
            ><span class="kpi-l">séances / 30 j</span>
          </div>
          <div class="kpi">
            <span class="kpi-v font-display">{{ weekStreak }}</span
            ><span class="kpi-l">sem. d’affilée</span>
          </div>
        </div>

        <!-- Volume par muscle vs CIBLE : une seule vérité, partagée avec l'onglet Défi 360
             (secondaires à ½, ce qui est prévu cette semaine compte). -->
        <BodyBalance />

        <!-- Volume par semaine (tendance) -->
        <button
          type="button"
          class="sec-h sec-tog"
          :aria-expanded="isOpen('wk')"
          @click="toggleSec('wk')"
        >
          {{ isOpen('wk') ? '▾' : '▸' }} Volume par semaine (8 sem.)
        </button>
        <div v-if="isOpen('wk')" class="wk-chart">
          <div
            v-for="(w, i) in weekSeries"
            :key="w.weekStart"
            class="wk-col"
            :title="w.weekStart + ' — ' + fmtSets(w.sets) + ' séries'"
          >
            <div
              class="wk-bar"
              :class="{ cur: i === weekSeries.length - 1 }"
              :style="{ height: Math.round((w.sets / maxWeekSets) * 100) + '%' }"
            />
            <span class="wk-x">{{ fmtSets(w.sets) }}</span>
          </div>
        </div>

        <!-- Volume par PÉRIODE (semaine/mois) : carte du corps + détail par exo -->
        <div class="sec-h">Volume musculaire</div>
        <div class="vol-period">
          <button :class="{ on: volPeriod === 'week' }" @click="volPeriod = 'week'">
            Cette semaine
          </button>
          <button :class="{ on: volPeriod === 'month' }" @click="volPeriod = 'month'">
            Ce mois
          </button>
        </div>
        <div class="vol-card">
          <MuscleBody :series="volSets" :levels="muscleLvls" />
          <div class="vol-total">
            <b>{{ fmtSets(volData.totalSets) }}</b> séries · {{ volPeriodLabel }}
          </div>
          <div v-if="volData.byExercise.length" class="vol-exos">
            <div v-for="e in volData.byExercise" :key="e.id" class="vol-exo">
              <span class="ve-dot" :style="{ background: muscleColor(e.muscle) }" />
              <span class="ve-name">{{ e.name }}</span>
              <span class="ve-num"
                ><b>{{ fmtSets(e.sets) }}</b> séries<template v-if="e.reps">
                  · {{ e.reps }} reps</template
                ></span
              >
            </div>
          </div>
          <div v-else class="vol-empty">
            Aucune série détaillée sur la période. Fais une <b>Séance libre</b> ou suis ton
            <b>programme</b> pour remplir le schéma — les <i>séances rapides</i> (durée seule) ne
            comptent pas de séries par muscle.
          </div>
        </div>

        <!-- Radar d'équilibre de la SEMAINE (lun → dim) : ce qui est fait, ce que le Défi 360
             demande, ce que les challenges demandent — sur une échelle commune. -->
        <button
          type="button"
          class="sec-h sec-tog"
          :aria-expanded="isOpen('radar')"
          @click="toggleSec('radar')"
        >
          {{ isOpen('radar') ? '▾' : '▸' }} Équilibre musculaire · cette semaine
        </button>
        <div v-if="isOpen('radar')" class="grp-card radar-card">
          <div v-if="radar.max > 0" class="radar-wrap">
            <svg
              class="radar"
              viewBox="0 0 200 200"
              role="img"
              aria-label="Radar d’équilibre musculaire de la semaine : réel, objectif du Défi 360, challenges"
            >
              <!-- toile (anneaux + axes) -->
              <polygon
                v-for="(ring, i) in radarRings"
                :key="'ring' + i"
                class="radar-ring"
                :points="ring"
              />
              <line
                v-for="a in radarAxes"
                :key="'ax' + a.key"
                class="radar-axis"
                :x1="RADAR.cx"
                :y1="RADAR.cy"
                :x2="a.x2"
                :y2="a.y2"
              />
              <!-- les 3 courbes : objectifs en contour dessous, réel plein par-dessus -->
              <polygon
                v-for="s in radar.series"
                :key="s.key"
                class="radar-shape"
                :class="'rs-' + s.key"
                :points="s.points"
              />
              <text
                v-for="a in radarAxes"
                :key="'lb' + a.key"
                class="radar-lbl"
                :x="a.lx"
                :y="a.ly"
                :text-anchor="a.anchor"
              >
                {{ a.key }}
              </text>
            </svg>
            <div class="radar-legend">
              <!-- légende dans l'ordre de LECTURE (réel d'abord) = inverse du dessin -->
              <span v-for="s in radar.series.slice().reverse()" :key="s.key" class="rl-item">
                <i class="rl-sw" :class="'rs-' + s.key" />{{ s.label }}
                <b class="font-display">{{ fmtSets(s.total) }}</b>
              </span>
            </div>
            <p class="radar-note">
              Séries de la semaine (lun → dim), un muscle secondaire compte ½ série.
            </p>
          </div>
          <div v-else class="vol-empty">
            Rien cette semaine : ni série faite, ni Défi 360, ni challenge en cours.
          </div>
        </div>

        <!-- Séries par groupe musculaire -->
        <button
          type="button"
          class="sec-h sec-tog"
          :aria-expanded="isOpen('grp')"
          @click="toggleSec('grp')"
        >
          {{ isOpen('grp') ? '▾' : '▸' }} Séries par groupe musculaire (total)
        </button>
        <div v-if="isOpen('grp')" class="grp-card">
          <div v-for="g in muscleSets" :key="g.muscle" class="grp-row">
            <span class="grp-name"
              ><span class="grp-dot" :style="{ background: muscleColor(g.muscle) }" />{{
                g.muscle
              }}</span
            >
            <div class="grp-bar">
              <div
                class="grp-fill"
                :style="{ width: barPct(g.sets) + '%', background: muscleColor(g.muscle) }"
              />
            </div>
            <span class="grp-val"
              ><b>{{ fmtSets(g.sets) }}</b></span
            >
          </div>
        </div>

        <!-- Exercices les plus fréquents -->
        <div class="sec-h">Exercices (les plus fréquents)</div>
        <button v-for="e in shownExos" :key="e.id" class="ex-row" @click="openExercise(e.id)">
          <span class="ex-dot" :style="{ background: muscleColor(e.muscle) }" />
          <div class="ex-main">
            <div class="ex-name">{{ e.name }}</div>
            <div class="ex-sub">
              {{ e.muscle }} · {{ e.sessions }} séance{{ e.sessions > 1 ? 's' : '' }} ·
              {{ fmtSets(e.sets) }} séries
            </div>
          </div>
          <div class="ex-loads">
            <template v-if="e.max != null">
              <div class="ex-load">
                <b>{{ e.max }}</b
                ><small>max</small>
              </div>
              <div class="ex-load">
                <b>{{ e.median }}</b
                ><small>méd.</small>
              </div>
              <div class="ex-load">
                <b>{{ e.avg }}</b
                ><small>moy.</small>
              </div>
            </template>
            <div v-else class="ex-pdc">PdC</div>
          </div>
          <q-icon name="chevron_right" color="grey-6" size="20px" />
        </button>
        <button
          v-if="exos.length > EXOS_SHOWN && !allExos"
          type="button"
          class="ex-more"
          data-test="exos-more"
          @click="allExos = true"
        >
          Tout voir ({{ exos.length }})
        </button>
        <p class="hint">Touche un exercice pour voir la courbe d’évolution (1RM estimé).</p>
      </template>

      <!-- Tennis -->
      <template v-if="!muscuScope && drillLogs.length">
        <div class="sec-h sec-tennis">🎾 Tennis</div>
        <div class="kpis">
          <div class="kpi">
            <span class="kpi-v font-display">{{ tennisKpis.sessions }}</span
            ><span class="kpi-l">séances</span>
          </div>
          <div class="kpi">
            <span class="kpi-v font-display">{{ tennisKpis.minutes }}</span
            ><span class="kpi-l">minutes</span>
          </div>
          <div class="kpi">
            <span class="kpi-v font-display">{{ tennisLast30 }}</span
            ><span class="kpi-l">sur 30 j</span>
          </div>
        </div>

        <div v-if="shotBreakdown.length" class="sec-h">Coups travaillés</div>
        <div v-if="shotBreakdown.length" class="grp-card">
          <div v-for="s in shotBreakdown" :key="s.shot" class="grp-row">
            <span class="grp-name">{{ shotLabel(s.shot) }}</span>
            <div class="grp-bar">
              <div
                class="grp-fill"
                :style="{ width: (s.n / maxShot) * 100 + '%', background: 'var(--accent)' }"
              />
            </div>
            <span class="grp-val"
              ><b>{{ s.n }}</b></span
            >
          </div>
        </div>
      </template>

      <!-- Cardio -->
      <template v-if="!muscuScope && cardio.logs.length">
        <div class="sec-h sec-tennis">🏃 Cardio</div>
        <div class="kpis">
          <div class="kpi">
            <span class="kpi-v font-display">{{ cardioKpis.km }}</span
            ><span class="kpi-l">km</span>
          </div>
          <div class="kpi">
            <span class="kpi-v font-display">{{ cardioKpis.dplus }}</span
            ><span class="kpi-l">m D+</span>
          </div>
          <div class="kpi">
            <span class="kpi-v font-display">{{ cardioKpis.sessions }}</span
            ><span class="kpi-l">sorties</span>
          </div>
          <div class="kpi">
            <span class="kpi-v font-display">{{ cardioKpis.last30 }}</span
            ><span class="kpi-l">sur 30 j</span>
          </div>
        </div>
      </template>
    </template>
  </component>
</template>

<script setup lang="ts">
defineProps<{ embedded?: boolean }>();
import { ref, computed, onMounted } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useQuasar } from 'quasar';
import { useTennisStore, type DrillLogRow } from '@/stores/tennis';
import { useCardioStore } from '@/stores/cardio';
import { useComboStore } from '@/stores/combo';
import { useChallengesStore } from '@/stores/challenges';
import MuscleBody from '@/components/MuscleBody.vue';
import BodyBalance from '@/components/BodyBalance.vue';
import {
  muscleColor,
  fmtSets,
  comboLogEntries,
  challengeLogEntries,
  isMuscuLog,
  mondayOf,
  firstOfMonth,
  dayAfter,
  weeklyVolumeSeries,
  muscuSessionsInLastDays,
  muscuWeekStreak,
  type LogEntry,
} from '@/lib/volume';
import {
  doneSetsByWeek,
  doneVolume,
  weekMuscleSeries,
  type WeekSeriesKey,
} from '@/lib/bodyBalance';
import { MUSCLE_REGIONS, regionTotals } from '@/lib/muscles';
import { useBalanceInput } from '@/composables/useBalanceInput';
import { useMuscleLevels } from '@/composables/useMuscleLevels';
import { challengeLane } from '@/lib/tennisTraining';
import { DRILL_SHOT_LABELS } from '@/data/tennis';
import { useProgress } from '@/composables/useProgress';
import type { DrillShot, Difficulty } from '@/lib/types';

const router = useRouter();
const route = useRoute();
const $q = useQuasar();

const tennis = useTennisStore();
const cardio = useCardioStore();
const combo = useComboStore();
const challenges = useChallengesStore();
const loading = ref(true);
// Vue « muscu seule » (ouverte depuis la tuile Muscu, `?scope=muscu`) : on masque
// tennis / cardio / autres sports et on ne garde que le niveau Muscu.
const muscuScope = computed(() => route.query.scope === 'muscu');
const drillLogs = ref<DrillLogRow[]>([]);
const progress = useProgress();
// UNE entrée pour tous les comptes de séries de la page (cf. lib/bodyBalance, « une page,
// un compte ») et UN « aujourd'hui » (le jour d'entraînement) pour toutes les semaines.
const { input: balanceInput, ensureLoaded: ensureBalanceLoaded, today } = useBalanceInput();
const { levels: muscleLvls } = useMuscleLevels();
// Global + un niveau par SPORT réellement pratiqué (cohérent avec l'accueil) + Défis.
// En vue muscu seule : seulement le niveau Muscu (tuile `disc:musculation`).
const levelCards = computed(() => {
  if (muscuScope.value) {
    return progress.sportTiles.value
      .filter((t) => t.key === 'disc:musculation')
      .map((t) => ({ key: t.key, label: t.label, info: t.level, unit: 'min' }));
  }
  return [
    { key: 'global', label: 'Global', info: progress.global.value, unit: 'XP' },
    ...progress.sportTiles.value.map((t) => ({
      key: t.key,
      label: t.label,
      info: t.level,
      unit: 'min',
    })),
    { key: 'challenges', label: 'Défis', info: progress.challenges.value, unit: 'XP' },
  ];
});

function median(arr: number[]): number {
  if (arr.length === 0) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : Math.round(((s[mid - 1]! + s[mid]!) / 2) * 10) / 10;
}

interface ExoStat {
  id: string;
  name: string;
  muscle: string;
  sessions: number;
  sets: number;
  avg: number | null;
  median: number | null;
  max: number | null;
}

// Agrégat par exercice (toutes séances MUSCU, séances + Défi 360).
const exos = computed<ExoStat[]>(() => {
  const map = new Map<
    string,
    {
      id: string;
      name: string;
      muscle: string;
      sessions: Set<string>;
      loads: number[];
    }
  >();
  for (const e of entries.value) {
    if (!isMuscuLog(e.log)) continue;
    for (const ex of e.log.exercises) {
      const cur = map.get(ex.id) ?? {
        id: ex.id,
        name: ex.name,
        muscle: ex.muscle_primary ?? '—',
        sessions: new Set(),
        loads: [],
      };
      cur.sessions.add(e.log.id);
      for (const s of ex.performed) if (s.load_kg > 0) cur.loads.push(s.load_kg);
      map.set(ex.id, cur);
    }
  }
  const setsOf = new Map(allTime.value.byExercise.map((x) => [x.id, x.sets]));
  return [...map.values()]
    .map((e) => ({
      id: e.id,
      name: e.name,
      muscle: e.muscle,
      sessions: e.sessions.size,
      sets: setsOf.get(e.id) ?? 0,
      avg: e.loads.length
        ? Math.round((e.loads.reduce((a, b) => a + b, 0) / e.loads.length) * 10) / 10
        : null,
      median: e.loads.length ? median(e.loads) : null,
      max: e.loads.length ? Math.max(...e.loads) : null,
    }))
    .sort((a, b) => b.sessions - a.sessions || b.sets - a.sets);
});

// Tout l'historique au compte commun (secondaires à ½, reps converties en séries).
const allTime = computed(() => doneVolume(balanceInput.value, '0000-01-01', '9999-12-31'));
const muscleSets = computed(() =>
  Object.entries(allTime.value.byMuscle)
    .map(([muscle, sets]) => ({ muscle, sets }))
    .sort((a, b) => b.sets - a.sets),
);
const totalSets = computed(() => allTime.value.totalSets);
// Nb de séances MUSCU (séances loggées + jours de Défi 360) avec ≥1 série.
const muscuSessionCount = computed(
  () => entries.value.filter((e) => isMuscuLog(e.log) && e.log.exercises.length > 0).length,
);
const maxMuscle = computed(() => Math.max(1, ...muscleSets.value.map((g) => g.sets)));

// ── Radar d'ÉQUILIBRE musculaire de la SEMAINE (façon stats de RPG) : 6 régions, 3 courbes
// sur une échelle commune — le réel (lun → dim), l'objectif du Défi 360, l'ensemble des
// challenges. On voit d'un coup ce qui est couvert, par quoi, et ce qui manque. Toute la
// règle (secondaires ½, conversions) vit dans lib/bodyBalance. ──
const RADAR = { cx: 100, cy: 100, r: 66, n: MUSCLE_REGIONS.length };
// Ordre de DESSIN : les objectifs en contour dessous, le réel plein par-dessus.
const RADAR_SERIES: readonly { key: WeekSeriesKey; label: string }[] = [
  { key: 'combo', label: 'Objectif 360' },
  { key: 'challenges', label: 'Challenges' },
  { key: 'real', label: 'Réel' },
];
const radar = computed(() => {
  const week = weekMuscleSeries(balanceInput.value);
  const series = RADAR_SERIES.map((s) => ({ ...s, values: regionTotals(week[s.key]) }));
  const max = Math.max(0, ...series.flatMap((s) => s.values));
  return {
    max,
    series: series.map((s) => ({
      ...s,
      points: poly((i) => (s.values[i] ?? 0) / Math.max(1, max)),
      total: s.values.reduce((a, b) => a + b, 0),
    })),
  };
});
function radarPoint(i: number, frac: number): { x: number; y: number } {
  const ang = ((-90 + (360 / RADAR.n) * i) * Math.PI) / 180;
  return {
    x: RADAR.cx + RADAR.r * frac * Math.cos(ang),
    y: RADAR.cy + RADAR.r * frac * Math.sin(ang),
  };
}
const poly = (frac: (i: number) => number) =>
  MUSCLE_REGIONS.map((_, i) => {
    const p = radarPoint(i, frac(i));
    return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
  }).join(' ');
const radarRings = [0.25, 0.5, 0.75, 1].map((f) => poly(() => f));
const radarAxes = MUSCLE_REGIONS.map((r, i) => {
  const end = radarPoint(i, 1);
  const lbl = radarPoint(i, 1.22);
  return {
    key: r.key,
    x2: end.x.toFixed(1),
    y2: end.y.toFixed(1),
    lx: lbl.x,
    ly: lbl.y + 3,
    anchor: lbl.x < 46 ? 'end' : lbl.x > 154 ? 'start' : 'middle',
  };
});

function barPct(n: number) {
  return Math.round((n / maxMuscle.value) * 100);
}

// ── Volume HEBDO : réel vs cible + tendances (ferme la boucle du programme) ──
// Les séries du Défi 360 sont converties en séances synthétiques → elles comptent
// dans TOUT le volume muscu (heatmap, objectif, tendance) au même titre qu'une séance.
const entries = computed<LogEntry[]>(() => [
  ...balanceInput.value.sessions,
  ...comboLogEntries(combo.list),
  ...challengeLogEntries(challenges.list.filter((c) => challengeLane(c) === 'muscu')),
]);
// Volume par PÉRIODE (heatmap corps + détail) — semaine en cours ou mois en cours.
const volPeriod = ref<'week' | 'month'>('week');
// Sections repliables : la tendance, le radar et les séries par groupe sont fermés d'abord (la page
// faisait 4 300 px) ; les 3 chiffres, l'équilibre et le volume musculaire restent ouverts.
const openSecs = ref<Record<string, boolean>>({});
const isOpen = (k: string) => openSecs.value[k] === true;
const toggleSec = (k: string) => {
  openSecs.value = { ...openSecs.value, [k]: !isOpen(k) };
};
const EXOS_SHOWN = 6;
const allExos = ref(false);
const shownExos = computed(() => (allExos.value ? exos.value : exos.value.slice(0, EXOS_SHOWN)));
const volPeriodLabel = computed(() =>
  volPeriod.value === 'week' ? 'cette semaine' : 'ce mois-ci',
);
const volData = computed(() => {
  const start = volPeriod.value === 'week' ? mondayOf(today) : firstOfMonth(today);
  return doneVolume(balanceInput.value, start, dayAfter(today));
});
const volSets = computed(() => volData.value.byMuscle);
// Tendance : les SÉRIES au compte commun ; tonnage et nb de séances restent lus des bilans.
const weekSeries = computed(() => {
  const weeks = weeklyVolumeSeries(entries.value, 8, today);
  const sets = doneSetsByWeek(
    balanceInput.value,
    weeks.map((w) => w.weekStart),
  );
  return weeks.map((w, k) => ({ ...w, sets: sets[k] ?? 0 }));
});
const maxWeekSets = computed(() => Math.max(1, ...weekSeries.value.map((w) => w.sets)));
const muscuFreq30 = computed(() => muscuSessionsInLastDays(entries.value, 30, today));
const weekStreak = computed(() => muscuWeekStreak(entries.value, today));
const weekSetsTotal = computed(
  () => doneVolume(balanceInput.value, mondayOf(today), dayAfter(today)).totalSets,
);

async function openExercise(id: string) {
  await router.push(`/exercise/${id}`);
}

// ————— Stats tennis (drill_logs) —————
const tennisKpis = computed(() => {
  const rows = drillLogs.value;
  const minutes = rows.reduce((a, r) => a + (r.payload.duration_min ?? 0), 0);
  const rated = rows
    .map((r) => r.payload.global_difficulty)
    .filter((d): d is Difficulty => d != null);
  const avg = rated.length
    ? Math.round((rated.reduce((a, b) => a + b, 0) / rated.length) * 10) / 10
    : null;
  return { sessions: rows.length, minutes, avg };
});

// Répartition des drills réalisés par coup travaillé.
const shotBreakdown = computed(() => {
  const map = new Map<DrillShot, number>();
  for (const r of drillLogs.value) {
    for (const d of r.payload.drills) {
      if (!d.done) continue;
      const shot = (d as { shot?: DrillShot }).shot;
      if (shot) map.set(shot, (map.get(shot) ?? 0) + 1);
    }
  }
  return [...map.entries()].map(([shot, n]) => ({ shot, n })).sort((a, b) => b.n - a.n);
});
const maxShot = computed(() => Math.max(1, ...shotBreakdown.value.map((s) => s.n)));
const shotLabel = (s: DrillShot) => DRILL_SHOT_LABELS[s];

// Régularité : nombre de séances tennis sur les 30 derniers jours.
const tennisLast30 = computed(() => {
  const cutoff = Date.now() - 30 * 86400000;
  return drillLogs.value.filter((r) => Date.parse(r.performed_at) >= cutoff).length;
});

// ————— Stats cardio (cardio_logs) —————
const cardioKpis = computed(() => {
  const rows = cardio.logs;
  const km = Math.round(rows.reduce((a, r) => a + (r.payload.distance_km ?? 0), 0) * 10) / 10;
  const dplus = rows.reduce((a, r) => a + (r.payload.elevation_m ?? 0), 0);
  const cutoff = Date.now() - 30 * 86400000;
  const last30 = rows.filter((r) => Date.parse(r.performed_at) >= cutoff).length;
  return { sessions: rows.length, km, dplus, last30 };
});

onMounted(async () => {
  try {
    cardio.fetchLogs().catch(() => undefined);
    combo.fetchMine().catch(() => undefined);
    challenges.fetchMine().catch(() => undefined);
    tennis
      .fetchLogs()
      .then((l) => (drillLogs.value = l))
      .catch(() => undefined);
    // Tous les bilans (cache partagé avec l'XP et le graphe d'équilibre) + secondaires.
    await ensureBalanceLoaded();
  } catch (e) {
    $q.notify({
      type: 'negative',
      message: e instanceof Error ? e.message : 'Chargement impossible.',
    });
  } finally {
    loading.value = false;
  }
});
</script>

<style scoped lang="scss">
.stats-page {
  background: var(--bg);
  min-height: 100vh;
  padding: 20px 16px 32px;
}
.stats-page.embedded {
  min-height: 0;
}
/* Niveaux (global + pistes) */
.lvl-note {
  font-size: 11.5px;
  color: var(--dim);
  margin-bottom: 8px;
}
.lvl-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 20px;
}
.lvl-card {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 12px 14px;
}
.lvl-card.big {
  border-color: var(--accent);
}
.lvl-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.lvl-name {
  font-weight: 600;
  color: var(--text);
}
.lvl-card.big .lvl-name {
  color: var(--accent);
}
.lvl-n {
  font-weight: 700;
  color: var(--accent);
  font-size: 15px;
}
.lvl-bar {
  height: 6px;
  border-radius: 999px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  overflow: hidden;
  margin: 8px 0 4px;
}
.lvl-fill {
  height: 100%;
  background: var(--accent);
  border-radius: 999px;
  transition: width 0.4s ease;
}
.lvl-xp {
  font-size: 11px;
  color: var(--dim);
  font-variant-numeric: tabular-nums;
}
.p-title {
  font-size: 28px;
  font-weight: 700;
  color: var(--text);
  margin: 4px 0 18px;
}
.empty {
  color: var(--dim);
  padding: 24px 0;
}

.kpis {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}
.kpi {
  background: var(--surface);
  border: 1px solid var(--line-soft);
  border-radius: 14px;
  padding: 14px;
  text-align: center;
}
.kpi-v {
  display: block;
  font-size: 24px;
  font-weight: 600;
  color: var(--accent);
}
.kpi-l {
  font-size: 11px;
  color: var(--dim);
}

.sec-h {
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 1.5px;
  text-transform: uppercase;
  color: var(--dim);
  margin: 24px 2px 10px;
}
.sec-tog {
  display: block;
  width: 100%;
  min-height: 44px;
  padding: 0;
  border: 0;
  background: none;
  text-align: left;
  cursor: pointer;
}
.ex-more {
  display: block;
  width: 100%;
  min-height: 44px;
  margin-top: 8px;
  border-radius: 12px;
  border: 1.5px solid var(--line);
  background: var(--surface);
  color: var(--text);
  font-weight: 700;
  font-size: 13px;
  cursor: pointer;
}
.grp-card {
  background: var(--surface);
  border: 1px solid var(--line-soft);
  border-radius: 14px;
  padding: 6px 14px;
}
/* Radar d'équilibre musculaire (toile + forme). */
.radar-card {
  padding: 8px;
}
.radar-wrap {
  max-width: 320px;
  margin: 0 auto;
}
.radar {
  width: 100%;
  height: auto;
  display: block;
  overflow: visible;
}
.radar-ring {
  fill: none;
  stroke: var(--line);
  stroke-width: 0.8;
  opacity: 0.5;
}
.radar-axis {
  stroke: var(--line);
  stroke-width: 0.8;
  opacity: 0.5;
}
/* 3 courbes : les OBJECTIFS en contour (vert plein pour le 360, corail pointillé pour les
   challenges — le trait les distingue sans dépendre de la couleur), le RÉEL plein dessus.
   Corail et non orange : l'orange se confondait avec le jaune du réel (vu au banc). */
.radar-shape {
  fill: none;
  stroke-width: 2;
  stroke-linejoin: round;
}
.radar-shape.rs-real {
  fill: color-mix(in srgb, var(--accent) 28%, transparent);
  stroke: var(--accent);
}
.radar-shape.rs-combo {
  stroke: var(--d1);
}
.radar-shape.rs-challenges {
  stroke: var(--d4);
  stroke-dasharray: 4 3;
}
.radar-lbl {
  fill: var(--text);
  font-size: 9px;
  font-weight: 600;
}
.radar-legend {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px 14px;
  margin-top: 6px;
  font-size: 12px;
  color: var(--dim);
}
.rl-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  b {
    color: var(--text);
    font-size: 13px;
  }
}
.rl-sw {
  width: 16px;
  height: 0;
  border-top: 2px solid;
  &.rs-real {
    height: 8px;
    border: 2px solid var(--accent);
    background: color-mix(in srgb, var(--accent) 28%, transparent);
    border-radius: 2px;
  }
  &.rs-combo {
    border-color: var(--d1);
  }
  &.rs-challenges {
    border-top-style: dashed;
    border-color: var(--d4);
  }
}
.radar-note {
  margin: 4px 0 2px;
  text-align: center;
  font-size: 11px;
  color: var(--dim);
}
/* Volume par période : sélecteur + carte du corps + détail par exo. */
.vol-period {
  display: inline-flex;
  gap: 4px;
  background: var(--surface-2, #2b241b);
  border: 1px solid var(--line);
  border-radius: 999px;
  padding: 3px;
  margin-bottom: 10px;
}
.vol-period button {
  border: none;
  background: none;
  color: var(--dim);
  font-weight: 700;
  font-size: 12.5px;
  min-height: 44px;
  padding: 5px 16px;
  border-radius: 999px;
  cursor: pointer;
}
.vol-period button.on {
  background: var(--accent);
  color: #15120e;
}
.vol-card {
  background: var(--surface);
  border: 1px solid var(--line-soft);
  border-radius: 14px;
  padding: 12px 14px;
  margin-bottom: 16px;
}
.vol-total {
  text-align: center;
  font-size: 13px;
  color: var(--dim);
  margin: 4px 0 10px;
}
.vol-total b {
  color: var(--accent);
  font-family: var(--font-display);
  font-size: 16px;
}
.vol-exos {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.vol-exo {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 0;
  border-top: 1px solid var(--line-soft);
  font-size: 13px;
}
.ve-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
}
.ve-name {
  flex: 1;
  min-width: 0;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ve-num {
  flex: none;
  color: var(--dim);
  font-variant-numeric: tabular-nums;
}
.ve-num b {
  color: var(--text);
}
.vol-empty {
  text-align: center;
  color: var(--dim);
  font-size: 12.5px;
  padding: 8px 0;
}
.grp-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 0;
  border-bottom: 1px solid var(--line-soft);
  &:last-child {
    border-bottom: none;
  }
}
.grp-name {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13.5px;
  color: var(--text);
  text-transform: capitalize;
  width: 110px;
  flex: none;
}
.grp-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  flex: none;
}
.grp-bar {
  flex: 1;
  height: 8px;
  background: var(--surface-2);
  border-radius: 5px;
  overflow: hidden;
}
.grp-fill {
  height: 100%;
  border-radius: 5px;
}
.grp-val {
  font-family: var(--font-display);
  font-size: 14px;
  color: var(--text);
  width: 32px;
  text-align: right;
  flex: none;
  b {
    color: var(--accent);
  }
}

.ex-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  text-align: left;
  background: var(--surface);
  border: 1px solid var(--line-soft);
  border-radius: 14px;
  padding: 12px 14px;
  margin-bottom: 8px;
  cursor: pointer;
}
.ex-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex: none;
}
.ex-main {
  flex: 1;
  min-width: 0;
}
.ex-name {
  font-weight: 600;
  font-size: 15px;
  color: var(--text);
}
.ex-sub {
  font-size: 12px;
  color: var(--dim);
  margin-top: 2px;
  text-transform: capitalize;
}
.ex-loads {
  display: flex;
  gap: 10px;
  flex: none;
}
.ex-load {
  text-align: center;
  b {
    display: block;
    font-family: var(--font-display);
    font-size: 15px;
    color: var(--text);
  }
  small {
    font-size: 9px;
    color: var(--dim);
    text-transform: uppercase;
  }
}
.ex-pdc {
  font-size: 12px;
  color: var(--dim);
}
.hint {
  color: var(--dim);
  font-size: 12px;
  margin-top: 10px;
  text-align: center;
}

/* Tendance : volume par semaine (barres). */
.wk-chart {
  display: flex;
  align-items: flex-end;
  gap: 6px;
  height: 120px;
  padding: 8px 10px 0;
  background: var(--surface);
  border: 1px solid var(--line-soft);
  border-radius: 12px;
}
.wk-col {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  height: 100%;
  gap: 4px;
}
.wk-bar {
  width: 100%;
  min-height: 2px;
  border-radius: 4px 4px 0 0;
  background: color-mix(in srgb, var(--accent) 40%, transparent);
  transition: height 0.3s;
}
.wk-bar.cur {
  background: var(--accent);
}
.wk-x {
  font-family: var(--font-display);
  font-size: 11px;
  color: var(--dim);
}
</style>
