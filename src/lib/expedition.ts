// expedition.ts — mode IDLE « Expédition » (pur/testable). Tu envoies ton héros
// explorer un POI d'une carte ; ça prend du TEMPS RÉEL (aller → objectif → retour) ;
// tu reviens chercher le rapport puis le butin. 100 % déterministe (seed + timestamps
// → carte/issue reproductibles, hors-ligne, aucun cron). Distinct du Labyrinthe
// (mode grille actif). Cf. mémoire expedition-idle-design.
//
// NB Date.now() n'est PAS utilisé ici : le `now` (ms epoch) est TOUJOURS passé par
// l'appelant → fonctions pures, testables.
import type { RuneTier } from './skillRunes';
import type { Ward } from './controlWard';
import { runeCount } from './runeBank';
import type { RiftBossReplay, RiftBossStep, WarbandBattle } from './rift';
import { characterRank, rankStartLevel, CHARACTER_RANKS } from './characterRank';
import { mulberry32, seedOf, simulateCombat, type Combatant, type CombatEvent } from './combat';
import { rollDrop, ITEM_SETS, type Item } from './items';
import type { RaidFaction } from './raid';
import type { MilitiaState } from './militia';
import { troopSize, type EnemyWear } from './enemyWear';
import { difficultyLevel, levelForDifficulty } from './poiDifficulty';
import { formatCountdown, formatDuration, formatDurationMin } from './duration';
import { SUPPLIES, SUPPLY_IDS, type SupplyStock } from './supplies';
import type { ObjectiveKind } from './dailyObjectives';
import { labyKeyPriceAt } from '../data/labyrinths';
import { islandSpan, islandVia, islandView, onIsland, LAND_MARGIN } from './islandShape';
import { RETENTION } from './privacy';
import type { GouffreState } from './gouffre';
import { GEAR_GRADES, type GearGrade } from '../data/champions';

/** 🔱 Des sceaux d'ascension tombés quelque part : leur famille (champion / objet), leur
 *  RANG (index de `CHARACTER_RANKS`) et leur nombre. Défini ICI (le module de la carte)
 *  parce que l'issue d'une expédition le porte ; `ascension.ts` le relit. */
export interface SealDrop {
  kind: 'champion' | 'gear';
  rank: number;
  n: number;
}

// ── Types ──
// 'arena' = survie par VAGUES : le héros tient le plus longtemps possible contre des
// vagues de plus en plus fortes (PV reportés) → récompense ∝ vagues tenues.
// 'well'/'shrine'/'archive' = POI de RESSOURCES (v0.658). Pourquoi : mesure faite, le
// butin de la carte n'améliore plus un joueur bien équipé (0 % d'upgrade) car la rareté
// d'un drop est plafonnée par le NIVEAU du joueur — et ce plafond, c'est l'anti-runaway,
// on n'y touche pas. Les ressources, elles, ne se périment JAMAIS : elles se consomment
// à tout niveau. La carte cesse donc d'être une loterie à butin pour devenir une source
// de ressources en temps réel, complémentaire des donjons qui, eux, donnent le stuff.
export type PoiType =
  | 'mine'
  | 'camp'
  | 'lair'
  | 'arena'
  | 'well'
  | 'shrine'
  | 'archive'
  // ⚓ ÉPAVE — **LEGACY, plus jamais générée (v0.999).** Elle était l'unique source de
  // ferraille ; la ferraille retirée (v0.998), elle n'était plus qu'une mine en moins bien
  // (moins d'or, pas d'énergie) et on la choisissait jamais. Le type RESTE pour relire ce
  // qui en porte déjà la trace : rapports de la boîte 📬, convois partis avant, et la cible
  // d'une expédition en cours. `advanceWorld` retire celles qui traînent sur la carte.
  | 'wreck'
  // 🕳️ FAILLE : le seul POI qu'on n'ATTAQUE pas pour son butin mais pour le REFERMER —
  // elle engendre des monstres, et à 7 jours elle déborde sur la base (cf. `rift.ts`).
  | 'rift'
  // 💠 MINE DE MANA RÉSIDUEL : ce qu'une faille laisse en s'effondrant. Récolte pure.
  | 'mana_mine'
  // ⚔️ BANDE EN MARCHE : l'armée d'une faille qui a débordé, en route vers la base. Le
  // SEUL POI qui BOUGE — sa position est recalculée à chaque tick. On l'intercepte pour
  // désarmer le renfort du prochain siège (cf. `rift.ts`).
  | 'warband'
  // 🏛️ RUINES ANCIENNES (2026-09-27, décision de l'utilisateur) : la SEULE source de sceaux
  // (🔱 de champion ou ⚜️ d'objet, selon la ruine). Gardées : un sceau se mérite.
  | 'ruins'
  // 🏚️ RUINES D'UN HÉROS TOMBÉ : on fouille sans combattre, on rapporte des consommables 🎒.
  | 'fallen'
  // 🐺 TANIÈRE : UNE bête seule et forte, deux champions au plus — beaucoup d'XP.
  | 'den'
  // 🏴‍☠️ CARAVANE PILLÉE (2026-09-27, demandé) : RARE et fugace, gardée par ses pillards
  // (toujours des bandits), elle rend BEAUCOUP d'or (`PLUNDER_GOLD_MULT` × une mine).
  | 'plunder'
  // 💎 FILON ÉPHÉMÈRE (2026-09-27, demandé) : une veine de mana qui affleure un temps. On y
  // envoie 1 à 3 CHAMPIONS (jamais le héros) qui restent sur place à extraire : sa réserve est
  // FINIE, plus ils sont nombreux plus ils vont vite (`veinDwellMs`). Aucun garde.
  | 'vein'
  // 🏰 POINT DE CONTRÔLE (2026-09-27, décision de l'utilisateur) : un lieu FIXE qu'on prend
  // à l'ennemi, où l'on poste 1 à 3 champions qui le font produire, et que l'ennemi vient
  // reprendre 1 à 3 jours plus tard (cf. `controlPoints.ts`). Son état vit dans `control`.
  | 'control';

/** 🏰 Ce que produit un point de contrôle tenu. Étape 1 : la mine d'or. */
export type ControlKind =
  | 'mine'
  | 'training'
  | 'garden'
  | 'tower'
  | 'scriptorium'
  /** 🏝️📖 Les ARCHIVES (île 2) : des clés du Labyrinthe. */
  | 'archives'
  /** 🏝️⚱️ L'OSSUAIRE (île 3) : des pierres d'invocation. */
  | 'ossuary'
  /** 🏝️⚒️ L'ARSENAL (île 4) : des sceaux d'objet. */
  | 'arsenal'
  /** 🏝️🌀 Le CERCLE D'INVOCATION (île 4) : des pierres de mana. */
  | 'circle'
  /** 🏝️🗿 L'AUTEL DES RUNES (île 5) : des sceaux de champion. */
  | 'altar'
  | 'mana'
  /** 🏝️🧪 La DISTILLERIE (île 5) : des boosts de vitesse d'expédition. */
  | 'distillery'
  /** 🏝️🧱 Le FORTIN (île 4) : ne produit rien, affaiblit les reprises sur les autres lieux
   *  tenus de l'île. */
  | 'fort'
  /** 🏝️🗺️ Le CARTOGRAPHE (île 4) : on y choisit un type de lieu tiré, qui apparaît plus
   *  souvent sur l'île (`CARTO_TYPES`, `cartoPick`). */
  | 'cartographer'
  /** 🏝️💎 Le LAPIDAIRE (île 3) : UN champion y polit une de SES compétences (+1 niveau, 5 au
   *  plus). Seuls ses miliciens le défendent (2026-10-12). */
  | 'lapidary'
  /** 🏝️🕯️ L'HOSPICE (île 3) : ne produit rien ; tenu, les champions blessés sur l'île
   *  guérissent plus vite (`hospiceHealMult`, jusqu'à ×2 garnison pleine). */
  | 'hospice'
  /** 🏝️⚗️ Le LABORATOIRE (île 5) : des runes multicolores « à partir du violet », deux fois
   *  moins vite que l'autel des runes (`CONTROL.labHoursPerRune`). */
  | 'lab'
  /** 🏯 La CITADELLE ennemie (2026-09-30) : jamais tenue, on l'abat — cf. `CITADEL`. */
  | 'citadel'
  /** 🏝️ ARCHIPEL (étape 2) : un OBJECTIF SECONDAIRE de l'île (camp de brigands, nid…) et la
   *  FORTERESSE PORTUAIRE. Jamais tenus : on les abat, une fois pour toutes (`islandConquest`). */
  | 'objective'
  | 'fortress';
/** 🏯🏝️ Les points qu'on ABAT au lieu de les tenir : personne n'y reste, le héros seul peut y
 *  aller. ⚠️ SOURCE UNIQUE de « ce point ne s'occupe pas » (envoi, offres, places). */
export const RAZE_KINDS: ReadonlySet<ControlKind> = new Set<ControlKind>([
  'citadel',
  'objective',
  'fortress',
]);
/** 🏰 Une garnison : 1 à 3 champions (décision de l'utilisateur). */
export const CONTROL_MAX_GARRISON = 3;
/**
 * 🏰 L'état d'un point de contrôle. ⚠️ DANS le POI (JSONB de la carte) : il se sauvegarde
 * avec elle, aucune migration. `owner` décide de tout — tenu par l'ennemi, on l'ATTAQUE ;
 * tenu par nous, il PRODUIT jusqu'à la prochaine reprise (`attackAt`).
 */
export interface ControlState {
  kind: ControlKind;
  owner: 'enemy' | 'player';
  /** 🏝️ AVANT-POSTE de l'île (`islandConquest`) : posé sur la route base → forteresse ; les
   *  objectifs ne s'attaquent qu'une fois deux lieux fixes de l'île tenus. */
  outpost?: boolean;
  /** 🪺 Un objectif qu'on ABAT sans jamais le tenir (les nids de l'île 2, décision de
   *  l'utilisateur, 2026-10-04 : d'autres peuvent naître, une garnison n'y aurait aucun sens).
   *  Pris, il quitte la carte ; personne n'y reste (`holdSeats` = 0). */
  razes?: boolean;
  /** 🪺 D'où part l'armée de la reprise prévue à `at` (un nid qui vient d'apparaître) : la
   *  carte la fait marcher de là (`syncFieldArmies`). Ignoré pour toute autre échéance. */
  raidFrom?: { x: number; y: number; at: number };
  /** 🪦 Île 3 : l'heure où les morts de ce cimetière TENU se relèvent (`raiseDead`). Quand elle
   *  vaut `attackAt`, la reprise vient de SOUS le cimetière : aucune armée ne marche, et l'heure
   *  est connue d'avance (`deadRisingAt`) — de quoi prévoir sa défense. */
  riseAt?: number;
  /** 🧝 Le héros y est POSTÉ (étape 6 bis : n'importe quel lieu tenu, la forteresse comprise) —
   *  il défend la place, n'est plus libre pour autre chose et se rappelle à la base. */
  hero?: boolean;
  /** 🧝 Ce que vaut le héros posté au combat, FIGÉ à son départ (une reprise se résout
   *  hors de l'app, sans son équipement du moment). Absent : il ne combat pas (rapports d'avant). */
  heroUnit?: PostedHero;
  /** 🧝 Le héros EN ROUTE pour rejoindre la garnison (2026-10-05, demandé : « permettre au
   *  héros d'être en garnison sur les lieux fixes ») : parti à `from`, il arrive à `at` et
   *  devient alors `hero` + `heroUnit` (`settleReinforcements`). Ses 2 places lui sont
   *  RÉSERVÉES dès le départ, comme celles d'un renfort.
   *  `origin` : parti d'un AUTRE lieu où il était posté, en ligne directe (signalé : envoyé de
   *  l'Ossuaire aux Archives, il partait de la base sur la carte). Absent : de la base. */
  heroComing?: { at: number; from: number; unit: PostedHero; origin?: { x: number; y: number } };
  /** 🧝⚔️ Le héros est parti en SORTIE de ce poste et y revient : ses 2 places lui sont
   *  GARDÉES (2026-10-07, demandé : « comme les champions », `away`). Levé à son retour
   *  (`heroBackToPost`), ou s'il ne revient plus ici (`syncHeroAway`). */
  heroAway?: true;
  /** 🧝⚔️ Son instantané de combat, gardé AVEC sa place (2026-10-15, signalé : rappelé d'une
   *  interception, il « finissait à la base » au lieu de son poste). Un voyage reconstruit
   *  sans `homeHero` (demi-tour d'une attaque combinée) le retrouve ici. Levé avec `heroAway`. */
  heroAwayUnit?: PostedHero;
  /** La troupe ennemie (quand `owner === 'enemy'`) : faction et force, en champions de
   *  référence — re-tirées à chaque reprise. */
  faction: RaidFaction;
  size: number;
  /** Les champions postés (quand `owner === 'player'`). */
  garrison: string[];
  /** Pris à cet instant ; la production court depuis `collectedAt`. */
  since?: number;
  collectedAt?: number;
  /** 🏅 Le cran posé au dernier changement de camp, et son instant : le cran courant s'en
   *  DÉDUIT (`controlTier` : tenu, au rythme de la garnison ; −1/24 h chez l'ennemi).
   *  Absents avant la règle. Reposés à chaque changement d'effectif (`bankAt`). */
  tier?: number;
  tierAt?: number;
  /** 🏅 La part du cran suivant déjà chargée à `tierAt` (0..1). Absente = 0. */
  tierCharge?: number;
  /** 🏯 Citadelle : son PALIER (+1 à chaque destruction, −1 à un échec ou par 7 jours sans
   *  la battre, cf. `citadelPalier`), l'instant où il a été posé, et la TRÊVE qu'elle laisse
   *  une fois abattue (aucune reprise de point fixe avant `truceUntil`). */
  palier?: number;
  palierAt?: number;
  truceUntil?: number;
  /** 🏯 LEGACY (avant la v1.67.0) : l'heure du prochain raid d'une citadelle, à l'horloge.
   *  Les raids partent désormais aux sorties (`sorties`) ; effacé au premier tick. */
  raidAt?: number;
  /** 🗺️ L'horloge de SORTIES du point (`sortieClock`) : sur un lieu tenu, celle qui RAPPROCHE
   *  sa reprise ; sur une citadelle découverte, celle de ses raids. */
  sorties?: SortieClock;
  /** 🏯 Citadelle : l'instant où l'Avant-poste l'a DÉCOUVERTE (jamais repris). Avant, elle
   *  reste cachée, ne s'attaque pas et ne s'énerve pas. */
  discoveredAt?: number;
  /** 😡 Point attaqué par une citadelle : depuis quand elle s'énerve (sa découverte ou la fin de
   *  sa dernière trêve). Absent : aucune colère. */
  angerSince?: number;
  /** 😡 Jours actifs sur 7 du joueur quand la prochaine attaque a été programmée : la colère
   *  monte d'autant moins vite qu'il s'entraîne peu. Absent (points d'avant) : 7. */
  activity?: number;
  /** Prochaine attaque ennemie : au rythme calme (2 à 3 jours après la prise ou la défense,
   *  `retakeCalmMs`), RAPPROCHÉE par tes sorties (`sortieRetakes`, v1.67.0). */
  attackAt?: number;
  /** 🏝️ Nom et emoji PROPRES (objectif secondaire : « Camp de brigands » sur l'île 1, « Nid »
   *  sur l'île 2…) : ils l'emportent sur ceux du type. */
  name?: string;
  emoji?: string;
  /** 🏝️ Forteresse portuaire : VERROUILLÉE tant que trop peu d'objectifs sont abattus. */
  locked?: boolean;
  /** 🏝️ RÈGLE DE PRODUCTION DE L'ÎLE, posée par `ensureIslandConquest` (absente hors du mode
   *  archipel → rien ne change) : un multiplicateur du débit (mine recalée à 24 h, socle d'une
   *  île pacifiée à 25 %) et « sans crans » (socle pacifié). ⚠️ La production déjà faite est
   *  mise de côté AVANT tout changement de règle : on ne recalcule jamais le passé. */
  yieldMult?: number;
  flatTier?: boolean;
  /** 🧱 Le FORTIN de l'île tenu (`fortMultOf`, posé par `ensureIslandConquest`) : la troupe
   *  qui vient reprendre CE lieu est multipliée par ce facteur (< 1). Absent sans fortin. */
  fortMult?: number;
  /** 🪵 Les PALISSADES posées sur ce lieu (`controlWard`) : chacune retire une part de la
   *  troupe qui attaque, jusqu'à son échéance. Absent : aucune. */
  wards?: Ward[];
  /** 🗺️ CARTOGRAPHE : le type de lieu que le joueur fait apparaître plus souvent. */
  favor?: PoiType;
  /** 💎 LAPIDAIRE d'avant la v1.254.0 (surcharge par champion) : IGNORÉS, effacés quand le
   *  lieu change de type. */
  lapis?: string;
  lapisPick?: Record<string, string>;
  /** 💎 LAPIDAIRE (v1.254.0, l'usine) : la compétence VERTE qu'il fabrique (id de `SKILLS`) ;
   *  absent : il n'en a pas encore, sa production l'attend (`forgeOf`). */
  forge?: string;
  /** 💎 L'avancement GARDÉ de chaque compétence (id → fraction d'un exemplaire Nv 5) : en
   *  changer ne perd rien, on reprend où on en était. */
  forgeDone?: Record<string, number>;
  /** 📜 Le rapport de la DERNIÈRE attaque ennemie sur ce lieu (repoussée ou non), gardé ici
   *  pour la fiche : la boîte 📬 ne garde que 30 messages et le perd en moins d'un jour.
   *  Une COPIE déjà encaissée (`claimed: true`) : elle se lit, elle ne se réclame pas. */
  lastAttack?: ExpeditionMessage;
  /** Nombre de fois où l'ennemi l'a repris : entre dans les graines de re-tirage. */
  retakes: number;
  /** Une équipe marche dessus : on ne l'attaque pas deux fois. */
  assault?: boolean;
  /** ⚔️🗼 La part de la troupe de REPRISE déjà abattue en rase campagne (`fieldArmy.ts`),
   *  et les chocs qui l'ont faite (jamais appliqués deux fois). Effacés à la reprise. */
  retakeCut?: number;
  fieldHits?: string[];
  /** 🩸 La troupe ENNEMIE qui occupe le lieu est usée par un combat (`enemyWear.ts`) : elle
   *  combat à `size × (1 − share)` et se renforce au fil des trajets. Absente : pleine force. */
  wear?: EnemyWear;
  /** 🕊️ TRÊVE d'un lieu pris sur une île (`controlPoints.holdGrace`) : `from` = l'heure de la
   *  prise ; `held` = l'attaque la plus proche demandée pendant la trêve (elle tombe à la fin
   *  de la trêve si elle est déjà passée). Retirée à la fin de la trêve. */
  grace?: { from: number; held?: number };
  /** 🏰 Renforts en ROUTE vers le point tenu : ils rejoignent la garnison à `at`. Ils
   *  occupent déjà une place (jamais plus de 3 champions au total), mais ne produisent ni
   *  ne combattent avant d'être arrivés. `from` = leur départ de la ville (absent sur les
   *  renforts envoyés avant v0.1263) : c'est lui qui permet de les DESSINER en route.
   *  `via` = le point fixe d'où ils viennent (TRANSFERT, 2026-09-29) ; absent = la ville. */
  reinforcing?: {
    id: string;
    at: number;
    from?: number;
    via?: string;
    /** 🔙 Un TRANSFERT qui a fait demi-tour : il repart de là où il a tourné (dessin), et ne
     *  peut plus rebrousser chemin une seconde fois. */
    turnAt?: { x: number; y: number };
  }[];
  /** 🏠 Champions et miliciens RAMENÉS, en route vers la base : partis du point à `from`,
   *  rentrés à `at` (2026-09-28, demandé : « qu'ils se voient sur la carte »). Ils ne
   *  comptent plus dans la garnison ; un champion reste occupé jusqu'à `at` (`busyUntil`),
   *  un milicien rejoint la base à `at`. Rangés sur le POINT, pas sur la carte : le point est
   *  fixe, alors que `advanceWorld` reconstruit la carte champ par champ. */
  returning?: { id: string; from: number; at: number; turnBack?: number }[];
  /** ⚔️🏰 Champions partis en SORTIE depuis ce point, qui y REVIENNENT (2026-09-30, demandé :
   *  « leur garder leur slot »). Leur place reste prise pendant qu'ils sont dehors : ils ne
   *  produisent ni ne défendent, mais personne ne peut la leur prendre. Levée à leur retour
   *  (`rejoinHome`), ou si leur voyage ne revient plus ici (`pruneAway`). Absente = personne. */
  away?: string[];
  /** ⛏️ L'or déjà sorti de terre quand l'effectif a changé (renfort arrivé, champion
   *  ramené) : la réserve repart de là, au NOUVEAU débit — sans quoi le passé serait
   *  recalculé au mauvais débit. */
  banked?: number;
  /** 🎯 Au camp d'entraînement, l'XP déjà gagnée par CHAQUE champion quand l'effectif a
   *  changé. Chacun a sa propre réserve : un champion arrivé depuis une heure ne touche pas
   *  ce qu'un autre a gagné en vingt. Absente sur les camps d'avant : `banked` y vaut
   *  alors pour chaque champion de la garnison. */
  perXp?: Record<string, number>;
  /** 🛡️ LA RELÈVE : miliciens tombés en défendant ce point, que la base renverra d'elle-même
   *  dès qu'elle en aura (`militiaRelief`). Absente = rien à remplacer. Effacée quand le point
   *  est perdu (`loseControl` repart d'un état neuf). */
  militiaOwed?: number;
  /** 📜 Le dernier rapport de défense (`lastAttack.id`) dont les morts sont déjà comptés dans
   *  `militiaOwed` : un rapport ne compte qu'une fois. */
  reliefSeen?: string;
}

/** Nom d'un POI. ⚠️ `Record<PoiType, …>` : TypeScript exige donc une entrée par type, et
 *  ajouter un POI casse la compilation tant qu'on ne l'a pas nommé. La boîte à messages
 *  avait sa PROPRE table, elle, déclarée `Record<string, string>` — non exhaustive, donc
 *  restée à 4 entrées quand les POI de récolte sont arrivés : un rapport d'épave, de
 *  source, de sanctuaire ou d'archives s'affichait SANS TITRE. Une seule table, désormais. */
export const POI_LABEL: Record<PoiType, string> = {
  mine: 'Mine',
  camp: 'Camp',
  lair: 'Repaire',
  arena: 'Arène',
  well: 'Source vive',
  shrine: "Sanctuaire d'invocation",
  archive: 'Archives englouties',
  wreck: 'Épave de convoi',
  rift: 'Faille',
  mana_mine: 'Mine de mana résiduel',
  warband: 'Bande en marche',
  ruins: 'Ruines anciennes',
  fallen: 'Ruines d’un héros tombé',
  den: 'Tanière',
  plunder: 'Caravane pillée',
  vein: 'Filon éphémère',
  control: 'Point de contrôle',
};

/** Emoji d'un point d'intérêt — la carte et le rapport de convoi lisent la MÊME table
 *  (une copie dans le rapport avait déjà divergé sur le repaire et l'épave). */
export const POI_EMO: Record<PoiType, string> = {
  mine: '⛏️',
  camp: '🏕️',
  lair: '👹',
  arena: '🏟️',
  well: '💧',
  shrine: '🔮',
  archive: '📖',
  wreck: '⚓',
  rift: '🕳️',
  mana_mine: '💠',
  warband: '⚔️',
  ruins: '🏛️',
  fallen: '🏚️',
  den: '🐺',
  plunder: '🏴‍☠️',
  vein: '💎',
  control: '🏰',
};

/** 🏰 Nom et emoji d'un point de contrôle selon ce qu'il est. ⚠️ ICI et non dans
 *  `controlPoints.ts` : ce module-là importe celui-ci, et le nom d'un lieu (`poiLabel`)
 *  sert à la carte, à la fiche et aux rapports. */
export const CONTROL_KIND_LABEL: Record<ControlKind, string> = {
  mine: 'Mine fortifiée',
  training: 'Camp d’entraînement',
  garden: 'Jardin d’herboriste',
  tower: 'Tour de guet',
  scriptorium: 'Scriptorium',
  archives: 'Archives',
  ossuary: 'Ossuaire',
  arsenal: 'Arsenal',
  circle: 'Cercle d’invocation',
  altar: 'Autel des runes',
  mana: 'Source de mana',
  distillery: 'Distillerie',
  fort: 'Fortin',
  cartographer: 'Cartographe',
  lapidary: 'Lapidaire',
  hospice: 'Hospice',
  lab: 'Laboratoire',
  citadel: 'Citadelle ennemie',
  objective: 'Objectif de l’île',
  fortress: 'Forteresse portuaire',
};
export const CONTROL_KIND_EMO: Record<ControlKind, string> = {
  mine: '⛏️',
  training: '🎯',
  garden: '🌿',
  tower: '🗼',
  scriptorium: '📜',
  archives: '📖',
  ossuary: '⚱️',
  arsenal: '⚒️',
  circle: '🌀',
  altar: '🗿',
  mana: '⛲',
  distillery: '🧪',
  fort: '🧱',
  cartographer: '🗺️',
  lapidary: '💎',
  hospice: '🕯️',
  lab: '⚗️',
  citadel: '🏯',
  objective: '⛺',
  fortress: '🏰',
};
/** Le nom d'un lieu — celui de son type, ou, pour un point de contrôle, de ce qu'il est. */
export function poiLabel(p: Pick<Poi, 'type' | 'control'> & { army?: FieldArmyTag }): string {
  if (p.army) return p.army.kind === 'siege' ? 'Armée sur ta base' : 'Armée de reprise';
  if ((p as Pick<Poi, 'convoy'>).convoy) return 'Convoi de ravitaillement';
  if (!p.control) return POI_LABEL[p.type];
  const name = p.control.name ?? CONTROL_KIND_LABEL[p.control.kind];
  return p.control.outpost ? `${name} · avant-poste` : name;
}
/** L'emoji d'un lieu (idem). */
export function poiEmo(p: Pick<Poi, 'type' | 'control'> & { army?: FieldArmyTag }): string {
  if (p.army) return '🪖';
  if ((p as Pick<Poi, 'convoy'>).convoy) return '🐫';
  return p.control ? (p.control.emoji ?? CONTROL_KIND_EMO[p.control.kind]) : POI_EMO[p.type];
}

/** POI de récolte : on ramasse et on rentre (comme la mine) — gardé depuis 2026-09-22 (`harvestGuardOf`). */
export const HARVEST_TYPES: ReadonlySet<PoiType> = new Set<PoiType>([
  'mine',
  'well',
  'shrine',
  'archive',
  'mana_mine',
  'ruins',
  'fallen',
  'plunder',
  'vein',
]);

/** 🏕️ Les POI qu'on ATTAQUE en groupe (étape 3 des camps) : camp = troupe + chef,
 *  repaire = troupe plus grande + champion. */
export const CAMP_TYPES: ReadonlySet<PoiType> = new Set<PoiType>([
  'camp',
  'lair',
  'den',
  // 🏰 Un point de contrôle se prend comme un camp : son combat de faction (`campSpecOf`).
  'control',
]);
/** 🎯 Les POI où part une ÉQUIPE (héros et/ou champions) — **tous les lieux sauf l'arène**
 *  depuis que les équipes remplacent les convois (2026-09-21) : camps, failles, armées en
 *  marche ET lieux de RÉCOLTE (`resolveHarvestParty`). L'arène reste au héros seul (sa
 *  résolution, `simulateArena`, est une survie par vagues construite autour de lui). ⚠️ DISTINCT de `CAMP_TYPES` : celui-ci dit « on y envoie un groupe »,
 *  l'autre dit « ça se résout comme un camp ». Une faille s'envoie pareil et se résout
 *  autrement (`resolveIncursion` : attrition, gardien, mana). Dérivé de `CAMP_TYPES` pour
 *  qu'un nouveau type de camp ouvre l'envoi de groupe tout seul. */
export const PARTY_TARGETS: ReadonlySet<PoiType> = new Set<PoiType>([
  ...CAMP_TYPES,
  'rift',
  'warband',
  ...HARVEST_TYPES,
]);
/** ⚔️🗼 Ce qui fait d'une « bande en marche » une ARMÉE EN CAMPAGNE (`fieldArmy.ts`). */
export interface FieldArmyTag {
  /** Le siège de la base, ou la reprise d'un point fixe. */
  kind: 'siege' | 'retake';
  /** L'id du raid (siège) ou du point fixe (reprise). */
  targetId: string;
  /** L'heure de l'attaque visée (arrivée du raid, `attackAt` de la reprise). */
  at: number;
  faction: RaidFaction;
  /** Sa force en RASE CAMPAGNE, en champions de référence (`campFoe`) — ce qu'il en reste. */
  size: number;
  /** 🕳️ Elle sort d'une FAILLE (siège né d'un débordement) : seule une armée de faille rend
   *  du mana 💠 ; les autres laissent le butin de leur faction. */
  rift?: true;
}
/** ⚔️🗼 Ce qu'une attaque en rase campagne a fait à l'armée — porté par le rapport, appliqué au
 *  siège (ou à la reprise) à l'heure du choc (`applyFieldHit`). */
export interface FieldHit {
  kind: FieldArmyTag['kind'];
  targetId: string;
  at: number;
  /** Part de l'armée ABATTUE sur ce choc (0..1 ; 1 = armée battue, l'attaque est annulée). */
  part: number;
  /** Identité du choc : une même attaque ne s'applique jamais deux fois. */
  hitId: string;
}
/** ⚔️🗼 Une armée qui marche sur la base ou sur un point fixe. */
export const isFieldArmyPoi = (p: Pick<Poi, 'type' | 'army'>): boolean =>
  p.type === 'warband' && !!p.army;
/** ⚔️ L'armée d'une faille qui a débordé, en route vers la base. */
export const isWarbandPoi = (p: Pick<Poi, 'type'>): boolean => p.type === 'warband';
export const CAMP_FACTIONS: readonly RaidFaction[] = ['bandits', 'betes', 'mortsvivants'];

/**
 * 🕳️ La faction d'une faille — DÉRIVÉE de son id, jamais stockée.
 *
 * ⚠️ Elle vit ICI et non dans `rift.ts` pour la même raison que la maturité : ce module-là
 * importe celui-ci (jamais l'inverse), et la CARTE en a besoin pour donner sa bannière à
 * l'armée qui sort d'une faille. `rift.riftSpecOf` s'y adosse.
 *
 * ⚠️ GÉNÉRATEUR SÉPARÉ (constante XOR propre), patron exact de `campSpecOf` : le spawn ne
 * tire rien de plus, donc la carte reste identique au bit près et une faille d'une carte
 * déjà sauvegardée en a une sans migration.
 */
export function riftFactionOf(id: string): RaidFaction {
  const rng = mulberry32((seedOf(id) ^ 0x1f83d9ab) >>> 0 || 1);
  return CAMP_FACTIONS[Math.floor(rng() * CAMP_FACTIONS.length)]!;
}
/** Taille d'un camp = sa FORCE, en champions de RÉFÉRENCE (cf. `campFoe`). ⚠️ **1 À 3**
 *  depuis que l'équipe compte 3 places (2026-09-21, décision de l'utilisateur ; c'était 2-4
 *  et 5-10) : un camp de 3 demande une équipe pleine, un repaire n'est jamais sous 2. La
 *  taille reste le gradateur, et l'or suit la taille (`campGroupHaul`). */
export const CAMP_SIZES: {
  camp: readonly number[];
  lair: readonly number[];
  den: readonly number[];
} = {
  camp: [1, 2],
  lair: [2, 3],
  // 🐺 La tanière : UNE bête, de la force de deux champions de référence. Elle NE grossit
  // PAS avec le groupe (2026-10-01, décision de l'utilisateur) : on peut l'attaquer en
  // surnombre, et le partage d'XP (`missionXpSplit`) fait payer le nombre.
  den: [2],
};

export interface CampSpec {
  faction: RaidFaction;
  size: number;
  /** 🐺 Une bête SEULE (tanière) : pas de troupe, le meneur est le seul corps. */
  lone?: boolean;
}

/** ⚔️ Ce qu'un GROUPE a vécu sur un camp — porté par l'issue, recopié dans le rapport 📬 et
 *  encaissé par `expeClaim`. ⚠️ Absent des expéditions et rapports d'avant les camps de
 *  faction : tous les lecteurs le traitent comme optionnel. */
/** 🧝 Le héros tel qu'il défend un lieu tenu : nom, niveau, combattant figé au départ. */
/** 🧝 Les places qu'occupe le héros posté sur un lieu fixe : il vaut DEUX champions, pour la
 *  garnison (2026-10-05) comme pour la production et l'effet du lieu (même jour, demandé :
 *  « il vaut 2 champions aussi pour la production »). Lu par `MILITIA.heroSeats`. */
export const HERO_GARRISON_SEATS = 2;
/** 🧝 L'EFFECTIF qui fait tourner un lieu tenu : sa garnison (champions et miliciens) plus le
 *  héros posté, qui compte pour `HERO_GARRISON_SEATS`. ⚠️ Pas le héros EN ROUTE : comme un
 *  renfort, il ne produit qu'une fois arrivé. Source unique de la production, des effets
 *  (tour, fortin, hospice, cartographe) et de la charge des crans. */
export function controlWorkforce(c: Pick<ControlState, 'garrison' | 'hero'>): number {
  return c.garrison.length + (c.hero ? HERO_GARRISON_SEATS : 0);
}

export interface PostedHero {
  name: string;
  level: number;
  combatant: Combatant;
}

