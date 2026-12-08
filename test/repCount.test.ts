// @vitest-environment happy-dom
//
// 🎙️ Compter ses répétitions à voix haute. Les règles (pur), puis le VRAI dialogue de saisie avec
// une reconnaissance vocale simulée.
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { spokenSet } from '@/lib/repCount';

const spokenReps = (t: string) => spokenSet(t).reps;

describe('🎙️ le nombre annoncé', () => {
  it('un total dit d’un mot, en chiffres ou en lettres', () => {
    expect(spokenReps('14')).toBe(14);
    expect(spokenReps('quatorze')).toBe(14);
    expect(spokenReps('j’en ai fait quatorze')).toBe(14);
    expect(spokenReps('vingt-deux')).toBe(22);
    expect(spokenReps('soixante et onze')).toBe(71);
    expect(spokenReps('quatre-vingt-un')).toBe(81);
    expect(spokenReps('12')).toBe(12);
    expect(spokenReps('un')).toBe(1);
  });
  it('le DERNIER nombre l’emporte : on se reprend, ou on compte', () => {
    expect(spokenReps('15 non 14')).toBe(14);
    expect(spokenReps('un deux trois')).toBe(3);
    expect(spokenReps('123')).toBe(3);
    expect(spokenReps('1213')).toBe(13);
  });
  it('⚠️ ni une charge, ni un article, ni une phrase sans nombre', () => {
    expect(spokenReps('20 kilos')).toBeNull();
    expect(spokenReps('14 avec 20 kg')).toBe(14);
    expect(spokenReps('encore un effort')).toBeNull();
    expect(spokenReps('allez courage')).toBeNull();
    expect(spokenReps('999')).toBeNull();
  });
});

describe('🏋️ le poids, désigné par « kilos »', () => {
  it('reps et poids en une phrase', () => {
    expect(spokenSet('14 à 20 kilos')).toEqual({ reps: 14, weight: 20 });
    expect(spokenSet('quatorze avec vingt kilos')).toEqual({ reps: 14, weight: 20 });
    expect(spokenSet('20kg 8')).toEqual({ reps: 8, weight: 20 });
  });
  it('les demi-kilos, sous toutes leurs formes', () => {
    for (const t of [
      '22,5 kilos',
      '22.5 kg',
      '22 kilos et demi',
      '22 et demi kilos',
      '22 virgule 5 kilos',
    ])
      expect(spokenSet(t)).toEqual({ reps: null, weight: 22.5 });
  });
  it('« poids 20 », « lest de 10 », et « sans poids »', () => {
    expect(spokenSet('12 poids 20')).toEqual({ reps: 12, weight: 20 });
    expect(spokenSet('lest de 10')).toEqual({ reps: null, weight: 10 });
    expect(spokenSet('15 sans poids')).toEqual({ reps: 15, weight: null });
    expect(spokenSet('poids du corps')).toEqual({ reps: null, weight: null });
    expect(spokenSet('un kilo')).toEqual({ reps: null, weight: 1 });
  });
  it('⚠️ un nombre sans « kilos » n’est jamais un poids, quel que soit son rang', () => {
    expect(spokenSet('14')).toEqual({ reps: 14 });
    expect(spokenSet('14 20')).toEqual({ reps: 20 });
    expect(spokenSet('999 kilos')).toEqual({ reps: null });
  });
});

class FakeRec {
  static all: FakeRec[] = [];
  static live = () => FakeRec.all.filter((r) => r.on);
  on = false;
  lang = '';
  continuous = false;
  interimResults = false;
  results: { transcript: string }[][] = [];
  onresult: ((e: { resultIndex: number; results: unknown }) => void) | null = null;
  onerror = null;
  onend = null;
  start() {
    this.on = true;
    FakeRec.all.push(this);
  }
  abort() {
    this.on = false;
  }
  say(text: string, at = this.results.length) {
    this.results[at] = [{ transcript: text }];
    this.onresult?.({ resultIndex: at, results: this.results });
  }
}
const mic = () => FakeRec.live().at(-1)!;

