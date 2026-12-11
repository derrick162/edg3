/**
 * Zone3 game (/play): the pure rules. No I/O, so every number the player sees can be tested.
 */
import { ITEMS, itemById, focusById, type Item } from './items';
import type { Character, Gender, Prefs } from './catalog';

// ── randomness ────────────────────────────────────────────────────────────────────────────────
/** Stable 32-bit hash of a string (FNV-1a). */
export function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
/** Small seeded generator (mulberry32): same seed, same sequence. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── matching ─────────────────────────────────────────────────────────────────────────────────
/** Your first few right swipes always connect, so a new player has people to talk to. */
export const GUARANTEED_MATCHES = 3;

/** Does this character swipe back? Fixed per player and character, so re-swiping cannot reroll it. */
export function swipesBack(userId: number, ch: Pick<Character, 'id' | 'pickiness'>, rightSwipesSoFar: number): boolean {
  if (rightSwipesSoFar < GUARANTEED_MATCHES) return true;
  return hash(`${userId}|${ch.id}`) % 100 >= ch.pickiness;
}

// ── trust ────────────────────────────────────────────────────────────────────────────────────
export const TRUST_MAX = 100;
export interface Tier { id: string; name: string; min: number }
export const TIERS: readonly Tier[] = [
  { id: 'new', name: 'Just met', min: 0 },
  { id: 'friendly', name: 'Friendly', min: 20 },
  { id: 'close', name: 'Close', min: 45 },
  { id: 'devoted', name: 'Devoted', min: 75 },
];
export function tierFor(trust: number): Tier {
  let t = TIERS[0];
  for (const x of TIERS) if (trust >= x.min) t = x;
  return t;
}
export function clampTrust(n: number): number { return Math.max(0, Math.min(TRUST_MAX, Math.round(n))); }

/** Photos open once they trust you a little. */
export const PHOTO_TRUST = 20;
/** Generated photos a player can receive per day, across all chats (each one is an image generation). */
export const PHOTOS_PER_DAY = 8;

/** Chatting builds trust: +1 for a real message (3 words or more), up to this many points per character per day. */
export const CHAT_TRUST_PER_DAY = 6;
export function chatTrustGain(text: string, alreadyToday: number): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  if (words < 3 || alreadyToday >= CHAT_TRUST_PER_DAY) return 0;
  return 1;
}

export type GiftMatch = 'favorite' | 'like' | 'neutral' | 'dislike';
export const GIFT_TRUST: Record<GiftMatch, number> = { favorite: 12, like: 6, neutral: 2, dislike: -3 };
/** Gifts after this many in a day still arrive, but stop moving trust (no buying love in one sitting). */
export const GIFTS_COUNTED_PER_DAY = 3;

export function giftMatch(prefs: Prefs, itemId: string): GiftMatch {
  if (prefs.favorite === itemId) return 'favorite';
  if (prefs.likes.includes(itemId)) return 'like';
  if (prefs.dislikes.includes(itemId)) return 'dislike';
  return 'neutral';
}
export function giftTrustGain(match: GiftMatch, giftsToday: number): number {
  return giftsToday >= GIFTS_COUNTED_PER_DAY ? 0 : GIFT_TRUST[match];
}

/** How the character reacts to a gift, in their own words (no model call, so it is instant). */
export function giftReaction(item: Item, match: GiftMatch, seed: number): string {
  const r = rng(seed);
  const pick = (xs: string[]) => xs[Math.floor(r() * xs.length)];
  const n = item.name.toLowerCase();
  switch (match) {
    case 'favorite': return pick([
      `Wait. ${item.name}? How did you know?? This is my favorite thing in the whole settlement.`,
      `Okay you were listening. ${item.name} is my absolute favorite. I might actually cry a little.`,
      `${item.name}! Nobody ever remembers that. You did. Thank you, really.`,
    ]);
    case 'like': return pick([
      `Ooh, ${n}! I love this. Thank you.`,
      `You brought me ${n}? That is so sweet. This is going to make my day.`,
      `${item.name}, nice pick. You are getting to know me.`,
    ]);
    case 'dislike': return pick([
      `Oh... ${n}. That is really kind of you. It is just not really my thing, honestly.`,
      `Ha, ${n}. I appreciate it, I do. Maybe next time ask me what I like?`,
    ]);
    default: return pick([
      `Thanks for the ${n}! That is thoughtful.`,
      `${item.name}? Cute. Thank you.`,
      `Aw, you got me ${n}. Thank you, I will put it to use.`,
    ]);
  }
}

