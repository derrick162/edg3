import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries, briefingQueries } from '@/lib/db';

// GET /api/game/calls/:id/audio — redirects the owner to the call recording (Vapi artifact) when one exists.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id: idParam } = await params; const id = parseInt(idParam, 10);
  if (!Number.isFinite(id) || id < 1) return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
  const call = gameQueries.recentCalls(user.id, 500).find(c => c.id === id);
  const b = call?.briefing_id ? briefingQueries.getByIdForUser(call.briefing_id, user.id) : undefined;
  if (!b?.audio_url || !/^https:\/\//.test(b.audio_url)) return NextResponse.json({ error: 'No recording for this call' }, { status: 404 });
  return NextResponse.redirect(b.audio_url, 302);
}
