<template>
  <!-- ⚖️ L'équilibre d'un groupe du Défi 360 « par groupe » : une pastille par sens et, s'il y a
       lieu, un conseil. Indicatif : rien n'est bloqué, l'avancement et l'XP n'en dépendent pas. -->
  <div class="cgbal" data-test="balance">
    <div class="cgbal-chips">
      <span
        v-for="s in balance.sides"
        :key="s.key"
        class="cgbal-chip"
        :class="{ empty: !amount(s) }"
        :data-test="'side-' + s.key"
      >
        <span aria-hidden="true">{{ s.icon }}</span> {{ s.label }}
        <b>{{ amount(s) }}</b>
        <template v-if="of === 'exos'"> exo{{ s.menu > 1 ? 's' : '' }}</template>
      </span>
      <span v-if="of === 'sets' && balance.others" class="cgbal-chip" data-test="side-others">
        Autres <b>{{ balance.others }}</b>
      </span>
    </div>
    <!-- Zone toujours présente : un conseil qui apparaît en cours de défi est annoncé. -->
    <div role="status">
      <p v-if="balance.advice" class="cgbal-advice" data-test="balance-advice">
        <span aria-hidden="true">⚖️</span>
        <span>{{ balance.advice }}</span>
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { ComboGroupBalance } from '@/lib/comboBalance';

const props = defineProps<{
  balance: ComboGroupBalance;
  /** Ce que les pastilles comptent : les exos au menu (création) ou les séries faites. */
  of: 'exos' | 'sets';
}>();

function amount(s: ComboGroupBalance['sides'][number]): number {
  return props.of === 'exos' ? s.menu : s.sets;
}
</script>

<style scoped>
.cgbal {
  margin: 6px 0 2px;
}
.cgbal-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.cgbal-chip {
  padding: 2px 9px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.cgbal-chip.empty {
  color: var(--dim);
  border-style: dashed;
}
.cgbal-advice {
  display: flex;
  gap: 6px;
  margin: 6px 0 0;
  padding: 7px 10px;
  border-radius: 10px;
  border: 1px solid var(--d3);
  font-size: 12.5px;
  line-height: 1.35;
  color: var(--text);
}
</style>
