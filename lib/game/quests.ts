/**
 * Edg3 Game — photo quests: "take a photo of X" → the subject becomes a 2D asset placed at the quest's
 * spot in the player's town. Each quest defines what to photograph, how the image model should
 * isolate the subject, and where / how the result is shown, so a new quest is one entry here.
 */
export type PlacementMode = 'upright' | 'flat';

export interface PhotoQuest {
  id: string;
  title: string;
  /** What the player is asked to photograph. */
  ask: string;
  /** Subject instructions for the image model (what to keep, which view). */
  subject: string;
  view: 'as photographed' | 'from directly overhead';
  placement: {
    /** Tile the stand sits on (the tile becomes an object tile: not walkable, reachable from a neighbour). */
    tile: { x: number; y: number };
    mode: PlacementMode;
    /** Stand drawn under the asset: an easel for upright cutouts, a small table with a plate for flat ones. */
    stand: 'easel' | 'table';
    /** Longest side of the rendered asset, metres. */
    size: number;
  };
}

export const PHOTO_QUESTS: PhotoQuest[] = [
  {
    id: 'pq_snapshot', title: 'Snapshot of your day',
    ask: 'Take a photo of one thing from today. A meal, a view, a plant, a friend\'s gift, anything.',
    subject: 'the main subject of the photo, exactly as it appears: the same object, colours, textures and arrangement',
    view: 'as photographed',
    placement: { tile: { x: 22, y: 8 }, mode: 'upright', stand: 'easel', size: 1.0 },
  },
  {
    id: 'pq_meal', title: 'What did you eat?',
    ask: 'Photograph a meal from today, from above if you can.',
    subject: 'the food only, with its recognisable ingredients and their arrangement kept intact; remove the plate it came on',
    view: 'from directly overhead',
    placement: { tile: { x: 20, y: 9 }, mode: 'flat', stand: 'table', size: 0.7 },
  },
];

export function questById(id: string): PhotoQuest | undefined { return PHOTO_QUESTS.find(q => q.id === id); }

/** One fixed instruction set so every generated asset matches the town's look. */
export function buildEditPrompt(q: PhotoQuest): string {
  return [
    `Turn this photo into a game asset: keep only ${q.subject}.`,
    `Remove the background, any table or surface, people, hands and text completely.`,
    `Show the whole subject, centred, ${q.view}, nothing cropped.`,
    'Grounded, realistic, lightly painterly style with soft neutral lighting and no cast shadow.',
    'Fully transparent background.',
  ].join(' ');
}

/** The id a photo item uses inside the town's item list (keeps clear of game_world_items ids). */
export const PHOTO_ITEM_ID_BASE = 1_000_000;
export const isPhotoItemId = (id: number): boolean => id >= PHOTO_ITEM_ID_BASE;
