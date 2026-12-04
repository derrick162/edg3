import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { roomMilestonesFor } from '@/lib/game/roomMilestones';

// GET /api/game/room-milestones — the room's Milestones tab: the big firsts with the guide, each with the day it happened.
export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  return NextResponse.json(roomMilestonesFor(user.id));
}
