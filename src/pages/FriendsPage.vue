<template>
  <component :is="embedded ? 'div' : 'q-page'" class="friends-page" :class="{ embedded }">
    <header class="fr-head">
      <h1 class="fr-title font-display">Amis</h1>
      <p class="fr-sub">
        Touche un ami pour voir le détail de ses défis. Lecture seule des deux côtés.
      </p>
    </header>

    <!-- Sans pseudo, on n'est pas trouvable par pseudo (mais on peut être ajouté, et ajouter). -->
    <div v-if="!myPseudo" class="fr-nopseudo">
      🪪 Choisis un <b>pseudo d'aventurier</b> pour être trouvable par tes amis.
      <button class="fr-cta" @click="goAventure">Choisir mon pseudo</button>
    </div>

    <template v-if="auth.user">
      <div v-if="myPseudo" class="fr-me">
        Ton pseudo : <b>{{ myPseudo }}</b>
        <span class="fr-me-h">— c'est ce que tes amis doivent saisir</span>
      </div>

      <!-- Recherche par pseudo EXACT (pas de liste parcourable : choix de conception). -->
      <form class="fr-search" @submit.prevent="doSearch">
        <input
          v-model="query"
          class="fr-input"
          type="search"
          placeholder="Pseudo exact de ton ami…"
          autocomplete="off"
          :disabled="searching"
        />
        <button class="fr-btn" type="submit" :disabled="searching || query.trim().length < 3">
          Chercher
        </button>
      </form>
      <div v-if="searchMsg" class="fr-msg" :class="{ bad: searchBad }">{{ searchMsg }}</div>
      <div v-if="found" class="fr-found">
        <span class="fr-av">🧑</span>
        <span class="fr-name">{{ found.pseudo }}</span>
        <button class="fr-btn" :disabled="sending" @click="doRequest">Ajouter</button>
      </div>

      <!-- ADMIN : tous les inscrits, même sans perso de jeu (migr. 0117). La base ne renvoie
           rien aux autres comptes ; ce garde-fou d'affichage n'est que du confort. -->
      <section v-if="auth.isAdmin && dirRows.length" class="fr-sec fr-dir">
        <button class="fr-dir-head" :aria-expanded="dirOpen" @click="dirOpen = !dirOpen">
          <span class="fr-sec-t">Tous les inscrits ({{ dirRows.length }})</span>
          <span class="fr-chip">{{ dirAddable }} à ajouter</span>
          <span class="fr-go">{{ dirOpen ? '▴' : '▾' }}</span>
        </button>
        <template v-if="dirOpen">
          <div v-for="r in dirRows" :key="r.userId" class="fr-row">
            <span class="fr-av">{{ r.hasCharacter ? '🧑' : '👤' }}</span>
            <span class="fr-who">
              <span class="fr-name">{{ r.label }}</span>
              <span v-if="!r.hasCharacter" class="fr-chip dim">sans perso</span>
            </span>
            <span v-if="r.state === 'friend'" class="fr-chip ok">ami</span>
            <span v-else-if="r.state === 'sent'" class="fr-chip">⏳ envoyée</span>
            <span v-else-if="r.state === 'received'" class="fr-chip">t'a demandé</span>
            <button
              v-else
              class="fr-btn"
              :disabled="dirBusy === r.userId"
              @click="addFromDirectory(r)"
            >
              Ajouter
            </button>
          </div>
        </template>
      </section>

      <div v-if="friends.loading && !friends.loaded" class="fr-empty">
        <q-spinner color="primary" size="24px" />
      </div>

      <template v-else>
        <!-- BOSS ENTRE AMIS : une invitation a 24 h de validité, elle passe en tête. -->
        <button
          class="fb-entry"
          :class="{ hot: bossInvites.length || chestWaiting }"
          @click="openBoss"
        >
          <span class="fb-entry-emo">🐉</span>
          <span class="fb-entry-main">
            <span class="fb-entry-t font-display">Boss entre amis</span>
            <span class="fb-entry-s">{{ bossLine }}</span>
          </span>
          <span v-if="bossInvites.length" class="fb-entry-badge">{{ bossInvites.length }}</span>
          <span class="fr-go">›</span>
        </button>

        <!-- Demandes reçues : la seule section où on agit. -->
        <section v-if="friends.incoming.length" class="fr-sec">
          <div class="fr-sec-t">Demandes reçues</div>
          <div v-for="v in friends.incoming" :key="v.userId" class="fr-row">
            <span class="fr-av">🧑</span>
            <span class="fr-name">{{ v.pseudo }}</span>
            <button class="fr-btn compact" @click="respond(v.userId, true)">Accepter</button>
            <button class="fr-btn compact ghost" @click="respond(v.userId, false)">Refuser</button>
          </div>
        </section>

        <!-- Défis partagés proposés : accepter CRÉE mon propre défi (les RLS sont
             own-only en insertion, l'ami n'a pas pu l'écrire pour moi). -->
        <section v-if="friends.sharedInvites.length" class="fr-sec">
          <div class="fr-sec-t">Défis partagés</div>
          <div v-for="s in friends.sharedInvites" :key="s.id" class="fr-row sh-row">
            <span class="fr-av">🤝</span>
            <span class="sh-main">
              <span class="fr-name">{{ pseudoOf(s.created_by) }}</span>
              <span class="sh-what"
                >te propose « {{ s.exercise_name }} » · {{ s.duration_days }} jours</span
              >
            </span>
            <button class="fr-btn compact" :disabled="busyShared" @click="acceptShared(s)">
              Relever
            </button>
            <button class="fr-btn compact ghost" :disabled="busyShared" @click="declineShared(s)">
              Refuser
            </button>
          </div>
        </section>

        <!-- Les amis en TUILES, deux par ligne : leur avancement d'un coup d'œil, un toucher
             ouvre le détail. Le retrait vit tout en bas de la page (« Gérer mes amis »). -->
        <section class="fr-sec">
          <div class="fr-sec-t">Mes amis ({{ friends.accepted.length }})</div>
          <div v-if="!friends.accepted.length" class="fr-empty">
            Personne pour l'instant — cherche un pseudo ci-dessus.
          </div>
          <div v-else class="fr-grid">
            <button
              v-for="t in tiles"
              :key="t.userId"
              type="button"
              class="fr-tile"
              :data-test="'friend-' + t.userId"
              @click="openFriend(t.userId)"
            >
              <span
                class="fr-ring"
                :class="{ done: t.pct !== null && t.pct >= 100 }"
                :style="ringOf(t.pct)"
              >
                <span class="fr-ring-in font-display">{{
                  t.pct === null ? '–' : fmtPct(t.pct) + ' %'
                }}</span>
              </span>
              <span class="fr-tname">{{ t.pseudo }}</span>
              <span class="fr-tsrc">{{ sourceLabel(t) }}</span>
              <span class="fr-tchips">
                <span v-if="t.source === 'combo' && t.challenges" class="fr-chip"
                  >🏆 {{ t.challenges }}</span
                >
                <span v-if="t.lastAt" class="fr-chip dim">{{ feedWhen(t.lastAt, now) }}</span>
              </span>
            </button>
          </div>
        </section>

        <!-- MES propositions de défi. Symétrique de « Demandes envoyées » : sans elle,
             une invitation lancée disparaissait de l'écran et rien ne disait jamais si
             l'ami l'avait relevée, refusée, ou pas encore ouverte. -->
        <section v-if="friends.sharedSent.length" class="fr-sec">
          <div class="fr-sec-t">Défis proposés</div>
          <div v-for="s in friends.sharedSent" :key="s.id" class="fr-row sh-row">
            <span class="fr-av">🤝</span>
            <span class="sh-main">
              <span class="fr-name">{{ pseudoOf(s.invited_user) }}</span>
              <span class="sh-what">« {{ s.exercise_name }} » · {{ s.duration_days }} jours</span>
            </span>
            <span class="sh-state" :class="s.status">{{ sharedStateLabel(s) }}</span>
          </div>
        </section>

        <section v-if="friends.outgoing.length" class="fr-sec">
          <div class="fr-sec-t">Demandes envoyées</div>
          <div v-for="v in friends.outgoing" :key="v.userId" class="fr-row">
            <span class="fr-av">🧑</span>
            <span class="fr-name">{{ v.pseudo }}</span>
            <span class="fr-wait">en attente</span>
            <button class="fr-btn compact ghost" @click="unlink(v.userId, 'Annuler la demande')">
              Annuler
            </button>
          </div>
        </section>

        <!-- Tout en bas, repliée : retirer un ami est rare et ne doit pas se toucher par erreur. -->
        <section v-if="friends.accepted.length" class="fr-sec fr-manage">
          <button
            type="button"
            class="fr-dir-head"
            :aria-expanded="manageOpen"
            data-test="manage"
            @click="manageOpen = !manageOpen"
          >
            <span class="fr-sec-t">Gérer mes amis</span>
            <span class="fr-go">{{ manageOpen ? '▴' : '▾' }}</span>
          </button>
          <template v-if="manageOpen">
            <div v-for="v in friends.accepted" :key="v.userId" class="fr-row">
              <span class="fr-av">🧑</span>
              <span class="fr-name">{{ v.pseudo }}</span>
              <button
                class="fr-btn compact ghost"
                :data-test="'unlink-' + v.userId"
                @click="unlink(v.userId, 'Retirer ' + v.pseudo + ' de tes amis')"
              >
                Retirer
              </button>
            </div>
          </template>
        </section>
      </template>
    </template>
  </component>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useQuasar } from 'quasar';
