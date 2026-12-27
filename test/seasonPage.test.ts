// @vitest-environment happy-dom
//
// 🏅 La page « Saison » et la tuile de l'accueil : on MONTE les vrais écrans, sur des stores amorcés
// (rendu client : en SSR les `watch` seraient inertes). La date est figée au milieu de la saison 0
// (thème « Force » : muscu et Défi 360 comptent double ; le cardio, non).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cardioSessionXp } from '@/lib/athlete';
import type { CardioLog } from '@/lib/types';

vi.mock('quasar', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  useQuasar: () => ({ notify: vi.fn(), dialog: vi.fn() }),
}));

// Le mercredi 14 janvier 2026, midi : jour 10 de la saison 0 (2026-01-05 → 2026-02-01), semaine 2.
const NOW = new Date(2026, 0, 14, 12, 0, 0);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

const RUN: CardioLog = { activity: 'course', duration_min: 60, distance_km: 10 } as CardioLog;

async function mountPage(
  page: 'season' | 'home',
  cardioDates: string[],
): Promise<{ html: string; err: unknown }> {
  localStorage.clear();
  const pinia = createPinia();
  setActivePinia(pinia);
  const noop = async () => undefined;
  const { useLogsStore } = await import('@/stores/logs');
  const { useTennisStore } = await import('@/stores/tennis');
  const { useCardioStore } = await import('@/stores/cardio');
  const { useChallengesStore } = await import('@/stores/challenges');
  const { useComboStore } = await import('@/stores/combo');
  const { useFriendBossStore } = await import('@/stores/friendBoss');
  for (const s of [
    useLogsStore(),
    useTennisStore(),
    useChallengesStore(),
    useComboStore(),
    useFriendBossStore(),
  ] as unknown as Record<string, unknown>[]) {
    for (const k of ['fetchAll', 'fetchLogs', 'fetchMine']) if (k in s) s[k] = noop;
  }
  const cardio = useCardioStore() as unknown as { fetchLogs: () => Promise<void>; logs: unknown[] };
  cardio.fetchLogs = noop;
  cardio.logs = cardioDates.map((d, i) => ({
    id: 'c' + i,
    activity: 'course',
    performed_at: d,
    payload: RUN,
  }));
  (useFriendBossStore() as unknown as { loaded: boolean }).loaded = true;
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:all(.*)*', component: { render: () => null } }],
  });
  await router.replace('/');
  await router.isReady();
  const Comp =
    page === 'season'
      ? (await import('@/pages/SeasonPage.vue')).default
      : (await import('@/pages/HomePage.vue')).default;
  const app = createApp({ render: () => h(Comp as never) });
  app.use(pinia);
  app.use(router);
  app.config.warnHandler = () => {};
  let err: unknown = null;
  app.config.errorHandler = (e) => (err = e);
  const host = document.createElement('div');
  app.mount(host);
  for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 5));
  await nextTick();
  const html = host.innerHTML;
  app.unmount();
  return { html, err };
}

const text = (html: string, test: string) => {
  const d = document.createElement('div');
  d.innerHTML = html;
  return d.querySelector(`[data-test="${test}"]`)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
};

describe('🏅 la page Saison', () => {
  const xp = cardioSessionXp(RUN);

  it('montre le thème, la semaine, les points de la période et le palier à venir', async () => {
    expect(xp).toBeGreaterThan(0);
    const { html, err } = await mountPage('season', [
      new Date(2026, 0, 6, 9).toISOString(), // dans la saison
      new Date(2026, 0, 12, 9).toISOString(), // dans la saison, semaine 2
      new Date(2026, 0, 2, 9).toISOString(), // AVANT la saison : ne compte pas
    ]);
    expect(err).toBeNull();
    expect(text(html, 'season-now')).toContain('Saison de la Force');
    expect(text(html, 'season-week')).toBe('Semaine 2/4');
    expect(text(html, 'season-left')).toBe('18 j restants');
    expect(text(html, 'season-rule')).toContain('muscu');
    // Le cardio n'est pas mis en avant par la Force : 2 sorties au tarif simple.
    expect(Number(text(html, 'season-points'))).toBe(xp * 2);
    expect(text(html, 'season-bonus')).toBeNull();
    expect(text(html, 'season-next')).toContain('Encore');
    expect(text(html, 'season-tiers')).toContain('Diamant');
    expect(text(html, 'season-weeks')).toContain('S4');
    // La sortie du 2 janvier appartient à la saison PRÉCÉDENTE : elle est dans l'historique, pas dans les points.
    expect(text(html, 'season-past')).toContain('Saison 0');
  });

  it('une saison passée apparaît dans l’historique avec son palier', async () => {
    // Midi du 14 déc. 2025 : saison −1 (2025-12-08 → 2026-01-04), thème « Libre ». Beaucoup de sorties.
    const many = Array.from({ length: 80 }, (_, i) =>
      new Date(2025, 11, 9 + (i % 20), 9).toISOString(),
    );
    const { html } = await mountPage('season', many);
    const past = text(html, 'season-past');
    expect(past).not.toBeNull();
    expect(past).toContain('Saison 0'); // index −1 → « Saison 0 » (numéro = index + 1)
    expect(text(html, 'season-empty')).toBeNull();
  });
});

describe('🏅 la tuile de l’accueil', () => {
  it('masquée tant que `SEASON_VISIBLE` est faux (demandé)', async () => {
    const { html, err } = await mountPage('home', [new Date(2026, 0, 6, 9).toISOString()]);
    expect(err).toBeNull();
    expect(text(html, 'home-360')).not.toBeNull();
    expect(text(html, 'home-season')).toBeNull();
  });

  it('le défi mobilité est une tuile juste sous celle du Défi 360', async () => {
    const { html, err } = await mountPage('home', []);
    expect(err).toBeNull();
    const d = document.createElement('div');
    d.innerHTML = html;
    const next = d.querySelector('[data-test="home-360"]')?.nextElementSibling;
    expect(next?.getAttribute('data-test')).toBe('home-mobility');
    expect(text(html, 'home-mobility')).toContain('Créer mon défi de la semaine');
  });

  it('câblage : la route existe, la tuile y mène, l’Agenda et la saison lisent la MÊME liste', () => {
    const src = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');
    expect(src('src/router/routes.ts')).toContain("path: 'season'");
    expect(src('src/pages/HomePage.vue')).toContain("router.push('/season')");
    for (const p of [
      'src/pages/AgendaPage.vue',
      'src/pages/SeasonPage.vue',
      'src/pages/HomePage.vue',
    ])
      expect(src(p), p).toContain('useDatedXp');
    // L'XP n'est calculée qu'à UN endroit.
    expect(src('src/pages/AgendaPage.vue')).not.toContain('sessionXp(');
    expect(src('src/composables/useDatedXp.ts')).toContain('comboXpByExoDay(c, profile.bodyKg)');
  });
});

describe('🏅 sans aucune activité', () => {
  it('la saison est à 0 point, sans titre, et l’historique est vide', async () => {
    const { html, err } = await mountPage('season', []);
    expect(err).toBeNull();
    expect(Number(text(html, 'season-points'))).toBe(0);
    expect(text(html, 'season-title')).toBeNull();
    expect(text(html, 'season-empty')).toContain('Rien encore');
  });
});
