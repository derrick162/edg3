import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries, getDb } from '@/lib/db';
import { avatarById, isPlayableAvatar } from '@/lib/game/catalog';
import { homeOnly, guideReady } from '@/lib/game/mode';
import { checkRateLimit, rateLimitResponse } from '@/lib/rateLimit';

// POST /api/game/setup — choose an avatar + daily game-call time (and a phone number if the
// account has none yet). Idempotent: re-posting updates the player row in place.
export async function POST(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rl = checkRateLimit('onboardingCallTime', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);

  let body: { avatarId?: string; callTime?: string; phoneNumber?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }

  const { avatarId, callTime, phoneNumber } = body;
  if (!avatarId || !avatarById(avatarId) || !isPlayableAvatar(avatarId)) return NextResponse.json({ error: 'Pick Vinyl or Orbit' }, { status: 400 });
  if (!callTime || !/^([01]\d|2[0-3]):[0-5]\d$/.test(callTime)) return NextResponse.json({ error: 'callTime must be HH:MM' }, { status: 400 });

  if (phoneNumber !== undefined && phoneNumber !== '') {
    if (typeof phoneNumber !== 'string' || !/^\+?[0-9 ()-]{7,20}$/.test(phoneNumber)) {
      return NextResponse.json({ error: 'Invalid phone number' }, { status: 400 });
    }
    const normalized = phoneNumber.replace(/[^0-9+]/g, '');
    getDb().prepare('UPDATE users SET phone_number = ? WHERE id = ?').run(normalized, user.id);
  } else if (!user.phone_number) {
    return NextResponse.json({ error: 'Your companion needs a phone number to call you' }, { status: 400 });
  }

  const current = gameQueries.getPlayer(user.id);
  const existed = !!current;
  // the room: a new pick must be a guide whose clips are all in (Vinyl waits for his); a player keeps the guide they have
  if (homeOnly() && !guideReady(avatarId) && current?.avatar_id !== avatarId) return NextResponse.json({ error: 'Pick a guide' }, { status: 400 });
  gameQueries.upsertPlayer(user.id, avatarId, callTime);
  gameQueries.recordEvent(user.id, existed ? 'player_updated' : 'player_setup', { avatar: avatarId });
  return NextResponse.json({ success: true });
}
