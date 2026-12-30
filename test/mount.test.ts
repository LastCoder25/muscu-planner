// @vitest-environment happy-dom
//
// 🚪 LA PORTE QUI MANQUAIT : est-ce que le composant se MONTE ?
//
// ⚠️ POURQUOI ELLE EXISTE. La Guilde a cessé de s'ouvrir (« le bouton "Voir mes
// aventuriers" ne fonctionne plus ») parce qu'un `watch` évalue sa source DÈS LE SETUP et
// que cette source appelait une `const` fléchée déclarée cinquante lignes plus bas — une
// zone morte temporelle. AUCUNE des cinq portes ne pouvait le voir : le typecheck ne suit
// pas la TDZ à travers une closure, le lint non plus, le build compile sans exécuter, et
// le smoke UI s'arrête à l'écran de connexion. C'est l'utilisateur qui l'a trouvé.
//
// ⚠️ IL FAUT UN RENDU CLIENT, pas du SSR : en SSR, Vue rend les `watch` INERTES — un
// premier essai en `renderToString` passait au vert avec le défaut en place, donc il
// n'aurait rien gardé. Mesuré : avec la TDZ remise, ce test échoue ; sans elle, il passe.
//
// ⚠️ ET IL FAUT DES DONNÉES : avec un vivier VIDE, la boucle qui déclenche l'appel fautif
// ne s'exécute jamais et le défaut reste invisible. Un seul aventurier suffit.
import { describe, it, expect } from 'vitest';
import { makeBoss } from './helpers/friendBoss';
import ReportDetail from '@/components/ReportDetail.vue';
import { siegeDetail } from '@/lib/reportDetail';
import { createApp, h, nextTick, type Component } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';
import { advGradeBadge, advXpToNext, engageCap } from '@/lib/adventurers';

/** Monte un composant pour de vrai et rend l'erreur de setup s'il y en a une. */
async function mountIt(
  comp: Component,
  props: Record<string, unknown>,
  row?: unknown,
  /** Amorce d'AUTRES stores que `character`, une fois la pinia active. */
  seed?: () => Promise<void>,
  /** Route initiale — ⚠️ nécessaire pour atteindre un ONGLET : un écran à onglets ne rend
   *  que celui qui est actif, donc son code resterait invisible sur l'onglet par défaut. */
  route = '/',
  /** Reçoit le HTML rendu — ⚠️ c'est la seule façon de voir qu'un fixture périmé fait
   *  rendre un ÉTAT VIDE : sans ça, le montage reste vert et le test devient creux. */
  html?: (out: string) => void,
  /** Un geste avant la lecture du HTML (déplier une ligne, par exemple) : ce qui ne se rend
   *  qu'après un clic resterait sinon invisible au test. */
  act?: (host: HTMLElement) => void | Promise<void>,
  /** 💾 Garder le stockage de l'appareil du montage précédent (filtres mémorisés). Par
   *  défaut on le VIDE : un écran qui mémorise un choix le ferait fuir d'un test à l'autre. */
  keepStorage = false,
) {
  if (!keepStorage) {
    try {
      localStorage.clear();
    } catch {
      /* pas de stockage : rien à vider */
    }
  }
  const pinia = createPinia();
  setActivePinia(pinia);
  if (row !== undefined) {
    const { useCharacterStore } = await import('@/stores/character');
    (useCharacterStore() as unknown as { row: unknown }).row = row;
  }
  if (seed) await seed();
  const app = createApp({ render: () => h(comp, props) });
  app.use(pinia);
  // ⚠️ UN ROUTEUR, même factice : sans lui `useRoute()` rend `undefined` et tout écran qui
  // lit `route.query` au setup échoue pour une raison qui n'existe pas en vrai. C'est le
  // harnais qu'il faut élargir, pas l'écran qu'il faut contourner.
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/session/:id', component: { render: () => null } }, // écrans à paramètre d'URL
      { path: '/:all(.*)*', component: { render: () => null } },
    ],
  });
  await router.replace(route);
  await router.isReady();
  app.use(router);
  // Les composants Quasar ne sont pas enregistrés ici : leurs warnings « failed to
  // resolve » sont attendus et sans rapport avec ce qu'on éprouve — l'exécution du setup.
  app.config.warnHandler = () => {};
  let err: unknown = null;
  app.config.errorHandler = (e) => (err = e);
  const host = document.createElement('div');
  app.mount(host);
  // ⚠️ Un tour de rendu : ce qu'un écran pose dans `onMounted` (un rejeu qui saute à son
  // état final, par exemple) n'est peint qu'au flush suivant.
  await nextTick();
  if (act) {
    await act(host);
    await nextTick();
  }
  html?.(host.innerHTML);
  // ⚠️ ON DÉMONTE, et ce n'est pas de l'hygiène : un composant qui installe une boucle ou un
  // écouteur la laisserait tourner jusqu'à la fin du fichier en retenant tout son scope. Et ça
  // fait PASSER le test par `onBeforeUnmount`, que rien ne couvrait — un composant qui plante au
  // démontage restait vert.
  app.unmount();
  return err;
}

/** Un personnage minimal mais NON VIDE : c'est le vivier peuplé qui réveille les boucles.
 *
 *  ⚠️ LE PANTHÉON DOIT ÊTRE BÂTI, sinon le panneau ne rend que son état vide (« construis
 *  le Panthéon ») et le test devient CREUX — il ne monterait plus rien de ce qu'on croit
 *  éprouver. Le fixture disait `guild`, un type retiré par la fusion (v0.949).
 *
 *  ⚠️ ET IL PORTE UN CHAMPION EN COLLECTION (`deployed: false`) : c'est le seul état qui
 *  exerce le compteur de déploiement et la ligne « en tout ». */
const ROW = {
  adventurers: [
    { id: 'a1', name: 'Léa', seed: 1, path: ['guerrier'], level: 3, xp: 0 },
    { id: 'a2', name: 'Marc', seed: 2, path: ['archer'], level: 5, xp: 10, busyUntil: 9e15 },
    {
      id: 'a3',
      name: 'Orsène',
      seed: 3,
      path: [],
      level: 4,
      xp: 0,
      championId: 'orsene',
      copies: 1,
    },
  ],
  inventory: [],
  equipped: {},
  talents: [],
  buildings: [{ typeId: 'pantheon', level: 3, slot: 0, collectedAt: 0 }],
  adv_gear: { stock: [], forges: [] },
};

