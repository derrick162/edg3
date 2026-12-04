/** Zone3 room Milestones (2026-12-03): the big firsts, ticked from what the player actually did, with the day. */
import { describe, it, expect, afterAll } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH;
process.env.DB_PATH = ':memory:';
const { getDb, gameQueries } = await import('../db');
const { evaluateMilestones, roomMilestonesFor, ROOM_MILESTONES, musicUnlockedAt, streakReachedOn } = await import('./roomMilestones');
const { REFLECTIONS, GROWN_REFLECTION_ID, GROWN_OPENS_ON_DAY } = await import('./reflections');
const { existsSync } = await import('node:fs');
afterAll(() => { process.env.DB_PATH = ORIGINAL_DB_PATH; });

const base: Parameters<typeof evaluateMilestones>[0] = { metOn: '2026-12-01 10:00:00', onboarded: true, days: 3, energy: 0, answeredCallDates: [], goalDates: [], ownGoalOn: null, firstItemOn: null, adventureStartedOn: null, storyOn: null };
const doneIds = (v: ReturnType<typeof evaluateMilestones>) => v.filter(m => m.done).map(m => m.id);

describe('room milestones', () => {
  it('copy is plain, ids unique, every icon is a real file', () => {
    expect(new Set(ROOM_MILESTONES.map(m => m.id)).size).toBe(ROOM_MILESTONES.length);
    for (const m of ROOM_MILESTONES) {
      for (const t of [m.title, m.about, m.how]) { expect(t).not.toMatch(/[—–;]/); expect(t).not.toMatch(/\b(avatar|town)\b/i); }
      expect(existsSync(`public${m.icon}`), m.icon).toBe(true);
    }
  });
  it('a new player has met Orbit and nothing else', () => {
    expect(doneIds(evaluateMilestones(base))).toEqual(['meet']);
    expect(evaluateMilestones(base)[0].on).toBe('2026-12-01');
    expect(doneIds(evaluateMilestones({ ...base, onboarded: false }))).toEqual([]);
  });
  it('ticks each first with the day it happened, and keeps reflections, adventures and the gift out of goals', () => {
    const v = evaluateMilestones({ ...base, days: 31,
      answeredCallDates: ['2026-12-03', '2026-12-02', ...Array.from({ length: 8 }, (_, i) => `2026-12-${String(10 + i).padStart(2, '0')}`)],
      goalDates: [{ date: '2026-12-01', goal_id: 'reflection:work_cooldown' }, { date: '2026-12-01', goal_id: 'adventure:3' }, { date: '2026-12-01', goal_id: 'welcome_gift' }, { date: '2026-12-02', goal_id: 'water' }],
      ownGoalOn: '2026-12-04 08:00:00', firstItemOn: '2026-12-02 09:00:00', adventureStartedOn: '2026-12-05T10:00:00Z', storyOn: '2026-12-05 19:00:00' });
    const on = Object.fromEntries(v.map(m => [m.id, m.on]));
    expect(on).toMatchObject({ first_call: '2026-12-02', first_goal: '2026-12-02', first_reflection: '2026-12-01', first_own_goal: '2026-12-04', first_item: '2026-12-02', first_adventure: '2026-12-05', first_story: '2026-12-05', ten_calls: '2026-12-17', week: '2026-12-07', month: '2026-12-30' });
  });
  it('no "full day" milestone (Derrick: unclear), and the alien pet sits second', () => {
    expect(ROOM_MILESTONES.map(m => m.id)).not.toContain('full_day');
    expect(ROOM_MILESTONES[1].id).toBe('pet');
  });
  it('new music unlocks at 15 energy, sits third, and stays unlocked once reached', () => {
    expect(ROOM_MILESTONES[2].id).toBe('music');
    const music = (o: Partial<typeof base>) => evaluateMilestones({ ...base, ...o }).find(m => m.id === 'music')!;
    expect(music({ energy: 8, days: 2 })).toMatchObject({ done: false, progress: 'Day 2 of 3, or 8 of 15 energy' });
    expect(music({ energy: 3, musicOn: '2026-12-02 20:00:00' })).toMatchObject({ done: true, on: '2026-12-02', progress: 'Pick a song in Settings.' });
    expect(music({}).how).toMatch(/day 3/);
  });
  it('the pet is ready on day 5 or at 20 energy, whichever comes first, and never spends energy', () => {
    const pet = (o: Partial<typeof base>) => evaluateMilestones({ ...base, ...o }).find(m => m.id === 'pet')!;
    expect(pet({ days: 2, energy: 3 })).toMatchObject({ ready: false, done: false, progress: 'Day 2 of 5, or 3 of 20 energy' });
    expect(pet({ days: 5, energy: 0 })).toMatchObject({ ready: true, done: false });
    expect(pet({ days: 1, energy: 20 }).ready).toBe(true);
    expect(pet({ days: 9, energy: 40 }).progress).toBe('Your egg is ready. Tap Hatch it in the room.');
    expect(pet({ days: 9, petHatchedOn: '2026-12-09 10:00:00' })).toMatchObject({ done: true, on: '2026-12-09', progress: null });
    expect(pet({ days: 9, onboarded: false }).ready).toBe(false);
    expect(ROOM_MILESTONES[1].how).toMatch(/costs nothing/);
  });
  it('reads a real player from the database', () => {
    getDb().prepare("INSERT OR IGNORE INTO users (id, email, password_hash, name, phone_number, timezone) VALUES (1, 'h@example.com', 'x', 'Derrick F', '+15550001111', 'America/Toronto')").run();
    gameQueries.upsertPlayer(1, 'a04', '09:00');
    const r = roomMilestonesFor(1);
    expect(r.total).toBe(ROOM_MILESTONES.length);
    expect(r.done).toBe(0); // welcome questions not answered yet
    // music: reaching 15 energy records the unlock, and a later drop (a pet's meal) keeps it
    expect(musicUnlockedAt(1)).toBeNull();
    gameQueries.addEnergy(1, 15);
    expect(musicUnlockedAt(1)).not.toBeNull();
    gameQueries.addEnergy(1, -10);
    expect(musicUnlockedAt(1)).not.toBeNull();
    expect(roomMilestonesFor(1).milestones.find(m => m.id === 'music')?.done).toBe(true);
  });
  it('new music also opens on day 3 with no energy at all', () => {
    getDb().prepare('DELETE FROM game_milestones').run();
    gameQueries.addEnergy(1, -gameQueries.getEnergy(1));
    expect(musicUnlockedAt(1)).toBeNull();
    getDb().prepare("UPDATE game_players SET created_at = datetime('now', '-3 days') WHERE user_id = 1").run();
    expect(musicUnlockedAt(1)).not.toBeNull();
  });
  it('the second song is open only once music is unlocked', async () => {
    const { ROOM_TRACKS, trackFor } = await import('./mode');
    expect(ROOM_TRACKS.length).toBeGreaterThanOrEqual(2); expect(ROOM_TRACKS[0].locked).toBe(false);
    expect(trackFor('waves2', false).id).toBe('waves'); expect(trackFor('waves2', true).id).toBe('waves2');
    expect(trackFor('nope', true).id).toBe('waves'); expect(existsSync(`public${ROOM_TRACKS[1].src}`)).toBe(true);
  });
});

