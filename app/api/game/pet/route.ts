import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { petStateFor } from '@/lib/game/pets';

// Zone3 alien pets (2026-12-03). GET /api/game/pet — { ready, progress, mealEnergy, energy, pet }.
export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  return NextResponse.json(petStateFor(user.id));
}
