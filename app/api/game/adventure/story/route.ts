import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { adventureStoryFor, type StoryLength } from '@/lib/game/adventure';
import { synthesizeVoice, voiceAvailable } from '@/lib/game/reflection';

// POST /api/game/adventure/story { length: 'short' | 'full' } — the story the guide brought back from her latest
// adventure, in the length the player picked. Written once she is back (then cached, encrypted); opening it the first
// time earns the adventure's energy. Her voice for that length is made on first ask and cached; `voiceUrl` is set when
// it is ready (ElevenLabs configured), else the page shows the text alone.
export async function POST(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const player = gameQueries.getPlayer(user.id);
  if (!player) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  const rl = checkRateLimit('gameWrite', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);
  let length: StoryLength = 'short';
  try { const b = await req.json() as { length?: unknown }; if (b?.length === 'full') length = 'full'; } catch { /* default */ }
  const r = await adventureStoryFor(user.id);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  const text = r.story[length];
  let voiceUrl: string | null = null;
  if (voiceAvailable()) {
    let bytes = gameQueries.getAdventureVoice(user.id, r.id, length);
    if (!bytes) {
      try { const made = await synthesizeVoice(text, player.avatar_id); if (made) { gameQueries.setAdventureVoice(user.id, r.id, length, made); bytes = made; } }
      catch (e) { console.warn('[game] adventure voice failed:', e instanceof Error ? e.message : e); }
    }
    if (bytes) voiceUrl = `/api/game/adventure/voice?id=${r.id}&length=${length}`;
  }
  return NextResponse.json({ id: r.id, typeId: r.typeId, title: r.title, label: r.label, length, text, insight: r.story.insight, voiceUrl, gained: r.gained, energy: r.energy });
}
