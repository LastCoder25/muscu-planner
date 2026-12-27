import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import {
  MOBILITY_AREAS,
  MOBILITY_MOVES,
  MOBILITY_SPORTS,
  mobilityAreaOf,
  mobilityImages,
  mobilityProfileOf,
  type MobilityArea,
  type MobilityKey,
  type MobilityMove,
  type MobilitySport,
} from '@/data/mobility';
import { mobilityPose } from '@/data/mobilityPoses';
import { MOBILITY_CREDITS, creditOf } from '@/data/mobilityCredits';
import {
  levelCap,
  levelOf,
  mobilityEvolution,
  mobilityLog,
  mobilityMoves,
  mobilityPlan,
  mobilityProgress,
  newChallenge,
  type MobilityChallenge,
} from '@/lib/mobility';
import type { SessionLog } from '@/lib/types';

const SPORTS = Object.keys(MOBILITY_SPORTS) as MobilitySport[];
const AREAS = Object.keys(MOBILITY_AREAS) as MobilityArea[];
const KEYS = Object.keys(MOBILITY_MOVES) as MobilityKey[];

/** Toutes les consignes qu'un programme peut montrer, tous niveaux permis. */
function texts(sport: MobilitySport, area: MobilityArea): { key: string; text: string }[] {
  return mobilityMoves(sport, area).flatMap((key) => {
    const m: MobilityMove = MOBILITY_MOVES[key];
    return [m.easy.how, m.how, m.hard.how]
      .slice(0, levelCap(sport))
      .map((how, i) => ({ key: `${key} niveau ${i + 1}`, text: how.join(' ') }));
  });
}

