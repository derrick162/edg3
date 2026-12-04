/**
 * Goal icons (2026-12-03): Derrick's brushed silver and muted copper set, cut from the sheets in design/icons (export-icons.py)
 * into public/game/art/icons (transparent 96 x 96 PNGs, shown at 24 px). Mapped by goal id, never by the label, so
 * copy changes and reordering do not break it. Goals and reflections without a picture of their own show their
 * category's icon until theirs is drawn.
 */
import { goalById } from '@/lib/game/onboarding';

const GOAL_ICON_BY_ID: Record<string, string> = {
  focus: '/game/art/icons/goal-focus.png',          // the hourglass: one 25-minute focus block
  grateful: '/game/art/icons/goal-grateful.png',    // the copper leaf: three things you're grateful for
  step_out: '/game/art/icons/goal-step-out.png',    // the open door with a sunrise: step outside once
  squats: '/game/art/icons/goal-squats.png',        // the squat figure: 5 squats
  put_away: '/game/art/icons/goal-put-away.png',    // the open storage box: put away one thing
  // sheet 3 (2026-12-03): the starter goals
  photo: '/game/art/icons/goal-photo.png',          // the camera: take one photo of your day
  walk: '/game/art/icons/goal-walk.png',            // the walking figure: take a walk
  teeth: '/game/art/icons/goal-teeth.png',          // the toothbrush: brush my teeth
  water: '/game/art/icons/goal-water.png',          // the tumbler: drink a glass of water
  breaths: '/game/art/icons/goal-breaths.png',      // wind lines over a leaf: take 3 deep breaths
  happy: '/game/art/icons/goal-happy.png',          // the sun with a smile: do one thing that makes me happy
  // sheet 4 (2026-12-03): more starter goals
  outside: '/game/art/icons/goal-outside.png',      // the sun behind a cloud: step outside for five minutes (photo the sky)
  sunlight: '/game/art/icons/goal-sunlight.png',    // the sun with rays: five minutes of sunlight
  one_line: '/game/art/icons/goal-one-line.png',    // the pen nib: write one line about today
  bed: '/game/art/icons/goal-bed.png',              // the bed: make my bed
  // reused from the other sheets, where the picture fits the goal
  call: '/game/art/icons/calls.png',                // the handset: take the companion's call
  out_of_bed: '/game/art/icons/refl-morning.png',   // the sun on the horizon: get out of bed (photo the view)
  get_up: '/game/art/icons/refl-morning.png',       // the same sunrise: get out of bed and open a window
  tomorrow: '/game/art/icons/cat-sleep.png',        // the moon: set goals for tomorrow before bed
  // sheets 7 to 11 (2026-12-03, afternoon): the goals people see most
  survive: '/game/art/icons/goal-survive.png',      // the shield: survive the day
  warm_drink: '/game/art/icons/goal-warm-drink.png',
  mirror: '/game/art/icons/goal-mirror.png',
  shower: '/game/art/icons/goal-shower.png',
  face: '/game/art/icons/goal-shower.png',          // the shower head doubles for wash my face
  clothes: '/game/art/icons/goal-clothes.png',
  lights_out: '/game/art/icons/goal-lights-out.png',
  phone_away_bed: '/game/art/icons/goal-phone-away.png',
  no_scroll: '/game/art/icons/goal-phone-away.png', // the phone face down doubles for no mindless scrolling
  warm_screen: '/game/art/icons/goal-warm-screen.png',
  same_wake: '/game/art/icons/goal-same-wake.png',
  long_walk: '/game/art/icons/goal-long-walk.png',
  stretch: '/game/art/icons/goal-stretch.png',
  gentle_move: '/game/art/icons/goal-stretch.png',  // the reaching figure doubles for gentle movement
  pushups: '/game/art/icons/goal-pushups.png',
  jacks: '/game/art/icons/goal-jacks.png',
  stairs: '/game/art/icons/goal-stairs.png',
  dance: '/game/art/icons/goal-song.png',
  mood_song: '/game/art/icons/goal-song.png',
  yoga: '/game/art/icons/goal-yoga.png',
  helping_hand: '/game/art/icons/goal-hands.png',
  thank_someone: '/game/art/icons/goal-hands.png',
  fond_memory: '/game/art/icons/goal-book.png',
  good_news: '/game/art/icons/goal-book.png',
  pet: '/game/art/icons/goal-pet.png',
  fold: '/game/art/icons/goal-fold.png',
  laundry: '/game/art/icons/goal-laundry.png',
  sheets: '/game/art/icons/goal-laundry.png',       // the basket doubles for the bed sheets
  dishes: '/game/art/icons/goal-dishes.png',
  phone_free_meal: '/game/art/icons/goal-dishes.png',
  meal: '/game/art/icons/goal-dishes.png',
  plants: '/game/art/icons/goal-plants.png',
  proud: '/game/art/icons/goal-proud.png',
  create: '/game/art/icons/goal-create.png',
  declutter: '/game/art/icons/cat-tidy.png',        // the broom: clean my room
  // reused (2026-12-03, evening), where an icon from the set already says the goal
  message: '/game/art/icons/calls.png',             // the handset: check in on an old friend
  gratitude_sleep: '/game/art/icons/goal-grateful.png', // the copper leaf: a gratitude list before sleeping
  dark_room: '/game/art/icons/goal-lights-out.png', // the sleeping moon: darken the room before bed
  wind_down: '/game/art/icons/goal-warm-drink.png', // the steaming mug: a 10-minute wind-down
  sit_still: '/game/art/icons/armchair.png',        // the armchair: sit still for two minutes
  learn_one: '/game/art/icons/cat-suggested.png',   // the bulb: learn one new thing
  just_be: '/game/art/icons/cat-easy.png',          // the hatching chick: just be, for one minute
};
/** The notebook with a checkmark: the All goals list. */
export const ALL_GOALS_ICON = '/game/art/icons/goal-all.png';

