/**
 * Zone3 Home — Milestones: the first-month path opens by day, early for energy, the first one on the first call; idempotent.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH;
process.env.DB_PATH = ':memory:';
const { getDb, gameQueries, USER_SCOPED_DELETE_ORDER } = await import('../db');
const { MILESTONES, milestonesFor, unlockMilestone, canTravel, daysTogether } = await import('./milestones');

afterAll(() => { process.env.DB_PATH = ORIGINAL_DB_PATH; });
beforeEach(() => {
  const db = getDb();
  for (const t of ['game_milestones', 'game_goal_log', 'game_calls', 'game_players', 'briefings']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare("INSERT OR IGNORE INTO users (id, email, password_hash, name, timezone) VALUES (1, 'm@example.com', 'x', 'Derrick F', 'America/Toronto')").run();
  gameQueries.upsertPlayer(1, 'a01', '09:00');
});

describe('milestones', () => {
  it('the path is ordered by day with unique ids; the first leaf, the garden, the letter and travel are built', () => {
    const days = MILESTONES.map(m => m.day); expect([...days].sort((a, b) => a - b)).toEqual(days);
    expect(new Set(MILESTONES.map(m => m.id)).size).toBe(MILESTONES.length);
    expect(MILESTONES.filter(m => m.built).map(m => m.id)).toEqual(['first_leaf', 'garden', 'letter', 'travel']);
    expect(USER_SCOPED_DELETE_ORDER).toContain('game_milestones');
  });
  it('day 1: nothing is open; the first leaf needs an answered call; others open early for energy only', () => {
    expect(daysTogether(1)).toBe(1);
    const v = milestonesFor(1);
    expect(v.milestones.every(m => m.status !== 'unlocked')).toBe(true);
    expect(unlockMilestone(1, 'first_leaf')).toMatchObject({ ok: false });
    expect(unlockMilestone(1, 'travel')).toMatchObject({ ok: false });   // 0 ⚡
    gameQueries.addEnergy(1, 40);
    expect(milestonesFor(1).milestones.find(m => m.id === 'travel')?.status).toBe('available');
    const r = unlockMilestone(1, 'travel'); expect(r).toMatchObject({ ok: true, via: 'energy', energy: 10 });
    expect(canTravel(1)).toBe(true);
    expect(unlockMilestone(1, 'travel')).toMatchObject({ ok: true, already: true, energy: 10 });   // no double charge
    expect(milestonesFor(1).milestones.find(m => m.id === 'travel')).toMatchObject({ status: 'unlocked', via: 'energy' });
  });
  it('an answered call opens the first leaf for free; a set-up date two weeks back opens travel by days', () => {
    const id = gameQueries.createCall(1, '2026-12-01', 'q', 'Q?', 'manual');
    getDb().prepare("UPDATE game_calls SET status = 'answered' WHERE id = ?").run(id);
    expect(unlockMilestone(1, 'first_leaf')).toMatchObject({ ok: true, via: 'call' });
    getDb().prepare("UPDATE game_players SET created_at = datetime('now', '-15 days') WHERE user_id = 1").run();
    expect(daysTogether(1)).toBe(16);
    expect(unlockMilestone(1, 'travel')).toMatchObject({ ok: true, via: 'days', energy: 0 });
    expect(milestonesFor(1).milestones.find(m => m.id === 'overlook')?.status).toBe('available');   // day 16 reached
  });
  it('unknown ids are refused', () => { expect(unlockMilestone(1, 'nope')).toMatchObject({ ok: false }); });
});
