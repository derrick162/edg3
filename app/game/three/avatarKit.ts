/**
 * Edg3 Game — shared character-building kit (generalised from the Vinyl v3 builder).
 *
 * A character is a set of parts (world-space geometry in the turnaround's A-pose, with a skin-weight
 * function and a preferred projection view), textured by projecting one of the three sheet cutouts
 * (front, left side, back) onto each triangle by its face normal, merged into one SkinnedMesh over the
 * game's standard 17-bone humanoid skeleton, with in-place Idle / Walk and a seated Sit clip.
 * Conventions shared with `loadVinylRig` / `wrapRig`: front faces +z, feet at y = 0, metres.
 * Vinyl's own builder (vinylBuilder3.ts) is left as it was; new avatars build on this kit.
 */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type ViewKey = 'front' | 'side' | 'back';
export const VIEW_INDEX: Record<ViewKey, number> = { front: 0, side: 1, back: 2 };

export interface SheetView { file: string; x0: number; cx: number; w: number; y0: number; h: number; mirrorX: boolean }
/** One turnaround sheet: pixels per metre, the image row the feet stand on, and the three cutouts. */
export interface SheetSpec { pxPerM: number; feetY: number; views: Record<ViewKey, SheetView> }

/** uv for a world point under a view's orthographic projection (image y down → v up). */
export function projectUV(sheet: SheetSpec, view: ViewKey, x: number, y: number, z: number): [number, number] {
  const v = sheet.views[view];
  const lateral = view === 'side' ? z : x;          // the side figure faces +x in the sheet: its front (+z) is image-right
  const px = v.cx + (v.mirrorX ? -lateral : lateral) * sheet.pxPerM - v.x0;
  const py = sheet.feetY - y * sheet.pxPerM - v.y0;
  return [Math.min(1, Math.max(0, px / v.w)), Math.min(1, Math.max(0, 1 - py / v.h))];
}

/** A tube through elliptical rings (cx, y, rx, rz, cz). Open ends; optional flat caps. Outward normals guaranteed. */
export function ringTube(rings: Array<{ y: number; cx: number; rx: number; rz: number; cz?: number }>, seg = 24, capTop = false, capBottom = false): THREE.BufferGeometry {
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
  const n = g.attributes.normal as THREE.BufferAttribute, r0 = rings[Math.floor(rings.length / 2)];
  const vi = Math.floor(rings.length / 2) * seg;
  const outward = (pos[vi * 3] - r0.cx) * n.getX(vi) + (pos[vi * 3 + 2] - (r0.cz ?? 0)) * n.getZ(vi);
  if (outward < 0) { const ix = g.getIndex()!; for (let i = 0; i < ix.count; i += 3) { const t = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, t); } g.computeVertexNormals(); }
  return g;
}

export const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export function seeded(seed: number) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

export type Weights = (y: number, x: number, z: number) => Array<[string, number]>;
export type Part = {
  geo: THREE.BufferGeometry; weights: Weights; viewBias?: Partial<Record<ViewKey, number>>;
  /** pull the sampled footprint toward the part's own centreline so limb edges never hit the drawn silhouette */
  shrink?: number;
  /** hair: its own material (4th group); `hairUV` says where to sample */
  hair?: boolean;
  /** hair only: how far the sample point is pulled toward the hair centre (passed to `hairUV`; the builder's default when unset) */
  hairPull?: number;
  /** draw with this material group instead of the view's sheet material (e.g. a softer skin material for the head) */
  material?: number;
  /** optional remap of the sample point from the vertex + face normal (null = unchanged) */
  sampleAt?: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => [number, number, number] | null;
};

export interface BuiltCharacter { root: THREE.Group; mesh: THREE.SkinnedMesh; skeleton: THREE.Skeleton; clips: THREE.AnimationClip[]; atlas: HTMLCanvasElement | null }

export function loadSheetTex(url: string): THREE.Texture {
  const t = new THREE.TextureLoader().load(url);
  t.colorSpace = THREE.SRGBColorSpace; t.flipY = true; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.userData.mimeType = 'image/jpeg'; // export as JPEG: the cutouts have no alpha, and PNG pushes a GLB past 10 MB
  return t;
}