/** The goal's own icon; a goal still waiting for its picture (sheets 12 to 14 in design/icons/IMAGE-PROMPT.md) shows its category's icon, so no row is an emoji. */
export function goalIconSrc(id: string): string | undefined {
  const own = GOAL_ICON_BY_ID[id];
  if (own) return own;
  const cat = goalById(id)?.category;
  return cat ? CATEGORY_ICON_BY_ID[cat] : undefined;
}

/** A custom icon, drawn in a size x size slot, or the goal's emoji when it has none. Decorative: screen readers skip it. A player's own goal brings its `icon` (the one they picked). */
export function GoalIcon({ id, emoji, icon, size = 24, slot = 32, emojiSize = 24 }: { id: string; emoji: string; /** a player's own goal: the icon's path */ icon?: string; size?: number; /** width of the column the icon sits in, so rows line up */ slot?: number; emojiSize?: number }) {
  const src = icon || goalIconSrc(id);
  if (!src) return <span aria-hidden="true" style={{ fontSize: emojiSize, width: slot, textAlign: 'center', flex: 'none' }}>{emoji}</span>;
  return (
    <span aria-hidden="true" style={{ width: slot, display: 'grid', placeItems: 'center', flex: 'none' }}>
      <img src={src} alt="" aria-hidden="true" width={size} height={size} draggable={false} style={{ width: size, height: size, objectFit: 'contain', display: 'block' }} />
    </span>
  );
}

/** A small inline icon next to a label (the All goals button and heading). */
export function InlineIcon({ src, size = 24 }: { src: string; size?: number }) {
  return <img src={src} alt="" aria-hidden="true" width={size} height={size} draggable={false} style={{ width: size, height: size, objectFit: 'contain', verticalAlign: 'middle', marginRight: 8, display: 'inline-block' }} />;
}

/**
 * The rest of the set (2026-12-03, sheets 1, 2, 4, 5 and 6): the room's top bar and tabs, states and cards, the category chips.
 * Same files, same look; the names are the ones in design/icons/ICON-AUDIT.md.
 */
