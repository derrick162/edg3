/**
 * Zone3 Adventures (2026-12-03): after the day's call the guide goes out for about eight hours and comes back with a story in two
 * lengths, one insight, Day N said plainly; the type is random and never the one before; opening the story earns the
 * energy once; the fallback stories are true to the day when the model is away.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH;
process.env.DB_PATH = ':memory:';
delete process.env.ANTHROPIC_API_KEY;

const { getDb, gameQueries, briefingQueries, USER_SCOPED_DELETE_ORDER } = await import('../db');
const { encryptField } = await import('../crypto');
const adv = await import('./adventure');
const { ADVENTURE_TYPES, ADVENTURE_ENERGY, adventureStateFor, answeredCallOn, startAdventure, pickAdventureType, adventureStoryFor, buildAdventureStoryPrompt, storyContextFor, fallbackStory, parseStory, cleanStoryText, daysTogetherFor, adventureArchiveFor, archiveAdventureStory } = adv;
const { energyLedger } = await import('./energyLedger');

const DAY = 86_400_000;
const since = (daysAgo: number) => new Date(Date.now() - daysAgo * DAY).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '');

afterAll(() => { process.env.DB_PATH = ORIGINAL_DB_PATH; });
beforeEach(() => {
  const db = getDb();
  for (const t of ['game_adventures', 'game_goal_log', 'game_events', 'game_calls', 'game_players', 'briefings']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare("INSERT OR IGNORE INTO users (id, email, password_hash, name, phone_number, timezone) VALUES (1, 'h@example.com', 'x', 'Derrick F', '+15550001111', 'America/Toronto')").run();
  gameQueries.upsertPlayer(1, 'a04', '09:00');
});
const ageAccount = (days: number) => getDb().prepare('UPDATE game_players SET created_at = ? WHERE user_id = 1').run(since(days));
const LONG = 'Honestly it was a good day, I got the report done, went for a long walk by the water, and called my sister after dinner, which I had been meaning to do all week.';
/** a call with the guide on that date (the player's own zone, America/Toronto here) */
function tookCall(date: string, said = LONG, opts: { status?: 'answered' | 'missed'; trigger?: 'scheduled' | 'manual' | 'door' } = {}): number {
  const b = briefingQueries.create(1, '[Game] How was your day?', new Date().toISOString()) as { lastInsertRowid: number | bigint };
  getDb().prepare("UPDATE briefings SET transcript = ?, status = 'completed' WHERE id = ?").run(encryptField(`AI: How was your day?
User: ${said}
AI: Thanks for telling me.`), Number(b.lastInsertRowid));
  const id = gameQueries.createCall(1, date, 'q1', 'How was your day?', opts.trigger ?? 'scheduled');
  gameQueries.linkCallBriefing(id, Number(b.lastInsertRowid)); gameQueries.setCallStatus(id, opts.status ?? 'answered');
  return id;
}
const torontoToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const createdAt = (sqlite: string) => getDb().prepare('UPDATE game_players SET created_at = ? WHERE user_id = 1').run(sqlite);

describe('the five adventures', () => {
  it('have unique ids, plain copy, and the picker never repeats the last one', () => {
    expect(ADVENTURE_TYPES.length).toBe(5);
    expect(new Set(ADVENTURE_TYPES.map(t => t.id)).size).toBe(5);
    for (const t of ADVENTURE_TYPES) for (const s of [t.title, t.label, t.scene, t.leans]) { expect(s).not.toMatch(/[—–]/); expect(s).not.toMatch(/\bavatar\b/i); expect(s).not.toMatch(/\btown\b/i); }
    for (const last of ADVENTURE_TYPES.map(t => t.id)) for (let i = 0; i < 40; i++) expect(pickAdventureType([last], Math.random).id).not.toBe(last);
    expect(pickAdventureType(['forest'], () => 0).id).toBe('garden');
    expect(pickAdventureType(['forest'], () => 0.999).id).toBe('ridge');
    expect(pickAdventureType([], () => 0).id).toBe('forest');
  });
  it('never plays the same walk twice running: after a shore adventure comes the forest (Derrick, 2026-12-04)', () => {
    const orbitClip = (id: string) => (id === 'forest' ? 'forest.mp4' : 'shore.mp4');
    for (const last of ['garden', 'flora', 'tidepool', 'ridge']) for (let i = 0; i < 20; i++) expect(pickAdventureType([last, 'garden'], Math.random, orbitClip).id).toBe('forest');
    // after the forest, a shore place not visited yet comes first
    expect(pickAdventureType(['forest', 'ridge', 'garden'], () => 0, orbitClip).id).toBe('flora');
    // the real start: Orbit back from the ridge goes to the forest next
    tookCall('2026-12-03');
    gameQueries.createAdventure(1, 'garden', '2026-12-02T15:00:00Z', '2026-12-02T16:00:00Z');
    gameQueries.createAdventure(1, 'ridge', '2026-12-02T17:00:00Z', '2026-12-02T18:00:00Z');
    getDb().prepare("UPDATE game_adventures SET opened_at = datetime('now')").run();
    const r = startAdventure(1, Math.random, new Date('2026-12-03T15:00:00Z'), 60_000);
    expect(r.ok && r.view.current?.typeId).toBe('forest');
  });
});

