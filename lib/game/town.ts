/**
 * Edg3 Game — the base town map. Pure data, client-safe.
 *
 * ASCII tiles (32 × 22):
 *   # tree (solid)     H house (solid)     ~ water (solid)
 *   . grass            = path               P plaza stone     F fountain (solid)
 *
 * Town objects from the catalog are placed on top at their (x, y) tile; they become solid when
 * present. A test asserts every row is exactly MAP_W wide and every catalog object sits on open ground.
 */

export const TILE = 32;
export const MAP_W = 32;
export const MAP_H = 22;

export const BASE_MAP: readonly string[] = [
  '################################',
  '#..............==..............#',
  '#..HHH..HHH....==....HHH..HHH..#',
  '#..HHH..HHH....==....HHH..HHH..#',
  '#..HHH..HHH....==....HHH..HHH..#',
  '#..............==..............#',
  '#..............==..............#',
  '#.........PPPPPPPPPPPP.........#',
  '#.........PPPPPPPPPPPP.........#',
  '#.........PPPPPFFPPPPP.........#',
  '#==============FF==============#',
  '#==============FF==============#',
  '#.........PPPPPPPPPPPP.........#',
  '#.........PPPPPPPPPPPP.........#',
  '#..............==..........~~~.#',
  '#..............==.........~~~~.#',
  '#..HHH..HHH....==....HHH..~~~~.#',
  '#..HHH..HHH....==....HHH...~~..#',
  '#..HHH..HHH....==....HHH.......#',
  '#...........#..==..............#',
  '#..............==..............#',
  '################################',
];

/** Where the avatar first appears (tile coords) — just below the fountain on the main path. */
export const SPAWN = { x: 15, y: 12 };

export type TileChar = '#' | 'H' | '~' | '.' | '=' | 'P' | 'F';

export function tileAt(x: number, y: number, rows: readonly string[] = BASE_MAP): TileChar {
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return '#';
  return rows[y][x] as TileChar;
}

export function isOpenGround(ch: string): boolean {
  return ch === '.' || ch === '=' || ch === 'P';
}

export function isWalkableTile(x: number, y: number, rows: readonly string[] = BASE_MAP): boolean {
  return isOpenGround(tileAt(x, y, rows));
}

/** Top-left tiles of each 3×3 house, derived from the map (used by the renderer for roofs/doors). */
export function houseOrigins(rows: readonly string[] = BASE_MAP): Array<{ x: number; y: number }> {
  const out: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      if (tileAt(x, y, rows) === 'H' && tileAt(x - 1, y, rows) !== 'H' && tileAt(x, y - 1, rows) !== 'H') out.push({ x, y });
    }
  }
  return out;
}
