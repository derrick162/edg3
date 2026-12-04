/**
 * Zone3 Insights (2026-12-03): each answered call gets a mood, energy, one line and what came up (worries, wins, lifts,
 * drains), with voice signals from the call's timing; patterns (energy triggers, recurring wins, what keeps coming up,
 * one blind spot) show from three read calls. A friend noticing: no clinical words, no em dashes.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH;
process.env.DB_PATH = ':memory:';
delete process.env.ANTHROPIC_API_KEY;

const { getDb, gameQueries, briefingQueries, USER_SCOPED_DELETE_ORDER } = await import('../db');
const { encryptField } = await import('../crypto');
const { voiceSignals, voiceNote, usualVoice, parseReading, timingReading, patternsFrom, buildInsightPrompt, insightsFor, callReach, PATTERN_MIN_CALLS, READING_VERSION, forgetFailedReads, RETRY_FAILED_MS } = await import('./insights');
type CallReading = import('./insights').CallReading;

afterAll(() => { process.env.DB_PATH = ORIGINAL_DB_PATH; });
beforeEach(() => {
  forgetFailedReads();
  const db = getDb();
  for (const t of ['game_call_insights', 'game_goal_log', 'game_events', 'game_calls', 'game_players', 'briefings']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare("INSERT OR IGNORE INTO users (id, email, password_hash, name, phone_number, timezone) VALUES (1, 'h@example.com', 'x', 'Derrick F', '+15550001111', 'America/Toronto')").run();
  gameQueries.upsertPlayer(1, 'a04', '09:00');
});

const MORE = ' And the rest of the day was ordinary, I made some food, answered a few emails, tidied the kitchen a little and went for a short walk before it got dark outside.';
function answeredCall(date: string, said: string, opts: { vapi?: string; trigger?: 'scheduled' | 'manual' | 'door'; status?: 'answered' | 'missed'; raw?: boolean } = {}): number {
  const b = briefingQueries.create(1, '[Game] How was your day?', new Date().toISOString()) as { lastInsertRowid: number | bigint };
  getDb().prepare("UPDATE briefings SET transcript = ?, status = 'completed', vapi_call_id = ? WHERE id = ?")
    .run(encryptField(`AI: How was your day?\nUser: ${said}${opts.raw ? '' : MORE}\nAI: Thanks for telling me.`), opts.vapi ?? null, Number(b.lastInsertRowid));
  const id = gameQueries.createCall(1, date, 'q1', 'How was your day?', opts.trigger ?? 'scheduled');
  gameQueries.linkCallBriefing(id, Number(b.lastInsertRowid)); gameQueries.setCallStatus(id, opts.status ?? 'answered');
  return id;
}

const reading = (over: Partial<CallReading> = {}): CallReading => ({ mood: 'steady', energy: 2, line: 'You sounded settled.', worries: [], wins: [], lifts: [], drains: [], voice: null, source: 'model', ...over });
const reply = (over: Record<string, unknown> = {}) => JSON.stringify({ mood: 'tired', energy: 1, line: 'You sounded worn out after a long week at work.', worries: [{ topic: 'Work', said: 'the deadline keeps moving' }], wins: [], lifts: [], drains: [{ topic: 'late nights', said: 'up past one again' }], ...over });

describe('voice signals from the call timing', () => {
  const t0 = 1_700_000_000_000;
  const msgs = [
    { role: 'system', message: 'prompt', time: t0 },
    { role: 'bot', message: 'Hey, how was your day?', time: t0 + 1000, endTime: t0 + 4000, duration: 3000 },
    { role: 'user', message: 'It was long, honestly, work went late again and I am tired', time: t0 + 6000, endTime: t0 + 12000, duration: 6000 },
    { role: 'bot', message: 'That sounds like a lot.', time: t0 + 13000, endTime: t0 + 15000, duration: 2000 },
    { role: 'user', message: 'Yeah but my sister came over for dinner and that was really nice to see her', time: t0 + 16000, endTime: t0 + 24000, duration: 8000 },
  ];
  it('counts talk time, words, pace, pauses before answering and the share of talking', () => {
    const v = voiceSignals(msgs)!;
    expect(v.talkSec).toBe(14);
    expect(v.words).toBe(28);
    expect(v.wpm).toBe(120);
    expect(v.pauseSec).toBe(1.5);   // 2 s after the first question, 1 s after the second
    expect(v.share).toBeCloseTo(14 / 19, 2);
  });
  it('is null with no timed lines from the player, and pace waits for ten seconds of talk', () => {
    expect(voiceSignals(null)).toBeNull();
    expect(voiceSignals([{ role: 'bot', message: 'hi', time: t0 }])).toBeNull();
    expect(voiceSignals([{ role: 'user', message: 'yes', time: t0, endTime: t0 + 800, duration: 800 }])!.wpm).toBeNull();
  });
  it('says how they sounded next to their usual, plainly', () => {
    const v = { talkSec: 240, words: 700, wpm: 175, pauseSec: 2.4, share: 0.6 };
    expect(voiceNote(v, { wpm: 140, pauseSec: 1.2 })).toBe('You talked for 4 minutes, a little faster than usual and with longer pauses than usual.');
    expect(voiceNote({ ...v, wpm: 140, pauseSec: 1.2 }, { wpm: 140, pauseSec: 1.2 })).toBe('You talked for 4 minutes.');
    expect(voiceNote(v, { wpm: null, pauseSec: null })).toBe('You talked for 4 minutes.');
    expect(voiceNote(null, { wpm: 140, pauseSec: 1 })).toBeNull();
    expect(usualVoice([reading(), reading()]).wpm).toBeNull();   // needs three calls with timing
    const three = [130, 140, 150].map(w => reading({ voice: { talkSec: 100, words: 200, wpm: w, pauseSec: 1, share: 0.5 } }));
    expect(usualVoice(three)).toEqual({ wpm: 140, pauseSec: 1 });
  });
});

describe('reading a call', () => {
  it('keeps a known mood, energy 1 to 3, clean topics, at most three of each', () => {
    const r = parseReading(`Here: ${reply({ wins: [1, 2, 3, 4].map(i => ({ topic: `win ${i}`, said: 'x' })) })}`, null)!;
    expect(r.mood).toBe('tired'); expect(r.energy).toBe(1); expect(r.source).toBe('model');
    expect(r.worries).toEqual([{ topic: 'work', said: 'the deadline keeps moving' }]);
    expect(r.wins).toHaveLength(3);
  });
  it('refuses an unknown mood or energy, and never shows clinical words or dashes', () => {
    expect(parseReading(reply({ mood: 'anxious' }), null)).toBeNull();
    expect(parseReading(reply({ energy: 5 }), null)).toBeNull();
    expect(parseReading('no json here', null)).toBeNull();
    const r = parseReading(reply({ line: 'You seem depressed about work.', worries: [{ topic: 'anxiety', said: 'my anxiety is bad' }, { topic: 'money', said: 'rent is due — again' }] }), null)!;
    expect(r.line).not.toMatch(/depress/i);
    expect(r.worries).toEqual([{ topic: 'money', said: 'rent is due, again' }]);
  });
  it('without the model, a plain reading from the timing only, and pace alone never sets energy', () => {
    expect(timingReading(null)).toMatchObject({ mood: 'steady', energy: 2, source: 'timing', worries: [] });
    expect(timingReading({ talkSec: 20, words: 30, wpm: 90, pauseSec: 2, share: 0.3 }).energy).toBe(2);
    expect(timingReading({ talkSec: 300, words: 900, wpm: 180, pauseSec: 0.5, share: 0.7 }).energy).toBe(2);
  });
  it('never keeps a topic about the call itself ("Technical trouble, 2 calls")', () => {
    const r = parseReading(reply({ worries: [{ topic: 'technical trouble', said: 'your phone is doing something weird' }, { topic: 'connection', said: 'you cut out' }, { topic: 'my dad', said: 'he had a hard night' }], drains: [{ topic: 'the call', said: 'mix up' }] }), null)!;
    expect(r.worries).toEqual([{ topic: 'my dad', said: 'he had a hard night' }]);
    expect(r.drains).toEqual([]);
  });
  it('a voicemail menu or a very short answer is not read', () => {
    expect(callReach('At the tone, please record your message. When you have finished recording, you may hang up or press 1 for more options. To send a fax, press 4 now.', { talkSec: 45, words: 140, wpm: 186, pauseSec: 1, share: 0.5 })).toBe('voicemail');
    expect(callReach('Scuba diving. Months ago. Great time.', null)).toBe('brief');
    expect(callReach('Scuba diving months ago in Mexico, it was a great time and I want to go back soon, find time and book it, I am grateful to be able to go diving with friends like that again', { talkSec: 10, words: 37, wpm: 220, pauseSec: 1, share: 0.4 })).toBe('brief');
    expect(callReach('My dad was at the hospital, then rehab, and then he came back home and he can walk now, he can go to the bathroom on his own, and I was just so relieved and tired all at once', { talkSec: 55, words: 40, wpm: 44, pauseSec: 1, share: 0.5 })).toBeNull();
  });
  it('the prompt asks for the player\'s own words only, reuses labels, and never shows numbers', () => {
    const { system, user } = buildInsightPrompt('Derrick', 'Orbit', 'AI: hi\nUser: work was a lot', { talkSec: 120, words: 300, wpm: 150, pauseSec: 1.2, share: 0.6 }, { wpm: 130, pauseSec: 1 }, ['work', 'my sister']);
    expect(system).toMatch(/never a therapist/);
    expect(system).toMatch(/no diagnoses/);
    expect(user).toContain('their usual is about 130');
    expect(user).toContain('Never mention numbers');
    expect(user).toContain('work, my sister');
    expect(user).not.toMatch(/[—–]/);
    expect(user).toMatch(/poor or little sleep/);
    expect(user).toMatch(/a family member's health/);
    expect(user).toMatch(/Low even if they talk a lot/);
    expect(user).toMatch(/Never note anything about the call itself/);
    expect(user).toMatch(/only breaks a tie/);
  });
});

describe('patterns across calls', () => {
  const calls = [
    reading({ worries: [{ topic: 'work', said: 'the boss wants more' }], lifts: [{ topic: 'my sister', said: 'dinner was great' }], wins: [{ topic: 'morning walk', said: 'kept it going' }] }),
    reading({ worries: [{ topic: 'work', said: 'three things due' }], drains: [{ topic: 'late nights', said: 'another late one' }] }),
    reading({ wins: [{ topic: 'morning walk', said: 'went every day' }], lifts: [{ topic: 'morning walk', said: 'felt good' }] }),
    reading({ worries: [{ topic: 'the move', said: 'boxes' }], lifts: [{ topic: 'my sister', said: 'she helped' }] }),
    reading({ worries: [{ topic: 'work', said: 'deadline moving' }], drains: [{ topic: 'late nights', said: 'up past one' }, { topic: 'work', said: 'so much' }] }),
  ];
  it('energy triggers, recurring wins and what keeps coming up: two or more calls, newest words kept', () => {
    const p = patternsFrom(calls);
    expect(p.lifts).toEqual([{ topic: 'my sister', calls: 2, said: 'dinner was great' }]);
    expect(p.drains).toEqual([{ topic: 'late nights', calls: 2, said: 'another late one' }]);
    expect(p.wins).toEqual([{ topic: 'morning walk', calls: 2, said: 'kept it going' }]);
    expect(p.worries[0]).toEqual({ topic: 'work', calls: 3, said: 'the boss wants more' });
  });
  it('a blind spot is a worry on three or more calls (counted once a call), never going well, not on the goals list', () => {
    expect(patternsFrom(calls).blindSpot).toMatchObject({ topic: 'work', calls: 3 });
    expect(patternsFrom(calls, ['Work on the big report']).blindSpot).toBeNull();
    expect(patternsFrom([...calls, reading({ wins: [{ topic: 'work', said: 'shipped it' }] })]).blindSpot).toBeNull();
    expect(patternsFrom(calls.slice(0, 2)).blindSpot).toBeNull();
  });
});

describe('the Insights tab', () => {
  it('reads each answered call once, saves it, and leaves out missed calls and friends\' door calls', async () => {
    answeredCall('2026-12-01', 'Work was a lot and I was up past one again.', { vapi: 'call-abc-123' });
    answeredCall('2026-12-02', 'My sister came over for dinner, that was great.');
    answeredCall('2026-12-02', 'A friend', { trigger: 'door' });
    answeredCall('2026-12-02', 'nothing', { status: 'missed' });
    let asks = 0; const fetched: string[] = [];
    const reader = async () => { asks++; return reply(); };
    const fetchMessages = async (id: string) => { fetched.push(id); return null; };
    const v = await insightsFor(1, { reader, fetchMessages });
    expect(v.calls).toHaveLength(2);
    expect(v.calls.every(c => c.reading?.source === 'model')).toBe(true);
    expect(v.calls[0].moodLabel).toBe('Tired');
    expect(fetched).toEqual(['call-abc-123']);
    expect(asks).toBe(2);
    expect(v.read).toBe(2); expect(v.patterns).toBeNull(); expect(v.patternsIn).toBe(PATTERN_MIN_CALLS - 2);
    await insightsFor(1, { reader, fetchMessages });
    expect(asks).toBe(2);   // saved, never read twice
  });
  it('reads a few new calls per ask and says how many are left', async () => {
    for (let i = 1; i <= 6; i++) answeredCall(`2026-11-2${i}`, `Day ${i}: work again, and a long walk after.`);
    const reader = async () => reply();
    const first = await insightsFor(1, { reader, max: 4 });
    expect(first.pending).toBe(2);
    expect(first.calls.filter(c => c.reading).length).toBe(4);
    const second = await insightsFor(1, { reader, max: 4 });
    expect(second.pending).toBe(0);
    expect(second.patterns).not.toBeNull();
  });
  it('a failed read is shown from the timing, never saved, and rests an hour before it is tried again', async () => {
    answeredCall('2026-12-01', 'Work was a lot this week, honestly.');
    const v = await insightsFor(1, { reader: async () => { throw new Error('down'); } });
    expect(v.calls[0].reading?.source).toBe('timing');
    expect(gameQueries.callInsights(1)).toHaveLength(0);
    let asks = 0;
    const soon = await insightsFor(1, { reader: async () => { asks++; return reply(); } });
    expect(asks).toBe(0);                                  // not retried on every open
    expect(soon.calls[0].reading?.source).toBe('timing'); expect(soon.pending).toBe(0);
    expect(RETRY_FAILED_MS).toBe(60 * 60_000);
    forgetFailedReads();                                   // an hour later
    const again = await insightsFor(1, { reader: async () => reply() });
    expect(again.calls[0].reading?.source).toBe('model');
  });
  it('the tab answers at once from what is saved and reads new calls behind it', async () => {
    answeredCall('2026-12-01', 'My sister came over for dinner, that was great.');
    await insightsFor(1, { reader: async () => reply() });
    answeredCall('2026-12-02', 'Work was a lot and I was up past one again.');
    let release!: () => void; const gate = new Promise<void>(r => { release = r; });
    let asks = 0;
    const reader = async () => { asks++; await gate; return reply(); };
    const quick = await insightsFor(1, { reader, background: true });
    expect(quick.pending).toBe(1);                         // the new call, being read
    expect(quick.calls.filter(c => c.reading).length).toBe(1);
    const meanwhile = await insightsFor(1, { reader, background: true });
    expect(meanwhile.pending).toBe(1); expect(asks).toBe(1);   // never read twice at once
    release(); await new Promise(r => setTimeout(r, 20));
    const after = await insightsFor(1, { reader, background: true });
    expect(after.pending).toBe(0); expect(asks).toBe(1);
    expect(after.calls.every(c => c.reading?.source === 'model')).toBe(true);
  });
  it('voicemail and very short calls are shown as not counted, saved, and left out of the patterns', async () => {
    answeredCall('2026-12-03', 'At the tone, please record your message. When you have finished recording, you may hang up or press 1 for more options.', { raw: true });
    answeredCall('2026-12-02', 'Scuba diving. Months ago.', { raw: true });
    let asks = 0;
    const v = await insightsFor(1, { reader: async () => { asks++; return reply(); } });
    expect(asks).toBe(0);
    expect(v.calls.map(c => c.reading?.skip).sort()).toEqual(['brief', 'voicemail']);
    expect(v.calls.every(c => c.moodLabel === null && c.voiceNote === null)).toBe(true);
    expect(v.read).toBe(0);
    expect(gameQueries.callInsights(1)).toHaveLength(2);
  });
  it('readings made under older rules are read again and replaced', async () => {
    const id = answeredCall('2026-12-01', 'My dad had a hard night and I barely slept, I feel wiped out today.');
    gameQueries.saveCallInsight(1, id, JSON.stringify({ mood: 'steady', energy: 2, line: 'old', worries: [{ topic: 'technical trouble', said: 'x' }], wins: [], lifts: [], drains: [], voice: null, source: 'model' }));
    let asks = 0;
    const v = await insightsFor(1, { reader: async () => { asks++; return reply(); } });
    expect(asks).toBe(1);
    expect(v.calls[0].reading).toMatchObject({ mood: 'tired', energy: 1, v: READING_VERSION });
    expect(gameQueries.callInsights(1)).toHaveLength(1);
    expect(JSON.parse(gameQueries.callInsights(1)[0].data).line).not.toBe('old');
  });
  it('no calls yet: an empty list, no patterns', async () => {
    const v = await insightsFor(1, { reader: async () => reply() });
    expect(v).toMatchObject({ calls: [], pending: 0, read: 0, patterns: null });
  });
  it('the readings are deleted with the account, before the calls they belong to', () => {
    const i = USER_SCOPED_DELETE_ORDER.indexOf('game_call_insights');
    expect(i).toBeGreaterThanOrEqual(0);
    expect(i).toBeLessThan(USER_SCOPED_DELETE_ORDER.indexOf('game_calls'));
  });
});