describe('going out', () => {
  // 2026-12-04 in Toronto (EST, UTC-5): 13:00Z is 8 AM, 15:00Z is 10 AM
  const EARLY = new Date('2026-12-04T13:00:00Z');
  it("opens each day once that day's call is taken, on day 1 too", () => {
    createdAt('2026-12-04 12:00:00');
    expect(daysTogetherFor(1, EARLY)).toBe(1);
    expect(adventureStateFor(1, EARLY)).toMatchObject({ day: 1, calledToday: false, opensHour: 10, status: 'locked', current: null });
    expect(startAdventure(1, () => 0, EARLY)).toMatchObject({ ok: false, error: /call/ });
    tookCall('2026-12-04');
    expect(adventureStateFor(1, EARLY)).toMatchObject({ calledToday: true, status: 'go' });
  });
  it("opens at 10 AM in the player's own time with no call at all, whichever comes first", () => {
    expect(adventureStateFor(1, new Date('2026-12-04T14:59:00Z')).status).toBe('locked');   // 9:59 AM
    expect(adventureStateFor(1, new Date('2026-12-04T15:00:00Z'))).toMatchObject({ calledToday: false, status: 'go' });   // 10 AM
    expect(startAdventure(1, () => 0, new Date('2026-12-04T15:00:00Z'), 60_000).ok).toBe(true);
    // late at night it is still open (11 PM Toronto is 04:00Z the next day)
    getDb().prepare('DELETE FROM game_adventures').run();
    expect(adventureStateFor(1, new Date('2026-12-05T04:00:00Z')).status).toBe('go');
  });
  it("voicemail, a few words, a missed call, yesterday's call and a friend's door call do not open it; Call me now does", () => {
    const today = '2026-12-04';
    tookCall(today, 'At the tone, please record your message. When you have finished recording, you may hang up or press 1 for more options.');
    tookCall(today, 'Busy. Talk later.');
    tookCall(today, LONG, { status: 'missed' });
    tookCall(today, LONG, { trigger: 'door' });
    tookCall('2026-01-01');
    expect(answeredCallOn(1, today)).toBe(false);
    expect(adventureStateFor(1, EARLY).status).toBe('locked');
    tookCall(today, LONG, { trigger: 'manual' });
    expect(adventureStateFor(1, EARLY).status).toBe('go');
  });
  it("one a day: after today's adventure it waits for tomorrow's call or 10 AM", () => {
    tookCall('2026-12-03');
    const r = startAdventure(1, () => 0, new Date('2026-12-03T13:00:00Z'), 60_000);
    expect(r.ok).toBe(true);
    getDb().prepare("UPDATE game_adventures SET opened_at = datetime('now')").run();
    expect(adventureStateFor(1, new Date('2026-12-03T20:00:00Z')).status).toBe('done');
    expect(adventureStateFor(1, EARLY).status).toBe('locked');   // a new day, 8 AM, no call yet
    expect(adventureStateFor(1, new Date('2026-12-04T15:00:00Z')).status).toBe('go');   // 10 AM
    tookCall('2026-12-04');
    expect(adventureStateFor(1, EARLY).status).toBe('go');
  });
  it('sends her out for eight hours, one at a time, and brings her back with a card', () => {
    ageAccount(3); tookCall('2026-12-03');
    const now = new Date('2026-12-03T15:00:00Z');
    const r = startAdventure(1, () => 0, now);
    expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.view.status).toBe('out');
    expect(r.view.current).toMatchObject({ typeId: 'forest', title: 'Exploring a glowing forest', startedAt: '2026-12-03T15:00:00Z', endsAt: '2026-12-03T23:00:00Z', back: false, opened: false });
    expect(startAdventure(1, () => 0, now)).toMatchObject({ ok: false, error: /already out/ });
    expect(adventureStateFor(1, new Date('2026-12-03T22:59:00Z')).status).toBe('out');
    const back = adventureStateFor(1, new Date('2026-12-03T23:00:00Z'));
    expect(back.status).toBe('back'); expect(back.current?.back).toBe(true);
    expect(startAdventure(1, () => 0, new Date('2026-12-03T23:30:00Z'))).toMatchObject({ ok: false, error: /story/ });
  });
  it('a shorter day out is allowed by the dev override, and the next type is never the last', () => {
    ageAccount(3); tookCall('2026-12-03');
    const now = new Date('2026-12-03T15:00:00Z');
    const r = startAdventure(1, () => 0, now, 60_000);
    expect(r.ok && r.view.current?.endsAt).toBe('2026-12-03T15:01:00Z');
    process.env.ZONE3_ADVENTURE_MINUTES = '2'; expect(adv.adventureDurationMs()).toBe(120_000);
    delete process.env.ZONE3_ADVENTURE_MINUTES; expect(adv.adventureDurationMs()).toBe(8 * 3_600_000);
    expect(gameQueries.recentAdventureTypes(1)).toEqual(['forest']);
    expect(pickAdventureType(gameQueries.recentAdventureTypes(1), () => 0).id).toBe('garden');
  });
});

