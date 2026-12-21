/** Zone3 — the daily opener: thirty days of true, plain lines, with a picture for each. */
import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { dailyOpener, energyAsk, localDayKey, DAILY_OPENER_DAYS } from './dailyOpener';

describe('daily opener', () => {
  it('has thirty distinct days, each with a picture on disk, and wraps after that', () => {
    const titles = new Set<string>(); const lines = new Set<string>();
    for (let d = 1; d <= DAILY_OPENER_DAYS; d++) {
      const o = dailyOpener(d);
      titles.add(o.title); lines.add(o.line);
      expect(existsSync(`public${o.picture}`)).toBe(true);
    }
    expect(titles.size).toBe(DAILY_OPENER_DAYS);
    expect(lines.size).toBe(DAILY_OPENER_DAYS);
    expect(dailyOpener(31)).toEqual(dailyOpener(1));
    expect(dailyOpener(0)).toEqual(dailyOpener(1));
    expect(dailyOpener(-5)).toEqual(dailyOpener(1));
  });

  it('reads as plain, introspective copy: no em dashes, no weekday puns, no counts, no avatar or town', () => {
    for (let d = 1; d <= DAILY_OPENER_DAYS; d++) {
      const o = dailyOpener(d);
      for (const t of [o.title, o.line]) {
        expect(t).not.toMatch(/[—–]/);
        expect(t).not.toMatch(/monday|tuesday|wednesday|thursday|friday|saturday|sunday/i);
        expect(t).not.toMatch(/\b(a week|two weeks|three weeks|a month|day \d+|\d+ days)\b/i);
        expect(t).not.toMatch(/\b(avatar|town)\b/i);
        expect(t.length).toBeLessThan(70);
      }
      expect(o.line).toMatch(/^I /);
    }
  });

  it('asks the player to fill the guide up, with the right pronoun', () => {
    expect(energyAsk('a04', 'Orbit')).toBe('Help Orbit fill up on energy today. It brings her home from exploring sooner.');
    expect(energyAsk('a01', 'Vinyl')).toMatch(/brings him home/);
    expect(energyAsk('a09', 'Patch')).toMatch(/brings them home/);
  });

  it('keys "seen today" by the local calendar day', () => {
    expect(localDayKey(new Date(2026, 11, 3, 23, 59))).toBe('2026-12-03');
    expect(localDayKey(new Date(2026, 0, 9, 0, 1))).toBe('2026-01-09');
  });
});
