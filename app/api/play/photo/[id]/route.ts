import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { characterFor, getPhotoJob } from '@/lib/play/store';
import { ensureChatPhoto, IMAGE_MIME } from '@/lib/play/images';

const MISSING = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" fill="#1b2233"/><text x="256" y="262" font-family="system-ui,sans-serif" font-size="26" text-anchor="middle" fill="#8a94ad">Photo did not come through</text></svg>`;

// GET /api/play/photo/:messageId — a photo a character sent in chat (made on first view, then kept).
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSession();
  if (!user) return new NextResponse('Unauthorized', { status: 401 });
  const id = parseInt((await params).id, 10);
  const job = Number.isFinite(id) ? getPhotoJob(user.id, id) : undefined;
  const ch = job && characterFor(user.id, job.characterId);
  if (!job || !ch) return new NextResponse('Not found', { status: 404 });
  const img = await ensureChatPhoto(user.id, id, ch);
  if (!img) return new NextResponse(MISSING, { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' } });
  return new NextResponse(new Uint8Array(img), { headers: { 'Content-Type': IMAGE_MIME, 'Cache-Control': 'private, max-age=604800' } });
}
