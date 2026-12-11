import { NextResponse } from 'next/server';
import { playerOr401, bad, jsonBody } from '@/lib/play/http';
import { gift } from '@/lib/play/game';

// POST /api/play/gift { characterId, itemId } — give one item from your stores; trust moves by how well it fits them.
export async function POST(req: Request) {
  const u = await playerOr401(); if (u instanceof NextResponse) return u;
  const { characterId, itemId } = await jsonBody(req);
  if (typeof characterId !== 'string' || typeof itemId !== 'string') return bad('Pick someone and something to give.');
  const r = gift(u.id, characterId, itemId);
  if ('error' in r) return bad(r.error ?? 'Could not give that');
  return NextResponse.json(r);
}
