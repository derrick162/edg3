/**
 * Zone3 → "A friend leaves something at your door", server side (the rules are in ./mailbox.ts).
 *
 * Invites: one random, unguessable token per friend; only its sha256 is indexed, the token itself is kept
 * encrypted so the player can copy the link again. 7-day expiry, 3 open links per player, 3 ring attempts
 * per link, one letter per link.
 *
 * The call reuses the whole outbound stack (`initiateCall` with `promptOverride`, the companion's own voice and
 * turn-taking from gameCallTuning, a game-flagged briefings row so the Vapi webhook finds the call) with
 * `game_calls.trigger = 'door'`, which keeps it out of the player's own call history and routes the transcript
 * here (engine.applyGameCallOutcome dispatches on isDoorCall) instead of the daily-call engine. The friend's
 * phone number goes straight to the one call and is never stored or logged.
 *
 * The letter is written by Haiku from the friend's side of the transcript only (never invented), signed with
 * their name, kept encrypted with the companion's one spoken intro; the voice clip is cached on the row.
 */
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { doorQueries, gameQueries, briefingQueries, userQueries, effectiveTimezone, type GameCall, type GameDoorInvite, type GameLetter, type User } from '../db';
import { initiateCall } from '../vapi';
import { todayInTz } from '../time';
import { avatarById, companionPersona } from './catalog';
import { gameCallTuning, GameCallError } from './calls';
import { playerSideOfTranscript } from './interpret';
import { synthesizeVoice, voiceAvailable } from './reflection';
import { todayFor } from './goals';
import {
  MAILBOX_TILE, LETTER_ENERGY, LETTER_GOAL_PREFIX, DOOR_CALL_MAX_SECONDS, DOOR_QUESTION, MIN_FRIEND_CHARS,
  inviteState, canCreateInvite, expiryFrom, cleanFriendName, cleanVideoUrl, normalizePhone, greetingText,
  buildDoorOpener, buildDoorCallPrompt, letterIntro, buildLetterPrompt, parseLetterReply, fallbackLetter, letterSpeech, type InviteState,
} from './mailbox';

export const DOOR_TRIGGER = 'door';
export function isDoorCall(call: Pick<GameCall, 'trigger' | 'question_id'>): boolean { return call.trigger === DOOR_TRIGGER || call.question_id.startsWith('door:'); }

export function hashToken(token: string): string { return createHash('sha256').update(token).digest('hex'); }
export function newToken(): string { return randomBytes(24).toString('base64url'); }

export function letterMilestoneOpen(userId: number): boolean { return gameQueries.milestonesUnlocked(userId).some(r => r.milestone_id === 'letter'); }

// ── the player's side ─────────────────────────────────────────────────────────────────────────────

export interface InviteView { id: number; friendName: string; state: InviteState; /** present while the link can still be shared */ token: string | null; videoUrl: string | null; attempts: number; expiresAt: string; createdAt: string }
export interface LetterView { id: number; friendName: string; intro: string; body: string; openedAt: string | null; createdAt: string; voiceUrl: string | null }
export interface DoorView { unlocked: boolean; invites: InviteView[]; letters: LetterView[]; unopened: number; mailbox: { visible: boolean; flagUp: boolean; tile: { x: number; y: number } }; maxOpen: number; inviteDays: number }

function inviteView(i: GameDoorInvite, now = new Date()): InviteView {
  const state = inviteState(i, now);
  return { id: i.id, friendName: i.friend_name, state, token: state === 'open' || state === 'calling' ? i.token : null, videoUrl: i.video_url, attempts: i.attempts, expiresAt: i.expires_at, createdAt: i.created_at };
}
function letterView(l: GameLetter): LetterView {
  return { id: l.id, friendName: l.friend_name, intro: l.intro, body: l.body, openedAt: l.opened_at, createdAt: l.created_at, voiceUrl: voiceAvailable() ? `/api/game/door/letters/${l.id}/voice` : null };
}

