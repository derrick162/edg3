import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { AVATAR_SPRITE_FILES, AVATAR_SPRITE_DIR, AVATAR_SPRITE_SIZE, AVATAR_FOOT_ANCHOR, AVATAR_SPRITE_SCALE, avatarSpriteFile, avatarSpriteUrl, hasFittedVariant, unmappedAvatars, AVATAR_VARIANT_FILES } from './avatarSprite';
import { AVATARS, avatarById } from './catalog';

function pngSize(file: string): { w: number; h: number } {
  const buf = fs.readFileSync(file);
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

describe('full-body avatar sprites', () => {
  it('every roster avatar maps to a distinct pack file that exists and is 256×256', () => {
    expect(unmappedAvatars()).toEqual([]);
    const seen = new Set<string>();
    for (const a of AVATARS) {
      const f = AVATAR_SPRITE_FILES[a.id];
      expect(seen.has(f), `${f} used twice`).toBe(false); seen.add(f);
      const abs = path.join(process.cwd(), 'public', AVATAR_SPRITE_DIR, `${f}.png`);
      expect(fs.existsSync(abs), `${a.name} (${a.id}) → ${abs}`).toBe(true);
      expect(pngSize(abs)).toEqual({ w: AVATAR_SPRITE_SIZE, h: AVATAR_SPRITE_SIZE });
    }
    expect(seen.size).toBe(20);
  });
  it('maps by character design, not position: Vinyl is vinyl.png and the renamed ones line up', () => {
    expect(avatarById('a01')?.name).toBe('Vinyl');
    expect(avatarSpriteFile('a01')).toBe('vinyl');
    expect(avatarSpriteFile('a03')).toBe('kiln');     // Kitsune
    expect(avatarSpriteFile('a05')).toBe('glide');    // Comet
    expect(avatarSpriteFile('a06')).toBe('aster');    // Bloom
    expect(avatarSpriteFile('a07')).toBe('folio');    // Lumen
    expect(avatarSpriteFile('a08')).toBe('decibel');  // Echo
    expect(avatarSpriteFile('a10')).toBe('current');  // Tide
    expect(avatarSpriteFile('a11')).toBe('marquee');  // Melody
    expect(avatarSpriteFile('a12')).toBe('moonbun');  // Biscuit
    expect(avatarSpriteFile('a13')).toBe('solstice'); // Nova
    expect(avatarSpriteFile('a14')).toBe('tag');      // Hopper
    expect(avatarSpriteFile('a15')).toBe('drift');    // Summit
    expect(avatarSpriteFile('a17')).toBe('voltage');  // Spark
    expect(avatarSpriteFile('a19')).toBe('kite');     // Breeze
    expect(avatarSpriteFile('a20')).toBe('cairn');    // Boulder
    expect(avatarSpriteUrl('a01')).toBe('/game/avatars/body/vinyl.png');
  });
  it('foot anchor and scale are the pack\'s nominal values', () => {
    expect(AVATAR_FOOT_ANCHOR).toEqual({ x: 128, y: 248 });
    expect(AVATAR_FOOT_ANCHOR.x / AVATAR_SPRITE_SIZE).toBe(0.5);
    expect(AVATAR_FOOT_ANCHOR.y / AVATAR_SPRITE_SIZE).toBe(0.96875);
    expect(AVATAR_SPRITE_SCALE).toBeGreaterThan(0.15); expect(AVATAR_SPRITE_SCALE).toBeLessThan(0.4);
  });
  it('falls back to the base sprite when no fitted variant exists, and unknown ids give null', () => {
    expect(hasFittedVariant('a01', 'av_headphones')).toBe(false);
    expect(avatarSpriteFile('a01', ['av_headphones', 'av_scarf'])).toBe('vinyl');
    expect(avatarSpriteFile('zzz')).toBeNull();
    expect(avatarSpriteUrl('zzz', ['av_scarf'])).toBeNull();
    for (const f of Object.values(AVATAR_VARIANT_FILES)) {
      expect(fs.existsSync(path.join(process.cwd(), 'public', AVATAR_SPRITE_DIR, `${f}.png`))).toBe(true);
    }
  });
});
