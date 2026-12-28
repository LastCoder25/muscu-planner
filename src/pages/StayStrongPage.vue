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
      <ul class="rf-pills">
        <li><q-icon name="event_repeat" aria-hidden="true" />2 séances par semaine</li>
        <li><q-icon name="schedule" aria-hidden="true" />20 min environ</li>
        <li><q-icon name="home" aria-hidden="true" />chez vous</li>
      </ul>
      <div class="rf-safety">
        <q-icon name="health_and_safety" aria-hidden="true" />
        <p>
          {{ SAFETY }}<br /><b>{{ EMERGENCY }}</b>
        </p>
      </div>
      <ul class="rf-gains">
        <li v-for="g in GAINS" :key="g.label">
          <q-icon :name="g.icon" aria-hidden="true" />
          {{ g.label }}
        </li>
      </ul>
      <button
        class="rf-fold"
        type="button"
        data-test="rf-more"
        :aria-expanded="moreOpen"
        @click="moreOpen = !moreOpen"
      >
        <q-icon name="info" aria-hidden="true" />
        <span>En savoir plus</span>
        <q-icon :name="moreOpen ? 'expand_less' : 'expand_more'" aria-hidden="true" />
      </button>
      <section v-if="moreOpen" class="rf-card">
        <p>{{ WHY[0] }}</p>
        <p class="rf-note">
          La marche et le jardin continuent. Vous pourrez revenir à l’application complète à tout
          moment, sans rien perdre.
        </p>
      </section>
      <div class="rf-dock">
        <button
          class="rf-go"
          type="button"
          :disabled="saving"
          data-test="rf-on"
          @click="setOn(true)"
        >
          Je commence
        </button>
      </div>
    </template>

    <!-- Séance en cours : un mouvement à la fois, une série à la fois. -->
    <template v-else-if="run">
      <!-- Arrêter : « Continuer » est le gros bouton, rien ne se perd par erreur. -->
      <template v-if="phase === 'stop'">
        <h1 class="rf-title font-display">
          {{ confirmDrop ? 'Arrêter sans enregistrer\u00a0?' : 'Arrêter la séance\u00a0?' }}
        </h1>
        <p v-if="confirmDrop">Ce que vous avez fait ne sera pas enregistré.</p>
        <p v-if="run.results.some((r) => r.pain)" data-test="rf-pain-kept">
          {{ PAIN_KEPT }}
        </p>
        <button
          class="rf-go"
          type="button"
          :disabled="saving"
          data-test="rf-continue"
          @click="keepGoing"
        >
          Continuer la séance
        </button>
        <button
          v-if="!confirmDrop && (run.results.length || setsDone() > 0)"
          class="rf-btn2"
          type="button"
          :disabled="saving"
          data-test="rf-stop-save"
          @click="finishEarly"
        >
          Arrêter et garder ce que j’ai fait
        </button>
        <button
          class="rf-btn2"
          type="button"
          :disabled="saving"
          :data-test="confirmDrop ? 'rf-drop-yes' : 'rf-drop'"
          @click="drop"
        >
          {{ confirmDrop ? 'Oui, arrêter sans enregistrer' : 'Arrêter sans enregistrer' }}
        </button>
        <p v-if="error" class="rf-safety rf-red" role="alert">{{ error }}</p>
      </template>

      <template v-else-if="current && phase === 'pain'">
        <h1 class="rf-title font-display">Arrêtez cet exercice</h1>
        <p>Si la douleur est forte ou ne passe pas, parlez-en à votre médecin ou à votre kiné.</p>
        <div class="rf-safety rf-red">
          <q-icon name="emergency" aria-hidden="true" />
          <p>
            <b>{{ EMERGENCY }}</b>
          </p>
        </div>
        <p>Voulez-vous qu’on s’en souvienne, pour vous le rappeler la prochaine fois ?</p>
        <button class="rf-go" type="button" data-test="rf-pain-next" @click="passPain">
          Oui, et passer à la suite
        </button>
        <button
          class="rf-btn2"
          type="button"
          data-test="rf-pain-forget"
          @click="answer(null, true)"
        >
          Passer sans le noter
        </button>
        <button class="rf-btn2" type="button" data-test="rf-pain-back" @click="comeBack">
          <q-icon name="arrow_back" aria-hidden="true" />Je n’ai pas mal : revenir
        </button>
        <button class="rf-link" type="button" @click="goStop">Arrêter la séance</button>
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
          <q-icon :name="f.icon" aria-hidden="true" />
          <span>
            <b class="font-display">{{ f.label }}</b>
            {{ run.soft && f.id === 'facile' ? SOFT_EASY : f.help }}
          </span>
        </button>
        <button
          class="rf-link"
          type="button"
          data-test="rf-back"
          @click="run.past ? leaveRun() : toWork()"
        >
          {{ run.past ? 'Revenir à l’accueil' : 'Revenir à l’exercice' }}
        </button>
      </template>

      <template v-else-if="current && phase === 'rest'">
        <div class="rf-step">Exercice {{ run.index + 1 }} sur {{ run.moves.length }}</div>
        <div class="rf-segs" aria-hidden="true">
          <span v-for="(m, i) in run.moves" :key="m.key" :class="{ on: i <= run.index }" />
        </div>
        <h1 class="rf-title rf-center font-display">Repos</h1>
        <p class="rf-center">Série {{ set - 1 }} faite. Soufflez.</p>
        <StayStrongRing v-if="clock?.left" :left="clock.left" :total="clock.total" />
        <p v-else class="rf-h rf-center" role="status">C’est reparti !</p>
        <div class="rf-pair rf-even">
          <button class="rf-btn2 rf-pain" type="button" data-test="rf-pain" @click="goPain">
            <q-icon name="healing" aria-hidden="true" />J’ai eu mal
          </button>
          <button class="rf-btn2" type="button" data-test="rf-stop" @click="goStop">
            <q-icon name="stop_circle" aria-hidden="true" />Arrêter
          </button>
        </div>
        <section class="rf-card rf-next">
          <div>
            <p class="rf-kicker">Ensuite : série {{ set }} sur {{ current.sets }}</p>
            <h2 class="rf-h">{{ current.label }}</h2>
          </div>
          <div class="rf-thumb">
            <StayStrongFigure
              :move-key="current.move.key"
              :place="place"
              :step="current.step"
              :soft="run.soft"
              mini
            />
          </div>
        </section>
        <div class="rf-dock">
          <button class="rf-go" type="button" data-test="rf-next-set" @click="toWork">
            <q-icon name="play_arrow" aria-hidden="true" />Commencer la série {{ set }}
          </button>
        </div>
      </template>

      <!-- Une tenue : le minuteur prend l'écran. -->
      <template v-else-if="current && holding && clock">
        <div class="rf-step">
          Exercice {{ run.index + 1 }} sur {{ run.moves.length }} · série {{ set }} sur
          {{ current.sets }}
        </div>
        <div class="rf-segs" aria-hidden="true">
          <span v-for="(m, i) in run.moves" :key="m.key" :class="{ on: i <= run.index }" />
        </div>
        <h1 class="rf-title rf-center font-display" role="status">{{ clock.label }}</h1>
        <StayStrongRing :left="clock.left" :total="clock.total" />
        <!-- Toujours là, même une fois « C’est fini ! » : c'est la seule sortie sans compter la série. -->
        <button class="rf-link" type="button" data-test="rf-timer-back" @click="leaveTimer">
          Revenir à l’exercice
        </button>
        <div class="rf-dock rf-stack">
          <button
            :class="clock.left ? 'rf-btn2' : 'rf-go'"
            type="button"
            data-test="rf-done"
            @click="setDone"
          >
            J’ai fini la série {{ set }}
          </button>
          <button class="rf-btn2 rf-pain" type="button" data-test="rf-pain" @click="goPain">
            <q-icon name="healing" aria-hidden="true" />J’ai eu mal
          </button>
        </div>
      </template>

      <template v-else-if="current">
        <div class="rf-exo">
          <div class="rf-step">Exercice {{ run.index + 1 }} sur {{ run.moves.length }}</div>
          <div class="rf-segs" aria-hidden="true">
            <span v-for="(m, i) in run.moves" :key="m.key" :class="{ on: i <= run.index }" />
          </div>
          <h1 class="rf-title font-display" data-test="rf-move">{{ current.label }}</h1>
          <div class="rf-tags">
            <p class="rf-tag">
              Série <b class="font-display">{{ set }} sur {{ current.sets }}</b>
            </p>
            <p class="rf-tag">
              {{ current.move.unit === 'sec' ? 'Secondes' : 'Mouvements' }}
              <b class="font-display">{{ current.amount }}</b>
            </p>
          </div>
          <!-- L’avertissement d’abord, les phrases d’aide après : à 344 × 700 il tient avec son
               bouton au-dessus de la barre, même quand le titre prend trois lignes. -->
          <div v-if="current.move.joint" class="rf-safety rf-joint">
            <p>
              <q-icon name="warning" aria-hidden="true" />
              Hanche ou genou opéré ou douloureux : demandez à votre médecin ou à votre kiné avant
              de faire cet exercice. En cas de doute, passez-le.
              <template v-if="current.move.key === 'bridge' && !run.soft">
                Si vous mettre au sol ou vous relever est difficile, passez-le.
              </template>
            </p>
            <div class="rf-pair rf-even">
              <button
                class="rf-btn2"
                :class="{ chosen: softOpen || run.soft }"
                type="button"
                data-test="rf-soft"
                :aria-expanded="softOpen || !!run.soft"
                @click="softOpen = !softOpen"
              >
                Version douce
              </button>
              <button class="rf-btn2" type="button" data-test="rf-skip-top" @click="answer(null)">
                Passer celui-ci
              </button>
            </div>
            <template v-if="softOpen || run.soft">
              <p data-test="rf-soft-text">{{ current.softText }}</p>
              <button
                class="rf-btn2"
                :class="{ chosen: run.soft }"
                type="button"
                data-test="rf-soft-pick"
                :aria-pressed="!!run.soft"
                @click="pickSoft"
              >
                <q-icon v-if="run.soft" name="check" aria-hidden="true" />
                Je fais la version douce
              </button>
            </template>
          </div>
          <div v-if="noted" class="rf-safety rf-red rf-note-box" data-test="rf-noted">
            <p><b>Douleur notée</b> pour cet exercice.</p>
            <button class="rf-btn2" type="button" data-test="rf-pain-undo" @click="unnote">
              Annuler
            </button>
          </div>
          <div v-else-if="current.hurt" class="rf-safety rf-red rf-note-box" data-test="rf-hurt">
            <p>
              La dernière fois, vous avez eu mal sur cet exercice. Vous pouvez le passer.
              <!-- Sur la hanche ou le genou, la version douce est dans l'alerte : pas deux
                   fois le même texte. -->
              <template v-if="current.hurtAtFirst">
                {{
                  current.move.joint
                    ? 'La version douce est proposée plus haut.'
                    : `Ou essayez : ${current.easier}`
                }}
              </template>
            </p>
            <button
              class="rf-btn2"
              type="button"
              :disabled="saving"
              data-test="rf-hurt-wrong"
              @click="forgetHurt"
            >
              C’était une erreur
            </button>
          </div>
          <div v-else-if="current.hard && !run.soft" class="rf-safety" data-test="rf-hard">
            <q-icon name="info" aria-hidden="true" />
            <p>La dernière fois, c’était trop dur. Essayez plutôt : {{ current.easier }}</p>
          </div>
          <p v-if="current.side" class="rf-note">
            {{
              current.hands
                ? 'D’une main, puis de l’autre : le minuteur vous prévient.'
                : current.move.unit === 'sec'
                  ? 'D’un côté, puis de l’autre : le minuteur vous prévient.'
                  : 'À droite, puis à gauche. Touchez le bouton après les deux côtés.'
            }}
          </p>
        </div>

        <!-- Version douce choisie : SON dessin et SON appui, jamais ceux de l'autre geste. -->
        <template v-if="set === 1">
          <StayStrongFigure
            :move-key="current.move.key"
            :place="place"
            :step="current.step"
            :soft="run.soft"
            view="side"
          />
          <div v-if="current.support" class="rf-card rf-info" data-test="rf-support">
            <q-icon name="chair" aria-hidden="true" />
            <p><b>Votre appui :</b> {{ current.support }}</p>
          </div>
          <div v-if="current.ideas" class="rf-card rf-info" data-test="rf-ideas">
            <q-icon name="fitness_center" aria-hidden="true" />
            <p>
              <b>Un objet lourd, au choix :</b> {{ current.ideas }}. Le dessin n’est qu’un exemple.
            </p>
          </div>
          <p v-if="current.note" data-test="rf-note"><b>À cette étape :</b> {{ current.note }}</p>
        </template>
        <!-- Ce qui protège ne se replie pas, à aucune série. -->
        <div class="rf-card rf-info" data-test="rf-avoid">
          <q-icon name="do_not_disturb_on" aria-hidden="true" />
          <div>
            <p><b>À éviter :</b> {{ current.gesture.avoid }}</p>
            <p v-if="holdsBreath"><b>Respiration :</b> {{ current.gesture.breathe }}</p>
          </div>
        </div>
        <button
          class="rf-fold"
          type="button"
          data-test="rf-how-open"
          :aria-expanded="how"
          @click="
            how = !how;
            reveal($event);
          "
        >
          <q-icon name="menu_book" aria-hidden="true" />
          <span>Comment faire</span>
          <q-icon :name="how ? 'expand_less' : 'expand_more'" aria-hidden="true" />
        </button>
        <template v-if="how">
          <StayStrongFigure
            :move-key="current.move.key"
            :place="place"
            :step="current.step"
            :soft="run.soft"
            :view="set === 1 ? 'front' : undefined"
          />
          <template v-if="set > 1">
            <div v-if="current.support" class="rf-card rf-info" data-test="rf-support">
              <q-icon name="chair" aria-hidden="true" />
              <p><b>Votre appui :</b> {{ current.support }}</p>
            </div>
            <p v-if="current.ideas" data-test="rf-ideas">
              <b>Un objet lourd, au choix :</b> {{ current.ideas }}.
            </p>
            <p v-if="current.note" data-test="rf-note"><b>À cette étape :</b> {{ current.note }}</p>
          </template>
          <p class="rf-note">
            {{
              current.move.unit === 'sec'
                ? 'Le minuteur démarre seulement quand vous touchez, et il sonne à la fin.'
                : 'Une série : le mouvement 8 à 12 fois d’affilée.'
            }}
          </p>
          <!-- En version douce, le geste est déjà écrit dans l'alerte. -->
          <ol v-if="!run.soft" class="rf-how" data-test="rf-how">
            <li v-for="h in current.gesture.steps" :key="h">{{ h }}</li>
          </ol>
          <div v-if="!holdsBreath" class="rf-card rf-info">
            <q-icon name="air" aria-hidden="true" />
            <p><b>Respiration :</b> {{ current.gesture.breathe }}</p>
          </div>
        </template>

        <div class="rf-grid">
          <button
            class="rf-tile"
            :class="{ on: moveWhy }"
            type="button"
            data-test="rf-why"
            :aria-expanded="moveWhy"
            @click="
              moveWhy = !moveWhy;
              reveal($event);
            "
          >
            <q-icon name="help_outline" aria-hidden="true" />Pourquoi cet exercice ?
          </button>
          <button
            v-if="!run.soft"
            class="rf-tile"
            :class="{ on: moveOther }"
            type="button"
            data-test="rf-other"
            :aria-expanded="moveOther"
            @click="
              moveOther = !moveOther;
              reveal($event);
            "
          >
            <q-icon name="swap_horiz" aria-hidden="true" />Autres façons de le faire
          </button>
        </div>
        <div v-if="moveWhy" class="rf-card" data-test="rf-why-text">
          <p>{{ current.guide.goal }}</p>
          <p data-test="rf-works">
            Ça fait travailler <b>{{ current.guide.muscles }}</b
            >.
          </p>
        </div>
        <div v-if="moveOther && !run.soft" class="rf-card" data-test="rf-other-text">
          <p><b>Vous pouvez aussi :</b></p>
          <ul class="rf-list">
            <li v-for="o in current.others" :key="o">{{ o }}</li>
          </ul>
          <p><b>Trop difficile aujourd’hui ?</b> {{ current.easier }}</p>
        </div>

        <div class="rf-nav" :class="{ two: run.index === 0 }">
          <button
            v-if="run.index > 0"
            class="rf-btn2"
            type="button"
            data-test="rf-prev"
            @click="back"
          >
            <q-icon name="arrow_back" aria-hidden="true" />Précédent
          </button>
          <button class="rf-btn2" type="button" data-test="rf-skip" @click="answer(null)">
            <q-icon name="skip_next" aria-hidden="true" />Passer
          </button>
          <button class="rf-btn2" type="button" data-test="rf-stop" @click="goStop">
            <q-icon name="stop_circle" aria-hidden="true" />Arrêter
          </button>
        </div>

        <!-- Une tenue : on démarre le minuteur ; sinon « J'ai fini » est sous le pouce. -->
        <div v-if="current.move.unit === 'sec'" class="rf-dock rf-stack">
          <button class="rf-go" type="button" data-test="rf-timer" @click="startHold">
            <q-icon name="play_arrow" aria-hidden="true" />Démarrer les 30 secondes
          </button>
          <div class="rf-pair">
            <button class="rf-btn2 rf-pain" type="button" data-test="rf-pain" @click="goPain">
              <q-icon name="healing" aria-hidden="true" />J’ai eu mal
            </button>
            <button class="rf-btn2" type="button" data-test="rf-done" @click="setDone">
              J’ai fini la série {{ set }}
            </button>
          </div>
        </div>
        <div v-else class="rf-dock">
          <button class="rf-btn2 rf-pain rf-side" type="button" data-test="rf-pain" @click="goPain">
            <q-icon name="healing" aria-hidden="true" />J’ai eu mal
          </button>
          <button class="rf-go" type="button" data-test="rf-done" @click="setDone">
            J’ai fini la série {{ set }}
          </button>
        </div>
      </template>

      <template v-else>
        <h1 class="rf-title font-display">
          {{ rated.length ? 'Bravo, c’est fait !' : 'Séance arrêtée' }}
        </h1>
        <p v-if="!run.results.length">
          Rien n’a été enregistré. Vous pourrez la refaire quand vous voulez.
        </p>
        <p
          v-if="run.session !== 'E' && rated.length && rated.length < WEEK_MIN_MOVES"
          data-test="rf-short"
        >
          Elle sera bien enregistrée. Pour compter dans la semaine, il faut
          {{ WEEK_MIN_MOVES }} exercices faits.
        </p>
        <button
          v-if="rated.length"
          class="rf-fold"
          type="button"
          data-test="rf-done-list"
          :aria-expanded="doneOpen"
          @click="doneOpen = !doneOpen"
        >
          <q-icon name="check_circle" aria-hidden="true" />
          <span
            >{{ rated.length }} {{ rated.length > 1 ? 'exercices faits' : 'exercice fait' }}</span
          >
          <q-icon :name="doneOpen ? 'expand_less' : 'expand_more'" aria-hidden="true" />
        </button>
        <ul v-if="doneOpen && rated.length" class="rf-recap">
          <li v-for="r in rated" :key="r.move.key">
            <q-icon name="check_circle" aria-hidden="true" />
            {{ moveTitle(r.move, place, r.step, r.soft) }}
          </li>
        </ul>
        <section v-for="o in offers" :key="o.move.key" class="rf-card rf-hero" data-test="rf-offer">
          <p class="rf-kicker">Deux fois « Facile ». Voulez-vous essayer plus dur ?</p>
          <h2 class="rf-h">{{ o.move.steps[place][o.step + 1] }}</h2>
          <p class="rf-note">{{ o.move.unit === 'sec' ? 'Même durée' : 'Mêmes répétitions' }}</p>
          <button
            class="rf-btn2"
            :class="{ chosen: o.up }"
            type="button"
            :aria-pressed="!!o.up"
            data-test="rf-up"
            @click="o.up = !o.up"
          >
            <q-icon :name="o.up ? 'check' : 'trending_up'" aria-hidden="true" />
            {{ o.up ? 'Oui, la prochaine fois' : 'Oui, essayer' }}
          </button>
        </section>
        <p v-if="offers.length" class="rf-note">Sans réponse, on reste comme ça.</p>
        <template v-if="rated.length">
          <p v-for="c in changes" :key="c.key + c.step">
            {{ c.text }} <b>{{ c.label }}</b>
          </p>
          <p v-if="!changes.length && !offers.some((o) => o.up)">On garde le même niveau.</p>
          <div v-if="run.session !== 'E'" class="rf-card rf-info">
            <q-icon name="event" aria-hidden="true" />
            <p>
              Prochaine séance à partir de <b>{{ nextDayName(run.start) }}</b
              >. La marche et le jardin restent bienvenus.
            </p>
          </div>
        </template>
        <div class="rf-dock rf-stack">
          <p v-if="error" class="rf-safety rf-red" role="alert">{{ error }}</p>
          <button
            class="rf-go"
            type="button"
            :disabled="saving"
            data-test="rf-save"
            @click="saveRun"
          >
            {{
              rated.length
                ? 'Enregistrer ma séance'
                : run.results.length
                  ? 'Retenir la douleur et revenir'
                  : 'Revenir à l’accueil'
            }}
          </button>
        </div>
      </template>
    </template>

    <!-- Abandonner une séance : « La garder » est le gros bouton. -->
    <template v-else-if="abandoning">
      <h1 class="rf-title font-display">Abandonner la séance&nbsp;?</h1>
      <p>Ce que vous avez fait ne sera pas enregistré.</p>
      <p v-if="saved?.results.some((r) => r.pain)" data-test="rf-pain-kept">{{ PAIN_KEPT }}</p>
      <button class="rf-go" type="button" :disabled="saving" data-test="rf-keep" @click="keep">
        La garder
      </button>
      <button
        class="rf-btn2"
        type="button"
        :disabled="saving"
        data-test="rf-forget-yes"
        @click="abandon"
      >
        Abandonner
      </button>
      <p v-if="error" class="rf-safety rf-red" role="alert">{{ error }}</p>
    </template>

    <!-- Quitter l'accueil simple : « Rester » est le gros bouton. -->
    <template v-else-if="leaving">
      <h1 class="rf-title font-display">Quitter l’accueil simple&nbsp;?</h1>
      <p>Vos séances sont gardées.</p>
      <button class="rf-go" type="button" @click="stay">Rester ici</button>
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

    <!-- Saisir une marche : la durée suffit. -->
    <template v-else-if="walk.form.value">
      <h1 class="rf-title font-display">Ma marche</h1>
      <div class="rf-grid" role="group" aria-label="Sorte de marche">
        <button
          v-for="k in WALK_KINDS"
          :key="k.id"
          class="rf-tile rf-line"
          :class="{ on: walk.form.value.activity === k.id }"
          :aria-pressed="walk.form.value.activity === k.id"
          type="button"
          :data-test="'rf-walk-' + k.id"
          @click="walk.form.value.activity = k.id"
        >
          <q-icon :name="k.icon" aria-hidden="true" />{{ k.label }}
        </button>
      </div>
      <h2 class="rf-h">Combien de temps ?</h2>
      <div class="rf-three" role="group" aria-label="Durée en minutes">
        <button
          v-for="m in WALK_MINUTES"
          :key="m"
          class="rf-btn2"
          :class="{ chosen: walk.form.value.minutes === m }"
          :aria-pressed="walk.form.value.minutes === m"
          type="button"
          :data-test="'rf-walk-min-' + m"
          @click="walk.form.value.minutes = m"
        >
          {{ minutesLabel(m) }}
        </button>
      </div>
      <div class="rf-three rf-adjust">
        <button
          class="rf-btn2"
          type="button"
          aria-label="5 minutes de moins"
          @click="walk.form.value.minutes = clampMinutes(walk.form.value.minutes - 5)"
        >
          − 5
        </button>
        <p class="rf-center" role="status">
          <b class="font-display">{{ walk.form.value.minutes }}</b> min
        </p>
        <button
          class="rf-btn2"
          type="button"
          aria-label="5 minutes de plus"
          data-test="rf-walk-plus"
          @click="walk.form.value.minutes = clampMinutes(walk.form.value.minutes + 5)"
        >
          + 5
        </button>
      </div>
      <div class="rf-grid" role="group" aria-label="Quel jour">
        <button
          v-for="d in WALK_DAYS"
          :key="d.ago"
          class="rf-btn2"
          :class="{ chosen: walk.form.value.ago === d.ago }"
          :aria-pressed="walk.form.value.ago === d.ago"
          type="button"
          :data-test="'rf-walk-ago-' + d.ago"
          @click="walk.form.value.ago = d.ago"
        >
          {{ d.label }}
        </button>
      </div>
      <button
        class="rf-fold"
        type="button"
        data-test="rf-walk-more"
        :aria-expanded="walk.more.value"
        @click="
          walk.more.value = !walk.more.value;
          reveal($event);
        "
      >
        <q-icon name="straighten" aria-hidden="true" />
        <span>Kilomètres, dénivelé (si vous les avez)</span>
        <q-icon :name="walk.more.value ? 'expand_less' : 'expand_more'" aria-hidden="true" />
      </button>
      <section v-if="walk.more.value" class="rf-card">
        <label class="rf-field">
          Kilomètres
          <input v-model="walk.form.value.km" inputmode="decimal" data-test="rf-walk-km" />
        </label>
        <label class="rf-field">
          Dénivelé en montée (mètres)
          <input v-model="walk.form.value.climb" inputmode="numeric" data-test="rf-walk-climb" />
        </label>
      </section>
      <button class="rf-link" type="button" data-test="rf-walk-cancel" @click="closeWalk">
        Revenir sans enregistrer
      </button>
      <div class="rf-dock rf-stack">
        <p v-if="walk.error.value" class="rf-safety rf-red" role="alert">{{ walk.error.value }}</p>
        <button
          class="rf-go"
          type="button"
          :disabled="walk.busy.value"
          data-test="rf-walk-save"
          @click="saveWalk"
        >
          Enregistrer ma marche
        </button>
      </div>
    </template>

    <!-- L'accueil simple. -->
    <template v-else>
      <h1 class="rf-title font-display">Bonjour {{ name }}</h1>

      <section v-if="loadError" class="rf-card rf-alert" data-test="rf-load-error" role="alert">
        <p><b>Vos séances n’ont pas pu être relues.</b> Les douleurs notées manquent.</p>
        <button class="rf-btn2" type="button" data-test="rf-reload" @click="load(true)">
          Réessayer
        </button>
      </section>

      <section v-if="bravo" class="rf-card rf-hero rf-center" data-test="rf-bravo" role="status">
        <q-icon class="rf-trophy" name="emoji_events" color="primary" aria-hidden="true" />
        <h2 class="rf-h">Bravo, c’est enregistré !</h2>
        <p>Vous venez d’entraîner :</p>
        <ul class="rf-wins">
          <li v-for="g in bravo" :key="g">{{ g }}</li>
        </ul>
        <div class="rf-grid">
          <p class="rf-stat">
            <b class="font-display">{{ total }}</b>
            <span>{{ total > 1 ? 'séances' : 'séance' }} depuis le début</span>
          </p>
          <p v-if="weeks" class="rf-stat">
            <b class="font-display">{{ weeks }}</b>
            <span>{{ weeks > 1 ? 'semaines réussies' : 'semaine réussie' }}</span>
          </p>
        </div>
      </section>

      <section v-if="saved" class="rf-card rf-hero" data-test="rf-resume">
        <h2 class="rf-h">{{ savedText.title }}</h2>
        <button class="rf-go" type="button" data-test="rf-resume-yes" @click="resume">
          {{ savedText.action }}
        </button>
        <button class="rf-btn2" type="button" data-test="rf-forget" @click="goForget">
          L’abandonner
        </button>
      </section>

      <section class="rf-card rf-hero">
        <!-- Séance déjà faite aujourd'hui : il ne reste que le repos à dire. -->
        <div v-if="rest !== 'today'" class="rf-next">
          <div>
            <p class="rf-kicker">Votre séance du jour</p>
            <h2 class="rf-name font-display">{{ STAY_STRONG_SESSIONS[next].name }}</h2>
          </div>
          <div class="rf-thumb">
            <StayStrongFigure
              :move-key="firstMove.key"
              :place="place"
              :step="firstMove.step"
              mini
            />
          </div>
        </div>
        <ul v-if="rest !== 'today'" class="rf-pills">
          <li>
            <q-icon name="fitness_center" aria-hidden="true" />
            {{ STAY_STRONG_SESSIONS[next].moves.length }} exercices
          </li>
          <li><q-icon name="schedule" aria-hidden="true" />20 min</li>
        </ul>
        <p v-if="rest" class="rf-rest">
          <q-icon name="bedtime" aria-hidden="true" />
          {{
            rest === 'today'
              ? 'Séance du jour faite. Reposez-vous.'
              : 'Séance faite hier : mieux vaut attendre demain.'
          }}
        </p>
        <!-- Une séance en attente se reprend ou s'abandonne d'abord ; un jour de repos n'a
             pas de bouton jaune. -->
        <button
          v-if="!saved"
          :class="rest ? 'rf-btn2' : 'rf-go'"
          type="button"
          data-test="rf-start"
          @click="start()"
        >
          {{ rest ? 'Faire une séance quand même' : 'Commencer ma séance' }}
        </button>
      </section>

      <!-- La consigne de sécurité et le 15 restent à portée de vue, sous la séance du jour. -->
      <div class="rf-safety rf-wrap">
        <p>
          <q-icon name="health_and_safety" aria-hidden="true" />
          {{ SAFETY }}<br /><b>{{ EMERGENCY }}</b>
        </p>
      </div>

      <!-- « Que faites-vous déjà ? » : posée une fois, facultative, modifiable plus bas. -->
      <section v-if="asking && !saved" class="rf-card" data-test="rf-already">
        <h2 class="rf-h">Que faites-vous déjà ?</h2>
        <p class="rf-note">Plusieurs réponses possibles.</p>
        <button
          v-for="a in ALREADY"
          :key="a.id"
          class="rf-btn2"
          :class="{ chosen: picked.includes(a.id) }"
          :aria-pressed="picked.includes(a.id)"
          type="button"
          :data-test="'rf-already-' + a.id"
          @click="togglePick(a.id)"
        >
          <q-icon :name="a.icon" aria-hidden="true" />{{ a.label }}
        </button>
        <p v-if="picked.includes('peu')" class="rf-note">
          On commencera plus petit : une seule série les deux premières fois.
        </p>
        <p v-if="picked.includes('dehors')" class="rf-note">
          Les exercices vous seront proposés au jardin.
        </p>
        <button
          class="rf-btn2"
          type="button"
          :disabled="saving || !picked.length"
          data-test="rf-already-ok"
          @click="answerAlready(picked)"
        >
          Valider
        </button>
        <button
          class="rf-link"
          type="button"
          :disabled="saving"
          data-test="rf-already-skip"
          @click="already === undefined ? answerAlready([]) : (editing = false)"
        >
          {{ already === undefined ? 'Passer cette question' : 'Ne rien changer' }}
        </button>
      </section>

      <section v-if="!saved" class="rf-card" data-test="rf-balance">
        <h2 class="rf-h">3ᵉ jour : l’équilibre</h2>
        <p class="rf-note">
          {{
            balanced
              ? 'Fait cette semaine. Vous pouvez le refaire.'
              : '5 minutes, un autre jour que vos deux séances.'
          }}
        </p>
        <button class="rf-btn2" type="button" data-test="rf-balance-start" @click="start('E')">
          <q-icon name="accessibility_new" aria-hidden="true" />Faire 5 min d’équilibre
        </button>
      </section>

      <section class="rf-card" data-test="rf-walk">
        <template v-if="already?.includes('marche') || walk.week.value.walks.length">
          <h2 class="rf-h">Ma marche cette semaine</h2>
          <p v-if="walk.unread.value" class="rf-note">Vos marches n’ont pas pu être relues.</p>
          <p v-else class="rf-stat">
            <b class="font-display">{{ walk.week.value.minutes }} min</b>
            <span>Repère : {{ WALK_WEEK_GOAL }} min par semaine</span>
          </p>
        </template>
        <p v-if="walk.saved.value" role="status" data-test="rf-walk-ok">
          <b>Marche enregistrée.</b>
        </p>
        <button class="rf-btn2" type="button" data-test="rf-walk-add" @click="openWalk">
          <q-icon name="directions_walk" aria-hidden="true" />J’ai marché
        </button>
        <template v-if="walk.week.value.walks.length">
          <button
            class="rf-link"
            type="button"
            data-test="rf-walk-list"
            :aria-expanded="walk.listOpen.value"
            @click="walk.listOpen.value = !walk.listOpen.value"
          >
            {{ walk.listOpen.value ? 'Cacher mes marches' : 'Voir ou effacer mes marches' }}
          </button>
          <template v-if="walk.listOpen.value">
            <div v-for="w in walk.week.value.walks" :key="w.id" class="rf-walk-row">
              <p>{{ walkLine(w) }}</p>
              <template v-if="walk.removing.value === w.id">
                <div class="rf-pair rf-even">
                  <button class="rf-btn2" type="button" @click="walk.removing.value = null">
                    La garder
                  </button>
                  <button
                    class="rf-btn2"
                    type="button"
                    :disabled="walk.busy.value"
                    data-test="rf-walk-remove-yes"
                    @click="walk.remove()"
                  >
                    Effacer
                  </button>
                </div>
              </template>
              <button
                v-else
                class="rf-link"
                type="button"
                data-test="rf-walk-remove"
                @click="walk.removing.value = w.id"
              >
                Effacer
              </button>
            </div>
            <p v-if="walk.error.value" class="rf-safety rf-red" role="alert">
              {{ walk.error.value }}
            </p>
          </template>
        </template>
      </section>

      <h2 class="rf-h">{{ weekTitle }}</h2>
      <div class="rf-grid" data-test="rf-week">
        <div v-for="i in WEEK_GOAL" :key="i" class="rf-slot" :class="{ on: i <= done }">
          <q-icon
            :name="i <= done ? 'check_circle' : 'radio_button_unchecked'"
            aria-hidden="true"
          />
          <span>{{ i === 1 ? '1re' : i + 'e' }} {{ i <= done ? 'faite' : 'à faire' }}</span>
        </div>
      </div>
      <p v-if="!bravo && total" class="rf-note" data-test="rf-total">
        Depuis le début : {{ total }} {{ total > 1 ? 'séances' : 'séance'
        }}<template v-if="weeks"
          >, {{ weeks }} {{ weeks > 1 ? 'semaines réussies' : 'semaine réussie' }}</template
        >.
      </p>

      <h2 class="rf-h">Où êtes-vous ?</h2>
      <div class="rf-grid" role="group" aria-label="Où faire la séance">
        <button
          v-for="p in PLACES"
          :key="p.id"
          class="rf-tile rf-line"
          :class="{ on: place === p.id }"
          :aria-pressed="place === p.id"
          type="button"
          :data-test="'rf-place-' + p.id"
          @click="setPlace(p.id)"
        >
          <q-icon :name="p.icon" aria-hidden="true" />{{ p.label }}
        </button>
      </div>
      <div class="rf-grid">
        <button
          class="rf-tile"
          :class="{ on: listOpen }"
          type="button"
          data-test="rf-list"
          :aria-expanded="listOpen"
          @click="
            listOpen = !listOpen;
            reveal($event);
          "
        >
          <q-icon name="checklist" aria-hidden="true" />Exercices et matériel
        </button>
        <button
          class="rf-tile"
          :class="{ on: whyOpen }"
          type="button"
          data-test="rf-program"
          :aria-expanded="whyOpen"
          @click="
            whyOpen = !whyOpen;
            reveal($event);
          "
        >
          <q-icon name="lightbulb" aria-hidden="true" />Pourquoi ces exercices ?
        </button>
      </div>
      <section v-if="listOpen" class="rf-card">
        <p>Deux séances différentes, en alternance. La prochaine :</p>
        <ol class="rf-list">
          <li v-for="m in STAY_STRONG_SESSIONS[next].moves" :key="m.key">
            {{ m.steps[place][stepFor(logs, m.key)] }}
            <span class="rf-goal">{{ STAY_STRONG_GUIDE[m.key]!.goal }}</span>
          </li>
        </ol>
        <p><b>Préparez :</b> {{ needs }}.</p>
        <p class="rf-note">Mêmes mouvements : seuls les appuis et les objets changent.</p>
        <p class="rf-note">{{ LOAD_TIP }}</p>
      </section>
      <section v-if="whyOpen" class="rf-card">
        <p v-for="t in WHY" :key="t">{{ t }}</p>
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

      <button
        class="rf-fold"
        type="button"
        data-test="rf-tip"
        :aria-expanded="tipOpen"
        @click="
          tipOpen = !tipOpen;
          reveal($event);
        "
      >
        <q-icon name="tips_and_updates" aria-hidden="true" />
        <span>Le rappel du jour</span>
        <q-icon :name="tipOpen ? 'expand_less' : 'expand_more'" aria-hidden="true" />
      </button>
      <p v-if="tipOpen" class="rf-card">{{ tip }}</p>

      <button
        v-if="!asking"
        class="rf-link"
        type="button"
        data-test="rf-already-edit"
        @click="editAlready"
      >
        Changer « ce que je fais déjà »
      </button>
      <button class="rf-link" type="button" data-test="rf-off" @click="goLeave">
        Revenir à l’application complète
      </button>
    </template>
  </component>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useQuasar } from 'quasar';
