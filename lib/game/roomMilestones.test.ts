/** Zone3 room Milestones (2026-12-03): the big firsts, ticked from what the player actually did, with the day. */
import { describe, it, expect, afterAll } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH;
process.env.DB_PATH = ':memory:';
const { getDb, gameQueries } = await import('../db');
const { evaluateMilestones, roomMilestonesFor, ROOM_MILESTONES } = await import('./roomMilestones');
const { existsSync } = await import('node:fs');
afterAll(() => { process.env.DB_PATH = ORIGINAL_DB_PATH; });

const base: Parameters<typeof evaluateMilestones>[0] = { metOn: '2026-12-01 10:00:00', onboarded: true, days: 3, energy: 0, answeredCallDates: [], goalDates: [], ownGoalOn: null, firstItemOn: null, adventureStartedOn: null, storyOn: null };
const doneIds = (v: ReturnType<typeof evaluateMilestones>) => v.filter(m => m.done).map(m => m.id);

describe('room milestones', () => {
  it('copy is plain, ids unique, every icon is a real file', () => {
    expect(new Set(ROOM_MILESTONES.map(m => m.id)).size).toBe(ROOM_MILESTONES.length);
    for (const m of ROOM_MILESTONES) {
      for (const t of [m.title, m.about, m.how]) { expect(t).not.toMatch(/[—–;]/); expect(t).not.toMatch(/\b(avatar|town|unlock)\b/i); }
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
  });
});
