/**
 * Edg3 Game — photo → town item: metadata stripping, PNG verification, idempotent submissions, the
 * background job's ready / failed / retry paths, and the world-state placement. Generator mocked.
 */
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH;
const ORIGINAL_KEY = process.env.DATA_ENCRYPTION_KEY;
process.env.DB_PATH = ':memory:';
process.env.DATA_ENCRYPTION_KEY = 'b'.repeat(64);
delete process.env.OPENAI_API_KEY;

const { getDb, gameQueries, USER_SCOPED_DELETE_ORDER, deleteUserData } = await import('../db');
const { stripImageMetadata, inspectPng, isUsableCutout, encodePngRgba } = await import('./imageTools');
const { startPhotoItem, processPhotoItem, retryPhotoItem } = await import('./photoItems');
const { buildWorldState } = await import('./engine');
const { PHOTO_ITEM_ID_BASE, questById, buildEditPrompt } = await import('./quests');
const { isEncryptedBytes } = await import('../crypto');

afterAll(() => { process.env.DB_PATH = ORIGINAL_DB_PATH; if (ORIGINAL_KEY) process.env.DATA_ENCRYPTION_KEY = ORIGINAL_KEY; else delete process.env.DATA_ENCRYPTION_KEY; });

const makeUser = (id: number) => getDb().prepare("INSERT OR IGNORE INTO users (id, email, password_hash, name) VALUES (?, ?, 'x', 'T')").run(id, `p${id}@example.com`);
beforeEach(() => { for (const t of ['game_goal_log', 'game_photo_items', 'game_captures', 'game_players']) getDb().prepare(`DELETE FROM ${t}`).run(); makeUser(1); makeUser(2); gameQueries.upsertPlayer(1, 'a01', '09:00'); });

/** A fake JPEG: SOI, APP0, APP1 (EXIF), COM, DQT, SOS + data. */
function fakeJpeg(): Buffer {
  const seg = (marker: number, payload: Buffer) => Buffer.concat([Buffer.from([0xff, marker]), Buffer.from([(payload.length + 2) >> 8, (payload.length + 2) & 0xff]), payload]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe0, Buffer.from('JFIF\0')), seg(0xe1, Buffer.from('Exif\0\0GPS-HERE')), seg(0xfe, Buffer.from('a comment')), seg(0xdb, Buffer.alloc(4, 1)), Buffer.from([0xff, 0xda, 0, 4, 1, 2]), Buffer.alloc(20, 9), Buffer.from([0xff, 0xd9])]);
}
function cutoutPng(w = 64, h = 64, subject = true, transparentBg = true): Buffer {
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, inside = subject && x > 16 && x < 48 && y > 16 && y < 48;
    px[i] = 200; px[i + 1] = 80; px[i + 2] = 40; px[i + 3] = inside ? 255 : transparentBg ? 0 : 255;
  }
  return encodePngRgba(w, h, px, [['Comment', 'made by test']]);
}

describe('image tools', () => {
  it('strips EXIF / comments from a JPEG and text chunks from a PNG, keeping the picture data', () => {
    const j = stripImageMetadata(fakeJpeg());
    expect(j.includes(Buffer.from('GPS-HERE'))).toBe(false); expect(j.includes(Buffer.from('a comment'))).toBe(false);
    expect(j.includes(Buffer.from('JFIF'))).toBe(true); expect(j.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8])); expect(j.subarray(-2)).toEqual(Buffer.from([0xff, 0xd9]));
    const p = stripImageMetadata(cutoutPng());
    expect(p.includes(Buffer.from('made by test'))).toBe(false);
    expect(inspectPng(p).opaqueFraction).toBeGreaterThan(0.2);
  });
  it('inspectPng measures transparency and the subject; isUsableCutout rejects opaque or empty images', () => {
    const good = inspectPng(cutoutPng()); expect(good.width).toBe(64); expect(good.transparentFraction).toBeGreaterThan(0.7); expect(good.subjectBox).toMatchObject({ x0: 17 / 64 }); expect(isUsableCutout(good)).toEqual({ ok: true });
    expect(isUsableCutout(inspectPng(cutoutPng(64, 64, true, false)))).toMatchObject({ ok: false, reason: 'no transparent background' });
    expect(isUsableCutout(inspectPng(cutoutPng(64, 64, false, true)))).toMatchObject({ ok: false, reason: 'no visible subject' });
    expect(() => inspectPng(Buffer.from('nope'))).toThrow();
  });
  it('the edit prompt carries the quest subject, view and the house style', () => {
    const p = buildEditPrompt(questById('pq_snapshot')!);
    expect(p).toMatch(/main subject/); expect(p).toMatch(/as photographed/); expect(p).toMatch(/transparent background/i); expect(p).toMatch(/people, hands and text/);
    expect(buildEditPrompt(questById('pq_meal')!)).toMatch(/directly overhead/);
  });
});

