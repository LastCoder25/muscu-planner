<template>
  <component :is="embedded ? 'div' : 'q-page'" class="home-page" :class="{ embedded }">
    <header class="home-head">
      <div>
        <div class="text-dim text-caption">Salut</div>
        <h1 class="home-name font-display">
          {{ profileStore.profile?.identity.name || 'Athlète' }}
        </h1>
      </div>

      <!-- Panneau météo (tap sur la ligne) : lieu (ma position / favoris / recherche),
           actuel, heure par heure PAR JOUR, 10 jours. « Je sors maintenant ou plus tard ? » -->
      <q-dialog v-model="weatherOpen" position="bottom">
        <q-card class="wx-card">
          <!-- Lieu : ma position, favoris ★, recherche -->
          <div class="wx-places">
            <button
              class="wx-chip"
              :class="{ on: !place }"
              type="button"
              @click="selectPlace(null)"
            >
              📍 Ma position
            </button>
            <button
              v-for="f in favorites"
              :key="f.id"
              class="wx-chip"
              :class="{ on: place?.id === f.id }"
              type="button"
              @click="selectPlace(f)"
            >
              ★ {{ f.name }}
            </button>
            <button
              class="wx-chip ghost"
              :class="{ on: searchOpen }"
              type="button"
              @click="toggleSearch"
            >
              🔍 Ville
            </button>
          </div>
          <div v-if="searchOpen" class="wx-search">
            <input
              ref="searchEl"
              v-model="query"
              class="wx-input"
              type="search"
              placeholder="Rechercher une ville…"
              autocomplete="off"
              @input="onQuery"
            />
            <div v-if="results.length" class="wx-results">
              <button
                v-for="r in results"
                :key="r.id"
                class="wx-result"
                type="button"
                @click="pickPlace(r)"
              >
                <span class="wx-r-name">{{ placeLabel(r) }}</span>
                <span v-if="r.country" class="wx-r-c">{{ r.country }}</span>
              </button>
            </div>
            <div v-else-if="query.trim().length >= 2 && !searching" class="wx-empty">
              Aucune ville trouvée.
            </div>
          </div>

          <template v-if="weather">
            <!-- Actuel -->
            <div class="wx-head">
              <span class="wx-big">{{ weather.current.emoji }}</span>
              <div class="wx-main">
                <div class="wx-temp font-display">{{ weather.current.tempC }}°</div>
                <div class="wx-lbl">
                  {{ weather.current.label }}<template v-if="city"> · {{ city }}</template>
                </div>
              </div>
              <button
                v-if="place"
                class="wx-icbtn"
                :class="{ fav: isFavorite(place) }"
                type="button"
                :aria-label="isFavorite(place) ? 'Retirer des favoris' : 'Ajouter aux favoris'"
                :title="isFavorite(place) ? 'Retirer des favoris' : 'Ajouter aux favoris'"
                @click="toggleFavorite(place)"
              >
                {{ isFavorite(place) ? '★' : '☆' }}
              </button>
              <button
                class="wx-icbtn"
                type="button"
                :disabled="weatherLoading"
                aria-label="Actualiser"
                title="Actualiser"
                @click="refreshWeather"
              >
                <q-icon name="refresh" size="20px" :class="{ spin: weatherLoading }" />
              </button>
            </div>
            <div class="wx-stats">
              <div class="wx-stat">
                <span class="wx-k">Ressenti</span>
                <span class="wx-v font-display">{{ weather.current.feelsLikeC }}°</span>
              </div>
              <div class="wx-stat">
                <span class="wx-k">Vent</span>
                <span class="wx-v font-display">{{ weather.current.windKmh }} km/h</span>
              </div>
              <div class="wx-stat">
                <span class="wx-k">Pluie</span>
                <span class="wx-v font-display">{{ weather.current.precipMm }} mm</span>
              </div>
            </div>

            <!-- Onglets : heure par heure (par jour) / N jours -->
            <div class="wx-tabs">
              <button
                class="wx-tab"
                :class="{ on: tab === 'hours' }"
                type="button"
                @click="tab = 'hours'"
              >
                Heure par heure
              </button>
              <button
                class="wx-tab"
                :class="{ on: tab === 'days' }"
                type="button"
                @click="tab = 'days'"
              >
                {{ weather.days.length }} jours
              </button>
              <button
                class="wx-tab"
                :class="{ on: tab === 'rel' }"
                type="button"
                @click="tab = 'rel'"
              >
                Fiabilité
              </button>
            </div>

            <template v-if="tab === 'hours'">
              <div class="wx-daystrip">
                <button
                  v-for="d in weather.days"
                  :key="d.date"
                  class="wx-dchip"
                  :class="{ on: selDay === d.date }"
                  type="button"
                  @click="selDay = d.date"
                >
                  <span class="wx-dchip-l">{{ dayLabel(d.date, todayIso) }}</span>
                  <span class="wx-dchip-ic">{{ dig(d).emoji }}</span>
                  <span class="wx-dchip-t">{{ d.maxC }}°</span>
                  <span class="wx-conf" :class="conf(d.date).level" :title="conf(d.date).label"
                    >±{{ conf(d.date).tempC }}°</span
                  >
                </button>
              </div>
              <!-- Plage horaire : presets + bornes perso (préférence persistée). -->
              <div class="wx-range">
                <div class="wx-range-chips">
                  <button
                    v-for="p in HOUR_PRESETS"
                    :key="p.id"
                    class="wx-chip"
                    :class="{ on: activePreset === p.id }"
                    type="button"
                    @click="applyPreset(p)"
                  >
                    {{ p.label }}
                  </button>
                  <span class="wx-range-lbl">{{ hourRangeLabel }}</span>
                </div>
                <div class="wx-range-sel">
                  <label
                    >De
                    <select
                      class="wx-sel"
                      :value="hourFrom"
                      @change="onFrom(Number(($event.target as HTMLSelectElement).value))"
                    >
                      <option v-for="h in HOURS_24" :key="h" :value="h">
                        {{ String(h).padStart(2, '0') }}h
                      </option>
                    </select>
                  </label>
                  <label
                    >à
                    <select
                      class="wx-sel"
                      :value="hourTo"
                      @change="onTo(Number(($event.target as HTMLSelectElement).value))"
                    >
                      <option v-for="h in HOURS_24" :key="h" :value="h">
                        {{ String(h).padStart(2, '0') }}h
                      </option>
                    </select>
                  </label>
                </div>
              </div>
              <div class="wx-list">
                <!-- ⚠️ La ligne dit si le créneau est BON POUR SORTIR, pas seulement quel
                     temps il fait. Rouge = déconseillé, orange = passable, et le MOTIF est
                     écrit : « orage », « 33 °C ressentis », « pluie 70 % ». Une couleur
                     sans raison laisse deviner, et on devine mal. -->
                <div
                  v-for="h in dayHours"
                  :key="h.hour"
                  class="wx-row"
                  :class="'out-' + outdoor(h).verdict"
                >
                  <span class="wx-row-h">{{ h.hour }}</span>
                  <span class="wx-row-ic">{{ h.emoji }}</span>
                  <span class="wx-row-t font-display">{{ h.tempC }}°</span>
                  <span class="wx-row-r" :class="{ wet: h.rainPct >= 40 }"
                    >💧 {{ h.rainPct }}%</span
                  >
                  <span class="wx-row-w">💨 {{ h.windKmh }}</span>
                  <span v-if="outdoor(h).reason" class="wx-row-bad">{{ outdoor(h).reason }}</span>
                </div>
                <div v-if="!dayHours.length" class="wx-empty">
                  Aucune heure dans la plage {{ hourRangeLabel }} pour ce jour.
                </div>
              </div>
            </template>

            <div v-else-if="tab === 'days'" class="wx-list">
              <button
                v-for="d in weather.days"
                :key="d.date"
                class="wx-row wx-row-day"
                type="button"
                @click="openDay(d.date)"
              >
                <span class="wx-row-h">{{ dayLabel(d.date, todayIso) }}</span>
                <span class="wx-row-ic">{{ dig(d).emoji }}</span>
                <span class="wx-row-t font-display"
                  >{{ d.maxC }}° <small>/ {{ d.minC }}°</small></span
                >
                <span class="wx-row-r" :class="{ wet: dig(d).rainPct >= 40 }">💧 {{ dig(d).rainPct }}%</span>
                <span class="wx-row-w">💨 {{ d.windKmh }}</span>
                <span class="wx-row-brief">
                  <span class="wx-conf" :class="conf(d.date).level"
                    >{{ conf(d.date).label }} · ±{{ conf(d.date).tempC }}°</span
                  >
                  <span v-if="dig(d).briefWet" class="wx-brief-rain"
                    >🌧️ brève pluie {{ dig(d).briefWet }}</span
                  >
                </span>
              </button>
            </div>

            <!-- Fiabilité des sources : prévu (runs passés) vs réalisé (ERA5), par modèle
                 et par horizon. Calculé à la demande, cache 24 h par lieu. -->
            <div v-else class="wx-rel">
              <div v-if="relLoading" class="wx-empty wx-loading">
                <q-spinner color="primary" size="22px" />
                <div class="wx-rel-note">Reconstruction de 45 jours de prévisions…</div>
              </div>
              <div v-else-if="relError" class="wx-empty">
                Comparaison indisponible pour le moment.
              </div>
              <template v-else-if="relResult">
                <div class="wx-rel-best">
                  <span v-for="l in LEADS" :key="l" class="wx-rel-bchip">
                    <span class="wx-rel-bl">J+{{ l }}</span>
                    <b>{{ relResult.best[l] ? modelLabel(relResult.best[l]!) : '—' }}</b>
                  </span>
                </div>
                <div class="wx-leadstrip">
                  <button
                    v-for="l in LEADS"
                    :key="l"
                    class="wx-dchip wx-lchip"
                    :class="{ on: relLead === l }"
                    type="button"
                    @click="relLead = l"
                  >
                    J+{{ l }}
                  </button>
                </div>
                <div class="wx-list">
                  <div
                    v-for="r in relRows"
                    :key="r.model"
                    class="wx-rrow"
                    :class="{ top: r.model === relResult.best[relLead] }"
                  >
                    <div class="wx-rrow-head">
                      <span class="wx-rrow-m">{{ modelLabel(r.model) }}</span>
                      <span class="wx-rrow-s font-display" :class="scoreClass(r.score)">{{
                        r.score == null ? '—' : r.score + ' %'
                      }}</span>
                    </div>
                    <div class="wx-rrow-stats">
                      <span
                        >🌡️ ±{{ r.tMae }}° <small>{{ fmtBias(r.tBias) }}</small></span
                      >
                      <span
                        >💧 {{ Math.round(r.rainHit * 100) }} %
                        <small>±{{ r.rainMae }} mm</small></span
                      >
                      <span v-if="r.windMae != null">💨 ±{{ r.windMae }}</span>
                      <span class="wx-rrow-n"
                        >n={{ r.n }}<template v-if="r.indicative"> · indicatif</template></span
                      >
                    </div>
                  </div>
                  <div v-if="!relRows.length" class="wx-empty">
                    Pas de données à J+{{ relLead }} (horizon non couvert par ces modèles).
                  </div>
                </div>
                <div class="wx-rel-note">
                  Prévu à J-{{ relLead }} (runs passés) vs réalisé ERA5 (réanalyse, maille ~10 km) ·
                  {{ relResult.truthDays }} jours du {{ fmtDM(relResult.from) }} au
                  {{ fmtDM(relResult.to) }} · score = T 50 % · pluie 35 % · vent 15 % · 🌡️ = MAE
                  max/min (biais signé : + = surchauffe) · 💧 = « pluie oui/non » juste (seuil 1
                  mm).
                </div>
              </template>
            </div>
          </template>
          <div v-else class="wx-empty wx-loading">
            <q-spinner v-if="weatherLoading" color="primary" size="22px" />
            <template v-else
              >Météo indisponible ici — autorise la localisation ou choisis une ville.</template
            >
          </div>

          <div class="wx-src">Open-Meteo · modèle Météo-France sur la France</div>
        </q-card>
      </q-dialog>
      <div class="head-actions">
        <button class="hsq" aria-label="Agenda" @click="goAgenda">
          <span class="hsq-ic"><q-icon name="calendar_month" size="20px" /></span>
          <span class="hsq-l">Agenda</span>
        </button>
        <button class="hsq aventure" aria-label="Mon aventurier" @click="goAventure">
          <span class="hsq-ic">⚔️</span>
          <span class="hsq-l">Aventure</span>
        </button>
        <button class="glvl" aria-label="Niveau global" @click="goStats">
          <span class="glvl-n font-display">{{ progress.global.value.level }}</span>
          <span class="glvl-l">Global</span>
          <span class="glvl-bar"
            ><span :style="{ width: progress.global.value.progressPct + '%' }"
          /></span>
        </button>
      </div>
    </header>

    <!-- Météo du jour (Open-Meteo, sans clé) : « il fait quoi dehors ? » avant de décider
         de sortir courir. Ligne DÉDIÉE, pleine largeur (dans le header elle était écrasée
         par les tuiles de raccourcis). Absente si la géoloc est refusée. -->
    <button
      v-if="weather || place"
      class="home-weather"
      type="button"
      :title="
        weather
          ? `Ressenti ${weather.current.feelsLikeC}° · ${weather.current.label} — appuie pour le détail`
          : 'Météo — appuie pour choisir un lieu'
      "
      @click="weatherOpen = true"
    >
      <template v-if="weather">
        <span class="hw-ic">{{ weather.current.emoji }}</span>
        <span class="hw-t font-display">{{ weather.current.tempC }}°</span>
        <span class="hw-l">{{ weather.current.label }}</span>
        <span v-if="city" class="hw-c">· {{ city }}</span>
        <span class="hw-more" aria-hidden="true">›</span>
      </template>
      <template v-else><span class="hw-ic">🌡️</span><span class="hw-l">Météo…</span></template>
    </button>

    <!-- 🏅 LA SAISON (4 semaines, un thème de sport, des paliers) : où j'en suis, en une tuile. -->
    <button
      class="home-season"
      type="button"
      data-test="home-season"
      :aria-label="`${seasonTile.name} : ${seasonTile.points} points`"
      @click="goSeason"
    >
      <span class="hs-emo" aria-hidden="true">{{ seasonTile.emoji }}</span>
      <span class="hs-txt">
        <b class="hs-name">{{ seasonTile.name }}</b>
        <span class="hs-sub">Semaine {{ seasonTile.week }}/4 · {{ seasonTile.points }} pts</span>
      </span>
      <span v-if="seasonTile.tier" class="hs-tier" aria-hidden="true">{{ seasonTile.tier }}</span>
      <span class="hw-more" aria-hidden="true">›</span>
    </button>

    <div v-if="loading" class="column items-center q-mt-xl">
      <q-spinner color="primary" size="32px" />
    </div>

    <template v-else>
      <div v-if="hasFree" class="free-ongoing">
        <div class="fo-main">
          <q-icon name="bolt" size="20px" />
          <span>Séance libre en cours</span>
        </div>
        <div class="fo-actions">
          <button class="fo-resume" @click="resumeFree">Reprendre</button>
          <button class="fo-cancel" aria-label="Abandonner" @click="discardFree">Abandonner</button>
        </div>
      </div>

      <!-- ▶️ Une séance de PROGRAMME interrompue (audit 2026-10-15 : seule la séance libre
           se reprenait depuis l'accueil). -->
      <div v-for="r in plannedRuns" :key="r.sessionId" class="free-ongoing">
        <div class="fo-main">
          <q-icon name="fitness_center" size="20px" />
          <span>{{ r.name }} · {{ r.done }}/{{ r.total }} séries</span>
        </div>
        <div class="fo-actions">
          <button class="fo-resume" @click="resumePlanned(r.sessionId)">Reprendre</button>
          <button class="fo-cancel" aria-label="Abandonner" @click="discardPlanned(r.sessionId)">
            Abandonner
          </button>
        </div>
      </div>

      <div v-if="courtResume" class="free-ongoing">
        <div class="fo-main">
          <q-icon name="sports_tennis" size="20px" />
          <span>Séance tennis · {{ courtResume.done }}/{{ courtResume.total }} drills</span>
        </div>
        <div class="fo-actions">
          <button class="fo-resume" @click="resumeCourt">Reprendre</button>
          <button class="fo-cancel" aria-label="Abandonner" @click="discardCourt">
            Abandonner
          </button>
        </div>
      </div>

      <!-- ➕ L'ACTION PRINCIPALE EN HAUT (audit UX 2026-12-05) : elle était sous trois cartes de même
           poids, et c'est la seule chose qu'on vient faire tous les jours. -->
      <q-btn
        class="add-session full-width"
        color="primary"
        text-color="dark"
        no-caps
        unelevated
        icon="add"
        label="Enregistrer une séance"
        @click="openPicker"
      />

      <!-- 🔥 LE CENTRE NÉVRALGIQUE (v0.961, demandé par l'utilisateur : « une tuile design
           relativement grande pour montrer que c'est le centre névralgique de l'app »).
           ⚠️ Elle REMPLACE le raccourci « Défis » du header : deux chemins vers le même
           écran, c'est un doublon — et le petit bouton disait « il y a des défis » sans
           jamais dire LESQUELS ni ce qui appelle aujourd'hui.
           ⚠️ DEUX CIBLES DISTINCTES : le 360 et les challenges ne mènent pas au même
           endroit, et les fondre en un seul bouton obligerait à choisir pour le joueur. -->
      <!-- Pliable, REPLIÉE par défaut (demandé) : repliée, l'en-tête garde le résumé de ce
           qui compte (avancement du 360, défis à faire aujourd'hui). -->
      <div class="defis-hub" :class="{ folded: !defisOpen }">
        <button
          class="dh-head fold-head"
          type="button"
          :aria-expanded="defisOpen"
          @click="defisOpen = !defisOpen"
        >
          <span class="dh-t font-display">🔥 Mes défis</span>
          <span v-if="!defisOpen" class="fold-sum">{{ defisFoldSummary }}</span>
          <span class="fold-chev" aria-hidden="true">{{ defisOpen ? '▾' : '▸' }}</span>
        </button>
        <div v-if="defisOpen" class="dh-cols">
          <!-- ⚠️ CHAQUE COLONNE EST UNE CARTE-BOUTON, et elle le DIT : chevron, fond qui
               répond au doigt, liseré d'accent quand il y a à faire. Sans ça les deux
               blocs se lisaient comme des panneaux d'information — on ne savait pas qu'on
               pouvait appuyer, sur la tuile qui est « le centre névralgique de l'app ». -->
          <button
            class="dh-col"
            :class="{ done: !!defis.combo && defis.combo.left === 0, empty: !defis.combo }"
            type="button"
            @click="goCombo"
          >
            <span class="dh-top">
              <span class="dh-emo">🎯</span><b class="dh-k">Défi 360</b>
              <span class="dh-go" aria-hidden="true">›</span>
            </span>
            <template v-if="defis.combo">
              <span class="dh-name">{{ defis.combo.name }}</span>
              <!-- ⚠️ LE CHIFFRE QU'ON VIENT CHERCHER, EN GROS : il était en gris 11,5 px
                   SOUS le nom du défi, donc plus petit que son contexte. -->
              <span class="dh-big font-display">{{ fmtPct(defis.combo.pct) }}<small>%</small></span>
              <span class="dh-bar" aria-hidden="true"
                ><i :style="{ width: Math.min(100, defis.combo.pct) + '%' }"
              /></span>
              <span class="dh-sub">
                <template v-if="defis.combo.left">
                  {{ defis.combo.left }} {{ defis.combo.group ? 'groupe' : 'exo'
                  }}{{ defis.combo.left > 1 ? 's' : '' }} à travailler
                </template>
                <template v-else>tout est au max ✓</template>
              </span>
            </template>
            <template v-else>
              <span class="dh-big font-display plus">＋</span>
              <span class="dh-sub">Lance ton Défi 360</span>
            </template>
          </button>
          <button
            class="dh-col"
            :class="{ call: defis.dueToday > 0, done: !defis.dueToday, empty: !defis.active }"
            type="button"
            @click="goChallenges"
          >
            <span class="dh-top">
              <span class="dh-emo">🏆</span><b class="dh-k">Challenges</b>
              <span class="dh-go" aria-hidden="true">›</span>
            </span>
            <template v-if="defis.active">
              <span class="dh-name">{{ defis.active }} en cours</span>
              <span class="dh-big font-display">
                {{ defis.dueToday || defis.active }}
                <small>{{
                  defis.dueToday ? 'à faire' : 'défi' + (defis.active > 1 ? 's' : '')
                }}</small>
              </span>
              <!-- La MÊME barre que le 360, pour que les deux colonnes se comparent : la
                   part des défis déjà bouclés aujourd'hui. Simple arithmétique sur deux
                   champs de la lib, pas une règle de plus. -->
              <span class="dh-bar" aria-hidden="true"
                ><i :style="{ width: doneTodayPct + '%' }"
              /></span>
              <!-- ⚠️ Pas « à faire » deux fois : le gros chiffre le dit déjà, la
                   sous-ligne QUALIFIE. -->
              <span class="dh-sub">{{
                defis.dueToday ? 'objectif du jour' : 'tout est fait ✓'
              }}</span>
            </template>
            <template v-else>
              <span class="dh-big font-display plus">＋</span>
              <span class="dh-sub">Lance un défi</span>
            </template>
          </button>
        </div>
      </div>

      <!-- 🗓️ QUÊTES DE LA SEMAINE (v0.1361) : tous les objectifs, calés sur l'historique, ceux
           de tes sports en tête ; tu fais ceux que tu veux, chaque palier d'objectifs atteints
           paie ses tickets 🎟️. La règle vit en lib (`weeklyQuests`), la carte ne fait que la
           peindre. -->
      <!-- Pliable, REPLIÉE par défaut (demandé) : repliée, l'en-tête garde le compte
           d'objectifs atteints, et le bouton « Récupérer » reste visible. -->
      <div class="quests" :class="{ done: quests.board.value.complete, folded: !questsOpen }">
        <button
          class="qs-head fold-head"
          type="button"
          :aria-expanded="questsOpen"
          @click="questsOpen = !questsOpen"
        >
          <span class="qs-t font-display">🗓️ Quêtes de la semaine</span>
          <span class="qs-reward">
            {{ quests.board.value.doneCount }}/{{ quests.board.value.quests.length }}
          </span>
          <span class="fold-chev" aria-hidden="true">{{ questsOpen ? '▾' : '▸' }}</span>
        </button>
        <template v-if="questsOpen">
          <div class="qs-tiers">
            <span
              v-for="t in quests.board.value.tiers"
              :key="t.at"
              class="qs-tier"
              :class="{
                on: t.reached,
                got: t.tickets <= quests.board.value.claimedTickets,
              }"
            >
              {{ t.tickets <= quests.board.value.claimedTickets ? '✓' : t.at }} obj. → 🎟️{{
                t.tickets
              }}
            </span>
          </div>
          <div
            v-for="(q, i) in quests.board.value.quests"
            :key="q.kind"
            class="qs-row"
            :class="{
              ok: q.complete,
              extra: !q.mine,
              'extra-first': !q.mine && (i === 0 || quests.board.value.quests[i - 1]!.mine),
            }"
          >
            <span class="qs-emo">{{ q.complete ? '✅' : QUEST_INFO[q.kind].emoji }}</span>
            <span class="qs-main">
              <span class="qs-label">{{ QUEST_INFO[q.kind].label(q.target, q.activity) }}</span>
              <span class="qs-bar"
                ><i :style="{ width: Math.min(100, (q.done / q.target) * 100) + '%' }"></i
              ></span>
            </span>
            <span class="qs-count">{{ Math.min(q.done, q.target) }}/{{ q.target }}</span>
          </div>
        </template>
        <button
          v-if="quests.board.value.claimable > 0"
          class="qs-claim"
          type="button"
          :disabled="!quests.canClaim.value"
          @click="quests.claim()"
        >
          🎟️ Récupérer {{ quests.board.value.claimable }} ticket{{
            quests.board.value.claimable > 1 ? 's' : ''
          }}
        </button>
        <div v-else-if="questsOpen && quests.board.value.complete" class="qs-foot">
          ✓ Tous les paliers pris — nouvelles quêtes lundi
        </div>
        <div v-else-if="questsOpen" class="qs-foot">Fais ceux que tu veux, jusqu’à dimanche</div>
      </div>

      <!-- 🐉 Boss entre amis : toujours visible, sous les défis (demandé par l’utilisateur).
           Sans rien en cours, la ligne invite à en lancer un. -->
      <button
        class="boss-entry"
        type="button"
        :class="{ hot: bossEntry.hot.value }"
        @click="router.push('/boss-amis')"
      >
        <span class="be-emo">🐉</span>
        <span class="be-main">
          <span class="be-t font-display">Boss entre amis</span>
          <span class="be-s">{{ bossEntry.line.value }}</span>
        </span>
        <span v-if="bossEntry.invites.value.length" class="be-badge">{{
          bossEntry.invites.value.length
        }}</span>
        <span class="be-go">›</span>
      </button>

      <!-- Force / Endurance / Agilité : 3 CERCLES sur une ligne (anneau = progression,
           chiffre au centre = niveau). Ni points ni tendance. -->
      <div v-if="statTotal > 0" class="pillars">
        <button
          v-for="p in pillars"
          :key="p.key"
          class="pillar"
          :class="p.key"
          :aria-label="'Détail ' + p.name"
          @click="goStats"
        >
          <span class="pl-ring">
            <svg viewBox="0 0 36 36" role="img" :aria-label="`${p.name} niveau ${p.lvl.level}`">
              <circle class="plr-track" cx="18" cy="18" r="15.9155" />
              <circle
                class="plr-arc"
                cx="18"
                cy="18"
                r="15.9155"
                transform="rotate(-90 18 18)"
                :stroke-dasharray="`${p.lvl.progressPct} 100`"
              />
              <text class="plr-n font-display" x="18" y="23" text-anchor="middle">
                {{ p.lvl.level }}
              </text>
            </svg>
          </span>
          <span class="pl-name font-display">{{ p.emoji }} {{ p.name }}</span>
        </button>
      </div>

      <div class="tile-group">
        <div class="group-lbl">Mes sports</div>
        <div v-if="!progress.sportTiles.value.length" class="empty-sports">
          Aucune séance encore. Appuie sur « Enregistrer une séance » pour commencer 💪
        </div>
        <div class="main-tiles">
          <button
            v-for="t in progress.sportTiles.value"
            :key="t.key"
            class="mtile"
            @click="goSport(t.key)"
          >
            <span class="mt-strip" />
            <!-- Anneau d'XP : progression vers le niveau suivant ; au centre le LOGO du
                 sport + le NIVEAU (pas de %). -->
            <span class="mt-ring">
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <circle class="mtr-track" cx="20" cy="20" r="17" pathLength="100" />
                <circle
                  class="mtr-arc"
                  cx="20"
                  cy="20"
                  r="17"
                  pathLength="100"
                  transform="rotate(-90 20 20)"
                  :stroke-dasharray="`${t.level.progressPct} 100`"
                />
              </svg>
              <span class="mt-ring-in">
                <q-icon :name="t.icon" size="17px" class="mt-ic" />
                <span class="mt-lvl-in font-display">{{ t.level.level }}</span>
              </span>
            </span>
            <span class="mt-name font-display">{{ t.label }}</span>
            <span v-if="t.sig" class="mt-sig">{{ sigLabel(t.sig) }}</span>
          </button>
        </div>
      </div>

      <!-- Suivi corporel : entrée discrète (poids, sommeil, mensurations) -->
      <button class="body-entry" type="button" @click="router.push('/body')">
        <span class="bd-emo">⚖️</span>
        <span class="bd-t">Suivi corporel</span>
        <span class="bd-s">poids · sommeil · mensurations</span>
        <span class="be-go">›</span>
      </button>
    </template>

    <!-- Sélecteur de saisie : choix du sport, puis le type de séance disponible -->
    <q-dialog v-model="pickerOpen" position="bottom">
      <q-card class="picker-card">
        <!-- Étape 1 : le sport -->
        <template v-if="pickerStep === 'sport'">
          <div class="picker-title font-display">Enregistrer une séance</div>
          <button class="picker-row" @click="pickerStep = 'muscuType'">
            <q-icon name="fitness_center" size="24px" />
            <div class="picker-main">
              <div class="picker-name">Muscu</div>
              <div class="picker-sub">Séance détaillée ou rapide</div>
            </div>
            <q-icon name="chevron_right" size="20px" />
          </button>
          <button class="picker-row" @click="pickCardio">
            <q-icon name="directions_run" size="24px" />
            <div class="picker-main">
              <div class="picker-name">Cardio</div>
              <div class="picker-sub">Course, vélo, marche… (durée / distance)</div>
            </div>
            <q-icon name="chevron_right" size="20px" />
          </button>
          <button class="picker-row" @click="pickAutre">
            <q-icon name="sports" size="24px" />
            <div class="picker-main">
              <div class="picker-name">Autre sport</div>
              <div class="picker-sub">Tennis, foot, escalade… (durée)</div>
            </div>
            <q-icon name="chevron_right" size="20px" />
          </button>
        </template>

        <!-- Étape 2 : type de séance muscu -->
        <template v-else>
          <div class="picker-title font-display">
            <button class="picker-back" @click="pickerStep = 'sport'">‹</button> Séance muscu
          </div>
          <button class="picker-row" @click="pickMuscuDetail">
            <q-icon name="checklist" size="24px" />
            <div class="picker-main">
              <div class="picker-name">Détaillée</div>
              <div class="picker-sub">Reps, poids, séries (séance libre)</div>
            </div>
            <q-icon name="chevron_right" size="20px" />
          </button>
          <button class="picker-row" @click="pickMuscuQuick">
            <q-icon name="timer" size="24px" />
            <div class="picker-main">
              <div class="picker-name">Rapide</div>
              <div class="picker-sub">Juste la durée</div>
            </div>
            <q-icon name="chevron_right" size="20px" />
          </button>
        </template>
      </q-card>
    </q-dialog>

    <!-- Ajout rapide d'une séance « autre sport » (durée) → XP globale + énergie -->
    <q-dialog v-model="autreOpen">
      <q-card class="autre-card">
        <div class="autre-title font-display">Autre sport</div>
        <div class="autre-desc">Compte dans ton niveau global et ton énergie d'aventure.</div>
        <q-select
          v-model="autreSport"
          :options="filteredSports"
          label="Sport"
          filled
          dense
          use-input
          fill-input
          hide-selected
          input-debounce="0"
          class="q-mb-sm"
          @filter="filterSports"
        >
          <template #no-option>
            <q-item>
              <q-item-section class="text-grey">
                Rien trouvé — choisis « Autre » pour préciser
              </q-item-section>
            </q-item>
          </template>
        </q-select>
        <q-input
          v-if="autreSport === 'Autre'"
          v-model="autreCustom"
          label="Précise le sport"
          filled
          dense
          class="q-mb-sm"
        />
        <q-input v-model="autreDate" type="date" label="Date" filled dense class="q-mb-sm" />
        <div class="autre-dur">
          <q-input v-model.number="autreHours" type="number" filled dense suffix="h" />
          <q-input v-model.number="autreMinutes" type="number" filled dense suffix="min" />
        </div>
        <div class="autre-actions">
          <q-btn flat no-caps label="Annuler" @click="autreOpen = false" />
          <q-btn
            unelevated
            color="primary"
            text-color="dark"
            no-caps
            label="Enregistrer"
            :loading="autreSaving"
            @click="saveAutre"
          />
        </div>
      </q-card>
    </q-dialog>
  </component>
