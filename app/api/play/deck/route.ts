import { NextResponse } from 'next/server';
import { playerOr401 } from '@/lib/play/http';
import { deck, resetDeck } from '@/lib/play/game';

// GET /api/play/deck — the people left to swipe on. POST — bring passed people back into the deck.
export async function GET() {
  const u = await playerOr401(); if (u instanceof NextResponse) return u;
  return NextResponse.json(deck(u.id));
}
export async function POST() {
  const u = await playerOr401(); if (u instanceof NextResponse) return u;
  resetDeck(u.id);
  return NextResponse.json(deck(u.id));
}