describe('Défi mobilité : le contenu', () => {
  it('chaque programme et chaque zone a 6 mouvements différents', () => {
    for (const s of SPORTS)
      for (const a of AREAS) {
        const list = mobilityMoves(s, a);
        expect(new Set(list).size, `${s} ${a}`).toBe(6);
        for (const k of list) expect(MOBILITY_MOVES[k], `${s} ${a} ${k}`).toBeDefined();
      }
  });
  it('haut du corps : chaque niveau se fait assis, sans appui sur les jambes', () => {
    for (const s of SPORTS)
      for (const { key, text } of texts(s, 'haut')) {
        expect(text, key).toMatch(/assis/i);
        expect(text, key).not.toMatch(/debout/i);
        expect(text, key).not.toMatch(
          /quatre pattes|genoux? (au sol|posé)|fente|une jambe|accroup|allongé/i,
        );
      }
  });
  it('bas du corps : aucun appui sur les mains ni effort des bras', () => {
    for (const s of SPORTS)
      for (const { key, text } of texts(s, 'bas'))
        expect(text, key).not.toMatch(
          /quatre pattes|contre le mur|mains? (au sol|à plat|contre|sur une table)|attrapez|avec les deux mains|meuble|tenez le|serviette|bras vers/i,
        );
  });
  it('bas du corps : ni bras en croix ni épaules plaquées, repères compris', () => {
    for (const s of SPORTS) {
      for (const { key, text } of texts(s, 'bas'))
        expect(text, key).not.toMatch(/bras en croix|épaules au sol/i);
      for (const k of mobilityMoves(s, 'bas'))
        expect(MOBILITY_MOVES[k].goals.join(' '), k).not.toMatch(/épaules (au sol|restent)/i);
    }
  });
  it('bas du corps : une main sur un appui va avec le bandeau qui la limite à l’équilibre', () => {
    const leaning = SPORTS.flatMap((s) => texts(s, 'bas')).filter((t) => /appui/i.test(t.text));
    expect(leaning.length).toBeGreaterThan(0);
    expect(MOBILITY_AREAS.bas.note).toMatch(/équilibre seulement, sans vous y appuyer/);
    expect(MOBILITY_AREAS.bas.note).toMatch(/côté sain ou passez/);
    expect(MOBILITY_AREAS.haut.note).toMatch(/assis/);
    expect(MOBILITY_AREAS.haut.note).not.toMatch(/allongé|debout/);
  });
  it('en douceur, debout sur une jambe ou en fente : un appui à chaque niveau', () => {
    let seen = 0;
    for (const a of AREAS)
      for (const { key, text } of texts('douceur', a)) {
        const oneLeg = /un pied|une jambe|jambe arrière|pied arrière|pas en avant/i.test(text);
        if (!oneLeg || (/assis/i.test(text) && !/debout/i.test(text))) continue;
        seen++;
        expect(text, key).toMatch(/appui, la main posée|main sur un appui|mains contre le mur/i);
        expect(text, key).not.toMatch(/grand pas|sans appui/i);
      }
    expect(seen).toBeGreaterThan(5);
  });
  it('le programme doux ne demande jamais d’aller au sol, à aucun niveau', () => {
    for (const a of AREAS)
      for (const { key, text } of texts('douceur', a))
        expect(text, key).not.toMatch(
          /au sol sur|allongé|couché|à genoux|quatre pattes|assis au sol|genou au sol(?! sans)|mains au sol/i,
        );
  });
  it('un défi lancé avec un nom de sport devient « sportif », sans zone c’est tout le corps', () => {
    for (const v of ['course', 'general', undefined]) expect(mobilityProfileOf(v)).toBe('sportif');
    expect(mobilityProfileOf('douceur')).toBe('douceur');
    expect(mobilityAreaOf(undefined)).toBe('corps');
    expect(mobilityAreaOf('bas')).toBe('bas');
  });
  it('chaque mouvement est expliqué à 3 niveaux, avec ses repères, et ses photos existent', () => {
    for (const k of KEYS) {
      const m: MobilityMove = MOBILITY_MOVES[k];
      for (const how of [m.how, m.easy.how, m.hard.how]) expect(how.length, k).toBeGreaterThan(1);
      expect(m.goals.filter(Boolean), k).toHaveLength(2);
      for (const n of [1, 2, 3] as const)
        for (const src of mobilityImages(k, n).srcs)
          expect(existsSync('public' + src), src).toBe(true);
    }
  });
  it('à un niveau que la photo ne montre pas : celle du niveau le plus proche, dite autre version', () => {
    const images = (k: MobilityKey, n: 1 | 2 | 3) => mobilityImages(k, n);
    expect(images('bridge', 2)).toEqual({ srcs: ['/mobility/bridge.jpg'], exact: true });
    expect(images('bridge', 3)).toEqual({ srcs: ['/mobility/bridge-n3.jpg'], exact: true });
    expect(images('bridge', 1)).toEqual({ srcs: ['/mobility/bridge.jpg'], exact: false });
    // La fente profonde et les mains aux pieds sont le niveau 3, pas le 2.
    expect(images('toetouch', 2)).toEqual({ srcs: ['/mobility/toetouch.jpg'], exact: false });
    expect(images('toetouch', 3)).toEqual({ srcs: ['/mobility/toetouch.jpg'], exact: true });
    expect(images('squat', 1)).toEqual({ srcs: ['/mobility/squat-n1.jpg'], exact: true });
    expect(images('squat', 3)).toEqual({ srcs: ['/mobility/squat-n1.jpg'], exact: false });
    expect(images('openbook', 1)).toEqual({ srcs: ['/mobility/twist.jpg'], exact: false });
    // Aucune photo de ce mouvement.
    for (const n of [1, 2, 3] as const)
      expect(images('seatedham', n)).toEqual({ srcs: [], exact: false });
  });
  it('les cases « photo fidèle » sont celles vérifiées à l’œil, et elles seules', () => {
    // Liste figée : ajouter une case demande de regarder l'image en face de sa consigne.
    const faithful = KEYS.flatMap((k) =>
      ([1, 2, 3] as const).filter((n) => mobilityImages(k, n).exact).map((n) => `${k} ${n}`),
    );
    expect(faithful.sort()).toEqual([
      'anklecircle 1',
      'anklecircle 2',
      'bridge 2',
      'bridge 3',
      'calf 2',
      'catcow 2',
      'catcow 3',
      'glute 2',
      'hamstring 2',
      'hipcircle 3',
      'hipflexor 2',
      'openbook 2',
      'pelvis 2',
      'squat 1',
      'toetouch 3',
      'wallslide 2',
      'wrist 2',
    ]);
  });
  it('aucune image inutilisée ni manquante dans public/mobility', () => {
    const used = new Set(
      KEYS.flatMap((k) => ([1, 2, 3] as const).flatMap((n) => mobilityImages(k, n).srcs)),
    );
    expect(readdirSync('public/mobility').sort()).toEqual(
      [...used].map((s) => s.slice('/mobility/'.length)).sort(),
    );
  });
  it('une photo présentée comme fidèle respecte la chaise et l’appui de la consigne', () => {
    // Vérifiées image par image : les seules où l'on voit la chaise, ou la main sur l'appui.
    const CHAIR = ['wallslide', 'squat-n1', 'anklecircle-n1'];
    const SUPPORT = ['anklecircle-n1'];
    const CUSHION = ['hipflexor'];
    for (const k of KEYS) {
      const m: MobilityMove = MOBILITY_MOVES[k];
      for (const n of [1, 2, 3] as const) {
        const { srcs, exact } = mobilityImages(k, n);
        if (!exact) continue;
        const how = [m.easy.how, m.how, m.hard.how][n - 1]!.join(' ');
        const files = srcs.map((s) => s.slice('/mobility/'.length, -'.jpg'.length));
        if (/chaise/i.test(how))
          for (const file of files) expect(CHAIR, `${k} ${n}`).toContain(file);
        // Une seule photo montre un coussin ; aucune, une serviette, une table ou une marche.
        if (/coussin/i.test(how))
          for (const file of files) expect(CUSHION, `${k} ${n}`).toContain(file);
        expect(how, `${k} ${n}`).not.toMatch(/serviette|\btable\b|marche\b/i);
        if (/appui/i.test(how) && !/sans appui/i.test(how))
          for (const file of files) expect(SUPPORT, `${k} ${n}`).toContain(file);
      }
    }
  });
  it('tout niveau sans photo fidèle a son dessin, qui montre un geste propre à ce niveau', () => {
    for (const k of KEYS) {
      const m: MobilityMove = MOBILITY_MOVES[k];
      const ends: string[] = [];
      for (const n of [1, 2, 3] as const) {
        const pose = mobilityPose(k, n);
        expect(pose.views.length, `${k} ${n}`).toBeGreaterThan(0);
        for (const v of pose.views) {
          const [start, end] = v.frames;
          expect(end, `${k} ${n} ${v.label}`).not.toEqual(start);
          for (const d of [...end.body, ...end.props, ...end.loads, ...(end.helps ?? [])])
            expect(d, `${k} ${n}`).not.toMatch(/NaN|undefined/);
        }
        const how = [m.easy.how, m.how, m.hard.how][n - 1]!.join(' ');
        // L'appui, la chaise, le mur… que la consigne demande sont dessinés.
        if (
          /chaise|appui|mur\b|\btable\b|coussin|serviette|marche\b/i.test(
            how.replace(/sans appui/i, ''),
          )
        )
          expect(pose.views[0]!.frames[1].props.length, `${k} ${n}`).toBeGreaterThan(0);
        if (!mobilityImages(k, n).exact)
          ends.push(JSON.stringify(pose.views.map((v) => v.frames[1])));
      }
      expect(new Set(ends).size, k).toBe(ends.length);
    }
  });
  it('chaque image vient d’une source notée, et les Creative Commons sont créditées', () => {
    const script = readFileSync('scripts/fetch-mobility-photos.mjs', 'utf8');
    const names = (from: string, to: string) =>
      [
        ...script
          .slice(script.indexOf(from), script.indexOf(to))
          .matchAll(/^ {2}'?([\w-]+)'?: \[/gm),
      ].map((x) => x[1]!);
    const free = names('const MAP', 'const COMMONS');
    const commons = names('const COMMONS', 'async function save');
    for (const file of readdirSync('public/mobility'))
      expect([...free, ...commons], file).toContain(file.replace(/(-1)?\.jpg$/, ''));
    expect(MOBILITY_CREDITS.flatMap((c) => c.files).sort()).toEqual([...commons].sort());
    for (const name of commons)
      expect(creditOf(`/mobility/${name}.jpg`)?.author, name).toBeTruthy();
    for (const c of MOBILITY_CREDITS) {
      expect(c.url).toContain('commons.wikimedia.org/wiki/File:');
      expect(c.licenseUrl).toContain('creativecommons.org/licenses/');
    }
  });
  it('départ au niveau 2 pour les sportifs, 1 en douceur, qui s’arrête à 2', () => {
    expect(levelOf(undefined, 'sportif', 'calf')).toBe(2);
    expect(levelOf(undefined, 'douceur', 'calf')).toBe(1);
    expect(levelOf({ calf: 3 }, 'sportif', 'calf')).toBe(3);
    expect(levelOf({ calf: 3 }, 'douceur', 'calf')).toBe(2);
  });
  it('les deux côtés passent au minuteur', () => {
    expect(mobilityPlan(false).map((p) => p.sec)).toEqual([10, 30]);
    expect(mobilityPlan(true).map((p) => p.sec)).toEqual([10, 30, 10, 30]);
  });
});

const c = newChallenge('sportif', new Date(2026, 2, 16, 8));
const SIX = mobilityMoves('sportif', 'corps');
/** Ajoute des passages le `day`-ième jour, comme à l'enregistrement. */
function pass(
  logs: SessionLog[],
  keys: MobilityKey[],
  day = 0,
  opt: { minutes?: number; id?: string; challenge?: MobilityChallenge; level?: 1 | 2 | 3 } = {},
): SessionLog[] {
  const start = new Date(2026, 2, 16 + day, 9);
  const end = new Date(start.getTime() + (opt.minutes ?? 15) * 60_000);
  const log = mobilityLog(
    logs,
    opt.challenge ?? c,
    {
      id: opt.id ?? crypto.randomUUID(),
      start,
      done: keys.map((key) => ({ key, level: opt.level ?? 2 })),
    },
    end,
  );
  return [...logs.filter((l) => l.id !== log.id), log];
}
const progress = (logs: SessionLog[], day = 6) =>
  mobilityProgress(logs, c, new Date(2026, 2, 16 + day, 20));
const minutes = (logs: SessionLog[]) => logs.reduce((a, l) => a + l.duration_min!, 0);

describe('Défi mobilité : l’avancée', () => {
  it('18 passages, 3 par mouvement : un surplus ne remplace pas un autre mouvement', () => {
    let logs: SessionLog[] = [];
    for (let i = 0; i < 5; i++) logs = pass(logs, ['catcow']);
    logs = pass(logs, ['squat']);
    const p = progress(logs);
    expect(p).toMatchObject({ done: 4, total: 18 });
    expect(p.passes.catcow).toBe(3);
    expect(p.remaining).toEqual(SIX.filter((k) => k !== 'catcow'));
  });
  it('un ancien bilan et un ancien défi se lisent : tout le corps, séances A ou B', () => {
    const old = {
      mobility: { sport: 'course', session: 'A', moves: ['catcow', 'glute'] },
      ended_at: new Date(2026, 2, 17).toISOString(),
    } as unknown as SessionLog;
    const before = { sport: 'sportif', started_at: c.started_at } as MobilityChallenge;
    const p = mobilityProgress([old], before, new Date(2026, 2, 18));
    expect(p).toMatchObject({ done: 1, total: 18 });
    expect(mobilityEvolution([old], 'catcow')).toEqual([]);
  });
  it('dure 7 jours, même au passage à l’heure d’été', () => {
    const summer = newChallenge('sportif', new Date(2026, 2, 27, 8));
    const p = (d: number) => mobilityProgress([], summer, new Date(2026, 2, 27 + d, 20));
    expect(p(0)).toMatchObject({ daysLeft: 7, over: false });
    expect(p(6)).toMatchObject({ daysLeft: 1, over: false });
    expect(p(7)).toMatchObject({ daysLeft: 0, over: true });
  });
  it('les passages d’avant le défi ou d’après ne comptent pas', () => {
    expect(progress(pass(pass([], ['squat'], -1), ['squat'], 7)).done).toBe(0);
  });
});

describe('Défi mobilité : un bilan par jour', () => {
  it('les passages du même jour complètent le même bilan, sans aucune série', () => {
    const logs = pass(pass([], ['catcow'], 0), ['squat'], 0);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      discipline: 'mobilite',
      exercises: [],
      mobility: { moves: ['catcow', 'squat'], area: 'corps', levels: { catcow: 2, squat: 2 } },
    });
    expect(pass(logs, ['squat'], 1)).toHaveLength(2);
  });
  it('un envoi répété n’ajoute rien', () => {
    const once = pass([], ['catcow'], 0, { id: 'r1' });
    expect(pass(once, ['catcow'], 0, { id: 'r1' })[0]!.mobility!.moves).toEqual(['catcow']);
  });
  it('un nouveau défi le même jour ouvre un autre bilan', () => {
    const logs = pass([], ['catcow'], 0);
    const again = newChallenge('sportif', new Date(2026, 2, 16, 12));
    const end = new Date(2026, 2, 16, 13);
    const log = mobilityLog(logs, again, { id: 'r2', start: end, done: [] }, end);
    expect(log.id).toBe('r2');
  });
});

