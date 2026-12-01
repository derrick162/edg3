/**
 * Edg3 Game — the 3D town's layout, derived from the same 32×22 tile map the 2D town uses.
 * Pure data + pathfinding, no Three.js, so it is unit-testable and the two renderers can never
 * disagree about where things are. World units: 1 tile = 1 unit; x = tile x, z = tile y
 * (so "north" on the map is -z). A tile's centre is (x + 0.5, y + 0.5).
 */
import { BASE_MAP, MAP_W, MAP_H, SPAWN, isWalkableTile, houseOrigins } from './town';
import { DECOR, BUILDING_SPRITES, WORKSHOP_HOUSE_INDEX, type SpriteKey } from './art';

export interface Vec2 { x: number; z: number }

export const tileCentre = (tx: number, ty: number): Vec2 => ({ x: tx + 0.5, z: ty + 0.5 });

/** The fountain fills the 2×3 'F' block; its basin is centred on it. */
export const FOUNTAIN = { x: 16, z: 10.5, radius: 1.28 };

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
}

export function buildings3d(): Building3D[] {
  return houseOrigins().map((h, i) => {
    const kind = BUILDING_SPRITES[i % BUILDING_SPRITES.length] as BuildingKind;
    return { kind, tx: h.x, ty: h.y, cx: h.x + 1.5, cz: h.y + 1.5, isWorkshop: i === WORKSHOP_HOUSE_INDEX, isPlayersHome: i === 0, faces: h.y < MAP_H / 2 ? 'south' : 'north' };
  });
}

export function workshop3d(): Building3D { return buildings3d().find(b => b.isWorkshop)!; }

export interface Prop3D { sprite: SpriteKey; x: number; z: number; solid: boolean; glow: boolean }

/** Decor from the art pack list, at tile centres (puddle decals skipped: they are flat 2D art). */
export function props3d(): Prop3D[] {
  return DECOR.filter(d => !d.decal).map(d => ({ sprite: d.sprite, x: d.x + 0.5, z: d.y + 0.5, solid: !!d.solid, glow: !!d.glow }));
}

export function lamps3d(): Vec2[] { return props3d().filter(p => p.sprite === 'lamp').map(p => ({ x: p.x, z: p.z })); }

/** Landmarks with a small interaction zone around them (the gratitude tree's trunk). */
export function landmarks3d(): Array<Vec2 & { id: string; name: string; radius: number }> {
  return DECOR.filter(d => d.sprite === 'gratitudeTree').map(d => ({ ...tileCentre(d.x, d.y), id: 'gratitude_tree', name: 'Gratitude tree', radius: 1.35 }));
}

/** Benches you can sit on: the seat faces the fountain. */
export function benches3d(): Array<Vec2 & { tx: number; ty: number; facing: number }> {
  return DECOR.filter(d => d.sprite === 'bench').map(d => {
    const c = tileCentre(d.x, d.y);
    return { ...c, tx: d.x, ty: d.y, facing: Math.atan2(FOUNTAIN.x - c.x, FOUNTAIN.z - c.z) };
  });
}

/** Trees on '#' tiles: teal hedge along the border (every other tile), gold inside. */
export function trees3d(): Array<Vec2 & { kind: 'teal' | 'gold' }> {
  const out: Array<Vec2 & { kind: 'teal' | 'gold' }> = [];
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    if (BASE_MAP[y][x] !== '#') continue;
    const border = x === 0 || y === 0 || x === MAP_W - 1 || y === MAP_H - 1;
    if (border) { if (((x === 0 || x === MAP_W - 1) ? y : x) % 2 === 1) continue; out.push({ ...tileCentre(x, y), kind: 'teal' }); }
    else out.push({ ...tileCentre(x, y), kind: 'gold' });
  }
  return out;
}

/** Tiles by ground type, for the merged ground meshes. */
export function tilesOf(ch: string): Array<{ x: number; y: number }> {
  const out: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) if (BASE_MAP[y][x] === ch) out.push({ x, y });
  return out;
}

const SOLID_DECOR = new Set(DECOR.filter(d => d.solid).map(d => `${d.x},${d.y}`));

/** Walkable for the player: open ground, no solid decor, no town object (unless it is the one we may stand on). */
export function walkable(tx: number, ty: number, objectTiles: ReadonlySet<string>): boolean {
  if (!isWalkableTile(tx, ty)) return false;
  const key = `${tx},${ty}`;
  return !SOLID_DECOR.has(key) && !objectTiles.has(key);
}

export const objectTileSet = (items: ReadonlyArray<{ x: number; y: number }>): Set<string> => new Set(items.map(i => `${i.x},${i.y}`));

/** Breadth-first path between tiles (4-neighbour). Returns tile steps after `from`, or null. */
export function findPath(from: { x: number; y: number }, to: { x: number; y: number }, objectTiles: ReadonlySet<string>, maxNodes = MAP_W * MAP_H): Array<{ x: number; y: number }> | null {
  if (from.x === to.x && from.y === to.y) return [];
  if (!walkable(to.x, to.y, objectTiles)) return null;
  const key = (x: number, y: number) => y * MAP_W + x;
  const prev = new Map<number, number>();
  const queue: Array<{ x: number; y: number }> = [from];
  prev.set(key(from.x, from.y), -1);
  let seen = 0;
  while (queue.length && seen++ < maxNodes * 4) {
    const cur = queue.shift()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = cur.x + dx, ny = cur.y + dy, k = key(nx, ny);
      if (prev.has(k) || !walkable(nx, ny, objectTiles)) continue;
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
export function standTileFor(target: { x: number; y: number }, from: { x: number; y: number }, objectTiles: ReadonlySet<string>): { x: number; y: number } | null {
  const candidates = ([[0, 1], [0, -1], [1, 0], [-1, 0]] as const)
    .map(([dx, dy]) => ({ x: target.x + dx, y: target.y + dy }))
    .filter(t => walkable(t.x, t.y, objectTiles))
    .sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y));
  return candidates[0] ?? null;
}

export const SPAWN_3D: Vec2 = tileCentre(SPAWN.x, SPAWN.y);
