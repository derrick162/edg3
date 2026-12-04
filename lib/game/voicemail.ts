/**
 * Zone3 — the message the guide leaves when a call reaches voicemail (Derrick, 2026-12-03: "if it hits anyone's
 * voicemail, they should just leave a nice message... something that'll brighten up the user's day, or an interesting
 * insight, something to think about based on their last conversation. The user should never get punished if they
 * can't make the morning call.").
 *
 * Before this, a call that reached voicemail either talked to the menu ("I think there's been a mix up", "your phone
 * might be doing something weird", recorded on Derrick's voicemail on 2026-12-03) or, once detection was on, left only
 * "I'll call again tomorrow." Now the message is built fresh when the call is placed: busy is completely fine, she was
 * calling for your usual chat, then one warm line drawn lightly from the last conversation (Haiku, a few seconds at
 * most) or, without one, a kind line of its own. No guilt, no promise to call back, short enough to fit any mailbox.
 */
import { whenSaid, dayAwareRule } from './dayAware';
import { todayFor } from './goals';
import { gameQueries, briefingQueries } from '../db';
import { playerLinesFromTranscript } from './windowLine';
import { type Reflector } from './reflection';

/** How long the model gets before the written line stands in (the call waits for this). */
export const VOICEMAIL_MODEL_TIMEOUT_MS = 3500;
/** The one line of her own, capped (the whole message stays under about 25 seconds aloud). */
export const VOICEMAIL_LINE_MAX_WORDS = 32;

/** Kind lines for when there is no last conversation to draw on, or the model is away. No claims about the player. */
export const VOICEMAIL_FALLBACK_LINES: readonly string[] = [
  'Here is something for your day: you do not have to get all of it done to have done enough.',
  'One small thing to try today: notice one moment that goes right, even a tiny one, and let it count.',
  'I hope something today makes you laugh out loud, the kind you do not see coming.',
  'Whatever today is asking of you, I hope you get a quiet minute in the middle of it that is just yours.',
  'A thought to carry around: the busy days are part of the good life too, not a break from it.',
  'If today gets loud, take one slow breath for me. That is the whole assignment.',
  'I was thinking about how much you show up for things. I hope today shows up for you a little too.',
];

/** Pure: the full message she leaves. `line` is one sentence or two of her own. */
export function composeVoicemail(firstName: string, avatarName: string, line: string): string {
  return `Hey ${firstName}, it's ${avatarName}. Sounds like you're busy, and that's completely fine. I was just calling for our usual chat. ${line.trim()} Talk soon.`;
}

/** Pure: tidy a model line, or null when it is unusable (empty, too long, a promise, a mention of missing the call). */
export function cleanVoicemailLine(raw: string): string | null {
  let t = raw.replace(/\r?\n+/g, ' ').replace(/^["'\s]+|["'\s]+$/g, '').replace(/\s*[—–]\s*/g, ', ').replace(/;/g, ',').replace(/\s{2,}/g, ' ').trim();
  if (!t) return null;
  if (!/[.!?]$/.test(t)) t += '.';
  const words = t.split(/\s+/).length;
  if (words < 6 || words > VOICEMAIL_LINE_MAX_WORDS) return null;
  if (/\b(call (you )?(back|again)|try (you )?again|I'?ll (call|ring|remember|follow)|tomorrow|missed|voicemail|didn'?t (pick|answer)|no answer|avatar)\b/i.test(t)) return null;
  return t;
}

export interface VoicemailContext { firstName: string; avatarName: string; persona: string; question: string | null; said: string[]; /** when that call was, relative to today */ when?: string; today?: string }

/** What the guide can draw on: the last answered call's question and the player's own words in it. */
export function voicemailContextFor(userId: number, firstName: string, avatarName: string, persona: string): VoicemailContext {
  const last = gameQueries.recentCalls(userId, 20).find(c => c.status === 'answered' && c.trigger !== 'door');
  const b = last?.briefing_id ? briefingQueries.getByIdForUser(last.briefing_id, userId) : undefined;
  const today = todayFor(userId);
  return { firstName, avatarName, persona, question: last?.question_text ?? null, said: playerLinesFromTranscript(b?.transcript, 500), when: last ? whenSaid(last.call_date, today) : undefined, today };
}

export function buildVoicemailPrompt(ctx: VoicemailContext): { system: string; user: string } {
  const system = `You are ${ctx.avatarName}, ${ctx.firstName}'s guide and friend. ${ctx.persona} You are leaving a short voicemail because ${ctx.firstName} could not pick up, which is completely fine. Warm, plain, spoken words. Never use an em dash or a semicolon. Never mention the missed call, never promise to call back, remember or follow up, never give advice like a coach, never call yourself an avatar.`;
  const user = [
    ctx.said.length
      ? `${ctx.today ? `${dayAwareRule(ctx.firstName, ctx.today)}\n` : ''}Last time you talked${ctx.when ? `, ${ctx.when}` : ''}, you asked "${ctx.question ?? 'how they were'}" and ${ctx.firstName} said: ${ctx.said.map(s => `"${s}"`).join(' / ')}`
      : `You have not had a real conversation yet.`,
    `Write ONE or TWO short sentences (at most 28 words in all) to leave on the voicemail after the greeting: something that will brighten ${ctx.firstName}'s day, or one small interesting thing to think about${ctx.said.length ? `, drawn lightly from what they said last time (their own words, in your voice; never claim anything they did not say)` : ''}. It is not a question they must answer. Reply with the sentence(s) only.`,
  ].join('\n\n');
  return { system, user };
}

async function defaultVoicemailModel(system: string, user: string): Promise<string> {
  const Anthropic = (await import('@anthropic-ai/sdk')).default;
  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const res = await anthropic.messages.create({ model: 'claude-haiku-4-5-20251001', max_tokens: 120, system, messages: [{ role: 'user', content: user }] });
  const block = res.content[0];
  return block && block.type === 'text' ? block.text : '';
}

/** The message for a call being placed now. Never throws, never waits longer than the timeout. */
export async function voicemailMessageFor(userId: number, firstName: string, avatarName: string, persona: string, model?: Reflector, timeoutMs = VOICEMAIL_MODEL_TIMEOUT_MS): Promise<string> {
  const callCount = gameQueries.recentCalls(userId, 60).length;
  const fallback = VOICEMAIL_FALLBACK_LINES[callCount % VOICEMAIL_FALLBACK_LINES.length];
  let line: string | null = null;
  try {
    const ctx = voicemailContextFor(userId, firstName, avatarName, persona);
    const m = model ?? (process.env.ANTHROPIC_API_KEY ? defaultVoicemailModel : null);
    if (m) {
      const { system, user } = buildVoicemailPrompt(ctx);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const raw = await Promise.race([m(system, user), new Promise<string>(res => { timer = setTimeout(() => res(''), timeoutMs); })]);
      if (timer) clearTimeout(timer);
      line = cleanVoicemailLine(raw);
    }
  } catch (e) { console.warn('[game] voicemail line failed:', e instanceof Error ? e.message : e); }
  return composeVoicemail(firstName, avatarName, line ?? fallback);
}
