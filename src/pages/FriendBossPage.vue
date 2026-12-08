<template>
  <component :is="embedded ? 'div' : 'q-page'" class="fb-page" :class="{ embedded }">
    <header class="fb-head">
      <button class="fb-back" aria-label="Retour" @click="backOr(router, '/friends')">‹</button>
      <h1 class="fb-title font-display">🐉 Boss entre amis</h1>
    </header>

    <div v-if="!loaded" class="fb-empty"><q-spinner color="primary" size="28px" /></div>

    <template v-else>
      <!-- 🎫 La réserve de jetons : ce qu'on peut encore lancer ou rejoindre. -->
      <div class="fb-tokens">
        <span class="fb-tok-n font-display">🎫 {{ tokens }}</span>
        <span class="fb-dim"
          >/ {{ BOSS_TOKENS.stockMax }} jetons · gagnés par le sport : 1 dès
          {{ BOSS_TOKENS.firstAt }} XP dans la journée, 2 dès {{ BOSS_TOKENS.secondAt }}. Lancer
          coûte le prix du cran ; rejoindre est gratuit.</span
        >
      </div>

      <!-- ── INVITATIONS : la seule chose urgente (24 h pour répondre) ───────────── -->
      <section v-for="b in invitations" :key="'inv-' + b.id" class="fb-card invite">
        <div class="fb-inv-t">
          <b>{{ ownerPseudo(b) }}</b> t’invite à abattre <b>{{ bossTitle(b) }}</b>
          <span v-if="!isMixedBoss(b)" class="fb-dim">· {{ b.exerciseName }}</span>
        </div>
        <div class="fb-inv-s">
          {{ bossTier(b.tier).emoji }} {{ bossTier(b.tier).label }} · {{ famEmoji(b) }} ta part :
          {{ bossShareUnits(b.family, b.tier) }}
          {{ unitLabelOf(b) }} sur 7 jours · réponds dans
          {{ fmtBossSpan(bossStartAt(b) - now) }}
        </div>
        <!-- 🎯 Un boss à choix : les exercices en pastilles, et ce que vaut chacun. -->
        <div v-if="isMixedBoss(b)" class="fb-chips" aria-label="Exercices du boss">
          <span v-for="e in bossExercises(b)" :key="e.id" class="fb-chip">
            {{ BOSS_FAMILY_LABEL[e.family].emoji }} {{ e.name }}
            <small>{{ eqLabel(e.family) }}</small>
          </span>
        </div>
        <div class="fb-inv-s">
          🎁 Coffre ×{{ tierRewardMult(bossTier(b.tier)).toFixed(1) }} + trophée<template
            v-if="bossTier(b.tier).tickets"
          >
            · 🎟️ {{ bossTier(b.tier).tickets }}</template
          >
          — si le boss tombe et que tu as fait la moitié de ta part
        </div>
        <div class="fb-inv-s">👥 {{ inviteGroup(b) }}</div>
        <div v-if="inviteBlock(b)" class="fb-inv-s warn">
          {{ bossErrorMessage(inviteBlock(b)!) }}
        </div>
        <div class="fb-acts">
          <button class="fb-btn" :disabled="busy || !!inviteBlock(b)" @click="doRespond(b, true)">
            Rejoindre · gratuit
          </button>
          <button class="fb-btn ghost" :disabled="busy" @click="doRespond(b, false)">
            Refuser
          </button>
        </div>
      </section>

      <!-- ── BOSS EN COURS ─────────────────────────────────────────────────────── -->
      <!-- Plusieurs boss à la fois depuis les jetons : un par exercice. On en regarde un. -->
      <div v-if="running.length > 1" class="fb-pick" role="tablist">
        <button
          v-for="b in running"
          :key="b.id"
          role="tab"
          class="fb-pick-b"
          :class="{ on: current?.id === b.id }"
          :aria-selected="current?.id === b.id"
          @click="selectedId = b.id"
        >
          {{ bossEmoji(b.id) }} {{ bossTitle(b) }}
          <span class="fb-dim">{{ bossTier(b.tier).emoji }}</span>
        </button>
      </div>
      <section v-if="current" class="fb-card boss">
        <div class="fb-boss-s">
          <template v-if="phase === 'recruiting'">
            ⏳ Démarre dans {{ fmtBossSpan(bossStartAt(current) - now) }} — {{ answered }}/{{
              invitedCount
            }}
            réponse{{ invitedCount > 1 ? 's' : '' }}
          </template>
          <template v-else-if="phase === 'defeated'">💀 Vaincu !</template>
          <template v-else>⚔️ Encore {{ fmtBossSpan(bossEndsAt(current) - now) }}</template>
          <span class="fb-dim">
            · {{ bossTier(current.tier).emoji }} {{ bossTier(current.tier).label }} · 1
            {{ unitSingular }} = {{ fmtBossPv(FRIEND_BOSS.damagePerUnit) }} dégâts</span
          >
        </div>
        <div
          v-if="isMixed && !(phase === 'active' && isMember)"
          class="fb-chips"
          aria-label="Exercices du boss"
        >
          <span v-for="e in hitExoList" :key="e.id" class="fb-chip">
            {{ BOSS_FAMILY_LABEL[e.family].emoji }} {{ e.name }}
          </span>
        </div>

        <FriendBossStage
          ref="stage"
          :boss-name="bossTitle(current)"
          :boss-emoji="bossEmoji(current.id)"
          :boss-art="friendBossArt(current.id)"
          :family-emoji="famEmoji(current)"
          :family-name="isMixed ? 'Mixte' : BOSS_FAMILY_LABEL[current.family].name"
          :family="current.family"
          :hp-total="current.hpTotal"
          :hp-left="hpLeft"
          :hold="busy"
          :channel="holdT.running.value ? holdT.tier.value : null"
          :allies="allies"
        />

        <!-- Frapper : ce que le serveur acceptera est annoncé AVANT l'envoi. -->
        <div v-if="phase === 'active' && isMember" class="fb-hit">
          <!-- 🎯 BOSS À CHOIX : à CHAQUE frappe on choisit librement l'exercice. Le champ, l'unité,
               le plafond et le chrono suivent celui qui est touché. Verrouillé pendant un chrono. -->
          <div
            v-if="isMixed"
            class="fb-pickex"
            role="radiogroup"
            aria-label="Exercice de la frappe"
          >
            <button
              v-for="e in hitExoList"
              :key="e.id"
              class="fb-pickex-b"
              :class="{ on: hitExo?.id === e.id }"
              role="radio"
              :aria-checked="hitExo?.id === e.id"
              :disabled="busy"
              :aria-disabled="holdT.running.value || undefined"
              :aria-describedby="holdT.running.value ? 'fb-lock-note' : undefined"
              @click="chooseHitExo(e.id)"
            >
              <span class="fb-pickex-n">{{ BOSS_FAMILY_LABEL[e.family].emoji }} {{ e.name }}</span>
              <span class="fb-pickex-v">{{ eqLabel(e.family) }}</span>
            </button>
          </div>
          <p v-if="isMixed && holdT.running.value" id="fb-lock-note" class="fb-hint">
            🔒 Exercice verrouillé pendant le chrono.
          </p>
          <!-- ⏱️ CHRONO (exo en secondes) : on tient, la scène encaisse en continu ; au-delà de 30 s
               chaque tranche de 15 s est majorée. « Terminer » ne fait que PRÉ-REMPLIR la saisie :
               c'est le flux habituel (« Frapper ») qui envoie. -->
          <div v-if="holdMode" class="fb-hold" :class="{ on: holdT.running.value }">
            <HoldAnnounceToggle :compact="holdT.running.value" />
            <template v-if="!holdT.running.value">
              <button class="fb-btn big wide fb-hold-go" :disabled="busy" @click="startHold">
                ⏱️ Démarrer le chrono
              </button>
              <p class="fb-hint">
                Tiens ta position : bonus dès {{ HOLD_BONUS.baseS }} s (×1,1), puis +0,1 toutes les
                {{ HOLD_BONUS.stepS }} s, jusqu’à ×{{ HOLD_BONUS.capMult }}. Ou saisis à la main.
              </p>
            </template>
            <template v-else>
              <div class="fb-hold-top">
                <div
                  class="fb-ring"
                  role="timer"
                  :aria-label="Math.floor(holdT.seconds.value) + ' secondes'"
                >
                  <svg viewBox="0 0 100 100" aria-hidden="true">
                    <circle class="fb-ring-bg" cx="50" cy="50" r="44" />
                    <circle
                      class="fb-ring-fg"
                      :class="{ bonus: holdT.tier.value > 0 }"
                      cx="50"
                      cy="50"
                      r="44"
                      pathLength="100"
                      :stroke-dasharray="Math.round(holdT.ring.value.fraction * 100) + ' 100'"
                    />
                  </svg>
                  <span class="fb-ring-t font-display"
                    >{{ Math.floor(holdT.seconds.value) }}<small>s</small></span
                  >
                </div>
                <div class="fb-hold-side">
                  <span
                    v-if="holdT.tier.value > 0"
                    :key="holdT.tier.value"
                    class="fb-bonus font-display"
                    :class="'t' + Math.min(holdT.tier.value, 10)"
                    role="status"
                    >×{{ fmtMult(holdT.mult.value) }} Bonus !</span
                  >
                  <span class="fb-next">
                    <template v-if="holdT.next.value"
                      >×{{ fmtMult(holdT.next.value.mult) }} dans
                      {{ Math.ceil(holdT.next.value.left) }} s</template
                    >
                    <template v-else>Maximum !</template>
                  </span>
                  <div class="fb-hold-dmg">
                    <div class="fb-dmg-l">
                      <span :key="Math.floor(holdT.seconds.value)" class="fb-dmg font-display">{{
                        fmtBossPv(dmgOfQty(holdT.effective.value))
                      }}</span>
                      <span class="fb-dmg-u">dégâts</span>
                    </div>
                    <small class="fb-dmg-s">{{ holdT.effective.value }} s comptées</small>
                  </div>
                </div>
              </div>
              <button class="fb-btn big wide fb-hold-go" @click="endHold">
                {{ holdT.seconds.value < HOLD_MIN_S ? '✖ Annuler' : '✔ Terminer' }}
              </button>
            </template>
          </div>
          <div v-if="!holdT.running.value" ref="hitRow" class="fb-hit-row">
            <button class="fb-step" aria-label="Moins" @click="step(-1)">−</button>
            <span class="fb-in">
              <input
                v-model.number="amount"
                class="fb-input font-display"
                :class="{ unit: hitUnit === 's' }"
                type="number"
                inputmode="numeric"
                min="1"
                :aria-label="'Nombre de ' + hitUnit"
              />
              <span v-if="hitUnit === 's'" class="fb-in-u" aria-hidden="true">s</span>
            </span>
            <button class="fb-step" aria-label="Plus" @click="step(1)">＋</button>
            <button
              class="fb-btn big"
              :class="{ glow }"
              :disabled="busy || split.accepted <= 0"
              @click="doHit"
            >
              Frapper<template v-if="heldNote">
                · {{ fmtBossPv(bossDamage(split.damage)) }} dégâts</template
              >
            </button>
          </div>
          <div v-if="heldNote && !holdT.running.value" class="fb-held">
            <span class="fb-held-pill"
              >⏱️ {{ heldNote.raw }} s tenues → <b>{{ heldNote.eq }} s</b> comptées</span
            >
            <span class="fb-hint">modifiable avant de frapper</span>
          </div>
          <div v-if="!holdT.running.value" class="fb-hint">
            <template v-if="split.accepted < amount">
              Seulement <b>{{ split.accepted }}</b> compteront (≤ {{ perHit }} par saisie).
            </template>
            <template v-else>
              ≤ {{ perHit }} {{ hitUnit }} par saisie · pas de plafond par jour
            </template>
            <template v-if="isMixed && split.accepted > 0">
              ·
              <span class="fb-conv"
                >{{ split.accepted }} {{ hitUnit }} →
                <b>{{ fmtEq(split.units) }} pompes équivalentes</b></span
              >
            </template>
          </div>
          <!-- 🤝 LA PART RÉSERVÉE, dite AVANT la frappe : sinon des reps qui n'entament pas le
               boss se liraient comme un bug. Et on dit ce qu'elles rapportent quand même. -->
          <div v-if="split.surplus > 0" class="fb-hint fb-surplus">
            🤝 <b>{{ fmtEq(split.surplus) }}</b> {{ isMixed ? 'pompes équiv.' : hitUnit }} en
            <b>surplus</b> :
            <template v-if="reserved > 0"
              >les derniers PV sont gardés pour {{ waitingNames }}, qui n’{{
                waitingCount > 1 ? 'ont' : 'a'
              }}
              pas encore fait sa demi-part (jusqu’au dernier jour).</template
            >
            <template v-else>le boss n’a plus assez de PV.</template>
            Elles comptent quand même : XP, et un coffre plus gros.
          </div>
        </div>
        <p v-else-if="phase === 'recruiting'" class="fb-hint">
          On frappe dès le démarrage : à la fin des 24 h, ou plus tôt si tout le monde a répondu.
        </p>

        <!-- Le groupe : chacun voit ce que les autres apportent (le regard des amis fait
             partie du garde-fou, la saisie étant déclarative). -->
        <div class="fb-sec-t">Le groupe</div>
        <div v-for="m in groupRows" :key="m.userId" class="fb-member" :class="m.status">
          <span class="fb-m-n">{{ m.pseudo }}{{ m.userId === uid ? ' (toi)' : '' }}</span>
          <template v-if="m.status === 'accepted'">
            <span class="fb-m-bar"
              ><span class="fb-m-fill" :style="{ width: sharePct(m.units) + '%' }" /><span
                class="fb-m-min"
            /></span>
            <span
              class="fb-m-u"
              :class="{ ok: metMinShare(current.family, m.units, current.tier) }"
              >{{ fmtEq(m.units) }}</span
            >
          </template>
          <span v-else class="fb-m-st">{{ m.status === 'invited' ? 'invité' : 'a refusé' }}</span>
        </div>
        <!-- 🎁 Les deux récompenses SÉPARÉES (v1.200.0) : ton coffre suit TES reps, le bonus
             tombe si le boss meurt. Dites ici, avant l'effort. -->
        <div class="fb-rewards">
          <div class="fb-rw" :class="{ on: myFraction > 0 && myFraction < 0.5 }">
            <b>1–{{ minShareUnits(current.family, current.tier) - 1 }}</b
            ><span>lot de consolation</span>
          </div>
          <div class="fb-rw" :class="{ on: myFraction >= 0.5 && myFraction < 1 }">
            <b>{{ minShareUnits(current.family, current.tier) }}</b
            ><span>demi-coffre · ½ 🎟️</span>
          </div>
          <div class="fb-rw" :class="{ on: myFraction >= 1 }">
            <b>{{ bossShareUnits(current.family, current.tier) }}</b
            ><span>coffre · 🎟️ · 🏆</span>
          </div>
        </div>
        <p class="fb-hint">
          Ton coffre suit <b>tes</b> {{ isMixed ? 'pompes équiv.' : unitLabelOf(current) }}, que le
          boss tombe ou non : il s’ouvre dès que ta part est faite, sinon à la fin du combat. S’il
          tombe, chacun de ceux qui ont fait leur demi-part reçoit en plus un
          <b>bonus de groupe</b> — plus gros s’il tombe tôt, et plus gros encore pour qui a fait
          plus que sa part et couvert un ami (jusqu’à +{{ pct(FRIEND_BOSS_CHEST.helpMax) }} d’un
          coffre).
        </p>
        <button
          v-if="chestOf(current) !== 'none'"
          class="fb-btn big wide fb-chest"
          :disabled="busy || !progress.ready.value"
          @click="doOpenRewards(current)"
        >
          🎁 Ta part est faite : ouvre ton coffre
        </button>
        <!-- Seul sur son boss : on peut le retirer (même règle que `fboss_cancel`). -->
        <button v-if="!cancelBlock" class="fb-btn ghost wide" :disabled="busy" @click="askCancel">
          ✖ Annuler ce boss
        </button>

        <!-- ⚠️ UN TABLEAU PARTICIPANTS × 7 JOURS (demande de l'utilisateur) : la liste des
             frappes disait QUAND on avait frappé, jamais qui porte le groupe ni qui décroche.
             Les jours sont les tranches de 24 h du combat (`bossHitGrid`).
             ⚠️ Le CADRE ressort de la page, le CONTENU reste sobre (demandé) : des chiffres,
             peu de couleur, le moins de place possible. -->
        <div v-if="hitGrid && hitGrid.rows.length" class="fb-grid-box">
          <div class="fb-grid-t">
            📅 Frappes <span class="fb-dim">· {{ unitLabelOf(current) }} par jour</span>
          </div>
          <table class="fb-grid">
            <thead>
              <tr>
                <th class="fb-g-name" scope="col"></th>
                <th
                  v-for="d in hitGrid.days"
                  :key="d.index"
                  scope="col"
                  :class="['fb-g-day', d.state]"
                  :aria-current="d.state === 'today' ? 'date' : undefined"
                >
                  J{{ d.index + 1 }}
                </th>
                <th class="fb-g-tot" scope="col">Σ</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in hitGrid.rows" :key="r.userId" :class="{ me: r.userId === uid }">
                <th class="fb-g-name" scope="row" :title="r.pseudo">{{ shortName(r.pseudo) }}</th>
                <td
                  v-for="d in hitGrid.days"
                  :key="d.index"
                  :class="[
                    'fb-g-day',
                    d.state,
                    { zero: !r.cells[d.index], surplus: r.surplus[d.index] },
                  ]"
                  :title="r.surplus[d.index] ? 'Une partie en surplus 🤝' : undefined"
                >
                  {{ cellText(r.cells[d.index] ?? 0, d.state) }}
                </td>
                <td class="fb-g-tot">{{ fmtEq(r.total) }}</td>
              </tr>
            </tbody>
            <tfoot v-if="hitGrid.rows.length > 1">
              <tr>
                <!-- Plus de total par jour (demandé) : seul le total du groupe reste, sous Σ. -->
                <th class="fb-g-name" scope="row" :colspan="hitGrid.days.length + 1">Groupe</th>
                <td class="fb-g-tot">{{ fmtEq(hitGrid.total) }}</td>
              </tr>
            </tfoot>
          </table>
          <p v-if="hitGrid.rows.some((r) => r.surplus.some(Boolean))" class="fb-grid-note">
            Souligné : une partie des reps est partie en surplus 🤝 (elles comptent quand même).
          </p>
        </div>

        <!-- 🎯 L'historique d'un boss à choix : qui a frappé avec QUEL exercice (la grille ne dit
             que des totaux par jour). -->
        <div v-if="isMixed && lastHits.length" class="fb-grid-box">
          <div class="fb-grid-t">⚔️ Dernières frappes</div>
          <ul class="fb-hist">
            <li v-for="h in lastHits" :key="h.id">
              <b>{{ h.pseudo }}</b> · {{ h.exName }} · {{ h.qty }} {{ h.unit }}
              <span class="fb-dim"
                >= <b class="fb-eq">{{ fmtEq(h.eq) }} éq.</b
                ><template v-if="h.surplus > 0"> · 🤝 {{ fmtEq(h.surplus) }} en surplus</template> ·
                {{ h.ago }}</span
              >
            </li>
          </ul>
        </div>
      </section>

      <!-- ── LANCER UN BOSS ────────────────────────────────────────────────────── -->
      <!-- ⚠️ Pendant le délai de relance, on ne propose RIEN à lancer : seul le message orange
           dit quand on pourra (demandé). Le formulaire d'un boss qu'on ne peut pas lancer
           se lisait comme une action disponible. -->
      <button
        v-if="current && !launchOpen && !launchWait"
        class="fb-btn ghost big wide fb-more"
        @click="launchOpen = true"
      >
        ＋ Lancer un autre boss
      </button>
      <section v-if="!current || launchOpen || launchWait" class="fb-card">
        <div class="fb-sec-t first">Lancer un boss</div>
        <p v-if="launchWait" class="fb-hint warn">
          Tu pourras lancer un nouveau boss dans {{ fmtBossSpan(launchWait - now) }} (48 h après la
          fin du dernier que tu as lancé). En attendant, tu peux rejoindre celui d’un ami.
        </p>
        <!-- Lancer exige l'Autel des boss (le serveur le vérifie aussi, migr. 0071) ;
             rejoindre l'invitation d'un ami, non. -->
        <template v-else-if="!hasAltar">
          <p class="fb-hint">
            🔮 Pour lancer un boss, construis d’abord l’<b>Autel des boss</b> dans ta base. Tu peux
            déjà rejoindre le boss d’un ami quand il t’invite.
          </p>
          <button class="fb-btn big wide" @click="router.push('/aventure?tab=base')">
            Aller à ma base
          </button>
        </template>
        <template v-else>
          <p class="fb-hint">
            Choisis un exercice au poids du corps — ou <b>de 2 à {{ FRIEND_BOSS.maxExercises }}</b>
            pour un boss à choix : à chaque frappe, chacun prend celui qu’il veut (une rep de tirage
            vaut 2 pompes, une rep de jambes 0,75, une seconde de gainage 0,2). Invite jusqu’à
            {{ FRIEND_BOSS.maxInvites }} amis. Chaque participant ajoute sa part de PV ; une pompe =
            {{ fmtBossPv(FRIEND_BOSS.damagePerUnit) }} dégâts. 7 jours pour l’abattre.
          </p>
          <!-- 🎯 Les exercices choisis, en pastilles (toucher pour retirer). -->
          <div v-if="pickedList.length" class="fb-chips" aria-label="Exercices choisis">
            <button
              v-for="e in pickedList"
              :key="e.id"
              class="fb-chip rm"
              :aria-label="'Retirer ' + e.name"
              @click="toggleExo(e)"
            >
              {{ BOSS_FAMILY_LABEL[e.family].emoji }} {{ e.name }} <span aria-hidden="true">✕</span>
            </button>
            <span class="fb-dim fb-chip-n"
              >{{ pickedList.length }}/{{ FRIEND_BOSS.maxExercises }} ·
              {{ FRIEND_BOSS.minExercises }} minimum<template v-if="pickedList.length === 1">
                (1 seul = boss simple)</template
              ></span
            >
          </div>
          <input
            v-model="exoQuery"
            class="fb-search"
            type="search"
            placeholder="Chercher un exercice…"
            autocomplete="off"
          />
          <div class="fb-exos">
            <button
              v-for="e in exoChoices"
              :key="e.id"
              class="fb-exo"
              :class="{ on: isPicked(e.id) }"
              :aria-pressed="isPicked(e.id)"
              :disabled="
                takenExo.has(e.id) ||
                (!isPicked(e.id) && pickedList.length >= FRIEND_BOSS.maxExercises)
              "
              @click="toggleExo(e)"
            >
              <span class="fb-exo-n">
                <span v-if="isPicked(e.id)" class="fb-exo-ck" aria-hidden="true">✓</span>
                <span v-else-if="takenExo.has(e.id)" aria-hidden="true">🔒</span>
                {{ BOSS_FAMILY_LABEL[e.family].emoji }} {{ e.name }}
              </span>
              <span class="fb-exo-m">{{
                takenExo.has(e.id)
                  ? 'déjà un boss en cours'
                  : pickedList.length > 1 || (pickedList.length === 1 && !isPicked(e.id))
                    ? eqLabel(e.family)
                    : `${bossShareUnits(e.family, pickedTier)} ${bossUnitLabel(e.family)}/pers.`
              }}</span>
            </button>
          </div>
          <!-- Pourquoi « pompes équivalentes » : un seul boss, des exercices qui ne se valent pas. -->
          <p class="fb-hint">
            Chaque exercice est converti en <b>pompes équivalentes</b> pour que tout le monde frappe
            le même boss. Un seul exercice = boss simple ; de {{ FRIEND_BOSS.minExercises }} à
            {{ FRIEND_BOSS.maxExercises }} = boss à choix.
          </p>

          <!-- Le cran fixe le VOLUME par personne, et la récompense monte plus vite que lui :
               chaque tuile annonce donc les deux, pour que le choix se fasse en connaissance
               de cause plutôt qu'au nom. -->
          <div class="fb-sec-t">Difficulté</div>
          <div class="fb-tiers">
            <button
              v-for="t in BOSS_TIERS"
              :key="t.id"
              class="fb-tier"
              :class="{ on: pickedTier === t.id }"
              @click="pickedTier = t.id"
            >
              <span class="fb-tier-e">{{ t.emoji }}</span>
              <span class="fb-tier-n">{{ t.label }}</span>
              <span class="fb-tier-v">{{
                launchFamily ? `${bossShareUnits(launchFamily, t.id)} ${launchUnit}` : `×${t.mult}`
              }}</span>
              <span class="fb-tier-r">🎁 ×{{ tierRewardMult(t).toFixed(1) }}</span>
              <span class="fb-tier-r">{{ t.tickets ? `🎟️ ${t.tickets}` : '🎟️ —' }}</span>
              <span class="fb-tier-r" :class="{ short: t.tokens > tokens }"
                >coûte {{ t.tokens }} 🎫</span
              >
            </button>
          </div>
          <p class="fb-hint">
            La difficulté fixe le nombre de
            {{ pickedExo ? launchUnit : 'reps' }} <b>par personne</b>. La récompense monte
            <b>plus vite</b> que l’effort : un boss dur paie mieux que plusieurs faciles, en or, en
            pierres et en chances sur le trophée. Chaque cran au-dessus de l’Échauffement donne
            aussi des <b>🎟️ tickets d’invocation</b>.
          </p>

          <div class="fb-sec-t">Inviter ({{ invitees.size }}/{{ FRIEND_BOSS.maxInvites }})</div>
          <p v-if="!friends.accepted.length" class="fb-hint">
            Pas encore d’ami — tu peux combattre seul, ou ajouter des amis depuis la page Amis.
          </p>
          <label v-for="f in friends.accepted" :key="f.userId" class="fb-friend">
            <input
              type="checkbox"
              :checked="invitees.has(f.userId)"
              :disabled="!invitees.has(f.userId) && invitees.size >= FRIEND_BOSS.maxInvites"
              @change="toggleInvite(f.userId)"
            />
            <span>{{ f.pseudo }}</span>
          </label>

          <p v-if="declareBlock && declareBlock !== 'cooldown'" class="fb-hint warn">
            {{ bossErrorMessage(declareBlock) }}
          </p>
          <button
            class="fb-btn big wide"
            :disabled="!pickedExo || busy || !!declareBlock"
            @click="doDeclare"
          >
            <template v-if="pickedExo && launchFamily">
              Lancer · {{ bossTokenCost(pickedTier) }} 🎫 ·
              {{ fmtBossPv(bossHpTotal(launchFamily, 1, pickedTier)) }} PV
              {{
                invitees.size
                  ? `(+${fmtBossPv(bossHpTotal(launchFamily, 1, pickedTier))} par ami qui rejoint)`
                  : ''
              }}
            </template>
            <template v-else>Choisis un exercice</template>
          </button>
        </template>
      </section>

      <!-- ── RÉSULTAT d'un boss qu'on vient d'abattre (après son animation de mort) ── -->
      <q-dialog
        :model-value="!!victory"
        persistent
        @update:model-value="(v) => !v && closeVictory()"
      >
        <div v-if="victory" class="fb-victory">
          <div class="fb-v-emo">🏆</div>
          <div class="fb-v-title font-display">{{ bossTitle(victory) }} est tombé !</div>
          <div class="fb-v-sub">
            {{ victory.exerciseName }} · {{ bossTier(victory.tier).emoji }}
            {{ bossTier(victory.tier).label }}
          </div>
          <div class="fb-v-line">
            Tu as apporté <b>{{ fmtEq(store.myMembership(victory.id)?.units ?? 0) }}</b>
            {{ unitLabelOf(victory) }}
          </div>
          <div v-if="victoryLoot" class="fb-v-loot">
            <div class="fb-v-loot-t">Ton butin</div>
            <template v-if="victoryLoot.chest">
              <div>
                🎁 {{ chestTitle(victoryLoot.chest.share) }} ({{ pct(victoryLoot.chest.share) }}) :
                🪙 +{{ victoryLoot.chest.gold }} · 🔮 +{{ victoryLoot.chest.stones
                }}<template v-if="victoryLoot.chest.tickets">
                  · 🎟️ +{{ victoryLoot.chest.tickets }}</template
                >
              </div>
              <div v-if="victoryLoot.chest.trophy">
                🏆 {{ victoryLoot.chest.trophy.name }} ·
                {{ gradeLabel(victoryLoot.chest.trophy) }}
              </div>
            </template>
            <div v-if="victoryLoot.bonus">
              🤝 Bonus de groupe : 🪙 +{{ victoryLoot.bonus.gold }} · 🔮 +{{
                victoryLoot.bonus.stones
              }}
            </div>
            <div v-if="victoryLoot.bonus && victoryLoot.bonus.help > 0" class="fb-dim">
              Dont l’entraide : {{ fmtParts(victoryLoot.bonus.help) }} au-delà de ta part
            </div>
          </div>
          <template v-else-if="hasReward(victory)">
            <div class="fb-v-line fb-dim">{{ rewardLine(victory) }}</div>
            <button
              class="fb-btn big fb-chest"
              :disabled="busy || !progress.ready.value"
              @click="openVictoryChest"
            >
              🎁 Ouvrir
            </button>
          </template>
          <div v-else class="fb-v-line fb-dim">
            Rien à ouvrir de plus : ton coffre est déjà ouvert, et le bonus de groupe demande au
            moins la moitié de ta part.
          </div>
          <button class="fb-btn fb-v-close" :disabled="busy" @click="closeVictory">Fermer</button>
        </div>
      </q-dialog>

      <!-- ── BOSS PASSÉS ───────────────────────────────────────────────────────── -->
      <section v-if="past.length" class="fb-sec">
        <div class="fb-sec-t">Boss passés</div>
        <div v-for="b in past" :key="b.id" class="fb-past">
          <span class="fb-emo fb-emo-past">{{ b.defeatedAt ? '🏆' : '💨' }}</span>
          <span class="fb-past-main">
            <b>{{ bossTitle(b) }}</b>
            <span class="fb-dim">
              {{ b.exerciseName }} · {{ bossTier(b.tier).emoji }} {{ bossTier(b.tier).label }} ·
              {{ b.defeatedAt ? 'abattu' : 'a survécu' }} · tu as apporté
              {{ fmtEq(store.myMembership(b.id)?.units ?? 0) }} {{ unitLabelOf(b) }}
            </span>
          </span>
          <button
            v-if="hasReward(b)"
            class="fb-btn fb-chest"
            :disabled="busy || !progress.ready.value"
            :title="rewardLine(b)"
            @click="doOpenRewards(b)"
          >
            🎁 {{ chestOf(b) === 'recover' || bonusOf(b) === 'recover' ? 'Récupérer' : 'Ouvrir' }}
          </button>
        </div>
      </section>
    </template>
  </component>