</template>

<script setup lang="ts">
import { ref, onMounted, computed, nextTick, watch } from 'vue';
import { localDayIso } from '@/lib/localDay';
import { useRouter } from 'vue-router';
import { useQuasar } from 'quasar';
import { useProfileStore } from '@/stores/profile';
import { useSessionsStore } from '@/stores/sessions';
import { useLogsStore } from '@/stores/logs';
import { useLiveStore } from '@/stores/live';
import type { SavedRunSummary } from '@/lib/liveResume';
import { useLiveCourtStore } from '@/stores/liveCourt';
import { useAuthStore } from '@/stores/auth';
import { useProgress } from '@/composables/useProgress';
import { useDatedXp } from '@/composables/useDatedXp';
import { seasonOf, seasonProgress, seasonScore, seasonTier } from '@/lib/season';
import { useBossTokenAccrual } from '@/composables/useBossTokenAccrual';
import { useXpFx, xpRing } from '@/composables/useXpFx';
import { useWeather, searchCities } from '@/composables/useWeather';
import {
  placeLabel,
  dayLabel,
  hoursOfDay,
  outdoorRating,
  digestDay,
  forecastConfidence,
  filterHours,
  presetIdFor,
  rangeLabel,
  HOUR_PRESETS,
  FULL_DAY,
  type DayDigest,
  type WeatherDay,
  type WeatherPlace,
} from '@/lib/weather';
import { useWeatherReliability } from '@/composables/useWeatherReliability';
import { useFriendBossEntry } from '@/composables/useFriendBossEntry';
import { LEADS, modelLabel, type Lead } from '@/lib/weatherReliability';
import { useChallengesStore } from '@/stores/challenges';
import { logicalToday } from '@/lib/challenges';
import { isTennisSport } from '@/lib/athlete';
import { defisSummary } from '@/lib/defisHome';
import { QUEST_INFO } from '@/lib/weeklyQuests';
import { useWeeklyQuests } from '@/composables/useWeeklyQuests';
import { fmtPct } from '@/lib/combo';
import { useComboStore } from '@/stores/combo';
import { SCHEMA_VERSION, type SessionLog } from '@/lib/types';

