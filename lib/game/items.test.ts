/**
 * Zone3 — Orbit's thirty planet items and how they are earned (specs/zone3-orbit-items.md). Pure checks: the catalog
 * matches the pictures on disk, every item has exactly one rule, the rules fire on the right snapshot, the call pick
 * prefers the model and falls back to keywords, and the player-facing copy is plain (no em dashes, no "avatar", no "town").
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { PLANET_ITEMS, PLANET_GROUPS, planetItemById, planetItemPicture, townObjectById, ambientById } from './catalog';
import { EARN_RULES, CALL_ITEMS, CALL_RULE_LINES, callSignals, callItemCandidates, pickCallItem, dueItems, hasRunOfDays, hasCountInWeek, THEMES_WITHOUT_ITEM, evidenceFor, preferEarnedBy, type PlayerSnapshot } from './items';
import { GOAL_CATALOG } from './onboarding';
import { REFLECTIONS } from './reflections';

const SPEC_ORDER = ['dawn-helmet', 'dune-boots', 'tide-map', 'pocket-compass', 'field-lantern', 'rock-hammer', 'collecting-satchel', 'star-chart', 'rope-and-clip', 'rover-scooter',
  'thermal-cloak', 'canteen', 'trail-rations', 'training-band', 'breathing-stone', 'sun-visor', 'medkit', 'bedroll', 'wrist-gauge', 'steady-staff',
  'signal-beacon', 'two-cup-kettle', 'lantern-table', 'translator-pin', 'message-bottle', 'shore-radio', 'sketchbook', 'journal', 'porch-lights', 'kite'];

const snap = (over: Partial<PlayerSnapshot> = {}): PlayerSnapshot => ({ today: '2026-12-03', goalLog: [], planIds: [], energy: 0, daysWith: 1, callStatuses: [], invites: 0, ...over });
const none = new Set<string>();

describe('the thirty items', () => {
  it('are the spec\'s thirty, in its order, ten per group, each with a picture on disk', () => {
    expect(PLANET_ITEMS.map(i => i.id)).toEqual(SPEC_ORDER);
    for (const g of PLANET_GROUPS) expect(PLANET_ITEMS.filter(i => i.group === g.id), g.id).toHaveLength(10);
    for (const i of PLANET_ITEMS) expect(fs.existsSync(path.join(process.cwd(), 'public', planetItemPicture(i.id))), i.id).toBe(true);
    expect(fs.readdirSync(path.join(process.cwd(), 'public/game/items')).filter(f => f.endsWith('.webp')).sort()).toEqual([...SPEC_ORDER].sort().map(s => `${s}.webp`));
  });
  it('never share an id with the town\'s old objects (old rows keep rendering as what they were)', () => {
    for (const i of PLANET_ITEMS) { expect(townObjectById(i.id)).toBeUndefined(); expect(ambientById(i.id)).toBeUndefined(); }
    expect(planetItemById('tw_picnic_table')).toBeUndefined();
    expect(townObjectById('tw_picnic_table')?.name).toBe('Picnic table');
  });
  it('every item has exactly one earning rule, and every rule names an item', () => {
    for (const i of PLANET_ITEMS) expect(EARN_RULES.filter(r => r.item === i.id), i.id).toHaveLength(1);
    for (const r of EARN_RULES) { expect(planetItemById(r.item), r.item).toBeDefined(); expect(r.triggers.length, r.item).toBeGreaterThan(0); }
  });
  it('rules only name goals, tabs and themes that exist', () => {
    const goalIds = new Set(GOAL_CATALOG.map(g => g.id)); const tabs = new Set(REFLECTIONS.flatMap(r => r.categories));
    for (const r of EARN_RULES) for (const t of r.triggers) {
      if (t.kind === 'goal') for (const id of t.ids) expect(goalIds.has(id), `${r.item}: goal ${id}`).toBe(true);
      if (t.kind === 'reflection_tab') expect(tabs.has(t.tab), `${r.item}: tab ${t.tab}`).toBe(true);
    }
    expect(THEMES_WITHOUT_ITEM).toEqual(['nature', 'movement', 'spark']);
  });
  it('every call-earned item has a rule line for the model', () => {
    for (const i of CALL_ITEMS) expect(CALL_RULE_LINES[i.id], i.id).toBeTruthy();
    expect(Object.keys(CALL_RULE_LINES).sort()).toEqual(CALL_ITEMS.map(i => i.id).sort());
  });
  it('copy is plain: no em dashes, never "avatar" or "town", because lines start with Because', () => {
    const texts = PLANET_ITEMS.flatMap(i => [i.name, i.does, i.because]).concat(Object.values(CALL_RULE_LINES), PLANET_GROUPS.flatMap(g => [g.label, g.blurb]));
    for (const t of texts) { expect(t, t).not.toMatch(/[—–]/); expect(t, t).not.toMatch(/\bavatar\b/i); expect(t, t).not.toMatch(/\btown\b/i); }
    for (const i of PLANET_ITEMS) expect(i.because).toMatch(/^Because you .*\.$/);
  });
});

describe('a call earns one item', () => {
  it('reads the signals in what the player said', () => {
    expect(callSignals('my dad got better and came home from the hospital')).toContain('good_news');
    expect(callSignals("I'm so grateful for my sister, she drove up to help")).toContain('gratitude_person');
    expect(callSignals('I finally went to the doctor and took a day off')).toContain('self_care');
    expect(callSignals('it rained all day and the clouds were huge')).toContain('sky');
    expect(callSignals('I made pasta for dinner')).toEqual([]);
  });
  it('Derrick\'s first call ("my dad got better") earns the dawn helmet, not the picnic table', () => {
    expect(pickCallItem('people', 'I said my dad got better', none)).toBe('dawn-helmet');
    expect(callItemCandidates('people', 'my dad got better')).toEqual(['dawn-helmet', 'two-cup-kettle']);
  });
  it('maps themes to their items, and themes without one earn nothing', () => {
    expect(pickCallItem('music', 'I miss my old band', none)).toBe('shore-radio');
    expect(pickCallItem('travel', 'I want to go back to Lisbon', none)).toBe('tide-map');
    expect(pickCallItem('nature', 'a walk in the woods', none)).toBeNull();
    expect(pickCallItem('spark', 'not sure', none)).toBeNull();
  });
  it('an item is earned once: the same theme again gives the next candidate or nothing this time', () => {
    expect(pickCallItem('music', 'more about my band', new Set(['shore-radio']))).toBeNull();
    expect(pickCallItem('people', 'my dad got better', new Set(['dawn-helmet']))).toBe('two-cup-kettle');
  });
  it('the model\'s pick wins when valid and unowned; "none" is respected; junk falls back to keywords', () => {
    expect(pickCallItem('people', 'my dad got better', none, 'medkit')).toBe('medkit');
    expect(pickCallItem('people', 'my dad got better', none, 'none')).toBeNull();
    expect(pickCallItem('people', 'my dad got better', none, 'tw_picnic_table')).toBe('dawn-helmet');
    expect(pickCallItem('people', 'my dad got better', new Set(['dawn-helmet']), 'dawn-helmet')).toBe('two-cup-kettle');
  });
});

describe('goals, reflections, streaks and totals', () => {
  it('streaks need consecutive days; a week window counts seven days', () => {
    expect(hasRunOfDays(['2026-12-01', '2026-12-02', '2026-12-03'], 3)).toBe(true);
    expect(hasRunOfDays(['2026-12-01', '2026-12-03', '2026-12-04'], 3)).toBe(false);
    expect(hasRunOfDays(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-02'], 3)).toBe(true); // a second goal on one day is not a second day
    expect(hasCountInWeek(['2026-12-01', '2026-12-04', '2026-12-07'], 3)).toBe(true);
    expect(hasCountInWeek(['2026-12-01', '2026-12-04', '2026-12-08'], 3)).toBe(false);
  });
  it('a tidy goal gives the satchel; a presence goal the stone; daylight goals the visor; the friend call goal the beacon', () => {
    expect(dueItems(snap({ goalLog: [{ date: '2026-12-03', goal_id: 'bed' }] }), none)).toEqual(['collecting-satchel']);
    expect(dueItems(snap({ goalLog: [{ date: '2026-12-03', goal_id: 'sit_still' }] }), none)).toEqual(['breathing-stone']);
    expect(dueItems(snap({ goalLog: [{ date: '2026-12-03', goal_id: 'step_out' }] }), none)).toEqual(['sun-visor']);
    expect(dueItems(snap({ goalLog: [{ date: '2026-12-03', goal_id: 'message' }] }), none)).toEqual(['signal-beacon', 'two-cup-kettle']); // a loved-ones goal: the beacon first, the kettle comes next
  });
  it('move goals three days running give the boots; ten in total the band', () => {
    const three = ['2026-12-01', '2026-12-02', '2026-12-03'].map(date => ({ date, goal_id: 'squats' }));
    expect(dueItems(snap({ goalLog: three }), none)).toEqual(['dune-boots']);
    const ten = Array.from({ length: 10 }, (_, i) => ({ date: `2026-11-${String(i + 1).padStart(2, '0')}`, goal_id: i % 2 ? 'stretch' : 'squats' }));
    expect(dueItems(snap({ goalLog: ten.filter((_, i) => i % 2 === 0 || i > 3) }), new Set(['dune-boots']))).toEqual([]); // 8 is not ten
    expect(dueItems(snap({ goalLog: ten }), new Set(['dune-boots']))).toEqual(['training-band']);
  });
  it('bedtime three nights running gives the cloak; seven sleep goals the bedroll', () => {
    const nights = ['2026-12-01', '2026-12-02', '2026-12-03'].map(date => ({ date, goal_id: 'lights_out' }));
    expect(dueItems(snap({ goalLog: nights }), none)).toEqual(['thermal-cloak']);
    const seven = Array.from({ length: 7 }, (_, i) => ({ date: `2026-11-${10 + i * 2}`, goal_id: 'dark_room' }));
    expect(dueItems(snap({ goalLog: seven }), none)).toEqual(['bedroll']);
  });
  it('reflections give by tab, and three in a week the porch lights', () => {
    expect(dueItems(snap({ goalLog: [{ date: '2026-12-03', goal_id: 'reflection:work_cooldown' }] }), none)).toEqual(['field-lantern', 'breathing-stone']); // night + calm
    const big = REFLECTIONS.find(r => r.categories.includes('big'))!;
    expect(dueItems(snap({ goalLog: [{ date: '2026-12-03', goal_id: `reflection:${big.id}` }] }), none)).toContain('pocket-compass');
    const three = ['2026-12-01', '2026-12-02', '2026-12-03'].map(date => ({ date, goal_id: 'reflection:work_cooldown' }));
    expect(dueItems(snap({ goalLog: three }), new Set(['field-lantern', 'breathing-stone']))).toEqual(['porch-lights']);
  });
  it('the full day needs all seven of today\'s goals; a week with her the rope; 25 energy the gauge; five answered calls the staff (a miss never resets it); an invite the bottle', () => {
    const plan = ['call', 'water', 'teeth', 'bed', 'squats', 'lights_out', 'one_line'];
    const done = plan.map(goal_id => ({ date: '2026-12-03', goal_id }));
    expect(dueItems(snap({ planIds: plan, goalLog: done.slice(0, 6) }), none)).not.toContain('rover-scooter');
    expect(dueItems(snap({ planIds: plan, goalLog: done }), none)).toContain('rover-scooter');
    expect(dueItems(snap({ planIds: plan.slice(0, 5), goalLog: done }), none)).not.toContain('rover-scooter'); // a short list is not a full day
    expect(dueItems(snap({ daysWith: 7 }), none)).toEqual(['rope-and-clip']);
    expect(dueItems(snap({ daysWith: 6 }), none)).toEqual([]);
    expect(dueItems(snap({ energy: 25 }), none)).toEqual(['wrist-gauge']);
    expect(dueItems(snap({ callStatuses: ['answered', 'answered', 'answered', 'answered', 'answered', 'missed'] }), none)).toEqual(['steady-staff']);
    expect(dueItems(snap({ callStatuses: ['answered', 'missed', 'answered', 'missed', 'answered', 'answered', 'answered'] }), none)).toEqual(['steady-staff']);
    expect(dueItems(snap({ callStatuses: ['answered', 'missed', 'answered', 'answered', 'answered'] }), none)).toEqual([]);
    expect(dueItems(snap({ invites: 1 }), none)).toEqual(['message-bottle']);
  });
  it('an owned item is never due again', () => {
    expect(dueItems(snap({ energy: 99, daysWith: 99 }), new Set(['wrist-gauge', 'rope-and-clip']))).toEqual([]);
  });
});

describe('loved-ones goals, and what the player just did comes first (Derrick, 2026-12-03)', () => {
  it('"Tell a parent I love them" or "Thank someone who helped me" earns the two-cup kettle, and the card names the goal', () => {
    for (const g of ['tell_parent', 'thank_someone', 'hug']) {
      expect(dueItems(snap({ goalLog: [{ date: '2026-12-03', goal_id: g }] }), new Set())).toEqual(['two-cup-kettle']);
      expect(evidenceFor('two-cup-kettle', [{ date: '2026-12-03', goal_id: g }])).toEqual({ goalId: g, date: '2026-12-03' });
    }
    expect(planetItemById('two-cup-kettle')!.because).toBe('Because you made time for someone, or told {him} about them.');
  });
  it('the item the goal just ticked earned goes ahead of an older one owed from a reflection', () => {
    const log = [{ date: '2026-12-02', goal_id: 'reflection:work_cooldown' }, { date: '2026-12-03', goal_id: 'tell_parent' }];
    const due = dueItems(snap({ goalLog: log }), new Set());
    expect(due).toEqual(['field-lantern', 'breathing-stone', 'two-cup-kettle']); // catalog order
    expect(preferEarnedBy(due, ['tell_parent'])).toEqual(['two-cup-kettle', 'field-lantern', 'breathing-stone']);
    expect(preferEarnedBy(due, ['reflection:work_cooldown'])).toEqual(['field-lantern', 'breathing-stone', 'two-cup-kettle']);
    expect(preferEarnedBy(due, [])).toEqual(due);
    expect(preferEarnedBy(due, ['bed'])).toEqual(due); // earned nothing new: the owed ones keep their order
  });
});
