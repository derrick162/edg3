import { NextResponse } from 'next/server';
import { playerOr401, bad, jsonBody } from '@/lib/play/http';
import { claimMission } from '@/lib/play/game';

// POST /api/play/mission/claim { id } — bring home what the mission found.
export async function POST(req: Request) {
  const u = await playerOr401(); if (u instanceof NextResponse) return u;
  const { id } = await jsonBody(req);
  if (typeof id !== 'number') return bad('Which mission?');
  const r = claimMission(u.id, id);
  if ('error' in r) return bad(r.error ?? 'Could not claim');
  return NextResponse.json(r);
}
