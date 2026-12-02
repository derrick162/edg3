/**
 * Zone3 — the pond game (Lily-pad hop). Pure rules, client-safe: level shapes, where the pads are
 * at any moment, the landing check and the energy for a run. The canvas game
 * (app/game/PondGame.tsx) renders these rules; the API route (app/api/game/pond, through
 * lib/game/pondRun.ts) banks the energy once a day.
 *
 * One run = up to 10 pond crossings (levels) with 3 lives. Each level crossed earns 1 ⚡, so
 * finishing level 10 earns 10. The first run of the day that crosses at least one level banks
 * the day's ⚡; every run after that is practice.
 */

export const POND_GOAL_ID = 'minigame:pond';
export const POND_MAX_LEVEL = 10;
export const POND_LIVES = 3;
/** Playfield width in tiles; pads wrap around it, so one is always on its way. */
export const POND_COLS = 9;

export interface PondRow {
  /** tiles per second */
  speed: number;
  dir: 1 | -1;
  /** pad length in tiles */
  padLen: number;
  /** pads in the row (evenly spaced around the wrap) */
  pads: number;
  /** starting offset in tiles */
  offset: number;
}

export interface PondLevelDef { level: number; rows: PondRow[] }

/** Deterministic 0..1 from a seed, so a level always looks the same. */
function rand01(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Level 1 is a stroll; level 10 is fast, long and narrow. Rows 4 → 7, speed up, pads shrink. */
export function pondLevel(level: number): PondLevelDef {
  const l = Math.min(Math.max(1, Math.floor(level)), POND_MAX_LEVEL);
  const rowCount = l <= 3 ? 4 : l <= 6 ? 5 : l <= 9 ? 6 : 7;
  const rows: PondRow[] = [];
  for (let r = 0; r < rowCount; r++) {
    rows.push({
      speed: 0.75 + (l - 1) * 0.17 + rand01(l * 31 + r) * 0.35,
      dir: r % 2 === 0 ? 1 : -1,
      padLen: Math.max(1.35, 2.1 - (l - 1) * 0.085),
      pads: l >= 7 ? 2 : 3,
      offset: rand01(l * 97 + r * 7) * POND_COLS,
    });
  }
  return { level: l, rows };
}

/** Pad centres of one row at time t, each wrapped into [0, POND_COLS). */
export function padCentres(row: PondRow, t: number): number[] {
  const spacing = POND_COLS / row.pads;
  const out: number[] = [];
  for (let i = 0; i < row.pads; i++) {
    let x = (row.offset + i * spacing + row.dir * row.speed * t) % POND_COLS;
    if (x < 0) x += POND_COLS;
    out.push(x);
  }
  return out;
}

/** Wrapped distance between two x positions on the playfield. */
export function wrapDist(a: number, b: number): number {
  const d = Math.abs(a - b) % POND_COLS;
  return Math.min(d, POND_COLS - d);
}

/** The index of the pad under x (with a little landing grace), or null = water. */
export function padAt(row: PondRow, t: number, x: number, grace = 0.35): number | null {
  const centres = padCentres(row, t);
  for (let i = 0; i < centres.length; i++) {
    if (wrapDist(x, centres[i]) <= row.padLen / 2 + grace) return i;
  }
  return null;
}

/** ⚡ for a run: 1 per level crossed, up to 10. */
export function pondEnergy(levelsCompleted: number): number {
  if (typeof levelsCompleted !== 'number' || !Number.isFinite(levelsCompleted)) return 0;
  return Math.min(POND_MAX_LEVEL, Math.max(0, Math.floor(levelsCompleted)));
}
