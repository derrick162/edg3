/**
 * Zone3 Home — daily goals + energy. The Home screen shows up to 7 goals from the player's starter plan
 * (see lib/game/onboarding.ts). Each goal has a kind: 'call' (the avatar phones and asks that one
 * question; done when the call is answered), 'photo' (take a photo; done when it is saved) or 'check'
 * (tap Done). Completing a goal adds energy (⚡) to the avatar; goals reset every day in the player's
 * timezone, energy accumulates.
 */
import { gameQueries, userQueries, effectiveTimezone, type GameCall } from '../db';
import { todayInTz } from '../time';
import { buildStarterPlan, GOAL_CATALOG, goalById, type Goal, type GoalKind } from './onboarding';

export const ENERGY_BY_KIND: Record<GoalKind, number> = { call: 3, photo: 2, check: 1 };
export const HOME_GOAL_MAX = 7;

export interface TodayGoal extends Goal { done: boolean; doneAt: string | null; source: string | null }
/** Goals whose completion tidies the living room today. */
export const ROOM_CLEAN_GOALS = ['declutter', 'fold', 'bed', 'laundry', 'put_away'];

/** The player's goal list: the starter plan from onboarding (ids re-resolved against the catalog), else the default plan. */
export function planGoalsFor(userId: number): Goal[] {
  const stored = gameQueries.getOnboarding(userId)?.plan ?? null;
  const ids = stored ? stored.map(g => g.id) : buildStarterPlan({}).map(g => g.id);
  const out: Goal[] = [];
  for (const id of ids) { const g = goalById(id); if (g && !out.some(o => o.id === g.id)) out.push(g); }
  return out.slice(0, HOME_GOAL_MAX);
}

export function todayFor(userId: number): string {
  const u = userQueries.findById(userId);
  return todayInTz(u ? effectiveTimezone(u) : 'UTC');
}

export function todaysGoals(userId: number): { date: string; energy: number; goals: TodayGoal[]; roomClean: boolean; callingGoalId: string | null } {
  const date = todayFor(userId);
  const log = new Map(gameQueries.goalLogFor(userId, date).map(r => [r.goal_id, r]));
  const goals = planGoalsFor(userId).map(g => { const r = log.get(g.id); return { ...g, done: !!r, doneAt: r?.created_at ?? null, source: r?.source ?? null }; });
  const inFlight = gameQueries.inFlightCall(userId);
  // which goal the in-flight call belongs to (the plain daily call counts as the 'call' goal) so only that row says Calling…
  const callingGoalId = inFlight ? (inFlight.goal_id ?? 'call') : null;
  return { date, energy: gameQueries.getEnergy(userId), goals, roomClean: ROOM_CLEAN_GOALS.some(id => log.has(id)), callingGoalId };
}

export type CompleteResult = { ok: true; created: boolean; energy: number; gained: number; goal: Goal } | { ok: false; error: string };

/** Mark a goal done for today (idempotent per day) and award its energy once. */
export function completeGoal(userId: number, goalId: string, source: 'call' | 'photo' | 'check', refId: number | null = null): CompleteResult {
  const goal = goalById(goalId);
  if (!goal) return { ok: false, error: 'Unknown goal' };
  if (!planGoalsFor(userId).some(g => g.id === goalId)) return { ok: false, error: 'That goal is not on your list today' };
  if (source === 'check' && goal.kind !== 'check') return { ok: false, error: goal.kind === 'photo' ? 'This one needs a photo' : 'This one is a call' };
  const date = todayFor(userId);
  const created = gameQueries.logGoal(userId, date, goalId, source, refId);
  const gained = created ? goal.energy : 0;
  const energy = created ? gameQueries.addEnergy(userId, gained) : gameQueries.getEnergy(userId);
  if (created) gameQueries.recordEvent(userId, 'goal_completed', { goal: goalId, source, energy: gained });
  return { ok: true, created, energy, gained, goal };
}

/** An answered call completes the plain "take the call" goal, plus the goal the call was placed for (if any). */
export function completeGoalsForCall(call: Pick<GameCall, 'id' | 'user_id' | 'goal_id'>): string[] {
  const done: string[] = [];
  const list = planGoalsFor(call.user_id);
  if (list.some(g => g.id === 'call')) { const r = completeGoal(call.user_id, 'call', 'call', call.id); if (r.ok && r.created) done.push('call'); }
  if (call.goal_id && call.goal_id !== 'call' && list.some(g => g.id === call.goal_id)) { const r = completeGoal(call.user_id, call.goal_id, 'call', call.id); if (r.ok && r.created) done.push(call.goal_id); }
  return done;
}

/** Goals that place a call with their own question. */
export const CALL_GOALS = GOAL_CATALOG.filter(g => g.kind === 'call' && g.question);
