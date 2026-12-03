/**
 * Edg3 Game — generated art for catalog town objects that have no hand-made sprite.
 *
 * Today only the record player has pack art (a GLB + sprite); the other 27 catalog objects are drawn
 * procedurally (`drawObject`) and shown as a billboard. `ensureItemArt` fills that gap: the first time
 * an object is needed it asks OpenAI's Images API for one style-matched sprite (transparent PNG,
 * blue-hour plaza look), stores the bytes in `game_item_art` (catalog-level, shared by every player)
 * and serves them from `GET /api/game/art/[itemId]`. Everything degrades silently: no key, an API
 * error, a timeout or a missing object all leave the procedural billboard in place.
 *
 * The key is read from `OPENAI_API_KEY` (set in `.env.local` locally and on the Railway service);
 * it is never logged.
 */
import { gameQueries } from '../db';
import { townObjectById, type TownObject } from './catalog';
import { SPRITE_FILES } from './art';

export const ITEM_ART_MODEL = 'gpt-image-1';
export const ITEM_ART_MIME = 'image/png';
const OPENAI_IMAGES_URL = 'https://api.openai.com/v1/images/generations';
const TIMEOUT_MS = 90_000;

/** True when the art pack already covers this sprite (then nothing is generated). */
export function hasHandMadeArt(sprite: string): boolean {
  return Object.prototype.hasOwnProperty.call(SPRITE_FILES, sprite);
}

/** One fixed style so every generated object sits in the same plaza. */
export function itemArtPrompt(o: TownObject): string {
  return [
    `A single ${o.name.toLowerCase()} (${o.desc.replace(/\.$/, '')}) as a cozy town game asset.`,
    'Isometric three-quarter view from slightly above, the whole object in frame, centred, nothing cropped.',
    'Blue-hour evening lighting with a warm amber lantern key light from the upper left, soft painterly stylised look,',
    'brushed brass and teal accents where metal or paint appears, matte graphite stone where stone appears.',
    'Transparent background, no ground plane, only a faint soft contact shadow directly under the object.',
    'No people, no text, no labels, no frame.',
  ].join(' ');
}

export interface ItemArt { bytes: Buffer; mime: string }

/** Generator seam: prompt → PNG bytes (null = nothing produced). Tests inject their own. */
export type ImageGen = (prompt: string) => Promise<Buffer | null>;

export const defaultImageGen: ImageGen = async (prompt) => {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(OPENAI_IMAGES_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: ITEM_ART_MODEL, prompt, n: 1, size: '1024x1024', quality: 'medium', background: 'transparent', output_format: 'png' }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      // never echo the request (it carries nothing secret, but keep logs short); never log headers
      console.warn(`[game/art] images API ${res.status}: ${(await res.text()).slice(0, 200)}`);
      return null;
    }
    const json = (await res.json()) as { data?: Array<{ b64_json?: string }> };
    const b64 = json.data?.[0]?.b64_json;
    return b64 ? Buffer.from(b64, 'base64') : null;
  } finally {
    clearTimeout(timer);
  }
};

const inFlight = new Map<string, Promise<ItemArt | null>>();

/**
 * Art for a catalog object: cached row, else generate once (concurrent callers share the same
 * request), else null. Pure read when the art exists; never throws.
 */
export async function ensureItemArt(itemId: string, gen: ImageGen = defaultImageGen): Promise<ItemArt | null> {
  const o = townObjectById(itemId);
  if (!o || hasHandMadeArt(o.sprite) || o.sprite === 'gift') return null;   // the gift is built in 3D (with the player's name on it); nothing to generate
  const cached = gameQueries.getItemArt(itemId);
  if (cached) return { bytes: Buffer.from(cached.bytes), mime: cached.mime }; // sqlite hands back a raw Uint8Array in some runtimes
  if (gen === defaultImageGen && !process.env.OPENAI_API_KEY) return null;

  const pending = inFlight.get(itemId);
  if (pending) return pending;
  const job = (async (): Promise<ItemArt | null> => {
    try {
      const bytes = await gen(itemArtPrompt(o));
      if (!bytes || bytes.length === 0) return null;
      gameQueries.putItemArt(itemId, bytes, ITEM_ART_MIME, itemArtPrompt(o), ITEM_ART_MODEL);
      console.log(`[game/art] generated ${itemId} (${bytes.length} bytes)`);
      return { bytes, mime: ITEM_ART_MIME };
    } catch (e) {
      console.warn(`[game/art] ${itemId}: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    } finally {
      inFlight.delete(itemId);
    }
  })();
  inFlight.set(itemId, job);
  return job;
}

/** Drop the stored art so the next request regenerates it (admin / dev tool). */
export function forgetItemArt(itemId: string): void {
  gameQueries.deleteItemArt(itemId);
}