describe('Défi mobilité : XP, jamais plus en découpant', () => {
  it('une séance de 6 vaut au plus 8 minutes, un passage seul 1', () => {
    expect(minutes(pass([], SIX, 0, { minutes: 300 }))).toBe(8);
    expect(minutes(pass([], ['squat'], 0, { minutes: 300 }))).toBe(1);
    expect(minutes(pass([], SIX, 0, { minutes: 3 }))).toBe(3);
  });
  it('quel que soit le découpage de la semaine, au plus 24 minutes', () => {
    const all = [...SIX, ...SIX, ...SIX];
    for (const size of [1, 2, 3, 4, 5, 6, 18])
      for (const sameDay of [true, false]) {
        let logs: SessionLog[] = [];
        for (let i = 0; i < 18; i += size)
          logs = pass(logs, all.slice(i, i + size), sameDay ? 0 : i % 7, { minutes: 300 });
        expect(progress(logs).done, `par ${size}`).toBe(18);
        expect(minutes(logs), `par ${size}`).toBeLessThanOrEqual(24);
      }
  });
  it('au-delà des 3 passages, plus rien', () => {
    let logs: SessionLog[] = [];
    for (let i = 0; i < 3; i++) logs = pass(logs, ['squat']);
    expect(minutes(logs)).toBe(3);
    expect(minutes(pass(logs, ['squat']))).toBe(3);
  });
});

describe('Défi mobilité : l’évolution', () => {
  it('ne garde que les changements de niveau, dans l’ordre', () => {
    let logs = pass([], ['squat'], 2, { level: 3 });
    logs = pass(logs, ['squat'], 0, { level: 1 });
    logs = pass(logs, ['squat'], 1, { level: 1 });
    expect(mobilityEvolution(logs, 'squat').map((s) => s.level)).toEqual([1, 3]);
  });
});
