// 🔔 NOTIFICATIONS PUSH — ce qu'on programme, et quand.
//
// ⚠️ RÈGLE D'ARCHITECTURE (posée en v0.661, non négociable) : **le CLIENT planifie, le
// SERVEUR poste**. On ne rejoue JAMAIS la simulation côté serveur — deux moteurs
// finiraient par diverger, et le message annoncerait un siège que le rapport dément.
// Ce module ne fait donc que traduire un état DÉJÀ calculé en messages datés ; il
// n'invente aucune issue, aucun butin, aucun combat.
//
// ⚠️ RÈGLE DE CONCEPTION : une notification doit donner ENVIE D'OUVRIR L'APP, jamais la
// remplacer. C'est ce qui la met d'accord avec l'espionnage (v0.724) : la Tour de guet
// achète de la CLARTÉ sur la composition d'une armée, et un message qui nommerait la
// faction ou l'effectif offrirait gratuitement ce qu'elle fait payer. Les messages sont
// donc volontairement AVARES — ils annoncent qu'il se passe quelque chose, pas quoi.

import type { GouffreForecast } from './gouffre';
import { baseLeadMs, raidIntervalMs, raidSeedOf, raidsEnabled, type BaseState } from './raid';
import {
  controlAttackReportId,
  reportIdOf,
  voyageReports,
  type ActiveExpedition,
} from './expedition';

/** Les sortes de messages que le CLIENT programme. ⚠️ La synchro n'efface QUE celles-ci :
 *  les autres (boss entre amis : invitation, frappe, mort, dernières heures) sont posées par
 *  des déclencheurs en base, pour des amis qui n'ont pas l'app ouverte — un client qui les
 *  effacerait comme « ne correspondant plus à rien » les ferait disparaître avant l'envoi. */
export const CLIENT_PUSH_KINDS = [
  'siege',
  'siege_done',
  'hero_home',
  'party_home',
  'plunder',
  'army',
  'condition',
  'control_warn',
  'control_attack',
  'gouffre_new',
  'gouffre_stop',
  'gouffre_end',
] as const;
type PushKind = (typeof CLIENT_PUSH_KINDS)[number];

/** Les sortes posées par les DÉCLENCHEURS EN BASE (boss entre amis, migr. 0067 → 0108). */
type ServerPushKind = 'fboss_invite' | 'fboss_joined' | 'fboss_hit' | 'fboss_down' | 'fboss_end';
export type AnyPushKind = PushKind | ServerPushKind;

/** 🔔 Le réglage « Me prévenir », type par type (2026-10-21, demandé par l'utilisateur).
 *  ⚠️ `Record` sur TOUTES les sortes : en ajouter une sans la nommer ici casse la
 *  compilation — un type oublié serait impossible à couper. */
export const PUSH_KIND_INFO: Record<
  AnyPushKind,
  { group: PushGroupId; emo: string; label: string }
> = {
  siege: { group: 'base', emo: '🗼', label: 'Armée repérée' },
  siege_done: { group: 'base', emo: '⚔️', label: 'Assaut résolu' },
  hero_home: { group: 'voyages', emo: '🧭', label: 'Héros rentré' },
  party_home: { group: 'voyages', emo: '⚔️', label: 'Équipe rentrée' },
  control_warn: { group: 'carte', emo: '⚠️', label: 'Point tenu bientôt attaqué' },
  control_attack: { group: 'carte', emo: '🏰', label: 'Point tenu attaqué' },
  plunder: { group: 'carte', emo: '🏴‍☠️', label: 'Caravane pillée' },
  army: { group: 'carte', emo: '⚔️', label: 'Armée en marche' },
  condition: { group: 'carte', emo: '🌗', label: 'Condition d’île rare' },
  gouffre_new: { group: 'carte', emo: '🕳️', label: 'Un Gouffre s’ouvre' },
  gouffre_stop: { group: 'carte', emo: '🏕️', label: 'Équipe du Gouffre arrêtée' },
  gouffre_end: { group: 'carte', emo: '⏳', label: 'Le Gouffre va se refermer' },
  fboss_invite: { group: 'boss', emo: '⚔️', label: 'Un ami demande de l’aide' },
  fboss_joined: { group: 'boss', emo: '🤝', label: 'Un ami rejoint ton boss' },
  fboss_hit: { group: 'boss', emo: '⚔️', label: 'Un ami frappe le boss' },
  fboss_down: { group: 'boss', emo: '🏆', label: 'Boss abattu' },
  fboss_end: { group: 'boss', emo: '⏳', label: 'Dernières heures du boss' },
};

