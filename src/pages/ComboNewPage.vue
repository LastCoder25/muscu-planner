<template>
  <q-page class="combo-new">
    <header class="top">
      <button class="iconbtn" aria-label="Retour" @click="onBack">‹</button>
      <div class="top-title font-display">Nouveau Défi 360</div>
      <div class="top-spacer" />
    </header>

    <div v-if="loading" class="row flex-center q-pa-lg"><q-spinner color="primary" /></div>

    <template v-else>
      <!-- ÉTAPE 1 — RÉGLAGES : on renforce TOUT le corps ; volume (+ variété) -->
      <template v-if="step === 'setup'">
        <p class="intro">
          On renforce <b>tout le corps</b> sur {{ duration }} jours. Tu fais tes séries
          <b>quand tu veux</b> dans la période.
        </p>

        <!-- 🧩 Mode du défi : un objectif PAR EXERCICE (l'historique), ou un volume de séries
             PAR GROUPE MUSCULAIRE réparti librement entre les exos. -->
        <section class="set-card" data-test="mode-card">
          <div class="set-head">
            <span class="set-num">1</span>
            <span class="set-title">Façon de compter</span>
          </div>
          <div class="opt-list">
            <button
              v-for="o in MODE_OPTS"
              :key="o.id"
              type="button"
              class="obj-tile"
              :class="{ on: createMode === o.id }"
              :aria-pressed="createMode === o.id"
              :data-test="'mode-' + o.id"
              @click="createMode = o.id"
            >
              <span class="obj-emo">{{ o.emoji }}</span>
              <span class="obj-txt">
                <span class="ot-lbl">{{ o.label }}</span>
                <span class="ot-sub">{{ o.sub }}</span>
              </span>
            </button>
          </div>
        </section>

        <!-- Une carte par réglage, titre numéroté ; les options une par ligne : en ligne,
             sur téléphone, les tuiles tombaient à ~60-100 px et leurs libellés se coupaient. -->
        <section class="set-card">
          <div class="set-head">
            <span class="set-num">2</span>
            <span class="set-title">Ton niveau</span>
          </div>
          <div class="opt-list">
            <button
              v-for="o in LEVEL_OPTS"
              :key="o.id"
              type="button"
              class="obj-tile"
              :class="{ on: level === o.id }"
              @click="level = o.id"
            >
              <span class="obj-emo">{{ o.emoji }}</span>
              <span class="obj-txt">
                <span class="ot-lbl">{{ o.label }}</span>
                <span class="ot-sub">{{ o.sub }}</span>
              </span>
            </button>
          </div>
        </section>

        <section class="set-card">
          <div class="set-head">
            <span class="set-num">3</span>
            <span class="set-title">Zone du corps</span>
          </div>
          <div class="opt-list">
            <button
              v-for="o in ZONE_OPTS"
              :key="o.id"
              type="button"
              class="obj-tile"
              :class="{ on: zone === o.id }"
              @click="zone = o.id"
            >
              <span class="obj-emo">{{ o.emoji }}</span>
              <span class="obj-txt">
                <span class="ot-lbl">{{ o.label }}</span>
                <span class="ot-sub">{{ o.sub }}</span>
              </span>
            </button>
          </div>
          <div class="set-hint">Blessé ou envie de zapper une partie ? Choisis haut ou bas.</div>
        </section>

        <section class="set-card">
          <div class="set-head">
            <span class="set-num">4</span>
            <span class="set-title">Ton objectif</span>
          </div>
          <div class="opt-list">
            <button
              v-for="o in COMBO_OBJECTIVES"
              :key="o.id"
              type="button"
              class="obj-tile"
              :class="{ on: objective === o.id }"
              @click="objective = o.id"
            >
              <span class="obj-emo">{{ o.emoji }}</span>
              <span class="obj-txt">
                <span class="ot-lbl">{{ o.label }}</span>
                <span class="ot-sub">{{ o.sub }}</span>
              </span>
            </button>
          </div>
          <div class="chip-row">
            <span class="info-chip on">🎯 repère {{ repRangeLabel(objRange) }}</span>
            <span class="info-chip">⏱️ repos ~{{ objRange.rest }} s</span>
            <span v-if="sportsHint" class="info-chip">🏃 allégé pour {{ sportsHint }}</span>
          </div>
          <div class="set-hint">
            La fourchette exacte dépend de l’exercice (isolation, gainage, poids du corps,
            conditionnement) : elle est affichée sur chaque exo au récap et pendant le défi.
          </div>
        </section>

        <!-- Départ : caler le 360 sur un lundi, ou attendre la fin du précédent.
             Jamais dans le passé (les jours écoulés compteraient comme perdus). -->
        <section class="set-card">
          <div class="set-head">
            <span class="set-num">5</span>
            <span class="set-title">Départ et durée</span>
          </div>
          <div class="start-row">
            <button
              v-for="o in startChoices"
              :key="o.id"
              class="opt-tile start-chip"
              :class="{ on: startDate === o.date }"
              type="button"
              @click="pickStart(o.date)"
            >
              {{ o.label }}
            </button>
            <input
              class="start-input"
              type="date"
              :value="startDate"
              :min="today"
              :max="startMax"
              @change="pickStart(($event.target as HTMLInputElement).value)"
            />
          </div>
          <div v-if="startDate !== today" class="start-note">
            📅 Ce Défi 360 démarrera <b>{{ startTxt }}</b
            >.
          </div>
          <!-- Durée : une semaine par défaut ; plus court quand on est en déplacement ou
               pris un week-end. Objectifs et récompenses suivent au prorata. -->
          <div class="set-sub">Durée</div>
          <div class="dur-row">
            <button
              v-for="d in DURATION_OPTS"
              :key="d"
              class="opt-tile dur-tile"
              :class="{ on: duration === d }"
              type="button"
              @click="pickDuration(d)"
            >
              <span class="ot-lbl font-display">{{ d }} j</span>
            </button>
          </div>
          <div class="start-note">
            🏁 Fin <b>{{ endTxt }}</b>
            <span v-if="duration < COMBO_MAX_DAYS" class="dur-chip"
              >🧳 objectifs et récompenses à {{ sharePct }} %</span
            >
          </div>
        </section>
        <section class="set-card">
          <div class="set-head">
            <span class="set-num">6</span>
            <span class="set-title">Volume d'entraînement</span>
          </div>
          <div class="opt-list">
            <button
              v-for="o in VOLUME_OPTS"
              :key="o.id"
              type="button"
              class="obj-tile"
              :class="{ on: volume === o.id }"
              @click="volume = o.id"
            >
              <span class="obj-emo">{{ o.emoji }}</span>
              <span class="obj-txt"
                ><span class="ot-lbl">{{ o.label }}</span></span
              >
              <span class="obj-val"
                ><b class="font-display">{{ volSetsFor(o.id) }}</b> séries<small
                  v-if="duration < COMBO_MAX_DAYS"
                  class="obj-week"
                  >≈ {{ volSets(o.id) }}/sem.</small
                ></span
              >
            </button>
          </div>

          <div class="set-hint">
            Séries par groupe musculaire sur
            {{ periodLong === 'semaine' ? 'une semaine' : periodLong }}. Tu choisiras tes exercices
            à l’étape suivante, autant que tu veux par groupe : le volume du groupe est réparti
            entre eux.
          </div>
          <!-- 🧭 Repère de volume (jamais un blocage) : léger = bien pour une reprise, soutenu = bien
               si tu charges moins lourd. Suit le volume et la durée en direct. -->
          <ComboVolumeAdvice
            class="vol-advice-slot"
            :level="level"
            :duration="duration"
            :groups="adviceGroups"
          />

          <!-- 🗓️ RYTHME (éteint par défaut) : mieux répartir les séries sur la semaine. Le plafond est
               une information (« Triceps 4/5 aujourd'hui »), le minimum une pastille du bilan. -->
          <div class="day-rules" data-test="day-rules">
            <div class="dr-cap">🗓️ Répartir mes séries</div>
            <div v-for="r in dayRuleRows" :key="r.key" class="dr-row">
              <button
                type="button"
                class="dr-chip"
                :class="{ on: r.on.value }"
                :aria-pressed="r.on.value"
                :data-test="'rule-' + r.key"
                @click="r.on.value = !r.on.value"
              >
                {{ r.label }}
              </button>
              <div v-if="r.on.value" class="dr-step">
                <button
                  type="button"
                  class="dr-pm"
                  :aria-label="'Moins : ' + r.label"
                  :disabled="r.val.value <= 1"
                  @click="r.val.value -= 1"
                >
                  −
                </button>
                <b class="font-display">{{ r.val.value }}</b>
                <button
                  type="button"
                  class="dr-pm"
                  :aria-label="'Plus : ' + r.label"
                  :disabled="r.val.value >= COMBO_DAY_RULE_MAX"
                  @click="r.val.value += 1"
                >
                  +
                </button>
              </div>
              <p class="dr-sub">{{ r.sub }}</p>
            </div>
          </div>
        </section>

        <div class="foot-bar cta-bar">
          <div class="cta-stack">
            <!-- Le récap suit chaque réglage en direct, toujours sous les yeux. -->
            <div class="sum-chips">
              <span class="sum-chip"
                ><b>{{ activeCount }}</b> groupes</span
              >
              <span class="sum-chip"
                ><b>{{ totalSets }}</b> séries / {{ periodShort }}</span
              >
              <!-- 🔑 Ce que ce défi rapportera en clé s'il est bouclé : sa part de semaine, ou rien tant
                   que le volume reste sous le seuil (affiché, pour ne plus le découvrir à la fin). -->
              <span
                class="sum-chip"
                :class="{ dim: !keyPart }"
                :title="keyTitle"
                data-test="key-chip"
                >🔑 <b>{{ keyTxt }}</b></span
              >
            </div>
            <q-btn
              class="foot-cta"
              color="primary"
              text-color="dark"
              no-caps
              unelevated
              icon-right="arrow_forward"
              label="Choisir mes exercices"
              :disable="activeCount === 0 || !profileReady"
              @click="startDraft"
            />
            <button
              type="button"
              class="cta-auto"
              :disabled="creating || !profileReady"
              @click="createCombo"
            >
              Ou créer avec une sélection auto
            </button>
          </div>
        </div>
      </template>

      <!-- ÉTAPE 2 — DRAFT : un emplacement à la fois, tuiles animées -->
      <template v-else-if="step === 'draft' && curSlot">
        <div class="draft-progress">
          <span>Emplacement {{ draftIndex + 1 }} / {{ draftKeys.length }}</span>
          <div class="dp-bar">
            <div
              class="dp-fill"
              :style="{ width: ((draftIndex + 1) / draftKeys.length) * 100 + '%' }"
            />
          </div>
        </div>

        <div class="draft-head">
          <span class="slot-emo">{{ curSlot.emoji }}</span>
          <div class="slot-main">
            <div class="slot-label font-display">
              {{ curSlot.label }}
              <span v-if="!curSlot.essential" class="slot-opt">option</span>
            </div>
            <div class="slot-hint">{{ curSlot.hint }}</div>
          </div>
        </div>
        <div class="draft-instr">
          <span v-if="isGroupMode"
            >Choisis les exercices au menu du groupe : tu y répartis tes séries comme tu veux</span
          >
          <span v-else>Choisis autant d’exercices que tu veux, variantes comprises</span>
          <span class="di-note" :class="{ full: pickCount(curKey) > 0 }">
            {{ pickCount(curKey) }} choisi{{ pickCount(curKey) > 1 ? 's' : '' }}
          </span>
        </div>

        <!-- Faisables avec ton matériel (poids du corps inclus) -->
        <template v-if="shownMine.length">
          <div v-if="shownOther.length" class="grp-label">🎒 Avec ton matériel</div>
          <div class="tile-grid">
            <template v-for="b in shownMine" :key="b.key">
              <ExerciseFamily
                v-if="b.kind === 'family'"
                :fam-key="b.key"
                :label="b.label"
                :ladder="b.ladder"
                :steps="stepsOf(b.items)"
                :selected="picks[curKey]?.exercise_ids ?? []"
                @pick="toggleExo(curKey, $event)"
              />
              <!-- Un exo seul : `[b.item]` redonne son nom `e` à la tuile d'origine. -->
              <div
                v-for="e in b.kind === 'single' ? [b.item] : []"
                :key="e.id"
                class="dcell"
              >
                <button
                  type="button"
                  class="dtile"
                  :class="{
                    on: isSelected(curKey, e.id),
                  }"
                  @click="toggleExo(curKey, e.id)"
                >
                  <div class="dtile-media">
                    <ExerciseAnim
                      v-if="hasAnim(e.id)"
                      :exercise-id="e.id"
                      :size="tileMedia"
                      :title="e.name"
                    />
                    <img v-else-if="exImg(e.id)" :src="exImg(e.id)" :alt="e.name" loading="lazy" />
                    <span v-else class="dtile-badge"
                      ><q-icon name="fitness_center" size="24px"
                    /></span>
                    <q-icon v-if="favSet.has(e.id)" name="star" size="15px" class="dtile-fav" />
                    <span
                      v-if="isNoEquipmentExercise(e.equipment_required, e.tags)"
                      class="bw-ic"
                      title="Poids du corps (aucun matériel)"
                      >🤸</span
                    >
                    <div v-if="isSelected(curKey, e.id)" class="dtile-check">
                      <q-icon name="check_circle" size="22px" />
                    </div>
                  </div>
                  <div class="dtile-name">{{ e.name }}</div>
                  <div class="dtile-mus">{{ e.muscle_primary }}</div>
                </button>
                <span class="dcell-zoom">
                  <ExerciseZoom :exercise-id="e.id" :name="e.name" />
                </span>
              </div>
            </template>
          </div>
        </template>

        <!-- Autres exos (matériel de salle non possédé) — accessibles si tu vas en salle -->
        <template v-if="shownOther.length">
          <!-- 🏋️ Replié par défaut : pas de machine de salle sous les yeux de qui n'y va pas. -->
          <button
            v-if="shownMine.length"
            type="button"
            class="gym-toggle"
            :aria-expanded="showGym"
            @click="showGym = !showGym"
          >
            🏋️ {{ showGym ? 'Masquer' : 'Voir' }} le matériel de salle
            <span class="gym-count">{{ shownOther.length }}</span>
          </button>
          <div v-if="showGymNow" class="grp-label alt">🏋️ En salle (autre matériel)</div>
          <div v-if="showGymNow" class="tile-grid">
            <template v-for="b in shownOther" :key="b.key">
              <ExerciseFamily
                v-if="b.kind === 'family'"
                :fam-key="b.key"
                :label="b.label"
                :ladder="b.ladder"
                :steps="stepsOf(b.items)"
                :selected="picks[curKey]?.exercise_ids ?? []"
                @pick="toggleExo(curKey, $event)"
              />
              <!-- Un exo seul : `[b.item]` redonne son nom `e` à la tuile d'origine. -->
              <div
                v-for="e in b.kind === 'single' ? [b.item] : []"
                :key="e.id"
                class="dcell"
              >
                <button
                  type="button"
                  class="dtile"
                  :class="{
                    on: isSelected(curKey, e.id),
                  }"
                  @click="toggleExo(curKey, e.id)"
                >
                  <div class="dtile-media">
                    <ExerciseAnim
                      v-if="hasAnim(e.id)"
                      :exercise-id="e.id"
                      :size="tileMedia"
                      :title="e.name"
                    />
                    <img v-else-if="exImg(e.id)" :src="exImg(e.id)" :alt="e.name" loading="lazy" />
                    <span v-else class="dtile-badge"
                      ><q-icon name="fitness_center" size="24px"
                    /></span>
                    <q-icon v-if="favSet.has(e.id)" name="star" size="15px" class="dtile-fav" />
                    <span
                      v-if="isNoEquipmentExercise(e.equipment_required, e.tags)"
                      class="bw-ic"
                      title="Poids du corps (aucun matériel)"
                      >🤸</span
                    >
                    <div v-if="isSelected(curKey, e.id)" class="dtile-check">
                      <q-icon name="check_circle" size="22px" />
                    </div>
                  </div>
                  <div class="dtile-name">{{ e.name }}</div>
                  <div class="dtile-mus">{{ e.muscle_primary }}</div>
                </button>
                <span class="dcell-zoom">
                  <ExerciseZoom :exercise-id="e.id" :name="e.name" />
                </span>
              </div>
            </template>
          </div>
        </template>

        <div class="foot-bar draft-foot">
          <button type="button" class="draft-nav" @click="prevSlot">
            ‹ {{ draftIndex === 0 ? 'Réglages' : 'Précédent' }}
          </button>
          <button v-if="!curSlot.essential" type="button" class="draft-skip" @click="skipSlot">
            Passer
          </button>
          <q-btn
            color="primary"
            text-color="dark"
            no-caps
            :icon-right="isLastDraft ? 'checklist' : 'arrow_forward'"
            :label="isLastDraft ? 'Récap' : 'Suivant'"
            :disable="pickCount(curKey) === 0"
            @click="nextSlot"
          />
        </div>
      </template>

      <!-- ÉTAPE 3 — RÉCAP : volume/charge éditables + créer -->
      <template v-else>
        <p v-if="isGroupMode" class="intro">
          Ajuste le <b>volume de chaque groupe</b> : tu répartis ensuite tes séries comme tu veux
          entre ses exercices (1 ou 2 sur l’un, 5 ou 6 sur celui que tu préfères).
        </p>
        <p v-else class="intro">
          Ajuste le <b>volume</b> et la <b>charge</b>, puis lance ton défi.
        </p>
        <ComboVolumeAdvice
          v-if="recapKeys.length"
          class="vol-advice-slot"
          :level="level"
          :duration="duration"
          :groups="adviceGroups"
        />
        <ComboMuscleVolume
          v-if="recapKeys.length && muscleTargets"
          :groups="planGroups"
          :targets="muscleTargets"
          :min-sets="targetMin('sets')"
          :even="isGroupMode"
          :can-undo="canUndoRebalance"
          @apply="applyRebalance"
          @undo="undoRebalance"
        />
        <div v-if="!recapKeys.length" class="no-ex">
          Aucun exercice choisi.
          <button class="link-btn" @click="step = 'draft'">Revenir au choix</button>
        </div>
        <div v-for="key in recapKeys" :key="key" class="slot-card">
          <div class="slot-head">
            <span class="slot-emo">{{ slotOf(key)?.emoji }}</span>
            <div class="slot-main">
              <div class="slot-label font-display">{{ slotOf(key)?.label }}</div>
              <div class="slot-hint">
                {{ pickCount(key) }} exo{{ pickCount(key) > 1 ? 's' : '' }}
              </div>
            </div>
            <button type="button" class="ex-add" @click="editSlot(key)">Modifier</button>
          </div>
          <div class="ex-choices">
            <span v-for="e in selectedExos(key)" :key="e.id" class="ex-chip on">{{ e.name }}</span>
          </div>
          <div class="leg-cfg">
            <div v-if="!isGroupMode" class="cfg-row cfg-mode">
              <span class="cfg-lbl">Compter en</span>
              <div class="mode-toggle tri" role="group" aria-label="Mode de comptage">
                <button
                  type="button"
                  :class="{ on: slotMode(key) === 'sets' }"
                  :aria-pressed="slotMode(key) === 'sets'"
                  @click="setMode(key, 'sets')"
                >
                  Séries
                </button>
                <button
                  type="button"
                  :class="{ on: slotMode(key) === 'reps' }"
                  :aria-pressed="slotMode(key) === 'reps'"
                  @click="setMode(key, 'reps')"
                >
                  Répétitions
                </button>
              </div>
            </div>
            <!-- ⏱️ Un exo AU TEMPS : compté en durée (30 s par série visée) ou en séries de tenues. -->
            <div v-if="holdExos(key).length" class="cfg-holds" :data-test="'holds-' + key">
              <div v-for="e in holdExos(key)" :key="e.id" class="hold-row">
                <span class="hold-name">{{ e.name }}</span>
                <div class="mode-toggle hold-toggle" role="group" :aria-label="'Compter ' + e.name">
                  <button
                    type="button"
                    :class="{ on: !holdAsSets(key, e.id) }"
                    :aria-pressed="!holdAsSets(key, e.id)"
                    :data-test="'hold-time-' + e.id"
                    @click="setHoldUnit(key, e.id, false)"
                  >
                    Durée
                  </button>
                  <button
                    type="button"
                    :class="{ on: holdAsSets(key, e.id) }"
                    :aria-pressed="holdAsSets(key, e.id)"
                    :data-test="'hold-sets-' + e.id"
                    @click="setHoldUnit(key, e.id, true)"
                  >
                    Séries
                  </button>
                </div>
              </div>
              <div class="hold-hint">
                Durée : des bulles de {{ COMBO_HOLD_SEC }} s à remplir · Séries : chaque tenue est
                une série, saisie en secondes
              </div>
            </div>
            <div class="cfg-row">
              <span class="cfg-lbl"
                >{{ picks[key]?.count_mode === 'reps' ? 'Reps' : 'Séries' }} /
                {{ periodLong }}</span
              >
              <div class="stepper">
                <button type="button" @click="bumpTarget(key, -1)">−</button>
                <span class="stp-v font-display">{{ picks[key]?.target ?? 0 }}</span>
                <button type="button" @click="bumpTarget(key, 1)">+</button>
              </div>
            </div>
            <div v-if="!isGroupMode && picks[key]?.count_mode === 'reps'" class="cfg-habit">
              <template v-for="h in slotProposal(key).lines" :key="h.name">
                <div v-if="h.habit !== null">
                  Tu fais d’habitude ~<b>{{ h.habit }} reps</b> par semaine ({{ h.name }}).
                </div>
              </template>
              <button
                v-if="slotProposal(key).target !== picks[key]?.target"
                type="button"
                class="cfg-apply"
                @click="applyProposal(key)"
              >
                ↺ Proposé : {{ slotProposal(key).target }} reps
              </button>
            </div>
            <div v-if="isGroupMode" class="cfg-group-note" :data-test="'group-note-' + key">
              {{ pickCount(key) }} exo{{ pickCount(key) > 1 ? 's' : '' }} au menu · pas d’objectif
              par exo : seul le total de {{ picks[key]?.target }} séries compte.
            </div>
            <ComboGroupBalance
              v-if="menuBalance[key]"
              :balance="menuBalance[key]!"
              of="exos"
              :data-test="'balance-' + key"
            />
            <div class="cfg-range">🎯 {{ slotRangeLabel(key) }} par série</div>
            <!-- 🍰 Répartition entre les exos : parts égales par défaut, ajustables une à une. -->
            <div
              v-if="!isGroupMode && pickCount(key) > 1"
              class="cfg-split"
              :data-test="'split-' + key"
            >
              <div class="cs-head">
                <span>
                  Répartition
                  {{ picks[key]?.alloc ? 'choisie' : 'proposée' }}
                  · total <b :data-test="'split-total-' + key">{{ picks[key]?.target }}</b>
                  {{ picks[key]?.count_mode === 'reps' ? 'reps' : 'séries' }}
                </span>
                <button
                  v-if="picks[key]?.alloc"
                  type="button"
                  class="cfg-apply"
                  @click="resetShares(key)"
                >
                  ↺ À parts égales
                </button>
              </div>
              <div v-for="e in selectedExos(key)" :key="e.id" class="cs-row">
                <span class="cs-name">{{ e.name }}</span>
                <div class="stepper cs-step">
                  <button
                    type="button"
                    :aria-label="'Une série de moins pour ' + e.name"
                    :data-test="'less-' + e.id"
                    @click="nudgeShare(key, e.id, -1)"
                  >
                    −
                  </button>
                  <span class="stp-v font-display" :data-test="'share-' + e.id">{{
                    shares(key)[e.id] ?? 0
                  }}</span>
                  <button
                    type="button"
                    :aria-label="'Une série de plus pour ' + e.name"
                    :data-test="'more-' + e.id"
                    @click="nudgeShare(key, e.id, 1)"
                  >
                    +
                  </button>
                </div>
              </div>
              <div class="cs-unit">
                {{ picks[key]?.count_mode === 'reps' ? 'reps' : 'séries' }} par exo · le total ne
                change pas : une part prise à un exo est rendue à l’autre
              </div>
            </div>
            <div class="cfg-row">
              <span class="cfg-lbl">Charge départ (kg, option)</span>
              <q-input
                v-model.number="picks[key]!.weight_kg"
                type="number"
                dense
                filled
                placeholder="—"
                style="max-width: 90px"
              />
            </div>
          </div>
        </div>
        <div class="foot-bar">
          <button type="button" class="draft-nav" @click="step = 'draft'">‹ Exercices</button>
          <q-btn
            color="primary"
            text-color="dark"
            no-caps
            size="lg"
            icon="check"
            label="Créer le Défi 360"
            :loading="creating"
            :disable="!recapKeys.length || !profileReady"
            @click="createCombo"
          />
        </div>
      </template>
    </template>
  </q-page>
