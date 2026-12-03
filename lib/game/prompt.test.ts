import { describe, it, expect } from 'vitest';
import { buildGameSystemPrompt, buildGameOpener, GAME_CALL_MAX_SECONDS, CLOSING_STYLES, closingStyleFor, closingsFromTranscripts } from './prompt';
import { nextQuestionFor, freshQuestion, SAME_TOPIC_OFFER_AFTER } from './calls';
import { OPENING_QUESTION, GENERIC_FOLLOW_UPS, themeById } from './catalog';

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
  it('closes mysteriously and never names the object', () => {
    const p = buildGameSystemPrompt(base);
    expect(p).toMatch(/CLOSING — MYSTERIOUS/);
    expect(p).toMatch(/Never name an object/);
    expect(p).toMatch(/never say "I'll build\/add\/work on"/);
    expect(p).not.toMatch(/I'll go build that into your town/);
  });
  it('hands the companion no stock ending to copy (the old example lines are gone)', () => {
    const p = buildGameSystemPrompt(base);
    expect(p).not.toContain('sitting alone at the table');
    expect(p).not.toContain('I learned a bit more about you today.');
    expect(p).not.toContain('Come take a look when you get a minute. Talk tomorrow.');
    expect(p).not.toContain('a few more keys');
  });
  it('rotates the closing style call by call, with no repeat for ten calls', () => {
    const seen = Array.from({ length: CLOSING_STYLES.length }, (_, i) => closingStyleFor(i));
    expect(new Set(seen).size).toBe(CLOSING_STYLES.length);
    for (let i = 0; i < 30; i++) expect(closingStyleFor(i)).not.toBe(closingStyleFor(i + 1));
    expect(buildGameSystemPrompt({ ...base, callCount: 3 })).toContain(closingStyleFor(3));
    expect(buildGameSystemPrompt({ ...base, callCount: 4 })).not.toContain(closingStyleFor(3));
  });
  it('lists recent endings and forbids repeating them', () => {
    const t = "AI: Hey Derrick, it's Orbit.\nUser: My sister, coffee and music.\nAI: Oh I love that.\nAI: I have a feeling I might not be sitting alone at the table for long.\nAI: Come take a look. Talk tomorrow.";
    const recent = closingsFromTranscripts([t, null, '']);
    expect(recent).toEqual(['I have a feeling I might not be sitting alone at the table for long.', 'Come take a look. Talk tomorrow.']);
    const p = buildGameSystemPrompt({ ...base, recentClosings: recent });
    expect(p).toMatch(/NEVER repeat these lines/);
    expect(p).toContain('sitting alone at the table for long');
    expect(buildGameSystemPrompt(base)).not.toMatch(/NEVER repeat these lines/);
  });
  it('opener explains the game on the first call and references yesterday afterwards', () => {
    expect(buildGameOpener({ ...base, isFirstGameCall: true, previousEcho: null })).toMatch(/it's Vinyl\. I've been getting the place ready for you/);
    expect(buildGameOpener(base)).toContain("what you said about making music with your old band");
    expect(buildGameOpener({ ...base, previousEcho: null })).toBe(`Hey Derrick, it's ${base.avatarName}. Here's today's question: ${base.question}`);
  });
  it('never cuts a real conversation short: the ceiling is a safety net, and the script has no clock', () => {
    // Derrick was cut off at exactly 4 minutes (the old 240 s cap) mid-conversation on 2026-12-02
    expect(GAME_CALL_MAX_SECONDS).toBeGreaterThanOrEqual(600);
    expect(GAME_CALL_MAX_SECONDS).toBeLessThanOrEqual(1800);
    const p = buildGameSystemPrompt(base);
    expect(p).not.toMatch(/three minutes/);
    expect(p).toMatch(/no time limit/);
  });
});

describe('same topic two calls running → offer a change, and "something else" never goes back', () => {
  const call = (theme: string, q: string, next: string | null) => ({ status: 'answered', question_text: q, next_question: next, theme_id: theme });
  it('counts the same-theme streak and supplies a fresh question from another theme', () => {
    const music = themeById('music')!;
    const one = nextQuestionFor([call('music', OPENING_QUESTION.text, music.followUps[0])]);
    expect(one.sameTopicStreak).toBe(1);
    const two = nextQuestionFor([call('music', music.followUps[0], music.followUps[1]), call('music', OPENING_QUESTION.text, music.followUps[0])]);
    expect(two.sameTopicStreak).toBe(SAME_TOPIC_OFFER_AFTER);
    expect(two.text).toBe(music.followUps[1]);
    expect(two.altText).not.toBe(OPENING_QUESTION.text);
    expect(music.followUps).not.toContain(two.altText);
    expect(GENERIC_FOLLOW_UPS).toContain(two.altText);
    const mixed = nextQuestionFor([call('cooking', 'x?', null), call('music', OPENING_QUESTION.text, null)]);
    expect(mixed.sameTopicStreak).toBe(1);
  });
  it('freshQuestion skips the opener and anything already asked', () => {
    const asked = [OPENING_QUESTION.text, ...GENERIC_FOLLOW_UPS];
    const q = freshQuestion('music', asked);
    expect(q).not.toBe(OPENING_QUESTION.text); expect(asked).not.toContain(q);
  });
  it('the opener offers the choice and the prompt forbids going back to an earlier question', () => {
    const opts = { firstName: 'Derrick', avatarName: 'Vinyl', dateStr: 'Monday, December 1', question: 'What song next?', isFirstGameCall: false, previousEcho: null, altQuestion: GENERIC_FOLLOW_UPS[0], offerNewTopic: true, topicLabel: 'Music' };
    expect(buildGameOpener(opts)).toMatch(/on music the last couple of calls/);
    expect(buildGameOpener(opts)).toMatch(/try something new/);
    const p = buildGameSystemPrompt(opts);
    expect(p).toContain(GENERIC_FOLLOW_UPS[0]);
    expect(p).toMatch(/Never go back to an earlier question/);
    // without a streak the opener is the normal one, but the switch rule still applies
    const p2 = buildGameSystemPrompt({ ...opts, offerNewTopic: false });
    expect(buildGameOpener({ ...opts, offerNewTopic: false })).toBe(`Hey Derrick, it's Vinyl. Here's today's question: What song next?`);
    expect(p2).toMatch(/CHANGING THE SUBJECT/);
  });
});