export const PUSH_GROUPS = [
  { id: 'base', label: 'Ta base' },
  { id: 'voyages', label: 'Retours de voyage' },
  { id: 'carte', label: 'La carte' },
  { id: 'boss', label: 'Boss entre amis' },
] as const;
type PushGroupId = (typeof PUSH_GROUPS)[number]['id'];

/** Les sortes d'un groupe, dans l'ordre du catalogue. */
export function pushKindsOf(group: PushGroupId): AnyPushKind[] {
  return (Object.keys(PUSH_KIND_INFO) as AnyPushKind[]).filter(
    (k) => PUSH_KIND_INFO[k].group === group,
  );
}

/** Coupe ou rallume une sorte ; rend une liste triée, sans doublon ni sorte inconnue
 *  (une préférence laissée par une ancienne version ne doit pas traîner). */
export function toggleMuted(muted: readonly string[], kind: AnyPushKind): AnyPushKind[] {
  const set = new Set(muted.filter((k): k is AnyPushKind => k in PUSH_KIND_INFO));
  if (set.has(kind)) set.delete(kind);
  else set.add(kind);
  return [...set].sort();
}

/** 🏰 Le rappel avant l'attaque d'un point tenu (2026-09-29, demandé par l'utilisateur) :
 *  10 min — de quoi ouvrir l'app et envoyer un renfort proche, pas de quoi planifier. */
export const CONTROL_WARN_MS = 10 * 60_000;

/** Un message programmé. `dedupe` est la clé d'idempotence : replanifier le même
 *  événement ne doit JAMAIS créer un doublon — l'app replanifie à chaque ouverture. */
export interface PushPlan {
  kind: PushKind;
  dedupe: string;
  sendAt: number;
  title: string;
  body: string;
  /** Où atterrir quand on tape la notification. */
  url: string;
}

/** 🔔 Un voyage vu par les notifications : quand il rentre, quel rapport il dépose, et
 *  s'il en dépose un. ⚠️ `reports` est REQUIS : un groupe-compagnon d'une attaque combinée,
 *  un retour de blessés vers la base ou un demi-tour ne déposent AUCUN rapport — les
 *  annoncer « rentrés, ton rapport t'attend » menait vers une boîte où rien n'attendait. */
export interface PushVoyage {
  returnAt: number;
  reportId: string;
  reports: boolean;
}

/** Ce qu'un voyage en cours donne aux notifications (la règle vit ici, pas à l'appel). */
export function pushVoyage(
  v: Pick<ActiveExpedition, 'poi' | 'sentAt' | 'returnAt' | 'wingOf' | 'recalled'>,
): PushVoyage {
  return { returnAt: v.returnAt, reportId: reportIdOf(v), reports: voyageReports(v) };
}

/** Où mène « rentré » : la carte, qui ouvre CE rapport dès qu'il est déposé (et non « le
 *  plus récent », qui pouvait être celui d'un autre voyage). */
function reportUrl(id: string): string {
  return `/expedition-map?report=${encodeURIComponent(id)}`;
}

