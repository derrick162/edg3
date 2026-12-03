/**
 * Zone3 — the room (2026-12-03): the experience is the room unless NEXT_PUBLIC_ZONE3_TOWN=1 brings the town back, and in
 * the room no prompt, fallback or note talks about a town, a lawn or walking around.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { homeOnly, place, ROOM_VIDEO } from './mode';
import { buildGameOpener, buildGameSystemPrompt, closingStyleFor, CLOSING_STYLES } from './prompt';
import { buildChatSystemPrompt } from './chat';
import { buildReflectionPrompt } from './reflection';
import { buildWindowLinePrompt, FRESH_WINDOW_ANGLES, FRESH_FALLBACK_WINDOW_LINES } from './windowLine';
import { giftReflection } from './welcomeGift';
import { WELCOME_GIFT } from './catalog';

const ORIGINAL = process.env.NEXT_PUBLIC_ZONE3_TOWN;
afterEach(() => { if (ORIGINAL === undefined) delete process.env.NEXT_PUBLIC_ZONE3_TOWN; else process.env.NEXT_PUBLIC_ZONE3_TOWN = ORIGINAL; });

const base = { firstName: 'Derrick', avatarName: 'Vinyl', dateStr: 'Wednesday, December 3', question: 'What song would you play again?', isFirstGameCall: true, previousEcho: null, callCount: 0 };
const noTown = (t: string) => { expect(t).not.toMatch(/\btown\b/i); expect(t).not.toMatch(/\blawn\b/i); expect(t).not.toMatch(/walk around/i); };

describe('the room', () => {
  it('is the experience by default; the town only comes back when asked for at build time', () => {
    delete process.env.NEXT_PUBLIC_ZONE3_TOWN;
    expect(homeOnly()).toBe(true); expect(place('town', 'room')).toBe('room');
    process.env.NEXT_PUBLIC_ZONE3_TOWN = '1';
    expect(homeOnly()).toBe(false); expect(place('town', 'room')).toBe('town');
    expect(ROOM_VIDEO.home).toMatch(/^\/game\/room\/.+\.mp4$/);
  });

  it('the call script, closing hints, chat, reflections and window line never mention the town in the room', () => {
    delete process.env.NEXT_PUBLIC_ZONE3_TOWN;
    noTown(buildGameOpener(base));
    noTown(buildGameSystemPrompt(base));
    for (let i = 0; i < CLOSING_STYLES.length; i++) noTown(closingStyleFor(i));
    noTown(buildChatSystemPrompt('Derrick', 'Vinyl', 'warm and curious', 'nothing yet'));
    noTown(buildReflectionPrompt('Derrick', 'Vinyl', { name: 'A record player', desc: 'An old one.', note: 'vinyl nights', kind: 'town' }).user);
    noTown(buildReflectionPrompt('Derrick', 'Vinyl', { name: 'A record player', desc: 'An old one.', note: null, kind: 'town' }).system);
    noTown(buildWindowLinePrompt('Derrick', 'Vinyl', { calls: [], chat: [], goals: [], recentLines: [], angle: FRESH_WINDOW_ANGLES[0], timeOfDay: 'evening' } as never).system);
    for (const l of [...FRESH_WINDOW_ANGLES, ...FRESH_FALLBACK_WINDOW_LINES]) noTown(l);
    noTown(giftReflection('Derrick', ['sleep']));
    noTown(WELCOME_GIFT.interact); noTown(WELCOME_GIFT.desc);
  });

  it('the same text speaks of the town when the town is on', () => {
    process.env.NEXT_PUBLIC_ZONE3_TOWN = '1';
    expect(buildGameOpener(base)).toMatch(/from your town/);
    expect(buildGameSystemPrompt(base)).toMatch(/small town/);
    expect(closingStyleFor(0)).toMatch(/the town/);
    expect(buildChatSystemPrompt('Derrick', 'Vinyl', 'warm', 'x')).toMatch(/town/);
  });
});
