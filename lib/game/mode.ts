/**
 * Zone3 — which experience the app runs (Derrick, 2026-12-03): the quiet room, or the walkable town.
 *
 * The town (plaza, pond, garden, tree, mailbox, harbour, storage, 3D Home) is parked, not deleted: set
 * NEXT_PUBLIC_ZONE3_TOWN=1 at build time to bring it back. Without it the whole experience is the room: the companion
 * in their chair by the window, today's goals, reflections, the daily call and energy. Same accounts, same data, same
 * APIs; items from calls arrive in the room instead of on the lawn.
 *
 * Read on both sides (the client bundle inlines NEXT_PUBLIC_ vars at build time; the server reads the env at runtime).
 */
export function homeOnly(): boolean { return process.env.NEXT_PUBLIC_ZONE3_TOWN !== '1'; }

/**
 * The room starts everyone with one guide, Orbit (Derrick, 2026-12-03: "Orbit is the guide"; a companion of the player's own
 * comes later, once the guide knows them). The town kept its pick-a-companion setup.
 */
export const GUIDE_AVATAR_ID = 'a04';
/** What the player calls the character at their side: their guide in the room, their companion in the town. */
export function roleWord(): 'guide' | 'companion' { return homeOnly() ? 'guide' : 'companion'; }

/** Pick the wording for the experience that is running: the town's text, or the room's. */
export function place(town: string, room: string): string { return homeOnly() ? room : town; }

/**
 * The room's clips (portrait, silent). `home` loops in the chair; "Look outside the window" plays `walk` once (she gets up
 * and goes to the glass) and then loops `window`. A missing clip is skipped (walk) or falls back to the chair (window).
 */
/**
 * Background music for the room: Derrick's own track "Alien Ocean Waves" (his composition, 2026-12-03; re-encoded to
 * 96 kbps stereo, cover art and tags stripped). The room plays it on a loop while sound is on and ducks it under the
 * guide's voice. Only music Derrick made or licensed goes here (the repo is public). No file, no music.
 */
export const ROOM_MUSIC = '/game/room/music.mp3';
export const ROOM_VIDEO = { home: '/game/room/home.mp4', walk: '/game/room/window-walk.mp4', window: '/game/room/window.mp4', adventure: '/game/room/adventure.mp4', adventurePoster: '/game/room/adventure.jpg', poster: '/game/room/home.jpg' } as const;
