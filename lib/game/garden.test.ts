/**
 * Zone3 — garden: stage from the planting timestamp (1 at planting, +1 per full day, capped at 10), planting needs the
 * milestone, repeated planting keeps the first timestamp and note, and the note ends with the growth line.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH;
process.env.DB_PATH = ':memory:';
const ORIGINAL_KEY = process.env.DATA_ENCRYPTION_KEY;
process.env.DATA_ENCRYPTION_KEY = 'a'.repeat(64);
const { getDb, gameQueries } = await import('../db');
const { stageFor, frameUrl, gardenFor, plantGarden, GARDEN_DAYS, buildGardenPrompt } = await import('./garden');

afterAll(() => { process.env.DB_PATH = ORIGINAL_DB_PATH; if (ORIGINAL_KEY) process.env.DATA_ENCRYPTION_KEY = ORIGINAL_KEY; else delete process.env.DATA_ENCRYPTION_KEY; });
beforeEach(() => {
  const db = getDb();
  for (const t of ['game_milestones', 'game_world_items', 'game_calls', 'game_players', 'briefings']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare("INSERT OR IGNORE INTO users (id, email, password_hash, name, timezone) VALUES (1, 'g@example.com', 'x', 'Derrick F', 'America/Toronto')").run();
  gameQueries.upsertPlayer(1, 'a01', '09:00');
});

describe('garden stages', () => {
  it('is 0 unplanted, 1 at planting, advances once per full 24 h, and stays at 10', () => {
    const t0 = new Date('2026-12-02T20:00:00Z'); const at = t0.toISOString();
    expect(stageFor(null)).toBe(0);
    expect(stageFor(at, t0)).toBe(1);
    expect(stageFor(at, new Date(t0.getTime() + 23 * 3600_000))).toBe(1);
    expect(stageFor(at, new Date(t0.getTime() + 24 * 3600_000))).toBe(2);
    expect(stageFor(at, new Date(t0.getTime() + 4 * 86_400_000 + 1000))).toBe(5);
    expect(stageFor(at, new Date(t0.getTime() + 9 * 86_400_000))).toBe(10);
    expect(stageFor(at, new Date(t0.getTime() + 40 * 86_400_000))).toBe(GARDEN_DAYS);
    expect(stageFor('2026-12-02 20:00:00', new Date('2026-12-04T20:00:00Z'))).toBe(3);   // sqlite datetime('now') format
    expect(frameUrl(1)).toBe('/game/art/garden/garden-day-01.png'); expect(frameUrl(99)).toBe('/game/art/garden/garden-day-10.png');
  });
  it('planting needs the milestone, saves one timestamp, and a second plant changes nothing', async () => {
    expect(gardenFor(1)).toMatchObject({ unlocked: false, plantedAt: null, stage: 0 });
    expect(await plantGarden(1)).toMatchObject({ ok: false });
    gameQueries.unlockMilestone(1, 'garden', 'energy');
    const first = await plantGarden(1, async () => 'This is what is growing. Watch the garden grow every day.');
    expect(first).toMatchObject({ ok: true, created: true }); if (!first.ok) return;
    expect(first.garden.stage).toBe(1); expect(first.garden.plantedAt).toBeTruthy(); expect(first.garden.note).toMatch(/Watch the garden grow every day\.$/);
    const again = await plantGarden(1, async () => 'different');
    expect(again).toMatchObject({ ok: true, created: false }); if (!again.ok) return;
    expect(again.garden.plantedAt).toBe(first.garden.plantedAt); expect(again.garden.note).toBe(first.garden.note);
    const raw = getDb().prepare('SELECT garden_note FROM game_players WHERE user_id = 1').get() as { garden_note: string };
    expect(raw.garden_note.startsWith('enc:1:')).toBe(true);
  });
  it('the note prompt carries what the player said and asks for the closing line', () => {
    const p = buildGardenPrompt('Derrick', 'Orbit', ['she pushed me to do it', 'cooked a huge pasta dinner']);
    expect(p.user).toMatch(/she pushed me to do it/); expect(p.user).toMatch(/Watch the garden grow every day/); expect(p.system).toMatch(/You are Orbit/);
  });
});
