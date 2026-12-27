// Les niveaux de mobilité survivent au défi : arrêt et renouvellement hebdomadaire.
import { describe, it, expect, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useProfileStore } from '@/stores/profile';
import { newChallenge } from '@/lib/mobility';
import type { Profile } from '@/lib/types';

vi.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({ update: () => ({ eq: async () => ({ error: null }) }) }) },
}));

describe('Défi mobilité : les préférences', () => {
  it('arrêter ou recréer un défi ne touche pas aux niveaux', async () => {
    setActivePinia(createPinia());
    const store = useProfileStore();
    store.profile = {
      experience: { level: 'beginner' },
      availability: { sessions_per_week: 2 },
      preferences: {},
    } as unknown as Profile;
    await store.setMobility('u1', newChallenge('sportif', new Date()));
    await store.setMobilityLevel('u1', 'squat', 3);
    await store.setMobility('u1', undefined);
    await store.setMobility('u1', newChallenge('douceur', new Date(), 'haut'));
    expect(store.profile!.preferences!.mobility_levels).toEqual({ squat: 3 });
  });
});