// `embedded` : rendu dans un VOLET (cockpit Z Fold déplié) → racine <div> au lieu
// de <q-page> (pas de q-page imbriquée) + hauteur fluide (le volet gère le scroll).
defineProps<{ embedded?: boolean }>();

const $q = useQuasar();
const router = useRouter();
const profileStore = useProfileStore();
const sessionsStore = useSessionsStore();
const logs = useLogsStore();
const auth = useAuthStore();
const live = useLiveStore();
const liveCourt = useLiveCourtStore();
const courtResume = computed(() => liveCourt.savedMeta());
const progress = useProgress();
useBossTokenAccrual(); // 🎫 jetons de boss gagnés par le sport
const xpFx = useXpFx();
// Météo (ligne sous le prénom) → panneau : lieu (ma position / favoris / recherche),
// actuel, heure par heure PAR JOUR, 10 jours.
const {
  weather,
  city,
  coords,
  placeId,
  place,
  favorites,
  loading: weatherLoading,
  isFavorite,
  selectPlace,
  toggleFavorite,
  refresh: refreshWeather,
} = useWeather();
const weatherOpen = ref(false);
const tab = ref<'hours' | 'days' | 'rel'>('hours');
// Fiabilité des sources (onglet) : chargée seulement quand on l'ouvre, pour le lieu courant.
const {
  result: relResult,
  loading: relLoading,
  error: relError,
  load: relLoad,
} = useWeatherReliability();
const relLead = ref<Lead>(1);
const relRows = computed(() =>
  (relResult.value?.rows ?? []).filter((r) => r.lead === relLead.value),
);
watch([tab, placeId, coords], () => {
  if (tab.value !== 'rel' || !coords.value) return;
  void relLoad(placeId.value, coords.value.lat, coords.value.lon);
});
function scoreClass(s: number | null): string {
  if (s == null) return '';
  return s >= 75 ? 'good' : s >= 55 ? 'mid' : 'bad';
}
function fmtBias(b: number): string {
  return `${b > 0 ? '+' : ''}${b}°`;
}
function fmtDM(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}
const todayIso = localDayIso(new Date());
// 🏅 La saison en cours, lue sur la liste datée de l'Agenda (mêmes stores que la progression).
const { entries: seasonEntries } = useDatedXp();
const seasonTile = computed(() => {
  const season = seasonOf(todayIso);
  const { total } = seasonScore(
    seasonEntries.value.map((e) => ({ ts: e.ts, kind: e.kind, xp: e.xp })),
    season,
  );
  return {
    emoji: season.theme.emoji,
    name: season.theme.name,
    week: seasonProgress(season, todayIso).week,
    points: total,
    tier: seasonTier(total)?.emoji ?? '',
  };
});
// Jour sélectionné pour l'heure par heure (défaut : aujourd'hui / 1er jour prévu).
const selDay = ref(todayIso);
watch(
  () => weather.value?.days[0]?.date,
  (first) => {
    if (!first) return;
    if (!weather.value?.days.some((d) => d.date === selDay.value)) selDay.value = first;
  },
  { immediate: true },
);
// Plage horaire affichée (préférence persistée par appareil) : on ne veut souvent voir
// que ses créneaux de sortie (matin / soir), pas les 24 heures.
const HOURS_KEY = 'muscu:weather:hours';
const hourFrom = ref(FULL_DAY.from);
const hourTo = ref(FULL_DAY.to);
try {
  const raw = localStorage.getItem(HOURS_KEY);
  if (raw) {
    const v = JSON.parse(raw) as { from?: number; to?: number };
    if (typeof v.from === 'number') hourFrom.value = Math.min(23, Math.max(0, v.from));
    if (typeof v.to === 'number') hourTo.value = Math.min(23, Math.max(0, v.to));
  }
} catch {
  /* stockage indisponible → plage par défaut */
}
watch([hourFrom, hourTo], ([from, to]) => {
  try {
    localStorage.setItem(HOURS_KEY, JSON.stringify({ from, to }));
  } catch {
    /* idem */
  }
});
function conf(date: string) {
  return forecastConfidence(date, todayIso);
}
// Résumé d'un jour sur la plage choisie (et non le pire instant des 24 h).
function dig(d: WeatherDay): DayDigest {
  return digestDay(d, weather.value?.hours ?? [], hourFrom.value, hourTo.value);
}
const HOURS_24 = Array.from({ length: 24 }, (_, i) => i);
const activePreset = computed(() => presetIdFor(hourFrom.value, hourTo.value));
const hourRangeLabel = computed(() => rangeLabel(hourFrom.value, hourTo.value));
function applyPreset(p: { from: number; to: number }) {
  hourFrom.value = p.from;
  hourTo.value = p.to;
}
// Début après fin → on pousse l'autre borne (plage toujours cohérente).
function onFrom(v: number) {
  hourFrom.value = v;
  if (hourTo.value < v) hourTo.value = v;
}
function onTo(v: number) {
  hourTo.value = v;
  if (hourFrom.value > v) hourFrom.value = v;
}
/** Verdict « sport dehors » d'un créneau — la règle vit dans la lib (`outdoorRating`),
 *  l'écran ne fait que la peindre. */
