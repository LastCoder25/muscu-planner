<template>
  <q-page class="bilan-page">
    <header class="top">
      <button class="iconbtn" aria-label="Accueil" @click="goHome">‹</button>
      <div class="top-mid">
        <div class="top-title font-display">Bilan</div>
        <div class="top-sub" v-if="log">
          {{ log.name }}<template v-if="log.duration_min"> · {{ log.duration_min }} min</template>
        </div>
      </div>
    </header>

    <div v-if="loading" class="column flex-center" style="min-height: 50vh">
      <q-spinner color="primary" size="32px" />
    </div>

    <template v-else-if="log">
      <div class="scroll">
        <!-- Récap -->
        <div class="recap">
          <!-- Sans charge (poids du corps), « 0 kg » ne dit rien. -->
          <div v-if="totalVolume" class="recap-item">
            <span class="rv font-display">{{ totalVolume }}</span
            ><span class="rl">kg volume</span>
            <span v-if="recapDelta" class="rd" :class="recapDelta.volume.tone">{{
              recapDelta.volume.text
            }}</span>
          </div>
          <div class="recap-item">
            <span class="rv font-display">{{ log.duration_min ?? '–' }}</span
            ><span class="rl">minutes</span>
            <span v-if="recapDelta" class="rd" :class="recapDelta.minutes.tone">{{
              recapDelta.minutes.text
            }}</span>
          </div>
          <div class="recap-item">
            <span class="rv font-display">{{ log.global_difficulty ?? '–' }}</span
            ><span class="rl">note /4</span>
            <!-- ⚠️ PAS de delta ici : une note d'effort est SUBJECTIVE, et « +1 » ne se lit
                 ni comme un gain ni comme une perte. Le delta de séries, lui, irait encore
                 moins bien sous une note — deux grandeurs sans rapport. Il vit ci-dessous. -->
          </div>
        </div>
        <!-- Sans référence, « 4 200 kg » ne dit rien : est-ce bien ou pas ? -->
        <div v-if="compare?.prev" class="recap-ref">
          vs la même séance, il y a {{ compare.prev.daysSince }} j
          <template v-if="recapDelta"
            >· <span :class="recapDelta.sets.tone">{{ recapDelta.sets.text }}</span></template
          >
        </div>
        <div v-if="log.global_comment" class="global-comment">« {{ log.global_comment }} »</div>

        <!-- Records de force battus (1RM estimé) -->
        <div v-if="prs.length" class="pr-banner">
          <div class="pr-title font-display">
            🏆 {{ prs.length }} record{{ prs.length > 1 ? 's' : '' }} battu{{
              prs.length > 1 ? 's' : ''
            }}
            !
          </div>
          <div v-for="p in prs" :key="p.id" class="pr-row">
            <span class="pr-name">{{ p.name }}</span>
            <span class="pr-val font-display"
              >{{ p.e1rm }} kg <small>+{{ p.gain }}</small></span
            >
          </div>
        </div>

        <!-- Records de lest (tenues : planche, chaise) -->
        <div v-if="holdPrs.length" class="pr-banner" data-test="hold-prs">
          <div class="pr-title font-display">🏋️ Record de lest</div>
          <div v-for="p in holdPrs" :key="p.id" class="pr-row">
            <span class="pr-name">{{ p.name }}</span>
            <span class="pr-val font-display"
              >{{ holdSetLabel(p.load, p.secs) }}
              <small>{{ holdGainLabel(p.load - p.prevLoad) }}</small></span
            >
          </div>
        </div>

        <!-- Séries par groupe musculaire (prévu / réalisé) -->
        <template v-if="muscleVolume.length">
          <div class="sec-h">Séries par groupe</div>
          <div class="grp-card">
            <div v-for="g in muscleVolume" :key="g.muscle" class="grp-row">
              <span class="grp-name"
                ><span class="grp-dot" :style="{ background: muscleColor(g.muscle) }" />{{
                  g.muscle
                }}</span
              >
              <span class="grp-val"
                ><b>{{ g.done }}</b
                ><template v-if="g.planned"> / {{ g.planned }}</template> séries</span
              >
            </div>
          </div>
        </template>

        <!-- Prévu vs réalisé -->
        <div class="sec-h">Prévu vs réalisé</div>
        <div v-for="(ex, i) in log.exercises" :key="i" class="ex-card">
          <div class="ex-name">
            {{ ex.name }}
            <span v-if="ex.unilateral" class="uni-badge">par côté</span>
            <span v-if="ex.swapped_from" class="swap-badge">remplacé</span>
          </div>
          <div class="ex-planned">Prévu : {{ plannedLabel(ex.planned) }}</div>
          <div class="sets">
            <span v-for="(s, j) in ex.performed" :key="j" class="setpill">
              <template v-if="ex.planned.unit === 'time'">{{
                holdSetLabel(s.load_kg, s.reps)
              }}</template>
              <template v-else>{{ s.load_kg ? `${s.load_kg}×${s.reps}` : s.reps }}</template>
              <span class="dot" :class="'d' + s.difficulty" />
            </span>
          </div>
          <div v-if="bestE1RM(ex.performed) > 0 && !isTimeExercise(ex)" class="ex-e1rm">
            Max estimé : <b>{{ bestE1RM(ex.performed) }} kg</b>
          </div>
          <!-- Ce que cet exercice valait la dernière fois. ⚠️ Distinct des records : passer
               de 60 à 62,5 kg sans battre son record de l'an dernier ne s'affichait nulle
               part, alors que c'est exactement ce qu'on veut savoir en sortant de séance. -->
          <div v-for="(p, k) in prevOf(ex.id)" :key="k" class="ex-prev">
            <span class="exp-lbl">Il y a {{ p.daysSince }} j :</span>
            {{ p.load ? `${p.load} kg × ${p.reps}` : `${p.reps} répétitions` }}
            <span class="exp-d" :class="p.d.tone">{{ p.d.text }}</span>
          </div>
          <div v-if="ex.exercise_comment" class="ex-comment">« {{ ex.exercise_comment }} »</div>
        </div>

        <!-- Progression proposée (moteur) -->
        <template v-if="source && deltas.length && !readOnly">
          <div class="sec-h">Progression proposée</div>
          <div v-if="isDeloadNext" class="deload-note">
            🌙 Semaine de <b>décharge</b> planifiée : charges et volume allégés pour récupérer
            (supercompensation). La progression reprend ensuite.
          </div>
          <div class="prog-card">
            <div v-for="d in deltas" :key="d.id" class="prog-row">
              <span>{{ d.name }}</span>
              <span class="prog-delta" :class="d.cls">{{ d.label }}</span>
            </div>
          </div>
        </template>

        <!-- Chemin IA (repliable) -->
        <q-expansion-item
          v-model="iaOpen"
          icon="smart_toy"
          label="Coach IA (export / import)"
          class="ia-box"
        >
          <div class="q-pa-sm">
            <q-btn
              flat
              no-caps
              color="primary"
              icon="content_copy"
              label="Copier la requête pour ChatGPT"
              class="full-width"
              @click="copyCoach"
            />
            <pre class="coach-json">{{ coachJson }}</pre>
            <div class="ia-label">Coller ici la séance JSON renvoyée par l'IA :</div>
            <textarea
              v-model="importText"
              class="ia-field"
              aria-label="JSON séance"
              placeholder="{ ... }"
            />
            <q-btn
              flat
              no-caps
              color="primary"
              label="Valider le JSON"
              class="q-mt-xs"
              :disable="!importText.trim()"
              @click="tryImport"
            />
            <div v-if="imported" class="imported-ok">
              <q-icon name="check_circle" color="positive" /> « {{ imported.name }} » ({{
                imported.exercises.length
              }}
              exos)
              <q-btn
                dense
                no-caps
                color="primary"
                text-color="dark"
                label="Ajouter cette séance"
                class="q-mt-sm full-width"
                :loading="importing"
                @click="confirmImport"
              />
            </div>
          </div>
        </q-expansion-item>
      </div>

      <div class="cta-wrap">
        <button
          v-if="source && nextPlan && !readOnly"
          class="cta"
          :disabled="applying"
          @click="applyProgression"
        >
          <q-spinner v-if="applying" size="18px" class="q-mr-sm" />
          {{ applying ? 'Application…' : 'Appliquer la progression' }}
        </button>
        <button v-else class="cta ghost" @click="goHome">Retour</button>
      </div>
    </template>
  </q-page>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useQuasar, copyToClipboard } from 'quasar';
