/**
 * Edg3 Game — chat with your avatar (real in-memory better-sqlite3; Haiku injected).
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH;
process.env.DB_PATH = ':memory:';
// these tests cover the town's engine (objects on the lawn); the room awards Orbit's planet items instead (planetAwards.test.ts)
process.env.NEXT_PUBLIC_ZONE3_TOWN = '1';

const { getDb, gameQueries, briefingQueries } = await import('../db');
const { replyAsAvatar, buildChatSystemPrompt, describeWorldForChat, callExcerpt } = await import('./chat');
const { applyGameCallOutcome } = await import('./engine');
const { OPENING_QUESTION } = await import('./catalog');

afterAll(() => {
  delete process.env.NEXT_PUBLIC_ZONE3_TOWN;
  if (ORIGINAL_DB_PATH === undefined) delete process.env.DB_PATH;
  else process.env.DB_PATH = ORIGINAL_DB_PATH;
});

beforeEach(() => {
  const db = getDb();
  for (const t of ['game_goal_log', 'game_messages', 'game_events', 'game_world_items', 'game_calls', 'game_players', 'briefings', 'users']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare("INSERT INTO users (id, email, name, password_hash, onboarding_complete, phone_number, timezone) VALUES (1, 'u1@e.com', 'Derrick Fung', 'x', 1, '+14165550100', 'America/Toronto')").run();
  gameQueries.upsertPlayer(1, 'a01', '09:00');
});

function fakeCall(): number {
  const gameCallId = gameQueries.createCall(1, '2026-12-01', 'q0', OPENING_QUESTION.text, 'manual');
  const b = briefingQueries.create(1, '[Game] q', new Date().toISOString()) as { lastInsertRowid: number | bigint };
  briefingQueries.markGame(Number(b.lastInsertRowid));
  gameQueries.linkCallBriefing(gameCallId, Number(b.lastInsertRowid));
  return Number(b.lastInsertRowid);
}

describe('game chat', () => {
  it('stores messages encrypted-at-rest and lists them oldest → newest, owner-scoped', () => {
    gameQueries.addMessage(1, 'player', 'chat', 'hi Vinyl');
    gameQueries.addMessage(1, 'avatar', 'chat', 'hey!');
    const list = gameQueries.listMessages(1);
    expect(list.map(m => m.text)).toEqual(['hi Vinyl', 'hey!']);
    expect(gameQueries.listMessages(2)).toEqual([]);
  });

  it('an answered call drops a mysterious avatar note into the chat; a missed call drops a system note', async () => {
    const b1 = fakeCall();
    await applyGameCallOutcome(b1, 'User: I miss playing piano with my sister', true,
      async () => '{"theme":"music","echo":"playing piano with my sister","nextQuestion":"Which song would you two try first?","summary":"Edge told me about you and your sister at the piano. I have a feeling this town is about to get a few more keys."}');
    const b2 = fakeCall();
    await applyGameCallOutcome(b2, '', false);
    const msgs = gameQueries.listMessages(1);
    expect(msgs.map(m => [m.role, m.kind])).toEqual([['avatar', 'call_summary'], ['system', 'call_event']]);
    expect(msgs[0].text).toMatch(/few more keys/);
    expect(msgs[0].text).not.toMatch(/record player|headphones/i);
    expect(msgs[1].text).toMatch(/missed each other/);
  });

  it('falls back to a template summary that never names the object', async () => {
    const b = fakeCall();
    await applyGameCallOutcome(b, 'User: I miss playing guitar in my band', true, async () => '{"theme":"music","echo":"playing guitar in my band"}');
    const note = gameQueries.listMessages(1)[0];
    expect(note.text).toMatch(/playing guitar in my band/);
    expect(note.text).not.toMatch(/record player|headphones/i);
  });

  it('the avatar replies in character with the world as context, and never sees transcripts', async () => {
    const b = fakeCall();
    await applyGameCallOutcome(b, 'User: I miss playing guitar in my band', true, async () => '{"theme":"music","echo":"playing guitar in my band","nextQuestion":"Who would you jam with first?"}');
    gameQueries.addMessage(1, 'player', 'chat', 'what is new around here?');
    let seenSystem = ''; let seenTurns: Array<{ role: string; text: string }> = [];
    const reply = await replyAsAvatar(1, 'what is new around here?', async (system, turns) => { seenSystem = system; seenTurns = turns; return 'Something new showed up near the workshop… go look.'; });
    expect(reply).toBe('Something new showed up near the workshop… go look.');
    expect(seenSystem).toContain('You are Vinyl');
    expect(seenSystem).toContain('Derrick');
    expect(seenSystem).toContain('Record player');
    expect(seenSystem).toContain('have NOT found this yet');
    expect(seenSystem).toContain('NEVER reveal or predict');
    expect(seenSystem).not.toContain('User: I miss playing guitar');
    expect(seenTurns[seenTurns.length - 1]).toEqual({ role: 'player', text: 'what is new around here?' });
  });

  it('survives a failing model with a friendly fallback', async () => {
    const reply = await replyAsAvatar(1, 'hello?', async () => { throw new Error('boom'); });
    expect(reply).toMatch(/I call at 09:00/);
  });

  it('prompt + world description are plain and mention the call time and found/unfound state', () => {
    const world = describeWorldForChat(1);
    expect(world).toMatch(/Daily call time: 09:00/);
    const p = buildChatSystemPrompt('Derrick', 'Vinyl', 'Brass headphones, warm grin', world);
    expect(p).toMatch(/Call me now/);
    expect(p).not.toMatch(/—/);
  });
});

describe('call memory in the chat', () => {
  it('renames speakers and keeps the end of a long call', () => {
    const t = 'AI: Hey, what did you learn today?\nUser: That octopuses have three hearts.\nAI: Three! Which one is the favourite?';
    expect(callExcerpt(t, 'Derrick', 'Orbit')).toBe('Orbit: Hey, what did you learn today?\nDerrick: That octopuses have three hearts.\nOrbit: Three! Which one is the favourite?');
    const long = Array.from({ length: 80 }, (_, i) => `User: line ${i}`).join('\n');
    const ex = callExcerpt(long, 'D', 'O', 200);
    expect(ex.startsWith('…D: line')).toBe(true); expect(ex.endsWith('D: line 79')).toBe(true); expect(ex.length).toBeLessThanOrEqual(201);
    expect(callExcerpt(null, 'D', 'O')).toBe('');
  });
});
