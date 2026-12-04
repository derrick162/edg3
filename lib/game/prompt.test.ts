import { describe, it, expect } from 'vitest';
import { buildGameSystemPrompt, buildGameOpener, GAME_CALL_MAX_SECONDS, CLOSING_STYLES, closingStyleFor, closingsFromTranscripts, GAME_END_CALL_PHRASES, GAME_SIGN_OFF, signOff } from './prompt';
import { nextQuestionFor, freshQuestion, SAME_TOPIC_OFFER_AFTER, gameCallTuning, transcriberKeywords, gameIdleLines, GAME_START_SPEAKING_WAIT_SECONDS, GAME_IDLE_TIMEOUT_SECONDS, GAME_SILENCE_TIMEOUT_SECONDS } from './calls';
import { tuningOverrides } from '../vapi';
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
  it('opener: greeting, one short lead-in, the question; yesterday is not read out (call-quality pass 2026-12-03)', () => {
    // The question used to land 10 to 18 s in: the opener read the item note aloud, a first-person fragment that was never
    // written to be spoken. Now it is two short sentences and the question.
    expect(buildGameOpener({ ...base, isFirstGameCall: true, previousEcho: null })).toBe(`Hey Derrick, it's Vinyl. One question for you today. ${base.question}`);
    expect(buildGameOpener(base)).not.toContain('what you said about');
    expect(buildGameOpener(base)).toBe(`Hey Derrick, it's ${base.avatarName}. Here's today's question. ${base.question}`);
    const words = (t: string) => t.split(/\s+/).length;
    expect(words(buildGameOpener(base)) - words(base.question)).toBeLessThanOrEqual(9);
    // yesterday still reaches her, as context for one clause mid-call in her own words
    const p = buildGameSystemPrompt(base);
    expect(p).toContain('LAST CALL (yesterday): Derrick told you about "making music with your old band"');
    expect(p).toContain('"tomorrow" said yesterday means today');
    expect(buildGameSystemPrompt({ ...base, previousEchoWhen: '3 days ago (Monday, November 30)' })).toContain('LAST CALL (3 days ago (Monday, November 30))');
    expect(p).toMatch(/never read it out as written, and never open the call with it/);
  });
  it('turns are short, one question each, follow-ups quote their words, no coaching, no promises (call-quality pass 2026-12-03)', () => {
    const p = buildGameSystemPrompt(base);
    expect(p).toMatch(/at most two short sentences, then stop and listen/);
    expect(p).toMatch(/ONE question per turn/);
    expect(p).toMatch(/never a menu of options/);
    expect(p).toMatch(/carries one exact word or phrase they used/);
    expect(p).toMatch(/Never open a turn with "Got it", "Okay", "Yeah" or "So"/);
    expect(p).toMatch(/A friend, not a coach/);
    expect(p).toMatch(/never say you will remember, note, write down, follow up, bring something up tomorrow, call back or try again/);
    expect(p).toMatch(/voicemail greeting, a beep, a recorded menu or an automated voice/);
    expect(p).toMatch(/never say there is a mix up/);
    expect(p).toMatch(/Never mention a call they missed/);
  });
  it('the close is at most three sentences, no question, and always ends with the sign-off that hangs up', () => {
    const p = buildGameSystemPrompt(base);
    expect(p).toMatch(/at most three short sentences/);
    expect(p).toMatch(/ask no question in your goodbye/);
    expect(p).toContain(`"${signOff('Derrick')}"`);
    expect(signOff('Derrick')).toBe('Bye for now, Derrick.');
    expect(GAME_END_CALL_PHRASES).toContain(GAME_SIGN_OFF.toLowerCase());
    expect(p).toMatch(/If Derrick says goodbye first, or thanks you to wrap it up, skip the hint and say the sign-off at once/);
    // the decline path ends the same way
    expect(p).toMatch(/right where they left it, then "Bye for now, Derrick\."/);
    // the fixed sign-off is never listed as a line to avoid repeating
    const t = "AI: Hey Derrick.\nUser: Soup.\nAI: Soup on a cold day, I like that.\nAI: The quiet by the window might sound a little different soon.\nAI: Bye for now, Derrick.";
    expect(closingsFromTranscripts([t])).toEqual(['Soup on a cold day, I like that.', 'The quiet by the window might sound a little different soon.']);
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
    expect(buildGameOpener({ ...opts, offerNewTopic: false })).toBe(`Hey Derrick, it's Vinyl. Here's today's question. What song next?`);
    expect(p2).toMatch(/CHANGING THE SUBJECT/);
  });
});

