/**
 * Edg3 Game — placing game calls.
 *
 * Reuses the whole existing outbound stack: `initiateCall` (Vapi phone number, voice, transcriber,
 * quiet hours, idle/silence plans) with the game prompt as `promptOverride`, a `briefings` row
 * flagged is_game=1 so the existing webhook finds the call by vapi_call_id, stores the encrypted
 * transcript, and hands it to lib/game/engine.
 *
 * `checkAndInitiateGameCalls` is the daily sweep, ticked by the scheduler's minute cron. It is
 * independent of the briefing sweep: its own call time (game_players.call_time), its own
 * once-per-local-day guard (game_calls.call_date), and NO automatic retry — a missed call leaves
 * the world as it was. AUTO_CALLS_PAUSED=1 (the founder kill switch,
 * lib/callsPaused.ts) stops the sweep for everyone; a player can also pause their own from the game.
 */
import { whenSaid } from './dayAware';
import { autoCallsPaused } from '../callsPaused';
import { place } from './mode';
import { todayFor } from './goals';
import { gameQueries, briefingQueries, userQueries, effectiveTimezone, type User } from '../db';
import { initiateCall, VOICES_11LABS, type CallTuning } from '../vapi';
import { ttsSafeDate, todayInTz } from '../time';
import { OPENING_QUESTION, avatarById, GENERIC_FOLLOW_UPS, THEMES, FALLBACK_THEME_ID, themeById, companionPersona } from './catalog';
import { goalById } from './onboarding';
import { pickCuratedQuestion } from './interpret';
import { buildGameSystemPrompt, buildGameOpener, GAME_CALL_MAX_SECONDS, closingsFromTranscripts, GAME_END_CALL_PHRASES } from './prompt';
import { reflectionById, reflectionGuide } from './reflections';
import { daysTogether } from './milestones';
import { adventureTypeById, adventureStateFor } from './adventure';
import { voicemailMessageFor, composeVoicemail, VOICEMAIL_FALLBACK_LINES } from './voicemail';

export class GameCallError extends Error {
  constructor(message: string, public code: string) { super(message); this.name = 'GameCallError'; }
}

/** How long after call_time the sweep will still fire if the exact minute was missed. */
export const GAME_CALL_GRACE_MINUTES = 5;

/**
 * Voice + turn-taking for game calls. The ElevenLabs companion voices (v1's briefings are on Azure, which Derrick heard
 * as "robotic" on the first game call, 2026-12-01) and the call settings from the call-quality pass of 2026-12-03
 * (specs/zone3-call-quality.md). Everything here is passed to initiateCall as `callTuning`, additively: v1's calls are untouched.
 */
/** Each companion speaks with its own ElevenLabs voice; companions without one yet borrow Vinyl's. */
export const COMPANION_VOICES: Record<string, keyof typeof VOICES_11LABS> = { a01: 'vinyl', a04: 'orbit' };
export function companionVoice(avatarId: string | null | undefined) { return VOICES_11LABS[COMPANION_VOICES[avatarId ?? ''] ?? 'vinyl']; }

/**
 * Silence before the companion answers (Vapi startSpeakingPlan.waitSeconds). Chosen on 2026-12-01, but the production call
 * path (assistantOverrides) never carried it until 2026-12-03, so Orbit answered 0.1 s after any punctuation and talked over
 * Derrick's pauses (11 overlaps in one four-minute call). His pauses between clauses run 0.5 to 1.5 s.
 */
