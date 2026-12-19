/**
 * Zone3 — the award pass against a real in-memory database, in room mode (the default): a call writes one planet item
 * with the player's words on it, a goal tick writes the items it earns, every item once, and the world state renders the
 * new items (picture, because line) next to rows from the old catalog.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH; const ORIGINAL_TOWN = process.env.NEXT_PUBLIC_ZONE3_TOWN;
process.env.DB_PATH = ':memory:'; delete process.env.NEXT_PUBLIC_ZONE3_TOWN;

const { getDb, gameQueries, briefingQueries, doorQueries } = await import('../db');
const { applyGameCallOutcome, buildWorldState } = await import('./engine');
const { awardPlanetItems, snapshotFor, AWARDS_PER_PASS } = await import('./planetAwards');
const { completeGoal, planGoalsFor, todayFor } = await import('./goals');
const { reflectionFor } = await import('./reflection');
const { OPENING_QUESTION, PLANET_THEME_ID } = await import('./catalog');

afterAll(() => {
  if (ORIGINAL_DB_PATH === undefined) delete process.env.DB_PATH; else process.env.DB_PATH = ORIGINAL_DB_PATH;
  if (ORIGINAL_TOWN === undefined) delete process.env.NEXT_PUBLIC_ZONE3_TOWN; else process.env.NEXT_PUBLIC_ZONE3_TOWN = ORIGINAL_TOWN;
});

function fakeCall(userId: number, question = OPENING_QUESTION.text): { gameCallId: number; briefingId: number } {
  const gameCallId = gameQueries.createCall(userId, '2026-12-03', 'q0', question, 'scheduled');
  const b = briefingQueries.create(userId, `[Game] ${question}`, new Date().toISOString()) as { lastInsertRowid: number | bigint };
  const briefingId = Number(b.lastInsertRowid);
  briefingQueries.markGame(briefingId);
  gameQueries.linkCallBriefing(gameCallId, briefingId);
  return { gameCallId, briefingId };
}
const model = (json: string) => async () => json;
const offline = async () => { throw new Error('no network'); };

beforeEach(() => {
  const db = getDb();
  for (const t of ['game_door_invites', 'game_goal_log', 'game_messages', 'game_events', 'game_world_items', 'game_calls', 'game_players', 'briefings', 'users']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare("INSERT INTO users (id, email, name, password_hash, onboarding_complete, phone_number, timezone) VALUES (1, 'd@e.com', 'Derrick Fung', 'x', 1, '+14165550100', 'America/Toronto')").run();
  gameQueries.upsertPlayer(1, 'a04', '09:00');
});

describe('a call in the room', () => {
  it('earns one planet item with the player\'s words on it, no town object, and the card reads from the catalog', async () => {
    const { gameCallId, briefingId } = fakeCall(1);
    const r = await applyGameCallOutcome(briefingId, 'AI: q\nUser: my dad got better this week, such a relief', true,
      model('{"theme":"people","item":"dawn-helmet","echo":"my dad got better","nextQuestion":"What will you two do first now he is home?"}'));
    expect(r.applied).toBe(true);
    expect(r.item).toBe('dawn-helmet');
    expect(r.added).toEqual({ avatar: null, town: null, ambient: null });
    const rows = gameQueries.listItems(1);
    expect(rows.map(i => [i.item_id, i.kind, i.theme_id, i.note, i.game_call_id])).toEqual([['dawn-helmet', 'town', PLANET_THEME_ID, 'my dad got better', gameCallId]]);
    const s = buildWorldState(1);
    expect(s.undiscovered).toBe(1);
    expect(s.items[0]).toMatchObject({ kind: 'item', itemId: 'dawn-helmet', name: 'Dawn helmet', because: 'Because you shared some good news.', picture: '/game/items/dawn-helmet.webp', group: 'explore', fromCall: true, note: 'my dad got better' });
    expect(s.items[0].x).toBeUndefined(); // never placed in the town
  });
  it('falls back to keywords without the model, and a theme with no item is "nothing this time"', async () => {
    const a = fakeCall(1);
    expect((await applyGameCallOutcome(a.briefingId, 'User: I miss playing guitar in my old band', true, offline)).item).toBe('shore-radio');
    const b = fakeCall(1);
    const r = await applyGameCallOutcome(b.briefingId, 'User: I used to hike in the woods every weekend', true, offline);
    expect(r.applied).toBe(true); expect(r.themeId).toBe('nature'); expect(r.item).toBeNull(); expect(r.earned).toEqual([]);
    expect(gameQueries.listItems(1)).toHaveLength(1);
    expect(r.sky).toBeNull(); // the room has no last-resort glow
  });
  it('is earned once: a retried webhook and a repeat theme write nothing new', async () => {
    const a = fakeCall(1);
    await applyGameCallOutcome(a.briefingId, 'User: I miss my band', true, offline);
    expect((await applyGameCallOutcome(a.briefingId, 'User: I miss my band', true, offline)).reason).toBe('already_processed');
    const b = fakeCall(1);
    expect((await applyGameCallOutcome(b.briefingId, 'User: more about the band and songs', true, offline)).item).toBeNull();
    expect(gameQueries.listItems(1).map(i => i.item_id)).toEqual(['shore-radio']);
  });
  it('the model\'s pick of "none" is respected over the keywords', async () => {
    const a = fakeCall(1);
    const r = await applyGameCallOutcome(a.briefingId, 'User: my band was great', true, model('{"theme":"music","item":"none","echo":"my band","nextQuestion":"Who was in it with you?"}'));
    expect(r.item).toBeNull(); expect(gameQueries.listItems(1)).toHaveLength(0);
  });
});

describe('goals, reflections and totals in the room', () => {
  it('a tidy goal ticked earns the satchel once; ticking it again changes nothing', () => {
    const plan = planGoalsFor(1).map(g => g.id); // the default plan
    const tidy = plan.find(id => ['bed', 'declutter', 'fold', 'laundry', 'put_away'].includes(id)) ?? null;
    if (!tidy) { gameQueries.setOnboarding(1, {}, [{ id: 'bed', emoji: '🛏️', text: 'Make my bed' }, { id: 'water', emoji: '💧', text: 'Drink a glass of water' }]); }
    const goal = tidy ?? 'bed';
    expect(completeGoal(1, goal, 'check')).toMatchObject({ ok: true, created: true });
    expect(awardPlanetItems(1).earned).toEqual(['collecting-satchel']);
    expect(awardPlanetItems(1).earned).toEqual([]);
    expect(completeGoal(1, goal, 'check')).toMatchObject({ ok: true, created: false });
    const s = buildWorldState(1);
    expect(s.items.map(i => [i.itemId, i.fromCall, i.because])).toEqual([['collecting-satchel', false, expect.stringMatching(/^Because you looked after your space\. You ticked ".+" on [A-Z][a-z]{2} \d{1,2}\.$/)]]);
  });
  it('the after-call screen gets what the call itself earned, and a call goal is never "ticked" on an item card (copy check 2026-12-17)', async () => {
    gameQueries.setOnboarding(1, {}, ['call', 'water', 'message'].map(id => ({ id, emoji: '', text: id })));
    completeGoal(1, 'water', 'check'); // ticked before the call: not the call's energy
    const gameCallId = gameQueries.createCall(1, todayFor(1), 'goal:message', 'Who have you been meaning to check in on?', 'manual', 'message', null);
    const b = briefingQueries.create(1, '[Game] m', new Date().toISOString()) as { lastInsertRowid: number | bigint };
    briefingQueries.markGame(Number(b.lastInsertRowid)); gameQueries.linkCallBriefing(gameCallId, Number(b.lastInsertRowid));
    await applyGameCallOutcome(Number(b.lastInsertRowid), 'User: work was long but fine, nothing special', true, offline);
    const s = buildWorldState(1);
    expect(s.player?.energy).toBe(7);
    expect(s.calls.find(c => c.id === gameCallId)?.earned).toBe(6); // the call goal and the check-in goal
    expect(s.items.find(i => i.itemId === 'signal-beacon')?.because).toMatch(/ You took the call for "Check in on an old friend" on [A-Z][a-z]{2} \d{1,2}\.$/);
  });
  it('a reflection finished by a call earns by its tab, and the welcome gift\'s energy counts toward the gauge', async () => {
    const gameCallId = gameQueries.createCall(1, '2026-12-03', 'r', 'How did today feel?', 'manual', null, 'work_cooldown');
    const b = briefingQueries.create(1, '[Game] r', new Date().toISOString()) as { lastInsertRowid: number | bigint };
    briefingQueries.markGame(Number(b.lastInsertRowid)); gameQueries.linkCallBriefing(gameCallId, Number(b.lastInsertRowid));
    const r = await applyGameCallOutcome(Number(b.lastInsertRowid), 'User: work was long but fine, nothing special', true, offline);
    expect(r.item).toBeNull(); // no theme item for that answer
    expect(r.earned).toEqual(['field-lantern']); // one item per call (night tab first; calm waits)
    const open = (slug: string) => gameQueries.markDiscovered(1, gameQueries.listItems(1).find(i => i.item_id === slug)!.id);
    expect(awardPlanetItems(1).earned).toEqual([]); // nothing more while the lantern waits to be opened
    open('field-lantern');
    expect(awardPlanetItems(1).earned).toEqual(['breathing-stone']);
    open('breathing-stone');
    gameQueries.addEnergy(1, 25);
    expect(awardPlanetItems(1).earned).toEqual(['wrist-gauge']);
  });
  it('hands out one item a pass, and none while one waits to be opened, so a long-time player sees them trickle in', () => {
    gameQueries.addEnergy(1, 30);
    for (let d = 1; d <= 10; d++) gameQueries.logGoal(1, `2026-11-${String(d).padStart(2, '0')}`, 'squats', 'check', null);
    doorQueries.createInvite(1, 'hash', 'tok', 'Sam', '2026-12-10T00:00:00Z', null);
    const snap = snapshotFor(1);
    expect(snap.energy).toBe(30); expect(snap.invites).toBe(1); expect(snap.goalLog).toHaveLength(10);
    expect(AWARDS_PER_PASS).toBe(1);
    const got: string[] = [];
    for (let i = 0; i < 6; i++) {
      const e = awardPlanetItems(1).earned; expect(e.length).toBeLessThanOrEqual(1);
      expect(awardPlanetItems(1).earned).toEqual([]); // waiting: nothing more
      for (const slug of e) { got.push(slug); gameQueries.markDiscovered(1, gameQueries.listItems(1).find(x => x.item_id === slug)!.id); }
    }
    expect(got.sort()).toEqual(['dune-boots', 'message-bottle', 'training-band', 'wrist-gauge']);
  });
});

describe('what the player just did comes first; anything owed reads as from earlier (Derrick, 2026-12-03)', () => {
  const dayBefore = (d: string) => new Date(Date.parse(`${d}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const short = (d: string) => `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`;
  it('two loved-ones goals ticked earn the kettle, not the Breathing stone owed from an older reflection', () => {
    const today = todayFor(1); const yesterday = dayBefore(today);
    gameQueries.setOnboarding(1, {}, [{ id: 'tell_parent', emoji: '👵', text: 'Tell a parent I love them' }, { id: 'thank_someone', emoji: '🥰', text: 'Thank someone who helped me' }]);
    gameQueries.logGoal(1, yesterday, 'reflection:work_cooldown', 'call', null); // owes the field lantern and the breathing stone
    expect(completeGoal(1, 'tell_parent', 'check')).toMatchObject({ ok: true, created: true });
    expect(awardPlanetItems(1, undefined, ['tell_parent']).earned).toEqual(['two-cup-kettle']);
    let s = buildWorldState(1);
    expect(s.items.map(i => [i.itemId, i.fromCall, i.because])).toEqual([['two-cup-kettle', false, `Because you made time for someone, or told her about them. You ticked "Tell a parent I love them" on ${short(today)}.`]]);
    gameQueries.markDiscovered(1, s.items[0].id);
    // the next tick earns nothing new of its own: what is owed comes, and says plainly that it is from earlier
    expect(completeGoal(1, 'thank_someone', 'check')).toMatchObject({ ok: true, created: true });
    expect(awardPlanetItems(1, undefined, ['thank_someone']).earned).toEqual(['field-lantern']);
    s = buildWorldState(1);
    expect(s.items[1]).toMatchObject({ itemId: 'field-lantern', fromCall: false, because: `Because you did a Night reflection. Something from earlier: you did the "Work cooldown" reflection on ${short(yesterday)}.` });
    expect(s.items[1].because).not.toMatch(/[—–]/);
  });
  it('an owed item handed over after a call is not "from your call": no call id, and its card names the real goal', async () => {
    const yesterday = dayBefore(todayFor(1));
    gameQueries.logGoal(1, yesterday, 'tell_parent', 'check', null);
    const { briefingId } = fakeCall(1);
    const r = await applyGameCallOutcome(briefingId, 'User: I used to hike in the woods every weekend', true, offline); // earns nothing itself
    expect(r.item).toBeNull(); expect(r.earned).toEqual(['two-cup-kettle']);
    expect(gameQueries.listItems(1)[0].game_call_id).toBeNull();
    expect(buildWorldState(1).items[0]).toMatchObject({ fromCall: false, because: `Because you made time for someone, or told her about them. Something from earlier: you ticked "Tell a parent I love them" on ${short(yesterday)}.` });
  });
});

describe('old rows keep rendering beside the new items', () => {
  it('a picnic table from the old catalog still shows with its sprite; Orbit\'s note knows the new item', async () => {
    gameQueries.addItem(1, null, 'town', 'tw_picnic_table', 'people', 'my dad got better');
    gameQueries.addItem(1, null, 'ambient', 'am_embers', 'people', null);
    const { briefingId } = fakeCall(1);
    await applyGameCallOutcome(briefingId, 'User: I want to travel back to Lisbon, the city I love', true, offline);
    const s = buildWorldState(1);
    expect(s.items.map(i => [i.kind, i.itemId])).toEqual([['town', 'tw_picnic_table'], ['ambient', 'am_embers'], ['item', 'tide-map']]);
    expect(s.items[0]).toMatchObject({ name: 'Picnic table', sprite: 'picnicTable', x: 12, y: 15 });
    const map = s.items[2];
    const seen: string[] = [];
    const ref = await reflectionFor(1, map.id, async (system, user) => { seen.push(system, user); return 'Hey, you said Lisbon. Now I can find my way along the coast.'; });
    expect(ref).toMatchObject({ text: 'Hey, you said Lisbon. Now I can find my way along the coast.', button: 'Go and explore' }); // a fixed, plain reply
    expect(seen.join('\n')).toMatch(/Every one of those things is yours/);
    expect(seen.join('\n')).toMatch(/Never say "you can"/);
    expect(seen.join('\n')).not.toMatch(/BUTTON:/);
    // reopened: the same note and the same button, no second model call
    expect(await reflectionFor(1, map.id, async () => { throw new Error('should not run'); })).toMatchObject({ text: 'Hey, you said Lisbon. Now I can find my way along the coast.', button: 'Go and explore', cached: true });
    expect(seen.join('\n')).toMatch(/landed alone on a new planet/);
    expect(seen.join('\n')).toMatch(/tide map/);
    expect(seen.join('\n')).not.toMatch(/\btown\b/);
  });
  it('a note from before the first-person prompt is written again once; a connect item replies "Go say hello"; cut-off words are never guessed', async () => {
    gameQueries.addItem(1, null, 'town', 'two-cup-kettle', PLANET_THEME_ID, "Dad's been in hospital two months, now he can walk, but it's keeping me…");
    const id = gameQueries.listItems(1)[0].id;
    gameQueries.setItemReflection(1, id, 'Now when someone shows up at the door, you can actually sit with them.\n§BUTTON§Tell him I called');
    const seen: string[] = [];
    const r = await reflectionFor(1, id, async (system, user) => { seen.push(system, user); return 'Hey, you said your dad can walk again. Thank you for that. Now when someone knocks, I can sit with them over tea.'; });
    expect(r).toMatchObject({ text: expect.stringMatching(/I can sit with them/), button: 'Go say hello', cached: false });
    expect(seen.join('\n')).toMatch(/meet the others who live on this planet/);
    expect(seen.join('\n')).toMatch(/never guess the rest/);
  });
  it('a planet item\'s fallback note needs no model and never names the room\'s layout', async () => {
    gameQueries.addItem(1, null, 'town', 'rope-and-clip', PLANET_THEME_ID, null);
    const id = gameQueries.listItems(1)[0].id;
    const r = await reflectionFor(1, id, async () => { throw new Error('offline'); });
    expect(r?.text).toMatch(/rope and clip/);
    expect(r?.text).toMatch(/Because you have been with me a whole week/);
    expect(r?.text).not.toMatch(/[—–]/);
    expect(todayFor(1)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
