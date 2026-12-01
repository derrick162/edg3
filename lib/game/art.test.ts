import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { DECOR, SPRITE_FILES, TERRAIN_FILES, buildings, solidDecorTiles, terrainFor, WORKSHOP_HOUSE_INDEX, OPTIONAL_SPRITE_FILES } from './art';
import { allTownObjects, townObjectById } from './catalog';
import { isWalkableTile, SPAWN, houseOrigins, BASE_MAP } from './town';

describe('plaza art pack', () => {
  it('every referenced file exists in public/', () => {
    const optional = new Set<string>(OPTIONAL_SPRITE_FILES.map(k => SPRITE_FILES[k]));
    for (const f of [...Object.values(SPRITE_FILES), ...Object.values(TERRAIN_FILES)]) {
      if (optional.has(f)) continue; // dropped in by Derrick (gratitude tree); absent = not drawn, never broken
      expect(fs.existsSync(path.join(process.cwd(), 'public', f)), f).toBe(true);
    }
  });
  it('maps map characters to terrain textures', () => {
    expect(terrainFor('=')).toBe('path'); expect(terrainFor('P')).toBe('plaza'); expect(terrainFor('F')).toBe('plaza');
    expect(terrainFor('~')).toBe('water'); expect(terrainFor('.')).toBe('grass'); expect(terrainFor('H')).toBe('grass'); expect(terrainFor('#')).toBe('grass');
  });
  it('assigns a building sprite to every V1 house and the workshop is the top-right one', () => {
    const b = buildings();
    expect(b).toHaveLength(houseOrigins().length);
    const ws = b[WORKSHOP_HOUSE_INDEX];
    expect(ws.sprite).toBe('workshop');
    expect(ws).toMatchObject({ x: 21, y: 2, isWorkshop: true });
    expect(b.filter(x => x.isWorkshop)).toHaveLength(1);
  });
  it('the record player spawns just outside the workshop, on open ground', () => {
    const rp = townObjectById('tw_record_player')!;
    expect(rp).toMatchObject({ x: 24, y: 5 });
    expect(isWalkableTile(rp.x, rp.y)).toBe(true);
  });
  it('decor sits on open ground and never on a catalog object tile, the spawn, or another decor tile', () => {
    const objects = new Set(allTownObjects().map(o => `${o.x},${o.y}`));
    const seen = new Set<string>();
    for (const d of DECOR) {
      const key = `${d.x},${d.y}`;
      expect(isWalkableTile(d.x, d.y), `${d.sprite} at ${key} not on open ground`).toBe(true);
      expect(objects.has(key), `${d.sprite} at ${key} collides with a catalog object`).toBe(false);
      expect(key === `${SPAWN.x},${SPAWN.y}`, `${d.sprite} on the spawn`).toBe(false);
      expect(seen.has(key), `two decor at ${key}`).toBe(false);
      seen.add(key);
      expect(d.w).toBeGreaterThan(0);
      expect(!!d.decal && !!d.solid, 'a decal is never solid').toBe(false);
    }
  });
  it('keeps the cross paths clear: no solid decor on a path tile', () => {
    for (const t of solidDecorTiles()) expect(BASE_MAP[t.y][t.x], `solid decor on path at ${t.x},${t.y}`).not.toBe('=');
  });
});
