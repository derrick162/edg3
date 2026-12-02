/**
 * Zone3 — the avatar's reflection on an item: prompt shape, fallback without a key, model text cached
 * (encrypted) on the row, owner scoping.
 */
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH;
const ORIGINAL_KEY = process.env.DATA_ENCRYPTION_KEY;
const ORIGINAL_ANTHROPIC = process.env.ANTHROPIC_API_KEY;
process.env.DB_PATH = ':memory:';
process.env.DATA_ENCRYPTION_KEY = 'd'.repeat(64);
delete process.env.ANTHROPIC_API_KEY;

const { getDb, gameQueries } = await import('../db');
const { reflectionFor, buildReflectionPrompt, fallbackReflection, parseReflectionReply, splitReflection } = await import('./reflection');

afterAll(() => { process.env.DB_PATH = ORIGINAL_DB_PATH; if (ORIGINAL_KEY) process.env.DATA_ENCRYPTION_KEY = ORIGINAL_KEY; else delete process.env.DATA_ENCRYPTION_KEY; if (ORIGINAL_ANTHROPIC) process.env.ANTHROPIC_API_KEY = ORIGINAL_ANTHROPIC; });
beforeEach(() => {
  const db = getDb();
  for (const t of ['game_goal_log', 'game_world_items', 'game_players']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare("INSERT OR IGNORE INTO users (id, email, password_hash, name) VALUES (1, 'r@example.com', 'x', 'Derrick F')").run();
  db.prepare("INSERT OR IGNORE INTO users (id, email, password_hash, name) VALUES (2, 'r2@example.com', 'x', 'Other')").run();
  gameQueries.upsertPlayer(1, 'a01', '09:00');
});

describe('reflection', () => {
  it('builds a first-person prompt around the player\'s words and the item', () => {
    const p = buildReflectionPrompt('Derrick', 'Vinyl', { name: 'Warm embers', desc: 'A soft glow over the square.', note: 'piano reminds me of my mom', kind: 'ambient' });
    expect(p.system).toMatch(/You are Vinyl/); expect(p.system).toMatch(/Never mention games/);
    expect(p.user).toMatch(/piano reminds me of my mom/); expect(p.user).toMatch(/Hey, you said/); expect(p.user).toMatch(/in the air/); expect(p.user).toMatch(/BUTTON:/);
  });
  it('without a model key the fallback is used, stored encrypted, and served from the cache next time', async () => {
    gameQueries.addItem(1, null, 'ambient', 'am_embers', 'music', 'piano reminds me of my mom');
    const row = gameQueries.listItems(1)[0];
    const first = await reflectionFor(1, row.id);
    expect(first?.cached).toBe(false); expect(first?.text).toMatch(/^Because you said "piano reminds me of my mom"/);
    expect(first?.text).toBe(fallbackReflection('Derrick', { name: 'Warm embers', desc: 'Embers rise gently into the evening.', note: 'piano reminds me of my mom' }));
    const raw = getDb().prepare('SELECT reflection FROM game_world_items WHERE id = ?').get(row.id) as { reflection: string };
    expect(raw.reflection.startsWith('enc:1:')).toBe(true);
    const second = await reflectionFor(1, row.id);
    expect(second?.cached).toBe(true); expect(second?.text).toBe(first?.text);
    expect(await reflectionFor(2, row.id)).toBeNull();
  });
  it('uses the model when given one, and trims dashes', async () => {
    gameQueries.addItem(1, null, 'town', 'tw_record_player', 'music', 'spinning records with friends');
    const row = gameQueries.listItems(1)[0];
    const reflect = vi.fn(async () => 'Hey, you said spinning records with friends, I hear those nights in every crackle — a record is a circle that keeps coming back around. Who would you spin one for today?\nBUTTON: "That hits home."');
    const r = await reflectionFor(1, row.id, reflect);
    expect(reflect).toHaveBeenCalledTimes(1);
    expect(r?.text).not.toMatch(/—/); expect(r?.text).toMatch(/comes back around|coming back around/); expect(r?.text).not.toMatch(/BUTTON/);
    expect(r?.button).toBe('That hits home');
    const again = await reflectionFor(1, row.id, reflect); expect(again?.cached).toBe(true); expect(again?.button).toBe('That hits home'); expect(again?.text).toBe(r?.text);
    expect(parseReflectionReply('No button here.')).toEqual({ text: 'No button here.', button: null });
    expect(splitReflection('plain old cached text')).toEqual({ text: 'plain old cached text', button: null });
  });
});

describe('companion voices', () => {
  it("Vinyl and Orbit have their own ElevenLabs voices; other companions borrow Vinyl's", async () => {
    const { companionVoice, gameCallTuning } = await import('./calls');
    expect(companionVoice('a01').voiceId).toBe('PIGsltMj3gFMR34aFDI3');
    expect(companionVoice('a04').voiceId).toBe('CUvmi6RSy4BQr6vnMyEw');
    expect(companionVoice('a07').voiceId).toBe(companionVoice('a01').voiceId);
    expect(companionVoice(null).voiceId).toBe(companionVoice('a01').voiceId);
    expect(gameCallTuning('a04')).toMatchObject({ voice: { provider: '11labs', voiceId: 'CUvmi6RSy4BQr6vnMyEw' }, startSpeakingWaitSeconds: 1.4 });
  });
});
