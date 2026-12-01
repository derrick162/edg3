import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';

// POST /api/game/pause { active: boolean } — pause/resume the daily game call for this player.
export async function POST(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rl = checkRateLimit('onboardingCallTime', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);

  let body: { active?: boolean };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
  if (typeof body.active !== 'boolean') return NextResponse.json({ error: 'active required' }, { status: 400 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'No player yet' }, { status: 400 });

  gameQueries.setPlayerActive(user.id, body.active);
  gameQueries.recordEvent(user.id, body.active ? 'calls_resumed' : 'calls_paused');
  return NextResponse.json({ success: true, active: body.active });
}