export interface PushContext {
  base: BaseState | null;
  /** Expédition du héros en cours. */
  expedition: PushVoyage | null;
  /** ⚔️ Groupes partis SANS le héros vers un camp (un groupe avec héros notifie par
   *  `expedition`). ⚠️ REQUIS : un groupe oublié rentrerait sans prévenir. */
  parties: (PushVoyage & { id: string })[];
  /** Niveau de la Tour de guet : il achète le PRÉAVIS, donc l'heure du message. */
  watchtowerLevel: number;
  /** 🗼 Bonus de détection des Tours de guet tenues sur la carte (`controlDetectBoost`). */
  towerBoost: number;
  /** 👁️ Le préavis des lieux fixes tenus sur le siège de cette graine (`siegeSightLeadMs`) :
   *  la notification tombe quand l'armée apparaît sur la carte. ⚠️ REQUIS. */
  fortSightMs: (seed: number) => number;
  /** Jours d'entraînement sur 7 — un siège n'arrive qu'à un joueur actif. */
  activeDays7: number;
  /** 🕊️ Île active pacifiée : aucun siège à annoncer. ⚠️ REQUIS. */
  pacified: boolean;
  /** ⚠️ EXPLICITE, jamais deviné depuis l'enceinte. `defenseReadiness` compare les
   *  structures au niveau du JOUEUR : le déduire du plus haut niveau bâti ferait passer
   *  une enceinte de niveau 5 sur un compte niveau 28 pour « prête », et on programmerait
   *  des sièges qui n'auront jamais lieu. */
  playerLevel: number;
  /** 🏴‍☠️ La prochaine caravane pillée (`nextPlunderSpawn`), ou null. ⚠️ REQUIS. */
  plunder: { id: string; at: number } | null;
  /** ⚔️ Les failles ouvertes et l'heure où chacune déborde : son ARMÉE se met alors en marche
   *  (`armyForecast`). ⚠️ REQUIS : sans elle, on apprend l'armée en rouvrant l'app, une fois
   *  la fenêtre d'interception entamée. */
  armies: { id: string; at: number }[];
  /** 🌗 La prochaine condition d'île RARE (`nextRareCondition`), ou null. ⚠️ REQUIS. */
  condition: { id: string; at: number; emo: string; label: string; effect: string } | null;
  /** 🏰 Les points de contrôle TENUS et l'heure de leur prochaine attaque ennemie
   *  (`heldControls`). ⚠️ REQUIS : les oublier, c'est apprendre la perte d'une mine en
   *  rouvrant l'app. */
  controls: { id: string; attackAt: number; label: string }[];
  /** 🕳️ Ce que le Gouffre annonce (`gouffreForecast`), ou null. ⚠️ REQUIS. */
  gouffre: GouffreForecast | null;
}

function heures(ms: number): string {
  const h = Math.round(ms / 3600_000);
  if (h >= 2) return `${h} h`;
  const m = Math.max(5, Math.round(ms / 60_000));
  return `${m} min`;
}

/**
 * Les messages à programmer pour cet état, à l'instant `now`.
 *
 * ⚠️ Rien n'est jamais programmé DANS LE PASSÉ : une ligne déjà due partirait à la
 * seconde où le serveur la voit, donc une notification pour un événement révolu — et,
 * l'app replanifiant à chaque ouverture, une par ouverture.
 */
