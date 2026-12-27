import { describe, expect, it } from 'vitest';
import {
  buildLog,
  dose,
  stepAfter,
  weeksWon,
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
import { STAY_STRONG_SESSIONS, type SessionKey } from '@/data/stayStrong';
import { STAY_STRONG_GUIDE, gestureFor } from '@/data/stayStrongGuide';
import { stayStrongPose } from '@/data/stayStrongPoses';
import { packRun, unpackRun } from '@/lib/stayStrongResume';
import { emptyProfileForm, formToProfile } from '@/lib/profileForm';
import type { Profile, SessionLog } from '@/lib/types';
import { existsSync } from 'node:fs';
import { exerciseImage } from '@/data/exerciseImages';

const squat = STAY_STRONG_SESSIONS.A.moves[0]!;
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
    const logs = [done(20), done(21), done(24)];
    const other = { ...done(22), program: undefined };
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
  it('les dessins tiennent dans le cadre', () => {
    for (const { m, p } of all)
      for (const f of [...p!.side, ...(p!.front ?? [])]) {
        const [x, y] = f.head;
        expect(x >= 9 && x <= 111 && y >= 8 && y <= 121, m.key).toBe(true);
        for (const d of [...f.body, ...f.loads, ...f.props])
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
          if (/seau contre/i.test(label)) expect(text, where).toMatch(/seau/);
          if (/sac/.test(label) && /accroupir|Montée|fesses/.test(label))
            expect(text, where).toMatch(/sac/);
          if (/secondes/.test(label)) expect(text, where).toMatch(/compte|seconde/i);
          if (/bord d’une marche/.test(label)) expect(text, where).toMatch(/bord/);
          if (/un seul (seau|bidon)/.test(label)) expect(text, where).toMatch(/Un seul côté/);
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
  it('rien le lendemain, rien d’illisible, rien si rien n’était commencé', () => {
    expect(unpackRun(packRun(run), new Date(2026, 11, 22, 8))).toBeNull();
    for (const bad of [null, '', '{', '{"session":"Z"}', packRun({ ...run, index: 99 })])
      expect(unpackRun(bad, start)).toBeNull();
    expect(unpackRun(packRun({ ...run, index: 0, set: 1, results: [] }), start)).toBeNull();
  });
  it('les séries faites avant un arrêt sont les seules enregistrées', () => {
    const log = buildLog('A', [{ move: squat, step: 0, feel: 'bien', sets: 1 }], [], start, start);
    expect(log.exercises[0]!.performed).toHaveLength(1);
  });
  it('une semaine réussie, c’est deux séances du lundi au dimanche', () => {
    expect(weeksWon([done(21), done(23), done(28)])).toBe(1);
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
