/**
 * Edg3 Game — the plaza art pack (2026-12-01, "cozy futuristic town at blue hour").
 *
 * Pure data + a client-only loader. Files live in public/game/art/{terrain,sprites}. Terrain
 * textures are 512×512 repeats (one texture covers a 4×4 tile block). Sprites are trimmed PNGs of
 * differing sizes, drawn bottom-centre anchored and scaled to a width in tiles.
 *
 * DECOR is cosmetic dressing placed around the V1 map (paths, plaza, houses and pond unchanged).
 * Solid decor adds a tile to the collision map; a test asserts no decor shares a tile with a
 * catalog object, the spawn, or a non-walkable tile.
 */
import { houseOrigins } from './town';

export const SPRITE_FILES = {
  home: '/game/art/sprites/home.png',
  cafe: '/game/art/sprites/cafe.png',
  workshop: '/game/art/sprites/workshop.png',
  fountain: '/game/art/sprites/fountain.png',
  treeTeal: '/game/art/sprites/tree-teal.png',
  treeGold: '/game/art/sprites/tree-gold.png',
  lamp: '/game/art/sprites/lamp.png',
  bench: '/game/art/sprites/bench.png',
  planterGrass: '/game/art/sprites/planter-grass.png',
  planterBlue: '/game/art/sprites/planter-blue.png',
  signpost: '/game/art/sprites/signpost.png',
  recordPlayer: '/game/art/sprites/record-player.png',
  headphones: '/game/art/sprites/headphones.png',
  bollard: '/game/art/sprites/bollard.png',
  railing: '/game/art/sprites/railing.png',
  puddle: '/game/art/sprites/puddle.png',
  // the gratitude tree (Derrick's render): an upright cutout in the square, bottom-centre of the roots on the tile
  gratitudeTree: '/game/art/sprites/gratitude-tree.png',
  garden: '/game/art/garden/garden-day-01.png',   // the bed's frames live in /game/art/garden (one per growth day); drawn by the 3D town only
  mailbox: '/game/art/sprites/mailbox.png',        // no file: the 3D town builds the mailbox as geometry and the 2D town draws its own (lib/game/mailbox.ts)
} as const;

export const TERRAIN_FILES = {
  grass: '/game/art/terrain/grass.png',
  path: '/game/art/terrain/path.png',
  plaza: '/game/art/terrain/plaza.png',
  water: '/game/art/terrain/water.png',
} as const;

export type SpriteKey = keyof typeof SPRITE_FILES;
/** Sprites whose file is dropped in by Derrick rather than shipped with the repo (missing = not drawn). */
export const OPTIONAL_SPRITE_FILES: SpriteKey[] = ['gratitudeTree', 'garden', 'mailbox'];
export type TerrainKey = keyof typeof TERRAIN_FILES;

/** Which terrain texture a map character gets. Houses and border trees sit on grass. */
export function terrainFor(ch: string): TerrainKey {
  if (ch === '=') return 'path';
  if (ch === 'P' || ch === 'F') return 'plaza';
  if (ch === '~') return 'water';
  return 'grass';
}

/** Building sprite per house, in houseOrigins() order (row-major). Index 2 = the top-right workshop. */
export const BUILDING_SPRITES: SpriteKey[] = ['home', 'cafe', 'workshop', 'home', 'cafe', 'home', 'cafe'];
export const WORKSHOP_HOUSE_INDEX = 2;

export function buildings(): Array<{ sprite: SpriteKey; x: number; y: number; isWorkshop: boolean }> {
  return houseOrigins().map((h, i) => ({ sprite: BUILDING_SPRITES[i % BUILDING_SPRITES.length], x: h.x, y: h.y, isWorkshop: i === WORKSHOP_HOUSE_INDEX }));
}

export interface Decor {
  sprite: SpriteKey;
  /** Tile the sprite's base sits on (bottom-centre anchor at the tile's bottom-centre). */
  x: number; y: number;
  /** Rendered width in tiles. */
  w: number;
  /** Adds this tile to the collision map. */
  solid?: boolean;
  /** Flat decal drawn under everything that moves (puddles). */
  decal?: boolean;
  /** Draw a warm light at the sprite's head (lamps). */
  glow?: boolean;
}

