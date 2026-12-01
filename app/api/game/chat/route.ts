import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { replyAsAvatar, CHAT_MAX_CHARS } from '@/lib/game/chat';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';

const shape = (m: ReturnType<typeof gameQueries.listMessages>[number]) => ({ id: m.id, role: m.role, kind: m.kind, text: m.text, at: m.created_at });

// GET /api/game/chat — the player's conversation with their avatar (+ Edge's call notes), oldest → newest.
export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json({ messages: gameQueries.listMessages(user.id, 80).map(shape) });
}

// POST /api/game/chat { text } — say something to your avatar; returns the stored pair.
export async function POST(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });

  // LLM cost backstop — same ceiling as the other Haiku-backed per-user endpoints.
  const rl = checkRateLimit('learned', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);

  let body: { text?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
  const text = (body.text ?? '').toString().trim().slice(0, CHAT_MAX_CHARS);
  if (!text) return NextResponse.json({ error: 'Say something first' }, { status: 400 });

  const playerId = gameQueries.addMessage(user.id, 'player', 'chat', text);
  const reply = await replyAsAvatar(user.id, text);
  const avatarId = gameQueries.addMessage(user.id, 'avatar', 'chat', reply);
  gameQueries.recordEvent(user.id, 'chat_message');
  const all = gameQueries.listMessages(user.id, 80);
  return NextResponse.json({
    messages: all.filter(m => m.id === playerId || m.id === avatarId).map(shape),
  });
}
