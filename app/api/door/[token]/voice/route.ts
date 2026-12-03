import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, rateLimitResponse, getClientIP } from '@/lib/rateLimit';
import { greetingVoiceFor } from '@/lib/game/door';

// GET /api/door/[token]/voice — PUBLIC: the companion greeting the friend by name, in its own voice (ElevenLabs,
// cached on the invite). 404 without a key: the page then shows the words and uses the device's voice.
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const rl = checkRateLimit('doorPublic', getClientIP(req));
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);
  const bytes = await greetingVoiceFor((await params).token);
  if (!bytes) return NextResponse.json({ error: 'No voice available' }, { status: 404 });
  return new NextResponse(new Uint8Array(bytes), { status: 200, headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(bytes.length), 'Cache-Control': 'private, max-age=3600' } });
}