</template>

<script setup lang="ts">
import HoldAnnounceToggle from '@/components/HoldAnnounceToggle.vue';
import { ref, computed, nextTick, onMounted, onUnmounted, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useQuasar } from 'quasar';
import { backOr } from '@/lib/nav';
import { useAuthStore } from '@/stores/auth';
import { useFriendsStore } from '@/stores/friends';
import { useFriendBossStore, FriendBossError } from '@/stores/friendBoss';
import { useLibraryStore, type ExerciseRow } from '@/stores/library';
import { useCharacterStore } from '@/stores/character';
import { useProgress } from '@/composables/useProgress';
import { useBossTokenAccrual } from '@/composables/useBossTokenAccrual';
import { fxRarity, gradeLabel } from '@/lib/items';
import { bossAltarBuilt } from '@/lib/buildings';
import { computeCharacter } from '@/lib/character';
import { heroLook, type HeroLook } from '@/lib/heroLook';
import { useBossHold } from '@/composables/useBossHold';
import FriendBossStage, { type StageAlly } from '@/components/FriendBossStage.vue';
import { useGameFx } from '@/composables/useGameFx';
import { repWeightFromExercise } from '@/lib/challenges';
import {
  FRIEND_BOSS,
  HOLD_BONUS,
  holdEffectiveSeconds,
  isHoldBoss,
  BOSS_FAMILY_LABEL,
  BOSS_TIERS,
  BOSS_TIER_DEFAULT,
  BOSS_TOKENS,
  bossErrorMessage,
  bossJoinBlocker,
  bossLaunchBlocker,
  bossCancelBlocker,
  bossCancelRefund,
  nextDeclareAt,
  bossTokenCost,
  bossShareUnits,
  bossTier,
  type BossTier,
  splitHit,
  splitHitMixed,
  bossUnitsLeftExact,
  isMixedBoss,
  bossExercises,
  bossExerciseIds,
  hitExercise,
  hitQty,
  eqPerUnit,
  bossReservedUnits,
  hitDamageUnits,
  minShareUnits,
  FRIEND_BOSS_CHEST,
  bossEndsAt,
  bossEmoji,
  bossTitle,
  bossFamily,
  bossDamage,
  strikesToReplay,
  bossHpTotal,
  bossPhase,
  bossStartAt,
  bossUnitLabel,
  bossHitGrid,
  bossUnitsLeft,
  chestState,
  bonusState,
  personalShare,
  fmtBossPv,
  fmtBossSpan,
  friendBossChest,
  friendBossBonus,
  type FriendBossBonus,
  type FriendBossChest,
  isBossExercise,
  metMinShare,
  type BossFamily,
  type FriendBoss,
} from '@/lib/friendBoss';
import { useAnimationPrefs } from '@/composables/useAnimationPrefs';
import { friendBossArt } from '@/data/friendBossArt';

