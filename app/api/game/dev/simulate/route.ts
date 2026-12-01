import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries, briefingQueries, userQueries, effectiveTimezone } from '@/lib/db';
import { todayInTz } from '@/lib/time';
import { nextQuestionFor } from '@/lib/game/calls';
import { applyGameCallOutcome } from '@/lib/game/engine';

// POST /api/game/dev/simulate { answer } — DEV ONLY (404 in production). Pretends Edge called and
// the player answered `answer`, then runs the real post-call engine. Lets you see the reveal
// locally without Vapi. Uses the Haiku interpreter when ANTHROPIC_API_KEY is set, else keywords.
export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === 'production') return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });

  let body: { answer?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
  const answer = (body.answer ?? '').toString().slice(0, 4000);

  const u = userQueries.findById(user.id)!;
  const callDate = todayInTz(effectiveTimezone(u));
  const q = nextQuestionFor(gameQueries.recentCalls(user.id, 60));
  const gameCallId = gameQueries.createCall(user.id, callDate, q.id, q.text, 'manual');
  const b = briefingQueries.create(user.id, `[Game] ${q.text}`, new Date().toISOString()) as { lastInsertRowid: number | bigint };
  const briefingId = Number(b.lastInsertRowid);
  briefingQueries.markGame(briefingId);
  gameQueries.linkCallBriefing(gameCallId, briefingId);
  briefingQueries.update(briefingId, { vapi_call_id: `sim-${gameCallId}` });

  const transcript = `AI: ${q.text}\nUser: ${answer}\nAI: Got it. I'll go build that into your town.`;
  briefingQueries.update(briefingId, { status: answer.length > 10 ? 'completed' : 'missed', transcript });
  const result = await applyGameCallOutcome(briefingId, transcript, answer.length > 10);
  return NextResponse.json({ question: q.text, result });
}
