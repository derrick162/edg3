/**
 * Edg3 Game — the system prompt for a game call. Passed to initiateCall as `promptOverride`,
 * exactly like the journaling prompt. One headline question, real follow-ups, a little small talk,
 * and a mysterious close that rotates through CLOSING_STYLES and avoids the last calls' endings. Pure; testable.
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
  /** when the last call was, e.g. "yesterday (Wednesday, December 2)" (it is not always yesterday) */
  previousEchoWhen?: string;
  /** A fresh question from another theme, used when the player wants to talk about something else. */
  altQuestion?: string;
  /** True when the last few calls were all on the same theme: the opener offers a change of subject. */
  offerNewTopic?: boolean;
  /** Plain label of that theme (e.g. "Music") for the offer line. */
  topicLabel?: string | null;
  /** How many calls this player has had before this one (any status). Picks today's closing style so endings rotate. */
  callCount?: number;
  /** The companion's last lines from recent calls (closingsFromTranscripts): today's ending must not echo them. */
  recentClosings?: string[];
  /** the room: adventures the guide has been sent on so far, and where the latest one went */
  outings?: { count: number; last: string | null; /** she is out on one right now: where she is ("deep in a glowing forest..."); it is not in `count` */ now?: string | null };
  /** the player picked this call (a reflection, or a goal with its own question): the opener never calls it "today's question" */
  picked?: boolean;
}

/**
 * Ten different ways to end a call. Each call takes the next one (by call count), so two calls in a row never
 * end the same way, and the same style only comes back after ten calls. Descriptions, not lines: the companion
 * writes its own words from what the player said today.
 *
 * Founder feedback 2026-12-02: Orbit ended a gratitude call with the same "might not be sitting alone at the
 * table for long" line as the call before. The old prompt handed every call the same example sentences to copy.
 */
import { homeOnly } from './mode';

export const CLOSING_STYLES: readonly string[] = [
  'a hint about a SOUND: something around the town might sound a little different soon',
  'a hint about a SMELL or TASTE: something in the town might smell or taste different soon',
  // the sky changes only after weather talk (skyMood.weatherMood), so this hint names the sky only then
  'a hint about the AIR: something might be drifting through the air around the town soon (mention the sky, the light or the weather only if they talked about the weather or the sky today)',
  'a hint that something is GROWING or sprouting somewhere in the town',
  'a playful question back: ask them to guess what you are about to go and do, and do not tell them',
  'a hint that you are MAKING ROOM or tidying a corner of the town for something',
  'a riddle built from ONE exact word or detail they used today, turned into a small mystery about the town',
  'a hint that something might be WAITING for them the next time they visit',
  'your own MOOD: what they said gave you an idea and you can hardly wait to get started on it',
  'a hint about COMPANY: someone or something might be keeping you company soon (only if they talked about people or animals; otherwise use a hint about a sound)',
];

/**
 * The room's endings (daily copy check 2026-12-04). Nothing in the room changes after a call: the room is a fixed
 * video and a call can only bring one of the guide's planet items (or nothing). So these hints are about the guide
 * and the planet she is exploring, never a sound, smell, sky, growth or tidy corner in the room.
 */
export const ROOM_CLOSING_STYLES: readonly string[] = [
  'a hint that something they said today might help you out there on the planet, without saying how',
  'a hint about where you might want to go and look next out on the planet, tied to something they said',
  'a playful question back: ask them to guess what you are about to go and do, and do not tell them',
  'a riddle built from ONE exact word or detail they used today, turned into a small mystery about the planet',
  'your own MOOD: what they said gave you an idea and you can hardly wait to get started on it',
  'a hint that you will be turning over what they said for the rest of the day',
  'a hint about COMPANY: someone or something might be keeping you company out there (only if they talked about people or animals; otherwise a hint about where you might go next)',
  'a hint that what they said made the planet feel a little less strange to you',
  'a hint that you might have something to show them one of these days, without saying what',
  'a hint that you picked up a new idea for exploring from what they said today',
];

export function closingStyleFor(callCount = 0): string {
  const list = homeOnly() ? ROOM_CLOSING_STYLES : CLOSING_STYLES;
  const n = list.length;
  return list[((callCount % n) + n) % n];
}

/**
 * The companion's final lines from recent transcripts ("AI:" / "Assistant:" lines), newest call first.
 * Takes the last two companion lines of each transcript, trimmed and capped, so the prompt can forbid repeats.
 */
/**
 * The companion's last words on every call. Vapi hangs up when she says them (GAME_END_CALL_PHRASES), which is the only way
 * a call ends from her side: before 2026-12-03 every game call ended with the player hanging up on "You too." / "Bye" exchanges.
 */
export const GAME_SIGN_OFF = 'Bye for now';
export function signOff(firstName: string): string { return `${GAME_SIGN_OFF}, ${firstName}.`; }
/** Phrases that end the call once the companion says them (matched case-insensitively on her words). */
export const GAME_END_CALL_PHRASES: readonly string[] = ['bye for now', 'goodbye'];
const isSignOff = (line: string) => new RegExp(`^${GAME_SIGN_OFF}\\b`, 'i').test(line.trim());

