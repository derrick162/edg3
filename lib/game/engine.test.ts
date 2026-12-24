/**
 * Edg3 Game — engine tests against a real in-memory better-sqlite3 (no mocks).
 * Covers the three brief guarantees: a retried call event applies its changes ONCE, a missed call
 * leaves the world as it was, and day-2 changes carry forward from day 1.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH;
process.env.DB_PATH = ':memory:';
// these tests cover the town's engine (objects on the lawn); the room awards Orbit's planet items instead (planetAwards.test.ts)
process.env.NEXT_PUBLIC_ZONE3_TOWN = '1';

const { getDb, gameQueries, briefingQueries, deleteUserData, USER_SCOPED_DELETE_ORDER } = await import('../db');
const { applyGameCallOutcome, buildWorldState, chooseDelta, assignStorage, STORAGE_BATCH } = await import('./engine');
const { nextQuestionFor, isDueNow, checkAndInitiateGameCalls } = await import('./calls');
const { OPENING_QUESTION, themeById } = await import('./catalog');

afterAll(() => {
  delete process.env.NEXT_PUBLIC_ZONE3_TOWN;
  if (ORIGINAL_DB_PATH === undefined) delete process.env.DB_PATH;
  else process.env.DB_PATH = ORIGINAL_DB_PATH;
});

function makeUser(id: number, phone: string | null = '+14165550100'): void {
  getDb().prepare("INSERT INTO users (id, email, name, password_hash, onboarding_complete, phone_number, timezone) VALUES (?, ?, ?, 'x', 1, ?, 'America/Toronto')")
    .run(id, `u${id}@e.com`, `User${id}`, phone);
}

/** Simulate scheduleGameCall's bookkeeping without dialing. */
function fakeCall(userId: number, question = OPENING_QUESTION.text): { gameCallId: number; briefingId: number } {
  const gameCallId = gameQueries.createCall(userId, '2026-12-01', 'q0', question, 'scheduled');
  const b = briefingQueries.create(userId, `[Game] ${question}`, new Date().toISOString()) as { lastInsertRowid: number | bigint };
  const briefingId = Number(b.lastInsertRowid);
  briefingQueries.markGame(briefingId);
  gameQueries.linkCallBriefing(gameCallId, briefingId);
  return { gameCallId, briefingId };
}

const musicModel = async () => '{"theme":"music","echo":"making music with my old band","nextQuestion":"What song would you play first if you picked the guitar back up?"}';
const noModel = async () => { throw new Error('no network'); };

beforeEach(() => {
  const db = getDb();
  for (const t of ['game_goal_log', 'game_messages', 'game_events', 'game_world_items', 'game_calls', 'game_players', 'briefings', 'users']) db.prepare(`DELETE FROM ${t}`).run();
  makeUser(1);
  gameQueries.upsertPlayer(1, 'a01', '09:00');
});

describe('schema + deletion inventory', () => {
  it('briefings has is_game and markGame also sets is_open_call (never blocks the morning briefing)', () => {
    const { briefingId } = fakeCall(1);
    const row = getDb().prepare('SELECT is_game, is_open_call FROM briefings WHERE id = ?').get(briefingId) as { is_game: number; is_open_call: number };
    expect(row).toEqual({ is_game: 1, is_open_call: 1 });
  });
  it('game tables are in USER_SCOPED_DELETE_ORDER and cascade cleanly', async () => {
    for (const t of ['game_players', 'game_calls', 'game_world_items', 'game_events', 'game_messages']) expect(USER_SCOPED_DELETE_ORDER).toContain(t);
    const { briefingId } = fakeCall(1);
    await applyGameCallOutcome(briefingId, 'User: I miss my guitar', true, musicModel);
    expect(() => deleteUserData(1)).not.toThrow();
    expect(gameQueries.listItems(1)).toHaveLength(0);
    expect(gameQueries.getPlayer(1)).toBeUndefined();
  });
});

