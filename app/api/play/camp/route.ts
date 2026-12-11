import { NextResponse } from 'next/server';
import { playerOr401 } from '@/lib/play/http';
import { camp } from '@/lib/play/game';

// GET /api/play/camp — the home screen: your stores, the mission that is out, your people and their trust.
export async function GET() {
  const u = await playerOr401(); if (u instanceof NextResponse) return u;
  return NextResponse.json(camp(u.id));
}
