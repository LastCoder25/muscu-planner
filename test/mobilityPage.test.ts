// @vitest-environment happy-dom
// Le défi mobilité, à l'écran : d'un bout à l'autre d'une séance.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import MobilityPage from '@/pages/MobilityPage.vue';
import { useProfileStore } from '@/stores/profile';
import { useLogsStore } from '@/stores/logs';
import { useAuthStore } from '@/stores/auth';
import { newChallenge } from '@/lib/mobility';
import type { Profile, SessionLog } from '@/lib/types';

vi.mock('quasar', () => ({ useQuasar: () => ({ notify: () => {}, dialog: () => {} }) }));

async function mount(preferences: NonNullable<Profile['preferences']>) {
  vi.useFakeTimers({ toFake: ['performance', 'Date'] });
  const pinia = createPinia();
  setActivePinia(pinia);
  (useAuthStore() as unknown as { user: unknown }).user = { id: 'u1' };
  const profile = useProfileStore();
  profile.$patch({ profile: { preferences } } as never);
  // Comme le serveur : la préférence écrite revient dans le store.
  const write = async (_u: string, patch: NonNullable<Profile['preferences']>) =>
    void profile.$patch({ profile: { preferences: patch } } as never);
  profile.setMobility = (u, mobility) => write(u, { mobility: mobility! });
  profile.setMobilityLevel = (u, k, l) =>
    write(u, { mobility_levels: { ...profile.profile?.preferences?.mobility_levels, [k]: l } });
  const logs = useLogsStore();
  const saved: SessionLog[] = [];
  logs.fetchAll = async () => logs.all;
  const row = (l: SessionLog) => ({ id: l.id, name: null, performed_at: l.ended_at!, payload: l });
  logs.insert = async (_u: string, l: SessionLog) => {
    saved.push(l);
    server.set(l.id, l);
    logs.all = [row(l), ...logs.all];
  };
  logs.fetchById = async (id: string) => server.get(id) ?? null;
  const server = new Map<string, SessionLog>();
  logs.update = async (_userId: string, l: SessionLog) => {
    server.set(l.id, l);
    saved[saved.findIndex((s) => s.id === l.id)] = l;
    logs.all = logs.all.map((r) => (r.id === l.id ? row(l) : r));
  };
  const app = createApp({ render: () => h(MobilityPage) });
  app.use(pinia);
  app.config.warnHandler = () => {};
  const host = document.createElement('div');
  app.mount(host);
  await nextTick();
  const find = (id: string) => host.querySelector<HTMLElement>(`[data-test="${id}"]`);
  const tap = async (id: string) => {
    vi.advanceTimersByTime(1000);
    const el = find(id);
    if (!el) throw new Error('absent : ' + id);
    el.click();
    for (let i = 0; i < 8; i++) await nextTick();
  };
  return { host, find, tap, saved, profile, server };
}
afterEach(() => vi.useRealTimers());