export interface PartyResult {
  hero: boolean;
  /** 🧝 Le héros RESTE en garnison si le point est pris (choisi à l'envoi), avec son
   *  instantané de combat. */
  heroStays?: boolean;
  heroUnit?: PostedHero;
  /** 🏰 L'assaut d'un point de contrôle (`controlPoints.ts`) — ou sa DÉFENSE contre une
   *  reprise ennemie (`defense`). Absent des autres rapports. */
  controlId?: string;
  defense?: boolean;
  /** ⚔️🗼 Une attaque contre une ARMÉE EN CAMPAGNE (`fieldArmy.ts`) : ce qu'elle a abattu. */
  fieldHit?: FieldHit;
  /** ⚔️🕳️ Une interception RATÉE contre une bande de faille : ce qu'elle a abattu (part de
   *  la colonne restante), appliqué au débordement par `weakenOverflow`. */
  riftHit?: { part: number; hitId: string; spawnedAt: number };
  /** 🐫 L'interception d'un CONVOI de l'île 4 (pas une bande de faille : elle ne touche pas au
   *  débordement). */
  convoy?: true;
  /** 🏰 Ceux qui RESTENT en garnison si le point est pris (choisis à l'envoi) ; les autres
   *  rentrent. Absent = toute l'escorte (dans la limite des places du point). */
  stay?: string[];
  /**
   * 🧭 D'OÙ EST PARTI CHAQUE CHAMPION (demandé : « savoir où le renvoyer une fois guéri ») :
   * id → le point fixe tenu d'où il est sorti, et son nom À L'ENVOI (le point peut tomber
   * ou changer de rang depuis). Un id absent = parti de la base. ⚠️ PRÉSENT, même vide, sur
   * tout groupe envoyé depuis la v0.1395 : absent = rapport d'avant, départ INCONNU — on ne
   * dit alors rien plutôt que d'annoncer « la base » à tort.
   */
  from?: Record<string, { id: string; label: string }>;
  faction: RaidFaction;
  /** Ids des aventuriers envoyés (le héros n'y figure pas). */
  escort: string[];
  win: boolean;
  /** 🩸 La part des PV de l'ennemi que le combat a entamée (0..1, `foeDealt`) : elle se
   *  reporte sur la troupe qui s'installe (`enemyWear.ts`). Absent des rapports d'avant. */
  dealt?: number;
  foes: number;
  slain: number;
  /** Abattus PAR aventurier. ⚠️ `foesDown` (la liste des corps) n'est plus stocké : seul
   *  son compte (`slain`) servait. Les rapports d'avant le portent encore, sans effet. */
  kills: Record<string, number>;
  heroKills: number;
  /** XP par aventurier : socle de mission + part des abattus (× distance). */
  xp: Record<string, number>;
  /** Aventuriers envoyés à l'infirmerie (défaite : tous ceux qui sont tombés). */
  hurt: string[];
  /** 🛡️ Miliciens MORTS au combat (défaite : tous ceux engagés ; victoire : ceux tombés).
   *  Absent = aucun milicien engagé. Ils ne vont pas à l'infirmerie : ils sont perdus. */
  militiaLost?: string[];
  /** 🩹 Blessés LÉGERS d'une victoire serrée (convalescence courte, `LIGHT_HURT`). Absent
   *  des rapports d'avant et des missions sans combat de groupe (failles, interceptions). */
  lightHurt?: string[];
  /** 🩹 LEGACY (avant v1.80.2) : la trousse divisait la convalescence. Plus jamais écrit,
   *  encore lu à l'encaissement des rapports d'avant. */
  healMult?: number;
  /** 🩹 Ceux que la trousse de soins a remis sur pied : ils auraient été blessés. Absent =
   *  pas de trousse, ou personne à soigner. */
  healed?: string[];
  /** 🤕 Le HÉROS revient blessé (mission PERDUE avec lui, sans trousse) : il passe à
   *  l'infirmerie à son retour à la base (`heroMissionWound`). Absent = indemne. */
  heroHurt?: true;
  /** 🩹 La trousse lui a évité cette blessure. */
  heroHealed?: true;
  journal: string[];
  /**
   * 🕳️ Ce qu'il faut pour REJOUER une incursion de faille (`riftStage.ts`) — et rien de
   * plus : le niveau dit qui l'on a croisé, le sillage de PV dit l'attrition.
   *
   * ⚠️ **SA PRÉSENCE EST CE QUI DIT « INCURSION »**, et c'est délibérément la SEULE source :
   * un camp n'en a pas. Deux façons de reconnaître une faille (ce champ et le `poiType` du
   * message) finiraient par se contredire, et l'écran dirait « camp pris » d'un côté et
   * « faille refermée » de l'autre.
   *
   * ⚠️ **ABSENT DES RAPPORTS D'AVANT LA v0.977** : ils se liront comme des camps et n'auront
   * pas de rejeu. On ne l'invente pas — la boîte ne garde que 30 messages, ça se résorbe.
   */
  rift?: {
    level: number;
    maxPv: number;
    pvTrail: number[];
    /** La vie de chaque monstre affronté (cf. `RiftRun.foeTrail`). Absent d'un rapport
     *  d'avant la v0.1216 : la barre de l'adversaire ne montre alors que sa chute. */
    foeTrail?: { maxPv: number; pv: number }[];
    /** ⚔️ Monstres déjà morts à l'entrée (incursions ratées d'avant) : le rejeu reprend à
     *  partir d'eux. Absent = faille intacte. */
    start?: number;
    /** ⚔️ Monstres morts APRÈS ce groupe et 💠 part du mana fixe versée — inscrits sur la
     *  faille à l'arrivée du rapport (`markRiftWounds`). Absents des rapports d'avant. */
    slainTotal?: number;
    paid?: number;
    /** Le duel contre le gardien (`bossReplaySteps`). Absent si la porte ne s'est pas
     *  ouverte, ou d'un rapport d'avant la v0.998 : la scène retombe alors sur un seul coup. */
    boss?: RiftBossReplay;
    /** 🕳️ Un gardien du GOUFFRE (`gouffreReplay`) : son étage, et les PV du groupe à l'entrée
     *  (il n'arrive pas frais). Jamais dans un rapport de la boîte. */
    floor?: number;
    startPv?: number;
  };
  /**
   * ⚔️ Ce qu'il faut pour REJOUER une interception en bataille rangée (`warbandStage.ts`).
   * Même statut que `rift` : il INSCRIT le combat, il ne décide rien — et sa présence est
   * ce qui dit « interception » (le verdict, le bouton de rejeu). Absent des rapports
   * d'avant la v0.1185 : ils n'ont ni rejeu ni verdict propre.
   */
  battle?: WarbandBattle;
  /** 🛣️ Récolte sans héros : les gardes sont TOMBÉS (le lieu a rendu son butin), mais une
   *  embuscade a été perdue sur la route. `win` reste faux (règle de l'XP du convoi) ; le
   *  verdict, lui, ne dit plus « repoussé ». Absent des rapports d'avant la v0.1283. */
  roadLost?: true;
  /** 🔙 Embuscade perdue à l'aller : demi-tour, lieu jamais atteint (ni gardes, ni récolte). */
  turnedBack?: true;
  /** 🐺 Le duel d'une TANIÈRE, résumé pour son rejeu (`bossReplaySteps`) — de quoi REJOUER,
   *  jamais de quoi recalculer. Absent des rapports d'avant la v0.1212. */
  den?: DenBattle;
  /** 🏚️ Ce que la fouille d'un héros tombé a rapporté (les consommables du LIEU, hors
   *  trouvailles de la route), pour son rejeu. Absent si la fouille n'a pas eu lieu. */
  fallen?: { supplies: SupplyStock };
  /** 🗼 Ce que la victoire a changé au siège, posé à l'ARRIVÉE du rapport (`dispelOverflow`).
   *  Absent : pas une interception gagnée, ou aucune armée marquée. */
  dispel?: 'dispersed' | 'late';
  /** ⚔️ ARRIVÉE TROP TARD (`supersedeLate`) : une autre équipe, arrivée avant, avait déjà
   *  terrassé le lieu. Rien à combattre, rien à prendre, rien d'appris. */
  late?: true;
}