describe('🎙️ la saisie d’une série', () => {
  beforeEach(() => {
    localStorage.clear();
    FakeRec.all = [];
    vi.stubGlobal('webkitSpeechRecognition', FakeRec);
  });
  afterEach(() => vi.unstubAllGlobals());

  const mount = async (props: Record<string, unknown> = {}, startOpen = false) => {
    const { default: SetLogDialog } = await import('@/components/SetLogDialog.vue');
    const open = ref(startOpen);
    const saved: number[] = [];
    const app = createApp({
      render: () =>
        h(SetLogDialog, {
          title: 'Pompes',
          initialReps: 10,
          ...props,
          modelValue: open.value,
          'onUpdate:modelValue': (v: boolean) => (open.value = v),
          onSave: (s: { reps: number }) => saved.push(s.reps),
        }),
    });
    app.config.warnHandler = () => {};
    // Sans Quasar : on ne rend que le contenu des dialogues et des boutons.
    app.component('QDialog', {
      setup:
        (_, { slots }) =>
        () =>
          h('div', slots.default?.()),
    });
    app.component('QCard', {
      setup:
        (_, { slots }) =>
        () =>
          h('div', slots.default?.()),
    });
    app.component('QBtn', {
      props: { label: String, disable: Boolean, disabled: Boolean },
      setup:
        (p, { attrs }) =>
        () =>
          h('button', { ...attrs, disabled: p.disabled }, p.label),
    });
    app.component('QToggle', { render: () => h('i') });
    const host = document.createElement('div');
    document.body.appendChild(host);
    app.mount(host);
    open.value = true;
    await nextTick();
    const q = (t: string) => host.querySelector(`[data-test="${t}"]`) as HTMLElement | null;
    const reps = () =>
      (host.querySelector('input[aria-label="Nombre de reps"]') as HTMLInputElement).value;
    const button = (label: string) =>
      [...host.querySelectorAll('button')].find(
        (b) => b.getAttribute('aria-label') === label || b.textContent?.trim() === label,
      )!;
    const tap = async (el: HTMLElement) => {
      el.click();
      await nextTick();
    };
    const hear = async (text: string, at?: number) => {
      mic().say(text, at);
      await nextTick();
    };
    return { open, saved, q, reps, button, tap, hear, unmount: () => app.unmount() };
  };

  it('éteint par défaut : aucun micro, la valeur proposée reste', async () => {
    const m = await mount();
    expect(FakeRec.all).toHaveLength(0);
    expect(m.reps()).toBe('10');
    m.unmount();
  });

  it('allumé : part de 0, prend le nombre dit, et c’est le joueur qui valide', async () => {
    const m = await mount();
    await m.tap(m.q('count-voice')!);
    expect(m.reps()).toBe('0');
    expect(m.button('Valider').disabled).toBe(true); // rien entendu : rien à valider
    await m.hear('un'); // seul « 1 » est entendu pendant la série (téléphone loin)
    expect(m.reps()).toBe('1');
    await m.hear('14'); // … puis le total, annoncé à la fin : il le prend
    await m.hear('merci'); // une phrase sans nombre ne change rien
    expect(m.reps()).toBe('14');
    expect(m.saved).toEqual([]);
    await m.tap(m.button('Valider'));
    expect(m.saved).toEqual([14]);
    await nextTick();
    expect(FakeRec.live()).toHaveLength(0); // fenêtre fermée : micro coupé
    expect(localStorage.getItem('muscu:count:voice')).toBe('1');
    m.unmount();
  });

  it('retenu : la fenêtre suivante s’ouvre à 0 et écoute', async () => {
    localStorage.setItem('muscu:count:voice', '1');
    const m = await mount();
    expect(m.reps()).toBe('0');
    expect(FakeRec.live()).toHaveLength(1);
    m.unmount();
  });

  it('⚠️ corrigé à la main : la phrase déjà entendue, renvoyée, n’écrase pas la correction', async () => {
    const m = await mount();
    await m.tap(m.q('count-voice')!);
    await m.hear('1 2 3 4 5', 0);
    await m.tap(m.button('Une rep de moins'));
    expect(m.reps()).toBe('4');
    await m.hear('1 2 3 4 5', 0);
    expect(m.reps()).toBe('4');
    await m.hear('cinq'); // une nouvelle phrase compte toujours
    expect(m.reps()).toBe('5');
    m.unmount();
  });

  it('⚠️ montée déjà ouverte, réglage allumé : elle écoute sans planter', async () => {
    localStorage.setItem('muscu:count:voice', '1');
    const m = await mount({}, true);
    expect(FakeRec.live()).toHaveLength(1);
    m.unmount();
  });

  it('« 14 à 20 kilos » remplit les deux, montre ce qui est entendu, et la correction tient', async () => {
    const m = await mount();
    await m.tap(m.q('count-voice')!);
    const kg = () =>
      document.body.querySelectorAll(
        'input[aria-label="Poids en kilos"]',
      ) as NodeListOf<HTMLInputElement>;
    const weight = () => kg()[kg().length - 1]!.value;
    await m.hear('14 à 20 kilos', 0);
    expect(m.reps()).toBe('14');
    expect(weight()).toBe('20');
    expect(m.q('count-heard')!.textContent).toContain('14 à 20 kilos');
    await m.tap(m.button('Plus de poids'));
    await m.hear('14 à 20 kilos', 0); // la même phrase renvoyée : la correction reste
    expect(weight()).toBe('22.5');
    await m.tap(m.button('Valider'));
    expect(m.saved).toEqual([14]);
    m.unmount();
  });

  it('ni pour une durée, ni pour corriger une série déjà faite', async () => {
    localStorage.setItem('muscu:count:voice', '1');
    for (const props of [{ repOptions: [] }, { saveLabel: 'Enregistrer' }]) {
      const m = await mount(props);
      expect(m.q('count-voice')).toBeNull();
      expect(m.reps()).toBe('10');
      m.unmount();
    }
    expect(FakeRec.all).toHaveLength(0);
  });
});
