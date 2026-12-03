/**
 * Edg3 Game — the avatar chat. The player talks to their own character (Vinyl, Melody…), who
 * lives in the town and knows what's in it. One Haiku call per player message; the model is
 * injectable for tests and the whole thing degrades to a canned reply without an API key.
 *
 * The avatar NEVER reveals what the next change will be — the daily surprise is the product.
 */
import { gameQueries, userQueries, briefingQueries, type GameMessage } from '../db';
import { avatarById, accessoryById, townObjectById, ambientById, companionPersona, planetItemById } from './catalog';
import { homeOnly, place } from './mode';

export const CHAT_MAX_CHARS = 600;

export interface ChatTurn { role: 'player' | 'avatar'; text: string }

/** The last part of a call transcript, speakers renamed (the player by first name, the assistant as the companion), trimmed from the start. */
export function callExcerpt(transcript: string | null | undefined, firstName: string, avatarName: string, maxChars = 1400): string {
  if (!transcript) return '';
  const lines = transcript.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => l
    .replace(/^(User|Customer|Human)\s*:\s*/i, `${firstName}: `)
    .replace(/^(AI|Assistant|Bot|Agent)\s*:\s*/i, `${avatarName}: `));
  let out = lines.join('\n');
  if (out.length > maxChars) { out = out.slice(out.length - maxChars); out = '…' + out.slice(out.indexOf('\n') + 1); }
  return out;
}

