import { NextResponse } from 'next/server';
import { playerOr401, bad, jsonBody } from '@/lib/play/http';
import { deck, setShowMe } from '@/lib/play/game';
import { ensurePlayer, setMature } from '@/lib/play/store';

// POST /api/play/settings { showMe?: 'women' | 'men' | 'everyone', mature?: boolean, confirmAdult?: true }
// Who appears in the deck, and the opt-in mature chat style (turning it on needs the 18+ confirmation).
export async function POST(req: Request) {
  const u = await playerOr401(); if (u instanceof NextResponse) return u;
  const { showMe, mature, confirmAdult } = await jsonBody(req);
  if (showMe !== undefined) {
    if (showMe !== 'women' && showMe !== 'men' && showMe !== 'everyone') return bad('Pick women, men or everyone.');
    setShowMe(u.id, showMe);
  }
  if (mature !== undefined) {
    if (mature === true && confirmAdult !== true) return bad('Confirm you are 18 or older to turn on mature chat.');
    setMature(u.id, mature === true);
  }
  return NextResponse.json({ ...deck(u.id), mature: ensurePlayer(u.id).mature });
}