defineProps<{ embedded?: boolean }>();

const router = useRouter();
const $q = useQuasar();
const auth = useAuthStore();
const friends = useFriendsStore();
const store = useFriendBossStore();
const library = useLibraryStore();
const gameFx = useGameFx();
const char = useCharacterStore();
const progress = useProgress();
useBossTokenAccrual(); // 🎫 jetons de boss gagnés par le sport

const uid = computed(() => auth.user?.id ?? '');
const now = ref(Date.now());
let timer: ReturnType<typeof setInterval> | null = null;
const loaded = ref(false);
const busy = ref(false);
const exos = ref<ExerciseRow[]>([]);

onMounted(async () => {
  timer = setInterval(() => (now.value = Date.now()), 30_000);
  try {
    await Promise.all([
      store.fetchMine(),
      char.row ? Promise.resolve() : char.fetchMine(),
      uid.value && !friends.loaded ? friends.fetchMine(uid.value) : Promise.resolve(),
      library.fetchAll().then((rows) => (exos.value = rows)),
    ]);
  } catch {
    $q.notify({ type: 'negative', message: 'Chargement impossible pour le moment.' });
  } finally {
    loaded.value = true;
  }
});
onUnmounted(() => {
  if (timer) clearInterval(timer);
});

/** Mes boss en cours (un par exercice) ; on en regarde un à la fois. */
const running = computed(() => store.inProgress(now.value));
const selectedId = ref<string | null>(null);
/** Le boss qu'on vient d'abattre reste à l'écran le temps de sa mort et du résultat : sans
 *  ça, le rechargement après la frappe fatale le sort des « en cours » et la scène se démonte
 *  au milieu de l'animation. */
