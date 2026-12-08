import type { Ref } from 'vue';
import { voiceCommandsIn, type VoiceCommand } from '@/lib/voiceCommand';
import { useSpeechListen } from './useSpeechListen';

/**
 * 🎙️ Écoute « go » / « stop » tant que `wanted` est vrai (`useSpeechListen`). Un même mot d'une même
 * phrase, renvoyée plus longue par le navigateur, ne déclenche qu'une fois.
 */
export function useVoiceCommand(wanted: Ref<boolean>, onCommand: (c: VoiceCommand) => void) {
  /** Combien de mots de commande déjà joués, par phrase. */
  const seen = new Map<string, number>();
  return useSpeechListen(wanted, (session, index, text) => {
    const key = `${session}:${index}`;
    const found = voiceCommandsIn(text);
    if (found.length <= (seen.get(key) ?? 0)) return;
    seen.set(key, found.length);
    onCommand(found[found.length - 1]!);
  });
}
