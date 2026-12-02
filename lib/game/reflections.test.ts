/**
 * Zone3 Home — Reflections: library shape, prompt guide, and the energy an answered reflection call earns (once a day).
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH;
process.env.DB_PATH = ':memory:';
const { getDb, gameQueries } = await import('../db');
const { REFLECTIONS, REFLECTION_CATEGORIES, reflectionById, reflectionsIn, reflectionGuide } = await import('./reflections');
const { completeGoalsForCall, todaysGoals, todayFor } = await import('./goals');
const { buildGameSystemPrompt } = await import('./prompt');

afterAll(() => { process.env.DB_PATH = ORIGINAL_DB_PATH; });
beforeEach(() => {
  const db = getDb();
  for (const t of ['game_goal_log', 'game_messages', 'game_events', 'game_world_items', 'game_calls', 'game_players', 'briefings']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare("INSERT OR IGNORE INTO users (id, email, password_hash, name, phone_number, timezone) VALUES (1, 'r@example.com', 'x', 'Derrick F', '+15550001111', 'America/Toronto')").run();
  gameQueries.upsertPlayer(1, 'a01', '09:00');
});

describe('reflection library', () => {
  it('has unique ids, known categories, three to five beats each, and every tab has at least four', () => {
    const ids = new Set<string>(); const cats = new Set(REFLECTION_CATEGORIES.map(c => c.id));
    for (const r of REFLECTIONS) {
      expect(ids.has(r.id), r.id).toBe(false); ids.add(r.id);
      expect(r.categories.length, r.id).toBeGreaterThan(0); for (const c of r.categories) expect(cats.has(c), `${r.id}:${c}`).toBe(true);
      expect(r.beats.length, r.id).toBeGreaterThanOrEqual(3); expect(r.beats.length, r.id).toBeLessThanOrEqual(5);
      expect(r.opener.length, r.id).toBeGreaterThan(15); expect(r.close.length, r.id).toBeGreaterThan(15);
      expect(r.energy).toBe(r.deep ? 5 : 3);
    }
    for (const c of REFLECTION_CATEGORIES) expect(reflectionsIn(c.id).length, c.id).toBeGreaterThanOrEqual(4);
    expect(REFLECTIONS.length).toBeGreaterThanOrEqual(50);
  });
  it('the guide lands in the system prompt with the opener as the headline question', () => {
    const r = reflectionById('triggers')!;
    const guide = reflectionGuide(r, 'Derrick');
    expect(guide).toContain('GUIDED REFLECTION'); expect(guide).toContain(r.beats[0]); expect(guide).toContain('run a little longer');
    const p = buildGameSystemPrompt({ firstName: 'Derrick', avatarName: 'Vinyl', dateStr: 'Mon', question: r.opener, isFirstGameCall: false, previousEcho: null, guide } as never);
    expect(p).toContain(r.opener); expect(p).toContain(guide);
  });
  it('an answered reflection call earns its energy once per day and shows as done today', () => {
    const id = gameQueries.createCall(1, todayFor(1), 'reflection:savoring', reflectionById('savoring')!.opener, 'manual', null, 'savoring');
    const call = { id, user_id: 1, goal_id: null, reflection_id: 'savoring' };
    const before = gameQueries.getEnergy(1);
    const first = completeGoalsForCall(call);
    expect(first).toContain('reflection:savoring'); expect(first).toContain('call');   // an answered call also completes the plain call goal
    const after = gameQueries.getEnergy(1); expect(after - before).toBe(5 + 3);
    expect(completeGoalsForCall(call)).toEqual([]);
    expect(gameQueries.getEnergy(1)).toBe(after);
    expect(todaysGoals(1).reflectionsDone).toEqual(['savoring']);
  });
});
