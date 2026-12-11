import { NextResponse } from 'next/server';
import { playerOr401 } from '@/lib/play/http';
import { matches } from '@/lib/play/game';

// GET /api/play/matches — everyone you connected with, newest conversation first.
export async function GET() {
  const u = await playerOr401(); if (u instanceof NextResponse) return u;
  return NextResponse.json({ matches: matches(u.id) });
}
