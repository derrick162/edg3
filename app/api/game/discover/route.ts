import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { isPhotoItemId } from '@/lib/game/quests';
import { openWelcomeGift } from '@/lib/game/welcomeGift';
import { awardPlanetItems } from '@/lib/game/planetAwards';

// POST /api/game/discover { id } — the player interacted with a new item for the first time.
// Owner-scoped; a second call for the same item is a no-op (returns discovered:false).
export async function POST(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rl = checkRateLimit('gameWrite', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);

  let body: { id?: number; kind?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
  if (typeof body.id !== 'number') return NextResponse.json({ error: 'id required' }, { status: 400 });
  if (isPhotoItemId(body.id)) return NextResponse.json({ discovered: false }); // the player's own photo items are never "new"

  const discovered = gameQueries.markDiscovered(user.id, body.id);
  if (discovered) gameQueries.recordEvent(user.id, 'change_discovered', { kind: typeof body.kind === 'string' ? body.kind.slice(0, 16) : 'unknown' });
  // the welcome gift is the first ⚡ a new player earns: credited once, when the box is first opened
  const gift = discovered ? openWelcomeGift(user.id, body.id) : null;
  if (gift && gift.gained > 0) awardPlanetItems(user.id); // energy from the gift can complete a total
  return NextResponse.json(gift && gift.gained > 0 ? { discovered, gained: gift.gained, energy: gift.energy } : { discovered });
}
