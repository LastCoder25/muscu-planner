// dungeonCrawl.ts — génération d'étages de donjon « façon manga » (pur, testé).
// Un étage = une grille de SALLES reliées par des COULOIRS. Connexité garantie
// par un arbre couvrant (DFS randomisé), + quelques boucles pour des embranchements.
// Types de salle : départ, monstre, coffre, piège, vide, escalier (sortie), boss
// (sortie du DERNIER étage). Déterministe via mulberry32(seed) → rejouable/testable.
// L'état d'exploration (salles vues/nettoyées, PV reportés) et l'UI de carte
// viennent par-dessus (store + page), ce module ne fait que la STRUCTURE.
import { mulberry32 } from './combat';

export type RoomType =
  | 'start'
  | 'monster'
  | 'chest'
  | 'trap'
  | 'empty'
  | 'stairs'
  | 'boss'
  | 'vault'; // salle secrète RARE (gros butin garanti)

export interface Room {
  id: number;
  x: number;
  y: number;
  type: RoomType;
  links: number[]; // ids des salles reliées (couloirs)
}

export interface Floor {
  index: number; // 0-based
  cols: number;
  rows: number;
  rooms: Room[];
  startId: number;
  exitId: number; // escalier (ou boss au dernier étage)
}

// Dimensions de l'étage : NON carrées et VARIÉES (seedées) → chaque étage a une forme
// différente (3..5 large × 3..4 haut), au lieu d'un carré rigide. Reste petit = lisible
// sur mobile ; croît un peu en profondeur. `rng` en 1er dans generateFloor → déterministe.
function gridFor(rng: () => number, floorIndex: number): { cols: number; rows: number } {
  const depthBoost = Math.min(1, Math.floor(floorIndex / 2)); // 0 tôt → +1 en profondeur
  const cols = 3 + depthBoost + (rng() < 0.5 ? 1 : 0); // 3..5
  const rows = 3 + (rng() < 0.35 ? 1 : 0); // 3..4
  return { cols, rows };
}
// Distance BFS max depuis `from` (via les couloirs) → salle la plus éloignée = sortie.
function farthestRoom(rooms: Room[], from: number): number {
  const dist = new Map<number, number>([[from, 0]]);
  const queue = [from];
  let far = from;
  while (queue.length) {
    const cur = queue.shift()!;
    const d = dist.get(cur)!;
    for (const nb of rooms[cur]!.links) {
      if (!dist.has(nb)) {
        dist.set(nb, d + 1);
        if (d + 1 > dist.get(far)!) far = nb;
        queue.push(nb);
      }
    }
  }
  return far;
}

// Proba de base d'une salle secrète par étage (montée légère en profondeur au runtime).
const VAULT_CHANCE = 0.12;

// Type d'une salle « libre » selon la profondeur (0..1) : plus profond = plus de
// monstres/pièges. Coffres constants (récompense), vide en complément.
function pickType(rng: () => number, depth: number): RoomType {
  const monster = 0.4 + 0.16 * depth;
  const trap = 0.1 + 0.1 * depth;
  const chest = 0.18;
  const r = rng();
  if (r < monster) return 'monster';
  if (r < monster + trap) return 'trap';
  if (r < monster + trap + chest) return 'chest';
  return 'empty';
}

/** Génère un étage déterministe. `floors` = nb total d'étages du donjon (pour
 *  savoir si c'est le dernier → salle boss au lieu d'escalier). */