/** FNV-1a 32 bits : un id de POI → une graine. */
function hashId(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Faction et taille d'un camp — DÉRIVÉES de l'id, jamais stockées.
 *
 * ⚠️ GÉNÉRATEUR SÉPARÉ, par construction : `spawnOne` ne tire rien de plus, donc la carte
 * reste identique au bit près. ⚠️ Un camp d'une carte sauvegardée AVANT les camps de faction
 * en a une aussi, sans migration ni normalisation. ⚠️ Ni la distance ni le niveau n'y
 * entrent : « de tout un peu partout » (seul le niveau suit la distance, règle v0.683).
 */
export function campSpecOf(poi: Pick<Poi, 'id' | 'type' | 'control'>): CampSpec | null {
  // 🏰 Un point de contrôle tenu par l'ennemi : SA troupe (tirée à chaque reprise), USÉE par
  // les combats qu'elle a livrés (`enemyWear.ts`). Tenu par
  // nous, il n'y a rien à attaquer.
  if (poi.type === 'control')
    return poi.control?.owner === 'enemy'
      ? { faction: poi.control.faction, size: troopSize(poi.control) }
      : null;
  if (poi.type !== 'camp' && poi.type !== 'lair' && poi.type !== 'den') return null;
  // 🐺 Une tanière abrite une BÊTE seule (`lone`) : pas de troupe, un seul corps à abattre.
  if (poi.type === 'den') return { faction: 'betes', size: CAMP_SIZES.den[0]!, lone: true };
  const rng = mulberry32((hashId(poi.id) ^ 0x6d2b79f5) >>> 0 || 1);
  const faction = CAMP_FACTIONS[Math.floor(rng() * CAMP_FACTIONS.length)]!;
  const sizes = CAMP_SIZES[poi.type];
  return { faction, size: sizes[Math.floor(rng() * sizes.length)]! };
}

/** 🛡️ Force des GARDES d'un lieu de récolte, en champions de référence (cf. `campFoe`).
 *  Décision de l'utilisateur (2026-09-22) : « toutes les mines ont des ennemis qu'il faut
 *  tuer pour y accéder », force « comme un petit camp ».
 *  ⚠️ DEMI-CRANS (2026-09-22, demandé par l'utilisateur) : 1 et 2 seuls faisaient sauter une
 *  même équipe de « gagné d'avance » à « perdu d'avance ». Mesuré (moyenne des champions de
 *  référence) : 1 → un champion ~82 % · 1,5 → deux champions ~100 %, un seul ~5 % · 2 → deux
 *  champions 74-97 % · 2,5 → trois champions ~99 %, deux seuls 23-55 %. Le nombre d'ennemis
 *  affiché suit (`campBodies` arrondit la taille). */
export const HARVEST_GUARD_SIZES: readonly number[] = [1, 1.5, 2, 2.5];
/** 🌱 RAMPE DE DÉBUT DE PARTIE : la taille des gardes vaut `start` au niveau 1 et monte de
 *  `perLevel` par niveau jusqu'à 1 (niveau 7). ⚠️ MESURÉE : sans elle, un héros seul de
 *  niveau 1 ne prenait AUCUN lieu (0 %, et 19 % au niveau 2) — or la récolte est l'or du
 *  débutant, et la moitié de ses lieux sont « au-dessus » (`riftLevelFor`). Avec : 61 à
 *  76 % des lieux pris seul aux niveaux 1-5, et rien ne change à partir du niveau 7. */
export const HARVEST_GUARD_RAMP = { start: 0.4, perLevel: 0.1 };
/** 🏛️ Gardes des ruines anciennes : un cran au-dessus d'une mine (un sceau se mérite). Mesuré
 *  (camps) : 2 → deux champions 74-97 % · 2,5 → trois champions ~99 % · 3 → trois champions
 *  ~80 %. */
const RUINS_GUARD_SIZES: readonly number[] = [2, 2.5, 3];

/**
 * 🔱⚜️ LES SCEAUX D'UNES RUINES ANCIENNES (2026-09-27, décision de l'utilisateur : « des ruines
 * à explorer pour les sceaux, au lieu des lieux où on les trouve actuellement ») — elles sont
 * désormais la SEULE source de sceaux : plus rien sur les failles (mana seul) ni les camps.
 * La FAMILLE est dérivée de l'id (générateur séparé, comme les gardes) : une ruine sur deux
 * garde des sceaux de champion, l'autre des sceaux d'objet — la carte l'annonce avant l'envoi.
 * - 🔱 champion : `RUINS_SEALS.championPerRank` × (1 + rang de la RUINE) — 9 en Bronze, 90 en
 *   Tout-puissant (v1.89.0, demandé : « lié au niveau de la ruine » ; 3 fixes avant). Même forme
 *   que les sceaux d'objet, et que le coût d'une ascension (4 × rang visé) ;
 * - ⚜️ objet : `RUINS_SEALS.gearPerRank` × (1 + rang du joueur) (sans rang, v0.1138).
 * ⚠️ MESURÉ sur de vraies cartes (6 × 14 jours, niveaux 12/30/60) : 1,67 ruines par jour, une
 * sur deux de chaque famille — contre 7,9 camps et repaires (qui rendaient 1 + rang sceaux
 * d'objet chacun) et 1 à 2 failles (1,5 sceau de champion en moyenne). Les valeurs gardent
 * ce débit (`ruinsSeals.test`) : les sceaux sont plus RARES à trouver, plus gros à la fois.
 */
// ⚖️ 2026-10-08 (demandé : « les sceaux de champion sont très durs à avoir comparé à ceux des
// items ») : faire monter un champion d'un rang coûte autant de sceaux de champion (4 × rang)
// que de sceaux d'objet pour ses 4 pièces (4 × rang). L'offre s'aligne : 9 × (1 + rang) des
// deux côtés (c'était 3 côté champion, soit 3 fois moins pour le même besoin).
// ⚠️ v1.218 (audit 2026-10-15, décision de l'utilisateur) : 9 → 6 côté champion. Mesuré
// (`ascensionRhythm`) : à 4, 37 % du vivier d'un joueur très actif bute ; à 6, moins de
// 5 % — la règle « offre = besoin » du 2026-10-08 tient encore. Les ruines
// cumulées à l'Éveil (runes) et au Scriptorium rendaient l'ascension d'un champion presque
// gratuite en sceaux ; on garde le côté objet (les pièces ont moins d'autres sources).
export const RUINS_SEALS = { championPerRank: 6, gearPerRank: 9 } as const;
/** 🔱 Les sceaux de champion d'une ruine de ce niveau : 3 × (1 + son rang). */
export function ruinsChampionSeals(level: number): number {
  return RUINS_SEALS.championPerRank * (1 + characterRank(Math.max(1, level)).rankIndex);
}
export function ruinsSealKind(poi: Pick<Poi, 'id'>): SealDrop['kind'] {
  return mulberry32((hashId(poi.id) ^ 0x2545f491) >>> 0 || 1)() < 0.5 ? 'champion' : 'gear';
}
export function ruinsSeals(poi: Pick<Poi, 'id' | 'level'>, playerLevel: number): SealDrop {
  if (ruinsSealKind(poi) === 'champion')
    return {
      kind: 'champion',
      rank: characterRank(Math.max(1, poi.level)).rankIndex,
      n: ruinsChampionSeals(poi.level),
    };
  return {
    kind: 'gear',
    rank: 0,
    n: RUINS_SEALS.gearPerRank * (1 + characterRank(Math.max(1, playerLevel)).rankIndex),
  };
}
/** 🏚️ Combien de consommables rapporte la fouille d'un héros tombé : 2, +1 tous les 30 niveaux. */
export function fallenSupplyCount(level: number): number {
  return 2 + Math.floor(Math.max(1, level) / 30);
}

/**
 * 🛡️ Les gardes d'une mine, d'un puits, d'un sanctuaire, d'archives ou d'une mine de mana —
 * DÉRIVÉS de l'id, jamais stockés, patron exact de `campSpecOf`.
 * ⚠️ GÉNÉRATEUR SÉPARÉ (constante XOR propre, ≠ camps et failles) : le spawn ne tire rien de
 * plus, la carte reste identique au bit près, et un lieu déjà sur une carte sauvegardée a ses
 * gardes sans migration. ⚠️ Distinct de `campSpecOf`, qui reste « ce qui se RÉSOUT comme un
 * camp » (la dispatch du store s'y fie) : un lieu gardé se résout comme une récolte.
 */
export function harvestGuardOf(poi: Pick<Poi, 'id' | 'type' | 'level'>): CampSpec | null {
  if (!HARVEST_TYPES.has(poi.type)) return null;
  // 💠 UNE MINE DE MANA N'A PAS DE GARDES (v0.1187, décision de l'utilisateur) : les monstres
  // de sa faille sont PARTIS attaquer la base (c'est le débordement). Et c'est ce qui lui rend
  // le rang de sa faille — gardée par 1 à 2,5 ennemis tirés au hasard, une mine laissée par
  // une faille Or noir s'affichait (et payait) « Argent ★5 », puisque le rang affiché est la
  // DIFFICULTÉ (`poiDifficultyLevel`). Sans gardes, difficulté = niveau de la faille.
  if (poi.type === 'mana_mine') return null;
  // 🏚️ Les ruines d'un héros tombé : personne ne les garde, on y fouille.
  if (poi.type === 'fallen') return null;
  // 💎 Le filon affleure : personne ne le garde, on l'extrait.
  if (poi.type === 'vein') return null;
  const rng = mulberry32((hashId(poi.id) ^ 0x5851f42d) >>> 0 || 1);
  const drawn = CAMP_FACTIONS[Math.floor(rng() * CAMP_FACTIONS.length)]!;
  // 🏴‍☠️ Une caravane pillée l'est par des BANDITS (le tirage reste consommé : le flux ne décale pas).
  const faction = poi.type === 'plunder' ? 'bandits' : drawn;
  // 🏛️ Les ruines anciennes gardent des sceaux, la caravane son or : gardes plus nombreux.
  const sizes =
    poi.type === 'ruins' || poi.type === 'plunder' ? RUINS_GUARD_SIZES : HARVEST_GUARD_SIZES;
  const base = sizes[Math.floor(rng() * sizes.length)]!;
  const ramp = Math.min(
    1,
    HARVEST_GUARD_RAMP.start + HARVEST_GUARD_RAMP.perLevel * Math.max(0, poi.level - 1),
  );
  return { faction, size: base * ramp };
}

/**
 * ⚔️ CE QUE CE LIEU ALIGNE : les défenseurs qu'un groupe y affrontera, camp comme lieu de
 * récolte gardé — `null` quand il n'y a personne à combattre.
 * ⚠️ SOURCE UNIQUE de la dispatch : le spawn (qui en dérive le niveau des ennemis), le rang
 * affiché, le % de réussite annoncé et la fiche la lisent. Quatre copies finiraient par
 * diverger d'un type de lieu, et la carte annoncerait un rang qu'elle ne fait pas combattre.
 * ⚠️ Une faille, une bande en marche et l'arène rendent `null` : leur effectif ne se dérive
 * pas de l'id (il dépend du temps, ou du niveau du joueur) et se dit ailleurs.
 */
export function poiForceOf(poi: Pick<Poi, 'id' | 'type' | 'level'>): CampSpec | null {
  return campSpecOf(poi) ?? harvestGuardOf(poi);
}

export interface Poi {
  id: string;
  type: PoiType;
  /** Route dangereuse, TÉLÉGRAPHIÉE dans l'UI avant l'envoi : plus d'embuscades, mais
   *  une récompense renforcée quand on les repousse. Le choix du POI cesse d'être
   *  « le plus proche » pour devenir un vrai arbitrage risque/gain.
   *  ⚠️ TIRÉ AU SPAWN et jamais retouché : c'est ce qui le rend annonçable. Le harcèlement
   *  des failles, lui, vit dans `riftPeril` — deux CAUSES distinctes, un seul effet
   *  (`routePerilous`), parce que l'écran doit pouvoir dire LAQUELLE et que l'une des deux
   *  est actionnable (refermer ses failles AVANT 7 j empêche toute embuscade). */
  perilous?: boolean;
  /** 🧿 Faille déjà scellée par un sceau de brèche (`sealRift`) : un seul par faille. */
  sealed?: boolean;
  /** 🕳️ Harcelé par les monstres EMBUSQUÉS d'une faille qui a débordé (v0.1009 ; avant :
   *  par toute faille ouverte). ⚠️ DÉRIVÉ, recalculé à chaque `advanceWorld` : il s'éteint
   *  tout seul quand l'embuscade expire. Ne jamais l'écrire ailleurs — il serait faux dès
   *  le tick suivant. Le NOM est gardé : il est sérialisé dans les cartes existantes. */
  riftPeril?: boolean;
  /** 🪺 À portée d'un NID de l'île 2 (`islandConquest`) : embuscades doublées. ⚠️ DÉRIVÉ,
   *  recalculé à chaque tick de la conquête : il s'éteint quand le nid tombe. */
  nestPeril?: boolean;
  /** 🔮 Faille née CORROMPUE sur l'île 5 (`islandConquest`) : vieillie d'un jour par sanctuaire
   *  maudit debout, une seule fois. */
  corrupt?: boolean;
  /** 🐫 Île 4 : un CONVOI DE RAVITAILLEMENT du seigneur de guerre (une bande en marche d'un
   *  camp de guerre vers la forteresse, `warlordConvoys`). Arrivé, il la renforce. */
  convoy?: true;
  /** 🕳️ Niveau sur lequel se calcule le TRAJET (v0.1012). ⚠️ Posé seulement quand le niveau
   *  du lieu NE DÉCOULE PAS de sa distance — une faille (niveau tiré par rang) et ce qu'elle
   *  laisse (mine, bande). Sans lui, une faille Bronze posée au bout de la carte prenait
   *  30 % de temps en moins qu'un autre lieu au même endroit : le trajet ne se lisait plus
   *  sur la carte. Absent → le niveau du lieu (tous les autres POI, et les failles d'avant). */
  travelLevel?: number;
  /** ⚠️ LEGACY (v0.1028 → v0.1153) : plus écrit ni lu. Les récompenses suivent désormais la
   *  DIFFICULTÉ affichée (`poiDifficultyLevel`), plus une fenêtre tirée à part. Le champ reste
   *  dans le type parce que les cartes sauvegardées le portent encore. */
  rewardLevel?: number;
  /** ⚔️ BANDE EN MARCHE uniquement — la faction héritée de sa faille, et son point de
   *  DÉPART. ⚠️ `from` est immuable : la marche s'interpole de là vers la ville, donc la
   *  recalculer depuis la position courante la ferait ralentir à chaque tick sans jamais
   *  arriver. `x`/`y`/`distNorm`, eux, sont RECALCULÉS à chaque `advanceWorld`. */
  faction?: RaidFaction;
  from?: { x: number; y: number };
  /** ⚔️ Où la marche S'ARRÊTE : la ville par défaut (bande de faille, armée de siège), le
   *  point fixe qu'elle vient reprendre pour une reprise (`fieldArmy.ts`). */
  to?: { x: number; y: number };
  /** 🧭 Point de passage d'une marche (centre d'une île 2 à 5) : `from` → `via` → `to`. */
  via?: { x: number; y: number };
  /** ⚔️🗼 ARMÉE EN CAMPAGNE (`fieldArmy.ts`) : l'armée d'un siège de la base ou d'une
   *  reprise de point fixe, repérée dans le rayon de détection, qu'on peut attaquer avant
   *  qu'elle n'arrive. Absent = bande de faille ordinaire. */
  army?: FieldArmyTag;
  /** ⚔️🕳️ Bande de faille : la part déjà abattue par des interceptions ratées. ⚠️ JAMAIS
   *  PERSISTÉE ICI — elle vit sur le débordement de la base (`RiftOverflow.cut`) ; les
   *  appelants la posent sur une COPIE au moment d'estimer ou de résoudre
   *  (`withRiftCut`, rift.ts). Absente = bande intacte. */
  riftCut?: number;
  /** ⚔️🕳️ Faille : monstres déjà abattus par des incursions ratées (les premiers, ceux de
   *  l'entrée). Ils ne reviennent pas (`riftSlainOf`, rift.ts). Absent = intacte. */
  riftSlain?: number;
  /** 💠 Faille : part de son mana fixe déjà versée par des incursions ratées (0..1). La
   *  fermeture ne paie que le reste. Absent = rien versé. */
  riftPaid?: number;
  /** 🏰 Point de contrôle uniquement : son état (`controlPoints.ts`). */
  control?: ControlState;
  setId?: string; // 'lair' uniquement : set ciblé
  level: number;
  x: number; // coord carte (0..100)
  y: number;
  distNorm: number; // distance normalisée ville↔POI (0..1) → temps de trajet
  spawnedAt: number; // ms epoch
  expiresAt: number; // ms epoch (le POI disparaît si non fait)
}

export interface ExpeditionMap {
  seed: number;
  spawnCount: number; // compteur de spawns → rng déterministe par spawn
  pois: Poi[];
  nextSpawnAt: number; // ms epoch du prochain spawn possible
  /** 🕳️ Compteur de failles — SÉPARÉ de `spawnCount`, et c'est volontaire : partagé, une
   *  faille décalerait le flux aléatoire de tous les spawns suivants, donc la carte de
   *  chaque joueur changerait de composition sans raison. Absent des cartes sauvegardées
   *  avant les failles → lu comme 0, aucune migration. */
  riftCount?: number;
  /** ms epoch de la prochaine faille possible (idem : absent = « dès maintenant »). */
  nextRiftAt?: number;
  /** 🐫 Les monstres EMBUSQUÉS autour d'une faille qui a débordé (v0.1009). Absent des
   *  cartes d'avant → aucune embuscade, aucune migration. */
  ambushes?: RiftAmbush[];
  /** 🗺️ Les départs (héros et équipes) des 7 derniers jours : l'UTILISATION de la carte, qui
   *  règle son harcèlement (`mapHarass`). Absent des cartes d'avant → 0, aucune migration. */
  departures?: number[];
  /** 🩸 Les trajets d'ATTAQUE (un voyage qui va COMBATTRE un lieu : camp, repaire, tanière,
   *  lieu gardé, lieu fixe ennemi, objectif, forteresse, citadelle, interception), datés de
   *  l'ARRIVÉE comme `departures` (mêmes règles de fenêtre et de demi-tour). Ce sont eux, et
   *  eux seuls, qui renforcent les troupes ennemies usées (`healWear`). Absent des cartes
   *  d'avant → aucun renfort à rattraper, aucune migration. */
  attackTrips?: number[];
  /** 🏝️ MODE ARCHIPEL (`archipelago.ts` ; tous les comptes depuis la bascule, étape 7) : l'île active et le
   *  plafond de niveau de ses lieux. Absent = la carte d'avant, rien ne change. */
  archipel?: {
    island: number;
    levelCap: number;
    /** 🎲 Le dernier créneau d’événement à choix déjà joué (`mapEvents`). */
    eventDone?: number;
    /** 🏝️ Le niveau d'ENTRÉE de l'île (`Island.minLevel`) : lieux et armées tirent leur rang
     *  entre le sien et celui du joueur. Absent (cartes d'avant, île 1) = 1. */
    levelFloor?: number;
    /** 🏝️ Les objectifs et la forteresse ABATTUS (ids) : ils ne reviennent jamais. */
    destroyed?: string[];
    /** 🏝️ L'île est PACIFIÉE depuis cet instant : plus aucune attaque. */
    pacifiedAt?: number;
    /** ⛵ L'île a été QUITTÉE vers l'île suivante (`vacateIsland`) : pacifiée d'office, vidée de
     *  ses lieux (seuls ses lieux fixes restent) et plus rien n'y apparaît, même au retour. */
    vacatedAt?: number;
    /** ⛺ Prochain PILLAGE des camps de brigands (île 1) sur la réserve des bâtiments. */
    pillageAt?: number;
    /** 🏰 Le coffre de la forteresse a été déposé (`fortressReward`) : une seule fois. */
    chestAt?: number;
    /** 🪺 Île 2 : les NIDS apparus en route (`spawnNests`) — index d'objectif, naissance, place. */
    nests?: { i: number; at: number; x: number; y: number; d: number }[];
    /** 🪺 La dernière sortie comptée pour les apparitions de nids (`spawnNests`). */
    nestFrom?: number;
    /** 🪺 Sorties comptées depuis le dernier nid apparu. */
    nestCharge?: number;
    /** 🪺 LEGACY (pontes d'avant le 2026-10-04) : retiré à la première apparition. */
    nestLaid?: Record<string, number>;
    /** 🪦 LEGACY (île 3, avant les objectifs éteints) : l'heure de chute de chaque cimetière,
     *  qui se relevait 3 jours plus tard. Plus écrit. */
    razedAt?: Record<string, number>;
    /** 🕯️ Île 3 : les objectifs ÉTEINTS (id → braise), qui se rallument au fil des sorties
     *  (`relightObjectives`). */
    embers?: Record<string, ObjectiveEmber>;
    /** 🕯️ La dernière sortie comptée pour les braises. */
    emberFrom?: number;
    /** 🏅 Les JALONS d'île franchis (id `isl_mile_<île>_<n>` → marque) : cochés une fois pour
     *  toutes (`settleMilestones`). Absent sur une carte d'avant ou une île sans jalons. */
    milestones?: Record<string, { at: number; silent?: true }>;
    /** LEGACY (îles 4 et 5, avant les v1.66.0 / v1.67.0) : la prochaine sortie de l'armée ou de
     *  l'invasion, à l'horloge. Elles partent aux sorties (`sorties`) ; effacé au premier tick. */
    warAt?: number;
    /** 🐫 LEGACY (avant la v1.66.0) : la prochaine sortie d'un convoi, à l'horloge. */
    convoyAt?: number;
    /** 🗺️ Les mouvements ennemis calés sur les sorties (`sortieClock.sortieFires`). */
    sorties?: Partial<Record<'warlord' | 'convoy' | 'invasion', SortieClock>>;
    /** 🐫 Les convois en route (id, arrivée à la forteresse). */
    convoys?: { id: string; at: number }[];
    /** 🐫 Les convois ARRIVÉS : chacun renforce la forteresse (`convoyBonus`). */
    delivered?: string[];
    /** 🌀 Île 5, « puis sans fin » (`ENDLESS`) : la brèche maudite abattue `tier` fois, la
     *  dernière à `at` ; `paid` = coffres déjà déposés (`endlessReward`). */
    endless?: { tier: number; at?: number; paid?: number };
    /** 🕳️ Le Gouffre des champions (`gouffre.ts`) : le donjon de passage, son équipe et le
     *  record. Il suit le joueur d'une île à l'autre (`placeGouffre`). Absent = jamais apparu. */
    gouffre?: GouffreState;
  };
  /** 🏯 Les citadelles MISES DE CÔTÉ pendant le mode archipel (`ensureControls`) : elles ne
   *  vont pas sur une île, mais leur palier, leur trêve et leurs destructions doivent revenir
   *  intacts en quittant l'île. Absent hors archipel. */
  citadelStash?: Poi[];
  /** ⛵ Les îles VISITÉES qu'on a quittées (`crossing.ts`), rangées telles quelles par numéro :
   *  même forme qu'une carte, leur `archipel` compris. Leurs lieux tenus produisent toujours
   *  (récolte à distance) ; le reste est figé jusqu'au retour. Absent hors archipel. */
  islands?: Record<string, ExpeditionMap>;
  /** ⛵ La traversée réservée ou en cours (débarquement à `arriveAt`). */
  crossing?: Crossing;
  /** ⛵ Des champions qui naviguent SANS le héros entre deux îles déjà visitées
   *  (`startSailing`) : la carte active ne change pas, ils changent d'île à l'arrivée
   *  (`settleSailings`). Absent quand il n'y en a pas. */
  sailings?: Crossing[];
  /** 🎯 Les objectifs du jour déjà ATTEINTS (`dailyObjectives.ts`, marque « latched ») : le numéro du jour
   *  logique et les types atteints. La seule chose stockée des objectifs (le reste se dérive) ; propre à l'île.
   *  Absent = rien d'atteint. ⚠️ `advanceWorld` la recopie. */
  daily?: { day: number; done: ObjectiveKind[] };
  /** 🏰 Le héros RAPPELÉ de la forteresse rentre à la base à cet instant (occupé d'ici là). */
  heroReturnAt?: number;
  /** 🧭 D'OÙ et QUAND le héros est parti pour rentrer à pied (rappel, demi-tour, lieu perdu) :
   *  sans ce point la carte ne savait pas dessiner son retour. Absent sur un retour d'avant. */
  heroReturnFrom?: { x: number; y: number; at: number };
  /** 🛡️ La RÉSERVE DE MILICE d'une île RANGÉE (règle 5 : une réserve par île, produite par
   *  la Caserne sur place même en ton absence). ⚠️ Jamais sur la carte ACTIVE : la réserve de
   *  l'île où tu es vit dans `base.militia`. Échangée au débarquement (`landCrossing`). */
  militia?: MilitiaState;
}

/** ⛵ Une traversée d'une île à l'autre (`crossing.ts`). */
export interface Crossing {
  from: number;
  to: number;
  bookedAt: number;
  /** Le départ : à la réservation, ou au retour des troupes encore en marche. */
  departAt: number;
  arriveAt: number;
  /** Les champions embarqués (avec le héros pour `crossing`, seuls pour `sailings`). */
  ids: string[];
  /** 🛡️ Vers l'avant : combien de miliciens laisser sur chaque lieu fixe de l'île quittée
   *  (id du lieu → nombre), appliqué au débarquement (`applyMilitiaPlan`). */
  militiaPlan?: Record<string, number>;
  /** ⛵🛡️ Une navigation de MILICIENS seuls (`militiaSea.ts`) : combien sont à bord (`ids`
   *  vide). Ils rejoignent la réserve de l'île où ils accostent. */
  militia?: number;
  /** ⛵🏰 Les miliciens vont sur CE lieu fixe de l'île d'arrivée (`shipMilitiaToPoint`) : sa
   *  place leur est gardée pendant la mer ; sans place à l'arrivée, ils restent en réserve. */
  militiaTo?: string;
}

/** 🏝️ Le niveau de trajet d'un lieu POSÉ en mode archipel : 0, donc aucun multiplicateur de
 *  niveau (`travelOneWayMin`) — sur une île, le temps ne dépend que de la distance. */
export const ARCHIPEL_TRAVEL_LEVEL = 0;

/** 🗺️ L'horloge d'un mouvement ennemi calé sur les sorties : la dernière sortie lue (`from`),
 *  les sorties comptées depuis le dernier départ (`charge`), le nombre de départs (`fired`) et
 *  l'instant du dernier (`last`, pour l'écart minimal). */
export type SortieClock = { from: number; charge: number; fired: number; last?: number };

/** 🕯️ Un objectif d'île ÉTEINT (`EMBER`) : abattu à `at`, il se rallume après `need` sorties
 *  (`charge` comptées) ; `ready` = la sortie qui a atteint le compte (il attend alors le
 *  plancher `EMBER.floorMs`, ou que la citadelle se rallume). `x`/`y` : sa place, où il
 *  reste dessiné grisé et où rien d'autre n'apparaît (absente des braises d'avant la v1.233,
 *  remise au tick suivant). */
export type ObjectiveEmber = {
  at: number;
  need: number;
  charge: number;
  ready?: number;
  /** 🧂 Salé : le plancher s’allonge de `EMBER.saltMs`, une fois. */
  salted?: true;
  x?: number;
  y?: number;
};

/** 🗺️ La fenêtre sur laquelle on compte les départs. */
const DEPARTURE_WINDOW_MS = 7 * 24 * 3600_000;

/** 🗺️ Les départs gardés : ceux de la fenêtre, et ceux encore en route (datés de leur
 *  ARRIVÉE, dans le futur). */
function keptDepartures(map: Pick<ExpeditionMap, 'departures'>, now: number): number[] {
  return (map.departures ?? []).filter((t) => t > now - DEPARTURE_WINDOW_MS);
}

/** 🗺️ Les départs encore dans la fenêtre, ARRIVÉS à destination. */
export function recentDepartures(map: Pick<ExpeditionMap, 'departures'>, now: number): number[] {
  return keptDepartures(map, now).filter((t) => t <= now);
}

/**
 * 🗺️ Un départ de plus sur la carte (héros ou équipe), les vieux oubliés.
 *
 * ⚠️ Il est daté de l'ARRIVÉE du voyage (`at`), pas de l'envoi : il ne compte (nids,
 * harcèlement) qu'une fois le voyage arrivé. Un voyage à qui l'on fait faire DEMI-TOUR —
 * possible seulement avant l'arrivée (`recallBlocker`) — n'a donc jamais compté, et
 * `forgetDeparture` le retire (demandé, 2026-10-04 : « les nids ne comptent pas les
 * attaques concernées par un demi-tour »).
 */
export function recordDeparture(
  map: ExpeditionMap,
  now: number,
  at: number = now,
  /** 🩸 Le voyage va combattre un lieu (`isAttackTarget`) : il compte aussi dans `attackTrips`. */
  attack = false,
): ExpeditionMap {
  const next = { ...map, departures: [...keptDepartures(map, now), at].slice(-200) };
  if (!attack) return next;
  const kept = keptAttackTrips(map, now);
  return { ...next, attackTrips: [...kept, at].slice(-200) };
}

/** 🩸 Les trajets d'attaque gardés : la même fenêtre que les départs. */
function keptAttackTrips(map: Pick<ExpeditionMap, 'attackTrips'>, now: number): number[] {
  return (map.attackTrips ?? []).filter((t) => t > now - DEPARTURE_WINDOW_MS);
}

/** ⚔️ Aller à ce lieu, c'est aller COMBATTRE (un trajet d'attaque, `attackTrips`) : lieu gardé,
 *  convoi, lieu fixe tenu par l'ennemi. Pas une récolte libre, un renfort ou un transfert. */
export function isAttackTarget(p: Poi): boolean {
  if (p.type === 'control') return p.control?.owner === 'enemy';
  return !!(campSpecOf(p) || harvestGuardOf(p) || isRiftPoi(p) || isWarbandPoi(p) || p.convoy);
}

/** ⚡ Un boost avance l'arrivée d'un voyage : son départ (daté de l'arrivée) suit, sinon un
 *  demi-tour ne le retrouverait plus. Rend la MÊME carte s'il n'y était pas. */
export function moveDeparture(map: ExpeditionMap, from: number, to: number): ExpeditionMap {
  const list = map.departures ?? [];
  const i = list.indexOf(from);
  if (i < 0 || from === to) return map;
  const moved = { ...map, departures: list.map((t, k) => (k === i ? to : t)) };
  const trips = map.attackTrips ?? [];
  const j = trips.indexOf(from);
  return j < 0 ? moved : { ...moved, attackTrips: trips.map((t, k) => (k === j ? to : t)) };
}

/** 🔙 Le départ d'un voyage rappelé (daté de son arrivée prévue `at`) ne compte pas : il
 *  est retiré, une seule fois. Rend la MÊME carte s'il n'y était pas. */
export function forgetDeparture(map: ExpeditionMap, at: number): ExpeditionMap {
  const list = map.departures ?? [];
  const i = list.indexOf(at);
  if (i < 0) return map;
  const rest = [...list.slice(0, i), ...list.slice(i + 1)];
  const out: ExpeditionMap = { ...map };
  if (rest.length) out.departures = rest;
  else delete out.departures;
  // 🩸 Le trajet d'attaque rappelé ne renforcera pas non plus l'ennemi.
  const trips = map.attackTrips ?? [];
  const j = trips.indexOf(at);
  if (j >= 0) {
    const left = [...trips.slice(0, j), ...trips.slice(j + 1)];
    if (left.length) out.attackTrips = left;
    else delete out.attackTrips;
  }
  return out;
}

/** 🐫 Une embuscade laissée par une faille qui a débordé : là où elle était, jusqu'à
 *  `until`. ⚠️ Elle SURVIT à la faille (qui devient une mine de mana) et à la bande qui
 *  marche sur la base : ce sont les monstres qui sont RESTÉS. */
export interface RiftAmbush {
  id: string;
  x: number;
  y: number;
  until: number;
}

/** ⚠️ CE QUI COMPTE DANS LE QUOTA GÉNÉRAL (`poiCap`/`poiFloor`, 20). Les **failles** ont
 *  le LEUR (`riftCap`/`riftFloor`) et les **mines résiduelles** ne sont pas un spawn mais
 *  la CONSÉQUENCE d'un débordement. Les faire entrer dans le quota volerait des places aux
 *  mines, camps, puits et épaves — dont l'économie est MESURÉE (`campEconomy`, `goldSink`,
 *  `scrapEconomy`) : les failles s'AJOUTENT à la carte, elles ne la remplacent pas. */
// ⚠️ Hors quota : ce sont des CONSÉQUENCES, pas des spawns. Les failles ont leur propre
// quota ; la mine résiduelle et la bande en marche sont ce qu'une faille LAISSE en
// débordant. Les compter volerait une place à une mine, un camp ou une épave — or le débit
// de la carte est mesuré (`campEconomy`, `goldSink`).
const OUT_OF_QUOTA: ReadonlySet<PoiType> = new Set<PoiType>([
  'rift',
  'mana_mine',
  'warband',
  // 🏰 Fixe et permanent : il ne prend la place d'aucun lieu ordinaire.
  'control',
]);

/** 🎲 PLUS AUCUN DÉGRADÉ DE DISTANCE (v0.1013). Le niveau d'un lieu est tiré au hasard dans
 *  la fenêtre (`placePoiOfType`), celui d'une faille par rang (`riftLevelFor`) : aucun des
 *  deux ne découle de l'éloignement, donc le filtre `levelFitsDistance` (qui élaguait ce qui
 *  était « trop fort pour sa distance », v0.688) est RETIRÉ — il aurait effacé au tick suivant
 *  tout lieu fort tiré près de la ville, et avec lui les exemptions qu'il fallait lui
 *  arracher pour la faille, sa mine et la bande en marche. Seul le TRAJET reste lié à la
 *  distance (`travelLevel`). */
export const isQuotaPoi = (p: Pick<Poi, 'type'>): boolean => !OUT_OF_QUOTA.has(p.type);
export const isRiftPoi = (p: Pick<Poi, 'type'>): boolean => p.type === 'rift';
/** 🏯 Une citadelle ABATTUE se reconstruit pendant sa trêve (`truceUntil`, 3 jours) : elle est
 *  INACTIVE — grisée sur la carte, et on ne peut pas l'attaquer (demandé par l'utilisateur).
 *  Rend l'instant où elle redevient attaquable, 0 si elle l'est déjà. */
export function citadelRestingUntil(p: Pick<Poi, 'control'>, now: number): number {
  const c = p.control;
  if (c?.kind !== 'citadel') return 0;
  const t = c.truceUntil ?? 0;
  return t > now ? t : 0;
}

/**
 * 🐫 Cette route est-elle dangereuse ? — **LE SEUL prédicat**, deux causes.
 *
 * `perilous` est tiré au spawn et ne bouge jamais ; `riftPeril` est dérivé des failles
 * ouvertes à portée et s'éteint quand on les referme. Les CONSOMMATEURS (`roadFoe`,
 * `ambushChance`, le nombre de jambes, le butin, les rencontres du héros) ne doivent
 * connaître que l'effet — sinon l'un d'eux finirait par oublier l'une des deux causes,
 * et une route irradiée serait dangereuse pour le combat mais pas pour les embuscades.
 */
export const routePerilous = (p: Pick<Poi, 'perilous' | 'riftPeril' | 'nestPeril'>): boolean =>
  !!p.perilous || !!p.riftPeril || !!p.nestPeril;

export interface ExpeditionOutcome {
  win: boolean;
  /** 🪬 Runes multicolores tombées sur le lieu (réussi, avec au moins un champion).
   *  ⚠️ Un TABLEAU de couleurs sur un voyage parti avant la bascule : lire `runeCount`. */
  runes?: number | readonly RuneTier[];
  gold: number; // crédité au RETOUR
  energy: number; // ⚡ énergie de jeu (puits) → crédite login_energy
  summonStones: number; // 🔮 pierres d'invocation → coût des boss de palier
  /** 💠 Pierres de mana — la monnaie du gacha de champions. ⚠️ Elle n'a pas encore de
   *  PUITS (le gacha n'existe pas) : elle s'ACCUMULE, et c'est l'ordre voulu
   *  (failles → pierres de mana → gacha). À ne pas confondre avec une devise MORTE, dont
   *  le puits a été retiré — ici il arrive. */
  mana: number;
  /** 🔱⚜️ Sceaux — les RUINES ANCIENNES seules (`ruinsSeals`, 2026-09-27). Absent partout
   *  ailleurs. */
  seals?: SealDrop;
  /** 🎒 Consommable trouvé en route (`rollSupplyDrop`), crédité à l'encaissement. */
  supplies?: SupplyStock;
  item: Omit<Item, 'id'> | null; // la « prise » principale (pièce de set / objet) ou null
  items?: Omit<Item, 'id'>[]; // ARÈNE : plusieurs objets (1 par palier de vagues) ; `item` = le 1er
  key: number; // clé de Labyrinthe (consolation rare)
  reconBonus: number; // +fraction de réussite au prochain essai (échec)
  /** Multiplicateur sur la jambe RETOUR (1 = normal). Un passage découvert ramène
   *  le héros plus tôt — le seul effet qui joue sur le TEMPS. */
  returnMult: number;
  /** 🔙 Embuscade perdue à l'ALLER : l'équipe fait demi-tour avec ses blessés, sans avoir
   *  atteint le lieu. Part du trajet aller parcourue au moment du demi-tour (0..1) : le
   *  rapport tombe à cet instant et le retour dure autant que le chemin fait. */
  turnBack?: number;
  waves?: number; // 'arena' uniquement : nombre de vagues tenues
  party?: PartyResult; // ⚔️ camp de faction attaqué en groupe
  text: string; // texte du rapport
}

export interface ActiveExpedition {
  poi: Poi;
  sentAt: number;
  midAt: number; // arrivée à l'objectif (résolution + rapport)
  returnAt: number; // retour en ville (butin crédité)
  goldCost: number;
  seed: number;
  outcome: ExpeditionOutcome; // calculé au DÉPART, révélé/crédité aux timestamps
  reported?: boolean; // le rapport a-t-il déjà été déposé dans la boîte (à midAt) ?
  /** 🔍 Temps de fouille sur place avant le rapport (cf. `Voyage.dwellMs`). */
  dwellMs?: number;
  /** 🏰 SORTIE d'un point fixe (2026-09-29) : l'équipe part de ce point et y REVIENT au lieu
   *  de la ville. `origin` sert au dessin (`travelPosition`), `homeId` au retour en garnison. */
  origin?: { x: number; y: number };
  homeId?: string;
  /** 🧝 Le héros est parti de son POSTE (`homeId`) : à son retour il y reprend sa place
   *  (`heroBackToPost`). Son instantané de défenseur, pris au départ. */
  homeHero?: PostedHero;
  /** 🔙 Demi-tour sur une embuscade perdue à l'aller (cf. `Voyage.turnBack`). */
  turnBack?: number;
  /** 🔙 Demi-tour DEMANDÉ par le joueur en chemin (`recallVoyage`, party.ts) : le lieu
   *  n'est jamais atteint, aucun rapport n'est déposé, rien n'est gagné ni perdu. */
  recalled?: true;
  /** 🏥 Le voyage a déjà été réparti à l'arrivée (`splitToBase`, party.ts) : ceux qui
   *  rentrent à la base en sont partis. Posé une fois, pour ne pas répartir deux fois. */
  baseSplit?: true;
  /** ⚔️🧭 Un groupe-COMPAGNON d'une attaque combinée : il voyage (tracé, retour) mais ne
   *  dépose AUCUN rapport — c'est le groupe principal qui porte le combat. */
  wingOf?: string;
  /** ⚔️🧭 Les champions de CE voyage, quand il n'est qu'un groupe d'une attaque combinée :
   *  le rapport (`outcome.party.escort`) est partagé par tous les groupes et les liste tous.
   *  Absent pour une équipe ordinaire (son escorte EST le voyage) — `tripCrew`. */
  crew?: string[];
  /** 🏰 ASSAUT d'un point fixe : le retour (minutes) selon l'issue. `lost` = tout le monde
   *  rentre, au pas de toute l'équipe ; `won` = seuls le héros et les champions en trop
   *  rentrent, à LEUR pas (0 si personne ne rentre). `returnAt` vaut d'abord `lost`, et n'est
   *  raccourci qu'à l'arrivée (`shortenWonReturn`) — sinon la durée affichée trahirait
   *  l'issue avant le combat. */
  returnLegs?: { won: number; lost: number };
}

// Rapport déposé dans la boîte à messages 📬 à l'arrivée à l'objectif.
/** 🕳️💥 Ce qu'un DÉBORDEMENT de faille laisse pour son rejeu (`overflowStage.ts`). */
export interface OverflowReplay {
  faction: RaidFaction;
  level: number;
  /** Lieux alentour harcelés par les embusqués pendant `ambushMs`. */
  ambushed: number;
  /** Une base existait : l'autre moitié marche sur elle (siège suivant renforcé). */
  marching: boolean;
}

export interface ExpeditionMessage {
  id: string;
  /** ⚠️ OPTIONNEL depuis que la boîte porte AUSSI le coffre de Défi 360 (v0.715) : un
   *  coffre ne vient d'aucun point d'intérêt. Lui inventer un type de POI bidon aurait
   *  mis un mensonge dans la donnée pour éviter un point d’interrogation dans le type —
   *  et l'écran aurait affiché « Puits » sur un coffre. */
  poiType?: PoiType;
  /** Titre imposé (le coffre). Sinon le libellé vient de POI_LABEL. */
  title?: string;
  /** Coffre de fin de Défi 360 : change l’icône, le titre et l’animation d’ouverture. */
  chest?: boolean;
  setId?: string;
  level: number;
  win: boolean;
  text: string;
  gold: number;
  energy: number; // ⚡ énergie gagnée (puits)
  summonStones?: number; // 🔮
  /** 🔩 LEGACY : ferraille d'un rapport déposé avant son retrait (v0.998). Plus jamais
   *  écrite ; convertie en or à l'encaissement (`SCRAP_TO_GOLD`). */
  scrap?: number;
  mana?: number; // 💠 pierres de mana (mine résiduelle d'une faille)
  seals?: SealDrop; // 🔱 sceaux d'ascension (gardien d'une faille refermée)
  supplies?: SupplyStock; // 🎒 consommables trouvés (crédités à l'encaissement)
  runes?: number | readonly RuneTier[]; // 🪬 runes multicolores (tableau = legacy, `runeCount`)
  tickets?: number; // 🎟️ tickets d'invocation (coffres gagnés par le sport, v0.992)
  /** 🗡️ Pièces d'équipement de champion (coffre du Gouffre) : leur LETTRE seulement. La pièce
   *  est tirée À L'ENCAISSEMENT, guidée par les trous du vivier de ce moment-là. */
  advGearGrades?: GearGrade[];
  itemName?: string; // legacy : nom seul (anciens messages) — repli d'affichage
  item?: Omit<Item, 'id'>; // objet gagné COMPLET (rareté/effet/niveau) → détail dans la boîte
  itemCount?: number; // ARÈNE : nombre total d'objets ramenés (> 1) — le reste va au sac
  items?: Omit<Item, 'id'>[]; // TOUS les objets ramenés : c'est le message qui les porte
  key: number;
  waves?: number; // 'arena' : vagues tenues
  party?: PartyResult; // ⚔️ rapport d'un groupe de camp (absent des rapports d'avant)
  overflow?: OverflowReplay; // 🕳️💥 une faille a débordé (rien à encaisser)
  /** 🏰 Rapport de PRODUCTION d'un lieu fixe tenu (or d'une absence, consommables, runes…) :
   *  ni héros, ni équipe, ni rang — seulement la récolte et les miliciens qui la produisaient. */
  production?: { militia: number };
  /** 🎓 L'XP des champions a été versée À L'ARRIVÉE du rapport (`grantReportXp`), plus à
   *  l'encaissement. ⚠️ ABSENT des rapports déposés avant ce changement : leur XP est
   *  versée à l'encaissement, comme avant — sinon elle serait perdue. */
  xpGranted?: boolean;
  resolvedAt: number; // ms epoch (midAt)
  /** À partir de quand le butin peut être récupéré = le retour en ville. Avant, le héros
   *  est encore sur la route : on lit le rapport, on ne touche pas au chargement. */
  claimAt?: number;
  /** ⚠️ `undefined` signifie DÉJÀ CRÉDITÉ, jamais « à récupérer ». Les messages écrits
   *  avant le passage en récupération manuelle ont été crédités automatiquement ; les
   *  traiter comme non réclamés offrirait leur butin une seconde fois. Seuls les messages
   *  écrits depuis portent `false` explicitement. */
  claimed?: boolean;
  read: boolean;
}

/** Le butin de ce message est-il à récupérer ? (cf. la note sur `claimed`.) */
/** Titre d'un message de la boîte. ⚠️ Source unique : la boîte lisait POI_LABEL[poiType]
 *  directement, ce qui rendait tout message SANS POI impossible à nommer. */
export function messageTitle(m: ExpeditionMessage): string {
  return m.title ?? (m.poiType ? POI_LABEL[m.poiType] : 'Rapport');
}
export function isClaimable(m: ExpeditionMessage, now: number): boolean {
  return m.claimed === false && now >= (m.claimAt ?? m.resolvedAt);
}

/** 📬 L'état d'un rapport à l'écran : `claim` (butin à prendre), `wait` (le groupe est encore
 *  sur la route : le rapport est arrivé, pas le butin), `done` (déjà encaissé).
 *  ⚠️ SOURCE UNIQUE des écrans (boîte de l'Aventure, rapport de la carte). La carte affichait
 *  « Récupérer le butin » dès `claimed === false`, donc AVANT le retour : le clic tombait sur
 *  `isClaimable` faux et ne faisait rien (signalé par l'utilisateur). */
export function claimState(m: ExpeditionMessage, now: number): 'claim' | 'wait' | 'done' {
  if (isClaimable(m, now)) return 'claim';
  return m.claimed === false ? 'wait' : 'done';
}

/** Le butin s'encaisse-t-il TOUT SEUL ? Oui pour un rapport d'expédition (héros ou groupe)
 *  dès le retour en ville : on ne va plus le chercher dans la boîte 📬 (demandé par
 *  l'utilisateur). ⚠️ Pas les COFFRES (Défi 360, boss entre amis) : leur ouverture est un
 *  moment qu'on déclenche soi-même, et ils sont déjà là (aucun retour à attendre). */
export function isAutoClaimable(m: ExpeditionMessage, now: number): boolean {
  return !m.chest && isClaimable(m, now);
}

/** Taille de la boîte 📬 — UNE seule valeur pour tous ses écrivains. ⚠️ Elle valait 20 dans
 *  deux d'entre eux (`expeTick`, `expeSettle`) et 30 dans les six autres : la même boîte se
 *  taillait donc différemment selon l'écriture qui passait en dernier, et un rapport lu
 *  pouvait disparaître plus tôt sans raison.
 *  📬 30 de nouveau depuis la v0.1287 (demandé : « on garde l'historique des rapports de combat
 *  finalement ») — la v0.1127 l'avait descendue à 3 et la v0.1128 supprimait les messages vus à
 *  la fermeture. PLUS tout rapport dont la récompense n'a pas été prise, jamais supprimé
 *  (`keepMessages`). */
export const MESSAGES_CAP = 40;

/** 🗒️ Les NOTES de production (récoltes de lieux fixes pendant l'absence, renforts
 *  programmés) : déjà créditées, rien à rejouer. ⚠️ Elles comptent À PART (`NOTES_CAP`) :
 *  mesuré le 2026-10-06 sur le compte réel, elles occupaient 9 places sur 30 et chassaient en
 *  ~1,5 jour les rapports de combat vers lesquels pointaient les notifications — le tap sur
 *  « ton groupe est rentré » ouvrait alors un AUTRE rapport. */
const NOTES_CAP = 6;
function isMessageNote(m: Pick<ExpeditionMessage, 'id'>): boolean {
  return /^(ctlloot_|ctlgold_|planned_)/.test(m.id);
}

/** 🔔 L'id du rapport qu'une REPRISE de point fixe déposera (`controlTick`) : connu dès
 *  qu'on connaît l'heure de l'attaque, donc la notification peut mener à CE rapport. */
export function controlAttackReportId(pointId: string, attackAt: number): string {
  return `ctl_${pointId}_${attackAt}`;
}

/** ⏳ Âge au-delà duquel un message quitte la boîte (demandé : « ne pas les garder très
 *  longtemps ») — les durées annoncées sur la page Confidentialité (`RETENTION`). */
const DAY_MS = 86_400_000;
export const REPORT_KEEP_MS = RETENTION.reportDays * DAY_MS;
export const NOTE_KEEP_MS = RETENTION.reportNoteDays * DAY_MS;

/** Taille la boîte 📬 SANS jamais jeter un butin à récupérer. ⚠️ Un `slice` brut pouvait
 *  pousser dehors un rapport non encaissé — et avec lui l'XP d'un groupe entier.
 *  On garde les `cap` messages les plus récents (la liste est du plus récent au plus
 *  ancien) et pas plus vieux que `REPORT_KEEP_MS` (`NOTE_KEEP_MS` pour une note), PLUS tout
 *  message encore `claimed === false`, quel que soit son âge. Ordre conservé.
 *  ⚠️ Un butin en attente ne chasse donc JAMAIS un message récent : la boîte garde ce
 *  qu'elle montrait, elle ne fait que sauver ce qu'elle aurait perdu.
 *  ⚠️ La purge par l'âge n'a lieu qu'à une écriture de la boîte (ou à son affichage) : un
 *  compte qui ne joue plus garde ses derniers rapports jusqu'à la purge des comptes inactifs. */
export function keepMessages(
  list: ExpeditionMessage[],
  cap: number,
  now: number,
  notesCap = NOTES_CAP,
): ExpeditionMessage[] {
  let reports = 0;
  let notes = 0;
  let rank = 0;
  return list
    .filter((m) => {
      const note = isMessageNote(m);
      const young = now - m.resolvedAt <= (note ? NOTE_KEEP_MS : REPORT_KEEP_MS);
      const fits = young && (note ? notes++ < notesCap : reports++ < cap);
      return fits || m.claimed === false;
    })
    .map((m) => (isMessageNote(m) || rank++ < REPLAY_KEEP ? m : withoutDuel(m)));
}

/** 📉 Les rapports au-delà des `REPLAY_KEEP` plus récents perdent le DÉTAIL DU DUEL contre le
 *  gardien d'une faille (`party.rift.boss`, jusqu'à ~5 Ko chacun : l'essentiel du poids de la
 *  boîte, relue à chaque chargement — mesuré le 2026-10-11). Le rapport reste entier (texte,
 *  journal, butin, verdict) et se rejoue encore : le gardien s'y joue en un coup, comme pour
 *  un rapport d'avant la v0.998. */
export const REPLAY_KEEP = 10;
function withoutDuel(m: ExpeditionMessage): ExpeditionMessage {
  const rift = m.party?.rift;
  if (!m.party || !rift?.boss) return m;
  const rest = { ...rift };
  delete rest.boss;
  return { ...m, party: { ...m.party, rift: rest } };
}

/**
 * 📬 DÉPOSE des rapports dans la boîte COURANTE — sans jamais dégrader un encaissement ni
 * doubler un message. SOURCE UNIQUE des écrivains de la boîte (`expeTick`, `expeSettle`,
 * `settleParties`, encaissement, marquage « lu »).
 *
 * ⚠️ LE DOUBLE ENCAISSEMENT (revue finale des camps). `expeSettle` REMPLAÇAIT le rapport
 * déjà déposé par `buildMessage(...)`, qui porte `claimed: false` : un butin encaissé entre le
 * retour et ce tick redevenait encaissable — or, objets, XP de l'escorte, pièces d'aventurier.
 * Trois règles ici :
 * - un message dont l'id est DÉJÀ dans la boîte n'est JAMAIS remplacé (la boîte fait foi) ;
 * - `claimedIds` : les encaissements PARTIS mais pas encore relus du serveur — ils restent
 *   `claimed: true` même si une ligne relue entre-temps dit encore `false` ;
 * - rien de neuf, rien de marqué → la MÊME référence (le store n'écrit pas à vide).
 * Les nouveaux messages passent devant, taillés par `keepMessages` (jamais un butin jeté).
 */
export function depositMessages(
  box: ExpeditionMessage[],
  fresh: readonly ExpeditionMessage[],
  cap: number,
  now: number,
  claimedIds: ReadonlySet<string> = new Set(),
): ExpeditionMessage[] {
  let marked = false;
  const base = box.map((m) => {
    if (m.claimed !== false || !claimedIds.has(m.id)) return m;
    marked = true;
    return { ...m, claimed: true, read: true };
  });
  const seen = new Set(base.map((m) => m.id));
  const added: ExpeditionMessage[] = [];
  for (const m of fresh) {
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    added.unshift(m); // le dernier déposé passe devant, comme `[msg, ...box]`
  }
  // ⚠️ On taille AUSSI sans rien de neuf : une boîte écrite avec un plafond plus haut
  // (30 avant la v0.1127) redescend au prochain passage (lecture, encaissement) au lieu
  // d'attendre le prochain rapport. Rien à tailler → la même référence, comme avant.
  const kept = keepMessages(added.length ? [...added, ...base] : base, cap, now);
  // ⚠️ Comparé élément par élément : une taille identique ne dit pas qu'aucun rapport n'a été
  // allégé (`keepMessages`).
  if (!added.length && !marked && kept.length === box.length && kept.every((m, i) => m === box[i]))
    return box;
  return kept;
}

/** Ce qu'une expédition a rapporté, prêt à afficher. ⚠️ SOURCE UNIQUE des deux écrans
 *  (modale de collecte ET boîte à messages 📬) : chacun listait ses devises à la main, et
 *  les deux avaient été oubliées lors de l'ajout des POI de RÉCOLTE (v0.658) — une épave
 *  affichait donc un butin VIDE.
 *  Ajouter une devise ici la fait apparaître partout. */
export interface HaulPill {
  emoji: string;
  n: number;
  /** Ce que c'est, en clair — dit au toucher dans un rapport (demandé). */
  name: string;
  /** À quoi ça sert, quand la ressource le dit elle-même (consommables). */
  what?: string;
}
export function haulPills(o: {
  gold?: number;
  energy?: number;
  summonStones?: number;
  key?: number;
  mana?: number;
  tickets?: number;
  seals?: SealDrop;
  supplies?: SupplyStock;
  runes?: number | readonly RuneTier[];
  advGearGrades?: readonly GearGrade[];
}): HaulPill[] {
  // 🎒 Les consommables à la suite : un par type, dans l'ordre du catalogue.
  const supplies = SUPPLY_IDS.filter((id) => (o.supplies?.[id] ?? 0) > 0).map(
    (id): HaulPill => ({
      emoji: SUPPLIES[id].emoji,
      n: o.supplies![id]!,
      name: SUPPLIES[id].name,
      what: SUPPLIES[id].what,
    }),
  );
  const gear = o.seals?.kind === 'gear';
  return (
    [
      { emoji: '🪙', n: o.gold ?? 0, name: 'Or' },
      { emoji: '⚡', n: o.energy ?? 0, name: 'Énergie' },
      { emoji: '🔮', n: o.summonStones ?? 0, name: 'Pierres d’invocation' },
      { emoji: '🗝️', n: o.key ?? 0, name: 'Clés du Labyrinthe' },
      { emoji: '💠', n: o.mana ?? 0, name: 'Pierres de mana' },
      { emoji: '🎟️', n: o.tickets ?? 0, name: 'Tickets d’invocation' },
      {
        emoji: gear ? '⚜️' : '🔱',
        n: o.seals?.n ?? 0,
        name: gear ? 'Sceaux d’objet' : 'Sceaux de champion',
      },
    ] as const
  )
    .filter((p) => p.n > 0)
    .map((p): HaulPill => ({ emoji: p.emoji, n: p.n, name: p.name }))
    .concat(supplies)
    .concat(
      runeCount(o.runes) > 0
        ? [{ emoji: '🪬', n: runeCount(o.runes), name: 'Runes multicolores' }]
        : [],
    )
    .concat(
      GEAR_GRADES.map((g) => ({
        emoji: '🗡️',
        n: (o.advGearGrades ?? []).filter((x) => x === g).length,
        name: `Pièce de champion ${g}`,
      })).filter((x) => x.n > 0),
    );
}

/** L'objet à montrer dans un message de la boîte, et combien d'autres il porte.
 *  ⚠️ `item` n'est pas toujours posé : le coffre du boss entre amis ne portait que `items`,
 *  et son trophée n'apparaissait donc pas dans les récompenses. On lit les deux. */
export function messageLoot(m: {
  item?: Omit<Item, 'id'>;
  items?: Omit<Item, 'id'>[];
  itemCount?: number;
}): { item: Omit<Item, 'id'>; more: number } | null {
  const item = m.item ?? m.items?.[0];
  if (!item) return null;
  const count = Math.max(m.itemCount ?? 0, m.items?.length ?? 1);
  return { item, more: Math.max(0, count - 1) };
}

/**
 * 🏅 Le niveau dont un rapport affiche le RANG : la DIFFICULTÉ du lieu (gardes compris),
 * exactement ce que la carte montrait avant l'envoi (`poiDifficultyLevel`). ⚠️ Jamais
 * `m.level` seul : c'est le niveau brut des gardes — une mine « Or noir » sur la carte
 * s'annonçait « Légendaire » dans son rapport. L'id du lieu se relit dans celui du
 * message (`msg_<poi>_<départ>`), donc les rapports déjà déposés sont justes aussi.
 */
export function messageRankLevel(m: Pick<ExpeditionMessage, 'id' | 'poiType' | 'level'>): number {
  const id = /^msg_(.+)_\d+$/.exec(m.id)?.[1];
  if (!id || !m.poiType) return Math.max(1, m.level);
  return poiDifficultyLevel({ id, type: m.poiType, level: m.level });
}

/** 🔔 L'id du rapport qu'un voyage déposera dans la boîte : connu dès le DÉPART, ce qui
 *  permet à une notification de mener à CE rapport (et pas au plus récent). */
export function reportIdOf(exp: Pick<ActiveExpedition, 'poi' | 'sentAt'>): string {
  return `msg_${exp.poi.id}_${exp.sentAt}`;
}

/** Ce voyage déposera-t-il un rapport ? Non pour un groupe-compagnon d'une attaque combinée
 *  ou un retour de blessés vers la base (`wingOf`), ni pour un demi-tour demandé
 *  (`recalled`) — aucune notification « rentré, ton rapport t'attend » pour eux. */
export function voyageReports(exp: Pick<ActiveExpedition, 'wingOf' | 'recalled'>): boolean {
  return !exp.wingOf && !exp.recalled;
}

/** Construit le message de rapport d'une expédition (déposé à l'arrivée à l'objectif). */
export function buildMessage(exp: ActiveExpedition): ExpeditionMessage {
  const o = exp.outcome;
  return {
    id: reportIdOf(exp),
    poiType: exp.poi.type,
    // 🏰 Un point de contrôle a son nom propre (mine, camp, jardin, tour).
    ...(exp.poi.control || exp.poi.army ? { title: poiLabel(exp.poi) } : {}),
    ...(exp.poi.setId ? { setId: exp.poi.setId } : {}),
    level: exp.poi.level,
    win: o.win,
    text: o.text,
    gold: o.gold,
    energy: o.energy,
    ...(o.summonStones ? { summonStones: o.summonStones } : {}),
    ...(o.mana ? { mana: o.mana } : {}),
    ...(o.seals ? { seals: o.seals } : {}),
    ...(o.supplies && Object.keys(o.supplies).length ? { supplies: o.supplies } : {}),
    ...(runeCount(o.runes) ? { runes: runeCount(o.runes) } : {}),
    ...(o.item ? { itemName: o.item.name, item: o.item } : {}),
    ...(o.items && o.items.length > 1 ? { itemCount: o.items.length } : {}),
    // Les objets vivent DANS le message : c'est lui qui sera encaissé, donc c'est lui
    // qui doit tout porter (l'arène en rend plusieurs).
    ...(o.items && o.items.length ? { items: o.items } : o.item ? { items: [o.item] } : {}),
    key: o.key,
    ...(o.waves !== undefined ? { waves: o.waves } : {}),
    ...(o.party ? { party: o.party } : {}),
    resolvedAt: exp.midAt,
    claimAt: exp.returnAt,
    claimed: false,
    read: false,
  };
}

// ── Constantes (tunables ; éco chiffrée affinée par simulation en phase 6) ──
/** Réglages des POI de RÉCOLTE (devises vivantes). Premier calage : à ajuster à l'usage. */
export const HARVEST = {
  /** 🔮 Multiplicateur de la récolte d'un SANCTUAIRE (v1.8.0, décision de l'utilisateur :
   *  « ça en donne très peu »). Mesuré avant, niveau 30 : 12 🔮 au héros, 2 à une équipe,
   *  pour ~5 h d'aller-retour, quand un boss en coûte 7. En échange les sanctuaires sont
   *  DEUX fois plus rares (`SPAWN_TABLE`) : chaque visite compte, le total par jour reste
   *  borné (`teamHarvest.test`). */
  shrineStonesK: 2.5,
  /** 💎 Réserve de mana d'un filon éphémère : base + par niveau (cf. `harvestYield`). */
  veinManaBase: 9,
  veinManaPerLevel: 1.25,
  /** 💠 Mine de mana résiduel. ⚠️ ÉCHELLE PROVISOIRE : les coûts du gacha n'existent pas
   *  encore, donc aucun de ces deux nombres ne peut être calibré aujourd'hui. Ce qui est
   *  vrai et testé, c'est le RATIO « fermer une faille > l'ignorer et ramasser sa mine »
   *  (cf. `rift.ts`). */
  // ⚠️ ÷~3 en v0.1047 : le mana d'une faille fermée est désormais FIXE (`RIFT.manaFoesPaid`,
  // plus de prime à l'attente) — à 3 / 0,5 la mine la plus lointaine rendait PLUS que fermer
  // la faille au niveau 5 (24 contre 21 💠). À 1 / 0,15 fermer vaut ~3× la mine partout.
  manaBase: 1,
  manaPerLevel: 0.15,
  wellEnergyMax: 200, // ~5 runs de donjon : un complément net, pas une séance de sport
  keyChance: 0.12, // clé de Labyrinthe en prime occasionnelle
  /** Force des gardes (en ennemis) à partir de laquelle une archive rend une 2ᵉ clé : la
   *  récompense suit la DIFFICULTÉ, plus la distance (v0.1153). Tailles 1 · 1,5 · 2 · 2,5 →
   *  une archive sur deux, comme l'ancien seuil de trajet. */
  archiveBigGuardAt: 2,
} as const;

export const EXPE = {
  mapSize: 200, // côté de la carte (coord 0..mapSize) — GRANDE, on pan/zoom dessus
  town: { x: 100, y: 100 }, // ville de départ (CENTRE de la carte)
  // Rythme, TROIS fois recalibré. v0.658 : avec 10 POI au plancher et des durées de vie
  // de 12→48 h, la carte était TOUJOURS pleine — aucune rareté, aucun arbitrage — d'où
  // une forte réduction (bande 3-6, moyenne 4,2). v0.665 : la carte ayant perdu son
  // anneau de bâtiments (déménagé sur l'écran « Ma base »), elle paraissait vide → bande
  // 5-9, moyenne 6,4. v0.671 : densité DOUBLÉE → bande **10-18, moyenne 11,9**, mesurée
  // sur 7 jours × 40 graines. Elle ne colle toujours JAMAIS au plafond (0 % du temps) :
  // des POI expirent encore avant qu'on les fasse, donc choisir reste un vrai arbitrage.
  // ⚠️ Doubler le nombre OBLIGE à resserrer `minDistPoi` — cf. la note sur cette clé.
  // 20 POI en permanence : la carte est toujours peuplée, et comme le NIVEAU découle
  // désormais de la distance, cette densité est ce qui rend le dégradé lisible — il faut
  // du monde à toutes les distances pour qu'on voie la pente.
  // ⚠️ **16, ET C'EST LE PRIX DES 6 FAILLES** (v0.929, décision de l'utilisateur). La
  // couronne ne porte que **22 POI** sans chevauchement (mesuré : 0 à 22, **105 à 26**), et
  // `minDistPoi` n'est pas un levier (105/159/138/46/1629 à 14/12/11/10/9). Passer de 2 à 6
  // failles imposait donc de rendre 4 places : **-20 % de lieux ordinaires**, donc mines,
  // camps et épaves en moins — d'où la re-mesure de `campEconomy`, `goldSink` et
  // `scrapEconomy`, dont les bornes étaient calibrées sur 20.
  // ⚠️ **RÉFÉRENCES DE DENSITÉ, plus des plafonds (v0.1047).** Depuis que l'Avant-poste
  // agrandit la carte (`revealRadius`), le nombre de lieux SUIT LA SURFACE révélée
  // (`mapQuota`) : ces 16 lieux et 6 failles sont ceux que porte l'anneau de RÉFÉRENCE
  // (rayon 18 → `distMax`, 64) — la densité à laquelle l'espacement `minDistPoi` a été
  // mesuré. Densité constante = espacement tenu à toutes les tailles de carte.
  poiRef: 16,
  /**
   * 🕳️ Failles simultanées — quota PROPRE, en plus des 16 (cf. `isQuotaPoi`).
   *
   * **6 au plafond**, ce que demandait la spec d'origine (« 3 à 6 simultanées, de rangs
   * variés »), payé par `poiCap` 20 → 16 : le total reste à **22 POI**, le seul chiffre que
   * la couronne tienne à 0 chevauchement.
   *
   * ⚠️ **LE PLANCHER RESTE À 2, ET CE N'EST PAS UN OUBLI.** `riftFloor` spawne SANS
   * CONDITION : à 6, une carte neuve ferait naître les six **au même instant**, donc six
   * armées au même instant sept jours plus tard, puis un silence de sept jours — une
   * PULSATION, pas un rythme. À 2, l'horloge (8-16 h) remplit jusqu'à 6 en ~2 jours et les
   * âges se **désynchronisent d'eux-mêmes**, sans jamais antidater une faille (ce qui
   * offrirait une armée immédiate à un joueur qui vient d'ouvrir sa carte).
   *
   * ⚠️ **C'est le PLANCHER qui empilait**, pas le plafond — mesuré : cap 4/plancher 2 → 15
   * chevauchements, cap 4/plancher **3** → 102.
   */
  riftRef: 6,
  riftFloor: 2,
  /** 🏰 Points de contrôle d'une carte ordinaire AU CALAGE (6 ; la tour de guet est retirée
   *  depuis le 2026-10-02 mais la densité des îles ne bouge pas) : ils
   *  entrent dans la densité qu'une île vise (`ISLAND_DENSITY`). */
  refControls: 6,
  /** Rythme d'apparition d'une faille. ⚠️ Volontairement plus LENT que celui des POI
   *  ordinaires (1-2 h) : une faille vit 7 jours, donc le quota se remplit de toute façon,
   *  et un spawn rapide ne ferait que le saturer d'un coup après chaque effondrement. C'est
   *  le PLANCHER (`riftFloor`) qui garantit qu'il y a toujours de quoi aller refermer. */
  /** ⚠️ **8-16 h → 4-8 h (v0.965, mesuré ; signalé : « je n'ai que des Or noir comme mon
   *  rang »).** Le tirage du RANG était correct — c'est le NOMBRE de brèches ouvertes qui
   *  ne l'était pas. Mesuré sur 60 jours : un joueur qui referme **2 failles par jour** —
   *  c'est-à-dire qui JOUE — n'en voyait plus que **3,1 en moyenne, soit 2,4 rangs**
   *  distincts, et **6 % du temps seulement** il en avait 5 ou plus. Avec deux ou trois
   *  brèches sous les yeux, la variété promise (« six rangs variés, sinon *laquelle je
   *  referme* n'est pas une question ») ne peut pas se manifester.
   *
   *  À 4-8 h : **5,5 failles et 3,2 rangs** en refermant 2/jour, **5,6 / 3,2** à 3/jour
   *  (contre 2,1 / 1,8 avant) — la carte tient à TOUS les rythmes de jeu testés.
   *
   *  ⚠️ **LES DEUX INVARIANTS EN JEU ONT ÉTÉ MESURÉS AVANT, pas supposés.** Les
   *  **débordements** (donc les sièges renforcés, v0.933) ne bougent **pas du tout** :
   *  0,80/j si l'on ne referme rien, **0,00 dès une fermeture par jour**, à toutes les
   *  cadences — c'est le PLAFOND de 6 qui borne, jamais l'horloge. Et l'**irradiation**
   *  des routes (v0.934) ne monte que de **19 % à 23 %** à 2 fermetures/jour, en laissant
   *  ~8,8 routes de récolte propres : les convois ont toujours où aller. */
  riftSpawnMinMs: 8 * 3600_000,
  riftSpawnJitterMs: 8 * 3600_000,
  perilousChance: 0.18, // ~1 POI sur 5 signalé « route dangereuse » avant l'envoi
  /** ⚔️ PAS DE LA MARCHE d'une bande enregistrée sur la carte (v0.1194, mesuré). Recalculée
   *  à la milliseconde, sa position changeait à CHAQUE tick : la carte était réécrite en base
   *  toutes les secondes pendant ses 24 h de marche (600 écritures sur 600 s, contre 0 sans
   *  bande). Par pas de 5 min elle avance d'~0,2 unité sur une carte de 200 — invisible —
   *  et la carte n'est réécrite que 288 fois par jour. ⚠️ L'INTERCEPTION n'en dépend pas :
   *  `interceptLeg` et le tracé du choc relisent `warbandAt` à l'instant exact. */
  warbandStepMs: 5 * 60_000,
  // ⚠️ L'écart mini doit SUIVRE la densité. À 20 POI dans la couronne (rayon 18→64), un
  // écart de 20 occuperait 53 % de la surface : le placement aléatoire échouerait ses
  // 6 essais et les POI se poseraient les uns sur les autres. À 14, on retombe à 26 %.
  minDistPoi: 14, // écart mini entre POI (placement espacé)
  // 🏝️ Sur une île, la terre fait ~2× le disque où l'on posait les lieux, pour le MÊME
  // nombre : on vise un écart plus large (v1.28.0, « espace les lieux »).
  islandMinDistPoi: 22,

  /** 🐫 **HARCÈLEMENT DES CONVOIS — les monstres embusqués d'une faille qui a DÉBORDÉ.**
   *
   *  ⚠️ **RÈGLE v0.1009 (demandée par l'utilisateur ; override la v0.934)** : une faille
   *  qui MÛRIT ne harcèle PLUS rien. Le harcèlement ne commence qu'au DÉBORDEMENT (7 j),
   *  quand les monstres sortent — et l'armée se SCINDE : une partie s'EMBUSQUE autour de
   *  la faille pendant `ambushMs` (2 jours), l'autre marche sur la base (la bande qu'on
   *  intercepte, puis le siège renforcé, inchangés). Refermer ses failles avant 7 jours
   *  empêche donc TOUTE embuscade ; une fois sorties, on attend ou on escorte plus fort.
   *
   *  Les lieux dans le rayon deviennent périlleux. ⚠️ **AUCUN NOUVEAU MODÈLE DE COMBAT** — on
   *  réutilise un drapeau déjà calibré et verrouillé par des tests (trio sur route calme
   *  73-94 % d'embuscades repoussées, sur route périlleuse 8-35 %, un quatuor y remontant
   *  à 98 %). La parade est donc d'envoyer un aventurier de plus, pas de renoncer.
   *
   *  ⚠️ **ET SURTOUT PAS la seconde moitié de la spec** (« `roadFoe` mis à l'échelle du
   *  rang de la faille ») : `perilous` coûte déjà ça, et toucher `roadFoe` invaliderait la
   *  calibration MESURÉE sur laquelle repose toute la boucle des convois.
   *
   *  **Pourquoi le renfort de siège ne suffisait pas** : perdre un siège coûte peu (du
   *  stock non récolté, des réparations), on peut donc accepter le pari indéfiniment. Le
   *  harcèlement frappe **là où la base ne protège pas** — un rempart ne défend pas une
   *  cargaison sur la route.
   *
   *  ⚠️ **CES CONSTANTES VIVENT ICI, PAS DANS `RIFT`**, et ce n'est pas un rangement par
   *  défaut : un rayon s'exprime en **coordonnées de carte** et son plancher EST
   *  `minDistPoi` (juste au-dessus) — c'est de la géométrie de carte. Les mettre dans
   *  `rift.ts` créerait en prime un cycle d'import (`rift.ts` importe déjà ce module).
   *
   *  _(Mesure de l'ancienne règle, v0.934 — harcèlement DÈS l'ouverture, rayon croissant :
   *  on ne ferme rien → 21 % des lieux de récolte · 1 fermeture/jour → 14 % · 2/jour → 1 %.
   *  La nouvelle mesure est dans `riftHarass.test`.)_
   *
   *  Le rayon est celui d'une faille MÛRE sous l'ancienne règle (`irradMax`) : les
   *  monstres sortent à pleine maturité, il n'y a plus rien à faire grandir.
   */
  irradMax: 25,
  /** Durée d'une embuscade après le débordement (demandé : « pendant 2 jours »). */
  ambushMs: 2 * 24 * 3600_000,
  // Bandes de distance : on en cycle 5 au lieu de 3 (répartition proche/moyen/lointain ; depuis la v0.1013 le niveau ne suit plus la distance, seul le trajet). Avant, la
  // granularité des bandes EST la granularité de la difficulté proposée — 3 bandes ne
  // donnaient que trois marches sur toute la fenêtre de niveaux.
  distBands: 5, // bandes de distance parcourues à tour de rôle (cf. placePoi)
  /** 🕳️ Écart MAXIMAL d'une faille « au-dessus » du joueur, en part de SON niveau (v0.980).
   *  ⚠️ MESURÉ avec le groupe complet (héros borné à deux champions + 3 champions, faille
   *  mûre / jeune) : à l'écart maximal, niveau 12 (+3) ~100/100 %, 26 (+7) ~75/97 %,
   *  45 (+11) ~50/95 %, 70 (+18) ~70/98 %. Le niveau étant tiré uniformément dans l'écart,
   *  la plupart des failles « au-dessus » sont plus douces que ce maximum. */
  riftAboveShare: 0.25,
  // 30 → 18 (v0.667) : l'anneau de bâtiments occupait cette couronne, son départ pour
  // l'écran « Ma base » y a laissé un trou et la ville avait l'air isolée.
  distMin: 18, // distance mini ville↔POI (coord ; la ville est au centre)
  // ⚠️ Depuis la v0.1047 ce n'est plus le bord de la carte (c'est `revealRadius`) mais
  // l'ÉCHELLE DE DISTANCE : `distNorm` vaut 1 à 64 et continue au-delà (`distNormAt`) —
  // un lieu plus loin met plus de temps. Et l'anneau 18 → 64 sert de référence de densité.
  distMax: 64,
  spawnMinMs: 3600_000, // intervalle de spawn : 1 h..2 h (jitter)
  spawnJitterMs: 3600_000,
  lifespanMs: {
    mine: 20 * 3600_000,
    camp: 10 * 3600_000,
    lair: 26 * 3600_000,
    arena: 48 * 3600_000, // l'arène reste l'événement long (fait pour la nuit)
    well: 14 * 3600_000,
    shrine: 16 * 3600_000,
    archive: 14 * 3600_000,
    wreck: 18 * 3600_000,
    // ⚠️ LA FAILLE VIT EXACTEMENT SA MATURATION : à 7 jours elle déborde et s'effondre.
    // Son « expiration » n'est donc pas un oubli de la carte mais l'événement lui-même —
    // c'est `rift.ts` qui la remplace alors par sa mine, avant tout filtrage.
    rift: 7 * 24 * 3600_000,
    mana_mine: 36 * 3600_000,
    // ⚔️ LA FENÊTRE D'INTERCEPTION. Un jour plein : c'est ce qu'il faut pour qu'un joueur
    // qui ouvre l'app une fois par jour ait sa chance, et un aller vers elle coûte déjà
    // 1 h 30 à 7 h. Quand elle expire, l'armée a rejoint la sienne — le marquage reste et
    // le prochain siège est renforcé.
    warband: 24 * 3600_000,
    ruins: 20 * 3600_000,
    fallen: 16 * 3600_000,
    den: 14 * 3600_000,
    // 🏴‍☠️ Fugace : les pillards filent avec le butin. 8 h (et une notification à
    // l'apparition) : de quoi la voir en ouvrant l'app deux fois par jour.
    plunder: 8 * 3600_000,
    // 💎 Éphémère : une journée et demie pour le voir et y envoyer une équipe.
    vein: 36 * 3600_000,
    // 🏰 Permanent : un point de contrôle ne disparaît jamais (fini, pas l'infini : JSON).
    control: 9e15,
  },
  /** 🏴‍☠️ Chance qu'un lieu d'économie qui apparaît soit une caravane pillée (une à la fois). */
  plunderChance: 0.022,
  /** 🔮 Part des sanctuaires tirés qui restent des sanctuaires (cf. `spawnOne`, v1.8.0). */
  shrineKeep: 0.45,
  /** 💎 Chance qu'un camp ou un repaire qui apparaît soit un filon éphémère (un à la fois).
   *  Mesuré (`vein.test`, 8 cartes × 14 jours) : ~0,3 filon par jour. */
  veinChance: 0.12,
  /** 🗺️ CARTOGRAPHE (île 4, 2026-10-03) : chance qu'un lieu tiré devienne le type choisi, selon
   *  la garnison (0 à 5). À 3, un quart des lieux tirés : la mine (1 sur 6 des tirages)
   *  passe à ~38 %, la tanière (1 sur 24) à ~28 %. Les quotas d'économie s'appliquent APRÈS :
   *  favoriser la mine ne fait pas déborder l'or de la carte au-delà de son plafond. */
  cartoChance: [0, 0.12, 0.2, 0.25, 0.29, 0.33] as readonly number[],
  travelOneWayMinMin: 8, // trajet aller (min) : 8 min (proche) → 150 min (loin) × niveau
  travelOneWayMaxMin: 150,
  /** 🏃 Le pas RÉEL des voyages (v1.103, demandé : « accélérer un peu les trajets ») : tout
   *  trajet (héros, équipes, renforts, sorties) dure 80 % de sa durée de RÉFÉRENCE.
   *  ⚠️ Les RÉCOMPENSES restent calées sur la référence (`rewardTripHours` lit
   *  `travelRefMin`) : aller plus vite ne fait pas baisser l'or d'une mine. Payé par
   *  `LOOT.stoneShare` (−20 %) : mesuré, les pierres des camps étaient déjà à 49,8 % pour une
   *  borne de 50 % (campEconomy), plus de voyages les faisaient déborder. */
  travelSpeed: 0.8,
  // Coût = base × niveau^1.6 → VRAI puits d'or (2026‑08‑12). Repère : un donjon
  // rapporte ~1600 or à reco10, ~4920 à reco20 ; un repaire coûte ~6k (niv10) → ~20k
  // (niv20) = plusieurs runs de donjon pour une pièce de set (l'or s'écoule).
  // ARÈNE (ticket 2d616665) : événement RARE fait pour la nuit → coût d'or ÉLEVÉ
  // (le plus cher), placée LOIN (trajet long) et récompense grasse (∝ vagues).
  // Les POI de ressources coûtent peu d'or : leur intérêt est ce qu'ils RAPPORTENT en
  // devises vivantes, pas un pari sur du butin.
  goldCostBase: {
    mine: 22,
    camp: 65,
    lair: 155,
    arena: 240,
    well: 30,
    shrine: 48,
    archive: 34,
    wreck: 26,
    // ⚠️ « ENTRER EST GRATUIT » portait sur le MANA et l'ÉNERGIE (décision de
    // l'utilisateur : ne jamais être à sec le jour où il faut défendre). L'or, lui, est le
    // péage UNIVERSEL de la carte et l'un des deux seuls puits d'or du jeu : en exempter
    // les failles créerait une activité gratuite qui paie. Aligné sur un camp.
    rift: 65,
    mana_mine: 30,
    // ⚔️ Aligné sur un camp : c'est le même geste (on y envoie un groupe se battre). Le
    // péage d'or reste universel — mais l'interception ne PAIE presque rien, elle ÉVITE
    // une perte, donc on ne va pas au-delà.
    warband: 65,
    // 🏛️🏚️ Ni or ni butin : un péage de récolte. 🐺 Tanière : un camp.
    ruins: 34,
    fallen: 30,
    den: 65,
    plunder: 22,
    // 💎 Une récolte : aucun combat.
    vein: 30,
    // 🏰 Un assaut de camp.
    control: 65,
  },
  goldCostExp: 1.6,
  failRefund: 0.4, // échec : fraction de l'or remboursée (< coût → jamais un profit ; adouci 0,3→0,4 pour un pari raté moins punitif, ticket 86331df3)
  // 🎯 LES RÉCOMPENSES SUIVENT LA DIFFICULTÉ, PLUS LA DISTANCE (v0.1153, demandé). Tout ce que
  // `travelFactor` payait au trajet réel se paie désormais à ce trajet de RÉFÉRENCE, le même
  // pour tous les lieux : aller loin ne coûte plus que du TEMPS.
  // ⚠️ Le trajet de référence d'un lieu = celui d'un lieu de SA DIFFICULTÉ posé à cette
  // distance : un lieu plus dur « vaut » une plus longue expédition. MESURÉ (goldSink) :
  // 0,9 — la distance que visait l'ancien modèle du joueur qui optimise — reproduit le
  // revenu d'avant à tous les niveaux. ⚠️ Un trajet FIXE a été mesuré puis écarté : à 9 h
  // l'or gonflait de +58 % au niveau 10 et de 0 % au 70, à 5-7 h il baissait partout.
  rewardDist: 0.9,
  // 🪙 Échelle de l'or des MINES depuis qu'il suit la DIFFICULTÉ (v0.1153, choisi par
  // l'utilisateur : « retrouver l'or actuel »). Une vraie carte propose surtout des lieux SOUS
  // le rang du joueur (voulu) : payés à leur difficulté, les 2 meilleurs lieux d'une journée
  // rendaient 2,1 à 3,7 fois moins d'or (mesuré, héros équipé + 1 champion, défaites
  // comprises, niveaux 10 à 70). ⚠️ La MINE seule : sur un multiplicateur global, camps et
  // convois devenaient trop généreux (+46 % d'or des camps au niveau 26, borne 30 %).
  // MESURÉ (goldSink, modèle échantillonné sur de vraies cartes), part du plafond sur un an :
  // ×2 → 77,8 / 68,1 / 61,7 % · ×2,3 → 79,9 / 70,0 / 63,3 % · ×2,4 → 80,7 / 70,6 / 64,0 % (les soins
  // du héros passent sous ⅓ de journée au niveau 35). Avant : 81,1 / 71,8 / 66,2 %.
  // ⚠️ 2,3 → 2,0 en v0.1161 : une ÉQUIPE touche désormais l'or plein d'une mine (`harvestGold`,
  // demandé : « héros ou non, l'or gagné est le même »). Les équipes prennent les mines que le
  // héros laisse sur la carte (~4,5 mines apparaissent par jour, le héros en fait ~2) : à 2,3 le
  // revenu complet montait de +4 à +10 % et la part du plafond passait à 83,0 / 72,5 / 65,5 %.
  // Balayage (équipe payée sans son rôle 🐫, comme le héros) : ×2,1 → 81,3 / 71,0 / 64,2 % ·
  // ×2,0 → 80,7 / 70,3 / 63,6 % (avant : 80,5 / 70,7 / 64,1), revenu complet de −4 à +1 %
  // d'avant, marge inchangée (84,0 / 87,9 % à un et deux bâtiments de moins). Une mine seule
  // paie ~13 % de moins ; c'est le nombre de mines exploitables qui compense.
  rewardGoldMult: 2.0,
  /** 🌱 Niveau du joueur jusqu'auquel les lieux restent à sa portée (`earlySpawnLevel`). */
  earlySpawnCapLevel: 10,
  earlySpawnSpan: 2,
  arenaMaxItems: 8, // garde-fou d'inventaire : une run très longue ne noie pas le sac
} as const;

// Arène : survie par vagues, SANS fin fixe. La difficulté croît de façon
// EXPONENTIELLE (×/vague) → les dégâts de l'assaillant finissent TOUJOURS par
// dépasser les PV+soin du héros, quel que soit son build (le multi-frappe et le vol
// de vie, bornés par des stats fixes, ne peuvent pas suivre une croissance
// géométrique) → la run se termine forcément par la mort. `maxWaves` n'est plus qu'un
// GARDE-FOU anti-boucle (jamais atteint en pratique). Ramp calibré par simulation
// (2026‑08‑15) : un build de référence tient ~5-9 vagues nu, ~15-30 bien équipé.
export const ARENA = {
  maxWaves: 500, // garde-fou anti-boucle infinie (la mort arrive bien avant)
  healPct: 0.16, // régén entre deux vagues (l'Endurance compte)
  pvBase: 0.42, // vague 0 = 42 % d'un camp de même niveau (démarrage doux)
  pvGrow: 1.15, // ×1,15 de PV par vague (croissance géométrique)
  dmgBase: 0.5,
  dmgGrow: 1.14, // ×1,14 de dégâts par vague → attrition qui accélère → fin garantie
} as const;

/** Fenêtre de niveaux de spawn : **[niveau, niveau+10]** (v0.658).
 *
 *  L'ancienne fenêtre `[niveau−5, niveau+3]` remplissait la carte de POI qu'un joueur
 *  équipé écrase sans y penser. Mesuré : le taux de victoire est de **100 % à TOUS les
 *  écarts, jusqu'à +10** — le combat de POI n'est pas un risque, donc rien ne justifiait
 *  de brider vers le bas. Monter le plancher et le plafond augmente le RENDEMENT (or,
 *  poussière, ressources suivent `poi.level`) sans rendre quoi que ce soit inatteignable.
 *  ⚠️ Ça n'améliore PAS la rareté du butin : elle reste centrée sur `min(contenu, joueur)`
 *  — c'est l'anti-runaway, et il est intentionnel. */
export function spawnWindow(playerLevel: number): { min: number; max: number } {
  const base = Math.max(1, playerLevel);
  return { min: base, max: base + 10 };
}

/** Coût en OR pour envoyer une expédition = base × niveau^1.6 (vrai puits d'or). */
export function goldCost(type: PoiType, level: number): number {
  return Math.round(EXPE.goldCostBase[type] * Math.pow(Math.max(1, level), EXPE.goldCostExp));
}

/** ⚠️ FACTEUR DE VOYAGE — **SUPER-LINÉAIRE**, et c'est tout l'objet de cette fonction.
 *  Tant que la récompense montait proportionnellement au trajet, la distance n'était
 *  qu'une taxe de temps : deux POI proches rapportaient autant qu'un lointain, dans le
 *  même délai, et rien ne justifiait jamais d'aller loin. Ici le rendement par heure
 *  CROÎT avec la durée.
 *  **Calé sur un voyage de référence** (`TRAVEL_REF_H`) pour ne PAS inflater l'économie :
 *  à cette durée la valeur est exactement l'ancienne (0,5 + h). En deçà on gagne un peu
 *  moins, au-delà nettement plus — mesuré, un aller-retour de 6 h rend ~39 % de plus
 *  qu'avant, un de 1,5 h ~20 % de moins. Le total moyen ne bouge donc quasiment pas :
 *  c'est un ARBITRAGE qu'on crée, pas un cadeau.
 *  Le plafond existe toujours (un trajet interminable ne doit pas tout multiplier), mais
 *  il est repoussé — à 6 h il écrasait justement le haut de la courbe qu'on veut valoriser. */
const TRAVEL_EXP = 1.4;
export const TRAVEL_REF_H = 3;
export const TRAVEL_CAP_H = 9;
export function travelFactor(roundTripH: number): number {
  const h = Math.min(Math.max(0, roundTripH), TRAVEL_CAP_H);
  const ref = 0.5 + TRAVEL_REF_H;
  return ref * Math.pow((0.5 + h) / ref, TRAVEL_EXP);
}

/** Le niveau sur lequel se calcule le trajet d'un POI — ⚠️ SOURCE UNIQUE : tout calcul de
 *  trajet (héros, convoi, groupe, cargaison, XP) passe par elle, sinon une moitié de l'écran
 *  annoncerait une durée que l'autre ne pratique pas. */
export function poiTravelLevel(p: Pick<Poi, 'level' | 'travelLevel'>): number {
  return p.travelLevel ?? p.level;
}

/**
 * 🏅 LE NIVEAU DE DIFFICULTÉ D'UN LIEU — celui que son rang affiché dit.
 *
 * Camps, repaires et lieux de RÉCOLTE gardés : leur difficulté a deux facteurs (le niveau de
 * leurs ennemis et leur nombre) — on rend le niveau ÉQUIVALENT, celui auquel une équipe
 * pleine de référence pèserait autant.
 *
 * ⚠️ UNE FAILLE GARDE SON NIVEAU (v0.928) : son rang est FIXÉ à son apparition. Une bande en
 * marche et l'arène gardent le leur : leur effectif est dit ailleurs.
 * ⚠️ VIT ICI (et `poiRank` la ré-exporte) : les RÉCOMPENSES la lisent, et `poiRank` importe
 * déjà ce module — la définir là-bas ferait un cycle.
 */
export function poiDifficultyLevel(poi: Pick<Poi, 'id' | 'type' | 'level'>): number {
  const spec = poiForceOf(poi);
  return spec ? difficultyLevel(poi.level, spec.size) : Math.max(1, poi.level);
}

/**
 * 🌱 Le niveau de récompense d'une RÉCOLTE menée par le héros : la difficulté, mais au moins
 * le niveau du joueur, plafonné à `EXPE.earlySpawnCapLevel` (10).
 * ⚠️ POURQUOI : en début de partie l'échelle de difficulté est trop GROSSIÈRE — la force d'un
 * groupe de gardes saute de la difficulté 1 à 7 d'un niveau d'ennemi au suivant, donc tout
 * lieu à portée d'un joueur de niveau 2-3 est de difficulté 1. Mesuré sans ce plancher : l'or
 * des deux meilleurs lieux au niveau 2 tombait de 989 à 310 par jour, trois fois moins.
 * ⚠️ PLAFONNÉ, PAS COUPÉ : couper le plancher au niveau 10 faisait CHUTER l'or de 60 % d'un
 * niveau au suivant (27 700 → 14 000 par jour, mesuré). Au-delà de la difficulté 10 l'échelle
 * est fine et la difficulté seule décide ; un lieu plus facile paie comme la difficulté 10.
 */
export function heroRewardLevel(
  poi: Pick<Poi, 'id' | 'type' | 'level'>,
  playerLevel?: number,
): number {
  const d = poiRewardLevel(poi);
  return playerLevel === undefined
    ? d
    : Math.max(d, Math.min(playerLevel, EXPE.earlySpawnCapLevel));
}

/** 🪙 Le niveau sur lequel se calculent récompenses et coût d'un POI — ⚠️ SOURCE UNIQUE.
 *  ⚠️ C'EST LA DIFFICULTÉ AFFICHÉE (v0.1153, demandé : « les ressources proportionnelles à la
 *  difficulté et pas à la distance »). Avant, une fenêtre [joueur, +10] tirée à part (v0.1028)
 *  payait un lieu facile autant qu'un lieu dur — mesuré, les lieux SOUS le rang du joueur
 *  rendaient 4 à 10 fois plus d'or que ceux à son rang (les durs échouant plus souvent). */
export function poiRewardLevel(p: Pick<Poi, 'id' | 'type' | 'level'>): number {
  return poiDifficultyLevel(p);
}

/**
 * 🌱 DÉBUT DE PARTIE : avant `EXPE.earlySpawnCapLevel`, un lieu tiré AU-DESSUS du niveau du joueur
 * est ramené dans [niveau − 2, niveau du joueur] (v0.1153, demandé). Le rang Bronze couvre les niveaux 1
 * à 10 : un joueur de niveau 3 voyait surtout des gardes de niveau 7-8, et MESURÉ, un héros
 * équipé + 1 champion perdait contre presque toutes ses mines — les lieux ne rapportaient
 * rien au moment où l'or compte le plus.
 * ⚠️ Un RE-CALAGE déterministe du tirage (modulo), jamais un tirage de plus : la carte de chacun
 * reste reproductible, et au-delà du seuil rien ne change.
 */
/**
 * 🐺 LA TANIÈRE, UN COMBAT DIFFICILE (2026-10-01, décision de l'utilisateur : « un combat
 * difficile, lié au rang, et plus d'XP qu'ailleurs — plein de champions Argent doivent bien
 * battre une tanière Or »). Son rang affiché reste HONNÊTE (la difficulté, comme tout lieu) :
 * c'est son TIRAGE qui monte — elle apparaît dans le rang JUSTE AU-DESSUS du joueur.
 * Mesuré (bête de force 2, champions de référence équipés, gardes seuls) : il faut 6 à 8
 * champions du rang du joueur pour l'abattre (3-4 : 0 %), 10 à 14 d'un rang plus bas ; et
 * chacun y gagne 2 à 5× l'XP d'un camp à 3 (niveau 25 : 299 contre 62), partage compris.
 * ⚠️ En début de partie (`earlySpawnLevel`, sous le niveau 10), elle reste à la portée du
 * joueur comme tout lieu. Au dernier rang, l'écart proportionnel des lieux « au-dessus ».
 * ⚠️ Générateur DÉRIVÉ DE L'ID : déterministe, et il ne consomme rien du flux de la carte.
 */
export function denLevelFor(id: string, playerLevel: number): number {
  const L = Math.max(1, playerLevel);
  const rng = mulberry32((hashId(id) ^ 0x2545f491) >>> 0 || 1);
  const above = characterRank(L).rankIndex + 1;
  if (above >= CHARACTER_RANKS.length) return L + 1 + Math.floor(rng() * riftAboveSpan(L));
  const lo = rankStartLevel(above);
  const hi = above + 1 < CHARACTER_RANKS.length ? rankStartLevel(above + 1) - 1 : lo + 9;
  return Math.max(L + 1, lo + Math.floor(rng() * (hi - lo + 1)));
}

function earlySpawnLevel(tire: number, playerLevel: number): number {
  const L = Math.max(1, playerLevel);
  if (L >= EXPE.earlySpawnCapLevel || tire <= L) return tire;
  // Dans [niveau − 2, niveau] : gagnable, et une récompense proche de ce que le joueur vaut.
  // ⚠️ [1, niveau] a été mesuré puis écarté : une difficulté moyenne de la MOITIÉ du niveau
  // rendait une mine gagnée ~5 fois moins payante qu'avant (212 or au niveau 3).
  const lo = Math.max(1, L - EXPE.earlySpawnSpan);
  return lo + ((tire - 1) % (L - lo + 1));
}

/** Le trajet de RÉFÉRENCE (aller-retour, en heures) d'un lieu de difficulté `level` — le même
 *  quelle que soit sa distance réelle (v0.1153). */
export function rewardTripHours(level: number): number {
  return (2 * Math.round(travelRefMin(Math.max(1, level), EXPE.rewardDist))) / 60;
}

/** Le facteur de voyage de l'OR d'un lieu de difficulté `level` : la distance ne paie plus,
 *  la DIFFICULTÉ si (v0.1153). */
function rewardTravelFactor(level: number): number {
  return travelFactor(rewardTripHours(level));
}

/** Le facteur de voyage des RESSOURCES (⚡ 🔮 💠 🗝️) : celui de `TRAVEL_REF_H`, où la courbe
 *  vaut exactement l'ancienne valeur (`0,5 + h`).
 *  ⚠️ DISTINCT DE L'OR, et mesuré : les passer au trajet de 9 h de l'or faisait déborder leurs
 *  invariants — une visite de sanctuaire rendait plus qu'une tentative de boss, et la mine de
 *  mana d'une faille ignorée rattrapait ce que rend sa fermeture. L'or, lui, se mesure contre
 *  le puits des bâtiments (goldSink) ; les ressources ont chacune leur borne. */
function resourceTravelFactor(): number {
  return travelFactor(TRAVEL_REF_H);
}

/**
 * 🗺️ LA CARTE GRANDIT AVEC L'AVANT-POSTE (v0.1047, demandé par l'utilisateur : « le niveau
 * d'Avant-poste agrandit la map et le nombre d'events dessus, failles comprises »).
 *
 * Un BROUILLARD couvre le monde ; l'Avant-poste en révèle un disque autour de la ville, qui
 * grandit à CHAQUE niveau (aucun niveau muet). Sa SURFACE va du rayon `r1` au niveau 1 à
 * `areaMult100` fois l'anneau de référence au niveau 100, en racine du niveau : on découvre
 * vite au début, puis ça ralentit (scénario C de la simulation, choisi par l'utilisateur).
 * Mesuré : rayon 40 · 60 · 68 · 84 · 93 · 108 et 7 · 19 · 25 · 39 · 49 · 66 événements aux
 * niveaux 1 · 5 · 10 · 30 · 50 · 100.
 */
export const MAP_REACH = { r1: 40, areaMult100: 3, maxLevel: 100, margin: 14 } as const;

const annulusArea = (r: number) => Math.PI * (r * r - EXPE.distMin * EXPE.distMin);
const REF_AREA = annulusArea(EXPE.distMax);

/** 🏝️ Densité de la carte ORDINAIRE, lieux fixes compris : les lieux tirés et les failles de
 *  l'anneau de référence, plus ses `refControls` points de contrôle. Une île la vise (cf.
 *  `mapQuota`). */
export const ISLAND_DENSITY = (EXPE.poiRef + EXPE.riftRef + EXPE.refControls) / REF_AREA;

/** 🗺️ Jusqu'où les lieux se posent : le disque révélé par l'Avant-poste, ou, sur une île,
 *  sa terre ferme ENTIÈRE (`islandSpan`, la côte moins une marge) — v1.28.0. Le NOMBRE de
 *  lieux, lui, suit toujours `mapQuota` : l'île n'en porte pas plus, elle les espace. */
export function mapReach(
  map: Pick<ExpeditionMap, 'archipel'> | null | undefined,
  outpostLevel: number,
): number {
  return map?.archipel ? islandSpan(map.archipel.island) : revealRadius(outpostLevel);
}

/** 🏝️ Le prédicat « sur la terre ferme de l'île » d'une carte en mode archipel (`null`
 *  hors du mode). `margin` = distance mini à la côte. */
function landOf(
  map: Pick<ExpeditionMap, 'archipel'>,
  margin = LAND_MARGIN,
): ((x: number, y: number) => boolean) | null {
  const id = map.archipel?.island;
  return id === undefined ? null : (x, y) => onIsland(id, x, y, margin);
}

/** Rayon RÉVÉLÉ autour de la ville pour un niveau d'Avant-poste (sans Avant-poste : niveau 1). */
export function revealRadius(outpostLevel: number): number {
  const L = Math.min(MAP_REACH.maxLevel, Math.max(1, Math.floor(outpostLevel) || 1));
  const a1 = annulusArea(MAP_REACH.r1);
  const a100 = REF_AREA * MAP_REACH.areaMult100;
  const t = Math.sqrt((L - 1) / (MAP_REACH.maxLevel - 1));
  return Math.sqrt((a1 + (a100 - a1) * t) / Math.PI + EXPE.distMin * EXPE.distMin);
}

/** Nombre de lieux et de failles sur la carte révélée : PROPORTIONNEL À SA SURFACE, à la
 *  densité de l'anneau de référence (`poiRef` + `riftRef` sur 18 → 64). ⚠️ La part des
 *  failles garde celle de la référence, sans descendre sous `riftFloor` (l'accès au mana). */
export function mapQuota(
  outpostLevel: number,
  /** 🏝️ Sur une île : le nombre de LIEUX FIXES présents (points tenus ou à prendre, objectifs,
   *  forteresse). Absent = carte ordinaire. Cf. `ISLAND_DENSITY`. */
  islandFixed?: number,
): {
  pois: number;
  rifts: number;
  econ: number;
  extra: number;
} {
  const R = revealRadius(outpostLevel);
  const ref = EXPE.poiRef + EXPE.riftRef;
  // 🏝️ UNE ÎLE VISE LA DENSITÉ DE LA CARTE ORDINAIRE, LIEUX FIXES COMPRIS (2026-10-02 ; question
  // de l'utilisateur : « vu la taille de l'île et le temps de trajet max, il faut adapter le
  // nombre de lieux pour que ce ne soit pas surchargé ? »). Mesuré sur l'île 1 (rayon 51) :
  // 22 lieux en permanence (9 tirés + 4 failles + 9 fixes) sur ~60 % de la surface d'une
  // carte ordinaire qui en porte 28 (22 tirés + 6 points fixes) — 1,3× plus dense, et ce sont
  // les FIXES qui débordaient : le quota suivait la surface sans les compter. Le total de l'île
  // suit donc la densité de la carte ordinaire (17 à l'île 1), et les fixes y prennent leur
  // place : 6 tirés + 2 failles pendant la conquête, 8 + 3 une fois objectifs et forteresse
  // abattus.
  const n =
    islandFixed === undefined
      ? Math.round((ref * annulusArea(R)) / REF_AREA)
      : Math.max(
          EXPE.riftFloor + 1,
          Math.round(ISLAND_DENSITY * annulusArea(R)) - Math.max(0, islandFixed),
        );
  const rifts = Math.max(EXPE.riftFloor, Math.round((n * EXPE.riftRef) / ref));
  // 🗺️ Les lieux ORDINAIRES s'arrêtent au nombre de la carte de référence (v0.1205, décision
  // de l'utilisateur : « on n'a pas trop de lieux ? »). Au-delà, les terres révélées
  // n'apportaient que du REMPLISSAGE — 40 lieux dont 12 archives à l'Avant-poste 32, 60 dont
  // 18 archives et 20 sources au niveau 100. L'Avant-poste fait désormais aller PLUS LOIN,
  // pas plus dense ; les FAILLES gardent leur croissance.
  const pois = Math.max(1, Math.min(n - rifts, EXPE.poiRef));
  // 💰 Les lieux d'ÉCONOMIE (or et pierres) suivent la densité JUSQU'À la carte de référence,
  // puis restent à son nombre : cf. `ECON_TYPES`.
  const econShare = ECON_WEIGHT / SPAWN_TABLE.length;
  const econ = Math.round(pois * econShare);
  // 💧📖 Sources et archives : le reste. ⚠️ DEUX QUOTAS SÉPARÉS, et c'est ce qui garde l'or :
  // un seul plafond total laissait le hasard des tirages remplir des places d'économie avec
  // des sources — mesuré, moins de mines, le puits d'or devenait un mur (35 jours de revenu
  // pour un cran au niveau 50). `spawnOne` bascule d'un groupe à l'autre quand l'un est plein.
  return { pois, rifts, econ, extra: pois - econ };
}

/** Fenêtre DESSINÉE de la carte : le disque révélable au plus grand, plus une marge.
 *  ⚠️ La ville reste en (100, 100) — les lieux, trajets et équipes sauvegardés gardent leurs
 *  coordonnées : la carte s'étend en NÉGATIF autour, aucune migration de données. */
export const MAP_VIEW = (() => {
  const half = revealRadius(MAP_REACH.maxLevel) + MAP_REACH.margin;
  return { min: EXPE.town.x - half, size: 2 * half };
})();

/** 🗺️ La fenêtre dessinée d'UNE carte. Sur une île 2 à 5, le point de départ est le village du
 *  port (au bord) : la fenêtre se centre sur l'ÎLE, pas sur la ville. Ailleurs, `MAP_VIEW`. */
export function mapViewOf(map: Pick<ExpeditionMap, 'archipel'> | null | undefined): {
  x: number;
  y: number;
  size: number;
} {
  const id = map?.archipel?.island;
  return id === undefined
    ? { x: MAP_VIEW.min, y: MAP_VIEW.min, size: MAP_VIEW.size }
    : islandView(id, MAP_VIEW.size / 2);
}

/** Distance normalisée d'un point à la ville : 0 à `distMin`, 1 à `distMax`, et AU-DELÀ
 *  sans plafond — c'est ce qui allonge le trajet vers les terres révélées plus tard. */
export function distNormAt(d: number): number {
  return Math.max(0, (d - EXPE.distMin) / (EXPE.distMax - EXPE.distMin));
}

/**
 * ⚔️ Où se trouve une bande en marche à l'instant `t` — la SEULE formule de sa marche : en
 * ligne droite de `from` (sa faille) vers la ville, sur toute sa durée de vie. Lue par
 * `advanceWorld` (la carte), par le point de rencontre d'une interception
 * (`interceptLeg`) et par le dessin de la bande qui marche à la rencontre du groupe.
 * Sans `from` (pas une bande), le lieu ne bouge pas. 🧭 Avec `via`, la marche passe par ce
 * point (deux lignes droites, au même pas).
 */
export function warbandAt<
  P extends Pick<Poi, 'x' | 'y' | 'distNorm' | 'from' | 'to' | 'via' | 'spawnedAt' | 'expiresAt'>,
>(p: P, t: number): P {
  if (!p.from) return p;
  const k = clamp01((t - p.spawnedAt) / Math.max(1, p.expiresAt - p.spawnedAt));
  const to = p.to ?? EXPE.town;
  const a = p.from;
  const v = p.via;
  let x: number;
  let y: number;
  if (v) {
    const l1 = Math.hypot(v.x - a.x, v.y - a.y);
    const l2 = Math.hypot(to.x - v.x, to.y - v.y);
    const s = k * (l1 + l2);
    const [u, b, e] = s <= l1 ? [l1 ? s / l1 : 1, a, v] : [l2 ? (s - l1) / l2 : 1, v, to];
    x = b.x + (e.x - b.x) * u;
    y = b.y + (e.y - b.y) * u;
  } else {
    x = a.x + (to.x - a.x) * k;
    y = a.y + (to.y - a.y) * k;
  }
  return { ...p, x, y, distNorm: distNormAt(Math.hypot(x - EXPE.town.x, y - EXPE.town.y)) };
}

/** Trajet ALLER de RÉFÉRENCE (minutes) selon distance + niveau : celui sur lequel se paient les
 *  récompenses (`rewardTripHours`). Le trajet réel en est une part (`travelOneWayMin`). */
function travelRefMin(level: number, distNorm: number): number {
  const base =
    EXPE.travelOneWayMinMin +
    (EXPE.travelOneWayMaxMin - EXPE.travelOneWayMinMin) * Math.max(0, distNorm);
  return base * (1 + Math.max(0, level) * 0.02);
}

/** Trajet ALLER réel (minutes) : la référence au pas des voyages (`EXPE.travelSpeed`).
 *  Round-trip = 2×. */
export function travelOneWayMin(level: number, distNorm: number): number {
  return Math.round(travelRefMin(level, distNorm) * EXPE.travelSpeed);
}

/** Adversaire d'un POI (Combatant) pour la résolution auto — scalé au niveau.
 *  Calibrage provisoire (affiné par simulation en phase 6). */
export function poiCombatant(level: number, type: PoiType): Combatant {
  const t = type === 'lair' ? 1.35 : 1; // le repaire est plus coriace
  const L = Math.max(1, level);
  // Échelle niveau² : la puissance du joueur croît ~niveau² (stats = XP/15, XP
  // quadratique). Un adversaire LINÉAIRE devenait trivial dès le niveau 10 → on
  // scale en L² (calibré sur le gradient sain du niveau 5, cf. simulation 2026‑08‑12).
  const name =
    type === 'lair' ? 'Gardien du repaire' : type === 'camp' ? 'Chef de camp' : 'Éboulement';
  return {
    name,
    // PV ~L³ (le multi-frappe fait croître l'offense du joueur ~L⁴ → un L² devenait
    // trivial en fin de jeu). Dégâts ~L² (check de survie constant relatif aux PV joueur).
    // RECALIBRÉ (2026‑08‑15, ticket 86331df3) : coefs 2,9/5,5 → 2,0/3,9 — un héros
    // de niveau approprié gagnait ~28-53 % des camps et ~2-26 % des repaires (net
    // négatif, pas rentable). Désormais camp ~90 % (option fiable), repaire ~45-88 %
    // (le pari, meilleur si sur-niveau) ; le winPct affiché prévient avant l'envoi.
    pv: Math.round((2.0 * L * L * L + 40) * t),
    damage: Math.round((3.9 * L * L + 12) * t),
    crit: 0.08,
    dodge: 0.05,
    initiative: 12,
    strikes: 1,
  };
}

/** Adversaire de la vague `wave` d'une arène de niveau `level` — dérivé d'un camp,
 *  démarrage doux puis rampe de PV/dégâts par vague (attrition croissante). */
function arenaWaveCombatant(level: number, wave: number): Combatant {
  const base = poiCombatant(level, 'camp');
  return {
    ...base,
    name: `Assaillant · vague ${wave + 1}`,
    pv: Math.max(1, Math.round(base.pv * ARENA.pvBase * Math.pow(ARENA.pvGrow, wave))),
    damage: Math.max(1, Math.round(base.damage * ARENA.dmgBase * Math.pow(ARENA.dmgGrow, wave))),
  };
}

/** Simule une arène : vagues consécutives (difficulté exponentielle), PV reportés
 *  (+ petite régén), jusqu'à la MORT (le cap n'est qu'un garde-fou anti-boucle).
 *  Renvoie le nombre de vagues TENUES (vaincues). Seedé/pur. */
/** Une vague livrée, avec de quoi la REJOUER (log seedé). */
interface ArenaFight {
  wave: number; // 1-based
  monster: string;
  maxPv: number;
  win: boolean;
  rounds: number;
  startPv: number; // PV du héros au DÉBUT de la vague (attrition)
  log: CombatEvent[];
}
export interface ArenaRun {
  waves: number; // vagues TENUES (gagnées)
  fights: ArenaFight[]; // toutes les vagues livrées, la dernière étant perdue
  finalPv: number;
}

/** Enchaîne les vagues jusqu'à la mort, en CONSERVANT chaque combat (pour le rejeu).
 *  PV reportés d'une vague à l'autre + régén partielle : l'Endurance compte. La rampe
 *  géométrique garantit que la mort finit toujours par arriver. */
export function runArena(hero: Combatant, level: number, seed: number): ArenaRun {
  let pv = hero.pv;
  let waves = 0;
  let shield: number | undefined; // 🔰 une barrière de départ pour toute l'arène
  const fights: ArenaFight[] = [];
  for (let w = 0; w < ARENA.maxWaves; w++) {
    const foe = arenaWaveCombatant(level, w);
    const startPv = pv;
    const r = simulateCombat(hero, foe, {
      seed: seed + w * 1009,
      goldOnWin: 0,
      startPlayerPv: pv,
      ...(shield !== undefined ? { shield } : {}),
    });
    shield = r.shield ?? shield;
    pv = r.log.length ? r.log[r.log.length - 1]!.playerPv : pv;
    fights.push({
      wave: w + 1,
      monster: foe.name,
      maxPv: foe.pv,
      win: r.win,
      rounds: r.rounds,
      startPv,
      log: r.log,
    });
    if (!r.win) break;
    waves++;
    pv = Math.min(hero.pv, pv + Math.round(hero.pv * ARENA.healPct));
  }
  return { waves, fights, finalPv: Math.max(0, pv) };
}

/** Compte de vagues seul (POI d'expédition idle) — même simulation, pas de copie. */
export function simulateArena(hero: Combatant, level: number, seed: number): number {
  return runArena(hero, level, seed).waves;
}

// ── Arène JOUABLE (mode direct d'Aventure) : coût en énergie et récompenses ──
export const ARENA_PLAY = {
  energyBase: 12, // coût d'entrée à bas niveau
  energyPerLevel: 0.6,
  energyCap: 30, // plafonné comme les donjons : le jeu ne rationne pas l'effort sportif
  goldPerWave: 14, // or par vague tenue, mis à l'échelle du niveau
  dropEvery: 3, // un tirage de butin tous les N paliers de vagues
} as const;

/** Coût d'entrée dans l'arène (plafonné). */
export function arenaEnergyCost(level: number): number {
  return Math.min(
    ARENA_PLAY.energyCap,
    Math.round(ARENA_PLAY.energyBase + Math.max(0, level) * ARENA_PLAY.energyPerLevel),
  );
}
/** Récompenses d'une run : or ∝ vagues×niveau, et un tirage de butin tous les
 *  `dropEvery` paliers — la `luck` monte avec les vagues (aller loin paie). */
export function arenaRewards(
  waves: number,
  level: number,
): { gold: number; drops: number; luck: number } {
  const w = Math.max(0, waves);
  return {
    gold: Math.round(w * ARENA_PLAY.goldPerWave * (1 + Math.max(0, level) * 0.12)),
    drops: Math.floor(w / ARENA_PLAY.dropEvery),
    luck: Math.min(1, w * 0.05),
  };
}

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}
function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}
function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