const pinnedId = ref<string | null>(null);
const current = computed(
  () =>
    (pinnedId.value ? store.bosses.find((b) => b.id === pinnedId.value) : undefined) ??
    running.value.find((b) => b.id === selectedId.value) ??
    running.value[0] ??
    null,
);
const tokens = computed(() => char.row?.boss_tokens ?? 0);
/** Même règle que `fboss_respond` : gratuit, un seul boss par exercice. */
const inviteBlock = (b: FriendBoss) =>
  bossJoinBlocker({ exerciseIds: bossExerciseIds(b), mine: running.value }, now.value);
/** Le délai de 48 h du lanceur (migr. 0087) : il vaut avant même d'avoir choisi un exo. */
const owned = computed(() => store.bosses.filter((b) => b.ownerId === uid.value));
const nextAt = computed(() => nextDeclareAt(owned.value));
const launchWait = computed(() => (nextAt.value && nextAt.value > now.value ? nextAt.value : null));
/** Un boss en cours occupe TOUS ses exercices (même règle que `fboss_ids_busy`, migr. 0118). */
const takenExo = computed(() => new Set(running.value.flatMap((b) => bossExerciseIds(b))));
const launchOpen = ref(false);
const invitations = computed(() => store.invitations(now.value));
const phase = computed(() => (current.value ? bossPhase(current.value, now.value) : null));
const isMember = computed(
  () => !!current.value && store.myMembership(current.value.id)?.status === 'accepted',
);
const bossMembers = computed(() =>
  current.value ? store.members.filter((m) => m.bossId === current.value!.id) : [],
);
const invitedCount = computed(
  () => bossMembers.value.filter((m) => m.userId !== current.value?.ownerId).length,
);
const answered = computed(
  () =>
    bossMembers.value.filter((m) => m.userId !== current.value?.ownerId && m.status !== 'invited')
      .length,
);
/** Acceptés d'abord (du plus gros apport au plus petit), puis invités, puis refus. */
const groupRows = computed(() => {
  const rank = { accepted: 0, invited: 1, declined: 2 } as const;
  return [...bossMembers.value].sort(
    (a, b) => rank[a.status] - rank[b.status] || b.units - a.units,
  );
});
const hpLeft = computed(() =>
  current.value ? Math.max(0, current.value.hpTotal - current.value.damage) : 0,
);
// ── Scène : le boss, le groupe, et chaque frappe animée ──
const stage = ref<InstanceType<typeof FriendBossStage> | null>(null);
const allies = computed<StageAlly[]>(() =>
  groupRows.value
    .filter((m) => m.status === 'accepted')
    .map((m) => ({
      userId: m.userId,
      pseudo: m.pseudo,
      // Mon héros : tel qu'il est maintenant (sans attendre l'aller-retour serveur).
      look: m.userId === uid.value ? (myLook.value ?? m.look ?? null) : (m.look ?? null),
      units: Math.round(m.units),
      me: m.userId === uid.value,
    })),
);
const myLook = computed<HeroLook | null>(() => {
  if (!char.row || !progress.ready.value) return null;
  const c = computeCharacter(
    progress.powerXp.value,
    progress.enduranceXp.value,
    progress.agilityXp.value,
    0,
    0,
  );
  return heroLook(char.row.equipped, c.profile, char.row.voie);
});
/** Dépose mon apparence pour que les amis me voient (silencieux : c'est de la déco). */
function syncLook() {
  if (myLook.value) store.setLook(myLook.value, Date.now()).catch(() => undefined);
}
watch([loaded, myLook], () => loaded.value && syncLook(), { immediate: true });

const anim = useAnimationPrefs();
/** Rejoue une fois, à l'ouverture, les frappes des amis depuis ma dernière visite. */
const SEEN_KEY = (id: string) => `muscu:fboss:seen:${id}`;
let replayedFor: string | null = null;
watch(
  [loaded, current],
  async () => {
    const b = current.value;
    if (!loaded.value || !b || replayedFor === b.id) return;
    replayedFor = b.id;
    let since = Number.POSITIVE_INFINITY; // 1re visite : rien à rejouer
    try {
      const raw = localStorage.getItem(SEEN_KEY(b.id));
      if (raw) since = Number(raw) || since;
      localStorage.setItem(SEEN_KEY(b.id), String(Date.now()));
    } catch {
      /* stockage indisponible : pas de rejeu */
    }
    const { strikes, startHp } = strikesToReplay(b, store.hits, uid.value, since);
    if (!strikes.length || !anim.on.fboss) return; // 🎬 interrupteur de la page Base
    await nextTick();
    await stage.value?.play(strikes, startHp);
  },
  { immediate: true },
);
const unitSingular = computed(() => {
  if (isMixed.value) return 'éq. pompe';
  return current.value?.family === 'core' ? 'seconde' : 'rep';
});

