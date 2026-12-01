/**
 * Edg3 Game — small pure image helpers with no native dependencies:
 *  - stripImageMetadata: drop EXIF / XMP / comments (location, device, time) before a photo is sent anywhere
 *  - inspectPng: decode an 8-bit RGBA (or grey+alpha) PNG far enough to prove it has a transparent
 *    background AND a visible subject, which is what "the generated asset is usable" means
 */
import { inflateSync, deflateSync } from 'node:zlib';

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_META_CHUNKS = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME']);

export function isPng(b: Buffer): boolean { return b.length > 8 && b.subarray(0, 8).equals(PNG_SIG); }
export function isJpeg(b: Buffer): boolean { return b.length > 4 && b[0] === 0xff && b[1] === 0xd8; }

/** Remove metadata segments. JPEG: APP1–APP13 / APP15 and COM (keeps APP0 JFIF + APP14 Adobe, which affect decoding). PNG: text/EXIF/time chunks. Others: unchanged. */
export function stripImageMetadata(bytes: Buffer): Buffer {
  if (isJpeg(bytes)) {
    const out: Buffer[] = [bytes.subarray(0, 2)];
    let i = 2;
    while (i + 4 <= bytes.length) {
      if (bytes[i] !== 0xff) break; // not a marker: give up and copy the rest
      const marker = bytes[i + 1];
      if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { out.push(bytes.subarray(i, i + 2)); i += 2; continue; }
      if (marker === 0xda) { out.push(bytes.subarray(i)); return Buffer.concat(out); } // SOS: entropy-coded data to the end
      const len = bytes.readUInt16BE(i + 2);
      const seg = bytes.subarray(i, i + 2 + len);
      const isApp = marker >= 0xe0 && marker <= 0xef, keep = marker === 0xe0 || marker === 0xee;
      const drop = (isApp && !keep) || marker === 0xfe;
      if (!drop) out.push(seg);
      i += 2 + len;
    }
    out.push(bytes.subarray(i));
    return Buffer.concat(out);
  }
  if (isPng(bytes)) {
    const out: Buffer[] = [bytes.subarray(0, 8)];
    let i = 8;
    while (i + 8 <= bytes.length) {
      const len = bytes.readUInt32BE(i), type = bytes.toString('ascii', i + 4, i + 8);
      const chunk = bytes.subarray(i, i + 12 + len);
      if (!PNG_META_CHUNKS.has(type)) out.push(chunk);
      i += 12 + len;
      if (type === 'IEND') break;
    }
    return Buffer.concat(out);
  }
  return bytes;
}

export interface PngReport {
  width: number; height: number;
  /** Fraction of pixels with alpha < 16 (background) and > 200 (solid subject). */
  transparentFraction: number; opaqueFraction: number;
  /** Bounding box of the solid pixels, as fractions of the image (null when none). */
  subjectBox: { x0: number; y0: number; x1: number; y1: number } | null;
}

/** Decode an 8-bit, non-interlaced RGBA / grey+alpha PNG and measure its alpha. Throws on anything else. */
export function inspectPng(bytes: Buffer): PngReport {
  if (!isPng(bytes)) throw new Error('not a PNG');
  let width = 0, height = 0, depth = 0, colorType = -1, interlace = 0;
  const idat: Buffer[] = [];
  let i = 8;
  while (i + 8 <= bytes.length) {
    const len = bytes.readUInt32BE(i), type = bytes.toString('ascii', i + 4, i + 8), data = bytes.subarray(i + 8, i + 8 + len);
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); depth = data[8]; colorType = data[9]; interlace = data[12]; }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    i += 12 + len;
  }
  if (!width || !height) throw new Error('PNG without IHDR');
  if (depth !== 8 || interlace !== 0) throw new Error(`unsupported PNG (depth ${depth}, interlace ${interlace})`);
  const bpp = colorType === 6 ? 4 : colorType === 4 ? 2 : 0;
  if (!bpp) throw new Error('PNG has no alpha channel');
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  if (raw.length < (stride + 1) * height) throw new Error('PNG data is truncated');
  let prev = Buffer.alloc(stride), transparent = 0, opaque = 0;
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let k = 0; k < stride; k++) {
      const a = k >= bpp ? line[k - bpp] : 0, b = prev[k], c = k >= bpp ? prev[k - bpp] : 0;
      let v = line[k];
      if (filter === 1) v += a; else if (filter === 2) v += b; else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      line[k] = v & 0xff;
    }
    for (let x = 0; x < width; x++) {
      const alpha = line[x * bpp + bpp - 1];
      if (alpha < 16) transparent++;
      else if (alpha > 200) { opaque++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    prev = line;
  }
  const n = width * height;
  return {
    width, height, transparentFraction: transparent / n, opaqueFraction: opaque / n,
    subjectBox: x1 >= 0 ? { x0: x0 / width, y0: y0 / height, x1: (x1 + 1) / width, y1: (y1 + 1) / height } : null,
  };
}

/** "Usable game asset": real transparency around a subject that is actually there. */
export function isUsableCutout(r: PngReport): { ok: true } | { ok: false; reason: string } {
  if (r.transparentFraction < 0.05) return { ok: false, reason: 'no transparent background' };
  if (r.opaqueFraction < 0.02 || !r.subjectBox) return { ok: false, reason: 'no visible subject' };
  return { ok: true };
}

// ── minimal encoder (RGBA, 8-bit, filter 0): tests and the dev-only simulate route ──
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf: Buffer): number { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
/** Encode RGBA pixels (width*height*4 bytes) as a PNG. */
export function encodePngRgba(width: number, height: number, rgba: Uint8Array, textChunks: Array<[string, string]> = []): Buffer {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) { raw[y * (width * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1); }
  const parts = [PNG_SIG, chunk('IHDR', ihdr)];
  for (const [k, v] of textChunks) parts.push(chunk('tEXt', Buffer.concat([Buffer.from(k, 'latin1'), Buffer.alloc(1), Buffer.from(v, 'latin1')])));
  parts.push(chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}
