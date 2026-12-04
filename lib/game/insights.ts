/**
 * Zone3 Insights (Derrick, 2026-12-03): what each answered call says about how the player is doing, and the patterns
 * across calls. Step 1 needs no new service: the words come from the call's transcript (Haiku reads it), and a few voice
 * signals come from the call's own timing (Vapi keeps when every sentence starts and ends): how long they talked, how
 * fast, and how long they paused before answering. Real tone of voice (a voice-emotion service) is step 2, not built.
 *
 * Per call: mood, energy (1 to 3), one line the guide noticed, and what came up, each in the player's own words:
 * worries, wins, what lifted their energy and what drained it. Across calls (three or more read): energy triggers
 * (what keeps lifting or draining them), recurring wins, what keeps coming up, and one blind spot (a worry that has
 * come up on three or more calls and never as something going well, and is not on their goals list).
 *
 * The tone is a friend noticing, never a diagnosis or a score: no clinical words reach the screen.
 * Readings are JSON, encrypted (game_call_insights). A reading is saved only when the model wrote it; without the
 * model a plain reading from the timing is shown and the call is read again next time.
 */
import { gameQueries, briefingQueries, userQueries, type GameCall } from '../db';
import { avatarById } from './catalog';
import { todaysGoals } from './goals';

export const MOODS = ['bright', 'calm', 'steady', 'tired', 'stretched', 'low', 'mixed'] as const;
export type Mood = typeof MOODS[number];
/** How a mood reads on screen (gentle words: "A bit low", never "depressed"). */
export const MOOD_LABEL: Record<Mood, string> = { bright: 'Bright', calm: 'Calm', steady: 'Steady', tired: 'Tired', stretched: 'Stretched thin', low: 'A bit low', mixed: 'Mixed' };

export interface Mention { topic: string; said: string }
export interface VoiceSignals {
  /** seconds the player spoke */ talkSec: number;
  /** words the player said */ words: number;
  /** words a minute while speaking; null when they barely spoke */ wpm: number | null;
  /** average seconds of quiet before they answered the guide; null when there was nothing to measure */ pauseSec: number | null;
  /** share of the talking that was theirs, 0 to 1 */ share: number | null;
}
export interface CallReading {
  mood: Mood; energy: 1 | 2 | 3; line: string;
  worries: Mention[]; wins: Mention[]; lifts: Mention[]; drains: Mention[];
  voice: VoiceSignals | null;
  /** 'model': Haiku read the words (saved). 'timing': no model, only how long they talked (shown, not saved). */
  source: 'model' | 'timing';
  /**
   * A call that cannot be read (Derrick, 2026-12-03): 'voicemail' when the call reached a voicemail menu (its recording
   * was transcribed as if the player said it, and came out as "low energy"), 'brief' when the player said too little.
   * Neither gets a mood or energy, and neither counts toward the energy strip or the patterns.
   */
  skip?: 'voicemail' | 'brief';
  /** the reading rules this was made with; older readings are read again (READING_VERSION) */
  v?: number;
}

/** Bump when the reading rules change: every saved reading made under older rules is read again. */
export const READING_VERSION = 2;

/** A voicemail menu, transcribed as the player's words (Vapi logs, 2026-12-01 and 12-03). */
const VOICEMAIL_RE = /\b(at the tone|record your message|send a fax|callback number|press (one|1|two|2|three|3|four|4|five|5|pound|star)\b|after the (beep|tone)|leave (a|your) message|mailbox is full|voice ?mail(box)?)/i;
/** Too little said to read a mood from. */
export const BRIEF_WORDS = 30;
export const BRIEF_TALK_SEC = 12;

/** Whether a call can be read: a voicemail menu or a very short answer is not read (no mood, no energy, no patterns). */
export function callReach(playerText: string, voice: VoiceSignals | null): 'voicemail' | 'brief' | null {
  if (VOICEMAIL_RE.test(playerText)) return 'voicemail';
  const words = voice?.words ?? wordCount(playerText);
  if (words < BRIEF_WORDS) return 'brief';
  if (voice && voice.talkSec > 0 && voice.talkSec < BRIEF_TALK_SEC) return 'brief';
  return null;
}