/** The standard humanoid skeleton. Positions are parent-relative; the layout gives the joints in world metres. */
export interface BoneLayout {
  hipsY: number; chestY: number; neckY: number; headY: number;
  shoulder: [number, number]; elbow: [number, number]; wrist: [number, number];   // world (x, y) of the left-side joints
  thighX: number; thighY: number; kneeY: number; ankleY: number;
}
export function makeBones(L: BoneLayout): { bones: THREE.Bone[]; root: THREE.Bone } {
  const bone = (name: string, x: number, y: number, z: number, parent?: THREE.Bone) => { const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z); parent?.add(b); return b; };
  const root = bone('root', 0, 0, 0);
  const hips = bone('hips', 0, L.hipsY, 0, root);
  const chest = bone('chest', 0, L.chestY - L.hipsY, 0, hips);
  const neck = bone('neck', 0, L.neckY - L.chestY, 0, chest);
  const head = bone('head', 0, L.headY - L.neckY, 0, neck);
  const arm = (s: 1 | -1) => {
    const side = s > 0 ? 'L' : 'R';
    const ua = bone('upperArm' + side, s * L.shoulder[0], L.shoulder[1] - L.chestY, 0, chest);
    const fa = bone('forearm' + side, s * (L.elbow[0] - L.shoulder[0]), L.elbow[1] - L.shoulder[1], 0, ua);
    const h = bone('hand' + side, s * (L.wrist[0] - L.elbow[0]), L.wrist[1] - L.elbow[1], 0, fa);
    return [ua, fa, h];
  };
  const leg = (s: 1 | -1) => {
    const side = s > 0 ? 'L' : 'R';
    const th = bone('thigh' + side, s * L.thighX, L.thighY - L.hipsY, 0, hips);
    const sh = bone('shin' + side, 0, L.kneeY - L.thighY, 0, th);
    const ft = bone('foot' + side, 0, L.ankleY - L.kneeY, 0, sh);
    return [th, sh, ft];
  };
  const bones = [root, hips, chest, neck, head, ...arm(1), ...arm(-1), ...leg(1), ...leg(-1)];
  return { bones, root };
}

/**
 * Merge the parts into one indexed SkinnedMesh: projection uvs + per-view material groups (front, side,
 * back, hair), blended skin weights, triangles reordered by view. `hairUV` maps a hair vertex to the
 * sample point (default: project by facing like everything else).
 */
