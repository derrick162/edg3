/**
 * Edg3 Game — the world-delta engine.
 *
 * `applyGameCallOutcome` is the ONLY thing that mutates a player's world. It is idempotent per
 * game call: the game_calls row is the anchor (status flips from 'calling' exactly once) and
 * every world item is INSERT OR IGNORE on (user, kind, item). A retried webhook, a double
 * delivery, or a crash-and-rerun all converge on the same world.
 *
 * `buildWorldState` is the read side the game page consumes.
 */
import { autoCallsPaused } from '../callsPaused';
import { proFor } from './pronouns';
import { gameQueries, userQueries, effectiveTimezone, type GameWorldItem, type GameCall, type GamePlayer } from '../db';
import {
  themeById, accessoryById, townObjectById, ambientById, avatarById, FALLBACK_THEME_ID, THEMES, WELCOME_GIFT, giftName,
  type Theme, type AvatarAccessory, type TownObject, type AmbientDef,
} from './catalog';
import { interpretAnswer, playerSideOfTranscript, type Interpretation, type InterpretContext } from './interpret';
import { ensureItemArt } from './itemArt';
import { PHOTO_ITEM_ID_BASE, questById } from './quests';
import { completeGoalsForCall } from './goals';
import { weatherMood, type SkyMood } from './skyMood';
import { gratitudeLeavesFor, type GratitudeLeaf } from './gratitude';
import { isDoorCall, applyDoorCallOutcome, mailboxState } from './door';
import { homeOnly } from './mode';
import { awardPlanetItems } from './planetAwards';
import { planetItemById, planetItemPicture, PLANET_THEME_ID } from './catalog';
import { evidenceFor } from './items';
import { resolveGoal } from './customGoals';
import { reflectionById } from './reflections';
import { todayInTz } from '../time';

export interface WorldDelta {
  avatar: AvatarAccessory | null;
  town: TownObject | null;
  ambient: AmbientDef | null;
}

/**
 * Pure: choose the next unused avatar accessory, town object and ambient for a theme, falling
 * back to the spark theme when the theme is exhausted. `owned` = item ids already in the world.
 */
/** Flip back on once accessories have fitted 3D art per avatar. */
export const AVATAR_ITEMS_ENABLED = false;

export function chooseDelta(themeId: string, owned: Set<string>): WorldDelta {
  const primary = themeById(themeId) ?? (themeById(FALLBACK_THEME_ID) as Theme);
  const spark = themeById(FALLBACK_THEME_ID) as Theme;
  const pick = <T extends { id: string }>(a: T[], b: T[]): T | null =>
    a.find(i => !owned.has(i.id)) ?? b.find(i => !owned.has(i.id)) ?? null;
  return {
    // Avatar (body-attached) items are paused: with the 3D character every accessory needs fitted
    // art, and an unseen "guitar on his back" reads as a bug. Town + ambient changes only for now.
    avatar: AVATAR_ITEMS_ENABLED ? pick(primary.avatar, spark.avatar) : null,
    // then any other theme's unfound object, so an answered call still changes the town once its own theme is used up
    town: pick(primary.town, spark.town) ?? THEMES.flatMap(t => t.town).find(i => !owned.has(i.id)) ?? null,
    // Ambient: one per theme — a repeat theme keeps its ambient (no change) rather than borrowing spark's.
    ambient: primary.ambient.find(i => !owned.has(i.id)) ?? null,
  };
}

export interface ApplyResult {
  applied: boolean;
  reason: 'answered' | 'missed' | 'already_processed' | 'no_game_call' | 'letter' | 'no_invite';
  /** set when the call was a friend's call (Milestones → a friend at your door): the letter written, if any */
  letterId?: number;
  themeId?: string;
  added?: { avatar: string | null; town: string | null; ambient: string | null };
  /** the room: the planet item this call earned (null = nothing this time) and every item written by this call's pass */
  item?: string | null;
  earned?: string[];
  /** the sky this call set for the rest of its day (weather talk, or the last-resort glow), else null */
  sky?: SkyMood | null;
  nextQuestion?: string;
}

/**
 * Called by the Vapi webhook once a game call's transcript is stored.
 * `completed` is the webhook's verdict (status 'completed' vs 'missed').
 */
