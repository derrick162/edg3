import { describe, it, expect } from 'vitest';
import { classifyByKeywords, pickCuratedQuestion, isUsableQuestion, interpretAnswer, playerSideOfTranscript, cleanEcho, parseInterpretJson, type InterpretContext } from './interpret';
import { OPENING_QUESTION, themeById, GENERIC_FOLLOW_UPS } from './catalog';

const ctx: InterpretContext = { question: OPENING_QUESTION.text, askedQuestions: [], previousThemes: [] };

describe('classifyByKeywords', () => {
  it('maps the brief example (miss making music) to music', () => {
    expect(classifyByKeywords('I used to love making music, I had a guitar and played in a band').themeId).toBe('music');
  });
  it('maps cooking / nature / people answers', () => {
    expect(classifyByKeywords('baking bread on Sundays, the whole kitchen smelled amazing').themeId).toBe('cooking');
    expect(classifyByKeywords("hiking, I'd be out on the trail every weekend").themeId).toBe('nature');
    expect(classifyByKeywords('hanging out with my brother and my friends, just catching up').themeId).toBe('people');
  });
  it('falls back to spark when nothing matches', () => {
    expect(classifyByKeywords('um, not sure, maybe later').themeId).toBe('spark');
    expect(classifyByKeywords('').themeId).toBe('spark');
  });
  it('multi-word keywords count', () => {
    expect(classifyByKeywords('I miss our board game nights so much').themeId).toBe('play');
  });
});

describe('pickCuratedQuestion', () => {
  it('returns the first unasked theme follow-up, then generic, then wraps', () => {
    const music = themeById('music')!;
    expect(pickCuratedQuestion('music', [])).toBe(music.followUps[0]);
    expect(pickCuratedQuestion('music', [music.followUps[0]])).toBe(music.followUps[1]);
    expect(pickCuratedQuestion('music', music.followUps)).toBe(GENERIC_FOLLOW_UPS[0]);
    expect(pickCuratedQuestion('music', [...music.followUps, ...GENERIC_FOLLOW_UPS])).toBe(music.followUps[0]);
  });
  it('the brief\'s day-2 example is music\'s first follow-up', () => {
    expect(pickCuratedQuestion('music', [])).toBe("What's a song you wish you could play with someone again?");
  });
});

describe('isUsableQuestion / cleanEcho / parse', () => {
  it('accepts a plain one-line question and rejects junk', () => {
    expect(isUsableQuestion('What song would you play first?', [])).toBe(true);
    expect(isUsableQuestion('What song would you play first', [])).toBe(false);
    expect(isUsableQuestion('Why?', [])).toBe(false);
    expect(isUsableQuestion('What song would you play first?', ['what song would you play first?'])).toBe(false);
    expect(isUsableQuestion(42, [])).toBe(false);
  });
  it('trims and caps the echo', () => {
    expect(cleanEcho('  "making music with my old band"  ')).toBe('making music with my old band');
    expect(cleanEcho('one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen')).toMatch(/…$/);
    expect(cleanEcho(null)).toBeNull();
  });
  it('parses JSON embedded in prose', () => {
    expect(parseInterpretJson('Sure: {"theme":"music","echo":"x","nextQuestion":"y?"} done')).toEqual({ theme: 'music', echo: 'x', nextQuestion: 'y?' });
    expect(parseInterpretJson('no json here')).toBeNull();
  });
});

describe('playerSideOfTranscript', () => {
  it('keeps only User: lines when present', () => {
    expect(playerSideOfTranscript('AI: hi\nUser: I miss painting\nAI: nice\nUser: a lot')).toBe('I miss painting a lot');
  });
  it('falls back to the whole text', () => {
    expect(playerSideOfTranscript('I miss painting')).toBe('I miss painting');
  });
});

describe('interpretAnswer', () => {
  it('uses the model result when valid', async () => {
    const haiku = async () => '{"theme":"cooking","echo":"my grandmother\'s dumplings","nextQuestion":"Who would you make dumplings for this week?"}';
    const r = await interpretAnswer('I miss making dumplings with my grandmother', ctx, haiku);
    expect(r).toMatchObject({ themeId: 'cooking', echo: "my grandmother's dumplings", nextQuestion: 'Who would you make dumplings for this week?', source: 'model' });
    expect(r.summary).toMatch(/my grandmother's dumplings/);
  });
  it('falls back to keywords on bad JSON and on an unknown theme, keeping curated questions', async () => {
    const bad = await interpretAnswer('I miss playing guitar', ctx, async () => 'nope');
    expect(bad.themeId).toBe('music'); expect(bad.source).toBe('keywords');
    const unknown = await interpretAnswer('I miss playing guitar', ctx, async () => '{"theme":"skydiving","nextQuestion":"short"}');
    expect(unknown.themeId).toBe('music');
    expect(unknown.nextQuestion).toBe(themeById('music')!.followUps[0]);
  });
  it('never repeats an already-asked question even if the model proposes it', async () => {
    const q = themeById('music')!.followUps[0];
    const r = await interpretAnswer('guitar', { ...ctx, askedQuestions: [q] }, async () => `{"theme":"music","nextQuestion":"${q}"}`);
    expect(r.nextQuestion).not.toBe(q);
  });
  it('survives a throwing model', async () => {
    const r = await interpretAnswer('I miss swimming in the ocean and surfing', ctx, async () => { throw new Error('boom'); });
    expect(r.themeId).toBe('water'); expect(r.source).toBe('keywords');
  });
});
