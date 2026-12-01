/**
 * Edg3 Game — Vinyl character builder (dev tool). Builds a textured, skinned humanoid from the
 * turnaround sheet in code: hand-painted texture atlas (canvas 2D), sculpted parametric body parts
 * merged into ONE SkinnedMesh with per-vertex bone weights, a 17-bone humanoid rig, and in-place
 * Idle + Walk clips. The dev page exports it with GLTFExporter to a GLB the game can load through
 * `loadVinylRig` (front faces +z, ground-level origin, clips named Idle / Walk).
 *
 * Design standard (turnaround): curly black hair, warm complexion, soft smile + goatee, teal satin
 * bomber with gold dragon embroidery on the sleeves and back, black rib-knit collar/cuffs/hem with
 * a gold stripe, gold zipper, black tee with a vinyl-record patch, charcoal cargo pants with
 * orange zipper pulls, black-and-gold high-tops on a cream sole.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const VINYL_HEIGHT = 1.82;

// ── texture atlas ─────────────────────────────────────────────────────────────────────────────
const ATLAS = 2048;
type Rect = { x: number; y: number; w: number; h: number };
const R: Record<string, Rect> = {
  face: { x: 0, y: 0, w: 512, h: 512 },
  hair: { x: 512, y: 0, w: 512, h: 512 },
  skin: { x: 1024, y: 0, w: 256, h: 256 },
  jacket: { x: 0, y: 512, w: 1024, h: 512 },
  sleeve: { x: 1024, y: 512, w: 512, h: 512 },
  pants: { x: 0, y: 1024, w: 1024, h: 512 },
  pelvis: { x: 1024, y: 1024, w: 512, h: 512 },
  shoe: { x: 0, y: 1536, w: 1024, h: 512 },
  sole: { x: 1024, y: 1536, w: 256, h: 256 },
};

const GOLD = '#d4a84b', GOLD_DARK = '#a77d2a', TEAL = '#157f7c', TEAL_DARK = '#0d5856', TEAL_LIGHT = '#2aa39e';
const SKIN = '#d9a173', SKIN_SHADE = '#c58a5f', HAIR = '#141318', HAIR_LIGHT = '#4a4652', KNIT = '#151417', CHARCOAL = '#2c2b30', CHARCOAL_LIGHT = '#3c3b41', ORANGE = '#e8701a', CREAM = '#efe6d2';

function seeded(seed: number) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

/** Gold dragon embroidery: an S-curved scaled body, head with eye and horns, four claws, whiskers. */
function drawDragon(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, flip = false, seed = 1) {
  const rnd = seeded(seed);
  ctx.save(); ctx.translate(cx, cy); if (flip) ctx.scale(-1, 1);
  const path = new Path2D();
  const pts: Array<[number, number]> = [];
  const n = 60;
  for (let i = 0; i <= n; i++) { const t = i / n; const x = (t - 0.5) * size; const y = Math.sin(t * Math.PI * 2.2) * size * 0.18 + Math.sin(t * Math.PI * 0.9) * size * 0.06; pts.push([x, y]); }
  path.moveTo(pts[0][0], pts[0][1]); for (const [x, y] of pts.slice(1)) path.lineTo(x, y);
  const thick = size * 0.075;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = GOLD_DARK; ctx.lineWidth = thick * 1.25; ctx.stroke(path);
  ctx.strokeStyle = GOLD; ctx.lineWidth = thick; ctx.stroke(path);
  // scales: small arcs along the body
  ctx.strokeStyle = GOLD_DARK; ctx.lineWidth = Math.max(1, size * 0.006);
  for (let i = 4; i < n - 6; i += 2) { const [x, y] = pts[i]; ctx.beginPath(); ctx.arc(x, y, thick * 0.32, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke(); }
  // dorsal fins
  ctx.fillStyle = GOLD;
  for (let i = 6; i < n - 10; i += 5) { const [x, y] = pts[i]; const [x2, y2] = pts[i + 2]; ctx.beginPath(); ctx.moveTo(x, y - thick * 0.45); ctx.lineTo((x + x2) / 2, y - thick * 1.25 - rnd() * thick * 0.4); ctx.lineTo(x2, y2 - thick * 0.45); ctx.closePath(); ctx.fill(); }
  // claws
  for (const i of [14, 24, 36, 46]) { const [x, y] = pts[i]; const dir = i % 2 ? 1 : -1; ctx.strokeStyle = GOLD; ctx.lineWidth = thick * 0.4; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - size * 0.03, y + dir * thick * 1.4); ctx.stroke(); for (const k of [-1, 0, 1]) { ctx.beginPath(); ctx.moveTo(x - size * 0.03, y + dir * thick * 1.4); ctx.lineTo(x - size * 0.03 + k * thick * 0.5, y + dir * thick * 2.1); ctx.stroke(); } }
  // head
  const [hx, hy] = pts[n];
  ctx.fillStyle = GOLD; ctx.beginPath(); ctx.moveTo(hx - thick * 0.8, hy - thick); ctx.lineTo(hx + thick * 1.9, hy - thick * 0.3); ctx.lineTo(hx + thick * 1.6, hy + thick * 0.6); ctx.lineTo(hx - thick * 0.6, hy + thick * 0.9); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = thick * 0.35; for (const dy of [-1.1, -1.6]) { ctx.beginPath(); ctx.moveTo(hx, hy - thick * 0.9); ctx.lineTo(hx - thick * 0.9, hy + dy * thick); ctx.stroke(); }
  ctx.lineWidth = thick * 0.2; ctx.beginPath(); ctx.moveTo(hx + thick * 1.7, hy); ctx.quadraticCurveTo(hx + thick * 3, hy - thick * 0.4, hx + thick * 3.4, hy + thick * 0.6); ctx.stroke();
  ctx.fillStyle = '#1a1a1a'; ctx.beginPath(); ctx.arc(hx + thick * 0.7, hy - thick * 0.25, thick * 0.18, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function satinGradient(ctx: CanvasRenderingContext2D, r: Rect) {
  const g = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
  g.addColorStop(0, TEAL_LIGHT); g.addColorStop(0.35, TEAL); g.addColorStop(0.7, TEAL_DARK); g.addColorStop(1, TEAL);
  ctx.fillStyle = g; ctx.fillRect(r.x, r.y, r.w, r.h);
  // satin highlight streaks
  ctx.globalAlpha = 0.14; ctx.fillStyle = '#9fe8e2';
  for (let i = 0; i < 14; i++) { const x = r.x + (i / 14) * r.w; ctx.fillRect(x, r.y, r.w * 0.012, r.h); }
  ctx.globalAlpha = 1;
}

function knitBand(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = KNIT; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#2a282d'; for (let i = 0; i < w; i += 8) ctx.fillRect(x + i, y, 3, h);
  ctx.fillStyle = GOLD; ctx.fillRect(x, y + h * 0.42, w, h * 0.16);
}

export function paintAtlas(): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = ATLAS;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#222'; ctx.fillRect(0, 0, ATLAS, ATLAS);

  // skin swatch
  ctx.fillStyle = SKIN; ctx.fillRect(R.skin.x, R.skin.y, R.skin.w, R.skin.h);

  // face (sphere uv: front centre at u = 0.25 of the region, equator at v = 0.5)
  { const r = R.face; const fx = r.x + r.w * 0.25, eq = r.y + r.h * 0.5;
    const g = ctx.createRadialGradient(fx, eq - 40, 40, fx, eq, 300); g.addColorStop(0, '#e2ad7f'); g.addColorStop(1, SKIN_SHADE);
    ctx.fillStyle = g; ctx.fillRect(r.x, r.y, r.w, r.h);
    // brows
    ctx.strokeStyle = '#2a211c'; ctx.lineWidth = 9; ctx.lineCap = 'round';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(fx + s * 20, eq - 48); ctx.quadraticCurveTo(fx + s * 44, eq - 60, fx + s * 66, eq - 46); ctx.stroke(); }
    // eyes: almond whites, dark-brown iris, pupil, highlight, lid line
    for (const s of [-1, 1]) {
      const ex = fx + s * 42, ey = eq - 22;
      ctx.fillStyle = '#f6efe6'; ctx.beginPath(); ctx.ellipse(ex, ey, 22, 12, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4a2b17'; ctx.beginPath(); ctx.arc(ex + s * 2, ey + 1, 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#120a06'; ctx.beginPath(); ctx.arc(ex + s * 2, ey + 1, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ex + s * 5, ey - 3, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#3a2418'; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(ex, ey - 1, 23, 12, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    }
    // nose
    ctx.strokeStyle = SKIN_SHADE; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(fx - 6, eq + 4); ctx.quadraticCurveTo(fx - 14, eq + 34, fx, eq + 38); ctx.quadraticCurveTo(fx + 14, eq + 34, fx + 6, eq + 4); ctx.stroke();
    // smile + lips
    ctx.strokeStyle = '#7a3b2e'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(fx - 44, eq + 66); ctx.quadraticCurveTo(fx, eq + 96, fx + 44, eq + 66); ctx.stroke();
    ctx.strokeStyle = '#b9705c'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(fx - 38, eq + 68); ctx.quadraticCurveTo(fx, eq + 78, fx + 38, eq + 68); ctx.stroke();
    // goatee + moustache: fine dark stubble
    ctx.fillStyle = 'rgba(30,24,22,0.5)';
    const rnd = seeded(7);
    for (let i = 0; i < 300; i++) { const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * 26; const x = fx + Math.cos(a) * d * 1.0, y = eq + 116 + Math.sin(a) * d * 0.55; if (y > eq + 104 && y < eq + 132) ctx.fillRect(x, y, 2, 2); }
    for (let i = 0; i < 150; i++) { const x = fx - 34 + rnd() * 68, y = eq + 54 + rnd() * 7; if (Math.abs(x - fx) > 7) ctx.fillRect(x, y, 2, 2); }
    // cheek warmth
    ctx.fillStyle = 'rgba(220,120,90,0.18)'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(fx + s * 70, eq + 34, 28, 18, 0, 0, Math.PI * 2); ctx.fill(); }
  }

  // hair: dark base with layered curls
  { const r = R.hair; ctx.fillStyle = HAIR; ctx.fillRect(r.x, r.y, r.w, r.h);
    const rnd = seeded(3);
    for (let i = 0; i < 2600; i++) { const x = r.x + rnd() * r.w, y = r.y + rnd() * r.h, rad = 5 + rnd() * 11; ctx.strokeStyle = rnd() > 0.5 ? HAIR_LIGHT : '#0d0c10'; ctx.lineWidth = 2 + rnd() * 2; ctx.beginPath(); ctx.arc(x, y, rad, rnd() * Math.PI, rnd() * Math.PI + Math.PI * 1.2); ctx.stroke(); }
  }

  // jacket (lathe uv: seam at the back = u 0 / 1, front centre at u 0.5)
  { const r = R.jacket; satinGradient(ctx, r);
    const cx = r.x + r.w / 2;
    // open front: black tee in a V with the record patch, zipper tapes + gold zipper teeth
    ctx.fillStyle = KNIT; ctx.beginPath(); ctx.moveTo(cx - 70, r.y); ctx.lineTo(cx + 70, r.y); ctx.lineTo(cx + 34, r.y + r.h * 0.62); ctx.lineTo(cx - 34, r.y + r.h * 0.62); ctx.closePath(); ctx.fill();
    // record patch
    const py = r.y + r.h * 0.33; ctx.fillStyle = '#0a0a0a'; ctx.beginPath(); ctx.arc(cx, py, 34, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 1.5; for (const rr of [14, 20, 26, 31]) { ctx.beginPath(); ctx.arc(cx, py, rr, 0, Math.PI * 2); ctx.stroke(); }
    ctx.fillStyle = '#c62828'; ctx.beginPath(); ctx.arc(cx, py, 11, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(cx, py, 4, 0, Math.PI * 2); ctx.fill();
    // jacket fronts' zipper tape (teal panels overlap the tee), gold zipper
    for (const s of [-1, 1]) { ctx.fillStyle = TEAL_DARK; ctx.fillRect(cx + (s < 0 ? -84 : 70), r.y, 14, r.h * 0.88); }
    ctx.fillStyle = GOLD; ctx.fillRect(cx - 73, r.y, 5, r.h * 0.88); ctx.fillRect(cx + 68, r.y, 5, r.h * 0.88);
    ctx.fillStyle = GOLD_DARK; for (let y = r.y; y < r.y + r.h * 0.88; y += 10) { ctx.fillRect(cx - 73, y, 5, 4); ctx.fillRect(cx + 68, y + 5, 5, 4); }
    // chest pockets with brass snap
    for (const s of [-1, 1]) { const px = cx + s * 190; ctx.fillStyle = TEAL_DARK; ctx.fillRect(px - 40, r.y + r.h * 0.5, 80, 10); ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(px, r.y + r.h * 0.5 + 5, 5, 0, Math.PI * 2); ctx.fill(); }
    // back dragon: wraps the seam (draw at both edges)
    drawDragon(ctx, r.x + 0, r.y + r.h * 0.42, 420, false, 11); drawDragon(ctx, r.x + r.w, r.y + r.h * 0.42, 420, false, 11);
    // collar (top band) and hem (bottom band): black rib knit with gold stripe
    knitBand(ctx, r.x, r.y, r.w, r.h * 0.085); knitBand(ctx, r.x, r.y + r.h * 0.9, r.w, r.h * 0.1);
    // seams
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 2; for (const u of [0.25, 0.75]) { ctx.beginPath(); ctx.moveTo(r.x + r.w * u, r.y + r.h * 0.08); ctx.lineTo(r.x + r.w * u, r.y + r.h * 0.9); ctx.stroke(); }
  }

  // sleeve (capsule uv: u around, v top→bottom: shoulder at top, cuff at bottom)
  { const r = R.sleeve; satinGradient(ctx, r);
    drawDragon(ctx, r.x + r.w * 0.5, r.y + r.h * 0.4, 300, false, 5);
    knitBand(ctx, r.x, r.y + r.h * 0.88, r.w, r.h * 0.12);
    ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(r.x + r.w * 0.5, r.y); ctx.lineTo(r.x + r.w * 0.5, r.y + r.h * 0.88); ctx.stroke();
  }

  // pants (capsule uv per leg: outer side at u 0.5): charcoal twill, cargo pocket with flap + orange zipper pull, knee seam, ankle cuff
  { const r = R.pants; ctx.fillStyle = CHARCOAL; ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = 'rgba(255,255,255,0.035)'; for (let y = r.y; y < r.y + r.h; y += 4) ctx.fillRect(r.x, y, r.w, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; for (let x = r.x; x < r.x + r.w; x += 6) ctx.fillRect(x, r.y, 1, r.h);
    const px = r.x + r.w * 0.5, py = r.y + r.h * 0.38;
    ctx.fillStyle = CHARCOAL_LIGHT; ctx.fillRect(px - 110, py, 220, 150); ctx.strokeStyle = '#1b1a1e'; ctx.lineWidth = 4; ctx.strokeRect(px - 110, py, 220, 150);
    ctx.fillStyle = '#242327'; ctx.fillRect(px - 116, py - 36, 232, 44); ctx.strokeRect(px - 116, py - 36, 232, 44);
    ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(px, py - 14, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = ORANGE; ctx.fillRect(px + 60, py - 10, 14, 54); ctx.fillStyle = GOLD; ctx.fillRect(px + 58, py - 14, 18, 10);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(r.x, r.y + r.h * 0.58); ctx.lineTo(r.x + r.w, r.y + r.h * 0.58); ctx.stroke();
    knitBand(ctx, r.x, r.y + r.h * 0.9, r.w, r.h * 0.1); ctx.fillStyle = KNIT; ctx.fillRect(r.x, r.y + r.h * 0.932, r.w, r.h * 0.02);
  }
  // pelvis: charcoal with belt + brass buckle at the front (sphere uv front at u 0.25)
  { const r = R.pelvis; ctx.fillStyle = CHARCOAL; ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = '#17161a'; ctx.fillRect(r.x, r.y + r.h * 0.12, r.w, r.h * 0.12);
    ctx.fillStyle = GOLD; ctx.fillRect(r.x + r.w * 0.25 - 22, r.y + r.h * 0.11, 44, r.h * 0.14); ctx.fillStyle = '#17161a'; ctx.fillRect(r.x + r.w * 0.25 - 12, r.y + r.h * 0.14, 24, r.h * 0.08);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(r.x + r.w * 0.25, r.y + r.h * 0.3); ctx.lineTo(r.x + r.w * 0.25, r.y + r.h); ctx.stroke();
  }
  // high-top (box uv unwrapped by face group below): black upper, gold toe cap + side band, gold laces, cream sole
  { const r = R.shoe; ctx.fillStyle = '#121214'; ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = GOLD; ctx.fillRect(r.x, r.y + r.h * 0.55, r.w, r.h * 0.12);         // side band
    ctx.fillRect(r.x + r.w * 0.62, r.y, r.w * 0.38, r.h * 0.5);                         // toe cap (front faces)
    ctx.fillStyle = '#efc766'; for (let i = 0; i < 6; i++) { ctx.fillRect(r.x + r.w * 0.22 + i * 30, r.y + r.h * 0.12, 18, 8); ctx.fillRect(r.x + r.w * 0.22 + i * 30 + 8, r.y + r.h * 0.26, 18, 8); }
    ctx.fillStyle = '#2b2b30'; ctx.fillRect(r.x, r.y + r.h * 0.9, r.w, r.h * 0.1);
    ctx.fillStyle = CREAM; ctx.fillRect(R.sole.x, R.sole.y, R.sole.w, R.sole.h); ctx.fillStyle = '#d9cfb8'; for (let y = 0; y < R.sole.h; y += 12) ctx.fillRect(R.sole.x, R.sole.y + y, R.sole.w, 3);
  }
  return c;
}

// ── geometry helpers ──────────────────────────────────────────────────────────────────────────
/** Remap a geometry's 0..1 uvs into an atlas rect (image y down, three v up with flipY). */
function remapUV(g: THREE.BufferGeometry, r: Rect, uScale = 1, uOffset = 0) {
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    const u = ((uv.getX(i) * uScale + uOffset) % 1 + 1) % 1, v = uv.getY(i);
    uv.setXY(i, (r.x + u * r.w) / ATLAS, 1 - (r.y + (1 - v) * r.h) / ATLAS);
  }
}

type Part = { geo: THREE.BufferGeometry; material: number; weights: (y: number, x: number, z: number) => Array<[string, number]> };
const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export interface BuiltVinyl {
  root: THREE.Group;
  mesh: THREE.SkinnedMesh;
  skeleton: THREE.Skeleton;
  clips: THREE.AnimationClip[];
  atlas: HTMLCanvasElement;
}

/** Build the rig + skinned body. Front faces +z, feet at y = 0. */
export function buildVinyl(): BuiltVinyl {
  const atlas = paintAtlas();
  const tex = new THREE.CanvasTexture(atlas); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = true; tex.anisotropy = 4;
  const matSkin = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.72, metalness: 0, name: 'Skin and hair' });
  const matSatin = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.34, metalness: 0.12, name: 'Teal satin' });
  const matCloth = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0, name: 'Charcoal twill' });
  const materials = [matSkin, matSatin, matCloth];

  // ── bones (names without dots so clip tracks bind cleanly) ──
  const mk = (name: string, x: number, y: number, z: number, parent?: THREE.Bone) => { const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z); parent?.add(b); return b; };
  const root = mk('root', 0, 0, 0);
  const hips = mk('hips', 0, 0.93, 0, root);
  const chest = mk('chest', 0, 0.2, 0, hips);          // 1.13
  const neck = mk('neck', 0, 0.39, 0, chest);          // 1.52
  const head = mk('head', 0, 0.08, 0, neck);           // 1.60
  const upperArmL = mk('upperArmL', 0.225, 0.29, 0, chest);  // 1.42
  const forearmL = mk('forearmL', 0.0, -0.26, 0, upperArmL);  // 1.16
  const handL = mk('handL', 0, -0.25, 0, forearmL);          // 0.92
  const upperArmR = mk('upperArmR', -0.225, 0.29, 0, chest);
  const forearmR = mk('forearmR', 0.0, -0.26, 0, upperArmR);
  const handR = mk('handR', 0, -0.25, 0, forearmR);
  const thighL = mk('thighL', 0.1, -0.02, 0, hips);     // 0.91
  const shinL = mk('shinL', 0, -0.4, 0, thighL);        // 0.51
  const footL = mk('footL', 0, -0.42, 0, shinL);        // 0.09
  const thighR = mk('thighR', -0.1, -0.02, 0, hips);
  const shinR = mk('shinR', 0, -0.4, 0, thighR);
  const footR = mk('footR', 0, -0.42, 0, shinR);
  const bones = [root, hips, chest, neck, head, upperArmL, forearmL, handL, upperArmR, forearmR, handR, thighL, shinL, footL, thighR, shinR, footR];
  const boneIndex = new Map(bones.map((b, i) => [b.name, i]));

  // ── parts ──
  const parts: Part[] = [];
  const add = (geo: THREE.BufferGeometry, material: number, weights: Part['weights']) => parts.push({ geo, material, weights });
  const one = (name: string) => () => [[name, 1]] as Array<[string, number]>;
  const blendY = (a: string, b: string, yStart: number, yEnd: number) => (y: number) => { const w = smooth(yStart, yEnd, y); return [[a, 1 - w], [b, w]] as Array<[string, number]>; };

  // head + hair + ears + neck
  const headG = new THREE.SphereGeometry(0.113, 48, 32); headG.scale(1, 1.14, 1.02); headG.translate(0, 1.7, 0.005); remapUV(headG, R.face);
  add(headG, 0, one('head'));
  const hairG = new THREE.SphereGeometry(0.136, 56, 32, 0, Math.PI * 2, 0, Math.PI * 0.62);
  { const pos = hairG.attributes.position as THREE.BufferAttribute; const rnd = seeded(21);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i); let y = pos.getY(i);
      // hairline: the front-bottom of the cap folds up so the forehead and brows stay clear
      const front = Math.max(0, z / 0.136);
      const lift = front * front * 0.075;
      if (y < lift) y = lift + (y - lift) * 0.15;
      const n = Math.sin(x * 71 + y * 47) * Math.cos(z * 63 - y * 29) * 0.5 + (rnd() - 0.5) * 0.5;
      const k = 1 + n * 0.12;
      pos.setXYZ(i, x * k, y * k, z * k);
    }
    hairG.computeVertexNormals(); hairG.translate(0, 1.712, -0.012); remapUV(hairG, R.hair, 3, 0); add(hairG, 0, one('head')); }
  for (const s of [-1, 1]) { const ear = new THREE.SphereGeometry(0.022, 12, 10); ear.scale(0.6, 1, 0.8); ear.translate(s * 0.113, 1.695, -0.01); remapUV(ear, R.skin); add(ear, 0, one('head')); }
  const neckG = new THREE.CylinderGeometry(0.052, 0.06, 0.13, 20); neckG.translate(0, 1.55, 0.005); remapUV(neckG, R.skin); add(neckG, 0, blendY('chest', 'head', 1.52, 1.6));

  // torso: jacket lathe (seam rotated to the back), shoulders rounded by the profile
  const profile = [[0.155, 0.93], [0.165, 1.0], [0.16, 1.09], [0.17, 1.2], [0.188, 1.3], [0.205, 1.4], [0.2, 1.45], [0.15, 1.495], [0.07, 1.525]].map(([r, y]) => new THREE.Vector2(r, y));
  const torsoG = new THREE.LatheGeometry(profile, 56); torsoG.rotateY(Math.PI); torsoG.scale(1.2, 1, 0.8); remapUV(torsoG, R.jacket);
  add(torsoG, 1, (y) => y > 1.1 ? [['chest', 1]] : [['chest', 1 - smooth(1.1, 0.97, y)], ['hips', smooth(1.1, 0.97, y)]]);
  // pelvis under the hem
  const pelvisG = new THREE.SphereGeometry(0.17, 32, 20); pelvisG.scale(1.1, 0.72, 0.8); pelvisG.translate(0, 0.9, 0); remapUV(pelvisG, R.pelvis);
  add(pelvisG, 2, (y) => [['hips', 1 - smooth(0.9, 0.8, y) * 0.5], ['thighL', smooth(0.9, 0.8, y) * 0.25], ['thighR', smooth(0.9, 0.8, y) * 0.25]]);

  // arms: satin sleeves, hands
  for (const s of [1, -1]) {
    const side = s > 0 ? 'L' : 'R';
    const ua = new THREE.CapsuleGeometry(0.058, 0.25, 6, 20); ua.translate(0, -0.14, 0); ua.rotateZ(s * 0.08); ua.translate(s * 0.225, 1.42, 0); remapUV(ua, R.sleeve);
    add(ua, 1, (y) => [['upperArm' + side, 1 - smooth(1.2, 1.12, y)], ['forearm' + side, smooth(1.2, 1.12, y)]]);
    const fa = new THREE.CapsuleGeometry(0.052, 0.23, 6, 20); fa.translate(0, -0.115, 0); fa.translate(s * 0.25, 1.16, 0.01); remapUV(fa, R.sleeve);
    add(fa, 1, (y) => [['forearm' + side, 1 - smooth(0.98, 0.92, y)], ['hand' + side, smooth(0.98, 0.92, y)]]);
    const hand = new THREE.SphereGeometry(0.046, 16, 12); hand.scale(0.85, 1.25, 0.55); hand.translate(s * 0.252, 0.895, 0.015); remapUV(hand, R.skin);
    add(hand, 0, one('hand' + side));
    // legs: thigh, shin, high-top (upper + sole)
    const th = new THREE.CapsuleGeometry(0.088, 0.34, 6, 20); th.translate(0, -0.17, 0); th.translate(s * 0.1, 0.9, 0); remapUV(th, R.pants);
    add(th, 2, (y) => [['thigh' + side, 1 - smooth(0.6, 0.48, y)], ['shin' + side, smooth(0.6, 0.48, y)]]);
    const sh = new THREE.CapsuleGeometry(0.072, 0.34, 6, 20); sh.translate(0, -0.17, 0); sh.translate(s * 0.1, 0.52, 0.005); remapUV(sh, R.pants, 1, 0.5);
    add(sh, 2, (y) => [['shin' + side, 1 - smooth(0.2, 0.12, y)], ['foot' + side, smooth(0.2, 0.12, y)]]);
    const upper = new THREE.BoxGeometry(0.115, 0.13, 0.27, 1, 1, 1); upper.translate(s * 0.1, 0.1, 0.03); remapUV(upper, R.shoe);
    add(upper, 2, one('foot' + side));
    const sole = new THREE.BoxGeometry(0.125, 0.035, 0.29); sole.translate(s * 0.1, 0.018, 0.03); remapUV(sole, R.sole);
    add(sole, 2, one('foot' + side));
  }

  // ── merge + skin weights ──
  const merged = mergeGeometries(parts.map(p => p.geo.index ? p.geo.toNonIndexed() : p.geo), true)!;
  // groups in merge order → material per part
  merged.groups.forEach((grp, i) => { grp.materialIndex = parts[i].material; });
  const pos = merged.attributes.position as THREE.BufferAttribute;
  const count = pos.count;
  const skinIndex = new Uint16Array(count * 4), skinWeight = new Float32Array(count * 4);
  merged.groups.forEach((grp, pi) => {
    const part = parts[pi];
    for (let v = grp.start; v < grp.start + grp.count; v++) {
      const y = pos.getY(v), x = pos.getX(v), z = pos.getZ(v);
      const ws = part.weights(y, x, z).filter(([, w]) => w > 0.0001).slice(0, 4);
      const total = ws.reduce((a, [, w]) => a + w, 0) || 1;
      for (let k = 0; k < 4; k++) { skinIndex[v * 4 + k] = ws[k] ? boneIndex.get(ws[k][0])! : 0; skinWeight[v * 4 + k] = ws[k] ? ws[k][1] / total : 0; }
    }
  });
  merged.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
  merged.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
  merged.computeBoundingBox();

  const mesh = new THREE.SkinnedMesh(merged, materials); mesh.name = 'Vinyl Body'; mesh.frustumCulled = false;
  const skeleton = new THREE.Skeleton(bones);
  const group = new THREE.Group(); group.name = 'Vinyl';
  group.add(root); group.add(mesh);
  mesh.add(root as unknown as THREE.Object3D); // keep the root bone under the mesh for exporters that expect it
  mesh.bind(skeleton);

  // ── clips (in place) ──
  const e = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
  const rot = (name: string, times: number[], eul: Array<[number, number, number]>) => new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, eul.flatMap(([x, y, z]) => e(x, y, z).toArray()));
  const posT = (name: string, times: number[], vals: Array<[number, number, number]>) => new THREE.VectorKeyframeTrack(`${name}.position`, times, vals.flat());
  const idle = new THREE.AnimationClip('Idle', 2.8, [
    posT('hips', [0, 1.4, 2.8], [[0, 0.93, 0], [0, 0.942, 0], [0, 0.93, 0]]),
    rot('chest', [0, 1.4, 2.8], [[0.02, 0, 0], [0.045, 0.02, 0], [0.02, 0, 0]]),
    rot('neck', [0, 2.8], [[0.02, 0, 0], [0.02, 0, 0]]),
    rot('head', [0, 1.4, 2.8], [[-0.02, 0.04, 0.01], [0.01, -0.05, -0.01], [-0.02, 0.04, 0.01]]),
    rot('upperArmL', [0, 1.4, 2.8], [[0.04, 0, -0.1], [0.08, 0, -0.14], [0.04, 0, -0.1]]),
    rot('upperArmR', [0, 1.4, 2.8], [[0.04, 0, 0.1], [0.08, 0, 0.14], [0.04, 0, 0.1]]),
    rot('forearmL', [0, 2.8], [[-0.18, 0, 0], [-0.18, 0, 0]]), rot('forearmR', [0, 2.8], [[-0.18, 0, 0], [-0.18, 0, 0]]),
    rot('thighL', [0, 2.8], [[0, 0, 0.015], [0, 0, 0.015]]), rot('thighR', [0, 2.8], [[0, 0, -0.015], [0, 0, -0.015]]),
    rot('shinL', [0, 2.8], [[0, 0, 0], [0, 0, 0]]), rot('shinR', [0, 2.8], [[0, 0, 0], [0, 0, 0]]),
  ]);
  const T = [0, 0.25, 0.5, 0.75, 1.0], sw = 0.55, arm = 0.45;
  const walk = new THREE.AnimationClip('Walk', 1.0, [
    posT('hips', T, [[0, 0.925, 0], [0, 0.948, 0], [0, 0.925, 0], [0, 0.948, 0], [0, 0.925, 0]]),
    rot('thighL', T, [[-sw, 0, 0.02], [0, 0, 0.02], [sw, 0, 0.02], [0, 0, 0.02], [-sw, 0, 0.02]]),
    rot('thighR', T, [[sw, 0, -0.02], [0, 0, -0.02], [-sw, 0, -0.02], [0, 0, -0.02], [sw, 0, -0.02]]),
    rot('shinL', T, [[0.12, 0, 0], [0.1, 0, 0], [0.55, 0, 0], [0.95, 0, 0], [0.12, 0, 0]]),
    rot('shinR', T, [[0.55, 0, 0], [0.95, 0, 0], [0.12, 0, 0], [0.1, 0, 0], [0.55, 0, 0]]),
    rot('footL', T, [[-0.1, 0, 0], [0.05, 0, 0], [0.15, 0, 0], [0.3, 0, 0], [-0.1, 0, 0]]),
    rot('footR', T, [[0.15, 0, 0], [0.3, 0, 0], [-0.1, 0, 0], [0.05, 0, 0], [0.15, 0, 0]]),
    rot('upperArmL', T, [[arm, 0, -0.1], [0, 0, -0.1], [-arm, 0, -0.1], [0, 0, -0.1], [arm, 0, -0.1]]),
    rot('upperArmR', T, [[-arm, 0, 0.1], [0, 0, 0.1], [arm, 0, 0.1], [0, 0, 0.1], [-arm, 0, 0.1]]),
    rot('forearmL', T, [[-0.35, 0, 0], [-0.28, 0, 0], [-0.35, 0, 0], [-0.28, 0, 0], [-0.35, 0, 0]]),
    rot('forearmR', T, [[-0.35, 0, 0], [-0.28, 0, 0], [-0.35, 0, 0], [-0.28, 0, 0], [-0.35, 0, 0]]),
    rot('chest', T, [[0.05, 0.08, 0], [0.05, 0, 0], [0.05, -0.08, 0], [0.05, 0, 0], [0.05, 0.08, 0]]),
    rot('head', T, [[0, -0.06, 0], [0, 0, 0], [0, 0.06, 0], [0, 0, 0], [0, -0.06, 0]]),
  ]);

  return { root: group, mesh, skeleton, clips: [idle, walk], atlas };
}
