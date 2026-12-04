/**
 * Zone3 Home — daily goals + energy. The Home screen shows up to 7 goals from the player's starter plan
 * (see lib/game/onboarding.ts). Each goal has a kind: 'call' (the avatar phones and asks that one
 * question; done when the call is answered), 'photo' (take a photo; done when it is saved) or 'check'
 * (tap Done). Completing a goal adds energy (⚡) to the avatar; goals reset every day in the player's
 * timezone, energy accumulates.
 */
import { gameQueries, userQueries, effectiveTimezone, type GameCall } from '../db';
import { todayInTz } from '../time';
import { buildStarterPlan, suggestedGoals, GOAL_CATALOG, GOAL_CATEGORIES, type Goal, type GoalKind } from './onboarding';
import { reflectionById } from './reflections';
import { resolveGoal, customGoalsFor, CUSTOM_GOAL_MAX } from './customGoals';

export const ENERGY_BY_KIND: Record<GoalKind, number> = { call: 3, photo: 2, check: 1 };
export const HOME_GOAL_MAX = 7;

export interface TodayGoal extends Goal { done: boolean; doneAt: string | null; source: string | null; /** a today-only extra added after a clean sweep */ bonus?: boolean }
/** Today-only extras a player can add once every goal is done (they never join the saved list). */
export const BONUS_GOAL_MAX = 3;
/** Goals whose completion tidies the living room today. */
export const ROOM_CLEAN_GOALS = ['declutter', 'fold', 'bed', 'laundry', 'put_away'];

/** The player's goal list: the starter plan from onboarding (ids re-resolved against the catalog and the player's own goals), else the default plan. */
export function planGoalsFor(userId: number): Goal[] {
  const stored = gameQueries.getOnboarding(userId)?.plan ?? null;
  const ids = stored ? stored.map(g => g.id) : buildStarterPlan({}).map(g => g.id);
  const out: Goal[] = [];
  for (const id of ids) { const g = resolveGoal(userId, id); if (g && !out.some(o => o.id === g.id)) out.push(g); }
  return out.slice(0, HOME_GOAL_MAX);
}

export function todayFor(userId: number): string {
  const u = userQueries.findById(userId);
  return todayInTz(u ? effectiveTimezone(u) : 'UTC');
}

/** Today's bonus goals (stored as the latest 'bonus_goals' event, valid only for its date). */
export function bonusGoalsFor(userId: number, date = todayFor(userId)): Goal[] {
  const e = gameQueries.lastEventOfType(userId, 'bonus_goals');
  if (!e?.meta || e.meta.date !== date || typeof e.meta.ids !== 'string') return [];
  const plan = new Set(planGoalsFor(userId).map(g => g.id));
  const out: Goal[] = [];
  for (const id of e.meta.ids.split(',')) { const g = resolveGoal(userId, id); if (g && g.kind !== 'call' && !plan.has(g.id) && !out.some(o => o.id === g.id)) out.push(g); }
  return out.slice(0, BONUS_GOAL_MAX);
}

/** Catalog goals not on the player's list (or today's extras), easiest first; calls are left out (bonus goals are tap or photo); up to `n`. */
export function recommendedGoals(userId: number, n = 3): Goal[] {
  const have = new Set([...planGoalsFor(userId), ...bonusGoalsFor(userId)].map(g => g.id));
  const rank: Record<GoalKind, number> = { check: 0, photo: 1, call: 2 };
  return GOAL_CATALOG.filter(g => !have.has(g.id) && g.kind !== 'call').sort((a, b) => rank[a.kind] - rank[b.kind]).slice(0, n);
}

/** "All done today. Up for one more?": add a today-only goal on top of the list. Only after a clean sweep. */
export function addBonusGoal(userId: number, id: unknown): { ok: true } | { ok: false; error: string } {
  if (typeof id !== 'string') return { ok: false, error: 'goal id required' };
  const g = resolveGoal(userId, id);
  if (!g || g.kind === 'call') return { ok: false, error: 'Pick a goal from the list' };
  const date = todayFor(userId);
  const plan = planGoalsFor(userId), bonus = bonusGoalsFor(userId, date);
  if ([...plan, ...bonus].some(x => x.id === id)) return { ok: true };
  if (bonus.length >= BONUS_GOAL_MAX) return { ok: false, error: `Up to ${BONUS_GOAL_MAX} extra goals a day` };
  const doneIds = new Set(gameQueries.goalLogFor(userId, date).map(r => r.goal_id));
  if (![...plan, ...bonus].every(x => doneIds.has(x.id))) return { ok: false, error: 'Finish today\'s goals first' };
  gameQueries.recordEvent(userId, 'bonus_goals', { date, ids: [...bonus.map(b => b.id), id].join(',') });
  return { ok: true };
}

/** Replace the player's goal list with catalog ids and their own goals' ids (deduped, unknown ids dropped, 1…HOME_GOAL_MAX). */
export function setGoalPlan(userId: number, ids: unknown): { ok: true; goals: Goal[] } | { ok: false; error: string } {
  if (!Array.isArray(ids)) return { ok: false, error: 'ids must be a list' };
  const out: Goal[] = [];
  for (const id of ids) { if (typeof id !== 'string') continue; const g = resolveGoal(userId, id); if (g && !out.some(o => o.id === g.id)) out.push(g); }
  if (out.length === 0) return { ok: false, error: 'Keep at least one goal' };
  if (out.length > HOME_GOAL_MAX) return { ok: false, error: `Up to ${HOME_GOAL_MAX} goals a day` };
  const existing = gameQueries.getOnboarding(userId);
  gameQueries.setOnboarding(userId, existing?.answers ?? {}, out.map(g => ({ id: g.id, emoji: g.emoji, text: g.text })));
  gameQueries.recordEvent(userId, 'goals_updated', { ids: out.map(g => g.id).join(',') });
  return { ok: true, goals: out };
}