describe('Défi mobilité : l’écran', () => {
  it('une séance avec un mouvement passé enregistre les cinq faits, sans aucune série', async () => {
    const { tap, find, saved } = await mount({
      mobility: newChallenge('course' as never, new Date()) /* défi d’avant les 2 programmes */,
    });
    await tap('mob-begin');
    for (let i = 0; i < 5; i++) await tap('mob-next');
    await tap('mob-skip');
    await tap('mob-save');
    expect(saved).toHaveLength(1);
    expect(saved[0]!.mobility!.moves).toHaveLength(5);
    expect(saved[0]!.exercises).toEqual([]);
    expect(find('mob-count')!.textContent).toContain('5 passages sur 18');
    // Un seul mouvement ensuite : le bilan du jour est complété.
    await tap('mob-move-catcow');
    await tap('mob-next');
    await tap('mob-save');
    expect(saved).toHaveLength(1);
    expect(saved[0]!.mobility!.moves).toHaveLength(6);
  });

  it('complète le bilan relu : un passage fait ailleurs n’est pas perdu', async () => {
    const { tap, saved, server } = await mount({
      mobility: newChallenge('sportif', new Date()),
    });
    await tap('mob-move-squat');
    await tap('mob-next');
    await tap('mob-save');
    const mine = server.get(saved[0]!.id)!;
    server.set(mine.id, {
      ...mine,
      mobility: { ...mine.mobility!, moves: [...mine.mobility!.moves, 'catcow'] },
    });
    await tap('mob-move-doorway');
    await tap('mob-next');
    await tap('mob-save');
    expect(saved[0]!.mobility!.moves).toEqual(['squat', 'catcow', 'doorway']);
  });

  it('l’évolution garde les mouvements notés d’une autre zone', async () => {
    const { tap, find, profile } = await mount({ mobility: newChallenge('sportif', new Date()) });
    await tap('mob-move-squat');
    await tap('mob-next');
    await tap('mob-save');
    await profile.setMobility('u1', newChallenge('sportif', new Date(), 'haut'));
    await nextTick();
    await tap('mob-evolution');
    expect(find('mob-history')!.textContent).toContain('accroupir');
  });

  it('haut et bas : le bandeau de la zone accompagne chaque mouvement', async () => {
    for (const [area, move, words] of [
      ['haut', 'neck', 'restez assis'],
      ['bas', 'ankle', 'sans vous y appuyer'],
    ] as const) {
      const { tap, find } = await mount({
        mobility: newChallenge('douceur', new Date(), area),
      });
      await tap(`mob-move-${move}`);
      expect(find('mob-area-note')!.textContent).toContain(words);
      // La séance est fermée : elle serait gardée pour l'écran suivant.
      await tap('mob-pain');
      await tap('mob-pain-next');
      await tap('mob-save');
    }
  });

  it('créer : la zone choisie est gardée avec le défi', async () => {
    const { tap, host, profile } = await mount({});
    expect(host.textContent).toContain('demandez à un professionnel');
    await tap('mob-area-bas');
    await tap('mob-sport-douceur');
    expect(profile.profile!.preferences!.mobility).toMatchObject({ sport: 'douceur', area: 'bas' });
    expect(host.querySelector('[data-test="mob-move-seatedham"]')).not.toBeNull();
  });

  it('repère atteint : le niveau monte et le bilan garde le niveau fait', async () => {
    const { tap, find, saved, profile } = await mount({
      mobility: newChallenge('sportif', new Date()),
    });
    await tap('mob-move-squat');
    await tap('mob-next');
    await tap('mob-up-squat');
    expect(profile.profile!.preferences!.mobility_levels).toEqual({ squat: 3 });
    await tap('mob-save');
    expect(saved[0]!.mobility!.levels).toEqual({ squat: 2 });
    await tap('mob-evolution');
    expect(find('mob-history')!.textContent).toContain('★★★');
  });

  it('en douceur, pas de niveau 3 ; une photo d’une autre version le dit et se complète d’un dessin', async () => {
    const { tap, find } = await mount({ mobility: newChallenge('douceur', new Date(), 'bas') });
    // Vignette : la photo d'une autre version est étiquetée ; sans photo, c'est le dessin.
    expect(find('mob-move-ankle')!.textContent).toContain('Autre version');
    expect(find('mob-move-anklecircle')!.textContent).not.toContain('Autre version');
    expect(find('mob-move-seatedham')!.querySelector('img')).toBeNull();
    expect(find('mob-move-seatedham')!.querySelector('svg')).not.toBeNull();
    await tap('mob-move-ankle');
    expect(find('mob-level-2')).not.toBeNull();
    expect(find('mob-level-3')).toBeNull();
    expect(find('mob-photos')!.querySelector('img')!.alt).toContain('autre version');
    expect(find('mob-other')!.textContent).toContain(
      'Image d’une autre version : suivez le texte.',
    );
    expect(find('mob-drawing')!.querySelectorAll('svg').length).toBe(2);
    // L'avertissement se lit avant de voir la photo.
    expect(
      find('mob-other')!.compareDocumentPosition(find('mob-photos')!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Les flèches restent des traits.
    const arrows = [...find('mob-drawing')!.querySelectorAll('.rff-load')];
    expect(arrows.length).toBeGreaterThan(0);
    expect(arrows.every((a) => a.classList.contains('open'))).toBe(true);
    await tap('mob-pain');
    await tap('mob-pain-next');
    expect(find('mob-up-ankle')).toBeNull();
    await tap('mob-save');
  });

  it('une photo fidèle n’a ni mention ni dessin ; sans photo, le dessin est seul', async () => {
    const { tap, find } = await mount({ mobility: newChallenge('douceur', new Date(), 'bas') });
    await tap('mob-move-anklecircle');
    expect(find('mob-photos')!.textContent).toContain('BruceBlaus, CC BY-SA 4.0');
    expect(find('mob-other')).toBeNull();
    expect(find('mob-drawing')).toBeNull();
    await tap('mob-pain');
    await tap('mob-pain-next');
    await tap('mob-save');
  });

  it('un mouvement sans aucune photo : le dessin seul, sans mention d’autre version', async () => {
    const { tap, find } = await mount({ mobility: newChallenge('douceur', new Date(), 'bas') });
    await tap('mob-move-seatedham');
    expect(find('mob-photos')).toBeNull();
    expect(find('mob-other')).toBeNull();
    expect(find('mob-drawing')).not.toBeNull();
    await tap('mob-pain');
    await tap('mob-pain-next');
    await tap('mob-save');
  });

  it('les crédits des images sont à l’écran du défi et à sa création', async () => {
    for (const preferences of [{}, { mobility: newChallenge('douceur', new Date()) }]) {
      const { find } = await mount(preferences);
      const credits = find('mob-credits')!;
      expect(credits.textContent).toContain('Nobody60');
      expect(credits.textContent).toContain('CC BY-SA 3.0');
      expect(credits.querySelector('a[href*="creativecommons.org"]')).not.toBeNull();
    }
  });
});