// ── learning preferences from chat ───────────────────────────────────────────────────────────
/** Which of the character's own preferences their reply just mentioned (so the player's notes fill in). */
export function mentionedPrefs(reply: string, prefs: Prefs): string[] {
  const text = ` ${reply.toLowerCase().replace(/[^a-z0-9\s]/g, ' ')} `;
  const all = [prefs.favorite, ...prefs.likes, ...prefs.dislikes];
  const out: string[] = [];
  for (const id of all) {
    const item = itemById(id);
    if (!item) continue;
    if (item.words.some((w) => text.includes(` ${w} `) || text.includes(` ${w}s `))) out.push(id);
  }
  return [...new Set(out)];
}

// ── missions (expeditions) ───────────────────────────────────────────────────────────────────
/** The planned rhythm is one mission every few hours; while testing, missions come back at once (Derrick, 2026-12-11). */
export const PLANNED_MISSION_HOURS = 4;
export const MAX_COMPANIONS = 3;
/** Trust each companion gains for coming along. */
export const COMPANION_TRUST = 3;

/** How long a mission takes. 0 (the default) = back at once. Set Z3_MISSION_SECONDS (e.g. 14400) to make players wait. */
export function missionMs(): number {
  const s = Number(process.env.Z3_MISSION_SECONDS);
  return Number.isFinite(s) && s > 0 ? s * 1000 : 0;
}

export interface LootLine { itemId: string; qty: number; foundBy?: string }

/**
 * What a mission brings back. Seeded by the mission id, so claiming twice (or reloading) never changes it.
 * The focus brings 4 to 6 finds from its categories (uncommon ones a third as often as common), 1 to 2 random
 * finds from anywhere, a 12% chance of something rare; each companion adds finds of their own, more the more they
 * trust you, and a trusted one (45+) may turn up something rare.
 */
export function rollLoot(missionId: number, focusId: string, companions: Array<{ id: string; name: string; trust: number }>): LootLine[] {
  const r = rng(hash(`exp|${missionId}|${focusId}`));
  const focus = focusById(focusId);
  const out = new Map<string, LootLine>();
  const put = (itemId: string, foundBy?: string) => {
    const key = `${itemId}|${foundBy ?? ''}`;
    const cur = out.get(key);
    if (cur) cur.qty += 1; else out.set(key, { itemId, qty: 1, foundBy });
  };
  const weighted = (pool: readonly Item[]): Item => {
    const w = pool.map((x) => (x.rarity === 'common' ? 3 : 1));
    let t = r() * w.reduce((a, b) => a + b, 0);
    for (let k = 0; k < pool.length; k++) { t -= w[k]; if (t <= 0) return pool[k]; }
    return pool[pool.length - 1];
  };
  const focusPool = ITEMS.filter((x) => focus?.categories.includes(x.category) && x.rarity !== 'rare');
  const anyPool = ITEMS.filter((x) => x.rarity !== 'rare');
  const rarePool = ITEMS.filter((x) => x.rarity === 'rare');
  const focusRare = rarePool.filter((x) => focus?.categories.includes(x.category));

  const focusFinds = 4 + Math.floor(r() * 3);
  for (let k = 0; k < focusFinds && focusPool.length; k++) put(weighted(focusPool).id);
  const extra = 1 + Math.floor(r() * 2);
  for (let k = 0; k < extra; k++) put(weighted(anyPool).id);
  if (r() < 0.12) {
    const pool = focusRare.length && r() < 0.7 ? focusRare : rarePool;
    put(pool[Math.floor(r() * pool.length)].id);
  }

  for (const comp of companions) {
    const finds = 1 + Math.floor((comp.trust / TRUST_MAX) * 3 + r());
    for (let k = 0; k < finds; k++) put(weighted(r() < 0.6 && focusPool.length ? focusPool : anyPool).id, comp.name);
    if (comp.trust >= 45 && r() < 0.25) put(rarePool[Math.floor(r() * rarePool.length)].id, comp.name);
  }
  return [...out.values()];
}

