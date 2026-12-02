'use client';

/**
 * Zone3 Home — the avatar's living room in real-time 3D. Visual target: a cognac upholstered armchair a
 * little left of centre, an amber table lamp on a walnut side table, a woven rug, walnut shelving with
 * a record player, and an Art Deco window over misty blue-hour hills. Vinyl sits in the chair in the
 * rig's Sit clip (hips on the cushion, feet on the rug). The camera is fixed near seated eye level in a
 * slight three-quarter view; `?homecam=side` is the verification angle that shows the seating.
 * Everything is built here from meshes + canvas textures; the record player reuses the pack GLB.
 */
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { daylight, localHour, type Daylight } from '../../lib/game/daylight';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { loadAvatarRig, type CharacterRig } from './three/vinyl';
import { loadGlb, cloneGlb, nodeByName, softDotTexture, disposeObject, MODEL_URLS } from './three/assets';
import { avatarSpriteUrl } from '@/lib/game/avatarSprite';

export interface Memento { itemId: string; name: string; note: string | null; /** a picture of the item (pack art or the town's drawing), shown in the frame */ picture?: string | null }
export type FrameHit = { kind: 'photo'; url: string } | { kind: 'memento'; memento: Memento; artUrl: string | null };
export interface HomeSceneProps { avatarId: string; roomClean?: boolean; /** photo URLs framed on the wall (first ones the player took) */ photos?: string[]; /** what the game has learned, framed beside the photos (town items found after calls) */ mementos?: Memento[]; /** a frame on the wall was tapped */ onFrame?: (hit: FrameHit) => void; onReady?: () => void; /** px at the bottom of the screen covered by the Home sheet (phones); the camera frames the companion in the part still visible */ bottomInset?: number; /** px at the right covered by the docked Home panel (desktop); the companion is centred in what is left */ rightInset?: number; /** 'window': the companion walks to the window and looks out; 'room': back to the chair */ view?: 'room' | 'window' }

