/**
 * Edg3 Game — a town's 3D layout, derived from its 32×22 tile map (the same map the 2D plaza uses).
 * Pure data + pathfinding, no Three.js, so it is unit-testable and the renderers can never disagree
 * about where things are. World units: 1 tile = 1 unit; x = tile x, z = tile y (so "north" on the
 * map is -z). A tile's centre is (x + 0.5, y + 0.5).
 *
 * Every helper takes a `TownDef` and defaults to the plaza, so the plaza code is unchanged and a
 * visitable town (lib/game/harbour.ts) reuses all of it.
 */
import { BASE_MAP, MAP_W, MAP_H, SPAWN, isWalkableTile, houseOrigins } from './town';
import { DECOR, BUILDING_SPRITES, WORKSHOP_HOUSE_INDEX, type SpriteKey, type Decor } from './art';

export interface Vec2 { x: number; z: number }

export const tileCentre = (tx: number, ty: number): Vec2 => ({ x: tx + 0.5, z: ty + 0.5 });

/** A town: its tile map and dressing. The plaza is the player's own town; others can be visited. */
export interface TownDef {
  id: string; name: string;
  rows: readonly string[];
  spawn: { x: number; y: number };
  decor: Decor[];
  /** building kind per house, in houseOrigins order (wraps) */
  buildingSprites: SpriteKey[];
  workshopIndex: number; playersHomeIndex: number;
  /** the fountain, if the town has one (benches face it) */
  fountain: { x: number; z: number; radius: number } | null;
  /** what benches face when there is no fountain */
  lookAt: Vec2;
  water: 'pond' | 'sea';
  /** house index → roster id of the companion who lives there (visitable towns) */
  residents: Record<number, string>;
}

/** The fountain fills the 2×3 'F' block; its basin is centred on it. */
export const FOUNTAIN = { x: 16, z: 10.5, radius: 1.28 };

export const PLAZA: TownDef = {
  id: 'plaza', name: 'Your town', rows: BASE_MAP, spawn: SPAWN, decor: DECOR, buildingSprites: BUILDING_SPRITES,
  workshopIndex: WORKSHOP_HOUSE_INDEX, playersHomeIndex: 0, fountain: FOUNTAIN, lookAt: { x: FOUNTAIN.x, z: FOUNTAIN.z }, water: 'pond', residents: {},
};

export type BuildingKind = 'home' | 'cafe' | 'workshop';

export interface Building3D {
  kind: BuildingKind;
  /** Top-left tile of the 3×3 footprint and its centre. */
  tx: number; ty: number; cx: number; cz: number;
  isWorkshop: boolean;
  /** The home at index 0 is Vinyl's. */
  isPlayersHome: boolean;
  /** Which way the door faces: toward the nearest cross-path. */
  faces: 'south' | 'north';
  /** roster id of the companion living here (visitable towns) */
  resident: string | null;
}

export function buildings3d(def: TownDef = PLAZA): Building3D[] {
  return houseOrigins(def.rows).map((h, i) => {
    const kind = def.buildingSprites[i % def.buildingSprites.length] as BuildingKind;
    return { kind, tx: h.x, ty: h.y, cx: h.x + 1.5, cz: h.y + 1.5, isWorkshop: i === def.workshopIndex, isPlayersHome: i === def.playersHomeIndex, faces: h.y < MAP_H / 2 ? 'south' : 'north', resident: def.residents[i] ?? null };
  });
}

export function workshop3d(def: TownDef = PLAZA): Building3D | undefined { return buildings3d(def).find(b => b.isWorkshop); }

/** The tile in front of a building's door (where a visitor stands to knock). */
export function doorTile(b: Building3D): { x: number; y: number } { return { x: b.tx + 1, y: b.faces === 'south' ? b.ty + 3 : b.ty - 1 }; }

export interface Prop3D { sprite: SpriteKey; x: number; z: number; solid: boolean; glow: boolean }

/** Decor from the art pack list, at tile centres (puddle decals skipped: they are flat 2D art). */
export function props3d(def: TownDef = PLAZA): Prop3D[] {
  return def.decor.filter(d => !d.decal).map(d => ({ sprite: d.sprite, x: d.x + 0.5, z: d.y + 0.5, solid: !!d.solid, glow: !!d.glow }));
}

export function lamps3d(def: TownDef = PLAZA): Vec2[] { return props3d(def).filter(p => p.sprite === 'lamp').map(p => ({ x: p.x, z: p.z })); }

/** Landmarks with an interaction zone around them (the gratitude tree's trunk, the garden, the mailbox, the pond). */
export function landmarks3d(def: TownDef = PLAZA): Array<Vec2 & { id: string; name: string; radius: number }> {
  const out = def.decor.filter(d => d.sprite === 'gratitudeTree' || d.sprite === 'garden' || d.sprite === 'mailbox' || d.sprite === 'signpost').map(d =>
    d.sprite === 'garden' ? ({ ...tileCentre(d.x, d.y), id: 'garden', name: 'Garden', radius: 1.3 })
    : d.sprite === 'mailbox' ? ({ ...tileCentre(d.x, d.y), id: 'mailbox', name: 'Your mailbox', radius: 1.15 })
    : d.sprite === 'signpost' ? ({ ...tileCentre(d.x, d.y), id: 'signpost', name: 'Signpost', radius: 1.1 })   // the companion says a line about the roads (lib/game/signpost.ts)
    : ({ ...tileCentre(d.x, d.y), id: 'gratitude_tree', name: 'Gratitude tree', radius: 1.35 }));
  if (def.water === 'pond') {
    // the pond (its '~' tiles): the zone reaches one bank tile past the water, so standing at the
    // edge offers the lily-pad game (app/game/PondGame.tsx)
    const tiles: Vec2[] = [];
    def.rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) if (row[x] === '~') tiles.push({ x: x + 0.5, z: y + 0.5 }); });
    if (tiles.length > 0) {
      const cx = tiles.reduce((n, t) => n + t.x, 0) / tiles.length;
      const cz = tiles.reduce((n, t) => n + t.z, 0) / tiles.length;
      const reach = Math.max(...tiles.map(t => Math.hypot(t.x - cx, t.z - cz)));
      out.push({ x: cx, z: cz, id: 'pond', name: 'Pond', radius: reach + 1.15 });
    }
  }
  return out;
}

