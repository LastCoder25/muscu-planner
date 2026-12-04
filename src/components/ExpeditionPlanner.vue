<template>
  <!-- 🪄 LE PLANIFICATEUR D'EXPÉDITIONS (2026-10-11, demandé) : on règle la chance de réussite
       voulue et ce qu'on optimise, il propose les départs possibles avec les effectifs libres ;
       on en lance un, ou tous. Le calcul est fait par `useExpeditionPlanner`.
       ⚠️ DEUX PANNEAUX (2026-10-11, demandé) : `section="plan"` propose les expéditions,
       `section="repart"` répartit l'effectif sur la base et les lieux tenus. Même composable
       (réglages partagés : réussite visée, héros), deux calculs et deux résultats distincts. -->
  <div class="xp-plan">
    <p v-if="section === 'repart'" class="pl-note">
      Redistribue ton héros et tes champions de zéro pour attaquer au mieux : les plus forts là d’où
      ils rejoignent le plus vite le reste de l’île en attaque combinée. La garde des lieux reste
      aux miliciens.
    </p>
    <!-- 🎯 Les objectifs du jour : la progression se lit ici, là où l'on lance ses vagues. -->
    <DailyObjectives
      v-if="section === 'plan' && daily?.length"
      :states="daily"
      :reward="dailyReward ?? undefined"
    />
    <!-- 🪄 PRIORITÉS DANS L'ORDRE CLIQUÉ (demandé, 1 à 4) : la 1re est servie d'abord, la suivante
         avec ce qui reste (effectifs, lieux, consommables). -->
    <div v-if="section === 'plan'" class="pl-row">
      <div class="pl-modes" role="group" aria-label="Optimiser, dans l’ordre de priorité">
        <button
          v-for="m in MODES"
          :key="m.id"
          type="button"
          class="pl-mode"
          :class="{ on: modes.includes(m.id) }"
          :aria-pressed="modes.includes(m.id)"
          :data-test="`mode-${m.id}`"
          @click="toggleMode(m.id)"
        >
          <span class="pm-emo">{{ m.emo }}</span>
          <span class="pm-title">{{ m.title }}</span>
          <span class="pm-sub">{{ m.sub }}</span>
          <span
            v-if="modes.includes(m.id)"
            class="pm-rank"
            :aria-label="`priorité ${modes.indexOf(m.id) + 1}`"
            >{{ RANKS[modes.indexOf(m.id)] }}</span
          >
        </button>
      </div>
      <p class="pl-lab pl-help" data-test="modes-help">
        Touche dans l’ordre voulu : la 1re est servie en priorité, la suivante avec ce qui reste.
      </p>
    </div>

    <!-- ⚙️ LES RÉGLAGES, REGROUPÉS (2026-12-05, demandé : épurer) : une seule carte au lieu de six
         rangées ; les options facultatives sont des pastilles sur UNE rangée, leur explication
         n'apparaît que quand on les allume. -->
    <div v-if="section === 'plan'" class="pl-card">
      <div class="pl-row">
        <span class="pl-lab">🎯 Réussite au moins</span>
        <!-- Les cinq seuils sur UNE ligne, à toutes les largeurs (colonnes égales, pas de retour). -->
        <div class="pl-chips pl-fit">
          <button
            v-for="t in THRESHOLDS"
            :key="t"
            type="button"
            class="pl-chip"
            :class="{ on: threshold === t }"
            :aria-pressed="threshold === t"
            @click="threshold = t"
          >
            {{ t }} %
          </button>
        </div>
      </div>
      <!-- Les options facultatives (toutes éteintes par défaut). -->
      <div class="pl-row">
        <span class="pl-lab">Inclure aussi</span>
        <div class="pl-chips">
          <!-- 🏰 Les points de contrôle ENNEMIS (hors forteresse) : en prendre un poste des champions. -->
          <button
            type="button"
            class="pl-chip"
            :class="{ on: withControls }"
            :aria-pressed="withControls"
            data-test="with-controls"
            title="Proposer aussi les points de contrôle ennemis, forteresse exceptée"
            @click="withControls = !withControls"
          >
            🏰 Points ennemis
          </button>
          <!-- ⚔️ Les armées ennemies EN MARCHE (le rendez-vous bouge à chaque minute). -->
          <button
            type="button"
            class="pl-chip"
            :class="{ on: withArmies }"
            :aria-pressed="withArmies"
            data-test="with-armies"
            title="Proposer aussi d'intercepter les armées ennemies en marche"
            @click="withArmies = !withArmies"
          >
            ⚔️ En marche
          </button>
          <!-- 🎖️ Les QUÊTES personnelles : le champion part en tête, sans le héros. -->
          <button
            type="button"
            class="pl-chip"
            :class="{ on: withQuests }"
            :aria-pressed="withQuests"
            data-test="with-quests"
            title="Faire avancer les quêtes personnelles : le champion de la quête part en tête, sans le héros"
            @click="withQuests = !withQuests"
          >
            🎖️ Quêtes
          </button>
        </div>
        <p v-if="withControls" class="pl-note" data-test="with-controls-note">
          🏰 Les champions qui prennent un point y restent en garnison (les places du point, au
          plus) ; le héros rentre toujours.
        </p>
        <p v-if="withArmies" class="pl-note" data-test="with-armies-note">
          ⚔️ Une armée avance pendant qu'on la rejoint : le plan vise le point où on la croise, et
          n'écarte que les équipes qui arriveraient trop tard. Sa durée est celle de ce rendez-vous
          à l'instant du calcul.
        </p>
        <p v-if="withQuests" class="pl-note" data-test="with-quests-note">
          🎖️ Chaque champion qui a une quête non terminée part EN TÊTE, sans le héros (sa victoire
          n'est comptée qu'ainsi), sur le lieu qui compte le plus proche où l'équipe passe le seuil.
        </p>
      </div>
      <!-- 🎒 LES CONSOMMABLES DANS LES SIMULATIONS (demandé) : on coche ceux qu'on accepte
           d'engager ; une expédition n'en emporte que si son effectif ne passe pas le seuil
           (attaque et embuscades), et alors le minimum, tant qu'il en reste en stock — son
           🎯 % et son trajet les comptent. Rien de coché = aucun. -->
      <div v-if="supplyStock.length" class="pl-row">
        <!-- Replié par défaut (demandé) : l'en-tête dit combien sont engagés, les cochés comptent
             même repliés. -->
        <button
          type="button"
          class="pl-fold"
          :aria-expanded="suppliesOpen"
          aria-controls="pl-supplies"
          data-test="supplies-toggle"
          @click="suppliesOpen = !suppliesOpen"
        >
          <span>🎒 Consommables · {{ engagedLabel }}</span>
          <span aria-hidden="true">{{ suppliesOpen ? '▴' : '▾' }}</span>
        </button>
        <div v-if="suppliesOpen" id="pl-supplies" class="pl-chips" data-test="supplies-body">
          <button
            v-for="s in supplyStock"
            :key="s.id"
            type="button"
            class="pl-chip"
            :class="{ on: s.on }"
            :aria-pressed="s.on"
            :title="`${s.def.name} — ${s.def.what}`"
            @click="toggleSupply(s.id)"
          >
            {{ s.def.emoji }} {{ s.def.name }} <span class="pl-n">×{{ s.n }}</span>
          </button>
        </div>
      </div>
    </div>
    <p v-if="section === 'plan'" class="pl-pool">
      👥 {{ poolInfo.base }} champion{{ poolInfo.base > 1 ? 's' : '' }} libre{{
        poolInfo.base > 1 ? 's' : ''
      }}
      à la base<template v-if="withGarrisons">
        · {{ poolInfo.garrison }} en garnison prêt{{ poolInfo.garrison > 1 ? 's' : '' }}</template
      ><template v-if="withHero && heroFree"> · 🧝 héros</template>
    </p>
    <!-- 🚀 Départ automatique : au calcul terminé, tout part sans relecture. Éteint par défaut. -->
    <div v-if="section === 'plan'" class="pl-auto">
      <button
        type="button"
        class="pl-switch"
        :class="{ on: autoLaunch }"
        :aria-pressed="autoLaunch"
        data-test="auto-launch"
        title="Les expéditions proposées partent dès que le calcul est fini, sans que tu les relises"
        @click="autoLaunch = !autoLaunch"
      >
        <span class="ps-track" aria-hidden="true"><span class="ps-knob" /></span>
        <span class="ps-txt">🚀 Lancer dès que c’est calculé</span>
      </button>
      <p v-if="autoLaunch" class="pl-note" data-test="auto-launch-note">
        Les départs ne s’annulent pas : relis tes réglages (réussite, consommables) avant de
        calculer.
      </p>
    </div>
    <div class="pl-gos">
      <button
        v-if="section === 'plan'"
        type="button"
        class="pl-go"
        :disabled="running || !!launching"
        @click="compute"
      >
        <span v-if="running">⏳ Calcul… {{ Math.round(progress * 100) }} %</span>
        <span v-else-if="sending" data-test="sending"
          >🚀 Départs… {{ sending.done }} / {{ sending.total }}</span
        >
        <span v-else
          >🪄
          {{
            rows
              ? autoLaunch
                ? 'Recalculer et lancer'
                : 'Recalculer'
              : autoLaunch
                ? 'Proposer et lancer'
                : 'Proposer des expéditions'
          }}</span
        >
      </button>
      <!-- 🧭 RÉPARTIR : placer tout l’effectif (base, lieux tenus, forteresse) pour couvrir
           l’île ; le 🪄 part ensuite de ces garnisons. -->
      <button
        v-else
        type="button"
        class="pl-go"
        :disabled="repoRunning"
        title="Répartir tout ton effectif sur la base et tes lieux tenus pour couvrir l’île"
        @click="onRepartir"
      >
        <span v-if="repoRunning">⏳ Calcul…</span>
        <span v-else>👥 {{ repoTeams ? 'Recalculer' : 'Répartir l’effectif' }}</span>
      </button>
    </div>
    <!-- 🏥 Des champions à l'infirmerie : on propose de les soigner pour les inclure (demandé). -->
    <div v-if="section === 'repart' && healAsk && repoHealable.advs.length" class="pl-heal">
      <p class="ph-txt">
        🏥 À l’infirmerie : {{ repoHealable.advs.map((a) => a.name).join(', ') }}. Les soigner pour
        les inclure dans la répartition ?
      </p>
      <div class="ph-btns">
        <button
          type="button"
          class="pl-go"
          :disabled="!repoHealable.afford || repoRunning"
          :title="
            repoHealable.afford ? '' : `Il te manque ${repoHealable.cost - repoHealable.gold} 🪙`
          "
          @click="chooseHeal(true)"
        >
          ⛑️ Soigner et répartir · {{ repoHealable.cost }} 🪙
        </button>
        <button type="button" class="pl-chip" @click="chooseHeal(false)">
          Les laisser à l’infirmerie
        </button>
      </div>
      <p v-if="!repoHealable.afford" class="ph-miss">
        Pas assez d’or : il te manque {{ repoHealable.cost - repoHealable.gold }} 🪙.
      </p>
    </div>
    <div v-if="section === 'plan' && running" class="pl-bar">
      <div class="pl-fill" :style="{ width: Math.round(progress * 100) + '%' }" />
    </div>

    <!-- ✅ Tout est parti : pas de liste, juste ce qui s'est passé. -->
    <output
      v-if="section === 'plan' && !running && !sending && !rows && sentCount"
      class="pl-sent"
      data-test="all-sent"
    >
      ✅ {{ sentCount }} expédition{{ sentCount > 1 ? 's' : '' }}
      {{ sentCount > 1 ? 'sont parties' : 'est partie' }}.
    </output>
    <template v-if="section === 'plan' && rows && !running">
      <p
        v-if="!rows.length && modes.length === 1 && modes[0] === 'harvest' && nothingToPlan"
        class="pl-empty"
      >
        Aucun lieu de récolte à visiter sur la carte.
      </p>
      <p v-else-if="!rows.length && modes.includes('rifts') && nothingToPlan" class="pl-empty">
        Aucune faille ouverte à attaquer sur la carte.
      </p>
      <p v-else-if="!rows.length" class="pl-empty">
        Aucune expédition n’atteint {{ threshold }} % avec les effectifs libres.
      </p>
      <template v-else>
        <div ref="sumEl" class="pl-sum">
          <span class="pl-pill">{{ rows.length }} expédition{{ rows.length > 1 ? 's' : '' }}</span>
          <span class="pl-pill">👥 {{ engaged }}</span>
          <span class="pl-pill">⏱️ {{ fmt(longest) }} au plus</span>
          <span v-if="totalXp" class="pl-pill">⭐ {{ totalXp }} XP</span>
        </div>
        <button type="button" class="pl-all" :disabled="!!launching" @click="launchAll">
          {{ launching === '*' ? '⏳ Départs…' : `🚀 Tout lancer (${rows.length})` }}
        </button>
        <div class="pl-list">
          <div v-for="r in rows" :key="r.key" class="pl-tile">
            <div class="pt-head">
              <span class="pt-emo" aria-hidden="true">{{ poiEmo(r.poi) }}</span>
              <span class="pt-name">{{ poiLabel(r.poi) }}</span>
              <span class="pt-rank" :style="{ '--rk': rankOf(r.poi).color }">
                {{ rankOf(r.poi).name }} ★{{ rankOf(r.poi).star }}
              </span>
              <span v-if="prioChip(r)" class="pt-prio" data-test="row-prio">{{ prioChip(r) }}</span>
              <span
                v-if="r.quest"
                class="pt-prio"
                data-test="row-quest"
                :title="'Quête : ' + r.quest"
                >{{ r.quest }}</span
              >
            </div>
            <!-- ⚔️ Attaque combinée : un groupe par point de départ, tous arrivent ensemble. -->
            <template v-if="r.wings">
              <span class="pt-comb">⚔️ Attaque combinée — tout le monde arrive ensemble</span>
              <div v-for="(w, i) in r.wings" :key="i" class="pt-team">
                <span class="pt-from">{{ placeOf(w.from) }}</span>
                <span v-if="w.hero" class="pt-mem hero">🧝 Héros</span>
                <span v-for="a in w.advs" :key="a.id" class="pt-mem">
                  {{ advTitle(a)?.emoji ?? '🗡️' }} {{ a.name }}
                  <span v-if="skillsOf(a)" class="pt-sk" :title="skillsTitle(a)">{{
                    skillsOf(a)
                  }}</span>
                </span>
              </div>
            </template>
            <div v-else class="pt-team">
              <span v-if="r.from" class="pt-from">🏰 depuis {{ poiLabel(r.from) }}</span>
              <span v-if="r.hero" class="pt-mem hero">🧝 Héros</span>
              <span v-for="a in r.advs" :key="a.id" class="pt-mem">
                {{ advTitle(a)?.emoji ?? '🗡️' }} {{ a.name }}
                <span v-if="skillsOf(a)" class="pt-sk" :title="skillsTitle(a)">{{
                  skillsOf(a)
                }}</span>
              </span>
            </div>
            <div class="pt-foot">
              <span class="pt-stat" :class="winClass(r.win)"
                >🎯 {{ Math.round(r.win * 100) }} %</span
              >
              <span class="pt-stat">⏱️ {{ fmt(r.tripMin) }}</span>
              <span v-if="r.xp" class="pt-stat">⭐ {{ r.xp }}</span>
              <span
                v-if="r.supplies.length"
                class="pt-stat pt-sup"
                :title="r.supplies.map((id) => SUPPLIES[id].name).join(' · ')"
                >🎒 {{ r.supplies.map((id) => SUPPLIES[id].emoji).join('') }}</span
              >
            </div>
            <div class="pt-acts">
              <!-- 🔎 OUVRIR (demandé) : le lieu s'affiche comme un envoi manuel, l'équipe proposée
                 déjà cochée — on y choisit les consommables, puis on lance d'ici-là. -->
              <button
                type="button"
                class="pt-open"
                :disabled="!!launching"
                title="Ouvrir comme un envoi manuel : ajuster l’équipe et les consommables"
                @click="emit('open', r)"
              >
                🔎 Ouvrir
              </button>
              <button type="button" class="pt-go" :disabled="!!launching" @click="launch(r)">
                {{ launching === r.key ? '⏳' : 'Lancer' }}
              </button>
            </div>
          </div>
        </div>
      </template>
      <p v-if="unreachable.length" class="pl-note">
        {{ unreachable.length }} lieu{{ unreachable.length > 1 ? 'x' : '' }} hors de portée à
        {{ threshold }} % avec ce qui reste.
      </p>
    </template>
    <p v-if="section === 'repart' && (repoMissing.hero || repoMissing.advs.length)" class="pl-miss">
      ⏳ Pas encore disponibles :
      <template v-if="repoMissing.hero"
        >🧝 héros<template v-if="repoMissing.advs.length">, </template></template
      >{{ repoMissing.advs.map((a) => a.name).join(', ') }} — ils restent là où ils sont attendus
      (⏳), et « Répartir » place les autres autour d’eux.
    </p>
    <template v-if="section === 'repart' && repoTeams && !repoRunning">
      <p v-if="!repoTeams.length" class="pl-empty">Personne n’est disponible à répartir.</p>
      <template v-else>
        <div class="pl-list">
          <div v-for="g in repoTeams" :key="g.key" class="pl-tile spot">
            <div class="pt-head">
              <span class="pt-name">{{ placeOf(g.spot) }}</span>
            </div>
            <div class="pt-team">
              <span
                v-if="g.hero"
                class="pt-mem hero"
                :class="{ fixed: g.fixed.has(DEPLOY_HERO_ID) }"
                :title="g.fixed.has(DEPLOY_HERO_ID) ? FIXED_TITLE : undefined"
              >
                <template v-if="g.fixed.has(DEPLOY_HERO_ID)">⏳ </template>🧝 Héros
              </span>
              <span
                v-for="a in g.advs"
                :key="a.id"
                class="pt-mem"
                :class="{ fixed: g.fixed.has(a.id) }"
                :title="g.fixed.has(a.id) ? FIXED_TITLE : undefined"
              >
                <template v-if="g.fixed.has(a.id)">⏳ </template>{{ advTitle(a)?.emoji ?? '🗡️' }}
                {{ a.name }}
                <span v-if="skillsOf(a)" class="pt-sk" :title="skillsTitle(a)">{{
                  skillsOf(a)
                }}</span>
              </span>
            </div>
          </div>
        </div>
        <p v-if="!repoMoves.length" class="pl-empty">✅ Tout le monde est déjà à sa place.</p>
        <template v-else>
          <p class="pl-lab">Les trajets à faire</p>
          <button type="button" class="pl-all" :disabled="!!launching" @click="launchAllMoves">
            {{ launching === '*' ? '⏳ En route…' : '✅ Valider : tout le monde part' }}
          </button>
          <p class="pl-note">
            Tout le monde part d’un coup : les lieux se libèrent avant que les autres arrivent.
          </p>
          <div class="pl-list">
            <div v-for="m in repoMoves" :key="m.key" class="pl-tile mv">
              <div class="pt-head">
                <span class="pt-route">
                  {{ placeOf(m.from) }} <span class="pt-arrow">→</span> {{ placeOf(m.to) }}
                </span>
              </div>
              <div class="pt-team">
                <span v-if="m.hero" class="pt-mem hero">🧝 Héros</span>
                <span v-for="a in m.advs" :key="a.id" class="pt-mem">
                  {{ advTitle(a)?.emoji ?? '🗡️' }} {{ a.name }}
                </span>
              </div>
              <div class="pt-foot">
                <span class="pt-stat">🚶 {{ fmt(m.min) }}</span>
              </div>
            </div>
          </div>
        </template>
        <p class="pl-note">
          Une fois en place, ouvre 🪄 et coche 🏰 Garnisons : les expéditions partiront de ces
          endroits.
        </p>
      </template>
    </template>
    <p v-if="section === 'plan'" class="pl-note">
      Lieux fixes ennemis et armées en marche ne sont proposés que pastille allumée ; sinon ce sont
      des choix à faire lieu par lieu.
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { PlannerRow, useExpeditionPlanner } from '@/composables/useExpeditionPlanner';
import { advRuneSkills, advTitle, type Adventurer } from '@/lib/adventurers';
import { SKILLS, skillLevelTag } from '@/lib/skillRunes';
import { characterRank } from '@/lib/characterRank';
import { formatDurationMin } from '@/lib/duration';
import { poiDifficultyLevel, poiEmo, poiLabel, type Poi } from '@/lib/expedition';
import type { PlanMode } from '@/lib/expeditionPlanner';
import { DEPLOY_HERO_ID } from '@/lib/deployPlan';
import { SUPPLIES, type SupplyId } from '@/lib/supplies';
import DailyObjectives from '@/components/DailyObjectives.vue';
import { useScrollWhenReady } from '@/composables/useScrollWhenReady';
import type { ObjectiveState } from '@/lib/dailyObjectives';