const outdoor = (h: Parameters<typeof outdoorRating>[0]) => outdoorRating(h);

const dayHours = computed(() =>
  weather.value
    ? filterHours(hoursOfDay(weather.value.hours, selDay.value), hourFrom.value, hourTo.value)
    : [],
);
function openDay(date: string) {
  selDay.value = date;
  tab.value = 'hours';
}
// Recherche de ville (géocodage Open-Meteo), debounce léger.
const searchOpen = ref(false);
const searchEl = ref<HTMLInputElement | null>(null);
const query = ref('');
const results = ref<WeatherPlace[]>([]);
const searching = ref(false);
let searchTimer: ReturnType<typeof setTimeout> | null = null;
function toggleSearch() {
  searchOpen.value = !searchOpen.value;
  if (searchOpen.value) void nextTick(() => searchEl.value?.focus());
}
function onQuery() {
  if (searchTimer) clearTimeout(searchTimer);
  const q = query.value;
  if (q.trim().length < 2) {
    results.value = [];
    return;
  }
  searching.value = true;
  searchTimer = setTimeout(() => {
    void searchCities(q).then((r) => {
      if (query.value === q) results.value = r; // ignore les réponses périmées
      searching.value = false;
    });
  }, 300);
}
function pickPlace(p: WeatherPlace) {
  selectPlace(p);
  searchOpen.value = false;
  query.value = '';
  results.value = [];
}
const challenges = useChallengesStore();
const comboStore = useComboStore();
/** 🔥 Ce que la grande tuile annonce. ⚠️ La règle vit en LIB (`defisSummary`) : l'accueil
 *  connecté n'est vu par aucune porte, donc un `computed` écrit ici ne serait couvert par
 *  rien. Le store du 360 est DÉJÀ chargé par `useProgress` — aucune requête de plus. */
