import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { buildWorldState } from '@/lib/game/engine';

// GET /api/game/state — the player's world: avatar + items + undiscovered count + call history.
// ?visit=1 marks a real visit (page load): touches last_seen_at and records the return analytics
// event (player_returned, with whether a change was waiting). Never includes call content beyond
// the player-facing echo note on their own items.
export async function GET(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const state = buildWorldState(user.id);
  if (state.player && req.nextUrl.searchParams.get('visit') === '1') {
    gameQueries.touchPlayer(user.id);
    gameQueries.recordEvent(user.id, 'player_returned', { pending: state.undiscovered });
  }
  return NextResponse.json({
    ...state,
    hasPhone: !!user.phone_number,
    firstName: (user.name || '').split(' ')[0] || user.name,
    timezone: user.timezone,
  });
}
