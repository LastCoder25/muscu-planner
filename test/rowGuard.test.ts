// @vitest-environment happy-dom
//
// 🔒 DEUX APPAREILS, UNE SEULE FICHE : le VRAI store, deux fois, sur une fausse base qui applique
// le filtre `updated_at` comme PostgREST.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

const base = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = base;
});

type Row = Record<string, unknown>;

function fakeBase() {
  let stamp = 0;
  const nextStamp = () => `2026-01-01T00:00:00.${String(++stamp).padStart(6, '0')}+00:00`;
  const db: Row = {
    user_id: 'u1',
    gold: 100,
    login_energy: 0,
    keys: 0,
    summon_stones: 0,
    mana: 0,
    gacha_tickets: 0,
    inventory: [{ id: 'i1', name: 'Épée', slot: 'weapon', rarity: 'common', locked: false }],
    messages: [
      { id: 'm1', read: false, claimed: false, resolvedAt: Date.now() - 1000, gold: 500 },
      { id: 'm2', read: false, claimed: false, resolvedAt: Date.now() - 1000, gold: 7 },
    ],
    adv_gear: { stock: [] },
    updated_at: nextStamp(),
  };
  const patches: Row[] = [];
  /** Une écriture d'ailleurs qui tombe juste après la prochaine lecture. */
  let afterRead = false;
  /** La prochaine lecture / écriture attend qu'on la libère (ou l'abandon de son signal). */
  let holdRead: Promise<void> | null = null;
  let hangWrite = false;
  globalThis.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method = init?.method ?? 'GET';
    const accept = new Headers(init?.headers).get('accept') ?? '';
    const reply = (rows: Row[]) =>
      Promise.resolve(
        new Response(JSON.stringify(accept.includes('pgrst.object') ? rows[0] : rows), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    if (!url.pathname.endsWith('/characters')) return reply([]);
    if (method === 'GET') {
      const seen = structuredClone(db);
      if (afterRead) {
        afterRead = false;
        db.updated_at = nextStamp();
      }
      const held = holdRead;
      holdRead = null;
      return held ? held.then(() => reply([seen])) : reply([seen]);
    }
    if (hangWrite) {
      hangWrite = false;
      return new Promise<Response>((_, reject) => {
        const signal = init?.signal;
        const abort = () => reject(new DOMException('aborted', 'AbortError'));
        if (signal?.aborted) abort();
        else signal?.addEventListener('abort', abort);
      });
    }
    const expected = url.searchParams.get('updated_at');
    if (expected && expected !== `eq.${String(db.updated_at)}`) return reply([]);
    const body = JSON.parse(String(init?.body)) as Row;
    patches.push(body);
    Object.assign(db, body, { updated_at: nextStamp() });
    return reply([structuredClone(db)]);
  }) as typeof fetch;
  return {
    db,
    patches,
    writeElsewhereAfterRead: () => (afterRead = true),
    hangNextWrite: () => (hangWrite = true),
    holdNextRead: () => {
      let release = () => {};
      holdRead = new Promise<void>((r) => (release = r));
      return () => release();
    },
  };
}

/** Un « appareil » : son propre store, chargé depuis la base commune. */
async function device() {
  setActivePinia(createPinia());
  const { useCharacterStore } = await import('@/stores/character');
  const { useAuthStore } = await import('@/stores/auth');
  const auth = useAuthStore() as unknown as { user: unknown };
  auth.user = { id: 'u1' };
  const char = useCharacterStore();
  await char.fetchMine();
  return char;
}

const claimed = (db: Row, id: string) =>
  (db.messages as { id: string; claimed: boolean }[]).find((m) => m.id === id)!.claimed;