export const ICON = {
  /** Adventures (2026-12-03): the guide's day out, the boots of the long-walk goal */
  adventure: '/game/art/icons/goal-long-walk.png',
  energyBolt: '/game/art/icons/energy-bolt.png',   // ⚡ in the top bar
  calls: '/game/art/icons/calls.png',              // the handset: calls, Call me now, an answered call
  chat: '/game/art/icons/chat.png',                // the speech bubble
  soundOn: '/game/art/icons/sound-on.png',
  soundOff: '/game/art/icons/sound-off.png',
  microphone: '/game/art/icons/microphone.png',    // the Reflections tab (guided calls)
  checkDone: '/game/art/icons/check-done.png',     // a goal or reflection done today
  gift: '/game/art/icons/gift.png',                // the welcome gift card
  newFromCall: '/game/art/icons/new-from-call.png',// the spark: something new from a call
  windowSea: '/game/art/icons/window-sea.png',     // Look outside the window
  armchair: '/game/art/icons/armchair.png',        // Back to the chair
  callHistory: '/game/art/icons/call-history.png', // the clock with a hand pointing back
  callFailed: '/game/art/icons/call-failed.png',   // the warning triangle: did not connect, a capture that failed
  callMissed: '/game/art/icons/call-missed.png',   // the handset with a bar: a missed call
  waiting: '/game/art/icons/goal-focus.png',       // the hourglass doubles as "still working on it"
  camera: '/game/art/icons/goal-photo.png',        // the camera doubles for photos and the album
  settings: '/game/art/icons/settings.png',        // the gear
  video: '/game/art/icons/video.png',              // video capture
  cameraSwitch: '/game/art/icons/camera-switch.png',
  pause: '/game/art/icons/pause.png',              // pause daily calls
  play: '/game/art/icons/play.png',                // resume daily calls
} as const;

/** Category chips: goal categories (Suggested + the seven in lib/game/onboarding.ts) and reflection categories (lib/game/reflections.ts). */
const CATEGORY_ICON_BY_ID: Record<string, string> = {
  suggested: '/game/art/icons/cat-suggested.png',  // the light bulb
  easy: '/game/art/icons/cat-easy.png',            // the hatching egg: easy wins
  sleep: '/game/art/icons/cat-sleep.png',          // the crescent moon
  move: '/game/art/icons/goal-walk.png',           // the walking figure doubles for Exercise
  loved: '/game/art/icons/cat-loved.png',          // the heart
  presence: '/game/art/icons/cat-presence.png',    // the feather
  tidy: '/game/art/icons/cat-tidy.png',            // the broom
  mind: '/game/art/icons/cat-mind.png',            // the head with a spark
  // the four from Finch's list (2026-12-03), on icons from the set until chips of their own are drawn
  gratitude: '/game/art/icons/goal-grateful.png',  // the copper leaf
  hygiene: '/game/art/icons/goal-teeth.png',       // the toothbrush
  nutrition: '/game/art/icons/goal-dishes.png',    // fork and plate
  productivity: '/game/art/icons/goal-focus.png',  // the hourglass
  mine: '/game/art/icons/goal-one-line.png',       // the pen nib: the player's own goals
  night: '/game/art/icons/cat-sleep.png',          // reflections: the same moon
  calm: '/game/art/icons/refl-calm.png',           // three bubbles
  deep: '/game/art/icons/refl-deep.png',           // the wave
  energize: '/game/art/icons/refl-energize.png',   // the flame
  morning: '/game/art/icons/refl-morning.png',     // the sun on the horizon
  big: '/game/art/icons/refl-big.png',             // the telescope
};

/**
 * Reflection rows (2026-12-03, evening). Mapped where an icon from the set already says the reflection; the rest show
 * the icon of their first tab other than Night (so a Night list is not a column of moons) until their own pictures land
 * (sheets 15 to 20 in design/icons/IMAGE-PROMPT.md).
 */
