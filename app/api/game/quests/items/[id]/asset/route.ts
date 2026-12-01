import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';

// GET /api/game/quests/items/[id]/asset — the generated cutout (PNG with alpha). Owner only.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = parseInt((await params).id, 10);
  if (!Number.isFinite(id) || id < 1) return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
  const a = gameQueries.getPhotoItemAsset(user.id, id);
  if (!a) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return new NextResponse(new Uint8Array(a.bytes), { status: 200, headers: { 'Content-Type': a.mime, 'Content-Length': String(a.bytes.length), 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
}
