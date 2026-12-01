/**
 * Edg3 Game — generated item art: cache, dedupe and silent fallback (real in-memory DB, generator mocked).
 */
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH;
const ORIGINAL_KEY = process.env.OPENAI_API_KEY;
process.env.DB_PATH = ':memory:';
delete process.env.OPENAI_API_KEY;

const { getDb, gameQueries } = await import('../db');
const { ensureItemArt, forgetItemArt, hasHandMadeArt, itemArtPrompt, defaultImageGen } = await import('./itemArt');
const { townObjectById } = await import('./catalog');

afterAll(() => { process.env.DB_PATH = ORIGINAL_DB_PATH; if (ORIGINAL_KEY) process.env.OPENAI_API_KEY = ORIGINAL_KEY; });
beforeEach(() => { getDb().prepare('DELETE FROM game_item_art').run(); });

const PNG = Buffer.from('89504e470d0a1a0a', 'hex');

describe('ensureItemArt', () => {
  it('generates once, stores the bytes, and serves the cache afterwards', async () => {
    const gen = vi.fn(async () => PNG);
    const first = await ensureItemArt('tw_food_cart', gen);
    expect(first?.mime).toBe('image/png'); expect(first?.bytes.equals(PNG)).toBe(true);
    const second = await ensureItemArt('tw_food_cart', gen);
    expect(second?.bytes.equals(PNG)).toBe(true);
    expect(gen).toHaveBeenCalledTimes(1);
    expect(gameQueries.getItemArt('tw_food_cart')?.model).toBe('gpt-image-1');
  });
  it('shares one request between concurrent callers', async () => {
    let resolve!: (b: Buffer) => void;
    const gen = vi.fn(() => new Promise<Buffer>(r => { resolve = r; }));
    const a = ensureItemArt('tw_easel', gen), b = ensureItemArt('tw_easel', gen);
    resolve(PNG);
    expect((await a)?.bytes.equals(PNG)).toBe(true); expect((await b)?.bytes.equals(PNG)).toBe(true);
    expect(gen).toHaveBeenCalledTimes(1);
  });
  it('skips objects that already have pack art, unknown ids, and the default generator without a key', async () => {
    const gen = vi.fn(async () => PNG);
    expect(hasHandMadeArt('recordPlayer')).toBe(true);
    expect(await ensureItemArt('tw_record_player', gen)).toBeNull();
    expect(await ensureItemArt('tw_nope', gen)).toBeNull();
    expect(gen).not.toHaveBeenCalled();
    expect(await ensureItemArt('tw_mural')).toBeNull(); // defaultImageGen, no OPENAI_API_KEY
    expect(await defaultImageGen('x')).toBeNull();
  });
  it('a failing or empty generator leaves no row and never throws', async () => {
    expect(await ensureItemArt('tw_mural', vi.fn(async () => { throw new Error('boom'); }))).toBeNull();
    expect(await ensureItemArt('tw_mural', vi.fn(async () => null))).toBeNull();
    expect(gameQueries.getItemArt('tw_mural')).toBeUndefined();
  });
  it('forgetItemArt makes the next call regenerate', async () => {
    const gen = vi.fn(async () => PNG);
    await ensureItemArt('tw_hoop', gen); forgetItemArt('tw_hoop'); await ensureItemArt('tw_hoop', gen);
    expect(gen).toHaveBeenCalledTimes(2);
  });
  it('the prompt carries the object, the plaza look and a transparent background', () => {
    const p = itemArtPrompt(townObjectById('tw_campfire')!);
    expect(p).toMatch(/campfire/); expect(p).toMatch(/Blue-hour/); expect(p).toMatch(/Transparent background/); expect(p).toMatch(/No people, no text/);
  });
});
