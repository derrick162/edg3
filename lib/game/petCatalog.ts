/**
 * Zone3 alien pets: the ten pets, their suggested names and the meal rules. No database here, so the screens can load it
 * (lib/game/pets.ts holds the server side).
 */
export interface PetSpecies { id: string; name: string; /** one line on what it looks like */ look: string; /** suggested names, cute and short */ names: readonly string[] }

/** In the order of Derrick's sheet: top row left to right, then the bottom row. */
export const PET_SPECIES: readonly PetSpecies[] = [
  { id: 'mossling', name: 'Mossling', look: 'A mossy pebble with a little sprout on top.', names: ['Sprout', 'Pebble', 'Moss', 'Clover', 'Fern', 'Bean'] },
  { id: 'moonshell', name: 'Moonshell', look: 'Curls up in its crescent shell with its floppy ears out.', names: ['Luna', 'Crescent', 'Biscuit', 'Nook', 'Coco', 'Dot'] },
  { id: 'rolypod', name: 'Rolypod', look: 'Wears smooth stone plates and rolls into a ball when shy.', names: ['Roly', 'Pip', 'Tumble', 'Pebbles', 'Bun', 'Rocco'] },
  { id: 'lopstone', name: 'Lopstone', look: 'A soft pumice bun with long floppy ears.', names: ['Mochi', 'Nougat', 'Bunbun', 'Toffee', 'Puff', 'Oats'] },
  { id: 'crystapod', name: 'Crystapod', look: 'A little crystal crown on soft lilac legs.', names: ['Amie', 'Prism', 'Lilac', 'Twinkle', 'Gem', 'Violet'] },
  { id: 'glowarch', name: 'Glowarch', look: 'A banded stone arch with a warm glow underneath.', names: ['Ember', 'Glow', 'Toasty', 'Arc', 'Sunny', 'Marble'] },
  { id: 'seaglass', name: 'Seaglass', look: 'A soft sea glass slug with two speckled feelers.', names: ['Mint', 'Bubbles', 'Sully', 'Wave', 'Jelly', 'Pearl'] },
  { id: 'frostpuff', name: 'Frostpuff', look: 'A puff of soft white crystals on little stepping stones.', names: ['Snowy', 'Fluff', 'Flurry', 'Cotton', 'Frost', 'Popcorn'] },
  { id: 'copperbloom', name: 'Copperbloom', look: 'A copper seed pod with a fan for a tail.', names: ['Penny', 'Ginkgo', 'Rusty', 'Sprig', 'Fig', 'Copper'] },
  { id: 'coralpuff', name: 'Coralpuff', look: 'A crackle glazed coral with round little arms.', names: ['Coral', 'Nubs', 'Polly', 'Dumpling', 'Nori', 'Bubble'] },
];
export const petSpeciesById = (id: string): PetSpecies | undefined => PET_SPECIES.find(s => s.id === id);
export const petImage = (id: string) => `/game/pets/${id}.webp`;
/** Derrick's clip for the pet; the pet screen shows the picture until the file exists */
export const petVideo = (id: string) => `/game/pets/${id}.mp4`;

/** A meal costs this much energy; the pet is full for a while after, then peckish, then hungry (never worse). */
export const PET_MEAL_ENERGY = 2;
export const PET_FULL_HOURS = 20;
export const PET_HUNGRY_HOURS = 48;
export const PET_NAME_MAX = 16;

/** 1 to 16 characters: letters (any language), numbers, spaces, apostrophes and hyphens. */
export function cleanPetName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const t = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!t || [...t].length > PET_NAME_MAX) return null;
  if (!/^[\p{L}\p{N}][\p{L}\p{N} '’-]*$/u.test(t)) return null;
  return t;
}

export type Fullness = 'full' | 'peckish' | 'hungry';
const parseTs = (ts: string) => new Date(ts.includes('T') ? ts : ts.replace(' ', 'T') + 'Z');
export function fullnessAt(lastFed: string | null, now = new Date()): { fullness: Fullness; nextMealAt: string | null } {
  if (!lastFed) return { fullness: 'hungry', nextMealAt: null };
  const fed = parseTs(lastFed);
  if (Number.isNaN(fed.getTime())) return { fullness: 'peckish', nextMealAt: null };
  const hours = (now.getTime() - fed.getTime()) / 3_600_000;
  if (hours < PET_FULL_HOURS) return { fullness: 'full', nextMealAt: new Date(fed.getTime() + PET_FULL_HOURS * 3_600_000).toISOString() };
  return { fullness: hours < PET_HUNGRY_HOURS ? 'peckish' : 'hungry', nextMealAt: null };
}
export const moodLine = (name: string, f: Fullness): string =>
  f === 'full' ? `${name} is full and happy.` : f === 'peckish' ? `${name} could use a snack.` : `${name} is hungry and a little sleepy.`;

export interface PetView {
  /** the egg can hatch (day 5 or 20 energy); stays true once hatched */ ready: boolean;
  progress: string; mealEnergy: number; energy: number;
  pet: null | {
    species: string; speciesName: string; look: string; name: string; hatchedAt: string;
    fullness: Fullness; mood: string; canFeed: boolean; nextMealAt: string | null; image: string; video: string;
  };
}