// ── 🎯 Boss à plusieurs exercices : l'exercice de CHAQUE frappe ──
const isMixed = computed(() => !!current.value && isMixedBoss(current.value));
const hitExoList = computed(() => (current.value ? bossExercises(current.value) : []));
/** L'exercice choisi pour la prochaine frappe (le premier tant qu'on n'en a pas touché un). */
const hitExoId = ref<string | null>(null);
const hitExo = computed(
  () => hitExoList.value.find((e) => e.id === hitExoId.value) ?? hitExoList.value[0] ?? null,
);
watch(
  () => current.value?.id,
  () => (hitExoId.value = null),
);
/** Famille RÉELLE de l'exo qu'on va frapper : l'unité, le chrono et le plafond la suivent. */
const hitFamily = computed<BossFamily>(
  () => hitExo.value?.family ?? current.value?.family ?? 'push',
);
const hitUnit = computed(() => bossUnitLabel(hitFamily.value));
function chooseHitExo(id: string) {
  if (hitExoId.value === id || holdT.running.value) return;
  hitExoId.value = id;
  heldNote.value = null;
  const fam = hitExoList.value.find((e) => e.id === id)?.family;
  amount.value = fam === 'core' ? 30 : 20;
}
const famEmoji = (b: FriendBoss) => (isMixedBoss(b) ? '🎯' : BOSS_FAMILY_LABEL[b.family].emoji);
/** Unité de la part d'un boss : l'équivalent poussée pour un boss à choix. */
const unitLabelOf = (b: FriendBoss) => (isMixedBoss(b) ? 'pompes équiv.' : bossUnitLabel(b.family));
/** Ce que vaut une unité d'un exo en équivalent poussée : « 1 rep = 2 éq. ». */
const eqLabel = (family: BossFamily) =>
  `1 ${family === 'core' ? 's' : 'rep'} = ${fmtEq(eqPerUnit(family))} pompe${eqPerUnit(family) >= 2 ? 's' : ''}`;
/** Un nombre d'éq. pompes (fractionnaire sur un boss à choix) : 12,75 → « 12,75 », 0,75 → « 0,75 ». */
const fmtEq = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
/** « à l'instant » / « il y a 3 h » (jamais « il y a 0 min »). */
const agoText = (msAgo: number) =>
  msAgo < 60_000 ? 'à l’instant' : `il y a ${fmtBossSpan(msAgo)}`;
/** Pseudo abrégé du tableau par jour : au plus 8 signes, jamais coupé au hasard. */
const shortName = (p: string) => (p.length > 8 ? `${p.slice(0, 7)}…` : p);
const cellText = (n: number, state: string) => (n ? fmtEq(n) : state === 'future' ? '' : '·');
/** Dégâts d'une quantité de l'exo choisi (le chrono les annonce avant l'envoi). */
const dmgOfQty = (qty: number) =>
  bossDamage(isMixed.value ? qty * eqPerUnit(hitFamily.value) : qty);
/** Les dernières frappes du boss à choix, avec l'exercice de chacune. */
const lastHits = computed(() => {
  const b = current.value;
  if (!b || !isMixedBoss(b)) return [];
  return store.hits
    .filter((h) => h.bossId === b.id)
    .sort((x, y) => y.createdAt - x.createdAt)
    .slice(0, 8)
    .map((h) => {
      const ex = hitExercise(b, h);
      return {
        id: h.id,
        pseudo: pseudoOf(h.userId),
        exName: ex.name,
        qty: hitQty(h),
        unit: bossUnitLabel(ex.family),
        eq: h.units,
        surplus: h.surplus ?? 0,
        ago: agoText(now.value - h.createdAt),
      };
    });
});
/** Le tableau participants × jours du combat (une seule règle : `bossHitGrid`). */
const hitGrid = computed(() =>
  current.value ? bossHitGrid(current.value, store.members, store.hits, now.value) : null,
);
const pseudoOf = (userId: string) =>
  store.members.find((m) => m.userId === userId)?.pseudo ?? 'Un ami';
const ownerPseudo = (b: FriendBoss) => pseudoOf(b.ownerId);
/** Le groupe d'une invitation : le lanceur, qui a déjà rejoint, qui est encore invité.
 *  Savoir avec qui on se bat fait partie de la décision (tous les membres du boss sont
 *  lisibles par un invité : RLS « membres du boss »). */
const inviteGroup = (b: FriendBoss) => {
  const others = store.members.filter(
    (m) => m.bossId === b.id && m.userId !== b.ownerId && m.userId !== uid.value,
  );
  const joined = others.filter((m) => m.status === 'accepted').map((m) => m.pseudo);
  const waiting = others.filter((m) => m.status === 'invited').map((m) => m.pseudo);
  const parts = [`${ownerPseudo(b)} (lanceur)`];
  if (joined.length) parts.push(`${joined.join(', ')} ${joined.length > 1 ? 'ont' : 'a'} rejoint`);
  if (waiting.length)
    parts.push(`aussi invité${waiting.length > 1 ? 's' : ''} : ${waiting.join(', ')}`);
  return parts.join(' · ');
};
const sharePct = (units: number) =>
  current.value
    ? Math.min(100, (units / bossShareUnits(current.value.family, current.value.tier)) * 100)
    : 0;

// ── Frapper ──
const amount = ref(20);
const perHit = computed(() => {
  const b = current.value;
  if (!b) return 0;
  // 🎯 Boss à choix : le plafond d'une saisie (2,5 parts d'équivalent poussée) ramené à
  // l'exercice choisi — pompes 150, tractions 75, jambes 200, gainage 750 s au cran Sérieux.
  if (isMixed.value) return splitHitMixed(hitFamily.value, Infinity, 0, 0, b.tier).accepted;
  return Math.floor(bossShareUnits(b.family, b.tier) * FRIEND_BOSS.hitMaxShare);
});
/** 🤝 Les reps gardées pour les amis qui n'ont pas encore fait leur demi-part — la règle
 *  exacte de `fboss_hit` (`bossReservedUnits`). */
const reserved = computed(() =>
  current.value ? bossReservedUnits(current.value, store.members, uid.value, now.value) : 0,
);
/** Qui attend encore sa demi-part (nommé, pour que la réserve se comprenne). */
const waiting = computed(() => {
  const b = current.value;
  if (!b) return [];
  const half = minShareUnits(b.family, b.tier);
  return store.members.filter(
    (m) => m.bossId === b.id && m.status === 'accepted' && m.userId !== uid.value && m.units < half,
  );
});
const waitingCount = computed(() => waiting.value.length);
const waitingNames = computed(() => waiting.value.map((m) => m.pseudo).join(', '));
/** Ce que le serveur retiendra, et ce qui en fera des dégâts : la même règle que `fboss_hit`. */
const split = computed(() => {
  const b = current.value;
  if (!b) return { accepted: 0, damage: 0, surplus: 0, units: 0 };
  // 🎯 Boss à choix : la règle de `fboss_hit_exo`, en points entiers (l'exo choisi pèse 20 · 15 ·
  // 40 · 4 points l'unité).
  if (isMixed.value)
    return splitHitMixed(
      hitFamily.value,
      amount.value || 0,
      bossUnitsLeftExact(b),
      reserved.value,
      b.tier,
    );
  const s = splitHit(b.family, amount.value || 0, bossUnitsLeft(b), reserved.value, b.tier);
  return { ...s, units: s.accepted };
});
const pct = (x: number) => `${Math.round(x * 100)} %`;
const fmtParts = (x: number) =>
  `${x.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} part${x >= 2 ? 's' : ''}`;
function step(d: number) {
  heldNote.value = null;
  amount.value = Math.max(1, Math.floor((amount.value || 0) + d));
}

// ── ⏱️ Chrono d'une tenue (exo en secondes uniquement ; les reps restent à la main) ──
const holdT = useBossHold();
const holdMode = computed(() => {
  const b = current.value;
  // 🎯 Le chrono suit l'exercice CHOISI (un boss à choix peut mêler gainage et reps).
  const exId = hitExo.value?.id ?? b?.exerciseId;
  return !!b && isHoldBoss(hitFamily.value, exos.value.find((e) => e.id === exId)?.unit);
});
const heldNote = ref<{ raw: number; eq: number } | null>(null);
const fmtMult = (m: number) => m.toLocaleString('fr-FR', { minimumFractionDigits: 1 });
function startHold() {
  heldNote.value = null;
  holdT.start();
}
/** Une tenue plus courte ne se saisit pas : « Terminer » l'annule (un toucher raté). */
const HOLD_MIN_S = 3;
/** Un « Terminer » arrivé juste après « Démarrer » est un double toucher : on l'ignore. */
const HOLD_TAP_GUARD_MS = 600;
const hitRow = ref<HTMLElement | null>(null);
const glow = ref(false);
function endHold() {
  if (Date.now() - holdT.startedAt.value < HOLD_TAP_GUARD_MS) return;
  const s = holdT.stop();
  if (s < HOLD_MIN_S) {
    heldNote.value = null;
    $q.notify({ type: 'info', message: 'Tenue trop courte : chrono annulé, rien n’est saisi.' });
    return;
  }
  const eq = holdEffectiveSeconds(s);
  amount.value = Math.max(1, eq);
  heldNote.value = { raw: Math.round(s), eq };
  // On amène la saisie sous les yeux et on allume « Frapper » une fois : c'est lui qui envoie.
  void nextTick(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    hitRow.value?.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    glow.value = true;
    setTimeout(() => (glow.value = false), 1800);
  });
}
// Un chrono ne survit pas à un changement de boss ni à la fin du combat.
watch([() => current.value?.id, phase], () => {
  if (holdT.running.value) {
    holdT.stop();
    $q.notify({
      type: 'warning',
      message: 'Chrono arrêté : ce boss n’est plus en cours. Rien n’a été envoyé.',
    });
  }
  heldNote.value = null;
});
async function doHit() {
  const b = current.value;
  if (!b || busy.value) return;
  const before = hpLeft.value;
  busy.value = true;
  pinnedId.value = b.id;
  let res: { accepted: number; damage: number; surplus: number; defeated: boolean };
  try {
    res = await store.hit(b.id, amount.value, isMixed.value ? hitExo.value?.id : null);
    heldNote.value = null;
  } catch (e) {
    busy.value = false;
    pinnedId.value = null;
    notifyError(e);
    return;
  }
  // La barre attend (hold) : c'est l'animation qui retire les PV, à l'impact.
  const damage = bossDamage(res.damage);
  if (damage > 0)
    await stage.value?.play([{ id: `me-${Date.now()}`, userId: uid.value, damage }], before);
  busy.value = false;
  if (res.surplus > 0)
    $q.notify({
      type: 'info',
      message: `🤝 ${fmtEq(res.surplus)} en surplus — ils comptent pour ton XP et ton coffre.`,
    });
  try {
    localStorage.setItem(SEEN_KEY(b.id), String(Date.now()));
  } catch {
    /* rien */
  }
  if (!res.defeated) {
    pinnedId.value = null;
    return;
  }
  // Fin du combat : on regarde les frappes, PUIS la mort, PUIS le résultat.
  busy.value = true;
  await stage.value?.die();
  busy.value = false;
  victoryLoot.value = null;
  victory.value = store.bosses.find((x) => x.id === b.id) ?? b;
}

