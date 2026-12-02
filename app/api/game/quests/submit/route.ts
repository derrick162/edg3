import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { startPhotoItem, generationAvailable } from '@/lib/game/photoItems';
import { PHOTO_QUESTS } from '@/lib/game/quests';

// POST /api/game/quests/submit { captureId, questId } — turn a confirmed photo into a town item for a quest.
// Idempotent on the capture: double-taps, refreshes and reconnects all get the same submission back.
// Generation runs in the background; poll GET /api/game/quests/items for status.
export async function POST(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const rl = checkRateLimit('captureSave', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);

  let body: { captureId?: number; questId?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
  if (typeof body.captureId !== 'number' || typeof body.questId !== 'string') return NextResponse.json({ error: 'captureId and questId required' }, { status: 400 });

  if (!generationAvailable()) return NextResponse.json({ skipped: true, generationAvailable: false });   // the photo is kept; no town item is attempted
  const r = startPhotoItem(user.id, body.captureId, body.questId);
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ id: r.item.id, status: r.item.status, created: r.created, generationAvailable: generationAvailable() });
}

export function GET() {
  return NextResponse.json({ quests: PHOTO_QUESTS.map(q => ({ id: q.id, title: q.title, ask: q.ask })), generationAvailable: generationAvailable() });
}
