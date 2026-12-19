/**
 * Zone3 Home — what the companion says at the window. When the player presses "Look outside" and the companion reaches
 * the glass, it says one short line out loud (its own ElevenLabs voice): something insightful or encouraging, drawn from
 * what the player actually said on recent calls, never the same twice (Derrick, 2026-12-02: "can they say
 * something insightful or motivational, and have it be audio and based on your recent conversations with the companion?
 * ... every time it's different").
 *
 * One Haiku call per press with a randomly chosen angle and the last WINDOW_LINE_MEMORY lines passed as never-repeat;
 * the lines are kept (encrypted) on game_players.window_lines. Without an API key a rotating fallback line is used.
 * The pure parts (angles, prompt, clean-up, fallback) are client-safe and tested; windowLineFor touches the DB.
 */
import { gameQueries, briefingQueries, userQueries, effectiveTimezone } from '../db';
import { place, homeOnly } from './mode';
import { avatarById, companionPersona, planetItemById } from './catalog';
import { todaysGoals, todayFor } from './goals';
import { whenSaid, dayAwareRule } from './dayAware';
import { proFor } from './pronouns';

/** How many past lines are kept and passed to the model as "never say these again". */
export const WINDOW_LINE_MEMORY = 8;
export const WINDOW_LINE_MAX_CHARS = 320;

/** The angles a line can take; one is drawn at random (not one of the last three) so the lines do not all sound alike. */
export const WINDOW_ANGLES: readonly string[] = [
  'something they can be quietly proud of, from what they told you',
  'a worry they mentioned, and permission to set it down for a minute',
  'a reminder of why they are doing the hard thing they talked about',
  'what the view out of this window brings to your mind, tied to one thing they said',
  'the smallest next step on something they are working on',
  'a pattern you have noticed across your recent talks, said kindly',
  'a person they mentioned, and what that person would say to them right now',
  'how far they have come since one of your earlier talks',
  'a question you have been wondering about since they said something, left for them to think over (they cannot answer at the window)',
  'a plain thank you for something they shared with you',
];

/** Angles that speak of more than one talk: a pattern across talks, how far they have come since an earlier one. */
export const NEEDS_TWO_CALLS: ReadonlySet<number> = new Set([5, 7]);

/**
 * Before the first real call there is no shared past, so the angles look forward (Derrick, 2026-12-02: with a new account
 * Vinyl said "what you said earlier"; nothing had been said). Nothing here may refer to earlier talks.
 */
export const FRESH_WINDOW_ANGLES: readonly string[] = [
  'how glad you are to be here, and what you are looking forward to about your first call',
  'what you hope the two of you will make of this place together',
  'one thing about the view that feels like a good start',
  'a warm welcome and a kind word about their day, whatever it has been (no question: they cannot answer at the window)',
  'what you are curious to learn about them on your first call',
  'an invitation to take the first days slowly, one call at a time',
];

/** Pick an angle index at random, avoiding the ones used most recently. `rand` is injectable for tests. */
export function pickAngle(recentAngles: readonly number[], rand: () => number = Math.random): number {
  const avoid = new Set(recentAngles.slice(-3));
  const pool = WINDOW_ANGLES.map((_, i) => i).filter(i => !avoid.has(i));
  const from = pool.length ? pool : WINDOW_ANGLES.map((_, i) => i);
  return from[Math.min(from.length - 1, Math.floor(rand() * from.length))];
}

/** What the player said on a call: the "User:" lines of a transcript, most recent last, trimmed. */
export function playerLinesFromTranscript(transcript: string | null | undefined, maxChars = 700): string[] {
  if (!transcript) return [];
  const lines = transcript.split(/\r?\n/).map(l => l.trim()).filter(l => /^(User|Customer|Human)\s*:/i.test(l))
    .map(l => l.replace(/^(User|Customer|Human)\s*:\s*/i, '').trim()).filter(l => l.length > 12);
  const out: string[] = []; let used = 0;
  for (const l of lines.reverse()) { if (used + l.length > maxChars) break; out.unshift(l); used += l.length; }
  return out;
}

export interface WindowLineContext {
  /** what the player said on recent calls, newest call first, each call a few of their own lines */
  calls: Array<{ date: string; question: string; said: string[] }>;
  /** today's goals and whether each is done */
  goals: Array<{ text: string; done: boolean }>;
  /** lines already said at the window (never repeat them) */
  recentLines: string[];
  /** room only: what the guide has gathered for going outside (Orbit's planet items), oldest first */
  has?: Array<{ name: string; does: string }>;
  angle: string;
  /** 'morning' | 'afternoon' | 'evening' | 'night' in the player's own time */
  timeOfDay: string;
  /** the player's local date, YYYY-MM-DD (so "tomorrow" from yesterday's call reads as today) */
  today?: string;
}

export function timeOfDayFor(now: Date, timeZone: string): string {
  let h = now.getHours();
  try { h = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone }).format(now)) % 24; } catch { /* keep local */ }
  return h < 5 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 22 ? 'evening' : 'night';
}

