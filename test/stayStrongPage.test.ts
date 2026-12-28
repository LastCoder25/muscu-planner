// @vitest-environment happy-dom
// « Rester fort », à l'écran : ce que les tests de calcul ne voient pas.
import { describe, it, expect, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';
import StayStrongPage from '@/pages/StayStrongPage.vue';
import { useProfileStore } from '@/stores/profile';
import { useLogsStore } from '@/stores/logs';
import { useAuthStore } from '@/stores/auth';
import { useCardioStore } from '@/stores/cardio';
import type { CardioLog } from '@/lib/types';
import { supabase } from '@/lib/supabase';
import { RESUME_PREFIX, packRun } from '@/lib/stayStrongResume';
import { buildLog, type MoveResult } from '@/lib/stayStrong';
import { STAY_STRONG_SESSIONS } from '@/data/stayStrong';
import type { SessionLog } from '@/lib/types';

vi.mock('quasar', () => ({ useQuasar: () => ({ notify: () => {} }) }));

const [squat] = STAY_STRONG_SESSIONS.A.moves;
const FAKE = ['performance', 'Date', 'setInterval', 'clearInterval'] as const;
/** Un bilan d'il y a `ago` jours (séance B : l'accueil propose la A, qui commence au squat). */
function past(result: Partial<MoveResult>, ago = 7) {
  const at = new Date(Date.now() - ago * 86_400_000);
  return buildLog('B', [{ move: squat!, step: 0, ...result }], [], at, at);
}

interface Options {
  already?: string[];
  walkError?: () => unknown;
  logs?: SessionLog[];
  loadFails?: boolean;
}

async function open(on = true, { logs, loadFails, already, walkError }: Options = {}) {
  const pinia = createPinia();
  setActivePinia(pinia);
  (useProfileStore() as unknown as { profile: unknown }).profile = {
    identity: { name: 'Test', birth_year: 1950 },
    experience: { level: 'debutant' },
    availability: { sessions_per_week: 2 },
    preferences: { stay_strong: { on, place: 'maison', ...(already ? { already } : {}) } },
  };
  const cardio = useCardioStore();
  const walks: CardioLog[] = [];
  (cardio as unknown as { fetchLogs: unknown }).fetchLogs = async () => [];
  (cardio as unknown as { addLog: unknown }).addLog = async (_: string, l: CardioLog) => {
    walks.push(l);
    if (walkError) throw walkError();
  };
  // La base est simulée, pas le store : c'est le vrai « setStayStrong » (fusion) qui tourne.
  const prefs: unknown[] = [];
  vi.spyOn(supabase, 'from').mockReturnValue({
    update: (row: { payload: { preferences: { stay_strong: unknown } } }) => ({
      eq: async () => {
        prefs.push(row.payload.preferences.stay_strong);
        return { error: null };
      },
    }),
  } as never);
  (useAuthStore() as unknown as { user: unknown }).user = { id: 'u' };
  const store = useLogsStore();
  const calls = {
    insert: [] as SessionLog[],
    update: [] as SessionLog[],
    remove: [] as string[],
    fetch: 0,
  };
  let fail = !!loadFails;
  const rows = (logs ?? []).map((l) => ({
    id: l.id!,
    name: null,
    performed_at: l.ended_at!,
    payload: l,
  }));
  (store as unknown as { fetchAll: unknown }).fetchAll = async () => {
    calls.fetch++;
    if (fail) {
      fail = false;
      throw new Error('hors ligne');
    }
    store.all = rows;
    return rows;
  };
  (store as unknown as { insert: unknown }).insert = async (_: string, l: SessionLog) => {
    calls.insert.push(l);
  };
  (store as unknown as { update: unknown }).update = async (_: string, l: SessionLog) => {
    calls.update.push(l);
    store.every = store.every.map((r) => (r.id === l.id ? { ...r, payload: l } : r));
  };
  (store as unknown as { remove: unknown }).remove = async (id: string) => {
    calls.remove.push(id);
    store.every = store.every.filter((r) => r.id !== id);
  };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:all(.*)*', component: { render: () => null } }],
  });
  await router.replace('/');
  const app = createApp({ render: () => h(StayStrongPage) });
  app.use(pinia).use(router);
  app.config.warnHandler = () => {};
  const host = document.createElement('div');
  app.mount(host);
  for (let i = 0; i < 4; i++) await nextTick();
  const tap = async (id: string) => {
    // La page ignore un toucher trop rapproché du précédent changement d'écran.
    vi.advanceTimersByTime(1000);
    const el = host.querySelector<HTMLElement>(`[data-test="${id}"]`);
    if (!el) throw new Error('absent : ' + id);
    el.click();
    for (let i = 0; i < 4; i++) await nextTick();
  };
  const q = (id: string) => host.querySelector<HTMLElement>(`[data-test="${id}"]`);
  return { host, tap, q, calls, walks, prefs, close: () => app.unmount() };
}

