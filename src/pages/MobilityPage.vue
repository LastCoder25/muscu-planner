<template>
  <component :is="embedded ? 'div' : 'q-page'" class="mob" :class="{ embedded }">
    <div class="mob-wrap" @click.capture="guard">
      <!-- ── La séance, un mouvement à la fois ── -->
      <template v-if="run && move">
        <p class="mob-step">Mouvement {{ run.index + 1 }} sur {{ run.moves.length }}</p>
        <div class="mob-bar" aria-hidden="true">
          <i v-for="(k, i) in run.moves" :key="k" :class="{ on: i <= run.index }" />
        </div>

        <template v-if="pain">
          <h1 class="mob-title font-display">Arrêtez ce mouvement</h1>
          <p class="mob-lead">
            Si la douleur est forte ou ne passe pas, parlez-en à votre médecin.
          </p>
          <p class="mob-warn">{{ EMERGENCY }}</p>
          <button class="mob-go" type="button" data-test="mob-pain-next" @click="advance(false)">
            Passer à la suite
          </button>
          <button class="mob-btn" type="button" @click="goStop">Arrêter la séance</button>
        </template>

        <template v-else-if="leaving">
          <h1 class="mob-title font-display">Arrêter la séance ?</h1>
          <button class="mob-go" type="button" @click="leaving = false">Continuer</button>
          <button
            v-if="run.done.length"
            class="mob-btn"
            type="button"
            data-test="mob-stop-save"
            @click="finish"
          >
            Enregistrer et arrêter
          </button>
          <button class="mob-btn mob-stop" type="button" @click="run = null">
            Arrêter sans enregistrer
          </button>
        </template>

        <template v-else>
          <h1 class="mob-title font-display">{{ move.name }}</h1>
          <p class="mob-lead">
            30 secondes<template v-if="move.side"> de chaque côté</template> · {{ move.zone }}
          </p>
          <p v-if="MOBILITY_AREAS[run.area].note" class="mob-warn" data-test="mob-area-note">
            {{ MOBILITY_AREAS[run.area].note }}
          </p>
          <div class="mob-levels" role="group" aria-label="Niveau du mouvement">
            <button
              v-for="n in cap"
              :key="n"
              type="button"
              class="mob-level"
              :class="['tone-' + n, { on: n === level }]"
              :aria-pressed="n === level"
              :aria-label="`Niveau ${n} sur 3`"
              :data-test="`mob-level-${n}`"
              @click="setLevel(moveKey!, n)"
            >
              {{ stars(n) }}
            </button>
          </div>
          <p v-if="!images.exact && images.srcs.length" class="mob-other" data-test="mob-other">
            Image d’une autre version : suivez le texte.
          </p>
          <div v-if="images.srcs.length" class="mob-photos" data-test="mob-photos">
            <figure v-for="(src, i) in images.srcs" :key="src">
              <img
                :src="src"
                width="640"
                height="427"
                :alt="`${move.name}, image ${i + 1}${images.exact ? '' : ' d’une autre version'}`"
              />
              <figcaption v-if="creditOf(src)" class="mob-credit">
                Image : {{ creditOf(src)!.author }}, {{ creditOf(src)!.license }}
              </figcaption>
            </figure>
          </div>
          <template v-if="!images.exact">
            <p class="mob-drawn">Votre niveau en dessin</p>
            <PoseFigure
              :views="pose!.views"
              :label="pose!.label"
              :prop-label="pose!.propLabel"
              :help-label="pose!.helpLabel"
              load-label="Le mouvement"
              prefix="mob"
              data-test="mob-drawing"
            />
          </template>
          <ol class="mob-how" data-test="mob-how">
            <li v-for="h in how" :key="h">{{ h }}</li>
          </ol>
          <p v-if="level < cap" class="mob-lead">
            <b>Pour monter :</b> {{ move.goals[level - 1] }}
          </p>
          <p class="mob-note">{{ move.why }} Ça doit tirer un peu, jamais faire mal.</p>
          <p class="mob-note">{{ PAIN_RULE }}</p>

          <div v-if="clock" class="mob-clock" role="timer">
            <span>{{ clock.label }}</span>
            <b v-if="clock.left">{{ clock.left }}</b>
          </div>
          <button
            v-if="!clock"
            class="mob-go"
            type="button"
            data-test="mob-start-timer"
            @click="runTimer(mobilityPlan(!!move.side))"
          >
            Démarrer le minuteur
          </button>
          <button
            :class="clock ? 'mob-go' : 'mob-btn'"
            type="button"
            data-test="mob-next"
            @click="advance(true)"
          >
            C’est fait, la suite
          </button>
          <button class="mob-btn mob-pain" type="button" data-test="mob-pain" @click="goPain">
            J’ai eu mal
          </button>
          <button class="mob-btn" type="button" data-test="mob-skip" @click="advance(false)">
            Passer ce mouvement
          </button>
          <button class="mob-btn mob-stop" type="button" data-test="mob-stop" @click="goStop">
            Arrêter la séance
          </button>
        </template>
      </template>

      <!-- ── Fin de séance ── -->
      <template v-else-if="run">
        <h1 class="mob-title font-display">
          {{ run.done.length ? 'Bravo, c’est fait !' : 'Séance arrêtée' }}
        </h1>
        <ul class="mob-list">
          <li v-for="d in run.done" :key="d.key" class="mob-card">
            <b>✓ {{ MOBILITY_MOVES[d.key].name }}</b>
            <span class="mob-stars" :class="'tone-' + d.level">{{ stars(d.level) }}</span>
            <template v-if="canRaise(d)">
              <p class="mob-note">Repère : {{ MOBILITY_MOVES[d.key].goals[d.level - 1] }}</p>
              <button
                class="mob-btn"
                type="button"
                :data-test="`mob-up-${d.key}`"
                @click="setLevel(d.key, d.level + 1)"
              >
                J’y arrive : passer à {{ stars(d.level + 1) }}
              </button>
            </template>
            <p v-else-if="levelFor(d.key) > d.level" class="mob-note" role="status">
              La prochaine fois : {{ stars(levelFor(d.key)) }}
            </p>
          </li>
        </ul>
        <p v-if="!run.done.length" class="mob-lead">Aucun mouvement fait : rien à enregistrer.</p>
        <p v-if="error" class="mob-warn" role="alert">{{ error }}</p>
        <button class="mob-go" type="button" :disabled="saving" data-test="mob-save" @click="save">
          {{ run.done.length ? 'Enregistrer' : 'Revenir' }}
        </button>
      </template>

      <!-- ── Mon évolution ── -->
      <template v-else-if="challenge && state && history">
        <h1 class="mob-title font-display">Mon évolution</h1>
        <ul class="mob-list" data-test="mob-history">
          <li v-for="h in evolution" :key="h.key" class="mob-card">
            <b>{{ MOBILITY_MOVES[h.key].name }}</b>
            <span class="mob-stars" :class="'tone-' + h.level">{{ stars(h.level) }}</span>
            <p class="mob-note mob-steps">
              <template v-if="h.steps.length">
                <span v-for="st in h.steps" :key="st.date">
                  {{ shortDate(st.date) }}
                  <span :class="'tone-' + st.level">{{ stars(st.level) }}</span>
                </span>
              </template>
              <span v-else>Pas encore fait à un niveau noté.</span>
            </p>
          </li>
        </ul>
        <button class="mob-go" type="button" data-test="mob-back" @click="showHistory(false)">
          Revenir au défi
        </button>
      </template>

      <!-- ── Le défi ── -->
      <template v-else-if="challenge && state">
        <h1 class="mob-title font-display">Défi mobilité</h1>
        <p class="mob-lead">
          <q-icon :name="sport.icon" size="22px" aria-hidden="true" /> {{ sport.label }} ·
          {{ MOBILITY_AREAS[challenge.area].label }}
        </p>

        <h2 class="mob-h" data-test="mob-count">
          {{
            state.over
              ? `Semaine passée : ${state.done} passages sur ${state.total}`
              : state.done >= state.total
                ? 'Semaine réussie, bravo !'
                : `Cette semaine : ${state.done} passage${state.done > 1 ? 's' : ''} sur ${state.total}`
          }}
        </h2>
        <p v-if="!state.over" class="mob-note">
          {{ state.daysLeft > 1 ? `Il reste ${state.daysLeft} jours.` : 'Dernier jour.' }}
          Touchez un mouvement pour n’en faire qu’un.
        </p>
        <ul class="mob-tiles">
          <li v-for="k in state.moves" :key="k">
            <button
              type="button"
              class="mob-tile"
              :class="{ full: state.passes[k]! >= MOBILITY_PASSES }"
              :disabled="state.over"
              :data-test="`mob-move-${k}`"
              @click="start([k])"
            >
              <template v-if="tiles[k]!.src">
                <img :src="tiles[k]!.src" width="640" height="427" alt="" />
                <small v-if="!tiles[k]!.exact" class="mob-other-pill">Autre version</small>
              </template>
              <PoseFigure
                v-else
                mini
                :views="tiles[k]!.pose.views"
                :label="tiles[k]!.pose.label"
                load-label="Le mouvement"
                prefix="mob"
              />
              <b>{{ MOBILITY_MOVES[k].name }}</b>
              <span class="mob-stars" :class="'tone-' + levelFor(k)">{{ stars(levelFor(k)) }}</span>
              <span class="mob-pill">{{ state.passes[k] }}/{{ MOBILITY_PASSES }}</span>
            </button>
          </li>
        </ul>

        <p v-if="!state.over" class="mob-note">{{ DOSE }}</p>
        <p class="mob-note">{{ PAIN_RULE }}</p>
        <button
          v-if="!state.over && state.remaining.length"
          class="mob-go"
          type="button"
          data-test="mob-begin"
          @click="start(state.remaining)"
        >
          Faire une séance ({{ state.remaining.length }} mouvement{{
            state.remaining.length > 1 ? 's' : ''
          }})
        </button>
        <button
          v-else-if="state.over"
          class="mob-go"
          type="button"
          data-test="mob-again"
          :disabled="saving"
          @click="choose(challenge.sport, challenge.area)"
        >
          Créer mon défi de la semaine
        </button>
        <button class="mob-btn" type="button" data-test="mob-evolution" @click="showHistory(true)">
          Voir mon évolution
        </button>
        <button class="mob-btn" type="button" data-test="mob-quit" @click="quit">
          {{ state.over ? 'Changer de programme' : 'Arrêter ce défi' }}
        </button>
        <MobilityCredits />
      </template>

      <!-- ── Créer le défi de la semaine ── -->
      <template v-else>
        <h1 class="mob-title font-display">Défi mobilité</h1>
        <p class="mob-lead">
          Chaque semaine, 6 mouvements à faire 3 fois chacun, un par un ou enchaînés, pour bouger
          plus librement.
        </p>
        <p class="mob-note">
          Opération, blessure ou douleur en cours : demandez d’abord l’avis d’un médecin ou d’un
          kiné.
        </p>
        <h2 class="mob-h">Quelle partie du corps ?</h2>
        <div class="mob-areas" role="group" aria-label="Partie du corps">
          <button
            v-for="(a, id) in MOBILITY_AREAS"
            :key="id"
            type="button"
            class="mob-area"
            :class="{ on: area === id }"
            :aria-pressed="area === id"
            :data-test="`mob-area-${id}`"
            @click="area = id"
          >
            <q-icon :name="a.icon" size="24px" aria-hidden="true" />
            {{ a.label }}
          </button>
        </div>
        <p class="mob-note">{{ PAIN_RULE }}</p>
        <h2 class="mob-h">Quel programme ?</h2>
        <div class="mob-tiles">
          <button
            v-for="(s, id) in MOBILITY_SPORTS"
            :key="id"
            class="mob-tile mob-program"
            type="button"
            :data-test="`mob-sport-${id}`"
            :disabled="saving"
            @click="choose(id, area)"
          >
            <q-icon :name="s.icon" size="30px" color="primary" aria-hidden="true" />
            <b>{{ s.label }}</b>
            <span>{{ s.goal }}</span>
          </button>
        </div>
        <MobilityCredits />
      </template>
    </div>
  </component>