import type { Session, SessionLog, ExerciseTarget } from '@/lib/types';
import { planNextSession, verdictLabel, type NamedVerdict } from '@/lib/progression';
import {
  compareSession,
  deltaLabel,
  sessionTotals,
  type SessionCompare,
} from '@/lib/sessionCompare';

type Delta = ReturnType<typeof deltaLabel>;
import { buildCoachRequest, validateImportedSession } from '@/lib/coach';
import { bestE1RM, detectLiftPRs, type LiftPR } from '@/lib/estimates';
import {
  detectHoldPRs,
  holdGainLabel,
  holdSetLabel,
  isTimeExercise,
  type HoldPR,
} from '@/lib/loadedHold';
import { setsByMuscleFromLog, muscleColor, isMuscuLog } from '@/lib/volume';
import { useAuthStore } from '@/stores/auth';
import { useProfileStore } from '@/stores/profile';
import { useSessionsStore } from '@/stores/sessions';
import { useLogsStore } from '@/stores/logs';
import { useGameFx } from '@/composables/useGameFx';

const route = useRoute();
const router = useRouter();
const $q = useQuasar();
const auth = useAuthStore();
const profileStore = useProfileStore();
const sessionsStore = useSessionsStore();
const logs = useLogsStore();
const gameFx = useGameFx();