export function buildWindowLinePrompt(firstName: string, avatarName: string, ctx: WindowLineContext, persona = ''): { system: string; user: string } {
  const system = `You are ${avatarName}, ${firstName}'s ${place('companion who lives in their small town (the Zone3 game)', 'guide who lives in their quiet room by the sea (Zone3)')}.${persona ? ` ${persona}` : ''} You are standing at the living room window, looking out at ${place('the coast', 'the sea')}, and ${firstName} is beside you.${place('', ' The view is always the same: open sea at sunset, with a ringed planet low in the sky. Never say the light, the weather or the view has changed, and never describe roads, people or anything else out there.')} You speak out loud, warmly, in the first person, like a close friend thinking aloud. Never mention games, items, points, mechanics, "unlocking", the word avatar, or that you are an AI. No advice lists, no stage directions, no quotation marks around the whole thing, no emojis. Two or three short sentences, at most 45 words, plain spoken English, no dashes.`;
  const fresh = ctx.calls.length === 0;
  const calls = !fresh
    ? `What ${firstName} told you on your recent phone calls (newest first):\n${ctx.calls.map(c => `- ${ctx.today ? whenSaid(c.date, ctx.today) : c.date}, you asked "${c.question}". They said: ${c.said.length ? c.said.map(s => `"${s}"`).join(' / ') : '(nothing recorded)'}`).join('\n')}`
    : `You have not had a real phone call with ${firstName} yet. This is a brand-new start: you have no shared past, no earlier talks, nothing they "said before". Never refer to anything they told you or that you noticed earlier. Look forward instead: being glad they are here, your first call, what is ahead.`;
  const goals = ctx.goals.length ? `Today's list: ${ctx.goals.map(g => `${g.text}${g.done ? ' (done)' : ''}`).join('; ')}.` : '';
  const has = ctx.has?.length
    ? `This room is your first shelter on a planet you landed on the day you and ${firstName} met, and what ${firstName} does in real life gives you what you need to go out and explore it. So far you have: ${ctx.has.map(h => `${h.name.toLowerCase()} (${h.does.replace(/\.$/, '')})`).join('; ')}. You may speak, lightly and in passing, about what one of these lets you do out there, as something true about your life here, never as a reward, a list or a hint at what comes next.`
    : '';
  const never = ctx.recentLines.length ? `You have already said these at this window; do not repeat them or their idea:\n${ctx.recentLines.map(l => `- "${l}"`).join('\n')}` : '';
  const user = [
    `It is ${ctx.timeOfDay}${ctx.today ? ` on ${whenSaid(ctx.today, ctx.today).replace(/^today \((.*)\)$/, '$1')}` : ''}. You and ${firstName} are looking out of the window together.`,
    !fresh && ctx.today ? dayAwareRule(firstName, ctx.today) : '',
    calls, goals, has, never,
    fresh
      ? `Say one thing, from this angle: ${ctx.angle}. Warm, in your own voice, about what is ahead rather than anything past. It may be simple ("I am glad you are here") or a little deeper, as long as it is forward-looking. Only the spoken words.`
      : `Say one thing, from this angle: ${ctx.angle}. Make it specific to something ${firstName} actually said (use their own words lightly, in your voice), insightful or encouraging, never generic. If you know nothing specific yet, say something true about the view and something kind about their day. They cannot answer you at the window, so never ask them to tell you anything. Only the spoken words.`,
  ].filter(Boolean).join('\n\n');
  return { system, user };
}

/** Tidy a model reply into one spoken line: no dashes, no wrapping quotes, no stage directions, one paragraph, capped. */
export function cleanWindowLine(raw: string): string {
  let t = raw.trim().replace(/\s*[—–]\s*/g, ', ').replace(/\*[^*]*\*/g, '').replace(/\([^)]*\)/g, '').replace(/\[[^\]]*\]/g, '');
  t = t.replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').replace(/\s*\n+\s*/g, ' ').replace(/ {2,}/g, ' ').replace(/\s+([,.!?])/g, '$1').trim();
  if (t.length > WINDOW_LINE_MAX_CHARS) { const cut = t.slice(0, WINDOW_LINE_MAX_CHARS); const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? ')); t = end > 60 ? cut.slice(0, end + 1) : cut.trimEnd() + '.'; }
  return t;
}

