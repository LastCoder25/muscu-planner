<template>
  <q-layout view="lHh lpr lFf">
    <q-header class="app-header">
      <q-toolbar>
        <q-btn
          v-if="showBack"
          flat
          round
          dense
          icon="home"
          aria-label="Accueil"
          class="q-mr-xs"
          @click="goHome"
        />
        <q-toolbar-title class="brand font-display" @click="goHome"
          >MUSCU<VersionBadge
        /></q-toolbar-title>
        <!-- Notifications d'amis : n'apparaît que s'il y a à traiter ou à annoncer.
             Avant, l'info était enfouie dans le menu ⋮, donc invisible. -->
        <q-btn
          v-if="!simple && notifTotal > 0"
          flat
          round
          dense
          icon="notifications"
          aria-label="Notifications"
        >
          <q-badge color="primary" text-color="dark" floating>{{ notifTotal }}</q-badge>
          <q-menu anchor="bottom right" self="top right" @show="onNotifOpen">
            <q-list class="app-menu" style="min-width: 270px">
              <!-- Invitation à un BOSS entre amis : 24 h pour répondre, elle passe en tête. -->
              <q-item
                v-for="b in bossInvites"
                :key="'boss-' + b.id"
                v-close-popup
                clickable
                @click="goBoss"
              >
                <q-item-section avatar><span style="font-size: 22px">🐉</span></q-item-section>
                <q-item-section>
                  <q-item-label><b>Un boss t’attend</b></q-item-label>
                  <q-item-label caption
                    >{{ bossTitle(b) }} ({{ b.exerciseName }}) — 24 h pour le
                    rejoindre</q-item-label
                  >
                </q-item-section>
              </q-item>
              <q-item v-for="v in friends.incoming" :key="'in-' + v.userId">
                <q-item-section>
                  <q-item-label
                    ><b>{{ v.pseudo }}</b> veut être ton ami</q-item-label
                  >
                  <q-item-label caption>Vous verriez vos avancements respectifs</q-item-label>
                </q-item-section>
                <q-item-section side>
                  <div class="nf-acts">
                    <q-btn
                      dense
                      flat
                      color="primary"
                      label="Accepter"
                      @click="answer(v.userId, true)"
                    />
                    <q-btn
                      dense
                      flat
                      color="grey"
                      label="Refuser"
                      @click="answer(v.userId, false)"
                    />
                  </div>
                </q-item-section>
              </q-item>
              <q-item
                v-for="v in friends.newlyAccepted"
                :key="'ok-' + v.userId"
                v-close-popup
                clickable
                @click="goFriends"
              >
                <q-item-section avatar
                  ><q-icon name="how_to_reg" color="positive"
                /></q-item-section>
                <q-item-section>
                  <q-item-label
                    ><b>{{ v.pseudo }}</b> a accepté ta demande</q-item-label
                  >
                  <q-item-label caption>Vous pouvez suivre vos avancements</q-item-label>
                </q-item-section>
              </q-item>
              <!-- Réponses à MES propositions de défi. Sans cette ligne, avoir proposé
                   un défi ne donnait jamais aucun retour : ni relevé, ni refusé. -->
              <q-item
                v-for="s in friends.sharedAnswered"
                :key="'sh-' + s.id"
                v-close-popup
                clickable
                @click="goFriends"
              >
                <q-item-section avatar>
                  <q-icon
                    :name="s.status === 'accepted' ? 'handshake' : 'do_not_disturb_on'"
                    :color="s.status === 'accepted' ? 'positive' : 'grey'"
                  />
                </q-item-section>
                <q-item-section>
                  <q-item-label>
                    <b>{{ friendPseudo(s.invited_user) }}</b>
                    {{ s.status === 'accepted' ? 'a relevé ton défi' : 'a décliné ton défi' }}
                  </q-item-label>
                  <q-item-label caption>« {{ s.exercise_name }} »</q-item-label>
                </q-item-section>
              </q-item>
              <q-separator />
              <q-item v-close-popup clickable @click="goFriends">
                <q-item-section avatar><q-icon name="group" /></q-item-section>
                <q-item-section>Voir mes amis</q-item-section>
              </q-item>
            </q-list>
          </q-menu>
        </q-btn>
        <q-btn v-if="!simple" flat round dense icon="group" aria-label="Amis" @click="goFriends" />
        <q-btn flat round dense icon="more_vert" aria-label="Menu" :class="{ 'menu-big': simple }">
          <q-menu anchor="bottom right" self="top right">
            <q-list class="app-menu" style="min-width: 180px">
              <q-item v-if="!simple" v-close-popup clickable @click="goChallenges">
                <q-item-section avatar><q-icon name="flag" /></q-item-section>
                <q-item-section>Challenges</q-item-section>
              </q-item>
              <q-item v-if="!simple" v-close-popup clickable @click="goStayStrong">
                <q-item-section avatar><q-icon name="accessibility_new" /></q-item-section>
                <q-item-section>Rester fort</q-item-section>
              </q-item>
              <q-item v-if="!simple" v-close-popup clickable @click="goHistory">
                <q-item-section avatar><q-icon name="history" /></q-item-section>
                <q-item-section>Historique</q-item-section>
              </q-item>
              <q-item v-if="!simple" v-close-popup clickable @click="goBody">
                <q-item-section avatar><q-icon name="monitor_weight" /></q-item-section>
                <q-item-section>Suivi corporel</q-item-section>
              </q-item>
              <q-item v-if="!simple" v-close-popup clickable @click="goTrophies">
                <q-item-section avatar><q-icon name="emoji_events" /></q-item-section>
                <q-item-section>Trophées</q-item-section>
              </q-item>
              <q-item v-if="!simple" v-close-popup clickable @click="goLeaderboard">
                <q-item-section avatar><q-icon name="leaderboard" /></q-item-section>
                <q-item-section>Classement</q-item-section>
              </q-item>
              <q-item v-if="!simple" v-close-popup clickable @click="goProfile">
                <q-item-section avatar><q-icon name="fitness_center" /></q-item-section>
                <q-item-section>Profil / Réglages</q-item-section>
              </q-item>
              <q-item v-close-popup clickable @click="goSettings">
                <q-item-section avatar><q-icon name="tune" /></q-item-section>
                <q-item-section>Paramètres</q-item-section>
              </q-item>
              <q-item v-if="showInstall" v-close-popup clickable @click="installApp">
                <q-item-section avatar><q-icon name="install_mobile" /></q-item-section>
                <q-item-section>Installer l'application</q-item-section>
              </q-item>
              <q-item v-if="auth.isAdmin" v-close-popup clickable @click="goFormulas">
                <q-item-section avatar><q-icon name="functions" /></q-item-section>
                <q-item-section>Calculs XP (admin)</q-item-section>
              </q-item>
              <!-- Banc d'essai : l'app installée n'a pas de barre d'URL, une page
                   « accessible en tapant /labo » y serait donc inatteignable. Gardée par
                   isAdmin → elle reste invisible pour tout le monde d'autre. -->
              <q-item v-if="auth.isAdmin" v-close-popup clickable @click="goLab">
                <q-item-section avatar><q-icon name="science" /></q-item-section>
                <q-item-section>Labo (admin)</q-item-section>
              </q-item>
              <q-separator />
              <q-item v-close-popup clickable @click="logout">
                <q-item-section avatar><q-icon name="logout" /></q-item-section>
                <q-item-section>Déconnexion</q-item-section>
              </q-item>
            </q-list>
          </q-menu>
        </q-btn>
      </q-toolbar>
    </q-header>

    <q-page-container>
      <!-- Cockpit Z Fold déplié (≥ 600 px large ET haut) : SPORT à gauche (l'écran
           courant, embarqué), AVENTURE épinglée à droite (persistante, jouable
           pendant qu'on navigue dans le sport). Écran étroit → navigation normale.
           CONTRAT : toute page enfant de MainLayout DOIT accepter la prop `embedded`
           (racine <component :is="embedded ? 'div' : 'q-page'"> + .X-page.embedded
           { min-height: 0 }), sinon elle rend un q-page min-height:100vh dans un volet
           en calc(100vh-50px) → double scroll. -->
      <div v-if="isCockpit" class="home-cockpit">
        <section class="pane pane-sport" aria-label="Sport">
          <!-- Sur un deep-link/reload direct sur /aventure en cockpit, on NE monte PAS
               le composant à gauche (le watch rebascule sur / juste après) → évite un
               double montage transitoire d'AventurePage (gauche + volet droit). -->
          <router-view v-slot="{ Component }">
            <component :is="Component" v-if="!aventureOnLeft" embedded />
          </router-view>
        </section>
        <section class="pane pane-game" aria-label="Aventure">
          <!-- Volet jeu : Aventure par défaut, ou un écran jeu profond (carte
               d'expédition, Labyrinthe) ouvert DANS le volet via useGamePanel. -->
          <component :is="gamePaneComponent" embedded />
        </section>
      </div>
      <router-view v-else />
    </q-page-container>
  </q-layout>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useQuasar } from 'quasar';
import VersionBadge from '@/components/VersionBadge.vue';
// Chargés à la demande : le volet jeu n'existe qu'en cockpit → un téléphone ne
// télécharge jamais ces (gros) chunks via le layout.
const AventurePage = defineAsyncComponent(() => import('@/pages/AventurePage.vue'));
const ExpeditionPage = defineAsyncComponent(() => import('@/pages/ExpeditionPage.vue'));
import { useAuthStore } from '@/stores/auth';
import { useProfileStore } from '@/stores/profile';
import { useFriendsStore } from '@/stores/friends';
import { useFriendBossStore } from '@/stores/friendBoss';
import { bossTitle } from '@/lib/friendBoss';
import { isStayStrong } from '@/lib/stayStrong';
import { useInstallPrompt } from '@/composables/useInstallPrompt';
import { useGamePanel } from '@/composables/useGamePanel';
import { useAutoUpEngine } from '@/composables/useAutoUp';

const $q = useQuasar();
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
// ⚙️ Montées automatiques (réglées sur la Base) : le moteur tourne partout sous ce layout.
useAutoUpEngine();
const friends = useFriendsStore();
const friendBoss = useFriendBossStore();
// Recalculé à chaque rechargement du store (ouverture, cloche) : une invitation a 24 h de vie.
const bossInvites = computed(() => (friendBoss.loaded ? friendBoss.invitations(Date.now()) : []));
const notifTotal = computed(() => friends.notifCount + bossInvites.value.length);
function goBoss() {
  void router.push('/boss-amis');
}
const profileStore = useProfileStore();
const { isIOS, isStandalone, hasNativePrompt, promptInstall } = useInstallPrompt();

// Proposer l'installation tant que l'app n'est pas déjà lancée en standalone.
const showInstall = computed(() => !isStandalone.value);

async function installApp() {
  if (hasNativePrompt.value) {
    const outcome = await promptInstall();
    if (outcome === 'accepted') {
      $q.notify({ type: 'positive', message: 'Application installée.' });
    }
    return;
  }
  // Pas d'invite native (iOS Safari, ou critères non réunis) → instructions.
  const message = isIOS
    ? "Dans Safari : appuie sur le bouton Partager (carré avec une flèche), puis « Sur l'écran d'accueil »."
    : "Ouvre le menu de ton navigateur (⋮), puis « Installer l'application » ou « Ajouter à l'écran d'accueil ».";
  $q.dialog({ title: "Installer l'application", message, ok: { label: 'Compris', flat: true } });
}

// ── Cockpit 2 volets (Z Fold déplié / grand écran quasi-carré) ──
// Actif quand largeur ET hauteur ≥ seuil (téléphone en paysage exclu, hauteur < 600).
// On lit `$q.screen` (réactif, resize déjà géré par Quasar) plutôt qu'un listener maison.
// Volet droit = AVENTURE épinglée persistante ; volet gauche = l'écran sport courant.
const WIDE_MIN = 600;
// « Rester fort » : une seule colonne, sans volet de jeu, et un menu réduit.
const simple = computed(() => isStayStrong(profileStore.profile));
const isCockpit = computed(
  () => !simple.value && $q.screen.width >= WIDE_MIN && $q.screen.height >= WIDE_MIN,
);

// Composant du volet jeu (droite) : Aventure, ou un écran jeu profond (carte
// d'expédition, Labyrinthe) ouvert DANS le volet via useGamePanel (Étape 2 cockpit).
const { view: gameView, cockpit } = useGamePanel();
// Le composable ne connaît pas l'écran : on lui publie l'état du cockpit (cf. openPath).
watch(isCockpit, (v) => (cockpit.value = v), { immediate: true });
// ⚠️ Le volet jeu n'existe QUE sous ce layout : sur un écran plein écran (carte
// d'expédition, Labyrinthe, séance…) le layout est démonté. Laisser `cockpit` à vrai faisait
// croire à `openPath` qu'un volet droit attendait — il ne posait qu'un `?tab=` sur la route
// courante, et rien ne s'ouvrait (signalé : « prêt pour l'ascension » fermait l'animation
// sans mener nulle part).
onUnmounted(() => (cockpit.value = false));
const GAME_PANES = {
  aventure: AventurePage,
  expedition: ExpeditionPage,
};
const gamePaneComponent = computed(() => GAME_PANES[gameView.value]);

onMounted(() => {
  const uid = auth.user?.id;
  if (!uid) return;
  friends.fetchMine(uid).catch(() => undefined);
  // ⚠️ Les propositions de DÉFI PARTAGÉ aussi : `notifCount` les compte (badge de la
  // cloche), mais elles n'étaient chargées que par FriendsPage — il fallait donc déjà
  // être sur la page qui les affiche pour apprendre qu'on avait été invité. La boucle
  // ne pouvait pas se fermer (mesuré : zéro défi partagé créé depuis la livraison).
  friends.fetchShared(uid).catch(() => undefined);
  friendBoss.fetchMine().catch(() => undefined);
});

// En cockpit, l'Aventure est déjà affichée à droite → si on route vers /aventure
// (menu, tuile, deep-link), on rebascule sur l'accueil pour ne pas la dupliquer à
// gauche. `immediate` couvre le deep-link direct sur /aventure en grand écran. Hors
// cockpit, /aventure s'ouvre normalement en plein écran.
const aventureOnLeft = computed(() => isCockpit.value && route.path === '/aventure');
watch(
  aventureOnLeft,
  (hit) => {
    if (hit) void router.replace({ path: '/', query: route.query });
  },
  { immediate: true },
);

// 🏠 BOUTON ACCUEIL, plus un retour arrière (v0.905 ; signalé : « le bouton retour se perd
// dans les pages qu'il a parcourues »).
//
// ⚠️ TOUTES les pages de ce layout sont des DESTINATIONS PLATES du menu ou de l'accueil —
// Stats, Agenda, Amis, Aventure, Défis… La seule qui ait un parent (`/friends/:id`) porte
// SON PROPRE ‹ vers `/friends`. Il n'y a donc aucune hiérarchie à remonter ici : un retour
// arrière ne faisait que rejouer la promenade dans le menu, et on s'y perdait.
//
// ⚠️ On ne perd rien : le geste « retour » du système (bouton Android, balayage, flèche du
// navigateur) reste là pour l'historique. Le bouton de l'app, lui, dit enfin ce qu'il fait —
// une flèche qui ne recule pas mentirait, d'où la MAISON.
const showBack = computed(() => route.path !== '/');

async function goHome() {
  await router.push('/');
}
async function goProfile() {
  await router.push('/profile');
}
async function goSettings() {
  await router.push('/settings');
}
async function goChallenges() {
  await router.push('/challenges');
}
async function goStayStrong() {
  await router.push('/rester-fort');
}
async function goHistory() {
  await router.push('/history');
}
async function goBody() {
  await router.push('/body');
}
async function goTrophies() {
  await router.push('/trophies');
}
async function goFriends() {
  await router.push('/friends');
}
// À l'ouverture : on RAFRAÎCHIT d'abord (les demandes arrivées depuis le montage
// n'étaient pas visibles), puis on acquitte les acceptations. Les demandes reçues,
// elles, restent tant qu'on n'y a pas répondu.
function onNotifOpen() {
  const uid = auth.user?.id;
  if (!uid) return;
  void friends.fetchShared(uid).catch(() => undefined); // une réponse a pu tomber depuis
  void friendBoss.fetchMine().catch(() => undefined);
  friends
    .fetchMine(uid)
    .catch(() => undefined)
    .finally(() => {
      friends.markAcceptedSeen();
      friends.markSharedAnswersSeen(); // les réponses sont AFFICHÉES ici, donc acquittées ici
    });
}
const friendPseudo = (id: string) =>
  friends.accepted.find((v) => v.userId === id)?.pseudo ?? 'Un ami';
async function answer(otherId: string, accept: boolean) {
  const uid = auth.user?.id;
  if (!uid) return;
  try {
    await friends.respond(uid, otherId, accept);
    $q.notify({ type: 'positive', message: accept ? 'Ami ajouté !' : 'Demande refusée.' });
  } catch {
    $q.notify({ type: 'negative', message: 'Échec.' });
  }
}
async function goLeaderboard() {
  await router.push('/leaderboard');
}
async function goFormulas() {
  await router.push('/formulas');
}
async function goLab() {
  await router.push('/labo');
}
async function logout() {
  await auth.signOut();
  profileStore.reset();
  await router.push('/login');
}
</script>

<style scoped lang="scss">
/* Actions Accepter/Refuser dans la notification d'ami. */
.nf-acts {
  display: flex;
  gap: 2px;
}

.app-header {
  background: var(--bg);
  color: var(--text);
  border-bottom: 1px solid var(--line);
}
/* « Rester fort » : cibles de 56 px, l'en-tête compris. */
.menu-big {
  min-width: 56px;
  min-height: 56px;
}
.brand {
  font-weight: 700;
  letter-spacing: 3px;
  color: var(--accent);
  font-size: 22px;
  cursor: pointer;
}
/* Cockpit 2 volets : SPORT | AVENTURE, chacun défilant indépendamment sous le header. */
.home-cockpit {
  display: flex;
  min-height: 0;
  padding: 0;
  background: var(--bg);
}
.home-cockpit .pane {
  flex: 1 1 0;
  min-width: 0;
  height: calc(100vh - 50px);
  overflow-y: auto;
  overscroll-behavior: contain;
}
.home-cockpit .pane-game {
  border-left: 1px solid var(--line);
}
</style>
