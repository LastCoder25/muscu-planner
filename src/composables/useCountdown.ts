// Un minuteur à étapes : il sonne et vibre à chaque changement, et garde l'écran allumé quand
// le navigateur le permet.
import { onBeforeUnmount, ref } from 'vue';
import { timerAt, type TimerPart } from '@/lib/stayStrong';

export function useCountdown() {
  const clock = ref<{ label: string; left: number } | null>(null);
  let timer: ReturnType<typeof setInterval> | undefined;
  let audio: AudioContext | undefined;
  let lock: { release(): Promise<void> } | undefined;

  function beep() {
    navigator.vibrate?.(300);
    if (!audio) return;
    const osc = audio.createOscillator();
    osc.frequency.value = 880;
    osc.connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + 0.35);
  }
  function stopTimer() {
    clearInterval(timer);
    clock.value = null;
    void lock?.release().catch(() => undefined);
    lock = undefined;
  }
  function runTimer(plan: readonly TimerPart[]) {
    stopTimer();
    // Créé pendant le toucher : sinon le navigateur refuse le son.
    if (typeof AudioContext !== 'undefined') audio ??= new AudioContext();
    const wake = (navigator as { wakeLock?: { request(t: string): Promise<typeof lock> } })
      .wakeLock;
    void wake
      ?.request('screen')
      .then((l) => (lock = l))
      .catch(() => undefined);
    const started = Date.now();
    let index = 0;
    const tick = () => {
      const at = timerAt(plan, (Date.now() - started) / 1000);
      if (!at) {
        clearInterval(timer);
        beep();
        clock.value = { label: 'C’est fini !', left: 0 };
        return;
      }
      if (at.index !== index) beep();
      index = at.index;
      clock.value = { label: plan[index]!.label, left: at.left };
    };
    tick();
    timer = setInterval(tick, 250);
  }
  onBeforeUnmount(stopTimer);
  return { clock, runTimer, stopTimer };
}
