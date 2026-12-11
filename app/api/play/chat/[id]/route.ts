import { NextResponse } from 'next/server';
import { playerOr401, bad, jsonBody, charIdParam } from '@/lib/play/http';
import { thread, send } from '@/lib/play/game';

// GET /api/play/chat/:id — the conversation with one match. POST { text } — send a message; they answer.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await playerOr401(); if (u instanceof NextResponse) return u;
  const t = thread(u.id, charIdParam((await params).id));
  return t ? NextResponse.json(t) : bad('Not a match', 404);
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await playerOr401(); if (u instanceof NextResponse) return u;
  const { text } = await jsonBody(req);
  const t = typeof text === 'string' ? text.trim() : '';
  if (!t || t.length > 1000) return bad('Write a message (up to 1,000 characters).');
  const r = await send(u.id, (u.name || '').split(' ')[0], charIdParam((await params).id), t);
  return r ? NextResponse.json(r) : bad('Not a match', 404);
}
