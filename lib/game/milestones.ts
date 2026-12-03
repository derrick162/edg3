/**
 * Zone3 Home — Milestones: the path of things the town opens up over the first month. Each milestone
 * opens free once the player has been with their companion long enough, or earlier for energy (⚡).
 * The first one opens with the first answered call. Unlocks live in `game_milestones`; the
 * experience behind each one is built step by step (`built` says whether it exists yet).
 */
import { gameQueries } from '../db';

export interface Milestone {
  id: string; emoji: string; day: number; title: string;
  /** what it adds, in the player's words */
  opens: string;
  /** why they would come back for it */
  why: string;
  /** ⚡ to open it before its day (0 = only by the first answered call) */
  cost: number;
  /** the experience exists in the game today */
  built: boolean;
  /** Where the panel's Go button takes the player. Required when built (a built milestone you can't reach is a broken
   *  promise) and absent when not built (a Go into nothing would be one too). Checked by milestones.test.ts. */
  go?: 'tree' | 'garden' | 'travel' | 'door';
}

export const MILESTONES: Milestone[] = [
  { id: 'first_leaf', emoji: '🍂', day: 1, cost: 0, built: true, go: 'tree', title: 'Your first leaf',
    opens: 'Tell your companion on a call what you are thankful for, and it becomes a glowing brass leaf on the Gratitude Tree. Tap the tree to read your leaves in your own words.',
    why: 'Reading your own words under the tree is how you learn what this town can hold.' },
  { id: 'garden', emoji: '🌱', day: 5, cost: 12, built: true, go: 'garden', title: 'Your garden opens',
    opens: 'Plant one seed and it grows a little every day for ten days, with a note from your companion each time you visit. Missed days do not stop it.',
    why: 'You will want to see what it looks like tomorrow.' },
  { id: 'letter', emoji: '✉️', day: 10, cost: 18, built: true, go: 'door', title: 'A friend leaves something at your door',
    opens: 'Send a friend a link. Your companion greets them by name, calls them for two minutes and asks one question: what is a small thing about you they have always appreciated? Their answer arrives as a letter in the mailbox by your front door, read to you in your companion\'s voice.',
    why: 'Someone you know left something you could not have predicted, and it stays in your mailbox to revisit.' },
  { id: 'travel', emoji: '⛵', day: 14, cost: 30, built: true, go: 'travel', title: 'Visit another town',
    opens: 'Your companion walks you out to the Harbour, a seaside town where three other companions live. Knock on their doors; walk back whenever you like.',
    why: 'The town stops being the whole world. There are other people out there.' },
  { id: 'overlook', emoji: '🥾', day: 16, cost: 24, built: false, title: 'A trail to the overlook',
    opens: 'A path opens out of town. Your companion asks about something you have wanted to make time for, and a small real-world quest leaves a keepsake at the top.',
    why: 'Somewhere new to explore, and a reason to do the thing you keep putting off.' },
  { id: 'pet_or_record', emoji: '🎵', day: 23, cost: 36, built: false, title: 'A pet, or your first record',
    opens: 'Choose: a pet that joins you on walks, or a short instrumental track you make that lives on the record player at Home.',
    why: 'Company on the walks, or a Home that sounds like yours.' },
  { id: 'first_month', emoji: '🗺️', day: 30, cost: 45, built: false, title: 'A walk through your first month',
    opens: 'A guided route past the things you saved, with the voice clips and photos you chose to keep. At the overlook you pick what the next chapter is about.',
    why: 'You get to see what accumulated, and decide what comes next.' },
];
export const milestoneById = (id: string): Milestone | undefined => MILESTONES.find(m => m.id === id);

export type UnlockVia = 'days' | 'energy' | 'call';
export interface MilestoneView extends Milestone { status: 'locked' | 'available' | 'unlocked'; unlockedAt: string | null; via: UnlockVia | null; /** days until it opens free (0 = now) */ freeIn: number }

/** Days with the companion, counted from the set-up day (1 on that day). */
export function daysTogether(userId: number, now = new Date()): number {
  const since = gameQueries.companionStats(userId).since;
  if (!since) return 1;
  const d = new Date(since.replace(' ', 'T') + (since.endsWith('Z') ? '' : 'Z'));
  if (Number.isNaN(d.getTime())) return 1;
  return Math.max(1, Math.floor((now.getTime() - d.getTime()) / 86_400_000) + 1);
}

export function milestonesFor(userId: number): { days: number; energy: number; milestones: MilestoneView[] } {
  const days = daysTogether(userId);
  const energy = gameQueries.getEnergy(userId);
  const stats = gameQueries.companionStats(userId);
  const unlocked = new Map(gameQueries.milestonesUnlocked(userId).map(r => [r.milestone_id, r]));
  const milestones = MILESTONES.map(m => {
    const u = unlocked.get(m.id);
    const free = m.cost === 0 ? stats.answeredCalls > 0 : days >= m.day;
    const status: MilestoneView['status'] = u ? 'unlocked' : free || (m.cost > 0 && energy >= m.cost) ? 'available' : 'locked';
    return { ...m, status, unlockedAt: u?.unlocked_at ?? null, via: (u?.via as UnlockVia | undefined) ?? null, freeIn: Math.max(0, m.day - days) };
  });
  return { days, energy, milestones };
}

export type UnlockResult = { ok: true; via: UnlockVia; energy: number; already: boolean } | { ok: false; error: string };

/** Open a milestone: free once its day has come (the first one: once a call was answered), otherwise for ⚡. Idempotent. */
export function unlockMilestone(userId: number, id: string): UnlockResult {
  const m = milestoneById(id);
  if (!m) return { ok: false, error: 'Unknown milestone' };
  const existing = gameQueries.milestonesUnlocked(userId).find(r => r.milestone_id === id);
  if (existing) return { ok: true, via: existing.via as UnlockVia, energy: gameQueries.getEnergy(userId), already: true };
  const done = (via: UnlockVia, spent = 0) => { gameQueries.unlockMilestone(userId, id, via); gameQueries.recordEvent(userId, 'milestone_unlocked', { milestone: id, via, spent }); return { ok: true as const, via, energy: gameQueries.getEnergy(userId), already: false }; };
  if (m.cost === 0) {
    if (gameQueries.companionStats(userId).answeredCalls === 0) return { ok: false, error: 'This one opens with your first answered call' };
    return done('call');
  }
  if (daysTogether(userId) >= m.day) return done('days');
  const energy = gameQueries.getEnergy(userId);
  if (energy < m.cost) return { ok: false, error: `You need ${m.cost} ⚡ to open this early (you have ${energy}). It opens free on day ${m.day}.` };
  gameQueries.addEnergy(userId, -m.cost);
  return done('energy', m.cost);
}

/** Whether the player may travel to another town (the travel milestone is open). */
export function canTravel(userId: number): boolean {
  return gameQueries.milestonesUnlocked(userId).some(r => r.milestone_id === 'travel');
}