describe('the 25 milestones (Derrick, 2026-12-03)', () => {
  const dates = (n: number, from = '2026-01-01') => Array.from({ length: n }, (_, i) => { const t = new Date(from + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + i); return t.toISOString().slice(0, 10); });
  const find = (v: ReturnType<typeof evaluateMilestones>, id: string) => v.find(m => m.id === id)!;
  it('there are 25', () => { expect(ROOM_MILESTONES).toHaveLength(25); });
  it('calls at 25, 50, 75 and 100, with the count on the way', () => {
    const v = evaluateMilestones({ ...base, answeredCallDates: dates(60) });
    expect(find(v, 'calls_25').on).toBe(dates(60)[24]); expect(find(v, 'calls_50').on).toBe(dates(60)[49]);
    expect(find(v, 'calls_75').done).toBe(false); expect(find(v, 'calls_75').progress).toBe('60 of 75 calls');
    expect(find(v, 'calls_100').progress).toBe('60 of 100 calls');
  });
  it('seven days in a row, and a missed day starts a new run', () => {
    expect(streakReachedOn(['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08', '2026-01-09', '2026-01-10', '2026-01-11'], 7)).toBe('2026-01-11');
    expect(streakReachedOn(dates(6), 7)).toBeNull();
    expect(find(evaluateMilestones({ ...base, answeredCallDates: dates(6) }), 'call_streak').progress).toBe('6 of 7 days in a row');
    expect(find(evaluateMilestones({ ...base, answeredCallDates: [...dates(7), '2026-01-07'] }), 'call_streak').on).toBe('2026-01-07');
  });
  it('items at ten and thirty, reflections, goals, adventures, a hundred days', () => {
    const v = evaluateMilestones({ ...base, days: 100, itemDates: dates(30), adventureDates: dates(10),
      goalDates: [...dates(50).map(d => ({ date: d, goal_id: 'water' })), ...dates(10).map(d => ({ date: d, goal_id: 'reflection:mood_log' })), { date: '2026-03-01', goal_id: `reflection:${GROWN_REFLECTION_ID}` }] });
    for (const id of ['ten_items', 'all_items', 'ten_reflections', 'goals_50', 'ten_adventures', 'days_100', 'grown']) expect(find(v, id).done).toBe(true);
    expect(find(v, 'all_items').on).toBe(dates(30)[29]); expect(find(v, 'grown').on).toBe('2026-03-01');
    expect(find(evaluateMilestones({ ...base, itemDates: dates(5) }), 'all_items').progress).toBe('5 of 30 things');
  });
  it("How I've grown is a real reflection that opens on day 14", () => {
    const r = REFLECTIONS.find(x => x.id === GROWN_REFLECTION_ID)!;
    expect(r).toBeTruthy(); expect(r.opensOnDay).toBe(GROWN_OPENS_ON_DAY); expect(r.categories).toContain('big');
    expect(find(evaluateMilestones(base), 'grown').how).toContain(`day ${GROWN_OPENS_ON_DAY}`);
    // the row shows the way there, so the player knows why it is not in the list yet (Derrick, 2026-12-03)
    expect(find(evaluateMilestones({ ...base, days: 3 }), 'grown').progress).toBe(`Day 3 of ${GROWN_OPENS_ON_DAY}. Then it is waiting in Reflections, Big picture.`);
    expect(find(evaluateMilestones({ ...base, days: GROWN_OPENS_ON_DAY }), 'grown').progress).toBe('Open now: Reflections, Big picture tab.');
    for (const t of [r.opener, ...r.beats, r.close]) expect(t).not.toMatch(/[—–]/);
  });
});
