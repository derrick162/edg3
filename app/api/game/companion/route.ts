import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { avatarById } from '@/lib/game/catalog';
import { COMPANION_VOICES, companionVoice } from '@/lib/game/calls';
import { isPlainGoal } from '@/lib/game/roomMilestones';

// GET /api/game/companion — the companion card: who they are (fixed by design), how long you have been
// together, what you have done together, and the voice they speak with. Names are not editable (yet).
export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const player = gameQueries.getPlayer(user.id);
  if (!player) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  const av = avatarById(player.avatar_id);
  if (!av) return NextResponse.json({ error: 'Unknown companion' }, { status: 400 });
  const stats = gameQueries.companionStats(user.id);
  const since = stats.since ? new Date(stats.since.replace(' ', 'T') + (stats.since.endsWith('Z') ? '' : 'Z')) : null;
  const daysTogether = since && !Number.isNaN(since.getTime()) ? Math.max(1, Math.floor((Date.now() - since.getTime()) / 86_400_000) + 1) : 1;
  const ownVoice = player.avatar_id in COMPANION_VOICES;
  return NextResponse.json({
    id: av.id, name: av.name, tagline: av.tagline, age: av.age, traits: av.traits,
    daysTogether, answeredCalls: stats.answeredCalls, // "goals done" counts goals only: the goal log also holds reflections, adventures, the welcome gift, pond runs and letters
    goalsDone: gameQueries.goalLogAll(user.id, 5000).filter(r => isPlainGoal(r.goal_id)).length, energy: gameQueries.getEnergy(user.id), adventures: gameQueries.countAdventures(user.id),
    voice: { own: ownVoice, label: ownVoice ? `${av.name}'s own voice` : "Borrowing Vinyl's voice for now", id: companionVoice(player.avatar_id).voiceId },
    renameable: false,
  });
}