// ── canvas textures ────────────────────────────────────────────────────────────────────────────
function noiseTex(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void, repeat = 1): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const ctx = c.getContext('2d')!; paint(ctx);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const rnd = (seed: number) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; };
/** A tangent-space normal map from a painted texture's luminance (Sobel), same wrap/repeat. `strength` ≈ bump height. */
function normalFromTex(src: THREE.CanvasTexture, strength = 1): THREE.CanvasTexture {
  const img = src.image as HTMLCanvasElement; const w = img.width, h = img.height;
  const sctx = img.getContext('2d')!; const d = sctx.getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h); for (let i = 0; i < w * h; i++) lum[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const ctx = c.getContext('2d')!; const out = ctx.createImageData(w, h);
  const at = (x: number, y: number) => lum[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
    const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));
    let nx = -dx * strength, ny = -dy * strength, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const o = (y * w + x) * 4; out.data[o] = (nx * 0.5 + 0.5) * 255; out.data[o + 1] = (ny * 0.5 + 0.5) * 255; out.data[o + 2] = (nz * 0.5 + 0.5) * 255; out.data[o + 3] = 255;
  }
  ctx.putImageData(out, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.copy(src.repeat); t.anisotropy = 8; return t;
}
/** A roughness map: lighter spots of the painted texture are a touch glossier (worn wood, fabric sheen). */
function roughnessFromTex(src: THREE.CanvasTexture, base = 0.8, spread = 0.25): THREE.CanvasTexture {
  const img = src.image as HTMLCanvasElement; const w = img.width, h = img.height;
  const d = img.getContext('2d')!.getImageData(0, 0, w, h).data;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const ctx = c.getContext('2d')!; const out = ctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) { const l = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255; const r = Math.min(1, Math.max(0, base - (l - 0.5) * spread)) * 255; out.data[i * 4] = r; out.data[i * 4 + 1] = r; out.data[i * 4 + 2] = r; out.data[i * 4 + 3] = 255; }
  ctx.putImageData(out, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.copy(src.repeat); return t;
}
/** Material with its painted map plus derived normal + roughness maps. */
function surfaced(map: THREE.CanvasTexture, opts: { color?: number; bump?: number; roughness?: number; spread?: number; metalness?: number; normalScale?: number }, track: <T extends { dispose(): void }>(d: T) => T): THREE.MeshStandardMaterial {
  const nrm = track(normalFromTex(map, opts.bump ?? 1)); const rough = track(roughnessFromTex(map, opts.roughness ?? 0.8, opts.spread ?? 0.25));
  const m = new THREE.MeshStandardMaterial({ map, normalMap: nrm, normalScale: new THREE.Vector2(opts.normalScale ?? 0.6, opts.normalScale ?? 0.6), roughnessMap: rough, roughness: 1, metalness: opts.metalness ?? 0, color: opts.color ?? 0xffffff });
  return track(m);
}
function fabricTex(): THREE.CanvasTexture {
  return noiseTex(512, 512, ctx => {
    ctx.fillStyle = '#6b4530'; ctx.fillRect(0, 0, 512, 512); const r = rnd(7);
    for (let i = 0; i < 26000; i++) { const v = (r() - 0.5) * 30; ctx.fillStyle = `rgba(${v > 0 ? 255 : 20},${v > 0 ? 200 : 10},${v > 0 ? 150 : 0},${Math.abs(v) / 255})`; ctx.fillRect(r() * 512, r() * 512, 2, 1); }
    ctx.strokeStyle = 'rgba(80,30,10,0.12)'; ctx.lineWidth = 1; for (let y = 0; y < 512; y += 3) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke(); }
  }, 3);
}
function walnutTex(dark = false): THREE.CanvasTexture {
  return noiseTex(512, 512, ctx => {
    ctx.fillStyle = dark ? '#3e2416' : '#5a3620'; ctx.fillRect(0, 0, 512, 512); const r = rnd(11);
    for (let i = 0; i < 90; i++) { ctx.strokeStyle = `rgba(${dark ? 30 : 45},${dark ? 16 : 24},10,${0.12 + r() * 0.25})`; ctx.lineWidth = 1 + r() * 3; ctx.beginPath(); const y = r() * 512; ctx.moveTo(0, y); ctx.bezierCurveTo(170, y + (r() - 0.5) * 40, 340, y + (r() - 0.5) * 40, 512, y + (r() - 0.5) * 20); ctx.stroke(); }
    for (let i = 0; i < 40; i++) { ctx.strokeStyle = `rgba(120,80,50,${0.08 + r() * 0.1})`; ctx.lineWidth = 1; ctx.beginPath(); const y = r() * 512; ctx.moveTo(0, y); ctx.lineTo(512, y + (r() - 0.5) * 30); ctx.stroke(); }
  }, 1);
}
function plankFloorTex(): THREE.CanvasTexture {
  return noiseTex(1024, 1024, ctx => {
    ctx.fillStyle = '#3a2416'; ctx.fillRect(0, 0, 1024, 1024); const r = rnd(5);
    for (let row = 0; row < 8; row++) { const y = row * 128; let x = -((row % 2) * 300); while (x < 1024) { const w = 420 + r() * 300; const shade = 0.85 + r() * 0.3; ctx.fillStyle = `rgb(${Math.round(72 * shade)},${Math.round(44 * shade)},${Math.round(26 * shade)})`; ctx.fillRect(x + 2, y + 2, w - 4, 124); for (let k = 0; k < 9; k++) { ctx.strokeStyle = `rgba(30,16,8,${0.15 + r() * 0.2})`; ctx.lineWidth = 1 + r() * 2; ctx.beginPath(); const yy = y + 8 + r() * 112; ctx.moveTo(x, yy); ctx.lineTo(x + w, yy + (r() - 0.5) * 12); ctx.stroke(); } x += w; } }
  }, 2);
}
function rugTex(): THREE.CanvasTexture {
  return noiseTex(1024, 1024, ctx => {
    ctx.fillStyle = '#c9b48c'; ctx.fillRect(0, 0, 1024, 1024); const r = rnd(3);
    // jute weave: fine crossing strands
    for (let y = 0; y < 1024; y += 4) { ctx.fillStyle = `rgba(90,70,40,${0.08 + r() * 0.1})`; ctx.fillRect(0, y, 1024, 2); }
    for (let x = 0; x < 1024; x += 4) { ctx.fillStyle = `rgba(255,245,220,${0.05 + r() * 0.08})`; ctx.fillRect(x, 0, 2, 1024); }
    for (let i = 0; i < 40000; i++) { const v = (r() - 0.5) * 40; ctx.fillStyle = `rgba(${v > 0 ? 255 : 60},${v > 0 ? 240 : 40},${v > 0 ? 200 : 10},${Math.abs(v) / 255})`; ctx.fillRect(r() * 1024, r() * 1024, 3, 2); }
    // sage border with a run of small squares, like the asset sheet
    ctx.strokeStyle = '#7f8a66'; ctx.lineWidth = 10; ctx.strokeRect(40, 40, 944, 944); ctx.lineWidth = 4; ctx.strokeRect(110, 110, 804, 804);
    ctx.fillStyle = '#7f8a66'; for (let i = 0; i < 26; i++) { const a = 72 + i * 34; ctx.fillRect(a, 70, 10, 10); ctx.fillRect(a, 944, 10, 10); ctx.fillRect(70, a, 10, 10); ctx.fillRect(944, a, 10, 10); }
  }, 1);
}
function plasterTex(): THREE.CanvasTexture {
  return noiseTex(512, 512, ctx => {
    ctx.fillStyle = '#c9b091'; ctx.fillRect(0, 0, 512, 512); const r = rnd(9);
    for (let i = 0; i < 30000; i++) { const v = (r() - 0.5) * 24; ctx.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 245 : 0},${v > 0 ? 220 : 0},${Math.abs(v) / 255})`; ctx.fillRect(r() * 512, r() * 512, 3, 3); }
  }, 2);
}
function lampShadeTex(): THREE.CanvasTexture {
  return noiseTex(512, 256, ctx => {
    const g = ctx.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#f6d7a0'); g.addColorStop(1, '#e8b870'); ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = 'rgba(90,50,20,0.9)'; ctx.lineWidth = 6; for (let x = 0; x < 512; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke(); }
    ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(0, 150); ctx.lineTo(512, 150); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, 230); ctx.lineTo(512, 230); ctx.stroke();
  }, 1);
}
/** Blue-hour coast behind the window: dusk band, far sea with headlands, mist, pine ridges in front. Palette from daylight. */
function hillsTex(p: Daylight['window']): THREE.CanvasTexture {
  return noiseTex(2048, 1024, ctx => {
    const sky = ctx.createLinearGradient(0, 0, 0, 1024); sky.addColorStop(0, p.sky[0]); sky.addColorStop(0.45, p.sky[1]); sky.addColorStop(0.62, p.sky[2]); sky.addColorStop(0.72, p.sky[3]); ctx.fillStyle = sky; ctx.fillRect(0, 0, 2048, 1024);
    // a thin warm band at the horizon (the last of the sunset) when the palette is dark
    const band = ctx.createLinearGradient(0, 560, 0, 700); band.addColorStop(0, 'rgba(255,170,150,0)'); band.addColorStop(0.5, 'rgba(255,170,150,0.28)'); band.addColorStop(1, 'rgba(255,170,150,0)'); ctx.fillStyle = band; ctx.fillRect(0, 560, 2048, 140);
    const r = rnd(13);
    // sea from the horizon down, lighter near the horizon
    const sea = ctx.createLinearGradient(0, 640, 0, 1024); sea.addColorStop(0, p.sky[2]); sea.addColorStop(0.5, p.ridges[0]); sea.addColorStop(1, p.ridges[1]); ctx.fillStyle = sea; ctx.fillRect(0, 640, 2048, 384);
    ctx.fillStyle = p.glint; for (let i = 0; i < 700; i++) ctx.fillRect(r() * 2048, 650 + r() * 300, 3 + r() * 10, 1);
    const ridge = (base: number, amp: number, col: string, x0: number, x1: number, pines: boolean) => {
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x0, 1024);
      for (let x = x0; x <= x1; x += 12) { const y = base + Math.sin(x / 230) * amp + Math.sin(x / 83 + 2) * amp * 0.35 + Math.sin(x / 31) * amp * 0.1; ctx.lineTo(x, y); }
      ctx.lineTo(x1, 1024); ctx.closePath(); ctx.fill();
      if (pines) for (let x = x0; x < x1; x += 10 + r() * 14) { const y = base + Math.sin(x / 230) * amp + Math.sin(x / 83 + 2) * amp * 0.35; const h = 18 + r() * 26; ctx.beginPath(); ctx.moveTo(x, y + 6); ctx.lineTo(x + 5, y - h); ctx.lineTo(x + 10, y + 6); ctx.closePath(); ctx.fill(); }
    };
    // far headlands reaching into the sea
    ridge(660, 30, p.ridges[1], 1100, 2048, false); ridge(700, 36, p.ridges[2], 0, 900, false);
    // mist lying on the water
    const mist = ctx.createLinearGradient(0, 640, 0, 860); mist.addColorStop(0, `rgba(${p.mist},0)`); mist.addColorStop(0.5, `rgba(${p.mist},0.5)`); mist.addColorStop(1, `rgba(${p.mist},0)`); ctx.fillStyle = mist; ctx.fillRect(0, 640, 2048, 220);
    // near green ridges with pines, right side (as in the render), and a dark foreground slope
    ridge(760, 60, p.ridges[2], 900, 2048, true); ridge(860, 50, p.ridges[3], 0, 2048, true);
    if (p.lights) { ctx.fillStyle = 'rgba(255,220,150,0.8)'; for (let i = 0; i < 24; i++) ctx.fillRect(1300 + r() * 600, 690 + r() * 30, 3, 2); }
  }, 1);
}

/** A lathe (profile of [radius, y] pairs) with optional radial pleats: radius modulated by cos(angle · pleats). */
function pleatedLathe(profile: Array<[number, number]>, segments: number, pleats: number, depth: number, m: THREE.Material): THREE.Mesh {
  const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(pts, segments);
  if (pleats > 0) {
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i); const r = Math.hypot(x, z); if (r < 1e-6) continue; const a = Math.atan2(z, x); const k = 1 + depth * Math.cos(a * pleats); pos.setXYZ(i, x * k, pos.getY(i), z * k); }
    g.computeVertexNormals();
  }
  return new THREE.Mesh(g, m);
}
/** A piping cord around the top edge of a cushion (torus-like loop on a rounded rectangle). */
function piping(w: number, d: number, r: number, m: THREE.Material, y: number): THREE.Group {
  const g = new THREE.Group(); const hw = w / 2 - r, hd = d / 2 - r;
  const path = new THREE.CurvePath<THREE.Vector3>();
  const P = (x: number, z: number) => new THREE.Vector3(x, y, z);
  path.add(new THREE.LineCurve3(P(-hw, -d / 2), P(hw, -d / 2)));
  path.add(new THREE.QuadraticBezierCurve3(P(hw, -d / 2), P(w / 2, -d / 2), P(w / 2, -hd)));
  path.add(new THREE.LineCurve3(P(w / 2, -hd), P(w / 2, hd)));
  path.add(new THREE.QuadraticBezierCurve3(P(w / 2, hd), P(w / 2, d / 2), P(hw, d / 2)));
  path.add(new THREE.LineCurve3(P(hw, d / 2), P(-hw, d / 2)));
  path.add(new THREE.QuadraticBezierCurve3(P(-hw, d / 2), P(-w / 2, d / 2), P(-w / 2, hd)));
  path.add(new THREE.LineCurve3(P(-w / 2, hd), P(-w / 2, -hd)));
  path.add(new THREE.QuadraticBezierCurve3(P(-w / 2, -hd), P(-w / 2, -d / 2), P(-hw, -d / 2)));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(path, 120, 0.008, 8, true), m));
  return g;
}

/** A framed picture of the item on a cream mat, with its name underneath (a picture, not a text card). */
function mementoPictureTex(img: HTMLImageElement, name: string): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 512; c.height = 384; const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f6efe2'; ctx.fillRect(0, 0, 512, 384);
  // soft backdrop behind the subject, like a studio print
  const g = ctx.createRadialGradient(256, 165, 20, 256, 165, 230); g.addColorStop(0, '#fffaf0'); g.addColorStop(1, '#e6d9c2');
  ctx.fillStyle = g; ctx.fillRect(28, 24, 456, 282);
  const s = Math.min(420 / img.width, 262 / img.height); const w = img.width * s, h = img.height * s;
  ctx.imageSmoothingEnabled = true; ctx.drawImage(img, 256 - w / 2, 165 - h / 2, w, h);
  ctx.strokeStyle = 'rgba(120,90,60,0.3)'; ctx.lineWidth = 2; ctx.strokeRect(28, 24, 456, 282);
  ctx.fillStyle = '#3a2a1c'; ctx.font = 'bold 30px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(name.length > 28 ? name.slice(0, 27) + '…' : name, 256, 344);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** A cream card for something the game learned: the item's name and what the player said that brought it. */
function mementoTex(name: string, note: string | null): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 512; c.height = 384; const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f6efe2'; ctx.fillRect(0, 0, 512, 384);
  const r = rnd(name.length + 3); ctx.fillStyle = 'rgba(120,90,60,0.06)'; for (let i = 0; i < 900; i++) ctx.fillRect(r() * 512, r() * 384, 3, 3);
  ctx.strokeStyle = 'rgba(120,90,60,0.35)'; ctx.lineWidth = 3; ctx.strokeRect(18, 18, 476, 348);
  const wrap = (text: string, x: number, y: number, maxW: number, lh: number, max: number) => {
    const words = text.split(/\s+/); let line = ''; let lines = 0;
    for (const w of words) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { ctx.fillText(line, x, y); y += lh; line = w; if (++lines >= max - 1) { line += '…'; break; } } else line = t; }
    if (line) ctx.fillText(line, x, y); return y + lh;
  };
  ctx.fillStyle = '#3a2a1c'; ctx.font = 'bold 40px Georgia, serif'; ctx.textBaseline = 'top';
  const y = wrap(name, 40, 48, 432, 46, 2);
  if (note) { ctx.fillStyle = '#6b5440'; ctx.font = 'italic 26px Georgia, serif'; wrap(`"${note}"`, 40, y + 12, 432, 32, 5); }
  ctx.fillStyle = '#8a7560'; ctx.font = '20px Georgia, serif'; ctx.fillText('from one of our calls', 40, 330);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ── mesh helpers ───────────────────────────────────────────────────────────────────────────────
const box = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); return b; };
/** A box with rounded edges (upholstery, cushions). */
function roundedBox(w: number, h: number, d: number, r: number, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const shape = new THREE.Shape(); const hw = w / 2 - r, hh = h / 2 - r;
  shape.moveTo(-hw, -h / 2); shape.lineTo(hw, -h / 2); shape.absarc(hw, -hh, r, -Math.PI / 2, 0, false); shape.lineTo(w / 2, hh); shape.absarc(hw, hh, r, 0, Math.PI / 2, false); shape.lineTo(-hw, h / 2); shape.absarc(-hw, hh, r, Math.PI / 2, Math.PI, false); shape.lineTo(-w / 2, -hh); shape.absarc(-hw, -hh, r, Math.PI, Math.PI * 1.5, false);
  const g = new THREE.ExtrudeGeometry(shape, { depth: d - r * 2, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 5, curveSegments: 10 });
  g.center(); const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); return mesh;
}

export default function HomeScene({ avatarId, roomClean = true, photos = [], mementos = [], onFrame, onReady, bottomInset = 0, rightInset = 0, view = 'room' }: HomeSceneProps) {
  const insetRef = useRef(bottomInset); insetRef.current = bottomInset;
  const rightRef = useRef(rightInset); rightRef.current = rightInset;
  const viewRef = useRef(view); viewRef.current = view;
  const placeRef = useRef<(() => void) | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const cleanRef = useRef(roomClean); cleanRef.current = roomClean;
  // rebuild the room only when the wall's contents change, not when the page hands over a fresh array with the same things
  // (the page refreshes its state every few seconds; rebuilding reloaded the companion and made it blink out of the chair)
  const photosKey = photos.join('|'); const mementosKey = mementos.map(m => `${m.itemId}:${m.name}:${m.note ?? ''}`).join('|');
  const photosRef = useRef(photos); photosRef.current = photos; const mementosRef = useRef(mementos); mementosRef.current = mementos;
  const readyRef = useRef(onReady); readyRef.current = onReady;
  const frameRef = useRef(onFrame); frameRef.current = onFrame;

  useEffect(() => {
    const host = hostRef.current; if (!host) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0x120d0a);
    const pm = new THREE.PMREMGenerator(renderer); const env = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environment = env; scene.environmentIntensity = 0.4;
    const disposables: Array<{ dispose(): void }> = [];
    const track = <T extends { dispose(): void }>(d: T): T => { disposables.push(d); return d; };
    let disposed = false;
    // photo textures cut from Derrick's furniture sheet (public/game/art/home); the painted canvases stay until each loads
    const texLoader = new THREE.TextureLoader();
    const photoTex = (file: string, repeat: number, onto: THREE.MeshStandardMaterial, color?: number) => {
      texLoader.load(`/game/art/home/${file}`, (t) => {
        if (disposed) { t.dispose(); return; }
        t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = repeat === 1 ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping; t.repeat.set(repeat, repeat); track(t);
        onto.map = t; if (color !== undefined) onto.color.setHex(color); onto.needsUpdate = true;
      }, undefined, () => { /* keep the painted texture */ });
    };

    // ── room shell: 5.2 × 3.0 × 4.6 m; the window is on the back wall (−z), the player looks toward it ──
    const dl = daylight(localHour());
    const W = 5.2, H = 3.0, D = 4.6;
    const plaster = surfaced(track(plasterTex()), { color: 0xd3bd9f, bump: 0.5, roughness: 0.93, spread: 0.08, normalScale: 0.35 }, track);
    const walnut = surfaced(track(walnutTex()), { bump: 0.6, roughness: 0.5, spread: 0.3, metalness: 0.05, normalScale: 0.5 }, track);
    photoTex('walnut-tile.jpg', 1.5, walnut);
    const walnutDark = surfaced(track(walnutTex(true)), { bump: 0.6, roughness: 0.55, spread: 0.3, metalness: 0.05, normalScale: 0.5 }, track);
    const brass = track(new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.3, metalness: 0.9 }));
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), surfaced(track(plankFloorTex()), { bump: 0.8, roughness: 0.42, spread: 0.3, metalness: 0.06, normalScale: 0.7 }, track));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, D), track(new THREE.MeshStandardMaterial({ color: 0x8c7a66, roughness: 1 }))); ceiling.rotation.x = Math.PI / 2; ceiling.position.y = H; scene.add(ceiling);
    // back wall as four slabs around a 2.0 × 1.9 m window opening centred at x −0.6, y 1.55
    const WX = -0.6, WY = 1.55, WW = 2.0, WH = 1.9, wz = -D / 2;
    for (const slab of [
      box(W, H - (WY + WH / 2), 0.1, plaster, 0, (WY + WH / 2 + H) / 2, wz),           // above
      box(W, WY - WH / 2, 0.1, plaster, 0, (WY - WH / 2) / 2, wz),                        // below
      box((W / 2 + WX - WW / 2), WH, 0.1, plaster, (-W / 2 + WX - WW / 2) / 2, WY, wz),   // left of the window
      box((W / 2 - WX - WW / 2), WH, 0.1, plaster, (W / 2 + WX + WW / 2) / 2, WY, wz),    // right of the window
    ]) { slab.receiveShadow = true; scene.add(slab); }
    const wallLeft = box(0.1, H, D, plaster, -W / 2, H / 2, 0); scene.add(wallLeft);
    const wallRight = box(0.1, H, D, plaster, W / 2, H / 2, 0); scene.add(wallRight);
    scene.add(box(W, 0.14, 0.04, walnutDark, 0, 0.07, -D / 2 + 0.07), box(0.04, 0.14, D, walnutDark, -W / 2 + 0.07, 0.07, 0), box(0.04, 0.14, D, walnutDark, W / 2 - 0.07, 0.07, 0)); // skirting
    scene.add(box(W, 0.1, 0.06, walnutDark, 0, H - 0.05, -D / 2 + 0.08)); // cornice

    // window: a 2.0 × 1.9 m opening in the back wall, Art Deco mullions, curtains, hills backdrop behind glass
    const win = new THREE.Group(); win.position.set(WX, WY, wz); scene.add(win);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(WW, WH), track(new THREE.MeshPhysicalMaterial({ color: 0x9fb8d8, transparent: true, opacity: 0.1, roughness: 0.05, metalness: 0 })));
    win.add(glass);
    // window reveal (the wall's thickness) in walnut, and the hills 3.5 m behind the glass so they read as distance
    for (const [w, h, x, y] of [[WW + 0.1, 0.1, 0, WH / 2], [WW + 0.1, 0.1, 0, -WH / 2], [0.1, WH, -WW / 2, 0], [0.1, WH, WW / 2, 0]] as const) win.add(box(w, h, 0.12, walnutDark, x, y, 0));
    // recessed trim: a chamfered walnut casing proud of the wall, and a sill
    for (const [w, h, x, y] of [[WW + 0.3, 0.1, 0, WH / 2 + 0.1], [0.1, WH + 0.3, -WW / 2 - 0.1, 0], [0.1, WH + 0.3, WW / 2 + 0.1, 0]] as const) win.add(roundedBox(w, h, 0.05, 0.015, walnut, x, y, 0.085));
    win.add(roundedBox(WW + 0.4, 0.06, 0.16, 0.012, walnut, 0, -WH / 2 - 0.1, 0.12));   // sill
    const hills = new THREE.Mesh(new THREE.PlaneGeometry(14, 7), track(new THREE.MeshBasicMaterial({ map: track(hillsTex(dl.window)) })));
    hills.position.set(0.6, 0.3, -3.5); win.add(hills);
    const mullion = (w: number, h: number, x: number, y: number) => { const m = box(w, h, 0.05, walnutDark, x, y, 0.04); win.add(m); };
    mullion(0.04, WH, -WW / 6, 0); mullion(0.04, WH, WW / 6, 0); mullion(WW, 0.04, 0, WH / 6); mullion(WW, 0.04, 0, -WH / 6);
    // Art Deco fan inside the top-centre pane
    for (const a of [-0.45, -0.22, 0, 0.22, 0.45]) { const spoke = box(0.02, 0.4, 0.03, brass, 0, 0.66, 0.07); spoke.rotation.z = a; spoke.position.x = Math.sin(a) * 0.12; win.add(spoke); }
    win.add(box(0.5, 0.02, 0.03, brass, 0, 0.5, 0.07), box(0.3, 0.02, 0.03, brass, 0, 0.74, 0.07));
    // folded linen curtains: deep regular pleats that soften toward the hem, a pleat-tape heading, rod with finials
    const curtainMat = surfaced(track(noiseTex(256, 256, ctx => { ctx.fillStyle = '#e6dcc6'; ctx.fillRect(0, 0, 256, 256); const r = rnd(4); for (let i = 0; i < 9000; i++) { const v = (r() - 0.5) * 22; ctx.fillStyle = `rgba(${v > 0 ? 255 : 60},${v > 0 ? 250 : 40},${v > 0 ? 230 : 20},${Math.abs(v) / 255})`; ctx.fillRect(r() * 256, r() * 256, 2, 1); } }, 2)), { bump: 0.5, roughness: 1, spread: 0, normalScale: 0.4 }, track);
    curtainMat.side = THREE.DoubleSide;
    for (const sx of [-1, 1]) {
      const c = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 2.4, 40, 6), curtainMat);
      const pos = c.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i); const t = (y + 1.2) / 2.4; const depth = 0.05 * (0.55 + 0.45 * t); pos.setZ(i, Math.sin(x * 38) * depth + Math.sin(x * 9 + 1) * depth * 0.4); }
      c.geometry.computeVertexNormals(); c.position.set(sx * (WW / 2 + 0.28), 0.1, 0.2); c.castShadow = true; win.add(c);
      win.add(box(0.5, 0.07, 0.06, curtainMat, sx * (WW / 2 + 0.28), 1.3, 0.2));   // heading
    }
    { const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 3.2, 12), brass); rod.rotation.z = Math.PI / 2; rod.position.set(0, 1.36, 0.18); win.add(rod); }   // (group.add returns the group: never chain a rotation on it)
    for (const sx of [-1, 1]) { const fin = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 10), brass); fin.position.set(sx * 1.62, 1.36, 0.18); win.add(fin); }

    // ── rug ──
    const rugMat = surfaced(track(rugTex()), { bump: 0.9, roughness: 1, spread: 0.0, normalScale: 0.8 }, track); photoTex('rug.jpg', 1, rugMat);
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.4), rugMat);
    rug.rotation.x = -Math.PI / 2; rug.position.set(-0.2, 0.012, 0.6); rug.receiveShadow = true; scene.add(rug);

    // ── armchair: rust tweed, rolled arms, a separate piped seat cushion, rounded back, tapered walnut legs (asset sheet) ──
    const fabric = surfaced(track(fabricTex()), { color: 0xd9a77c, bump: 1.4, roughness: 0.86, spread: 0.15, normalScale: 1.0 }, track);
    photoTex('tweed-tile.jpg', 3, fabric, 0xffffff);
    const seam = track(new THREE.MeshStandardMaterial({ color: 0x9a5a2e, roughness: 0.9 }));
    const chair = new THREE.Group(); chair.position.set(-0.55, 0, 0.55); chair.rotation.y = 0.22; scene.add(chair);
    const base = roundedBox(0.86, 0.22, 0.82, 0.06, fabric, 0, 0.21, 0); chair.add(base);
    const cushion = roundedBox(0.58, 0.12, 0.62, 0.055, fabric, 0, 0.36, 0.07); chair.add(cushion);                 // top ≈ 0.42
    chair.add(piping(0.58, 0.62, 0.055, seam, 0.405).translateZ(0.07));
    const backrest = roundedBox(0.72, 0.62, 0.2, 0.09, fabric, 0, 0.66, -0.33); backrest.rotation.x = -0.12; chair.add(backrest); // top ≈ 0.96
    chair.add(piping(0.7, 0.18, 0.06, seam, 0.0).translateY(0.93).translateZ(-0.33));
    for (const sx of [-1, 1]) {
      const arm = roundedBox(0.16, 0.26, 0.7, 0.07, fabric, sx * 0.35, 0.49, -0.04); chair.add(arm);               // armrest top ≈ 0.62
      const roll = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.56, 8, 20), fabric); roll.rotation.x = Math.PI / 2; roll.position.set(sx * 0.35, 0.6, -0.02); chair.add(roll);   // the rolled top of the arm
      const front = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.16, 20), fabric); front.rotation.z = Math.PI / 2; front.position.set(sx * 0.35, 0.6, 0.3); chair.add(front);
      for (const sz of [0.32, -0.32]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.034, 0.12, 4), walnutDark); leg.rotation.y = Math.PI / 4; leg.position.set(sx * 0.34, 0.06, sz); chair.add(leg); }
    }
    chair.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    // seat anchor: where the hips bone lands (cushion top ≈ 0.53, compressed a little by sitting)
    const seatAnchor = new THREE.Object3D(); seatAnchor.position.set(0, 0.0, 0.11); chair.add(seatAnchor); // hips forward on the cushion so the knees clear the chair's front and the shins hang in front of it
    // contact shadow on the cushion (soft dark oval under the hips)
    const seatShadow = new THREE.Mesh(new THREE.CircleGeometry(0.3, 32), track(new THREE.MeshBasicMaterial({ color: 0x000000, map: softDotTexture(), transparent: true, opacity: 0.35, depthWrite: false })));
    seatShadow.rotation.x = -Math.PI / 2; seatShadow.position.set(0, 0.427, 0.1); seatShadow.scale.set(1, 0.8, 1); chair.add(seatShadow);

    // ── side table (chamfered walnut top, round tapered legs, lower shelf, mug + books) + lamp with a pleated linen shade ──
    const table = new THREE.Group(); table.position.set(-1.6, 0, 0.75); scene.add(table);
    const top = pleatedLathe([[0, 0.6], [0.31, 0.6], [0.33, 0.615], [0.33, 0.635], [0.31, 0.65], [0, 0.65]], 48, 0, 0, walnut); table.add(top);
    const shelfLow = pleatedLathe([[0, 0.2], [0.26, 0.2], [0.28, 0.21], [0.28, 0.225], [0.26, 0.235], [0, 0.235]], 48, 0, 0, walnut); table.add(shelfLow);
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + Math.PI / 4; const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.6, 12), walnutDark); leg.position.set(Math.cos(a) * 0.26, 0.3, Math.sin(a) * 0.26); table.add(leg); }
    const bookCols = [0xb9a98c, 0x6f7a58, 0x4f6a4a]; bookCols.forEach((c, i) => { const b = roundedBox(0.2 - i * 0.015, 0.03, 0.15, 0.006, track(new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 })), 0.03, 0.25 + i * 0.032, 0.02); b.rotation.y = i * 0.12; table.add(b); });
    const mugMat = track(new THREE.MeshStandardMaterial({ color: 0x9fae8a, roughness: 0.5 }));
    const tableMug = pleatedLathe([[0.03, 0], [0.04, 0.002], [0.04, 0.1], [0.038, 0.105], [0.034, 0.1], [0.034, 0.006], [0, 0.006]], 24, 0, 0, mugMat); tableMug.position.set(-0.2, 0.65, 0.08); table.add(tableMug);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 8, 16, Math.PI), mugMat); handle.position.set(-0.2 + 0.04, 0.7, 0.08); handle.rotation.y = Math.PI / 2; handle.rotation.z = -Math.PI / 2; table.add(handle);
    const lamp = new THREE.Group(); lamp.position.set(0.02, 0.65, -0.04); table.add(lamp);
    lamp.add(roundedBox(0.14, 0.025, 0.14, 0.006, brass, 0, 0.012, 0));
    { const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.44, 16), brass); stem.position.y = 0.245; lamp.add(stem); }   // (never chain .position on group.add: it returns the group and floated the lamp)
    const shadeMat = track(new THREE.MeshStandardMaterial({ color: 0xf3e6c8, emissive: 0xffb050, emissiveIntensity: 0.9, roughness: 0.95, side: THREE.DoubleSide, transparent: true, opacity: 0.96 }));
    const shade = pleatedLathe([[0.1, 0.72], [0.1, 0.7], [0.27, 0.46], [0.27, 0.45]], 96, 36, 0.035, shadeMat); lamp.add(shade);
    { const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 10), brass); finial.position.y = 0.735; lamp.add(finial); }
    const lampLight = new THREE.PointLight(0xffb55a, 11, 7, 1.8); lampLight.position.set(0, 0.55, 0); lampLight.castShadow = true; lampLight.shadow.mapSize.set(1024, 1024); lampLight.shadow.bias = -0.002; lampLight.shadow.normalBias = 0.02; lamp.add(lampLight);
    const glow = new THREE.SpotLight(0xffc27a, 6, 2.2, 0.75, 0.6, 1.5); glow.position.set(0, 0.5, 0); glow.target.position.set(0, -1, 0); lamp.add(glow, glow.target);   // warm pool on the tabletop

    // ── walnut cabinet + shelving on the right, record player on the cabinet ──
    const cabinet = new THREE.Group(); cabinet.position.set(1.35, 0, -D / 2 + 0.3); scene.add(cabinet);
    cabinet.add(box(1.5, 0.86, 0.5, walnut, 0, 0.43, 0)); cabinet.add(box(1.54, 0.04, 0.54, walnutDark, 0, 0.87, 0));
    for (const sx of [-0.36, 0.36]) { cabinet.add(box(0.66, 0.7, 0.02, walnutDark, sx, 0.46, 0.26)); cabinet.add(box(0.02, 0.18, 0.02, brass, sx + (sx < 0 ? 0.3 : -0.3), 0.46, 0.28)); }
    for (let i = 0; i < 4; i++) cabinet.add(box(0.3 - i * 0.05, 0.015, 0.02, brass, -0.36, 0.24 + i * 0.12, 0.275)); // deco fan lines
    const shelving = new THREE.Group(); shelving.position.set(2.25, 0, -D / 2 + 0.25); scene.add(shelving);
    shelving.add(box(0.5, 2.4, 0.36, walnutDark, 0, 1.2, 0));
    for (let i = 0; i < 4; i++) { shelving.add(box(0.46, 0.025, 0.34, walnut, 0, 0.92 + i * 0.42, 0.01)); const n = 3 + (i % 3); for (let k = 0; k < n; k++) { const b = box(0.04, 0.2 + ((i + k) % 3) * 0.03, 0.26, track(new THREE.MeshStandardMaterial({ color: [0x7a3b2e, 0x3f5a4a, 0xa88a55, 0x4a4f7a, 0x8c5a2f][(i + k) % 5], roughness: 0.9 })), -0.16 + k * 0.08, 0.94 + i * 0.42 + 0.11, 0.02); shelving.add(b); } }
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.1, 14), track(new THREE.MeshStandardMaterial({ color: 0x9a8f80, roughness: 0.7 }))); pot.position.set(0.12, 2.62, 0.02); shelving.add(pot);
    const ivy = track(new THREE.MeshStandardMaterial({ color: 0x3f7a46, roughness: 0.9, side: THREE.DoubleSide }));
    for (let i = 0; i < 9; i++) { const leaf = new THREE.Mesh(new THREE.CircleGeometry(0.045, 8), ivy); leaf.position.set(0.14 + Math.sin(i * 1.7) * 0.08, 2.6 - i * 0.14, 0.2 + Math.cos(i * 1.3) * 0.04); leaf.rotation.set(-0.3, i * 0.6, 0); shelving.add(leaf); }
    // the memory wall: the bare left wall carries the first photos the player took, then mementos of what the game has
    // learned on calls (the server's art for the item when it exists, otherwise a card with the item and what they said)
    // the player's own photos hang nearest the camera (front of the left wall) in larger frames; mementos fill in behind
    const WALL_X = -W / 2 + 0.07;
    // the camera looks at the middle of the left wall (z ≈ -0.9), so the player's photos go there, big; mementos take the edges
    const PHOTO_SPOTS: Array<[number, number, number]> = [[1.95, -0.9, 0.8], [1.25, -0.9, 0.8], [1.95, -1.75, 0.7]];           // y, z, frame width
    const MEMENTO_SPOTS: Array<[number, number, number]> = [[1.3, -1.75, 0.5], [2.05, -0.15, 0.5], [1.5, -0.15, 0.5], [2.05, 0.5, 0.5], [1.5, 0.5, 0.5]];
    const frames: THREE.Mesh[] = [];
    const hang = (spot: [number, number, number] | undefined, hit: FrameHit, build: (mat: THREE.MeshStandardMaterial) => void) => {
      if (!spot) return;
      const [fy, fz, fw] = spot; const fh = fw * 0.78;
      const frame = new THREE.Group(); frame.position.set(WALL_X, fy, fz); frame.rotation.y = Math.PI / 2; scene.add(frame);
      frame.add(roundedBox(fw, fh, 0.035, 0.008, walnut, 0, 0, 0));
      frame.add(box(fw - 0.04, fh - 0.04, 0.034, track(new THREE.MeshStandardMaterial({ color: 0xf2ead8, roughness: 0.9 })), 0, 0, 0.001));   // mat
      const mat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 }));
      const pic = new THREE.Mesh(new THREE.PlaneGeometry(fw - 0.1, fh - 0.1), mat); pic.position.set(0, 0, 0.02); frame.add(pic);
      pic.userData.hit = hit; frames.push(pic);
      frame.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.castShadow = true; });
      build(mat);
    };
    photosRef.current.forEach((url, i) => hang(PHOTO_SPOTS[i], { kind: 'photo', url }, mat => texLoader.load(url, t => { t.colorSpace = THREE.SRGBColorSpace; track(t); mat.map = t; mat.needsUpdate = true; }, undefined, () => { /* keep the blank mat */ })));
    mementosRef.current.forEach((m, i) => {
      const artUrl = `/api/game/art/${encodeURIComponent(m.itemId)}`; const hit: FrameHit = { kind: 'memento', memento: m, artUrl: null };
      hang(MEMENTO_SPOTS[i], hit, mat => {
        const card = track(mementoTex(m.name, m.note)); mat.map = card; mat.needsUpdate = true;
        if (m.picture) { const img = new Image(); img.onload = () => { if (disposed || hit.artUrl) return; mat.map = track(mementoPictureTex(img, m.name)); mat.needsUpdate = true; }; img.src = m.picture; }
        texLoader.load(artUrl, t => { t.colorSpace = THREE.SRGBColorSpace; track(t); mat.map = t; mat.needsUpdate = true; hit.artUrl = artUrl; }, undefined, () => { /* no art on this server: the card stays */ });
      });
    });


    // framed painting + wall sconce
    const painting = new THREE.Group(); painting.position.set(1.45, 1.95, -D / 2 + 0.07); scene.add(painting);
    painting.add(box(0.62, 0.48, 0.03, walnut, 0, 0, 0)); painting.add(box(0.54, 0.4, 0.035, track(new THREE.MeshStandardMaterial({ map: track(noiseTex(256, 192, ctx => { const g = ctx.createLinearGradient(0, 0, 0, 192); g.addColorStop(0, '#9fb6cf'); g.addColorStop(0.55, '#5f7f8f'); g.addColorStop(1, '#3f5a3e'); ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 192); ctx.fillStyle = '#2d4a3a'; ctx.beginPath(); ctx.moveTo(0, 150); ctx.lineTo(80, 90); ctx.lineTo(150, 130); ctx.lineTo(256, 100); ctx.lineTo(256, 192); ctx.lineTo(0, 192); ctx.fill(); })), roughness: 0.8 })), 0, 0, 0.004));
    const sconce = new THREE.Group(); sconce.position.set(0.85, 1.9, -D / 2 + 0.1); scene.add(sconce);
    sconce.add(box(0.1, 0.22, 0.06, brass, 0, 0, 0)); const sconceGlass = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 6, 1, true), track(new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffc070, emissiveIntensity: 0.9, side: THREE.DoubleSide }))); sconceGlass.position.set(0, 0.04, 0.06); sconce.add(sconceGlass);
    const sconceLight = new THREE.PointLight(0xffc27a, 3, 4, 2); sconceLight.position.set(0, 0.08, 0.12); sconce.add(sconceLight);
    // record player: the pack GLB on the cabinet (placeholder box until it loads)
    const rpSlot = new THREE.Group(); rpSlot.position.set(0.2, 0.89, 0); cabinet.add(rpSlot);
    const rpPlaceholder = box(0.42, 0.1, 0.34, walnutDark, 0, 0.05, 0); rpSlot.add(rpPlaceholder);
    let platter: THREE.Object3D | null = null;
    void loadGlb(MODEL_URLS.recordPlayer).then(src => {
      if (!src || disposed) return;
      const m = cloneGlb(src); m.scale.setScalar(0.55);
      const plat = nodeByName(m, 'Platter'); if (plat) platter = plat;
      rpSlot.remove(rpPlaceholder); rpSlot.add(m);
    });
    // a pothos on the cabinet corner
    const planter = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.07, 0.14, 14), track(new THREE.MeshStandardMaterial({ color: 0x8e9c86, roughness: 0.6 }))); planter.position.set(-0.6, 0.96, 0.05); cabinet.add(planter);
    for (let i = 0; i < 12; i++) { const leaf = new THREE.Mesh(new THREE.CircleGeometry(0.05, 8), ivy); leaf.position.set(-0.6 + Math.sin(i * 2.1) * 0.14, 1.0 + Math.sin(i) * 0.06 - (i > 6 ? (i - 6) * 0.1 : 0), 0.05 + Math.cos(i * 1.7) * 0.12); leaf.rotation.set(-0.5 + Math.sin(i), i * 0.7, 0); cabinet.add(leaf); }

    // clutter (shown until the player declutters today): papers, a mug, socks, a thrown blanket
    const clutter = new THREE.Group(); scene.add(clutter);
    const paper = track(new THREE.MeshStandardMaterial({ color: 0xe9e2d2, roughness: 1 }));
    for (let i = 0; i < 6; i++) { const p = box(0.21, 0.004, 0.3, paper, 0.3 + Math.sin(i * 2.3) * 0.5, 0.02 + i * 0.002, 1.3 + Math.cos(i * 1.9) * 0.4); p.rotation.y = i * 0.7; clutter.add(p); }
    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.09, 16), track(new THREE.MeshStandardMaterial({ color: 0x3a3f5c, roughness: 0.5 }))); mug.position.set(0.95, 0.06, 0.9); clutter.add(mug);
    const sock = track(new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 1 })); for (const [x, z] of [[-1.2, 1.6], [1.4, 1.5]]) { const s = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.12, 4, 8), sock); s.rotation.z = Math.PI / 2; s.rotation.y = x; s.position.set(x, 0.035, z); clutter.add(s); }
    const blanket = roundedBox(0.34, 0.07, 0.3, 0.03, track(new THREE.MeshStandardMaterial({ color: 0x8a6f4e, roughness: 1 })), -0.36, 0.66, 0.1); blanket.rotation.z = 0.25; chair.add(blanket); clutter.add(new THREE.Group()); // the blanket rides on the arm; toggled with the clutter group
    const setClean = (clean: boolean) => { clutter.visible = !clean; blanket.visible = !clean; };
    setClean(cleanRef.current);

    // ── lighting: amber lamp (above), cool window fill, soft ambient ──
    scene.add(new THREE.HemisphereLight(0x8aa0d8, 0x3a2a1c, 0.36));
    const windowFill = new THREE.DirectionalLight(dl.window.light, dl.window.lightIntensity); windowFill.position.set(-0.6, 2.0, -D / 2 + 0.2); windowFill.target.position.set(-0.3, 0.6, 0.8);
    const windowGlow = new THREE.PointLight(dl.window.light, 5 * (0.6 + 0.4 * dl.lamps), 6, 1.6); windowGlow.position.set(WX, WY, wz + 0.4); scene.add(windowGlow); windowFill.castShadow = true; windowFill.shadow.mapSize.set(2048, 2048); windowFill.shadow.bias = -0.0008; windowFill.shadow.normalBias = 0.02; windowFill.shadow.camera.left = -3; windowFill.shadow.camera.right = 3; windowFill.shadow.camera.top = 3; windowFill.shadow.camera.bottom = -3; scene.add(windowFill, windowFill.target);
    const faceKey = new THREE.PointLight(0xffd3a0, 2.2, 3.5, 2); faceKey.position.set(-1.1, 1.6, 1.4); scene.add(faceKey); // keeps the face readable

    // ── Vinyl seated (or standing at the window) ──
    let rig: CharacterRig | null = null;
    let cancelled = false;
    let feet: THREE.Mesh | null = null;
    const seatPos = new THREE.Vector3(); let seatYaw = 0;
    const windowPos = new THREE.Vector3(WX + 0.25, 0, wz + 0.95);   // a step back from the sill, a little right of the window's centre
    let atWindow = false, walking: 'none' | 'toWindow' | 'toSeat' = 'none';
    const walkFrom = new THREE.Vector3(); let walkT = 0;
    // the route between the chair and the window goes round the chair, not through its back: a step out in front of
    // the seat, round the chair's right side (the side table is on the left), up the room, then across to the window
    const seatFront = new THREE.Vector3(), seatSide = new THREE.Vector3(), roomMid = new THREE.Vector3(0.45, 0, -0.35);
    let walkPath: THREE.Vector3[] = []; let walkLeg = 0; let yawGoal = 0;
    const routeTo = (win: boolean) => {
      seatFront.set(seatPos.x + Math.sin(seatYaw - (rig?.yawOffset ?? 0)) * 0.6, 0, seatPos.z + Math.cos(seatYaw - (rig?.yawOffset ?? 0)) * 0.6);
      seatSide.set(0.45, 0, seatFront.z);
      const out = [seatFront, seatSide, roomMid, windowPos];
      return win ? out : [roomMid, seatSide, seatFront, seatPos];
    };
    const turnToward = (r: CharacterRig, from: THREE.Vector3, to: THREE.Vector3) => { yawGoal = Math.atan2(to.x - from.x, to.z - from.z) + r.yawOffset; };
    const easeYaw = (r: CharacterRig, dt: number) => { let d = yawGoal - r.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); r.root.rotation.y += d * (1 - Math.exp(-dt * 9)); };
    loadAvatarRig(avatarId, avatarSpriteUrl(avatarId) ?? '/game/avatars/body/vinyl.png').then(r => {
      if (cancelled) { r.dispose(); return; }
      rig = r;
      r.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = false; } });
      // seat anchor: the rig's feet are at y 0 and its hips at ~0.53 in the Sit clip (thighs resting on the 0.42 cushion top); the anchor is the floor point under the hips
      const a = new THREE.Vector3(); seatAnchor.getWorldPosition(a);
      seatPos.set(a.x, 0, a.z); seatYaw = chair.rotation.y + r.yawOffset;
      r.root.position.copy(seatPos); r.root.rotation.y = seatYaw; // facing the room, same turn as the chair
      r.setMode(r.canSit ? 'sit' : 'idle');
      scene.add(r.root);
      // contact shadow on the rug under the feet (follows them to the window)
      feet = new THREE.Mesh(new THREE.CircleGeometry(0.42, 32), track(new THREE.MeshBasicMaterial({ color: 0x000000, map: softDotTexture(), transparent: true, opacity: 0.3, depthWrite: false })));
      feet.rotation.x = -Math.PI / 2; feet.position.set(a.x, 0.015, a.z + 0.42); feet.scale.set(1, 0.6, 1); scene.add(feet);
      if (viewRef.current === 'window') { r.root.position.copy(windowPos); r.root.rotation.y = Math.PI + r.yawOffset; r.setMode('idle'); atWindow = true; feet.position.set(windowPos.x, 0.015, windowPos.z); }
      readyRef.current?.();
    });

    // ── camera: fixed, seated eye level, slight three-quarter from the right; room for the controls on the right ──
    const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 60);
    const side = new URLSearchParams(window.location.search).get('homecam') === 'side';
    // where the camera wants to be for the current view; the frame loop eases toward it
    const camGoal = new THREE.Vector3(), lookGoal = new THREE.Vector3(), lookNow = new THREE.Vector3(); let camSnap = true;
    const place = () => {
      const w = host.clientWidth || 1, h = host.clientHeight || 1;
      // the part of the screen the Home panel leaves open: the sheet covers the bottom on phones, the docked panel the right on desktop
      const v = Math.max(120, Math.min(h, h - (insetRef.current || 0)));
      const vw = Math.max(160, Math.min(w, w - (rightRef.current || 0)));
      const portrait = v > vw;
      // the camera follows to the window only once the companion has rounded the chair (otherwise she walks out of frame)
      const atWin = viewRef.current === 'window' && (atWindow || (walking === 'toWindow' && walkLeg >= 2));
      let fovVis: number; // vertical field of view across the visible part, degrees
      if (side) { fovVis = 40; camGoal.set(1.7, 1.15, 1.5); lookGoal.set(-0.55, 0.6, 0.45); }
      else if (atWin) {
        // over the companion's shoulder, looking out at the coast
        if (portrait || v / vw < 0.9) { camGoal.set(WX + 0.55, 1.5, wz + 2.9); lookGoal.set(WX - 0.05, 1.25, wz - 1.5); const DEG = Math.PI / 180; fovVis = Math.min(78, Math.max(44, 2 * Math.atan(Math.tan(26 * DEG) * v / vw) / DEG)); }
        else { camGoal.set(WX + 1.05, 1.5, wz + 2.6); lookGoal.set(WX - 0.1, 1.25, wz - 1.5); fovVis = 44; }
      }
      else if (portrait || v / vw < 0.9) {
        // phones: stand back and frame the whole seated companion, the chair and the lamp. Narrow screens were
        // cropping hard (a fixed vertical angle on a tall screen leaves a very thin slice of the room sideways),
        // so the angle is set from the width: about 2.6 m of room across at the chair.
        camGoal.set(0.35, 1.35, 3.3); lookGoal.set(-0.6, 0.72, 0.45);
        const DEG = Math.PI / 180, hHalf = 24 * DEG;
        fovVis = Math.min(78, Math.max(42, 2 * Math.atan(Math.tan(hHalf) * v / vw) / DEG));
      } else { fovVis = 40; camGoal.set(1.05, 1.2, 3.1); lookGoal.set(-0.6, 0.85, -0.2); }
      if (v < h || vw < w) {
        // shift the picture so its centre sits in the middle of the open part, not behind the panel or sheet:
        // render a larger virtual frame (Fw × Fh) whose centre lands at (vw/2, v/2) of the screen
        const Fw = 2 * w - vw, Fh = 2 * h - v;
        camera.aspect = Fw / Fh;
        camera.fov = 2 * Math.atan(Math.tan((fovVis / 2) * Math.PI / 180) * Fh / v) * 180 / Math.PI;
        camera.setViewOffset(Fw, Fh, w - vw, h - v, w, h);
      } else {
        camera.clearViewOffset(); camera.aspect = w / h; camera.fov = fovVis;
      }
      if (camSnap) { camera.position.copy(camGoal); lookNow.copy(lookGoal); camera.lookAt(lookNow); camSnap = false; }
      camera.updateProjectionMatrix(); renderer.setSize(w, h, false); composer?.setSize(w, h);
    };
    placeRef.current = place;
    // ambient occlusion: the contact darkening that makes a room read as solid. Desktop only (phones keep the plain pass).
    const aoParam = new URLSearchParams(window.location.search).get('homeao');   // dev: ?homeao=1 / 0 forces it
    const wantAO = aoParam === '1';   // off by default: the 8-sample pass at 1× read as grain on every screen
    let composer: EffectComposer | null = null;
    if (wantAO) {
      composer = new EffectComposer(renderer); composer.setPixelRatio(1);   // AO at 1× is plenty and halves the fill cost on 2× screens
      composer.addPass(new RenderPass(scene, camera));
      const gtao = new GTAOPass(scene, camera, host.clientWidth || 1, host.clientHeight || 1);
      gtao.output = GTAOPass.OUTPUT.Default; gtao.blendIntensity = 0.85;
      gtao.updateGtaoMaterial({ radius: 0.32, distanceExponent: 1, thickness: 1, scale: 1, samples: 8, distanceFallOff: 1, screenSpaceRadius: false });
      gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, radiusExponent: 1, rings: 2, samples: 8 });
      composer.addPass(gtao); composer.addPass(new OutputPass());
    }
    const draw = () => { if (composer) composer.render(); else renderer.render(scene, camera); };
    place();
    const ro = new ResizeObserver(place); ro.observe(host);
    // tap a frame to look closer
    const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
    let downAt: [number, number] | null = null;
    const onDown = (e: PointerEvent) => { downAt = [e.clientX, e.clientY]; };
    const onUp = (e: PointerEvent) => {
      if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 8) { downAt = null; return; }
      downAt = null;
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects(frames, false)[0];
      if (hit) frameRef.current?.(hit.object.userData.hit as FrameHit);
    };
    renderer.domElement.addEventListener('pointerdown', onDown); renderer.domElement.addEventListener('pointerup', onUp);
    renderer.domElement.style.cursor = 'pointer';

    const clock = new THREE.Clock(); let raf = 0; let t = 0;
    const loop = () => {
      const dt = Math.min(0.05, clock.getDelta()); t += dt;
      rig?.update(dt);
      // view change: walk to the window (or back to the chair), then settle into idle / sit
      const wantWin = viewRef.current === 'window';
      if (rig && walking === 'none' && wantWin !== atWindow) {
        walking = wantWin ? 'toWindow' : 'toSeat'; walkPath = routeTo(wantWin); walkLeg = 0; walkFrom.copy(rig.root.position); walkT = 0; rig.setMode('walk');
        turnToward(rig, walkFrom, walkPath[0]);
      }
      if (rig && walking !== 'none') {
        const to = walkPath[walkLeg]; const dist = walkFrom.distanceTo(to); walkT = Math.min(1, walkT + dt * 1.1 / Math.max(0.25, dist));
        rig.root.position.lerpVectors(walkFrom, to, walkT);
        easeYaw(rig, dt);
        feet?.position.set(rig.root.position.x, 0.015, rig.root.position.z);
        if (walkT === 1) {
          walkLeg++;
          if (walkLeg < walkPath.length) { walkFrom.copy(to); walkT = 0; turnToward(rig, walkFrom, walkPath[walkLeg]); if (walking === 'toWindow' && walkLeg === 2) place(); }
          else {
            atWindow = walking === 'toWindow'; walking = 'none';
            if (atWindow) { yawGoal = Math.PI + rig.yawOffset; rig.setMode('idle'); }
            else { yawGoal = seatYaw; rig.root.rotation.y = seatYaw; rig.setMode(rig.canSit ? 'sit' : 'idle'); feet?.position.set(seatPos.x, 0.015, seatPos.z + 0.42); }
          }
        }
      } else if (rig && atWindow) easeYaw(rig, dt);   // finish the turn to the glass after the last step
      { const k = 1 - Math.exp(-dt * 3.2); camera.position.lerp(camGoal, k); lookNow.lerp(lookGoal, k); camera.lookAt(lookNow); }
      if (platter) platter.rotation.y += dt * 2.2;
      lampLight.intensity = 11 + Math.sin(t * 6.3) * 0.3;
      setClean(cleanRef.current);
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    (window as unknown as { __home?: unknown }).__home = { render: () => { draw(); return renderer.domElement; }, step: (dt: number, n = 1) => { for (let i = 0; i < n; i++) rig?.update(dt); }, settle: () => { camera.position.copy(camGoal); lookNow.copy(lookGoal); camera.lookAt(lookNow); }, debug: () => ({ rig: !!rig, atWindow, walking, view: viewRef.current, clean: cleanRef.current }) };

    return () => {
      cancelled = true; disposed = true; cancelAnimationFrame(raf); ro.disconnect(); placeRef.current = null;
      renderer.domElement.removeEventListener('pointerdown', onDown); renderer.domElement.removeEventListener('pointerup', onUp);
      rig?.dispose(); scene.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry?.dispose(); });
      disposables.forEach(d => d.dispose()); disposeObject(clutter); env.dispose(); pm.dispose(); composer?.dispose(); renderer.dispose(); renderer.domElement.remove();
      delete (window as unknown as { __home?: unknown }).__home;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avatarId, photosKey, mementosKey]);

  // the sheet grew, shrank or was minimised, or the view changed: reframe without rebuilding the room
  useEffect(() => { placeRef.current?.(); }, [bottomInset, rightInset, view]);

  return <div ref={hostRef} style={{ position: 'absolute', inset: 0 }} />;
}
