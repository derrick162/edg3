import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { insightsFor } from '@/lib/game/insights';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';

// GET /api/game/insights — the room's Insights tab: each answered call's mood, energy and what came up, and the patterns
// across calls. Reads up to four new calls per ask (the tab asks again while `pending` is above zero).
export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  const rl = checkRateLimit('gameWrite', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);
  return NextResponse.json(await insightsFor(user.id, { background: true }));
}
