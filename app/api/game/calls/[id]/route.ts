import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries, briefingQueries } from '@/lib/db';

// GET /api/game/calls/:id — one call's transcript (owner only).
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id: idParam } = await params; const id = parseInt(idParam, 10);
  if (!Number.isFinite(id) || id < 1) return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
  const call = gameQueries.recentCalls(user.id, 500).find(c => c.id === id);
  if (!call) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const b = call.briefing_id ? briefingQueries.getByIdForUser(call.briefing_id, user.id) : undefined;
  return NextResponse.json({ id: call.id, date: call.call_date, status: call.status, question: call.question_text, transcript: b?.transcript ?? null, hasAudio: !!b?.audio_url });
}
