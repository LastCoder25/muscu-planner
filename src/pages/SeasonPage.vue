<template>
  <component :is="embedded ? 'div' : 'q-page'" class="season-page" :class="{ embedded }">
    <h1 class="page-title font-display">Saison</h1>

    <div v-if="loading" class="column items-center q-mt-xl">
      <q-spinner color="primary" size="32px" />
    </div>

    <template v-else>
      <!-- 🏅 La saison en cours : son thème, où l'on en est, ses points. -->
      <section class="se-card" data-test="season-now">
        <div class="se-head">
          <span class="se-emo" aria-hidden="true">{{ view.season.theme.emoji }}</span>
          <div class="se-titles">
            <div class="se-name font-display">{{ view.season.theme.name }}</div>
            <div class="se-sub">
              Saison {{ view.season.number }} · {{ fmtDay(view.season.start) }} –
              {{ fmtDay(view.season.end) }}
            </div>
          </div>
        </div>

        <div class="se-chips">
          <span class="se-chip" data-test="season-week">Semaine {{ view.progress.week }}/4</span>
          <span class="se-chip" data-test="season-left">
            {{
              view.progress.daysLeft === 0 ? 'Dernier jour' : `${view.progress.daysLeft} j restants`
            }}
          </span>
          <span v-if="view.score.bonus" class="se-chip boost" data-test="season-bonus">
            ✨ +{{ view.score.bonus }} grâce au thème
          </span>
        </div>
        <p class="se-rule" data-test="season-rule">{{ view.season.theme.rule }}</p>

        <div class="se-points">
          <b class="font-display" data-test="season-points">{{ view.score.total }}</b>
          <span>points</span>
          <span v-if="view.tier" class="se-title" data-test="season-title">{{ view.title }}</span>
        </div>

        <!-- Une barre, quatre repères : les paliers de la saison. -->
        <div class="se-bar" role="img" :aria-label="barLabel">
          <span class="se-fill" :style="{ width: fillPct + '%' }" />
          <span
            v-for="t in tiers"
            :key="t.id"
            class="se-mark"
            :class="{ on: view.score.total >= t.at }"
            :style="{ left: (t.at / topAt) * 100 + '%' }"
          />
        </div>
        <p v-if="view.next" class="se-next" data-test="season-next">
          Encore <b>{{ view.next.missing }}</b> pour {{ view.next.tier.emoji }}
          {{ view.next.tier.label }}.
        </p>
        <p v-else class="se-next" data-test="season-next">Sommet atteint : 💎 Diamant.</p>
      </section>

      <!-- Les paliers, en tuiles. -->
      <div class="se-tiles" data-test="season-tiers">
        <div
          v-for="t in tiers"
          :key="t.id"
          class="se-tile"
          :class="{ on: view.score.total >= t.at }"
        >
          <span class="se-t-emo" aria-hidden="true">{{ t.emoji }}</span>
          <span class="se-t-lab">{{ t.label }}</span>
          <span class="se-t-at">{{ t.at }}</span>
        </div>
      </div>

      <!-- Les quatre semaines : le rythme, d'un coup d'œil. -->
      <h2 class="se-h">Semaine par semaine</h2>
      <div class="se-weeks" data-test="season-weeks">
        <div
          v-for="(w, i) in view.score.weeks"
          :key="i"
          class="se-week"
          :class="{ now: view.progress.week === i + 1 && !view.progress.over }"
        >
          <span class="se-w-lab">S{{ i + 1 }}</span>
          <b class="font-display">{{ w }}</b>
        </div>
      </div>

      <p class="se-note">
        Les points sont l’XP de tes séances, du cardio, du tennis, des défis, du Défi 360 et des
        boss d’amis (la liste de l’Agenda). Ni puissance, ni or : le titre est la récompense.
      </p>

      <!-- 🏆 Les saisons passées : recalculées sur tes séances. -->
      <h2 class="se-h">Saisons passées</h2>
      <p v-if="!past.length" class="se-note" data-test="season-empty">
        Rien encore : ta première saison terminée apparaîtra ici.
      </p>
      <div v-else class="se-past" data-test="season-past">
        <div v-for="p in past" :key="p.season.index" class="se-pastrow">
          <span class="se-p-emo" aria-hidden="true">{{ p.tier?.emoji ?? '▫️' }}</span>
          <span class="se-p-txt">
            <b>{{ p.tier ? p.tier.label : 'Sous le Bronze' }}</b>
            · {{ p.season.theme.name }}
          </span>
          <span class="se-p-n">Saison {{ p.season.number }}</span>
          <span class="se-p-pts font-display">{{ p.total }}</span>
        </div>
      </div>
    </template>
  </component>
</template>

<script setup lang="ts">
defineProps<{ embedded?: boolean }>();
import { computed, onMounted, ref } from 'vue';
import { useDatedXp } from '@/composables/useDatedXp';
import { localDayIso } from '@/lib/volume';
import {
  SEASON_TIERS,
  nextSeasonTier,
  seasonHistory,
  seasonOf,
  seasonProgress,
  seasonScore,
  seasonTier,
  seasonTitle,
} from '@/lib/season';