export const DECOR: Decor[] = [
  // plaza corners
  { sprite: 'planterGrass', x: 10, y: 7, w: 1.5, solid: true },
  { sprite: 'planterGrass', x: 21, y: 7, w: 1.5, solid: true },
  { sprite: 'planterGrass', x: 10, y: 13, w: 1.5, solid: true },
  { sprite: 'planterGrass', x: 21, y: 13, w: 1.5, solid: true },
  // lamps at the four path entrances to the plaza + beside the café
  { sprite: 'lamp', x: 14, y: 6, w: 0.75, solid: true, glow: true },
  { sprite: 'lamp', x: 17, y: 6, w: 0.75, solid: true, glow: true },
  { sprite: 'lamp', x: 14, y: 14, w: 0.75, solid: true, glow: true },
  { sprite: 'lamp', x: 17, y: 14, w: 0.75, solid: true, glow: true },
  { sprite: 'lamp', x: 7, y: 5, w: 0.75, solid: true, glow: true },
  { sprite: 'lamp', x: 11, y: 5, w: 0.75, solid: true, glow: true },
  // benches beside the fountain, off the cross-path
  { sprite: 'bench', x: 13, y: 9, w: 1.7, solid: true },
  { sprite: 'bench', x: 18, y: 12, w: 1.7, solid: true },
  // the gratitude tree: on the lawn just north-east of the square, facing the plaza. One solid tile at the trunk.
  { sprite: 'gratitudeTree', x: 6, y: 8, w: 4.8, solid: true },
  { sprite: 'garden', x: 2, y: 6, w: 1.6, solid: true },   // the raised bed by the home's door; grows after Milestones → Your garden opens   // the open west lawn above the path (Derrick's pick)
  { sprite: 'mailbox', x: 2, y: 8, w: 0.7, solid: true },  // the mailbox on the front lawn, left of the garden, clear of the tree's crown; appears after Milestones → A friend leaves something at your door (MAILBOX_TILE)
  // café frontage + a bench alcove accent
  { sprite: 'planterBlue', x: 8, y: 5, w: 1.4, solid: true },
  { sprite: 'planterBlue', x: 27, y: 6, w: 1.4, solid: true },
  // a blank signpost at the bottom-left junction
  { sprite: 'signpost', x: 13, y: 14, w: 1.1, solid: true },
  // pond edge: gold trees (the brass railings read as a fence from overhead; the earth bank marks the edge now)
  { sprite: 'treeGold', x: 30, y: 14, w: 2.2, solid: true },
  { sprite: 'treeGold', x: 29, y: 18, w: 2.2, solid: true },
  // gold trees at building corners
  { sprite: 'treeGold', x: 7, y: 1, w: 2.2, solid: true },
  { sprite: 'treeGold', x: 20, y: 1, w: 2.2, solid: true },
  { sprite: 'treeGold', x: 12, y: 5, w: 2.2, solid: true },
  { sprite: 'treeGold', x: 2, y: 14, w: 2.2, solid: true },
  { sprite: 'treeGold', x: 25, y: 20, w: 2.2, solid: true },
  // walkable puddle decals beside paths
  { sprite: 'puddle', x: 6, y: 9, w: 1.6, decal: true },
  { sprite: 'puddle', x: 24, y: 12, w: 1.6, decal: true },
  { sprite: 'puddle', x: 17, y: 17, w: 1.6, decal: true },
  { sprite: 'puddle', x: 10, y: 19, w: 1.6, decal: true },
];

export function solidDecorTiles(): Array<{ x: number; y: number }> {
  return DECOR.filter(d => d.solid).map(d => ({ x: d.x, y: d.y }));
}

export type ArtImages = { sprites: Partial<Record<SpriteKey, HTMLImageElement>>; terrain: Partial<Record<TerrainKey, HTMLImageElement>> };

/** Load every image; resolves when all have settled (a missing file just leaves its key undefined). */
export function loadArt(): Promise<ArtImages> {
  const load = (src: string) => new Promise<HTMLImageElement | undefined>(resolve => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(undefined);
    img.src = src;
  });
  const out: ArtImages = { sprites: {}, terrain: {} };
  const jobs: Promise<void>[] = [];
  for (const [k, src] of Object.entries(SPRITE_FILES)) jobs.push(load(src).then(img => { if (img) out.sprites[k as SpriteKey] = img; }));
  for (const [k, src] of Object.entries(TERRAIN_FILES)) jobs.push(load(src).then(img => { if (img) out.terrain[k as TerrainKey] = img; }));
  return Promise.all(jobs).then(() => out);
}

/** Draw a sprite bottom-centre anchored at (cx, baseY), scaled to widthPx keeping its aspect. Returns the drawn height. */
export function drawSprite(ctx: CanvasRenderingContext2D, img: HTMLImageElement, cx: number, baseY: number, widthPx: number): number {
  const h = widthPx * (img.naturalHeight / img.naturalWidth);
  ctx.drawImage(img, cx - widthPx / 2, baseY - h, widthPx, h);
  return h;
}