// ── Résultat d'un boss abattu ──
const victory = ref<FriendBoss | null>(null);
const victoryLoot = ref<OpenedRewards | null>(null);
function closeVictory() {
  victory.value = null;
  victoryLoot.value = null;
  pinnedId.value = null;
}
async function openVictoryChest() {
  if (!victory.value) return;
  victoryLoot.value = await doOpenRewards(victory.value);
}

// ── Répondre ──
async function doRespond(b: FriendBoss, accept: boolean) {
  if (busy.value) return;
  busy.value = true;
  try {
    await store.respond(b.id, accept);
    if (accept) syncLook();
    $q.notify({
      type: accept ? 'positive' : 'info',
      message: accept ? `Tu rejoins le boss de ${ownerPseudo(b)} !` : 'Invitation refusée.',
    });
  } catch (e) {
    notifyError(e);
  } finally {
    busy.value = false;
  }
}

// ── Lancer ──
/** Lancer un boss exige l'Autel des boss — même règle que `fboss_declare` (migr. 0071). */
const hasAltar = computed(() => bossAltarBuilt(char.row?.buildings ?? []));
const exoQuery = ref('');
interface BossExo {
  id: string;
  name: string;
  family: BossFamily;
  repWeight: number;
}
const exoList = computed<BossExo[]>(() =>
  exos.value
    .filter((e) => isBossExercise(e))
    .map((e) => ({
      id: e.id,
      name: e.name,
      family: bossFamily(e),
      repWeight: repWeightFromExercise(e.muscle_secondary, e.equipment_required, e.name),
    }))
    .sort((a, b) => a.name.localeCompare(b.name)),
);
const exoChoices = computed(() => {
  const q = exoQuery.value.trim().toLowerCase();
  const list = q ? exoList.value.filter((e) => e.name.toLowerCase().includes(q)) : exoList.value;
  return list.slice(0, 40);
});
/** 🎯 Les exercices choisis : 1 (boss d'un exo, comme avant) ou 2 à 5 (boss à choix). */
const pickedList = ref<BossExo[]>([]);
/** Le premier choisi : sert de repère tant qu'on n'a pas fini de composer la liste. */
const pickedExo = computed(() => pickedList.value[0] ?? null);
const isPicked = (id: string) => pickedList.value.some((e) => e.id === id);
function toggleExo(e: BossExo) {
  if (isPicked(e.id)) pickedList.value = pickedList.value.filter((x) => x.id !== e.id);
  else if (pickedList.value.length < FRIEND_BOSS.maxExercises)
    pickedList.value = [...pickedList.value, e];
}
/** Famille qui fixe la part de PV : celle de l'exo seul, ou la poussée (monnaie) d'un boss à choix. */
const launchFamily = computed<BossFamily | null>(() => {
  if (pickedList.value.length >= FRIEND_BOSS.minExercises) return 'push';
  return pickedExo.value?.family ?? null;
});
const launchUnit = computed(() =>
  pickedList.value.length >= FRIEND_BOSS.minExercises
    ? 'pompes équiv.'
    : bossUnitLabel(pickedExo.value?.family ?? 'push'),
);
const pickedTier = ref<string>(BOSS_TIER_DEFAULT);
/** Même règle que `fboss_declare` / `fboss_declare_multi` : un boss occupe TOUS ses exercices. */
const declareBlock = computed(() =>
  pickedExo.value
    ? bossLaunchBlocker(
        {
          tokens: tokens.value,
          tier: pickedTier.value,
          exerciseIds: pickedList.value.map((e) => e.id),
          mine: running.value,
          owned: owned.value,
        },
        now.value,
      )
    : null,
);
/** Ce que le cran multiplie sur le COFFRE (or, pierres) — la même formule que
 *  `friendBossChest`, jamais un second barème : c'est ce qui rend l'annonce vraie. */
const tierRewardMult = (t: BossTier) => t.mult ** FRIEND_BOSS.rewardExp;
const invitees = ref(new Set<string>());
function toggleInvite(id: string) {
  const s = new Set(invitees.value);
  if (s.has(id)) s.delete(id);
  else if (s.size < FRIEND_BOSS.maxInvites) s.add(id);
  invitees.value = s;
}
async function doDeclare() {
  const list = pickedList.value;
  if (!list.length || busy.value) return;
  busy.value = true;
  try {
    // Un seul exo : la fonction d'avant, inchangée. Deux à cinq : le boss à choix.
    if (list.length === 1) await store.declare(list[0]!, [...invitees.value], pickedTier.value);
    else await store.declareMulti(list, [...invitees.value], pickedTier.value);
    syncLook();
    $q.notify({
      type: 'positive',
      message: invitees.value.size
        ? `Boss lancé ! Tes amis ont 24 h pour te rejoindre.`
        : 'Boss lancé : le combat commence maintenant.',
    });
    pickedList.value = [];
    invitees.value = new Set();
    launchOpen.value = false;
    selectedId.value = null; // le plus récent, donc celui qu'on vient de lancer
  } catch (e) {
    notifyError(e);
  } finally {
    busy.value = false;
  }
}

// ── Passés ──
const past = computed(() =>
  store.bosses.filter((b) => {
    const p = bossPhase(b, now.value);
    return (p === 'defeated' || p === 'expired') && store.myMembership(b.id)?.status === 'accepted';
  }),
);
/** État du coffre : à ouvrir (le serveur n'a rien donné), à récupérer (le serveur l'a donné,
 *  le crédit n'a pas suivi), ou rien. Sans personnage chargé, on ne sait pas s'il est versé. */
function chestOf(b: FriendBoss) {
  if (!char.row) return 'none';
  return chestState(b, store.myMembership(b.id), char.row.cleared_dungeons, now.value);
}
/** État du bonus de groupe (boss abattu, demi-part faite). */
function bonusOf(b: FriendBoss) {
  if (!char.row) return 'none';
  return bonusState(b, store.myMembership(b.id), char.row.cleared_dungeons);
}
/** Quelque chose à ouvrir sur ce boss : le coffre perso, le bonus de groupe, ou les deux. */
const hasReward = (b: FriendBoss) => chestOf(b) !== 'none' || bonusOf(b) !== 'none';
/** Mes reps qui ont VRAIMENT entamé ce boss (le surplus exclu) : elles portent l'entraide. */
const myDealt = (bossId: string) =>
  store.myHits.filter((h) => h.bossId === bossId).reduce((n, h) => n + hitDamageUnits(h), 0);

interface OpenedRewards {
  chest: FriendBossChest | null;
  bonus: FriendBossBonus | null;
}
/** Ouvre ce qui est dû : le serveur marque chaque récompense prise, puis elle est déposée
 *  dans la boîte 📬 et encaissée aussitôt. ⚠️ Le niveau doit être connu (`progress.ready`) :
 *  un coffre tiré au niveau 1 serait définitif. */
async function doOpenRewards(b: FriendBoss): Promise<OpenedRewards | null> {
  const me = uid.value;
  const cs = chestOf(b);
  const bs = bonusOf(b);
  if (!me || (cs === 'none' && bs === 'none') || busy.value || !progress.ready.value) return null;
  busy.value = true;
  const out: OpenedRewards = { chest: null, bonus: null };
  try {
    const level = progress.global.value.level;
    if (cs !== 'none') {
      if (cs === 'open') await store.claim(b.id);
      const chest = friendBossChest(b, me, level, store.myMembership(b.id)?.units ?? 0);
      const t = Date.now();
      const msgId = await char.grantFriendBossChest(me, b.id, b.exerciseName, chest, t);
      if (msgId) await char.expeClaim(me, msgId, t);
      out.chest = chest;
    }
    if (bs !== 'none') {
      if (bs === 'open') await store.claimBonus(b.id);
      const bonus = friendBossBonus(b, level, myDealt(b.id));
      const t = Date.now();
      const msgId = await char.grantFriendBossBonus(me, b.id, b.exerciseName, bonus, level, t);
      if (msgId) await char.expeClaim(me, msgId, t);
      out.bonus = bonus;
    }
    celebrateRewards(out);
    return out;
  } catch (e) {
    notifyError(e);
    return out.chest || out.bonus ? out : null;
  } finally {
    busy.value = false;
  }
}
/** Reste à l'écran jusqu'au toucher : il y a tout un butin à lire. */
function celebrateRewards({ chest, bonus }: OpenedRewards) {
  const gold = (chest?.gold ?? 0) + (bonus?.gold ?? 0);
  const stones = (chest?.stones ?? 0) + (bonus?.stones ?? 0);
  const tickets = chest?.tickets ?? 0;
  const loot = `+${gold} 🪙 · +${stones} 🔮${tickets ? ` · +${tickets} 🎟️` : ''}`;
  const extra = bonus ? ' · 🤝 bonus de groupe compris' : '';
  if (chest?.trophy) {
    gameFx.celebrate({
      kind: 'chest',
      emoji: '🏆',
      title: `Trophée : ${chest.trophy.name}`,
      subtitle: `${gradeLabel(chest.trophy)} · ${loot}${extra} · rangé dans ton sac à trophées 🏆`,
      rarity: fxRarity(chest.trophy.rarity),
      sticky: true,
    });
    return;
  }
  gameFx.celebrate({
    kind: 'chest',
    emoji: chest ? '🎁' : '🤝',
    title: chest ? chestTitle(chest.share) : 'Bonus de groupe',
    subtitle: `${loot}${extra}`,
    sticky: true,
  });
}
/** Où j'en suis de MA part sur le boss affiché (0..1+) — allume la bonne tuile. */
const myFraction = computed(() => {
  const b = current.value;
  if (!b) return 0;
  const share = bossShareUnits(b.family, b.tier);
  return share > 0 ? (store.myMembership(b.id)?.units ?? 0) / share : 0;
});
/** Ce qui attend sur ce boss, en une phrase. */
function rewardLine(b: FriendBoss): string {
  const parts: string[] = [];
  if (chestOf(b) !== 'none') {
    const share = personalShare(b.family, store.myMembership(b.id)?.units ?? 0, b.tier);
    parts.push(`${chestTitle(share).replace('Ton', 'ton')} (${pct(share)})`);
  }
  if (bonusOf(b) !== 'none') parts.push('le bonus de groupe');
  const s = parts.join(' et ');
  return s ? s.charAt(0).toUpperCase() + s.slice(1) + ' t’attend.' : '';
}
const chestTitle = (share: number) =>
  share >= 1 ? 'Ton coffre' : share >= 0.5 ? 'Ton demi-coffre' : 'Lot de consolation';