const defis = computed(() => defisSummary(challenges.list, comboStore.list, logicalToday()));
/** La part des défis solo déjà bouclés aujourd'hui — de l'arithmétique d'affichage sur
 *  deux champs que la lib rend déjà, pas une règle de plus. Elle donne à la colonne
 *  Challenges la MÊME barre qu'au 360, sans quoi les deux colonnes ne se comparaient pas. */
const doneTodayPct = computed(() => {
  const d = defis.value;
  return d.active ? Math.round(((d.active - d.dueToday) / d.active) * 100) : 0;
});
const loading = ref(true);

const hasFree = ref(false);
const plannedRuns = ref<SavedRunSummary[]>([]);

// Boss entre amis : chargé en fond, silencieux (la carte n'apparaît que s'il y a du nouveau).
const bossEntry = useFriendBossEntry();
const quests = useWeeklyQuests(progress.ready); // 🗓️ 3 objectifs de sport → 2 tickets
// Défis et quêtes : tuiles pliables, REPLIÉES à chaque ouverture (demandé).
const defisOpen = ref(false);
const questsOpen = ref(false);
/** Ce que l'en-tête replié des défis dit encore : l'avancement du 360, ce qui reste à faire. */
const defisFoldSummary = computed(() => {
  const d = defis.value;
  const parts: string[] = [];
  if (d.combo) parts.push(`360 ${fmtPct(d.combo.pct)} %`);
  if (d.dueToday) parts.push(`${d.dueToday} à faire`);
  else if (d.active) parts.push('✓ du jour');
  return parts.join(' · ') || 'rien en cours';
});
onMounted(() => {
  void bossEntry.refresh().catch(() => undefined);
});

onMounted(async () => {
  hasFree.value = live.hasSaved('free');
  plannedRuns.value = live.savedPlannedRuns(Date.now());
  try {
    await sessionsStore.fetchMine();
  } catch (e) {
    $q.notify({
      type: 'negative',
      message: e instanceof Error ? e.message : 'Chargement impossible.',
    });
  } finally {
    loading.value = false;
  }
});

async function goAgenda() {
  await router.push('/agenda');
}
async function goSeason() {
  await router.push('/season');
}
async function goAventure() {
  await router.push('/aventure');
}
async function resumeFree() {
  await router.push('/free');
}
function discardFree() {
  $q.dialog({
    title: 'Abandonner la séance libre',
    message: 'La séance libre en cours sera supprimée (rien ne sera enregistré). Continuer ?',
    cancel: { label: 'Retour', flat: true },
    ok: { label: 'Abandonner', color: 'negative' },
  }).onOk(() => {
    live.discardSaved('free');
    hasFree.value = false;
    $q.notify({ type: 'positive', message: 'Séance libre supprimée.' });
  });
}
async function resumePlanned(sessionId: string) {
  await router.push(`/session/${sessionId}`);
}
function discardPlanned(sessionId: string) {
  $q.dialog({
    title: 'Abandonner la séance',
    message: 'La séance en cours sera supprimée (rien ne sera enregistré). Continuer ?',
    cancel: { label: 'Retour', flat: true },
    ok: { label: 'Abandonner', color: 'negative' },
  }).onOk(() => {
    live.discardSaved(sessionId);
    plannedRuns.value = plannedRuns.value.filter((r) => r.sessionId !== sessionId);
  });
}
async function resumeCourt() {
  if (courtResume.value) await router.push(`/court/${courtResume.value.sessionId}`);
}
function discardCourt() {
  $q.dialog({
    title: 'Abandonner la séance tennis',
    message: 'La séance de tennis en cours sera effacée. Continuer ?',
    cancel: { label: 'Retour', flat: true },
    ok: { label: 'Abandonner', color: 'negative' },
  }).onOk(() => {
    liveCourt.discardSaved();
    $q.notify({ type: 'positive', message: 'Séance tennis abandonnée.' });
  });
}
async function goChallenges() {
  await router.push('/challenges');
}
/** 🎯 L'onglet Défi 360 — ou directement l'assistant s'il n'y en a pas en cours : le
 *  joueur sans 360 veut le LANCER, pas regarder un onglet vide. */
async function goCombo() {
  await router.push(defis.value.combo ? '/challenges?mode=combo' : '/combo/new');
}
async function goStats() {
  await router.push('/stats');
}

// ── Autre sport (durée) → XP globale + énergie ──
function todayIsoLocal(): string {
  return localDayIso(new Date());
}
const SPORT_OPTIONS = [
  'Tennis',
  'Padel',
  'Football',
  'Basket',
  'Natation',
  'Course',
  'Vélo',
  'Escalade',
  'Boxe',
  'Rugby',
  'Yoga',
  'Randonnée',
  'Ski',
  'Golf',
  'Danse',
  'Crossfit',
  'Hyrox',
  'Badminton',
  'Squash',
  'Tennis de table',
  'Volley',
  'Handball',
  'Judo',
  'Arts martiaux',
  'MMA',
  'Aviron',
  'Surf',
  'Paddle',
  'Snowboard',
  'Roller',
  'Corde à sauter',
  'Gymnastique',
  'Pilates',
  'Équitation',
  'Autre',
];
// Recherche dans le sélecteur de sport.
// Alias de recherche : noms alternatifs → l'entrée canonique reste (signature de stats
// indexée par le nom). Ex. « ping pong » retrouve « Tennis de table ».
const SPORT_ALIASES: Record<string, string[]> = {
  'Tennis de table': ['ping', 'pong', 'ping-pong', 'ping pong', 'tt'],
};
function sportMatches(s: string, n: string): boolean {
  if (s.toLowerCase().includes(n)) return true;
  return (SPORT_ALIASES[s] ?? []).some((a) => a.includes(n) || n.includes(a));
}
const filteredSports = ref<string[]>([...SPORT_OPTIONS]);
function filterSports(val: string, update: (fn: () => void) => void) {
  update(() => {
    const n = (val || '').toLowerCase().trim();
    filteredSports.value = n ? SPORT_OPTIONS.filter((s) => sportMatches(s, n)) : [...SPORT_OPTIONS];
  });
}
const pickerOpen = ref(false);
const pickerStep = ref<'sport' | 'muscuType'>('sport');
function openPicker() {
  pickerStep.value = 'sport';
  pickerOpen.value = true;
}
async function pickMuscuDetail() {
  pickerOpen.value = false;
  await router.push('/free'); // séance libre : reps / poids / séries
}
async function pickMuscuQuick() {
  pickerOpen.value = false;
  await router.push('/muscu'); // log rapide (durée)
}
async function pickCardio() {
  pickerOpen.value = false;
  // Ouvre directement le formulaire de saisie (et pas le hub) → l'utilisateur
  // voit tout de suite les activités (marche, course, vélo…).
  await router.push('/cardio?new=1');
}
function pickAutre() {
  pickerOpen.value = false;
  openAutre();
}
// Bilan des 3 stats du sportif (équilibre du build) → parts en %.
const statTotal = computed(
  () => progress.powerXp.value + progress.enduranceXp.value + progress.agilityXp.value,
);
// Piliers Force / Endurance / Agilité (3 cercles) : anneau = progression, chiffre au
// centre = niveau. Sur une seule ligne, sans points ni tendance (tickets 0bc608f8 /
// a6c11b49 : on remplace la barre de répartition par ces cercles).
const pillars = computed(() => [
  { key: 'pow', name: 'Force', emoji: '💪', lvl: progress.force.value },
  { key: 'end', name: 'Endurance', emoji: '❤️', lvl: progress.endurance.value },
  { key: 'agi', name: 'Agilité', emoji: '⚡', lvl: progress.agility.value },
]);
// Bénéfices BRUTS du sport (vecteur non normalisé) → « 💪60 ❤️30 ⚡10 » (parts non
// nulles). La somme = intensité (varie selon le sport), plus de normalisation à 100.
function sigLabel(sig: { power: number; endurance: number; agility: number }): string {
  const parts: string[] = [];
  if (sig.power > 0) parts.push(`💪${Math.round(sig.power)}`);
  if (sig.endurance > 0) parts.push(`❤️${Math.round(sig.endurance)}`);
  if (sig.agility > 0) parts.push(`⚡${Math.round(sig.agility)}`);
  return parts.join(' ');
}
// Tap sur une tuile de sport → sa SAISIE SPÉCIFIQUE (on a déjà choisi le sport en
// tapant la tuile → pas besoin de le re-choisir). L'historique se consulte via
// l'Agenda / les Stats.
const DISC_SPORT_LABEL: Record<string, string> = {
  crossfit: 'Crossfit',
  hyrox: 'Hyrox',
  mobilite: 'Mobilité',
};
async function goSport(key: string) {
  if (key.startsWith('cardio:')) {
    // Cardio : ouvre le formulaire de sortie avec l'activité pré-sélectionnée.
    await router.push(`/cardio?new=1&activity=${encodeURIComponent(key.slice('cardio:'.length))}`);
  } else if (key === 'tennis') {
    await router.push('/tennis');
  } else if (key === 'disc:musculation') {
    await router.push('/muscu');
  } else if (key.startsWith('disc:')) {
    openAutre(DISC_SPORT_LABEL[key.slice('disc:'.length)]);
  } else if (key.startsWith('sport:')) {
    openAutre(key.slice('sport:'.length));
  }
}
const autreOpen = ref(false);
const autreSport = ref<string>('Tennis');
const autreCustom = ref('');
const autreDate = ref(todayIsoLocal());
const autreHours = ref<number>(1);
const autreMinutes = ref<number>(0);
const autreSaving = ref(false);
function openAutre(preset?: string) {
  if (preset && SPORT_OPTIONS.includes(preset)) {
    autreSport.value = preset;
    autreCustom.value = '';
  } else if (preset) {
    autreSport.value = 'Autre';
    autreCustom.value = preset;
  } else {
    autreSport.value = 'Tennis';
    autreCustom.value = '';
  }
  autreDate.value = todayIsoLocal();
  autreHours.value = 1;
  autreMinutes.value = 0;
  autreOpen.value = true;
}
async function saveAutre() {
  const uid = auth.user?.id;
  if (!uid) return;
  const totalMin = (autreHours.value || 0) * 60 + (autreMinutes.value || 0);
  if (totalMin <= 0) {
    $q.notify({ type: 'warning', message: 'Renseigne une durée.' });
    return;
  }
  autreSaving.value = true;
  const beforeG = progress.global.value; // snapshot XP Global (animation)
  try {
    const [y, m, dd] = autreDate.value.split('-').map((n) => Number(n) || 0);
    const now = new Date();
    const iso = new Date(
      y!,
      (m ?? 1) - 1,
      dd ?? 1,
      now.getHours(),
      now.getMinutes(),
      now.getSeconds(),
    ).toISOString();
    const sport =
      autreSport.value === 'Autre' ? autreCustom.value.trim() || 'Autre sport' : autreSport.value;
    // Snapshot AVANT de la TUILE d'accueil de ce sport (celle qu'on retrouve ensuite) :
    // l'animation montrait la piste Tennis (niveau sur l'XP), pas le niveau de la tuile.
    const tile = progress.sessionTile({ discipline: 'autre_sport', name: sport });
    const beforeT = progress.tileSnapshot(tile.key);
    const log: SessionLog = {
      schema_version: SCHEMA_VERSION,
      type: 'session_log',
      id: crypto.randomUUID(),
      name: sport,
      started_at: iso,
      ended_at: iso,
      duration_min: totalMin,
      exercises: [],
      discipline: 'autre_sport',
    };
    await logs.insert(uid, log);
    const tennisToo = isTennisSport(sport);
    $q.notify({
      type: 'positive',
      message: tennisToo
        ? 'Séance enregistrée — XP Tennis + global + énergie 🎾'
        : 'Séance enregistrée — XP global + énergie 💪',
    });
    autreOpen.value = false;
    await nextTick();
    // L'anneau du sport (sa tuile d'accueil) puis le Global.
    xpFx.show([
      xpRing(
        tennisToo ? 'tennis' : 'sport',
        tennisToo ? '🎾' : '🏅',
        tile.label,
        beforeT,
        progress.tileSnapshot(tile.key),
      ),
      xpRing('global', '🌍', 'Global', beforeG, progress.global.value),
    ]);
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : 'Échec.' });
  } finally {
    autreSaving.value = false;
  }
}
</script>

