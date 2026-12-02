import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries, briefingQueries } from '@/lib/db';
import { goalById } from '@/lib/game/onboarding';

// GET /api/game/calls — the player's calls with their companion, newest first (no transcript bodies here;
// GET /api/game/calls/:id returns the transcript, /audio redirects to the recording when one exists).
export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  const calls = gameQueries.recentCalls(user.id, 60).map(c => {
    const b = c.briefing_id ? briefingQueries.getByIdForUser(c.briefing_id, user.id) : undefined;
    return {
      id: c.id, date: c.call_date, createdAt: c.created_at, status: c.status, trigger: c.trigger,
      question: c.question_text, goal: c.goal_id ? goalById(c.goal_id)?.text ?? null : null,
      hasTranscript: !!(b?.transcript && b.transcript.trim().length > 0), hasAudio: !!b?.audio_url,
    };
  });
  return NextResponse.json({ calls });
}
