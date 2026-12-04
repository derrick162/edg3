/**
 * Zone3 (2026-12-03): goals of the player's own. Derrick, reading Finch reviews: people use it as a daily task list,
 * so "allow users to add a new custom goal, and choose whatever existing icon to use for that goal". A custom goal is
 * a tap goal (1 energy, no call, no photo) with the player's words and an icon from the set. It joins the catalog for
 * that player only: today's list, the Mine tab of All goals, the energy breakdown. Deleting one hides it from the
 * list; old log rows keep their label.
 */
import { gameQueries, type GameCustomGoal } from '../db';
import { goalById, type Goal } from './onboarding';
import { CUSTOM_GOAL_ICON_KEYS, customGoalIconSrc } from './customGoalIcons';

export const CUSTOM_GOAL_PREFIX = 'custom:';
export const CUSTOM_GOAL_MAX = 30;
export const CUSTOM_GOAL_TEXT_MAX = 60;
export const CUSTOM_GOAL_ENERGY = 1;

export const isCustomGoalId = (id: string): boolean => id.startsWith(CUSTOM_GOAL_PREFIX);
export const customGoalId = (rowId: number): string => `${CUSTOM_GOAL_PREFIX}${rowId}`;

/** The player's words, tidied: one line, single spaces, no control characters, trimmed. */
export function cleanCustomGoalText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function toGoal(r: GameCustomGoal): Goal {
  return { id: customGoalId(r.id), emoji: '✦', text: r.text, kind: 'check', energy: CUSTOM_GOAL_ENERGY, category: 'mine', icon: customGoalIconSrc(r.icon), custom: true };
}

/** The player's live custom goals, oldest first. */
export function customGoalsFor(userId: number): Goal[] {
  return gameQueries.listCustomGoals(userId).map(toGoal);
}

/** A catalog goal, or one of this player's own. A deleted one resolves only with `includeDeleted` (the energy breakdown: a log row from last week keeps its words); the list and the plan drop it. */
export function resolveGoal(userId: number, id: string, includeDeleted = false): Goal | undefined {
  if (!isCustomGoalId(id)) return goalById(id);
  const n = Number(id.slice(CUSTOM_GOAL_PREFIX.length));
  if (!Number.isInteger(n) || n <= 0) return undefined;
  const r = gameQueries.listCustomGoals(userId, includeDeleted).find(g => g.id === n);
  return r ? toGoal(r) : undefined;
}

export type CreateCustomGoalResult = { ok: true; goal: Goal } | { ok: false; error: string };

export function createCustomGoal(userId: number, rawText: unknown, rawIcon: unknown): CreateCustomGoalResult {
  const text = cleanCustomGoalText(rawText);
  if (text.length < 2) return { ok: false, error: 'Give the goal a few words' };
  if (text.length > CUSTOM_GOAL_TEXT_MAX) return { ok: false, error: `Keep it under ${CUSTOM_GOAL_TEXT_MAX} characters` };
  const icon = typeof rawIcon === 'string' ? rawIcon : '';
  if (!CUSTOM_GOAL_ICON_KEYS.has(icon)) return { ok: false, error: 'Pick an icon' };
  if (gameQueries.countCustomGoals(userId) >= CUSTOM_GOAL_MAX) return { ok: false, error: `Up to ${CUSTOM_GOAL_MAX} goals of your own` };
  const id = gameQueries.createCustomGoal(userId, text, icon);
  gameQueries.recordEvent(userId, 'custom_goal_added', { id, icon });
  const goal = resolveGoal(userId, customGoalId(id));
  return goal ? { ok: true, goal } : { ok: false, error: 'Could not save that goal' };
}

/** Hide one of the player's own goals. The caller takes it off the list. */
export function deleteCustomGoal(userId: number, id: unknown): { ok: true } | { ok: false; error: string } {
  if (typeof id !== 'string' || !isCustomGoalId(id)) return { ok: false, error: 'Not one of your own goals' };
  const n = Number(id.slice(CUSTOM_GOAL_PREFIX.length));
  if (!Number.isInteger(n) || !gameQueries.deleteCustomGoal(userId, n)) return { ok: false, error: 'That goal is already gone' };
  gameQueries.recordEvent(userId, 'custom_goal_deleted', { id: n });
  return { ok: true };
}
