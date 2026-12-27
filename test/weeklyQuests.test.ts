import { describe, it, expect } from 'vitest';
import {
  weeklyQuests,
  questEntries,
  questTargets,
  weekStart,
  addDays,
  WEEKLY_QUESTS,
  parseQuestMark,
  questMark,
  QUEST_INFO,
  type QuestSources,
} from '@/lib/weeklyQuests';
import type { ComboChallenge } from '@/lib/combo';

const empty = (): QuestSources => ({
  sessions: [],
  cardio: [],
  tennis: [],
  challenges: [],
  combos: [],
  bossHits: [],
});
// Lundi 21 septembre 2026.
const MON = '2026-09-21';
const at = (d: string) => `${d}T10:00:00Z`;

/** Quatre semaines d'historique : `days` jours de muscu et `min` minutes de cardio par semaine. */
function history(days: number, min: number): QuestSources {
  const s = empty();
  for (let w = 1; w <= 4; w++) {
    const mon = addDays(MON, -7 * w);
    for (let d = 0; d < days; d++) s.sessions.push({ performed_at: at(addDays(mon, d)) });
    if (min) s.cardio.push({ performed_at: at(addDays(mon, 6)), payload: { duration_min: min } });
  }
  return s;
}

describe('🗓️ quêtes de la semaine — calendrier', () => {
  it('la semaine commence le lundi, quel que soit le jour', () => {
    for (let i = 0; i < 7; i++) expect(weekStart(addDays(MON, i))).toBe(MON);
    expect(weekStart(addDays(MON, 7))).toBe(addDays(MON, 7));
    expect(weekStart(addDays(MON, -1))).toBe(addDays(MON, -7));
  });
  it('à l’abri du fuseau : 365 jours consécutifs retombent sur un lundi', () => {
    for (let i = 0; i < 365; i++) {
      const w = weekStart(addDays('2026-01-01', i));
      expect(new Date(`${w}T00:00:00Z`).getUTCDay()).toBe(1);
    }
  });
});

describe('🗓️ quêtes de la semaine — les cibles suivent l’historique', () => {
  it('un débutant sans historique a des cibles accessibles', () => {
    const t = questTargets([], MON);
    expect(t.active_days).toBe(2);
    expect(t.strength_days).toBe(1);
    expect(t.cardio_minutes).toBe(WEEKLY_QUESTS.cardioMin);
    expect(t.variety).toBe(2);
  });
  it('un cran au-dessus d’une moyenne modeste, jamais au-delà de 6 jours', () => {
    expect(questTargets(questEntries(history(2, 0)), MON).active_days).toBe(3); // 2 jours/sem → +1
    expect(questTargets(questEntries(history(3, 60)), MON).active_days).toBe(4); // 4 jours actifs (3 muscu + 1 sortie) → pas de +1
    expect(questTargets(questEntries(history(7, 0)), MON).active_days).toBe(6);
  });
  it('les minutes de sortie : moyenne × marge, arrondie à la dizaine SUPÉRIEURE', () => {
    expect(questTargets(questEntries(history(0, 100)), MON).cardio_minutes).toBe(120);
    expect(questTargets(questEntries(history(0, 1000)), MON).cardio_minutes).toBe(
      WEEKLY_QUESTS.cardioMax,
    );
  });
  it('⚠️ la semaine EN COURS ne compte pas dans les cibles (elles ne bougent pas en route)', () => {
    const s = history(2, 0);
    const before = questTargets(questEntries(s), MON);
    for (let d = 0; d < 7; d++) s.sessions.push({ performed_at: at(addDays(MON, d)) });
    expect(questTargets(questEntries(s), MON)).toEqual(before);
  });
});

const quest = (s: QuestSources, kind: string, today = MON) =>
  weeklyQuests(s, today, null).quests.find((q) => q.kind === kind)!;

