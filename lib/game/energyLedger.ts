/**
 * Zone3 — where your ⚡ came from (founder ask 2026-12-02: tapping the energy chip should show every way it was
 * earned). Built from the goal log (goals + guided reflections, each credited once a day) and the milestones opened
 * with energy. Values come from today's catalog; if the stored balance differs (an older value, a manual change),
 * the difference shows as one honest "earlier adjustments" line so the list always adds up.
 */
import { gameQueries, doorQueries, userQueries, effectiveTimezone, type GamePlayer } from '../db';
import { todayInTz } from '../time';
import { petSpeciesById, petImage } from './pets';
import { LETTER_ENERGY, LETTER_GOAL_PREFIX } from './mailbox';
import { resolveGoal } from './customGoals';
import { reflectionById } from './reflections';
import { milestoneById } from './milestones';
import { avatarById } from './catalog';
import { POND_GOAL_ID, pondEnergy } from './pond';
import { WELCOME_GIFT_ENERGY, WELCOME_GIFT_GOAL_ID } from './welcomeGift';
import { ADVENTURE_ENERGY, ADVENTURE_GOAL_PREFIX, adventureTypeById } from './adventure';

/** `kind` + `goalId` (2026-12-03) let the panel draw the silver-and-copper icon; `emoji` stays as the fallback. */
export type LedgerKind = 'goal' | 'pond' | 'letter' | 'gift' | 'reflection' | 'adventure' | 'milestone' | 'pet' | 'adjust';
export interface LedgerEntry { date: string; emoji: string; label: string; amount: number; kind: LedgerKind; goalId?: string; /** a player's own goal: the icon they picked */ icon?: string }
export interface EnergyLedger { balance: number; earned: number; spent: number; entries: LedgerEntry[] }

export function energyLedger(userId: number): EnergyLedger {
  const player = gameQueries.getPlayer(userId) as GamePlayer | undefined;
  const companion = (player && avatarById(player.avatar_id)?.name) || 'your companion';
  const entries: LedgerEntry[] = [];
  for (const r of gameQueries.goalLogAll(userId)) {
    if (r.goal_id === POND_GOAL_ID) {
      const n = pondEnergy(r.ref_id ?? 0); if (n <= 0) continue;
      entries.push({ kind: 'pond', date: r.date, emoji: '🐸', label: `Pond game: crossed ${n === 1 ? '1 level' : `${n} levels`}`, amount: n });
    } else if (r.goal_id.startsWith(LETTER_GOAL_PREFIX)) {
      const l = doorQueries.getLetter(userId, Number(r.goal_id.slice(LETTER_GOAL_PREFIX.length)));
      entries.push({ kind: 'letter', date: r.date, emoji: '✉️', label: `A letter from ${l?.friend_name ?? 'a friend'}`, amount: LETTER_ENERGY });
    } else if (r.goal_id === WELCOME_GIFT_GOAL_ID) {
      entries.push({ kind: 'gift', date: r.date, emoji: '🎁', label: `Your welcome gift from ${companion}`, amount: WELCOME_GIFT_ENERGY });
    } else if (r.goal_id.startsWith(ADVENTURE_GOAL_PREFIX)) {
      const adv = gameQueries.getAdventure(userId, Number(r.goal_id.slice(ADVENTURE_GOAL_PREFIX.length)));
      const t = adv ? adventureTypeById(adv.type_id) : undefined;
      entries.push({ kind: 'adventure', date: r.date, emoji: '🥾', label: `${companion} back from ${t?.label ?? 'an adventure'}`, amount: ADVENTURE_ENERGY });
    } else if (r.goal_id.startsWith('reflection:')) {
      const ref = reflectionById(r.goal_id.slice('reflection:'.length)); if (!ref) continue;
      entries.push({ kind: 'reflection', date: r.date, emoji: ref.emoji, label: `Reflection: ${ref.title}`, amount: ref.energy });
    } else {
      const g = resolveGoal(userId, r.goal_id, true); if (!g) continue;
      const how = r.source === 'photo' ? ' (photo)' : r.source === 'call' ? ' (on a call)' : '';
      entries.push({ kind: 'goal', goalId: g.id, date: r.date, emoji: g.emoji, label: g.text.replace('{avatar}', companion) + how, amount: g.energy, ...(g.icon ? { icon: g.icon } : {}) });
    }
  }
  for (const m of gameQueries.milestonesUnlocked(userId)) {
    if (m.via !== 'energy') continue;
    const ms = milestoneById(m.milestone_id); if (!ms || !ms.cost) continue;
    entries.push({ kind: 'milestone', date: m.unlocked_at.slice(0, 10), emoji: ms.emoji, label: `Opened early: ${ms.title}`, amount: -ms.cost });
  }
  // pet meals spend energy (Derrick, 2026-12-03), dated on the player's own day
  const pet = gameQueries.getPet(userId);
  if (pet) {
    const u = userQueries.findById(userId); const tz = u ? effectiveTimezone(u) : 'UTC';
    const sp = petSpeciesById(pet.species);
    for (const m of gameQueries.petMeals(userId)) {
      const at = new Date(m.fed_at.includes('T') ? m.fed_at : m.fed_at.replace(' ', 'T') + 'Z');
      let date = m.fed_at.slice(0, 10); try { date = todayInTz(tz, at); } catch { /* keep the UTC day */ }
      entries.push({ kind: 'pet', date, emoji: '🍎', label: `A meal for ${pet.name}`, amount: -m.energy, ...(sp ? { icon: petImage(sp.id) } : {}) });
    }
  }
  entries.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const balance = gameQueries.getEnergy(userId);
  const sum = entries.reduce((n, e) => n + e.amount, 0);
  if (sum !== balance) entries.push({ kind: 'adjust', date: '', emoji: '🧮', label: 'Earlier adjustments', amount: balance - sum });
  return {
    balance,
    earned: entries.filter(e => e.amount > 0).reduce((n, e) => n + e.amount, 0),
    spent: -entries.filter(e => e.amount < 0).reduce((n, e) => n + e.amount, 0),
    entries,
  };
}
