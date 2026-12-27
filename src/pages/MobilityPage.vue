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
          <div class="mob-photos" data-test="mob-photos">
            <img
              v-for="(src, i) in mobilityPhotos(moveKey!)"
              :key="src"
              :src="src"
              width="640"
              height="427"
              :alt="`${move.name}, photo ${i + 1}`"
            />
          </div>
          <ol class="mob-how">
            <li v-for="h in move.how" :key="h">{{ h }}</li>
          </ol>
          <p class="mob-lead"><b>Plus facile :</b> {{ move.easier }}</p>
          <p class="mob-note">{{ move.why }} Ça doit tirer un peu, jamais faire mal.</p>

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
        <h1 class="mob-title font-display">Bravo, c’est fait !</h1>
        <ul class="mob-list">
          <li v-for="k in run.done" :key="k">✓ {{ MOBILITY_MOVES[k].name }}</li>
        </ul>
        <p v-if="!run.done.length" class="mob-lead">Aucun mouvement fait : rien à enregistrer.</p>
        <p v-if="error" class="mob-warn" role="alert">{{ error }}</p>
        <button class="mob-go" type="button" :disabled="saving" data-test="mob-save" @click="save">
          {{ run.done.length ? 'Enregistrer ma séance' : 'Revenir' }}
        </button>
      </template>

      <!-- ── Le défi ── -->
      <template v-else-if="challenge && state">
        <h1 class="mob-title font-display">Défi mobilité</h1>
        <p class="mob-lead">
          <q-icon :name="sport.icon" size="22px" aria-hidden="true" /> {{ sport.label }} ·
          {{ sport.goal }}
        </p>

        <section class="mob-card">
          <h2 class="mob-h">
            {{
              state.over
                ? `Semaine passée : ${state.done} séances sur ${MOBILITY_PER_WEEK}`
                : state.done >= MOBILITY_PER_WEEK
                  ? 'Semaine réussie, bravo !'
                  : `Cette semaine : ${state.done} séance${state.done > 1 ? 's' : ''} sur ${MOBILITY_PER_WEEK}`
            }}
          </h2>
          <ul class="mob-weeks">
            <li v-for="n in MOBILITY_PER_WEEK" :key="n" :class="{ full: n <= state.done }">
              <span>Séance {{ n }}</span>
              <b>{{ n <= state.done ? '✓' : '8 min' }}</b>
            </li>
          </ul>
          <p v-if="!state.over" class="mob-note">
            {{ state.daysLeft > 1 ? `Il reste ${state.daysLeft} jours.` : 'Dernier jour.' }}
          </p>
        </section>

        <p v-if="!state.over" class="mob-note">{{ DOSE }}</p>
        <p v-if="state.today && !state.over" class="mob-note">
          Séance du jour faite. Vous pouvez en refaire une.
        </p>
        <button
          v-if="!state.over"
          class="mob-go"
          type="button"
          data-test="mob-begin"
          @click="start"
        >
          Commencer ma séance (8 min)
        </button>
        <button
          v-else
          class="mob-go"
          type="button"
          data-test="mob-again"
          :disabled="saving"
          @click="choose(challenge.sport)"
        >
          Créer mon défi de la semaine
        </button>

        <p v-if="!state.over" class="mob-note">Au programme : {{ preview.join(' · ') }}</p>
        <button class="mob-btn" type="button" data-test="mob-quit" @click="quit">
          {{ state.over ? 'Changer de programme' : 'Arrêter ce défi' }}
        </button>
      </template>

      <!-- ── Créer le défi de la semaine ── -->
      <template v-else>
        <h1 class="mob-title font-display">Défi mobilité</h1>
        <p class="mob-lead">
          Chaque semaine, 3 séances d’environ 8 minutes, un jour sur deux, pour bouger plus
          librement.
        </p>
        <p class="mob-note">
          Opération, blessure ou douleur en cours : demandez d’abord l’avis d’un médecin ou d’un
          kiné.
        </p>
        <h2 class="mob-h">Quel programme ?</h2>
        <div class="mob-tiles">
          <button
            v-for="(s, id) in MOBILITY_SPORTS"
            :key="id"
            class="mob-tile"
            type="button"
            :data-test="`mob-sport-${id}`"
            :disabled="saving"
            @click="choose(id)"
          >
            <q-icon :name="s.icon" size="30px" color="primary" aria-hidden="true" />
            <b>{{ s.label }}</b>
            <span>{{ s.goal }}</span>
          </button>
        </div>
      </template>
    </div>
  </component>
</template>

