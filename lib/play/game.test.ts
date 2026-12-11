import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH;
process.env.DB_PATH = ':memory:';
delete process.env.ANTHROPIC_API_KEY;
delete process.env.Z3_MISSION_SECONDS;

const { getDb, deleteUserData } = await import('../db');
const game = await import('./game');
const store = await import('./store');

afterAll(() => {
  if (ORIGINAL_DB_PATH === undefined) delete process.env.DB_PATH; else process.env.DB_PATH = ORIGINAL_DB_PATH;
});

const U = 501, OTHER = 502;
beforeAll(() => {
  for (const id of [U, OTHER]) getDb().prepare("INSERT INTO users (id, email, name, password_hash, onboarding_complete) VALUES (?, ?, 'Pat Lee', 'x', 1)").run(id, `p${id}@x.test`);
});

describe('Zone3 game loop', () => {
  it('swiping right connects and the match says hi first', () => {
    const { cards } = game.deck(U);
    expect(cards.length).toBeGreaterThan(10);
    expect(cards[0]).not.toHaveProperty('prefs');
    const r = game.swipe(U, cards[0].id, 'right');
    expect(r).toEqual({ matched: true });
    const t = game.thread(U, cards[0].id)!;
    expect(t.messages[0].sender).toBe('them');
    expect(game.deck(U).cards.find((c) => c.id === cards[0].id)).toBeUndefined();
  });

  it('show-me filters the deck; passes come back on reset', () => {
    game.setShowMe(U, 'women');
    const women = game.deck(U).cards;
    expect(women.every((c) => c.gender === 'woman')).toBe(true);
    game.swipe(U, women[0].id, 'left');
    expect(game.deck(U).cards.find((c) => c.id === women[0].id)).toBeUndefined();
    game.resetDeck(U);
    expect(game.deck(U).cards.find((c) => c.id === women[0].id)).toBeTruthy();
    game.setShowMe(U, 'everyone');
  });

  it('chatting answers (offline stand-in without a key) and builds trust', async () => {
    const id = game.matches(U)[0].character.id;
    const r = (await game.send(U, 'Pat', id, 'hey, how was your day out there?'))!;
    expect(r.replies.length).toBeGreaterThan(0);
    expect(r.trustGained).toBe(1);
    expect(store.getRel(U, id)!.trust).toBe(1);
  });

  it('a mission brings items home at once, and companions gain trust', () => {
    const id = game.matches(U)[0].character.id;
    const before = store.getRel(U, id)!.trust;
    const r = game.startMission(U, 'forage', [id]);
    expect('ok' in r && r.ok).toBe(true);
    if (!('loot' in r) || !r.loot) throw new Error('expected loot');
    expect(r.loot.length).toBeGreaterThan(0);
    expect(store.getRel(U, id)!.trust).toBe(before + 3);
    expect(Object.keys(store.inventory(U)).length).toBeGreaterThan(0);
    // a second mission can go straight out
    expect('error' in game.startMission(U, 'wilds', [])).toBe(false);
  });

  it('gifting uses up the item and moves trust by fit', () => {
    const id = game.matches(U)[0].character.id;
    const ch = store.characterFor(U, id)!;
    store.addItems(U, [{ itemId: ch.prefs.favorite, qty: 1 }]);
    const before = store.getRel(U, id)!.trust;
    const r = game.gift(U, id, ch.prefs.favorite);
    expect('ok' in r && r.match).toBe('favorite');
    expect(store.getRel(U, id)!.trust).toBe(before + 12);
    expect(store.getRel(U, id)!.discovered).toContain(ch.prefs.favorite);
    expect('error' in game.gift(U, id, ch.prefs.favorite)).toBe(true); // none left
  });

  it('created characters match at once and stay private to their creator', () => {
    const ch = game.createCharacter(U, { name: 'Aurora', age: 25, gender: 'woman', looks: 'silver hair, dark eyes', personality: 'playful' });
    expect(game.thread(U, ch.id)).toBeTruthy();
    expect(store.characterFor(OTHER, ch.id)).toBeUndefined();
    expect(game.thread(OTHER, ch.id)).toBeNull();
  });

  it('mature chat is off until the player turns it on', () => {
    expect(store.ensurePlayer(U).mature).toBe(false);
    store.setMature(U, true);
    expect(store.ensurePlayer(U).mature).toBe(true);
    store.setMature(U, false);
  });

  it('account deletion removes every Zone3 row', () => {
    deleteUserData(U);
    for (const t of ['z3_messages', 'z3_relationships', 'z3_swipes', 'z3_inventory', 'z3_expeditions', 'z3_custom_characters', 'z3_players']) {
      expect((getDb().prepare(`SELECT COUNT(*) n FROM ${t} WHERE user_id = ?`).get(U) as { n: number }).n, t).toBe(0);
    }
  });
});