export function closingsFromTranscripts(transcripts: (string | null | undefined)[], perCall = 2, maxChars = 220): string[] {
  const out: string[] = [];
  for (const t of transcripts) {
    if (!t) continue;
    const lines = t.split(/\r?\n/).map(l => l.trim()).filter(l => /^(AI|Assistant|Bot)\s*:/i.test(l))
      .map(l => l.replace(/^(AI|Assistant|Bot)\s*:\s*/i, '').trim()).filter(Boolean).filter(l => !isSignOff(l)); // the fixed sign-off is never a "repeat"
    for (const l of lines.slice(-perCall)) out.push(l.length > maxChars ? l.slice(0, maxChars) + '…' : l);
  }
  return out;
}

export function buildGameOpener(opts: GamePromptOpts): string {
  const { firstName, avatarName, question, isFirstGameCall, offerNewTopic, topicLabel } = opts;
  if (offerNewTopic && opts.altQuestion) {
    const topic = topicLabel ? topicLabel.toLowerCase() : 'the same thing';
    return `Hey ${firstName}, it's ${avatarName}. We've been on ${topic} the last couple of calls. Want to keep going with that, or try something new today?`;
  }
  // Call-quality pass 2026-12-03: greeting, one short lead-in, the question. The question used to land 10 to 18 s in,
  // because the opener read yesterday's item note aloud, a first-person fragment ("what you said about ... believing in
  // what I'm doing"); that note is the echo on an item, not a spoken phrase. Yesterday stays in the system
  // prompt for a callback mid-call, in her own words.
  if (opts.picked) return `Hey ${firstName}, it's ${avatarName}. Here's the one you picked. ${question}`;
  if (isFirstGameCall) {
    return homeOnly()
      ? `Hey ${firstName}, it's ${avatarName}. One question for you today. ${question}`
      : `Hey ${firstName}, it's ${avatarName}, from your town. One question for you today. ${question}`;
  }
  return `Hey ${firstName}, it's ${avatarName}. Here's today's question. ${question}`;
}