<style scoped lang="scss">
.home-page {
  background: var(--bg);
  min-height: 100vh;
  /* Marge basse généreuse (+ safe-area) pour que la dernière tuile ne soit pas
     masquée par le FAB de feedback ni la barre système du navigateur mobile. */
  padding: 20px 16px calc(96px + env(safe-area-inset-bottom, 0px));
}
/* Rendu dans un volet du cockpit : le volet gère le scroll → pas de min-height. */
.home-page.embedded {
  min-height: 0;
  padding-bottom: 40px;
}
.home-head {
  margin-bottom: 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.head-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
/* Carrés du header : Aventure / Défis / Niveau (même taille) */
.hsq,
.glvl {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  width: 58px;
  height: 52px;
  background: var(--surface);
  border: 1px solid var(--line-soft);
  border-radius: 13px;
  color: var(--text);
  cursor: pointer;
  overflow: hidden;
}
.glvl {
  background: var(--surface-2);
  border-color: var(--accent);
}
/* Aventure : cadre coloré + halo pour la faire ressortir parmi les raccourcis. */
.hsq.aventure {
  background: var(--surface-2);
  border-color: var(--accent);
  box-shadow:
    0 0 0 1px var(--accent) inset,
    0 0 10px rgba(255, 210, 63, 0.28);
}
.hsq-ic {
  font-size: 20px;
  line-height: 1;
}
.hsq-l,
.glvl-l {
  font-size: 9px;
  text-transform: uppercase;
  letter-spacing: 0.4px;
  color: var(--dim);
}
.glvl-n {
  font-size: 22px;
  font-weight: 700;
  color: var(--accent);
  line-height: 1;
}
.glvl-bar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 3px;
  background: var(--line);
}
.glvl-bar span {
  display: block;
  height: 100%;
  background: var(--accent);
}
.home-head > div:first-child {
  min-width: 0;
}
.home-name {
  font-size: 28px;
  font-weight: 700;
  color: var(--text);
  margin: 2px 0 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* Météo : ligne DÉDIÉE pleine largeur sous le header (tappable → panneau détaillé).
   Marge haute négative pour absorber les 24 px de marge basse du header → ~10 px
   sous le prénom, sans toucher au header (qui garde son espacement sans météo). */
.home-weather {
  display: flex;
  align-items: baseline;
  gap: 6px;
  width: 100%;
  margin: -14px 0 18px;
  padding: 8px 10px;
  border: 1px solid var(--line-soft);
  border-radius: 12px;
  background: var(--surface);
  font: inherit;
  font-size: 13px;
  color: var(--dim);
  cursor: pointer;
  text-align: left;
}
/* La ville seule tronque : température et libellé restent toujours lisibles. */
.hw-l {
  white-space: nowrap;
}
.hw-more {
  margin-left: auto;
  color: var(--dim-2);
  font-size: 16px;
  line-height: 1;
}
.home-weather:active {
  opacity: 0.7;
}
/* 🏅 La tuile de saison : une ligne, 44 px au moins, le nom se tronque avant le palier. */
.home-season {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 52px;
  margin: 0 0 16px;
  padding: 8px 12px;
  border: 1px solid var(--line-soft);
  border-radius: 12px;
  background: var(--surface);
  font: inherit;
  color: var(--text);
  cursor: pointer;
  text-align: left;
}
.home-season:active {
  opacity: 0.7;
}
.hs-emo {
  font-size: 24px;
  line-height: 1;
}
.hs-txt {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}
.hs-name {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 14px;
}
.hs-sub {
  font-size: 12px;
  color: var(--dim);
}
.hs-tier {
  font-size: 22px;
}
/* Panneau météo (bottom sheet, scrollable). */
.wx-card {
  width: 100%;
  max-width: 560px;
  max-height: 86vh;
  overflow-y: auto;
  border-radius: 18px 18px 0 0;
  background: var(--surface);
  color: var(--text);
  padding: 14px 16px calc(16px + env(safe-area-inset-bottom));
}
/* Lieux : chips défilantes (ma position / favoris / recherche). */
.wx-places {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  scrollbar-width: none;
  padding-bottom: 2px;
}
.wx-places::-webkit-scrollbar {
  display: none;
}
.wx-chip {
  flex: none;
  padding: 6px 11px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}
.wx-chip.on {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 16%, var(--surface-2));
  color: var(--accent);
}
.wx-chip.ghost {
  border-style: dashed;
  color: var(--dim);
}
.wx-search {
  margin-top: 8px;
}
.wx-input {
  width: 100%;
  box-sizing: border-box;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 14px;
}
.wx-input:focus {
  outline: none;
  border-color: var(--accent);
}
.wx-results {
  margin-top: 6px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.wx-result {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  padding: 9px 12px;
  border-radius: 10px;
  border: 1px solid var(--line-soft);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 13.5px;
  text-align: left;
  cursor: pointer;
}
.wx-result:active {
  border-color: var(--accent);
}
.wx-r-c {
  font-size: 11px;
  color: var(--dim-2);
}
.wx-head {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 12px;
}
.wx-big {
  font-size: 40px;
  line-height: 1;
}
.wx-main {
  flex: 1;
  min-width: 0;
}
.wx-temp {
  font-size: 34px;
  font-weight: 700;
  line-height: 1;
}
.wx-lbl {
  font-size: 13px;
  color: var(--dim);
  margin-top: 4px;
}
.wx-icbtn {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
  font-size: 20px;
  display: grid;
  place-items: center;
  cursor: pointer;
  flex: none;
}
.wx-icbtn.fav {
  color: var(--accent);
  border-color: var(--accent);
}
.wx-icbtn:disabled {
  opacity: 0.5;
  cursor: default;
}
.wx-icbtn .spin {
  animation: wx-spin 0.9s linear infinite;
}
@keyframes wx-spin {
  to {
    transform: rotate(360deg);
  }
}
.wx-stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-top: 12px;
}
.wx-stat {
  background: var(--surface-2);
  border: 1px solid var(--line-soft);
  border-radius: 12px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.wx-k {
  font-size: 10.5px;
  letter-spacing: 0.4px;
  text-transform: uppercase;
  color: var(--dim-2);
}
.wx-v {
  font-size: 17px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
/* Onglets heure par heure / N jours */
.wx-tabs {
  display: flex;
  gap: 6px;
  margin-top: 14px;
  padding: 3px;
  border-radius: 12px;
  background: var(--surface-2);
}
.wx-tab {
  flex: 1;
  padding: 8px 0;
  border: none;
  border-radius: 9px;
  background: transparent;
  color: var(--dim);
  font: inherit;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
}
.wx-tab.on {
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
}
/* Bande des jours (sélecteur pour l'heure par heure) */
.wx-daystrip {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  scrollbar-width: none;
  margin-top: 10px;
  padding-bottom: 2px;
}
.wx-daystrip::-webkit-scrollbar {
  display: none;
}
.wx-dchip {
  flex: 0 0 auto;
  min-width: 64px;
  padding: 7px 6px;
  border-radius: 12px;
  border: 1px solid var(--line-soft);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  cursor: pointer;
}
.wx-dchip.on {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 14%, var(--surface-2));
}
.wx-dchip-l {
  font-size: 10.5px;
  color: var(--dim);
  text-transform: capitalize;
  white-space: nowrap;
}
.wx-dchip-ic {
  font-size: 18px;
  line-height: 1;
}
.wx-dchip-t {
  font-size: 12.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
/* Listes (heures / jours) */
.wx-list {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
/* Créneaux de sport extérieur : rouge = déconseillé, orange = passable. La couleur
   porte sur la LIGNE entière (liseré gauche), pas sur un seul chiffre : c'est le
   créneau qu'on juge, pas la température. */
.wx-row.out-bad {
  border-left: 3px solid #ff6a45;
  background: rgba(255, 106, 69, 0.07);
}
.wx-row.out-ok {
  border-left: 3px solid #ffb23f;
}
.wx-row-bad {
  font-size: 11px;
  color: #ff6a45;
  margin-left: auto;
  padding-left: 8px;
}
.wx-row.out-ok .wx-row-bad {
  color: #ffb23f;
}
.wx-row {
  display: grid;
  grid-template-columns: 74px 28px 1fr 64px 56px;
  align-items: center;
  gap: 6px;
  padding: 7px 10px;
  border-radius: 10px;
  background: var(--surface-2);
  border: 1px solid var(--line-soft);
  font-size: 13px;
  color: var(--text);
}
.wx-row-day {
  font: inherit;
  text-align: left;
  cursor: pointer;
  width: 100%;
}
.wx-row-day:active {
  border-color: var(--accent);
}
.wx-row-h {
  color: var(--dim);
  font-variant-numeric: tabular-nums;
  text-transform: capitalize;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.wx-row-ic {
  font-size: 17px;
  line-height: 1;
  text-align: center;
}
.wx-row-t {
  font-size: 15px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.wx-row-t small {
  font-size: 12px;
  font-weight: 500;
  color: var(--dim);
}
.wx-row-r,
.wx-row-w {
  font-size: 12px;
  color: var(--dim-2);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  text-align: right;
}
.wx-row-brief {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  font-size: 11.5px;
}
.wx-brief-rain {
  color: #8fd0ff;
}
/* Pastille de confiance : vert = fiable, ambre = correcte, rouge = incertaine. */
.wx-conf {
  display: inline-block;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.5;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  border: 1px solid currentColor;
}
.wx-conf.sure {
  color: #7bc86c;
}
.wx-conf.fair {
  color: #ffb23f;
}
.wx-conf.low {
  color: #ff6a45;
}
.wx-row-r.wet {
  color: #8fd0ff;
  font-weight: 600;
}
.wx-empty {
  padding: 12px 0;
  font-size: 12.5px;
  color: var(--dim);
  text-align: center;
}
.wx-loading {
  padding: 24px 0;
}
/* Plage horaire (onglet Heure par heure) */
.wx-range {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.wx-range-chips {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.wx-range-lbl {
  margin-left: auto;
  font-size: 11.5px;
  color: var(--dim-2);
  font-variant-numeric: tabular-nums;
}
.wx-range-sel {
  display: flex;
  gap: 14px;
  font-size: 12.5px;
  color: var(--dim);
}
.wx-sel {
  margin-left: 4px;
  padding: 5px 8px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}
/* Onglet Fiabilité */
.wx-rel {
  margin-top: 10px;
}
.wx-rel-best {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}
.wx-rel-bchip {
  display: inline-flex;
  gap: 6px;
  align-items: baseline;
  padding: 6px 10px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--accent) 12%, var(--surface-2));
  border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--line));
  font-size: 12.5px;
}
.wx-rel-bl {
  font-size: 10.5px;
  color: var(--dim);
  text-transform: uppercase;
  letter-spacing: 0.4px;
}
.wx-leadstrip {
  display: flex;
  gap: 6px;
  margin: 4px 0 8px;
}
.wx-lchip {
  min-width: 0;
  flex: 1;
  padding: 8px 0;
  font-weight: 700;
  font-size: 13px;
}
.wx-rrow {
  padding: 9px 12px;
  border-radius: 12px;
  background: var(--surface-2);
  border: 1px solid var(--line-soft);
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.wx-rrow.top {
  border-color: var(--accent);
}
.wx-rrow-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}
.wx-rrow-m {
  font-weight: 700;
}
.wx-rrow-s {
  font-size: 18px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.wx-rrow-s.good {
  color: var(--d1);
}
.wx-rrow-s.mid {
  color: var(--d3);
}
.wx-rrow-s.bad {
  color: var(--d4);
}
.wx-rrow-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  font-size: 12px;
  color: var(--dim);
  font-variant-numeric: tabular-nums;
}
.wx-rrow-stats small {
  color: var(--dim-2);
}
.wx-rrow-n {
  margin-left: auto;
  color: var(--dim-2);
}
.wx-rel-note {
  margin-top: 10px;
  font-size: 11px;
  color: var(--dim-2);
  line-height: 1.4;
}
.wx-src {
  margin-top: 12px;
  font-size: 10.5px;
  color: var(--dim-2);
  text-align: center;
}
@media (prefers-reduced-motion: reduce) {
  .wx-icbtn .spin {
    animation: none;
  }
}
.hw-ic {
  font-size: 15px;
  line-height: 1;
}
.hw-t {
  font-size: 15px;
  font-weight: 700;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}
.hw-c {
  color: var(--dim-2);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.text-dim {
  color: var(--dim);
}
.free-ongoing {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  background: var(--surface-2);
  border: 1px solid var(--accent);
  border-radius: 14px;
  padding: 12px 14px;
  margin-bottom: 16px;
}
.fo-main {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--text);
  font-weight: 600;
  font-size: 14px;
}
.boss-entry {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 56px;
  margin: 0 0 12px;
  padding: 10px 12px;
  border-radius: 14px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text);
  text-align: left;
  cursor: pointer;
}
.boss-entry.hot {
  border-color: color-mix(in srgb, var(--accent) 60%, var(--line));
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 25%, transparent);
}
.body-entry {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 44px;
  margin: 12px 0 0;
  padding: 8px 12px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text);
  text-align: left;
  cursor: pointer;
}
.bd-emo {
  font-size: 18px;
  line-height: 1;
}
.bd-t {
  font-size: 13px;
  font-weight: 600;
}
.bd-s {
  flex: 1;
  min-width: 0;
  font-size: 11.5px;
  color: var(--dim);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.be-emo {
  font-size: 26px;
  line-height: 1;
}
.be-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.be-t {
  font-size: 15px;
}
.be-s {
  font-size: 12px;
  color: var(--dim);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.be-badge {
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
.be-go {
  color: var(--dim);
  font-size: 20px;
}
.fo-actions {
  display: flex;
  gap: 8px;
}
.fo-resume {
  padding: 7px 14px;
  border-radius: 10px;
  border: none;
  background: var(--accent);
  color: var(--accent-ink);
  font-weight: 700;
  font-size: 13px;
  cursor: pointer;
}
.fo-cancel {
  padding: 7px 12px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: transparent;
  color: var(--d4);
  font-weight: 600;
  font-size: 13px;
  cursor: pointer;
}
/* Force / Endurance / Agilité : 3 CERCLES sur une ligne (anneau = progression). */
.pillars {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 8px;
  margin-bottom: 18px;
}
.pillar {
  --pc: var(--accent);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 12px 8px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--pc) 9%, var(--surface));
  border: 1px solid color-mix(in srgb, var(--pc) 42%, var(--line));
  cursor: pointer;
}
.pillar:active {
  transform: scale(0.98);
}
.pillar.pow {
  --pc: #ff6a45;
}
.pillar.end {
  --pc: #7bc86c;
}
.pillar.agi {
  --pc: #ffd23f;
}
.pl-ring {
  width: 66px;
  height: 66px;
}
.pl-ring svg {
  width: 100%;
  height: 100%;
}
.plr-track {
  fill: none;
  stroke: color-mix(in srgb, var(--pc) 20%, var(--bg));
  stroke-width: 3;
}
.plr-arc {
  fill: none;
  stroke: var(--pc);
  stroke-width: 3;
  stroke-linecap: round;
}
.plr-n {
  font-size: 15px;
  font-weight: 800;
  fill: var(--text);
}
.pl-name {
  font-size: 12px;
  font-weight: 700;
  color: var(--pc);
}
.tile-group {
  margin-bottom: 18px;
}
.group-lbl {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.8px;
  color: var(--dim);
  margin: 0 2px 8px;
  font-weight: 600;
}
.main-tiles {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
}
.mtile {
  --c: var(--accent); /* couleur par défaut (tuiles dynamiques par sport) */
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 16px 10px 13px;
  border-radius: 16px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
  cursor: pointer;
  overflow: hidden;
  transition:
    transform 0.12s,
    border-color 0.12s;
}
.mtile:active {
  transform: scale(0.97);
  border-color: var(--c);
}
/* 🔥 LA GRANDE TUILE DES DÉFIS — « le centre névralgique de l'app ».
   ⚠️ Elle doit se DISTINGUER des autres cartes de l'accueil, sinon elle n'est qu'une ligne
   de plus : d'où le liseré accent, le fond légèrement chauffé et la taille. C'est le seul
   bloc de l'accueil à porter l'accent en bordure — l'exception fait la hiérarchie. */
/* En-tête pliable (défis, quêtes) : un vrai bouton, cible tactile ≥ 44 px. */
.fold-head {
  width: 100%;
  min-height: 44px;
  margin: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  align-items: center;
}
.fold-head:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
  border-radius: 10px;
}
.fold-sum {
  flex: none;
  max-width: 50%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--dim);
}
.fold-chev {
  flex: none;
  width: 18px;
  text-align: center;
  font-size: 14px;
  color: var(--dim);
}
.defis-hub .fold-head,
.quests .fold-head {
  align-items: center;
}
.folded .fold-head {
  padding-bottom: 0;
}
.fold-head .dh-t {
  flex: 1;
  min-width: 0;
}
.quests {
  margin: 0 0 12px;
  padding: 10px 12px 12px;
  border-radius: 16px;
  border: 1px solid var(--line);
  background: var(--surface);
}
.quests.done {
  border-color: color-mix(in srgb, var(--d1) 55%, var(--line));
}
.qs-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 6px;
}
.qs-t {
  flex: 1;
  min-width: 0;
  font-size: 17px;
  letter-spacing: 0.03em;
  color: var(--text);
}
.qs-reward {
  flex: none;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--accent);
  border: 1px solid color-mix(in srgb, var(--accent) 50%, transparent);
  background: color-mix(in srgb, var(--accent) 10%, transparent);
}
.qs-tiers {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-bottom: 4px;
}
.qs-tier {
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  color: var(--dim);
  border: 1px dashed var(--line);
}
/* Palier atteint, tickets à prendre : l'accent (il y a à faire). */
.qs-tier.on {
  color: var(--accent);
  border: 1px solid color-mix(in srgb, var(--accent) 55%, transparent);
  background: color-mix(in srgb, var(--accent) 10%, transparent);
}
/* Déjà récupéré : le vert du gain, plus rien à faire. */
.qs-tier.got {
  color: var(--d1);
  border: 1px solid color-mix(in srgb, var(--d1) 50%, transparent);
  background: color-mix(in srgb, var(--d1) 10%, transparent);
}
.qs-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 0;
}
/* Objectifs hors de tes sports : proposés pour varier, en retrait. */
.qs-row.extra {
  opacity: 0.72;
}
.qs-row.extra-first {
  margin-top: 4px;
  border-top: 1px dashed var(--line);
}
.qs-row + .qs-row {
  border-top: 1px solid color-mix(in srgb, var(--line) 60%, transparent);
}
.qs-emo {
  flex: none;
  width: 24px;
  text-align: center;
  font-size: 18px;
}
.qs-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.qs-label {
  font-size: 13.5px;
  color: var(--text);
  overflow-wrap: break-word;
}
.qs-bar {
  display: block;
  height: 5px;
  border-radius: 3px;
  background: var(--surface-2);
  overflow: hidden;
}
.qs-bar i {
  display: block;
  height: 100%;
  background: var(--accent);
}
.qs-row.ok .qs-bar i {
  background: var(--d1);
}
.qs-row.ok .qs-label {
  color: var(--dim);
}
.qs-count {
  flex: none;
  min-width: 42px;
  text-align: right;
  font-size: 14px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--text);
}
.qs-row.ok .qs-count {
  color: var(--d1);
}
.qs-claim {
  width: 100%;
  min-height: 44px;
  margin-top: 8px;
  border: none;
  border-radius: 12px;
  font-weight: 700;
  font-size: 14.5px;
  color: #1a1408;
  background: var(--accent);
  cursor: pointer;
}
.qs-claim:disabled {
  opacity: 0.5;
}
.qs-foot {
  margin-top: 6px;
  font-size: 12px;
  color: var(--dim);
}
.defis-hub {
  margin: 0 0 12px;
  padding: 10px 10px 12px;
  border-radius: 16px;
  border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--line));
  background:
    radial-gradient(
      120% 90% at 50% 0%,
      color-mix(in srgb, var(--accent) 10%, transparent),
      transparent 70%
    ),
    var(--surface);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 12%, transparent);
}
.dh-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 0 2px 8px;
}
.dh-t {
  font-size: 17px;
  letter-spacing: 0.03em;
  color: var(--text);
}
/* Deux colonnes dès 344 px : `minmax(0, 1fr)` et non `1fr`, sinon une piste refuse de
   passer sous la taille de son contenu et la grille déborde. */
