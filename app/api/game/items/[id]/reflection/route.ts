import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { reflectionFor, voiceAvailable } from '@/lib/game/reflection';

// GET /api/game/items/[id]/reflection — the avatar's spoken reflection on one of the player's items
// (text; `voiceUrl` when ElevenLabs is configured, else the page speaks it with the device voice).
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = parseInt((await params).id, 10);
  if (!Number.isFinite(id) || id < 1) return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
  const r = await reflectionFor(user.id, id);
  if (!r) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ text: r.text, button: r.button, voiceUrl: voiceAvailable() ? `/api/game/items/${id}/voice` : null });
}
