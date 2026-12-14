/**
 * Zone3 room — Milestones (Derrick, 2026-12-03: "add milestones back... new milestones, given we've removed the whole
 * town concept"). The town's first-month path (lib/game/milestones.ts) stays for the parked town. In the room, Milestones
 * is a record of the big firsts with Orbit and a few longer ones, each ticked automatically from what the player has
 * actually done, with the day it happened. Nothing here is bought or spent; nothing promises a thing that is not built.
 */
import { gameQueries, userQueries, effectiveTimezone } from '../db';
import { planetItemById, PLANET_ITEMS } from './catalog';
import { GROWN_REFLECTION_ID, GROWN_OPENS_ON_DAY } from './reflections';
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
/** ...or day 3 with the guide, whichever comes first (Derrick, 2026-12-03: "maybe it gets unlocked after 3 days") */
export const MUSIC_DAYS = 3;
export const MUSIC_MILESTONE_ID = 'room_music';
export const petReady = (onboarded: boolean, days: number, energy: number) => onboarded && (days >= PET_DAYS || energy >= PET_ENERGY);

const I = (k: string) => `/game/art/icons/${k}.png`;
export const ROOM_MILESTONES: readonly RoomMilestone[] = [
  { id: 'meet', title: 'Meet Orbit', about: 'Where it starts. Orbit asks a few questions to get to know you.', how: 'Answer {his} welcome questions.', icon: I('armchair') },
  { id: 'pet', title: 'Hatch an alien pet', about: 'Orbit finds an egg on the shore. When it hatches, a small alien friend keeps {him} company.', how: `Reach day ${PET_DAYS} with Orbit, or ${PET_ENERGY} energy. Hatching costs nothing.`, icon: I('gift') },
  { id: 'music', title: 'Unlock new music', about: 'A second calm song for the room, so you can pick what plays in the background.', how: `Reach day ${MUSIC_DAYS} with Orbit, or ${MUSIC_ENERGY} energy. Your energy is not spent. Then pick a song in Settings.`, icon: I('sound-on') },
  { id: 'first_call', title: 'Your first call', about: 'Orbit calls you once a day for a short chat.', how: 'Pick up when {she} calls, or tap Call me now.', icon: I('calls') },
  { id: 'first_goal', title: 'Your first goal done', about: 'Goals are small things you do in real life. Each one gives Orbit energy.', how: "Tick off any goal on today's list.", icon: I('goal-all') },
  { id: 'first_own_goal', title: 'A goal of your own', about: 'Your list can hold the things that matter to you, in your own words.', how: "Under today's goals, tap Add your own goal.", icon: I('goal-one-line') },
  { id: 'first_reflection', title: 'Your first reflection', about: 'A reflection is a short guided call about one thing, like winding down after work.', how: 'Pick any reflection in the Reflections tab.', icon: I('microphone') },
  { id: 'first_item', title: 'Your first gift to Orbit', about: 'What you say and do gives Orbit things {she} needs on {his} new planet.', how: 'Talk with {him} and do your goals. {His} things live under {his} name, up top.', icon: I('gift') },
  { id: 'first_adventure', title: '{His} first adventure', about: 'Orbit heads out to explore the planet for up to eight hours. Your energy brings {him} home sooner.', how: 'Take your call with {him}, or wait until 10 AM, then tap Go on an adventure in the room.', icon: I('goal-long-walk') },
  { id: 'first_story', title: '{His} first story', about: 'When {she} gets back, {she} tells you what {she} found out there.', how: 'When {she} is home, tap Hear it.', icon: I('refl-big') },
  { id: 'week', title: 'A week with Orbit', about: 'Seven days of getting to know each other.', how: 'Keep coming back. It ticks on its own on day 7.', icon: I('refl-morning') },
  { id: 'ten_calls', title: 'Ten calls', about: 'Ten conversations with Orbit.', how: 'Pick up ten of {his} calls, on any days.', icon: I('calls') },
  // Derrick, 2026-12-03: "maybe a total of 25 milestones just for now", with calls at 25 / 50 / 75 / 100, a reflection on
  // how you have grown, and all thirty items; the rest stretch what is already there (streak, items, reflections, goals,
  // adventures, a hundred days). Each counts something real the player did.
  { id: 'call_streak', title: 'Seven days in a row', about: 'A call with Orbit every day for a week.', how: 'Pick up {his} call seven days running. Missing one just starts a new run.', icon: I('refl-morning') },
  { id: 'ten_items', title: 'Ten things for Orbit', about: 'A third of what {she} needs out there.', how: 'Talk with {him}, do your goals and reflections. Each thing comes from something real.', icon: I('gift') },
  { id: 'ten_reflections', title: 'Ten reflections', about: 'Ten guided calls about one thing each.', how: 'Pick any reflection in the Reflections tab, ten times.', icon: I('microphone') },
  { id: 'calls_25', title: '25 calls', about: 'Twenty-five conversations with Orbit.', how: 'Pick up {his} calls, on any days.', icon: I('calls') },
  { id: 'goals_50', title: '50 goals done', about: 'Fifty small things done in real life.', how: 'Tick off goals from your list, any goals, any days.', icon: I('goal-all') },
  { id: 'ten_adventures', title: 'Ten adventures', about: 'Ten days out exploring, and ten stories back.', how: 'Send {him} out once a day, after your call or from 10 AM.', icon: I('goal-long-walk') },
  { id: 'month', title: 'A month with Orbit', about: 'Thirty days together.', how: 'Keep coming back. It ticks on its own on day 30.', icon: I('goal-happy') },
  { id: 'calls_50', title: '50 calls', about: 'Fifty conversations with Orbit.', how: 'Pick up {his} calls, on any days.', icon: I('calls') },
  { id: 'grown', title: "How you've grown", about: 'A look back at who you were when you started, and who you are now, in your own words.', how: `From day ${GROWN_OPENS_ON_DAY}, do the How I've grown reflection in the Big picture tab.`, icon: I('goal-proud') },
  { id: 'calls_75', title: '75 calls', about: 'Seventy-five conversations with Orbit.', how: 'Pick up {his} calls, on any days.', icon: I('calls') },
  { id: 'all_items', title: 'Everything Orbit needs', about: 'All thirty things, for exploring, getting stronger and meeting the others.', how: "Keep talking with {him} and doing your goals and reflections. One of the thirty comes from inviting a friend, and that is not in the room yet. {His} things live under {his} name, up top.", icon: I('gift') },
  { id: 'calls_100', title: '100 calls', about: 'A hundred conversations with Orbit.', how: 'Pick up {his} calls, on any days.', icon: I('calls') },
  { id: 'days_100', title: '100 days with Orbit', about: 'A hundred days together.', how: 'Keep coming back. It ticks on its own on day 100.', icon: I('refl-big') },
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
  /** the player's day for each planet item they have, and each adventure started */ itemDates?: string[]; adventureDates?: string[];
  /** the player's own date today, YYYY-MM-DD: a run whose last call was before yesterday is over (copy check 2026-12-04) */ today?: string;
}

