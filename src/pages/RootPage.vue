<template>
  <!-- L'accueil « Rester fort » remplace l'accueil complet quand le programme est activé. Un
       composant À PART : l'accueil complet (météo, quêtes, boss) n'est alors pas monté. -->
  <component :is="simple ? StayStrongPage : HomePage" :embedded="embedded" />
</template>

<script setup lang="ts">
import { computed } from 'vue';
import HomePage from '@/pages/HomePage.vue';
import StayStrongPage from '@/pages/StayStrongPage.vue';
import { isStayStrong } from '@/lib/stayStrong';
import { useProfileStore } from '@/stores/profile';

defineProps<{ embedded?: boolean }>();
const profileStore = useProfileStore();
const simple = computed(() => isStayStrong(profileStore.profile));
</script>
