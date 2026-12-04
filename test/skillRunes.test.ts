import { describe, expect, it } from 'vitest';
import {
  LEVEL_CURVE,
  RUNE_INFO,
  RUNE_TIERS,
  SKILLS,
  SKILL_IDS,
  SKILL_MAX_LEVEL,
  SKILL_OVERCLOCK_LEVEL,
  OVERCLOCK_MULT,
  isOverclocked,
  skillLevelTag,
  SKILL_SLOTS,
  skillValue,
  skillsOfTier,
  RUNE_PLACE,
  SKILL_COMBAT_EFFECT,
  runeCombatEffects,
  RUNE_PLACE_OK,
  placeRuneChance,
  referenceRuneBuild,
  skillTier,
} from '@/lib/skillRunes';
import { rollPlaceRunes } from '@/lib/runeBank';
import { mulberry32 } from '@/lib/combat';

describe('🔮 le catalogue', () => {
  it('5 crans, chacun sa couleur et son nom ; le rouge est au-dessus du doré', () => {
    expect(RUNE_TIERS).toHaveLength(5);
    expect(RUNE_TIERS[4]).toBe('red');
    expect(new Set(RUNE_TIERS.map((t) => RUNE_INFO[t].emoji)).size).toBe(5);
    expect(new Set(RUNE_TIERS.map((t) => RUNE_INFO[t].label)).size).toBe(5);
    // Aucune compétence ne NAÎT rouge : on y arrive par l'élévation.
    expect(skillsOfTier('red')).toEqual([]);
  });

  it('18 compétences : 4 vertes, 4 bleues, 6 violettes, 4 dorées', () => {
    expect(SKILL_IDS).toHaveLength(18);
    expect(skillsOfTier('green')).toHaveLength(4);
    expect(skillsOfTier('blue')).toHaveLength(4);
    expect(skillsOfTier('violet')).toHaveLength(6);
    expect(skillsOfTier('gold')).toHaveLength(4);
  });

  it('chaque compétence appartient à UN SEUL cran — décision de l’utilisateur', () => {
    const all = RUNE_TIERS.flatMap(skillsOfTier);
    expect(new Set(all).size).toBe(all.length);
    expect(all).toHaveLength(SKILL_IDS.length);
  });

  it('utilitaire en bas, combat en haut : la Vitesse est verte, les 4 dorées sont les uniques', () => {
    expect(SKILLS.speed.tier).toBe('green');
    expect(SKILLS.mentor.tier).toBe('blue');
    expect(SKILLS.rage.tier).toBe('violet');
    expect(skillsOfTier('gold').sort()).toEqual(
      ['firstBlood', 'plunder', 'riftSealer', 'secondWind'].sort(),
    );
  });

  it('emojis et noms distincts — une compétence se reconnaît dans une tuile étroite', () => {
    expect(new Set(SKILL_IDS.map((id) => SKILLS[id].emoji)).size).toBe(SKILL_IDS.length);
    expect(new Set(SKILL_IDS.map((id) => SKILLS[id].name)).size).toBe(SKILL_IDS.length);
  });
});

describe('📈 le cumul', () => {
  it('niveau maximum 5 par les runes, la surcharge du lapidaire est stockée en 6, et rien au-delà', () => {
    expect(SKILL_MAX_LEVEL).toBe(5);
    expect(SKILL_OVERCLOCK_LEVEL).toBe(6);
    expect(LEVEL_CURVE.length).toBe(SKILL_MAX_LEVEL);
    for (const id of SKILL_IDS)
      expect(skillValue({ id: id, level: 9 })).toBe(
        skillValue({ id: id, level: SKILL_OVERCLOCK_LEVEL }),
      );
  });

  it('⚡ la SURCHARGE vaut +50 % sur le niveau 5, pour toutes les compétences', () => {
    expect(OVERCLOCK_MULT).toBe(1.5);
    for (const id of SKILL_IDS) {
      const five = SKILLS[id].base * LEVEL_CURVE[SKILL_MAX_LEVEL - 1]!;
      expect(skillValue({ id: id, level: SKILL_OVERCLOCK_LEVEL }), id).toBeCloseTo(
        five * OVERCLOCK_MULT,
        0,
      );
      // Plus que n'importe quel cran de la courbe (le plus gros vaut +70 %… de la base).
      expect(
        skillValue({ id: id, level: SKILL_OVERCLOCK_LEVEL }) -
          skillValue({ id: id, level: SKILL_MAX_LEVEL }),
        id,
      ).toBeGreaterThan(skillValue({ id: id, level: 2 }) - skillValue({ id: id, level: 1 }));
    }
  });

  it('⚡ une compétence surchargée se lit niveau 5, jamais 6', () => {
    expect(isOverclocked(5)).toBe(false);
    expect(isOverclocked(6)).toBe(true);
    expect(skillLevelTag(5)).toBe('5');
    expect(skillLevelTag(6)).toBe('5⚡');
  });

  it('⚠️ RENDEMENT DÉCROISSANT : chaque niveau apporte moins que le précédent', () => {
    const steps = LEVEL_CURVE.map((v, i) => v - (i ? LEVEL_CURVE[i - 1]! : 0));
    for (let i = 1; i < steps.length; i++) expect(steps[i]).toBeLessThan(steps[i - 1]!);
  });

  it('la valeur monte à chaque niveau, pour toutes les compétences', () => {
    for (const id of SKILL_IDS)
      for (let l = 2; l <= SKILL_MAX_LEVEL; l++)
        expect(skillValue({ id: id, level: l }), `${id} ${l}`).toBeGreaterThan(
          skillValue({ id: id, level: l - 1 }),
        );
  });

  it('⚠️ la Vitesse au maximum reste sous le plafond d’équipe actuel (−30 %)', () => {
    // La durée des trajets est le plus gros levier économique du jeu (v0.935).
    expect(skillValue({ id: 'speed', level: SKILL_MAX_LEVEL })).toBeLessThan(30);
  });
});