export const GAME_START_SPEAKING_WAIT_SECONDS = 1.4;
/** Idle lines: the companion's own, two at most, 15 s apart. v1's "Still want me to hold, or should I let you go?" fired 10 s into his thinking. */
export const GAME_IDLE_TIMEOUT_SECONDS = 15;
export const GAME_IDLE_MAX_LINES = 2;
/** The call ends after this much silence (after both idle lines have had their turn). */
export const GAME_SILENCE_TIMEOUT_SECONDS = 45;
export function gameIdleLines(firstName?: string | null): string[] {
  return ["Take your time. I'm right here.", firstName ? `No hurry, ${firstName}. Still here.` : 'No hurry. Still here.'];
}
/**
 * Deepgram keyword boosts for the two names on the call. v1's trading vocabulary ("gamma", "credit", "strike", "theta",
 * ticker symbols) used to ride along on every game call and turned a friend's name into "Gamma", "Orbit" into "Credit" and
 * "super" into "Strike" in Derrick's transcripts. Deepgram accepts letters and digits only, so "Jean-Luc" or "Mary Ann" is skipped, not sent.
 */
export function transcriberKeywords(names: Array<string | null | undefined>): string[] {
  const out: string[] = [];
  for (const n of names) {
    const t = (n ?? '').trim();
    if (!t || !/^\p{L}[\p{L}\d]*$/u.test(t)) continue;
    const k = `${t}:2`;
    if (!out.includes(k)) out.push(k);
  }
  return out;
}
export function gameTranscriber(names: Array<string | null | undefined>): NonNullable<CallTuning['transcriber']> {
  const keywords = transcriberKeywords(names);
  return { provider: 'deepgram', model: 'nova-2', language: 'en', ...(keywords.length ? { keywords } : {}) };
}
export interface GameCallNames { firstName?: string | null; avatarName?: string | null; /** the message she leaves on voicemail, built when the call is placed (lib/game/voicemail.ts) */ voicemailMessage?: string }
/**
 * Call tuning for a companion: its voice, the patient turn-taking, the names boosted in the transcriber, its own idle lines,
 * the sign-off that hangs up, voicemail detection (a call that reaches voicemail leaves a short warm message and ends
 * as missed, with no penalty, instead of Orbit talking to the menu for 100 s) and no v1 tools. Names are optional (the door call passes none).
 */
export function gameCallTuning(avatarId: string | null | undefined, names: GameCallNames = {}): CallTuning {
  const { firstName, avatarName } = names;
  return {
    voice: { ...companionVoice(avatarId) },
    startSpeakingWaitSeconds: GAME_START_SPEAKING_WAIT_SECONDS,
    transcriber: gameTranscriber([firstName, avatarName]),
    idleMessages: gameIdleLines(firstName),
    idleTimeoutSeconds: GAME_IDLE_TIMEOUT_SECONDS,
    idleMessageMaxSpokenCount: GAME_IDLE_MAX_LINES,
    silenceTimeoutSeconds: GAME_SILENCE_TIMEOUT_SECONDS,
    endCallPhrases: [...GAME_END_CALL_PHRASES],
    voicemailDetection: { provider: 'vapi' },
    ...(names.voicemailMessage ? { voicemailMessage: names.voicemailMessage } : firstName && avatarName ? { voicemailMessage: composeVoicemail(firstName, avatarName, VOICEMAIL_FALLBACK_LINES[0]) } : {}),
    noTools: true,
  };
}
export const GAME_CALL_TUNING = gameCallTuning('a01');

/** Pure: the question for a player's next call, given their call history. */
export interface NextQuestion {
  id: string;
  text: string;
  /** How many of the most recent answered calls (including the last) landed on the same theme. */
  sameTopicStreak: number;
  /** The theme those calls were about (null for the opening question). */
  themeId: string | null;
  /**
   * A fresh question from a different theme, asked only if the player wants to change subject. Never the
   * opening question and never one already asked — "something else" must lead somewhere new.
   */
  altText: string;
}

/** Offer a change of subject in the opener once this many calls in a row were on the same theme. */
export const SAME_TOPIC_OFFER_AFTER = 2;

