<template>
  <q-dialog :model-value="open" position="bottom" @update:model-value="emit('close')">
    <q-card class="guild-card">
      <div class="g-head">
        <!-- 🗂️ DEUX FEUILLES, UN COMPOSANT (v0.991, demandé : une tuile Équipements à part).
             Le stock d'équipement et le vivier partagent leurs sous-feuilles (fiche d'un
             champion, sélecteurs) : on sépare l'ENTRÉE, pas le code. -->
        <template v-if="section === 'gear'">
          <span class="g-title font-display">🗡️ Équipements</span>
          <span class="g-count">{{ char.advGearStock.length }}</span>
        </template>
        <template v-else>
          <span class="g-title font-display">🏅 Mes champions</span>
          <!-- 🗿 LA COLLECTION D'ABORD, le plafond ensuite : depuis la v0.958 il n'y a plus
               de banc — tout champion est utilisable, et le Panthéon ne borne que combien on
               en engage À LA FOIS. Opposer les deux (« 5/3 ») laisserait croire l'inverse. -->
          <span class="g-count">{{ roster.length }}</span>
          <span class="g-count g-count-sub">· {{ maxRoster }} engagés à la fois</span>
        </template>
      </div>

      <p v-if="!pantheonLevel" class="g-empty">
        Construis le <b>Panthéon</b> dans ta cour pour invoquer tes champions.
      </p>

      <template v-else>
        <template v-if="guildTab === 'roster'">
          <!-- ⚔️ LA PUISSANCE DE TOUTE LA COLLECTION, EN TÊTE (2026-10-21, demandé par
               l'utilisateur : « voir un peu l'avancement »). La somme EXACTE de ce que
               chaque portrait affiche, même arbitre (`powerOf`), même échelle (`showK`). -->
          <div v-if="roster.length" class="roster-power">
            <span class="rp-label">Puissance totale</span>
            <span class="rp-value font-display"
              >⚔️ <CountUp :value="rosterPowerTotal" :format="(n: number) => fmtChampPow(n, showK)"
            /></span>
            <span class="rp-sub"
              >{{ roster.length }} champion{{ roster.length > 1 ? 's' : '' }} · moyenne
              {{ fmtChampPow(rosterPowerTotal / roster.length, showK) }}</span
            >
          </div>
          <!-- ⚠️ Le RECRUTEMENT et la PROMOTION ont disparu avec l'arbre de classes
             (v0.951) : on n'élève plus une recrue, on INVOQUE un champion et ses doublons
             le réveillent.
             ⚠️ ON DIT CE QUE LE PLAFOND FAIT, parce qu'il ne se voit nulle part ailleurs :
             il ne met personne au banc, il borne la TAILLE d'un groupe et le nombre de
             défenseurs au rempart. Sans cette ligne, un joueur à 20 champions ne
             comprendrait pas pourquoi il n'en envoie que 8. -->
          <div v-if="roster.length > maxRoster" class="g-note g-full">
            Tes champions sont <b>tous utilisables</b> — mais tu n’en engages que
            <b>{{ maxRoster }}</b> à la fois : c’est la taille d’un groupe, et le nombre de
            défenseurs qui tiennent le rempart. <b>Monte le Panthéon</b> pour en engager un de plus.
          </div>
          <!-- ⬆️ QUI PEUT MONTER DE RANG, EN TÊTE (signalé : « je vois le Panthéon en vert
               mais quand je clique dessus ça ne me dit rien de plus »). Chaque nom ouvre la
               fiche, où vit le bouton d'ascension. -->
          <div v-if="ascChampions.length" class="asc-banner">
            <div class="asc-t font-display">
              ⬆️ Prêt{{ ascChampions.length > 1 ? 's' : '' }} à monter de rang
            </div>
            <div class="asc-list">
              <button
                v-for="a in ascChampions"
                :key="a.id"
                type="button"
                class="asc-chip"
                @click="detailAdv = a"
              >
                {{ a.name }} <span class="asc-go">›</span>
              </button>
            </div>
          </div>
          <!-- 🪬 LES RUNES, AVANT DE CHOISIR : elles s'ouvrent et se donnent depuis la tuile
               Runes du Panthéon (bascule des runes multicolores, 2026-09-30). -->
          <div
            v-if="roster.length && (runeBank.runes || runeBank.skills.length)"
            class="rune-stock"
          >
            <div class="rs-note">
              🪬 {{ runeBank.runes }} rune{{ runeBank.runes > 1 ? 's' : '' }} à ouvrir ·
              {{ runeBank.skills.length }} compétence{{ runeBank.skills.length > 1 ? 's' : '' }}
              au stock — tuile Runes du Panthéon.
            </div>
          </div>
          <!-- ── Le vivier ── -->
          <div v-if="!roster.length" class="g-empty">
            Personne encore. Invoque ton premier champion — il partira en expédition pour toi.
          </div>
          <!-- 🖼️ LE VIVIER EN PORTRAITS (v0.807 ; demandé par l'utilisateur) : chaque
             aventurier est présenté comme le héros à l'entrée de l'Aventure — avatar au
             centre selon sa classe, étoiles de rang sur l'anneau, quatre ronds aux coins.
             Toucher le portrait ouvre sa FICHE. -->
          <!-- 🔎 FILTRE PAR ÉTAT (demandé). Les catégories VIDES ne sont pas proposées : une
               puce « 0 » n'apprend rien et prend la place d'une qui compte. -->
          <div v-if="rosterChips.length > 1" class="adv-filter">
            <button
              type="button"
              class="af-chip"
              :class="{ on: rosterFilter === null }"
              @click="rosterFilter = null"
            >
              Tous <span class="g-tab-n">{{ roster.length }}</span>
            </button>
            <button
              v-for="s in rosterChips"
              :key="s"
              type="button"
              class="af-chip"
              :class="['tone-' + s, { on: rosterFilter === s }]"
              @click="rosterFilter = s"
            >
              {{ ADV_STATUS_LABEL[s] }} <span class="g-tab-n">{{ rosterCounts.get(s) }}</span>
            </button>
          </div>
          <p class="adv-legend">
            <b>Rareté</b> = tirée à l'invocation, fixe · <b>rang</b> (★ en coin) = progression du
            niveau.
          </p>
          <!-- 🗂️ RANGÉ PAR LETTRE (S puis A) ; dans chacune, rang puis étoiles
               décroissants (`groupByGrade`). -->
          <section
            v-for="g in rosterGroups"
            :key="g.grade"
            class="adv-rgroup"
            :style="{ '--c': GRADE_COLOR[g.grade] }"
          >
            <div class="adv-rhead">
              <span class="adv-rname font-display">Rareté {{ GRADE_LABEL[g.grade] }}</span>
              <span class="adv-rn">{{ g.advs.length }}</span>
            </div>
            <div class="adv-grid">
              <AdventurerPortrait
                v-for="a in g.advs"
                :key="a.id"
                :adv="a"
                :look="lookOf(a)"
                :power="powerOf(a) * showK"
                :state="stateOf(a)"
                :tone="statusOf(a)"
                :disabled="busy"
                :gear="gearCellsOf(a)"
                :ascend="ascReady.champions.has(a.id)"
                :ascend-gear="[...ascReady.gear]"
                @gear="(slot) => onGearCell(a, slot)"
                @ascend-gear="ascendGearById"
                @open="detailAdv = a"
              />
            </div>
          </section>
        </template>

        <!-- ── 🗡️ LE STOCK D'ÉQUIPEMENT (onglet) ─────────────────────────────────────
             ⚠️ Ce n'est PAS le sac du héros : ces pièces sont propres à chaque classe de
             base (`canWearAdvGear`) — elles ne viennent QUE du tirage gacha (v0.1012),
             jamais du butin du héros ni d'un drop.
             « Équiper » ouvre la liste des aventuriers qui peuvent la porter.
             🔒 / 🪙 comme le sac, désactivés si portée. -->
        <template v-else-if="guildTab === 'stock'">
          <p v-if="!char.advGearStock.length" class="g-empty">
            Aucune pièce en stock. Les pièces viennent du <b>tirage</b> du Panthéon : un tirage qui
            ne donne pas de champion donne une pièce.
          </p>
          <!-- 🔎 FILTRE (demandé) : ce qui attend preneur, ce qui est CONFIÉ, ou tout.
               ⚠️ C'étaient deux SOUS-ONGLETS (v0.908) ; ils deviennent les MÊMES puces que
               le vivier — un seul dispositif de filtre dans la Guilde, mêmes teintes
               (vert = disponible, jaune = confié) que les cadres des tuiles. -->
          <template v-else>
            <!-- ✨ UN SEUL BOUTON (v1.117, demandé) : « Confier au mieux » et « Tout fusionner »
                 fondus. Il équipe d'abord chaque champion au mieux, puis fond les doublons
                 restés libres (`equipThenMerge`, la même règle que le geste). ⚠️ Il ANNONCE ce
                 qu'il va faire avant qu'on touche, et s'allume dès qu'il y a QUELQUE CHOSE à
                 faire — équiper seul suffit, il n'attend pas un doublon à fondre. -->
            <button
              type="button"
              class="g-auto"
              :class="{ idle: !gearAll.can }"
              :disabled="busy || !gearAll.can"
              @click="doEquipMerge"
            >
              <span class="ga-ico" aria-hidden="true">{{ gearAll.can ? '✨' : '✓' }}</span>
              <span class="ga-txt">
                <span class="ga-title">{{
                  gearAll.can ? 'Équiper et fusionner' : 'Tout est déjà au mieux'
                }}</span>
                <span class="ga-sub">{{ gearAll.sub }}</span>
              </span>
              <!-- Un emplacement VIDE qu'on peut remplir passe DEVANT le gain : c'est plus
                   parlant qu'un nombre de puissance, et c'est ce qu'on voit sur le portrait. -->
              <span v-if="gearAll.pending" class="ga-gain pend">
                {{ gearAll.pending }}<small>🗡️</small>
              </span>
              <span v-else-if="gearAll.can && gearAll.gain > 0" class="ga-gain">
                +{{ fmtChampPow(gearAll.gain, showK) }}<small>⚔️</small>
              </span>
            </button>
            <div v-if="gearAll.can" class="g-note dim ga-note">
              Remplace les choix faits à la main.
            </div>
            <p class="g-note dim">
              Dégâts et PV en valeur réelle : pour son porteur, ou pour un champion de ton niveau si
              personne ne la porte.
            </p>
            <!-- ⬆️ Même signal que l'anneau du Panthéon : sans lui, on cherche le bouton ⬆️
                 parmi toutes les tuiles. -->
            <div v-if="ascReady.gear.size" class="asc-banner">
              <div class="asc-t font-display">
                ⬆️ {{ ascReady.gear.size }} pièce{{ ascReady.gear.size > 1 ? 's' : '' }} prête{{
                  ascReady.gear.size > 1 ? 's' : ''
                }}
                à monter de rang — touche le ⬆️ vert sur sa tuile
              </div>
            </div>
            <div class="adv-filter">
              <button
                type="button"
                class="af-chip"
                :class="{ on: stockTab === null }"
                @click="stockTab = null"
              >
                Tous <span class="g-tab-n">{{ char.advGearStock.length }}</span>
              </button>
              <button
                type="button"
                class="af-chip tone-free"
                :class="{ on: stockTab === 'free' }"
                @click="stockTab = 'free'"
              >
                📦 Disponibles <span class="g-tab-n">{{ stockFree.length }}</span>
              </button>
              <button
                type="button"
                class="af-chip tone-busy"
                :class="{ on: stockTab === 'worn' }"
                @click="stockTab = 'worn'"
              >
                🗡️ Portées <span class="g-tab-n">{{ stockWorn.length }}</span>
              </button>
              <!-- ⬆️ Les pièces à ★5 de leur rang : celles qu'on peut faire monter, et celles
                   qui n'attendent plus que des sceaux ou de l'or (leur tuile dit lequel). -->
              <button
                type="button"
                class="af-chip tone-asc"
                :class="{ on: stockTab === 'asc' }"
                @click="stockTab = 'asc'"
              >
                ⬆️ Ascension <span class="g-tab-n">{{ stockAsc.length }}</span>
              </button>
            </div>
            <!-- 🗡️ TOUT RETIRER. ⚠️ Il ANNONCE ce qu'il va faire AVANT qu'on touche, et se
                 grise en DISANT pourquoi quand il ne peut rien : un bouton muet se lit comme
                 une panne. (« Équiper et fusionner » vit en tête du stock.) -->
            <div class="stock-acts">
              <button
                type="button"
                class="sa-btn"
                :disabled="busy || !stockWornCount"
                @click="doStripGear"
              >
                <span class="sa-ico" aria-hidden="true">🗡️</span>
                <span class="sa-txt">
                  <span class="sa-title">Tout retirer</span>
                  <span class="sa-sub">{{
                    stockWornCount
                      ? `${stockWornCount} pièce${stockWornCount > 1 ? 's reviennent' : ' revient'} au stock`
                      : 'personne ne porte rien'
                  }}</span>
                </span>
              </button>
            </div>
            <!-- Un état vide qui DIT laquelle des deux situations on regarde : « aucune
                 pièce » sous un onglet se lit sinon comme un stock vide. -->
            <p v-if="!stockShown.length" class="g-empty">
              {{
                stockTab === 'free'
                  ? 'Tout ton stock est confié — aucune pièce n’attend preneur.'
                  : stockTab === 'asc'
                    ? 'Aucune pièce à ★5 : elles apprennent avec leur porteur, en mission.'
                    : 'Aucune pièce confiée pour l’instant : va les attribuer depuis « Disponibles ».'
              }}
            </p>
            <!-- ⚠️ Ce qu'aucune ligne ne dirait : une pièce peut attendre sans que PERSONNE
                 ne puisse la porter (métier absent du vivier, ou classe trop basse). Sans
                 cette note, on ouvre « Équiper » et la liste est vide sans explication. -->
            <p v-else-if="stockTab === 'free' && stockOrphans" class="g-note dim">
              ⚠️ {{ stockOrphans }} de ces pièces ne trouvent preneur dans ton vivier — mauvais
              métier, ou classe trop basse pour leur rang.
            </p>
            <!-- TUILES en 2 colonnes (3 dès qu'il y a la place, `auto-fill`), boutons en
                 ICÔNES : la liste était en pleine largeur avec des boutons libellés, donc
                 chaque pièce coûtait une bande entière et on faisait défiler longtemps. -->
            <!-- 🗂️ RANGÉ PAR LETTRE (S, A, B), avec les séparateurs du vivier (demandé). -->
            <section
              v-for="gg in stockGroups"
              :key="gg.grade"
              class="adv-rgroup"
              :style="{ '--c': GRADE_COLOR[gg.grade] }"
            >
              <div class="adv-rhead">
                <span class="adv-rname font-display">Rareté {{ GRADE_LABEL[gg.grade] }}</span>
                <span class="adv-rn">{{ gg.gear.length }}</span>
              </div>
              <div class="gear-stock">
                <div
                  v-for="g in gg.gear"
                  :key="g.id"
                  class="gear-stock-row"
                  :class="ownerOf(g) ? 'tone-busy' : 'tone-free'"
                >
                  <!-- 📊 Toucher la pièce ouvre sa feuille : rang, étoiles, avancement. -->
                  <div
                    class="gear-stock-top tap"
                    role="button"
                    tabindex="0"
                    :aria-label="`Progression de ${g.name}`"
                    @click="gearInfo = { gearId: g.id }"
                    @keydown.enter.prevent="gearInfo = { gearId: g.id }"
                  >
                    <span class="d-pair-emo"
                      ><AdvGearArt :model="advGearModelOf(g)">{{ g.emoji }}</AdvGearArt></span
                    >
                    <!-- 🏅 Rang + étoiles, le badge du coin des portraits de champion. -->
                    <RankStarBadge class="gear-rsb" v-bind="advGearRankStar(g)" />
                    <span class="d-pair-main">
                      <span class="d-pair-name">
                        <b :style="{ color: advGearBadge(g).color }">{{ g.name }}</b>
                        <!-- ⭐ Les ÉTOILES de son rang, comme un champion (v0.1015) : elles montent en
                           combattant avec son porteur. Le niveau reste caché. -->
                        <span v-if="g.awaken" class="d-train awk">✨{{ g.awaken }}</span>
                      </span>
                    </span>
                  </div>
                  <!-- ⚠️ MÉTA ET EFFETS SOUS L'EN-TÊTE, EN PLEINE LARGEUR. Ils vivaient dans la
                     colonne du nom, coincée entre l'illustration et le badge rang + étoiles :
                     à 148 px de tuile il leur restait ~60 px, et tout passait à la ligne mot
                     par mot — illisible. -->
                  <div class="gear-stock-body">
                    <GearStarBar :g="g" />
                    <!-- 🎰 La rareté ne s'ÉCRIT plus sur la tuile (demandé) : elle se lit à la
                         COULEUR du nom. -->
                    <!-- ⚠️ Deux éléments FLEX plutôt qu'un « · » entre deux textes : en
                         colonne étroite la lignée passe à la ligne et le séparateur restait
                         orphelin en bout de ligne précédente. -->
                    <span class="d-pair-sub gear-meta">
                      <span>{{ lineageLabel(g.lineage) }}</span>
                      <!-- ⚠️ Le PORTEUR rejoint la ligne de méta (et non la sienne) : une
                           ligne de moins par tuile, sans rien perdre — le cadre jaune dit
                           déjà « confiée », la flèche dit à QUI. Il garde sa couleur
                           d'état : un empêchement n'est pas une métadonnée. -->
                      <span v-if="ownerOf(g)" class="warn">→ {{ ownerOf(g)?.name }}</span>
                      <!-- 🧩 Une copie libre GARDÉE pour un champion à l'emplacement vide : elle
                           n'a pas de ✨, et on DIT pourquoi au lieu de laisser deviner. -->
                      <span v-else-if="reservedFor.get(g.id)" class="resv"
                        >🧩 réservée pour {{ reservedFor.get(g.id) }}</span
                      >
                    </span>
                    <!-- Les effets en pleine couleur, un par ligne : c'est ce qui départage
                         deux pièces. Jamais un « · » entre deux textes, qui resterait orphelin
                         en bout de ligne. -->
                    <span v-if="(wornGain.get(g.id) ?? 0) > 0" class="gear-power font-display"
                      >⚔️ +{{ fmtChampPow(wornGain.get(g.id) ?? 0, showK) }}</span
                    >
                    <span class="d-gain gear-fx" :class="{ small: (wornGain.get(g.id) ?? 0) > 0 }">
                      <span v-for="(t, i) in gearEffectTexts(g)" :key="i">{{ t }}</span>
                    </span>
                  </div>
                  <!-- ⚠️ ICÔNES SEULES, mais chacune garde son `title`/`aria-label` complet :
                     le libellé disparaît de l'écran, jamais du lecteur d'écran ni de
                     l'infobulle. Le prix de vente y passe aussi — et la confirmation le
                     redit avant de valider, donc rien ne se vend sans l'avoir vu. -->
                  <div class="gear-actions-row">
                    <!-- ⬆️ Ascension : proposée seulement quand la pièce BUTE sur son ★5 ; la
                       raison d'un refus est dans le titre, et redite avant de payer. -->
                    <!-- ✨ Éveil : sur la pièce GARDÉE seulement (la plus avancée du modèle encore sous le maximum) ;
                       le nombre dit combien de doublons libres attendent. -->
                    <button
                      v-if="awakenOf(g)"
                      type="button"
                      class="gear-btn ascend"
                      :disabled="busy"
                      :title="`Éveiller en fondant un doublon (${awakenOf(g)!.spare} libre${awakenOf(g)!.spare > 1 ? 's' : ''})`"
                      :aria-label="`Éveiller (${awakenOf(g)!.spare})`"
                      @click="doAwaken(g)"
                    >
                      ✨{{ awakenOf(g)!.spare }}
                    </button>
                    <button
                      v-if="gearAscent(g)"
                      type="button"
                      class="gear-btn ascend"
                      :class="{ blocked: !!gearAscent(g)!.block }"
                      :disabled="busy"
                      :title="gearAscent(g)!.title"
                      :aria-label="gearAscent(g)!.title"
                      @click="doAscendGear(g)"
                    >
                      ⬆️
                    </button>
                    <button
                      type="button"
                      class="gear-btn equip"
                      :disabled="busy"
                      :title="ownerOf(g) ? 'Changer de porteur' : 'Confier à un champion'"
                      :aria-label="ownerOf(g) ? 'Changer de porteur' : 'Confier à un champion'"
                      @click="stockEquip = g"
                    >
                      🗡️
                    </button>
                    <button
                      type="button"
                      class="gear-btn"
                      :class="{ active: g.locked }"
                      :title="g.locked ? 'Déverrouiller' : 'Verrouiller'"
                      :aria-label="g.locked ? 'Déverrouiller' : 'Verrouiller'"
                      @click="toggleGearLock(g)"
                    >
                      {{ g.locked ? '🔒' : '🔓' }}
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </template>
        </template>
        <!-- 📖 LA COLLECTION (demandé : « voir ce qu'on a ou pas et leur rareté »). La même
           galerie que le Codex (un seul composant) : elle vit AUSSI ici parce que c'est
           au Panthéon qu'on invoque, donc là qu'on veut voir ce qui manque. -->
      </template>

      <div class="g-actions">
        <q-btn flat no-caps label="Fermer" @click="emit('close')" />
      </div>
    </q-card>
  </q-dialog>

  <!-- ── FICHE D'UN AVENTURIER ──────────────────────────────────────────────
         Tout ce que le vivier ne peut pas montrer sans devenir illisible.
         ⚠️ Toujours PAS de niveau : c'est la règle posée à la conception (« un aventurier
         de manga »). Le rang et la barre disent où il en est ; le nombre, jamais. -->
  <q-dialog :model-value="!!detailAdv" position="bottom" @update:model-value="detailAdv = null">
    <q-card v-if="detailAdv" class="guild-card d-sheet">
      <!-- EN-TÊTE : qui il est, son rang, où il est. Le reste vit dans trois BLOCS
           (statistiques · équipement · compétences) — demandé : les stats prenaient toute
           la fiche, on ne savait plus où regarder. -->
      <div class="d-hero">
        <span class="d-hero-emo">{{ titleOf(detailAdv)?.emoji ?? '🧑' }}</span>
        <div class="d-hero-main">
          <div class="d-hero-name font-display">{{ detailAdv.name }}</div>
          <!-- 🏅 CE QU'IL EST : la rareté tirée, qui ne bouge jamais.
               ⚠️ Le titre n'est repris QUE s'il n'est pas son nom — `advTitle` rend le NOM
               d'un champion, donc cette ligne répétait le titre affiché juste au-dessus. -->
          <div class="d-sub">
            <b :style="{ color: nomColor(detailAdv) }">{{ nomOf(detailAdv) }}</b>
            <template v-if="subOf(detailAdv)"> · {{ subOf(detailAdv) }}</template>
            · {{ advShapeLabel(statWeights(detailAdv)) }}
            <!-- ✨ L'ÉVEIL : jusqu'à +48 % de stats — touchable, il s'explique. -->
            <template v-if="awkOf(detailAdv)">
              ·
              <button type="button" class="d-awk" @click="showAwakenInfo(detailAdv)">
                ✨ Éveil {{ awkOf(detailAdv) }}/{{ AWAKEN.max }} ⓘ
              </button>
            </template>
          </div>
        </div>
        <span class="d-hero-rank" :style="{ '--c': rankOf(detailAdv).color }">
          <span>{{ rankOf(detailAdv).emoji }} {{ rankOf(detailAdv).name }}</span>
          <small>{{ stars(rankOf(detailAdv).star) }}</small>
        </span>
      </div>
      <div
        class="d-state"
        :class="{ hurt: !!hurtOf(detailAdv), away: !hurtOf(detailAdv) && !!busyOf(detailAdv) }"
      >
        <template v-if="hurtOf(detailAdv)">
          🛏️ à l'infirmerie · {{ leftOf(hurtOf(detailAdv)) }}
        </template>
        <template v-else-if="busyOf(detailAdv)">
          🐫 en route · {{ leftOf(busyOf(detailAdv)) }}{{ walkHurt(detailAdv) }}
        </template>
        <template v-else>✅ disponible</template>
      </div>

      <!-- ── 📊 STATISTIQUES ── la puissance d'abord (le verdict), puis ses trois piliers.
           Une ascension possible s'y lit DIRECTEMENT, en vert à côté de chaque valeur :
           l'ancien tableau avant → après doublait les stats et prenait la moitié de la fiche. -->
      <section class="d-blk">
        <div class="d-blk-t">📊 Statistiques</div>
        <div class="d-pow">
          <span class="d-pow-val font-display"
            >⚔️ <CountUp :value="powerOf(detailAdv)" :format="(n: number) => fmtChampPow(n, showK)"
          /></span>
          <span v-if="ascentRow('pow')" class="d-up">
            → {{ fmtChampPow(ascentRow('pow')!.a, showK) }}
          </span>
        </div>
        <div class="d-pow-gain">
          <template v-if="pairBonusOf(detailAdv) > 0">
            dont +{{ fmtChampPow(pairBonusOf(detailAdv), showK) }} grâce à son équipement
          </template>
          <template v-else>sans équipement qui compte</template>
        </div>
        <div class="d-stats">
          <div v-for="s in statTiles" :key="s.key" class="d-stat">
            <span class="d-stat-emo">{{ s.emoji }}</span>
            <span class="d-stat-val font-display">{{ champStat(s.v, showK) }}</span>
            <span class="d-stat-lab">{{ s.label }}</span>
            <span v-if="ascentRow(s.key)" class="d-stat-up">
              → {{ champStat(ascentRow(s.key)!.a, showK) }}
            </span>
          </div>
        </div>
        <div class="d-prog">
          <div class="adv-bar" :title="barTitle(detailAdv)">
            <span
              class="adv-fill"
              :style="{ width: Math.round(progressOf(detailAdv) * 100) + '%' }"
            />
          </div>
          <span class="d-prog-pct">{{ Math.round(progressOf(detailAdv) * 100) }} %</span>
        </div>

        <!-- 📘 LES TOMES D'EXPÉRIENCE : de la progression, donc rangés avec elle. -->
        <template v-if="detailTomes.length">
          <div class="d-sec">📘 Tomes d’expérience</div>
          <div class="d-tomes">
            <button
              v-for="t in detailTomes"
              :key="t.id"
              type="button"
              class="d-tome"
              :class="{ banked: t.banked }"
              :disabled="busy"
              :title="tomeTitle(t)"
              @click="doTome(detailAdv, t)"
            >
              <span class="d-tome-xp">+{{ t.xp.toLocaleString('fr-FR') }} XP</span>
              <span class="d-tome-gain">{{ tomeGain(t) }}</span>
              <span class="d-tome-n">×{{ t.count }}</span>
            </button>
          </div>
        </template>
      </section>

      <!-- ⬆️ L'ASCENSION : le rang qu'il gagne, ce qu'elle coûte, le bouton. Ce qu'elle
           CHANGE se lit en vert dans le bloc des stats juste au-dessus.
           ⚠️ La raison d'un refus vient de `ascensionBlocker`, la règle du store. -->
      <section v-if="detailAscent" class="d-blk d-ascent" :class="{ ready: !detailAscent.block }">
        <div class="d-blk-t">⬆️ Ascension</div>
        <div class="da-ranks">
          <span class="da-rank" :style="{ '--c': detailAscent.rankBefore.color }">
            {{ detailAscent.rankBefore.emoji }} {{ detailAscent.rankBefore.name }}
            <small>{{ stars(detailAscent.rankBefore.star) }}</small>
          </span>
          <span class="da-arrow">→</span>
          <span class="da-rank to" :style="{ '--c': detailAscent.rankAfter.color }">
            {{ detailAscent.rankAfter.emoji }} {{ detailAscent.rankAfter.name }}
            <small>{{ detailAscent.rankAfter.stars }}</small>
          </span>
        </div>
        <p class="da-note">
          <template v-if="detailAscent.gained">
            Il récupère aussitôt l’expérience gardée en réserve à ★★★★★ (gains en vert ci-dessus).
          </template>
          <template v-else>
            Pas d’expérience en réserve : ses stats ne bougent pas tout de suite, mais il reprend sa
            progression jusqu’à ★★★★★ {{ detailAscent.rankAfter.name }}.
          </template>
        </p>
        <div class="da-cost">
          <span class="da-c" :class="{ short: detailAscent.sealsShort }">
            🔱 {{ detailAscent.have }}/{{ detailAscent.cost.seals }} sceau{{
              detailAscent.cost.seals > 1 ? 'x' : ''
            }}
          </span>
          <span class="da-c" :class="{ short: detailAscent.goldShort }">
            🪙 {{ detailAscent.cost.gold.toLocaleString('fr-FR') }}
          </span>
        </div>
        <p v-if="detailAscent.block" class="d-ascent-why">
          {{ ASCENSION_BLOCK_LABEL[detailAscent.block] }}
        </p>
        <q-btn
          unelevated
          no-caps
          class="d-ascent-btn"
          color="primary"
          text-color="dark"
          label="Faire l’ascension"
          :disable="!!detailAscent.block || busy"
          @click="doAscend(detailAdv)"
        />
      </section>

      <!-- ── 🗡️ ÉQUIPEMENT ── ses 4 emplacements, une pièce par métier : elles viennent du
           tirage, et le sélecteur filtre par lignée et rareté de classe (`canWearAdvGear`). -->
      <section class="d-blk">
        <div class="d-blk-t">
          🗡️ Équipement
          <span class="d-blk-n"
            >{{ detailGearSlots.filter((s) => s.piece).length }}/{{ detailGearSlots.length }}</span
          >
        </div>
        <div class="d-gear">
          <button
            v-for="s in detailGearSlots"
            :key="s.slot"
            type="button"
            class="d-gear-slot"
            :class="{ empty: !s.piece }"
            @click="onGearCell(detailAdv, s.slot)"
          >
            <span class="dg-emo"
              ><AdvGearArt :model="s.model">{{ s.emoji }}</AdvGearArt></span
            >
            <span class="dg-name" :style="s.color ? { color: s.color } : {}">{{ s.name }}</span>
            <!-- Rang et stat principale : on voit ce qu'il porte sans ouvrir le sélecteur. -->
            <RankStarBadge v-if="s.piece" class="dg-rsb" v-bind="advGearRankStar(s.piece)" />
            <span v-if="s.stat" class="dg-stat">{{ s.stat }}</span>
            <GearStarBar v-if="s.piece" class="dg-bar" :g="s.piece" thin />
            <!-- Ce que la pièce APPORTE : la stat seule ne se compare pas d'une pièce à
                 l'autre (des dégâts contre de la réduction) et ne dit pas son assiette. -->
            <span v-if="(detailGearGain.get(s.slot) ?? 0) > 0" class="dg-gain"
              >⚔️ +{{ fmtChampPow(detailGearGain.get(s.slot) ?? 0, showK) }}</span
            >
          </button>
        </div>
        <!-- ⬆️ L'ascension d'une pièce, seulement quand elle est POSSIBLE. Même règle et
             même geste (`gearAscent` / `doAscendGear`) que la tuile du stock. -->
        <div v-if="detailGearAscents.length" class="d-gear-asc">
          <button
            v-for="x in detailGearAscents"
            :key="x.piece.id"
            type="button"
            class="d-gear-asc-btn"
            :disabled="busy"
            @click="doAscendGear(x.piece)"
          >
            ⬆️ {{ x.piece.name }} → {{ x.rank.emoji }} {{ x.rank.name }}
            <span class="d-gear-asc-cost"
              >⚜️ {{ x.cost.seals }} · 🪙 {{ x.cost.gold.toLocaleString('fr-FR') }}</span
            >
          </button>
        </div>
      </section>

      <!-- ── 🪬 COMPÉTENCES ── les runes posées (champion), sinon le parcours et ce que
           ses classes lui ont appris (aventurier d'avant la bascule). -->
      <section class="d-blk">
        <div class="d-blk-t">
          🪬 Compétences
          <span v-if="detailAdv.championId" class="d-blk-n"
            >{{ advRuneSkills(detailAdv).length }}/{{ advSkillSlots(detailAdv) }}</span
          >
        </div>
        <SkillRunesPanel
          v-if="detailAdv.championId"
          :adv="detailAdv"
          :stock="runeBank.skills.length"
        />

        <!-- ⚠️ LE PARCOURS : chaque promotion était un choix DÉFINITIF, et c'est le seul
             endroit où relire la suite de choix qui a fait cet aventurier. -->
        <template v-if="pathOf(detailAdv).length">
          <div class="d-sec">🧭 Parcours</div>
          <div class="d-path">
            <span v-for="(c, i) in pathOf(detailAdv)" :key="i" class="d-step">
              {{ c.emoji }} {{ c.label }}
            </span>
          </div>
        </template>

        <!-- ⚠️ Une compétence apprise DEUX FOIS n'est pas listée deux fois : elle monte
             d'un NIVEAU, et son effet suit. -->
        <template v-if="!detailAdv.championId && rolesOf(detailAdv).length">
          <div class="d-sec">🐫 En expédition</div>
          <div class="d-perks">
            <span v-for="s in rolesOf(detailAdv)" :key="s.what" class="d-perk">
              {{ ADV_ROLE_LABEL[s.what] }}
              <b v-if="s.level > 1" class="d-lvl">Nv {{ s.level }}</b>
            </span>
          </div>
        </template>

        <template v-if="!detailAdv.championId && sigLabelsOf(detailAdv).length">
          <div class="d-sec">⚔️ Au combat</div>
          <div class="d-perks">
            <span v-for="s in sigLabelsOf(detailAdv)" :key="s.label" class="d-perk sig">
              {{ s.label }}
              <b v-if="s.level > 1" class="d-lvl">Nv {{ s.level }}</b>
            </span>
          </div>
        </template>

        <p
          v-if="
            !detailAdv.championId && !rolesOf(detailAdv).length && !sigLabelsOf(detailAdv).length
          "
          class="g-note"
        >
          Ni rôle d’expédition ni signature — de la stat brute.
        </p>
      </section>

      <!-- ── 📓 CARNET DE VOCATION ── un axe de progression qui ne passe pas par l'XP. -->
      <section v-if="detailAdv.championId" class="d-blk">
        <button type="button" class="d-voc" @click="vocationFor = detailAdv.id">
          <span class="d-voc-emo" aria-hidden="true">📓</span>
          <span class="d-voc-main">
            <b>Carnet de vocation</b>
            <small>{{ vocationLine(detailAdv) }}</small>
          </span>
          <span aria-hidden="true">›</span>
        </button>
      </section>

      <div class="g-actions">
        <q-btn flat no-caps label="Fermer" @click="detailAdv = null" />
      </div>
    </q-card>
  </q-dialog>

  <VocationSheet
    :model-value="!!vocationFor"
    :adv-id="vocationFor"
    @update:model-value="vocationFor = null"
  />

  <!-- ── À QUI CONFIER CETTE PIÈCE ? (depuis le stock) ─────────────────────
       ⚠️ Seuls ceux qui PEUVENT la porter sont proposés (`canWearAdvGear` : son métier,
       rang de sa classe) — les autres sont comptés, par raison. -->
  <q-dialog :model-value="!!stockEquip" position="bottom" @update:model-value="stockEquip = null">
    <q-card v-if="stockEquip && stockEquipRows" class="guild-card">
      <div class="g-head">
        <div class="g-title font-display">
          <AdvGearArt :model="advGearModelOf(stockEquip)">{{ stockEquip.emoji }}</AdvGearArt>
          <span :style="{ color: advGearBadge(stockEquip).color }">{{ stockEquip.name }}</span>
        </div>
        <button class="iconbtn" aria-label="Fermer" @click="stockEquip = null">✕</button>
      </div>
      <p class="g-note">
        {{ lineageLabel(stockEquip.lineage) }} · {{ advGearBadge(stockEquip).label }} ·
        {{ gearEffectTexts(stockEquip).join(' · ') }}
      </p>
      <p class="g-note">{{ GAIN_NOTE }}</p>
      <button v-if="ownerOf(stockEquip)" class="cta ghost" :disabled="busy" @click="unequipStock">
        Retirer à {{ ownerOf(stockEquip)?.name }}
      </button>
      <p v-if="!stockEquipRows.rows.length" class="g-note">
        Personne ne peut la porter pour l’instant.
      </p>
      <p v-if="stockEquipRows.hidden" class="g-note dim">{{ stockEquipRows.hidden }}</p>
      <button
        v-for="r in stockEquipRows.rows"
        :key="r.a.id"
        type="button"
        class="d-pick"
        :class="{ here: r.here }"
        :disabled="busy || r.here"
        @click="equipStock(r.a)"
      >
        <span class="d-pair-emo">{{ titleOf(r.a)?.emoji ?? '🧑' }}</span>
        <span class="d-pair-main">
          <span class="d-pair-name">
            <b>{{ r.a.name }}</b>
            <span class="d-train" :style="{ color: rankOf(r.a).color }">{{
              rankOf(r.a).name
            }}</span>
          </span>
          <span class="d-pair-sub">{{
            r.wearing ? 'porte ' + r.wearing : 'emplacement vide'
          }}</span>
          <span class="d-gain" :class="{ neg: r.power < r.cur }">
            ⚔️ {{ fmtChampDelta(r.cur, r.power, showK) }}
          </span>
        </span>
      </button>
      <div class="g-actions"><q-btn flat no-caps label="Fermer" @click="stockEquip = null" /></div>
    </q-card>
  </q-dialog>

  <!-- ── SÉLECTEUR DE PIÈCE D'ÉQUIPEMENT ───────────────────────────────────
       ⚠️ Seules les pièces permises pour SON métier et SA classe sont listées
       (`advGearOptions` : `canWearAdvGear`) — le reste est compté, par raison. -->
  <q-dialog :model-value="!!gearPick" position="bottom" @update:model-value="gearPick = null">
    <q-card v-if="gearRows" class="guild-card">
      <div class="g-head">
        <div class="g-title font-display">🗡️ Sa pièce</div>
        <button class="iconbtn" aria-label="Fermer" @click="gearPick = null">✕</button>
      </div>
      <p class="g-note">Pièces permises pour son métier et sa classe.</p>
      <p class="g-note">{{ GAIN_NOTE }}</p>
      <button v-if="gearHereId" class="cta ghost" @click="pickGear(null)">Retirer la pièce</button>
      <p v-if="!gearPool.length" class="g-note">
        Aucune pièce en stock — elles viennent du tirage du Panthéon.
      </p>
      <p v-else-if="!gearRows.rows.length" class="g-note">Aucune pièce disponible pour lui.</p>
      <p v-if="gearHidden" class="g-note dim">{{ gearHidden }}</p>
      <button
        v-for="r in gearRows.rows"
        :key="r.g.id"
        type="button"
        class="d-pick"
        :class="{ here: gearHereId === r.g.id }"
        @click="pickGear(r.g.id)"
      >
        <span class="d-pair-emo"
          ><AdvGearArt :model="advGearModelOf(r.g)">{{ r.g.emoji }}</AdvGearArt></span
        >
        <RankStarBadge class="gear-rsb" v-bind="advGearRankStar(r.g)" />
        <span class="d-pair-main">
          <span class="d-pair-name">
            <b :style="{ color: r.color }">{{ r.g.name }}</b>
            <span v-if="r.g.awaken" class="d-train awk">✨{{ r.g.awaken }}</span>
          </span>
          <GearStarBar :g="r.g" />
          <span v-for="(t, i) in r.texts" :key="i" class="d-gain">{{ t }}</span>
          <span class="d-gain" :class="{ neg: r.power < gearRows.curPower }">
            ⚔️ {{ fmtChampDelta(gearRows.curPower, r.power, showK) }}
          </span>
        </span>
      </button>
      <div class="g-actions"><q-btn flat no-caps label="Fermer" @click="gearPick = null" /></div>
    </q-card>
  </q-dialog>

  <!-- 📊 LA FEUILLE D'UNE PIÈCE (v0.1129, demandé : « au clic sur la pièce, partout ») :
       son rang, ses étoiles, son avancement vers l'étoile suivante et ce qui la fait
       avancer. ⚠️ Toujours pas de niveau affiché. -->
  <q-dialog :model-value="!!gearInfo" position="bottom" @update:model-value="gearInfo = null">
    <q-card v-if="gearInfoPiece" class="guild-card">
      <div class="g-head">
        <div class="g-title font-display">🗡️ {{ gearInfoPiece.name }}</div>
        <button class="iconbtn" aria-label="Fermer" @click="gearInfo = null">✕</button>
      </div>
      <div class="gi-top">
        <span class="d-pair-emo gi-art"
          ><AdvGearArt :model="advGearModelOf(gearInfoPiece)">{{
            gearInfoPiece.emoji
          }}</AdvGearArt></span
        >
        <RankStarBadge class="gear-rsb" v-bind="advGearRankStar(gearInfoPiece)" />
        <span class="d-pair-main">
          <span class="d-pair-sub gear-meta">
            <span class="d-rk" :style="{ '--rk': advGearBadge(gearInfoPiece).color }">{{
              advGearBadge(gearInfoPiece).label
            }}</span>
            <span>{{ lineageLabel(gearInfoPiece.lineage) }}</span>
            <span v-if="gearInfoPiece.awaken" class="d-train awk"
              >✨{{ gearInfoPiece.awaken }}</span
            >
          </span>
          <span class="d-gain gear-fx">
            <span v-for="(t, i) in gearEffectTexts(gearInfoPiece)" :key="i">{{ t }}</span>
          </span>
        </span>
      </div>
      <GearStarBar class="gi-bar" :g="gearInfoPiece" big />
      <p class="g-note">
        {{ gearInfoStatus }}
        <template v-if="gearInfoWearer"> · Porteur : {{ gearInfoWearer.name }}</template>
      </p>
      <p v-if="gearInfoWearer && (wornGain.get(gearInfoPiece.id) ?? 0) > 0" class="gi-power">
        <span class="font-display"
          >⚔️ +{{ fmtChampPow(wornGain.get(gearInfoPiece.id) ?? 0, showK) }}</span
        >
        de puissance pour {{ gearInfoWearer.name }}
      </p>
      <!-- ⬆️ L'ascension, là où l'on touche la pièce (signalé : « je vois la flèche mais en
           cliquant sur l'item je ne vois rien pour le up »). Affichée dès ★★★★★ ; bloquée, elle
           reste touchable et dit pourquoi (`doAscendGear`), comme la tuile du stock. -->
      <button
        v-if="gearInfoAscent"
        type="button"
        class="d-gear-asc-btn gi-asc"
        :class="{ blocked: !!gearInfoAscent.block }"
        :disabled="busy"
        @click="doAscendGear(gearInfoPiece)"
      >
        ⬆️ Ascension → {{ gearInfoAscent.rank.emoji }} {{ gearInfoAscent.rank.name }}
        <span class="d-gear-asc-cost"
          >⚜️ {{ gearInfoAscent.have }}/{{ gearInfoAscent.cost.seals }} · 🪙
          {{ gearInfoAscent.cost.gold.toLocaleString('fr-FR') }}</span
        >
      </button>
      <p v-if="gearInfoAscent?.block" class="g-note">
        {{ GEAR_ASCENSION_BLOCK_LABEL[gearInfoAscent.block] }}
      </p>
      <div class="g-actions">
        <q-btn
          v-if="gearInfo?.advId && gearInfo.slot"
          flat
          no-caps
          label="🔁 Changer de pièce"
          @click="gearInfoChange"
        />
        <q-btn flat no-caps label="Fermer" @click="gearInfo = null" />
      </div>
    </q-card>
  </q-dialog>

  <!-- ⬆️ L'ASCENSION D'UNE PIÈCE, AVANT → APRÈS (v0.1136 ; demandé : « que ça fasse de
       l'effet de up les items »). Même lecture que celle d'un champion : le RANG gagné, ce
       que ça CHANGE, ce que ça COÛTE. ⚠️ L'« après » vient de `ascendAdvGear` — la fonction
       que le store applique — et la puissance du porteur de `adventurerGearPower` : l'aperçu
       ne peut pas annoncer autre chose que ce que le bouton fera. -->
  <q-dialog :model-value="!!gearAscPreview" @update:model-value="ascGearId = null">
    <q-card v-if="gearAscPreview" class="guild-card ga-card">
      <div class="g-head">
        <div class="g-title font-display">⬆️ Ascension</div>
        <button class="iconbtn" aria-label="Fermer" @click="ascGearId = null">✕</button>
      </div>
      <div class="ga-piece">
        <span class="d-pair-emo gi-art"
          ><AdvGearArt :model="advGearModelOf(gearAscPreview.g)">{{
            gearAscPreview.g.emoji
          }}</AdvGearArt></span
        >
        <b>{{ gearAscPreview.g.name }}</b>
      </div>
      <div class="da-ranks">
        <span class="da-rank" :style="{ '--c': gearAscPreview.from.color }">
          {{ gearAscPreview.from.emoji }} {{ gearAscPreview.from.name }}
        </span>
        <span class="da-arrow">→</span>
        <span class="da-rank to" :style="{ '--c': gearAscPreview.to.color }">
          {{ gearAscPreview.to.emoji }} {{ gearAscPreview.to.name }}
        </span>
      </div>
      <div v-if="gearAscPreview.powGain > 0" class="ga-pow">
        <span class="ga-pow-lab">⚔️ {{ gearAscPreview.wearer }}</span>
        <span class="font-display ga-pow-b">{{
          fmtChampPow(gearAscPreview.powBefore, showK)
        }}</span>
        <span class="da-arrow">→</span>
        <span class="font-display ga-pow-a">{{ fmtChampPow(gearAscPreview.powAfter, showK) }}</span>
        <span class="ga-pow-d font-display">+{{ fmtChampPow(gearAscPreview.powGain, showK) }}</span>
      </div>
      <div class="ga-fx">
        <template v-for="(r, i) in gearAscPreview.rows" :key="i">
          <span class="ga-fx-b">{{ r.b }}</span>
          <span class="da-arrow">→</span>
          <span class="ga-fx-a">{{ r.a }}</span>
        </template>
      </div>
      <p class="da-note">Son éveil ✨ est conservé.</p>
      <div class="da-cost">
        <span class="da-c">
          ⚜️ {{ gearAscPreview.have }}/{{ gearAscPreview.cost.seals }} sceau{{
            gearAscPreview.cost.seals > 1 ? 'x' : ''
          }}
          {{ gearAscPreview.to.name }}
        </span>
        <span class="da-c">🪙 {{ gearAscPreview.cost.gold.toLocaleString('fr-FR') }}</span>
      </div>
      <q-btn
        unelevated
        no-caps
        class="d-ascent-btn"
        color="primary"
        text-color="dark"
        label="Faire l’ascension"
        :disable="busy"
        @click="confirmAscendGear"
      />
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
// Le panneau de la Guilde : le vivier, son rang, sa BARRE, le recrutement et les
// promotions. ⚠️ On n'affiche JAMAIS le niveau d'un aventurier — seulement son rang et
// l'avancement vers l'étoile suivante. C'est la règle posée dès la conception (« un
// aventurier de manga »), et c'est aussi ce qui rend la barre indispensable.
import { isGouffreId } from '@/lib/gouffre';
import { computed, onUnmounted, ref, watch } from 'vue';
import { useQuasar } from 'quasar';
import { showAwakenInfo } from '@/composables/useAwakenInfo';
import { useAutoUpSettings } from '@/composables/useAutoUp';
import { useAuthStore } from '@/stores/auth';
import { useCharacterStore } from '@/stores/character';
import SkillRunesPanel from '@/components/SkillRunesPanel.vue';
import VocationSheet from '@/components/VocationSheet.vue';
import { bestVetTitle } from '@/lib/vocation';
import { tomeChoices, type TomeChoice } from '@/lib/xpTome';
import { SUPPLIES } from '@/lib/supplies';
import { emptyBank } from '@/lib/runeBank';
import {
  ADV_STARS,
  advGradeBadge,
  advRank,
  advRankProgress,
  advStatus,
  ADV_STATUSES,
  ADV_STATUS_LABEL,
  type AdvStatus,
  advTitle,
  advClass,
  advRoleLevels,
  advSignatureLevels,
  advStats,
  advRuneSkills,
  advSkillSlots,
  groupByGrade,
  advShapeLabel,
  ADV_ROLE_LABEL,
  ADV_SIGNATURE_LABEL,
  type Adventurer,
} from '@/lib/adventurers';
import { CHARACTER_RANKS, characterRank, rankStarStr } from '@/lib/characterRank';
import {
  GEAR_ASCENSION_BLOCK_LABEL,
  ASCENSION_BLOCK_LABEL,
  championAscentOffer,
  emptySeals,
  gearAscentOffer,
  gearAscensionPossible,
  readyAscensionIds,
} from '@/lib/ascension';
import {
  AWAKEN,
  ascendAdventurer,
  advAtInfirmary,
  advAwaken,
  advSubtitle,
  advWalkingHurt,
  engageCap,
} from '@/lib/adventurers';
import { GRADE_COLOR, GRADE_LABEL } from '@/data/champions';
import { adventurerPowers, adventurerGearPower, autoAdvGear, equipThenMerge } from '@/lib/raid';
import {
  champPowSum,
  champShowK,
  champStat,
  fmtChampDelta,
  fmtChampPow,
  realGearTexts,
} from '@/lib/champDisplay';
import CountUp from '@/components/CountUp.vue';
import AdventurerPortrait from '@/components/AdventurerPortrait.vue';
import AdvGearArt from '@/components/AdvGearArt.vue';
import RankStarBadge from '@/components/RankStarBadge.vue';
import GearStarBar from '@/components/GearStarBar.vue';
import { escortCombatant, refChampionAdv, type EscortKit } from '@/lib/caravan';
import {
  ADV_GEAR_SLOTS,
  advGearBadge,
  advGearRankStar,
  advGearStatus,
  advGearWearerOf,
  ascendAdvGear,
  compareAdvGear,
  groupGearByGrade,
  advGearCells,
  advGearModelOf,
  advGearOptions,
  advLooks,
  canWearAdvGear,
  pendingAdvGear,
  lineageOf,
  wornGear,
  ADV_GEAR_AWAKEN,
  advGearAwakenPlan,
  advGearReservedFor,
  wornGearIds,
  countAssignedGear,
  advGearNextRank,
  type AdvGear,
  type AdvGearCell,
  type AdvGearSlot,
  type AdvLook,
  type Lineage,
} from '@/lib/advGear';

const props = defineProps<{
  open: boolean;
  /** Quelle feuille : le vivier ou le stock d'équipement. Défaut : vivier. */
  section?: 'champions' | 'gear';
  /** Ouvre directement la fiche de ce champion (retour de mission « prêt pour l'ascension »). */
  focusId?: string | null;
  /** Niveau du joueur : il règle l'ÉCHELLE D'AFFICHAGE des champions (`champShowK`). */
  playerLevel?: number;
}>();
const emit = defineEmits<{ close: [] }>();
const $q = useQuasar();
const auth = useAuthStore();
const char = useCharacterStore();
// ⚙️ Montées automatiques allumées (Base › Réglages › Automatisation) : leurs boutons manuels
// disparaissent d'ici — le jeu les fait tout seul.
const { settings: autoUp } = useAutoUpSettings();
/** 🏅 L'échelle d'affichage des champions (`champDisplay.ts`) — AFFICHAGE SEUL. */
const showK = computed(() => champShowK(props.playerLevel ?? 1));

// ── 🗡️ CE QU'UN CHAMPION PORTE : son équipement, et rien d'autre ─────────────────
// ⚠️ Plus de compagnon ni de talent (v0.996, décision de l'utilisateur : « on les garde
// pour le héros uniquement »). Ce qu'ils apportaient est rendu dans sa base de stats.
/** Le contexte d'équipement. ⚠️ UN seul objet pour la puissance ET l'aperçu : deux
 *  copies finiraient par ne pas retenir les mêmes pièces. */
const compCtx = computed<EscortKit>(() => ({ advGear: char.row?.adv_gear?.stock ?? [] }));
/** ⚔️ Puissances calculées par la LIB (`combatPower`, celle du héros) — jamais ici. La
 *  version NUE sert à dire ce que l'équipement ajoute. */
const powers = computed(() => adventurerPowers(char.advList, compCtx.value));
/** Ce qui attend un porteur, pour tout le vivier — lu par les PORTRAITS et par l'aperçu du
 *  BOUTON, donc une seule et même réponse à « y a-t-il à armer ? ». Deux calculs finiraient
 *  par se contredire : une case en appel et un bouton muet, ou l'inverse.
 *  ⚠️ Déclarée AVANT ses lecteurs : un `computed` lirait une source déclarée plus bas sans
 *  broncher, mais l'ordre du fichier doit rester évident (zone morte temporelle, v0.910). */
const gearPending = computed(() => pendingAdvGear(char.advList, compCtx.value.advGear));
const barePowers = computed(() => adventurerPowers(char.advList));
const powerOf = (a: Adventurer) => powers.value.get(a.id) ?? 0;
const pairBonusOf = (a: Adventurer) => powerOf(a) - (barePowers.value.get(a.id) ?? 0);
/** L'avertissement des sélecteurs. ⚠️ Écrit UNE fois : deux copies mot pour mot se
 *  reformulent séparément, et l'une des deux finit par mentir. */
const GAIN_NOTE = 'Les gains listés sont ce que le champion en tire.';
/** ⚠️ Le store REFUSE ce qui est impossible : on affiche son message plutôt que d’en
 *  réécrire un second qui pourrait diverger. */
async function pair(fn: (uid: string) => Promise<unknown>) {
  const uid = auth.user?.id;
  if (!uid || busy.value) return;
  busy.value = true;
  try {
    await fn(uid);
  } catch (e) {
    $q.notify({ type: 'negative', message: (e as Error).message });
  } finally {
    busy.value = false;
  }
}
/** Ce que l'équipement au mieux ferait, AVANT de toucher : le MÊME plan que le store
 *  (`autoAdvGear`) sur le même contexte, et le gain de puissance du vivier. ⚠️ Un plan,
 *  jamais deux calculs : si l'aperçu recalculait à sa façon, il pourrait finir par
 *  annoncer autre chose que ce que le bouton fait. */
const autoPreview = computed(() => {
  const advs = char.advList;
  const ctx = compCtx.value;
  const gearPlan = autoAdvGear(advs, ctx);
  let changes = 0;
  for (const a of advs) {
    const g = gearPlan.get(a.id) ?? {};
    if (ADV_GEAR_SLOTS.some((s) => (g[s] ?? null) !== (a.gear?.[s] ?? null))) changes++;
  }
  // ⚠️ CE QUI MANQUAIT : « il y a du monde à ARMER ». Le gain seul ne le dit pas — une
  // pièce peut attendre pendant que le gain reste modeste, et un emplacement vide se lisait
  // alors comme une panne de l'auto-équipement.
  const pending = [...gearPending.value.values()].reduce((n, slots) => n + slots.length, 0);
  return { changes, pending };
});
/** ⚔️ Le bandeau en tête du vivier : la somme de ce que les portraits AFFICHENT. */
const rosterPowerTotal = computed(() => champPowSum(roster.value.map(powerOf), showK.value));
/** Puissance totale du vivier — la somme de ce que chaque portrait affiche. */
const rosterPower = () =>
  [...adventurerPowers(char.advList, compCtx.value).values()].reduce((s, p) => s + p, 0);

// ── 🗡️ SON ÉQUIPEMENT : 4 emplacements (arme/armure/accessoire/relique), propres à SON métier ──
// ⚠️ Distinct du compagnon et du talent : ces pièces vivent dans un STOCK séparé
// (`char.advGearStock`), pas dans le sac du héros, et sont plafonnées par la RARETÉ DE
// SA CLASSE (`canWearAdvGear`) — même règle que les deux autres, appliquée par le store.
const gearPick = ref<{ advId: string; slot: AdvGearSlot } | null>(null);
const gearPickAdv = computed(() =>
  gearPick.value ? char.advList.find((a) => a.id === gearPick.value!.advId) : undefined,
);
/** Le contexte du sélecteur : celui du panneau. Il ne dépend plus de l'horloge (plus de
 *  fatigue de compagnon), donc le tick ne recalcule pas les lignes. */
const gearPickCtx = compCtx;
/** Qui porte quoi, RÈGLES APPLIQUÉES (`wornGear`, identique à ce que le combat lit) —
 *  pour la fiche, où une pièce devenue invalide (rang dépassé, prise par un autre) doit
 *  se lire comme un emplacement VIDE, pas comme portée. */
const gearWorn = computed(() => wornGear(char.advList, char.advGearStock));
/** 🖼️ L'apparence de TOUT le vivier, équipement porté compris (`advLooks`, v0.865) — un
 *  seul calcul au niveau du panneau, qui ne dépend ni de `now` ni du rendu d'un portrait. */
const looks = computed(() => advLooks(char.advList, char.advGearStock));
function lookOf(a: Adventurer): AdvLook {
  // Le portrait itère sur `rosterGroups`, dérivé de `char.advList` : l'entrée existe toujours.
  return looks.value.get(a.id) ?? { profile: 'polyvalent', gear: {}, weaponKind: 'lame' };
}
/** Les 4 cases de chaque aventurier (portrait 2×2 ET fiche), calculées par la lib
 *  (`advGearCells`) sur ce que `wornGear` retient — un seul calcul pour tout le vivier,
 *  sans dépendance à l'horloge du panneau. */
const gearCells = computed(
  () =>
    new Map(
      char.advList.map((a) => [
        a.id,
        // ⚠️ Un seul `pendingAdvGear` pour tout le vivier : recalculé par aventurier, il
        // relirait le stock entier à chaque portrait.
        advGearCells(a, gearWorn.value.get(a.id) ?? [], gearPending.value.get(a.id) ?? []),
      ]),
    ),
);
function gearCellsOf(a: Adventurer): AdvGearCell[] {
  return gearCells.value.get(a.id) ?? advGearCells(a, []);
}
const detailGearSlots = computed(() => {
  const a = detailAdv.value;
  if (!a) return [];
  // La stat de la case, en valeur réelle pour CE champion.
  return gearCellsOf(a).map((c) => (c.piece ? { ...c, stat: gearEffectTexts(c.piece, a)[0] } : c));
});
/** ⬆️ Les pièces PORTÉES par ce champion dont l'ascension est permise tout de suite. */
const detailGearAscents = computed(() =>
  detailGearSlots.value.flatMap((c) => {
    if (!c.piece) return [];
    const x = gearAscent(c.piece);
    return x && !x.block ? [{ piece: c.piece, rank: x.rank, cost: x.cost }] : [];
  }),
);
/** 🗡️ Les stats d'une pièce EN VALEUR RÉELLE (`realGearTexts`) : dégâts et PV en ce qu'ils
 *  ajoutent à un champion, à l'échelle d'affichage. Pour `forAdv` si donné (la candidate d'un
 *  sélecteur), sinon pour son PORTEUR, sinon pour un champion de référence de ton niveau.
 *  ⚠️ Le combattant NU de chacun est calculé une fois par changement du vivier. */
const baseCombatants = computed(
  () => new Map(char.advList.map((a) => [a.id, escortCombatant([a], a.name)])),
);
const refBase = computed(() => {
  const a = refChampionAdv(Math.max(1, props.playerLevel ?? 1));
  return escortCombatant([a], a.name);
});
const wearerByGear = computed(() => {
  const out = new Map<string, string>();
  for (const [advId, list] of gearWorn.value) for (const g of list) out.set(g.id, advId);
  return out;
});
function gearEffectTexts(g: AdvGear, forAdv?: Adventurer): string[] {
  const id = forAdv?.id ?? wearerByGear.value.get(g.id);
  const base = (id && baseCombatants.value.get(id)) || refBase.value;
  return realGearTexts(g, base, showK.value);
}
/** Ce que l'aventurier vaudrait avec CETTE pièce à CET emplacement — calculé par
 *  `adventurerGearPower` (le MÊME arbitre que `pairBonusOf`, `combatPower` sur les
 *  paires du vivier complet), mais SANS recalculer la puissance de tout le monde à
 *  chaque candidate : `gearRows` en appelle une fois PAR LIGNE. */
function gearPowerFor(a: Adventurer, slot: AdvGearSlot, gearId: string): number {
  return adventurerGearPower(char.advList, a, slot, gearId, gearPickCtx.value);
}
const gearPool = computed(() => char.advGearStock);
const gearChoice = computed(() => {
  const p = gearPick.value;
  const a = gearPickAdv.value;
  return p && a ? advGearOptions(a, char.advList, gearPool.value, p.slot) : null;
});
const gearRows = computed(() => {
  const p = gearPick.value;
  const c = gearChoice.value;
  const a = gearPickAdv.value;
  if (!p || !c || !a) return null;
  return {
    // ⚠️ MÊME contexte figé (`gearPickCtx`) que les candidates ci-dessous — jamais
    // `powerOf(a)` (qui lit `powers.value`, donc `now.value`) : sinon `gearRows` resterait
    // accroché au tick de 30 s par CE seul champ, et toutes les lignes recalculeraient
    // leur puissance à chaque battement pendant que la feuille reste ouverte. La pièce déjà
    // en place (`a.gear?.[p.slot]`) donne la puissance ACTUELLE par le même chemin.
    curPower: adventurerGearPower(char.advList, a, p.slot, a.gear?.[p.slot], gearPickCtx.value),
    otherLineage: c.otherLineage,
    tooRare: c.tooRare,
    taken: c.taken,
    // Même ordre que le stock (`compareAdvGear`) : rareté, rang, étoiles, éveil.
    rows: [...c.options].sort(compareAdvGear).map((g) => ({
      g,
      color: advGearBadge(g).color,
      texts: gearEffectTexts(g, a),
      power: gearPowerFor(a, p.slot, g.id),
    })),
  };
});
/** Ce que le sélecteur écarte, par raison — jamais en silence. */
const gearHidden = computed(() => {
  const c = gearChoice.value;
  if (!c) return '';
  const p: string[] = [];
  if (c.otherLineage) p.push(`${c.otherLineage} pour un autre métier`);
  if (c.tooRare) p.push(`${c.tooRare} trop rare${c.tooRare > 1 ? 's' : ''} pour sa classe`);
  if (c.taken) p.push(`${c.taken} portée${c.taken > 1 ? 's' : ''} par un autre`);
  return p.length ? `Masqués : ${p.join(' · ')}.` : '';
});
/** La pièce ACTUELLEMENT assignée à cet emplacement, brute (pas `wornGear`) : le
 *  sélecteur ne propose déjà que ce qui est valide pour lui, donc c'est le même id. */
const gearHereId = computed(() => {
  const p = gearPick.value;
  const a = gearPickAdv.value;
  return p && a ? (a.gear?.[p.slot] ?? null) : null;
});
// ── 📊 LA FEUILLE D'UNE PIÈCE (v0.1129) ──
// `advId`/`slot` présents = ouverte depuis une case d'un champion : elle propose alors de
// changer la pièce (ce que la case faisait directement avant).
const gearInfo = ref<{ gearId: string; advId?: string; slot?: AdvGearSlot } | null>(null);
const gearInfoPiece = computed(() =>
  gearInfo.value ? char.advGearStock.find((g) => g.id === gearInfo.value!.gearId) : undefined,
);
/** Celui qui la porte VRAIMENT (`wornGear`, la règle qui la fait apprendre). */
const gearInfoWearer = computed(() =>
  gearInfoPiece.value
    ? (advGearWearerOf(gearInfoPiece.value.id, char.advList, char.advGearStock) ?? undefined)
    : undefined,
);
const gearInfoStatus = computed(() =>
  gearInfoPiece.value ? advGearStatus(gearInfoPiece.value, gearInfoWearer.value?.level) : '',
);
const gearInfoAscent = computed(() =>
  gearInfoPiece.value ? gearAscent(gearInfoPiece.value) : null,
);
/** Toucher une case : une pièce portée ouvre SA feuille, une case vide le sélecteur. */
function onGearCell(a: Adventurer, slot: AdvGearSlot) {
  const worn = (gearWorn.value.get(a.id) ?? []).find((g) => g.slot === slot);
  if (worn) gearInfo.value = { gearId: worn.id, advId: a.id, slot };
  else gearPick.value = { advId: a.id, slot };
}
function gearInfoChange() {
  const i = gearInfo.value;
  gearInfo.value = null;
  if (i?.advId && i.slot) gearPick.value = { advId: i.advId, slot: i.slot };
}

function pickGear(id: string | null) {
  const p = gearPick.value;
  if (!p) return;
  gearPick.value = null;
  void pair((uid) => char.setAdvGear(uid, p.advId, p.slot, id));
}

// ── 🗂️ ONGLETS ──
const guildTab = ref<'roster' | 'stock'>(props.section === 'gear' ? 'stock' : 'roster');
// ⚠️ La feuille d'équipement ne montre QUE le stock ; celle des champions ne le montre
// plus (il a sa tuile). Suivi à chaque ouverture : le composant reste monté.
watch(
  () => [props.section, props.open] as const,
  ([sec]) => {
    if (sec === 'gear') guildTab.value = 'stock';
    else if (guildTab.value === 'stock') guildTab.value = 'roster';
  },
);

// ── 🗡️ LE STOCK — équiper / verrouiller une pièce d'aventurier (plus de vente, demandé) ──
// ⚠️ Même politique que le sac du héros : 🔒 protège des deux, une pièce PORTÉE
// (`Adventurer.gear`, BRUT — même lecture que `dropAdvGear` côté store) ne se cède pas.
/** Le stock, par LETTRE (S, A, B), puis du rang le plus haut au plus bas, puis par
 *  emplacement. */
const stockSorted = computed(() => [...char.advGearStock].sort(compareAdvGear));
/** Ce qu'on regarde dans le stock : ce qui attend preneur, ce qui est confié, ou `null`
 *  pour tout, ou les pièces à ★5 (`'asc'`). « Portées » par DÉFAUT (demandé le 2026-09-27) :
 *  c'est l'équipement de ses champions qu'on vient regarder. */
const stockTab = ref<'free' | 'worn' | 'asc' | null>('worn');
// ⚠️ LA PARTITION SUIT `ownerOf`, LE PRÉDICAT DÉJÀ EN PLACE DANS CET ÉCRAN (`Adventurer.gear`
// brut), et pas `wornGear` (ce que le COMBAT retient). C'est lui qui décide déjà de la ligne
// « portée par X » et du blocage de la vente : s'en écarter ferait tomber une pièce dans
// « Disponibles » tout en l'y affichant « portée par X » avec son bouton vendre grisé.
const stockWorn = computed(() => stockSorted.value.filter((g) => !!ownerOf(g)));
const stockFree = computed(() => stockSorted.value.filter((g) => !ownerOf(g)));
/** ⬆️ Les pièces qui PEUVENT monter de rang, payables ou non : à ★5 de leur rang ET dont le
 *  porteur (sinon le meilleur de la lignée) sait porter le rang suivant — demandé par
 *  l'utilisateur. Même règle que la boule du Panthéon (`gearAscensionPossible`). */
const stockAsc = computed(() =>
  stockSorted.value.filter((g) => gearAscensionPossible(g, char.advList, char.advGearStock)),
);
const stockShown = computed(() => {
  if (stockTab.value === null) return stockSorted.value;
  return { worn: stockWorn, free: stockFree, asc: stockAsc }[stockTab.value].value;
});
/** Ce qu'on affiche, rangé par lettre (S, A, B) — les mêmes séparateurs que le vivier. */
const stockGroups = computed(() => groupGearByGrade(stockShown.value));
/** Combien de pièces libres que PERSONNE ne peut porter (métier absent, ou classe trop
 *  basse). Rare par construction — une pièce forgée l'est pour une cible, et le butin de
 *  siège est plafonné à ce que le vivier porte — mais pas impossible. */
const stockOrphans = computed(
  () => stockFree.value.filter((g) => !char.advList.some((a) => canWearAdvGear(a, g))).length,
);
/** La pièce du stock qu'on est en train de confier. */
const stockEquip = ref<AdvGear | null>(null);
/** Qui peut la porter, avec ce qu'il y gagnerait (même arbitre que le sélecteur par case,
 *  même contexte). */
const stockEquipRows = computed(() => {
  const g = stockEquip.value;
  if (!g) return null;
  let otherLineage = 0;
  let tooRare = 0;
  const rows = [];
  for (const a of char.advList) {
    if (lineageOf(a) !== g.lineage) {
      otherLineage++;
      continue;
    }
    if (!canWearAdvGear(a, g)) {
      tooRare++;
      continue;
    }
    const curId = a.gear?.[g.slot];
    const wearing = curId ? char.advGearStock.find((x) => x.id === curId)?.name : undefined;
    rows.push({
      a,
      here: curId === g.id,
      wearing,
      cur: adventurerGearPower(char.advList, a, g.slot, curId, gearPickCtx.value),
      power: adventurerGearPower(char.advList, a, g.slot, g.id, gearPickCtx.value),
    });
  }
  rows.sort((x, y) => y.power - y.cur - (x.power - x.cur));
  const p: string[] = [];
  if (tooRare)
    p.push(`${tooRare} de son métier dont la classe est trop basse — promeus-les d’abord`);
  if (otherLineage) p.push(`${otherLineage} d’un autre métier`);
  return { rows, hidden: p.length ? `Masqués : ${p.join(' · ')}.` : '' };
});
function equipStock(a: Adventurer) {
  const g = stockEquip.value;
  if (!g) return;
  stockEquip.value = null;
  void pair((uid) => char.setAdvGear(uid, a.id, g.slot, g.id));
}
function unequipStock() {
  const g = stockEquip.value;
  const owner = g ? ownerOf(g) : undefined;
  if (!g || !owner) return;
  stockEquip.value = null;
  void pair((uid) => char.setAdvGear(uid, owner.id, g.slot, null));
}
const gearOwnerOf = computed(() => {
  const m = new Map<string, Adventurer>();
  for (const a of char.advList)
    for (const slot of ADV_GEAR_SLOTS) {
      const id = a.gear?.[slot];
      if (id) m.set(id, a);
    }
  return m;
});
function ownerOf(g: AdvGear): Adventurer | undefined {
  return gearOwnerOf.value.get(g.id);
}
function lineageLabel(l: Lineage): string {
  return advClass(l)?.label ?? l;
}
function toggleGearLock(g: AdvGear) {
  void pair((uid) => char.toggleAdvGearLock(uid, g.id));
}

const busy = ref(false);
const now = ref(Date.now());
// ⚠️ NETTOYÉE au démontage. Posée au niveau du setup et jamais arrêtée, elle continuait de
// battre après la fermeture du panneau en retenant la ref ET le composant — exactement la
// fuite corrigée sur la carte d’expédition en v0.732, jamais répercutée ici.
const clock = setInterval(() => (now.value = Date.now()), 30_000);
onUnmounted(() => clearInterval(clock));

const roster = computed(() => char.advList);

// ── 🔎 FILTRE PAR ÉTAT (demandé) : qui peut partir, qui est sur la route, qui se soigne ──
// ⚠️ `null` = tous. Le filtre ne RANGE rien de lui-même : il lit `statusOf`, donc la même
// règle que le cadre coloré et que la ligne d'état — les trois ne peuvent pas se contredire.
const rosterFilter = ref<AdvStatus | null>(null);
/** Combien dans chaque catégorie — affiché sur chaque puce, et c'est ce qui permet de ne
 *  proposer QUE les catégories peuplées (une puce « 0 » n'apprend rien et prend la place). */
const rosterCounts = computed(() => {
  const m = new Map<AdvStatus, number>();
  for (const a of roster.value) m.set(statusOf(a), (m.get(statusOf(a)) ?? 0) + 1);
  return m;
});
const rosterChips = computed(() => ADV_STATUSES.filter((s) => rosterCounts.value.get(s)));
const rosterShown = computed(() =>
  rosterFilter.value === null
    ? roster.value
    : roster.value.filter((a) => statusOf(a) === rosterFilter.value),
);
/** Ce qu'on affiche, rangé par lettre puis rang/étoiles (`groupByGrade`) — le filtre
 *  d'état s'applique AVANT le rangement. La lib COPIE : `advList` garde l'ordre du
 *  vivier, dont dépendent d'autres règles. */
const rosterGroups = computed(() => groupByGrade(rosterShown.value, powerOf));
// ⚠️ Un filtre qui ne montre plus rien (le dernier convoi est rentré) se lit comme un vivier
// vide : on retombe sur « Tous » dès que la catégorie choisie se vide.
watch(rosterChips, (chips) => {
  if (rosterFilter.value && !chips.includes(rosterFilter.value)) rosterFilter.value = null;
});
const pantheonLevel = computed(() => char.pantheonLevel);
/** ⬆️ Qui peut monter de rang TOUT DE SUITE (champions et pièces) — la même règle que
 *  l'anneau vert du Panthéon sur la Base (`readyAscensions`). ⚠️ Sans elle, on entrait dans
 *  un Panthéon allumé sans que rien ne dise qui (signalé par l'utilisateur). */
const ascReady = computed(() =>
  readyAscensionIds(char.advList, char.advGearStock, {
    pantheonLevel: pantheonLevel.value,
  }),
);
const ascChampions = computed(() => roster.value.filter((a) => ascReady.value.champions.has(a.id)));
/** ⚠️ `engageCap`, JAMAIS une copie de sa formule : l'écran doit annoncer exactement ce
 *  que le jeu applique (c'est `advUnavailableReason` qui met au banc au-delà). */
const maxRoster = computed(() => engageCap(pantheonLevel.value));
const rankOf = (a: Adventurer) => advRank(a);
/** ⚠️ La rareté NOMINALE — ce qu'on a tiré. C'est elle qu'un gacha doit montrer, et elle
 *  parle la langue de la RARETÉ (Commun → Primordial), pas celle des rangs : un champion
 *  porte les DEUX échelles et les nommer pareil les confond (v0.962). */
const nomOf = (a: Adventurer) => advGradeBadge(a).label;
const nomColor = (a: Adventurer) => advGradeBadge(a).color;
const titleOf = (a: Adventurer) => advTitle(a);
/** Son rang d'Éveil — 0 pour un legacy, qui n'a pas de doublons. */
const awkOf = (a: Adventurer) => advAwaken(a);
/** Sa classe, ou rien quand elle répète son nom — la règle vit en lib, parce que le
 *  portrait du vivier pose exactement la même question. */
const subOf = (a: Adventurer) => advSubtitle(a);
const progressOf = (a: Adventurer) => advRankProgress(a);
// ⚠️ Elle annonçait la PROMOTION, qui n’existe plus (v0.951) : un champion ne se promeut
// pas, ce sont ses DOUBLONS qui le réveillent. Elle dit donc ce qu’elle montre vraiment —
// l’avancée vers l’étoile suivante, le seul retour visible puisque le niveau reste caché.
const barTitle = (a: Adventurer) =>
  progressOf(a) >= 1
    ? `Au sommet de son rang — ${stars(ADV_STARS)}`
    : 'Avancée vers l’étoile suivante';
const stars = (s: number) => rankStarStr(s);
/** Sa CATÉGORIE (lib) : ce qui range, ce qui colore le cadre et ce que le filtre compte.
 *  ⚠️ DÉCLARÉE EN `function`, donc HISSÉE — et ce n'est pas cosmétique : le `watch` qui
 *  surveille les catégories peuplées évalue sa source DÈS LE SETUP, bien avant cette
 *  ligne. En `const`, on tombait en zone morte temporelle (`ReferenceError`), le panneau
 *  ne se montait plus et « Voir mes aventuriers » ne faisait plus rien. Ni le typecheck,
 *  ni le build, ni le smoke ne voient une TDZ à travers une closure. */
function statusOf(a: Adventurer) {
  return advStatus(a, now.value);
}
const busyOf = (a: Adventurer) => ((a.busyUntil ?? 0) > now.value ? a.busyUntil! : 0);
// 🏥 L'infirmerie ne commence qu'à l'ARRIVÉE à la base (`advAtInfirmary`).
const hurtOf = (a: Adventurer) => (advAtInfirmary(a, now.value) ? a.hurtUntil! : 0);
/** 🤕 « rentre blessé » : encore en route, la convalescence l'attend à l'arrivée. */
const walkHurt = (a: Adventurer) => (advWalkingHurt(a, now.value) ? ' · 🤕 rentre blessé' : '');
/** Ce qu’il fait en ce moment, en une ligne.
 *  ⚠️ DÉRIVÉ de `advStatus` (donc de `advUnavailableReason`, la source unique) : cette
 *  fonction refaisait la règle avec un ordre à elle, et le filtre l’aurait contredite.
 *  ⚠️ L’ORDRE VIENT DE LA SOURCE, jamais d’ici : deux vérités sur le même écran valent
 *  moins qu’un ordre d’étiquetage légèrement différent (v0.808). */
function stateOf(a: Adventurer): string {
  switch (statusOf(a)) {
    case 'busy':
      return `🐫 en route · ${leftOf(busyOf(a))}${walkHurt(a)}`;
    case 'hurt':
      return `🛏️ à l’infirmerie · ${leftOf(hurtOf(a))}`;
    case 'posted':
      return isGouffreId(a.posted) ? '🕳️ campe au Gouffre' : '🏰 posté sur un point de contrôle';
    default:
      return '✅ disponible';
  }
}
// ── Fiche d'un aventurier ──
const detailAdv = ref<Adventurer | null>(null);
/** 📓 Le champion dont on ouvre le carnet de vocation (ouvert par-dessus sa fiche). */
const vocationFor = ref<string | null>(null);
/** Le sous-titre de la tuile du carnet : le titre gagné, sinon ce qui reste à dépenser. */
function vocationLine(shown: Adventurer): string {
  // La fiche garde l'objet ouvert : on relit le vivier pour ne pas afficher un compte périmé.
  const a = char.advList.find((x) => x.id === shown.id) ?? shown;
  const t = bestVetTitle([a]);
  const n = a.vocation?.nodes.length ?? 0;
  const parts = [
    n ? `${n} nœud${n > 1 ? 's' : ''} acquis` : 'Aucun nœud acquis',
    ...(t ? [`${t.emoji} ${t.label}`] : []),
  ];
  return parts.join(' · ');
}
// ⬆️ Ouverture ciblée : la fiche porte le bloc d'ascension. Suivi à chaque ouverture — le
// composant reste monté entre deux. Un id qui ne désigne plus personne n'ouvre rien.
watch(
  () => [props.focusId, props.open] as const,
  ([id, open]) => {
    if (!id || !open) return;
    const a = char.advList.find((x) => x.id === id);
    if (a) detailAdv.value = a;
  },
  { immediate: true },
);
// 🔄 Les feuilles ouvertes gardent une COPIE de l'aventurier / de la pièce : après une
// ascension, un éveil ou un changement d'équipement, le store relit sa ligne mais la fiche
// affichait encore l'état d'avant (signalé : « remettre à jour l'affichage une fois l'item
// monté »). On les relit donc par id à chaque changement du vivier ou du stock.
watch(
  () => [char.advList, char.advGearStock] as const,
  ([advs, stock]) => {
    if (detailAdv.value) detailAdv.value = advs.find((x) => x.id === detailAdv.value!.id) ?? null;
    if (stockEquip.value)
      stockEquip.value = stock.find((x) => x.id === stockEquip.value!.id) ?? null;
  },
);
/** ⬆️ L'ascension à proposer — seulement quand son XP BUTE sur la fin de son rang (★★★★★),
 *  sinon le bloc serait une promesse lointaine qui encombre la fiche. */
function ascentOf(a: Adventurer) {
  // ⚠️ La même offre que le bouton de l'animation de progression (`championAscentOffer`).
  const o = championAscentOffer(a, {
    pantheonLevel: pantheonLevel.value,
    seals: char.row?.seals ?? emptySeals(),
    gold: char.row?.gold ?? 0,
  });
  return o ? { rank: CHARACTER_RANKS[o.next]!, cost: o.cost, have: o.have, block: o.block } : null;
}
/** ⬆️ CE QUE L'ASCENSION CHANGE, avant → après (demandé : « montrer le changement de stat »).
 *  ⚠️ L'« après » est calculé par `ascendAdventurer` — la fonction que le store applique —
 *  puis passé par les MÊMES calculs que la fiche (`advStats`, `adventurerPowers` avec son
 *  équipement) : l'aperçu ne peut pas annoncer autre chose que ce que le bouton fera.
 *  Un seul calcul pour tout le bloc, au lieu de rappeler `ascentOf` à chaque ligne. */
const detailAscent = computed(() => {
  const a = detailAdv.value;
  const s = a ? ascentOf(a) : null;
  if (!a || !s) return null;
  const after = ascendAdventurer(a, pantheonLevel.value, char.heroLevel);
  const list = char.advList.map((x) => (x.id === a.id ? after : x));
  const powAfter = adventurerPowers(list, compCtx.value).get(a.id) ?? 0;
  const sb = advStats(a);
  const sa = advStats(after);
  const rows = [
    { key: 'pow', emoji: '⚔️', label: 'Combat', b: powerOf(a), a: powAfter },
    { key: 'p', emoji: '💪', label: 'Puissance', b: sb.puissance, a: sa.puissance },
    { key: 'e', emoji: '❤️', label: 'Endurance', b: sb.endurance, a: sa.endurance },
    { key: 'g', emoji: '⚡', label: 'Agilité', b: sb.agilite, a: sa.agilite },
  ];
  // Le rang OUVERT s'affiche dès l'ascension (`advRank`), même sans XP en réserve : l'aperçu
  // et la fiche d'après disent donc la même chose.
  const ra = advRank(after);
  const rankAfter = { name: ra.name, emoji: ra.emoji, color: ra.color, stars: stars(ra.star) };
  return {
    ...s,
    rows,
    rankBefore: advRank(a),
    rankAfter,
    // ⚠️ Niveau CACHÉ (règle de conception) : on dit seulement s'il récupère de l'XP gardée.
    gained: after.level > a.level,
    goldShort: (char.row?.gold ?? 0) < s.cost.gold,
    sealsShort: s.have < s.cost.seals,
  };
});
/** La ligne « après ascension » d'une stat — `null` sans ascension ou si rien ne bouge :
 *  on n'affiche un gain que s'il y en a un. */
function ascentRow(key: string) {
  const r = detailAscent.value?.rows.find((x) => x.key === key);
  return r && r.a > r.b ? r : null;
}
/** Les trois piliers de la fiche, dans l'ordre des emojis du jeu (💪 ❤️ ⚡). */
const statTiles = computed(() => {
  const a = detailAdv.value;
  if (!a) return [];
  const st = advStats(a);
  return [
    { key: 'p', emoji: '💪', label: 'Puissance', v: st.puissance },
    { key: 'e', emoji: '❤️', label: 'Endurance', v: st.endurance },
    { key: 'g', emoji: '⚡', label: 'Agilité', v: st.agilite },
  ];
});
/** ⬆️ L'ascension d'une PIÈCE — même patron que celle d'un champion. `null` tant qu'elle
 *  n'est pas à ★5 : un bouton qui promettrait une échéance lointaine encombrerait la tuile. */
function gearAscent(g: AdvGear) {
  if (autoUp.value.gear) return null;
  const o = gearAscentOffer(g, {
    advs: char.advList,
    stock: char.advGearStock,
    seals: char.row?.seals ?? emptySeals(),
    gold: char.row?.gold ?? 0,
  });
  if (!o) return null;
  const rank = CHARACTER_RANKS[o.next]!;
  const price = `⚜️ ${o.have}/${o.cost.seals} · 🪙 ${o.cost.gold.toLocaleString('fr-FR')}`;
  return {
    rank,
    cost: o.cost,
    block: o.block,
    have: o.have,
    title: o.why
      ? `Ascension vers ${rank.name} — ${o.why} (${price})`
      : `Ascension vers ${rank.name} (${price})`,
  };
}
/** ✨ Le plan d'éveil — affiché seulement sur la pièce GARDÉE, sinon chaque exemplaire du
 *  modèle porterait le même bouton et on ne saurait pas lequel monte. */
function awakenOf(g: AdvGear) {
  if (autoUp.value.merge) return null;
  const plan = advGearAwakenPlan(g, char.advGearStock, char.advList);
  return plan && plan.keep.id === g.id ? plan : null;
}
function doAwaken(g: AdvGear) {
  const plan = awakenOf(g);
  if (!plan) return;
  const aw = Math.max(g.awaken ?? 0, plan.consume.awaken ?? 0) + 1;
  $q.dialog({
    title: `✨ Éveiller ${g.name}`,
    message: `Un doublon (${rankStarStr(characterRank(plan.consume.level).star)}) est fondu. ${g.name} passe à l’éveil ${aw} : +${Math.round(AWAKEN.perStep * 100)} % sur ses stats.`,
    cancel: true,
  }).onOk(() => {
    void pair(async (uid) => {
      const err = await char.awakenGear(uid, g.id);
      if (err) throw new Error(err);
    });
  });
}
/** 🗡️ Ce que « Tout retirer » ferait. ⚠️ LA MÊME RÈGLE que le geste (`stripAdvGear` lit
 *  la même primitive), sans exécuter le geste : appeler `stripAdvGear` ici clonerait tout
 *  le vivier pour afficher un entier.
 *  ⚠️ Ce nombre ne coïncide PAS forcément avec le chip « 🗡️ Portées » juste au-dessus, qui
 *  compte les pièces DU STOCK ayant un porteur : un id qui ne désigne plus rien est compté
 *  ici et pas là-bas. Les deux sont justes, ils ne répondent pas à la même question. */
const stockWornCount = computed(() => countAssignedGear(char.advList));
/** ✨ Ce que « Équiper et fusionner » ferait. ⚠️ La MÊME fonction que le geste : l'aperçu
 *  ne peut pas promettre autre chose que ce que le bouton fait. Ne dépend pas de l'horloge
 *  du panneau — il ne se recalcule qu'au changement du stock ou du vivier. */
const mergePreview = computed(() => equipThenMerge(char.advList, compCtx.value));
/** Le bouton unique : s'allume s'il y a quelqu'un à rééquiper OU un doublon à fondre, et
 *  son sous-titre DIT ce qui va se passer — ou pourquoi rien ne se passe. ⚠️ Les doublons
 *  restés « portés » le sont APRÈS l'équipement au mieux : ce sont des pièces que le
 *  meilleur build garde sur le dos d'un champion, pas des pièces à retirer — l'ancien
 *  « retire-les d'abord » était faux, le bouton les aurait aussitôt remises. */
const gearAll = computed(() => {
  const a = autoPreview.value;
  const m = mergePreview.value;
  const can = a.changes > 0 || m.merged > 0;
  const sum = (x: Map<string, number>) => [...x.values()].reduce((t, v) => t + v, 0);
  // Le gain COMPTE la fusion : l'après se mesure sur le vivier équipé ET le stock éveillé.
  const gain =
    sum(adventurerPowers(m.advs, { ...compCtx.value, advGear: m.stock })) - sum(powers.value);
  const parts: string[] = [];
  const pl = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
  if (a.pending) parts.push(pl(a.pending, 'emplacement à armer', 'emplacements à armer'));
  else if (a.changes) parts.push(pl(a.changes, 'champion rééquipé', 'champions rééquipés'));
  if (m.merged) parts.push(pl(m.merged, 'doublon fondu', 'doublons fondus'));
  else if (m.locked) parts.push(`${pl(m.locked, 'doublon', 'doublons')} 🔒 — déverrouille-les`);
  else if (m.worn)
    parts.push(pl(m.worn, 'doublon porté par un champion', 'doublons portés par tes champions'));
  if (!parts.length) parts.push('aucun doublon à fondre');
  return { can, gain, pending: a.pending, sub: parts.join(' · ') };
});
/** 🧩 Pour qui chaque copie libre est gardée (`advGearReservedFor`, la réserve du plan
 *  d'éveil) : id de la pièce → noms. Calculé une fois pour tout le stock. */
const reservedFor = computed(() => {
  const stock = char.advGearStock;
  const advs = char.advList;
  const worn = wornGearIds(advs, stock);
  const out = new Map<string, string>();
  for (const g of stock) {
    const who = advGearReservedFor(g, stock, advs, worn);
    if (who.length) out.set(g.id, who.map((x) => x.name).join(', '));
  }
  return out;
});
function doEquipMerge() {
  const m = mergePreview.value;
  if (!gearAll.value.can) return;
  const run = () =>
    void pair(async (uid) => {
      const before = rosterPower();
      let what: string;
      if (m.merged) {
        const out = await char.awakenAllGear(uid);
        what = `${out.merged} doublon(s) fondu(s)`;
      } else {
        const r = await char.autoAssignGear(uid);
        if (!r) return;
        what = `${r.gear} pièce(s) confiée(s)`;
      }
      const after = rosterPower();
      $q.notify({
        type: 'positive',
        message: `✨ ${what} · puissance du vivier ${fmtChampPow(before, showK.value)} → ${fmtChampPow(after, showK.value)}`,
      });
    });
  // Fondre détruit des pièces : on confirme. Équiper seul est réversible, il part directement.
  if (!m.merged) return run();
  $q.dialog({
    title: '✨ Équiper et fusionner',
    message: `Tes champions sont d’abord équipés au mieux (les choix faits à la main sont remplacés), puis ${m.merged} doublon${m.merged > 1 ? 's' : ''} ${m.merged > 1 ? 'sont fondus' : 'est fondu'} dans l’exemplaire le plus avancé encore sous ✨${ADV_GEAR_AWAKEN.max} de chaque modèle (porté ou non) : +${Math.round(AWAKEN.perStep * 100)} % de stats par cran. Les pièces portées et 🔒 ne sont jamais fondues.`,
    cancel: true,
  }).onOk(run);
}
function doStripGear() {
  if (!stockWornCount.value) return;
  const n = stockWornCount.value;
  $q.dialog({
    title: '🗡️ Tout retirer',
    message: `${n} pièce${n > 1 ? 's' : ''} ${n > 1 ? 'reviennent' : 'revient'} au stock. Rien n’est vendu ni perdu, et « Équiper et fusionner » les redistribue d’un geste.`,
    cancel: true,
  }).onOk(() => {
    void pair(async (uid) => {
      const removed = await char.stripAllAdvGear(uid);
      $q.notify({ type: 'positive', message: `🗡️ ${removed} pièce(s) de retour au stock` });
    });
  });
}
/** ⬆️ Depuis le portrait d'un champion de la liste : même geste que le stock. */
function ascendGearById(id: string) {
  const g = char.advGearStock.find((x) => x.id === id);
  if (g) doAscendGear(g);
}
function doAscendGear(g: AdvGear) {
  const s = gearAscent(g);
  if (!s) return;
  // ⚠️ Bloquée : on DIT pourquoi au lieu de ne rien faire — sur téléphone il n'y a pas de
  // survol, donc le `title` du bouton n'est jamais lu, et un bouton muet se lit comme une panne.
  if (s.block) {
    $q.dialog({
      title: `⬆️ ${g.name} → ${s.rank.emoji} ${s.rank.name}`,
      message: `${GEAR_ASCENSION_BLOCK_LABEL[s.block]} Coût : ${s.cost.seals} sceau(x) d’objet ⚜️ ${s.rank.name} (tu en as ${s.have}) et ${s.cost.gold.toLocaleString('fr-FR')} 🪙.`,
    });
    return;
  }
  ascGearId.value = g.id;
}
const ascGearId = ref<string | null>(null);
const gearAscPreview = computed(() => {
  const g = ascGearId.value ? char.advGearStock.find((x) => x.id === ascGearId.value) : undefined;
  const s = g ? gearAscent(g) : null;
  if (!g || !s) return null;
  const wearer = advGearWearerOf(g.id, char.advList, char.advGearStock) ?? undefined;
  const up = ascendAdvGear(g, wearer?.level ?? 1);
  const upStock = char.advGearStock.map((x) => (x.id === g.id ? up : x));
  const powBefore = wearer
    ? adventurerGearPower(char.advList, wearer, g.slot, g.id, compCtx.value)
    : 0;
  const powAfter = wearer
    ? adventurerGearPower(char.advList, wearer, g.slot, g.id, {
        ...compCtx.value,
        advGear: upStock,
      })
    : 0;
  const tb = gearEffectTexts(g, wearer);
  const ta = gearEffectTexts(up, wearer);
  const from = CHARACTER_RANKS[(advGearNextRank(g) ?? 1) - 1] ?? s.rank;
  return {
    g,
    ...s,
    from,
    to: s.rank,
    wearer: wearer?.name ?? '',
    powBefore,
    powAfter,
    powGain: powAfter - powBefore,
    rows: ta.map((a, i) => ({ b: tb[i] ?? '—', a })),
  };
});
function confirmAscendGear() {
  const p = gearAscPreview.value;
  if (!p) return;
  void pair(async (uid) => {
    // ⬆️ L'animation est jouée par le store (même scène depuis le rapport de mission) ;
    // la Guilde n'y ajoute que le gain de puissance qu'elle sait chiffrer.
    const err = await char.ascendGear(
      uid,
      p.g.id,
      p.powGain > 0
        ? `⚔️ ${fmtChampPow(p.powBefore, showK.value)} → ${fmtChampPow(p.powAfter, showK.value)} (+${fmtChampPow(p.powGain, showK.value)}) pour ${p.wearer}`
        : undefined,
    );
    if (err) throw new Error(err);
    ascGearId.value = null;
  });
}
/** 🪬 La banque de runes du joueur (rappel en tête du vivier, compteur de la fiche). */
const runeBank = computed(() => char.row?.runes ?? emptyBank());
/** 📘 Les tomes qu'on possède, chiffrés pour le champion ouvert (`tomeChoices`, lib). */
const detailTomes = computed<TomeChoice[]>(() =>
  detailAdv.value
    ? tomeChoices(char.row?.supplies ?? {}, detailAdv.value, pantheonLevel.value, char.heroLevel)
    : [],
);
function tomeGain(t: TomeChoice): string {
  if (t.stars > 0) return `+${t.stars} ★`;
  // 🧑‍✈️ Il a rattrapé ton héros : le tome ne lui apprendrait rien (le store refuse de l'ouvrir).
  if (t.lost >= t.xp) return 'au niveau de ton héros : n’apprend plus rien';
  return t.banked ? 'gardé pour plus tard' : 'vers l’étoile suivante';
}
function tomeTitle(t: TomeChoice): string {
  const base = SUPPLIES[t.id].what;
  return t.banked ? `${base} — il bute sur son plafond : l’XP est gardée pour après` : base;
}
function doTome(a: Adventurer, t: TomeChoice) {
  const go = () =>
    void pair(async (uid) => {
      const err = await char.openXpTome(uid, a.id, t.id);
      if (err) throw new Error(err);
      detailAdv.value = char.advList.find((x) => x.id === a.id) ?? null;
    });
  // ⚠️ Un tome qui ne fait pas monter tout de suite se DIT avant d'être consommé.
  if (!t.banked) return go();
  $q.dialog({
    title: `📘 +${t.xp.toLocaleString('fr-FR')} XP pour ${a.name} ?`,
    message:
      'Il bute sur son plafond (Panthéon ou ascension) : l’XP sera gardée et versée quand le plafond se lèvera. Son équipement, lui, apprend tout de suite.',
    cancel: { label: 'Annuler', flat: true },
    ok: { label: 'Ouvrir', color: 'primary', textColor: 'dark' },
  }).onOk(go);
}
function doAscend(a: Adventurer) {
  void pair(async (uid) => {
    const err = await char.ascendChampion(uid, a.id);
    if (err) throw new Error(err);
    // La fiche montre l'aventurier À JOUR (nouveau rang, XP reversée).
    detailAdv.value = char.advList.find((x) => x.id === a.id) ?? null;
    $q.notify({ type: 'positive', message: `⬆️ ${a.name} passe au rang supérieur.` });
  });
}
/** CE QUE CHAQUE PIÈCE PORTÉE APPORTE, en puissance — l'arbitre de tout le jeu.
 *
 *  ⚠️ La case n'affichait que la stat brute (« +1,1 % de vie »), signalée par l'utilisateur
 *  comme illisible : un pourcentage ne dit rien tant qu'on ne connaît pas son assiette, et
 *  il ne se compare pas d'une pièce à l'autre (des dégâts contre de la réduction). Mesuré,
 *  une pièce de rang Bronze vaut ~0,5 % de la puissance de son porteur — le chiffre honnête
 *  est donc l'écart, pas la stat.
 *
 *  ⚠️ Même contexte que le panneau (`compCtx`), qui ne dépend pas de l'horloge. */
const detailCtx = compCtx;
const detailGearGain = computed(() => {
  const a = detailAdv.value;
  const out = new Map<AdvGearSlot, number>();
  if (!a) return out;
  for (const c of detailGearSlots.value) {
    if (!c.piece) continue;
    const withIt = adventurerGearPower(char.advList, a, c.slot, c.piece.id, detailCtx.value);
    const without = adventurerGearPower(char.advList, a, c.slot, undefined, detailCtx.value);
    out.set(c.slot, withIt - without);
  }
  return out;
});
/** ⚔️ Ce que CHAQUE pièce portée apporte à son porteur (avec − sans) — la valeur réelle
 *  d'une pièce, là où « +0,8 % dégâts » ne disait rien (v0.1136, demandé). Même calcul que
 *  la fiche (`detailGearGain`), pour tout le vivier : le stock et la fiche d'une pièce le
 *  lisent. Ne dépend ni de l'horloge ni du rendu : recalculé seulement quand le vivier ou
 *  le stock change. */
const wornGain = computed(() => {
  const out = new Map<string, number>();
  for (const a of char.advList)
    for (const g of gearWorn.value.get(a.id) ?? []) {
      const withIt = adventurerGearPower(char.advList, a, g.slot, g.id, compCtx.value);
      const without = adventurerGearPower(char.advList, a, g.slot, undefined, compCtx.value);
      out.set(g.id, withIt - without);
    }
  return out;
});
/** Les stats ramenées à la FORME attendue par `advShapeLabel` (p/e/a) : on nomme
 *  l'orientation à partir des stats RÉELLES, pas des poids d'une seule classe. */
const statWeights = (a: Adventurer) => {
  const st = advStats(a);
  return { p: st.puissance, e: st.endurance, a: st.agilite };
};
/** Le chemin de classes, dans l'ordre où il a été choisi. ⚠️ On filtre les ids inconnus
 *  plutôt que d'afficher « ? » : une classe retirée du vivier ne doit pas laisser un
 *  trou dans l'histoire d'un aventurier existant. */
const pathOf = (a: Adventurer) => a.path.map((id) => advClass(id)).filter((c) => !!c);
const rolesOf = (a: Adventurer) => advRoleLevels(a);
/** Les signatures NOMMÉES, avec leur niveau. On écarte celles sans libellé plutôt que
 *  d'afficher un code brut : un effet qu'on ne sait pas nommer n'aide personne. */
const sigLabelsOf = (a: Adventurer) =>
  advSignatureLevels(a)
    .map((s) => ({ label: ADV_SIGNATURE_LABEL[s.what], level: s.level }))
    .filter((s): s is { label: string; level: number } => !!s.label);
function leftOf(at: number): string {
  const m = Math.max(0, Math.round((at - now.value) / 60_000));
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`;
}
</script>

<style scoped lang="scss">
/* ── 🧑 FICHE D'UN CHAMPION : en-tête + trois BLOCS (stats · équipement · compétences).
   Demandé : les stats prenaient toute la fiche. Chaque bloc est une carte arrondie,
   en RETRAIT des bords de la feuille (`margin-inline`), sur la teinte `--surface-2`. ── */
.d-sheet {
  max-height: 88vh;
  overflow-y: auto;
}
.d-hero {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0 4px 8px;
}
.d-hero-emo {
  flex: none;
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: 14px;
  font-size: 28px;
  background: var(--surface-2, #2b241b);
  border: 1px solid var(--line);
}
.d-hero-main {
  flex: 1;
  min-width: 0;
}
.d-hero-name {
  font-size: 20px;
  font-weight: 700;
  line-height: 1.15;
  overflow-wrap: anywhere;
}
.d-sub {
  font-size: 12.5px;
  color: var(--dim);
  margin-top: 2px;
}
.d-hero-rank {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 5px 10px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--c) 55%, var(--line));
  background: color-mix(in srgb, var(--c) 12%, transparent);
  color: var(--c);
  font-size: 12.5px;
  font-weight: 700;
  white-space: nowrap;
}
.d-hero-rank small {
  font-size: 10px;
  opacity: 0.9;
}
.d-blk {
  margin: 0 4px 10px;
  padding: 10px 12px 12px;
  border-radius: 14px;
  background: var(--surface-2, #2b241b);
  border: 1px solid var(--line);
}
.d-voc {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 56px;
  padding: 8px 12px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: #1d1913;
  color: var(--text);
  text-align: left;
  cursor: pointer;
}
.d-voc-emo {
  font-size: 26px;
}
.d-voc-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow-wrap: anywhere;
}
.d-voc-main small {
  color: var(--dim);
  font-size: 12.5px;
}
.d-blk-t {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 8px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--dim);
}
.d-blk-n {
  font-family: Oswald, sans-serif;
  font-size: 13px;
  letter-spacing: 0;
  color: var(--text);
}
.d-blk .d-sec:first-child {
  margin-top: 0;
}
.d-pow {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.d-pow-val {
  font-size: 26px;
  line-height: 1.1;
}
.d-up {
  font-family: Oswald, sans-serif;
  font-size: 15px;
  color: var(--d1, #7bc86c);
}
.d-pow-gain {
  font-size: 12px;
  color: var(--dim);
  margin: 2px 0 10px;
}
.d-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.d-stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  min-width: 0;
  padding: 8px 4px;
  border-radius: 12px;
  background: var(--surface);
  border: 1px solid var(--line);
}
.d-stat-emo {
  font-size: 16px;
}
.d-stat-val {
  font-size: 18px;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}
.d-stat-lab {
  font-size: 10.5px;
  color: var(--dim);
}
.d-stat-up {
  font-family: Oswald, sans-serif;
  font-size: 12px;
  color: var(--d1, #7bc86c);
}
.d-prog {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}
.d-prog .adv-bar {
  flex: 1;
  height: 6px;
  margin: 0;
  /* La piste de base a la teinte du bloc : sur lui elle disparaissait. */
  background: var(--surface);
  border: 1px solid var(--line);
}
.d-prog-pct {
  font-size: 11px;
  color: var(--dim);
  font-variant-numeric: tabular-nums;
}
/* L'ascension garde son cadre de couleur : c'est l'action qui attend. */
.d-blk.d-ascent {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, var(--surface-2, #2b241b));
}
.g-full {
  margin-bottom: 10px;
}
.g-auto {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 60px;
  margin: 10px 0 4px;
  padding: 10px 12px;
  border-radius: 14px;
  border: 1px solid color-mix(in srgb, var(--accent) 55%, transparent);
  background:
    radial-gradient(
      120% 140% at 0% 0%,
      color-mix(in srgb, var(--accent) 22%, transparent),
      transparent 60%
    ),
    linear-gradient(135deg, color-mix(in srgb, var(--accent) 10%, var(--surface)), var(--surface));
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.25) inset,
    0 6px 18px -10px color-mix(in srgb, var(--accent) 70%, transparent);
  color: var(--text);
  text-align: left;
  cursor: pointer;
  transition:
    transform 0.12s ease,
    box-shadow 0.2s ease,
    border-color 0.2s ease;
}
/* Un reflet qui passe : l’action a quelque chose à rapporter. */
.g-auto:not(.idle)::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(
    105deg,
    transparent 35%,
    color-mix(in srgb, var(--accent) 22%, transparent) 50%,
    transparent 65%
  );
  transform: translateX(-100%);
  animation: ga-sheen 3.2s ease-in-out infinite;
  pointer-events: none;
}
@keyframes ga-sheen {
  0%,
  55% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(100%);
  }
}
.g-auto:not(:disabled):active {
  transform: scale(0.985);
}
.g-auto:disabled {
  cursor: default;
}
.g-auto:disabled:not(.idle) {
  opacity: 0.6;
}
.ga-ico {
  flex: none;
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  font-size: 19px;
  background: var(--accent);
  color: #15120e;
  box-shadow: 0 0 14px -2px color-mix(in srgb, var(--accent) 75%, transparent);
}
.ga-txt {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.ga-title {
  font-family: Oswald, sans-serif;
  font-size: 16px;
  letter-spacing: 0.02em;
  line-height: 1.1;
}
.ga-sub {
  font-size: 11.5px;
  color: var(--dim);
  line-height: 1.3;
}
.ga-gain {
  flex: none;
  padding: 5px 10px;
  border-radius: 999px;
  font-family: Oswald, sans-serif;
  font-size: 15px;
  color: var(--d1);
  background: color-mix(in srgb, var(--d1) 16%, transparent);
  border: 1px solid color-mix(in srgb, var(--d1) 45%, transparent);
}
.ga-gain small {
  margin-left: 2px;
  font-size: 11px;
}
/* Au repos : rien à faire, donc rien qui attire l’œil. */
.g-auto.idle {
  border-color: var(--line);
  background: var(--surface);
  box-shadow: none;
}
.g-auto.idle .ga-ico {
  background: color-mix(in srgb, var(--d1) 18%, transparent);
  color: var(--d1);
  box-shadow: none;
  font-size: 17px;
}
.g-auto.idle .ga-title {
  color: var(--dim);
}
.ga-note {
  margin-top: 2px;
  text-align: right;
}
@media (prefers-reduced-motion: reduce) {
  .g-auto:not(.idle)::after {
    animation: none;
    display: none;
  }
}
/* ── Fiche d'un aventurier ── */
.adv.hit {
  cursor: pointer;
}
/* ✨ Même teinte que la pastille du Codex : une seule couleur pour l’Éveil. */
.d-awk {
  color: var(--accent);
  font-weight: 700;
  /* Un bouton : on le touche pour savoir ce que veut dire « Éveil ». Cible élargie par
     le padding, compensée par la marge — la ligne ne bouge pas. */
  background: none;
  border: 0;
  font: inherit;
  padding: 6px 4px;
  margin: -6px 0;
  cursor: pointer;
  text-decoration: underline dotted;
  text-underline-offset: 3px;
}
/* Payable tout de suite : le vert « gain » de l'anneau du Panthéon, même signal. */
.d-ascent.ready {
  border-color: var(--d1, #7bc86c);
  background: color-mix(in srgb, var(--d1, #7bc86c) 10%, transparent);
}
.da-ranks {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 8px;
  margin-bottom: 10px;
}
.da-rank {
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--c) 60%, var(--line));
  color: var(--c);
  font-weight: 700;
  font-size: 13px;
  white-space: nowrap;
}
.da-rank small {
  font-size: 10px;
  opacity: 0.85;
}
.da-rank.to {
  background: color-mix(in srgb, var(--c) 16%, transparent);
}
.da-arrow {
  color: var(--dim);
}
.da-note {
  margin: 0 0 8px;
  font-size: 12px;
  color: var(--dim);
}
.da-cost {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.da-c {
  padding: 4px 10px;
  border-radius: 8px;
  border: 1px solid var(--line);
  font-size: 13px;
  font-weight: 600;
}
.da-c.short {
  color: var(--d4);
  border-color: color-mix(in srgb, var(--d4) 55%, var(--line));
}
.d-ascent-why {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--dim);
}
.d-ascent-btn {
  width: 100%;
  min-height: 44px;
  margin-top: 8px;
}
.d-tomes {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
  gap: 6px;
}
.d-tome {
  min-height: 44px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  position: relative;
  padding: 6px 8px;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--accent) 55%, var(--line));
  background: color-mix(in srgb, var(--accent) 10%, transparent);
  color: var(--text);
  text-align: left;
  cursor: pointer;
}
.d-tome.banked {
  border-style: dashed;
  border-color: var(--line);
  background: transparent;
}
.d-tome:disabled {
  opacity: 0.5;
}
.d-tome-xp {
  font-size: 13px;
  font-weight: 700;
}
.d-tome-gain {
  font-size: 11px;
  color: var(--dim);
}
.d-tome-n {
  position: absolute;
  top: 5px;
  right: 7px;
  font-size: 11px;
  color: var(--dim);
}
/* L'état : une pastille sous l'en-tête, teintée comme les portraits du vivier. */
/* L'état : une pastille sous l'en-tête, teintée comme les portraits du vivier. */
.d-state {
  display: inline-flex;
  align-items: center;
  margin: 0 0 12px 4px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  color: var(--d1, #7bc86c);
  background: color-mix(in srgb, var(--d1, #7bc86c) 14%, transparent);
}
.d-state.away {
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 14%, transparent);
}
.d-state.hurt {
  color: var(--d4, #ff6a45);
  background: color-mix(in srgb, var(--d4, #ff6a45) 14%, transparent);
}
.d-state.away {
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 14%, transparent);
}
.d-state.hurt {
  color: var(--d4, #ff6a45);
  background: color-mix(in srgb, var(--d4, #ff6a45) 14%, transparent);
}
.d-pick {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 44px;
  padding: 8px 10px;
  margin-bottom: 6px;
  text-align: left;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 10px;
  color: var(--text);
  cursor: pointer;
}
.d-pick.here {
  border-color: var(--q-primary);
}
/* Indisponible : il reste LISIBLE — on doit pouvoir lire POURQUOI — il n’est
   simplement plus cliquable. Pointillé en plus de l’opacité : la couleur seule ne
   suffit pas. */
.d-pick.barred {
  opacity: 0.55;
  border-style: dashed;
  cursor: default;
}
.d-pair-emo {
  font-size: 22px;
  width: 26px;
  text-align: center;
}
.d-pair-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.d-pair-name {
  font-size: 13.5px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
}
.d-pair-sub {
  font-size: 11.5px;
  color: var(--dim);
}
/* Le GAIN : c’est la seule chose qui départage deux compagnons, donc la seule ligne en
   pleine couleur — le reste (rang, jet, niveau) ne fait que l’expliquer. */
.d-gain {
  font-size: 12px;
  color: var(--text);
}
/* Le rang prend sa couleur de RANK_COLOR, la source unique — pas une 4ᵉ copie des huit
   classes .p-*, qui vivent dans trois autres composants et finiraient par diverger. */
.d-rk {
  font-size: 10px;
  letter-spacing: 0.02em;
  padding: 1px 5px;
  border-radius: 999px;
  color: var(--rk);
  border: 1px solid var(--rk);
  margin-left: 6px;
  white-space: nowrap;
}
/* Un empêchement n’est pas une métadonnée : il se distingue du jet et du niveau. */
.d-pair-sub.warn {
  color: var(--d3, #ffb23f);
}
.d-train {
  font-size: 10.5px;
  color: var(--dim);
  margin-left: 6px;
  white-space: nowrap;
}
.d-sec {
  font-size: 11px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--dim);
  margin: 10px 0 5px;
}
.d-path {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
/* Le parcours se lit comme une SUITE : une flèche entre deux étapes, jamais après la
   dernière (sinon elle promet une classe qui n'existe pas encore). */
.d-step {
  font-size: 12.5px;
}
.d-step + .d-step::before {
  content: '›';
  color: var(--dim);
  margin-right: 6px;
}
.d-perks {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.d-perk {
  font-size: 12px;
  padding: 4px 8px;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: var(--text);
}
.d-perk.sig {
  border-color: var(--accent);
}
/* Le NIVEAU d'une compétence : discret mais lisible — c'est un attribut du libellé,
   pas une seconde information à côté. */
.d-lvl {
  margin-left: 4px;
  color: var(--accent);
  font-family: Oswald, sans-serif;
}
.guild-card {
  background: var(--surface);
  color: var(--text);
  padding: 16px 14px;
  border-radius: 16px 16px 0 0;
  width: 480px;
  max-width: 100vw;
}
.g-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 10px;
}
.g-title {
  font-size: 18px;
  font-weight: 700;
}
.g-count {
  font-size: 13px;
  color: var(--dim);
}
.g-empty,
.g-note {
  font-size: 12.5px;
  color: var(--dim);
  margin: 6px 0 10px;
}
/* Ce qui est masqué, et pourquoi : présent, mais en retrait. */
.g-note.dim {
  font-size: 11.5px;
  font-style: italic;
}
/* Une ligne par aventurier : icône de classe, identité, barre, état. */
.adv {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 9px 0;
  border-top: 1px solid var(--line);
}
.adv.busy {
  opacity: 0.62;
}
/* ⬆️ Le vert « gain » de l'anneau du Panthéon sur la Base : même signal, on le suit. */
.rune-stock {
  margin: 8px 0 12px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface);
}
.rs-note {
  margin-top: 8px;
  font-size: 12px;
  color: var(--dim);
}
.roster-power {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  margin: 8px 0 10px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--accent, #ffd23f) 55%, var(--line));
  background: color-mix(in srgb, var(--accent, #ffd23f) 10%, var(--surface));
}
.rp-label {
  width: 100%;
  font-size: 11.5px;
  letter-spacing: 0.4px;
  text-transform: uppercase;
  color: var(--dim);
}
.rp-value {
  font-size: 26px;
  line-height: 1.1;
  color: var(--accent, #ffd23f);
}
.rp-sub {
  font-size: 12.5px;
  color: var(--dim);
}
.asc-banner {
  margin: 8px 0 12px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--d1, #7bc86c) 60%, var(--line));
  background: color-mix(in srgb, var(--d1, #7bc86c) 12%, var(--surface));
}
.asc-t {
  font-size: 14px;
  color: var(--d1, #7bc86c);
  margin-bottom: 6px;
}
.asc-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.asc-chip {
  min-height: 44px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--d1, #7bc86c) 60%, var(--line));
  background: var(--surface);
  color: var(--text);
  font-weight: 700;
  cursor: pointer;
}
.asc-go {
  color: var(--d1, #7bc86c);
}
.adv-rgroup {
  margin-top: 14px;
}
.adv-rhead {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 4px;
  border-bottom: 1px solid color-mix(in srgb, var(--c) 40%, transparent);
}
.adv-legend {
  margin: 0 0 8px;
  font-size: 11.5px;
  line-height: 1.35;
  color: var(--dim);
}
.adv-rname {
  color: var(--c);
  font-size: 14px;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.adv-rn {
  margin-left: auto;
  color: var(--dim);
  font-size: 12px;
}
.adv-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 10px;
}
@media (min-width: 520px) {
  .adv-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
.adv-rank {
  font-size: 12px;
  white-space: nowrap;
}
.adv-bar {
  position: relative;
  height: 5px;
  margin: 5px 0 3px;
  border-radius: 3px;
  background: var(--surface-2, #1d1913);
  overflow: hidden;
}
.adv-fill {
  display: block;
  height: 100%;
  background: var(--accent);
}
.g-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 10px;
}

/* ── 🗡️ SES 3 EMPLACEMENTS D'ÉQUIPEMENT — sur la fiche ── */
.d-gear {
  /* 2 × 2 (demandé) : sur une ligne, quatre cases de ~75 px coupaient noms et stats. */
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 8px;
}
.d-gear-asc {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 8px;
}
.d-gear-asc-btn {
  min-height: 44px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  border-radius: 10px;
  border: 1px solid var(--accent);
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
  text-align: left;
}
.gi-asc {
  width: 100%;
  margin-top: 8px;
}
.d-gear-asc-btn.blocked {
  opacity: 0.45;
  border-color: var(--line);
  background: transparent;
}
.d-gear-asc-cost {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--dim);
  font-weight: 500;
}
.d-gear-slot {
  position: relative;
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-height: 48px;
  padding: 6px 4px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 10px;
  color: var(--text);
  cursor: pointer;
  text-align: center;
}
/* Illustration agrandie (demandé) : 20 → 48 px ; la case a la place depuis le 2 × 2. */
.dg-emo {
  margin-top: 8px;
  font-size: 48px;
  line-height: 1.1;
}
.dg-name {
  font-size: 10.5px;
  line-height: 1.2;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dg-stat {
  font-size: 9.5px;
  line-height: 1.2;
  max-width: 100%;
  text-align: center;
}
.dg-stat {
  color: var(--dim);
}
/* Le gain de puissance : c'est le verdict, il se lit avant la stat brute. */
.dg-gain {
  font-size: 12.5px;
  font-weight: 700;
  line-height: 1.2;
  color: var(--d1);
}
/* Emplacement vide : lisible, mais en retrait. */
.d-gear-slot.empty .dg-emo,
.d-gear-slot.empty .dg-name {
  opacity: 0.5;
}
/* Le gain de puissance d'une pièce PEUT être négatif (le sélecteur ne filtre pas sur le
   gain, contrairement à « Équiper et fusionner ») — il se lit alors dans le ton d'alerte. */
.d-gain.neg {
  color: var(--d4, #ff6a45);
}

/* 2 colonnes à 344/390 px, 3 dès qu'il y a la place (cockpit, tablette) — `auto-fill` le
   décide seul, sans point de rupture à maintenir. ⚠️ `minmax(0, …)` et non `minmax(148px, …)`
   en 2ᵉ borne : une piste qui refuse de passer sous son contenu fait déborder la grille. */
.gear-stock {
  margin-top: 6px;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(148px, 1fr));
  gap: 8px;
}
.gear-stock-row {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  padding: 7px 8px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 10px;
}
.gear-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 6px;
}
/* CADRE PAR ÉTAT, mêmes teintes que les portraits : jaune = confiée, vert = disponible. */
.gear-stock-row.tone-free {
  --tone-c: var(--d1, #7bc86c);
}
.gear-stock-row.tone-busy {
  --tone-c: var(--accent, #ffd23f);
}
.gear-stock-row[class*='tone-'] {
  border-color: color-mix(in srgb, var(--tone-c) 55%, var(--line));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--tone-c) 14%, transparent);
}
/* 📊 Toucher l'en-tête d'une pièce ouvre sa feuille. */
.gear-stock-top.tap {
  cursor: pointer;
  border-radius: 8px;
}
.gear-stock-top.tap:active {
  background: var(--surface-2, #2b241b);
}
.dg-bar {
  margin-top: 2px;
}
.gi-top {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}
.gi-art {
  font-size: 34px;
}
.gi-bar {
  margin-bottom: 4px;
}
.gear-stock-top {
  display: flex;
  align-items: center;
  gap: 6px;
}
/* Le nom prend toute la place entre l'illustration et le badge, et ne se coupe jamais en
   plein mot : il passe sur deux lignes au plus. */
.gear-stock-top .d-pair-main {
  flex: 1;
}
.gear-stock-top .d-pair-name {
  font-size: 12.5px;
  line-height: 1.2;
}
.gear-stock-top .d-pair-name b {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
}
.gear-stock-body {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
/* 🏅 Le badge rang + étoiles, rangé en haut À DROITE comme sur un portrait de champion. */
.gear-rsb {
  order: 3;
  flex: none;
  width: 34px;
  margin-left: auto;
}
.dg-rsb {
  width: 28px;
}
/* Dans une case de la fiche : le RANG en haut à gauche (demandé), en face de la pastille
   de rareté à droite. Sélecteur plus précis que le `position: relative` du composant. */
.d-gear-slot .dg-rsb {
  position: absolute;
  top: 4px;
  left: 4px;
  width: 26px;
}
/* ⚠️ COLLÉS EN BAS. Les tuiles d'une même rangée sont étirées à la même hauteur par la
   grille ; sans `margin-top: auto` la rangée de boutons suivait le texte, donc les icônes
   flottaient à 4 ou 5 hauteurs différentes selon le nombre de lignes au-dessus. MESURÉ. */
.gear-actions-row {
  display: flex;
  gap: 6px;
  margin-top: auto;
}
/* Le gap du flex suffit : le `margin-left` de `.d-rk` (utile après un nom) décalerait la
   pastille de 6 px et la désalignerait du nom juste au-dessus. */
.gear-meta .d-rk {
  margin-left: 0;
}
/* Un effet par ligne : en pleine largeur chacun tient sur la sienne, et deux effets
   collés sur une même ligne se lisaient comme un seul. */
.gear-power {
  font-size: 17px;
  font-weight: 700;
  color: var(--d1, #7bc86c);
  line-height: 1.1;
}
.gear-fx.small {
  font-size: 10.5px;
  color: var(--dim);
  font-weight: 500;
}
.ga-piece {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
  font-size: 15px;
}
.ga-pow {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px;
  margin: 10px 0;
  padding: 10px 12px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--d1, #7bc86c) 12%, transparent);
}
.ga-pow-lab {
  flex-basis: 100%;
  font-size: 12px;
  color: var(--dim);
}
.ga-pow-b {
  font-size: 20px;
  color: var(--dim);
}
.ga-pow-a {
  font-size: 28px;
  color: var(--text);
}
.ga-pow-d {
  font-size: 18px;
  color: var(--d1, #7bc86c);
  margin-left: auto;
}
.ga-fx {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  gap: 4px 8px;
  align-items: center;
  font-size: 13px;
}
.ga-fx-b {
  color: var(--dim);
}
.ga-fx-a {
  color: var(--d1, #7bc86c);
  font-weight: 700;
}
.gi-power {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--text);
}
.gi-power .font-display {
  font-size: 22px;
  color: var(--d1, #7bc86c);
  margin-right: 4px;
}
.gear-fx {
  display: flex;
  flex-direction: column;
  gap: 1px;
  line-height: 1.25;
  font-weight: 600;
}
/* Le porteur vit maintenant DANS la ligne de méta : `.d-pair-sub.warn` ne l'attrapait
   plus (il est enfant, pas la classe elle-même) et il aurait perdu sa couleur d'état. */
.gear-meta .warn {
  color: var(--d3, #ffb23f);
}
/* 🧩 Réservée : une information, pas une alerte — le vert « disponible » des tuiles libres. */
.gear-meta .resv {
  color: var(--d1, #7bc86c);
}
.gear-btn {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  min-height: 44px;
  padding: 4px 6px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface-2, #1d1913);
  color: var(--text);
  font-size: 11.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
}
/* 🔎 Puces de filtre du vivier — mêmes teintes que le cadre des portraits (une catégorie,
   une couleur, partout). Elles DÉFILENT plutôt que de se replier : à 344 px, quatre puces
   sur deux rangs poussaient le vivier sous le pli. */
.adv-filter {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding-bottom: 4px;
  margin-bottom: 8px;
  scrollbar-width: none;
}
.adv-filter::-webkit-scrollbar {
  display: none;
}
.af-chip {
  flex: 0 0 auto;
  min-height: 34px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: transparent;
  color: var(--dim);
  font-size: 12.5px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
}
.af-chip.tone-free {
  --tone-c: var(--d1, #7bc86c);
}
.af-chip.tone-busy {
  --tone-c: var(--accent, #ffd23f);
}
.af-chip.tone-asc {
  --tone-c: #5fe0d0;
}
.af-chip.tone-hurt {
  --tone-c: var(--d4, #ff6a45);
}
.af-chip.tone-posted {
  --tone-c: #b57bff;
}
.g-count-sub {
  color: var(--dim);
  font-size: 11px;
}
.af-chip.tone-benched {
  --tone-c: var(--d3, #ffb23f);
  border-style: dashed;
}
.af-chip.on {
  color: var(--text);
  border-color: color-mix(in srgb, var(--tone-c, var(--accent)) 65%, var(--line));
  background: color-mix(in srgb, var(--tone-c, var(--accent)) 14%, transparent);
}
.g-tab-n {
  display: inline-block;
  min-width: 20px;
  padding: 0 6px;
  border-radius: 10px;
  background: var(--line);
  color: var(--text);
  font-size: 12px;
}
/* ⬆️ Bloquée : reste touchable (sur téléphone un `title` ne s'affiche pas — le toucher
 *  ouvre la raison), mais se lit éteinte comme un bouton désactivé. */
.gear-btn.ascend.blocked {
  opacity: 0.4;
}
.gear-btn.ascend:not(:disabled):not(.blocked) {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 14%, transparent);
}
.gear-btn.equip {
  flex: 1.4;
  border-color: color-mix(in srgb, var(--accent) 55%, var(--line));
  color: var(--text);
}
.gear-btn.active {
  border-color: var(--accent);
  color: var(--accent);
}
.gear-btn:disabled {
  opacity: 0.4;
  cursor: default;
}

/* 🗡️ « Tout retirer », discret (contour neutre) sous « Équiper et fusionner » : ce n’est
   pas lui qu’on vient chercher en ouvrant l’onglet. */
.stock-acts {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  margin: 10px 0 6px;
}
.sa-btn {
  display: flex;
  align-items: center;
  gap: 9px;
  min-height: 48px;
  padding: 8px 10px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--surface-2, #2a2419);
  color: var(--text);
  text-align: left;
  cursor: pointer;
}
.sa-btn:not(:disabled):active {
  transform: scale(0.985);
}
.sa-btn:disabled {
  cursor: default;
  opacity: 0.62;
}
.sa-ico {
  flex: none;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  font-size: 15px;
  background: color-mix(in srgb, var(--line) 70%, transparent);
}
.sa-txt {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.sa-title {
  font-family: Oswald, sans-serif;
  font-size: 13.5px;
  letter-spacing: 0.02em;
  line-height: 1.1;
}
/* Le motif peut être long (« 3 doublons sont portés — retire-les d’abord ») : il se replie
   plutôt que de déborder, et ne se tronque jamais — c’est lui qui explique le gris. */
.sa-sub {
  font-size: 10.5px;
  line-height: 1.25;
  color: var(--dim);
}
</style>
