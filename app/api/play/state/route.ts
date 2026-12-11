import { NextResponse } from 'next/server';
import { playerOr401 } from '@/lib/play/http';
import { ensurePlayer } from '@/lib/play/store';

// GET /api/play/state — who is playing (Zone3 game at /play).
export async function GET() {
  const u = await playerOr401(); if (u instanceof NextResponse) return u;
  const { showMe, mature } = ensurePlayer(u.id);
  return NextResponse.json({ name: u.name, showMe, mature });
}
