import { describe, it, expect } from 'vitest';
import { skyMoodToday, skyMoodForTheme, applySkyMood, skyMoodLine, weatherMood } from './skyMood';
import { daylight } from './daylight';

describe('today\'s sky after a call', () => {
  it('comes from the newest answered call dated today', () => {
    const calls = [
      { id: 3, date: '2026-12-02', status: 'missed', themeId: null },
      { id: 2, date: '2026-12-02', status: 'answered', themeId: 'nature' },
      { id: 1, date: '2026-12-02', status: 'answered', themeId: 'stars' },
      { id: 0, date: '2026-12-01', status: 'answered', themeId: 'people' },
    ];
    expect(skyMoodToday(calls, '2026-12-02')).toBe('bright');
    expect(skyMoodToday(calls, '2026-12-03')).toBeNull();
    expect(skyMoodToday([], '2026-12-02')).toBeNull();
  });
  it('every theme (and no theme) maps to a mood', () => {
    expect(skyMoodForTheme('stars')).toBe('starry');
    expect(skyMoodForTheme('people')).toBe('golden');
    expect(skyMoodForTheme(null)).toBe('golden');
    expect(skyMoodForTheme('unknown')).toBe('golden');
  });
  it('tints the time of day without turning night into day', () => {
    const noon = daylight(12), midnight = daylight(0);
    expect(applySkyMood(noon, null)).toBe(noon);
    expect(applySkyMood(noon, 'bright').sunIntensity).toBeGreaterThan(noon.sunIntensity);
    const n = applySkyMood(midnight, 'bright');
    expect(n.stars).toBeGreaterThanOrEqual(midnight.stars);
    expect(n.lamps).toBe(midnight.lamps);
    expect(applySkyMood(midnight, 'starry').stars).toBe(1);
    expect(applySkyMood(noon, 'golden').sun).not.toBe(noon.sun);
    expect(skyMoodLine('bright', false)).toMatch(/sunshine/);
  });
  it('changes the sky only when the player talks about the weather or the sky', () => {
    expect(weatherMood("I'm grateful I could go outside, the weather was so nice, and for my friend Gabby")).toBe('bright');
    expect(weatherMood('we sat out and looked at the stars')).toBe('starry');
    expect(weatherMood('the sunset over the lake')).toBe('golden');
    expect(weatherMood('my sister, coffee and a good song')).toBeNull();
    expect(weatherMood('')).toBeNull();
  });
});
