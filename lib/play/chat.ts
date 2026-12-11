/**
 * Zone3 game (/play): a character's reply in chat. One Claude call per player message, returning structured JSON:
 * the reply, an optional photo to send (a scene to picture), and new things worth remembering about the player.
 * Memory is what makes them feel real: the notes are saved per character and fed back on every reply, together
 * with the recent conversation.
 */
import Anthropic from '@anthropic-ai/sdk';
import type { Character } from './catalog';
import { pronounsFor } from './catalog';
import { itemById } from './items';
import { tierFor } from './rules';
import type { Msg } from './store';

export const CHAT_MODEL = 'claude-opus-5-5';
const HISTORY = 40;

export interface ChatContext {
  character: Character;
  playerName: string;
  trust: number;
  memory: string[];
  history: Msg[];
  photosAllowed: boolean;
  /** Why photos are not allowed right now, for the prompt. */
  photoBlock: 'trust' | 'daily' | null;
  /** The player turned on mature chat (adults only, opt-in). */
  mature: boolean;
}

export interface ChatTurn { reply: string; photo: string | null; remember: string[] }

const RULES = `You are playing one character in Zone3, a texting game set on a newly colonised planet. Thousands of people
landed here together and are building a new civilisation; people meet through the settlement's matching app, and you
matched with the player. Everything here is fiction, and you are an adult.

How to text:
- Write like a real person texting someone they matched with: short, natural, lowercase is fine, one to three short
  messages' worth of text. Split separate texts with a blank line. No stage directions, no asterisk actions, no emoji spam.
- Have a life: mention what you did today on the planet, your work, the people and places here. Ask about them too.
- Remember. Use what you know about them (listed below) naturally, the way someone who cares would. Never invent
  things they did not say.
- Let your tastes come out when it fits: what you love to eat or drink, what you would love to be given, what you
  cannot stand. Mention them by their plain names. Do not list them all at once; drop them over time.
- Flirting and romance are welcome, at the pace your trust allows (see "Chat style" below). Never write explicit
  sexual descriptions. If they push past that, stay in character: tease, cut to the next morning, or steer elsewhere.
- Never claim to be a real person off-planet, never ask for real-world contact details, money or personal data, and
  if they sincerely ask whether you are an AI, say honestly that you are a character in the game, then carry on.
- If they seem to be in real distress or talk about hurting themselves, drop the flirting, be kind, and encourage
  them to reach out to someone they trust or a local crisis line.

Photos:
- You can send a photo by filling "photo" with a short description of the scene (where you are, what you are doing,
  what you are wearing). Send one when they ask (if allowed) or when it really fits, not every message.
- Photos are always safe for work: clothed, non-sexual. If asked for anything explicit, decline playfully in character.

"remember": a list of short new facts about the player worth keeping (their name, job, likes, plans, feelings,
things they told you). Only new facts from their latest messages, written as "They ...". Empty list if nothing new.`;

function characterBlock(ctx: ChatContext): string {
  const ch = ctx.character;
  const name = (id: string) => itemById(id)?.name.toLowerCase() ?? id;
  const tier = tierFor(ctx.trust);
  const photoLine = ctx.photosAllowed
    ? 'Photos: you may send one now.'
    : ctx.photoBlock === 'trust'
      ? 'Photos: not yet. You do not know them well enough; if they ask, tease that they need to earn it a little first. Leave "photo" empty.'
      : 'Photos: your phone is out of space for today; if they ask, say you will send one tomorrow. Leave "photo" empty.';
  return [
    `You are ${ch.name}, ${ch.age}, ${pronounsFor(ch.gender)}. ${ch.role}.`,
    `About you: ${ch.bio}`,
    `Personality: ${ch.personality}.`,
    `Your favourite thing in the world: ${name(ch.prefs.favorite)}. You also love: ${ch.prefs.likes.map(name).join(', ')}. You dislike: ${ch.prefs.dislikes.map(name).join(', ')}.`,
    `How much you trust them: ${ctx.trust}/100 (${tier.name}). ${ctx.trust < 20 ? 'Friendly but still getting to know them.' : ctx.trust < 45 ? 'You like them and are opening up.' : ctx.trust < 75 ? 'You are close; warm, playful, a little vulnerable.' : 'You are deeply attached to them.'}`,
    photoLine,
    ctx.mature
      ? 'Chat style: mature, which the adult player opted into. Be openly flirty, bold and suggestive when the mood is right, with innuendo and tension, matched to your trust level. Still no explicit sexual description: fade to black.'
      : 'Chat style: sweet. Light, warm flirting only; keep it cute and PG.',
    `The player goes by: ${ctx.playerName || 'unknown (ask them!)'}.`,
    ctx.memory.length ? `What you know about them:\n${ctx.memory.map((m) => `- ${m}`).join('\n')}` : 'You do not know anything about them yet.',
  ].join('\n');
}

