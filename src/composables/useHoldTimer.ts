import { computed, onBeforeUnmount, ref, watch } from 'vue';
import {
  holdCues,
  holdLoggedSec,
  holdView,
  extendHoldRun,
  parseHoldSettings,
  startHoldRun,
  type HoldCue,
  type HoldRun,
  type HoldSettings,
  type HoldView,
} from '@/lib/holdTimer';
import { useHoldAnnounce } from './useHoldAnnounce';

const SETTINGS_KEY = 'muscu:hold:settings';
/** Rafraîchissement de l'écran. Le TEMPS, lui, vient de l'horloge (`holdView`) : un intervalle
 *  qui retarde (écran éteint, onglet en veille) ne fausse jamais la durée enregistrée. */
const REFRESH_MS = 200;

function readSettings(): HoldSettings {
  try {
    return parseHoldSettings(localStorage.getItem(SETTINGS_KEY));
  } catch {
    return parseHoldSettings(null);
  }
}

// ── Signaux : bips (WebAudio) et vibration. Tout est facultatif — un appareil sans l'un ou
// l'autre (iPhone : pas de vibration) fonctionne, simplement sans.
type AudioCtor = typeof AudioContext;
function audioCtor(): AudioCtor | null {
  const w = globalThis as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}
const CUE_BEEP: Record<HoldCue, { hz: number; ms: number; times: number }> = {
  tick: { hz: 660, ms: 110, times: 1 },
  go: { hz: 990, ms: 380, times: 1 },
  // UN SEUL bip de fin, long et aigu (demandé : « juste un bip pour dire que c'est terminé »).
  end: { hz: 1175, ms: 700, times: 1 },
};
const CUE_VIBRATE: Record<HoldCue, number[]> = {
  tick: [50],
  go: [220],
  end: [500],
};

/**
 * Le minuteur / chrono d'UNE tenue à la fois, partagé par tous les écrans qui en ont une
 * (Défi 360, défis, séance libre, séance live). Il ne sait rien de l'écran : à la fin il rend
 * des SECONDES (`onFinish`), l'écran les enregistre comme il enregistrait une pause de chrono.
 *
 * - `start()` : à appeler depuis un TOUCHER (le navigateur n'autorise le son qu'après un geste).
 * - `stop()` : « j'ai fini » — enregistre le temps réellement tenu (rien pendant la préparation).
 * - `cancel()` : on abandonne, rien n'est enregistré.
 * - Un minuteur qui arrive à sa cible NE S'ENREGISTRE PAS tout seul (v1.349.0) : l'écran reste à 0,
 *   un seul bip retentit, et la série s'enregistre à la cible EXACTE quand on valide (`stop()`).
 */