.dh-cols {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.dh-col {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-height: 116px;
  min-width: 0;
  padding: 9px 10px 10px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--bg);
  color: var(--text);
  text-align: left;
  cursor: pointer;
  transition:
    transform 0.12s ease,
    border-color 0.12s ease;
}
/* ⚠️ L'AFFORDANCE, c'est ce qui manquait : une carte qui ne répond pas au doigt se lit
   comme un panneau. Le `:active` est la seule preuve tactile qu'on a sur un téléphone. */
.dh-col:active {
  transform: scale(0.985);
  border-color: color-mix(in srgb, var(--accent) 50%, var(--line));
}
/* ⚠️ L'ACCENT NE MARQUE QUE CE QUI APPELLE, et SEULS LES CHALLENGES peuvent appeler :
   eux ont un objectif du JOUR, le Défi 360 est un volume hebdomadaire — « 4 exos à
   travailler » n'est pas une urgence. Mis sur les deux, l'accent ne distinguait plus
   rien (la règle des deux signaux de même couleur, v0.746.1), et le 360 l'aurait porté
   presque toujours. Trois états lisibles : à faire (accent) · en cours (neutre) ·
   bouclé (vert, la couleur du gain de la charte). */
.dh-col.call {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--line));
  background:
    radial-gradient(
      140% 100% at 100% 0%,
      color-mix(in srgb, var(--accent) 12%, transparent),
      transparent 62%
    ),
    var(--bg);
}
.dh-col.done {
  border-color: color-mix(in srgb, var(--d1, #7bc86c) 45%, var(--line));
}
.dh-col.empty {
  border-style: dashed;
}
.dh-top {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
}
.dh-emo {
  font-size: 20px;
  line-height: 1;
}
.dh-k {
  font-size: 13px;
  font-weight: 700;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* Le chevron DIT qu'on peut appuyer, à l'endroit où l'œil finit la ligne de titre. */
.dh-go {
  margin-left: auto;
  font-size: 17px;
  line-height: 1;
  color: var(--dim);
}
.dh-col.call .dh-go {
  color: var(--accent);
}
/* Le CONTEXTE, pas l'information : une ligne, tronquée plutôt que de pousser le chiffre
   hors de la carte. */
.dh-name {
  font-size: 11.5px;
  color: var(--dim);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* ⚠️ `margin-top: auto` : les deux colonnes n'ont pas le même nombre de lignes, et sans
   ça leurs gros chiffres flottaient à deux hauteurs différentes. */
.dh-big {
  margin-top: auto;
  display: flex;
  align-items: baseline;
  gap: 4px;
  font-size: 30px;
  line-height: 1;
  color: var(--text);
  small {
    font-size: 11.5px;
    font-weight: 600;
    color: var(--dim);
  }
}
.dh-col.call .dh-big {
  color: var(--accent);
}
.dh-col.done .dh-big,
.dh-col.done .dh-sub {
  color: var(--d1, #7bc86c);
}
.dh-col.done .dh-bar i {
  background: var(--d1, #7bc86c);
}
.dh-big.plus {
  font-size: 26px;
  color: var(--accent);
}
.dh-bar {
  width: 100%;
  height: 6px;
  border-radius: 999px;
  background: var(--surface-2);
  overflow: hidden;
  margin: 5px 0 3px;
}
.dh-bar i {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: var(--accent);
}
.dh-sub {
  font-size: 11px;
  color: var(--dim);
  line-height: 1.25;
  overflow-wrap: anywhere;
}
.dh-col.empty .dh-sub {
  color: var(--accent);
  font-weight: 600;
}
@media (prefers-reduced-motion: reduce) {
  .dh-col {
    transition: none;
  }
  .dh-col:active {
    transform: none;
  }
}
.add-session {
  min-height: 52px;
  margin-bottom: 14px;
  border-radius: 12px;
  font-weight: 700;
}
.empty-sports {
  color: var(--dim);
  font-size: 13px;
  padding: 10px 2px 4px;
}
.picker-card {
  background: var(--surface);
  color: var(--text);
  width: 100%;
  max-width: 520px;
  border-radius: 16px 16px 0 0;
  padding: 16px 14px calc(20px + env(safe-area-inset-bottom, 0px));
}
.picker-title {
  font-size: 17px;
  font-weight: 700;
  margin-bottom: 10px;
}
.picker-back {
  background: none;
  border: none;
  color: var(--text);
  font-size: 22px;
  cursor: pointer;
  margin-right: 4px;
}
.picker-row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  text-align: left;
  padding: 12px 10px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface-2);
  color: var(--text);
  cursor: pointer;
  margin-bottom: 8px;
}
.picker-row:active {
  border-color: var(--accent);
}
.picker-main {
  flex: 1;
  min-width: 0;
}
.picker-name {
  font-weight: 600;
  font-size: 15px;
}
.picker-sub {
  font-size: 12px;
  color: var(--dim);
}
.autre-card {
  background: var(--surface);
  color: var(--text);
  padding: 18px 16px;
  border-radius: 16px;
  width: 320px;
  max-width: 92vw;
}
.autre-title {
  font-size: 18px;
  font-weight: 700;
}
.autre-desc {
  font-size: 12.5px;
  color: var(--dim);
  margin: 4px 0 12px;
}
.autre-dur {
  display: flex;
  gap: 8px;
}
.autre-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 14px;
}
.mt-strip {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 4px;
  background: var(--c);
}
/* Anneau d'XP : icône du sport au centre, arc de progression autour. */
.mt-ring {
  position: relative;
  width: 60px;
  height: 60px;
  margin-top: 4px;
  display: grid;
  place-items: center;
}
.mt-ring svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.mtr-track {
  fill: none;
  stroke: color-mix(in srgb, var(--c) 20%, var(--line));
  stroke-width: 3;
}
.mtr-arc {
  fill: none;
  stroke: var(--c);
  stroke-width: 3;
  stroke-linecap: round;
}
/* Contenu centré de l'anneau : logo du sport + niveau. */
.mt-ring-in {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  line-height: 1;
  gap: 1px;
}
.mt-ic {
  color: var(--c);
}
.mt-lvl-in {
  font-size: 15px;
  font-weight: 800;
  color: var(--text);
}
.mt-name {
  font-weight: 700;
  font-size: 14px;
  letter-spacing: 0.3px;
}
.mt-sig {
  font-size: 10px;
  color: var(--dim);
  letter-spacing: 0.2px;
  white-space: nowrap;
}
</style>
