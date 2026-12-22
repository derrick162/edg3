/**
 * Zone3 — "is the text still true?" checks. Runs with every test run (so before every deploy).
 * Founder ask 2026-12-02: the Milestones panel said the Gratitude Tree was "still being built" after it was built,
 * and the garden milestone promised watering and photo flowers that do not exist. Text that describes the game must
 * match the game. The daily copy review (specs/zone3-copy-check.md) keeps these lists current.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { MILESTONES } from './milestones';
import { fallbackSummary } from './interpret';
import { PLANET_ITEMS } from './catalog';
import { giftReflection } from './welcomeGift';
import { REFLECTIONS } from './reflections';
import { buildGameOpener, buildGameSystemPrompt } from './prompt';
import { gameCallTuning, gameIdleLines, nextQuestionFor } from './calls';
import { ROOM_CLOSING_STYLES } from './prompt';
import { callSignals } from './items';
import { ADVENTURE_TYPES, buildAdventureStoryPrompt, fallbackStory } from './adventure';
import { VOICEMAIL_FALLBACK_LINES } from './voicemail';
import { FALLBACK_WINDOW_LINES, FRESH_FALLBACK_WINDOW_LINES, NEEDS_TWO_CALLS, WINDOW_ANGLES, buildWindowLinePrompt } from './windowLine';
import { energyAsk } from './dailyOpener';

/** Features that do not exist yet. A BUILT milestone must not promise any of them. Remove a word when it ships. */
const NOT_BUILT_YET = [/\bwater(ing|s)?\b/i, /photo .*flower/i, /\bvoice clips?\b/i, /your own voice/i, /\boverlook\b/i, /\btrail\b/i];

