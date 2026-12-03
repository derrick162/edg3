/**
 * Zone3 — the pond game: level shapes ramp (and only ramp), pad positions wrap, the landing check
 * honours the wrap, the energy clamp, and banking a run once a day (server side + the ⚡ ledger).
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH;
process.env.DB_PATH = ':memory:';

const { getDb, gameQueries } = await import('../db');
const { POND_COLS, POND_LIVES, POND_MAX_LEVEL, POND_GOAL_ID, pondLevel, padCentres, padAt, wrapDist, pondEnergy } = await import('./pond');
const { pondStatus, recordPondRun } = await import('./pondRun');
const { energyLedger } = await import('./energyLedger');

afterAll(() => { process.env.DB_PATH = ORIGINAL_DB_PATH; });
beforeEach(() => {
  const db = getDb();
  for (const t of ['game_goal_log', 'game_milestones', 'game_events', 'game_world_items', 'game_calls', 'game_players']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare("INSERT OR IGNORE INTO users (id, email, password_hash, name, phone_number, timezone) VALUES (1, 'h@example.com', 'x', 'Derrick F', '+15550001111', 'America/Toronto')").run();
  gameQueries.upsertPlayer(1, 'a01', '09:00');
});

describe('levels', () => {
  it('ramp from a stroll to a sprint and never get easier', () => {
    let prevRows = 0, prevPadLen = Infinity;
    for (let l = 1; l <= POND_MAX_LEVEL; l++) {
      const def = pondLevel(l);
      expect(def.level).toBe(l);
      expect(def.rows.length).toBeGreaterThanOrEqual(4);
      expect(def.rows.length).toBeLessThanOrEqual(7);
      expect(def.rows.length).toBeGreaterThanOrEqual(prevRows);
      prevRows = def.rows.length;
      for (const r of def.rows) {
        expect(r.speed).toBeGreaterThan(0);
        expect(r.padLen).toBeGreaterThanOrEqual(1.35);
        expect(r.padLen).toBeLessThanOrEqual(prevPadLen);
        expect([2, 3]).toContain(r.pads);
        expect([1, -1]).toContain(r.dir);
      }
      prevPadLen = def.rows[0].padLen;
    }
    // the last levels are strictly faster than the first
    expect(pondLevel(10).rows[0].speed).toBeGreaterThan(pondLevel(1).rows[0].speed);
    expect(pondLevel(10).rows[0].padLen).toBeLessThan(pondLevel(1).rows[0].padLen);
  });
  it('clamp out-of-range levels and are deterministic', () => {
    expect(pondLevel(0).level).toBe(1);
    expect(pondLevel(99).level).toBe(POND_MAX_LEVEL);
    expect(pondLevel(3)).toEqual(pondLevel(3));
    expect(POND_LIVES).toBe(3);
  });
});

describe('pads', () => {
  const row = { speed: 1, dir: 1 as const, padLen: 2, pads: 3, offset: 0.5 };
  it('centres stay wrapped into [0, POND_COLS) and move with time', () => {
    for (const t of [0, 1.3, 57.9, 1000]) {
      const c = padCentres(row, t);
      expect(c).toHaveLength(3);
      for (const x of c) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(POND_COLS); }
    }
    expect(padCentres(row, 1)[0]).toBeCloseTo(1.5, 5);
    const back = { ...row, dir: -1 as const };
    expect(padCentres(back, 1)[0]).toBeCloseTo(POND_COLS - 0.5, 5);
  });
  it('padAt lands on a pad, misses open water, and sees across the wrap', () => {
    expect(padAt(row, 0, 0.5)).toBe(0);                    // dead centre
    expect(padAt(row, 0, 0.5 + 3)).toBe(1);                // next pad (spacing = 3)
    expect(padAt(row, 0, 2.0)).toBeNull();                 // open water: 1.5 from both pads, reach is 1.35
    const edge = { speed: 0, dir: 1 as const, padLen: 2, pads: 1, offset: 8.8 };
    expect(padAt(edge, 0, 0.1)).toBe(0);                   // wrapped distance 0.3
    expect(wrapDist(8.8, 0.1)).toBeCloseTo(0.3, 5);
  });
});

describe('energy', () => {
  it('1 ⚡ per level crossed, clamped to 0..10 whole points', () => {
    expect(pondEnergy(0)).toBe(0);
    expect(pondEnergy(1)).toBe(1);
    expect(pondEnergy(7)).toBe(7);
    expect(pondEnergy(10)).toBe(10);
    expect(pondEnergy(99)).toBe(10);
    expect(pondEnergy(-3)).toBe(0);
    expect(pondEnergy(2.9)).toBe(2);
    expect(pondEnergy(NaN)).toBe(0);
  });
});

describe('banking a run', () => {
  it('the first run that crosses a level banks the ⚡; later runs change nothing', () => {
    expect(pondStatus(1)).toMatchObject({ playedToday: false, todayLevel: null, best: 0, energy: 0 });
    const r1 = recordPondRun(1, 4); if (!r1.ok) throw new Error(r1.error);
    expect(r1).toMatchObject({ created: true, level: 4, gained: 4, energy: 4 });
    const r2 = recordPondRun(1, 9); if (!r2.ok) throw new Error(r2.error);
    expect(r2).toMatchObject({ created: false, gained: 0, energy: 4 });
    expect(pondStatus(1)).toMatchObject({ playedToday: true, todayLevel: 4, best: 4, energy: 4 });
  });
  it('a run that crossed nothing uses up the day (level 0, nothing banked); a later run that day changes nothing', () => {
    const r0 = recordPondRun(1, 0); if (!r0.ok) throw new Error(r0.error);
    expect(r0).toMatchObject({ created: true, level: 0, gained: 0, energy: 0 });
    expect(pondStatus(1)).toMatchObject({ playedToday: true, todayLevel: 0 });
    const r1 = recordPondRun(1, 5); if (!r1.ok) throw new Error(r1.error);
    expect(r1).toMatchObject({ created: false, gained: 0, energy: 0 });
  });
  it('refuses levels that are not real', () => {
    expect(recordPondRun(1, 11)).toMatchObject({ ok: false });
    expect(recordPondRun(1, '5' as unknown as number)).toMatchObject({ ok: false });
    expect(recordPondRun(1, Infinity)).toMatchObject({ ok: false });
    expect(pondStatus(1).playedToday).toBe(false);
  });
  it('shows up in the ⚡ ledger by name, and the ledger still adds up', () => {
    const r = recordPondRun(1, 6); if (!r.ok) throw new Error(r.error);
    const ledger = energyLedger(1);
    const entry = ledger.entries.find(e => e.emoji === '🐸');
    expect(entry).toMatchObject({ amount: 6, label: expect.stringMatching(/Pond game: crossed 6 levels/) });
    expect(ledger.balance).toBe(6);
    expect(ledger.earned).toBe(6);
    expect(ledger.entries.some(e => e.emoji === '🧮')).toBe(false);
    const row = gameQueries.goalLogFor(1, new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' })).find(x => x.goal_id === POND_GOAL_ID);
    expect(row?.ref_id).toBe(6);
  });
});