describe('🗓️ quêtes de la semaine — ce qui compte', () => {
  it('compte des JOURS distincts, pas des lignes', () => {
    const s = empty();
    s.sessions.push({ performed_at: at(MON) }, { performed_at: at(MON) });
    s.cardio.push({ performed_at: at(MON), payload: { duration_min: 30 } });
    expect(quest(s, 'active_days', addDays(MON, 3)).done).toBe(1);
  });
  it('une journée de défi VIDE ne compte pas ; un défi de sortie compte en cardio', () => {
    const s = empty();
    s.challenges.push({
      unit: 'reps',
      exercise_id: 'ex_pushup',
      progress: [
        { date: MON, done: 0 },
        { date: addDays(MON, 1), done: 20 },
      ],
    });
    s.challenges.push({
      unit: 'distance',
      exercise_id: 'ex_ch_marche_course',
      progress: [{ date: addDays(MON, 2), done: 3 }],
    });
    expect(questEntries(s)).toEqual([
      { day: addDays(MON, 1), kind: 'muscu', minutes: 0 },
      { day: addDays(MON, 2), kind: 'cardio', minutes: 0 },
    ]);
  });
  it('le Défi 360 et le boss entre amis rendent actif (muscu)', () => {
    const s = empty();
    s.combos.push({
      legs: [{ sets: [{ reps: 10, date: addDays(MON, 4) }] }],
    } as unknown as ComboChallenge);
    s.bossHits.push({ createdAt: Date.parse(at(addDays(MON, 5))) });
    expect(questEntries(s).map((e) => [e.day, e.kind])).toEqual([
      [addDays(MON, 4), 'muscu'],
      [addDays(MON, 5), 'muscu'],
    ]);
  });
  it('la variété compte les pratiques différentes', () => {
    const s = empty();
    s.sessions.push({ performed_at: at(MON) });
    s.tennis.push({ performed_at: at(addDays(MON, 1)) });
    const v = quest(s, 'variety');
    expect(v.done).toBe(2);
    expect(v.complete).toBe(true);
  });
  it('⚠️ une sortie cardio ou du tennis ne comptent pas comme des jours de muscu', () => {
    const s = empty();
    s.sessions.push({ performed_at: at(MON) });
    s.cardio.push({ performed_at: at(addDays(MON, 1)), payload: { duration_min: 40 } });
    s.tennis.push({ performed_at: at(addDays(MON, 2)) });
    // Le tennis n'est proposé qu'à qui en a déjà fait (cf. `isShown`).
    s.tennis.push({ performed_at: at(addDays(MON, -8)) }, { performed_at: at(addDays(MON, -25)) });
    s.sessions.push(
      { performed_at: at(addDays(MON, -8)) },
      { performed_at: at(addDays(MON, -25)) },
    );
    expect(quest(s, 'strength_days').done).toBe(1);
    expect(quest(s, 'tennis_days').done).toBe(1);
  });
  it('« autre sport » et prépa physique ne sont pas des jours de muscu', () => {
    const s = empty();
    s.sessions.push(
      { performed_at: at(MON), payload: { discipline: 'autre_sport' } },
      { performed_at: at(addDays(MON, 1)), payload: { discipline: 'prepa_physique' } },
      { performed_at: at(addDays(MON, 2)), payload: { discipline: 'musculation' } },
    );
    expect(questEntries(s).map((e) => e.kind)).toEqual(['other', 'tennis', 'muscu']);
  });
  it('⚠️ un « autre sport » nommé Tennis est du tennis ; le tennis de table non', () => {
    const s = empty();
    s.sessions.push(
      { performed_at: at(MON), payload: { discipline: 'autre_sport', name: 'Tennis' } },
      {
        performed_at: at(addDays(MON, 1)),
        payload: { discipline: 'autre_sport', name: 'Tennis de table' },
      },
      {
        performed_at: at(addDays(MON, 2)),
        payload: { discipline: 'autre_sport', name: ' tennis ' },
      },
    );
    expect(questEntries(s).map((e) => e.kind)).toEqual(['tennis', 'other', 'tennis']);
    s.tennis.push({ performed_at: at(addDays(MON, -8)) }, { performed_at: at(addDays(MON, -25)) });
    expect(quest(s, 'tennis_days', addDays(MON, 6)).done).toBe(2);
  });
  it('la régularité compte les deux moitiés de la semaine', () => {
    const s = empty();
    s.sessions.push({ performed_at: at(MON) });
    expect(quest(s, 'regularity', addDays(MON, 6)).done).toBe(1);
    s.sessions.push({ performed_at: at(addDays(MON, 3)) });
    expect(quest(s, 'regularity', addDays(MON, 6)).complete).toBe(true);
  });
  it('rien d’avant lundi ni d’après dimanche', () => {
    const s = empty();
    s.sessions.push({ performed_at: at(addDays(MON, -1)) }, { performed_at: at(addDays(MON, 7)) });
    expect(quest(s, 'active_days').done).toBe(0);
  });
  it('la cible tennis suit l’historique', () => {
    const t = (days: number) => {
      const s = empty();
      for (let w = 1; w <= 4; w++)
        for (let d = 0; d < days; d++)
          s.tennis.push({ performed_at: at(addDays(MON, -7 * w + d)) });
      return questTargets(questEntries(s), MON).tennis_days;
    };
    expect(t(1)).toBe(2);
    expect(t(3)).toBe(3);
  });
});