/** The player's lines from a transcript, joined. */
export function playerText(transcript: string): string {
  return transcript.split(/\r?\n/).map(l => l.trim()).filter(l => /^(User|Customer|Human)\s*:/i.test(l)).map(l => l.replace(/^(User|Customer|Human)\s*:\s*/i, '')).join(' ');
}

/** A call that was not read: shown as such, saved so it is not fetched again, left out of everything else. */
export function skippedReading(skip: 'voicemail' | 'brief', voice: VoiceSignals | null): CallReading {
  return { mood: 'steady', energy: 2, line: '', worries: [], wins: [], lifts: [], drains: [], voice, source: 'model', skip, v: READING_VERSION };
}
const counts = (r: CallReading | null | undefined): r is CallReading => !!r && r.source === 'model' && !r.skip;

/** One message from Vapi's call record (artifact.messages): role, words, epoch ms start/end. */
export interface CallMessage { role: string; message?: string; time?: number; endTime?: number; duration?: number }

const wordCount = (t: string) => (t.trim().match(/[A-Za-z0-9']+/g) ?? []).length;

/** The voice signals from a call's timing. Null when the record has no timed lines from the player. */
export function voiceSignals(messages: CallMessage[] | null | undefined): VoiceSignals | null {
  if (!messages?.length) return null;
  const talk = messages.filter(m => (m.role === 'user' || m.role === 'bot') && typeof m.time === 'number');
  const user = talk.filter(m => m.role === 'user');
  if (!user.length) return null;
  const dur = (m: CallMessage) => Math.max(0, typeof m.duration === 'number' ? m.duration : (m.endTime ?? m.time!) - m.time!) / 1000;
  const talkSec = user.reduce((s, m) => s + dur(m), 0);
  const botSec = talk.filter(m => m.role === 'bot').reduce((s, m) => s + dur(m), 0);
  const words = user.reduce((s, m) => s + wordCount(m.message ?? ''), 0);
  const pauses: number[] = [];
  for (let i = 1; i < talk.length; i++) {
    const prev = talk[i - 1], cur = talk[i];
    if (cur.role !== 'user' || prev.role !== 'bot' || typeof prev.endTime !== 'number') continue;
    const gap = (cur.time! - prev.endTime) / 1000;
    if (gap >= 0 && gap <= 15) pauses.push(gap);
  }
  return {
    talkSec: Math.round(talkSec),
    words,
    wpm: talkSec >= 10 ? Math.round(words / (talkSec / 60)) : null,
    pauseSec: pauses.length ? Math.round((pauses.reduce((a, b) => a + b, 0) / pauses.length) * 10) / 10 : null,
    share: talkSec + botSec > 0 ? Math.round((talkSec / (talkSec + botSec)) * 100) / 100 : null,
  };
}

const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** The player's usual pace and pauses, from earlier readings (needs three calls with timing). */
export function usualVoice(readings: CallReading[]): { wpm: number | null; pauseSec: number | null } {
  const w = readings.map(r => r.voice?.wpm).filter((x): x is number => typeof x === 'number');
  const p = readings.map(r => r.voice?.pauseSec).filter((x): x is number => typeof x === 'number');
  return { wpm: w.length >= 3 ? median(w) : null, pauseSec: p.length >= 3 ? median(p) : null };
}

/** One plain line about how they sounded next to their usual: "You talked for 4 minutes, a little faster than usual." */
export function voiceNote(v: VoiceSignals | null, usual: { wpm: number | null; pauseSec: number | null }): string | null {
  if (!v || v.talkSec < 5) return null;
  const m = Math.round(v.talkSec / 60);
  const parts = [m >= 1 ? `You talked for ${m} minute${m === 1 ? '' : 's'}` : `You talked for ${v.talkSec} seconds`];
  if (v.wpm && usual.wpm) {
    if (v.wpm > usual.wpm * 1.15) parts.push('a little faster than usual');
    else if (v.wpm < usual.wpm * 0.85) parts.push('a little slower than usual');
  }
  if (v.pauseSec != null && usual.pauseSec != null && usual.pauseSec > 0) {
    if (v.pauseSec > usual.pauseSec * 1.4 && v.pauseSec - usual.pauseSec >= 0.5) parts.push('with longer pauses than usual');
    else if (v.pauseSec < usual.pauseSec * 0.6 && usual.pauseSec - v.pauseSec >= 0.5) parts.push('answering quicker than usual');
  }
  return parts.length === 1 ? `${parts[0]}.` : `${parts[0]}, ${parts.slice(1).join(' and ')}.`;
}

/** Words that must never reach the screen: this is a friend noticing, not a diagnosis. */
const CLINICAL = /\b(depress\w*|anxiety|anxious disorder|disorder|diagnos\w*|symptom\w*|trauma\w*|mental illness|therap\w*|clinical\w*|bipolar|adhd|ptsd|suicid\w*|self[- ]harm)\b/i;
const clean = (t: unknown, max: number): string => String(t ?? '').replace(/\s*[—–]\s*/g, ', ').replace(/\s{2,}/g, ' ').trim().slice(0, max);
/** Topics about the call itself, never about the player's life (Derrick: "Technical trouble, 2 calls" must never show). */
const ABOUT_THE_CALL = /\b(technical|tech|glitch\w*|connection|reception|signal|phone line|the line|call quality|cutting out|cut out|static|audio|bug\w*|the app|the game|the call|calls?|voicemail|orbit|vinyl|the guide|mix ?up|mishear\w*)\b/i;
const topicOf = (t: unknown): string => clean(t, 32).toLowerCase().replace(/[^a-z0-9' ]/g, '').replace(/\s+/g, ' ').trim();

function mentions(x: unknown): Mention[] {
  if (!Array.isArray(x)) return [];
  const out: Mention[] = [];
  for (const m of x) {
    const topic = topicOf((m as Mention)?.topic);
    const said = clean((m as Mention)?.said, 90);
    if (!topic || topic.split(' ').length > 4 || CLINICAL.test(topic) || CLINICAL.test(said) || ABOUT_THE_CALL.test(topic)) continue;
    if (!out.some(o => o.topic === topic)) out.push({ topic, said });
    if (out.length === 3) break;
  }
  return out;
}

/** The model's reply, checked: known mood, energy 1 to 3, a short clean line, at most three of each mention. */
export function parseReading(raw: string, voice: VoiceSignals | null): CallReading | null {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return null;
  let j: Record<string, unknown>;
  try { j = JSON.parse(m[0]); } catch { return null; }
  const mood = String(j.mood ?? '').toLowerCase() as Mood;
  const e = Number(j.energy);
  let line = clean(j.line, 220);
  if (!MOODS.includes(mood) || ![1, 2, 3].includes(e)) return null;
  if (!line || CLINICAL.test(line)) line = timingLine(voice);
  return { mood, energy: e as 1 | 2 | 3, line, worries: mentions(j.worries), wins: mentions(j.wins), lifts: mentions(j.lifts), drains: mentions(j.drains), voice, source: 'model', v: READING_VERSION };
}

const timingLine = (v: VoiceSignals | null) => (v && v.talkSec >= 60 ? `You talked for about ${Math.round(v.talkSec / 60)} minute${Math.round(v.talkSec / 60) === 1 ? '' : 's'}.` : 'You picked up and talked.');

/** Without the model: a plain reading from the timing alone (shown, never saved). */
export function timingReading(voice: VoiceSignals | null): CallReading {
  // pace alone never sets energy: a short, halting call is as often a bad phone line as a low day (Derrick, 2026-12-03)
  return { mood: 'steady', energy: 2, line: timingLine(voice), worries: [], wins: [], lifts: [], drains: [], voice, source: 'timing' };
}

export function buildInsightPrompt(firstName: string, avatarName: string, transcript: string, voice: VoiceSignals | null,
  usual: { wpm: number | null; pauseSec: number | null }, knownTopics: string[]): { system: string; user: string } {
  const system = `You read a short phone call between ${firstName} and ${avatarName}, their guide in a cozy daily game, and note how ${firstName} seemed. You are a kind friend noticing, never a therapist, coach or doctor: no diagnoses, no clinical or medical words, no advice, no scores. Only what ${firstName} said counts (lines marked User); the guide's lines are context.`;
  const v = voice
    ? `From the call's timing: ${firstName} spoke for ${voice.talkSec} seconds${voice.wpm ? `, about ${voice.wpm} words a minute${usual.wpm ? ` (their usual is about ${Math.round(usual.wpm)})` : ''}` : ''}${voice.pauseSec != null ? `, pausing about ${voice.pauseSec} seconds before answering${usual.pauseSec != null ? ` (usually ${usual.pauseSec})` : ''}` : ''}${voice.share != null ? `, and did ${Math.round(voice.share * 100)}% of the talking` : ''}. This only breaks a tie between two energy levels: a short or halting call is often just a bad phone line. Never mention numbers.`
    : 'There is no timing for this call; go by the words.';
  const user = `The call:
"""
${transcript.slice(0, 8000)}
"""
${v}

How to judge energy: how much ${firstName} seems to have in the tank today, from WHAT they say, not from how much or how fast they talk.
1 (low): they mention poor or little sleep, being tired, drained or worn down, being hit hard by something (a family member's health, bad news, a setback, grief), feeling unproductive or stuck, or struggling to get going. Low even if they talk a lot or sound composed.
2 (medium): an ordinary day, or a real mix of good and hard.
3 (high): they sound rested, excited, motivated or lifted by something.
Mood follows the same rule: a heavy day is tired, stretched or low, never steady.
Never note anything about the call itself (the phone line, glitches, cutting out, mishearing, the app, the game, the guide); only ${firstName}'s life.

Topic labels already used on earlier calls (reuse one when it is the same thing): ${knownTopics.length ? knownTopics.join(', ') : 'none yet'}.

Reply with ONLY a JSON object, exactly this shape:
{"mood":"<one of: ${MOODS.join(', ')}>","energy":<1 low, 2 medium, 3 high>,"line":"<one or two short sentences, at most 28 words, to ${firstName} in the second person: what you noticed about how they seemed, tied to something they actually said. Warm and plain. No advice, no question, no dashes.>","worries":[{"topic":"<1 to 3 everyday lowercase words, e.g. money, work, sleep, my dad, the move>","said":"<their own words, at most 12 words>"}],"wins":[...same shape: something that went well or they felt good about...],"lifts":[...same shape: something that seemed to give them energy...],"drains":[...same shape: something that seemed to take their energy...]}
Each list has at most 3 entries and may be empty. Include only what ${firstName} really said; never guess or add feelings they did not express. If the call was very short, keep everything brief and the lists empty.`;
  return { system, user };
}

export type InsightReader = (system: string, user: string) => Promise<string>;
export type MessageFetcher = (vapiCallId: string) => Promise<CallMessage[] | null>;

async function defaultReader(system: string, user: string): Promise<string> {
  const Anthropic = (await import('@anthropic-ai/sdk')).default;
  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const res = await anthropic.messages.create({ model: 'claude-haiku-4-5-20251001', max_tokens: 500, system, messages: [{ role: 'user', content: user }] });
  return res.content.map(c => (c.type === 'text' ? c.text : '')).join('');
}

/** The call's timed lines from Vapi (read only). Null without a key, in tests, or on any failure. */
async function defaultFetcher(vapiCallId: string): Promise<CallMessage[] | null> {
  if (!process.env.VAPI_API_KEY || process.env.NODE_ENV === 'test' || !/^[A-Za-z0-9-]{8,80}$/.test(vapiCallId)) return null;
  try {
    const res = await fetch(`https://api.vapi.ai/call/${vapiCallId}`, { headers: { Authorization: `Bearer ${process.env.VAPI_API_KEY}` }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const j = await res.json() as { messages?: CallMessage[]; artifact?: { messages?: CallMessage[] } };
    return j.artifact?.messages ?? j.messages ?? null;
  } catch { return null; }
}

export interface InsightCallView {
  id: number; date: string; question: string;
  reading: CallReading | null;
  /** "Stretched thin": the mood as it reads on screen */ moodLabel: string | null;
  /** "You talked for 4 minutes, a little faster than usual." */ voiceNote: string | null;
}
export interface PatternItem { topic: string; calls: number; said: string }
export interface InsightPatterns {
  lifts: PatternItem[]; drains: PatternItem[]; wins: PatternItem[]; worries: PatternItem[];
  /** a worry on three or more calls, never once going well, not on the goals list */ blindSpot: PatternItem | null;
}
export interface InsightsView {
  calls: InsightCallView[];
  /** calls still to be read; the tab asks again while this is above zero */ pending: number;
  /** readings that patterns are built from (saved ones) */ read: number;
  /** null until three calls have been read */ patterns: InsightPatterns | null;
  /** how many more calls before patterns show */ patternsIn: number;
}

export const PATTERN_MIN_CALLS = 3;

/** Topics that come up on two or more calls, most calls first, newest words kept. `readings` newest first. */
function recurring(readings: CallReading[], pick: (r: CallReading) => Mention[]): PatternItem[] {
  const m = new Map<string, PatternItem>();
  for (const r of readings) {
    for (const x of pick(r)) {
      const cur = m.get(x.topic);
      if (cur) cur.calls++; else m.set(x.topic, { topic: x.topic, calls: 1, said: x.said });
    }
  }
  return [...m.values()].filter(p => p.calls >= 2).sort((a, b) => b.calls - a.calls).slice(0, 3);
}

/** The patterns across calls. `readings` newest first; `goalTexts` the player's goals, to keep a blind spot honest. */
export function patternsFrom(readings: CallReading[], goalTexts: string[] = []): InsightPatterns {
  const heavy = (r: CallReading) => { const seen = new Map<string, Mention>(); for (const x of [...r.worries, ...r.drains]) if (!seen.has(x.topic)) seen.set(x.topic, x); return [...seen.values()]; };
  const good = new Set(readings.flatMap(r => [...r.wins, ...r.lifts].map(x => x.topic)));
  const goals = goalTexts.join(' ').toLowerCase();
  const onGoals = (topic: string) => topic.split(' ').filter(w => w.length > 3 && !['about', 'with', 'from'].includes(w)).some(w => goals.includes(w));
  const blind = recurring(readings, heavy).find(p => p.calls >= 3 && !good.has(p.topic) && !onGoals(p.topic)) ?? null;
  return { lifts: recurring(readings, r => r.lifts), drains: recurring(readings, r => r.drains), wins: recurring(readings, r => r.wins), worries: recurring(readings, r => r.worries), blindSpot: blind };
}

const inFlight = new Set<number>();

/** Read one call: its words (Haiku) and its timing (Vapi). Saved when the model wrote it. */
/** A call whose read failed waits this long before it is tried again (it used to be retried on every open). */
export const RETRY_FAILED_MS = 60 * 60_000;
const failedAt = new Map<number, number>();
const failed = (callId: number, r: CallReading) => { failedAt.set(callId, Date.now()); return r; };
/** tests: forget failed reads (call ids repeat between test databases) */
export function forgetFailedReads(): void { failedAt.clear(); }

async function readOne(userId: number, call: GameCall, prior: CallReading[], reader: InsightReader, fetchMessages: MessageFetcher, useModel: boolean): Promise<CallReading> {
  const b = call.briefing_id ? briefingQueries.getByIdForUser(call.briefing_id, userId) : undefined;
  const voice = b?.vapi_call_id ? voiceSignals(await fetchMessages(b.vapi_call_id)) : null;
  const transcript = b?.transcript ?? '';
  const skip = callReach(playerText(transcript), voice);
  if (skip) { gameQueries.saveCallInsight(userId, call.id, JSON.stringify(skippedReading(skip, voice))); return skippedReading(skip, voice); }
  if (!useModel) return timingReading(voice);
  try {
    const user = userQueries.findById(userId);
    const firstName = (user?.name ?? '').split(' ')[0] || 'the player';
    const player = gameQueries.getPlayer(userId);
    const avatarName = (player && avatarById(player.avatar_id)?.name) || 'their guide';
    const known = [...new Set(prior.filter(counts).flatMap(r => [...r.worries, ...r.wins, ...r.lifts, ...r.drains].map(x => x.topic)))].slice(0, 30);
    const { system, user: u } = buildInsightPrompt(firstName, avatarName, transcript, voice, usualVoice(prior.filter(counts)), known);
    const reading = parseReading(await reader(system, u), voice);
    if (!reading) { console.warn(`[insights] unreadable reply for game call ${call.id}`); return failed(call.id, timingReading(voice)); }
    gameQueries.saveCallInsight(userId, call.id, JSON.stringify(reading));
    failedAt.delete(call.id);
    return reading;
  } catch (err) {
    console.warn(`[insights] could not read game call ${call.id}: ${(err as Error)?.message ?? err}`);
    return failed(call.id, timingReading(voice));
  }
}

/**
 * The Insights tab: every answered call (newest first) with its reading, and the patterns once three are read.
 * Reads at most `max` new calls per ask (in parallel) so the tab answers quickly; `pending` says how many are left.
 */
export async function insightsFor(userId: number, opts: {
  max?: number; reader?: InsightReader; fetchMessages?: MessageFetcher;
  /** the tab (Derrick, 2026-12-03: "it should be cached"): answer at once with the saved readings and read new calls behind it; the tab asks again while `pending` is above zero */
  background?: boolean;
} = {}): Promise<InsightsView> {
  const reader = opts.reader ?? defaultReader;
  const fetchMessages = opts.fetchMessages ?? defaultFetcher;
  const useModel = !!opts.reader || !!process.env.ANTHROPIC_API_KEY;
  const max = opts.max ?? 4;
  const calls = gameQueries.recentCalls(userId, 200).filter(c => c.status === 'answered' && c.trigger !== 'door');
  const saved = new Map<number, CallReading>();
  for (const r of gameQueries.callInsights(userId)) {
    try { const x = JSON.parse(r.data) as CallReading; if (x.v === READING_VERSION) saved.set(r.game_call_id, x); } catch { /* an unreadable row is read again */ }
  }
  // a call whose read failed in the last hour is left alone (it shows a plain timing line until then)
  const resting = (id: number) => { const t = failedAt.get(id); return t !== undefined && Date.now() - t < RETRY_FAILED_MS; };
  const unread = calls.filter(c => !saved.has(c.id) && !resting(c.id));
  // a call another request is reading right now waits for the next ask (two opens at once must not both give up)
  const now = unread.filter(c => !inFlight.has(c.id)).slice(0, max);
  const prior = calls.map(c => saved.get(c.id)).filter((r): r is CallReading => !!r);
  if (useModel) now.forEach(c => inFlight.add(c.id));
  const reading = Promise.all(now.map(c => readOne(userId, c, prior, reader, fetchMessages, useModel).finally(() => inFlight.delete(c.id))));
  const shown = new Map<number, CallReading>(saved);
  for (const c of calls) if (!shown.has(c.id) && resting(c.id)) shown.set(c.id, timingReading(null));
  if (opts.background) {
    reading.catch(err => console.warn(`[insights] background read failed: ${(err as Error)?.message ?? err}`));
  } else {
    const fresh = await reading;
    now.forEach((c, i) => shown.set(c.id, fresh[i]));
  }
  const readings = calls.map(c => shown.get(c.id)).filter(counts);
  const usual = usualVoice(readings);
  let goalTexts: string[] = [];
  try { goalTexts = todaysGoals(userId).goals.map(g => g.text); } catch { /* no plan yet */ }
  return {
    calls: calls.map(c => { const r = shown.get(c.id) ?? null; return { id: c.id, date: c.call_date, question: c.question_text, reading: r, moodLabel: r && !r.skip ? MOOD_LABEL[r.mood] : null, voiceNote: r?.skip ? null : voiceNote(r?.voice ?? null, usual) }; }),
    pending: opts.background ? unread.length : Math.max(0, unread.length - now.length),
    read: readings.length,
    patterns: readings.length >= PATTERN_MIN_CALLS ? patternsFrom(readings, goalTexts) : null,
    patternsIn: Math.max(0, PATTERN_MIN_CALLS - readings.length),
  };
}