// ── Annuler (lanceur seul sur son boss, migr. 0114) ──
const cancelBlock = computed(() =>
  current.value
    ? bossCancelBlocker(current.value, bossMembers.value, uid.value, now.value)
    : 'not_owner',
);
function askCancel() {
  const b = current.value;
  if (!b || cancelBlock.value || busy.value) return;
  const hasHits = store.hits.some((h) => h.bossId === b.id);
  const refund = bossCancelRefund(b.tier, hasHits, tokens.value);
  $q.dialog({
    title: `Annuler ${bossTitle(b)} ?`,
    message: hasHits
      ? 'Le boss disparaît avec tes saisies ; les jetons ne sont pas rendus, car tu as déjà frappé.'
      : refund > 0
        ? `Le boss disparaît et ${refund} jeton${refund > 1 ? 's' : ''} 🎫 te sont rendus.`
        : 'Le boss disparaît (ta réserve de jetons est déjà pleine : rien à rendre).',
    cancel: { label: 'Garder le boss', flat: true },
    ok: { label: 'Annuler le boss', color: 'negative' },
  }).onOk(() => {
    void doCancel(b);
  });
}
async function doCancel(b: FriendBoss) {
  if (busy.value) return;
  busy.value = true;
  try {
    const refund = await store.cancel(b.id);
    selectedId.value = null;
    $q.notify({
      type: 'info',
      message:
        refund > 0 ? `Boss annulé · ${refund} 🎫 rendu${refund > 1 ? 's' : ''}.` : 'Boss annulé.',
    });
  } catch (e) {
    notifyError(e);
  } finally {
    busy.value = false;
  }
}

function notifyError(e: unknown) {
  $q.notify({
    type: 'negative',
    message: e instanceof FriendBossError ? e.message : 'Action impossible pour le moment.',
  });
}
</script>

<style scoped lang="scss">
.fb-page {
  padding: 12px 16px 40px;
}
.fb-page.embedded {
  min-height: 0;
}
.fb-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}
.fb-back {
  width: 44px;
  height: 44px;
  border: 0;
  background: transparent;
  color: var(--text);
  font-size: 26px;
  cursor: pointer;
}
.fb-title {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
}
.fb-empty {
  padding: 40px 0;
  text-align: center;
}
.fb-card {
  padding: 14px;
  margin-bottom: 14px;
  border-radius: 14px;
  background: var(--surface);
  border: 1px solid var(--line);
}
.fb-card.invite {
  border-color: var(--accent);
  /* Opaque : le filigrane « MUSCU » du fond ne passe pas sous les pastilles. */
  background: var(--surface);
  position: relative;
  z-index: 1;
}
.fb-inv-t {
  font-size: 14px;
}
.fb-inv-s {
  margin-top: 4px;
  font-size: 12.5px;
  color: var(--dim);
}
.fb-inv-s.warn {
  color: var(--d3);
}
/* 🎫 Réserve de jetons */
.fb-tokens {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 12px;
  font-size: 12px;
}
.fb-tok-n {
  font-size: 22px;
  font-weight: 700;
  color: var(--accent);
}
.fb-hint.warn {
  color: var(--d3);
}
.fb-tier-r.short {
  color: var(--d4);
}
/* ⚠️ Occupé : on atténue la TUILE (fond, cadre en tirets), jamais le motif, qui doit rester lisible. */
.fb-exo:disabled {
  border-style: dashed;
  background: transparent;
  cursor: default;
}
.fb-exo:disabled .fb-exo-n {
  color: var(--dim);
}
.fb-exo:disabled .fb-exo-m {
  color: var(--text);
}
/* Plusieurs boss en cours : on choisit celui qu'on regarde */
.fb-pick {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 10px;
}
.fb-pick-b {
  min-height: 44px;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text);
  font-size: 13px;
  cursor: pointer;
}
.fb-pick-b.on {
  border-color: var(--accent);
  color: var(--accent);
}
.fb-more {
  margin-bottom: 14px;
}
.fb-acts {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}
.fb-btn {
  min-height: 44px;
  padding: 0 16px;
  border-radius: 10px;
  border: 1px solid var(--accent);
  background: var(--accent);
  color: var(--accent-ink);
  font: inherit;
  font-weight: 700;
  font-size: 14px;
  cursor: pointer;
}
.fb-btn.ghost {
  background: transparent;
  color: var(--dim);
  border-color: var(--line);
}
.fb-btn.big {
  font-family: var(--font-display);
  font-size: 16px;
}
.fb-btn.wide {
  width: 100%;
  margin-top: 14px;
}
.fb-btn:disabled {
  opacity: 0.45;
  cursor: default;
}
.fb-emo {
  font-size: 34px;
  line-height: 1;
}
.fb-emo.fb-emo-past {
  font-size: 20px;
}
.fb-boss-s {
  font-size: 12.5px;
  color: var(--dim);
}
.fb-dim {
  color: var(--dim);
}
.fb-hit {
  margin-top: 14px;
}
.fb-hit-row {
  display: flex;
  flex-wrap: wrap; /* dernier recours : « Frapper · N dégâts » passe sur sa ligne */
  align-items: center;
  gap: 6px;
}
.fb-hit-row > .fb-btn {
  flex: 1 0 auto;
}
.fb-step {
  width: 44px;
  height: 44px;
  flex: none;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
  font-size: 20px;
  cursor: pointer;
}
.fb-input {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  appearance: textfield;
  -moz-appearance: textfield;
  height: 44px;
  text-align: center;
  font-size: 20px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
}
// ⏱️ Chrono : anneau de 30 s, pastille de bonus qui s'intensifie à chaque tranche.
.fb-hold {
  margin-bottom: 10px;
}
.fb-hold-go {
  min-height: 52px;
}
.fb-hold-top {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 10px;
}
.fb-ring {
  position: relative;
  flex: none;
  width: 104px;
  height: 104px;
}
@media (max-width: 420px) {
  .fb-ring {
    width: 128px;
    height: 128px;
  }
  .fb-ring-t {
    font-size: 40px;
  }
}
.fb-ring svg {
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
}
.fb-ring circle {
  fill: none;
  stroke-width: 8;
}
.fb-ring-bg {
  stroke: var(--line);
}
.fb-ring-fg {
  stroke: var(--accent);
  stroke-linecap: round;
  /* Pas de transition : au changement de palier l'anneau repart de zéro d'un coup, il ne se
     rembobine pas en glissant. */
}
.fb-ring-fg.bonus {
  stroke: var(--d3);
}
.fb-ring-t {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 30px;
  color: var(--text);
}
.fb-ring-t small {
  font-size: 14px;
  color: var(--dim);
  margin-left: 2px;
}
.fb-hold-side {
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
}
.fb-next {
  font-size: 12.5px;
  color: var(--dim);
  white-space: nowrap;
}
.fb-hold-dmg {
  min-width: 0;
}
.fb-dmg-l {
  display: flex;
  align-items: baseline;
  gap: 5px;
  white-space: nowrap;
}
.fb-dmg {
  display: inline-block;
  font-size: 26px;
  line-height: 1.1;
  color: var(--accent);
  animation: fb-tick 0.4s ease-out;
}
.fb-dmg-u {
  font-size: 12px;
  color: var(--dim);
}
.fb-dmg-s {
  display: block;
  font-size: 11px;
  color: var(--dim);
}
@keyframes fb-tick {
  0% {
    transform: scale(1.12);
  }
  100% {
    transform: scale(1);
  }
}
.fb-bonus {
  --k: 0;
  display: inline-block;
  padding: 6px 12px;
  border-radius: 999px;
  font-size: min(24px, calc(16px + var(--k) * 1.2px));
  max-width: 100%;
  white-space: nowrap;
  padding: 6px 10px;
  color: var(--accent-ink);
  background: color-mix(in srgb, var(--d2) calc(100% - var(--k) * 10%), var(--d4));
  box-shadow: 0 0 calc(var(--k) * 3px) color-mix(in srgb, var(--d3) 80%, transparent);
  animation: fb-bonus-pop 0.5s cubic-bezier(0.2, 1.6, 0.4, 1);
}
.fb-bonus.t1 {
  --k: 1;
}
.fb-bonus.t2 {
  --k: 2;
}
.fb-bonus.t3 {
  --k: 3;
}
.fb-bonus.t4 {
  --k: 4;
}
.fb-bonus.t5 {
  --k: 5;
}
.fb-bonus.t6 {
  --k: 6;
}
.fb-bonus.t7 {
  --k: 7;
}
.fb-bonus.t8 {
  --k: 8;
}
.fb-bonus.t9 {
  --k: 9;
}
.fb-bonus.t10 {
  --k: 10;
  animation:
    fb-bonus-pop 0.5s cubic-bezier(0.2, 1.6, 0.4, 1),
    fb-bonus-glow 1.2s ease-in-out 0.5s infinite;
}
@keyframes fb-bonus-pop {
  0% {
    transform: scale(0.4) rotate(-6deg);
    opacity: 0;
  }
  60% {
    transform: scale(1.25) rotate(2deg);
    opacity: 1;
  }
  100% {
    transform: scale(1) rotate(0);
  }
}
@keyframes fb-bonus-glow {
  50% {
    box-shadow: 0 0 24px var(--d3);
  }
}
@media (prefers-reduced-motion: reduce) {
  .fb-bonus,
  .fb-bonus.t10,
  .fb-dmg,
  .fb-btn.glow {
    animation: none;
  }
}
.fb-held {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin-top: 8px;
}
.fb-held .fb-hint {
  margin: 0;
}
.fb-held-pill {
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12.5px;
  color: var(--text);
  border: 1px solid var(--d3);
  background: color-mix(in srgb, var(--d3) 14%, transparent);
}
.fb-btn.glow {
  animation: fb-glow 0.9s ease-in-out 2;
}
@keyframes fb-glow {
  50% {
    box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 45%, transparent);
  }
}
.fb-in {
  position: relative;
  flex: 1 1 76px;
  /* ⚠️ Plancher : sans lui « Frapper » (flex: 1 0 auto) prenait tout et le champ en secondes
     tombait à ~40 px (« 30 » rognée à 344 px). Si la rangée ne tient pas, elle passe à la ligne. */
  min-width: 72px;
}
.fb-input.unit {
  padding-right: 26px;
}
.fb-input::-webkit-inner-spin-button,
.fb-input::-webkit-outer-spin-button {
  -webkit-appearance: none;
  margin: 0;
}
.fb-in-u {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  font-size: 14px;
  color: var(--dim);
  pointer-events: none;
}
.fb-hint {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--dim);
}
// 🎁 Les trois paliers du coffre perso, la tuile atteinte allumée.
.fb-rewards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  margin-top: 10px;
}
.fb-rw {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 7px 4px;
  border-radius: 10px;
  border: 1px solid var(--line);
  text-align: center;
  font-size: 11px;
  color: var(--dim);
}
.fb-rw b {
  font-size: 15px;
  color: var(--text);
}
.fb-rw.on {
  border-color: var(--d1);
  color: var(--d1);
}
.fb-rw.on b {
  color: var(--d1);
}
.fb-sec {
  margin-top: 6px;
}
.fb-sec-t {
  margin: 16px 0 6px;
  font-size: 11px;
  letter-spacing: 0.5px;
  text-transform: uppercase;
  color: var(--dim);
}
.fb-sec-t.first {
  margin-top: 0;
}
.fb-member {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  border-top: 1px solid var(--line-soft);
  font-size: 13px;
}
.fb-m-n {
  flex: 0 0 34%;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
}
.fb-member.declined .fb-m-n {
  color: var(--dim);
  text-decoration: line-through;
}
.fb-m-bar {
  position: relative;
  flex: 1;
  height: 8px;
  border-radius: 6px;
  background: var(--surface-2);
  overflow: hidden;
}
.fb-m-fill {
  position: absolute;
  inset: 0 auto 0 0;
  background: var(--accent);
}
.fb-m-min {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  width: 2px;
  background: var(--text);
  opacity: 0.6;
}
.fb-m-u {
  flex: none;
  width: 44px;
  text-align: right;
  font-family: var(--font-display);
  font-weight: 700;
}
.fb-m-u.ok {
  color: var(--d1);
}
.fb-m-st {
  flex: 1;
  text-align: right;
  font-size: 12px;
  color: var(--dim);
}
/* Le tableau des frappes : un CADRE qui ressort de la carte (fond plus clair, liseré
   d'accent à gauche, ombre), un contenu sobre et serré. Tient à 344 px. */