describe('Rester fort : l’écran', () => {
  it('revenir à l’exercice après un arrêt ne termine pas la séance à la note suivante', async () => {
    vi.useFakeTimers({ toFake: ['performance', 'Date', 'setInterval', 'clearInterval'] });
    localStorage.clear();
    const page = await open();
    await page.tap('rf-start');
    await page.tap('rf-done');
    await page.tap('rf-next-set');
    await page.tap('rf-stop');
    await page.tap('rf-stop-save');
    await page.tap('rf-back');
    await page.tap('rf-done');
    await page.tap('rf-feel-bien');
    expect(page.host.textContent).toContain('Exercice 2 sur');
    page.close();
    vi.useRealTimers();
  });
  it('une séance de la veille est effacée du téléphone', async () => {
    const key = RESUME_PREFIX + 'u';
    localStorage.setItem(key, JSON.stringify({ session: 'A', start: '2020-01-01T10:00:00Z' }));
    const page = await open();
    expect(localStorage.getItem(key)).toBeNull();
    page.close();
  });

  it('un seul bouton jaune : la reprise passe devant « Commencer »', async () => {
    vi.useFakeTimers({ toFake: ['performance', 'Date', 'setInterval', 'clearInterval'] });
    localStorage.clear();
    const first = await open();
    await first.tap('rf-start');
    await first.tap('rf-done');
    first.close();
    const page = await open();
    expect(page.host.querySelectorAll('.rf-go')).toHaveLength(1);
    expect(page.host.querySelector('.rf-go')!.getAttribute('data-test')).toBe('rf-resume-yes');
    page.close();
    vi.useRealTimers();
  });
  it('dès la série 1 : la barre est là, et « Passer celui-ci » reste avant le dessin', async () => {
    vi.useFakeTimers({ toFake: ['performance', 'Date', 'setInterval', 'clearInterval'] });
    localStorage.clear();
    const page = await open();
    await page.tap('rf-start');
    const dock = page.host.querySelector('.rf-dock')!;
    expect(dock.querySelector('[data-test="rf-done"]')).not.toBeNull();
    expect(dock.querySelector('[data-test="rf-pain"]')).not.toBeNull();
    const skip = page.host.querySelector('[data-test="rf-skip-top"]')!;
    const figure = page.host.querySelector('[data-test="rf-figure"]')!;
    expect(skip.compareDocumentPosition(figure) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    page.close();
    vi.useRealTimers();
  });
  it('la consigne de sécurité suit la séance du jour, avant le reste de l’accueil', async () => {
    localStorage.clear();
    const page = await open();
    const after = (a: Element, b: Element) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const safety = page.host.querySelector('.rf-safety')!;
    expect(after(page.host.querySelector('.rf-hero')!, safety)).toBe(true);
    expect(after(safety, page.host.querySelector('[data-test="rf-week"]')!)).toBe(true);
    page.close();
  });
  it('le mode d’emploi est replié, s’ouvre au toucher et se referme ensuite', async () => {
    vi.useFakeTimers({ toFake: ['performance', 'Date', 'setInterval', 'clearInterval'] });
    localStorage.clear();
    const page = await open();
    const q = (id: string) => page.host.querySelector(`[data-test="${id}"]`);
    await page.tap('rf-start');
    expect(q('rf-how')).toBeNull();
    await page.tap('rf-how-open');
    expect(q('rf-how')).not.toBeNull();
    await page.tap('rf-skip');
    expect(q('rf-how')).toBeNull();
    page.close();
    vi.useRealTimers();
  });
  it('le 15 se lit à l’accueil sans rien ouvrir', async () => {
    localStorage.clear();
    const page = await open();
    expect(page.host.querySelector('.rf-safety')!.textContent).toContain('appelez le 15');
    expect(page.host.querySelectorAll('[aria-expanded="true"]')).toHaveLength(0);
    page.close();
  });
  it('« À éviter » se lit sans rien ouvrir, à chaque série', async () => {
    vi.useFakeTimers({ toFake: ['performance', 'Date', 'setInterval', 'clearInterval'] });
    localStorage.clear();
    const page = await open();
    const avoid = () => page.host.querySelector('[data-test="rf-avoid"]')?.textContent ?? '';
    await page.tap('rf-start');
    expect(avoid()).toContain('À éviter');
    await page.tap('rf-done');
    await page.tap('rf-next-set');
    expect(avoid()).toContain('À éviter');
    page.close();
    vi.useRealTimers();
  });
  it('à l’activation, le 15 se lit sans rien ouvrir', async () => {
    localStorage.clear();
    const page = await open(false);
    expect(page.host.querySelector('.rf-safety')!.textContent).toContain('appelez le 15');
    page.close();
  });
  it('au repos, l’anneau montre ce qu’il reste', async () => {
    vi.useFakeTimers({ toFake: ['performance', 'Date', 'setInterval', 'clearInterval'] });
    localStorage.clear();
    const page = await open();
    await page.tap('rf-start');
    await page.tap('rf-done');
    vi.advanceTimersByTime(30_000);
    await nextTick();
    const arc = page.host.querySelector('.rfr-left')!;
    const length = Number(arc.getAttribute('stroke-dasharray'));
    expect(Number(arc.getAttribute('stroke-dashoffset'))).toBeCloseTo(length / 2, 0);
    page.close();
    vi.useRealTimers();
  });
  it('une tenue prend l’écran, on peut revenir, et un double toucher à la fin ne valide rien', async () => {
    vi.useFakeTimers({ toFake: ['performance', 'Date', 'setInterval', 'clearInterval'] });
    localStorage.clear();
    const page = await open();
    const q = (id: string) => page.host.querySelector<HTMLElement>(`[data-test="${id}"]`);
    await page.tap('rf-start');
    for (let i = 0; i < 4; i++) await page.tap('rf-skip');
    await page.tap('rf-timer');
    expect(q('rf-move')).toBeNull();
    expect(q('rf-done')!.className).toContain('rf-btn2');
    await page.tap('rf-timer-back');
    expect(q('rf-move')).not.toBeNull();
    await page.tap('rf-timer');
    vi.advanceTimersByTime(100_000);
    await nextTick();
    expect(page.host.textContent).toContain('C’est fini !');
    expect(q('rf-done')!.className).toContain('rf-go');
    // Fini, on peut encore sortir sans compter la série.
    await page.tap('rf-timer-back');
    expect(q('rf-move')).not.toBeNull();
    await page.tap('rf-timer');
    vi.advanceTimersByTime(100_000);
    await nextTick();
    // Le toucher qui tombe juste à la fin est ignoré.
    q('rf-done')!.click();
    await nextTick();
    expect(page.host.textContent).toContain('C’est fini !');
    await page.tap('rf-done');
    expect(page.host.textContent).toContain('Repos');
    page.close();
    vi.useRealTimers();
  });
});

describe('Rester fort : retours de recette', () => {
  const clock = (now?: Date) => {
    vi.useFakeTimers({ toFake: [...FAKE] });
    if (now) vi.setSystemTime(now);
    localStorage.clear();
    history.replaceState(null, '');
  };
  const done = () => vi.useRealTimers();
  const stored = () => localStorage.getItem(RESUME_PREFIX + 'u');
  const seed = (start: Date, set: number, results: MoveResult[], index = 0) =>
    localStorage.setItem(
      RESUME_PREFIX + 'u',
      packRun({ session: 'A', index, set, results, start, id: 'x' }),
    );

  it('une séance en attente ne se remplace pas, et ne s’efface qu’après confirmation', async () => {
    clock(new Date(2026, 11, 22, 15));
    seed(new Date(2026, 11, 22, 10), 2, []);
    const page = await open();
    expect(page.q('rf-start')).toBeNull();
    await page.tap('rf-forget');
    expect(page.host.textContent).toContain('Abandonner la séance');
    expect(page.host.querySelector('.rf-go')!.textContent).toContain('La garder');
    expect(stored()).not.toBeNull();
    await page.tap('rf-forget-yes');
    expect(stored()).toBeNull();
    expect(page.q('rf-start')).not.toBeNull();
    page.close();
    done();
  });

  it('la séance d’hier s’enregistre à sa date, sans se reprendre', async () => {
    clock(new Date(2026, 11, 22, 15));
    const start = new Date(2026, 11, 21, 10);
    localStorage.setItem(
      RESUME_PREFIX + 'u',
      packRun({
        session: 'A',
        index: 1,
        set: 2,
        results: [{ move: squat!, step: 0, feel: 'bien' }],
        start,
        last: new Date(2026, 11, 21, 10, 12),
        id: 'x',
      }),
    );
    const page = await open();
    expect(page.q('rf-resume-yes')!.textContent).toContain('Enregistrer ce que j’ai fait hier');
    await page.tap('rf-resume-yes');
    // La série faite sur le 2e exercice : on en demande le ressenti.
    await page.tap('rf-feel-bien');
    await page.tap('rf-save');
    const log = page.calls.insert[0]!;
    expect(new Date(log.ended_at!).getDate()).toBe(21);
    expect(log.duration_min).toBe(12);
    expect(log.exercises.map((e) => e.performed.length)).toEqual([2, 1]);
    expect(stored()).toBeNull();
    page.close();
    done();
  });

  it('« Précédent » garde la douleur, qui se voit et s’annule', async () => {
    clock();
    const page = await open();
    await page.tap('rf-start');
    await page.tap('rf-pain');
    await page.tap('rf-pain-next');
    await page.tap('rf-prev');
    expect(page.q('rf-noted')).not.toBeNull();
    await page.tap('rf-done');
    await page.tap('rf-next-set');
    await page.tap('rf-done');
    await page.tap('rf-feel-bien');
    await page.tap('rf-stop');
    await page.tap('rf-stop-save');
    await page.tap('rf-save');
    expect(page.calls.insert[0]!.program!.moves.squat).toMatchObject({ feel: 'bien', pain: true });
    page.close();
    done();
  });

  it('« Annuler » et « Passer sans le noter » ne gardent aucune douleur', async () => {
    clock();
    const page = await open();
    const back = () => page.tap('rf-prev');
    await page.tap('rf-start');
    await page.tap('rf-pain');
    await page.tap('rf-pain-next');
    await back();
    await page.tap('rf-pain');
    await page.tap('rf-pain-forget');
    await back();
    expect(page.q('rf-noted')).toBeNull();
    await page.tap('rf-pain');
    await page.tap('rf-pain-next');
    await back();
    await page.tap('rf-pain-undo');
    expect(page.q('rf-noted')).toBeNull();
    page.close();
    done();
  });

  it('une douleur à la première étape propose la version facile', async () => {
    clock();
    const page = await open(true, { logs: [past({ pain: true })] });
    await page.tap('rf-start');
    // La version douce est dans l'alerte : le bandeau y renvoie sans la recopier.
    expect(page.q('rf-hurt')!.textContent).toContain('La version douce est proposée plus haut');
    expect(page.q('rf-hurt')!.textContent).not.toContain('siège haut');
    page.close();
    done();
  });

  it('« C’était une erreur » efface la note du bilan', async () => {
    clock();
    const page = await open(true, { logs: [past({ step: 0, feel: 'bien', pain: true })] });
    await page.tap('rf-start');
    await page.tap('rf-hurt-wrong');
    expect(page.q('rf-hurt')).toBeNull();
    expect(page.calls.update[0]!.program!.moves.squat).toEqual({ step: 0, feel: 'bien' });
    page.close();
    done();
  });

  it('la version douce se lit dans l’alerte, avec « Passer celui-ci »', async () => {
    clock();
    const page = await open();
    await page.tap('rf-start');
    expect(page.q('rf-soft-text')).toBeNull();
    await page.tap('rf-soft');
    expect(page.q('rf-soft-text')!.closest('.rf-joint')).not.toBeNull();
    expect(page.q('rf-soft-text')!.textContent).toContain('siège haut');
    expect(page.q('rf-skip-top')).not.toBeNull();
    page.close();
    done();
  });

  it('un double toucher à 0,6 s ne saute pas le repos', async () => {
    clock();
    const page = await open();
    await page.tap('rf-start');
    await page.tap('rf-done');
    vi.advanceTimersByTime(600);
    page.q('rf-next-set')!.click();
    for (let i = 0; i < 4; i++) await nextTick();
    expect(page.host.textContent).toContain('Soufflez');
    page.close();
    done();
  });

  it('au repos aussi : « J’ai eu mal » et « Arrêter »', async () => {
    clock();
    const page = await open();
    await page.tap('rf-start');
    await page.tap('rf-done');
    expect(page.q('rf-pain')).not.toBeNull();
    await page.tap('rf-stop');
    expect(page.host.textContent).toContain('Arrêter la séance\u00a0?');
    page.close();
    done();
  });

  it('séances illisibles : un bandeau reste, et « Réessayer » relit', async () => {
    clock();
    const page = await open(true, { loadFails: true });
    expect(page.q('rf-load-error')).not.toBeNull();
    await page.tap('rf-reload');
    expect(page.q('rf-load-error')).toBeNull();
    expect(page.calls.fetch).toBe(2);
    page.close();
    done();
  });

  it('le « retour » du téléphone demande avant d’arrêter', async () => {
    clock();
    const page = await open();
    await page.tap('rf-start');
    expect(history.state?.rf).toBe(true);
    history.replaceState(null, '');
    window.dispatchEvent(new PopStateEvent('popstate'));
    for (let i = 0; i < 4; i++) await nextTick();
    expect(page.host.textContent).toContain('Arrêter la séance\u00a0?');
    expect(history.state?.rf).toBe(true);
    page.close();
    done();
  });

  it('tout passé : on le dit, rien n’est enregistré', async () => {
    clock();
    const page = await open();
    await page.tap('rf-start');
    for (let i = 0; i < 6; i++) await page.tap('rf-skip');
    expect(page.host.textContent).toContain('Rien n’a été enregistré');
    page.close();
    done();
  });

  it('séance finie mais pas envoyée : on le dit, sans « pas finie »', async () => {
    clock(new Date(2026, 11, 22, 15));
    seed(new Date(2026, 11, 22, 10), 1, [{ move: squat!, step: 0, feel: 'bien' }], 6);
    const page = await open();
    expect(page.q('rf-resume')!.textContent).toContain('n’est pas enregistrée');
    expect(page.q('rf-resume-yes')!.textContent!.trim()).toBe('Enregistrer');
    page.close();
    done();
  });

  it('la tuile « Facile » dit la règle, et l’offre dit que les répétitions ne changent pas', async () => {
    clock();
    const page = await open(true, { logs: [past({ step: 0, feel: 'facile' })] });
    await page.tap('rf-start');
    await page.tap('rf-done');
    await page.tap('rf-next-set');
    await page.tap('rf-done');
    expect(page.q('rf-feel-facile')!.textContent).toContain('Deux fois de suite');
    await page.tap('rf-feel-facile');
    await page.tap('rf-stop');
    await page.tap('rf-stop-save');
    expect(page.q('rf-offer')!.textContent).toContain('Mêmes répétitions');
    page.close();
    done();
  });

  it('le récap dit quel exercice sera plus doux', async () => {
    clock();
    const page = await open(true, { logs: [past({ step: 1, feel: 'bien' })] });
    await page.tap('rf-start');
    await page.tap('rf-done');
    await page.tap('rf-next-set');
    await page.tap('rf-done');
    await page.tap('rf-feel-dur');
    await page.tap('rf-stop');
    await page.tap('rf-stop-save');
    expect(page.host.textContent).toContain(
      `${squat!.steps.maison[1]} : la prochaine fois, plus doux`,
    );
    page.close();
    done();
  });
});

describe('Rester fort : les volets', () => {
  it('un volet ouvert est amené à l’écran', async () => {
    vi.useFakeTimers({ toFake: [...FAKE] });
    localStorage.clear();
    const shown: string[] = [];
    const proto = HTMLElement.prototype as { scrollIntoView?: () => void };
    const before = proto.scrollIntoView;
    proto.scrollIntoView = function (this: HTMLElement) {
      shown.push(this.getAttribute('data-test') ?? '');
    };
    const page = await open();
    await page.tap('rf-start');
    await page.tap('rf-why');
    await page.tap('rf-why');
    await page.tap('rf-how-open');
    expect(shown).toEqual(['rf-why', 'rf-how-open']);
    page.close();
    proto.scrollIntoView = before;
    vi.useRealTimers();
  });
});

describe('Rester fort : après une douleur', () => {
  it('le récap promet la même version douce que l’alerte', async () => {
    vi.useFakeTimers({ toFake: [...FAKE] });
    localStorage.clear();
    const page = await open();
    await page.tap('rf-start');
    await page.tap('rf-pain');
    await page.tap('rf-pain-next');
    // Le récap ne dit « la prochaine fois » que s'il reste un exercice fait.
    await page.tap('rf-done');
    await page.tap('rf-next-set');
    await page.tap('rf-done');
    await page.tap('rf-feel-bien');
    await page.tap('rf-stop');
    await page.tap('rf-stop-save');
    expect(page.host.textContent).toContain('au plus doux');
    expect(page.host.textContent).toContain('d’un siège haut et stable');
    page.close();
    vi.useRealTimers();
  });
});

describe('Rester fort : second contrôle', () => {
  const clock = () => {
    vi.useFakeTimers({ toFake: [...FAKE] });
    localStorage.clear();
    history.replaceState(null, '');
  };
  const done = () => vi.useRealTimers();
  const [, push] = STAY_STRONG_SESSIONS.A.moves;
  const settle = async () => {
    for (let i = 0; i < 4; i++) await nextTick();
  };
  /** Le « retour » du téléphone. */
  const phoneBack = async () => {
    history.replaceState(null, '');
    window.dispatchEvent(new PopStateEvent('popstate'));
    await settle();
  };
  type Page = Awaited<ReturnType<typeof open>>;
  const toRate = async (page: Page) => {
    await page.tap('rf-done');
    await page.tap('rf-next-set');
    await page.tap('rf-done');
  };
  const series = (l: SessionLog) => l.exercises.map((e) => e.performed.length);

  it('retour sur le ressenti puis « Arrêter et garder » : les deux séries', async () => {
    clock();
    const page = await open();
    await page.tap('rf-start');
    await toRate(page);
    await phoneBack();
    await page.tap('rf-stop-save');
    await page.tap('rf-feel-bien');
    await page.tap('rf-save');
    expect(series(page.calls.insert[0]!)).toEqual([2]);
    page.close();
    done();
  });

  it('« Continuer » ramène au ressenti, et une reprise aussi', async () => {
    clock();
    const page = await open();
    await page.tap('rf-start');
    await toRate(page);
    await phoneBack();
    await page.tap('rf-continue');
    expect(page.q('rf-feel-bien')).not.toBeNull();
    page.close();
    const again = await open();
    await again.tap('rf-resume-yes');
    expect(again.q('rf-feel-bien')).not.toBeNull();
    again.close();
    done();
  });

  it('retour sur le récapitulatif : l’accueil, la séance gardée avec son « Oui, essayer »', async () => {
    clock();
    const page = await open(true, { logs: [past({ step: 0, feel: 'facile' })] });
    await page.tap('rf-start');
    await toRate(page);
    await page.tap('rf-feel-facile');
    await page.tap('rf-stop');
    await page.tap('rf-stop-save');
    await page.tap('rf-up');
    await phoneBack();
    expect(page.q('rf-resume')!.textContent).toContain('n’est pas enregistrée');
    await page.tap('rf-resume-yes');
    expect(page.q('rf-up')!.getAttribute('aria-pressed')).toBe('true');
    page.close();
    done();
  });

  it('page fermée sur le récapitulatif : le « Oui, essayer » est retrouvé', async () => {
    clock();
    const page = await open(true, { logs: [past({ step: 0, feel: 'facile' })] });
    await page.tap('rf-start');
    await toRate(page);
    await page.tap('rf-feel-facile');
    await page.tap('rf-stop');
    await page.tap('rf-stop-save');
    await page.tap('rf-up');
    page.close();
    const again = await open(true, { logs: [past({ step: 0, feel: 'facile' })] });
    await again.tap('rf-resume-yes');
    expect(again.q('rf-up')!.getAttribute('aria-pressed')).toBe('true');
    again.close();
    done();
  });

  it('retour après un envoi en échec : l’accueil, rien de perdu', async () => {
    clock();
    const page = await open();
    (useLogsStore() as unknown as { insert: unknown }).insert = async () => {
      throw new Error('hors ligne');
    };
    await page.tap('rf-start');
    await toRate(page);
    await page.tap('rf-feel-bien');
    await page.tap('rf-stop');
    await page.tap('rf-stop-save');
    await page.tap('rf-save');
    await phoneBack();
    expect(page.q('rf-resume')).not.toBeNull();
    page.close();
    done();
  });

  it('la fin de séance consomme son entrée d’historique', async () => {
    clock();
    const spy = vi.spyOn(history, 'back');
    const page = await open();
    await page.tap('rf-start');
    await page.tap('rf-stop');
    await page.tap('rf-drop');
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
    page.close();
    done();
  });

  it('la version douce choisie : son dessin, son appui, son titre, retenue au bilan', async () => {
    clock();
    const page = await open(true, { logs: [past({ step: 0, feel: 'facile' })] });
    await page.tap('rf-start');
    expect(page.q('rf-support')).not.toBeNull();
    await page.tap('rf-soft');
    // La lire n'est pas la choisir.
    expect(page.q('rf-support')).not.toBeNull();
    const normal = page.q('rf-figure')!.innerHTML;
    await page.tap('rf-soft-pick');
    expect(page.q('rf-soft-pick')!.getAttribute('aria-pressed')).toBe('true');
    expect(page.q('rf-move')!.textContent!.trim()).toBe('Se lever d’un siège haut');
    expect(page.q('rf-support')!.textContent).toContain('siège haut');
    expect(page.q('rf-figure')!.innerHTML).not.toBe(normal);
    expect(page.q('rf-avoid')!.textContent).toContain('tomber sur le siège');
    expect(page.q('rf-other')).toBeNull();
    await page.tap('rf-done');
    // La carte de repos : le même titre, le même dessin.
    expect(page.host.querySelector('.rf-next h2')!.textContent).toBe('Se lever d’un siège haut');
    expect(page.q('rf-thumb')!.innerHTML).toContain('siège haut');
    await page.tap('rf-next-set');
    await page.tap('rf-how-open');
    expect(page.q('rf-figure')).not.toBeNull();
    expect(page.q('rf-how')).toBeNull();
    await page.tap('rf-done');
    expect(page.q('rf-feel-facile')!.textContent).not.toContain('Deux fois de suite');
    await page.tap('rf-feel-facile');
    // L'exercice suivant repart sans le choix.
    expect(page.q('rf-how-open')).not.toBeNull();
    await page.tap('rf-stop');
    await page.tap('rf-stop-save');
    expect(page.q('rf-offer')).toBeNull();
    await page.tap('rf-done-list');
    expect(page.host.querySelector('.rf-recap')!.textContent).toContain('Se lever d’un siège haut');
    await page.tap('rf-save');
    const log = page.calls.insert[0]!;
    expect(log.exercises[0]!.name).toBe('Se lever d’un siège haut (version douce)');
    expect(log.program!.moves.squat).toMatchObject({ soft: true, feel: 'facile' });
    expect(log.exercises[0]!.name).toContain('(version douce)');
    page.close();
    done();
  });

  it('le choix doux se reprend, se rend à « Précédent » et s’annule', async () => {
    clock();
    const page = await open();
    await page.tap('rf-start');
    await page.tap('rf-soft');
    await page.tap('rf-soft-pick');
    await page.tap('rf-done');
    page.close();
    const again = await open();
    await again.tap('rf-resume-yes');
    expect(again.q('rf-soft-pick')!.getAttribute('aria-pressed')).toBe('true');
    await again.tap('rf-done');
    await again.tap('rf-feel-bien');
    await again.tap('rf-prev');
    expect(again.q('rf-soft-pick')!.getAttribute('aria-pressed')).toBe('true');
    await again.tap('rf-soft-pick');
    expect(again.q('rf-support')).not.toBeNull();
    again.close();
    done();
  });

  it('« Comment faire » déjà ouvert se ferme quand on choisit la version douce', async () => {
    clock();
    const page = await open();
    await page.tap('rf-start');
    await page.tap('rf-done');
    await page.tap('rf-next-set');
    await page.tap('rf-how-open');
    expect(page.q('rf-support')!.textContent).not.toContain('siège haut');
    await page.tap('rf-soft');
    await page.tap('rf-soft-pick');
    // Ouvert, il montre aussitôt l'appui de la version douce, sans les étapes de l'autre geste.
    expect(page.q('rf-support')!.textContent).toContain('siège haut');
    expect(page.q('rf-how')).toBeNull();
    page.close();
    done();
  });

  it('en version douce, pas de 3ᵉ série', async () => {
    clock();
    const page = await open(true, { logs: [past({ feel: 'bien' }, 14), past({ feel: 'bien' })] });
    await page.tap('rf-start');
    expect(page.host.textContent).toContain('1 sur 3');
    await page.tap('rf-soft');
    await page.tap('rf-soft-pick');
    expect(page.host.textContent).toContain('1 sur 2');
    await toRate(page);
    await page.tap('rf-feel-bien');
    await page.tap('rf-stop');
    await page.tap('rf-stop-save');
    await page.tap('rf-save');
    expect(series(page.calls.insert[0]!)).toEqual([2]);
    page.close();
    done();
  });

  it('« C’était une erreur » ne change l’exercice qu’au suivant', async () => {
    clock();
    // Étape 2 devenue 1 à cause de la douleur ; sans la note, on remonterait à 2.
    const logs = [past({ step: 1, feel: 'bien' }, 14), past({ step: 2, feel: 'bien', pain: true })];
    const page = await open(true, { logs });
    await page.tap('rf-start');
    const title = () => page.q('rf-move')!.textContent!.trim();
    expect(title()).toBe(squat!.steps.maison[1]);
    await page.tap('rf-hurt-wrong');
    expect(title()).toBe(squat!.steps.maison[1]);
    expect(page.host.textContent).toContain('1 sur 2');
    await toRate(page);
    await page.tap('rf-feel-bien');
    await page.tap('rf-stop');
    await page.tap('rf-stop-save');
    await page.tap('rf-save');
    expect(series(page.calls.insert[0]!)).toEqual([2]);
    page.close();
    done();
  });

  it('un mouvement sans alerte garde « Ou essayez » après une douleur', async () => {
    clock();
    const at = new Date(Date.now() - 7 * 86_400_000);
    const log = buildLog('B', [{ move: push!, step: 0, pain: true }], [], at, at);
    const page = await open(true, { logs: [log] });
    await page.tap('rf-start');
    await page.tap('rf-skip');
    expect(page.q('rf-hurt')!.textContent).toContain('Ou essayez : Faites-les debout');
    page.close();
    done();
  });
});

describe('Rester fort : on perd la séance, pas la douleur', () => {
  const clock = (now = new Date(2026, 11, 22, 15)) => {
    vi.useFakeTimers({ toFake: [...FAKE] });
    vi.setSystemTime(now);
    localStorage.clear();
    history.replaceState(null, '');
  };
  const done = () => vi.useRealTimers();
  const stored = () => localStorage.getItem(RESUME_PREFIX + 'u');
  const fail = () => {
    (useLogsStore() as unknown as { insert: unknown }).insert = async () => {
      throw new Error('hors ligne');
    };
  };

  it('« Arrêter sans enregistrer » garde la douleur seule, et le dit', async () => {
    clock();
    const page = await open();
    await page.tap('rf-start');
    await page.tap('rf-pain');
    await page.tap('rf-pain-next');
    await page.tap('rf-stop');
    expect(page.q('rf-pain-kept')!.textContent).toContain('douleur');
    await page.tap('rf-drop');
    const log = page.calls.insert[0]!;
    expect(log.program!.moves).toEqual({ squat: { step: 0, pain: true } });
    expect(log.exercises).toEqual([]);
    expect(stored()).toBeNull();
    page.close();
    done();
  });

  it('des séries faites : on demande d’abord, puis seule la douleur part', async () => {
    clock();
    const page = await open();
    await page.tap('rf-start');
    await page.tap('rf-done');
    await page.tap('rf-next-set');
    await page.tap('rf-done');
    await page.tap('rf-feel-bien');
    await page.tap('rf-pain');
    await page.tap('rf-pain-next');
    await page.tap('rf-stop');
    await page.tap('rf-drop');
    expect(page.host.textContent).toContain('Arrêter sans enregistrer\u00a0?');
    expect(page.calls.insert).toHaveLength(0);
    expect(stored()).not.toBeNull();
    await page.tap('rf-drop-yes');
    expect(page.calls.insert[0]!.exercises).toEqual([]);
    expect(Object.keys(page.calls.insert[0]!.program!.moves)).toHaveLength(1);
    expect(stored()).toBeNull();
    page.close();
    done();
  });

  it('une série faite sans douleur : confirmation, « Continuer » ne perd rien', async () => {
    clock();
    const page = await open();
    await page.tap('rf-start');
    await page.tap('rf-done');
    await page.tap('rf-stop');
    await page.tap('rf-drop');
    expect(page.q('rf-pain-kept')).toBeNull();
    await page.tap('rf-continue');
    expect(page.host.textContent).toContain('Soufflez');
    expect(stored()).not.toBeNull();
    await page.tap('rf-stop');
    await page.tap('rf-drop');
    await page.tap('rf-drop-yes');
    expect(page.calls.insert).toHaveLength(0);
    expect(stored()).toBeNull();
    page.close();
    done();
  });

  it('envoi impossible : rien n’est effacé, on le dit', async () => {
    clock();
    const page = await open();
    fail();
    await page.tap('rf-start');
    await page.tap('rf-pain');
    await page.tap('rf-pain-next');
    await page.tap('rf-stop');
    await page.tap('rf-drop');
    expect(page.host.textContent).toContain('La douleur n’est pas enregistrée');
    expect(stored()).not.toBeNull();
    page.close();
    const again = await open();
    fail();
    await again.tap('rf-forget');
    await again.tap('rf-forget-yes');
    expect(again.host.textContent).toContain('La douleur n’est pas enregistrée');
    expect(stored()).not.toBeNull();
    again.close();
    done();
  });

  it('« L’abandonner » la séance d’hier : la douleur à sa date, aucune série', async () => {
    clock();
    localStorage.setItem(
      RESUME_PREFIX + 'u',
      packRun({
        session: 'A',
        index: 1,
        set: 1,
        results: [{ move: squat!, step: 0, feel: 'bien', pain: true }],
        start: new Date(2026, 11, 21, 10),
        last: new Date(2026, 11, 21, 10, 12),
        id: 'x',
      }),
    );
    const page = await open();
    await page.tap('rf-forget');
    expect(page.q('rf-pain-kept')).not.toBeNull();
    await page.tap('rf-forget-yes');
    const log = page.calls.insert[0]!;
    expect(new Date(log.ended_at!).getDate()).toBe(21);
    expect(log.exercises).toEqual([]);
    expect(log.program!.moves.squat).toEqual({ step: 0, pain: true });
    expect(stored()).toBeNull();
    page.close();
    done();
  });
});

describe('Rester fort : le repos ne se perd pas', () => {
  const clock = () => {
    vi.useFakeTimers({ toFake: [...FAKE] });
    localStorage.clear();
    history.replaceState(null, '');
  };
  const done = () => vi.useRealTimers();
  type Page = Awaited<ReturnType<typeof open>>;
  /** La part du repos déjà passée, lue sur l’anneau. */
  const spent = (page: Page) => {
    const arc = page.host.querySelector('.rfr-left')!;
    return (
      Number(arc.getAttribute('stroke-dashoffset')) / Number(arc.getAttribute('stroke-dasharray'))
    );
  };
  const phoneBack = async () => {
    history.replaceState(null, '');
    window.dispatchEvent(new PopStateEvent('popstate'));
    for (let i = 0; i < 4; i++) await nextTick();
  };
  const resting = async () => {
    const page = await open();
    await page.tap('rf-start');
    await page.tap('rf-done');
    vi.advanceTimersByTime(20_000);
    await nextTick();
    return page;
  };

  it('« retour » deux fois puis « Continuer » : le repos reprend où il en était', async () => {
    clock();
    const page = await resting();
    await phoneBack();
    await phoneBack();
    vi.advanceTimersByTime(30_000);
    await page.tap('rf-continue');
    expect(page.host.textContent).toContain('Soufflez');
    expect(spent(page)).toBeCloseTo(1 / 3, 1);
    page.close();
    done();
  });

  it('« Je n’ai pas mal : revenir », et « Arrêter » depuis la douleur : le repos aussi', async () => {
    clock();
    const page = await resting();
    await page.tap('rf-pain');
    await page.tap('rf-pain-back');
    expect(page.host.textContent).toContain('Soufflez');
    expect(spent(page)).toBeGreaterThan(0.3);
    await page.tap('rf-pain');
    vi.advanceTimersByTime(1000);
    page.host.querySelector<HTMLElement>('.rf-link')!.click();
    for (let i = 0; i < 4; i++) await nextTick();
    await page.tap('rf-continue');
    expect(page.host.textContent).toContain('Soufflez');
    // Le repos quitté, une douleur sur la série ramène à la série.
    await page.tap('rf-next-set');
    await page.tap('rf-pain');
    await page.tap('rf-pain-back');
    expect(page.q('rf-move')).not.toBeNull();
    page.close();
    done();
  });

  it('un repos fini reste fini', async () => {
    clock();
    const page = await resting();
    vi.advanceTimersByTime(60_000);
    await nextTick();
    await page.tap('rf-stop');
    await page.tap('rf-continue');
    expect(page.host.textContent).toContain('C’est reparti');
    expect(page.host.querySelector('.rfr-left')).toBeNull();
    page.close();
    done();
  });
});

describe('Rester fort : la semaine à partir de 3 exercices', () => {
  it('une séance courte le dit au récapitulatif et ne remplit pas la semaine', async () => {
    vi.useFakeTimers({ toFake: [...FAKE] });
    localStorage.clear();
    history.replaceState(null, '');
    for (const moves of [2, 3]) {
      const results = STAY_STRONG_SESSIONS.A.moves
        .slice(0, moves)
        .map((move) => ({ move, step: 0, feel: 'bien' as const }));
      localStorage.setItem(
        RESUME_PREFIX + 'u',
        packRun({ session: 'A', index: 6, set: 1, results, start: new Date(), id: 'x' }),
      );
      const page = await open();
      await page.tap('rf-resume-yes');
      expect(!!page.q('rf-short'), `${moves} exercices`).toBe(moves < 3);
      await page.tap('rf-save');
      expect(page.calls.insert[0]!.exercises).toHaveLength(moves);
      page.close();
    }
    vi.useRealTimers();
  });
});

describe('Rester fort : envois lents ou sans réponse', () => {
  const clock = () => {
    vi.useFakeTimers({ toFake: [...FAKE] });
    localStorage.clear();
    history.replaceState(null, '');
  };
  const done = () => vi.useRealTimers();
  type Store = {
    insert: unknown;
    update: unknown;
    remove: unknown;
    fetchAll: unknown;
  };
  /** Un serveur qui écrit, et dont la réponse se perd au premier envoi. */
  function server(lost = 1) {
    const rows = new Map<string, SessionLog>();
    const store = useLogsStore() as unknown as Store;
    store.insert = async (_: string, l: SessionLog) => {
      if (rows.has(l.id!)) throw Object.assign(new Error('doublon'), { code: '23505' });
      rows.set(l.id!, l);
      if (lost-- > 0) throw new Error('réponse perdue');
    };
    store.update = async (_: string, l: SessionLog) => void rows.set(l.id!, l);
    store.remove = async (id: string) => void rows.delete(id);
    store.fetchAll = async () => [];
    return rows;
  }

  it('douleur écrite, réponse perdue, puis séance finie : la séance n’est pas perdue', async () => {
    clock();
    const page = await open();
    const rows = server();
    await page.tap('rf-start');
    await page.tap('rf-pain');
    await page.tap('rf-pain-next');
    await page.tap('rf-stop');
    await page.tap('rf-drop');
    expect(rows.size).toBe(1);
    const runId = JSON.parse(localStorage.getItem(RESUME_PREFIX + 'u')!).id;
    expect(rows.has(runId)).toBe(false);
    await page.tap('rf-continue');
    await page.tap('rf-done');
    await page.tap('rf-next-set');
    await page.tap('rf-done');
    await page.tap('rf-feel-bien');
    await page.tap('rf-stop');
    await page.tap('rf-stop-save');
    await page.tap('rf-save');
    // Un seul bilan : la séance, qui porte aussi la douleur.
    expect([...rows.keys()]).toEqual([runId]);
    expect(rows.get(runId)!.exercises).toHaveLength(1);
    expect(rows.get(runId)!.program!.moves.squat).toMatchObject({ pain: true });
    page.close();
    done();
  });

  it('un nouvel essai d’arrêt, même après fermeture, met à jour le même bilan', async () => {
    clock();
    const page = await open();
    const rows = server();
    await page.tap('rf-start');
    await page.tap('rf-pain');
    await page.tap('rf-pain-next');
    await page.tap('rf-stop');
    await page.tap('rf-drop');
    page.close();
    const again = await open();
    const kept = server(0);
    for (const [id, l] of rows) kept.set(id, l);
    await again.tap('rf-forget');
    await again.tap('rf-forget-yes');
    // Envoi, refus, mise à jour, relecture : plus de tours qu’un toucher n’en attend.
    for (let i = 0; i < 6; i++) await nextTick();
    expect([...kept.keys()]).toEqual([...rows.keys()]);
    expect(localStorage.getItem(RESUME_PREFIX + 'u')).toBeNull();
    again.close();
    done();
  });

  it('envoi lent : « Continuer » attend, rien de repris n’est effacé', async () => {
    clock();
    const page = await open();
    let reply = () => {};
    (useLogsStore() as unknown as Store).insert = () => new Promise<void>((ok) => (reply = ok));
    await page.tap('rf-start');
    await page.tap('rf-pain');
    await page.tap('rf-pain-next');
    await page.tap('rf-stop');
    await page.tap('rf-drop');
    await page.tap('rf-continue');
    expect(page.host.textContent).toContain('Arrêter la séance');
    expect((page.q('rf-stop-save') as HTMLButtonElement).disabled).toBe(true);
    reply();
    for (let i = 0; i < 6; i++) await nextTick();
    expect(page.q('rf-start')).not.toBeNull();
    page.close();
    done();
  });

  it('envoi lent : « La garder » attend aussi', async () => {
    clock();
    const first = await open();
    await first.tap('rf-start');
    await first.tap('rf-pain');
    await first.tap('rf-pain-next');
    first.close();
    const page = await open();
    let reply = () => {};
    (useLogsStore() as unknown as Store).insert = () => new Promise<void>((ok) => (reply = ok));
    await page.tap('rf-forget');
    await page.tap('rf-forget-yes');
    await page.tap('rf-keep');
    expect(page.host.textContent).toContain('Abandonner la séance');
    reply();
    for (let i = 0; i < 6; i++) await nextTick();
    expect(page.q('rf-start')).not.toBeNull();
    page.close();
    done();
  });

  it('en version douce, série 1, « Comment faire » n’ouvre pas un second dessin', async () => {
    clock();
    const page = await open();
    await page.tap('rf-start');
    await page.tap('rf-soft');
    await page.tap('rf-soft-pick');
    await page.tap('rf-how-open');
    expect(page.host.querySelectorAll('[data-test="rf-legend"]')).toHaveLength(1);
    expect(page.host.querySelectorAll('[data-test="rf-figure"]')).toHaveLength(1);
    page.close();
    done();
  });

  it('envoi qui ne répond jamais : au bout de 15 s les boutons reviennent', async () => {
    clock();
    vi.useFakeTimers({ toFake: [...FAKE, 'setTimeout', 'clearTimeout'] });
    const page = await open();
    (useLogsStore() as unknown as Store).insert = () => new Promise<void>(() => {});
    await page.tap('rf-start');
    await page.tap('rf-pain');
    await page.tap('rf-pain-next');
    await page.tap('rf-stop');
    await page.tap('rf-drop');
    expect((page.q('rf-continue') as HTMLButtonElement).disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(15_000);
    await nextTick();
    expect((page.q('rf-continue') as HTMLButtonElement).disabled).toBe(false);
    expect(page.host.textContent).toContain('La douleur n’est pas enregistrée');
    page.close();
    done();
  });
});

describe('Rester fort : équilibre, habitudes et marche', () => {
  const clocked = async (options: Options = {}) => {
    vi.useFakeTimers({ toFake: [...FAKE] });
    localStorage.clear();
    return open(true, options);
  };
  it('la mini-séance d’équilibre se fait et s’enregistre à part', async () => {
    const page = await clocked();
    await page.tap('rf-balance-start');
    expect(page.host.textContent).toContain('Exercice 1 sur 2');
    for (let i = 0; i < 2; i++) {
      await page.tap('rf-done');
      await page.tap('rf-next-set');
      await page.tap('rf-done');
      await page.tap('rf-feel-bien');
    }
    expect(page.q('rf-short')).toBeNull();
    await page.tap('rf-save');
    expect(page.calls.insert[0]!.program!.session).toBe('E');
    page.close();
    vi.useRealTimers();
  });
  it('« je bouge peu » : une seule série, et changer de lieu ne l’efface pas', async () => {
    const page = await clocked();
    await page.tap('rf-already-marche');
    await page.tap('rf-already-peu');
    await page.tap('rf-already-ok');
    expect(page.q('rf-already')).toBeNull();
    await page.tap('rf-place-jardin');
    expect(page.prefs.at(-1)).toEqual({ on: true, place: 'jardin', already: ['peu'] });
    await page.tap('rf-start');
    expect(page.host.textContent).toContain('1 sur 1');
    page.close();
    vi.useRealTimers();
  });
  it('« dehors » propose le jardin ; passer la question ne la repose pas', async () => {
    const page = await clocked();
    await page.tap('rf-already-dehors');
    await page.tap('rf-already-ok');
    expect(page.prefs.at(-1)).toEqual({ on: true, place: 'jardin', already: ['dehors'] });
    for (let i = 0; i < 8; i++) await nextTick(); // fin de l’enregistrement
    await page.tap('rf-already-edit');
    await page.tap('rf-already-skip');
    expect(page.prefs).toHaveLength(1);
    page.close();
    const skip = await clocked();
    await skip.tap('rf-already-skip');
    expect(skip.prefs.at(-1)).toEqual({ on: true, place: 'maison', already: [] });
    skip.close();
    vi.useRealTimers();
  });
  it('une marche : la durée suffit, un seul bouton jaune', async () => {
    const page = await clocked({ already: ['marche'] });
    await page.tap('rf-walk-add');
    expect(page.host.querySelectorAll('.rf-go')).toHaveLength(1);
    await page.tap('rf-walk-min-45');
    await page.tap('rf-walk-plus');
    await page.tap('rf-walk-save');
    expect(page.walks[0]).toMatchObject({ activity: 'marche', duration_min: 50 });
    expect(page.walks[0]).not.toHaveProperty('distance_km');
    expect(page.q('rf-walk-ok')).not.toBeNull();
    page.close();
    vi.useRealTimers();
  });
  it('un envoi raté se réessaie sous le même identifiant ; déjà enregistré vaut réussite', async () => {
    let code: string | undefined;
    const page = await clocked({ walkError: () => ({ code }) });
    await page.tap('rf-walk-add');
    await page.tap('rf-walk-save');
    expect(page.q('rf-walk-save')).not.toBeNull();
    code = '23505';
    await page.tap('rf-walk-save');
    expect(page.q('rf-walk-save')).toBeNull();
    expect(page.walks[1]!.id).toBe(page.walks[0]!.id);
    page.close();
    vi.useRealTimers();
  });
});

describe('Rester fort : « Je commence » ne fait pas attendre', () => {
  const slow = (result: Promise<{ error: unknown }>) =>
    vi.spyOn(supabase, 'from').mockReturnValue({ update: () => ({ eq: () => result }) } as never);
  it('l’accueil s’affiche avant que la base ait répondu', async () => {
    vi.useFakeTimers({ toFake: [...FAKE] });
    localStorage.clear();
    const page = await open(false);
    slow(new Promise(() => {}));
    await page.tap('rf-on');
    expect(page.q('rf-start')).not.toBeNull();
    page.close();
    vi.useRealTimers();
  });
  it('un refus de la base ramène à l’écran de départ', async () => {
    vi.useFakeTimers({ toFake: [...FAKE] });
    localStorage.clear();
    const page = await open(false);
    slow(Promise.resolve({ error: new Error('hors ligne') }));
    await page.tap('rf-on');
    for (let i = 0; i < 10; i++) await nextTick();
    expect(page.q('rf-on')).not.toBeNull();
    page.close();
    vi.useRealTimers();
  });
});