describe('energy brings her home sooner', () => {
  it('takes 10 minutes off per point, counted live, never under an hour', () => {
    ageAccount(3); tookCall('2026-12-03');
    const now = new Date('2026-12-03T15:00:00Z');
    expect(startAdventure(1, () => 0, now).ok).toBe(true);
    expect(adventureStateFor(1, now).current).toMatchObject({ endsAt: '2026-12-03T23:00:00Z', soonerMinutes: 0 });
    gameQueries.addEnergy(1, 36); // 6 hours sooner: back at 17:00
    expect(adventureStateFor(1, now).current).toMatchObject({ endsAt: '2026-12-03T17:00:00Z', soonerMinutes: 360 });
    expect(adventureStateFor(1, new Date('2026-12-03T16:59:00Z')).status).toBe('out');
    expect(adventureStateFor(1, new Date('2026-12-03T17:00:00Z')).status).toBe('back');
    gameQueries.addEnergy(1, 100); // floor: an hour
    expect(adventureStateFor(1, now).current).toMatchObject({ endsAt: '2026-12-03T16:00:00Z', soonerMinutes: 420 });
    expect(adv.effectiveEndsAt('2026-12-03T15:00:00Z', '2026-12-03T15:01:00Z', 50).toISOString()).toBe('2026-12-03T15:01:00.000Z'); // a dev trip shorter than an hour stays as is
  });
  it('every adventure says where she is walking to along the coast, in plain words', () => {
    for (const t of ADVENTURE_TYPES) { expect(t.away.length).toBeGreaterThan(10); expect(t.away).not.toMatch(/[—–;]/); expect(t.away).not.toMatch(/^[A-Z]/); }
  });
});