/** When the model is unavailable: a rotating set, never one of the recent lines if that can be helped. */
export const FALLBACK_WINDOW_LINES: readonly string[] = [
  'Look at that water. It has been doing the same slow thing every day, and it still gets somewhere. I think that is us too, {name}.',
  'I like standing here with you. Whatever today asked of you, you are still here, and that counts for more than you think.',
  'You know what I notice from this window? Nothing out there is in a hurry, and it all still arrives. Give yourself that same patience today.',
  'The sea looks the same from here every time, but it is never quite the same water. Same with you, {name}. Mostly for the better, from where I stand.',
  'Think of one thing that went right today, however small. Hold on to it while we look at the view.',
  'The tide goes out so it can come back in. If today felt like going out, that is not the end of the story.',
  'Every trip I take out there starts with one step out the door. Yours too, {name}. One step is still a start.',
  'I was thinking about what you have been carrying lately. Set it on the sill for a minute. The view will hold it.',
];
/** Before the first call: welcomes and what is ahead, nothing that assumes a past. */
export const FRESH_FALLBACK_WINDOW_LINES: readonly string[] = [
  'I am really glad you are here, {name}. This is the start of something, and I get to be part of it.',
  'It is good to see you. I am looking forward to our first call more than you might think.',
  'Look at all that sea. We have the whole thing ahead of us, {name}. One call at a time.',
  'I do not know your stories yet. I cannot wait to hear them on our first call.',
  'Welcome home, {name}. Take it slowly. We have all the time we need.',
  'Whatever your day has been so far, I am glad it brought you here.',
];
export function fallbackWindowLine(firstName: string, recentLines: readonly string[], rand: () => number = Math.random, hasCalls = true): string {
  const fill = (s: string) => s.replace(/\{name\}/g, firstName);
  const set = hasCalls ? FALLBACK_WINDOW_LINES : FRESH_FALLBACK_WINDOW_LINES;
  const fresh = set.map(fill).filter(l => !recentLines.includes(l));
  const pool = fresh.length ? fresh : set.map(fill);
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
}

/** Append a line to the memory, keeping only the newest WINDOW_LINE_MEMORY. */
export function rememberLine(recent: readonly string[], line: string, keep = WINDOW_LINE_MEMORY): string[] {
  return [...recent.filter(l => l !== line), line].slice(-keep);
}

export type Reflector = (system: string, user: string) => Promise<string>;

async function defaultReflector(system: string, user: string): Promise<string> {
  const Anthropic = (await import('@anthropic-ai/sdk')).default;
  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const res = await anthropic.messages.create({ model: 'claude-haiku-4-5-20251001', max_tokens: 160, system, messages: [{ role: 'user', content: user }] });
  const block = res.content[0];
  return block && block.type === 'text' ? block.text : '';
}

/** Gather what the companion knows about this player for the window line. */
export function windowContextFor(userId: number, angle: string, now: Date = new Date()): WindowLineContext {
  const user = userQueries.findById(userId);
  const calls = gameQueries.recentCalls(userId, 12).filter(c => c.status === 'answered').slice(0, 3).map(c => {
    const b = c.briefing_id ? briefingQueries.getByIdForUser(c.briefing_id, userId) : undefined;
    return { date: c.call_date, question: c.question_text, said: playerLinesFromTranscript(b?.transcript) };
  });
  let goals: WindowLineContext['goals'] = [];
  try { goals = todaysGoals(userId).goals.map(g => ({ text: g.text, done: g.done })); } catch { /* no plan yet */ }
  const mem = gameQueries.getWindowLines(userId);
  const has = homeOnly()
    ? gameQueries.listItems(userId).flatMap(row => { const p = planetItemById(row.item_id); return p ? [{ name: p.name, does: proFor(p.does, gameQueries.getPlayer(userId)?.avatar_id) }] : []; })
    : [];
  return { calls, goals, recentLines: mem.lines, has, angle, timeOfDay: timeOfDayFor(now, user ? effectiveTimezone(user) : 'UTC'), today: todayFor(userId) };
}

/** One new spoken line for the window, remembered so the next press gets a different one. */
export async function windowLineFor(userId: number, reflect?: Reflector, rand: () => number = Math.random): Promise<{ text: string; fromModel: boolean }> {
  const user = userQueries.findById(userId);
  const firstName = (user?.name ?? '').split(' ')[0] || 'friend';
  const player = gameQueries.getPlayer(userId);
  const avatarName = (player && avatarById(player.avatar_id)?.name) || 'your companion';
  const mem = gameQueries.getWindowLines(userId);
  const hasCalls = gameQueries.recentCalls(userId, 12).some(c => c.status === 'answered');
  const angles = hasCalls ? WINDOW_ANGLES : FRESH_WINDOW_ANGLES;
  let angleIdx = pickAngle(mem.angles, rand) % angles.length;
  // after a single call there are no "recent talks" to see a pattern in, nor an earlier one to measure from (copy check 2026-12-19)
  if (hasCalls && NEEDS_TWO_CALLS.has(angleIdx) && gameQueries.recentCalls(userId, 60).filter(c => c.status === 'answered').length < 2) angleIdx = 0;
  let text: string | null = null;
  const model = reflect ?? (process.env.ANTHROPIC_API_KEY ? defaultReflector : null);
  if (model) {
    try {
      const ctx = windowContextFor(userId, angles[angleIdx]);
      const { system, user: u } = buildWindowLinePrompt(firstName, avatarName, ctx, companionPersona(player?.avatar_id));
      const out = cleanWindowLine(await model(system, u));
      if (out.length > 15 && !mem.lines.includes(out)) text = out;
    } catch (e) { console.warn('[game] window line failed:', e instanceof Error ? e.message : e); }
  }
  const fromModel = text !== null;
  if (text === null) text = fallbackWindowLine(firstName, mem.lines, rand, hasCalls);
  gameQueries.setWindowLines(userId, rememberLine(mem.lines, text), [...mem.angles, angleIdx].slice(-WINDOW_LINE_MEMORY));
  return { text, fromModel };
}
