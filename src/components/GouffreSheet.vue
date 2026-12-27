<!--
  🕳️ LE GOUFFRE, vu et mené d'ici : où en est l'équipe, pourquoi elle s'arrête, qui relever.
  Un seul geste sert à envoyer, relever et rappeler (`char.gouffreTeam`) : on touche ceux qui
  rentrent, on touche ceux qui partent, un bouton.
  ⚠️ Rien n'est calculé ici : étages, usure et refus viennent de `gouffre.ts`.
-->
<template>
  <q-dialog
    :model-value="modelValue"
    position="bottom"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <q-card class="gf">
      <div v-if="!run" class="gf-none">
        <h2 class="gf-title font-display">🕳️ Le Gouffre s’est refermé</h2>
        <p v-if="state">Le prochain s’ouvre dans {{ formatDuration(state.nextAt - now) }}.</p>
      </div>
      <template v-else>
        <div class="gf-scroll">
          <div class="gf-head">
            <h2 class="gf-title font-display">🕳️ Le Gouffre</h2>
            <button type="button" class="gf-x" aria-label="Fermer" @click="close">✕</button>
          </div>
          <div class="gf-chips">
            <span class="gf-chip" :style="{ color: rank.color }"
              >{{ rank.emoji }} {{ rank.name }} {{ rank.star }}★</span
            >
            <span class="gf-chip"
              >{{ FACTION_EMOJI[run.faction] }} {{ FACTION_LABEL[run.faction] }}</span
            >
            <span class="gf-chip" data-test="gf-left"
              >⏳ {{ formatDuration(run.expiresAt - now) }}</span
            >
            <span v-if="best" class="gf-chip">🏅 record : étage {{ best }}</span>
          </div>

          <!-- 🪜 LA DESCENTE : l'étage atteint et les six coffres sur le chemin. -->
          <div class="gf-floor">
            <b class="font-display" data-test="gf-floor">{{ run.floor }}</b>
            <span>/ {{ GOUFFRE.floors }} étages franchis</span>
          </div>
          <div class="gf-chests">
            <button
              v-for="c in chests"
              :key="c.floor"
              type="button"
              class="gf-chest"
              :class="{ done: c.done, next: c.next, on: c === shown }"
              :aria-pressed="c === shown"
              :aria-label="`Coffre de l’étage ${c.floor} : ${c.label}${c.done ? ', gagné' : ''}`"
              data-test="gf-chest"
              @click="chestFloor = c.floor"
            >
              <span class="gf-chest-f">{{ c.done ? '✓' : c.floor }}</span>
              <span class="gf-chest-l">
                <span v-for="p in c.pills.filter((x) => x.emoji !== '🪙')" :key="p.emoji"
                  >{{ p.emoji }}{{ p.n }}</span
                >
              </span>
            </button>
          </div>
          <p v-if="shown" class="gf-lot" data-test="gf-lot">
            <b>Coffre de l’étage {{ shown.floor }}</b> : {{ shown.label }}.
            {{ shown.where }}
          </p>
          <p class="gf-hint">
            Un étage par heure, un gardien et un coffre tous les 5 étages. Chaque coffre se gagne
            une seule fois.
          </p>

          <p class="gf-status" :class="status" data-test="gf-status">{{ statusLine }}</p>

          <!-- 👥 L'ÉQUIPE : ses PV, et le geste pour la relever. -->
          <template v-if="team.length">
            <h3 class="gf-h">Au Gouffre <small>touche ceux qui doivent rentrer</small></h3>
            <div class="gf-team">
              <button
                v-for="m in team"
                :key="m.id"
                type="button"
                class="gf-mate"
                :class="{ out: out.includes(m.id) }"
                :aria-pressed="out.includes(m.id)"
                :aria-label="`${m.name}, ${m.pct} % de ses PV${out.includes(m.id) ? ', rentre' : ''}`"
                data-test="gf-mate"
                @click="toggleOut(m.id)"
              >
                <ChampionPortrait :champion-id="m.championId">{{ m.emoji }}</ChampionPortrait>
                <span class="gf-mate-b">
                  <span class="gf-mate-n"
                    >{{ m.name }} <small v-if="m.xp">+{{ m.xp }} XP</small></span
                  >
                  <span class="gf-pv" :class="{ low: m.spent }"
                    ><i :style="{ width: m.pct + '%' }" /><u :style="{ left: stopPct + '%' }"
                  /></span>
                  <span class="gf-mate-s">{{ out.includes(m.id) ? '↩︎ rentre' : m.note }}</span>
                </span>
              </button>
            </div>
            <button
              v-if="run.duel"
              type="button"
              class="gf-replay"
              data-test="gf-replay"
              @click="replay"
            >
              🎬 Revoir le gardien de l’étage {{ run.duel.floor }}
            </button>
          </template>
          <button
            v-else-if="run.duel"
            type="button"
            class="gf-replay"
            data-test="gf-replay"
            @click="replay"
          >
            🎬 Revoir le gardien de l’étage {{ run.duel.floor }}
          </button>

          <!-- 🥾 QUI PART. -->
          <h3 class="gf-h">
            {{ team.length ? 'La relève' : 'Qui descend ?' }}
            <small>{{ seatsLeft }} place{{ seatsLeft > 1 ? 's' : '' }} · sans le héros</small>
          </h3>
          <p class="gf-hint">
            Les PV perdus ici ne remontent pas tant que ce Gouffre est ouvert. Ailleurs, le champion
            est en pleine forme. Chaque étage franchi lui apprend un peu : son XP est comptée à son
            retour.
          </p>
          <div v-if="pool.length" class="gf-pick">
            <AdvPickTile
              v-for="p in pool"
              :key="p.adv.id"
              :adv="p.adv"
              :on="add.includes(p.adv.id)"
              :reason="p.reason"
              :warn="p.warn"
              @toggle="toggleAdd(p.adv.id)"
            />
          </div>
          <p v-else class="gf-hint">Aucun champion à envoyer.</p>
        </div>

        <div class="gf-foot">
          <p v-if="advice" class="gf-advice">{{ advice }}</p>
          <button
            type="button"
            class="gf-go"
            :disabled="!!blocked || busy"
            data-test="gf-go"
            @click="go"
          >
            {{ goLabel }}
          </button>
        </div>
      </template>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useQuasar } from 'quasar';
