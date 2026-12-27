// @vitest-environment happy-dom
// Le défi mobilité, à l'écran : d'un bout à l'autre d'une séance.
import { describe, it, expect, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import MobilityPage from '@/pages/MobilityPage.vue';
import { useProfileStore } from '@/stores/profile';
import { useLogsStore } from '@/stores/logs';
import { useAuthStore } from '@/stores/auth';
import { newChallenge } from '@/lib/mobility';
import type { SessionLog } from '@/lib/types';

vi.mock('quasar', () => ({ useQuasar: () => ({ notify: () => {}, dialog: () => {} }) }));

describe('Défi mobilité : l’écran', () => {
  it('une séance avec un mouvement passé enregistre les cinq faits, sans aucune série', async () => {
    vi.useFakeTimers({ toFake: ['performance', 'Date'] });
    const pinia = createPinia();
    setActivePinia(pinia);
    (useAuthStore() as unknown as { user: unknown }).user = { id: 'u1' };
    (useProfileStore() as unknown as { profile: unknown }).profile = {
      preferences: { mobility: newChallenge('course' as never, new Date()) /* défi d’avant les 2 programmes */ },
    };
    const logs = useLogsStore();
    const saved: SessionLog[] = [];
    logs.fetchAll = async () => {};
    logs.insert = async (_u: string, l: SessionLog) => void saved.push(l);
    const app = createApp({ render: () => h(MobilityPage) });
    app.use(pinia);
    app.config.warnHandler = () => {};
    const host = document.createElement('div');
    app.mount(host);
    await nextTick();
    const tap = async (id: string) => {
      vi.advanceTimersByTime(1000);
      const el = host.querySelector<HTMLElement>(`[data-test="${id}"]`);
      if (!el) throw new Error('absent : ' + id);
      el.click();
      for (let i = 0; i < 6; i++) await nextTick();
    };
    await tap('mob-begin');
    for (let i = 0; i < 5; i++) await tap('mob-next');
    await tap('mob-skip');
    await tap('mob-save');
    expect(saved).toHaveLength(1);
    expect(saved[0]!.mobility!.moves).toHaveLength(5);
    expect(saved[0]!.exercises).toEqual([]);
    app.unmount();
    vi.useRealTimers();
  });
});
