/**
 * Edg3 Game — turn a call answer into a theme, a short echo, and the next question.
 *
 * Two layers:
 *   1. `classifyByKeywords` — pure, deterministic, no network. Always available; used as the
 *      fallback and as a sanity check on the model's pick.
 *   2. `interpretAnswer` — one Haiku call that returns strict JSON. Any failure (no API key,
 *      network, bad JSON, unknown theme) degrades to layer 1 + curated questions, so a call
 *      NEVER goes unprocessed because the model hiccupped.
 *
 * Call content stays here and in the encrypted columns it feeds — never in game_events.
 */
import { THEMES, FALLBACK_THEME_ID, GENERIC_FOLLOW_UPS, themeById, type Theme } from './catalog';
import { CALL_ITEMS, CALL_RULE_LINES, isCallItem } from './items';
import { proFor } from './pronouns';

export interface Interpretation {
  themeId: string;
  /** ≤ 12 words, in the player's own words, shown on the object card ("Because you said…"). */
  echo: string | null;
  /** Tomorrow's question — builds on this answer. */
  nextQuestion: string;
  /** 1–2 sentences the avatar posts in the chat after the call: warm, mysterious, never names the change. */
  summary: string;
  /** 'model' when Haiku produced it, 'keywords' when the fallback did. */
  source: 'model' | 'keywords';
  /**
   * The room: which of Orbit's planet items this call earns by its rule (lib/game/items.ts), as the model read it:
   * a slug, 'none' (the model judged nothing fits), or undefined (no model answer; the keyword fallback decides).
   */
  item?: string | 'none';
}

export interface InterpretContext {
  /** The question Edge asked on this call. */
  question: string;
  /** Questions already asked to this player (so we never repeat one). */
  askedQuestions: string[];
  /** Theme ids from previous answered calls, most recent first. */
  previousThemes: string[];
  firstName?: string;
  /** The player's avatar name — the chat summary is written in the avatar's voice. */
  avatarName?: string;
}

/** Template chat summary when the model gives none. Mysterious on purpose. */
export function fallbackSummary(echo: string | null, avatarName = 'I'): string {
  // written by the companion in the first person: the companion made the call
  void avatarName;
  return echo
    ? `You told me about ${echo}. I've got a feeling something around here is about to be a little different. Come take a look.`
    : `We talked today. Something around here feels a little different. Come take a look.`;
}

