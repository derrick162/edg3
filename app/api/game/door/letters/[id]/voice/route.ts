import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { letterVoiceFor } from '@/lib/game/door';

// GET /api/game/door/letters/[id]/voice — the companion reading the letter (ElevenLabs, cached per letter). 404 without a key.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = parseInt((await params).id, 10);
  if (!Number.isFinite(id) || id < 1) return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
  const bytes = await letterVoiceFor(user.id, id);
  if (!bytes) return NextResponse.json({ error: 'No voice available' }, { status: 404 });
  return new NextResponse(new Uint8Array(bytes), { status: 200, headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(bytes.length), 'Cache-Control': 'private, max-age=86400' } });
}