describe('🗓️ quêtes de la semaine — les objectifs de tes sports, tes sports en tête', () => {
  const kinds = (s: QuestSources) => weeklyQuests(s, MON, null).quests;
  const ids = (s: QuestSources) => kinds(s).map((x) => x.kind);

  it('« jours actifs » en tête, jamais deux fois le même objectif', () => {
    for (const s of [empty(), history(3, 0), history(0, 90), history(3, 60)]) {
      const q = kinds(s);
      expect(new Set(q.map((x) => x.kind)).size).toBe(q.length);
      expect(q[0]!.kind).toBe('active_days');
    }
  });
  it('sans pratique connue : tout est proposé SAUF le tennis (signalé : du tennis pour tous)', () => {
    expect(ids(empty())).toEqual([
      'active_days',
      'regularity',
      'strength_days',
      'cardio_minutes',
      'variety',
    ]);
  });
  it('⚠️ rien depuis 4 semaines mais de la muscu avant : c’est de la muscu, pas « inconnu »', () => {
    const s = empty();
    for (let w = 6; w <= 9; w++) s.sessions.push({ performed_at: at(addDays(MON, -7 * w)) });
    expect(ids(s)).not.toContain('tennis_days');
    expect(ids(s)).not.toContain('cardio_minutes');
    expect(ids(s)).toContain('strength_days');
  });
  it('⚠️ du tennis saisi en vacances (quelques jours d’affilée) n’en fait pas ton sport', () => {
    // Le cas réel : 17, 18 et 22 octobre, deux semaines civiles mais six jours d'écart.
    const s = history(3, 0);
    for (const d of [-4, -3, 1])
      s.sessions.push({
        performed_at: at(addDays(MON, -14 + d)),
        payload: { discipline: 'autre_sport', name: 'Tennis' },
      });
    expect(ids(s)).not.toContain('tennis_days');
  });
  it('deux parties espacées de deux semaines : c’est une habitude', () => {
    const s = history(3, 0);
    for (const d of [-20, -6]) s.tennis.push({ performed_at: at(addDays(MON, d)) });
    expect(ids(s)).toContain('tennis_days');
  });
  it('un joueur de tennis d’avant la pause garde sa quête tennis', () => {
    const s = empty();
    for (let w = 6; w <= 9; w++) s.tennis.push({ performed_at: at(addDays(MON, -7 * w)) });
    expect(ids(s)).toContain('tennis_days');
    expect(ids(s)).not.toContain('strength_days');
  });
  it('⚠️ jamais l’objectif d’un sport que tu ne pratiques pas (signalé : du tennis chez Cypher)', () => {
    expect(ids(history(3, 0))).not.toContain('tennis_days');
    expect(ids(history(3, 0))).not.toContain('cardio_minutes');
    expect(ids(history(0, 90))).not.toContain('strength_days');
    expect(ids(history(0, 90))).not.toContain('tennis_days');
    // Muscu + course + foot (autre sport), comme Cypher : pas de tennis, 5 objectifs.
    const cypher = history(5, 100);
    for (let w = 1; w <= 2; w++)
      cypher.sessions.push({
        performed_at: at(addDays(MON, -7 * w + 1)),
        payload: { discipline: 'autre_sport', name: 'Football' },
      });
    expect(ids(cypher)).toEqual([
      'active_days',
      'strength_days',
      'cardio_minutes',
      'regularity',
      'variety',
    ]);
  });
  it('un « autre sport » seul ne dit rien de tes sports : tout reste proposé, sauf le tennis', () => {
    const s = empty();
    for (let w = 1; w <= 3; w++)
      s.sessions.push({
        performed_at: at(addDays(MON, -7 * w)),
        payload: { discipline: 'autre_sport', name: 'Yoga' },
      });
    expect(ids(s)).not.toContain('tennis_days');
    expect(kinds(s)).toHaveLength(5);
  });
  it('100 % muscu : la muscu en tête, la variété proposée en retrait', () => {
    const q = kinds(history(3, 0));
    expect(q.filter((x) => x.mine).map((x) => x.kind)).toEqual([
      'active_days',
      'strength_days',
      'regularity',
    ]);
    expect(q.filter((x) => !x.mine).map((x) => x.kind)).toEqual(['variety']);
    // Les objectifs « à toi » passent avant les autres.
    const firstExtra = q.findIndex((x) => !x.mine);
    expect(q.slice(firstExtra).every((x) => !x.mine)).toBe(true);
  });
  it('100 % cardio : la muscu n’est pas « à toi »', () => {
    const q = kinds(history(0, 90));
    expect(q.find((x) => x.kind === 'cardio_minutes')!.mine).toBe(true);
    expect(q.find((x) => x.kind === 'strength_days')).toBeUndefined();
  });
  it('la variété n’est « à toi » qu’à partir de deux sports pratiqués', () => {
    expect(kinds(history(3, 0)).find((x) => x.kind === 'variety')!.mine).toBe(false);
    expect(kinds(history(3, 60)).find((x) => x.kind === 'variety')!.mine).toBe(true);
  });
  it('une sortie isolée ne fait pas du cardio « ta » pratique', () => {
    const s = history(3, 0);
    s.cardio.push({ performed_at: at(addDays(MON, -20)), payload: { duration_min: 30 } });
    expect(kinds(s).find((x) => x.kind === 'cardio_minutes')).toBeUndefined();
  });
  it('⚠️ l’ordre ne bouge pas en route : la semaine en cours n’y entre pas', () => {
    const s = history(3, 0);
    const before = kinds(s).map((q) => [q.kind, q.mine]);
    for (let d = 0; d < 5; d++)
      s.cardio.push({ performed_at: at(addDays(MON, d)), payload: { duration_min: 40 } });
    expect(weeklyQuests(s, addDays(MON, 5), null).quests.map((q) => [q.kind, q.mine])).toEqual(
      before,
    );
  });
});

