/**
 * Zone3 (2026-12-03): the icons a player can put on a goal of their own. Every key is a file in public/game/art/icons
 * (Derrick's brushed silver and copper set, 96 x 96); the label is what the picker reads out. Pure: shared by the
 * server (validation) and the Add-a-goal screen (the grid). Order is the order of the grid: everyday things first.
 */
export const CUSTOM_GOAL_ICONS: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'goal-all', label: 'notebook' }, { key: 'goal-focus', label: 'hourglass' }, { key: 'goal-one-line', label: 'pen' }, { key: 'goal-book', label: 'book' },
  { key: 'cat-suggested', label: 'light bulb' }, { key: 'goal-create', label: 'paint' }, { key: 'goal-photo', label: 'camera' }, { key: 'goal-song', label: 'music' },
  { key: 'goal-water', label: 'glass of water' }, { key: 'goal-warm-drink', label: 'warm drink' }, { key: 'goal-dishes', label: 'plate' }, { key: 'goal-plants', label: 'plant' },
  { key: 'goal-teeth', label: 'toothbrush' }, { key: 'goal-shower', label: 'shower' }, { key: 'goal-mirror', label: 'mirror' }, { key: 'goal-clothes', label: 'clothes' },
  { key: 'goal-bed', label: 'bed' }, { key: 'goal-lights-out', label: 'sleeping moon' }, { key: 'cat-sleep', label: 'moon' }, { key: 'goal-same-wake', label: 'alarm clock' },
  { key: 'goal-phone-away', label: 'phone face down' }, { key: 'goal-warm-screen', label: 'warm screen' }, { key: 'armchair', label: 'armchair' }, { key: 'goal-breaths', label: 'deep breath' },
  { key: 'goal-walk', label: 'walk' }, { key: 'goal-long-walk', label: 'long walk' }, { key: 'goal-stretch', label: 'stretch' }, { key: 'goal-yoga', label: 'yoga' },
  { key: 'goal-squats', label: 'squats' }, { key: 'goal-pushups', label: 'push-ups' }, { key: 'goal-jacks', label: 'jumping jacks' }, { key: 'goal-stairs', label: 'stairs' },
  { key: 'goal-step-out', label: 'open door' }, { key: 'goal-outside', label: 'sun and cloud' }, { key: 'goal-sunlight', label: 'sun' }, { key: 'refl-morning', label: 'sunrise' },
  { key: 'goal-grateful', label: 'copper leaf' }, { key: 'goal-happy', label: 'smiling sun' }, { key: 'goal-proud', label: 'medal' }, { key: 'goal-survive', label: 'shield' },
  { key: 'cat-loved', label: 'heart' }, { key: 'goal-hands', label: 'handshake' }, { key: 'goal-pet', label: 'paw' }, { key: 'calls', label: 'handset' },
  { key: 'goal-fold', label: 'folded clothes' }, { key: 'goal-laundry', label: 'laundry basket' }, { key: 'goal-put-away', label: 'storage box' }, { key: 'cat-tidy', label: 'broom' },
  { key: 'cat-mind', label: 'spark of thought' }, { key: 'cat-presence', label: 'feather' }, { key: 'refl-calm', label: 'bubbles' }, { key: 'refl-deep', label: 'wave' },
  { key: 'refl-energize', label: 'flame' }, { key: 'refl-big', label: 'telescope' }, { key: 'cat-easy', label: 'hatching chick' }, { key: 'gift', label: 'gift' },
  { key: 'window-sea', label: 'window' }, { key: 'microphone', label: 'microphone' }, { key: 'video', label: 'video' }, { key: 'settings', label: 'gear' },
];

export const CUSTOM_GOAL_ICON_KEYS: ReadonlySet<string> = new Set(CUSTOM_GOAL_ICONS.map(i => i.key));

/** The icon's path on the site, or undefined for a key that is not in the set. */
export function customGoalIconSrc(key: string): string | undefined {
  return CUSTOM_GOAL_ICON_KEYS.has(key) ? `/game/art/icons/${key}.png` : undefined;
}
