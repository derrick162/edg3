/**
 * Zone3 game (/play): reads and writes. Tables are created in lib/db.ts (z3_*); every user-scoped one is in
 * USER_SCOPED_DELETE_ORDER. Words a player or a character writes are encrypted at rest.
 */
import { getDb } from '../db';
import { encryptField, safeDecryptField, encryptNullable, safeDecryptNullable, encryptBytes, decryptBytes } from '../crypto';
import { catalogById, type Character, type Gender, type Prefs, type ShowMe } from './catalog';
import { clampTrust, dayKey, type LootLine } from './rules';
import type { CreatorInput } from './rules';

const db = () => getDb();

// ── player ───────────────────────────────────────────────────────────────────────────────────
export function ensurePlayer(userId: number): { showMe: ShowMe; mature: boolean } {
  db().prepare('INSERT OR IGNORE INTO z3_players (user_id) VALUES (?)').run(userId);
  const row = db().prepare('SELECT show_me, mature FROM z3_players WHERE user_id = ?').get(userId) as { show_me: string; mature: number };
  const s = row.show_me;
  return { showMe: s === 'women' || s === 'men' ? s : 'everyone', mature: row.mature === 1 };
}
/** Mature chat: opt-in, adults only (the player confirms 18+ when turning it on). */
export function setMature(userId: number, on: boolean): void {
  ensurePlayer(userId);
  db().prepare('UPDATE z3_players SET mature = ? WHERE user_id = ?').run(on ? 1 : 0, userId);
}
export function setShowMe(userId: number, showMe: ShowMe): void {
  ensurePlayer(userId);
  db().prepare('UPDATE z3_players SET show_me = ? WHERE user_id = ?').run(showMe, userId);
}

// ── characters ───────────────────────────────────────────────────────────────────────────────
interface CustomRow { id: number; user_id: number; name: string; age: number; gender: string; looks: string; personality: string; prefs: string }

function fromCustom(r: CustomRow): Character {
  const looks = safeDecryptField(r.looks, 'z3_custom.looks');
  const personality = safeDecryptField(r.personality, 'z3_custom.personality');
  return {
    id: `u:${r.id}`, name: safeDecryptField(r.name, 'z3_custom.name'), age: r.age, gender: r.gender as Gender,
    role: 'Settler', tagline: personality, bio: personality, looks, personality,
    opener: 'Hey, you. I was hoping you would message me.', prefs: JSON.parse(r.prefs) as Prefs,
    pickiness: 0, tags: ['Your creation'], custom: true,
  };
}

/** A catalog character, or a created one that belongs to this player. Anyone else's created character is invisible. */
export function characterFor(userId: number, id: string): Character | undefined {
  if (id.startsWith('c:')) return catalogById(id);
  const m = /^u:(\d+)$/.exec(id);
  if (!m) return undefined;
  const r = db().prepare('SELECT * FROM z3_custom_characters WHERE id = ? AND user_id = ?').get(Number(m[1]), userId) as CustomRow | undefined;
  return r ? fromCustom(r) : undefined;
}