import { useAuthStore } from '@/stores/auth';
import { useCharacterStore } from '@/stores/character';
import { useFriendsStore, PseudoNotFoundError, AlreadyLinkedError } from '@/stores/friends';
import {
  feedWhen,
  friendCard,
  sortFriendCards,
  type FriendCard,
  type FriendTraining,
} from '@/lib/friendFeed';
import { fmtPct } from '@/lib/combo';
import { logicalToday, computeDailyTargets } from '@/lib/challenges';
import { useChallengesStore } from '@/stores/challenges';
import type { SharedChallenge } from '@/stores/friends';
import { useFriendBossEntry } from '@/composables/useFriendBossEntry';
import { buildDirectory, type DirectoryRow, type DirectoryUser } from '@/lib/friendDirectory';

defineProps<{ embedded?: boolean }>();

const router = useRouter();
const $q = useQuasar();
const auth = useAuthStore();
const char = useCharacterStore();
const friends = useFriendsStore();
const challenges = useChallengesStore();
// Même carte d'entrée que l'accueil (`useFriendBossEntry`).
const {
  invites: bossInvites,
  chestWaiting,
  line: bossLine,
  refresh: refreshBoss,
} = useFriendBossEntry();
async function openBoss() {
  await router.push('/boss-amis');
}