export async function applyGameCallOutcome(
  briefingId: number,
  transcript: string,
  completed: boolean,
  haiku?: (prompt: string) => Promise<string>,
): Promise<ApplyResult> {
  const call = gameQueries.getCallByBriefing(briefingId);
  if (!call) return { applied: false, reason: 'no_game_call' };
  if (call.status !== 'calling') return { applied: false, reason: 'already_processed' };

  // A call to a FRIEND (Milestones → a friend at your door): the transcript becomes a letter, never a world change.
  // Same idempotency anchor (status flips once; the letter is INSERT OR IGNORE on the call id).
  if (isDoorCall(call)) {
    const r = await applyDoorCallOutcome(call, transcript, completed, haiku ? (system, user) => haiku(`${system}\n\n${user}`) : undefined);
    return { applied: r.applied, reason: r.reason, letterId: r.letterId };
  }

  const answer = playerSideOfTranscript(transcript);
  const avatarName = (() => { const p = gameQueries.getPlayer(call.user_id); return p ? avatarById(p.avatar_id)?.name : undefined; })();
  if (!completed || answer.length < 10) {
    gameQueries.setCallStatus(call.id, 'missed');
    gameQueries.recordEvent(call.user_id, 'call_missed', { trigger: call.trigger });
    return { applied: false, reason: 'missed' };
  }

  const recent = gameQueries.recentCalls(call.user_id, 30);
  const ctx: InterpretContext = {
    question: call.question_text,
    askedQuestions: recent.filter(c => c.id !== call.id).map(c => c.question_text),
    previousThemes: recent.filter(c => c.id !== call.id && c.status === 'answered' && c.theme_id).map(c => c.theme_id as string),
    avatarName,
  };
  const interp: Interpretation = await interpretAnswer(answer, ctx, haiku);

  const room = homeOnly();
  const owned = new Set(gameQueries.listItems(call.user_id).map(i => i.item_id));
  // The town's objects are only awarded when the town is on; in the room every new thing is one of Orbit's planet items
  // (awarded below, after the call goal has been credited, so a streak or total this call completes counts too).
  const delta = room ? { avatar: null, town: null, ambient: null } : chooseDelta(interp.themeId, owned);
  const note = interp.echo;
  const added = {
    avatar: delta.avatar && gameQueries.addItem(call.user_id, call.id, 'avatar', delta.avatar.id, interp.themeId, note) ? delta.avatar.id : null,
    town: delta.town && gameQueries.addItem(call.user_id, call.id, 'town', delta.town.id, interp.themeId, note) ? delta.town.id : null,
    ambient: delta.ambient && gameQueries.addItem(call.user_id, call.id, 'ambient', delta.ambient.id, interp.themeId, note) ? delta.ambient.id : null,
  };
  // Talked about the weather or the sky: the town's sky changes for the rest of the day. If nothing else changed
  // (every object found already), a warm glow still marks the call, so an answered call never leaves the town as it was.
  let sky: SkyMood | null = weatherMood(answer);
  if (!room && !sky && !added.avatar && !added.town && !added.ambient) sky = 'golden';
  if (sky) gameQueries.recordEvent(call.user_id, 'sky_change', { mood: sky, callId: call.id, date: call.call_date });
  gameQueries.setCallStatus(call.id, 'answered', interp.themeId, interp.nextQuestion);
  // style-matched sprite for the new object (generated once per catalog object, cached); never blocks the webhook
  if (added.town) void ensureItemArt(added.town).catch(() => null);
  gameQueries.recordEvent(call.user_id, 'call_answered', { trigger: call.trigger, source: interp.source });
  const done = completeGoalsForCall(call); // Home: the call goal (+ the goal this call was placed for) earns energy
  const awards = room ? awardPlanetItems(call.user_id, { id: call.id, themeId: interp.themeId, answer, echo: interp.echo, modelItem: interp.item }, done) : { callItem: null, earned: [] };
  const n = [added.avatar, added.town, added.ambient].filter(Boolean).length + awards.earned.length;
  if (n > 0) gameQueries.recordEvent(call.user_id, 'world_update_applied', { items: n });
  console.log(`[game] call ${call.id} (user ${call.user_id}) → theme=${interp.themeId} via ${interp.source}; +${n} items${room ? ` (planet: ${awards.earned.join(',') || 'nothing this time'})` : ''}`);
  return { applied: true, reason: 'answered', themeId: interp.themeId, added, item: awards.callItem, earned: awards.earned, sky, nextQuestion: interp.nextQuestion };
}

