import { NextRequest, NextResponse } from 'next/server';
import { checkAdminAuth } from '@/lib/adminAuth';
import { gameQueries, getDb } from '@/lib/db';

// GET /api/game/metrics?days=30 — pilot funnel (admin only). Counts only; never call content.
//   players set up → calls placed → answered / missed → world updates applied →
//   players returned (and how many came back to something new) → changes discovered.
export async function GET(req: NextRequest) {
  if (!checkAdminAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const days = Math.min(365, Math.max(1, Number(req.nextUrl.searchParams.get('days') ?? 30) || 30));
  const counts = gameQueries.eventCounts(days);
  const by = (event: string) => counts.find(c => c.event === event) ?? { event, n: 0, players: 0 };

  const db = getDb();
  const players = (db.prepare('SELECT COUNT(*) AS n FROM game_players').get() as { n: number }).n;
  const activePlayers = (db.prepare('SELECT COUNT(*) AS n FROM game_players WHERE active = 1').get() as { n: number }).n;
  const returnedToNew = (db.prepare(
    `SELECT COUNT(DISTINCT user_id) AS n FROM game_events
     WHERE event = 'player_returned' AND json_extract(meta, '$.pending') > 0 AND created_at >= datetime('now', ? || ' days')`,
  ).get(`-${days}`) as { n: number }).n;

  return NextResponse.json({
    days,
    players: { total: players, active: activePlayers },
    calls: {
      placed: by('call_placed').n,
      answered: by('call_answered').n,
      missed: by('call_missed').n,
      failed: by('call_failed').n,
    },
    worldUpdatesApplied: by('world_update_applied').n,
    returns: { visits: by('player_returned').n, players: by('player_returned').players, playersReturnedToSomethingNew: returnedToNew },
    changesDiscovered: by('change_discovered').n,
    raw: counts,
  });
}
