import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { retryPhotoItem } from '@/lib/game/photoItems';

// POST /api/game/quests/items/[id]/retry — run a failed generation again (same photo, same quest).
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const rl = checkRateLimit('captureSave', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);
  const id = parseInt((await params).id, 10);
  if (!Number.isFinite(id) || id < 1) return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
  const item = retryPhotoItem(user.id, id);
  if (!item) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ id: item.id, status: item.status });
}
