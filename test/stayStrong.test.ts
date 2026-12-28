// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useLogsStore } from '@/stores/logs';
import { useAuthStore } from '@/stores/auth';
import { supabase } from '@/lib/supabase';
import { DATA_ITEMS, retentionLines } from '@/lib/privacy';
import {
  buildLog,
  dose,
  forgetPain,
  weekHeading,
  stepAfter,
  weeksWon,
  painOnly,
  doneLogs,
  lastMove,
  upOffers,
  nextSession,
  shouldOffer,
  stepFor,
  weekDone,
  type Feel,
  type MoveResult,
  bothSides,
  holdPlan,
  timerAt,
  restNeeded,
  nextDayName,
  nextChange,
} from '@/lib/stayStrong';
import { STAY_STRONG_SESSIONS, needsFor, type SessionKey } from '@/data/stayStrong';
import { birthYearError } from '@/lib/profileForm';
import {
  STAY_STRONG_GUIDE,
  gestureFor,
  moveTitle,
  softFor,
  supportFor,
} from '@/data/stayStrongGuide';
import { stayStrongPose, stayStrongSoftPose } from '@/data/stayStrongPoses';
import { isPastRun, packRun, purgeResume, unpackRun } from '@/lib/stayStrongResume';
import { emptyProfileForm, formToProfile } from '@/lib/profileForm';
import type { Profile, SessionLog } from '@/lib/types';
import { existsSync } from 'node:fs';
import { exerciseImage } from '@/data/exerciseImages';

const squat = STAY_STRONG_SESSIONS.A.moves[0]!;
/** Une séance d’assez d’exercices pour compter dans la semaine. */
const fullDay = (day: number, moves = 3) => {
  const at = new Date(2026, 11, day, 12);
  const results = STAY_STRONG_SESSIONS.A.moves
    .slice(0, moves)
    .map((move) => ({ move, step: 0, feel: 'bien' as const }));
  return buildLog('A', results, [], at, at);
};
/** Une séance faite le jour donné (midi), squat à l'étape et au ressenti voulus. */
const done = (
  day: number,
  session: SessionKey = 'A',
  step = 0,
  feel: Feel = 'bien',
  logs: SessionLog[] = [],
) => {
  const at = new Date(2026, 11, day, 12);
  return buildLog(session, [{ move: squat, step, feel }], logs, at, at);
};

describe('Rester fort : la semaine et l’alternance', () => {
  it('compte depuis lundi, et seulement le programme', () => {
    // 2026-12-21 est un lundi.
    const logs = [fullDay(20), fullDay(21), fullDay(24)];
    const other = { ...fullDay(22), program: undefined };
    expect(weekDone([...logs, other], new Date(2026, 11, 27, 20))).toBe(2);
    expect(weekDone(logs, new Date(2026, 11, 28, 8))).toBe(0);
  });
  it('A puis B, puis A', () => {
    expect(nextSession([])).toBe('A');
    expect(nextSession([done(21, 'A')])).toBe('B');
    expect(nextSession([done(23, 'B'), done(21, 'A')])).toBe('A');
  });
});

describe('Rester fort : la progression', () => {
  it('facile monte d’un cran, dur descend, bien reste, borné à 0..2', () => {
    expect(stepFor([], 'squat')).toBe(0);
    // « Facile » ne monte plus tout seul : il faut avoir accepté.
    expect(stepFor([done(21, 'A', 0, 'facile')], 'squat')).toBe(0);
    expect(stepAfter({ step: 0, feel: 'facile', up: true })).toBe(1);
    expect(stepAfter({ step: 2, feel: 'facile', up: true })).toBe(2);
    expect(stepFor([done(21, 'A', 1, 'bien')], 'squat')).toBe(1);
    expect(stepFor([done(21, 'A', 1, 'dur')], 'squat')).toBe(0);
    expect(stepFor([done(21, 'A', 0, 'dur')], 'squat')).toBe(0);
    expect(stepAfter({ step: 2, pain: true })).toBe(1);
  });
  it('lit la DERNIÈRE séance, quel que soit l’ordre reçu, même sans ce mouvement depuis', () => {
    const old = done(14, 'A', 0, 'facile');
    const recent = done(21, 'A', 1, 'bien');
    const without = buildLog('B', [], [], new Date(2026, 11, 23), new Date(2026, 11, 23));
    expect(stepFor([without, recent, old], 'squat')).toBe(1);
  });
  it('2 séries les deux premières séances, puis 3', () => {
    expect(dose(squat, []).sets).toBe(2);
    expect(dose(squat, [done(14), done(16)]).sets).toBe(3);
  });
});

