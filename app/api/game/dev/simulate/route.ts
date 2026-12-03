import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries, briefingQueries, userQueries, effectiveTimezone, getDb } from '@/lib/db';
import { todayInTz } from '@/lib/time';
import { nextQuestionFor } from '@/lib/game/calls';
import { applyGameCallOutcome } from '@/lib/game/engine';
import { startPhotoItem } from '@/lib/game/photoItems';
import { encodePngRgba } from '@/lib/game/imageTools';
import { simulateDoorCall } from '@/lib/game/door';

// POST /api/game/dev/simulate { answer } — DEV ONLY (404 in production). Pretends Edge called and
// the player answered `answer`, then runs the real post-call engine. Lets you see the reveal
// locally without Vapi. Uses the Haiku interpreter when ANTHROPIC_API_KEY is set, else keywords.
export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === 'production') return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });

  let body: { answer?: string; reset?: boolean; fakePhotoItem?: { captureId: number; questId: string }; doorToken?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
  if (body.doorToken) {
    // DEV: a friend "answered" the door call for this invite (no dial): books the rows, writes the transcript, runs the
    // same post-call path the webhook does, so the letter + mailbox flag can be checked locally
    const answer = (body.answer ?? '').toString().slice(0, 4000);
    const r = await simulateDoorCall(user.id, body.doorToken, answer);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
    const transcript = briefingQueries.getByIdForUser(r.briefingId, user.id)?.transcript ?? '';
    const result = await applyGameCallOutcome(r.briefingId, transcript, answer.length > 10);
    return NextResponse.json({ door: true, gameCallId: r.gameCallId, result });
  }
  if (body.fakePhotoItem) {
    // DEV: exercise the whole photo → item pipeline without the image model: the "edit" returns a transparent
    // PNG with a coloured subject in the middle, so placement, idempotency, polling and the asset route can be checked
    const stub = async () => {
      const W = 256, H = 256, px = new Uint8Array(W * H * 4);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const dx = x - 128, dy = y - 140, inside = (dx * dx) / (90 * 90) + (dy * dy) / (60 * 60) < 1, i = (y * W + x) * 4;
        if (inside) { px[i] = 230; px[i + 1] = 120 + ((x * 3) % 60); px[i + 2] = 60; px[i + 3] = 255; }
      }
      return encodePngRgba(W, H, px);
    };
    const r = startPhotoItem(user.id, body.fakePhotoItem.captureId, body.fakePhotoItem.questId, stub);
    return NextResponse.json('error' in r ? { error: r.error } : { id: r.item.id, status: r.item.status, created: r.created }, { status: 'error' in r ? 400 : 200 });
  }
  if (body.reset) {
    // Demo helper: wipe this player's world + calls (keeps the player row) so the "before" state is reproducible.
    const db = getDb();
    for (const table of ['game_messages', 'game_world_items', 'game_calls', 'game_events']) db.prepare(`DELETE FROM ${table} WHERE user_id = ?`).run(user.id);
    db.prepare('DELETE FROM briefings WHERE user_id = ? AND is_game = 1').run(user.id);
    return NextResponse.json({ reset: true });
  }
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