</template>

<script setup lang="ts">
import ExerciseZoom from '@/components/ExerciseZoom.vue';
import {
  startOptions,
  startLabel,
  isStartAllowed,
  addDaysUtcIso,
  START_MAX_AHEAD_DAYS,
} from '@/lib/startDate';
import { ref, reactive, computed, onMounted, watch, nextTick } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { comboRepeatDraft } from '@/lib/comboRepeat';
import { backOr } from '@/lib/nav';
import { useQuasar } from 'quasar';
import { useAuthStore } from '@/stores/auth';
import { useProfileStore } from '@/stores/profile';
import { useLibraryStore, type ExerciseRow } from '@/stores/library';
import { useComboStore } from '@/stores/combo';
import { useChallengesStore, isCardioChallengeRow } from '@/stores/challenges';
import {
  COMBO_SLOTS,
  COMBO_OBJECTIVES,
  familyBlocksBy,
  ladderStepOf,
  variantFamilyKey,
  type ComboSlot,
} from '@/data/combo';
import { exoAvailability, occupantReason, occupantsOf } from '@/lib/exoExclusivity';
import { useLogsStore } from '@/stores/logs';
import { exerciseRepDays, proposeRepsTarget } from '@/lib/repsHabit';
import { CHEST_REF_SETS, comboKeyShare } from '@/lib/comboChest';
import { isTennisExercise } from '@/lib/tennisTraining';
import {
  suggestFullBodyPlan,
  comboTogglePick,
  comboMoveShare,
  comboSplit,
  comboWeeklySets,
  comboMuscleInZone,
  comboEmphasis,
  COMBO_HOLD_SEC,
  objectiveToGoal,
  COMBO_MIN_DAYS,
  COMBO_MAX_DAYS,
  comboDayShare,
  comboProrata,
  type ComboVolume,
  type ComboZone,
  type ComboLeg,
  type ComboCountMode,
  type ComboMode,
} from '@/lib/combo';
import {
  repRangeFor,
  repRangeForExercise,
  repRangeLabel,
  DEFAULT_OBJECTIVE,
} from '@/lib/repScheme';
import type { Objective } from '@/lib/types';
import {
  repWeightFromExercise,
  isBodyweightExercise,
  isNoEquipmentExercise,
  logicalToday,
} from '@/lib/challenges';
import { exerciseImage, exerciseFrames } from '@/data/exerciseImages';
import ExerciseAnim from '@/components/ExerciseAnim.vue';
import ExerciseFamily, { type FamilyStep } from '@/components/ExerciseFamily.vue';
import { EQUIPMENT_ITEMS } from '@/data/profileOptions';
import { exerciseInterest } from '@/data/exerciseInterest';
import {
  COMBO_DAY_CAP_DEFAULT,
  COMBO_DAY_MIN_DEFAULT,
  COMBO_DAY_RULE_MAX,
} from '@/lib/comboDayRules';
import ComboVolumeAdvice from '@/components/ComboVolumeAdvice.vue';
import ComboMuscleVolume from '@/components/ComboMuscleVolume.vue';
import { balanceTargets, type PlanGroup } from '@/lib/muscleVolume';
import ComboGroupBalance from '@/components/ComboGroupBalance.vue';
import { comboGroupBalance, type ComboGroupBalance as GroupBalance } from '@/lib/comboBalance';
import type { Level } from '@/lib/types';

