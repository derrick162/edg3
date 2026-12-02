/**
 * Zone3 — the garden (Milestones → "Your garden opens"). A raised bed beside the player's home.
 * Planting saves one timestamp; the bed then grows one frame per elapsed 24 h from that moment
 * (Day 1 at planting … Day 10 after nine full days, then stays in bloom). The stage is always
 * computed from the timestamp, so it grows between visits and reloads at the right frame.
 * The pure parts (stageFor, frameUrl) are client-safe; the rest touches the DB.
 */
import { gameQueries, userQueries } from '../db';
import { avatarById, companionPersona } from './catalog';

import { GARDEN_DAYS, GARDEN_TILE, stageFor } from './gardenStage';
export { GARDEN_DAYS, GARDEN_TILE, frameUrl, stageFor } from './gardenStage';

export interface GardenView { unlocked: boolean; plantedAt: string | null; stage: number; note: string | null; voiceUrl: string | null; tile: { x: number; y: number } }

export function gardenFor(userId: number, now: Date = new Date()): GardenView {
  const unlocked = gameQueries.milestonesUnlocked(userId).some(r => r.milestone_id === 'garden');
  const g = gameQueries.getGarden(userId);
  return { unlocked, plantedAt: g?.planted_at ?? null, stage: stageFor(g?.planted_at, now), note: g?.note ?? null, voiceUrl: g?.planted_at && process.env.ELEVENLABS_API_KEY ? '/api/game/garden/voice' : null, tile: GARDEN_TILE };
}

export type Reflector = (system: string, user: string) => Promise<string>;

/** The companion's note for the garden: what it stands for, drawn from what the player has said on calls. */
export function buildGardenPrompt(firstName: string, avatarName: string, saidOnCalls: string[], persona = ''): { system: string; user: string } {
  const system = `You are ${avatarName}, ${firstName}'s companion who lives in their small town (the Zone3 game).${persona ? ` ${persona}` : ''} You speak out loud, warmly, in the first person, like a close friend thinking aloud. Never mention games, items, points, mechanics or "unlocking". No advice lists. 3 to 4 short sentences, at most 80 words, plain spoken English, no dashes.`;
  const said = saidOnCalls.length ? `Things ${firstName} has told you on your calls, most recent first:\n${saidOnCalls.slice(0, 6).map(s => `- "${s}"`).join('\n')}` : `${firstName} has not said much on calls yet.`;
  const user = `${firstName} just planted a small garden beside their home. ${said}
Say what this garden means, tied to one or two of those things if they fit (what is growing in ${firstName}'s life, what needs tending, what takes time). Then end with exactly this sentence: "Watch the garden grow every day."`;
  return { system, user };
}

export function fallbackGardenNote(firstName: string): string {
  return `A garden is the slow kind of promise, ${firstName}. Nothing happens the day you plant it, and then one morning it is simply there. I think that is how most of the good things you have told me about work too. Watch the garden grow every day.`;
}

export type PlantResult = { ok: true; created: boolean; garden: GardenView } | { ok: false; error: string };

/** Plant the garden (needs the milestone). Idempotent: a second plant keeps the first timestamp and note. */
export async function plantGarden(userId: number, reflect?: Reflector): Promise<PlantResult> {
  const before = gardenFor(userId);
  if (!before.unlocked) return { ok: false, error: 'Your garden has not opened yet. Open it under Milestones.' };
  if (before.plantedAt) return { ok: true, created: false, garden: before };
  gameQueries.plantGarden(userId);
  const user = userQueries.findById(userId);
  const firstName = (user?.name ?? '').split(' ')[0] || 'friend';
  const player = gameQueries.getPlayer(userId);
  const avatarName = (player && avatarById(player.avatar_id)?.name) || 'your companion';
  const said = gameQueries.listItems(userId).map(i => i.note).filter((n): n is string => !!n).reverse();
  let note = fallbackGardenNote(firstName);
  const model = reflect ?? (process.env.ANTHROPIC_API_KEY ? defaultReflector : null);
  if (model) {
    try {
      const { system, user: u } = buildGardenPrompt(firstName, avatarName, said, companionPersona(player?.avatar_id));
      const out = (await model(system, u)).trim().replace(/\s*—\s*/g, ', ').replace(/\s*–\s*/g, ', ').replace(/ {2,}/g, ' ');
      if (out.length > 20) note = out.slice(0, 600);
    } catch (e) { console.warn('[game] garden note failed:', e instanceof Error ? e.message : e); }
  }
  gameQueries.setGardenNote(userId, note);
  gameQueries.recordEvent(userId, 'garden_planted', {});
  return { ok: true, created: true, garden: gardenFor(userId) };
}

async function defaultReflector(system: string, user: string): Promise<string> {
  const Anthropic = (await import('@anthropic-ai/sdk')).default;
  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const res = await anthropic.messages.create({ model: 'claude-haiku-4-5-20251001', max_tokens: 220, system, messages: [{ role: 'user', content: user }] });
  const block = res.content[0];
  return block && block.type === 'text' ? block.text : '';
}
