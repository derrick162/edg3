import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';

// GET /api/game/window-line/voice — the newest window line in the companion's voice (owner only; not cached across presses:
// each POST /api/game/window-line replaces the clip, and the page adds a fresh query string).
export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const bytes = gameQueries.getWindowVoice(user.id);
  if (!bytes) return NextResponse.json({ error: 'No voice' }, { status: 404 });
  return new NextResponse(new Uint8Array(bytes), { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'private, no-store' } });
}
