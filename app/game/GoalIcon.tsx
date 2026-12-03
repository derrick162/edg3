/**
 * Goal icons (2026-12-03): Derrick's brushed silver and muted copper set, cut from the sheets in design/icons (export-icons.py)
 * into public/game/art/icons (transparent 96 x 96 PNGs, shown at 24 px). Mapped by goal id, never by the label, so
 * copy changes and reordering do not break it. Goals without a custom icon keep their emoji.
 */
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
};
/** The notebook with a checkmark: the All goals list. */
export const ALL_GOALS_ICON = '/game/art/icons/goal-all.png';

export function goalIconSrc(id: string): string | undefined { return GOAL_ICON_BY_ID[id]; }

/** A custom icon, drawn in a size x size slot, or the goal's emoji when it has none. Decorative: screen readers skip it. */
export function GoalIcon({ id, emoji, size = 24, slot = 32, emojiSize = 24 }: { id: string; emoji: string; size?: number; /** width of the column the icon sits in, so rows line up */ slot?: number; emojiSize?: number }) {
  const src = GOAL_ICON_BY_ID[id];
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
