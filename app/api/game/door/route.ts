import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { doorView, createInvite, revokeInvite } from '@/lib/game/door';
import { awardPlanetItems } from '@/lib/game/planetAwards';

// Zone3 → Milestones → "A friend leaves something at your door" (the player's side).
// GET    /api/game/door                 — invites (with the share token while a link is live), letters newest first, the mailbox state.
// POST   /api/game/door { friendName, videoUrl? } — a new share link (needs the milestone; 3 open at a time; 7 days).
// DELETE /api/game/door?id=N            — take a link back.
export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  return NextResponse.json(doorView(user.id));
}

export async function POST(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  const rl = checkRateLimit('doorInvite', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);
  let body: { friendName?: unknown; videoUrl?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
  const r = createInvite(user.id, body.friendName, body.videoUrl);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  awardPlanetItems(user.id); // inviting a friend earns Orbit her message bottle (once)
  return NextResponse.json({ invite: r.invite, ...doorView(user.id) });
}

export async function DELETE(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const rl = checkRateLimit('doorInvite', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);
  const id = Number(req.nextUrl.searchParams.get('id'));
  if (!Number.isInteger(id) || id < 1) return NextResponse.json({ error: 'id required' }, { status: 400 });
  revokeInvite(user.id, id);
  return NextResponse.json(doorView(user.id));
}
