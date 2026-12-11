import { NextResponse } from 'next/server';
import { playerOr401, bad, jsonBody } from '@/lib/play/http';
import { checkCreator } from '@/lib/play/rules';
import { createCharacter } from '@/lib/play/game';

// POST /api/play/characters { name, age, gender, looks, personality } — create your own character (adults only,
// original looks only); you are matched with them straight away.
export async function POST(req: Request) {
  const u = await playerOr401(); if (u instanceof NextResponse) return u;
  const c = checkCreator(await jsonBody(req));
  if (!c.ok) return bad(c.error);
  return NextResponse.json({ character: createCharacter(u.id, c.value) });
}
