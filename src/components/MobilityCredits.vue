<template>
  <!-- L'attribution demandée par les licences Creative Commons. -->
  <details class="mcr" data-test="mob-credits">
    <summary>Crédits images</summary>
    <ul>
      <li v-for="c in MOBILITY_CREDITS" :key="c.url">
        <a :href="c.url" target="_blank" rel="noopener">{{ c.title }}</a>
        par {{ c.author }},
        <a :href="c.licenseUrl" target="_blank" rel="noopener">{{ c.license }}</a>
      </li>
    </ul>
    <p>
      Images recadrées ou redimensionnées ; celles en « SA » restent sous la même licence. Les
      autres photos viennent de
      <a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noopener"
        >free-exercise-db</a
      >
      (domaine public).
    </p>
  </details>
</template>

<script setup lang="ts">
import { MOBILITY_CREDITS } from '@/data/mobilityCredits';
</script>

<style scoped lang="scss">
.mcr {
  color: var(--dim);
  font-size: 14px;
  summary {
    min-height: 48px;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }
  ul {
    padding-left: 18px;
  }
  li {
    margin-bottom: 8px;
    overflow-wrap: anywhere;
  }
  a {
    color: var(--text);
  }
}
</style>
