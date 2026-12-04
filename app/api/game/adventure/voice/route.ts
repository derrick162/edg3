import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';

// GET /api/game/adventure/voice?id=N&length=short|full — the guide telling that adventure's story (owner only).
export async function GET(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = Number(req.nextUrl.searchParams.get('id'));
  const length = req.nextUrl.searchParams.get('length') === 'full' ? 'full' : 'short';
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Bad id' }, { status: 400 });
  const bytes = gameQueries.getAdventureVoice(user.id, id, length);
  if (!bytes) return NextResponse.json({ error: 'No voice' }, { status: 404 });
  return new NextResponse(new Uint8Array(bytes), { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'private, no-store' } });
}