export function nextQuestionFor(calls: Array<{ status: string; question_text: string; next_question: string | null; theme_id: string | null }>): NextQuestion {
  const answered = calls.filter(c => c.status === 'answered');
  const asked = calls.map(c => c.question_text);
  if (answered.length === 0) return { ...OPENING_QUESTION, sameTopicStreak: 0, themeId: null, altText: freshQuestion(null, asked) };
  const last = answered[0];
  const text = last.next_question && !asked.map(norm).includes(norm(last.next_question))
    ? last.next_question
    : pickCuratedQuestion(last.theme_id ?? 'spark', asked);
  let streak = 0;
  for (const c of answered) { if (c.theme_id && c.theme_id !== FALLBACK_THEME_ID && c.theme_id === last.theme_id) streak++; else break; }   // 'spark' means nothing fitted: two such calls are not one topic ("We've been on spark", copy check 2026-12-18)
  return { id: `q${answered.length}`, text, sameTopicStreak: streak, themeId: last.theme_id, altText: freshQuestion(last.theme_id, [...asked, text]) };
}

/** A question from a different theme than `avoidTheme` (generic pool first), not yet asked, never the opener. */
export function freshQuestion(avoidTheme: string | null, asked: string[]): string {
  const taken = new Set([...asked, OPENING_QUESTION.text].map(norm));
  const generic = GENERIC_FOLLOW_UPS.find(q => !taken.has(norm(q)));
  if (generic) return generic;
  for (const t of THEMES) {
    if (t.id === avoidTheme || t.id === 'spark') continue;
    const q = t.followUps.find(f => !taken.has(norm(f)));
    if (q) return q;
  }
  return GENERIC_FOLLOW_UPS[0];
}

function norm(s: string): string { return s.trim().toLowerCase().replace(/\s+/g, ' '); }

/** The adventures the guide has gone on, so she never says on a call that she has not been outside yet (copy check 2026-12-18). */
export function outingsFor(userId: number, now: Date = new Date()): { count: number; last: string | null; now: string | null } {
  // a call while she is out: the room shows her out there, so the trip she is on is not one she has been on (copy check 2026-12-20)
  const v = adventureStateFor(userId, now);
  const out = v.status === 'out' ? 1 : 0;
  const last = gameQueries.recentAdventureTypes(userId, 1 + out)[out];
  return { count: gameQueries.countAdventures(userId) - out, last: last ? adventureTypeById(last)?.label ?? null : null, now: out ? v.current?.away ?? null : null };
}

/** The last answered call's echo (the note on its items), for the opener's one-line callback. */
/** The companion's last lines from the player's three most recent answered calls (newest first), so today's ending can avoid them. */
function recentClosingsFor(userId: number, history: { status: string; briefing_id: number | null }[]): string[] {
  try {
    const transcripts = history.filter(c => c.status === 'answered' && c.briefing_id).slice(0, 3)
      .map(c => (briefingQueries.getByIdForUser(c.briefing_id as number, userId) as { transcript?: string | null } | undefined)?.transcript ?? null);
    return closingsFromTranscripts(transcripts);
  } catch { return []; } // never block a call over this
}

function previousEchoFor(userId: number): { note: string; date: string } | null {
  const calls = gameQueries.recentCalls(userId, 5);
  const last = calls.find(c => c.status === 'answered');
  if (!last) return null;
  // listItems decrypts notes; pick the one written by the last answered call.
  const note = gameQueries.listItems(userId).find(i => i.game_call_id === last.id && i.note)?.note ?? null;
  return note ? { note, date: last.call_date } : null;
}

/**
 * Place a game call for a player right now. `trigger` is 'scheduled' (daily sweep) or 'manual'
 * (the "call me now" button used for testing / the demo). Returns the game_calls row id.
 */
