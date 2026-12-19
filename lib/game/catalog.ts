/**
 * Edg3 Game — the curated content catalog.
 *
 * Pure data, zero I/O, client-safe. Every change the game can make to a player's world lives
 * here: the 20 avatars, the themes a call answer can map to, and for each theme the ordered
 * avatar accessories, town objects and ambient changes it unlocks (tier 1 on the first answer,
 * tier 2 when a later answer lands on the same theme), plus the follow-up questions Edge can ask.
 *
 * Positions are tile coordinates on the base town map in ./town.ts — a test asserts every object
 * sits on open ground and no two objects share a tile.
 */

export interface AvatarDef { id: string; name: string; tagline: string; /** fixed by design, shown on the companion card */ age: number; /** three traits that colour how the companion talks */ traits: [string, string, string] }

/** The 20 portraits in public/game/avatars (a01…a20 full, h01…h20 head crops), row-major. */
export const AVATARS: AvatarDef[] = [
  { id: 'a01', name: 'Vinyl',   tagline: 'Brass headphones, warm grin', age: 31, traits: ['warm', 'nostalgic', 'steady'] },
  { id: 'a02', name: 'Prism',   tagline: 'Stained-glass cloak, head in the clouds', age: 27, traits: ['dreamy', 'curious', 'gentle'] },
  { id: 'a03', name: 'Kitsune', tagline: 'Fox mask, plum blossoms, a toolbelt', age: 34, traits: ['crafty', 'playful', 'loyal'] },
  { id: 'a04', name: 'Orbit',   tagline: 'Lavender curls, a cardigan, the sea behind her', age: 24, traits: ['curious', 'restless', 'hopeful'] },
  { id: 'a05', name: 'Comet',   tagline: 'Star jacket, knee pads, big laugh', age: 22, traits: ['bold', 'cheerful', 'quick'] },
  { id: 'a06', name: 'Bloom',   tagline: 'Silver hair, basket of wildflowers', age: 29, traits: ['calm', 'generous', 'patient'] },
  { id: 'a07', name: 'Lumen',   tagline: 'Moth scholar with a stack of books', age: 41, traits: ['thoughtful', 'wry', 'bookish'] },
  { id: 'a08', name: 'Echo',    tagline: 'Orange hoodie, long braid, headphones', age: 26, traits: ['upbeat', 'musical', 'loyal'] },
  { id: 'a09', name: 'Patch',   tagline: 'Patchwork wanderer, stitched smile', age: 33, traits: ['resourceful', 'kind', 'wandering'] },
  { id: 'a10', name: 'Tide',    tagline: 'Sea-glass skin, iridescent raincoat', age: 28, traits: ['serene', 'deep', 'watchful'] },
  { id: 'a11', name: 'Melody',  tagline: 'Rose curls, studio microphone', age: 30, traits: ['expressive', 'warm', 'brave'] },
  { id: 'a12', name: 'Biscuit', tagline: 'Bunny chef, plaid overalls', age: 25, traits: ['cozy', 'nurturing', 'funny'] },
  { id: 'a13', name: 'Nova',    tagline: 'Starry cloak, silver locs', age: 37, traits: ['wise', 'calm', 'mysterious'] },
  { id: 'a14', name: 'Hopper',  tagline: 'Graffiti frog, peace sign', age: 23, traits: ['playful', 'rebellious', 'loyal'] },
  { id: 'a15', name: 'Summit',  tagline: 'Puffer jacket, goggles, ready for snow', age: 35, traits: ['steady', 'adventurous', 'practical'] },
  { id: 'a16', name: 'Facet',   tagline: 'Crystal tailor with golden shears', age: 32, traits: ['precise', 'elegant', 'encouraging'] },
  { id: 'a17', name: 'Spark',   tagline: 'Lime mohawk, chains, flames', age: 21, traits: ['fiery', 'honest', 'loud'] },
  { id: 'a18', name: 'Morel',   tagline: 'Mushroom cap, moss cloak, old maps', age: 58, traits: ['patient', 'earthy', 'curious'] },
  { id: 'a19', name: 'Breeze',  tagline: 'Blue turban, two kites in tow', age: 27, traits: ['light', 'hopeful', 'free'] },
  { id: 'a20', name: 'Boulder', tagline: 'Mossy stone giant, daisies in the cracks', age: 120, traits: ['slow', 'kind', 'ancient'] },
];

/** One line for the prompts: who this companion is, so calls, chat and reflections sound like them. */
export function companionPersona(id: string | null | undefined): string {
  const av = id ? avatarById(id) : undefined;
  if (!av) return '';
  return `${av.name} is ${av.age} and ${av.traits[0]}, ${av.traits[1]} and ${av.traits[2]}. Let that colour your word choice, pace and what you notice; never announce or list these traits.`;
}

/**
 * The companions a new player may choose (Derrick, 2026-12-02: only Vinyl and Orbit for the friends beta; they are the
 * two with a finished 3D build and a voice). The other 18 stay in the catalog for the Harbour residents and the cast art.
 */