const readOnly = computed(() => !!route.query.h);
const loading = ref(true);
const log = ref<SessionLog | null>(null);
const source = ref<Session | null>(null);
const nextPlan = ref<Session | null>(null);
const verdicts = ref<NamedVerdict[]>([]);
const compare = ref<SessionCompare | null>(null);
/** Les trois deltas du récap, prêts à peindre — null s'il n'y a pas de séance comparable.
 *  ⚠️ Un `computed`, pas une fonction appelée depuis le template : chacun des trois était
 *  invoqué TROIS fois (le `v-if`, la classe, le texte), donc neuf appels et six assertions
 *  `!` pour trois valeurs. Les assertions sont le symptôme : le template ne peut pas
 *  affiner le type d'un appel de fonction, donc il faut lui jurer ce qu'il vient de
 *  tester. En le calculant ici, il n'y a plus rien à jurer. */
const recapDelta = computed(() => {
  const c = compare.value;
  if (!c?.prev) return null;
  return {
    volume: deltaLabel(c.totals.volume, c.prev.volume, 'kg'),
    minutes: deltaLabel(c.totals.minutes, c.prev.minutes, 'min'),
    sets: deltaLabel(c.totals.sets, c.prev.sets, 'séries'),
  };
});

/** Ce que chaque exercice valait la dernière fois, prêt à peindre : un tableau de 0 ou 1
 *  élément par exercice. ⚠️ Le tableau plutôt qu'un objet nullable est délibéré : un
 *  `v-for` n'a rien à affiner, là où un `v-if` obligeait à répéter `lastTime(ex.id)!`
 *  cinq fois dans le même bloc. Les lignes sont construites UNE fois et gardées stables,
 *  sinon chaque rendu en recréerait de neuves et Vue re-patcherait le bloc pour rien. */