import AdvPickTile from '@/components/AdvPickTile.vue';
import ChampionPortrait from '@/components/ChampionPortrait.vue';
import {
  ADV_UNAVAILABLE_LABEL,
  advUnavailableReason,
  advXpCapped,
  type Adventurer,
} from '@/lib/adventurers';
import { characterRank } from '@/lib/characterRank';
import { formatDuration } from '@/lib/duration';
import { haulPills, type PartyResult } from '@/lib/expedition';
import {
  GOUFFRE,
  GOUFFRE_LOOT,
  gouffreChest,
  gouffreChestId,
  gouffreReplay,
  gouffreSpent,
  gouffreStatus,
  gouffreTeamBlocker,
  gouffreWear,
  nextFloorAt,
} from '@/lib/gouffre';
import { FACTION_EMOJI, FACTION_LABEL } from '@/lib/raid';
import { useAuthStore } from '@/stores/auth';
import { useCharacterStore } from '@/stores/character';

const props = defineProps<{ modelValue: boolean; now: number }>();
const emit = defineEmits<{ 'update:modelValue': [value: boolean]; replay: [party: PartyResult] }>();
const $q = useQuasar();
const auth = useAuthStore();
const char = useCharacterStore();

const state = computed(() => char.row?.expedition_map?.archipel?.gouffre ?? null);
const run = computed(() => {
  const r = state.value?.run;
  return r && props.now < r.expiresAt ? r : null;
});
const best = computed(() => Math.max(state.value?.best ?? 0, run.value?.floor ?? 0));
const rank = computed(() => characterRank(run.value?.level ?? 1));
const status = computed(() => (run.value ? gouffreStatus(run.value, props.now) : 'empty'));
const stopPct = GOUFFRE.stopAt * 100;

