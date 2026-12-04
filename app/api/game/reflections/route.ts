import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { REFLECTIONS, REFLECTION_CATEGORIES } from '@/lib/game/reflections';
import { daysTogether } from '@/lib/game/milestones';
import { todayFor } from '@/lib/game/goals';

// GET /api/game/reflections — the guided-call library + which ones were done today.
export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  const done = gameQueries.goalLogFor(user.id, todayFor(user.id)).map(r => r.goal_id).filter(id => id.startsWith('reflection:')).map(id => id.slice('reflection:'.length));
  return NextResponse.json({
    categories: REFLECTION_CATEGORIES,
    // a reflection that opens later is listed (locked) rather than hidden, so a milestone that names it can be found (Derrick, 2026-12-03)
    reflections: REFLECTIONS.map(r => ({ id: r.id, emoji: r.emoji, title: r.title, opener: r.opener, categories: r.categories, energy: r.energy, deep: !!r.deep,
      ...(r.opensOnDay && daysTogether(user.id) < r.opensOnDay ? { opensOnDay: r.opensOnDay, day: daysTogether(user.id) } : {}) })),
    doneToday: done,
    inFlight: !!gameQueries.inFlightCall(user.id),
  });
}
