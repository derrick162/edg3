import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { pondStatus, recordPondRun } from '@/lib/game/pondRun';

// GET  /api/game/pond — today's run (banked yet? at what level?), the best level, energy.
// POST /api/game/pond { level } — bank today's run (1..10 levels crossed). Only the first banked
//      run a day earns ⚡ (idempotent per day); the client calls later runs practice and skips this.
export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  return NextResponse.json(pondStatus(user.id));
}

export async function POST(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  const rl = checkRateLimit('tasksWrite', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);
  let body: { level?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
  const r = recordPondRun(user.id, body.level);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ created: r.created, level: r.level, gained: r.gained, energy: r.energy });
}
