/**
 * Edg3 Game — Vinyl builder v3: the turnaround sheet IS the texture.
 *
 * The body is shaped to the sheet's measured proportions (hairline / eyes / chin / shoulders / hem /
 * crotch / knee / shoe / sole), built in the sheet's A-pose, and every triangle is textured by
 * projecting one of the three cutout views (front, left side, back) onto it, chosen by the face
 * normal. So the face, the curls (as clumps over the scalp), the embroidered satin bomber, the
 * cargo pockets and the high-tops all come straight from the artwork rather than from hand painting.
 * Rig: 17 bones, blended weights at the joints; in-place Idle + Walk clips. Exported through
 * GLTFExporter like v2; `loadVinylRig` needs no changes (front +z, feet at y = 0, Idle / Walk).
 */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const VINYL_HEIGHT = 1.8;

// ── sheet geometry (image px of the 1536×1024 sheet; cutouts start at y = 20) ─────────────────
const PX_PER_M = 959 / 1.8;           // figure spans y 20 → 979
const SHEET_FEET_Y = 979;
const CUT_Y0 = 20;
const VIEWS = {
  front: { file: '/game/dev-out/ref-front-2x.png', x0: 73, cx: 311, w: 476, h: 960, mirrorX: false },
  back: { file: '/game/dev-out/ref-back.png', x0: 984, cx: 1220, w: 471, h: 960, mirrorX: true },
  side: { file: '/game/dev-out/ref-side.png', x0: 670, cx: 763, w: 187, h: 959, mirrorX: false },
} as const;
type ViewKey = keyof typeof VIEWS;
const VIEW_INDEX: Record<ViewKey, number> = { front: 0, side: 1, back: 2 };

/** uv for a world point under a given view's orthographic projection (image y down → v up). */
function projectUV(view: ViewKey, x: number, y: number, z: number): [number, number] {
  const v = VIEWS[view];
  const lateral = view === 'side' ? z : x;          // the side figure faces +x in the sheet: his front (+z) is image-right
  const px = v.cx + (v.mirrorX ? -lateral : lateral) * PX_PER_M - v.x0;
  const py = SHEET_FEET_Y - y * PX_PER_M - CUT_Y0;
  return [Math.min(1, Math.max(0, px / v.w)), Math.min(1, Math.max(0, 1 - py / v.h))];
}

/** A tube through elliptical rings (cx, y, rx, rz, cz). Open ends; optional flat caps. Outward normals guaranteed. */
function ringTube(rings: Array<{ y: number; cx: number; rx: number; rz: number; cz?: number }>, seg = 24, capTop = false, capBottom = false): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  rings.forEach(r => { for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2; pos.push(r.cx + Math.cos(a) * r.rx, r.y, (r.cz ?? 0) + Math.sin(a) * r.rz); } });
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < seg; j++) {
    const a = i * seg + j, b = i * seg + (j + 1) % seg, c = (i + 1) * seg + j, d = (i + 1) * seg + (j + 1) % seg;
    idx.push(a, b, c, b, d, c);
  }
  const cap = (ring: number, up: boolean) => {
    const r = rings[ring]; const ci = pos.length / 3; pos.push(r.cx, r.y, r.cz ?? 0);
    for (let j = 0; j < seg; j++) { const a = ring * seg + j, b = ring * seg + (j + 1) % seg; if (up) idx.push(ci, a, b); else idx.push(ci, b, a); }
  };
  if (capTop) cap(rings.length - 1, true);
  if (capBottom) cap(0, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); g.setIndex(idx); g.computeVertexNormals();
  // make sure normals point outward (check one side vertex against its ring centre)
  const n = g.attributes.normal as THREE.BufferAttribute, r0 = rings[Math.floor(rings.length / 2)];
  const vi = Math.floor(rings.length / 2) * seg;
  const outward = (pos[vi * 3] - r0.cx) * n.getX(vi) + (pos[vi * 3 + 2] - (r0.cz ?? 0)) * n.getZ(vi);
  if (outward < 0) { const ix = g.getIndex()!; for (let i = 0; i < ix.count; i += 3) { const t = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, t); } g.computeVertexNormals(); }
  return g;
}

const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
function seeded(seed: number) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

