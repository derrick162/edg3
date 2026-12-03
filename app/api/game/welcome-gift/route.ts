import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { dropWelcomeGift } from '@/lib/game/welcomeGift';

// POST /api/game/welcome-gift — the page calls this a little after a new player first steps out of Home: a wrapped box
// with their name on the tag lands on the lawn by their front door. One per player, ever (idempotent); only once the
// welcome questions are answered. Returns { created, id }.
export async function POST() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const rl = checkRateLimit('tasksWrite', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);
  const r = dropWelcomeGift(user.id);
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: 409 });
  return NextResponse.json(r);
}
