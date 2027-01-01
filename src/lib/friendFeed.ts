// friendFeed.ts — l'avancement des amis, DÉRIVÉ de l'existant.
//
// Aucune table, aucune colonne, aucun trigger : `challenges` et `combo_challenges`
// portent déjà `created_at`, `updated_at` et `status`, et les policies
// `challenges_read_friends` / `combo_read_friends` (migr. 0058) en autorisent déjà la
// lecture. Les tuiles de la page Amis ne sont qu'une LECTURE de ces lignes.
//
// Pur et testable : aucune horloge interne, `todayIso` est toujours passé.
import { challengeNextStatus, challengeStats, type Challenge } from './challenges';
import { activeCombo, comboNextStatus, comboProgressPct, type ComboChallenge } from './combo';
import { addDaysUtcIso } from './startDate';

/** Horodatages portés par les LIGNES en base. Volontairement déclarés ici et non
 *  dans `Challenge`/`ComboChallenge` : c'est de la persistance, pas du contrat
 *  d'entraînement — inutile d'obliger tout le code métier à les porter. */
export interface RowStamps {
  created_at: string;
  updated_at: string;
}

/** Entraînement d'un ami, tel que le store le récupère. */
export interface FriendTraining {
  userId: string;
  pseudo: string;
  challenges: (Challenge & RowStamps)[];
  combos: (ComboChallenge & RowStamps)[];
}

/** Au-delà, la réponse à une proposition de défi partagé n'est plus une nouvelle. */
export const FEED_RECENT_DAYS = 14;

/** Ce que la tuile d'un ami montre. */
export interface FriendCard {
  userId: string;
  pseudo: string;
  /** Avancement 0..100 ; `null` = aucun défi en cours (ou rien qui ait un objectif). */
  pct: number | null;
  /** D'où vient `pct` : son Défi 360 s'il en a un, sinon la moyenne de ses challenges. */
  source: 'combo' | 'challenges' | null;
  /** Challenges en cours. */
  challenges: number;
  /** Dernière écriture sur un défi non abandonné ; `null` = jamais. */
  lastAt: string | null;
}

/** Le Défi 360 d'un ami à montrer (tuile ET détail) : celui en cours, sinon celui BOUCLÉ dont la
 *  période court encore — « rien en cours » effacerait sa réussite. */
export function shownCombo<T extends ComboChallenge>(
  list: readonly T[],
  todayIso: string,
): T | null {
  // ⚠️ Le plus récent d'abord : on prend le premier qui convient.
  const recent = [...list].sort((a, b) =>
    ((b as Partial<RowStamps>).created_at ?? '').localeCompare(
      (a as Partial<RowStamps>).created_at ?? '',
    ),
  );
  return (
    activeCombo(recent, todayIso) ??
    recent.find(
      (c) =>
        comboNextStatus(c, todayIso) === 'done' &&
        todayIso <= addDaysUtcIso(c.start_date, c.duration_days - 1),
    ) ??
    null
  );
}

export function friendCard(f: FriendTraining, todayIso: string): FriendCard {
  const combo = shownCombo(f.combos, todayIso);
  // ⚠️ STATUT RECALCULÉ : un ami qui n'a pas rouvert l'app a encore des défis « actifs » périmés.
  const running = f.challenges.filter((c) => challengeNextStatus(c, todayIso) === 'active');
  // 🔁 Découverte : pas d'objectif, donc pas de pourcentage.
  const goals = running.filter((c) => c.format !== 'open');
  const pct = combo
    ? comboProgressPct(combo)
    : goals.length
      ? Math.round(
          goals.reduce((s, c) => s + challengeStats(c, todayIso).completionPct, 0) / goals.length,
        )
      : null;
  const stamps = [...f.challenges, ...f.combos]
    .filter((r) => r.status !== 'abandoned')
    .map((r) => r.updated_at)
    .sort();
  return {
    userId: f.userId,
    pseudo: f.pseudo,
    pct,
    source: combo ? 'combo' : pct === null ? null : 'challenges',
    challenges: running.length,
    lastAt: stamps.at(-1) ?? null,
  };
}

/** Le plus récemment actif d'abord (c'est ce qui donne envie d'aller voir), puis par pseudo. */
export function sortFriendCards(cards: readonly FriendCard[]): FriendCard[] {
  return [...cards].sort(
    (a, b) => (b.lastAt ?? '').localeCompare(a.lastAt ?? '') || a.pseudo.localeCompare(b.pseudo),
  );
}

/** Libellé relatif court (« il y a 2 h », « hier ») — le fil se lit d'un coup d'œil. */
export function feedWhen(at: string, now: string): string {
  const ms = Date.parse(now) - Date.parse(at);
  if (!Number.isFinite(ms)) return '';
  const min = Math.floor(ms / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il y a ${h} h`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'hier';
  return `il y a ${d} j`;
}
