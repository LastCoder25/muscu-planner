import { onBeforeUnmount, ref, watch, type Ref } from 'vue';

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

/** Ce navigateur sait-il écouter ? */
export const speechSupported = (): boolean => recognitionCtor() !== null;

/**
 * 🎙️ Le micro, TANT QUE `wanted` est vrai (et jamais autrement). Le navigateur arrête l'écoute
 * après un silence : on la relance. Les résultats PROVISOIRES sont transmis (la réaction n'attend
 * pas la fin de la phrase) : `(session, index, texte)`, où `session` change à chaque relance et
 * `index` désigne la phrase — un même couple peut revenir, plus long.
 */
export function useSpeechListen(
  wanted: Ref<boolean>,
  onText: (session: number, index: number, text: string) => void,
) {
  const supported = recognitionCtor() !== null;
  const status = ref<VoiceStatus>(supported ? 'off' : 'unsupported');
  let rec: Rec | null = null;
  let session = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;

  function begin() {
    const Ctor = recognitionCtor();
    if (!Ctor || rec || !wanted.value || document.visibilityState === 'hidden') return;
    const r = new Ctor();
    const mine = ++session;
    r.lang = 'fr-FR';
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (rec !== r) return; // l'écoute a été coupée par ce qu'on vient d'entendre
        onText(mine, i, e.results[i]?.[0]?.transcript ?? '');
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
