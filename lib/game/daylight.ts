/**
 * Zone3 — time of day. The town and the living-room window follow the player's local clock (the
 * device's time zone, which is where they are), blending between a few lighting keyframes across
 * the day. Pure, client-safe; `?hour=14.5` on the game URL overrides the clock for checks.
 */

export interface Daylight {
  /** 0–24 */
  hour: number;
  phase: 'night' | 'dawn' | 'day' | 'golden' | 'dusk';
  sky: number; fogNear: number; fogFar: number;
  hemiSky: number; hemiGround: number; hemi: number;
  sun: number; sunIntensity: number; sunHeight: number;
  stars: number;
  /** lamps and window glow: 1 at night, ~0.15 in full daylight */
  lamps: number;
  /** the Home window backdrop palette */
  window: { sky: [string, string, string, string]; ridges: [string, string, string, string]; mist: string; glint: string; lights: boolean; light: number; lightIntensity: number };
}

type Key = Omit<Daylight, 'hour' | 'phase'> & { at: number; phase: Daylight['phase'] };

const K: Key[] = [
  { at: 0, phase: 'night', sky: 0x0b1026, fogNear: 16, fogFar: 34, hemiSky: 0x5b6fc9, hemiGround: 0x141a2e, hemi: 1.7, sun: 0xa3b4ff, sunIntensity: 1.5, sunHeight: 12, stars: 0.8, lamps: 1,
    window: { sky: ['#1b2a4a', '#3a5a86', '#6d8cb0', '#8aa5c4'], ridges: ['#4c6a92', '#3b5478', '#2a3f5d', '#1d2d44'], mist: '170,190,215', glint: 'rgba(120,150,180,0.5)', lights: true, light: 0x7fa3d8, lightIntensity: 2.0 } },
  { at: 5, phase: 'night', sky: 0x0b1026, fogNear: 16, fogFar: 34, hemiSky: 0x5b6fc9, hemiGround: 0x141a2e, hemi: 1.7, sun: 0xa3b4ff, sunIntensity: 1.5, sunHeight: 12, stars: 0.8, lamps: 1,
    window: { sky: ['#1b2a4a', '#3a5a86', '#6d8cb0', '#8aa5c4'], ridges: ['#4c6a92', '#3b5478', '#2a3f5d', '#1d2d44'], mist: '170,190,215', glint: 'rgba(120,150,180,0.5)', lights: true, light: 0x7fa3d8, lightIntensity: 2.0 } },
  { at: 6.5, phase: 'dawn', sky: 0x4a4f82, fogNear: 18, fogFar: 40, hemiSky: 0xa39bd6, hemiGround: 0x2e2a3c, hemi: 1.9, sun: 0xffb48c, sunIntensity: 1.8, sunHeight: 6, stars: 0.15, lamps: 0.6,
    window: { sky: ['#3d3f7a', '#8a6f9c', '#e8a07a', '#f6c89a'], ridges: ['#6a5a86', '#4f4a74', '#3a3a5e', '#2a2a48'], mist: '240,200,180', glint: 'rgba(255,200,160,0.5)', lights: false, light: 0xffc49a, lightIntensity: 2.2 } },
  { at: 9, phase: 'day', sky: 0x8ec5ff, fogNear: 22, fogFar: 48, hemiSky: 0xd6e8ff, hemiGround: 0x4b5c3a, hemi: 2.4, sun: 0xfff3dc, sunIntensity: 2.8, sunHeight: 16, stars: 0, lamps: 0.15,
    window: { sky: ['#4f93e6', '#8cc2ff', '#bfe0ff', '#dcefff'], ridges: ['#5e8f6a', '#4a7a58', '#3b6448', '#2f5239'], mist: '220,235,255', glint: 'rgba(255,255,255,0.6)', lights: false, light: 0xfff2dc, lightIntensity: 3.0 } },
  { at: 16.5, phase: 'day', sky: 0x8ec5ff, fogNear: 22, fogFar: 48, hemiSky: 0xd6e8ff, hemiGround: 0x4b5c3a, hemi: 2.4, sun: 0xfff3dc, sunIntensity: 2.8, sunHeight: 16, stars: 0, lamps: 0.15,
    window: { sky: ['#4f93e6', '#8cc2ff', '#bfe0ff', '#dcefff'], ridges: ['#5e8f6a', '#4a7a58', '#3b6448', '#2f5239'], mist: '220,235,255', glint: 'rgba(255,255,255,0.6)', lights: false, light: 0xfff2dc, lightIntensity: 3.0 } },
  { at: 18, phase: 'golden', sky: 0xf2a86a, fogNear: 20, fogFar: 44, hemiSky: 0xffd6a8, hemiGround: 0x43362a, hemi: 2.0, sun: 0xffb072, sunIntensity: 2.3, sunHeight: 5, stars: 0, lamps: 0.45,
    window: { sky: ['#6b4f8a', '#e07a5f', '#f4a261', '#ffd29a'], ridges: ['#8a5a6e', '#6d4a62', '#4f3a52', '#3a2c42'], mist: '255,210,170', glint: 'rgba(255,220,170,0.6)', lights: false, light: 0xffb878, lightIntensity: 2.4 } },
  { at: 20, phase: 'dusk', sky: 0x2a2a60, fogNear: 17, fogFar: 36, hemiSky: 0x7f74c4, hemiGround: 0x1e1a30, hemi: 1.8, sun: 0xb79cff, sunIntensity: 1.5, sunHeight: 9, stars: 0.45, lamps: 0.9,
    window: { sky: ['#1e2250', '#3f3f86', '#7a6fb0', '#a58fc0'], ridges: ['#4f4a86', '#3d3a6e', '#2c2a52', '#1e1c3c'], mist: '190,180,220', glint: 'rgba(170,150,210,0.5)', lights: true, light: 0x9a8fe0, lightIntensity: 2.0 } },
  { at: 22, phase: 'night', sky: 0x0b1026, fogNear: 16, fogFar: 34, hemiSky: 0x5b6fc9, hemiGround: 0x141a2e, hemi: 1.7, sun: 0xa3b4ff, sunIntensity: 1.5, sunHeight: 12, stars: 0.8, lamps: 1,
    window: { sky: ['#1b2a4a', '#3a5a86', '#6d8cb0', '#8aa5c4'], ridges: ['#4c6a92', '#3b5478', '#2a3f5d', '#1d2d44'], mist: '170,190,215', glint: 'rgba(120,150,180,0.5)', lights: true, light: 0x7fa3d8, lightIntensity: 2.0 } },
  { at: 24, phase: 'night', sky: 0x0b1026, fogNear: 16, fogFar: 34, hemiSky: 0x5b6fc9, hemiGround: 0x141a2e, hemi: 1.7, sun: 0xa3b4ff, sunIntensity: 1.5, sunHeight: 12, stars: 0.8, lamps: 1,
    window: { sky: ['#1b2a4a', '#3a5a86', '#6d8cb0', '#8aa5c4'], ridges: ['#4c6a92', '#3b5478', '#2a3f5d', '#1d2d44'], mist: '170,190,215', glint: 'rgba(120,150,180,0.5)', lights: true, light: 0x7fa3d8, lightIntensity: 2.0 } },
];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function lerpHex(a: number, b: number, t: number): number {
  const r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, t)), g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t)), bl = Math.round(lerp(a & 255, b & 255, t));
  return (r << 16) | (g << 8) | bl;
}
function lerpCss(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  return '#' + lerpHex(pa, pb, t).toString(16).padStart(6, '0');
}
function lerpRgbTriplet(a: string, b: string, t: number): string {
  const pa = a.split(',').map(Number), pb = b.split(',').map(Number);
  return pa.map((v, i) => Math.round(lerp(v, pb[i], t))).join(',');
}