</template>

<script lang="ts">
import type { MobilityArea, MobilityKey, MobilityLevel, MobilitySport } from '@/data/mobility';
import type { MobilityChallenge } from '@/lib/mobility';

/** La séance en cours, gardée quand on change d'écran (perdue au rechargement : 8 minutes). */
interface Run {
  userId: string;
  challenge: MobilityChallenge;
  sport: MobilitySport;
  area: MobilityArea;
  moves: MobilityKey[];
  index: number;
  done: { key: MobilityKey; level: MobilityLevel }[];
  start: Date;
  id: string;
}
let keptRun = null as Run | null;
</script>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useQuasar } from 'quasar';
import {
  MOBILITY_AREAS,
  MOBILITY_MOVES,
  MOBILITY_SPORTS,
  mobilityAreaOf,
  mobilityProfileOf,
  mobilityImages,
  type MobilityMove,
} from '@/data/mobility';
import { mobilityPose } from '@/data/mobilityPoses';
import { creditOf } from '@/data/mobilityCredits';
import MobilityCredits from '@/components/MobilityCredits.vue';
import PoseFigure from '@/components/PoseFigure.vue';
import { useCountdown } from '@/composables/useCountdown';
import {
  MOBILITY_PASSES,
  levelCap,
  levelOf,
  mobilityEvolution,
  mobilityLog,
  mobilityPlan,
  mobilityProgress,
  newChallenge,
} from '@/lib/mobility';
import { useAuthStore } from '@/stores/auth';
import { useProfileStore } from '@/stores/profile';
import { useLogsStore } from '@/stores/logs';

