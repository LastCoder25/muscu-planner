// @vitest-environment happy-dom
//
// 🎙️ Compter ses répétitions à voix haute. Les règles (pur), puis le VRAI dialogue de saisie avec
// une reconnaissance vocale simulée.
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { advanceCount } from '@/lib/repCount';

const say = (from: number, ...texts: string[]) => texts.reduce((c, t) => advanceCount(c, t), from);

describe('🎙️ le compte', () => {
  it('suit les nombres dits, en chiffres ou en mots', () => {
    expect(say(0, 'un', 'deux', 'trois')).toBe(3);
    expect(say(0, '1 2 3 4 5')).toBe(5);
    expect(say(15, 'seize dix-sept dix huit')).toBe(18);
    expect(say(20, 'vingt et un', 'vingt-deux')).toBe(22);
    expect(say(69, 'soixante-dix', 'soixante et onze')).toBe(71);
    expect(say(79, 'quatre-vingts', 'quatre-vingt-un')).toBe(81);
  });
  it('chiffres collés par la reconnaissance : relus un à un', () => {
    expect(say(0, '123')).toBe(3);
    expect(say(3, '456')).toBe(6);
    expect(say(0, '12')).toBe(2);
    expect(say(11, '12')).toBe(12);
    expect(say(8, '91011')).toBe(11);
  });
  it('⚠️ un nombre loin du compte ne le fait pas sauter, et il ne recule jamais', () => {
    expect(say(4, '20 kilos')).toBe(4);
    expect(say(4, 'cent')).toBe(4);
    expect(say(8, 'trois')).toBe(8);
    expect(say(3, 'allez encore, courage')).toBe(3);
  });
  it('la même phrase renvoyée ne change rien ; un nombre manqué se rattrape', () => {
    expect(say(0, '1 2 3', '1 2 3', '1 2 3 4')).toBe(4);
    expect(say(4, 'sept')).toBe(7);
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

  it('allumé : part de 0, suit le compte, et c’est le joueur qui valide', async () => {
    const m = await mount();
    await m.tap(m.q('count-voice')!);
    expect(m.reps()).toBe('0');
    expect(m.button('Valider').disabled).toBe(true); // rien entendu : rien à valider
    await m.hear('un deux trois');
    await m.hear('quatre cinq');
    expect(m.reps()).toBe('5');
    expect(m.saved).toEqual([]);
    await m.tap(m.button('Valider'));
    expect(m.saved).toEqual([5]);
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
    await m.hear('cinq'); // une nouvelle phrase compte, depuis la valeur corrigée
    expect(m.reps()).toBe('5');
    m.unmount();
  });

  it('⚠️ montée déjà ouverte, réglage allumé : elle écoute sans planter', async () => {
    localStorage.setItem('muscu:count:voice', '1');
    const m = await mount({}, true);
    expect(FakeRec.live()).toHaveLength(1);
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
