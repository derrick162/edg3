/**
 * Zone3 — the pond game, server side. The first run of the day that crosses at least one level
 * banks the day's ⚡ (one game_goal_log row per day under minigame:pond, level kept in ref_id,
 * same idempotent pattern as Home goals). Later runs change nothing: the game calls them practice.
 */
import { gameQueries } from '../db';
import { todayFor } from './goals';
import { POND_GOAL_ID, POND_MAX_LEVEL, pondEnergy } from './pond';

export interface PondStatus {
  playedToday: boolean;
  /** today's banked level (null when today's run is still open) */
  todayLevel: number | null;
  /** best banked level across all days */
  best: number;
  energy: number;
}

export function pondStatus(userId: number): PondStatus {
  const row = gameQueries.goalLogFor(userId, todayFor(userId)).find(r => r.goal_id === POND_GOAL_ID);
  return {
    playedToday: !!row,
    todayLevel: row ? pondEnergy(row.ref_id ?? 0) : null,
    best: pondEnergy(gameQueries.goalBestRef(userId, POND_GOAL_ID)),
    energy: gameQueries.getEnergy(userId),
  };
}

export type PondRunResult =
  | { ok: true; created: boolean; level: number; gained: number; energy: number }
  | { ok: false; error: string };

/** Bank a run that crossed `level` levels (1..10). Only the first banked run a day earns ⚡. */
export function recordPondRun(userId: number, level: unknown): PondRunResult {
  if (typeof level !== 'number' || !Number.isFinite(level)) return { ok: false, error: 'level required' };
  const lvl = Math.floor(level);
  // 0 = the run crossed nothing: it still uses up today's run (Derrick, 2026-12-02: one run a day, no replays)
  if (lvl < 0 || lvl > POND_MAX_LEVEL) return { ok: false, error: `level must be 0 to ${POND_MAX_LEVEL}` };
  // source 'check': the column's CHECK allows call | photo | check, and a pond run is self-reported
  const created = gameQueries.logGoal(userId, todayFor(userId), POND_GOAL_ID, 'check', lvl);
  const gained = created ? pondEnergy(lvl) : 0;
  const energy = created ? gameQueries.addEnergy(userId, gained) : gameQueries.getEnergy(userId);
  if (created) gameQueries.recordEvent(userId, 'pond_played', { level: lvl, energy: gained });
  return { ok: true, created, level: lvl, gained, energy };
}
