import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { scheduleGameCall, GameCallError } from '@/lib/game/calls';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';

// POST /api/game/call { goalId? | reflectionId? } — "Call me now": the companion phones the player with today's question, one Home goal's question, or a guided reflection.
// Used for the demo + testing; the daily call is placed by the scheduler at the chosen time.
export async function POST(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Same abuse surface + Vapi cost as an open call — reuse that bucket (5 / 5 min per user).
  const rl = checkRateLimit('openCall', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);

  try {
    let goalId: string | null = null, reflectionId: string | null = null;
    try { const body = (await req.json()) as { goalId?: unknown; reflectionId?: unknown }; if (typeof body.goalId === 'string') goalId = body.goalId; if (typeof body.reflectionId === 'string') reflectionId = body.reflectionId; } catch { /* no body */ }
    const gameCallId = await scheduleGameCall(user.id, 'manual', { goalId, reflectionId });
    return NextResponse.json({ success: true, gameCallId });
  } catch (err) {
    if (err instanceof GameCallError) {
      const status = err.code === 'no_player' || err.code === 'no_phone' ? 400 : err.code === 'already_calling' ? 409 : 503;
      return NextResponse.json({ error: err.message, code: err.code }, { status });
    }
    console.error('[game] call route error:', err);
    return NextResponse.json({ error: 'Could not start the call — please try again shortly.' }, { status: 500 });
  }
}