export function doorView(userId: number, now = new Date()): DoorView {
  const unlocked = letterMilestoneOpen(userId);
  const letters = doorQueries.listLetters(userId).map(letterView);
  const unopened = letters.filter(l => !l.openedAt).length;
  return { unlocked, invites: doorQueries.listInvites(userId).map(i => inviteView(i, now)), letters, unopened, mailbox: { visible: unlocked, flagUp: unopened > 0, tile: MAILBOX_TILE }, maxOpen: 3, inviteDays: 7 };
}

/** The mailbox as the world state needs it (lib/game/engine.buildWorldState). */
export function mailboxState(userId: number): { visible: boolean; flagUp: boolean; tile: { x: number; y: number } } {
  const visible = letterMilestoneOpen(userId);
  return { visible, flagUp: visible && doorQueries.unopenedLetters(userId) > 0, tile: MAILBOX_TILE };
}

export type CreateInviteResult = { ok: true; invite: InviteView } | { ok: false; error: string };

export function createInvite(userId: number, friendNameRaw: unknown, videoUrlRaw?: unknown, now = new Date()): CreateInviteResult {
  if (!letterMilestoneOpen(userId)) return { ok: false, error: 'This opens under Milestones first (day 10, or earlier for ⚡).' };
  const friendName = cleanFriendName(friendNameRaw);
  if (!friendName) return { ok: false, error: 'Type your friend\'s first name (letters only, up to 30).' };
  const video = cleanVideoUrl(videoUrlRaw);
  if (video === undefined && videoUrlRaw !== undefined && videoUrlRaw !== null && videoUrlRaw !== '') return { ok: false, error: 'The video has to be a file on this site, like /game/door/gabby.mp4.' };
  const cap = canCreateInvite(doorQueries.listInvites(userId), now);
  if (!cap.ok) return cap;
  const token = newToken();
  const id = doorQueries.createInvite(userId, hashToken(token), token, friendName, expiryFrom(now), video ?? null);
  gameQueries.recordEvent(userId, 'door_invite_created', {});
  const inv = doorQueries.getInvite(userId, id)!;
  return { ok: true, invite: inviteView(inv, now) };
}

export function revokeInvite(userId: number, id: number): boolean { return doorQueries.revokeInvite(userId, id); }

export type OpenLetterResult = { ok: true; first: boolean; gained: number; energy: number; letter: LetterView } | { ok: false; error: string };

/** The player opened a letter: ⚡ once per letter; the first letter ever completes the milestone. */
export function openLetter(userId: number, letterId: number): OpenLetterResult {
  const l = doorQueries.getLetter(userId, letterId);
  if (!l) return { ok: false, error: 'No such letter' };
  const first = doorQueries.openLetter(userId, letterId);
  let gained = 0;
  if (first) {
    // one ⚡ line per letter in the ledger (logGoal is UNIQUE per user/day/goal, so the letter id is part of the goal id)
    if (gameQueries.logGoal(userId, todayFor(userId), `${LETTER_GOAL_PREFIX}${letterId}`, 'call', letterId)) { gameQueries.addEnergy(userId, LETTER_ENERGY); gained = LETTER_ENERGY; }
    gameQueries.recordEvent(userId, 'letter_opened', { energy: gained });
    if (doorQueries.listLetters(userId).filter(x => x.opened_at).length === 1) gameQueries.recordEvent(userId, 'milestone_completed', { milestone: 'letter' });
  }
  return { ok: true, first, gained, energy: gameQueries.getEnergy(userId), letter: letterView(doorQueries.getLetter(userId, letterId)!) };
}

/** The companion reading the letter (ElevenLabs, cached per letter). null without a key. */
export async function letterVoiceFor(userId: number, letterId: number): Promise<Buffer | null> {
  const cached = doorQueries.getLetterVoice(userId, letterId);
  if (cached) return cached;
  const l = doorQueries.getLetter(userId, letterId);
  if (!l || !voiceAvailable()) return null;
  const bytes = await synthesizeVoice(letterSpeech(l.intro, l.body), gameQueries.getPlayer(userId)?.avatar_id ?? null);
  if (bytes) doorQueries.setLetterVoice(userId, letterId, bytes);
  return bytes;
}

// ── the friend's side ─────────────────────────────────────────────────────────────────────────────