const router = useRouter();
const route = useRoute();
const $q = useQuasar();
const auth = useAuthStore();
const profileStore = useProfileStore();
const library = useLibraryStore();
const combo = useComboStore();
const challenges = useChallengesStore();
const logs = useLogsStore();

const lib = ref<ExerciseRow[]>([]);
const loading = ref(true);
// Profil chargé (objectif réel du joueur) : tant que faux, `objective` vaut le défaut et on
// ne crée rien — sinon la fourchette figée dans le défi ne serait pas celle de son objectif.
const profileReady = ref(false);
const creating = ref(false);
// Niveau : pré-réglé sur le profil mais MODIFIABLE ici (pilote volume/variété/
// groupes accessoires). Ne change pas le profil.
const level = ref<Level>('intermediaire');
const favSet = computed(() => new Set(profileStore.profile?.favorite_exercises ?? []));

const LEVEL_OPTS: { id: Level; emoji: string; label: string; sub: string }[] = [
  { id: 'debutant', emoji: '🐣', label: 'Débutant', sub: 'je découvre' },
  { id: 'intermediaire', emoji: '🧗', label: 'Intermédiaire', sub: 'je pratique' },
  { id: 'avance', emoji: '🦾', label: 'Avancé', sub: 'des années' },
];

const tileMedia = 104;