describe('game text matches the game', () => {
  it('a milestone is "built" exactly when it has somewhere to go', () => {
    for (const m of MILESTONES) expect({ id: m.id, go: !!m.go }).toEqual({ id: m.id, go: m.built });
  });
  it('built milestones promise only things that exist', () => {
    for (const m of MILESTONES.filter(x => x.built)) {
      for (const re of NOT_BUILT_YET) expect({ id: m.id, text: `${m.opens} ${m.why}`, mentions: re.test(`${m.opens} ${m.why}`) ? String(re) : null }).toMatchObject({ mentions: null });
    }
  });
  it('"still being built" only ever shows for unbuilt milestones', () => {
    const panel = readFileSync('app/game/MilestonesPanel.tsx', 'utf8');
    const lines = panel.split('\n').filter(l => /still being built/i.test(l));
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(l).toMatch(/!m\.built/);
  });
  it('the starter plan fills in the companion\'s name (Derrick saw "Take {avatar}\'s call" on 2026-12-02)', () => {
    const src = readFileSync('app/game/Onboarding.tsx', 'utf8');
    expect(src).toMatch(/g\.text\.replace\('\{avatar\}', avatarName\)/);
    expect(src).not.toMatch(/<span>\{g\.text\}<\/span>/);
  });
  it('the companion makes the calls, not Edge (daily copy check 2026-12-03)', () => {
    expect(fallbackSummary('the piano', 'Vinyl')).not.toMatch(/\bEdge\b/);
    expect(fallbackSummary(null, 'Vinyl')).not.toMatch(/\bEdge\b/);
    for (const f of ['app/game/Onboarding.tsx', 'app/game/MessagePanel.tsx', 'app/api/game/setup/route.ts', 'lib/game/onboarding.ts']) {
      const src = readFileSync(f, 'utf8').split('\n').filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
      expect({ file: f, edge: /\bEdge (calls|needs|told)|helps Edge\b/.test(src) }).toMatchObject({ edge: false });
    }
  });
  it('calls have no three-minute limit any more, so no text promises one', () => {
    expect(readFileSync('app/game/MessagePanel.tsx', 'utf8')).not.toMatch(/three minutes/);
  });
  it('every planet item answers "why did I get this" in plain words (Derrick, 2026-12-03: the picnic table felt arbitrary)', () => {
    expect(PLANET_ITEMS).toHaveLength(30);
    for (const i of PLANET_ITEMS) {
      expect(i.because, i.id).toMatch(/^Because you /);
      for (const t of [i.name, i.does, i.because]) { expect(t, i.id).not.toMatch(/[—–]/); expect(t, i.id).not.toMatch(/\b(avatar|town|lawn)\b/i); }
    }
    // the deliveries card never claims a goal-earned item came from a call
    const room = readFileSync('app/game/Room.tsx', 'utf8');
    expect(room).toMatch(/fromCall \? `Something new from your call\.`/);
  });
  it('the guide\'s card lists what the player has and counts the rest by group, never naming an unearned item or how to earn one', () => {
    const src = readFileSync('app/game/GuideCard.tsx', 'utf8');
    expect(src).toMatch(/Your items/); expect(src).toMatch(/Still to find/); expect(src).toMatch(/PLANET_GROUPS\.map/);
    for (const i of PLANET_ITEMS) { expect(src, i.id).not.toContain(i.name); expect(src, i.id).not.toContain(i.because); expect(src, i.id).not.toMatch(new RegExp(`['"\`]${i.id}['"\`]`)); }
    expect(src).not.toMatch(/\b(unlock|earn(ed|s)? (it|them|this) by|to get (it|this|one))\b/i);
    const section = src.slice(src.indexOf('function YourItems'), src.indexOf('export function GuideCardBody'));
    expect(section.length).toBeGreaterThan(200);
    expect(section).not.toMatch(/[—–]/);
  });
  it('what the companion says on a call is plain and true: no em dashes, no "avatar", no Edge, no promises she cannot keep (2026-12-03)', () => {
    const t = gameCallTuning('a04', { firstName: 'Derrick', avatarName: 'Orbit' });
    const spoken = [
      buildGameOpener({ firstName: 'Derrick', avatarName: 'Orbit', dateStr: 'Wednesday December 3', question: 'What made you smile today?', isFirstGameCall: true, previousEcho: null }),
      buildGameOpener({ firstName: 'Derrick', avatarName: 'Orbit', dateStr: 'Wednesday December 3', question: 'What made you smile today?', isFirstGameCall: false, previousEcho: 'the soup' }),
      ...gameIdleLines('Derrick'), ...(t.idleMessages ?? []), t.voicemailMessage ?? '',
    ];
    for (const line of spoken) expect({ line, bad: /\u2014|\bavatar\b|\bEdge\b|\bEdg3\b|three minutes/i.test(line) }).toMatchObject({ bad: false });
    // the script forbids the promises heard on real calls ("I will" follow up tomorrow, "[name]'s in there now", "I'll try you again soon")
    const p = buildGameSystemPrompt({ firstName: 'Derrick', avatarName: 'Orbit', dateStr: 'Wednesday December 3', question: 'What made you smile today?', isFirstGameCall: false, previousEcho: null });
    expect(p).toMatch(/never say you will remember, note, write down, follow up, bring something up tomorrow, call back or try again/);
    // and it never promises what the room will show: the hint stays cryptic
    expect(p).toMatch(/they must NOT be able to tell what will change/);
    expect(p).not.toMatch(/I'll build that/);
  });
  it('players never see the word "avatar" in the game\'s visible text (it is their companion)', () => {
    for (const f of ['app/game/page.tsx', 'app/game/HomePanel.tsx', 'app/game/MilestonesPanel.tsx', 'app/game/CallsPanel.tsx', 'app/game/ReflectionsPanel.tsx', 'app/game/MessagePanel.tsx', 'app/game/Onboarding.tsx', 'app/game/PondGame.tsx']) {
      const src = readFileSync(f, 'utf8');
      // JSX text between tags, and showToast(...) strings
      const visible = [...src.matchAll(/>([^<>{}\n]*[A-Za-z][^<>{}\n]*)</g)].map(m => m[1]).filter(t => !/['"=&|()]/.test(t)).concat([...src.matchAll(/showToast\(\s*[`'"]([^`'"]+)/g)].map(m => m[1]));
      for (const t of visible) expect({ file: f, text: t.trim(), bad: /\bavatar\b/i.test(t) }).toMatchObject({ bad: false });
    }
  });
  it('in the room nothing changes after a call, so call endings never hint at a room change (daily copy check 2026-12-04)', () => {
    for (const c of ROOM_CLOSING_STYLES) expect({ c, bad: /\b(room|town|SOUND|SMELL|TASTE|AIR|GROWING|sprout|tidy|MAKING ROOM)\b/.test(c) }).toMatchObject({ bad: false });
    const page = readFileSync('app/game/page.tsx', 'utf8');
    expect(page).not.toMatch(/Your room changes after each answer/);
    expect(readFileSync('app/game/Onboarding.tsx', 'utf8')).not.toMatch(/changes something in your room/);
  });
  it('at the window the player cannot answer, so the guide never asks them to tell her something (2026-12-04)', () => {
    for (const l of [...FALLBACK_WINDOW_LINES, ...FRESH_FALLBACK_WINDOW_LINES]) expect({ l, bad: /\btell me\b|how has your day|\bTomorrow we start\b|fills in/i.test(l) }).toMatchObject({ bad: false });
  });
  it('the window view is one fixed clip (sea at sunset): no line says the light changes or points at roads (2026-12-12)', () => {
    for (const l of [...FALLBACK_WINDOW_LINES, ...FRESH_FALLBACK_WINDOW_LINES]) expect({ l, bad: /light changes|\broads?\b/i.test(l) }).toMatchObject({ bad: false });
  });
  it('call errors shown as toasts have no em dashes (2026-12-04)', () => {
    for (const f of ['lib/game/calls.ts', 'app/api/game/call/route.ts']) {
      const strings = [...readFileSync(f, 'utf8').matchAll(/(?:GameCallError\(|error: )(['"`])([^'"`]+)\1/g)].map(m => m[2]);
      expect(strings.length).toBeGreaterThan(0);
      for (const t of strings) expect({ f, t, bad: /[—–]/.test(t) }).toMatchObject({ bad: false });
    }
  });
  it('the first-adventure milestone does not say every trip is along the coast or a few hours (copy check 2026-12-05: the forest alternates with the shore; trips last up to eight hours)', () => {
    const src = readFileSync('lib/game/roomMilestones.ts', 'utf8');
    const line = src.split('\n').find(l => /id: 'first_adventure'/.test(l)) ?? '';
    expect(line).not.toMatch(/along the coast|a few hours/);
  });
  it('the setup screen tells the truth about the room and the call time (daily copy check 2026-12-07)', () => {
    const src = readFileSync('app/game/page.tsx', 'utf8');
    // nothing in the room changes after a call (2026-12-04); some calls bring the guide an item
    expect(src).not.toMatch(/room changes with you/);
    // the time zone is the account's stored zone (Eastern by default), not worked out from the phone number
    expect(src).not.toMatch(/comes from your phone number/);
    // an earlier time can be typed, but initiateCall (lib/vapi.ts, QUIET_HOURS_END) holds calls back before 7 AM, so the screen says so. Not "never": on Node 20 the midnight hour reads as 24 and slips through (2026-12-15)
    expect(readFileSync('lib/vapi.ts', 'utf8')).toMatch(/QUIET_HOURS_END = 7;/);
    expect(src).toMatch(/Pick 7 AM or later\. Earlier calls are held back/);
  });
  it('the empty energy breakdown points at the Goals tab in the room, not Home (daily copy check 2026-12-08: the room has no Home)', () => {
    const src = readFileSync('app/game/page.tsx', 'utf8');
    const line = src.split('\n').find(l => /earn your first energy/.test(l)) ?? '';
    expect(line).toMatch(/place\(/);
    expect(line).toMatch(/in the Goals tab to earn your first energy/);
  });
  it('the music milestone promises one new song, not several (daily copy check 2026-12-09: there are two songs in all)', () => {
    const src = readFileSync('lib/game/roomMilestones.ts', 'utf8');
    const line = src.split('\n').find(l => /id: 'music'/.test(l)) ?? '';
    // one locked song in ROOM_TRACKS (lib/game/mode.ts); when more land, plural copy is fine again
    expect(line).not.toMatch(/tracks/);
  });
  it('the adventure card does not say the guide leaves on her own (daily copy check 2026-12-11: at 10 AM the button opens, the player still taps it)', () => {
    const src = readFileSync('app/game/Room.tsx', 'utf8');
    expect(src).not.toMatch(/heads out after your daily call/);
    expect(src).toMatch(/Then tap Go on an adventure/);
  });
  it('planet items describe no feature that is not there (daily copy check 2026-12-13: no map fills in, no compass tracks what you said, the helmet is not needed to go out)', () => {
    const does = PLANET_ITEMS.map(i => i.does).join(' ');
    expect(does).not.toMatch(/fills in as you talk/);
    expect(does).not.toMatch(/whatever you said/);
    expect(does).not.toMatch(/first thing \{she\} needs to step outside/);
    // the welcome screen's third point: the room does not change, the guide brings up recent calls
    expect(readFileSync('app/game/Onboarding.tsx', 'utf8')).toMatch(/remembers your recent calls and talks about them/);
  });
  it('the journal card fits a call that only talked about writing, and "everything Orbit needs" admits the invite is not in the room (daily copy check 2026-12-14)', () => {
    expect(PLANET_ITEMS.find(i => i.id === 'journal')?.because).toMatch(/or told \{him\} about writing/);
    const line = readFileSync('lib/game/roomMilestones.ts', 'utf8').split('\n').find(l => /id: 'all_items'/.test(l)) ?? '';
    // the Message bottle needs a friend invited; the room has no invite button (only the parked town's Milestones do)
    if (!/Invite a friend/.test(readFileSync('app/game/Room.tsx', 'utf8'))) expect(line).toMatch(/inviting a friend, and that is not in the room yet/);
  });
  it('Settings, the gift card and the call texts match what happens (daily copy check 2026-12-15)', () => {
    const src = readFileSync('app/game/page.tsx', 'utf8');
    expect(src).toMatch(/Daily calls are paused\. When you turn them back on/);   // no "calls at 9 AM" while paused
    expect(src).not.toMatch(/glad you called/);                                   // the guide calls, the player picks up
    expect(src).toMatch(/'Change guide or call time'/);                          // that screen changes both
    expect(src).toMatch(/card\.itemId === WELCOME_GIFT\.id \? `For \$\{state\.firstName\}`/); // the gift is for the player
    expect(readFileSync('lib/game/calls.ts', 'utf8')).not.toMatch(/7 AM where you are/);   // the account's zone, not the player's whereabouts
  });
  it('no reflection close names the parked town or a jar to look in, and the window is open sea (2026-12-15)', () => {
    for (const r of REFLECTIONS) expect({ id: r.id, bad: /\b(the town|the jar)\b/i.test(r.close) }).toMatchObject({ bad: false });
    for (const l of [...FALLBACK_WINDOW_LINES, ...FRESH_FALLBACK_WINDOW_LINES]) expect({ l, bad: /\bcoast\b/i.test(l) }).toMatchObject({ bad: false });
  });
  it('the landing page does not say nothing resets: a run of calls starts again after a missed day (2026-12-15)', () => {
    expect(readFileSync('app/zone3/page.tsx', 'utf8')).not.toMatch(/Nothing goes back to zero/);
  });
  it('the landing page, the gift note and the call item cards say what really happens (daily copy check 2026-12-16)', () => {
    const land = readFileSync('app/zone3/page.tsx', 'utf8');
    // the next question builds on the last answer (lib/game/interpret.ts nextQuestion), so it is not "on a different thing"
    expect(land).not.toMatch(/On a different thing|repeat herself/);
    // goals are tapped, the pet opens by day or energy, a reflection is a call of its own
    expect(land).not.toMatch(/Everything in Zone 3 comes from|all from one short call/);
    // the areas come from answerCategories (a rule over the answers), not from the player saying they matter
    expect(giftReflection('Ana', ['tidy', 'presence'])).not.toMatch(/You told me|matters? to you/);
    // planet items are the guide's own things, never left "for you"
    expect(readFileSync('app/game/Room.tsx', 'utf8')).not.toMatch(/left it here for you/);
    // storage is part of the parked town
    expect(readFileSync('app/game/page.tsx', 'utf8')).toMatch(/stored\.length > prev && !ROOM_MODE\) showToast/);
    // the old-friend goal is done by a call that asks who you have been meaning to check in on
    expect(PLANET_ITEMS.find(i => i.id === 'signal-beacon')?.because).not.toMatch(/you checked in on/);
  });
  it('the after-call energy, item reasons and voicemail line say only what happened (daily copy check 2026-12-17)', () => {
    // "+N energy" under "After your call" is what that call earned, not everything since the call before
    expect(readFileSync('app/game/page.tsx', 'utf8')).toMatch(/to - \(newest\.earned \?\? 0\)/);
    // "Step outside once" can be ticked at night; "Read some good news" earns the pin too
    expect(PLANET_ITEMS.find(i => i.id === 'sun-visor')?.because).not.toMatch(/daylight/);
    expect(PLANET_ITEMS.find(i => i.id === 'translator-pin')?.because).toMatch(/learned or read/);
    // somebody who "passed" (died) is never good news; passing an exam is
    expect(callSignals('my grandmother passed away last week')).not.toContain('good_news');
    expect(callSignals('my uncle passed on Sunday')).not.toContain('good_news');
    expect(callSignals('I passed my driving test')).toContain('good_news');
    // the voicemail fallback may reach someone the guide has never talked to: no claims about them
    for (const l of VOICEMAIL_FALLBACK_LINES) expect(l).not.toMatch(/how much you/);
  });
  it('the star chart card, the topic opener and the guide\'s trips say what is so (daily copy check 2026-12-18)', () => {
    // talking about rain or sun earns the chart too
    expect(callSignals('it was raining all day here')).toContain('sky');
    expect(PLANET_ITEMS.find(i => i.id === 'star-chart')?.because).toMatch(/sky or the weather/);
    // two calls where no topic fitted are not one topic: never "We've been on spark the last couple of calls"
    const vague = (q: string) => ({ status: 'answered', question_text: q, next_question: null, theme_id: 'spark' });
    expect(nextQuestionFor([vague('a?'), vague('b?')]).sameTopicStreak).toBe(0);
    // once she has been on an adventure, the call script no longer says she has not explored the planet
    const base = { firstName: 'Derrick', avatarName: 'Orbit', dateStr: 'Friday December 18', question: 'What made you smile today?', isFirstGameCall: false, previousEcho: null };
    expect(buildGameSystemPrompt({ ...base, outings: { count: 0, last: null } })).toMatch(/have not explored yet/);
    const out = buildGameSystemPrompt({ ...base, outings: { count: 3, last: 'the glowing forest' } });
    expect(out).not.toMatch(/have not explored yet/);
    expect(out).toMatch(/already been out exploring it 3 times \(the latest trip: the glowing forest\)/);
    expect(readFileSync('lib/game/calls.ts', 'utf8')).toMatch(/outings: outingsFor\(userId\)/);
    expect(readFileSync('lib/game/reflection.ts', 'utf8')).not.toMatch(/everything beyond it still unexplored/);
    expect(readFileSync('lib/game/windowLine.ts', 'utf8')).not.toMatch(/only just landed on/);
  });
  it('item cards fit every way the item is earned, and goodbyes are not gratitude (daily copy check 2026-12-19)', () => {
    const because = (id: string) => PLANET_ITEMS.find(i => i.id === id)?.because ?? '';
    // a call can earn these by talk alone (the theme, when the model's own pick is already owned or the model is away)
    for (const id of ['rock-hammer', 'trail-rations', 'kite', 'translator-pin', 'two-cup-kettle']) expect(because(id), id).toMatch(/told \{him\} about/);
    expect(because('medkit')).toMatch(/talked about/);
    // "Water the plants" is a tidy goal, "Pet a dog or cat" and "Offer a helping hand" are loved-ones goals
    expect(because('collecting-satchel')).not.toMatch(/tidied/);
    expect(because('two-cup-kettle')).not.toMatch(/you love/);
    for (const bye of ['my sister called and she was fine. okay thanks, bye', 'he came over. thank you, talk soon', 'she is great. I appreciate it']) expect(callSignals(bye), bye).not.toContain('gratitude_person');
    for (const real of ['I really appreciate her for that', 'I want to thank him for driving me', 'lucky to have them']) expect(callSignals(real), real).toContain('gratitude_person');
    expect(callSignals('I got back home late and tea is better than coffee')).not.toContain('good_news');
    expect(callSignals('my dad came home from the hospital')).toContain('good_news');
    // Settings has no phone field of its own: it is on the screen behind this button
    expect(readFileSync('lib/game/calls.ts', 'utf8')).toMatch(/no phone number to call\. Add one in Settings, under/);
    // the guide lives by the sea; nothing brings the coast closer
    expect(readFileSync('lib/game/reflection.ts', 'utf8')).not.toMatch(/coast is a little less far away/);
    // the window angles that need more than one past talk
    for (const i of NEEDS_TWO_CALLS) expect(WINDOW_ANGLES[i]).toMatch(/recent talks|earlier talks/);
    expect(WINDOW_ANGLES.filter(a => /recent talks|earlier talks/.test(a))).toHaveLength(NEEDS_TWO_CALLS.size);
  });
  it('picked calls, calls while she is out, and adventure stories say what is so (daily copy check 2026-12-20)', () => {
    const base = { firstName: 'Derrick', avatarName: 'Orbit', dateStr: 'Sunday December 20', question: 'What is sitting on your mind right now?', isFirstGameCall: false, previousEcho: null };
    // a reflection or goal the player tapped is not "today's question"
    expect(buildGameOpener({ ...base, picked: true })).toBe(`Hey Derrick, it's Orbit. Here's the one you picked. ${base.question}`);
    expect(readFileSync('lib/game/calls.ts', 'utf8')).toMatch(/picked: !!reflection \|\| !!goal\?\.question/);
    // a call while the room shows her out exploring: she is not in the room, and this trip is not one she has finished
    const out = buildGameSystemPrompt({ ...base, outings: { count: 0, last: null, now: 'deep in a glowing forest past the far end of the beach' } });
    expect(out).toMatch(/You are not in that room at the moment: you are out exploring, deep in a glowing forest/);
    expect(out).not.toMatch(/have not explored yet|already been out/);
    for (const c of ROOM_CLOSING_STYLES) expect(c).not.toMatch(/look out at the sea/);
    // a trip can be an hour long and its story opened days later: no "today", "all day" or "for hours"
    const claims = /\btoday\b|this morning|spent the day|most of the day|for hours/i;
    for (const type of ADVENTURE_TYPES) {
      const ctx = { firstName: 'Derrick', avatarName: 'Orbit', persona: '', day: 12, type, timeOfDay: 'morning', calls: [], goals: [], today: '2026-12-20', wentOn: '2026-12-18', hoursOut: 1 };
      const s = fallbackStory(ctx);
      expect({ id: type.id, bad: claims.test(`${type.scene} ${s.full} ${s.short}`) }).toMatchObject({ bad: false });
      const p = buildAdventureStoryPrompt(ctx);
      expect(p.user).toMatch(/2 days ago \(Friday, December 18\).*never say it happened today/);
      expect(p.user).toMatch(/out for about an hour/);
      // Day 12 is eleven days after landing (the landing day is Day 1)
      expect(p.system).toMatch(/landed on alone, 11 days ago/);
      expect(buildAdventureStoryPrompt({ ...ctx, wentOn: '2026-12-20' }).user).toMatch(/Today you went out on an adventure/);
    }
    // a call ends at GAME_CALL_MAX_SECONDS (15 minutes), so no page says it can run as long as you like
    for (const f of ['app/zone3/page.tsx', 'app/game/MessagePanel.tsx']) expect(readFileSync(f, 'utf8')).not.toMatch(/as long as you like/);
  });
  it('nothing says the guide needs things, or energy, to go outside (daily copy check 2026-12-21)', () => {
    // she can be sent out any day: energy only brings her home sooner, and no item is needed to go
    expect(energyAsk('a04', 'Orbit')).not.toMatch(/so she can get out/);
    expect(energyAsk('a04', 'Orbit')).toMatch(/brings her home from exploring sooner/);
    const base = { firstName: 'Derrick', avatarName: 'Orbit', dateStr: 'Monday December 21', question: 'What made you smile today?', isFirstGameCall: true, previousEcho: null };
    const first = buildGameSystemPrompt({ ...base, outings: { count: 0, last: null } });
    expect(first).not.toMatch(/what you need to go (out there|outside)/);
    expect(first).toMatch(/can head out any day Derrick sends you/);
    const win = buildWindowLinePrompt('Derrick', 'Orbit', { firstName: 'Derrick', avatarName: 'Orbit', persona: '', timeOfDay: 'evening', calls: [], goals: [], recentLines: [], angle: 'x', has: [{ name: 'Canteen', does: 'Fresh water on long days.' }] } as never).user;
    expect(win).not.toMatch(/need to go out/);
    expect(readFileSync('app/game/GuideCard.tsx', 'utf8')).not.toMatch(/for going outside/);
  });
  it('reflections and the calls list say what is so (daily copy check 2026-12-22)', () => {
    // no call rings before QUIET_HOURS_END (7 AM), reflections included, so the landing page does not say "whenever"
    expect(readFileSync('app/zone3/page.tsx', 'utf8')).not.toMatch(/whenever you want one/);
    // every game call is recorded, so the calls list does not say only calls "from now on" keep the audio
    expect(readFileSync('app/game/CallsPanel.tsx', 'utf8')).not.toMatch(/from now on/);
  });
});