// ── read side ─────────────────────────────────────────────────────────────────────────────────

export interface WorldStateItem {
  id: number;
  /** 'item' = one of Orbit's planet items (stored as kind 'town'; never placed in the town) */
  kind: GameWorldItem['kind'] | 'item';
  itemId: string;
  themeId: string;
  name: string;
  desc: string;
  note: string | null;
  /** Planet items only: the one line that answers "why did I get this", the picture, the group, whether a call earned it. */
  because?: string;
  picture?: string;
  group?: 'explore' | 'strength' | 'connect';
  fromCall?: boolean;
  appliedAt: string;
  discovered: boolean;
  /** Town objects only: tidied off the lawn into storage (see `assignStorage`). */
  stored: boolean;
  /** Town objects only. */
  x?: number; y?: number; sprite?: string; loop?: string; interact?: string; place?: 'wall' | 'water';
  /** Avatar accessories only. */
  draw?: string;
  /** Ambient only. */
  particles?: string; bed?: string;
}

/** A town item made from the player's own photo (latest ready one per quest). */
export interface PhotoWorldItem {
  /** Town-list id: PHOTO_ITEM_ID_BASE + the submission id (never collides with game_world_items). */
  id: number;
  photoItemId: number;
  questId: string;
  name: string;
  x: number; y: number;
  mode: 'upright' | 'flat';
  stand: 'easel' | 'table';
  size: number;
  assetUrl: string;
  createdAt: string;
}

export interface WorldState {
  player: { avatarId: string; avatarName: string; callTime: string; active: boolean; /** the founder switch: no daily calls for anyone, whatever the player chose */ callsOff: boolean; createdAt: string; onboarded: boolean; energy: number; seenCallId: number | null; seenEnergy: number | null } | null;
  items: WorldStateItem[];
  photoItems: PhotoWorldItem[];
  undiscovered: number;
  calls: Array<{ id: number; date: string; question: string; status: GameCall['status']; themeId: string | null; trigger: string; /** the newest answered call only: the energy that call earned (its goals and reflection), for the after-call screen */ earned?: number }>;
  /** the sky a recent call set (talked about the weather), shown on that call's day; null = an ordinary sky */
  sky?: { mood: SkyMood; callId: number; date: string } | null;
  /** Gratitude Tree leaves: calls where the player said what they're thankful for (their words), newest first */
  gratitude?: GratitudeLeaf[];
  /** the mailbox by the front door (Milestones → a friend at your door): shown once the milestone is open; the flag is up while a letter waits */
  mailbox?: { visible: boolean; flagUp: boolean; tile: { x: number; y: number } };
  nextQuestion: string | null;
  inFlight: boolean;
  /** the call has hung up and its result is being worked out (a minute or so) */
  wrappingUp?: boolean;
}

/** Town items leave the lawn in batches of this size, once every item in the batch has been seen. */
export const STORAGE_BATCH = 3;

/**
 * Keeps the lawn from filling up: town items are grouped into batches of STORAGE_BATCH in the order they
 * were built; a complete batch whose every item the player has already found moves into storage (still
 * listed in the Storage panel, no longer placed in town). Avatar and ambient items are never stored.
 */
