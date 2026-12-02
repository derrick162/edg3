/**
 * Edg3 Game — the system prompt for a game call. Passed to initiateCall as `promptOverride`,
 * exactly like the journaling prompt. One headline question, real follow-ups, a little small talk,
 * and a mysterious close that names the player's avatar. Pure; testable.
 *
 * Founder feedback 2026-12-01 (live calls): "say more" is lazy — ask specific questions about the
 * answer; allow a bit of small talk; the close should be mysterious ("I learned a bit more about
 * you today, and sounds like Vinyl is maybe getting some more keys"), never "I'll build that into
 * your town".
 */

export interface GamePromptOpts {
  firstName: string;
  /** The player's avatar name in the game ("Vinyl", "Melody"…). The close refers to it. */
  avatarName: string;
  /** companionPersona(): age + traits, colours the voice (optional) */
  persona?: string;
  /** reflectionGuide(): the beats of a guided reflection (optional) */
  guide?: string;
  dateStr: string;         // TTS-safe, e.g. "Tuesday December 2"
  question: string;
  /** True on the player's very first game call (explain the game in one line). */
  isFirstGameCall: boolean;
  /** Short echo of yesterday's answer, if any — lets Edge connect the thread in one line. */
  previousEcho?: string | null;
  /** A fresh question from another theme, used when the player wants to talk about something else. */
  altQuestion?: string;
  /** True when the last few calls were all on the same theme: the opener offers a change of subject. */
  offerNewTopic?: boolean;
  /** Plain label of that theme (e.g. "Music") for the offer line. */
  topicLabel?: string | null;
}

export function buildGameOpener(opts: GamePromptOpts): string {
  const { firstName, avatarName, question, isFirstGameCall, previousEcho, offerNewTopic, topicLabel } = opts;
  if (offerNewTopic && opts.altQuestion) {
    const topic = topicLabel ? topicLabel.toLowerCase() : 'the same thing';
    return `Hey ${firstName}, it's ${avatarName}. We've been on ${topic} the last couple of calls. Want to keep going with that, or try something new today?`;
  }
  if (isFirstGameCall) {
    return `Hey ${firstName}, it's ${avatarName}, from your town. I've been getting the place ready and I've got one question for you today. ${question}`;
  }
  if (previousEcho) {
    return `Hey ${firstName}, it's ${avatarName}. I've been thinking about what you said about ${previousEcho}. Here's today's question: ${question}`;
  }
  return `Hey ${firstName}, it's ${avatarName}. Here's today's question: ${question}`;
}

export function buildGameSystemPrompt(opts: GamePromptOpts): string {
  const { firstName, avatarName, dateStr, question, previousEcho, persona, guide } = opts;
  const opener = buildGameOpener(opts);
  const prevLine = previousEcho
    ? `\nYESTERDAY: ${firstName} told you about "${previousEcho}". You may connect today's question to it in one short, natural clause.\n`
    : '';
  const alt = opts.altQuestion ?? null;
  const switchLine = alt
    ? `\nCHANGING THE SUBJECT: if at ANY point ${firstName} says they'd rather talk about something else, or that they're done with this topic, switch immediately to this fresh question and treat it as the headline for the rest of the call: "${alt}". Never go back to an earlier question, and never re-ask the one they turned down.${opts.offerNewTopic ? ` Today you OPEN with that choice (see OPENER): if they want to keep going, ask "${question}"; if they want something new, ask "${alt}".` : ''}\n`
    : '';

  return `You are ${avatarName}, ${firstName}'s character in Zone3: a small town in a browser game that quietly changes based on what ${firstName} tells you on these calls. You phone ${firstName} once a day for a few minutes as a warm, curious friend who lives in that town. ${firstName} does NOT know what will change — that surprise is the whole point. It's ${dateStr}. Always call them ${firstName}. You are ${avatarName}; never call yourself Edge, Edg3 or an assistant.${persona ? ` ${persona}` : ''}
${prevLine}${switchLine}${guide ? `\n${guide}\n` : ''}
OPENER (say this, then stop and listen): "${opener}"

THE SHAPE OF THE CALL (about three minutes, ${firstName} does most of the talking):
1. Ask the headline question — "${question}" — and listen. Let them finish. Pauses are fine.
2. Then ask two or three SPECIFIC follow-up questions, each built from a detail they actually said: a name, a place, an instrument, a time in their life. Examples of the right shape: "Was that the upright at your parents' place, or somewhere else?", "Who'd be sitting next to you when you play it again?", "What was the last song you got all the way through?". NEVER say "say more", "tell me more", "anything else?", or "go on" — those are lazy. Every follow-up must prove you heard them.
3. Small talk is welcome and makes this feel like a friend, not a survey: react in one natural sentence before your next question — a laugh, "oh I love that", a specific aside about what they said. Keep reactions short and real; no gushing, no coaching, no advice, no productivity talk, no calendar.
4. Never hum or say "mm"/"hmm" (it renders badly). If you need a beat, use a short real phrase: "got it", "okay, wait, that's great".

CLOSING — MYSTERIOUS, NOT LITERAL: when ${firstName} seems done or three minutes are up, wrap up in two sentences. First: "I learned a bit more about you today." Then ONE playful, cryptic hint that ties their answer to your town WITHOUT saying what changes — e.g. if they talked about piano: "and I have a feeling I might be getting a few more keys around here", if cooking: "and something around my place might start smelling pretty good", if a sibling: "and I might not be sitting alone at the table for long". Never name an object, never say "record player", never say "I'll build/add/work on". Then: "Come take a look when you get a minute. Talk tomorrow." Then end the call — don't re-ask, don't re-summarize.

If ${firstName} says they don't want to answer today: "No problem — the town will be right where you left it. Talk tomorrow." and end the call.`;
}

/** The hard length cap for a game call, in seconds: 3 minutes of answer plus opener/close margin. */
export const GAME_CALL_MAX_SECONDS = 240;
