// @vitest-environment happy-dom
//
// 🎙️ Commande vocale du chrono (essai, demandé : « lancer une reconnaissance vocale pour qu'il lance
// les timers et arrête les timers »). Le VRAI composant, avec une reconnaissance simulée : le micro
// n'écoute que réglage allumé ET écran ouvert, « go » lance, « stop » arrête.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { DEFAULT_HOLD_SETTINGS, parseHoldSettings, type HoldSettings } from '@/lib/holdTimer';
import { voiceCommandsIn } from '@/lib/voiceCommand';

class FakeRec {
  static all: FakeRec[] = [];
  static live = () => FakeRec.all.filter((r) => r.on);
  lang = '';
  continuous = false;
  interimResults = false;
  on = false;
  results: { transcript: string }[][] = [];
  onresult: ((e: { resultIndex: number; results: unknown }) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start() {
    this.on = true;
    FakeRec.all.push(this);
  }
  abort() {
    this.on = false;
  }
  /** Le navigateur entend `text` (nouveau résultat, ou le résultat `at` qui s'allonge). */
  say(text: string, at = this.results.length) {
    this.results[at] = [{ transcript: text }];
    this.onresult?.({ resultIndex: at, results: this.results });
  }
}
const mic = () => FakeRec.live().at(-1)!;

describe('🎙️ les mots de commande', () => {
  it('mots entiers, sans casse ni accents', () => {
    expect(voiceCommandsIn('Go !')).toEqual(['go']);
    expect(voiceCommandsIn('Arrête')).toEqual(['stop']);
    expect(voiceCommandsIn('go puis stop')).toEqual(['go', 'stop']);
    expect(voiceCommandsIn('stop')).toEqual(['stop']); // « top » (go) n'y est pas lu
    expect(voiceCommandsIn('ma gorge, un gorille, constructor')).toEqual([]);
  });
  it('éteinte par défaut, y compris sur des réglages d’avant', () => {
    expect(DEFAULT_HOLD_SETTINGS.voice).toBe(false);
    expect(parseHoldSettings('{"mode":"timer"}').voice).toBe(false);
    expect(parseHoldSettings('{"voice":true}').voice).toBe(true);
  });
});

describe('🎙️ HoldTimerButton à la voix', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T10:00:00Z'));
    localStorage.clear();
    FakeRec.all = [];
    vi.stubGlobal('webkitSpeechRecognition', FakeRec);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const mount = async (settings: Partial<HoldSettings>) => {
    localStorage.setItem(
      'muscu:hold:settings',
      JSON.stringify({ ...DEFAULT_HOLD_SETTINGS, ...settings }),
    );
    const { default: HoldTimerButton } = await import('@/components/HoldTimerButton.vue');
    const got: number[] = [];
    const app = createApp({
      render: () => h(HoldTimerButton, { label: 'Planche', onFinish: (s: number) => got.push(s) }),
    });
    app.config.warnHandler = () => {};
    const host = document.createElement('div');
    document.body.appendChild(host);
    app.mount(host);
    await nextTick();
    const q = (t: string) => host.querySelector(`[data-test="${t}"]`) as HTMLElement | null;
    const tap = async (t: string) => {
      q(t)!.click();
      await nextTick();
    };
    return { got, q, tap, unmount: () => app.unmount() };
  };

  it('réglage éteint : le micro ne s’ouvre jamais', async () => {
    const m = await mount({});
    await m.tap('hold-open');
    expect(FakeRec.all).toHaveLength(0);
    m.unmount();
  });

  it('allumé : écoute à l’ouverture, « go » lance, « stop » arrête le chrono, puis le micro se coupe', async () => {
    const m = await mount({ voice: true, prepSec: 0 });
    expect(FakeRec.all).toHaveLength(0); // écran fermé : pas de micro
    await m.tap('hold-open');
    expect(mic().lang).toBe('fr-FR');
    expect(m.q('hold-mic')!.textContent).toContain('go');
    mic().say('go');
    await nextTick();
    expect(m.q('hold-run')).not.toBeNull();
    vi.advanceTimersByTime(20_000);
    mic().say('stop');
    await nextTick();
    // Le chrono passe par le contrôle : rien n'est enregistré avant validation, micro coupé.
    expect(m.q('hold-review-val')!.textContent!.trim()).toBe('0:20');
    expect(m.got).toEqual([]);
    expect(FakeRec.live()).toHaveLength(0);
    m.unmount();
  });

  it('⚠️ un même mot répété par le navigateur ne rejoue pas ; le résultat qui s’allonge, si', async () => {
    const m = await mount({ voice: true, prepSec: 5 });
    await m.tap('hold-open');
    const r = mic();
    r.say('go');
    await nextTick();
    expect(m.q('hold-prep')).not.toBeNull();
    r.say('go', 0); // le même résultat provisoire, renvoyé
    await nextTick();
    expect(m.q('hold-prep')).not.toBeNull();
    // Annulé au doigt : le MÊME résultat renvoyé ne doit pas relancer tout seul.
    await m.tap('hold-cancel');
    r.say('go', 0);
    await nextTick();
    expect(m.q('hold-prep')).toBeNull();
    r.say('go'); // un nouveau « go », lui, relance
    await nextTick();
    expect(m.q('hold-prep')).not.toBeNull();
    r.say('go stop', 1); // il s'allonge : « stop » pendant la préparation l'annule
    await nextTick();
    expect(m.q('hold-prep')).toBeNull();
    expect(m.q('hold-start')).not.toBeNull();
    m.unmount();
  });

  it('minuteur fini : « stop » valide la série à la durée visée', async () => {
    const m = await mount({ voice: true, mode: 'timer', targetSec: 30, prepSec: 0 });
    await m.tap('hold-open');
    mic().say('go');
    await nextTick();
    vi.advanceTimersByTime(31_000);
    await nextTick();
    mic().say('stop');
    await nextTick();
    expect(m.got).toEqual([30]);
    m.unmount();
  });

  it('l’écoute coupée par un silence repart ; un refus du micro ne boucle pas', async () => {
    const m = await mount({ voice: true });
    await m.tap('hold-open');
    const first = mic();
    first.on = false;
    first.onend!();
    vi.advanceTimersByTime(500);
    expect(FakeRec.all).toHaveLength(2);
    const second = mic();
    second.onerror!({ error: 'not-allowed' });
    second.on = false;
    second.onend!();
    vi.advanceTimersByTime(5_000);
    await nextTick();
    expect(FakeRec.all).toHaveLength(2);
    expect(m.q('hold-mic')!.textContent).toContain('Micro indisponible');
    m.unmount();
  });
});