describe('🚪 montage des écrans (erreurs de setup)', () => {
  // 📓 Carnet de vocation : un guerrier avec une lecture acquise, une voie, un titre.
  it('VocationSheet montre les tuiles du guerrier, la lecture acquise et la vétérance', async () => {
    const { default: VocationSheet } = await import('@/components/VocationSheet.vue');
    const { createMap } = await import('@/lib/expedition');
    const roan = {
      id: 'g1',
      name: 'Roän',
      seed: 4,
      path: [],
      level: 20,
      xp: 0,
      championId: 'roan',
      copies: 1,
      vocation: { nodes: ['guerrier.flair'] },
      vet: { bandits: 15, betes: 4 },
    };
    let out = '';
    expect(
      await mountIt(
        VocationSheet,
        { modelValue: true, advId: 'g1' },
        {
          ...ROW,
          reward_level: 45,
          adventurers: [roan],
          expedition_map: createMap(7, Date.now(), 30, 30),
        },
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toContain('Flair des bannières');
    expect(out).toContain('Brise-camp');
    expect(out).toContain('Garde de route');
    expect(out).toContain('vc-reading'); // le nœud acquis lit la carte
    expect(out).toMatch(/Dans environ [^<]*: un camp ou un repaire/);
    expect(out).toContain('Une seule voie compte par équipe');
    expect(out).toContain('17 points à dépenser'); // 10 + 2 × (45 − 41) − 1
    expect(out).toContain('Fléau des bandits'); // titre gagné à 15 victoires
    expect(out).toContain('4 / 15'); // bêtes : pas encore
  });
  // 🎖️ Quête personnelle : progression « 2 / 3 » puis trait gagné, lu sur la carte.
  it('VocationSheet montre la quête du guerrier (2 / 3) puis son trait gagné et sa lecture', async () => {
    const { default: VocationSheet } = await import('@/components/VocationSheet.vue');
    const { createMap } = await import('@/lib/expedition');
    const roan = (quest: Record<string, number>) => ({
      id: 'g1',
      name: 'Roän',
      seed: 4,
      path: [],
      level: 20,
      xp: 0,
      championId: 'roan',
      copies: 1,
      quest,
    });
    for (const [wins, done] of [
      [2, false],
      [3, true],
    ] as const) {
      let out = '';
      expect(
        await mountIt(
          VocationSheet,
          { modelValue: true, advId: 'g1' },
          {
            ...ROW,
            reward_level: 45,
            adventurers: [roan({ 'guerrier.chef-de-bande': wins })],
            expedition_map: createMap(7, Date.now(), 30, 30),
          },
          undefined,
          '/',
          (h) => (out = h),
        ),
      ).toBeNull();
      expect(out).toContain('Quête personnelle');
      expect(out).toContain('Chef de bande');
      expect(out).toContain('Veilleur des tombés');
      if (done) {
        expect(out).toContain('Accomplie');
        expect(out).toContain('Trait gagné');
        expect(out).toMatch(/(Dans environ [^<]*|Maintenant|Rien d’annoncé[^<]*)/); // la lecture
      } else {
        expect(out).toContain('2 / 3');
        expect(out).toContain('Trait à gagner');
        expect(out).not.toContain('Trait gagné');
      }
    }
  });
  it('VocationSheet dit qu’un champion sans lignée n’a pas de carnet', async () => {
    const { default: VocationSheet } = await import('@/components/VocationSheet.vue');
    const nobody = {
      id: 'g2',
      name: 'Sans-nom',
      seed: 5,
      path: [],
      level: 20,
      xp: 0,
      copies: 1,
    };
    let out = '';
    expect(
      await mountIt(
        VocationSheet,
        { modelValue: true, advId: 'g2' },
        { ...ROW, adventurers: [nobody] },
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toContain('pas de lignée');
    expect(out).not.toContain('Brise-camp');
  });
  // 📓 v1.296.0 : les cinq autres lignées ont leur carnet (archer, mage, homme d'armes…).
  it('VocationSheet montre le carnet de l’archer et celui du mage (Pouls des failles lu)', async () => {
    const { default: VocationSheet } = await import('@/components/VocationSheet.vue');
    const { createMap } = await import('@/lib/expedition');
    const base = { seed: 5, path: [], level: 20, xp: 0, copies: 1 };
    const sylve = { ...base, id: 'g2', name: 'Sylvane', championId: 'sylve' };
    const orsene = {
      ...base,
      id: 'g3',
      name: 'Orsène',
      championId: 'orsene',
      vocation: { nodes: ['mage.pouls'] },
    };
    const map = createMap(7, Date.now(), 30, 30);
    const withRift = {
      ...map,
      pois: [
        ...map.pois,
        {
          id: 'rift_t',
          type: 'rift' as const,
          level: 30,
          x: 60,
          y: 60,
          distNorm: 0.5,
          spawnedAt: Date.now() - 24 * 3600_000,
          expiresAt: 9e15,
        },
      ],
    };
    const row = { ...ROW, adventurers: [sylve, orsene], expedition_map: withRift };
    let archerOut = '';
    expect(
      await mountIt(VocationSheet, { modelValue: true, advId: 'g2' }, row, undefined, '/', (h) => {
        archerOut = h;
      }),
    ).toBeNull();
    for (const t of ['Piste de la bête', 'Œil du sceau', 'Traqueur', 'Pluie de flèches'])
      expect(archerOut).toContain(t);
    expect(archerOut).not.toContain('pas de lignée');
    let mageOut = '';
    expect(
      await mountIt(VocationSheet, { modelValue: true, advId: 'g3' }, row, undefined, '/', (h) => {
        mageOut = h;
      }),
    ).toBeNull();
    for (const t of ['Pouls des failles', 'Appel du sanctuaire', 'Contre-sort', 'Exorcisme'])
      expect(mageOut).toContain(t);
    expect(mageOut).toMatch(/gagne un monstre/); // la faille posée sur la carte est lue
    expect(mageOut).toContain('première qui s’applique au lieu visé');
  });

  // 🔙 Rappeler à la base : une équipe en route se propose au rappel.
  it('RecallHomeSheet liste une équipe en route et propose de la rappeler', async () => {
    const { default: RecallHomeSheet } = await import('@/components/RecallHomeSheet.vue');
    const now = Date.now();
    const party = {
      id: 'g1',
      poi: { id: 'p1', type: 'mine', level: 20, x: 100, y: 60, distNorm: 0.5 },
      sentAt: now - 10 * 60_000,
      midAt: now + 30 * 60_000,
      returnAt: now + 70 * 60_000,
      goldCost: 0,
      seed: 1,
      outcome: { win: true, gold: 0, party: { escort: ['a1'], hurt: [], lightHurt: [] } },
    };
    let out = '';
    expect(
      await mountIt(
        RecallHomeSheet,
        { modelValue: true, heroLevel: 10 },
        { ...ROW, parties: [party] },
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toContain('rh-line');
    expect(out).toContain('rh-go');
  });

  // 🏠 La base comme un lieu fixe : qui y est, et une sélection qui propose les lieux tenus.
  it('BaseGarrisonSheet montre la base et propose d’envoyer la sélection', async () => {
    const { default: BaseGarrisonSheet } = await import('@/components/BaseGarrisonSheet.vue');
    let out = '';
    const control = {
      kind: 'mine',
      owner: 'player',
      garrison: [],
      retakes: 0,
      faction: 'bandits',
      size: 1,
    };
    expect(
      await mountIt(
        BaseGarrisonSheet,
        {
          modelValue: true,
          champs: [ROW.adventurers[0]],
          away: 2,
          milHome: 2,
          heroHome: true,
          heroStatus: '✅ à la base',
          returning: {
            heroIn: 3_600_000,
            members: [{ id: ROW.adventurers[0].id, state: 'away', inMs: 600_000 }],
          },
          advs: new Map(ROW.adventurers.map((x: { id: string }) => [x.id, x])),
          targets: [{ id: 'm1', emo: '⛏️', label: 'Mine d’or', control }],
          legMin: () => 42,
          busy: false,
        },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
        (host) => host.querySelector<HTMLElement>('.bgs-mil-tile')?.click(),
      ),
    ).toBeNull();
    expect(out).toContain('Ta base');
    expect(out).toContain('2 champions ailleurs');
    // 🧭 Partis de la base, ils y reviendront : la frise des retours, héros compris.
    expect(out).toContain('Partis, ils reviendront ici · 2');
    expect(out).toContain('gs-cell hero away');
    // 🦸 Le héros vit DANS la grille des effectifs, en première tuile — plus au-dessus.
    const grid = out.indexOf('class="bgs-pick"');
    expect(grid).toBeGreaterThan(-1);
    expect(out.indexOf('class="bgs-hero')).toBeGreaterThan(grid);
    expect(out.indexOf('class="bgs-hero')).toBeLessThan(out.indexOf('class="car-adv'));
    expect(out).toContain('Envoyer en renfort');
    expect(out).toContain('Mine d’or');
  });

  // 🦸 Le héros se choisit à la base et part avec l'envoi (2026-10-05, signalé : « je n'ai pas
  // la possibilité d'envoyer le héros sur un lieu fixe »).
  it('BaseGarrisonSheet : on choisit le héros et il part vers le lieu choisi', async () => {
    const { default: BaseGarrisonSheet } = await import('@/components/BaseGarrisonSheet.vue');
    const sent: unknown[][] = [];
    let out = '';
    const control = {
      kind: 'mine',
      owner: 'player',
      garrison: ['x', 'y', 'z'],
      retakes: 0,
      faction: 'bandits',
      size: 1,
    };
    expect(
      await mountIt(
        BaseGarrisonSheet,
        {
          modelValue: true,
          champs: [],
          away: 0,
          milHome: 0,
          heroHome: true,
          heroStatus: '✅ à la base',
          returning: {
            heroIn: 3_600_000,
            members: [{ id: ROW.adventurers[0].id, state: 'away', inMs: 600_000 }],
          },
          advs: new Map(ROW.adventurers.map((x: { id: string }) => [x.id, x])),
          targets: [{ id: 'm1', emo: '⛏️', label: 'Mine d’or', control }],
          legMin: () => 42,
          busy: false,
          onSend: (...a: unknown[]) => sent.push(a),
        },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
        async (host) => {
          host.querySelector<HTMLElement>('.bgs-hero')?.click();
          await new Promise((r) => setTimeout(r, 0));
          host.querySelector<HTMLElement>('.bgs-target')?.click();
        },
      ),
    ).toBeNull();
    expect(out).toContain('part en garnison');
    expect(sent).toEqual([['m1', [], 0, true]]);
  });

  it('QuickReinforceSheet propose le héros avec son trajet, et le coche', async () => {
    const { default: QuickReinforceSheet } = await import('@/components/QuickReinforceSheet.vue');
    let hero = 0;
    let out = '';
    const poi = {
      id: 'm1',
      type: 'control',
      control: {
        kind: 'mine',
        owner: 'player',
        garrison: [],
        retakes: 0,
        faction: 'bandits',
        size: 1,
      },
    };
    expect(
      await mountIt(
        QuickReinforceSheet,
        {
          poi,
          champs: [],
          champFree: 5,
          milFree: 5,
          milRoom: 5,
          milHome: 0,
          militiaMin: 45,
          sources: [],
          busy: false,
          sel: { champs: [], militia: 0, transfers: [] },
          champMin: {},
          arrival: null,
          selHold: null,
          hold: null,
          heroOffer: { why: null, min: 90 },
          onToggleHero: () => hero++,
        },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
        (host) => host.querySelector<HTMLElement>('.qr-hero')?.click(),
      ),
    ).toBeNull();
    expect(out).toContain('Ton héros · 2 places');
    expect(hero).toBe(1);
  });

  // 🏝️ Les cinq îles en sélecteur : l'active pleine, les verrouillées sous cadenas ; toucher
  // une île déplie sa fiche.
  // ⚫ Signalé : « je ne vois pas les points de garnison sous la ville portuaire ». Le village
  // (île 2+) comme la base (île 1) dessinent la rangée : héros, champions, miliciens.
  // 🪄 Le planificateur : réglages, résumé et une tuile par expédition proposée.
  it('ExpeditionPlanner : les réglages et les propositions', async () => {
    const { ref } = await import('vue');
    const { default: ExpeditionPlanner } = await import('@/components/ExpeditionPlanner.vue');
    const poi = { id: 'p1', type: 'camp', level: 12, x: 0, y: 0, distNorm: 0.4 };
    const planner = {
      threshold: ref(90),
      modes: ref(['events']),
      toggleMode: () => undefined,
      nothingToPlan: ref(false),
      withGarrisons: ref(false),
      autoLaunch: ref(false),
      withHero: ref(true),
      supplyStock: ref([
        {
          id: 'rations',
          def: { emoji: '🥖', name: 'Rations de route', what: '' },
          n: 3,
          on: false,
        },
        {
          id: 'potion',
          def: { emoji: '🧪', name: 'Potion', what: '' },
          n: 2,
          on: true,
        },
      ]),
      toggleSupply: () => undefined,
      heroFree: ref(true),
      poolInfo: ref({ base: 3, garrison: 2 }),
      running: ref(false),
      progress: ref(1),
      rows: ref([
        {
          key: 'p1|a',
          poi,
          advs: [{ id: 'a', name: 'Argus', path: [], level: 5, xp: 0 }],
          hero: true,
          from: null,
          wings: null,
          win: 0.94,
          tripMin: 75,
          xp: 120,
          supplies: ['rations'],
          mode: 'events',
        },
      ]),
      unreachable: ref([poi]),
      fixedMiss: ref([]),
      launching: ref(null),
      sending: ref(null),
      sentCount: ref(0),
      compute: () => undefined,
      reset: () => undefined,
      launch: () => undefined,
      launchAll: () => undefined,
      repoTeams: ref(null),
      repoMoves: ref([]),
      repoRunning: ref(false),
      repoMissing: ref({ hero: false, advs: [] }),
      repoHealable: ref({ advs: [], cost: 0, gold: 0, afford: true }),
      healThenRepartir: () => undefined,
      repartir: () => undefined,
      launchAllMoves: () => undefined,
    };
    let html = '';
    await mountIt(
      ExpeditionPlanner,
      { planner, section: 'plan' },
      undefined,
      undefined,
      '/',
      (h) => (html = h),
    );
    expect(html).toContain('Tout lancer (1)');
    expect(html).toContain('Argus');
    expect(html).toContain('🎯 94 %');
    expect(html).toContain('3 champions libres');
    expect(html.match(/class="pl-chip on"/g)?.length).toBe(1); // 90 % seulement
    // Tout le monde part : plus de rangée « Qui peut partir » ; plus de relance de vague.
    expect(html).not.toContain('Qui peut partir');
    expect(html).not.toContain('Garnisons');
    expect(html).not.toContain('Relancer la dernière vague');
    // Les cinq seuils tiennent sur une ligne (grille à cinq colonnes).
    expect(html).toContain('pl-chips pl-fit');
    expect(html).toContain('1 lieu hors de portée');
    // 🎒 Les consommables à engager (stock affiché) et ceux qu'une proposition emporte.
    // 🎒 Repliés par défaut (demandé) : l'en-tête dit combien sont engagés, les tuiles sont cachées.
    expect(html).toContain('Consommables · 1 engagé');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('×3');
    // Une priorité seule : pas de pastille de priorité par ligne, un badge ① sur sa tuile.
    expect(html).not.toContain('data-test="row-prio"');
    expect(html).toContain('①');
    expect(html).not.toContain('②');
    expect(html).toContain('Touche dans l’ordre voulu');
    expect(html).toContain('🎒 🥖');
    // 🔎 Chaque proposition s'ouvre comme un envoi manuel (consommables à choisir).
    expect(html).toContain('🔎 Ouvrir');
    // 👥 La répartition vit dans son propre panneau (demandé) : pas ici.
    expect(html).not.toContain('Répartir l’effectif');

    // ⚔️ Une proposition combinée : un groupe par point de départ.
    planner.rows.value = [
      {
        ...planner.rows.value![0]!,
        key: 'p1|c',
        wings: [
          {
            from: null,
            advs: [{ id: 'a', name: 'Argus', path: [], level: 5, xp: 0 }],
            hero: false,
          },
          {
            from: { ...poi, id: 'f9', type: 'control' },
            advs: [{ id: 'b', name: 'Fila', path: [], level: 5, xp: 0 }],
            hero: false,
          },
        ],
      },
    ] as never;
    await mountIt(
      ExpeditionPlanner,
      { planner, section: 'plan' },
      undefined,
      undefined,
      '/',
      (h) => (html = h),
    );
    expect(html).toContain('Attaque combinée');
    expect(html).toContain('Fila');

    // 🪄 Plusieurs priorités : badges ① ② dans l'ordre, pastille de priorité par ligne ; un clic
    // sur l'en-tête déplie les consommables (cochés ou non, ils comptaient déjà).
    planner.modes.value = ['rifts', 'events'];
    planner.rows.value = [{ ...planner.rows.value![0]!, mode: 'rifts' }] as never;
    await mountIt(
      ExpeditionPlanner,
      { planner, section: 'plan' },
      undefined,
      undefined,
      '/',
      (h) => (html = h),
      (host) => {
        (host.querySelector('[data-test="supplies-toggle"]') as HTMLElement).click();
      },
    );
    expect(html).toContain('①');
    expect(html).toContain('②');
    expect(html).not.toContain('③');
    expect(html).toContain('① Failles');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('×3');
    planner.modes.value = ['events'];

    // 🧭 La répartition : les déplacements, puis les équipes qui en profitent.
    const fort = {
      id: 'f1',
      type: 'control',
      level: 10,
      x: 0,
      y: 0,
      distNorm: 0.3,
      control: { kind: 'mine', owner: 'player' },
    };
    const argus = { id: 'a', name: 'Argus', path: [], level: 5, xp: 0 };
    planner.rows.value = null as never;
    planner.repoMoves.value = [
      { key: 'base>f1', from: null, to: fort, advs: [argus], hero: false, min: 20 },
    ] as never;
    planner.repoTeams.value = [
      { key: 'f1', spot: fort, advs: [argus], hero: false, fixed: new Set<string>() },
      { key: 'base', spot: null, advs: [], hero: true, fixed: new Set(['__hero']) },
    ] as never;
    planner.repoMissing.value = {
      hero: false,
      advs: [{ ...argus, id: 'b', name: 'Fila' }],
    } as never;
    await mountIt(
      ExpeditionPlanner,
      { planner, section: 'repart' },
      undefined,
      undefined,
      '/',
      (h) => (html = h),
    );
    expect(html).toContain('Valider : tout le monde part');
    expect(html).toContain('👥 Recalculer');
    expect(html).not.toContain('Proposer des expéditions');
    expect(html).not.toContain('data-test="mode-events"');
    expect(html).toContain('🏠 Base');
    // ⏳ Un immobile (ici le héros) est marqué, pas déplacé.
    expect(html).toContain('⏳ 🧝 Héros');
    expect(html).toContain('ils restent là où ils sont attendus');
    // 🧭 Sans réglage (demandé) : ni seuil de réussite, ni pourcentage, ni bouton du héros.
    expect(html.replace(/<!--[\s\S]*?-->/g, '')).not.toContain('%');
    expect(html).not.toContain('Réussite au moins');
    expect(html).not.toContain('Qui peut partir');
    expect(html).toContain('Argus');
    expect(html).toContain('Fila');
  });

  it('MapTown : les points de qui est là, sous la base comme sous le village du port', async () => {
    const { default: MapTown } = await import('@/components/MapTown.vue');
    const { townDots } = await import('@/lib/townDots');
    for (const island of [1, 2]) {
      let html = '';
      await mountIt(
        MapTown,
        {
          island,
          row: townDots(true, 1, 2, undefined, { champions: 1 }, { champions: 1 }),
        },
        undefined,
        undefined,
        '/',
        (h) => (html = h),
      );
      // 🤕 Le blessé (`d-w`, rouge) entre les présents et la milice.
      // 🧭 Le champion en route qui rentrera ici (`d-r`, orange) juste après les présents.
      expect(html.match(/class="d-[hcmwr]"/g)?.join(' ')).toBe(
        'class="d-h" class="d-h" class="d-c" class="d-r" class="d-w" class="d-m" class="d-m"',
      );
      // 🧝 Le héros en double boule RELIÉE, comme sous un lieu fixe.
      expect(html.match(/class="hero-link d-h"/g)?.length).toBe(1);
    }
  });

  it("ArchipelPanel : les cinq îles, l'active marquée, la fiche au toucher", async () => {
    const { default: ArchipelPanel } = await import('@/components/ArchipelPanel.vue');
    const { islandById } = await import('@/lib/archipelago');
    let closed = '';
    let open = '';
    const props = { island: islandById(1), busy: false, now: Date.now() };
    await mountIt(ArchipelPanel, props, undefined, undefined, '/', (h) => (closed = h));
    // Replié : la seule pastille de l'île actuelle, ni îles ni fiche.
    expect(closed).toContain('class="arch-cur"');
    expect(closed).toContain('Île 1 · ');
    expect(closed.match(/class="isl(?=[ "])/g)).toBeNull();
    expect(closed).not.toContain('Tu es ici');
    expect(
      await mountIt(
        ArchipelPanel,
        props,
        undefined,
        undefined,
        '/',
        (h) => (open = h),
        (host) => host.querySelector<HTMLElement>('.arch-cur')?.click(),
      ),
    ).toBeNull();
    // Déplié : cinq îles, l'active marquée, les quatre autres sous cadenas, et sa fiche.
    expect(open.match(/class="isl(?=[ "])/g)?.length).toBe(5);
    expect(open).toContain('aria-current="location"');
    expect(open.split('🔒').length - 1).toBeGreaterThanOrEqual(4);
    expect(open).toContain('Tu es ici');
    expect(open).toContain('Le Fort des pillards');
    // 📜 Les règles de l'île, repliées dans la fiche, dont la règle propre de l'île 1.
    expect(open).toContain('Règles de l’île');
    expect(open).toContain('pillent la réserve');
    // 🏝️ Étape 7 : tout le monde joue l'archipel, plus d'interrupteur pour en sortir.
    expect(open).not.toContain('Quitter le mode archipel');
  });

  // 🌗 La condition d'île : pastille sur le bouton replié, puis pastille + effet + durée restante
  // + condition suivante sur la fiche de l'île active (`islandCondition`).
  it("ArchipelPanel : la pastille et la fiche de la condition d'île", async () => {
    const { default: ArchipelPanel } = await import('@/components/ArchipelPanel.vue');
    const { islandById } = await import('@/lib/archipelago');
    const { CONDITIONS, CONDITION_PERIOD_MS: P } = await import('@/lib/islandCondition');
    const now = 100 * P + 3600_000;
    let closed = '';
    let open = '';
    const props = {
      island: islandById(1),
      busy: false,
      now,
      condition: { def: CONDITIONS.lune_rouge, period: 100, startsAt: 100 * P, endsAt: 101 * P },
      nextCondition: { def: CONDITIONS.vents_calmes, startsAt: 102 * P },
    };
    await mountIt(ArchipelPanel, props, undefined, undefined, '/', (h) => (closed = h));
    expect(closed).toContain('🌑');
    expect(closed).not.toContain('at-cond'); // replié : l'emoji seul, pas la fiche
    await mountIt(
      ArchipelPanel,
      props,
      undefined,
      undefined,
      '/',
      (h) => (open = h),
      (host) => host.querySelector<HTMLElement>('.arch-cur')?.click(),
    );
    expect(open).toContain('data-test="cond-chip"');
    expect(open).toContain('Lune rouge');
    expect(open).toContain('augmenté de 60 %');
    expect(open).toContain('encore 11 h'); // 12 h de période − 1 h écoulée
    expect(open).toContain('Ensuite');
    expect(open).toContain('Vents calmes');
    // Sans condition ni suivante : le bloc DIT qu'il n'y en a pas (même message que quand une
    // autre arrive), sans « Ensuite ».
    let none = '';
    await mountIt(
      ArchipelPanel,
      { island: islandById(1), busy: false, now },
      undefined,
      undefined,
      '/',
      (h) => (none = h),
      (host) => host.querySelector<HTMLElement>('.arch-cur')?.click(),
    );
    expect(none).toContain('class="at-cond"');
    expect(none).toContain('Pas de condition particulière');
    expect(none).not.toContain('Ensuite');
    expect(none).not.toContain('data-test="cond-chip"');
  });

  it('DailyObjectives : trois buts, progression, récompense, coché quand atteint, se range', async () => {
    const { default: DailyObjectives } = await import('@/components/DailyObjectives.vue');
    const states = [
      {
        obj: { kind: 'sends', target: 6 },
        progress: 4,
        complete: false,
        latched: false,
      },
      {
        obj: { kind: 'camps', target: 2 },
        progress: 2,
        complete: true,
        latched: true,
      },
      {
        obj: { kind: 'rifts', target: 1 },
        progress: 0,
        complete: false,
        latched: false,
      },
    ];
    // Replié par défaut (il mangeait la moitié de la feuille « Planifier ») ; le joueur l'ouvre d'un geste.
    let folded = '';
    await mountIt(DailyObjectives, { states }, undefined, undefined, '/', (h) => (folded = h));
    expect(folded).toContain('1/3');
    expect(folded).not.toContain('dly-row');
    let open = '';
    await mountIt(
      DailyObjectives,
      { states, reward: 'rations' },
      undefined,
      undefined,
      '/',
      (h) => (open = h),
      (host) => host.querySelector<HTMLElement>('[data-test="daily-toggle"]')?.click(),
    );
    expect(open).toContain('Objectifs du jour');
    expect(open).toContain('1/3');
    expect(open).toContain('Envoie 6 équipes');
    expect(open).toContain('4/6');
    expect(open).toContain('Prends 2 camps');
    expect(open).toContain('✓'); // l'atteint est coché, plus de « 2/2 »
    expect(open).toContain('Ferme 1 faille');
    expect(open).toContain('3/3 : un consommable'); // un seul bonus, à 3/3 (plus un par objectif)
    expect(open).toContain('data-test="daily-bonus"');
    expect(open.match(/dly-rew/g)).toHaveLength(1);
    expect(open.match(/class="dly-row/g)).toHaveLength(3);
    // Dans le planificateur : seulement sur « Planifier », jamais sur « Répartir ».
    const { ref } = await import('vue');
    const { default: ExpeditionPlanner } = await import('@/components/ExpeditionPlanner.vue');
    const planner = {
      threshold: ref(90),
      modes: ref(['events']),
      toggleMode: () => undefined,
      nothingToPlan: ref(false),
      withGarrisons: ref(false),
      autoLaunch: ref(false),
      withHero: ref(true),
      supplyStock: ref([]),
      toggleSupply: () => undefined,
      heroFree: ref(true),
      poolInfo: ref({ base: 0, garrison: 0 }),
      running: ref(false),
      progress: ref(0),
      rows: ref(null),
      unreachable: ref([]),
      fixedMiss: ref([]),
      launching: ref(null),
      sending: ref(null),
      sentCount: ref(0),
      compute: () => undefined,
      reset: () => undefined,
      launch: () => undefined,
      launchAll: () => undefined,
      repoTeams: ref(null),
      repoMoves: ref([]),
      repoRunning: ref(false),
      repoMissing: ref({ hero: false, advs: [] }),
      repoHealable: ref({ advs: [], cost: 0, gold: 0, afford: true }),
      healThenRepartir: () => undefined,
      repartir: () => undefined,
      launchAllMoves: () => undefined,
    };
    let plan = '';
    let repart = '';
    await mountIt(
      ExpeditionPlanner,
      { planner, section: 'plan', daily: states },
      undefined,
      undefined,
      '/',
      (h) => (plan = h),
    );
    await mountIt(
      ExpeditionPlanner,
      { planner, section: 'repart', daily: states },
      undefined,
      undefined,
      '/',
      (h) => (repart = h),
    );
    expect(plan).toContain('data-test="daily"');
    expect(repart).not.toContain('data-test="daily"');
    let none = '';
    await mountIt(
      ExpeditionPlanner,
      { planner, section: 'plan', daily: [] },
      undefined,
      undefined,
      '/',
      (h) => (none = h),
    );
    expect(none).not.toContain('data-test="daily"');
  });

  // ⛵ L'île 2 ouverte : toucher sa silhouette montre le bouton de traversée ; la milice de
  // l'île active est dite.
  it('ArchipelPanel : la traversée vers une île ouverte, et la milice de chaque île', async () => {
    const { default: ArchipelPanel } = await import('@/components/ArchipelPanel.vue');
    const { islandById } = await import('@/lib/archipelago');
    let here = '';
    let there = '';
    const props = {
      island: islandById(1),
      busy: false,
      now: Date.UTC(2026, 9, 2, 10, 30),
      openIds: [1, 2],
      visitedIds: [1],
      blocks: { 1: null, 2: null, 3: null, 4: null, 5: null },
      away: {},
      militia: { 1: 4 },
    };
    const openHead = (host: HTMLElement) => host.querySelector<HTMLElement>('.arch-cur')?.click();
    await mountIt(ArchipelPanel, props, undefined, undefined, '/', (h) => (here = h), openHead);
    expect(here).toMatch(/🛡️ 4 miliciens/);
    await mountIt(
      ArchipelPanel,
      props,
      undefined,
      undefined,
      '/',
      (h) => (there = h),
      async (host) => {
        host.querySelector<HTMLElement>('.arch-cur')?.click();
        await nextTick();
        host.querySelectorAll<HTMLElement>('.isl')[1]?.click();
        await nextTick();
      },
    );
    expect(there).toContain('Traverser vers l');
    expect(there).toContain('avec le héros, tu choisis les champions');
    // 🧭 Le conseil « partir ou rester » s'affiche sur l'île suivante, avec ce qui manque.
    let adv = '';
    await mountIt(
      ArchipelPanel,
      {
        ...props,
        advice: {
          next: islandById(2),
          verdict: 'train',
          levels: { lo: 21, hi: 30 },
          need: 3,
          pool: 3,
          takePct: 0.83,
          militia: 5,
          holdPct: 0.81,
          keep: 3,
          holdKeepPct: 0.9,
          xp: { here: 27, there: 48 },
          gold: { here: 2613, there: 3030 },
          missing: ['il faudrait 3 champions sur 3 pour prendre un lieu'],
        },
      },
      undefined,
      undefined,
      '/',
      (h) => (adv = h),
      async (host) => {
        host.querySelector<HTMLElement>('.arch-cur')?.click();
        await nextTick();
        host.querySelectorAll<HTMLElement>('.isl')[1]?.click();
        await nextTick();
      },
    );
    expect(adv).toContain('class="at-advice train"');
    expect(adv).toContain('Reste et entraîne tes champions');
    expect(adv).toContain('il faudrait 3 champions sur 3');
    expect(adv).toContain('avec 3 champions en garnison');
    // ⛵ Option A : une île déjà visitée où attendent des champions propose de les faire venir,
    // même si le héros est retenu (sa traversée bloquée n'empêche pas la leur).
    let back = '';
    await mountIt(
      ArchipelPanel,
      {
        ...props,
        visitedIds: [1, 2],
        fetchable: { 2: 3 },
        shippable: { 2: 3 },
        blocks: { 1: null, 2: 'Ton héros doit être rentré pour embarquer.' },
      },
      undefined,
      undefined,
      '/',
      (h) => (back = h),
      async (host) => {
        host.querySelector<HTMLElement>('.arch-cur')?.click();
        await nextTick();
        host.querySelectorAll<HTMLElement>('.isl')[1]?.click();
        await nextTick();
      },
    );
    expect(back).toMatch(/Faire venir 3\s+champions/);
    expect(back).toContain('avec ou sans le héros');
    // ⛵🛡️ Ses miliciens aussi : borné à ce que l'île peut envoyer (3, pas les 5 par défaut).
    expect(back).toMatch(/Faire venir 3\s+miliciens/);
  });

  it('CrossingSheet : héros imposé vers une île neuve, facultatif vers une île visitée', async () => {
    const { default: CrossingSheet } = await import('@/components/CrossingSheet.vue');
    const adv = (id: string) =>
      ({ id, name: id, seed: 1, path: ['guerrier'], level: 5, xp: 0 }) as unknown;
    const base = {
      modelValue: true,
      from: 1,
      to: 2,
      activeId: 1,
      heroBlock: null,
      candidates: [adv('a'), adv('b')],
      departAt: Date.UTC(2026, 9, 3, 18),
      heroDepartAt: Date.UTC(2026, 9, 3, 20),
    };
    let forced = '';
    await mountIt(
      CrossingSheet,
      {
        ...base,
        heroMode: 'forced',
        militiaPoints: [{ id: 'ctl_mine', label: 'Mine', emoji: '⛏️', militia: 1, max: 5 }],
        militiaTotal: 3,
      },
      undefined,
      undefined,
      '/',
      (h) => (forced = h),
    );
    expect(forced).toContain('Première traversée vers cette île');
    // ⛵ Vers l'île suivante : pas de choix, tout le monde part et l'île quittée est pacifiée.
    expect(forced).toContain('Tous tes champions te suivent');
    expect(forced).toContain('île 1 est pacifiée');
    expect(forced).not.toMatch(/2\/2\s+champions/);
    expect(forced).toContain('Le départ attend le retour de tes troupes');
    // 🛡️ Vers l'avant, on choisit qui reste ; les autres viennent avec le héros (2026-10-12).
    expect(forced).toContain('Qui reste garder');
    expect(forced).toContain('2 viennent avec toi');
    let back = '';
    await mountIt(
      CrossingSheet,
      { ...base, from: 2, to: 1, activeId: 2, heroMode: 'optional' },
      undefined,
      undefined,
      '/',
      (h) => (back = h),
    );
    // Au retour aussi, tout le monde suit (2026-10-13) : l'île quittée est abandonnée, celle
    // d'arrivée reprend vie. Aucun choix de champions, aucune répartition de milice.
    expect(back).not.toMatch(/2\/2\s+champions/);
    expect(back).toContain('Tous tes champions te suivent');
    expect(back).toContain('île 2 est abandonnée');
    expect(back).toContain('île 1 reprend vie');
    expect(back).not.toContain('pacifiée</b>');
    expect(back).not.toContain('Qui reste garder');
    let alone = '';
    await mountIt(
      CrossingSheet,
      { ...base, heroMode: 'optional' },
      undefined,
      undefined,
      '/',
      (h) => (alone = h),
      (host) => host.querySelector<HTMLElement>('.cs-hero')?.click(),
    );
    expect(alone).toContain('Les champions naviguent seuls');
  });

  // 🏝️ Le sol d'une île : la côte, le port et la forteresse portuaire nommée.
  it('IslandTerrain : côte et décor, sans port ni forteresse dessinés (ce sont des lieux fixes)', async () => {
    const { default: IslandTerrain } = await import('@/components/IslandTerrain.vue');
    const { islandTerrain } = await import('@/lib/islandTerrain');
    const { MAP_VIEW } = await import('@/lib/expedition');
    let out = '';
    expect(
      await mountIt(
        IslandTerrain,
        { t: islandTerrain(2), view: MAP_VIEW },
        undefined,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toContain('it-land');
    expect(out).not.toContain('⚓ Port');
    expect(out).not.toContain('it-fort');
    expect(out).toContain('k-pine');
  });

  // 🧝 Le héros est une tuile PARMI les effectifs : cochable, ou grisé AVEC sa raison.
  it('HeroPickTile : coché, ou grisé avec la raison', async () => {
    const { default: HeroPickTile } = await import('@/components/HeroPickTile.vue');
    let on = '';
    await mountIt(
      HeroPickTile,
      { on: true, block: null, sub: 'sans XP', gain: 12 },
      undefined,
      undefined,
      '/',
      (h) => (on = h),
    );
    expect(on).toContain('aria-pressed="true"');
    expect(on).toContain('+12 %');
    let off = '';
    await mountIt(
      HeroPickTile,
      { on: false, block: 'à l’infirmerie', sub: 'sans XP' },
      undefined,
      undefined,
      '/',
      (h) => (off = h),
    );
    expect(off).toContain('disabled');
    expect(off).toContain('à l’infirmerie');
  });

  // 👥 v0.1108 : toucher un voyage montre son équipe en tuiles LECTURE SEULE — ni case
  // cochée, ni cible au clavier (elles ne proposent rien).
  it('AdvPickTile en lecture seule ne se présente pas comme un choix', async () => {
    const { default: AdvPickTile } = await import('@/components/AdvPickTile.vue');
    let out = '';
    const adv = ROW.adventurers[0];
    expect(
      await mountIt(
        AdvPickTile,
        { adv, on: true, readonly: true },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toContain('Léa');
    expect(out).toContain('tabindex="-1"');
    expect(out).not.toContain('aria-pressed');
  }, 30_000);

  // 🔮🏆 v0.1305 : une relique et un trophée montrent l'illustration de LEUR pouvoir ; une
  // arme garde son icône (aucune image devinée pour un autre emplacement).
  it('ItemIcon illustre le pouvoir d’une relique et d’un trophée', async () => {
    const { default: ItemIcon } = await import('@/components/ItemIcon.vue');
    const rendu = async (item: Record<string, unknown>) => {
      let out = '';
      expect(await mountIt(ItemIcon, { item }, ROW, undefined, '/', (h) => (out = h))).toBeNull();
      return out;
    };
    const base = { name: 'x', rarity: 'commun', level: 1, roll: 0.5 };
    expect(await rendu({ ...base, slot: 'relic', power: 'brasier' })).toContain(
      'src="/powers/relic-brasier.webp"',
    );
    expect(await rendu({ ...base, slot: 'trophy', power: 'achever' })).toContain(
      'src="/powers/trophy-achever.webp"',
    );
    const arme = await rendu({
      ...base,
      slot: 'weapon',
      effect: { type: 'damage_pct', value: 5 },
    });
    expect(arme).not.toContain('/powers/');
  }, 30_000);

  // 🧭 v0.1154 : la ligne des disponibilités, partagée par l'Aventure et la carte. Sur la
  // carte, les champions LIBRES se détaillent par rang (une pastille par rang représenté).
  it('AvailabilityLine détaille les champions libres par rang', async () => {
    const { default: AvailabilityLine } = await import('@/components/AvailabilityLine.vue');
    let out = '';
    expect(
      await mountIt(
        AvailabilityLine,
        { now: 1, byRank: true },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    // 2 libres sur 3 (Marc est en convoi) ; tous Bronze → UNE pastille, « 2/3 », avec une
    // MÉDAILLE à la couleur du rang (plus le nom en lettres, v0.1158) : le nom ne vit plus que
    // dans l’infobulle et l’aria-label. Le
    // total 🏅 disparaît : les rangs le remplacent, on ne dit pas deux fois la même chose.
    const pills = [...out.matchAll(/class="av-rank[^"]*"[^>]*>(.*?)<\/span>\s*<\/span>/g)].map(
      (m) => m[1]!.replace(/<[^>]+>/g, '').trim(),
    );
    expect(pills).toEqual(['2/3']);
    expect(out).toContain('class="av-medal"');
    expect(out).toContain('aria-label="Bronze : 2 disponible(s) sur 3"');
    expect(out).not.toContain('av-ico">🏅');
    // Sans milice, pas de pastille 🛡️ (une pastille 0/0 n'apprend rien).
    expect(out).not.toContain('mil-portrait');
  }, 30_000);

  // 🐞 Signalé : « ça me met le héros dispo alors qu'il est en attaque combinée ».
  it('AvailabilityLine : un héros engagé dans une attaque combinée n’est pas « dispo »', async () => {
    const { default: AvailabilityLine } = await import('@/components/AvailabilityLine.vue');
    const wing = {
      originId: null,
      members: [],
      hero: true,
      legMin: 30,
      departAt: 5_000_000,
      returnAt: 9_000_000,
      state: 'waiting',
    };
    const attacks = [
      {
        id: 'atk',
        poi: { id: 'cp', type: 'camp', level: 5, x: 0, y: 0, distNorm: 0.5 },
        seed: 1,
        createdAt: 0,
        arriveAt: 6_000_000,
        midAt: 7_000_000,
        playerLevel: 5,
        supplies: [],
        wings: [wing, { ...wing, originId: 'pt1', hero: false, members: ['a1'] }],
      },
    ];
    let out = '';
    expect(
      await mountIt(
        AvailabilityLine,
        { now: 1 },
        { ...ROW, attacks },
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    // La case du héros, pas « disponible(s) » des champions dans l'infobulle.
    expect(out).toMatch(/🦸<\/span>⚔️/);
    expect(out).not.toMatch(/🦸<\/span>dispo/);
  }, 30_000);

  // 🐞 Signalé : « comment on voit que le héros est en traversée ? » — la ligne disait « dispo ».
  it('AvailabilityLine : un héros en traversée n’est pas « dispo »', async () => {
    const { default: AvailabilityLine } = await import('@/components/AvailabilityLine.vue');
    const crossing = {
      from: 1,
      to: 2,
      bookedAt: 0,
      departAt: 3_600_000,
      arriveAt: 10_800_000,
      ids: [],
    };
    const map = { seed: 1, spawnCount: 0, nextSpawnAt: 0, pois: [], crossing };
    let out = '';
    expect(
      await mountIt(
        AvailabilityLine,
        { now: 1 },
        { ...ROW, expedition_map: map },
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toMatch(/🦸<\/span>⛵/);
    expect(out).toMatch(/title="Héros en traversée vers l.{1,6}île 2/);
  }, 30_000);

  // 🎯 Demandé : l'apport de chaque membre à la réussite, sur sa tuile.
  it('AdvPickTile affiche ce qu’il apporte à la réussite', async () => {
    const { default: AdvPickTile } = await import('@/components/AdvPickTile.vue');
    const adv = ROW.adventurers[0];
    const rendu = async (gain: number | null) => {
      let out = '';
      await mountIt(AdvPickTile, { adv, on: false, gain }, ROW, undefined, '/', (h) => (out = h));
      return out;
    };
    expect(await rendu(12)).toContain('🎯 +12 %');
    expect(await rendu(0)).toMatch(/ca-gain zero[^>]*>🎯 0 %/);
    expect(await rendu(-5)).toMatch(/ca-gain neg[^>]*>🎯 −5 %/);
    expect(await rendu(null)).not.toContain('ca-gain');
  }, 30_000);

  // 🧑‍✈️ Demandé : au choix des effectifs, un champion déjà au maximum (rang et étoiles du
  // héros) se voit — une pastille « max », jamais un « +0 XP » qu'on prendrait pour un bug.
  it('AdvPickTile montre le champion au maximum au lieu de son XP', async () => {
    const { default: AdvPickTile } = await import('@/components/AdvPickTile.vue');
    const adv = ROW.adventurers[0];
    const xp = (capped: boolean) => ({
      xp: capped ? 0 : 40,
      xpWin: capped ? 0 : 40,
      win: null,
      full: true,
      catchUp: 1,
      capped,
    });
    const rendu = async (capped: boolean) => {
      let out = '';
      await mountIt(AdvPickTile, { adv, on: true, xp: xp(capped) }, ROW, undefined, '/', (h) => {
        out = h;
      });
      return out;
    };
    const max = await rendu(true);
    expect(max).toContain('🧑‍✈️ max');
    expect(max).not.toContain('XP</span');
    expect(max).not.toContain('ca-xp');
    const libre = await rendu(false);
    expect(libre).not.toContain('🧑‍✈️ max');
    expect(libre).toContain('+40 XP');
  }, 30_000);

  // 🏅 Le RANG d'un champion s'écrit sur sa tuile (demandé : « je vois la rareté mais pas le
  // rang ») : nom ET étoiles, lus sur `advRank` — jamais recalculés à côté.
  it('AdvPickTile écrit le rang et les étoiles du champion', async () => {
    const { default: AdvPickTile } = await import('@/components/AdvPickTile.vue');
    const { advRank } = await import('@/lib/adventurers');
    const adv = ROW.adventurers[0];
    const r = advRank(adv);
    let out = '';
    await mountIt(AdvPickTile, { adv, on: false }, ROW, undefined, '/', (h) => (out = h));
    expect(out).toContain(`class="ca-rk-name">rang ${r.name}<`);
    expect(out).toContain(`class="ca-rk-star">${r.star}★<`);
  }, 30_000);

  // 🏅 La rareté se lit au CONTOUR de la tuile, plus dans une pastille du coin (demandé).
  it('AdvPickTile pose la couleur de rareté sur la tuile, sans pastille', async () => {
    const { default: AdvPickTile } = await import('@/components/AdvPickTile.vue');
    const { advGradeBadge } = await import('@/lib/adventurers');
    const adv = ROW.adventurers[0];
    const rar = advGradeBadge(adv);
    let out = '';
    await mountIt(AdvPickTile, { adv, on: false }, ROW, undefined, '/', (h) => (out = h));
    expect(out).toContain(`--rc: ${rar.color}`);
    expect(out).not.toContain('ca-rar');
  }, 30_000);

  // 💰 Le plateau de ressources, partagé par l'Aventure et la carte (demandé 2026-09-30).
  it('ResourceTray affiche les ressources du personnage, et une partie seulement si demandé', async () => {
    const { default: ResourceTray } = await import('@/components/ResourceTray.vue');
    const row = {
      ...ROW,
      mana: 1234,
      gold: 56789,
      summon_stones: 7,
      keys: 3,
      gacha_tickets: 2,
      seals: undefined,
      runes: { runes: 3, skills: [], opened: 0, comp: 2 },
    };
    let all = '';
    expect(
      await mountIt(ResourceTray, { energy: 420 }, row, undefined, '/', (h) => (all = h)),
    ).toBeNull();
    for (const ico of ['⚡', '💠', '🪙', '🔮', '🗝️', '🔱', '⚜️', '🎟️']) expect(all).toContain(ico);
    let main = '';
    await mountIt(
      ResourceTray,
      { energy: 420, part: 'main' },
      row,
      undefined,
      '/',
      (h) => (main = h),
    );
    expect(main).toContain('⚡');
    expect(main).toContain('💠');
    expect(main).not.toContain('🪙');
  }, 30_000);

  // 📖 Le guide de l'Aventure (2026-10-16) : 1re visite, mémoire « déjà vu », réouverture.
  describe('GameTutorial', () => {
    async function harness() {
      const { default: GameTutorial } = await import('@/components/GameTutorial.vue');
      const { ref } = await import('vue');
      return {
        render: () => null,
        setup() {
          const t = ref<{ open: () => void } | null>(null);
          return () =>
            h('div', [
              h('button', { class: 'rouvrir', onClick: () => t.value?.open() }, '?'),
              h(GameTutorial, { ref: t }),
            ]);
        },
      } as Component;
    }
    const seen = async () => {
      localStorage.setItem('muscu:adv:intro', '1');
    };

    it("s'ouvre à la première visite, sur la carte 1/4, et défile", async () => {
      let out = '';
      let after = '';
      expect(
        await mountIt(await harness(), {}, undefined, undefined, '/', undefined, async (host) => {
          out = host.innerHTML;
          (host.querySelector('.gt-btn:not(.ghost)') as HTMLElement).click();
          await nextTick();
          after = host.innerHTML;
        }),
      ).toBeNull();
      expect(out).toContain('gt-card');
      expect(out).toContain('1 / 4');
      expect(after).toContain('2 / 4');
    }, 30_000);

    it('ne se rouvre pas tout seul quand il a déjà été vu', async () => {
      let out = '';
      await mountIt(await harness(), {}, undefined, seen, '/', (hh) => (out = hh));
      expect(out).not.toContain('gt-card');
    }, 30_000);

    it('se rouvre par le bouton, et fermer le mémorise', async () => {
      let out = '';
      let closed = '';
      await mountIt(await harness(), {}, undefined, seen, '/', undefined, async (host) => {
        (host.querySelector('.rouvrir') as HTMLElement).click();
        await nextTick();
        out = host.innerHTML;
        (host.querySelector('.gt-x') as HTMLElement).click();
        await nextTick();
        closed = host.innerHTML;
      });
      expect(out).toContain('gt-card');
      expect(closed).not.toContain('gt-card');
    }, 30_000);

    it('fermer à la première visite écrit la mémoire de l’ancienne intro', async () => {
      let stored: string | null = 'x';
      await mountIt(await harness(), {}, undefined, undefined, '/', undefined, async (host) => {
        (host.querySelector('.gt-x') as HTMLElement).click();
        await nextTick();
        stored = localStorage.getItem('muscu:adv:intro');
      });
      expect(stored).toBe('1');
    }, 30_000);
  });

  // 🛡️ v1.49.8 : les miliciens ne sont plus dans la ligne des effectifs (on les voit sur
  // la carte : points sous la base et garnison des lieux fixes). Seuls héros et champions.
  it('AvailabilityLine ne compte plus les miliciens', async () => {
    const { default: AvailabilityLine } = await import('@/components/AvailabilityLine.vue');
    const row = {
      ...ROW,
      buildings: [{ slot: 0, level: 10, typeId: 'barracks', collectedAt: 0 }],
      base: { militia: { home: 4, producedAt: 0, seq: 9 } },
    };
    let out = '';
    expect(
      await mountIt(AvailabilityLine, { now: 1 }, row, undefined, '/', (h) => (out = h)),
    ).toBeNull();
    expect(out).toContain('🦸');
    expect(out).not.toContain('mil-portrait');
    expect(out).not.toContain('milicien');
  }, 30_000);

  // 🗺️ v0.1202 : la carte d'expédition est découpée — ses trois morceaux se montent seuls.
  const MAP_POIS = [
    {
      id: 'p1',
      type: 'mine',
      level: 3,
      x: 90,
      y: 90,
      distNorm: 0.3,
      spawnedAt: 0,
      expiresAt: 9e15,
    },
    {
      id: 'p2',
      type: 'archive',
      level: 5,
      x: 110,
      y: 95,
      distNorm: 0.4,
      spawnedAt: 0,
      expiresAt: 9e15,
    },
  ];
  it('🗺️ MapPoiLayer dessine les lieux, la sélection et les lieux grisés', async () => {
    const { default: MapPoiLayer } = await import('@/components/MapPoiLayer.vue');
    let out = '';
    expect(
      await mountIt(
        MapPoiLayer,
        {
          pois: MAP_POIS,
          selectedId: 'p1',
          dimmedKey: 'p2',
          veiledKey: '',
          imminentKey: '',
          target: null,
          travelTargets: [{ id: 'g1', poi: { ...MAP_POIS[0], id: 'p9' }, kind: 'party' }],
        },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    // Deux lieux à prendre + une cible d'équipe.
    expect(out.match(/class="poi[ "]/g)?.length).toBe(3);
    expect(out).toMatch(/class="poi sel"/);
    expect(out).toMatch(/class="poi dim"/);
    expect(out).toContain('van-target party');
  }, 30_000);
  it('⚔️ MapPoiLayer signale un point de contrôle sous attaque imminente', async () => {
    const { default: MapPoiLayer } = await import('@/components/MapPoiLayer.vue');
    const fort = {
      ...MAP_POIS[0],
      id: 'c1',
      type: 'control',
      control: { kind: 'mine', owner: 'player', garrison: [], collectedAt: 0 },
    } as unknown as (typeof MAP_POIS)[number];
    const render = async (key: string) => {
      let out = '';
      await mountIt(
        MapPoiLayer,
        {
          pois: [fort],
          selectedId: null,
          dimmedKey: '',
          veiledKey: '',
          imminentKey: key,
          target: null,
          travelTargets: [],
        },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
      );
      return out;
    };
    expect(await render('c1')).toContain('ctl-alert');
    expect(await render('')).not.toContain('ctl-alert');
  }, 30_000);
  it('🔴 MapPoiLayer : point rouge sous un lieu attaqué, fort agrandi', async () => {
    const { default: MapPoiLayer } = await import('@/components/MapPoiLayer.vue');
    const fort = {
      ...MAP_POIS[0],
      id: 'c1',
      type: 'control',
      control: { kind: 'citadel', owner: 'enemy', garrison: [], collectedAt: 0 },
    } as unknown as (typeof MAP_POIS)[number];
    const render = async (attackedKey: string) => {
      let out = '';
      await mountIt(
        MapPoiLayer,
        {
          pois: [MAP_POIS[0], fort],
          selectedId: null,
          dimmedKey: '',
          veiledKey: '',
          imminentKey: '',
          attackedKey,
          target: null,
          travelTargets: [],
        },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
      );
      return out;
    };
    const one = await render(MAP_POIS[0]!.id);
    expect(one.match(/attack-dot/g)?.length).toBe(1);
    expect(await render('')).not.toContain('attack-dot');
    // Le fort (citadelle) est agrandi, le lieu ordinaire non.
    expect(one).toMatch(/scale\(1\.35\)/);
    expect(one.match(/scale\(/g)?.length).toBe(1);
  }, 30_000);
  it('⚫ MapPoiLayer dessine la garnison en points sous le fort', async () => {
    const { default: MapPoiLayer } = await import('@/components/MapPoiLayer.vue');
    const fort = {
      ...MAP_POIS[0],
      id: 'c1',
      type: 'control',
      control: { kind: 'mine', owner: 'player', garrison: ['a'], collectedAt: 0 },
    } as unknown as (typeof MAP_POIS)[number];
    const render = async (garrisonKey: string) => {
      let out = '';
      await mountIt(
        MapPoiLayer,
        {
          pois: [fort],
          selectedId: null,
          dimmedKey: '',
          veiledKey: '',
          imminentKey: '',
          garrisonKey,
          target: null,
          travelTargets: [],
        },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
      );
      return out;
    };
    const held = await render('c1:cmrff');
    expect(held.match(/class="d-[cmrf]"/g)?.length).toBe(5);
    expect(held).toContain('class="d-r"');
    expect(held).not.toMatch(/ctl-dots[^"]*empty/);
    // Personne ne tient le point : les places libres le disent en rouge.
    expect(await render('c1:fff')).toMatch(/ctl-dots[^"]*empty/);
    expect(await render('')).not.toContain('ctl-dots');
    // ⚫⚫ Deux rangées : les miliciens sous les champions (un autre `cy`).
    const two = await render('c1:crff/mn');
    const cys = [...two.matchAll(/<circle[^>]*cy="([\d.]+)"/g)].map((x) => x[1]);
    expect(cys.length).toBe(6);
    expect(new Set(cys).size).toBe(2);
    const milCy = [...two.matchAll(/<circle[^>]*cy="([\d.]+)"[^>]*class="d-m"/g)].map((x) => x[1]);
    expect(Number(milCy[0])).toBeGreaterThan(Number(cys[0]));
    // 🚶 Champion et milicien en route : deux couleurs (r orange, n vert).
    expect(two).toContain('class="d-r"');
    expect(two).toContain('class="d-n"');
  }, 30_000);

  it('🗂️ PoiCard : la fiche d’un lieu — nom, rang, infos, trajet/réussite, sceau', async () => {
    const { default: PoiCard } = await import('@/components/PoiCard.vue');
    const { poiRank } = await import('@/lib/poiRank');
    const rift = { ...MAP_POIS[0], id: 'r1', type: 'rift' as const, riftPeril: false };
    let out = '';
    expect(
      await mountIt(
        PoiCard,
        {
          poi: rift,
          rank: poiRank(rift),
          sub: { foe: '🐺 Bêtes ×4/12', res: 'mana 💠' },
          facts: [
            { icon: '💠', label: 'Si refermée', value: '~120' },
            { icon: '🎯', label: 'Fermeture', value: '72 %', go: true, cls: 'wp-good' },
          ],
          ambushLeft: 0,
          isRift: true,
          warband: null,
          sealStock: 2,
          busySeal: false,
        },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toContain('🐺 Bêtes ×4/12');
    expect(out).toContain('Si refermée');
    // Trajet/réussite sur LEUR ligne, pas mélangés aux infos.
    const go = out.indexOf('class="pc-go"');
    expect(go).toBeGreaterThan(out.indexOf('Si refermée'));
    expect(out.indexOf('Fermeture')).toBeGreaterThan(go);
    expect(out).toContain('pc-fact wp-good');
    expect(out).toContain('Comment marche une faille');
    expect(out).toContain('Poser un sceau de brèche');
  }, 30_000);

  it('⚔️ PoiCard : un lieu déjà attaqué garde ce qu’il rapporte, sans notes ni sceau', async () => {
    const { default: PoiCard } = await import('@/components/PoiCard.vue');
    const { poiRank } = await import('@/lib/poiRank');
    const rift = { ...MAP_POIS[0], id: 'r1', type: 'rift' as const, riftPeril: true };
    let out = '';
    await mountIt(
      PoiCard,
      {
        poi: rift,
        rank: poiRank(rift),
        sub: { foe: '🐺 Bêtes ×4/12', res: 'mana 💠' },
        engaged: 'Une équipe y est partie — en route',
        facts: [{ icon: '💠', label: 'Si refermée', value: '~120' }],
        ambushLeft: 0,
        isRift: true,
        warband: null,
        sealStock: 2,
        busySeal: false,
      },
      ROW,
      undefined,
      '/',
      (h) => (out = h),
    );
    expect(out).toContain('Une équipe y est partie');
    expect(out).toContain('Si refermée');
    expect(out).not.toContain('Poser un sceau de brèche');
    expect(out).not.toContain('Comment marche une faille');
    expect(out).not.toContain('pc-alert');
  }, 30_000);

  it('⚔️ MapPoiLayer : la cible d’un voyage est sélectionnable', async () => {
    const { default: MapPoiLayer } = await import('@/components/MapPoiLayer.vue');
    let out = '';
    await mountIt(
      MapPoiLayer,
      {
        pois: MAP_POIS,
        selectedId: 'p9',
        dimmedKey: '',
        veiledKey: '',
        imminentKey: '',
        target: null,
        travelTargets: [
          { id: 'g1', poi: { ...MAP_POIS[0], id: 'p9' }, kind: 'party', down: false },
        ],
      },
      ROW,
      undefined,
      '/',
      (h) => (out = h),
    );
    expect(out).toMatch(/van-target party sel/);
  }, 30_000);

  it('🎒 SupplyPicker : utiles en tuiles, inutiles repliés avec leur raison', async () => {
    const { default: SupplyPicker } = await import('@/components/SupplyPicker.vue');
    const { SUPPLIES } = await import('@/lib/supplies');
    let out = '';
    const rows = [
      { id: 'rations' as const, def: SUPPLIES.rations, n: 2, on: true, why: null },
      { id: 'lanterne' as const, def: SUPPLIES.lanterne, n: 1, on: false, why: 'pas une faille' },
    ];
    // Replié par défaut : l'en-tête dit ce qui est emporté, aucune tuile.
    let folded = '';
    expect(
      await mountIt(SupplyPicker, { rows }, undefined, undefined, '/', (h) => (folded = h)),
    ).toBeNull();
    expect(folded).toContain('1 emporté');
    expect(folded).toContain('aria-expanded="false"');
    expect(folded).not.toContain('class="sup on"');
    expect(
      await mountIt(
        SupplyPicker,
        { rows, startOpen: true },
        undefined,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out.match(/class="sup on"/g)?.length).toBe(1);
    expect(out).toContain('Inutiles ici');
    expect(out).toContain('pas une faille');
    let vide = '';
    await mountIt(SupplyPicker, { rows: [] }, undefined, undefined, '/', (h) => (vide = h));
    expect(vide).toContain('aucun en stock');
  }, 30_000);

  // 🗺️ Demandé : voir la carte d'une île rangée pour gérer sa milice sans traverser.
  it('🗺️ RemoteIslandMap : la carte d’une île rangée, ses lieux tenus et leur milice', async () => {
    const { default: RemoteIslandMap } = await import('@/components/RemoteIslandMap.vue');
    const { ISLANDS } = await import('@/lib/archipelago');
    const isl = ISLANDS[0]!;
    const map = {
      seed: 1,
      pois: [{ id: 'ctl_mine', type: 'control', x: 110, y: 95, level: 10 }],
      archipel: { island: 1, levelCap: 20, levelFloor: 1 },
    };
    let out = '';
    expect(
      await mountIt(
        RemoteIslandMap,
        {
          island: isl,
          map,
          remote: [{ id: 'ctl_mine', label: 'Mine fortifiée', emoji: '⛏️', militia: 5, room: 0 }],
          reserve: 10,
          shippable: 7,
          activeId: 2,
        },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
        // 🏠 Signalé : « quand je clique sur la base ça ne fait rien » : la toucher ouvre le
        // bloc qui fait venir sa milice sur l'île active.
        (host) =>
          (host.querySelector('.rim-town') as unknown as HTMLElement).dispatchEvent(
            new Event('click', { bubbles: true }),
          ),
      ),
    ).toBeNull();
    expect(out).toMatch(/class="rim-town[^"]*"[^>]*role="button"/);
    expect(out).toContain('Faire venir 5 miliciens sur l');
    expect(out).toContain('Ta base');
    expect(out).toContain(`Île 1 · ${isl.name}`);
    expect(out).toContain('10 en réserve');
    expect(out).toContain('Mine fortifiée');
    expect(out).toMatch(/class="rim-n"[^>]*>5</);
    // 🏰 L'île 1 est la capitale : sa carte rangée montre la base.
    expect(out).toContain('mt-wall');
  }, 30_000);

  // 🏘️ Signalé : « on a une base sur l'île 2 alors qu'on devait avoir un village portuaire ».
  it('🏘️ MapTown : la base sur l’île 1 et hors archipel, un gros lieu fixe pour le village du port des îles 2 à 5', async () => {
    const { default: MapTown } = await import('@/components/MapTown.vue');
    for (const [island, base] of [
      [null, true],
      [1, true],
      [2, false],
      [5, false],
    ] as const) {
      let out = '';
      expect(await mountIt(MapTown, { island }, ROW, undefined, '/', (h) => (out = h))).toBeNull();
      expect(out.includes('mt-wall'), `île ${island}`).toBe(base);
      expect(out.includes('mt-place'), `île ${island}`).toBe(!base);
      // 👑 Demandé : ta base porte un cadre à part, base comme village.
      expect(out, `île ${island}`).toContain('qg mine');
    }
  }, 30_000);

  // 🏰 Demandé : « juste un gros lieu fixe » pour la forteresse — à l'échelle d'une citadelle.
  it('🏰 MapPoiLayer : la forteresse est un GROS lieu fixe, une mine un lieu fixe ordinaire', async () => {
    const { default: MapPoiLayer } = await import('@/components/MapPoiLayer.vue');
    const ctl = (id: string, kind: string) => ({
      id,
      type: 'control',
      x: 100,
      y: 100,
      level: 20,
      control: { kind, owner: 'enemy', garrison: [] },
    });
    const scaleOf = async (kind: string) => {
      let out = '';
      await mountIt(
        MapPoiLayer,
        {
          pois: [ctl('p', kind)],
          selectedId: null,
          dimmedKey: '',
          veiledKey: '',
          imminentKey: '',
          target: null,
          travelTargets: [],
        },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
      );
      return { scale: out.match(/scale\(([\d.]+)\)/)?.[1], frame: out.includes('qg foe') };
    };
    // 🏰 Demandé : la forteresse adverse porte un cadre que nul autre lieu ne porte.
    expect(await scaleOf('fortress')).toEqual({ scale: '1.35', frame: true });
    expect(await scaleOf('mine')).toEqual({ scale: '1.15', frame: false });
    expect((await scaleOf('citadel')).frame).toBe(false);
  }, 30_000);

  // ⛵ Demandé : la traversée du héros apparaît dans la rangée des voyages.
  it('⛵ TripsPanel : une traversée montre les îles de départ et d’arrivée', async () => {
    const { default: TripsPanel } = await import('@/components/TripsPanel.vue');
    let out = '';
    const trip = {
      key: 'sea',
      kind: 'hero',
      who: '⛵',
      cat: 'trips',
      pending: true,
      sea: { from: 1, to: 2 },
      poi: MAP_POIS[0],
      from: MAP_POIS[0],
      time: '⏳ 1 h 02',
      pct: 0,
      back: false,
      title: 'Ton héros vers l’île 2',
      withHero: true,
      members: ['a1'],
      haul: [],
      legs: {
        go: null,
        back: '⚓ 00:00',
        detail: 'Départ à 22:00, arrivée à 00:00 (2 h de mer)',
      },
    };
    expect(
      await mountIt(
        TripsPanel,
        { trips: [trip], focus: 'sea', heroProfile: 'polyvalent' },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toMatch(/title="Île 1">🏝️<sub[^>]*>1</);
    expect(out).toMatch(/title="Île 2">\s*🏝️<sub[^>]*>2</);
    expect(out).toContain('⚓ 00:00');
    // ⛵ Demandé : une traversée prend toute la ligne (classe sea, flex-basis 100 %).
    expect(out).toMatch(/class="trip hero[^"]*sea/);
    // 🗺️ Plus de détail d'équipe sous les tuiles (demandé) : toucher une tuile montre le tracé.
    expect(out).not.toContain('trip-crew');
  }, 30_000);

  it('⚡ TripsPanel : chaque voyage porte ses boosts, un bouton par durée en stock', async () => {
    const { default: TripsPanel } = await import('@/components/TripsPanel.vue');
    let out = '';
    const base = {
      kind: 'van',
      who: '⚔️',
      cat: 'trips',
      poi: MAP_POIS[0],
      from: null,
      time: '1 h',
      pct: 10,
      back: false,
      title: 'Équipe',
      withHero: false,
      members: [],
      haul: [],
    };
    const trips = [
      { ...base, key: 'g1' },
      { ...base, key: 'g2' },
    ];
    const boosts = {
      g1: [
        { id: 'boost5', count: 2, minutes: 5, gainMs: 300_000, lostMs: 0 },
        { id: 'boost60', count: 1, minutes: 60, gainMs: 1_200_000, lostMs: 2_400_000 },
      ],
    };
    expect(
      await mountIt(
        TripsPanel,
        { trips, focus: null, heroProfile: 'polyvalent', boosts },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    // Une seule rangée (g2 n'a rien), deux boutons ; celui qui perd des minutes est marqué.
    expect(out.match(/class="tr-boosts"/g)?.length).toBe(1);
    expect(out.match(/class="tr-boost[ "]/g)?.length).toBe(2);
    expect(out).toMatch(/class="tr-boost lossy"/);
    expect(out).toMatch(/⚡1h/);
    // Dans la tuile (demandé : sans prendre de place), plus dans une cellule à part.
    expect(out).not.toContain('trip-cell');
    const tile = out.indexOf('class="trip van');
    const end = out.indexOf('class="trip van', tile + 1);
    const inside = out.slice(tile, end);
    expect(inside).toContain('class="tr-boosts"');
    expect(out.slice(0, tile).lastIndexOf('<div')).toBeGreaterThan(
      out.slice(0, tile).lastIndexOf('<button'),
    );
  }, 30_000);

  it('🎨 TripsPanel : un groupe d’attaque combinée porte la couleur de son attaque', async () => {
    const { default: TripsPanel } = await import('@/components/TripsPanel.vue');
    let out = '';
    const base = {
      kind: 'van',
      who: '⚔️',
      cat: 'raids',
      poi: MAP_POIS[0],
      from: null,
      time: '1 h',
      pct: 10,
      back: false,
      title: 'Attaque combinée',
      withHero: false,
      members: [],
      haul: [],
    };
    const trips = [
      { ...base, key: 'a1', combo: '#3ec6e0' },
      { ...base, key: 'a2', combo: '#3ec6e0' },
      { ...base, key: 'g1' },
    ];
    expect(
      await mountIt(
        TripsPanel,
        { trips, focus: null, heroProfile: 'polyvalent' },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out.match(/--combo: ?#3ec6e0/g)?.length).toBe(2);
    expect(out.match(/class="trip van[^"]*combo/g)?.length).toBe(2);
  }, 30_000);

  // 🧭 Concept B (choisi le 2026-10-09) : UNE tuile par voyage, avec une frise de ses étapes.
  it('🧭 TripsPanel : une tuile par voyage, avec la frise de ses étapes', async () => {
    const { default: TripsPanel } = await import('@/components/TripsPanel.vue');
    let out = '';
    const ph = (leg: string, time: string, current: boolean) => ({
      leg,
      time,
      endsAt: 1,
      current,
      pct: current ? 20 : 0,
    });
    const st = (leg: string, min: number, pct: number, current: boolean, time: string) => ({
      leg,
      ms: min * 60_000,
      pct,
      current,
      time,
    });
    const trip = {
      key: 'g1',
      kind: 'van',
      who: '⚔️',
      cat: 'trips',
      poi: MAP_POIS[0],
      from: null,
      time: '→ 12 min',
      total: '9 h 59',
      pct: 20,
      back: false,
      title: 'Groupe',
      withHero: false,
      members: [],
      haul: [],
      legs: {
        go: '12 min',
        back: '53 min',
        detail: '',
        phases: [
          ph('go', '12 min', true),
          ph('dwell', '1 h 00', false),
          ph('back', '53 min', false),
        ],
        steps: [
          st('go', 15, 20, true, '12 min'),
          st('dwell', 48, 0, false, '1 h 00'),
          st('back', 15, 0, false, '53 min'),
        ],
      },
    };
    const backTrip = {
      ...trip,
      key: 'g2',
      back: true,
      time: '',
      legs: {
        go: null,
        back: '20 min',
        detail: '',
        phases: [ph('back', '20 min', true)],
        steps: [st('go', 30, 100, false, ''), st('back', 30, 33, true, '20 min')],
      },
    };
    expect(
      await mountIt(
        TripsPanel,
        { trips: [trip, backTrip], focus: null, heroProfile: 'polyvalent' },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    // Une tuile par voyage, pleine largeur, celle de son étape en cours — plus de tuiles à venir.
    expect(out.match(/class="trip van /g)?.length).toBe(2);
    expect(out.match(/class="trip van leg-go[^"]*line/g)?.length).toBe(1);
    expect(out.match(/class="trip van leg-back[^"]*line/g)?.length).toBe(1);
    expect(out).not.toMatch(/class="trip[^"]*future/);
    // La frise : un segment par étape (3 + 2), large comme sa durée, un curseur par voyage.
    expect(out.match(/class="tl-seg /g)?.length).toBe(5);
    // 📐 La largeur est une PART de la frise (`segWidths`, plancher compris), plus des ms.
    const dwellW = Number(/class="tl-seg tl-dwell"[^>]*--w: ?([\d.]+)/.exec(out)?.[1]);
    expect(dwellW).toBeGreaterThan(0.25);
    expect(dwellW).toBeLessThan(1);
    expect(out.match(/class="tl-cursor"/g)?.length).toBe(2);
    // ⏱️ Les libellés : la DURÉE de chaque étape (2026-10-10, demandé) — ce qu'il reste de
    // l'étape en cours (15 min à 20 % → 12 min), la durée entière des suivantes (48 et 15 min),
    // ✓ pour une étape faite. Plus jamais un temps cumulé (« ↩️ 53 min »).
    expect(out).toContain('🔍 48 min');
    expect(out).toContain('⚔️ ✓');
    expect(out).not.toContain('↩️ 53 min');
    // ⏱️ Le temps est DANS la barre, en pastille : l’étape en cours en couleur, les autres grisées.
    expect(out).toMatch(/class="tl-pill cur"[^>]*>⚔️ 12 min/);
    expect(out).toMatch(/class="tl-pill"[^>]*>↩️ 15 min/);
    expect(out).not.toContain('tl-labs');
    // 🏠 Le temps d'ici la fin du voyage, en bas de tuile : 12 + 48 + 15 = 1 h 15. Le voyage sur
    // le retour n'a plus qu'une étape, que son segment dit déjà : pas de bandeau.
    expect(out.match(/class="tr-total"/g)?.length).toBe(1);
    expect(out).toMatch(/class="tr-total"[^>]*>🏠 1 h 15/);
    expect(out).not.toContain('9 h 59');
    // Sur la frise, le voyage se lit de gauche à droite : le départ reste à gauche au retour.
    expect(out.match(/class="tr-from" title="La base"/g)?.length).toBe(2);
    // ➡️↩️ Plus de pastille d'étapes (retirée le 2026-10-09).
    expect(out).not.toContain('aria-label="Aller (1)"');
  }, 30_000);

  it('🧭 TripsPanel : la rangée des voyages, sans détail sous la tuile touchée', async () => {
    const { default: TripsPanel } = await import('@/components/TripsPanel.vue');
    let out = '';
    const trip = {
      key: 'g1',
      kind: 'van',
      who: '⚔️',
      poi: MAP_POIS[0],
      time: '→ 1 h 20',
      pct: 40,
      back: false,
      title: 'Groupe',
      withHero: false,
      members: ['a1', 'gone'],
      haul: [{ emoji: '🪙', n: 50 }],
    };
    expect(
      await mountIt(
        TripsPanel,
        { trips: [trip], focus: 'g1', heroProfile: 'polyvalent' },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toContain('→ 1 h 20');
    // 🧭 En haut à gauche, d'où part la troupe : la base 🏰 sans point de départ.
    expect(out).toMatch(/class="tr-from"[^>]*>🏰</);
    // 🗺️ Toucher une tuile montre son tracé sur la carte (la page) : plus de détail dessous.
    expect(out).not.toContain('trip-crew');
    expect(out).not.toContain('plus dans ton vivier');
    // ⚠️ À l'ALLER le butin n'est pas montré : il révélerait l'issue d'un combat à venir.
    expect(out).not.toContain('tr-loot');
    // ✖ Une mission ratée se voit sur la tuile, une réussite non.
    expect(out).not.toContain('tr-fail');
    let ko = '';
    await mountIt(
      TripsPanel,
      {
        trips: [
          { ...trip, key: 'k1', back: true, failed: 'lost' },
          { ...trip, key: 'k2', back: true, failed: 'turned' },
        ],
        heroProfile: 'polyvalent',
      },
      ROW,
      undefined,
      '/',
      (h) => (ko = h),
    );
    expect(ko).toContain('✖ Échec');
    expect(ko).toContain('🔙 Demi-tour');
    expect(ko).toMatch(/class="trip van leg-back back failed( has-total)?"/);
    // ⏳ Un départ EN ATTENTE (groupe d'attaque combinée, traversée réservée) : le filtre
    // « Programmés » apparaît avec son compte, la tuile est en pointillés.
    let pl = '';
    await mountIt(
      TripsPanel,
      {
        trips: [trip, { ...trip, key: 'pplan_1', pending: true }],
        focus: 'pplan_1',
        heroProfile: 'polyvalent',
      },
      ROW,
      undefined,
      '/',
      (h) => (pl = h),
    );
    expect(pl).toMatch(/⏳ <b[^>]*>1</);
    expect(pl).toMatch(/🧭 <b[^>]*>1</);
    expect(pl).toMatch(/class="trip van[^"]*pending/);
    expect(pl).not.toContain('Annuler ce départ programmé');
    // 🛡️ En attente : compté dans « Programmés », pas dans « Renforts » (vide → absent).
    expect(pl).not.toContain('aria-label="Renforts');
    // 🛡️🗡️ Renforts et attaques du joueur ont leur filtre ; une catégorie vide n'est pas proposée.
    let cats = '';
    await mountIt(
      TripsPanel,
      {
        trips: [
          trip,
          { ...trip, key: 'r1', cat: 'reinf' },
          { ...trip, key: 'g2', cat: 'raids' },
          { ...trip, key: 'g3', cat: 'raids' },
        ],
        focus: null,
        heroProfile: 'polyvalent',
      },
      ROW,
      undefined,
      '/',
      (h) => (cats = h),
    );
    expect(cats).toMatch(/🛡️ <b[^>]*>1</);
    expect(cats).toMatch(/🗡️ <b[^>]*>2</);
    expect(cats).toMatch(/🧭 <b[^>]*>1</);
    expect(cats).not.toContain('aria-label="Ennemis');
    expect(cats).not.toContain('aria-label="Programmés');
    // Toucher « Renforts » ne garde que le renfort.
    let onlyReinf = '';
    await mountIt(
      TripsPanel,
      {
        trips: [trip, { ...trip, key: 'r1', cat: 'reinf', time: 'RENFORT' }],
        focus: null,
        heroProfile: 'polyvalent',
      },
      ROW,
      undefined,
      '/',
      (h) => (onlyReinf = h),
      (host) => {
        // 🧩 « Tout » allumé le vide, puis on AJOUTE les renforts seuls.
        host.querySelector<HTMLElement>('.trf.trf-all')?.click();
        host.querySelector<HTMLElement>('.trf.trf-reinf')?.click();
      },
    );
    expect(onlyReinf).toContain('RENFORT');
    expect(onlyReinf).not.toContain('→ 1 h 20');
    // 🧭 Partie d'un point fixe : l'encart montre SON emoji, plus la base.
    const mine = {
      id: 'ctl_mine',
      type: 'control',
      level: 5,
      x: 1,
      y: 1,
      control: { kind: 'mine' },
    };
    let fromPt = '';
    await mountIt(
      TripsPanel,
      { trips: [{ ...trip, from: mine }], focus: null, heroProfile: 'polyvalent' },
      ROW,
      undefined,
      '/',
      (h) => (fromPt = h),
    );
    expect(fromPt).toMatch(/class="tr-from"[^>]*>⛏️</);
    // 👥 Une EXPÉDITION (pas seulement un renfort) montre les portraits de son équipe.
    expect(fromPt).toContain('class="tr-faces"');
    expect(fromPt).toMatch(/class="tr-face" title="Léa"/);
    // ⚔️ Les attaques ennemies, à la suite des voyages, au MÊME format : le lieu attaqué en
    // haut-droit (ici la mine reprise), la tenue, la marche en sous-lignage.
    const army = {
      id: 'wb',
      type: 'warband',
      level: 5,
      x: 2,
      y: 2,
      spawnedAt: 0,
      expiresAt: 9e15,
      army: { kind: 'retake', targetId: 'ctl_mine', at: 100, faction: 'undead', size: 2 },
    };
    let atk = '';
    await mountIt(
      TripsPanel,
      {
        trips: [],
        focus: null,
        heroProfile: 'polyvalent',
        attacks: [
          { army, kind: 'retake', target: mine, inMs: 30 * 60_000, size: 2, faction: 'undead' },
        ],
        holds: { wb: 82 },
        now: 50,
      },
      ROW,
      undefined,
      '/',
      (h) => (atk = h),
    );
    expect(atk).toMatch(/class="trip attack has-total soon"/);
    expect(atk).toMatch(/class="tr-poi"[^>]*>⛏️</);
    expect(atk).toContain('🛡️ 82 %');
    expect(atk).toMatch(/class="tr-total"[^>]*>⚔️ 30 min/);
    expect(atk).toContain('width: 50%');
    // ⏱️ Voyages et attaques mêlés dans l'ORDRE D'ARRIVÉE : l'armée qui frappe à 100 passe
    // entre le voyage qui finit à 50 et celui qui finit à 200.
    let mix = '';
    await mountIt(
      TripsPanel,
      {
        trips: [
          { ...trip, key: 'late', title: 'VOYAGE-TARD', endsAt: 200 },
          { ...trip, key: 'early', title: 'VOYAGE-TOT', endsAt: 50 },
        ],
        focus: null,
        heroProfile: 'polyvalent',
        attacks: [{ army, kind: 'retake', target: mine, inMs: 60_000, size: 2, faction: 'undead' }],
        now: 40,
      },
      ROW,
      undefined,
      '/',
      (h) => (mix = h),
    );
    const iTot = mix.indexOf('VOYAGE-TOT');
    const iAtk = mix.indexOf('trip attack');
    const iTard = mix.indexOf('VOYAGE-TARD');
    expect(iTot).toBeGreaterThan(-1);
    expect(iTot).toBeLessThan(iAtk);
    expect(iAtk).toBeLessThan(iTard);
    // 🎁 Au RETOUR, ce que le voyage ramène se lit sur la tuile.
    let back = '';
    await mountIt(
      TripsPanel,
      { trips: [{ ...trip, back: true }], focus: 'g1', heroProfile: 'polyvalent' },
      ROW,
      undefined,
      '/',
      (h) => (back = h),
    );
    expect(back).toMatch(/class="tr-loot"[^>]*>.*50 🪙/s);
  }, 30_000);

  it('GuildPanel s’ouvre avec un vivier peuplé', async () => {
    const { default: GuildPanel } = await import('@/components/GuildPanel.vue');
    let out = '';
    const row = {
      ...ROW,
      runes: { runes: 3, skills: [{ uid: 'sk1', id: 'pv', level: 1 }], opened: 1, comp: 2 },
    };
    expect(await mountIt(GuildPanel, { open: true }, row, undefined, '/', (h) => (out = h))).toBe(
      null,
    );
    // ⚠️ RÉÉCRIT (v0.958) : le compteur opposait le DÉPLOIEMENT au plafond (« 2/2 »),
    // ce qui n'a plus de sens depuis qu'aucun champion n'est mis au banc. Il annonce
    // désormais la COLLECTION, puis ce que le Panthéon permet d'engager à la fois — et
    // le second nombre est DÉRIVÉ de `engageCap`, jamais une copie de sa formule.
    expect(out).toContain(String(ROW.adventurers.length));
    expect(out).toContain(`${engageCap(3)} engagés à la fois`);
    // ⚔️ La puissance de toute la collection, en tête (v1.256.0).
    expect(out).toMatch(/class="roster-power".*Puissance totale/s);
    expect(out).toMatch(new RegExp(`${ROW.adventurers.length} champions\\s*· moyenne`));
    // 🪬 Le rappel des runes se voit AVANT d'ouvrir un champion (bascule des runes).
    expect(out).toContain('3 runes à ouvrir');
    expect(out).toContain('1 compétence');
    // 🏅 …et la rareté TIRÉE de chaque champion se LIT (v0.959) : elle ne vivait qu'en
    // teinte et en `title`, donc invisible sur un téléphone, qui n'a pas de survol.
    // ⚠️ ON LIT LA PASTILLE ELLE-MÊME, pas « le mot est quelque part dans la page » : une
    // première version cherchait le nom n'importe où et passait au VERT alors que la
    // pastille était retirée — le mot apparaît aussi dans le `title` et le sous-titre.
    const pastilles = [...out.matchAll(/class="ap-rar font-display"[^>]*>([\s\S]*?)<\/div>/g)].map(
      (m) =>
        m[1]!
          .replace(/<[^>]*>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim(),
    );
    const champs = (ROW.adventurers as Parameters<typeof advGradeBadge>[0][]).filter(
      (a) => a.championId,
    );
    expect(pastilles).toHaveLength(ROW.adventurers.length);
    // ⚠️ EN LETTRE (S / A, refonte 2026-09-21), jamais en rang : un champion porte les
    // DEUX échelles, et les nommer pareil faisait lire « Or » à côté de « Bronze ★2 ».
    // …et la pastille dit QUE c'est une rareté (« rareté GOLD »), pour ne pas se lire comme un rang.
    for (const a of champs) expect(pastilles).toContain('rareté ' + advGradeBadge(a).label);
  }, 30_000);

  it('🎰 GachaReveal se monte, et respecte prefers-reduced-motion', async () => {
    const { default: GachaReveal } = await import('@/components/GachaReveal.vue');
    const { buildReveal, cellOfChampion } = await import('@/lib/gachaReveal');
    const { CHAMPIONS, GRADE_LABEL } = await import('@/data/champions');
    const { mulberry32 } = await import('@/lib/combat');
    const champ = CHAMPIONS[0]!;
    const v = { duplicate: false, copies: 1, manaBack: 0, awaken: 0 };
    // ⚠️ L'INVOCATION (v1.002) : c'est le `watch` immédiat qui ouvre le maintien du cercle,
    // donc le chemin qui a déjà cassé une fois (zone morte temporelle, v0.910).
    const plan = buildReveal(cellOfChampion(champ), mulberry32(1));
    let lance = '';
    expect(
      await mountIt(
        GachaReveal,
        { plan, verdict: v, canAgain: true, busy: false },
        undefined,
        undefined,
        '/',
        (h) => (lance = h),
      ),
    ).toBeNull();
    // ⚠️ LA CHARGE PART TOUTE SEULE (v0.1101) : sans elle, le cercle tournerait à vide pour
    // toujours et le tirage ne se montrerait jamais. Un levier qu'aucun test ne regarde
    // reste vert quand on le retire (la leçon de la v0.772) — d'où l'état lisible au DOM.
    expect(lance).toContain('ivs small charging');
    // …et l'état FINAL direct, qui emprunte l'autre branche du même `watch`.
    const court = buildReveal(cellOfChampion(champ), mulberry32(1), { reduced: true });
    expect(
      await mountIt(GachaReveal, { plan: court, verdict: v, canAgain: false, busy: false }),
    ).toBeNull();
    // …et le ×10 : le grand cercle et les cartes — une autre branche du template.
    const { buildLotReveal } = await import('@/lib/gachaReveal');
    // ⚠️ Un lot MÉLANGÉ : des champions ET des B (pièces), les deux branches du template.
    const lot = CHAMPIONS.slice(0, 10).map((c, i) =>
      i % 2
        ? {
            grade: 'B' as const,
            champion: null,
            gear: { name: 'Épée', emoji: '🗡️' },
            duplicate: false,
            copies: 0,
            manaBack: 0,
          }
        : { grade: c.grade, champion: c, gear: null, duplicate: false, copies: 1, manaBack: 0 },
    );
    expect(
      await mountIt(GachaReveal, {
        plan: buildLotReveal(lot, mulberry32(2)),
        verdict: null,
        canAgain: true,
        busy: false,
        lot,
      }),
    ).toBeNull();
    // …et le ×10 en mouvement réduit : les cartes directement, toutes retournées.
    expect(
      await mountIt(GachaReveal, {
        plan: buildLotReveal(lot, mulberry32(2), { reduced: true }),
        verdict: null,
        canAgain: true,
        busy: false,
        lot,
      }),
    ).toBeNull();
    // 🔮 LE PRÉSAGE DE LA SCÈNE (v0.1101) : l'écran le LIT et le PEINT. ⚠️ Une règle juste
    // dans la lib mais jamais branchée reste verte partout ailleurs — c'est le levier mort
    // de la v0.772. On regarde donc le HTML rendu, pas seulement l'absence d'erreur.
    const { GRADE_COLOR } = await import('@/data/champions');
    const { OMEN_STRENGTH } = await import('@/lib/gachaReveal');
    const gradeCell = (g: 'B' | 'A' | 'S') =>
      g === 'B'
        ? { grade: g, emoji: '🗡️', name: 'Épée', championId: null }
        : cellOfChampion(CHAMPIONS.find((c) => c.grade === g)!);
    for (const g of ['A', 'S'] as const) {
      let out = '';
      expect(
        await mountIt(
          GachaReveal,
          {
            plan: buildReveal(gradeCell(g), mulberry32(1)),
            verdict: v,
            canAgain: false,
            busy: false,
          },
          undefined,
          undefined,
          '/',
          (h) => (out = h),
        ),
      ).toBeNull();
      // ⚠️ ON VISE L'ATTRIBUT, PAS LE MOT : « omened » apparaît aussi dans un commentaire
      // du template, et une première rédaction passait au vert pour cette seule raison.
      expect(out, `présage ${g}`).toContain('class="ivk omened"');
      expect(out, `couleur du présage ${g}`).toContain(`--omen: ${GRADE_COLOR[g]}`);
      // …et son INTENSITÉ : c'est elle qui distingue un A d'un S, la couleur seule se
      // fondrait dans un sanctuaire déjà violet et doré.
      expect(out, `force du présage ${g}`).toContain(`--omen-k: ${OMEN_STRENGTH[g]}`);
    }
    // …et RIEN sur un B : c'est la ligne de base, et c'est elle qui fait le signal.
    let sansPresage = '';
    expect(
      await mountIt(
        GachaReveal,
        {
          plan: buildReveal(gradeCell('B'), mulberry32(1)),
          verdict: v,
          canAgain: false,
          busy: false,
        },
        undefined,
        undefined,
        '/',
        (h) => (sansPresage = h),
      ),
    ).toBeNull();
    expect(sansPresage).not.toContain('class="ivk omened"');
    expect(sansPresage).not.toContain('--omen:');

    // …et le tirage DEMANDÉ dont le plan n'est pas encore revenu (v0.1101) : l'écran s'ouvre
    // sur un cercle qui tourne à vide le temps de l'aller-retour réseau. ⚠️ C'est la branche
    // du `watch` où `startCharge` N'EST PAS appelée — celle qui casserait en silence.
    for (const pending of [1, 10]) {
      expect(
        await mountIt(GachaReveal, {
          plan: null,
          pending,
          verdict: null,
          canAgain: false,
          busy: false,
        }),
      ).toBeNull();
    }
  }, 30_000);
  it('🧱⚔️ SiegeStage bascule dans la cour de côté quand la brèche s’ouvre', async () => {
    const { default: SiegeStage } = await import('@/components/SiegeStage.vue');
    const { resolveRaid, rollRaid } = await import('@/lib/raid');
    const { buildSiegeStage } = await import('@/lib/siegeStage');
    // Une enceinte à moitié : la brèche s'ouvre et des intrus entrent dans la cour.
    const defs = [
      { typeId: 'wall' as const, level: 10 },
      { typeId: 'turret' as const, level: 10 },
    ];
    let report = null as ReturnType<typeof resolveRaid> | null;
    for (let s2 = 1; s2 <= 40 && !report; s2++) {
      const r = resolveRaid(
        { defenses: defs, playerLevel: 28, hero: null, guard: [] },
        rollRaid(s2 * 7919, 28, 0, 0),
        false,
      );
      if (buildSiegeStage(r, 8).beats.some((b) => b.kind === 'enter')) report = r;
    }
    expect(report).not.toBeNull();
    // ⚠️ prefers-reduced-motion : le rejeu saute à l'état FINAL, donc à la cour — c'est le
    // seul moyen de monter la scène de côté sans rejouer des dizaines de secondes.
    const mm = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: true, media: q })) as typeof window.matchMedia;
    let out = '';
    try {
      expect(
        await mountIt(
          SiegeStage,
          { report: report!, turretLevel: 10 },
          undefined,
          undefined,
          '/',
          (h) => (out = h),
        ),
      ).toBeNull();
    } finally {
      window.matchMedia = mm;
    }
    // ⚠️ SANS CETTE LECTURE LE TEST SERAIT CREUX : on compte les intrus DANS la cour.
    const entres = new Set(
      buildSiegeStage(report!, 8)
        .beats.filter((b) => b.kind === 'enter')
        .flatMap((b) => b.attackers),
    );
    expect(out).toContain('yard-wrap');
    expect([...out.matchAll(/class="foe[^"]*"/g)]).toHaveLength(entres.size);
    // Les intrus montrent l'illustration de leur espèce, plus l'emoji (v1.49.9).
    expect(out).toContain('src="/monsters/g_');
    // ⚔️ Le HUD dit l'avancement : ennemis restants sur l'effectif de départ (état final).
    const st = buildSiegeStage(report!, 8);
    const morts = new Set(st.beats.flatMap((b) => b.kills));
    expect(out).toContain(
      `${st.bodies.length - morts.size} ennemis restants sur ${st.bodies.length}`,
    );
  }, 30_000);

  // 🐞 Signalé : « l'animation montre un combat arrêté alors qu'il restait beaucoup
  // d'ennemis debout ». Le moteur les avait tous tués : avec l'illustration, un mort restait
  // la même image debout, juste grisée. Il se couche désormais et porte un 💀.
  it('💀 SiegeStage : un assaillant mort se couche et porte un crâne', async () => {
    const { default: SiegeStage } = await import('@/components/SiegeStage.vue');
    const { resolveRaid, rollRaid } = await import('@/lib/raid');
    const { buildSiegeStage } = await import('@/lib/siegeStage');
    const { speciesArt } = await import('@/data/monsterArt');
    // Une enceinte pleine : l'armée meurt dehors, sans brèche (le cas signalé).
    const defs = [
      { typeId: 'wall' as const, level: 36 },
      { typeId: 'turret' as const, level: 36 },
    ];
    let report = null as ReturnType<typeof resolveRaid> | null;
    for (let s2 = 1; s2 <= 40 && !report; s2++) {
      const r = resolveRaid(
        { defenses: defs, playerLevel: 36, hero: null, guard: [] },
        rollRaid(s2 * 7919, 36, 0, 0),
        false,
      );
      if (r.held && !r.breached) report = r;
    }
    expect(report).not.toBeNull();
    const mm = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: true, media: q })) as typeof window.matchMedia;
    let out = '';
    try {
      expect(
        await mountIt(
          SiegeStage,
          { report: report!, turretLevel: 36 },
          undefined,
          undefined,
          '/',
          (h) => (out = h),
        ),
      ).toBeNull();
    } finally {
      window.matchMedia = mm;
    }
    const st = buildSiegeStage(report!, 36);
    const morts = new Set(st.beats.flatMap((b) => b.kills));
    const illustres = [...morts].filter((i) => speciesArt(st.bodies[i]!.name)).length;
    expect(illustres).toBeGreaterThan(0);
    expect([...out.matchAll(/class="s-foe-skull"/g)]).toHaveLength(illustres);
    expect([...out.matchAll(/rotate\(80\)/g)]).toHaveLength(illustres);
  }, 30_000);

  it('⚔️ WarbandStage peint la colonne corps par corps, avec ses illustrations', async () => {
    const { default: WarbandStage } = await import('@/components/WarbandStage.vue');
    const { buildWarbandStage } = await import('@/lib/warbandStage');
    const step = (pv: number, bossPv: number) => ({
      dealt: 10,
      taken: 5,
      crit: false,
      groupTurns: 1,
      bossTurns: 1,
      pv,
      bossPv,
    });
    const stage = buildWarbandStage(
      {
        maxPv: 500,
        armyPv: 900,
        groups: [
          { species: 'Loup famélique', emoji: '🐺', count: 18 },
          { species: 'Arachné des bois', emoji: '🕷️', count: 9, ranged: true },
          { species: 'Scorpion géant', emoji: '🦂', count: 1, champion: true },
        ],
        steps: [step(400, 500), step(300, 0)],
      },
      true,
      2,
      5,
    );
    let out = '';
    const props = {
      stage,
      faction: 'betes',
      hero: null,
      cast: [{ kind: 'champion' as const, name: 'Léa', emoji: '⚔️', championId: null }],
    };
    expect(
      await mountIt(WarbandStage, props, undefined, undefined, '/', (h) => (out = h)),
    ).toBeNull();
    // ⚠️ Sans cette lecture le test serait creux : on compte les corps, champion compris.
    expect([...out.matchAll(/class="body[ "]/g)]).toHaveLength(stage.bodies.length);
    expect(out).toContain('/monsters/g_loup.webp');
    expect(out).toContain('28 en marche');
  }, 30_000);

  it('🕳️ RiftStage peint les corps, le gardien et la barre du groupe', async () => {
    const { default: RiftStage } = await import('@/components/RiftStage.vue');
    const { buildRiftStage } = await import('@/lib/riftStage');
    const stage = buildRiftStage(
      {
        level: 26,
        faction: 'bandits',
        population: 6,
        killed: 6,
        cleared: true,
        maxPv: 900,
        pvTrail: [800, 700, 640, 560, 480, 400, 320],
      },
      7,
    );
    let out = '';
    const props = {
      stage,
      level: 26,
      hero: null,
      cast: [{ kind: 'champion' as const, name: 'Léa', emoji: '⚔️', championId: null }],
    };
    expect(await mountIt(RiftStage, props, undefined, undefined, '/', (h) => (out = h))).toBeNull();
    // ⚠️ SANS CETTE LECTURE LE TEST SERAIT CREUX : un plateau qui ne rendrait RIEN se
    // monterait tout aussi bien. On compte les corps, gardien compris.
    expect([...out.matchAll(/class="foe[^"]*"/g)]).toHaveLength(stage.foes.length);
    expect(out).toContain('Faille niv 26');
    expect(out).toContain('lbar ours');
    expect(out).toContain('Ton groupe');
    // 🌀 Deux portails (l'entrée et la porte du gardien), à la couleur du RANG de la faille.
    const { characterRank } = await import('@/lib/characterRank');
    const rk = characterRank(26).color.toLowerCase();
    expect([...out.matchAll(/class="portal/g)]).toHaveLength(2);
    expect(out.toLowerCase()).toContain(`--pc: ${rk}`);

    // …et un rapport d'AVANT (sans sillage) : la scène tient, sans barre inventée.
    const vieux = buildRiftStage(
      {
        level: 12,
        faction: 'betes',
        population: 3,
        killed: 1,
        cleared: false,
        maxPv: 0,
        pvTrail: [],
      },
      3,
    );
    let out2 = '';
    expect(
      await mountIt(
        RiftStage,
        { ...props, stage: vieux, level: 12 },
        undefined,
        undefined,
        '/',
        (h) => (out2 = h),
      ),
    ).toBeNull();
    expect(out2).not.toContain('pvbar');
  }, 30_000);

  it('📜 le rapport compact : rejeu QUE sur une incursion, une ligne une fois encaissé', async () => {
    const { default: MissionReportCard } = await import('@/components/MissionReportCard.vue');
    const { messageCard } = await import('@/lib/missionCard');
    const base = {
      hero: true,
      faction: 'bandits' as const,
      escort: ['a1'],
      win: true,
      foes: 4,
      slain: 4,
      kills: {},
      heroKills: 0,
      xp: { a1: 9 },
      hurt: [],
      advGear: [],
      journal: [],
    };
    const msg = (party: typeof base & { rift?: unknown }) =>
      messageCard(
        {
          id: 'm1',
          poiType: party.rift ? 'rift' : 'camp',
          level: 26,
          win: true,
          text: 'récit',
          gold: 120,
          energy: 0,
          key: 0,
          party: party as never,
          resolvedAt: Date.now() - 3_600_000,
          read: true,
        },
        ROW.adventurers,
      );
    const render = async (card: unknown, state: string, folded = false) => {
      let html = '';
      expect(
        await mountIt(
          MissionReportCard,
          { card, state, now: Date.now(), folded },
          undefined,
          undefined,
          '/',
          (h) => (html = h),
        ),
      ).toBeNull();
      return html;
    };
    // ❓ Toucher une ressource dit ce que c'est (demandé), dans une bulle.
    let tip = '';
    expect(
      await mountIt(
        MissionReportCard,
        { card: msg(base), state: 'claim', now: Date.now() },
        undefined,
        undefined,
        '/',
        (h) => (tip = h),
        (host) => host.querySelector<HTMLElement>('.hp')?.click(),
      ),
    ).toBeNull();
    expect(tip).toContain('🪙 Or');
    expect(tip).toContain('Construire et améliorer les bâtiments');
    // 🎒 Replié (la boîte 📬) : l'icône d'un consommable se touche aussi (demandé), la bulle
    // dit ce qu'il fait, et le rapport RESTE replié.
    const { SUPPLIES } = await import('@/lib/supplies');
    const supplyCard = messageCard(
      {
        id: 'm2',
        poiType: 'fallen',
        level: 26,
        win: true,
        text: 'fouille',
        gold: 0,
        energy: 0,
        key: 0,
        supplies: { rations: 1 },
        resolvedAt: Date.now() - 3_600_000,
        read: true,
      } as never,
      ROW.adventurers,
    );
    let foldedTip = '';
    expect(
      await mountIt(
        MissionReportCard,
        { card: supplyCard, state: 'done', now: Date.now(), folded: true },
        undefined,
        undefined,
        '/',
        (h) => (foldedTip = h),
        (host) => host.querySelector<HTMLElement>('.mrc.folded .hp')?.click(),
      ),
    ).toBeNull();
    expect(foldedTip).toContain('mrc folded');
    expect(foldedTip).toContain('hp-tip hp-pop');
    expect(foldedTip).toContain(SUPPLIES.rations.name);
    expect(foldedTip).toContain(SUPPLIES.rations.what);
    // 🎒 OUVERT aussi (re-signalé : « toujours pas de bulle dans les butins des rapports ») :
    // la bulle FLOTTE — ancrée dans la ligne, sans parent positionné, la fenêtre la rognait.
    let openTip = '';
    expect(
      await mountIt(
        MissionReportCard,
        { card: supplyCard, state: 'claim', now: Date.now() },
        undefined,
        undefined,
        '/',
        (h) => (openTip = h),
        (host) => host.querySelector<HTMLElement>('.gains .hp')?.click(),
      ),
    ).toBeNull();
    expect(openTip).toContain('class="gains"');
    expect(openTip).toContain('hp-tip hp-pop');
    // ⚠️ Le harnais ne résout pas `q-menu` (son contenu est toujours dans le HTML) : ce qui
    // distingue vraiment, c'est l'ABSENCE de bulle ancrée dans la ligne (classe seule).
    expect(openTip).not.toMatch(/class="hp-tip"/);
    expect(openTip).toContain(SUPPLIES.rations.name);
    expect(openTip).toContain(SUPPLIES.rations.what);
    // Un CAMP : pas de rejeu, le verbe d'un camp, le bouton d'encaissement.
    const camp = await render(msg(base), 'claim');
    expect(camp).not.toContain('class="replay"');
    expect(camp).toContain('camp pris');
    expect(camp).toContain('class="take"');
    // 🧭 Un blessé sorti d'un point fixe : le rapport dit d'où il venait et où le renvoyer.
    const back = await render(
      msg({
        ...base,
        hero: false,
        hurt: ['a1'],
        from: { a1: { id: 'ctl', label: 'Mine fortifiée' } },
      } as never),
      'claim',
    );
    expect(back).toContain('Mine fortifiée →');
    expect(back).toContain('à renvoyer vers Mine fortifiée');
    // Une INCURSION : le rejeu, et le verbe de la faille.
    const rift = { ...base, rift: { level: 26, maxPv: 800, pvTrail: [700, 600, 500, 420, 300] } };
    const faille = await render(msg(rift), 'none');
    expect(faille).toContain('class="replay"');
    expect(faille).toContain('faille refermée');
    // Encaissé : une seule ligne, sans bouton ni détails.
    const done = await render(msg(base), 'done');
    expect(done).toContain('mrc folded');
    expect(done).toContain(' done');
    expect(done).not.toContain('class="take"');
    expect(done).not.toContain('more-btn');
    // La boîte 📬 les replie TOUS : un butin à prendre garde son bouton sur la ligne.
    const box = await render(msg(base), 'claim', true);
    expect(box).toContain('mrc folded');
    expect(box).toContain('take mini');
    expect(box).not.toContain('more-btn');
  }, 30_000);

  it('🕳️ RiftReplayDialog construit sa scène au setup', async () => {
    const { default: RiftReplayDialog } = await import('@/components/RiftReplayDialog.vue');
    const party = {
      hero: true,
      faction: 'mortsvivants' as const,
      escort: ['a1'],
      win: true,
      foes: 4,
      slain: 4,
      kills: {},
      heroKills: 0,
      xp: { a1: 12 },
      hurt: [],
      advGear: [],
      journal: [],
      rift: { level: 30, maxPv: 700, pvTrail: [640, 580, 520, 470, 400] },
    };
    expect(
      await mountIt(
        RiftReplayDialog,
        { replay: party, roster: ROW.adventurers, heroProfile: 'polyvalent', heroEquipped: {} },
        ROW,
      ),
    ).toBeNull();
  }, 30_000);

  it('🗡️ GuildPanel se SÉPARE en deux feuilles : champions / équipements (v0.991)', async () => {
    const { default: GuildPanel } = await import('@/components/GuildPanel.vue');
    let champ = '';
    let gear = '';
    expect(
      await mountIt(GuildPanel, { open: true }, ROW, undefined, '/', (h) => (champ = h)),
    ).toBeNull();
    expect(
      await mountIt(
        GuildPanel,
        { open: true, section: 'gear' },
        ROW,
        undefined,
        '/',
        (h) => (gear = h),
      ),
    ).toBeNull();
    // Le stock a sa tuile : il n'est plus un onglet des champions…
    expect(champ).toContain('Mes champions');
    expect(champ).not.toContain('🗡️ Stock');
    // …et la feuille d'équipement ne montre que lui, sans les onglets du vivier.
    expect(gear).toContain('Équipements');
    expect(gear).not.toContain('Collection');
    expect(gear).not.toContain('Mes champions');
    // ✨ UN SEUL BOUTON (v1.117) : il vit dans les Équipements, plus dans le vivier, et les
    // deux anciens libellés ont disparu.
    expect(champ).not.toContain('Équiper et fusionner');
    for (const h of [champ, gear]) {
      expect(h).not.toContain('Confier au mieux');
      expect(h).not.toContain('Tout fusionner');
    }
  }, 30_000);

  it('GuildPanel s’ouvre aussi sur un vivier VIDE', async () => {
    const { default: GuildPanel } = await import('@/components/GuildPanel.vue');
    const vide = { ...ROW, adventurers: [] };
    expect(await mountIt(GuildPanel, { open: true }, vide)).toBeNull();
  }, 30_000);

  it('🎰 SummonPanel : l’invocation vit dans SA feuille (v0.989), avec ses deux tuiles', async () => {
    // Séparée de « Mes champions » (demandé) : le vivier d'un côté, le tirage de l'autre.
    const { default: SummonPanel } = await import('@/components/SummonPanel.vue');
    const riche = { ...ROW, adventurers: [], mana: 5_000 };
    let out = '';
    expect(
      await mountIt(SummonPanel, { open: true }, riche, undefined, '/', (h) => (out = h)),
    ).toBeNull();
    expect(out).toContain('×1');
    expect(out).toContain('×10');
    // Sans mana : la feuille se monte, et chaque tuile DIT ce qui manque.
    let pauvre = '';
    expect(
      await mountIt(
        SummonPanel,
        { open: true },
        { ...riche, mana: 0 },
        undefined,
        '/',
        (h) => (pauvre = h),
      ),
    ).toBeNull();
    expect(pauvre).toContain('il manque');
  }, 30_000);

  it('GuildPanel : une pièce en stock ATTEND un porteur (case en appel)', async () => {
    // ⚠️ IL FAUT DES DONNÉES : avec un stock VIDE, `pendingAdvGear` rend une carte vide et
    // le chemin « case en appel » du portrait n'est jamais exécuté — il resterait invisible.
    // Ici une épée de guerrier libre face à Léa (guerrier, classe commune) : elle attend.
    const { default: GuildPanel } = await import('@/components/GuildPanel.vue');
    // ⚠️ PASSÉ PAR LA NORMALISATION DU CHARGEMENT, comme en jeu : la pièce d'avant la lettre
    // y devient un B nommé sur son modèle. Sans ça la tuile rendait un état que le jeu ne
    // produit jamais (et plantait sur la lettre absente).
    const { normalizeAdvGearState } = await import('@/lib/advGear');
    const avecStock = {
      ...ROW,
      adv_gear: normalizeAdvGearState({
        forges: [],
        stock: [
          {
            id: 'w1',
            lineage: 'guerrier',
            slot: 'weapon',
            name: 'Épée',
            emoji: '🗡️',
            rarity: 'commun',
            roll: 0.5,
            level: 3,
            effect: { type: 'damage_pct', value: 10 },
          },
          // Une armure PORTÉE par Léa : le stock s'ouvre sur « Portées » (demandé le
          // 2026-09-27), c'est elle que la feuille montre d'emblée.
          {
            id: 'r1',
            lineage: 'guerrier',
            slot: 'armor',
            name: 'Cotte',
            emoji: '🛡️',
            rarity: 'commun',
            roll: 0.5,
            level: 3,
            effect: { type: 'max_pv_pct', value: 10 },
          },
        ],
      }),
      adventurers: [{ ...ROW.adventurers[0]!, gear: { armor: 'r1' } }],
    };
    expect(await mountIt(GuildPanel, { open: true }, avecStock)).toBeNull();
    // Et la feuille d'équipement, qui rend les tuiles de pièces, rangées par lettre avec
    // les séparateurs du vivier (une pièce d'avant la lettre se relit en B).
    let stockHtml = '';
    expect(
      await mountIt(
        GuildPanel,
        { open: true, section: 'gear' },
        avecStock,
        undefined,
        '/',
        (h) => (stockHtml = h),
      ),
    ).toBeNull();
    // Ouvert sur « Portées » : l'armure de Léa est là, l'épée libre non.
    const [epee, cotte] = ['w1', 'r1'].map(
      (id) => avecStock.adv_gear.stock.find((g) => g.id === id)!,
    );
    expect(stockHtml).toMatch(/class="af-chip tone-busy on"/);
    expect(stockHtml).toContain(cotte!.name);
    expect(stockHtml).not.toContain(`>${epee!.name}<`);
    // Et le filtre des pièces à ★5, vide ici (niveau 3).
    expect(stockHtml).toMatch(/⬆️ Ascension <span[^>]*>0</);
    // Le séparateur dit le NOM de la rareté (B s'affiche SILVER), jamais le code brut.
    const { GRADE_LABEL: GL } = await import('@/data/champions');
    expect(stockHtml).toMatch(new RegExp(`class="adv-rname[^"]*">Rareté ${GL.B}<`));
    // 📊 v0.1129 : la tuile porte le rang de la pièce et son avancement vers l'étoile
    // suivante (niveau 3 d'une Bronze = début de ★2, donc 0 %).
    expect(stockHtml).toContain('role="progressbar"');
    expect(stockHtml).toMatch(/class="gsb-pct[^"]*">0 %</);
    // ✨ v1.117 : l’épée libre attend Léa, donc le bouton unique s’allume et le DIT.
    expect(stockHtml).toMatch(/class="ga-title">Équiper et fusionner</);
    expect(stockHtml).toContain('1 emplacement à armer');
  }, 30_000);

  it('VillagePlots se monte, Équipementier ouvert sur un aventurier', async () => {
    // ⚠️ La feuille de l'Équipementier calcule le plan de forge (`planOutfitBatch`) et le
    // coût de chaque ligne DÈS l'ouverture : c'est du travail fait au setup, donc
    // exactement ce que cette porte existe pour éprouver.
    const { default: VillagePlots } = await import('@/components/VillagePlots.vue');
    const avecForge = {
      ...ROW,
      gold: 50_000,
      buildings: [...ROW.buildings, { typeId: 'outfitter', level: 5, slot: 1, collectedAt: 0 }],
      inventory: [
        {
          id: 'i1',
          slot: 'weapon',
          name: 'Lame',
          emoji: '🗡️',
          rarity: 'rare',
          roll: 0.5,
          level: 20,
          effect: { type: 'damage_pct', value: 10 },
        },
      ],
    };
    const props = { heroLevel: 30, now: Date.now(), slot: 1 };
    expect(await mountIt(VillagePlots, props, avecForge)).toBeNull();
  }, 30_000);

  it('🏰 BasePage se monte — enceinte, cour et rapport du dernier assaut', async () => {
    // ⚠️ AJOUTÉE APRÈS AVOIR FAILLI LIVRER UNE ZONE MORTE TEMPORELLE ICI : en dérivant le
    // nombre de places de services de `YARD_SERVICES`, `SVC_POS` s'est retrouvé à lire une
    // `const` déclarée PLUS BAS. Le typecheck, le lint et le build ne voient rien, et le
    // smoke s'arrête au login — c'est exactement le défaut que cette porte existe pour
    // attraper (v0.910), sur le fichier qui dessine toute la base.
    //
    // ⚠️ IL FAUT UNE BASE NON VIDE : un `base` null ne rend que l'état « construis ton
    // enceinte », donc ni la cour, ni les tuiles, ni la feuille d'une structure — le test
    // serait CREUX. On pose donc des défenses, un champ de bataille (le décor) et le
    // rapport du dernier assaut AVEC son butin, qui est le chemin neuf du chantier.
    const { default: BasePage } = await import('@/pages/BasePage.vue');
    const now = Date.now();
    const avecBase = {
      ...ROW,
      gold: 500_000,
      scrap: 900,
      buildings: [
        ...ROW.buildings,
        { typeId: 'outpost', level: 4, slot: 1, collectedAt: 0 },
        { typeId: 'energy_font', level: 3, slot: 2, collectedAt: 0 },
        { typeId: 'barracks', level: 12, slot: 3, collectedAt: 0 },
      ],
      base: {
        seed: 7,
        // 🛡️ Un milicien à la base, le suivant en cours : la Caserne montre son compte à rebours.
        militia: { home: 1, producedAt: now - 600_000, seq: 1 },
        defenses: [
          { typeId: 'wall', level: 6 },
          { typeId: 'turret', level: 5, damaged: true },
          { typeId: 'watchtower', level: 3 },
          { typeId: 'kennel', level: 4 },
          { typeId: 'infirmary', level: 2 },
        ],
        raid: null,
        nextRaidAt: now + 3_600_000,
        field: {
          corpses: [{ id: 'c1', emoji: '🗡️', name: 'Brigand', level: 6, x: 30, y: 40 }],
          expiresAt: now + 3_600_000,
        },
        freeze: null,
        lastReport: {
          raidId: 'r1',
          faction: 'bandits',
          level: 6,
          groups: [],
          held: true,
          defeated: 2,
          total: 2,
          finalPv: 100,
          maxPv: 200,
          heroHome: true,
          log: [],
          breached: false,
          resolvedAt: now - 60_000,
        },
        lastLoot: { corpses: 12, gold: 840, keys: 1, summonStones: 3, items: 2 },
      },
    };
    let out = '';
    expect(
      await mountIt(BasePage, { inTab: true }, avecBase, undefined, '/', (h) => (out = h)),
    ).toBeNull();
    // ⚠️ ON LIT LE HTML : sans ça un fixture périmé ferait rendre l'état vide et le test
    // deviendrait creux — le piège déjà rencontré sur GuildPanel.
    expect(out, 'la cour doit être dessinée').toContain('yard');
    // ⏫ Le bouton « Tout améliorer » est posé sur l'enceinte (niveau du joueur connu).
    expect(out, 'tout améliorer').toContain('data-test="up-all"');
    expect(out, 'le champ de bataille est du décor, mais il se dessine').toContain('corpse');
    // 🛕 Le Panthéon bâti trône au CENTRE (v0.1006) et s'y dessine PLUS GRAND que les
    // ateliers (v0.1107). ⚠️ On lit les carrés dessinés et on raisonne sur leur GÉOMÉTRIE,
    // jamais sur une coordonnée écrite à la main : la version d'avant épinglait `x="90"`
    // — le centre moins la cible tactile d'alors — et tombait au moindre réglage de
    // taille sans rien protéger de plus.
    const pads = [...out.matchAll(/<rect[^>]*class="yard-pad"[^>]*>/g)].map((m) => {
      const n = (a: string) => Number(m[0].match(new RegExp(a + '="([-0-9.]+)"'))?.[1] ?? NaN);
      const w = n('width');
      return { cx: n('x') + w / 2, cy: n('y') + n('height') / 2, w };
    });
    expect(pads.length, 'la cour dessine ses tuiles').toBeGreaterThan(1);
    const centre = pads.find((t) => Math.abs(t.cx - 100) < 0.5 && Math.abs(t.cy - 100) < 0.5);
    expect(centre, 'une tuile trône au centre de la cour').toBeTruthy();
    const autres = pads.filter((t) => t !== centre);
    expect(
      Math.min(...autres.map((t) => centre!.w / t.w)),
      'et elle est nettement plus grande que les ateliers',
    ).toBeGreaterThan(1.5);
    // Rien ne doit plus occuper la place sous le centre : l'Infirmerie l'a quittée pour
    // l'emplacement libéré par le Panthéon.
    expect(
      pads.some((t) => Math.abs(t.cx - 100) < 0.5 && Math.abs(t.cy - 116) < 0.5),
      'plus rien sous le centre',
    ).toBe(false);
    // ⏳ La Caserne affiche le temps avant le prochain milicien (demandé : « je ne vois pas le
    // temps restant avant le nouveau milicien sur le bâtiment »). v1.247.0 : une PASTILLE
    // (fond + contour) porte « 🛡️ 2 h 06 », plus un texte nu.
    expect(out, 'la Caserne montre son compte à rebours').toMatch(
      /class="yard-timer"[^>]*>\s*<rect[^>]*>(?:<\/rect>)?\s*<text[^>]*>🛡️ \d+ h/,
    );
    // ⚠️ CE QUE CE TEST NE COUVRE PAS : l'affichage du BUTIN. Il vit dans l'écran de fin du
    // rejeu et dans la feuille de la Tour de guet — deux chemins qui demandent une
    // interaction (ouvrir une structure) ou un rejeu animé. Ce qui le garde, c'est
    // `battleLootPills` (lib, testée) plus la mutation « le butin n'est plus rendu à
    // l'appelant », qui fait rougir `raid.test`.
  }, 30_000);

  it('📖 ChampionCollection se monte et compte par lettre', async () => {
    const { default: C } = await import('@/components/ChampionCollection.vue');
    const { CHAMPIONS, GRADE_LABEL } = await import('@/data/champions');
    const { championGroups } = await import('@/lib/codex');
    const advs = ROW.adventurers;
    let out = '';
    expect(await mountIt(C, { advs }, undefined, undefined, '/', (h) => (out = h))).toBeNull();
    // Un en-tête par lettre, et le compteur de chacun rendu à l'écran.
    expect(championGroups(advs).some((g) => g.owned > 0)).toBe(true);
    for (const g of championGroups(advs)) {
      expect(out).toContain(`>Rareté ${GRADE_LABEL[g.grade]}<`);
      expect(out).toContain(g.owned + '/' + g.total);
    }
    expect(out.match(/class="cc-tile/g)?.length).toBe(CHAMPIONS.length);
  }, 30_000);

  it('CountUp se monte et affiche la valeur formatée', async () => {
    const { default: C } = await import('@/components/CountUp.vue');
    let out = '';
    const err = await mountIt(
      C,
      { value: 1234, format: (n: number) => 'P' + Math.round(n) },
      undefined,
      undefined,
      '/',
      (h) => (out = h),
    );
    expect(err).toBeNull();
    expect(out).toContain('P1234');
  }, 30_000);

  it('AdventurerPortrait se monte, avec et sans teinte d’état', async () => {
    const { default: P } = await import('@/components/AdventurerPortrait.vue');
    const base = {
      adv: ROW.adventurers[0],
      look: { shape: 'polyvalent' as const, gear: {} },
      familiar: null,
      power: 42,
      gear: [],
    };
    expect(await mountIt(P, base)).toBeNull();
    expect(await mountIt(P, { ...base, tone: 'busy', state: '🐫 en route · 2 h' })).toBeNull();
    // 🪬 Les compétences en miniature : emoji + niveau, et les emplacements libres.
    if (base.adv.championId) {
      let mini = '';
      await mountIt(
        P,
        { ...base, adv: { ...base.adv, skills: [{ id: 'speed', level: 3 }] } },
        undefined,
        undefined,
        '/',
        (h) => (mini = h),
      );
      expect(mini).toContain('Vitesse · niveau 3');
      expect(mini).toContain('Emplacement libre');
    }
    // ⬆️ Une pièce PRÊTE a son bouton d'ascension sur le portrait (demandé : on ne pouvait
    // monter les pièces que depuis le stock) ; une pièce non listée n'en a pas.
    const piece = { id: 'g1', name: 'Épée courte' };
    const cell = { slot: 'weapon', emoji: '🗡️', name: 'Arme', filled: true, piece };
    let out = '';
    await mountIt(
      P,
      { ...base, gear: [cell], ascendGear: ['g1'] },
      undefined,
      undefined,
      '/',
      (h) => (out = h),
    );
    expect(out).toContain('Ascension : Épée courte');
    await mountIt(
      P,
      { ...base, gear: [cell], ascendGear: [] },
      undefined,
      undefined,
      '/',
      (h) => (out = h),
    );
    expect(out).not.toContain('Ascension : Épée courte');
  }, 30_000);
  // ⚠️ AventurePage N'EST PAS ICI, et c'est une décision mesurée. Monté dans ce harnais,
  // l'écran rend son formulaire de CRÉATION DE PSEUDO : le store `character` recharge sa
  // ligne au montage et écrase celle qu'on lui pose, donc `char.row` est null. Le test
  // passait au VERT en n'ayant rendu ni la carte des mondes, ni les onglets, ni rien de ce
  // qu'on voulait éprouver — vérifié en lisant le HTML produit, et confirmé par une mutation
  // qui cassait `nextDungeonItem` sans faire rougir quoi que ce soit. Un test creux donne la
  // confiance sans la couvrir. L'y remettre suppose de pouvoir empêcher ce rechargement.

  it('l’Agenda se monte, avec des frappes de boss entre amis', async () => {
    // ⚠️ CE QUE CE TEST COUVRE, ET CE QU'IL NE COUVRE PAS. Il éprouve le SETUP de l'écran
    // (les stores instanciés, les imports résolus) — pas le rendu des entrées : `loading`
    // vaut `true` au montage, donc le `computed` qui les bâtit n'est jamais évalué.
    // MESURÉ : une erreur glissée dans la boucle des boss laisse ce test au VERT. C'est
    // pourquoi la règle vit dans `bossAgendaEntries` (lib) et y est testée pour de bon.
    // On amorce quand même l'auth et des frappes : c'est l'état réaliste, et `myHits`
    // filtre sur l'id de l'auth.
    const { default: AgendaPage } = await import('@/pages/AgendaPage.vue');
    const seed = async () => {
      const { useAuthStore } = await import('@/stores/auth');
      const { useFriendBossStore } = await import('@/stores/friendBoss');
      (useAuthStore() as unknown as { user: unknown }).user = { id: 'me' };
      const fb = useFriendBossStore() as unknown as {
        bosses: unknown[];
        members: unknown[];
        hits: unknown[];
        loaded: boolean;
      };
      const now = Date.now();
      fb.bosses = [
        makeBoss({ ownerId: 'me', tier: null, createdAt: now, startAt: now, hpTotal: 120_000 }),
      ];
      fb.members = [
        {
          bossId: 'b1',
          userId: 'me',
          pseudo: 'Last',
          status: 'accepted',
          units: 50,
          claimed: false,
        },
      ];
      // Deux frappes le MÊME jour : c'est le regroupement par jour qu'on éprouve.
      fb.hits = [
        { id: 'h1', bossId: 'b1', userId: 'me', units: 20, createdAt: now },
        { id: 'h2', bossId: 'b1', userId: 'me', units: 30, createdAt: now },
      ];
      fb.loaded = true; // sinon le montage lance un fetch Supabase inutile
    };
    expect(await mountIt(AgendaPage, {}, undefined, seed)).toBeNull();
  }, 30_000);

  // 🎟️ v0.992 : les tuiles de tirage lisent `pullPayment` (la règle du store). ⚠️ Avec des
  // TICKETS en poche, sinon la branche « payé en tickets » n'est jamais rendue.
  it('SummonPanel annonce le prix en tickets quand on en a', async () => {
    const { default: SummonPanel } = await import('@/components/SummonPanel.vue');
    const row = {
      ...ROW,
      mana: 50,
      gacha_tickets: 3,
      gacha: { sinceTop: 0, sinceFloor: 0, pulls: 0, v: 2 },
    };
    let out = '';
    expect(
      await mountIt(SummonPanel, { open: true }, row, undefined, '/', (h) => (out = h)),
    ).toBeNull();
    expect(out).toContain('1 🎟️');
    expect(out).toContain('🎟️ 3');
  }, 30_000);

  // 🐉 v0.1006 : le rejeu de combat affiche l'illustration d'un ennemi connu, et l'emoji
  // pour tout autre (Labyrinthe, arène…). ⚠️ On LIT le HTML : un composant qui rendrait
  // l'emoji partout se monterait tout aussi bien.
  it("CombatStage rend l'illustration d'un ennemi connu, l'emoji sinon", async () => {
    const { default: CombatStage } = await import('@/components/CombatStage.vue');
    const base = {
      playerName: 'Héros',
      playerMaxPv: 100,
      playerProfile: 'polyvalent' as const,
      playerEquipped: {},
    };
    let out = '';
    const connu = { ...base, fights: [{ name: 'Dragon', emoji: '🐉', maxPv: 50, log: [] }] };
    expect(
      await mountIt(CombatStage, connu, undefined, undefined, '/', (h) => (out = h)),
    ).toBeNull();
    expect(out).toContain('/monsters/dragon.webp');
    const inconnu = {
      ...base,
      fights: [{ name: 'Créature sans illustration', emoji: '🐀', maxPv: 50, log: [] }],
    };
    expect(
      await mountIt(CombatStage, inconnu, undefined, undefined, '/', (h) => (out = h)),
    ).toBeNull();
    expect(out).not.toContain('/monsters/');
    expect(out).toContain('🐀');
  }, 30_000);
});

// ⚠️ PREMIER ÉCRAN SPORT DANS CETTE PORTE. Elle ne couvrait que du jeu (Guilde, invocation,
// faille, combat) — or le mur de records vit dans une page qu'AUCUNE porte ne regarde : le
// smoke s'arrête à l'écran de connexion, et `personalRecords` peut être parfaite pendant que
// la page ne l'appelle pas. On éprouve donc le CÂBLAGE, pas la formule.
describe('TrophiesPage — le mur de records', () => {
  /** Amorce le cache PARTAGÉ des bilans : `sportEntries` et les records en dérivent tous deux. */
  async function seedLogs(exercises: unknown[]) {
    const { useLogsStore } = await import('@/stores/logs');
    const s = useLogsStore();
    s.all = [
      {
        id: 'l1',
        name: 'Séance',
        performed_at: '2026-01-10T18:00:00Z',
        payload: { id: 'l1', exercises } as never,
      },
    ] as never;
    // ⚠️ Sinon `useProgress` part chercher Supabase, qui n'existe pas ici.
    s.allLoaded = true;
  }

  it('se monte et affiche le record avec la série qui l’a produit', async () => {
    const TrophiesPage = (await import('@/pages/TrophiesPage.vue')).default;
    let out = '';
    const err = await mountIt(
      TrophiesPage,
      {},
      undefined,
      () =>
        seedLogs([
          {
            id: 'ex_dc',
            name: 'Développé couché',
            muscle_primary: 'pectoraux',
            planned: {},
            performed: [{ set: 1, load_kg: 100, reps: 5, difficulty: 2 }],
          },
        ]),
      '/',
      (h) => (out = h),
    );
    expect(err).toBeNull();
    expect(out).toContain('Records de force');
    expect(out).toContain('Développé couché');
    // La SÉRIE réelle, pas seulement le 1RM estimé (116,7 kg).
    expect(out).toContain('100 kg × 5');
  }, 30_000);

  it('n’annonce aucun record de force quand rien n’a été chargé', async () => {
    const TrophiesPage = (await import('@/pages/TrophiesPage.vue')).default;
    let out = '';
    const err = await mountIt(
      TrophiesPage,
      {},
      undefined,
      () =>
        seedLogs([
          {
            id: 'ex_pompes',
            name: 'Pompes',
            planned: {},
            performed: [{ set: 1, load_kg: 0, reps: 30, difficulty: 2 }],
          },
        ]),
      '/',
      (h) => (out = h),
    );
    expect(err).toBeNull();
    expect(out).not.toContain('Records de force');
  }, 30_000);
});

describe('⬆️ AscensionReveal — la scène d’ascension se monte', () => {
  it('portrait du champion, rangs et récompense', async () => {
    const AscensionReveal = (await import('@/components/AscensionReveal.vue')).default;
    const { CHARACTER_RANKS } = await import('@/lib/characterRank');
    const { CHAMPIONS, GRADE_LABEL } = await import('@/data/champions');
    const c = CHAMPIONS[0]!;
    let out = '';
    const props = {
      from: CHARACTER_RANKS[2],
      to: CHARACTER_RANKS[3],
      name: c.name,
      championId: c.id,
      emoji: c.emoji,
      mana: 33,
    };
    expect(
      await mountIt(AscensionReveal, props, undefined, undefined, '/', (h) => (out = h)),
    ).toBeNull();
    expect(out).toContain(c.name);
    expect(out).toContain('Or noir');
    expect(out).toContain('+33');
    expect(out).toContain('<img');
  }, 30_000);

  it('une PIÈCE de champion : son illustration à la place du portrait, et la ligne de gain', async () => {
    const AscensionReveal = (await import('@/components/AscensionReveal.vue')).default;
    const { CHARACTER_RANKS } = await import('@/lib/characterRank');
    const { advGearArt, ADV_GEAR_MODELS } = await import('@/data/advGearModels');
    const model = ADV_GEAR_MODELS.find((m) => advGearArt(m.id))!;
    let out = '';
    const props = {
      from: CHARACTER_RANKS[0],
      to: CHARACTER_RANKS[1],
      name: model.name,
      emoji: '🗡️',
      mana: 0,
      gear: true,
      gearModel: model.id,
      note: '⚔️ 120 → 131 (+11) pour Orsène',
    };
    expect(
      await mountIt(AscensionReveal, props, undefined, undefined, '/', (h) => (out = h)),
    ).toBeNull();
    expect(out).toContain(advGearArt(model.id)!);
    expect(out).toContain('(+11) pour Orsène');
    expect(out).not.toContain('pierres de mana');
  }, 30_000);
});

describe('📊 barre d’étoile au retour de mission', () => {
  // ⬆️ 2026-09-28 : l'ascension se propose dans l'animation (place forte comprise).
  it('AscendOfferButton : rang visé et prix, raison d’un refus, ascension faite', async () => {
    const AscendOfferButton = (await import('@/components/AscendOfferButton.vue')).default;
    const offer = { next: 1, cost: { gold: 1200, seals: 1 }, have: 1, block: null, why: null };
    const html = async (props: Record<string, unknown>) => {
      let out = '';
      const base = { offer, done: false, err: null, busy: false };
      expect(
        await mountIt(AscendOfferButton, { ...base, ...props }, undefined, undefined, '/', (h) => {
          out = h;
        }),
      ).toBeNull();
      return out;
    };
    const ok = await html({});
    expect(ok).toContain('Ascension → ⚪');
    expect(ok).toContain('Argent');
    expect(ok).toContain('🔱 1/1');
    expect(ok).not.toContain('disabled');
    const no = await html({ offer: { ...offer, block: 'gold', why: 'Il manque de l’or.' } });
    expect(no).toContain('disabled');
    expect(no).toContain('Il manque de l’or.');
    expect(no).toContain('Voir au Panthéon');
    expect(await html({ gear: true })).toContain('⚜️ 1/1');
    expect(await html({ done: true })).toContain('Ascension faite');
  });

  it('AdvXpGainOverlay propose l’ascension d’un champion arrivé à ★★★★★', async () => {
    const { useAdvXpFx } = await import('@/composables/useAdvXpFx');
    const AdvXpGainOverlay = (await import('@/components/AdvXpGainOverlay.vue')).default;
    const seg = { from: 0.4, to: 1, starUp: false, rankUp: false, star: 5 };
    const s = { ...seg, rankEmoji: '🟤', rankName: 'Bronze', rankColor: '#b87333' };
    const mm = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: true, media: q })) as typeof window.matchMedia;
    const fx = useAdvXpFx();
    fx.show([
      { id: 'pret', name: 'Orsène', xp: 50, ascendReady: true, segments: [s] },
      { id: 'a1', name: 'Léa', xp: 20, ascendReady: false, segments: [s] },
    ]);
    const row = {
      ...ROW,
      gold: 1e9,
      seals: { champion: { 1: 5 }, gear: {} },
      adventurers: [
        { id: 'pret', name: 'Orsène', seed: 3, path: ['guerrier'], level: 10, xp: advXpToNext(10) },
        // Léa est AUSSI à ★★★★★, mais n'y arrive pas par cette mission : pas de bouton.
        ...ROW.adventurers.map((x) => (x.id === 'a1' ? { ...x, level: 10 } : x)),
      ],
    };
    let out = '';
    expect(await mountIt(AdvXpGainOverlay, {}, row, undefined, '/', (h) => (out = h))).toBeNull();
    fx.dismiss();
    window.matchMedia = mm;
    // Un seul bouton : celui du champion prêt, jamais celui de Léa.
    expect(out.match(/class="aob-b"/g) ?? []).toHaveLength(1);
    expect(out).toContain('Ascension → ⚪');
    expect(out).toContain('🔱 5/4');
  });

  it('AdvXpGainOverlay se monte et part de l’avancement AVANT', async () => {
    const { advXpTracks } = await import('@/lib/adventurers');
    const { useAdvXpFx } = await import('@/composables/useAdvXpFx');
    const AdvXpGainOverlay = (await import('@/components/AdvXpGainOverlay.vue')).default;
    const a = (level: number, xp: number) => ({
      id: 'a3',
      name: 'Orsène',
      seed: 3,
      path: [],
      level,
      xp,
      championId: 'orsene',
    });
    const tracks = advXpTracks([a(2, 10)], [a(4, 30)]);
    expect(tracks).toHaveLength(1);
    let out = '';
    const fx = useAdvXpFx();
    fx.show(tracks);
    expect(await mountIt(AdvXpGainOverlay, {}, undefined, undefined, '/', (h) => (out = h))).toBe(
      null,
    );
    fx.dismiss();
    expect(out).toContain('Orsène');
    expect(out).toContain(`+${tracks[0]!.xp} XP`);
    // Avant l'animation : la barre montre l'avancement d'AVANT la mission, pas celui d'après.
    const from = tracks[0]!.segments[0]!.from;
    expect(out).toContain(`width: ${from * 100}%`);
  });

  // 🗡️ v0.1129 : les pièces qu'il porte ont LEUR barre sous la sienne, elles aussi parties
  // de leur avancement d'avant la mission.
  it('AdvXpGainOverlay : les pièces portées ont leur barre sous le champion', async () => {
    const { useAdvXpFx } = await import('@/composables/useAdvXpFx');
    const AdvXpGainOverlay = (await import('@/components/AdvXpGainOverlay.vue')).default;
    const s = (from: number, to: number) => ({
      star: 2,
      rankEmoji: '🟤',
      rankName: 'Bronze',
      rankColor: '#b87333',
      from,
      to,
      starUp: false,
      rankUp: false,
    });
    let out = '';
    const fx = useAdvXpFx();
    fx.show([
      {
        id: 'a1',
        name: 'Orsène',
        xp: 40,
        ascendReady: false,
        segments: [s(0.1, 0.4)],
        gear: [
          {
            id: 'g1',
            name: 'Épée courte',
            emoji: '🗡️',
            ascendReady: false,
            segments: [s(0.25, 0.75)],
          },
        ],
      },
    ]);
    expect(await mountIt(AdvXpGainOverlay, {}, undefined, undefined, '/', (h) => (out = h))).toBe(
      null,
    );
    fx.dismiss();
    expect(out).toContain('Épée courte');
    expect(out).toContain('width: 25%');
    // 🔨 Un langage de forge, distinct de la barre du champion (v0.1256.0).
    expect(out).toContain('ax-bar forge');
    expect(out).toContain('Ses pièces');
  });

  // ⬆️ v0.1119 : un champion « prêt pour l'ascension » au retour de mission se TOUCHE — la
  // ligne dépose son id et ferme l'overlay ; la Base ouvre alors le Panthéon sur sa fiche.
  it('AdvXpGainOverlay : toucher un champion prêt mène à son ascension', async () => {
    const { useAdvXpFx } = await import('@/composables/useAdvXpFx');
    const { useChampionFocus } = await import('@/composables/useChampionFocus');
    const AdvXpGainOverlay = (await import('@/components/AdvXpGainOverlay.vue')).default;
    const seg = { from: 0.4, to: 1, starUp: false, rankUp: false };
    const track = (id: string, ascendReady: boolean) => ({
      id,
      name: id,
      xp: 50,
      ascendReady,
      segments: [{ ...seg, star: 5, rankEmoji: '🟤', rankName: 'Bronze', rankColor: '#b87333' }],
    });
    // Mouvement réduit : l'état FINAL d'emblée, c'est lui qui rend la ligne cliquable.
    const mm = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: true, media: q })) as typeof window.matchMedia;
    const fx = useAdvXpFx();
    const focus = useChampionFocus();
    focus.take();
    fx.show([track('pret', true), track('pas-pret', false)] as never);
    const pinia = createPinia();
    setActivePinia(pinia);
    const app = createApp({ render: () => h(AdvXpGainOverlay) });
    app.use(pinia);
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:all(.*)*', component: { render: () => null } }],
    });
    await router.replace('/');
    app.use(router);
    app.config.warnHandler = () => {};
    const host = document.createElement('div');
    app.mount(host);
    await nextTick();
    const rows = host.querySelectorAll<HTMLElement>('.ax-row');
    expect(rows).toHaveLength(2);
    expect(rows[1]!.classList.contains('ready'), 'une ligne sans ascension reste inerte').toBe(
      false,
    );
    // (un toucher sur la ligne inerte remonte au fond : il FERME l'overlay, sans rien cibler)
    expect(rows[0]!.classList.contains('ready')).toBe(true);
    rows[0]!.click();
    expect(focus.pending.value).toBe('pret');
    expect(fx.current.value, 'l’overlay se ferme').toBeNull();
    app.unmount();
    window.matchMedia = mm;
    focus.take();
  });

  it('GuildPanel s’ouvre SUR la fiche du champion ciblé', async () => {
    const { default: GuildPanel } = await import('@/components/GuildPanel.vue');
    let sans = '';
    let avec = '';
    await mountIt(GuildPanel, { open: true }, ROW, undefined, '/', (h) => (sans = h));
    await mountIt(
      GuildPanel,
      { open: true, focusId: 'a1' },
      ROW,
      undefined,
      '/',
      (h) => (avec = h),
    );
    expect(sans).not.toContain('d-pow-val');
    expect(avec).toContain('d-pow-val');
  }, 30_000);
});

describe('🧩 SetPieceCmp — une pièce de set face à SA pièce du set', () => {
  it('verdict, pièce comparée et puissance du set avant → après', async () => {
    const SetPieceCmp = (await import('@/components/SetPieceCmp.vue')).default;
    const other = {
      id: 'o',
      slot: 'weapon',
      name: 'Hache · Carapace',
      emoji: '🪓',
      rarity: 'rare',
      level: 20,
      effect: { type: 'damage_pct', value: 10 },
      setId: 'voie:berserker',
    };
    let out = '';
    const cmp = { verdict: 'better', other, before: 1200, after: 1260 };
    expect(
      await mountIt(SetPieceCmp, { cmp }, undefined, undefined, '/', (h) => (out = h)),
    ).toBeNull();
    expect(out).toContain('Meilleure');
    expect(out).toContain('Hache · Carapace');
    expect(out).toContain('1200');
    expect(out).toContain('+60');
    // Hors set : rien du tout.
    let vide = '';
    expect(
      await mountIt(SetPieceCmp, { cmp: null }, undefined, undefined, '/', (h) => (vide = h)),
    ).toBeNull();
    expect(vide).not.toContain('spc');
  }, 30_000);
});

describe('🧭 Conseil de volume du Défi 360 (ComboVolumeAdvice)', () => {
  const mount = async (props: Record<string, unknown>) => {
    const { default: Advice } = await import('@/components/ComboVolumeAdvice.vue');
    let out = '';
    const err = await mountIt(Advice, props, undefined, undefined, '/', (h) => (out = h));
    return { err, out };
  };
  it('3 jours et un groupe très chargé : pastille « soutenu », phrase sur la durée, groupe nommé', async () => {
    const { err, out } = await mount({
      level: 'intermediaire',
      duration: 3,
      groups: [
        { slot: 'push', sets: 5 },
        { slot: 'pull', sets: 5 },
        { slot: 'biceps', sets: 9, essential: false },
      ],
    });
    expect(err).toBeNull();
    expect(out).toContain('data-test="volume-advice"');
    expect(out).toContain('vol-advice high');
    expect(out).toContain('Volume soutenu');
    expect(out).toContain('Sur 3 jours');
    expect(out).toContain('Les plus chargés');
    expect(out).toContain('Biceps');
  }, 30_000);
  it('volume léger : message de reprise, pas de groupe nommé', async () => {
    const { err, out } = await mount({
      level: 'intermediaire',
      duration: 7,
      groups: [{ slot: 'push', sets: 3 }],
    });
    expect(err).toBeNull();
    expect(out).toContain('Volume léger');
    expect(out).toContain('reprise');
    expect(out).not.toContain('volume-advice-hot');
  }, 30_000);
  it('aucun groupe : rien du tout', async () => {
    const { err, out } = await mount({ level: 'avance', duration: 7, groups: [] });
    expect(err).toBeNull();
    expect(out).not.toContain('volume-advice');
  }, 30_000);
});

describe('🔁 Relancer le dernier Défi 360 (ComboRepeatCard)', () => {
  const last = {
    id: 'c1',
    name: 'Défi 360',
    start_date: '2026-11-02',
    duration_days: 7,
    status: 'done',
    legs: [
      {
        slot: 'push',
        exercise_id: 'ex_pushup',
        exercise_name: 'Pompes',
        rep_weight: 1,
        target: 6,
        sets: [],
      },
      {
        slot: 'core',
        exercise_id: 'ex_plank',
        exercise_name: 'Gainage',
        rep_weight: 1,
        target: 180,
        sets: [],
      },
    ],
  };
  const mount = async (props: Record<string, unknown>, act?: (h: HTMLElement) => void) => {
    const { default: Card } = await import('@/components/ComboRepeatCard.vue');
    let out = '';
    const err = await mountIt(Card, props, undefined, undefined, '/', (h) => (out = h), act);
    return { err, out };
  };
  it('se monte : résumé en pastilles, repères de départ, bouton', async () => {
    const { err, out } = await mount({ last });
    expect(err).toBeNull();
    expect(out).toContain('Relancer comme la dernière fois');
    expect(out).toContain('2 exos');
    expect(out).toContain('2 groupes');
    expect(out).toContain('7 jours');
    expect(out).toContain('Pompes');
    expect(out).toContain('Gainage');
    expect(out).toContain("Aujourd'hui");
    expect(out).toContain('Demain');
    expect(out).toContain('type="date"');
    expect(out).toContain('Relancer tel quel');
    expect(out).not.toContain('repeat-blocked');
  }, 30_000);
  it('un choix de départ puis « Relancer » émet la date choisie', async () => {
    const got: string[] = [];
    const { err } = await mount({ last, onLaunch: (d: string) => got.push(d) }, (h) => {
      const tiles = [...h.querySelectorAll<HTMLButtonElement>('.rep-tile')];
      tiles.find((b) => b.textContent?.includes('Demain'))?.click();
      h.querySelector<HTMLButtonElement>('[data-test="repeat-go"]')?.click();
    });
    expect(err).toBeNull();
    expect(got).toHaveLength(1);
    expect(got[0]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // Le défaut est aujourd'hui : « Demain » a bien changé la date.
    const today = got[0];
    const got2: string[] = [];
    await mount({ last, onLaunch: (d: string) => got2.push(d) }, (h) => {
      h.querySelector<HTMLButtonElement>('[data-test="repeat-go"]')?.click();
    });
    expect(got2[0]).not.toBe(today);
  }, 30_000);
  it('« Ajuster avant » émet la date choisie, sans lancer', async () => {
    const adjust: string[] = [];
    const launch: string[] = [];
    const { err, out } = await mount(
      { last, onAdjust: (d: string) => adjust.push(d), onLaunch: (d: string) => launch.push(d) },
      (h) => {
        [...h.querySelectorAll<HTMLButtonElement>('.rep-tile')].find((b) => b.textContent?.includes('Demain'))?.click();
        h.querySelector<HTMLButtonElement>('[data-test="repeat-adjust"]')?.click();
      },
    );
    expect(err).toBeNull();
    expect(out).toContain('Ajuster avant');
    expect(adjust).toHaveLength(1);
    expect(adjust[0]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(launch).toEqual([]);
  }, 30_000);
  it('bloqué par un challenge : la raison s’affiche et le bouton est inactif', async () => {
    const got: string[] = [];
    let disabled: boolean | undefined;
    const { err, out } = await mount(
      {
        last,
        blocked: 'Pompes : déjà dans ton challenge « Pompes »',
        onLaunch: (d: string) => got.push(d),
      },
      (h) => {
        const b = h.querySelector<HTMLButtonElement>('[data-test="repeat-go"]');
        disabled = b?.disabled;
        b?.click();
      },
    );
    expect(err).toBeNull();
    expect(out).toContain('repeat-blocked');
    expect(out).toContain('déjà dans ton challenge');
    expect(disabled).toBe(true);
    expect(got).toEqual([]);
  }, 30_000);
});

describe('🎨 Barre du Défi 360 : une seule barre (ComboProgressBar)', () => {
  const mount = async (pace: Record<string, unknown>) => {
    const { default: ComboProgressBar } = await import('@/components/ComboProgressBar.vue');
    const { NO_PACE } = await import('@/lib/combo');
    let out = '';
    const err = await mountIt(
      ComboProgressBar,
      { pace: { ...NO_PACE, ...pace } },
      undefined,
      undefined,
      '/',
      (h) => (out = h),
    );
    return { err, out };
  };
  it('se monte : une barre, son remplissage, son rose et son repère', async () => {
    const { err, out } = await mount({
      onTimePct: 60,
      donePct: 40,
      latePct: 20,
      showMark: true,
    });
    expect(err).toBeNull();
    expect((out.match(/cpb-fill/g) ?? []).length).toBe(1);
    expect(out).toContain('width: 40%');
    expect(out).toContain('cpb-late');
    expect(out).toContain('width: 20%');
    expect(out).toContain('left: 60%');
    // Plus de zones, plus de filtre : aucun bouton.
    expect(out).not.toContain('<button');
    expect(out).not.toContain('cpb-sec');
    expect(out).not.toContain('cpb-obj');
    // Plus de texte sous la barre.
    expect(out).not.toContain('cpb-hint');
    expect(out).not.toContain('Prime d’un exo');
  }, 30_000);
  it('📅 la découpe du défi : un trait par frontière de jour, la tranche du jour teintée', async () => {
    const { err, out } = await mount({
      onTimePct: 40,
      donePct: 10,
      latePct: 30,
      showMark: true,
      days: 5,
      day: 2,
    });
    expect(err).toBeNull();
    expect((out.match(/cpb-tick/g) ?? []).length).toBe(4);
    expect(out).toContain('left: 20%');
    expect(out).toContain('left: 80%');
    expect(out).toContain('cpb-today');
    expect(out).toContain('width: 20%');
  }, 30_000);
  it('dans les temps : pas de rose', async () => {
    const { err, out } = await mount({ onTimePct: 30, donePct: 50, latePct: 0, showMark: true });
    expect(err).toBeNull();
    expect(out).not.toContain('cpb-late');
  }, 30_000);
});

describe('🫧 Exo en durée : les mêmes bulles que les séries (ComboTimeBubbles)', () => {
  const leg = (secs: number[], target: number) => ({
    slot: 'legs',
    exercise_id: 'ex_wall_sit',
    exercise_name: 'Chaise',
    rep_weight: 1,
    target,
    count_mode: 'time',
    sets: secs.map((reps) => ({ date: '2026-01-05', reps })),
  });
  const mount = async (props: Record<string, unknown>) => {
    const { default: ComboTimeBubbles } = await import('@/components/ComboTimeBubbles.vue');
    let out = '';
    const err = await mountIt(ComboTimeBubbles, props, undefined, undefined, '/', (h) => (out = h));
    return { err, out };
  };

  it('se monte : une bulle par 30 s, 45 s = une pleine + une à moitié', async () => {
    const { err, out } = await mount({ leg: leg([45], 120) });
    expect(err).toBeNull();
    expect((out.match(/class="tb[ "]/g) ?? []).length).toBe(4);
    expect((out.match(/class="tb-fill"/g) ?? []).length).toBe(2);
    expect(out).toContain('width: 100%');
    expect(out).toContain('width: 50%');
    expect(out).toContain('>30<');
    expect(out).toContain('>15<');
    expect(out).toContain('45 s tenues sur 120 s');
  }, 30_000);

  it('la chaise réelle (90·60·30·60·60·60 sur 360 s) : 12 bulles toutes pleines', async () => {
    const { err, out } = await mount({ leg: leg([90, 60, 30, 60, 60, 60], 360) });
    expect(err).toBeNull();
    expect((out.match(/class="tb[ "]/g) ?? []).length).toBe(12);
    expect((out.match(/class="tb-fill"/g) ?? []).length).toBe(12);
    expect(out).not.toContain('width: 50%');
  }, 30_000);

  it('aucune couleur de palier : plus de classe « tier- »', async () => {
    const { err, out } = await mount({ leg: leg([60], 360) });
    expect(err).toBeNull();
    expect(out).not.toContain('tier-');
  }, 30_000);
});

describe('🐺🏚️ les plateaux de la tanière et des ruines se montent', () => {
  const cast = [{ kind: 'champion' as const, name: 'Aurore', emoji: '⚔️', championId: null }];
  it('🐺 DenStage : la bête et les deux barres', async () => {
    const { default: DenStage } = await import('@/components/DenStage.vue');
    let out = '';
    const battle = {
      name: 'Ours des cavernes',
      emoji: '🐻',
      maxPv: 100,
      beastPv: 80,
      steps: [{ dealt: 80, taken: 20, crit: true, groupTurns: 1, bossTurns: 1, pv: 80, bossPv: 0 }],
    };
    expect(
      await mountIt(
        DenStage,
        { battle, win: true, hero: null, cast },
        undefined,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toContain('Ours des cavernes');
    expect(out).toContain('Ton groupe');
  }, 30_000);
  it('🏚️ FallenStage : une tuile par trouvaille', async () => {
    const { default: FallenStage } = await import('@/components/FallenStage.vue');
    let out = '';
    expect(
      await mountIt(
        FallenStage,
        { supplies: { potion: 2, rations: 1 }, hero: null, cast },
        undefined,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out.match(/class="find/g)?.length).toBe(3);
    expect(out).toContain('Ruines d’un héros tombé');
  }, 30_000);
  // ⏭️ Demandé par l'utilisateur : le rapport ne doit plus être le SEUL moyen de sortir d'un
  // rejeu. « Continuer » ferme sans rapport, « Voir le rapport » le demande.
  it('⏭️ fin de rejeu : « Continuer » sort sans rapport, « Voir le rapport » le demande', async () => {
    const { default: FallenStage } = await import('@/components/FallenStage.vue');
    for (const [label, want] of [
      ['Continuer', false],
      ['📜 Voir le rapport', true],
    ] as const) {
      const got: boolean[] = [];
      expect(
        await mountIt(
          FallenStage,
          { supplies: { potion: 1 }, hero: null, cast, onDone: (r: boolean) => got.push(r) },
          undefined,
          undefined,
          '/',
          undefined,
          async (host) => {
            (host.querySelector('.skip') as HTMLElement).click();
            await nextTick();
            (host.querySelector(`[label="${label}"]`) as HTMLElement).click();
          },
        ),
      ).toBeNull();
      expect(got).toEqual([want]);
    }
  }, 30_000);

  it('🩹 un consommable gagné se touche : la bulle dit à quoi il sert', async () => {
    const { default: HaulPills } = await import('@/components/HaulPills.vue');
    const { SUPPLIES } = await import('@/lib/supplies');
    const pill = {
      emoji: SUPPLIES.trousse.emoji,
      n: 2,
      name: SUPPLIES.trousse.name,
      what: SUPPLIES.trousse.what,
    };
    let out = '';
    expect(
      await mountIt(
        HaulPills,
        { pills: [pill], variant: 'chip', named: true },
        undefined,
        undefined,
        '/',
        (h) => (out = h),
        (host) => host.querySelector('button')!.click(),
      ),
    ).toBeNull();
    expect(out).toContain('Trousse de soins');
    expect(out).toContain('×2');
    expect(out).toContain('role="tooltip"');
    expect(out).toContain(SUPPLIES.trousse.what);
  }, 30_000);

  it('🎾 la saisie libre d’une partie de tennis montre les jauges Tennis + Global', async () => {
    // Signalé : « saisie libre, ça ne me met pas les jauges d'XP de mon niveau global et de
    // mon niveau tennis ». Le parcours des drills les montrait, pas la saisie libre.
    const { default: TennisPage } = await import('@/pages/TennisPage.vue');
    const { useXpFx } = await import('@/composables/useXpFx');
    useXpFx().dismiss();
    let rings: string[] = [];
    expect(
      await mountIt(
        TennisPage,
        {},
        undefined,
        async () => {
          const { useAuthStore } = await import('@/stores/auth');
          const { useTennisStore } = await import('@/stores/tennis');
          (useAuthStore() as unknown as { user: unknown }).user = { id: 'me' };
          const t = useTennisStore() as unknown as {
            logs: unknown[];
            addLog: (u: string, log: { ended_at: string }) => Promise<void>;
          };
          // Pas de réseau : l'enregistrement pose la séance dans le cache, comme le vrai store.
          t.addLog = async (_u, log) => {
            t.logs = [{ id: 'l1', performed_at: log.ended_at, payload: log }, ...t.logs];
          };
        },
        '/tennis',
        undefined,
        async (host) => {
          const save = [...host.querySelectorAll('q-btn')].find(
            (b) => b.getAttribute('label') === 'Enregistrer la séance',
          ) as HTMLElement;
          save.click();
          await new Promise((r) => setTimeout(r, 0));
          await nextTick();
          rings = (useXpFx().current.value?.rings ?? []).map((r) => r.label);
        },
      ),
    ).toBeNull();
    expect(rings).toEqual(['Tennis', 'Global']);
    useXpFx().dismiss();
  }, 30_000);

  it('🎾 une séance de tennis saisie ramène aux tuiles du hub (pas au formulaire)', async () => {
    // Signalé : « quand je saisis une activité, ça reste à l'endroit où j'étais ». Le cross-training
    // remettait le hub sur ses tuiles, pas « Enregistrer une séance » : le formulaire restait ouvert.
    const { default: TennisPage } = await import('@/pages/TennisPage.vue');
    const { useXpFx } = await import('@/composables/useXpFx');
    useXpFx().dismiss();
    let avant = { retour: false, tuiles: true };
    let apres = { retour: true, tuiles: false };
    const etat = (host: HTMLElement) => ({
      retour: !!host.querySelector('.back-b'),
      tuiles: !!host.querySelector('.tiles'),
    });
    expect(
      await mountIt(
        TennisPage,
        {},
        undefined,
        async () => {
          const { useAuthStore } = await import('@/stores/auth');
          const { useTennisStore } = await import('@/stores/tennis');
          (useAuthStore() as unknown as { user: unknown }).user = { id: 'me' };
          const t = useTennisStore() as unknown as {
            logs: unknown[];
            addLog: (u: string, log: { ended_at: string }) => Promise<void>;
          };
          t.addLog = async (_u, log) => {
            t.logs = [{ id: 'l1', performed_at: log.ended_at, payload: log }, ...t.logs];
          };
        },
        '/tennis',
        undefined,
        async (host) => {
          const tuile = [...host.querySelectorAll('button.tile')].find((b) =>
            (b.textContent ?? '').includes('Enregistrer une séance'),
          ) as HTMLElement;
          tuile.click();
          await nextTick();
          avant = etat(host);
          const save = [...host.querySelectorAll('q-btn')].find(
            (b) => b.getAttribute('label') === 'Enregistrer la séance',
          ) as HTMLElement;
          save.click();
          await new Promise((r) => setTimeout(r, 0));
          await nextTick();
          apres = etat(host);
        },
      ),
    ).toBeNull();
    expect(avant).toEqual({ retour: true, tuiles: false }); // le formulaire est bien ouvert
    expect(apres).toEqual({ retour: false, tuiles: true }); // et l'enregistrement ramène aux tuiles
    useXpFx().dismiss();
  }, 30_000);

  it('🎯 la séance générée du Défi 360 se monte (anneaux d’XP branchés au setup)', async () => {
    // Éprouve le SETUP : useProgress et useXpFx instanciés, imports résolus. L'animation
    // elle-même se joue après l'enregistrement des séries — hors de portée d'un montage.
    const { default: ComboSessionPage } = await import('@/pages/ComboSessionPage.vue');
    expect(await mountIt(ComboSessionPage, {})).toBeNull();
  }, 30_000);
});

describe('🕳️💥 le plateau du débordement se monte', () => {
  it('OverflowStage : la faction, le compte à rebours et la ville', async () => {
    const { default: OverflowStage } = await import('@/components/OverflowStage.vue');
    let out = '';
    expect(
      await mountIt(
        OverflowStage,
        { overflow: { faction: 'mortsvivants', level: 30, ambushed: 3, marching: true } },
        undefined,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toContain('Morts-vivants');
    expect(out).toContain('avant débordement');
    expect(out).toContain('class="city');
  }, 30_000);

  it('✨ XpGainOverlay se monte et joue un anneau avec passage de niveau', async () => {
    const { default: XpGainOverlay } = await import('@/components/XpGainOverlay.vue');
    const { useXpFx, xpRing } = await import('@/composables/useXpFx');
    useXpFx().show([
      xpRing(
        'muscu',
        '🏋️',
        'Muscu',
        { level: 7, progressPct: 62, xp: 5000 },
        { level: 8, progressPct: 35, xp: 5420 },
      ),
    ]);
    expect(
      await mountIt(XpGainOverlay, {}, undefined, undefined, '/', (out) => {
        expect(out).toContain('Muscu');
        expect(out).toContain('+');
      }),
    ).toBeNull();
    useXpFx().dismiss();
  }, 30_000);
});

describe('🪬 SkillRunesPanel', () => {
  it('rend les emplacements, le stock et la décision en attente', async () => {
    const { default: SkillRunesPanel } = await import('@/components/SkillRunesPanel.vue');
    const { CHAMPIONS } = await import('@/data/champions');
    const c = CHAMPIONS.find((x) => x.grade === 'A')!;
    const adv = {
      id: 'c1',
      name: c.name,
      seed: 1,
      path: [],
      level: 25,
      xp: 0,
      championId: c.id,
      copies: 1,
      skills: [
        { id: 'speed', level: 2 },
        { id: 'haul', level: 1 },
      ],
    };
    let out = '';
    expect(
      await mountIt(
        SkillRunesPanel,
        {
          adv,
          stock: 2,
        },
        undefined,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toContain('Vitesse');
    expect(out).toContain('Nv 2');
    // 🪬 Plus de pose ici : la fiche renvoie à la tuile Runes, avec le stock en attente.
    expect(out).toContain('Runes du Panthéon');
    expect(out).toContain('2 au stock');
    expect(out).not.toContain('Garder les siennes');
  }, 30_000);

  it('🌈 une compétence au niveau 5 propose de s’élever, une rouge non ; la couleur suit l’exemplaire', async () => {
    const { default: SkillRunesPanel } = await import('@/components/SkillRunesPanel.vue');
    const { CHAMPIONS } = await import('@/data/champions');
    const c = CHAMPIONS.find((x) => x.grade === 'A')!;
    const adv = {
      id: 'c1',
      name: c.name,
      seed: 1,
      path: [],
      level: 25,
      xp: 0,
      championId: c.id,
      copies: 1,
      skills: [
        { id: 'speed', level: 5 },
        { id: 'crit', level: 5, up: 2 },
      ],
    };
    let out = '';
    expect(
      await mountIt(SkillRunesPanel, { adv }, undefined, undefined, '/', (h) => (out = h)),
    ).toBeNull();
    // Un seul bouton : la Vitesse verte monte au bleu ; la Critique, élevée au rouge, est au sommet.
    expect(out.match(/class="srp-rise/g)?.length).toBe(1);
    expect(out).toContain('srp-rise t-blue');
    expect(out).toMatch(/srp-slot t-red[^>]*>[\s\S]*?Critique/);
    // 🔴 Une dorée au niveau 5 propose maintenant de monter au rouge (c'était le blocage).
    let gold = '';
    await mountIt(
      SkillRunesPanel,
      { adv: { ...adv, skills: [{ id: 'crit', level: 5, up: 1 }] } },
      undefined,
      undefined,
      '/',
      (h) => (gold = h),
    );
    expect(gold).toContain('srp-rise t-red');
    // ↩️ v1.253.0 : chaque compétence posée se récupère au stock.
    expect(out.match(/class="srp-back/g)?.length).toBe(2);
    expect(out).toContain('Récupérer Vitesse au stock');
  }, 30_000);
});

describe('🪬 RuneBankSheet', () => {
  it('ouvre, liste le stock par couleur et propose le lot à partir de 9 runes', async () => {
    const { default: RuneBankSheet } = await import('@/components/RuneBankSheet.vue');
    const row = {
      ...ROW,
      runes: {
        runes: 12,
        skills: [
          { uid: 'sk1', id: 'speed', level: 1 },
          { uid: 'sk2', id: 'crit', level: 2 },
        ],
        opened: 2,
        comp: 2,
      },
    };
    let out = '';
    expect(
      await mountIt(RuneBankSheet, { open: true }, row, undefined, '/', (h) => (out = h)),
    ).toBeNull();
    expect(out).toContain('Compétences au stock · 2');
    expect(out).toContain('×10');
    // La plus rare en tête : la violette (Critique) avant la verte (Vitesse).
    expect(out.indexOf('Nv 2')).toBeLessThan(out.indexOf('Nv 1'));
  }, 30_000);

  it('propose « Fusionner et équiper » dès que deux exemplaires d’une compétence attendent', async () => {
    const { default: RuneBankSheet } = await import('@/components/RuneBankSheet.vue');
    const skills = (ids: string[]) => ids.map((id, i) => ({ uid: 'sk' + i, id, level: 1 }));
    let out = '';
    const row = (ids: string[]) => ({
      ...ROW,
      runes: { runes: 0, skills: skills(ids), opened: ids.length, comp: 2 },
    });
    expect(
      await mountIt(
        RuneBankSheet,
        { open: true },
        row(['speed', 'speed', 'speed', 'crit']),
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toContain('Fusionner et équiper');
    expect(out).toContain('1 à fusionner');
    expect(
      await mountIt(
        RuneBankSheet,
        { open: true },
        row(['speed', 'crit']),
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toContain('rien à faire');
  }, 30_000);

  it('« Fusionner et équiper » compte aussi un Nv 5 à élever, mais pas un doré (le sommet)', async () => {
    const { default: RuneBankSheet } = await import('@/components/RuneBankSheet.vue');
    const { maxRise } = await import('@/lib/skillRunes');
    let out = '';
    const row = (skills: { uid: string; id: string; level: number; up?: number }[]) => ({
      ...ROW,
      runes: { runes: 0, skills, opened: skills.length, comp: 2 },
    });
    // Un Nv 5 vert seul : rien à fusionner, mais il s'élève d'un geste.
    expect(
      await mountIt(
        RuneBankSheet,
        { open: true },
        row([
          { uid: 'a', id: 'speed', level: 5 },
          { uid: 'b', id: 'crit', level: 2 },
        ]),
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toContain('Fusionner et équiper');
    expect(out).toContain('1 à fusionner');
    expect(out).not.toContain('rien à faire');
    // Le même Nv 5, mais DORÉ (au sommet) : plus rien à faire.
    expect(
      await mountIt(
        RuneBankSheet,
        { open: true },
        row([
          { uid: 'a', id: 'speed', level: 5, up: maxRise('speed') },
          { uid: 'b', id: 'crit', level: 2 },
        ]),
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toContain('rien à faire');
  }, 30_000);

  it('fiche d’une compétence : on choisit combien d’exemplaires fusionner, par niveau', async () => {
    const { default: RuneBankSheet } = await import('@/components/RuneBankSheet.vue');
    const skills = [1, 1, 1, 2].map((level, i) => ({ uid: 'sk' + i, id: 'speed', level }));
    const row = { ...ROW, runes: { runes: 0, skills, opened: 4, comp: 2 } };
    let out = '';
    expect(
      await mountIt(
        RuneBankSheet,
        { open: true },
        row,
        undefined,
        '/',
        (h) => (out = h),
        (host) => {
          const chip = [...host.querySelectorAll<HTMLElement>('.rb-chip.btn')].find((c) =>
            c.textContent?.includes('×3'),
          );
          chip!.click();
        },
      ),
    ).toBeNull();
    expect(out).toContain('Fusionner avec');
    // Une ligne par niveau des AUTRES exemplaires, chacune avec son compteur.
    expect(out.match(/class="rb-row rb-pick/g)?.length).toBe(2);
    expect(out).toContain('Jusqu’au Nv 5');
    expect(out).toContain('choisis au moins deux exemplaires');
  }, 30_000);

  it('« Donner à un champion » montre les compétences de chaque champion sur sa ligne', async () => {
    const { default: RuneBankSheet } = await import('@/components/RuneBankSheet.vue');
    const { CHAMPIONS } = await import('@/data/champions');
    const c = CHAMPIONS.find((x) => x.grade === 'A')!;
    const champ = {
      id: 'c1',
      name: c.name,
      seed: 1,
      path: [],
      level: 25,
      xp: 0,
      championId: c.id,
      copies: 1,
      skills: [{ id: 'crit', level: 3 }],
    };
    const row = {
      ...ROW,
      adventurers: [champ],
      runes: { runes: 0, skills: [{ uid: 'sk1', id: 'speed', level: 1 }], opened: 1, comp: 2 },
    };
    let out = '';
    expect(
      await mountIt(
        RuneBankSheet,
        { open: true },
        row,
        undefined,
        '/',
        (h) => (out = h),
        (host) => host.querySelector<HTMLElement>('.rb-chip.btn')!.click(),
      ),
    ).toBeNull();
    expect(out).toContain('Donner à un champion');
    const line = out.slice(out.indexOf(c.name));
    expect(line).toMatch(/class="rb-has-chip t-[a-z]+"[^>]*>[^<]*Critique <b[^>]*>3<\/b>/);
    expect(line).toContain('rb-has-chip free');
  }, 30_000);

  it('🌈 fiche d’un Nv 5 : « Élever » vers la couleur au-dessus, avec ce que ça change', async () => {
    const { default: RuneBankSheet } = await import('@/components/RuneBankSheet.vue');
    const row = {
      ...ROW,
      runes: {
        runes: 0,
        skills: [
          { uid: 'sk1', id: 'crit', level: 5 },
          { uid: 'sk2', id: 'speed', level: 2, up: 1 },
        ],
        opened: 2,
        comp: 2,
      },
    };
    let out = '';
    expect(
      await mountIt(
        RuneBankSheet,
        { open: true },
        row,
        undefined,
        '/',
        (h) => (out = h),
        (host) =>
          [...host.querySelectorAll<HTMLElement>('.rb-chip.btn')]
            .find((x) => x.textContent?.includes('Critique'))!
            .click(),
      ),
    ).toBeNull();
    expect(out).toContain('Élever');
    expect(out).toContain('🌈 Élever → 🟠 Nv 1');
    expect(out).toContain('32,4 % → 36 %');
    // Au stock, une Vitesse élevée se lit bleue.
    expect(
      await mountIt(RuneBankSheet, { open: true }, row, undefined, '/', (h) => (out = h)),
    ).toBeNull();
    expect(out).toMatch(/rb-chip btn t-blue[^>]*>[^<]*Vitesse/);
  }, 30_000);

  it('🌈 donner une autre couleur de la même compétence : elle prend sa place', async () => {
    const { default: RuneBankSheet } = await import('@/components/RuneBankSheet.vue');
    const { CHAMPIONS } = await import('@/data/champions');
    const c = CHAMPIONS.find((x) => x.grade === 'A')!;
    const champ = {
      id: 'c1',
      name: c.name,
      seed: 1,
      path: [],
      level: 25,
      xp: 0,
      championId: c.id,
      copies: 1,
      skills: [{ id: 'speed', level: 3 }],
    };
    const row = {
      ...ROW,
      adventurers: [champ],
      runes: {
        runes: 0,
        skills: [{ uid: 'sk1', id: 'speed', level: 2, up: 1 }],
        opened: 1,
        comp: 2,
      },
    };
    let out = '';
    expect(
      await mountIt(
        RuneBankSheet,
        { open: true },
        row,
        undefined,
        '/',
        (h) => (out = h),
        (host) => host.querySelector<HTMLElement>('.rb-chip.btn')!.click(),
      ),
    ).toBeNull();
    expect(out).toContain('🔁 🟢3 → 🔵2');
  }, 30_000);
});

describe('🔗 RuneFuseFx', () => {
  const groups = [
    { id: 'speed', before: [1, 1, 1, 1, 1, 1, 1], after: [5, 2] },
    { id: 'crit', before: [1, 1], after: [2] },
  ];

  it('la scène se monte : une pierre par exemplaire fusionné', async () => {
    const { default: RuneFuseFx } = await import('@/components/RuneFuseFx.vue');
    let out = '';
    expect(
      await mountIt(RuneFuseFx, { groups }, undefined, undefined, '/', (h) => (out = h)),
    ).toBeNull();
    expect(out.match(/class="rf-stone[ "]/g)?.length).toBe(7);
    expect(out).toContain('Passer');
  }, 30_000);

  it('prefers-reduced-motion : le résumé tout de suite', async () => {
    const { default: RuneFuseFx } = await import('@/components/RuneFuseFx.vue');
    const mm = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: true, media: q })) as typeof window.matchMedia;
    let out = '';
    try {
      expect(
        await mountIt(RuneFuseFx, { groups }, undefined, undefined, '/', (h) => (out = h)),
      ).toBeNull();
    } finally {
      window.matchMedia = mm;
    }
    expect(out).toContain('Fusion terminée');
    expect(out).toContain('7 × Nv 1 → Nv 5 · Nv 2');
    expect(out).not.toContain('rf-stone');
  }, 30_000);
});

describe('🪬 RuneReveal', () => {
  const opened1 = [{ uid: 'o1', id: 'crit', level: 1 }];
  const opened10 = [
    'speed',
    'care',
    'crit',
    'haul',
    'pv',
    'scout',
    'speed',
    'damage',
    'care',
    'haul',
  ].map((id, i) => ({ uid: 'l' + i, id, level: 1 }));

  it('à l’unité : la scène se monte (mur, alcôve, douze glyphes)', async () => {
    const { default: RuneReveal } = await import('@/components/RuneReveal.vue');
    let out = '';
    expect(
      await mountIt(
        RuneReveal,
        { opened: opened1, stock: opened1, canAgain: true, busy: false },
        undefined,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toContain('rr-alcove');
    expect(out.match(/class="rr-glyph[ "]/g)?.length).toBe(12);
  }, 30_000);

  it('prefers-reduced-motion : la compétence se lit tout de suite, lot compris', async () => {
    const { default: RuneReveal } = await import('@/components/RuneReveal.vue');
    const mm = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: true, media: q })) as typeof window.matchMedia;
    let one = '';
    let lot = '';
    try {
      expect(
        await mountIt(
          RuneReveal,
          {
            opened: opened1,
            stock: [...opened1, { uid: 'x', id: 'crit', level: 2 }],
            canAgain: true,
            busy: false,
          },
          undefined,
          undefined,
          '/',
          (h) => (one = h),
        ),
      ).toBeNull();
      expect(
        await mountIt(
          RuneReveal,
          { opened: opened10, stock: opened10, canAgain: false, busy: false },
          undefined,
          undefined,
          '/',
          (h) => (lot = h),
        ),
      ).toBeNull();
    } finally {
      window.matchMedia = mm;
    }
    expect(one).toContain('Critique');
    expect(one).toContain('Rune violette');
    expect(one).toContain('2 exemplaires au stock');
    expect(one).toContain('Ouvrir encore');
    // Le lot révèle ses dix alcôves et résume par couleur.
    expect(lot.match(/rr-cell-emo/g)?.length).toBe(10);
    expect(lot).toContain('rr-sum-pill');
    expect(lot).not.toContain('Ouvrir encore');
  }, 30_000);

  it('après une rune à l’unité, propose le tirage des 10 quand on a de quoi', async () => {
    const { default: RuneReveal } = await import('@/components/RuneReveal.vue');
    const mm = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: true, media: q })) as typeof window.matchMedia;
    const page = async (opened: typeof opened1, canLot: boolean) => {
      let out = '';
      expect(
        await mountIt(
          RuneReveal,
          { opened, stock: opened, canAgain: true, canLot, busy: false },
          undefined,
          undefined,
          '/',
          (h) => (out = h),
        ),
      ).toBeNull();
      return out;
    };
    try {
      expect(await page(opened1, true)).toContain('data-test="reveal-lot"');
      expect(await page(opened1, false)).not.toContain('data-test="reveal-lot"');
      // Après un lot, « Ouvrir encore » rouvre déjà un lot : pas de second bouton.
      expect(await page(opened10, true)).not.toContain('data-test="reveal-lot"');
    } finally {
      window.matchMedia = mm;
    }
  }, 30_000);
});

describe('🪨 RuneIcon', () => {
  it('une pierre par couleur et la variante « toutes », sans dégradé partagé sur la page', async () => {
    const { default: RuneIcon } = await import('@/components/RuneIcon.vue');
    const tiers = ['green', 'blue', 'violet', 'gold', null];
    const page = {
      render: () =>
        h(
          'div',
          tiers.map((tier) => h(RuneIcon, { tier })),
        ),
    };
    let out = '';
    expect(await mountIt(page, {}, undefined, undefined, '/', (x) => (out = x))).toBeNull();
    for (const t of tiers) expect(out).toContain(t ? 'rune-icon t-' + t : 'rune-icon all');
    // Cinq icônes sur la même page : aucun dégradé ne doit porter l'id d'un autre.
    const ids = [...out.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThanOrEqual(5);
    expect(new Set(ids).size).toBe(ids.length);
  }, 30_000);
});

describe('🔀 FusionPanel', () => {
  it('fermé : un bouton ; ouvert : les pastilles par rareté et la barre de sélection', async () => {
    const { default: FusionPanel } = await import('@/components/FusionPanel.vue');
    let closed = '';
    expect(
      await mountIt(
        FusionPanel,
        {
          noun: 'talents',
          active: false,
          counts: [],
          selected: 0,
          rank: null,
          to: null,
          busy: false,
        },
        undefined,
        undefined,
        '/',
        (x) => (closed = x),
      ),
    ).toBeNull();
    expect(closed).toContain('Fusionner des talents');
    let open = '';
    expect(
      await mountIt(
        FusionPanel,
        {
          noun: 'familiers',
          active: true,
          counts: [
            { rank: 'commun', rows: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], to: 'inhabituel' },
          ],
          selected: 2,
          rank: 'commun',
          to: 'inhabituel',
          busy: false,
        },
        undefined,
        undefined,
        '/',
        (x) => (open = x),
      ),
    ).toBeNull();
    expect(open).toContain('fz-chip');
    expect(open).toContain('2/3');
    expect(open).toMatch(/Bronze[\s\S]*Argent/);
  }, 30_000);
  it('🧝 ControlPointsSheet : le héros en garnison occupe une case double (2 places)', async () => {
    const { default: ControlPointsSheet } = await import('@/components/ControlPointsSheet.vue');
    const { captureControl, controlIdOf, controlRoster, ensureControls } =
      await import('@/lib/controlPoints');
    const { createMap } = await import('@/lib/expedition');
    const { refFighter } = await import('@/lib/proceduralContent');
    const map = captureControl(
      ensureControls(createMap(3, 0, 30, 1), 0, 30),
      controlIdOf('mine'),
      ['a1'],
      0,
      7,
      { name: 'Toi', level: 30, combatant: refFighter(30) },
    );
    let out = '';
    expect(
      await mountIt(
        ControlPointsSheet,
        {
          modelValue: true,
          rows: controlRoster(map, [], 3600_000, 30, new Set(), null),
          advs: ROW.adventurers,
        },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out.match(/class="mini hero"/g)?.length).toBe(1);
    // 5 places : héros (2) + 1 champion + 2 libres.
    expect(out.match(/class="mini free"/g)?.length).toBe(2);
  });
  it('🏰 ControlPointsSheet liste les points fixes, garnison comprise', async () => {
    const { default: ControlPointsSheet } = await import('@/components/ControlPointsSheet.vue');
    const { captureControl, controlIdOf, controlRoster, ensureControls } =
      await import('@/lib/controlPoints');
    const { createMap } = await import('@/lib/expedition');
    const map = captureControl(
      ensureControls(createMap(3, 0, 30, 1), 0, 30),
      controlIdOf('mine'),
      ['a1'],
      0,
      7,
    );
    let out = '';
    expect(
      await mountIt(
        ControlPointsSheet,
        {
          modelValue: true,
          rows: controlRoster(map, [], 3600_000, 30, new Set(), null),
          advs: ROW.adventurers,
        },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toContain('Places fortes');
    // Tenue : son débit en bout de ligne (l’or est versé directement, plus de jauge).
    expect(out).toMatch(/cps-yield prog[^>]*><span[^>]*>🪙 \+[0-9]/);
    expect(out).not.toContain('cps-gauge');
    // Ennemie : ce qu’elle rapporterait, à la même place.
    expect(out).toContain('XP pour la garnison 🎓');
    expect(out).toContain('1/5 tenus');
    // Une mine : 5 places de champion (`seatsOf`) ET, à part, 5 places de milice
    // (`militiaSeatsOf`, 2026-10-08 : seuls les miliciens défendent). 1 champion posté :
    // 4 places de champion libres, un trait, puis les 5 places de milice.
    expect(out).not.toContain('🛡️ 1/5');
    expect(out.match(/class="mini"/g)?.length).toBe(1);
    expect(out.match(/class="mini free"/g)?.length).toBe(4);
    expect(out.match(/class="mini free mil"/g)?.length).toBe(5);
    expect(out).toMatch(/Place de champion libre/);
    expect(out).toContain('mini-sep');
    // 🔎 Les filtres par statut, avec leur nombre (une tenue, quatre ennemies ; aucune vide).
    expect(out).toContain('🏰 Tenues · 1');
    expect(out).toContain('☠️ Pas tenues · 4');
    expect(out).not.toContain('⚠️ Vides');
    // 🏳️ La place TENUE est neutre : pas de pastille de rang (les quatre ennemies gardent la leur).
    expect(out.match(/class="pill rk"/g)?.length).toBe(4);
    // 🏝️ Sans île rangée, aucun bloc d'île.
    expect(out).not.toContain('cps-isl');
  }, 30_000);

  it('🏝️ ControlPointsSheet : un bloc simple par île rangée (lieu + production)', async () => {
    const { default: ControlPointsSheet } = await import('@/components/ControlPointsSheet.vue');
    let out = '';
    expect(
      await mountIt(
        ControlPointsSheet,
        {
          modelValue: true,
          rows: [],
          advs: ROW.adventurers,
          here: { name: 'Île des Bêtes', emoji: '🐺' },
          islands: [
            {
              island: 1,
              name: 'Île des Brigands',
              emoji: '🗡️',
              points: [
                { id: 'm', label: 'Mine fortifiée', emoji: '⛏️', text: '🪙 +120/h', pct: null },
                { id: 'g', label: 'Jardin', emoji: '🌿', text: '🎒 40 % · 3 h 00', pct: 0.4 },
              ],
            },
          ],
        },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toContain('Île des Brigands');
    // 🏝️ Un bloc par île : l'île active (marquée « ici ») puis chaque île rangée.
    expect(out.match(/class="cps-bhead"/g)?.length).toBe(2);
    expect(out).toContain('📍 ici');
    expect(out.indexOf('Île des Bêtes')).toBeLessThan(out.indexOf('Île des Brigands'));
    expect(out.match(/class="cps-isl-row"/g)?.length).toBe(2);
    expect(out).toContain('🎒 40 % · 3 h 00');
    // Rien à gérer : ni statut, ni garnison, ni bouton sur ces lignes.
    expect(out).not.toContain('cps-minis');
    expect(out).toMatch(/cps-gauge/);
  }, 30_000);

  it('⚔️🏰 un champion en sortie garde sa case, marquée « en sortie »', async () => {
    const { default: ControlPointsSheet } = await import('@/components/ControlPointsSheet.vue');
    const { captureControl, controlIdOf, controlRoster, ensureControls, sortieLeaves } =
      await import('@/lib/controlPoints');
    const { createMap } = await import('@/lib/expedition');
    const id = controlIdOf('mine');
    const map = sortieLeaves(
      captureControl(ensureControls(createMap(3, 0, 30, 1), 0, 30), id, ['a1'], 0, 7),
      id,
      ['a1'],
      1000,
      30,
    );
    let out = '';
    expect(
      await mountIt(
        ControlPointsSheet,
        {
          modelValue: true,
          rows: controlRoster(map, [], 3600_000, 30, new Set(), null),
          advs: ROW.adventurers,
        },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toContain('class="mini away"');
    expect(out).toContain('en sortie, revient sur ce point');
    // Sa case n'est pas libre : toujours 4 places libres sur 5.
    expect(out.match(/class="mini free"/g)?.length).toBe(4);
  }, 30_000);

  it('🛡️ la garnison montre les MILICIENS, et toucher un lieu ouvre sa gestion', async () => {
    // Signalé : « dans la liste de garnison des lieux fixes on ne voit pas les miliciens ».
    // Puis (demandé) : toucher un lieu ouvre DIRECTEMENT sa gestion — la tuile ne se déplie plus.
    const { default: ControlPointsSheet } = await import('@/components/ControlPointsSheet.vue');
    const { captureControl, controlIdOf, controlRoster, ensureControls } =
      await import('@/lib/controlPoints');
    const { createMap } = await import('@/lib/expedition');
    const id = controlIdOf('mine');
    const base = captureControl(
      ensureControls(createMap(3, 0, 30, 1), 0, 30),
      id,
      ['a1', 'mil:1', 'mil:2'],
      0,
      7,
    );
    const map = {
      ...base,
      pois: base.pois.map((p) =>
        p.id === id
          ? {
              ...p,
              control: { ...p.control!, reinforcing: [{ id: 'mil:3', from: 0, at: 7200_000 }] },
            }
          : p,
      ),
    };
    let out = '';
    const opened: string[] = [];
    expect(
      await mountIt(
        ControlPointsSheet,
        {
          modelValue: true,
          rows: controlRoster(map, [], 3600_000, 30, new Set(), null),
          advs: ROW.adventurers,
          onOpen: (p: { id: string }) => opened.push(p.id),
        },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
        (host) => host.querySelector<HTMLElement>('.st-held')?.click(),
      ),
    ).toBeNull();
    expect(opened).toEqual([id]);
    expect(out).not.toContain('cps-body');
    // 🖼️ La garnison, dans sa pastille : une miniature par champion posté, une par milicien
    // posté, et une case 🧭 par renfort en route (2026-09-29 : laissée « libre », elle
    // invitait à en envoyer un second) — lui aussi compté dans « 🧭 +1 en route ».
    expect(out).toContain('Garnison 3 sur 10');
    expect(out.match(/class="mini"/g)?.length).toBe(1);
    expect(out.match(/class="mini mil"/g)?.length).toBe(2);
    // Chaque milicien porte son portrait (l’emoji 🛡️ n’est plus que le repli).
    expect(out.match(/class="mil-portrait"/g)?.length).toBe(2);
    // 🛡️ Titulaires puis milice, séparés d'un trait (2026-10-08) : le renfort en route est
    // un MILICIEN, il va donc au bloc de la milice.
    expect(out.match(/class="mini route mil"/g)?.length).toBe(1);
    // Deux réserves : 4 places de champion libres, 2 places de milice libres (5 − 2 − 1).
    expect(out.match(/class="mini free"/g)?.length).toBe(4);
    expect(out.match(/class="mini free mil"/g)?.length).toBe(2);
    const minis = out.slice(out.indexOf('cps-minis'));
    const sep = minis.indexOf('mini-sep');
    expect(sep).toBeGreaterThan(0);
    expect(minis.indexOf('class="mini"')).toBeLessThan(sep);
    expect(minis.indexOf('class="mini mil"')).toBeGreaterThan(sep);
    expect(out).toContain('🧭 +1 en route');
    // Retiré (demandé) : il fallait de toute façon ouvrir le lieu pour récolter.
    expect(out).not.toContain('à récolter');
  }, 30_000);
});

describe('➕ renfort direct depuis une place libre (2026-09-29)', () => {
  const held = async () => {
    const { captureControl, controlIdOf, controlRoster, ensureControls } =
      await import('@/lib/controlPoints');
    const { createMap } = await import('@/lib/expedition');
    const id = controlIdOf('mine');
    const map = captureControl(ensureControls(createMap(3, 0, 30, 1), 0, 30), id, ['a1'], 0, 7);
    return { id, map, rows: controlRoster(map, [], 3600_000, 30, new Set(), null) };
  };
  it('une place libre devient un bouton qui ENVOIE, sans ouvrir la gestion du lieu', async () => {
    const { default: ControlPointsSheet } = await import('@/components/ControlPointsSheet.vue');
    const { id, rows } = await held();
    const opened: string[] = [];
    const reinf: string[] = [];
    let out = '';
    expect(
      await mountIt(
        ControlPointsSheet,
        {
          modelValue: true,
          rows,
          advs: ROW.adventurers,
          reinforceable: [id],
          onOpen: (p: { id: string }) => opened.push(p.id),
          onReinforce: (p: { id: string }) => reinf.push(p.id),
        },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
        (host) => host.querySelector<HTMLElement>('.mini.free.go')?.click(),
      ),
    ).toBeNull();
    expect(out.match(/class="mini free go"/g)?.length).toBe(4);
    expect(reinf).toEqual([id]);
    expect(opened).toEqual([]);
  }, 30_000);
  it('sans renfort possible, les places libres restent de simples cases', async () => {
    const { default: ControlPointsSheet } = await import('@/components/ControlPointsSheet.vue');
    const { rows } = await held();
    let out = '';
    expect(
      await mountIt(
        ControlPointsSheet,
        { modelValue: true, rows, advs: ROW.adventurers, reinforceable: [] },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).not.toContain('mini free go');
    expect(out).toMatch(/Place de champion libre/);
  }, 30_000);
  it('le sélecteur coche plusieurs renforts, annonce la tenue avec eux, et les envoie ensemble', async () => {
    const { default: QuickReinforceSheet } = await import('@/components/QuickReinforceSheet.vue');
    const { id, map } = await held();
    const poi = map.pois.find((p) => p.id === id)!;
    const champs: string[] = [];
    const moved: string[] = [];
    const mil: number[] = [];
    let sent = 0;
    let out = '';
    expect(
      await mountIt(
        QuickReinforceSheet,
        {
          poi,
          champs: ROW.adventurers,
          champFree: 4,
          milFree: 4,
          milRoom: 4,
          milHome: 2,
          militiaMin: 45,
          sources: [
            {
              fromId: 'forge',
              emo: '⚒️',
              label: 'Forge',
              members: [
                { id: 'a2', adv: ROW.adventurers[1], min: 30 },
                { id: 'mil:9', adv: null, min: 50 },
              ],
            },
          ],
          busy: false,
          sel: { champs: [ROW.adventurers[0].id], militia: 1, transfers: [] },
          champMin: { [ROW.adventurers[0].id]: 80 },
          arrival: { min: 80, at: '21:40' },
          selHold: { pct: 78, late: 1 },
          hold: { pct: 62, mil: 4, champ: { [ROW.adventurers[0].id]: 11 }, trans: { a2: -3 } },
          onToggleChamp: (a: string) => champs.push(a),
          onMilitia: (n: number) => mil.push(n),
          onSend: () => sent++,
          onTransfer: (from: string, id: string) => moved.push(from + ':' + id),
        },
        ROW,
        undefined,
        '/',
        (h) => (out = h),
        (host) => {
          host.querySelectorAll<HTMLElement>('.qr-step-b')[1]?.click();
          host.querySelector<HTMLElement>('.qr-pick button')?.click();
          host.querySelectorAll<HTMLElement>('.qr-mem')[1]?.click();
          host.querySelector<HTMLElement>('.qr-go')?.click();
        },
      ),
    ).toBeNull();
    expect(out).toContain('Renfort');
    expect(out).toContain('2 à la base');
    expect(mil).toEqual([2]);
    expect(sent).toBe(1);
    // ➕ La tenue AVEC la sélection, avant d'envoyer.
    expect(out).toContain('Avec ces renforts');
    expect(out).toContain('78 %');
    expect(out).toContain('(+16)');
    expect(out).toContain('1 arrivera trop tard');
    expect(out).toContain('Envoyer 2 renforts');
    // 🧭 Le trajet de chaque champion, et celui de la sélection, AVANT de valider.
    expect(out).toContain('🧭 1 h 20');
    const trip = out.slice(out.indexOf('class="qr-trip"'));
    const tripLine = trip.slice(0, trip.indexOf('</p>'));
    expect(tripLine).toContain('1 h 20');
    expect(tripLine).toContain('arrivée vers');
    expect(tripLine).toContain('21:40');
    expect(champs).toEqual([ROW.adventurers[0].id]);
    // ⇄ Depuis un autre lieu : le lieu, ses membres, et un toucher lance le transfert.
    expect(out).toContain('Depuis un autre lieu');
    expect(out).toContain('Forge');
    expect(out.match(/class="qr-mem"/g)?.length).toBe(2);
    expect(moved).toEqual(['forge:mil:9']);
    // 🛡️ La tenue à l'attaque et ce que chaque renfort y ajoute.
    expect(out).toContain('62 %');
    expect(out).toContain('🎯 +4 %');
    expect(out).toContain('🎯 +11 %');
    expect(out).toContain('🎯 −3 %');
  }, 30_000);
});

describe('🧺 GameFxOverlay — récolte', () => {
  it('les consommables et les runes sortent du panier, avec leur nombre', async () => {
    const { default: GameFxOverlay } = await import('@/components/GameFxOverlay.vue');
    const { useGameFx } = await import('@/composables/useGameFx');
    const fx = useGameFx();
    fx.queue.value = [];
    fx.celebrateHarvest({ potion: 2 }, 1, 'Scriptorium');
    let out = '';
    expect(
      await mountIt(GameFxOverlay, {}, undefined, undefined, '/', (h) => (out = h)),
    ).toBeNull();
    expect(out).toContain('fx-harvest');
    expect(out.match(/class="fx-hv(?: rune)?"/g)?.length).toBe(2);
    expect(out).toContain('×2');
    expect(out).toContain('rune-icon');
    expect(out).toContain('+1 rune · +2 consommables');
    fx.queue.value = [];
    // Rien récolté : aucune animation.
    fx.celebrateHarvest({}, 0, 'Jardin');
    expect(fx.queue.value.length).toBe(0);
  }, 30_000);
});

describe('🏯 GameFxOverlay — citadelle découverte', () => {
  it('la brume s’écarte, la forteresse rouge se dresse, le titre se lit', async () => {
    const { default: GameFxOverlay } = await import('@/components/GameFxOverlay.vue');
    const { useGameFx } = await import('@/composables/useGameFx');
    const fx = useGameFx();
    fx.queue.value = [];
    fx.celebrate({ kind: 'citadel', emoji: '🏯', title: 'Citadelle découverte !', subtitle: 'x' });
    let out = '';
    expect(
      await mountIt(GameFxOverlay, {}, undefined, undefined, '/', (h) => (out = h)),
    ).toBeNull();
    expect(out).toContain('fx-cit-keep');
    expect(out.match(/fx-cit-fog/g)?.length).toBe(2);
    expect(out.toLowerCase()).toContain('#ff5d45');
    expect(out).toContain('Citadelle découverte !');
    expect(out).not.toContain('class="fx-emoji"');
    fx.queue.value = [];
  }, 30_000);
});

describe('🔮 GameFxOverlay — rune posée', () => {
  it('la pierre de la couleur de la compétence se brise, la compétence en sort', async () => {
    const { default: GameFxOverlay } = await import('@/components/GameFxOverlay.vue');
    const { useGameFx } = await import('@/composables/useGameFx');
    const { SKILLS, RUNE_COLOR } = await import('@/lib/skillRunes');
    const fx = useGameFx();
    const gold = (Object.keys(SKILLS) as (keyof typeof SKILLS)[]).find(
      (id) => SKILLS[id].tier === 'gold',
    )!;
    fx.queue.value = [];
    fx.celebrateRune('new', gold, 'Nyx', 1);
    let out = '';
    expect(
      await mountIt(GameFxOverlay, {}, undefined, undefined, '/', (h) => (out = h)),
    ).toBeNull();
    expect(out).toContain('fx-rune');
    expect(out).toContain('rune-icon');
    expect(out).toContain('fx-rn-rays'); // une dorée a ses rayons
    expect(out.toLowerCase()).toContain(RUNE_COLOR.gold.toLowerCase());
    expect(out).toContain(`Nyx apprend ${SKILLS[gold].name}`);
    fx.queue.value = [];
  }, 30_000);
  // 📋 Le détail d'un siège se peint au MODÈLE COMMUN des rapports.
  it('ReportDetail peint les chiffres clés et les sections d’un siège', async () => {
    let out = '';
    const d = siegeDetail(
      {
        raidId: 'r',
        faction: 'bandits',
        level: 20,
        held: true,
        defeated: 2,
        total: 2,
        finalPv: 800,
        maxPv: 1000,
        heroHome: false,
        log: [],
        breached: false,
        resolvedAt: 0,
        groups: [{ species: 'Archer', emoji: '🏹', count: 4, level: 18, kind: 'ranged' }],
      } as never,
      { corpses: 4, gold: 90, keys: 1, summonStones: 0, items: 0 },
    );
    await mountIt(ReportDetail, { detail: d }, undefined, undefined, '/', (hh) => (out = hh));
    expect(out).toContain('groupes repoussés');
    expect(out).toContain('80 %');
    expect(out).toContain('Archer');
    expect(out).toContain('×4');
    expect(out).toContain('+90 🪙');
  }, 30_000);
  it('🔙 RecallSheet : le chemin, qui rentre, et les deux choix chiffrés', async () => {
    const { default: RecallSheet } = await import('@/components/RecallSheet.vue');
    const { recallPreview } = await import('@/lib/party');
    let out = '';
    await mountIt(
      RecallSheet,
      {
        modelValue: true,
        ask: {
          kind: 'party',
          label: 'L’équipe (2 champions)',
          emo: '⚔️',
          poi: {
            id: 'p',
            type: 'mine',
            level: 22,
            x: 1,
            y: 1,
            distNorm: 0.5,
            spawnedAt: 0,
            expiresAt: 9e15,
          },
          hero: true,
        },
        preview: recallPreview(
          { sentAt: 0, arriveAt: 40 * 60_000, returnAt: 80 * 60_000 },
          10 * 60_000,
        ),
        crew: [{ id: 'a', name: 'Orsène', emoji: '🗡️' }],
        militia: 1,
      },
      undefined,
      undefined,
      '/',
      (hh) => (out = hh),
    );
    expect(out).toContain('Faire demi-tour ?');
    expect(out).toContain('left: 25%');
    expect(out).toContain('Orsène');
    expect(out).toContain('1 milicien');
    // Continuer : arrivée dans 30 min, base dans 70 ; demi-tour : base dans 10 → 60 min plus tôt.
    expect(out).toContain('À la base dans 10 min');
    expect(out).toContain('1 h 00 plus tôt');
  }, 30_000);

  it('🏠🔙 RecallSheet : un retour vers la base qui retourne sur son point', async () => {
    const { default: RecallSheet } = await import('@/components/RecallSheet.vue');
    const { recallPreview } = await import('@/lib/party');
    let out = '';
    await mountIt(
      RecallSheet,
      {
        modelValue: true,
        ask: {
          kind: 'return',
          label: 'Le retour (1 champion)',
          emo: '🏠',
          poi: {
            id: 'p',
            type: 'control',
            level: 22,
            x: 1,
            y: 1,
            distNorm: 0.5,
            spawnedAt: 0,
            expiresAt: 9e15,
          },
          hero: false,
          homeName: 'De retour sur la mine',
        },
        preview: recallPreview({ sentAt: 0, arriveAt: 40 * 60_000 }, 10 * 60_000),
        crew: [{ id: 'a', name: 'Orsène', emoji: '🗡️' }],
        militia: 0,
      },
      undefined,
      undefined,
      '/',
      (hh) => (out = hh),
    );
    expect(out).toContain('vers la base, depuis');
    expect(out).toContain('rc-route rev');
    expect(out).toContain('À la base dans 30 min');
    expect(out).toContain('De retour sur la mine dans 10 min');
    expect(out).toContain('reprennent leur poste');
  }, 30_000);

  it('🧭⚔️ TripsPanel : voyages et attaques dans la même rangée, filtrables', async () => {
    const { default: TripsPanel } = await import('@/components/TripsPanel.vue');
    const army = {
      id: 'a',
      type: 'warband',
      level: 20,
      x: 50,
      y: 50,
      distNorm: 0.5,
      spawnedAt: 0,
      expiresAt: 9e15,
      army: { kind: 'siege', targetId: 'r', at: 1, faction: 'bandits', size: 3 },
    };
    const atk = {
      army,
      kind: 'siege',
      target: null,
      inMs: 40 * 60_000,
      size: 3,
      faction: 'bandits',
    };
    let out = '';
    await mountIt(
      TripsPanel,
      { trips: [], focus: null, heroProfile: 'polyvalent', attacks: [atk], holds: { a: 82 } },
      undefined,
      undefined,
      '/',
      (h) => (out = h),
    );
    // Le filtre est là, « Expéditions » absent (vide), et « Tout » actif.
    expect(out).toContain('tr-filter');
    // ⚠️ Jamais la classe nue de la catégorie : `trips` est celle de la GRILLE des tuiles,
    // dont le padding décentrait « Expéditions » dans sa pastille (signalé).
    expect(out).not.toMatch(/class="trf (trips|attacks|all)/);
    expect(out).not.toContain('trf-trips');
    // 🎯 Sous « Tout », seule « Tout » est allumée (v1.82.5) : une catégorie allumée se lirait
    // comme un filtre, et la toucher doit l'éteindre, jamais l'isoler.
    expect(out).toMatch(/class="trf trf-attacks"/);
    expect(out).toMatch(/class="trf trf-all on"/);
    expect(out).toContain('trip attack has-total soon');
    expect(out).toContain('🛡️ 82 %');
    // 🧩 « Tout » allumé, touché, vide la rangée ; vidée par le joueur, elle le DIT au lieu
    // de paraître sans voyage.
    let fil = '';
    await mountIt(
      TripsPanel,
      { trips: [], focus: null, heroProfile: 'polyvalent', attacks: [atk] },
      undefined,
      undefined,
      '/',
      (h) => (fil = h),
      (host) => host.querySelector<HTMLElement>('.trf.trf-all')?.click(),
    );
    expect(fil).toMatch(/class="trf trf-attacks"/);
    expect(fil).not.toMatch(/class="trf trf-all on"/);
    expect(fil).toContain('tr-none');
    expect(fil).not.toContain('trip attack');
    // 💾 Le choix survit à la fermeture : remonté sans geste, « Ennemis » reste retiré.
    let again = '';
    await mountIt(
      TripsPanel,
      { trips: [], focus: null, heroProfile: 'polyvalent', attacks: [atk] },
      undefined,
      undefined,
      '/',
      (h) => (again = h),
      undefined,
      true,
    );
    expect(again).toMatch(/class="trf trf-attacks"/);
    expect(again).toContain('tr-none');
    // Avec un voyage ET une armée, toucher une catégorie depuis « Tout » l'ISOLE (v1.82.4).
    const trip = {
      key: 'g1',
      kind: 'van',
      who: '⚔️',
      poi: { ...army, id: 'p1', type: 'mine' },
      time: '→ 1 h 20',
      pct: 40,
      back: false,
      title: 'Groupe',
      withHero: false,
      members: [],
      haul: [],
    };
    const both = { trips: [trip], focus: null, heroProfile: 'polyvalent', attacks: [atk] };
    let onlyAtk = '';
    await mountIt(
      TripsPanel,
      both,
      ROW,
      undefined,
      '/',
      (h) => (onlyAtk = h),
      (host) => host.querySelector<HTMLElement>('.trf.trf-attacks')?.click(),
    );
    expect(onlyAtk).toContain('trip attack');
    expect(onlyAtk).not.toContain('→ 1 h 20');
    let onlyTrips = '';
    await mountIt(
      TripsPanel,
      both,
      ROW,
      undefined,
      '/',
      (h) => (onlyTrips = h),
      (host) => host.querySelector<HTMLElement>('.trf.trf-trips')?.click(),
    );
    expect(onlyTrips).toContain('→ 1 h 20');
    expect(onlyTrips).not.toContain('trip attack');
    // Vidé par « Tout », puis les deux catégories rajoutées une à une : les deux reviennent.
    let combo = '';
    await mountIt(
      TripsPanel,
      both,
      ROW,
      undefined,
      '/',
      (h) => (combo = h),
      (host) => {
        host.querySelector<HTMLElement>('.trf.trf-all')?.click();
        host.querySelector<HTMLElement>('.trf.trf-trips')?.click();
        host.querySelector<HTMLElement>('.trf.trf-attacks')?.click();
      },
    );
    expect(combo).toContain('→ 1 h 20');
    expect(combo).toContain('trip attack');
    expect(combo).toMatch(/class="trf trf-all on"/);
    // ➡️↩️ Plus de filtre aller / retour (retiré le 2026-10-09, demandé) : aucune pastille, et
    // un ancien choix « aller seul » mémorisé ne masque plus le voyage du retour.
    const legged = {
      ...trip,
      legs: {
        go: '1 h 20',
        back: '1 h 30',
        detail: '',
        phases: [
          { leg: 'go', time: '1 h 20', endsAt: 1, current: true, pct: 40 },
          { leg: 'back', time: '1 h 30', endsAt: 2, current: false, pct: 0 },
        ],
      },
    };
    const homeward = {
      ...trip,
      key: 'g2',
      back: true,
      legs: {
        go: null,
        back: '20 min',
        detail: '',
        phases: [{ leg: 'back', time: '20 min', endsAt: 3, current: true, pct: 50 }],
      },
    };
    const { serializeTripFilters, tripFiltersKey, parseTripFilters } =
      await import('@/lib/tripFilter');
    localStorage.setItem(
      tripFiltersKey(null),
      serializeTripFilters(parseTripFilters(null).sel, ['go']),
    );
    let legs = '';
    await mountIt(
      TripsPanel,
      { trips: [legged, homeward], focus: null, heroProfile: 'polyvalent', attacks: [] },
      ROW,
      undefined,
      '/',
      (h) => (legs = h),
      undefined,
      true,
    );
    expect(legs).not.toContain('trf-legs');
    expect(legs).not.toContain('class="trl');
    expect(legs).toContain('1 h 20');
    expect(legs).toContain('20 min');
  }, 30_000);
});

describe('⇄ ComboSwapSheet — changer d’exo en cours de Défi 360', () => {
  it('propose les exos du même groupe déjà dans le défi, et dit ce qui bascule', async () => {
    const { default: ComboSwapSheet } = await import('@/components/ComboSwapSheet.vue');
    const leg = (id: string, name: string, n: number) => ({
      slot: 'push',
      exercise_id: id,
      exercise_name: name,
      muscle_primary: 'pectoraux',
      rep_weight: 1,
      target: 6,
      count_mode: 'sets',
      sets: Array.from({ length: n }, () => ({ date: '2099-01-05', reps: 10 })),
    });
    let out = '';
    const err = await mountIt(
      ComboSwapSheet,
      { modelValue: true, comboId: 'c1', exerciseId: 'ex_bench_barbell' },
      undefined,
      async () => {
        const { useComboStore } = await import('@/stores/combo');
        const { useChallengesStore } = await import('@/stores/challenges');
        const { useLibraryStore } = await import('@/stores/library');
        useComboStore().list = [
          {
            id: 'c1',
            name: '360',
            start_date: '2099-01-05',
            duration_days: 7,
            status: 'active',
            legs: [leg('ex_bench_barbell', 'Développé couché', 2), leg('ex_dips', 'Dips', 3)],
          },
        ] as never;
        // Un défi en liste : le composant ne va pas chercher les challenges au serveur.
        useChallengesStore().list = [{ status: 'done', exercise_id: 'x' }] as never;
        useLibraryStore().fetchAll = () => Promise.resolve([]);
      },
      '/',
      (h) => (out = h),
    );
    expect(err).toBeNull();
    expect(out).toContain('Changer « Développé couché »');
    // Par défaut, seulement le RESTE (4 séries) : le développé couché garde ses 2 séries.
    expect(out).toContain('Seulement le reste');
    expect(out).toContain('Les 4 séries qui te manquent');
    expect(out).toContain('Déjà dans ton défi');
    expect(out).toContain('Dips');
    expect(out).toContain('3/6 → 3/10');
  }, 30_000);

  it('choisir une cible ouvre la correction des séries basculées', async () => {
    const { default: ComboSwapSheet } = await import('@/components/ComboSwapSheet.vue');
    const leg = (id: string, name: string, reps: number[], weight: number | null) => ({
      slot: 'push',
      exercise_id: id,
      exercise_name: name,
      muscle_primary: 'pectoraux',
      rep_weight: 1,
      target: 6,
      count_mode: 'sets',
      rep_min: 8,
      rep_max: 12,
      sets: reps.map((r) => ({ date: '2099-01-05', reps: r, weight })),
    });
    let out = '';
    const err = await mountIt(
      ComboSwapSheet,
      { modelValue: true, comboId: 'c1', exerciseId: 'ex_bench_barbell' },
      undefined,
      async () => {
        const { useComboStore } = await import('@/stores/combo');
        const { useChallengesStore } = await import('@/stores/challenges');
        const { useLibraryStore } = await import('@/stores/library');
        useComboStore().list = [
          {
            id: 'c1',
            name: '360',
            start_date: '2099-01-05',
            duration_days: 7,
            status: 'active',
            legs: [
              leg('ex_bench_barbell', 'Développé couché', [6, 5], 60),
              leg('ex_dips', 'Dips', [12, 11], null),
            ],
          },
        ] as never;
        useChallengesStore().list = [{ status: 'done', exercise_id: 'x' }] as never;
        useLibraryStore().fetchAll = () => Promise.resolve([]);
      },
      '/',
      (h) => (out = h),
      (host) => {
        // « Tout l'exo » : les séries faites basculent et se corrigent une par une.
        (host.querySelectorAll('button.sw-scope-b')[1] as HTMLButtonElement).click();
        (host.querySelector('button.sw-tile') as HTMLButtonElement).click();
      },
    );
    expect(err).toBeNull();
    expect(out).toContain('Toutes les séries');
    // La vraie série, puis la valeur proposée : la dernière série de dips (11 reps).
    expect(out).toContain('Développé couché · 6 reps · 60 kg');
    expect(out).toMatch(/<b[^>]*>11<\/b><small[^>]*>reps/);
    expect(out).toContain('quitte le défi');
  }, 30_000);

  it('seulement le reste : rien à corriger, l’exo quitté reste dans le défi', async () => {
    const { default: ComboSwapSheet } = await import('@/components/ComboSwapSheet.vue');
    const leg = (id: string, name: string, n: number) => ({
      slot: 'push',
      exercise_id: id,
      exercise_name: name,
      muscle_primary: 'pectoraux',
      rep_weight: 1,
      target: 6,
      count_mode: 'sets',
      sets: Array.from({ length: n }, () => ({ date: '2099-01-05', reps: 10 })),
    });
    let out = '';
    const err = await mountIt(
      ComboSwapSheet,
      { modelValue: true, comboId: 'c1', exerciseId: 'ex_bench_barbell' },
      undefined,
      async () => {
        const { useComboStore } = await import('@/stores/combo');
        const { useChallengesStore } = await import('@/stores/challenges');
        const { useLibraryStore } = await import('@/stores/library');
        useComboStore().list = [
          {
            id: 'c1',
            name: '360',
            start_date: '2099-01-05',
            duration_days: 7,
            status: 'active',
            legs: [leg('ex_bench_barbell', 'Développé couché', 4), leg('ex_dips', 'Dips', 1)],
          },
        ] as never;
        useChallengesStore().list = [{ status: 'done', exercise_id: 'x' }] as never;
        useLibraryStore().fetchAll = () => Promise.resolve([]);
      },
      '/',
      (h) => (out = h),
      (host) => (host.querySelector('button.sw-tile') as HTMLButtonElement).click(),
    );
    expect(err).toBeNull();
    expect(out).toContain('Basculer le reste');
    expect(out).toContain('reste dans ton défi avec ses 4 séries');
    expect(out).not.toContain('Toutes les séries');
  }, 30_000);

  it('après la bascule du reste, le message annonce des séries à faire', async () => {
    const { default: ComboSwapSheet } = await import('@/components/ComboSwapSheet.vue');
    const { transferComboLeg } = await import('@/lib/combo');
    const leg = (id: string, name: string, n: number) => ({
      slot: 'push',
      exercise_id: id,
      exercise_name: name,
      muscle_primary: 'pectoraux',
      rep_weight: 1,
      target: 6,
      count_mode: 'sets',
      sets: Array.from({ length: n }, () => ({ date: '2099-01-05', reps: 10 })),
    });
    const said: string[] = [];
    let out = '';
    const err = await mountIt(
      ComboSwapSheet,
      {
        modelValue: true,
        comboId: 'c1',
        exerciseId: 'ex_bench_barbell',
        onDone: (m: string) => said.push(m),
      },
      undefined,
      async () => {
        const { useComboStore } = await import('@/stores/combo');
        const { useChallengesStore } = await import('@/stores/challenges');
        const { useLibraryStore } = await import('@/stores/library');
        const store = useComboStore();
        store.list = [
          {
            id: 'c1',
            name: '360',
            start_date: '2099-01-05',
            duration_days: 7,
            status: 'active',
            legs: [leg('ex_bench_barbell', 'Développé couché', 4), leg('ex_dips', 'Dips', 1)],
          },
        ] as never;
        store.transferLeg = ((_id: string, from: string, to: never, plan: never) =>
          Promise.resolve(
            transferComboLeg(store.list[0] as never, from, to, plan),
          )) as never;
        useChallengesStore().list = [{ status: 'done', exercise_id: 'x' }] as never;
        useLibraryStore().fetchAll = () => Promise.resolve([]);
      },
      '/',
      (h) => (out = h),
      async (host) => {
        (host.querySelector('button.sw-tile') as HTMLButtonElement).click();
        await new Promise((r) => setTimeout(r, 0));
        out = host.innerHTML;
        // L'écran de confirmation dit déjà que ce sont des séries à faire.
        expect(host.textContent!.replace(/\s+/g, ' ')).toContain('2 séries à faire de');
        (host.querySelector('q-btn[label="Basculer le reste"]') as HTMLElement).click();
        await new Promise((r) => setTimeout(r, 0));
      },
    );
    expect(err).toBeNull();
    expect(said).toEqual(['⇄ 2 séries à faire ajoutées sur Dips : 1/8.']);
  }, 30_000);
});

describe('⇄ ComboLegHead — le bouton « changer d’exo »', () => {
  it('n’apparaît que si le défi le permet', async () => {
    const { default: ComboLegHead } = await import('@/components/ComboLegHead.vue');
    const leg = {
      slot: 'push',
      exercise_id: 'ex_dips',
      exercise_name: 'Dips',
      muscle_primary: 'pectoraux',
      rep_weight: 1,
      target: 6,
      count_mode: 'sets',
      sets: [],
    };
    let on = '';
    let off = '';
    await mountIt(
      ComboLegHead,
      { leg, swappable: true },
      undefined,
      undefined,
      '/',
      (h) => (on = h),
    );
    await mountIt(ComboLegHead, { leg }, undefined, undefined, '/', (h) => (off = h));
    expect(on).toContain('class="lh-swap"');
    expect(off).not.toContain('lh-swap');
  }, 30_000);

  it('🔥 affiche la fatigue du groupe avec sa raison, rien quand il est reposé', async () => {
    const { default: ComboLegHead } = await import('@/components/ComboLegHead.vue');
    const leg = {
      slot: 'push',
      exercise_id: 'ex_dips',
      exercise_name: 'Dips',
      muscle_primary: 'pectoraux',
      rep_weight: 1,
      target: 6,
      count_mode: 'sets',
      sets: [],
    };
    let hot = '';
    let fresh = '';
    await mountIt(
      ComboLegHead,
      { leg, fatigue: { level: 'hot', muscles: ['pectoraux'] } },
      undefined,
      undefined,
      '/',
      (h) => (hot = h),
    );
    await mountIt(
      ComboLegHead,
      { leg, fatigue: { level: 'fresh', muscles: [] } },
      undefined,
      undefined,
      '/',
      (h) => (fresh = h),
    );
    expect(hot).toContain('class="lh-fat hot"');
    expect(hot).toContain('pectoraux');
    expect(fresh).not.toContain('lh-fat');
  }, 30_000);
});

describe('✨ apparition d’un objectif ennemi', () => {
  it('peint une animation par objectif, avec sa variante', async () => {
    const { default: PoiAppearFx } = await import('@/components/PoiAppearFx.vue');
    let html = '';
    const items = [
      { key: 'a@1', id: 'a', x: 10, y: 20, variant: 'nest', delay: 0 },
      { key: 'b@1', id: 'b', x: 30, y: 40, variant: 'grave', delay: 450 },
    ];
    await mountIt(PoiAppearFx, { items }, undefined, undefined, '/', (h) => (html = h));
    expect(html).toContain('afx v-nest');
    expect(html).toContain('afx v-grave');
    expect(html).toContain('translate(30 40)');
    expect(html.match(/class="egg"/g)).toHaveLength(3);
  }, 30_000);
});

describe('🏰 frise de la garnison', () => {
  it('une case par place, le héros sur deux colonnes, les libres en « ＋ »', async () => {
    const { default: GarrisonStrip } = await import('@/components/GarrisonStrip.vue');
    const { garrisonStrip } = await import('@/lib/garrisonStrip');
    const adv = { id: 'a1', name: 'Lyra', path: ['guerrier'], level: 3, xp: 0, seed: 1 };
    const cells = garrisonStrip({
      hero: { state: 'here' },
      members: [{ id: 'a1', state: 'here', loss: 12 }],
      reserved: 0,
      free: 2,
      selected: ['a1'],
    });
    let html = '';
    await mountIt(
      GarrisonStrip,
      { cells, title: '⚔️ Titulaires · 3/5', advs: new Map([['a1', adv]]) },
      undefined,
      undefined,
      '/',
      (h) => (html = h),
    );
    expect(html).toContain('--cols: 5');
    expect(html).toContain('grid-column: span 2');
    expect(html).toContain('Lyra');
    expect(html).toContain('−12 %');
    expect(html).toContain('gs-cell member here on');
    expect(html.match(/gs-cell free/g)).toHaveLength(2);
  }, 30_000);

  it('🔍 un champion en récolte sur place : violet, temps restant, pas choisissable', async () => {
    const { default: GarrisonStrip } = await import('@/components/GarrisonStrip.vue');
    const { garrisonStrip } = await import('@/lib/garrisonStrip');
    const adv = { id: 'a1', name: 'Lyra', path: ['guerrier'], level: 3, xp: 0, seed: 1 };
    const cells = garrisonStrip({
      members: [{ id: 'a1', state: 'search', inMs: 2_700_000 }],
      free: 0,
      readonly: true,
      selected: [],
    });
    let html = '';
    await mountIt(
      GarrisonStrip,
      { cells, title: '🔍 En récolte ici · 1', advs: new Map([['a1', adv]]) },
      undefined,
      undefined,
      '/',
      (h) => (html = h),
    );
    expect(html).toContain('gs-cell member search locked');
    expect(html).toContain('🔍 45 min');
    expect(html).toContain('disabled');
  }, 30_000);
});

describe('🛡️ tuile d’un renfort vers un lieu fixe', () => {
  it('pleine largeur avec sa frise, et les places du lieu à son arrivée', async () => {
    const { default: TripsPanel } = await import('@/components/TripsPanel.vue');
    const { oneWayLegs } = await import('@/lib/oneWayTrip');
    const now = Date.now();
    const poi = { id: 'ctl_mine', type: 'control', x: 50, y: 50, level: 10 };
    const trip = {
      key: 'r1',
      kind: 'van',
      who: '🛡️',
      cat: 'reinf',
      poi,
      time: '',
      pct: 50,
      back: false,
      withHero: false,
      from: null,
      members: [],
      haul: [],
      title: 'Renfort',
      legs: oneWayLegs(now - 3_600_000, now + 3_600_000, now, 'go', '🛡️'),
      seats: { champ: { total: 5, held: 2, mine: 1, other: 1, over: 0 } },
    };
    let html = '';
    await mountIt(
      TripsPanel,
      { trips: [trip], focus: null, heroProfile: 'polyvalent', attacks: [] },
      ROW,
      undefined,
      '/',
      (h) => (html = h),
    );
    expect(html).toMatch(/class="trip van leg-go line/);
    expect(html).toContain('class="tl-frise"');
    expect(html).toContain('class="tr-seats"');
    expect(html.match(/class="ts-c held"/g)).toHaveLength(2);
    expect(html.match(/class="ts-c mine"/g)).toHaveLength(1);
    expect(html.match(/class="ts-c other"/g)).toHaveLength(1);
    expect(html.match(/class="ts-c free"/g)).toHaveLength(1);
  }, 30_000);
});

describe('💰 la récompense sur la tuile d’un voyage', () => {
  const poi = { id: 'p1', type: 'mine', x: 50, y: 50, level: 10 };
  const base = {
    kind: 'van',
    who: '⚔️',
    cat: 'trips',
    poi,
    time: '',
    pct: 40,
    withHero: false,
    from: null,
    members: [],
    title: 'Groupe',
    // Le butin réel (tiré au départ) et l'estimation « si pris » : deux chiffres DIFFÉRENTS.
    haul: [{ emoji: '🪙', n: 777 }],
    expected: '300 🪙',
  };
  async function render(trip: Record<string, unknown>) {
    const { default: TripsPanel } = await import('@/components/TripsPanel.vue');
    let html = '';
    await mountIt(
      TripsPanel,
      { trips: [trip], focus: null, heroProfile: 'polyvalent', attacks: [] },
      ROW,
      undefined,
      '/',
      (h) => (html = h),
    );
    return html;
  }
  it('à l’aller : ce que le lieu rapporte s’il est pris, jamais le butin réel', async () => {
    const html = await render({ ...base, key: 'g1', back: false });
    expect(html).toContain('si pris');
    expect(html).toContain('300 🪙');
    expect(html).not.toContain('777');
  }, 30_000);
  it('au retour : le butin ramené', async () => {
    const html = await render({ ...base, key: 'g2', back: true });
    expect(html).toContain('777');
    expect(html).not.toContain('si pris');
  }, 30_000);

  // ⛵ La traversée remplace la carte : compte à rebours et ambiance de l'île d'arrivée.
  it('CrossingScene montre le temps restant et l’île d’arrivée', async () => {
    const { default: CrossingScene } = await import('@/components/CrossingScene.vue');
    const H = 3_600_000;
    for (const to of [1, 2, 3, 4, 5]) {
      let out = '';
      const crossing = { from: 1, to, bookedAt: 0, departAt: 0, arriveAt: 2 * H, ids: [] };
      expect(
        await mountIt(
          CrossingScene,
          { crossing, now: H },
          undefined,
          undefined,
          '/',
          (h) => (out = h),
        ),
      ).toBeNull();
      expect(out).toContain('1 h 00');
      expect(out).toContain('Île ' + to);
      expect(out).toContain('m-');
    }
  }, 30_000);

  // 🪵 Les palissades d'un lieu fixe : celle qu'on peut poser dit la tenue après, celle qui
  // dépasserait le plafond dit pourquoi.
  it('WardPanel montre l’actif, la tenue après pose et la raison d’un refus', async () => {
    const { default: WardPanel } = await import('@/components/WardPanel.vue');
    let out = '';
    expect(
      await mountIt(
        WardPanel,
        {
          active: [{ emoji: '🛡️', name: 'Bastion de fortune', cutPct: 20, left: '17 h' }],
          options: [
            {
              id: 'palissade',
              emoji: '🪵',
              name: 'Palissade',
              what: '',
              cutPct: 10,
              stock: 2,
              why: null,
              after: 71,
            },
            {
              id: 'bastion',
              emoji: '🛡️',
              name: 'Bastion de fortune',
              what: '',
              cutPct: 20,
              stock: 1,
              why: 'plafond de 30 % atteint sur ce lieu',
              after: null,
            },
          ],
          totalPct: 20,
          capPct: 30,
          holdPct: 58,
          busy: false,
        },
        undefined,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toContain('troupe ennemie −20 %');
    expect(out).toContain('encore 17 h');
    expect(out).toMatch(/58 % → <b[^>]*>71 %/);
    expect(out).toContain('plafond de 30 % atteint');
  });

  // 🕘🏆 La séance live : « dernière fois » sous la série, record en direct, repos.
  it('SessionLivePage montre la dernière fois, fête un record et lance le repos', async () => {
    const { default: SessionLivePage } = await import('@/pages/SessionLivePage.vue');
    const { useSessionsStore } = await import('@/stores/sessions');
    const { useLogsStore } = await import('@/stores/logs');
    const session = {
      id: 's1',
      name: 'Pecs',
      exercises: [
        {
          id: 'bench',
          name: 'Développé couché',
          rest_seconds: 90,
          target: { sets: 3, reps_min: 5, reps_max: 8, load_kg: 15 },
        },
      ],
    };
    const past = {
      id: 'l1',
      exercises: [
        {
          id: 'bench',
          name: 'Développé couché',
          performed: [
            { set: 1, load_kg: 12.5, reps: 5, difficulty: 2 },
            { set: 2, load_kg: 10, reps: 6, difficulty: 2 },
          ],
        },
      ],
    };
    let before = '';
    let after = '';
    const err = await mountIt(
      SessionLivePage,
      {},
      undefined,
      async () => {
        (useSessionsStore() as unknown as { list: unknown[] }).list = [
          { id: 's1', name: 'Pecs', payload: session, created_at: '' },
        ];
        const logs = useLogsStore() as unknown as { all: unknown[]; allLoaded: boolean };
        logs.all = [{ id: 'l1', name: 'x', performed_at: '2026-10-01T10:00:00Z', payload: past }];
        logs.allLoaded = true;
      },
      '/session/s1',
      undefined,
      async (host) => {
        await new Promise((r) => setTimeout(r, 30)); // onMounted → fetchAll (cache) → rendu
        before = host.innerHTML;
        host.querySelector<HTMLElement>('.cta')?.click(); // 15 × 5 > 12,5 × 5 : record
        await new Promise((r) => setTimeout(r, 30));
        after = host.innerHTML;
      },
    );
    expect(err).toBeNull();
    expect(before).toContain('dernière fois : 12,5 kg × 5');
    expect(before).not.toContain('live-record');
    expect(after).toContain('live-record'); // 🏆 Nouveau record
    expect(after).toContain('class="timer"'); // le repos démarre
  }, 30_000);
});

describe('⚠️ CrashPanel', () => {
  it('rien sans erreur ; une erreur captée se lit, avec le bouton d’envoi', async () => {
    const { default: CrashPanel } = await import('@/components/CrashPanel.vue');
    const { reportCrash, useCrash } = await import('@/composables/useCrash');
    useCrash().dismiss();
    let out = '';
    expect(await mountIt(CrashPanel, {}, undefined, undefined, '/', (h) => (out = h))).toBeNull();
    expect(out).not.toContain('Cet écran a planté');
    reportCrash(new TypeError('boum'), 'vue · render');
    expect(await mountIt(CrashPanel, {}, undefined, undefined, '/', (h) => (out = h))).toBeNull();
    expect(out).toContain('Cet écran a planté');
    expect(out).toContain('TypeError: boum');
    expect(out).toContain('Envoyer au développeur');
    useCrash().dismiss();
    // Erreur d'arrière-plan (objet Supabase) : lisible, et pas annoncée comme un plantage.
    reportCrash({ message: 'permission denied', code: '42501' }, 'promesse rejetée');
    expect(await mountIt(CrashPanel, {}, undefined, undefined, '/', (h) => (out = h))).toBeNull();
    expect(out).toContain('Une erreur est survenue');
    expect(out).not.toContain('Cet écran a planté');
    expect(out).toContain('permission denied (42501)');
    useCrash().dismiss();
  }, 30_000);
});

// 🔔 Demandé par l'utilisateur (2026-10-21) : « même quand je ne clique pas dessus, les rapports
// sont ouverts ». La notification « ton groupe est rentré » mène à la carte avec `?report=` ;
// la carte ouvrait alors d'office la fenêtre du rapport. L'Aventure encaisse déjà seule le
// retour et montre l'XP des champions : la carte ne doit plus rien ouvrir.
describe('🔔 notification « rentré » : la carte n’ouvre pas le rapport', () => {
  it('?report=<id> ne pose aucune fenêtre « Retour de mission »', async () => {
    const { default: ExpeditionMapPage } = await import('@/pages/ExpeditionMapPage.vue');
    const msg = {
      id: 'msg_t',
      poiType: 'camp',
      level: 1,
      win: true,
      text: 'Victoire',
      gold: 5,
      energy: 0,
      key: 'k',
      resolvedAt: Date.now() - 60_000,
      read: false,
    };
    let out = '';
    const err = await mountIt(
      ExpeditionMapPage,
      {},
      { ...ROW, messages: [msg] },
      undefined,
      '/aventure?report=msg_t',
      (h) => (out = h),
    );
    expect(err).toBeNull();
    expect(out).not.toContain('Retour de mission');
  }, 60_000);
});

// 🏅 Niveau par groupe musculaire (affichage seul) : la silhouette montre une tuile par
// muscle suivi, avec sa pastille de niveau ; sans niveaux, pas de tuiles.
describe('🏅 MuscleBody : niveaux par muscle', () => {
  it('une tuile par muscle avec son niveau ; rien sans la prop', async () => {
    const { default: MuscleBody } = await import('@/components/MuscleBody.vue');
    const { muscleLevels, LEVEL_MUSCLES } = await import('@/lib/muscleLevels');
    const levels = muscleLevels({ sessions: [], secondaries: () => undefined });
    levels.dos = { ...levels.dos!, level: 7 };
    let out = '';
    expect(
      await mountIt(
        MuscleBody,
        { series: {}, levels },
        undefined,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out.split('class="mtile"').length - 1).toBe(LEVEL_MUSCLES.length);
    expect(out).toContain('>7<');
    expect(
      await mountIt(MuscleBody, { series: {} }, undefined, undefined, '/', (h) => (out = h)),
    ).toBeNull();
    expect(out).not.toContain('mtile');
  }, 30_000);
});

describe('⛰️ saisie cardio : le dénivelé selon l’activité', () => {
  it.each([
    // [activité, D+ visible, D- visible, pente visible]
    ['velo', true, false, false],
    ['velo_appart', true, false, false],
    ['course', true, true, false],
    ['course_tapis', true, false, true],
    ['marche_tapis', true, false, true],
  ])('« %s » : D+ %s · D- %s · pente %s', async (activity, dplus, dminus, pente) => {
    const { default: CardioPage } = await import('@/pages/CardioPage.vue');
    let html = '';
    await mountIt(
      CardioPage,
      {},
      undefined,
      undefined,
      '/?new=1&activity=' + activity,
      (h) => (html = h),
    );
    expect(html.includes('D+ (m)'), activity).toBe(dplus);
    expect(html.includes('D- (m)'), activity).toBe(dminus);
    expect(html.includes('Pente (%)'), activity).toBe(pente);
  });
});

// 🧩 Défi 360 « par groupe » (v1.358) : chaque écran touché se MONTE sur un défi en mode groupe.
// ⚠️ Le fixture porte `config.mode = 'group'`, des exos SANS cible et des séries : c'est ce qui
// éveille le bloc par groupe (sans lui, un montage vide reste vert et ne prouve rien).
describe('🧩 Défi 360 par groupe : les écrans se montent', () => {
  // Démarré aujourd'hui : un défi daté du passé serait déjà FERMÉ et l'onglet resterait vide.
  const D0 = new Date().toISOString().slice(0, 10);
  const groupCombo = () => ({
    id: 'g1',
    name: 'Défi 360',
    start_date: D0,
    duration_days: 7,
    status: 'active',
    config: {
      mode: 'group',
      groups: [
        { slot: 'push', target: 6 },
        { slot: 'pull', target: 4 },
      ],
    },
    legs: [
      {
        slot: 'push',
        exercise_id: 'bench',
        exercise_name: 'Développé couché',
        muscle_primary: 'pectoraux',
        rep_weight: 1,
        target: 0,
        count_mode: 'sets',
        sets: [
          { date: D0, reps: 10, weight: 20 },
          { date: D0, reps: 10, weight: 20 },
        ],
      },
      {
        slot: 'push',
        exercise_id: 'pushup',
        exercise_name: 'Pompes',
        muscle_primary: 'pectoraux',
        rep_weight: 1,
        target: 0,
        count_mode: 'sets',
        sets: [{ date: D0, reps: 12 }],
      },
      {
        slot: 'pull',
        exercise_id: 'row',
        exercise_name: 'Rowing',
        muscle_primary: 'dos',
        rep_weight: 1,
        target: 0,
        count_mode: 'sets',
        sets: [],
      },
    ],
  });
  /** Le texte rendu SANS les commentaires HTML (ils citent des « 2/12 séries » d'exemple). */
  const visible = (h: string) => h.replace(/<!--[\s\S]*?-->/g, '');
  const settle = async () => {
    for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 5));
  };
  const seedCombo = async () => {
    const { useComboStore } = await import('@/stores/combo');
    const s = useComboStore() as unknown as {
      list: unknown[];
      loaded: boolean;
      fetchMine: unknown;
    };
    s.list = [groupCombo()];
    s.loaded = true;
    s.fetchMine = async () => s.list;
  };

  it('ComboGroupBlock : un bloc par groupe, jauge « 3 / 6 séries », exos avec leur nombre', async () => {
    const { default: ComboGroupBlock } = await import('@/components/ComboGroupBlock.vue');
    let out = '';
    expect(
      await mountIt(
        ComboGroupBlock,
        { combo: groupCombo(), editable: true },
        undefined,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toContain('3 / 6 séries');
    expect(out).toContain('0 / 4 séries');
    expect(out).toContain('2 séries');
    expect(out).toContain('1 série');
    expect(out).toContain('0 série');
    expect(visible(out)).not.toMatch(/\d\/0 /);
  }, 30_000);

  it('ComboGroupBlock : toutes les lignes d’exo ont la même forme, le compteur à côté de la fourchette', async () => {
    const { default: ComboGroupBlock } = await import('@/components/ComboGroupBlock.vue');
    const base = groupCombo();
    const combo = {
      ...base,
      legs: [
        // Un exo illustré (vignette cliquable) et un exo sans photo (emoji de repli).
        { ...base.legs[0], exercise_id: 'ex_pullup', rep_min: 8, rep_max: 12 },
        { ...base.legs[2], exercise_id: 'sans_photo', rep_min: 8, rep_max: 12 },
      ],
    };
    let out = '';
    expect(
      await mountIt(
        ComboGroupBlock,
        { combo, editable: true },
        undefined,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    const host = document.createElement('div');
    host.innerHTML = out;
    const rows = [...host.querySelectorAll('.cgb-leg')];
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      // Trois cases dans le même ordre : vignette, texte, bouton ＋.
      expect([...row.children].map((c) => c.className.split(' ')[0])).toEqual([
        'cgb-thumb',
        'cgb-main',
        'cgb-add',
      ]);
      // Le compteur partage la ligne de la fourchette : il ne prend plus de largeur au nom.
      const meta = row.querySelector('.cgb-leg-meta')!;
      expect(meta.querySelector('.cgb-leg-range')).not.toBeNull();
      expect(meta.querySelector('.cgb-leg-n')).not.toBeNull();
      expect(row.querySelector('.cgb-leg-name .cgb-leg-range')).toBeNull();
    }
    // La vignette (un bouton) n'est pas imbriquée dans le bouton de la ligne.
    expect(host.querySelector('button button')).toBeNull();
    expect(host.querySelector('.cgb-main .cgb-thumb')).toBeNull();
    const counts = [...host.querySelectorAll('.cgb-leg-n')];
    expect(counts.map((c) => c.classList.contains('none'))).toEqual(
      counts.map((c) => c.textContent!.trim() === '0 série'),
    );
    expect(counts.some((c) => c.classList.contains('none'))).toBe(true);
    expect(counts.some((c) => !c.classList.contains('none'))).toBe(true);
  }, 30_000);

  it('ComboGroupBlock : repère d’équilibre pendant le défi, sans conseil une fois clos', async () => {
    const { default: ComboGroupBlock } = await import('@/components/ComboGroupBlock.vue');
    const sets = (n: number) => Array.from({ length: n }, () => ({ date: D0, reps: 8 }));
    const leg = (slot: string, id: string, muscle: string, n: number) => ({
      slot,
      exercise_id: id,
      exercise_name: id,
      muscle_primary: muscle,
      rep_weight: 1,
      target: 0,
      count_mode: 'sets',
      sets: sets(n),
    });
    const combo = {
      ...groupCombo(),
      config: {
        mode: 'group',
        groups: [
          { slot: 'pull', target: 8 },
          { slot: 'shoulders', target: 6 },
        ],
      },
      legs: [
        leg('pull', 'ex_pullup', 'dos', 4),
        leg('pull', 'ex_row_barbell', 'dos', 0),
        leg('shoulders', 'ex_lateral_raise', 'épaules', 0),
      ],
    };
    const render = async (editable: boolean) => {
      let out = '';
      expect(
        await mountIt(
          ComboGroupBlock,
          { combo, editable },
          undefined,
          undefined,
          '/',
          (h) => (out = h),
          // Les groupes sont repliés au départ : on les ouvre pour lire leur repère.
          (host) => host.querySelectorAll<HTMLElement>('.cgb-head').forEach((b) => b.click()),
        ),
      ).toBeNull();
      const host = document.createElement('div');
      host.innerHTML = out;
      const text = (sel: string) =>
        host.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
      return {
        vertical: text('[data-test="group-pull"] [data-test="side-vertical"]'),
        horizontal: text('[data-test="group-pull"] [data-test="side-horizontal"]'),
        pull: text('[data-test="group-pull"] [data-test="balance-advice"]'),
        shoulders: text('[data-test="group-shoulders"] [data-test="balance-advice"]'),
        calves: text('[data-test="group-shoulders"] [data-test="side-calves"]'),
      };
    };
    const live = await render(true);
    expect(live.vertical).toContain('Vertical 4');
    expect(live.horizontal).toContain('Horizontal 0');
    expect(live.pull).toContain('des rowings');
    // Mollets absents du menu : la pastille le montre, aucun conseil (rien à y faire).
    expect(live.shoulders).toBeNull();
    expect(live.calves).toContain('Mollets 0');
    const closed = await render(false);
    expect(closed.vertical).toContain('Vertical 4');
    expect(closed.pull).toBeNull();
    expect(closed.shoulders).toBeNull();
  }, 30_000);

  it('ComboGroupBlock : l’objectif en tête et la fourchette de chaque exercice', async () => {
    const { default: ComboGroupBlock } = await import('@/components/ComboGroupBlock.vue');
    const render = async (config: Record<string, unknown>) => {
      const base = groupCombo();
      const combo = {
        ...base,
        config: { ...base.config, ...config },
        legs: [
          { ...base.legs[0], rep_min: 8, rep_max: 12 },
          { ...base.legs[2], exercise_id: 'plank', hold: true, rep_min: 30, rep_max: 60 },
        ],
      };
      let out = '';
      expect(
        await mountIt(
          ComboGroupBlock,
          { combo, editable: true },
          undefined,
          undefined,
          '/',
          (h) => (out = h),
        ),
      ).toBeNull();
      const host = document.createElement('div');
      host.innerHTML = out;
      const text = (sel: string) =>
        host.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
      return {
        objective: text('[data-test="objective"]'),
        reps: text('[data-test="range-bench"]'),
        hold: text('[data-test="range-plank"]'),
      };
    };
    const known = await render({ objective: 'hypertrophie' });
    expect(known.objective).toContain('Objectif : Me sculpter');
    expect(known.reps).toBe('8–12 reps');
    expect(known.hold).toBe('30–60 s');
    // L'objectif enregistré avec le défi fait foi.
    const other = await render({ objective: 'endurance' });
    expect(other.objective).toContain('Booster mes sports');
  }, 30_000);

  it('ComboDetailPage : le bloc par groupe remplace la liste d’exos à cible', async () => {
    const { default: ComboDetailPage } = await import('@/pages/ComboDetailPage.vue');
    let out = '';
    expect(
      await mountIt(
        ComboDetailPage,
        {},
        undefined,
        seedCombo,
        '/session/g1',
        (h) => (out = h),
        settle,
      ),
    ).toBeNull();
    expect(out).toContain('3 / 6 séries');
    expect(out).toContain('Pompes');
    expect(visible(out)).not.toMatch(/\d\/0 /);
  }, 30_000);

  // 🗑 La fenêtre des séries ne propose le retrait d'un exo que si l'écran lui donne le défi.
  it.each([
    ['ComboDetailPage', () => import('@/pages/ComboDetailPage.vue'), '/session/g1'],
    ['ChallengesPage', () => import('@/pages/ChallengesPage.vue'), '/?mode=combo'],
  ] as const)('%s : toucher un exo du groupe ouvre ses séries, avec le retrait', async (_, load, at) => {
    const { default: Page } = await load();
    const seed = async () => {
      await seedCombo();
      const { useChallengesStore } = await import('@/stores/challenges');
      const { useCharacterStore } = await import('@/stores/character');
      const ch = useChallengesStore() as unknown as Record<string, unknown>;
      ch.fetchMine = async () => [];
      ch.fetchAchievements = async () => undefined;
      ch.unlock = async () => undefined;
      (useCharacterStore() as unknown as Record<string, unknown>).fetchMine = async () => undefined;
    };
    let out = '';
    expect(
      await mountIt(Page, {}, undefined, seed, at, (h) => (out = h), async (host) => {
        await settle();
        host
          .querySelector('[data-test="n-pushup"]')!
          .closest('button')!
          .dispatchEvent(new MouseEvent('click', { bubbles: true }));
        await settle();
      }),
    ).toBeNull();
    // Les Pompes ont une série : la fenêtre dit pourquoi elles restent.
    expect(out).toContain('data-test="hist-remove-reason"');
    expect(visible(out)).toContain('enlève d’abord sa série');
  }, 30_000);

  // ⏱ Une tenue chronométrée sur la ligne d'un exo en durée finit EN SÉRIE sur cet exo, sur les deux
  // écrans (un `@hold` oublié, et le chrono tournerait sans rien enregistrer).
  it.each([
    ['ComboDetailPage', () => import('@/pages/ComboDetailPage.vue'), '/session/g1'],
    ['ChallengesPage', () => import('@/pages/ChallengesPage.vue'), '/?mode=combo'],
  ] as const)(
    '%s : le chrono d’un exo en durée enregistre la tenue',
    async (_, load, at) => {
      const { default: Page } = await load();
      const { vi } = await import('vitest');
      const { DEFAULT_HOLD_SETTINGS } = await import('@/lib/holdTimer');
      let store: { list: { legs: { exercise_id: string; sets?: { reps: number }[] }[] }[] };
      const seed = async () => {
        const { useComboStore } = await import('@/stores/combo');
        const { useAuthStore } = await import('@/stores/auth');
        const { useChallengesStore } = await import('@/stores/challenges');
        const { useCharacterStore } = await import('@/stores/character');
        const s = useComboStore() as unknown as Record<string, unknown>;
        s.list = [
          {
            ...groupCombo(),
            config: { mode: 'group', groups: [{ slot: 'core', target: 6 }] },
            legs: [
              {
                slot: 'core',
                exercise_id: 'plank',
                exercise_name: 'Gainage',
                muscle_primary: 'abdominaux',
                rep_weight: 1,
                target: 0,
                count_mode: 'sets',
                hold: true,
                sets: [],
              },
              {
                slot: 'core',
                exercise_id: 'raise_held',
                exercise_name: 'Relevé tenu',
                muscle_primary: 'abdominaux',
                rep_weight: 1,
                target: 0,
                count_mode: 'sets',
                hold: true,
                sets: [],
              },
            ],
          },
        ];
        s.loaded = true;
        s.fetchMine = async () => s.list;
        store = s as unknown as typeof store;
        (useAuthStore() as unknown as Record<string, unknown>).user = { id: 'u1' };
        const ch = useChallengesStore() as unknown as Record<string, unknown>;
        ch.fetchMine = async () => [];
        ch.fetchAchievements = async () => undefined;
        ch.unlock = async () => undefined;
        (useCharacterStore() as unknown as Record<string, unknown>).fetchMine = async () => undefined;
      };
      // Chrono, départ immédiat.
      localStorage.setItem(
        'muscu:hold:settings',
        JSON.stringify({ ...DEFAULT_HOLD_SETTINGS, mode: 'chrono', prepSec: 0 }),
      );
      let html = '';
      const err = await mountIt(Page, {}, undefined, seed, at, (h) => (html = h), async (host) => {
        await settle();
        const row = host.querySelector('[data-test="n-raise_held"]')!.closest('.cgb-leg')!;
        const tap = async (t: string) => {
          (row.querySelector(`[data-test="${t}"]`) as HTMLElement).click();
          await nextTick();
        };
        vi.useFakeTimers();
        try {
          await tap('hold-start');
          vi.advanceTimersByTime(20_000);
          await nextTick();
          await tap('hold-stop');
          await tap('hold-review-ok');
        } finally {
          vi.useRealTimers();
        }
      }, true);
      expect(err).toBeNull();
      expect(html).toContain('data-test="hold-open"');
      const legs = store!.list[0]!.legs;
      expect(legs.find((l) => l.exercise_id === 'raise_held')!.sets!.map((x) => x.reps)).toEqual([20]);
      expect(legs.find((l) => l.exercise_id === 'plank')!.sets).toEqual([]);
    },
    30_000,
  );

  // ⏱ Sans ＋ sur sa ligne, un exo en durée se saisit à la main depuis ses séries : le bouton doit
  // ouvrir la fenêtre de saisie, sur les deux écrans.
  it.each([
    ['ComboDetailPage', () => import('@/pages/ComboDetailPage.vue'), '/session/g1'],
    ['ChallengesPage', () => import('@/pages/ChallengesPage.vue'), '/?mode=combo'],
  ] as const)(
    '%s : « Saisir une durée à la main » ouvre la fenêtre de saisie',
    async (_, load, at) => {
      const { default: Page } = await load();
      const seed = async () => {
        const { useComboStore } = await import('@/stores/combo');
        const { useChallengesStore } = await import('@/stores/challenges');
        const { useCharacterStore } = await import('@/stores/character');
        const s = useComboStore() as unknown as Record<string, unknown>;
        s.list = [
          {
            ...groupCombo(),
            config: { mode: 'group', groups: [{ slot: 'core', target: 6 }] },
            legs: [
              {
                slot: 'core',
                exercise_id: 'plank',
                exercise_name: 'Gainage',
                muscle_primary: 'abdominaux',
                rep_weight: 1,
                target: 0,
                count_mode: 'sets',
                hold: true,
                sets: [],
              },
            ],
          },
        ];
        s.loaded = true;
        s.fetchMine = async () => s.list;
        const ch = useChallengesStore() as unknown as Record<string, unknown>;
        ch.fetchMine = async () => [];
        ch.fetchAchievements = async () => undefined;
        ch.unlock = async () => undefined;
        (useCharacterStore() as unknown as Record<string, unknown>).fetchMine = async () => undefined;
      };
      const state = { before: '', after: '', title: '' };
      const entry = (host: HTMLElement) => host.querySelector('.setlog-card')?.closest('q-dialog');
      const err = await mountIt(
        Page,
        {},
        undefined,
        seed,
        at,
        undefined,
        async (host) => {
          await settle();
          state.before = entry(host)?.getAttribute('model-value') ?? '';
          (host.querySelector('[data-test="n-plank"]')!.closest('button') as HTMLElement).click();
          await settle();
          (host.querySelector('[data-test="hist-add"]') as HTMLElement).click();
          await settle();
          state.after = entry(host)?.getAttribute('model-value') ?? '';
          state.title = host.querySelector('.setlog-card .sl-title')?.textContent ?? '';
        },
      );
      expect(err).toBeNull();
      expect(state.before).toBe('false');
      expect(state.after).toBe('true');
      expect(state.title).toBe('Gainage');
    },
    30_000,
  );

  // ✏️ Toucher une série dans la fenêtre des séries ouvre la fenêtre de saisie EN CORRECTION de cette
  // série (c'est là que vit « 🗑 Retirer »), sur les deux écrans.
  it.each([
    ['ComboDetailPage', () => import('@/pages/ComboDetailPage.vue'), '/session/g1'],
    ['ChallengesPage', () => import('@/pages/ChallengesPage.vue'), '/?mode=combo'],
  ] as const)(
    '%s : toucher une série d’un exo en reps l’ouvre en correction',
    async (_, load, at) => {
      const { default: Page } = await load();
      const seed = async () => {
        await seedCombo();
        const { useChallengesStore } = await import('@/stores/challenges');
        const { useCharacterStore } = await import('@/stores/character');
        const ch = useChallengesStore() as unknown as Record<string, unknown>;
        ch.fetchMine = async () => [];
        ch.fetchAchievements = async () => undefined;
        ch.unlock = async () => undefined;
        (useCharacterStore() as unknown as Record<string, unknown>).fetchMine = async () => undefined;
      };
      const state = { before: '', after: '', desc: '', title: '' };
      const entry = (host: HTMLElement) => host.querySelector('.setlog-card')?.closest('q-dialog');
      const err = await mountIt(Page, {}, undefined, seed, at, undefined, async (host) => {
        await settle();
        state.before = entry(host)?.getAttribute('model-value') ?? '';
        (host.querySelector('[data-test="n-pushup"]')!.closest('button') as HTMLElement).click();
        await settle();
        (host.querySelector('[data-test="hist-set-row"]') as HTMLElement).click();
        await settle();
        state.after = entry(host)?.getAttribute('model-value') ?? '';
        state.desc = host.querySelector('.setlog-card .sl-desc')?.textContent ?? '';
        state.title = host.querySelector('.setlog-card .sl-title')?.textContent ?? '';
      });
      expect(err).toBeNull();
      expect(state.before).toBe('false');
      expect(state.after).toBe('true');
      expect(state.title).toBe('Pompes');
      expect(state.desc).toContain('Série 1 · corriger');
    },
    30_000,
  );

  // ✏️ Une série de TENUE, touchée dans la fenêtre des séries, s'ouvre dans l'éditeur de tenue
  // (secondes + lest) — jamais dans la fenêtre des reps.
  it.each([
    ['ComboDetailPage', () => import('@/pages/ComboDetailPage.vue'), '/session/g1'],
    ['ChallengesPage', () => import('@/pages/ChallengesPage.vue'), '/?mode=combo'],
  ] as const)(
    '%s : toucher une tenue l’ouvre dans l’éditeur de tenue',
    async (_, load, at) => {
      const { default: Page } = await load();
      const seed = async () => {
        const { useComboStore } = await import('@/stores/combo');
        const { useChallengesStore } = await import('@/stores/challenges');
        const { useCharacterStore } = await import('@/stores/character');
        const s = useComboStore() as unknown as Record<string, unknown>;
        s.list = [
          {
            ...groupCombo(),
            config: { mode: 'group', groups: [{ slot: 'core', target: 6 }] },
            legs: [
              {
                slot: 'core',
                exercise_id: 'plank',
                exercise_name: 'Gainage',
                muscle_primary: 'abdominaux',
                rep_weight: 1,
                target: 0,
                count_mode: 'sets',
                hold: true,
                sets: [{ date: D0, reps: 40, weight: null }],
              },
            ],
          },
        ];
        s.loaded = true;
        s.fetchMine = async () => s.list;
        const ch = useChallengesStore() as unknown as Record<string, unknown>;
        ch.fetchMine = async () => [];
        ch.fetchAchievements = async () => undefined;
        ch.unlock = async () => undefined;
        (useCharacterStore() as unknown as Record<string, unknown>).fetchMine = async () => undefined;
      };
      const state = { hold: '', reps: '', secs: '' };
      const err = await mountIt(Page, {}, undefined, seed, at, undefined, async (host) => {
        await settle();
        (host.querySelector('[data-test="n-plank"]')!.closest('button') as HTMLElement).click();
        await settle();
        (host.querySelector('[data-test="hist-hold-row"]') as HTMLElement).click();
        await settle();
        const dlg = (sel: string) => host.querySelector(sel)?.closest('q-dialog');
        state.hold = dlg('.hse-card')?.getAttribute('model-value') ?? '';
        state.reps = dlg('.setlog-card')?.getAttribute('model-value') ?? '';
        state.secs = (host.querySelector('[data-test="hold-edit-sec"]') as HTMLInputElement | null)?.value ?? '';
      });
      expect(err).toBeNull();
      expect(state.hold).toBe('true');
      expect(state.reps).toBe('false');
      expect(state.secs).toBe('40');
    },
    30_000,
  );

  it('ChallengesPage (onglet 🎯) : les groupes, sans « Générer une séance »', async () => {
    const { default: ChallengesPage } = await import('@/pages/ChallengesPage.vue');
    const seed = async () => {
      await seedCombo();
      const { useChallengesStore } = await import('@/stores/challenges');
      const { useCharacterStore } = await import('@/stores/character');
      const ch = useChallengesStore() as unknown as Record<string, unknown>;
      ch.fetchMine = async () => [];
      ch.fetchAchievements = async () => undefined;
      ch.unlock = async () => undefined;
      (useCharacterStore() as unknown as Record<string, unknown>).fetchMine = async () => undefined;
    };
    let out = '';
    expect(
      await mountIt(ChallengesPage, {}, undefined, seed, '/?mode=combo', (h) => (out = h), settle),
    ).toBeNull();
    expect(out).toContain('3 / 6 séries');
    expect(out).toContain('data-test="group-push"');
    expect(visible(out)).not.toContain('Générer une séance');
    expect(visible(out)).not.toMatch(/\d\/0 /);
  }, 30_000);

  it('ComboSessionPage : explique que la séance générée n’existe pas en mode groupe', async () => {
    const { default: ComboSessionPage } = await import('@/pages/ComboSessionPage.vue');
    let out = '';
    expect(
      await mountIt(
        ComboSessionPage,
        {},
        undefined,
        seedCombo,
        '/session/g1',
        (h) => (out = h),
        settle,
      ),
    ).toBeNull();
    expect(out).toContain('data-test="group-note"');
  }, 30_000);

  it('ComboOffDays : aujourd’hui indisponible → un bouton pour rouvrir le jour (v1.423.0)', async () => {
    const { logicalToday } = await import('@/lib/challenges');
    const today = logicalToday();
    const combo = {
      id: 'off-1',
      name: 'Défi 360',
      start_date: today,
      duration_days: 7,
      status: 'active',
      config: { mode: 'group', off_days: [{ date: today, mode: 'spread' }] },
      legs: [],
    };
    let out = '';
    expect(
      await mountIt(
        (await import('@/components/ComboOffDays.vue')).default,
        { combo },
        undefined,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toContain('data-test="offday-reopen"');
  }, 30_000);

  it('RootPage : l’accueil simplifié remplace l’accueil complet quand « Rester fort » est activé (v1.427.0)', async () => {
    const { useProfileStore } = await import('@/stores/profile');
    const { default: RootPage } = await import('@/pages/RootPage.vue');
    for (const on of [true, false]) {
      let out = '';
      expect(
        await mountIt(
          RootPage,
          {},
          undefined,
          async () => {
            (useProfileStore() as unknown as { profile: unknown }).profile = {
              identity: { name: 'Léa', birth_year: 1958 },
              preferences: { stay_strong: { on, place: 'maison' } },
            };
          },
          '/',
          (h) => (out = h),
        ),
      ).toBeNull();
      expect(out.includes('data-test="rf-start"')).toBe(on);
    }
  }, 30_000);
});

describe('vignette d’exécution : cliquable dès qu’il y a quelque chose à montrer', () => {
  const thumb = async (exerciseId: string) => {
    const { default: ExerciseDemo } = await import('@/components/ExerciseDemo.vue');
    let out = '';
    await mountIt(ExerciseDemo, { exerciseId, name: 'Exo' }, undefined, undefined, '/', (h) => {
      out = h;
    });
    return out;
  };
  it('avec photo, ou sans photo mais avec des étapes écrites', async () => {
    expect(await thumb('ex_bench_barbell')).toContain('exo-thumb');
    expect(await thumb('ex_wall_sit')).toContain('exo-thumb');
  });
  it('sans photo ni étapes : pas de bouton', async () => {
    expect(await thumb('ex_inconnu')).not.toContain('exo-thumb');
  });
});

describe('⤢ sur les tuiles de choix : voir sans choisir', () => {
  const zoom = async (exerciseId: string) => {
    const { default: ExerciseZoom } = await import('@/components/ExerciseZoom.vue');
    let out = '';
    await mountIt(ExerciseZoom, { exerciseId, name: 'Exo' }, undefined, undefined, '/', (h) => {
      out = h;
    });
    return out;
  };
  it('bouton quand il y a quelque chose à montrer, rien sinon', async () => {
    expect(await zoom('ex_wall_sit')).toContain('zoom-ex_wall_sit');
    expect(await zoom('ex_inconnu')).not.toContain('<button');
  });
  it('dans une famille, toucher ⤢ ne choisit pas l’exercice', async () => {
    const { default: ExerciseFamily } = await import('@/components/ExerciseFamily.vue');
    const picked: string[] = [];
    await mountIt(
      ExerciseFamily,
      {
        famKey: 'k',
        label: 'Pompes',
        ladder: false,
        steps: [{ id: 'ex_wall_sit', name: 'Chaise', step: null }],
        selected: ['ex_wall_sit'],
        onPick: (id: string) => picked.push(id),
      },
      undefined,
      undefined,
      '/',
      undefined,
      (host) => {
        (host.querySelector('[data-test="zoom-ex_wall_sit"]') as HTMLButtonElement).click();
        expect(picked).toEqual([]);
        (host.querySelector('[data-test="step-ex_wall_sit"]') as HTMLButtonElement).click();
      },
    );
    expect(picked).toEqual(['ex_wall_sit']);
  });
});

describe('🕳️ la fiche du Gouffre', () => {
  const H = 3600_000;
  const T0 = Date.UTC(2026, 11, 1, 8);
  /** Une carte réglée après `hours` heures de camp des trois premiers champions sur six. */
  async function camp(hours: number, t0 = T0, legMs = 0) {
    const { createMap } = await import('@/lib/expedition');
    const { archipelOn } = await import('@/lib/archipelago');
    const { changeGouffreTeam, tickGouffre, withGouffre } = await import('@/lib/gouffre');
    const { refChampionAdv } = await import('@/lib/caravan');
    const advs = [0, 1, 2, 0, 1, 2].map((slot, i) => ({
      ...refChampionAdv(30, slot),
      id: `c${i}`,
      name: `Champion ${i}`,
    }));
    const kit = { advGear: [] };
    const at = (now: number, roster: typeof advs) => ({
      now,
      advs: roster,
      hurtMs: 0, pantheonLevel: 40, heroLevel: 40 });
    const t = tickGouffre(createMap(42, t0, 30, 3, undefined, archipelOn(3)), 30, kit, at(t0, advs));
    const sent = changeGouffreTeam(
      t.map.archipel!.gouffre!.run!,
      t.advs,
      [],
      t.advs.slice(0, 3).map((adv) => ({ adv, legMs })),
      kit,
      at(t0, advs),
    );
    const now = t0 + hours * H;
    const end = tickGouffre(withGouffre(t.map, sent.run), 30, kit, at(now, sent.advs as typeof advs));
    return { now, row: { ...ROW, adventurers: end.advs, expedition_map: end.map } };
  }

  it('dit l’étage, pourquoi l’équipe est arrêtée, et la sélection survit au tick de la carte', async () => {
    const { default: GouffreSheet } = await import('@/components/GouffreSheet.vue');
    const { useCharacterStore } = await import('@/stores/character');
    const { nextTick: tick } = await import('vue');
    const { now, row } = await camp(60);
    const floor = row.expedition_map.archipel!.gouffre!.run!.floor;
    let out = '';
    const err = await mountIt(
      GouffreSheet,
      { modelValue: true, now },
      row,
      undefined,
      '/',
      (h) => (out = h),
      async (host) => {
        const txt = (k: string) => host.querySelector(`[data-test="${k}"]`)!.textContent!;
        expect(txt('gf-floor')).toBe(String(floor));
        expect(txt('gf-status')).toContain('À l’arrêt');
        expect(txt('gf-go')).toContain('Choisis');
        for (const m of host.querySelectorAll<HTMLButtonElement>('[data-test="gf-mate"]')) m.click();
        await tick();
        host.querySelector<HTMLButtonElement>('.gf-pick button')!.click();
        await tick();
        expect(txt('gf-go')).toContain('Relever (1)');
        // Un tick remplace la ligne sans changer de Gouffre.
        const char = useCharacterStore() as unknown as { row: typeof row };
        const map = row.expedition_map;
        char.row = {
          ...row,
          expedition_map: {
            ...map,
            archipel: {
              ...map.archipel!,
              gouffre: { ...map.archipel!.gouffre!, run: { ...map.archipel!.gouffre!.run! } },
            },
          },
        };
        await tick();
        await tick();
        expect(txt('gf-go')).toContain('Relever (1)');
      },
    );
    expect(err).toBeNull();
    expect(out).toContain('rentre');
  });

  it('🎁 un coffre touché dit son lot en toutes lettres ; un rappel n’est pas « personne n’est descendu »', async () => {
    const { default: GouffreSheet } = await import('@/components/GouffreSheet.vue');
    const { withGouffre } = await import('@/lib/gouffre');
    const { nextTick: tick } = await import('vue');
    const { now, row } = await camp(8);
    const run = { ...row.expedition_map.archipel!.gouffre!.run!, team: [] };
    const recalled = { ...row, expedition_map: withGouffre(row.expedition_map, run) };
    const err = await mountIt(
      GouffreSheet,
      { modelValue: true, now },
      recalled,
      undefined,
      '/',
      undefined,
      async (host) => {
        const txt = (k: string) => host.querySelector(`[data-test="${k}"]`)!.textContent!;
        expect(txt('gf-status')).toContain('Les 8 étages franchis restent acquis');
        expect(txt('gf-lot')).toMatch(/étage 10.*Or × \d/);
        expect(txt('gf-lot')).toContain('boîte 📬');
        host.querySelectorAll<HTMLButtonElement>('[data-test="gf-chest"]')[2]!.click();
        await tick();
        expect(txt('gf-lot')).toMatch(/étage 15.*Sel de cendres × 1.*Runes multicolores × 1/);
      },
    );
    expect(err).toBeNull();
  });

  it('🥾 la carte trace l’équipe EN MARCHE vers le Gouffre, et plus rien une fois arrivée', async () => {
    const { default: ExpeditionMapPage } = await import('@/pages/ExpeditionMapPage.vue');
    const trails = async (legMs: number) => {
      const { row } = await camp(0, Date.now() - 60_000, legMs);
      let n = -1;
      const err = await mountIt(
        ExpeditionMapPage,
        {},
        row,
        undefined,
        '/',
        undefined,
        (host) => (n = host.querySelectorAll('line.trail.van.reinf').length),
      );
      expect(err).toBeNull();
      return n;
    };
    // Un départ = un tracé aller en deux parts (fait, à faire).
    expect(await trails(2 * H)).toBe(2);
    expect(await trails(0)).toBe(0);
  }, 60_000);

  it('le rejeu d’un gardien dit l’étage et part des PV d’entrée', async () => {
    const { default: RiftStage } = await import('@/components/RiftStage.vue');
    const { buildRiftStage, riftStageInputOf } = await import('@/lib/riftStage');
    const { gouffreReplay } = await import('@/lib/gouffre');
    const { row } = await camp(10);
    const run = row.expedition_map.archipel!.gouffre!.run!;
    const party = gouffreReplay(run)!;
    let out = '';
    expect(
      await mountIt(
        RiftStage,
        {
          stage: buildRiftStage(riftStageInputOf(party)!, 7),
          level: run.level,
          hero: null,
          cast: [{ kind: 'champion' as const, name: 'Léa', emoji: '⚔️', championId: null }],
          floor: party.rift!.floor,
        },
        undefined,
        undefined,
        '/',
        (h) => (out = h),
      ),
    ).toBeNull();
    expect(out).toContain(`étage ${party.rift!.floor}`);
  });
});
