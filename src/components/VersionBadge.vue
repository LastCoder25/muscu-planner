<template>
  <!-- Version affichée à côté du nom dans l'en-tête : plus de pastille fixe qui chevauche le contenu. -->
  <span class="version-badge" :title="`build ${build} · ${commit}`">v{{ version }}</span>
</template>

<script setup lang="ts">
const version = __APP_VERSION__;
const commit = __APP_COMMIT__;
const build = __APP_BUILD__;
</script>

<style scoped lang="scss">
.version-badge {
  margin-left: 8px;
  font-family: var(--font-ui);
  font-size: 10px;
  font-weight: 500;
  letter-spacing: 0.5px;
  color: var(--dim);
  user-select: none;
}
</style>