export const PLAYABLE_AVATAR_IDS = ['a01', 'a04'] as const;
export const PLAYABLE_AVATARS: AvatarDef[] = PLAYABLE_AVATAR_IDS.map(id => AVATARS.find(a => a.id === id)!);
export function isPlayableAvatar(id: string): boolean { return (PLAYABLE_AVATAR_IDS as readonly string[]).includes(id); }

export function avatarById(id: string): AvatarDef | undefined {
  return AVATARS.find(a => a.id === id);
}

/**
 * Accessory art key. The in-world avatar is a full-body pack sprite (./avatarSprite.ts) and only
 * changes when a fitted variant exists; this key names the item's icon / future variant art.
 */
export type AccessoryDraw =
  | 'headphones' | 'guitar' | 'chefHat' | 'apron' | 'flowerCrown' | 'basket' | 'beret' | 'paintSplash'
  | 'quill' | 'notebook' | 'sweatband' | 'sneakers' | 'glasses' | 'bookBag' | 'scarf' | 'bracelet'
  | 'backpack' | 'compass' | 'toolbelt' | 'goggles' | 'snorkel' | 'surfboard' | 'gamepad' | 'crown'
  | 'starCloak' | 'telescope' | 'sparkPin' | 'lantern';

export interface AvatarAccessory { id: string; name: string; draw: AccessoryDraw; desc: string }

/** How the canvas draws a town object. */
export type ObjectSprite =
  | 'recordPlayer' | 'bandstand' | 'foodCart' | 'bakery' | 'flowerBed' | 'greenhouse' | 'easel' | 'mural'
  | 'writingDesk' | 'mailbox' | 'stretchBars' | 'hoop' | 'bookNook' | 'readingBench' | 'picnicTable'
  | 'campfire' | 'signpost' | 'balloon' | 'workbench' | 'windmill' | 'dock' | 'rowboat' | 'arcade'
  | 'chessTable' | 'telescope' | 'observatory' | 'wishingWell' | 'lanterns'
  | 'snapshot' | 'gift';

/** Short synthesized sound loops the player hears when they interact (see ./sfx.ts). */
export type LoopSound =
  | 'musicbox' | 'jam' | 'sizzle' | 'ovenBell' | 'bees' | 'rain' | 'brush' | 'spray' | 'typewriter' | 'mail'
  | 'whistle' | 'bounce' | 'pageTurn' | 'hum' | 'chatter' | 'fire' | 'wind' | 'balloon' | 'hammer'
  | 'creak' | 'waves' | 'oars' | 'arcade' | 'click' | 'chime' | 'cosmic' | 'coin' | 'bell';

export interface TownObject {
  id: string;
  name: string;
  sprite: ObjectSprite;
  /** Tile coordinates on the base map (see ./town.ts). */
  x: number;
  y: number;
  loop: LoopSound;
  /** Where it belongs: on the ground (default), mounted on the house wall next to its tile, or floating on the pond tile next to it. */
  place?: 'wall' | 'water';
  /** What the object "says" when interacted with. */
  interact: string;
  desc: string;
}

export type ParticleKind = 'notes' | 'steam' | 'petals' | 'paint' | 'pages' | 'sparkles' | 'leaves' | 'embers'
  | 'bubbles' | 'confetti' | 'stars' | 'fireflies';
export type AmbientBed = 'birds' | 'wind' | 'crickets' | 'rain' | 'waves' | 'none';

export interface AmbientDef { id: string; name: string; particles: ParticleKind; bed: AmbientBed; desc: string }

export interface Theme {
  id: string;
  label: string;
  /** Lowercase keywords for the no-LLM fallback classifier. Order doesn't matter. */
  keywords: string[];
  avatar: AvatarAccessory[];
  town: TownObject[];
  ambient: AmbientDef[];
  /** Follow-up questions Edge can ask after an answer on this theme (curated; LLM may personalize). */
  followUps: string[];
}

export const OPENING_QUESTION = {
  id: 'q0',
  text: "What's something you used to love doing that you want to get back to?",
};

/** Theme-agnostic follow-ups used once a theme's own list is exhausted. */
export const GENERIC_FOLLOW_UPS: string[] = [
  "What's one small version of that you could do this week?",
  'Who would you want with you the next time you do it?',
  "What's a place that always puts you in a good mood?",
  'What did you make or fix recently that you were quietly proud of?',
  "What's something you're curious about right now, even if it's a little random?",
  'What did a perfect ordinary day look like when you were younger?',
];

export const FALLBACK_THEME_ID = 'spark';