import {
  STAY_STRONG_SESSIONS,
  WHY,
  LOAD_TIP,
  SOURCES,
  needsFor,
  loadIdeas,
  type Move,
  type Place,
  type SessionKey,
} from '@/data/stayStrong';
import {
  STAY_STRONG_GUIDE,
  gestureFor,
  moveTitle,
  softFor,
  supportFor,
} from '@/data/stayStrongGuide';
import {
  RESUME_PREFIX,
  isPastRun,
  packRun,
  unpackRun,
  type SavedRun,
} from '@/lib/stayStrongResume';
import { useCountdown } from '@/composables/useCountdown';
import StayStrongFigure from '@/components/StayStrongFigure.vue';
import StayStrongRing from '@/components/StayStrongRing.vue';
import {
  WEEK_GOAL,
  WEEK_MIN_MOVES,
  painOnly,
  bothSides,
  forgetPain,
  weekHeading,
  buildLog,
  holdPlan,
  nextChange,
  nextDayName,
  restNeeded,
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
  balanceWeek,
} from '@/lib/stayStrong';
import { WALK_KINDS, WALK_MINUTES, WALK_WEEK_GOAL, clampMinutes } from '@/lib/stayStrongWalk';
import { useStayStrongWalk } from '@/composables/useStayStrongWalk';
import { within } from '@/lib/within';
import { useAuthStore } from '@/stores/auth';
import { useProfileStore } from '@/stores/profile';
import { useLogsStore } from '@/stores/logs';
import type { CardioLog, Profile, SessionLog } from '@/lib/types';