const props = defineProps<{
  planner: ReturnType<typeof useExpeditionPlanner>;
  /** Le panneau affiché : proposer des expéditions, ou répartir l'effectif. */
  section: 'plan' | 'repart';
  /** 🎯 Les objectifs du jour (état dérivé par la page) ; absent ou vide = pas de tuile. */
  daily?: ObjectiveState[];
  /** Le consommable du jour (versé quand les trois sont atteints). */
  dailyReward?: SupplyId | null;
}>();
const emit = defineEmits<{ open: [row: PlannerRow] }>();
const {
  threshold,
  modes,
  toggleMode,
  nothingToPlan,
  withGarrisons,
  autoLaunch,
  withHero,
  withControls,
  withArmies,
  withQuests,
  supplyStock,
  toggleSupply,
  heroFree,
  poolInfo,
  running,
  progress,
  rows,
  unreachable,
  launching,
  sending,
  sentCount,
  compute,
  launch,
  launchAll,
  repoTeams,
  repoMoves,
  repoRunning,
  repoMissing,
  repoHealable,
  healThenRepartir,
  repartir,
  launchAllMoves,
} = props.planner;

// 📜 Une fois les expéditions générées, l'écran défile : pastilles, « Tout lancer » puis les
// propositions en haut (au lieu de laisser l'utilisateur sous les réglages).
const sumEl = ref<HTMLElement | null>(null);
useScrollWhenReady(running, () => props.section === 'plan' && !!rows.value?.length, sumEl);

