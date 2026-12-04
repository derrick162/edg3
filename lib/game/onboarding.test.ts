/**
 * Zone3 onboarding — question set integrity, answer cleaning, starter-plan rules, sensitive handling,
 * and the encrypted store on game_players.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH;
const ORIGINAL_KEY = process.env.DATA_ENCRYPTION_KEY;
process.env.DB_PATH = ':memory:';
process.env.DATA_ENCRYPTION_KEY = 'c'.repeat(64);

const { getDb, gameQueries } = await import('../db');
const { ONBOARDING_SECTIONS, ALL_QUESTIONS, cleanAnswers, missingAnswers, buildStarterPlan, nonSensitiveAnswers, STARTER_PLAN_MIN, STARTER_PLAN_MAX } = await import('./onboarding');
const { buildWorldState } = await import('./engine');

afterAll(() => { process.env.DB_PATH = ORIGINAL_DB_PATH; if (ORIGINAL_KEY) process.env.DATA_ENCRYPTION_KEY = ORIGINAL_KEY; else delete process.env.DATA_ENCRYPTION_KEY; });
beforeEach(() => { getDb().prepare('DELETE FROM game_players').run(); getDb().prepare("INSERT OR IGNORE INTO users (id, email, password_hash, name) VALUES (1, 'o@example.com', 'x', 'Derrick F')").run(); });

const full = () => ({ used: 'first', age: '35', gender: 'm', sleep: 'lt5', active: 'low', bed: 'hard', routine: 'bad', overwhelm: 'often', support: 'me', areas: ['focus', 'gratitude'], stressors: ['load'], challenges: ['adhd'] });

describe('question set', () => {
  it('has four sections, unique ids, and every option id unique within its question', () => {
    expect(ONBOARDING_SECTIONS.map(s => s.id)).toEqual(['about', 'energy', 'life', 'areas']);
    const ids = ALL_QUESTIONS.map(q => q.id); expect(new Set(ids).size).toBe(ids.length);
    for (const q of ALL_QUESTIONS) { const o = q.options.map(x => x.id); expect(new Set(o).size, q.id).toBe(o.length); expect(q.options.length, q.id).toBeGreaterThanOrEqual(2); }
    expect(ALL_QUESTIONS.find(q => q.id === 'challenges')?.sensitive).toBe(true);
    expect(ALL_QUESTIONS.find(q => q.id === 'used')?.title).toMatch(/Zone3/);
  });
});

describe('answers', () => {
  it('cleanAnswers keeps only known questions/options and dedupes multi answers', () => {
    const a = cleanAnswers({ ...full(), areas: ['focus', 'focus', 'nope'], bogus: 'x', sleep: 'tons', challenges: 'adhd' });
    expect(a.areas).toEqual(['focus']); expect(a).not.toHaveProperty('bogus'); expect(a).not.toHaveProperty('sleep'); expect(a).not.toHaveProperty('challenges');
    expect(cleanAnswers(null)).toEqual({}); expect(cleanAnswers('str')).toEqual({});
  });
  it('missingAnswers ignores skippable questions (gender, challenges)', () => {
    const { gender: _g, challenges: _c, ...rest } = full(); void _g; void _c;
    expect(missingAnswers(cleanAnswers(rest))).toEqual([]);
    expect(missingAnswers(cleanAnswers({ used: 'first' }))).toContain('sleep');
  });
  it('nonSensitiveAnswers drops the challenges answer', () => {
    const a = nonSensitiveAnswers(cleanAnswers(full()));
    expect(a).not.toHaveProperty('challenges'); expect(a).toHaveProperty('areas');
  });
});

describe('starter plan', () => {
  it('always starts with the call and the walk, is exactly 7 goals, and follows the answers', () => {
    const plan = buildStarterPlan(cleanAnswers(full()));
    expect(plan[0].id).toBe('call'); expect(plan[1].id).toBe('walk');
    expect(plan.length).toBe(STARTER_PLAN_MAX); expect(STARTER_PLAN_MAX).toBe(7); expect(STARTER_PLAN_MIN).toBeLessThanOrEqual(STARTER_PLAN_MAX);
    const ids = plan.map(g => g.id);
    expect(ids).toContain('lights_out'); expect(ids).toContain('get_up'); expect(ids).toContain('breaths'); expect(ids).toContain('focus');
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('fills a sparse set of answers up to 7 with goals from the categories the answers point at', () => {
    const plan = buildStarterPlan(cleanAnswers({ used: 'first', age: '25', sleep: '7to9', active: 'high', bed: 'easy', routine: 'great', overwhelm: 'rarely', support: '3plus', areas: ['create'], stressors: ['money'] }));
    expect(plan.length).toBe(7);
    // create → 'mind' check goals first (good news, learn one; the focus block moved to Productivity on 2026-12-03), then the gentle defaults
    expect(plan.map(g => g.id)).toEqual(['call', 'walk', 'create', 'good_news', 'learn_one', 'teeth', 'water']);
  });
  it("Derrick's own answers (focus + gratitude, sometimes overwhelmed) give 7 goals, not 6", () => {
    const plan = buildStarterPlan(cleanAnswers({ used: 'first', age: '35', gender: 'm', sleep: '7to9', active: 'mid', bed: 'some', routine: 'ok', overwhelm: 'sometimes', support: '2', areas: ['focus', 'gratitude'], stressors: ['load'], challenges: ['none'] }));
    expect(plan.length).toBe(7);
    expect(new Set(plan.map(g => g.id)).size).toBe(7);
  });
  it('limited movement gets gentle movement, never the stretch break', () => {
    const ids = buildStarterPlan(cleanAnswers({ ...full(), active: 'limited', areas: ['move'] })).map(g => g.id);
    expect(ids).toContain('gentle_move'); expect(ids).not.toContain('stretch');
  });
});

describe('store', () => {
  it('saves answers + plan encrypted on the player, and the world state reports onboarded', () => {
    gameQueries.upsertPlayer(1, 'a01', '09:00');
    expect(buildWorldState(1).player?.onboarded).toBe(false);
    const a = cleanAnswers(full()); const plan = buildStarterPlan(a);
    gameQueries.setOnboarding(1, a, plan);
    const raw = getDb().prepare('SELECT onboarding, onboarded_at FROM game_players WHERE user_id = 1').get() as { onboarding: string; onboarded_at: string };
    expect(raw.onboarding.startsWith('enc:1:')).toBe(true); expect(raw.onboarded_at).toBeTruthy();
    const back = gameQueries.getOnboarding(1)!;
    expect(back.answers).toEqual(a); expect(back.plan.map(g => g.id)).toEqual(plan.map(g => g.id));
    expect(buildWorldState(1).player?.onboarded).toBe(true);
    expect(gameQueries.getOnboarding(2)).toBeUndefined();
  });
});