export function planPushes(
  ctx: PushContext,
  now: number,
  muted: readonly string[] = [],
): PushPlan[] {
  const out: PushPlan[] = [];
  // 🔕 Une sorte coupée n'est pas programmée, et la synchro efface sa ligne en attente
  // (le garde en base, migr. 0110, la refuserait de toute façon).
  const add = (p: PushPlan) => {
    if (p.sendAt > now && !muted.includes(p.kind)) out.push(p);
  };

  const b = ctx.base;
  // ⚠️ On ne programme un siège que si les sièges sont ACTIVÉS. Sans enceinte prête,
  // aucune armée ne vient (règle 3 des sièges, `raidsEnabled`) : annoncer un assaut qui
  // n'aura pas lieu serait un mensonge, et une inquiétude gratuite.
  if (b && raidsEnabled(b, ctx.activeDays7, ctx.playerLevel, ctx.pacified)) {
    // ⚠️ Le préavis est une PART de l’intervalle : sans lui, on programmerait la
    // détection à une heure qui ne correspond à aucun rythme.
    // 👁️ Le plus long des deux préavis, comme le tick de base (un fort sur sa route la voit
    // avant la Tour).
    const lead = Math.max(
      baseLeadMs(ctx.watchtowerLevel, raidIntervalMs(ctx.activeDays7), ctx.towerBoost),
      ctx.fortSightMs(raidSeedOf(b)),
    );
    const detecte = b.nextRaidAt - lead;
    // Le raid n'existe pas encore comme objet — il naît à la détection, quand l'app
    // tourne. On ne connaît donc QUE son heure, et c'est très bien : le message reste
    // avare, et l'espionnage garde ce qu'il vend.
    add({
      kind: 'siege',
      dedupe: `siege:${b.nextRaidAt}`,
      sendAt: detecte,
      title: '🗼 Armée repérée',
      body: `Une armée marche sur ta base. Tu as ${heures(lead)} pour te préparer.`,
      url: '/aventure?tab=base',
    });
    add({
      kind: 'siege_done',
      dedupe: `siegedone:${b.nextRaidAt}`,
      sendAt: b.nextRaidAt,
      title: '⚔️ L’assaut a eu lieu',
      body: 'Ta base a tenu, ou pas. Ouvre pour revoir la bataille.',
      url: '/aventure?tab=base',
    });
  }

  if (ctx.expedition?.reports) {
    add({
      kind: 'hero_home',
      dedupe: `hero:${ctx.expedition.returnAt}`,
      sendAt: ctx.expedition.returnAt,
      title: '🧭 Ton héros est rentré',
      body: 'Sa cargaison t’attend — elle ne se périme pas, mais il peut repartir.',
      url: reportUrl(ctx.expedition.reportId),
    });
  }

  for (const g of ctx.parties) {
    if (!g.reports) continue;
    add({
      kind: 'party_home',
      // ⚠️ Clé liée à l'ID du groupe, jamais à l'heure : replanifier ne duplique pas.
      dedupe: `party:${g.id}`,
      sendAt: g.returnAt,
      // ⚠️ AVARE comme le convoi : ni faction, ni effectif, ni issue — le rapport de la
      // boîte le dit, la notification donne seulement envie de l'ouvrir.
      title: '⚔️ Ton groupe est rentré',
      body: 'Son rapport t’attend dans la boîte 📬.',
      url: reportUrl(g.reportId),
    });
  }

  // 🏰 LES POINTS DE CONTRÔLE : un rappel `CONTROL_WARN_MS` avant l'attaque (demandé le
  // 2026-09-29 ; il assouplit le « jamais avant » de la v0.1239 comme l'avertissement
  // « bataille imminente » de la fiche), puis l'attaque au moment où elle a lieu. ⚠️ Le
  // message ne dit PAS l'issue : elle se joue à l'ouverture de l'app (le serveur ne rejoue
  // pas les combats) — il invite à venir voir. La clé porte l'heure de l'attaque : une
  // nouvelle attaque est un nouveau message, un siège repoussé efface l'ancien.
  for (const c of ctx.controls) {
    // Même clé d'heure que l'attaque : une attaque repoussée efface aussi son rappel.
    add({
      kind: 'control_warn',
      dedupe: `control_warn:${c.id}:${c.attackAt}`,
      sendAt: c.attackAt - CONTROL_WARN_MS,
      title: `⚠️ Attaque imminente : ${c.label}`,
      body: 'Des ennemis arrivent dans 10 min — envoie un renfort si tu peux.',
      url: '/expedition-map',
    });
    add({
      kind: 'control_attack',
      dedupe: `control_attack:${c.id}:${c.attackAt}`,
      sendAt: c.attackAt,
      title: `🏰 Attaque en cours : ${c.label}`,
      body: 'Ta garnison se bat pour la tenir — viens voir le rapport.',
      // ⚠️ CE rapport (`ctl_<point>_<attaque>`), pas la carte nue : « viens voir le
      // rapport » ne menait à aucun rapport (relevé le 2026-10-06).
      url: reportUrl(controlAttackReportId(c.id, c.attackAt)),
    });
  }

  if (ctx.plunder) {
    add({
      kind: 'plunder',
      // Liée à l'id du lieu : replanifier ne la double pas, et elle s'efface si la carte
      // change d'avis (un lieu pris laisse la place à un autre tirage).
      dedupe: `plunder:${ctx.plunder.id}`,
      sendAt: ctx.plunder.at,
      // ⚠️ Un LIEU qui apparaît sur la carte, pas un rapport : le dire (signalé, 2026-10-04 —
      // « pillée » se lisait comme un pillage de MES biens, à chercher dans la boîte).
      title: '🏴‍☠️ Une caravane pillée est apparue sur la carte',
      body: 'Des pillards l’ont prise : va la reprendre, son or est à toi. Elle repart dans quelques heures.',
      url: '/expedition-map',
    });
  }

  // 🕳️ Le Gouffre. L'arrêt ne dit PAS s'ils sont fatigués ou tombés : ça se découvre sur place.
  const gf = ctx.gouffre;
  if (gf) {
    add({
      kind: 'gouffre_new',
      dedupe: `gouffre_new:${gf.nextId}`,
      sendAt: gf.nextAt,
      title: '🕳️ Un Gouffre s’est ouvert sur la carte',
      body: 'Trente étages, dix jours. Tes champions peuvent y descendre.',
      url: '/expedition-map',
    });
    if (gf.stopAt !== null)
      add({
        kind: 'gouffre_stop',
        dedupe: `gouffre_stop:${gf.id}:${gf.stopAt}`,
        sendAt: gf.stopAt,
        title: '🏕️ Ton équipe du Gouffre s’est arrêtée',
        body: 'Elle n’avance plus : va voir où elle en est et envoie la relève.',
        url: '/expedition-map',
      });
    if (gf.endAt !== null)
      add({
        kind: 'gouffre_end',
        dedupe: `gouffre_end:${gf.id}`,
        sendAt: gf.endAt,
        title: '⏳ Le Gouffre se referme demain',
        body: 'Encore une journée pour atteindre le prochain coffre.',
        url: '/expedition-map',
      });
  }

  // ⚔️ Une armée sort de chaque faille qui déborde. Avare, comme le reste : elle ne dit ni la
  // faction ni l'effectif (la Tour de guet les fait payer). Liée à l'id de la FAILLE : replanifier
  // ne la double pas, et elle s'efface si la faille tombe avant (attaquée, prise).
  for (const a of ctx.armies) {
    add({
      kind: 'army',
      dedupe: `army:${a.id}`,
      sendAt: a.at,
      title: '⚔️ Une armée est en marche',
      body: 'Elle sort d’une faille et avance vers ta ville : tu peux encore l’intercepter en route.',
      url: '/expedition-map',
    });
  }

  if (ctx.condition) {
    add({
      kind: 'condition',
      // Liée à (île, période) : replanifier ne la double pas, et elle s'efface si l'on change d'île.
      dedupe: ctx.condition.id,
      sendAt: ctx.condition.at,
      title: `${ctx.condition.emo} ${ctx.condition.label} sur ton île`,
      body: `${ctx.condition.effect} Elle dure 12 h au moins : profites-en pour tes envois.`,
      url: '/expedition-map',
    });
  }

  return out;
}

/** @public — contrat miroir de STALE_MS dans supabase/functions/push-dispatch. */
export const PUSH = {
  /** Au-delà, un message programmé n'a plus de sens : on le laisse expirer plutôt que
   *  de réveiller quelqu'un pour un événement d'il y a deux jours. */
  staleAfterMs: 6 * 3600_000,
  /** Garde-fou : le serveur n'enverra jamais plus que ça d'un coup pour un joueur. */
  maxPerBatch: 4,
} as const;