export function generateFloor(seed: number, floorIndex: number, floors: number): Floor {
  const rng = mulberry32((seed | 0) + floorIndex * 1013 + 7);
  const { cols, rows } = gridFor(rng, floorIndex);
  const idAt = (x: number, y: number) => y * cols + x;
  const rooms: Room[] = [];
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) rooms.push({ id: idAt(x, y), x, y, type: 'empty', links: [] });
  const at = (i: number) => rooms[i]!;
  const link = (a: number, b: number) => {
    if (!at(a).links.includes(b)) {
      at(a).links.push(b);
      at(b).links.push(a);
    }
  };
  const neighborsGrid = (id: number): number[] => {
    const x = id % cols;
    const y = Math.floor(id / cols);
    return (
      [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const
    )
      .map(([dx, dy]) => [x + dx, y + dy] as const)
      .filter(([nx, ny]) => nx >= 0 && nx < cols && ny >= 0 && ny < rows)
      .map(([nx, ny]) => idAt(nx, ny));
  };

  // Arbre couvrant (DFS randomisé) depuis le coin haut-gauche → toutes les salles reliées.
  const startId = 0;
  const visited = new Set<number>([startId]);
  const stack = [startId];
  while (stack.length) {
    const cur = stack[stack.length - 1]!;
    const unvisited = neighborsGrid(cur).filter((id) => !visited.has(id));
    if (!unvisited.length) {
      stack.pop();
      continue;
    }
    const next = unvisited[Math.floor(rng() * unvisited.length)]!;
    link(cur, next);
    visited.add(next);
    stack.push(next);
  }
  // Quelques boucles (embranchements) — le donjon n'est pas un simple couloir.
  const loops = Math.floor(cols * rows * 0.15);
  for (let k = 0; k < loops; k++) {
    const a = Math.floor(rng() * rooms.length);
    const cand = neighborsGrid(a);
    if (cand.length) link(a, cand[Math.floor(rng() * cand.length)]!);
  }

  // Sortie = salle la plus éloignée du départ.
  const exitId = farthestRoom(rooms, startId);
  const isLast = floorIndex === floors - 1;
  at(startId).type = 'start';
  at(exitId).type = isLast ? 'boss' : 'stairs';

  // Types des salles restantes selon la profondeur.
  const depth = floors > 1 ? floorIndex / (floors - 1) : 0;
  for (const r of rooms) if (r.type === 'empty') r.type = pickType(rng, depth);

  // Garantir au moins 1 coffre par étage (récompense d'exploration).
  if (!rooms.some((r) => r.type === 'chest')) {
    const cand = rooms.find((r) => r.type === 'empty') ?? rooms.find((r) => r.type === 'monster');
    if (cand) cand.type = 'chest';
  }
  // SALLE SECRÈTE (vault) : rare (~12 %/étage, + un chouïa en profondeur), tapie dans un
  // CUL-DE-SAC (1 seul couloir) pour la sensation de « planque » → gros butin garanti.
  // rng() en dernier → n'altère pas la disposition de base (déterminisme préservé).
  if (rng() < VAULT_CHANCE + 0.05 * depth) {
    const isFree = (r: Room) => r.type === 'monster' || r.type === 'empty' || r.type === 'trap';
    const deadEnds = rooms.filter((r) => isFree(r) && r.links.length === 1);
    const pool = deadEnds.length ? deadEnds : rooms.filter(isFree);
    if (pool.length) pool[Math.floor(rng() * pool.length)]!.type = 'vault';
  }
  // Salles ALIGNÉES sur la grille (positions entières) — dispo neat ; la variété vient
  // des dimensions non carrées + (à venir) des formes/décors de salle par type.
  return { index: floorIndex, cols, rows, rooms, startId, exitId };
}

/** Tous les étages d'un donjon (même seed → même donjon). */
export function generateDungeon(seed: number, floors: number): Floor[] {
  return Array.from({ length: Math.max(1, floors) }, (_, i) => generateFloor(seed, i, floors));
}

export const ROOM_EMOJI: Record<RoomType, string> = {
  start: '🚪',
  monster: '👾',
  chest: '🎁',
  trap: '⚠️',
  empty: '·',
  stairs: '🪜',
  boss: '👑',
  vault: '💎',
};

// ── Phase 2 : état d'exploration (pur) ─────────────────────────────────────
// La RÉSOLUTION d'une salle (combat/loot/piège) vit dans le store/la page
// (elle dépend de simulateCombat / rollDrop) ; ici on ne gère que le
// DÉPLACEMENT salle par salle, le brouillard et les PV reportés entre étages.
export interface RunState {
  floors: number; // nb total d'étages
  floor: number; // étage courant (0-based)
  current: number; // salle courante (id sur l'étage courant)
  visited: number[]; // salles déjà entrées sur l'étage courant
  pv: number;
  maxPv: number;
  status: 'exploring' | 'dead' | 'cleared';
}

/** Démarre un run sur le 1er étage (à la salle de départ, déjà « visitée »). */
export function startRun(floors: number, first: Floor, maxPv: number): RunState {
  return {
    floors,
    floor: 0,
    current: first.startId,
    visited: [first.startId],
    pv: maxPv,
    maxPv,
    status: 'exploring',
  };
}

/** Peut-on aller dans cette salle ? (reliée à la salle courante, run en cours) */
export function canMove(state: RunState, floor: Floor, roomId: number): boolean {
  if (state.status !== 'exploring' || roomId === state.current) return false;
  return floor.rooms[state.current]?.links.includes(roomId) ?? false;
}
/** Chemin le plus court de la salle COURANTE vers `targetId`, en ne traversant que des
 *  salles DÉJÀ VISITÉES (la cible peut être une salle-frontière non visitée, atteinte au
 *  DERNIER pas → on y déclenchera son événement). Renvoie la liste ordonnée des ids à
 *  parcourir (hors salle courante), `[]` si on y est déjà, ou `null` si la cible n'est pas
 *  atteignable via la zone explorée. Sert au « clic pour marcher » (retour arrière auto). */