defineProps<{ embedded?: boolean }>();

const EMERGENCY =
  'Douleur dans la poitrine, malaise ou essoufflement inhabituel : arrêtez tout et appelez le 15.';
const SAFETY =
  'En cas de problème de cœur, d’équilibre ou de prothèse, demandez d’abord l’avis de votre médecin. Arrêtez si ça fait mal.';
const PLACES: { id: Place; label: string; icon: string }[] = [
  { id: 'maison', label: 'Maison', icon: 'home' },
  { id: 'jardin', label: 'Jardin', icon: 'yard' },
];
const FEELS: { id: Feel; label: string; help: string; icon: string }[] = [
  {
    id: 'facile',
    label: 'Facile',
    help: 'J’aurais pu en faire beaucoup plus. Deux fois de suite, on vous propose plus dur.',
    icon: 'sentiment_very_satisfied',
  },
  {
    id: 'bien',
    label: 'Bien',
    help: 'Un peu dur à la fin, c’est parfait',
    icon: 'sentiment_satisfied',
  },
  {
    id: 'dur',
    label: 'Trop dur',
    help: 'La prochaine fois, ce sera plus doux',
    icon: 'sentiment_dissatisfied',
  },
];
/** En version douce, « Facile » ne fait rien monter. */
const SOFT_EASY = 'J’aurais pu en faire beaucoup plus.';
const PAIN_KEPT = 'La douleur que vous avez notée sera gardée.';
const REST_SEC = 60;
const GAINS = [
  { icon: 'fitness_center', label: 'Des muscles et des os entretenus' },
  { icon: 'hiking', label: 'Plus d’aisance pour marcher et jardiner' },
  { icon: 'accessibility_new', label: 'Un équilibre plus sûr' },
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
const logs = computed(() => logsStore.every.map((r) => r.payload));
const done = computed(() => weekDone(logs.value, new Date()));
const balanced = computed(() => balanceWeek(logs.value, new Date()) > 0);
const next = computed(() => nextSession(logs.value));
const tip = tipOfDay(new Date());
const whyOpen = ref(false);
/** Les deux volets de l'exercice en cours : refermés à chaque nouvel exercice. */
const moveWhy = ref(false);
const moveOther = ref(false);
const softOpen = ref(false);
const sourcesOpen = ref(false);
const listOpen = ref(false);
const leaving = ref(false);
const abandoning = ref(false);
const loadError = ref(false);
const phase = ref<'work' | 'rest' | 'rate' | 'pain' | 'stop'>('work');
const set = ref(1);
const rest = computed(() => restNeeded(logs.value, new Date()));
const total = computed(() => doneLogs(logs.value).length);
const weeks = computed(() => weeksWon(logs.value));
/** Ce qu'on vient d'entraîner, affiché jusqu'à la séance suivante. */
const bravo = ref<string[] | null>(null);
// Tout ce qui se lit à la demande est replié au départ.
const how = ref(false);
const tipOpen = ref(false);
const doneOpen = ref(false);
const moreOpen = ref(false);
/** On s'arrête au milieu d'un mouvement : on demande le ressenti, puis on termine. */
let stopping = false;
const needs = computed(() =>
  needsFor(next.value, place.value, (key) => stepFor(logs.value, key)).join(' · '),
);
/** Les mouvements vraiment faits (une douleur seule n'en est pas un). */
const rated = computed(() => (run.value?.results ?? []).filter((r) => r.feel));
const offers = computed(() => upOffers(run.value?.results ?? [], logs.value));
const changes = computed(() =>
  (run.value?.results ?? []).flatMap((r) => {
    const c = nextChange(r);
    if (!c || c.up) return [];
    const gesture = gestureFor(r.move.key, place.value, c.step);
    const name = moveTitle(r.move, place.value, r.step, r.soft);
    return [
      {
        ...c,
        text: `${name} : la prochaine fois, ${c.easy ? 'au plus doux' : 'plus doux'} :`,
        // Après une douleur, sur la hanche ou le genou : la version douce, comme dans l'alerte.
        label: c.easy
          ? ((r.pain || r.soft ? softFor(r.move.key, place.value)?.text : undefined) ??
            gesture.easier ??
            STAY_STRONG_GUIDE[r.move.key]!.easier)
          : r.move.steps[place.value][c.step]!,
      },
    ];
  }),
);
const weekTitle = computed(() => weekHeading(done.value, new Date()));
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
  /** Séance de la veille : on ne fait plus qu'enregistrer, à la date d'alors. */
  past?: boolean;
  last?: Date;
  full?: boolean;
  soft?: boolean;
  frozen?: SavedRun['frozen'];
  painId?: string;
}
const run = ref<Run | null>(null);

