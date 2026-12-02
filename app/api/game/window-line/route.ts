import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { windowLineFor } from '@/lib/game/windowLine';
import { synthesizeVoice, voiceAvailable } from '@/lib/game/reflection';

// POST /api/game/window-line — a new spoken line for the companion at the Home window: drawn from the player's recent calls,
// chat and goals, never one of the last eight. Returns { text, voiceUrl } where voiceUrl (the companion's ElevenLabs voice)
// is null when no voice key is set or synthesis failed; the clip is stored once per press and served by ./voice.
export async function POST() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Not set up yet' }, { status: 404 });
  const { text, fromModel } = await windowLineFor(user.id);
  let voiceUrl: string | null = null;
  if (voiceAvailable()) {
    const bytes = await synthesizeVoice(text, gameQueries.getPlayer(user.id)?.avatar_id ?? null).catch(() => null);
    gameQueries.setWindowVoice(user.id, bytes);
    if (bytes) voiceUrl = `/api/game/window-line/voice?v=${Date.now()}`;
  }
  return NextResponse.json({ text, voiceUrl, fromModel });
}