describe('applyGameCallOutcome', () => {
  it('answered call → avatar + town + ambient items, call marked answered with theme + next question', async () => {
    const { gameCallId, briefingId } = fakeCall(1);
    const r = await applyGameCallOutcome(briefingId, 'AI: q\nUser: I miss making music with my old band', true, musicModel);
    expect(r.applied).toBe(true);
    expect(r.themeId).toBe('music');
    expect(r.added).toEqual({ avatar: null, town: 'tw_record_player', ambient: 'am_notes' }); // body items paused (AVATAR_ITEMS_ENABLED)
    const items = gameQueries.listItems(1);
    expect(items).toHaveLength(2);
    expect(items.every(i => i.note === 'making music with my old band')).toBe(true);
    expect(items.every(i => i.discovered_at === null)).toBe(true);
    const call = gameQueries.getCallByBriefing(briefingId)!;
    expect(call.id).toBe(gameCallId);
    expect(call.status).toBe('answered');
    expect(call.next_question).toBe('What song would you play first if you picked the guitar back up?');
    const events = getDb().prepare('SELECT event FROM game_events ORDER BY id').all() as Array<{ event: string }>;
    expect(events.map(e => e.event)).toEqual(['call_answered', 'goal_completed', 'world_update_applied']); // the Home call goal is credited before the items are counted (a streak this call completes counts)
  });

  it('is idempotent — a retried call event applies its changes once', async () => {
    const { briefingId } = fakeCall(1);
    await applyGameCallOutcome(briefingId, 'User: I miss making music', true, musicModel);
    const again = await applyGameCallOutcome(briefingId, 'User: I miss making music', true, musicModel);
    expect(again).toEqual({ applied: false, reason: 'already_processed' });
    expect(gameQueries.listItems(1)).toHaveLength(2);
    expect((getDb().prepare("SELECT COUNT(*) AS n FROM game_events WHERE event = 'world_update_applied'").get() as { n: number }).n).toBe(1);
  });

  it('a missed call leaves the world as it was', async () => {
    const { briefingId } = fakeCall(1);
    const r = await applyGameCallOutcome(briefingId, '', false, musicModel);
    expect(r).toEqual({ applied: false, reason: 'missed' });
    expect(gameQueries.listItems(1)).toHaveLength(0);
    expect(gameQueries.getCallByBriefing(briefingId)!.status).toBe('missed');
    // a tiny/no answer on a "completed" call also counts as missed
    const { briefingId: b2 } = fakeCall(1);
    expect((await applyGameCallOutcome(b2, 'User: no', true, musicModel)).reason).toBe('missed');
  });

  it('day 2 on the same theme carries forward (tier-2 items), and next question builds on day 1', async () => {
    const c1 = fakeCall(1);
    await applyGameCallOutcome(c1.briefingId, 'User: I miss making music', true, musicModel);
    const q2 = nextQuestionFor(gameQueries.recentCalls(1, 10));
    expect(q2.text).toBe('What song would you play first if you picked the guitar back up?');
    const c2 = fakeCall(1, q2.text);
    const r2 = await applyGameCallOutcome(c2.briefingId, 'User: probably a song I used to play on guitar with my sister', true, noModel);
    expect(r2.themeId).toBe('music');
    expect(r2.added).toEqual({ avatar: null, town: 'tw_bandstand', ambient: null });
    expect(gameQueries.listItems(1).map(i => i.item_id)).toEqual(['tw_record_player', 'am_notes', 'tw_bandstand']);
    // day-3 question is a curated music follow-up not yet asked
    const q3 = nextQuestionFor(gameQueries.recentCalls(1, 10));
    expect(themeById('music')!.followUps).toContain(q3.text);
    expect(q3.text).not.toBe(q2.text);
  });

  it('a theme that is exhausted borrows from spark; a brand-new user gets the opening question', () => {
    const owned = new Set(['av_headphones', 'av_guitar', 'tw_record_player', 'tw_bandstand', 'am_notes']);
    const d = chooseDelta('music', owned);
    expect(d.avatar).toBeNull(); expect(d.town?.id).toBe('tw_wishing_well'); expect(d.ambient).toBeNull();
    expect(nextQuestionFor([])).toMatchObject(OPENING_QUESTION);
  });

  it('once a theme and spark are used up, the town still gets another theme\'s object', () => {
    const owned = new Set(['tw_record_player', 'tw_bandstand', ...themeById('spark')!.town.map(t => t.id)]);
    const d = chooseDelta('music', owned);
    expect(d.town).not.toBeNull();
    expect(owned.has(d.town!.id)).toBe(false);
  });

  it('returns no_game_call for a non-game briefing', async () => {
    const b = briefingQueries.create(1, 'normal', new Date().toISOString()) as { lastInsertRowid: number | bigint };
    expect((await applyGameCallOutcome(Number(b.lastInsertRowid), 'User: hi', true, musicModel)).reason).toBe('no_game_call');
  });
});

describe('buildWorldState + discovery', () => {
  it('exposes items with positions, counts undiscovered, and markDiscovered is owner-scoped + one-shot', async () => {
    const { briefingId } = fakeCall(1);
    await applyGameCallOutcome(briefingId, 'User: I miss making music', true, musicModel);
    const s = buildWorldState(1);
    expect(s.player?.avatarName).toBe('Vinyl');
    expect(s.undiscovered).toBe(2);
    const town = s.items.find(i => i.kind === 'town')!;
    expect(town).toMatchObject({ itemId: 'tw_record_player', x: 24, y: 5, sprite: 'recordPlayer', loop: 'musicbox', note: 'making music with my old band' });
    expect(s.nextQuestion).toMatch(/guitar/);
    makeUser(2);
    expect(gameQueries.markDiscovered(2, town.id)).toBe(false);
    expect(gameQueries.markDiscovered(1, town.id)).toBe(true);
    expect(gameQueries.markDiscovered(1, town.id)).toBe(false);
    expect(buildWorldState(1).undiscovered).toBe(1);
  });
  it('returns an empty state for a user with no player', () => {
    makeUser(3);
    expect(buildWorldState(3)).toEqual({ player: null, items: [], photoItems: [], undiscovered: 0, calls: [], nextQuestion: null, inFlight: false });
  });
});