const REFLECTION_ICON_BY_ID: Record<string, string> = {
  thoughts_dump: '/game/art/icons/goal-one-line.png',      // the pen nib
  mood_log: '/game/art/icons/goal-outside.png',            // sun behind a cloud: "if your mood were weather"
  gratitude_jar: '/game/art/icons/goal-grateful.png',      // the copper leaf
  today_learned: '/game/art/icons/cat-suggested.png',      // the bulb
  meal_time: '/game/art/icons/goal-dishes.png',            // fork and plate
  personal_mirror: '/game/art/icons/goal-mirror.png',      // the hand mirror
  deep_thoughts: '/game/art/icons/refl-deep.png',          // the wave
  daily_habits: '/game/art/icons/goal-plants.png',         // the potted sprout
  inner_voice: '/game/art/icons/goal-book.png',            // the open book
  hype_machine: '/game/art/icons/refl-energize.png',       // the flame
  fun_times: '/game/art/icons/goal-happy.png',             // the smiling sun
  observe_body: '/game/art/icons/goal-yoga.png',           // the seated figure
  morning_reflection: '/game/art/icons/refl-morning.png',  // the sun on the horizon
  sleep_reflection: '/game/art/icons/goal-lights-out.png', // the sleeping moon
  perspective: '/game/art/icons/refl-big.png',             // the telescope
  loving_kindness: '/game/art/icons/cat-loved.png',        // the heart
  loved_one_compassion: '/game/art/icons/goal-hands.png',  // the handshake
  triggers: '/game/art/icons/goal-same-wake.png',          // the alarm clock
};

export function reflectionIconSrc(id: string, categories: string[]): string | undefined {
  const own = REFLECTION_ICON_BY_ID[id];
  if (own) return own;
  const cat = categories.find(c => c !== 'night') ?? categories[0];
  return cat ? CATEGORY_ICON_BY_ID[cat] : undefined;
}

/** One icon from the set, inline, decorative. */
export function Icon({ src, size = 24, style }: { src: string; size?: number; style?: React.CSSProperties }) {
  return <img src={src} alt="" aria-hidden="true" width={size} height={size} draggable={false} style={{ width: size, height: size, objectFit: 'contain', display: 'block', flex: 'none', ...style }} />;
}

/** An icon beside a label, lined up on the middle (buttons and sheet titles). */
export function Label({ icon, size = 20, gap = 7, children }: { icon: string; size?: number; gap?: number; children: React.ReactNode }) {
  return <span style={{ display: 'inline-flex', alignItems: 'center', gap, verticalAlign: 'middle' }}><Icon src={icon} size={size} />{children}</span>;
}

/** A category chip's label: its icon at 14 px, or its emoji when it has none. */
export function ChipLabel({ id, emoji, children }: { id: string; emoji: string; children: React.ReactNode }) {
  const src = CATEGORY_ICON_BY_ID[id];
  if (!src) return <>{emoji} {children}</>;
  return <Label icon={src} size={15} gap={6}>{children}</Label>;
}

/** A row of the energy breakdown: the goal's icon, the gift, the microphone for a reflection; the emoji where no icon exists (pond, letters, milestones, adjustments). */
export function LedgerIcon({ kind, goalId, icon, emoji, size = 24 }: { kind?: string; goalId?: string; /** a player's own goal: the icon they picked */ icon?: string; emoji: string; size?: number }) {
  const src = icon || (kind === 'goal' && goalId ? goalIconSrc(goalId) : kind === 'gift' ? ICON.gift : kind === 'reflection' ? ICON.microphone : kind === 'adventure' ? goalIconSrc('long_walk') : undefined);
  if (!src) return <span aria-hidden="true" style={{ fontSize: size * 0.75, width: size, textAlign: 'center', flex: 'none' }}>{emoji}</span>;
  return <Icon src={src} size={size} />;
}

/** The energy bolt inline in a line of text ("+3 ⚡" becomes +3 and the bolt). */
export function Bolt({ size = 14 }: { size?: number }) {
  return <Icon src={ICON.energyBolt} size={size} style={{ display: 'inline-block', verticalAlign: '-0.15em', marginLeft: 3 }} />;
}

/** The "done today" mark on a goal or reflection row: the silver disc with a copper check. */
export function DoneMark() {
  return <span aria-hidden="true" style={{ width: 36, height: 36, display: 'grid', placeItems: 'center', flex: 'none' }}><Icon src={ICON.checkDone} size={32} /></span>;
}
