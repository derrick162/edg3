import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { checkAdminAuth } from '@/lib/adminAuth';
import { townObjectById } from '@/lib/game/catalog';
import { ensureItemArt, forgetItemArt, hasHandMadeArt } from '@/lib/game/itemArt';

// POST /api/game/dev/regen-art { itemId } — throw away the stored sprite for one catalog object and
// generate it again. Admin auth in production; any signed-in user in development. Costs one image.
export async function POST(req: NextRequest) {
  const admin = checkAdminAuth(req);
  const dev = process.env.NODE_ENV !== 'production' && !!(await getSession());
  if (!admin && !dev) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: { itemId?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }
  const itemId = typeof body.itemId === 'string' ? body.itemId : '';
  const o = townObjectById(itemId);
  if (!o) return NextResponse.json({ error: 'Unknown catalog object' }, { status: 404 });
  if (hasHandMadeArt(o.sprite)) return NextResponse.json({ error: 'This object has pack art; nothing to generate' }, { status: 400 });
  if (!process.env.OPENAI_API_KEY) return NextResponse.json({ error: 'OPENAI_API_KEY is not set on this service' }, { status: 503 });

  forgetItemArt(itemId);
  const art = await ensureItemArt(itemId);
  return NextResponse.json({ ok: !!art, itemId, bytes: art?.bytes.length ?? 0 });
}
