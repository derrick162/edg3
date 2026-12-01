import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { voiceFor } from '@/lib/game/reflection';

// GET /api/game/items/[id]/voice — mp3 of the avatar saying its reflection (ElevenLabs; cached). 404 without a key.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = parseInt((await params).id, 10);
  if (!Number.isFinite(id) || id < 1) return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
  const v = await voiceFor(user.id, id);
  if (!v) return NextResponse.json({ error: 'No voice available' }, { status: 404 });
  return new NextResponse(new Uint8Array(v.bytes), { status: 200, headers: { 'Content-Type': v.mime, 'Content-Length': String(v.bytes.length), 'Cache-Control': 'private, max-age=86400' } });
}