describe('deux appareils', { timeout: 60000 }, () => {
  it('un appareil resté en arrière ne rend pas un butin déjà pris', async () => {
    const { db } = fakeBase();
    const a = await device();
    const b = await device();
    await a.expeClaim('u1', 'm1', Date.now());
    expect(claimed(db, 'm1')).toBe(true);
    const gold = db.gold as number;

    // B, qui voit encore m1 à prendre, écrit autre chose dans la même boîte.
    await expect(b.expeMarkRead('u1')).rejects.toThrow(/autre appareil/);
    expect(claimed(db, 'm1')).toBe(true);
    // B a été relu : le butin n'est plus proposé.
    expect(await b.expeClaim('u1', 'm1', Date.now())).toBeNull();
    expect(db.gold).toBe(gold);
  });

  it('un butin pris des deux côtés n’est versé qu’une fois', async () => {
    const { db } = fakeBase();
    const a = await device();
    const b = await device();
    await a.expeClaim('u1', 'm1', Date.now());
    await a.expeClaim('u1', 'm2', Date.now());
    const gold = db.gold as number;
    await b.expeClaim('u1', 'm1', Date.now()).catch(() => undefined);
    expect(db.gold).toBe(gold);
    expect(claimed(db, 'm2')).toBe(true);
    // Et B repart d'un état frais : son geste suivant passe.
    await b.toggleLock('u1', 'i1');
    expect((db.inventory as { locked: boolean }[])[0]!.locked).toBe(true);
    expect(db.gold).toBe(gold);
  });

  it('deux écritures parties ensemble du même appareil passent toutes les deux', async () => {
    const { db, patches } = fakeBase();
    const a = await device();
    const before = patches.length;
    await Promise.all([a.toggleLock('u1', 'i1'), a.expeMarkRead('u1')]);
    expect(patches.length - before).toBe(2);
    expect((db.inventory as { locked: boolean }[])[0]!.locked).toBe(true);
    expect((db.messages as { read: boolean }[]).every((m) => m.read)).toBe(true);
  });

  it('une série de gestes en retard est abandonnée, la base garde l’autre appareil', async () => {
    const { db } = fakeBase();
    const a = await device();
    const b = await device();
    await a.expeClaim('u1', 'm1', Date.now());
    await expect(
      b.groupedWrites(async () => {
        await b.toggleLock('u1', 'i1');
        await b.expeMarkRead('u1');
      }),
    ).rejects.toThrow(/autre appareil/);
    expect(claimed(db, 'm1')).toBe(true);
    expect((db.inventory as { locked: boolean }[])[0]!.locked).toBe(false);
  });

  it('un geste optimiste refusé garde la fiche relue, sans retour en arrière', async () => {
    const { db } = fakeBase();
    db.talents = [{ id: 't1', effect: 'x', level: 1 }];
    const a = await device();
    const b = await device();
    await a.expeClaim('u1', 'm1', Date.now());
    await expect(b.unequipTalent('u1', 't1')).rejects.toThrow(/autre appareil/);
    expect(b.row!.gold).toBe(db.gold);
    expect(b.row!.messages.find((m) => m.id === 'm1')!.claimed).toBe(true);
  });

  it('une régularisation refusée pendant le chargement ne le bloque pas', async () => {
    const { db, writeElsewhereAfterRead } = fakeBase();
    db.runes = { comp: 999 }; // bascule des runes déjà faite
    db.scrap = 5; // ferraille à convertir : `settleLegacy` écrit pendant le chargement
    writeElsewhereAfterRead();
    const a = await device();
    expect(a.row).not.toBeNull();
    // Le chargement s'est relu tout seul et a refait la conversion sur la ligne fraîche.
    expect(db.scrap).toBe(0);
  }, 15000);

  it('une lecture qui aboutit pendant une série ne fait pas accepter son envoi', async () => {
    const { db, holdNextRead } = fakeBase();
    const a = await device();
    const b = await device();
    await a.expeClaim('u1', 'm1', Date.now());
    const release = holdNextRead();
    const read = b.fetchMine();
    await expect(
      b.groupedWrites(async () => {
        await b.expeMarkRead('u1');
        release();
        await read;
      }),
    ).rejects.toThrow(/autre appareil/);
    expect(claimed(db, 'm1')).toBe(true);
  }, 15000);

  it('une écriture sans réponse est abandonnée et ne bloque pas la fiche', async () => {
    const { db, hangNextWrite } = fakeBase();
    const a = await device();
    const spy = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
      const c = new AbortController();
      setTimeout(() => c.abort(), 50);
      return c.signal;
    });
    try {
      hangNextWrite();
      await expect(a.toggleLock('u1', 'i1')).rejects.toBeTruthy();
      await a.fetchMine();
      await a.expeMarkRead('u1');
      expect((db.messages as { read: boolean }[]).every((m) => m.read)).toBe(true);
    } finally {
      spy.mockRestore();
    }
  }, 15000);

  it('un refus n’ouvre pas le panneau de plantage', async () => {
    const { isIgnorableError, describeCrash } = await import('@/lib/crashReport');
    const { StaleRowError } = await import('@/stores/character');
    expect(isIgnorableError(describeCrash(new StaleRowError(), 'vue').message)).toBe(true);
    expect(isIgnorableError('TypeError: x is undefined')).toBe(false);
  });
});
