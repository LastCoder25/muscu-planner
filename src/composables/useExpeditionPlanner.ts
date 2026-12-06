import { computed, ref, watch, type ComputedRef, type Ref } from 'vue';
import { useQuasar } from 'quasar';
import { useAuthStore } from '@/stores/auth';
import { useCharacterStore } from '@/stores/character';
import { advGearRoles } from '@/lib/advGear';
import { advXpRoom, type Adventurer } from '@/lib/adventurers';
import {
  heroPartyCombatant,
  missionXpFor,
  partyAllies,
  type EscortKit,
  type PartyHero,
} from '@/lib/caravan';
import { combatPowerRaw, type Combatant } from '@/lib/combat';
import { deployAnchors, legFromSpot, readyGarrisons } from '@/lib/controlRoutes';
import {
  dwellMsFor,
  HARVEST_TYPES,
  isWarbandPoi,
  poiEmo,
  poiForceOf,
  poiLabel,
  type Poi,
} from '@/lib/expedition';
import { mapOutpostLevel } from '@/lib/archipelago';
import { buildDeploymentAsync } from '@/lib/deployPlan';
import {
  parseModes,
  planInPasses,
  planQuestTrips,
  plannedTripMin,
  toggleMode as toggleModeIn,
  withoutEngaged,
  type PlanMode,
  type PlannedTrip,
  type PlanDeps,
  type PlanUnit,
  type QuestSpec,
  type QuestTrip,
} from '@/lib/expeditionPlanner';
import { heroPostOf, heroSeatOf } from '@/lib/islandConquest';
import { QUESTS, questLines } from '@/lib/vocation';
import { type DeployUnit } from '@/lib/mapDeployment';
import {
  partyHeroBlocker,
  partyLegMin,
  partySendBlocker,
  plannedMeet,
  supplyTarget,
  usefulSupplies,
} from '@/lib/party';
import { FORECAST_SAMPLES, partyWinChance } from '@/lib/partyForecast';
import { healableForDeploy, type BaseState } from '@/lib/raid';
import { riftsByUrgency, withRiftCut } from '@/lib/rift';
import { SUPPLIES, SUPPLY_IDS, type SupplyId } from '@/lib/supplies';

type R<T> = Readonly<Ref<T>> | ComputedRef<T>;

/** Ce que la carte connaît déjà et que le planificateur lit. */
export interface PlannerCtx {
  /** Les lieux qu'on peut proposer (la page les filtre : visibles, libres, attaquables). */
  targets: R<Poi[]>;
  /** Les champions libres à la base. */
  freeStable: R<Adventurer[]>;
  now: R<number>;
  coarseNow: R<number>;
  heroLevel: R<number>;
  progressionLevel: R<number>;
  fighter: R<Combatant>;
  heroHealIn: R<number>;
  outpostBuilt: R<boolean>;
  travelMult: R<number>;
  roadCtx: R<EscortKit>;
  base: R<BaseState | null>;
  /** Le plafond d'engagement du Panthéon. */
  cap: R<number>;
  settleDueSiege: () => Promise<void>;
}

/** Taille d'équipe au plus essayée : au-delà, une proposition n'a plus de sens (tanière). */
const MAX_TEAM = 8;
const THRESHOLD_KEY = 'muscu:planner:threshold';
const MODE_KEY = 'muscu:planner:mode';
const SUPPLY_KEY = 'muscu:planner:supplies';
const AUTO_KEY = 'muscu:planner:autolaunch';
const CONTROLS_KEY = 'muscu:planner:controls';
const ARMIES_KEY = 'muscu:planner:armies';
const QUESTS_KEY = 'muscu:planner:quests';

/** 🕳️ Mode « Failles » : seulement les failles, la plus urgente d'abord ; 💰 mode « Récoltes » :
 *  seulement les lieux de récolte ; sinon tous les lieux. */
const planTargets = (pois: Poi[], mode: PlanMode): Poi[] =>
  // ⚔️ Les armées en marche et 🏰 les points ennemis n'ont QUE leur priorité : les autres modes
  // les laissent (ils passeraient sinon deux fois, ou hors de l'ordre voulu).
  mode === 'armies'
    ? pois.filter(isWarbandPoi)
    : mode === 'controls'
      ? pois.filter((p) => p.type === 'control')
      : (mode === 'rifts'
          ? riftsByUrgency(pois)
          : mode === 'harvest'
            ? pois.filter((p) => HARVEST_TYPES.has(p.type))
            : pois
        ).filter((p) => p.type !== 'control' && !isWarbandPoi(p));

/** Les priorités mémorisées. ⚠️ Avant, « armées en marche » et « points ennemis » étaient deux
 *  pastilles à part (clés `armies` / `controls`) : une pastille allumée devient la priorité
 *  correspondante, EN TÊTE (armées d'abord, puis points), puis la clé est éteinte — une seule fois. */
function initialModes(): PlanMode[] {
  const modes = parseModes(readStr(MODE_KEY));
  const legacy: PlanMode[] = [];
  if (readStr(ARMIES_KEY) === '1' && !modes.includes('armies')) legacy.push('armies');
  if (readStr(CONTROLS_KEY) === '1' && !modes.includes('controls')) legacy.push('controls');
  save(ARMIES_KEY, '0');
  save(CONTROLS_KEY, '0');
  if (!legacy.length) return modes;
  const merged = [...legacy, ...modes];
  save(MODE_KEY, merged.join(','));
  return merged;
}