/** Lighting for a local hour (0–24, fractional). Blends between the nearest keyframes. */
export function daylight(hour: number): Daylight {
  const h = ((hour % 24) + 24) % 24;
  let i = 0; while (i < K.length - 2 && K[i + 1].at <= h) i++;
  const a = K[i], b = K[i + 1]; const t = Math.min(1, Math.max(0, (h - a.at) / (b.at - a.at)));
  const n = (x: number, y: number) => lerp(x, y, t), c = (x: number, y: number) => lerpHex(x, y, t);
  const phase = t < 0.5 ? a.phase : b.phase;
  return {
    hour: h, phase,
    sky: c(a.sky, b.sky), fogNear: n(a.fogNear, b.fogNear), fogFar: n(a.fogFar, b.fogFar),
    hemiSky: c(a.hemiSky, b.hemiSky), hemiGround: c(a.hemiGround, b.hemiGround), hemi: n(a.hemi, b.hemi),
    sun: c(a.sun, b.sun), sunIntensity: n(a.sunIntensity, b.sunIntensity), sunHeight: n(a.sunHeight, b.sunHeight),
    stars: n(a.stars, b.stars), lamps: n(a.lamps, b.lamps),
    window: {
      sky: a.window.sky.map((s, k) => lerpCss(s, b.window.sky[k], t)) as Daylight['window']['sky'],
      ridges: a.window.ridges.map((s, k) => lerpCss(s, b.window.ridges[k], t)) as Daylight['window']['ridges'],
      mist: lerpRgbTriplet(a.window.mist, b.window.mist, t), glint: t < 0.5 ? a.window.glint : b.window.glint,
      lights: t < 0.5 ? a.window.lights : b.window.lights, light: c(a.window.light, b.window.light), lightIntensity: n(a.window.lightIntensity, b.window.lightIntensity),
    },
  };
}

/** The player's local hour from the device clock (fractional); `?hour=` overrides it for checks. */
export function localHour(): number {
  if (typeof window !== 'undefined') {
    const o = new URLSearchParams(window.location.search).get('hour');
    if (o !== null && o !== '' && Number.isFinite(Number(o))) return Number(o);
  }
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60;
}