export function useHoldTimer(onFinish: (sec: number) => void) {
  const settings = ref<HoldSettings>(readSettings());
  watch(
    settings,
    (v) => {
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(v));
      } catch {
        /* stockage indisponible : les réglages ne survivent pas, rien de grave */
      }
    },
    { deep: true },
  );

  const announce = useHoldAnnounce();
  /** Relit les réglages : chaque ligne d'une page a son chrono, un autre a pu les changer. */
  function reload() {
    if (!run.value) settings.value = readSettings();
  }

  const run = ref<HoldRun | null>(null);
  const now = ref(Date.now());
  const view = computed<HoldView | null>(() => (run.value ? holdView(run.value, now.value) : null));
  const active = computed(() => run.value !== null);

  let timer: ReturnType<typeof setInterval> | undefined;
  let last: HoldView | null = null;
  let ctx: AudioContext | null = null;
  let wake: { release: () => Promise<void> } | null = null;

  function beep(cue: HoldCue) {
    if (!run.value || !settings.value.signals) return;
    try {
      navigator.vibrate?.(CUE_VIBRATE[cue]);
    } catch {
      /* pas de vibration */
    }
    if (!ctx) return;
    const { hz, ms, times } = CUE_BEEP[cue];
    const t0 = ctx.currentTime;
    for (let i = 0; i < times; i++) {
      const at = t0 + (i * (ms + 90)) / 1000;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = hz;
      osc.connect(gain);
      gain.connect(ctx.destination);
      // Une enveloppe courte : sans elle le bip claque.
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.35, at + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + ms / 1000);
      osc.start(at);
      osc.stop(at + ms / 1000 + 0.02);
    }
  }

  async function lockScreen() {
    try {
      const nav = navigator as unknown as {
        wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (nav.wakeLock && !wake) wake = await nav.wakeLock.request('screen');
    } catch {
      wake = null; // refusé (économie d'énergie…) : la tenue se mesure quand même
    }
  }
  function unlockScreen() {
    const w = wake;
    wake = null;
    void w?.release().catch(() => undefined);
  }

  function clear() {
    clearInterval(timer);
    timer = undefined;
    run.value = null;
    last = null;
    announce.reset();
    unlockScreen();
    document.removeEventListener('visibilitychange', onVisible);
  }

  function refresh() {
    if (!run.value) return;
    now.value = Date.now();
    const v = holdView(run.value, now.value);
    for (const cue of holdCues(last, v)) beep(cue);
    last = v;
    // 🔊 La durée tenue, à voix haute. Pas dans les 3 dernières secondes d'un minuteur : le
    // décompte en bips et le bip de fin parlent déjà.
    if (v.phase === 'run' && (v.remainingSec === null || v.remainingSec > 3))
      announce.follow(v.heldSec);
    // Minuteur arrivé à sa cible : on RESTE sur l'écran (à 0), un seul bip (cue « end », émis par
    // holdCues) et on n'enregistre qu'à la validation (« OK »). Ne pas enregistrer ici : celui qui
    // est debout, loin du téléphone, ne doit pas voir sa série validée avant d'avoir entendu le bip.
  }
  /** L'écran se rallume : on rattrape tout de suite (et on redemande le verrou d'écran, que le
   *  navigateur retire quand la page passe en arrière-plan). */
  function onVisible() {
    if (document.visibilityState === 'visible') {
      refresh();
      if (run.value) void lockScreen();
    }
  }

  /** Prépare le son DANS un geste du joueur : un départ à la voix n'en est pas un, et le
   *  navigateur laisserait les bips muets. */
  function prime() {
    const C = audioCtor();
    if (C && !ctx) {
      try {
        ctx = new C();
      } catch {
        ctx = null;
      }
    }
    void ctx?.resume?.().catch(() => undefined);
  }

  function start() {
    if (run.value) return;
    prime();
    now.value = Date.now();
    run.value = startHoldRun(settings.value, now.value);
    last = null;
    document.addEventListener('visibilitychange', onVisible);
    void lockScreen();
    timer = setInterval(refresh, REFRESH_MS);
    refresh();
  }

  /** « J'ai fini » : enregistre ce qui a été tenu (jamais la préparation). */
  function stop() {
    const v = view.value;
    if (!run.value || !v) return;
    const sec = holdLoggedSec(holdView(run.value, Date.now()));
    clear();
    if (sec > 0) onFinish(sec);
  }
  /** « J'ai arrêté » SANS enregistrer : rend le temps tenu et coupe le chrono. Sert à l'écran de
   *  contrôle du chrono (v1.370.0) : on a pu l'arrêter une ou deux secondes après la fin réelle de
   *  la tenue, l'écran hôte laisse corriger avant d'appeler `onFinish` lui-même. 0 = rien tenu. */
  function halt(): number {
    if (!run.value) return 0;
    const sec = holdLoggedSec(holdView(run.value, Date.now()));
    clear();
    return sec;
  }
  function cancel() {
    clear();
  }
  /** « J'en refais un peu » : allonge le minuteur en cours (pendant la tenue, ou même juste après
   *  le bip : il repart). Sans effet en préparation, en chrono, ou sans tenue en cours. */
  function extend(sec: number) {
    const r = run.value;
    if (!r || r.mode !== 'timer') return;
    if (holdView(r, Date.now()).phase === 'prep') return;
    run.value = extendHoldRun(r, sec);
    refresh();
  }

  // Quitter l'écran en pleine tenue : on garde ce qui a été tenu (comme l'ancien chrono).
  onBeforeUnmount(() => {
    if (run.value) stop();
    void ctx?.close?.().catch(() => undefined);
    ctx = null;
  });

  const finished = computed(() => view.value?.phase === 'done');

  return { settings, view, active, finished, reload, prime, start, stop, halt, cancel, extend };
}