describe('game call tuning (what the game passes into initiateCall; call-quality pass 2026-12-03)', () => {
  const t = gameCallTuning('a04', { firstName: 'Derrick', avatarName: 'Orbit' });
  it("boosts the two names on the call and none of v1's trading vocabulary", () => {
    expect(t.transcriber).toEqual({ provider: 'deepgram', model: 'nova-2', language: 'en', keywords: ['Derrick:2', 'Orbit:2'] });
    expect(JSON.stringify(t.transcriber)).not.toMatch(/gamma|theta|strike|credit|SPY|NVDA|Whoop|Edg3/);
    // Deepgram allows letters and digits only in a keyword; anything else is skipped rather than sent (a 400 would kill the call)
    expect(transcriberKeywords(['Jean-Luc', 'Mary Ann', '', null, undefined, 'Orbit', 'Orbit', 'Ana2'])).toEqual(['Orbit:2', 'Ana2:2']);
    expect(gameCallTuning('a04').transcriber).not.toHaveProperty('keywords');
  });
  it('waits before speaking, and the wait is what the override path sends to Vapi', () => {
    expect(t.startSpeakingWaitSeconds).toBe(GAME_START_SPEAKING_WAIT_SECONDS);
    expect(GAME_START_SPEAKING_WAIT_SECONDS).toBeGreaterThanOrEqual(1);
    const o = tuningOverrides(t, { transcriber: { provider: 'deepgram' }, endCallPhrases: ['goodbye'] });
    expect(o.extra.startSpeakingPlan).toEqual({ waitSeconds: GAME_START_SPEAKING_WAIT_SECONDS, smartEndpointingPlan: { provider: 'livekit' } });
    expect(o.extra.voicemailDetection).toEqual({ provider: 'vapi' });
    expect(o.extra.voicemailMessage).toMatch(/^Hey Derrick, it's Orbit\. Sounds like you're busy, and that's completely fine\. I was just calling for our usual chat\. .+ Talk soon\.$/);
    expect(o.extra.voicemailMessage).not.toMatch(/tomorrow|call (you )?(back|again)/i);
    expect(o.transcriber).toBe(t.transcriber); expect(o.endCallPhrases).toEqual([...GAME_END_CALL_PHRASES]);
    expect(o.messagePlan).toEqual({ idleMessages: gameIdleLines('Derrick'), idleTimeoutSeconds: GAME_IDLE_TIMEOUT_SECONDS, idleMessageMaxSpokenCount: 2 });
    expect(o.silenceTimeoutSeconds).toBe(GAME_SILENCE_TIMEOUT_SECONDS);
  });
  it("v1's briefing calls are untouched: no tuning means the old transcriber, idle lines, 40 s silence and no start-speaking override", () => {
    const o = tuningOverrides(null, { transcriber: { provider: 'deepgram', model: 'nova-2' }, endCallPhrases: ['have a focused day', 'goodbye'] });
    expect(o.transcriber).toEqual({ provider: 'deepgram', model: 'nova-2' });
    expect(o.endCallPhrases).toEqual(['have a focused day', 'goodbye']);
    expect(o.messagePlan.idleMessages).toHaveLength(3); expect(o.messagePlan.idleTimeoutSeconds).toBe(10);
    expect(o.silenceTimeoutSeconds).toBe(40);
    expect(o.extra).toEqual({});
  });
  it("idle lines are hers, two at most, gentle, and leave room to think before the call ends", () => {
    expect(t.idleMessages).toHaveLength(2); expect(t.idleMessageMaxSpokenCount).toBe(2);
    for (const l of t.idleMessages ?? []) { expect(l).not.toMatch(/let you go|hold|call me back|\u2014/); expect(l.split(' ').length).toBeLessThanOrEqual(8); }
    expect(t.idleMessages?.[1]).toContain('Derrick');
    expect(GAME_IDLE_TIMEOUT_SECONDS).toBeGreaterThanOrEqual(12);
    expect(GAME_IDLE_TIMEOUT_SECONDS * 2).toBeLessThanOrEqual(GAME_SILENCE_TIMEOUT_SECONDS);
  });
  it('she can hang up (the sign-off ends the call), voicemail is detected, and none of v1\'s tools come along', () => {
    expect(t.endCallPhrases).toEqual(['bye for now', 'goodbye']);
    expect(t.voicemailDetection).toEqual({ provider: 'vapi' });
    expect(t.noTools).toBe(true);
    // the door call passes no names: no voicemail message is promised to a friend
    expect(gameCallTuning('a04')).not.toHaveProperty('voicemailMessage');
  });
});
