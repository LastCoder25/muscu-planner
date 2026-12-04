// useDatedXp — TOUTES les activités de sport DATÉES, avec l'XP de chacune (v1.384.0).
//
// Extrait tel quel de la page Agenda (qui garde son affichage) pour que la SAISON lise la MÊME liste :
// séances, tennis, cardio, défis, Défi 360, boss d'amis. ⚠️ Aucune règle d'XP n'est écrite ici : tout
// vient des libs (`sessionXp`, `cardioSessionXp`, `challengeDayXp`, `comboXpByExoDay`…). Une
// seconde copie finirait par ne plus dire la même chose que l'Agenda (déjà arrivé : « 1 XP » pour
// ~24 gagnés).
import { computed } from 'vue';
import { useLogsStore } from '@/stores/logs';
import { useTennisStore } from '@/stores/tennis';
import { useCardioStore } from '@/stores/cardio';
import { useChallengesStore } from '@/stores/challenges';
import { useComboStore } from '@/stores/combo';
import { useProfileStore } from '@/stores/profile';
import { useFriendBossStore } from '@/stores/friendBoss';
import { useMyBossDays } from '@/composables/useMyBossDays';
import { challengeDayXp, challengeValueUnit } from '@/lib/challenges';
import { comboXpByExoDay } from '@/lib/combo';
import {
  sessionXp,
  otherSportXp,
  cardioSessionXp,
  drillSessionXp,
  estimateKm,
} from '@/lib/athlete';
import { ACTIVITY_LABELS, ACTIVITY_ICONS, paceLabel, isCardioOutingChallenge } from '@/data/cardio';

// Disciplines « spécifiques » (tennis/prépa…) : comptent leur XP mais N'alimentent
// PAS l'énergie d'aventure (fond = muscu + cardio + autre sport uniquement).
const SPECIFIQUE_DISC = new Set(['crossfit', 'hyrox', 'mobilite', 'prepa_physique']);

export interface Entry {
  ts: number;
  kind: 'muscu' | 'tennis' | 'cardio' | 'challenge' | 'combo' | 'boss';
  icon: string;
  title: string;
  meta: string;
  xp: number; // XP gagnée par l'activité
  energy: number; // énergie d'aventure gagnée (= XP si activité de fond, 0 sinon)
  source: string; // libellé de la provenance (chip) : Séance / Cardio / Challenge / Défi 360…
  link?: string; // route ouverte au clic (le défi/la séance correspondante)
}

function fmtDur(min?: number): string {
  if (!min) return '';
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h && m) return `${h} h ${m}`;
  if (h) return `${h} h`;
  return `${m} min`;
}
/**
 * Une liste de valeurs qui TIENT dans la largeur (« 10 / 9 / 11 »).
 *
 * ⚠️ `join('/')` produisait une chaîne SANS ESPACE, donc **sans aucun point de césure** :
 * `min-width: 0` laisse rétrécir la BOÎTE, il ne coupe pas le TEXTE — une douzaine de
 * séries débordait donc vers la droite. Les espaces autour du séparateur rendent la
 * coupure possible ENTRE deux valeurs.
 *
 * ⚠️ Et jamais `overflow-wrap: anywhere` SEUL sur ces listes : il couperait au milieu
 * d'un nombre, et « 1 » en fin de ligne puis « 0 » au début de la suivante se lit comme
 * deux valeurs au lieu d'une. Ici la coupure ne peut tomber qu'entre deux séries.
 */
function numList(v: readonly number[]): string {
  return v.join(' / ');
}

