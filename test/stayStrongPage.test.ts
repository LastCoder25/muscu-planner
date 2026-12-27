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

async function open(on = true) {
  const pinia = createPinia();
  setActivePinia(pinia);
  (useProfileStore() as unknown as { profile: unknown }).profile = {
    identity: { name: 'Test', birth_year: 1950 },
    preferences: { stay_strong: { on, place: 'maison' } },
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

  it('un seul bouton jaune : la reprise passe devant « Commencer »', async () => {
    vi.useFakeTimers({ toFake: ['performance', 'Date', 'setInterval', 'clearInterval'] });
    localStorage.clear();
    const first = await open();
    await first.tap('rf-start');
    await first.tap('rf-done');
    first.close();
    const page = await open();
    expect(page.host.querySelectorAll('.rf-go')).toHaveLength(1);
    expect(page.host.querySelector('.rf-go')!.getAttribute('data-test')).toBe('rf-resume-yes');
    page.close();
    vi.useRealTimers();
  });
  it('dès la série 1 : la barre est là, et « Passer celui-ci » reste avant le dessin', async () => {
    vi.useFakeTimers({ toFake: ['performance', 'Date', 'setInterval', 'clearInterval'] });
    localStorage.clear();
    const page = await open();
    await page.tap('rf-start');
    const dock = page.host.querySelector('.rf-dock')!;
    expect(dock.querySelector('[data-test="rf-done"]')).not.toBeNull();
    expect(dock.querySelector('[data-test="rf-pain"]')).not.toBeNull();
    const skip = page.host.querySelector('[data-test="rf-skip-top"]')!;
    const figure = page.host.querySelector('[data-test="rf-figure"]')!;
    expect(skip.compareDocumentPosition(figure) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    page.close();
    vi.useRealTimers();
  });
  it('la consigne de sécurité suit la séance du jour, avant le reste de l’accueil', async () => {
    localStorage.clear();
    const page = await open();
    const after = (a: Element, b: Element) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const safety = page.host.querySelector('.rf-safety')!;
    expect(after(page.host.querySelector('.rf-hero')!, safety)).toBe(true);
    expect(after(safety, page.host.querySelector('[data-test="rf-week"]')!)).toBe(true);
    page.close();
  });
  it('le mode d’emploi est replié, s’ouvre au toucher et se referme ensuite', async () => {
    vi.useFakeTimers({ toFake: ['performance', 'Date', 'setInterval', 'clearInterval'] });
    localStorage.clear();
    const page = await open();
    const q = (id: string) => page.host.querySelector(`[data-test="${id}"]`);
    await page.tap('rf-start');
    expect(q('rf-how')).toBeNull();
    await page.tap('rf-how-open');
    expect(q('rf-how')).not.toBeNull();
    await page.tap('rf-skip');
    expect(q('rf-how')).toBeNull();
    page.close();
    vi.useRealTimers();
  });
  it('le 15 se lit à l’accueil sans rien ouvrir', async () => {
    localStorage.clear();
    const page = await open();
    expect(page.host.querySelector('.rf-safety')!.textContent).toContain('appelez le 15');
    expect(page.host.querySelectorAll('[aria-expanded="true"]')).toHaveLength(0);
    page.close();
  });
  it('« À éviter » se lit sans rien ouvrir, à chaque série', async () => {
    vi.useFakeTimers({ toFake: ['performance', 'Date', 'setInterval', 'clearInterval'] });
    localStorage.clear();
    const page = await open();
    const avoid = () => page.host.querySelector('[data-test="rf-avoid"]')?.textContent ?? '';
    await page.tap('rf-start');
    expect(avoid()).toContain('À éviter');
    await page.tap('rf-done');
    await page.tap('rf-next-set');
    expect(avoid()).toContain('À éviter');
    page.close();
    vi.useRealTimers();
  });
  it('à l’activation, le 15 se lit sans rien ouvrir', async () => {
    localStorage.clear();
    const page = await open(false);
    expect(page.host.querySelector('.rf-safety')!.textContent).toContain('appelez le 15');
    page.close();
  });
  it('au repos, l’anneau montre ce qu’il reste', async () => {
    vi.useFakeTimers({ toFake: ['performance', 'Date', 'setInterval', 'clearInterval'] });
    localStorage.clear();
    const page = await open();
    await page.tap('rf-start');
    await page.tap('rf-done');
    vi.advanceTimersByTime(30_000);
    await nextTick();
    const arc = page.host.querySelector('.rfr-left')!;
    const length = Number(arc.getAttribute('stroke-dasharray'));
    expect(Number(arc.getAttribute('stroke-dashoffset'))).toBeCloseTo(length / 2, 0);
    page.close();
    vi.useRealTimers();
  });
  it('une tenue prend l’écran, on peut revenir, et un double toucher à la fin ne valide rien', async () => {
    vi.useFakeTimers({ toFake: ['performance', 'Date', 'setInterval', 'clearInterval'] });
    localStorage.clear();
    const page = await open();
    const q = (id: string) => page.host.querySelector<HTMLElement>(`[data-test="${id}"]`);
    await page.tap('rf-start');
    for (let i = 0; i < 4; i++) await page.tap('rf-skip');
    await page.tap('rf-timer');
    expect(q('rf-move')).toBeNull();
    expect(q('rf-done')!.className).toContain('rf-btn2');
    await page.tap('rf-timer-back');
    expect(q('rf-move')).not.toBeNull();
    await page.tap('rf-timer');
    vi.advanceTimersByTime(100_000);
    await nextTick();
    expect(page.host.textContent).toContain('C’est fini !');
    expect(q('rf-done')!.className).toContain('rf-go');
    // Fini, on peut encore sortir sans compter la série.
    await page.tap('rf-timer-back');
    expect(q('rf-move')).not.toBeNull();
    await page.tap('rf-timer');
    vi.advanceTimersByTime(100_000);
    await nextTick();
    // Le toucher qui tombe juste à la fin est ignoré.
    q('rf-done')!.click();
    await nextTick();
    expect(page.host.textContent).toContain('C’est fini !');
    await page.tap('rf-done');
    expect(page.host.textContent).toContain('Repos');
    page.close();
    vi.useRealTimers();
  });
});
