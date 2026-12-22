<template>
  <!-- 🎨 Avancement du Défi 360 : UNE SEULE BARRE (v1.343.0 ; avec la variété d'exos, la zone
       « secondaire » n'était plus qu'une miette). Remplissage = l'avancement (le même chiffre
       que le grand pourcentage), rose = le RETARD réel juste après, trait 🎯 = où l'on devrait
       en être. 📅 v1.354.0 (demandé : « pas de texte sous la barre, mais voir sur la barre la
       répartition théorique selon la durée choisie ») : la barre est DÉCOUPÉE en autant de
       tranches que de jours (traits fins) et la tranche du jour est teintée. Plus de ligne
       dessous. 🔢 v1.401.0 : chaque carré (un jour) porte les séries qu'il lui reste, ✓ une fois
       rempli (`comboSlices`). Tout vient de la lib (`comboBar`, `comboSlices`, testées). -->
  <div class="cpb-wrap" :class="{ thin }">
    <div
      class="cpb-seg"
      role="progressbar"
      :aria-label="label"
      :aria-valuenow="Math.round(bar.fill)"
      aria-valuemin="0"
      aria-valuemax="100"
    >
      <span
        v-if="bar.today"
        class="cpb-today"
        :style="{ left: bar.today.from + '%', width: bar.today.to - bar.today.from + '%' }"
      />
      <span class="cpb-fill" :style="{ width: bar.fill + '%' }" />
      <span
        v-if="bar.late > 0"
        class="cpb-late"
        :style="{ left: bar.fill + '%', width: bar.late + '%' }"
      />
      <span
        v-for="o in bar.offCells"
        :key="o.from"
        class="cpb-off"
        :style="{ left: o.from + '%', width: o.to - o.from + '%' }"
        title="Jour indisponible"
      />
      <i v-for="t in bar.ticks" :key="t" class="cpb-tick" :style="{ left: t + '%' }" />
      <i
        v-if="bar.mark !== null"
        class="cpb-mark"
        :style="{ left: bar.mark + '%' }"
        :title="`Pour être dans les temps : ${pace.onTimePct}%`"
      />
      <span v-if="slices?.length" class="cpb-nums" aria-hidden="true">
        <span v-for="(s, i) in cells" :key="i" class="cpb-cell">
          <template v-if="s">
            <b v-if="s.full" class="cpb-done">✓</b>
            <b v-else-if="s.left > 0" class="cpb-num">{{ s.left }}</b>
          </template>
        </span>
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { comboBar, type ComboPace, type ComboSlice } from '@/lib/combo';

const props = defineProps<{
  pace: ComboPace;
  thin?: boolean;
  slices?: ComboSlice[];
  /** Le calendrier entier (`comboOffFlags`) : `true` = jour indisponible, gardé en rouge. */
  off?: boolean[];
  /** Aujourd'hui est un jour indisponible : pas de tranche « du jour ». */
  todayOff?: boolean;
}>();
const bar = computed(() => comboBar(props.pace, props.off, props.todayOff));
/** Une case par jour de la frise : `null` pour un jour indisponible (rouge, sans chiffre). */
const cells = computed<(ComboSlice | null)[]>(() => {
  const s = props.slices ?? [];
  if (!bar.value.offCells.length || !props.off) return s;
  let k = 0;
  return props.off.map((o) => (o ? null : (s[k++] ?? null)));
});
const offCount = computed(() => bar.value.offCells.length);
const label = computed(() => {
  const base =
    `Avancement du défi, ${bar.value.ticks.length + 1} jours` +
    (offCount.value ? `, dont ${offCount.value} indisponible${offCount.value > 1 ? 's' : ''}` : '');
  const left = (props.slices ?? []).reduce((a, s) => a + s.left, 0);
  return left > 0
    ? `${base}, ${left} série${left > 1 ? 's' : ''} restante${left > 1 ? 's' : ''}`
    : base;
});
</script>

<style scoped lang="scss">
.cpb-wrap {
  margin-top: 6px;
}
.cpb-seg {
  position: relative;
  display: block;
  height: 22px;
  border-radius: 7px;
  overflow: hidden;
  background: color-mix(in srgb, var(--accent) 14%, var(--surface-2));
}
.cpb-wrap.thin .cpb-seg {
  height: 20px;
  border-radius: 6px;
}
.cpb-fill,
.cpb-late,
.cpb-today,
.cpb-off {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
}
.cpb-fill {
  background: var(--accent);
}
.cpb-late {
  background: #ff6a9c;
}
/* La tranche du jour : un voile plus clair sur la piste (visible là où la barre n'est pas
   encore remplie), pour dire « c'est ce créneau-là qu'il faut faire aujourd'hui ». */
.cpb-today {
  background: color-mix(in srgb, var(--accent) 34%, var(--surface-2));
}
/* 🟥 Jour indisponible : rouge hachuré, sans chiffre, par-dessus piste et remplissage. */
.cpb-off {
  z-index: 1;
  background: repeating-linear-gradient(
    135deg,
    color-mix(in srgb, var(--d4) 80%, var(--bg)) 0 5px,
    color-mix(in srgb, var(--d4) 55%, var(--bg)) 5px 10px
  );
}
/* Frontières de jours : un trait sombre fin par-dessus remplissage et rose. */
.cpb-tick {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  margin-left: -1px;
  background: var(--bg);
  opacity: 0.85;
  pointer-events: none;
  z-index: 1;
}
/* Repère « dans les temps ». */
.cpb-mark {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  margin-left: -1px;
  background: var(--text);
  box-shadow: 0 0 2px rgba(0, 0, 0, 0.6);
  pointer-events: none;
  z-index: 2;
}
/* 🔢 Les chiffres : une case par jour, la pastille sombre reste lisible sur le jaune, le rose
   et la piste vide, y compris quand le remplissage la traverse. */
.cpb-nums {
  position: absolute;
  inset: 0;
  display: flex;
  pointer-events: none;
  z-index: 3;
}
.cpb-cell {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.cpb-num,
.cpb-done {
  font-family: 'Oswald', sans-serif;
  font-size: 12px;
  font-weight: 600;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
}
.cpb-num {
  min-width: 18px;
  padding: 0 4px;
  border-radius: 8px;
  text-align: center;
  color: var(--text);
  background: color-mix(in srgb, var(--bg) 88%, transparent);
}
.cpb-done {
  color: var(--accent-ink);
}
</style>