export interface FriendView {
  state: InviteState;
  friendName: string; companionName: string; companionId: string; playerName: string;
  greeting: string;
  /** the companion greeting them by name: a video Derrick made for this friend, else the portrait + voice clip */
  videoUrl: string | null; voiceUrl: string | null;
  attemptsLeft: number;
}

/** Everything the friend's page shows; null when the token is unknown (same response as expired, so tokens can't be probed). */
export function friendView(token: string, now = new Date()): FriendView | null {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const inv = doorQueries.getInviteByHash(hashToken(token));
  if (!inv) return null;
  const user = userQueries.findById(inv.user_id) as User | undefined;
  const player = gameQueries.getPlayer(inv.user_id);
  if (!user || !player) return null;
  const playerName = (user.name || '').split(' ')[0] || user.name;
  const companion = avatarById(player.avatar_id);
  const fileVideo = existsSync(path.join(process.cwd(), 'public', 'game', 'door', `${token}.mp4`)) ? `/game/door/${token}.mp4` : null;
  return {
    state: inviteState(inv, now),
    friendName: inv.friend_name, companionName: companion?.name ?? 'your friend\'s companion', companionId: player.avatar_id, playerName,
    greeting: greetingText(inv.friend_name, companion?.name ?? 'a companion', playerName),
    videoUrl: inv.video_url ?? fileVideo,
    voiceUrl: voiceAvailable() ? `/api/door/${token}/voice` : null,
    attemptsLeft: Math.max(0, 3 - inv.attempts),
  };
}

/** The greeting in the companion's voice (cached on the invite). null without a key or for an unknown token. */
export async function greetingVoiceFor(token: string): Promise<Buffer | null> {
  const inv = doorQueries.getInviteByHash(hashToken(token));
  if (!inv) return null;
  const cached = doorQueries.getGreetingVoice(inv.id);
  if (cached) return cached;
  if (!voiceAvailable()) return null;
  const v = friendView(token); if (!v) return null;
  const bytes = await synthesizeVoice(v.greeting, v.companionId);
  if (bytes) doorQueries.setGreetingVoice(inv.id, bytes);
  return bytes;
}

/** Bookkeeping shared by the real call and the dev simulation: the game_calls + briefings rows, the invite marked calling. */
export function beginDoorCall(inv: GameDoorInvite, user: User, playerName: string): { gameCallId: number; briefingId: number } | null {
  const callDate = todayInTz(effectiveTimezone(user));
  const gameCallId = gameQueries.createCall(inv.user_id, callDate, `door:${inv.id}`, DOOR_QUESTION(playerName), DOOR_TRIGGER);
  if (!doorQueries.beginInviteCall(inv.id, gameCallId)) { gameQueries.setCallStatus(gameCallId, 'failed'); return null; } // raced: someone else just started this link's call
  const b = briefingQueries.create(inv.user_id, '[Game] A letter from a friend', new Date().toISOString()) as { lastInsertRowid: number | bigint };
  const briefingId = Number(b.lastInsertRowid);
  briefingQueries.markGame(briefingId);
  gameQueries.linkCallBriefing(gameCallId, briefingId);
  return { gameCallId, briefingId };
}

export type PlaceDoorCallResult = { ok: true; dialed: boolean } | { ok: false; error: string; code: 'bad_token' | 'not_open' | 'bad_phone' | 'quiet_hours' | 'vapi_error' | 'busy' };

