import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { adventureStateFor, startAdventure, adventureDurationMs } from '@/lib/game/adventure';

// Zone3 Adventures (2026-12-03).
// GET  /api/game/adventure — where the guide is: { day, calledToday, status: go|locked|out|back|done, current, energy }.
// POST /api/game/adventure — "Go on an adventure": she goes out for about eight hours (after the day's call, one a day, one at a
//      time). Outside production a { minutes } body shortens the day out so the return can be tried.
export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  return NextResponse.json(adventureStateFor(user.id));
}

export async function POST(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  const rl = checkRateLimit('gameWrite', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);
  let duration = adventureDurationMs();
  if (process.env.NODE_ENV !== 'production') {
    try { const b = await req.json() as { minutes?: unknown }; const m = Number(b?.minutes); if (Number.isFinite(m) && m > 0) duration = m * 60_000; } catch { /* no body */ }
  }
  const r = startAdventure(user.id, Math.random, new Date(), duration);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json(r.view);
}
