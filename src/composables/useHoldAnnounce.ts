import { ref, watch, type Ref } from 'vue';
import { announceMark, parseAnnounce, spokenDuration, type AnnouncePref } from '@/lib/holdAnnounce';

const KEY = 'muscu:hold:announce';

/** UNE préférence pour toute l'app (module) : chaque ligne d'une page a son chrono, et l'allumer
 *  sur l'une doit valoir tout de suite pour les autres. */
let pref: Ref<AnnouncePref> | null = null;
function announcePref(): Ref<AnnouncePref> {
  if (pref) return pref;
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(KEY);
  } catch {
    /* stockage indisponible : la préférence ne survit pas */
  }
  const p = ref(parseAnnounce(stored));
  watch(
    p,
    (v) => {
      try {
        localStorage.setItem(KEY, JSON.stringify(v));
      } catch {
        /* idem */
      }
    },
    { deep: true, flush: 'sync' },
  );
  pref = p;
  return p;
}

function synth(): SpeechSynthesis | null {
  return (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis ?? null;
}

function say(text: string) {
  const s = synth();
  if (!s) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'fr-FR';
    s.cancel(); // jamais d'annonces qui s'empilent
    s.speak(u);
  } catch {
    /* pas de voix sur cet appareil : le chrono marche sans */
  }
}

/**
 * 🔊 Annonce la durée tenue à chaque palier. `follow(secondes)` à chaque rafraîchissement du
 * chrono, `reset()` quand il s'arrête. La voix est celle du téléphone (synthèse du navigateur).
 */
export function useHoldAnnounce() {
  const settings = announcePref();
  let last = 0;
  function follow(sec: number) {
    const mark = announceMark(sec, settings.value.every);
    if (mark === last) return;
    // Un réglage changé en cours de tenue peut faire « reculer » le palier : on se recale sans parler.
    const forward = mark > last;
    last = mark;
    if (forward && mark > 0 && settings.value.on) say(spokenDuration(mark));
  }
  function reset() {
    last = 0;
    if (settings.value.on) synth()?.cancel();
  }
  return { settings, supported: synth() !== null, follow, reset };
}