describe('🗓️ quêtes de la semaine — les paliers de récompense', () => {
  /** Une semaine où `n` jours de muscu sont faits (et rien d'autre). */
  const week = (days: number, cardioMin = 0) => {
    const s = empty();
    for (let d = 0; d < days; d++) s.sessions.push({ performed_at: at(addDays(MON, d)) });
    if (cardioMin)
      s.cardio.push({ performed_at: at(addDays(MON, 6)), payload: { duration_min: cardioMin } });
    return s;
  };
  const tickets = (t: number) => WEEKLY_QUESTS.tiers.find((x) => x.tickets === t)!;

  it('les paliers : 2 → 1, 3 → 2 (les 2 d’avant), 5 → 3', () => {
    expect(WEEKLY_QUESTS.tiers.map((t) => [t.at, t.tickets])).toEqual([
      [2, 1],
      [3, 2],
      [5, 3],
    ]);
  });
  it('rien d’atteint, rien à prendre', () => {
    const b = weeklyQuests(empty(), MON, null);
    expect(b.doneCount).toBe(0);
    expect(b.earned).toBe(0);
    expect(b.claimable).toBe(0);
  });
  it('les tickets suivent le NOMBRE d’objectifs atteints, pas lesquels', () => {
    // Joueur neuf : jours actifs 2, muscu 1, régularité 2 moitiés.
    const two = weeklyQuests(week(2), addDays(MON, 6), null); // actifs + muscu
    expect(two.doneCount).toBe(2);
    expect(two.earned).toBe(tickets(1).tickets);
    const three = weeklyQuests(week(4), addDays(MON, 6), null); // + régularité
    expect(three.doneCount).toBe(3);
    expect(three.earned).toBe(2);
    const five = weeklyQuests(week(4, 60), addDays(MON, 6), null); // + cardio + variété
    expect(five.doneCount).toBe(5);
    expect(five.earned).toBe(3);
  });
  it('⚠️ le dernier palier suit le nombre d’objectifs affichés (100 % muscu : 4)', () => {
    const s = history(3, 0);
    const b = weeklyQuests(s, MON, null);
    expect(b.quests).toHaveLength(4);
    expect(b.tiers.map((t) => t.at)).toEqual([2, 3, 4]);
    // Avec tous les objectifs affichés, rien ne change.
    expect(weeklyQuests(empty(), MON, null).tiers.map((t) => t.at)).toEqual([2, 3, 5]);
  });
  it('on récupère palier par palier, sans jamais payer deux fois', () => {
    const s = week(4, 60);
    const day = addDays(MON, 6);
    const b = weeklyQuests(s, day, questMark(MON, 1));
    expect(b.claimedTickets).toBe(1);
    expect(b.claimable).toBe(2);
    const all = weeklyQuests(s, day, questMark(MON, 3));
    expect(all.claimable).toBe(0);
    expect(all.complete).toBe(true);
  });
  it('la marque d’une AUTRE semaine ne compte pas', () => {
    const b = weeklyQuests(week(2), addDays(MON, 6), questMark(addDays(MON, -7), 3));
    expect(b.claimedTickets).toBe(0);
    expect(b.claimable).toBe(1);
  });
  it('⚠️ une marque d’avant les paliers (lundi seul) vaut les 2 tickets déjà pris', () => {
    expect(parseQuestMark(MON, MON)).toBe(2);
    expect(parseQuestMark(addDays(MON, -7), MON)).toBe(0);
    const b = weeklyQuests(week(4, 60), addDays(MON, 6), MON);
    expect(b.claimable).toBe(1); // seul le palier ajouté reste à prendre
  });
  it('une marque illisible ne donne pas de tickets en trop', () => {
    expect(parseQuestMark(`${MON}:abc`, MON)).toBe(0);
    expect(parseQuestMark(`${MON}:-4`, MON)).toBe(0);
    expect(parseQuestMark(null, MON)).toBe(0);
  });
});