const myPseudo = computed(() => char.row?.pseudo ?? '');
const query = ref('');
const searching = ref(false);
const sending = ref(false);
const searchMsg = ref('');
const searchBad = ref(false);
const found = ref<{ user_id: string; pseudo: string } | null>(null);
const training = ref<FriendTraining[]>([]);
const manageOpen = ref(false);
/** Une tuile par ami accepté, même tant que son avancement n'est pas chargé. */
const tiles = computed(() => {
  const today = logicalToday();
  return sortFriendCards(
    friends.accepted.map((v) =>
      friendCard(
        training.value.find((t) => t.userId === v.userId) ?? {
          userId: v.userId,
          pseudo: v.pseudo,
          challenges: [],
          combos: [],
        },
        today,
      ),
    ),
  );
});
const ringOf = (pct: number | null) => ({ '--p': String(Math.max(0, Math.min(100, pct ?? 0))) });
function sourceLabel(t: FriendCard): string {
  if (t.source === 'combo') return '🎯 Défi 360';
  if (t.source === 'challenges')
    return `🏆 ${t.challenges} challenge${t.challenges > 1 ? 's' : ''}`;
  return 'rien en cours';
}
const now = ref(new Date().toISOString());
const busyShared = ref(false);
// Annuaire admin : tous les inscrits (chargé seulement pour l'admin).
const directory = ref<DirectoryUser[]>([]);
const dirOpen = ref(false);
const dirBusy = ref('');
const dirRows = computed(() => buildDirectory(directory.value, friends.views));
const dirAddable = computed(() => dirRows.value.filter((r) => r.state === 'none').length);
async function addFromDirectory(row: DirectoryRow) {
  const uid = auth.user?.id;
  if (!uid) return;
  dirBusy.value = row.userId;
  try {
    await friends.request(uid, row.userId);
    $q.notify({ type: 'positive', message: `Demande envoyée à ${row.label}.` });
  } catch (e) {
    $q.notify({
      type: 'negative',
      message: e instanceof AlreadyLinkedError ? e.message : "Impossible d'envoyer la demande.",
    });
  } finally {
    dirBusy.value = '';
  }
}
const pseudoOf = (id: string) => friends.accepted.find((v) => v.userId === id)?.pseudo ?? 'Un ami';
/** État d'une proposition que J'AI envoyée, dit du point de vue de l'ami : « en attente »
 *  n'apprend rien, « relevé »/« refusé » répond à la question qu'on se pose. */
