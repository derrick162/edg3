import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { synthesizeVoice, voiceAvailable } from '@/lib/game/reflection';

// GET /api/game/garden/voice — the companion reading its garden note (ElevenLabs, cached per player).
export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const cached = gameQueries.getGardenVoice(user.id);
  if (cached) return new NextResponse(new Uint8Array(cached), { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'private, max-age=3600' } });
  const g = gameQueries.getGarden(user.id);
  if (!g?.note || !voiceAvailable()) return NextResponse.json({ error: 'No voice' }, { status: 404 });
  const bytes = await synthesizeVoice(g.note, gameQueries.getPlayer(user.id)?.avatar_id ?? null);
  if (!bytes) return NextResponse.json({ error: 'No voice' }, { status: 404 });
  gameQueries.setGardenVoice(user.id, bytes);
  return new NextResponse(new Uint8Array(bytes), { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'private, max-age=3600' } });
}