/** The friend pressed "Call me now": validate, book the call rows, dial once. The number is used here and nowhere else. */
export async function placeDoorCall(token: string, phoneRaw: unknown): Promise<PlaceDoorCallResult> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return { ok: false, error: 'This link is not valid.', code: 'bad_token' };
  const inv = doorQueries.getInviteByHash(hashToken(token));
  if (!inv) return { ok: false, error: 'This link is not valid.', code: 'bad_token' };
  const state = inviteState(inv);
  if (state === 'calling') return { ok: false, error: 'A call for this link is already in progress.', code: 'busy' };
  if (state !== 'open') return { ok: false, error: state === 'done' ? 'This link has already been used. Thank you.' : 'This link has expired. Ask for a new one.', code: 'not_open' };
  const phone = normalizePhone(phoneRaw);
  if (!phone) return { ok: false, error: 'That does not look like a phone number. Include the area code, like 416 555 0100.', code: 'bad_phone' };
  const user = userQueries.findById(inv.user_id) as User | undefined;
  const player = gameQueries.getPlayer(inv.user_id);
  if (!user || !player) return { ok: false, error: 'This link is not valid.', code: 'bad_token' };
  const playerName = (user.name || '').split(' ')[0] || user.name;
  const companion = avatarById(player.avatar_id)?.name ?? 'your companion';
  const opener = buildDoorOpener(inv.friend_name, companion, playerName);
  const systemPrompt = buildDoorCallPrompt({ friend: inv.friend_name, companion, player: playerName, persona: companionPersona(player.avatar_id) });
  const rows = beginDoorCall(inv, user, playerName);
  if (!rows) return { ok: false, error: 'A call for this link is already in progress.', code: 'busy' };
  gameQueries.recordEvent(inv.user_id, 'door_call_placed', {});
  if (!process.env.VAPI_API_KEY) {
    console.log(`[game] VAPI_API_KEY not set: door call ${rows.gameCallId} booked but not dialed; link reopened`);
    gameQueries.setCallStatus(rows.gameCallId, 'failed'); briefingQueries.update(rows.briefingId, { status: 'failed', error_code: 'no_vapi_key' });
    doorQueries.reopenInvite(inv.id);
    return { ok: true, dialed: false };
  }
  briefingQueries.update(rows.briefingId, { status: 'calling' });
  try {
    const call = await initiateCall(
      phone, opener, inv.friend_name, false, effectiveTimezone(user), true,
      '', '', '', '', '', 'daniel', 'default', null, 'en', '',
      systemPrompt,                 // promptOverride: the friend's script wins
      true,                         // recordCall: the friend is told the call is recorded and turned into a letter
      DOOR_CALL_MAX_SECONDS,        // about three minutes, hard
      gameCallTuning(player.avatar_id),   // the companion's own voice + patient turn-taking
    );
    if (call.id) briefingQueries.update(rows.briefingId, { vapi_call_id: call.id });
    console.log(`[game] door call ${rows.gameCallId} dialed for user ${inv.user_id} (invite ${inv.id})`);
    return { ok: true, dialed: true };
  } catch (err) {
    console.error(`[game] door call failed for user ${inv.user_id} (invite ${inv.id}):`, err instanceof Error ? err.message : err);
    briefingQueries.update(rows.briefingId, { status: 'failed', error_code: 'vapi_error' });
    gameQueries.setCallStatus(rows.gameCallId, 'failed');
    doorQueries.reopenInvite(inv.id);
    const msg = String(err instanceof Error ? err.message : err);
    if (msg.includes('QUIET_HOURS')) return { ok: false, error: `It is very early where ${playerName} lives. ${companion} does not ring before 7 in the morning there. Please try again later today.`, code: 'quiet_hours' };
    return { ok: false, error: 'Could not reach the calling service. Please try again in a moment.', code: 'vapi_error' };
  }
}

// ── after the call ────────────────────────────────────────────────────────────────────────────────

export type Haiku = (system: string, user: string) => Promise<string>;
async function defaultHaiku(system: string, user: string): Promise<string> {
  const Anthropic = (await import('@anthropic-ai/sdk')).default;
  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const res = await anthropic.messages.create({ model: 'claude-haiku-4-5-20251001', max_tokens: 400, system, messages: [{ role: 'user', content: user }] });
  const b = res.content[0]; return b && b.type === 'text' ? b.text : '';
}

/** The letter from what the friend said: Haiku when a key (or an injected model) is there, else their own tidied sentences. */
export async function writeLetter(said: string, friend: string, player: string, haiku?: Haiku): Promise<string | null> {
  if (said.trim().length < MIN_FRIEND_CHARS) return null;
  const model = haiku ?? (process.env.ANTHROPIC_API_KEY ? defaultHaiku : null);
  if (model) {
    try {
      const { system, user } = buildLetterPrompt(said, friend, player);
      const raw = await model(system, user);
      if (/^\s*none\b/i.test(raw)) return null;   // the model is sure there was nothing about the player: no letter rather than an invented one
      const parsed = parseLetterReply(raw, friend, player);
      if (parsed) return parsed;
    } catch (e) { console.warn('[game] letter failed:', e instanceof Error ? e.message : e); }
  }
  return fallbackLetter(said, friend, player);
}