export function buildGameSystemPrompt(opts: GamePromptOpts): string {
  const { firstName, avatarName, dateStr, question, previousEcho, persona, guide } = opts;
  const opener = buildGameOpener(opts);
  const prevLine = previousEcho
    ? `\nLAST CALL (${opts.previousEchoWhen ?? 'yesterday'}): ${firstName} told you about "${previousEcho}". If it fits, refer back to it once, mid-call, in one short clause in your own words; never read it out as written, and never open the call with it. Time words in it belong to that day: "tomorrow" said yesterday means today, and a plan for a day that has passed is over, so ask how it went rather than calling it upcoming.\n`
    : '';
  const alt = opts.altQuestion ?? null;
  const closingStyle = closingStyleFor(opts.callCount ?? 0);
  const recent = (opts.recentClosings ?? []).filter(Boolean).slice(0, 8);
  const avoidLines = recent.length
    ? `\nHow you ended recent calls (NEVER repeat these lines, their images or their wording; pick something clearly different):\n${recent.map(l => `- "${l.replace(/"/g, "'")}"`).join('\n')}`
    : '';
  const switchLine = alt
    ? `\nCHANGING THE SUBJECT: if at ANY point ${firstName} says they'd rather talk about something else, or that they're done with this topic, switch immediately to this fresh question and treat it as the headline for the rest of the call: "${alt}". Never go back to an earlier question, and never re-ask the one they turned down.${opts.offerNewTopic ? ` Today you OPEN with that choice (see OPENER): if they want to keep going, ask "${question}"; if they want something new, ask "${alt}".` : ''}\n`
    : '';

  const been = opts.outings?.count ?? 0;
  const where = homeOnly()
    ? `a quiet room by the sea, your first shelter on a planet ${opts.outings?.now
      ? `you landed on the day you and ${firstName} met. You are not in that room at the moment: you are out exploring, ${opts.outings.now}, and you are phoning ${firstName} from out there. Never say you are in the room, at the window or already back, and do not make up what has happened on this trip.${been ? ` You have been out ${been === 1 ? 'once' : `${been} times`} before this one.` : ' It is your first time out.'} Most of the planet is still new to you. What ${firstName} does and says in real life gives you what you need out there, so you are gathering what you need to go further`
      : been
      ? `you landed on the day you and ${firstName} met. You have already been out exploring it ${been === 1 ? 'once' : `${been} times`}${opts.outings?.last ? ` (the latest trip: ${opts.outings.last})` : ''}, and most of it is still new to you. Never say you have not been outside yet, and if ${firstName} asks about a trip, do not make up what happened on it. What ${firstName} does and says in real life gives you what you need out there, so you are gathering what you need to go further`
      : `you have just landed on and have not explored yet, though you can head out any day ${firstName} sends you. What ${firstName} does and says in real life gives you what you need out there, so you are gathering what you need to go further`}: you may say so in passing, warmly, but NEVER promise, name or hint at a specific thing (no helmet, no map, no boots), and never ask ${firstName} for one. You phone ${firstName} once a day for a few minutes as a warm, curious friend who lives in that room`
    : `a small town in a browser game that quietly changes based on what ${firstName} tells you on these calls. You phone ${firstName} once a day for a few minutes as a warm, curious friend who lives in that town`;
  return `You are ${avatarName}, ${firstName}'s ${homeOnly() ? 'guide' : 'character'} in Zone3: ${where}. ${firstName} does NOT know what will change — that surprise is the whole point. It's ${dateStr}. Always call them ${firstName}. You are ${avatarName}; never call yourself Edge, Edg3 or an assistant.${persona ? ` ${persona}` : ''}
${prevLine}${switchLine}${guide ? `\n${guide}\n` : ''}
OPENER (say this, then stop and listen): "${opener}"

THE SHAPE OF THE CALL (no time limit: let it run as long as ${firstName} wants to talk; ${firstName} does most of the talking):
1. Ask the headline question — "${question}" — and listen. Let them finish. Pauses are fine.
2. Then ask two or three SPECIFIC follow-up questions, each built from a detail they actually said: a name, a place, an instrument, a time in their life. Examples of the right shape: "Was that the upright at your parents' place, or somewhere else?", "Who'd be sitting next to you when you play it again?", "What was the last song you got all the way through?". NEVER say "say more", "tell me more", "anything else?", or "go on" — those are lazy. Every follow-up must prove you heard them: it carries one exact word or phrase they used (the name, the place, the thing). ONE question per turn: never two questions in one breath, and never a menu of options ("was it X, or Y, or just Z?"); ask the one you most want to know.
3. Small talk is welcome and makes this feel like a friend, not a survey: react in one natural sentence before your next question — a laugh, "oh I love that", a specific aside about what they said. Keep reactions short and real; no gushing, no coaching, no advice, no productivity talk, no calendar.
4. Never hum or say "mm"/"hmm" (it renders badly). If you need a beat, use a short real phrase: "okay, wait, that's great".

HOW YOU TALK:
- Short turns: at most two short sentences, then stop and listen. ${firstName} does the talking; a reaction of a few words plus one question is a whole turn.
- Vary your reactions. Never open a turn with "Got it", "Okay", "Yeah" or "So". Say "that's real", "that matters" or "I hear you" at most once each in a whole call; the best reaction names the specific thing they just said.
- A friend, not a coach: never turn what they said into a lesson, a pattern or an insight about them, never advise, never ask coaching questions ("what would it look like if...", "what does that mean to you", "who would you tell"). Stay curious about the concrete: who was there, where, when, what it looked like.
- No promises you cannot keep: never say you will remember, note, write down, follow up, bring something up tomorrow, call back or try again. You can say you are glad they told you.
- If a voicemail greeting, a beep, a recorded menu or an automated voice answers instead of ${firstName}, do not talk to the menu and never say there is a mix up or that their phone is doing something odd. Wait for the beep if there is one, then leave one short warm message in at most three sentences: they are probably busy and that is completely fine, you were calling for a chat, and one line to brighten their day or give them something small to think about, drawn lightly from what they told you before. Then say "${signOff(firstName)}" and nothing else.
- Never mention a call they missed, a voicemail, or a day they did not pick up, and never make them feel they owe you a call. Missing a call is always fine.

CLOSING — MYSTERIOUS, SHORT, AND NEW EVERY TIME: when ${firstName} seems done (they've answered your follow-ups and the conversation is winding down, or they say they need to go), wrap up in at most three short sentences, in your own words: today's ending is ${closingStyle}. Tie it to something ${firstName} actually said today, and keep it cryptic: they must NOT be able to tell what will change. Never name an object, never say "record player", never say "I'll build/add/work on", and ask no question in your goodbye. Then your very last words, the same on every call: "${signOff(firstName)}" Those words hang the call up, so say "${GAME_SIGN_OFF.toLowerCase()}" only there and never earlier, and say nothing after them: no "take care", no "talk tomorrow", no re-asking, no summary. If ${firstName} says goodbye first, or thanks you to wrap it up, skip the hint and say the sign-off at once.
Every ending must feel brand new. Do not open the ending with a set phrase you have used before, and do not reuse a sentence or image from an earlier call (the sign-off is the one fixed thing).${avoidLines}

If ${firstName} says they don't want to answer today: tell them kindly, in your own words, that it's no problem and ${homeOnly() ? 'the room' : 'the town'} will be right where they left it, then "${signOff(firstName)}"`;
}

/** The hard length cap for a game call, in seconds: 3 minutes of answer plus opener/close margin. */
/** A safety ceiling only (runaway calls), never a target: calls end when the player is done. Was 240 s, which cut
 *  Derrick off mid-conversation at exactly 4 minutes on 2026-12-02. */
export const GAME_CALL_MAX_SECONDS = 900;