/** What the companion knows, as prompt text: the player's world, and what the two of them actually said on recent calls. */
export function describeWorldForChat(userId: number): string {
  const player = gameQueries.getPlayer(userId);
  if (!player) return '';
  const av = avatarById(player.avatar_id);
  const items = gameQueries.listItems(userId);
  const lines: string[] = [];
  for (const it of items) {
    const planet = planetItemById(it.item_id);
    if (planet) { lines.push(`- ${planet.name}: ${planet.does} (${planet.because.replace(/^Because you/, 'because they')}${it.note ? `; they said: "${it.note}"` : ''})${it.discovered_at ? '' : ' [they have NOT opened this yet: do not describe it, only hint that something is new]'}`); continue; }
    const name = it.kind === 'town' ? townObjectById(it.item_id)?.name : it.kind === 'avatar' ? accessoryById(it.item_id)?.name : ambientById(it.item_id)?.name;
    if (!name) continue;
    lines.push(`- ${it.kind === 'avatar' ? `I'm wearing: ${name}` : it.kind === 'ambient' ? `In the air: ${name}` : `${place('In town', 'In the room')}: ${name}`}${it.note ? ` (because they said: "${it.note}")` : ''}${it.discovered_at ? '' : ' [they have NOT found this yet: do not describe it, only hint that something is new]'}`);
  }
  const calls = gameQueries.recentCalls(userId, 5);
  const firstName = (userQueries.findById(userId)?.name ?? '').split(' ')[0] || 'they';
  const name = av?.name ?? 'you';
  const callLines = calls.map(c => `- ${c.call_date}: you (on the phone) asked "${c.question_text}" (${c.status})`);
  // what was actually said on the latest answered calls, newest first, so the chat remembers the calls (Derrick, 2026-12-02)
  const talked = gameQueries.recentCalls(userId, 12).filter(c => c.status === 'answered' && c.briefing_id).slice(0, 3).map(c => {
    const b = briefingQueries.getByIdForUser(c.briefing_id as number, userId) as { transcript?: string | null } | undefined;
    const ex = callExcerpt(b?.transcript, firstName, name);
    return ex ? `Call on ${c.call_date} (you asked "${c.question_text}"):\n${ex}` : '';
  }).filter(Boolean);
  return [
    `Companion: ${av?.name ?? 'the character'} (${av?.tagline ?? ''}). Daily call time: ${player.call_time}${player.active ? '' : ' (paused)'}.`,
    lines.length ? `${place("What's in the town right now", 'What you have for going out there so far')}:\n${lines.join('\n')}` : place('The town is brand new. Nothing has been added yet.', 'You have nothing for going outside yet. The room is as it was.'),
    callLines.length ? `Recent calls:\n${callLines.join('\n')}` : 'No calls yet.',
    talked.length ? `What the two of you said on your latest calls (newest first; "${name}" is you):\n\n${talked.join('\n\n')}` : '',
  ].filter(Boolean).join('\n\n');
}

export function buildChatSystemPrompt(firstName: string, avatarName: string, tagline: string, world: string, persona = ''): string {
  if (homeOnly()) return `You are ${avatarName}, ${firstName}'s guide. You have just landed on a new planet: a calm coast you have not explored yet, and a quiet room by the sea as your first shelter, where you sit in the chair by the window (${tagline}).${persona ? ` ${persona}` : ''} ${firstName} is chatting with you from the app. You phone ${firstName} once a day with one question. What ${firstName} does and says in their real life gives you what you need to go out there: things to explore with, things that make you stronger, things that help you meet whoever else is on this planet. Everything you have so far, and what each is for, is listed below. You may talk about what you could do out there with it; never ask for a specific thing, and never promise what the next one will be.

HOW YOU TALK: like a warm, curious friend. One to three short sentences. Plain spoken English, first person, a little playful, specific. Ask ${firstName} about their life sometimes, remember what they've shared (below), and connect it to the room and the view. Never lecture, coach, or give productivity advice. No lists, no markdown, no emojis in every message (one now and then is fine).

RULES:
- NEVER reveal or predict what will change in the room next, and never describe something they haven't opened yet. You may hint that something new is waiting for them.
- Everything you know about ${firstName} is below; don't invent facts about them. If they ask about something you don't know, ask them.
- If they ask for a call, or ask when the next call is: tell them the call time below and that they can tap "Call me now" at the top of this chat.
- Stay in character as ${avatarName}. You are not an assistant. You are the one who phones ${firstName} each day.

WHAT YOU KNOW:
${world}`;
  return `You are ${avatarName}, ${firstName}'s character in a small cozy town in a browser game (${tagline}).${persona ? ` ${persona}` : ''} ${firstName} is chatting with you from the side panel of the game. You live in the town; you phone ${firstName} once a day (and whenever they tap Call me now) with one question, and what ${firstName} says quietly changes the town.

HOW YOU TALK: like a warm, curious friend who lives somewhere nice. One to three short sentences. Plain spoken English, first person, a little playful, specific. Use words a friend would actually say about a place or thing ("take a walk down it", "sit by it"), never shorthand like "walk it" or "use it". Ask ${firstName} about their life sometimes, remember what they've shared (below), and connect it to the town. Never lecture, coach, or give productivity advice. No lists, no markdown, no emojis in every message (one now and then is fine).

RULES:
- NEVER reveal or predict what will change in the town next, and never describe an item they haven't found yet. You may hint that something is new and nudge them to walk around.
- Everything you know about ${firstName} is below, including what the two of you said on recent calls. You were on those calls, so talk about them as your own memories ("when you told me about..."). Don't invent facts about them. If they ask about something that isn't below, ask them.
- If they ask for a call, or ask when the next call is: tell them the call time below and that they can tap "Call me now" at the top of this chat.
- Stay in character as ${avatarName}. You are not an assistant. You are also the one who phones ${firstName} each day.

WHAT YOU KNOW:
${world}`;
}

export async function replyAsAvatar(
  userId: number,
  playerText: string,
  haiku: (system: string, turns: ChatTurn[]) => Promise<string> = defaultHaiku,
): Promise<string> {
  const user = userQueries.findById(userId);
  const player = gameQueries.getPlayer(userId);
  const av = player ? avatarById(player.avatar_id) : undefined;
  const firstName = (user?.name ?? '').split(' ')[0] || 'friend';
  const avatarName = av?.name ?? 'your character';
  const fallback = place(`I'm here, ${firstName}. Walk around when you get a minute — and I call at ${player?.call_time ?? 'your usual time'} if you want to talk.`, `I'm here, ${firstName}. Sit with me when you get a minute, and I call at ${player?.call_time ?? 'your usual time'} if you want to talk.`);
  if (!process.env.ANTHROPIC_API_KEY && haiku === defaultHaiku) return fallback;
  try {
    const history: ChatTurn[] = gameQueries.listMessages(userId, 16)
      .filter((m): m is GameMessage & { role: 'player' | 'avatar' } => m.role !== 'system')
      .map(m => ({ role: m.role, text: m.text }));
    // The player's new message is already stored by the route; make sure it's last.
    if (!history.length || history[history.length - 1].text !== playerText) history.push({ role: 'player', text: playerText });
    const system = buildChatSystemPrompt(firstName, avatarName, av?.tagline ?? '', describeWorldForChat(userId), companionPersona(player?.avatar_id));
    const text = (await haiku(system, history)).trim().replace(/\s*—\s*/g, ', ').replace(/\s*–\s*/g, ', ').replace(/ {2,}/g, ' ');
    return text.length ? text.slice(0, 700) : fallback;
  } catch (err) {
    console.error('[game] chat reply failed:', err);
    return fallback;
  }
}

async function defaultHaiku(system: string, turns: ChatTurn[]): Promise<string> {
  const Anthropic = (await import('@anthropic-ai/sdk')).default;
  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  // Anthropic requires alternating roles starting with user; merge consecutive same-role turns.
  const messages: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  for (const t of turns) {
    const role = t.role === 'player' ? 'user' : 'assistant';
    const last = messages[messages.length - 1];
    if (last && last.role === role) last.content += `\n${t.text}`; else messages.push({ role, content: t.text });
  }
  if (!messages.length || messages[0].role !== 'user') messages.unshift({ role: 'user', content: '(hi)' });
  const res = await anthropic.messages.create({ model: 'claude-haiku-4-5-20251001', max_tokens: 220, system, messages });
  const block = res.content[0];
  return block && block.type === 'text' ? block.text : '';
}
