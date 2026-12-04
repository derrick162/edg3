import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { todaysGoals, setGoalPlan, planGoalsFor, HOME_GOAL_MAX } from '@/lib/game/goals';
import { createCustomGoal, deleteCustomGoal } from '@/lib/game/customGoals';

// Zone3 (2026-12-03): the player's own goals.
// POST   /api/game/goals/custom { text, icon } — add a goal of their own (icon = a key from lib/game/customGoalIcons.ts);
//        it joins today's list when there is room. Returns the goals view plus { goal, added }.
// DELETE /api/game/goals/custom { id } — hide one of their own goals (custom:<n>) and take it off the list. Returns the view.
export async function POST(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  const rl = checkRateLimit('gameWrite', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);
  let body: { text?: unknown; icon?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
  const r = createCustomGoal(user.id, body.text, body.icon);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  const plan = planGoalsFor(user.id).map(g => g.id);
  const added = plan.length < HOME_GOAL_MAX;
  if (added) setGoalPlan(user.id, [...plan, r.goal.id]);
  return NextResponse.json({ ...todaysGoals(user.id), goal: r.goal, added });
}

export async function DELETE(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  const rl = checkRateLimit('gameWrite', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);
  let body: { id?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
  const plan = planGoalsFor(user.id).map(g => g.id);
  const r = deleteCustomGoal(user.id, body.id);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  // off the list too (a one-goal list keeps it: the next read drops the deleted id and falls back to whatever is left)
  const rest = plan.filter(id => id !== body.id);
  if (rest.length > 0 && rest.length !== plan.length) setGoalPlan(user.id, rest);
  return NextResponse.json(todaysGoals(user.id));
}
