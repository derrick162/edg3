/**
 * Zone3: the voicemail message (Derrick, 2026-12-03). Warm, no guilt, no promise to call back, one line drawn from the
 * last conversation when there is one, a kind line of its own when not, never longer than a mailbox allows, never slow.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH;
process.env.DB_PATH = ':memory:';
delete process.env.ANTHROPIC_API_KEY;

const { getDb, gameQueries, briefingQueries } = await import('../db');
const { encryptField } = await import('../crypto');
const { voicemailMessageFor, composeVoicemail, cleanVoicemailLine, buildVoicemailPrompt, voicemailContextFor, VOICEMAIL_FALLBACK_LINES } = await import('./voicemail');

afterAll(() => { process.env.DB_PATH = ORIGINAL_DB_PATH; });
beforeEach(() => {
  const db = getDb();
  for (const t of ['game_events', 'game_calls', 'game_players', 'briefings']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare("INSERT OR IGNORE INTO users (id, email, password_hash, name, phone_number, timezone) VALUES (1, 'h@example.com', 'x', 'Derrick F', '+15550001111', 'America/Toronto')").run();
  gameQueries.upsertPlayer(1, 'a04', '09:00');
});
function answeredCall(transcript: string, question = 'What lit you up this week?') {
  const b = briefingQueries.create(1, `[Game] ${question}`, new Date().toISOString()) as { lastInsertRowid: number | bigint };
  getDb().prepare("UPDATE briefings SET transcript = ?, status = 'completed' WHERE id = ?").run(encryptField(transcript), Number(b.lastInsertRowid));
  const id = gameQueries.createCall(1, '2026-12-02', 'q1', question, 'scheduled');
  gameQueries.linkCallBriefing(id, Number(b.lastInsertRowid)); gameQueries.setCallStatus(id, 'answered');
}
const words = (s: string) => s.split(/\s+/).length;

describe('the voicemail message', () => {
  it('says busy is fine and why she called, with no guilt and no promise to call back', () => {
    const m = composeVoicemail('Derrick', 'Orbit', VOICEMAIL_FALLBACK_LINES[0]);
    expect(m.startsWith("Hey Derrick, it's Orbit. Sounds like you're busy, and that's completely fine. I was just calling for our usual chat.")).toBe(true);
    expect(m).not.toMatch(/tomorrow|call (you )?(back|again)|missed|[—–]/i);
    expect(words(m)).toBeLessThan(60);
    for (const l of VOICEMAIL_FALLBACK_LINES) { expect(cleanVoicemailLine(l)).toBe(l); expect(words(composeVoicemail('Derrick', 'Orbit', l))).toBeLessThan(65); }
  });
  it('rejects model lines that promise, mention the miss, run long, or say avatar; tidies dashes and quotes', () => {
    expect(cleanVoicemailLine('"I hope the jazz is loud today — and that your dad keeps getting stronger."')).toBe('I hope the jazz is loud today, and that your dad keeps getting stronger.');
    expect(cleanVoicemailLine("I'll call you back tomorrow, okay?")).toBeNull();
    expect(cleanVoicemailLine('Sorry I missed you this morning, hope all is well.')).toBeNull();
    expect(cleanVoicemailLine('Your avatar friend says hello and hopes you are well today.')).toBeNull();
    expect(cleanVoicemailLine('Hi.')).toBeNull();
    expect(cleanVoicemailLine(Array.from({ length: 40 }, () => 'word').join(' '))).toBeNull();
  });
  it('draws on the last answered call in the player\'s own words', () => {
    answeredCall('AI: What lit you up this week?\nUser: Honestly my dad is doing better and I put on some old jazz records.\nAI: That sounds lovely.');
    const ctx = voicemailContextFor(1, 'Derrick', 'Orbit', '');
    expect(ctx.question).toBe('What lit you up this week?');
    expect(ctx.said.join(' ')).toContain('old jazz records');
    const { system, user } = buildVoicemailPrompt(ctx);
    expect(system).toMatch(/Never mention the missed call, never promise to call back/);
    expect(user).toContain('old jazz records');
    expect(user).toMatch(/ONE or TWO short sentences/);
  });
  it('uses a good model line, and falls back to a kind line when the model is away, slow, or off-script', async () => {
    answeredCall('AI: Hi\nUser: I have been playing old jazz records with my dad.\nAI: Nice.');
    const good = await voicemailMessageFor(1, 'Derrick', 'Orbit', '', async () => 'I hope a good record finds you today, the kind you and your dad would both turn up.');
    expect(good).toContain('the kind you and your dad would both turn up.');
    expect(good.endsWith('Talk soon.')).toBe(true);
    const promise = await voicemailMessageFor(1, 'Derrick', 'Orbit', '', async () => "I'll try you again tomorrow, no worries at all my friend.");
    expect(VOICEMAIL_FALLBACK_LINES.some(l => promise.includes(l))).toBe(true);
    const thrown = await voicemailMessageFor(1, 'Derrick', 'Orbit', '', async () => { throw new Error('down'); });
    expect(VOICEMAIL_FALLBACK_LINES.some(l => thrown.includes(l))).toBe(true);
    const t0 = Date.now();
    const slow = await voicemailMessageFor(1, 'Derrick', 'Orbit', '', () => new Promise(r => setTimeout(() => r('A very late line that should never be used at all.'), 2000)), 50);
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(VOICEMAIL_FALLBACK_LINES.some(l => slow.includes(l))).toBe(true);
    // no model configured: a kind line, no network
    const none = await voicemailMessageFor(1, 'Derrick', 'Orbit', '');
    expect(VOICEMAIL_FALLBACK_LINES.some(l => none.includes(l))).toBe(true);
  });
});
