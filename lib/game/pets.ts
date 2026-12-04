/**
 * Zone3 alien pets (Derrick, 2026-12-03: "these are the alien pets that people can hatch"). Once the pet milestone is
 * ready (day 5 with the guide, or 20 energy, whichever comes first; hatching costs nothing), the guide finds an egg on
 * the shore. The player hatches it, picks one of the ten pets from Derrick's sheet, and names it (a few suggestions per
 * pet). After that the room has "Check in on {name}": the pet's own screen, where a meal costs a little energy. A pet is
 * never punished: hungry only means a little sleepy, and it never leaves.
 */
import { gameQueries } from '../db';
import { daysTogether } from './milestones';
import { petReady, PET_DAYS, PET_ENERGY } from './roomMilestones';

import { petSpeciesById, petImage, petVideo, fullnessAt, moodLine, cleanPetName, PET_MEAL_ENERGY, PET_NAME_MAX, type PetView } from './petCatalog';
export * from './petCatalog';

export function petStateFor(userId: number, now = new Date()): PetView {
  const player = gameQueries.getPlayer(userId);
  const energy = gameQueries.getEnergy(userId);
  const days = daysTogether(userId, now);
  const row = gameQueries.getPet(userId);
  const ready = !!row || petReady(!!player?.onboarded_at, days, energy);
  const progress = ready ? 'Your egg is ready.' : `Day ${Math.min(days, PET_DAYS)} of ${PET_DAYS}, or ${Math.min(energy, PET_ENERGY)} of ${PET_ENERGY} energy`;
  let pet: PetView['pet'] = null;
  const sp = row ? petSpeciesById(row.species) : undefined;
  if (row && sp) {
    const f = fullnessAt(row.last_fed_at, now);
    pet = { species: sp.id, speciesName: sp.name, look: sp.look, name: row.name, hatchedAt: row.hatched_at, fullness: f.fullness, mood: moodLine(row.name, f.fullness),
      canFeed: f.fullness !== 'full', nextMealAt: f.nextMealAt, image: petImage(sp.id), video: petVideo(sp.id) };
  }
  return { ready, progress, mealEnergy: PET_MEAL_ENERGY, energy, pet };
}

export function hatchPetFor(userId: number, speciesId: unknown, rawName: unknown): { ok: true; view: PetView } | { ok: false; error: string; status: number } {
  if (!gameQueries.getPlayer(userId)) return { ok: false, error: 'Set up the game first', status: 400 };
  if (gameQueries.getPet(userId)) return { ok: false, error: 'You already have a pet', status: 409 };
  if (!petStateFor(userId).ready) return { ok: false, error: `The egg hatches on day ${PET_DAYS}, or at ${PET_ENERGY} energy.`, status: 400 };
  const sp = typeof speciesId === 'string' ? petSpeciesById(speciesId) : undefined;
  if (!sp) return { ok: false, error: 'Pick one of the pets', status: 400 };
  const name = cleanPetName(rawName);
  if (!name) return { ok: false, error: `Give your pet a name, up to ${PET_NAME_MAX} letters.`, status: 400 };
  if (!gameQueries.hatchPet(userId, sp.id, name)) return { ok: false, error: 'You already have a pet', status: 409 };
  return { ok: true, view: petStateFor(userId) };
}

export function renamePetFor(userId: number, rawName: unknown): { ok: true; view: PetView } | { ok: false; error: string; status: number } {
  if (!gameQueries.getPet(userId)) return { ok: false, error: 'Hatch your egg first', status: 400 };
  const name = cleanPetName(rawName);
  if (!name) return { ok: false, error: `Up to ${PET_NAME_MAX} letters, please.`, status: 400 };
  gameQueries.renamePet(userId, name);
  return { ok: true, view: petStateFor(userId) };
}

export function feedPetFor(userId: number, now = new Date()): { ok: true; view: PetView } | { ok: false; error: string; status: number } {
  const v = petStateFor(userId, now);
  if (!v.pet) return { ok: false, error: 'Hatch your egg first', status: 400 };
  if (!v.pet.canFeed) return { ok: false, error: `${v.pet.name} is full for now.`, status: 409 };
  if (!gameQueries.feedPet(userId, PET_MEAL_ENERGY)) return { ok: false, error: `A meal takes ${PET_MEAL_ENERGY} energy. Tick off a goal to earn some.`, status: 400 };
  return { ok: true, view: petStateFor(userId, now) };
}
