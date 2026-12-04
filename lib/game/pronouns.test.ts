import { describe, it, expect } from 'vitest';
import { pro, proFor, pronounsFor, FIRST_PERSON } from './pronouns';
import { PLANET_ITEMS } from './catalog';
import { ROOM_MILESTONES } from './roomMilestones';
import { roomVideoFor, ROOM_VIDEO, ROOM_GUIDE_IDS, guideReady, GUIDE_AVATAR_ID } from './mode';
import { fallbackPlanetReflection, buildPlanetReflectionPrompt } from './reflection';
import { energyAsk } from './dailyOpener';

const TOKEN = /\{(she|She|him|Him|his|His)\}/;

describe('each guide gets their own words (Orbit she, Vinyl he)', () => {
  it('Orbit is she/her, Vinyl he/him, anyone else they', () => {
    expect(pronounsFor('a04')).toEqual({ she: 'she', him: 'her', his: 'her' });
    expect(pronounsFor('a01')).toEqual({ she: 'he', him: 'him', his: 'his' });
    expect(pronounsFor('a09').she).toBe('they');
    expect(pronounsFor(null).him).toBe('them');
  });
  it('fills every token, capitalised where the text starts a sentence', () => {
    expect(proFor('{She} draws what {she} sees for {him}.', 'a01')).toBe('He draws what he sees for him.');
    expect(proFor('{His} first story', 'a04')).toBe('Her first story');
    expect(pro('Because you told {him} about a place.', FIRST_PERSON)).toBe('Because you told me about a place.');
  });
  it('no planet item or milestone line leaves a token behind for either guide', () => {
    for (const id of ['a04', 'a01', null]) {
      for (const i of PLANET_ITEMS) { expect(proFor(i.does, id)).not.toMatch(TOKEN); expect(proFor(i.because, id)).not.toMatch(TOKEN); }
      for (const m of ROOM_MILESTONES) for (const t of [m.title, m.about, m.how]) expect(proFor(t, id)).not.toMatch(TOKEN);
    }
  });
  it("Vinyl's item text says he/him, never she/her", () => {
    const text = PLANET_ITEMS.map(i => `${proFor(i.does, 'a01')} ${proFor(i.because, 'a01')}`).join(' ');
    expect(text).not.toMatch(/\b(she|her|She|Her)\b/);
    expect(text).toMatch(/\bhe\b/);
  });
  it('the fallback item note is in the first person with no token', () => {
    for (const i of PLANET_ITEMS) {
      const t = fallbackPlanetReflection('Sam', i, null);
      expect(t).not.toMatch(TOKEN);
      expect(t).not.toMatch(/\b(she|her|he|him)\b/i);
    }
  });
  it('the item note prompt names the guide by their own pronoun', () => {
    const item = PLANET_ITEMS.find(i => /\{him\}/.test(i.because))!;
    const { user } = buildPlanetReflectionPrompt('Sam', 'Vinyl', item, null, '', 'a01');
    expect(user).not.toMatch(TOKEN);
    expect(user).toContain('"him" means you, Vinyl');
  });
  it('the daily energy ask uses the guide\'s pronoun', () => {
    expect(energyAsk('a01', 'Vinyl')).toContain('so he can');
    expect(energyAsk('a04', 'Orbit')).toContain('so she can');
  });
});

describe('room clips per guide', () => {
  it("Orbit plays her own clips; Vinyl plays his own chair and window clips, and Orbit's adventure walk until his lands", () => {
    expect(roomVideoFor('a04')).toEqual(ROOM_VIDEO);
    expect(roomVideoFor('a01').home).toBe('/game/room/vinyl/home.mp4');
    expect(roomVideoFor('a01').poster).toBe('/game/room/vinyl/home.jpg');
    expect(roomVideoFor('a01').walk).toBe('/game/room/vinyl/window-walk.mp4');
    expect(roomVideoFor('a01').window).toBe('/game/room/vinyl/window.mp4');
    expect(roomVideoFor('a01').adventure).toBe(ROOM_VIDEO.adventure);
    expect(roomVideoFor('nobody')).toEqual(ROOM_VIDEO);
  });
  it('sign-up offers only guides whose clips are all in, Orbit first', () => {
    expect(ROOM_GUIDE_IDS[0]).toBe(GUIDE_AVATAR_ID);
    expect(guideReady('a04')).toBe(true);
    expect(guideReady('a01')).toBe(false);   // flip when his adventure walk is in
    expect(ROOM_GUIDE_IDS).not.toContain('a01');
  });
});
