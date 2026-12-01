import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';

// GET    /api/game/captures/[id] — the capture's bytes (owner only; 404 for anyone else).
// DELETE /api/game/captures/[id] — remove it (owner only).
function parseId(raw: string): number | null {
  const id = parseInt(raw, 10);
  return Number.isFinite(id) && id > 0 ? id : null;
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = parseId((await params).id);
  if (!id) return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
  const c = gameQueries.getCapture(user.id, id);
  if (!c) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return new NextResponse(new Uint8Array(c.bytes), {
    status: 200,
    headers: { 'Content-Type': c.mime, 'Content-Length': String(c.bytes.length), 'Cache-Control': 'private, max-age=600', 'X-Content-Type-Options': 'nosniff' },
  });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = parseId((await params).id);
  if (!id) return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
  const deleted = gameQueries.deleteCapture(user.id, id);
  if (deleted) gameQueries.recordEvent(user.id, 'capture_deleted', {});
  return NextResponse.json({ deleted });
}
