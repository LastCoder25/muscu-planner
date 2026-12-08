// 🎙️ Les MOTS de la commande vocale du chrono (« go » / « stop »). Pur, testé.
// Peu de mots exprès : chaque synonyme de plus est un déclenchement involontaire de plus.

export type VoiceCommand = 'go' | 'stop';

const WORDS: Record<string, VoiceCommand> = {
  go: 'go',
  top: 'go',
  partez: 'go',
  demarre: 'go',
  start: 'go',
  stop: 'stop',
  stoppe: 'stop',
  arrete: 'stop',
  termine: 'stop',
  fini: 'stop',
};

/** Toutes les commandes entendues dans une transcription, dans l'ordre. Mots ENTIERS, sans casse
 *  ni accents (« Arrête ! » → stop ; « gorge » ne vaut rien). */
export function voiceCommandsIn(transcript: string): VoiceCommand[] {
  return transcript
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .split(/[^a-z]+/)
    .flatMap((w) => (Object.hasOwn(WORDS, w) ? [WORDS[w]!] : []));
}
