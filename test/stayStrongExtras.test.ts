import { describe, it, expect } from 'vitest';
import {
  STAY_STRONG_SESSIONS,
  TIPS,
  loadIdeas,
  needsFor,
  type SessionKey,
} from '@/data/stayStrong';
import {
  balanceWeek,
  buildLog,
  dose,
  doneLogs,
  nextSession,
  restNeeded,
  weekDone,
  type MoveResult,
} from '@/lib/stayStrong';
import { buildWalk, parseAmount, walkWeek } from '@/lib/stayStrongWalk';
import { packRun, unpackRun } from '@/lib/stayStrongResume';

const NOW = new Date(2026, 11, 30, 10); // un mercredi
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
function log(session: SessionKey, ago: number) {
  const results: MoveResult[] = STAY_STRONG_SESSIONS[session].moves.map((move) => ({
    move,
    step: 0,
    feel: 'bien',
  }));
  return buildLog(session, results, [], daysAgo(ago), daysAgo(ago));
}

describe('3ᵉ jour : la mini-séance d’équilibre', () => {
  it('n’utilise que des gestes déjà présents en A ou B', () => {
    const known = [...STAY_STRONG_SESSIONS.A.moves, ...STAY_STRONG_SESSIONS.B.moves];
    for (const m of STAY_STRONG_SESSIONS.E.moves) expect(known).toContain(m);
    expect(STAY_STRONG_SESSIONS.E.moves[0]!.key).toBe('balance');
  });
  it('ne change pas l’alternance A/B', () => {
    expect(nextSession([log('A', 3), log('E', 1)])).toBe('B');
  });
  it('n’impose pas de repos et ne compte pas comme séance de force', () => {
    const logs = [log('E', 0)];
    expect(restNeeded(logs, NOW)).toBeNull();
    expect(weekDone(logs, NOW)).toBe(0);
    expect(doneLogs(logs)).toHaveLength(0);
    expect(balanceWeek(logs, NOW)).toBe(1);
    expect(balanceWeek([log('E', 8), log('A', 0)], NOW)).toBe(0);
  });
  it('se reprend après une interruption, avec son matériel', () => {
    const raw = packRun({ session: 'E', index: 1, set: 1, results: [], start: NOW, id: 'x' });
    expect(unpackRun(raw, NOW)?.session).toBe('E');
    expect(needsFor('E', 'maison', () => 0).length).toBeGreaterThan(0);
  });
});

describe('« je bouge peu » : commencer plus petit', () => {
  const move = STAY_STRONG_SESSIONS.A.moves[0]!;
  const passes = (n: number) => Array.from({ length: n }, (_, i) => log('A', 20 - i));
  it('1 série, puis 2, puis 3', () => {
    expect(dose(move, [], true).sets).toBe(1);
    expect(dose(move, passes(2), true).sets).toBe(2);
    expect(dose(move, passes(4), true).sets).toBe(3);
  });
  it('sans réponse, rien ne change', () => {
    expect(dose(move, []).sets).toBe(2);
    expect(dose(move, passes(2)).sets).toBe(3);
  });
  it('le bilan garde la série unique', () => {
    const done = buildLog(
      'A',
      [{ move, step: 0, feel: 'bien' }],
      [],
      NOW,
      NOW,
      'maison',
      'i',
      true,
    );
    expect(done.exercises[0]!.performed).toHaveLength(1);
  });
});

describe('la marche', () => {
  const base = { id: 'w', activity: 'marche' as const, minutes: 40, km: '', climb: '', ago: 0 };
  it('la durée suffit ; un champ vide reste absent', () => {
    const w = buildWalk(base, NOW)!;
    expect(w.duration_min).toBe(40);
    expect(w).not.toHaveProperty('distance_km');
    expect(w).not.toHaveProperty('elevation_m');
    expect(w.performed_at!.slice(0, 10)).toBe('2026-12-30');
  });
  it('accepte la virgule et date la veille', () => {
    const w = buildWalk({ ...base, km: ' 7,5 ', climb: '320', ago: 1 }, NOW)!;
    expect(w.distance_km).toBe(7.5);
    expect(w.elevation_m).toBe(320);
    expect(w.performed_at!.slice(0, 10)).toBe('2026-12-29');
  });
  it('refuse l’illisible et l’invraisemblable', () => {
    expect(buildWalk({ ...base, km: 'beaucoup' }, NOW)).toBeNull();
    expect(buildWalk({ ...base, km: '900' }, NOW)).toBeNull();
    expect(buildWalk({ ...base, climb: '-10' }, NOW)).toBeNull();
    expect(buildWalk({ ...base, minutes: 0 }, NOW)).toBeNull();
    expect(parseAmount('', 100)).toBeUndefined();
  });
  it('additionne la semaine en cours, marche et randonnée seulement', () => {
    const at = (ago: number) => buildWalk({ ...base, id: String(ago), ago }, NOW)!;
    const run = { ...at(0), id: 'r', activity: 'course' as const };
    const week = walkWeek([at(0), at(1), at(9), run], NOW);
    expect(week.minutes).toBe(80);
    expect(week.walks.map((w) => w.id)).toEqual(['0', '1']);
  });
});

describe('les reins', () => {
  it('le conseil protéines ne s’affiche jamais sans sa mise en garde', () => {
    for (const t of TIPS.filter((t) => /protéines/i.test(t))) expect(t).toMatch(/reins.*médecin/);
  });
});

// Demandé : « un objet lourd », avec plusieurs idées — le seau n'était qu'un exemple.
describe('les objets à soulever', () => {
  const moves = [...STAY_STRONG_SESSIONS.A.moves, ...STAY_STRONG_SESSIONS.B.moves];
  it('aucun titre ne commande un objet précis', () => {
    for (const m of moves)
      for (const label of [...m.steps.maison, ...m.steps.jardin])
        expect(label).not.toMatch(/seau|bidon|bûche|bouteille|haltère|sac à provisions/i);
  });
  it('chaque étape chargée propose au moins trois idées, à la maison comme au jardin', () => {
    for (const m of moves)
      for (const place of ['maison', 'jardin'] as const)
        for (const [step, label] of m.steps[place].entries()) {
          const ideas = loadIdeas(m.key, place, step);
          if (/objet|sac à dos/i.test(label))
            expect(ideas?.split(',').length, `${m.key} ${place} ${step}`).toBeGreaterThanOrEqual(3);
        }
    expect(loadIdeas('squat', 'maison', 0)).toBeNull();
    expect(loadIdeas('push', 'jardin', 1)).toBeNull();
  });
});
