import { describe, it, expect } from 'vitest';
import { buildGameSystemPrompt, buildGameOpener, GAME_CALL_MAX_SECONDS } from './prompt';

const base = { firstName: 'Derrick', avatarName: 'Vinyl', dateStr: 'Tuesday December 2', question: "What's a song you wish you could play with someone again?", isFirstGameCall: false, previousEcho: 'making music with your old band' };

describe('game prompt', () => {
  it('asks the headline question, then specific follow-ups, and forbids lazy prompts', () => {
    const p = buildGameSystemPrompt(base);
    expect(p).toContain(base.question);
    expect(p).toMatch(/two or three SPECIFIC follow-up questions/);
    expect(p).toMatch(/NEVER say "say more"/);
    expect(p).toContain('Derrick');
  });
  it('allows a little small talk but keeps it out of briefing territory', () => {
    const p = buildGameSystemPrompt(base);
    expect(p).toMatch(/Small talk is welcome/);
    expect(p).toMatch(/no coaching, no advice, no productivity talk, no calendar/);
  });
  it('closes mysteriously, naming the avatar and never the object', () => {
    const p = buildGameSystemPrompt(base);
    expect(p).toContain('I learned a bit more about you today.');
    expect(p).toContain('Vinyl might be getting a few more keys');
    expect(p).toMatch(/Never name an object/);
    expect(p).toMatch(/never say "I'll build\/add\/work on"/);
    expect(p).not.toMatch(/I'll go build that into your town/);
  });
  it('opener explains the game on the first call and references yesterday afterwards', () => {
    expect(buildGameOpener({ ...base, isFirstGameCall: true, previousEcho: null })).toMatch(/getting Vinyl's town ready/);
    expect(buildGameOpener(base)).toContain("what you said about making music with your old band");
    expect(buildGameOpener({ ...base, previousEcho: null })).toBe(`Hey Derrick, it's Edge. Here's today's question: ${base.question}`);
  });
  it('caps the call at three minutes plus margin', () => {
    expect(GAME_CALL_MAX_SECONDS).toBeGreaterThanOrEqual(180);
    expect(GAME_CALL_MAX_SECONDS).toBeLessThanOrEqual(300);
  });
});