<script lang="ts">
import type { MobilityKey, MobilitySession, MobilitySport } from '@/data/mobility';

/** La séance en cours, gardée quand on change d'écran (perdue au rechargement : 8 minutes). */
interface Run {
  userId: string;
  sport: MobilitySport;
  session: MobilitySession;
  moves: MobilityKey[];
  index: number;
  done: MobilityKey[];
  start: Date;
  id: string;
}
let keptRun = null as Run | null;
</script>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useQuasar } from 'quasar';
import {
  MOBILITY_MOVES,
  MOBILITY_SPORTS,
  mobilityProfileOf,
  mobilityPhotos,
  type MobilityMove,
} from '@/data/mobility';
import { useCountdown } from '@/composables/useCountdown';
import {
  MOBILITY_PER_WEEK,
  mobilityLog,
  mobilityMoves,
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
const DOSE =
  '3 séances par semaine, un jour sur deux, c’est le bon rythme pour s’assouplir. Une petite séance de plus les autres jours ne peut que faire du bien.';

const $q = useQuasar();
const auth = useAuthStore();
const profileStore = useProfileStore();
const logsStore = useLogsStore();
const { clock, runTimer, stopTimer } = useCountdown();

// Un défi lancé avec un ancien nom de sport continue, sur le programme « sportif ».
const challenge = computed(() => {
  const c = profileStore.profile?.preferences?.mobility;
  return c && { ...c, sport: mobilityProfileOf(c.sport) };
});
const sport = computed(() => MOBILITY_SPORTS[challenge.value?.sport ?? 'sportif']);
const state = computed(() =>
  challenge.value
    ? mobilityProgress(
        logsStore.all.map((r) => r.payload),
        challenge.value,
        new Date(),
      )
    : null,
);
const preview = computed(() =>
  challenge.value && state.value
    ? mobilityMoves(challenge.value.sport, state.value.next).map((k) => MOBILITY_MOVES[k].name)
    : [],
);

const run = ref<Run | null>(keptRun && keptRun.userId === (auth.user?.id ?? '') ? keptRun : null);
watch(run, (r) => (keptRun = r), { deep: true });
const moveKey = computed(() => run.value?.moves[run.value.index]);
const move = computed<MobilityMove | null>(() =>
  moveKey.value ? MOBILITY_MOVES[moveKey.value] : null,
);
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

async function choose(id: MobilitySport) {
  const userId = auth.user?.id;
  if (!userId) return;
  saving.value = true;
  try {
    await profileStore.setMobility(userId, newChallenge(id, new Date()));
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
    message: 'Vos séances restent dans l’historique.',
    cancel: 'Garder',
    ok: 'Arrêter',
    dark: true,
  }).onOk(() => {
    profileStore
      .setMobility(userId, undefined)
      .catch(() => $q.notify({ type: 'negative', message: 'Le défi n’a pas été arrêté.' }));
  });
}

async function start() {
  const c = challenge.value;
  if (!c || !state.value) return;
  error.value = '';
  run.value = {
    userId: auth.user?.id ?? '',
    sport: c.sport,
    session: state.value.next,
    moves: mobilityMoves(c.sport, state.value.next),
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
  if (done) r.done.push(moveKey.value);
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
    const log = mobilityLog(r.sport, r.session, r.done, r.start, new Date(), r.id);
    try {
      await logsStore.insert(userId, log);
    } catch (e) {
      // Déjà enregistrée au premier essai, dont la réponse s'est perdue.
      if ((e as { code?: string }).code !== '23505') throw e;
      await logsStore.fetchAll(true);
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
  img {
    width: 100%;
    height: auto;
    border-radius: 14px;
  }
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
.mob-weeks {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
  list-style: none;
  padding: 0;
  margin: 0;
  li {
    display: flex;
    flex-direction: column;
    align-items: center;
    border: 2px solid var(--line);
    border-radius: 12px;
    padding: 8px 0;
  }
  li.now {
    border-color: var(--accent);
  }
  li.full {
    border-color: var(--d1);
    background: color-mix(in srgb, var(--d1) 16%, transparent);
  }
}
.mob-list {
  list-style: none;
  padding: 0;
  li {
    margin-bottom: 6px;
  }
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
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.mob-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  min-height: 130px;
  padding: 12px 8px;
  border: 2px solid var(--line);
  border-radius: 16px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  text-align: center;
  cursor: pointer;
  span {
    font-size: 14px;
    color: var(--dim);
    line-height: 1.35;
  }
}
.mob-tile:last-child:nth-child(odd) {
  grid-column: 1 / -1;
}
</style>