const current = computed(() => {
  const r = run.value;
  const move = r?.moves[r.index];
  if (!move) return null;
  // Douleur effacée en cours d'exercice : on ne le change pas sous les yeux.
  const frozen = r.frozen?.key === move.key ? r.frozen : null;
  const step = frozen?.step ?? stepFor(logs.value, move.key);
  const d = frozen ?? dose(move, logs.value, small.value);
  const label = move.steps[place.value][step]!;
  const soft = softFor(move.key, place.value);
  // La version douce choisie est un autre geste : titre, appui et précautions sont les siens.
  const gentle = r.soft ? soft : null;
  const gesture = gentle
    ? { ...gentle, steps: [gentle.text] }
    : gestureFor(move.key, place.value, step);
  const guide = STAY_STRONG_GUIDE[move.key]!;
  const last = lastMove(logs.value, move.key);
  return {
    move,
    step,
    label: gentle?.title ?? label,
    hurt: !!last?.pain,
    hurtAtFirst: !!last?.pain && last.step === 0,
    softText: soft?.text,
    hands: !r.soft && move.key === 'carry' && bothSides(move, label),
    hard: !last?.pain && last?.feel === 'dur',
    easier: gestureFor(move.key, place.value, step).easier ?? guide.easier,
    support: gentle?.support ?? supportFor(move.key, place.value, step),
    ideas: gentle ? null : loadIdeas(move.key, place.value, step),
    note: gentle ? undefined : guide.notes?.[`${place.value}-${step}`],
    amount: move.unit === 'sec' ? '30' : '8 à 12',
    unit: move.unit === 'sec' ? 'secondes' : 'mouvements',
    // En version douce, pas de 3ᵉ série (sans jamais afficher « 3 sur 2 »).
    sets: r.soft ? Math.max(set.value, Math.min(2, d.sets)) : d.sets,
    side: !r.soft && bothSides(move, label),
    guide,
    gesture,
    others: STAY_STRONG_GUIDE[move.key]!.others[place.value][step]!,
  };
});