function sharedStateLabel(s: SharedChallenge): string {
  if (s.status === 'accepted') return '✅ relevé';
  if (s.status === 'declined') return '✖️ refusé';
  return '⏳ en attente';
}

onMounted(async () => {
  const uid = auth.user?.id;
  if (!uid) return;
  try {
    if (!char.loaded) await char.fetchMine();
    await friends.fetchMine(uid);
    await friends.fetchShared(uid);
    if (!challenges.loaded) await challenges.fetchMine();
    await refreshBoss();
  } catch {
    /* silencieux : la page reste utilisable, l'action réessaiera */
  }
  if (auth.isAdmin) {
    try {
      directory.value = await friends.listAllUsers();
    } catch {
      /* l'annuaire est un bonus admin : la recherche par pseudo reste là */
    }
  }
  try {
    training.value = await friends.fetchFeed();
    now.value = new Date().toISOString();
  } catch {
    /* l'avancement est un bonus : les tuiles restent, sans pourcentage */
  }
});

/** Relever un défi partagé = créer MON défi, lié à la définition commune.
 *
 *  Départ : on HONORE la date du proposant tant qu'elle est à venir — un défi calé
 *  sur lundi doit démarrer lundi POUR LES DEUX, sinon le comparatif oppose deux
 *  calendriers décalés. En revanche on ne reprend jamais une date passée : on
 *  hériterait de journées déjà manquées avant même d'avoir accepté. */
async function acceptShared(s: SharedChallenge) {
  if (busyShared.value) return;
  busyShared.value = true;
  try {
    const t = logicalToday();
    const start = s.start_date > t ? s.start_date : t;
    const created = await challenges.create({
      exercise_id: s.exercise_id,
      exercise_name: s.exercise_name,
      muscle_primary: s.muscle_primary,
      rep_weight: s.rep_weight,
      unit: s.unit,
      format: s.format,
      duration_days: s.duration_days,
      start_date: start,
      config: s.config,
      daily_targets: computeDailyTargets(s.format, s.config, s.duration_days, start),
    });
    await challenges.setShared(created.id, s.id);
    await friends.respondShared(s.id, true);
    $q.notify({ type: 'positive', message: 'Défi relevé — bon courage à vous deux !' });
  } catch (e) {
    // Le plus courant : plus de place dans la voie (budget de jetons) → le message
    // du store est explicite, on le laisse parler.
    $q.notify({
      type: 'negative',
      message: e instanceof Error ? e.message : 'Impossible de relever ce défi.',
    });
  } finally {
    busyShared.value = false;
  }
}