const MODES: { id: PlanMode; emo: string; title: string; short: string; sub: string }[] = [
  {
    id: 'events',
    emo: '🗺️',
    title: 'Lieux',
    short: 'Lieux',
    sub: 'le plus possible, le plus vite',
  },
  { id: 'xp', emo: '⭐', title: 'XP des champions', short: 'XP', sub: 'le plus d’XP par heure' },
  {
    id: 'rifts',
    emo: '🕳️',
    title: 'Failles',
    short: 'Failles',
    sub: 'les plus proches, la plus urgente d’abord',
  },
  // 💰 Les lieux de récolte (demandé) : sans cette priorité, « Lieux » les laissait toujours de côté.
  {
    id: 'harvest',
    emo: '💰',
    title: 'Récoltes',
    short: 'Récoltes',
    sub: 'mines, sources, filons, ruines',
  },
];
const RANKS = ['①', '②', '③', '④'];
/** 🎒 Replié au démarrage : le réglage se lit sur l'en-tête sans l'ouvrir. */
const suppliesOpen = ref(false);
const engagedLabel = computed(() => {
  const n = supplyStock.value.filter((s) => s.on).length;
  return n ? `${n} engagé${n > 1 ? 's' : ''}` : 'aucun';
});
/** Pastille de priorité d'une ligne : seulement quand plusieurs priorités sont actives. */
function prioChip(r: PlannerRow): string | null {
  if (modes.value.length < 2 || !r.mode) return null;
  const i = modes.value.indexOf(r.mode);
  const m = MODES.find((x) => x.id === r.mode);
  return i < 0 || !m ? null : `${RANKS[i]} ${m.short}`;
}
const THRESHOLDS = [70, 80, 90, 95, 99];
const FIXED_TITLE = 'Pas disponible : compté ici, il n’est pas déplacé';

