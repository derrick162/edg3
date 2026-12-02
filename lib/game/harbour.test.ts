/**
 * Zone3 — the Harbour: a valid 32×22 town the shared layout helpers can walk.
 */
import { describe, it, expect } from 'vitest';
import { HARBOUR, HARBOUR_MAP, doorGreeting } from './harbour';
import { MAP_W, MAP_H, houseOrigins } from './town';
import { buildings3d, doorTile, walkable, findPath, spawn3d, benches3d, props3d, trees3d, tilesOf } from './layout3d';

describe('harbour', () => {
  it('is a 32×22 map with three homes whose doors open onto walkable ground', () => {
    expect(HARBOUR_MAP).toHaveLength(MAP_H); for (const r of HARBOUR_MAP) expect(r).toHaveLength(MAP_W);
    expect(houseOrigins(HARBOUR_MAP)).toHaveLength(3);
    const b = buildings3d(HARBOUR); expect(b.map(x => x.resident)).toEqual(['a10', 'a12', 'a19']); expect(b.some(x => x.isWorkshop)).toBe(false);
    const none = new Set<string>();
    for (const x of b) { const d = doorTile(x); expect(walkable(d.x, d.y, none, HARBOUR), `door ${d.x},${d.y}`).toBe(true); }
  });
  it('the spawn is on the boardwalk and every door is reachable from it; the sea is below the boardwalk', () => {
    const s = spawn3d(HARBOUR); const none = new Set<string>();
    expect(walkable(Math.floor(s.x), Math.floor(s.z), none, HARBOUR)).toBe(true);
    for (const x of buildings3d(HARBOUR)) { const d = doorTile(x); expect(findPath({ x: Math.floor(s.x), y: Math.floor(s.z) }, d, none, undefined, HARBOUR), `path to ${d.x},${d.y}`).not.toBeNull(); }
    expect(tilesOf('~', HARBOUR).length).toBeGreaterThan(150); expect(HARBOUR.water).toBe('sea'); expect(HARBOUR.fountain).toBeNull();
    expect(benches3d(HARBOUR)).toHaveLength(3); expect(props3d(HARBOUR).filter(p => p.sprite === 'lamp')).toHaveLength(5); expect(trees3d(HARBOUR).some(t => t.kind === 'gold')).toBe(true);
    for (const p of props3d(HARBOUR)) expect(HARBOUR.rows[Math.floor(p.z)][Math.floor(p.x)], `${p.sprite} at ${p.x},${p.z}`).toMatch(/[.P]/);
  });
  it('residents greet in their own manner', () => {
    expect(doorGreeting('Tide', ['serene', 'deep', 'watchful'], 'Derrick')).toContain('Derrick');
    expect(doorGreeting('Nobody', [], 'Derrick')).toContain('Hey, Derrick');
  });
});