const AUCUN: never[] = [];
const prevRows = computed(() => {
  const m = new Map<string, { daysSince: number; load: number; reps: number; d: Delta }[]>();
  for (const e of compare.value?.exercises ?? []) {
    m.set(e.id, [
      {
        daysSince: e.daysSince,
        load: e.prevLoad,
        reps: e.prevReps,
        d: deltaLabel(e.e1rm, e.prevE1rm, 'kg'),
      },
    ]);
  }
  return m;
});
function prevOf(id: string) {
  return prevRows.value.get(id) ?? AUCUN;
}
const history = ref<SessionLog[]>([]);
const prs = ref<LiftPR[]>([]);
/** Records de LEST sur une tenue (planche, chaise) : leur propre indicateur, pas un 1RM. */
const holdPrs = ref<HoldPR[]>([]);
const applying = ref(false);

const iaOpen = ref(false);
const importText = ref('');
const imported = ref<Session | null>(null);
const importing = ref(false);

const muscleVolume = computed(() => (log.value ? setsByMuscleFromLog(log.value) : []));

/** Tonnage de la séance. ⚠️ `sessionTotals`, pas un second `reduce` : le MÊME chiffre était
 *  calculé deux fois sur CET écran — celui-ci, non arrondi, pour l'affichage, et celui de
 *  `compare.totals.volume`, arrondi, pour le delta juste en dessous. Deux formules pour une
 *  quantité finissent toujours par se contredire, et elles avaient déjà commencé. */
const totalVolume = computed(() => (log.value ? sessionTotals(log.value).volume : 0));

function plannedLabel(t: Partial<ExerciseTarget>): string {
  const range = `${t.sets ?? '?'} × ${t.reps_min ?? '?'}–${t.reps_max ?? '?'}`;
  if (t.unit === 'time') return t.added_kg ? `${range} s · +${t.added_kg} kg` : `${range} s`;
  if (t.load === 'bodyweight')
    return `${range} · ${t.added_kg ? '+' + t.added_kg + ' kg' : 'poids du corps'}`;
  return t.load_kg ? `${range} · ${t.load_kg} kg` : range;
}

// Ce que le moteur a décidé, ET POURQUOI. ⚠️ On ne RECONSTRUIT plus le delta en comparant
// l'avant et l'après : le moteur le savait déjà, il le DIT enfin. C'est ce qui fait
// apparaître les plateaux, jusqu'ici calculés pour baisser la charge puis jetés.
const deltas = computed(() =>
  verdicts.value.map((v) => {
    const l = verdictLabel(v.verdict, v.time);
    return { id: v.id, name: v.name, label: l.text, cls: l.tone };
  }),
);

// ⚠️ Lu sur le VERDICT, et non en cherchant « Décharge » dans le NOM de la séance :
// deviner une décision dans une chaîne de caractères, c'est la perdre au premier
// renommage — et le moteur, lui, n'a jamais eu de doute.
const isDeloadNext = computed(() =>
  verdicts.value.some((v) => v.verdict.kind === 'deload_planned'),
);

const coachJson = computed(() => {
  const profile = profileStore.profile;
  if (!profile) return '';
  const req = buildCoachRequest(profile, history.value, source.value ?? undefined);
  return JSON.stringify(req, null, 2);
});

async function copyCoach() {
  try {
    await copyToClipboard(coachJson.value);
    $q.notify({ type: 'positive', message: 'Requête copiée — colle-la dans ChatGPT.' });
  } catch {
    $q.notify({ type: 'negative', message: 'Copie impossible.' });
  }
}

function tryImport() {
  try {
    imported.value = validateImportedSession(importText.value);
    $q.notify({ type: 'positive', message: 'Séance valide.' });
  } catch (e) {
    imported.value = null;
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : 'JSON invalide.' });
  }
}

async function confirmImport() {
  const userId = auth.user?.id;
  if (!userId || !imported.value) return;
  importing.value = true;
  try {
    await sessionsStore.insert(userId, imported.value);
    $q.notify({ type: 'positive', message: 'Séance ajoutée.' });
    await router.push('/');
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : 'Échec.' });
  } finally {
    importing.value = false;
  }
}

