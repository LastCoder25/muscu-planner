import { describe, expect, it } from 'vitest';
import {
  SEASON_BOOST,
  SEASON_DAYS,
  SEASON_THEMES,
  SEASON_TIERS,
  nextSeasonTier,
  seasonHistory,
  seasonOf,
  seasonProgress,
  seasonScore,
  seasonTier,
  seasonTitle,
  type SeasonEntry,
  type SeasonKind,
} from '@/lib/season';

/** Midi LOCAL d'un jour AAAA-MM-JJ (comme les entrées datées de l'Agenda). */
const at = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y!, m! - 1, d!, 12).getTime();
};
const e = (day: string, kind: SeasonKind, xp: number): SeasonEntry => ({ ts: at(day), kind, xp });
const dow = (iso: string) => new Date(iso + 'T00:00:00Z').getUTCDay();

describe('🏅 le calendrier : 4 semaines pleines, du lundi au dimanche', () => {
  it('la saison 0 commence le lundi 2026-01-05 et dure 28 jours', () => {
    const s = seasonOf('2026-01-05');
    expect(s).toMatchObject({ index: 0, number: 1, start: '2026-01-05', end: '2026-02-01' });
    expect(seasonOf('2026-02-01').index).toBe(0);
    expect(seasonOf('2026-02-02')).toMatchObject({ index: 1, number: 2, start: '2026-02-02' });
  });

  it('chaque saison commence un lundi, finit un dimanche, et elles se suivent sans trou ni chevauchement', () => {
    let prevEnd: string | null = null;
    for (let i = -20; i < 120; i++) {
      const start = new Date(Date.UTC(2026, 0, 5) + i * SEASON_DAYS * 86_400_000)
        .toISOString()
        .slice(0, 10);
      const s = seasonOf(start);
      expect(s.index, start).toBe(i);
      expect(dow(s.start), `début ${s.start}`).toBe(1);
      expect(dow(s.end), `fin ${s.end}`).toBe(0);
      if (prevEnd) {
        const next = new Date(Date.parse(prevEnd + 'T00:00:00Z') + 86_400_000)
          .toISOString()
          .slice(0, 10);
        expect(s.start).toBe(next);
      }
      prevEnd = s.end;
    }
  });

  it('avant la saison 0, l’index est négatif et le thème tourne quand même', () => {
    const s = seasonOf('2026-01-04');
    expect(s.index).toBe(-1);
    expect(s.start).toBe('2025-12-08');
    expect(s.theme).toBe(SEASON_THEMES[SEASON_THEMES.length - 1]);
  });

  it('les thèmes tournent dans l’ordre, un par saison', () => {
    for (let i = 0; i < 8; i++) {
      const start = new Date(Date.UTC(2026, 0, 5) + i * SEASON_DAYS * 86_400_000)
        .toISOString()
        .slice(0, 10);
      expect(seasonOf(start).theme.id).toBe(SEASON_THEMES[i % SEASON_THEMES.length]!.id);
    }
  });

  it('seasonProgress : jour, semaine, jours restants, hors saison', () => {
    const s = seasonOf('2026-01-05');
    expect(seasonProgress(s, '2026-01-05')).toMatchObject({ dayNo: 1, week: 1, daysLeft: 27 });
    expect(seasonProgress(s, '2026-01-11')).toMatchObject({ dayNo: 7, week: 1 });
    expect(seasonProgress(s, '2026-01-12')).toMatchObject({ dayNo: 8, week: 2 });
    expect(seasonProgress(s, '2026-02-01')).toMatchObject({
      dayNo: 28,
      week: 4,
      daysLeft: 0,
      over: false,
    });
    expect(seasonProgress(s, '2026-02-02')).toMatchObject({ over: true, daysLeft: 0 });
    expect(seasonProgress(s, '2026-01-04')).toMatchObject({ notStarted: true });
  });
});

