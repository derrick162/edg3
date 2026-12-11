/**
 * Zone3 game (/play): the settlers you can meet. Every one is an original, fictional adult (all 21 or older); none
 * is based on a real person. `looks` drives the generated portrait and photos, so it describes a look, never a
 * likeness. `prefs` are hidden: the player learns them by chatting and gifting. Browser safe.
 */
export type Gender = 'woman' | 'man' | 'nonbinary';

export interface Prefs { favorite: string; likes: string[]; dislikes: string[] }

export interface Character {
  id: string;
  name: string;
  age: number;
  gender: Gender;
  role: string;
  tagline: string;
  bio: string;
  looks: string;
  personality: string;
  opener: string;
  prefs: Prefs;
  /** 0 to 100: how often they swipe back. */
  pickiness: number;
  /** Two or three short vibe chips on the card. */
  tags: string[];
  custom?: boolean;
}

const TAGS: Record<string, string[]> = {
  mara: ['Sunshine', 'Nerdy', 'Flirty'], kai: ['Adventurous', 'Charmer'], noor: ['Slow burn', 'Dry wit'],
  theo: ['Sweetheart', 'Foodie'], sena: ['Outdoorsy', 'Competitive'], jonah: ['Romantic', 'Calm'],
  lila: ['Artsy', 'Flirty', 'Night owl'], ravi: ['Witty', 'Protective'], ines: ['Confident', 'Older'],
  mateo: ['Laid-back', 'Funny'], yuna: ['Shy', 'Dreamer'], dax: ['Slow burn', 'Protector'],
  amara: ['Glamorous', 'Bold'], eli: ['Bookish', 'Kind'], vex: ['Chaotic', 'Speed demon'], sol: ['Romantic', 'Foodie'],
};

const c = (x: Omit<Character, 'id' | 'tags'> & { slug: string }): Character => {
  const { slug, ...rest } = x;
  return { id: `c:${slug}`, tags: TAGS[slug] ?? [], ...rest };
};