export interface DoorApplyResult { applied: boolean; reason: 'letter' | 'missed' | 'no_invite'; letterId?: number }

/**
 * Called from engine.applyGameCallOutcome for a door call once its transcript is stored (status still 'calling'
 * at this point: the engine's idempotency gate). A letter is written only from what the friend said; a short,
 * declined or empty call stores nothing and the link works again, up to MAX_CALL_ATTEMPTS.
 */
export async function applyDoorCallOutcome(call: GameCall, transcript: string, completed: boolean, haiku?: Haiku): Promise<DoorApplyResult> {
  const inv = doorQueries.getInviteByCall(call.id) ?? (call.question_id.startsWith('door:') ? doorQueries.getInvite(call.user_id, Number(call.question_id.slice(5))) : undefined);
  if (!inv) { gameQueries.setCallStatus(call.id, 'missed'); return { applied: false, reason: 'no_invite' }; }
  const user = userQueries.findById(call.user_id) as User | undefined;
  const playerName = (user?.name || '').split(' ')[0] || 'friend';
  const said = completed ? playerSideOfTranscript(transcript) : '';
  const letter = completed && said.length >= MIN_FRIEND_CHARS ? await writeLetter(said, inv.friend_name, playerName, haiku) : null;
  if (!letter) {
    gameQueries.setCallStatus(call.id, 'missed');
    doorQueries.reopenInvite(inv.id);
    gameQueries.recordEvent(call.user_id, 'door_call_missed', { attempts: inv.attempts });
    return { applied: false, reason: 'missed' };
  }
  const letterId = doorQueries.addLetter(call.user_id, inv.id, call.id, inv.friend_name, letterIntro(inv.friend_name), letter);
  gameQueries.setCallStatus(call.id, 'answered');
  doorQueries.finishInvite(inv.id);
  gameQueries.recordEvent(call.user_id, 'door_letter_arrived', {});
  // the companion drops a hint in the chat (never the content): the flag on the mailbox does the rest
  const companion = (() => { const p = gameQueries.getPlayer(call.user_id); return (p && avatarById(p.avatar_id)?.name) || 'Your companion'; })();
  gameQueries.addMessage(call.user_id, 'avatar', 'chat', `Someone stopped by while you were out. Have a look at the mailbox by your door when you get a minute.`, call.id);
  void companion;
  console.log(`[game] door call ${call.id} (user ${call.user_id}) → letter ${letterId ?? 'already written'}`);
  return { applied: letterId !== null, reason: 'letter', letterId: letterId ?? undefined };
}

/** DEV ONLY: pretend the friend answered `answer` on the call for this invite (no dial). The owner must hold the invite. */
export async function simulateDoorCall(userId: number, token: string, answer: string, haiku?: Haiku): Promise<{ ok: true; gameCallId: number; briefingId: number } | { ok: false; error: string }> {
  const inv = doorQueries.getInviteByHash(hashToken(token));
  if (!inv || inv.user_id !== userId) return { ok: false, error: 'No such invite' };
  if (inviteState(inv) !== 'open') return { ok: false, error: `Invite is ${inviteState(inv)}` };
  const user = userQueries.findById(userId) as User; const playerName = (user.name || '').split(' ')[0] || user.name;
  const rows = beginDoorCall(inv, user, playerName);
  if (!rows) return { ok: false, error: 'Could not start' };
  briefingQueries.update(rows.briefingId, { vapi_call_id: `sim-door-${rows.gameCallId}` });
  const transcript = `AI: ${buildDoorOpener(inv.friend_name, 'Companion', playerName)}\nUser: ${answer}\nAI: Thank you. I will carry this to ${playerName}'s door. Goodbye.`;
  briefingQueries.update(rows.briefingId, { status: answer.length > 10 ? 'completed' : 'missed', transcript });
  void haiku;
  return { ok: true, ...rows };
}