defineProps<{ embedded?: boolean }>();

const EMERGENCY =
  'Douleur dans la poitrine, malaise ou essoufflement inhabituel : arrêtez tout et appelez le 15.';
const DOSE = 'Le mieux : répartir les 3 passages sur 3 jours différents.';
const PAIN_RULE =
  'Si un mouvement fait mal, passez-le ; en cas de blessure, demandez à un professionnel.';

const $q = useQuasar();
const auth = useAuthStore();
const profileStore = useProfileStore();
const logsStore = useLogsStore();
const { clock, runTimer, stopTimer } = useCountdown();

// Un défi d'avant continue : ancien nom de sport = « sportif », sans zone = tout le corps.
const challenge = computed(() => {
  const c = profileStore.profile?.preferences?.mobility;
  return c && { ...c, sport: mobilityProfileOf(c.sport), area: mobilityAreaOf(c.area) };
});
const payloads = computed(() => logsStore.all.map((r) => r.payload));
const sport = computed(() => MOBILITY_SPORTS[challenge.value?.sport ?? 'sportif']);
const state = computed(() =>
  challenge.value ? mobilityProgress(payloads.value, challenge.value, new Date()) : null,
);
const area = ref<MobilityArea>('corps');

// ── Niveaux : choisis par mouvement, gardés d'un défi à l'autre ──
const program = computed(() => run.value?.sport ?? challenge.value?.sport ?? 'sportif');
const cap = computed(() => levelCap(program.value));
/** Montrés tout de suite, avant la réponse du serveur. */
const chosen = ref<Partial<Record<string, number>>>({});
const levelFor = (k: MobilityKey) =>
  levelOf(
    { ...profileStore.profile?.preferences?.mobility_levels, ...chosen.value },
    program.value,
    k,
  );