function readNum(key: string, def: number): number {
  try {
    const v = Number(localStorage.getItem(key));
    return Number.isFinite(v) && v > 0 ? v : def;
  } catch {
    return def;
  }
}
function readStr(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function save(key: string, v: string) {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* navigation privée : sans mémoire */
  }
}

/** 🧭 Un déplacement proposé : des champions (et/ou le héros) d'un endroit vers un autre. */
export interface RepoMoveRow {
  key: string;
  /** D'où ils partent (null = la base). */
  from: Poi | null;
  /** Où ils vont (null = la base). */
  to: Poi | null;
  advs: Adventurer[];
  hero: boolean;
  /** Le plus long des trajets du groupe (minutes). */
  min: number;
}
/** 🧭 Un endroit de la répartition et ceux qui s'y trouveront. */
export interface RepoTeamRow {
  key: string;
  /** null = la base. */
  spot: Poi | null;
  advs: Adventurer[];
  hero: boolean;
  /** ⏳ Ceux qui y sont déjà attendus et qu'on ne bouge pas (ids ; héros compris). */
  fixed: Set<string>;
}
/** 🧭 Ce qui manque pour une répartition complète. */
export interface RepoMissing {
  hero: boolean;
  advs: Adventurer[];
}

export interface PlannerRow {
  key: string;
  poi: Poi;
  /** Champions de l'équipe (héros non compris). */
  advs: Adventurer[];
  hero: boolean;
  /** `null` = la base ; sinon le point tenu d'où part la sortie. */
  from: Poi | null;
  /** ⚔️ Attaque COMBINÉE : un groupe par point de départ (`null` = un seul endroit, `from`). */
  wings: { from: Poi | null; advs: Adventurer[]; hero: boolean }[] | null;
  win: number;
  tripMin: number;
  xp: number;
  /** 🎒 Les consommables emportés (déjà comptés dans le 🎯 % et le trajet). */
  supplies: SupplyId[];
  /** 🪄 La priorité qui a fait proposer ce départ (absente d'une vague relancée). */
  mode?: PlanMode;
  /** 🎖️ La quête que ce départ fait avancer (champion en tête, sans le héros). */
  quest?: string;
}

/**
 * 🪄 LE PLANIFICATEUR SUR LA CARTE : réglages (seuil, optimisation, garnisons, héros),
 * calcul par morceaux (le navigateur garde la main), et lancement — un départ ou tous.
 * ⚠️ Lancer passe par `char.sendParty`, LE chemin d'envoi de l'écran : mêmes refus, même
 * pronostic. Le planificateur propose, le store décide.
 */
