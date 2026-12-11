import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { charIdParam } from '@/lib/play/http';
import { characterFor } from '@/lib/play/store';
import { ensurePortrait, placeholderSvg, IMAGE_MIME } from '@/lib/play/images';

// GET /api/play/portrait/:id — the character's photo (made once on first view), or a drawn stand-in.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSession();
  if (!user) return new NextResponse('Unauthorized', { status: 401 });
  const ch = characterFor(user.id, charIdParam((await params).id));
  if (!ch) return new NextResponse('Not found', { status: 404 });
  const img = await ensurePortrait(user.id, ch);
  if (!img) return new NextResponse(placeholderSvg(ch.name, ch.id), { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' } });
  return new NextResponse(new Uint8Array(img), { headers: { 'Content-Type': IMAGE_MIME, 'Cache-Control': 'private, max-age=86400' } });
}
