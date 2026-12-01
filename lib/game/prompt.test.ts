import { describe, it, expect } from 'vitest';
import { buildGameSystemPrompt, buildGameOpener, GAME_CALL_MAX_SECONDS } from './prompt';

const base = { firstName: 'Derrick', dateStr: 'Tuesday December 2', question: "What's a song you wish you could play with someone again?", isFirstGameCall: false, previousEcho: 'making music with your old band' };

describe('game prompt', () => {
  it('asks exactly the one question and tells Edge to listen, then end the call', () => {
    const p = buildGameSystemPrompt(base);
    expect(p).toContain('exactly ONE question');
    expect(p).toContain(base.question);
    expect(p).toMatch(/LISTEN/);
    expect(p).toMatch(/end the call/i);
    expect(p).toContain('Derrick');
  });
  it('keeps it out of briefing territory', () => {
    const p = buildGameSystemPrompt(base);
    expect(p).toMatch(/No calendar, no priorities, no advice/);
    expect(p).not.toMatch(/tool/i);
  });
  it('opener explains the game on the first call and references yesterday afterwards', () => {
    expect(buildGameOpener({ ...base, isFirstGameCall: true, previousEcho: null })).toMatch(/One question today/);
    expect(buildGameOpener(base)).toContain('Yesterday you told me about making music with your old band');
    expect(buildGameOpener({ ...base, previousEcho: null })).toBe(`Derrick, it's Edge. Today's question: ${base.question}`);
  });
  it('caps the call at three minutes plus margin', () => {
    expect(GAME_CALL_MAX_SECONDS).toBeGreaterThanOrEqual(180);
    expect(GAME_CALL_MAX_SECONDS).toBeLessThanOrEqual(300);
  });
});