describe('the story', () => {
  it('is not told while she is out', async () => {
    ageAccount(3); tookCall(torontoToday());
    expect(startAdventure(1, () => 0, new Date()).ok).toBe(true);
    expect(await adventureStoryFor(1)).toMatchObject({ ok: false, error: /still out/ });
  });
  it('the prompt carries Day N, the days known, the landing alone, the scene, and the player\'s own words', () => {
    createdAt('2026-11-29 10:00:00');
    const b = briefingQueries.create(1, '[Game] How was your day?', new Date().toISOString()) as { lastInsertRowid: number | bigint };
    getDb().prepare("UPDATE briefings SET transcript = ?, status = 'completed' WHERE id = ?").run(encryptField('AI: How was your day?\nUser: Honestly my dad is doing better and I slept okay.\nAI: Good.'), Number(b.lastInsertRowid));
    const callId = gameQueries.createCall(1, '2026-12-02', 'q1', 'How was your day?', 'scheduled');
    gameQueries.linkCallBriefing(callId, Number(b.lastInsertRowid)); gameQueries.setCallStatus(callId, 'answered');
    const id = gameQueries.createAdventure(1, 'ridge', '2026-12-03T10:00:00Z', '2026-12-03T18:00:00Z');
    const ctx = storyContextFor(1, gameQueries.getAdventure(1, id)!, new Date('2026-12-03T19:00:00Z'));
    expect(ctx.day).toBe(5); expect(ctx.firstName).toBe('Derrick'); expect(ctx.type.id).toBe('ridge');
    expect(ctx.calls[0].said.join(' ')).toContain('my dad is doing better');
    const { system, user } = buildAdventureStoryPrompt(ctx);
    expect(system).toContain('landed on alone, 4 days ago');
    expect(system).toMatch(/Never call yourself an avatar/);
    expect(user).toContain('It is Day 5.');
    expect(user).toContain('known Derrick for 5 days');
    expect(user).toContain('see where the roads go');
    expect(user).toContain('my dad is doing better');
    expect(user).toMatch(/one insight, and only one/);
    expect(user).toMatch(/"full": "..."/);
  });
  it('parses the model\'s JSON, cleans dashes, and refuses thin or off-script replies', () => {
    const full = Array.from({ length: 40 }, (_, i) => `Sentence number ${i} about the glowing forest and the stones I left behind me.`).join(' ');
    const short = Array.from({ length: 12 }, (_, i) => `Short line ${i} about the forest — and the way back.`).join(' ');
    const ok = parseStory(`Here you go:\n${JSON.stringify({ full, short, insight: 'One stone, then the next.' })}`);
    expect(ok).not.toBeNull(); expect(ok!.short).not.toMatch(/—/); expect(ok!.insight).toBe('One stone, then the next.');
    expect(parseStory('no json here')).toBeNull();
    expect(parseStory(JSON.stringify({ full: 'too short', short: 'x' }))).toBeNull();
    expect(parseStory(JSON.stringify({ full: full + ' I am your avatar.', short }))).toBeNull();
    expect(cleanStoryText('A line — with a dash; and *a gesture* [stage]\n\n\nnext  para', 500)).toBe('A line, with a dash, and\n\nnext para');
    expect(cleanStoryText('First sentence here. Second sentence that runs long and will be cut off somewhere.', 40)).toBe('First sentence here.');
  });
  it('without the model, the fallback is true to the day and the first opening earns the energy once', async () => {
    ageAccount(2);
    // noon in Toronto today, so the adventure (out 9 hours before) started on the same local day whatever time the test runs
    const now = new Date(`${torontoToday()}T17:00:00Z`); const iso = (ms: number) => new Date(now.getTime() + ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
    gameQueries.createAdventure(1, 'tidepool', iso(-9 * 3_600_000), iso(-3_600_000));
    const r = await adventureStoryFor(1, undefined, now);
    expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.fromModel).toBe(false); expect(r.gained).toBe(ADVENTURE_ENERGY); expect(r.energy).toBe(ADVENTURE_ENERGY);
    expect(r.story.full).toContain('Day 3'); expect(r.story.full).toContain('3 days'); expect(r.story.full).toMatch(/tide/);
    expect(r.story.short.split(/\s+/).length).toBeLessThan(r.story.full.split(/\s+/).length);
    for (const s of [r.story.full, r.story.short, r.story.insight]) { expect(s).not.toMatch(/[—–]/); expect(s).not.toMatch(/\bavatar\b/i); }
    const again = await adventureStoryFor(1, undefined, now);
    expect(again.ok && again.gained).toBe(0); expect(again.ok && again.story.full).toBe(r.story.full);
    expect(gameQueries.getEnergy(1)).toBe(ADVENTURE_ENERGY);
    const led = energyLedger(1);
    expect(led.entries[0]).toMatchObject({ kind: 'adventure', label: 'Orbit back from the tide pool', amount: ADVENTURE_ENERGY });
    // opened today: one a day
    expect(adventureStateFor(1, now).status).toBe('done');
  });
  it('uses the model when it answers well, caches the result, and falls back when it does not', async () => {
    createdAt('2026-12-01 10:00:00');
    gameQueries.createAdventure(1, 'garden', '2026-12-03T06:00:00Z', '2026-12-03T14:00:00Z');
    let calls = 0;
    const full = Array.from({ length: 40 }, (_, i) => `Day 3 in the garden, line ${i}, with my hands in the soil and you in my head.`).join(' ');
    const short = Array.from({ length: 12 }, (_, i) => `Short garden line ${i}, with my hands in the soil and the sea behind me.`).join(' ');
    const model = async () => { calls++; return JSON.stringify({ full, short, insight: 'Small care adds up.' }); };
    const r = await adventureStoryFor(1, model, new Date('2026-12-03T15:00:00Z'));
    expect(r.ok && r.fromModel).toBe(true); expect(r.ok && r.story.insight).toBe('Small care adds up.');
    await adventureStoryFor(1, model, new Date('2026-12-03T15:01:00Z'));
    expect(calls).toBe(1);
    getDb().prepare('DELETE FROM game_adventures').run(); getDb().prepare('DELETE FROM game_goal_log').run();
    gameQueries.createAdventure(1, 'flora', '2026-12-03T06:00:00Z', '2026-12-03T14:00:00Z');
    const bad = await adventureStoryFor(1, async () => 'I cannot do that.', new Date('2026-12-03T15:00:00Z'));
    expect(bad.ok && bad.fromModel).toBe(false); expect(bad.ok && bad.story.full).toContain('Day 3');
    const thrown = await adventureStoryFor(1, async () => { throw new Error('down'); }, new Date('2026-12-03T15:00:00Z'));
    expect(thrown.ok).toBe(true);
  });
  it('every fallback story names the day, says how long she has known them, and stays in the room\'s words', () => {
    for (const type of ADVENTURE_TYPES) for (const day of [2, 7, 30]) {
      const s = fallbackStory({ firstName: 'Derrick', avatarName: 'Orbit', persona: '', day, type, timeOfDay: 'evening', calls: [], goals: [] });
      expect(s.full).toContain(`Day ${day}`); expect(s.full).toContain(`${day} days`);
      expect(s.short.length).toBeLessThan(s.full.length); expect(s.insight.length).toBeGreaterThan(20);
      for (const t of [s.full, s.short, s.insight]) { expect(t).not.toMatch(/[—–;]/); expect(t).not.toMatch(/\bavatar\b|\btown\b|\bEdge\b/); }
    }
  });
  it('a call while she is out knows where she is, and does not count that trip as done (copy check 2026-12-20)', async () => {
    const { outingsFor } = await import('./calls');
    gameQueries.createAdventure(1, 'ridge', '2026-12-18T15:00:00Z', '2026-12-18T23:00:00Z');
    expect(outingsFor(1, new Date('2026-12-18T16:00:00Z'))).toEqual({ count: 0, last: null, now: 'heading up the coast toward the ridge' });
    expect(outingsFor(1, new Date('2026-12-19T01:00:00Z'))).toEqual({ count: 1, last: 'the ridge', now: null });
    gameQueries.createAdventure(1, 'forest', '2026-12-19T15:00:00Z', '2026-12-19T23:00:00Z');
    expect(outingsFor(1, new Date('2026-12-19T16:00:00Z'))).toEqual({ count: 1, last: 'the ridge', now: 'deep in a glowing forest past the far end of the beach' });
  });
  it('is in the account deletion order', () => { expect(USER_SCOPED_DELETE_ORDER).toContain('game_adventures'); });
});