/** 🏥 Avant de répartir : des blessés qu'un soin rendrait disponibles ? On demande d'abord. */
const healAsk = ref(false);
function onRepartir() {
  if (repoHealable.value.advs.length) healAsk.value = true;
  else void repartir();
}
function chooseHeal(heal: boolean) {
  healAsk.value = false;
  void (heal ? healThenRepartir() : repartir());
}

/** 🔮 Ses compétences, en pictogrammes (🎓 Mentor, 🧭 Vitesse…) : elles comptent dans le
 *  pronostic, le trajet et l'XP proposés — on voit pourquoi il est dans l'équipe. */
const skillsOf = (a: Adventurer) =>
  advRuneSkills(a)
    .map((k) => SKILLS[k.id].emoji)
    .join('');
const skillsTitle = (a: Adventurer) =>
  advRuneSkills(a)
    .map((k) => `${SKILLS[k.id].name} ${skillLevelTag(k.level)}`)
    .join(' · ');
const rankOf = (p: Poi) => characterRank(poiDifficultyLevel(p));
const fmt = (min: number) => formatDurationMin(min);
const winClass = (w: number) => (w >= 0.9 ? 'good' : w >= 0.7 ? 'ok' : 'bad');
const engaged = computed(() =>
  (rows.value ?? []).reduce((s, r) => s + r.advs.length + (r.hero ? 1 : 0), 0),
);
const longest = computed(() => Math.max(0, ...(rows.value ?? []).map((r) => r.tripMin)));
const totalXp = computed(() => (rows.value ?? []).reduce((s, r) => s + r.xp, 0));

