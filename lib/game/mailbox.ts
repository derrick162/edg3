/**
 * Zone3 → Milestones → "A friend leaves something at your door": the pure rules, shared by the server
 * (lib/game/door.ts), the town renderers and the tests. No DB, no Three.js, client-safe.
 *
 * The flow: the player invites a friend by first name and gets a share link; the friend opens it, is
 * greeted by name by the companion (a video Derrick made, or the companion's portrait + its voice), agrees,
 * types their number and gets one short call; the companion asks one question about the player; the answer
 * becomes a letter in the mailbox by the player's front door, read aloud in the companion's voice.
 */

/**
 * Where the mailbox stands: on the front lawn, left of the garden (2,6) and the door (4,5), beside the path to the
 * plaza. Not nearer the door: the gratitude tree's crown (tile (6,8), 4.8 wide) hides everything north of it and
 * right of x = 4 from the follow camera.
 */
export const MAILBOX_TILE = { x: 2, y: 8 };
/** Synthetic town-item id for the 2D renderer's mailbox (far above any game_world_items or photo-item id). */
export const MAILBOX_ITEM_ID = 2_000_000;
/** ⚡ when the player opens a letter for the first time (logged once per letter under door:letter:<id>). */
export const LETTER_ENERGY = 5;
export const LETTER_GOAL_PREFIX = 'door:letter:';
/** A share link works for this long. */
export const INVITE_DAYS = 7;
/** Open links at once per player, and how many times the companion will ring one link before it is spent. */
export const MAX_OPEN_INVITES = 3;
export const MAX_CALL_ATTEMPTS = 3;
/** Safety ceiling for the friend's call: about three minutes. The script itself wraps up in about two. */
export const DOOR_CALL_MAX_SECONDS = 210;
/** The one question the companion asks the friend. */
export const DOOR_QUESTION = (player: string) => `What is a small thing about ${player} you have always appreciated?`;
/** The friend has to have said at least this much for a letter to be written. */
export const MIN_FRIEND_CHARS = 40;

export type InviteStatus = 'open' | 'calling' | 'done' | 'revoked';
/** What a link is right now, for the friend's page and the player's list. */
export type InviteState = 'open' | 'calling' | 'done' | 'expired' | 'revoked' | 'spent';

export function inviteState(inv: { status: InviteStatus; expires_at: string; attempts: number }, now: Date = new Date()): InviteState {
  if (inv.status === 'done' || inv.status === 'revoked' || inv.status === 'calling') return inv.status;
  if (new Date(inv.expires_at).getTime() <= now.getTime()) return 'expired';
  if (inv.attempts >= MAX_CALL_ATTEMPTS) return 'spent';
  return 'open';
}

/** Can another link be made? Only `open` and `calling` links count against the cap. */
export function canCreateInvite(existing: Array<{ status: InviteStatus; expires_at: string; attempts: number }>, now: Date = new Date()): { ok: true } | { ok: false; error: string } {
  const live = existing.filter(i => { const s = inviteState(i, now); return s === 'open' || s === 'calling'; }).length;
  if (live >= MAX_OPEN_INVITES) return { ok: false, error: `You can have ${MAX_OPEN_INVITES} open invites at a time. Wait for one to finish, or remove one.` };
  return { ok: true };
}

export function expiryFrom(now: Date = new Date()): string { return new Date(now.getTime() + INVITE_DAYS * 86_400_000).toISOString(); }

/** A friend's first name as typed: letters, spaces, hyphens and apostrophes, 1 to 30 characters, first letter capitalised. */
export function cleanFriendName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const t = raw.trim().replace(/\s+/g, ' ');
  if (!t || t.length > 30 || !/^[\p{L}][\p{L}' -]*$/u.test(t)) return null;
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** A same-origin video path (a file Derrick drops under public/game/door, or any path on this site); anything else is refused. */
export function cleanVideoUrl(raw: unknown): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return null;
  if (typeof raw !== 'string') return undefined;
  const t = raw.trim();
  return /^\/[A-Za-z0-9_\-./%]+\.(mp4|webm|mov)$/i.test(t) && !t.startsWith('//') ? t : undefined;
}

/**
 * A phone number as a friend would type it → E.164, or null. Digits only after stripping spaces, dots, dashes and
 * brackets; a leading + is kept; 10 bare digits are read as North American (+1); 11 digits starting with 1 too.
 */
export function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let t = raw.trim().replace(/[\s().-]/g, '');
  if (t.startsWith('00')) t = '+' + t.slice(2);
  if (!t.startsWith('+')) {
    if (/^\d{10}$/.test(t)) t = '+1' + t;
    else if (/^1\d{10}$/.test(t)) t = '+' + t;
    else if (/^\d{11,15}$/.test(t)) t = '+' + t;
    else return null;
  }
  return /^\+[1-9]\d{7,14}$/.test(t) ? t : null;
}

/** The companion's greeting on the friend's page (also the text of the voice clip). */
export function greetingText(friend: string, companion: string, player: string): string {
  return `Hi ${friend}, I'm ${companion}, ${player}'s companion. ${player} talks about you. I'd love to surprise ${player} with a letter from you. Can I call you for two minutes?`;
}

