/**
 * Zone3 game (/play): portraits and the photos characters send in chat, made with OpenAI's image model.
 *
 * Every picture is of an original, fictional adult: the prompt says so and never names anyone. Photos are
 * safe for work: clothed, non-sexual (adult photos are not built; see specs/zone3-play.md). A chat photo is made
 * from the character's portrait as a reference image, so the same face turns up in every photo.
 * Everything degrades quietly: no key or an error leaves a drawn placeholder (portrait) or a "photo didn't come
 * through" card (chat). The key (OPENAI_API_KEY) is never logged.
 */
import type { Character } from './catalog';
import * as store from './store';

export const IMAGE_MODEL = 'gpt-image-1';
const GEN_URL = 'https://api.openai.com/v1/images/generations';
const EDIT_URL = 'https://api.openai.com/v1/images/edits';
const TIMEOUT_MS = 120_000;
export const IMAGE_MIME = 'image/jpeg';

const ALWAYS = [
  'This is an original fictional character, an adult, not based on and not resembling any real person or celebrity.',
  'Tasteful and safe for work: fully clothed, non-sexual, no nudity.',
  'No text, no captions, no watermark, no logos.',
].join(' ');

const WORLD = 'They live in a young frontier settlement on a newly colonised planet: warm lantern light, greenhouse domes, a sky with a ringed planet and two suns.';

export function portraitPrompt(ch: Pick<Character, 'age' | 'gender' | 'looks' | 'role'>): string {
  return [
    `A photorealistic dating-profile photo of a ${ch.age}-year-old ${ch.gender === 'nonbinary' ? 'nonbinary person' : ch.gender}, ${ch.role.toLowerCase()}.`,
    `Appearance: ${ch.looks}.`,
    'Natural, attractive, relaxed smile, looking at the camera, waist-up, vertical framing, shot on a phone with soft natural light and shallow depth of field.',
    WORLD,
    ALWAYS,
  ].join(' ');
}

export function chatPhotoPrompt(ch: Pick<Character, 'age' | 'gender' | 'looks'>, scene: string): string {
  return [
    `A candid photorealistic phone photo of the same person as in the reference image (a ${ch.age}-year-old ${ch.gender === 'nonbinary' ? 'nonbinary person' : ch.gender}; ${ch.looks}).`,
    `Keep their face, hair and build exactly the same. Scene: ${scene.slice(0, 300)}.`,
    'Looks like a photo they just took to text to someone they like: selfie or casual shot, natural light, vertical framing.',
    WORLD,
    ALWAYS,
  ].join(' ');
}

type Gen = (prompt: string, reference?: Buffer | null) => Promise<Buffer | null>;

export const defaultGen: Gen = async (prompt, reference) => {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    let res: Response;
    if (reference) {
      const form = new FormData();
      form.append('model', IMAGE_MODEL);
      form.append('prompt', prompt);
      form.append('size', '1024x1536');
      form.append('quality', 'medium');
      form.append('output_format', 'jpeg');
      form.append('image', new Blob([new Uint8Array(reference)], { type: 'image/jpeg' }), 'reference.jpg');
      res = await fetch(EDIT_URL, { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form, signal: ctrl.signal });
    } else {
      res = await fetch(GEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model: IMAGE_MODEL, prompt, n: 1, size: '1024x1536', quality: 'medium', output_format: 'jpeg' }),
        signal: ctrl.signal,
      });
    }
    if (!res.ok) { console.warn(`[play/images] ${res.status}: ${(await res.text()).slice(0, 200)}`); return null; }
    const json = (await res.json()) as { data?: Array<{ b64_json?: string }> };
    const b64 = json.data?.[0]?.b64_json;
    return b64 ? Buffer.from(b64, 'base64') : null;
  } catch (e) {
    console.warn('[play/images] failed', (e as Error).name);
    return null;
  } finally {
    clearTimeout(timer);
  }
};

const inFlight = new Map<string, Promise<Buffer | null>>();
function once(key: string, job: () => Promise<Buffer | null>): Promise<Buffer | null> {
  const cur = inFlight.get(key);
  if (cur) return cur;
  const p = job().finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}

/** The character's portrait: cached, else made once. Null = show the drawn placeholder. */
export async function ensurePortrait(userId: number, ch: Character, gen: Gen = defaultGen): Promise<Buffer | null> {
  if (ch.custom) {
    const cached = store.getCustomPortrait(userId, ch.id);
    if (cached) return cached;
    return once(`p|${userId}|${ch.id}`, async () => {
      const img = await gen(portraitPrompt(ch));
      if (img) store.setCustomPortrait(userId, ch.id, img);
      return img;
    });
  }
  const cached = store.getCatalogPortrait(ch.id);
  if (cached) return cached.bytes;
  return once(`p|${ch.id}`, async () => {
    const img = await gen(portraitPrompt(ch));
    if (img) store.setCatalogPortrait(ch.id, img, IMAGE_MIME);
    return img;
  });
}

/** Make the photo for a chat message that is waiting for one. Returns the bytes, or null if it failed. */
export async function ensureChatPhoto(userId: number, messageId: number, ch: Character, gen: Gen = defaultGen): Promise<Buffer | null> {
  const job = store.getPhotoJob(userId, messageId);
  if (!job) return null;
  if (job.status === 'ready' && job.photo) return job.photo;
  if (job.status !== 'pending' || !job.prompt) return null;
  return once(`m|${userId}|${messageId}`, async () => {
    const ref = await ensurePortrait(userId, ch, gen);
    const img = await gen(chatPhotoPrompt(ch, job.prompt!), ref);
    store.setPhoto(userId, messageId, img);
    return img;
  });
}

/** Drawn stand-in while a portrait is missing: the character's initial on a gradient picked from their id. */
export function placeholderSvg(name: string, id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = h % 360;
  const initial = (name.trim()[0] || '?').toUpperCase().replace(/[<>&"']/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="768" viewBox="0 0 512 768">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},55%,38%)"/><stop offset="1" stop-color="hsl(${(hue + 60) % 360},60%,18%)"/></linearGradient></defs>
<rect width="512" height="768" fill="url(#g)"/>
<circle cx="256" cy="300" r="120" fill="rgba(255,255,255,0.12)"/>
<text x="256" y="345" font-family="system-ui,sans-serif" font-size="140" font-weight="700" text-anchor="middle" fill="rgba(255,255,255,0.85)">${initial}</text>
</svg>`;
}