/** First day of a run of `n` days in a row (dates YYYY-MM-DD, any order, repeats fine): the day the run reached n, or null. */
export function streakReachedOn(dates: string[], n: number): string | null {
  const days = [...new Set(dates)].sort();
  let run = 0; let prev: string | null = null;
  for (const d of days) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    if (run >= n) return d;
    prev = d;
  }
  return null;
}

const day = (s: string | null | undefined): string | null => (s ? s.slice(0, 10) : null);
/** the run of days in a row ending on the latest day with a call; 0 once a day has been missed since (when today is known) */
const currentRun = (dates: string[], today?: string): number => {
  const days = [...new Set(dates)].sort(); if (!days.length) return 0;
  if (today && days[days.length - 1] < addDays(today, -1)) return 0;
  let run = 1; for (let i = days.length - 1; i > 0 && addDaysLater(days[i - 1]) === days[i]; i--) run++;
  return Math.min(run, 7);
};
const addDaysLater = (d: string) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };
const addDays = (d: string, n: number) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
/** a goal from the list (catalog or the player's own), not a reflection, an adventure, a letter, the pond or the gift */
export const isPlainGoal = (id: string) => !id.startsWith('reflection:') && !id.startsWith('adventure:') && !id.startsWith(LETTER_GOAL_PREFIX) && id !== POND_GOAL_ID && id !== WELCOME_GIFT_GOAL_ID;

