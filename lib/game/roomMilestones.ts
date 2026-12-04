/**
 * Zone3 room — Milestones (Derrick, 2026-12-03: "add milestones back... new milestones, given we've removed the whole
 * town concept"). The town's first-month path (lib/game/milestones.ts) stays for the parked town. In the room, Milestones
 * is a record of the big firsts with Orbit and a few longer ones, each ticked automatically from what the player has
 * actually done, with the day it happened. Nothing here is bought or spent; nothing promises a thing that is not built.
 */
import { gameQueries, userQueries, effectiveTimezone } from '../db';
import { planetItemById } from './catalog';
import { pro, pronounsFor } from './pronouns';
import { daysTogether } from './milestones';
import { POND_GOAL_ID } from './pond';
import { WELCOME_GIFT_GOAL_ID } from './welcomeGift';
import { LETTER_GOAL_PREFIX } from './mailbox';

export interface RoomMilestone { id: string; title: string; /** what it is, in one line */ about: string; /** how to get it, in plain words */ how: string; icon: string }

/** The alien pet opens on day 5 or at 20 energy, whichever comes first. Hatching costs nothing (Derrick, 2026-12-03); meals do (lib/game/pets.ts). */
export const PET_DAYS = 5;
export const PET_ENERGY = 20;
/** New music for the room opens at 15 energy (Derrick, 2026-12-03). Reaching it is enough; the energy is not spent,
 * and the unlock is kept even if energy later drops (a pet's meal). */
export const MUSIC_ENERGY = 15;
export const MUSIC_MILESTONE_ID = 'room_music';
export const petReady = (onboarded: boolean, days: number, energy: number) => onboarded && (days >= PET_DAYS || energy >= PET_ENERGY);

const I = (k: string) => `/game/art/icons/${k}.png`;
export const ROOM_MILESTONES: readonly RoomMilestone[] = [
  { id: 'meet', title: 'Meet Orbit', about: 'Where it starts. Orbit asks a few questions to get to know you.', how: 'Answer {his} welcome questions.', icon: I('armchair') },
  { id: 'pet', title: 'Hatch an alien pet', about: 'Orbit finds an egg on the shore. When it hatches, a small alien friend keeps {him} company.', how: `Reach day ${PET_DAYS} with Orbit, or ${PET_ENERGY} energy. Hatching costs nothing.`, icon: I('gift') },
  { id: 'music', title: 'Unlock new music', about: 'More calm tracks for the room, so you can pick what plays in the background.', how: `Reach ${MUSIC_ENERGY} energy. Your energy is not spent.`, icon: I('sound-on') },
  { id: 'first_call', title: 'Your first call', about: 'Orbit calls you once a day for a short chat.', how: 'Pick up when {she} calls, or tap Call me now.', icon: I('calls') },
  { id: 'first_goal', title: 'Your first goal done', about: 'Goals are small things you do in real life. Each one gives Orbit energy.', how: "Tick off any goal on today's list.", icon: I('goal-all') },
  { id: 'first_own_goal', title: 'A goal of your own', about: 'Your list can hold the things that matter to you, in your own words.', how: "Under today's goals, tap Add your own goal.", icon: I('goal-one-line') },
  { id: 'first_reflection', title: 'Your first reflection', about: 'A reflection is a short guided call about one thing, like winding down after work.', how: 'Pick any reflection in the Reflections tab.', icon: I('microphone') },
  { id: 'first_item', title: 'Your first gift to Orbit', about: 'What you say and do gives Orbit things {she} needs on {his} new planet.', how: 'Talk with {him} and do your goals. {His} things live under {his} name, up top.', icon: I('gift') },
  { id: 'first_adventure', title: '{His} first adventure', about: 'Orbit heads out along the coast for a few hours to explore.', how: 'Take your call with {him}, then tap Go on an adventure in the room.', icon: I('goal-long-walk') },
  { id: 'first_story', title: '{His} first story', about: 'When {she} gets back, {she} tells you what {she} found out there.', how: 'When {she} is home, tap Hear it.', icon: I('refl-big') },
  { id: 'week', title: 'A week with Orbit', about: 'Seven days of getting to know each other.', how: 'Keep coming back. It ticks on its own on day 7.', icon: I('refl-morning') },
  { id: 'ten_calls', title: 'Ten calls', about: 'Ten conversations with Orbit.', how: 'Pick up ten of {his} calls, on any days.', icon: I('calls') },
  { id: 'month', title: 'A month with Orbit', about: 'Thirty days together.', how: 'Keep coming back. It ticks on its own on day 30.', icon: I('goal-happy') },
];

export interface RoomMilestoneView extends RoomMilestone {
  done: boolean; /** YYYY-MM-DD it happened */ on: string | null;
  /** the pet: reached day 5 or 20 energy, waiting to hatch */ ready?: boolean; /** where the player is on the way, when it helps */ progress?: string | null;
}

/** The facts the milestones read (pure evaluation, so tests can feed them). */
export interface MilestoneFacts {
  metOn: string | null; onboarded: boolean; days: number; energy: number;
  answeredCallDates: string[]; goalDates: Array<{ date: string; goal_id: string }>; ownGoalOn: string | null;
  firstItemOn: string | null; adventureStartedOn: string | null; storyOn: string | null; petHatchedOn?: string | null;
  /** the day new music was unlocked (kept once reached) */ musicOn?: string | null;
}