async function declineShared(s: SharedChallenge) {
  if (busyShared.value) return;
  busyShared.value = true;
  try {
    await friends.respondShared(s.id, false);
  } catch {
    $q.notify({ type: 'negative', message: 'Action impossible.' });
  } finally {
    busyShared.value = false;
  }
}

async function doSearch() {
  const uid = auth.user?.id;
  if (!uid) return;
  searching.value = true;
  found.value = null;
  searchMsg.value = '';
  searchBad.value = false;
  try {
    const row = await friends.findByPseudo(query.value);
    // Déjà en relation ? On le dit tout de suite plutôt qu'à l'envoi.
    const existing = friends.views.find((v) => v.userId === row.user_id);
    if (existing) {
      searchBad.value = true;
      searchMsg.value =
        existing.status === 'accepted'
          ? `${row.pseudo} est déjà ton ami.`
          : `Une demande est déjà en cours avec ${row.pseudo}.`;
      return;
    }
    found.value = row;
  } catch (e) {
    searchBad.value = true;
    searchMsg.value =
      e instanceof PseudoNotFoundError
        ? 'Aucun aventurier avec ce pseudo (il faut le pseudo exact).'
        : 'Recherche impossible pour le moment.';
  } finally {
    searching.value = false;
  }
}

async function doRequest() {
  const uid = auth.user?.id;
  const target = found.value;
  if (!uid || !target) return;
  sending.value = true;
  try {
    await friends.request(uid, target.user_id);
    $q.notify({ type: 'positive', message: `Demande envoyée à ${target.pseudo}.` });
    found.value = null;
    query.value = '';
  } catch (e) {
    $q.notify({
      type: 'negative',
      message: e instanceof AlreadyLinkedError ? e.message : "Impossible d'envoyer la demande.",
    });
  } finally {
    sending.value = false;
  }
}

async function respond(otherId: string, accept: boolean) {
  const uid = auth.user?.id;
  if (!uid) return;
  try {
    await friends.respond(uid, otherId, accept);
    $q.notify({ type: 'positive', message: accept ? 'Ami ajouté !' : 'Demande refusée.' });
  } catch {
    $q.notify({ type: 'negative', message: 'Échec.' });
  }
}

function unlink(otherId: string, title: string) {
  $q.dialog({
    title,
    message: 'Vous ne verrez plus vos avancements respectifs.',
    cancel: { label: 'Annuler', flat: true },
    ok: { label: 'Confirmer', color: 'negative' },
  }).onOk(() => {
    const uid = auth.user?.id;
    if (!uid) return;
    friends.remove(uid, otherId).catch(() => $q.notify({ type: 'negative', message: 'Échec.' }));
  });
}

async function openFriend(userId: string) {
  await router.push(`/friends/${userId}`);
}
async function goAventure() {
  await router.push('/aventure');
}
</script>

<style scoped lang="scss">
.fb-entry {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 56px;
  margin-top: 14px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.fb-entry.hot {
  border-color: var(--accent);
}
.fb-entry-emo {
  font-size: 26px;
  line-height: 1;
}
.fb-entry-main {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 1px;
}
.fb-entry-t {
  font-size: 16px;
  font-weight: 700;
}
.fb-entry-s {
  font-size: 12.5px;
  color: var(--dim);
}
.fb-entry-badge {
  min-width: 22px;
  height: 22px;
  padding: 0 6px;
  border-radius: 11px;
  background: var(--accent);
  color: var(--accent-ink);
  font-size: 12px;
  font-weight: 700;
  display: grid;
  place-items: center;
}
.sh-row {
  flex-wrap: wrap;
}
.sh-main {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 1px;
}
.sh-what {
  font-size: 12px;
  color: var(--dim);
}
.sh-state {
  font-size: 12px;
  white-space: nowrap;
  color: var(--dim-2);
}
.sh-state.accepted {
  color: var(--d1);
}
.sh-state.declined {
  color: var(--d4);
}

/* Les amis en tuiles : toujours deux par ligne (minmax(0) : un pseudo long ne pousse rien). */
.fr-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 6px;
}
.fr-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  min-width: 0;
  padding: 14px 8px 12px;
  border-radius: 14px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  text-align: center;
  cursor: pointer;
}
.fr-tile:active {
  border-color: var(--accent);
}
.fr-ring {
  width: 76px;
  height: 76px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: conic-gradient(var(--accent) calc(var(--p) * 1%), var(--surface-2) 0);
}
.fr-ring.done {
  background: var(--d1);
}
.fr-ring-in {
  width: 62px;
  height: 62px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--surface);
  font-size: 15px;
  font-weight: 700;
}
.fr-tname {
  max-width: 100%;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.2;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}