export function createCustom(userId: number, input: CreatorInput, prefs: Prefs): Character {
  const res = db().prepare(
    'INSERT INTO z3_custom_characters (user_id, name, age, gender, looks, personality, prefs) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(userId, encryptField(input.name), input.age, input.gender, encryptField(input.looks), encryptField(input.personality), JSON.stringify(prefs));
  return characterFor(userId, `u:${res.lastInsertRowid}`)!;
}

export function getCustomPortrait(userId: number, id: string): Buffer | null {
  const m = /^u:(\d+)$/.exec(id);
  if (!m) return null;
  const r = db().prepare('SELECT portrait FROM z3_custom_characters WHERE id = ? AND user_id = ?').get(Number(m[1]), userId) as { portrait: Buffer | null } | undefined;
  return r?.portrait ? decryptBytes(Buffer.from(r.portrait)) : null;
}
export function setCustomPortrait(userId: number, id: string, png: Buffer): void {
  const m = /^u:(\d+)$/.exec(id);
  if (!m) return;
  db().prepare('UPDATE z3_custom_characters SET portrait = ? WHERE id = ? AND user_id = ?').run(encryptBytes(png), Number(m[1]), userId);
}
export function getCatalogPortrait(id: string): { bytes: Buffer; mime: string } | null {
  const r = db().prepare('SELECT bytes, mime FROM z3_portraits WHERE character_id = ?').get(id) as { bytes: Uint8Array; mime: string } | undefined;
  return r ? { bytes: Buffer.from(r.bytes), mime: r.mime } : null;
}
export function setCatalogPortrait(id: string, bytes: Buffer, mime: string): void {
  db().prepare('INSERT OR REPLACE INTO z3_portraits (character_id, bytes, mime) VALUES (?, ?, ?)').run(id, bytes, mime);
}

// ── swipes ───────────────────────────────────────────────────────────────────────────────────
export function swipedIds(userId: number): Set<string> {
  const rows = db().prepare('SELECT character_id FROM z3_swipes WHERE user_id = ?').all(userId) as Array<{ character_id: string }>;
  return new Set(rows.map((r) => r.character_id));
}
export function rightSwipeCount(userId: number): number {
  return (db().prepare("SELECT COUNT(*) n FROM z3_swipes WHERE user_id = ? AND dir = 'right'").get(userId) as { n: number }).n;
}
export function recordSwipe(userId: number, characterId: string, dir: 'left' | 'right', matched: boolean): void {
  db().prepare('INSERT OR REPLACE INTO z3_swipes (user_id, character_id, dir, matched) VALUES (?, ?, ?, ?)').run(userId, characterId, dir, matched ? 1 : 0);
}
/** Passed and unanswered swipes come back into the deck; matches stay. */
export function resetDeck(userId: number): void {
  db().prepare('DELETE FROM z3_swipes WHERE user_id = ? AND matched = 0').run(userId);
}

// ── relationships ────────────────────────────────────────────────────────────────────────────
export interface Rel {
  characterId: string; trust: number; discovered: string[]; memory: string[];
  chatDay: string | null; chatTrust: number; giftDay: string | null; giftsToday: number; matchedAt: string;
}
interface RelRow { character_id: string; trust: number; discovered: string; memory: string | null; chat_day: string | null; chat_trust: number; gift_day: string | null; gifts_today: number; matched_at: string }
const toRel = (r: RelRow): Rel => ({
  characterId: r.character_id, trust: r.trust, discovered: JSON.parse(r.discovered) as string[],
  memory: (() => { const m = safeDecryptNullable(r.memory, 'z3_rel.memory'); try { return m ? JSON.parse(m) as string[] : []; } catch { return []; } })(),
  chatDay: r.chat_day, chatTrust: r.chat_trust, giftDay: r.gift_day, giftsToday: r.gifts_today, matchedAt: r.matched_at,
});

export function createRel(userId: number, characterId: string, trust = 0): void {
  db().prepare('INSERT OR IGNORE INTO z3_relationships (user_id, character_id, trust) VALUES (?, ?, ?)').run(userId, characterId, trust);
}
export function getRel(userId: number, characterId: string): Rel | undefined {
  const r = db().prepare('SELECT * FROM z3_relationships WHERE user_id = ? AND character_id = ?').get(userId, characterId) as RelRow | undefined;
  return r ? toRel(r) : undefined;
}
export function listRels(userId: number): Rel[] {
  return (db().prepare('SELECT * FROM z3_relationships WHERE user_id = ? ORDER BY matched_at DESC').all(userId) as RelRow[]).map(toRel);
}
export function addTrust(userId: number, characterId: string, delta: number): number {
  const rel = getRel(userId, characterId);
  if (!rel) return 0;
  const next = clampTrust(rel.trust + delta);
  db().prepare('UPDATE z3_relationships SET trust = ? WHERE user_id = ? AND character_id = ?').run(next, userId, characterId);
  return next;
}
export function addDiscovered(userId: number, characterId: string, itemIds: string[]): string[] {
  const rel = getRel(userId, characterId);
  if (!rel) return [];
  const fresh = itemIds.filter((x) => !rel.discovered.includes(x));
  if (fresh.length) db().prepare('UPDATE z3_relationships SET discovered = ? WHERE user_id = ? AND character_id = ?').run(JSON.stringify([...rel.discovered, ...fresh]), userId, characterId);
  return fresh;
}
export const MEMORY_MAX = 40;
export function addMemory(userId: number, characterId: string, notes: string[]): void {
  const rel = getRel(userId, characterId);
  if (!rel || !notes.length) return;
  const seen = new Set(rel.memory.map((m) => m.toLowerCase()));
  const next = [...rel.memory];
  for (const n of notes) { const t = n.trim().slice(0, 200); if (t && !seen.has(t.toLowerCase())) { next.push(t); seen.add(t.toLowerCase()); } }
  db().prepare('UPDATE z3_relationships SET memory = ? WHERE user_id = ? AND character_id = ?').run(encryptField(JSON.stringify(next.slice(-MEMORY_MAX))), userId, characterId);
}
/** Today's chat-trust counter (resets each UTC day). */
export function bumpChatTrust(userId: number, characterId: string, gained: number, now = new Date()): void {
  const rel = getRel(userId, characterId);
  if (!rel) return;
  const day = dayKey(now);
  const count = (rel.chatDay === day ? rel.chatTrust : 0) + gained;
  db().prepare('UPDATE z3_relationships SET chat_day = ?, chat_trust = ? WHERE user_id = ? AND character_id = ?').run(day, count, userId, characterId);
}
export function chatTrustToday(rel: Rel, now = new Date()): number { return rel.chatDay === dayKey(now) ? rel.chatTrust : 0; }
export function giftsToday(rel: Rel, now = new Date()): number { return rel.giftDay === dayKey(now) ? rel.giftsToday : 0; }
export function bumpGifts(userId: number, characterId: string, now = new Date()): void {
  const rel = getRel(userId, characterId);
  if (!rel) return;
  const day = dayKey(now);
  db().prepare('UPDATE z3_relationships SET gift_day = ?, gifts_today = ? WHERE user_id = ? AND character_id = ?').run(day, giftsToday(rel, now) + 1, userId, characterId);
}

// ── messages ─────────────────────────────────────────────────────────────────────────────────
export interface Msg { id: number; characterId: string; sender: 'me' | 'them'; body: string; photo: null | 'pending' | 'ready' | 'failed'; createdAt: string }
interface MsgRow { id: number; character_id: string; sender: 'me' | 'them'; body: string; photo_status: Msg['photo']; created_at: string }
const toMsg = (r: MsgRow): Msg => ({ id: r.id, characterId: r.character_id, sender: r.sender, body: safeDecryptField(r.body, 'z3_messages.body'), photo: r.photo_status ?? null, createdAt: r.created_at });

export function addMessage(userId: number, characterId: string, sender: 'me' | 'them', body: string, photoPrompt?: string | null): Msg {
  const res = db().prepare(
    'INSERT INTO z3_messages (user_id, character_id, sender, body, photo_prompt, photo_status) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(userId, characterId, sender, encryptField(body), encryptNullable(photoPrompt ?? null), photoPrompt ? 'pending' : null);
  return toMsg(db().prepare('SELECT * FROM z3_messages WHERE id = ?').get(res.lastInsertRowid) as MsgRow);
}
export function listMessages(userId: number, characterId: string, limit = 200): Msg[] {
  const rows = db().prepare('SELECT * FROM z3_messages WHERE user_id = ? AND character_id = ? ORDER BY id DESC LIMIT ?').all(userId, characterId, limit) as MsgRow[];
  return rows.reverse().map(toMsg);
}
export function lastMessages(userId: number): Map<string, Msg> {
  const rows = db().prepare(
    'SELECT m.* FROM z3_messages m JOIN (SELECT character_id, MAX(id) mid FROM z3_messages WHERE user_id = ? GROUP BY character_id) x ON m.id = x.mid',
  ).all(userId) as MsgRow[];
  return new Map(rows.map((r) => [r.character_id, toMsg(r)]));
}
export function photosSentToday(userId: number, now = new Date()): number {
  return (db().prepare("SELECT COUNT(*) n FROM z3_messages WHERE user_id = ? AND photo_status IS NOT NULL AND substr(created_at, 1, 10) = ?").get(userId, dayKey(now)) as { n: number }).n;
}
export function getPhotoJob(userId: number, messageId: number): { characterId: string; prompt: string | null; status: Msg['photo']; photo: Buffer | null } | undefined {
  const r = db().prepare('SELECT character_id, photo_prompt, photo_status, photo FROM z3_messages WHERE id = ? AND user_id = ?').get(messageId, userId) as
    { character_id: string; photo_prompt: string | null; photo_status: Msg['photo']; photo: Uint8Array | null } | undefined;
  if (!r) return undefined;
  return { characterId: r.character_id, prompt: safeDecryptNullable(r.photo_prompt, 'z3_messages.photo_prompt'), status: r.photo_status, photo: r.photo ? decryptBytes(Buffer.from(r.photo)) : null };
}
export function setPhoto(userId: number, messageId: number, png: Buffer | null): void {
  if (png) db().prepare("UPDATE z3_messages SET photo = ?, photo_status = 'ready' WHERE id = ? AND user_id = ?").run(encryptBytes(png), messageId, userId);
  else db().prepare("UPDATE z3_messages SET photo_status = 'failed' WHERE id = ? AND user_id = ?").run(messageId, userId);
}

// ── inventory ────────────────────────────────────────────────────────────────────────────────
export function inventory(userId: number): Record<string, number> {
  const rows = db().prepare('SELECT item_id, qty FROM z3_inventory WHERE user_id = ? AND qty > 0').all(userId) as Array<{ item_id: string; qty: number }>;
  return Object.fromEntries(rows.map((r) => [r.item_id, r.qty]));
}
export function addItems(userId: number, lines: Array<{ itemId: string; qty: number }>): void {
  const st = db().prepare('INSERT INTO z3_inventory (user_id, item_id, qty) VALUES (?, ?, ?) ON CONFLICT(user_id, item_id) DO UPDATE SET qty = qty + excluded.qty');
  db().transaction(() => { for (const l of lines) st.run(userId, l.itemId, l.qty); })();
}
/** Take one of an item; false when the player has none. */
export function takeItem(userId: number, itemId: string): boolean {
  return db().prepare('UPDATE z3_inventory SET qty = qty - 1 WHERE user_id = ? AND item_id = ? AND qty > 0').run(userId, itemId).changes === 1;
}

// ── missions ─────────────────────────────────────────────────────────────────────────────────
export interface Mission { id: number; focus: string; companions: string[]; startedAt: string; endsAt: string; loot: LootLine[] | null; claimedAt: string | null }
interface MissionRow { id: number; focus: string; companions: string; started_at: string; ends_at: string; loot: string | null; claimed_at: string | null }
const toMission = (r: MissionRow): Mission => ({ id: r.id, focus: r.focus, companions: JSON.parse(r.companions), startedAt: r.started_at, endsAt: r.ends_at, loot: r.loot ? JSON.parse(r.loot) : null, claimedAt: r.claimed_at });

export function openMission(userId: number): Mission | undefined {
  const r = db().prepare('SELECT * FROM z3_expeditions WHERE user_id = ? AND claimed_at IS NULL ORDER BY id DESC LIMIT 1').get(userId) as MissionRow | undefined;
  return r ? toMission(r) : undefined;
}
export function recentMissions(userId: number, limit = 5): Mission[] {
  return (db().prepare('SELECT * FROM z3_expeditions WHERE user_id = ? AND claimed_at IS NOT NULL ORDER BY id DESC LIMIT ?').all(userId, limit) as MissionRow[]).map(toMission);
}
export function startMission(userId: number, focus: string, companions: string[], start: Date, end: Date): Mission {
  const res = db().prepare('INSERT INTO z3_expeditions (user_id, focus, companions, started_at, ends_at) VALUES (?, ?, ?, ?, ?)')
    .run(userId, focus, JSON.stringify(companions), start.toISOString(), end.toISOString());
  return toMission(db().prepare('SELECT * FROM z3_expeditions WHERE id = ?').get(res.lastInsertRowid) as MissionRow);
}
/** Marks the mission claimed with its loot. Returns false if it was already claimed (a double tap). */
export function claimMission(userId: number, id: number, loot: LootLine[], now = new Date()): boolean {
  return db().prepare('UPDATE z3_expeditions SET loot = ?, claimed_at = ? WHERE id = ? AND user_id = ? AND claimed_at IS NULL')
    .run(JSON.stringify(loot), now.toISOString(), id, userId).changes === 1;
}
