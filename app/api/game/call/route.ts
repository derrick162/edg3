import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { scheduleGameCall, GameCallError } from '@/lib/game/calls';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';

// POST /api/game/call — "Call me now": Edge phones the player with today's game question.
// Used for the demo + testing; the daily call is placed by the scheduler at the chosen time.
export async function POST() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Same abuse surface + Vapi cost as an open call — reuse that bucket (5 / 5 min per user).
  const rl = checkRateLimit('openCall', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);

  try {
    const gameCallId = await scheduleGameCall(user.id, 'manual');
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
