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
import { buildGameOpener, buildGameSystemPrompt } from './prompt';
import { gameCallTuning, gameIdleLines } from './calls';

/** Features that do not exist yet. A BUILT milestone must not promise any of them. Remove a word when it ships. */
const NOT_BUILT_YET = [/\bwater(ing|s)?\b/i, /photo .*flower/i, /\bvoice clips?\b/i, /your own voice/i, /\bpet\b/i, /\boverlook\b/i, /\btrail\b/i];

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
});