/** « Sans bloquer » est une consigne de sécurité : elle se lit avec « À éviter ». */
const holdsBreath = computed(() => !!current.value?.gesture.breathe.includes('bloquer'));

// ── Reprendre une séance interrompue ──
const resumeKey = () => RESUME_PREFIX + (auth.user?.id ?? '');
const saved = ref<SavedRun | null>(null);
function reread() {
  saved.value = unpackRun(localStorage.getItem(resumeKey()), new Date());
  // Périmée ou illisible : elle ne reste pas sur le téléphone (elle peut noter une douleur).
  if (!saved.value) localStorage.removeItem(resumeKey());
}
reread();
function persist() {
  const r = run.value;
  if (!r) return;
  const last = r.past ? r.last : new Date();
  localStorage.setItem(resumeKey(), packRun({ ...r, set: set.value, last }));
}
watch(
  [
    run,
    set,
    () => run.value?.index,
    () => run.value?.results.length,
    () => run.value?.full,
    () => run.value?.soft,
    () => run.value?.frozen,
    () => run.value?.results.map((r) => !!r.up).join(),
  ],
  persist,
  { deep: false },
);
function forget() {
  localStorage.removeItem(resumeKey());
  saved.value = null;
}
function clearRun() {
  run.value = null;
  forget();
}
async function sendLog(userId: string, log: SessionLog) {
  try {
    await logsStore.insert(userId, log);
  } catch (e) {
    // Déjà enregistré au premier essai, dont la réponse s'est perdue.
    if ((e as { code?: string }).code !== '23505') throw e;
    await logsStore.fetchAll(true);
  }
}
/** On perd la séance, pas la douleur notée : elle part, sous SON identifiant, avant que la
 *  séance soit effacée. `remember` garde cet identifiant avant l'envoi : une réponse perdue se
 *  rattrape au même endroit. */
