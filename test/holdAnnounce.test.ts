// @vitest-environment happy-dom
//
// 🔊 La durée annoncée à voix haute pendant une tenue : éteinte par défaut, retenue sur
// l'appareil, un palier à la fois. Le VRAI composant, avec une synthèse vocale simulée.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { DEFAULT_HOLD_SETTINGS, type HoldSettings } from '@/lib/holdTimer';
import { announceMark, parseAnnounce, spokenDuration } from '@/lib/holdAnnounce';
import { voiceCommandsIn } from '@/lib/voiceCommand';

describe('🔊 les règles', () => {
  it('éteinte par défaut, 15 s, valeurs hors choix écartées', () => {
    for (const raw of [null, '', 'pas du json', 'null'])
      expect(parseAnnounce(raw)).toEqual({ on: false, every: 15 });
    expect(parseAnnounce('{"on":true,"every":30}')).toEqual({ on: true, every: 30 });
    expect(parseAnnounce('{"on":"oui","every":7}')).toEqual({ on: false, every: 15 });
  });
  it('le palier le plus récent seulement', () => {
    expect(announceMark(14, 15)).toBe(0);
    expect(announceMark(15, 15)).toBe(15);
    expect(announceMark(52.8, 15)).toBe(45);
  });
  it('se dit en français, sans jamais prononcer une commande vocale', () => {
    expect(spokenDuration(45)).toBe('45 secondes');
    expect(spokenDuration(60)).toBe('1 minute');
    expect(spokenDuration(75)).toBe('1 minute 15');
    expect(spokenDuration(150)).toBe('2 minutes 30');
    for (let s = 10; s <= 600; s += 5) expect(voiceCommandsIn(spokenDuration(s))).toEqual([]);
  });
});

describe('🔊 pendant une tenue', () => {
  let said: string[] = [];
  beforeEach(() => {
    vi.resetModules(); // la préférence est un singleton de module : chaque test repart du stockage
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T10:00:00Z'));
    localStorage.clear();
    said = [];
    vi.stubGlobal('speechSynthesis', {
      speak: (u: { text: string }) => said.push(u.text),
      cancel: () => undefined,
    });
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        lang = '';
        constructor(public text: string) {}
      },
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const mount = async (settings: Partial<HoldSettings>, count = 1) => {
    localStorage.setItem(
      'muscu:hold:settings',
      JSON.stringify({ ...DEFAULT_HOLD_SETTINGS, ...settings }),
    );
    const { default: HoldTimerButton } = await import('@/components/HoldTimerButton.vue');
    const hosts: HTMLElement[] = [];
    const apps = [];
    for (let i = 0; i < count; i++) {
      const app = createApp({ render: () => h(HoldTimerButton, { label: 'Planche' }) });
      app.config.warnHandler = () => {};
      const host = document.createElement('div');
      document.body.appendChild(host);
      app.mount(host);
      hosts.push(host);
      apps.push(app);
    }
    await nextTick();
    const q = (t: string, i = 0) => hosts[i]!.querySelector(`[data-test="${t}"]`) as HTMLElement;
    const tap = async (t: string, i = 0) => {
      q(t, i).click();
      await nextTick();
    };
    const wait = async (ms: number) => {
      vi.advanceTimersByTime(ms);
      await nextTick();
    };
    return { q, tap, wait, unmount: () => apps.forEach((a) => a.unmount()) };
  };

  it('éteinte par défaut : le chrono reste muet', async () => {
    const m = await mount({});
    await m.tap('hold-start');
    await m.wait(40_000);
    expect(said).toEqual([]);
    m.unmount();
  });

  it('allumée : annonce 15, 30, 45 secondes, et la préférence est retenue', async () => {
    const m = await mount({ prepSec: 5 });
    await m.tap('announce-toggle');
    expect(JSON.parse(localStorage.getItem('muscu:hold:announce')!).on).toBe(true);
    await m.tap('hold-start');
    await m.wait(5_000); // la préparation ne compte pas
    await m.wait(46_000);
    expect(said).toEqual(['15 secondes', '30 secondes', '45 secondes']);
    m.unmount();
  });

  it('l’intervalle se choisit, et on peut couper en pleine tenue', async () => {
    const m = await mount({});
    await m.tap('announce-toggle');
    await m.tap('announce-every-30');
    await m.tap('hold-start');
    await m.wait(31_000);
    expect(said).toEqual(['30 secondes']);
    await m.tap('announce-toggle'); // coupée sans arrêter le chrono
    await m.wait(40_000);
    expect(said).toEqual(['30 secondes']);
    expect(m.q('hold-run')).not.toBeNull();
    m.unmount();
  });

  it('minuteur : rien dans les 3 dernières secondes ni à la fin (les bips parlent)', async () => {
    const m = await mount({ mode: 'timer', targetSec: 32 });
    await m.tap('announce-toggle');
    await m.tap('hold-start');
    await m.wait(40_000);
    expect(said).toEqual(['15 secondes']);
    m.unmount();
  });

  it('⚠️ allumée sur une ligne de la page, elle vaut aussitôt pour les autres', async () => {
    const m = await mount({}, 2);
    await m.tap('announce-toggle', 0);
    expect(m.q('announce-toggle', 1).getAttribute('aria-pressed')).toBe('true');
    await m.tap('hold-start', 1);
    await m.wait(16_000);
    expect(said).toEqual(['15 secondes']);
    m.unmount();
  });
});
