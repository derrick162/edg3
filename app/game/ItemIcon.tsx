'use client';

/**
 * A picture of a thing the player has: Orbit's planet items have their own pictures (public/game/items); the town's
 * objects keep their pack art, the server's generated art when it has it, else the 2D town's own drawing of them.
 * Shared by the card on /game and the "Your items" section of the guide's card (2026-12-03).
 */
import { useEffect, useState } from 'react';
import { townObjectById } from '@/lib/game/catalog';
import type { ObjectSprite } from '@/lib/game/catalog';
import type { WorldStateItem } from '@/lib/game/engine';
import { drawObject } from './GameCanvas';

/** Art-pack icon for items that have one (headphones, record player); an emoji otherwise. */
/** A picture of the item: pack art where it exists, the server's generated art when it has it, else the town's own drawing of it. */
export function ItemIcon({ item, size }: { item: Pick<WorldStateItem, 'kind' | 'itemId' | 'picture'>; size: number }) {
  // Orbit's planet items have their own pictures (public/game/items); the town's objects keep their art and drawings
  const pack = item.picture ?? (item.itemId === 'av_headphones' ? '/game/art/sprites/headphones.png' : item.itemId === 'tw_record_player' ? '/game/art/sprites/record-player.png' : null);
  const [src, setSrc] = useState<string | null>(pack);
  useEffect(() => {
    if (pack) { setSrc(pack); return; }
    const drawn = item.kind === 'town' ? drawnItemDataUrl(item.itemId) : null;
    setSrc(drawn);
    if (item.kind === 'town' || item.kind === 'ambient') {
      const probe = new Image(); probe.onload = () => setSrc(`/api/game/art/${encodeURIComponent(item.itemId)}`); probe.src = `/api/game/art/${encodeURIComponent(item.itemId)}`;
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.itemId, item.kind]);
  if (src) return <img src={src} alt="" width={size} height={size} style={{ width: size, height: size, objectFit: 'contain' }} />;
  return <>{item.kind === 'avatar' ? '🧢' : item.kind === 'ambient' ? '🌤️' : '📍'}</>;
}
const drawnCache = new Map<string, string | null>();
/** The 2D town's drawing of a catalog object, rendered once to a data URL (the same art the lawn used before the 3D town). */
function drawnItemDataUrl(itemId: string, px = 96): string | null {
  const key = `${itemId}@${px}`;
  if (drawnCache.has(key)) return drawnCache.get(key)!;
  let url: string | null = null;
  try {
    const def = townObjectById(itemId);
    if (def) { const c = document.createElement('canvas'); c.width = c.height = px; const ctx = c.getContext('2d')!; ctx.scale(px / 32, px / 32); drawObject(ctx, def.sprite as ObjectSprite, 0, 0, 0.3, false, false); url = c.toDataURL('image/png'); }
  } catch { url = null; }
  drawnCache.set(key, url); return url;
}
/** A picture for a memento frame: pack art where it exists, else a sharp copy of the town's own drawing. */
export function itemPictureUrl(itemId: string): string | null {
  if (itemId === 'tw_record_player') return '/game/art/sprites/record-player.png';
  return typeof document === 'undefined' ? null : drawnItemDataUrl(itemId, 256);
}
