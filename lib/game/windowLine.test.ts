/**
 * Zone3 Home — the companion's line at the window: a different angle each press, the player's own call lines in the
 * prompt, the last lines passed as never-repeat and remembered (capped), model replies tidied into one spoken line,
 * and a rotating fallback without an API key.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH;
process.env.DB_PATH = ':memory:';
const ORIGINAL_KEY = process.env.DATA_ENCRYPTION_KEY;
process.env.DATA_ENCRYPTION_KEY = 'a'.repeat(64);
const { getDb, gameQueries, briefingQueries } = await import('../db');
const { encryptField } = await import('../crypto');
const { WINDOW_ANGLES, FRESH_WINDOW_ANGLES, WINDOW_LINE_MEMORY, FALLBACK_WINDOW_LINES, FRESH_FALLBACK_WINDOW_LINES, pickAngle, playerLinesFromTranscript, buildWindowLinePrompt, cleanWindowLine, fallbackWindowLine, rememberLine, timeOfDayFor, windowContextFor, windowLineFor } = await import('./windowLine');

afterAll(() => { process.env.DB_PATH = ORIGINAL_DB_PATH; if (ORIGINAL_KEY) process.env.DATA_ENCRYPTION_KEY = ORIGINAL_KEY; else delete process.env.DATA_ENCRYPTION_KEY; });
beforeEach(() => {
  const db = getDb();
  for (const t of ['game_messages', 'game_goal_log', 'game_world_items', 'game_calls', 'game_players', 'briefings']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare("INSERT OR IGNORE INTO users (id, email, password_hash, name, timezone) VALUES (1, 'w@example.com', 'x', 'Derrick F', 'America/Toronto')").run();
  gameQueries.upsertPlayer(1, 'a01', '09:00');
});

const ctxBase = { calls: [], goals: [], recentLines: [], angle: WINDOW_ANGLES[0], timeOfDay: 'evening' };

describe('angles', () => {
  it('never repeats one of the last three angles while others remain', () => {
    for (let r = 0; r < 20; r++) {
      const recent = [0, 1, 2];
      const a = pickAngle(recent, () => r / 20);
      expect(recent).not.toContain(a);
      expect(a).toBeGreaterThanOrEqual(0); expect(a).toBeLessThan(WINDOW_ANGLES.length);
    }
  });
  it('has at least eight distinct angles with no dashes', () => {
    expect(new Set(WINDOW_ANGLES).size).toBeGreaterThanOrEqual(8);
    for (const a of WINDOW_ANGLES) expect(a).not.toMatch(/[—–]/);
  });
});

describe('transcript lines', () => {
  it("keeps only the player's own lines, newest last, within the budget", () => {
    const t = 'AI: How was your day?\nUser: Honestly rough, the investor meeting got moved again.\nAI: That sounds frustrating.\nUser: But I went for a run after and felt better.\nUser: ok';
    expect(playerLinesFromTranscript(t)).toEqual(['Honestly rough, the investor meeting got moved again.', 'But I went for a run after and felt better.']);
    expect(playerLinesFromTranscript(null)).toEqual([]);
    expect(playerLinesFromTranscript(t, 50)).toEqual(['But I went for a run after and felt better.']);
  });
});

describe('prompt', () => {
  it("names the companion, the angle, the player's words, the goals and the never-repeat lines", () => {
    const { system, user } = buildWindowLinePrompt('Derrick', 'Vinyl', { ...ctxBase,
      calls: [{ date: '2026-12-01', question: 'What are you grateful for?', said: ['my sister called out of the blue'] }],
      goals: [{ text: 'Drink a glass of water', done: true }, { text: 'Call mom', done: false }],
      recentLines: ['Look at that water.'], angle: WINDOW_ANGLES[1] }, 'Vinyl is 31 and calm.');
    expect(system).toMatch(/You are Vinyl/); expect(system).toMatch(/Vinyl is 31/); expect(system).toMatch(/at most 45 words/); expect(system).toMatch(/no dashes/);
    expect(user).toMatch(/my sister called out of the blue/); expect(user).toMatch(/What are you grateful for/);
    expect(user).toMatch(/Drink a glass of water \(done\)/); expect(user).toMatch(/Call mom/);
    expect(user).toMatch(/do not repeat them/); expect(user).toMatch(/Look at that water\./);
    expect(user).toContain(WINDOW_ANGLES[1]); expect(user).toMatch(/It is evening/);
  });
  it('with no calls yet it forbids any reference to a past and looks forward', () => {
    const { user } = buildWindowLinePrompt('Derrick', 'Vinyl', ctxBase);
    expect(user).toMatch(/not had a real phone call/); expect(user).toMatch(/brand-new start/); expect(user).toMatch(/Never refer to anything they told you/);
    expect(user).toMatch(/forward-looking/); expect(user).not.toMatch(/actually said/);
    expect(user).not.toMatch(/already said/);
  });
  it('in the room it knows what Orbit has gathered for life out there, as her life and never as a reward', () => {
    const { user } = buildWindowLinePrompt('Derrick', 'Orbit', { ...ctxBase, has: [{ name: 'Dawn helmet', does: 'The first thing she needs to step outside.' }, { name: 'Tide map', does: 'Shows where the sea is safe to cross.' }] });
    expect(user).toMatch(/first shelter on a planet/); expect(user).toMatch(/So far you have: dawn helmet \(The first thing she needs to step outside\); tide map \(Shows where the sea is safe to cross\)\./);
    expect(user).toMatch(/never as a reward, a list or a hint at what comes next/);
    expect(buildWindowLinePrompt('Derrick', 'Orbit', { ...ctxBase, has: [] }).user).not.toMatch(/So far you have/);
    expect(buildWindowLinePrompt('Derrick', 'Orbit', ctxBase).user).not.toMatch(/first shelter/);
  });
  it('the fresh angles and fallbacks never point at a past', () => {
    for (const a of FRESH_WINDOW_ANGLES) expect(a).not.toMatch(/they (told|said|mentioned)|earlier|noticed|your recent talks/);
    for (const l of FRESH_FALLBACK_WINDOW_LINES) { expect(l).not.toMatch(/[—–]/); expect(l).not.toMatch(/you (said|told|mentioned)|earlier|lately|carrying/i); }
    expect(fallbackWindowLine('Derrick', [], () => 0, false)).toMatch(/glad you are here, Derrick/);
  });
});

describe('clean-up', () => {
  it('removes dashes, stage directions, wrapping quotes and line breaks, and caps the length at a sentence end', () => {
    expect(cleanWindowLine('"*looks out* Hey — you said the run helped.\n(softly) Keep that."')).toBe('Hey, you said the run helped. Keep that.');
    const long = Array.from({ length: 12 }, (_, i) => `Sentence number ${i} is here and it keeps going on.`).join(' ');
    const out = cleanWindowLine(long);
    expect(out.length).toBeLessThanOrEqual(320); expect(out).toMatch(/\.$/);
  });
});

describe('fallback and memory', () => {
  it('fills the name, avoids recent lines, and the pool has no dashes', () => {
    for (const l of FALLBACK_WINDOW_LINES) expect(l).not.toMatch(/[—–]/);
    const first = fallbackWindowLine('Derrick', [], () => 0);
    expect(first).toMatch(/Derrick/); expect(first).not.toMatch(/\{name\}/);
    expect(fallbackWindowLine('Derrick', [first], () => 0)).not.toBe(first);
  });
  it('remembers the newest lines only, up to the memory size', () => {
    let m: string[] = [];
    for (let i = 0; i < WINDOW_LINE_MEMORY + 3; i++) m = rememberLine(m, `line ${i}`);
    expect(m).toHaveLength(WINDOW_LINE_MEMORY); expect(m[0]).toBe('line 3'); expect(m[m.length - 1]).toBe(`line ${WINDOW_LINE_MEMORY + 2}`);
    expect(rememberLine(['a', 'b'], 'a')).toEqual(['b', 'a']);
  });
  it('maps the hour in the player\'s zone to a part of the day', () => {
    expect(timeOfDayFor(new Date('2026-12-02T13:00:00Z'), 'America/Toronto')).toBe('morning');  // 08:00 Toronto
    expect(timeOfDayFor(new Date('2026-12-02T23:30:00Z'), 'America/Toronto')).toBe('evening');  // 18:30 Toronto
    expect(timeOfDayFor(new Date('2026-12-02T13:00:00Z'), 'not/a-zone')).toMatch(/morning|afternoon|evening|night/);
  });
});

describe('windowLineFor (DB)', () => {
  it("passes the player's call lines to the model, stores the line, and the next press avoids it", async () => {
    const bid = Number(briefingQueries.create(1, 'game', '2026-12-01T09:00:00Z').lastInsertRowid);
    getDb().prepare('UPDATE briefings SET transcript = ?, status = ? WHERE id = ?').run(encryptField('AI: What are you grateful for?\nUser: My sister called me out of the blue and we talked for an hour.'), 'completed', bid);
    getDb().prepare("INSERT INTO game_calls (user_id, briefing_id, call_date, question_id, question_text, trigger, status) VALUES (1, ?, '2026-12-01', 'q1', 'What are you grateful for?', 'scheduled', 'answered')").run(bid);
    const prompts: string[] = [];
    const r1 = await windowLineFor(1, async (_s, u) => { prompts.push(u); return 'Hey, your sister calling out of the blue. That is what being loved looks like, Derrick.'; }, () => 0.3);
    expect(r1.fromModel).toBe(true);
    expect(prompts[0]).toMatch(/My sister called me out of the blue/); expect(prompts[0]).not.toMatch(/chat/i);
    expect(gameQueries.getWindowLines(1).lines).toEqual([r1.text]);
    expect(windowContextFor(1, 'x').recentLines).toEqual([r1.text]);
    // the model repeats itself: the stored line is rejected and a fallback is used instead, and the prompt carried the never-repeat list
    const r2 = await windowLineFor(1, async (_s, u) => { prompts.push(u); return r1.text; }, () => 0.3);
    expect(prompts[1]).toContain(r1.text);
    expect(r2.text).not.toBe(r1.text); expect(r2.fromModel).toBe(false);
    expect(gameQueries.getWindowLines(1).lines).toEqual([r1.text, r2.text]);
    expect(gameQueries.getWindowLines(1).angles).toHaveLength(2);
    // the planet items she has reach the prompt (room mode); old catalog rows do not
    gameQueries.addItem(1, null, 'town', 'tw_picnic_table', 'people', null);
    gameQueries.addItem(1, null, 'town', 'dawn-helmet', 'planet', 'my dad got better');
    const ctx = windowContextFor(1, 'x');
    expect(ctx.has?.map(h => h.name)).toEqual(['Dawn helmet']);
    const r3 = await windowLineFor(1, async (_s, u) => { prompts.push(u); return 'With the helmet on I could stand out on the shore tomorrow, Derrick.'; }, () => 0.3);
    expect(r3.fromModel).toBe(true); expect(prompts[2]).toMatch(/So far you have: dawn helmet/); expect(prompts[2]).not.toMatch(/picnic/i);
  });
  it('falls back without a model and still remembers', async () => {
    const saved = process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_API_KEY;
    try {
      const r = await windowLineFor(1, undefined, () => 0);
      expect(r.fromModel).toBe(false); expect(r.text).toMatch(/Derrick|\./);
      expect(gameQueries.getWindowLines(1).lines).toEqual([r.text]);
    } finally { if (saved) process.env.ANTHROPIC_API_KEY = saved; }
  });
});