async function applyProgression() {
  if (!source.value || !nextPlan.value) return;
  applying.value = true;
  try {
    const updated: Session = {
      ...source.value,
      exercises: nextPlan.value.exercises,
      source: 'engine',
    };
    await sessionsStore.updatePlan(updated);
    $q.notify({ type: 'positive', message: 'Progression appliquée 💪 tes charges sont à jour.' });
    await router.push('/');
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : 'Échec.' });
  } finally {
    applying.value = false;
  }
}

async function goHome() {
  await router.push('/');
}

onMounted(async () => {
  const id = String(route.params.id);
  try {
    log.value = await logs.fetchById(id);
    if (!log.value) {
      $q.notify({ type: 'negative', message: 'Bilan introuvable.' });
      await router.push('/');
      return;
    }
    const cfg = profileStore.levelConfig;
    iaOpen.value = cfg?.program_mode === 'free';
    history.value = await logs.fetchHistory(cfg?.coach_history_depth ?? 1);

    // Historique COMPLET (rafraîchi pour inclure ce bilan tout juste enregistré) :
    // sert au moteur (plateau sur plusieurs séances + cadence de décharge) et aux
    // records de force. Sans risque : ne bloque pas le bilan en cas d'échec.
    let allRows: Awaited<ReturnType<typeof logs.fetchAll>> = [];
    try {
      allRows = await logs.fetchAll(true);
    } catch {
      /* réseau : on continue sans historique complet */
    }
    const engineHistory = allRows.map((r) => r.payload);
    // Décharge planifiée ~toutes les 5,5 semaines, cadencée sur la fréquence du profil.
    const muscuCount = allRows.filter((r) => isMuscuLog(r.payload) && r.payload.session_id).length;
    const spw = profileStore.profile?.availability?.sessions_per_week ?? 3;
    const deloadEvery = Math.max(8, Math.min(24, Math.round(spw * 5.5)));

    const sid = log.value.session_id;
    if (sid) {
      if (sessionsStore.list.length === 0) await sessionsStore.fetchMine();
      source.value = sessionsStore.list.find((s) => s.id === sid)?.payload ?? null;
      if (source.value && cfg) {
        const p = planNextSession(
          source.value,
          log.value,
          cfg,
          engineHistory.length ? engineHistory : history.value,
          { muscuSessionCount: muscuCount, deloadEvery },
        );
        nextPlan.value = p.session;
        verdicts.value = p.verdicts;
      }
    }

    // « Et par rapport à la dernière fois ? » ⚠️ Vaut AUSSI en revue d'historique, contrairement
    // aux records : la comparaison ne regarde que ce qui PRÉCÈDE la séance affichée, donc
    // relire un vieux bilan montre ce qu'il valait À L'ÉPOQUE, ce qui est exactement juste.
    const moi = allRows.find((r) => r.payload?.id === log.value!.id);
    if (moi && log.value) {
      compare.value = compareSession(
        { performedAt: moi.performed_at, log: log.value },
        allRows.map((r) => ({ performedAt: r.performed_at, log: r.payload })),
      );
    }

    // Records de force (1RM estimé) — uniquement à la sortie d'une VRAIE séance
    // (pas en revue d'historique) pour ne pas comparer contre des bilans postérieurs.
    if (!readOnly.value && log.value) {
      const priors = allRows.filter((r) => r.payload?.id !== log.value!.id).map((r) => r.payload);
      prs.value = detectLiftPRs(log.value, priors);
      holdPrs.value = detectHoldPRs(log.value, priors);
      if (prs.value.length) {
        const top = prs.value[0]!;
        // Célébration centrale (gros moment de motivation) + le bandeau reste en détail.
        gameFx.celebrate({
          kind: 'generic',
          emoji: '🏆',
          title:
            prs.value.length > 1
              ? `${prs.value.length} records de force !`
              : 'Nouveau record de force !',
          subtitle: `${top.name} · ${top.e1rm} kg (+${top.gain})`,
          rarity: 'legendary',
        });
      }
    }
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
.bilan-page {
  background: var(--bg);
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}
.top {
  padding: 14px 16px 12px;
  display: flex;
  align-items: center;
  gap: 12px;
  border-bottom: 1px solid var(--line-soft);
}
.iconbtn {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text);
  font-size: 18px;
  display: grid;
  place-items: center;
  cursor: pointer;
  flex: none;
}
.top-mid {
  flex: 1;
  min-width: 0;
}
.top-title {
  font-weight: 600;
  font-size: 18px;
  text-transform: uppercase;
}
.top-sub {
  font-size: 11.5px;
  color: var(--dim);
  margin-top: 2px;
}

.scroll {
  flex: 1;
  overflow-y: auto;
  padding: 14px 16px 120px;
}
.recap {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: 10px;
}
.recap-item {
  background: var(--surface);
  border: 1px solid var(--line-soft);
  border-radius: 14px;
  padding: 14px;
  text-align: center;
}
.rv {
  display: block;
  font-size: 26px;
  font-weight: 600;
  color: var(--accent);
}
.rl {
  font-size: 11px;
  color: var(--dim);
}
/* Le delta vit SOUS le libellé, en petit : c'est la référence du chiffre, pas le chiffre.
   Vert / rouge / neutre — et le neutre reste gris, « = » n'est ni un gain ni une perte. */
.rd {
  display: block;
  margin-top: 4px;
  font-size: 11px;
  font-weight: 600;
}
.rd.up {
  color: var(--d1);
}
.rd.down {
  color: var(--d4);
}
.rd.same {
  color: var(--dim-2);
}
.recap-ref {
  margin-top: 6px;
  text-align: center;
  font-size: 11px;
  color: var(--dim-2);
  .up {
    color: var(--d1);
  }
  .down {
    color: var(--d4);
  }
  .same {
    color: var(--dim-2);
  }
}
.ex-prev {
  margin-top: 4px;
  font-size: 12px;
  color: var(--text);
}
.exp-lbl {
  color: var(--dim);
}
.exp-d {
  margin-left: 6px;
  font-weight: 600;
}
.exp-d.up {
  color: var(--d1);
}
.exp-d.down {
  color: var(--d4);
}
.exp-d.same {
  color: var(--dim-2);
}
.global-comment {
  color: var(--dim);
  font-style: italic;
  margin-top: 12px;
  font-size: 14px;
}

/* Records de force battus : bandeau accent. */
.pr-banner {
  margin-top: 14px;
  padding: 12px 14px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--accent) 14%, var(--surface));
  border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
}
.pr-title {
  color: var(--accent);
  font-size: 15px;
  font-weight: 700;
  margin-bottom: 6px;
}
.pr-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  padding: 3px 0;
}
.pr-name {
  color: var(--text);
  font-size: 14px;
}
.pr-val {
  color: var(--text);
  font-size: 15px;
  white-space: nowrap;
  small {
    color: var(--d1);
    font-size: 12px;
    margin-left: 2px;
  }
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
.deload-note {
  background: color-mix(in srgb, var(--d2) 15%, var(--surface));
  border: 1px solid color-mix(in srgb, var(--d2) 40%, transparent);
  border-radius: 12px;
  padding: 10px 12px;
  font-size: 13px;
  color: var(--text);
  margin-bottom: 10px;
  b {
    color: var(--d2);
  }
}
.ex-card {
  background: var(--surface);
  border: 1px solid var(--line-soft);
  border-radius: 14px;
  padding: 14px;
  margin-bottom: 10px;
}
.ex-name {
  font-weight: 600;
  font-size: 16px;
  color: var(--text);
}
.swap-badge {
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  color: var(--accent-ink);
  background: var(--accent);
  padding: 2px 7px;
  border-radius: 6px;
  margin-left: 8px;
}
.uni-badge {
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  color: var(--accent);
  border: 1px solid var(--accent);
  padding: 2px 7px;
  border-radius: 6px;
  margin-left: 8px;
}
.ex-planned {
  font-size: 12.5px;
  color: var(--dim);
  margin-top: 4px;
}
.sets {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 10px;
}
.setpill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-family: var(--font-display);
  font-size: 14px;
  color: var(--text);
  background: var(--surface-2);
  border: 1px solid var(--line-soft);
  padding: 5px 9px;
  border-radius: 8px;
}
.dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  display: inline-block;
}
.dot.d1 {
  background: var(--d1);
}
.dot.d2 {
  background: var(--d2);
}
.dot.d3 {
  background: var(--d3);
}
.dot.d4 {
  background: var(--d4);
}
.ex-e1rm {
  font-size: 12px;
  color: var(--dim);
  margin-top: 8px;
  b {
    color: var(--text);
  }
}
.ex-comment {
  font-size: 12.5px;
  color: var(--dim);
  font-style: italic;
  margin-top: 6px;
}

