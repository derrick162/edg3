import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { cleanAnswers, missingAnswers, buildStarterPlan } from '@/lib/game/onboarding';

// POST /api/game/onboarding { answers } — store the questionnaire (encrypted) and the starter plan built from it.
// GET  /api/game/onboarding            — the stored plan (owner).
export async function POST(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!gameQueries.getPlayer(user.id)) return NextResponse.json({ error: 'Set up the game first' }, { status: 400 });
  const rl = checkRateLimit('tasksWrite', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);

  let body: { answers?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
  const answers = cleanAnswers(body.answers);
  const missing = missingAnswers(answers);
  if (missing.length) return NextResponse.json({ error: `Missing answers: ${missing.join(', ')}` }, { status: 400 });

  const plan = buildStarterPlan(answers);
  gameQueries.setOnboarding(user.id, answers, plan);
  gameQueries.recordEvent(user.id, 'onboarded', { goals: plan.length });
  return NextResponse.json({ plan });
}

export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const o = gameQueries.getOnboarding(user.id);
  return NextResponse.json(o ? { plan: o.plan, onboardedAt: o.onboardedAt } : { plan: null });
}