export function evaluateMilestones(f: MilestoneFacts): RoomMilestoneView[] {
  const goals = f.goalDates.filter(g => isPlainGoal(g.goal_id)).map(g => g.date).sort();
  const reflections = f.goalDates.filter(g => g.goal_id.startsWith('reflection:')).map(g => g.date).sort();
  const calls = [...f.answeredCallDates].sort();
  const items = [...(f.itemDates ?? (f.firstItemOn ? [day(f.firstItemOn)!] : []))].sort();
  const adventures = [...(f.adventureDates ?? (f.adventureStartedOn ? [day(f.adventureStartedOn)!] : []))].sort();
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
    call_streak: streakReachedOn(calls, 7),
    ten_items: items[9] ?? null,
    ten_reflections: reflections[9] ?? null,
    calls_25: calls[24] ?? null,
    goals_50: goals[49] ?? null,
    ten_adventures: adventures[9] ?? null,
    month: met && f.days >= 30 ? addDays(met, 29) : null,
    calls_50: calls[49] ?? null,
    grown: f.goalDates.filter(g => g.goal_id === `reflection:${GROWN_REFLECTION_ID}`).map(g => g.date).sort()[0] ?? null,
    calls_75: calls[74] ?? null,
    all_items: items.length >= PLANET_ITEMS.length ? items[PLANET_ITEMS.length - 1] : null,
    calls_100: calls[99] ?? null,
    days_100: met && f.days >= 100 ? addDays(met, 99) : null,
  };
  // where the player is on the way, for the counted ones
  const count = (have: number, need: number, noun: string) => `${Math.min(have, need)} of ${need} ${noun}`;
  const counted: Record<string, string> = {
    ten_calls: count(calls.length, 10, 'calls'), calls_25: count(calls.length, 25, 'calls'), calls_50: count(calls.length, 50, 'calls'),
    calls_75: count(calls.length, 75, 'calls'), calls_100: count(calls.length, 100, 'calls'),
    ten_items: count(items.length, 10, 'things'), all_items: count(items.length, PLANET_ITEMS.length, 'things'),
    ten_reflections: count(reflections.length, 10, 'reflections'), goals_50: count(goals.length, 50, 'goals'),
    ten_adventures: count(adventures.length, 10, 'adventures'),
    call_streak: `${currentRun(calls, f.today)} of 7 days in a row`,
    days_100: count(f.days, 100, 'days'),
    grown: f.days < GROWN_OPENS_ON_DAY ? `Day ${f.days} of ${GROWN_OPENS_ON_DAY}. Then it is waiting in Reflections, Big picture.` : 'Open now: Reflections, Big picture tab.',
  };
  const ready = !!f.petHatchedOn || petReady(f.onboarded, f.days, f.energy);
  const petProgress = f.petHatchedOn ? null : ready ? 'Your egg is ready. Tap Hatch it in the room.' : `Day ${Math.min(f.days, PET_DAYS)} of ${PET_DAYS}, or ${Math.min(f.energy, PET_ENERGY)} of ${PET_ENERGY} energy`;
  return ROOM_MILESTONES.map(m => ({ ...m, done: !!on[m.id], on: on[m.id] ?? null, ...(m.id === 'pet' ? { ready, progress: petProgress } : {}),
    ...(!on[m.id] && counted[m.id] ? { progress: counted[m.id] } : {}),
    ...(m.id === 'music' ? { progress: f.musicOn ? 'Pick a song in Settings.' : `Day ${Math.min(f.days, MUSIC_DAYS)} of ${MUSIC_DAYS}, or ${Math.min(f.energy, MUSIC_ENERGY)} of ${MUSIC_ENERGY} energy` } : {}) }));
}

/** When new music was unlocked, recording it the first time the player reaches day 3 or 15 energy (so a later meal never takes it back). */
export function musicUnlockedAt(userId: number): string | null {
  const row = gameQueries.milestonesUnlocked(userId).find(m => m.milestone_id === MUSIC_MILESTONE_ID);
  if (row) return row.unlocked_at;
  const byEnergy = gameQueries.getEnergy(userId) >= MUSIC_ENERGY;
  if (!byEnergy && daysTogether(userId) < MUSIC_DAYS) return null;
  gameQueries.unlockMilestone(userId, MUSIC_MILESTONE_ID, byEnergy ? 'energy' : 'days');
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
    days: daysTogether(userId), energy: gameQueries.getEnergy(userId), today: local(new Date().toISOString()) ?? undefined,
    answeredCallDates: gameQueries.recentCalls(userId, 500).filter(c => c.status === 'answered' && c.trigger !== 'door').map(c => c.call_date),
    goalDates: gameQueries.goalLogAll(userId, 5000).map(r => ({ date: r.date, goal_id: r.goal_id })),
    itemDates: items.map(t => local(t)!).filter(Boolean), adventureDates: gameQueries.adventureStarts(userId).map(t => local(t)!).filter(Boolean),
    ownGoalOn: local(own[0]), firstItemOn: local(items[0]), adventureStartedOn: local(adv.firstStarted), storyOn: local(adv.firstOpened), petHatchedOn: local(gameQueries.getPet(userId)?.hatched_at), musicOn: local(musicUnlockedAt(userId)),
  });
  // the copy is written with {she}/{his} tokens: each guide gets their own words (Orbit she, Vinyl he)
  const p = pronounsFor(player?.avatar_id);
  const out = milestones.map(m => ({ ...m, title: pro(m.title, p), about: pro(m.about, p), how: pro(m.how, p), ...(m.progress ? { progress: pro(m.progress, p) } : {}) }));
  return { done: out.filter(m => m.done).length, total: out.length, milestones: out };
}