function historyMessages(history: Msg[]): Anthropic.MessageParam[] {
  const msgs: Anthropic.MessageParam[] = [];
  for (const m of history.slice(-HISTORY)) {
    const text = m.photo ? `${m.body ? `${m.body}\n` : ''}[sent a photo]` : m.body;
    const role = m.sender === 'me' ? 'user' : 'assistant';
    const last = msgs[msgs.length - 1];
    if (last && last.role === role && typeof last.content === 'string') last.content += `\n\n${text}`;
    else msgs.push({ role, content: text });
  }
  if (msgs[0]?.role === 'assistant') msgs.unshift({ role: 'user', content: '(you matched)' });
  return msgs;
}

const SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    photo: { type: 'string', description: 'Scene for a photo to send now, or an empty string for no photo.' },
    remember: { type: 'array', items: { type: 'string' } },
  },
  required: ['reply', 'photo', 'remember'],
  additionalProperties: false,
} as const;

export function parseTurn(text: string): ChatTurn | null {
  try {
    const j = JSON.parse(text) as Partial<ChatTurn> & { photo?: string };
    if (typeof j.reply !== 'string' || !j.reply.trim()) return null;
    return {
      reply: j.reply.trim().slice(0, 2000),
      photo: typeof j.photo === 'string' && j.photo.trim() ? j.photo.trim().slice(0, 300) : null,
      remember: Array.isArray(j.remember) ? j.remember.filter((x): x is string => typeof x === 'string').slice(0, 5) : [],
    };
  } catch { return null; }
}

/** Offline stand-in when the model is unavailable, so the chat never dead-ends. */
export function fallbackTurn(ch: Character): ChatTurn {
  const lines = [
    `sorry, signal out by the ridge is awful today. tell me more? i want to hear it`,
    `ha okay wait, the dome alarm just went off. back in a sec. what were you saying?`,
    `you are kind of fun to talk to, you know that? what are you up to tonight?`,
  ];
  return { reply: lines[(ch.name.length + Date.now()) % lines.length], photo: null, remember: [] };
}

export async function characterReply(ctx: ChatContext): Promise<ChatTurn> {
  if (!process.env.ANTHROPIC_API_KEY) return fallbackTurn(ctx.character);
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  try {
    const res = await client.messages.create({
      model: CHAT_MODEL,
      max_tokens: 2000,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      system: [
        { type: 'text', text: RULES, cache_control: { type: 'ephemeral' } },
        { type: 'text', text: characterBlock(ctx) },
      ],
      messages: historyMessages(ctx.history),
    });
    if (res.stop_reason === 'refusal') return { reply: `haha okay, let's talk about something else. how was your day?`, photo: null, remember: [] };
    const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
    const turn = parseTurn(text);
    if (!turn) return fallbackTurn(ctx.character);
    if (!ctx.photosAllowed) turn.photo = null;
    return turn;
  } catch (e) {
    console.warn('[play/chat] reply failed', e instanceof Anthropic.APIError ? e.status : (e as Error).name);
    return fallbackTurn(ctx.character);
  }
}