const WORD_RE = /[a-z0-9&'+]+/g;

/** Pure keyword classifier. Returns the theme with the most keyword hits, or the fallback. */
export function classifyByKeywords(answer: string): { themeId: string; hits: number } {
  const text = ` ${answer.toLowerCase().replace(/\s+/g, ' ')} `;
  const words = new Set(text.match(WORD_RE) ?? []);
  let best: { themeId: string; hits: number } = { themeId: FALLBACK_THEME_ID, hits: 0 };
  for (const theme of THEMES) {
    if (theme.id === FALLBACK_THEME_ID) continue;
    let hits = 0;
    for (const kw of theme.keywords) {
      if (kw.includes(' ')) { if (text.includes(` ${kw} `) || text.includes(` ${kw}.`) || text.includes(` ${kw},`)) hits += 2; }
      else if (words.has(kw)) hits += 1;
    }
    if (hits > best.hits) best = { themeId: theme.id, hits };
  }
  return best;
}

/** Pick the next curated question for a theme that hasn't been asked yet; generic list as a backstop. */
export function pickCuratedQuestion(themeId: string, askedQuestions: string[]): string {
  const asked = new Set(askedQuestions.map(norm));
  const theme = themeById(themeId) ?? themeById(FALLBACK_THEME_ID) as Theme;
  for (const q of theme.followUps) if (!asked.has(norm(q))) return q;
  for (const q of GENERIC_FOLLOW_UPS) if (!asked.has(norm(q))) return q;
  // Everything has been asked — rotate the theme list from the top.
  return theme.followUps[0] ?? GENERIC_FOLLOW_UPS[0];
}

function norm(s: string): string { return s.trim().toLowerCase().replace(/\s+/g, ' '); }

/** Only the player's side of a Vapi transcript ("User: …" lines). Falls back to the whole text. */
export function playerSideOfTranscript(transcript: string): string {
  const lines = transcript.split(/\r?\n/);
  const user = lines.filter(l => /^\s*(user|customer)\s*:/i.test(l)).map(l => l.replace(/^\s*(user|customer)\s*:\s*/i, ''));
  return (user.length ? user.join(' ') : transcript).trim();
}

/** Validate a model-proposed question: plain, one sentence-ish, ends with '?', not a repeat. */
export function isUsableQuestion(q: unknown, askedQuestions: string[]): q is string {
  if (typeof q !== 'string') return false;
  const t = q.trim();
  if (t.length < 15 || t.length > 160) return false;
  if (!t.endsWith('?')) return false;
  if (/\n/.test(t)) return false;
  const asked = new Set(askedQuestions.map(norm));
  return !asked.has(norm(t));
}

export function cleanEcho(e: unknown): string | null {
  if (typeof e !== 'string') return null;
  const t = e.trim().replace(/^["“”']+|["“”']+$/g, '').replace(/\s+/g, ' ');
  if (!t) return null;
  const words = t.split(' ');
  return (words.length > 14 ? words.slice(0, 14).join(' ') + '…' : t).slice(0, 120);
}

export function fallbackInterpretation(answer: string, ctx: InterpretContext): Interpretation {
  const { themeId } = classifyByKeywords(answer);
  return {
    themeId,
    echo: null,
    nextQuestion: pickCuratedQuestion(themeId, [...ctx.askedQuestions, ctx.question]),
    summary: fallbackSummary(null, ctx.avatarName),
    source: 'keywords',
  };
}

const THEME_LIST = THEMES.filter(t => t.id !== FALLBACK_THEME_ID).map(t => `${t.id} (${t.label}: ${t.keywords.slice(0, 6).join(', ')}…)`).join('\n');
/** Orbit's call-earned planet items with their rules, for the prompt: slug then what the player must have said. */
const ITEM_LIST = CALL_ITEMS.map(i => `${i.id}: ${CALL_RULE_LINES[i.id] ?? proFor(i.because, null)}`).join('\n');

export function buildInterpretPrompt(answer: string, ctx: InterpretContext): string {
  const asked = [...ctx.askedQuestions, ctx.question].map(q => `- ${q}`).join('\n');
  const prev = ctx.previousThemes.length ? ctx.previousThemes.join(', ') : 'none yet';
  return `You are helping a small cozy game respond to what a player said on a short phone call.
The game asked: "${ctx.question}"
The player's answer (speech-to-text, may be messy):
"""
${answer.slice(0, 4000)}
"""

Themes the game can build from (pick the ONE that best fits what the player genuinely cares about):
${THEME_LIST}
spark (use ONLY if nothing above fits at all)

The player's guide has just landed on a new planet, and what the player does in real life gives the guide what they need out there. Each thing below is earned by ONE rule. Pick the single thing whose rule the player's answer genuinely meets, by what they actually said (not by the question); if none fits, say none. Rules:
${ITEM_LIST}

Previous themes from earlier calls, most recent first: ${prev}
Questions already asked (never repeat these):
${asked}

Reply with ONLY a JSON object, no prose, exactly this shape:
{"theme":"<theme id>","item":"<one slug from the rules above, or none>","echo":"<at most 12 words, in the player's own words, the specific thing they said they love or miss — no quotes, no 'you said'>","nextQuestion":"<ONE warm, specific question for tomorrow's call that builds directly on this answer and nudges toward doing a small version of it; one sentence; ends with ?; under 140 characters; plain words, no em dashes>","summary":"<one or two short sentences posted in the game chat by ${ctx.avatarName ?? 'the player\'s character'}, the player's character in the town, in first person: warmly mention the specific thing they talked about, then a playful, mysterious hint that something in town may be different — NEVER name the object or change, never say 'record player', 'headphones' etc.; under 220 characters; plain words, no em dashes>"}`;
}

export function parseInterpretJson(raw: string): { theme?: unknown; item?: unknown; echo?: unknown; nextQuestion?: unknown; summary?: unknown } | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(raw.slice(start, end + 1)); } catch { return null; }
}

/**
 * Haiku interpretation with full fallback. `haiku` is injectable for tests; the default calls the
 * Anthropic API with ANTHROPIC_API_KEY and returns the text of the first content block.
 */
export async function interpretAnswer(
  answer: string,
  ctx: InterpretContext,
  haiku: (prompt: string) => Promise<string> = defaultHaiku,
): Promise<Interpretation> {
  const fallback = fallbackInterpretation(answer, ctx);
  if (!answer.trim()) return fallback;
  if (!process.env.ANTHROPIC_API_KEY && haiku === defaultHaiku) return fallback;
  try {
    const raw = await haiku(buildInterpretPrompt(answer, ctx));
    const parsed = parseInterpretJson(raw);
    if (!parsed) return fallback;
    const themeId = typeof parsed.theme === 'string' && themeById(parsed.theme) ? parsed.theme : fallback.themeId;
    const asked = [...ctx.askedQuestions, ctx.question];
    const nextQuestion = isUsableQuestion(parsed.nextQuestion, asked)
      ? parsed.nextQuestion.trim().replace(/—/g, ',')
      : pickCuratedQuestion(themeId, asked);
    const echo = cleanEcho(parsed.echo);
    const summary = typeof parsed.summary === 'string' && parsed.summary.trim().length >= 10
      ? parsed.summary.trim().replace(/—/g, ',').slice(0, 300)
      : fallbackSummary(echo, ctx.avatarName);
    const item = isCallItem(parsed.item) ? parsed.item : typeof parsed.item === 'string' && /^none$/i.test(parsed.item.trim()) ? 'none' : undefined;
    return { themeId, echo, nextQuestion, summary, source: 'model', item };
  } catch (err) {
    console.error('[game] interpretAnswer failed — using keyword fallback:', err);
    return fallback;
  }
}

async function defaultHaiku(prompt: string): Promise<string> {
  const Anthropic = (await import('@anthropic-ai/sdk')).default;
  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const res = await anthropic.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 300,
    messages: [{ role: 'user', content: prompt }],
  });
  const block = res.content[0];
  return block && block.type === 'text' ? block.text : '';
}