export function assembleCharacter(opts: {
  name: string; parts: Part[]; bones: THREE.Bone[]; root: THREE.Bone; materials: THREE.Material[]; sheet: SheetSpec;
  hairUV?: (x: number, y: number, z: number, view: ViewKey, pull?: number) => [ViewKey, number, number, number];
}): { mesh: THREE.SkinnedMesh; skeleton: THREE.Skeleton; group: THREE.Group } {
  const { parts, bones, sheet } = opts;
  const boneIndex = new Map(bones.map((b, i) => [b.name, i]));
  const nonIdx = parts.map(p => p.geo.index ? p.geo.toNonIndexed() : p.geo);
  const merged = mergeGeometries(nonIdx, true)!;
  const pos = merged.attributes.position as THREE.BufferAttribute;
  const nrm = merged.attributes.normal as THREE.BufferAttribute;
  const count = pos.count;
  const uv = new Float32Array(count * 2), skinIndex = new Uint16Array(count * 4), skinWeight = new Float32Array(count * 4);
  const triView = new Uint8Array(count / 3);
  merged.groups.forEach((grp, pi) => {
    const part = parts[pi];
    let cxP = 0, czP = 0;
    if (part.shrink) { const bb = new THREE.Box3(); for (let v = grp.start; v < grp.start + grp.count; v++) bb.expandByPoint(new THREE.Vector3(pos.getX(v), pos.getY(v), pos.getZ(v))); cxP = (bb.min.x + bb.max.x) / 2; czP = (bb.min.z + bb.max.z) / 2; }
    for (let v = grp.start; v < grp.start + grp.count; v += 3) {
      const nx = (nrm.getX(v) + nrm.getX(v + 1) + nrm.getX(v + 2)) / 3, nz = (nrm.getZ(v) + nrm.getZ(v + 1) + nrm.getZ(v + 2)) / 3;
      const ny = (nrm.getY(v) + nrm.getY(v + 1) + nrm.getY(v + 2)) / 3;
      const bias = part.viewBias ?? {};
      const scoreFront = Math.max(0, nz) + (bias.front ?? 0), scoreBack = Math.max(0, -nz) + (bias.back ?? 0), scoreSide = Math.abs(nx) + (bias.side ?? 0);
      const view: ViewKey = scoreFront >= scoreBack && scoreFront >= scoreSide ? 'front' : scoreBack >= scoreSide ? 'back' : 'side';
      triView[v / 3] = part.hair ? 3 : part.material ?? VIEW_INDEX[view];
      for (let k = 0; k < 3; k++) {
        const x = pos.getX(v + k), y = pos.getY(v + k), z = pos.getZ(v + k);
        const sk = part.shrink ?? 1;
        const remap = part.sampleAt?.(x, y, z, nx, ny, nz) ?? null;
        let u: number, vv: number;
        if (part.hair && opts.hairUV) { const [hv, hx, hy, hz] = opts.hairUV(x, y, z, view, part.hairPull); [u, vv] = projectUV(sheet, hv, hx, hy, hz); }
        else if (remap) [u, vv] = projectUV(sheet, view, remap[0], remap[1], remap[2]);
        else [u, vv] = projectUV(sheet, view, sk === 1 ? x : cxP + (x - cxP) * sk, y, sk === 1 ? z : czP + (z - czP) * sk);
        uv[(v + k) * 2] = u; uv[(v + k) * 2 + 1] = vv;
        const ws = part.weights(y, x, z).filter(([, w]) => w > 0.0001).slice(0, 4);
        const total = ws.reduce((a, [, w]) => a + w, 0) || 1;
        for (let j = 0; j < 4; j++) { skinIndex[(v + k) * 4 + j] = ws[j] ? boneIndex.get(ws[j][0])! : 0; skinWeight[(v + k) * 4 + j] = ws[j] ? ws[j][1] / total : 0; }
      }
    }
  });
  // hair sampled by facing: a hair triangle that faces the side picks the side view's hair, etc.
  // (hair material is the 4th group but its uvs still come from the view chosen above when no hairUV is given)
  const nGroups = Math.max(4, opts.materials.length);
  const order: number[] = [];
  for (let view = 0; view < nGroups; view++) for (let t = 0; t < triView.length; t++) if (triView[t] === view) order.push(t);
  const counts = Array.from({ length: nGroups }, (_, view) => triView.reduce((a, v) => a + (v === view ? 1 : 0), 0));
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
  let start = 0; counts.forEach((c, view) => { if (c > 0) g.addGroup(start, c * 3, view); start += c * 3; }); // no empty groups: the exporter would write one as a primitive over the whole buffer
  if (process.env.NODE_ENV !== 'production') {   // dev check: a vertex with no bone weight collapses to the origin and draws a spike
    let bad = 0; const sw = g.attributes.skinWeight as THREE.BufferAttribute, pp = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sw.count; i++) { const t = sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i); if (!(t > 0.99)) { if (bad < 5) console.warn(`[avatarKit] weightless vertex ${i} at`, pp.getX(i).toFixed(3), pp.getY(i).toFixed(3), pp.getZ(i).toFixed(3), 'sum', t); bad++; } }
    if (bad) console.warn(`[avatarKit] ${bad} weightless vertices`);
  }
  const indexed = mergeVertices(g, 1e-5); g.dispose(); indexed.computeBoundingBox();
  merged.dispose();

  const mesh = new THREE.SkinnedMesh(indexed, opts.materials); mesh.name = `${opts.name} Body`; mesh.frustumCulled = false;
  const skeleton = new THREE.Skeleton(bones);
  const group = new THREE.Group(); group.name = opts.name;
  group.add(mesh); mesh.add(opts.root); mesh.bind(skeleton);
  return { mesh, skeleton, group };
}

/** Hair triangles sample the view they face, but the sample point is pulled toward the scalp so clump edges stay inside the drawn hair. */
export function hairByFacing(headCentre: [number, number, number], pull = 0.8) {
  return (x: number, y: number, z: number, view: ViewKey): [ViewKey, number, number, number] =>
    [view, headCentre[0] + (x - headCentre[0]) * pull, headCentre[1] + (y - headCentre[1]) * pull, headCentre[2] + (z - headCentre[2]) * pull];
}

/**
 * The standard in-place clips. Idle breathes; Walk is a 1 s stride (the game scrubs it by speed); Sit is the
 * armchair pose for the Home room (hips at `sitHipsY`, ping-pong breathing). Rotations are the same for every
 * humanoid; only the hips heights come from the layout.
 */
