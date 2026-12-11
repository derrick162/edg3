/** Zone3 game (/play): the shared front of every API route: signed in, and not hammering the server. */
import { NextResponse } from 'next/server';
import { getSession } from '../auth';
import { checkRateLimit, rateLimitResponse } from '../rateLimit';
import type { User } from '../db';

export async function playerOr401(): Promise<User | NextResponse> {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  const rl = checkRateLimit('gameWrite', user.id.toString());
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);
  return user;
}

export function bad(error: string, status = 400) { return NextResponse.json({ error }, { status }); }

/** Character ids look like c:mara or u:12; they reach us URL-encoded in a path. */
export function charIdParam(raw: string): string { try { return decodeURIComponent(raw); } catch { return raw; } }

export async function jsonBody(req: Request): Promise<Record<string, unknown>> {
  try { const j = await req.json(); return j && typeof j === 'object' ? j as Record<string, unknown> : {}; } catch { return {}; }
}