.grp-card {
  background: var(--surface);
  border: 1px solid var(--line-soft);
  border-radius: 14px;
  padding: 6px 14px;
}
.grp-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 0;
  border-bottom: 1px solid var(--line-soft);
  font-size: 14px;
  color: var(--text);
  &:last-child {
    border-bottom: none;
  }
}
.grp-name {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  text-transform: capitalize;
}
.grp-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
}
.grp-val {
  font-family: var(--font-display);
  color: var(--dim);
  b {
    color: var(--accent);
  }
}
.prog-card {
  background: var(--surface);
  border: 1px solid var(--line-soft);
  border-radius: 14px;
  padding: 6px 14px;
}
.prog-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 0;
  border-bottom: 1px solid var(--line-soft);
  font-size: 14px;
  color: var(--text);
  &:last-child {
    border-bottom: none;
  }
}
.prog-delta {
  font-family: var(--font-display);
  font-size: 14px;
}
.prog-delta.up {
  color: var(--d1);
}
.prog-delta.down {
  color: var(--d4);
}
.prog-delta.same {
  color: var(--dim-2);
}
/* Plateau : ORANGE, pas rouge. Le rouge dit « ça a raté » ; un plateau est un constat
   qui appelle une décision — et la décharge PROGRAMMÉE (`down`), elle, n'est même pas
   une mauvaise nouvelle. Trois choses différentes, trois teintes. */
