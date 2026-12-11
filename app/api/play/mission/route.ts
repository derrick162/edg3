import { NextResponse } from 'next/server';
import { playerOr401, bad, jsonBody } from '@/lib/play/http';
import { startMission } from '@/lib/play/game';

// POST /api/play/mission { focus, companions: [ids] } — send a mission out (while testing it comes back at once).
export async function POST(req: Request) {
  const u = await playerOr401(); if (u instanceof NextResponse) return u;
  const { focus, companions } = await jsonBody(req);
  if (typeof focus !== 'string') return bad('Pick a mission.');
  const ids = Array.isArray(companions) ? companions.filter((x): x is string => typeof x === 'string') : [];
  const r = startMission(u.id, focus, ids);
  if ('error' in r) return bad(r.error ?? 'Could not start');
  return NextResponse.json(r);
}