export const THEMES: Theme[] = [
  {
    id: 'music', label: 'Music',
    keywords: ['music', 'song', 'songs', 'sing', 'singing', 'guitar', 'piano', 'drum', 'drums', 'band', 'record', 'records',
      'vinyl', 'playlist', 'concert', 'jam', 'bass', 'violin', 'ukulele', 'dj', 'beats', 'melody', 'choir', 'karaoke', 'play an instrument'],
    avatar: [
      { id: 'av_headphones', name: 'Brass headphones', draw: 'headphones', desc: 'A pair of brass headphones, worn around the neck.' },
      { id: 'av_guitar', name: 'Travel guitar', draw: 'guitar', desc: 'A small guitar slung across the back.' },
    ],
    town: [
      // Sits just outside the workshop (the top-right building), beside its shutter — the workshop
      // lights up at the same time (see lib/game/art.ts WORKSHOP_HOUSE_INDEX).
      { id: 'tw_record_player', name: 'Record player', sprite: 'recordPlayer', x: 24, y: 5, loop: 'musicbox',
        interact: 'The needle drops. A warm little loop plays. The workshop lights are on.', desc: 'A record player outside the workshop.' },
      { id: 'tw_bandstand', name: 'Bandstand', sprite: 'bandstand', x: 19, y: 13, loop: 'jam',
        interact: 'Someone left a drum kit and an amp here. The town is waiting for a show.', desc: 'A small bandstand at the edge of the square.' },
    ],
    ambient: [{ id: 'am_notes', name: 'Drifting notes', particles: 'notes', bed: 'birds', desc: 'Faint music notes float over the square.' }],
    followUps: [
      "What's a song you wish you could play with someone again?",
      'If you picked up an instrument this week for ten minutes, which one, and what would you play first?',
      "What's a song that reminds you of a version of yourself you liked?",
    ],
  },
  {
    id: 'cooking', label: 'Cooking',
    keywords: ['cook', 'cooking', 'bake', 'baking', 'recipe', 'recipes', 'kitchen', 'bread', 'dinner', 'meal', 'meals', 'food',
      'restaurant', 'pasta', 'dumplings', 'barbecue', 'bbq', 'grill', 'cake', 'coffee', 'tea', 'chef', 'soup', 'noodles', 'ramen'],
    avatar: [
      { id: 'av_chef_hat', name: 'Chef hat', draw: 'chefHat', desc: 'A tall white chef hat, slightly crooked.' },
      { id: 'av_apron', name: 'Striped apron', draw: 'apron', desc: 'A striped apron with a wooden spoon in the pocket.' },
    ],
    town: [
      { id: 'tw_food_cart', name: 'Food cart', sprite: 'foodCart', x: 21, y: 6, loop: 'sizzle',
        interact: 'Something is sizzling. It smells like the thing you said you miss making.', desc: 'A little food cart with a striped awning.' },
      { id: 'tw_bakery', name: 'Bakery stall', sprite: 'bakery', x: 10, y: 6, loop: 'ovenBell',
        interact: 'The oven bell rings. A tray of something warm slides out.', desc: 'A bakery stall with a brick oven.' },
    ],
    ambient: [{ id: 'am_steam', name: 'Kitchen steam', particles: 'steam', bed: 'birds', desc: 'Soft steam curls up from the square.' }],
    followUps: [
      "What's a dish you'd cook for someone you haven't seen in a while?",
      'Who taught you the first thing you ever cooked, and what was it?',
      "What's one meal you could make this week without needing a reason?",
    ],
  },
  {
    id: 'nature', label: 'Nature',
    keywords: ['garden', 'gardening', 'plants', 'plant', 'flowers', 'hike', 'hiking', 'trail', 'forest', 'woods', 'mountain', 'mountains',
      'camping', 'outdoors', 'outside', 'nature', 'birds', 'trees', 'park', 'walk', 'walks', 'walking', 'sunrise', 'sunset', 'fishing', 'lake'],
    avatar: [
      { id: 'av_flower_crown', name: 'Flower crown', draw: 'flowerCrown', desc: 'A crown of wildflowers.' },
      { id: 'av_basket', name: 'Foraging basket', draw: 'basket', desc: 'A woven basket, something green peeking out.' },
    ],
    town: [
      { id: 'tw_flower_bed', name: 'Flower bed', sprite: 'flowerBed', x: 6, y: 7, loop: 'bees',
        interact: 'Bees. Petals. A bench that faces the right direction.', desc: 'A bright flower bed with a bench.' },
      { id: 'tw_greenhouse', name: 'Greenhouse', sprite: 'greenhouse', x: 26, y: 7, loop: 'rain',
        interact: 'Warm glass, damp soil, rain on the roof. Everything in here is growing.', desc: 'A small glass greenhouse.' },
    ],
    ambient: [{ id: 'am_petals', name: 'Falling petals', particles: 'petals', bed: 'birds', desc: 'Petals drift across the town.' }],
    followUps: [
      "Where's a place outside that you'd go back to tomorrow if you could?",
      "What's the first thing you notice when you finally get outside?",
      'If you had one free hour outdoors this week, where would you spend it?',
    ],
  },
  {
    id: 'art', label: 'Art',
    keywords: ['draw', 'drawing', 'paint', 'painting', 'sketch', 'sketching', 'art', 'artist', 'design', 'illustration', 'doodle', 'doodling',
      'watercolor', 'pottery', 'ceramics', 'sculpt', 'graffiti', 'comics', 'animation', 'photography', 'photos', 'camera', 'film'],
    avatar: [
      { id: 'av_beret', name: 'Paint-flecked beret', draw: 'beret', desc: 'A beret with a few paint flecks on it.' },
      { id: 'av_paint_splash', name: 'Paint splash', draw: 'paintSplash', desc: 'A splash of color across the sleeve.' },
    ],
    town: [
      { id: 'tw_easel', name: 'Easel', sprite: 'easel', x: 18, y: 8, loop: 'brush',
        interact: 'A blank canvas on an easel, brushes already wet.', desc: 'An easel set up in the square.' },
      { id: 'tw_mural', name: 'Mural wall', sprite: 'mural', x: 10, y: 15, loop: 'spray', place: 'wall',
        interact: 'A wall with the first strokes of something big.', desc: 'A wall that is becoming a mural.' },
    ],
    ambient: [{ id: 'am_paint', name: 'Color drips', particles: 'paint', bed: 'birds', desc: 'Drops of color fall like slow rain.' }],
    followUps: [
      "What's something you'd make if nobody was ever going to see it?",
      'What did you used to draw or make over and over as a kid?',
      "What's one thing in your week you'd want to capture, if you had the time?",
    ],
  },
  {
    id: 'writing', label: 'Writing',
    keywords: ['write', 'writing', 'journal', 'journaling', 'poem', 'poems', 'poetry', 'story', 'stories', 'blog', 'letters',
      'letter', 'diary', 'essay', 'newsletter', 'screenplay', 'notebook'],
    avatar: [
      { id: 'av_quill', name: 'Quill pin', draw: 'quill', desc: 'A small quill pinned to the lapel.' },
      { id: 'av_notebook', name: 'Pocket notebook', draw: 'notebook', desc: 'A notebook tucked in the pocket, pencil behind the ear.' },
    ],
    town: [
      { id: 'tw_writing_desk', name: 'Writing desk', sprite: 'writingDesk', x: 13, y: 13, loop: 'typewriter',
        interact: 'A desk under a lamp. Blank pages, a typewriter that still works.', desc: 'A writing desk under a street lamp.' },
      { id: 'tw_mailbox', name: 'Letter box', sprite: 'mailbox', x: 23, y: 13, loop: 'mail',
        interact: 'A letter box. Something is waiting to be written and sent.', desc: 'A red letter box.' },
    ],
    ambient: [{ id: 'am_pages', name: 'Loose pages', particles: 'pages', bed: 'wind', desc: 'Pages drift on the breeze.' }],
    followUps: [
      'Who would you write a letter to, if you knew they would read it?',
      "What's a story from your life you've told out loud but never written down?",
      'If you wrote one page tonight, what would the first line be?',
    ],
  },
  {
    id: 'movement', label: 'Movement',
    keywords: ['run', 'running', 'gym', 'workout', 'lift', 'lifting', 'basketball', 'soccer', 'football', 'tennis', 'yoga', 'climb', 'climbing',
      'bike', 'biking', 'cycling', 'skate', 'skating', 'skateboard', 'martial', 'boxing', 'jiu', 'dance', 'dancing', 'ski', 'skiing',
      'snowboard', 'hockey', 'golf', 'sport', 'sports', 'exercise', 'stretch', 'pickleball', 'badminton', 'volleyball'],
    avatar: [
      { id: 'av_sweatband', name: 'Sweatband', draw: 'sweatband', desc: 'A bright sweatband.' },
      { id: 'av_sneakers', name: 'Fast sneakers', draw: 'sneakers', desc: 'Sneakers that look quick.' },
    ],
    town: [
      { id: 'tw_stretch_bars', name: 'Stretch bars', sprite: 'stretchBars', x: 5, y: 12, loop: 'whistle',
        interact: 'Bars, a mat, a whistle hanging on a hook. Ready when you are.', desc: 'Outdoor exercise bars.' },
      { id: 'tw_hoop', name: 'Basketball hoop', sprite: 'hoop', x: 24, y: 17, loop: 'bounce', place: 'wall',
        interact: 'A hoop and a ball. The ball bounces once, waiting.', desc: 'A basketball hoop on a pole.' },
    ],
    ambient: [{ id: 'am_confetti', name: 'Confetti', particles: 'confetti', bed: 'birds', desc: 'Bits of confetti drift over the square.' }],
    followUps: [
      "What's the smallest version of that you could do tomorrow, even for five minutes?",
      'Who did you used to do that with, and what did you talk about?',
      'When your body feels good, what does the rest of your day look like?',
    ],
  },
  {
    id: 'reading', label: 'Reading',
    keywords: ['read', 'reading', 'book', 'books', 'novel', 'library', 'bookstore', 'comic', 'manga', 'audiobook', 'author', 'chapter', 'fiction'],
    avatar: [
      { id: 'av_glasses', name: 'Round reading glasses', draw: 'glasses', desc: 'Round glasses pushed up on the forehead.' },
      { id: 'av_book_bag', name: 'Book bag', draw: 'bookBag', desc: 'A satchel heavy with books.' },
    ],
    town: [
      { id: 'tw_book_nook', name: 'Little library', sprite: 'bookNook', x: 9, y: 9, loop: 'pageTurn',
        interact: 'A tiny free library. Take one, leave one.', desc: 'A little free library on a post.' },
      { id: 'tw_reading_bench', name: 'Reading bench', sprite: 'readingBench', x: 22, y: 9, loop: 'hum',
        interact: 'A bench with a lamp and a blanket. The good kind of quiet.', desc: 'A reading bench under a lamp.' },
    ],
    ambient: [{ id: 'am_fireflies', name: 'Fireflies', particles: 'fireflies', bed: 'crickets', desc: 'Fireflies blink across the town at dusk.' }],
    followUps: [
      "What's a book you'd hand to a friend right now, and why that one?",
      'Where did you used to read, and what made that spot work?',
      'What would you want to read about if you had a whole quiet afternoon?',
    ],
  },
  {
    id: 'people', label: 'People',
    keywords: ['friend', 'friends', 'family', 'mom', 'dad', 'mother', 'father', 'brother', 'sister', 'kids', 'son', 'daughter', 'grandma',
      'grandpa', 'partner', 'wife', 'husband', 'dinner party', 'hang out', 'hanging out', 'catch up', 'people', 'community', 'reunion',
      'call them', 'visit', 'together', 'board game night', 'game night', 'dog', 'cat', 'pet'],
    avatar: [
      { id: 'av_scarf', name: 'Shared scarf', draw: 'scarf', desc: 'A long knitted scarf, the kind someone made for you.' },
      { id: 'av_bracelet', name: 'Friendship bracelet', draw: 'bracelet', desc: 'A braided friendship bracelet.' },
    ],
    town: [
      { id: 'tw_picnic_table', name: 'Picnic table', sprite: 'picnicTable', x: 12, y: 15, loop: 'chatter',
        interact: 'A long table with too many chairs. Room for everyone you mentioned.', desc: 'A picnic table with lanterns.' },
      { id: 'tw_campfire', name: 'Campfire', sprite: 'campfire', x: 19, y: 16, loop: 'fire',
        interact: 'A campfire with logs pulled up around it. Someone saved you a seat.', desc: 'A campfire ring with log seats.' },
    ],
    ambient: [{ id: 'am_embers', name: 'Warm embers', particles: 'embers', bed: 'crickets', desc: 'Embers rise gently into the evening.' }],
    followUps: [
      "Who's someone you've been meaning to call, and what would you say first?",
      "What's a tradition with people you love that you'd want to bring back?",
      'When was the last time you laughed until it hurt, and who was there?',
    ],
  },
  {
    id: 'travel', label: 'Travel',
    keywords: ['travel', 'traveling', 'travelling', 'trip', 'trips', 'road trip', 'flight', 'fly', 'abroad', 'japan', 'italy', 'europe', 'asia',
      'beach', 'island', 'backpacking', 'explore', 'exploring', 'wander', 'city', 'cities', 'passport', 'vacation', 'holiday', 'kite', 'kites'],
    avatar: [
      { id: 'av_backpack', name: 'Travel backpack', draw: 'backpack', desc: 'A backpack covered in patches.' },
      { id: 'av_compass', name: 'Brass compass', draw: 'compass', desc: 'A brass compass on a cord.' },
    ],
    town: [
      { id: 'tw_signpost', name: 'Signpost', sprite: 'signpost', x: 18, y: 5, loop: 'wind',
        interact: 'A signpost with arrows pointing everywhere you said you wanted to go.', desc: 'A wooden signpost with many arrows.' },
      { id: 'tw_balloon', name: 'Hot-air balloon', sprite: 'balloon', x: 6, y: 19, loop: 'balloon',
        interact: 'A hot-air balloon, tethered for now. The burner hisses.', desc: 'A hot-air balloon at the edge of town.' },
    ],
    ambient: [{ id: 'am_leaves', name: 'Travelling leaves', particles: 'leaves', bed: 'wind', desc: 'Leaves blow through from somewhere far away.' }],
    followUps: [
      'Where would you go for three days if nothing was in the way?',
      "What's a place you've been that you still think about?",
      'What do you pack first when a trip is finally real?',
    ],
  },
  {
    id: 'making', label: 'Making',
    keywords: ['build', 'building', 'make', 'making', 'fix', 'fixing', 'woodworking', 'wood', 'carpentry', 'tinker', 'tinkering', 'lego',
      'model', 'models', 'electronics', 'robot', 'robots', 'code', 'coding', 'programming', 'app', 'sew', 'sewing', 'knit', 'knitting',
      'craft', 'crafts', 'restore', 'restoring', 'car', 'cars', 'engine', '3d print', 'furniture', 'garage'],
    avatar: [
      { id: 'av_toolbelt', name: 'Toolbelt', draw: 'toolbelt', desc: 'A leather toolbelt with the essentials.' },
      { id: 'av_goggles', name: 'Workshop goggles', draw: 'goggles', desc: 'Goggles pushed up on the head.' },
    ],
    town: [
      { id: 'tw_workbench', name: 'Workbench', sprite: 'workbench', x: 24, y: 19, loop: 'hammer',
        interact: 'A workbench with a half-finished project clamped in the vise.', desc: 'A workbench under a tin roof.' },
      { id: 'tw_windmill', name: 'Windmill', sprite: 'windmill', x: 2, y: 13, loop: 'creak',
        interact: 'A windmill you built, apparently. It creaks in a satisfying way.', desc: 'A small wooden windmill.' },
    ],
    ambient: [{ id: 'am_sparkles', name: 'Workshop sparks', particles: 'sparkles', bed: 'birds', desc: 'Little sparks drift up from somewhere busy.' }],
    followUps: [
      "What's a thing you'd build if you had a free Saturday and nobody needed anything?",
      "What's something broken around you that you'd actually enjoy fixing?",
      'What did you make once that you still use?',
    ],
  },
  {
    id: 'water', label: 'Water',
    keywords: ['swim', 'swimming', 'surf', 'surfing', 'ocean', 'sea', 'pool', 'sail', 'sailing', 'boat', 'kayak', 'paddle', 'paddleboard',
      'dive', 'diving', 'snorkel', 'river', 'waves', 'water', 'float', 'floating', 'hot spring', 'sauna', 'bath'],
    avatar: [
      { id: 'av_snorkel', name: 'Snorkel mask', draw: 'snorkel', desc: 'A snorkel mask pushed up on the forehead.' },
      { id: 'av_surfboard', name: 'Little surfboard', draw: 'surfboard', desc: 'A surfboard under one arm.' },
    ],
    town: [
      { id: 'tw_dock', name: 'Dock', sprite: 'dock', x: 25, y: 14, loop: 'waves',
        interact: 'A wooden dock. The water laps underneath. Feet dangle easily here.', desc: 'A wooden dock on the pond.' },
      { id: 'tw_rowboat', name: 'Rowboat', sprite: 'rowboat', x: 26, y: 14, loop: 'oars', place: 'water',
        interact: 'A rowboat tied to a post. Oars in. Pond is calm.', desc: 'A rowboat tied up at the pond.' },
    ],
    ambient: [{ id: 'am_bubbles', name: 'Bubbles', particles: 'bubbles', bed: 'waves', desc: 'Bubbles rise lazily across the town.' }],
    followUps: [
      "Where's the water you think about most, and when were you last in it?",
      'What does your head feel like after you get out of the water?',
      'If you could be floating somewhere right now, where?',
    ],
  },
  {
    id: 'play', label: 'Play',
    keywords: ['game', 'games', 'gaming', 'video game', 'video games', 'nintendo', 'playstation', 'xbox', 'zelda', 'pokemon', 'chess', 'puzzle',
      'puzzles', 'board game', 'board games', 'cards', 'poker', 'dungeons', 'd&d', 'arcade', 'magic the gathering', 'tabletop', 'play'],
    avatar: [
      { id: 'av_gamepad', name: 'Gamepad pin', draw: 'gamepad', desc: 'A tiny enamel gamepad pin.' },
      { id: 'av_crown', name: 'Paper crown', draw: 'crown', desc: 'A paper crown. Champion of something.' },
    ],
    town: [
      { id: 'tw_arcade', name: 'Arcade cabinet', sprite: 'arcade', x: 28, y: 8, loop: 'arcade',
        interact: 'An arcade cabinet, lit up, free play. High score still blank.', desc: 'An arcade cabinet glowing on the corner.' },
      { id: 'tw_chess_table', name: 'Chess table', sprite: 'chessTable', x: 3, y: 8, loop: 'click',
        interact: 'A chess table, pieces set. Someone is always up for a game here.', desc: 'A stone chess table.' },
    ],
    ambient: [{ id: 'am_confetti_play', name: 'Party confetti', particles: 'confetti', bed: 'birds', desc: 'Confetti floats like it is always someone\'s turn.' }],
    followUps: [
      'What game did you used to lose track of time in, and what pulled you in?',
      'Who would you want across the table from you for a game night?',
      "What's a puzzle or game you could play this week just for the fun of it?",
    ],
  },
  {
    id: 'stars', label: 'Sky',
    keywords: ['stars', 'stargazing', 'space', 'astronomy', 'telescope', 'moon', 'night sky', 'planets', 'meteor', 'astronaut', 'galaxy',
      'northern lights', 'aurora', 'sky', 'clouds'],
    avatar: [
      { id: 'av_star_cloak', name: 'Star cloak', draw: 'starCloak', desc: 'A cloak with constellations stitched in.' },
      { id: 'av_telescope', name: 'Pocket telescope', draw: 'telescope', desc: 'A brass pocket telescope on the belt.' },
    ],
    town: [
      { id: 'tw_telescope', name: 'Telescope', sprite: 'telescope', x: 28, y: 20, loop: 'cosmic',
        interact: 'A telescope pointed up. Something is in focus.', desc: 'A telescope on a tripod.' },
      { id: 'tw_observatory', name: 'Little observatory', sprite: 'observatory', x: 3, y: 19, loop: 'chime',
        interact: 'A tiny observatory. The dome creaks open on clear nights.', desc: 'A small domed observatory.' },
    ],
    ambient: [{ id: 'am_stars', name: 'Star fall', particles: 'stars', bed: 'crickets', desc: 'Stars drift down over the rooftops.' }],
    followUps: [
      'When was the last time you looked up for a while, and what were you thinking about?',
      "What's a night you remember because of the sky?",
      'Where would you go to see a properly dark sky?',
    ],
  },
  {
    id: 'spark', label: 'Spark',
    keywords: [],
    avatar: [
      { id: 'av_spark_pin', name: 'Spark pin', draw: 'sparkPin', desc: 'A small glowing pin. It got brighter when you answered.' },
      { id: 'av_lantern', name: 'Hand lantern', draw: 'lantern', desc: 'A small lantern that lights the next step.' },
    ],
    town: [
      { id: 'tw_wishing_well', name: 'Wishing well', sprite: 'wishingWell', x: 16, y: 7, loop: 'coin',
        interact: 'A wishing well. You can hear the coin land, eventually.', desc: 'A stone wishing well with a little roof.' },
      { id: 'tw_lanterns', name: 'Lantern path', sprite: 'lanterns', x: 18, y: 19, loop: 'bell',
        interact: 'A string of paper lanterns. One lights up for every answer.', desc: 'A string of paper lanterns.' },
    ],
    ambient: [{ id: 'am_sparkles_spark', name: 'Glimmer', particles: 'sparkles', bed: 'birds', desc: 'A faint glimmer hangs in the air.' }],
    followUps: [...GENERIC_FOLLOW_UPS],
  },
];

