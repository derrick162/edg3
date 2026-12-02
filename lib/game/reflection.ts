/**
 * Zone3 — the avatar's reflection on a new item. When the player opens an item's card ("Warm Embers",
 * "Record player"…), the avatar says, in its own voice, what the thing means: tied to what the player
 * said on the call ("Because you said piano reminds me of my mom…"), its symbolism, and one thought to
 * carry into the day. Text comes from Haiku once per item and is cached (encrypted) on the item row;
 * audio comes from ElevenLabs when a key is set (cached on the row too), else the page uses the
 * device's speech voice.
 */
import { gameQueries, userQueries } from '../db';
import { companionVoice } from './calls';
import { avatarById, townObjectById, ambientById, accessoryById, companionPersona } from './catalog';

export const REFLECTION_MAX_CHARS = 420;

/** Model seam: (system, user) → text. Tests inject their own. */
export type Reflector = (system: string, user: string) => Promise<string>;

async function defaultReflector(system: string, user: string): Promise<string> {
  const Anthropic = (await import('@anthropic-ai/sdk')).default;
  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const res = await anthropic.messages.create({ model: 'claude-haiku-4-5-20251001', max_tokens: 200, system, messages: [{ role: 'user', content: user }] });
  const block = res.content[0];
  return block && block.type === 'text' ? block.text : '';
}

export function buildReflectionPrompt(firstName: string, avatarName: string, item: { name: string; desc: string; note: string | null; kind: string }, persona = ''): { system: string; user: string } {
  const system = `You are ${avatarName}, ${firstName}'s character who lives in their small town (the Zone3 game).${persona ? ` ${persona}` : ''} You speak out loud, warmly, in the first person, like a close friend thinking aloud. Never mention games, items, points, mechanics, "unlocking" or that something was "added". Never give advice lists. 2 to 3 short sentences, at most 60 words, plain spoken English, no dashes.`;
  const because = item.note ? `On the last call ${firstName} said: "${item.note}".` : `${firstName} told you something on the last call that led to this.`;
  const user = `Something new appeared ${item.kind === 'ambient' ? 'in the air over the town' : 'in the town'}: "${item.name}" (${item.desc}). ${because}
Say what this means to you. Open casually, like a friend bringing it back up: "Hey, you said" and then ${firstName}'s own words, lightly, in your voice (not a formal quote). Then name the feeling or memory underneath it, offer one line of symbolism (what ${item.name.toLowerCase()} stands for), and end with one gentle thought or question ${firstName} can carry into today.
On the very last line, write BUTTON: followed by two to four words ${firstName} might say back to you after hearing this (for example "That was inspiring", "I needed that", "Okay, I will try"), no quotes.`;
  return { system, user };
}

/** The reflection column holds the spoken text and, after this marker, the button label the player answers with. */
const BUTTON_MARK = '\n§BUTTON§';
export function splitReflection(stored: string): { text: string; button: string | null } {
  const i = stored.indexOf(BUTTON_MARK);
  return i < 0 ? { text: stored, button: null } : { text: stored.slice(0, i), button: stored.slice(i + BUTTON_MARK.length).trim() || null };
}
/** Pull the trailing "BUTTON: …" line out of a model reply. */
export function parseReflectionReply(raw: string): { text: string; button: string | null } {
  const m = /\n\s*BUTTON:\s*(.+)\s*$/i.exec(raw);
  if (!m) return { text: raw.trim(), button: null };
  const button = m[1].replace(/^["'“”]+|["'“”.!]+$/g, '').trim().slice(0, 32);
  return { text: raw.slice(0, m.index).trim(), button: button || null };
}

export function fallbackReflection(firstName: string, item: { name: string; desc: string; note: string | null }): string {
  const because = item.note ? `Because you said "${item.note}", ` : `Because of what you told me, `;
  return `${because}${item.name.toLowerCase()} showed up here. ${item.desc} I think it is a small way of keeping that close, ${firstName}. What would it take to give it a little more room today?`;
}

/** The reflection text for one of the player's items (cached after the first call). */
export async function reflectionFor(userId: number, itemRowId: number, reflect: Reflector = defaultReflector): Promise<{ text: string; button: string | null; cached: boolean } | null> {
  const row = gameQueries.getItemRow(userId, itemRowId);
  if (!row) return null;
  if (row.reflection) return { ...splitReflection(row.reflection), cached: true };
  const def = row.kind === 'town' ? townObjectById(row.item_id) : row.kind === 'ambient' ? ambientById(row.item_id) : accessoryById(row.item_id);
  if (!def) return null;
  const item = { name: def.name, desc: def.desc, note: row.note, kind: row.kind };
  const user = userQueries.findById(userId);
  const firstName = (user?.name ?? '').split(' ')[0] || 'friend';
  const player = gameQueries.getPlayer(userId);
  const avatarName = (player && avatarById(player.avatar_id)?.name) || 'your avatar';
  let text = fallbackReflection(firstName, item); let button: string | null = null;
  if (process.env.ANTHROPIC_API_KEY || reflect !== defaultReflector) {
    try {
      const { system, user: u } = buildReflectionPrompt(firstName, avatarName, item, companionPersona(player?.avatar_id));
      const parsed = parseReflectionReply(await reflect(system, u));
      const out = parsed.text.replace(/\s*—\s*/g, ', ').replace(/\s*–\s*/g, ', ').replace(/ {2,}/g, ' ');
      if (out.length > 20) { text = out.slice(0, REFLECTION_MAX_CHARS); button = parsed.button; }
    } catch (e) { console.warn('[game] reflection failed:', e instanceof Error ? e.message : e); }
  }
  gameQueries.setItemReflection(userId, itemRowId, button ? `${text}${BUTTON_MARK}${button}` : text);
  return { text, button, cached: false };
}

const ELEVEN_URL = 'https://api.elevenlabs.io/v1/text-to-speech';

export function voiceAvailable(): boolean { return !!process.env.ELEVENLABS_API_KEY; }

/** ElevenLabs TTS in the companion's voice (GAME_VOICE_ID, default = Vinyl's call voice, VOICES_11LABS.vinyl). mp3 bytes or null. */
export async function synthesizeVoice(text: string, avatarId: string | null = null): Promise<Buffer | null> {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return null;
  const voiceId = process.env.GAME_VOICE_ID || companionVoice(avatarId).voiceId; // the same ElevenLabs voice this companion's calls use
  const res = await fetch(`${ELEVEN_URL}/${voiceId}?output_format=mp3_44100_64`, {
    method: 'POST', headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text, model_id: 'eleven_turbo_v2_5', voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.3 } }),
  });
  if (!res.ok) { console.warn(`[game] elevenlabs ${res.status}: ${(await res.text()).slice(0, 160)}`); return null; }
  return Buffer.from(await res.arrayBuffer());
}

/** Cached audio for the item's reflection (owner-scoped). */
export async function voiceFor(userId: number, itemRowId: number): Promise<{ bytes: Buffer; mime: string } | null> {
  const cached = gameQueries.getItemVoice(userId, itemRowId);
  if (cached) return { bytes: cached, mime: 'audio/mpeg' };
  if (!voiceAvailable()) return null;
  const r = await reflectionFor(userId, itemRowId);
  if (!r) return null;
  const bytes = await synthesizeVoice(r.text, gameQueries.getPlayer(userId)?.avatar_id ?? null);
  if (!bytes) return null;
  gameQueries.setItemVoice(userId, itemRowId, bytes);
  return { bytes, mime: 'audio/mpeg' };
}