describe('🗓️ quêtes de la semaine — la sortie que tu fais vraiment', () => {
  /** 4 semaines : `n` sorties de 50 min par semaine, d'activités tirées de `acts`. */
  const outings = (acts: string[]) => {
    const s = empty();
    for (let w = 1; w <= 4; w++)
      acts.forEach((a, i) =>
        s.cardio.push({
          performed_at: at(addDays(MON, -7 * w + i)),
          activity: a,
          payload: { duration_min: 50 },
        }),
      );
    return s;
  };
  const cardioQuest = (s: QuestSources, day = MON) =>
    weeklyQuests(s, day, null).quests.find((q) => q.kind === 'cardio_minutes')!;

  it('que de la course : la quête dit « course à pied »', () => {
    const q = cardioQuest(outings(['course', 'course']));
    expect(q.activity).toBe('course');
    expect(QUEST_INFO.cardio_minutes.label(q.target, q.activity)).toContain('course à pied');
  });
  it('un mélange sans dominante : sortie cardio quelconque', () => {
    const q = cardioQuest(outings(['course', 'velo']));
    expect(q.activity).toBeUndefined();
    expect(QUEST_INFO.cardio_minutes.label(q.target)).toContain('sortie cardio');
  });
  it('nommée, elle ne compte QUE cette sortie', () => {
    const s = outings(['course', 'course']);
    s.cardio.push({ performed_at: at(MON), activity: 'velo', payload: { duration_min: 60 } });
    s.cardio.push({
      performed_at: at(addDays(MON, 1)),
      activity: 'course',
      payload: { duration_min: 40 },
    });
    expect(cardioQuest(s, addDays(MON, 2)).done).toBe(40);
  });
});