// 🧩 Façon de compter : par exercice (défaut, comme avant) ou par groupe musculaire.
const MODE_OPTS: { id: ComboMode; emoji: string; label: string; sub: string }[] = [
  { id: 'exo', emoji: '🎯', label: 'Par exercice', sub: 'chaque exo a son objectif de séries' },
  {
    id: 'group',
    emoji: '🧩',
    label: 'Par groupe musculaire',
    sub: 'un volume de séries par groupe, à répartir comme tu veux entre ses exos',
  },
];
const createMode = ref<ComboMode>('exo');
const isGroupMode = computed(() => createMode.value === 'group');
// Le comptage en reps n'existe pas en mode groupe : on revient aux séries, sans perte.
watch(createMode, (m) => {
  if (m !== 'group') return;
  for (const p of Object.values(picks)) {
    if (p.count_mode !== 'reps') continue;
    p.count_mode = 'sets';
    p.target = Math.max(targetMin('sets'), p.setsTarget);
    p.alloc = undefined;
  }
});

// Wizard : réglages → draft (choix des exos, un emplacement à la fois) → récap.
const step = ref<'setup' | 'draft' | 'recap'>('setup');

// Date de DÉBUT choisie (défaut : aujourd'hui).
const today = logicalToday();
const startDate = ref(today);
const startChoices = computed(() => startOptions(today));
const startTxt = computed(() => startLabel(startDate.value, today));
const startMax = addDaysUtcIso(today, START_MAX_AHEAD_DAYS);
function pickStart(d: string) {
  if (isStartAllowed(d, today)) startDate.value = d;
}

// Durée du défi (3 à 7 jours) : objectifs au prorata d'une semaine.
const DURATION_OPTS = Array.from(
  { length: COMBO_MAX_DAYS - COMBO_MIN_DAYS + 1 },
  (_, i) => COMBO_MIN_DAYS + i,
);
const duration = ref(COMBO_MAX_DAYS);
// 🗓️ Règles du jour, éteintes par défaut (`comboDayRules`).
const capOn = ref(false);
const capVal = ref(COMBO_DAY_CAP_DEFAULT);
const minOn = ref(false);
const minVal = ref(COMBO_DAY_MIN_DEFAULT);
const dayRuleRows = [
  {
    key: 'cap',
    label: 'Plafond par groupe et par jour',
    sub: 'Affiche « Triceps 4/5 aujourd’hui » à la saisie. Une information : rien n’est bloqué.',
    on: capOn,
    val: capVal,
  },
  {
    key: 'min',
    label: 'Minimum de séries par jour',
    sub: 'Le bilan compte les jours où tu atteins ce minimum.',
    on: minOn,
    val: minVal,
  },
];
const sharePct = computed(() => Math.round(comboDayShare(duration.value) * 100));
const endTxt = computed(() =>
  startLabel(addDaysUtcIso(startDate.value, duration.value - 1), today),
);
const periodShort = computed(() =>
  duration.value === COMBO_MAX_DAYS ? 'sem.' : `${duration.value} j`,
);
const periodLong = computed(() =>
  duration.value === COMBO_MAX_DAYS ? 'semaine' : `${duration.value} jours`,
);
// Changer la durée REMET À L'ÉCHELLE les objectifs déjà réglés (exos choisis conservés).
function pickDuration(d: number) {
  const from = comboDayShare(duration.value);
  duration.value = d;
  const to = comboDayShare(d);
  for (const p of Object.values(picks)) {
    if (!p.target) continue;
    p.target = Math.max(targetMin(p.count_mode), Math.round((p.target * to) / from));
    p.setsTarget = Math.max(targetMin('sets'), Math.round((p.setsTarget * to) / from));
  }
}
// Plancher d'un objectif : 10 reps, ou 3 séries d'une semaine ramenées à la durée.
function targetMin(mode: ComboCountMode): number {
  return mode === 'reps' ? 10 : comboProrata(3, duration.value);
}

// Réglages : zone (full/haut/bas) + volume (séries/groupe). Le nombre d'exos de chaque groupe
// n'est PAS demandé ici : on le découvre en choisissant (aucun plafond, variantes comprises).
const zone = ref<ComboZone>('full');
const volume = ref<ComboVolume>('moderate');
// Objectif du défi : pré-réglé depuis le profil (modifiable ici). Il pilote DEUX
// choses — le volume par groupe (via objectiveToGoal : sculpter = haut/bras, perf =
// chaîne postérieure) ET la FOURCHETTE DE REPS conseillée par exo.
// ⚠️ On choisit ici l’objectif RÉEL (5 valeurs), pas le triplet sculpt/perf/équilibré :
// objectiveToGoal écrase force ET endurance dans 'perf', or c’est exactement la
// distinction qui décide de la fourchette (4-6 contre 15-20). Le triplet reste utilisé
// pour le volume, dérivé de ce choix.
const objective = ref<Objective>(DEFAULT_OBJECTIVE);
// La fourchette suit le choix en direct → on VOIT ce que l’objectif change.
const objRange = computed(() => repRangeFor(objective.value));
// Sports pratiqués + muscles prioritaires (profil) → complémentarité (allège les
// groupes déjà sollicités, renforce les prioritaires). Recalculé à chaque changement.
const emphasis = computed(() =>
  comboEmphasis(
    objectiveToGoal(objective.value),
    profileStore.profile?.sports ?? null,
    profileStore.profile?.preferences?.priority_muscles ?? null,
  ),
);
// Résumé lisible de l'adaptation aux sports (pour informer l'utilisateur).
const sportsHint = computed(() => {
  const names = (profileStore.profile?.sports ?? []).map((s) => s.name);
  return names.length ? names.join(', ') : '';
});

const ZONE_OPTS: { id: ComboZone; emoji: string; label: string; sub: string }[] = [
  { id: 'full', emoji: '🧍', label: 'Tout le corps', sub: 'full-body' },
  { id: 'haut', emoji: '⬆️', label: 'Haut', sub: 'buste & bras' },
  { id: 'bas', emoji: '⬇️', label: 'Bas', sub: 'jambes & fessiers' },
];

const VOLUME_OPTS: { id: ComboVolume; emoji: string; label: string }[] = [
  { id: 'light', emoji: '🌱', label: 'Léger' },
  { id: 'moderate', emoji: '💪', label: 'Modéré' },
  { id: 'intense', emoji: '🔥', label: 'Intense' },
];
// Séries/sem d'un groupe essentiel selon le volume choisi (affiché sur les tuiles).
function volSets(v: ComboVolume): number {
  return comboWeeklySets(level.value, v, true);
}
// Le même volume ramené à la durée choisie à l'étape précédente (prorata, jamais sous 1).
function volSetsFor(v: ComboVolume): number {
  return comboProrata(volSets(v), duration.value);
}

const enabled = reactive<Record<string, boolean>>({}); // emplacement inclus dans le défi
const picks = reactive<
  Record<
    string,
    {
      exercise_ids: string[];
      target: number;
      /** Objectif en SÉRIES, gardé quand on passe en reps : sert de repli à la proposition
       *  (séries × milieu de fourchette) et rend le retour en « Séries » sans perte. */
      setsTarget: number;
      weight_kg: number | null;
      count_mode: ComboCountMode;
      /** Répartition choisie entre les exos (absente = parts égales). */
      alloc?: Record<string, number>;
      /** ⏱️ Exos AU TEMPS comptés en SÉRIES de tenues (les autres exos au temps : en durée). */
      holdSets?: string[];
    }
  >
>({});
// ── Draft (choix séquentiel) ──
const draftKeys = ref<string[]>([]);
const draftIndex = ref(0);
const curKey = computed(() => draftKeys.value[draftIndex.value] ?? '');
const curSlot = computed(() => COMBO_SLOTS.find((s) => s.key === curKey.value) ?? null);
const isLastDraft = computed(() => draftIndex.value === draftKeys.value.length - 1);
function slotOf(key: string) {
  return COMBO_SLOTS.find((s) => s.key === key) ?? null;
}

function startDraft() {
  draftKeys.value = COMBO_SLOTS.filter((s) => enabled[s.key]).map((s) => s.key);
  draftIndex.value = 0;
  step.value = 'draft';
}
function nextSlot() {
  if (isLastDraft.value) step.value = 'recap';
  else draftIndex.value++;
}
function prevSlot() {
  if (draftIndex.value === 0) step.value = 'setup';
  else draftIndex.value--;
}
function skipSlot() {
  enabled[curKey.value] = false;
  if (picks[curKey.value]) picks[curKey.value]!.exercise_ids = [];
  nextSlot();
}
function editSlot(key: string) {
  const i = draftKeys.value.indexOf(key);
  draftIndex.value = i >= 0 ? i : 0;
  step.value = 'draft';
}
function onBack() {
  if (step.value === 'recap') step.value = 'draft';
  else if (step.value === 'draft') step.value = 'setup';
  else backOr(router, '/challenges');
}

const hasAnim = (id: string) => !!exerciseFrames(id);
const exImg = (id: string) => exerciseImage(id);

