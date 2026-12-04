import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { adventureArchiveFor, archiveAdventureStory } from '@/lib/game/adventure';

// GET /api/game/adventure/archive — every adventure story the player has heard, newest first, for the guide's
// Adventures list (owner only). POST { id } — "Archive story": the story leaves the room and lives in that list.
export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  return NextResponse.json(adventureArchiveFor(user.id));
}

export async function POST(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  const rl = checkRateLimit('gameWrite', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);
  let id = 0;
  try { const b = await req.json() as { id?: unknown }; id = Number(b?.id); } catch { /* bad body */ }
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Bad id' }, { status: 400 });
  archiveAdventureStory(user.id, id); // already archived, or not heard yet: nothing changes, and the room refreshes either way
  return NextResponse.json({ ok: true });
}