export function useDatedXp() {
  const logs = useLogsStore();
  const tennis = useTennisStore();
  const cardio = useCardioStore();
  const challenges = useChallengesStore();
  const combo = useComboStore();
  const profile = useProfileStore();
  const friendBoss = useFriendBossStore();
  const bossDays = useMyBossDays();

  /** Toutes les activités, sans fenêtre : à l'appelant de filtrer (une semaine, une saison…). */
  const entries = computed<Entry[]>(() => {
    const out: Entry[] = [];
    for (const r of logs.all) {
      const exos = r.payload.exercises?.length ?? 0;
      const bits = [fmtDur(r.payload.duration_min), exos ? `${exos} exos` : ''].filter(Boolean);
      const disc = r.payload.discipline ?? 'musculation';
      const xp =
        disc === 'autre_sport'
          ? otherSportXp(r.payload.duration_min ?? 0, r.payload.name)
          : sessionXp(r.payload);
      out.push({
        ts: Date.parse(r.performed_at),
        kind: 'muscu',
        icon: 'fitness_center',
        title: r.payload.name || 'Séance',
        meta: bits.join(' · '),
        xp,
        energy: SPECIFIQUE_DISC.has(disc) ? 0 : xp, // spécifique = XP mais pas d'énergie
        source:
          disc === 'autre_sport' ? 'Autre sport' : disc === 'prepa_physique' ? 'Prépa' : 'Séance',
        link: `/bilan/${r.id}?h=1`,
      });
    }
    for (const r of tennis.logs) {
      out.push({
        ts: Date.parse(r.performed_at),
        kind: 'tennis',
        icon: 'sports_tennis',
        title: r.payload.name || 'Tennis',
        meta: fmtDur(r.payload.duration_min),
        xp: drillSessionXp(r.payload),
        energy: 0, // tennis exclu de l'énergie d'aventure
        source: 'Tennis',
        link: `/court/bilan/${r.id}?h=1`,
      });
    }
    // DÉDUP anti-doublon : une sortie MIROIR (créée depuis un défi) ne s'affiche pas
    // s'il existe déjà une saisie MANUELLE du même jour+activité (elle la couvre), et
    // au plus UN miroir par (défi, jour). (Sinon marches en double dans l'agenda.)
    const dayOf = (iso: string) => iso.slice(0, 10);
    const manualDayAct = new Set(
      cardio.logs
        .filter((r) => !r.payload.challenge_id)
        .map((r) => `${r.payload.activity}|${dayOf(r.performed_at)}`),
    );
    const seenMirror = new Set<string>();
    for (const r of cardio.logs) {
      const p = r.payload;
      const day = dayOf(r.performed_at);
      // km affiché (arrondi ; à défaut de distance saisie, estimé depuis les pas).
      const km = estimateKm(p);
      if (p.challenge_id) {
        // Miroir SANS contenu réel (0 km ET 0 min) = artefact (jour auto-clos à target 0)
        // → jamais affiché (ticket 72996f3b : marche fantôme le lundi).
        if (!km && !(p.duration_min ?? 0)) continue;
        if (manualDayAct.has(`${p.activity}|${day}`)) continue; // couvert par une saisie manuelle
        const key = `${p.challenge_id}|${p.challenge_day ?? day}`;
        if (seenMirror.has(key)) continue; // déjà un miroir pour ce (défi, jour)
        seenMirror.add(key);
      }
      const bits = [
        km ? `${km.toFixed(1)} km` : '',
        fmtDur(p.duration_min),
        paceLabel(p.distance_km, p.duration_min) ?? '',
      ].filter(Boolean);
      const xp = p.challenge_id ? 0 : cardioSessionXp(p); // sortie miroir = 0 (déjà comptée par le défi)
      out.push({
        ts: Date.parse(r.performed_at),
        kind: 'cardio',
        icon: ACTIVITY_ICONS[p.activity] ?? 'directions_run',
        title: ACTIVITY_LABELS[p.activity] ?? 'Cardio',
        meta: bits.join(' · '),
        xp,
        energy: xp,
        // Sortie miroir (issue d'un défi) → ouvre le défi ; sinon la page Cardio.
        source: p.challenge_id ? 'Challenge' : 'Cardio',
        link: p.challenge_id ? `/challenges/${p.challenge_id}` : '/cardio',
      });
    }
    // Reps de défis jour par jour, SAUF les vraies sorties cardio (marche/course/
    // vélo) déjà couvertes par les sorties miroir. Le conditionnement (jumping
    // jacks…) n'a pas de miroir → il reste affiché ici.
    for (const c of challenges.list) {
      if (isCardioOutingChallenge(c)) continue;
      // ⚠️ Cette copie était juste, mais SEULEMENT grâce au `continue` ci-dessus (qui
      // écarte distance et sorties) : elle ne le disait pas, et sa branche « km » était
      // morte. La lib donne la même réponse sans dépendre d'une ligne située plus haut.
      const uLabel = challengeValueUnit(c.unit, c.exercise_id);
      for (const p of c.progress) {
        if (!(p.done > 0)) continue;
        const [y, m, dd] = p.date.split('-').map(Number);
        const ts = new Date(y!, (m ?? 1) - 1, dd ?? 1, 12).getTime();
        const xp = challengeDayXp(c, p);
        // Détail par série si saisi (ex. « 10/9/11 reps ») ; sinon le total du jour.
        // 🔁 Des prises (« +1 ») : le total du jour, jamais « 1/1/2/1/1… ».
        const setReps = (p.sets ?? []).some((s) => s.mini)
          ? []
          : (p.sets ?? []).map((s) => s.reps).filter((r) => r > 0);
        const meta =
          c.unit === 'reps' && setReps.length > 1
            ? `${numList(setReps)} ${uLabel}`
            : `${p.done} ${uLabel}`;
        out.push({
          ts,
          kind: 'challenge',
          icon: 'emoji_events',
          title: c.exercise_name,
          meta,
          xp,
          energy: xp, // défis muscu/cardio → comptent dans le fond → énergie
          source: 'Challenge',
          link: `/challenges/${c.id}`,
        });
      }
    }
    // Défi 360 (combo) : les séries/reps de CHAQUE exo, jour par jour → visibles dans
    // l'agenda et cliquables vers le détail du 360.
    for (const c of combo.list) {
      // ⚠️ L'XP vient de la lib (`comboXpByExoDay`) : elle compte la DURÉE créditée, les reps
      // et le tonnage comme le total. L'ancien calcul local n'en gardait que les reps, sans
      // × XP_MULT — une série de tractions s'affichait « 1 XP » pour ~24 réellement gagnés.
      for (const g of comboXpByExoDay(c, profile.bodyKg)) {
        const [y, m, dd] = g.date.split('-').map(Number);
        const ts = new Date(y!, (m ?? 1) - 1, dd ?? 1, 12).getTime();
        const reps = g.sets.reduce((acc, s) => acc + (s.reps || 0), 0);
        const repsList = g.sets.map((s) => s.reps).filter((r) => r > 0);
        const meta =
          g.mode === 'time'
            ? `${reps} s`
            : g.mode === 'reps'
              ? `${reps} reps`
              : `${g.sets.length} série${g.sets.length > 1 ? 's' : ''}${
                  repsList.length ? ' · ' + numList(repsList) + (g.hold ? ' s' : ' reps') : ''
                }`;
        out.push({
          ts,
          kind: 'combo',
          icon: 'track_changes',
          title: g.exerciseName,
          meta,
          xp: g.xp,
          energy: g.xp, // le Défi 360 alimente la piste Muscu → énergie
          source: 'Défi 360',
          link: `/combo/${c.id}`,
        });
      }
    }
    // Boss entre amis : les reps de MES frappes, jour par jour. La règle (qui compte, quelle
    // XP, quelle unité) vit dans la lib — ici on ne fait que la traduire en entrée d'agenda.
    for (const e of bossDays.entries.value) {
      const [y, m, dd] = e.day.split('-').map(Number);
      out.push({
        ts: new Date(y!, (m ?? 1) - 1, dd ?? 1, 12).getTime(),
        kind: 'boss',
        icon: 'local_fire_department',
        title: e.title,
        meta:
          e.units.length > 1
            ? `${e.units.length} frappes · ${numList(e.units)} ${e.unit}`
            : `${e.total} ${e.unit}`,
        xp: e.xp,
        energy: e.xp, // muscu (ou cardio pour un boss de conditionnement) → fond → énergie
        source: 'Boss amis',
        link: '/boss-amis',
      });
    }
    return out;
  });

  /** Charge ce qui manque (les stores ne rechargent pas ce qu'ils ont déjà). */
  async function load(): Promise<void> {
    await Promise.all([
      logs.fetchAll().catch(() => undefined),
      tennis.fetchLogs().catch(() => undefined),
      cardio.fetchLogs().catch(() => undefined),
      challenges.list.length ? Promise.resolve() : challenges.fetchMine().catch(() => undefined),
      combo.list.length ? Promise.resolve() : combo.fetchMine().catch(() => undefined),
      friendBoss.loaded ? Promise.resolve() : friendBoss.fetchMine().catch(() => undefined),
    ]);
  }

  return { entries, load };
}