export function pathTo(state: RunState, floor: Floor, targetId: number): number[] | null {
  const start = state.current;
  if (targetId === start) return [];
  if (state.status !== 'exploring') return null;
  const visited = new Set(state.visited);
  const prev = new Map<number, number>();
  const seen = new Set<number>([start]);
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const nb of floor.rooms[cur]?.links ?? []) {
      if (seen.has(nb)) continue;
      // on ne marche que sur des salles visitées — sauf si c'est la cible (dernier pas).
      if (!visited.has(nb) && nb !== targetId) continue;
      seen.add(nb);
      prev.set(nb, cur);
      if (nb === targetId) {
        const path: number[] = [];
        let c = targetId;
        while (c !== start) {
          path.unshift(c);
          c = prev.get(c)!;
        }
        return path;
      }
      queue.push(nb);
    }
  }
  return null;
}
/** Entre dans une salle reliée (déplacement + marque visitée si nouvelle). */
export function enterRoom(state: RunState, floor: Floor, roomId: number): RunState {
  if (!canMove(state, floor, roomId)) return state;
  const visited = state.visited.includes(roomId) ? state.visited : [...state.visited, roomId];
  return { ...state, current: roomId, visited };
}
/** Applique des dégâts (piège/combat) — passe en 'dead' à 0 PV. */
export function applyDamage(state: RunState, dmg: number): RunState {
  const pv = Math.max(0, state.pv - Math.max(0, Math.round(dmg)));
  return { ...state, pv, status: pv <= 0 ? 'dead' : state.status };
}
/** Descend à l'étage suivant (PV reportés). Marque 'cleared' si c'était le dernier. */
export function descend(state: RunState, next: Floor | null): RunState {
  if (!next) return { ...state, status: 'cleared' };
  return { ...state, floor: state.floor + 1, current: next.startId, visited: [next.startId] };
}
/**
 * 🫧 La salle où dessiner l'effet qu'on vient de déclencher (coffre, piège, salle secrète), ou
 * `null`. ⚠️ L'effet vit quelques centaines de ms : en auto rapide, le héros peut avoir DESCENDU
 * (ou un nouveau run de la série a pu partir) entre-temps. L'id de la salle ne vaut alors plus
 * rien sur l'étage affiché — il y désigne une autre salle, ou aucune (« cannot read properties
 * of undefined (reading 'x') », écran « cet écran a planté »). Il porte donc son étage.
 */
export function pulseRoomOf(
  pulse: { id: number; floor: number } | null,
  floorIndex: number,
  floor: Floor,
): Room | null {
  if (!pulse || pulse.floor !== floorIndex) return null;
  return floor.rooms[pulse.id] ?? null;
}
/**
 * ⏭️ Les animations du Labyrinthe sont-elles sautées ? **Toujours en série** (⚡ Auto ×N : rien
 * n'est joué à l'écran, seul le bilan compte) ; un run seul en AUTO si le joueur l'a demandé ;
 * à la main, on joue toujours les siennes.
 */
export function animationsSkipped(skip: boolean, auto: boolean, inSeries: boolean): boolean {
  return inSeries || (skip && auto);
}
/**
 * 🎁 Les animations de COFFRES ET BUTIN d'un run (anneau du coffre, éclat « salle secrète » /
 * « familier trouvé », rebond du 🎒) sont-elles sautées ? **Toujours en série** (⚡ Auto ×N :
 * seul le récapitulatif final compte, aucun réglage à poser) ; sinon comme `animationsSkipped`.
 * Les DONNÉES (or, butin, trésor, familier) ne passent jamais par ici : seule l'animation saute.
 */
export function lootFxSkipped(skip: boolean, auto: boolean, inSeries: boolean): boolean {
  return inSeries || animationsSkipped(skip, auto, inSeries);
}
/** « Frontière » du brouillard : salles adjacentes à une salle visitée, non visitées. */
export function frontier(floor: Floor, state: RunState): number[] {
  const out = new Set<number>();
  for (const v of state.visited)
    for (const nb of floor.rooms[v]?.links ?? []) if (!state.visited.includes(nb)) out.add(nb);
  return [...out];
}
/** Une salle est-elle visible sur la carte ? (visitée ou sur la frontière) */
export function isVisible(floor: Floor, state: RunState, roomId: number): boolean {
  return state.visited.includes(roomId) || frontier(floor, state).includes(roomId);
}