// Placement espacé (reject-sampling) d'un POI TOUT AUTOUR de la ville (360°).
// `minFrac` (0..1) force une distance MINIMALE (l'arène spawn loin → trajet de nuit).
/** Place un POI autour de la ville.
 *
 *  `band` (0 = proche, 1 = intermédiaire, 2 = lointain) STRATIFIE le tirage : les spawns
 *  parcourent les trois tiers à tour de rôle au lieu de tirer une distance au hasard.
 *  Pourquoi : un tirage uniforme ne GARANTIT aucune répartition — avec 6 POI à l'écran on
 *  pouvait n'avoir que du lointain (mesuré : 7 % seulement à moins de 35 de la ville, un
 *  aller-retour médian de 4 h 42). Comme les bandes se succèdent, la moyenne reste celle
 *  d'un tirage uniforme : la carte se répartit visiblement, **sans que les temps de trajet
 *  ni l'économie ne bougent**. `minFrac` (l'arène, qu'on veut loin) prime sur la bande. */
function placePoi(
  rng: () => number,
  reach: number,
  minFrac = 0,
  band?: number,
  /** 🏝️ Sur une île : la terre ferme (on rejette la mer). */
  land: ((x: number, y: number) => boolean) | null = null,
): { x: number; y: number; distNorm: number } {
  const { town, distMin } = EXPE;
  const lo = distMin + clamp01(minFrac) * (reach - distMin);
  // Tiers visé (ignoré si un plancher explicite a déjà resserré la fenêtre).
  const nb = EXPE.distBands;
  const b = band === undefined || minFrac > 0 ? null : ((band % nb) + nb) % nb;
  // 🏝️ Sur une île au bord de laquelle on débarque, une bonne part du disque est la mer.
  const maxTries = land ? 160 : 40;
  for (let tries = 0; tries < maxTries; tries++) {
    const ang = rng() * Math.PI * 2; // angle libre → POI dans tous les sens
    const span = reach - lo;
    const dd = b === null ? lo + rng() * span : lo + ((b + rng()) / nb) * span;
    const x = Math.round(town.x + Math.cos(ang) * dd);
    const y = Math.round(town.y + Math.sin(ang) * dd);
    // ⚠️ L'arrondi peut pousser d'un cheveu hors du disque révélé : on retire.
    if (Math.hypot(x - town.x, y - town.y) > reach) continue;
    if (land && !land(x, y)) continue;
    return { x, y, distNorm: distNormAt(dd) };
  }
  return { x: Math.round(town.x + lo), y: town.y, distNorm: distNormAt(lo) };
}

