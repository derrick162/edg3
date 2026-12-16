/**
 * Zone3 — the welcome gift (lands on the lawn after the first time a new player leaves Home) and the signpost lines.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH;
process.env.DB_PATH = ':memory:';

const { getDb, gameQueries } = await import('../db');
const { WELCOME_GIFT, giftName, giftTag, townObjectById, allTownObjects } = await import('./catalog');
const { isWalkableTile } = await import('./town');
const { DECOR } = await import('./art');
const { dropWelcomeGift, openWelcomeGift, giftReflection, WELCOME_GIFT_ENERGY } = await import('./welcomeGift');
const { buildWorldState } = await import('./engine');
const { energyLedger } = await import('./energyLedger');
const { SIGNPOST_LINES, signpostLine } = await import('./signpost');
const { landmarks3d } = await import('./layout3d');

afterAll(() => { process.env.DB_PATH = ORIGINAL_DB_PATH; });
beforeEach(() => {
  const db = getDb();
  for (const t of ['game_goal_log', 'game_milestones', 'game_events', 'game_world_items', 'game_calls', 'game_players']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare("INSERT OR IGNORE INTO users (id, email, password_hash, name, phone_number, timezone) VALUES (1, 'h@example.com', 'x', 'Derrick F', '+15550001111', 'America/Toronto')").run();
  gameQueries.upsertPlayer(1, 'a01', '09:00');
});

describe('welcome gift', () => {
  it('stands on open lawn by the home door, on no other object or prop, and no call can pick it', () => {
    expect(isWalkableTile(WELCOME_GIFT.x, WELCOME_GIFT.y)).toBe(true);
    expect(allTownObjects().some(o => o.x === WELCOME_GIFT.x && o.y === WELCOME_GIFT.y)).toBe(false);
    expect(DECOR.some(d => d.x === WELCOME_GIFT.x && d.y === WELCOME_GIFT.y)).toBe(false);
    expect(townObjectById(WELCOME_GIFT.id)).toBe(WELCOME_GIFT);
    expect(allTownObjects().map(o => o.id)).not.toContain(WELCOME_GIFT.id);
    expect(giftTag(giftName('Derrick'))).toBe('For Derrick');
  });

  it('is not dropped before the welcome questions are answered', () => {
    expect(dropWelcomeGift(1)).toMatchObject({ error: 'Not onboarded yet' });
    expect(buildWorldState(1).items).toHaveLength(0);
  });

  it('drops once, named for the player, with a forward-looking note from their answers; opening it is the first ⚡, once', () => {
    gameQueries.setOnboarding(1, { sleep: 'under6', areas: ['focus', 'gratitude'] }, []);
    const r = dropWelcomeGift(1); if ('error' in r) throw new Error(r.error);
    expect(r.created).toBe(true);
    const again = dropWelcomeGift(1); if ('error' in again) throw new Error(again.error);
    expect(again).toEqual({ created: false, id: r.id });

    const items = buildWorldState(1).items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ itemId: WELCOME_GIFT.id, name: 'A gift for Derrick', discovered: false, x: WELCOME_GIFT.x, y: WELCOME_GIFT.y });
    const note = gameQueries.getItemRow(1, r.id!)?.reflection ?? '';
    expect(note).toMatch(/^I left this here for you, Derrick\./);
    expect(note).not.toMatch(/said earlier|you said|lately|last time|[—–]/);

    expect(gameQueries.getEnergy(1)).toBe(0);
    expect(openWelcomeGift(1, r.id!)).toEqual({ gained: WELCOME_GIFT_ENERGY, energy: WELCOME_GIFT_ENERGY });
    expect(openWelcomeGift(1, r.id!)).toEqual({ gained: 0, energy: WELCOME_GIFT_ENERGY });
    expect(openWelcomeGift(1, 999)).toEqual({ gained: 0, energy: WELCOME_GIFT_ENERGY });
    const ledger = energyLedger(1);
    expect(ledger.entries.find(e => /welcome gift from Vinyl/.test(e.label))).toMatchObject({ amount: WELCOME_GIFT_ENERGY, kind: 'gift' });
    expect(ledger.balance).toBe(WELCOME_GIFT_ENERGY);
  });

  it('the note says where to start from the welcome answers, without claiming they said it, and never a past that does not exist', () => {
    expect(giftReflection('Ana', [])).toMatch(/Ana/);
    expect(giftReflection('Ana', [])).not.toMatch(/Going by your answers/);
    expect(giftReflection('Ana', ['sleep'])).toMatch(/Going by your answers, we could start with sleep\./);
    expect(giftReflection('Ana', ['sleep', 'mind', 'easy', 'mind'])).toMatch(/Going by your answers, we could start with sleep and your mind and heart\./);
    for (const t of [giftReflection('Ana', []), giftReflection('Ana', ['loved', 'move', 'tidy'])]) {
      expect(t).not.toMatch(/[—–]/); expect(t).not.toMatch(/\bavatar\b/i); expect(t).toMatch(/first call/);
    }
  });
});

describe('signpost', () => {
  it('is a landmark the player can engage with, and the lines rotate, look ahead and have no em dashes', () => {
    expect(landmarks3d().find(l => l.id === 'signpost')).toMatchObject({ name: 'Signpost' });
    expect(SIGNPOST_LINES.length).toBeGreaterThanOrEqual(4);
    for (const l of SIGNPOST_LINES) { expect(l).not.toMatch(/[—–]/); expect(l).not.toMatch(/\bavatar\b/i); }
    expect(signpostLine(0).text).toMatch(/these roads lead somewhere/);
    expect(signpostLine(SIGNPOST_LINES.length).index).toBe(0);
    expect(signpostLine(-1).index).toBe(SIGNPOST_LINES.length - 1);
  });
});
