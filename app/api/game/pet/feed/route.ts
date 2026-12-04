import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { feedPetFor } from '@/lib/game/pets';

// Zone3 alien pets (2026-12-03). POST /api/game/pet/feed — a meal for the pet; spends a little energy, never below zero.
export async function POST(_req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  const rl = checkRateLimit('gameWrite', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);
  const r = feedPetFor(user.id);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r.view);
}