/** 🏝️ Les lieux FIXES d'une île (points de contrôle, objectifs, forteresse), qui prennent leur
 *  place dans son quota (`mapQuota`). Jamais moins que les points de contrôle d'une carte
 *  ordinaire : une carte qui vient de basculer ne les a pas encore tous posés. `undefined`
 *  hors archipel. */
function islandFixedOf(map: Pick<ExpeditionMap, 'archipel' | 'pois'>): number | undefined {
  if (!map.archipel) return undefined;
  // 🪺 Les nids NÉS EN ROUTE (île 2) n’en prennent pas : ce sont des conséquences de la menace,
  // comme les mines d’une faille — l’île se charge, c’est le prix de les laisser pondre.
  const born = new Set((map.archipel.nests ?? []).map((n) => `isl_obj_${n.i}`));
  return Math.max(
    EXPE.refControls,
    map.pois.filter((p) => p.type === 'control' && !born.has(p.id)).length,
  );
}

/** Crée une carte neuve avec `seedPois` POI d'entrée (à la 1re visite). Par défaut,
 *  on démarre AU PLANCHER (`poiFloor`) → la carte n'est jamais quasi-vide au début. */
export function createMap(
  seed: number,
  now: number,
  playerLevel: number,
  /** ⚠️ REQUIS : la taille de la carte et le nombre de lieux en dépendent. */
  outpostLevel: number,
  seedPois?: number,
  /** 🏝️ Carte neuve posée directement en mode archipel. */
  archipel?: ExpeditionMap['archipel'],
): ExpeditionMap {
  const reach = archipel ? mapReach({ archipel }, outpostLevel) : revealRadius(outpostLevel);
  const map: ExpeditionMap = {
    seed: seed >>> 0 || 1,
    spawnCount: 0,
    pois: [],
    nextSpawnAt: now,
    riftCount: 0,
    nextRiftAt: now,
    ...(archipel ? { archipel } : {}),
  };
  const q = mapQuota(outpostLevel, islandFixedOf(map));
  const n = seedPois ?? q.pois;
  for (let i = 0; i < n; i++) spawnOne(map, now, playerLevel, reach, q.econ, q.extra);
  // 🕳️ On sème aussi le PLANCHER de failles : sans elles, une carte neuve n'aurait ni accès
  // au mana ni siège à venir jusqu'au premier `advanceWorld`.
  for (let i = 0; i < EXPE.riftFloor; i++) spawnRift(map, now, playerLevel, reach);
  map.nextSpawnAt = now + EXPE.spawnMinMs;
  map.nextRiftAt = now + EXPE.riftSpawnMinMs;
  return map;
}

// Fait apparaître 1 POI (déterministe via seed + spawnCount), placé espacé.
/** Tirage des lieux ordinaires : la MOITIÉ sont des POI de RESSOURCES (v0.658). */
// ⚠️ LES LIEUX D'ÉCONOMIE GARDENT LEUR PART (2/3), et entre eux leurs poids d'avant : les
// ruines et la tanière (2026-09-27) prennent leur place parmi les lieux ORDINAIRES (sources,
// archives) — l'or et les pierres de la carte, mesurés (`goldSink`, `campEconomy`), ne
// bougent pas. Ce sont l'énergie des sources et les clés des archives qui cèdent la moitié.
const SPAWN_TABLE = [
  'mine',
  'mine',
  'mine',
  'mine',
  'camp',
  'camp',
  'camp',
  'camp',
  'lair',
  'lair',
  'arena',
  'arena',
  'shrine',
  'shrine',
  'shrine',
  'shrine',
  'well',
  'well',
  'archive',
  'archive',
  'ruins',
  'ruins',
  'fallen',
  'den',
] as const satisfies readonly PoiType[];

/**
 * 💰 Les lieux qui rapportent de l'OR ou des PIERRES D'INVOCATION : mines, camps, repaires,
 * arène, sanctuaires.
 *
 * ⚠️ **LEUR NOMBRE NE GRANDIT PAS AU-DELÀ DE LA CARTE DE RÉFÉRENCE (v0.1047, décision de
 * l'utilisateur).** Mesuré (joueur optimal, champions au pas du héros Avant-poste compris) :
 * avec une carte trois fois plus peuplée de TOUS les types, l'or des camps passait de +18 %
 * à +54 % du revenu de référence au niveau 60, et les pierres de +26 % à +82 % — un joueur
 * trouve toujours un camp proche quand il y en a trois fois plus. Les terres révélées en plus
 * apportent donc des FAILLES (mana, sceaux, XP des champions) et des SOURCES et ARCHIVES
 * (énergie, clés) : la carte grandit et se peuple, l'or et les pierres ne s'emballent pas.
 */
const ECON_TYPES: ReadonlySet<PoiType> = new Set<PoiType>([
  'mine',
  'plunder',
  'camp',
  'lair',
  'arena',
  'shrine',
]);
const ECON_WEIGHT = SPAWN_TABLE.filter((t) => ECON_TYPES.has(t)).length;
/** Ce qu'un lieu d'économie devient quand leur quota est plein. */
const EXTRA_TABLE = [
  'well',
  'well',
  'archive',
  'archive',
  'ruins',
  'ruins',
  'fallen',
  'den',
] as const satisfies readonly PoiType[];
const EXTRA_TYPES: ReadonlySet<PoiType> = new Set<PoiType>(EXTRA_TABLE);
/** …et ce qu'une source ou des archives deviennent quand LEUR quota est plein (même pondération
 *  que `SPAWN_TABLE`). */
const ECON_TABLE = SPAWN_TABLE.filter((t) => ECON_TYPES.has(t));

/**
 * 🗺️ Les types qu'un CARTOGRAPHE peut faire revenir : les lieux tirés de la carte, SAUF ceux
 * qui paient la partie héros (sources → énergie, sanctuaires → pierres d'invocation, archives →
 * clés), l'arène (une seule à la fois) et les lieux rares (caravane, filon, failles).
 */
export const CARTO_TYPES = [
  'mine',
  'camp',
  'lair',
  'ruins',
  'fallen',
  'den',
] as const satisfies readonly PoiType[];
export type CartoType = (typeof CARTO_TYPES)[number];

/** 🗺️ Le cartographe tenu de la carte (avec un type choisi et du monde) : son type et sa
 *  chance (`EXPE.cartoChance`). `null` sinon. */
export function cartoPick(pois: readonly Poi[]): { favor: PoiType; chance: number } | null {
  const c = pois.find((p) => p.control?.kind === 'cartographer')?.control;
  if (!c || c.owner !== 'player' || !c.favor) return null;
  if (!(CARTO_TYPES as readonly PoiType[]).includes(c.favor)) return null;
  const t = EXPE.cartoChance;
  const chance = t[Math.min(t.length - 1, controlWorkforce(c))] ?? 0;
  return chance > 0 ? { favor: c.favor, chance } : null;
}

function spawnOne(
  map: ExpeditionMap,
  now: number,
  playerLevel: number,
  reach: number,
  econCap: number,
  extraCap: number,
): void {
  const rng = mulberry32((map.seed + map.spawnCount * 2654435761) >>> 0);
  map.spawnCount++;
  // Pondération : la MOITIÉ des spawns sont des POI de RESSOURCES (v0.658). C'est le
  // cœur du correctif : à haut niveau la carte ne peut plus produire de butin utile,
  // mais elle peut toujours produire des devises qui, elles, ne se périment pas.
  // ⚓ Plus d'ÉPAVE (v0.999) : sans la ferraille, elle doublait la mine en moins bien.
  let type: PoiType = pick(rng, SPAWN_TABLE);
  // 🗺️ CARTOGRAPHE tenu : le type choisi revient plus souvent. ⚠️ Générateur À PART, et AVANT
  // les quotas (ils bornent toujours l'économie de la carte).
  const carto = cartoPick(map.pois);
  if (carto && mulberry32((map.seed ^ (map.spawnCount * 0xc2b2ae35)) >>> 0 || 1)() < carto.chance)
    type = carto.favor;
  // 💰 Quota d'économie plein → une source ou des archives (cf. `ECON_TYPES`). ⚠️ Le tirage de
  // remplacement ne consomme le flux aléatoire QUE dans ce cas : sur une carte qui n'excède
  // pas la référence, rien ne change au bit près.
  const econN = map.pois.filter((p) => ECON_TYPES.has(p.type)).length;
  const extraN = map.pois.filter((p) => EXTRA_TYPES.has(p.type)).length;
  if (ECON_TYPES.has(type) && econN >= econCap) type = pick(rng, EXTRA_TABLE);
  else if (EXTRA_TYPES.has(type) && extraN >= extraCap && econN < econCap)
    // ⚠️ Générateur À PART : tiré sur `rng`, ce basculement décalait le PLACEMENT des lieux
    // suivants (mesuré : une paire à 9,8 d'écart sur 20 cartes, contre 0).
    type = pick(mulberry32((map.seed ^ (map.spawnCount * 0x9e3779b1)) >>> 0 || 1), ECON_TABLE);
  // 🏴‍☠️ CARAVANE PILLÉE : RARE, une à la fois, à la place d'un lieu d'économie (c'est de l'or).
  // ⚠️ Générateur À PART : sur `rng`, ce tirage décalerait le placement de tous les lieux.
  if (
    ECON_TYPES.has(type) &&
    !map.pois.some((p) => p.type === 'plunder') &&
    mulberry32((map.seed ^ (map.spawnCount * 0x85ebca6b)) >>> 0 || 1)() < EXPE.plunderChance
  )
    type = 'plunder';
  // 💎 FILON ÉPHÉMÈRE : même principe, un à la fois, générateur encore à part. ⚠️ À la place
  // d'un CAMP ou d'un REPAIRE seulement : à la place d'une mine ou d'un sanctuaire, il
  // retirait un lieu de récolte, et le creux de lieux propres sous le harcèlement des
  // failles tombait à zéro (`riftHarass.test`).
  if (
    (type === 'camp' || type === 'lair') &&
    !map.pois.some((p) => p.type === 'vein') &&
    mulberry32((map.seed ^ (map.spawnCount * 0x27d4eb2f)) >>> 0 || 1)() < EXPE.veinChance
  )
    type = 'vein';
  // 🔮 SANCTUAIRES ~2× PLUS RARES (v1.8.0, 45 % gardés), et 2,5× plus riches (`HARVEST.shrineStonesK`).
  // ⚠️ PAS en retirant des entrées de `SPAWN_TABLE` : sa longueur fixe les QUOTAS d'économie
  // et de remplissage, et la retoucher rendait les ruines (sceaux) 13 % plus fréquentes. Le
  // sanctuaire écarté devient un camp, un repaire ou une arène (même quota). ⚠️ Jamais une
  // mine : leur or est l'étalon du puits d'or (mesuré : modèle de revenu +11 %, `goldSink`).
  // Générateur à part.
  if (
    type === 'shrine' &&
    mulberry32((map.seed ^ (map.spawnCount * 0x165667b1)) >>> 0 || 1)() >= EXPE.shrineKeep
  )
    type = pick(
      mulberry32((map.seed ^ (map.spawnCount * 0xd3a2646c)) >>> 0 || 1),
      ECON_TABLE.filter((t) => t !== 'shrine' && t !== 'mine'),
    );
  // UNE SEULE arène à la fois sur la carte (ticket 2d616665) → sinon on rabat sur camp.
  if (type === 'arena' && map.pois.some((p) => p.type === 'arena')) type = 'camp';
  placePoiOfType(map, now, playerLevel, reach, type, rng, `poi_${map.seed}_${map.spawnCount}`);
}

/**
 * 🕳️ Fait apparaître une FAILLE — même placement, compteur et flux aléatoire SÉPARÉS.
 *
 * ⚠️ POURQUOI UN FLUX À PART : partagé avec `spawnCount`, chaque faille décalerait le
 * tirage de tous les spawns suivants — la carte de chaque joueur changerait de composition
 * sans qu'on ait touché à une pondération. Et l'espace d'ids est distinct (`rift_…`), donc
 * aucune collision possible avec un POI ordinaire.
 */
/**
 * 🕳️ Niveau d'une faille — tiré par **RANG**, entre Bronze et le rang du joueur.
 *
 * ⚠️ **C'EST LA SEULE EXCEPTION AU DÉGRADÉ DE DISTANCE**, et elle est délibérée : six
 * brèches ouvertes en même temps doivent offrir des rangs VARIÉS, sinon
 * « laquelle je referme » n'est pas une question. Une fenêtre [niveau, +10] indexée sur la
 * distance ne couvre qu'un rang et demi : elle ne pouvait pas produire cette variété.
 *
 * ⚠️ **UN CRAN « AU-DESSUS » DEPUIS LA v0.980** (décision de l'utilisateur, qui renverse
 * celle de la v0.929). Elle ne tenait que parce que le HÉROS aurait tout écrasé : mesuré, seul
 * et équipé, il refermait à 100 % des failles de 40 à 60 niveaux au-dessus de lui. Depuis
 * qu'il ne vaut plus que deux champions dans un groupe (`heroPartyCombatant`), une faille
 * au-dessus de soi redevient un vrai pari. Le pool de rangs compte donc un emplacement de
 * plus, « au-dessus » (`top + 1`), tiré comme les autres.
 *
 * ⚠️ **L'ÉCART EST PROPORTIONNEL AU NIVEAU, pas d'un rang** (`EXPE.riftAboveShare`) : un
 * rang couvre 10 niveaux, soit +83 % au niveau 12 et +14 % au niveau 70 — mesuré avec le
 * groupe complet (héros borné + 3 champions), la même faille « +1 rang » était
 * infranchissable au niveau 12 (0 %) et une formalité au niveau 70 (98 %). Le niveau est
 * tiré dans [joueur + 1, joueur × (1 + part)] ; son RANG affiché est ce qu'il est, souvent
 * le même que le joueur en début de partie — la fiche dit « +N niveaux » à part.
 *
 * ⚠️ Pour les rangs ordinaires, le niveau reste borné par celui du joueur, sinon la tranche
 * du rang courant déborderait au-dessus de lui sans le dire.
 *
 * Le rang est tiré UNIFORMÉMENT : on veut réellement voir du Bronze à côté de son propre
 * rang, pas une cloche qui ramènerait tout au milieu.
 *
 * ⚠️ **ET ON ÉVITE LES RANGS DÉJÀ OUVERTS (v0.965 ; signalé : « je n'ai que des Or noir
 * comme mon rang »).** Le tirage était bon — mesuré, 39 % Bronze / 26 % Argent / 22 % Or
 * / 13 % Or noir pour un joueur Or noir — mais il est **SANS MÉMOIRE**, et un joueur qui
 * REFERME ses failles (c'est-à-dire qui joue) n'en garde que 2 ou 3 ouvertes : avec deux
 * brèches et quatre rangs possibles, **une fois sur quatre elles portent le même**. La
 * variété promise ne pouvait donc pas se voir. On tire parmi les rangs LIBRES, repli sur
 * tous quand ils sont pris — le patron `leurre` de la roulette d'invocation (v0.962).
 *
 * ⚠️ **LE LEVIER ÉVIDENT — DOUBLER LA CADENCE DE SPAWN — A ÉTÉ ESSAYÉ, MESURÉ, PUIS
 * REJETÉ.** À 4-8 h la carte gardait bien 5,5 brèches et 3,2 rangs même en refermant
 * 2/jour (contre 3,1 et 2,4)… mais **trois tests tombaient** : « tenir le rythme garde
 * les routes propres » (v0.934) et « attendre paie plus que fermer vite » (v0.936) sont
 * calibrés SUR cette cadence — c'est elle, le rythme auquel le joueur doit tenir. Ce
 * garde-ci ne touche ni la cadence, ni le nombre, ni les niveaux possibles : aucun de
 * ces invariants n'est en jeu.
 *
 * ⚠️ `pris` est REQUIS : un paramètre qu'on peut oublier finit par l'être (v0.751,
 * v0.805), et l'oublier ici ramènerait exactement le défaut signalé. ⚠️ Ce sont des
 * NIVEAUX (v0.980), plus des rangs : « au-dessus » n'est pas un rang, c'est un écart au
 * joueur — seul `riftSlotOf` sait les ranger.
 */
export function riftLevelFor(
  rng: () => number,
  playerLevel: number,
  /** NIVEAUX des failles DÉJÀ ouvertes. `[]` = aucune contrainte (tirage uniforme). */
  pris: readonly number[],
  /** 🪬 Le créneau « au-dessus » vise le RANG suivant entier (failles seules). Les autres lieux
   *  gardent l'ancien écart proportionnel : leur économie est calibrée dessus. */
  nextRankAbove = false,
  /** 🏝️ Le niveau d'entrée de l'île (`archipelFloor`) : aucun rang tiré sous le sien. 1 = Bronze. */
  floorLevel = 1,
): number {
  const top = characterRank(playerLevel).rankIndex;
  const above = top + 1;
  // 🏝️ LE RANG MINIMUM DE L'ÎLE (2026-10-02, décision de l'utilisateur) : on tire entre lui
  // et le rang du joueur. ⚠️ Jamais au-dessus du joueur pour autant : un joueur arrivé sous
  // le niveau d'entrée de l'île ne voit que des lieux de SON rang.
  const bottom = Math.min(top, characterRank(Math.max(1, floorLevel)).rankIndex);
  const taken = new Set(pris.map((lv) => riftSlotOf(lv, playerLevel)));
  const libres: number[] = [];
  for (let i = bottom; i <= above; i++) if (!taken.has(i)) libres.push(i);
  const pool = libres.length
    ? libres
    : Array.from({ length: above + 1 - bottom }, (_, i) => bottom + i);
  const r = pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))]!;
  if (r === above) {
    // 🪬 UN RANG AU-DESSUS (2026-09-27, décision de l'utilisateur, runes) : la faille « au-dessus »
    // est tirée dans la tranche du rang SUIVANT — c'est elle qui donne les runes violettes et
    // dorées (`placeRuneOdds`). Mesuré : 5 à 8 champions de ton rang la referment, 3 jamais une
    // fois mûre. ⚠️ Au dernier rang, plus de rang suivant : l'ancien écart proportionnel.
    if (nextRankAbove && above < CHARACTER_RANKS.length) {
      const lo = rankStartLevel(above);
      const hi =
        above + 1 < CHARACTER_RANKS.length
          ? rankStartLevel(above + 1) - 1
          : lo + riftAboveSpan(playerLevel);
      return Math.max(playerLevel + 1, lo + Math.floor(rng() * Math.max(1, hi - lo + 1)));
    }
    return playerLevel + 1 + Math.floor(rng() * riftAboveSpan(playerLevel));
  }
  const lo = rankStartLevel(r);
  // Fin de la tranche du rang `r`, bornée par le niveau du joueur. ⚠️ Dérivée de
  // `rankStartLevel`, jamais écrite : l'échelle de prestige est la seule autorité.
  const hi = Math.min(
    playerLevel,
    r + 1 < CHARACTER_RANKS.length ? rankStartLevel(r + 1) - 1 : playerLevel,
  );
  return Math.max(1, lo + Math.floor(rng() * Math.max(1, hi - lo + 1)));
}

/** Nombre de niveaux « au-dessus » possibles : [joueur + 1, joueur + span]. */
export function riftAboveSpan(playerLevel: number): number {
  return Math.max(1, Math.round(Math.max(1, playerLevel) * EXPE.riftAboveShare));
}

/** L'emplacement d'une faille dans le tirage : son rang, ou `top + 1` si elle est au-dessus
 *  du joueur — c'est ce qui permet d'éviter d'en reposer deux « au-dessus » d'affilée. */
export function riftSlotOf(level: number, playerLevel: number): number {
  return level > playerLevel
    ? characterRank(playerLevel).rankIndex + 1
    : characterRank(level).rankIndex;
}

function spawnRift(map: ExpeditionMap, now: number, playerLevel: number, reach: number): void {
  const n = map.riftCount ?? 0;
  const rng = mulberry32(((map.seed ^ 0x52ff3a1d) + n * 2654435761) >>> 0 || 1);
  map.riftCount = n + 1;
  placePoiOfType(
    map,
    now,
    playerLevel,
    reach,
    'rift',
    rng,
    `rift_${map.seed}_${n + 1}`,
    // ⚠️ Les rangs DÉJÀ sur la carte, pour ne pas en reposer un identique tant qu'il
    // reste du choix : c'est ce qui rend la variété VISIBLE quand on n'a que deux ou
    // trois brèches ouvertes.
    riftLevelFor(
      rng,
      playerLevel,
      map.pois.filter(isRiftPoi).map((p) => p.level),
      true,
      archipelFloor(map),
    ),
  );
}

/** Place un POI de type IMPOSÉ : espacement, niveau tiré au hasard (trajet dérivé de la distance), durée de vie.
 *  ⚠️ EXTRAIT de `spawnOne` sans rien réordonner — le tirage du TYPE reste en tête chez
 *  l'appelant, donc le flux aléatoire d'un spawn ordinaire est inchangé au bit près. */
/**
 * 🎯 Le NIVEAU DES ENNEMIS d'un lieu visé à la difficulté `vise` (ce que la carte affiche, le
 * rang et ses étoiles). ⚠️ SOURCE UNIQUE : la carte (`placePoiOfType`) et le conseil de
 * traversée (`crossingAdvice`) construisent leurs lieux ici — le conseil jugeait un lieu
 * « Légendaire ★1 » sur des ennemis de niveau 41, alors que la carte y pose 1,5 à 2 gardes de
 * niveau 50-58 (mesuré le 2026-10-14 : il annonçait 4 champions là où il en faut 6).
 * ⚠️ Les gardes d'une récolte ont une RAMPE de début de partie qui lit le niveau : on
 * l'estime sur la difficulté visée. Au-delà du niveau 7 elle vaut 1, donc sans effet ; en
 * deçà le lieu sort un peu plus facile que sa cible — c'est la rampe d'apprentissage.
 */
export function enemyLevelFor(
  id: string,
  type: PoiType,
  vise: number,
  /** 🏝️ Le niveau d'entrée de l'île (1 hors archipel). */
  floorLv: number,
  /** 🏝️ Le plafond de l'île (absent hors archipel). */
  cap: number | undefined,
): number {
  const force = poiForceOf({ id, type, level: vise });
  let level = force ? levelForDifficulty(vise, force.size) : vise;
  // ⚠️ JAMAIS AU-DESSUS DE LA CIBLE (v0.1153) : `levelForDifficulty` rend le premier niveau qui
  // ATTEINT la cible, et en début de partie la force d’un groupe saute par paliers (rampe des
  // gardes, qui lit le niveau RÉEL et non la cible) — mesuré, un lieu visé « difficulté 4 » sortait à 7 au niveau 5, donc imprenable.
  // On redescend jusqu’à ne plus dépasser : plus facile que la cible, jamais plus dur.
  while (force && level > 1 && poiDifficultyLevel({ id, type, level }) > vise) level--;
  // 🏝️ …MAIS JAMAIS SOUS LE RANG D'ENTRÉE DE L'ÎLE (2 ter) : la redescente pouvait poser un
  // camp visé à 21 (île 2) à une difficulté de 20, donc un rang sous l'île. On remonte d'un cran
  // tant que la difficulté reste sous le plancher — sauf joueur encore lui-même en dessous.
  // ⚠️ Le NIVEAU des ennemis peut dépasser le plafond de l'île : c'est la DIFFICULTÉ (ce que
  // la carte affiche, et ce que retire le passage au plafond) qui doit rester dans la tranche —
  // un camp à un seul garde au niveau 40 n'affiche que la difficulté 20, un rang sous l'île 2.
  if (force && vise >= floorLv) {
    const diffOf = (lv: number) => poiDifficultyLevel({ id, type, level: lv });
    const top = cap ?? vise;
    while (level < 100 && diffOf(level) < floorLv && diffOf(level + 1) <= top) level++;
  }
  return level;
}

/** 📍 Une place LIBRE sur la carte : la terre ferme, et l'écart entre les lieux. Exportée pour
 *  ce qui se pose hors de `pois` (le Gouffre), qui doit respecter les mêmes règles. */