describe('daily sweep', () => {
  it('isDueNow honours the grace window', () => {
    expect(isDueNow('09:00', '09:00')).toBe(true);
    expect(isDueNow('09:00', '09:04')).toBe(true);
    expect(isDueNow('09:00', '09:05')).toBe(false);
    expect(isDueNow('09:00', '08:59')).toBe(false);
  });
  it('places one scheduled call per local day for due, active players with a phone (no Vapi key → row only)', async () => {
    delete process.env.VAPI_API_KEY;
    makeUser(2, null); gameQueries.upsertPlayer(2, 'a02', '09:00');       // no phone → skipped
    makeUser(3); gameQueries.upsertPlayer(3, 'a03', '09:00'); gameQueries.setPlayerActive(3, false); // paused → skipped
    // 2026-12-01 14:01 UTC = 09:01 America/Toronto
    const now = new Date('2026-12-01T14:01:00Z');
    await checkAndInitiateGameCalls(now);
    await checkAndInitiateGameCalls(new Date(now.getTime() + 60_000));
    const calls = getDb().prepare('SELECT user_id, trigger, status, question_text FROM game_calls ORDER BY id').all() as Array<{ user_id: number; trigger: string; status: string; question_text: string }>;
    expect(calls).toEqual([{ user_id: 1, trigger: 'scheduled', status: 'calling', question_text: OPENING_QUESTION.text }]);
    const b = getDb().prepare('SELECT is_game, content FROM briefings WHERE user_id = 1').get() as { is_game: number; content: string };
    expect(b.is_game).toBe(1); expect(b.content).toContain('[Game]');
    // the founder switch stops every player, and the game says so
    makeUser(5); gameQueries.upsertPlayer(5, 'a04', '09:00');
    process.env.AUTO_CALLS_PAUSED = '1';
    try {
      await checkAndInitiateGameCalls(now);
      expect(buildWorldState(5).player?.callsOff).toBe(true);
    } finally { delete process.env.AUTO_CALLS_PAUSED; }
    expect((getDb().prepare('SELECT COUNT(*) AS n FROM game_calls').get() as { n: number }).n).toBe(1);
    expect(buildWorldState(5).player?.callsOff).toBe(false);
    // not due at 10:00
    makeUser(4); gameQueries.upsertPlayer(4, 'a04', '09:00');
    await checkAndInitiateGameCalls(new Date('2026-12-01T15:00:00Z'));
    expect((getDb().prepare('SELECT COUNT(*) AS n FROM game_calls').get() as { n: number }).n).toBe(1);
  });
});

describe('assignStorage — the lawn is tidied in batches of three', () => {
  const t = (id: number, discovered: boolean, kind = 'town') => ({ id, kind, discovered });
  it('stores a complete batch only once every item in it was found', () => {
    expect(STORAGE_BATCH).toBe(3);
    const two = assignStorage([t(1, true), t(2, true)]);
    expect(two.map(i => i.stored)).toEqual([false, false]);
    const thirdUnseen = assignStorage([t(1, true), t(2, true), t(3, false)]);
    expect(thirdUnseen.map(i => i.stored)).toEqual([false, false, false]);
    const full = assignStorage([t(1, true), t(2, true), t(3, true), t(4, false)]);
    expect(full.map(i => i.stored)).toEqual([true, true, true, false]);
    // the newest item is never stored, even when it completes the batch
    const newest = assignStorage([t(1, true), t(2, true), t(3, true)]);
    expect(newest.map(i => i.stored)).toEqual([true, true, false]);
  });
  it('never stores avatar or ambient items and counts only town items toward a batch', () => {
    const out = assignStorage([t(1, true), t(2, true, 'avatar'), t(3, true, 'ambient'), t(4, true), t(5, true), t(6, true)]);
    expect(out.map(i => i.stored)).toEqual([true, false, false, true, true, false]);
  });
  it('a later full batch can be stored while an earlier one still has an unseen item', () => {
    const out = assignStorage([t(1, true), t(2, false), t(3, true), t(4, true), t(5, true), t(6, true), t(7, false)]);
    expect(out.map(i => i.stored)).toEqual([false, false, false, true, true, true, false]);
  });
});
