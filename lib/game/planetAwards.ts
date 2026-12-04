/**
 * Zone3 — giving Orbit her planet items (server side of lib/game/items.ts).
 *
 * `awardPlanetItems` runs after anything that can earn one: an answered call (with the call's theme and words), a goal
 * ticked, a reflection finished, the welcome gift opened (energy), a friend invited. It builds a snapshot of the player,
 * asks the rules which unowned items are due, and writes them as world items (INSERT OR IGNORE per user and item, so each
 * is earned once however often this runs). New items arrive as the same quiet card the call items use (undiscovered rows).
 * One new item a pass at most (Derrick, 2026-12-03: three items after one call was "way too much"): after a call, the
 * call's own item if it earned one, else the next item the player's goals and reflections have earned. Between calls, a
 * pass adds nothing while an item is still waiting to be opened, so they arrive one at a time; totals and streaks reached
 * earlier trickle in that way over a few days.
 */
import { gameQueries, doorQueries } from '../db';
import { planetItemById, PLANET_THEME_ID } from './catalog';
import { dueItems, pickCallItem, preferEarnedBy, type PlayerSnapshot } from './items';
import { planGoalsFor, todayFor } from './goals';
import { daysTogether } from './milestones';

/** New items one pass may give, the call's own included (the rest come on later passes). */
export const AWARDS_PER_PASS = 1;

export function snapshotFor(userId: number): PlayerSnapshot {
  return {
    today: todayFor(userId),
    goalLog: gameQueries.goalLogAll(userId, 2000).map(r => ({ date: r.date, goal_id: r.goal_id })),
    planIds: planGoalsFor(userId).map(g => g.id),
    energy: gameQueries.getEnergy(userId),
    daysWith: daysTogether(userId),
    callStatuses: gameQueries.recentCalls(userId, 30).filter(c => c.status === 'answered' || c.status === 'missed').map(c => c.status),
    invites: doorQueries.listInvites(userId, 100).length,
  };
}

export interface CallContext { id: number; themeId: string; answer: string; /** the player's own words for the card */ echo: string | null; /** the model's pick: a slug, 'none', or undefined */ modelItem?: unknown }
export interface AwardResult { /** the item this call earned, if any */ callItem: string | null; /** every item written this pass (the call's first) */ earned: string[] }

export function ownedPlanetItems(userId: number): Set<string> {
  return new Set(gameQueries.listItems(userId).map(i => i.item_id).filter(id => !!planetItemById(id)));
}

/**
 * `justDone`: what the player just did (the goal ticked, or what a call completed: 'call', its goal, 'reflection:<id>').
 * An item that earned goes first, so the card is about what they just did; anything else is a catch-up, written with no
 * call id (it was not earned by the call) so its card names the real goal or reflection and day, marked as from earlier.
 */
export function awardPlanetItems(userId: number, call?: CallContext, justDone: readonly string[] = []): AwardResult {
  if (!gameQueries.getPlayer(userId)) return { callItem: null, earned: [] };
  const owned = ownedPlanetItems(userId);
  const earned: string[] = [];
  let callItem: string | null = null;
  if (call) {
    const pick = pickCallItem(call.themeId, call.answer, owned, call.modelItem);
    if (pick && gameQueries.addItem(userId, call.id, 'town', pick, PLANET_THEME_ID, call.echo) !== null) { callItem = pick; earned.push(pick); owned.add(pick); }
  } else if (gameQueries.listItems(userId).some(i => !i.discovered_at && !!planetItemById(i.item_id))) {
    // one waiting at a time between calls: the next one comes once this one is opened
    return { callItem: null, earned: [] };
  }
  for (const id of preferEarnedBy(dueItems(snapshotFor(userId), owned), justDone).slice(0, Math.max(0, AWARDS_PER_PASS - earned.length))) {
    if (gameQueries.addItem(userId, null, 'town', id, PLANET_THEME_ID, null) !== null) { earned.push(id); owned.add(id); }
  }
  if (earned.length) gameQueries.recordEvent(userId, 'planet_item_earned', { items: earned.join(','), fromCall: !!call });
  return { callItem, earned };
}