export function drawSite(
  map: ExpeditionMap,
  rng: () => number,
  reach: number,
  minFrac = 0,
  band?: number,
): { x: number; y: number; distNorm: number } {
  // Espacement. ⚠️ Deux corrections d'un même défaut : la boucle abandonnait au bout de
  // 6 essais ET reprenait le DERNIER tirage — donc un tirage qui venait justement d'être
  // rejeté. Sur une carte dense, elle posait ainsi des POI les uns sur les autres
  // (mesuré : 17 paires chevauchantes sur quelques jours de simulation). On tente plus
  // longtemps, et surtout on GARDE LE MEILLEUR candidat : à défaut d'un emplacement
  // parfait, on prend le moins mauvais au lieu du dernier venu.
  // 🏝️ Sur une île : toute la terre ferme, et un écart plus large.
  const land = landOf(map);
  const minGap = land ? EXPE.islandMinDistPoi : EXPE.minDistPoi;
  let pos = placePoi(rng, reach, minFrac, band, land);
  // 🕯️ Un objectif éteint garde sa place : on le voit grisé sur la carte, rien ne s'y pose.
  const taken = [
    ...map.pois,
    ...Object.values(map.archipel?.embers ?? {}).filter((e) => e.x !== undefined),
    // 🕳️ Le Gouffre aussi : il ne vit pas dans `pois` (cf. `gouffre.ts`).
    ...(map.archipel?.gouffre?.run ? [map.archipel.gouffre.run] : []),
  ] as { x: number; y: number }[];
  const clearance = (p: { x: number; y: number }) =>
    taken.length ? Math.min(...taken.map((q) => dist(q.x, q.y, p.x, p.y))) : Infinity;
  let best = clearance(pos);
  for (let k = 0; k < 48 && best < minGap; k++) {
    const cand = placePoi(rng, reach, minFrac, band, land);
    const gap = clearance(cand);
    if (gap > best) {
      best = gap;
      pos = cand;
    }
  }
  return pos;
}

function placePoiOfType(
  map: ExpeditionMap,
  now: number,
  playerLevel: number,
  reach: number,
  type: PoiType,
  rng: () => number,
  id: string,
  /** 🕳️ Niveau IMPOSÉ (failles seulement) : tiré par RANG, il ne vient pas de la distance. */
  forcedLevel?: number,
): void {
  const win = spawnWindow(playerLevel);
  // L'arène spawn LOIN (trajet long, fait pour la nuit) ; les autres, n'importe où.
  const minFrac = type === 'arena' ? 0.8 : 0;
  // La bande tourne avec le compteur de spawns → proche, moyen, lointain à tour de rôle.
  const band = map.spawnCount;
  const pos = drawSite(map, rng, reach, minFrac, band);
  // 🎲 LE NIVEAU EST TIRÉ AU HASARD dans la fenêtre, SANS RAPPORT avec la distance (v0.1013,
  // demandé par l'utilisateur). Il découlait de la distance depuis la v0.683 (« près = faible,
  // loin = fort ») : choisir un lieu revenait à lire une seule échelle. Désormais un repaire
  // +10 peut se poser à deux pas de la ville, et un puits facile au bout de la carte — la
  // difficulté se LIT sur la pastille de niveau, plus sur l'éloignement.
  // ⚠️ UNIFORME, et c'est ce qui préserve l'économie : les bandes de distance étant parcourues
  // à tour de rôle, l'ancien niveau couvrait déjà la fenêtre uniformément. La MOYENNE des
  // niveaux (donc de l'or, des pierres, du coût) ne bouge pas, seule sa corrélation disparaît.
  // ⚠️ Le tirage REMPLACE celui de la gigue (un seul `rng()`, comme avant) : le flux aléatoire
  // des spawns suivants n'est pas décalé.
  const span = win.max - win.min;
  // 🏅 TOUS LES LIEUX TIRENT UN RANG, COMME LES FAILLES (v0.1028, demandé par l'utilisateur :
  // « applique à tous les events un rang aléatoire comme les failles »). La fenêtre
  // [joueur, +10] ne proposait jamais un lieu Bronze à un joueur de niveau 30 : ses
  // champions Bronze n'avaient nulle part où prendre de l'XP. `riftLevelFor` tire un rang
  // entre Bronze et celui du joueur (plus une place « au-dessus »), puis un niveau dedans.
  // ⚠️ LA RÉCOMPENSE, ELLE, GARDE L'ANCIEN TIRAGE (décision de l'utilisateur) : uniforme dans
  // la fenêtre, au MÊME `rng()` qu'avant — or, ressources, butin et coût ont donc exactement la
  // distribution d'avant. Tirée en rang, la récompense faisait chuter l'or de la carte de 58 à
  // 75 % (mesuré aux niveaux 5 à 90).
  const rewardRoll = win.min + Math.min(span, Math.floor(rng() * (span + 1)));
  // ⚠️ SAUF L'ARÈNE : réservée au héros (aucun champion n'y va), et son or croît avec les vagues
  // tenues — une arène Bronze pour un héros de niveau 30 se tiendrait sans fin et rapporterait
  // d'autant plus. Elle garde donc la fenêtre, niveau et récompense confondus.
  // 🎯 LE RANG TIRÉ EST CELUI DE LA DIFFICULTÉ, et on en DÉRIVE le niveau des ennemis
  // (v0.1108). Sans ça, le rang affiché — qui dit la difficulté depuis la v0.1106 — glissait
  // vers le bas : mesuré, un joueur Argent ne voyait plus que 18 % de lieux à son rang au
  // lieu de 64 %, et le « au-dessus de toi » tombait de 28 % à 3 % chez un joueur Or. On
  // tirait un rang de NIVEAU, on affichait un rang de DIFFICULTÉ : deux échelles.
  // ⚠️ La TAILLE ne bouge pas : elle reste dérivée de l’id (une carte sauvegardée garde la
  // sienne, sans migration). C’est le NIVEAU qui compense — donc un lieu à 1 ennemi aligne
  // un ennemi plus fort, et « peu de forts » ou « beaucoup de faibles » remplissent le même
  // rang. Exactement ce que le joueur lit.
  const tire0 =
    forcedLevel ??
    (type === 'arena' ? rewardRoll : riftLevelFor(rng, playerLevel, [], false, archipelFloor(map)));
  // 🐺 Une tanière apparaît au RANG AU-DESSUS du joueur (`denLevelFor`), tirée sur un générateur
  // à part : le tirage ci-dessus est consommé quand même, sinon le reste de la carte décale.
  const tire = forcedLevel === undefined && type === 'den' ? denLevelFor(id, playerLevel) : tire0;
  const vise0 =
    forcedLevel === undefined && type !== 'arena' ? earlySpawnLevel(tire, playerLevel) : tire;
  // 🏝️ En mode archipel, aucun lieu ne dépasse le rang max de l'île (le créneau « au-dessus »
  // des failles et la tanière compris) : au-delà ils restent au plafond, ce qui pousse à avancer.
  const cap = map.archipel?.levelCap;
  const vise = cap ? Math.min(cap, vise0) : vise0;
  const level = enemyLevelFor(id, type, vise, map.archipel ? archipelFloor(map) : 1, cap);
  // Le TRAJET, lui, reste lié à la distance : il se calcule sur le niveau que l'éloignement
  // justifie (`travelLevel`, v0.1012), sinon un lieu fort près de la ville mettrait autant
  // de temps qu'un lieu lointain — le trajet ne se lirait plus sur la carte.
  // ⚠️ Plafonné à 1 : au-delà de l'échelle, c'est la DISTANCE qui allonge le trajet
  // (`travelOneWayMin`), pas un niveau hors de la fenêtre.
  const travelLevel = map.archipel
    ? ARCHIPEL_TRAVEL_LEVEL
    : win.min + Math.round(Math.min(1, pos.distNorm) * span);
  // Route dangereuse : tirée AU SPAWN pour être annoncée avant l'envoi (télégraphiée).
  const perilous = rng() < EXPE.perilousChance;
  const poi: Poi = {
    id,
    type,
    ...(perilous ? { perilous: true } : {}),
    // ⚠️ `setId` ne rapporte plus rien depuis la v0.980 (un repaire paie le butin d'un groupe,
    // plus une pièce de set du héros) — mais le TIRAGE reste : le retirer décalerait le flux
    // aléatoire de tous les spawns suivants, donc la carte de chaque joueur.
    ...(type === 'lair' && ITEM_SETS.length ? { setId: pick(rng, ITEM_SETS).id } : {}),
    level,
    travelLevel,
    x: pos.x,
    y: pos.y,
    distNorm: pos.distNorm,
    spawnedAt: now,
    expiresAt: now + EXPE.lifespanMs[type],
  };
  map.pois.push(poi);
}

/**
 * 🕳️ Les failles PRÉSENTES dont l'heure de débordement est passée.
 *
 * ⚠️ **UNE SEULE DÉFINITION DU PRÉDICAT**, et c'est tout l'intérêt de l'exporter :
 * `advanceWorld` s'en sert pour les remplacer par leur mine, l'appelant pour en marquer
 * la base. Deux copies de « a-t-elle débordé ? » finiraient par désigner deux ensembles
 * différents — et on aurait alors des mines sans armée, ou des armées sans mine.
 *
 * ⚠️ **À LIRE AVANT `advanceWorld`** : lui les retire de la carte. C'est le seul instant
 * où elles sont encore là.
 */

/**
 * Maturité 0..1 d'une faille — **LA SEULE définition de la courbe du temps d'une faille**.
 *
 * ⚠️ Elle vit ICI et non dans `rift.ts` parce que ce module-là importe celui-ci (jamais
 * l'inverse), et que la population de `rift.ts` en dépend. `rift.riftMaturity` s'y adosse :
 * deux implémentations de « quel âge a-t-elle ? » finiraient par répondre différemment.
 */
export function riftMaturityAt(spawnedAt: number, now: number): number {
  return Math.min(1, Math.max(0, (now - spawnedAt) / EXPE.lifespanMs.rift));
}

/**
 * 🐫 Les lieux HARCELÉS par une embuscade en cours — les ids, jamais les objets.
 *
 * ⚠️ **RÈGLE v0.1009** : seules les **embuscades** (monstres sortis d'une faille qui a
 * DÉBORDÉ, pendant `EXPE.ambushMs`) harcèlent. Une faille qui mûrit ne touche plus rien —
 * c'est ce qui rend « refermer avant 7 jours » décisif.
 *
 * ⚠️ **DÉRIVÉ, JAMAIS FIGÉ.** L'ensemble change dès qu'une embuscade commence ou expire :
 * un drapeau posé une fois pour toutes resterait allumé sur une route redevenue sûre.
 *
 * ⚠️ **NI UNE FAILLE NI UNE BANDE EN MARCHE NE SONT « HARCELÉES »** : on va s'y battre de
 * toute façon, « route dangereuse » n'y voudrait rien dire (même règle que les camps).
 *
 * ⚠️ **LA DISTANCE EST CELLE AU LIEU, pas à la route** : le joueur doit pouvoir LIRE sur
 * la carte pourquoi sa route est dangereuse — l'auréole de l'embuscade autour du lieu.
 */
export function irradiatedPoiIds(
  pois: readonly Poi[],
  ambushes: readonly RiftAmbush[] | undefined,
  now: number,
): Set<string> {
  const out = new Set<string>();
  const live = (ambushes ?? []).filter((a) => a.until > now);
  if (!live.length) return out;
  for (const p of pois) {
    if (isRiftPoi(p) || p.type === 'warband') continue;
    if (live.some((a) => Math.hypot(p.x - a.x, p.y - a.y) <= EXPE.irradMax)) out.add(p.id);
  }
  return out;
}

export function riftOverflows(map: ExpeditionMap, now: number): Poi[] {
  return map.pois.filter((p) => isRiftPoi(p) && now >= p.spawnedAt + EXPE.lifespanMs.rift);
}

/**
 * ⚔️ Les armées À VENIR : chaque faille ouverte déborde à `spawnedAt + lifespanMs.rift` et son
 * armée se met alors en marche (`advanceWorld` ci-dessous). Même date que celle du jeu, par
 * construction — c'est la règle de `riftOverflows`. Sert à les notifier.
 */
export function armyForecast(map: ExpeditionMap | null | undefined): { id: string; at: number }[] {
  return (map?.pois ?? [])
    .filter((p) => isRiftPoi(p))
    .map((p) => ({ id: p.id, at: p.spawnedAt + EXPE.lifespanMs.rift }));
}

/**
 * 🏴‍☠️ Quand apparaîtra la PROCHAINE caravane pillée ? — pour la notifier.
 *
 * ⚠️ La carte n'avance que quand l'app tourne, mais elle est DÉTERMINISTE : on la rejoue en
 * avance, pas à pas, avec la fonction du jeu elle-même (`advanceWorld`). Les gestes du
 * joueur (un lieu pris, qui laisse une place) changent l'avenir : l'app replanifie à chaque
 * ouverture, et la notification périmée est effacée (`livePushKeys`). `null` si aucune
 * n'apparaît dans l'horizon, ou si une est déjà sur la carte (on la voit déjà).
 */
export function nextPlunderSpawn(
  map: ExpeditionMap,
  now: number,
  playerLevel: number,
  outpostLevel: number,
  protectedPoiId?: string,
  horizonMs = 48 * 3600_000,
): { id: string; at: number } | null {
  if (map.pois.some((p) => p.type === 'plunder')) return null;
  const STEP = 30 * 60_000;
  let m = map;
  for (let t = now + STEP; t <= now + horizonMs; t += STEP) {
    m = advanceWorld(m, t, playerLevel, outpostLevel, protectedPoiId);
    const p = m.pois.find((x) => x.type === 'plunder');
    if (p) return { id: p.id, at: p.spawnedAt };
  }
  return null;
}

/**
 * 🔭 TOUS les lieux qui apparaîtront dans l'horizon, tels que le JEU les fera apparaître
 * (même rejeu pas à pas que `nextPlunderSpawn`, avec `advanceWorld` lui-même). Sert au carnet
 * de vocation : « quand le prochain camp / la prochaine faille ». Un lieu déjà sur la carte
 * n'est pas une apparition. Coûteux (jusqu'à 96 `advanceWorld`) : à calculer à l'ouverture
 * d'un écran, jamais dans un `computed` qui suit l'horloge.
 */
export function upcomingSpawns(
  map: ExpeditionMap,
  now: number,
  playerLevel: number,
  outpostLevel: number,
  protectedPoiId?: string,
  horizonMs = 48 * 3600_000,
): { id: string; type: PoiType; at: number; perilous?: true }[] {
  const STEP = 30 * 60_000;
  const seen = new Set(map.pois.map((p) => p.id));
  const out: { id: string; type: PoiType; at: number; perilous?: true }[] = [];
  let m = map;
  for (let t = now + STEP; t <= now + horizonMs; t += STEP) {
    m = advanceWorld(m, t, playerLevel, outpostLevel, protectedPoiId);
    for (const p of m.pois) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      // la route dangereuse est tirée au spawn : la lecture « route calme » du carnet la lit ici
      out.push({
        id: p.id,
        type: p.type,
        at: p.spawnedAt,
        ...(p.perilous ? { perilous: true as const } : {}),
      });
    }
  }
  return out;
}

/** 🏝️ Le niveau d'entrée de l'île active (1 hors archipel) : lieux et armées ne tirent jamais
 *  de rang sous le sien (sauf joueur encore en dessous, cf. `riftLevelFor`). */
export function archipelFloor(map: Pick<ExpeditionMap, 'archipel'> | null | undefined): number {
  return Math.max(1, map?.archipel?.levelFloor ?? 1);
}

/** Fait avancer le monde jusqu'à `now` : expire les POI périmés (sauf la cible d'une
 *  expédition en cours) et fait apparaître au plus 1 POI si l'heure est venue. Pur. */
/** 🏝️ Un lieu tient-il sur l'île active ? Sa difficulté ne dépasse pas le plafond de l'île.
 *  ⚠️ Points de contrôle et armées en marche exceptés : les premiers se re-tirent eux-mêmes
 *  (`ensureControls`), les secondes ont une cible et une heure. */
function fitsIsland(p: Poi, archipel: ExpeditionMap['archipel']): boolean {
  if (!archipel || p.type === 'control' || p.type === 'warband') return true;
  return poiDifficultyLevel(p) <= archipel.levelCap;
}

export function advanceWorld(
  map: ExpeditionMap,
  now: number,
  playerLevel: number,
  /** ⚠️ REQUIS : la taille de la carte et le nombre de lieux en dépendent. */
  outpostLevel: number,
  protectedPoiId?: string,
): ExpeditionMap {
  const reach = mapReach(map, outpostLevel);
  // 🏝️ Sur une île, « dans la carte » = sur la terre ferme (une marge un peu plus courte que
  // celle du placement : l'arrondi des coordonnées ne doit pas faire sortir un lieu posé).
  const ashore = landOf(map, LAND_MARGIN - 2);
  const cap = mapQuota(outpostLevel, islandFixedOf(map));
  // 🕳️ DÉBORDEMENT D'ABORD, avant tout filtrage : une faille arrivée à maturité
  // s'effondre et laisse une MINE DE MANA RÉSIDUEL. ⚠️ Si on filtrait d'abord, la faille
  // serait simplement « expirée » (sa durée de vie EST sa maturation) et la mine n'aurait
  // jamais existé. L'id de la mine est DÉRIVÉ de celui de la faille : rejouer ce passage
  // ne peut pas la dupliquer, et une absence longue laisse des mines DATÉES de leur
  // débordement — donc déjà périmées si c'était il y a plus de 36 h, et le filtre juste
  // en dessous s'en charge. On ne punit pas l'absence, on ne la récompense pas non plus.
  // 🕳️ ET SON ARMÉE MARCHE SUR LA BASE : c'est `riftOverflows` (juste au-dessus) qui les
  // désigne, et l'appelant qui en marque la base AVANT de persister cette carte — sinon
  // la faille disparaîtrait d'ici sans que personne n'ait vu son armée sortir.
  const over = riftOverflows(map, now);
  const gone = new Set(over.map((p) => p.id));
  const collapsed: Poi[] = over.map((p) => {
    const at = p.spawnedAt + EXPE.lifespanMs.rift;
    return {
      id: `${p.id}_mine`,
      type: 'mana_mine',
      level: p.level,
      ...(p.travelLevel !== undefined ? { travelLevel: p.travelLevel } : {}),
      x: p.x,
      y: p.y,
      distNorm: p.distNorm,
      spawnedAt: at,
      expiresAt: at + EXPE.lifespanMs.mana_mine,
    };
  });
  // ⚔️ ET SON ARMÉE SE MET EN MARCHE. Elle naît à l'emplacement de la faille et fond vers
  // la ville ; on a `lifespanMs.warband` pour l'intercepter. ⚠️ Elle porte la MÊME faction
  // que sa faille (la carte annonce donc le butin du siège avant même la Tour de guet) et
  // garde son point de départ dans `from` : sans lui, la marche repartirait de la position
  // courante à chaque tick et n'avancerait jamais.
  const warbands: Poi[] = over.map((p) => {
    const at = p.spawnedAt + EXPE.lifespanMs.rift;
    // 🧭 Tout droit, sauf si la ligne coupe la mer (`islandVia`).
    const via = islandVia(map.archipel?.island, p, EXPE.town);
    return {
      id: `${p.id}_war`,
      type: 'warband',
      level: p.level,
      ...(p.travelLevel !== undefined ? { travelLevel: p.travelLevel } : {}),
      faction: riftFactionOf(p.id),
      from: { x: p.x, y: p.y },
      ...(via ? { via } : {}),
      x: p.x,
      y: p.y,
      distNorm: p.distNorm,
      spawnedAt: at,
      expiresAt: at + EXPE.lifespanMs.warband,
    };
  });
  // ⚠️ On retire EXACTEMENT celles qu'on vient de remplacer (par leur id), jamais en
  // rejouant le prédicat : deux lectures peuvent diverger d'une faille et laisser un
  // doublon — la faille ET sa mine — sur la carte.
  const withMines =
    collapsed.length || warbands.length
      ? [...map.pois.filter((p) => !gone.has(p.id)), ...collapsed, ...warbands]
      : map.pois;
  // 🐫 ET UNE PARTIE RESTE EMBUSQUÉE autour de la faille pendant `ambushMs` (v0.1009). Datée
  // du DÉBORDEMENT, pas de l'instant du calcul : une absence longue ne la prolonge pas, et
  // une embuscade déjà finie pendant l'absence est aussitôt retirée ci-dessous. Rejouer ce
  // passage ne peut pas la dupliquer : la faille est retirée de la carte DANS CE MÊME
  // passage, elle ne déborde donc jamais deux fois (un dédoublonnage écrit ici était
  // inatteignable — une mutation l'a montré, il est retiré).
  const ambushes = [
    ...(map.ambushes ?? []),
    ...over.map((p) => ({
      id: `${p.id}_ambush`,
      x: p.x,
      y: p.y,
      until: p.spawnedAt + EXPE.lifespanMs.rift + EXPE.ambushMs,
    })),
  ].filter((a) => a.until > now);
  const next: ExpeditionMap = {
    seed: map.seed,
    spawnCount: map.spawnCount,
    nextSpawnAt: map.nextSpawnAt,
    riftCount: map.riftCount ?? 0,
    nextRiftAt: map.nextRiftAt ?? now,
    // ⚠️ Clé ABSENTE quand il n'y a rien : sinon chaque carte gagnerait un `ambushes: []`
    // et différerait de la précédente (l'appelant compare par `JSON.stringify` pour décider
    // s'il persiste).
    ...(ambushes.length ? { ambushes } : {}),
    // 🗺️ Les départs récents survivent (même règle : clé absente quand il n'y en a pas).
    ...(keptDepartures(map, now).length ? { departures: keptDepartures(map, now) } : {}),
    // 🩸 Les trajets d'attaque aussi : sans eux, une troupe usée ne reprenait jamais de forces.
    ...(keptAttackTrips(map, now).length ? { attackTrips: keptAttackTrips(map, now) } : {}),
    // 🏝️ Le mode archipel survit au tick (clé absente hors du mode).
    ...(map.archipel ? { archipel: map.archipel } : {}),
    // ⛵ Ce que la carte PORTE sans le gérer (traversée, îles rangées, citadelles mises de
    // côté, retour du héros, réserve de milice) : oublié ici, il disparaissait au tick
    // suivant — une traversée réservée s'est ainsi évaporée sans débarquement (2026-10-03).
    // Mêmes règles que plus haut : clé absente quand il n'y a rien.
    ...(map.crossing ? { crossing: map.crossing } : {}),
    ...(map.sailings?.length ? { sailings: map.sailings } : {}),
    ...(map.islands ? { islands: map.islands } : {}),
    ...(map.citadelStash ? { citadelStash: map.citadelStash } : {}),
    ...(map.heroReturnAt !== undefined ? { heroReturnAt: map.heroReturnAt } : {}),
    ...(map.daily ? { daily: map.daily } : {}),
    ...(map.heroReturnFrom ? { heroReturnFrom: map.heroReturnFrom } : {}),
    ...(map.militia ? { militia: map.militia } : {}),
    // On écarte les POI expirés ET ceux qui ne tiennent plus dans la carte : une carte
    // sauvegardée avant que `distMax` ne soit borné par le littoral (v0.668) porte des
    // POI dessinés en pleine mer, et ils survivraient jusqu'à 48 h. On les périme donc
    // au chargement — même politique que les bâtiments dont le type a disparu du
    // registre. La cible d'une expédition EN COURS est toujours préservée : le héros y
    // est physiquement, on ne la fait pas disparaître sous ses pieds.
    // ⚓ Et les ÉPAVES, type retiré (v0.999) : une carte sauvegardée avant en porte encore.
    pois: withMines.filter(
      (p) =>
        p.id === protectedPoiId ||
        (p.type !== 'wreck' &&
          // 🐫 Un convoi reste jusqu'à ce que `warlordConvoys` tranche son arrivée : retiré ici
          // à l'échéance, on ne saurait plus s'il a été intercepté ou s'il a livré.
          (p.expiresAt > now || !!p.convoy) &&
          // 🏯 Les citadelles sont posées LOIN, hors du disque révélé : c'est voulu.
          // 🏝️ La forteresse portuaire est sur la CÔTE, parfois au-delà : idem.
          // ⚔️ Une armée en marche peut traverser une baie : elle garde le disque.
          ((ashore && p.type !== 'warband' ? ashore(p.x, p.y) : withinLand(p, reach)) ||
            (!!p.control && RAZE_KINDS.has(p.control.kind))) &&
          fitsIsland(p, map.archipel)),
    ),
  };
  // 🏝️ En mode archipel, plus aucun lieu ne garde un niveau de trajet : une carte qui
  // bascule dans le mode voit ses lieux d'avant suivre la règle de l'île au premier tick.
  if (map.archipel)
    next.pois = next.pois.map((p) =>
      p.travelLevel === ARCHIPEL_TRAVEL_LEVEL ? p : { ...p, travelLevel: ARCHIPEL_TRAVEL_LEVEL },
    );
  // ⚠️ LES QUOTAS SE COMPTENT SÉPARÉMENT (`isQuotaPoi`) : une faille ou une mine qui
  // entrerait dans les 20 volerait une place à une mine d'or, un camp ou une récolte — dont
  // l'économie est MESURÉE. Les failles S'AJOUTENT à la carte.
  const quota = () => next.pois.filter(isQuotaPoi).length;
  const rifts = () => next.pois.filter(isRiftPoi).length;
  // Rattrapage : après une longue absence, l'heure de spawn a pu être dépassée
  // PLUSIEURS fois → on fait apparaître autant de POI que d'intervalles écoulés
  // (jusqu'au cap), sinon la carte restait à 1 spawn/ouverture et se vidait.
  // ⛵ Une île QUITTÉE vers la suivante (`vacateIsland`) ne fait plus rien apparaître : ni
  // lieux, ni failles. Seuls ses lieux fixes y restent.
  if (map.archipel?.vacatedAt !== undefined) return next;
  let guard = 0;
  while (now >= next.nextSpawnAt && quota() < cap.pois && guard++ < cap.pois) {
    spawnOne(next, now, playerLevel, reach, cap.econ, cap.extra);
    const rng = mulberry32((next.seed + next.spawnCount * 40503) >>> 0);
    next.nextSpawnAt = next.nextSpawnAt + EXPE.spawnMinMs + Math.floor(rng() * EXPE.spawnJitterMs);
  }
  // PLANCHER : la carte ne descend jamais sous `poiFloor` activités → on complète
  // immédiatement (les activités de base sont toujours dispo ; la rareté/churn ne
  // joue qu'entre le plancher et le cap).
  while (quota() < cap.pois) spawnOne(next, now, playerLevel, reach, cap.econ, cap.extra);
  if (next.nextSpawnAt <= now) next.nextSpawnAt = now + EXPE.spawnMinMs;

  // 🕳️ FAILLES : même mécanique, quota et horloge PROPRES. ⚠️ Le plancher garantit qu'il y
  // a toujours de quoi aller refermer quelque chose — une carte sans faille, et le joueur
  // n'a plus d'accès au mana ni de siège à venir.
  let rGuard = 0;
  while (now >= (next.nextRiftAt ?? now) && rifts() < cap.rifts && rGuard++ < cap.rifts) {
    spawnRift(next, now, playerLevel, reach);
    const rng = mulberry32(((next.seed ^ 0x1b873593) + (next.riftCount ?? 0) * 40503) >>> 0 || 1);
    next.nextRiftAt =
      (next.nextRiftAt ?? now) + EXPE.riftSpawnMinMs + Math.floor(rng() * EXPE.riftSpawnJitterMs);
  }
  while (rifts() < EXPE.riftFloor) spawnRift(next, now, playerLevel, reach);
  if ((next.nextRiftAt ?? now) <= now) next.nextRiftAt = now + EXPE.riftSpawnMinMs;
  // 🐫 HARCÈLEMENT DES CONVOIS — dérivé EN DERNIER, une fois la carte stable (débordements
  // retirés, embuscades posées ou expirées, spawns et plancher posés). Seules les
  // EMBUSCADES comptent depuis la v0.1009 : une faille ouverte ne harcèle plus rien.
  // ⚠️ On n'écrit le drapeau QUE s'il change quelque chose : `advanceWorld` est comparé au
  // précédent par l'appelant (`JSON.stringify`) pour décider s'il persiste. Poser un
  // `riftPeril: false` sur chaque POI ferait différer l'objet à chaque tick et écrirait la
  // carte en base toutes les secondes.
  // ⚔️ LA MARCHE — recalculée à chaque tick, comme l'irradiation, et pour la même raison :
  // c'est un ÉTAT DÉRIVÉ du temps. Elle avance en ligne droite de `from` vers la ville sur
  // toute sa durée de vie ; `distNorm` suit, donc l'intercepter tard coûte un trajet plus
  // court — mais il reste moins de temps pour le faire.
  next.pois = next.pois.map((p) => {
    if (p.type !== 'warband' || !p.from) return p;
    const at = warbandAt(p, Math.floor(now / EXPE.warbandStepMs) * EXPE.warbandStepMs);
    return at.x === p.x && at.y === p.y ? p : at;
  });
  const irr = irradiatedPoiIds(next.pois, next.ambushes, now);
  next.pois = next.pois.map((p) => {
    const on = irr.has(p.id);
    if (on === !!p.riftPeril) return p;
    if (!on) {
      // ⚠️ On RETIRE la clé au lieu de la mettre à `false` : elle est sérialisée en JSONB,
      // et un `riftPeril: false` sur chaque POI gonflerait la carte sans rien dire de plus.
      const rest = { ...p };
      delete rest.riftPeril;
      return rest;
    }
    return { ...p, riftPeril: true };
  });
  return next;
}

/** Position interpolée du héros + compteurs, selon la phase (aller/retour). */
/** Ce qu'il faut pour situer un voyageur sur la carte : une destination et trois
 *  horodatages. ⚠️ Volontairement STRUCTUREL, et non `ActiveExpedition` : un convoi
 *  (`Caravan`) fait exactement le même aller-retour, et deux copies de cette
 *  interpolation divergeraient à la première retouche. */
export interface Voyage {
  poi: Poi;
  sentAt: number;
  midAt: number;
  returnAt: number;
  /** 🔍 Temps passé SUR PLACE avant le rapport (`midAt`) : la fouille des ruines d'un héros
   *  tombé. L'équipe arrive à `midAt − dwellMs`, fouille, puis le rapport tombe. */
  dwellMs?: number;
  /** 🏰 D'où part le voyage, et où il revient : un point fixe (sortie, transfert). Absent =
   *  la ville. */
  origin?: { x: number; y: number };
  /** 🔙 Demi-tour (`ExpeditionOutcome.turnBack`) : le voyage s'arrête à cette part du chemin
   *  aller au lieu d'atteindre le lieu. Absent = trajet complet. */
  turnBack?: number;
}

/** 🔙 Le point où l'équipe fait demi-tour : sur le chemin aller, à `turnBack` du départ. */
export function voyageTarget(exp: Voyage): { x: number; y: number } {
  const o = exp.origin ?? EXPE.town;
  const f = exp.turnBack;
  if (f === undefined) return exp.poi;
  return { x: o.x + (exp.poi.x - o.x) * f, y: o.y + (exp.poi.y - o.y) * f };
}

/** 🗺️ Le bout du TRACÉ d'un voyage : le lieu, tant que le demi-tour n'a pas eu lieu.
 *  ⚠️ Une embuscade perdue à l'aller est tirée AU DÉPART (`turnBack`) : dessiner le tracé
 *  jusqu'au point de demi-tour avant qu'elle arrive trahirait l'issue (signalé : « ni le
 *  tracé »). Le point de demi-tour ne se montre qu'une fois atteint (`midAt`). */
export function voyageDrawnEnd(exp: Voyage, now: number): { x: number; y: number } {
  return exp.turnBack !== undefined && now >= exp.midAt ? voyageTarget(exp) : exp.poi;
}

/**
 * 🔙 LE VOYAGE TEL QUE LE JOUEUR LE VOIT (signalé : « sur l'attaque de la mine par les
 * champions, un temps de trajet restant pas cohérent avec la distance »). Une embuscade perdue
 * à l'aller est tirée AU DÉPART : le voyage stocké s'arrête déjà à `turnBack` du chemin
 * (`midAt` = l'embuscade). Le montrer tel quel annonçait un aller 3 fois trop court pour la
 * distance ET trahissait l'issue — le tracé la cachait déjà (`voyageDrawnEnd`), pas le
 * compteur ni le marqueur. Tant que `midAt` n'est pas passé, on montre le voyage COMPLET
 * (même règle que `recallWindow`) ; à `midAt` le marqueur est pile au point de demi-tour,
 * donc il ne saute pas, et c'est le temps restant qui fond d'un coup : l'issue se révèle.
 * ⚠️ Seulement AVANT `midAt` : un rappel volontaire pose `midAt = now`, il n'est jamais gommé.
 */
export function shownVoyage<
  V extends {
    sentAt?: number;
    midAt: number;
    returnAt: number;
    turnBack?: number;
    dwellMs?: number;
  },
>(v: V, now: number): V {
  const tb = v.turnBack;
  if (tb === undefined || tb <= 0 || v.sentAt === undefined || now >= v.midAt) return v;
  const s = v.sentAt;
  const dwell = Math.max(0, v.dwellMs ?? 0);
  const out = {
    ...v,
    midAt: s + (v.midAt - dwell - s) / tb + dwell,
    returnAt: s + (v.returnAt - dwell - s) / tb + dwell,
  };
  delete out.turnBack;
  return out;
}

/** ↩ L'heure du RETOUR EN VILLE d'un voyage, TELLE QU'AFFICHÉE (`shownVoyage`) : c'est elle qui
 *  range les tuiles sous l'ordre « ↩ Retour ». ⚠️ Jamais le `returnAt` stocké : un demi-tour
 *  forcé (embuscade perdue à l'aller, tirée au départ) l'a déjà raccourci — trier dessus
 *  plaçait en tête une tuile qui annonce encore l'aller ET le retour complets (signalé :
 *  « 13 min d'aller et 18 de retour, devant une tuile à 13 min du retour »), et trahissait
 *  l'issue avant l'embuscade. */
export function shownReturnAt(voyage: Voyage, now: number): number {
  return shownVoyage(voyage, now).returnAt;
}

/** ⏱️ L'heure de la PROCHAINE ÉTAPE d'un voyage (demandé : « ordonne les tuiles par délai de
 *  la prochaine étape ») : son départ s'il attend, sa résolution sur place (`midAt`) à
 *  l'aller, puis son retour. Un demi-tour forcé à venir ne se voit pas (`shownVoyage`). */
export function nextStepAt(voyage: Voyage, now: number): number {
  const v = shownVoyage(voyage, now);
  if (now < v.sentAt) return v.sentAt;
  return now < v.midAt ? v.midAt : v.returnAt;
}

/** 🐺 Le duel d'une tanière (cf. `PartyResult.den`). */
export interface DenBattle {
  name: string;
  emoji: string;
  /** PV du groupe fondu au premier coup, et de la bête. */
  maxPv: number;
  beastPv: number;
  steps: RiftBossStep[];
}

/** 🔍 Combien de temps on fouille les ruines d'un héros tombé (2026-09-27, demandé : « on y
 *  reste un certain temps »). Une heure : assez pour qu'on la sente sur la tuile de voyage,
 *  pas assez pour immobiliser l'équipe une demi-journée. */
export const FALLEN_DWELL_MS = 60 * 60_000;
/** Temps passé sur place selon le lieu (0 partout ailleurs). */
export function dwellMsFor(poi: Pick<Poi, 'type'>, champions: number): number {
  if (poi.type === 'vein') return veinDwellMs(champions);
  return poi.type === 'fallen' ? FALLEN_DWELL_MS : 0;
}

/** 💎 L'extraction d'un filon pour 1 champion ; à plusieurs, elle se PARTAGE. */
const VEIN_DWELL_MS = 6 * 3600_000;
/** 💎 Le filon ne garde que 3 champions à la fois (décision de l'utilisateur). */
export const VEIN_MAX_CHAMPIONS = 3;
/** 💎 Combien de temps l'équipe reste à extraire : 6 h seul, 3 h à deux, 2 h à trois. La
 *  réserve est la même (`harvestYield`) : plus ils sont nombreux, plus ils vont vite, donc
 *  plus tôt ils rentrent faire autre chose. */
export function veinDwellMs(champions: number): number {
  const n = Math.min(VEIN_MAX_CHAMPIONS, Math.max(1, Math.floor(champions)));
  return Math.round(VEIN_DWELL_MS / n);
}