async function keepPain(r: SavedRun | Run, end: Date, remember: () => void): Promise<boolean> {
  const pains = painOnly(r.results);
  if (!pains.length && !r.painId) return true;
  const userId = auth.user?.id;
  if (!userId) return false;
  saving.value = true;
  error.value = '';
  const send = async () => {
    // Plus aucune douleur (annulée après un premier essai) : rien n'en reste.
    if (!pains.length) {
      await logsStore.remove(r.painId!);
      return;
    }
    r.painId ??= crypto.randomUUID();
    remember();
    const log = buildLog(r.session, pains, logs.value, r.start, end, place.value, r.painId);
    try {
      await logsStore.insert(userId, log);
    } catch (e) {
      if ((e as { code?: string }).code !== '23505') throw e;
      // Écrit au premier essai : on le met à jour, la douleur notée a pu changer.
      await logsStore.update(userId, log);
      await logsStore.fetchAll(true);
    }
  };
  try {
    await within(send());
    return true;
  } catch {
    error.value = 'La douleur n’est pas enregistrée. Vérifiez la connexion, puis réessayez.';
    return false;
  } finally {
    saving.value = false;
  }
}
/** « Arrêter sans enregistrer » : des séries faites se perdent, on demande d'abord. */
const confirmDrop = ref(false);
async function drop() {
  const r = run.value;
  if (!r || saving.value) return;
  if (!confirmDrop.value && (rated.value.length || setsDone() > 0)) {
    confirmDrop.value = true;
    await toTop();
    return;
  }
  if (!(await keepPain(r, new Date(), persist))) return;
  clearRun();
  await toTop();
}
/** Ce que la carte d'une séance en attente propose. */
const savedText = computed(() => {
  const s = saved.value;
  if (s && isPastRun(s, new Date()))
    return {
      title: 'Votre séance d’hier n’a pas été enregistrée',
      action: 'Enregistrer ce que j’ai fait hier',
    };
  if (s && s.index === STAY_STRONG_SESSIONS[s.session].moves.length)
    return { title: 'Votre séance n’est pas enregistrée', action: 'Enregistrer' };
  return { title: 'Votre séance n’est pas finie', action: 'Reprendre ma séance' };
});
async function resume() {
  const s = saved.value;
  if (!s) return;
  restLeft = null;
  saved.value = null;
  error.value = '';
  bravo.value = null;
  stopping = false;
  set.value = s.set;
  const past = isPastRun(s, new Date());
  run.value = { ...s, moves: STAY_STRONG_SESSIONS[s.session].moves, past };
  // La veille : on va droit à ce qu'il faut pour enregistrer.
  if (past) await finishEarly();
  else await show(s.full ? 'rate' : 'work');
}
/** Revenir à l'accueil sans rien perdre : la séance y est proposée. */
async function leaveRun() {
  persist();
  stopping = false;
  restLeft = null;
  run.value = null;
  set.value = 1;
  phase.value = 'work';
  reread();
  await toTop();
}
async function goForget() {
  error.value = '';
  abandoning.value = true;
  await toTop();
}
async function keep() {
  abandoning.value = false;
  await toTop();
}
async function abandon() {
  const s = saved.value;
  if (saving.value) return;
  const remember = () => localStorage.setItem(resumeKey(), packRun(s!));
  if (s && !(await keepPain(s, s.last ?? s.start, remember))) return;
  forget();
  await keep();
}

// ── Le « retour » du téléphone ouvre « Arrêter la séance ? » au lieu de quitter ──
let armed = false;
let ignorePop = false;
function arm() {
  if (!history.state?.rf) history.pushState({ ...history.state, rf: true }, '');
  armed = true;
}
/** Fin de séance : l'entrée ajoutée est consommée, sinon le premier « retour » ne fait rien. */
function disarm() {
  if (!armed) return;
  armed = false;
  if (history.state?.rf) {
    ignorePop = true;
    history.back();
  }
}
function onPop() {
  if (ignorePop) {
    ignorePop = false;
    return;
  }
  const r = run.value;
  if (!r) return;
  armed = false;
  // Envoi en cours : on ne quitte pas au milieu.
  if (saving.value) return arm();
  // Récapitulatif (ou séance d'hier) : rien à arrêter, on rentre en gardant la séance.
  if (r.past || !current.value) return void leaveRun();
  arm();
  void goStop();
}
watch(
  () => !!run.value,
  (on) => (on ? arm() : disarm()),
);
window.addEventListener('popstate', onPop);
onUnmounted(() => window.removeEventListener('popstate', onPop));

// Un nouvel exercice repart volets fermés : on ne lit pas le « pourquoi » du précédent.
watch(
  () => current.value?.move.key,
  () => {
    moveWhy.value = false;
    moveOther.value = false;
    softOpen.value = false;
    const r = run.value;
    if (r?.frozen && r.frozen.key !== current.value?.move.key) delete r.frozen;
  },
);
watch([() => current.value?.move.key, set], () => {
  how.value = false;
});
watch(run, () => {
  doneOpen.value = false;
});

async function load(force = false) {
  try {
    await logsStore.fetchAll(force);
    loadError.value = false;
  } catch {
    loadError.value = true;
  }
}
onMounted(() => {
  void load();
  void walk.load();
});