const out = ref<string[]>([]);
const add = ref<string[]>([]);
const busy = ref(false);
// ⚠️ Deux sources, pas un tableau rendu par une fonction : celui-ci est neuf à chaque tick de la
// carte, et la sélection en cours s'effaçait toute seule.
watch([() => props.modelValue, () => run.value?.id], () => {
  chestFloor.value = null;
  out.value = [];
  add.value = [];
});

const chests = computed(() => {
  const r = run.value;
  if (!r) return [];
  const floors = Object.keys(GOUFFRE_LOOT).map(Number);
  const next = floors.find((f) => f > r.floor);
  return floors.map((floor) => {
    const pills = haulPills(
      gouffreChest(r, floor, 0, char.row?.expedition_map?.archipel?.island ?? 0),
    );
    const box = char.row?.messages?.find((m) => m.id === gouffreChestId(r.id, floor));
    return {
      where:
        floor > r.floor
          ? 'Il arrivera dans ta boîte 📬.'
          : box && !box.claimed
            ? 'Gagné : récupère-le dans ta boîte 📬.'
            : 'Gagné et récupéré.',
      floor,
      pills,
      label: pills.map((p) => `${p.emoji} ${p.name} × ${p.n.toLocaleString('fr-FR')}`).join(', '),
      done: floor <= r.floor,
      next: floor === next,
    };
  });
});

/** Le coffre dont on lit le lot : celui qu'on touche, sinon le prochain. */
const chestFloor = ref<number | null>(null);
const shown = computed(
  () => chests.value.find((c) => c.floor === chestFloor.value) ?? chests.value.find((c) => c.next),
);

const byId = computed(() => new Map(char.advList.map((a) => [a.id, a])));
/** L'usure en %, jamais arrondie AU seuil quand elle est dessous (35 % affichés et « épuisé »). */
const pctOf = (id: string) => Math.floor(gouffreWear(run.value!, id) * 100);
const team = computed(() =>
  (run.value?.team ?? []).map((c) => {
    const a = byId.value.get(c.id);
    const spent = gouffreSpent(run.value!, c.id);
    const pct = pctOf(c.id);
    return {
      id: c.id,
      name: c.unit.name,
      emoji: c.unit.emoji,
      championId: a?.championId,
      spent,
      pct,
      // Au maximum de ce qu'il peut apprendre, on ne lui promet rien.
      xp: a && !advXpCapped(a, char.heroLevel) ? (c.xp ?? 0) : 0,
      note:
        c.at > props.now
          ? `🥾 arrive dans ${formatDuration(c.at - props.now)}`
          : `${pct} % PV${spent ? ' · épuisé' : ''}`,
    };
  }),
);
const seatsLeft = computed(() =>
  Math.max(0, GOUFFRE.seats - (team.value.length - out.value.length) - add.value.length),
);

const statusLine = computed(() => {
  const r = run.value;
  if (!r) return '';
  if (status.value === 'marching') {
    const at = nextFloorAt(r);
    return at === null
      ? '⏳ Plus le temps de franchir un étage.'
      : `⛏️ Étage ${r.floor + 1} dans ${formatDuration(Math.max(0, at - props.now))}`;
  }
  if (status.value === 'walking')
    return `🥾 En chemin : la descente reprend dans ${formatDuration(
      Math.max(0, Math.min(...r.team.map((c) => c.at)) - props.now),
    )}`;
  if (status.value === 'stopped') {
    const tired = team.value.filter((m) => m.spent).map((m) => m.name);
    return `⛺ À l’arrêt avant l’étage ${r.floor + 1} : ${tired.join(', ')} ${
      tired.length > 1 ? 'sont épuisés' : 'est épuisé'
    } (moins de ${stopPct} % des PV). Envoie la relève.`;
  }
  return r.fell
    ? `💀 Ton équipe est tombée à l’étage ${r.fell.floor}. Les étages franchis restent acquis.`
    : r.floor
      ? `Plus personne en bas. ${r.floor > 1 ? `Les ${r.floor} étages franchis restent acquis` : 'L’étage franchi reste acquis'} : envoie une équipe.`
      : 'Personne n’est descendu. Envoie une équipe.';
});

/** Les champions à proposer : les prêts d'abord, les plus forts en tête ; ceux d'une autre île
 *  n'y sont pas. */