const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);
const canRaise = (d: { key: MobilityKey; level: MobilityLevel }) =>
  d.level < cap.value && levelFor(d.key) <= d.level;
function setLevel(key: MobilityKey, level: number) {
  const userId = auth.user?.id;
  if (!userId) return;
  chosen.value = { ...chosen.value, [key]: level };
  profileStore.setMobilityLevel(userId, key, level).catch(() => {
    // L'écran revient au niveau réellement enregistré.
    if (chosen.value[key] === level) delete chosen.value[key];
    $q.notify({ type: 'negative', message: 'Le niveau n’a pas été enregistré.' });
  });
}

// ── Évolution ──
const history = ref(false);
// Les mouvements du défi, puis ceux déjà notés ailleurs (autre zone, autre programme).
const evolution = computed(() => {
  const current: readonly MobilityKey[] = state.value?.moves ?? [];
  return (Object.keys(MOBILITY_MOVES) as MobilityKey[])
    .map((key) => ({ key, level: levelFor(key), steps: mobilityEvolution(payloads.value, key) }))
    .filter((h) => current.includes(h.key) || h.steps.length)
    .sort((a, b) => Number(current.includes(b.key)) - Number(current.includes(a.key)));
});
const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
async function showHistory(on: boolean) {
  history.value = on;
  await toTop();
}