.fr-tsrc {
  font-size: 12px;
  color: var(--dim);
}
.fr-tchips {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 4px;
  min-height: 22px;
}

.friends-page {
  padding: 16px 16px 40px;
}
.friends-page.embedded {
  min-height: 0;
}
.fr-title {
  font-size: 26px;
  font-weight: 700;
  margin: 0;
}
.fr-sub {
  margin: 4px 0 16px;
  font-size: 13px;
  color: var(--dim);
}
.fr-nopseudo {
  padding: 14px;
  border-radius: 12px;
  background: var(--surface);
  border: 1px solid var(--accent);
  font-size: 13.5px;
}
.fr-cta {
  display: block;
  margin-top: 10px;
  padding: 9px 14px;
  border-radius: 10px;
  border: none;
  background: var(--accent);
  color: var(--accent-ink);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.fr-me {
  font-size: 13px;
  color: var(--dim);
  margin-bottom: 12px;
}
.fr-me-h {
  color: var(--dim-2);
}
.fr-search {
  display: flex;
  gap: 8px;
}
.fr-input {
  flex: 1;
  min-width: 0;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 14px;
}
.fr-input:focus {
  outline: none;
  border-color: var(--accent);
}
.fr-btn {
  padding: 9px 14px;
  border-radius: 10px;
  border: 1px solid var(--accent);
  background: var(--accent);
  color: var(--accent-ink);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  flex: none;
}
.fr-btn.compact {
  padding: 6px 10px;
  font-size: 12px;
}
.fr-btn.ghost {
  background: transparent;
  color: var(--dim);
  border-color: var(--line);
}
.fr-btn:disabled {
  opacity: 0.5;
  cursor: default;
}
.fr-msg {
  margin-top: 8px;
  font-size: 12.5px;
  color: var(--dim);
}
.fr-msg.bad {
  color: var(--d4);
}
.fr-found,
.fr-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--surface);
  border: 1px solid var(--line-soft);
}
.fr-av {
  font-size: 20px;
  line-height: 1;
}
.fr-name {
  font-weight: 700;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fr-wait {
  font-size: 12px;
  color: var(--dim-2);
}
.fr-sec {
  margin-top: 20px;
}
.fr-sec-t {
  font-size: 11px;
  letter-spacing: 0.5px;
  text-transform: uppercase;
  color: var(--dim);
  margin-bottom: 4px;
}
.fr-go {
  font-size: 12px;
  color: var(--accent);
  flex: none;
}
.fr-chip {
  flex: none;
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid var(--line);
  font-size: 11.5px;
  color: var(--dim);
  white-space: nowrap;
}
.fr-chip.ok {
  border-color: var(--d1);
  color: var(--d1);
}
.fr-who {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
}
.fr-who .fr-name {
  flex: none;
  max-width: 100%;
}
.fr-chip.dim {
  color: var(--dim-2);
}
.fr-dir-head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 44px;
  padding: 0;
  background: none;
  border: none;
  font: inherit;
  color: var(--text);
  cursor: pointer;
  text-align: left;
}
.fr-dir-head .fr-sec-t {
  flex: 1;
  margin: 0;
}
.fr-row .fr-btn {
  min-height: 44px;
}
.fr-empty {
  padding: 14px 0;
  font-size: 13px;
  color: var(--dim);
  text-align: center;
}
</style>
