<template>
  <component
    :is="embedded ? 'div' : 'q-page'"
    class="rf-page"
    :class="{ embedded }"
    @click.capture="guard"
  >
    <!-- Pas encore activé : ce que ça apporte, puis on choisit. -->
    <template v-if="!on">
      <h1 class="rf-title font-display">Restez fort, longtemps</h1>
      <p class="rf-lead">{{ WHY[0] }}</p>
      <p class="rf-lead">2 séances par semaine, environ 20 minutes, chez vous.</p>
      <ul class="rf-gains">
        <li v-for="g in GAINS" :key="g.label">
          <q-icon :name="g.icon" size="36px" color="primary" aria-hidden="true" />
          {{ g.label }}
        </li>
      </ul>
      <p class="rf-safety rf-before">{{ SAFETY }} {{ EMERGENCY }}</p>
      <button class="rf-go" type="button" :disabled="saving" data-test="rf-on" @click="setOn(true)">
        Je commence
      </button>
      <p class="rf-note">
        La marche et le jardin continuent. Vous pourrez revenir à l’application complète à tout
        moment, sans rien perdre.
      </p>
    </template>

    <!-- Séance en cours : un mouvement à la fois, une série à la fois. -->
    <template v-else-if="run">
      <!-- Arrêter : « Continuer » est le gros bouton, rien ne se perd par erreur. -->
      <template v-if="phase === 'stop'">
        <h1 class="rf-title font-display">Arrêter la séance ?</h1>
        <button class="rf-go rf-gap" type="button" @click="toWork">Continuer la séance</button>
        <button
          v-if="run.results.length || set > 1"
          class="rf-btn2"
          type="button"
          data-test="rf-stop-save"
          @click="finishEarly"
        >
          Enregistrer et arrêter
        </button>
        <button class="rf-btn2 rf-stop" type="button" @click="drop">
          Arrêter sans enregistrer
        </button>
      </template>

      <template v-else-if="current && phase === 'pain'">
        <h1 class="rf-title font-display">Arrêtez cet exercice</h1>
        <p class="rf-lead">
          Si la douleur est forte ou ne passe pas, parlez-en à votre médecin ou à votre kiné.
        </p>
        <p class="rf-safety">{{ EMERGENCY }}</p>
        <p class="rf-lead">
          Voulez-vous qu’on s’en souvienne, pour vous le rappeler la prochaine fois ?
        </p>
        <button class="rf-go rf-gap" type="button" data-test="rf-pain-next" @click="passPain">
          Oui, et passer à la suite
        </button>
        <button class="rf-btn2" type="button" data-test="rf-pain-forget" @click="answer(null)">
          Passer sans le noter
        </button>
        <button class="rf-btn2" type="button" @click="goStop">Arrêter la séance</button>
      </template>

      <!-- Le ressenti, sur son propre écran : rien ne passe à la suite par erreur. -->
      <template v-else-if="current && phase === 'rate'">
        <h1 class="rf-title font-display">C’était comment ?</h1>
        <button
          v-for="f in FEELS"
          :key="f.id"
          class="rf-feel"
          :class="'f-' + f.id"
          type="button"
          :data-test="'rf-feel-' + f.id"
          @click="answer(f.id)"
        >
          <b>{{ f.label }}</b>
          <span>{{ f.help }}</span>
        </button>
        <button class="rf-btn2" type="button" data-test="rf-back" @click="toWork">
          Revenir à l’exercice
        </button>
      </template>

      <template v-else-if="current && phase === 'rest'">
        <h1 class="rf-title font-display">Repos</h1>
        <p class="rf-lead">Série {{ set - 1 }} faite. Soufflez.</p>
        <p v-if="clock?.left" class="rf-count" role="timer">{{ clock.left }}</p>
        <p v-else class="rf-h" role="status">C’est reparti !</p>
        <button class="rf-go" type="button" data-test="rf-next-set" @click="toWork">
          Commencer la série {{ set }}
        </button>
      </template>

      <template v-else-if="current">
        <div class="rf-step">Exercice {{ run.index + 1 }} sur {{ run.moves.length }}</div>
        <div class="rf-segs" aria-hidden="true">
          <span v-for="(m, i) in run.moves" :key="m.key" :class="{ on: i <= run.index }" />
        </div>
        <h1 class="rf-title font-display" data-test="rf-move">{{ current.label }}</h1>
        <p class="rf-set">Série {{ set }} sur {{ current.sets }}</p>
        <p class="rf-amount">
          <b>{{ current.amount }}</b> {{ current.unit }}
        </p>
        <p v-if="set === 1 && current.move.unit !== 'sec'" class="rf-note">
          Une série : le mouvement 8 à 12 fois d’affilée.
        </p>
        <p v-if="current.side" class="rf-lead">
          {{
            current.move.unit === 'sec'
              ? 'D’un côté, puis de l’autre : le minuteur vous prévient.'
              : 'À droite, puis à gauche. Touchez le bouton après les deux côtés.'
          }}
        </p>
        <p v-if="current.hurt" class="rf-safety" data-test="rf-hurt">
          La dernière fois, vous avez eu mal sur cet exercice. Vous pouvez le passer.
        </p>
        <p v-else-if="current.hard" class="rf-safety" data-test="rf-hard">
          La dernière fois, c’était trop dur. Essayez plutôt : {{ current.easier }}
        </p>
        <div v-if="current.move.joint" class="rf-safety rf-joint">
          Hanche ou genou opéré ou douloureux : demandez à votre médecin ou à votre kiné avant de
          faire cet exercice. En cas de doute, passez-le.
          <template v-if="current.move.key === 'bridge'">
            Si vous mettre au sol ou vous relever est difficile, passez-le.
          </template>
          <button
            class="rf-btn2 rf-gap"
            type="button"
            data-test="rf-skip-top"
            @click="answer(null)"
          >
            Passer celui-ci
          </button>
        </div>

        <p class="rf-works" data-test="rf-works">
          Ça fait travailler <b>{{ current.guide.muscles }}</b
          >.
        </p>
        <button
          class="rf-btn2"
          type="button"
          data-test="rf-why"
          :aria-expanded="moveWhy"
          @click="moveWhy = !moveWhy"
        >
          Pourquoi cet exercice ? {{ moveWhy ? '▾' : '▸' }}
        </button>
        <p v-if="moveWhy" class="rf-panel" data-test="rf-why-text">{{ current.guide.goal }}</p>

        <button
          v-if="set > 1"
          class="rf-btn2"
          type="button"
          data-test="rf-again"
          :aria-expanded="again"
          @click="again = !again"
        >
          Revoir comment faire {{ again ? '▾' : '▸' }}
        </button>
        <template v-if="set === 1 || again">
          <StayStrongFigure :move-key="current.move.key" :place="place" :step="current.step" />
          <h2 class="rf-h">Comment faire</h2>
          <p v-if="current.note" class="rf-lead" data-test="rf-note">
            <b>À cette étape :</b> {{ current.note }}
          </p>
          <ol class="rf-how" data-test="rf-how">
            <li v-for="h in current.gesture.steps" :key="h">{{ h }}</li>
          </ol>
          <p class="rf-lead"><b>Respiration :</b> {{ current.gesture.breathe }}</p>
          <p class="rf-lead"><b>À éviter :</b> {{ current.gesture.avoid }}</p>
        </template>

        <button
          class="rf-btn2"
          type="button"
          data-test="rf-other"
          :aria-expanded="moveOther"
          @click="moveOther = !moveOther"
        >
          Faire autrement {{ moveOther ? '▾' : '▸' }}
        </button>
        <div v-if="moveOther" class="rf-panel" data-test="rf-other-text">
          <p><b>Vous pouvez aussi :</b></p>
          <ul>
            <li v-for="o in current.others" :key="o">{{ o }}</li>
          </ul>
          <p><b>Trop difficile aujourd’hui ?</b> {{ current.easier }}</p>
        </div>

        <template v-if="current.move.unit === 'sec'">
          <button
            v-if="!clock"
            class="rf-go rf-gap"
            type="button"
            data-test="rf-timer"
            @click="startHold"
          >
            <q-icon name="play_arrow" size="32px" aria-hidden="true" /> Démarrer les 30 secondes
          </button>
          <div v-else class="rf-timer" role="timer">
            <span>{{ clock.label }}</span>
            <b>{{ clock.left }}</b>
          </div>
          <p v-if="!clock" class="rf-note">
            Il démarre seulement quand vous touchez, et il sonne à la fin.
          </p>
        </template>

        <div :class="{ 'rf-bar': set > 1 }">
          <button class="rf-go" type="button" data-test="rf-done" @click="setDone">
            J’ai fini la série {{ set }}
          </button>
        </div>
        <button class="rf-btn2 rf-pain" type="button" data-test="rf-pain" @click="goPain">
          J’ai eu mal
        </button>
        <button v-if="run.index > 0" class="rf-btn2" type="button" @click="back">
          Exercice précédent
        </button>
        <button class="rf-btn2" type="button" data-test="rf-skip" @click="answer(null)">
          Passer celui-ci
        </button>
        <button class="rf-btn2 rf-stop" type="button" data-test="rf-stop" @click="goStop">
          Arrêter la séance
        </button>
      </template>

      <template v-else>
        <h1 class="rf-title font-display">
          {{ rated.length ? 'Bravo, c’est fait !' : 'Séance arrêtée' }}
        </h1>
        <ul class="rf-recap">
          <li v-for="r in rated" :key="r.move.key">
            <q-icon name="check_circle" size="28px" aria-hidden="true" />
            {{ r.move.steps[place][r.step] }}
          </li>
        </ul>
        <div v-for="o in offers" :key="o.move.key" class="rf-panel" data-test="rf-offer">
          <p>
            Deux fois « Facile ». Voulez-vous essayer plus dur ?
            <b>{{ o.move.steps[place][o.step + 1] }}</b>
          </p>
          <button
            class="rf-btn2"
            type="button"
            :aria-pressed="!!o.up"
            data-test="rf-up"
            @click="o.up = !o.up"
          >
            {{ o.up ? '✓ Oui, la prochaine fois' : 'Oui, essayer' }}
          </button>
          <p class="rf-note">Sans réponse, on reste comme ça.</p>
        </div>
        <template v-if="rated.length">
          <p v-for="c in changes" :key="c.key + c.step" class="rf-lead">
            {{ c.text }} <b>{{ c.label }}</b>
          </p>
          <p v-if="!changes.length && !offers.some((o) => o.up)" class="rf-lead">
            On garde le même niveau.
          </p>
          <p class="rf-lead">
            Prochaine séance à partir de {{ nextDayName(run.start) }}. La marche et le jardin
            restent bienvenus.
          </p>
        </template>
        <p v-if="error" class="rf-safety" role="alert">{{ error }}</p>
        <button class="rf-go" type="button" :disabled="saving" data-test="rf-save" @click="saveRun">
          {{
            rated.length
              ? 'Enregistrer ma séance'
              : run.results.length
                ? 'Retenir la douleur et revenir'
                : 'Revenir à l’accueil'
          }}
        </button>
      </template>
    </template>

    <!-- Quitter l'accueil simple : « Rester » est le gros bouton. -->
    <template v-else-if="leaving">
      <h1 class="rf-title font-display">Quitter l’accueil simple ?</h1>
      <p class="rf-lead">Vos séances sont gardées.</p>
      <button class="rf-go rf-gap" type="button" @click="stay">Rester ici</button>
      <button
        class="rf-btn2"
        type="button"
        :disabled="saving"
        data-test="rf-off-yes"
        @click="setOn(false)"
      >
        Revenir à l’application complète
      </button>
    </template>

    <!-- L'accueil simple. -->
    <template v-else>
      <h1 class="rf-title font-display">Bonjour {{ name }}</h1>

      <section v-if="bravo" class="rf-card rf-bravo" data-test="rf-bravo" role="status">
        <q-icon name="emoji_events" size="56px" color="primary" aria-hidden="true" />
        <h2 class="rf-h">Bravo, c’est enregistré !</h2>
        <p class="rf-lead">Vous venez d’entraîner :</p>
        <ul class="rf-pills">
          <li v-for="g in bravo" :key="g">{{ g }}</li>
        </ul>
        <p class="rf-lead">
          {{ total }} {{ total > 1 ? 'séances' : 'séance' }} depuis le début<template v-if="weeks">
            · {{ weeks }} {{ weeks > 1 ? 'semaines réussies' : 'semaine réussie' }}</template
          >.
        </p>
      </section>
      <p v-else-if="total" class="rf-note" data-test="rf-total">
        Depuis le début : {{ total }} {{ total > 1 ? 'séances' : 'séance'
        }}<template v-if="weeks"
          >, {{ weeks }} {{ weeks > 1 ? 'semaines réussies' : 'semaine réussie' }}</template
        >.
      </p>

      <section v-if="saved" class="rf-card" data-test="rf-resume">
        <h2 class="rf-h">Votre séance n’est pas finie</h2>
        <button class="rf-go" type="button" data-test="rf-resume-yes" @click="resume">
          Reprendre ma séance
        </button>
        <button class="rf-btn2 rf-gap" type="button" @click="forget">L’abandonner</button>
      </section>

      <section class="rf-card">
        <h2 class="rf-h">{{ weekTitle }}</h2>
        <div class="rf-week" data-test="rf-week">
          <div v-for="i in WEEK_GOAL" :key="i" class="rf-slot" :class="{ on: i <= done }">
            <q-icon :name="i <= done ? 'check_circle' : 'radio_button_unchecked'" size="34px" />
            <span>{{ i === 1 ? '1re' : i + 'e' }} {{ i <= done ? 'faite' : 'à faire' }}</span>
          </div>
        </div>
      </section>

      <section class="rf-card">
        <h2 class="rf-h">Où êtes-vous ?</h2>
        <p class="rf-note rf-places-help">
          Mêmes mouvements. Maison : chaise, table, sacs. Jardin : banc, muret, seaux.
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
            <q-icon :name="p.icon" size="34px" aria-hidden="true" />
            {{ p.label }}
          </button>
        </div>
        <p v-if="rest" class="rf-lead">
          {{
            rest === 'today'
              ? 'Séance du jour faite. Reposez-vous.'
              : 'Séance faite hier : mieux vaut attendre demain.'
          }}
        </p>
        <button
          :class="rest ? 'rf-btn2' : 'rf-go'"
          type="button"
          data-test="rf-start"
          @click="start"
        >
          {{ rest ? 'Faire une séance quand même' : 'Commencer ma séance' }}
        </button>
        <p class="rf-note">
          Deux séances différentes, en alternance. La prochaine :
          {{ STAY_STRONG_SESSIONS[next].moves.length }} exercices, environ 20 minutes.
        </p>
        <button
          class="rf-btn2"
          type="button"
          :aria-expanded="listOpen"
          @click="listOpen = !listOpen"
        >
          {{ listOpen ? 'Cacher les exercices' : 'Voir les exercices et le matériel' }}
        </button>
        <template v-if="listOpen">
          <ol class="rf-list">
            <li v-for="m in STAY_STRONG_SESSIONS[next].moves" :key="m.key">
              {{ m.steps[place][stepFor(logs, m.key)] }}
              <span class="rf-goal">{{ STAY_STRONG_GUIDE[m.key]!.goal }}</span>
            </li>
          </ol>
          <p class="rf-lead"><b>Préparez :</b> {{ needs }}.</p>
          <p v-if="place === 'maison'" class="rf-note">{{ LOAD_TIP }}</p>
        </template>
        <p class="rf-safety">{{ SAFETY }} {{ EMERGENCY }}</p>
      </section>

      <section class="rf-card">
        <h2 class="rf-h">Le rappel du jour</h2>
        <p class="rf-lead">{{ tip }}</p>
      </section>

      <button class="rf-btn2" type="button" :aria-expanded="whyOpen" @click="whyOpen = !whyOpen">
        Pourquoi ces exercices ? {{ whyOpen ? '▾' : '▸' }}
      </button>
      <section v-if="whyOpen" class="rf-card">
        <p v-for="t in WHY" :key="t" class="rf-lead">{{ t }}</p>
        <button
          class="rf-btn2"
          type="button"
          :aria-expanded="sourcesOpen"
          @click="sourcesOpen = !sourcesOpen"
        >
          Voir les sources (souvent en anglais)
        </button>
        <template v-if="sourcesOpen">
          <a
            v-for="src in SOURCES"
            :key="src.url"
            class="rf-source"
            :href="src.url"
            target="_blank"
            rel="noopener"
            >{{ src.label }}</a
          >
        </template>
      </section>

      <button class="rf-btn2 rf-leave" type="button" data-test="rf-off" @click="goLeave">
        Revenir à l’application complète
      </button>
    </template>
  </component>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useQuasar } from 'quasar';