const run = ref<Run | null>(keptRun && keptRun.userId === (auth.user?.id ?? '') ? keptRun : null);
watch(run, (r) => (keptRun = r), { deep: true });
const moveKey = computed(() => run.value?.moves[run.value.index]);
const move = computed<MobilityMove | null>(() =>
  moveKey.value ? MOBILITY_MOVES[moveKey.value] : null,
);
const level = computed<MobilityLevel>(() => (moveKey.value ? levelFor(moveKey.value) : 2));
const images = computed(() =>
  moveKey.value ? mobilityImages(moveKey.value, level.value) : { srcs: [], exact: true },
);
const pose = computed(() => (moveKey.value ? mobilityPose(moveKey.value, level.value) : null));
/** Les vignettes du défi : la photo au niveau choisi, sinon le dessin. */
const tiles = computed(() =>
  Object.fromEntries(
    (state.value?.moves ?? []).map((k) => {
      const at = levelFor(k);
      const { srcs, exact } = mobilityImages(k, at);
      return [k, { src: srcs[0], exact, pose: mobilityPose(k, at) }];
    }),
  ),
);
const how = computed(() => {
  const m = move.value;
  if (!m) return [];
  return level.value === 1 ? m.easy.how : level.value === 3 ? m.hard.how : m.how;
});
const pain = ref(false);
const leaving = ref(false);
const saving = ref(false);
const error = ref('');

/** Les touchers trop rapprochés d'un changement d'écran sont ignorés. */
let shownAt = 0;
function guard(e: Event) {
  if (performance.now() - shownAt < 500) e.stopPropagation();
}
async function toTop() {
  shownAt = performance.now();
  await nextTick();
  window.scrollTo(0, 0);
}
async function screen() {
  stopTimer();
  pain.value = false;
  leaving.value = false;
  await toTop();
}
onBeforeUnmount(() => (keptRun = run.value));

