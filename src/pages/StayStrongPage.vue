<template>
  <component :is="embedded ? 'div' : 'q-page'" class="rf-page" :class="{ embedded }">
    <!-- Pas encore activé : ce que c'est, puis on choisit. -->
    <template v-if="!on">
      <h1 class="rf-title font-display">Rester fort</h1>
      <p class="rf-lead">
        Deux séances courtes par semaine, à la maison ou au jardin, pour garder du muscle avec
        l’âge. La marche et le jardinage continuent : on ajoute ce qu’ils ne travaillent pas.
      </p>
      <p class="rf-note">{{ SAFETY }}</p>
      <button class="rf-go" type="button" :disabled="saving" data-test="rf-on" @click="setOn(true)">
        Activer ce programme
      </button>
      <p class="rf-note">
        L’application devient très simple : le jeu et les autres écrans sont cachés. Un bouton
        permet de revenir à tout moment, sans rien perdre.
      </p>
    </template>

    <!-- Séance en cours : un mouvement à la fois. -->
    <template v-else-if="run">
      <template v-if="current">
        <div class="rf-step">Exercice {{ run.index + 1 }} sur {{ run.moves.length }}</div>
        <h1 class="rf-title font-display" data-test="rf-move">{{ current.label }}</h1>
        <p class="rf-dose">{{ current.dose }}</p>
        <ExerciseAnim
          v-if="!current.move.noImage"
          class="rf-anim"
          :exercise-id="current.move.id"
          :title="current.label"
          :size="200"
        />
        <p class="rf-lead">{{ current.move.how }}</p>
        <p class="rf-note">{{ current.move.why }}. Niveau {{ current.step + 1 }} sur 3.</p>
        <p class="rf-ask">Quand c’est fait, c’était comment ?</p>
        <div class="rf-feels">
          <button
            v-for="f in FEELS"
            :key="f.id"
            class="rf-feel"
            type="button"
            :data-test="'rf-feel-' + f.id"
            @click="answer(f.id)"
          >
            <span aria-hidden="true">{{ f.emoji }}</span>
            {{ f.label }}
          </button>
        </div>
        <button class="rf-link" type="button" data-test="rf-skip" @click="answer(null)">
          Passer cet exercice
        </button>
        <button class="rf-link" type="button" @click="run = null">Arrêter la séance</button>
      </template>
      <template v-else>
        <h1 class="rf-title font-display">Terminé, bravo !</h1>
        <p class="rf-lead">{{ run.results.length }} exercices faits.</p>
        <p v-if="error" class="rf-note rf-error" role="alert">{{ error }}</p>
        <button class="rf-go" type="button" :disabled="saving" data-test="rf-save" @click="saveRun">
          {{ run.results.length ? 'Enregistrer ma séance' : 'Revenir' }}
        </button>
      </template>
    </template>

    <!-- L'accueil simple. -->
    <template v-else>
      <h1 class="rf-title font-display">Bonjour {{ name }}</h1>

      <section class="rf-card">
        <h2 class="rf-h">Cette semaine</h2>
        <p class="rf-week" data-test="rf-week">
          <span v-for="i in WEEK_GOAL" :key="i" class="rf-dot" :class="{ on: i <= done }">
            {{ i <= done ? '✓' : i }}
          </span>
          <span>{{ done }} séance{{ done > 1 ? 's' : '' }} sur {{ WEEK_GOAL }}</span>
        </p>
        <div class="rf-places" role="group" aria-label="Où faire la séance">
          <button
            v-for="p in PLACES"
            :key="p.id"
            class="rf-place"
            :class="{ on: place === p.id }"
            :aria-pressed="place === p.id"
            type="button"
            :data-test="'rf-place-' + p.id"
            @click="setPlace(p.id)"
          >
            {{ p.label }}
          </button>
        </div>
        <button class="rf-go" type="button" data-test="rf-start" @click="start">
          Commencer la séance {{ next }}
        </button>
        <p class="rf-note">Environ 20 minutes. {{ SAFETY }}</p>
      </section>

      <section class="rf-card">
        <h2 class="rf-h">Le rappel du jour</h2>
        <p class="rf-lead">{{ tip }}</p>
      </section>

      <section class="rf-card">
        <button
          class="rf-link rf-h"
          type="button"
          :aria-expanded="whyOpen"
          @click="whyOpen = !whyOpen"
        >
          Pourquoi faire tout ça ? {{ whyOpen ? '▾' : '▸' }}
        </button>
        <template v-if="whyOpen">
          <ul class="rf-list">
            <li v-for="t in TIPS" :key="t">{{ t }}</li>
          </ul>
          <p class="rf-note">Les sources :</p>
          <ul class="rf-list">
            <li v-for="s in SOURCES" :key="s.url">
              <a :href="s.url" target="_blank" rel="noopener">{{ s.label }}</a>
            </li>
          </ul>
        </template>
      </section>

      <button class="rf-link" type="button" data-test="rf-off" @click="setOn(false)">
        Revenir à l’application complète
      </button>
    </template>
  </component>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useQuasar } from 'quasar';
