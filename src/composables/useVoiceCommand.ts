import { onBeforeUnmount, ref, watch, type Ref } from 'vue';
import { voiceCommandsIn, type VoiceCommand } from '@/lib/voiceCommand';

interface Rec {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  abort(): void;
  onresult:
    | ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void)
    | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}

export type VoiceStatus = 'off' | 'listening' | 'blocked' | 'unsupported';

/** Les erreurs après lesquelles relancer ne sert à rien (micro refusé, absent, réseau coupé). */
const FATAL = new Set(['not-allowed', 'service-not-allowed', 'audio-capture', 'network']);
const RESTART_MS = 300;

function recognitionCtor(): (new () => Rec) | null {
  const w = globalThis as unknown as {
    SpeechRecognition?: new () => Rec;
    webkitSpeechRecognition?: new () => Rec;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * 🎙️ Écoute « go » / « stop » TANT QUE `wanted` est vrai (et jamais autrement : le micro se coupe
 * dès qu'on quitte l'écran). Le navigateur arrête l'écoute après un silence : on la relance. Les
 * résultats PROVISOIRES sont pris (la réaction n'attend pas la fin de la phrase) ; un même mot
 * d'un même résultat ne déclenche qu'une fois.
 */
export function useVoiceCommand(wanted: Ref<boolean>, onCommand: (c: VoiceCommand) => void) {
  const supported = recognitionCtor() !== null;
  const status = ref<VoiceStatus>(supported ? 'off' : 'unsupported');
  let rec: Rec | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;

  function begin() {
    const Ctor = recognitionCtor();
    if (!Ctor || rec || !wanted.value || document.visibilityState === 'hidden') return;
    const r = new Ctor();
    r.lang = 'fr-FR';
    r.continuous = true;
    r.interimResults = true;
    /** Combien de mots de commande déjà joués, par résultat. */
    const seen = new Map<number, number>();
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (rec !== r) return; // l'écoute a été coupée par la commande précédente
        const found = voiceCommandsIn(e.results[i]?.[0]?.transcript ?? '');
        if (found.length <= (seen.get(i) ?? 0)) continue;
        seen.set(i, found.length);
        onCommand(found[found.length - 1]!);
      }
    };
    r.onerror = (e) => {
      if (FATAL.has(e.error)) status.value = 'blocked';
    };
    r.onend = () => {
      if (rec !== r) return;
      rec = null;
      if (status.value === 'blocked') return;
      status.value = 'off';
      retry = setTimeout(begin, RESTART_MS);
    };
    try {
      rec = r;
      r.start();
      status.value = 'listening';
    } catch {
      rec = null;
      status.value = 'blocked';
    }
  }

  function end() {
    clearTimeout(retry);
    const r = rec;
    rec = null;
    r?.abort();
    if (supported) status.value = 'off';
  }

  function onVisibility() {
    if (document.visibilityState === 'hidden') end();
    else begin();
  }
  document.addEventListener('visibilitychange', onVisibility);

  watch(
    wanted,
    (v) => {
      if (v) begin();
      else end();
    },
    { immediate: true },
  );
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onVisibility);
    end();
  });

  return { supported, status };
}
