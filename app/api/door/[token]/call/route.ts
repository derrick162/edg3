import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, rateLimitResponse, getClientIP } from '@/lib/rateLimit';
import { placeDoorCall } from '@/lib/game/door';

// POST /api/door/[token]/call { phone } — PUBLIC: the friend agreed and wants the call now. One outbound call to the
// number they typed; the number is used for that call and never stored or logged. 3 per hour per IP, and the link
// itself allows 3 rings and one letter.
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const rl = checkRateLimit('doorCall', getClientIP(req));
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);
  let body: { phone?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
  const r = await placeDoorCall((await params).token, body.phone);
  if (!r.ok) return NextResponse.json({ error: r.error, code: r.code }, { status: r.code === 'bad_token' ? 404 : r.code === 'busy' ? 409 : r.code === 'vapi_error' ? 503 : 400 });
  return NextResponse.json({ ok: true, dialed: r.dialed });
}
