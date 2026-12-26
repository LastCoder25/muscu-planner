import type { RouteRecordRaw } from 'vue-router';

const routes: RouteRecordRaw[] = [
  // Écrans plein écran : layout minimal (QLayout requis par QPage)
  {
    path: '/login',
    component: () => import('@/layouts/BlankLayout.vue'),
    children: [{ path: '', component: () => import('@/pages/LoginPage.vue') }],
  },
  {
    path: '/onboarding',
    component: () => import('@/layouts/BlankLayout.vue'),
    children: [{ path: '', component: () => import('@/pages/OnboardingPage.vue') }],
  },
  {
    path: '/privacy',
    component: () => import('@/layouts/BlankLayout.vue'),
    children: [{ path: '', component: () => import('@/pages/PrivacyPage.vue') }],
  },
  {
    path: '/consent',
    component: () => import('@/layouts/BlankLayout.vue'),
    children: [{ path: '', component: () => import('@/pages/ConsentPage.vue') }],
  },
  {
    path: '/reset-password',
    component: () => import('@/layouts/BlankLayout.vue'),
    children: [{ path: '', component: () => import('@/pages/ResetPasswordPage.vue') }],
  },
  {
    path: '/session/:id',
    component: () => import('@/layouts/BlankLayout.vue'),
    children: [
      { path: '', component: () => import('@/pages/SessionLivePage.vue') },
      { path: 'detail', component: () => import('@/pages/SessionDetailPage.vue') },
      { path: 'ready', component: () => import('@/pages/ReadinessPage.vue') },
    ],
  },
  {
    path: '/bilan/:id',
    component: () => import('@/layouts/BlankLayout.vue'),
    children: [{ path: '', component: () => import('@/pages/BilanPage.vue') }],
  },
  {
    path: '/free',
    component: () => import('@/layouts/BlankLayout.vue'),
    children: [{ path: '', component: () => import('@/pages/FreeSessionPage.vue') }],
  },
  {
    path: '/import',
    component: () => import('@/layouts/BlankLayout.vue'),
    children: [{ path: '', component: () => import('@/pages/ImportPage.vue') }],
  },
  {
    path: '/exercise/:id',
    component: () => import('@/layouts/BlankLayout.vue'),
    children: [{ path: '', component: () => import('@/pages/ExercisePage.vue') }],
  },
  {
    path: '/challenges/new',
    component: () => import('@/layouts/BlankLayout.vue'),
    children: [{ path: '', component: () => import('@/pages/ChallengeNewPage.vue') }],
  },
  {
    path: '/combo/new',
    component: () => import('@/layouts/BlankLayout.vue'),
    children: [{ path: '', component: () => import('@/pages/ComboNewPage.vue') }],
  },
  {
    path: '/combo/:id',
    component: () => import('@/layouts/BlankLayout.vue'),
    children: [
      { path: '', component: () => import('@/pages/ComboDetailPage.vue') },
      { path: 'session', component: () => import('@/pages/ComboSessionPage.vue') },
    ],
  },
  {
    path: '/court/new',
    component: () => import('@/layouts/BlankLayout.vue'),
    children: [{ path: '', component: () => import('@/pages/CourtNewPage.vue') }],
  },
  {
    path: '/court/bilan/:id',
    component: () => import('@/layouts/BlankLayout.vue'),
    children: [{ path: '', component: () => import('@/pages/CourtBilanPage.vue') }],
  },
  {
    path: '/court/:id',
    component: () => import('@/layouts/BlankLayout.vue'),
    children: [
      { path: '', component: () => import('@/pages/CourtLivePage.vue') },
      { path: 'detail', component: () => import('@/pages/CourtSessionDetailPage.vue') },
    ],
  },
  {
    path: '/challenges/:id',
    component: () => import('@/layouts/BlankLayout.vue'),
    children: [{ path: '', component: () => import('@/pages/ChallengeDetailPage.vue') }],
  },
  {
    path: '/expedition',
    component: () => import('@/layouts/BlankLayout.vue'),
    children: [{ path: '', component: () => import('@/pages/ExpeditionPage.vue') }],
  },
  // 🗺️ La carte vit dans l'Aventure (sous son haut de page) : l'ancienne route y mène,
  // query comprise (`?report=1` d'une notification).
  {
    path: '/expedition-map',
    redirect: (to) => ({ path: '/aventure', query: { ...to.query, view: 'map' } }),
  },

  // App authentifiée
  {
    path: '/',
    component: () => import('@/layouts/MainLayout.vue'),
    children: [
      { path: '', component: () => import('@/pages/RootPage.vue') },
      { path: 'profile', component: () => import('@/pages/ProfilePage.vue') },
      { path: 'settings', component: () => import('@/pages/SettingsPage.vue') },
      { path: 'mobilite', component: () => import('@/pages/MobilityPage.vue') },
      { path: 'rester-fort', component: () => import('@/pages/StayStrongPage.vue') },
      { path: 'agenda', component: () => import('@/pages/AgendaPage.vue') },
      { path: 'season', component: () => import('@/pages/SeasonPage.vue') },
      { path: 'muscu', component: () => import('@/pages/MuscuPage.vue') },
      { path: 'aventure', component: () => import('@/pages/AventurePage.vue') },
      { path: 'leaderboard', component: () => import('@/pages/LeaderboardPage.vue') },
      { path: 'friends', component: () => import('@/pages/FriendsPage.vue') },
      { path: 'friends/:id', component: () => import('@/pages/FriendProgressPage.vue') },
      { path: 'boss-amis', component: () => import('@/pages/FriendBossPage.vue') },
      { path: 'program', component: () => import('@/pages/ProgramPage.vue') },
      { path: 'history', component: () => import('@/pages/HistoryPage.vue') },
      { path: 'stats', component: () => import('@/pages/StatsPage.vue') },
      { path: 'trophies', component: () => import('@/pages/TrophiesPage.vue') },
      { path: 'challenges', component: () => import('@/pages/ChallengesPage.vue') },
      { path: 'tennis', component: () => import('@/pages/TennisPage.vue') },
      { path: 'cardio', component: () => import('@/pages/CardioPage.vue') },
      { path: 'body', component: () => import('@/pages/BodyPage.vue') },
      { path: 'formulas', component: () => import('@/pages/FormulasPage.vue') },
      // Banc d'essai admin : volontairement SANS entrée de menu ni lien. On y accède
      // en tapant l'URL. Gardé dans boot/auth.ts comme /formulas.
      { path: 'labo', component: () => import('@/pages/LabPage.vue') },
    ],
  },

  // 404 (laisser en dernier)
  {
    path: '/:catchAll(.*)*',
    component: () => import('@/pages/ErrorNotFound.vue'),
  },
];

export default routes;