// Places prises par les challenges MUSCU actifs. EXCLUSIVITÉ PAR EXERCICE : un exo est soit en
// challenge, soit en 360, jamais les deux — SAUF un exo qui se fractionne (tractions, pompes,
// dips) occupé par un challenge FRACTIONNÉ : le 360 peut le prendre en séries/reps (le fractionné
// a ses propres prises, cf. `exoExclusivity`).
const challengeOccupants = computed(() =>
  occupantsOf(
    challenges.list.filter((c) => !isCardioChallengeRow(c)),
    [],
  ),
);
/** Ce qui empêche le 360 de prendre cet exo (un challenge actif), ou null. */
function takenByChallenge(exerciseId: string): string | null {
  const b = exoAvailability(exerciseId, challengeOccupants.value).classic;
  return b ? occupantReason(b) : null;
}
// Exos candidats d'un emplacement : reps, muscle_primary du slot, matériel possédé
// (favoris en tête). Exclut les exos déjà pris par un défi muscu actif.
function candidates(slot: ComboSlot): ExerciseRow[] {
  return lib.value
    .filter(
      (e) =>
        // Les exos au TEMPS (gainage) sont désormais admis (mode DURÉE, secondes) → ils
        // n'apparaissent que dans l'emplacement Gainage (filtre par muscle ci-dessous).
        slot.muscles.includes(e.muscle_primary ?? '') &&
        comboMuscleInZone(e.muscle_primary, zone.value) &&
        // Les exos d'entraînement tennis vivent dans leurs challenges, pas dans le 360.
        !isTennisExercise(e) &&
        !takenByChallenge(e.id),
    )
    .sort(
      (a, b) =>
        (favSet.value.has(b.id) ? 1 : 0) - (favSet.value.has(a.id) ? 1 : 0) ||
        // Les variantes après les exos de base : la présélection ne prend jamais « pompes archer »
        // avant « pompes ».
        (a.tags?.includes('variante') ? 1 : 0) - (b.tags?.includes('variante') ? 1 : 0),
    );
}
// Matériel possédé (atomes) → un exo est « faisable » si TOUS ses atomes requis
// sont possédés (poids du corps = aucun atome → toujours faisable).
const ownedSet = computed(() => new Set<string>(profileStore.profile?.available_equipment ?? []));
function canDo(e: ExerciseRow): boolean {
  return (e.equipment_required ?? []).every((r) => ownedSet.value.has(r));
}
// Deux groupes pour le draft : ce que tu peux faire chez toi vs le reste (salle).
function mineCandidates(slot: ComboSlot): ExerciseRow[] {
  return candidates(slot).filter(canDo);
}
// 🪜 Ce qui s'AFFICHE : une tuile par FAMILLE (pompes, relevés de jambes…), ses niveaux du plus
// facile au plus dur. La présélection (`applyPlan`) lit l'ordre d'origine (un favori passe avant
// sa famille), pas celui-ci. ⚠️ On regroupe TOUS les candidats, matériel possédé ou non : une
// famille qui mêle le sol et la barre reste UNE tuile (les niveaux sans ton matériel sont estompés),
// et elle va dans « Avec ton matériel » dès qu'un de ses niveaux y est faisable.
const blocks = computed(() =>
  curSlot.value ? familyBlocksBy(candidates(curSlot.value), (e) => e.id) : [],
);
const blockDoable = (b: (typeof blocks.value)[number]) =>
  b.kind === 'single' ? canDo(b.item) : b.items.some(canDo);
const shownMine = computed(() => blocks.value.filter(blockDoable));
const shownOther = computed(() => blocks.value.filter((b) => !blockDoable(b)));
const EQUIP_LABELS: Record<string, string> = Object.fromEntries(
  EQUIPMENT_ITEMS.map((e) => [e.value, e.label]),
);
/** Les niveaux d'une famille, avec le matériel qui manque (estompé) et le rang dans l'escalier. */
function stepsOf(items: ExerciseRow[]): FamilyStep[] {
  return items.map((e) => ({
    id: e.id,
    name: e.name,
    step: ladderStepOf(e.id)?.step ?? null,
    interest: exerciseInterest(e.id),
    gear: canDo(e)
      ? null
      : (e.equipment_required ?? [])
          .filter((r) => !ownedSet.value.has(r))
          .map((r) => EQUIP_LABELS[r] ?? r)
          .join(' + '),
    fav: favSet.value.has(e.id),
    time: e.unit === 'time',
  }));
}
/** Le matériel de salle : replié, sauf si rien n'est faisable chez toi pour cet emplacement
 *  (sinon l'écran serait vide) ou si tu l'as déplié. */
const showGym = ref(false);
const showGymNow = computed(() => !!curSlot.value && (showGym.value || !shownMine.value.length));
function selectedExos(key: string): ExerciseRow[] {
  const ids = picks[key]?.exercise_ids ?? [];
  return ids.map((id) => lib.value.find((e) => e.id === id)).filter((e): e is ExerciseRow => !!e);
}
// Fourchette conseillée d’un emplacement au récap. Les exos d’un emplacement partagent
// l’objectif ; seule l’isolation relève son plancher → on prend le 1er exo, représentatif
// (un emplacement de bras ne mélange pas composé et isolation).
function slotRangeLabel(key: string): string {
  const e = selectedExos(key)[0];
  const time = e?.unit === 'time';
  const r = repRangeForExercise(objective.value, {
    time,
    muscle_primary: e?.muscle_primary ?? null,
    id: e?.id ?? null,
  });
  return repRangeLabel(r, time);
}
function isSelected(key: string, exId: string): boolean {
  return picks[key]?.exercise_ids.includes(exId) ?? false;
}
function pickCount(key: string): number {
  return picks[key]?.exercise_ids.length ?? 0;
}
// Part de chaque exo d'un groupe (la répartition par défaut est à parts égales).
function shares(key: string): Record<string, number> {
  const p = picks[key];
  return p ? comboSplit(p.target, p.exercise_ids, p.alloc, 1) : {};
}
// ⇄ Déplace une part d'un exo à un autre : le TOTAL du groupe est fixe (le volume choisi).
function nudgeShare(key: string, exId: string, d: 1 | -1) {
  const p = picks[key];
  if (!p) return;
  Object.assign(p, comboMoveShare(p, exId, d, p.count_mode === 'reps' ? 10 : 1));
}
function resetShares(key: string) {
  const p = picks[key];
  if (p) p.alloc = undefined;
}
// Sélection par emplacement : on ajoute ou on retire, sans plafond. Les VARIANTES d'un même
// mouvement (pompes / pompes sur genoux, rowing barre / haltère) sont des exos à part entière :
// on peut les prendre ensemble. Le volume du groupe se répartit entre tous les exos choisis ;
// il ne descend jamais sous 1 série par exo.
function toggleExo(key: string, exId: string) {
  const p = picks[key];
  if (!p) return;
  Object.assign(p, comboTogglePick(p, exId));
  enabled[key] = p.exercise_ids.length > 0;
}
function bumpTarget(key: string, d: number) {
  const p = picks[key];
  if (!p) return;
  // Pas de 10 reps en mode 'reps', 1 série en mode 'sets'.
  const step = p.count_mode === 'reps' ? 10 : 1;
  p.target = Math.max(targetMin(p.count_mode), p.target + d * step);
  if (p.count_mode === 'sets') p.setsTarget = p.target;
  if (p.alloc) p.alloc = comboSplit(p.target, p.exercise_ids, p.alloc, 1);
}
// ── Mode de comptage d'un emplacement : séries · répétitions ──
// (Le « fractionné », ajouté en v1.312.0, a été retiré du 360 : il vit dans les challenges.)
type SlotMode = 'sets' | 'reps';
function slotMode(key: string): SlotMode {
  return picks[key]?.count_mode !== 'reps' ? 'sets' : 'reps';
}
// Jours de reps de la bibliothèque + séances + 360 + challenges, lus pour l'habitude.
const logEntries = computed(() =>
  logs.all.map((r) => ({ performedAt: r.performed_at, log: r.payload })),
);
/** Proposition d'objectif d'un emplacement : somme de celles de ses exos. Chacun part de
 *  ce qu'il fait d'habitude (médiane des 4 dernières semaines actives, +10 %), sinon de ses
 *  séries × le milieu de sa fourchette de reps. */
