<template>
  <component :is="embedded ? 'div' : 'q-page'" class="fp-page" :class="{ embedded }">
    <header class="fp-head">
      <button class="fp-back" aria-label="Retour" @click="goBack">‹</button>
      <div class="fp-title font-display">{{ pseudo || 'Ami' }}</div>
      <span class="fp-ro" title="Tu ne peux rien modifier chez lui">👁 lecture seule</span>
    </header>

    <div v-if="loading" class="fp-empty"><q-spinner color="primary" size="28px" /></div>
    <div v-else-if="denied" class="fp-empty">
      Tu n'as pas (ou plus) accès à l'entraînement de cette personne.
    </div>

    <template v-else>
      <!-- Défi 360 en cours -->
      <section v-if="activeCombo" class="fp-sec">
        <div class="fp-sec-t">
          🎯 Défi 360 {{ comboProgressPct(activeCombo) >= 100 ? 'bouclé' : 'en cours' }}
        </div>
        <div class="fp-card">
          <div class="fp-c-top">
            <span class="fp-pct font-display">{{ fmtPct(comboProgressPct(activeCombo)) }} %</span>
            <span class="fp-c-dates"
              >📅 {{ dateRangeLabel(activeCombo.start_date, activeCombo.duration_days) }}</span
            >
            <span class="fp-c-sub"
              >{{ comboLegsDone(activeCombo) }}/{{ comboGoals(activeCombo).length }}
              {{ comboMode(activeCombo) === 'group' ? 'groupes' : 'exos' }} bouclés</span
            >
          </div>
          <div class="fp-bar">
            <div class="fp-fill" :style="fillOf(comboProgressPct(activeCombo))" />
          </div>
          <!-- Mode « par groupe » : une ligne par groupe (« 8 / 12 séries »), puis ses exos avec leur
               seul nombre de séries — jamais « 3/0 ». Mode exo : les mêmes lignes qu'avant. -->
          <template v-for="row in friendRows" :key="row.key">
            <div v-if="row.kind === 'group'" class="fp-leg fp-group">
              <div class="fp-leg-top">
                <span class="fp-leg-n">{{ row.label }}</span>
                <span class="fp-leg-c" :class="{ ok: row.ok }"
                  >{{ row.done }} / {{ row.target }} séries</span
                >
              </div>
            </div>
            <div v-else class="fp-leg">
              <div class="fp-leg-top">
                <span class="fp-leg-n">{{ row.leg.exercise_name }}</span>
                <span v-if="row.counted" class="fp-leg-c" :class="{ ok: legComplete(row.leg) }">
                  {{ legDone(row.leg) }}/{{ row.leg.target }} {{ legUnitLabel(row.leg) }}
                </span>
                <span v-else class="fp-leg-c"
                  >{{ legSetsDone(row.leg) }} série{{ legSetsDone(row.leg) > 1 ? 's' : '' }}</span
                >
              </div>
              <!-- Détail des séries : visible entre amis (choix assumé). -->
              <div v-if="legSets(row.leg).length" class="fp-sets">
                <span v-for="(l, i) in groupSetLines(legSets(row.leg))" :key="i" class="fp-set">
                  <template v-if="l.kind === 'mini'">{{ miniLineLabel(l) }}</template>
                  <template v-else-if="legIsHold(row.leg)">{{ l.set.reps }} s</template>
                  <template v-else
                    >{{ l.set.reps
                    }}<template v-if="l.set.weight">×{{ l.set.weight }}kg</template></template
                  >
                </span>
              </div>
            </div>
          </template>
        </div>
      </section>

      <!-- Challenges en cours -->
      <section class="fp-sec">
        <div class="fp-sec-t">🏆 Challenges en cours ({{ activeChallenges.length }})</div>
        <div v-if="!activeChallenges.length" class="fp-empty">Aucun challenge en cours.</div>
        <div v-for="c in activeChallenges" :key="c.id" class="fp-card">
          <div class="fp-c-top">
            <span class="fp-c-name">{{ c.exercise_name }}</span>
            <span class="fp-pct font-display">{{ st(c).completionPct }} %</span>
          </div>
          <div class="fp-bar"><div class="fp-fill" :style="fillOf(st(c).completionPct)" /></div>
          <div class="fp-c-sub">
            {{ st(c).totalDone }} {{ unitLabel(c) }} au total · j{{ dayIndex(c) }}/{{
              c.duration_days
            }}
            <span class="fp-bal" :class="balClass(c)">{{ balLabel(c) }}</span>
          </div>
          <!-- ⚠️ Les DATES manquaient : « j12/30 » dit où il en est, pas s'il a commencé
               avant toi ni quand ça se termine — donc la comparaison avec son propre défi
               était impossible à situer. -->
          <div class="fp-c-dates">📅 {{ dateRangeLabel(c.start_date, c.duration_days) }}</div>
        </div>
      </section>

      <!-- 🗓️ Ses quêtes de la semaine : un INSTANTANÉ publié depuis son accueil (on ne peut
           pas les recalculer ici, cf. `questSnapshot.ts`), d'où la date de mise à jour. -->
      <section class="fp-sec">
        <div class="fp-sec-t">
          🗓️ Quêtes de la semaine
          <span v-if="quests" class="fp-q-head">
            {{ quests.doneCount }}/{{ quests.quests.length }} · 🎟️ {{ quests.earned }}
          </span>
        </div>
        <div v-if="!quests" class="fp-empty">
          Pas encore de quêtes cette semaine — elles s'afficheront à sa prochaine visite de
          l'accueil.
        </div>
        <div v-else class="fp-card">
          <div class="fp-q-tiers">
            <span
              v-for="t in quests.tiers"
              :key="t.at"
              class="fp-q-tier"
              :class="{ on: t.reached }"
            >
              {{ t.at }} obj. → 🎟️{{ t.tickets }}
            </span>
          </div>
          <div v-for="q in quests.quests" :key="q.kind" class="fp-q">
            <div class="fp-leg-top">
              <span class="fp-leg-n">{{ q.emoji }} {{ q.label }}</span>
              <span class="fp-leg-c" :class="{ ok: q.complete }">
                {{ q.complete ? '✓ ' : '' }}{{ q.done }}/{{ q.target
                }}{{ q.kind === 'cardio_minutes' ? ' min' : '' }}
              </span>
            </div>
            <div class="fp-bar thin">
              <div
                class="fp-fill"
                :class="{ ok: q.complete }"
                :style="fillOf((q.done / q.target) * 100)"
              />
            </div>
          </div>
          <div v-if="questsWhen" class="fp-c-dates">Mis à jour {{ questsWhen }}</div>
        </div>
      </section>

      <section v-if="doneCount" class="fp-sec">
        <div class="fp-sec-t">✅ Terminés</div>
        <div class="fp-done">
          {{ doneCount }} challenge{{ doneCount > 1 ? 's' : '' }} bouclé{{ doneCount > 1 ? 's' : ''
          }}{{ doneCombos ? ` · ${doneCombos} Défi 360` : '' }}
        </div>
      </section>
    </template>
  </component>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useFriendsStore } from '@/stores/friends';
