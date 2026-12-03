/**
 * Zone3 Home — goal catalog, today's list from the plan, completion + energy (idempotent per day),
 * call goals completing through the engine, and a goal call asking its own question.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH;
process.env.DB_PATH = ':memory:';

const { getDb, gameQueries, briefingQueries, USER_SCOPED_DELETE_ORDER } = await import('../db');
const { GOAL_CATALOG, GOAL_CATEGORIES, goalById, buildStarterPlan, suggestedGoals, cleanAnswers } = await import('./onboarding');
const { todaysGoals, completeGoal, planGoalsFor, ENERGY_BY_KIND, HOME_GOAL_MAX, recommendedGoals, setGoalPlan, addBonusGoal, BONUS_GOAL_MAX } = await import('./goals');
const { applyGameCallOutcome } = await import('./engine');
const { scheduleGameCall } = await import('./calls');

afterAll(() => { process.env.DB_PATH = ORIGINAL_DB_PATH; });
beforeEach(() => {
  const db = getDb();
  for (const t of ['game_goal_log', 'game_messages', 'game_events', 'game_world_items', 'game_calls', 'game_players', 'briefings']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare("INSERT OR IGNORE INTO users (id, email, password_hash, name, phone_number, timezone) VALUES (1, 'h@example.com', 'x', 'Derrick F', '+15550001111', 'America/Toronto')").run();
  gameQueries.upsertPlayer(1, 'a01', '09:00');
});

const musicModel = async () => '{"theme":"music","echo":"spinning records","nextQuestion":"Which song next?","summary":"Music night."}';

describe('catalog', () => {
  it('every goal has a kind with the right energy; call goals with a question exist', () => {
    for (const g of GOAL_CATALOG) expect(g.energy, g.id).toBe(ENERGY_BY_KIND[g.kind]);
    expect(goalById('grateful')).toMatchObject({ kind: 'call', question: expect.stringMatching(/grateful/) });
    expect(goalById('call')?.question).toBeUndefined();
    expect(new Set(GOAL_CATALOG.map(g => g.id)).size).toBe(GOAL_CATALOG.length);
  });
});

describe("today's goals", () => {
  it('uses the default plan before onboarding and the stored plan after, capped at 7', () => {
    const before = todaysGoals(1);
    expect(before.goals.map(g => g.id)).toEqual(buildStarterPlan({}).map(g => g.id));
    expect(before.energy).toBe(0);
    const a = cleanAnswers({ used: 'first', age: '35', sleep: 'lt5', active: 'low', bed: 'hard', routine: 'bad', overwhelm: 'often', support: 'me', areas: ['focus', 'gratitude', 'nourish', 'create'], stressors: ['screens'] });
    gameQueries.setOnboarding(1, a, buildStarterPlan(a));
    const after = planGoalsFor(1);
    expect(after.length).toBeLessThanOrEqual(HOME_GOAL_MAX); expect(after[0].id).toBe('call');
    expect(after.every(g => goalById(g.id))).toBe(true);
  });
  it('check goals complete once per day and award energy once; photo and call goals refuse a plain tap', () => {
    const a = cleanAnswers({ used: 'first', age: '35', sleep: 'lt5', active: 'low', bed: 'hard', routine: 'bad', overwhelm: 'often', support: 'me', areas: ['focus'], stressors: ['load'] });
    gameQueries.setOnboarding(1, a, buildStarterPlan(a));
    const r1 = completeGoal(1, 'breaths', 'check'); if (!r1.ok) throw new Error(r1.error);
    expect(r1.created).toBe(true); expect(r1.gained).toBe(1); expect(r1.energy).toBe(1);
    const r2 = completeGoal(1, 'breaths', 'check'); if (!r2.ok) throw new Error(r2.error);
    expect(r2.created).toBe(false); expect(r2.gained).toBe(0); expect(r2.energy).toBe(1);
    expect(completeGoal(1, 'walk', 'check')).toMatchObject({ ok: false, error: expect.stringMatching(/photo/) });
    expect(completeGoal(1, 'call', 'check')).toMatchObject({ ok: false, error: expect.stringMatching(/call/) });
    expect(completeGoal(1, 'nope', 'check')).toMatchObject({ ok: false });
    const t = todaysGoals(1);
    expect(t.goals.find(g => g.id === 'breaths')).toMatchObject({ done: true, source: 'check' });
    expect(t.goals.find(g => g.id === 'walk')?.done).toBe(false);
  });
});

describe('calls and goals', () => {
  it('an answered call completes the call goal; a goal call asks its own question and completes that goal too', async () => {
    const id = await scheduleGameCall(1, 'manual', { goalId: 'grateful' }); // no VAPI key in tests: row stays 'calling'
    const call = getDb().prepare('SELECT * FROM game_calls WHERE id = ?').get(id) as { goal_id: string; question_text: string; briefing_id: number };
    expect(call.goal_id).toBe('grateful'); expect(call.question_text).toMatch(/grateful/);
    const transcript = 'AI: What are three things you are grateful for today?\nUser: My sister, good coffee, and the music I made last night with friends\nAI: Lovely.';
    briefingQueries.update(call.briefing_id, { status: 'completed', transcript });
    const r = await applyGameCallOutcome(call.briefing_id, transcript, true, musicModel);
    expect(r.applied).toBe(true);
    const t = todaysGoals(1);
    expect(t.goals.find(g => g.id === 'call')?.done).toBe(true);
    expect(t.energy).toBe(ENERGY_BY_KIND.call * (t.goals.some(g => g.id === 'grateful') ? 2 : 1));
    expect(USER_SCOPED_DELETE_ORDER).toContain('game_goal_log');
  });
});

describe('goal inventory', () => {
  it('recommends catalog goals that are not on the list, easiest first, only once every goal is done', () => {
    const have = new Set(planGoalsFor(1).map(g => g.id));
    const recs = recommendedGoals(1);
    expect(recs.length).toBe(3); for (const r of recs) { expect(have.has(r.id)).toBe(false); expect(r.kind).toBe('check'); }
    expect(todaysGoals(1).recommended).toEqual([]);
    for (const g of planGoalsFor(1)) completeGoal(1, g.id, g.kind === 'check' ? 'check' : g.kind === 'photo' ? 'photo' : 'call');
    const v = todaysGoals(1); expect(v.goals.every(g => g.done)).toBe(true); expect(v.recommended.map(r => r.id)).toEqual(recs.map(r => r.id));
    expect(v.catalog.filter(c => c.inPlan).map(c => c.id).sort()).toEqual(v.goals.map(g => g.id).sort()); expect(v.max).toBe(HOME_GOAL_MAX);
  });
  it('setGoalPlan keeps only known catalog ids, dedupes, caps at the max and needs at least one', () => {
    expect(setGoalPlan(1, 'nope').ok).toBe(false);
    expect(setGoalPlan(1, ['made_up']).ok).toBe(false);
    expect(setGoalPlan(1, GOAL_CATALOG.slice(0, HOME_GOAL_MAX + 1).map(g => g.id)).ok).toBe(false);
    const r = setGoalPlan(1, ['water', 'water', 'walk', 'made_up']);
    expect(r.ok).toBe(true); expect(planGoalsFor(1).map(g => g.id)).toEqual(['water', 'walk']);
    expect(todaysGoals(1).goals.map(g => g.id)).toEqual(['water', 'walk']);
  });
  it('after a clean sweep of a full list, "one more" adds a today-only extra that never joins the saved list', () => {
    setGoalPlan(1, GOAL_CATALOG.filter(g => g.kind === 'check').slice(0, HOME_GOAL_MAX).map(g => g.id));
    const plan = planGoalsFor(1).map(g => g.id); expect(plan.length).toBe(HOME_GOAL_MAX);
    const extra = recommendedGoals(1)[0];
    expect(addBonusGoal(1, extra.id).ok).toBe(false); // not before the list is done
    for (const id of plan) completeGoal(1, id, 'check');
    expect(addBonusGoal(1, extra.id).ok).toBe(true);
    let v = todaysGoals(1);
    expect(v.goals.length).toBe(HOME_GOAL_MAX + 1); expect(v.goals.at(-1)).toMatchObject({ id: extra.id, bonus: true, done: false });
    expect(planGoalsFor(1).map(g => g.id)).toEqual(plan); expect(v.recommended).toEqual([]);
    expect(completeGoal(1, extra.id, 'check')).toMatchObject({ ok: true, created: true });
    v = todaysGoals(1); expect(v.recommended.length).toBeGreaterThan(0);
    for (let i = 1; i < BONUS_GOAL_MAX; i++) { const r = recommendedGoals(1)[0]; expect(addBonusGoal(1, r.id).ok).toBe(true); completeGoal(1, r.id, r.kind === 'photo' ? 'photo' : 'check'); }
    expect(todaysGoals(1).recommended).toEqual([]);
    expect(addBonusGoal(1, 'call').ok).toBe(false);
  });
});

describe('goal categories', () => {
  it('every goal has a known category, every category has goals, and ids are unique', () => {
    const ids = new Set<string>(); const cats = new Set(GOAL_CATEGORIES.map(c => c.id));
    for (const g of GOAL_CATALOG) { expect(cats.has(g.category), g.id).toBe(true); expect(ids.has(g.id), g.id).toBe(false); ids.add(g.id); }
    for (const c of GOAL_CATEGORIES) expect(GOAL_CATALOG.filter(g => g.category === c.id).length, c.id).toBeGreaterThanOrEqual(5);
  });
  it('suggested goals start with the starter plan and lean toward the categories the answers point at', () => {
    const s = suggestedGoals({ sleep: 'lt5', areas: ['sleep', 'connect'] } as never);
    expect(s.slice(0, 2).map(g => g.id)).toEqual(['call', 'walk']);
    expect(s.some(g => g.category === 'sleep')).toBe(true); expect(s.some(g => g.category === 'loved')).toBe(true);
    expect(new Set(s.map(g => g.id)).size).toBe(s.length); expect(s.length).toBeLessThanOrEqual(10);
    expect(suggestedGoals({} as never).some(g => g.category === 'easy')).toBe(true);
    expect(todaysGoals(1).suggested.length).toBeGreaterThan(0); expect(todaysGoals(1).categories.length).toBe(GOAL_CATEGORIES.length);
  });
});
