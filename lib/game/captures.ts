/**
 * Edg3 Game — camera captures (photos + short videos) players take for quests.
 *
 * First slice = the capability: capture in the browser, save encrypted per player, list and view
 * your own captures. Reviewing a capture against a quest ("drink water", "eat vegetables") and
 * auto-completing it is a later step; every capture starts as status 'saved'.
 *
 * Pure rules live here (unit-tested); the browser wiring is in app/game/CapturePanel.tsx and the
 * routes in app/api/game/captures.
 */
export type CaptureKind = 'photo' | 'video';

export const CAPTURE_LIMITS = {
  photoMaxBytes: 4 * 1024 * 1024,   // a 1280×720 JPEG is ~150–400 KB; 4 MB leaves room for a phone's full-res fallback
  videoMaxBytes: 20 * 1024 * 1024,  // 20 s of 720p webm/mp4 is 3–8 MB
  videoMaxSeconds: 20,
  noteMaxChars: 200,
} as const;

export const PHOTO_MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const VIDEO_MIMES = ['video/webm', 'video/mp4', 'video/quicktime'] as const;

/** The bare MIME type without codec parameters ("video/webm;codecs=vp9" → "video/webm"). */
export function baseMime(contentType: string | null | undefined): string {
  return (contentType ?? '').split(';')[0].trim().toLowerCase();
}

export type CaptureCheck = { ok: true; kind: CaptureKind; mime: string } | { ok: false; error: string };

/** Validate what the browser is about to save: kind, MIME, size and (for video) duration. */
export function validateCapture(kind: string, contentType: string | null | undefined, size: number, durationMs: number | null): CaptureCheck {
  const mime = baseMime(contentType);
  if (kind !== 'photo' && kind !== 'video') return { ok: false, error: 'kind must be photo or video' };
  if (!Number.isFinite(size) || size <= 0) return { ok: false, error: 'Empty capture' };
  if (kind === 'photo') {
    if (!(PHOTO_MIMES as readonly string[]).includes(mime)) return { ok: false, error: `Unsupported photo type ${mime || '(none)'}` };
    if (size > CAPTURE_LIMITS.photoMaxBytes) return { ok: false, error: 'Photo is too large (4 MB max)' };
    return { ok: true, kind, mime };
  }
  if (!(VIDEO_MIMES as readonly string[]).includes(mime)) return { ok: false, error: `Unsupported video type ${mime || '(none)'}` };
  if (size > CAPTURE_LIMITS.videoMaxBytes) return { ok: false, error: 'Video is too large (20 MB max)' };
  if (durationMs != null && durationMs > (CAPTURE_LIMITS.videoMaxSeconds + 1) * 1000) return { ok: false, error: `Video is too long (${CAPTURE_LIMITS.videoMaxSeconds} s max)` };
  return { ok: true, kind, mime };
}

/** A short caption the player typed; trimmed and capped. */
export function cleanNote(note: string | null | undefined): string | null {
  const t = (note ?? '').replace(/\s+/g, ' ').trim();
  return t ? t.slice(0, CAPTURE_LIMITS.noteMaxChars) : null;
}