import {
  STAY_STRONG_SESSIONS,
  WHY,
  LOAD_TIP,
  SOURCES,
  type Move,
  type Place,
  type SessionKey,
} from '@/data/stayStrong';
import { STAY_STRONG_GUIDE, gestureFor } from '@/data/stayStrongGuide';
import { RESUME_PREFIX, packRun, unpackRun, type SavedRun } from '@/lib/stayStrongResume';
import StayStrongFigure from '@/components/StayStrongFigure.vue';
import {
  WEEK_GOAL,
  bothSides,
  buildLog,
  holdPlan,
  nextChange,
  nextDayName,
  restNeeded,
  timerAt,
  type TimerPart,
  dose,
  doneLogs,
  weeksWon,
  isStayStrong,
  lastMove,
  upOffers,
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

const EMERGENCY =
  'Douleur dans la poitrine, malaise ou essoufflement inhabituel : arrêtez tout et appelez le 15.';
const SAFETY =
  'En cas de problème de cœur, d’équilibre ou de prothèse, demandez d’abord l’avis de votre médecin. Arrêtez si ça fait mal.';
const PLACES: { id: Place; label: string; icon: string }[] = [
  { id: 'maison', label: 'Maison', icon: 'home' },
  { id: 'jardin', label: 'Jardin', icon: 'yard' },
];
const FEELS: { id: Feel; label: string; help: string }[] = [
  { id: 'facile', label: 'Facile', help: 'J’aurais pu en faire beaucoup plus' },
  { id: 'bien', label: 'Bien', help: 'Un peu dur à la fin, c’est parfait' },
  { id: 'dur', label: 'Trop dur', help: 'La prochaine fois, ce sera plus doux' },
];
const GAINS = [
  { icon: 'shopping_bag', label: 'Porter les courses et les seaux' },
  { icon: 'stairs', label: 'Monter les escaliers' },
  { icon: 'yard', label: 'Jardiner avec plus d’aisance' },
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
/** Les deux volets de l'exercice en cours : refermés à chaque nouvel exercice. */
const moveWhy = ref(false);
const moveOther = ref(false);
const sourcesOpen = ref(false);
const listOpen = ref(false);
const leaving = ref(false);
const phase = ref<'work' | 'rest' | 'rate' | 'pain' | 'stop'>('work');
const set = ref(1);
const rest = computed(() => restNeeded(logs.value, new Date()));
const total = computed(() => doneLogs(logs.value).length);
const weeks = computed(() => weeksWon(logs.value));
/** Ce qu'on vient d'entraîner, affiché jusqu'à la séance suivante. */
const bravo = ref<string[] | null>(null);
/** « Revoir comment faire » : replié dès la deuxième série. */
const again = ref(false);
/** On s'arrête au milieu d'un mouvement : on demande le ressenti, puis on termine. */
let stopping = false;
const needs = computed(() =>
  [...new Set(STAY_STRONG_SESSIONS[next.value].moves.map((m) => m.need[place.value]))].join(' · '),
);
/** Les mouvements vraiment faits (une douleur seule n'en est pas un). */
const rated = computed(() => (run.value?.results ?? []).filter((r) => r.feel));
const offers = computed(() => upOffers(run.value?.results ?? [], logs.value));
const changes = computed(() =>
  (run.value?.results ?? []).flatMap((r) => {
    const c = nextChange(r);
    if (!c || c.up) return [];
    const gesture = gestureFor(r.move.key, place.value, c.step);
    return [
      {
        ...c,
        text: c.easy ? 'La prochaine fois, au plus doux :' : 'La prochaine fois, plus doux :',
        label: c.easy
          ? (gesture.easier ?? STAY_STRONG_GUIDE[r.move.key]!.easier)
          : r.move.steps[place.value][c.step]!,
      },
    ];
  }),
);
const weekTitle = computed(() => {
  const n = WEEK_GOAL - done.value;
  if (n <= 0) return 'Bravo, semaine réussie';
  return done.value ? `Encore ${n} séance cette semaine` : `Cette semaine : ${n} séances à faire`;
});
const saving = ref(false);
const error = ref('');

interface Run {
  session: SessionKey;
  moves: readonly Move[];
  index: number;
  results: MoveResult[];
  start: Date;
  /** Fixé au départ : un nouvel essai d'enregistrement ne crée pas un second bilan. */
  id: string;
}
const run = ref<Run | null>(null);

const current = computed(() => {
  const r = run.value;
  const move = r?.moves[r.index];
  if (!move) return null;
  const step = stepFor(logs.value, move.key);
  const d = dose(move, logs.value);
  const label = move.steps[place.value][step]!;
  const gesture = gestureFor(move.key, place.value, step);
  const guide = STAY_STRONG_GUIDE[move.key]!;
  const last = lastMove(logs.value, move.key);
  return {
    move,
    step,
    label,
    hurt: !!last?.pain,
    hard: !last?.pain && last?.feel === 'dur',
    easier: gesture.easier ?? guide.easier,
    note: guide.notes?.[`${place.value}-${step}`],
    amount: move.unit === 'sec' ? '30' : '8 à 12',
    unit: move.unit === 'sec' ? 'secondes' : 'mouvements',
    sets: d.sets,
    side: bothSides(move, label),
    guide,
    gesture,
    others: STAY_STRONG_GUIDE[move.key]!.others[place.value][step]!,
  };
});

// ── Reprendre une séance interrompue ──
const resumeKey = () => RESUME_PREFIX + (auth.user?.id ?? '');
const saved = ref<SavedRun | null>(null);
function reread() {
  saved.value = unpackRun(localStorage.getItem(resumeKey()), new Date());
  // Périmée ou illisible : elle ne reste pas sur le téléphone (elle peut noter une douleur).
  if (!saved.value) localStorage.removeItem(resumeKey());
}
reread();
watch(
  [run, set, () => run.value?.index, () => run.value?.results.length],
  () => {
    const r = run.value;
    if (!r) return;
    localStorage.setItem(resumeKey(), packRun({ ...r, set: set.value }));
  },
  { deep: false },
);
function forget() {
  localStorage.removeItem(resumeKey());
  saved.value = null;
}
function drop() {
  run.value = null;
  forget();
}
async function resume() {
  const s = saved.value;
  if (!s) return;
  saved.value = null;
  error.value = '';
  bravo.value = null;
  set.value = s.set;
  run.value = { ...s, moves: STAY_STRONG_SESSIONS[s.session].moves };
  await show('work');
}

// Un nouvel exercice repart volets fermés : on ne lit pas le « pourquoi » du précédent.
watch(
  () => current.value?.move.key,
  () => {
    moveWhy.value = false;
    moveOther.value = false;
    again.value = false;
  },
);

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
  stopping = false;
  bravo.value = null;
  saved.value = null;
  error.value = '';
  set.value = 1;
  void show('work');
  run.value = {
    session,
    moves: STAY_STRONG_SESSIONS[session].moves,
    index: 0,
    results: [],
    start: new Date(),
    id: crypto.randomUUID(),
  };
}
// Le minuteur : repos entre les séries et tenues de 30 secondes. Il sonne et vibre à chaque
// changement, et garde l'écran allumé quand le navigateur le permet.
const clock = ref<{ label: string; left: number } | null>(null);
let timer: ReturnType<typeof setInterval> | undefined;
let audio: AudioContext | undefined;
let lock: { release(): Promise<void> } | undefined;

function beep() {
  navigator.vibrate?.(300);
  if (!audio) return;
  const osc = audio.createOscillator();
  osc.frequency.value = 880;
  osc.connect(audio.destination);
  osc.start();
  osc.stop(audio.currentTime + 0.35);
}
function stopTimer() {
  clearInterval(timer);
  clock.value = null;
  void lock?.release().catch(() => undefined);
  lock = undefined;
}
function runTimer(plan: readonly TimerPart[]) {
  stopTimer();
  // Créé pendant le toucher : sinon le navigateur refuse le son.
  if (typeof AudioContext !== 'undefined') audio ??= new AudioContext();
  const wake = (navigator as { wakeLock?: { request(t: string): Promise<typeof lock> } }).wakeLock;
  void wake
    ?.request('screen')
    .then((l) => (lock = l))
    .catch(() => undefined);
  const started = Date.now();
  let index = 0;
  const tick = () => {
    const at = timerAt(plan, (Date.now() - started) / 1000);
    if (!at) {
      clearInterval(timer);
      beep();
      clock.value = { label: 'C’est fini !', left: 0 };
      return;
    }
    if (at.index !== index) beep();
    index = at.index;
    clock.value = { label: plan[index]!.label, left: at.left };
  };
  tick();
  timer = setInterval(tick, 250);
}
function startHold() {
  runTimer(holdPlan(!!current.value?.side));
}
onBeforeUnmount(stopTimer);

/** Quand l'écran a changé pour la dernière fois. */
let shownAt = 0;
const TAP_GRACE_MS = 500;
function guard(e: Event) {
  if (performance.now() - shownAt < TAP_GRACE_MS) e.stopPropagation();
}

/** Écran suivant : le texte est grand, on repart toujours du haut. */
async function toTop() {
  shownAt = performance.now();
  await nextTick();
  window.scrollTo(0, 0);
}
async function show(to: typeof phase.value) {
  stopTimer();
  phase.value = to;
  await toTop();
}
const goStop = () => show('stop');
const goPain = () => show('pain');
/** La douleur est retenue, avec ou sans série faite. */
async function passPain() {
  const r = run.value;
  const c = current.value;
  if (!r || !c) return;
  r.results = r.results.filter((x) => x.move.key !== c.move.key);
  r.results.push({ move: c.move, step: c.step, pain: true });
  await answer(null);
}
function toWork() {
  // Revenir à l'exercice annule « Enregistrer et arrêter ».
  stopping = false;
  return show('work');
}
async function stay() {
  leaving.value = false;
  await toTop();
}
async function goLeave() {
  leaving.value = true;
  await toTop();
}
async function setDone() {
  const c = current.value;
  if (!c) return;
  if (set.value >= c.sets) return show('rate');
  set.value++;
  await show('rest');
  runTimer([{ label: 'Repos', sec: 60 }]);
}
async function answer(feel: Feel | null) {
  const r = run.value;
  const c = current.value;
  if (!r || !c) return;
  shownAt = performance.now();
  if (feel)
    r.results.push({
      move: c.move,
      step: c.step,
      feel,
      ...(stopping ? { sets: set.value - 1 } : {}),
    });
  r.index = stopping ? r.moves.length : r.index + 1;
  stopping = false;
  set.value = 1;
  await show('work');
}
async function back() {
  const r = run.value;
  if (!r || !r.index) return;
  r.index--;
  r.results = r.results.filter((x) => x.move.key !== r.moves[r.index]!.key);
  set.value = 1;
  await show('work');
}
async function finishEarly() {
  if (!run.value) return;
  // Des séries faites sur le mouvement en cours : elles comptent, il faut juste le ressenti.
  if (set.value > 1) {
    stopping = true;
    await show('rate');
    return;
  }
  run.value.index = run.value.moves.length;
  await show('work');
}
async function saveRun() {
  const r = run.value;
  const userId = auth.user?.id;
  if (!r || !userId) return;
  if (!r.results.length) {
    drop();
    await toTop();
    return;
  }
  saving.value = true;
  error.value = '';
  try {
    const log = buildLog(r.session, r.results, logs.value, r.start, new Date(), place.value, r.id);
    try {
      await logsStore.insert(userId, log);
    } catch (e) {
      // Déjà enregistré au premier essai, dont la réponse s'est perdue.
      if ((e as { code?: string }).code !== '23505') throw e;
      await logsStore.fetchAll(true);
    }
    bravo.value = log.exercises.length
      ? [...new Set(rated.value.map((x) => STAY_STRONG_GUIDE[x.move.key]!.gain))]
      : null;
    drop();
    await toTop();
  } catch {
    error.value = 'La séance n’est pas enregistrée. Vérifiez la connexion, puis réessayez.';
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped lang="scss">
.rf-page {
  --rf-soft: color-mix(in srgb, var(--text) 82%, var(--surface));
  --rf-edge: color-mix(in srgb, var(--text) 45%, var(--surface));
  padding: 16px;
  font-size: 20px;
  line-height: 1.45;
}
.rf-page.embedded {
  min-height: 0;
}
.rf-title {
  font-size: 34px;
  font-weight: 600;
  letter-spacing: 0;
  line-height: 1.15;
  margin: 0 0 16px;
}
.rf-h {
  font-size: 23px;
  font-weight: 700;
  letter-spacing: 0;
  line-height: 1.25;
  margin: 0 0 12px;
}
.rf-lead {
  margin: 0 0 14px;
}
.rf-note {
  font-size: 18px;
  color: var(--rf-soft);
  margin: 12px 0;
}
.rf-safety {
  font-size: 18px;
  border: 2px solid var(--rf-edge);
  border-radius: 14px;
  padding: 12px;
  margin: 14px 0 0;
}
.rf-card {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 18px;
  padding: 16px;
  margin-bottom: 16px;
}
.rf-gains,
.rf-recap {
  list-style: none;
  padding: 0;
  margin: 0 0 18px;
  li {
    background: var(--surface);
    border-radius: 14px;
    padding: 14px;
    margin-bottom: 10px;
  }
}
.rf-gains li {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 72px;
}
.rf-week,
.rf-places {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.rf-slot,
.rf-place {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 92px;
  border-radius: 14px;
  font-weight: 700;
}
.rf-slot {
  border: 2px dashed var(--rf-edge);
  &.on {
    border: 2px solid var(--d1);
    background: color-mix(in srgb, var(--d1) 16%, transparent);
  }
}
.rf-places {
  margin-bottom: 14px;
}
.rf-place {
  border: 3px solid var(--rf-edge);
  background: var(--bg);
  color: var(--text);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
  &.on {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 14%, var(--bg));
  }
}
.rf-go,
.rf-btn2 {
  width: 100%;
  border-radius: 16px;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
  &:disabled {
    opacity: 0.6;
  }
}
.rf-go {
  min-height: 76px;
  border: 0;
  background: var(--accent);
  color: var(--accent-ink);
  font-size: 23px;
}
.rf-btn2 {
  display: block;
  min-height: 64px;
  border: 2px solid var(--rf-edge);
  background: var(--surface);
  color: var(--text);
  margin-bottom: 12px;
}
.rf-stop {
  margin-top: 32px;
}
.rf-leave {
  margin-top: 32px;
}
.rf-feel {
  --rf-c: var(--accent);
  display: flex;
  flex-direction: column;
  justify-content: center;
  width: 100%;
  min-height: 104px;
  padding: 12px 16px;
  margin-bottom: 14px;
  border: 3px solid var(--rf-c);
  border-radius: 16px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  b {
    font-size: 26px;
  }
  span {
    font-size: 18px;
    color: var(--rf-soft);
  }
  &.f-facile {
    --rf-c: var(--d1);
  }
  &.f-dur {
    --rf-c: var(--d3);
  }
}
.rf-step {
  font-size: 18px;
  color: var(--rf-soft);
}
.rf-segs {
  display: flex;
  gap: 6px;
  margin: 8px 0 14px;
  span {
    flex: 1;
    height: 10px;
    border-radius: 5px;
    background: var(--surface-3);
    &.on {
      background: var(--accent);
    }
  }
}
.rf-list {
  padding-left: 24px;
  li {
    margin-bottom: 8px;
  }
}
.rf-source {
  display: flex;
  align-items: center;
  min-height: 56px;
  font-size: 18px;
  color: var(--accent);
}
.rf-set {
  font-size: 26px;
  font-weight: 700;
  margin: 0 0 8px;
}
.rf-amount {
  margin: 0 0 12px;
  font-size: 22px;
  b {
    font: 700 46px var(--font-display);
    color: var(--accent);
  }
}
.rf-works {
  margin: 0 0 12px;
}
.rf-panel {
  background: var(--surface);
  border: 2px solid var(--rf-edge);
  border-radius: 14px;
  padding: 14px;
  margin: 0 0 14px;
  ul {
    padding-left: 22px;
  }
  p:last-child {
    margin-bottom: 0;
  }
}
.rf-goal {
  display: block;
  font-size: 18px;
  color: var(--rf-soft);
}
/* « J'ai fini » reste sous le pouce, quelle que soit la longueur des consignes. */
.rf-bar {
  position: sticky;
  bottom: 0;
  z-index: 2;
  padding: 10px 0;
  margin: 12px 0;
  background: var(--bg);
}
.rf-bravo {
  text-align: center;
  border: 2px solid var(--accent);
}
.rf-pills {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  list-style: none;
  padding: 0;
  margin: 0 0 14px;
  li {
    border: 2px solid var(--rf-edge);
    border-radius: 999px;
    padding: 6px 14px;
    font-size: 18px;
  }
}
.rf-how {
  padding-left: 0;
  list-style: decimal inside;
  margin: 0 0 14px;
  li {
    background: var(--surface);
    border-radius: 14px;
    padding: 12px 14px;
    margin-bottom: 8px;
  }
}
.rf-count,
.rf-timer b {
  display: block;
  text-align: center;
  font: 700 88px var(--font-display);
  line-height: 1.1;
  color: var(--accent);
  margin: 0 0 16px;
}
.rf-timer {
  text-align: center;
  font-size: 24px;
  font-weight: 700;
  span {
    display: block;
  }
}
.rf-gap {
  margin: 8px 0 14px;
}
.rf-before {
  margin: 0 0 16px;
}
.rf-joint {
  margin: 0 0 14px;
  .rf-btn2 {
    margin: 10px 0 0;
  }
}
.rf-pain {
  border-color: var(--d4);
}
.rf-recap li {
  display: flex;
  align-items: center;
  gap: 10px;
}
</style>
