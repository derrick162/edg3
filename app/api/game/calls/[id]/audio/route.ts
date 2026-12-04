import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries, briefingQueries } from '@/lib/db';

// GET /api/game/calls/:id/audio — the owner's call recording, streamed through this server.
// It used to redirect to the recording's own address, which the page's security policy (media from 'self' only)
// blocked, so the player sat at 0:00 (Derrick, 2026-12-02). Streaming keeps the policy tight and the recording URL
// private. Range requests are passed on so the player can seek.
// Vapi keeps recordings in a private bucket: the stored URL answers 400 to anyone (Derrick, 2026-12-04: calls still
// would not play). Vapi's API hands out a short-lived download link (GET /call/:id/mono-recording, a 302 with the key),
// fetched fresh on every play and never stored or sent to the browser.
async function signedRecordingUrl(vapiCallId: string | null | undefined): Promise<string | null> {
  const key = process.env.VAPI_API_KEY;
  if (!key || !vapiCallId || !/^[\w-]+$/.test(vapiCallId)) return null;
  try {
    const r = await fetch(`https://api.vapi.ai/call/${vapiCallId}/mono-recording`, { headers: { Authorization: `Bearer ${key}` }, redirect: 'manual' });
    const loc = r.headers.get('location');
    return r.status >= 300 && r.status < 400 && loc && /^https:\/\//.test(loc) ? loc : null;
  } catch { return null; }
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id: idParam } = await params; const id = parseInt(idParam, 10);
  if (!Number.isFinite(id) || id < 1) return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
  const call = gameQueries.recentCalls(user.id, 500).find(c => c.id === id);
  const b = call?.briefing_id ? briefingQueries.getByIdForUser(call.briefing_id, user.id) : undefined;
  if (!b?.audio_url || !/^https:\/\//.test(b.audio_url)) return NextResponse.json({ error: 'No recording for this call' }, { status: 404 });
  const src = (await signedRecordingUrl(b.vapi_call_id)) ?? b.audio_url;   // the old public link for any recording made before the bucket went private
  const range = req.headers.get('range');
  let upstream: Response;
  try { upstream = await fetch(src, { headers: range ? { Range: range } : {} }); }
  catch { return NextResponse.json({ error: 'Recording unavailable' }, { status: 502 }); }
  if (!upstream.ok && upstream.status !== 206) return NextResponse.json({ error: 'Recording unavailable' }, { status: 502 });
  const headers = new Headers({ 'Content-Type': upstream.headers.get('content-type') || 'audio/wav', 'Cache-Control': 'private, no-store', 'Accept-Ranges': 'bytes' });
  for (const h of ['content-length', 'content-range']) { const v = upstream.headers.get(h); if (v) headers.set(h, v); }
  return new NextResponse(upstream.body, { status: upstream.status, headers });
}