/** The companion's first line when the friend picks up. */
export function buildDoorOpener(friend: string, companion: string, player: string): string {
  return `Hi ${friend}, it's ${companion}, ${player}'s companion. Thanks for picking up. I'm putting together a small surprise for ${player}: a letter from you, in your own words. It only takes a couple of minutes. ${DOOR_QUESTION(player)}`;
}

/** The system prompt for the friend's call. Pure; tested. */
export function buildDoorCallPrompt(opts: { friend: string; companion: string; player: string; persona?: string }): string {
  const { friend, companion, player, persona } = opts;
  const q = DOOR_QUESTION(player);
  return `You are ${companion}, a warm character who lives in ${player}'s small town in a browser game called Zone3. You are on the phone with ${friend}, a friend of ${player}'s. ${player} shared a link with ${friend}, and ${friend} agreed to this call so you can collect a short surprise letter for ${player}, in ${friend}'s own words. Always call them ${friend}. You are ${companion}; never call yourself Edge, Edg3, an AI or an assistant. If asked, you can say you are ${player}'s companion from a game ${player} plays.${persona ? ` ${persona}` : ''}

OPENER (say this, then stop and listen): "${buildDoorOpener(friend, companion, player)}"

THE SHAPE OF THE CALL (about two minutes; ${friend} does most of the talking):
1. The one question is "${q}". Let ${friend} finish. Pauses are fine.
2. Ask one or two SPECIFIC follow-ups built from a detail they actually said (a moment, a place, a habit of ${player}'s): "When did you first notice that?", "Is there one time that stands out?". Never "say more", "tell me more", "anything else?" or "go on".
3. React in one short, real sentence before your next question. No gushing, no advice, no questions about ${friend}'s own life beyond what they bring up.
4. Never hum or say "mm" or "hmm". If you need a beat, use a short real phrase: "got it", "oh, that's lovely".
5. Never mention games, points, mechanics, or anything ${player} has said to you. You know nothing about ${player}'s private calls and you never pretend to.

CLOSING: once they have answered and one or two follow-ups are done, or at about two minutes, thank ${friend} warmly in your own words, tell them you will carry this to ${player}'s door, say goodbye, and end the call. Don't re-ask and don't summarise their answer back.

If ${friend} would rather not, or it is a bad time: say that's completely fine, thank them, say goodbye and end the call. If a voicemail or a machine answers: say in one line that ${companion}, ${player}'s companion, will try another time, say goodbye and end the call.`;
}

/** The companion's one spoken line when the player opens the mailbox. */
export function letterIntro(friend: string): string { return `${friend} left something at your door.`; }

/** The prompt that turns what the friend said into a letter. Pure; tested. */
export function buildLetterPrompt(said: string, friend: string, player: string): { system: string; user: string } {
  const system = `You turn what a person said on a short phone call into a letter for a friend of theirs, in a game.
The PERSON is ${friend}. The letter is for ${player}. Read only what ${friend} said (the words below), then write a short letter from ${friend} to ${player}, in the first person, in ${friend}'s own words and manner.
Rules: keep their specifics (moments, places, names) and their phrasing where you can. Never add a memory, a compliment or a detail they did not say. Drop filler sounds and stammers, fix spoken grammar lightly, nothing more. 50 to 120 words. Start with "${player}," on its own line. End with a sign-off line and then "${friend}" on its own line. Plain text, no dashes, no quotation marks around the letter, no title.
If ${friend} said nothing about ${player} (declined, a wrong number, only small talk), reply exactly: NONE`;
  return { system, user: `What ${friend} said on the call:\n${said.slice(0, 3000)}` };
}

/** Pure: a model reply → a usable letter, or null (NONE, too short, or clearly not a letter). The signature is enforced. */
export function parseLetterReply(raw: string, friend: string, player: string): string | null {
  let t = raw.trim().replace(/\s*[—–]\s*/g, ', ').replace(/^["'“]+|["'”]+$/g, '').trim();
  if (!t || /^none\b/i.test(t) || t.length < 40 || t.length > 1200) return null;
  if (!new RegExp(`^${escapeRe(player)}[,:]`, 'i').test(t)) t = `${player},\n\n${t}`;
  if (!new RegExp(`${escapeRe(friend)}\\s*$`, 'i').test(t)) t = `${t}\n\n${friend}`;
  return t;
}

/** Without a model: the friend's own sentences, lightly tidied, framed as a letter (still only what they said). */
export function fallbackLetter(said: string, friend: string, player: string): string | null {
  const clean = said.replace(/\s+/g, ' ').replace(/\b(u+h+|u+m+|hmm+|erm)\b[,.]?\s*/gi, '').trim();
  if (clean.length < MIN_FRIEND_CHARS) return null;
  const sentences = clean.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean);
  let body = ''; for (const s of sentences) { if ((body + ' ' + s).length > 700) break; body = body ? `${body} ${s}` : s; }
  if (!body) body = clean.slice(0, 700);
  if (!/[.!?]$/.test(body)) body += '.';
  body = body.charAt(0).toUpperCase() + body.slice(1);
  return `${player},\n\n${body}\n\nFrom ${friend}`;
}

function escapeRe(s: string): string { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/** What the companion says out loud when the mailbox opens: the intro, a beat, then the letter. */
export function letterSpeech(intro: string, body: string): string { return `${intro} Here it is. ${body.replace(/\s*\n+\s*/g, ' ').replace(/ {2,}/g, ' ')}`; }
