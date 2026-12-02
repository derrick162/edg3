/**
 * Zone3 — garden growth, the pure part (client-safe): the stage for a planting timestamp and the frame for a stage.
 * One frame per elapsed 24 h from planting: Day 1 at planting … Day 10 after nine full days, then stays in bloom.
 */
export const GARDEN_DAYS = 10;
export const GARDEN_TILE = { x: 2, y: 6 };   // the lawn just left of the home's front door (door tile is (4,5)); clear of the gratitude tree's canopy

export function frameUrl(stage: number): string { return `/game/art/garden/garden-day-${String(Math.min(GARDEN_DAYS, Math.max(1, stage))).padStart(2, '0')}.png`; }

/** Growth stage (1…10) for a planting time, or 0 when nothing is planted. `now` is injectable for checks. */
export function stageFor(plantedAt: string | null | undefined, now: Date = new Date()): number {
  if (!plantedAt) return 0;
  const t = Date.parse(plantedAt.includes('T') ? plantedAt : plantedAt.replace(' ', 'T') + 'Z');
  if (Number.isNaN(t)) return 1;
  const days = Math.floor((now.getTime() - t) / 86_400_000);
  return Math.min(GARDEN_DAYS, Math.max(1, days + 1));
}