import { useAuthStore } from '@/stores/auth';
import {
  challengeStats,
  challengeLiveBalance,
  challengeNextStatus,
  isChallengeComplete,
  isLapsedChallenge,
  logicalToday,
  challengeValueUnit,
  type Challenge,
} from '@/lib/challenges';
import { dateRangeLabel } from '@/lib/startDate';
import { comboSlot } from '@/data/combo';
import { readQuestSnapshot, type FriendQuestView } from '@/lib/questSnapshot';
import { weekStart } from '@/lib/weeklyQuests';
import { feedWhen, shownCombo } from '@/lib/friendFeed';
import {
  comboNextStatus,
  comboProgressPct,
  comboGoals,
  comboMode,
  goalComplete,
  legSetsDone,
  fmtPct,
  groupSetLines,
  legDone,
  legComplete,
  legIsHold,
  legSets,
  miniLineLabel,
  legUnitLabel,
  type ComboChallenge,
} from '@/lib/combo';

defineProps<{ embedded?: boolean }>();

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const friends = useFriendsStore();

const friendId = String(route.params.id);
const loading = ref(true);
const denied = ref(false);
const challenges = ref<Challenge[]>([]);
const combos = ref<ComboChallenge[]>([]);

const quests = ref<FriendQuestView | null>(null);
const questsAt = ref<string | null>(null);
const questsWhen = computed(() =>
  questsAt.value ? feedWhen(questsAt.value, new Date().toISOString()) : '',
);

