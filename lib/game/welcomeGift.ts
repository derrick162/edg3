/**
 * Zone3 — the welcome gift (Derrick, 2026-12-02): within half a minute of a new player first stepping out of Home into
 * the town, a small wrapped box with their name on the tag lands on the lawn by their front door. Opening it is the
 * first ⚡ they earn. One per player, ever (INSERT OR IGNORE on the world item); the companion's note on it is written
 * once, from their name and what they said matters to them in the welcome questions, and looks forward (there is no
 * shared past yet, so nothing in it may read as "what you said earlier").
 *
 * Client-safe pieces (the object, its name and tag) live in ./catalog; this file is server side.
 */
import { gameQueries, userQueries } from '../db';
import { WELCOME_GIFT } from './catalog';
import { answerCategories, type GoalCategory } from './onboarding';
import { todayFor } from './goals';

export const WELCOME_GIFT_ENERGY = 3;
export const WELCOME_GIFT_GOAL_ID = 'welcome_gift';
export const WELCOME_GIFT_THEME = 'welcome';

const AREA_WORDS: Record<GoalCategory, string> = {
  easy: 'small wins', sleep: 'sleep', move: 'moving your body', loved: 'the people you love',
  presence: 'being present', tidy: 'a tidy space', mind: 'your mind and heart',
  gratitude: 'noticing the good things', hygiene: 'looking after yourself', nutrition: 'eating and drinking well', productivity: 'getting things done', mine: 'the goals you set yourself',
};

/** The companion's note on the box: the player's name, where to start (the areas their welcome answers point at, which they did not always name: "unhappy with my routine" points at a tidy space), what is ahead. */
export function giftReflection(firstName: string, categories: readonly GoalCategory[]): string {
  const areas = [...new Set(categories.filter(c => c !== 'easy').map(c => AREA_WORDS[c]))];
  const about = areas.length === 0 ? ''
    : `Going by your answers, we could start with ${areas.length === 1 ? areas[0] : `${areas.slice(0, -1).join(', ')} and ${areas[areas.length - 1]}`}. `;
  return `I left this here for you, ${firstName}. Nothing big. A small welcome with your name on it, so this place knows you live here now. ${about}There is a little energy inside to get you going. I am glad you are here, and I cannot wait for our first call.`;
}

export type DropResult = { created: boolean; id: number | null };

/** Drop the gift for a player who has answered the welcome questions. Idempotent: a second call changes nothing. */
export function dropWelcomeGift(userId: number): DropResult | { error: string } {
  if (!gameQueries.getPlayer(userId)) return { error: 'Not set up yet' };
  const ob = gameQueries.getOnboarding(userId);
  if (!ob) return { error: 'Not onboarded yet' };
  // new players only: the note looks forward to "our first call", so a player who has already talked with their
  // companion never gets it (when it shipped it reached every existing player once)
  const known = gameQueries.listItems(userId).some(i => i.item_id === WELCOME_GIFT.id);
  if (!known && gameQueries.recentCalls(userId, 50).some(c => c.status === 'answered')) return { error: 'Only for new players' };
  const id = gameQueries.addItem(userId, null, 'town', WELCOME_GIFT.id, WELCOME_GIFT_THEME, null);
  if (id === null) return { created: false, id: gameQueries.listItems(userId).find(i => i.item_id === WELCOME_GIFT.id)?.id ?? null };
  const firstName = (userQueries.findById(userId)?.name ?? '').split(' ')[0] || 'friend';
  gameQueries.setItemReflection(userId, id, giftReflection(firstName, answerCategories(ob.answers)));
  gameQueries.recordEvent(userId, 'welcome_gift_dropped', { item: id });
  return { created: true, id };
}

/** Opening the gift: credit its ⚡ once, ever. Returns what was gained (0 when already credited, or when the item is not the gift). */
export function openWelcomeGift(userId: number, itemRowId: number): { gained: number; energy: number } {
  const row = gameQueries.getItemRow(userId, itemRowId);
  if (!row || row.item_id !== WELCOME_GIFT.id) return { gained: 0, energy: gameQueries.getEnergy(userId) };
  if (gameQueries.goalLogAll(userId).some(r => r.goal_id === WELCOME_GIFT_GOAL_ID)) return { gained: 0, energy: gameQueries.getEnergy(userId) };
  const created = gameQueries.logGoal(userId, todayFor(userId), WELCOME_GIFT_GOAL_ID, 'check', itemRowId);
  const energy = created ? gameQueries.addEnergy(userId, WELCOME_GIFT_ENERGY) : gameQueries.getEnergy(userId);
  if (created) gameQueries.recordEvent(userId, 'welcome_gift_opened', { energy: WELCOME_GIFT_ENERGY });
  return { gained: created ? WELCOME_GIFT_ENERGY : 0, energy };
}
