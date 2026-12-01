/**
 * Edg3 Game — photo → town item. A confirmed capture + a quest becomes ONE submission row (idempotent on
 * the capture), processed in the background: strip metadata → image edit (OpenAI Images, the photo as
 * the reference) → verify the PNG really is a transparent cutout with a subject → store it encrypted →
 * status 'ready', at which point the town shows it on the quest's stand. Failures keep the row
 * ('failed' + reason) so the player can Try again. Credentials stay server-side (OPENAI_API_KEY).
 */
import { gameQueries, type GamePhotoItem } from '../db';
import { questById, buildEditPrompt, type PhotoQuest } from './quests';
import { stripImageMetadata, inspectPng, isUsableCutout } from './imageTools';

export const PHOTO_ITEM_MODEL = 'gpt-image-1';
const EDIT_URL = 'https://api.openai.com/v1/images/edits';
const TIMEOUT_MS = 120_000;

/** Generator seam: (photo bytes, mime, prompt) → PNG bytes or null. Tests inject their own. */
export type ImageEdit = (photo: Buffer, mime: string, prompt: string) => Promise<Buffer | null>;

export const defaultImageEdit: ImageEdit = async (photo, mime, prompt) => {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  const fd = new FormData();
  fd.append('model', PHOTO_ITEM_MODEL);
  fd.append('image', new Blob([new Uint8Array(photo)], { type: mime }), mime === 'image/png' ? 'photo.png' : 'photo.jpg');
  fd.append('prompt', prompt);
  fd.append('n', '1'); fd.append('size', '1024x1024'); fd.append('quality', 'medium');
  fd.append('background', 'transparent'); fd.append('output_format', 'png');
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(EDIT_URL, { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: fd, signal: ctrl.signal });
    if (!res.ok) { console.warn(`[game/photo] images edit ${res.status}: ${(await res.text()).slice(0, 200)}`); return null; }
    const json = (await res.json()) as { data?: Array<{ b64_json?: string }> };
    const b64 = json.data?.[0]?.b64_json;
    return b64 ? Buffer.from(b64, 'base64') : null;
  } finally { clearTimeout(timer); }
};

export function generationAvailable(): boolean { return !!process.env.OPENAI_API_KEY; }

const running = new Set<number>();

/**
 * Start (or return) the submission for a capture + quest. Idempotent: a second tap, a refresh or a
 * reconnect with the same capture returns the same row and never starts a second generation.
 */
export function startPhotoItem(userId: number, captureId: number, questId: string, edit: ImageEdit = defaultImageEdit): { item: GamePhotoItem; created: boolean } | { error: string } {
  const quest = questById(questId);
  if (!quest) return { error: 'Unknown quest' };
  const capture = gameQueries.getCapture(userId, captureId);
  if (!capture) return { error: 'Capture not found' };
  if (capture.kind !== 'photo') return { error: 'Only photos can become town items (for now)' };
  const existing = gameQueries.getPhotoItemByCapture(userId, captureId);
  if (existing) {
    if (existing.status === 'pending' && !running.has(existing.id)) void processPhotoItem(existing.id, edit); // e.g. after a restart
    return { item: existing, created: false };
  }
  const id = gameQueries.addPhotoItem(userId, quest.id, captureId, quest.placement.tile.x, quest.placement.tile.y);
  gameQueries.recordEvent(userId, 'photo_item_started', { quest: quest.id });
  void processPhotoItem(id, edit);
  return { item: gameQueries.getPhotoItem(userId, id)!, created: true };
}

/** Re-run a failed submission (same capture, same quest). */
export function retryPhotoItem(userId: number, id: number, edit: ImageEdit = defaultImageEdit): GamePhotoItem | null {
  const item = gameQueries.getPhotoItem(userId, id);
  if (!item) return null;
  if (item.status === 'failed') { gameQueries.setPhotoItemStatus(id, 'pending', null); void processPhotoItem(id, edit); }
  return gameQueries.getPhotoItem(userId, id)!;
}

/** The background job. Never throws; ends in 'ready' or 'failed'. */
export async function processPhotoItem(id: number, edit: ImageEdit = defaultImageEdit): Promise<void> {
  if (running.has(id)) return;
  running.add(id);
  try {
    const row = gameQueries.getPhotoItemAny(id);
    if (!row || row.status !== 'pending') return;
    const quest = questById(row.quest_id) as PhotoQuest;
    const capture = gameQueries.getCapture(row.user_id, row.capture_id);
    if (!capture) { gameQueries.setPhotoItemStatus(id, 'failed', 'The photo is gone'); return; }
    if (edit === defaultImageEdit && !generationAvailable()) { gameQueries.setPhotoItemStatus(id, 'failed', 'Image generation is not set up on this server yet'); return; }
    const clean = stripImageMetadata(capture.bytes);
    const png = await edit(clean, capture.mime, buildEditPrompt(quest));
    if (!png || png.length === 0) { gameQueries.setPhotoItemStatus(id, 'failed', 'The image model returned nothing'); return; }
    let report; try { report = inspectPng(png); } catch (e) { gameQueries.setPhotoItemStatus(id, 'failed', `Bad image: ${e instanceof Error ? e.message : String(e)}`); return; }
    const usable = isUsableCutout(report);
    if (!usable.ok) { gameQueries.setPhotoItemStatus(id, 'failed', `Not a usable cutout: ${usable.reason}`); return; }
    gameQueries.setPhotoItemAsset(id, png, 'image/png', report.width, report.height);
    gameQueries.recordEvent(row.user_id, 'photo_item_ready', { quest: row.quest_id });
    console.log(`[game/photo] item ${id} ready (${png.length} bytes, subject ${Math.round(report.opaqueFraction * 100)}%)`);
  } catch (e) {
    gameQueries.setPhotoItemStatus(id, 'failed', e instanceof Error ? e.message.slice(0, 200) : 'Unknown error');
  } finally {
    running.delete(id);
  }
}

/** Pending rows nobody is processing (server restarted mid-job): kick them again. */
export function resumeStalePhotoItems(userId: number, edit: ImageEdit = defaultImageEdit): void {
  for (const it of gameQueries.listPhotoItems(userId)) if (it.status === 'pending' && !running.has(it.id)) void processPhotoItem(it.id, edit);
}