async function choose(id: MobilitySport, part: MobilityArea) {
  const userId = auth.user?.id;
  if (!userId) return;
  saving.value = true;
  try {
    await profileStore.setMobility(userId, newChallenge(id, new Date(), part));
    await toTop();
  } catch {
    $q.notify({ type: 'negative', message: 'Le défi n’a pas été enregistré.' });
  } finally {
    saving.value = false;
  }
}
function quit() {
  const userId = auth.user?.id;
  if (!userId) return;
  $q.dialog({
    title: 'Arrêter ce défi ?',
    message: 'Vos séances restent dans l’historique, vos niveaux sont gardés.',
    cancel: 'Garder',
    ok: 'Arrêter',
    dark: true,
  }).onOk(() => {
    profileStore
      .setMobility(userId, undefined)
      .catch(() => $q.notify({ type: 'negative', message: 'Le défi n’a pas été arrêté.' }));
  });
}

async function start(moves: MobilityKey[]) {
  const c = challenge.value;
  if (!c || !moves.length) return;
  error.value = '';
  run.value = {
    userId: auth.user?.id ?? '',
    challenge: c,
    sport: c.sport,
    area: c.area,
    moves: [...moves],
    index: 0,
    done: [],
    start: new Date(),
    id: crypto.randomUUID(),
  };
  await screen();
}
/** Mouvement suivant ; `done` : il a été fait. */
async function advance(done: boolean) {
  const r = run.value;
  if (!r || !moveKey.value) return;
  if (done) r.done.push({ key: moveKey.value, level: level.value });
  r.index++;
  await screen();
}
async function goPain() {
  stopTimer();
  pain.value = true;
  await toTop();
}
async function goStop() {
  stopTimer();
  pain.value = false;
  leaving.value = true;
  await toTop();
}
async function finish() {
  if (run.value) run.value.index = run.value.moves.length;
  await screen();
}
async function save() {
  const r = run.value;
  const userId = auth.user?.id;
  if (!r || !userId) return;
  if (!r.done.length) {
    run.value = null;
    await toTop();
    return;
  }
  saving.value = true;
  error.value = '';
  try {
    await logsStore.fetchAll();
    const end = new Date();
    let log = mobilityLog(payloads.value, r.challenge, r, end);
    try {
      let exists = logsStore.all.some((row) => row.id === log.id);
      if (exists) {
        // Relu avant d'être complété : un autre appareil a pu y ajouter des passages.
        const fresh = await logsStore.fetchById(log.id);
        const others = payloads.value.filter((l) => l.id !== log.id);
        log = mobilityLog(fresh ? [fresh, ...others] : others, r.challenge, r, end);
        exists = !!fresh;
      }
      if (exists) await logsStore.update(userId, log);
      else await logsStore.insert(userId, log);
    } catch (e) {
      // Relire les bilans : le prochain essai verra ce qui est vraiment enregistré.
      await logsStore.fetchAll(true).catch(() => {});
      // 23505 : déjà enregistrée au premier essai, dont la réponse s'est perdue.
      if ((e as { code?: string }).code !== '23505') throw e;
    }
    run.value = null;
    await toTop();
    $q.notify({ type: 'positive', message: 'Séance enregistrée. Bravo !' });
  } catch {
    error.value = 'La séance n’est pas enregistrée. Vérifiez la connexion, puis réessayez.';
  } finally {
    saving.value = false;
  }
}

onMounted(async () => {
  try {
    await logsStore.fetchAll();
  } catch {
    $q.notify({ type: 'negative', message: 'Impossible de relire vos séances.' });
  }
});
</script>