.prog-delta.warn {
  color: var(--d3);
  font-size: 12.5px;
  text-align: right;
}

.ia-box {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 14px;
  margin-top: 16px;
}
.coach-json {
  background: var(--bg);
  border: 1px solid var(--line-soft);
  border-radius: 10px;
  padding: 10px;
  font-size: 10.5px;
  color: var(--dim);
  max-height: 160px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
}
.ia-label {
  font-size: 12px;
  color: var(--dim);
  margin: 10px 0 6px;
}
.ia-field {
  width: 100%;
  min-height: 80px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 10px;
  color: var(--text);
  font-family: monospace;
  font-size: 12px;
  resize: none;
  outline: none;
  &:focus {
    border-color: var(--accent);
  }
}
.imported-ok {
  color: var(--done);
  font-size: 13px;
  margin-top: 8px;
}

.cta-wrap {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  max-width: 600px;
  margin: 0 auto;
  padding: 16px 16px 26px;
  background: linear-gradient(180deg, #15120e00, var(--bg) 30%);
}
.cta {
  width: 100%;
  height: 58px;
  border: none;
  border-radius: 18px;
  background: var(--accent);
  color: var(--accent-ink);
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 18px;
  letter-spacing: 1px;
  text-transform: uppercase;
  cursor: pointer;
  box-shadow: 0 10px 30px -8px #ffd23f55;
  &:disabled {
    opacity: 0.5;
  }
}
.cta.ghost {
  background: var(--surface);
  color: var(--text);
  border: 1px solid var(--line);
  box-shadow: none;
}
</style>