import ExerciseAnim from '@/components/ExerciseAnim.vue';
import {
  STAY_STRONG_SESSIONS,
  TIPS,
  SOURCES,
  type Move,
  type Place,
  type SessionKey,
} from '@/data/stayStrong';
import {
  WEEK_GOAL,
  buildLog,
  dose,
  isStayStrong,
  nextSession,
  stepFor,
  tipOfDay,
  weekDone,
  type Feel,
  type MoveResult,
} from '@/lib/stayStrong';
import { useAuthStore } from '@/stores/auth';
import { useProfileStore } from '@/stores/profile';
import { useLogsStore } from '@/stores/logs';

defineProps<{ embedded?: boolean }>();

const SAFETY =
  'En cas de problème de cœur, d’équilibre ou de prothèse, demandez d’abord l’avis de votre médecin. Arrêtez si ça fait mal.';
const PLACES: { id: Place; label: string }[] = [
  { id: 'maison', label: '🏠 À la maison' },
  { id: 'jardin', label: '🌳 Au jardin' },
];
const FEELS: { id: Feel; emoji: string; label: string }[] = [
  { id: 'facile', emoji: '😀', label: 'Facile' },
  { id: 'bien', emoji: '🙂', label: 'Bien' },
  { id: 'dur', emoji: '😓', label: 'Dur' },
];

const $q = useQuasar();
const router = useRouter();
const auth = useAuthStore();
const profileStore = useProfileStore();
const logsStore = useLogsStore();

const on = computed(() => isStayStrong(profileStore.profile));
const name = computed(() => profileStore.profile?.identity.name ?? '');
const place = computed<Place>(
  () => profileStore.profile?.preferences?.stay_strong?.place ?? 'maison',
);
const logs = computed(() => logsStore.all.map((r) => r.payload));
const done = computed(() => weekDone(logs.value, new Date()));
const next = computed(() => nextSession(logs.value));
const tip = tipOfDay(new Date());
const whyOpen = ref(false);
const saving = ref(false);
const error = ref('');

interface Run {
  session: SessionKey;
  moves: readonly Move[];
  index: number;
  results: MoveResult[];
  start: Date;
}
const run = ref<Run | null>(null);

const current = computed(() => {
  const r = run.value;
  const move = r?.moves[r.index];
  if (!move) return null;
  const step = stepFor(logs.value, move.key);
  const d = dose(move, logs.value);
  return {
    move,
    step,
    label: move.steps[place.value][step]!,
    dose: `${d.sets} séries de ${d.reps}${move.side ? ', de chaque côté' : ''}`,
  };
});

onMounted(async () => {
  try {
    await logsStore.fetchAll();
  } catch {
    $q.notify({ type: 'negative', message: 'Impossible de relire vos séances.' });
  }
});