/** Benches you can sit on: the seat faces the fountain (or the water, where there is none). */
export function benches3d(def: TownDef = PLAZA): Array<Vec2 & { tx: number; ty: number; facing: number }> {
  const at = def.fountain ?? def.lookAt;
  return def.decor.filter(d => d.sprite === 'bench').map(d => {
    const c = tileCentre(d.x, d.y);
    return { ...c, tx: d.x, ty: d.y, facing: Math.atan2(at.x - c.x, at.z - c.z) };
  });
}

/** Trees on '#' tiles: teal hedge along the border (every other tile), gold inside. */
export function trees3d(def: TownDef = PLAZA): Array<Vec2 & { kind: 'teal' | 'gold' }> {
  const out: Array<Vec2 & { kind: 'teal' | 'gold' }> = [];
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    if (def.rows[y][x] !== '#') continue;
    const border = x === 0 || y === 0 || x === MAP_W - 1 || y === MAP_H - 1;
    if (border) { if (((x === 0 || x === MAP_W - 1) ? y : x) % 2 === 1) continue; out.push({ ...tileCentre(x, y), kind: 'teal' }); }
    else out.push({ ...tileCentre(x, y), kind: 'gold' });
  }
  return out;
}

/** Tiles by ground type, for the merged ground meshes. */
export function tilesOf(ch: string, def: TownDef = PLAZA): Array<{ x: number; y: number }> {
  const out: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) if (def.rows[y][x] === ch) out.push({ x, y });
  return out;
}

const solidCache = new WeakMap<TownDef, Set<string>>();
function solidDecor(def: TownDef): Set<string> {
  let s = solidCache.get(def);
  if (!s) { s = new Set(def.decor.filter(d => d.solid).map(d => `${d.x},${d.y}`)); solidCache.set(def, s); }
  return s;
}

/** Walkable for the player: open ground, no solid decor, no town object (unless it is the one we may stand on). */
export function walkable(tx: number, ty: number, objectTiles: ReadonlySet<string>, def: TownDef = PLAZA): boolean {
  if (!isWalkableTile(tx, ty, def.rows)) return false;
  const key = `${tx},${ty}`;
  return !solidDecor(def).has(key) && !objectTiles.has(key);
}

export const objectTileSet = (items: ReadonlyArray<{ x: number; y: number }>): Set<string> => new Set(items.map(i => `${i.x},${i.y}`));

/** Breadth-first path between tiles (4-neighbour). Returns tile steps after `from`, or null. */
export function findPath(from: { x: number; y: number }, to: { x: number; y: number }, objectTiles: ReadonlySet<string>, maxNodes = MAP_W * MAP_H, def: TownDef = PLAZA): Array<{ x: number; y: number }> | null {
  if (from.x === to.x && from.y === to.y) return [];
  if (!walkable(to.x, to.y, objectTiles, def)) return null;
  const key = (x: number, y: number) => y * MAP_W + x;
  const prev = new Map<number, number>();
  const queue: Array<{ x: number; y: number }> = [from];
  prev.set(key(from.x, from.y), -1);
  let seen = 0;
  while (queue.length && seen++ < maxNodes * 4) {
    const cur = queue.shift()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = cur.x + dx, ny = cur.y + dy, k = key(nx, ny);
      if (prev.has(k) || !walkable(nx, ny, objectTiles, def)) continue;
      prev.set(k, key(cur.x, cur.y));
      if (nx === to.x && ny === to.y) {
        const path: Array<{ x: number; y: number }> = [];
        let at = k;
        while (at !== key(from.x, from.y)) { path.push({ x: at % MAP_W, y: Math.floor(at / MAP_W) }); at = prev.get(at)!; }
        return path.reverse();
      }
      queue.push({ x: nx, y: ny });
    }
  }
  return null;
}

/** The walkable tile next to an object that is closest to `from` (where "Take me there" ends). */
export function standTileFor(target: { x: number; y: number }, from: { x: number; y: number }, objectTiles: ReadonlySet<string>, def: TownDef = PLAZA): { x: number; y: number } | null {
  const candidates = ([[0, 1], [0, -1], [1, 0], [-1, 0]] as const)
    .map(([dx, dy]) => ({ x: target.x + dx, y: target.y + dy }))
    .filter(t => walkable(t.x, t.y, objectTiles, def))
    .sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y));
  return candidates[0] ?? null;
}

export const spawn3d = (def: TownDef = PLAZA): Vec2 => tileCentre(def.spawn.x, def.spawn.y);
export const SPAWN_3D: Vec2 = spawn3d(PLAZA);