function slotProposal(key: string): {
  target: number;
  lines: { name: string; habit: number | null }[];
} {
  const p = picks[key];
  const exos = selectedExos(key);
  if (!p || !exos.length) return { target: 0, lines: [] };
  const setsPerExo = Math.max(1, p.setsTarget / exos.length);
  let target = 0;
  const lines = exos.map((e) => {
    const r = repRangeForExercise(objective.value, {
      time: false,
      muscle_primary: e.muscle_primary,
      id: e.id,
    });
    const prop = proposeRepsTarget({
      days: exerciseRepDays(e.id, {
        logs: logEntries.value,
        combos: combo.list,
        challenges: challenges.list,
      }),
      today,
      durationDays: duration.value,
      fallbackSets: setsPerExo,
      mid: (r.min + r.max) / 2,
    });
    target += prop.target;
    return { name: e.name, habit: prop.habit };
  });
  return { target, lines };
}
function applyProposal(key: string) {
  const p = picks[key];
  if (p) {
    p.target = slotProposal(key).target;
    p.alloc = undefined;
  }
}
// ── ⏱️ Un exo au temps : compté en DURÉE (défaut) ou en SÉRIES de tenues ──
// Pas en mode groupe (une entrée = une série) ni quand l'emplacement se compte en reps (sa part
// y est un total de reps). Le volume du groupe reste en SÉRIES : changer l'unité d'un exo ne
// change ni le total ni la répartition, seulement la conversion au lancement.
function holdExos(key: string): ExerciseRow[] {
  if (isGroupMode.value || picks[key]?.count_mode === 'reps') return [];
  return selectedExos(key).filter((e) => e.unit === 'time');
}
function holdAsSets(key: string, exId: string): boolean {
  return picks[key]?.holdSets?.includes(exId) ?? false;
}
function setHoldUnit(key: string, exId: string, asSets: boolean) {
  const p = picks[key];
  if (!p) return;
  const rest = (p.holdSets ?? []).filter((id) => id !== exId);
  p.holdSets = asSets ? [...rest, exId] : rest;
}
function setMode(key: string, mode: SlotMode) {
  const p = picks[key];
  if (!p) return;
  if (mode === 'sets') {
    p.alloc = undefined;
    p.count_mode = 'sets';
    p.target = Math.max(targetMin('sets'), p.setsTarget);
    return;
  }
  const fromSets = p.count_mode !== 'reps';
  p.alloc = undefined;
  if (fromSets) p.setsTarget = p.target;
  p.count_mode = 'reps';
  // Depuis les séries : l'objectif part de l'habitude (ou du repli séries × fourchette).
  if (fromSets) p.target = slotProposal(key).target;
}
// ⚖️ Mode groupe : le menu de chaque groupe couvre-t-il ses deux travaux ? (tirage vertical /
// horizontal, épaules / mollets). Indicatif : rien n'empêche de lancer le défi.
const menuBalance = computed(() => {
  const out: Record<string, GroupBalance> = {};
  if (!isGroupMode.value) return out;
  const entry = (e: ExerciseRow) => ({ exercise_id: e.id, muscle_primary: e.muscle_primary });
  for (const slot of COMBO_SLOTS.filter((s) => recapKeys.value.includes(s.key))) {
    const b = comboGroupBalance(slot.key, selectedExos(slot.key).map(entry), {
      when: 'create',
      offered: candidates(slot).map(entry),
    });
    if (b) out[slot.key] = b;
  }
  return out;
});
const activeCount = computed(() => COMBO_SLOTS.filter((s) => enabled[s.key]).length);
// 🔑 La part de clé que ce défi rapporte s'il est bouclé (`comboKeyShare`, la règle du coffre) : le
// volume en SÉRIES (en mode reps, la cible est un total de reps : on lit `setsTarget`).
const plannedSets = computed(() =>
  COMBO_SLOTS.reduce((a, s) => {
    const p = picks[s.key];
    const n = p?.count_mode === 'reps' ? (p?.setsTarget ?? 0) : (p?.target ?? 0);
    return a + (enabled[s.key] ? n : 0);
  }, 0),
);
const keyPart = computed(() => comboKeyShare(plannedSets.value, duration.value));
const keyTxt = computed(() => {
  const k = keyPart.value;
  if (!k) return '0 clé';
  return k >= 0.995 ? '1 clé' : `${(Math.round(k * 10) / 10).toString().replace('.', ',')} clé`;
});
const keyTitle = computed(() => {
  const need = Math.ceil(CHEST_REF_SETS * comboDayShare(duration.value));
  return keyPart.value
    ? 'Part de clé du coffre si tu boucles ce défi : une clé par semaine de défi bien remplie, les parts se cumulent d’un 360 au suivant.'
    : `Il faut environ ${need} séries sur ${periodLong.value} pour gagner une part de clé.`;
});
const totalSets = computed(() =>
  COMBO_SLOTS.reduce((a, s) => a + (enabled[s.key] ? (picks[s.key]?.target ?? 0) : 0), 0),
);
// 🧭 Les groupes que le conseil de volume évalue : ceux qui sont inclus, avec leur volume en SÉRIES
// sur la durée choisie (en mode reps, la cible est un total de reps : on lit `setsTarget`).
// Pendant les réglages (avant le choix des exos) tous les groupes actifs comptent ; ensuite seulement
// ceux qui ont au moins un exo.
const adviceGroups = computed(() =>
  COMBO_SLOTS.filter((s) => enabled[s.key] && (step.value === 'setup' || pickCount(s.key) > 0)).map(
    (s) => {
      const p = picks[s.key];
      return {
        slot: s.key,
        sets: p?.count_mode === 'reps' ? (p?.setsTarget ?? 0) : (p?.target ?? 0),
        essential: s.essential,
      };
    },
  ),
);
// Récap : emplacements inclus avec au moins un exo.
const recapKeys = computed(() =>
  COMBO_SLOTS.filter((s) => enabled[s.key] && pickCount(s.key) > 0).map((s) => s.key),
);

// ── 📊 Volume par muscle (indirect compris) et proposition à total égal ──
const planGroups = computed<PlanGroup[]>(() =>
  recapKeys.value.map((key) => {
    const p = picks[key]!;
    const reps = p.count_mode === 'reps';
    // Par exercice : chaque exo pèse sa part ; par groupe : parts égales (rien n'est fixé).
    const part = !isGroupMode.value && !reps ? shares(key) : null;
    return {
      slot: key,
      sets: reps ? p.setsTarget : p.target,
      locked: reps,
      ...(part ? { min: p.exercise_ids.length } : {}),
      exos: selectedExos(key).map((e) => ({
        primary: e.muscle_primary,
        secondary: e.muscle_secondary,
        weight: part ? (part[e.id] ?? 0) : 1,
      })),
    };
  }),
);
/** Les repères par muscle pour les CHOIX de l'écran (objectif, niveau), ramenés à la durée et
 *  limités à la zone du corps. `null` sans profil. */
const muscleTargets = computed(() => {
  const p = profileStore.profile;
  if (!p?.experience) return null;
  const week = balanceTargets({
    ...p,
    objective: objective.value,
    experience: { ...p.experience, level: level.value },
  });
  return Object.fromEntries(
    Object.entries(week)
      .filter(([m]) => comboMuscleInZone(m, zone.value))
      .map(([m, t]) => [m, comboProrata(t, duration.value)]),
  );
});
/** Les volumes d'avant la proposition et ceux qu'elle a posés : « Revenir » n'existe que tant
 *  que rien d'autre n'a changé depuis. */
const rebalanced = ref<{ before: Record<string, number>; after: string } | null>(null);
const volumeStamp = () => recapKeys.value.map((k) => `${k}:${picks[k]?.target}`).join('|');
const canUndoRebalance = computed(() => rebalanced.value?.after === volumeStamp());
function setVolumes(sets: Record<string, number>) {
  for (const key of recapKeys.value) {
    const p = picks[key];
    const n = sets[key];
    if (p && n != null && p.count_mode !== 'reps' && n !== p.target) bumpTarget(key, n - p.target);
  }
}
function applyRebalance(sets: Record<string, number>) {
  const before = Object.fromEntries(recapKeys.value.map((k) => [k, picks[k]!.target]));
  setVolumes(sets);
  rebalanced.value = { before, after: volumeStamp() };
}
function undoRebalance() {
  if (rebalanced.value) setVolumes(rebalanced.value.before);
  rebalanced.value = null;
}

// (Re)génère le volume/variété full-body selon niveau + volume + variété.
function applyPlan() {
  const plan = suggestFullBodyPlan(
    level.value,
    volume.value,
    'med', // suggestion de départ (jusqu'à 2 exos) ; le choix par groupe la remplace
    COMBO_SLOTS,
    emphasis.value,
  );
  for (const slot of COMBO_SLOTS) {
    const p = plan.find((x) => x.slot === slot.key);
    // Pré-sélection : d'abord les exos FAISABLES avec ton matériel, puis les autres.
    // Dédup par famille de variantes : jamais pompes ET pompes sur genoux d'office.
    const seenFam = new Set<string>();
    // ⚠️ Seulement ce que tu PEUX faire : l'ancien « puis les autres » plaçait d'office des
    // machines de salle chez quelqu'un qui n'en a pas (signalé). Un emplacement sans exo
    // faisable reste inactif ; le groupe « salle » se déplie à la main.
    const cands = mineCandidates(slot).filter((e) => {
      const fam = variantFamilyKey(e.id);
      if (seenFam.has(fam)) return false;
      seenFam.add(fam);
      return true;
    });
    const active = !!p?.active && cands.length > 0;
    // Simple présélection (la suggestion du plan) : l'utilisateur ajoute ou retire à sa guise.
    const nExos = Math.min(p?.nExos ?? 1, cands.length || 1);
    enabled[slot.key] = active;
    // Pré-sélection des favoris/premiers exos pour les emplacements actifs ;
    // vide pour les autres (le draft laisse choisir).
    picks[slot.key] = {
      exercise_ids: active ? cands.slice(0, Math.max(1, nExos)).map((e) => e.id) : [],
      target: p?.weeklySets ? comboProrata(p.weeklySets, duration.value) : 0,
      setsTarget: p?.weeklySets ? comboProrata(p.weeklySets, duration.value) : 0,
      weight_kg: null,
      count_mode: 'sets',
    };
  }
}