async function savePreference(enabled: boolean, where: Place) {
  const userId = auth.user?.id;
  if (!userId) return false;
  saving.value = true;
  try {
    await profileStore.setStayStrong(userId, { on: enabled, place: where });
    return true;
  } catch {
    $q.notify({ type: 'negative', message: 'Le réglage n’a pas été enregistré.' });
    return false;
  } finally {
    saving.value = false;
  }
}
async function setOn(enabled: boolean) {
  if (await savePreference(enabled, place.value)) await router.push('/');
}
async function setPlace(where: Place) {
  await savePreference(true, where);
}

function start() {
  const session = next.value;
  error.value = '';
  run.value = {
    session,
    moves: STAY_STRONG_SESSIONS[session].moves,
    index: 0,
    results: [],
    start: new Date(),
  };
}
function answer(feel: Feel | null) {
  const r = run.value;
  const c = current.value;
  if (!r || !c) return;
  if (feel) r.results.push({ move: c.move, step: c.step, feel });
  r.index++;
}
async function saveRun() {
  const r = run.value;
  const userId = auth.user?.id;
  if (!r || !userId) return;
  if (!r.results.length) {
    run.value = null;
    return;
  }
  saving.value = true;
  error.value = '';
  try {
    await logsStore.insert(userId, buildLog(r.session, r.results, logs.value, r.start, new Date()));
    run.value = null;
    $q.notify({ type: 'positive', message: 'Séance enregistrée. Bravo !' });
  } catch {
    error.value = 'La séance n’est pas enregistrée. Vérifiez la connexion, puis réessayez.';
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped lang="scss">
.rf-page {
  padding: 16px;
  font-size: 17px;
  line-height: 1.45;
}
.rf-page.embedded {
  min-height: 0;
}
.rf-title {
  font-size: 30px;
  line-height: 1.15;
  margin: 0 0 12px;
}
.rf-h {
  font-size: 20px;
  font-weight: 700;
  line-height: 1.3;
  margin: 0 0 8px;
}
.rf-lead {
  margin: 0 0 12px;
}
.rf-note {
  font-size: 15px;
  color: var(--dim);
  margin: 10px 0;
}
.rf-error {
  color: var(--d4, #ff6a45);
}
.rf-card {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 16px;
  padding: 14px;
  margin-bottom: 12px;
}
.rf-week {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin: 0 0 14px;
}
.rf-dot {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 2px solid var(--line);
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  &.on {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--bg);
  }
}
.rf-places,
.rf-feels {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 12px;
}
.rf-feels {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.rf-place,
.rf-feel {
  min-height: 56px;
  border-radius: 12px;
  border: 2px solid var(--line);
  background: var(--bg);
  color: var(--text);
  font: inherit;
  cursor: pointer;
  &.on {
    border-color: var(--accent);
    font-weight: 700;
  }
}
.rf-feel {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 76px;
  border-color: var(--accent);
  font-weight: 700;
  span {
    font-size: 24px;
  }
}
.rf-go {
  width: 100%;
  min-height: 64px;
  border: 0;
  border-radius: 14px;
  background: var(--accent);
  color: var(--bg);
  font: inherit;
  font-size: 19px;
  font-weight: 700;
  cursor: pointer;
  &:disabled {
    opacity: 0.6;
  }
}
.rf-link {
  display: block;
  width: 100%;
  min-height: 48px;
  border: 0;
  background: none;
  color: var(--text);
  font: inherit;
  text-align: left;
  text-decoration: underline;
  cursor: pointer;
  &.rf-h {
    text-decoration: none;
    font-weight: 700;
    margin: 0;
  }
}
.rf-step {
  color: var(--dim);
  font-size: 15px;
}
.rf-dose {
  font-size: 22px;
  font-weight: 700;
  color: var(--accent);
  margin: 0 0 12px;
}
.rf-anim {
  margin: 0 auto 12px;
}
.rf-ask {
  font-weight: 700;
  margin: 16px 0 8px;
}
.rf-list {
  padding-left: 20px;
  li {
    margin-bottom: 8px;
  }
  a {
    color: var(--accent);
    display: inline-block;
    min-height: 32px;
  }
}
</style>