export function themeById(id: string): Theme | undefined {
  return THEMES.find(t => t.id === id);
}

export function allTownObjects(): TownObject[] {
  return THEMES.flatMap(t => t.town);
}

export function allAvatarAccessories(): AvatarAccessory[] {
  return THEMES.flatMap(t => t.avatar);
}

export function allAmbients(): AmbientDef[] {
  return THEMES.flatMap(t => t.ambient);
}

/**
 * The welcome gift (lib/game/welcomeGift.ts): a wrapped box with the player's name on the tag that lands on the front
 * lawn a little after a new player first steps out of Home (Derrick, 2026-12-02). Not in any theme, so calls never pick it.
 */
export const WELCOME_GIFT: TownObject = {
  id: 'tw_welcome_gift', name: 'Welcome gift', sprite: 'gift', x: 3, y: 7, loop: 'mail',   // diagonal from the front door (door tile (4,5)), between the garden (2,6) and the mailbox (2,8); at (4,6) the gratitude tree's crown (6,8, 4.8 wide) hid it from the camera
  interact: 'A small wrapped box left out for you, with your name on the tag.',
  desc: 'A small wrapped box with your name on the tag.',
};
/** How long after the player first leaves Home the box lands (Derrick: within 30 seconds). */
export const WELCOME_GIFT_DELAY_MS = 20_000;
export function giftName(firstName: string): string { return `A gift for ${firstName}`; }
/** The tag on the box, from the item's name ("A gift for Derrick" becomes "For Derrick"). */
export function giftTag(name: string): string { return name.replace(/^A gift for\s+/, 'For '); }