/** Avancement d’un voyage sur SA DURÉE TOTALE (aller + retour), et l’endroit où tombe
 *  l’objectif. ⚠️ Distinct de `travelPosition().frac`, qui n’avance que DANS la phase
 *  courante et repart donc à zéro au demi-tour : une barre pilotée par lui reculerait
 *  en plein milieu du trajet, ce qui se lit comme un bug. */
/**
 * 💀 LE LIEU EST-IL TERRASSÉ ? (demandé : « griser les lieux et armées ennemies terrassés ;
 * on les efface une fois ceux qui l'ont terrassé revenus à leur base »). Vrai dès que le
 * groupe a ATTEINT le lieu (`midAt`, le rapport est tombé) et l'a emporté. ⚠️ Un demi-tour
 * (`turnBack`, porté par le voyage ou par l'issue) n'a jamais atteint le lieu : rien n'y est
 * terrassé. L'effacement n'a rien à faire ici : le lieu cesse d'être dessiné quand le voyage
 * se termine (`returnAt`).
 */
export function voyageVanquished(
  v: {
    midAt: number;
    turnBack?: number;
    outcome: Pick<ExpeditionOutcome, 'win' | 'turnBack' | 'party'>;
  },
  now: number,
): boolean {
  if (v.turnBack !== undefined || v.outcome.turnBack !== undefined) return false;
  return now >= v.midAt && placeTaken(v.outcome);
}

/**
 * ⛏️ LE LIEU A-T-IL ÉTÉ PRIS ? (signalé : « la mine a été abattue, pourquoi sur la carte ce
 * n'est pas le cas ? »). Une récolte gardée n'est « gagnée » (`win`) que si les gardes
 * tombent ET qu'aucune embuscade n'est perdue — la règle de l'XP. Mais une embuscade perdue
 * au RETOUR (`roadLost` sans demi-tour) frappe APRÈS la prise : le lieu est bien tombé, seule
 * une part de la cargaison est perdue. Il quitte donc la carte, et la mission ne se marque
 * pas « à refaire ». Un demi-tour (`turnedBack`), lui, n'a jamais atteint le lieu.
 */
export function placeTaken(o: Pick<ExpeditionOutcome, 'win' | 'turnBack' | 'party'>): boolean {
  if (o.win) return true;
  const p = o.party;
  return !!p?.roadLost && !p.turnedBack && o.turnBack === undefined;
}

/** Pourquoi un voyage a raté sa mission : battu sur place, ou forcé au demi-tour en route. */
export type VoyageFailure = 'lost' | 'turned';

/**
 * ✖ LE VOYAGE A-T-IL RATÉ SA MISSION ? (demandé : « voir d'un coup d'œil les expéditions
 * qu'il va falloir refaire »). ⚠️ Seulement une fois le rapport tombé (`midAt`) : l'issue
 * est tirée au départ, la montrer avant trahirait le combat. Ne comptent PAS comme un
 * échec : un demi-tour décidé par le joueur (`recalled`, rien n'a été tenté) et une
 * arrivée trop tard (`late`, le lieu était déjà pris par une autre équipe — rien à refaire).
 */
export function voyageFailure(
  v: {
    midAt: number;
    recalled?: true;
    outcome: Pick<ExpeditionOutcome, 'win' | 'turnBack' | 'party'>;
  },
  now: number,
): VoyageFailure | null {
  if (v.recalled || now < v.midAt) return null;
  if (placeTaken(v.outcome) || v.outcome.party?.late) return null;
  return v.outcome.turnBack !== undefined ? 'turned' : 'lost';
}

/**
 * 🗺️ LE LIEU N'EST EFFACÉ QUE S'IL A ÉTÉ TERRASSÉ (demandé : « on ne fait disparaître le lieu
 * ou l'armée que s'il a été abattu, sinon il reste sur la carte normalement »). Un lieu visé
 * quitte la carte au DÉPART (`targetTaken`) ; à la fin d'un voyage qui ne l'a pas emporté
 * (défaite, demi-tour forcé sur la route), il y revient tel quel. Rend la MÊME carte quand
 * rien ne change.
 * ⚠️ IL REVIENT DÈS QUE SON SORT EST CONNU (`midAt`, le rapport tombe), PAS au retour de
 * l'équipe en ville (demandé : « un lieu non abattu est réattaquable avant que l'armée
 * revienne, si on en a envie »). Avant, il ne revenait qu'à `returnAt` : pendant tout le
 * trajet retour, impossible d'y renvoyer une autre équipe.
 * ⚠️ `voyages` = TOUS les voyages connus (en cours ET juste terminés). Un lieu ne revient pas
 * tant qu'un voyage qui le vise n'a pas encore tranché (attaque combinée, ou nouvel assaut
 * lancé sur le lieu revenu : il repart de la carte, `targetTaken`), ni si l'un d'eux l'a
 * terrassé — sans ce second garde, l'ancienne équipe encore sur le chemin du retour le
 * ferait réapparaître derrière la victoire de la nouvelle.
 * ⚠️ Ni une armée en campagne (jamais retirée), ni un point fixe (marqué, pas retiré), ni
 * l'arène (on ne l'abat pas : on y tient des vagues, elle se consomme). Un lieu expiré
 * entre-temps ne revient pas — même règle que le rappel (`targetBack`).
 */
type RestoreVoyage = {
  poi: Poi;
  midAt: number;
  returnAt: number;
  turnBack?: number;
  outcome: Pick<ExpeditionOutcome, 'win' | 'turnBack' | 'party'>;
};

/**
 * ⚔️🕳️ Une incursion RATÉE entame la faille (v1.65.9) : à l'arrivée du rapport, la faille
 * prend le compte de ses morts et la part de mana déjà versée. ⚠️ Toujours le MAXIMUM, jamais
 * une addition : la fonction est rejouée à chaque tick tant que le groupe n'est pas rentré,
 * et deux groupes partis ensemble ont été calculés sur le même état de départ.
 */
export function markRiftWounds(
  map: ExpeditionMap,
  voyages: readonly RestoreVoyage[],
  now: number,
): ExpeditionMap {
  let pois = map.pois;
  for (const v of voyages) {
    const r = v.outcome.party?.rift;
    if (!r || r.slainTotal === undefined || now < v.midAt || v.outcome.win) continue;
    if (v.turnBack !== undefined || v.outcome.turnBack !== undefined) continue;
    const i = pois.findIndex((p) => p.id === v.poi.id && isRiftPoi(p));
    if (i < 0) continue;
    const p = pois[i]!;
    const slain = Math.max(p.riftSlain ?? 0, r.slainTotal);
    const paid = Math.max(p.riftPaid ?? 0, r.paid ?? 0);
    if (slain === (p.riftSlain ?? 0) && paid === (p.riftPaid ?? 0)) continue;
    if (pois === map.pois) pois = [...pois];
    pois[i] = { ...p, riftSlain: slain, riftPaid: paid };
  }
  return pois === map.pois ? map : { ...map, pois };
}
/** Un lieu que `targetTaken` retire de la carte au départ (donc qu'on peut lui rendre). */
function leavesMapOnDeparture(p: Poi): boolean {
  return !(isFieldArmyPoi(p) || p.type === 'control' || p.type === 'arena');
}
/**
 * ⚔️ ATTAQUER UN LIEU PLUSIEURS FOIS EN MÊME TEMPS (demandé : « je dois pouvoir attaquer un
 * lieu ou une armée plusieurs fois en même temps si les attaques précédentes n'ont pas réussi
 * à la battre »). Un lieu GARDÉ (camp, repaire, tanière, faille, bande, récolte gardée) ne
 * quitte plus la carte au départ : il reste attaquable tant qu'aucune équipe ne l'a terrassé.
 * Il ne disparaît qu'au rapport d'une VICTOIRE (`restoreUnvanquished`). Un lieu sans gardes
 * (récolte libre, filon, ruines d'un héros tombé) quitte la carte au départ comme avant :
 * deux équipes y récolteraient deux fois la même chose.
 */
export function staysUnderAttack(p: Poi): boolean {
  if (!leavesMapOnDeparture(p)) return false;
  return !!(campSpecOf(p) || harvestGuardOf(p) || isRiftPoi(p) || isWarbandPoi(p));
}

/**
 * 🔴 LES LIEUX EN TRAIN D'ÊTRE ATTAQUÉS (demandé : « un point rouge sous les lieux qui sont en
 * train d'être attaqués »). Un lieu l'est tant qu'une de nos troupes MARCHE dessus et n'a pas
 * encore livré bataille : le voyage du héros ou d'une équipe avant son arrivée (`midAt`), sans
 * demi-tour ni rapport, une attaque combinée avant son arrivée commune, ou un point fixe marqué
 * en assaut. Ne rend que les lieux présents sur la carte, en chaîne triée (« id|id ») pour que
 * la carte ne se redessine que si la liste change.
 */
export function underAttackKey(
  pois: readonly Pick<Poi, 'id' | 'control'>[],
  voyages: readonly {
    poi: Pick<Poi, 'id'>;
    midAt: number;
    reported?: boolean;
    turnBack?: number;
  }[],
  attacks: readonly { poi: Pick<Poi, 'id'>; arriveAt: number }[],
  now: number,
): string {
  const ids = new Set<string>();
  for (const v of voyages)
    if (now < v.midAt && !v.reported && v.turnBack === undefined) ids.add(v.poi.id);
  for (const a of attacks) if (now < a.arriveAt) ids.add(a.poi.id);
  return pois
    .filter((p) => ids.has(p.id) || !!p.control?.assault)
    .map((p) => p.id)
    .sort()
    .join('|');
}

/** Un voyage vers un lieu, tel que `supersedeLate` le lit. */
type LateVoyage = {
  poi: Pick<Poi, 'id' | 'type' | 'expiresAt'>;
  midAt: number;
  reported?: boolean;
  turnBack?: number;
  outcome: ExpeditionOutcome;
};
/** ⚔️ L'issue d'une équipe ARRIVÉE TROP TARD : le lieu était déjà tombé. Aucun combat, aucun
 *  butin, aucune XP, aucun blessé — elle rentre simplement. */
export function lateOutcome(
  o: ExpeditionOutcome,
  text = 'Arrivés trop tard : une autre équipe avait déjà terrassé le lieu.',
): ExpeditionOutcome {
  return {
    win: false,
    gold: 0,
    energy: 0,
    summonStones: 0,
    mana: 0,
    item: null,
    key: 0,
    reconBonus: 0,
    returnMult: o.returnMult,
    text,
    ...(o.party
      ? {
          party: {
            hero: o.party.hero,
            faction: o.party.faction,
            escort: o.party.escort,
            ...(o.party.from ? { from: o.party.from } : {}),
            win: false,
            foes: 0,
            slain: 0,
            kills: {},
            heroKills: 0,
            xp: {},
            hurt: [],
            journal: [text],
            late: true as const,
          },
        }
      : {}),
  };
}
/**
 * ⚔️ Les voyages ARRIVÉS APRÈS la chute de leur cible : leur issue, tirée au départ, supposait
 * le lieu debout — elle est remplacée par `lateOutcome`. Un voyage est en retard si un AUTRE
 * voyage vers le même lieu l'a terrassé en arrivant STRICTEMENT avant lui (les groupes d'une
 * attaque combinée arrivent ensemble : ils ne se supplantent pas). Seuls les voyages arrivés
 * (`now >= midAt`) et pas encore rapportés sont touchés. Rend la MÊME liste si rien ne change.
 */
export function supersedeLate<V extends LateVoyage>(voyages: readonly V[], now: number): V[] {
  let changed = false;
  const out = voyages.map((v) => {
    if (v.reported || now < v.midAt || v.outcome.party?.late) return v;
    if (v.turnBack !== undefined || v.outcome.turnBack !== undefined) return v;
    // ⚔️⏱️ Une ARMÉE EN MARCHE déjà arrivée à sa cible quand l'équipe la rejoint (2026-10-06,
    // décision de l'utilisateur : on peut partir trop tard, après confirmation, en comptant sur
    // un boost ⚡ en route) : rien à intercepter, l'équipe rentre sans combattre.
    if (v.poi.type === 'warband' && v.midAt >= v.poi.expiresAt) {
      changed = true;
      return {
        ...v,
        outcome: lateOutcome(v.outcome, 'Arrivés trop tard : l’armée avait déjà frappé sa cible.'),
      };
    }
    const beaten = voyages.some(
      (u) => u !== v && u.poi.id === v.poi.id && u.midAt < v.midAt && voyageVanquished(u, now),
    );
    if (!beaten) return v;
    changed = true;
    return { ...v, outcome: lateOutcome(v.outcome) };
  });
  return changed ? out : (voyages as V[]);
}

export function restoreUnvanquished(
  map: ExpeditionMap | null,
  voyages: readonly RestoreVoyage[],
  now: number,
): ExpeditionMap | null {
  if (!map) return map;
  map = markRiftWounds(map, voyages, now);
  // ⚔️ Un lieu resté sur la carte pendant l'assaut (`staysUnderAttack`) la quitte dès le
  // rapport d'une VICTOIRE.
  const fallen = new Set(
    voyages.filter((v) => staysUnderAttack(v.poi) && voyageVanquished(v, now)).map((v) => v.poi.id),
  );
  if (fallen.size && map.pois.some((p) => fallen.has(p.id)))
    map = { ...map, pois: map.pois.filter((p) => !fallen.has(p.id)) };
  const blocked = new Set(
    voyages.filter((v) => now < v.midAt || voyageVanquished(v, now)).map((v) => v.poi.id),
  );
  const back: Poi[] = [];
  for (const v of voyages) {
    const p = v.poi;
    // (Un voyage qui n'a pas encore tranché bloque déjà son propre lieu, via `blocked`.)
    // (Un lieu gardé, resté sur la carte, est écarté par le dédoublonnage ; retiré par une
    // version d'avant, il revient comme avant.)
    if (!leavesMapOnDeparture(p)) continue;
    if (blocked.has(p.id) || p.expiresAt <= now) continue;
    if (map.pois.some((q) => q.id === p.id) || back.some((q) => q.id === p.id)) continue;
    back.push(p);
  }
  return back.length ? { ...map, pois: [...map.pois, ...back] } : map;
}

/** 🗺️ La carte dessine-t-elle encore la CIBLE de ce voyage ? Oui tant que son sort n'est pas
 *  connu. Non dès qu'il est tranché : un lieu TERRASSÉ disparaît aussitôt (demandé, v1.124 :
 *  « on n'affiche pas les lieux détruits » — il était grisé et barré jusqu'au retour, la carte
 *  en était encombrée) ; un lieu non terrassé est revenu sur la carte (`restoreUnvanquished`)
 *  et serait dessiné deux fois. */
export function voyageTargetShown(v: RestoreVoyage, now: number): boolean {
  if (voyageVanquished(v, now)) return false;
  if (!leavesMapOnDeparture(v.poi)) return true;
  // ⚔️ Resté sur la carte pendant l'assaut : il se dessine lui-même, jamais à part.
  if (staysUnderAttack(v.poi)) return false;
  return now < v.midAt;
}

export function voyageProgress(voyage: Voyage, now: number): { overall: number; mid: number } {
  const v = shownVoyage(voyage, now);
  const total = Math.max(1, v.returnAt - v.sentAt);
  return {
    overall: clamp01((now - v.sentAt) / total),
    mid: clamp01((v.midAt - v.sentAt) / total),
  };
}

/** 🏠 Où un voyage RENTRE : son point de départ s'il est parti d'un lieu fixe (`origin` :
 *  sortie, transfert, héros posté), sinon la ville. SOURCE UNIQUE du retour, lue par la position
 *  (`travelPosition`) ET par le dessin du tracé restant et de ses chevrons — signalé (v1.106.4) :
 *  le héros parti de l'Ossuaire y rentrait bien, mais son tracé et ses flèches pointaient vers la
 *  ville, et il semblait « repartir vers la base ». */
export function voyageHome(v: { origin?: { x: number; y: number } }): { x: number; y: number } {
  return v.origin ?? EXPE.town;
}

/** Position d'un voyageur (héros OU convoi) à l'instant `now`. */
export function travelPosition(
  voyage: Voyage,
  now: number,
): {
  x: number;
  y: number;
  phase: 'outbound' | 'return' | 'done';
  frac: number; // avancement de la phase courante (0..1)
  remainToObjectiveMs: number;
  remainTotalMs: number;
  /** 🔍 Arrivé sur place, en train de fouiller (`Voyage.dwellMs`). */
  searching?: boolean;
  /** 🔍 Part de la fouille déjà faite (0..1), seulement pendant qu'elle dure. */
  searchFrac?: number;
} {
  // 🔙 Un demi-tour forcé encore à venir ne se voit pas (`shownVoyage`).
  const exp = shownVoyage(voyage, now);
  // 🏰 Un voyage parti d'un point fixe part de lui ET y revient (sortie, transfert).
  const town = voyageHome(exp);
  // 🔙 Un demi-tour s'arrête en chemin : on marche vers ce point, pas vers le lieu.
  const p = voyageTarget(exp);
  const remainTotalMs = Math.max(0, exp.returnAt - now);
  // 🔍 L'arrivée sur place précède le rapport de la durée de la fouille.
  const arriveAt = exp.midAt - Math.max(0, exp.dwellMs ?? 0);
  if (now < exp.midAt) {
    const frac = clamp01((now - exp.sentAt) / Math.max(1, arriveAt - exp.sentAt));
    return {
      x: town.x + (p.x - town.x) * frac,
      y: town.y + (p.y - town.y) * frac,
      phase: 'outbound',
      frac,
      remainToObjectiveMs: Math.max(0, exp.midAt - now),
      remainTotalMs,
      searching: now >= arriveAt,
      ...(now >= arriveAt
        ? { searchFrac: clamp01((now - arriveAt) / Math.max(1, exp.midAt - arriveAt)) }
        : {}),
    };
  }
  if (now < exp.returnAt) {
    const frac = clamp01((now - exp.midAt) / Math.max(1, exp.returnAt - exp.midAt));
    return {
      x: p.x + (town.x - p.x) * frac,
      y: p.y + (town.y - p.y) * frac,
      phase: 'return',
      frac,
      remainToObjectiveMs: 0,
      remainTotalMs,
    };
  }
  return { x: town.x, y: town.y, phase: 'done', frac: 1, remainToObjectiveMs: 0, remainTotalMs: 0 };
}

/**
 * 🔍 LES LIEUX EN COURS DE FOUILLE, pour la carte (demandé : « montrer qu'ils sont sur place en
 * train de chercher, et enlever le trajet aller »). Une entrée par LIEU : plusieurs voyages au
 * même endroit se cumulent (champions additionnés), la progression est celle du plus avancé.
 * Aucun chrono : le temps restant se lit sur la tuile du voyage.
 */
export interface SearchSite {
  poiId: string;
  x: number;
  y: number;
  /** Part de la fouille déjà faite (0..1). */
  frac: number;
  /** Combien cherchent sur place. */
  count: number;
  /** Les clés de tuile des voyages, pour la mise en avant du toucher. */
  keys: string[];
}
export function searchSites(
  list: {
    key: string;
    poi: { id: string; x: number; y: number };
    pos: { searching?: boolean; searchFrac?: number };
    count: number;
  }[],
): SearchSite[] {
  const by = new Map<string, SearchSite>();
  for (const v of list) {
    if (!v.pos.searching) continue;
    const frac = v.pos.searchFrac ?? 0;
    const cur = by.get(v.poi.id);
    if (cur) {
      cur.count += v.count;
      cur.frac = Math.max(cur.frac, frac);
      cur.keys.push(v.key);
    } else
      by.set(v.poi.id, {
        poiId: v.poi.id,
        x: v.poi.x,
        y: v.poi.y,
        frac,
        count: v.count,
        keys: [v.key],
      });
  }
  return [...by.values()];
}

/** Rayons DESSINÉS aux deux bouts d'un trajet sur la carte : la ville (terre battue,
 *  12,5, plus la moitié d'un marqueur) et un lieu (son disque, 4,8). */
export const MAP_RIM = { town: 14, poi: 5 } as const;

/**
 * 🗺️ Où DESSINER un voyageur : `travelPosition` interpole de CENTRE à CENTRE, or la ville
 * est dessinée par-dessus les marqueurs sur un rayon de 12,5. Sur un lieu proche (~30 unités),
 * un voyageur restait donc CACHÉ sous la ville près de la moitié du trajet, puis collé à son
 * enceinte (signalé : « il reste 30 min et il est toujours à la sortie de la base »). On
 * répartit le même avancement entre le BORD de la ville et le bord du lieu. Affichage seul :
 * les temps et le calcul du voyage ne bougent pas.
 */
export function mapTravelPoint(
  pos: { x: number; y: number },
  poi: { x: number; y: number },
  /** 🏰 Un voyage parti d'un point fixe (sortie, transfert) : il part du BORD de ce point. */
  origin?: { x: number; y: number },
): { x: number; y: number } {
  const town = origin ?? EXPE.town;
  const rimFrom = origin ? MAP_RIM.poi : MAP_RIM.town;
  const dx = poi.x - town.x;
  const dy = poi.y - town.y;
  const D = Math.hypot(dx, dy);
  const span = D - rimFrom - MAP_RIM.poi;
  if (span <= 0) return { x: pos.x, y: pos.y };
  const t = clamp01(Math.hypot(pos.x - town.x, pos.y - town.y) / D);
  const r = rimFrom + t * span;
  return { x: town.x + (dx / D) * r, y: town.y + (dy / D) * r };
}

/**
 * Ce qu'une tuile de voyage affiche. EN PREMIER (v1.78.0, demandé : « en premier, le délai de
 * la prochaine étape ») : le délai de la PROCHAINE ÉTAPE (`time`) — l'arrivée sur le lieu
 * (→), la fin de la fouille (🔍) ou le retour en ville (↩). C'est aussi l'heure qui RANGE les
 * tuiles (`nextStepAt`, même `midAt` puis `returnAt`) : le chiffre en tête dit pourquoi une
 * tuile passe devant une autre. Le temps TOTAL avant le retour en ville (`total`, demandé
 * avant : il décide de la disponibilité des champions) suit, tant qu'il diffère de l'étape.
 */
export function tripTimeLabel(
  pos: Pick<
    ReturnType<typeof travelPosition>,
    'phase' | 'remainToObjectiveMs' | 'remainTotalMs' | 'searching'
  >,
): { time: string; total: string | null; untilHome: string } {
  if (pos.phase === 'done') return { time: 'rentré', total: null, untilHome: 'rentré en ville' };
  const total = formatCountdown(pos.remainTotalMs);
  const home = `retour en ville dans ${total}`;
  // Sur le retour, la prochaine étape EST le retour : le temps vit dans le bandeau du bas
  // (demandé), sans chiffre en tête qui le répéterait.
  if (pos.phase === 'return') return { time: '', total, untilHome: home };
  const step = formatCountdown(pos.remainToObjectiveMs);
  // 🔍 Sur place, en train de fouiller : on le DIT, sinon l'équipe semble arrêtée.
  if (pos.searching)
    return { time: `🔍 ${step}`, total, untilHome: `fouille encore ${step} · ${home}` };
  return { time: `→ ${step}`, total, untilHome: `arrivée dans ${step} · ${home}` };
}

/**
 * 🚶↩️ L'ALLER et le RETOUR d'un voyage en cours, pour sa tuile (demandé : « voir les deux
 * durées sur les tuiles des expéditions en cours »). `go` = temps restant jusqu'au lieu (null
 * une fois arrivé), `back` = durée du retour.
 * 🏰 Un ASSAUT de point fixe a deux retours tant qu'il n'est pas arrivé : pris, seuls le héros
 * et les champions en trop rentrent, à leur pas (`returnLegs.won`, « — » si personne) ; raté,
 * tout le monde (`lost`). On montre LES DEUX : n'en montrer qu'un trahirait l'issue, déjà
 * tirée au départ. `detail` le dit en toutes lettres (panneau de l'équipe).
 */
export function tripLegs(
  voyage: Pick<ActiveExpedition, 'midAt' | 'returnAt' | 'returnLegs'> &
    Partial<Pick<ActiveExpedition, 'sentAt' | 'turnBack' | 'dwellMs'>>,
  now: number,
): {
  go: string | null;
  back: string;
  detail: string;
  phases: TripPhase[];
  steps: TripStep[];
} | null {
  const v = shownVoyage(voyage, now);
  if (now >= v.returnAt) return null;
  const phases = tripPhases(v, now);
  const steps = tripSteps(v, now, phases);
  if (now >= v.midAt) {
    const back = formatCountdown(v.returnAt - now);
    return { go: null, back, detail: `Sur le retour : encore ${back}`, phases, steps };
  }
  const go = formatCountdown(v.midAt - now);
  const legs = v.returnLegs;
  if (legs && legs.won < legs.lost) {
    const lost = formatDurationMin(legs.lost);
    const won = legs.won > 0 ? formatDurationMin(legs.won) : '—';
    return {
      go,
      back: `${won}/${lost}`,
      phases,
      steps,
      detail: `Arrivée dans ${go} · retour : ${
        legs.won > 0
          ? `${won} si le point est pris (le héros et les champions en trop)`
          : 'personne si le point est pris (tous restent en garnison)'
      }, ${lost} si l'assaut échoue (tout le monde)`,
    };
  }
  const back = formatDuration(v.returnAt - v.midAt);
  return { go, back, detail: `Arrivée dans ${go} · retour en ${back}`, phases, steps };
}

/** ⏳→🔍↩ Les ÉTAPES d'un voyage, une tuile chacune (demandé : « sépare dans plusieurs tuiles
 *  les temps d'attente, d'aller, d'exploitation sur le lieu s'il y en a et de retour ; seul le
 *  temps correspondant s'affiche dans la tuile »). */
export type TripPhaseId = 'wait' | 'go' | 'dwell' | 'back';
export interface TripPhase {
  leg: TripPhaseId;
  /** Ce que la tuile affiche : le temps d'ici la FIN de l'étape, étapes précédentes
   *  comprises. Le retour d'un assaut de point fixe garde ses deux temps « pris/raté ». */
  time: string;
  /** Fin de l'étape (ms) : l'heure où se range sa tuile. */
  endsAt: number;
  /** L'étape en cours (une seule) ; les suivantes sont à venir. */
  current: boolean;
  /** Avancement DANS l'étape (0..100), 0 pour une étape à venir. */
  pct: number;
  /** 🎴 L'icône de l'étape sur la tuile, quand ce n'est pas celle de son type (`STEP_ICON`) :
   *  un renfort marche 🛡️, pas ⚔️ (`oneWayLegs`). */
  icon?: string;
}

/** Les étapes restantes d'un voyage déjà ramené à ce qu'on montre (`shownVoyage`). Le lieu est
 *  atteint à `midAt − dwellMs`, la fouille finit à `midAt`. Une étape terminée disparaît. */
function tripPhases(
  v: Pick<ActiveExpedition, 'midAt' | 'returnAt' | 'returnLegs'> &
    Partial<Pick<ActiveExpedition, 'sentAt' | 'dwellMs'>>,
  now: number,
): TripPhase[] {
  const dwell = Math.max(0, v.dwellMs ?? 0);
  const arrive = v.midAt - dwell;
  const spans: { leg: TripPhaseId; start: number | undefined; end: number }[] = [];
  if (v.sentAt !== undefined && now < v.sentAt)
    spans.push({ leg: 'wait', start: undefined, end: v.sentAt });
  if (now < arrive) spans.push({ leg: 'go', start: v.sentAt, end: arrive });
  if (dwell > 0 && now < v.midAt) spans.push({ leg: 'dwell', start: arrive, end: v.midAt });
  spans.push({ leg: 'back', start: v.midAt, end: v.returnAt });
  const legs = v.returnLegs;
  return spans.map((sp, i) => {
    const current = i === 0;
    // ⏱️ Le temps jusqu'à la FIN de l'étape, compté depuis MAINTENANT (demandé : « prends en
    // compte les délais des étapes précédentes » — aller 10, fouille 10, retour 10
    // s'affichent 10, 20 et 30, pas 10, 10, 10). En secondes sous la minute.
    let time = formatCountdown(sp.end - now);
    // 🏰 Assaut de point fixe pas encore arrivé : deux retours possibles, sans trahir l'issue.
    if (sp.leg === 'back' && now < v.midAt && legs && legs.won < legs.lost) {
      const until = (min: number) => formatCountdown(v.midAt - now + min * 60_000);
      time = `${legs.won > 0 ? until(legs.won) : '—'}/${until(legs.lost)}`;
    }
    const span = sp.start !== undefined ? sp.end - sp.start : 0;
    const pct =
      current && sp.start !== undefined && span > 0
        ? Math.max(0, Math.min(100, ((now - sp.start) / span) * 100))
        : 0;
    return { leg: sp.leg, time, endsAt: sp.end, current, pct };
  });
}

/**
 * 🧭 TOUTES LES ÉTAPES D'UN VOYAGE, faites comprises, avec leur DURÉE (concept B, choisi le
 * 2026-10-09 : « une tuile par voyage, avec une frise ») — la frise montre l'histoire entière et
 * le curseur dit où on en est. Les étapes restantes reprennent le temps de `tripPhases` (d'ici
 * la FIN de l'étape, deux retours pour un assaut de point fixe) ; une étape faite n'en a pas.
 *
 * ⚠️ L'ATTENTE n'existe que tant qu'on n'est pas parti, et sa durée est le temps RESTANT : on ne
 * sait pas quand le départ a été programmé. Un aller dont le départ est inconnu (voyage d'avant
 * `sentAt`) ne compte que ce qu'il reste, et disparaît une fois fait.
 */
export interface TripStep {
  leg: TripPhaseId;
  /** Durée de l'étape (ms) : son poids sur la frise. */
  ms: number;
  /** Avancement DANS l'étape (0..100) : 100 faite, 0 à venir. */
  pct: number;
  /** L'étape en cours (une seule). */
  current: boolean;
  /** Temps d'ici la fin de l'étape (`TripPhase.time`) ; vide pour une étape faite. */
  time: string;
  /** 🎴 Son icône sur la frise (cf. `TripPhase.icon`). */
  icon?: string;
}
function tripSteps(
  v: Pick<ActiveExpedition, 'midAt' | 'returnAt'> &
    Partial<Pick<ActiveExpedition, 'sentAt' | 'dwellMs'>>,
  now: number,
  phases: readonly TripPhase[],
): TripStep[] {
  const dwell = Math.max(0, v.dwellMs ?? 0);
  const arrive = v.midAt - dwell;
  const spans: { leg: TripPhaseId; start: number; end: number }[] = [];
  if (v.sentAt !== undefined && now < v.sentAt)
    spans.push({ leg: 'wait', start: now, end: v.sentAt });
  if (v.sentAt !== undefined) spans.push({ leg: 'go', start: v.sentAt, end: arrive });
  else if (now < arrive) spans.push({ leg: 'go', start: now, end: arrive });
  if (dwell > 0) spans.push({ leg: 'dwell', start: arrive, end: v.midAt });
  spans.push({ leg: 'back', start: v.midAt, end: v.returnAt });
  const timeOf = new Map(phases.map((p) => [p.leg, p.time]));
  const cur = spans.findIndex((sp) => now < sp.end);
  return spans.map((sp, i) => {
    const ms = Math.max(0, sp.end - sp.start);
    const pct =
      now >= sp.end ? 100 : now <= sp.start || ms <= 0 ? 0 : ((now - sp.start) / ms) * 100;
    return {
      leg: sp.leg,
      ms,
      pct,
      current: i === cur,
      time: now < sp.end ? (timeOf.get(sp.leg) ?? '') : '',
    };
  });
}

/** Réglages des rencontres de TRAJET (aller / retour). */
export const TRAVEL = {
  // Probabilités PAR JAMBE de trajet. Calibrées pour qu'une rencontre reste une ÉPICE :
  // au premier réglage, 91 % des expéditions en portaient une et le butin moyen montait
  // à ×1,23 — autrement dit un bonus permanent de 23 % déguisé en aléa. Ici ~45 % des
  // voyages se passent sans rien, et la moyenne des gains retombe près de 1 : ce sont
  // les écarts qui font l'intérêt, pas un cadeau systématique.
  ambushChance: 0.14,
  cacheChance: 0.05, // trouvaille pacifique (pas de combat)
  merchantChance: 0.05, // marchand errant : troque ton or contre des vivres
  shortcutChance: 0.04, // passage découvert : retour raccourci, sans perte
  // ⛈️ Le CONTRETEMPS est RETIRÉ (décision de l'utilisateur) : tiré sur un seul trajet, il
  // coupait la cargaison ENTIÈRE en deux — la moitié d'une mine perdue sur un tirage à 5 %,
  // et un « retour anticipé » même quand l'orage tombait à l'aller. Sa part de probabilité
  // retombe dans « rien ne se passe ».
  winMult: 1.2, // butin renforcé si l'embuscade est repoussée
  loseMult: 0.7, // butin écorné si elle est subie
  cacheMult: 1.15,
  merchantGoldMult: 0.55, // il achète ton or…
  merchantResMult: 1.4, // …et paie en ressources (puits d'or supplémentaire)
  shortcutReturnMult: 0.7, // jambe RETOUR raccourcie
  // Route dangereuse (télégraphiée au départ) : deux fois plus d'embuscades, et une
  // récompense doublée quand on les repousse → le choix du POI redevient un arbitrage.
  perilAmbushMult: 2,
  perilRewardBonus: 0.5, // +50 % sur le gain d'une embuscade repoussée
  // Le rôdeur est calibré RELATIVEMENT au héros (même principe que le Labyrinthe), et
  // non en échelle absolue. Avec un `poiCombatant` (PV ~L³), l'embuscade était
  // ARITHMÉTIQUEMENT imbattable sans équipement — mesuré : 0 % de victoire nu, 100 %
  // équipé. Un héros peu équipé rentrait donc la cargaison écornée à TOUS les coups, et
  // deux fois depuis qu'il y a deux jambes de trajet. Une rencontre de route est un
  // ralentisseur, pas un mur : le vrai risque vit dans le POI lui-même.
  foePvTurns: 2.4, // PV du rôdeur ≈ 2,4 tours de dégâts du héros
  foeDmgPctPv: 0.07, // il mord ~7 % des PV max du héros par coup
} as const;

/** Assaillant de trajet, calibré sur le HÉROS : toujours un vrai obstacle, jamais un mur.
 *  Un build franchement bancal peut encore perdre — mais ce n'est plus mécanique. */
export function ambushCombatant(hero: Combatant, level: number): Combatant {
  const base = poiCombatant(Math.max(1, level - 1), 'camp');
  const perTurn = Math.max(1, hero.damage * (hero.strikes ?? 1));
  return {
    ...base,
    name: 'Rôdeur embusqué',
    pv: Math.max(1, Math.round(perTurn * TRAVEL.foePvTurns)),
    damage: Math.max(1, Math.round(hero.pv * TRAVEL.foeDmgPctPv)),
  };
}

export type TravelLeg = 'out' | 'back';
type TravelKind = 'ambush' | 'cache' | 'merchant' | 'shortcut';
export interface TravelEncounter {
  leg: TravelLeg;
  kind: TravelKind;
  won: boolean; // hors 'ambush' → toujours true
}

/** Rencontres sur la route, tirées au DÉPART comme le reste (déterministe, hors-ligne).
 *
 *  Une expédition sans aléa n'est qu'un distributeur : c'est ce qui rendait les POI de
 *  récolte plats. Ces rencontres redonnent de la variance ET la seule voie par laquelle
 *  une récolte peut lâcher un objet — sans toucher à la récompense de base.
 *
 *  Le multiplicateur s'applique à TOUT le butin (or comme ressources) : une jambe de
 *  trajet ratée écorne la cargaison, une embuscade repoussée l'enrichit. */