// ✏️ « Ajuster avant » (v1.360.0) : arrivé depuis la carte « Relancer comme la dernière fois », on
// remet les CHOIX du dernier défi (exos, volume et répartition de chaque groupe, poids, durée, mode)
// et on ouvre directement le bilan. ⚠️ Les réglages (niveau, volume…) se posent juste avant et
// relanceraient `applyPlan` qui écraserait tout : `keepRepeat` saute ce passage-là, une fois.
let keepRepeat = false;
function applyRepeatFromQuery() {
  const id = typeof route.query.repeat === 'string' ? route.query.repeat : '';
  const last = id ? combo.list.find((c) => c.id === id) : undefined;
  if (!last) return;
  const available = new Set(lib.value.filter((e) => !takenByChallenge(e.id)).map((e) => e.id));
  const d = comboRepeatDraft(last, available);
  const oldSlots = Object.keys(d.picks).filter((k) => !COMBO_SLOTS.some((s) => s.key === k));
  if (!Object.keys(d.picks).length || oldSlots.length === Object.keys(d.picks).length) {
    $q.notify({
      type: 'warning',
      message: 'Rien à reprendre du dernier défi : choisis tes exercices.',
    });
    return;
  }
  keepRepeat = true;
  duration.value = d.duration;
  createMode.value = d.mode;
  if (d.objective) objective.value = d.objective;
  for (const slot of COMBO_SLOTS) {
    const p = d.picks[slot.key];
    enabled[slot.key] = !!p;
    picks[slot.key] = p
      ? { ...p }
      : { exercise_ids: [], target: 0, setsTarget: 0, weight_kg: null, count_mode: 'sets' };
  }
  const st = typeof route.query.start === 'string' ? route.query.start : '';
  if (st && isStartAllowed(st, today)) startDate.value = st;
  step.value = 'recap';
  if (d.missing.length || oldSlots.length)
    $q.notify({
      type: 'warning',
      message: d.missing.length
        ? `Plus disponible : ${d.missing.join(', ')}. Ajuste ton choix si besoin.`
        : 'Un ancien groupe du dernier défi n’a pas été repris.',
    });
  void nextTick(() => {
    keepRepeat = false;
  });
}
watch([level, zone, volume, objective], () => {
  if (keepRepeat) return;
  applyPlan();
});

async function createCombo() {
  const uid = auth.user?.id;
  if (!uid || !profileReady.value) return;
  // EXCLUSIVITÉ PAR EXERCICE : aucun exo sélectionné ne peut être déjà dans un défi MUSCU
  // actif (le draft les masque déjà ; garde-fou au cas où). Un 360 et des challenges sur
  // d'AUTRES exos coexistent sans souci.
  const selectedIds: string[] = [];
  for (const slot of COMBO_SLOTS)
    if (enabled[slot.key]) selectedIds.push(...(picks[slot.key]?.exercise_ids ?? []));
  if (selectedIds.some((id) => takenByChallenge(id))) {
    $q.notify({
      type: 'warning',
      message:
        'Un exo sélectionné est déjà dans un défi en cours : un exo est soit en challenge, soit en Défi 360 — pas les deux.',
    });
    return;
  }
  const legs: ComboLeg[] = [];
  // Mode groupe : l'objectif de chaque groupe (séries sur la durée), les exos sans cible.
  const groups: { slot: string; target: number }[] = [];
  for (const slot of COMBO_SLOTS) {
    if (!enabled[slot.key]) continue;
    const p = picks[slot.key];
    if (!p?.exercise_ids.length) continue;
    if (isGroupMode.value) groups.push({ slot: slot.key, target: Math.max(1, p.target) });
    const split = shares(slot.key);
    for (const exId of p.exercise_ids) {
      const e = lib.value.find((x) => x.id === exId);
      if (!e) continue;
      // Exo au TEMPS (gainage) → mode DURÉE : objectif en SECONDES (30 s / série visée = une bulle),
      // ou, au choix (par exo), N SÉRIES de tenues saisies en secondes (`hold`).
      const isTime = e.unit === 'time';
      const holdSets =
        isTime && !isGroupMode.value && p.count_mode !== 'reps' && holdAsSets(slot.key, exId);
      // Fourchette FIGÉE ici : l’objectif choisi, corrigé par la nature de l’exo
      // (gainage → secondes, isolation → plancher relevé).
      const range = repRangeForExercise(objective.value, {
        time: isTime,
        muscle_primary: e.muscle_primary,
        id: e.id,
      });
      legs.push({
        slot: slot.key,
        exercise_id: e.id,
        exercise_name: e.name,
        muscle_primary: e.muscle_primary,
        rep_weight: repWeightFromExercise(e.muscle_secondary, e.equipment_required, e.name),
        // Mode groupe : aucun objectif propre à l'exo (c'est le groupe qui en a un).
        target: isGroupMode.value
          ? 0
          : isTime && !holdSets
            ? (split[exId] ?? 1) * COMBO_HOLD_SEC
            : (split[exId] ?? 1),
        count_mode: holdSets ? 'sets' : isTime ? 'time' : isGroupMode.value ? 'sets' : p.count_mode,
        ...(isTime ? { hold: true } : {}),
        weight_kg: isTime ? null : p.weight_kg || null,
        assistable: !isTime && isBodyweightExercise(e.equipment_required, e.name),
        rep_min: range.min,
        rep_max: range.max,
        sets: [],
      });
    }
  }
  if (!legs.length) return;
  creating.value = true;
  try {
    const c = await combo.create({
      name: 'Défi 360',
      start_date: startDate.value,
      duration_days: duration.value,
      legs,
      ...(isGroupMode.value || capOn.value || minOn.value
        ? {
            config: {
              ...(isGroupMode.value
                ? { mode: 'group' as const, groups, objective: objective.value }
                : {}),
              ...(capOn.value ? { day_cap: capVal.value } : {}),
              ...(minOn.value ? { day_min: minVal.value } : {}),
            },
          }
        : {}),
    });
    $q.notify({ type: 'positive', message: 'Défi 360 lancé 💪' });
    await router.replace(`/combo/${c.id}`);
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : 'Échec.' });
  } finally {
    creating.value = false;
  }
}

onMounted(async () => {
  const uid = auth.user?.id;
  try {
    if (uid && !profileStore.profile) await profileStore.fetch(uid);
    if (challenges.list.length === 0) await challenges.fetchMine();
    if (combo.list.length === 0) await combo.fetchMine();
    // L'habitude (objectif proposé en reps) lit tes séances : sans elles on se rabat sur la fourchette.
    await logs.fetchAll().catch(() => undefined);
    lib.value = await library.fetchAll();
    level.value = profileStore.profile?.experience?.level ?? 'intermediaire';
    objective.value = profileStore.profile?.objective ?? DEFAULT_OBJECTIVE;
    profileReady.value = true;
    applyPlan();
    applyRepeatFromQuery();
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
/* Choix du départ : tuiles compactes (réutilise .opt-tile). */
.start-chip {
  flex: 0 0 auto;
  padding: 7px 11px;
  font-size: 13px;
  font-weight: 700;
  border-radius: 999px;
}

.start-row {
  margin-top: 10px;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}
/* Durée : 5 tuiles d'égale largeur, jamais sous 44 px de haut. */
.vol-advice-slot {
  margin-top: 12px;
}
/* 🗓️ Règles du jour : une pastille par règle, son réglage dessous. */
.day-rules {
  margin-top: 14px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--surface);
}
.dr-cap {
  margin-bottom: 8px;
  font-size: 13px;
  font-weight: 700;
}
.dr-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  & + & {
    margin-top: 10px;
  }
}
.dr-chip {
  min-height: 44px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1.5px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
  font-family: inherit;
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  &.on {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 14%, var(--surface-2));
  }
}
.dr-step {
  display: flex;
  align-items: center;
  gap: 8px;
  b {
    min-width: 24px;
    text-align: center;
    font-size: 20px;
  }
}
.dr-pm {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--accent);
  font-size: 22px;
  font-weight: 700;
  cursor: pointer;
  &:disabled {
    opacity: 0.4;
    cursor: default;
  }
}
.dr-sub {
  flex: 1 1 100%;
  margin: 0;
  font-size: 12px;
  color: var(--dim);
}
.dur-row {
  margin-top: 8px;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 6px;
}
.dur-tile {
  min-height: 44px;
  justify-content: center;
}
.dur-chip {
  display: inline-block;
  margin-left: 6px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--surface-2);
  border: 1px solid var(--line-soft);
  font-size: 11.5px;
  white-space: nowrap;
}
.start-input {
  flex: 1;
  min-width: 132px;
  padding: 7px 9px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text);
  font-size: 13px;
  font-family: inherit;
}
.start-note {
  margin-top: 6px;
  font-size: 12px;
  color: var(--accent);
}

.combo-new {
  background: var(--bg);
  min-height: 100vh;
  padding: 0 16px 170px;
}
.top {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 0;
}
.iconbtn {
  background: none;
  border: none;
  color: var(--text);
  font-size: 28px;
  cursor: pointer;
  width: 44px;
  height: 44px;
}
.top-title {
  flex: 1;
  text-align: center;
  font-size: 18px;
  font-weight: 700;
}
.top-spacer {
  width: 32px;
}
.intro {
  font-size: 13px;
  color: var(--dim);
  line-height: 1.5;
  margin: 0 0 14px;
}
/* ── Réglages : une carte par réglage ── */
.set-card {
  background: var(--surface);
  border: 1px solid var(--line-soft);
  border-radius: 14px;
  padding: 12px 12px 14px;
  margin-bottom: 10px;
}
.set-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.set-num {
  flex: 0 0 auto;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--accent);
  color: var(--bg);
  font-family: 'Oswald', sans-serif;
  font-size: 12.5px;
  font-weight: 700;
}
.set-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--text);
}
.set-sub {
  margin-top: 14px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--dim);
}
.set-hint {
  font-size: 11px;
  color: var(--dim);
  margin-top: 8px;
}
.opt-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 10px;
}
.obj-tile {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 52px;
  padding: 7px 12px;
  border-radius: 12px;
  border: 2px solid var(--line-soft);
  background: var(--surface-2);
  color: var(--text);
  text-align: left;
  cursor: pointer;
}
.obj-tile.on {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent);
}
.obj-tile.on .ot-sub {
  color: var(--accent);
}
.obj-emo {
  flex: 0 0 26px;
  text-align: center;
  font-size: 22px;
  line-height: 1;
}
.obj-txt {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.obj-txt .ot-sub {
  text-align: left;
}
.chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
}
.info-chip {
  font-size: 11.5px;
  font-weight: 600;
  padding: 4px 9px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
}
.info-chip.on {
  border-color: var(--accent);
  color: var(--accent);
}
.obj-val {
  flex: 0 0 auto;
  font-size: 11.5px;
  color: var(--dim);
}
.obj-val b {
  font-size: 20px;
  font-weight: 700;
  color: var(--text);
  margin-right: 2px;
}
.obj-tile.on .obj-val b {
  color: var(--accent);
}
.obj-week {
  display: block;
  font-size: 10.5px;
  text-align: right;
}
.sum-chips {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 6px;
}
.sum-chip {
  font-size: 12px;
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--surface);
  border: 1px solid var(--line-soft);
  color: var(--dim);
}
.sum-chip.dim b {
  color: var(--dim);
}
.sum-chip b {
  color: var(--accent);
  font-family: 'Oswald', sans-serif;
  font-size: 13.5px;
}
.opt-tile {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 10px 6px;
  border-radius: 12px;
  border: 2px solid var(--line-soft);
  background: var(--surface-2);
  color: var(--text);
  cursor: pointer;
}
.opt-tile.on {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent);
}
.ot-lbl {
  font-size: 13.5px;
  font-weight: 700;
}
.ot-sub {
  font-size: 10.5px;
  color: var(--dim);
  text-align: center;
}
.opt-tile.on .ot-sub {
  color: var(--accent);
}

