import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { synthesizeVoice, voiceAvailable } from '@/lib/game/reflection';
import { SIGNPOST_LINES } from '@/lib/game/signpost';

// GET /api/game/signpost/voice?i=N — the player's companion saying signpost line N (ElevenLabs). The lines are the same
// for everyone, so clips are cached per companion voice in memory (no personal content). Same shape as road-end/voice.
const cache = new Map<string, Buffer>();
export async function GET(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const i = Number(req.nextUrl.searchParams.get('i'));
  if (!Number.isInteger(i) || i < 0 || i >= SIGNPOST_LINES.length || !voiceAvailable()) return NextResponse.json({ error: 'No voice' }, { status: 404 });
  const avatarId = gameQueries.getPlayer(user.id)?.avatar_id ?? null;
  const key = `${avatarId}:${i}`;
  let bytes = cache.get(key) ?? null;
  if (!bytes) { bytes = await synthesizeVoice(SIGNPOST_LINES[i], avatarId); if (bytes) cache.set(key, bytes); }
  if (!bytes) return NextResponse.json({ error: 'No voice' }, { status: 404 });
  return new NextResponse(new Uint8Array(bytes), { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'private, max-age=86400' } });
}
