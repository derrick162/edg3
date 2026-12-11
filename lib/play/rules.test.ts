import { describe, it, expect } from 'vitest';
import { CATALOG } from './catalog';
import { ITEMS, FOCUSES, itemById } from './items';
import {
  swipesBack, GUARANTEED_MATCHES, tierFor, chatTrustGain, CHAT_TRUST_PER_DAY, giftMatch, giftTrustGain, GIFTS_COUNTED_PER_DAY,
  mentionedPrefs, rollLoot, checkCreator, randomPrefs, missionMs, giftReaction,
} from './rules';

describe('catalog', () => {
  it('every settler is an adult with a unique id and real preferences', () => {
    const ids = new Set<string>();
    for (const ch of CATALOG) {
      expect(ch.age).toBeGreaterThanOrEqual(21);
      expect(ids.has(ch.id)).toBe(false); ids.add(ch.id);
      for (const id of [ch.prefs.favorite, ...ch.prefs.likes, ...ch.prefs.dislikes]) expect(itemById(id), `${ch.name}: ${id}`).toBeTruthy();
      expect(ch.prefs.dislikes).not.toContain(ch.prefs.favorite);
      expect(ch.tags.length).toBeGreaterThan(0);
    }
    expect(CATALOG.filter((c) => c.gender === 'woman').length).toBeGreaterThanOrEqual(6);
    expect(CATALOG.filter((c) => c.gender === 'man').length).toBeGreaterThanOrEqual(6);
  });
  it('items have unique ids and no currency', () => {
    expect(new Set(ITEMS.map((i) => i.id)).size).toBe(ITEMS.length);
    expect(ITEMS.some((i) => /gold|silver|gem|coin/.test(i.id))).toBe(false);
  });
});

describe('matching', () => {
  it('the first right swipes always connect', () => {
    const picky = { id: 'c:x', pickiness: 100 };
    for (let n = 0; n < GUARANTEED_MATCHES; n++) expect(swipesBack(1, picky, n)).toBe(true);
    expect(swipesBack(1, picky, GUARANTEED_MATCHES)).toBe(false);
  });
  it('is fixed per player and character', () => {
    const ch = { id: 'c:mara', pickiness: 50 };
    expect(swipesBack(7, ch, 10)).toBe(swipesBack(7, ch, 10));
  });
});

describe('trust', () => {
  it('tiers', () => {
    expect(tierFor(0).name).toBe('Just met');
    expect(tierFor(20).name).toBe('Friendly');
    expect(tierFor(80).name).toBe('Devoted');
  });
  it('chatting counts real messages, up to a daily cap', () => {
    expect(chatTrustGain('hi', 0)).toBe(0);
    expect(chatTrustGain('how was your day', 0)).toBe(1);
    expect(chatTrustGain('how was your day', CHAT_TRUST_PER_DAY)).toBe(0);
  });
  it('gifts score by fit, and stop counting after a few a day', () => {
    const prefs = { favorite: 'seeds', likes: ['sunfruit'], dislikes: ['energy_cell'] };
    expect(giftMatch(prefs, 'seeds')).toBe('favorite');
    expect(giftMatch(prefs, 'sunfruit')).toBe('like');
    expect(giftMatch(prefs, 'energy_cell')).toBe('dislike');
    expect(giftMatch(prefs, 'rope')).toBe('neutral');
    expect(giftTrustGain('favorite', 0)).toBeGreaterThan(giftTrustGain('like', 0));
    expect(giftTrustGain('dislike', 0)).toBeLessThan(0);
    expect(giftTrustGain('favorite', GIFTS_COUNTED_PER_DAY)).toBe(0);
  });
  it('a gift reaction names the item', () => {
    expect(giftReaction(itemById('seeds')!, 'favorite', 3)).toMatch(/seed packet/i);
  });
});

describe('learning preferences from chat', () => {
  const prefs = { favorite: 'coffee', likes: ['novel'], dislikes: ['river_fish'] };
  it('finds their own tastes in a reply', () => {
    expect(mentionedPrefs('honestly I live on coffee. and I hate fish, sorry', prefs).sort()).toEqual(['coffee', 'river_fish']);
    expect(mentionedPrefs('Reading books by the lantern is my thing', prefs)).toEqual(['novel']);
  });
  it('ignores things that are not theirs and words inside other words', () => {
    expect(mentionedPrefs('I love tea', prefs)).toEqual([]);
    expect(mentionedPrefs('selfish', prefs)).toEqual([]);
  });
});

describe('missions', () => {
  it('come back at once unless a wait is configured', () => {
    delete process.env.Z3_MISSION_SECONDS;
    expect(missionMs()).toBe(0);
    process.env.Z3_MISSION_SECONDS = '14400';
    expect(missionMs()).toBe(14400 * 1000);
    delete process.env.Z3_MISSION_SECONDS;
  });
  it('loot is fixed per mission, mostly from the focus, and companions add finds', () => {
    for (const f of FOCUSES) {
      const a = rollLoot(42, f.id, []);
      expect(rollLoot(42, f.id, [])).toEqual(a);
      const inFocus = a.filter((l) => f.categories.includes(itemById(l.itemId)!.category)).reduce((s, l) => s + l.qty, 0);
      expect(inFocus).toBeGreaterThanOrEqual(4);
    }
    const alone = rollLoot(9, 'forage', []).reduce((s, l) => s + l.qty, 0);
    const together = rollLoot(9, 'forage', [{ id: 'c:mara', name: 'Mara', trust: 90 }]);
    expect(together.reduce((s, l) => s + l.qty, 0)).toBeGreaterThan(alone);
    expect(together.some((l) => l.foundBy === 'Mara')).toBe(true);
  });
});

describe('character creator', () => {
  const ok = { name: 'Aurora', age: 25, gender: 'woman', looks: 'long silver hair, dark eyes, freckles', personality: 'playful' };
  it('accepts an original adult', () => {
    expect(checkCreator(ok).ok).toBe(true);
  });
  it('refuses anyone under 18', () => {
    expect(checkCreator({ ...ok, age: 17 }).ok).toBe(false);
    expect(checkCreator({ ...ok, age: '16' }).ok).toBe(false);
  });
  it('refuses descriptions that point at a minor', () => {
    for (const looks of ['looks like a teen with braces', 'schoolgirl uniform and pigtails', 'petite, young-looking, childlike face']) {
      expect(checkCreator({ ...ok, looks }).ok, looks).toBe(false);
    }
  });
  it('refuses real or famous likenesses', () => {
    for (const looks of ['looks like a famous actress', 'celebrity lookalike, blonde', 'exactly like my ex, brown hair']) {
      expect(checkCreator({ ...ok, looks }).ok, looks).toBe(false);
    }
  });
  it('hidden preferences are four different items', () => {
    const p = randomPrefs(123);
    expect(new Set([p.favorite, ...p.likes, ...p.dislikes]).size).toBe(4);
  });
});