// ── La marche ──
const walk = useStayStrongWalk();
const WALK_DAYS = [
  { ago: 0, label: 'Aujourd’hui' },
  { ago: 1, label: 'Hier' },
];
const minutesLabel = (m: number) =>
  m < 90 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60}` : `${m / 60} h`;
function walkLine(w: CardioLog) {
  const day = new Date(w.performed_at!).toLocaleDateString('fr-FR', { weekday: 'long' });
  const kind = WALK_KINDS.find((k) => k.id === w.activity)!.label;
  return [
    `${kind} de ${day}`,
    `${w.duration_min ?? 0} min`,
    ...(w.distance_km ? [`${String(w.distance_km).replace('.', ',')} km`] : []),
    ...(w.elevation_m ? [`${w.elevation_m} m de montée`] : []),
  ].join(' · ');
}
async function openWalk() {
  walk.open();
  await toTop();
}
async function closeWalk() {
  walk.close();
  await toTop();
}
async function saveWalk() {
  await walk.save();
  if (!walk.form.value) await toTop();
}

// ── « Que faites-vous déjà ? » ──
type Already = NonNullable<
  NonNullable<NonNullable<Profile['preferences']>['stay_strong']>['already']
>[number];
const ALREADY: { id: Already; label: string; icon: string }[] = [
  { id: 'marche', label: 'Je marche souvent', icon: 'directions_walk' },
  { id: 'dehors', label: 'Je jardine ou travaille dehors', icon: 'yard' },
  { id: 'peu', label: 'Je bouge peu', icon: 'chair' },
];
const already = computed(() => profileStore.profile?.preferences?.stay_strong?.already);
const small = computed(() => !!already.value?.includes('peu'));
const picked = ref<Already[]>([]);
const editing = ref(false);
const asking = computed(() => already.value === undefined || editing.value);
/** « Je bouge peu » ne va pas avec les deux autres. */
function togglePick(id: Already) {
  if (picked.value.includes(id)) picked.value = picked.value.filter((x) => x !== id);
  else if (id === 'peu') picked.value = ['peu'];
  else picked.value = [...picked.value.filter((x) => x !== 'peu'), id];
}
function editAlready() {
  picked.value = [...(already.value ?? [])];
  editing.value = true;
  void toTop();
}
async function answerAlready(answers: Already[]) {
  const userId = auth.user?.id;
  if (!userId) return;
  const newOutdoor = answers.includes('dehors') && !already.value?.includes('dehors');
  const ok = await savePreference(true, newOutdoor ? 'jardin' : place.value, answers);
  if (ok) editing.value = false;
}

async function savePreference(enabled: boolean, where: Place, answers?: Already[]) {
  const userId = auth.user?.id;
  if (!userId) return false;
  saving.value = true;
  try {
    await profileStore.setStayStrong(userId, {
      on: enabled,
      place: where,
      ...(answers ? { already: answers } : {}),
    });
    return true;
  } catch {
    $q.notify({
      type: 'negative',
      position: 'top',
      message: 'Pas enregistré. Vérifiez la connexion, puis réessayez.',
    });
    return false;
  } finally {
    saving.value = false;
  }
}
async function setOn(enabled: boolean) {
  const written = savePreference(enabled, place.value);
  // On part sans attendre la base : le profil est déjà à jour à l'écran.
  await router.push('/');
  // Refusé à l'activation : retour à l'écran de départ, pas à l'application complète.
  if (!(await written) && enabled) await router.push('/rester-fort');
}
async function setPlace(where: Place) {
  await savePreference(true, where);
}

function start(session: SessionKey = next.value) {
  stopping = false;
  restLeft = null;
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
// Le minuteur : repos entre les séries et tenues de 30 secondes.
const { clock, runTimer, stopTimer } = useCountdown();
/** Une tenue en cours ou finie : le minuteur prend tout l'écran. */
const holding = computed(
  () => phase.value === 'work' && current.value?.move.unit === 'sec' && !!clock.value,
);
/** La douleur notée à l'instant, quand on revient sur l'exercice. */
const noted = computed(() =>
  run.value?.results.some((r) => r.pain && r.move.key === current.value?.move.key),
);
function unnote() {
  const r = run.value;
  if (r) r.results = r.results.filter((x) => x.move.key !== current.value?.move.key);
}
/** « C'était une erreur » : la note d'une séance passée est effacée. */
async function forgetHurt() {
  const userId = auth.user?.id;
  const r = run.value;
  const c = current.value;
  const found = c && forgetPain(logs.value, c.move.key);
  if (!userId || !r || !c || !found) return;
  r.frozen = { key: c.move.key, step: c.step, sets: c.sets };
  saving.value = true;
  try {
    if (found.empty) await logsStore.remove(found.log.id);
    else await logsStore.update(userId, found.log);
  } catch {
    $q.notify({
      type: 'negative',
      position: 'top',
      message: 'Pas effacé. Vérifiez la connexion, puis réessayez.',
    });
  } finally {
    saving.value = false;
  }
}
/** Un volet ouvert se voit : on remonte son bouton en haut de l'écran. */
async function reveal(e: Event) {
  const el = e.currentTarget as HTMLElement;
  await nextTick();
  if (el.getAttribute('aria-expanded') === 'true')
    el.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
}
/** Le premier mouvement de la prochaine séance, dessiné sur l'accueil. */
const firstMove = computed(() => {
  const m = STAY_STRONG_SESSIONS[next.value].moves[0]!;
  return { key: m.key, step: stepFor(logs.value, m.key) };
});
function startHold() {
  // D'abord le minuteur : le son n'est permis que pendant le toucher.
  runTimer(holdPlan(!!current.value?.side, current.value?.hands));
  void toTop();
}
async function leaveTimer() {
  stopTimer();
  await toTop();
}

/** Quand l'écran a changé pour la dernière fois. */
let shownAt = 0;
const TAP_GRACE_MS = 1000;
function guard(e: Event) {
  if (performance.now() - shownAt < TAP_GRACE_MS) e.stopPropagation();
}

// À la fin du décompte, les boutons changent sous le doigt : même garde qu'un changement d'écran.
watch(
  () => clock.value?.left === 0,
  (over) => {
    if (over) shownAt = performance.now();
  },
);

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
/** L'écran d'où l'on vient, pour que « Continuer » y ramène. */
let beforeStop: typeof phase.value = 'work';
/** Ce qu'il restait du repos qu'on a quitté (arrêt, douleur) ; null hors repos. */
let restLeft: number | null = null;
function keepRest() {
  if (phase.value === 'rest') restLeft = clock.value?.left ?? 0;
}
function goStop() {
  keepRest();
  if (phase.value !== 'stop') beforeStop = phase.value;
  confirmDrop.value = false;
  error.value = '';
  return show('stop');
}
/** Revenir d'où l'on vient : au repos s'il n'était pas fini. */
async function comeBack() {
  stopping = false;
  if (restLeft === null) return toWork();
  const left = restLeft;
  restLeft = null;
  await show('rest');
  if (left) runRest(left);
}
const runRest = (left: number) => runTimer([{ label: 'Repos', sec: REST_SEC }], REST_SEC - left);
function keepGoing() {
  stopping = false;
  return beforeStop === 'rate' && run.value?.full ? show('rate') : comeBack();
}
/** Séries vraiment faites sur l'exercice en cours. */
const setsDone = () => (run.value?.full ? set.value : set.value - 1);
function pickSoft() {
  const r = run.value;
  if (r) r.soft = !r.soft;
}
function goPain() {
  keepRest();
  return show('pain');
}
/** La douleur est retenue, avec ou sans série faite. */
async function passPain() {
  const r = run.value;
  const c = current.value;
  if (!r || !c) return;
  r.results = r.results.filter((x) => x.move.key !== c.move.key);
  r.results.push({ move: c.move, step: c.step, pain: true, ...(r.soft ? { soft: true } : {}) });
  await answer(null);
}
function toWork() {
  // Revenir à l'exercice annule « Enregistrer et arrêter ».
  stopping = false;
  restLeft = null;
  if (run.value) run.value.full = false;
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
  if (set.value >= c.sets) {
    run.value!.full = true;
    return show('rate');
  }
  set.value++;
  await show('rest');
  runRest(REST_SEC);
}
/** `forget` : « Passer sans le noter » ne garde aucune douleur de cet exercice. */
async function answer(feel: Feel | null, forget = false) {
  const r = run.value;
  const c = current.value;
  if (!r || !c) return;
  shownAt = performance.now();
  restLeft = null;
  const pain = !forget && !!noted.value;
  if (feel || forget) r.results = r.results.filter((x) => x.move.key !== c.move.key);
  if (feel)
    r.results.push({
      move: c.move,
      step: c.step,
      feel,
      ...(pain ? { pain: true } : {}),
      ...(r.soft ? { soft: true } : {}),
      // Toujours écrit : la dose peut changer d'ici l'enregistrement.
      sets: stopping ? setsDone() : set.value,
    });
  r.full = false;
  r.soft = false;
  r.index = stopping ? r.moves.length : r.index + 1;
  stopping = false;
  set.value = 1;
  await show('work');
}
async function back() {
  const r = run.value;
  if (!r || !r.index) return;
  r.index--;
  // Refaire un exercice oublie son ressenti, jamais une douleur.
  const key = r.moves[r.index]!.key;
  r.full = false;
  restLeft = null;
  r.soft = !!r.results.find((x) => x.move.key === key)?.soft;
  r.results = r.results.flatMap((x) => {
    if (x.move.key !== key) return [x];
    if (!x.pain) return [];
    return [{ move: x.move, step: x.step, pain: true, ...(x.soft ? { soft: true } : {}) }];
  });
  set.value = 1;
  await show('work');
}
async function finishEarly() {
  if (!run.value) return;
  confirmDrop.value = false;
  // Des séries faites sur le mouvement en cours : elles comptent, il faut juste le ressenti.
  if (setsDone() > 0) {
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
    if (!(await keepPain(r, new Date(), persist))) return;
    clearRun();
    await toTop();
    return;
  }
  saving.value = true;
  error.value = '';
  try {
    const end = r.past ? (r.last ?? r.start) : new Date();
    const log = buildLog(
      r.session,
      r.results,
      logs.value,
      r.start,
      end,
      place.value,
      r.id,
      small.value,
    );
    await sendLog(userId, log);
    // La séance porte la douleur : le bilan « douleur seule » d'un essai d'arrêt ferait double.
    // Sans attendre : la séance est écrite, et un bilan resté là ne compte nulle part.
    if (r.painId) void logsStore.remove(r.painId).catch(() => {});
    bravo.value = log.exercises.length
      ? [...new Set(rated.value.map((x) => STAY_STRONG_GUIDE[x.move.key]!.gain))]
      : null;
    clearRun();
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
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px;
  font-size: 19px;
  line-height: 1.45;
  * {
    min-width: 0;
  }
  p,
  ul,
  ol {
    margin: 0;
  }
  .q-icon {
    font-size: 28px;
    flex: none;
  }
}
/* Avec une barre en bas, c'est elle qui ferme la page. */
.rf-page:has(.rf-dock) {
  padding-bottom: 0;
}
.rf-page.embedded {
  min-height: 100%;
}
.rf-title {
  font-size: 32px;
  font-weight: 600;
  letter-spacing: 0;
  line-height: 1.15;
  margin: 0;
}
.rf-h {
  font-size: 21px;
  font-weight: 700;
  letter-spacing: 0;
  line-height: 1.3;
  margin: 0;
}
.rf-center {
  text-align: center;
}
.rf-note,
.rf-kicker {
  color: var(--rf-soft);
  font-size: 18px;
}
.rf-kicker {
  font-weight: 600;
}
.rf-card {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 20px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.rf-hero {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--line));
  background: linear-gradient(
    160deg,
    color-mix(in srgb, var(--accent) 10%, var(--surface)),
    var(--surface) 60%
  );
}
.rf-info {
  flex-direction: row;
  align-items: flex-start;
  .q-icon {
    color: var(--accent);
  }
}
.rf-next {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 12px;
  > div:first-child {
    flex: 1;
  }
}
.rf-name {
  font-size: 30px;
  font-weight: 600;
  letter-spacing: 0;
  line-height: 1.15;
  margin: 0;
}
.rf-thumb {
  width: 104px;
  flex: none;
  padding: 4px;
  border-radius: 16px;
  background: var(--bg);
  :deep(.rff-frame) {
    background: transparent;
  }
}
.rf-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 0;
  list-style: none;
  li {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    border-radius: 999px;
    background: var(--surface-3);
    padding: 6px 14px;
    font-size: 18px;
    font-weight: 600;
  }
  .q-icon {
    font-size: 22px;
  }
}
.rf-rest {
  display: flex;
  gap: 10px;
}
.rf-fold {
  display: flex;
  flex: none;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 60px;
  padding: 8px 14px;
  border: 2px solid var(--line);
  border-radius: 18px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-weight: 700;
  line-height: 1.25;
  text-align: left;
  cursor: pointer;
  span {
    flex: 1;
  }
  .q-icon:first-child {
    color: var(--accent);
  }
}
.rf-go,
.rf-btn2,
.rf-link {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  padding: 8px 12px;
  font: inherit;
  font-weight: 700;
  line-height: 1.25;
  text-align: center;
  cursor: pointer;
  &:disabled {
    opacity: 0.6;
  }
}
.rf-go {
  min-height: 76px;
  border: 0;
  border-radius: 18px;
  background: var(--accent);
  color: var(--accent-ink);
  font-size: 22px;
}
.rf-btn2 {
  min-height: 64px;
  border: 2px solid var(--rf-edge);
  border-radius: 18px;
  background: var(--surface);
  color: var(--text);
  font-size: 20px;
  &.chosen {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 14%, var(--bg));
  }
}
.rf-link {
  min-height: 56px;
  border: 0;
  background: none;
  color: var(--rf-soft);
  font-size: 18px;
  text-decoration: underline;
}
.rf-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.rf-three {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  align-items: center;
}
.rf-adjust b {
  font-size: 32px;
}
.rf-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-weight: 700;
  input {
    min-height: 56px;
    width: 100%;
    padding: 8px 14px;
    border: 2px solid var(--rf-edge);
    border-radius: 14px;
    background: var(--bg);
    color: var(--text);
    font: inherit;
    font-size: 22px;
  }
}
.rf-walk-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
  border-top: 1px solid var(--line);
  padding-top: 10px;
}
.rf-tile {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  min-height: 104px;
  padding: 14px;
  border: 2px solid var(--line);
  border-radius: 18px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-weight: 700;
  line-height: 1.25;
  text-align: left;
  cursor: pointer;
  .q-icon {
    color: var(--accent);
    font-size: 32px;
  }
  &.rf-line {
    flex-direction: row;
    align-items: center;
    justify-content: center;
    min-height: 64px;
    .q-icon {
      color: var(--text);
    }
  }
  &.on {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 14%, var(--bg));
  }
}
.rf-slot {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 60px;
  border: 2px dashed var(--rf-edge);
  border-radius: 999px;
  font-size: 18px;
  font-weight: 700;
  &.on {
    border: 2px solid var(--d1);
    background: color-mix(in srgb, var(--d1) 16%, transparent);
    .q-icon {
      color: var(--d1);
    }
  }
}
.rf-safety {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  border-left: 6px solid var(--d3);
  border-radius: 16px;
  background: var(--surface);
  padding: 14px;
  font-size: 18px;
  > .q-icon {
    color: var(--d3);
  }
  &.rf-red {
    border-left-color: var(--d4);
    > .q-icon {
      color: var(--d4);
    }
  }
}
.rf-wrap p .q-icon {
  float: left;
  margin: 0 8px 0 0;
  color: var(--d3);
}
.rf-tags {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
  gap: 8px;
}
.rf-tag {
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 5px;
  padding: 4px 2px;
  border-radius: 999px;
  background: var(--surface);
  font-size: 18px;
  font-weight: 600;
  white-space: nowrap;
  b {
    color: var(--accent);
    font-size: 23px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
}
.rf-note-box {
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
  padding: 10px 12px;
  .rf-btn2 {
    min-height: 56px;
  }
}
.rf-alert {
  border: 2px solid var(--d4);
}
.rf-fold,
.rf-tile {
  scroll-margin-top: 60px;
}
/* L'icône flotte : le texte prend toute la largeur dessous, et le bouton reste à l'écran. */
.rf-joint {
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
  padding: 10px 12px;
  p .q-icon {
    float: left;
    margin: 0 8px 0 0;
    color: var(--d3);
  }
  .rf-btn2 {
    min-height: 56px;
  }
  /* « Passer celui-ci » sur une ligne à 344 px. */
  .rf-pair.rf-even {
    grid-template-columns: minmax(0, 0.8fr) minmax(0, 1fr);
  }
}
.rf-step {
  color: var(--rf-soft);
  font-size: 18px;
  font-weight: 600;
}
.rf-segs {
  display: flex;
  gap: 6px;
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
/* Le haut d'un exercice est serré : l'avertissement et « Passer » tiennent au premier écran. */
.rf-exo {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.rf-stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 6px 8px;
  border-radius: 18px;
  background: var(--surface);
  text-align: center;
  font-size: 18px;
  font-weight: 600;
  line-height: 1.25;
  b {
    color: var(--accent);
    font-size: 32px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
}
.rf-hero .rf-stat {
  background: none;
  /* Une seule carte (pas encore de semaine réussie) : au milieu. */
  &:only-child {
    grid-column: 1 / -1;
  }
}
.rf-hero.rf-center .rf-h {
  font-family: var(--font-display);
  font-size: 28px;
  font-weight: 600;
}
.rf-how {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 0;
  list-style: none;
  counter-reset: rf;
  li {
    display: flex;
    gap: 12px;
    padding: 12px 14px;
    border-radius: 16px;
    background: var(--surface);
    counter-increment: rf;
    &::before {
      content: counter(rf);
      flex: none;
      width: 32px;
      height: 32px;
      border-radius: 50%;
      background: var(--accent);
      color: var(--accent-ink);
      font: 700 20px/32px var(--font-display);
      text-align: center;
    }
  }
}
.rf-nav {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  &.two {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .rf-btn2 {
    flex-direction: column;
    gap: 2px;
    min-height: 72px;
    padding: 8px 2px;
    font-size: 18px;
  }
}
.rf-pain {
  border-color: var(--d4);
}
.rf-dock {
  position: sticky;
  bottom: 0;
  z-index: 2;
  display: flex;
  gap: 10px;
  margin: auto -16px 0;
  padding: 8px 16px calc(8px + env(safe-area-inset-bottom));
  border-top: 1px solid var(--line);
  background: var(--bg);
  .rf-go {
    flex: 1;
    min-height: 72px;
    text-wrap: balance;
  }
  .rf-side {
    flex: none;
    flex-direction: column;
    gap: 2px;
    width: 104px;
    padding: 4px;
    font-size: 18px;
  }
  &.rf-stack {
    flex-direction: column;
    .rf-go {
      flex: none;
    }
  }
}
.rf-pair {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr);
  gap: 10px;
  .rf-btn2 {
    gap: 4px;
    padding: 6px;
    font-size: 18px;
    min-height: 56px;
  }
  &.rf-even {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
}
.rf-feel {
  --rf-c: var(--accent);
  display: flex;
  align-items: center;
  gap: 16px;
  width: 100%;
  min-height: 120px;
  padding: 14px 16px;
  border: 3px solid var(--rf-c);
  border-radius: 20px;
  background: color-mix(in srgb, var(--rf-c) 12%, var(--surface));
  color: var(--text);
  font: inherit;
  font-size: 18px;
  line-height: 1.35;
  text-align: left;
  cursor: pointer;
  .q-icon {
    color: var(--rf-c);
    font-size: 48px;
  }
  b {
    display: block;
    font-size: 30px;
    font-weight: 600;
  }
  &.f-facile {
    --rf-c: var(--d1);
  }
  &.f-dur {
    --rf-c: var(--d3);
  }
}
.rf-recap {
  display: flex;
  flex-direction: column;
  padding: 6px 14px;
  border-radius: 18px;
  background: var(--surface);
  list-style: none;
  font-size: 18px;
  li {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 48px;
    padding: 6px 0;
  }
  .q-icon {
    color: var(--d1);
  }
}
.rf-page .q-icon.rf-trophy {
  align-self: center;
  font-size: 48px;
}
.rf-wins {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
  gap: 8px;
  padding: 0;
  list-style: none;
  li {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 56px;
    padding: 6px 12px;
    border-radius: 999px;
    background: var(--surface-3);
    font-size: 18px;
    font-weight: 600;
    line-height: 1.2;
  }
}
.rf-gains {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 0;
  list-style: none;
  font-weight: 700;
  li {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 36px;
  }
  .q-icon {
    color: var(--accent);
  }
}
.rf-list {
  padding-left: 24px;
  li {
    margin-bottom: 8px;
  }
}
.rf-goal {
  display: block;
  color: var(--rf-soft);
  font-size: 18px;
}
.rf-source {
  display: flex;
  align-items: center;
  min-height: 56px;
  color: var(--accent);
  font-size: 18px;
}
/* Les légendes des dessins, lisibles (le composant sert aussi à la Mobilité, inchangée). */
.rf-page :deep(.rff-legend),
.rf-page :deep(.rff-title),
.rf-page :deep(figcaption) {
  font-size: 18px;
}
</style>
