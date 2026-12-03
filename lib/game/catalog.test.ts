import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { AVATARS, PLAYABLE_AVATARS, isPlayableAvatar, THEMES, allTownObjects, allAvatarAccessories, allAmbients, FALLBACK_THEME_ID, themeById, OPENING_QUESTION } from './catalog';
import { BASE_MAP, MAP_W, MAP_H, SPAWN, isWalkableTile, houseOrigins, tileAt } from './town';

describe('town map', () => {
  it('is exactly MAP_W × MAP_H', () => {
    expect(BASE_MAP.length).toBe(MAP_H);
    BASE_MAP.forEach((row, i) => expect(row.length, `row ${i}`).toBe(MAP_W));
  });
  it('is fenced by trees and the spawn is open ground', () => {
    expect(BASE_MAP[0].replace(/#/g, '')).toBe('');
    expect(BASE_MAP[MAP_H - 1].replace(/#/g, '')).toBe('');
    expect(isWalkableTile(SPAWN.x, SPAWN.y)).toBe(true);
  });
  it('has 7 houses (the 8th lot is the pond)', () => { expect(houseOrigins()).toHaveLength(7); });
});

describe('playable companions (friends beta)', () => {
  it('a new player may choose exactly Vinyl and Orbit', () => {
    expect(PLAYABLE_AVATARS.map(a => a.name)).toEqual(['Vinyl', 'Orbit']);
    expect(isPlayableAvatar('a01') && isPlayableAvatar('a04')).toBe(true);
    expect(AVATARS.filter(a => !isPlayableAvatar(a.id))).toHaveLength(18);
  });
});

describe('catalog integrity', () => {
  it('ships 20 avatars with portrait + head files', () => {
    expect(AVATARS).toHaveLength(20);
    for (const a of AVATARS) {
      expect(fs.existsSync(path.join(process.cwd(), 'public/game/avatars', `${a.id}.webp`)), a.id).toBe(true);
      expect(fs.existsSync(path.join(process.cwd(), 'public/game/avatars', `h${a.id.slice(1)}.webp`)), a.id).toBe(true);
    }
  });
  it('every town object sits on open ground and no two share a tile', () => {
    const seen = new Set<string>();
    for (const o of allTownObjects()) {
      expect(isWalkableTile(o.x, o.y), `${o.id} at ${o.x},${o.y}`).toBe(true);
      expect(o.x !== SPAWN.x || o.y !== SPAWN.y, `${o.id} on spawn`).toBe(true);
      const key = `${o.x},${o.y}`;
      expect(seen.has(key), `${o.id} overlaps at ${key}`).toBe(false);
      seen.add(key);
    }
  });
  it('wall items sit next to a house wall and water items next to the pond', () => {
    const houses = houseOrigins();
    for (const o of allTownObjects()) {
      if (o.place === 'wall') expect(houses.some(h => ((o.x === h.x + 3 || o.x === h.x - 1) && o.y >= h.y && o.y <= h.y + 2) || ((o.y === h.y + 3 || o.y === h.y - 1) && o.x >= h.x && o.x <= h.x + 2)), `${o.id} next to a house`).toBe(true);
      if (o.place === 'water') expect([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => tileAt(o.x + dx, o.y + dy) === '~'), `${o.id} next to the pond`).toBe(true);
    }
    expect(allTownObjects().filter(o => o.place === 'wall').map(o => o.id).sort()).toEqual(['tw_hoop', 'tw_mural']);
  });
  it('item ids are globally unique and every theme has avatar + town + ambient + follow-ups', () => {
    const ids = [...allTownObjects(), ...allAvatarAccessories(), ...allAmbients()].map(i => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of THEMES) {
      expect(t.avatar.length, t.id).toBeGreaterThanOrEqual(2);
      expect(t.town.length, t.id).toBeGreaterThanOrEqual(2);
      expect(t.ambient.length, t.id).toBeGreaterThanOrEqual(1);
      expect(t.followUps.length, t.id).toBeGreaterThanOrEqual(3);
      for (const q of t.followUps) expect(q.endsWith('?'), q).toBe(true);
    }
    expect(themeById(FALLBACK_THEME_ID)).toBeDefined();
  });
  it('the opening question is the one from the brief', () => {
    expect(OPENING_QUESTION.text).toBe("What's something you used to love doing that you want to get back to?");
  });
  it('no keyword is shared between two themes (ambiguous classification)', () => {
    const owner = new Map<string, string>();
    for (const t of THEMES) for (const k of t.keywords) {
      expect(owner.get(k), `"${k}" in ${owner.get(k)} and ${t.id}`).toBeUndefined();
      owner.set(k, t.id);
    }
  });
});