/** Per-character tweaks to the seated pose (Euler radians; the hands use ZYX order so a palm can turn down onto a thigh). */
export interface SitOverrides {
  thighZ?: number;                                   // knees apart (default 0.08)
  upperArm?: [number, number, number];               // left arm; the right mirrors y and z
  forearm?: [number, number, number];
  hand?: [number, number, number];
  chest?: [number, number, number];
}
export function standardClips(L: { hipsY: number; sitHipsY: number; headPitch?: number }, sitOv: SitOverrides = {}): THREE.AnimationClip[] {   // sitHipsY: thighs ON the cushion (Home cushion top 0.42)
  const e = (x: number, y: number, z: number, order: THREE.EulerOrder = 'XYZ') => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, order));
  const rot = (name: string, times: number[], eul: Array<[number, number, number]>, order: THREE.EulerOrder = 'XYZ') => new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, eul.flatMap(([x, y, z]) => e(x, y, z, order).toArray()));
  const mirror = ([x, y, z]: [number, number, number]): [number, number, number] => [x, -y, -z];
  const posT = (name: string, times: number[], vals: Array<[number, number, number]>) => new THREE.VectorKeyframeTrack(`${name}.position`, times, vals.flat());
  const hp = L.headPitch ?? -0.2;   // pitched up a little: the follow camera looks down at the character
  const h = L.hipsY;
  const idle = new THREE.AnimationClip('Idle', 2.8, [
    posT('hips', [0, 1.4, 2.8], [[0, h, 0], [0, h + 0.012, 0], [0, h, 0]]),
    rot('chest', [0, 1.4, 2.8], [[0.02, 0, 0], [0.045, 0.02, 0], [0.02, 0, 0]]),
    rot('head', [0, 1.4, 2.8], [[hp, 0.04, 0.01], [hp + 0.03, -0.05, -0.01], [hp, 0.04, 0.01]]),
    rot('upperArmL', [0, 1.4, 2.8], [[0.03, 0, -0.02], [0.06, 0, -0.05], [0.03, 0, -0.02]]),
    rot('upperArmR', [0, 1.4, 2.8], [[0.03, 0, 0.02], [0.06, 0, 0.05], [0.03, 0, 0.02]]),
    rot('forearmL', [0, 2.8], [[-0.12, 0, 0], [-0.12, 0, 0]]), rot('forearmR', [0, 2.8], [[-0.12, 0, 0], [-0.12, 0, 0]]),
    rot('thighL', [0, 2.8], [[0, 0, 0], [0, 0, 0]]), rot('thighR', [0, 2.8], [[0, 0, 0], [0, 0, 0]]),
    rot('shinL', [0, 2.8], [[0, 0, 0], [0, 0, 0]]), rot('shinR', [0, 2.8], [[0, 0, 0], [0, 0, 0]]),
  ]);
  const T = [0, 0.25, 0.5, 0.75, 1.0], sw = 0.55, arm = 0.42;
  const walk = new THREE.AnimationClip('Walk', 1.0, [
    posT('hips', T, [[0, h - 0.005, 0], [0, h + 0.018, 0], [0, h - 0.005, 0], [0, h + 0.018, 0], [0, h - 0.005, 0]]),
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
    rot('head', T, [[hp, -0.06, 0], [hp, 0, 0], [hp, 0.06, 0], [hp, 0, 0], [hp, -0.06, 0]]),
  ]);
  const S = [0, 1.6, 3.2], sh = L.sitHipsY;
  const tz = sitOv.thighZ ?? 0.08;
  const ua = sitOv.upperArm ?? [-0.2, 0, -0.4], fa = sitOv.forearm ?? [-0.6, 0, 0], hd = sitOv.hand ?? [0.25, 0, 0], ch = sitOv.chest ?? [-0.12, 0, 0];
  const breathe = ([x, y, z]: [number, number, number], dx: number): [number, number, number] => [x + dx, y, z];
  const sit = new THREE.AnimationClip('Sit', 3.2, [
    posT('hips', S, [[0, sh, 0.02], [0, sh + 0.01, 0.02], [0, sh, 0.02]]),
    rot('thighL', S, [[-1.25, 0, tz], [-1.25, 0, tz], [-1.25, 0, tz]]), rot('thighR', S, [[-1.25, 0, -tz], [-1.25, 0, -tz], [-1.25, 0, -tz]]),
    rot('shinL', S, [[1.15, 0, 0], [1.15, 0, 0], [1.15, 0, 0]]), rot('shinR', S, [[1.15, 0, 0], [1.15, 0, 0], [1.15, 0, 0]]),
    rot('footL', S, [[0.05, 0, 0], [0.05, 0, 0], [0.05, 0, 0]]), rot('footR', S, [[0.05, 0, 0], [0.05, 0, 0], [0.05, 0, 0]]),
    rot('chest', S, [ch, [ch[0] + 0.03, ch[1] + 0.01, ch[2]], ch]),
    rot('head', S, [[0.02, 0.05, 0.01], [0.0, -0.04, -0.01], [0.02, 0.05, 0.01]]),
    rot('upperArmL', S, [ua, breathe(ua, -0.02), ua]), rot('upperArmR', S, [mirror(ua), breathe(mirror(ua), -0.02), mirror(ua)]),
    rot('forearmL', S, [fa, fa, fa]), rot('forearmR', S, [mirror(fa), mirror(fa), mirror(fa)]),
    rot('handL', S, [hd, hd, hd], 'ZYX'), rot('handR', S, [mirror(hd), mirror(hd), mirror(hd)], 'ZYX'),
  ]);
  return [idle, walk, sit];
}
