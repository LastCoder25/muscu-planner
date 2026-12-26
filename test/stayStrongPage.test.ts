// @vitest-environment happy-dom
// « Rester fort », à l'écran : ce que les tests de calcul ne voient pas.
import { describe, it, expect, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';
import StayStrongPage from '@/pages/StayStrongPage.vue';
import { useProfileStore } from '@/stores/profile';
import { RESUME_PREFIX } from '@/lib/stayStrongResume';

vi.mock('quasar', () => ({ useQuasar: () => ({ notify: () => {} }) }));

async function open() {
  const pinia = createPinia();
  setActivePinia(pinia);
  (useProfileStore() as unknown as { profile: unknown }).profile = {
    identity: { name: 'Test', birth_year: 1950 },
    preferences: { stay_strong: { on: true, place: 'maison' } },
  };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:all(.*)*', component: { render: () => null } }],
  });
  await router.replace('/');
  const app = createApp({ render: () => h(StayStrongPage) });
  app.use(pinia).use(router);
  app.config.warnHandler = () => {};
  const host = document.createElement('div');
  app.mount(host);
  await nextTick();
  const tap = async (id: string) => {
    // La page ignore un toucher trop rapproché du précédent changement d'écran.
    vi.advanceTimersByTime(1000);
    const el = host.querySelector<HTMLElement>(`[data-test="${id}"]`);
    if (!el) throw new Error('absent : ' + id);
    el.click();
    for (let i = 0; i < 4; i++) await nextTick();
  };
  return { host, tap, close: () => app.unmount() };
}

describe('Rester fort : l’écran', () => {
  it('revenir à l’exercice après un arrêt ne termine pas la séance à la note suivante', async () => {
    vi.useFakeTimers({ toFake: ['performance', 'Date', 'setInterval', 'clearInterval'] });
    localStorage.clear();
    const page = await open();
    await page.tap('rf-start');
    await page.tap('rf-done');
    await page.tap('rf-next-set');
    await page.tap('rf-stop');
    await page.tap('rf-stop-save');
    await page.tap('rf-back');
    await page.tap('rf-done');
    await page.tap('rf-feel-bien');
    expect(page.host.textContent).toContain('Exercice 2 sur');
    page.close();
    vi.useRealTimers();
  });
  it('une séance de la veille est effacée du téléphone', async () => {
    const key = RESUME_PREFIX;
    localStorage.setItem(key, JSON.stringify({ session: 'A', start: '2020-01-01T10:00:00Z' }));
    const page = await open();
    expect(localStorage.getItem(key)).toBeNull();
    page.close();
  });
});
