import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { ensureItemArt } from '@/lib/game/itemArt';

// GET /api/game/art/[itemId] — the generated sprite for a catalog town object (PNG). Signed-in players
// only (the game is behind login). 404 when the object has pack art, no key is set, or generation
// failed — the client then keeps its procedural billboard. The first request for an object may take
// a while (one images-API call); every later one is a cached read.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ itemId: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { itemId } = await params;
  if (!/^[a-z0-9_]{1,40}$/.test(itemId)) return NextResponse.json({ error: 'Bad id' }, { status: 400 });

  const art = await ensureItemArt(itemId);
  if (!art) return NextResponse.json({ error: 'No generated art' }, { status: 404, headers: { 'Cache-Control': 'private, max-age=300' } });
  return new NextResponse(new Uint8Array(art.bytes), {
    status: 200,
    headers: { 'Content-Type': art.mime, 'Content-Length': String(art.bytes.length), 'Cache-Control': 'private, max-age=86400' },
  });
}
