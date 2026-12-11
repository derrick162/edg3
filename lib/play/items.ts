/**
 * Zone3 game (/play): everything a player can bring back from a mission and give away. Browser safe (no imports).
 * No currency for now (Derrick, 2026-12-11): every find is a thing, grouped in categories so the list can grow.
 * `words` are what a character might say when they mention the item in chat; the server scans their replies for
 * these to mark a preference as learned.
 */
export type ItemCategory = 'energy' | 'food' | 'drink' | 'supplies' | 'tech' | 'clothes' | 'nature' | 'keepsake';
export type Rarity = 'common' | 'uncommon' | 'rare';

export interface Item {
  id: string;
  name: string;
  icon: string;
  category: ItemCategory;
  rarity: Rarity;
  words: string[];
}

export const CATEGORIES: ReadonlyArray<{ id: ItemCategory; name: string; icon: string }> = [
  { id: 'energy', name: 'Energy', icon: '⚡' },
  { id: 'food', name: 'Food', icon: '🍑' },
  { id: 'drink', name: 'Drinks', icon: '🍵' },
  { id: 'supplies', name: 'Supplies', icon: '🧰' },
  { id: 'tech', name: 'Tech', icon: '📡' },
  { id: 'clothes', name: 'Clothes', icon: '🧥' },
  { id: 'nature', name: 'Nature', icon: '🌿' },
  { id: 'keepsake', name: 'Keepsakes', icon: '💎' },
];

const i = (id: string, name: string, icon: string, category: ItemCategory, words: string[], rarity: Rarity = 'common'): Item =>
  ({ id, name, icon, category, rarity, words });

export const ITEMS: readonly Item[] = [
  // energy
  i('energy_cell', 'Energy cell', '🔋', 'energy', ['energy cell', 'battery', 'batteries', 'power cell']),
  i('solar_panel', 'Solar panel', '🔆', 'energy', ['solar panel', 'solar'], 'uncommon'),
  i('fusion_core', 'Fusion core', '⚛️', 'energy', ['fusion core', 'fusion'], 'rare'),
  // food
  i('sunfruit', 'Sunfruit', '🍑', 'food', ['sunfruit']),
  i('river_fish', 'Smoked river fish', '🐟', 'food', ['fish', 'smoked fish']),
  i('honey_bread', 'Honey bread', '🍞', 'food', ['honey bread', 'bread', 'honey']),
  i('chocolate', 'Dark chocolate', '🍫', 'food', ['chocolate']),
  i('spicy_noodles', 'Spicy noodles', '🍜', 'food', ['noodles', 'ramen', 'spicy food']),
  i('moonberries', 'Moonberries', '🫐', 'food', ['moonberries', 'berries'], 'uncommon'),
  i('cheese', 'Aged cheese', '🧀', 'food', ['cheese'], 'uncommon'),
  // drinks
  i('spiced_tea', 'Spiced tea', '🍵', 'drink', ['tea']),
  i('coffee', 'Roasted coffee', '☕', 'drink', ['coffee', 'espresso']),
  i('cider', 'Sparkling cider', '🍾', 'drink', ['cider']),
  i('starwine', 'Starwine', '🍷', 'drink', ['wine', 'starwine'], 'uncommon'),
  // supplies
  i('rope', 'Climbing rope', '🪢', 'supplies', ['rope', 'climbing']),
  i('toolkit', 'Toolkit', '🧰', 'supplies', ['toolkit', 'tools', 'wrench']),
  i('medkit', 'Medkit', '🩹', 'supplies', ['medkit', 'bandages', 'first aid']),
  i('seeds', 'Seed packet', '🌱', 'supplies', ['seeds', 'seed packet', 'seedlings']),
  i('lantern', 'Oil lantern', '🏮', 'supplies', ['lantern']),
  i('tent', 'Two-person tent', '⛺', 'supplies', ['tent', 'camping'], 'uncommon'),
  // tech
  i('radio', 'Old radio', '📻', 'tech', ['radio']),
  i('drone', 'Scout drone', '🛸', 'tech', ['drone'], 'uncommon'),
  i('camera', 'Film camera', '📷', 'tech', ['camera', 'photography', 'photos'], 'uncommon'),
  i('telescope', 'Telescope', '🔭', 'tech', ['telescope'], 'rare'),
  // clothes
  i('wool_scarf', 'Wool scarf', '🧣', 'clothes', ['scarf', 'wool']),
  i('leather_jacket', 'Leather jacket', '🧥', 'clothes', ['leather jacket', 'jacket'], 'uncommon'),
  i('silk_shirt', 'Silk shirt', '👔', 'clothes', ['silk']),
  i('sneakers', 'Trail sneakers', '👟', 'clothes', ['sneakers', 'shoes', 'running']),
  i('sunglasses', 'Sunglasses', '🕶️', 'clothes', ['sunglasses', 'shades']),
  i('evening_dress', 'Evening outfit', '👗', 'clothes', ['dress', 'outfit', 'dressing up'], 'rare'),
  // nature
  i('wildflowers', 'Wildflowers', '💐', 'nature', ['flowers', 'wildflowers', 'bouquet']),
  i('sea_glass', 'Sea glass', '🔹', 'nature', ['sea glass', 'seaglass']),
  i('glowmoss', 'Glowmoss', '🌿', 'nature', ['glowmoss', 'moss', 'plants']),
  i('crystal', 'Ridge crystal', '🔮', 'nature', ['crystal', 'crystals'], 'uncommon'),
  // keepsakes
  i('novel', 'Old paperback', '📖', 'keepsake', ['book', 'books', 'novel', 'reading', 'paperback']),
  i('vinyl', 'Earth vinyl record', '💿', 'keepsake', ['vinyl', 'record', 'records']),
  i('board_game', 'Board game', '🎲', 'keepsake', ['board game', 'board games', 'games']),
  i('star_map', 'Star map', '🗺️', 'keepsake', ['star map', 'star chart', 'constellations', 'stars'], 'rare'),
  i('music_box', 'Music box', '🎶', 'keepsake', ['music box', 'music', 'song', 'songs'], 'rare'),
];

const BY_ID = new Map(ITEMS.map((x) => [x.id, x]));
export function itemById(id: string): Item | undefined { return BY_ID.get(id); }

/** What a player picks for one mission, and which item categories it brings back most. */
export interface Focus { id: string; name: string; blurb: string; icon: string; categories: ItemCategory[] }

export const FOCUSES: readonly Focus[] = [
  { id: 'energy', name: 'Charge the solar fields', blurb: 'Energy cells and panels for the settlement.', icon: '⚡', categories: ['energy', 'tech'] },
  { id: 'forage', name: 'Forage the valley', blurb: 'Fruit, fish, berries and things to drink.', icon: '🍑', categories: ['food', 'drink'] },
  { id: 'salvage', name: 'Salvage the old landers', blurb: 'Rope, tools, medkits, old tech.', icon: '🧰', categories: ['supplies', 'tech'] },
  { id: 'wilds', name: 'Explore the glowing wilds', blurb: 'Flowers, sea glass, crystals.', icon: '🌿', categories: ['nature'] },
  { id: 'market', name: 'Trade at the night market', blurb: 'Clothes and keepsakes.', icon: '🏮', categories: ['clothes', 'keepsake'] },
];

export function focusById(id: string): Focus | undefined { return FOCUSES.find((f) => f.id === id); }
