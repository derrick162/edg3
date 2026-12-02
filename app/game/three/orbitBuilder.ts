/**
 * Edg3 Game — Orbit (roster a04) builder: the first non-Vinyl 3D avatar, built on the shared kit.
 *
 * Measured off the Orbit turnaround (1536×1024 sheet, same 532.8 px/m as Vinyl's; feet on row 944):
 * crown 1.725, brows 1.616, eyes 1.584, nose tip 1.554, mouth 1.528, chin 1.486, collar ring 1.47–1.40,
 * shoulders 1.30, belt 1.00, crotch 0.74, knee 0.38, boot top 0.12. Head ≈ 0.19 wide, 0.20 tall.
 * The head is real geometry (full youthful cheeks, soft short chin plane, brow ridge, eyelids, nose, ears)
 * textured by projecting the front cutout, with a hugging hair cap + tousled clumps clipped to the
 * swept hairline; body: puffy iridescent jumpsuit on measured rings, tilted collar ring, gloves, cargo
 * legs, chunky boots. Rig and clips follow the game's conventions (see avatarKit.ts).
 *
 * v2 (2026-12-02, boot repair): the boots were two BoxGeometry blocks (an upper on a sole) whose outer faces
 * sampled the sheet's gray background, so they drew as squares. They are now a lofted vamp with a rounded toe
 * box and heel counter, a fitted shaft, a continuous rounded sole with a heel block, and the pant cuff gathers
 * over the shaft. Lower-leg samples are moved onto the drawn legs (the sheet's legs stand wider than the rig's,
 * and the side figure's leg sits behind centre), which also removes the gray inner strip on the shins.
 */
import * as THREE from 'three';
import { assembleCharacter, loadSheetTex, makeBones, ringTube, seeded, smooth, standardClips, type BuiltCharacter, type Part, type SheetSpec, type Weights } from './avatarKit';

export const ORBIT_HEIGHT = 1.727;

const SHEET: SheetSpec = {
  pxPerM: 959 / 1.8, feetY: 944,
  views: {
    front: { file: '/game/dev-out/orbit-ref-front-2x.png', x0: 82, cx: 289, w: 415, y0: 25, h: 920, mirrorX: false },
    side: { file: '/game/dev-out/orbit-ref-side.png', x0: 669, cx: 772, w: 193, y0: 20, h: 924, mirrorX: false },
    back: { file: '/game/dev-out/orbit-ref-back.png', x0: 1027, cx: 1235, w: 416, y0: 20, h: 925, mirrorX: true },
  },
};

const HEAD_C: [number, number, number] = [0, 1.585, 0];   // skull centre; eyes sit on its equator
const HEAD_R = 0.1;

/** World y of the hairline for a scalp direction: swept fringe in front (lower on her left, world -x), over the ears at the sides, nape at the back. */
function hairlineY(sx: number, sz: number): number {
  const c = sz / (Math.hypot(sx, sz) || 1);               // +1 front … -1 back
  const sweep = c > 0 ? -0.016 * smooth(-0.03, 0.06, sx) * c : 0;
  const sideburn = -0.03 * Math.max(0, 1 - Math.abs(sz - 0.15) / 0.25) * smooth(0.7, 0.9, Math.abs(sx));
  // front 1.65 above the brows (fringe dips to ~1.634 on her left), sides 1.56 with sideburns to ~1.53 in front of the ears, nape 1.51
  return c > 0 ? 1.56 + 0.09 * c * c + sweep + sideburn : 1.56 - 0.05 * c * c + sideburn;
}

