// @vitest-environment happy-dom
// Signalé : dans « Ma journée », toucher un exo au chrono fermait la liste sans rien proposer.
import { describe, it, expect, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import HoldSetEditor from '@/components/HoldSetEditor.vue';
import { createPinia } from 'pinia';
import type { ComboLeg } from '@/lib/combo';

const leg = {
  slot: 'calves',
  exercise_id: 'ex_calf_raise_hold',
  exercise_name: 'Mollets tenus sur la pointe',
  hold: true,
  target: 0,
  sets: [],
} as unknown as ComboLeg;

vi.mock('quasar', () => ({ useQuasar: () => ({}) }));
const slot = (_: unknown, { slots }: { slots: { default?: () => unknown } }) => slots.default?.();

describe('saisir une tenue depuis « Ma journée »', () => {
  it('sans série à corriger, propose d’en ajouter une et rend secondes et lest', async () => {
    const add = vi.fn();
    const app = createApp({
      render: () =>
        h(HoldSetEditor, { modelValue: true, comboId: 'c', leg, index: null, onAdd: add }),
    });
    app
      .use(createPinia())
      .component('QDialog', slot as never)
      .component('QCard', slot as never);
    const host = document.createElement('div');
    document.body.appendChild(host);
    app.mount(host);
    for (let i = 0; i < 6; i++) await nextTick();
    const q = (id: string) => document.body.querySelector<HTMLElement>(`[data-test="${id}"]`);
    expect(q('hold-edit-remove')).toBeNull();
    q('hold-edit-sec-plus')!.click();
    await nextTick();
    q('hold-edit-save')!.click();
    expect(add).toHaveBeenCalledWith(35, 0);
    app.unmount();
  });
});
