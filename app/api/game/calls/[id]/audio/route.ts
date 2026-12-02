import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries, briefingQueries } from '@/lib/db';

// GET /api/game/calls/:id/audio — the owner's call recording, streamed through this server.
// It used to redirect to the recording's own address, which the page's security policy (media from 'self' only)
// blocked, so the player sat at 0:00 (Derrick, 2026-12-02). Streaming keeps the policy tight and the recording URL
// private. Range requests are passed on so the player can seek.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id: idParam } = await params; const id = parseInt(idParam, 10);
  if (!Number.isFinite(id) || id < 1) return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
  const call = gameQueries.recentCalls(user.id, 500).find(c => c.id === id);
  const b = call?.briefing_id ? briefingQueries.getByIdForUser(call.briefing_id, user.id) : undefined;
  if (!b?.audio_url || !/^https:\/\//.test(b.audio_url)) return NextResponse.json({ error: 'No recording for this call' }, { status: 404 });
  const range = req.headers.get('range');
  let upstream: Response;
  try { upstream = await fetch(b.audio_url, { headers: range ? { Range: range } : {} }); }
  catch { return NextResponse.json({ error: 'Recording unavailable' }, { status: 502 }); }
  if (!upstream.ok && upstream.status !== 206) return NextResponse.json({ error: 'Recording unavailable' }, { status: 502 });
  const headers = new Headers({ 'Content-Type': upstream.headers.get('content-type') || 'audio/wav', 'Cache-Control': 'private, max-age=3600', 'Accept-Ranges': 'bytes' });
  for (const h of ['content-length', 'content-range']) { const v = upstream.headers.get(h); if (v) headers.set(h, v); }
  return new NextResponse(upstream.body, { status: upstream.status, headers });
}