const pool = computed(() => {
  const r = run.value;
  if (!r) return [];
  const there = new Set(r.team.map((c) => c.id));
  return char.advList
    .filter((a) => !there.has(a.id) && a.elsewhere === undefined)
    .map((adv: Adventurer) => {
      const why = advUnavailableReason(adv, props.now);
      const spent = gouffreSpent(r, adv.id);
      const pct = pctOf(adv.id);
      return {
        adv,
        reason: spent ? `💤 épuisé ici (${pct} % PV)` : why ? ADV_UNAVAILABLE_LABEL[why] : null,
        warn: pct < 100 ? `🩸 ${pct} % PV` : null,
        pct,
      };
    })
    .sort(
      (a, b) =>
        Number(!!a.reason) - Number(!!b.reason) ||
        b.adv.level * b.pct - a.adv.level * a.pct ||
        (a.adv.id < b.adv.id ? -1 : 1),
    );
});

function toggleOut(id: string) {
  out.value = out.value.includes(id) ? out.value.filter((x) => x !== id) : [...out.value, id];
  // Garder quelqu'un peut remplir l'équipe : la dernière relève choisie cède la place.
  const room = GOUFFRE.seats - (team.value.length - out.value.length);
  if (add.value.length > room) add.value = add.value.slice(0, Math.max(0, room));
}
function toggleAdd(id: string) {
  if (add.value.includes(id)) add.value = add.value.filter((x) => x !== id);
  else if (seatsLeft.value > 0) add.value = [...add.value, id];
  else
    $q.notify({
      type: 'warning',
      message: team.value.length
        ? 'Équipe complète : touche d’abord un champion qui doit rentrer.'
        : `${GOUFFRE.seats} champions au plus.`,
    });
}

const blocked = computed(() =>
  gouffreTeamBlocker(run.value ?? undefined, out.value, add.value, props.now),
);
const legMin = computed(() => (add.value.length ? char.gouffreLegMin(add.value, props.now) : 0));
const names = (n: number) => `${n} champion${n > 1 ? 's' : ''}`;
const goLabel = computed(() => {
  const trip = legMin.value ? ` · ${formatDuration(legMin.value * 60_000)}` : '';
  if (add.value.length && out.value.length) return `🔁 Relever (${add.value.length})${trip}`;
  if (add.value.length) return `🥾 Envoyer ${names(add.value.length)}${trip}`;
  if (out.value.length) return `↩︎ Rappeler ${names(out.value.length)}`;
  return 'Choisis tes champions';
});
/** Le conseil le plus utile du moment, un seul à la fois. */
const advice = computed(() => {
  const staying = team.value.filter((m) => !out.value.includes(m.id));
  if (!add.value.length && !out.value.length) return '';
  const tired = staying.filter((m) => m.spent);
  if (add.value.length && tired.length)
    return `⚠️ Tant que ${tired.map((m) => m.name).join(', ')} reste, l’équipe n’avance pas.`;
  const n = staying.length + add.value.length;
  if (n > 0 && n < GOUFFRE.seats)
    return `À ${n}, ils s’épuisent bien plus vite qu’à ${GOUFFRE.seats}.`;
  return '';
});

