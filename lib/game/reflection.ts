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
import { avatarById, townObjectById, ambientById, accessoryById, companionPersona, planetItemById, type PlanetItem } from './catalog';
import { place } from './mode';
import { pro, proFor, pronounsFor, FIRST_PERSON } from './pronouns';

export const REFLECTION_MAX_CHARS = 600;

/**
 * End the reflection at its last full sentence within `max` characters (it used to be chopped mid-word at 420:
 * "So I guess I'm wondering: what's one th", Derrick 2026-12-02). Falls back to the last whole word + "…".
 */
export function trimToSentence(text: string, max = REFLECTION_MAX_CHARS): string {
  const t = text.trim();
  if (t.length <= max && /[.!?…"”')]$/.test(t)) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '), /[.!?]$/.test(cut) ? cut.length - 1 : -1);
  if (end > 15) return cut.slice(0, end + 1).trim();
  return cut.replace(/\s+\S*$/, '').trim() + '…';
}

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
  const system = `You are ${avatarName}, ${firstName}'s ${place('character who lives in their small town (the Zone3 game)', 'guide who lives in their quiet room by the sea (Zone3)')}.${persona ? ` ${persona}` : ''} You speak out loud, warmly, in the first person, like a close friend thinking aloud. Never mention games, items, points, mechanics, "unlocking" or that something was "added". Never give advice lists. 2 to 3 short sentences, at most 60 words, plain spoken English, no dashes.`;
  const because = item.note ? `On the last call ${firstName} said: "${item.note}".` : `${firstName} told you something on the last call that led to this.`;
  const user = `Something new appeared ${item.kind === 'ambient' ? place('in the air over the town', 'in the air outside the window') : place('in the town', 'in the room')}: "${item.name}" (${item.desc}). ${because}
Say what this means to you. Open casually, like a friend bringing it back up: "Hey, you said" and then ${firstName}'s own words, lightly, in your voice (not a formal quote). Then name the feeling or memory underneath it, offer one line of symbolism (what ${item.name.toLowerCase()} stands for), and end with one gentle thought or question ${firstName} can carry into today.
On the very last line, write BUTTON: followed by two to four words ${firstName} might say back to you after hearing this (for example "That was inspiring", "I needed that", "Okay, I will try"), no quotes.`;
  return { system, user };
}

/**
 * The room: Orbit's spoken note on one of her planet items. She has just landed on a new planet and the room is her first
 * shelter; the item is something she now has for going out there. The note is about what she can do with it, tied to what
 * the player did or said, never about where it stands in the room.
 */
/** What each group of items does for her (Derrick, 2026-12-03: every item is for the guide; a connect item lets her meet others). */
export const PLANET_GROUP_SENSE: Record<PlanetItem['group'], string> = {
  explore: 'it lets you go further out and see more of this planet',
  strength: 'it keeps you strong and steady out there',
  connect: 'it helps you meet the others who live on this planet and spend time with them',
};
/** The fallback note's own first-person line per group (an item's `does` is written about the guide, so it cannot be said as "I"). */
export const PLANET_GROUP_NOW: Record<PlanetItem['group'], string> = {
  explore: 'Now I can go a little further out and see more of this planet.',
  strength: 'Now I can keep going out there a little longer.',
  connect: 'Now I can meet a few more of the others out here.',
};
/** The card's reply button for a planet item: fixed and plain (a model-written label read "Tell him I called"). */
export const PLANET_REPLY: Record<PlanetItem['group'], string> = { explore: 'Go and explore', strength: 'Proud of you', connect: 'Go say hello' };

export function buildPlanetReflectionPrompt(firstName: string, avatarName: string, item: PlanetItem, note: string | null, persona = '', avatarId: string | null = null): { system: string; user: string } {
  const system = `You are ${avatarName}, ${firstName}'s guide. You landed alone on a new planet: a calm coast, a quiet room by the sea as your first shelter, and most of what is beyond it still unexplored, with others living out there you have not met yet. What ${firstName} does and says in their real life gives you the things you need out there: to explore, to get stronger, and to meet the others. Every one of those things is yours, for your life on this planet, not ${firstName}'s.${persona ? ` ${persona}` : ''} You speak out loud, warmly, in the first person, like a close friend thinking aloud. Never mention games, items as items, points, mechanics, "unlocking" or "earning". Never give advice lists. 2 to 3 short sentences, at most 60 words, plain spoken English, no dashes.`;
  const why = note ? `It came from what ${firstName} said on the last call: "${note}". Those are their exact words and may be cut off where they end in "…": never guess the rest, never add a feeling or a meaning they did not say.` : `It came from something ${firstName} did. Their card says, speaking to them: "${proFor(item.because, avatarId)}" (so "you" there means ${firstName}, and "${pronounsFor(avatarId).him}" means you, ${avatarName}). Say it back to them in your own voice: "you ... me", for example "you told me about someone you love".`;
  const user = `You now have a ${item.name.toLowerCase()}. ${proFor(item.does, avatarId)} For you, ${PLANET_GROUP_SENSE[item.group]}. ${why}
Open casually, like a friend bringing it back up: ${note ? `"Hey, you said" and then what ${firstName} said, lightly and accurately, in your voice (not a formal quote)` : `name what ${firstName} did, lightly, in your voice`}, and thank them in a few words for what it gave you. Then say what YOU can now do out there because of it, in the first person: "Now I can..." or "Now when..., I can...". Never say "you can" about what the thing lets you do; it is yours, not theirs. End with one short warm thought for ${firstName}'s day, not a question about their life. Do not describe where the thing is in the room.`;
  return { system, user };
}

export function fallbackPlanetReflection(firstName: string, item: PlanetItem, note: string | null): string {
  const why = note ? `You said "${note}", and that gave me this.` : `${pro(item.because, FIRST_PERSON)} That gave me this.`;
  return `I have a ${item.name.toLowerCase()} now, ${firstName}. ${why} ${PLANET_GROUP_NOW[item.group]} The coast is a little less far away today. Thank you.`;
}

/** The reflection column holds the spoken text and, after this marker, the button label the player answers with. */
const BUTTON_MARK = '\n§BUTTON§';
/** A planet item's note written with the first-person prompt (2026-12-03); older ones are written again on next open. */
const PLANET_NOTE_V2 = '\n§p2§';
export function splitReflection(stored: string): { text: string; button: string | null } {
  stored = stored.replace(PLANET_NOTE_V2, '');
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

// one reflection per item, ever: the card can open twice at once (reveal + "Show me"), and two parallel writes made
// the screen show one version while the voice read the other (Derrick, 2026-12-02: "the audio doesn't match the text")
const writing = new Map<string, Promise<{ text: string; button: string | null; cached: boolean } | null>>();

/** The reflection text for one of the player's items (cached after the first call). */
export async function reflectionFor(userId: number, itemRowId: number, reflect: Reflector = defaultReflector): Promise<{ text: string; button: string | null; cached: boolean } | null> {
  const key = `${userId}:${itemRowId}`;
  const busy = writing.get(key); if (busy) return busy;
  const p = reflectionOnce(userId, itemRowId, reflect).finally(() => writing.delete(key));
  writing.set(key, p);
  return p;
}

async function reflectionOnce(userId: number, itemRowId: number, reflect: Reflector): Promise<{ text: string; button: string | null; cached: boolean } | null> {
  const row = gameQueries.getItemRow(userId, itemRowId);
  if (!row) return null;
  const planetRow = planetItemById(row.item_id);
  // a planet item's note from before the first-person prompt ("you can actually sit with them") is written again once
  if (row.reflection && planetRow && !row.reflection.includes(PLANET_NOTE_V2)) { gameQueries.setItemReflection(userId, itemRowId, null); gameQueries.setItemVoice(userId, itemRowId, null); row.reflection = null; }
  if (row.reflection) {
    const saved = splitReflection(row.reflection);
    if (planetRow) return { text: saved.text, button: PLANET_REPLY[planetRow.group], cached: true };
    // repair an older reflection that was chopped mid-word: end it at its last full sentence, and drop the clip of
    // the chopped version so the voice is made again from the repaired text
    const fixed = trimToSentence(saved.text);
    if (fixed !== saved.text) { gameQueries.setItemReflection(userId, itemRowId, saved.button ? `${fixed}${BUTTON_MARK}${saved.button}` : fixed); gameQueries.setItemVoice(userId, itemRowId, null); return { text: fixed, button: saved.button, cached: true }; }
    return { ...saved, cached: true };
  }
  const planet = planetItemById(row.item_id);
  const def = planet ? null : row.kind === 'town' ? townObjectById(row.item_id) : row.kind === 'ambient' ? ambientById(row.item_id) : accessoryById(row.item_id);
  if (!planet && !def) return null;
  const item = planet ? { name: planet.name, desc: proFor(planet.does, gameQueries.getPlayer(userId)?.avatar_id), note: row.note, kind: 'item' } : { name: def!.name, desc: def!.desc, note: row.note, kind: row.kind };
  const user = userQueries.findById(userId);
  const firstName = (user?.name ?? '').split(' ')[0] || 'friend';
  const player = gameQueries.getPlayer(userId);
  const avatarName = (player && avatarById(player.avatar_id)?.name) || 'your guide';
  let text = planet ? fallbackPlanetReflection(firstName, planet, row.note) : fallbackReflection(firstName, item); let button: string | null = null;
  if (process.env.ANTHROPIC_API_KEY || reflect !== defaultReflector) {
    try {
      const { system, user: u } = planet ? buildPlanetReflectionPrompt(firstName, avatarName, planet, row.note, companionPersona(player?.avatar_id), player?.avatar_id ?? null) : buildReflectionPrompt(firstName, avatarName, item, companionPersona(player?.avatar_id));
      const parsed = parseReflectionReply(await reflect(system, u));
      const out = parsed.text.replace(/\s*—\s*/g, ', ').replace(/\s*–\s*/g, ', ').replace(/ {2,}/g, ' ');
      if (out.length > 20) { text = trimToSentence(out); button = planet ? null : parsed.button; }
    } catch (e) { console.warn('[game] reflection failed:', e instanceof Error ? e.message : e); }
  }
  if (planet) {
    gameQueries.setItemReflection(userId, itemRowId, `${text}${PLANET_NOTE_V2}`);
    return { text, button: PLANET_REPLY[planet.group], cached: false };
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
