import { musicUnlockedAt } from '@/lib/game/roomMilestones';
import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries, effectiveTimezone } from '@/lib/db';
import { buildWorldState } from '@/lib/game/engine';
import { adventureStateFor } from '@/lib/game/adventure';
import { petStateFor } from '@/lib/game/pets';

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
    // the zone calls are really placed in (a travel zone set in the dashboard wins), so the time shown is the time it rings
    timezone: effectiveTimezone(user),
    // Zone3 Adventures (2026-12-03): the guide's day out, additive, room only
    adventure: state.player ? adventureStateFor(user.id) : null,
    pet: state.player ? petStateFor(user.id) : null,
    // the "Unlock new music" milestone (day 3 or 15 energy): the second song can be picked in Settings
    musicUnlocked: state.player ? !!musicUnlockedAt(user.id) : false,
  });
}