const day = (s: string | null | undefined): string | null => (s ? s.slice(0, 10) : null);
const addDays = (d: string, n: number) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
/** a goal from the list (catalog or the player's own), not a reflection, an adventure, a letter, the pond or the gift */
const isPlainGoal = (id: string) => !id.startsWith('reflection:') && !id.startsWith('adventure:') && !id.startsWith(LETTER_GOAL_PREFIX) && id !== POND_GOAL_ID && id !== WELCOME_GIFT_GOAL_ID;

export function evaluateMilestones(f: MilestoneFacts): RoomMilestoneView[] {
  const goals = f.goalDates.filter(g => isPlainGoal(g.goal_id)).map(g => g.date).sort();
  const reflections = f.goalDates.filter(g => g.goal_id.startsWith('reflection:')).map(g => g.date).sort();
  const calls = [...f.answeredCallDates].sort();
  const met = day(f.metOn);
  const on: Record<string, string | null> = {
    meet: f.onboarded ? met : null,
    first_call: calls[0] ?? null,
    first_goal: goals[0] ?? null,
    first_own_goal: day(f.ownGoalOn),
    first_reflection: reflections[0] ?? null,
    first_item: day(f.firstItemOn),
    first_adventure: day(f.adventureStartedOn),
    first_story: day(f.storyOn),
    pet: day(f.petHatchedOn),
    music: day(f.musicOn),
    week: met && f.days >= 7 ? addDays(met, 6) : null,
    ten_calls: calls[9] ?? null,
    month: met && f.days >= 30 ? addDays(met, 29) : null,
  };
  const ready = !!f.petHatchedOn || petReady(f.onboarded, f.days, f.energy);
  const petProgress = f.petHatchedOn ? null : ready ? 'Your egg is ready. Tap Hatch it in the room.' : `Day ${Math.min(f.days, PET_DAYS)} of ${PET_DAYS}, or ${Math.min(f.energy, PET_ENERGY)} of ${PET_ENERGY} energy`;
  return ROOM_MILESTONES.map(m => ({ ...m, done: !!on[m.id], on: on[m.id] ?? null, ...(m.id === 'pet' ? { ready, progress: petProgress } : {}),
    ...(m.id === 'music' ? { progress: f.musicOn ? 'The new tracks are on the way.' : `${Math.min(f.energy, MUSIC_ENERGY)} of ${MUSIC_ENERGY} energy` } : {}) }));
}

/** When new music was unlocked, recording it the first time energy reaches 15 (so a later meal never takes it back). */
export function musicUnlockedAt(userId: number): string | null {
  const row = gameQueries.milestonesUnlocked(userId).find(m => m.milestone_id === MUSIC_MILESTONE_ID);
  if (row) return row.unlocked_at;
  if (gameQueries.getEnergy(userId) < MUSIC_ENERGY) return null;
  gameQueries.unlockMilestone(userId, MUSIC_MILESTONE_ID, 'energy');
  return gameQueries.milestonesUnlocked(userId).find(m => m.milestone_id === MUSIC_MILESTONE_ID)?.unlocked_at ?? null;
}

export function roomMilestonesFor(userId: number): { done: number; total: number; milestones: RoomMilestoneView[] } {
  const player = gameQueries.getPlayer(userId);
  // timestamps are stored in UTC; a milestone's day is the player's own day
  const u = userQueries.findById(userId); const tz = u ? effectiveTimezone(u) : 'UTC';
  const local = (ts: string | null | undefined): string | null => {
    if (!ts) return null;
    const d = new Date(ts.includes('T') ? ts : ts.replace(' ', 'T') + 'Z');
    if (Number.isNaN(d.getTime())) return ts.slice(0, 10);
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); } catch { return ts.slice(0, 10); }
  };
  const items = gameQueries.listItems(userId).filter(i => !!planetItemById(i.item_id)).map(i => i.applied_at).sort();
  const own = gameQueries.listCustomGoals(userId, true).map(g => g.created_at).sort();
  const adv = gameQueries.adventureFirsts(userId);
  const milestones = evaluateMilestones({
    metOn: local(player?.onboarded_at ?? player?.created_at), onboarded: !!player?.onboarded_at,
    days: daysTogether(userId), energy: gameQueries.getEnergy(userId),
    answeredCallDates: gameQueries.recentCalls(userId, 500).filter(c => c.status === 'answered' && c.trigger !== 'door').map(c => c.call_date),
    goalDates: gameQueries.goalLogAll(userId, 5000).map(r => ({ date: r.date, goal_id: r.goal_id })),
    ownGoalOn: local(own[0]), firstItemOn: local(items[0]), adventureStartedOn: local(adv.firstStarted), storyOn: local(adv.firstOpened), petHatchedOn: local(gameQueries.getPet(userId)?.hatched_at), musicOn: local(musicUnlockedAt(userId)),
  });
  // the copy is written with {she}/{his} tokens: each guide gets their own words (Orbit she, Vinyl he)
  const p = pronounsFor(player?.avatar_id);
  const out = milestones.map(m => ({ ...m, title: pro(m.title, p), about: pro(m.about, p), how: pro(m.how, p), ...(m.progress ? { progress: pro(m.progress, p) } : {}) }));
  return { done: out.filter(m => m.done).length, total: out.length, milestones: out };
}
