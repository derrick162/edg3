/** Zone3 alien pets (2026-12-03): hatch once ready, pick, name, feed for a little energy, never punished. */
import { describe, it, expect, afterAll, beforeEach } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH;
process.env.DB_PATH = ':memory:';
const { getDb, gameQueries, USER_SCOPED_DELETE_ORDER } = await import('../db');
const pets = await import('./pets');
const { roomMilestonesFor } = await import('./roomMilestones');
const { energyLedger } = await import('./energyLedger');
const { existsSync } = await import('node:fs');
afterAll(() => { process.env.DB_PATH = ORIGINAL_DB_PATH; });

const U = 1;
beforeEach(() => {
  const db = getDb();
  for (const t of ['game_pet_meals', 'game_pets', 'game_goal_log', 'game_players']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare("INSERT OR IGNORE INTO users (id, email, password_hash, name, phone_number, timezone) VALUES (1, 'p@example.com', 'x', 'Derrick F', '+15550001111', 'America/Toronto')").run();
  gameQueries.upsertPlayer(U, 'a04', '09:00');
  db.prepare("UPDATE game_players SET onboarded_at = datetime('now'), energy = 0 WHERE user_id = ?").run(U);
});

describe('alien pets', () => {
  it('ten pets, unique ids, six plain suggested names each, nothing that reads as AI copy', () => {
    expect(pets.PET_SPECIES).toHaveLength(10);
    expect(new Set(pets.PET_SPECIES.map(s => s.id)).size).toBe(10);
    for (const s of pets.PET_SPECIES) {
      expect(s.names).toHaveLength(6);
      for (const n of s.names) expect(pets.cleanPetName(n)).toBe(n);
      expect(s.look).not.toMatch(/[—–;]/);
    }
  });
  it('names: trimmed, up to 16 letters, no symbols', () => {
    expect(pets.cleanPetName('  Mochi  ')).toBe('Mochi');
    expect(pets.cleanPetName("Mr  O'Bun-Bun")).toBe("Mr O'Bun-Bun");
    expect(pets.cleanPetName('Zoë')).toBe('Zoë');
    expect(pets.cleanPetName('')).toBeNull();
    expect(pets.cleanPetName('x'.repeat(17))).toBeNull();
    expect(pets.cleanPetName('<b>hi</b>')).toBeNull();
    expect(pets.cleanPetName(42)).toBeNull();
  });
  it('full for 20 hours after a meal, then peckish, then hungry (never worse)', () => {
    const now = new Date('2026-12-05T12:00:00Z');
    expect(pets.fullnessAt('2026-12-05 02:00:00', now)).toMatchObject({ fullness: 'full', nextMealAt: '2026-12-05T22:00:00.000Z' });
    expect(pets.fullnessAt('2026-12-04 12:00:00', now).fullness).toBe('peckish');
    expect(pets.fullnessAt('2026-11-01 12:00:00', now).fullness).toBe('hungry');
    expect(pets.moodLine('Mochi', 'hungry')).toBe('Mochi is hungry and a little sleepy.');
  });
  it('the egg waits for day 5 or 20 energy; hatching costs nothing', () => {
    expect(pets.petStateFor(U)).toMatchObject({ ready: false, progress: 'Day 1 of 5, or 0 of 20 energy', pet: null });
    expect(pets.hatchPetFor(U, 'mossling', 'Sprout')).toMatchObject({ ok: false, status: 400 });
    gameQueries.addEnergy(U, 20);
    expect(pets.petStateFor(U).ready).toBe(true);
    expect(pets.hatchPetFor(U, 'dragon', 'Sprout')).toMatchObject({ ok: false });
    expect(pets.hatchPetFor(U, 'mossling', '  ')).toMatchObject({ ok: false });
    const r = pets.hatchPetFor(U, 'mossling', 'Sprout');
    expect(r.ok).toBe(true);
    expect(gameQueries.getEnergy(U)).toBe(20);
    expect(pets.petStateFor(U).pet).toMatchObject({ name: 'Sprout', species: 'mossling', fullness: 'full', canFeed: false });
    expect(pets.hatchPetFor(U, 'rolypod', 'Roly')).toMatchObject({ ok: false, status: 409 });
  });
  it('a meal spends 2 energy, only when not full, never below zero, and shows in the energy breakdown', () => {
    gameQueries.addEnergy(U, 20); pets.hatchPetFor(U, 'lopstone', 'Mochi');
    expect(pets.feedPetFor(U)).toMatchObject({ ok: false, status: 409 }); // full right after hatching
    getDb().prepare("UPDATE game_pets SET last_fed_at = datetime('now', '-30 hours') WHERE user_id = ?").run(U);
    const r = pets.feedPetFor(U);
    expect(r.ok).toBe(true);
    expect(gameQueries.getEnergy(U)).toBe(18);
    expect(pets.petStateFor(U).pet?.fullness).toBe('full');
    const meal = energyLedger(U).entries.find(e => e.kind === 'pet');
    expect(meal).toMatchObject({ label: 'A meal for Mochi', amount: -2 });
    expect(energyLedger(U).balance).toBe(18);
    getDb().prepare("UPDATE game_pets SET last_fed_at = datetime('now', '-30 hours') WHERE user_id = ?").run(U);
    getDb().prepare('UPDATE game_players SET energy = 1 WHERE user_id = ?').run(U);
    expect(pets.feedPetFor(U)).toMatchObject({ ok: false, status: 400 });
    expect(gameQueries.getEnergy(U)).toBe(1);
  });
  it('rename, the milestone ticks on hatching, and account deletion covers both tables', () => {
    gameQueries.addEnergy(U, 25); pets.hatchPetFor(U, 'seaglass', 'Mint');
    expect(pets.renamePetFor(U, 'Pearl')).toMatchObject({ ok: true });
    expect(pets.petStateFor(U).pet?.name).toBe('Pearl');
    expect(roomMilestonesFor(U).milestones.find(m => m.id === 'pet')).toMatchObject({ done: true, progress: null });
    expect(USER_SCOPED_DELETE_ORDER).toEqual(expect.arrayContaining(['game_pets', 'game_pet_meals']));
  });
  it('every pet picture is in place', () => {
    for (const s of pets.PET_SPECIES) expect(existsSync(`public${pets.petImage(s.id)}`), s.id).toBe(true);
  });
});
