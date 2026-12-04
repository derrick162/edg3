/**
 * Zone3: goals of the player's own (2026-12-03). Create with an icon from the set, join today's list, tick for energy,
 * show in the breakdown with the chosen icon, delete without losing the earned energy or old rows' labels.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH;
process.env.DB_PATH = ':memory:';

const { getDb, gameQueries, USER_SCOPED_DELETE_ORDER } = await import('../db');
const { createCustomGoal, deleteCustomGoal, customGoalsFor, resolveGoal, cleanCustomGoalText, CUSTOM_GOAL_MAX, CUSTOM_GOAL_TEXT_MAX } = await import('./customGoals');
const { CUSTOM_GOAL_ICONS, customGoalIconSrc } = await import('./customGoalIcons');
const { todaysGoals, completeGoal, setGoalPlan, planGoalsFor, HOME_GOAL_MAX } = await import('./goals');
const { energyLedger } = await import('./energyLedger');
const { GOAL_CATALOG, GOAL_CATEGORIES } = await import('./onboarding');
const { existsSync } = await import('node:fs');

afterAll(() => { process.env.DB_PATH = ORIGINAL_DB_PATH; });
beforeEach(() => {
  const db = getDb();
  for (const t of ['game_goal_log', 'game_custom_goals', 'game_events', 'game_world_items', 'game_calls', 'game_players', 'briefings']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare("INSERT OR IGNORE INTO users (id, email, password_hash, name, phone_number, timezone) VALUES (1, 'h@example.com', 'x', 'Derrick F', '+15550001111', 'America/Toronto')").run();
  gameQueries.upsertPlayer(1, 'a04', '09:00');
});

describe('the icon set', () => {
  it('every pickable icon is a real file in public/game/art/icons, keys are unique', () => {
    const keys = new Set<string>();
    for (const i of CUSTOM_GOAL_ICONS) {
      expect(keys.has(i.key), i.key).toBe(false); keys.add(i.key);
      expect(existsSync(`public${customGoalIconSrc(i.key)}`), i.key).toBe(true);
      expect(i.label).not.toMatch(/[—–]/);
    }
    expect(customGoalIconSrc('../../etc/passwd')).toBeUndefined();
  });
  it('the four categories from Finch exist with at least five goals each, and the welcome answers point at them', () => {
    for (const c of ['gratitude', 'hygiene', 'nutrition', 'productivity']) {
      expect(GOAL_CATEGORIES.some(x => x.id === c), c).toBe(true);
      expect(GOAL_CATALOG.filter(g => g.category === c).length, c).toBeGreaterThanOrEqual(5);
    }
    expect(GOAL_CATEGORIES.some(x => x.id === 'mine')).toBe(false); // the Mine tab is the player's own, not a catalog chip
  });
});

describe('a goal of my own', () => {
  it('cleans the words, needs an icon from the set, and caps the count and the length', () => {
    expect(cleanCustomGoalText('  Read \n ten   pages\t')).toBe('Read ten pages');
    expect(createCustomGoal(1, 'x', 'goal-book')).toMatchObject({ ok: false, error: /few words/ });
    expect(createCustomGoal(1, 'a'.repeat(CUSTOM_GOAL_TEXT_MAX + 1), 'goal-book')).toMatchObject({ ok: false, error: /under/ });
    expect(createCustomGoal(1, 'Read ten pages', 'not-an-icon')).toMatchObject({ ok: false, error: /icon/ });
    expect(createCustomGoal(1, 'Read ten pages', '../secret')).toMatchObject({ ok: false, error: /icon/ });
    for (let i = 0; i < CUSTOM_GOAL_MAX; i++) expect(createCustomGoal(1, `Goal number ${i}`, 'goal-book').ok).toBe(true);
    expect(createCustomGoal(1, 'One too many', 'goal-book')).toMatchObject({ ok: false, error: /Up to/ });
  });
  it('is a tap goal worth 1 energy with the chosen icon, resolves by id, and is listed under Mine', () => {
    const r = createCustomGoal(1, 'Read ten pages', 'goal-book');
    expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.goal).toMatchObject({ id: expect.stringMatching(/^custom:\d+$/), text: 'Read ten pages', kind: 'check', energy: 1, category: 'mine', icon: '/game/art/icons/goal-book.png', custom: true });
    const id = r.goal.id;
    expect(resolveGoal(1, id)?.text).toBe('Read ten pages');
    expect(resolveGoal(1, 'custom:999')).toBeUndefined();
    expect(resolveGoal(1, 'custom:abc')).toBeUndefined();
    expect(resolveGoal(1, 'water')?.id).toBe('water');
    expect(customGoalsFor(1).map(g => g.id)).toEqual([id]);
    const v = todaysGoals(1);
    expect(v.mine).toEqual([expect.objectContaining({ id, inPlan: false })]);
    expect(v.mineLeft).toBe(CUSTOM_GOAL_MAX - 1);
  });
  it('another player cannot see or tick it', () => {
    getDb().prepare("INSERT OR IGNORE INTO users (id, email, password_hash, name, phone_number, timezone) VALUES (2, 'o@example.com', 'x', 'Other', '+15550002222', 'UTC')").run();
    gameQueries.upsertPlayer(2, 'a04', '09:00');
    const r = createCustomGoal(1, 'Read ten pages', 'goal-book'); if (!r.ok) throw new Error(r.error);
    expect(resolveGoal(2, r.goal.id)).toBeUndefined();
    expect(customGoalsFor(2)).toEqual([]);
    expect(setGoalPlan(2, [r.goal.id, 'water'])).toMatchObject({ ok: true, goals: [expect.objectContaining({ id: 'water' })] });
    expect(completeGoal(2, r.goal.id, 'check')).toMatchObject({ ok: false });
  });
  it('joins the list, is ticked once a day for 1 energy, and shows in the breakdown with its icon', () => {
    const r = createCustomGoal(1, 'Read ten pages', 'goal-book'); if (!r.ok) throw new Error(r.error);
    const plan = planGoalsFor(1).map(g => g.id);
    expect(setGoalPlan(1, [...plan.slice(0, HOME_GOAL_MAX - 1), r.goal.id]).ok).toBe(true);
    const id = r.goal.id;
    expect(todaysGoals(1).goals.some(g => g.id === id && g.icon === '/game/art/icons/goal-book.png')).toBe(true);
    expect(todaysGoals(1).mine[0].inPlan).toBe(true);
    const c1 = completeGoal(1, id, 'check'); expect(c1).toMatchObject({ ok: true, created: true, gained: 1, energy: 1 });
    const c2 = completeGoal(1, id, 'check'); expect(c2).toMatchObject({ ok: true, created: false, gained: 0, energy: 1 });
    expect(completeGoal(1, id, 'photo')).toMatchObject({ ok: true, created: false }); // same row, no second energy
    const led = energyLedger(1);
    expect(led.entries.find(e => e.goalId === id)).toMatchObject({ kind: 'goal', label: 'Read ten pages', amount: 1, icon: '/game/art/icons/goal-book.png' });
  });
  it('deleting it hides it from the list and from Mine, keeps the energy and the old row\'s words', () => {
    const r = createCustomGoal(1, 'Read ten pages', 'goal-book'); if (!r.ok) throw new Error(r.error);
    const id = r.goal.id;
    setGoalPlan(1, ['water', id]);
    completeGoal(1, id, 'check');
    expect(deleteCustomGoal(1, id)).toEqual({ ok: true });
    expect(deleteCustomGoal(1, id)).toMatchObject({ ok: false });
    expect(deleteCustomGoal(1, 'water')).toMatchObject({ ok: false });
    expect(customGoalsFor(1)).toEqual([]);
    expect(planGoalsFor(1).map(g => g.id)).toEqual(['water']);
    expect(todaysGoals(1).energy).toBe(1);
    expect(energyLedger(1).entries.find(e => e.goalId === id)?.label).toBe('Read ten pages');
    expect(completeGoal(1, id, 'check')).toMatchObject({ ok: false, error: /not on your list/ });
  });
  it('is in the account deletion order', () => {
    expect(USER_SCOPED_DELETE_ORDER).toContain('game_custom_goals');
  });
});