export function assignStorage<T extends { kind: string; discovered: boolean }>(items: T[]): Array<T & { stored: boolean }> {
  const town = items.filter(i => i.kind === 'town');
  const stored = new Set<T>();
  for (let b = 0; b + STORAGE_BATCH <= town.length; b += STORAGE_BATCH) {
    const batch = town.slice(b, b + STORAGE_BATCH);
    if (batch.every(i => i.discovered)) batch.forEach(i => stored.add(i));
  }
  // today's item (the newest) always stays on the lawn, even when it completes a batch: the player should still see it
  if (town.length) stored.delete(town[town.length - 1]);
  return items.map(i => ({ ...i, stored: stored.has(i) }));
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (d: string) => { const [, m, day] = d.split('-').map(Number); return m && day ? `${MONTHS[m - 1]} ${day}` : d; };

/** The player's local date (YYYY-MM-DD) of a row's applied_at (SQLite UTC, "YYYY-MM-DD HH:MM:SS"). */
export function localDateOf(appliedAt: string, timeZone: string): string {
  const at = new Date(`${appliedAt.trim().replace(' ', 'T')}${/[zZ]|[+-]\d\d:?\d\d$/.test(appliedAt) ? '' : 'Z'}`);
  if (Number.isNaN(at.getTime())) return appliedAt.slice(0, 10);
  try { return todayInTz(timeZone, at); } catch { return appliedAt.slice(0, 10); }
}

/**
 * A goal- or reflection-earned item's card names what really earned it, on or before the day it arrived:
 * "Because you looked after your space. You ticked "Make my bed" on Dec 2." (Derrick, 2026-12-03: items arrive one at a time,
 * so an item can come days after the goal that earned it.) When what earned it came before the day it arrived, the card
 * says so plainly, so a catch-up never reads as the reward for what the player just did: "Because you took a quiet moment.
 * Something from earlier: you did the "Work cooldown" reflection on Dec 2."
 */
export function earnedBecause(userId: number, itemId: string, because: string, appliedAt: string, log: ReadonlyArray<{ date: string; goal_id: string }>, timeZone = 'UTC'): string {
  const arrived = localDateOf(appliedAt, timeZone);
  const ev = evidenceFor(itemId, log.filter(r => r.date <= arrived));
  if (!ev) return because;
  let did: string | null = null;
  if (ev.goalId.startsWith('reflection:')) {
    const r = reflectionById(ev.goalId.slice('reflection:'.length));
    if (r) did = `you did the "${r.title}" reflection on ${shortDate(ev.date)}`;
  } else {
    const g = resolveGoal(userId, ev.goalId, true);
    // only tap goals are ticked; a call goal is done by taking its call, a photo goal by taking the photo (copy check 2026-12-17)
    if (g) did = `${g.kind === 'call' ? 'you took the call for' : g.kind === 'photo' ? 'you took a photo for' : 'you ticked'} "${g.text}" on ${shortDate(ev.date)}`;
  }
  if (!did) return because;
  return ev.date < arrived ? `${because} Something from earlier: ${did}.` : `${because} ${did[0].toUpperCase()}${did.slice(1)}.`;
}

/**
 * The energy one call earned: the goals and the reflection logged against it. The after-call screen used to count up from
 * the energy shown after the call before, so goals ticked in between read as this call's (copy check 2026-12-17).
 */
export function energyFromCall(userId: number, call: Pick<GameCall, 'id' | 'call_date'>): number {
  return gameQueries.goalLogFor(userId, call.call_date).filter(r => r.source === 'call' && r.ref_id === call.id).reduce((n, r) => {
    if (r.goal_id.startsWith('reflection:')) return n + (reflectionById(r.goal_id.slice('reflection:'.length))?.energy ?? 0);
    return n + (resolveGoal(userId, r.goal_id, true)?.energy ?? 0);   // a friend's letter is logged under its own id and resolves to nothing
  }, 0);
}

export function buildWorldState(userId: number): WorldState {
  const player: GamePlayer | undefined = gameQueries.getPlayer(userId);
  if (!player) return { player: null, items: [], photoItems: [], undiscovered: 0, calls: [], nextQuestion: null, inFlight: false };

  const rows = gameQueries.listItems(userId);
  let log: Array<{ date: string; goal_id: string }> | null = null;
  const goalLog = () => (log ??= gameQueries.goalLogAll(userId, 5000).map(r => ({ date: r.date, goal_id: r.goal_id })));
  let tz: string | null = null;
  const timeZone = () => (tz ??= (() => { const u = userQueries.findById(userId); return u ? effectiveTimezone(u) : 'UTC'; })());
  // the welcome gift is named for the player ("A gift for Derrick"); the 3D tag and the card both read from this name
  const firstName = rows.some(r => r.item_id === WELCOME_GIFT.id) ? ((userQueries.findById(userId)?.name ?? '').split(' ')[0] || 'you') : '';
  const items: WorldStateItem[] = assignStorage(rows.filter(r => AVATAR_ITEMS_ENABLED || r.kind !== 'avatar').flatMap((row): WorldStateItem[] => {
    const base = { id: row.id, kind: row.kind, itemId: row.item_id, themeId: row.theme_id, note: row.note, appliedAt: row.applied_at, discovered: !!row.discovered_at, stored: false };
    const planet = planetItemById(row.item_id);
    if (planet) return [{ ...base, kind: 'item', themeId: PLANET_THEME_ID, name: planet.name, desc: proFor(planet.does, player.avatar_id), because: row.game_call_id !== null ? proFor(planet.because, player.avatar_id) : earnedBecause(userId, planet.id, proFor(planet.because, player.avatar_id), row.applied_at, goalLog(), timeZone()), picture: planetItemPicture(planet.id), group: planet.group, fromCall: row.game_call_id !== null }];
    if (row.kind === 'town') {
      const o = townObjectById(row.item_id); if (!o) return [];
      return [{ ...base, name: o.id === WELCOME_GIFT.id ? giftName(firstName) : o.name, desc: o.desc, x: o.x, y: o.y, sprite: o.sprite, loop: o.loop, interact: o.interact, place: o.place }];
    }
    if (row.kind === 'avatar') {
      const a = accessoryById(row.item_id); if (!a) return [];
      return [{ ...base, name: a.name, desc: a.desc, draw: a.draw }];
    }
    const am = ambientById(row.item_id); if (!am) return [];
    return [{ ...base, name: am.name, desc: am.desc, particles: am.particles, bed: am.bed }];
  }));

  const seenQuests = new Set<string>();
  const photoItems: PhotoWorldItem[] = [];
  for (const p of gameQueries.listPhotoItems(userId)) { // newest first: the latest ready item per quest is the one on the stand
    if (p.status !== 'ready' || seenQuests.has(p.quest_id)) continue;
    const q = questById(p.quest_id); if (!q) continue;
    seenQuests.add(p.quest_id);
    photoItems.push({ id: PHOTO_ITEM_ID_BASE + p.id, photoItemId: p.id, questId: q.id, name: q.title, x: p.tile_x, y: p.tile_y, mode: q.placement.mode, stand: q.placement.stand, size: q.placement.size, assetUrl: `/api/game/quests/items/${p.id}/asset`, createdAt: p.created_at });
  }

  const calls = gameQueries.recentCalls(userId, 14);
  const lastAnswered = calls.find(c => c.status === 'answered');
  return {
    player: {
      avatarId: player.avatar_id,
      avatarName: avatarById(player.avatar_id)?.name ?? 'You',
      callTime: player.call_time,
      active: !!player.active,
      callsOff: autoCallsPaused(),
      createdAt: player.created_at,
      onboarded: !!player.onboarded_at,
      energy: player.energy ?? 0,
      seenCallId: player.seen_call_id ?? null,
      seenEnergy: player.seen_energy ?? null,
    },
    items,
    photoItems,
    undiscovered: items.filter(i => !i.discovered).length,
    calls: calls.map(c => ({ id: c.id, date: c.call_date, question: c.question_text, status: c.status, themeId: c.theme_id, trigger: c.trigger, ...(c.id === lastAnswered?.id ? { earned: energyFromCall(userId, c) } : {}) })),
    nextQuestion: lastAnswered?.next_question ?? null,
    inFlight: !!gameQueries.inFlightCall(userId),
    wrappingUp: gameQueries.wrappingUpCall(userId),
    sky: skyFor(userId),
    gratitude: gratitudeLeavesFor(userId),
    mailbox: mailboxState(userId),
  };
}

/** The sky the newest sky-changing call set: `date` is that call's local date (the client shows it only on that day). */
function skyFor(userId: number): WorldState['sky'] {
  const e = gameQueries.lastEventOfType(userId, 'sky_change');
  const m = e?.meta; if (!m) return null;
  const mood = m.mood; if (mood !== 'bright' && mood !== 'starry' && mood !== 'golden') return null;
  return { mood, callId: Number(m.callId) || 0, date: String(m.date ?? '') };
}
