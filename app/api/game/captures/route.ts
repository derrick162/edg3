import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { validateCapture, cleanNote, CAPTURE_LIMITS } from '@/lib/game/captures';

// GET  /api/game/captures            — the player's captures, newest first (metadata only, no bytes).
// POST /api/game/captures?kind=photo|video&duration=<ms>&note=<text>  body = the raw image / video bytes,
//      Content-Type = its MIME. Owner-scoped; stored encrypted at rest. Nothing here is processed yet:
//      every capture starts as status 'saved' (quest review comes later).
export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const captures = gameQueries.listCaptures(user.id).map(c => ({
    id: c.id, kind: c.kind, mime: c.mime, size: c.size, durationMs: c.duration_ms, note: c.note, quest: c.quest, status: c.status, createdAt: c.created_at,
  }));
  return NextResponse.json({ captures, limits: CAPTURE_LIMITS });
}

export async function POST(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const rl = checkRateLimit('captureSave', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);

  const q = req.nextUrl.searchParams;
  const kind = q.get('kind') ?? '';
  const durationRaw = q.get('duration');
  const durationMs = durationRaw != null && durationRaw !== '' ? Number(durationRaw) : null;
  if (durationMs != null && !Number.isFinite(durationMs)) return NextResponse.json({ error: 'Bad duration' }, { status: 400 });

  // size gate before reading the whole body
  const declared = Number(req.headers.get('content-length') ?? '0');
  const cap = kind === 'video' ? CAPTURE_LIMITS.videoMaxBytes : CAPTURE_LIMITS.photoMaxBytes;
  if (declared > cap) return NextResponse.json({ error: 'Capture is too large' }, { status: 413 });

  const bytes = Buffer.from(await req.arrayBuffer());
  const check = validateCapture(kind, req.headers.get('content-type'), bytes.length, durationMs);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });

  const id = gameQueries.addCapture(user.id, check.kind, check.mime, bytes, check.kind === 'video' ? durationMs : null, cleanNote(q.get('note')));
  gameQueries.recordEvent(user.id, 'capture_saved', { kind: check.kind, size: bytes.length });
  return NextResponse.json({ id, kind: check.kind, size: bytes.length });
}
