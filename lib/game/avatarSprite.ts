/**
 * Edg3 Game — full-body avatar sprites (pack of 2026-12-01).
 *
 * One 256×256 RGBA standing frame per character in public/game/avatars/body. The in-world avatar
 * is this PNG, drawn from its foot anchor at the player's world position; the portraits
 * (a01…a20 / h01…h20) stay in the HUD and the picker. Files are mapped to roster ids BY DESIGN
 * (Vinyl = the teal-bomber DJ = vinyl.png), never by array position, so a saved profile keeps
 * its character.
 *
 * The pack has one view per character. Directional walk frames and fitted scarf / headphone
 * variants are separate art: when one arrives, add it to AVATAR_VARIANT_FILES keyed by avatar id
 * + equipped accessory id and the renderer swaps the whole sprite (same canvas, same anchor).
 * Until then the base sprite stays on and the earned item shows in the reveal card + inventory.
 */
import { AVATARS } from './catalog';

export const AVATAR_SPRITE_DIR = '/game/avatars/body';
export const AVATAR_SPRITE_SIZE = 256;
/** Nominal foot anchor in source pixels; (0.5, 0.96875) normalized. */
export const AVATAR_FOOT_ANCHOR = { x: 128, y: 248 } as const;
/**
 * One common display scale (source px → world px), calibrated on Vinyl against the V1 map
 * (TILE = 32): the 256 px frame renders 64 px wide, so Vinyl stands ≈1.7 tiles tall, a little
 * shorter than a lamp post and well under a doorway.
 */
export const AVATAR_SPRITE_SCALE = 0.25;

/** Roster id → pack filename (without extension), matched by character design. */
export const AVATAR_SPRITE_FILES: Record<string, string> = {
  a01: 'vinyl',    // Vinyl — teal bomber DJ, brass headphones ("Side A" in the original roster)
  a02: 'prism',    // Prism — stained-glass cloak
  a03: 'kiln',     // Kitsune — fox mask, plum blossoms, toolbelt
  a04: 'orbit',    // Orbit — violet hair, nebula spacesuit
  a05: 'glide',    // Comet — star jacket, knee pads, skates
  a06: 'aster',    // Bloom — silver hair, basket of wildflowers
  a07: 'folio',    // Lumen — moth scholar with books
  a08: 'decibel',  // Echo — orange hoodie, braid, headphones
  a09: 'patch',    // Patch — patchwork wanderer
  a10: 'current',  // Tide — sea-glass skin, iridescent raincoat
  a11: 'marquee',  // Melody — rose curls, microphone
  a12: 'moonbun',  // Biscuit — bunny chef, plaid overalls
  a13: 'solstice', // Nova — starry cloak, silver locs
  a14: 'tag',      // Hopper — graffiti frog, peace sign
  a15: 'drift',    // Summit — puffer jacket, goggles
  a16: 'facet',    // Facet — crystal tailor, golden shears
  a17: 'voltage',  // Spark — lime mohawk, chains, flames
  a18: 'morel',    // Morel — mushroom cap, moss cloak
  a19: 'kite',     // Breeze — blue turban, kites
  a20: 'cairn',    // Boulder — mossy stone giant
};

/**
 * Fitted full-body variants, `${avatarId}:${accessoryItemId}` → filename. Empty until that art
 * exists; the lookup falls back to the base sprite so nothing is ever drawn with a missing file.
 */
export const AVATAR_VARIANT_FILES: Record<string, string> = {};

/** The filename to draw for an avatar wearing the given accessory ids (first fitted match wins). */
export function avatarSpriteFile(avatarId: string, equipped: readonly string[] = []): string | null {
  for (const id of equipped) {
    const v = AVATAR_VARIANT_FILES[`${avatarId}:${id}`];
    if (v) return v;
  }
  return AVATAR_SPRITE_FILES[avatarId] ?? null;
}

export function avatarSpriteUrl(avatarId: string, equipped: readonly string[] = []): string | null {
  const f = avatarSpriteFile(avatarId, equipped);
  return f ? `${AVATAR_SPRITE_DIR}/${f}.png` : null;
}

/** True when the avatar's in-world sprite already shows the accessory (a fitted variant exists). */
export function hasFittedVariant(avatarId: string, accessoryItemId: string): boolean {
  return !!AVATAR_VARIANT_FILES[`${avatarId}:${accessoryItemId}`];
}

/** Every roster avatar has a sprite (used by the test and as a startup sanity check). */
export function unmappedAvatars(): string[] {
  return AVATARS.filter(a => !AVATAR_SPRITE_FILES[a.id]).map(a => a.id);
}