describe('photo → town item', () => {
  const photo = () => gameQueries.addCapture(1, 'photo', 'image/jpeg', fakeJpeg(), null, 'lunch');
  it('is idempotent on the capture: one row, one generation, and the result stands in the town', async () => {
    const edit = vi.fn(async (_photo: Buffer, _mime: string, _prompt: string) => cutoutPng());
    const cid = photo();
    const a = startPhotoItem(1, cid, 'pq_snapshot', edit); const b = startPhotoItem(1, cid, 'pq_snapshot', edit);
    if ('error' in a || 'error' in b) throw new Error('unexpected');
    expect(a.created).toBe(true); expect(b.created).toBe(false); expect(b.item.id).toBe(a.item.id);
    await processPhotoItem(a.item.id, edit); // the fire-and-forget run has already claimed it; this call is a no-op or the same job
    await new Promise(r => setTimeout(r, 20));
    expect(edit).toHaveBeenCalledTimes(1);
    expect(edit.mock.calls[0][1]).toBe('image/jpeg');
    expect((edit.mock.calls[0][0] as Buffer).includes(Buffer.from('GPS-HERE'))).toBe(false); // metadata stripped before the model sees it
    const row = gameQueries.getPhotoItem(1, a.item.id)!;
    expect(row.status).toBe('ready'); expect(row.width).toBe(64);
    const raw = getDb().prepare('SELECT asset FROM game_photo_items WHERE id = ?').get(a.item.id) as { asset: Buffer };
    expect(isEncryptedBytes(Buffer.from(raw.asset))).toBe(true);
    expect(gameQueries.getPhotoItemAsset(1, a.item.id)!.bytes.equals(cutoutPng())).toBe(true);
    expect(gameQueries.getPhotoItemAsset(2, a.item.id)).toBeUndefined();
    const ws = buildWorldState(1);
    expect(ws.photoItems).toHaveLength(1);
    expect(ws.photoItems[0]).toMatchObject({ id: PHOTO_ITEM_ID_BASE + a.item.id, questId: 'pq_snapshot', x: 22, y: 8, mode: 'upright', stand: 'easel', assetUrl: `/api/game/quests/items/${a.item.id}/asset` });
  });
  it('an unusable result fails with a reason, keeps no asset, and Try again can succeed', async () => {
    const cid = photo();
    let calls = 0;
    const edit = vi.fn(async () => (++calls === 1 ? cutoutPng(64, 64, true, false) : cutoutPng()));
    const r = startPhotoItem(1, cid, 'pq_meal', edit); if ('error' in r) throw new Error(r.error);
    await new Promise(res => setTimeout(res, 30));
    let row = gameQueries.getPhotoItem(1, r.item.id)!;
    expect(row.status).toBe('failed'); expect(row.error).toMatch(/no transparent background/);
    expect(buildWorldState(1).photoItems).toHaveLength(0);
    retryPhotoItem(1, r.item.id, edit);
    await new Promise(res => setTimeout(res, 30));
    row = gameQueries.getPhotoItem(1, r.item.id)!;
    expect(row.status).toBe('ready');
    expect(buildWorldState(1).photoItems[0]).toMatchObject({ questId: 'pq_meal', mode: 'flat', stand: 'table', x: 20, y: 9 });
  });
  it('rejects unknown quests, other people\'s captures and videos; without a key the default generator fails cleanly', async () => {
    const cid = photo();
    expect(startPhotoItem(1, cid, 'pq_nope')).toMatchObject({ error: 'Unknown quest' });
    expect(startPhotoItem(2, cid, 'pq_snapshot')).toMatchObject({ error: 'Capture not found' });
    const vid = gameQueries.addCapture(1, 'video', 'video/webm', Buffer.alloc(10, 1), 1000, null);
    expect(startPhotoItem(1, vid, 'pq_snapshot')).toMatchObject({ error: expect.stringMatching(/Only photos/) });
    const r = startPhotoItem(1, cid, 'pq_snapshot'); if ('error' in r) throw new Error(r.error);
    await new Promise(res => setTimeout(res, 30));
    expect(gameQueries.getPhotoItem(1, r.item.id)!).toMatchObject({ status: 'failed', error: expect.stringMatching(/not set up/) });
  });
  it('is part of account deletion', () => {
    expect(USER_SCOPED_DELETE_ORDER.indexOf('game_photo_items')).toBeLessThan(USER_SCOPED_DELETE_ORDER.indexOf('game_captures'));
    const cid = photo(); startPhotoItem(1, cid, 'pq_snapshot', vi.fn(async () => cutoutPng()));
    expect(() => deleteUserData(1)).not.toThrow();
    expect(gameQueries.listPhotoItems(1)).toHaveLength(0);
  });
});