.fb-grid-box {
  margin: 16px -6px 2px;
  padding: 12px 12px 10px;
  border-radius: 12px;
  background: var(--surface-2);
  border: 1px solid color-mix(in srgb, var(--accent) 35%, var(--line));
  border-left: 3px solid var(--accent);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
  overflow-x: auto;
}
.fb-grid-t {
  margin-bottom: 4px;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.3px;
}
.fb-grid {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}
.fb-grid th,
.fb-grid td {
  padding: 8px 0;
  text-align: center;
  line-height: 1.2;
}
.fb-grid tbody tr + tr th,
.fb-grid tbody tr + tr td {
  border-top: 1px solid color-mix(in srgb, var(--line) 55%, transparent);
}
.fb-grid thead th {
  font-size: 12px;
  font-weight: 600;
  color: var(--dim);
}
.fb-g-name {
  width: 25%;
  padding-right: 4px !important;
  text-align: left !important;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fb-g-tot {
  width: 12%;
  font-weight: 800;
}
.fb-g-day {
  font-size: 12px;
  padding-left: 1px !important;
  padding-right: 1px !important;
}
.fb-g-day.zero,
.fb-g-day.future {
  color: var(--dim-2, var(--dim));
}
/* Le jour en cours : une colonne à peine teintée, rien de plus. */
.fb-g-day.today {
  background: color-mix(in srgb, var(--accent) 8%, transparent);
}
.fb-grid thead .fb-g-day.today {
  color: var(--accent);
}
.fb-grid tr.me .fb-g-name,
.fb-grid tr.me .fb-g-tot {
  color: var(--accent);
}
/* 🤝 un trait vert sous le chiffre (sans grandir la ligne). */
.fb-g-day.surplus {
  text-decoration: underline 2px var(--d1, #7bc86c);
  text-underline-offset: 2px;
}
.fb-grid tfoot th,
.fb-grid tfoot td {
  border-top: 1px solid var(--line);
  color: var(--dim);
}
.fb-grid tfoot .fb-g-tot {
  color: var(--text);
}
.fb-grid-note {
  margin: 6px 0 0;
  font-size: 11px;
  color: var(--dim);
}
.fb-search {
  width: 100%;
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
}
.fb-exos {
  display: grid;
  /* Tuiles sur 2 colonnes, comme le choix de l'exercice à la frappe. */
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  max-height: 340px;
  margin-top: 8px;
  overflow-y: auto;
}
.fb-exo {
  display: grid;
  align-content: center;
  gap: 1px;
  min-width: 0;
  min-height: 52px;
  padding: 6px 12px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 13.5px;
  text-align: left;
  cursor: pointer;
}
.fb-exo.on {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent) inset;
}
/* 🎯 Boss à choix : pastilles des exercices, et tuiles de choix à chaque frappe. */
.fb-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 8px 0 0;
}
.fb-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  min-height: 28px;
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 12.5px;
  line-height: 1.2;
}
.fb-chip small {
  color: var(--dim);
  font-size: 12px;
}
.fb-conv {
  color: var(--text);
}
.fb-eq {
  color: var(--accent);
}
.fb-exo-n {
  font-weight: 600;
  overflow-wrap: anywhere;
}
.fb-exo-ck {
  color: var(--accent);
  font-weight: 800;
}
.fb-exo-m {
  font-size: 12px;
  color: var(--dim);
}
button.fb-chip.rm {
  min-height: 44px;
  padding: 6px 12px;
  border-color: var(--accent);
  cursor: pointer;
}
.fb-chip-n {
  font-size: 12px;
}
.fb-pickex {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(132px, 1fr));
  gap: 6px;
  margin-bottom: 10px;
}
.fb-pickex-b {
  display: grid;
  gap: 1px;
  min-width: 0;
  min-height: 52px;
  padding: 7px 8px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.fb-pickex-b.on {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent) inset;
}
.fb-pickex-b:disabled {
  opacity: 0.55;
  cursor: default;
}
.fb-pickex-n {
  overflow-wrap: anywhere;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.25;
}
.fb-pickex-v {
  color: var(--dim);
  font-size: 12px;
}
.fb-hist {
  display: grid;
  gap: 4px;
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
  font-size: 12.5px;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
/* ⚠️ `minmax(0, 1fr)` et non `1fr` : sinon une piste refuse de passer sous la taille de son
   contenu et la grille déborde à 344 px (Z Fold plié). */
.fb-tiers {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(92px, 1fr));
  gap: 6px;
  margin-top: 8px;
}
.fb-tier {
  display: grid;
  gap: 1px;
  min-height: 44px;
  padding: 7px 4px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  text-align: center;
  cursor: pointer;
}
.fb-tier.on {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent) inset;
}
.fb-tier-e {
  font-size: 18px;
  line-height: 1.1;
}
.fb-tier-n {
  font-size: 12px;
  font-weight: 600;
}
.fb-tier-v {
  font-size: 11.5px;
  color: var(--dim);
}
.fb-tier-r {
  font-size: 11px;
  color: var(--d1);
}
.fb-friend {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  font-size: 14px;
}
.fb-friend input {
  width: 20px;
  height: 20px;
  accent-color: var(--accent);
}
.fb-past {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 0;
  border-top: 1px solid var(--line-soft);
}
.fb-past-main {
  flex: 1;
  min-width: 0;
  display: grid;
  font-size: 13px;
}
.fb-btn.fb-chest {
  flex: none;
  padding: 0 12px;
  font-size: 13px;
  white-space: nowrap;
}
.fb-victory {
  width: min(92vw, 360px);
  padding: 20px 18px 16px;
  border-radius: 16px;
  background: var(--surface);
  border: 1px solid color-mix(in srgb, var(--accent) 55%, var(--line));
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.fb-v-emo {
  font-size: 44px;
  line-height: 1;
}
.fb-v-title {
  font-size: 22px;
  color: var(--accent);
}
.fb-v-sub,
.fb-v-line {
  font-size: 14px;
}
.fb-v-loot {
  margin-top: 4px;
  padding: 10px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--accent) 10%, var(--bg));
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 14px;
}
.fb-v-loot-t {
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 1px;
  color: var(--dim);
}
.fb-victory .fb-btn {
  min-height: 44px;
}
.fb-v-close {
  margin-top: 4px;
}
</style>