<style scoped lang="scss">
.mob-wrap {
  padding: 16px;
  font-size: 17px;
  line-height: 1.5;
}
.mob-title {
  font-size: 30px;
  line-height: 1.2;
  margin: 0 0 10px;
}
.mob-h {
  font-size: 20px;
  line-height: 1.3;
  font-weight: 700;
  margin: 0 0 10px;
}
.mob-lead {
  margin: 0 0 12px;
}
.mob-note,
.mob-step {
  color: var(--dim);
  margin: 0 0 12px;
}
.mob-photos {
  display: grid;
  gap: 8px;
  margin: 0 0 14px;
  figure {
    margin: 0;
  }
  img {
    width: 100%;
    height: auto;
    border-radius: 14px;
  }
}
.mob-credit {
  color: var(--dim);
  font-size: 13px;
}
.mob-other {
  border: 2px solid var(--accent);
  border-radius: 14px;
  padding: 10px 12px;
  margin: 0 0 12px;
  font-weight: 700;
}
.mob-drawn {
  font-weight: 700;
  margin: 0 0 8px;
}
.mob-other-pill {
  border: 1px solid var(--accent);
  border-radius: 999px;
  padding: 0 8px;
  font-size: 13px;
}
.mob-how {
  padding-left: 22px;
  margin: 0 0 12px;
  li {
    margin-bottom: 6px;
  }
}
.mob-warn {
  border: 2px solid var(--d4);
  border-radius: 14px;
  padding: 12px;
}
.mob-card {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 16px;
  padding: 14px;
  margin: 0 0 14px;
}
.mob-bar {
  display: flex;
  gap: 6px;
  margin: 0 0 14px;
  i {
    flex: 1;
    height: 8px;
    border-radius: 4px;
    background: var(--line);
  }
  i.on {
    background: var(--accent);
  }
}
.mob-list {
  list-style: none;
  padding: 0;
  margin: 0 0 12px;
  li.mob-card {
    margin-bottom: 10px;
  }
  .mob-note {
    margin: 6px 0 8px;
  }
  .mob-btn {
    margin: 0;
  }
}
.mob-stars {
  display: inline-block;
  margin-left: 8px;
  white-space: nowrap;
}
.tone-1 {
  color: var(--d1);
}
.tone-2 {
  color: var(--d3);
}
.tone-3 {
  color: var(--d4);
}
.mob-steps {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
}
.mob-levels,
.mob-areas {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  gap: 8px;
  margin: 0 0 12px;
}
.mob-level,
.mob-area {
  min-height: 48px;
  border: 2px solid var(--line);
  border-radius: 12px;
  background: transparent;
  font: inherit;
  cursor: pointer;
  &.on {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 16%, transparent);
  }
}
.mob-area {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 8px 4px;
  color: var(--text);
  font-size: 15px;
  line-height: 1.3;
}
.mob-go,
.mob-btn {
  display: block;
  width: 100%;
  min-height: 56px;
  border-radius: 14px;
  font: inherit;
  font-weight: 700;
  margin: 0 0 10px;
  cursor: pointer;
}
.mob-go {
  border: 0;
  background: var(--accent);
  color: var(--bg);
  font-size: 19px;
}
.mob-btn {
  border: 2px solid var(--line);
  background: transparent;
  color: var(--text);
}
.mob-pain {
  border-color: var(--d4);
  margin-top: 8px;
}
.mob-stop {
  color: var(--dim);
}
button:disabled {
  opacity: 0.6;
}
.mob-clock {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin: 0 0 12px;
  b {
    font-size: 64px;
    line-height: 1.1;
    color: var(--accent);
  }
}
.mob-tiles {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  list-style: none;
  padding: 0;
  margin: 0 0 14px;
  li {
    display: flex;
  }
}
.mob-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-height: 130px;
  padding: 12px 8px;
  border: 2px solid var(--line);
  border-radius: 16px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  text-align: center;
  cursor: pointer;
  img {
    width: 100%;
    height: auto;
    border-radius: 10px;
  }
  b {
    font-size: 15px;
    line-height: 1.3;
  }
  &.full {
    border-color: var(--d1);
    background: color-mix(in srgb, var(--d1) 16%, var(--surface));
  }
  .mob-stars {
    margin: auto 0 0;
  }
}
.mob-program span {
  font-size: 14px;
  color: var(--dim);
  line-height: 1.35;
}
.mob-pill {
  border: 1px solid var(--line);
  border-radius: 999px;
  padding: 2px 12px;
  font-weight: 700;
}
</style>