const pseudo = computed(() => friends.pseudos[friendId] ?? '');
// ⚠️ STATUT RECALCULÉ (cf. `challengeNextStatus`) : seuls les défis réellement en cours.
const statusOf = (c: Challenge) => challengeNextStatus(c, logicalToday());
const activeChallenges = computed(() => challenges.value.filter((c) => statusOf(c) === 'active'));
// « Réussis » : un défi arrivé à terme sans son total n'en est pas un.
const doneCount = computed(
  () =>
    challenges.value.filter(
      (c) =>
        statusOf(c) === 'done' &&
        (c.status === 'done' ? !isLapsedChallenge(c) : isChallengeComplete(c)),
    ).length,
);
// ⚠️ STATUT RECALCULÉ, pas le champ stocké : le balayage de fermeture ne tourne que chez le
// propriétaire, donc un 360 d'ami périmé reste « actif » en base tant qu'il n'a pas rouvert
// l'app. Même règle que son propre écran (`activeCombo`), sur une liste triée par la requête.
const doneCombos = computed(
  () => combos.value.filter((c) => comboNextStatus(c, logicalToday()) === 'done').length,
);
const activeCombo = computed(() => shownCombo(combos.value, logicalToday()));

const st = (c: Challenge) => challengeStats(c);
const comboLegsDone = (c: ComboChallenge) => comboGoals(c).filter(goalComplete).length;
/** Les lignes du 360 d'un ami : un exo par ligne (mode exo), ou un groupe puis ses exos. */
const friendRows = computed(() => {
  const c = activeCombo.value;
  if (!c) return [];
  if (comboMode(c) !== 'group')
    return c.legs.map((leg) => ({
      kind: 'leg' as const,
      key: leg.exercise_id,
      leg,
      counted: true,
    }));
  return comboGoals(c).flatMap((g) => [
    {
      kind: 'group' as const,
      key: 'g-' + g.key,
      label: comboSlot(g.slot)?.label ?? g.slot,
      done: g.done,
      target: g.target,
      ok: goalComplete(g),
    },
    ...g.legs.map((leg) => ({ kind: 'leg' as const, key: leg.exercise_id, leg, counted: false })),
  ]);
});
const fillOf = (pct: number) => ({ width: Math.max(0, Math.min(100, pct)) + '%' });
// ⚠️ L'unité vient de la LIB : cette copie écrivait « sec » en dur, donc l'avancement
// d'un ami sur une marche s'affichait en secondes (cf. `challengeValueUnit`).
const unitLabel = (c: Challenge) => challengeValueUnit(c.unit, c.exercise_id);

/** Jour courant du défi (1-based), borné à sa durée. */
function dayIndex(c: Challenge): number {
  const today = logicalToday();
  const ms = Date.parse(`${today}T00:00:00Z`) - Date.parse(`${c.start_date}T00:00:00Z`);
  return Math.max(1, Math.min(c.duration_days, Math.round(ms / 86400000) + 1));
}
function balLabel(c: Challenge): string {
  const b = challengeLiveBalance(c);
  if (b > 0) return `+${Math.round(b)} d'avance`;
  if (b < 0) return `${Math.round(b)} de retard`;
  return 'dans les temps';
}
function balClass(c: Challenge) {
  const b = challengeLiveBalance(c);
  return { ahead: b > 0, late: b < 0 };
}

