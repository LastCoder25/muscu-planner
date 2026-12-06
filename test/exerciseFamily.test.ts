// @vitest-environment happy-dom
// 🪜 La tuile de famille d'exercices : repliée, dépliée, niveaux estompés (v1.393.0).
import { describe, expect, it } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import ExerciseFamily from '@/components/ExerciseFamily.vue';

const STEPS = [
  { id: 'a', name: 'Sur les genoux', step: 1 },
  { id: 'b', name: 'Normales', step: 2 },
  { id: 'c', name: 'Suspendu', step: 3, gear: 'barre de traction' },
];

async function mount(selected: string[], picked: string[], steps = STEPS) {
  const host = document.createElement('div');
  const app = createApp({
    render: () =>
      h(ExerciseFamily, {
        famKey: 'k',
        label: 'Pompes',
        ladder: true,
        steps,
        selected,
        onPick: (id: string) => picked.push(id),
      }),
  });
  app.config.warnHandler = () => undefined; // <q-icon> n'est pas enregistré dans ce test
  app.mount(host);
  await nextTick();
  return host;
}

describe('🪜 ExerciseFamily', () => {
  it('repliée d’abord : le nom et le nombre de niveaux, aucun niveau', async () => {
    const host = await mount([], []);
    expect(host.textContent).toContain('Pompes');
    expect(host.textContent).toContain('3 niveaux');
    expect(host.querySelectorAll('.fam-step')).toHaveLength(0);
  });
  it('un clic sur l’en-tête déplie l’escalier, numéroté, avec le matériel qui manque', async () => {
    const host = await mount([], []);
    (host.querySelector('.fam-head') as HTMLElement).click();
    await nextTick();
    const rows = [...host.querySelectorAll('.fam-step')];
    expect(rows.map((r) => r.querySelector('.fam-lvl')?.textContent)).toEqual(['1', '2', '3']);
    expect(rows[2]!.classList.contains('muted')).toBe(true);
    expect(rows[2]!.textContent).toContain('barre de traction');
    expect(rows[0]!.classList.contains('muted')).toBe(false);
  });
  it('ouverte d’emblée quand un niveau est déjà choisi, et toucher un niveau rend son id', async () => {
    const picked: string[] = [];
    const host = await mount(['b'], picked);
    expect(host.querySelectorAll('.fam-step')).toHaveLength(3);
    expect(host.querySelector('.fam-n')?.textContent).toContain('1');
    (host.querySelector('[data-test="step-c"]') as HTMLElement).click();
    expect(picked).toEqual(['c']);
  });
  it('🖼️ chaque niveau garde son illustration (icône sans image), la tuile aussi', async () => {
    const real = [
      { id: 'ex_pushup', name: 'Pompes', step: 3 },
      { id: 'inconnu', name: 'Sans image', step: 4 },
    ];
    const host = await mount(['ex_pushup'], [], real);
    expect(host.querySelector('.fam-thumb img')).not.toBeNull();
    const rows = [...host.querySelectorAll('.fam-step')];
    expect(rows[0]!.querySelector('.fam-pic img')).not.toBeNull();
    expect(rows[1]!.querySelector('.fam-pic img')).toBeNull();
  });
});
