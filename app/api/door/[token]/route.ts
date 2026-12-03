import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, rateLimitResponse, getClientIP } from '@/lib/rateLimit';
import { friendView } from '@/lib/game/door';

// GET /api/door/[token] — PUBLIC (no login): what the friend's page shows for this share link. Unknown and expired
// tokens get the same answer so links cannot be probed. Rate-limited per IP.
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const rl = checkRateLimit('doorPublic', getClientIP(req));
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);
  const v = friendView((await params).token);
  if (!v) return NextResponse.json({ state: 'expired' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  return NextResponse.json(v, { headers: { 'Cache-Control': 'no-store' } });
}
