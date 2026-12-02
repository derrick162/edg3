import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';

// POST /api/game/calls/seen { callId, energy } — the after-call card was shown on this device; remember it for every device.
export async function POST(req: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  const body = (await req.json().catch(() => ({}))) as { callId?: unknown; energy?: unknown };
  const callId = Number(body.callId), energy = Number(body.energy);
  if (!Number.isInteger(callId) || callId <= 0 || !Number.isFinite(energy)) return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  if (!gameQueries.callBelongsTo(user.id, callId)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  gameQueries.markCallSeen(user.id, callId, Math.max(0, Math.floor(energy)));
  return NextResponse.json({ ok: true });
}
