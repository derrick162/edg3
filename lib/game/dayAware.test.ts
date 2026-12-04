import { describe, it, expect } from 'vitest';
import { longDate, daysAgo, whenSaid, dayAwareRule } from './dayAware';

describe('the guide knows what day it is', () => {
  it('labels a past call relative to today', () => {
    expect(longDate('2026-12-03')).toBe('Thursday, December 3');
    expect(daysAgo('2026-12-02', '2026-12-03')).toBe(1);
    expect(daysAgo('2026-11-30', '2026-12-03')).toBe(3); // across a month end
    expect(whenSaid('2026-12-03', '2026-12-03')).toBe('today (Thursday, December 3)');
    expect(whenSaid('2026-12-02', '2026-12-03')).toBe('yesterday (Wednesday, December 2)');
    expect(whenSaid('2026-11-30', '2026-12-03')).toBe('3 days ago (Monday, November 30)');
  });
  it('tells the model to re-read time words from the day they were said', () => {
    const r = dayAwareRule('Derrick', '2026-12-03');
    expect(r).toContain('Today is Thursday, December 3');
    expect(r).toContain('"tomorrow" said yesterday means today');
  });
});
