import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { getSession } from '@/lib/auth';

/**
 * POST /api/game/dev/asset?name=<file> — DEV ONLY (404 in production). Saves a binary body produced
 * in the browser (a GLB exported by three's GLTFExporter, or a PNG render) under
 * public/game/dev-out/, so the character builder page can hand files to the repo without a
 * download prompt. Name is restricted to a flat, safe filename.
 */
export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === 'production') return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const name = req.nextUrl.searchParams.get('name') ?? '';
  if (!/^[a-z0-9][a-z0-9._-]{0,60}\.(glb|png|json)$/i.test(name)) return NextResponse.json({ error: 'Bad name' }, { status: 400 });
  const buf = Buffer.from(await req.arrayBuffer());
  if (!buf.length || buf.length > 40 * 1024 * 1024) return NextResponse.json({ error: 'Bad size' }, { status: 400 });
  const dir = path.join(process.cwd(), 'public', 'game', 'dev-out');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  fs.writeFileSync(file, buf);
  return NextResponse.json({ ok: true, file: `public/game/dev-out/${name}`, bytes: buf.length });
}
