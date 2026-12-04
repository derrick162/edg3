/**
 * Zone3 room — Milestones (Derrick, 2026-12-03: "add milestones back... new milestones, given we've removed the whole
 * town concept"). The town's first-month path (lib/game/milestones.ts) stays for the parked town. In the room, Milestones
 * is a record of the big firsts with Orbit and a few longer ones, each ticked automatically from what the player has
 * actually done, with the day it happened. Nothing here is bought or spent; nothing promises a thing that is not built.
 */
import { gameQueries, userQueries, effectiveTimezone } from '../db';
import { planetItemById } from './catalog';
import { daysTogether } from './milestones';
import { planGoalsFor } from './goals';
import { POND_GOAL_ID } from './pond';
import { WELCOME_GIFT_GOAL_ID } from './welcomeGift';
import { LETTER_GOAL_PREFIX } from './mailbox';

export interface RoomMilestone { id: string; title: string; /** how to get it, in plain words */ how: string; icon: string }

const I = (k: string) => `/game/art/icons/${k}.png`;
export const ROOM_MILESTONES: readonly RoomMilestone[] = [
  { id: 'meet', title: 'Meet Orbit', how: 'Answer her welcome questions.', icon: I('armchair') },
  { id: 'first_call', title: 'Your first call', how: 'Pick up when she calls, or tap Call me now.', icon: I('calls') },
  { id: 'first_goal', title: 'Your first goal done', how: 'Tick off any goal on today\'s list.', icon: I('goal-all') },
  { id: 'first_own_goal', title: 'A goal of your own', how: 'Add your own goal, in your own words.', icon: I('goal-one-line') },
  { id: 'first_reflection', title: 'Your first reflection', how: 'Do any reflection with her, from the Reflections tab.', icon: I('microphone') },
  { id: 'first_item', title: 'Your first gift to Orbit', how: 'Something you say or do gives her what she needs out there.', icon: I('gift') },
  { id: 'first_adventure', title: 'Her first adventure', how: 'From day 2, send her out with Go on an adventure.', icon: I('goal-long-walk') },
  { id: 'first_story', title: 'Her first story', how: 'Hear the story she brings back from an adventure.', icon: I('refl-big') },
  { id: 'full_day', title: 'A full day', how: 'Finish every goal on your list in one day.', icon: I('goal-proud') },
  { id: 'week', title: 'A week with Orbit', how: 'Seven days since you met.', icon: I('refl-morning') },
  { id: 'ten_calls', title: 'Ten calls', how: 'Pick up ten of her calls, on any days.', icon: I('calls') },
  { id: 'month', title: 'A month with Orbit', how: 'Thirty days since you met.', icon: I('goal-happy') },
];

export interface RoomMilestoneView extends RoomMilestone { done: boolean; /** YYYY-MM-DD it happened */ on: string | null }

/** The facts the milestones read (pure evaluation, so tests can feed them). */
export interface MilestoneFacts {
  metOn: string | null; onboarded: boolean; days: number;
  answeredCallDates: string[]; goalDates: Array<{ date: string; goal_id: string }>; ownGoalOn: string | null;
  firstItemOn: string | null; adventureStartedOn: string | null; storyOn: string | null; planSize: number;
}

const day = (s: string | null | undefined): string | null => (s ? s.slice(0, 10) : null);
const addDays = (d: string, n: number) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
/** a goal from the list (catalog or the player's own), not a reflection, an adventure, a letter, the pond or the gift */
const isPlainGoal = (id: string) => !id.startsWith('reflection:') && !id.startsWith('adventure:') && !id.startsWith(LETTER_GOAL_PREFIX) && id !== POND_GOAL_ID && id !== WELCOME_GIFT_GOAL_ID;

export function evaluateMilestones(f: MilestoneFacts): RoomMilestoneView[] {
  const goals = f.goalDates.filter(g => isPlainGoal(g.goal_id)).map(g => g.date).sort();
  const reflections = f.goalDates.filter(g => g.goal_id.startsWith('reflection:')).map(g => g.date).sort();
  const perDay = new Map<string, Set<string>>();
  for (const g of f.goalDates) if (isPlainGoal(g.goal_id)) { const s = perDay.get(g.date) ?? new Set(); s.add(g.goal_id); perDay.set(g.date, s); }
  const fullDay = [...perDay.entries()].filter(([, s]) => s.size >= Math.max(1, f.planSize)).map(([d]) => d).sort()[0] ?? null;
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
    full_day: fullDay,
    week: met && f.days >= 7 ? addDays(met, 6) : null,
    ten_calls: calls[9] ?? null,
    month: met && f.days >= 30 ? addDays(met, 29) : null,
  };
  return ROOM_MILESTONES.map(m => ({ ...m, done: !!on[m.id], on: on[m.id] ?? null }));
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
  const planSize = player ? planGoalsFor(userId).length : 7;
  const milestones = evaluateMilestones({
    metOn: local(player?.onboarded_at ?? player?.created_at), onboarded: !!player?.onboarded_at,
    days: daysTogether(userId),
    answeredCallDates: gameQueries.recentCalls(userId, 500).filter(c => c.status === 'answered' && c.trigger !== 'door').map(c => c.call_date),
    goalDates: gameQueries.goalLogAll(userId, 5000).map(r => ({ date: r.date, goal_id: r.goal_id })),
    ownGoalOn: local(own[0]), firstItemOn: local(items[0]), adventureStartedOn: local(adv.firstStarted), storyOn: local(adv.firstOpened), planSize,
  });
  return { done: milestones.filter(m => m.done).length, total: milestones.length, milestones };
}