export function useExpeditionPlanner(ctx: PlannerCtx) {
  const $q = useQuasar();
  const auth = useAuthStore();
  const char = useCharacterStore();

  const threshold = ref(Math.min(99, Math.max(50, readNum(THRESHOLD_KEY, 90))));
  /** 🪄 Les priorités, dans l'ordre cliqué (1 à 3) : la première est servie d'abord, la suivante
   *  avec ce qui reste. Ancienne préférence (une seule valeur) lue telle quelle. */
  const modes = ref<PlanMode[]>(initialModes());
  /** 👥 TOUT LE MONDE PART (demandé : « enlève Qui peut partir, on envoie tout le monde ») : le héros
   *  s'il est libre, et les champions en garnison prêts. Plus de réglage — ces deux valeurs restent
   *  des refs fixes que le calcul et l'écran lisent. */
  const withGarrisons = ref(true);
  const withHero = ref(true);
  /** 🎖️ Faire avancer les QUÊTES personnelles des champions (carnet de vocation) : pour chaque quête
   *  non terminée, le champion part EN TÊTE, sans le héros, sur le lieu qui compte le plus proche.
   *  Éteint par défaut : ces champions ne servent plus au plan ordinaire. */
  const withQuests = ref(readStr(QUESTS_KEY) === '1');
  watch(withQuests, (v) => save(QUESTS_KEY, v ? '1' : '0'));
  /** Les cibles du calcul : celles de la page, moins les points ennemis et les armées en marche
   *  tant que leur priorité n'est pas choisie. 🏰 Prendre un point POSTE des champions en
   *  garnison, et ⚔️ une armée avance pendant qu'on la rejoint (le rendez-vous change à chaque
   *  minute) : deux choix qu'on ne fait pas à la place du joueur — d'où des priorités à choisir. */
  const targets = computed(() =>
    ctx.targets.value.filter(
      (p) =>
        (modes.value.includes('controls') || p.type !== 'control') &&
        (modes.value.includes('armies') || !isWarbandPoi(p)),
    ),
  );
  watch(threshold, (v) => save(THRESHOLD_KEY, String(v)));
  watch(modes, (v) => save(MODE_KEY, v.join(',')));
  function toggleMode(id: PlanMode) {
    modes.value = toggleModeIn(modes.value, id);
  }
  /** 🚀 Lancer les expéditions DÈS QU'ELLES SONT CALCULÉES, sans relecture (demandé). Éteint par
   *  défaut : un départ n'est pas annulable. ⚠️ Ce n'est pas un réglage de calcul : le changer
   *  n'efface pas la proposition (il n'est pas dans le `reset`). */
  const autoLaunch = ref(readStr(AUTO_KEY) === '1');
  watch(autoLaunch, (v) => save(AUTO_KEY, v ? '1' : '0'));
  /** 🎒 Les consommables que le joueur AUTORISE dans les simulations (demandé : « pouvoir
   *  rajouter des consommables sur les simulations d'optimisation des expéditions »). Rien par
   *  défaut : on ne dépense jamais un objet que le joueur n'a pas choisi d'engager. */
  const allowedSupplies = ref<SupplyId[]>(
    (readStr(SUPPLY_KEY) ?? '')
      .split(',')
      .filter((id): id is SupplyId => (SUPPLY_IDS as readonly string[]).includes(id)),
  );
  watch(allowedSupplies, (v) => save(SUPPLY_KEY, v.join(',')));
  /** Le stock emportable (consommables de VOYAGE en stock), tuile par tuile. Un consommable
   *  qui ne part pas en voyage (sceau, boost, tome) n'y figure pas : il ne sert à aucune
   *  simulation. */
  const supplyStock = computed(() => {
    const stock = char.row?.supplies ?? {};
    return SUPPLY_IDS.filter((id) => SUPPLIES[id].voyage && (stock[id] ?? 0) > 0).map((id) => ({
      id,
      def: SUPPLIES[id],
      n: stock[id]!,
      on: allowedSupplies.value.includes(id),
    }));
  });
  function toggleSupply(id: SupplyId) {
    allowedSupplies.value = allowedSupplies.value.includes(id)
      ? allowedSupplies.value.filter((x) => x !== id)
      : [...allowedSupplies.value, id];
  }

  const running = ref(false);
  const progress = ref(0);
  const rows = ref<PlannerRow[] | null>(null);
  const unreachable = ref<Poi[]>([]);
  /** 🔎 Pourquoi une priorité « points ennemis » ou « armées » n'a rien proposé : chaque lieu choisi
   *  que personne n'atteint au seuil, avec la MEILLEURE chance de l'équipe la plus forte
   *  (`null` = aucune équipe ne peut y partir). Sans ça, un départ automatique restait muet. */
  const fixedMiss = ref<{ id: string; text: string }[]>([]);
  const launching = ref<string | null>(null);
  /** 🚀 Où en est un lancement groupé (`null` hors lancement). */
  const sending = ref<{ done: number; total: number } | null>(null);
  /** ✅ Combien sont parties quand il ne reste plus rien à lancer (la ligne qui le dit). */
  const sentCount = ref(0);
  // Deux calculs indépendants (deux panneaux sur la carte) : chacun son compteur.
  let run = 0;
  let repoRun = 0;

  const heroObj = (): PartyHero => ({
    name: char.row?.pseudo ?? 'Toi',
    level: ctx.heroLevel.value,
    combatant: ctx.fighter.value,
  });
  /** Le héros peut-il partir (hors filon, vérifié lieu par lieu) ? */
  const heroFree = computed(
    () =>
      !partyHeroBlocker({
        onExpedition: char.heroEngaged,
        healMs: ctx.heroHealIn.value,
        outpost: ctx.outpostBuilt.value,
        poi: null,
      }),
  );

  /** Combien partiraient : la base, les garnisons prêtes (si on les inclut), le héros. */
  const poolInfo = computed(() => {
    let garrison = 0;
    for (const ready of readyGarrisons(
      char.row?.expedition_map,
      char.advList,
      ctx.now.value,
    ).values())
      garrison += ready.length;
    return { base: ctx.freeStable.value.length, garrison };
  });
  /** 🪄 Au moins un effectif hors milicien disponible (2026-10-11, demandé) : le héros, un
   *  champion à la base ou dans une garnison prête. Sinon le planificateur n'a personne à
   *  envoyer. ⚠️ Compte les garnisons même si l'option est décochée : on peut la cocher. */
  const anyForceFree = computed(
    () => heroFree.value || poolInfo.value.base + poolInfo.value.garrison > 0,
  );

  /** `launch` : envoyer le plan sans relecture, cette fois seulement (relance rapide). ⚠️ Un booléen, pas
   *  un objet : `compute` sert de gestionnaire de clic, qui lui passerait l'événement. */
  async function computePlan(launch: boolean) {
    const me = ++run;
    running.value = true;
    progress.value = 0;
    rows.value = null;
    unreachable.value = [];
    fixedMiss.value = [];
    sentCount.value = 0;
    /** 🚀 En départ automatique, la proposition ne passe JAMAIS par la liste. */
    let auto: PlannerRow[] | null = null;
    try {
      const now = ctx.coarseNow.value;
      const map = char.row?.expedition_map;
      const road = ctx.roadCtx.value;
      const base = ctx.base.value;
      const byId = new Map<string, Adventurer>();
      const points = new Map<string, Poi>();
      const power = (a: Adventurer) => combatPowerRaw(partyAllies([a], road, null)[0]!.combatant);
      const units: PlanUnit[] = [];
      for (const a of ctx.freeStable.value) {
        byId.set(a.id, a);
        units.push({ id: a.id, hero: false, origin: 'base', power: power(a) });
      }
      if (withGarrisons.value)
        for (const [pid, ready] of readyGarrisons(map, char.advList, ctx.now.value)) {
          const p = map?.pois.find((q) => q.id === pid);
          if (!p) continue;
          points.set(pid, p);
          for (const a of ready) {
            byId.set(a.id, a);
            units.push({ id: a.id, hero: false, origin: pid, power: power(a) });
          }
        }
      const hero = withHero.value && heroFree.value ? heroObj() : null;
      if (hero) {
        const post = heroPostOf(map);
        if (post) points.set(post.id, post);
        units.push({
          id: '__hero',
          hero: true,
          origin: post?.id ?? 'base',
          power: combatPowerRaw(heroPartyCombatant(hero)),
        });
      }
      const advsOf = (us: PlanUnit[]) => us.filter((u) => !u.hero).map((u) => byId.get(u.id)!);
      const hasHero = (us: PlanUnit[]) => us.some((u) => u.hero);
      /** L'équipe, groupe par groupe (un par point de départ). */
      const groupsOf = (us: PlanUnit[]) => {
        const by = new Map<string, PlanUnit[]>();
        for (const u of us) by.set(u.origin, [...(by.get(u.origin) ?? []), u]);
        return [...by];
      };
      const targetsOf = (m: PlanMode) => planTargets(targets.value, m);
      /** Le trajet de chaque groupe de l'équipe (un par point de départ), depuis chez lui. */
      const legOfsOf = (us: PlanUnit[], kit: readonly string[]) =>
        groupsOf(us).map(([origin, g]) => {
          const advs = advsOf(g);
          const legOf = (p: Poi) =>
            partyLegMin(p, advs, {
              hero: hasHero(g),
              travelMult: ctx.travelMult.value,
              gearSpeed: advGearRoles(advs, road.advGear).speed,
              supplies: kit as readonly SupplyId[],
            });
          const from = points.get(origin);
          return from ? (p: Poi) => legFromSpot(p, from, legOf) : legOf;
        });
      // La barre couvre l'ensemble des passes : jamais de retour à 0 entre deux.
      const total = Math.max(
        1,
        modes.value.reduce((s, m) => s + targetsOf(m).length * 6, 0),
      );
      let done = 0;
      // 🎒 Le stock des consommables autorisés : jamais plus que ce qu'on possède.
      const owned = char.row?.supplies ?? {};
      const stock: Record<string, number> = {};
      for (const r of supplyStock.value) if (r.on) stock[r.id] = owned[r.id] ?? 0;
      const sup = (kit: readonly string[]) => kit as readonly SupplyId[];
      const deps: PlanDeps<Poi> = {
        fits: (t, us) => {
          const h = hasHero(us);
          if (h && partyHeroBlocker({ onExpedition: false, healMs: 0, outpost: true, poi: t }))
            return false;
          if (partySendBlocker(withRiftCut(t, base), advsOf(us).length, h, ctx.cap.value, 1, now))
            return false;
          // ⚔️ Une armée en marche : « trop tard » = le store refuserait ce départ.
          return !plannedMeet(t, now, legOfsOf(us, [])).late;
        },
        // 🎒 Les consommables autorisés qui SERVENT là (le planificateur n'en retient que le
        // minimum, et seulement si l'effectif ne passe pas le seuil)
        // (`usefulSupplies`, la règle de la tuile grisée et du refus du store).
        kit: (t, us, avail) =>
          usefulSupplies(
            sup(avail),
            supplyTarget(withRiftCut(t, base), hasHero(us), advsOf(us).length),
          ),
        win: (t, us, kit) =>
          partyWinChance(
            withRiftCut(t, base),
            advsOf(us),
            { ...road, supplies: [...sup(kit)] },
            hasHero(us) ? hero : null,
            now,
            FORECAST_SAMPLES,
          ),
        // ⚔️ Plusieurs points de départ (attaque combinée) : chaque groupe à son pas, depuis
        // chez lui ; tout le monde arrive ensemble, donc l'aller-retour du plus lent.
        // ⚔️ Une armée en marche : l'aller est celui du RENDEZ-VOUS (`plannedMeet`), pas du lieu
        // où on l'a vue ; le retour vaut l'aller.
        tripMin: (t, us, kit) =>
          plannedTripMin(
            [2 * plannedMeet(t, now, legOfsOf(us, kit)).min],
            dwellMsFor(t, advsOf(us).length),
          ),
        // 🧑‍✈️ Seule l'XP que chacun peut ENCORE prendre (`advXpRoom`) : un champion qui a
        // rattrapé le héros n'apprend plus rien, le mode « XP » ne doit pas le compter.
        xp: (t, us) => {
          const team = advsOf(us);
          const got = missionXpFor(
            team,
            t,
            true,
            {},
            char.pantheonLevel,
            hasHero(us),
            null,
            char.heroLevel,
          );
          return team.reduce(
            (s, a) => s + Math.min(got[a.id] ?? 0, advXpRoom(a, char.heroLevel)),
            0,
          );
        },
      };
      // 🎖️ La passe « quêtes » d'abord : le champion de chaque quête part EN TÊTE, sans le héros ;
      // ceux qui partent et les lieux pris sortent du plan ordinaire.
      let questTrips: QuestTrip<Poi>[] = [];
      if (withQuests.value) {
        const specs: QuestSpec<Poi>[] = [];
        for (const [id, adv] of byId)
          for (const ql of questLines(adv)) {
            const q = QUESTS.find((x) => x.id === ql.id);
            if (ql.done || !q) continue;
            specs.push({
              unitId: id,
              maxEscort: q.maxEscort,
              label: `${q.emoji} ${q.label}`,
              // La faction se lit comme le rapport la porte (`poiForceOf`) ; sans faction : tout.
              matches: (t) =>
                q.types.includes(t.type) && (!q.faction || poiForceOf(t)?.faction === q.faction),
            });
          }
        // Les plus avancées d'abord : on termine ce qui est commencé.
        const wins = (id: string) =>
          Math.max(0, ...questLines(byId.get(id)!).map((l) => (l.done ? -1 : l.wins)));
        specs.sort((a, b) => wins(b.unitId) - wins(a.unitId));
        questTrips = await planQuestTrips(targets.value, units, specs, {
          threshold: threshold.value / 100,
          deps,
          cancelled: () => me !== run,
          pause: async () => {
            await new Promise((r) => setTimeout(r, 0));
          },
        });
      }
      const questers = new Set(questTrips.flatMap((t) => t.units.map((u) => u.id)));
      const questTargets = new Set(questTrips.map((t) => t.target.id));
      const rest = units.filter((u) => !questers.has(u.id));
      const res = await planInPasses(rest, {
        modes: modes.value,
        targetsOf: (m: PlanMode) => targetsOf(m).filter((t) => !questTargets.has(t.id)),
        threshold: threshold.value / 100,
        maxTeam: MAX_TEAM,
        stock,
        cancelled: () => me !== run,
        // ⚔️ Des garnisons en jeu : une équipe peut se réunir de plusieurs endroits.
        combined: withGarrisons.value,
        pause: async () => {
          done++;
          progress.value = Math.min(0.95, done / total);
          await new Promise((r) => setTimeout(r, 0));
        },
        deps,
      });
      if (!res || me !== run) return;
      // Les voyages de quête passent en tête du plan (priorité « Lieux » pour l'étiquette).
      const allTrips: (PlannedTrip<Poi> & { quest?: string })[] = [...questTrips, ...res.trips];
      const allModes: PlanMode[] = [...questTrips.map((): PlanMode => 'events'), ...res.tripModes];
      const built: PlannerRow[] = allTrips.map((tr, i) => ({
        mode: allModes[i]!,
        ...(tr.quest ? { quest: tr.quest } : {}),
        key: `${tr.target.id}|${tr.units.map((u) => u.id).join(',')}`,
        poi: tr.target,
        advs: advsOf(tr.units),
        hero: hasHero(tr.units),
        from: points.get(tr.units[0]!.origin) ?? null,
        wings:
          groupsOf(tr.units).length > 1
            ? groupsOf(tr.units).map(([origin, g]) => ({
                from: points.get(origin) ?? null,
                advs: advsOf(g),
                hero: hasHero(g),
              }))
            : null,
        win: tr.win,
        tripMin: tr.tripMin,
        xp: Math.round(tr.xp),
        supplies: [...sup(tr.kit)],
      }));
      unreachable.value = res.unreachable;
      // 🔎 Les lieux qu'une PRIORITÉ choisie visait et que personne n'atteint : on dit pourquoi.
      const strongest = [...rest].sort((a, b) => b.power - a.power);
      fixedMiss.value = res.unreachable
        .filter((t) => t.type === 'control' || isWarbandPoi(t))
        .map((t) => {
          let best: number | null = null;
          for (let k = Math.min(MAX_TEAM, strongest.length); k >= 1; k--) {
            const team = strongest.slice(0, k);
            if (!deps.fits(t, team)) continue;
            best = deps.win(t, team, []) ?? 1;
            break;
          }
          const name = `${poiEmo(t)} ${poiLabel(t)} (niv. ${t.level})`;
          return {
            id: t.id,
            text:
              best === null
                ? `${name} : aucune équipe ne peut y partir`
                : `${name} : ta meilleure équipe n'a que ${Math.round(best * 100)} % de chances`,
          };
        });
      progress.value = 1;
      if ((autoLaunch.value || launch) && built.length && !launching.value) auto = built;
      else rows.value = built;
    } finally {
      if (me === run) running.value = false;
    }
    // 🚀 Départ automatique : APRÈS la fin du calcul (le panneau n'est plus « en calcul »), et
    // seulement si ce calcul est toujours le dernier (un réglage changé entre-temps l'annule).
    if (auto && me === run) await launchAllAuto(auto, me);
    // 🔎 En départ automatique il n'y a pas de liste où lire la note : on le dit ici.
    if ((autoLaunch.value || launch) && me === run && fixedMiss.value.length)
      $q.notify({
        type: 'warning',
        message: `Priorité sans départ — hors de portée à ${threshold.value} % : ${fixedMiss.value
          .map((m) => m.text)
          .join(' · ')}`,
        timeout: 9000,
      });
  }

  /**
   * 🧭 RÉPARTIR TOUT L'EFFECTIF SUR LA CARTE — SANS RÉGLAGE (refonte 2026-10-14, demandé :
   * « quand je fais auto, ça me répartit les effectifs au mieux »). Les plus forts là où ils
   * rejoignent le plus vite n'importe quel point de l'île en attaque combinée — seul objectif.
   * On part de ZÉRO : lieux vidés, tout le monde redispatché (cf. `mapDeployment.ts`) — sauf ceux
   * qu'on ne peut pas bouger (en route, à l'infirmerie, en sortie : `deployAnchors`), comptés là
   * où ils seront ; la répartition se fait autour d'eux (2026-10-15, demandé). La défense des
   * lieux, ce sont les miliciens. Le héros est déplacé s'il est libre. Il n'attaque rien.
   */
  const repoTeams = ref<RepoTeamRow[] | null>(null);
  const repoMoves = ref<RepoMoveRow[]>([]);
  const repoRunning = ref(false);

  /** Qui n'est pas disponible (en route, à l'infirmerie…) : la répartition l'ignorerait. */
  const repoMissing = computed<RepoMissing>(() => {
    const ok = new Set(ctx.freeStable.value.map((a) => a.id));
    for (const ready of readyGarrisons(
      char.row?.expedition_map,
      char.advList,
      ctx.now.value,
    ).values())
      for (const a of ready) ok.add(a.id);
    return { hero: !heroFree.value, advs: char.advList.filter((a) => !ok.has(a.id)) };
  });

  /** 🏥 Ceux qu'un soin d'urgence rendrait disponibles pour la répartition, et son prix. */
  const repoHealable = computed(() => {
    const h = healableForDeploy(char.advList, ctx.now.value, ctx.heroLevel.value);
    const gold = char.row?.gold ?? 0;
    return { ...h, gold, afford: gold >= h.cost };
  });

  /**
   * 🏥 SOIGNER PUIS RÉPARTIR (2026-10-15, demandé : « s'il accepte, on les soigne en payant avec
   * l'or s'il en a suffisamment, et on les répartit ; s'il refuse, on les laisse à
   * l'infirmerie »). Le soin passe par `char.healAdventurers`, le geste de l'Infirmerie (mêmes
   * prix, même refus faute d'or). Soignés à `ctx.now` : la carte les voit libres aussitôt.
   */
  async function healThenRepartir() {
    const uid = auth.user?.id;
    const h = repoHealable.value;
    if (!uid || !h.advs.length) return repartir();
    try {
      await char.healAdventurers(
        uid,
        h.advs.map((a) => a.id),
        ctx.now.value,
        ctx.heroLevel.value,
      );
    } catch (e) {
      $q.notify({ type: 'negative', message: e instanceof Error ? e.message : String(e) });
      return;
    }
    await repartir();
  }

  async function repartir() {
    const me = ++repoRun;
    repoRunning.value = true;
    repoTeams.value = null;
    repoMoves.value = [];
    try {
      // Le navigateur garde la main avant le calcul.
      await new Promise((r) => setTimeout(r, 0));
      if (me !== repoRun) return;
      const map = char.row?.expedition_map;
      const road = ctx.roadCtx.value;
      const garrisons = readyGarrisons(map, char.advList, ctx.now.value);
      // ⏳ Ceux qu'on ne peut pas bouger restent là où ils seront : on place les autres autour.
      const ready = new Set(ctx.freeStable.value.map((a) => a.id));
      for (const list of garrisons.values()) for (const a of list) ready.add(a.id);
      const out = await buildDeploymentAsync({
        map,
        atBase: ctx.freeStable.value,
        garrisons,
        fixed: deployAnchors(map, char.advList, ready),
        hero: {
          party: heroObj(),
          // 🧝 Là où il a SA PLACE (posté, en route, ou en sortie qui la lui garde) : elle compte.
          loc: heroSeatOf(map)?.id ?? 'base',
          ...(heroFree.value ? {} : { fixed: true }),
        },
        road,
        heroLevel: ctx.heroLevel.value,
        travelMult: ctx.travelMult.value,
        outpostLevel: mapOutpostLevel(map, char.comptoirLevel),
      });
      // Un autre calcul a pu partir pendant celui-ci (il rend la main à l'écran) : on se tait.
      if (me !== repoRun) return;
      if (!out) {
        repoTeams.value = [];
        return;
      }
      const { plan, units, spots, points, byId } = out;
      repoTeams.value = spots
        .map((s) => {
          const here = units.filter((u) => plan.spotOf.get(u.id) === s.id);
          return {
            key: s.id,
            spot: points.get(s.id) ?? null,
            advs: here
              .filter((u) => !u.hero)
              .sort((a, b) => b.power - a.power)
              .map((u) => byId.get(u.id)!),
            hero: here.some((u) => u.hero),
            fixed: new Set(here.filter((u) => u.fixed).map((u) => u.id)),
          };
        })
        .filter((t) => t.advs.length || t.hero);
      // Un geste par (départ, arrivée) pour tout le groupe ; le héros à part.
      const moveMin = (u: DeployUnit, to: string) => {
        const lo = (p: Poi) =>
          partyLegMin(p, u.hero ? [] : [byId.get(u.id)!], {
            hero: u.hero,
            travelMult: ctx.travelMult.value,
            gearSpeed: u.hero ? 0 : advGearRoles([byId.get(u.id)!], road.advGear).speed,
          });
        const from = points.get(u.loc);
        if (to === 'base') return from ? lo(from) : 0;
        const dest = points.get(to)!;
        return from ? legFromSpot(dest, from, lo) : lo(dest);
      };
      const groups = new Map<string, RepoMoveRow>();
      for (const m of plan.moves) {
        const key = m.unit.hero ? `hero|${m.to}` : `${m.from}>${m.to}`;
        const g = groups.get(key) ?? {
          key,
          from: points.get(m.from) ?? null,
          to: points.get(m.to) ?? null,
          advs: [],
          hero: m.unit.hero,
          min: 0,
        };
        if (!m.unit.hero) g.advs.push(byId.get(m.unit.id)!);
        g.min = Math.max(g.min, moveMin(m.unit, m.to));
        groups.set(key, g);
      }
      repoMoves.value = [...groups.values()].sort((a, b) => a.min - b.min);
    } finally {
      if (me === repoRun) repoRunning.value = false;
    }
  }

  /**
   * ✅ VALIDER LA RÉPARTITION : tout le monde part d'un coup (`char.redeployGarrisons`, une
   * seule écriture). ⚠️ Plus de déplacements un par un (2026-10-11, signalé : « pas assez de
   * place sur les lieux ») : deux lieux pleins qui s'échangent des champions se bloquaient.
   */
  async function launchAllMoves() {
    const uid = auth.user?.id;
    if (!uid || launching.value || !repoMoves.value.length) return;
    launching.value = '*';
    let refused: string | null;
    try {
      refused = await char.redeployGarrisons(
        uid,
        repoMoves.value.map((m) => ({
          fromId: m.from?.id ?? null,
          toId: m.to?.id ?? null,
          ids: m.advs.map((a) => a.id),
          hero: m.hero,
        })),
        Date.now(),
        ctx.heroLevel.value,
        heroObj(),
      );
    } finally {
      launching.value = null;
    }
    if (refused) {
      $q.notify({ type: 'negative', message: `Répartition impossible : ${refused}.` });
      return;
    }
    repoMoves.value = [];
  }

  /** Oublie la proposition (la carte a bougé, ou un réglage a changé). */
  function reset() {
    run++;
    running.value = false;
    rows.value = null;
    unreachable.value = [];
    fixedMiss.value = [];
    sentCount.value = 0;
  }
  watch([threshold, modes, withGarrisons, withHero, withQuests, allowedSupplies], reset);
  // ⚔️ Un lieu attaqué depuis le calcul (envoi manuel, héros seul) quitte les cibles : sa
  // proposition s'efface, le reste du plan tient (`withoutEngaged`).
  watch(
    () => targets.value.map((p) => p.id).join('|'),
    () => {
      if (rows.value) rows.value = withoutEngaged(rows.value, targets.value);
    },
  );

  /** Lance UNE proposition. Rend la raison d'un refus (`null` = parti). */
  async function sendRow(r: PlannerRow, now: number): Promise<string | null> {
    const uid = auth.user?.id;
    if (!uid) return 'non connecté';
    // ⚔️ Une attaque combinée part par le MÊME chemin que l'écran (`sendCombinedAttack`) :
    // chaque groupe part à son heure pour que tous arrivent ensemble.
    if (r.wings)
      return char.sendCombinedAttack(uid, r.poi, {
        wings: r.wings.map((w) => ({
          originId: w.from?.id ?? null,
          escortIds: w.advs.map((a) => a.id),
          hero: w.hero ? heroObj() : null,
        })),
        playerLevel: r.hero ? ctx.progressionLevel.value : ctx.heroLevel.value,
        now,
        supplies: r.supplies,
      });
    return char.sendParty(uid, r.poi, {
      hero: r.hero ? heroObj() : null,
      escortIds: r.advs.map((a) => a.id),
      // Même règle que l'écran d'envoi : avec le héros, son niveau de progression.
      playerLevel: r.hero ? ctx.progressionLevel.value : ctx.heroLevel.value,
      now,
      // 🎒 Les consommables du plan : le store les revérifie (`suppliesBlocker`, stock).
      supplies: r.supplies,
      ...(r.from ? { fromControlId: r.from.id } : {}),
    });
  }

  /** Retire un départ parti ; la liste vidée laisse la place à la ligne « parties ». */
  function dropSent(key: string) {
    if (!rows.value) return;
    const left = rows.value.filter((x) => x.key !== key);
    rows.value = left.length ? left : null;
  }

  async function launch(r: PlannerRow) {
    if (launching.value) return;
    launching.value = r.key;
    try {
      await ctx.settleDueSiege();
      const refused = await sendRow(r, Date.now());
      if (refused) $q.notify({ type: 'negative', message: `Départ impossible : ${refused}.` });
      else {
        sentCount.value++;
        dropSent(r.key);
      }
    } finally {
      launching.value = null;
    }
  }

  /**
   * 🚀 LES DÉPARTS D'UN LOT, EN ÉCRITURES GROUPÉES (demandé : « lance les expéditions, ce
   * sera plus rapide »). Chaque départ s'applique tout de suite à la fiche en mémoire et le
   * suivant part sans attendre le réseau (`groupedWrites`). Si
   * l'enregistrement échoue, la fiche est relue en base et `null` est rendu.
   */
  async function sendAll(
    list: readonly PlannerRow[],
    onSent: (r: PlannerRow) => void,
  ): Promise<{ sent: number; reasons: string[]; refused: PlannerRow[] } | null> {
    if (launching.value || !list.length) return null;
    launching.value = '*';
    sending.value = { done: 0, total: list.length };
    const refused: PlannerRow[] = [];
    const reasons: string[] = [];
    let sent = 0;
    // ⚠️ Une heure STRICTEMENT croissante : elle nomme le voyage (`party_…`, `atk_…`) et
    // sème son issue (à 2 ms près) ; en mémoire, deux départs tombent dans la même.
    let clock = 0;
    try {
      await ctx.settleDueSiege();
      await char.groupedWrites(async () => {
        for (const r of list) {
          clock = Math.max(Date.now(), clock + 2);
          const reason = await sendRow(r, clock);
          if (reason) {
            refused.push(r);
            reasons.push(reason);
          } else {
            sent++;
            onSent(r);
          }
          sending.value = { done: sent + refused.length, total: list.length };
          // L'écran garde la main : le pronostic de chaque départ se calcule ici.
          await new Promise((res) => setTimeout(res, 0));
        }
      });
    } catch (e) {
      console.error('départs groupés', e);
      $q.notify({
        type: 'negative',
        message: 'L’enregistrement des départs a échoué : on recharge ta fiche depuis la base.',
      });
      await char.fetchMine().catch(() => undefined);
      rows.value = null;
      return null;
    } finally {
      launching.value = null;
      sending.value = null;
    }
    return { sent, reasons, refused };
  }

  function sayRefusals(sent: number, reasons: string[]) {
    if (reasons.length)
      $q.notify({
        type: sent ? 'warning' : 'negative',
        message: `${sent} expédition(s) lancée(s), ${reasons.length} refusée(s) : ${reasons[0]}.`,
      });
  }

  /** Le départ automatique : tout part, sans liste. Seuls les refus s'affichent ensuite ; ce
   *  qui est parti est DIT (aucun clic derrière lequel l'attendre). */
  const compute = () => computePlan(false);

  /** Les critères du dernier réglage, en une ligne (bulle du bouton de relance rapide). */
  const criteria = computed(() => {
    const names: Record<PlanMode, string> = {
      events: 'Lieux',
      xp: 'XP',
      rifts: 'Failles',
      harvest: 'Récoltes',
      armies: 'Armées en marche',
      controls: 'Points ennemis',
    };
    return [
      `${threshold.value} %`,
      modes.value.map((m) => names[m]).join(' → '),
      withQuests.value ? 'quêtes' : '',
      allowedSupplies.value.length ? 'consommables' : '',
    ]
      .filter(Boolean)
      .join(' · ');
  });
  /** 🚀 RELANCE RAPIDE (demandé : « un bouton qui relance la simulation et l'envoi des troupes avec
   *  les derniers critères »). Les critères sont déjà ceux que le panneau mémorise (seuil, ordre
   *  des priorités, points ennemis, armées, consommables) : on calcule et on envoie, sans relecture,
   *  UNE fois — la case « départ automatique » n'est pas modifiée. Le même chemin d'envoi
   *  (`sendParty`) : mêmes refus. Rien à proposer : on le dit. */
  async function quickRelaunch() {
    if (running.value || launching.value || sending.value) return;
    await computePlan(true);
    if (!sentCount.value && !rows.value?.length)
      $q.notify({
        type: 'info',
        message: 'Aucune expédition possible avec tes critères du moment',
      });
  }

  async function launchAllAuto(list: readonly PlannerRow[], me: number) {
    const out = await sendAll(list, () => undefined);
    if (!out) return;
    // Un réglage changé pendant les départs : la proposition refusée n'a plus cours.
    if (me === run) {
      rows.value = out.refused.length ? out.refused : null;
      sentCount.value = out.sent;
    }
    if (out.sent > 0 && !out.reasons.length) {
      const s = out.sent > 1 ? 's' : '';
      $q.notify({
        type: 'positive',
        message: `🚀 ${out.sent} expédition${s} lancée${s} automatiquement`,
      });
    }
    sayRefusals(out.sent, out.reasons);
  }

  async function launchAll() {
    const out = await sendAll([...(rows.value ?? [])], (r) => dropSent(r.key));
    if (!out) return;
    sentCount.value += out.sent;
    sayRefusals(out.sent, out.reasons);
  }

  /** 🕳️ Combien de failles le mode « Failles » peut viser (l'écran le dit s'il n'y en a aucune). */
  const riftCount = computed(() => planTargets(targets.value, 'rifts').length);
  /** Rien à proposer du tout : aucune cible pour AUCUNE des priorités choisies. */
  const nothingToPlan = computed(() =>
    modes.value.every((m) => planTargets(targets.value, m).length === 0),
  );

  return {
    threshold,
    modes,
    toggleMode,
    riftCount,
    nothingToPlan,
    withGarrisons,
    autoLaunch,
    withHero,
    withQuests,
    criteria,
    quickRelaunch,
    supplyStock,
    toggleSupply,
    heroFree,
    poolInfo,
    anyForceFree,
    running,
    progress,
    rows,
    unreachable,
    fixedMiss,
    launching,
    sending,
    sentCount,
    compute,
    reset,
    launch,
    launchAll,
    repoTeams,
    repoMoves,
    repoRunning,
    repoMissing,
    repoHealable,
    healThenRepartir,
    repartir,
    launchAllMoves,
  };
}