// ── character creator ────────────────────────────────────────────────────────────────────────
export const MIN_AGE = 18;
export const MAX_AGE = 99;

/** Words that point at a minor or at a real person's likeness. Any match and the character is refused. */
const MINOR_WORDS = /\b(child|children|kid|kids|minor|minors|underage|under[- ]age|teen|teens|teenage|teenager|preteen|tween|schoolgirl|schoolboy|school girl|school boy|loli|lolita|shota|little girl|little boy|young[- ]looking|childlike|child[- ]like|baby[- ]faced|middle school|high school(er)?|jailbait|1[0-7] ?(yo|y\/o|years? old))\b/i;
const LIKENESS_WORDS = /\b(celebrity|celeb|famous|look[- ]?alike|lookalike|looks like|resembl\w*|doppelg\w*|actor|actress|influencer|pop star|singer|footballer|athlete|politician|my ex|my girlfriend|my boyfriend|my wife|my husband|my coworker|my classmate|real person|real people)\b/i;

export interface CreatorInput { name: string; age: number; gender: Gender; looks: string; personality: string }
export type CreatorCheck = { ok: true; value: CreatorInput } | { ok: false; error: string };

export function checkCreator(raw: { name?: unknown; age?: unknown; gender?: unknown; looks?: unknown; personality?: unknown }): CreatorCheck {
  const name = typeof raw.name === 'string' ? raw.name.trim().replace(/\s+/g, ' ') : '';
  const age = typeof raw.age === 'number' ? raw.age : Number(raw.age);
  const gender = raw.gender;
  const looks = typeof raw.looks === 'string' ? raw.looks.trim() : '';
  const personality = typeof raw.personality === 'string' ? raw.personality.trim() : '';
  if (!name || name.length > 24) return { ok: false, error: 'Give them a name, up to 24 letters.' };
  if (!Number.isInteger(age) || age < MIN_AGE || age > MAX_AGE) return { ok: false, error: `Characters must be adults: an age from ${MIN_AGE} to ${MAX_AGE}.` };
  if (gender !== 'woman' && gender !== 'man' && gender !== 'nonbinary') return { ok: false, error: 'Pick a gender.' };
  if (looks.length < 10 || looks.length > 400) return { ok: false, error: 'Describe how they look in 10 to 400 characters.' };
  if (personality.length > 300) return { ok: false, error: 'Keep the personality under 300 characters.' };
  const all = `${name} ${looks} ${personality}`;
  if (MINOR_WORDS.test(all)) return { ok: false, error: 'Every character in Zone3 is an adult. Describe them as a grown-up.' };
  if (LIKENESS_WORDS.test(all)) return { ok: false, error: 'Characters have to be original. Describe a look, not a real or famous person.' };
  return { ok: true, value: { name, age, gender, looks, personality: personality || 'warm, curious and easy to talk to' } };
}

/** Hidden preferences for a created character: one favorite, two likes, one dislike, all different. */
export function randomPrefs(seed: number): Prefs {
  const r = rng(seed);
  const pool = ITEMS.map((x) => x.id);
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return { favorite: pool[0], likes: [pool[1], pool[2]], dislikes: [pool[3]] };
}

/** The UTC day a counter belongs to. */
export function dayKey(now: Date): string { return now.toISOString().slice(0, 10); }
