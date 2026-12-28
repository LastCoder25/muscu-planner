// @vitest-environment happy-dom
// Un bilan sans charge (poids du corps, « Rester fort ») n'affiche pas « 0 kg volume ».
import { describe, expect, it } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';
import BilanPage from '@/pages/BilanPage.vue';
import { useLogsStore } from '@/stores/logs';
import { buildLog } from '@/lib/stayStrong';
import { STAY_STRONG_SESSIONS } from '@/data/stayStrong';

async function render(load: number) {
  const pinia = createPinia();
  setActivePinia(pinia);
  const at = new Date(2026, 11, 21, 12);
  const [squat] = STAY_STRONG_SESSIONS.A.moves;
  const log = buildLog('A', [{ move: squat!, step: 0, feel: 'bien' }], [], at, at);
  log.exercises[0]!.performed.forEach((s) => (s.load_kg = load));
  const store = useLogsStore() as unknown as Record<string, unknown>;
  store.fetchById = async () => log;
  store.fetchAll = async () => [];
  store.fetchHistory = async () => [];
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/bilan/:id', component: { render: () => null } }],
  });
  await router.replace('/bilan/x');
  const app = createApp({ render: () => h(BilanPage) });
  app.use(pinia).use(router);
  app.config.warnHandler = () => {};
  app.config.errorHandler = () => {};
  const host = document.createElement('div');
  app.mount(host);
  for (let i = 0; i < 20; i++) await nextTick();
  await new Promise((r) => setTimeout(r, 20));
  const text = host.textContent ?? '';
  app.unmount();
  return text;
}

describe('Bilan : le volume', () => {
  it('n’est affiché que s’il y a une charge', async () => {
    expect(await render(20)).toContain('kg volume');
    const empty = await render(0);
    expect(empty).toContain('minutes');
    expect(empty).not.toContain('kg volume');
  });
});