describe('🏅 les points : l’XP de la période, ×2 sur le type mis en avant', () => {
  const force = seasonOf('2026-01-05'); // thème « force » : muscu + 360 ×2
  const endurance = seasonOf('2026-02-02');

  it('seule l’XP DATÉE dans la saison compte, bornes incluses', () => {
    const r = seasonScore(
      [
        e('2026-01-04', 'cardio', 500), // la veille
        e('2026-01-05', 'cardio', 100), // premier jour
        e('2026-02-01', 'cardio', 200), // dernier jour
        e('2026-02-02', 'cardio', 900), // lendemain
      ],
      force,
    );
    expect(r.total).toBe(300);
  });

  it('le thème double les types mis en avant, jamais les autres', () => {
    const r = seasonScore(
      [e('2026-01-06', 'muscu', 100), e('2026-01-06', 'combo', 50), e('2026-01-06', 'cardio', 70)],
      force,
    );
    expect(r.total).toBe(100 * SEASON_BOOST + 50 * SEASON_BOOST + 70);
    expect(r.bonus).toBe(150);
    const r2 = seasonScore(
      [e('2026-02-03', 'cardio', 100), e('2026-02-03', 'muscu', 100)],
      endurance,
    );
    expect(r2.total).toBe(300);
  });

  it('la saison libre ne double rien', () => {
    const libre = seasonOf('2026-01-05');
    const l = { ...libre, theme: SEASON_THEMES.find((t) => t.id === 'libre')! };
    expect(
      seasonScore([e('2026-01-06', 'muscu', 100), e('2026-01-06', 'cardio', 100)], l),
    ).toMatchObject({
      total: 200,
      bonus: 0,
    });
  });

  it('quatre cases hebdomadaires, de somme égale au total', () => {
    const r = seasonScore(
      [
        e('2026-01-05', 'muscu', 10), // S1
        e('2026-01-11', 'muscu', 20), // S1 (dimanche)
        e('2026-01-12', 'muscu', 30), // S2
        e('2026-01-26', 'muscu', 40), // S4
        e('2026-02-01', 'muscu', 50), // S4
      ],
      force,
    );
    expect(r.weeks).toEqual([60, 60, 0, 180]);
    expect(r.weeks.reduce((a, b) => a + b, 0)).toBe(r.total);
  });

  it('une activité sans XP ou négative ne compte pas', () => {
    expect(
      seasonScore([e('2026-01-06', 'muscu', 0), e('2026-01-06', 'muscu', -5)], force).total,
    ).toBe(0);
  });

  it('le jour est celui du JOUEUR (local), pas celui d’un serveur en UTC', () => {
    // 23 h 30 locale le dernier jour : reste dans la saison quel que soit le fuseau du test.
    const late = new Date(2026, 1, 1, 23, 30).getTime();
    expect(seasonScore([{ ts: late, kind: 'muscu', xp: 100 }], force).total).toBe(200);
    const early = new Date(2026, 1, 2, 0, 10).getTime();
    expect(seasonScore([{ ts: early, kind: 'muscu', xp: 100 }], force).total).toBe(0);
  });
});

describe('🏅 les paliers et le titre', () => {
  it('le plus haut palier atteint, aux bornes', () => {
    expect(seasonTier(0)).toBeNull();
    expect(seasonTier(2999)).toBeNull();
    expect(seasonTier(3000)?.id).toBe('bronze');
    expect(seasonTier(6999)?.id).toBe('bronze');
    expect(seasonTier(7000)?.id).toBe('argent');
    expect(seasonTier(14000)?.id).toBe('or');
    expect(seasonTier(28000)?.id).toBe('diamant');
    expect(seasonTier(999999)?.id).toBe('diamant');
  });

  it('les paliers montent strictement', () => {
    for (let i = 1; i < SEASON_TIERS.length; i++)
      expect(SEASON_TIERS[i]!.at).toBeGreaterThan(SEASON_TIERS[i - 1]!.at);
  });

  it('le palier suivant et ce qu’il manque ; rien au sommet', () => {
    expect(nextSeasonTier(0)).toMatchObject({ missing: 3000 });
    expect(nextSeasonTier(3000)?.tier.id).toBe('argent');
    expect(nextSeasonTier(3000)?.missing).toBe(4000);
    expect(nextSeasonTier(28000)).toBeNull();
  });

  it('le titre dit le palier et le thème', () => {
    const t = seasonTier(8000)!;
    expect(seasonTitle(t, seasonOf('2026-01-05'))).toBe('🥈 Argent · Saison de la Force');
  });

  it('⚠️ mesuré : les trois profils d’un joueur chevronné (XP/jour 256, 462, 1 066) tombent sur des paliers différents', () => {
    const p = (xpPerDay: number) => seasonTier(Math.round(xpPerDay * SEASON_DAYS))?.id;
    expect(p(256)).toBe('argent'); // 7 168
    expect(p(462)).toBe('argent'); // 12 936
    expect(p(1066)).toBe('diamant'); // 29 848
    expect(p(100)).toBeUndefined(); // 2 800 : sous le bronze, la saison d’un joueur occasionnel
    expect(p(110)).toBe('bronze'); // 3 080
  });
});

describe('🏅 l’historique : les saisons terminées, recalculées', () => {
  const today = '2026-03-10'; // saison 2 (du 2026-03-02)
  it('exclut la saison en cours, du plus récent au plus ancien, sans saison vide', () => {
    const entries = [
      e('2026-01-10', 'muscu', 4000), // saison 0 (force) → ×2 = 8000 → argent
      e('2026-03-05', 'muscu', 9999), // saison en cours : exclue
      // saison 1 (endurance) vide : sautée
    ];
    const h = seasonHistory(entries, today);
    expect(h.map((x) => x.season.index)).toEqual([0]);
    expect(h[0]).toMatchObject({ total: 8000 });
    expect(h[0]!.tier?.id).toBe('argent');
  });

  it('rien du tout : aucune saison', () => {
    expect(seasonHistory([], today)).toEqual([]);
    expect(seasonHistory([e('2026-01-10', 'muscu', 0)], today)).toEqual([]);
  });

  it('plusieurs saisons, plafonnées', () => {
    const entries = [0, 1, 2, 3, 4, 5, 6, 7].map((i) =>
      e(
        new Date(Date.UTC(2026, 0, 6) + i * SEASON_DAYS * 86_400_000).toISOString().slice(0, 10),
        'tennis',
        500,
      ),
    );
    const h = seasonHistory(entries, '2026-12-01', 3);
    expect(h).toHaveLength(3);
    expect(h[0]!.season.index).toBeGreaterThan(h[1]!.season.index);
    expect(seasonHistory(entries, '2026-12-01', 99).length).toBe(8);
  });
});