describe('Rester fort : contenu et proposition', () => {
  it('chaque geste illustré a son image', () => {
    for (const s of Object.values(STAY_STRONG_SESSIONS))
      for (const m of s.moves) {
        if (m.noImage) continue;
        const src = exerciseImage(m.id);
        expect(src, m.id).toBeTruthy();
        expect(existsSync('public/' + src!.replace(/^\//, '')), m.id).toBe(true);
      }
  });
  it('proposé à partir de 60 ans', () => {
    expect(shouldOffer(1966, 2026)).toBe(true);
    expect(shouldOffer(1967, 2026)).toBe(false);
    expect(shouldOffer(undefined, 2026)).toBe(false);
  });
});

describe('enregistrer le profil ne perd pas les réglages que le formulaire ignore', () => {
  const base = {
    preferences: {
      units: 'lb',
      priority_muscles: ['dos'],
      stay_strong: { on: true, place: 'jardin' },
      vma: 14,
      court_equipment: ['mur'],
    },
  } as unknown as Profile;
  it('garde programme, VMA et matériel de tennis', () => {
    const p = formToProfile(emptyProfileForm(), base);
    expect(p.preferences).toMatchObject({
      stay_strong: { on: true, place: 'jardin' },
      vma: 14,
      court_equipment: ['mur'],
    });
  });
  it('ce que le formulaire possède reste le sien : priorités vidées, unité changée', () => {
    const p = formToProfile(emptyProfileForm(), base);
    expect(p.preferences?.priority_muscles).toBeUndefined();
    expect(p.preferences?.units).toBe('kg');
  });
});

describe('lecture pour le public visé', () => {
  it('« de chaque côté » suit l’étape, pas seulement le mouvement', () => {
    const m = STAY_STRONG_SESSIONS.B.moves.find((x) => x.key === 'bridge')!;
    expect(bothSides(m, m.steps.maison[0])).toBe(false);
    expect(bothSides(m, m.steps.maison[2])).toBe(true);
    const b = STAY_STRONG_SESSIONS.A.moves.find((x) => x.key === 'balance')!;
    expect(bothSides(b, b.steps.jardin[0])).toBe(false);
  });

  it('ne dit ce qui change que si quelque chose change vraiment', () => {
    const move = STAY_STRONG_SESSIONS.A.moves[0]!;
    const r = (step: number, feel: 'facile' | 'bien' | 'dur', up?: boolean) =>
      nextChange({ move, step, feel, up });
    expect(r(0, 'facile')).toBeNull();
    expect(r(0, 'facile', true)).toMatchObject({ up: true, step: 1 });
    expect(r(1, 'dur')).toMatchObject({ up: false, easy: false, step: 0 });
    // Déjà tout en bas : « plus doux » veut dire la version facile, jamais « on garde ».
    expect(r(0, 'dur')).toMatchObject({ easy: true, step: 0 });
    expect(r(1, 'bien')).toBeNull();
  });

  it('minuteur : le temps de se placer, 30 secondes, puis l’autre côté', () => {
    expect(timerAt(holdPlan(false), 0)).toEqual({ index: 0, left: 10 });
    expect(timerAt(holdPlan(false), 10)).toEqual({ index: 1, left: 30 });
    expect(timerAt(holdPlan(false), 40)).toBeNull();
    expect(timerAt(holdPlan(true), 45)).toEqual({ index: 2, left: 5 });
    expect(timerAt(holdPlan(true), 79)).toEqual({ index: 3, left: 1 });
    expect(timerAt(holdPlan(true), 80)).toBeNull();
  });

  it('un jour de repos entre deux séances, et on dit à partir de quand', () => {
    const log = (at: Date) =>
      ({
        ended_at: at.toISOString(),
        program: { id: 'rester_fort', session: 'A', moves: {} },
        exercises: [{}],
      }) as never;
    const mon = new Date(2026, 11, 28, 10); // lundi
    expect(restNeeded([], mon)).toBeNull();
    expect(restNeeded([log(mon)], mon)).toBe('today');
    expect(restNeeded([log(mon)], new Date(2026, 11, 29, 8))).toBe('yesterday');
    expect(restNeeded([log(mon)], new Date(2026, 11, 30, 8))).toBeNull();
    expect(nextDayName(mon)).toBe('mercredi');
  });
});

describe('Rester fort : tout est expliqué', () => {
  const moves = [...new Set([...STAY_STRONG_SESSIONS.A.moves, ...STAY_STRONG_SESSIONS.B.moves])];
  it('chaque mouvement dit ce qu’il travaille, pourquoi, et comment pas à pas', () => {
    for (const m of moves) {
      const g = STAY_STRONG_GUIDE[m.key]!;
      expect(g, m.key).toBeDefined();
      for (const t of [g.muscles, g.goal, g.easier, g.breathe, g.avoid])
        expect(t.length, m.key).toBeGreaterThan(10);
      expect(g.steps.length, m.key).toBeGreaterThanOrEqual(3);
    }
  });
  it('propose deux autres façons à chaque étape, dans les deux lieux', () => {
    for (const m of moves)
      for (const place of ['maison', 'jardin'] as const)
        for (const step of [0, 1, 2]) {
          const others = STAY_STRONG_GUIDE[m.key]!.others[place][step]!;
          expect(new Set(others).size, `${m.key} ${place} ${step}`).toBeGreaterThanOrEqual(2);
        }
  });
  it('un geste différent a ses propres consignes et pas le dessin d’un autre', () => {
    // Fentes, pont et mollet sur une jambe, marche talon-pointe, tête qui tourne.
    for (const [key, place, step] of [
      ['stepup', 'maison', 2],
      ['bridge', 'maison', 2],
      ['calf', 'jardin', 2],
      ['balance', 'maison', 1],
    ] as const) {
      expect(gestureFor(key, place, step).steps).not.toEqual(STAY_STRONG_GUIDE[key]!.steps);
    }
  });
  const all = moves.flatMap((m) =>
    (['maison', 'jardin'] as const).flatMap((place) =>
      [0, 1, 2].map((step) => ({ m, place, step, p: stayStrongPose(m.key, place, step) })),
    ),
  );
  it('tout est dessiné : chaque mouvement, chaque étape, les deux lieux', () => {
    for (const { m, place, step, p } of all) expect(p, `${m.key} ${place} ${step}`).not.toBeNull();
  });
  it('chaque version douce a son dessin, son titre et ses précautions, aux deux lieux', () => {
    const moves = [...STAY_STRONG_SESSIONS.A.moves, ...STAY_STRONG_SESSIONS.B.moves];
    const joints = [...new Set(moves.filter((m) => m.joint))];
    expect(joints).toHaveLength(8);
    for (const m of joints)
      for (const place of ['maison', 'jardin'] as const) {
        const info = softFor(m.key, place)!;
        const p = stayStrongSoftPose(m.key, place)!;
        expect(info && p, m.key).toBeTruthy();
        expect(m.steps[place]).not.toContain(info.title);
        expect(moveTitle(m, place, 0, true)).toBe(info.title);
        // Départ et mouvement se distinguent.
        expect(p.side[0]).not.toEqual(p.side[1]);
      }
    expect(softFor('push', 'maison')).toBeNull();
    expect(stayStrongSoftPose('push', 'maison')).toBeNull();
  });
  it('les dessins tiennent dans le cadre', () => {
    const soft = all
      .map(({ m, place }) => ({ m, p: stayStrongSoftPose(m.key, place) }))
      .filter((x) => x.p);
    for (const { m, p } of [...all, ...soft])
      for (const f of [...p!.side, ...(p!.front ?? [])]) {
        const [x, y] = f.head;
        expect(x >= 9 && x <= 111 && y >= 8 && y <= 121, m.key).toBe(true);
        for (const d of [...f.body, ...f.loads, ...f.props, ...(f.helps ?? [])])
          for (const [, px, py] of d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g))
            expect(+px! >= 0 && +px! <= 120 && +py! >= 0 && +py! <= 124, `${m.key} ${d}`).toBe(
              true,
            );
      }
  });
  it('vue de face là où le profil ne montre pas l’écart, les bras ou la tête', () => {
    for (const key of ['squat', 'hinge', 'press', 'carry', 'push', 'calf'])
      expect(stayStrongPose(key, 'maison', 0)!.front, key).toBeDefined();
    expect(stayStrongPose('balance', 'maison', 1)!.front).toBeDefined();
    expect(stayStrongPose('balance', 'maison', 2)!.front).toBeDefined();
  });
  it('la charge dessinée suit l’étape', () => {
    expect(stayStrongPose('squat', 'maison', 0)!.side[0].loads).toHaveLength(0);
    expect(stayStrongPose('squat', 'maison', 1)!.side[0].loads).toHaveLength(1);
    expect(stayStrongPose('carry', 'maison', 1)!.front![0].loads).toHaveLength(2);
    expect(stayStrongPose('carry', 'maison', 2)!.front![0].loads).toHaveLength(1);
  });
});

describe('Rester fort : la prudence', () => {
  const at = (day: number) => new Date(2026, 11, day, 12);
  const one = (day: number, r: Partial<MoveResult>, logs: SessionLog[] = []) =>
    buildLog('A', [{ move: squat, step: 0, ...r }], logs, at(day), at(day));

  it('une douleur seule est retenue, sans série, et ne compte pas comme une séance', () => {
    const hurt = one(21, { pain: true });
    expect(hurt.exercises).toEqual([]);
    expect(hurt.program!.moves.squat).toEqual({ step: 0, pain: true });
    expect(weekDone([hurt], at(21))).toBe(0);
    expect(nextSession([hurt])).toBe('A');
    expect(restNeeded([hurt], at(21))).toBeNull();
    expect(lastMove([hurt], 'squat')).toMatchObject({ pain: true });
  });

  it('après « trop dur » ou une douleur, pas de série en plus sur ce mouvement', () => {
    const old = [done(10), done(13)];
    expect(dose(squat, old).sets).toBe(3);
    expect(dose(squat, [...old, one(16, { feel: 'dur' }, old)]).sets).toBe(2);
    expect(dose(squat, [...old, one(16, { pain: true }, old)]).sets).toBe(2);
  });

  it('propose de monter après deux « facile » de suite, deux mouvements au plus', () => {
    const moves = STAY_STRONG_SESSIONS.A.moves.slice(0, 3);
    const easy = moves.map((move) => ({ move, step: 0, feel: 'facile' as const }));
    expect(upOffers(easy, [])).toEqual([]);
    const first = buildLog('A', easy, [], at(10), at(10));
    expect(upOffers(easy, [first]).map((r) => r.move.key)).toEqual(['squat', 'push']);
    const bien = buildLog(
      'A',
      easy.map((r) => ({ ...r, feel: 'bien' })),
      [],
      at(10),
      at(10),
    );
    expect(upOffers(easy, [bien])).toEqual([]);
  });

  it('au jardin, le bilan garde les mots du jardin', () => {
    const log = buildLog(
      'A',
      [{ move: squat, step: 0, feel: 'bien' }],
      [],
      at(21),
      at(21),
      'jardin',
      'x',
    );
    expect(log.exercises[0]!.name).toBe(squat.steps.jardin[0]);
    expect(log.program!.place).toBe('jardin');
    expect(log.id).toBe('x');
  });

  it('les consignes ne contredisent pas le titre de l’étape', () => {
    const moves = [...new Set([...STAY_STRONG_SESSIONS.A.moves, ...STAY_STRONG_SESSIONS.B.moves])];
    for (const m of moves)
      for (const place of ['maison', 'jardin'] as const)
        for (const step of [0, 1, 2]) {
          const label = m.steps[place][step]!;
          const note = STAY_STRONG_GUIDE[m.key]!.notes?.[`${place}-${step}`] ?? '';
          const text = [note, ...gestureFor(m.key, place, step).steps].join(' ');
          const where = `${m.key} ${place} ${step} : ${label}`;
          // Les deux mains prises : la consigne ne demande pas d'en poser une.
          if (/dans chaque main/.test(label)) expect(text, where).not.toMatch(/une main sur/i);
          if (/objet lourd tenu contre/i.test(label)) expect(text, where).toMatch(/objet/);
          if (/sac/.test(label) && /accroupir|Montée|fesses/.test(label))
            expect(text, where).toMatch(/sac/);
          if (/secondes/.test(label)) expect(text, where).toMatch(/compte|seconde/i);
          if (/bord d’une marche/.test(label)) expect(text, where).toMatch(/bord/);
          if (/un seul objet/.test(label)) expect(text, where).toMatch(/Un seul côté/);
          if (/coussin|lave-glace/.test(label)) throw new Error(where);
        }
  });
});

describe('Rester fort : reprendre une séance', () => {
  const start = new Date(2026, 11, 21, 10);
  const run = {
    session: 'A' as const,
    index: 1,
    set: 2,
    results: [{ move: squat, step: 0, feel: 'bien' as const }],
    start,
    id: 'x',
  };
  it('se retrouve telle quelle le jour même', () => {
    expect(unpackRun(packRun(run), new Date(2026, 11, 21, 18))).toEqual(run);
  });
  it('proposée jusqu’au lendemain soir, effacée ensuite', () => {
    const next = new Date(2026, 11, 22, 23, 50);
    expect(unpackRun(packRun(run), next)).toEqual(run);
    expect(isPastRun(run, next)).toBe(true);
    expect(isPastRun(run, new Date(2026, 11, 21, 23))).toBe(false);
    expect(unpackRun(packRun(run), new Date(2026, 11, 23, 0, 1))).toBeNull();
    // La veille, il faut quelque chose à enregistrer ; le jour même, on peut reprendre.
    const skipped = packRun({ ...run, set: 1, results: [] });
    expect(unpackRun(skipped, next)).toBeNull();
    expect(unpackRun(skipped, start)).not.toBeNull();
  });
  it('tout passé sans rien faire : rien à proposer', () => {
    const all = { ...run, index: STAY_STRONG_SESSIONS.A.moves.length, set: 1, results: [] };
    expect(unpackRun(packRun(all), start)).toBeNull();
  });
  it('rien d’illisible, rien si rien n’était commencé', () => {
    for (const bad of [null, '', '{', '{"session":"Z"}', packRun({ ...run, index: 99 })])
      expect(unpackRun(bad, start)).toBeNull();
    expect(unpackRun(packRun({ ...run, index: 0, set: 1, results: [] }), start)).toBeNull();
  });
  it('les séries faites avant un arrêt sont les seules enregistrées', () => {
    const log = buildLog('A', [{ move: squat, step: 0, feel: 'bien', sets: 1 }], [], start, start);
    expect(log.exercises[0]!.performed).toHaveLength(1);
  });
  it('une semaine réussie, c’est deux séances du lundi au dimanche', () => {
    expect(weeksWon([fullDay(21), fullDay(23), fullDay(28)])).toBe(1);
  });
  it('une séance compte pour la semaine à partir de 3 exercices, et reste dans le reste', () => {
    const short = [fullDay(21, 2), fullDay(23, 2)];
    const now = new Date(2026, 11, 24);
    expect(weekDone(short, now)).toBe(0);
    expect(weeksWon(short)).toBe(0);
    expect(doneLogs(short)).toHaveLength(2);
    expect(weekDone([fullDay(21, 3), fullDay(23, 2)], now)).toBe(1);
  });
  it('d’une séance non enregistrée, seules les douleurs restent, sans série', () => {
    const [a, b] = STAY_STRONG_SESSIONS.A.moves;
    const kept = painOnly([
      { move: a!, step: 1, feel: 'bien', sets: 2, pain: true, soft: true, up: true },
      { move: b!, step: 0, feel: 'bien' },
    ]);
    expect(kept).toEqual([{ move: a, step: 1, pain: true, soft: true }]);
  });
});

describe('Rester fort : durée', () => {
  it('une séance reprise des heures après ne compte pas des heures', () => {
    const log = buildLog(
      'A',
      [{ move: squat, step: 0, feel: 'bien' }],
      [],
      new Date(2026, 11, 21, 8),
      new Date(2026, 11, 21, 18),
    );
    expect(log.duration_min).toBe(60);
  });
});

describe('Rester fort : retours de recette', () => {
  const at = (day: number) => new Date(2026, 11, day, 12);
  const push = STAY_STRONG_SESSIONS.A.moves[1]!;

  it('la 3e série se compte par exercice, pas par séance', () => {
    const logs = [done(14), done(16)];
    expect(dose(squat, logs).sets).toBe(3);
    expect(dose(push, logs).sets).toBe(2);
    // Une douleur seule n'est pas « fait ».
    const hurt = buildLog('A', [{ move: push, step: 0, pain: true }], [], at(10), at(10));
    const once = buildLog('A', [{ move: push, step: 0, feel: 'bien' }], [], at(12), at(12));
    expect(dose(push, [hurt, once]).sets).toBe(2);
    expect(dose(push, [once, once]).sets).toBe(3);
  });

  it('un seul seau ou bidon : une main puis l’autre, et le minuteur le dit', () => {
    const carry = STAY_STRONG_SESSIONS.A.moves[4]!;
    for (const place of ['maison', 'jardin'] as const) {
      expect(bothSides(carry, carry.steps[place][2])).toBe(true);
      expect(bothSides(carry, carry.steps[place][1])).toBe(false);
    }
    expect(holdPlan(true, true)[2]!.label).toBe('Changez de main');
    expect(holdPlan(true)[2]!.label).toBe('Changez de côté');
  });

  it('le grand pas en arrière demande un appui, pas une marche', () => {
    for (const place of ['maison', 'jardin'] as const) {
      expect(supportFor('stepup', place, 2)).toMatch(/appui fixe/i);
      expect(supportFor('stepup', place, 2)).not.toMatch(/marche/i);
      expect(supportFor('stepup', place, 0)).toMatch(/marche/i);
    }
    const steps = (stepup: number, calf: number) => (key: string) =>
      key === 'stepup' ? stepup : calf;
    expect(needsFor('B', 'maison', steps(2, 0)).join()).not.toMatch(/marche/);
    expect(needsFor('B', 'maison', steps(2, 1)).join()).toMatch(/marche/);
    expect(needsFor('B', 'jardin', steps(0, 0)).join()).toMatch(/marche/);
    expect(needsFor('A', 'maison', steps(0, 1)).join()).not.toMatch(/marche/);
  });

  it('chaque mouvement signalé hanche/genou a sa version douce, aux deux lieux', () => {
    const joint = [...STAY_STRONG_SESSIONS.A.moves, ...STAY_STRONG_SESSIONS.B.moves].filter(
      (m) => m.joint,
    );
    expect(new Set(joint.map((m) => m.key)).size).toBe(8);
    for (const m of joint)
      for (const place of ['maison', 'jardin'] as const) {
        const text = STAY_STRONG_GUIDE[m.key]!.soft?.[place];
        expect(text, `${m.key} ${place}`).toBeTruthy();
        expect(text, m.key).not.toMatch(/allongé|à genoux|sans risque|soigne|sûr/i);
      }
  });

  it('le dimanche, plus d’« encore 1 séance »', () => {
    expect(weekHeading(1, at(27))).toBe('1 séance sur 2 cette semaine');
    expect(weekHeading(1, at(26))).toBe('Encore 1 séance cette semaine');
    expect(weekHeading(0, at(27))).toBe('Cette semaine : 2 séances à faire');
    expect(weekHeading(2, at(27))).toBe('Bravo, semaine réussie');
  });

  it('« C’était une erreur » efface la dernière douleur, et seulement elle', () => {
    const only = buildLog('A', [{ move: squat, step: 1, pain: true }], [], at(14), at(14));
    expect(forgetPain([only], 'squat')).toMatchObject({ empty: true });
    expect(forgetPain([only], 'squat')!.log.program!.moves.squat).toEqual({ step: 1 });
    const both = buildLog(
      'A',
      [
        { move: squat, step: 1, feel: 'bien', pain: true },
        { move: push, step: 0, pain: true },
      ],
      [],
      at(16),
      at(16),
    );
    const found = forgetPain([only, both], 'squat')!;
    expect(found.empty).toBe(false);
    expect(found.log.id).toBe(both.id);
    expect(found.log.program!.moves).toEqual({
      squat: { step: 1, feel: 'bien' },
      push: { step: 0, pain: true },
    });
    expect(forgetPain([done(20)], 'squat')).toBeNull();
  });

  it('une année de naissance impossible est refusée, le vide accepté', () => {
    for (const ok of [undefined, '', 1900, 1950, 2016])
      expect(birthYearError(ok, 2026), String(ok)).toBeNull();
    for (const bad of [1856, 1899, 2017, 2030, 19.5])
      expect(birthYearError(bad, 2026), String(bad)).toBe('Vérifiez l’année');
  });
});

describe('Rester fort : la veille, côté données', () => {
  it('Confidentialité dit la proposition du lendemain', () => {
    expect(retentionLines().join(' ')).toContain('jusqu’au lendemain soir');
  });
  it('le bilan part avec SA date, et une correction ne vise que ses propres bilans', async () => {
    setActivePinia(createPinia());
    const sent: unknown[] = [];
    const eqs: string[][] = [];
    const chain = {
      eq: (k: string, v: string) => (eqs.push([k, v]), chain),
      select: async () => ({ data: [{ id: 'x' }], error: null }),
    };
    const from = vi.spyOn(supabase, 'from').mockReturnValue({
      insert: async (row: unknown) => (sent.push(row), { error: null }),
      update: () => chain,
    } as never);
    const log = done(21);
    await useLogsStore().insert('moi', log);
    await useLogsStore().update('moi', log);
    expect(sent[0]).toMatchObject({ performed_at: log.ended_at, user_id: 'moi' });
    expect(eqs).toContainEqual(['user_id', 'moi']);
    from.mockRestore();
  });
});

describe('Rester fort : version douce et purge', () => {
  const at = (day: number) => new Date(2026, 11, day, 12);
  const one = (day: number, soft: boolean) =>
    buildLog('A', [{ move: squat, step: 0, feel: 'facile', soft }], [], at(day), at(day));

  it('un passage doux ne compte ni pour « plus dur » ni pour la 3ᵉ série', () => {
    const easy = { move: squat, step: 0, feel: 'facile' as const };
    expect(upOffers([easy], [one(10, false)])).toHaveLength(1);
    expect(upOffers([easy], [one(10, false), one(12, true)])).toHaveLength(0);
    expect(upOffers([{ ...easy, soft: true }], [one(10, false)])).toHaveLength(0);
    expect(dose(squat, [one(10, false), one(12, true)]).sets).toBe(2);
    expect(dose(squat, [one(10, false), one(12, false)]).sets).toBe(3);
  });

  it('au démarrage, tout ce qui n’est plus proposé quitte le téléphone', () => {
    const saved = (start: Date) =>
      packRun({
        session: 'A',
        index: 1,
        set: 1,
        results: [{ move: squat, step: 0, pain: true }],
        start,
        id: 'x',
      });
    localStorage.clear();
    localStorage.setItem('rf:run:vieux', saved(at(20)));
    localStorage.setItem('rf:run:hier', saved(at(26)));
    localStorage.setItem('rf:run:casse', '{');
    localStorage.setItem('autre', '1');
    purgeResume(at(27));
    expect(Object.keys(localStorage).sort()).toEqual(['autre', 'rf:run:hier']);
  });

  it('les versions douces limitent le geste et précisent le siège', () => {
    for (const place of ['maison', 'jardin'] as const) {
      expect(STAY_STRONG_GUIDE.calf!.soft![place]).toMatch(/stable/);
      expect(STAY_STRONG_GUIDE.stepup!.soft![place]).toMatch(/quelques centimètres/);
    }
  });

  it('Confidentialité dit que la version douce choisie est gardée', () => {
    expect(DATA_ITEMS.map((d) => d.what).join()).toContain('version douce');
  });

  it('un bilan ne se supprime que chez soi', async () => {
    setActivePinia(createPinia());
    (useAuthStore() as unknown as { user: unknown }).user = { id: 'moi' };
    const eqs: string[][] = [];
    const chain = {
      eq: (k: string, v: string) => (eqs.push([k, v]), chain),
      then: (ok: (r: { error: null }) => void) => ok({ error: null }),
    };
    const from = vi.spyOn(supabase, 'from').mockReturnValue({ delete: () => chain } as never);
    await useLogsStore().remove('b');
    expect(eqs).toEqual([
      ['id', 'b'],
      ['user_id', 'moi'],
    ]);
    from.mockRestore();
  });
});

describe('Rester fort : démarrage de l’app', () => {
  it('la purge passe avec l’ouverture de la session, sans ouvrir l’écran', async () => {
    setActivePinia(createPinia());
    localStorage.clear();
    localStorage.setItem('rf:run:vieux', '{');
    await useAuthStore().init();
    expect(localStorage.getItem('rf:run:vieux')).toBeNull();
  });
});

describe('Rester fort : un passage doux n’efface pas une douleur', () => {
  const at = (day: number) => new Date(2026, 10, day, 10);
  const pass = (day: number, extra: { feel?: 'bien' | 'dur'; pain?: boolean; soft?: boolean }) =>
    buildLog('A', [{ move: squat, step: 0, ...extra }], [], at(day), at(day));
  const before = [pass(2, { feel: 'bien' }), pass(4, { feel: 'bien' })];

  it.each([
    ['douleur', { pain: true }],
    ['trop dur', { feel: 'dur' as const }],
  ])('%s puis version douce « Bien » : toujours 2 séries', (_, bad) => {
    const logs = [...before, pass(9, bad), pass(11, { feel: 'bien', soft: true })];
    expect(dose(squat, logs).sets).toBe(2);
  });

  it('un passage normal « Bien » ensuite rend la 3e série', () => {
    const logs = [...before, pass(9, { pain: true }), pass(11, { feel: 'bien' })];
    expect(dose(squat, logs).sets).toBe(3);
  });
});
