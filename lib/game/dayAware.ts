/**
 * Zone3 — the guide knows what day it is. Things the player said on a call carry their own time words
 * ("tomorrow I'm walking with my dad"); read a day later, that "tomorrow" is today. Every prompt that
 * replays past calls labels each call with how long ago it was and states today's date, plus one rule
 * for re-reading time words. (Derrick, 2026-12-03: Orbit said "tomorrow" for a walk planned for today.)
 */

/** "Thursday, December 3" for a YYYY-MM-DD local date. */
export function longDate(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return ymd;
  return new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(d);
}

/** Whole days from `ymd` to `todayYmd` (both local YYYY-MM-DD). */
export function daysAgo(ymd: string, todayYmd: string): number {
  const a = Date.parse(`${ymd}T00:00:00Z`), b = Date.parse(`${todayYmd}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

/** "today (Thursday, December 3)", "yesterday (Wednesday, December 2)", "3 days ago (Monday, November 30)". */
export function whenSaid(ymd: string, todayYmd: string): string {
  const n = daysAgo(ymd, todayYmd);
  const rel = n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`;
  return `${rel} (${longDate(ymd)})`;
}

/** The lines every prompt that replays past calls gets: today's date, and how to read time words in old calls. */
export function dayAwareRule(firstName: string, todayYmd: string): string {
  return `Today is ${longDate(todayYmd)}. Each past call below is marked with the day it happened. Time words in what ${firstName} said belong to that day: "tomorrow" said yesterday means today, "tonight" said yesterday is already over, "this weekend" said last week may be past. Before you mention a plan, work out whether it is still ahead, happening today, or already over, and speak about it that way (for one that is over, ask how it went; never call a past day "tomorrow").`;
}
