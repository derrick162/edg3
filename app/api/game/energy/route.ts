import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { energyLedger } from '@/lib/game/energyLedger';

// GET /api/game/energy — every way the player earned (and spent) ⚡, newest first. Owner-only.
export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  return NextResponse.json(energyLedger(user.id));
}
