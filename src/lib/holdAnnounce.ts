// 🔊 L'ANNONCE À VOIX HAUTE de la durée d'une tenue (demandé : « une voix qui donne la durée,
// peut-être toutes les 15 secondes, désactivée par défaut, et gardée en mémoire »). Pur, testé.

export const ANNOUNCE_CHOICES = [10, 15, 30] as const;
export type AnnounceEvery = (typeof ANNOUNCE_CHOICES)[number];

export interface AnnouncePref {
  on: boolean;
  every: AnnounceEvery;
}

export const DEFAULT_ANNOUNCE: AnnouncePref = { on: false, every: 15 };

/** Relit la préférence sauvegardée : jamais d'erreur, jamais de valeur hors des choix. */
export function parseAnnounce(json: string | null | undefined): AnnouncePref {
  try {
    const o = (JSON.parse(json ?? 'null') ?? {}) as Record<string, unknown>;
    return {
      on: o.on === true,
      every: ANNOUNCE_CHOICES.find((c) => c === o.every) ?? DEFAULT_ANNOUNCE.every,
    };
  } catch {
    return { ...DEFAULT_ANNOUNCE };
  }
}

/** Le dernier palier atteint à `sec` secondes (0 avant le premier). Un écran qui s'est endormi
 *  n'annonce donc que le PLUS RÉCENT, jamais tous ceux qu'il a manqués. */
export function announceMark(sec: number, every: number): number {
  return Math.max(0, Math.floor(sec / every) * every);
}

/** « 45 secondes », « 1 minute », « 2 minutes 15 ». ⚠️ Aucun de ces mots ne doit être une
 *  commande vocale (`voiceCommand.ts`) : le micro peut entendre l'annonce. */
export function spokenDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  if (!m) return `${s} secondes`;
  const min = m > 1 ? `${m} minutes` : '1 minute';
  return s ? `${min} ${s}` : min;
}