export function buildOrbit(): BuiltCharacter {
  const texFront = loadSheetTex(SHEET.views.front.file), texSide = loadSheetTex(SHEET.views.side.file), texBack = loadSheetTex(SHEET.views.back.file);
  const mk = (map: THREE.Texture, name: string, roughness = 0.55) => new THREE.MeshStandardMaterial({ map, roughness, metalness: 0.08, name });
  const materials = [mk(texFront, 'Sheet front'), mk(texSide, 'Sheet side'), mk(texBack, 'Sheet back'), mk(texBack, 'Hair', 0.5)];

  const { bones, root } = makeBones({
    hipsY: 0.82, chestY: 1.04, neckY: 1.40, headY: 1.46,
    shoulder: [0.175, 1.305], elbow: [0.27, 1.115], wrist: [0.315, 0.93],
    thighX: 0.1, thighY: 0.79, kneeY: 0.38, ankleY: 0.11,
  });

  const parts: Part[] = [];
  const add = (geo: THREE.BufferGeometry, weights: Weights, viewBias?: Part['viewBias'], shrink?: number, sampleAt?: Part['sampleAt']) => parts.push({ geo, weights, viewBias, shrink, sampleAt });
  const one = (n: string): Weights => () => [[n, 1]];
  const towardHead = (pull: number): Part['sampleAt'] => (x, y, z) => [HEAD_C[0] + (x - HEAD_C[0]) * pull, HEAD_C[1] + (y - HEAD_C[1]) * pull, HEAD_C[2] + (z - HEAD_C[2]) * pull];

  // ── head: a round, youthful skull. Full cheeks around the nose/mouth line, a soft jaw that narrows to a short
  //    chin, the chin flattened into an underside plane that eases into the neck; the back of the skull a little deeper.
  { const headG = new THREE.SphereGeometry(HEAD_R, 56, 40);
    const p = headG.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const t = y / HEAD_R;                                                    // -1 chin … +1 crown
      const jaw = t < 0 ? 1 - 0.22 * Math.pow(-t, 2.2) : 1;
      const cheek = 1 + 0.11 * Math.exp(-Math.pow((t + 0.3) / 0.4, 2)) * (z > 0 ? 1 : 0.5);
      const chinZ = t < -0.5 && z > 0 ? 1 + 0.08 * (-t - 0.5) : 1;
      x *= 1.02 * jaw * cheek; z *= (z > 0 ? 0.97 * chinZ : 1.1) * jaw;
      if (t < -0.8) {                                                           // chin underside → neck
        const under = (-t - 0.8) / 0.2;
        y = -0.095 - under * 0.005;
        const rad = Math.hypot(x, z), want = THREE.MathUtils.lerp(rad, 0.05, under * under);
        if (rad > 1e-6) { x *= want / rad; z *= want / rad; }
      }
      p.setXYZ(i, x, y, z);
    }
    headG.computeVertexNormals(); headG.translate(...HEAD_C);
    // underside → the sheet's chin row; side-facing cheeks/jaw → the front view's cheek pixels (not the side view's ear/jaw shadow)
    const cheekX = (x: number) => { const a = Math.abs(x); return Math.sign(x) * (a <= 0.065 ? a : 0.065 + (a - 0.065) * 0.45); };   // the outer cheek keeps sampling cheek pixels, never the ear/hair edge
    parts.push({ geo: headG, weights: one('head'), viewBias: { front: 0.95, back: 0.3 }, sampleAt: (x, y, z, _nx, ny) => ny < -0.8 ? [x * 0.8, 1.49, z] : [cheekX(x), y, z] }); }
  // brow ridge, eyelids, nose, ears: real bumps so the face reads in three-quarter and profile, each sampling the sheet's own feature
  { for (const s of [-1, 1]) { const brow = new THREE.SphereGeometry(0.012, 14, 8); brow.scale(2.6, 0.45, 0.55); brow.rotateZ(s * 0.15); brow.translate(s * 0.036, 1.615, 0.086); add(brow, one('head'), { front: 2 }); }
    for (const s of [-1, 1]) { const lid = new THREE.SphereGeometry(0.012, 14, 8); lid.scale(1.9, 0.62, 0.8); lid.translate(s * 0.034, 1.585, 0.083); add(lid, one('head'), { front: 2 }); }
    const nose = new THREE.SphereGeometry(0.013, 14, 10); nose.scale(0.75, 1.15, 0.9); nose.translate(0, 1.553, 0.094); add(nose, one('head'), { front: 3 }, 0.85);
    for (const s of [-1, 1]) { const ear = new THREE.SphereGeometry(0.019, 12, 10); ear.scale(0.45, 1.1, 0.8); ear.translate(s * 0.093, 1.575, -0.012); add(ear, one('head'), { side: 0.4 }); } }
  // hair: a cap hugging the skull above the swept hairline (its lower edge dips inside the skull so there is no lip),
  // plus tousled clumps lying along the scalp. Textured by facing from the sheet, samples pulled toward the skull centre.
  { const cap = new THREE.SphereGeometry(HEAD_R, 56, 40);
    const p = cap.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const r = Math.hypot(x, y, z) || 1;
      const sx = x / r, sy = y / r, sz = z / r;
      // thickness over the skull: ~3 cm at the sides, 4 cm on the crown, 5 cm at the back, 2.5 cm over the forehead; soft waves on top
      const waves = (Math.sin(sx * 9 + sz * 6 + 1.3) * 0.6 + Math.sin(sx * 5 - sz * 11 + sy * 7) * 0.4) * Math.max(0, sy + 0.3);
      const thick = 0.034 + 0.018 * Math.max(0, sy) + 0.024 * Math.max(0, -sz) - 0.016 * Math.max(0, sz) * (1 - Math.max(0, sy)) + 0.012 * waves;
      const k = (HEAD_R + thick) / HEAD_R;
      let wx = x * k, wy = HEAD_C[1] + y * k, wz = z * k - 0.006;
      const hl = hairlineY(sx, sz);
      if (wy < hl) { wy = hl; wx *= 0.9 / k; wz = (wz + 0.006) * 0.9 / k - 0.006; }                                    // clip to the hairline, tuck inside the skull
      p.setXYZ(i, wx, wy, wz);
    }
    cap.computeVertexNormals();
    parts.push({ geo: cap, weights: one('head'), hair: true });
    const rnd = seeded(7); const clumps: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 40; i++) {
      const u = rnd(), v = rnd();
      const phi = u * Math.PI * 2, theta = Math.acos(1 - v * 0.75);
      const sx = Math.sin(theta) * Math.cos(phi), sy = Math.cos(theta), sz = Math.sin(theta) * Math.sin(phi);
      const yWorld = HEAD_C[1] + sy * 0.125;
      if (yWorld < hairlineY(sx, sz) + 0.01) continue;
      const r = 0.03 + rnd() * 0.014;
      const c = new THREE.SphereGeometry(r, 10, 7); c.scale(1.5 + rnd() * 0.5, 0.5 + rnd() * 0.15, 1.1);   // soft rounded tufts that sit in the cap, not blades
      // lay the clump along the scalp: long axis tangential, roughly following the sweep (front → her left)
      c.rotateZ((rnd() - 0.5) * 0.7); c.rotateY(Math.atan2(sx, sz) + Math.PI / 2 + (rnd() - 0.5) * 0.8);
      const out = 0.12 + rnd() * 0.006 + Math.max(0, sy - 0.3) * 0.03 + Math.max(0, -sz) * 0.018;
      c.translate(sx * out, HEAD_C[1] + sy * out, sz * out - 0.006);
      clumps.push(c);
    }
    const hair = mergeGeometries(clumps, false)!; clumps.forEach(c => c.dispose());
    parts.push({ geo: hair, weights: one('head'), hair: true }); }
  // neck
  { const n = new THREE.CylinderGeometry(0.05, 0.056, 0.1, 24); n.translate(0, 1.485, 0.004); add(n, (y) => [['chest', 1 - smooth(1.45, 1.5, y)], ['head', smooth(1.45, 1.5, y)]], { front: 0.3 }, undefined, (x, y, z) => [x * 0.7, Math.min(1.488, Math.max(1.474, y)), z * 0.7]); }
  // helmet collar ring: a brushed ring around the neck base, tilted up at the back like the sheet (1.47 back, 1.40 front)
  { const ring = new THREE.TorusGeometry(0.135, 0.017, 10, 44); ring.rotateX(Math.PI / 2); ring.rotateX(-0.15); ring.translate(0, 1.462, 0.012);
    add(ring, one('chest'), { side: 0.15 }); }

  // ── torso: puffy jumpsuit on measured rings (front half-width rx, side depth rz); hood mass at the upper back
  { const T: Array<[number, number, number, number]> = [[0.78, 0.165, 0.105, 0], [0.84, 0.18, 0.11, 0], [0.9, 0.188, 0.116, 0], [0.96, 0.185, 0.122, 0], [1.0, 0.178, 0.125, 0], [1.04, 0.185, 0.128, -0.005], [1.1, 0.2, 0.138, -0.01], [1.16, 0.206, 0.146, -0.015], [1.22, 0.206, 0.148, -0.018], [1.27, 0.2, 0.142, -0.02], [1.31, 0.182, 0.128, -0.022], [1.35, 0.135, 0.1, -0.02], [1.39, 0.098, 0.08, -0.012], [1.43, 0.085, 0.072, -0.006], [1.47, 0.078, 0.066, -0.003]];
    const torso = ringTube(T.map(([y, rx, rz, cz]) => ({ y, cx: 0, rx, rz, cz })), 40, true, false);
    add(torso, (y) => y > 1.02 ? [['chest', 1]] : [['chest', 1 - smooth(1.02, 0.9, y)], ['hips', smooth(1.02, 0.9, y)]], undefined, undefined, (x, y, z) => y > 1.4 ? [x, Math.min(y, 1.4), z] : null); }
  // pelvis
  { const pv = new THREE.SphereGeometry(0.16, 32, 20); pv.scale(1.0, 0.66, 0.66); pv.translate(0, 0.8, 0);
    add(pv, (y) => [['hips', 1 - smooth(0.8, 0.7, y) * 0.5], ['thighL', smooth(0.8, 0.7, y) * 0.25], ['thighR', smooth(0.8, 0.7, y) * 0.25]]); }

  // ── arms: one puffy sleeve per side along the sheet's A-pose centreline (y, cx, r), then the glove
  const ARM: Array<[number, number, number]> = [[1.33, 0.165, 0.046], [1.3, 0.182, 0.056], [1.25, 0.2, 0.062], [1.2, 0.215, 0.064], [1.15, 0.24, 0.064], [1.09, 0.275, 0.062], [1.04, 0.29, 0.06], [0.995, 0.302, 0.057], [0.955, 0.31, 0.052], [0.93, 0.315, 0.044], [0.9, 0.318, 0.04]];   // last ring: the glove cuff, inside the hand's top
  for (const s of [1, -1]) {
    const side = s > 0 ? 'L' : 'R';
    const sleeve = ringTube(ARM.map(([y, cx, r]) => ({ y, cx: s * cx, rx: r, rz: r * 0.92, cz: 0.028 })), 22, false, true);
    add(sleeve, (y) => y > 1.16 ? [['upperArm' + side, 1]] : y > 0.99 ? [['upperArm' + side, 1 - smooth(1.16, 1.08, y)], ['forearm' + side, smooth(1.16, 1.08, y)]] : [['forearm' + side, 1 - smooth(0.99, 0.92, y)], ['hand' + side, smooth(0.99, 0.92, y)]], { front: 1.2, back: 1.0 }, 0.9);
    const hand = new THREE.SphereGeometry(0.048, 16, 12); hand.scale(0.8, 1.45, 0.52); hand.rotateZ(-s * 0.1); hand.translate(s * 0.33, 0.835, 0.03); add(hand, one('hand' + side), { front: 1.2, back: 1.0 }, 0.8);
    // legs: cargo thigh, then the pant leg gathering over the boot shaft
    const th = new THREE.CapsuleGeometry(0.095, 0.24, 6, 22); th.scale(1, 1, 0.95); th.translate(s * 0.1, 0.6, 0);
    add(th, (y) => [['thigh' + side, 1 - smooth(0.48, 0.36, y)], ['shin' + side, smooth(0.48, 0.36, y)]], undefined, 0.9);
    // lower-leg samples: the sheet's legs stand wider apart than the rig's (centre ~0.14, flaring to ~0.18 at the boot)
    // and the side figure's leg sits ~6 cm behind centre; the drawn boot runs from z -0.16 (heel) to +0.15 (toe).
    const legAt: Part['sampleAt'] = (x, y, z) => {
      const xc = 0.14 + Math.max(0, 0.2 - y) * 0.22;
      return [s * (xc + (Math.abs(x) - 0.1) * 0.6), Math.max(0.012, y), y < 0.2 && z > -0.06 ? -0.055 + z * 1.05 : -0.06 + z * 0.6];
    };
    const sn = ringTube([[0.42, 0.083], [0.36, 0.084], [0.3, 0.08], [0.265, 0.082], [0.24, 0.079], [0.218, 0.07]].map(([y, r]) => ({ y, cx: s * 0.1, rx: r, rz: r * 0.96, cz: 0.004 })).reverse(), 24, false, true);
    add(sn, (y) => [['shin' + side, 1 - 0.4 * smooth(0.27, 0.218, y)], ['foot' + side, 0.4 * smooth(0.27, 0.218, y)]], undefined, undefined, legAt);
    // boot: fitted shaft (ankle in, a little flare at the top, the cuff covers the opening)
    const shaft = ringTube([[0.06, 0.062, 0.075, -0.004], [0.09, 0.058, 0.07, -0.01], [0.13, 0.056, 0.066, -0.012], [0.18, 0.06, 0.07, -0.01], [0.235, 0.066, 0.076, -0.008]].map(([y, rx, rz, cz]) => ({ y, cx: s * 0.1, rx, rz, cz })), 28, true, false);
    add(shaft, (y) => [['foot' + side, 1 - 0.7 * smooth(0.14, 0.235, y)], ['shin' + side, 0.7 * smooth(0.14, 0.235, y)]], undefined, undefined, legAt);
    // vamp + toe box + heel counter: elliptical sections lofted along the foot (built along y, laid down onto z);
    // each entry is [world z, half-width, half-height, centre height]; the section bottoms sit inside the sole
    const FOOT: Array<[number, number, number, number]> = [[0.168, 0.012, 0.012, 0.045], [0.155, 0.035, 0.028, 0.05], [0.13, 0.052, 0.042, 0.055], [0.09, 0.062, 0.055, 0.065], [0.04, 0.066, 0.068, 0.075], [0.0, 0.066, 0.08, 0.085], [-0.04, 0.064, 0.078, 0.086], [-0.07, 0.055, 0.068, 0.08], [-0.088, 0.03, 0.045, 0.068], [-0.095, 0.01, 0.015, 0.06]];
    const vamp = ringTube(FOOT.map(([z, w, h, cy]) => ({ y: -z, cx: 0, rx: w, rz: h, cz: cy })), 28, true, true);
    vamp.rotateX(-Math.PI / 2); vamp.translate(s * 0.1, 0, 0);   // build-frame y → world -z, build-frame z → world y
    add(vamp, one('foot' + side), undefined, undefined, legAt);
    // continuous sole (rounded footprint, flat on the ground) with a taller heel block under the back
    const sole = roundedSlab(0.14, 0.03, 0.275, 0.03); sole.translate(s * 0.1, 0, 0.0375);
    add(sole, one('foot' + side), undefined, undefined, legAt);
    const heel = roundedSlab(0.136, 0.042, 0.085, 0.025); heel.translate(s * 0.1, 0, -0.057);
    add(heel, one('foot' + side), undefined, undefined, legAt);
  }

  const hairC: [number, number, number] = [0, 1.62, -0.03];   // hair samples are pulled well inside the drawn hair mass so no clump reaches the gray background
  const { mesh, skeleton, group } = assembleCharacter({ name: 'Orbit', parts, bones, root, materials, sheet: SHEET,
    hairUV: (x, y, z) => ['back', hairC[0] + (x - hairC[0]) * 0.42, hairC[1] + (y - hairC[1]) * 0.42, hairC[2] + (z - hairC[2]) * 0.42] });
  const clips = standardClips({ hipsY: 0.82, sitHipsY: 0.535 });
  return { root: group, mesh, skeleton, clips, atlas: null };
}

import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** A slab with a rounded footprint (w across x, d along z, h tall from y 0, corner radius r) and a soft top edge. */
function roundedSlab(w: number, h: number, d: number, r: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(); const hw = w / 2 - r, hd = d / 2 - r;
  shape.moveTo(-hw, -d / 2); shape.lineTo(hw, -d / 2); shape.absarc(hw, -hd, r, -Math.PI / 2, 0, false); shape.lineTo(w / 2, hd); shape.absarc(hw, hd, r, 0, Math.PI / 2, false); shape.lineTo(-hw, d / 2); shape.absarc(-hw, hd, r, Math.PI / 2, Math.PI, false); shape.lineTo(-w / 2, -hd); shape.absarc(-hw, -hd, r, Math.PI, Math.PI * 1.5, false);
  const bev = Math.min(0.006, h * 0.2);
  const g = new THREE.ExtrudeGeometry(shape, { depth: h - bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 8 });
  g.rotateX(-Math.PI / 2);                                   // shape (x, y) → world (x, -z); extrude depth → world y
  g.computeBoundingBox(); g.translate(0, -g.boundingBox!.min.y, 0); g.computeVertexNormals();
  return g;
}