export async function scheduleGameCall(userId: number, trigger: 'scheduled' | 'manual', opts: { goalId?: string | null; reflectionId?: string | null } = {}): Promise<number> {
  const user = userQueries.findById(userId) as User | undefined;
  if (!user) throw new GameCallError('User not found', 'no_user');
  const player = gameQueries.getPlayer(userId);
  if (!player) throw new GameCallError('Set up your companion and call time first.', 'no_player');
  if (!player.active) throw new GameCallError('Daily calls are paused. Turn them back on in Settings.', 'paused');
  if (!user.phone_number) throw new GameCallError(`Your account has no phone number to call. Add one in Settings, under ${place('Change companion or time', 'Change guide or call time')}.`, 'no_phone');
  if (gameQueries.inFlightCall(userId, 3)) throw new GameCallError('A call is already on its way. Give it a moment.', 'already_calling');

  const timezone = effectiveTimezone(user);
  const callDate = todayInTz(timezone);
  const history = gameQueries.recentCalls(userId, 60);
  const goal = opts.goalId ? goalById(opts.goalId) : undefined;
  const goalId = goal?.kind === 'call' ? goal.id : null;
  const reflection = opts.reflectionId ? reflectionById(opts.reflectionId) : undefined;
  if (opts.reflectionId && !reflection) throw new GameCallError('Unknown reflection', 'bad_request');
  if (reflection?.opensOnDay && daysTogether(userId) < reflection.opensOnDay) throw new GameCallError(`That reflection opens on day ${reflection.opensOnDay}`, 'bad_request');
  const daily = nextQuestionFor(history);
  // a Home goal call asks that goal's own question; the plain "take the call" goal is today's question
  const q = reflection ? { ...daily, id: `reflection:${reflection.id}`, text: reflection.opener, altText: undefined, sameTopicStreak: 0 }
    : goal?.question ? { ...daily, id: `goal:${goal.id}`, text: goal.question, sameTopicStreak: 0 } : daily;
  const firstName = user.name.split(' ')[0] || user.name;
  const dateStr = ttsSafeDate(new Date(new Date().toLocaleString('en-US', { timeZone: timezone })));
  const isFirstGameCall = !history.some(c => c.status === 'answered');
  const echo = isFirstGameCall ? null : previousEchoFor(userId);
  const previousEcho = echo?.note ?? null;
  const previousEchoWhen = echo ? whenSaid(echo.date, todayFor(userId)) : undefined;
  const avatarName = avatarById(player.avatar_id)?.name ?? 'your character';
  const offerNewTopic = q.sameTopicStreak >= SAME_TOPIC_OFFER_AFTER;
  const topicLabel = q.themeId ? (themeById(q.themeId)?.label ?? q.themeId) : null;
  const promptOpts = { picked: !!reflection || !!goal?.question, firstName, avatarName, persona: companionPersona(player.avatar_id), guide: reflection ? reflectionGuide(reflection, firstName) : undefined, dateStr, question: q.text, isFirstGameCall, previousEcho, previousEchoWhen, altQuestion: q.altText, offerNewTopic: reflection ? false : offerNewTopic, topicLabel, callCount: history.length, recentClosings: recentClosingsFor(userId, history), outings: outingsFor(userId) };
  const opener = buildGameOpener(promptOpts);
  const systemPrompt = buildGameSystemPrompt(promptOpts);

  const gameCallId = gameQueries.createCall(userId, callDate, q.id, q.text, trigger, goalId, reflection?.id ?? null);
  const scheduledFor = new Date().toISOString();
  const b = briefingQueries.create(userId, `[Game] ${q.text}`, scheduledFor) as { lastInsertRowid: number | bigint };
  const briefingId = Number(b.lastInsertRowid);
  briefingQueries.markGame(briefingId);
  gameQueries.linkCallBriefing(gameCallId, briefingId);
  gameQueries.recordEvent(userId, 'call_placed', { trigger });
  gameQueries.addMessage(userId, 'system', 'call_event', `📞 ${avatarName} is calling with today's question: “${q.text}”`, gameCallId);

  if (!process.env.VAPI_API_KEY) {
    // Local/dev without Vapi: leave the row 'calling'; a test or the dev simulator completes it.
    console.log(`[game] VAPI_API_KEY not set — game call ${gameCallId} created for user ${userId} but not dialed`);
    return gameCallId;
  }

  briefingQueries.update(briefingId, { status: 'calling' });
  // the message she leaves if voicemail answers (Derrick, 2026-12-03): warm, no guilt, one line from the last chat
  const voicemailMessage = await voicemailMessageFor(userId, firstName, avatarName, companionPersona(player.avatar_id));
  try {
    const call = await initiateCall(
      user.phone_number, opener, user.name, false, timezone, true,
      '', '', '', player.call_time, '',
      user.voice_preference === 'aria' ? 'aria' : 'daniel',
      (user.voice_speed === 'slow' || user.voice_speed === 'fast' ? user.voice_speed : 'default'),
      null, user.language || 'en', '',
      systemPrompt,            // promptOverride — the game prompt wins precedence
      true,                    // recordCall — kept so the player can replay the call in Home (Calls)
      GAME_CALL_MAX_SECONDS,   // safety ceiling only; the companion closes when the player is done
      gameCallTuning(player.avatar_id, { firstName, avatarName, voicemailMessage }),   // the companion's voice, turn-taking, names, idle lines, sign-off, voicemail
    );
    if (call.id) briefingQueries.update(briefingId, { vapi_call_id: call.id });
    console.log(`[game] Vapi game call initiated for user ${userId}: ${call.id} (${trigger})`);
    return gameCallId;
  } catch (err) {
    console.error(`[game] Vapi game call failed for user ${userId}:`, err);
    briefingQueries.update(briefingId, { status: 'failed', error_code: 'vapi_error' });
    gameQueries.setCallStatus(gameCallId, 'failed');
    gameQueries.recordEvent(userId, 'call_failed', { trigger });
    const msg = String(err instanceof Error ? err.message : err);
    if (msg.includes('QUIET_HOURS')) throw new GameCallError(`It's before 7 AM in ${timezone.split('/').pop()!.replace(/_/g, ' ')} time, which your account is set to. It is too early to call.`, 'quiet_hours');
    throw new GameCallError('Could not reach the calling service. Please try again in a moment.', 'vapi_error');
  }
}

