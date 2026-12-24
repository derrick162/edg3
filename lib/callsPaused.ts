/**
 * Founder kill switch (2026-11-03; widened 2026-12-23). AUTO_CALLS_PAUSED=1 on the Railway service stops
 * everything that spends money on a timer: the daily briefing, the Whoop gratitude auto-call, the Zone 3
 * daily call for every player, and the background jobs that ask Claude to prepare for those calls.
 * Calls a person asks for ("call me now", journal, reflections) and inbound calls are untouched.
 * Unset or anything else = everything runs. Kept free of imports so any module can read it.
 */
export function autoCallsPaused(): boolean {
  return process.env.AUTO_CALLS_PAUSED?.trim() === '1';
}
