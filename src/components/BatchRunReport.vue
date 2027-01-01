<template>
  <!-- 🔁 RÉCAP D'UNE SÉRIE (×5, ×10, Max) : un seul écran au lieu de N combats animés. Le butin
       est déjà au sac (chaque lancer l'a écrit) ; ceci le résume, les plus rares en tête. -->
  <q-dialog :model-value="modelValue" @update:model-value="emit('update:modelValue', $event)">
    <div v-if="summary" class="br">
      <header class="br-head">
        <span class="br-ico">{{ summary.kind === 'boss' ? '👑' : '🏰' }}</span>
        <div class="br-htxt">
          <div class="br-title">{{ summary.name }}</div>
          <div class="br-sub">
            Série de {{ summary.runs
            }}{{ summary.runs < summary.asked ? ` / ${summary.asked}` : '' }} lancer{{
              summary.runs > 1 ? 's' : ''
            }}
          </div>
        </div>
      </header>

      <div class="br-chips">
        <span class="br-chip win"
          >✅ {{ summary.cleared }} réussi{{ summary.cleared > 1 ? 's' : '' }}</span
        >
        <span v-if="summary.failed" class="br-chip lose"
          >💀 {{ summary.failed }} raté{{ summary.failed > 1 ? 's' : '' }}</span
        >
        <!-- L'or est une SOMME : les lancers plus les ventes automatiques (reliques, doublons). -->
        <span class="br-chip gold" data-test="br-gold">+{{ batchTotalGold(summary) }} 🪙</span>
        <span v-if="summary.relics" class="br-chip" data-test="br-relics"
          >🔮 {{ summary.relics }} relique{{ summary.relics > 1 ? 's' : '' }} vendue{{
            summary.relics > 1 ? 's' : ''
          }}</span
        >
        <span v-if="summary.summonStones" class="br-chip">+{{ summary.summonStones }} 🔮</span>
        <span v-if="summary.talents" class="br-chip"
          >🎓 {{ summary.talents }} talent{{ summary.talents > 1 ? 's' : '' }}</span
        >
        <span v-if="summary.firstClear" class="br-chip first">✨ Première victoire</span>
      </div>

      <p v-if="summary.stoppedBecause" class="br-stop">
        ⏸️ Série arrêtée : {{ summary.stoppedBecause }}.
      </p>

      <p v-if="summary.relicGold + summary.spareGold > 0" class="br-sales" data-test="br-sales">
        dont {{ summary.relicGold + summary.spareGold }} 🪙 de ventes automatiques (reliques en
        trop, doublons de set)
      </p>

      <!-- 🧩 Sets renforcés pendant la série : UNE ligne par set et par emplacement, la dernière
           pièce posée seulement (jamais un récit lancer par lancer). -->
      <div v-if="summary.sets.length" class="br-sets" data-test="br-sets">
        <div class="br-sets-title">🧩 Sets renforcés</div>
        <div v-for="n in summary.sets" :key="n.setIndex + ':' + n.slot" class="br-set">
          <span class="br-set-item">{{ n.item.emoji }} {{ n.item.name }}</span>
          <span class="br-set-meta"
            >{{ n.setName }} · {{ SLOT_LABEL[n.item.slot] }} ·
            {{ n.gain == null ? 'emplacement libre' : '⚔️ ' + (n.gain >= 0 ? '+' : '') + n.gain }}</span
          >
        </div>
      </div>

      <div class="br-loot">
        <div v-if="!groups.length" class="br-none">Aucun objet cette fois.</div>
        <!-- Une grosse rareté (un ×100 en rapporte des centaines) est repliée : on la déplie. -->
        <details
          v-for="g in groups"
          :open="g.items.length <= FOLD_OVER"
          :key="g.rarity"
          class="br-grp"
          :style="{ '--rk': RANK_COLOR[g.rarity] }"
        >
          <summary class="br-grp-head">
            <span class="br-dot" />
            <span class="br-grp-name">{{ rarityRank(g.rarity).name }}</span>
            <span class="br-grp-n">×{{ g.items.length }}</span>
          </summary>
          <div class="br-items">
            <span v-for="it in g.items" :key="it.id" class="br-item"
              >{{ it.emoji }} {{ it.name }}</span
            >
          </div>
        </details>
      </div>

      <button class="br-ok" @click="emit('update:modelValue', false)">OK</button>
    </div>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { batchTotalGold, dropsByRarity, type BatchSummary } from '@/lib/batchRun';

/** Au-delà, une rareté est repliée à l'ouverture du récap. */
const FOLD_OVER = 12;
import { RANK_COLOR, RANK_ORDER, SLOT_LABEL, rarityRank } from '@/lib/items';

const props = defineProps<{
  modelValue: boolean;
  summary: BatchSummary | null;
}>();
const emit = defineEmits<{ 'update:modelValue': [boolean] }>();

const groups = computed(() => dropsByRarity(props.summary?.drops ?? [], RANK_ORDER));
</script>

<style scoped lang="scss">
.br {
  width: 420px;
  max-width: 92vw;
  max-height: 82vh;
  overflow-y: auto;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 16px;
  color: var(--text);
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.br-head {
  display: flex;
  align-items: center;
  gap: 12px;
}
.br-ico {
  font-size: 30px;
}
.br-title {
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 18px;
}
.br-sub {
  color: var(--dim);
  font-size: 12px;
}
.br-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.br-chip {
  border: 1px solid var(--line);
  border-radius: 999px;
  padding: 4px 10px;
  font-size: 12px;
  font-weight: 600;
}
.br-chip.win {
  color: var(--d1, #7bc86c);
  border-color: var(--d1, #7bc86c);
}
.br-chip.lose {
  color: var(--d4, #ff6a45);
  border-color: var(--d4, #ff6a45);
}
.br-chip.gold,
.br-chip.first {
  color: var(--accent);
  border-color: var(--accent);
}
.br-sales {
  margin: -6px 0 0;
  font-size: 11.5px;
  color: var(--dim);
}
.br-sets {
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.br-sets-title {
  font-weight: 700;
  font-size: 13px;
}
.br-set {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.br-set-item {
  font-size: 12.5px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.br-set-meta {
  font-size: 11.5px;
  color: var(--dim);
}
.br-stop {
  margin: 0;
  font-size: 12px;
  color: var(--d3, #ffb23f);
}
.br-loot {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.br-none {
  color: var(--dim);
  font-size: 13px;
}
.br-grp {
  border: 1px solid var(--line);
  border-left: 3px solid var(--rk, var(--line));
  border-radius: 10px;
  padding: 8px 10px;
}
.br-grp-head::after {
  content: '▸';
  color: var(--dim);
}
.br-grp[open] > .br-grp-head::after {
  content: '▾';
}
.br-grp-head {
  min-height: 44px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 700;
  font-size: 13px;
}
.br-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--rk);
}
.br-grp-n {
  margin-left: auto;
  color: var(--dim);
}
.br-items {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin-top: 4px;
  font-size: 12px;
  color: var(--dim);
}
.br-ok {
  min-height: 44px;
  border: 1px solid var(--accent);
  background: var(--accent);
  color: var(--accent-ink, #15120e);
  border-radius: 10px;
  font-family: var(--font-display);
  font-weight: 700;
  cursor: pointer;
}
</style>
