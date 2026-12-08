<template>
  <!-- 🔊 « Annoncer la durée à voix haute » : éteint par défaut, retenu sur l'appareil. `compact`
       (pendant la tenue) n'a que l'interrupteur, pour couper sans arrêter le chrono. -->
  <div v-if="supported" class="ha" :class="{ compact }">
    <button
      type="button"
      class="ha-chip"
      :class="{ on: settings.on }"
      :aria-pressed="settings.on"
      data-test="announce-toggle"
      @click="settings.on = !settings.on"
    >
      {{ settings.on ? '🔊 Durée annoncée' : '🔇 Annoncer la durée' }}
    </button>
    <div v-if="settings.on && !compact" class="ha-every" role="group" aria-label="Tous les combien">
      <span class="ha-cap">toutes les</span>
      <button
        v-for="s in ANNOUNCE_CHOICES"
        :key="s"
        type="button"
        class="ha-chip"
        :class="{ on: settings.every === s }"
        :aria-pressed="settings.every === s"
        :data-test="`announce-every-${s}`"
        @click="settings.every = s"
      >
        {{ s }} s
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ANNOUNCE_CHOICES } from '@/lib/holdAnnounce';
import { useHoldAnnounce } from '@/composables/useHoldAnnounce';

defineProps<{ compact?: boolean }>();
const { settings, supported } = useHoldAnnounce();
</script>

<style scoped lang="scss">
.ha {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  &.compact {
    justify-content: center;
  }
}
.ha-cap {
  font-size: 12px;
  color: var(--dim);
}
.ha-every {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.ha-chip {
  min-height: 44px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1.5px solid var(--line);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
  &.on {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 18%, var(--surface));
  }
}
</style>
