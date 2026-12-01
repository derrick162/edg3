import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { gameQueries } from '@/lib/db';
import { resumeStalePhotoItems } from '@/lib/game/photoItems';
import { questById, PHOTO_ITEM_ID_BASE } from '@/lib/game/quests';

// GET /api/game/quests/items — the player's photo → town item submissions, newest first (status, error,
// where it stands, asset url when ready). Also re-kicks any submission left pending by a restart.
export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  resumeStalePhotoItems(user.id);
  const items = gameQueries.listPhotoItems(user.id).map(p => ({
    id: p.id, townId: PHOTO_ITEM_ID_BASE + p.id, questId: p.quest_id, questTitle: questById(p.quest_id)?.title ?? p.quest_id,
    captureId: p.capture_id, status: p.status, error: p.error, tile: { x: p.tile_x, y: p.tile_y },
    assetUrl: p.status === 'ready' ? `/api/game/quests/items/${p.id}/asset` : null, createdAt: p.created_at, updatedAt: p.updated_at,
  }));
  return NextResponse.json({ items });
}
