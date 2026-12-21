import { describe, it, expect } from 'vitest';
import { pro, proFor, pronounsFor, FIRST_PERSON } from './pronouns';
import { PLANET_ITEMS } from './catalog';
import { ROOM_MILESTONES } from './roomMilestones';
import { roomVideoFor, adventureClipFor, ROOM_VIDEO, ROOM_GUIDE_IDS, guideReady, GUIDE_AVATAR_ID } from './mode';
import { evidenceFor } from './items';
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
    expect(energyAsk('a01', 'Vinyl')).toContain('brings him home');
    expect(energyAsk('a04', 'Orbit')).toContain('brings her home');
  });
});

describe('room clips per guide', () => {
  it('Orbit plays her own clips and Vinyl his own, all four', () => {
    expect(roomVideoFor('a04')).toEqual(ROOM_VIDEO);
    expect(roomVideoFor('a01')).toEqual({ home: '/game/room/vinyl/home.mp4', poster: '/game/room/vinyl/home.jpg', walk: '/game/room/vinyl/window-walk.mp4', window: '/game/room/vinyl/window.mp4', adventure: '/game/room/vinyl/adventure.mp4', adventurePoster: '/game/room/vinyl/adventure.jpg' });
    expect(roomVideoFor('nobody')).toEqual(ROOM_VIDEO);
  });
  it('the forest has its own walk for each guide; every other adventure walks the shore', () => {
    expect(adventureClipFor('a04', 'forest')).toEqual({ src: '/game/room/adventure-forest.mp4', poster: '/game/room/adventure-forest.jpg' });
    expect(adventureClipFor('a04', 'garden')).toEqual({ src: ROOM_VIDEO.adventure, poster: ROOM_VIDEO.adventurePoster });
    expect(adventureClipFor('a01', 'forest')).toEqual({ src: '/game/room/vinyl/adventure-forest.mp4', poster: '/game/room/vinyl/adventure-forest.jpg' });
    expect(adventureClipFor('a01', null).src).toBe('/game/room/vinyl/adventure.mp4');
  });
  it('sign-up offers Orbit first, then Vinyl now that his clips are in', () => {
    expect(ROOM_GUIDE_IDS).toEqual([GUIDE_AVATAR_ID, 'a01']);
    expect(guideReady('a04') && guideReady('a01')).toBe(true);
    expect(guideReady('a09')).toBe(false);
  });
});

describe('what earned an item', () => {
  it('names the latest matching goal, never one that does not fit the rule', () => {
    expect(evidenceFor('collecting-satchel', [{ date: '2026-12-01', goal_id: 'bed' }, { date: '2026-12-02', goal_id: 'dishes' }, { date: '2026-12-03', goal_id: 'custom:4' }])).toEqual({ goalId: 'dishes', date: '2026-12-02' });
    expect(evidenceFor('collecting-satchel', [{ date: '2026-12-03', goal_id: 'custom:4' }])).toBeNull();   // your own goals are never tidying
    expect(evidenceFor('signal-beacon', [])).toBeNull();
  });
});
