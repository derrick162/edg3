/**
 * Edg3 Game — captures: validation rules, encrypted round-trip through the DB, owner scoping, deletion.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH;
const ORIGINAL_KEY = process.env.DATA_ENCRYPTION_KEY;
process.env.DB_PATH = ':memory:';
process.env.DATA_ENCRYPTION_KEY = 'a'.repeat(64); // 32-byte hex key: captures must be encrypted at rest

const { getDb, gameQueries, userQueries, deleteUserData, USER_SCOPED_DELETE_ORDER } = await import('../db');
const { validateCapture, cleanNote, CAPTURE_LIMITS, baseMime } = await import('./captures');
const { isEncryptedBytes } = await import('../crypto');

afterAll(() => { process.env.DB_PATH = ORIGINAL_DB_PATH; if (ORIGINAL_KEY) process.env.DATA_ENCRYPTION_KEY = ORIGINAL_KEY; else delete process.env.DATA_ENCRYPTION_KEY; });

const JPEG = Buffer.concat([Buffer.from('ffd8ffe0', 'hex'), Buffer.alloc(500, 7)]);
const makeUser = (id: number) => getDb().prepare("INSERT OR IGNORE INTO users (id, email, password_hash, name) VALUES (?, ?, 'x', 'T')").run(id, `t${id}@example.com`);

beforeEach(() => { getDb().prepare('DELETE FROM game_captures').run(); makeUser(1); makeUser(2); });

describe('validateCapture', () => {
  it('accepts photos and videos within limits, with codec parameters stripped from the MIME', () => {
    expect(validateCapture('photo', 'image/jpeg', 1000, null)).toEqual({ ok: true, kind: 'photo', mime: 'image/jpeg' });
    expect(validateCapture('video', 'video/webm;codecs=vp9', 5_000_000, 15_000)).toEqual({ ok: true, kind: 'video', mime: 'video/webm' });
    expect(baseMime('Video/MP4; codecs="avc1"')).toBe('video/mp4');
  });
  it('rejects bad kinds, types, sizes and over-long videos', () => {
    expect(validateCapture('audio', 'audio/webm', 10, null).ok).toBe(false);
    expect(validateCapture('photo', 'video/webm', 10, null).ok).toBe(false);
    expect(validateCapture('photo', 'image/jpeg', 0, null).ok).toBe(false);
    expect(validateCapture('photo', 'image/jpeg', CAPTURE_LIMITS.photoMaxBytes + 1, null).ok).toBe(false);
    expect(validateCapture('video', 'video/webm', CAPTURE_LIMITS.videoMaxBytes + 1, 1000).ok).toBe(false);
    expect(validateCapture('video', 'video/webm', 1000, (CAPTURE_LIMITS.videoMaxSeconds + 2) * 1000).ok).toBe(false);
  });
  it('cleanNote trims, collapses whitespace and caps the length', () => {
    expect(cleanNote('  my   lunch \n salad ')).toBe('my lunch salad');
    expect(cleanNote('')).toBeNull(); expect(cleanNote(null)).toBeNull();
    expect(cleanNote('x'.repeat(500))?.length).toBe(CAPTURE_LIMITS.noteMaxChars);
  });
});

describe('game_captures', () => {
  it('stores bytes and note encrypted, reads them back for the owner only, lists newest first without bytes', () => {
    const id = gameQueries.addCapture(1, 'photo', 'image/jpeg', JPEG, null, 'water bottle');
    const raw = getDb().prepare('SELECT bytes, note FROM game_captures WHERE id = ?').get(id) as { bytes: Buffer; note: string };
    expect(isEncryptedBytes(Buffer.from(raw.bytes))).toBe(true);
    expect(raw.note.startsWith('enc:1:')).toBe(true);
    const mine = gameQueries.getCapture(1, id)!;
    expect(Buffer.from(mine.bytes).equals(JPEG)).toBe(true); expect(mine.note).toBe('water bottle'); expect(mine.size).toBe(JPEG.length); expect(mine.status).toBe('saved');
    expect(gameQueries.getCapture(2, id)).toBeUndefined();
    const id2 = gameQueries.addCapture(1, 'video', 'video/webm', Buffer.alloc(64, 1), 4200, null);
    const list = gameQueries.listCaptures(1);
    expect(list.map(c => c.id)).toEqual([id2, id]);
    expect((list[0] as unknown as { bytes?: unknown }).bytes).toBeUndefined();
    expect(list[0].duration_ms).toBe(4200);
    expect(gameQueries.listCaptures(2)).toHaveLength(0);
  });
  it('delete is owner-scoped and account deletion removes captures (table is in the deletion order)', () => {
    const id = gameQueries.addCapture(1, 'photo', 'image/png', JPEG, null, null);
    expect(gameQueries.deleteCapture(2, id)).toBe(false);
    expect(gameQueries.countCaptures(1)).toBe(1);
    expect(USER_SCOPED_DELETE_ORDER).toContain('game_captures');
    expect(() => deleteUserData(1)).not.toThrow();
    expect(gameQueries.countCaptures(1)).toBe(0);
    expect(userQueries.findById(1)).toBeUndefined();
  });
});
