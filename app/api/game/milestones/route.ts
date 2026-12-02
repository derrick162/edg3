import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { milestonesFor, unlockMilestone } from '@/lib/game/milestones';

// GET  /api/game/milestones — the first-month path with what is open, available (by day or for ⚡) or still locked.
// POST /api/game/milestones { id } — open one (free once its day has come; otherwise spends ⚡). Idempotent.
export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  return NextResponse.json(milestonesFor(user.id));
}

export async function POST(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  const rl = checkRateLimit('tasksWrite', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);
  let body: { id?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
  if (typeof body.id !== 'string') return NextResponse.json({ error: 'id required' }, { status: 400 });
  const r = unlockMilestone(user.id, body.id);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ ...r, ...milestonesFor(user.id) });
}