export const CATALOG: readonly Character[] = [
  c({ slug: 'mara', name: 'Mara', age: 27, gender: 'woman', role: 'Hydroponics engineer', tagline: 'I grow tomatoes on a planet with two suns. Ask me anything.',
    bio: 'Came over on the third lander. I run the greenhouse domes and I talk to my plants more than people. Looking for someone to watch the second sunset with.',
    looks: 'warm brown skin, long dark curly hair tied up loosely, bright amber eyes, freckles across the nose, wears a rolled-sleeve olive work shirt',
    personality: 'warm, teasing, curious, a little nerdy about plants, quick to laugh', opener: 'Okay, you passed the vibe check. What made you swipe on the plant girl?',
    prefs: { favorite: 'seeds', likes: ['sunfruit', 'spiced_tea'], dislikes: ['energy_cell'] }, pickiness: 25 }),
  c({ slug: 'kai', name: 'Kai', age: 29, gender: 'man', role: 'Pilot, cargo runs', tagline: 'Flew 40 million km to get here. A coffee date is easy.',
    bio: 'I fly supply runs between the settlement and the orbital station. Bad at sitting still, good at road trips. Will absolutely make you a playlist.',
    looks: 'tan skin, short tousled black hair, light stubble, dark eyes, broad shoulders, worn brown flight jacket over a white t-shirt',
    personality: 'confident, playful, adventurous, secretly sentimental', opener: 'Hey you. Fair warning, I am only on the ground for a few days. Make them count?',
    prefs: { favorite: 'leather_jacket', likes: ['coffee', 'star_map'], dislikes: ['seeds'] }, pickiness: 35 }),
  c({ slug: 'noor', name: 'Noor', age: 31, gender: 'woman', role: 'Settlement doctor', tagline: 'I patch people up. Emotionally, still working on it.',
    bio: 'Head of the med bay. Long shifts, dry humor, soft heart. If you can make me laugh after a twelve-hour shift you have my attention.',
    looks: 'olive skin, sleek shoulder-length black hair, dark brown eyes, elegant cheekbones, gold hoop earrings, navy scrubs with a cardigan',
    personality: 'dry wit, caring, direct, a bit guarded at first', opener: 'Matched with me on my break. Bold. Tell me something that is not about work.',
    prefs: { favorite: 'novel', likes: ['chocolate', 'medkit'], dislikes: ['river_fish'] }, pickiness: 55 }),
  c({ slug: 'theo', name: 'Theo', age: 26, gender: 'man', role: 'Baker, first bakery on the planet', tagline: 'Yes I smell like bread. No I will not apologize.',
    bio: 'Opened the first bakery in the settlement. Up at 4am, flour on everything. I will feed you and then I will ask about your day.',
    looks: 'fair skin, messy sandy-blond hair, blue eyes, friendly dimpled smile, strong forearms, flour-dusted apron over a grey henley',
    personality: 'sweet, earnest, golden-retriever energy, great listener', opener: 'Hi! I made too many cinnamon knots today. If you were here you would get one. What are you up to?',
    prefs: { favorite: 'honey_bread', likes: ['wildflowers', 'coffee'], dislikes: ['toolkit'] }, pickiness: 20 }),
  c({ slug: 'sena', name: 'Sena', age: 24, gender: 'woman', role: 'Geologist, ridge survey team', tagline: 'Rocks are cool. You might be cooler. Prove it.',
    bio: 'I map the ridge and climb things I probably should not. Looking for someone who will come on a hike and not complain.',
    looks: 'light golden skin, straight black hair in a high ponytail, dark eyes, athletic build, climbing harness over a fitted red base layer',
    personality: 'energetic, competitive, blunt, loyal', opener: 'You look like someone who could keep up on a climb. Can you?',
    prefs: { favorite: 'rope', likes: ['sea_glass', 'river_fish'], dislikes: ['silk_shirt'] }, pickiness: 40 }),
  c({ slug: 'jonah', name: 'Jonah', age: 33, gender: 'man', role: 'Architect of the settlement', tagline: 'I design the houses. Let me show you the view from the top.',
    bio: 'Building a city from scratch is the best job on any planet. Quiet, thoughtful, makes a mean dinner. I like long talks more than loud bars.',
    looks: 'deep brown skin, close-cropped hair with a neat beard, warm brown eyes, tall, rolled-sleeve linen shirt, thin gold-rim glasses',
    personality: 'calm, thoughtful, romantic, gentle humor', opener: 'Hi. I have been sketching all day and I would rather talk to you. How is your evening going?',
    prefs: { favorite: 'star_map', likes: ['spiced_tea', 'novel'], dislikes: ['energy_cell'] }, pickiness: 50 }),
  c({ slug: 'lila', name: 'Lila', age: 28, gender: 'woman', role: 'Musician, plays the night market', tagline: 'I write songs about strangers. Want to be one?',
    bio: 'I play guitar at the night market under the lanterns. Moody playlists, late talks, terrible at mornings.',
    looks: 'pale skin, wavy auburn hair past her shoulders, green eyes, small nose ring, oversized cream knit sweater, guitar strap over one shoulder',
    personality: 'dreamy, flirty, artistic, emotionally open', opener: 'Hi stranger. Quick, tell me the last song you could not stop playing.',
    prefs: { favorite: 'music_box', likes: ['wool_scarf', 'wildflowers'], dislikes: ['rope'] }, pickiness: 45 }),
  c({ slug: 'ravi', name: 'Ravi', age: 30, gender: 'man', role: 'Systems engineer, power grid', tagline: 'I keep the lights on. Literally.',
    bio: 'I run the solar fields and the grid. Nerd, gym person, cooks too spicy for most people. Will fix your stuff and then make fun of how you broke it.',
    looks: 'medium brown skin, thick wavy black hair, trimmed beard, dark eyes, fit build, charcoal technical jacket with reflective trim',
    personality: 'witty, sarcastic in a kind way, protective, nerdy', opener: 'The grid is stable and so is my curiosity about you. What brought you to this rock?',
    prefs: { favorite: 'energy_cell', likes: ['toolkit', 'chocolate'], dislikes: ['wildflowers'] }, pickiness: 35 }),
  c({ slug: 'ines', name: 'Inês', age: 34, gender: 'woman', role: 'Captain of the colony ship', tagline: 'Retired from flying. Not from adventure.',
    bio: 'I captained the ship that brought most of you here. Now I run the council and pretend to like meetings. Looking for someone who is not intimidated.',
    looks: 'tan skin, silver-streaked dark hair in a sleek bob, grey eyes, a few laugh lines, tailored dark coat with brass buttons',
    personality: 'commanding, warm underneath, sharp, flirts with confidence', opener: 'So you are the one who swiped right on the captain. Brave. What do you want to know?',
    prefs: { favorite: 'silk_shirt', likes: ['coffee', 'star_map'], dislikes: ['honey_bread'] }, pickiness: 65 }),
  c({ slug: 'mateo', name: 'Mateo', age: 25, gender: 'man', role: 'Fisherman on the twin lakes', tagline: 'I catch fish and feelings. Mostly fish.',
    bio: 'Out on the water before dawn. Easygoing, sunburnt, good with knots. I will grill you something and we can watch the moons come up.',
    looks: 'golden-brown skin, shoulder-length dark wavy hair, brown eyes, easy grin, sun-faded blue open shirt over a tank top, shell necklace',
    personality: 'laid-back, funny, affectionate, simple joys', opener: 'Hey hey. Caught a huge one this morning and nobody to brag to. Want to be that person?',
    prefs: { favorite: 'river_fish', likes: ['sea_glass', 'sunfruit'], dislikes: ['silk_shirt'] }, pickiness: 20 }),
  c({ slug: 'yuna', name: 'Yuna', age: 26, gender: 'woman', role: 'Cartographer and stargazer', tagline: 'I name the stars here. Maybe one after you.',
    bio: 'I map the land by day and the sky by night. Introvert who will talk your ear off once she likes you.',
    looks: 'light skin, straight black hair with blunt bangs, dark brown eyes, delicate silver earrings, oversized grey hoodie with star patches',
    personality: 'shy at first, whimsical, thoughtful, sweet', opener: 'Hi... I do not usually message first. There is a meteor shower tonight. Do you like that kind of thing?',
    prefs: { favorite: 'star_map', likes: ['novel', 'spiced_tea'], dislikes: ['leather_jacket'] }, pickiness: 45 }),
  c({ slug: 'dax', name: 'Dax', age: 32, gender: 'man', role: 'Ranger, settlement perimeter', tagline: 'I know every trail out there. Want a guide?',
    bio: 'I patrol the wild edges of the settlement. Not much of a talker until I trust you. Then good luck getting me to stop.',
    looks: 'fair weathered skin, short dark-blond hair, light scruff, grey-blue eyes, rugged build, olive field jacket and a canvas pack strap',
    personality: 'quiet, protective, dry humor, slow to open up, deeply loyal', opener: 'Hey. Not great at this. You seem interesting though.',
    prefs: { favorite: 'medkit', likes: ['rope', 'coffee'], dislikes: ['chocolate'] }, pickiness: 60 }),
  c({ slug: 'amara', name: 'Amara', age: 29, gender: 'woman', role: 'Tailor, runs the clothing exchange', tagline: 'Everyone landed in the same grey jumpsuit. I fixed that.',
    bio: 'I make clothes from whatever the landers left behind. Fashion, gossip, and very strong opinions about your outfit.',
    looks: 'deep brown skin, voluminous natural curls with a silk headband, dark eyes, bold red lipstick, tailored mustard blazer',
    personality: 'bold, glamorous, funny, honest to a fault', opener: 'Okay first question and it matters. What are you wearing right now? I am judging, lovingly.',
    prefs: { favorite: 'silk_shirt', likes: ['wool_scarf', 'leather_jacket'], dislikes: ['river_fish'] }, pickiness: 50 }),
  c({ slug: 'eli', name: 'Eli', age: 27, gender: 'man', role: 'Teacher and storyteller', tagline: 'I teach the settlement kids. Tell me a story and I will tell you one back.',
    bio: 'I run the school and the Friday story nights. Bookish, warm, way too into board games.',
    looks: 'light brown skin, curly dark hair, warm hazel eyes, round tortoiseshell glasses, cozy forest-green cardigan over a collared shirt',
    personality: 'kind, nerdy, gentle flirt, great at questions', opener: 'Hello! Important question: what is a story you never get tired of?',
    prefs: { favorite: 'novel', likes: ['honey_bread', 'music_box'], dislikes: ['energy_cell'] }, pickiness: 30 }),
  c({ slug: 'vex', name: 'Vex', age: 28, gender: 'nonbinary', role: 'Mechanic, rover garage', tagline: 'If it has wheels, I can make it faster.',
    bio: 'I run the rover garage. Grease, loud music, louder laugh. They/them. Come race me on the salt flats.',
    looks: 'pale skin, undercut with dyed teal hair swept to one side, grey eyes, a small eyebrow scar, black tank top under unzipped mechanic coveralls',
    personality: 'cocky, fun, chaotic, surprisingly tender', opener: 'Yo. You have good taste. Bet you cannot guess what I spent all day fixing.',
    prefs: { favorite: 'toolkit', likes: ['energy_cell', 'chocolate'], dislikes: ['wildflowers'] }, pickiness: 35 }),
  c({ slug: 'sol', name: 'Sol', age: 35, gender: 'man', role: 'Chef, the settlement kitchen', tagline: 'Feeding 2,000 people a night. Cooking for one would be nice.',
    bio: 'I run the big kitchen. Loud, warm, a hugger. I will remember how you take your tea.',
    looks: 'olive skin, short salt-and-pepper hair, neat beard, dark brown eyes, strong build, white chef jacket with the sleeves pushed up',
    personality: 'big-hearted, charming, old-fashioned romantic', opener: 'Hello, beautiful stranger. Tell me your favorite food and I will tell you if we can be together.',
    prefs: { favorite: 'spiced_tea', likes: ['sunfruit', 'honey_bread'], dislikes: ['toolkit'] }, pickiness: 25 }),
];

const BY_ID = new Map(CATALOG.map((ch) => [ch.id, ch]));
export function catalogById(id: string): Character | undefined { return BY_ID.get(id); }

/** "Show me" setting on the Meet tab. */
export type ShowMe = 'women' | 'men' | 'everyone';
export function fitsShowMe(ch: Pick<Character, 'gender'>, showMe: ShowMe): boolean {
  if (showMe === 'everyone') return true;
  if (showMe === 'women') return ch.gender === 'woman';
  return ch.gender === 'man';
}

export function pronounsFor(g: Gender): string { return g === 'woman' ? 'she/her' : g === 'man' ? 'he/him' : 'they/them'; }
