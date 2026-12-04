import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { todaysGoals, completeGoal, setGoalPlan, addBonusGoal } from '@/lib/game/goals';
import { awardPlanetItems } from '@/lib/game/planetAwards';

// GET  /api/game/goals — today's Home goals (from the starter plan) with done flags + the avatar's energy.
// POST /api/game/goals { goalId, source: 'check' | 'photo', captureId? } — complete a goal (idempotent per day);
//      call goals complete themselves when the call is answered.
// POST /api/game/goals { bonusId } — after every goal is done, add a today-only extra goal; returns the view.
// PUT  /api/game/goals { ids: string[] } — set the goal list from the catalog (no custom goals); returns the view.
export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  return NextResponse.json(todaysGoals(user.id));
}

export async function PUT(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  const rl = checkRateLimit('gameWrite', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);
  let body: { ids?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
  const r = setGoalPlan(user.id, body.ids);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json(todaysGoals(user.id));
}

export async function POST(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  const rl = checkRateLimit('gameWrite', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);

  let body: { goalId?: unknown; source?: unknown; captureId?: unknown; bonusId?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
  if (body.bonusId !== undefined) {
    const b = addBonusGoal(user.id, body.bonusId);
    if (!b.ok) return NextResponse.json({ error: b.error }, { status: 400 });
    return NextResponse.json(todaysGoals(user.id));
  }
  if (typeof body.goalId !== 'string') return NextResponse.json({ error: 'goalId required' }, { status: 400 });
  const source = body.source === 'photo' ? 'photo' : 'check';
  let refId: number | null = null;
  if (source === 'photo') {
    if (typeof body.captureId !== 'number' || !gameQueries.getCapture(user.id, body.captureId)) return NextResponse.json({ error: 'A saved photo is required' }, { status: 400 });
    refId = body.captureId;
  }
  const r = completeGoal(user.id, body.goalId, source, refId);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  // a goal can earn Orbit one of her planet items (a category, a streak, a total, the full day): written now, shown as a card
  const earned = r.created ? awardPlanetItems(user.id, undefined, [body.goalId]).earned : [];
  return NextResponse.json({ created: r.created, gained: r.gained, energy: r.energy, goal: r.goal, earned });
}