export function rollTravelEncounters(
  rng: () => number,
  hero: Combatant,
  poi: Poi,
  seed: number,
  playerLevel?: number,
  legs: TravelLeg[] = ['out', 'back'],
): {
  encounters: TravelEncounter[];
  goldMult: number;
  resMult: number;
  returnMult: number;
  drops: Omit<Item, 'id'>[];
  keys: number;
  text: string;
} {
  const encounters: TravelEncounter[] = [];
  const drops: Omit<Item, 'id'>[] = [];
  let goldMult = 1;
  let resMult = 1;
  let returnMult = 1;
  let keys = 0;
  let text = '';
  const LEG_FR: Record<TravelLeg, string> = { out: "à l'aller", back: 'au retour' };
  const peril = routePerilous(poi);
  const ambushP = TRAVEL.ambushChance * (peril ? TRAVEL.perilAmbushMult : 1);
  const both = (k: number) => {
    goldMult *= k;
    resMult *= k;
  };

  legs.forEach((leg, i) => {
    const roll = rng();
    if (roll < ambushP) {
      const won = simulateCombat(hero, ambushCombatant(hero, poi.level), {
        seed: seed + 31 + i * 17,
        goldOnWin: 0,
      }).win;
      encounters.push({ leg, kind: 'ambush', won });
      if (won) {
        both(TRAVEL.winMult + (peril ? TRAVEL.perilRewardBonus : 0));
        // Un assaillant vaincu = un tirage d'objet, comme un monstre de donjon. Au niveau
        // de l'embuscade (poi.level − 1) : la dépouille vaut ce que valait l'adversaire.
        const spoil = rollDrop(rng, {
          cleared: true,
          defeated: 1,
          level: Math.max(1, poiRewardLevel(poi) - 1),
          luck: 0.35,
          spread: 1,
          playerLevel,
          // 🔮 Affinité 1/3 : elle était MORTE ici (le paramètre n'était pas passé), donc
          // améliorer sa relique au même pouvoir y était trois fois moins probable
          // qu'ailleurs. Le pouvoir porté voyage avec le héros, on ne peut plus l'oublier.
          relicPower: hero.relic?.id,
        });
        text += ` ⚔️ Embuscade repoussée ${LEG_FR[leg]}`;
        if (spoil) {
          drops.push(spoil);
          text += ` (+ ${spoil.name} sur la dépouille)`;
        }
        text += ' !';
      } else {
        both(TRAVEL.loseMult);
        text += ` 🩸 Embuscade subie ${LEG_FR[leg]} — cargaison écornée.`;
      }
      return;
    }
    // Les autres rencontres se partagent la probabilité restante, en cascade.
    let acc = ambushP;
    if (roll < (acc += TRAVEL.cacheChance)) {
      // Trouvaille pacifique : pas de combat, juste une bonne surprise.
      encounters.push({ leg, kind: 'cache', won: true });
      both(TRAVEL.cacheMult);
      keys += labyKeyPriceAt(heroRewardLevel(poi, playerLevel));
      text += ` 🗝️ Cache oubliée repérée ${LEG_FR[leg]} — clé et vivres récupérés.`;
    } else if (roll < (acc += TRAVEL.merchantChance)) {
      // Marchand errant : convertit de l'or en ressources → puits d'or de plus.
      encounters.push({ leg, kind: 'merchant', won: true });
      goldMult *= TRAVEL.merchantGoldMult;
      resMult *= TRAVEL.merchantResMult;
      text += ` 🧺 Marchand errant croisé ${LEG_FR[leg]} — de l'or troqué contre des vivres.`;
    } else if (roll < acc + TRAVEL.shortcutChance) {
      // Passage découvert : pur gain de TEMPS, sans contrepartie.
      encounters.push({ leg, kind: 'shortcut', won: true });
      returnMult *= TRAVEL.shortcutReturnMult;
      text += ` 🧭 Passage découvert ${LEG_FR[leg]} — le retour sera plus court.`;
    }
  });

  return { encounters, goldMult, resMult, returnMult, drops, keys, text };
}

// ── Résolution (au DÉPART, seedée → révélée/créditée aux timestamps) ──
const FAIL_TEXT: Record<PoiType, string[]> = {
  lair: [
    'Le gardien était trop coriace. En battant en retraite, ton héros a détaché une clé rouillée d’un cadavre.',
    'Repli sous le feu. Dans la fuite, il a raflé un peu d’or et une babiole.',
    'Vaincu mais vivant : il ressort couvert de blessures… et de notes sur les défenses du repaire.',
  ],
  camp: [
    'Le camp était mieux gardé que prévu. Retraite en bon ordre, quelques piécettes récupérées.',
    'Embuscade évitée de justesse : bredouille côté butin, mais une faille repérée dans leur garde.',
  ],
  mine: [
    'Le filon s’est effondré avant l’extraction complète. Ton héros remonte les mains presque vides.',
  ],
  arena: ['La foule gronde : ton héros est tombé dès les premières vagues.'],
  // Récolte : pas de combat, donc jamais d'échec — entrées présentes pour l'exhaustivité.
  well: ['La source s’est tarie avant l’extraction.'],
  shrine: ['Le sanctuaire est resté muet.'],
  archive: ['Les galeries se sont effondrées avant la salle de lecture.'],
  wreck: ['L’épave s’est enfoncée avant qu’on ait pu la démonter.'],
  rift: [
    'Le gardien tient toujours la porte : la faille reste ouverte, et son armée viendra.',
    'Repli hors de la faille. Les monstres abattus ont rendu leur mana — la brèche, elle, se refermera d’elle-même en crachant.',
  ],
  mana_mine: ['Le mana résiduel s’était déjà dissipé.'],
  warband: [
    'La bande a tenu bon. Elle poursuit sa marche vers ta base — prépare l’enceinte.',
    'Repli forcé : ils sont trop nombreux. Le siège sera rude.',
  ],
  ruins: ['Les gardes des ruines ont tenu : les sceaux restent sous la pierre.'],
  fallen: ['Les ruines s’étaient déjà écroulées sur son paquetage.'],
  den: ['La bête a eu le dessus. Retraite, les griffes aux trousses.'],
  plunder: ['Les pillards ont tenu : ils filent avec le butin de la caravane.'],
  vein: ['Le filon s’était déjà refermé.'],
  control: ['La garnison ennemie a tenu : la mine reste à eux.'],
};
const WIN_TEXT: Record<PoiType, string[]> = {
  lair: [
    '🏆 Repaire nettoyé ! Le trésor du set est à toi.',
    '🏆 Le gardien tombe — la relique est récupérée.',
  ],
  camp: ['🏆 Camp dispersé ! Butin ramassé.', '🏆 Victoire nette au camp.'],
  mine: ['⛏️ Filon exploité — ressources chargées.', '⛏️ Extraction réussie.'],
  well: ['💧 Source canalisée — énergie siphonnée.', '💧 La source a rendu sa charge.'],
  shrine: [
    '🔮 Sanctuaire honoré — pierres d’invocation récupérées.',
    '🔮 Les runes ont cédé leurs pierres.',
  ],
  archive: [
    '📖 Archives fouillées — des clés oubliées dans un tiroir.',
    '📖 Les rayonnages ont livré leurs secrets… et leurs clés.',
  ],
  wreck: [
    '⚓ Épave démontée — le métal s’est bien revendu.',
    '⚓ La carcasse a rendu tout son métal, et un bon prix.',
  ],
  arena: ['🏟️ L’arène acclame ton champion !'],
  rift: [
    '🕳️ Faille refermée — le gardien est tombé, aucune armée n’en sortira.',
    '🕳️ La brèche se scelle derrière ton groupe.',
  ],
  mana_mine: [
    '💠 Mana résiduel récolté — ce que la faille a laissé en s’effondrant.',
    '💠 Les derniers éclats de mana sont embarqués.',
  ],
  warband: [
    '⚔️ Bande dispersée ! L’armée de la faille ne renforcera pas le prochain siège.',
    '⚔️ Interceptée et mise en déroute — ta base respirera.',
  ],
  ruins: ['🏛️ Ruines explorées — les sceaux sont à toi.', '🏛️ Sous l’autel effondré, des sceaux.'],
  fallen: [
    '🏚️ Le paquetage d’un héros oublié — des provisions encore bonnes.',
    '🏚️ Fouillé à la lueur d’une torche : de quoi repartir équipé.',
  ],
  den: ['🐺 La bête est tombée — une leçon que tes champions n’oublieront pas.'],
  plunder: [
    '🏴‍☠️ Les pillards dispersés — l’or de la caravane est à toi.',
    '🏴‍☠️ Caravane reprise : les coffres sont pleins.',
  ],
  vein: ['💎 Le filon est épuisé — les pierres de mana sont à toi.'],
  control: ['🏰 La mine est à toi — tes champions s’y installent.'],
};

/** Calcule l'issue d'une expédition (seedée). Le butin est crédité au RETOUR. */
/** Ce que RAPPORTE un POI de récolte, hors rencontres de trajet. `level` = son niveau de
 *  DIFFICULTÉ (`poiRewardLevel`), `guardSize` = la force de ses gardes (archives : 2ᵉ clé).
 *  ⚠️ La distance n'y entre plus (v0.1153) : le facteur de voyage est celui du trajet de
 *  référence (`rewardTravelFactor`).
 *
 *  ⚠️ SOURCE UNIQUE : le héros ET les caravanes lisent cette table. Une copie aurait
 *  divergé au premier réglage — c${A}est exactement le piège des libellés de POI et du
 *  test de ferraille, deux fois rencontré dans ce projet. */
export function harvestYield(
  type: PoiType,
  level: number,
  guardSize = 0,
): { energy: number; summonStones: number; keys: number; mana: number } {
  const L = Math.max(1, level);
  const tfH = resourceTravelFactor();
  let energy = 0;
  let summonStones = 0;
  let keys = 0;
  let mana = 0;
  if (type === 'well') {
    // Complément d'énergie, jamais un substitut au sport : borné à ~5 runs de donjon.
    energy = Math.min(HARVEST.wellEnergyMax, Math.round((8 + L * 2) * tfH));
  } else if (type === 'shrine') {
    // ×`shrineStonesK` sur le coût d’un boss (`1 + ⌊niv/5⌋`) : une visite du héros ≈ 4
    // tentatives, celle d’une équipe (`CARAVAN.stonesShare`) ≈ une.
    summonStones = Math.max(
      2,
      Math.round((1 + L / 5) * (0.8 + tfH * 0.25) * HARVEST.shrineStonesK),
    );
  } else if (type === 'mana_mine') {
    // 💠 Ce qu'une faille laisse en s'effondrant. ⚠️ La MAGNITUDE vit dans `rift.ts`
    // (`residualMineOf`), qui la calcule sur ce que la faille valait à maturité : une
    // seconde échelle ici finirait par contredire l'invariant « fermer paie nettement mieux
    // qu'ignorer ». Cette table ne porte donc que la part de TRAJET, comme pour les autres
    // récoltes — aller loin paie plus que proportionnellement.
    // ⚠️ TRAJET **AMORTI**, l'idiome du sanctuaire (`0.8 + tfH × 0.25`) et non `× tfH` :
    // le facteur brut monte jusqu'à ~14 au trajet plafond, et une mine cherchée très loin
    // rapportait alors PLUS que fermer la faille au niveau 5 (ratio mesuré 0,92 quand
    // l'invariant en exige 2,5). Aller loin paie toujours plus, mais dans une bande.
    mana = Math.max(
      1,
      Math.round((HARVEST.manaBase + L * HARVEST.manaPerLevel) * (0.8 + tfH * 0.25)),
    );
  } else if (type === 'vein') {
    // 💎 La RÉSERVE du filon, extraite en entier quelle que soit l'équipe : le nombre de
    // champions ne change que la DURÉE (`veinDwellMs`). Calée sur ~60 % d'une faille
    // refermée du même niveau (`vein.test`) : la faille reste la source de pointe.
    mana = Math.round(HARVEST.veinManaBase + L * HARVEST.veinManaPerLevel);
  } else if (type === 'archive') {
    // ARCHIVES → 🗝️ clés du Labyrinthe. Elles n'avaient aucune source dédiée (drops
    // rares + la Porte), et le Labyrinthe est la SEULE source de familiers : un robinet
    // modeste, télégraphié, qui récompense le trajet — deux clés si l'on va loin.
    // 🗝️ Comptées en RUNS du palier de ce niveau (`labyKeyPriceAt`) : un palier profond
    // coûte 3 ou 4 clés, une archive de haut niveau en rend autant (v1.8.19).
    keys = (1 + (guardSize >= HARVEST.archiveBigGuardAt ? 1 : 0)) * labyKeyPriceAt(L);
  }
  return { energy, summonStones, keys, mana };
}

export function resolveOutcome(
  hero: Combatant,
  poi: Poi,
  seed: number,
  playerLevel?: number, // cap anti-runaway : rang des drops plafonné à min(contenu, joueur)
  /** 🌗 Condition d'île à l'envoi (`harvestGold`) : multiplicateur de l'or de ce lieu. */
  conditionMult = 1,
): ExpeditionOutcome {
  const rng = mulberry32(seed >>> 0 || 1);
  const cost = goldCost(poi.type, poiRewardLevel(poi));

  // ── RÉCOLTE DE RESSOURCES (well / shrine / archive / mana_mine) : aucun combat, jamais
  // d'échec. Ces POI paient en devises VIVANTES — celles qui se DÉPENSENT encore quelque
  // part — et JAMAIS en butin, que la carte ne peut structurellement plus produire.
  // ⚠️ VIVANTES = ⚡ énergie, 🔮 pierres d'invocation, 🗝️ clés, 🪙 or, 💠 mana.
  // MORTES = ✨ poussière, 📜 parchemins, 💎 pierres, 🧩 fragments, 🖋️ encre : plus aucune
  // fonction ne les dépense. Les ARCHIVES payaient justement en 🧩 + 🖋️ — un POI entier
  // qui versait de la monnaie de singe, ce que la v0.658 prétendait avoir corrigé. Elles
  // rendent désormais des CLÉS, qui n'avaient aucune source dédiée. Un test l'interdit.
  if (HARVEST_TYPES.has(poi.type) && poi.type !== 'mine') {
    const { energy, summonStones, keys, mana } = harvestYield(
      poi.type,
      heroRewardLevel(poi, playerLevel),
      harvestGuardOf(poi)?.size ?? 0,
    );
    // Une récolte sans aléa n'est qu'un distributeur : les rencontres de trajet lui
    // rendent de la variance, et sont la SEULE voie par laquelle elle peut lâcher un objet.
    const tr = rollTravelEncounters(rng, hero, poi, seed, playerLevel);
    const k = tr.resMult;
    return {
      win: true,
      gold: Math.round(harvestGold(poi, playerLevel, conditionMult) * tr.goldMult), // symbolique : la paie est en ressources
      // Le plafond s'applique APRÈS le bonus de trajet : « complément, jamais
      // substitut au sport » est un invariant, pas une valeur de base qu'un bon
      // voyage pourrait dépasser.
      energy: Math.min(HARVEST.wellEnergyMax, Math.round(energy * k)),
      summonStones: Math.round(summonStones * k),
      mana: Math.round(mana * k),
      item: tr.drops[0] ?? null,
      items: tr.drops,
      key:
        keys +
        (rng() < HARVEST.keyChance ? labyKeyPriceAt(heroRewardLevel(poi, playerLevel)) : 0) +
        tr.keys,
      reconBonus: 0,
      returnMult: tr.returnMult,
      text: pick(rng, WIN_TEXT[poi.type]) + tr.text,
    };
  }

  // ── ARÈNE : gauntlet de survie par vagues (nuit) → RÉCOMPENSE GRASSE ∝ vagues. ──
  // Chère en or (puits) + trajet long, mais paie beaucoup en poussière/pierres/gear.
  if (poi.type === 'arena') {
    const tfA = rewardTravelFactor(poiRewardLevel(poi)); // la distance ne paie plus (v0.1153)
    const waves = simulateArena(hero, poi.level, seed + 17);
    const good = waves >= 6; // « belle performance » (pour le ton du rapport / notif)
    // Or : on rend une part du coût (sink net) mais la vraie paie est en ressources.
    const gold =
      Math.round(
        (poiRewardLevel(poi) * 12 + waves * poiRewardLevel(poi) * 7) * (1 + (tfA - 0.5) * 0.4),
      ) + Math.round(cost * 0.25);
    // Récompense par vague RELEVÉE (2026‑08‑18, ticket arène) : l'arène était strictement
    // dominée par un camp (moins de poussière pour un coût d'or 4× plus élevé). Tenir
    // longtemps devient une VRAIE grosse paie de ressources → justifie la dépense d'or.
    // Parchemins d'enchant : faucet SECONDAIRE et modeste (le donjon reste la source
    // principale) — ∝ vagues tenues, sans le multiplicateur de trajet (déjà encodé par
    // les vagues). NB : quantités ex-« pierres » (rares) volontairement réduites.
    // BUTIN : un TIRAGE PAR VAGUE TENUE (même principe qu'un donjon, qui tire une fois
    // par monstre vaincu). `cleared: false` → ~30 %/vague : tenir 10 vagues rapporte ~3
    // objets, 20 vagues ~6 — plus généreux que l'ancien palier de 5 vagues (1 objet/5),
    // sans inonder le sac. La luck monte avec les vagues → tenir longtemps paie en QUALITÉ
    // autant qu'en quantité. Plafond dur = garde-fou d'inventaire sur les très longues runs.
    const items: Omit<Item, 'id'>[] = [];
    for (let w = 0; w < waves && items.length < EXPE.arenaMaxItems; w++) {
      const d = rollDrop(rng, {
        cleared: false, // ≈ 30 % par vague
        defeated: 1,
        level: poi.level,
        luck: Math.min(0.95, 0.35 + w * 0.05),
        spread: 0,
        playerLevel,
        relicPower: hero.relic?.id, // 🔮 affinité 1/3 (cf. embuscade)
      });
      if (d) items.push(d);
    }
    const key = rng() < Math.min(0.4, waves * 0.03) ? 1 : 0;
    const text =
      waves === 0
        ? pick(rng, FAIL_TEXT.arena)
        : `🏟️ ${waves} vague${waves > 1 ? 's' : ''} tenue${waves > 1 ? 's' : ''} !${good ? ' La foule est en délire.' : ''}`;
    return {
      win: good,
      gold,
      mana: 0,
      energy: 0,
      // ⚠️ L'arène versait des fragments 🧩 et de l'encre 🖋️ — devises MORTES. C'était la
      // SEULE fuite réelle qui restait : produite ici, recopiée dans le message, affichée
      // au joueur, puis créditée par `expeClaim`. Elle paie désormais en pierres
      // d'invocation, qui se dépensent (les boss).
      summonStones: 3 + Math.floor(waves * 0.8) + Math.round(waves * 0.6),
      item: items[0] ?? null,
      items,
      key,
      reconBonus: 0,
      returnMult: 1,
      waves,
      text,
    };
  }

  // ⚠️ Un CAMP ou un REPAIRE ne passe plus par ici : il s'attaque en GROUPE (`resolveCamp`).
  // `expeSend` le refuse, et une expédition héros d'avant les
  // camps de faction porte son issue DÉJÀ tirée au départ (`startExpedition`) — rien ne la
  // rejoue. L'ancienne branche (gardien `poiCombatant`) n'avait plus aucun chemin : retirée.
  if (CAMP_TYPES.has(poi.type)) throw new Error('Un camp se résout par resolveCamp.');
  // ⚠️ GARDE INDISPENSABLE, et il manquait : sans lui une FAILLE tombait dans la branche
  // finale — celle de la MINE D'OR. Un joueur y envoyait son héros et récoltait de l'or et
  // de l'énergie, en silence et sans le moindre combat. Une faille se referme par une
  // INCURSION (`simulateIncursion`), et tant qu'elle n'est pas branchée `poiOffers` refuse
  // l'envoi — ce qui grise le lieu sur la carte (v0.738 : « le gris veut dire rien ne peut y
  // être envoyé »). Ce garde est la ceinture : aucun chemin ne peut la résoudre en silence.
  if (isRiftPoi(poi)) throw new Error('Une faille se referme par une incursion (rift.ts).');
  // Mine = récolte (pas de combat) ; les rencontres de trajet lui rendent de la variance.
  const base = mineOutcome(rng, poi, heroRewardLevel(poi, playerLevel), playerLevel, conditionMult);
  // Rencontres de trajet — MÊME helper que les récoltes (aller ET retour), pour ne pas
  // maintenir deux fois la même règle.
  const tr = rollTravelEncounters(rng, hero, poi, seed, playerLevel);
  const items = [...(base.items ?? []), ...tr.drops];
  return {
    ...base,
    gold: Math.round(base.gold * tr.goldMult),
    item: items[0] ?? null,
    items,
    key: base.key + tr.keys,
    returnMult: tr.returnMult,
    text: base.text + tr.text,
  };
}

/** MINE : récolte d'OR, sans combat (hors rencontres de trajet). ⚠️ Plus d'énergie
 *  (retirée à la demande de l'utilisateur) : la mine est la reine de l'or, l'énergie de la
 *  carte vient du PUITS 💧 — deux lieux ne font pas le même métier.
 *
 *  HAUL SCALÉ AU TEMPS DE TRAJET (aller-retour) : une expédition de plusieurs heures
 *  doit VALOIR le coup (avant : reward ∝ niveau seul → dérisoire vs un donjon actif).
 *  MINE = INVESTISSEMENT D'OR (+ temps réel) → doit rapporter nettement plus que le coût.
 *  Rendement = coût × (1,3 + `rewardTravelFactor(difficulté)`) : reine de l'or. ⚠️ Le coût se calcule
 *  sur la DIFFICULTÉ du lieu, et la distance ne paie plus (v0.1153). */
/**
 * 🪙 L'OR DE BASE D'UN LIEU DE RÉCOLTE — ⚠️ SOURCE UNIQUE, que le héros y aille ou non (v0.1161,
 * demandé : « héros ou non, l'or gagné est le même »). Avant, une mine payait sa formule pleine
 * au héros et 30 % de son coût à une équipe sans lui : ~90 fois moins pour le même lieu.
 * L'expédition du héros (`mineOutcome`, les autres récoltes) et le convoi d'une équipe
 * (`resolveCaravan`) l'appellent tous les deux ; seuls les aléas du VOYAGE diffèrent (rencontres
 * de trajet du héros ; embuscades, rôle 🐫 et bâts d'une équipe).
 * - MINE : son FILON — coût × (1,3 + facteur de voyage de sa difficulté) × `rewardGoldMult`,
 *   au niveau `heroRewardLevel` (le plancher de début de partie vaut pour tout le monde). Sa
 *   difficulté EST son rang et ses étoiles affichés : le filon suit donc le rang (v0.1166).
 * - AUTRES RÉCOLTES : aucun or (v0.1166). Leur or vient des BOURSES de leurs gardes bandits
 *   (`forceHaul`, camp.ts), comme n'importe quel ennemi.
 * `playerLevel` indéfini = pas de plancher de début de partie (harnais de calibrage).
 */
export function harvestGold(
  poi: Pick<Poi, 'id' | 'type' | 'level'>,
  playerLevel: number | undefined,
  /** 🌗 Le multiplicateur de la condition d'île EN COURS À L'ENVOI (`islandCondition`,
   *  `ConditionFx.goldOf(poi.type)`) : 1 = aucune condition. Optionnel pour ne rien changer aux
   *  appelants qui n'ont pas d'horloge (convoi de forteresse, modèle d'économie des tests). */
  conditionMult = 1,
): number {
  if (poi.type === 'mine' || poi.type === 'plunder') {
    const vein = mineVeinGold(heroRewardLevel(poi, playerLevel));
    return Math.round(vein * (poi.type === 'plunder' ? PLUNDER_GOLD_MULT : 1) * conditionMult);
  }
  return 0;
}

/** ⛏️ L'or du filon d'une mine de NIVEAU DE RÉCOMPENSE `L`, non arrondi — la formule de
 *  `harvestGold`, lue aussi par la mine d'un lieu fixe (`controlGoldPerHour`), qui n'a pas de
 *  gardes donc pas de « difficulté » à traduire. */
export function mineVeinGold(L: number): number {
  const l = Math.max(1, L);
  return goldCost('mine', l) * (1.3 + rewardTravelFactor(l)) * EXPE.rewardGoldMult;
}

/** 🏴‍☠️ Une caravane pillée rend autant d'or que PLUSIEURS mines de même rang : elle est rare
 *  (un tirage sur `SPAWN_TABLE.length`), fugace (5 h) et mieux gardée. */
export const PLUNDER_GOLD_MULT = 2;

function mineOutcome(
  rng: () => number,
  poi: Poi,
  L: number,
  playerLevel: number | undefined,
  conditionMult = 1,
): ExpeditionOutcome {
  // ⚠️ Trajet de RÉFÉRENCE de sa difficulté, pas le trajet réel (v0.1153).
  // MINE = reine de l'or — la règle vit dans `harvestGold`, partagée avec les équipes.
  const gold = harvestGold(poi, playerLevel, conditionMult);
  return {
    win: true,
    gold,
    mana: 0,
    energy: 0,
    summonStones: 0,
    item: null,
    items: [],
    key: 0,
    reconBonus: 0,
    returnMult: 1,
    text: pick(rng, WIN_TEXT[poi.type]),
  };
}

// ── Fond de carte : PARCHEMIN dessiné à l'encre (style « livre d'aventure ») ──
type MotifKind = 'mountain' | 'tree' | 'dune';
interface Motif {
  kind: MotifKind;
  d: string; // path prêt à rendre (encre)
  x: number; // pour l'ordre de rendu (peintre : du fond vers l'avant)
  y: number;
}
export interface Terrain {
  features: Motif[]; // reliefs dessinés (chaînes de montagnes, forêts, dunes)
  rivers: string[]; // rivières serpentant depuis les reliefs
  /** Décor de prairie (v0.749) : touffes d'herbe et taches plus sombres, sur la terre
   *  ferme uniquement. Même langage que le sol de la Base. */
  tufts: string[];
  patches: { cx: number; cy: number; rx: number; ry: number }[];
}

const f1 = (v: number) => v.toFixed(1);

// Un pic de montagne dessiné à l'encre (contour + versant hachuré).
function peakPath(x: number, y: number, s: number): string {
  const bx = x - 3.4 * s;
  const cx = x + 3.4 * s;
  const py = y - 3.6 * s;
  return `M ${f1(bx)} ${f1(y + 1.6 * s)} L ${f1(x)} ${f1(py)} L ${f1(cx)} ${f1(y + 1.6 * s)} M ${f1(x)} ${f1(py)} L ${f1(x - 1.1 * s)} ${f1(y - 0.3 * s)}`;
}
/** Un conifère : triangle + tronc. Partagé avec la Base (mêmes arbres partout). */
export function treePath(x: number, y: number, s: number): string {
  return `M ${f1(x)} ${f1(y - 3 * s)} L ${f1(x - 1.7 * s)} ${f1(y + 1 * s)} L ${f1(x + 1.7 * s)} ${f1(y + 1 * s)} Z M ${f1(x)} ${f1(y + 1 * s)} L ${f1(x)} ${f1(y + 2.2 * s)}`;
}
// Une dune (arc d'encre).
function dunePath(x: number, y: number, s: number): string {
  return `M ${f1(x - 4 * s)} ${f1(y)} Q ${f1(x)} ${f1(y - 2.2 * s)} ${f1(x + 4 * s)} ${f1(y)}`;
}

/** Le point est-il DANS la fenêtre dessinée (marge comprise) ? */
function inView(x: number, y: number, margin = 0): boolean {
  const lo = MAP_VIEW.min + margin;
  const hi = MAP_VIEW.min + MAP_VIEW.size - margin;
  return x >= lo && x <= hi && y >= lo && y <= hi;
}

/**
 * Une rivière serpentant depuis (x,y) (path lissé).
 *
 * ⚠️ PLUS DE CÔTE (v0.1047) : la carte n'est plus une île, la rivière s'arrête donc au BORD
 * de la fenêtre dessinée au lieu de se jeter à la mer.
 */
function riverPath(rng: () => number, x: number, y: number, dir: number, len: number): string {
  let px = x;
  let py = y;
  let d = `M ${f1(px)} ${f1(py)}`;
  const steps = 5 + Math.floor(len / 10);
  let a = dir;
  for (let i = 0; i < steps; i++) {
    a += (rng() - 0.5) * 1.1; // serpente
    const seg = len / steps;
    const mx = px + Math.cos(a) * seg * 0.5;
    const my = py + Math.sin(a) * seg * 0.5;
    const nx = px + Math.cos(a) * seg;
    const ny = py + Math.sin(a) * seg;
    if (!inView(nx, ny)) break;
    px = nx;
    py = ny;
    d += ` Q ${f1(mx)} ${f1(my)} ${f1(px)} ${f1(py)}`;
  }
  return d;
}

/** Un POI tient-il dans la carte RÉVÉLÉE ? Sert à PÉRIMER les lieux hors du disque (cartes
 *  sauvegardées avant les bornes actuelles). Petite tolérance pour ne pas balayer un POI
 *  légitime posé pile sur la limite. ⚠️ Le rayon ne fait que GRANDIR (un niveau de bâtiment
 *  ne redescend jamais) : un lieu déjà révélé n'est jamais retiré par ce filtre. */
function withinLand(p: { x: number; y: number }, reach: number): boolean {
  return Math.hypot(p.x - EXPE.town.x, p.y - EXPE.town.y) <= reach + 1;
}

/** Surface dessinée rapportée à l'ancienne île (rayon ~88) : sert à garder la MÊME densité
 *  de décor sur une carte plus grande. */
const DECOR_SCALE = (MAP_VIEW.size * MAP_VIEW.size) / (Math.PI * 88 * 88);

/**
 * Terrain de la carte (déterministe pour un `seed`) : prairie CONTINUE + reliefs + rivières.
 *
 * ⚠️ PLUS D'ÎLE (v0.1047, demandé par l'utilisateur) : le sol couvre toute la fenêtre, sans
 * mer ni littoral — c'est le BROUILLARD (écran) qui borne ce qu'on voit, et il recule avec
 * l'Avant-poste. Le monde entier est tiré une fois ; il ne change pas quand la carte grandit.
 */
export function expeditionTerrain(seed: number): Terrain {
  const rng = mulberry32(seed >>> 0 || 1);
  const C = EXPE.town.x; // centre de la carte = la ville
  const half = MAP_VIEW.size / 2;
  const features: Motif[] = [];
  const rivers: string[] = [];
  const push = (kind: MotifKind, x: number, y: number, s: number) => {
    if (!inView(x, y, 2)) return;
    const d =
      kind === 'mountain'
        ? peakPath(x, y, s)
        : kind === 'tree'
          ? treePath(x, y, s)
          : dunePath(x, y, s);
    features.push({ kind, d, x, y });
  };
  // Amas de relief (chaîne / forêt / désert) répartis sur toute la fenêtre, à la même
  // densité qu'autrefois sur l'île.
  const clusters = Math.round((8 + Math.floor(rng() * 4)) * DECOR_SCALE);
  const centers: [number, number][] = [];
  for (let c = 0; c < clusters; c++) {
    let cx = C;
    let cy = C;
    for (let tries = 0; tries < 24; tries++) {
      cx = C + (rng() * 2 - 1) * (half - 6);
      cy = C + (rng() * 2 - 1) * (half - 6);
      const loin = Math.hypot(cx - C, cy - C) > 20; // pas sur la ville
      if (loin && centers.every(([px, py]) => Math.hypot(px - cx, py - cy) > 24)) break;
    }
    centers.push([cx, cy]);
    const kind: MotifKind = (['mountain', 'tree', 'dune', 'mountain', 'tree'] as const)[
      Math.floor(rng() * 5)
    ]!;
    if (kind === 'mountain') {
      const dir = rng() * Math.PI;
      const n = 5 + Math.floor(rng() * 5);
      for (let i = 0; i < n; i++) {
        const t = (i - (n - 1) / 2) * (3.4 + rng());
        push(
          'mountain',
          cx + Math.cos(dir) * t + (rng() - 0.5) * 2.5,
          cy + Math.sin(dir) * t + (rng() - 0.5) * 2.5,
          0.9 + rng() * 0.8,
        );
      }
      // Une rivière descend souvent de la montagne.
      if (rng() < 0.7) rivers.push(riverPath(rng, cx, cy, rng() * Math.PI * 2, 30 + rng() * 30));
    } else if (kind === 'tree') {
      const n = 12 + Math.floor(rng() * 9);
      for (let i = 0; i < n; i++) {
        const a = rng() * Math.PI * 2;
        const rr = rng() * 12;
        push('tree', cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 0.8 + rng() * 0.6);
      }
    } else {
      const n = 4 + Math.floor(rng() * 4);
      for (let i = 0; i < n; i++)
        push('dune', cx + (rng() - 0.5) * 16, cy + (rng() - 0.5) * 12, 0.9 + rng() * 0.7);
    }
  }
  // Ordre peintre : du fond (haut) vers l'avant (bas).
  features.sort((a, b) => a.y - b.y);
  // Décor de prairie tiré d'un rng SÉPARÉ (il ne décale pas les tirages du relief).
  const dec = mulberry32((seed ^ 0x5bd1e995) >>> 0 || 7);
  const tufts: string[] = [];
  const patches: Terrain['patches'] = [];
  const nTufts = Math.round(70 * DECOR_SCALE);
  const nPatches = Math.round(12 * DECOR_SCALE);
  const rx = () => MAP_VIEW.min + dec() * MAP_VIEW.size;
  for (let i = 0; i < nTufts * 6 && tufts.length < nTufts; i++) {
    const x = rx();
    const y = rx();
    if (Math.hypot(x - C, y - C) < 14) continue; // pas sous la ville
    const h = 1.6 + dec() * 1.2;
    tufts.push(
      `M${f1(x)} ${f1(y)} l-0.9 -${f1(h * 0.8)} M${f1(x)} ${f1(y)} l0 -${f1(h)} M${f1(x)} ${f1(y)} l0.9 -${f1(h * 0.8)}`,
    );
  }
  for (let i = 0; i < nPatches * 10 && patches.length < nPatches; i++) {
    const cx = rx();
    const cy = rx();
    if (Math.hypot(cx - C, cy - C) < 16) continue;
    patches.push({ cx: +f1(cx), cy: +f1(cy), rx: +f1(5 + dec() * 8), ry: +f1(2.5 + dec() * 3.5) });
  }
  return { features, rivers, tufts, patches };
}

/**
 * 🧝 LE HÉROS SEUL, POSTÉ SUR UN LIEU TENU, PART DE SON POSTE ET Y REVIENT (signalé : « le
 * temps de trajet du héros est calculé depuis la base et pas depuis là où il est en
 * garnison » — l'envoi en équipe partait déjà du poste, v1.65.3, pas l'expédition solo).
 * Même règle qu'une équipe : `origin` (dessin), `homeId` + `homeHero` (il reprend sa place au
 * retour, `heroBackToPost`). `oneWayMin` = trajet depuis le poste, calculé par l'appelant
 * (`legFromSpot`) ; le retour garde le multiplicateur de la route (`returnMult`).
 */
export function expeditionFromPost(
  trip: ActiveExpedition,
  post: Poi,
  oneWayMin: number,
  homeHero: PostedHero,
): ActiveExpedition {
  const out = Math.max(1, Math.round(oneWayMin)) * 60_000;
  const back = Math.round(out * (trip.outcome.returnMult || 1));
  return {
    ...trip,
    midAt: trip.sentAt + out,
    returnAt: trip.sentAt + out + back,
    origin: { x: post.x, y: post.y },
    homeId: post.id,
    homeHero,
  };
}

/** Construit une expédition (au moment de l'envoi). `now` = ms epoch. `travelMult`
 *  (< 1 = plus rapide) applique la réduction de trajet de l'avant-poste. */
export function startExpedition(
  hero: Combatant,
  poi: Poi,
  now: number,
  seed: number,
  travelMult = 1,
  playerLevel?: number, // cap anti-runaway sur le rang des drops
  conditionMult = 1, // 🌗 condition d'île à l'envoi (`harvestGold`)
): ActiveExpedition {
  const oneWayMs = Math.round(
    travelOneWayMin(poiTravelLevel(poi), poi.distNorm) * 60_000 * travelMult,
  );
  const outcome = resolveOutcome(hero, poi, seed, playerLevel, conditionMult);
  // Seule la jambe RETOUR bouge : l'aller et le dépôt du rapport (midAt) restent intacts,
  // le héros a bien atteint l'objectif avant que la route ne décide de sa vitesse.
  const backMs = Math.round(oneWayMs * (outcome.returnMult || 1));
  return {
    poi,
    sentAt: now,
    midAt: now + oneWayMs,
    returnAt: now + oneWayMs + backMs,
    goldCost: 0, // plus de coût d’envoi (v0.1069)  (champ gardé : les voyages d’avant le portent)
    seed: seed >>> 0 || 1,
    outcome,
  };
}