export interface GoalsView { date: string; energy: number; goals: TodayGoal[]; roomClean: boolean; callingGoalId: string | null; /** shown once every goal is done */ recommended: Goal[]; /** the whole catalog with what is on the list, for the inventory */ catalog: Array<Goal & { inPlan: boolean }>; max: number; /** the Suggested tab: ids from the onboarding answers (on-list ones included, the UI marks them) */ suggested: string[]; categories: typeof GOAL_CATEGORIES; /** reflections completed today */ reflectionsDone: string[]; /** the player's own goals (the Mine tab), oldest first */ mine: Array<Goal & { inPlan: boolean }>; /** how many more of their own they can add */ mineLeft: number }

export function todaysGoals(userId: number): GoalsView {
  const date = todayFor(userId);
  const log = new Map(gameQueries.goalLogFor(userId, date).map(r => [r.goal_id, r]));
  const withLog = (g: Goal, bonus: boolean): TodayGoal => { const r = log.get(g.id); return { ...g, done: !!r, doneAt: r?.created_at ?? null, source: r?.source ?? null, ...(bonus ? { bonus: true } : {}) }; };
  const goals = [...planGoalsFor(userId).map(g => withLog(g, false)), ...bonusGoalsFor(userId, date).map(g => withLog(g, true))];
  const inFlight = gameQueries.inFlightCall(userId);
  // which goal the in-flight call belongs to (the plain daily call counts as the 'call' goal) so only that row says Calling…
  const callingGoalId = inFlight ? (inFlight.goal_id ?? 'call') : null;
  const allDone = goals.length > 0 && goals.every(g => g.done);
  const have = new Set(goals.map(g => g.id));
  return { date, energy: gameQueries.getEnergy(userId), goals, roomClean: ROOM_CLEAN_GOALS.some(id => log.has(id)), callingGoalId,
    recommended: allDone && goals.filter(g => g.bonus).length < BONUS_GOAL_MAX ? recommendedGoals(userId) : [], catalog: GOAL_CATALOG.map(g => ({ ...g, inPlan: goals.some(t => t.id === g.id && !t.bonus) })), max: HOME_GOAL_MAX,
    suggested: suggestedGoals(gameQueries.getOnboarding(userId)?.answers ?? {}).map(g => g.id), categories: GOAL_CATEGORIES,
    reflectionsDone: [...log.keys()].filter(k => k.startsWith('reflection:')).map(k => k.slice('reflection:'.length)),
    mine: customGoalsFor(userId).map(g => ({ ...g, inPlan: goals.some(t => t.id === g.id && !t.bonus) })), mineLeft: Math.max(0, CUSTOM_GOAL_MAX - gameQueries.countCustomGoals(userId)) };
}

export type CompleteResult = { ok: true; created: boolean; energy: number; gained: number; goal: Goal } | { ok: false; error: string };

/** Mark a goal done for today (idempotent per day) and award its energy once. */
export function completeGoal(userId: number, goalId: string, source: 'call' | 'photo' | 'check', refId: number | null = null): CompleteResult {
  const goal = resolveGoal(userId, goalId);
  if (!goal) return { ok: false, error: 'Unknown goal' };
  if (!planGoalsFor(userId).some(g => g.id === goalId) && !bonusGoalsFor(userId).some(g => g.id === goalId)) return { ok: false, error: 'That goal is not on your list today' };
  if (source === 'check' && goal.kind !== 'check') return { ok: false, error: goal.kind === 'photo' ? 'This one needs a photo' : 'This one is a call' };
  const date = todayFor(userId);
  const created = gameQueries.logGoal(userId, date, goalId, source, refId);
  const gained = created ? goal.energy : 0;
  const energy = created ? gameQueries.addEnergy(userId, gained) : gameQueries.getEnergy(userId);
  if (created) gameQueries.recordEvent(userId, 'goal_completed', { goal: goalId, source, energy: gained });
  return { ok: true, created, energy, gained, goal };
}

/** An answered call completes the plain "take the call" goal, plus the goal the call was placed for (if any). */
export function completeGoalsForCall(call: Pick<GameCall, 'id' | 'user_id' | 'goal_id'> & { reflection_id?: string | null }): string[] {
  const done: string[] = [];
  const list = planGoalsFor(call.user_id);
  // a guided reflection earns its energy once per day (logged under reflection:<id>, so Home can show it as done today)
  if (call.reflection_id) { const r = reflectionById(call.reflection_id); if (r && gameQueries.logGoal(call.user_id, todayFor(call.user_id), `reflection:${r.id}`, 'call', call.id)) { gameQueries.addEnergy(call.user_id, r.energy); gameQueries.recordEvent(call.user_id, 'reflection_completed', { reflection: r.id, energy: r.energy }); done.push(`reflection:${r.id}`); } }
  if (list.some(g => g.id === 'call')) { const r = completeGoal(call.user_id, 'call', 'call', call.id); if (r.ok && r.created) done.push('call'); }
  if (call.goal_id && call.goal_id !== 'call' && list.some(g => g.id === call.goal_id)) { const r = completeGoal(call.user_id, call.goal_id, 'call', call.id); if (r.ok && r.created) done.push(call.goal_id); }
  return done;
}

/** Goals that place a call with their own question. */
export const CALL_GOALS = GOAL_CATALOG.filter(g => g.kind === 'call' && g.question);