onMounted(async () => {
  const uid = auth.user?.id;
  if (!uid) return;
  try {
    if (!friends.loaded) await friends.fetchMine(uid);
    const d = await friends.fetchFriendTraining(friendId);
    challenges.value = d.challenges;
    combos.value = d.combos;
    // Les quêtes sont un bonus : leur absence (ou une erreur) ne masque pas le reste.
    try {
      const q = await friends.fetchFriendQuests(friendId);
      quests.value = q ? readQuestSnapshot(q.board, weekStart(logicalToday())) : null;
      questsAt.value = q && quests.value ? q.updated_at : null;
    } catch {
      quests.value = null;
    }
    // La RLS renvoie 0 ligne si on n'est pas ami : on le dit clairement plutôt que
    // d'afficher une page vide trompeuse.
    if (!friends.accepted.some((v) => v.userId === friendId)) denied.value = true;
  } catch {
    denied.value = true;
  } finally {
    loading.value = false;
  }
});

async function goBack() {
  await router.push('/friends');
}
</script>

<style scoped lang="scss">
.fp-page {
  padding: 14px 16px 40px;
}
.fp-page.embedded {
  min-height: 0;
}
.fp-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
}
.fp-back {
  width: 38px;
  height: 38px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text);
  font-size: 18px;
  cursor: pointer;
  flex: none;
}
.fp-title {
  flex: 1;
  min-width: 0;
  font-size: 20px;
  font-weight: 700;
  text-transform: uppercase;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fp-ro {
  font-size: 11px;
  color: var(--dim-2);
  border: 1px solid var(--line-soft);
  border-radius: 999px;
  padding: 4px 9px;
  flex: none;
}
.fp-sec {
  margin-top: 18px;
}
.fp-sec-t {
  font-size: 11px;
  letter-spacing: 0.5px;
  text-transform: uppercase;
  color: var(--dim);
  margin-bottom: 6px;
}
.fp-card {
  background: var(--surface);
  border: 1px solid var(--line-soft);
  border-radius: 12px;
  padding: 11px 12px;
  margin-bottom: 8px;
}
.fp-c-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.fp-c-name {
  font-weight: 700;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fp-pct {
  font-size: 20px;
  font-weight: 700;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}
.fp-c-sub {
  font-size: 12px;
  color: var(--dim);
  margin-top: 4px;
}
.fp-c-dates {
  font-size: 11.5px;
  color: var(--dim);
  margin-top: 3px;
}
.fp-bar {
  height: 8px;
  border-radius: 5px;
  background: var(--surface-2);
  overflow: hidden;
  margin: 8px 0 2px;
}
.fp-fill {
  height: 100%;
  background: var(--accent);
  border-radius: 5px;
}
.fp-bal {
  margin-left: 6px;
}
.fp-bal.ahead {
  color: var(--d1);
}
.fp-bal.late {
  color: var(--d3);
}
.fp-leg {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--line-soft);
}
.fp-leg-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  font-size: 13px;
}
.fp-leg-n {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fp-leg-c {
  color: var(--dim);
  font-variant-numeric: tabular-nums;
  flex: none;
}
.fp-leg-c.ok {
  color: var(--d1);
  font-weight: 700;
}
.fp-sets {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 5px;
}
.fp-set {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 6px;
  background: var(--accent);
  color: var(--accent-ink);
  font-variant-numeric: tabular-nums;
}
.fp-empty {
  padding: 18px 0;
  text-align: center;
  font-size: 13px;
  color: var(--dim);
}
.fp-q-head {
  float: right;
  color: var(--accent);
  font-weight: 700;
  letter-spacing: 0;
}
.fp-q-tiers {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-bottom: 4px;
}
.fp-q-tier {
  font-size: 11px;
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid var(--line-soft);
  color: var(--dim);
}
.fp-q-tier.on {
  border-color: var(--d1);
  color: var(--d1);
  font-weight: 700;
}
.fp-q {
  margin-top: 9px;
}
.fp-q .fp-leg-n {
  white-space: normal;
}
.fp-bar.thin {
  height: 6px;
  margin: 5px 0 0;
}
.fp-fill.ok {
  background: var(--d1);
}
.fp-done {
  font-size: 13px;
  color: var(--dim);
}
</style>