/* ── Draft ── */
.draft-progress {
  font-size: 12px;
  color: var(--dim);
  margin-bottom: 12px;
}
.dp-bar {
  height: 5px;
  border-radius: 3px;
  background: var(--line-soft);
  margin-top: 6px;
  overflow: hidden;
}
.dp-fill {
  height: 100%;
  background: var(--accent);
  border-radius: 3px;
  transition: width 0.25s ease;
}
.draft-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}
.draft-head .slot-emo {
  font-size: 26px;
}
.draft-instr {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 14px;
  font-weight: 700;
  color: var(--text);
  margin-bottom: 12px;
}
.di-note {
  flex: none;
  font-size: 12px;
  font-weight: 700;
  color: var(--dim);
  background: var(--surface-2);
  border: 1px solid var(--line);
  border-radius: 999px;
  padding: 2px 10px;
}
.di-note.full {
  color: var(--bg);
  background: var(--accent);
  border-color: var(--accent);
}
.grp-label {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--accent);
  margin: 6px 0 8px;
}
.gym-toggle {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  max-width: 100%;
  margin: 10px 0 4px;
  padding: 6px 14px;
  border-radius: 22px;
  border: 1px solid var(--line);
  background: transparent;
  color: var(--dim);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.gym-count {
  padding: 1px 8px;
  border-radius: 12px;
  background: var(--surface);
  color: var(--text);
  font-size: 12px;
}
.grp-label.alt {
  color: var(--dim);
  margin-top: 16px;
}
.tile-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
}
.dtile {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  background: var(--surface);
  border: 2px solid var(--line-soft);
  border-radius: 14px;
  padding: 8px;
  cursor: pointer;
  text-align: left;
}
.dcell {
  position: relative;
  display: grid;
}
/* Calque posé sur la vignette : le ⤢ en bas à gauche, loin de l'étoile, de 🤸 et de la coche. */
.dcell-zoom {
  position: absolute;
  top: 8px;
  left: 8px;
  right: 8px;
  aspect-ratio: 1;
  display: flex;
  align-items: flex-end;
  pointer-events: none;
}
.dtile.on {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent);
}
.dtile-media {
  position: relative;
  width: 100%;
  aspect-ratio: 1;
  border-radius: 10px;
  overflow: hidden;
  background: var(--surface-2);
  display: flex;
  align-items: center;
  justify-content: center;
}
.dtile-media img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.dtile-badge {
  color: var(--dim);
}
.dtile-fav {
  position: absolute;
  top: 6px;
  left: 6px;
  color: var(--accent);
}
.dtile-check {
  position: absolute;
  top: 4px;
  right: 4px;
  color: var(--accent);
  background: var(--surface);
  border-radius: 50%;
  line-height: 0;
}
.dtile-name {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text);
  margin-top: 6px;
  line-height: 1.25;
}
.dtile-mus {
  font-size: 11px;
  color: var(--dim);
}
/* Icône « poids du corps » (aucun matériel) — pastille ronde cyan, coin de la tuile. */
.dtile-media .bw-ic {
  position: absolute;
  bottom: 4px;
  right: 4px;
  width: 22px;
  height: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  line-height: 1;
  border-radius: 50%;
  background: rgba(20, 18, 14, 0.72);
  border: 1px solid #5fd0e0;
  z-index: 2;
}
.draft-nav,
.draft-skip {
  background: none;
  border: 1px solid var(--line);
  border-radius: 10px;
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
  padding: 8px 12px;
  cursor: pointer;
}
.draft-skip {
  color: var(--dim);
}
.draft-foot {
  gap: 8px;
}

/* ── Récap ── */
.slot-card {
  background: var(--surface);
  border: 1px solid var(--line-soft);
  border-radius: 14px;
  padding: 12px 14px;
  margin-bottom: 10px;
}
.slot-head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.slot-emo {
  font-size: 24px;
}
.slot-main {
  flex: 1;
  min-width: 0;
}
.slot-label {
  font-weight: 700;
  font-size: 15px;
  color: var(--text);
}
.slot-opt {
  font-size: 10px;
  color: var(--dim);
  text-transform: uppercase;
  border: 1px solid var(--line);
  border-radius: 5px;
  padding: 1px 5px;
  margin-left: 4px;
}
.slot-hint {
  font-size: 11.5px;
  color: var(--dim);
}
.no-ex {
  font-size: 13px;
  color: var(--dim);
  margin: 8px 0;
}
.link-btn {
  background: none;
  border: none;
  color: var(--accent);
  font-weight: 600;
  cursor: pointer;
  padding: 0;
}
.ex-choices {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
}
.ex-chip {
  padding: 7px 11px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--dim);
  font-size: 12.5px;
}
.ex-chip.on {
  border-color: var(--accent);
  color: var(--accent);
}
.ex-add {
  padding: 6px 11px;
  border-radius: 999px;
  border: 1px dashed var(--line);
  background: transparent;
  color: var(--text);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.leg-cfg {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.cfg-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.cfg-lbl {
  font-size: 12.5px;
  color: var(--dim);
}
/* 🍰 Répartition entre les exos : une rangée par exo (nom qui passe à la ligne, pas de
   débordement à 344 px), boutons de 44 px. */
.cfg-split {
  font-size: 11px;
  color: var(--dim);
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface-2);
  padding: 8px 10px;
}
.cs-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text);
}
.cs-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 4px;
}
.cs-name {
  min-width: 0;
  flex: 1;
  font-size: 13px;
  color: var(--text);
  overflow-wrap: anywhere;
}
.cs-step {
  flex: none;
  gap: 4px;
}
.cs-step button {
  width: 44px;
  height: 44px;
}
.cs-step .stp-v {
  min-width: 34px;
}
.cs-unit {
  margin-top: 2px;
  text-align: right;
}
/* Fourchette conseillée : consigne d’exécution → accent, pas la grisaille des notes. */
.cfg-group-note {
  margin-top: 6px;
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  font-size: 12px;
  color: var(--dim);
}
.cfg-holds {
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface-2);
  padding: 8px 10px;
}
.hold-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  margin-bottom: 4px;
}
.hold-name {
  min-width: 0;
  flex: 1 1 120px;
  font-size: 13px;
  color: var(--text);
  overflow-wrap: anywhere;
}
.hold-hint {
  font-size: 11px;
  line-height: 1.35;
  color: var(--dim);
}
.hold-toggle button {
  min-height: 44px;
  min-width: 72px;
}
.cfg-range {
  font-size: 12px;
  color: var(--accent);
  text-align: right;
  margin-top: 2px;
}
.mode-toggle {
  display: inline-flex;
  border: 1px solid var(--line);
  border-radius: 999px;
  overflow: hidden;
}
.mode-toggle button {
  border: none;
  background: var(--surface-2);
  color: var(--dim);
  font-size: 12px;
  font-weight: 700;
  padding: 6px 14px;
  cursor: pointer;
}
/* Trois choix : toute la largeur, cibles de 44 px. */
.cfg-mode {
  flex-wrap: wrap;
  gap: 6px;
}
.mode-toggle.tri {
  display: flex;
  width: 100%;
}
.mode-toggle.tri button {
  flex: 1 1 0;
  min-height: 44px;
  padding: 6px 4px;
}
.cfg-habit {
  margin-top: 6px;
  font-size: 12px;
  color: var(--dim);
  line-height: 1.4;
}
.cfg-habit b {
  color: var(--text);
}
.cfg-apply {
  margin-top: 6px;
  min-height: 44px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid var(--accent);
  background: transparent;
  color: var(--accent);
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
}
.mode-toggle button.on {
  background: var(--accent);
  color: var(--dark, #15120e);
}
.stepper {
  display: flex;
  align-items: center;
  gap: 12px;
}
.stepper button {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
  font-size: 18px;
  cursor: pointer;
}
.stp-v {
  min-width: 40px;
  text-align: center;
  font-size: 17px;
  font-weight: 700;
}
.foot-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
  background: var(--bg);
  border-top: 1px solid var(--line);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.cta-bar {
  padding-top: 12px;
  padding-bottom: calc(12px + env(safe-area-inset-bottom));
}
.cta-stack {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.foot-cta {
  width: 100%;
  height: 54px;
  border-radius: 14px;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: 0.2px;
}
.cta-auto {
  background: none;
  border: none;
  color: var(--dim);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  min-height: 44px;
  padding: 4px;
}
.cta-auto:disabled {
  opacity: 0.5;
}
</style>
