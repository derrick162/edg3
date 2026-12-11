import { NextResponse } from 'next/server';
import { playerOr401, bad, jsonBody } from '@/lib/play/http';
import { swipe } from '@/lib/play/game';

// POST /api/play/swipe { id, dir: 'left' | 'right' } — pass or connect; says whether they connected back.
export async function POST(req: Request) {
  const u = await playerOr401(); if (u instanceof NextResponse) return u;
  const { id, dir } = await jsonBody(req);
  if (typeof id !== 'string' || (dir !== 'left' && dir !== 'right')) return bad('Bad swipe');
  const r = swipe(u.id, id, dir);
  if ('error' in r) return bad(r.error, 404);
  return NextResponse.json(r);
}
