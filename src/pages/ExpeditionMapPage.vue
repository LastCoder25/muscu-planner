<template>
  <!-- 🗺️ LA CARTE D'EXPÉDITION, hébergée DANS l'Aventure (demandé : « switcher juste cette
       partie sans perdre le haut de la page ») : ressources, effectifs et boîte sont ceux de
       l'Aventure, au-dessus ; on revient au jeu par son sélecteur. ⚠️ C'est l'Aventure qui
       fait tourner la boucle de mise à jour (rapports, retours, reprises, carte) : la lancer
       ici aussi doublerait chaque notification. -->
  <div class="emap">
    <!-- 🗺️ La carte d'une île RANGÉE (demandé : « cliquer sur l'île 1 et voir la carte pour
         gérer les garnisons des miliciens ») : elle remplace la carte active tant qu'on la
         regarde ; « Revenir » ou l'île active dans le sélecteur la referment. -->
    <RemoteIslandMap
      v-if="viewed"
      :island="viewed.island"
      :map="viewed.map"
      :remote="viewed.remote"
      :reserve="viewed.reserve"
      :champions="crossInfo.away[viewed.island.id] ?? 0"
      :busy="archBusy"
      :shippable="shippable[viewed.island.id] ?? 0"
      :active-id="island?.id ?? null"
      :sea-targets="seaTargetsFrom(viewed.island.id)"
      @ship="shipMilitiaFrom"
      @sea="(e) => shipToPoint(viewed!.island.id, e)"
      @close="viewIsland = null"
      @militia="(e) => moveMilitia({ island: viewed!.island.id, ...e })"
    >
      <ArchipelPanel v-bind="archBind" v-on="archOn" />
    </RemoteIslandMap>
    <MapEventSheet v-model="eventOpen" :event="mapEvent" :now="now" />
    <GouffreSheet v-model="gouffreOpen" :now="now" @replay="(p) => (riftReplay = p)" />
    <WorkshopSheet v-model="workshopOpen" :energy="character.energy" :now="now" />
    <!-- ⛵ Qui embarque ? (option A) : avec ou sans le héros, les champions au choix. -->
    <CrossingSheet
      v-model="crossOpen"
      :from="crossAsk?.from ?? 0"
      :to="crossAsk?.to ?? null"
      :active-id="island?.id ?? 0"
      :hero-mode="crossHeroMode"
      :hero-block="crossAsk ? (crossInfo.blocks[crossAsk.to] ?? null) : null"
      :candidates="crossCandidates"
      :militia-points="crossMilitia.points"
      :militia-total="crossMilitia.total"
      :militia-transit="crossMilitia.transit"
      :depart-at="nextCrossingDeparture(now)"
      :hero-depart-at="char.crossingDepartAt(now)"
      :busy="archBusy"
      @confirm="confirmCross"
    />

    <!-- Avant-poste requis pour envoyer des expéditions. Les emplacements vivent
         désormais sur l'écran « Ma base » (v0.664) → on y renvoie explicitement. -->
    <div v-if="!outpostBuilt" class="outpost-hint">
      🧭 Construis un <b>Avant-poste d’expédition</b> depuis <b>Ma base</b> pour envoyer des héros.
      Chaque niveau réduit les temps de trajet.
    </div>

    <!-- Carte -->
    <div v-show="!viewed" class="map-outer">
      <div
        ref="scrollEl"
        class="map-scroll"
        :style="mapH ? { height: mapH + 'px' } : undefined"
        @scroll="onScroll"
      >
        <svg
          :viewBox="`${V.x} ${V.y} ${V.size} ${V.size}`"
          class="map"
          :style="{ width: mapPx + 'px', height: mapPx + 'px' }"
        >
          <!-- Le SOL : mer, côte, prairie, reliefs — même langage que la Base (v0.749). -->
          <!-- 🏝️ En mode archipel : l'île, entourée de mer, avec son port et sa forteresse. -->
          <IslandTerrain v-if="islandTerr && island" :t="islandTerr" :view="V" />
          <MapTerrain v-else :terrain="terrain" :view="{ min: V.x, size: V.size }" />

          <!-- 🌫️ BROUILLARD DE GUERRE (v0.1047) : l'Avant-poste révèle un disque autour de la
               ville, qui grandit à chaque niveau. Au-delà, on devine le relief sans voir
               aucun lieu. Bord fondu (dégradé radial), liseré pointillé pour lire la limite. -->
          <defs v-if="!island">
            <radialGradient
              id="fog-edge"
              gradientUnits="userSpaceOnUse"
              :cx="TOWN.x"
              :cy="TOWN.y"
              :r="fogR + FOG_SOFT"
            >
              <stop :offset="fogInner" stop-color="#15120e" stop-opacity="0" />
              <stop offset="1" stop-color="#15120e" stop-opacity="0.9" />
            </radialGradient>
          </defs>
          <!-- ⚠️ Pas de brouillard sur une île : c'est la MER qui la borne. -->
          <rect
            v-if="!island"
            :x="V.x"
            :y="V.y"
            :width="V.size"
            :height="V.size"
            fill="url(#fog-edge)"
            class="fog"
          />
          <circle
            v-if="!island"
            :cx="TOWN.x"
            :cy="TOWN.y"
            :r="fogR"
            class="fog-rim"
            :class="{ lifting: fogPlan }"
          />
          <!-- Cadre décoratif + boussole (visibles carte dézoomée) -->
          <rect
            :x="V.x + 1.5"
            :y="V.y + 1.5"
            :width="V.size - 3"
            :height="V.size - 3"
            rx="2"
            class="map-frame"
          />
          <rect
            :x="V.x + 3.5"
            :y="V.y + 3.5"
            :width="V.size - 7"
            :height="V.size - 7"
            rx="1"
            class="map-frame thin"
          />
          <g class="compass" :transform="`translate(${V.x + V.size - 100} ${V.y})`">
            <circle cx="90" cy="10" r="5.5" class="comp-bg" />
            <path d="M 90 5 L 91.4 10 L 90 8.7 L 88.6 10 Z" class="comp-needle" />
            <text x="90" y="4" class="comp-n">N</text>
          </g>

          <!-- Trajet du héros (aller/retour, noir=parcouru, bleu=restant). 🧹 Au RETOUR, la part
               déjà refaite n'est plus tracée (demandé, v1.124 : la carte croulait sous les traits) :
               il ne reste que le chemin jusqu'à la ville. -->
          <template v-if="active && hero && !hero.searching">
            <line
              v-if="hero.phase !== 'return'"
              :x1="heroEnd.x"
              :y1="heroEnd.y"
              :x2="hero.x"
              :y2="hero.y"
              class="trail todo"
              :class="{ 'trail-focus': traceKey === 'hero' }"
            />
            <line
              :x1="heroHome.x"
              :y1="heroHome.y"
              :x2="hero.x"
              :y2="hero.y"
              class="trail"
              :class="[
                hero.phase === 'return' ? 'todo' : 'done',
                { 'trail-focus': traceKey === 'hero' },
              ]"
            />
            <!-- Chevrons de direction : s'allument un à un du héros vers la cible
               (sens du déplacement), orientés dans la direction, en boucle. -->
            <path
              v-for="a in travelArrows"
              :key="'arr' + a.i"
              class="dir-arrow"
              d="M -1 -1.5 L 1.4 0 L -1 1.5 Z"
              :transform="`translate(${a.x} ${a.y}) rotate(${a.angle})`"
              :style="{ animationDelay: a.delay + 's' }"
            />
          </template>

          <!-- Trajets des CONVOIS et des GROUPES : même tracé aller/retour que le héros, en
             violet et en pointillés — la couleur seule ne suffit pas à distinguer deux routes.
             ⚠️ Un groupe (⚔️) a son PROPRE motif (tiret-point) : même violet qu'un convoi, sans
             lui les deux routes ne se distinguaient que par un glyphe de 3 unités. -->
          <template v-for="v in movingTravelers" :key="'vt' + v.id">
            <!-- 🧹 Comme le héros : au retour, la part déjà refaite s'efface. -->
            <line
              v-if="v.at.phase !== 'return'"
              :x1="lineEnd(v).x"
              :y1="lineEnd(v).y"
              :x2="v.at.x"
              :y2="v.at.y"
              class="trail van"
              :class="[
                'todo',
                v.kind,
                crewClass(v),
                { 'trail-focus': v.tripKey === traceKey, 'hero-wing': isHeroWing(v) },
              ]"
            />
            <line
              :x1="voyageHome(v).x"
              :y1="voyageHome(v).y"
              :x2="v.at.x"
              :y2="v.at.y"
              class="trail van"
              :class="[
                v.at.phase === 'return' ? 'todo' : 'done',
                v.kind,
                crewClass(v),
                { 'trail-focus': v.tripKey === traceKey, 'hero-wing': isHeroWing(v) },
              ]"
            />
          </template>

          <!-- 🕳️ L'AURÉOLE D'UNE EMBUSCADE — les monstres restés autour d'une faille qui a
             DÉBORDÉ (v0.1009 ; une faille ouverte ne harcèle plus rien). Lisible SANS rien
             sélectionner : le joueur voit un disque, et les destinations dedans.
             ⚠️ Dessinée AVANT les POI (donc dessous) et en `pointer-events: none` : elle
             ne doit ni recouvrir un glyphe ni voler son clic. -->
          <!-- 👁️ LES CERCLES DE DÉTECTION (demandé, 2026-10-04) : la base et chaque lieu fixe
               tenu, en pointillé — on y voit d'où les armées ennemies deviennent visibles. -->
          <circle
            v-for="k in detectCircles"
            :key="'det-' + k.id"
            :cx="k.x"
            :cy="k.y"
            :r="k.r"
            class="detect-ring"
          />
          <circle
            v-for="r in ambushHalos"
            :key="'halo-' + r.id"
            :cx="r.x"
            :cy="r.y"
            :r="r.radius"
            class="rift-halo"
          />

          <!-- 🔴 Le lieu du voyage qu'on a touché sous la carte : un halo DERRIÈRE lui, pour voir
               duquel on parle. Posé aux coordonnées que porte le voyage — le lieu d'un convoi
               est retiré de la carte au départ, il doit se retrouver quand même. -->
          <circle v-if="tracePoi" :cx="tracePoi.x" :cy="tracePoi.y" r="8" class="trip-focus-halo" />

          <!-- 🕯️ LES OBJECTIFS ÉTEINTS (île 3, demandé : « on les voit sur la carte en grisé, on
               ne peut pas les cliquer ») : le fort à sa place, éteint, et au-dessus ce qu'il
               lui reste avant de se rallumer (sorties, ❄️ gelé, heures du plancher). Sous les
               lieux et en `pointer-events: none` : il ne vole aucun toucher. -->
          <g
            v-for="g in emberGhostList"
            :key="'ember-' + g.id"
            class="ember-ghost"
            :class="{ frozen: g.frozen }"
            :transform="`translate(${g.x} ${g.y}) scale(1.15)`"
            aria-hidden="true"
          >
            <rect x="-5.2" y="-5.2" width="10.4" height="10.4" rx="2" class="eg-bg" />
            <text y="1.6" class="eg-emo">{{ g.emoji }}</text>
            <line x1="5.2" y1="-5.2" x2="5.2" y2="-10.4" class="eg-mast" />
            <text y="10.2" class="eg-tag">🕯️ {{ g.short }}</text>
          </g>

          <!-- 🗺️ Les lieux (à prendre, cible du héros, cibles des équipes) : un composant à part
               pour ne pas se re-diffuser à chaque seconde (cf. `MapPoiLayer`). -->
          <!-- ⚔️🗼 LES ARMÉES EN CAMPAGNE ET CE QU'ELLES VISENT (demandé) : la trajectoire en
               tirets rouges jusqu'à la base ou au point fixe attaqué, une flèche au bout, et un
               anneau qui palpite sur la cible. Sous les lieux : on clique toujours l'armée. -->
          <g v-for="a in armyPaths" :key="'ap' + a.id" class="army-path" :class="a.kind">
            <line :x1="a.x1" :y1="a.y1" :x2="a.x2" :y2="a.y2" class="army-line" />
            <path :d="a.arrow" class="army-arrow" />
            <circle :cx="a.tx" :cy="a.ty" :r="a.tr" class="army-target" />
          </g>
          <MapPoiLayer
            :pois="placePois"
            :selected-id="selected?.id ?? null"
            :dimmed-key="dimmedKey"
            :veiled-key="veiledKey"
            :imminent-key="imminentKey"
            :warded-key="wardedKey"
            :rising-key="risingKey"
            :attacked-key="attackedKey"
            :tier-key="tierKey"
            :garrison-key="garrisonKey"
            :odds-key="fortressOddsKey"
            :target="
              active && voyageTargetShown(active, now) && !fixedOnMap(active.poi)
                ? active.poi
                : null
            "
            :travel-targets="travelTargets"
            @select="selectPoi"
          />
          <!-- 🕳️ LE GOUFFRE : hors de la liste des lieux (cf. `gouffre.ts`), donc dessiné ici. -->
          <g
            v-if="gouffre"
            class="gouffre-pin"
            :transform="`translate(${gouffre.x} ${gouffre.y})`"
            role="button"
            :aria-label="gouffreLabel"
            data-test="gouffre-pin"
            @click.stop="gouffreOpen = true"
          >
            <circle r="7.5" class="gp-hit" />
            <ellipse rx="6.2" ry="4.6" class="gp-rim" />
            <ellipse rx="4.4" ry="3" class="gp-hole" />
            <ellipse rx="2.4" ry="1.5" class="gp-deep" />
            <g class="gp-tag" :class="{ stop: gouffreAlert }">
              <rect x="-8" y="5.6" width="16" height="4.6" rx="2.3" />
              <text y="8.9">{{ gouffreAlert ? '⛺' : '🕳️' }} étage {{ gouffre.floor }}</text>
            </g>
          </g>
          <!-- ✨ Un objectif ennemi qui vient d'apparaître (nid, cimetière, brèche…). -->
          <PoiAppearFx v-if="appearing.length" :items="appearing" />

          <!-- 🔍 ON FOUILLE SUR PLACE (filon, ruines d'un héros tombé…) : plus de tracé, un
               anneau qui se remplit au rythme de la fouille (trait PLEIN : les cercles de
               détection sont en pointillé) et la loupe au coin du lieu avec le nombre de
               chercheurs. Aucun chrono : le temps restant se lit sur la tuile du voyage. -->
          <g
            v-for="s in fouilles"
            :key="'fo' + s.poiId"
            class="fouille"
            :class="{ 'trail-focus': !!traceKey && s.keys.includes(traceKey) }"
          >
            <title>Fouille en cours · {{ s.count }} sur place</title>
            <circle :cx="s.x" :cy="s.y" :r="SEARCH_R" class="fouille-track" />
            <circle
              :cx="s.x"
              :cy="s.y"
              :r="SEARCH_R"
              pathLength="1"
              class="fouille-ring"
              :stroke-dasharray="`${s.frac} 1`"
              :transform="`rotate(-90 ${s.x} ${s.y})`"
            />
            <g class="fouille-badge">
              <rect :x="s.x + 3.4" :y="s.y - 8.6" width="8.6" height="3.6" rx="1.8" />
              <text :x="s.x + 7.7" :y="s.y - 6.75">🔍×{{ s.count }}</text>
            </g>
          </g>

          <!-- Héros -->
          <!-- 🔙 Une troupe encore en route se touche pour la faire rebrousser chemin : une cible
               élargie (transparente) sous le marqueur, qui est trop petit pour un doigt. -->
          <g v-for="v in movingTravelers" :key="'vm' + v.id" :class="{ recallable: !!v.recall }">
            <circle
              v-if="v.recall"
              :cx="v.at.x"
              :cy="v.at.y"
              r="7"
              class="recall-hit"
              role="button"
              :aria-label="`Faire demi-tour : ${v.recallLabel}`"
              @click.stop="askRecall(v.recall, v.recallInfo)"
            />
            <!-- 🏠 Une troupe qui RENTRE porte un anneau turquoise (demandé, v1.245.0) : on
                 distingue d'un coup d'œil les retours des départs. -->
            <circle
              v-if="v.homeward"
              :cx="v.at.x"
              :cy="v.at.y"
              :r="(crewClass(v) ? 3.7 : 3) + 1.3"
              class="home-ring"
            />
            <!-- 🏰🛡️ Un renfort dit QUI il porte : champions (or, 🏰), miliciens (vert, 🛡️)
                 ou les deux (🏰 + pastille 🛡️). Pion un peu plus gros pour se lire. -->
            <circle
              :cx="v.at.x"
              :cy="v.at.y"
              :r="crewClass(v) ? 3.7 : 3"
              class="van-mark"
              :class="[v.kind, crewClass(v), { 'hero-wing': isHeroWing(v) }]"
            />
            <text
              :x="v.at.x"
              :y="v.at.y + (crewClass(v) ? 1.3 : 1.1)"
              class="van-emo"
              :class="{ 'crew-emo': crewClass(v) }"
            >
              {{ v.emo }}
            </text>
            <g v-if="crewClass(v) === 'crew-mixed'" class="crew-badge">
              <title>Champions et miliciens</title>
              <circle :cx="v.at.x - 3.2" :cy="v.at.y - 3.2" r="2.1" />
              <text :x="v.at.x - 3.2" :y="v.at.y - 2.35">🛡️</text>
            </g>
            <!-- 🏥 Il rentre à l'infirmerie (demandé : le voir d'un coup d'œil sur la carte). -->
            <g v-if="v.infirmary" class="infirm-badge">
              <title>Rentre à l’infirmerie</title>
              <circle :cx="v.at.x + 3" :cy="v.at.y - 3" r="2.3" />
              <text :x="v.at.x + 3" :y="v.at.y - 2.05">🏥</text>
            </g>
          </g>

          <g v-if="active && hero && !hero.searching" :class="{ recallable: heroRecallable }">
            <circle
              v-if="heroRecallable"
              :cx="hero.x"
              :cy="hero.y"
              r="7"
              class="recall-hit"
              role="button"
              aria-label="Faire demi-tour : ton héros"
              @click.stop="askRecall({ kind: 'hero' }, heroRecallInfo)"
            />
            <circle
              v-if="hero.phase === 'return'"
              :cx="hero.x"
              :cy="hero.y"
              r="4.7"
              class="home-ring"
            />
            <circle :cx="hero.x" :cy="hero.y" r="3.4" class="hero" />
            <text :x="hero.x" :y="hero.y + 1.2" class="hero-emo">🧝</text>
            <g v-if="heroInfirmary" class="infirm-badge">
              <title>Rentre à l’infirmerie</title>
              <circle :cx="hero.x + 3.3" :cy="hero.y - 3.3" r="2.3" />
              <text :x="hero.x + 3.3" :y="hero.y - 2.35">🏥</text>
            </g>
          </g>

          <!-- Ville (centre) : la MÊME enceinte que l'écran Base, en miniature — terre
               battue, octogone, tourelles aux sommets, corps de garde au nord, porte au
               sud et son chemin. On reconnaît sa base depuis la carte. 🏘️ Sur les îles 2 à 5
               c'est un VILLAGE DE PÊCHEURS (`MapTown`, signalé 2026-10-04).
               🏠 CLIQUABLE (2026-09-29, demandé) : comme un lieu fixe, elle montre qui s'y
               trouve (héros, champions, miliciens) et permet de les envoyer ailleurs. -->
          <g
            class="town"
            role="button"
            tabindex="0"
            :aria-label="`${townIsVillage ? 'Le village du port' : 'Ta base'} — ${baseChamps.length} champion(s) présent(s)`"
            @click="baseOpen = true"
            @keydown.enter.prevent="baseOpen = true"
            @keydown.space.prevent="baseOpen = true"
          >
            <!-- ⚫ Qui est là, en points sous la ville (`townDots`, dessinés par `MapTown`). -->
            <MapTown :island="island?.id ?? null" :row="townRow" />
          </g>

          <!-- ⚔️ LES ARMÉES AU PREMIER PLAN (signalé : « les icônes des attaques passent sous les
               bâtiments, celle en cours disparaît derrière la base ») : dessinées APRÈS la ville
               et les lieux, pour qu'une armée arrivée au pied des murs reste visible et
               cliquable. Même composant que les lieux, sans cibles de voyage. -->
          <!-- ⚔️ L'armée touchée dans la liste des attaques (demandé : « une aura pour la trouver
               sur la carte ») : relue à chaque tick, elle suit l'armée qui marche. -->
          <circle
            v-if="focusArmyPoi"
            :cx="focusArmyPoi.x"
            :cy="focusArmyPoi.y"
            r="9"
            class="trip-focus-halo army-focus-halo"
          />
          <!-- ⚔️ La bande qu'on intercepte marche VERS le point de rencontre pendant que le
               groupe y court : on voit les deux colonnes converger, et le choc s'annonce là
               où elles se croiseront. -->
          <g v-for="b in shownBands" :key="'band' + b.id" class="band-march">
            <line :x1="b.x" :y1="b.y" :x2="b.meetX" :y2="b.meetY" class="band-path" />
            <circle :cx="b.meetX" :cy="b.meetY" r="6.5" class="clash-ring" />
            <circle :cx="b.x" :cy="b.y" r="3.2" class="band-mark" />
            <text :x="b.x" :y="b.y + 1.1" class="van-emo">{{ b.emo }}</text>
          </g>
          <MapPoiLayer
            :pois="armyPois"
            :selected-id="selected?.id ?? null"
            :dimmed-key="dimmedKey"
            :veiled-key="veiledKey"
            :imminent-key="imminentKey"
            :rising-key="risingKey"
            :attacked-key="attackedKey"
            :target="null"
            :travel-targets="[]"
            @select="selectPoi"
          />
        </svg>
      </div>

      <!-- ⛵ EN MER (demandé) : la traversée remplace la carte, avec le temps restant avant
           d'accoster. L'archipel reste au-dessus pour regarder une île rangée. -->
      <CrossingScene v-if="sailing" :crossing="sailing" :now="now" />

      <!-- Indicateurs de bord : flèche vers les activités hors écran -->
      <button
        v-for="e in edgeIndicators"
        :key="'edge' + e.id"
        class="edge-ind"
        :style="{ left: e.x + 'px', top: e.y + 'px', '--rk': rankOf(e.poi).color }"
        @click="panToPoi(e.poi)"
      >
        <span class="ei-arrow" :style="{ transform: `rotate(${e.deg}deg)` }">➤</span>
        <span v-if="isRiftPoi(e.poi)" class="ei-emo ei-rift">
          <RiftPortal :color="rankOf(e.poi).color" :seed="seedOf(e.poi.id)" still />
        </span>
        <span v-else class="ei-emo">{{ POI_EMO[e.poi.type] }}</span>
      </button>

      <!-- 🧭 QUI PEUT PARTIR, en colonne à gauche de la carte (demandé) : le héros, puis les
           champions par rang. Même composant que la ligne de l'Aventure : mêmes règles. -->
      <AvailabilityLine v-if="!viewed" class="map-avail" :now="now" by-rank vertical />

      <!-- 🏝️ L'archipel, en haut à droite de la carte : l'île actuelle, et au toucher toutes
           les îles avec la fiche de celle qu'on choisit. -->
      <ArchipelPanel v-if="!viewed" v-bind="archBind" inset v-on="archOn" />

      <!-- 🚀 RELANCE RAPIDE, épinglée dans le coin en haut à droite (demandé) : calcule et envoie les
           expéditions avec les derniers critères du planificateur (seuil, priorités, points ennemis,
           armées…), sans relecture. Grisée tant que personne ne peut partir ou qu'un calcul tourne. -->
      <button
        v-if="!viewed"
        type="button"
        class="quick-plan"
        :class="{ busy: planner.running.value || !!planner.launching.value }"
        :disabled="
          planner.running.value ||
          !!planner.launching.value ||
          !!planner.sending.value ||
          planner.nothingToPlan.value
        "
        :aria-label="`Relancer les expéditions : ${planner.criteria.value}`"
        :title="`Relancer et envoyer : ${planner.criteria.value}`"
        data-test="quick-plan"
        @click="planner.quickRelaunch()"
      >
        <span aria-hidden="true">🚀</span>
      </button>

      <!-- 🎲 L'événement à choix du moment, sous la relance rapide. -->
      <button
        v-if="!viewed && mapEvent"
        type="button"
        class="map-event"
        :aria-label="`Événement : ${mapEvent.title}`"
        data-test="map-event"
        @click="eventOpen = true"
      >
        <span aria-hidden="true">{{ mapEvent.emoji }}</span>
      </button>

      <!-- 🕳️ Le Gouffre ouvert : son étage, et une pastille quand l'équipe n'avance plus. -->
      <button
        v-if="!viewed && gouffre"
        type="button"
        class="gouffre-btn"
        :class="{ alert: gouffreAlert, second: !!mapEvent }"
        :aria-label="gouffreLabel"
        data-test="gouffre-btn"
        @click="gouffreOpen = true"
      >
        <span aria-hidden="true">🕳️</span><b aria-hidden="true">{{ gouffre.floor }}</b>
      </button>

      <!-- Zoom -->
      <div class="zoom-ctl">
        <div class="zoom-col">
          <button class="zoom-b" aria-label="Dézoomer" @click="zoom(-1)">−</button>
          <button class="zoom-b" aria-label="Recentrer" @click="centerTown">⌂</button>
          <button class="zoom-b" aria-label="Zoomer" @click="zoom(1)">+</button>
        </div>
      </div>

      <!-- 🗂️ LES TUILES PAR-DESSUS LA CARTE (essai, demandé : un bouton à côté de ↕️ pour les
           expéditions et un pour les places fortes ; toucher une tuile ferme l'affichage et
           centre la carte sur son tracé ou son lieu). Les expéditions ne s'affichent plus que là
           (demandé) ; sous la carte ne restent que les places fortes. -->
      <div v-if="overlay && !viewed" class="map-overlay" role="dialog" :aria-label="overlayTitle">
        <div class="mo-head" :class="{ bare: overlay === 'ctl' }">
          <span v-if="overlay !== 'ctl'" class="mo-title">{{ overlayTitle }}</span>
          <button type="button" class="mo-x" aria-label="Fermer" @click="overlay = null">✕</button>
        </div>
        <template v-if="overlay === 'trips'">
          <div v-if="!trips.length && !attacks.length" class="map-tab-empty">
            <p>Aucune expédition en cours ni armée en marche.</p>
            <button
              type="button"
              class="map-tab-go"
              data-test="trips-plan"
              @click="overlay = 'plan'"
            >
              🪄 Planifier des expéditions
            </button>
          </div>
          <TripsPanel
            :focus="focusTrip"
            :trips="trips"
            :hero-profile="character.profile"
            :attacks="attacks"
            :holds="attackHolds"
            :now="coarseNow"
            :boosts="tripBoosts"
            :busy="boostBusy"
            @update:focus="pickOverlayTrip"
            @boost="boostTrip"
            @attack="(p: Poi) => ((overlay = null), openAttack(p))"
          />
        </template>
        <ExpeditionPlanner
          v-else-if="overlay === 'plan' || overlay === 'repart'"
          :key="overlay"
          :planner="planner"
          :section="overlay"
          :daily="daily"
          :daily-reward="dailyReward"
          @open="openPlannedRow"
        />
        <ControlPointsSheet
          v-else
          :model-value="true"
          inline
          :rows="ctlRoster"
          :advs="char.advList"
          :reinforceable="reinforceable"
          :islands="storedProd"
          :here="island"
          @open="(p: Poi) => ((overlay = null), openFromList(p))"
          @reinforce="(p: Poi) => ((overlay = null), (quickId = p.id))"
        />
      </div>
    </div>

    <!-- 🏠 La base, comme un lieu fixe : qui y est, et où les envoyer. -->
    <BaseGarrisonSheet
      v-model="baseOpen"
      :champs="baseChamps"
      :away="char.advList.length - baseChamps.length"
      :mil-home="milHome"
      :hero-home="!heroUnavailable"
      :hero-status="heroBaseStatus"
      :returning="baseReturning"
      :advs="advById"
      :targets="baseTargets"
      :leg-min="baseLegMin"
      :busy="ctlBusy"
      @send="sendFromBase"
      @recall="openHomeRecall"
    />
    <RecallHomeSheet v-model="homeRecallOpen" :hero-level="heroLevel" />
    <!-- ⚔️⏱️ ILS ARRIVERONT TROP TARD (2026-10-06, demandé : « on affiche tous les champions et
         héros ; s'ils ne peuvent pas arriver à temps, une fenêtre de confirmation avec leurs
         portraits et leur lieu de départ »). Partir reste possible : un boost ⚡ en route peut
         suffire, sinon l'équipe rentre sans combattre. -->
    <q-dialog v-model="lateAsk">
      <div class="late-ask">
        <p class="la-title">⏱️ Trop tard pour croiser l’armée</p>
        <p class="la-text">
          L’armée atteindra sa cible avant {{ lateMembers.length > 1 ? 'eux' : 'lui' }} :
        </p>
        <ul class="la-list">
          <li v-for="m in lateMembers" :key="m.id" class="la-row">
            <span class="la-emo"
              ><ChampionPortrait v-if="m.adv" :champion-id="m.adv.championId">{{
                advTitle(m.adv)?.emoji ?? '🧑'
              }}</ChampionPortrait
              ><template v-else>🧝</template></span
            >
            <span class="la-main">
              <span class="la-name">{{ m.adv ? m.adv.name : 'Ton héros' }}</span>
              <span class="la-where">part de {{ m.where }}</span>
            </span>
          </li>
        </ul>
        <p class="la-text">
          Un boost ⚡ utilisé en route peut les faire arriver à temps<template v-if="boostStock">
            (tu en as {{ boostStock }})</template
          ><template v-else> (tu n’en as aucun)</template>. Sinon l’équipe rentrera sans combattre.
        </p>
        <div class="la-actions">
          <button type="button" class="la-btn" @click="lateAsk = false">Annuler</button>
          <button
            type="button"
            class="la-btn go"
            :disabled="!canSendPartyNow"
            @click="doSendParty(true)"
          >
            Envoyer quand même
          </button>
        </div>
      </div>
    </q-dialog>
    <!-- ➕ Renfort direct depuis une case libre de la liste (cf. `QuickReinforceSheet`). -->
    <QuickReinforceSheet
      :poi="quickPoi"
      :champs="freeSorted"
      :champ-free="quickFree.champ"
      :mil-free="quickFree.total"
      :mil-room="quickFree.mil"
      :mil-anyway="quickFree.milAnyway"
      :mil-home="milHome"
      :militia-min="quickMilitiaMin"
      :champ-min="quickChampMin"
      :arrival="quickArrival"
      :sources="quickSources"
      :hold="quickHold"
      :sel="quickSel"
      :sel-hold="quickSelHold"
      :busy="ctlBusy"
      :hero-offer="quickHeroOffer"
      @toggle-hero="quickSel = toggleReinfHero(quickSel, quickFree)"
      @close="quickId = null"
      @toggle-champ="(id: string) => (quickSel = toggleReinfChamp(quickSel, id, quickFree))"
      @militia="(n: number) => (quickSel = setReinfMilitia(quickSel, n, milHome, quickFree))"
      @transfer="
        (from: string, id: string) =>
          (quickSel = toggleReinfTransfer(quickSel, from, id, quickFree))
      "
      @send="quickSend"
    />

    <!-- Panneau POI sélectionné -->
    <transition name="sheet">
      <div v-if="selected" ref="sheetEl" class="sheet">
        <!-- 🗂️ LA FICHE DU LIEU (demandé : « toutes ses infos dans une grande tuile propre,
             au-dessus du choix des membres ») : ce qui s'y trouve, ce que ça rapporte, ce que ça
             coûte et ce qu'on risque, EN UN SEUL ENDROIT. En dessous, il ne reste que des
             ACTIONS (envoyer le héros, composer l'équipe). ⚠️ Aucune valeur n'est recalculée
             ici : la grille lit les MÊMES `computed` qu'avant (`poiFacts`). -->
        <PoiCard
          :poi="selected"
          :rank="selectedRank"
          :sub="poiSub"
          :engaged="engagedTrip"
          :facts="poiFacts"
          :ambush-left="selectedAmbushLeft"
          :is-rift="!!selectedRift"
          :warband="selectedWarband"
          :seal-stock="sealStock"
          :busy-seal="busySeal"
          @close="selected = null"
          @seal="doSeal"
        />
        <!-- 🔍 QUI EST SUR CE LIEU (demandé : « sur les lieux où les champions récoltent sur
             place, voir en cliquant dessus les champions et/ou le héros qui y sont ») : en
             récolte (violet, temps restant) ou en chemin vers lui. -->
        <GarrisonStrip
          v-if="siteCells.length"
          :cells="siteCells"
          :title="siteTitle"
          :advs="advById"
        />
        <!-- ⚔️ D'autres équipes y marchent déjà : on peut en envoyer une de plus. -->
        <p v-if="marchingNote && !engagedTrip" class="sh-note">⚔️ {{ marchingNote }}</p>
        <!-- 🩸 UN LIEU ENNEMI USÉ : sa troupe garde les pertes de ses combats, et se renforce au fil
             de tes trajets (`wornChip`, la phrase de `wearLabel`). -->
        <ForecastChips v-if="wornView" :view="wornView" />
        <!-- 🏅 L'ANCIENNETÉ du point (2026-09-30) : son cran, ce qu'il rapporte, ce qu'il attire. -->
        <p v-if="tierLine" class="ctl-line ctl-tier">
          <b>{{ tierLine.title }}</b> <span class="ctl-dim">· {{ tierLine.detail }}</span>
        </p>
        <!-- 📜 LA DERNIÈRE ATTAQUE (demandé) : gardée sur le lieu, car la boîte 📬 l'oublie en
             moins d'un jour. Toucher la ligne rouvre le rapport complet (lecture seule). -->
        <button v-if="lastAttack" type="button" class="ctl-last" @click="openLastAttack">
          <span class="ctl-last-t">{{ lastAttack.title }}</span>
          <span class="ctl-dim">· {{ lastAttackWhen }} · voir le rapport ›</span>
        </button>
        <!-- 🛡️⚔️ UN LIEU ENNEMI : des miliciens peuvent partir À L'AVANCE (demandé), même si une
             attaque y marche déjà — c'est tout l'intérêt. Pris à leur arrivée, ils occupent les
             places libres ; sinon ils font demi-tour vers la base (`settleReinforcements`). -->
        <div v-if="enemyMilitia" class="ctl-panel">
          <p v-if="enemyMilitia.enRoute" class="ctl-line">
            🛡️ <b>{{ enemyMilitia.enRoute }}</b> milicien{{
              enemyMilitia.enRoute > 1 ? 's' : ''
            }}
            en route · arrivée dans {{ formatDuration(enemyMilitia.inMs) }}
            <span class="ctl-dim">· demi-tour si le lieu est encore ennemi</span>
          </p>
          <button
            type="button"
            class="slot-tile enemy-mil"
            aria-label="Envoyer des miliciens à l’avance"
            :disabled="!enemyMilitia.canSend"
            @click="openQuick"
          >
            <span class="slot-plus">🛡️</span>
            <span class="slot-name">{{
              enemyMilitia.canSend ? 'Miliciens à l’avance' : 'Aucun milicien disponible'
            }}</span>
          </button>
        </div>
        <!-- ⚔️ Déjà attaqué : plus rien à envoyer, la fiche s'arrête à ce qu'il rapporte. -->
        <template v-if="!engagedTrip">
          <!-- 🏰 UN POINT DE CONTRÔLE TENU : sa garnison, ce qu'il produit, quand l'ennemi
             revient. On ramène, on renforce ; la production arrive toute seule. -->
          <div v-if="liveControl?.owner === 'player'" class="ctl-panel">
            <!-- 🧺 LA PRODUCTION EN TÊTE (demandé : « l’info de la rune est perdue au milieu de
               tout le détail ») : ce qui attend en gros, la jauge et le TEMPS avant la suite,
               le débit en petit (`controlYieldCard`). Plus de bouton de récolte (2026-09-29) : ce qu'il
               produit est versé tout seul (`autoCollectControls`). -->
            <div
              v-if="yieldCard"
              class="yield-card"
              :class="{ ready: yieldCard.ready, full: yieldCard.full }"
            >
              <div class="yield-head">
                <span class="yield-emo">{{ yieldCard.emoji }}</span>
                <span class="yield-main">
                  <b class="yield-value">{{ yieldCard.value }}</b>
                  <span class="yield-what">{{ yieldCard.what }}</span>
                </span>
              </div>
              <div v-if="yieldCard.pct !== null" class="yield-bar">
                <i :style="{ width: Math.round(yieldCard.pct * 100) + '%' }" />
              </div>
              <p v-if="yieldCard.gauge" class="yield-gauge">
                {{ yieldCard.full ? '✅' : '⏳' }} {{ yieldCard.gauge }}
              </p>
              <p v-if="yieldCard.rate" class="yield-rate">{{ yieldCard.rate }}</p>
            </div>
            <!-- 💎 LE LAPIDAIRE, UNE USINE (v1.254.0) : la compétence verte qu'il fabrique, du
                 niveau 0 au niveau 5, puis versée au stock ; chaque tuile garde son avancement. -->
            <div v-if="liveControl.kind === 'lapidary'" class="carto-box">
              <p class="carto-q">
                💎 Quelle compétence verte fabriquer ? Au niveau 5, elle part dans ton stock et il
                en recommence une.
              </p>
              <div class="carto-grid forge-grid">
                <button
                  v-for="k in forgeTiles"
                  :key="k.id"
                  type="button"
                  class="carto-tile forge-tile"
                  :class="{ on: k.on }"
                  :aria-pressed="k.on"
                  :aria-label="`Fabriquer ${k.name}`"
                  :disabled="ctlBusy"
                  @click="chooseForge(k.id)"
                >
                  <span class="carto-emo">{{ k.emoji }}</span>
                  <span class="carto-lab">{{ k.name }}</span>
                  <span v-if="k.on || k.level > 0" class="forge-pill" :class="{ on: k.on }"
                    >Nv {{ k.level }}/5</span
                  >
                </button>
              </div>
              <p v-if="forgePending" class="carto-q forge-wait">
                ⏳ Sa production attend ton choix : elle ira à la première compétence choisie.
              </p>
            </div>
            <!-- 🗺️ LE CARTOGRAPHE : le lieu qu'il fait revenir sur l'île (`CARTO_TYPES`). -->
            <div v-if="liveControl.kind === 'cartographer'" class="carto-box">
              <p class="carto-q">🗺️ Quel lieu faire revenir plus souvent ?</p>
              <div class="carto-grid">
                <button
                  v-for="t in CARTO_TYPES"
                  :key="t"
                  type="button"
                  class="carto-tile"
                  :class="{ on: liveControl.favor === t }"
                  :aria-pressed="liveControl.favor === t"
                  :disabled="ctlBusy"
                  @click="chooseCarto(t)"
                >
                  <span class="carto-emo">{{ POI_EMO[t] }}</span>
                  <span class="carto-lab">{{ POI_LABEL[t] }}</span>
                </button>
              </div>
            </div>
            <!-- ⛵ LA FORTERESSE EST LE PORT (signalé : « elle me permet d'envoyer des champions
               mais je ne sais pas où ») : on dit à quoi sert sa garnison, et on traverse d'ici.
               Mêmes îles et mêmes refus que le panneau de l'archipel (`crossInfo`). -->
            <div v-if="liveControl.kind === 'fortress'" class="port-box">
              <p class="port-txt">
                ⛵ <b>Le port de l'île.</b> Tu choisis qui embarque : ton héros (obligatoire pour
                une île jamais visitée), sa garnison et tes champions libres — ceux postés sur un
                autre lieu restent sur l'île.
              </p>
              <p v-if="sailing" class="port-txt">
                En mer vers l'île {{ sailing.to }} : la traversée se suit dans le panneau de
                l'archipel, en haut de la carte.
              </p>
              <template v-else>
                <q-btn
                  v-for="t in portTargets"
                  :key="t.id"
                  no-caps
                  unelevated
                  class="port-btn"
                  :color="t.block && !t.visited ? 'grey-8' : 'primary'"
                  :text-color="t.block && !t.visited ? undefined : 'dark'"
                  :disable="(!!t.block && !t.visited) || archBusy"
                  :label="`⛵ Traverser vers l'île ${t.id} · ${t.name}`"
                  @click="crossTo(t.id)"
                />
                <p v-for="t in portBlocked" :key="'b' + t.id" class="port-why">
                  Île {{ t.id }} : {{ t.block }}
                </p>
              </template>
            </div>
            <!-- 🏰 QUI L'OCCUPE, EN FRISE (2026-10-09, demandé : « les tuiles de garnison me gênent »)
               : une case par place, dans le langage des frises de voyage — les TITULAIRES
               d'abord, puis la MILICE (deux réserves de places séparées). Toucher un occupant le
               choisit pour les actions dessous, toucher une place libre ouvre le renfort. -->
            <GarrisonStrip
              :cells="champStrip"
              :title="champStripTitle"
              :advs="advById"
              @toggle="toggleRecall"
              @add="openQuick"
            />
            <GarrisonStrip
              v-if="acceptsMilitia(liveControl)"
              militia
              :cells="milStrip"
              :title="`🛡️ Milice · ${controlMilitia.length}/${militiaSeatsOf(liveControl.kind)}`"
              :note="milStripNote.text"
              :note-tone="milStripNote.tone"
              @toggle="toggleRecall"
              @add="openQuick"
            />
            <p class="gs-hint ctl-dim">
              Touche un membre pour le ramener ou le remplacer · ＋ pour renforcer
            </p>
            <!-- ⚔️⏳ UNE ATTAQUE COMBINÉE PART D'ICI (signalé : « des troupes attendent leur départ
               sur un lieu fixe mais je n'ai pas d'indication ») : combien, quand, vers quoi. -->
            <div v-for="w in ctlAttackWaits" :key="'atk' + w.key" class="ctl-plan">
              <span class="ctl-plan-main"
                >⚔️ <b>{{ w.count }}</b> champion{{ w.count > 1 ? 's' : '' }} en attente · partent
                dans {{ w.departIn }} ({{ w.departAt }}) pour l’attaque sur
                <b>{{ w.target }}</b></span
              >
            </div>
            <button
              v-if="liveControl.hero || liveControl.heroComing"
              type="button"
              class="ctl-recall ctl-back"
              :disabled="ctlBusy"
              @click="recallHero"
            >
              {{
                liveControl.heroComing
                  ? '🔙 Le héros fait demi-tour'
                  : '🦸 Rappeler le héros à la base'
              }}
            </button>
            <!-- 🧝 LE HÉROS EN GARNISON (2026-10-05, demandé) : il prend 2 places sur les 5. -->
            <template v-else-if="heroPostOffer">
              <button
                type="button"
                class="ctl-recall"
                :disabled="ctlBusy || !!heroPostOffer.why"
                @click="sendHeroHere"
              >
                🦸 Envoyer le héros en garnison · 2 places
              </button>
              <p class="car-cap">
                {{ heroPostOffer.why ?? `🧭 arrive dans ${formatDurationMin(heroPostOffer.min)}` }}
              </p>
            </template>
            <button
              v-if="ctlRecallSel.length"
              type="button"
              class="ctl-recall ctl-back"
              :disabled="ctlBusy"
              @click="releaseCtl"
            >
              {{ recallSelLabel }}
            </button>
            <!-- ⇄ REMPLACER (demandé) : UN membre coché peut échanger sa place avec quelqu'un de
               la base ou d'un autre point. Chaque ligne dit la tenue APRÈS l'échange, le
               trajet, et ce que devient l'autre point. Le remplacé part prendre la place du
               remplaçant (`swapGarrison`). -->
            <div v-if="swapOut && swapCandidates.length" class="swap">
              <button
                type="button"
                class="swap-toggle"
                :aria-expanded="swapOpen"
                @click="swapOpen = !swapOpen"
              >
                <span class="swap-tt">
                  ⇄ <b>Remplacer {{ swapOut.name }}</b>
                  <span v-if="swapOut.loss" class="ctl-dim"
                    >· apporte {{ swapOut.loss.loss }} % de tenue</span
                  >
                </span>
                <span class="swap-count" :class="{ none: !swapAvail }">{{
                  swapAvail ? `${swapAvail} dispo` : 'aucun'
                }}</span>
                <q-icon :name="swapOpen ? 'expand_less' : 'expand_more'" size="20px" />
              </button>
              <div v-if="swapOpen" class="swap-groups">
                <div v-for="g in swapGroups" :key="g.key" class="swap-group">
                  <p class="swap-ghead">
                    <span>{{ g.key === SWAP_BASE_KEY ? '🏠 Base' : g.label }}</span>
                    <span class="ctl-dim">{{ g.avail }}/{{ g.rows.length }} dispo</span>
                  </p>
                  <div class="swap-list">
                    <button
                      v-for="r in g.rows"
                      :key="r.key"
                      type="button"
                      class="swap-row"
                      :disabled="!!r.why || ctlBusy"
                      :title="r.why ?? ''"
                      @click="swapCtl(r)"
                    >
                      <span class="swap-who">
                        <span class="swap-name">{{ r.adv ? '🗡️' : '🛡️' }} {{ r.name }}</span>
                        <span class="swap-sub">{{
                          r.why ?? `🧭 ${formatDurationMin(r.min)}`
                        }}</span>
                        <span v-if="r.other" class="swap-sub"
                          >là-bas : {{ r.other.before }} → {{ r.other.after }} %</span
                        >
                      </span>
                      <span v-if="!r.why" class="swap-res">
                        <b>{{ r.pct }} %</b>
                        <span class="swap-delta" :class="{ up: r.delta > 0, down: r.delta < 0 }"
                          >{{ r.delta > 0 ? '+' : r.delta < 0 ? '−' : '='
                          }}{{ r.delta ? Math.abs(r.delta) : '' }}</span
                        >
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
            <!-- ⇄ TRANSFERT (2026-09-29, demandé) : la sélection part directement renforcer un
               AUTRE point tenu, comme un renfort parti de la base. Une tuile par point, grisée
               AVEC la raison (`transferBlocker`, la règle du store). -->
            <div v-if="transferTargets.length" class="xfer">
              <p class="car-cap">⇄ <b>ou transférer</b> vers un autre point :</p>
              <div class="xfer-grid">
                <button
                  v-for="t in transferTargets"
                  :key="t.id"
                  type="button"
                  class="xfer-tile"
                  :disabled="!!t.why || ctlBusy"
                  :title="t.why ?? ''"
                  @click="transferCtl(t.id)"
                >
                  <span class="xfer-emo">{{ t.emo }}</span>
                  <span class="xfer-main">
                    <span class="xfer-name">{{ t.label }}</span>
                    <span class="xfer-sub">{{
                      t.why ??
                      `🧭 ${formatDurationMin(t.min)} · ${t.enemy ? 'ennemi' : Number.isFinite(t.free) ? `${t.free} place${t.free > 1 ? 's' : ''}` : 'sans limite'}`
                    }}</span>
                    <!-- 🛡️ Des miliciens vers un lieu plein (demandé) : ils partent quand même,
                         et font demi-tour vers la base si c'est encore plein à l'arrivée. -->
                    <span v-if="!t.why && t.enemy" class="xfer-over"
                      >⚔️ demi-tour vers la base s’il est encore ennemi</span
                    >
                    <span v-else-if="!t.why && t.over > 0" class="xfer-over"
                      >🔄 {{ t.over }} en trop : demi-tour si plein</span
                    >
                  </span>
                </button>
              </div>
            </div>
            <!-- ⛵🏰 Ou ses MILICIENS par la mer, vers un lieu fixe d'une autre île
                 (`shipPointBlocker`, la règle du store). -->
            <MilitiaSeaSend
              v-if="island && livePoi && liveControl?.owner === 'player'"
              :destinations="seaTargetsFrom(island.id)"
              :max="militiaIn(liveControl.garrison).length"
              :busy="archBusy"
              @send="(e) => shipToPoint(island!.id, { fromPoint: livePoi!.id, ...e })"
            />
            <!-- ⚠️ SANS DÉFENSE : la mine reste à nous, mais la prochaine attaque la reprendra
               (décision de l'utilisateur) — sauf si un renfort arrive avant. -->
            <!-- 🕊️ Île pacifiée : personne ne viendra le reprendre, l'alerte mentirait. -->
            <p v-if="!controlWorkforce(liveControl) && mapPacified" class="ctl-line ctl-dim">
              🕊️ <b>En paix</b> : l’île est pacifiée, personne ne viendra le reprendre.
            </p>
            <p v-else-if="!controlWorkforce(liveControl)" class="ctl-line ctl-warn">
              ⚠️ <b>Sans défense</b> :
              <!-- 🏳️ Un objectif ou la forteresse pris ne produit rien : le dire mentirait. -->
              <template v-if="controlProduces(liveControl.kind)">il ne produit plus, et </template
              >l’ennemi le reprendra à sa prochaine attaque — sauf si un renfort arrive avant.
            </p>
            <p v-if="controlNote" class="ctl-line ctl-dim">{{ controlNote }}</p>
            <!-- 🕊️ Lieu fraîchement pris sur une île : la trêve et ce qui la lève. -->
            <p v-if="liveGrace" class="ctl-line ctl-hold">
              🕊️ <b>Trêve</b> : aucune reprise avant {{ liveGrace }}.
            </p>
            <p v-if="liveGrace && liveGraceHeld" class="ctl-line ctl-alert">{{ liveGraceHeld }}</p>
            <!-- 🪦 Les morts qui se relèvent : l'heure est CONNUE, de quoi prévoir sa défense. -->
            <p v-if="liveRiseIn !== null" class="ctl-line ctl-alert">
              🪦 <b>Les morts se relèvent dans {{ formatDuration(liveRiseIn) }}</b> : ils sortent de
              terre tout autour du cimetière et attaquent ta garnison. Envoie des renforts avant —
              abattre la citadelle des morts arrête tout.
            </p>
            <!-- ⚔️ Dans les dernières heures seulement, on prévient — jamais l'heure (v0.1254). -->
            <p v-else-if="livePoi && attackImminent(livePoi, coarseNow)" class="ctl-line ctl-alert">
              ⚠️ <b>Bataille imminente</b> : une troupe ennemie marche sur ce lieu. Un renfort
              proche peut encore arriver à temps.
            </p>
            <!-- ⚠️ Sinon l'instant de la reprise n'est PAS annoncé (v0.1239, décision de
               l'utilisateur) : on sait seulement qu'elle viendra, plus tôt si l'on s'entraîne. -->
            <p v-else-if="liveControl.owner === 'player'" class="ctl-line ctl-warn">
              ⚔️ L’ennemi reviendra, prévenu au dernier moment — plus souvent si tu utilises
              beaucoup la carte, et les citadelles découvertes lancent des raids n’importe où.
              <template v-if="ctlHidden">
                Sa citadelle est encore cachée : elle attaque 2× moins souvent.</template
              >
              Force inconnue : ta garnison ne gagnera pas toujours.
            </p>
            <!-- 🛡️ LA TENUE À L'ATTAQUE (demandé) : jugée sur ceux qui seront LÀ — garnison et
               renforts arrivés avant l'assaut (`defendersAtAttack`), contre l'ennemi le plus fort
               possible. L'heure restant secrète hors de la fenêtre imminente, les renforts en
               route y comptent tous. -->
            <p v-if="defenseNow" class="ctl-line ctl-hold">
              🛡️ À l’attaque : <b>{{ defenseNow.count }}</b> défenseur{{
                defenseNow.count > 1 ? 's' : ''
              }}
              · repousse environ <b>{{ defenseNow.pct }} %</b>
              {{ defenseNow.vsArmy ? 'face à l’armée en approche' : 'des assauts' }}
              <span v-if="defenseNow.late" class="ctl-dim">
                · {{ defenseNow.late }} renfort{{ defenseNow.late > 1 ? 's' : '' }} arrivera trop
                tard</span
              >
            </p>
            <!-- 🔮 Et si elle tombe ? L'usure de la troupe qui s'installe, nos pertes (miliciens,
               blessés) : le même combat que le % ci-dessus, rejoué (`defenseForecast`). -->
            <ForecastChips v-if="defenseFcView" :view="defenseFcView" />
            <!-- 🪵 Les palissades : rétrécir la troupe qui attaquera ce lieu (24 h chacune). -->
            <WardPanel
              v-if="wardView"
              :active="wardView.active"
              :options="wardView.options"
              :total-pct="wardView.totalPct"
              :cap-pct="wardView.capPct"
              :hold-pct="defenseNow?.pct ?? null"
              :busy="busyWard"
              @place="doPlaceWard"
            />
            <button
              v-if="controlCount"
              type="button"
              class="ctl-recall"
              :disabled="ctlBusy"
              @click="recallCtl"
            >
              Rappeler toute la garnison
            </button>
          </div>
          <p v-else-if="citadelRestIn > 0" class="sh-note">
            🏯 Abattue : elle se reconstruit, inattaquable encore
            {{ formatDuration(citadelRestIn) }}. Pendant ce temps, aucune reprise sur les points
            qu’elle attaque.
          </p>
          <p
            v-else-if="liveControl?.kind === 'objective' || liveControl?.kind === 'fortress'"
            class="sh-note"
          >
            {{
              liveControl.kind === 'fortress' && liveControl.locked
                ? '🔒 Verrouillée : abats d’abord les objectifs de l’île.'
                : liveControl.kind === 'fortress'
                  ? '🏰 Prise, elle se tient : toute l’équipe y reste, le héros aussi (garnison sans limite, jamais reprise). La traversée part de là.'
                  : liveControl.razes
                    ? '🪺 Attaque-le avec tes champions, le héros, ou le héros seul : abattu, il quitte la carte et tout le monde rentre (pas de garnison). D’autres nids peuvent encore naître.'
                    : '⚔️ Attaque-le avec tes champions, le héros, ou le héros seul : pris, il se tient avec ceux qui y restent, et la forteresse viendra le reprendre en priorité.'
            }}
          </p>
          <p v-else-if="liveControl?.kind === 'citadel'" class="sh-note">
            🏯 Attaque-la avec tes champions, le héros, ou le héros seul : on ne l’occupe pas, tout
            le monde rentre après l’assaut. Abattue, elle offre {{ CONTROL_YIELD.citadel }} et monte
            d’un palier ; un échec la fait redescendre.
          </p>
          <p v-else-if="liveControl" class="sh-note">
            🏰 Prends-le avec 1 à 3 champions, sans le héros :
            {{ seatsOf(liveControl.kind) === 1 ? 'un seul y restera' : 'ils y resteront' }} en
            garnison ({{ CONTROL_YIELD[liveControl.kind] }}), jusqu’à ce que l’ennemi le reprenne
            (entre 1 et 3 jours, plus souvent si tu utilises beaucoup la carte<template
              v-if="ctlHidden"
              >, 2× moins si sa citadelle reste cachée</template
            >). Chaque ennemi abattu, à la prise comme en défense, rapporte de l’XP.
            <template v-if="militiaBuilt"
              >Des miliciens de ta Caserne peuvent aussi y aller, même à l’avance : s’il est pris à
              leur arrivée, ils s’y installent, sinon ils font demi-tour.</template
            >
          </p>
          <!-- 🧝 LE HÉROS SEUL : son expédition solo (partout sauf camps, failles et armées, qui
             se prennent en équipe). Sur un lieu de RÉCOLTE, l’équipe est proposée juste dessous. -->
          <template v-if="offers.hero && !partyTarget">
            <p v-if="riskHero && riskHero.worsens" class="sh-risk" :class="{ bad: riskHero.risky }">
              ⚠️ Une armée arrive : sans le héros, « {{ ODDS_LABEL[riskHero.after] }} » au lieu de «
              {{ ODDS_LABEL[riskHero.before] }} ».
            </p>
            <p v-else-if="riskHero && riskHero.covered" class="sh-ok">
              ✅ Une armée arrive, mais il sera rentré avant elle.
            </p>
            <div class="send-bar">
              <!-- ⏱️🎯 Trajet et réussite du héros seul, sous les yeux au moment d'envoyer. -->
              <div v-if="sendOdds.length" class="send-odds" aria-live="polite">
                <span
                  v-for="o in sendOdds"
                  :key="o.label + o.value"
                  class="send-odd"
                  :class="o.cls"
                  :title="o.title"
                >
                  <span class="send-odd-lab">{{ o.icon }} {{ o.label }}</span>
                  <b class="send-odd-val">{{ o.value }}</b>
                </span>
              </div>
              <button class="sh-send" :disabled="!canSend" @click="send">
                {{ sendLabel }}
              </button>
            </div>
          </template>
          <!-- 👥 UNE ÉQUIPE — 3 places, le héros en prend 2 (2026-09-21 : les équipes remplacent les
             convois). Elle part sur un camp, une faille, une armée ou un lieu de RÉCOLTE. ⚠️ UN SEUL bloc pour les deux : le choix du groupe,
             la tuile du héros, le risque de départ et le bouton sont identiques — en écrire deux
             garantirait qu’ils divergent. Seuls la rangée de chips et la note changent.
             Les règles vivent dans `camp.ts` / `rift.ts` et `party.ts` ; l’écran les montre,
             et dit POURQUOI quelqu’un ne peut pas venir. -->
          <template v-if="partyTarget">
            <div v-if="offers.hero && !partyTarget" class="car-sep">ou bien — une équipe</div>
            <!-- Le héros : une tuile comme les autres. Il est plafonné à HERO_PARTY_WORTH
               champions au combat (v0.980), mais l'écran ne le dit plus (décision de
               l'utilisateur, v0.1263) : seul « sans XP » reste. Grisée avec la raison plutôt que cachée. -->
            <!-- 📐 Le héros et « tout le vivier » sur UNE ligne : deux boutons empilés
               prenaient ~100 px pour deux gestes. -->
            <!-- 🏰 SORTIE (2026-09-29, demandé) : l'équipe peut partir d'un point fixe tenu — sa
               garnison y fournit les champions, et ils y reviennent. ⚔️🧭 PLUSIEURS départs
               cochés = une ATTAQUE COMBINÉE : chaque groupe part à son heure pour arriver
               ensemble (le plan s'affiche dessous). -->
            <div v-if="originOptions.length && combined && partySize" class="origin-pick">
              <!-- ⚔️🧭 LE PLAN : qui part d'où, et QUAND, pour que tous arrivent ensemble. Un groupe
                 qui attend reste chez lui (il produit, il défend) — s'il est battu avant de
                 partir, il ne vient pas. -->
              <div v-if="combined && partySize" class="wing-plan">
                <p
                  class="car-cap"
                  title="Un groupe battu avant son départ (siège, reprise de son point) ne vient pas."
                >
                  ⚔️ <b>Attaque combinée</b> · tous arrivent dans
                  <b>{{ formatDurationMin(Math.max(...wingPlan.map((w) => w.legMin))) }}</b>
                </p>
                <p class="car-cap">
                  Les plus proches attendent chez eux (ils produisent) et partent à leur heure ;
                  battus avant leur départ, ils ne viennent pas.
                </p>
                <div v-for="w in wingPlan" :key="w.id" class="wing-row" :class="{ empty: !w.n }">
                  <span class="wing-emo">{{ w.emo }}</span>
                  <span class="wing-name">{{ w.label }}</span>
                  <span class="wing-n">{{ w.n }} 🗡️</span>
                  <span class="wing-when">{{
                    !w.n
                      ? 'personne'
                      : w.departInMin <= 0
                        ? 'part maintenant'
                        : `part dans ${formatDurationMin(w.departInMin)}`
                  }}</span>
                  <span
                    v-if="w.n"
                    class="wing-back"
                    :title="
                      w.wonMin < w.legMin
                        ? 'Retour chez lui : si le point est pris / si l’assaut échoue'
                        : 'Retour chez lui'
                    "
                    >↩ {{ controlReturnValue(w.legMin, w.wonMin) }}</span
                  >
                </div>
              </div>
            </div>
            <!-- 🧝 Le héros n'est plus ici : il est une tuile PARMI les effectifs, dans le groupe
               de la base (demandé, `HeroPickTile`). Reste « tout le vivier ». -->
            <!-- 📐 Le compte, le partage d'XP et « tout le vivier » sur UNE ligne (demandé : moins
               de place perdue avant les tuiles). -->
            <div class="party-top">
              <!-- 🕳️ ⚠️ ON DIT LA LIMITE AVANT qu'on butte dessus : sans ça, des tuiles qui
                 ne répondent plus se lisent comme une panne (leçon du gris de la carte). -->
              <!-- 👥 v0.1035 : plus de plafond de 3 — seulement celui du Panthéon. Ce que le nombre
                 coûte, c'est l'XP : on le DIT avant l'envoi, avec le partage en cours. -->
              <p
                class="car-cap party-count"
                title="Le plafond vient du Panthéon. L'XP du lieu se partage entre les champions (le héros n'en prend pas). Sans le héros, ils apprennent 25 % de plus."
              >
                👥
                <b>{{ partyAdvs.length }}{{ Number.isFinite(partyMax) ? '/' + partyMax : '' }}</b>
                · XP <b>×{{ partyXpSplit.toFixed(2).replace('.', ',') }}</b>
                <span v-if="!partyHeroOn"> · 🧭 seuls, +25 %</span>
                <span v-if="partyMaxedCount"> · 🧑‍✈️ {{ partyMaxedCount }} au max, sans XP</span>
              </p>
              <button
                v-if="char.advList.length"
                class="car-auto"
                :disabled="!partyPoolSorted.length"
                @click="togglePartyAll"
              >
                {{
                  partyAllOn
                    ? 'Retirer tous'
                    : `✨ Tous (${partyAllIds.length}${partyAllHero ? ' + 🧝' : ''})`
                }}
              </button>
            </div>
            <!-- ↻ La dernière équipe envoyée, filtrée par les règles d'envoi (disponibilité, plafond). -->
            <div v-if="lastTeam" class="last-team">
              <button type="button" class="car-auto" @click="restoreTeam">
                {{ lastTeamLabel }}
              </button>
              <p v-if="lastTeamNote" class="car-cap">{{ lastTeamNote }}</p>
            </div>
            <p v-if="controlReturnNote" class="car-cap">↩️ {{ controlReturnNote }}</p>
            <!-- 🧝 Le héros peut tenir garnison partout (étape 6 bis) : il défend le lieu, ne
               rentre pas, et se rappelle depuis la fiche du lieu. -->
            <button
              v-if="heroStayChoice"
              type="button"
              class="stay-chip hero-stay"
              :class="{ on: heroStays }"
              :aria-pressed="heroStays"
              @click="partyHeroStay = !heroStays"
            >
              <!-- 🧝 Par défaut il reste s'il a sa place après les champions ; toucher force
                   l'autre choix (rester en prenant leurs places, ou rentrer). -->
              {{ heroStays ? '🏰' : '↩' }} Le héros
              {{ heroStays ? 'reste en garnison' : 'rentre après la prise' }}
            </button>
            <p v-else-if="heroStays && !partyAdvs.length" class="car-cap">
              🧝 Seul, le héros reste tenir le lieu s’il le prend.
            </p>
            <div v-if="stayChoice" class="stay-pick">
              <p class="car-cap">
                🏰 <b>Qui reste ?</b> {{ stayIds.length }}/{{ stayCap }} en garnison · les autres
                rentrent après la prise
              </p>
              <button
                v-for="a in partyAdvs"
                :key="a.id"
                type="button"
                class="stay-chip"
                :class="{ on: stayIds.includes(a.id) }"
                :aria-pressed="stayIds.includes(a.id)"
                @click="toggleStay(a.id)"
              >
                {{ stayIds.includes(a.id) ? '🏰' : '↩' }} {{ a.name }}
                <span v-if="stayHoldOf[a.id] !== undefined" class="stay-hold"
                  >🛡️ {{ stayHoldOf[a.id] }} %</span
                >
              </button>
            </div>
            <!-- 🛡️ Ce que la garnison choisie tiendra face aux reprises. ⚠️ Jamais plus de 90 % :
               au-delà, l'ennemi envoie plus de monde (`retakeBoost`) — il reste du suspense. -->
            <p v-if="stayHold !== null" class="car-cap stay-hold-line">
              🛡️ Garnison : repousse environ <b>{{ stayHold }} %</b> des attaques
              <span class="stay-hold-note">· jamais plus de 90 %, l’ennemi s’adapte</span>
            </p>
            <!-- 🧭 PAR LIEU (demandé) : dès qu'un point fixe est coché, les champions se rangent
               sous le lieu d'où ils partiraient, du plus proche de la cible au plus loin. -->
            <div v-if="partyGroups.length" class="car-pick" @click.capture="anchorPick">
              <template v-for="g in partyGroups" :key="g.id">
                <!-- 🧭 Toucher le lieu coche tous ses champions, ou les décoche tous (demandé). -->
                <button
                  type="button"
                  class="pool-head"
                  :class="`pool-${partyGroupState(g)}`"
                  :disabled="!g.advs.length && !heroPostedAt(g.id)"
                  :aria-pressed="partyGroupState(g) === 'all'"
                  :title="
                    partyGroupState(g) === 'all'
                      ? `Décocher tous les champions de ${g.label}`
                      : heroPostedAt(g.id)
                        ? `Cocher le héros et tous les champions de ${g.label}`
                        : `Cocher tous les champions de ${g.label}`
                  "
                  @click="togglePartyGroup(g)"
                >
                  <span class="pool-emo">{{ g.emo }}</span>
                  <span class="pool-name">{{ g.label }}</span>
                  <span class="pool-leg" title="Aller-retour depuis ce lieu"
                    >⇄ {{ formatDurationMin(2 * g.legMin) }}</span
                  >
                  <span class="pool-n">{{ g.advs.length }} 🗡️</span>
                  <span v-if="g.advs.length || heroPostedAt(g.id)" class="pool-check">{{
                    partyGroupState(g) === 'all'
                      ? '✓ tous'
                      : partyGroupState(g) === 'some'
                        ? '◐'
                        : '＋ tous'
                  }}</span>
                </button>
                <HeroPickTile
                  v-if="g.id === heroOriginId && heroPickShown"
                  :on="partyHeroOn"
                  :block="partyHeroBlock ? PARTY_HERO_BLOCK_LABEL[partyHeroBlock] : null"
                  :warn="interceptWarn('hero')"
                  :sub="heroPostSub ?? 'part de la base · sans XP'"
                  :gain="partyGain.hero"
                  @toggle="partyHero = !partyHero"
                />
                <AdvPickTile
                  v-for="a in g.advs"
                  :key="a.id"
                  :adv="a"
                  :on="partyEscort.includes(a.id)"
                  :lead="partyLeadId === a.id"
                  :warn="interceptWarn(a.id)"
                  :xp="partyXp[a.id]"
                  :gain="partyGain[a.id]"
                  :trip-delta="partyTripDelta[a.id]"
                  :haul-delta="partyHaulDelta[a.id]"
                  :road-gain="partyRoadGain[a.id]"
                  :heal-gain="partyHealGain[a.id]"
                  @toggle="togglePartyAdv(a.id)"
                />
                <p
                  v-if="!g.advs.length && !(g.id === heroOriginId && heroPickShown)"
                  class="pool-empty"
                >
                  Personne de prêt ici.
                </p>
              </template>
              <template v-if="showBlocked">
                <AdvPickTile
                  v-for="b in partyBlocked"
                  :key="b.adv.id"
                  :adv="b.adv"
                  :on="false"
                  :reason="ADV_UNAVAILABLE_LABEL[b.why]"
                />
              </template>
            </div>
            <div v-else class="car-pick" @click.capture="anchorPick">
              <!-- 🧝 Indisponible (expédition, infirmerie) : pas proposé du tout (demandé). -->
              <HeroPickTile
                v-if="heroPickShown"
                :on="partyHeroOn"
                :block="partyHeroBlock ? PARTY_HERO_BLOCK_LABEL[partyHeroBlock] : null"
                :warn="interceptWarn('hero')"
                :sub="heroPostSub ?? 'sans XP'"
                :gain="partyGain.hero"
                @toggle="partyHero = !partyHero"
              />
              <AdvPickTile
                v-for="a in partyPoolSorted"
                :key="a.id"
                :adv="a"
                :on="partyEscort.includes(a.id)"
                :lead="partyLeadId === a.id"
                :warn="interceptWarn(a.id)"
                :xp="partyXp[a.id]"
                :gain="partyGain[a.id]"
                :trip-delta="partyTripDelta[a.id]"
                :haul-delta="partyHaulDelta[a.id]"
                :road-gain="partyRoadGain[a.id]"
                :heal-gain="partyHealGain[a.id]"
                @toggle="togglePartyAdv(a.id)"
              />
              <!-- ⚠️ LES INDISPONIBLES SONT MASQUÉS PAR DÉFAUT (demandé) : ils prenaient la moitié
                 de la grille pour des tuiles qu'on ne peut pas toucher. Le bouton dit combien il
                 y en a, et pourquoi chacun est indisponible reste écrit sur sa tuile. -->
              <template v-if="showBlocked">
                <AdvPickTile
                  v-for="b in partyBlocked"
                  :key="b.adv.id"
                  :adv="b.adv"
                  :on="false"
                  :reason="ADV_UNAVAILABLE_LABEL[b.why]"
                />
              </template>
            </div>
            <!-- 🔮 LA RÈGLE QUE PERSONNE NE POUVAIT DEVINER, dite une seule fois : sous son
               niveau, un champion apprend beaucoup moins (mesuré v0.1102 : du simple au
               quadruple selon la destination). Affichée seulement s'il y a quelqu'un que ça
               concerne — sinon c'est du bruit. -->
            <!-- ⚔️⏱️ Le groupe n'arrivera pas à temps sur l'armée : on peut partir quand même (un
               boost ⚡ en route peut suffire) — l'envoi demande confirmation. -->
            <p v-if="partyLate" class="car-xp-note late-note">
              ⏱️ <b>Trop tard pour croiser l’armée</b> tel quel : un boost ⚡ utilisé en route peut
              suffire, sinon l’équipe rentrera sans combattre.
            </p>
            <p v-if="partyLowXp" class="car-xp-note">
              📉 XP atténuée = lieu <b>sous son niveau</b> : il y apprend beaucoup moins.
            </p>
            <button
              v-if="char.advList.length && partyBlocked.length"
              type="button"
              class="car-blocked-toggle"
              :aria-expanded="showBlocked"
              @click="showBlocked = !showBlocked"
            >
              {{
                showBlocked
                  ? `Masquer les indisponibles`
                  : `Voir les ${partyBlocked.length} indisponible${partyBlocked.length > 1 ? 's' : ''}`
              }}
            </button>
            <!-- ⚠️ Était un `v-else` du bouton des indisponibles : il s'affichait donc dès que
               personne n'était indisponible, champions ou pas. -->
            <p v-if="!char.advList.length" class="sh-away">
              🏅 Aucun champion : invoque-les au Panthéon de ta base pour attaquer sans le héros.
            </p>
            <!-- 🎒 RAVITAILLEMENT — un de chaque consommable, pris dans le stock. ⚠️ Ils entrent
               dans le kit du groupe (`partyRoad`), donc le 🎯 % ci-dessus les voit comme le
               combat les verra. Ceux qui ne servent à rien ICI sont grisés AVEC la raison. -->
            <!-- 🎒 Ravitaillement (cf. `SupplyPicker`) : le 🎯 % ci-dessus en tient compte. -->
            <SupplyPicker
              :key="selected?.id"
              :rows="supplyRows"
              :haul="supplyHaulDelta"
              @toggle="toggleSupply"
            />
            <!-- 📐 Les règles de l'expédition, repliées : trois lignes de texte à chaque ouverture. -->
            <details class="sh-rules">
              <summary>ⓘ Règles de cette expédition</summary>
              <!-- ⚔️ Le détail d'une bande en marche, sorti de sa fiche (une ligne y suffit). -->
              <p v-if="selectedWarband?.army" class="sh-note">
                La battre entièrement annule l’attaque. Même vaincus, tes champions rentrent avec le
                butin des ennemis abattus ; les tombés passent par l’infirmerie. Trop forte pour une
                seule équipe : attaque-la en combiné depuis la base et tes points fixes.
              </p>
              <p v-else-if="selectedWarband?.convoy" class="sh-note">
                Arrivé, il renforce la forteresse d’un champion de référence (4 au plus). Même
                repoussé, tu gardes la part de ce que tu as abattu. En cas de défaite, tout le
                groupe part à l’infirmerie.
              </p>
              <p v-else-if="selectedWarband" class="sh-note">
                {{
                  selectedWarband.utile
                    ? 'La disperser retire 30 à 40 points de tenue à l’armée du prochain siège ; le 💠 n’est qu’un lot de consolation.'
                    : 'Leur armée est déjà annoncée à tes portes et garde la force que la Tour de guet a montrée.'
                }}
                En cas de défaite, tout le groupe part à l’infirmerie.
              </p>
              <p v-else-if="selectedCamp" class="sh-note">
                Sans le héros : de l’or (et des pierres chez les morts-vivants). En cas de défaite,
                les champions tombés partent à l’infirmerie ; le héros, lui, rentre sans butin.
              </p>
              <p v-else-if="!teamOnly" class="sh-note">
                Des gardes tiennent le lieu : il faut les abattre pour récolter. Repoussée, l’équipe
                ne ramène rien et les champions tombés partent à l’infirmerie. Sur la route, des
                bandits peuvent tendre une embuscade — plus l’équipe est complète, mieux elle tient.
              </p>
              <p v-else class="sh-note">Une faille ne rend que du 💠, jamais d’objet.</p>
            </details>
            <p
              v-if="partyRisk && partyRisk.worsens"
              class="sh-risk"
              :class="{ bad: partyRisk.risky }"
            >
              ⚠️ Une armée arrive : sans eux, « {{ ODDS_LABEL[partyRisk.after] }} » au lieu de «
              {{ ODDS_LABEL[partyRisk.before] }} ».
            </p>
            <p v-else-if="partyRisk && partyRisk.covered" class="sh-ok">
              ✅ Une armée arrive, mais ils seront rentrés avant elle.
            </p>
            <!-- ⚠️ TOUS les refus sont dits aussi (signalé : « le bouton est grisé » sans
               raison). « Équipe vide » est déjà écrit sur le bouton (« Choisis ton groupe »). -->
            <!-- 💀 ON DIT POURQUOI, ET LA PARADE : un bouton qui se grise en silence se lit
                 comme une panne. -->
            <p v-if="partySendBlock === 'hopeless'" class="sh-risk">
              💀 {{ PARTY_SEND_BLOCK_LABEL.hopeless }}. Emmène plus de champions, monte-les, ou vise
              un lieu d’un rang plus bas.
            </p>
            <p v-else-if="partySendBlock && partySendBlock !== 'empty'" class="sh-risk">
              ⛔ {{ PARTY_SEND_BLOCK_LABEL[partySendBlock] }}.
            </p>
            <p v-if="combinedBlock" class="sh-risk">⚔️ {{ combinedBlock }}.</p>
            <p v-else-if="partySize && !progress.ready.value" class="sh-away">
              ⏳ Chargement de ta progression…
            </p>
            <!-- 🔮 CE QUE LE COMBAT COÛTERA : usure de sa troupe si l'assaut échoue (ou part de
               l'armée abattue), nos pertes par issue — `partyBattleView`. -->
            <ForecastChips v-if="partyBattleView" :view="partyBattleView" />
            <!-- 📌 COLLANT en bas de l'écran : on ne défile plus jusqu'au bout pour envoyer. -->
            <div class="send-bar">
              <!-- ⏱️🎯 Trajet ET réussite, affichés EN PERMANENCE pendant qu'on compose (demandé) :
                 ils suivent chaque champion coché, « — » tant que l'équipe est vide. Mêmes valeurs
                 que la fiche (`poiFacts`), jamais un second calcul. -->
              <div v-if="sendOdds.length" class="send-odds" aria-live="polite">
                <span
                  v-for="o in sendOdds"
                  :key="o.label + o.value"
                  class="send-odd"
                  :class="o.cls"
                  :title="o.title"
                >
                  <span class="send-odd-lab">{{ o.icon }} {{ o.label }}</span>
                  <b class="send-odd-val">{{ o.value }}</b>
                </span>
              </div>
              <button class="sh-send car-send" :disabled="!canSendPartyNow" @click="doSendParty()">
                {{ partySendLabel }}
              </button>
            </div>
          </template>
          <div v-if="!offers.hero && !partyTarget && heroHealIn > 0" class="sh-away">
            🤕 Ton héros est à l’infirmerie — de retour dans {{ formatDuration(heroHealIn) }}.
          </div>
          <div v-else-if="!offers.hero && !partyTarget" class="sh-away">
            🧭 Ton héros est en expédition. Une équipe de champions, elle, peut partir sans lui.
          </div>
        </template>
      </div>
    </transition>

    <!-- Emplacement de filon (construire / récolter / améliorer) — MODALE centrée
         (clic-dehors ou croix pour fermer ; plus de scroll en bas de page). -->
    <!-- Modale de collecte au retour -->
    <RecallSheet
      v-model="recallOpen"
      :ask="recallAsk?.info ?? null"
      :preview="recallPrev"
      :crew="recallCrew"
      :militia="recallMilitia"
      :busy="recallBusy"
      @confirm="confirmRecall"
    />
    <q-dialog v-model="collectOpen">
      <q-card v-if="lastOutcome" class="van-card">
        <div class="van-kicker">📬 Retour de mission</div>
        <MissionReportCard
          :card="messageCard(lastOutcome, char.advList)"
          :state="lastState === 'done' ? 'none' : lastState"
          :wait-label="`retour dans ${formatDuration((lastOutcome.claimAt ?? lastOutcome.resolvedAt) - now)}`"
          :now="now"
          claim-label="🎁 Récupérer le butin"
          @claim="doClaim"
          @replay="
            lastOutcome.overflow ? (ovfMsg = lastOutcome) : (riftReplay = lastOutcome.party ?? null)
          "
        />
        <div class="van-actions">
          <q-btn flat no-caps label="Fermer" @click="collectOpen = false" />
        </div>
      </q-card>
    </q-dialog>

    <!-- 🕳️ Rejeu d'une incursion : la traversée, la porte, la salle du gardien. -->
    <RiftReplayDialog
      v-model:replay="riftReplay"
      :roster="char.advList"
      :hero-profile="character.profile"
      @report="openRiftReport"
      :hero-equipped="char.row?.equipped ?? {}"
    />
    <!-- 🕳️💥 Rejeu d'un débordement de faille. -->
    <OverflowReplayDialog v-model="ovfMsg" @report="openOvfReport" />

    <!-- ⚠️ LA GUILDE S'OUVRE ICI, au retour d'un convoi dont la mission vient de rendre
         une promotion possible. Le vivier se gère depuis son bâtiment (règle « un
         bâtiment, un endroit ») — mais une promotion qu'on vient de MÉRITER doit se
         proposer là où on l'apprend, sinon elle attend qu'on repasse par la Base. On
         ouvre bien la GUILDE (avec sa feuille de promotion par-dessus), pas un bout
         de Guilde détaché : après avoir promu, on est déjà là où l'on gère son monde. -->

    <div v-if="!active && !pois.length" class="empty">
      La carte se peuple avec le temps — de nouvelles activités apparaissent régulièrement. Reviens
      bientôt.
    </div>

    <!-- ⚡🔙 LE VOYAGE TOUCHÉ, QUAND SON DÉTAIL N'EST PAS AFFICHÉ (signalé : depuis les tuiles
         par-dessus la carte, toucher une expédition ferme le panneau pour montrer le tracé, et
         les boosts n'étaient plus accessibles). Une barre en bas à gauche, à côté des boutons
         ronds : faire demi-tour, ou refermer. Les boosts ⚡ vivent sur chaque tuile de la liste
         des expéditions (demandé : accélérer d'un toucher, sans ouvrir de fenêtre). -->
    <div
      v-if="tripBar"
      class="trip-bar"
      role="group"
      :aria-label="tripBar.title"
      :style="{ left: mapLeft + 16 + 'px' }"
    >
      <button
        v-if="tripBar.recall"
        type="button"
        class="tb-btn"
        aria-label="Faire demi-tour"
        @click="recallTripByKey(tripBar.key)"
      >
        🔙
      </button>
      <button type="button" class="tb-btn tb-x" aria-label="Fermer" @click="focusTrip = null">
        ✕
      </button>
    </div>

    <!-- ⏱️ LES PROCHAINS À RENTRER (demandé : « entre le bord gauche et le premier bouton, petit
         et discret »). Les TROIS prochains en tout (v1.269.0) : retours au lieu de départ
         (turquoise) et arrivées sur un lieu allié (violet) mêlés, hors miliciens seuls. Une seule
         cible tactile : elle ouvre les Voyages. Masqué pendant la barre d'un voyage, qui prend
         ce coin. -->
    <button
      v-if="!viewed && !tripBar && upcoming.length"
      type="button"
      class="map-eta"
      :style="{ left: mapLeft + 'px', maxWidth: etaMaxWidth }"
      :aria-label="etaLabel"
      :title="etaLabel"
      @click="toggleOverlay('trips')"
    >
      <span class="eta-grp">
        <span class="eta-h" aria-hidden="true">↩</span>
        <span
          v-for="r in upcoming"
          :key="r.trip.key"
          class="eta-row"
          :class="r.arrive ? 'eta-arr' : 'eta-back'"
          aria-hidden="true"
        >
          <span class="eta-who">{{ r.trip.who }}</span
          ><b class="eta-t">{{ formatEta(r.at - now) }}</b>
        </span>
      </span>
    </button>

    <!-- 🏠 En bas à droite : la base de l'île 1, en un geste. La carte
         vit dans l'Aventure, qui lit `?tab=` : elle bascule sur l'onglet Base et quitte la carte.
         ⚠️ Masqué pendant la barre d'un voyage (en bas à gauche) : à 344 px ils se chevauchent. -->
    <button
      v-show="!viewed && !tripBar"
      type="button"
      class="slide-fab tile-fab"
      :style="{ right: '16px' }"
      aria-label="Ma base (île 1)"
      title="Ma base (île 1)"
      @click="goBase"
    >
      <span class="tf-emo">🏠</span>
      <span class="tf-lab" aria-hidden="true">Base</span>
      <!-- 🛕 Comme les ronds voisins, un chiffre : les voyants ALLUMÉS du Panthéon de la base. -->
      <span v-if="pantheonLitCount" class="tf-dot" :title="pantheonLitTitle">{{
        pantheonLitCount
      }}</span>
    </button>
    <!-- 🧭🏰 À gauche du 🏠 (tout à droite quand il est masqué) : les expéditions et les places
         fortes, par-dessus la carte. Plus rien ne s'affiche sous la carte (demandé). -->
    <button
      v-for="(t, i) in mapTabs"
      v-show="!viewed"
      :key="'fab-' + t.id"
      type="button"
      class="slide-fab tile-fab"
      :class="{ on: overlay === t.id, alert: t.alert, off: !!t.blocked }"
      :style="{ right: 16 + 56 * (mapTabs.length - i - (tripBar ? 1 : 0)) + 'px' }"
      :aria-label="t.blocked ? t.label + ' — ' + t.blocked : t.label"
      :title="t.blocked ? t.label + ' — ' + t.blocked : t.label"
      :aria-pressed="overlay === t.id"
      @click="onMapTab(t)"
    >
      <span class="tf-emo">{{ t.emo }}</span>
      <span class="tf-lab" aria-hidden="true">{{ t.short }}</span>
      <span v-if="t.nLeft" class="tf-dot tf-dot-left">{{ t.nLeft }}</span>
      <span v-if="t.n" class="tf-dot">{{ t.n }}</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import {
  FORTRESS_ID,
  heldPoints,
  heroPostOf,
  heroWalk,
  heroWalkVoyage,
  emberGhosts,
  emberStatus,
  islandConquest,
  islandTargetLabel,
  isIslandTargetId,
  nestZones,
} from '@/lib/islandConquest';
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue';
import WardPanel, { type WardOption } from '@/components/WardPanel.vue';
import WorkshopSheet from '@/components/WorkshopSheet.vue';
import GouffreSheet from '@/components/GouffreSheet.vue';
import MapEventSheet from '@/components/MapEventSheet.vue';
import { gouffrePoi, gouffreReturns, gouffreStatus, gouffreWalks } from '@/lib/gouffre';
import { currentEvent } from '@/lib/mapEvents';
import {
  WARD,
  WARD_BLOCK_LABEL,
  WARD_CUT,
  WARD_IDS,
  activeWards,
  isWardId,
  placeWard,
  wardBlocker,
  wardCut,
  wardedControlKey,
} from '@/lib/controlWard';
import { poiHaulPreview, poiTeamHaul, formatHaul } from '@/lib/poiYield';
import { activeCondition, conditionFx, upcomingCondition } from '@/lib/islandCondition';
import { milestoneViews } from '@/lib/islandMilestones';
import {
  attackReservedIds,
  attackHeroWaitingAt,
  heroWaitingAtBase,
  heroAttackReturnAt,
  attackWingVoyages,
  combinedColors,
  combinedKey,
  waitingFrom,
  type CombinedAttack,
} from '@/lib/combinedAttack';
import {
  attackBoostPlan,
  type BoostChoice,
  boostChoices,
  combinedSiblings,
  voyageBoostPlan,
} from '@/lib/speedBoost';
import type { ActiveExpedition } from '@/lib/expedition';
import {
  fogRevealPlan,
  fogRadiusAt,
  underFog,
  revealedCount,
  type FogRevealPlan,
} from '@/lib/fogReveal';
import { useRoute, useRouter } from 'vue-router';
import { useQuasar } from 'quasar';
import { useAuthStore } from '@/stores/auth';
import { useCharacterStore } from '@/stores/character';
import { useProgress } from '@/composables/useProgress';
import { useGameFx } from '@/composables/useGameFx';
import { BOOST_IDS, SUPPLIES, type BoostId, type SupplyStock } from '@/lib/supplies';
import { useAdvXpFx } from '@/composables/useAdvXpFx';
import { computeCharacter } from '@/lib/character';
import { DUNGEONS } from '@/data/dungeons';
import { playerWithGear, fxRarity, gradeLabel, RARITY_RANK } from '@/lib/items';
import MissionReportCard from '@/components/MissionReportCard.vue';
import { messageCard } from '@/lib/missionCard';
import AdvPickTile from '@/components/AdvPickTile.vue';
import { holdPosition } from '@/lib/scrollAnchor';
import GarrisonStrip from '@/components/GarrisonStrip.vue';
import { oneWayLegs } from '@/lib/oneWayTrip';
import { crewOnSite, garrisonStrip, type StripMember } from '@/lib/garrisonStrip';
import HeroPickTile from '@/components/HeroPickTile.vue';
import RecallSheet, { type RecallAsk } from '@/components/RecallSheet.vue';
import RecallHomeSheet from '@/components/RecallHomeSheet.vue';
import { FACTION_LOOT_LABEL, campBodyCount, campRewardLabel, forceLootPreview } from '@/lib/camp';
import {
  activeAttacks,
  armyTrajectory,
  controlAttackHold,
  drawnDetectionCircles,
  fieldArmySpec,
  type ArmyPath,
} from '@/lib/fieldArmy';
import { poiRank } from '@/lib/poiRank';
import {
  PARTY_HERO_BLOCK_LABEL,
  PARTY_SEND_BLOCK_LABEL,
  partyLegMin,
  tripCrew,
  voyageAboard,
  recallBlocker,
  recallWindow,
  recallPreview,
  type RecallTarget,
  partyCarriesHero,
  returningHurt,
  heroReturnsHurt,
} from '@/lib/party';
import { buildingLevel, expeditionsUnlocked, travelTimeMult } from '@/lib/buildings';
import { talentEffects } from '@/lib/talents';
import { simulateCombat, seedOf, type Combatant } from '@/lib/combat';
import RiftPortal from '@/components/RiftPortal.vue';
import { SKILLS, type SkillId } from '@/lib/skillRunes';
import {
  POI_EMO,
  POI_LABEL,
  CARTO_TYPES,
  type CartoType,
  poiLabel,
  poiEmo,
  type ExpeditionMessage,
  EXPE,
  travelPosition,
  voyageHome,
  mapTravelPoint,
  searchSites,
  voyageDrawnEnd,
  warbandAt,
  tripTimeLabel,
  tripLegs,
  nextStepAt,
  shownReturnAt,
  voyageProgress,
  underAttackKey,
  voyageTargetShown,
  voyageVanquished,
  voyageFailure,
  poiCombatant,
  simulateArena,
  poiTravelLevel,
  travelOneWayMin,
  expeditionTerrain,
  mapViewOf,
  mapReach,
  type Poi,
  type PoiType,
  HARVEST_TYPES,
  campSpecOf,
  harvestGuardOf,
  harvestGold,
  poiForceOf,
  isRiftPoi,
  citadelRestingUntil,
  isWarbandPoi,
  claimState,
  ruinsSealKind,
  haulPills,
  type HaulPill,
  type PartyResult,
  veinDwellMs,
  controlWorkforce,
  PARTY_TARGETS,
  dwellMsFor,
} from '@/lib/expedition';
import MapTerrain from '@/components/MapTerrain.vue';
import MapPoiLayer from '@/components/MapPoiLayer.vue';
import PoiAppearFx from '@/components/PoiAppearFx.vue';
import {
  APPEAR_LABEL,
  APPEAR_MS,
  appearInput,
  appearKey,
  enemyIslandTargets,
  freshAppearances,
  type AppearRecord,
  type Appearance,
} from '@/lib/appearFx';
import ArchipelPanel from '@/components/ArchipelPanel.vue';
import AvailabilityLine from '@/components/AvailabilityLine.vue';
import MapTown from '@/components/MapTown.vue';
import { baseReturnerList, townDots } from '@/lib/townDots';
import RemoteIslandMap from '@/components/RemoteIslandMap.vue';
import IslandTerrain from '@/components/IslandTerrain.vue';
import { islandTerrain } from '@/lib/islandTerrain';
import {
  activeIsland,
  islandPacified,
  ISLANDS,
  mapOutpostLevel,
  mapPlayerLevel,
} from '@/lib/archipelago';
import {
  CROSSING_BLOCK_LABEL,
  islandChampions,
  leavingMilitiaPoints,
  type MilitiaPlan,
  nextCrossingDeparture,
  openIslands,
  remotePoints,
  storedIslandProduction,
  seaTrips,
  visitedIslands,
  type RemotePoint,
} from '@/lib/crossing';
import { islandMilitiaStock, seaDestinations, shippableMilitia } from '@/lib/militiaSea';
import MilitiaSeaSend from '@/components/MilitiaSeaSend.vue';
import { crossingAdvice, stayOrBackAdvice } from '@/lib/crossingAdvice';
import CrossingSheet from '@/components/CrossingSheet.vue';
import CrossingScene from '@/components/CrossingScene.vue';
import TripsPanel, { type MapTrip } from '@/components/TripsPanel.vue';
import ExpeditionPlanner from '@/components/ExpeditionPlanner.vue';
import { claimRetryKey, dailyStatesFor, dueObjectives, rewardView } from '@/lib/dailyObjectives';
import { pantheonLights } from '@/lib/pantheonLights';
import { normalizeRuneBank } from '@/lib/runeBank';
import { useExpeditionPlanner, type PlannerRow } from '@/composables/useExpeditionPlanner';
import { plannableControl } from '@/lib/expeditionPlanner';
import { tripFrame } from '@/lib/tripFrame';
import ControlPointsSheet from '@/components/ControlPointsSheet.vue';
import BaseGarrisonSheet from '@/components/BaseGarrisonSheet.vue';
import QuickReinforceSheet from '@/components/QuickReinforceSheet.vue';
import ChampionPortrait from '@/components/ChampionPortrait.vue';
import { groupSwapRows, SWAP_BASE_KEY } from '@/lib/swapGroups';
import { poiTripCategory } from '@/lib/tripFilter';
import { lockPageScroll, mapScrollLocked, scrollContainerOf } from '@/lib/mapSlide';
import { revealBlock } from '@/lib/reveal';
import {
  emptyReinfSelection,
  reinfCanAdd,
  reinfCount,
  reinfMilitiaOver,
  setReinfMilitia,
  toggleReinfChamp,
  toggleReinfHero,
  toggleReinfTransfer,
  transfersByOrigin,
  type ReinfSelection,
} from '@/lib/reinforceSelection';
import PoiCard from '@/components/PoiCard.vue';
import ForecastChips from '@/components/ForecastChips.vue';
import { defenseForecast } from '@/lib/defenseForecast';
import { defenseView, wornChip, type ForecastView } from '@/lib/forecastChips';
import { wearsDown } from '@/lib/enemyWear';
import SupplyPicker from '@/components/SupplyPicker.vue';
import {
  controlReturnNote as returnNote,
  controlReturnValue,
  winClass,
  type PoiFact,
} from '@/lib/poiFacts';
import { vetFactOf } from '@/lib/vocation';
import { useExpeditionParty } from '@/composables/useExpeditionParty';
import { pinchStart, pinchUpdate, type PinchStart } from '@/lib/pinchZoom';
import RiftReplayDialog from '@/components/RiftReplayDialog.vue';
import OverflowReplayDialog from '@/components/OverflowReplayDialog.vue';
import { useOverflowReplay } from '@/composables/useOverflowReplay';
import { useRiftAutoReplay } from '@/composables/useRiftAutoReplay';
import {
  departureRisk,
  heroDefends,
  guardUnits,
  siegeHoldChance,
  scoutClarity,
  scoutLevel,
  ODDS_LABEL,
  FACTION_EMOJI,
  FACTION_LABEL,
  woundRemainingMs,
} from '@/lib/raid';
import {
  ADV_UNAVAILABLE_LABEL,
  advAvailable,
  advTitle,
  advUnavailableReason,
  crewHeadsToInfirmary,
  engageCap,
  sortByGradeThenRank,
  type Adventurer,
} from '@/lib/adventurers';
import { formatCountdown, formatDuration, formatDurationMin, formatEta } from '@/lib/duration';
import { upcomingTrips } from '@/lib/tripNav';
import {
  CONTROL_LABEL,
  CONTROL_YIELD,
  controlFreeSeats,
  recallIsWhole,
  garrisonFreeSeats,
  acceptsMilitia,
  arrivalSeats,
  militiaMayHead,
  militiaSeatsOf,
  heroPostBlocker,
  heroSeatsIn,
  HERO_POST_BLOCK_LABEL,
  militiaFreeSeats,
  controlRoster,
  garrisonDotRows,
  controlTravelMult,
  controlYieldCard,
  controlProduces,
  controlTier,
  controlTierLabel,
  citadelLabel,
  citadelPalier,
  trainingCapLevel,
  seatsOf,
  attackImminent,
  deadRisingAt,
  risingControlKey,
  graceInfo,
  graceHeldLabel,
  attackerHidden,
  controlDefenseHold,
  defenderCount,
  FORGE_SKILLS,
  forgeState,
  vanquishedHidden,
  defendersAtAttack,
  imminentControlKey,
  knownAttackAt,
  reinforcementsEnRoute,
  returnsEnRoute,
  tripOriginPoi,
} from '@/lib/controlPoints';
import { characterRank } from '@/lib/characterRank';
import { advGearRoles } from '@/lib/advGear';
import {
  RIFT,
  riftClearManaLeft,
  riftSlainOf,
  riftOverflowAt,
  riftPopulation,
  riftSpecOf,
  warbandArmy,
} from '@/lib/rift';
import { caravanLegMin, poiOffers, poiXpOffer, XP_TEAM_REF } from '@/lib/caravan';
import {
  SWAP_BLOCK_LABEL,
  SWAP_MILITIA_FROM_BASE,
  TRANSFER_BLOCK_LABEL,
  championsAbleToGo,
  legFromSpot,
  readyGarrisons,
  sortieReturnsTo,
  swapBlocker,
  transferBlocker,
  transferSourcesFor,
} from '@/lib/controlRoutes';
import {
  CREW_EMO,
  CREW_WHO,
  MILITIA_NAME,
  MILITIA_PREFIX,
  crewMix,
  isMilitiaId,
  militiaIn,
  militiaOnMap,
} from '@/lib/militia';

const router = useRouter();
const route = useRoute();
const $q = useQuasar();
const auth = useAuthStore();
const char = useCharacterStore();
const progress = useProgress();
const gameFx = useGameFx();
const advXpFx = useAdvXpFx();

const TOWN = EXPE.town;

const now = ref(Date.now());
let timer: ReturnType<typeof setInterval> | null = null;

const character = computed(() =>
  computeCharacter(
    progress.powerXp.value,
    progress.enduranceXp.value,
    progress.agilityXp.value,
    progress.energyEarned.value + (char.row?.login_energy ?? 0),
    char.row?.energy_spent ?? 0,
  ),
);
const heroLevel = computed(() => character.value.level.level);
/** 🔙 Le rappel à la base, ouvert depuis la feuille de la ville. */
const homeRecallOpen = ref(false);
function openHomeRecall() {
  baseOpen.value = false;
  homeRecallOpen.value = true;
}
// Niveau de PROGRESSION DANS LE JEU (≠ niveau de sport) : profondeur atteinte en donjon
// = recoLevel du donjon le plus profond nettoyé (frontière). Sert à caler la DIFFICULTÉ
// des expéditions sur ce que le joueur a VRAIMENT accompli, pas sur son niveau de sport
// (qui peut être élevé sans avoir farmé le jeu → sinon activités 100 % gagnées). Ticket
// f6e40aa6. Plancher 2 (early : quelques activités abordables). +1 = la « frontière »
// (le cran juste au-dessus du dernier nettoyé) → une part d'activités reste un vrai défi.
const progressionLevel = computed(() => {
  const cleared = new Set(char.row?.cleared_dungeons ?? []);
  let maxReco = 0;
  for (const d of DUNGEONS) if (cleared.has(d.id)) maxReco = Math.max(maxReco, d.recoLevel);
  return Math.max(2, maxReco + 1); // frontière = un cran au-dessus du dernier nettoyé
});
const fighter = computed<Combatant>(() =>
  playerWithGear(
    char.row?.pseudo ?? 'Toi',
    character.value,
    char.row?.equipped ?? {},
    talentEffects(char.row?.talents ?? []),
    heroLevel.value,
    char.row?.voie,
  ),
);

const active = computed(() => char.row?.expedition ?? null);
// 🏯 Une citadelle encore cachée dans le brouillard ne se dessine pas (elle n'existe pas encore
// pour le joueur : l'Avant-poste la découvre).
const pois = computed<Poi[]>(() =>
  (char.row?.expedition_map?.pois ?? []).filter(
    (p) => !(p.control?.kind === 'citadel' && p.control.discoveredAt === undefined),
  ),
);
// Fond de carte (terrain) déterministe pour le seed de la carte.
const terrain = computed(() =>
  char.row?.expedition_map
    ? expeditionTerrain(char.row.expedition_map.seed)
    : { features: [], rivers: [], tufts: [], patches: [] },
);
/** 🗺️ Fenêtre dessinée (la ville reste en 100,100 ; la carte s'étend en négatif autour). */
const V = computed(() => mapViewOf(char.row?.expedition_map));
/** Rayon révélé par l'Avant-poste : le brouillard commence au-delà. */
// 🏝️ En mode archipel, la carte a la taille de l'île : l'Avant-poste ne règle que la vitesse.
const island = computed(() => activeIsland(char.row?.expedition_map));
/** 🏘️ Sur les îles 2 à 5, le point de départ est un village de pêcheurs, pas la base. */
const townIsVillage = computed(() => (island.value?.id ?? 1) >= 2);
/** 🏝️ La conquête de l'île active (objectifs, forteresse, pacification). */
const islandProgress = computed(() => islandConquest(char.row?.expedition_map));
// 🏝️ Sur une île : toute sa terre ferme (`mapReach`, v1.28.0).
const reveal = computed(() =>
  mapReach(char.row?.expedition_map, mapOutpostLevel(char.row?.expedition_map, char.comptoirLevel)),
);
const islandTerr = computed(() => (island.value ? islandTerrain(island.value.id) : null));
const archBusy = ref(false);
/** ⛵ La traversée : îles ouvertes, visitées, raisons de refus, embarqués possibles, et les
 *  champions restés sur chaque autre île. ⚠️ Les refus viennent du store (`crossingBlock`),
 *  la même règle que celle qui refuse l'envoi. */
const crossInfo = computed(() => {
  const map = char.row?.expedition_map;
  const blocks: Record<number, string | null> = {};
  const away: Record<number, number> = {};
  for (const a of char.advList)
    if (a.elsewhere !== undefined) away[a.elsewhere] = (away[a.elsewhere] ?? 0) + 1;
  // 🛡️ Une réserve par île : l'active dans la base, les autres rangées avec leur carte.
  const militia: Record<number, number> = {};
  if (map?.archipel) militia[map.archipel.island] = char.row?.base?.militia?.home ?? 0;
  for (const [k, im] of Object.entries(map?.islands ?? {}))
    militia[Number(k)] = im.militia?.home ?? 0;
  const fetchable: Record<number, number> = {};
  if (!map?.archipel) return { open: [], visited: [], blocks, fetchable, away, militia };
  const here = map.archipel.island;
  for (const id of visitedIslands(map))
    if (id !== here) {
      const n = islandChampions(char.advList, id, here, now.value).length;
      if (n) fetchable[id] = n;
    }
  for (const i of ISLANDS) {
    const why = char.crossingBlock(i.id);
    blocks[i.id] = why && why !== 'same' && why !== 'locked' ? CROSSING_BLOCK_LABEL[why] : null;
  }
  return {
    open: openIslands(map),
    visited: visitedIslands(map),
    blocks,
    fetchable,
    away,
    militia,
  };
});
/** 🛡️ Les lieux fixes tenus de chaque île RANGÉE, avec leur milice (gérée à distance). */
const remoteInfo = computed(() => {
  const out: Record<number, RemotePoint[]> = {};
  for (const [k, im] of Object.entries(char.row?.expedition_map?.islands ?? {}))
    out[Number(k)] = remotePoints(im);
  return out;
});
/** ⛵🛡️ Combien de miliciens chaque île rangée peut envoyer sur l'île active (la règle du
 *  store, `shippableMilitia`). */
const shippable = computed(() => {
  const map = char.row?.expedition_map;
  const out: Record<number, number> = {};
  for (const k of Object.keys(map?.islands ?? {}))
    out[Number(k)] = shippableMilitia(map, char.row?.base?.militia, Number(k));
  return out;
});
/** 🧭 PARTIR OU RESTER ? (`crossingAdvice`) — seulement une fois l'île active PACIFIÉE.
 *  La milice comptée : celle de l'île active (réserve + lieux tenus) et de toutes les îles
 *  quittées, tout ce qui pourra traverser. ⚠️ Rejoue des combats (~25 ms) : il ne dépend
 *  pas de l'horloge, il se recalcule seulement quand le vivier ou la carte bougent. */
const islandAdvice = computed(() => {
  const map = char.row?.expedition_map;
  if (!island.value || !islandProgress.value?.pacified || !map) return null;
  let militia = islandMilitiaStock({ ...map, militia: char.row?.base?.militia ?? undefined });
  for (const im of Object.values(map.islands ?? {})) militia += islandMilitiaStock(im);
  return crossingAdvice({
    current: island.value.id,
    heroLevel: heroLevel.value,
    champions: char.advList,
    kit: char.escortKit,
    engage: engageCap(char.pantheonLevel),
    militia,
    fort: char.fortifyFor(heroLevel.value),
  });
});
/** 🧭 RESTER OU RECULER ? (`stayOrBackAdvice`, 2026-10-14) — sur une île qu'on n'a pas encore
 *  pacifiée, à partir de la deuxième. ⚠️ Rejoue ~100 à 200 ms de combats : la clé ne retient que
 *  ce qui change le conseil (vivier, niveaux, lieux tenus, objectifs), pas l'horloge ni les
 *  déplacements sur la carte, et le résultat est mis de côté tant qu'elle ne bouge pas. */
let stayMemo: { key: string; v: ReturnType<typeof stayOrBackAdvice> } | null = null;
const stayAdvice = computed(() => {
  const map = char.row?.expedition_map;
  const prog = islandProgress.value;
  if (!island.value || island.value.id < 2 || !prog || prog.pacified || !map) return null;
  const held = heldPoints(map);
  const militiaPosted = held.reduce(
    (n, p) => n + (p.control?.garrison ?? []).filter(isMilitiaId).length,
    0,
  );
  const engage = engageCap(char.pantheonLevel);
  const fort = char.fortifyFor(heroLevel.value);
  const key = [
    island.value.id,
    heroLevel.value,
    engage,
    fort,
    held.length,
    militiaPosted,
    prog.objectivesDown,
    char.advList.map((a) => `${a.id}:${a.level}:${a.ascended ?? 0}`).join(','),
    char.escortKit.advGear.length,
    // 🧝 Le héros mène l'assaut de la forteresse : son équipement change le conseil.
    `${fighter.value.pv}:${fighter.value.damage}`,
  ].join('|');
  if (stayMemo?.key !== key)
    stayMemo = {
      key,
      v: stayOrBackAdvice({
        current: island.value.id,
        heroLevel: heroLevel.value,
        champions: char.advList,
        kit: char.escortKit,
        engage,
        fort,
        pointsHeld: held.length,
        militiaPosted,
        objectivesDown: prog.objectivesDown,
        hero: {
          name: char.row?.pseudo ?? 'Toi',
          level: heroLevel.value,
          combatant: fighter.value,
        },
      }),
    };
  return stayMemo.v;
});
/** 🛡️ Fait basculer des miliciens d'une île rangée entre sa réserve et un lieu fixe. */
/** 🗺️ L'île rangée qu'on regarde (`null` = la carte active). */
const viewIsland = ref<number | null>(null);
/** Sa carte, ses lieux tenus et sa réserve — `null` si elle n'est pas (ou plus) rangée. */
const viewed = computed(() => {
  const id = viewIsland.value;
  const im = id === null ? null : char.row?.expedition_map?.islands?.[String(id)];
  const isl = ISLANDS.find((i) => i.id === id);
  if (!im || !isl) return null;
  return {
    island: isl,
    map: im,
    remote: remoteInfo.value[isl.id] ?? [],
    reserve: crossInfo.value.militia[isl.id] ?? 0,
  };
});
/** 🛕 Les voyants allumés du Panthéon (ascensions, runes, invocation ×10) : la MÊME règle
 *  que les boules dessinées à côté du Panthéon sur la base (`pantheonLights`), et comme
 *  elles, rien tant qu'il n'est pas bâti. */
const pantheonLit = computed(() =>
  char.pantheonLevel > 0
    ? pantheonLights({
        advs: char.advList,
        stock: char.advGearStock,
        pantheonLevel: char.pantheonLevel,
        runes: char.row?.runes ?? normalizeRuneBank(null),
        tickets: char.row?.gacha_tickets ?? 0,
        mana: char.row?.mana ?? 0,
      }).filter((l) => l.on)
    : [],
);
const pantheonLitCount = computed(() => pantheonLit.value.length);
const pantheonLitTitle = computed(() => pantheonLit.value.map((l) => l.label).join(' · '));
/** 🏰 Ouvre l'onglet Base de l'Aventure (la base de l'île 1). */
function goBase() {
  void router.replace({ path: route.path, query: { ...route.query, tab: 'base' } });
}
function viewIslandMap(id: number | null) {
  viewIsland.value = id;
  // Les panneaux de la carte active n'ont rien à faire sous une île rangée.
  if (id !== null) selected.value = null;
}
/** 🏝️ Le panneau de l'archipel, posé en haut à droite de la carte AFFICHÉE (active ou île
 *  rangée) : une seule liaison pour les deux emplacements. La pastille nomme l'île affichée. */
const archBind = computed(() => ({
  island: island.value,
  shown: viewed.value?.island.id ?? null,
  conquest: islandProgress.value,
  embers: emberStatus(char.row?.expedition_map),
  milestones: milestoneViews(char.row?.expedition_map, heroLevel.value),
  busy: archBusy.value,
  openIds: crossInfo.value.open,
  visitedIds: crossInfo.value.visited,
  crossing: char.row?.expedition_map?.crossing ?? null,
  blocks: crossInfo.value.blocks,
  fetchable: crossInfo.value.fetchable,
  sailings: char.row?.expedition_map?.sailings ?? [],
  heroDepartAt: char.crossingDepartAt(now.value),
  away: crossInfo.value.away,
  militia: crossInfo.value.militia,
  remote: remoteInfo.value,
  shippable: shippable.value,
  advice: islandAdvice.value,
  stay: stayAdvice.value,
  condition: activeCondition(char.row?.expedition_map, now.value),
  nextCondition: upcomingCondition(char.row?.expedition_map, now.value),
  now: now.value,
}));
/** 🌗 Les effets de la condition d'île du moment (fiche d'un lieu : or annoncé). */
const condFx = computed(() => conditionFx(char.row?.expedition_map, now.value));
const archOn = {
  view: viewIslandMap,
  cross: crossTo,
  fetch: fetchFrom,
  militia: moveMilitia,
  ship: shipMilitiaFrom,
  workshop: () => (workshopOpen.value = true),
};
const workshopOpen = ref(false);
const eventOpen = ref(false);
const mapEvent = computed(() => currentEvent(char.row?.expedition_map, now.value));
// 🕳️ Le Gouffre des champions.
const gouffreOpen = ref(false);
const gouffre = computed(() => {
  const r = char.row?.expedition_map?.archipel?.gouffre?.run;
  return r && now.value < r.expiresAt ? r : null;
});
/** L'équipe attend quelqu'un : arrêtée, ou plus personne en bas. */
const gouffreAlert = computed(
  () => !!gouffre.value && ['stopped', 'empty'].includes(gouffreStatus(gouffre.value, now.value)),
);
const gouffreLabel = computed(
  () =>
    `Le Gouffre, étage ${gouffre.value?.floor ?? 0}${gouffreAlert.value ? ', aucune équipe n’avance' : ''}`,
);
/** ⛵🏰 Les lieux des autres îles où envoyer la milice d'un lieu de l'île `from`. */
function seaTargetsFrom(from: number) {
  return seaDestinations(char.row?.expedition_map, char.row?.base?.militia, from);
}
/** ⛵🏰 Envoie des miliciens d'un lieu fixe vers un lieu fixe d'une autre île (2 h de mer). */
async function shipToPoint(
  fromIsland: number,
  e: { fromPoint: string; island: number; pointId: string; n: number; label: string },
) {
  const uid = auth.user?.id;
  if (!uid || archBusy.value) return;
  archBusy.value = true;
  try {
    await char.shipMilitiaBetweenPoints(
      uid,
      { island: fromIsland, pointId: e.fromPoint },
      { island: e.island, pointId: e.pointId },
      e.n,
      Date.now(),
      heroLevel.value,
    );
  } catch (err) {
    $q.notify({ type: 'negative', message: (err as Error).message });
  } finally {
    archBusy.value = false;
  }
}
/** ⛵🛡️ Fait venir des miliciens d'une île rangée sur l'île active (2 h de mer). */
async function shipMilitiaFrom(e: { island: number; n: number }) {
  const uid = auth.user?.id;
  if (!uid || archBusy.value) return;
  archBusy.value = true;
  try {
    await char.shipIslandMilitia(uid, e.island, e.n, Date.now(), heroLevel.value);
  } catch (err) {
    $q.notify({ type: 'negative', message: (err as Error).message });
  } finally {
    archBusy.value = false;
  }
}
async function moveMilitia(e: { island: number; pointId: string; delta: number }) {
  const uid = auth.user?.id;
  if (!uid || archBusy.value) return;
  archBusy.value = true;
  try {
    await char.moveIslandMilitia(uid, e.island, e.pointId, e.delta, Date.now(), heroLevel.value);
  } catch (err) {
    $q.notify({ type: 'negative', message: (err as Error).message });
  } finally {
    archBusy.value = false;
  }
}
/** ⛵ La traversée en cours (réservée ou en mer), s'il y en a une. */
const sailing = computed(() => char.row?.expedition_map?.crossing ?? null);
/** ⛵ Les îles où l'on peut traverser depuis le port (toutes les ouvertes, sauf celle-ci),
 *  avec la raison du refus s'il y en a une (`crossInfo`, la règle du store). */
const portTargets = computed(() => {
  const here = char.row?.expedition_map?.archipel?.island;
  return crossInfo.value.open
    .filter((id) => id !== here)
    .map((id) => ({
      id,
      name: ISLANDS.find((i) => i.id === id)?.name ?? '',
      block: crossInfo.value.blocks[id] ?? null,
      visited: crossInfo.value.visited.includes(id),
    }));
});
const portBlocked = computed(() => portTargets.value.filter((t) => t.block));
/** ⛵ La feuille « Qui embarque ? » : d'où, vers où. */
const crossAsk = ref<{ from: number; to: number } | null>(null);
const crossOpen = ref(false);
/** Partir de l'île active vers `to` (le panneau, le port). */
function crossTo(to: number) {
  const here = char.row?.expedition_map?.archipel?.island;
  if (here === undefined) return;
  crossAsk.value = { from: here, to };
  crossOpen.value = true;
}
/** Faire venir sur l'île active les champions restés sur l'île `from` (sans le héros). */
function fetchFrom(from: number) {
  const here = char.row?.expedition_map?.archipel?.island;
  if (here === undefined) return;
  crossAsk.value = { from, to: here };
  crossOpen.value = true;
}
/** Le héros : obligatoire vers une île jamais visitée, facultatif ensuite, absent au retour. */
const crossHeroMode = computed<'forced' | 'optional' | 'none'>(() => {
  const a = crossAsk.value;
  if (!a || a.from !== island.value?.id) return 'none';
  return crossInfo.value.visited.includes(a.to) ? 'optional' : 'forced';
});
/** Ceux qui peuvent embarquer depuis l'île de départ (la règle du store). */
const crossCandidates = computed(() => {
  const a = crossAsk.value;
  if (!a) return [];
  const ok = new Set(char.boardableIds(a.from, now.value));
  return char.advList.filter((x) => ok.has(x.id));
});
/** 🛡️ Vers l'avant : les lieux fixes de l'île quittée qui garderont la milice, et toute la
 *  milice de l'île (réserve + postée) à répartir. */
const crossMilitia = computed(() => {
  const a = crossAsk.value;
  const map = char.row?.expedition_map;
  if (!a || !map || a.from !== island.value?.id || a.to <= a.from)
    return { points: [], total: 0, transit: 0 };
  const points = leavingMilitiaPoints(map, now.value, mapPlayerLevel(map, heroLevel.value));
  const posted = points.reduce((s, p) => s + p.militia, 0);
  // 🚶 Ceux encore EN ROUTE (renfort ou retour) : la traversée attend leur arrivée
  // (`troopsBackAt`), ils sont donc à répartir comme les autres (revue du 2026-10-08).
  const transit = Math.max(0, militiaOnMap(map) - posted);
  return { points, total: posted + transit + (char.row?.base?.militia?.home ?? 0), transit };
});
async function confirmCross(pick: { hero: boolean; ids: string[]; militiaPlan?: MilitiaPlan }) {
  const uid = auth.user?.id;
  const a = crossAsk.value;
  if (!uid || !a || archBusy.value) return;
  archBusy.value = true;
  try {
    if (pick.hero) {
      await char.crossIsland(uid, a.to, Date.now(), pick.ids, pick.militiaPlan);
    } else {
      await char.sailChampions(uid, a.from, a.to, pick.ids, Date.now());
    }
    crossOpen.value = false;
  } catch (e) {
    $q.notify({ type: 'negative', message: (e as Error).message });
  } finally {
    archBusy.value = false;
  }
}
const FOG_SOFT = 10; // largeur du fondu du brouillard
const fogInner = computed(() => Math.max(0, (fogR.value - 3) / (fogR.value + FOG_SOFT)));

/** 🌫️ LE BROUILLARD SE LÈVE (v0.1199) : le rayon DESSINÉ (`fogR`) rejoue le recul de l'ancien
 *  rayon vu au nouveau quand l'Avant-poste a monté ; les lieux découverts apparaissent au
 *  passage du front. La règle vit dans `lib/fogReveal`. Le rayon vu est retenu par appareil
 *  et par compte (localStorage, jamais bloquant). ⚠️ Le zoom de départ lit `reveal` (le vrai
 *  rayon), pas `fogR` : on cadre sur ce qui va être découvert. */
const fogR = ref(reveal.value);
const fogPlan = ref<FogRevealPlan | null>(null);
let fogRaf = 0;
/** ✨ APPARITIONS D'OBJECTIFS ENNEMIS : ce qui est nouveau depuis la dernière fois que cet
 *  appareil a vu la carte de l'île s'anime (lib/appearFx). Relevé par compte, jamais bloquant. */
const appearing = ref<Appearance[]>([]);
let appearTimer: ReturnType<typeof setTimeout> | undefined;
let appearReady = false;
const appearStoreKey = () => `muscu:appear:${auth.user?.id ?? 'anon'}`;
function readAppear(): AppearRecord | null {
  try {
    const v = localStorage.getItem(appearStoreKey());
    const r: unknown = v ? JSON.parse(v) : null;
    return r && typeof r === 'object' ? (r as AppearRecord) : null;
  } catch {
    return null;
  }
}
function writeAppear(r: AppearRecord) {
  try {
    localStorage.setItem(appearStoreKey(), JSON.stringify(r));
  } catch {
    /* stockage indisponible : on rejouera l'apparition, rien de grave */
  }
}
function checkAppearances() {
  const map = char.row?.expedition_map;
  const n = island.value?.id;
  if (!map || n == null) return;
  const rec = readAppear();
  const { seen, firstTime } = appearInput(rec, n);
  const res = freshAppearances(map, seen, firstTime);
  writeAppear({ ...(rec ?? {}), [String(n)]: res.seen });
  if (!res.fresh.length) return;
  const first = res.fresh[0]!;
  const emoji = map.pois.find((p) => p.id === first.id)?.control?.emoji ?? '⚠️';
  gameFx.celebrate({
    kind: 'unlock',
    emoji,
    title:
      res.fresh.length === 1
        ? APPEAR_LABEL[first.variant]
        : `${res.fresh.length} objectifs ennemis apparaissent`,
    quiet: true,
  });
  appearing.value = res.fresh;
  clearTimeout(appearTimer);
  const last = res.fresh[res.fresh.length - 1]!.delay;
  appearTimer = setTimeout(() => (appearing.value = []), APPEAR_MS + last + 200);
}
const appearSig = computed(() => {
  const map = char.row?.expedition_map;
  return map ? enemyIslandTargets(map).map(appearKey).join(',') : '';
});
watch([appearSig, () => island.value?.id], () => {
  if (appearReady) checkAppearances();
});
onUnmounted(() => clearTimeout(appearTimer));
const fogKey = () => `muscu:fog:seen:${auth.user?.id ?? 'anon'}`;
function readFogSeen(): number | null {
  try {
    const v = localStorage.getItem(fogKey());
    return v == null ? null : Number(v);
  } catch {
    return null;
  }
}
function writeFogSeen(r: number) {
  try {
    localStorage.setItem(fogKey(), String(r));
  } catch {
    /* stockage indisponible : on rejouera le recul, rien de grave */
  }
}
function liftFog(from: number | null) {
  cancelAnimationFrame(fogRaf);
  clearTimeout(fogWait);
  const to = reveal.value;
  // 🏝️ Sur une île, pas de brouillard : rien à lever, et le rayon vu de la carte ordinaire
  // reste celui de la carte ordinaire.
  if (island.value) {
    fogPlan.value = null;
    fogR.value = to;
    return;
  }
  writeFogSeen(to);
  const plan = fogRevealPlan(from, to);
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!plan || reduced) {
    fogPlan.value = null;
    fogR.value = to;
    return;
  }
  fogPlan.value = plan;
  fogR.value = plan.from;
  const start = () => {
    const found = revealedCount(pois.value, TOWN, plan.from);
    if (found > 0)
      gameFx.celebrate({
        kind: 'unlock',
        emoji: '🌫️',
        title: 'Le brouillard se lève',
        subtitle: `${found} lieu${found > 1 ? 'x' : ''} découvert${found > 1 ? 's' : ''}`,
        quiet: true,
      });
    const t0 = performance.now();
    const step = (t: number) => {
      fogR.value = fogRadiusAt(plan, t - t0);
      if (t - t0 < plan.ms) fogRaf = requestAnimationFrame(step);
      else fogPlan.value = null;
    };
    fogRaf = requestAnimationFrame(step);
  };
  // Un court délai : le recul part une fois la carte affichée, pas pendant son montage.
  fogWait = setTimeout(start, 250);
}
let fogWait: ReturnType<typeof setTimeout> | undefined;
// Monter l'Avant-poste pendant que la carte est ouverte (volet droit du cockpit).
watch(reveal, (to, from) => {
  if (to !== from) liftFog(fogR.value);
});
/** Position DESSINÉE (bord de la ville → bord du lieu, `mapTravelPoint`) ; les compteurs
 *  restent ceux de `travelPosition`. */
function drawnAt(v: Parameters<typeof travelPosition>[0]) {
  const at = travelPosition(v, now.value);
  return { ...at, ...mapTravelPoint(at, v.poi, v.origin) };
}
const hero = computed(() => (active.value ? drawnAt(active.value) : null));
/** 🔙 Le bout du tracé du héros : le lieu, ou le point où il a fait demi-tour. */
/** 🏠 Où le héros rentre : son poste s'il en est parti, sinon la ville (`voyageHome`). */
const heroHome = computed(() => (active.value ? voyageHome(active.value) : TOWN));
const heroEnd = computed(() => {
  const a = active.value;
  return a ? voyageDrawnEnd(a, now.value) : TOWN;
});
/** 🔙 Le héros encore en chemin vers son lieu peut rebrousser chemin. */
// ⚔️🧭 Le héros d'une attaque combinée lancée : toute l'attaque fait demi-tour avec lui.
const heroRecallable = computed(
  () => !!active.value && !recallBlocker(active.value, now.value, { group: true }),
);
/** Le bout du tracé d'un voyageur : le lieu, ou le point de demi-tour. */
function lineEnd(v: { poi: Poi; end?: { x: number; y: number } }) {
  return v.end ?? v.poi;
}
/** 💀 LES LIEUX TERRASSÉS NE SE DESSINENT PLUS (demandé, v1.124 : « on n'affiche pas les lieux
 *  détruits ») : grisés et barrés jusqu'au retour des vainqueurs, ils encombraient la carte.
 *  La cible d'un voyage s'efface dès le rapport (`voyageTargetShown`) ; ici, ce qui resterait
 *  SUR la carte (une armée en campagne n'en est pas retirée au départ). En chaîne d'ids, pour
 *  que les listes qui en dépendent ne changent qu'à un rapport. */
const vanquishedKey = computed(() =>
  vanquishedHidden(
    [
      ...(active.value && voyageVanquished(active.value, now.value) ? [active.value.poi.id] : []),
      ...char.partyList.filter((g) => voyageVanquished(g, now.value)).map((g) => g.poi.id),
    ],
    pois.value,
  )
    .sort()
    .join('|'),
);
const vanquished = computed(
  () => new Set(vanquishedKey.value ? vanquishedKey.value.split('|') : []),
);
const heroProg = computed(() =>
  active.value ? voyageProgress(active.value, now.value) : { overall: 0, mid: 0.5 },
);
/** 🏥 Un champion du héros rentre blessé : son trajet finit à l'infirmerie. */
const heroInfirmary = computed(
  () =>
    !!active.value &&
    crewHeadsToInfirmary(
      voyageAboard(active.value, char.advList, now.value),
      char.advList,
      now.value,
    ),
);

// Chevrons de direction le long du segment RESTANT (héros → cible du moment :
// l'objectif à l'aller, la ville au retour). Ils s'allument un à un du héros vers
// la cible (délai croissant) et sont orientés dans le sens du déplacement.
const ARROW_STEP = 0.16; // décalage d'allumage entre 2 chevrons (s)
const travelArrows = computed(() => {
  const h = hero.value;
  const a = active.value;
  if (!h || !a || h.phase === 'done' || h.searching) return [];
  const target = h.phase === 'return' ? voyageHome(a) : a.poi;
  const dx = target.x - h.x;
  const dy = target.y - h.y;
  const len = Math.hypot(dx, dy);
  if (len < 6) return []; // trop proche de la cible → rien à montrer
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const n = Math.min(5, Math.max(2, Math.round(len / 14))); // ~1 chevron / 14 u
  const arrows: { x: number; y: number; angle: number; i: number; delay: number }[] = [];
  for (let i = 1; i <= n; i++) {
    const t = i / (n + 1); // répartis, sans coller au héros ni à la cible
    arrows.push({ x: h.x + dx * t, y: h.y + dy * t, angle, i, delay: (i - 1) * ARROW_STEP });
  }
  return arrows;
});

// ── Carte pannable/zoomable (plus grande que l'écran) ──
const scrollEl = ref<HTMLElement | null>(null);
const mapPx = ref(700); // taille de rendu du SVG (px) → zoom
const scrollX = ref(0);
const scrollY = ref(0);
const contW = ref(1);
/** 📐 Le bord GAUCHE de la carte dans l'écran (px). ⚠️ Les boutons fixés à gauche (prochains
 *  retours, barre d'un voyage) s'y calent : avec `left: 0` ils se calaient sur l'ÉCRAN, et
 *  sur un Fold déplié — la carte dans le volet droit — ils tombaient dans le volet sport
 *  (signalé par l'utilisateur, 2026-10-21). Les ronds, calés à droite, n'ont pas ce défaut. */
const mapLeft = ref(0);
const contH = ref(1);
const MIN_PX = 340;
const MAX_PX = 1700;
const ZOOM_STEP = 200; // 1 cran de zoom (± via les boutons +/−)
/** Dézoom maximal : la carte (carrée) couvre toujours le cadre en largeur ET en hauteur.
 *  En dessous, un bandeau vide apparaissait sous la carte (demandé par l'utilisateur). */
const minPx = computed(() => Math.max(MIN_PX, contW.value, contH.value));
const clampPx = (px: number) => Math.max(minPx.value, Math.min(MAX_PX, px));
/** 📏 Hauteur de la carte : du haut du cadre jusqu'au BAS de la zone visible (fenêtre, ou volet
 *  du cockpit), mesurée — le `calc(100dvh − N)` du CSS ne tient que si tout ce qui est au-dessus
 *  fait exactement N px (en-tête, ressources, îles). Lue comme si la page était tout en haut. */
const mapH = ref(0);
function fitMapHeight() {
  const el = scrollEl.value;
  if (!el) return;
  const box = scrollContainerOf(el);
  const isDoc = !box || box === document.documentElement || box === document.body;
  const bottom = isDoc ? window.innerHeight : box.getBoundingClientRect().bottom;
  const scrolled = isDoc ? window.scrollY : box.scrollTop;
  const h = Math.floor(bottom - (el.getBoundingClientRect().top + scrolled));
  // Une carte qui commence trop bas (une carte « Récompense du jour » ou le guide au-dessus) ne
  // se tasse pas : on garde la hauteur du CSS, et on y descend en faisant défiler.
  const visible = isDoc ? window.innerHeight : box.clientHeight;
  const next = h >= visible * 0.55 ? h : 0;
  if (Math.abs(next - mapH.value) > 1) mapH.value = next;
}
function measure() {
  fitMapHeight();
  const el = scrollEl.value;
  if (!el) return;
  contW.value = el.clientWidth;
  contH.value = el.clientHeight;
  mapLeft.value = Math.max(0, Math.round(el.getBoundingClientRect().left));
  // Le cadre peut grandir (rotation, rangée de voyages qui disparaît) : on rattrape.
  if (mapPx.value < minPx.value) mapPx.value = minPx.value;
  // 🧭 Tant que le joueur n'a pas zoomé, la vue de départ SUIT le dézoom maximal : la hauteur
  // de la carte se recale après le montage (`fitMapHeight`, 250 et 900 ms) et le cadre RÉTRÉCIT
  // alors — sans ça le zoom restait à l'ancien minimum, un cran trop près (signalé v1.201).
  else if (fitted && !userZoomed && mapPx.value !== minPx.value) {
    mapPx.value = minPx.value;
    void nextTick(centerStart);
  }
}
function onScroll() {
  const el = scrollEl.value;
  if (!el) return;
  scrollX.value = el.scrollLeft;
  scrollY.value = el.scrollTop;
}
function centerOn(svgX: number, svgY: number) {
  const el = scrollEl.value;
  if (!el) return;
  el.scrollLeft = ((svgX - V.value.x) / V.value.size) * mapPx.value - el.clientWidth / 2;
  el.scrollTop = ((svgY - V.value.y) / V.value.size) * mapPx.value - el.clientHeight / 2;
  onScroll();
}
function centerTown() {
  centerOn(TOWN.x, TOWN.y);
}
function panToPoi(p: Poi) {
  centerOn(p.x, p.y);
}
function zoom(dir: number) {
  const el = scrollEl.value;
  // Fraction du centre du viewport (0..1) → on la conserve après le zoom.
  // ⚠️ La taille du cadre se lit ICI, jamais dans `contW`/`contH` : mesurés trop tôt (carte
  // montée avant d'avoir sa taille), ils valaient ~0 et le zoom se recentrait sur le coin
  // haut-gauche de la carte (signalé : « ça me plaque la carte dans un coin »).
  const cx = ((el?.scrollLeft ?? 0) + (el?.clientWidth ?? contW.value) / 2) / mapPx.value;
  const cy = ((el?.scrollTop ?? 0) + (el?.clientHeight ?? contH.value) / 2) / mapPx.value;
  userZoomed = true;
  mapPx.value = clampPx(mapPx.value + dir * ZOOM_STEP);
  void nextTick(() => centerOn(V.value.x + cx * V.value.size, V.value.y + cy * V.value.size));
}

// ── 🤏 Zoom à deux doigts (pincer / écarter) ──
// ⚠️ `touch-action: pan-x pan-y` laisse le défilement au navigateur mais lui retire le zoom :
// c'est nous qui zoomons. Le `touchmove` est NON passif pour empêcher, à deux doigts, le
// défilement natif de se battre avec le nôtre (le geste fait déjà glisser la carte).
let pinch: PinchStart | null = null;
function touchGeometry(e: TouchEvent) {
  const el = scrollEl.value!;
  const r = el.getBoundingClientRect();
  const [a, b] = [e.touches[0]!, e.touches[1]!];
  return {
    dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
    midX: (a.clientX + b.clientX) / 2 - r.left,
    midY: (a.clientY + b.clientY) / 2 - r.top,
  };
}
function onTouchStart(e: TouchEvent) {
  const el = scrollEl.value;
  if (!el || e.touches.length !== 2) return;
  const g = touchGeometry(e);
  pinch = pinchStart(mapPx.value, g.dist, g.midX, g.midY, el.scrollLeft, el.scrollTop);
}
function onTouchMove(e: TouchEvent) {
  const el = scrollEl.value;
  if (!el || !pinch || e.touches.length !== 2) return;
  e.preventDefault();
  const g = touchGeometry(e);
  const r = pinchUpdate(pinch, g.dist, g.midX, g.midY, minPx.value, MAX_PX);
  userZoomed = true;
  mapPx.value = r.px;
  // Après le redimensionnement du SVG : sinon le défilement est borné à l'ANCIENNE taille.
  void nextTick(() => {
    el.scrollLeft = r.scrollLeft;
    el.scrollTop = r.scrollTop;
    onScroll();
  });
}
function onTouchEnd(e: TouchEvent) {
  if (e.touches.length < 2) pinch = null;
}
// Activités hors écran → flèche au bord pointant vers elles (clic = slide dessus).
const edgeIndicators = computed(() => {
  if (!scrollEl.value) return [] as { id: string; poi: Poi; x: number; y: number; deg: number }[];
  const cw = contW.value;
  const ch = contH.value;
  const m = 22;
  const src = [...mapPois.value, ...(active.value ? [active.value.poi] : [])];
  const out: { id: string; poi: Poi; x: number; y: number; deg: number }[] = [];
  for (const p of src) {
    const px = ((p.x - V.value.x) / V.value.size) * mapPx.value - scrollX.value;
    const py = ((p.y - V.value.y) / V.value.size) * mapPx.value - scrollY.value;
    if (px >= 0 && px <= cw && py >= 0 && py <= ch) continue; // visible
    const dx = px - cw / 2;
    const dy = py - ch / 2;
    const scale = Math.min(
      (cw / 2 - m) / (Math.abs(dx) || 1e-6),
      (ch / 2 - m) / (Math.abs(dy) || 1e-6),
    );
    out.push({
      id: p.id,
      poi: p,
      x: cw / 2 + dx * scale,
      y: ch / 2 + dy * scale,
      deg: (Math.atan2(dy, dx) * 180) / Math.PI,
    });
  }
  return out;
});

const selected = ref<Poi | null>(null);

/** 🏅 Le rang de CHAQUE lieu, calculé une fois par changement de carte.
 *  ⚠️ La carte se re-rend à la seconde (les convois avancent) et chaque tuile lit son rang
 *  quatre fois : sans ce mémo, c'est une bisection par lecture, ~65 fois par seconde.
 *  ⚠️ REPLI sur le calcul direct : la CIBLE d'un voyage en cours n'est plus sur la carte
 *  (un lieu est consommé au départ), et la barre de bord l'affiche quand même. */
const rankByPoi = computed(() => new Map(pois.value.map((p) => [p.id, poiRank(p)])));
const rankOf = (p: Pick<Poi, 'id' | 'type' | 'level'>) => rankByPoi.value.get(p.id) ?? poiRank(p);
/** Les lieux que la carte dessine : tous (la barre de filtres est retirée, v1.40.2). */
const mapPois = pois;
/** ⚔️ Les armées en campagne se dessinent au premier plan, au-dessus de la ville et des
 *  lieux (cf. le second `MapPoiLayer`) ; les autres lieux restent dessous. */
const isMarching = (p: Poi) => p.type === 'warband' || !!p.army;
/** 🏰 Un lieu FIXE (point de contrôle) toujours dessiné sur la carte : il porte lui-même son
 *  état (tenu, en assaut), on ne le redouble pas d'une cible de voyage. */
const livePoiIds = computed(() => new Set(mapPois.value.map((p) => p.id)));
const fixedOnMap = (p: Poi) => !!p.control && livePoiIds.value.has(p.id);
const placePois = computed(() =>
  mapPois.value.filter((p) => !isMarching(p) && !vanquished.value.has(p.id)),
);
const armyPois = computed(() =>
  mapPois.value.filter((p) => isMarching(p) && !vanquished.value.has(p.id)),
);
/** ⚔️🗼 Les trajectoires des armées en campagne visibles (filtres compris). */
const armyPaths = computed(() =>
  mapPois.value
    .filter((p) => !vanquished.value.has(p.id))
    .map(armyTrajectory)
    .filter((a): a is ArmyPath => !!a),
);
const sheetEl = ref<HTMLElement | null>(null);

/** ⚠️ CE QUE LE DÉPART COÛTE, face à l'armée qui arrive (demandé par l'utilisateur :
 *  « envoyer des convois ou le héros sans se mettre dans le rouge »). Cet écran ne
 *  savait RIEN du siège en approche : on partait, et on découvrait en rentrant que la
 *  base était tombée pendant le voyage.
 *  ⚠️ Toute la règle vit dans `departureRisk` (pure, testée) — ici on ne fait que lui
 *  passer l'état AVANT et APRÈS. */
const base = computed(() => char.row?.base ?? null);
const incoming = computed(() => base.value?.raid ?? null);
/** ⚠️ CETTE PAGE TICKE À LA SECONDE (les convois avancent sur la carte), et le pronostic
 *  coûte ~13 ms de simulation. À la seconde, c’est 13 ms de travail identique 60 fois par
 *  minute ; à la minute, c’est gratuit — et une minute de granularité ne change rien à
 *  « rentre-t-il avant l’assaut ? », qui se joue en heures. */
const coarseNow = computed(() => Math.floor(now.value / 60_000) * 60_000);
/** 🏯 La citadelle sélectionnée vient d'être abattue : le temps qu'elle reste inattaquable. */
const citadelRestIn = computed(() => {
  const t = selected.value ? citadelRestingUntil(selected.value, now.value) : 0;
  return t > 0 ? t - now.value : 0;
});
/** ⚔️ Les points sous attaque imminente, à la minute près (une chaîne stable pour la carte). */
/** 🪵 Les lieux tenus sous palissade, à la minute (l'anneau de la carte). */
const wardedKey = computed(() =>
  wardedControlKey(char.row?.expedition_map ?? null, coarseNow.value),
);
const imminentKey = computed(() =>
  imminentControlKey(char.row?.expedition_map ?? null, coarseNow.value),
);
/** 🪦 Les cimetières où les morts vont se relever (`risingControlKey`), à la minute. */
const risingKey = computed(() =>
  risingControlKey(char.row?.expedition_map ?? null, coarseNow.value),
);
/** 🪦 Dans combien de temps les morts se relèvent sous le lieu ouvert, `null` si ce n'est pas le cas. */
const liveRiseIn = computed(() => {
  const at = livePoi.value ? deadRisingAt(livePoi.value) : null;
  return at === null ? null : Math.max(0, at - coarseNow.value);
});
/** 🔴 Les lieux sur lesquels une de nos troupes marche (point rouge sous le lieu). */
const attackedKey = computed(() =>
  underAttackKey(
    mapPois.value,
    [...(active.value ? [active.value] : []), ...char.partyList],
    char.attackList,
    now.value,
  ),
);
// 🕳️ Les auréoles d'EMBUSCADE — les monstres restés autour d'une faille qui a débordé
// (v0.1009). ⚠️ Horloge GROSSIÈRE : une embuscade dure deux jours, la recalculer à la
// seconde re-diffuserait ces cercles à chaque tick pour rien.
/** 👁️ Les cercles de détection (`drawnDetectionCircles` : aucun sur une île pacifiée). */
const detectCircles = computed(() => {
  const m = char.row?.expedition_map;
  if (!m) return [];
  return drawnDetectionCircles(m, char.detectRadiusOf(char.row?.base, m), reveal.value);
});
// 🪺 Et les zones des NIDS (île 2) : mêmes routes dangereuses, même auréole rouge — la règle
// vit dans `nestZones`, celle qui pose `nestPeril` sur les lieux.
const ambushHalos = computed(() => {
  const map = char.row?.expedition_map;
  const rift = (map?.ambushes ?? [])
    .filter((a) => a.until > coarseNow.value)
    .map((a) => ({ id: a.id, x: a.x, y: a.y, radius: EXPE.irradMax }));
  const nests = map ? nestZones(map.pois, map.archipel?.island ?? null, islandPacified(map)) : [];
  return [...rift, ...nests];
});
// 🕯️ Les objectifs ÉTEINTS de l'île 3, grisés à leur place (`emberGhosts`) : vus, jamais touchés.
const emberGhostList = computed(() => emberGhosts(char.row?.expedition_map, coarseNow.value));
/** Temps restant de l'embuscade qui harcèle le lieu sélectionné (la plus longue). */
const selectedAmbushLeft = computed(() => {
  const p = selected.value;
  if (!p?.riftPeril) return 0;
  const left = (char.row?.expedition_map?.ambushes ?? [])
    .filter((a) => Math.hypot(p.x - a.x, p.y - a.y) <= EXPE.irradMax)
    .map((a) => a.until - coarseNow.value);
  return Math.max(0, ...left);
});
/** Ce que l'escorte emmène — sur la ROUTE comme au REMPART : ses pièces d'équipement.
 *  ⚠️ LA MÊME construction que ce que le store passe au départ (`escortKitOf`) : une
 *  forme rebâtie ici pourrait annoncer un pronostic calculé sur une autre réserve que
 *  celle qui partirait vraiment. Faire partir quelqu’un retire AUSSI ses pièces de la
 *  défense — c’est précisément l’arbitrage que cet écran doit montrer. */
const roadCtx = computed(() => char.escortKit);
const compCtx = roadCtx;
/** QUAND l’armée frappe. ⚠️ Un voyage qui se termine AVANT n’enlève personne à la
 *  bataille : sans cette date, l’alerte se déclenchait aussi pour un convoi de deux
 *  heures face à un siège dans huit (signalé par l’utilisateur). La règle elle-même vit
 *  dans `departureRisk` — ici on ne fait que fournir les deux horodatages.
 *  ⚠️ On compare avec la durée ANNONCÉE, qui est un MAJORANT : les rencontres de route ne
 *  peuvent que raccourcir le retour (`TRAVEL.shortcutReturnMult` ≤ 1,
 *  verrouillé par un test) — donc taire l’alerte ne peut jamais taire un vrai danger. */
const raidAt = computed(() => incoming.value?.arrivesAt ?? 0);
/** Le héros défendra-t-il au moment de l’assaut ? ⚠️ Un héros DEHORS qui rentre AVANT
 *  l’assaut défend quand même — même règle que le panneau de la Base, écrite une seule fois
 *  dans `heroDefends`, et lue une seule fois ici pour le convoi ET le groupe. */
const heroDefendsNow = computed(() =>
  heroDefends(
    !!char.row && char.heroIsHome(char.row),
    char.row ? char.heroBackAtBase(char.row) : null,
    raidAt.value,
  )
    ? fighter.value
    : null,
);
/** Le MÊME calcul, pour le départ du HÉROS. ⚠️ Deux boutons, deux risques : envoyer un
 *  convoi et envoyer le héros ne retirent pas les mêmes défenseurs, et une seule
 *  alerte pour les deux dirait faux à l'un des deux coups. */
const riskHero = computed(() => {
  const b = base.value;
  const p = selected.value;
  const inc = incoming.value;
  if (!b || !inc || !offerHero.value || selectedCamp.value) return null;
  const heroNow = char.row && char.heroIsHome(char.row) ? fighter.value : null;
  if (!heroNow) return null;
  const g = guardUnits(heroLevel.value, freeStable.value, cap.value, compCtx.value, milHome.value);
  return departureRisk(
    b.defenses,
    heroLevel.value,
    inc,
    { hero: heroNow, guard: g },
    { hero: null, guard: g },
    p ? { backAt: coarseNow.value + roundTripMin(p) * 60_000, raidAt: raidAt.value } : undefined,
  );
});
const freeAdvs = computed(() => char.advList.filter((a) => advAvailable(a, now.value)));
/** 🏰 Les garnisons prêtes à sortir, point par point (grisage de la carte). */
const readyGarrisonMap = computed(() =>
  readyGarrisons(char.row?.expedition_map, char.advList, now.value),
);
/** ⚠️ Le MÊME vivier disponible, mais STABLE d'une seconde à l'autre : `freeAdvs` rend un
 *  nouveau tableau à chaque tick, et tout ce qui en dépend (pronostics de siège ~13 ms, % de
 *  victoire d'un camp) se recalculerait 60 fois par minute pour le même résultat. La clé est
 *  une CHAÎNE : elle ne déclenche ses dépendants que lorsqu'un aventurier part ou revient. */
const freeKey = computed(() => freeAdvs.value.map((a) => a.id).join('|'));
const freeStable = computed(() => {
  const ids = new Set(freeKey.value.split('|'));
  return char.advList.filter((a) => ids.has(a.id));
});
/** 🗿 COMBIEN DE CHAMPIONS ON ENGAGE À LA FOIS (`engageCap`) — la taille maximale d'un
 *  groupe ou d'une escorte, et le nombre de défenseurs au rempart. ⚠️ Nommé une seule fois :
 *  le bouton d'envoi, le risque de départ et le store doivent parler du même plafond. */
const cap = computed(() => engageCap(char.pantheonLevel));
/** 🎯 Les champions libres, dans l’ordre d’affichage (lettre puis rang). ⚠️ Pour l’ÉCRAN et
 *  « Tout le vivier » seulement : `freeStable` garde l’ordre du vivier pour le reste. */
const freeSorted = computed(() => sortByGradeThenRank(freeStable.value));
/** Temps de convalescence restant du héros (0 = disponible). ⚠️ Il manquait ici : la carte
 *  laissait repartir un héros blessé, seul l'écran Aventure le bloquait. */
const heroHealIn = computed(() => woundRemainingMs(char.row?.base, now.value));
/** Le héros ne peut pas partir : il est sur la route, OU à l'infirmerie. */
/** 🧝 Posté sur un lieu tenu, le héros en part directement (il quitte la garnison). */
const heroPostSub = computed(() => {
  const post = heroPostOf(char.row?.expedition_map);
  return post ? `🏰 quitte son poste : ${poiLabel(post)}` : null;
});
const heroUnavailable = computed(() => char.heroEngaged || heroHealIn.value > 0);
/** Ce que ce lieu accepte MAINTENANT — la regle vit dans `caravan.ts`, pas dans un v-if.
 *  Le panneau etait entierement garde par « le heros est disponible », donc un convoi
 *  devenait impossible des que le heros partait : exactement quand on en a besoin. */
const offers = computed(() =>
  selected.value
    ? poiOffers(selected.value, {
        heroAway: heroUnavailable.value,
        comptoirLevel: char.comptoirLevel,
        advsAvailable: freeAdvs.value.length,
        now: coarseNow.value,
      })
    : { hero: false, caravan: false, party: false },
);
/** Les mêmes offres, en BOOLÉENS : `offers` rend un nouvel objet à chaque tick, un booléen
 *  ne réveille ses dépendants (les pronostics coûteux) que s'il change vraiment. */
const offerHero = computed(() => offers.value.hero);
// ── ⚔️ CAMPS DE FACTION : un GROUPE (héros oui/non + autant d'aventuriers qu'on veut) ──
// Toute la règle vit dans `camp.ts` (combat, pronostic, trajet, qui peut partir) ; l'écran
// ne fait que la montrer. ⚠️ Le héros n'attaque plus un camp par `expeSend` (le store le
// refuse) : même seul, il y passe par `sendParty`.
const selectedCamp = computed(() => (selected.value ? campSpecOf(selected.value) : null));
/** 🛡️ Les gardes d'un lieu de récolte (2026-09-22) — même force qu'un petit camp. */
const selectedGuard = computed(() => (selected.value ? harvestGuardOf(selected.value) : null));
/** ⚔️ Ce que le lieu ALIGNE — camp ou gardes, la dispatch de `poiForceOf`, jamais recopiée. */
const selectedForce = computed(() => (selected.value ? poiForceOf(selected.value) : null));
/** Le rang du lieu sélectionné — la MÊME fonction que la boule sur la carte. */
const selectedRank = computed(() => poiRank(selected.value!));

// ── 🕳️ FAILLE : ce qu'on en sait AVANT d'y entrer ──
// ⚠️ LE RANG EST FIGÉ À L'APPARITION, il ne monte PAS avec l'âge. Il dérive du niveau du
// lieu (donc de sa distance, v0.683) par `characterRank` — la même échelle que le héros et
// les classes d'aventurier, parce que tout le jeu parle en rangs depuis la v0.874. Ce qui
// monte jusqu'au 7ᵉ jour, c'est l'EFFECTIF (`riftPopulation`, courbe accélérée) : deux axes
// distincts, et les mélanger rendrait une faille mûre infranchissable (cf. v0.923).
const selectedRift = computed(() => {
  const p = selected.value;
  if (!p || !isRiftPoi(p)) return null;
  // Son RANG s'affiche à côté du nom, comme pour tout lieu (`selectedRank`).
  const pop = riftPopulation(p, now.value);
  // ⚔️ Les morts d'incursions ratées ne reviennent pas (`riftSlainOf`).
  const slain = riftSlainOf(p, pop);
  return {
    faction: riftSpecOf(p).faction,
    foes: pop - slain,
    slain,
    maxFoes: RIFT.maxFoes,
    overflowIn: riftOverflowAt(p) - now.value,
    /** Ce que la REFERMER rapporte, gardien compris — annoncé avant d’entrer. */
    clearMana: riftClearManaLeft(p),
  };
});
/** ⚔️🕳️ Ce lieu s’attaque-t-il en GROUPE ? Un camp ou une faille. ⚠️ UNE seule définition,
 *  lue par le bloc de groupe, la note d’état vide et le risque de départ : trois conditions
 *  écrites séparément finiraient par ne plus désigner les mêmes lieux. */
const selectedWarband = computed(() => {
  const p = selected.value;
  if (!p || !isWarbandPoi(p)) return null;
  // ⚔️🗼 Une ARMÉE EN CAMPAGNE (siège ou reprise) : son effectif est celui du siège (ou de la
  // troupe de reprise) — pas une bande de faille tirée à part.
  if (p.army) {
    const raid = char.row?.base?.raid;
    const spec = fieldArmySpec(p);
    const pt =
      p.army.kind === 'retake'
        ? char.row?.expedition_map?.pois.find((q) => q.id === p.army!.targetId)
        : null;
    return {
      faction: p.army.faction,
      size:
        p.army.kind === 'siege' && raid?.id === p.army.targetId
          ? raid.groups.reduce((s, g) => s + g.count, 0)
          : spec
            ? campBodyCount(spec)
            : 0,
      gone: p.expiresAt - now.value,
      utile: true,
      army: p.army.kind,
      target: pt?.control ? CONTROL_LABEL[pt.control.kind] : 'ta base',
    };
  }
  const army = warbandArmy(p, progress.global.value.level);
  // 🐫 Un convoi de l'île 4 : ce qu'on évite, c'est le renfort de la FORTERESSE.
  if (p.convoy)
    return {
      faction: army.faction,
      size: army.groups.reduce((s, g) => s + g.count, 0),
      gone: p.expiresAt - now.value,
      utile: true,
      convoy: true,
    };
  return {
    faction: army.faction,
    size: army.groups.reduce((s, g) => s + g.count, 0),
    gone: p.expiresAt - now.value,
    // ⚠️ L'interception ne lève le renfort QUE tant que le marquage n'a pas été consommé
    // par le tirage de l'armée : une fois détectée, elle garde la force annoncée.
    utile: !!char.row?.base?.overflow,
  };
});
/** 🏰 L'état VIVANT du point de contrôle sélectionné (la sélection garde un instantané). */
/** 🕊️ L'île active est pacifiée : plus aucune reprise ni raid. */
const mapPacified = computed(() => islandPacified(char.row?.expedition_map));
const liveControl = computed(() => {
  const id = selected.value?.id;
  return id ? (char.row?.expedition_map?.pois.find((p) => p.id === id)?.control ?? null) : null;
});
/** 🛡️⚔️ Un lieu ENNEMI où des miliciens peuvent marcher à l'avance, et ceux déjà en route. */
const enemyMilitia = computed(() => {
  const c = liveControl.value;
  if (!c || c.owner === 'player' || !militiaMayHead(c)) return null;
  const coming = (c.reinforcing ?? []).filter((r) => isMilitiaId(r.id) && r.at > now.value);
  const reserved = char.reservedIds;
  return {
    enRoute: coming.length,
    inMs: coming.length ? Math.min(...coming.map((r) => r.at)) - now.value : 0,
    // 🛡️ De la base, OU de la garnison d'un autre lieu tenu (`transferSourcesFor`, la règle
    // du store) — signalé : seuls ceux de la base pouvaient partir.
    canSend:
      milHome.value > 0 ||
      (!!livePoi.value &&
        transferSourcesFor(char.row?.expedition_map, livePoi.value.id).some((s) =>
          s.ids.some((id) => !reserved.has(id)),
        )),
  };
});
/** 🏅 Le cran du point sélectionné (ancienneté) — ou, pour la citadelle, son palier et sa
 *  trêve : titre et détail, à la minute. */
const tierLine = computed(() =>
  selected.value && isIslandTargetId(selected.value.id)
    ? islandTargetLabel(char.row?.expedition_map, selected.value.id)
    : liveControl.value?.kind === 'citadel'
      ? citadelLabel(
          char.row?.expedition_map,
          selected.value!.id,
          coarseNow.value,
          progress.activeDaysInLast(7),
        )
      : controlTierLabel(liveControl.value ?? undefined, coarseNow.value),
);
/** 🏅 Les crans des points de la carte, en CHAÎNE « id:cran » (le calque ne se redessine que si
 *  un cran change). Seuls les crans > 0 sont dessinés. */
const tierKey = computed(() =>
  (char.row?.expedition_map?.pois ?? [])
    .filter((p) => p.control)
    .map(
      (p) =>
        `${p.id}:${p.control!.kind === 'citadel' ? citadelPalier(p.control, coarseNow.value) : controlTier(p.control, coarseNow.value)}`,
    )
    .filter((s) => !s.endsWith(':0'))
    .join('|'),
);
/** ⚫ La garnison de chaque point tenu, en points sous le fort (`garrisonDotRows`, deux rangées), « id:haut/bas »
 *  joints par « | » — une chaîne, pour ne re-dessiner les lieux que si elle change. Lue sur
 *  la MÊME liste que « Places fortes » : les deux ne peuvent pas se contredire. */
const garrisonKey = computed(() =>
  ctlRoster.value
    .map((r) => `${r.poi.id}:${garrisonDotRows(r).join('/')}`)
    .filter((s) => !s.endsWith(':/'))
    .join('|'),
);
/** 🌫️ La citadelle du secteur du point sélectionné est encore cachée : elle l'attaque quand
 *  même, 2× moins souvent. */
const ctlHidden = computed(() => {
  const c = liveControl.value;
  const pois = char.row?.expedition_map?.pois;
  const map = char.row?.expedition_map;
  return !!c && !!pois && !!map && c.kind !== 'citadel' && attackerHidden(map, c.kind);
});
const livePoi = computed(() =>
  selected.value
    ? (char.row?.expedition_map?.pois.find((p) => p.id === selected.value!.id) ?? null)
    : null,
);
/** 🕊️ La trêve du lieu sélectionné (`graceInfo`) : ce qu'il reste à faire avant qu'on puisse
 *  le reprendre, en mots. `null` hors trêve. */
const liveGrace = computed(() => {
  const map = char.row?.expedition_map;
  const g = map ? graceInfo(livePoi.value?.control, map, coarseNow.value) : null;
  if (!g) return null;
  const parts: string[] = [];
  if (g.departuresLeft > 0)
    parts.push(`encore ${g.departuresLeft} départ${g.departuresLeft > 1 ? 's' : ''} sur la carte`);
  if (g.militiaComing) parts.push('l’arrivée de tes miliciens en route');
  const end = new Date(g.until).toLocaleString('fr-FR', {
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${parts.join(' et ')} · au plus tard ${end}`;
});
/** 🕊️⚔️ L'attaque retenue par la trêve du lieu sélectionné (`graceHeldLabel`), '' sinon. */
const liveGraceHeld = computed(() => graceHeldLabel(livePoi.value?.control));
/** 🏰 Qui occupe le point : la garnison (arrivée), puis les renforts en route. */
const controlMembers = computed(() => {
  const c = liveControl.value;
  if (!c) return [];
  const byId = new Map(char.advList.map((a) => [a.id, a]));
  const rows = [
    ...c.garrison.map((id) => ({ id, arriveIn: 0 })),
    ...(c.reinforcing ?? []).map((r) => ({ id: r.id, arriveIn: Math.max(0, r.at - now.value) })),
  ];
  return rows.flatMap((r) => {
    const adv = byId.get(r.id);
    return adv ? [{ adv, arriveIn: r.arriveIn }] : [];
  });
});
/** 🛡️ Les miliciens du point : postés, puis en route (ils ne sont pas des champions, donc
 *  absents de `controlMembers`). */
const controlMilitia = computed(() => {
  const c = liveControl.value;
  if (!c) return [];
  return [
    ...militiaIn(c.garrison).map((id) => ({ id, arriveIn: 0 })),
    ...(c.reinforcing ?? [])
      .filter((r) => isMilitiaId(r.id))
      .map((r) => ({ id: r.id, arriveIn: Math.max(0, r.at - now.value) })),
  ];
});
/** 🔙 Les membres du point encore EN ROUTE : les « ramener », c'est les faire rebrousser chemin. */
const ctlMoving = computed(
  () =>
    new Set(
      [
        ...controlMembers.value.map((m) => ({ id: m.adv.id, arriveIn: m.arriveIn })),
        ...controlMilitia.value,
      ]
        .filter((m) => m.arriveIn > 0)
        .map((m) => m.id),
    ),
);
/** Le bouton dit ce qu'il fera : ceux en route font DEMI-TOUR, les autres sont ramenés. */
const recallSelLabel = computed(() => {
  const moving = ctlMoving.value;
  const n = ctlRecallSel.value.length;
  const t = ctlRecallSel.value.filter((x) => moving.has(x)).length;
  if (t === n) return `🔙 Demi-tour : ${n} renfort${n > 1 ? 's' : ''}`;
  return `↩️ Ramener ${n} membre${n > 1 ? 's' : ''}${t ? ` (dont ${t} en demi-tour)` : ''}`;
});
/** ⚔️🏰 Les champions partis en SORTIE depuis ce point, qui y reviennent : leur place leur est
 *  gardée (`away`). `backIn` = leur retour sur le point (leur `busyUntil`, que le voyage tient
 *  à jour s'il est raccourci). */
const controlAway = computed(() => {
  const c = liveControl.value;
  if (!c?.away?.length) return [];
  const byId = new Map(char.advList.map((a) => [a.id, a]));
  return c.away.flatMap((id) => {
    const adv = byId.get(id);
    return adv ? [{ adv, backIn: Math.max(0, (adv.busyUntil ?? 0) - now.value) }] : [];
  });
});
const controlCount = computed(
  () => controlMembers.value.length + controlAway.value.length + controlMilitia.value.length,
);
const controlFree = computed(() => controlFreeSeats(liveControl.value));
/** ➕ Les cases vides : places de champion d'un côté, places de milice de l'autre (deux
 *  réserves séparées depuis le 2026-10-08). */
/** 🏰 La forteresse prise : garnison sans limite. */
const unlimitedGarrison = computed(
  () => !!liveControl.value && !Number.isFinite(seatsOf(liveControl.value.kind)),
);
type GarrisonSlot = { i: number; kind: 'champ' | 'mil' | 'any'; label: string };
const garrisonSlots = computed<GarrisonSlot[]>(() => {
  if (unlimitedGarrison.value) return [{ i: 0, kind: 'any', label: 'Place libre · sans limite' }];
  const champ = controlFree.value;
  const mil = militiaFreeSeats(liveControl.value);
  const slots: GarrisonSlot[] = [];
  for (let k = 0; k < champ; k++)
    slots.push({ i: slots.length, kind: 'champ', label: 'Place de champion' });
  for (let k = 0; k < mil; k++)
    slots.push({ i: slots.length, kind: 'mil', label: 'Place de milicien' });
  return slots;
});
/** ⚔️ Les cases vides du bloc des TITULAIRES (places de champion, sans limite). */
const champSlots = computed(() => garrisonSlots.value.filter((s) => s.kind !== 'mil'));
/** 🛡️ Les cases vides du bloc de la MILICE : celles qu'un milicien seul peut prendre. */
const milSlots = computed(() => garrisonSlots.value.filter((s) => s.kind === 'mil'));
/** 🏰 LA FRISE DES TITULAIRES : héros, champions présents / en route / en sortie, places
 *  réservées et libres (`garrisonStrip` range, les places viennent de `garrisonSlots`). */
const advById = computed(() => new Map(char.advList.map((a) => [a.id, a])));
const champStrip = computed(() => {
  const c = liveControl.value;
  if (!c) return [];
  const hero =
    c.hero || c.heroComing || c.heroAway
      ? {
          state: c.heroComing
            ? ('coming' as const)
            : c.heroAway
              ? ('away' as const)
              : ('here' as const),
          inMs: c.heroComing ? c.heroComing.at - now.value : 0,
        }
      : null;
  const members: StripMember[] = [
    ...controlMembers.value.map((m) => ({
      id: m.adv.id,
      state: m.arriveIn > 0 ? ('coming' as const) : ('here' as const),
      inMs: m.arriveIn,
      reserved: ctlReservedLabel.value.get(m.adv.id) ?? null,
      loss: occupantLoss.value[m.adv.id]?.loss ?? null,
    })),
    ...controlAway.value.map((m) => ({ id: m.adv.id, state: 'away' as const, inMs: m.backIn })),
  ];
  return garrisonStrip({
    hero,
    members,
    free: champSlots.value.filter((s) => s.kind === 'champ').length,
    unlimited: unlimitedGarrison.value,
    selected: ctlRecallSel.value,
  });
});
const champStripTitle = computed(() => {
  const c = liveControl.value;
  if (!c) return '';
  const n = controlMembers.value.length + controlAway.value.length + heroSeatsIn(c);
  return unlimitedGarrison.value
    ? `⚔️ Titulaires · ${n} · sans limite`
    : `⚔️ Titulaires · ${n}/${seatsOf(c.kind)}`;
});
/** 🛡️ LA FRISE DE LA MILICE : un milicien par case (ils sont anonymes, mais chacun se ramène). */
const milStrip = computed(() =>
  garrisonStrip({
    members: controlMilitia.value.map((m) => ({
      id: m.id,
      state: m.arriveIn > 0 ? ('coming' as const) : ('here' as const),
      inMs: m.arriveIn,
      reserved: ctlReservedLabel.value.get(m.id) ?? null,
    })),
    free: milSlots.value.length,
    selected: ctlRecallSel.value,
  }),
);
const milStripNote = computed<{ text: string | null; tone: 'warn' | 'dim' | null }>(() => {
  if (!controlMilitia.value.length)
    return defenseNow.value?.count
      ? { text: null, tone: null }
      : {
          text: '⚠️ personne pour le défendre : le lieu tombera à la prochaine attaque',
          tone: 'warn',
        };
  const l = militiaLoss.value;
  if (l) return { text: `🎯 −${l.loss} % sans eux`, tone: 'dim' };
  return { text: null, tone: null };
});
/** 🧝 Envoyer le héros en garnison ici : la raison d'un refus (la MÊME que le store,
 *  `heroPostBlocker`), sinon la durée du trajet. `null` : rien à proposer (pas un point tenu,
 *  ou un lieu sans 2 places). */
function heroOfferFor(p: Poi | null | undefined): { why: string | null; min: number } | null {
  const c = p?.control;
  if (!p || !c || c.owner !== 'player') return null;
  const block = heroPostBlocker(c);
  if (block === 'noSeat' || block === 'here' || block === 'notHeld') return null;
  const legOf = (q: Poi) =>
    partyLegMin(q, [], {
      hero: true,
      travelMult: travelMult.value,
      gearSpeed: 0,
    });
  const post = heroPostOf(char.row?.expedition_map);
  const min = post ? legFromSpot(p, post, legOf) : legOf(p);
  const why = block
    ? HERO_POST_BLOCK_LABEL[block]
    : heroHealIn.value > 0
      ? 'le héros est à l’infirmerie'
      : char.heroEngaged
        ? 'le héros est déjà en route ailleurs'
        : null;
  return { why, min };
}
const heroPostOffer = computed(() => heroOfferFor(livePoi.value));
/** 🦸 Le héros dans le renfort rapide (case libre) : le même calcul que la fiche. */
const quickHeroOffer = computed(() => heroOfferFor(quickPoi.value));
/** 🦸 Le héros part tenir `id` : son instantané de combat part avec lui. Rend la raison d'un
 *  refus, `null` s'il est parti (le store vérifie tout). */
function heroToPost(uid: string, id: string): Promise<string | null> {
  return char.sendHeroToPost(uid, id, Date.now(), {
    name: char.row?.pseudo ?? 'Toi',
    level: heroLevel.value,
    combatant: fighter.value,
  });
}
async function sendHeroTo(id: string | undefined) {
  const uid = auth.user?.id;
  if (!uid || !id || ctlBusy.value) return;
  ctlBusy.value = true;
  try {
    const why = await heroToPost(uid, id);
    if (why) $q.notify({ type: 'warning', message: `Le héros ne part pas : ${why}.` });
    if (!why && quickId.value === id) quickId.value = null;
  } finally {
    ctlBusy.value = false;
  }
}
const sendHeroHere = () => sendHeroTo(livePoi.value?.id);
/** 🏰 Rappelle le héros posté (ou en route) : il rentre à la base, à son pas. */
async function recallHero() {
  const uid = auth.user?.id;
  if (!uid || ctlBusy.value) return;
  ctlBusy.value = true;
  try {
    await char.recallHeroFromPost(uid, Date.now());
  } finally {
    ctlBusy.value = false;
  }
}
/** ➕ Toucher une case vide ouvre le renfort direct (`QuickReinforceSheet`), le même que la
 *  liste des places fortes : champions et miliciens de la base, et membres des AUTRES points
 *  tenus (demandé : « comme partout ailleurs, pas seulement la base »). */
function openQuick() {
  if (livePoi.value) quickId.value = livePoi.value.id;
}
/** La sélection de la fiche : qui ramener. */
const ctlRecallSel = ref<string[]>([]);
/** ⚡ Les boosts de vitesse en stock (la fenêtre « trop tard » les rappelle). */
const boostStock = computed(() =>
  BOOST_IDS.reduce((n, id) => n + (char.row?.supplies?.[id] ?? 0), 0),
);
/** 🛡️ Les miliciens à la base (le renfort direct les propose). */
const milHome = computed(() => char.row?.base?.militia?.home ?? 0);
const militiaBuilt = computed(() => buildingLevel(char.row?.buildings ?? [], 'barracks') > 0);
watch(
  () => selected.value?.id,
  () => {
    ctlRecallSel.value = [];
  },
);
/** ⚔️ Les membres du lieu attendus par une attaque combinée qui part d'ici (signalé : rien ne
 *  le disait) : leur tuile le dit, et on ne peut plus les choisir (on annule l'attaque d'abord). */
const ctlReservedLabel = computed(() => {
  const out = new Map<string, string>();
  for (const w of ctlAttackWaits.value)
    for (const id of w.ids) out.set(id, `⚔️ part à ${w.departAt}`);
  return out;
});
/** ⚔️⏳ Les groupes d'attaque combinée qui attendent de partir de CE lieu fixe. */
const ctlAttackWaits = computed(() => {
  const here = livePoi.value?.id;
  if (!here) return [];
  return waitingFrom(char.attackList, here).map((w) => ({
    key: w.attackId,
    ids: w.members,
    count: w.members.length,
    target: poiLabel(w.poi),
    departIn: formatDuration(Math.max(0, w.departAt - now.value)),
    departAt: new Date(w.departAt).toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    }),
  }));
});
function toggleRecall(id: string) {
  if (ctlReservedLabel.value.has(id)) return;
  const s = ctlRecallSel.value;
  ctlRecallSel.value = s.includes(id) ? s.filter((x) => x !== id) : [...s, id];
}
/** 🛡️ La tenue d'un point tenu À L'HEURE DE L'ATTAQUE, avec d'éventuels renforts `extra`
 *  (arrivée en ms) — `defendersAtAttack` puis `controlDefenseHold`, la règle de la bataille.
 *  ⚔️ Dès que l'armée de reprise est VISIBLE sur la carte, on juge contre ELLE (son rang, sa
 *  troupe, ce que les sorties en ont abattu — `controlAttackHold`, la bataille du store) ;
 *  avant, contre l'ennemi le plus fort possible (`controlDefenseHold`, un plancher).
 *  ⚠️ Sur l'horloge GROSSIÈRE : une simulation par appel, pas une par seconde. */
function defenseArgs(p: Poi | null, extra: { id: string; at: number }[] = []) {
  const c = p?.control;
  if (!p || !c || c.owner !== 'player') return null;
  const at = knownAttackAt(p, coarseNow.value);
  // ⚔️🏰 Les champions de la garnison partis en SORTIE qui rentrent avant l'attaque la
  // défendent (`sortieReturnsTo`, la règle de `rejoinHome`) ; après, ils comptent « en retard ».
  const voyages = [...char.partyList, ...(active.value ? [active.value] : [])];
  const back = sortieReturnsTo(p, voyages, char.advList);
  // 🧝 Le héros posté (ou en route, arrivé à temps) défend aussi : la règle de la bataille.
  const { present, late, hero, heroLate } = defendersAtAttack(c, at, [...back, ...extra]);
  const map = char.row?.expedition_map;
  const vsArmy =
    !!map && pois.value.some((q) => q.army?.kind === 'retake' && q.army.targetId === p.id);
  // 🧱🏹 L'enceinte de la base renforce toutes les garnisons (la règle de la bataille).
  const fort = char.fortifyFor(heroLevel.value);
  // 🪵 Les palissades à l'heure de l'attaque si on la connaît, sinon celles d'aujourd'hui.
  const wardAt = at ?? coarseNow.value;
  return { p, c, map, present, late, hero, heroLate, vsArmy, fort, wardAt };
}
function defenseOf(p: Poi | null, extra: { id: string; at: number }[] = []) {
  const a = defenseArgs(p, extra);
  if (!a) return null;
  const { map, present, late, hero, heroLate, vsArmy, fort } = a;
  const hold = vsArmy
    ? controlAttackHold(
        map!,
        a.p,
        present,
        char.advList,
        roadCtx.value,
        heroLevel.value,
        fort,
        hero,
      )
    : controlDefenseHold(
        a.p,
        present,
        char.advList,
        roadCtx.value,
        heroLevel.value,
        fort,
        hero,
        a.wardAt,
      );
  return {
    pct: Math.round(hold * 100),
    count: defenderCount(present, !!hero),
    late: defenderCount(late, !!heroLate),
    vsArmy,
  };
}
/** 🔮 Le pronostic ENTIER de la défense du lieu (`defenseForecast`) : la bataille est calculée UNE
 *  fois (renfort ennemi, armée, 96 combats) et `defenseNow` comme les pastilles la lisent — son
 *  `hold` est EXACTEMENT celui de `controlAttackHold` / `controlDefenseHold` (testé). Sur
 *  l'horloge grossière, comme `defenseOf`. */
const defenseFc = computed(() => {
  const a = defenseArgs(livePoi.value);
  if (!a) return null;
  return {
    a,
    fc: defenseForecast(
      a.map ?? { seed: 0 },
      a.p,
      a.present,
      char.advList,
      roadCtx.value,
      heroLevel.value,
      a.fort,
      a.hero,
      a.vsArmy,
      a.wardAt,
    ),
  };
});
const defenseNow = computed(() => {
  const d = defenseFc.value;
  if (!d) return null;
  const { a, fc } = d;
  return {
    pct: Math.round(fc.hold * 100),
    count: defenderCount(a.present, !!a.hero),
    late: defenderCount(a.late, !!a.heroLate),
    vsArmy: a.vsArmy,
  };
});
const defenseFcView = computed<ForecastView | null>(() =>
  defenseFc.value && defenseFc.value.a.present.length
    ? defenseView(defenseFc.value.fc, wearsDown(defenseFc.value.a.c))
    : null,
);
/** 🩸 La pastille d'un lieu ENNEMI dont la troupe est usée (`wearLabel`). */
const wornView = computed<ForecastView | null>(() => {
  const chip = wornChip((livePoi.value ?? selected.value)?.control);
  return chip ? { head: [chip], rows: [] } : null;
});
/** 🛡️ La tenue d'un point si `remove` n'y étaient plus et `extra` arrivaient — la règle de
 *  `defenseOf`, sur une garnison retouchée (ce que fera l'échange). */
function holdAfter(p: Poi, remove: readonly string[], extra: { id: string; at: number }[]) {
  const c = p.control!;
  const gone = new Set(remove);
  const c2 = {
    ...c,
    garrison: c.garrison.filter((x) => !gone.has(x)),
    reinforcing: (c.reinforcing ?? []).filter((r) => !gone.has(r.id)),
  };
  return defenseOf({ ...p, control: c2 }, extra)?.pct ?? 0;
}
/** 🛡️ CE QUE CHAQUE OCCUPANT APPORTE (demandé) : la tenue sans lui. Sur les membres ARRIVÉS
 *  (les seuls qu'on peut échanger). Rend la perte en points et la tenue sans lui. */
const occupantLoss = computed<Record<string, { loss: number; without: number }>>(() => {
  const p = livePoi.value;
  const base = defenseNow.value?.pct;
  if (!p?.control || p.control.owner !== 'player' || base === undefined) return {};
  const out: Record<string, { loss: number; without: number }> = {};
  for (const id of p.control.garrison) {
    const without = holdAfter(p, [id], []);
    out[id] = { loss: base - without, without };
  }
  return out;
});
/** 🛡️ CE QUE LA MILICE APPORTE, POUR LE GROUPE ENTIER (demandé) : la tenue sans aucun des
 *  miliciens arrivés. `null` sans milicien arrivé. */
const militiaLoss = computed(() => {
  const p = livePoi.value;
  const base = defenseNow.value?.pct;
  const ids = militiaIn(p?.control?.garrison ?? []);
  if (!p?.control || p.control.owner !== 'player' || base === undefined || !ids.length) return null;
  const without = holdAfter(p, ids, []);
  return { loss: base - without, without };
});
/** Le trajet (minutes) d'un membre depuis la ville vers `p` — champion au pas de son équipe,
 *  milicien au pas d'une équipe sans rôle (la règle du store). */
function legOfMember(adv: Adventurer | null | undefined) {
  return (p: Poi) =>
    adv
      ? partyLegMin(p, [adv], {
          hero: false,
          travelMult: travelMult.value,
          gearSpeed: advGearRoles([adv], char.advGearStock).speed,
        })
      : caravanLegMin(p, [], 0, travelMult.value);
}
/** ⇄ Le membre à remplacer : UN seul coché, arrivé sur le point. */
const swapOut = computed(() => {
  const p = livePoi.value;
  const sel = ctlRecallSel.value;
  if (!p?.control || sel.length !== 1 || !p.control.garrison.includes(sel[0]!)) return null;
  const id = sel[0]!;
  const adv = isMilitiaId(id) ? null : (char.advList.find((a) => a.id === id) ?? null);
  return { id, adv, name: adv ? adv.name : MILITIA_NAME, loss: occupantLoss.value[id] ?? null };
});
/**
 * ⇄ LES REMPLAÇANTS (demandé) : champions et miliciens de la base, membres des autres points
 * tenus. Chacun avec la tenue du point APRÈS l'échange, son trajet, et — venant d'un autre
 * point — ce que ce point-là deviendra. Grisés avec la raison (`swapBlocker`, la règle du
 * store) ; triés par tenue obtenue.
 */
const swapCandidates = computed(() => {
  const p = livePoi.value;
  const out = swapOut.value;
  const map = char.row?.expedition_map;
  if (!p || !out || !map) return [];
  const t = coarseNow.value;
  const now0 = defenseNow.value?.pct ?? 0;
  type Row = {
    key: string;
    inId: string;
    fromId: string | null;
    adv: Adventurer | null;
    name: string;
    where: string;
    min: number;
    pct: number;
    delta: number;
    other: { label: string; before: number; after: number } | null;
    why: string | null;
  };
  const rows: Row[] = [];
  const outLeg = legOfMember(out.adv);
  const push = (r: Omit<Row, 'pct' | 'delta'>, arriveId: string) => {
    const pct = r.why ? now0 : holdAfter(p, [out.id], [{ id: arriveId, at: t + r.min * 60_000 }]);
    rows.push({ ...r, pct, delta: pct - now0 });
  };
  // 🏠 La base : champions disponibles, puis un milicien de la Caserne.
  for (const a of freeSorted.value) {
    const why = swapBlocker(map, p.id, out.id, a.id, null);
    push(
      {
        key: a.id,
        inId: a.id,
        fromId: null,
        adv: a,
        name: a.name,
        where: 'base',
        min: legOfMember(a)(p),
        other: null,
        why: why ? SWAP_BLOCK_LABEL[why] : null,
      },
      a.id,
    );
  }
  if (milHome.value > 0) {
    const why = swapBlocker(map, p.id, out.id, SWAP_MILITIA_FROM_BASE, null);
    push(
      {
        key: 'mil-base',
        inId: SWAP_MILITIA_FROM_BASE,
        fromId: null,
        adv: null,
        name: MILITIA_NAME,
        where: 'base',
        min: legOfMember(null)(p),
        other: null,
        why: why ? SWAP_BLOCK_LABEL[why] : null,
      },
      `${MILITIA_PREFIX}new0`,
    );
  }
  // 🏰 Les autres points tenus : chaque membre arrivé.
  const byId = new Map(char.advList.map((a) => [a.id, a]));
  // ⚔️ Ceux qu'une attaque combinée attend ne remplacent personne.
  const reserved = char.reservedIds;
  for (const q of map.pois) {
    if (q.id === p.id || q.control?.owner !== 'player') continue;
    const label = poiLabel(q);
    const before = defenseOf(q)?.pct ?? 0;
    for (const id of q.control.garrison) {
      if (reserved.has(id)) continue;
      const adv = isMilitiaId(id) ? null : (byId.get(id) ?? null);
      if (!isMilitiaId(id) && !adv) continue;
      const why = swapBlocker(map, p.id, out.id, id, q.id);
      const min = legFromSpot(p, q, legOfMember(adv));
      const back = legFromSpot(q, p, outLeg);
      push(
        {
          key: `${q.id}:${id}`,
          inId: id,
          fromId: q.id,
          adv,
          name: adv ? adv.name : MILITIA_NAME,
          where: `${poiEmo(q)} ${label}`,
          min,
          other: why
            ? null
            : { label, before, after: holdAfter(q, [id], [{ id: out.id, at: t + back * 60_000 }]) },
          why: why ? SWAP_BLOCK_LABEL[why] : null,
        },
        id,
      );
    }
  }
  return rows.sort((a, b) => Number(!!a.why) - Number(!!b.why) || b.pct - a.pct);
});
/** ⇄ Les remplaçants rangés par lieu de départ (`groupSwapRows`). */
const swapGroups = computed(() => groupSwapRows(swapCandidates.value));
const swapAvail = computed(() => swapCandidates.value.filter((r) => !r.why).length);
/** Le bloc « Remplacer » est replié : il se rouvre fermé à chaque membre choisi. */
const swapOpen = ref(false);
watch(
  () => swapOut.value?.id,
  () => {
    swapOpen.value = false;
  },
);
async function swapCtl(r: { inId: string; fromId: string | null; name: string; min: number }) {
  const uid = auth.user?.id;
  const p = livePoi.value;
  const out = swapOut.value;
  if (!uid || !p || !out || ctlBusy.value) return;
  ctlBusy.value = true;
  try {
    const why = await char.swapControlMember(
      uid,
      p.id,
      out.id,
      r.inId,
      r.fromId,
      Date.now(),
      heroLevel.value,
    );
    if (why) $q.notify({ type: 'warning', message: `Échange impossible : ${why}` });
    else ctlRecallSel.value = [];
  } finally {
    ctlBusy.value = false;
  }
}
/** ⇄ Les autres points TENUS vers lesquels transférer la sélection : le trajet (la règle du
 *  store — `legFromSpot`, champions à leur pas, miliciens au pas d'une équipe sans rôle, le
 *  plus lent des deux) et la raison d'un refus (`transferBlocker`). */
const transferTargets = computed(() => {
  const map = char.row?.expedition_map;
  const from = livePoi.value;
  const ids = ctlRecallSel.value;
  if (!map || !from || !ids.length || from.control?.owner !== 'player') return [];
  const champs = char.advList.filter((a) => ids.includes(a.id));
  const hasMil = ids.some((id) => isMilitiaId(id));
  const milCount = ids.filter((id) => isMilitiaId(id)).length;
  return (
    map.pois
      // 🛡️⚔️ Des miliciens seuls partent aussi vers un lieu ENNEMI (à l'avance d'une attaque).
      .filter(
        (p) =>
          p.id !== from.id &&
          (p.control?.owner === 'player' || (!champs.length && militiaMayHead(p.control))),
      )
      .map((p) => {
        const why = transferBlocker(map, from.id, p.id, ids);
        const champMin = champs.length
          ? legFromSpot(p, from, (q) =>
              partyLegMin(q, champs, {
                hero: false,
                travelMult: travelMult.value,
                gearSpeed: advGearRoles(champs, char.advGearStock).speed,
              }),
            )
          : 0;
        const milMin = hasMil
          ? legFromSpot(p, from, (q) => caravanLegMin(q, [], 0, travelMult.value))
          : 0;
        return {
          id: p.id,
          emo: poiEmo(p),
          label: poiLabel(p),
          enemy: p.control!.owner !== 'player',
          free: garrisonFreeSeats(p.control),
          // Les miliciens sans place aujourd'hui (une fois servis les champions de la sélection).
          over: Math.max(
            0,
            milCount -
              Math.max(
                0,
                Math.min(
                  militiaFreeSeats(p.control),
                  garrisonFreeSeats(p.control) - (ids.length - milCount),
                ),
              ),
          ),
          min: Math.max(champMin, milMin),
          why: why ? TRANSFER_BLOCK_LABEL[why] : null,
        };
      })
  );
});
async function transferCtl(toId: string) {
  const uid = auth.user?.id;
  const from = livePoi.value;
  const ids = ctlRecallSel.value;
  const t = transferTargets.value.find((x) => x.id === toId);
  if (!uid || !from || !ids.length || !t || ctlBusy.value) return;
  ctlBusy.value = true;
  try {
    const why = await char.transferControlGarrison(
      uid,
      from.id,
      toId,
      ids,
      Date.now(),
      heroLevel.value,
    );
    if (why) $q.notify({ type: 'warning', message: `Transfert impossible : ${why}` });
    else ctlRecallSel.value = [];
  } finally {
    ctlBusy.value = false;
  }
}
/** 💎 Le lapidaire : une tuile par compétence verte, avec son niveau gardé (`forgeDone`) ;
 *  celle en cours lit `forgeState` (même réserve que la récolte). */
const forgeTiles = computed(() => {
  const c = liveControl.value;
  const p = livePoi.value;
  if (c?.kind !== 'lapidary' || !p) return [];
  const f = forgeState(p, now.value, heroLevel.value);
  return FORGE_SKILLS.map((id) => {
    const on = f.skill === id;
    const done = on ? f.pct : (c.forgeDone?.[id] ?? 0) % 1;
    return {
      id,
      on,
      emoji: SKILLS[id].emoji,
      name: SKILLS[id].name,
      level: Math.floor(done * 5 + 1e-9),
    };
  });
});
/** 💎 De la production attend qu'on choisisse une compétence. */
const forgePending = computed(() => {
  const p = livePoi.value;
  if (p?.control?.kind !== 'lapidary') return false;
  return forgeState(p, now.value, heroLevel.value).pending > 1e-6;
});
async function chooseForge(skill: SkillId) {
  const uid = auth.user?.id;
  const p = livePoi.value;
  if (!uid || !p || ctlBusy.value) return;
  ctlBusy.value = true;
  try {
    await char.chooseForgeSkill(uid, p.id, skill, Date.now(), heroLevel.value);
  } finally {
    ctlBusy.value = false;
  }
}
async function chooseCarto(t: CartoType) {
  const uid = auth.user?.id;
  const p = livePoi.value;
  if (!uid || !p || ctlBusy.value) return;
  ctlBusy.value = true;
  try {
    await char.chooseCartoFavor(uid, p.id, t);
  } finally {
    ctlBusy.value = false;
  }
}
async function releaseCtl() {
  const uid = auth.user?.id;
  const p = livePoi.value;
  const ids = ctlRecallSel.value;
  if (!uid || !p || !ids.length || ctlBusy.value) return;
  // 🔙 Ceux encore EN ROUTE font demi-tour (le store les fait rebrousser chemin, en autant de
  // temps qu'ils ont marché). « Tout rappeler » seulement si la sélection couvre TOUT le monde
  // (sur place, en route, en sortie, et le héros posté, qui ne se coche pas ici).
  const moving = ctlMoving.value;
  const turning = ids.filter((x) => moving.has(x));
  const onPoint = ids.filter((x) => !moving.has(x));
  const heroHere = liveControl.value?.hero || liveControl.value?.heroComing ? 1 : 0;
  const wholeGarrison = recallIsWhole(
    { onPoint: onPoint.length, turning: turning.length },
    {
      total: controlCount.value + heroHere,
      away: controlAway.value.length + (liveControl.value?.heroAway ? 1 : 0),
    },
  );
  ctlBusy.value = true;
  try {
    if (turning.length)
      await char.releaseControlChampions(uid, p.id, turning, Date.now(), heroLevel.value);
    if (onPoint.length && !wholeGarrison)
      await char.releaseControlChampions(uid, p.id, onPoint, Date.now(), heroLevel.value);
    ctlRecallSel.value = [];
  } finally {
    ctlBusy.value = false;
  }
  if (wholeGarrison) await recallCtl();
}
/** 🧺 La tuile de production du point tenu (`controlYieldCard`, la lib). */
const yieldCard = computed(() =>
  livePoi.value ? controlYieldCard(livePoi.value, now.value, heroLevel.value) : null,
);
/** 🎯 Le plafond du camp, dit AVANT qu'on s'étonne que personne ne monte plus. */
const controlNote = computed(() => {
  if (liveControl.value?.kind === 'scriptorium')
    return 'Il recopie des runes multicolores : leur couleur se tire à l’ouverture, au Panthéon. Le copiste n’apprend rien.';
  if (liveControl.value?.kind === 'lab')
    return '1 rune multicolore tous les 4 jours au complet, à partir du violet : jamais verte ni bleue à l’ouverture. Deux fois moins vite que l’autel des runes. L’alchimiste n’apprend rien.';
  if (liveControl.value?.kind === 'hospice')
    return 'Il ne produit rien : tenu, les champions blessés sur l’île guérissent plus vite — deux fois plus vite au complet. Le héros n’est pas concerné.';
  if (liveControl.value?.kind !== 'training') return '';
  const cap = trainingCapLevel(heroLevel.value);
  if (!cap)
    return '⚠️ Ton héros est Bronze : le camp n’entraîne que sous ton rang — monte d’abord.';
  const r = characterRank(cap);
  return `Plafond : ${r.emoji} ${r.name} ★5 (le rang juste sous le tien). Leurs pièces portées apprennent deux fois plus vite, même quand le champion a atteint le plafond (jusqu’au ★5 de leur rang et au niveau de leur porteur). L’XP leur arrive directement, sans rien à récolter ; un rapport te prévient quand l’un d’eux (ou une de ses pièces) est prêt pour l’ascension.`;
});

const ctlBusy = ref(false);
/** 🧺 L'animation de récolte d'une place forte. Une rune dit où la poser : c'est le seul
 *  moment où on la voit. */
function celebrateHarvest(p: Poi, got: { mana?: number; supplies: SupplyStock; runes: number }) {
  const kind = p.control?.kind;
  const where = kind ? CONTROL_LABEL[kind] : 'Place forte';
  // ⛲ Le mana a son bandeau discret (il ne se pose pas dans le panier des consommables).
  if (got.mana)
    gameFx.celebrate({
      kind: 'generic',
      emoji: '💠',
      title: `+${got.mana} pierres de mana`,
      subtitle: where,
      quiet: true,
    });
  gameFx.celebrateHarvest(
    got.supplies,
    got.runes,
    got.runes ? `${where} · runes à ouvrir au Panthéon` : where,
  );
}
/** 🏠 Ce que dit le rappel complet : QUI rentre (héros, champions, miliciens — tous à pied) et
 *  ce que devient CE lieu (il disait toujours « la mine », signalé par la revue du 2026-10-08). */
function recallAllMessage(p: Poi): string {
  const c = p.control!;
  const champs = c.garrison.filter((id) => !isMilitiaId(id)).length;
  const mil = c.garrison.length - champs;
  const who = [
    c.hero || c.heroComing ? 'ton héros' : '',
    champs ? `${champs} champion${champs > 1 ? 's' : ''}` : '',
    mil ? `${mil} milicien${mil > 1 ? 's' : ''}` : '',
  ].filter(Boolean);
  const list =
    who.length > 1 ? `${who.slice(0, -1).join(', ')} et ${who.at(-1)}` : (who[0] ?? 'Personne');
  const head = list.charAt(0).toUpperCase() + list.slice(1);
  return `${head} ${who.length > 1 || champs > 1 || mil > 1 ? 'rentrent' : 'rentre'} à pied à la base. ${poiLabel(p)} reste à toi${islandPacified(char.row?.expedition_map) ? ' : l’île est pacifiée, personne ne viendra le reprendre.' : ', mais sans défense : l’ennemi le reprendra à sa prochaine attaque, sauf si un renfort arrive avant.'}`;
}
async function recallCtl() {
  const uid = auth.user?.id;
  const p = livePoi.value;
  if (!uid || !p || ctlBusy.value) return;
  const ok = await new Promise<boolean>((res) =>
    $q
      .dialog({
        title: 'Rappeler la garnison ?',
        message: recallAllMessage(p),
        cancel: true,
      })
      .onOk(() => res(true))
      .onCancel(() => res(false))
      .onDismiss(() => res(false)),
  );
  if (!ok) return;
  ctlBusy.value = true;
  try {
    const got = await char.recallControl(uid, p.id, Date.now(), heroLevel.value);
    if (got) celebrateHarvest(p, got);
    selected.value = null;
  } finally {
    ctlBusy.value = false;
  }
}
/** Les lieux qui ne se prennent QU'EN équipe (camp, faille, armée). */
const teamOnly = computed(
  () => !!selectedCamp.value || !!selectedRift.value || !!selectedWarband.value,
);
/** 👥 Une équipe peut partir ici : les lieux « d'équipe » ET les lieux de récolte. */
const partyTarget = computed(
  () => teamOnly.value || (!!selected.value && HARVEST_TYPES.has(selected.value.type)),
);

/** 🪵 LES PALISSADES du lieu fixe ouvert : celles qui tiennent, et celles qu'on peut poser —
 *  avec la tenue si on la pose (`defenseOf` sur le lieu palissadé : la règle de la bataille).
 *  ⚠️ La règle de pose est `wardBlocker`, la même que le store. Sur l'horloge GROSSIÈRE :
 *  une simulation par palissade possible, pas une par seconde. */
const wardView = computed(() => {
  const p = livePoi.value;
  const c = p?.control;
  if (!p || !c || c.owner !== 'player') return null;
  const t = coarseNow.value;
  const stock = char.row?.supplies ?? {};
  const active = activeWards(c, t).map((w) => ({
    emoji: SUPPLIES[w.id].emoji,
    name: SUPPLIES[w.id].name,
    cutPct: Math.round(WARD_CUT[w.id] * 100),
    left: formatDuration(Math.max(0, w.until - t)),
  }));
  const options: WardOption[] = WARD_IDS.filter((id) => (stock[id] ?? 0) > 0).map((id) => {
    const block = wardBlocker(c, id, t);
    return {
      id,
      emoji: SUPPLIES[id].emoji,
      name: SUPPLIES[id].name,
      what: SUPPLIES[id].what,
      cutPct: Math.round(WARD_CUT[id] * 100),
      stock: stock[id] ?? 0,
      why: block ? WARD_BLOCK_LABEL[block] : null,
      after: block ? null : (defenseOf({ ...p, control: placeWard(c, id, t) })?.pct ?? null),
    };
  });
  // Rien posé et rien en stock : on ne montre pas un bloc vide sur chaque lieu.
  if (!active.length && !options.length) return null;
  return {
    active,
    options,
    totalPct: Math.round(wardCut(c, t) * 100),
    capPct: Math.round(WARD.max * 100),
  };
});
const busyWard = ref(false);
async function doPlaceWard(id: string) {
  const uid = auth.user?.id;
  const p = livePoi.value;
  if (!uid || !p || !isWardId(id) || busyWard.value) return;
  busyWard.value = true;
  try {
    const refused = await char.placeControlWard(uid, p.id, id, Date.now());
    if (refused) $q.notify({ type: 'negative', message: `Impossible : ${refused}.` });
  } finally {
    busyWard.value = false;
  }
}

/** 🧿 Le sceau de brèche : combien il en reste, et le poser sur la faille ouverte. */
const sealStock = computed(() => char.row?.supplies.sceau ?? 0);
const busySeal = ref(false);
async function doSeal() {
  const uid = auth.user?.id;
  const p = selected.value;
  if (!uid || !p || busySeal.value) return;
  busySeal.value = true;
  try {
    const refused = await char.sealRiftPoi(uid, p.id);
    if (refused) $q.notify({ type: 'negative', message: `Sceau impossible : ${refused}.` });
  } finally {
    busySeal.value = false;
  }
}

/** 🎒 Ce qu'un voyage ramènera : ses devises (`haulPills`, la même lecture que la boîte 📬)
 *  et le nombre d'objets. L'issue est tirée au DÉPART, donc elle est déjà connue. */
function expeHaul(o: {
  gold?: number;
  energy?: number;
  summonStones?: number;
  key?: number;
  mana?: number;
  item?: unknown;
  items?: unknown[];
}): HaulPill[] {
  const pills = haulPills(o);
  const objets = o.items?.length ?? (o.item ? 1 : 0);
  return objets > 0
    ? [
        ...pills,
        {
          emoji: '🎒',
          n: objets,
          name: `Objet${objets > 1 ? 's' : ''} du héros`,
          what: 'Rangé au sac au retour : à équiper, vendre ou recycler.',
        },
      ]
    : pills;
}
/** ⚔️ Les GROUPES partis sans le héros, situés comme le héros (`travelPosition`). ⚠️ Un groupe AVEC le
 *  héros vit dans `expedition` : c'est le tracé du héros qui le montre. */
/** 🗺️ Les voyages dont la CIBLE n'est plus à dessiner : lieu non terrassé, revenu sur la carte
 *  dès le rapport (`voyageTargetShown`) — il est déjà un lieu ordinaire, réattaquable. */
const hiddenTargets = computed(
  () => new Set(char.partyList.filter((g) => !voyageTargetShown(g, now.value)).map((g) => g.id)),
);
const partiesOnMap = computed(() =>
  char.partyList
    .filter((g) => now.value < g.returnAt)
    .map((g) => ({
      id: g.id,
      poi: g.poi,
      // ⚔️🧭 Un groupe d'attaque combinée : toute l'attaque fait demi-tour avec lui.
      recallable: !recallBlocker(g, now.value, { group: true }),
      combined: !!(g.crew || g.wingOf),
      trip: g,
      // 🔙 La fenêtre COMPLÈTE d'avant un demi-tour, pour la feuille de rappel seulement.
      // ⚠️ Rangée à part : étalée ici, elle écrasait `returnAt` et une équipe rappelée se
      // triait sur son ANCIEN retour au lieu de passer en tête des voyages (v1.8.19).
      win: recallWindow(g),
      returnAt: g.returnAt,
      escort: voyageAboard(g, char.advList, now.value).length,
      members: voyageAboard(g, char.advList, now.value),
      hero: partyCarriesHero(g),
      haul: expeHaul(g.outcome),
      origin: g.origin,
      // 🔙 Un demi-tour n'a jamais atteint le lieu : son tracé s'arrête là où il a rebroussé.
      end: voyageDrawnEnd(g, now.value),
      at: drawnAt(g),
      prog: voyageProgress(g, now.value),
      legs: tripLegs(g, now.value),
      // 💀 Le lieu est terrassé dès le rapport : on le grise jusqu'au retour.
      down: voyageVanquished(g, now.value),
      failed: voyageFailure(g, now.value),
      // 🎨 Un groupe d'attaque combinée : la clé de son attaque (couleur de sa tuile).
      combo: g.crew ? combinedKey(g.poi.id, g.seed) : undefined,
    })),
);
/**
 * ⚔️ LES BANDES QU'ON VA INTERCEPTER, en marche vers le point de rencontre. Le voyage garde
 * la bande À LA RENCONTRE (`interceptLeg`) avec sa faille d'origine (`from`) : sa position
 * du moment se relit donc par `warbandAt`, la formule de sa marche sur la carte. Les deux
 * colonnes arrivent ensemble au point de rencontre (`midAt`) — là, la bataille a lieu.
 */
const bandsOnMap = computed(() => {
  const voyages = [
    ...(active.value ? [{ id: 'hero', v: active.value }] : []),
    ...char.partyList.map((g) => ({ id: g.id, v: g })),
  ];
  return (
    voyages
      // ⚔️🗼 Une armée EN CAMPAGNE reste sur la carte (elle continue sa marche) : pas de doublon.
      .filter(
        ({ v }) => v.poi.type === 'warband' && !!v.poi.from && !v.poi.army && now.value < v.midAt,
      )
      .map(({ id, v }) => {
        const at = warbandAt(v.poi, now.value);
        return {
          id,
          x: at.x,
          y: at.y,
          meetX: v.poi.x,
          meetY: v.poi.y,
          emo: FACTION_EMOJI[v.poi.faction ?? 'bandits'],
        };
      })
  );
});
/** 🛡️ Les RENFORTS en route vers un point tenu (demandé par l'utilisateur : « quand j'envoie
 *  du renfort il faut que je le voie sur la carte »). Aller simple : ils restent sur le point,
 *  donc ils disparaissent de la carte à leur arrivée — la garnison du point prend le relais. */
const reinforcementsOnMap = computed(() =>
  reinforcementsEnRoute(char.row?.expedition_map, now.value).map((r) => ({
    id: 'r' + r.key,
    pointId: r.poi.id,
    sentAt: r.sentAt,
    poi: r.poi,
    members: r.members,
    crew: crewMix(r.members),
    origin: r.origin,
    recallable: !r.turned,
    at: drawnAt(r),
    prog: voyageProgress(r, now.value),
    arriveAt: r.midAt,
    arriveIn: r.midAt - now.value,
  })),
);
/** 🏠 Les champions et miliciens RAMENÉS d'un point, sur le chemin de la base (demandé :
 *  « qu'ils se voient sur la carte »). Retour simple : le trajet part du point. */
const returnsOnMap = computed(() =>
  returnsEnRoute(char.row?.expedition_map, now.value).map((r) => ({
    id: 'h' + r.key,
    poi: r.poi,
    // 🔙 Un renfort qui a rebroussé chemin revient de là où il a tourné.
    end: voyageDrawnEnd(r, now.value),
    members: r.members,
    // Un retour rentre toujours à la ville : son tracé part d'elle.
    origin: undefined as { x: number; y: number } | undefined,
    at: drawnAt(r),
    pct: voyageProgress(r, now.value).overall * 100,
    sentAt: r.sentAt,
    returnAt: r.returnAt,
    arriveIn: r.returnAt - now.value,
    turned: r.turnBack !== undefined,
  })),
);
/** 🧭 Le HÉROS À PIED (signalé : « je n'ai pas le tracé du déplacement du héros ») : vers un
 *  lieu tenu où il va se poster (aller simple, comme un renfort, depuis la base ou le lieu
 *  qu'il a quitté), ou vers la base depuis là où il est parti (rappel, demi-tour, lieu perdu). */
const heroWalkOnMap = computed(() => {
  const v = heroWalkVoyage(char.row?.expedition_map, now.value);
  if (!v) return null;
  return {
    id: 'hw',
    poi: v.poi,
    back: v.back,
    origin: v.origin,
    at: drawnAt(v),
    pct: voyageProgress(v, now.value).overall * 100,
    sentAt: v.sentAt,
    arriveAt: v.back ? v.returnAt : v.midAt,
    arriveIn: (v.back ? v.returnAt : v.midAt) - now.value,
  };
});
/** 🕳️ Les champions en chemin vers le Gouffre : un aller simple depuis la ville. Le Gouffre
 *  n'est pas un lieu de la carte, son « lieu » est reconstruit pour le trajet. */
const gouffreWalkOnMap = computed(() => {
  const run = gouffre.value;
  if (!run) return [];
  const poi = gouffrePoi(run);
  return gouffreWalks(run, now.value).map((w) => {
    const v = {
      poi,
      sentAt: w.sentAt,
      midAt: w.arriveAt,
      returnAt: w.arriveAt + (w.arriveAt - w.sentAt),
    };
    return {
      id: 'gf' + w.arriveAt,
      poi,
      members: w.members,
      origin: undefined as { x: number; y: number } | undefined,
      at: drawnAt(v),
      arriveAt: w.arriveAt,
    };
  });
});
/** 🕳️🏠 Ceux qui rentrent du Gouffre (rappel, chute, disparition) : le Gouffre peut n'être
 *  plus là, le trajet garde son point de départ. */
const gouffreReturnOnMap = computed(() =>
  gouffreReturns(char.row?.expedition_map?.archipel?.gouffre, now.value).map((r) => {
    const poi: Poi = {
      id: 'gouffre',
      type: 'rift',
      x: r.x,
      y: r.y,
      distNorm: 0,
      level: 1,
      spawnedAt: r.sentAt,
      expiresAt: r.returnAt,
      perilous: false,
    };
    const v = { poi, sentAt: r.sentAt, midAt: r.sentAt, returnAt: r.returnAt };
    return {
      id: `gr${r.sentAt}-${r.returnAt}`,
      poi,
      members: r.members,
      origin: undefined as { x: number; y: number } | undefined,
      at: drawnAt(v),
      arriveAt: r.returnAt,
    };
  }),
);
/** 🎨 La clé (lieu + graine) d'une attaque combinée en préparation. */
function comboOfAttack(id: string): string | undefined {
  const a = char.attackList.find((x) => x.id === id);
  return a ? combinedKey(a.poi.id, a.seed) : undefined;
}
/** ⚔️🧭 Les groupes d'une attaque combinée en préparation : chez eux tant qu'ils attendent
 *  (⏳), puis en route — tous arrivent ensemble. */
const attacksOnMap = computed(() =>
  attackWingVoyages(char.attackList, char.row?.expedition_map)
    .filter((w) => now.value < w.voyage.returnAt)
    .map((w) => ({
      id: 'a' + w.key,
      attackId: w.attackId,
      poi: w.voyage.poi,
      sentAt: w.voyage.sentAt,
      arriveAt: w.voyage.midAt - (w.voyage.dwellMs ?? 0),
      returnAt: w.voyage.returnAt,
      nextAt: nextStepAt(w.voyage, now.value),
      members: w.members,
      hero: w.hero,
      waiting: w.waiting && now.value < w.voyage.sentAt,
      origin: w.voyage.origin,
      at: drawnAt(w.voyage),
      prog: voyageProgress(w.voyage, now.value),
      departIn: w.voyage.sentAt - now.value,
      arriveIn: w.voyage.midAt - (w.voyage.dwellMs ?? 0) - now.value,
      legs: tripLegs(w.voyage, now.value),
      combo: comboOfAttack(w.attackId),
    })),
);
/** 🔙⚔️🧭 Une attaque combinée fait demi-tour EN ENTIER (`combinedRecall.ts`) : la feuille
 *  la nomme ainsi et liste tous ses groupes, chacun rentrant chez lui. */
const COMBINED_RECALL_LABEL = 'L’attaque combinée';
type RecallCrew = { members: string[]; hero: boolean };
/** Tous ceux d'une attaque en préparation : ceux qui attendent et ceux qui sont partis. */
function attackCrew(id: string): RecallCrew {
  const a = char.attackList.find((x) => x.id === id);
  const wings = (a?.wings ?? []).filter((w) => w.state !== 'dropped');
  return {
    members: wings.flatMap((w) => (w.state === 'gone' ? (w.gone ?? []) : w.members)),
    hero: wings.some((w) => (w.state === 'gone' ? !!w.heroGone : w.hero)),
  };
}
/** Tous ceux d'une attaque lancée, quel que soit le voyage touché (héros ou équipe). */
function launchedCrew(v: ActiveExpedition): RecallCrew {
  const all: ActiveExpedition[] = [...(active.value ? [active.value] : []), ...char.partyList];
  const group = [v, ...combinedSiblings(v, all)];
  return {
    members: group.flatMap((g) => voyageAboard(g, char.advList, now.value)),
    hero: !!active.value && group.includes(active.value),
  };
}
function combinedRecallInfo(
  poi: Poi,
  crew: RecallCrew,
  win: { sentAt: number; arriveAt: number; returnAt?: number },
): RecallInfo {
  return {
    kind: 'party',
    label: COMBINED_RECALL_LABEL,
    emo: '⚔️',
    poi,
    hero: crew.hero,
    members: crew.members,
    homeName: 'Chacun chez lui',
    ...win,
  };
}
/** Tout ce qui voyage sans le héros, pour la carte : même tracé, l'emoji dit qui. */
const travelersOnMap = computed(() =>
  [
    ...attacksOnMap.value.map((w) => ({
      ...w,
      tripKey: w.id,
      // 🧝 Le groupe qui porte le HÉROS se dessine comme lui (signalé : « le héros n'a plus
      // ses trajets affichés » — dans une attaque combinée il n'est pas une expédition tant
      // que tous les groupes ne sont pas partis, et passait pour une équipe violette).
      emo: w.hero ? '🧝' : w.waiting ? '⏳' : '⚔️',
      heroWing: w.hero,
      kind: 'party' as const,
      // 🔙 Toute l'attaque fait demi-tour, tant que le rendez-vous n'est pas atteint.
      recall: now.value < w.arriveAt ? { kind: 'attack' as const, id: w.attackId } : undefined,
      recallLabel: COMBINED_RECALL_LABEL,
      recallInfo: combinedRecallInfo(w.poi, attackCrew(w.attackId), {
        sentAt: w.sentAt,
        arriveAt: w.arriveAt,
        returnAt: w.returnAt,
      }),
    })),
    ...partiesOnMap.value.map((g) => ({
      ...g,
      tripKey: 'g' + g.id,
      emo: '⚔️',
      kind: 'party' as const,
      recall: g.recallable ? { kind: 'party' as const, id: g.id } : undefined,
      recallLabel: g.combined
        ? COMBINED_RECALL_LABEL
        : `L’équipe (${g.escort} champion${g.escort > 1 ? 's' : ''})`,
      recallInfo: g.combined
        ? combinedRecallInfo(g.poi, launchedCrew(g.trip), g.win)
        : ({
            kind: 'party',
            label: `L’équipe (${g.escort} champion${g.escort > 1 ? 's' : ''})`,
            emo: '⚔️',
            poi: g.poi,
            hero: g.hero,
            members: g.members,
            ...g.win,
          } as RecallInfo),
    })),
    // 🔙 Seuls les renforts partis de la base peuvent rebrousser chemin (un transfert devrait
    // rentrer sur son point d'origine, `recallReinforcements`).
    ...reinforcementsOnMap.value.map((r) => ({
      ...r,
      tripKey: r.id,
      emo: CREW_EMO[r.crew],
      kind: 'reinf' as const,
      recall: r.recallable
        ? { kind: 'reinf' as const, pointId: r.pointId, ids: r.members }
        : undefined,
      recallLabel: `Les renforts (${r.members.length})`,
      recallInfo: {
        kind: 'reinf',
        label: `Les renforts (${r.members.length})`,
        emo: CREW_WHO[r.crew],
        poi: r.poi,
        hero: false,
        members: r.members,
        sentAt: r.sentAt,
        arriveAt: r.arriveAt,
        ...(r.origin ? { homeName: 'Au point de départ' } : {}),
      } as RecallInfo,
    })),
    // 🕳️ En route vers le Gouffre (`reinf` : son entrée est déjà dessinée à part).
    ...gouffreWalkOnMap.value.map((w) => ({
      ...w,
      tripKey: w.id,
      emo: '⚔️',
      kind: 'reinf' as const,
      recall: undefined as RecallTarget | undefined,
      recallLabel: '',
      recallInfo: null as RecallInfo | null,
    })),
    ...gouffreReturnOnMap.value.map((w) => ({
      ...w,
      tripKey: w.id,
      emo: '🏠',
      kind: 'reinf' as const,
      recall: undefined as RecallTarget | undefined,
      recallLabel: '',
      recallInfo: null as RecallInfo | null,
    })),
    // 🧝 Le héros à pied : dessiné comme lui (bleu). Son demi-tour se commande depuis le lieu.
    ...(heroWalkOnMap.value
      ? [
          {
            ...heroWalkOnMap.value,
            tripKey: heroWalkOnMap.value.id,
            emo: '🧝',
            heroWing: true,
            kind: 'party' as const,
            recall: undefined as RecallTarget | undefined,
            recallLabel: '',
            recallInfo: null as RecallInfo | null,
          },
        ]
      : []),
    // 🏠🔙 Un retour vers la base peut rebrousser chemin vers son point (`recallReturns`) —
    // sauf s'il est lui-même un demi-tour.
    ...returnsOnMap.value.map((r) => ({
      ...r,
      tripKey: r.id,
      emo: '🏠',
      kind: 'reinf' as const,
      recall: r.turned ? undefined : { kind: 'return' as const, pointId: r.poi.id, ids: r.members },
      recallLabel: `Le retour (${crewLabel(r.members)})`,
      recallInfo: {
        kind: 'return',
        label: `Le retour (${crewLabel(r.members)})`,
        emo: '🏠',
        poi: r.poi,
        hero: false,
        members: r.members,
        sentAt: r.sentAt,
        arriveAt: r.returnAt,
        homeName: `De retour sur ${poiLabel(r.poi)}`,
      } as RecallInfo,
    })),
  ].map((v) => ({
    ...v,
    // 🏥 Rentre à l'infirmerie (un membre rentre blessé) : pastille sur son marqueur.
    infirmary: 'members' in v && crewHeadsToInfirmary(v.members, char.advList, now.value),
    // 🏠 Elle rentre : phase retour d'un aller-retour, ou retour d'un poste vers la base.
    homeward: v.at.phase === 'return' || v.recallInfo?.kind === 'return',
  })),
);
const shownTravelers = travelersOnMap;
/** 🔍 Les voyageurs EN CHEMIN : pendant une fouille, ni tracé ni marqueur — le lieu porte
 *  l'anneau de progression (`fouilles`), le trajet aller disparaît à l'arrivée. */
const movingTravelers = computed(() => shownTravelers.value.filter((v) => !v.at.searching));
/** 🔍 Les lieux où l'on fouille (héros et équipes), cumulés par lieu. */
const fouilles = computed(() =>
  searchSites([
    ...(active.value && hero.value
      ? [
          {
            key: 'hero',
            poi: active.value.poi,
            pos: hero.value,
            count: voyageAboard(active.value, char.advList, now.value).length + 1,
          },
        ]
      : []),
    ...shownTravelers.value.map((v) => ({
      key: v.tripKey,
      poi: v.poi,
      pos: v.at,
      count: 'members' in v && Array.isArray(v.members) ? Math.max(1, v.members.length) : 1,
    })),
  ]),
);
/** Rayon de l'anneau de fouille (autour du disque d'un lieu, 4,8). */
const SEARCH_R = 6.6;
/** 🗡️🛡️ La classe de composition d'un renfort (préfixée : `.militia` et consorts pourraient
 *  croiser un utilitaire Quasar). Vide pour tout autre voyage. */
function crewClass(v: object): string {
  return 'crew' in v && typeof v.crew === 'string' ? 'crew-' + v.crew : '';
}
/** 🧝 Le voyageur est-il le groupe du héros d'une attaque combinée ? */
const isHeroWing = (v: object) => 'heroWing' in v && !!v.heroWing;
const shownBands = bandsOnMap;
// Un lieu sélectionné que le filtre masque ne garde pas sa feuille ouverte. ⚠️ APRÈS
// `travelersOnMap` : le watch lit `mapPois` dès le setup, qui lit `travelersOnMap` (zone
// morte temporelle sinon — le défaut de la v0.910).
watch(mapPois, (list) => {
  const s = selected.value;
  if (s && pois.value.some((p) => p.id === s.id) && !list.some((p) => p.id === s.id))
    selected.value = null;
});
/** Tout ce qui voyage, de la PROCHAINE ÉTAPE la plus tôt à la plus tard (demandé). Une seule
 *  liste, sinon la rangée se lirait comme plusieurs rangées collées. `ends` = la prochaine
 *  étape de la tuile (`nextStepAt`) : le départ s'il attend, la résolution sur place à
 *  l'aller, puis le retour ; l'arrivée pour un renfort (aller simple, il reste sur le point). */
/** 💰 CE QUE LE LIEU RAPPORTE S'IL EST PRIS, sur la tuile d'un voyage à l'aller (2026-10-09,
 *  demandé : « intègre les récompenses de l'expédition ») : la quantité que la fiche du lieu
 *  annonce (`poiHaulPreview`, même niveau que la récolte) — jamais le butin réel, tiré au départ,
 *  qui révélerait l'issue d'un combat pas encore livré. `null` sans récompense à annoncer. */
function expectedHaul(p: Poi, heroGoes: boolean): string | null {
  const txt = formatHaul(
    poiHaulPreview(p, {
      playerLevel: heroGoes ? progressionLevel.value : heroLevel.value,
      heroGoes,
    }),
  );
  return txt || null;
}
const trips = computed(() => {
  const out: MapTrip[] = [];
  const ends = new Map<string, number>();
  // 🎨 Tuile → attaque combinée (lieu + graine) : une couleur par attaque.
  const combos = new Map<string, string>();
  const a = active.value;
  const h = hero.value;
  if (a && h) {
    const back = h.phase === 'return';
    ends.set('hero', nextStepAt(a, now.value));
    if (a.crew) combos.set('hero', combinedKey(a.poi.id, a.seed));
    out.push({
      key: 'hero',
      kind: 'hero',
      // 🤕 Blessé, il rentre à l'infirmerie : la tuile le dit dès le rapport.
      who: heroReturnsHurt(a, now.value) ? '🤕' : '🧝',
      cat: poiTripCategory(a.poi.type),
      poi: a.poi,
      time: tripTimeLabel(h).time,
      total: tripTimeLabel(h).total,
      pct: heroProg.value.overall * 100,
      homeAt: shownReturnAt(a, now.value),
      back,
      withHero: true,
      // 🧝 Parti de son POSTE (`origin`) : il y revient, comme le tracé de la carte. `null`
      // affichait « → La base » au retour, ce qui annonçait une défaite (seul un héros blessé
      // rentre à la base) avant même que le combat n'ait eu lieu.
      from: tripOriginPoi(pois.value, a.origin),
      members: voyageAboard(a, char.advList, now.value),
      hurt: returningHurt(a, now.value),
      haul: expeHaul(a.outcome),
      expected: expectedHaul(a.poi, true),
      legs: tripLegs(a, now.value),
      failed: voyageFailure(a, now.value),
      title: `Ton héros — ${POI_LABEL[a.poi.type]} niv ${a.poi.level}${voyageAboard(a, char.advList, now.value).length ? ` · avec ${voyageAboard(a, char.advList, now.value).length} champion(s)` : ''} · ${tripTimeLabel(h).untilHome}`,
    });
  }
  for (const g of partiesOnMap.value) {
    const back = g.at.phase === 'return';
    ends.set('g' + g.id, nextStepAt(g.trip, now.value));
    if (g.combo) combos.set('g' + g.id, g.combo);
    out.push({
      key: 'g' + g.id,
      kind: 'van',
      who: '⚔️',
      cat: poiTripCategory(g.poi.type),
      poi: g.poi,
      time: tripTimeLabel(g.at).time,
      total: tripTimeLabel(g.at).total,
      pct: g.prog.overall * 100,
      homeAt: shownReturnAt(g.trip, now.value),
      back,
      withHero: g.hero,
      from: tripOriginPoi(pois.value, g.origin),
      members: g.members,
      hurt: returningHurt(g.trip, now.value),
      haul: g.haul,
      // Un groupe d'attaque combinée n'annonce rien : chaque groupe répéterait la même prise.
      expected: g.combined ? null : expectedHaul(g.poi, g.hero),
      legs: g.legs,
      failed: g.failed,
      title: `Groupe — ${POI_LABEL[g.poi.type]} niv ${g.poi.level} · ${g.escort} champion${g.escort > 1 ? 's' : ''} · ${tripTimeLabel(g.at).untilHome}`,
    });
  }
  for (const w of attacksOnMap.value) {
    ends.set(w.id, w.nextAt);
    if (w.combo) combos.set(w.id, w.combo);
    out.push({
      key: w.id,
      kind: 'van',
      who: w.waiting ? '⏳' : '⚔️',
      cat: 'raids',
      pending: w.waiting,
      poi: w.poi,
      time: w.waiting
        ? `⏳ ${formatCountdown(w.departIn)}`
        : `→ ${formatCountdown(Math.max(0, w.arriveIn))}`,
      total: formatCountdown(Math.max(0, w.returnAt - now.value)),
      pct: w.prog.overall * 100,
      homeAt: w.returnAt,
      back: false,
      withHero: w.hero,
      from: tripOriginPoi(pois.value, w.origin),
      members: w.members,
      haul: [],
      legs: w.legs,
      title: w.waiting
        ? `Attaque combinée — ${POI_LABEL[w.poi.type]} niv ${w.poi.level} · part dans ${formatCountdown(w.departIn)}`
        : `Attaque combinée — ${POI_LABEL[w.poi.type]} niv ${w.poi.level} · arrivée dans ${formatCountdown(Math.max(0, w.arriveIn))}`,
    });
  }
  for (const r of reinforcementsOnMap.value) {
    const who = crewLabel(r.members);
    ends.set(r.id, r.arriveAt);
    out.push({
      key: r.id,
      kind: 'van',
      who: CREW_WHO[r.crew],
      cat: 'reinf',
      poi: r.poi,
      time: '',
      total: formatCountdown(r.arriveIn),
      totalIcon: '📍',
      pct: r.prog.overall * 100,
      back: false,
      withHero: false,
      from: tripOriginPoi(pois.value, r.origin),
      members: r.members,
      haul: [],
      // 🛡️ LA FRISE ET LES PLACES À L'ARRIVÉE (2026-10-09, demandé) : un renfort a ses étapes
      // comme une expédition (`oneWayLegs`), et dit ce qu'il donnera au lieu (`arrivalSeats`).
      legs: oneWayLegs(r.sentAt, r.arriveAt, now.value, 'go', CREW_WHO[r.crew]),
      seats: arrivalSeats(r.poi.control, r.members),
      title: `Renfort — ${POI_LABEL[r.poi.type]} niv ${r.poi.level} · ${who} · arrivée dans ${formatCountdown(r.arriveIn)}`,
    });
  }
  const w = heroWalkOnMap.value;
  if (w) {
    ends.set(w.id, w.arriveAt);
    out.push({
      key: w.id,
      kind: 'van',
      who: '🧝',
      cat: 'reinf',
      poi: w.poi,
      time: '',
      total: formatCountdown(Math.max(0, w.arriveIn)),
      totalIcon: w.back ? '🏠' : '📍',
      pct: w.pct,
      back: w.back,
      withHero: true,
      from: w.back ? w.poi : tripOriginPoi(pois.value, w.origin),
      ...(w.back ? { toBase: true } : {}),
      members: [],
      haul: [],
      legs: oneWayLegs(
        w.sentAt,
        w.arriveAt,
        now.value,
        w.back ? 'back' : 'go',
        w.back ? '🏠' : '🧭',
      ),
      ...(w.back ? {} : { seats: arrivalSeats(w.poi.control, [], true) }),
      title: w.back
        ? `Ton héros rentre à pied · à la base dans ${formatCountdown(Math.max(0, w.arriveIn))}`
        : `Ton héros va se poster sur ${poiLabel(w.poi)} · arrivée dans ${formatCountdown(Math.max(0, w.arriveIn))}`,
    });
  }
  for (const r of returnsOnMap.value) {
    ends.set(r.id, r.returnAt);
    out.push({
      key: r.id,
      kind: 'van',
      who: '🏠',
      cat: 'reinf',
      poi: r.poi,
      time: '',
      total: formatCountdown(r.arriveIn),
      pct: r.pct,
      back: true,
      withHero: false,
      // 🏠 Un retour part du point qu'il quitte, et va à la BASE.
      from: r.poi,
      toBase: true,
      members: r.members,
      haul: [],
      legs: oneWayLegs(r.sentAt, r.returnAt, now.value, 'back', '🏠'),
      title: `Retour de ${POI_LABEL[r.poi.type]} niv ${r.poi.level} · ${crewLabel(r.members)} · à la base dans ${formatCountdown(r.arriveIn)}`,
    });
  }
  // ⛵ EN MER (demandé : « comment on voit que le héros est en traversée ? ») : la traversée
  // du héros et les navigations de champions, ancrées au port (la forteresse) ou à la ville.
  const port =
    pois.value.find((p) => p.id === FORTRESS_ID) ??
    ({ id: 'port', type: 'control', x: TOWN.x, y: TOWN.y, level: 0 } as Poi);
  const clock = (ms: number) =>
    new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  for (const s of seaTrips(char.row?.expedition_map, now.value)) {
    const c = s.crossing;
    const isle = ISLANDS.find((i) => i.id === c.to)?.name ?? `île ${c.to}`;
    ends.set(s.key, c.arriveAt);
    out.push({
      key: s.key,
      kind: s.hero ? 'hero' : 'van',
      who: '⛵',
      cat: 'trips',
      pending: s.waiting,
      sea: { from: c.from, to: c.to },
      poi: port,
      time: s.waiting ? `⏳ ${formatCountdown(c.departAt - now.value)}` : '',
      total: formatCountdown(c.arriveAt - now.value),
      totalIcon: '⚓',
      pct: s.pct * 100,
      back: false,
      withHero: s.hero,
      from: port,
      members: c.ids,
      haul: [],
      legs: {
        go: null,
        back: `⚓ ${clock(c.arriveAt)}`,
        detail:
          `Départ à ${clock(c.departAt)}, arrivée à ${clock(c.arriveAt)} (2 h de mer)` +
          (s.delayed ? ' — le départ attend le retour de tes troupes' : ''),
      },
      title:
        `${s.hero ? 'Ton héros' : c.militia ? `🛡️ ${c.militia} milicien${c.militia > 1 ? 's' : ''}` : 'Champions'} vers ${isle} · ` +
        (s.waiting ? `départ à ${clock(c.departAt)}` : 'en mer') +
        ` · arrivée à ${clock(c.arriveAt)}` +
        (s.delayed ? ' · le départ attend le retour de tes troupes' : ''),
    });
  }
  // Tri stable : à égalité, l'ordre d'insertion (héros, groupes, attaques…) départage.
  // ⏱️ `endsAt` porte l'heure à la tuile : `TripsPanel` y mêle les armées ennemies.
  const colors = combinedColors([...combos.values()]);
  for (const t of out) {
    t.endsAt = ends.get(t.key) ?? 0;
    const c = combos.get(t.key);
    if (c) t.combo = colors.get(c);
  }
  return out.sort((x, y) => (x.endsAt ?? 0) - (y.endsAt ?? 0));
});
/** ⏱️ Les 3 prochains à rentrer, retours et arrivées chez nous mêlés (`upcomingTrips`), en
 *  bas à gauche de la carte. */
const upcoming = computed(() => upcomingTrips(trips.value, now.value));
/** Ce que le bloc dit, en clair, pour un lecteur d'écran. */
const etaLabel = computed(
  () =>
    'Prochains retours : ' +
    upcoming.value
      .map(
        (r) =>
          `${r.trip.who} ${r.arrive ? 'arrive' : 'rentre'} dans ${formatCountdown(r.at - now.value)}`,
      )
      .join(', ') +
    '. Toucher pour voir les voyages',
);
/** ↔️ Il tient entre le bord gauche de la carte (collé) et le premier rond (les `mapTabs` +
 *  🏠, 56 px d'écart, 16 px du bord droit, 48 px de large), à 4 px de lui. */
/*  Le bord gauche est celui de la carte (`mapLeft`), pas de l'écran. */
const etaMaxWidth = computed(
  () => `calc(100vw - ${mapLeft.value + 16 + 56 * mapTabs.value.length + 48 + 4}px)`,
);
/** « 2 champions + 1 milicien » : un milicien n'est pas un champion, on le dit. */
function crewLabel(members: readonly string[]): string {
  const nMil = militiaIn(members).length;
  const nAdv = members.length - nMil;
  return [
    nAdv ? `${nAdv} champion${nAdv > 1 ? 's' : ''}` : '',
    nMil ? `${nMil} milicien${nMil > 1 ? 's' : ''}` : '',
  ]
    .filter(Boolean)
    .join(' + ');
}
/** 🔴 Le voyage qu'on a touché : sa tuile et son lieu sur la carte portent un halo ;
 *  retoucher la même tuile les éteint. Un voyage qui se termine emporte son halo
 *  (`tracePoi` ne le retrouve plus). */
const focusTrip = ref<string | null>(null);
/** 🔴 Le tracé mis en avant sur la carte (et le halo de son lieu) s'éteint de lui-même au bout
 *  de `TRACE_MS` (demandé) ; recentrer sur le voyage le rallume. Le voyage reste sélectionné
 *  (son équipe sous la carte ne se referme pas). */
const TRACE_MS = 5000;
const traceKey = ref<string | null>(null);
let traceTimer: ReturnType<typeof setTimeout> | undefined;
function showTrace(key: string) {
  traceKey.value = key;
  clearTimeout(traceTimer);
  traceTimer = setTimeout(() => (traceKey.value = null), TRACE_MS);
}
watch(focusTrip, (k) => {
  if (!k) traceKey.value = null;
});
onUnmounted(() => clearTimeout(traceTimer));
const tracePoi = computed(() => trips.value.find((t) => t.key === traceKey.value)?.poi ?? null);
/** Un seul affichage ouvert à la fois (demandé) : toucher un voyage referme la fiche d'un lieu. */
watch(focusTrip, (k) => {
  if (k) selected.value = null;
  if (k) frameTrip(k);
});
/** 📜 Désélectionner un voyage ou un lieu fait disparaître son détail sous la carte : la page
 *  raccourcit et les tuiles Expéditions / Places fortes quittaient le bas de l'écran (signalé :
 *  il fallait remonter à la main). Quand le DERNIER affichage se ferme, on remonte juste sous
 *  la carte : la rangée des bas de la carte en bas de l'écran (demandé).
 *  Rien si un autre affichage vient de s'ouvrir à la place. */
watch([focusTrip, selected], ([k, s], [k0, s0]) => {
  const closed = (k0 && !k) || (s0 && !s);
  if (closed && !k && !s) void nextTick(revealTabs);
});
/** Le BAS de la carte tombe tout en bas de l'écran (précisé par l'utilisateur), les onglets
 *  juste en dessous, hors écran. `revealBlock` garde le haut de la carte visible s'il le faut. */
function revealTabs() {
  const map = scrollEl.value;
  if (map) revealBlock(map, map, 0);
}
/** 🎯 Toucher une tuile centre la carte sur le trajet de sa troupe (départ → lieu, et la ville
 *  si elle rentre à la base) ; dézoome s'il ne tient pas, ne zoome jamais (`tripFrame`). */
function frameTrip(key: string) {
  showTrace(key);
  const t = trips.value.find((x) => x.key === key);
  if (!t) return;
  const pts = [t.poi, t.from ?? TOWN];
  if (t.toBase) pts.push(TOWN);
  const f = tripFrame(pts, mapPx.value, V.value.size, contW.value, contH.value);
  userZoomed = true;
  mapPx.value = clampPx(f.px);
  void nextTick(() => centerOn(f.cx, f.cy));
}

const collectOpen = ref(false);
const lastOutcome = ref<ExpeditionMessage | null>(null);
/** 📜 Le rapport de la dernière attaque du lieu sélectionné (lecture seule). */
const lastAttack = computed(() => liveControl.value?.lastAttack ?? null);
const lastAttackWhen = computed(() => {
  const m = lastAttack.value;
  return m ? `il y a ${formatDuration(Math.max(0, coarseNow.value - m.resolvedAt))}` : '';
});
function openLastAttack() {
  if (!lastAttack.value) return;
  lastOutcome.value = lastAttack.value;
  collectOpen.value = true;
}
/** 🕳️ Rapport d'incursion à rejouer (cf. `RiftReplayDialog`). */
const riftReplay = ref<PartyResult | null>(null);
// ▶️ Il se lance aussi tout seul : à l'arrivée sur la faille, ou à la prochaine ouverture.
const riftAutoMsgId = useRiftAutoReplay(riftReplay);
/** 📜 Fin d'un rejeu AUTOMATIQUE : « Voir le rapport » ouvre la fenêtre de CE rapport. */
function openRiftReport() {
  const id = riftAutoMsgId.value;
  const m = id ? (char.row?.messages ?? []).find((x) => x.id === id) : undefined;
  if (!m) return; // lancé depuis le rapport déjà ouvert : fermer suffit
  lastOutcome.value = m;
  collectOpen.value = true;
}
// 🕳️💥 Un débordement de faille se montre aussi tout seul — après les incursions.
const { ovfMsg, ovfAutoId } = useOverflowReplay(computed(() => !!riftReplay.value));
function openOvfReport() {
  const id = ovfAutoId.value;
  const m = id ? (char.row?.messages ?? []).find((x) => x.id === id) : undefined;
  if (!m) return;
  lastOutcome.value = m;
  collectOpen.value = true;
}
/** Le rapport ouvert attend-il d'être encaissé ? (sinon la modale n'est qu'un compte rendu) */
/** 📬 À prendre, encore sur la route, ou encaissé — la règle de la lib (`claimState`), la même
 *  que la boîte de l'Aventure. */
const lastState = computed(() =>
  lastOutcome.value ? claimState(lastOutcome.value, now.value) : 'done',
);
/** 🔔 Tap sur « ton héros / ton groupe est rentré » (`?report=…`) : on arrive sur la carte, et
 *  c'est TOUT. ⚠️ La carte ouvrait d'office la fenêtre du rapport (signalé par l'utilisateur le
 *  2026-10-21 : « même quand je ne clique pas dessus, les rapports sont ouverts ; je ne les lis
 *  jamais »). Elle n'apportait rien : la carte vit dans l'Aventure, qui encaisse seule le retour
 *  et joue l'animation d'XP des champions (`expeAutoClaim`). Le rapport reste dans la boîte 📬.
 *  On retire seulement le drapeau, pour qu'un retour arrière ne le rejoue pas. */
watch(
  () => route.query.report,
  (flag) => {
    if (!flag) return;
    const rest = { ...route.query };
    delete rest.report;
    void router.replace({ path: route.path, query: rest });
  },
  { immediate: true },
);

// ── Filons de production (village autour de la ville) ──
/** Un lieu est GRISÉ quand plus rien ne peut y être envoyé — jamais parce que le
 *  héros est simplement occupé. ⚠️ La carte grisait TOUT dès son départ, y compris les
 *  lieux de récolte où un convoi peut parfaitement aller : le gris disait « indisponible »
 *  d'endroits disponibles, et l'utilisateur a logiquement cessé d'essayer de cliquer.
 *  Même source que la feuille (`poiOffers`) : les deux ne peuvent pas se contredire. */
function dimmed(p: Poi): boolean {
  const o = poiOffers(p, {
    heroAway: heroUnavailable.value,
    comptoirLevel: char.comptoirLevel,
    // ⚠️ Les champions libres à la base ET ceux prêts à sortir d'un point fixe : ne compter
    // que la base grisait des lieux qu'une garnison pouvait attaquer (signalé). Même règle
    // que l'écran d'envoi (`readyGarrisons`).
    advsAvailable: championsAbleToGo(freeAdvs.value.length, readyGarrisonMap.value, p.id),
    now: coarseNow.value,
  });
  // 👥 Un lieu reste ouvert tant que le HÉROS SEUL ou une ÉQUIPE peut y aller (2026-09-21 :
  // les équipes remplacent les convois). Même règle que le test « ce qui est GRISÉ ».
  // 🏰 Un point de contrôle TENU se gère (récolte, rappel) : jamais grisé.
  if (p.control?.owner === 'player') return false;
  return !o.hero && !o.party;
}

/** 🗂️ Les tuiles affichées PAR-DESSUS la carte (cf. le gabarit) : expéditions ou places
 *  fortes. Plus rien ne s'affiche sous la carte (demandé). */
type MapPanel = 'trips' | 'ctl' | 'plan' | 'repart';
const overlay = ref<MapPanel | null>(null);
// 📏 Ouvrir une liste re-mesure la carte : si le haut de la page a bougé depuis le montage
// (un bandeau apparu puis parti), la liste s'arrêtait trop haut au-dessus des ronds du bas.
watch(overlay, (o) => {
  if (o) measure();
});
const overlayTitle = computed(() =>
  overlay.value === 'ctl'
    ? '🏰 Places fortes'
    : overlay.value === 'plan'
      ? '🪄 Planifier des expéditions'
      : overlay.value === 'repart'
        ? '👥 Répartir l’effectif'
        : '🧭 Expéditions',
);
function toggleOverlay(id: MapPanel) {
  overlay.value = overlay.value === id ? null : id;
  if (!overlay.value) return;
  // Un seul affichage ouvert à la fois, et la carte ramenée à l'écran (elle porte les tuiles).
  selected.value = null;
  void nextTick(revealTabs);
}
/** Toucher un voyage ferme les tuiles et centre la carte sur son tracé (`frameTrip`, via le
 *  watch de `focusTrip`). Retoucher le voyage déjà mis en avant le centre de nouveau. */
function pickOverlayTrip(key: string | null) {
  overlay.value = null;
  const k = key ?? focusTrip.value;
  if (!k) return;
  if (focusTrip.value === k) frameTrip(k);
  else focusTrip.value = k;
}
/** ⚔️ Les attaques en cours. Horloge grossière : la liste ne change qu'à l'apparition ou
 *  l'arrivée d'une armée. */
const attacks = computed(() => activeAttacks(pois.value, coarseNow.value));
/** 🛡️ Ce que TA défense actuelle tiendrait face à chaque armée de la liste (demandé : « le
 *  % de défense de ces armées selon l'endroit qu'elles attaquent et la défense actuelle »).
 *  ⚠️ Aucune règle nouvelle : un SIÈGE rejoue `siegeHoldChance` (le pronostic de la Base,
 *  héros présent à l'heure de l'assaut compris), une REPRISE `defenseOf` (celui de la fiche
 *  du point, défenseurs présents à l'heure de l'attaque). `null` = inconnu : un siège sans
 *  renseignement de la Tour de guet n'annonce rien — même garde que la Base. Horloge
 *  grossière, et calculé seulement quand la liste est dépliée (prop lue sous `v-if`). */
const attackHolds = computed<Record<string, number | null>>(() => {
  const out: Record<string, number | null> = {};
  const b = base.value;
  const raid = incoming.value;
  for (const r of attacks.value) {
    if (r.kind === 'retake') {
      out[r.army.id] = r.target ? (defenseOf(r.target)?.pct ?? null) : null;
      continue;
    }
    const known =
      !!b &&
      !!raid &&
      r.army.army?.targetId === raid.id &&
      scoutClarity(scoutLevel(b.defenses), raid.level, heroLevel.value, raid.seed) > 0;
    out[r.army.id] =
      known && b && raid
        ? Math.round(
            siegeHoldChance(
              b.defenses,
              heroLevel.value,
              heroDefendsNow.value,
              guardUnits(
                heroLevel.value,
                freeStable.value,
                cap.value,
                compCtx.value,
                milHome.value,
              ),
              raid,
            ) * 100,
          )
        : null;
  }
  return out;
});
/** ⚔️ L'armée entourée d'une aura (touchée dans la liste) ; elle s'éteint si l'armée n'est
 *  plus sur la carte. */
const focusArmy = ref<string | null>(null);
const focusArmyPoi = computed(() =>
  focusArmy.value ? (pois.value.find((p) => p.id === focusArmy.value) ?? null) : null,
);
/** 🧭⚔️ Voyages et attaques ennemies partagent UNE tuile (demandé : « fusionne la tuile
 *  expéditions et attaques ») ; le filtre vit dans `TripsPanel`. Deux pastilles : les expéditions
 *  en haut à gauche, les attaques ennemies (rouges) en haut à droite. */
/** Un rond de la carte. `blocked` = la raison pour laquelle il est grisé : il reste visible
 *  (on sait qu'il existe) et le toucher DIT cette raison au lieu d'ouvrir le panneau. */
interface MapTab {
  id: MapPanel;
  emo: string;
  label: string;
  /** Le mot écrit SOUS le rond (audit 2026-10-15 : un emoji seul ne dit pas ce qu'il ouvre). */
  short: string;
  /** Le chiffre en haut à DROITE (sur 🧭 : les attaques ennemies, en rouge). */
  n: number;
  /** 🧭 Le chiffre en haut à GAUCHE : les expéditions en cours (demandé : séparées des attaques). */
  nLeft?: number;
  alert: boolean;
  blocked?: string;
}
function onMapTab(t: MapTab) {
  if (t.blocked) {
    $q.notify({ type: 'warning', message: t.blocked, timeout: 4000 });
    return;
  }
  toggleOverlay(t.id);
}
const mapTabs = computed<MapTab[]>(() => [
  {
    id: 'trips',
    emo: '🧭',
    label: 'Expéditions',
    short: 'Voyages',
    nLeft: trips.value.length,
    n: attacks.value.length,
    alert: attacks.value.length > 0,
  },
  { id: 'ctl', emo: '🏰', label: 'Places fortes', short: 'Forts', n: ctlCalls.value, alert: false },
  // 🪄 Le planificateur (2026-10-11, demandé) : propose des départs avec les effectifs libres.
  // ⚠️ Utilisable seulement si au moins un effectif hors milicien est disponible (demandé).
  // Sinon le rond reste VISIBLE mais grisé, et le toucher dit pourquoi (comme `repart`).
  {
    id: 'plan',
    emo: '🪄',
    label: 'Planifier des expéditions',
    short: 'Planifier',
    n: 0,
    alert: false,
    ...(planner.anyForceFree.value ? {} : { blocked: planBlockedWhy.value }),
  },
  // 👥 La répartition des effectifs sur les lieux fixes, à part du planificateur (demandé).
  // ⏳ Utilisable dès qu'UN effectif est libre (2026-10-15, demandé, override « tout l'effectif
  // disponible ») : ceux qui ne le sont pas restent là où ils seront, la répartition se fait
  // autour d'eux. Personne de libre : le rond reste VISIBLE mais grisé, et le dit.
  {
    id: 'repart',
    emo: '👥',
    label: 'Répartir l’effectif',
    short: 'Effectif',
    n: 0,
    alert: false,
    ...(planner.anyForceFree.value ? {} : { blocked: repartBlockedWhy }),
  },
]);
/** 🏝️ La production des îles rangées, pour la liste des places fortes (un bloc par île). */
const storedProd = computed(() =>
  storedIslandProduction(char.row?.expedition_map, coarseNow.value, heroLevel.value),
);
const ctlRoster = computed(() =>
  controlRoster(
    char.row?.expedition_map,
    [
      ...char.partyList.map((g) => ({
        poiId: g.poi.id,
        midAt: g.midAt,
        ids: tripCrew(g),
      })),
      // 🧝 L'assaut que le HÉROS mène voyage dans `expedition`, pas dans les groupes : sans
      // lui, aucun point « en route » ne se dessinait sur le lieu visé.
      ...(active.value
        ? [
            {
              poiId: active.value.poi.id,
              midAt: active.value.midAt,
              ids: tripCrew(active.value),
              hero: true,
            },
          ]
        : []),
    ],
    coarseNow.value,
    heroLevel.value,
    attackReservedIds(char.attackList),
    attackHeroWaitingAt(char.attackList),
  ),
);
/** Combien de points appellent : attaque imminente, sans défense, butin à récolter. */
const ctlCalls = computed(
  () => ctlRoster.value.filter((r) => r.status === 'imminent' || r.status === 'empty').length,
);
/** ➕ LE RENFORT DIRECT depuis la liste (demandé : « cliquer sur un slot libre et envoyer un
 *  renfort sans aller dans la gestion du lieu »). Un point l'accepte s'il a une place ET
 *  quelqu'un pour la prendre — les MÊMES règles que la fiche (`controlFreeSeats` pour un
 *  champion ; un milicien part même vers un lieu plein, `acceptsMilitia`). */
const reinforceable = computed(() =>
  ctlRoster.value
    .filter(
      (r) =>
        (controlFreeSeats(r.poi.control) > 0 && freeSorted.value.length > 0) ||
        // 🛡️ Des miliciens partent même vers un lieu plein : demi-tour à l’arrivée s’il l’est encore.
        (acceptsMilitia(r.poi.control) && milHome.value > 0) ||
        // ⇄ Ou quelqu'un d'un AUTRE point tenu (la règle du transfert, `transferBlocker`),
        // qu'aucune attaque combinée n'attend.
        transferSourcesFor(char.row?.expedition_map, r.poi.id).some((src) =>
          src.ids.some((id) => !char.reservedIds.has(id)),
        ) ||
        // 🦸 Ou le héros, s'il peut y aller (2 places).
        heroOfferFor(r.poi)?.why === null,
    )
    .map((r) => r.poi.id),
);
/** Le point visé, relu sur la carte à chaque rendu : ses places changent dès qu'un renfort part. */
const quickId = ref<string | null>(null);
const quickPoi = computed(
  () => char.row?.expedition_map?.pois.find((p) => p.id === quickId.value) ?? null,
);
const quickMilitiaMin = computed(() =>
  quickPoi.value ? caravanLegMin(quickPoi.value, [], 0, travelMult.value) : 0,
);
/** ➕ La sélection du renfort groupé (`reinforceSelection`), remise à zéro à chaque lieu. */
const quickSel = ref<ReinfSelection>(emptyReinfSelection());
watch(quickId, () => {
  quickSel.value = emptyReinfSelection();
});
/** Les places libres du lieu. */
const quickFree = computed(() => {
  return {
    champ: controlFreeSeats(quickPoi.value?.control),
    total: garrisonFreeSeats(quickPoi.value?.control),
    mil: militiaFreeSeats(quickPoi.value?.control),
    // 🛡️ Les miliciens de la base partent même si le lieu est plein : demi-tour à l'arrivée
    // s'il l'est encore (prévoir une sortie : ils arrivent avant que les champions partent).
    milAnyway: militiaMayHead(quickPoi.value?.control),
  };
});
/** 🧭 Le trajet de chaque champion disponible jusqu'au lieu, seul (la règle d'un renfort). */
const quickChampMin = computed<Record<string, number>>(() => {
  const p = quickPoi.value;
  if (!p) return {};
  return Object.fromEntries(freeSorted.value.map((a) => [a.id, legOfMember(a)(p)]));
});
/** 🧭 Le trajet de la sélection (le plus long) et son heure
 *  d'arrivée — lus sur les mêmes arrivées que la tenue (`quickExtra`), donc ceux du départ réel. */
const quickArrival = computed(() => {
  const p = quickPoi.value;
  if (!p || !reinfCount(quickSel.value)) return null;
  const arr = quickExtra(p, quickSel.value);
  const heroAt = quickHeroAt();
  if (heroAt !== null) arr.push({ id: 'hero', at: heroAt });
  if (!arr.length) return null;
  const last = Math.max(...arr.map((x) => x.at));
  const start = coarseNow.value;
  return {
    min: Math.max(0, Math.round((last - start) / 60_000)),
    at: new Date(last).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
  };
});
/** 🦸 L'heure d'arrivée du héros coché (null s'il ne part pas) : son trajet — le calcul de la
 *  ligne du héros (`heroOfferFor`). */
function quickHeroAt(): number | null {
  const min = quickHeroOffer.value?.min;
  if (!quickSel.value.hero || min === undefined) return null;
  return coarseNow.value + min * 60_000;
}
/** 🛡️ La tenue d'une sélection : ses arrivées, et le héros coché en route vers le lieu (la
 *  bataille le compte s'il arrive avant l'attaque, `heroAtAttack`). */
function quickDefense(p: Poi, sel: ReinfSelection) {
  const heroAt = sel.hero ? quickHeroAt() : null;
  const c = p.control;
  const q =
    heroAt !== null && c && !c.hero && !c.heroComing
      ? {
          ...p,
          control: {
            ...c,
            heroComing: {
              at: heroAt,
              from: coarseNow.value,
              unit: {
                name: char.row?.pseudo ?? 'Toi',
                level: heroLevel.value,
                combatant: fighter.value,
              },
            },
          },
        }
      : p;
  return defenseOf(q, quickExtra(p, sel));
}
/** Les arrivées d'une sélection, comme au départ réel : les champions de la base partent
 *  ensemble (au pas du plus lent, `partyLegMin`), ceux d'un même lieu aussi (`legFromSpot`,
 *  la règle du transfert), les miliciens à leur pas. */
function quickExtra(p: Poi, sel: ReinfSelection) {
  const t = coarseNow.value;
  const at = (min: number) => t + min * 60_000;
  const byId = new Map(char.advList.map((a) => [a.id, a]));
  const legOf = (q: Poi, escort: Adventurer[]) =>
    partyLegMin(q, escort, {
      hero: false,
      travelMult: travelMult.value,
      gearSpeed: advGearRoles(escort, char.advGearStock).speed,
    });
  const out: { id: string; at: number }[] = [];
  const escort = sel.champs.flatMap((id) => byId.get(id) ?? []);
  const leg = escort.length ? legOf(p, escort) : 0;
  for (const a of escort) out.push({ id: a.id, at: at(leg) });
  for (let i = 0; i < sel.militia; i++)
    out.push({ id: `${MILITIA_PREFIX}new${i}`, at: at(quickMilitiaMin.value) });
  for (const [fromId, ids] of transfersByOrigin(sel)) {
    const from = char.row?.expedition_map?.pois.find((q) => q.id === fromId);
    if (!from) continue;
    const champs = ids.flatMap((id) => byId.get(id) ?? []);
    const cLeg = champs.length ? legFromSpot(p, from, (q) => legOf(q, champs)) : 0;
    const mLeg = legFromSpot(p, from, (q) => caravanLegMin(q, [], 0, travelMult.value));
    for (const id of ids) out.push({ id, at: at(isMilitiaId(id) ? mLeg : cLeg) });
  }
  return out;
}
/** 🎯 Le renfort direct annonce la tenue du point À L'ATTAQUE, et ce que chaque renfort
 *  CHANGE à la sélection en cours (arrivée comprise : un renfort trop lent n'ajoute rien) —
 *  le langage de `AdvPickTile` : coché, ce qu'on perdrait sans lui ; non coché, ce qu'il
 *  ajouterait. ⚠️ Une simulation par candidat, sur l'horloge GROSSIÈRE. */
const quickHold = computed(() => {
  const p = quickPoi.value;
  const base = defenseOf(p);
  if (!p || !base) return null;
  const sel = quickSel.value;
  const cur = quickDefense(p, sel)?.pct ?? base.pct;
  const pctWith = (next: ReinfSelection) => quickDefense(p, next)?.pct ?? cur;
  const free = quickFree.value;
  const champ: Record<string, number> = {};
  for (const a of freeSorted.value) {
    const on = sel.champs.includes(a.id);
    if (!on && !reinfCanAdd(sel, 'champ', free)) continue;
    const other = pctWith(toggleReinfChamp(sel, a.id, free));
    champ[a.id] = on ? cur - other : other - cur;
  }
  const trans: Record<string, number> = {};
  for (const src of quickSources.value)
    for (const m of src.members) {
      const on = sel.transfers.some((t) => t.id === m.id);
      if (!on && !reinfCanAdd(sel, isMilitiaId(m.id) ? 'mil' : 'champ', free)) continue;
      const next = toggleReinfTransfer(sel, src.fromId, m.id, free);
      // 🛡️ Un milicien en surplus n'ajoute rien aujourd'hui (même règle que ceux de la base).
      if (!on && isMilitiaId(m.id) && reinfMilitiaOver(next, free) > 0) continue;
      const other = pctWith(next);
      trans[m.id] = on ? cur - other : other - cur;
    }
  // 🛡️ Le gain d'un milicien de plus ne se compte que s'il trouve une place aujourd'hui : un
  // milicien en surplus ne défend que si une place se libère d'ici son arrivée.
  const nextMil = { ...sel, militia: sel.militia + 1 };
  const mil = reinfMilitiaOver(nextMil, free) === 0 ? pctWith(nextMil) - cur : 0;
  return { pct: base.pct, vsArmy: base.vsArmy, mil, champ, trans };
});
/** La tenue AVEC toute la sélection. */
const quickSelHold = computed(() => {
  const p = quickPoi.value;
  if (!p || !reinfCount(quickSel.value)) return null;
  const d = quickDefense(p, quickSel.value);
  return d ? { pct: d.pct, late: d.late } : null;
});
/** ⇄ Les membres des AUTRES points tenus qui peuvent venir, avec leur trajet depuis leur
 *  point — la règle et le trajet du store (`transferBlocker`, `legFromSpot`). */
const quickSources = computed(() => {
  const to = quickPoi.value;
  const map = char.row?.expedition_map;
  if (!to || !map) return [];
  const byId = new Map(char.advList.map((a) => [a.id, a]));
  const reserved = char.reservedIds;
  return transferSourcesFor(map, to.id).flatMap((s) => {
    const from = map.pois.find((p) => p.id === s.fromId);
    if (!from?.control) return [];
    type Member = { id: string; adv: (typeof char.advList)[number] | null; min: number };
    const members = s.ids.flatMap((id): Member[] => {
      if (reserved.has(id)) return [];
      if (isMilitiaId(id))
        return [
          {
            id,
            adv: null,
            min: legFromSpot(to, from, (q) => caravanLegMin(q, [], 0, travelMult.value)),
          },
        ];
      const adv = byId.get(id);
      if (!adv) return [];
      return [
        {
          id,
          adv,
          min: legFromSpot(to, from, (q) =>
            partyLegMin(q, [adv], {
              hero: false,
              travelMult: travelMult.value,
              gearSpeed: advGearRoles([adv], char.advGearStock).speed,
            }),
          ),
        },
      ];
    });
    return members.length
      ? [
          {
            fromId: from.id,
            emo: poiEmo(from),
            label: poiLabel(from),
            members,
          },
        ]
      : [];
  });
});
/**
 * 🔙 FAIRE DEMI-TOUR (demandé : « en cliquant dessus », puis « plus design avec le détail »).
 * Toucher une troupe ouvre `RecallSheet` : le chemin dessiné, qui rentre, et les deux
 * options comparées. Le détail est relu chaque seconde — la troupe avance pendant qu'on hésite.
 */
interface RecallInfo extends RecallAsk {
  members: readonly string[];
  sentAt: number;
  arriveAt: number;
  returnAt?: number;
}
const heroRecallInfo = computed<RecallInfo | null>(() => {
  const a = active.value;
  if (a && (a.crew || a.wingOf)) return combinedRecallInfo(a.poi, launchedCrew(a), recallWindow(a));
  return a
    ? {
        kind: 'hero',
        label: 'Ton héros',
        emo: '🧝',
        poi: a.poi,
        hero: true,
        members: tripCrew(a),
        ...recallWindow(a),
      }
    : null;
});
const recallAsk = ref<{ target: RecallTarget; info: RecallInfo } | null>(null);
const recallOpen = computed({
  get: () => !!recallAsk.value,
  set: (v: boolean) => {
    if (!v) recallAsk.value = null;
  },
});
const recallBusy = ref(false);
const recallPrev = computed(() =>
  recallAsk.value ? recallPreview(recallAsk.value.info, now.value) : null,
);
const recallCrew = computed(() =>
  (recallAsk.value?.info.members ?? [])
    .map((id) => char.advList.find((a) => a.id === id))
    .filter((a): a is NonNullable<typeof a> => !!a)
    .map((a) => ({
      id: a.id,
      name: a.name,
      championId: a.championId ?? null,
      emoji: advTitle(a)?.emoji ?? '🧑',
    })),
);
const recallMilitia = computed(() => militiaIn(recallAsk.value?.info.members ?? []).length);
/** 🔙 Les tuiles de voyage (`TripsPanel`) qui peuvent faire demi-tour, par leur clé. Les
 *  clés des tuiles et des marqueurs de la carte diffèrent d'un préfixe (`g` pour une équipe). */
function tripRecall(key: string) {
  if (key === 'hero')
    return heroRecallable.value
      ? { target: { kind: 'hero' } as RecallTarget, info: heroRecallInfo.value }
      : null;
  const v = travelersOnMap.value.find((x) => x.recall && x.tripKey === key);
  return v ? { target: v.recall!, info: v.recallInfo } : null;
}
const recallableTrips = computed(
  () => new Set(trips.value.map((t) => t.key).filter((k) => !!tripRecall(k))),
);
/** ⚡ LES BOOSTS DE VITESSE (demandé) : la cible d'une tuile de voyage — le héros, une équipe
 *  (`g` + id) ou une attaque combinée pas encore toute partie (`a` + id + `:` + groupe). */
function boostTarget(key: string):
  | { kind: 'hero'; v: ActiveExpedition }
  | { kind: 'party'; id: string; v: ActiveExpedition }
  | { kind: 'attack'; id: string; a: CombinedAttack }
  | {
      kind: 'reinf' | 'return';
      pointId: string;
      members: string[];
      at: number;
      v: Pick<ActiveExpedition, 'poi' | 'midAt' | 'returnAt'>;
    }
  | {
      kind: 'hwalk';
      at: number;
      back: boolean;
      v: Pick<ActiveExpedition, 'poi' | 'midAt' | 'returnAt'>;
    }
  | null {
  // 🧝 La marche du héros (vers son poste, ou vers la base) : un aller ou un retour simple.
  const hw = heroWalkOnMap.value;
  if (hw && key === hw.id)
    return {
      kind: 'hwalk',
      at: hw.arriveAt,
      back: hw.back,
      v: hw.back
        ? { poi: hw.poi, midAt: hw.sentAt, returnAt: hw.arriveAt }
        : { poi: hw.poi, midAt: hw.arriveAt, returnAt: hw.arriveAt },
    };
  // 🛡️ Un renfort en route (`r…`) : aller simple, il arrive à `arriveAt`.
  const r = reinforcementsOnMap.value.find((x) => x.id === key);
  if (r)
    return {
      kind: 'reinf',
      pointId: r.pointId,
      members: r.members,
      at: r.arriveAt,
      v: { poi: r.poi, midAt: r.arriveAt, returnAt: r.arriveAt },
    };
  // 🏠 Un retour d'un point fixe (`h…`) : parti du point à `sentAt`, à la base à `returnAt`.
  const h = returnsOnMap.value.find((x) => x.id === key);
  if (h)
    return {
      kind: 'return',
      pointId: h.poi.id,
      members: h.members,
      at: h.returnAt,
      v: { poi: h.poi, midAt: h.sentAt, returnAt: h.returnAt },
    };
  if (key === 'hero') {
    const v = char.row?.expedition;
    return v ? { kind: 'hero', v } : null;
  }
  if (key.startsWith('g')) {
    const v = char.partyList.find((p) => p.id === key.slice(1));
    return v ? { kind: 'party', id: v.id, v } : null;
  }
  if (key.startsWith('a')) {
    const id = key.slice(1, key.lastIndexOf(':'));
    const a = char.attackList.find((x) => x.id === id);
    return a ? { kind: 'attack', id, a } : null;
  }
  return null;
}
/** ⚡ LES BOOSTS DE CHAQUE VOYAGE (demandé : sur chaque tuile de la liste, un toucher). Un
 *  voyage bloqué (armée en marche, sur place…) ou sans boost en stock n'en a pas. */
const tripBoosts = computed(() => {
  const stock = char.row?.supplies ?? {};
  const out: Record<string, BoostChoice[]> = {};
  if (!BOOST_IDS.some((id) => (stock[id] ?? 0) > 0)) return out;
  const at = now.value;
  for (const tr of trips.value) {
    const t = boostTarget(tr.key);
    if (!t) continue;
    const plan = boostChoices(stock, (min) =>
      t.kind === 'attack' ? attackBoostPlan(t.a, min, at) : voyageBoostPlan(t.v, min, at),
    );
    if ('choices' in plan && plan.choices.length) out[tr.key] = plan.choices;
  }
  return out;
});
/** ⚡🔙 La barre du voyage touché (cf. le gabarit) : seulement quand son détail sous la carte
 *  n'est pas affiché (panneau Expéditions replié) et que le panneau par-dessus est fermé. */
const focusActions = computed(() => {
  const key = focusTrip.value;
  if (!key) return null;
  const t = trips.value.find((x) => x.key === key);
  if (!t) return null;
  const recall = recallableTrips.value.has(key);
  return { key, title: t.title, recall };
});
const tripBar = computed(() => {
  const f = focusActions.value;
  if (!f || overlay.value) return null;
  return f;
});
const boostBusy = ref(false);
function boostTrip(key: string, id: BoostId) {
  const t = boostTarget(key);
  const choice = tripBoosts.value[key]?.find((c) => c.id === id);
  if (!t || !choice) return;
  const run = async () => {
    const uid = auth.user?.id;
    if (!uid || boostBusy.value) return;
    boostBusy.value = true;
    try {
      const why = await char.applySpeedBoost(
        uid,
        t.kind === 'hero'
          ? { kind: 'hero' }
          : t.kind === 'hwalk'
            ? { kind: 'hwalk', at: t.at, back: t.back }
            : 'pointId' in t
              ? { kind: t.kind, pointId: t.pointId, members: t.members, at: t.at }
              : { kind: t.kind, id: t.id },
        id,
        Date.now(),
      );
      if (why) $q.notify({ type: 'warning', message: why });
      else {
        // 🔁 La clé d'un renfort ou d'un retour porte son échéance : elle vient de changer.
        // On garde la tuile ouverte en la retrouvant par ses membres.
        if ('pointId' in t) {
          const same = (m: readonly string[]) =>
            m.length === t.members.length && m.every((x) => t.members.includes(x));
          const next = trips.value.find(
            (x) => x.key[0] === key[0] && x.poi.id === t.pointId && same(x.members),
          );
          if (next && focusTrip.value === key) focusTrip.value = next.key;
        }
      }
    } finally {
      boostBusy.value = false;
    }
  };
  // ⚠️ Des minutes seraient PERDUES (l'étape finit avant) : on le dit avant de valider.
  if (choice.lostMs > 0)
    $q.dialog({
      title: '⚡ Utiliser ce boost ?',
      message: `Le voyage finit dans ${formatDuration(choice.gainMs)} (retour compris) : le boost n'en rendra que ${formatDuration(choice.gainMs)}, ${formatDuration(choice.lostMs)} seront perdues.`,
      cancel: { label: 'Annuler', flat: true },
      ok: { label: 'Utiliser', color: 'primary', textColor: 'dark' },
    }).onOk(() => void run());
  else void run();
}
function recallTripByKey(key: string) {
  const r = tripRecall(key);
  if (r) askRecall(r.target, r.info);
}
function askRecall(target: RecallTarget | undefined, info: RecallInfo | null) {
  if (!target || !info) return;
  recallAsk.value = { target, info };
}
async function confirmRecall() {
  const ask = recallAsk.value;
  const uid = auth.user?.id;
  if (!ask || !uid || recallBusy.value) return;
  recallBusy.value = true;
  try {
    const why = await char.recallTrip(uid, ask.target, Date.now());
    if (why) $q.notify({ type: 'warning', message: why });
    recallAsk.value = null;
  } finally {
    recallBusy.value = false;
  }
}
/** 🚀 Envoie toute la sélection : les champions de la base, les miliciens, puis un envoi par
 *  lieu d'origine — les actions du store, qui refusent ce qui ne passe pas. Au premier refus
 *  on s'arrête et on dit ce qui est parti. */
async function quickSend() {
  const uid = auth.user?.id;
  const p = quickPoi.value;
  const sel = quickSel.value;
  if (!uid || !p || ctlBusy.value || !reinfCount(sel)) return;
  ctlBusy.value = true;
  let sent = 0;
  const fail = (why: string) =>
    $q.notify({
      type: 'warning',
      message: `Renfort impossible : ${why}${sent ? ` (${sent} déjà en route)` : ''}`,
    });
  try {
    // 🦸 Le héros d'abord : il prend ses 2 places avant les champions.
    if (sel.hero) {
      const why = await heroToPost(uid, p.id);
      if (why) return fail(`héros : ${why}`);
      sent++;
    }
    if (sel.champs.length) {
      const why = await char.reinforceControlPoint(uid, p.id, sel.champs, Date.now());
      if (why) return fail(why);
      sent += sel.champs.length;
    }
    if (sel.militia > 0) {
      const why = await char.sendMilitiaToControl(uid, p.id, sel.militia, Date.now());
      if (why) return fail(why);
      sent += sel.militia;
    }
    for (const [fromId, ids] of transfersByOrigin(sel)) {
      const why = await char.transferControlGarrison(
        uid,
        fromId,
        p.id,
        ids,
        Date.now(),
        heroLevel.value,
      );
      if (why) return fail(why);
      sent += ids.length;
    }
    quickId.value = null;
  } finally {
    ctlBusy.value = false;
  }
}

// ── 🏠 LA BASE, COMME UN LIEU FIXE (`BaseGarrisonSheet`) ──
const baseOpen = ref(false);
/** Les champions À LA BASE : ceux qui peuvent partir (`freeSorted`, la règle de l'envoi). */
const baseChamps = computed(() => freeSorted.value);

// 🔒 SUR LA CARTE, L'ÉCRAN NE GLISSE PAS (cf. `mapScrollLocked`) : on n'en descend que par les
// flèches ; une fenêtre ouverte depuis la carte (fiche d'un lieu…) déverrouille la page.
const mapLocked = computed(() =>
  mapScrollLocked({
    viewed: !!viewed.value,
    selected: !!selected.value,
    focusTrip: focusTrip.value !== null,
    baseOpen: baseOpen.value,
    quick: quickId.value !== null,
    // 📏 `fitMapHeight` : 0 = la carte commence trop bas pour tenir à l'écran.
    fits: mapH.value > 0,
  }),
);
let unlockScroll: (() => void) | null = null;
function applyScrollLock(on: boolean) {
  unlockScroll?.();
  unlockScroll = on && scrollEl.value ? lockPageScroll(scrollEl.value) : null;
}
watch(mapLocked, applyScrollLock, { flush: 'post' });
onMounted(() => applyScrollLock(mapLocked.value));
onUnmounted(() => applyScrollLock(false));
/** ⚫ La rangée de points sous la ville : le héros s'il est là, puis les champions présents. */
/** ⚫ La rangée de points sous la ville : le héros s'il est là, les champions présents, puis
 *  la milice en réserve de l'île (la garnison du village, signalé 2026-10-04). */
/** 🧭 PARTIS DE LA BASE, ILS Y REVIENDRONT (signalé : une équipe qui fouille des ruines
 *  disparaissait de son lieu de départ). Une sortie d'un lieu tenu y revient (`away`), pas ici.
 *  `heroIn` : le retour du héros (expédition partie de la base, ou marche vers la base), sinon
 *  `null`. Lu par les boules sous la ville ET la fiche de la base : une seule définition. */
const baseReturning = computed(() => {
  const map = char.row?.expedition_map;
  const exp = char.row?.expedition;
  const walk = heroWalk(map, now.value);
  const heroHome = !!char.row && char.heroIsHome(char.row);
  // ⚔️⏳ Réservé à la base pour une attaque combinée : il rentrera avec son groupe.
  const heroAt =
    heroHome && heroWaitingAtBase(char.attackList)
      ? heroAttackReturnAt(char.attackList)
      : heroHome
        ? null
        : exp && !exp.homeId
          ? exp.returnAt
          : walk && !walk.to
            ? walk.at
            : null;
  return {
    heroIn: heroAt === null ? null : Math.max(0, heroAt - now.value),
    members: baseReturnerList(char.advList, map?.pois ?? [], now.value).map((a) => ({
      id: a.id,
      state: 'away' as const,
      inMs: Math.max(0, (a.busyUntil ?? 0) - now.value),
    })),
  };
});
const townRow = computed(() => {
  // 🤕 À l'infirmerie : le héros blessé (rentré à la base) et les champions alités, en rouge.
  const heroHome = !!char.row && char.heroIsHome(char.row);
  const heroHurt = heroHome && heroHealIn.value > 0;
  // ⚔️⏳ Réservé pour une attaque combinée : encore là, mais pris → en orange (`coming`).
  const heroWaiting = heroHome && heroWaitingAtBase(char.attackList);
  const back = baseReturning.value;
  return townDots(
    heroHome && !heroHurt && !heroWaiting,
    baseChamps.value.length,
    char.row?.base?.militia?.home ?? 0,
    undefined,
    {
      hero: heroHurt,
      champions: char.advList.filter((a) => advUnavailableReason(a, now.value) === 'hurt').length,
    },
    {
      hero: back.heroIn !== null,
      champions: back.members.length,
    },
  );
});
const heroBaseStatus = computed(() => {
  const map = char.row?.expedition_map;
  // 🧭 En marche d'abord : blessé, il n'est « à l'infirmerie » qu'une fois arrivé (sa
  // convalescence part de son arrivée), comme un champion en route.
  const walk = heroWalk(map, now.value);
  if (walk)
    return walk.to
      ? `🧭 en route vers ${poiLabel(walk.to)}`
      : `🧭 rentre à la base · ${formatDuration(walk.at - now.value)}`;
  if (heroHealIn.value > 0) return `🤕 à l’infirmerie · encore ${formatDuration(heroHealIn.value)}`;
  const post = heroPostOf(map);
  if (post) return `🏰 posté : ${poiLabel(post)}`;
  if (heroWaitingAtBase(char.attackList)) return '⚔️ réservé pour une attaque combinée';
  if (char.heroEngaged) return '🧭 en expédition';
  return '✅ à la base — il part depuis la fiche d’un lieu';
});
/** Les lieux fixes TENUS, où l'on peut envoyer du monde. */
const baseTargets = computed(() =>
  (char.row?.expedition_map?.pois ?? [])
    .filter((p) => p.control?.owner === 'player')
    .map((p) => ({
      id: p.id,
      emo: poiEmo(p),
      label: poiLabel(p),
      control: p.control!,
    })),
);
/** Le trajet d'un départ de la base — les MÊMES règles que le store : les champions au pas
 *  d'une équipe sans le héros (`partyLegMin`), les miliciens à celui d'une équipe sans rôle ;
 *  on annonce le plus lent des deux. */
function baseLegMin(
  id: string,
  champIds: readonly string[],
  militia: number,
  hero = false,
): number {
  const p = char.row?.expedition_map?.pois.find((q) => q.id === id);
  if (!p) return 0;
  const heroMin = hero ? (heroOfferFor(p)?.min ?? 0) : 0;
  const escort = char.advList.filter((a) => champIds.includes(a.id));
  const champMin = escort.length
    ? partyLegMin(p, escort, {
        hero: false,
        travelMult: travelMult.value,
        gearSpeed: advGearRoles(escort, char.advGearStock).speed,
      })
    : 0;
  const milMin = militia > 0 ? caravanLegMin(p, [], 0, travelMult.value) : 0;
  return Math.max(champMin, milMin, heroMin);
}
async function sendFromBase(id: string, champIds: string[], militia: number, hero = false) {
  const uid = auth.user?.id;
  if (!uid || ctlBusy.value) return;
  ctlBusy.value = true;
  try {
    // 🦸 Le héros d'abord : ses 2 places sont celles que `baseSendBlocker` lui a comptées.
    if (hero) {
      const why = await heroToPost(uid, id);
      if (why) {
        $q.notify({ type: 'warning', message: `Le héros ne part pas : ${why}.` });
        return;
      }
    }
    // Les champions d'abord : ils prennent leurs places réservées, les miliciens ce qui reste
    // (`baseSendBlocker`, la règle que l'écran a déjà appliquée).
    if (champIds.length) {
      const why = await char.reinforceControlPoint(uid, id, champIds, Date.now());
      if (why) {
        $q.notify({ type: 'warning', message: `Renfort impossible : ${why}` });
        return;
      }
    }
    if (militia > 0) {
      const why = await char.sendMilitiaToControl(uid, id, militia, Date.now());
      if (why) {
        $q.notify({
          type: 'warning',
          message: champIds.length
            ? `Champions partis, mais pas les miliciens : ${why}`
            : `Renfort impossible : ${why}`,
        });
        return;
      }
    }
    baseOpen.value = false;
  } finally {
    ctlBusy.value = false;
  }
}

/** ⚔️ Toucher une attaque dans la liste = la toucher sur la carte, plus une aura pour la
 *  retrouver (demandé). */
function openAttack(p: Poi) {
  openFromList(p);
  focusArmy.value = p.id;
}
function openFromList(p: Poi) {
  panToPoi(p);
  selectPoi(p);
}

function selectPoi(p: Poi) {
  // L'aura d'une armée ne suit que tant qu'on la regarde.
  if (p.id !== focusArmy.value) focusArmy.value = null;
  // ⚠️ On sélectionne MÊME si le héros est en expédition : un convoi part sans lui.
  // Ce qui est ouvert ou non se décide dans la feuille, via `poiOffers`.
  selected.value = p;
  // Un seul affichage ouvert à la fois : le lieu referme les tuiles et le voyage touché.
  overlay.value = null;
  focusTrip.value = null;
  // ⚠️ La carte occupe 62vh et la feuille vit SOUS elle, dans le flux : sur un téléphone
  // elle s'ouvre donc hors écran, et cliquer un lieu semble ne rien faire.
  void nextTick(() => sheetEl.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
}

// % de victoire (Monte-Carlo) contre l'adversaire du POI.
const winPct = computed(() => {
  const p = selected.value;
  if (!p || HARVEST_TYPES.has(p.type) || p.type === 'arena') return 100; // récolte : ses gardes se jugent au 🎯 de l’équipe
  const foe = poiCombatant(p.level, p.type);
  let w = 0;
  for (let s = 0; s < 40; s++)
    if (simulateCombat(fighter.value, foe, { seed: s * 131 + 5, goldOnWin: 0 }).win) w++;
  return Math.round((w / 40) * 100);
});
// Arène : estimation du nombre de vagues tenues (moyenne Monte-Carlo).
const arenaWaves = computed(() => {
  const p = selected.value;
  if (!p || p.type !== 'arena') return 0;
  let sum = 0;
  for (let s = 0; s < 24; s++) sum += simulateArena(fighter.value, p.level, s * 977 + 3);
  return Math.round(sum / 24);
});
/**
 * 🗂️ LES CARACTÉRISTIQUES D'UN LIEU, légendées, pour la fiche (demandé : « toutes ses infos
 * dans une grande tuile »). ⚠️ AUCUNE RÈGLE ICI : chaque valeur est lue dans un `computed`
 * déjà présent (le même que l'envoi applique) — on ne fait que les RANGER. Deux valeurs
 * dynamiques suivent la composition de l'équipe (aller-retour et réussite).
 */
const poiFacts = computed<PoiFact[]>(() => {
  const p = selected.value;
  if (!p) return [];
  const out: PoiFact[] = [];
  const rift = selectedRift.value;
  const band = selectedWarband.value;
  const guard = selectedGuard.value;
  // 👾 Faction et nombre d'ennemis vivent sur la ligne sous le nom (`poiSub`).
  const force = selectedForce.value;
  // 💰 CE QU'ON RAMÈNE, EN QUANTITÉ (v0.1265, demandé : « pas la production, juste la quantité
  // récupérable ») — la récolte + ce que portent les gardes (`poiHaulPreview`, les MÊMES
  // fonctions que la résolution). Le détail (filon, bourses) passe dans l'info-bulle. Ce
  // qu'ajoute l'équipe (bâts 🧺, porteurs 🐫) : la base, puis « avec cette équipe »
  // (`poiTeamHaul`). Une faille
  // l'annonce déjà (« Si refermée »).
  if (!rift) pushHaul(out, p, force ?? null);
  // 🎓 L'XP QU'IL RAPPORTE (demandé) : par champion tant que l'équipe n'est pas composée, puis
  // ce que touche l'équipe cochée — la somme des chiffres de ses tuiles (`partyXp`).
  if (partyTarget.value) out.push(xpFact(p));
  // 🏅 Le meilleur titre de vétérance de l'équipe (carnet de vocation) — titre seul, jamais
  // cumulé : un seul, celui du plus grand nombre de victoires.
  const vetFact = vetFactOf(partyAdvs.value);
  if (vetFact) out.push(vetFact);
  // 🐺 La bête d'une tanière a une force FIXE : on peut l'attaquer en surnombre.
  if (force && p.type === 'den')
    out.push({
      icon: '🐺',
      label: 'Force de la bête',
      value: `≈ ${force.size} champions`,
      title:
        'Une seule bête, de force fixe : envoie autant de champions que tu veux (l’XP se partage entre eux)',
    });
  if (force) {
    const l = forceLootPreview(p, force);
    if (l.supplies)
      out.push({
        icon: '🎒',
        label: 'Consommables',
        value: `~${l.supplies.toFixed(1).replace('.', ',')}`,
        title: 'Ce qu’on dépèce sur les bêtes abattues, en moyenne',
      });
  }
  // ⚔️ Déjà attaqué : ce qu'il rapporte suffit — trajets, % et échéances servaient à l'envoi.
  if (engagedTrip.value) {
    if (rift)
      out.push({
        icon: '💠',
        label: 'Si refermée',
        value: `~${rift.clearMana}`,
        title: 'Mana si tu la refermes — gardien compris',
      });
    return out;
  }
  if (rift) {
    out.push({
      icon: '⏳',
      label: 'Déborde dans',
      value: formatDuration(rift.overflowIn),
      title:
        "À maturité, elle déborde : embuscade autour d'elle deux jours, armée vers ta base, mine de mana",
    });
    out.push({
      icon: '💠',
      label: 'Si refermée',
      value: `~${rift.clearMana}`,
      title: 'Mana si tu la refermes — gardien compris',
    });
    // ⬆️ Au-dessus du joueur (v0.980) : le rang peut être le même en début de partie.
    if (p.level > heroLevel.value)
      out.push({
        icon: '⬆️',
        label: 'Au-dessus de toi',
        value: `+${p.level - heroLevel.value} niv.`,
        cls: 'warn',
        title: 'Faille au-dessus de ton niveau : plus dure, et plus de mana',
      });
  }
  if (band) {
    out.push(
      'army' in band
        ? {
            icon: '⏳',
            label: 'Arrive dans',
            value: formatDuration(band.gone),
            cls: 'warn',
            title: `Elle attaquera ${band.target} à son arrivée : il faut la croiser avant`,
          }
        : {
            icon: '⏳',
            label: 'Disparaît dans',
            value: formatDuration(band.gone),
            title: 'Passé ce délai elle a rejoint son armée : plus rien à intercepter',
          },
    );
  }
  // Le héros seul.
  if (offers.value.hero && !partyTarget.value) {
    out.push({
      icon: '⏱️',
      label: 'Trajet',
      value: formatDurationMin(roundTripMin(p)),
      go: true,
      title: 'Aller-retour du héros',
    });
    if (p.type === 'arena')
      out.push({
        icon: '🌊',
        label: 'Vagues',
        value: `~${arenaWaves.value}`,
        go: true,
        title: 'Vagues tenues',
      });
    else if (!HARVEST_TYPES.has(p.type))
      out.push({
        icon: '🎯',
        label: 'Réussite',
        value: `${winPct.value} %`,
        go: true,
        title: 'Chance de réussite du héros seul',
        cls: winClass(winPct.value),
      });
  }
  // L'équipe.
  if (partyTarget.value) {
    const leg = (min: number, title: string) =>
      partySize.value
        ? { value: formatDurationMin(min), title }
        : { value: '—', cls: 'dim', title: 'Compose ton équipe pour le connaître' };
    // 🏰 Un point fixe : si l'équipe le prend, elle y RESTE — un aller-retour ne dirait rien.
    // Le retour ne concerne que ceux qui rentrent (`controlReturnNote`).
    if (p.type === 'control')
      out.push(
        {
          icon: '🚶',
          label: 'Aller',
          go: true,
          ...leg(partyLeg.value, 'Temps pour atteindre le point'),
        },
        {
          icon: '↩️',
          label: 'Retour',
          go: true,
          ...leg(partyLeg.value, controlReturnNote.value ?? ''),
          ...(partySize.value
            ? combined.value
              ? {
                  value: 'par groupe',
                  title: 'Chaque groupe rentre chez lui, avec son propre temps — voir le plan',
                }
              : { value: controlReturnValue(partyLeg.value, partyWonLeg.value) }
            : {}),
        },
      );
    else if (band)
      // ⚔️ Une interception se joue à l'ALLER : « arrive-t-on avant elle ? ». Le retour ne
      // compte pas (2026-11-20, signalé : « on compare le temps de l'armée à l'aller-retour »).
      // `partyLeg` est l'aller jusqu'au point où on la croise ; en orange s'il est trop tard
      // (`partyLate`, la règle de l'envoi), à côté de « ⏳ Arrive dans ».
      out.push({
        icon: '🚶',
        label: 'Rencontre dans',
        go: true,
        ...leg(partyLeg.value, 'Temps pour croiser l’armée — le retour ne compte pas'),
        ...(partySize.value && partyLate.value ? { cls: 'warn' } : {}),
      });
    else
      out.push({
        icon: '⏱️',
        label: 'Trajet',
        go: true,
        ...leg(partyMin.value, 'Aller-retour de l’équipe'),
      });
    // 💎 Un filon : le temps d'extraction dépend du nombre de champions — c'est tout son choix.
    if (p.type === 'vein') {
      const n = Math.max(1, partyAdvs.value.length);
      out.push({
        icon: '⛏️',
        label: 'Extraction',
        value: formatDurationMin(veinDwellMs(n) / 60_000),
        title: `Sur place : ${formatDurationMin(veinDwellMs(1) / 60_000)} seul, ${formatDurationMin(veinDwellMs(2) / 60_000)} à deux, ${formatDurationMin(veinDwellMs(3) / 60_000)} à trois — la réserve est la même`,
      });
    }
    // 🛣️ Une équipe SANS le héros sur un lieu de récolte : les gardes et la route à part
    // (2026-09-29, décision de l'utilisateur) — un seul % mêlait deux risques qui ne se
    // paient pas pareil. Aller perdu = demi-tour sans rien, retour perdu = une part du butin.
    const route = partyRoute.value;
    // 📌 RÉSERVÉES DÈS QUE LA ROUTE SE JOUERA (demandé : cocher un champion faisait apparaître
    // ces pastilles et décalait tout l'écran vers le bas) : sans équipe, « — » à leur place.
    const roadPlays = HARVEST_TYPES.has(p.type) && !partyHeroOn.value && !rift && !band;
    if (!route && roadPlays) {
      const dash = { value: '—', cls: 'dim', title: 'Compose ton équipe pour le connaître' };
      if (guard) out.push({ icon: '🎯', label: 'Gardes', go: true, ...dash });
      out.push({
        icon: '🛣️',
        label: p.perilous || p.riftPeril || p.nestPeril ? 'Route dangereuse' : 'Route',
        go: true,
        ...dash,
      });
      if (!combined.value) out.push({ icon: '🔙', label: 'Demi-tour', ...dash });
    } else if (route) {
      const gw = partyGuardWin.value;
      if (guard)
        out.push({
          icon: '🎯',
          label: 'Gardes',
          value: gw === null ? '—' : `${Math.round(gw * 100)} %`,
          go: true,
          title: 'Chance d’abattre les gardes du lieu, une fois arrivé',
          cls: gw === null ? 'dim' : winClass(Math.round(gw * 100)),
        });
      const clear = Math.round(route.clear * 100);
      const back = Math.round(route.turnBack * 100);
      out.push({
        icon: '🛣️',
        label: p.perilous || p.riftPeril || p.nestPeril ? 'Route dangereuse' : 'Route',
        value: `${clear} % sûre`,
        go: true,
        // 🔙⚔️ Une attaque combinée ne fait jamais demi-tour : ses groupes ne se réunissent qu'au
        // lieu. Une embuscade perdue en chemin ne coûte qu'une part du butin.
        title: combined.value
          ? `${clear} % des trajets sans embuscade perdue · attaque combinée : jamais de demi-tour, une embuscade perdue en chemin coûte une part du butin.`
          : `${clear} % des trajets sans embuscade perdue · ${back} % font demi-tour à l’aller (lieu jamais atteint, blessés à l’infirmerie) · au retour, une embuscade perdue coûte une part du butin. Plus de champions, mieux la route tient.`,
        cls: winClass(clear),
      });
      // Toujours affiché hors attaque combinée (jamais de demi-tour) : la pastille ne doit pas
      // apparaître ni disparaître au gré des champions cochés.
      if (!combined.value)
        out.push({
          icon: '🔙',
          label: 'Demi-tour',
          value: `${back} %`,
          title:
            'Embuscade perdue à l’aller : l’équipe rentre avec ses blessés, sans atteindre le lieu',
          cls: winClass(100 - back),
        });
    } else if (teamOnly.value || guard)
      out.push(
        partyWin.value === null
          ? {
              icon: '🎯',
              label: rift ? 'Fermeture' : 'Réussite',
              value: '—',
              cls: 'dim',
              go: true,
              title: 'Compose ton équipe pour la connaître',
            }
          : {
              icon: '🎯',
              label: rift ? 'Fermeture' : 'Réussite',
              value: `${partyWin.value} %`,
              go: true,
              title: rift ? 'Chance de refermer la faille' : 'Chance de réussite de l’équipe',
              cls: winClass(partyWin.value),
            },
      );
  }
  // 🏰👥 La forteresse ennemie : la réussite si TOUS les champions et le héros s'y mettaient.
  if (fortressAllWin.value !== null)
    out.push({
      icon: '👥',
      label: 'Tous réunis',
      value: `${fortressAllWin.value} %`,
      title: 'Chance de la prendre avec tous tes champions et ton héros',
      cls: winClass(fortressAllWin.value),
    });
  return out;
});
/** 🎓 La pastille d'XP de la fiche : `poiXpOffer` (une équipe de référence au plafond du
 *  Panthéon) sans équipe, puis l'XP annoncée de chaque champion coché, additionnée. */
function xpFact(p: Poi): PoiFact {
  const hero = !!partyHeroOn.value;
  const each = poiXpOffer(p, Math.max(1, char.pantheonLevel), char.pantheonLevel, hero);
  const base = `Si le lieu est pris : ~${each} XP par champion (équipe de ${XP_TEAM_REF}, au plafond du Panthéon). Plus nombreux, ils se la partagent ; en retard, ils apprennent plus ; les ennemis abattus s’y ajoutent.${hero ? '' : ' Sans le héros, +25 %.'}`;
  const ids = partyEscort.value;
  if (!ids.length) return { icon: '🎓', label: 'XP', value: `~${each} / champion`, title: base };
  const team = ids.reduce((s, id) => s + (partyXp.value[id]?.xp ?? 0), 0);
  return {
    icon: '🎓',
    label: 'XP de l’équipe',
    value: `+${team}`,
    title: `Ce que touche l’équipe cochée, pondéré par sa chance de réussite (le détail est sur chaque tuile). ${base}`,
  };
}
/** 📌 La tuile touchée reste sous le doigt quand la fiche au-dessus change de hauteur
 *  (`holdPosition`). Après le rendu, puis une fois les apports recalculés. */
function anchorPick(e: MouseEvent) {
  const el = (e.target as HTMLElement | null)?.closest('button');
  if (!el) return;
  const restore = holdPosition(el);
  requestAnimationFrame(restore);
  setTimeout(restore, 300);
}
/** ⏱️🎯 Ce que la barre d'envoi collante garde EN PERMANENCE sous les yeux : les pastilles
 *  `go` de la fiche — trajet (aller/retour d'un point fixe) et réussite (fermeture, gardes,
 *  route). Les mêmes pour le héros seul et pour l'équipe : `poiFacts` ne pousse que celles du
 *  mode affiché. Sans équipe, elles valent « — » à leur place (rien ne saute à l'écran). */
const sendOdds = computed(() => poiFacts.value.filter((f) => f.go));
/** 💰 La QUANTITÉ ramenée si le lieu est pris, puis le bonus à part. Sans équipe composée on
 *  compte au pas du héros (on compare deux lieux avant de choisir qui part) ; le chiffre se
 *  recale sur l'équipe dès qu'elle est composée. Le niveau est celui que la récolte applique. */
function pushHaul(out: PoiFact[], p: Poi, force: Parameters<typeof forceLootPreview>[1] | null) {
  const heroGoes = partyTarget.value && partySize.value ? partyHeroOn.value : true;
  const playerLevel = heroGoes ? progressionLevel.value : heroLevel.value;
  // 🌗 La condition d'île du moment : l'envoi la lit à son heure, la fiche l'annonce.
  const conditionMult = condFx.value.goldOf(p.type);
  const base = poiHaulPreview(p, { playerLevel, heroGoes, conditionMult });
  const txt = formatHaul(base);
  if (!txt) return;
  const detail: string[] = [];
  const filon = p.type === 'mine' ? harvestGold(p, playerLevel, conditionMult) : 0;
  const bourses = force ? forceLootPreview(p, force).gold : 0;
  if (filon && bourses)
    detail.push(
      `filon ${filon.toLocaleString('fr-FR')} 🪙 + bourses des gardes ${bourses.toLocaleString('fr-FR')} 🪙`,
    );
  // 🧮 Équipe composée : la base PUIS ce que CETTE équipe ramène (demandé : « voir la récolte
  // de base et celle récupérée avec les effectifs en question »). `poiTeamHaul` = base + le
  // bonus des bâts/porteurs, les règles de la résolution — aucune de plus ici.
  const team =
    partyTarget.value && partySize.value
      ? poiTeamHaul(p, {
          playerLevel,
          heroGoes,
          escort: partyAdvs.value,
          kit: partyRoad.value,
          conditionMult,
        })
      : null;
  const totalTxt = team ? formatHaul(team.total) : '';
  const boosted = !!team && totalTxt !== txt;
  out.push({
    icon: '💰',
    label: boosted ? 'Récolte de base' : 'À récupérer',
    value: txt,
    title: ['Ce que tu ramènes si le lieu est pris (hors aléas de la route)', ...detail].join(
      ' — ',
    ),
  });
  if (boosted)
    out.push({
      icon: '🎒',
      label: 'Avec cette équipe',
      value: totalTxt,
      cls: 'wp-good',
      title: `Bâts 🧺, porteurs 🐫 et pièces de cargaison compris — ${formatHaul(team.bonus, '+')}`,
    });
  // 🐫 Une compétence de cargaison présente qui ne change RIEN ici : on le dit, sinon « ramène
  // plus » sur la tuile du champion se lit comme une promesse trahie en silence.
  if (team?.idleHaul)
    out.push({
      icon: '🐫',
      label: 'Porteurs',
      value: 'sans effet ici',
      cls: 'dim',
      title: heroGoes
        ? 'L’énergie ne suit que les bâts 🧺, jamais les porteurs'
        : 'L’énergie ramenée par une équipe ne dépasse jamais sa base : les porteurs n’y ajoutent rien',
    });
}
/**
 * ⚠️ DES PROPS À IDENTITÉ STABLE pour `MapPoiLayer` : ces trois listes dépendent de `now`
 * (qui tique à la seconde), mais leur CONTENU ne change qu'à un départ, un retour ou au recul
 * du brouillard. En chaîne d'ids (primitive, comparée par valeur) ou via `stableBy` (même
 * référence tant que la clé ne bouge pas), le calque des lieux ne se re-rend plus à chaque tick.
 */
function stableBy<T>(src: () => T, key: (v: T) => string) {
  let lastKey: string | null = null;
  let last: T;
  return computed(() => {
    const v = src();
    const k = key(v);
    if (k === lastKey) return last;
    lastKey = k;
    last = v;
    return v;
  });
}
const dimmedKey = computed(() =>
  mapPois.value
    .filter(dimmed)
    .map((p) => p.id)
    .join('|'),
);
const veiledKey = computed(() =>
  fogPlan.value
    ? mapPois.value
        .filter((p) => underFog(p, TOWN, fogR.value))
        .map((p) => p.id)
        .join('|')
    : '',
);
/** ⚔️ LE LIEU SÉLECTIONNÉ EST DÉJÀ ATTAQUÉ : c'est la cible dessinée d'un voyage en cours
 *  (héros ou équipe). La fiche se réduit alors (demandé) : qui y est, quand il rentre, ce
 *  qu'il rapporte. ⚠️ Mêmes listes que les cibles DESSINÉES : un lieu non terrassé revenu
 *  sur la carte dès le rapport est de nouveau un lieu ordinaire, réattaquable. */
/** ⚔️ ATTAQUER PLUSIEURS FOIS À LA FOIS (demandé) : combien d'équipes marchent déjà sur le
 *  lieu choisi — il reste attaquable, la première qui le prend l'emporte, les suivantes
 *  arrivent trop tard (`supersedeLate`). */
const marchingNote = computed(() => {
  const p = selected.value;
  if (!p) return null;
  const t = now.value;
  const a = active.value;
  const n =
    char.partyList.filter((g) => !g.wingOf && g.poi.id === p.id && t < g.midAt).length +
    (a && a.poi.id === p.id && t < a.midAt ? 1 : 0);
  if (!n) return null;
  return (
    (n > 1 ? `${n} équipes y marchent déjà` : 'Une équipe y marche déjà') +
    ' — tu peux en envoyer une autre : la première qui le prend l’emporte, les suivantes arrivent trop tard.'
  );
});
/** 🔍 Qui est sur le lieu choisi (héros et équipes), en récolte ou en chemin (`crewOnSite`).
 *  Seulement là où l'on reste sur place (filon, ruines…) : ailleurs, le combat se règle à
 *  l'arrivée et la fiche dit déjà qu'une équipe y est partie. */
const siteCrew = computed(() => {
  const p = selected.value;
  if (!p || dwellMsFor(p, 1) <= 0) return null;
  const a = active.value;
  return crewOnSite([...(a ? [{ ...a, hero: true }] : []), ...char.partyList], p.id, now.value);
});
const siteCells = computed(() => {
  const s = siteCrew.value;
  if (!s || (!s.hero && !s.members.length)) return [];
  return garrisonStrip({ hero: s.hero, members: s.members, free: 0, readonly: true, selected: [] });
});
const siteTitle = computed(() => {
  const s = siteCrew.value;
  const n = (s?.members.length ?? 0) + (s?.hero ? 1 : 0);
  const searching = s && [s.hero, ...s.members].some((m) => m?.state === 'search');
  return `${searching ? '🔍 En récolte ici' : '🧭 En route vers ce lieu'} · ${n}`;
});
const engagedTrip = computed(() => {
  const p = selected.value;
  if (!p) return null;
  // 🏰 Un lieu qu’on TIENT n’est pas « déjà attaqué » (signalé : après une prise, le héros
  // qui rentre faisait cacher toute la fiche — garnison, production, renforts).
  if (liveControl.value?.owner === 'player') return null;
  const t = now.value;
  const back = (midAt: number, returnAt: number) =>
    (t >= midAt ? 'sur le retour' : 'en route') +
    ', de retour en ville dans ' +
    formatDuration(Math.max(0, returnAt - t));
  const a = active.value;
  if (a && a.poi.id === p.id && voyageTargetShown(a, t) && t < a.returnAt)
    return 'Ton héros y est parti — ' + back(a.midAt, a.returnAt);
  const v = travelTargets.value.find((x) => x.poi.id === p.id);
  const g = v ? char.partyList.find((x) => x.id === v.id) : null;
  if (g) return 'Une équipe y est partie — ' + back(g.midAt, g.returnAt);
  return v ? 'Une équipe y est partie' : null;
});
const travelTargets = stableBy(
  () =>
    travelersOnMap.value
      .filter((v) => v.kind !== 'reinf') // le point tenu est déjà dessiné par MapPoiLayer
      // 🏰 Un lieu FIXE encore sur la carte (pris et tenu) se dessine lui-même : sa cible,
      // marquée terrassée, le grisait et le barrait tant que l'équipe rentrait (signalé).
      .filter((v) => !fixedOnMap(v.poi))
      // 🗺️ Un lieu non terrassé est REVENU sur la carte dès le rapport : ne pas le redessiner.
      .filter((v) => !hiddenTargets.value.has(v.id))
      .map((v) => ({ id: v.id, poi: v.poi, kind: v.kind })),
  (l) => l.map((v) => v.id).join('|'),
);

// Avant-poste : débloque les expéditions + réduit les trajets.
const outpostBuilt = computed(() => expeditionsUnlocked(char.row?.buildings ?? []));
// 🗼 Les tours de guet tenues raccourcissent les trajets APRÈS l'Avant-poste.
const travelMult = computed(
  () =>
    travelTimeMult(char.row?.buildings ?? []) *
    controlTravelMult(char.row?.expedition_map, now.value),
);
/** Aller-retour du héros seul. 🧝 Posté sur un lieu tenu, il part de son poste et y revient
 *  (même règle que le store, `expeditionFromPost` + `legFromSpot`). */
const roundTripMin = (p: Poi) => {
  const legOf = (q: Poi) => travelOneWayMin(poiTravelLevel(q), q.distNorm) * travelMult.value;
  const post = heroPostOf(char.row?.expedition_map);
  return Math.round((post ? legFromSpot(p, post, legOf) : legOf(p)) * 2);
};
/** Ce qu’un lieu rapporte, en quelques mots, sur la ligne sous son nom (le détail chiffré
 *  vit dans les pastilles : filon, bourses, mana si refermée…).
 *  ⚠️ `Record<PoiType, …>` et non une chaîne de `if` avec un cas par défaut : c’est ce
 *  défaut-là qui a fait annoncer « pièce de set + pierres » pour une ÉPAVE (v0.680), puis
 *  pour une FAILLE et une MINE DE MANA. Ajouter un POI sans dire ce qu’il donne casse
 *  désormais la compilation, au lieu de mentir en silence. */
const POI_RESOURCE: Record<PoiType, (p: Poi) => string> = {
  mine: () => 'or 🪙',
  well: () => 'énergie ⚡',
  shrine: () => 'pierres d’invocation 🔮',
  archive: () => 'clés 🗝️',
  wreck: () => 'plus rien',
  mana_mine: () => 'mana 💠',
  // ⚔️ Camp / repaire : la ressource de SA faction + ses sceaux d'objet (`campRewardLabel`,
  // écrit et testé à côté de la règle du butin).
  camp: (p) => campRewardLabel(p),
  lair: (p) => campRewardLabel(p),
  arena: () => 'objets + pierres 🔮 selon les vagues',
  rift: () => 'mana 💠',
  // ⚠️ Seules les armées de FAILLE rendent du mana ; les autres, le butin de leur faction.
  warband: (p) =>
    p.convoy
      ? 'or 🪙 · la forteresse n’est pas renforcée'
      : p.army
        ? `${p.army.rift ? 'mana 💠' : FACTION_LOOT_LABEL[p.army.faction]} · chaque ennemi abattu n’attaquera pas`
        : 'mana 💠 · siège non renforcé',
  ruins: (p) => (ruinsSealKind(p) === 'champion' ? 'sceaux de champion 🔱' : 'sceaux d’objet ⚜️'),
  fallen: () => 'consommables 🎒',
  den: () => 'beaucoup d’XP · consommables 🎒',
  plunder: () => 'beaucoup d’or 🪙',
  vein: () => 'mana 💠 · 1 à 3 champions, plus vite à plusieurs',
  control: (p) =>
    p.control
      ? p.control.owner === 'player'
        ? `${CONTROL_YIELD[p.control.kind]} tant que tu le tiens`
        : p.control.kind === 'citadel' ||
            p.control.kind === 'objective' ||
            p.control.kind === 'fortress'
          ? `à abattre · ${CONTROL_YIELD[p.control.kind]}`
          : `à prendre · ${CONTROL_YIELD[p.control.kind]}`
      : '',
};
/** La ligne sous le nom : les ennemis (faction × nombre) et la ressource. */
const poiSub = computed(() => {
  const p = selected.value;
  if (!p) return { foe: '', res: '' };
  const rift = selectedRift.value;
  const band = selectedWarband.value;
  const faction =
    rift?.faction ?? band?.faction ?? selectedCamp.value?.faction ?? selectedGuard.value?.faction;
  const force = selectedForce.value;
  const count = rift
    ? `${rift.foes}/${rift.maxFoes}${rift.slain ? ` · ⚔️ ${rift.slain} déjà tués` : ''}`
    : band
      ? String(band.size)
      : force
        ? String(campBodyCount(force))
        : '';
  const foe = faction
    ? `${FACTION_EMOJI[faction]} ${FACTION_LABEL[faction]}${count ? ` ×${count}` : ''}`
    : '';
  return { foe, res: POI_RESOURCE[p.type](p) };
});

const canSend = computed(
  () =>
    !!selected.value &&
    !heroUnavailable.value &&
    !!char.row &&
    progress.ready.value &&
    outpostBuilt.value,
);
const sendLabel = computed(() => {
  if (!selected.value) return 'Envoyer';
  if (!outpostBuilt.value) return '🧭 Construis un Avant-poste d’abord';
  return 'Envoyer le héros';
});

/** 🏰 UN SIÈGE ÉCHU SE TRANCHE AUSSI ICI (défaut du 2026-09-27) : on arrive souvent sur la
 *  carte directement (notification « héros rentré »), sans passer par l'Aventure qui tranchait
 *  seule les sièges. On renvoyait alors tout le monde AVANT que le siège ne soit tranché, et
 *  il se jouait sans défenseurs. On le tranche donc avant de régler les retours et avant tout
 *  départ ; l'issue ne se dit pas ici (elle spoilerait le rejeu, qui s'ouvre sur la base). */
async function settleDueSiege() {
  const uid = auth.user?.id;
  const raid = char.row?.base?.raid;
  if (!uid || !raid || Date.now() < raid.arrivesAt || !progress.ready.value) return;
  const r = await char.baseTick(uid, Date.now(), {
    playerLevel: heroLevel.value,
    activeDays7: progress.activeDaysInLast(7),
    globalXp: progress.energyEarned.value,
    hero: fighter.value,
  });
  if (r.report)
    $q.notify({ type: 'info', message: '⚔️ L’assaut a eu lieu — revois-le sur ta base.' });
}

async function send() {
  const uid = auth.user?.id;
  const p = selected.value;
  if (!uid || !p || !canSend.value) return;
  await settleDueSiege();
  try {
    await char.expeSend(uid, p, fighter.value, Date.now(), progressionLevel.value);
    selected.value = null;
  } catch (e) {
    $q.notify({ type: 'warning', message: e instanceof Error ? e.message : 'Échec de l’envoi.' });
  }
}

/** Encaisse le rapport ouvert. La CÉLÉBRATION est ici et non au retour : le butin se
 *  découvre au moment où on le prend, pas pendant qu'on regardait ailleurs. */
async function doClaim() {
  const uid = auth.user?.id;
  const m = lastOutcome.value;
  if (!uid || !m) return;
  const done = await char.expeClaim(uid, m.id, Date.now());
  collectOpen.value = false;
  if (!done) return;
  advXpFx.show(done.advTracks);
  celebrateTopDrop(done);
}
/** Éclat du meilleur objet ramené, s'il est de rang primordial. */
function celebrateTopDrop(done: ExpeditionMessage) {
  const drops = done.items && done.items.length ? done.items : done.item ? [done.item] : [];
  const rk = (r: string) => RARITY_RANK[r as keyof typeof RARITY_RANK] ?? 0;
  const top = drops.slice().sort((a, b) => rk(b.rarity) - rk(a.rarity))[0];
  if (top && rk(top.rarity) >= 7)
    gameFx.celebrate({
      kind: 'drop',
      emoji: top.emoji,
      title: `Butin ${gradeLabel(top)} !`,
      subtitle:
        drops.length > 1
          ? `${top.name} (+${drops.length - 1} autre${drops.length > 2 ? 's' : ''})`
          : top.name,
      rarity: fxRarity(top.rarity),
    });
}

// Écran de chargement thématique bref à l'ouverture de la carte (immersion).
const {
  partyGain,
  partyRoadGain,
  partyHealGain,
  partyTripDelta,
  partyHaulDelta,
  supplyHaulDelta,
  stayCap,
  stayHold,
  stayHoldOf,
  stayIds,
  stayChoice,
  toggleStay,
  partyHeroStay,
  heroStays,
  heroStayChoice,
  combined,
  wingPlan,
  combinedBlock,
  originOptions,
  heroOriginId,
  partyGroups,
  partyPoolSorted,
  interceptWarn,
  partyLate,
  lateMembers,
  lateAsk,
  partyHero,
  partyEscort,
  partyAdvs,
  partyLeadId,
  showBlocked,
  partyBlocked,
  partyHeroBlock,
  heroPickShown,
  partyHeroOn,
  partySize,
  supplyRows,
  toggleSupply,
  partyRoad,
  partyWin,
  partyBattleView,
  fortressAllWin,
  allInWin,
  partyGuardWin,
  partyRoute,
  partyLeg,
  partyWonLeg,
  partyMin,
  partyRisk,
  partySendBlock,
  canSendPartyNow,
  partyMax,
  partyXpSplit,
  partyMaxedCount,
  partyXp,
  partyLowXp,
  togglePartyAdv,
  togglePartyGroup,
  partyGroupState,
  heroPostedAt,
  partyAllIds,
  partyAllOn,
  partyAllHero,
  togglePartyAll,
  partySendLabel,
  doSendParty,
  prefillTeam,
  lastTeam,
  lastTeamLabel,
  lastTeamNote,
  restoreTeam,
} = useExpeditionParty({
  selected,
  now,
  coarseNow,
  heroLevel,
  progressionLevel,
  fighter,
  heroHealIn,
  outpostBuilt,
  travelMult,
  roadCtx,
  compCtx,
  base,
  incoming,
  raidAt,
  heroDefendsNow,
  freeStable,
  freeSorted,
  cap,
  partyTarget,
  teamOnly,
  selectedRift,
  progressReady: progress.ready,
  settleDueSiege,
});
/** 🏰🎯 LA CHANCE DE PRENDRE LA FORTERESSE, sous son fort sur la carte (demandé) : le même
 *  « 👥 Tous réunis » que sa fiche (`allInWin` : tous les champions et le héros), sans avoir à
 *  la toucher. « id:% » joints par « | », pour ne redessiner le calque que s'il change. */
const fortressOddsKey = computed(() =>
  placePois.value
    .map((p) => {
      const w = allInWin(p);
      return w === null ? '' : `${p.id}:${w}`;
    })
    .filter(Boolean)
    .join('|'),
);
/** 🪄 Les lieux que le planificateur peut proposer : ceux où une ÉQUIPE peut aller (mêmes règles
 *  que le grisage, `dimmed`), sans voyage déjà en route vers eux. ⚠️ Les lieux fixes ennemis (hors
 *  forteresse, `plannableControl`) y figurent, mais le planificateur ne les PROPOSE que si sa
 *  pastille « 🏰 Points ennemis » est allumée (les prendre poste des champions : un choix du
 *  joueur). les armées en marche (`armyPois`) y figurent aussi, mais le planificateur ne les propose que
 *  si sa pastille « ⚔️ Armées en marche » est allumée (le rendez-vous se calcule comme à l'envoi,
 *  `plannedMeet`). */
const plannerTargets = computed(() => {
  const busy = new Set(travelersOnMap.value.map((v) => v.poi.id));
  // 🧝 Le héros parti SEUL n'est pas dans `travelersOnMap` (il se dessine à part) : son lieu
  // est attaqué tout autant (2026-10-16, signalé : « ne pas proposer d'attaques sur des lieux en
  // cours d'attaque »).
  const a = active.value;
  if (a && coarseNow.value < a.returnAt) busy.add(a.poi.id);
  return [...placePois.value, ...armyPois.value].filter(
    (p) =>
      PARTY_TARGETS.has(p.type) &&
      (p.type !== 'control' || plannableControl(p)) &&
      !busy.has(p.id) &&
      !dimmed(p),
  );
});
const planner = useExpeditionPlanner({
  targets: plannerTargets,
  freeStable,
  now,
  coarseNow,
  heroLevel,
  progressionLevel,
  fighter,
  heroHealIn,
  outpostBuilt,
  travelMult,
  roadCtx,
  base,
  cap,
  settleDueSiege,
});
/** Pourquoi la répartition est grisée : personne n'est libre à déplacer. */
const repartBlockedWhy =
  'Personne à répartir : ton héros et tous tes champions sont en route, à l’infirmerie ou retenus ailleurs. Le bouton revient dès que l’un d’eux est libre.';
// Le panneau ouvert se referme si plus personne n'est libre (son rond passe au gris).
/** 🔎 Une proposition du planificateur ouverte « comme un envoi manuel » (demandé) : le lieu
 *  s'affiche avec l'équipe proposée déjà cochée — champions (garnisons comprises : plusieurs
 *  départs redonnent l'attaque combinée), héros et consommables — pour les ajuster avant de
 *  lancer depuis la fiche. Le lieu est relu sur la carte : la proposition peut être ancienne. */
function openPlannedRow(r: PlannerRow) {
  const groups = r.wings ?? [{ advs: r.advs, hero: r.hero }];
  const p = char.row?.expedition_map?.pois.find((x) => x.id === r.poi.id) ?? r.poi;
  prefillTeam({
    poiId: p.id,
    advs: groups.flatMap((g) => g.advs.map((a) => a.id)),
    hero: groups.some((g) => g.hero),
    supplies: r.supplies,
  });
  openFromList(p);
}
watch(planner.anyForceFree, (ok) => {
  if (!ok && overlay.value === 'repart') overlay.value = null;
});
/** Pourquoi le planificateur est grisé : personne à envoyer (héros et champions indisponibles). */
const planBlockedWhy = computed(() => {
  if (!outpostBuilt.value)
    return 'Construis d’abord un Avant-poste sur ta base pour envoyer des expéditions.';
  if (char.advList.length === 0 && planner.repoMissing.value.hero)
    return 'Personne à envoyer : ton héros n’est pas disponible et tu n’as pas encore de champion.';
  return 'Personne à envoyer : ton héros et tous tes champions sont en route, à l’infirmerie ou retenus ailleurs. Le planificateur revient dès que l’un d’eux est libre.';
});
// Le panneau ouvert se referme si plus personne n'est libre (son rond passe au gris).
watch(planner.anyForceFree, (ok) => {
  if (!ok && overlay.value === 'plan') overlay.value = null;
});
/** 🏰 Qui rentre d'un assaut sur un point fixe, et en combien de temps (`controlReturnNote`). */
const controlReturnNote = computed(() =>
  selected.value?.control?.owner === 'enemy' &&
  partyTarget.value &&
  partySize.value &&
  !combined.value
    ? returnNote(
        partyLeg.value,
        partyWonLeg.value,
        // 🏰 Prise, la forteresse garde le héros.
        partyHeroOn.value && selected.value?.control?.kind !== 'fortress',
        partyAdvs.value.length,
        stayCap.value,
      )
    : null,
);
/** ⚠️ La page peut être démontée PENDANT les `await` du montage (l'onglet Carte se replie) :
 *  sans ce drapeau, les écouteurs et l'intervalle d'une seconde posés ensuite survivaient à
 *  `onUnmounted` (déjà passé) et retenaient la page détachée. */
let disposed = false;
// ── 🎯 OBJECTIFS DU JOUR ─────────────────────────────────────────────────────────────────
// Dérivés (`dailyStatesFor`, la MÊME fonction que le store) ; le bonus est payé dès qu'un
// objectif est atteint, par le store, qui recalcule lui-même. Horloge grossière : la progression
// se relit à la minute.
const dailyAll = computed(() => {
  const m = char.row?.expedition_map;
  return m
    ? dailyStatesFor(m, char.row?.messages ?? [], coarseNow.value, new Date().getTimezoneOffset())
    : null;
});
const daily = computed(() => dailyAll.value?.states ?? []);
const dailyReward = computed(() => dailyAll.value?.reward ?? null);
// ⚠️ Retenté À CHAQUE MINUTE tant qu'il y a quelque chose à noter : le store passe son tour si une
// écriture vole (`tickMayWrite`), et rien d'autre ne relancerait le paiement.
watch(
  () => claimRetryKey(dueObjectives(daily.value).length, coarseNow.value),
  async (key) => {
    const uid = auth.user?.id;
    if (!key || !uid) return;
    try {
      const r = await char.claimDailyObjectives(uid, Date.now(), new Date().getTimezoneOffset());
      if (r.reward)
        $q.notify({
          type: 'positive',
          message: `🎯 Objectifs du jour atteints — ${rewardView(r.reward).emoji} ${rewardView(r.reward).name} gagné`,
          // En haut : en bas, la rangée de ronds de la carte (Voyages, Planifier…) serait couverte.
          position: 'top',
          timeout: 4000,
        });
    } catch {
      /* hors ligne : retenté à la minute suivante */
    }
  },
  { immediate: true },
);

onMounted(async () => {
  // La carte est tenue à jour par l'Aventure qui l'héberge (`expeSyncMap` dans sa boucle).
  if (auth.user?.id && !char.row) await char.fetchMine().catch(() => undefined);
  await nextTick();
  if (disposed) return;
  measure();
  await initialFit();
  if (disposed) return;
  liftFog(readFogSeen());
  appearReady = true;
  checkAppearances();
  window.addEventListener('resize', measure);
  // Ce qui est AU-DESSUS de la carte (ressources, effectifs de l'Aventure) finit souvent de
  // s'afficher après le montage : on recale sa hauteur une fois la page posée.
  for (const ms of [250, 900]) setTimeout(fitMapHeight, ms);
  const el = scrollEl.value;
  // 📐 Le cadre peut n'avoir sa vraie taille qu'APRÈS le montage (l'onglet Carte pivote,
  // la page finit sa mise en page) : on re-mesure à chaque changement, et le cadrage de
  // départ se fait à la PREMIÈRE vraie mesure s'il n'a pas pu se faire au montage.
  if (el && typeof ResizeObserver !== 'undefined') {
    resizeObs = new ResizeObserver(() => {
      measure();
      if (!fitted) void initialFit();
    });
    resizeObs.observe(el);
  }
  el?.addEventListener('touchstart', onTouchStart, { passive: true });
  el?.addEventListener('touchmove', onTouchMove, { passive: false });
  el?.addEventListener('touchend', onTouchEnd, { passive: true });
  el?.addEventListener('touchcancel', onTouchEnd, { passive: true });
  timer = setInterval(() => (now.value = Date.now()), 1000);
});
/** Le cadrage tient-il compte d'un cadre de taille réelle ? */
let fitted = false;
/** Le joueur a-t-il zoomé (boutons, pincer, cadrage d'un voyage) ? Alors on ne touche plus au zoom. */
let userZoomed = false;
let resizeObs: ResizeObserver | null = null;
/** 🧭 Vue de départ. ⚠️ Ne se fait que sur un cadre MESURÉ : sur un cadre encore à ~0 px,
 *  la formule rendait le dézoom maximal et centrait de travers. */
async function initialFit() {
  if (contW.value < 50) return;
  fitted = true;
  // Vue de départ : DÉZOOM MAXIMAL (demandé par l'utilisateur) — on voit toute la carte d'un
  // coup, on zoome au + ou en pinçant. 🏝️ Sur une île on centre sur l'île, sinon sur la ville.
  mapPx.value = minPx.value;
  await nextTick();
  centerStart();
}
function centerStart() {
  if (island.value) centerOn(V.value.x + V.value.size / 2, V.value.y + V.value.size / 2);
  else centerTown();
}
onUnmounted(() => {
  disposed = true;
  resizeObs?.disconnect();
  if (timer) clearInterval(timer);
  cancelAnimationFrame(fogRaf);
  clearTimeout(fogWait);
  window.removeEventListener('resize', measure);
  const el = scrollEl.value;
  el?.removeEventListener('touchstart', onTouchStart);
  el?.removeEventListener('touchmove', onTouchMove);
  el?.removeEventListener('touchend', onTouchEnd);
  el?.removeEventListener('touchcancel', onTouchEnd);
});

// ── Formatage durées ──
</script>

<style scoped lang="scss">
.sh-away {
  padding: 10px 12px;
  font-size: 13px;
  color: var(--dim);
  background: rgba(255, 255, 255, 0.03);
  border-radius: 8px;
  line-height: 1.4;
}
.car-sep {
  margin: 10px 0 6px;
  font-size: 11px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--dim);
  text-align: center;
}
/* Grille fluide : l’escorte peut compter jusqu’à quatre noms sur un écran plié. */
/* Suggestion d'escorte : pleine largeur et 44 px (règle mobile), mais en secondaire —
   elle propose, elle ne décide pas. */
/* 🕳️ La limite d’une faille, dite AVANT qu’on butte dessus. */
.stay-pick {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0 0 10px;
}
.stay-pick .car-cap {
  flex-basis: 100%;
}
.stay-chip {
  min-height: 44px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1.5px solid var(--line);
  background: var(--surface);
  color: var(--dim);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.stay-hold {
  white-space: nowrap;
  margin-left: 6px;
  font-variant-numeric: tabular-nums;
  opacity: 0.85;
}
.stay-hold-line b {
  color: var(--text);
}
.stay-hold-note {
  color: var(--dim);
}
.stay-chip.on {
  border-color: var(--accent);
  color: var(--text);
  background: color-mix(in srgb, var(--accent) 14%, var(--surface));
}
.car-cap {
  margin: 0 0 6px;
  font-size: 12px;
  line-height: 1.35;
  color: var(--dim);
}
/* La règle de l XP, sous la grille : elle explique les tuiles atténuées. */
.car-xp-note {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 1.35;
  color: var(--dim);
}
.car-xp-note b {
  color: var(--text);
}
.car-cap b {
  color: var(--text);
}
/* ⚔️🧭 Le plan d'une attaque combinée : une ligne par groupe. */
.wing-plan {
  margin-top: 8px;
}
.wing-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 8px;
  min-height: 32px;
  padding: 4px 10px;
  margin-bottom: 4px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  font-size: 13px;
}
.wing-row.empty {
  opacity: 0.55;
  border-style: dashed;
}
.wing-emo {
  font-size: 18px;
  flex: none;
}
.wing-name {
  flex: 1 1 6.5em; /* sinon le retour écrase le nom au lieu de passer à la ligne */
  min-width: 0;
  overflow-wrap: anywhere;
  font-weight: 600;
}
.wing-n {
  flex: none;
  color: var(--dim);
}
.wing-when {
  flex: none;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}
/* Le retour de CE groupe chez lui : poussé à droite, et sur sa propre ligne s’il manque de place. */
.wing-back {
  flex: none;
  margin-left: auto;
  color: var(--dim);
  font-size: 12px;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
/* 🏰 Tuiles de départ d'une équipe et de destination d'un transfert. */
.origin-pick,
.xfer {
  margin: 8px 0;
}
.xfer-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
  gap: 6px;
}
.xfer-tile {
  min-height: 44px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border: 1.5px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  min-width: 0;
}
.xfer-tile.on {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 14%, var(--surface));
}
.xfer-tile:disabled {
  cursor: default;
  border-style: dashed;
  opacity: 0.6;
}
.xfer-emo {
  font-size: 20px;
  flex: none;
}
.xfer-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.xfer-name {
  font-size: 13px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.xfer-sub {
  font-size: 11px;
  color: var(--dim);
  line-height: 1.3;
}
.xfer-over {
  display: block;
  font-size: 11px;
  color: var(--d3);
  line-height: 1.3;
}
.party-top {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  margin-bottom: 6px;
}
.party-top .party-count {
  flex: 1;
  min-width: 0;
  margin: 0;
}
.car-auto {
  flex: none;
  min-height: 44px;
  padding: 0 12px;
  border: 1px dashed var(--line);
  border-radius: 10px;
  background: transparent;
  color: var(--text);
  font-size: 13px;
  cursor: pointer;
}
.last-team {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  margin-bottom: 6px;
}
.last-team .car-cap {
  flex: 1;
  min-width: 0;
  margin: 0;
}
.car-auto:disabled {
  opacity: 0.45;
  cursor: default;
}
/* 👥 DEUX CHAMPIONS PAR LIGNE, en grand (demandé) : on compose une équipe sur le visage, la
   rareté et les compétences — à 78 px par tuile rien ne se lisait. */
.car-pick {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 8px;
}
/* 🧭 En-tête d'un lieu de départ dans la liste des champions (pleine largeur de la grille). */
.pool-head {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
  padding: 6px 10px;
  border-radius: 10px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  font-size: 13px;
  width: 100%;
  min-height: 44px;
  color: inherit;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}
.pool-head:disabled {
  cursor: default;
}
.pool-head.pool-all {
  border-color: var(--accent);
}
.pool-check {
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--line);
  font-size: 11.5px;
  font-weight: 700;
  color: var(--dim);
  white-space: nowrap;
}
.pool-all .pool-check {
  border-color: var(--accent);
  color: var(--accent);
}
.pool-emo {
  font-size: 16px;
}
.pool-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 700;
  color: var(--text);
}
.pool-leg {
  flex-shrink: 0;
  white-space: nowrap;
}
.pool-leg {
  color: var(--dim);
  font-variant-numeric: tabular-nums;
}
.pool-n {
  margin-left: auto;
  flex-shrink: 0;
  white-space: nowrap;
  color: var(--dim);
  font-variant-numeric: tabular-nums;
}
.pool-empty {
  grid-column: 1 / -1;
  margin: 0;
  font-size: 12px;
  color: var(--dim);
}
.car-blocked-toggle {
  width: 100%;
  min-height: 44px;
  margin-bottom: 8px;
  border: 1px dashed var(--line);
  border-radius: 10px;
  background: none;
  color: var(--dim);
  font-size: 12.5px;
  cursor: pointer;
}
.sh-rules {
  margin: 4px 0 6px;
}
.sh-rules > summary {
  min-height: 32px;
  display: flex;
  align-items: center;
  font-size: 12px;
  font-weight: 600;
  color: var(--dim);
  cursor: pointer;
  list-style: none;
}
.sh-rules > summary::-webkit-details-marker {
  display: none;
}
/* 📌 Le bouton d'envoi reste en bas de l'écran pendant qu'on compose. Fond opaque : un
   bouton grisé laisse sinon voir les tuiles qui défilent dessous. */
.send-bar {
  position: sticky;
  /* Au-dessus des boutons ronds fixés en bas de l'écran (48 px + 16 de marge). */
  bottom: calc(68px + env(safe-area-inset-bottom));
  z-index: 3;
  padding: 8px 0 10px;
  background: linear-gradient(180deg, transparent, var(--bg) 30%);
}
/* Le fond continue sous la barre jusqu'au bas de l'écran : sinon la fiche défilait, visible,
   entre le bouton d'envoi et les boutons ronds. */
.send-bar::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: 100%;
  height: calc(68px + env(safe-area-inset-bottom));
  background: var(--bg);
}
/* ⏱️🎯 Trajet et réussite en rangée au-dessus du bouton : ils restent sous les yeux pendant
   qu'on défile. Parts égales, sans jamais déborder (une valeur longue passe à la ligne). */
.send-odds {
  display: flex;
  gap: 6px;
  margin-bottom: 6px;
}
.send-odd {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  text-align: center;
  padding: 3px 9px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface);
  line-height: 1.1;
  animation: send-odd-pop 0.35s ease-out;
}
.send-odd-lab {
  font-size: 10px;
  color: var(--dim);
  overflow-wrap: anywhere;
}
.send-odd-val {
  font-family: 'Oswald', sans-serif;
  font-size: 15px;
  overflow-wrap: anywhere;
}
.send-odd.wp-good {
  border-color: color-mix(in srgb, var(--d1) 60%, var(--line));
}
.send-odd.wp-good .send-odd-val {
  color: var(--d1);
}
.send-odd.wp-mid {
  border-color: color-mix(in srgb, var(--d3) 60%, var(--line));
}
.send-odd.wp-mid .send-odd-val {
  color: var(--d3);
}
.send-odd.wp-bad {
  border-color: color-mix(in srgb, var(--d4) 60%, var(--line));
}
.send-odd.wp-bad .send-odd-val {
  color: var(--d4);
}
@keyframes send-odd-pop {
  from {
    transform: scale(1.12);
  }
}
@media (prefers-reduced-motion: reduce) {
  .send-odd {
    animation: none;
  }
}
/* Grisé mais OPAQUE : collant, un bouton à 40 % d'opacité laissait voir les tuiles dessous. */
.send-bar .sh-send:disabled {
  opacity: 1;
  background: color-mix(in srgb, var(--accent) 30%, var(--surface));
  color: var(--dim);
}
.ctl-panel {
  margin: 0 0 10px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--held) 55%, var(--line));
  background: color-mix(in srgb, var(--held) 8%, var(--surface));
}
.ctl-tier b {
  color: var(--accent);
}
.ctl-line {
  margin: 0 0 6px;
  font-size: 12.5px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
/* 📜 La dernière attaque : une ligne qu'on touche pour rouvrir le rapport. */
.ctl-last {
  display: block;
  width: 100%;
  min-height: 44px;
  margin: 0 0 8px;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 12.5px;
  line-height: 1.4;
  text-align: left;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.ctl-last-t {
  font-weight: 700;
}
.port-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  margin-bottom: 8px;
  border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
  border-radius: 12px;
  background: color-mix(in srgb, var(--accent) 8%, transparent);
}
.port-txt {
  margin: 0;
  font-size: 13px;
  line-height: 1.35;
}
.port-btn {
  min-height: 44px;
  width: 100%;
  font-weight: 700;
}
.port-why {
  margin: 0;
  font-size: 12px;
  color: var(--dim);
}
.yield-card {
  margin: 0 0 12px;
  padding: 10px 12px 12px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface);
}
.yield-card.ready {
  border-color: var(--d1, #7bc86c);
}
.yield-head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.yield-emo {
  font-size: 28px;
  line-height: 1;
}
.yield-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.yield-value {
  font-family: 'Oswald', sans-serif;
  font-size: 24px;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}
.yield-card.ready .yield-value {
  color: var(--d1, #7bc86c);
}
.yield-what {
  font-size: 12px;
  color: var(--dim);
}
.yield-bar {
  height: 8px;
  margin: 10px 0 0;
  border-radius: 4px;
  background: var(--surface-2, rgba(255, 255, 255, 0.08));
  overflow: hidden;
}
.yield-bar i {
  display: block;
  height: 100%;
  border-radius: 4px;
  background: var(--accent, #ffd23f);
  transition: width 0.4s ease;
}
.yield-card.full .yield-bar i {
  background: var(--d1, #7bc86c);
}
.yield-gauge {
  margin: 6px 0 0;
  font-size: 13px;
  font-weight: 600;
}
.carto-box {
  margin-top: 10px;
}
.carto-grid.forge-grid {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.forge-tile {
  min-height: 72px;
}
.forge-pill {
  margin-top: 2px;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid var(--line);
  font-size: 10.5px;
  color: var(--dim);
}
.forge-pill.on {
  border-color: var(--accent);
  color: var(--accent);
}
.forge-wait {
  margin-top: 6px;
}
.carto-q {
  margin: 0 0 6px;
  font-size: 13px;
  font-weight: 600;
}
.carto-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}
.carto-tile {
  min-height: 52px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  padding: 4px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  cursor: pointer;
}
.carto-tile.on {
  border-color: var(--accent);
  box-shadow: inset 0 0 0 1px var(--accent);
}
.carto-emo {
  font-size: 20px;
  line-height: 1;
}
.carto-lab {
  font-size: 11px;
  text-align: center;
  overflow-wrap: anywhere;
}
.yield-rate {
  margin: 6px 0 0;
  font-size: 11px;
  color: var(--dim);
  overflow-wrap: anywhere;
}
.ctl-dim {
  color: var(--dim);
  font-size: 11px;
}
.ctl-warn {
  color: var(--d3, #ffb23f);
}
.ctl-alert {
  color: var(--d4, #ff6a45);
}
.ctl-hold {
  color: var(--d1, #7bc86c);
}
.ctl-back {
  color: var(--text);
  border-color: color-mix(in srgb, var(--held) 55%, var(--line));
}
.ctl-plan {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 8px 0;
  padding: 6px 6px 6px 10px;
  border: 1px dashed color-mix(in srgb, var(--accent) 55%, var(--line));
  border-radius: 12px;
  font-size: 12.5px;
}
.ctl-plan-main {
  flex: 1;
  min-width: 0;
}
.ctl-recall {
  width: 100%;
  min-height: 44px;
  margin-top: 8px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: transparent;
  color: var(--dim);
  font-size: 12.5px;
  cursor: pointer;
}
.sh-note {
  margin: 0 0 8px;
  font-size: 11.5px;
  color: var(--dim);
  line-height: 1.4;
}
.car-send {
  margin-top: 2px;
}

/* Hébergée sous le haut de page de l'Aventure : pas de fond ni de hauteur propres. */
.emap {
  color: var(--text);
  padding-bottom: 72px; /* la place du bouton fixe ↕️ */
}
/* 🛡️⚔️ Miliciens à l’avance vers un lieu ennemi : une tuile pleine largeur. */
.slot-tile.enemy-mil {
  width: 100%;
  margin-top: 6px;
}
.slot-tile.enemy-mil:disabled {
  opacity: 0.5;
  cursor: default;
}
/* 🏰 Sous les frises de la garnison : comment s’en servir, en petit. */
.gs-hint {
  margin: 4px 0 8px;
  font-size: 11px;
}
.slot-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-height: 64px;
  padding: 6px 4px;
  border-radius: 12px;
  border: 1px dashed var(--line);
  background: transparent;
  color: var(--dim);
  cursor: pointer;
  font: inherit;
}
.slot-plus {
  font-size: 22px;
  line-height: 1;
}
.slot-name {
  font-size: 11px;
}
/* ⇄ Les remplaçants : une ligne chacun, la tenue obtenue à droite. */
.swap {
  margin: 8px 0;
}
.swap-toggle {
  width: 100%;
  min-height: 44px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border: 1.5px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}
.swap-tt {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.swap-count {
  flex: none;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  background: color-mix(in srgb, var(--d1) 18%, transparent);
  color: var(--d1);
}
.swap-count.none {
  background: var(--surface-2);
  color: var(--dim);
}
.swap-groups {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 8px;
}
.swap-ghead {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  margin: 0 2px 4px;
  font-size: 12px;
  font-weight: 700;
}
.swap-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.swap-row {
  min-height: 44px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border: 1.5px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.swap-row:disabled {
  cursor: default;
  border-style: dashed;
  opacity: 0.6;
}
.swap-who {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.swap-name {
  font-size: 13px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.swap-sub {
  font-size: 11px;
  color: var(--dim);
  line-height: 1.3;
}
.swap-res {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  font-family: Oswald, sans-serif;
}
.swap-res b {
  font-size: 17px;
}
.swap-delta {
  font-size: 12px;
  color: var(--dim);
}
.swap-delta.up {
  color: var(--d1);
}
.swap-delta.down {
  color: var(--d4);
}
.ei-rift {
  display: inline-block;
  width: 10px;
  height: 16px;
}
.outpost-hint {
  margin: 0 12px 10px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--accent);
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  color: var(--text);
  font-size: 12.5px;
  line-height: 1.4;
}
/* 🗺️ La carte prend TOUTE la largeur de l'écran (demandé) : elle déborde la gouttière de
   16 px de l'Aventure qui l'héberge (`.adv-page`), sans bord ni coins sur les côtés.
   ⚠️ Couplé à ce padding : s'il change, cette marge doit suivre. */
.map-outer {
  position: relative;
  margin: 0 -16px;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
  overflow: hidden;
}
.map-scroll {
  height: 62vh;
  overflow: auto;
  touch-action: pan-x pan-y;
  background: #d7d0bd;
  scrollbar-width: none;
}
/* La rangée des îles calée sous l'en-tête, la carte va jusqu'en bas de l'écran avec ses tuiles
   dessous (mesuré au banc, v1.45.0 : en-tête 51 + marge 20, îles 50 + 7, tuiles 57, marge 8). */
.map-scroll {
  height: calc(100vh - 172px);
  height: calc(100dvh - 172px);
}
/* 🗂️ Les trois tuiles sous la carte : une ligne, trois colonnes égales, cibles ≥ 44 px. */
.map-tab-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  margin: 0 4px 8px;
  color: var(--dim);
  font-size: 12px;
  text-align: center;
  p {
    margin: 0;
  }
}
.map-tab-go {
  min-height: 44px;
  padding: 0 16px;
  border-radius: 12px;
  border: 1.5px solid var(--accent);
  background: color-mix(in srgb, var(--accent) 14%, var(--surface));
  color: var(--text);
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.map-scroll::-webkit-scrollbar {
  display: none;
}
.map {
  display: block;
}
/* Indicateurs de bord (activités hors écran) */
.edge-ind {
  position: absolute;
  transform: translate(-50%, -50%);
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 3px 6px;
  border-radius: 999px;
  background: var(--surface);
  border: 1px solid var(--rk, var(--line));
  cursor: pointer;
  z-index: 3;
  font-size: 12px;
}
.ei-arrow {
  color: var(--accent);
  font-size: 11px;
  line-height: 1;
}
.ei-emo {
  font-size: 13px;
}
/* Dispos héros + champions, en haut à gauche de la carte. */
.map-avail {
  position: absolute;
  left: 8px;
  top: 8px;
  z-index: 3;
  max-height: calc(100% - 16px);
  overflow-y: auto;
}
/* Contrôles de zoom. ⚠️ Au-dessus de la rangée de boutons fixés au bas de l'écran (↕️ et les
   tuiles, bas 16 px + 48 px de haut) : la carte finit pile en bas de l'écran, et à 8 px du bas
   le « + » passait sous le ↕️ (signalé, vu au banc à 344/390/600 px). Décaler la rangée vers
   la gauche ne tient pas à 344 px : elle buterait sur la barre ⚡/🔙/✕ du voyage touché. */
/* 🚀 Relance rapide : un rond de 44 px dans le coin haut droit ; l'archipel se décale à sa gauche. */
.quick-plan {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 5;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 1px solid var(--accent);
  background: color-mix(in srgb, var(--surface) 88%, transparent);
  color: var(--accent);
  font-size: 20px;
  display: grid;
  place-items: center;
  cursor: pointer;
}
.quick-plan:disabled {
  opacity: 0.45;
  cursor: default;
  border-color: var(--line);
}
.quick-plan.busy {
  animation: quick-pulse 1s ease-in-out infinite;
}
@keyframes quick-pulse {
  50% {
    opacity: 0.5;
  }
}
@media (prefers-reduced-motion: reduce) {
  .quick-plan.busy {
    animation: none;
  }
}
.map-event {
  position: absolute;
  top: 60px;
  right: 8px;
  z-index: 5;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 2px solid var(--accent);
  background: var(--surface);
  font-size: 22px;
  display: grid;
  place-items: center;
  cursor: pointer;
}
.gouffre-btn {
  position: absolute;
  top: 60px;
  right: 8px;
  z-index: 5;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 2px solid #8a6cff;
  background: var(--surface);
  font-size: 20px;
  display: grid;
  place-items: center;
  cursor: pointer;
  /* Sous l'événement du moment, quand il y en a un. */
  &.second {
    top: 112px;
  }
  &.alert {
    border-color: var(--d4);
  }
  b {
    position: absolute;
    right: -4px;
    bottom: -4px;
    min-width: 20px;
    padding: 0 5px;
    border-radius: 10px;
    background: #8a6cff;
    color: #fff;
    font-size: 12px;
    line-height: 20px;
  }
  &.alert b {
    background: var(--d4);
    color: #15120e;
  }
}
.gouffre-pin {
  cursor: pointer;
}
.gp-hit {
  fill: transparent;
}
.gp-rim {
  fill: #3a2f4d;
  stroke: #8a6cff;
  stroke-width: 0.7;
}
.gp-hole {
  fill: #1a1326;
}
.gp-deep {
  fill: #000;
}
.gp-tag {
  rect {
    fill: #15120e;
    stroke: #8a6cff;
    stroke-width: 0.35;
  }
  text {
    fill: #f3eee6;
    font-size: 2.9px;
    font-weight: 700;
    text-anchor: middle;
  }
  &.stop rect {
    stroke: #ff6a45;
  }
}
.zoom-ctl {
  position: absolute;
  right: 8px;
  bottom: calc(84px + env(safe-area-inset-bottom));
  display: flex;
  align-items: flex-end;
  gap: 6px;
  z-index: 3;
}
.zoom-col {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.zoom-b {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--surface) 85%, transparent);
  color: var(--text);
  font-size: 18px;
  font-weight: 700;
  cursor: pointer;
  display: grid;
  place-items: center;
}
/* ↕️ Le bouton de glissement, fixe en bas à droite de l'écran : en accent, c'est un
   déplacement de page, pas un zoom. Sous les fenêtres Quasar (z-index 6000). */
/* 🗂️ Les tuiles par-dessus la carte : au-dessus de la fiche des îles (z 5), sous leur rangée, et des boutons
   fixes du bas de l'écran, qui recouvrent le bas de la carte. */
.map-overlay {
  position: absolute;
  top: 56px;
  left: 8px;
  right: 8px;
  /* Hauteur du CONTENU, bornée au-dessus de la barre de boutons (72 px) : une feuille vide ne
     remplit plus un grand rectangle noir. */
  max-height: calc(100% - 56px - 72px);
  z-index: 6;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0 4px 8px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--bg);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
}
/* Fondu en bas : la feuille se coupe net au-dessus de la barre de boutons, ça dit « on peut défiler ». */
.map-overlay::after {
  content: '';
  position: sticky;
  bottom: -8px;
  display: block;
  height: 28px;
  margin-top: -28px;
  background: linear-gradient(to bottom, transparent, var(--bg));
  pointer-events: none;
}
.mo-head {
  position: sticky;
  top: 0;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 44px;
  padding: 0 0 0 8px;
  background: var(--bg);
}
/* 🏰 Les places fortes portent déjà leur titre : on ne garde que la croix, posée à droite. */
.mo-head.bare {
  position: absolute;
  top: 0;
  right: 0;
  min-height: 0;
  padding: 0;
  background: none;
}
.mo-title {
  font-weight: 800;
  font-size: 14px;
}
.mo-x {
  width: 44px;
  height: 44px;
  border: 0;
  background: none;
  color: var(--dim);
  font-size: 18px;
  cursor: pointer;
}
.tile-fab .tf-emo {
  font-size: 20px;
  line-height: 1;
}
/* Le mot sous le rond : il tient dans la marge de 16 px sous le bouton, lisible sur la carte
   grâce à son contour sombre. Hors du flux, il ne change pas la cible tactile (48 px). */
.tf-lab {
  position: absolute;
  top: calc(100% + 1px);
  left: 50%;
  transform: translateX(-50%);
  font-size: 10px;
  font-weight: 700;
  line-height: 1.1;
  white-space: nowrap;
  color: var(--text);
  text-shadow:
    0 0 3px #000,
    0 0 3px #000;
  pointer-events: none;
}
/* Rond indisponible : visible mais grisé, le toucher dit pourquoi (`onMapTab`). */
.tile-fab.off {
  opacity: 0.45;
  filter: grayscale(1);
}
.tile-fab.on {
  background: var(--accent);
}
.tf-dot {
  position: absolute;
  top: -4px;
  right: -4px;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--accent);
  color: #15120e;
  font-size: 10px;
  font-weight: 800;
  line-height: 18px;
}
.tf-dot-left {
  right: auto;
  left: -4px;
}
.tile-fab.alert .tf-dot:not(.tf-dot-left) {
  background: var(--d4);
  color: #fff;
}
.slide-fab {
  position: fixed;
  right: 16px;
  bottom: calc(16px + env(safe-area-inset-bottom));
  z-index: 50;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  border: 1.5px solid var(--accent);
  background: color-mix(in srgb, var(--surface) 92%, transparent);
  color: var(--accent);
  display: grid;
  place-items: center;
  cursor: pointer;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45);
}

/* ⚡🔙 La barre du voyage touché : en bas à gauche, à la hauteur des boutons ronds. */
.trip-bar {
  position: fixed;
  left: 16px;
  bottom: calc(16px + env(safe-area-inset-bottom));
  z-index: 50;
  display: flex;
  align-items: center;
  gap: 4px;
  height: 48px;
  padding: 0 4px;
  border: 1.5px solid var(--accent);
  border-radius: 24px;
  background: color-mix(in srgb, var(--surface) 92%, transparent);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45);
}
.tb-btn {
  width: 40px;
  height: 40px;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--text);
  font-size: 18px;
  cursor: pointer;
}
.tb-x {
  color: var(--dim);
  font-size: 15px;
}

/* Décor de carte */
/* Terrain : le sol vit dans MapTerrain.vue (mer, côte, prairie, reliefs). Ici ne
   restent que le cadre, la boussole et la ville. */
.fog {
  pointer-events: none;
}
/* Pendant le recul, le liseré passe à l’accent : on suit le front des yeux. */
.fog-rim.lifting {
  stroke: var(--accent);
  stroke-width: 1;
  opacity: 0.9;
}
.fog-rim {
  fill: none;
  stroke: #e8dcc0;
  stroke-width: 0.5;
  stroke-dasharray: 2 2.5;
  opacity: 0.45;
  pointer-events: none;
}
.map-frame {
  fill: none;
  stroke: #6b5a40;
  stroke-width: 0.7;
}
.map-frame.thin {
  stroke: #3a2f1f;
  stroke-width: 0.3;
}
.compass .comp-bg {
  fill: #3a2f1f;
  stroke: #c8b378;
  stroke-width: 0.4;
}
.compass .comp-n {
  font-size: 3px;
  text-anchor: middle;
  fill: #f3eee6;
  font-weight: 700;
}
.compass .comp-needle {
  fill: var(--accent, #ffd23f);
}
.trail {
  stroke-width: 1.4;
  stroke-linecap: round;
  fill: none;
  /* Le toucher passe à la bande `.trail-hit`, dessinée dessous. */
  pointer-events: none;
}
.trail.done {
  stroke: var(--line);
}
/* 🔴 Le trajet du voyage touché sous la carte (demandé) : en rouge, plus épais, par-dessus
   toutes les teintes (héros, équipes, renforts) — on voit tout de suite lequel c'est. */
.trail.trail-focus {
  stroke: #ff4d4d !important;
  stroke-width: 1.9 !important;
  filter: drop-shadow(0 0 1.2px rgba(255, 77, 77, 0.8)) !important;
}
.trail.todo {
  stroke: #4a9eff;
  filter: drop-shadow(0 0 1px rgba(74, 158, 255, 0.6));
}
/* Convois : violet, distinct du bleu du héros ET de l'accent jaune (sélection/cible),
   et hors de la gamme vert/orange/rouge qui code la difficulté des lieux. Pointillé
   pour rester lisible sans la couleur. */
.trail.van {
  stroke-width: 1;
  stroke-dasharray: 2 2.2;
}
.trail.van.done {
  stroke: rgba(181, 123, 255, 0.32);
}
.trail.van.todo {
  stroke: #b57bff;
  filter: drop-shadow(0 0 1px rgba(181, 123, 255, 0.55));
}
/* Groupes ⚔️ : même violet qu'un convoi, mais un motif TIRET-POINT sur la route et un liseré
   pointillé sur la cible et le marqueur — lisible sans la couleur ni l'emoji. */
.trail.van.party {
  stroke-width: 1.2;
  stroke-dasharray: 4 1.4 0.8 1.4;
}
/* 🧝 Le groupe du héros d'une attaque combinée : le trait plein bleu du héros. */
.trail.van.party.hero-wing {
  stroke-width: 1.4;
  stroke-dasharray: none;
}
.trail.van.hero-wing.todo {
  stroke: #4a9eff;
  filter: drop-shadow(0 0 1px rgba(74, 158, 255, 0.6));
}
.trail.van.hero-wing.done {
  stroke: var(--line);
}
.van-mark.party.hero-wing {
  fill: var(--accent);
  stroke: none;
  filter: drop-shadow(0 0 2px var(--accent));
}
.van-mark.party {
  stroke-width: 1;
  stroke-dasharray: 1.2 0.9;
}
/* Renforts 🛡️ : VERT (ils rejoignent un point qui est à nous), tiret long — un aller simple,
   distinct du violet des équipes qui partent se battre et reviennent. */
.trail.van.reinf {
  stroke-width: 1.1;
  stroke-dasharray: 3 1.6;
}
.trail.van.reinf.done {
  stroke: rgba(123, 200, 108, 0.35);
}
.trail.van.reinf.todo {
  stroke: #7bc86c;
  filter: drop-shadow(0 0 1px rgba(123, 200, 108, 0.55));
}
.van-mark.reinf {
  stroke: #7bc86c;
}
/* 🗡️🛡️ Qui part en renfort : les MILICIENS gardent le vert, les CHAMPIONS passent à l'or (pion
   ET trait à venir), une troupe MIXTE garde le vert avec un contour or et la pastille 🛡️. */
.van-mark.reinf.crew-militia {
  stroke-width: 1.1;
  fill: color-mix(in srgb, #7bc86c 28%, var(--surface));
}
.van-mark.reinf.crew-champions {
  stroke: var(--accent);
  stroke-width: 1.1;
  fill: color-mix(in srgb, var(--accent) 28%, var(--surface));
}
.van-mark.reinf.crew-mixed {
  stroke: var(--accent);
  stroke-width: 1.1;
  fill: color-mix(in srgb, #7bc86c 28%, var(--surface));
}
.trail.van.reinf.crew-champions.todo {
  stroke: var(--accent);
  filter: drop-shadow(0 0 1px color-mix(in srgb, var(--accent) 55%, transparent));
}
.trail.van.reinf.crew-champions.done {
  stroke: color-mix(in srgb, var(--accent) 35%, transparent);
}
.van-emo.crew-emo {
  font-size: 3.8px;
}
.crew-badge {
  pointer-events: none;
}
.crew-badge circle {
  fill: var(--surface);
  stroke: #7bc86c;
  stroke-width: 0.4;
}
.crew-badge text {
  font-size: 2.4px;
  text-anchor: middle;
}
/* ⚔️ La bande qu'on intercepte : rouge (elle menace la base), son chemin vers le point de
   rencontre, et un anneau qui pulse là où les deux colonnes vont se heurter. */
.band-mark {
  fill: var(--surface);
  stroke: var(--d4);
  stroke-width: 0.9;
}
.army-line {
  stroke: var(--d4);
  stroke-width: 0.8;
  stroke-dasharray: 2 1.3;
  opacity: 0.85;
  animation: armyMarch 1.2s linear infinite;
}
.army-arrow {
  fill: var(--d4);
  opacity: 0.9;
}
.army-target {
  fill: none;
  stroke: var(--d4);
  stroke-width: 0.9;
  stroke-dasharray: 1.2 1;
  transform-box: fill-box;
  transform-origin: center;
  animation: clashPulse 1.6s ease-in-out infinite;
}
@keyframes armyMarch {
  to {
    stroke-dashoffset: -3.3;
  }
}
@media (prefers-reduced-motion: reduce) {
  .army-line,
  .army-target {
    animation: none;
  }
}
.band-path {
  stroke: var(--d4);
  stroke-width: 0.7;
  stroke-dasharray: 1.4 1.2;
  opacity: 0.8;
}
.clash-ring {
  fill: none;
  stroke: var(--d4);
  stroke-width: 0.8;
  transform-box: fill-box;
  transform-origin: center;
  animation: clashPulse 1.4s ease-in-out infinite;
}
@keyframes clashPulse {
  50% {
    transform: scale(1.35);
    opacity: 0.35;
  }
}
@media (prefers-reduced-motion: reduce) {
  .clash-ring {
    animation: none;
  }
}
.van-mark {
  fill: var(--surface);
  stroke: #b57bff;
  stroke-width: 0.8;
}
/* 🔍 Une fouille sur place : anneau violet PLEIN (les cercles de détection sont en pointillé),
   loupe qui respire au coin du lieu. Le clic passe au lieu, dessous. */
.fouille {
  pointer-events: none;
}
.fouille-track {
  fill: none;
  stroke: rgba(181, 123, 255, 0.25);
  stroke-width: 1.1;
}
.fouille-ring {
  fill: none;
  stroke: #b57bff;
  stroke-width: 1.1;
  stroke-linecap: round;
  filter: drop-shadow(0 0 1px rgba(181, 123, 255, 0.7));
  transition: stroke-dasharray 0.6s linear;
}
.fouille.trail-focus .fouille-ring {
  stroke: #ff4d4d;
  filter: drop-shadow(0 0 1.2px rgba(255, 77, 77, 0.8));
}
.fouille-badge {
  transform-box: fill-box;
  transform-origin: center;
  animation: fouille-pulse 2.2s ease-in-out infinite;
}
.fouille-badge rect {
  fill: var(--surface);
  stroke: #b57bff;
  stroke-width: 0.5;
}
.fouille-badge text {
  font-size: 2.4px;
  font-weight: 700;
  fill: var(--text);
  text-anchor: middle;
  dominant-baseline: middle;
}
@keyframes fouille-pulse {
  0%,
  100% {
    opacity: 0.75;
    transform: scale(1);
  }
  50% {
    opacity: 1;
    transform: scale(1.12);
  }
}
@media (prefers-reduced-motion: reduce) {
  .fouille-badge {
    animation: none;
  }
}
/* 🖱️ Les pions des troupes laissent passer le clic (signalé : une troupe qui RENTRE d'un
   objectif part de sa position, son pion le recouvrait et l'objectif ne s'ouvrait plus). Une
   troupe qu'on peut faire rebrousser chemin garde sa cible élargie (.recall-hit). */
.van-mark,
.hero {
  pointer-events: none;
}
/* 🏠 Anneau des troupes qui rentrent : turquoise, couleur prise par aucun autre pion. */
/* ⏱️ Les prochains à rentrer : en bas à gauche, à la hauteur des ronds, au-dessus du numéro de
   version. Petit et discret (demandé) : une colonne serrée, turquoise pour les retours (la
   couleur de l'anneau des pions qui rentrent), violet pour les arrivées chez nous. */
.map-eta {
  position: fixed;
  /* Collé au coin bas-gauche de la carte (demandé). Le numéro de version, toujours affiché
     dans ce coin, prend la dernière ligne du bloc (padding du bas) sans chevaucher les temps. */
  left: 0;
  bottom: 0;
  z-index: 50;
  min-width: 44px;
  min-height: 44px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  padding: 5px 6px calc(18px + env(safe-area-inset-bottom));
  border: 1px solid var(--line);
  border-width: 1px 1px 0 0;
  border-radius: 0 10px 0 0;
  background: color-mix(in srgb, var(--surface) 78%, transparent);
  color: var(--text);
  overflow: hidden;
  cursor: pointer;
}
.eta-grp {
  display: flex;
  flex-direction: column;
  gap: 1px;
  max-width: 100%;
}
.eta-h {
  font-size: 10px;
  line-height: 1;
  opacity: 0.8;
}
.eta-row {
  display: flex;
  align-items: baseline;
  gap: 3px;
  font-size: 12px;
  line-height: 1.2;
  white-space: nowrap;
}
.eta-who {
  font-size: 11px;
}
.eta-t {
  font-family: Oswald, sans-serif;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
.eta-h,
.eta-back .eta-t {
  color: #3ec9d6;
}
.eta-arr .eta-t {
  color: #b98cff;
}
.home-ring {
  fill: none;
  stroke: #3ec9d6;
  stroke-width: 0.75;
  filter: drop-shadow(0 0 1.2px rgba(62, 201, 214, 0.8));
  pointer-events: none;
}
.recall-hit {
  fill: transparent;
  cursor: pointer;
}
/* Les dessins d'une troupe laissent passer le toucher vers sa zone (`.recall-hit`) : sinon
   toucher l'emoji lui-même ne faisait rien (trouvé par le smoke, 2026-10-08). */
.hero,
.hero-emo,
.van-mark,
.crew-badge,
.infirm-badge {
  pointer-events: none;
}
/* 🧭 Le tracé d'un voyage se touche (il ouvre sa fiche) : une bande transparente plus large
   que le trait, dessinée sous les marqueurs. */
.recallable .van-mark,
.recallable .hero {
  stroke-dasharray: 1.2 0.8;
}
.van-emo {
  font-size: 3px;
  text-anchor: middle;
  pointer-events: none;
}
/* 🏥 Pastille « rentre à l'infirmerie », en haut à droite du marqueur. */
.infirm-badge {
  pointer-events: none;
}
.infirm-badge circle {
  fill: #fff;
  stroke: #d32f2f;
  stroke-width: 0.4;
}
.infirm-badge text {
  font-size: 2.7px;
  text-anchor: middle;
}

/* Chevrons de direction : s'allument un à un (délai croissant héros→cible) puis
   s'éteignent → sensation de flux dans le sens du déplacement. En boucle. */
.dir-arrow {
  fill: #4a9eff;
  stroke: none;
  opacity: 0;
  /* Le toucher passe au tracé (`.trail-hit`) dessous. */
  pointer-events: none;
  animation: dir-flow 1.5s ease-in-out infinite;
}
@keyframes dir-flow {
  0% {
    opacity: 0;
  }
  25% {
    opacity: 1;
  }
  55% {
    opacity: 0;
  }
  100% {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .dir-arrow {
    animation: none;
    opacity: 0.85;
  }
}
/* 🕳️ L'auréole d'une EMBUSCADE (faille débordée, v0.1009) : on VOIT ce qu'elle salit, sans rien
   sélectionner. ⚠️ `pointer-events: none` — elle couvre plusieurs POI, elle leur volerait
   leur clic. Teinte du DANGER (--d4), comme l'encart de la Tour de guet : les deux parlent
   de la même chose. Discrète (c'est un fond, pas un objet), mais son bord pointillé la
   distingue des cercles pleins de la carte. */
.detect-ring {
  fill: none;
  stroke: color-mix(in srgb, var(--text) 45%, transparent);
  stroke-width: 0.6;
  stroke-dasharray: 1.6 1.6;
  pointer-events: none;
}
.rift-halo {
  fill: color-mix(in srgb, var(--d4) 9%, transparent);
  stroke: color-mix(in srgb, var(--d4) 42%, transparent);
  stroke-width: 0.5;
  stroke-dasharray: 2 2;
  pointer-events: none;
}
/* 🕯️ Un objectif éteint : le fort en cendres, sans bannière, qu'on ne peut pas toucher. */
.ember-ghost {
  pointer-events: none;
}
/* Le fort s'efface, l'étiquette reste lisible. */
.ember-ghost .eg-bg,
.ember-ghost .eg-emo,
.ember-ghost .eg-mast {
  opacity: 0.55;
}
.ember-ghost .eg-bg {
  fill: color-mix(in srgb, var(--dim) 18%, var(--surface));
  stroke: var(--dim);
  stroke-width: 0.8;
  stroke-dasharray: 1.4 1;
}
.ember-ghost .eg-emo {
  font-size: 4px;
  text-anchor: middle;
  filter: grayscale(1);
}
.ember-ghost .eg-mast {
  stroke: var(--dim);
  stroke-width: 0.5;
}
.ember-ghost .eg-tag {
  font-size: 2.8px;
  font-weight: 700;
  text-anchor: middle;
  fill: var(--text);
  paint-order: stroke;
  stroke: var(--bg);
  stroke-width: 0.6px;
}
.ember-ghost.frozen .eg-bg,
.ember-ghost.frozen .eg-emo,
.ember-ghost.frozen .eg-mast {
  opacity: 0.4;
}
.hero {
  fill: var(--accent);
  filter: drop-shadow(0 0 2px var(--accent));
}
.hero-emo {
  font-size: 3.4px;
  text-anchor: middle;
}
/* La ville = l'enceinte de la Base en petit : mêmes pierres, mêmes bois.
   ⚠️ À cette taille (14 unités sur 200), c'est le CONTRASTE qui fait lire la forme, pas
   le détail : le rempart est donc la surface CLAIRE (pierre) et la cour la surface
   sombre. L'inverse — mur sombre bordé de clair, comme sur l'écran Base où il fait dix
   fois cette taille — se lisait ici comme un trou dans la prairie. */
/* ⚠️ Aucun contour de focus du navigateur (signalé : un cadre blanc restait autour de la
   ville en refermant sa fiche) ; au clavier, c'est le rempart qui passe à l'accent. */
.town {
  cursor: pointer;
  outline: none;
  -webkit-tap-highlight-color: transparent;
}
.town:focus,
.town:focus-visible {
  outline: none;
}
.town:focus-visible :deep(.town-wall) {
  stroke: var(--accent);
}
/* ── Rangée des voyages : une tuile par voyageur, sur UNE ligne ── */
/* ⚠️ DEUX COLONNES, plus une rangée qui défile (demandé par l'utilisateur). Le défilement
   horizontal cachait les convois au-delà du deuxième : on ne savait pas combien il y en
   avait sans balayer, et rien ne l'annonçait. Une grille les montre TOUS d'un coup.
   ⚠️ `minmax(0, 1fr)` et non `1fr` : sans le minimum à zéro, une piste de grille refuse
   de passer sous la taille de son contenu et la grille déborderait du cadre à 344 px. */
.van-card {
  background: var(--surface);
  color: var(--text);
  padding: 16px;
  border-radius: 16px;
  width: 360px;
  max-width: 92vw;
}
.van-kicker {
  margin-bottom: 10px;
  font-size: 12px;
  font-weight: 700;
  color: var(--dim);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.van-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 8px;
}
.trip-focus-halo.army-focus-halo {
  fill: rgb(255 93 93 / 18%);
  stroke-width: 1.6;
}
.trip-focus-halo {
  fill: rgb(255 93 93 / 28%);
  stroke: #ff5d5d;
  stroke-width: 1.2;
  pointer-events: none;
  transform-box: fill-box;
  transform-origin: center;
  animation: trip-halo 1.6s ease-in-out infinite;
}
@keyframes trip-halo {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.55;
    transform: scale(1.18);
  }
}
@media (prefers-reduced-motion: reduce) {
  .trip-focus-halo {
    animation: none;
  }
}
/* ⚠️ AVERTISSEMENT, pas interdiction : partir malgré un siège est un ARBITRAGE (une
   cargaison contre un risque), pas une faute. D3 quand ça se dégrade, D4 quand la base
   ne tient plus — deux crans, parce que « moins confortable » et « tu vas perdre » ne
   se disent pas de la même couleur. */
.sh-risk {
  font-size: 12px;
  color: var(--d3);
  margin: 4px 0 6px;
}
.sh-risk.bad {
  color: var(--d4);
  font-weight: 600;
}
.sh-ok {
  font-size: 12px;
  color: var(--d1);
  margin: 4px 0 6px;
}
.sh-send {
  width: 100%;
  /* ⚠️ Cible tactile 44 px minimum (règle mobile) : le padding seul donnait 43 px. */
  min-height: 44px;
  padding: 12px;
  border-radius: 12px;
  border: none;
  background: var(--accent);
  color: #15120e;
  font-weight: 800;
  font-size: 14px;
  cursor: pointer;
}
.sh-send:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.sheet-enter-active,
.sheet-leave-active {
  transition: all 0.2s ease;
}
.sheet-enter-from,
.sheet-leave-to {
  opacity: 0;
  transform: translateY(12px);
}
.empty {
  margin: 24px 16px;
  color: var(--dim);
  text-align: center;
  font-size: 13px;
}

.late-ask {
  width: min(92vw, 400px);
  padding: 16px;
  background: var(--surface);
  color: var(--text);
  border-radius: 14px;
}
.la-title {
  margin: 0 0 6px;
  font-family: Oswald, sans-serif;
  font-size: 18px;
  color: var(--d3);
}
.la-text {
  margin: 0 0 10px;
  font-size: 13px;
  line-height: 1.4;
  color: var(--dim);
}
.la-list {
  margin: 0 0 10px;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.la-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 8px;
  background: var(--surface-2);
  border-radius: 10px;
}
.la-emo {
  width: 40px;
  height: 40px;
  flex: 0 0 40px;
  display: grid;
  place-items: center;
  font-size: 26px;
  border-radius: 50%;
  overflow: hidden;
}
.la-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.la-name {
  font-weight: 600;
  font-size: 14px;
  overflow-wrap: anywhere;
}
.la-where {
  font-size: 12px;
  color: var(--dim);
}
.la-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  flex-wrap: wrap;
}
.la-btn {
  min-height: 44px;
  padding: 0 14px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: transparent;
  color: var(--text);
  font: inherit;
  font-weight: 600;
}
.la-btn.go {
  background: var(--d3);
  border-color: var(--d3);
  color: #15120e;
}
.late-note {
  color: var(--d3);
}
</style>