function close() {
  emit('update:modelValue', false);
}
function replay() {
  const party = run.value && gouffreReplay(run.value);
  if (party) emit('replay', party);
}
async function go() {
  const uid = auth.user?.id;
  if (!uid || blocked.value || busy.value) return;
  busy.value = true;
  const sent = add.value.length > 0;
  try {
    const refused = await char.gouffreTeam(uid, out.value, add.value, Date.now());
    if (refused) $q.notify({ type: 'negative', message: refused });
    else {
      $q.notify({
        type: 'positive',
        message: sent ? '🥾 En route pour le Gouffre' : '↩︎ Ils rentrent',
      });
      out.value = [];
      add.value = [];
    }
  } catch {
    $q.notify({ type: 'negative', message: 'Rien n’a été enregistré. Réessaie.' });
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped lang="scss">
.gf {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 560px;
  max-height: 88dvh;
  background: var(--surface);
  color: var(--text);
}
.gf-none {
  padding: 16px;
}
.gf-scroll {
  flex: 1;
  min-height: 0;
  padding: 14px 14px 8px;
  overflow-y: auto;
}
.gf-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.gf-title {
  margin: 0;
  font-size: 22px;
  line-height: 1.25;
}
.gf-x {
  width: 44px;
  height: 44px;
  margin: -8px -8px -4px 0;
  border: 0;
  background: transparent;
  color: var(--dim);
  font-size: 18px;
  cursor: pointer;
}
.gf-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 6px 0 10px;
}
.gf-chip {
  padding: 3px 9px;
  border: 1px solid var(--line);
  border-radius: 999px;
  font-size: 12px;
  white-space: nowrap;
}
.gf-floor {
  display: flex;
  align-items: baseline;
  gap: 6px;
  color: var(--dim);
  font-size: 14px;
  b {
    font-size: 38px;
    line-height: 1;
    color: var(--accent);
  }
}
.gf-chests {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 5px;
  margin: 8px 0 6px;
}
.gf-chest {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 6px 2px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: transparent;
  color: var(--text);
  cursor: pointer;
  &.on {
    background: var(--bg);
  }
  &.next {
    border-color: var(--accent);
  }
  &.done {
    opacity: 0.55;
    border-color: var(--d1);
  }
}
.gf-chest-f {
  font-weight: 700;
  font-size: 15px;
}
.gf-chest.done .gf-chest-f {
  color: var(--d1);
}
.gf-chest-l {
  display: flex;
  flex-direction: column;
  align-items: center;
  font-size: 12px;
  line-height: 1.4;
}
.gf-lot {
  margin: 0 0 6px;
  font-size: 13px;
}
.gf-hint {
  margin: 0 0 8px;
  font-size: 12px;
  color: var(--dim);
}
.gf-status {
  margin: 10px 0;
  padding: 10px 12px;
  border-left: 3px solid var(--accent);
  border-radius: 6px;
  background: var(--bg);
  font-size: 14px;
  &.stopped {
    border-color: var(--d4);
  }
}
.gf-h {
  margin: 12px 0 6px;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.3;
  small {
    margin-left: 4px;
    font-size: 12px;
    font-weight: 400;
    color: var(--dim);
  }
}
.gf-team {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.gf-mate {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 56px;
  padding: 6px 10px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: transparent;
  color: var(--text);
  text-align: left;
  font-size: 34px;
  cursor: pointer;
  &.out {
    border: 2px dashed var(--accent);
    padding: 5px 9px;
  }
}
.gf-mate-b {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  flex: 1;
  gap: 4px 8px;
  min-width: 0;
  font-size: 13px;
}
.gf-mate-n {
  overflow: hidden;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.gf-mate-n small {
  color: var(--accent);
}
.gf-mate-s {
  grid-row: 1;
  grid-column: 2;
  color: var(--dim);
}
.gf-mate.out .gf-mate-s {
  color: var(--accent);
}
/* La barre, et le trait où l'équipe s'arrête. */
.gf-pv {
  position: relative;
  grid-column: 1 / -1;
  height: 8px;
  overflow: hidden;
  border-radius: 4px;
  background: var(--bg);
  i {
    display: block;
    height: 100%;
    background: var(--d1);
  }
  &.low i {
    background: var(--d4);
  }
  u {
    position: absolute;
    top: 0;
    width: 2px;
    height: 100%;
    background: var(--text);
    opacity: 0.6;
  }
}
.gf-replay {
  width: 100%;
  min-height: 44px;
  margin-top: 8px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: transparent;
  color: var(--text);
  font-size: 14px;
  cursor: pointer;
}
.gf-pick {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.gf-foot {
  padding: 8px 14px calc(12px + env(safe-area-inset-bottom));
  border-top: 1px solid var(--line);
}
.gf-advice {
  margin: 0 0 8px;
  font-size: 13px;
  color: var(--d3);
}
.gf-go {
  width: 100%;
  min-height: 48px;
  border: 0;
  border-radius: 12px;
  background: var(--accent);
  color: #15120e;
  font-size: 16px;
  font-weight: 700;
  cursor: pointer;
  &:disabled {
    background: var(--line);
    color: var(--dim);
    cursor: default;
  }
}
</style>