describe('🎟️ poser une rune', () => {
  it('emplacements : A 2 · S 3 · X 4', () => {
    expect(SKILL_SLOTS).toEqual({ A: 2, S: 3, X: 4 });
  });
});

describe('🎁 les sources de runes', () => {
  it('⚠️ seuls les LIEUX de la carte donnent des runes — ni l’arène (héros seul), ni l’épave', () => {
    expect(RUNE_PLACE_OK.arena).toBe(false);
    expect(RUNE_PLACE_OK.wreck).toBe(false);
    for (const p of ['camp', 'lair', 'mine', 'archive', 'rift', 'warband'] as const)
      expect(RUNE_PLACE_OK[p], p).toBe(true);
    const base = { placeRankIndex: 3, playerRankIndex: 3 };
    expect(placeRuneChance({ ...base, place: 'arena' })).toBe(0);
    expect(rollPlaceRunes(mulberry32(1), { ...base, place: 'arena' })).toBe(0);
  });

  it('plus le lieu est dur, plus il lâche de runes', () => {
    const at = (placeRankIndex: number) =>
      placeRuneChance({ place: 'camp', placeRankIndex, playerRankIndex: 3 });
    expect(at(2)).toBeLessThan(at(3));
    expect(at(3)).toBeLessThan(at(4));
  });

  it('une faille refermée compte double', () => {
    const p = { placeRankIndex: 3, playerRankIndex: 3 };
    expect(placeRuneChance({ ...p, place: 'rift' })).toBeCloseTo(
      placeRuneChance({ ...p, place: 'camp' }) * RUNE_PLACE.riftChanceMult,
    );
  });

  it('le tirage d’un lieu suit sa chance', () => {
    const rng = mulberry32(21);
    const p = { place: 'camp' as const, placeRankIndex: 4, playerRankIndex: 3 };
    const n = 40000;
    let drops = 0;
    for (let i = 0; i < n; i++) if (rollPlaceRunes(rng, p)) drops++;
    expect(drops / n).toBeCloseTo(placeRuneChance(p), 2);
  });
});

describe('⚔️ les compétences en combat', () => {
  it('une compétence de combat donne son effet à la valeur de son niveau', () => {
    const e = runeCombatEffects([{ id: 'pv', level: 3 }]);
    expect(e.maxPvPct).toBeCloseTo(skillValue({ id: 'pv', level: 3 }) / 100);
  });

  it('les compétences s’additionnent, les utilitaires ne touchent pas au combat', () => {
    const e = runeCombatEffects([
      { id: 'damage', level: 1 },
      { id: 'crit', level: 2 },
      { id: 'speed', level: 5 },
    ]);
    expect(e.damagePct).toBeCloseTo(skillValue({ id: 'damage', level: 1 }) / 100);
    expect(e.critAdd).toBeCloseTo(skillValue({ id: 'crit', level: 2 }) / 100);
    expect(runeCombatEffects([{ id: 'speed', level: 5 }])).toEqual(runeCombatEffects([]));
  });

  it('chaque compétence 🔵 et 🟣 a un effet de combat', () => {
    for (const id of [...skillsOfTier('blue'), ...skillsOfTier('violet')])
      if (id !== 'mentor') expect(SKILL_COMBAT_EFFECT[id], id).toBeDefined();
  });
});

describe('🔴 le rouge ne touche pas aux étalons de combat', () => {
  it('les builds de référence ne portent jamais de rouge et valent exactement comme avant', () => {
    let sum = 0;
    let n = 0;
    for (let r = 0; r <= 9; r++)
      for (const slots of [1, 2, 3, 4, 5])
        for (const v of [0, 1, 2])
          for (const sk of referenceRuneBuild(r, slots, v)) {
            expect(skillTier(sk)).not.toBe('red');
            sum += skillValue(sk);
            n++;
          }
    // Mesuré AVANT l'ajout du rouge (origin/main v1.380.0) : 347 compétences, somme 3876,3.
    expect(n).toBe(347);
    expect(Math.round(sum * 10) / 10).toBe(3876.3);
  });
});