export function townObjectById(id: string): TownObject | undefined {
  return id === WELCOME_GIFT.id ? WELCOME_GIFT : allTownObjects().find(o => o.id === id);
}

export function accessoryById(id: string): AvatarAccessory | undefined {
  return allAvatarAccessories().find(a => a.id === id);
}

export function ambientById(id: string): AmbientDef | undefined {
  return allAmbients().find(a => a.id === id);
}

// ── Orbit's planet items (Derrick, 2026-12-03; specs/zone3-orbit-items.md) ───────────────────────────────────────────
//
// Orbit has just landed on a new planet. The room by the sea is her first shelter, and what the player does and says in
// real life gives her what she needs out there: things to explore with, things that make her stronger, things that help
// her meet whoever else is here. Thirty items, ten per need, each earned once per player by one rule (lib/game/items.ts).
// These replace the theme objects above for everything new: the old objects stay defined so rows that already exist keep
// rendering, but nothing new is awarded from them in the room.

export type PlanetGroup = 'explore' | 'strength' | 'connect';
export const PLANET_GROUPS: Array<{ id: PlanetGroup; label: string; blurb: string }> = [
  { id: 'explore', label: 'Explore', blurb: 'Going outside' },
  { id: 'strength', label: 'Strength', blurb: 'Body, rest, steadiness' },
  { id: 'connect', label: 'Connect', blurb: 'Meeting whoever else is here' },
];