describe("the archive (Adventures on the guide's screen)", () => {
  it("lists every heard story, newest first; Archive story puts today's away once, and the room says next adventure tomorrow", async () => {
    getDb().prepare('DELETE FROM game_adventures').run(); getDb().prepare('DELETE FROM game_goal_log').run();
    createdAt('2026-12-01 10:00:00');
    const a1 = gameQueries.createAdventure(1, 'garden', '2026-12-02T06:00:00Z', '2026-12-02T14:00:00Z');
    expect(adventureArchiveFor(1)).toMatchObject({ count: 1, stories: [] });            // not heard yet: not listed
    expect(archiveAdventureStory(1, a1)).toBe(false);                                  // and cannot be archived
    await adventureStoryFor(1, undefined, new Date('2026-12-02T15:00:00Z'));
    const a2 = gameQueries.createAdventure(1, 'forest', new Date(Date.now() - 9 * 3_600_000).toISOString(), new Date(Date.now() - 3_600_000).toISOString());
    await adventureStoryFor(1);
    const list = adventureArchiveFor(1);
    expect(list.count).toBe(2);
    expect(list.stories.map(s => s.id)).toEqual([a2, a1]);
    expect(list.stories[0]).toMatchObject({ typeId: 'forest', title: 'Exploring a glowing forest', voice: { short: false, full: false } });
    expect(list.stories[0].full.length).toBeGreaterThan(list.stories[0].short.length);
    expect(adventureStateFor(1).current?.archived).toBe(false);
    expect(archiveAdventureStory(1, a2)).toBe(true);
    expect(archiveAdventureStory(1, a2)).toBe(false);
    expect(adventureStateFor(1).current?.archived).toBe(true);
    expect(adventureArchiveFor(1).stories).toHaveLength(2);                            // still listed
    expect(archiveAdventureStory(2, a1)).toBe(false);                                  // never someone else's
  });
});