/** Pure: is `nowHHMM` inside [callTime, callTime + grace)? */
export function isDueNow(callTime: string, nowHHMM: string, graceMinutes = GAME_CALL_GRACE_MINUTES): boolean {
  const toMin = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
  const due = toMin(callTime); const now = toMin(nowHHMM);
  return now >= due && now < due + graceMinutes;
}

/** Daily sweep — called from the scheduler's minute tick. One scheduled attempt per local day. */
export async function checkAndInitiateGameCalls(now: Date = new Date()): Promise<void> {
  if (autoCallsPaused()) return;
  let players: ReturnType<typeof gameQueries.activePlayersWithUsers>;
  try { players = gameQueries.activePlayersWithUsers(); } catch (err) { console.error('[game] sweep: failed to list players', err); return; }
  for (const p of players) {
    try {
      const tz = effectiveTimezone(p.user);
      const local = new Date(now.toLocaleString('en-US', { timeZone: tz }));
      const hhmm = `${String(local.getHours()).padStart(2, '0')}:${String(local.getMinutes()).padStart(2, '0')}`;
      if (!isDueNow(p.call_time, hhmm)) continue;
      const today = todayInTz(tz, now);
      if (gameQueries.getCallsForDate(p.user_id, today).some(c => c.trigger === 'scheduled')) continue;
      console.log(`[game] placing scheduled game call for user ${p.user_id} (${p.call_time} ${tz})`);
      await scheduleGameCall(p.user_id, 'scheduled');
    } catch (err) {
      console.error(`[game] sweep: failed for user ${p.user_id}:`, err);
    }
  }
}