type Weights = (y: number, x: number, z: number) => Array<[string, number]>;
type Part = { geo: THREE.BufferGeometry; weights: Weights; viewBias?: Partial<Record<ViewKey, number>>; /** pull the sampled footprint toward the part's own centreline so limb edges never hit the drawn silhouette */ shrink?: number; /** hair: own material, sampled from the back view's curl mass regardless of facing */ hair?: boolean; /** optional remap of the sample point from the vertex + face normal (null = unchanged) */ sampleAt?: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => [number, number, number] | null };

export interface BuiltVinyl { root: THREE.Group; mesh: THREE.SkinnedMesh; skeleton: THREE.Skeleton; clips: THREE.AnimationClip[]; atlas: HTMLCanvasElement | null }

function loadTex(url: string): THREE.Texture {
  const t = new THREE.TextureLoader().load(url);
  t.colorSpace = THREE.SRGBColorSpace; t.flipY = true; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.userData.mimeType = 'image/jpeg'; // export as JPEG: the sheet cutouts have no alpha, and PNG pushed the GLB past 10 MB
  return t;
}

export function buildVinyl(): BuiltVinyl {
  const texFront = loadTex(VIEWS.front.file), texSide = loadTex(VIEWS.side.file), texBack = loadTex(VIEWS.back.file);
  const mk = (map: THREE.Texture, name: string) => new THREE.MeshStandardMaterial({ map, roughness: 0.62, metalness: 0.05, name });
  const materials = [mk(texFront, 'Sheet front'), mk(texSide, 'Sheet side'), mk(texBack, 'Sheet back'), Object.assign(mk(texBack, 'Hair'), { roughness: 0.5 })];

  // ── bones ──
  const bone = (name: string, x: number, y: number, z: number, parent?: THREE.Bone) => { const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z); parent?.add(b); return b; };
  const root = bone('root', 0, 0, 0);
  const hips = bone('hips', 0, 0.9, 0, root);
  const chest = bone('chest', 0, 0.24, 0, hips);      // 1.14
  const neck = bone('neck', 0, 0.36, 0, chest);       // 1.50
  const head = bone('head', 0, 0.06, 0, neck);        // 1.56
  const upperArmL = bone('upperArmL', 0.235, 0.26, 0, chest);   // 1.40
  const forearmL = bone('forearmL', 0.045, -0.23, 0, upperArmL);  // elbow ≈ (0.28, 1.17)
  const handL = bone('handL', 0.11, -0.25, 0, forearmL);          // wrist ≈ (0.39, 0.92)
  const upperArmR = bone('upperArmR', -0.235, 0.26, 0, chest);
  const forearmR = bone('forearmR', -0.045, -0.23, 0, upperArmR);
  const handR = bone('handR', -0.11, -0.25, 0, forearmR);
  const thighL = bone('thighL', 0.095, -0.03, 0, hips);          // 0.87
  const shinL = bone('shinL', 0, -0.38, 0, thighL);              // 0.49
  const footL = bone('footL', 0, -0.39, 0, shinL);               // 0.10
  const thighR = bone('thighR', -0.095, -0.03, 0, hips);
  const shinR = bone('shinR', 0, -0.38, 0, thighR);
  const footR = bone('footR', 0, -0.39, 0, shinR);
  const bones = [root, hips, chest, neck, head, upperArmL, forearmL, handL, upperArmR, forearmR, handR, thighL, shinL, footL, thighR, shinR, footR];
  const boneIndex = new Map(bones.map((b, i) => [b.name, i]));

  // ── parts (world space, A-pose like the sheet) ──
  const parts: Part[] = [];
  const add = (geo: THREE.BufferGeometry, weights: Weights, viewBias?: Part['viewBias'], shrink?: number) => parts.push({ geo, weights, viewBias, shrink });
  const one = (n: string): Weights => () => [[n, 1]];

  // head: a rounder, fuller skull like the sheet (full cheeks, soft round jaw, short chin that sits just above
  // the collar). Re-measured on the front cutout (2026-12-01): brows 1.655, eyes 1.638, nose tip 1.60, mouth 1.575,
  // chin 1.525, hair top 1.79. The eyes sit on the skull's equator; the earlier numbers were ~3 cm high, which put
  // the nose bump between the eyes and the beard on the neck.
  const headG = new THREE.SphereGeometry(0.1, 56, 40);
  { const p = headG.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const t = y / 0.1; // -1 chin … +1 crown
      const jaw = t < 0 ? 1 - 0.16 * Math.pow(-t, 2.2) : 1;            // gentle taper: the sphere already narrows toward the chin
      const cheek = 1 + 0.08 * Math.exp(-Math.pow((t + 0.2) / 0.38, 2)); // full cheeks around the mouth line
      const chinZ = t < -0.55 && z > 0 ? 1 + 0.1 * (-t - 0.55) : 1;       // the chin comes forward a touch
      x *= 1.03 * jaw * cheek; z *= (z > 0 ? 0.98 * chinZ : 1.04) * jaw;
      y *= t < 0 ? 1.1 : 1.0;                                             // the chin reaches the sheet's chin row (1.525)
      // the jaw: below t = -0.7 the ball is flattened into a chin plane (local y ≈ -0.085 … -0.095) and its footprint
      // eases toward the neck radius, so the chin bottom is a short, flat underside that meets the neck — not a ball
      // that keeps going down into a long bare "second chin"
      if (t < -0.8) {
        const under = (-t - 0.8) / 0.2;                                   // 0 at the jaw line … 1 at the very bottom
        y = -0.106 - under * 0.006;
        const rad = Math.hypot(x, z), want = THREE.MathUtils.lerp(rad, 0.056, under * under);
        if (rad > 1e-6) { x *= want / rad; z *= want / rad; }
      }
      p.setXYZ(i, x, y, z);
    }
    headG.computeVertexNormals(); headG.translate(0, 1.638, 0.0);
    // underside triangles (normal pointing down) sample the sheet's chin row, squeezed to the chin width, so the
    // flat of the jaw carries the beard tip / under-chin shade rather than neck or collar pixels
    // underside → the sheet's chin row; the outer cheeks keep sampling cheek pixels (continuous remap, no seam), never the ear/hair edge
    const cheekX = (x: number) => { const a = Math.abs(x); return Math.sign(x) * (a <= 0.065 ? a : 0.065 + (a - 0.065) * 0.45); };
    parts.push({ geo: headG, weights: one('head'), viewBias: { front: 0.95, back: 0.3 }, sampleAt: (x, y, z, _nx, ny) => ny < -0.8 ? [x * 0.8, 1.528, z] : [cheekX(x), y, z] }); }
  // nose + ears (at the sheet's nose / ear height)
  { const nose = new THREE.SphereGeometry(0.014, 14, 10); nose.scale(0.8, 1.1, 0.9); nose.translate(0, 1.602, 0.094); add(nose, one('head'), { front: 3 }, 0.85);
    for (const s of [-1, 1]) { const ear = new THREE.SphereGeometry(0.02, 12, 10); ear.scale(0.5, 1.1, 0.8); ear.translate(s * 0.1, 1.632, -0.012); add(ear, one('head'), { side: 0.4 }); } }
  // curls: clumps over the scalp (above the hairline in front, down to the nape at the back)
  { const rnd = seeded(11);
    const clumps: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 330; i++) {
      // spherical coords on the scalp
      const u = rnd(), v = rnd();
      const phi = u * Math.PI * 2, theta = Math.acos(1 - v * 0.82); // from the crown down to ~ 0.82 of the hemisphere
      const sx = Math.sin(theta) * Math.cos(phi), sy = Math.cos(theta), sz = Math.sin(theta) * Math.sin(phi);
      // hairline from the sheet: high forehead in front, around the ears at the sides, nape at the back
      const yWorld = 1.638 + sy * 0.105;
      if (sz > 0.2 && yWorld < 1.70 + (sz - 0.2) * 0.07) continue;
      if (Math.abs(sx) > 0.6 && sz > -0.3 && yWorld < 1.64) continue;
      if (sz < -0.3 && yWorld < 1.56) continue;
      const r = 0.015 + rnd() * 0.017;
      const c = new THREE.SphereGeometry(r, 7, 5); c.scale(1 + rnd() * 0.6, 0.8 + rnd() * 0.5, 1); c.rotateY(rnd() * Math.PI);
      const top = Math.max(0, sy - 0.45) * 0.05;                       // more volume on the crown, like the sheet
      const out = 0.1 + rnd() * 0.012 + top;
      c.translate(sx * out * 1.03, 1.641 + sy * out * 1.06, sz * out * (sz > 0.3 ? 0.93 : 1.0) - 0.012);
      clumps.push(c);
    }
    const hair = mergeGeometries(clumps, false)!; clumps.forEach(c => c.dispose());
    parts.push({ geo: hair, weights: one('head'), hair: true }); }
  // neck
  { const n = new THREE.CylinderGeometry(0.053, 0.06, 0.14, 24); n.translate(0, 1.51, 0.006); parts.push({ geo: n, weights: (y) => [['chest', 1 - smooth(1.49, 1.55, y)], ['head', smooth(1.49, 1.55, y)]], viewBias: { front: 0.3 }, sampleAt: (x, y, z) => [0.035 + x * 0.2, 1.6, z * 0.5] }); }   // plain cheek skin: the rows under the chin are beard tip + collar

  // torso: silhouette measured off the sheet per row (front half-width rx, side depth rz); boxy bomber, knit hem pulls in
  { const T: Array<[number, number, number]> = [[0.93, 0.17, 0.105], [0.97, 0.18, 0.11], [1.0, 0.18, 0.11], [1.04, 0.205, 0.117], [1.07, 0.21, 0.116], [1.1, 0.213, 0.12], [1.14, 0.215, 0.121], [1.17, 0.215, 0.118], [1.21, 0.213, 0.116], [1.24, 0.21, 0.114], [1.27, 0.207, 0.111], [1.31, 0.203, 0.105], [1.34, 0.2, 0.103], [1.38, 0.195, 0.094], [1.41, 0.178, 0.08], [1.445, 0.125, 0.068], [1.48, 0.095, 0.064], [1.505, 0.08, 0.06]];
    const torso = ringTube(T.map(([y, rx, rz]) => ({ y, cx: 0, rx, rz, cz: -0.005 })), 40, true, false);
    add(torso, (y) => y > 1.1 ? [['chest', 1]] : [['chest', 1 - smooth(1.1, 0.97, y)], ['hips', smooth(1.1, 0.97, y)]]); }
  // pelvis / belt
  { const pv = new THREE.SphereGeometry(0.165, 32, 20); pv.scale(1.0, 0.7, 0.62); pv.translate(0, 0.9, 0);
    add(pv, (y) => [['hips', 1 - smooth(0.9, 0.8, y) * 0.5], ['thighL', smooth(0.9, 0.8, y) * 0.25], ['thighR', smooth(0.9, 0.8, y) * 0.25]]); }

  // arms: one puffy sleeve tube per side following the sheet's A-pose (centreline + radius per height), then the hand
  const ARM: Array<[number, number, number]> = [[1.405, 0.175, 0.035], [1.37, 0.21, 0.05], [1.33, 0.222, 0.05], [1.27, 0.24, 0.055], [1.2, 0.262, 0.063], [1.17, 0.277, 0.08], [1.1, 0.305, 0.075], [1.04, 0.33, 0.072], [1.0, 0.345, 0.06], [0.96, 0.372, 0.047], [0.92, 0.388, 0.038], [0.885, 0.4, 0.036]];
  for (const s of [1, -1]) {
    const side = s > 0 ? 'L' : 'R';
    const sleeve = ringTube(ARM.map(([y, cx, r]) => ({ y, cx: s * cx, rx: r, rz: r * 0.92, cz: 0.03 })), 22, false, true);
    add(sleeve, (y) => y > 1.2 ? [['upperArm' + side, 1]] : y > 0.98 ? [['upperArm' + side, 1 - smooth(1.2, 1.12, y)], ['forearm' + side, smooth(1.2, 1.12, y)]] : [['forearm' + side, 1 - smooth(0.98, 0.9, y)], ['hand' + side, smooth(0.98, 0.9, y)]], { front: 1.2, back: 1.0 }, 0.9);
    const hand = new THREE.SphereGeometry(0.046, 16, 12); hand.scale(0.75, 1.35, 0.5); hand.rotateZ(-s * 0.12); hand.translate(s * 0.418, 0.84, 0.035); add(hand, one('hand' + side), { front: 1.2, back: 1.0 }, 0.8);
    // legs: cargo thigh (wide), shin tapering to the cuff, high-top + sole
    const th = new THREE.CapsuleGeometry(0.085, 0.3, 6, 22); th.translate(0, -0.17, 0); th.scale(1, 1, 0.95); th.translate(s * 0.1, 0.87, 0);
    add(th, (y) => [['thigh' + side, 1 - smooth(0.58, 0.46, y)], ['shin' + side, smooth(0.58, 0.46, y)]], undefined, 0.9);
    const sn = new THREE.CylinderGeometry(0.058, 0.078, 0.36, 22); sn.translate(s * 0.1, 0.33, 0.005);
    add(sn, (y) => [['shin' + side, 1 - smooth(0.2, 0.12, y)], ['foot' + side, smooth(0.2, 0.12, y)]], undefined, 0.9);
    const cuff = new THREE.CylinderGeometry(0.062, 0.062, 0.06, 22); cuff.translate(s * 0.1, 0.18, 0.005); add(cuff, one('foot' + side));
    const upper = new THREE.BoxGeometry(0.11, 0.14, 0.24, 2, 2, 3); upper.translate(s * 0.1, 0.1, 0.035);
    { const p = upper.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const z = p.getZ(i) - 0.035, y = p.getY(i); if (z > 0.08) p.setY(i, y - (y - 0.03) * 0.35); } upper.computeVertexNormals(); }
    add(upper, one('foot' + side), { side: 0.35 }, 0.9);
    const sole = new THREE.BoxGeometry(0.12, 0.035, 0.26); sole.translate(s * 0.1, 0.018, 0.035); add(sole, one('foot' + side), { side: 0.5 });
  }

  // ── merge, projection uvs + view groups, skin weights ──
  const nonIdx = parts.map(p => p.geo.index ? p.geo.toNonIndexed() : p.geo);
  const merged = mergeGeometries(nonIdx, true)!;
  const pos = merged.attributes.position as THREE.BufferAttribute;
  const nrm = merged.attributes.normal as THREE.BufferAttribute;
  const count = pos.count;
  const uv = new Float32Array(count * 2), skinIndex = new Uint16Array(count * 4), skinWeight = new Float32Array(count * 4);
  const triView = new Uint8Array(count / 3);
  const groups = merged.groups;
  groups.forEach((grp, pi) => {
    const part = parts[pi];
    let cxP = 0, czP = 0;
    if (part.shrink) { const bb = new THREE.Box3(); for (let v = grp.start; v < grp.start + grp.count; v++) bb.expandByPoint(new THREE.Vector3(pos.getX(v), pos.getY(v), pos.getZ(v))); cxP = (bb.min.x + bb.max.x) / 2; czP = (bb.min.z + bb.max.z) / 2; }
    for (let v = grp.start; v < grp.start + grp.count; v += 3) {
      // face normal → view (bias lets a part prefer a view, e.g. the face prefers the front)
      const nx = (nrm.getX(v) + nrm.getX(v + 1) + nrm.getX(v + 2)) / 3, nz = (nrm.getZ(v) + nrm.getZ(v + 1) + nrm.getZ(v + 2)) / 3;
      const ny = (nrm.getY(v) + nrm.getY(v + 1) + nrm.getY(v + 2)) / 3;
      const bias = part.viewBias ?? {};
      const scoreFront = Math.max(0, nz) + (bias.front ?? 0), scoreBack = Math.max(0, -nz) + (bias.back ?? 0), scoreSide = Math.abs(nx) + (bias.side ?? 0);
      const view: ViewKey = part.hair ? 'back' : scoreFront >= scoreBack && scoreFront >= scoreSide ? 'front' : scoreBack >= scoreSide ? 'back' : 'side';
      triView[v / 3] = part.hair ? 3 : VIEW_INDEX[view];
      for (let k = 0; k < 3; k++) {
        const x = pos.getX(v + k), y = pos.getY(v + k), z = pos.getZ(v + k);
        const sk = part.shrink ?? 1;
        const remap = part.sampleAt?.(x, y, z, nx, ny, nz) ?? null;
        const [u, vv] = part.hair
          ? projectUV('back', x * 0.75, 1.71 + (y - 1.71) * 0.7, z)
          : remap ? projectUV(view, remap[0], remap[1], remap[2])
          : projectUV(view, sk === 1 ? x : cxP + (x - cxP) * sk, y, sk === 1 ? z : czP + (z - czP) * sk);
        uv[(v + k) * 2] = u; uv[(v + k) * 2 + 1] = vv;
        const ws = part.weights(y, x, z).filter(([, w]) => w > 0.0001).slice(0, 4);
        const total = ws.reduce((a, [, w]) => a + w, 0) || 1;
        for (let j = 0; j < 4; j++) { skinIndex[(v + k) * 4 + j] = ws[j] ? boneIndex.get(ws[j][0])! : 0; skinWeight[(v + k) * 4 + j] = ws[j] ? ws[j][1] / total : 0; }
      }
    }
  });
  // reorder triangles by view so each view is one material group
  const order: number[] = [];
  for (let view = 0; view < 4; view++) for (let t = 0; t < triView.length; t++) if (triView[t] === view) order.push(t);
  const counts = [0, 1, 2, 3].map(view => triView.reduce((a, v) => a + (v === view ? 1 : 0), 0));
  const take = (src: ArrayLike<number>, itemSize: number, Ctor: { new(n: number): Float32Array | Uint16Array }) => {
    const out = new Ctor(count * itemSize);
    order.forEach((t, i) => { for (let k = 0; k < 3; k++) for (let c = 0; c < itemSize; c++) out[(i * 3 + k) * itemSize + c] = src[(t * 3 + k) * itemSize + c]; });
    return out;
  };
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(take(pos.array, 3, Float32Array), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(take(nrm.array, 3, Float32Array), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(take(uv, 2, Float32Array), 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(take(skinIndex, 4, Uint16Array), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(take(skinWeight, 4, Float32Array), 4));
  let start = 0; counts.forEach((c, view) => { g.addGroup(start, c * 3, view); start += c * 3; });
  const indexed = mergeVertices(g, 1e-5); g.dispose(); indexed.computeBoundingBox();
  merged.dispose();

  const mesh = new THREE.SkinnedMesh(indexed, materials); mesh.name = 'Vinyl Body'; mesh.frustumCulled = false;
  const skeleton = new THREE.Skeleton(bones);
  const group = new THREE.Group(); group.name = 'Vinyl';
  group.add(mesh); mesh.add(root); mesh.bind(skeleton);

  // ── clips (in place; arms stay in the modelled A-pose) ──
  const e = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
  const rot = (name: string, times: number[], eul: Array<[number, number, number]>) => new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, eul.flatMap(([x, y, z]) => e(x, y, z).toArray()));
  const posT = (name: string, times: number[], vals: Array<[number, number, number]>) => new THREE.VectorKeyframeTrack(`${name}.position`, times, vals.flat());
  const idle = new THREE.AnimationClip('Idle', 2.8, [
    posT('hips', [0, 1.4, 2.8], [[0, 0.9, 0], [0, 0.912, 0], [0, 0.9, 0]]),
    rot('chest', [0, 1.4, 2.8], [[0.02, 0, 0], [0.045, 0.02, 0], [0.02, 0, 0]]),
    rot('head', [0, 1.4, 2.8], [[-0.2, 0.04, 0.01], [-0.17, -0.05, -0.01], [-0.2, 0.04, 0.01]]),   // pitched ~10° up: the follow camera looks down at him
    rot('upperArmL', [0, 1.4, 2.8], [[0.03, 0, -0.02], [0.06, 0, -0.05], [0.03, 0, -0.02]]),
    rot('upperArmR', [0, 1.4, 2.8], [[0.03, 0, 0.02], [0.06, 0, 0.05], [0.03, 0, 0.02]]),
    rot('forearmL', [0, 2.8], [[-0.12, 0, 0], [-0.12, 0, 0]]), rot('forearmR', [0, 2.8], [[-0.12, 0, 0], [-0.12, 0, 0]]),
    rot('thighL', [0, 2.8], [[0, 0, 0], [0, 0, 0]]), rot('thighR', [0, 2.8], [[0, 0, 0], [0, 0, 0]]),
    rot('shinL', [0, 2.8], [[0, 0, 0], [0, 0, 0]]), rot('shinR', [0, 2.8], [[0, 0, 0], [0, 0, 0]]),
  ]);
  const T = [0, 0.25, 0.5, 0.75, 1.0], sw = 0.55, arm = 0.42;
  const walk = new THREE.AnimationClip('Walk', 1.0, [
    posT('hips', T, [[0, 0.895, 0], [0, 0.918, 0], [0, 0.895, 0], [0, 0.918, 0], [0, 0.895, 0]]),
    rot('thighL', T, [[-sw, 0, 0], [0, 0, 0], [sw, 0, 0], [0, 0, 0], [-sw, 0, 0]]),
    rot('thighR', T, [[sw, 0, 0], [0, 0, 0], [-sw, 0, 0], [0, 0, 0], [sw, 0, 0]]),
    rot('shinL', T, [[0.12, 0, 0], [0.1, 0, 0], [0.55, 0, 0], [0.95, 0, 0], [0.12, 0, 0]]),
    rot('shinR', T, [[0.55, 0, 0], [0.95, 0, 0], [0.12, 0, 0], [0.1, 0, 0], [0.55, 0, 0]]),
    rot('footL', T, [[-0.1, 0, 0], [0.05, 0, 0], [0.15, 0, 0], [0.3, 0, 0], [-0.1, 0, 0]]),
    rot('footR', T, [[0.15, 0, 0], [0.3, 0, 0], [-0.1, 0, 0], [0.05, 0, 0], [0.15, 0, 0]]),
    rot('upperArmL', T, [[arm, 0, -0.02], [0, 0, -0.02], [-arm, 0, -0.02], [0, 0, -0.02], [arm, 0, -0.02]]),
    rot('upperArmR', T, [[-arm, 0, 0.02], [0, 0, 0.02], [arm, 0, 0.02], [0, 0, 0.02], [-arm, 0, 0.02]]),
    rot('forearmL', T, [[-0.3, 0, 0], [-0.22, 0, 0], [-0.3, 0, 0], [-0.22, 0, 0], [-0.3, 0, 0]]),
    rot('forearmR', T, [[-0.3, 0, 0], [-0.22, 0, 0], [-0.3, 0, 0], [-0.22, 0, 0], [-0.3, 0, 0]]),
    rot('chest', T, [[0.05, 0.08, 0], [0.05, 0, 0], [0.05, -0.08, 0], [0.05, 0, 0], [0.05, 0.08, 0]]),
    rot('head', T, [[-0.18, -0.06, 0], [-0.18, 0, 0], [-0.18, 0.06, 0], [-0.18, 0, 0], [-0.18, -0.06, 0]]),
  ]);

  // Sit: relaxed in an armchair. Hips at seat height (0.44 m), thighs forward, shins down, a slight recline,
  // arms brought in from the A-pose and bent so the hands rest on the armrests; slow breathing on a ping-pong loop.
  const S = [0, 1.6, 3.2];
  const sit = new THREE.AnimationClip('Sit', 3.2, [
    posT('hips', S, [[0, 0.525, 0.02], [0, 0.535, 0.02], [0, 0.525, 0.02]]),
    rot('thighL', S, [[-1.25, 0, 0.08], [-1.25, 0, 0.08], [-1.25, 0, 0.08]]), rot('thighR', S, [[-1.25, 0, -0.08], [-1.25, 0, -0.08], [-1.25, 0, -0.08]]),
    rot('shinL', S, [[1.15, 0, 0], [1.15, 0, 0], [1.15, 0, 0]]), rot('shinR', S, [[1.15, 0, 0], [1.15, 0, 0], [1.15, 0, 0]]),
    rot('footL', S, [[0.05, 0, 0], [0.05, 0, 0], [0.05, 0, 0]]), rot('footR', S, [[0.05, 0, 0], [0.05, 0, 0], [0.05, 0, 0]]),
    rot('chest', S, [[-0.12, 0, 0], [-0.09, 0.01, 0], [-0.12, 0, 0]]),
    rot('head', S, [[0.02, 0.05, 0.01], [0.0, -0.04, -0.01], [0.02, 0.05, 0.01]]),
    rot('upperArmL', S, [[-0.2, 0, -0.4], [-0.22, 0, -0.4], [-0.2, 0, -0.4]]), rot('upperArmR', S, [[-0.2, 0, 0.4], [-0.22, 0, 0.4], [-0.2, 0, 0.4]]), // negative x = forward (as in the walk swing); forearms rest along the armrests
    rot('forearmL', S, [[-0.6, 0, 0], [-0.6, 0, 0], [-0.6, 0, 0]]), rot('forearmR', S, [[-0.6, 0, 0], [-0.6, 0, 0], [-0.6, 0, 0]]),
    rot('handL', S, [[0.25, 0, 0], [0.25, 0, 0], [0.25, 0, 0]]), rot('handR', S, [[0.25, 0, 0], [0.25, 0, 0], [0.25, 0, 0]]),
  ]);

  return { root: group, mesh, skeleton, clips: [idle, walk, sit], atlas: null };
}