const { entries, load } = useDatedXp();
const loading = ref(true);
const today = localDayIso(new Date());
const tiers = SEASON_TIERS;
const topAt = SEASON_TIERS[SEASON_TIERS.length - 1]!.at;

const dated = computed(() => entries.value.map((e) => ({ ts: e.ts, kind: e.kind, xp: e.xp })));
const view = computed(() => {
  const season = seasonOf(today);
  const score = seasonScore(dated.value, season);
  const tier = seasonTier(score.total);
  return {
    season,
    score,
    tier,
    title: tier ? seasonTitle(tier, season) : '',
    next: nextSeasonTier(score.total),
    progress: seasonProgress(season, today),
  };
});
const past = computed(() => seasonHistory(dated.value, today));
const fillPct = computed(() => Math.min(100, (view.value.score.total / topAt) * 100));
const barLabel = computed(
  () => `${view.value.score.total} points sur ${topAt} pour le palier le plus haut`,
);
/** « 5 oct. » */
const fmtDay = (iso: string) =>
  new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

onMounted(async () => {
  try {
    await load();
  } finally {
    loading.value = false;
  }
});
</script>

<style scoped lang="scss">
.season-page {
  background: var(--bg);
  min-height: 100vh;
  padding: 20px 16px 32px;
}
.season-page.embedded {
  min-height: 0;
}
.page-title {
  font-size: 30px;
  font-weight: 700;
  color: var(--text);
  margin: 0 0 14px;
}
.se-card {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 14px;
}
.se-head {
  display: flex;
  align-items: center;
  gap: 12px;
}
.se-emo {
  font-size: 34px;
  line-height: 1;
}
.se-titles {
  min-width: 0;
}
.se-name {
  font-size: 22px;
  font-weight: 700;
  color: var(--text);
}
.se-sub {
  font-size: 12.5px;
  color: var(--dim);
}
.se-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 12px 0 6px;
}
.se-chip {
  font-size: 12px;
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  color: var(--dim);
}
.se-chip.boost {
  color: var(--accent);
  border-color: var(--accent);
}
.se-rule {
  margin: 4px 0 12px;
  font-size: 13.5px;
  color: var(--text);
}
.se-points {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px 8px;
}
.se-points b {
  font-size: 40px;
  line-height: 1;
  color: var(--accent);
}
.se-points span {
  color: var(--dim);
  font-size: 13px;
}
.se-title {
  margin-left: auto;
  color: var(--text) !important;
  font-weight: 700;
  font-size: 14px !important;
}
.se-bar {
  position: relative;
  height: 12px;
  margin: 14px 0 6px;
  border-radius: 999px;
  background: var(--surface-2);
  border: 1px solid var(--line);
}
.se-fill {
  position: absolute;
  inset: 0 auto 0 0;
  border-radius: 999px;
  background: var(--accent);
}
.se-mark {
  position: absolute;
  top: -3px;
  bottom: -3px;
  width: 3px;
  margin-left: -1.5px;
  border-radius: 2px;
  background: var(--dim);
}
.se-mark.on {
  background: var(--text);
}
.se-next {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--dim);
}
.se-next b {
  color: var(--accent);
}
.se-tiles {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
  margin-top: 12px;
}
.se-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  min-height: 74px;
  padding: 8px 4px;
  border-radius: 12px;
  background: var(--surface);
  border: 1px solid var(--line);
  opacity: 0.55;
}
.se-tile.on {
  opacity: 1;
  border-color: var(--accent);
}
.se-t-emo {
  font-size: 22px;
}
.se-t-lab {
  font-size: 12px;
  color: var(--text);
}
.se-t-at {
  font-size: 11px;
  color: var(--dim);
}
.se-h {
  margin: 20px 0 8px;
  font-size: 15px;
  font-weight: 700;
  color: var(--text);
}
.se-weeks {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}
.se-week {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 10px 4px;
  border-radius: 12px;
  background: var(--surface);
  border: 1px solid var(--line);
}
.se-week.now {
  border-color: var(--accent);
}
.se-w-lab {
  font-size: 12px;
  color: var(--dim);
}
.se-week b {
  font-size: 20px;
  color: var(--text);
}
.se-note {
  margin: 10px 0 0;
  font-size: 12.5px;
  color: var(--dim);
}
.se-past {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.se-pastrow {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 10px;
  min-height: 44px;
  padding: 8px 12px;
  border-radius: 12px;
  background: var(--surface);
  border: 1px solid var(--line);
}
.se-p-emo {
  font-size: 20px;
}
.se-p-txt {
  flex: 1 1 120px;
  min-width: 0;
  font-size: 13.5px;
  color: var(--text);
}
.se-p-n {
  font-size: 12px;
  color: var(--dim);
}
.se-p-pts {
  font-size: 16px;
  color: var(--accent);
}
</style>
