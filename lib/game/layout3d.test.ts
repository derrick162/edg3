import { describe, it, expect } from 'vitest';
import { buildings3d, workshop3d, props3d, lamps3d, benches3d, trees3d, tilesOf, walkable, findPath, standTileFor, objectTileSet, FOUNTAIN, SPAWN_3D } from './layout3d';
import { houseOrigins, isWalkableTile, SPAWN, BASE_MAP } from './town';
import { townObjectById } from './catalog';

describe('3D layout derives from the tile map', () => {
  it('one building per house footprint; the workshop is the top-right one and index 0 is the player\'s home', () => {
    const b = buildings3d();
    expect(b).toHaveLength(houseOrigins().length);
    expect(workshop3d()).toMatchObject({ kind: 'workshop', tx: 21, ty: 2, cx: 22.5, cz: 3.5 });
    expect(b[0]).toMatchObject({ kind: 'home', isPlayersHome: true, faces: 'south' });
    expect(b.filter(x => x.isWorkshop)).toHaveLength(1);
    for (const x of b) expect(BASE_MAP[x.ty][x.tx]).toBe('H');
  });
  it('fountain sits on the F block, lamps/benches/trees land on their 2D tiles', () => {
    expect(tilesOf('F').every(t => Math.abs(t.x + 0.5 - FOUNTAIN.x) <= 1 && Math.abs(t.y + 0.5 - FOUNTAIN.z) <= 1.5)).toBe(true);
    expect(lamps3d()).toHaveLength(6);
    expect(benches3d()).toHaveLength(2);
    expect(props3d().some(p => p.sprite === 'puddle')).toBe(false);
    expect(trees3d().length).toBeGreaterThan(40);
    expect(trees3d().every(t => BASE_MAP[Math.floor(t.z)][Math.floor(t.x)] === '#')).toBe(true);
    expect(SPAWN_3D).toEqual({ x: SPAWN.x + 0.5, z: SPAWN.y + 0.5 });
  });
  it('walkable respects ground, solid decor and object tiles', () => {
    expect(walkable(SPAWN.x, SPAWN.y, new Set())).toBe(true);
    expect(walkable(14, 6, new Set())).toBe(false); // lamp
    expect(walkable(15, 9, new Set())).toBe(false); // fountain
    expect(walkable(24, 5, new Set(['24,5']))).toBe(false); // record player present
    expect(walkable(24, 5, new Set())).toBe(true);
  });
  it('finds a path from the spawn to beside the record player and ends adjacent to it', () => {
    const rp = townObjectById('tw_record_player')!;
    const objects = objectTileSet([rp]);
    const stand = standTileFor(rp, SPAWN, objects)!;
    expect(stand).not.toBeNull();
    expect(Math.abs(stand.x - rp.x) + Math.abs(stand.y - rp.y)).toBe(1);
    const path = findPath(SPAWN, stand, objects)!;
    expect(path).not.toBeNull();
    expect(path[path.length - 1]).toEqual(stand);
    for (const step of path) expect(isWalkableTile(step.x, step.y)).toBe(true);
    for (let i = 1; i < path.length; i++) expect(Math.abs(path[i].x - path[i - 1].x) + Math.abs(path[i].y - path[i - 1].y)).toBe(1);
  });
  it('returns an empty path for the same tile and null for an unreachable one', () => {
    expect(findPath(SPAWN, SPAWN, new Set())).toEqual([]);
    expect(findPath(SPAWN, { x: 0, y: 0 }, new Set())).toBeNull();
  });
});
