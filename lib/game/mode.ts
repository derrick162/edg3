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
 * The room's first guide, Orbit (Derrick, 2026-12-03: "Orbit is the guide"). Vinyl joins as a second choice once his
 * room clips are in (`ROOM_GUIDE_IDS` below); until then everyone starts with Orbit. The town kept its pick-a-companion setup.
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
/** The room's songs (Derrick's own, made with Suno). The first plays from the start; the rest open with the "Unlock new
 * music" milestone (day 3 or 15 energy) and are picked in Settings. The pick is kept on the device. */
export const ROOM_TRACKS: ReadonlyArray<{ id: string; title: string; src: string; locked: boolean }> = [
  { id: 'waves', title: 'Alien Ocean Waves', src: ROOM_MUSIC, locked: false },
  { id: 'waves2', title: 'Alien Ocean Waves II', src: '/game/room/music-2.mp3', locked: true },
];
/** the song that plays: the player's pick when it is open to them, else the first */
export function trackFor(id: string | null | undefined, unlocked: boolean) {
  const t = ROOM_TRACKS.find(x => x.id === id);
  return t && (!t.locked || unlocked) ? t : ROOM_TRACKS[0];
}
export const ROOM_VIDEO = { home: '/game/room/home.mp4', walk: '/game/room/window-walk.mp4', window: '/game/room/window.mp4', adventure: '/game/room/adventure.mp4', adventurePoster: '/game/room/adventure.jpg', poster: '/game/room/home.jpg' } as const;
export type RoomVideoSet = { home: string; poster: string; walk: string; window: string; adventure: string; adventurePoster: string };

/**
 * Each guide's own room clips (Derrick, 2026-12-03: players may pick Vinyl as their guide). A clip a guide does not have
 * yet falls back to Orbit's. `ready` means all of the guide's own clips are in: only then do new players see them at sign-up.
 * Vinyl: all four in (2026-12-03), so he is offered at sign-up.
 * `byType`: an adventure with its own clip (Derrick, 2026-12-03: Orbit's walk through the glowing forest); any other
 * adventure plays the guide's shore walk.
 */
type AdventureClip = { src: string; poster: string };
const GUIDE_ROOMS: Record<string, { ready: boolean; clips: Partial<RoomVideoSet>; byType?: Record<string, AdventureClip> }> = {
  a04: { ready: true, clips: ROOM_VIDEO, byType: { forest: { src: '/game/room/adventure-forest.mp4', poster: '/game/room/adventure-forest.jpg' } } },   // Orbit
  a01: { ready: true, clips: { home: '/game/room/vinyl/home.mp4', poster: '/game/room/vinyl/home.jpg', walk: '/game/room/vinyl/window-walk.mp4', window: '/game/room/vinyl/window.mp4', adventure: '/game/room/vinyl/adventure.mp4', adventurePoster: '/game/room/vinyl/adventure.jpg' }, byType: { forest: { src: '/game/room/vinyl/adventure-forest.mp4', poster: '/game/room/vinyl/adventure-forest.jpg' } } },   // Vinyl
};
/** The clip for one adventure: its own clip for this guide when there is one, else the guide's shore walk. */
export function adventureClipFor(avatarId: string | null | undefined, typeId: string | null | undefined): AdventureClip {
  const own = avatarId && typeId ? GUIDE_ROOMS[avatarId]?.byType?.[typeId] : undefined;
  if (own) return own;
  const rv = roomVideoFor(avatarId);
  return { src: rv.adventure, poster: rv.adventurePoster };
}
export function roomVideoFor(avatarId: string | null | undefined): RoomVideoSet {
  return { ...ROOM_VIDEO, ...((avatarId && GUIDE_ROOMS[avatarId]?.clips) || {}) };
}
/** The guides a new player can pick in the room, Orbit first. */
export const ROOM_GUIDE_IDS: readonly string[] = Object.keys(GUIDE_ROOMS).filter(id => GUIDE_ROOMS[id].ready).sort((x, y) => (x === GUIDE_AVATAR_ID ? -1 : y === GUIDE_AVATAR_ID ? 1 : 0));
export function guideReady(avatarId: string): boolean { return !!GUIDE_ROOMS[avatarId]?.ready; }