describe('🗓️ quêtes de la semaine — objectif devenu infaisable', () => {
  const THU = addDays(MON, 3);
  const SAT = addDays(MON, 5);
  const SUN = addDays(MON, 6);
  /** Historique à 4 jours de muscu (cible 4), plus les séances de CETTE semaine. */
  const week = (...days: number[]): QuestSources => {
    const s = history(4, 0);
    for (const d of days) s.sessions.push({ performed_at: at(addDays(MON, d)) });
    return s;
  };

  it('2 jours sur 4 le dimanche : perdu ; le samedi : encore faisable', () => {
    expect(quest(week(0, 1), 'strength_days', SUN).target).toBe(4);
    expect(quest(week(0, 1), 'strength_days', SUN).lost).toBe(true);
    expect(quest(week(0, 1), 'strength_days', SAT).lost).toBe(false);
  });
  it('la journée déjà comptée ne peut pas compter deux fois', () => {
    // 2 jours dont samedi : il ne reste que dimanche, 3 sur 4 au mieux.
    expect(quest(week(0, 5), 'strength_days', SAT).lost).toBe(true);
    expect(quest(week(0, 1, 2), 'strength_days', SUN).lost).toBe(false);
  });
  it('un objectif atteint n’est jamais perdu', () => {
    expect(quest(week(0, 1, 2, 3), 'strength_days', SUN).lost).toBe(false);
  });
  it('régularité : perdue dès jeudi si le début de semaine est vide', () => {
    expect(quest(week(), 'regularity', addDays(MON, 2)).lost).toBe(false);
    expect(quest(week(), 'regularity', THU).lost).toBe(true);
    expect(quest(week(3), 'regularity', THU).lost).toBe(true);
    expect(quest(week(0), 'regularity', SUN).lost).toBe(false);
  });
  it('les minutes et la variété se rattrapent jusqu’au dernier jour', () => {
    const s = history(3, 100);
    expect(quest(s, 'cardio_minutes', SUN).lost).toBe(false);
    expect(quest(s, 'variety', SUN).lost).toBe(false);
  });
  it('un palier qui demande plus d’objectifs qu’il n’en reste est perdu', () => {
    const board = weeklyQuests(week(), SUN, null);
    const reachable = board.quests.filter((q) => q.complete || !q.lost).length;
    expect(board.tiers.map((t) => t.lost)).toEqual(board.tiers.map((t) => t.at > reachable));
    expect(board.tiers.some((t) => t.lost)).toBe(true);
  });
});
