import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { AVATARS, THEMES, allTownObjects, allAvatarAccessories, allAmbients, FALLBACK_THEME_ID, themeById, OPENING_QUESTION } from './catalog';
import { BASE_MAP, MAP_W, MAP_H, SPAWN, isWalkableTile, houseOrigins } from './town';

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
