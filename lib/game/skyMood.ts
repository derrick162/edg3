/**
 * Zone3 — today's sky. Every answered call changes the town's weather for the rest of that local day, so a call
 * always leaves a visible mark even when the theme's items are all found already (founder feedback 2026-12-02:
 * a gratitude call about the weather, going outside and a friend changed nothing).
 *
 * Founder follow-up the same day: the sky should change only when the player talks about the weather or the
 * sky; other calls change something else in town (see `applyGameCallOutcome`). So the mood now comes from
 * `weatherMood(answer)` on the server, stored per call, and shown for the rest of that call's day.
 * It tints the time-of-day lighting (`daylight()`); it never replaces it, so night stays night. Pure, client-safe.
 */
import type { Daylight } from './daylight';

export type SkyMood = 'bright' | 'starry' | 'golden';

/** Outdoors / body themes → more sun (or a clear moonlit night); quiet themes → a starry sky; the rest → warm glow. */
const MOOD_BY_THEME: Record<string, SkyMood> = {
  nature: 'bright', travel: 'bright', water: 'bright', movement: 'bright',
  stars: 'starry', reading: 'starry', writing: 'starry',
  people: 'golden', cooking: 'golden', music: 'golden', art: 'golden', making: 'golden', play: 'golden', spark: 'golden',
};

const NIGHT_SKY = /\b(stars?|starry|starlight|moon|moonlight|moonlit|night sky|clear night|milky way|northern lights|aurora)\b/i;
const GOLDEN_SKY = /\b(sunsets?|sunrises?|golden hour|dusk|dawn)\b/i;
const WEATHER = /\b(weather|sun|sunny|sunshine|sunlight|blue sky|skies|sky|clouds?|cloudy|rain|rainy|raining|drizzle|snow|snowy|snowing|breeze|breezy|windy|wind|warm (day|weather|out)|nice (day|out)|beautiful day|crisp|fresh air|mild|forecast|storm|fog|foggy)\b/i;

/** Did the player talk about the weather or the sky? Returns the sky to show, or null (then the call changes something else). */
export function weatherMood(answer: string | null | undefined): SkyMood | null {
  if (!answer) return null;
  if (NIGHT_SKY.test(answer)) return 'starry';
  if (GOLDEN_SKY.test(answer)) return 'golden';
  if (WEATHER.test(answer)) return 'bright';
  return null;
}

export function skyMoodForTheme(themeId: string | null | undefined): SkyMood {
  return (themeId && MOOD_BY_THEME[themeId]) || 'golden';
}

/** Today's mood: the newest answered call dated `today` (YYYY-MM-DD, the player's local date). Null = an ordinary sky. */
export function skyMoodToday(calls: { id: number; date: string; status: string; themeId: string | null }[], today: string): SkyMood | null {
  const latest = calls.filter(c => c.status === 'answered' && c.date === today).sort((a, b) => b.id - a.id)[0];
  return latest ? skyMoodForTheme(latest.themeId) : null;
}

/** The line the companion's town says about it (shown once after a call). */
export function skyMoodLine(mood: SkyMood, night: boolean): string {
  if (mood === 'bright') return night ? 'The night is extra clear over the town.' : 'There is a little more sunshine in town today.';
  if (mood === 'starry') return night ? 'The stars are out over the town tonight.' : 'The sky over town is unusually clear today.';
  return night ? 'The lamps in town are glowing a little warmer tonight.' : 'There is a warm glow over the town today.';
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function mix(a: number, b: number, t: number): number {
  const r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, t)), g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t)), bl = Math.round(lerp(a & 255, b & 255, t));
  return (r << 16) | (g << 8) | bl;
}

/** The time-of-day lighting with today's mood laid over it. Returns a new object; `null` returns `dl` unchanged. */
export function applySkyMood(dl: Daylight, mood: SkyMood | null): Daylight {
  if (!mood) return dl;
  const out: Daylight = { ...dl, window: { ...dl.window } };
  const night = dl.lamps > 0.7; // night and late dusk
  if (mood === 'bright') {
    // day: stronger, whiter sun, a bluer sky and a longer view; night: a bright moon and a clear sky
    out.sunIntensity = dl.sunIntensity * (night ? 1.3 : 1.35);
    out.hemi = dl.hemi * (night ? 1.25 : 1.18);
    out.sky = night ? mix(dl.sky, 0x24346e, 0.45) : mix(dl.sky, 0x9fd4ff, 0.4);
    out.sun = night ? mix(dl.sun, 0xdfe6ff, 0.5) : mix(dl.sun, 0xfffbea, 0.5);
    out.stars = Math.max(dl.stars, night ? 0.95 : dl.stars);
    out.fogFar = dl.fogFar * 1.25; out.fogNear = dl.fogNear * 1.15;
  } else if (mood === 'starry') {
    out.stars = night ? 1 : Math.max(dl.stars, dl.lamps * 0.9);
    out.sky = night ? mix(dl.sky, 0x101a44, 0.5) : mix(dl.sky, 0x84bff5, 0.25);
    out.hemi = dl.hemi * 1.1;
    out.fogFar = dl.fogFar * 1.3; out.fogNear = dl.fogNear * 1.2;
  } else {
    // golden: warmer light everywhere, lamps a touch stronger
    out.sun = mix(dl.sun, 0xffc27a, 0.45);
    out.hemiSky = mix(dl.hemiSky, 0xffd6a8, 0.3);
    out.sky = mix(dl.sky, night ? 0x3a2a50 : 0xf6c48a, night ? 0.25 : 0.3);
    out.sunIntensity = dl.sunIntensity * 1.12;
    out.lamps = Math.min(1, dl.lamps * 1.15 + 0.05);
  }
  return out;
}