export interface PlanetItem {
  /** the spec's slug; also the picture's file name */
  id: string;
  name: string;
  group: PlanetGroup;
  /** what it does for Orbit out there (player-facing) */
  does: string;
  /** the one line on the card that answers "why did I get this", in the second person */
  because: string;
}

/** Where an item's picture lives (transparent WebP, 1024 square). */
export function planetItemPicture(id: string): string { return `/game/items/${id}.webp`; }

export const PLANET_ITEMS: PlanetItem[] = [
  // ── Explore (going outside) ──
  { id: 'dawn-helmet', name: 'Dawn helmet', group: 'explore', does: 'A clear visor with a soft lining, for long walks out under the planet\'s sky.', because: 'Because you shared some good news.' },
  { id: 'dune-boots', name: 'Dune boots', group: 'explore', does: 'Lets {him} walk the shore and the dunes without turning back.', because: 'Because you moved your body three days in a row.' },
  { id: 'tide-map', name: 'Tide map', group: 'explore', does: 'A hand-drawn map of the coast, so {she} can find {his} way out and back.', because: 'Because you told {him} about a place.' },
  { id: 'pocket-compass', name: 'Pocket compass', group: 'explore', does: 'Helps {him} pick a direction and keep to it.', because: 'Because you did a Big picture reflection.' },
  { id: 'field-lantern', name: 'Field lantern', group: 'explore', does: 'Lights the path after dark so {she} can stay out past sunset.', because: 'Because you did a Night reflection.' },
  { id: 'rock-hammer', name: 'Rock hammer', group: 'explore', does: '{She} can chip samples off the cliffs and find out what this place is made of.', because: 'Because you told {him} about making or fixing something.' },
  { id: 'collecting-satchel', name: 'Collecting satchel', group: 'explore', does: 'Room to bring home what {she} finds.', because: 'Because you looked after your space.' },
  { id: 'star-chart', name: 'Star chart', group: 'explore', does: 'A map of {his} new sky, with the ringed planet on it.', because: 'Because you talked about the sky or the weather.' },
  { id: 'rope-and-clip', name: 'Rope and clip', group: 'explore', does: 'To climb the headland and see the whole bay.', because: 'Because you have been with {him} a whole week.' },
  { id: 'rover-scooter', name: 'Rover scooter', group: 'explore', does: 'A small two-wheel rover: {she} can reach the far bay and come back before dark.', because: 'Because you did all seven of your goals in one day.' },
  // ── Strength (body, rest, steadiness) ──
  { id: 'thermal-cloak', name: 'Thermal cloak', group: 'strength', does: 'Warm through the cold nights out there.', because: 'Because you looked after your sleep three days in a row.' },
  { id: 'canteen', name: 'Canteen', group: 'strength', does: 'Fresh water on long days.', because: 'Because you talked about water.' },
  { id: 'trail-rations', name: 'Trail rations', group: 'strength', does: 'Food for the road, in a tin that keeps.', because: 'Because you took care of a meal, or told {him} about food.' },
  { id: 'training-band', name: 'Training band', group: 'strength', does: '{She} gets stronger a little every day.', because: 'Because you have done ten exercise goals.' },
  { id: 'breathing-stone', name: 'Breathing stone', group: 'strength', does: 'A smooth stone {she} holds to settle before a hard climb.', because: 'Because you took a moment for yourself.' },
  { id: 'sun-visor', name: 'Sun visor', group: 'strength', does: 'Keeps the glare off at midday so {she} can keep going.', because: 'Because you got outside.' },
  { id: 'medkit', name: 'Medkit', group: 'strength', does: 'Patches scrapes so a bad fall is not the end of the day.', because: 'Because you talked about looking after your health, or someone else\'s.' },
  { id: 'bedroll', name: 'Bedroll', group: 'strength', does: '{She} can sleep anywhere and wake up ready.', because: 'Because you have done seven sleep goals.' },
  { id: 'wrist-gauge', name: 'Wrist gauge', group: 'strength', does: 'Shows {him} how much {she} has left, so {she} turns back in time.', because: 'Because you have earned 25 energy.' },
  { id: 'steady-staff', name: 'Steady staff', group: 'strength', does: 'A walking staff for the long way round.', because: 'Because you picked up five of our calls.' },
  // ── Connect (meeting whoever else is here) ──
  { id: 'signal-beacon', name: 'Signal beacon', group: 'connect', does: '{She} can call out across the bay, and one day something answers.', because: 'Because you told {him} about someone you have been meaning to check in on.' },
  { id: 'two-cup-kettle', name: 'Two-cup kettle', group: 'connect', does: 'Tea for a visitor, when one comes.', because: 'Because you made time for someone, or told {him} about them.' },
  { id: 'lantern-table', name: 'Lantern table', group: 'connect', does: 'A table outside with lanterns strung over it: a place for others to sit.', because: 'Because you said what you are grateful for about someone.' },
  { id: 'translator-pin', name: 'Translator pin', group: 'connect', does: '{She} starts to understand the locals.', because: 'Because you learned or read something new, or told {him} about reading.' },
  { id: 'message-bottle', name: 'Message bottle', group: 'connect', does: 'Letters go out to sea and come back with replies.', because: 'Because you invited a friend to your door.' },
  { id: 'shore-radio', name: 'Shore radio', group: 'connect', does: 'Music from home, and sometimes a voice from somewhere else on the planet.', because: 'Because you talked about music.' },
  { id: 'sketchbook', name: 'Sketchbook', group: 'connect', does: '{She} draws what {she} sees to show it to someone.', because: 'Because you made or talked about something to look at.' },
  { id: 'journal', name: 'Journal', group: 'connect', does: '{She} writes the days down so they can be shared later.', because: 'Because you wrote something down, or told {him} about writing.' },
  { id: 'porch-lights', name: 'Porch lights', group: 'connect', does: 'A string of lights over the door, so people know someone lives here.', because: 'Because you did three reflections in one week.' },
  { id: 'kite', name: 'Kite', group: 'connect', does: 'Playing on the beach is how {she} meets people.', because: 'Because you did something fun, or told {him} about it.' },
];

export function planetItemById(id: string): PlanetItem | undefined { return PLANET_ITEMS.find(i => i.id === id); }
/** The theme_id stored on a planet item's row (the column is required; these items have no call theme of their own). */
export const PLANET_THEME_ID = 'planet';