/** 🧭 Un endroit : la base ou le lieu fixe. */
const placeOf = (p: Poi | null) => (p ? `${poiEmo(p)} ${poiLabel(p)}` : '🏠 Base');
</script>

<style scoped lang="scss">
.xp-plan {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 2px 2px 8px;
}
.pl-modes {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.pl-mode {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-height: 64px;
  padding: 8px 10px;
  border-radius: 12px;
  border: 1.5px solid var(--line);
  background: var(--surface);
  color: var(--text);
  text-align: left;
  cursor: pointer;
  &.on {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, var(--surface));
  }
}
.pm-emo {
  font-size: 18px;
}
.pm-title {
  font-weight: 700;
  font-size: 13px;
}
.pm-sub {
  font-size: 11px;
  color: var(--dim);
}
.pl-help {
  margin: 3px 0 0; /* 5 px de gap + 3 = 8 px sous les tuiles */
}
.pm-rank {
  position: absolute;
  top: 5px;
  right: 7px;
  font-size: 18px;
  line-height: 1;
  font-weight: 800;
  color: var(--accent);
}
.pl-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 12px;
  border-radius: 14px;
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--surface) 60%, transparent);
}
.pl-fold {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 44px;
  padding: 0 12px;
  border-radius: 12px;
  border: 1.5px solid var(--line);
  background: var(--surface);
  color: var(--text);
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  text-align: left;
}
.pl-row {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.pl-lab {
  font-size: 12px;
  color: var(--dim);
}
.pl-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
/* Cinq seuils de réussite : une ligne, cinq colonnes égales. */
.pl-fit {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  flex-wrap: nowrap;
  .pl-chip {
    padding: 0;
    text-align: center;
  }
}
.pl-chip {
  min-height: 44px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1.5px solid var(--line);
  background: var(--surface);
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  &.on {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 18%, var(--surface));
  }
  &.off,
  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
}
.pl-go,
.pl-all {
  min-height: 46px;
  border-radius: 12px;
  border: none;
  background: var(--accent);
  color: #15120e;
  font-weight: 800;
  font-size: 14px;
  cursor: pointer;
  &:disabled {
    opacity: 0.6;
    cursor: default;
  }
}
.pl-all {
  background: color-mix(in srgb, var(--accent) 22%, var(--surface));
  color: var(--text);
  border: 1.5px solid var(--accent);
}
.pl-bar {
  height: 6px;
  border-radius: 3px;
  background: var(--line);
  overflow: hidden;
}
.pl-fill {
  height: 100%;
  background: var(--accent);
  transition: width 0.2s;
}
.pl-sum {
  /* Sous l'en-tête fixe quand la page défile jusqu'ici (voir useScrollWhenReady). */
  scroll-margin-top: 64px;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.pl-pill {
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--surface);
  border: 1px solid var(--line);
  font-size: 12px;
  font-weight: 600;
  &.dim {
    color: var(--dim);
  }
  &.ok {
    border-color: #7bc86c;
  }
  &.warn {
    border-color: #ffb23f;
    line-height: 1.3;
  }
}
.pl-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.pl-tile {
  padding: 9px 10px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.pt-head {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.pt-emo {
  font-size: 18px;
}
.pt-name {
  flex: 1;
  min-width: 0;
  font-weight: 700;
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pt-rank {
  flex: none;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1.5px solid var(--rk);
  color: var(--rk);
  font-size: 11px;
  font-weight: 700;
}
.pt-prio {
  flex: none;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--accent) 14%, var(--surface));
  font-size: 11px;
  font-weight: 700;
}
.pt-team {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.pt-comb {
  font-size: 11px;
  font-weight: 700;
  color: #5fd0ff;
}
.pt-sk {
  margin-left: 3px;
  font-size: 11px;
}
.pt-from {
  width: 100%;
  font-size: 11px;
  color: var(--dim);
}
.pt-mem {
  padding: 2px 7px;
  border-radius: 999px;
  background: color-mix(in srgb, #5fd0ff 14%, transparent);
  border: 1px solid color-mix(in srgb, #5fd0ff 45%, transparent);
  font-size: 12px;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  &.hero {
    background: color-mix(in srgb, #2f6bff 20%, transparent);
    border-color: #2f6bff;
  }
  // ⏳ Immobile (en route, à l'infirmerie…) : compté là, pas déplacé.
  &.fixed {
    border-style: dashed;
    opacity: 0.7;
  }
}
.pt-foot {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.pt-acts {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
  gap: 8px;
}
.pt-stat {
  padding: 2px 9px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--text) 5%, transparent);
  font-size: 12px;
  font-weight: 700;
  &.good {
    color: var(--d1);
  }
  &.ok {
    color: var(--d3);
  }
  &.bad {
    color: var(--d4);
  }
}
.pt-open {
  min-height: 44px;
  padding: 0 10px;
  border-radius: 10px;
  border: 1.5px solid var(--line);
  background: transparent;
  color: var(--text);
  font-weight: 700;
  cursor: pointer;
  &:disabled {
    opacity: 0.6;
  }
}
.pt-go {
  min-height: 44px;
  padding: 0 14px;
  border-radius: 10px;
  border: none;
  background: var(--accent);
  color: #15120e;
  font-weight: 800;
  cursor: pointer;
  &:disabled {
    opacity: 0.6;
  }
}
.pl-gos {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}
.pl-tile.mv {
  border-color: color-mix(in srgb, #5fd0ff 55%, var(--line));
}
.pt-route {
  font-weight: 700;
  font-size: 13px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.pt-arrow {
  color: #5fd0ff;
}
.pt-old {
  color: var(--dim);
  font-weight: 600;
}
.pl-miss {
  margin: 0;
  padding: 7px 10px;
  border-radius: 10px;
  font-size: 12px;
  background: color-mix(in srgb, var(--d3) 14%, var(--surface));
  border: 1px solid color-mix(in srgb, var(--d3) 55%, var(--line));
}
.pl-heal {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--d4) 10%, var(--surface));
  border: 1px solid color-mix(in srgb, var(--d4) 50%, var(--line));
}
.ph-txt,
.ph-miss {
  margin: 0;
  font-size: 12.5px;
}
.ph-miss {
  color: var(--d4);
}
.ph-btns {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  > * {
    min-height: 44px;
  }
}
.pl-tile.spot {
  border-color: color-mix(in srgb, #5fd0ff 45%, var(--line));
}
.pt-sup {
  letter-spacing: 1px;
}
.pl-n {
  font-size: 11px;
  color: var(--dim);
  font-weight: 700;
}
.pl-pool,
.pl-empty,
.pl-note {
  font-size: 12px;
  color: var(--dim);
  margin: 0;
}
/* L'explication d'une option allumée : un filet à gauche, discret. */
.pl-row .pl-note,
.pl-auto .pl-note {
  padding-left: 8px;
  border-left: 2px solid var(--accent);
  line-height: 1.4;
}
.pl-empty {
  padding: 0;
  border: 0;
}
.pl-auto {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
/* 🚀 Interrupteur : pilule + curseur, 44 px de haut. */
.pl-switch {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  padding: 0 12px;
  border-radius: 12px;
  border: 1.5px solid var(--line);
  background: var(--surface);
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  &.on {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, var(--surface));
  }
}
.ps-track {
  flex: none;
  position: relative;
  width: 36px;
  height: 20px;
  border-radius: 999px;
  background: var(--line);
  transition: background 0.15s;
}
.ps-knob {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--dim);
  transition:
    transform 0.15s,
    background 0.15s;
}
.pl-switch.on .ps-track {
  background: color-mix(in srgb, var(--accent) 45%, var(--line));
}
.pl-switch.on .ps-knob {
  transform: translateX(16px);
  background: var(--accent);
}
@media (prefers-reduced-motion: reduce) {
  .ps-track,
  .ps-knob {
    transition: none;
  }
}
.pl-sent {
  font-size: 13px;
  font-weight: 700;
  color: var(--d1);
  margin: 0;
}
</style>
