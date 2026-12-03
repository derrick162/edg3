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
 *
 * v3 (2026-12-02, hands / face / boots): the glove was one stretched sphere (an oval); it is now a palm, four fingers
 * and a thumb hanging from the wrist, textured from the sheet's own glove. The nose was a separate sphere pushed into
 * the skull (its rim drew a ring around the nose); it is now a bump sculpted into the skull itself. The skull was a
 * wide ball (0.22 at the eyes); it now follows the sheet's outline (0.19 at the eyes, a fuller oval below them that
 * tapers to the chin). The sole was a rounded-rectangle slab wider than the boot (a plate under each foot); the sole
 * and heel now follow the boot's own footprint, the boot is as tall as the sheet's (shaft to 0.335, pant cuff
 * bloused over it) and the toe box is longer and rounder (reference video, profile at 0:09–0:12).
 *
 * v4 (2026-12-02, seated polish): the thigh was a capsule ending in a ball above the knee, so the knee bulged when the
 * shin bent; the leg is now one tube from hip to boot cuff with the knee weights blended across the joint. The seated
 * pose is Orbit's own (`SitOverrides`): hands on the thighs, shoulders dropped, knees together. The head and neck draw
 * with a matte skin material and the hair with a matte hair material (the suit keeps its gloss); each hair clump
 * samples a small patch of the sheet so the curl texture no longer streaks across it; fingers curl toward the palm.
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
  const mk = (map: THREE.Texture, name: string, roughness = 0.55, metalness = 0.08) => new THREE.MeshStandardMaterial({ map, roughness, metalness, name });
  // the suit keeps its gloss (iridescence is in the paint); hair and skin are matte so highlights stay soft
  const materials = [mk(texFront, 'Sheet front'), mk(texSide, 'Sheet side'), mk(texBack, 'Sheet back'), mk(texBack, 'Hair', 0.82, 0), mk(texFront, 'Skin', 0.9, 0)];
  const SKIN = 4;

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
  { const headG = new THREE.SphereGeometry(HEAD_R, 80, 52);
    const p = headG.attributes.position as THREE.BufferAttribute;
    // half-width by height, measured off the front cutout: a 0.192-wide sphere from the eyes up, a fuller oval below
    // them (0.186 at the cheeks 1.52–1.54, 0.13 at 1.50) that tapers to the chin point at 1.486
    const fullness = (t: number) => Math.pow(1 - Math.pow(Math.min(1, -t), 2.8), 1 / 2.8) / Math.sqrt(Math.max(1e-6, 1 - t * t));   // lower-half oval ÷ sphere
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const t = Math.max(-1, Math.min(1, y / HEAD_R));                         // -1 chin … +1 crown
      const full = t < 0 ? fullness(t) : 1;
      const chinZ = t < -0.5 && z > 0 ? 1 + 0.08 * (-t - 0.5) : 1;
      const backJaw = t < 0 ? 1 - 0.12 * t * t : 1;                              // the back of the jaw narrows toward the neck
      x *= 0.96 * full; z *= z > 0 ? 0.97 * full * chinZ : 1.1 * backJaw;
      if (t < -0.8) {                                                           // chin underside → neck
        const under = (-t - 0.8) / 0.2;
        y = -0.095 - under * 0.005;
        const rad = Math.hypot(x, z), want = THREE.MathUtils.lerp(rad, 0.05, under * under);
        if (rad > 1e-6) { x *= want / rad; z *= want / rad; }
      }
      // nose: a bump sculpted into the skull (no separate mesh, so no rim ring). Bridge from the brows (1.605) down to
      // the tip (1.553, 1.7 cm proud), nostrils widening at the base, gone by 1.538
      if (z > 0.05) {
        const a = (y + 0.045) / 0.07;                                           // 0 at the base under the tip … 1 at the brows
        if (a > 0 && a < 1.1) {
          const alongY = a < 0.25 ? smooth(0, 0.25, a) : 1 - 0.65 * smooth(0.25, 1, a);
          const sigma = 0.013 + 0.006 * Math.max(0, 1 - a);
          z += 0.017 * alongY * Math.exp(-(x * x) / (sigma * sigma)) * (a > 1 ? 1 - (a - 1) / 0.1 : 1);
        }
      }
      p.setXYZ(i, x, y, z);
    }
    headG.computeVertexNormals(); headG.translate(...HEAD_C);
    // underside → the sheet's chin row; side-facing cheeks/jaw → the front view's cheek pixels (not the side view's ear/jaw shadow)
    const cheekX = (x: number) => { const a = Math.abs(x); return Math.sign(x) * (a <= 0.065 ? a : 0.065 + (a - 0.065) * 0.45); };   // the outer cheek keeps sampling cheek pixels, never the ear/hair edge
    parts.push({ geo: headG, weights: one('head'), viewBias: { front: 3 }, material: SKIN, sampleAt: (x, y, z, _nx, ny) => ny < -0.8 ? [x * 0.8, 1.49, z] : [cheekX(x), y, z] }); }
  // brow ridge, eyelids, nose, ears: real bumps so the face reads in three-quarter and profile, each sampling the sheet's own feature
  { const skin = (geo: THREE.BufferGeometry, sampleAt?: Part['sampleAt']) => parts.push({ geo, weights: one('head'), viewBias: { front: 3 }, material: SKIN, sampleAt });
    for (const s of [-1, 1]) { const brow = new THREE.SphereGeometry(0.012, 14, 8); brow.scale(2.6, 0.45, 0.55); brow.rotateZ(s * 0.15); brow.translate(s * 0.036, 1.615, 0.086); skin(brow); }
    for (const s of [-1, 1]) { const lid = new THREE.SphereGeometry(0.012, 14, 8); lid.scale(1.9, 0.62, 0.8); lid.translate(s * 0.034, 1.585, 0.083); skin(lid); }
    for (const s of [-1, 1]) { const ear = new THREE.SphereGeometry(0.019, 12, 10); ear.scale(0.45, 1.1, 0.8); ear.translate(s * 0.093, 1.575, -0.012); skin(ear, (x, y, z) => [s * 0.06, y, z]); } }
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
    parts.push({ geo: hair, weights: one('head'), hair: true, hairPull: 0.25 }); }   // each clump samples a small patch around its own centre: a soft gradient per curl, no stretched streaks
  // neck
  { const n = new THREE.CylinderGeometry(0.05, 0.056, 0.1, 24); n.translate(0, 1.485, 0.004); parts.push({ geo: n, weights: (y) => [['chest', 1 - smooth(1.45, 1.5, y)], ['head', smooth(1.45, 1.5, y)]], viewBias: { front: 3 }, material: SKIN, sampleAt: (x, y, z) => [x * 0.7, Math.min(1.488, Math.max(1.474, y)), z * 0.7] }); }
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
    add(sleeve, (y) => y > 1.16 ? [['upperArm' + side, 1]] : y > 1.02 ? [['upperArm' + side, 1 - smooth(1.16, 1.08, y)], ['forearm' + side, smooth(1.16, 1.08, y)]] : [['forearm' + side, 1 - smooth(1.02, 0.955, y)], ['hand' + side, smooth(1.02, 0.955, y)]], { front: 1.2, back: 1.0 }, 0.9);   // the sleeve cuff (<= 0.955) moves with the glove so a flexed wrist (seated) never pulls it off the glove; the crease folds in the puffy sleeve above
    // glove: a flattened palm hanging from the wrist (palm toward the thigh), four fingers with a little curl and a thumb
    // pointing forward-down, textured from the sheet's own glove (samples pulled toward the glove's centre so no face
    // reaches the gray background). Sheet: cuff 0.95 → fingertips 0.75, ~0.05 thick (front view), ~0.09 wide (side view).
    { const HX = s * 0.345, HZ = 0.012;
      const gloveAt: Part['sampleAt'] = (x, y, z) => [HX + (x - HX) * 0.6, y, HZ + (z - HZ) * 0.6];
      const palm = ringTube([[0.848, 0.02, 0.047, 0.013], [0.868, 0.023, 0.049, 0.013], [0.9, 0.025, 0.046, 0.012], [0.93, 0.025, 0.04, 0.01], [0.955, 0.023, 0.034, 0.008]].map(([y, rx, rz, cz]) => ({ y, cx: HX + s * (0.945 - y) * 0.12, rx, rz, cz })), 20, true, true);
      add(palm, one('hand' + side), { front: 1.2, back: 1.0 }, undefined, gloveAt);
      // fingers: index at the front (+z) … little finger at the back, each curling a little toward the palm
      const FINGERS: Array<[number, number]> = [[0.036, 0.058], [0.012, 0.064], [-0.012, 0.06], [-0.036, 0.048]];
      for (const [fz, len] of FINGERS) {
        const f = new THREE.CapsuleGeometry(0.0115, len, 4, 10); f.translate(0, -len / 2 - 0.0115, 0);   // top at the knuckle line
        f.rotateZ(-s * 0.3); f.rotateX(0.12); f.translate(HX + s * 0.004, 0.852, HZ + fz);   // a natural curl toward the palm (the palm faces the thigh)
        add(f, one('hand' + side), { front: 1.2, back: 1.0 }, undefined, gloveAt);
      }
      const thumb = new THREE.CapsuleGeometry(0.0125, 0.042, 4, 10); thumb.translate(0, -0.021 - 0.0125, 0);
      thumb.rotateX(-0.42); thumb.rotateZ(s * 0.12); thumb.translate(HX - s * 0.01, 0.9, HZ + 0.036);   // lies along the front edge of the palm, pointing down and a little forward
      add(thumb, one('hand' + side), { front: 1.2, back: 1.0 }, undefined, gloveAt); }
    // leg: one tube from the hip to the boot cuff (thigh, a slightly narrower knee, the pant cuff bloused over the boot
    // top at 0.335); thigh → shin weights blend across the knee (0.47 → 0.29, joint at 0.38) so the bend stays smooth
    // lower-leg samples: the sheet's legs stand wider apart than the rig's (centre ~0.14, flaring to ~0.18 at the boot)
    // and the side figure's leg sits ~6 cm behind centre; the drawn boot runs from z -0.16 (heel) to +0.15 (toe).
    const legAt: Part['sampleAt'] = (x, y, z) => {
      const xc = 0.14 + Math.max(0, 0.2 - y) * 0.22;
      return [s * (xc + (Math.abs(x) - 0.1) * 0.6), Math.max(0.012, y), y < 0.2 && z > -0.06 ? -0.055 + z * 1.05 : -0.06 + z * 0.6];
    };
    const LEG: Array<[number, number, number]> = [[0.78, 0.09, 0], [0.74, 0.095, 0], [0.68, 0.097, 0], [0.6, 0.095, 0.002], [0.52, 0.09, 0.004], [0.46, 0.085, 0.006], [0.41, 0.081, 0.008], [0.37, 0.082, 0.007], [0.345, 0.086, 0.003], [0.325, 0.083, 0], [0.312, 0.079, -0.002]];
    const leg = ringTube(LEG.map(([y, r, cz]) => ({ y, cx: s * 0.1, rx: r, rz: r * 0.95, cz })).reverse(), 26, true, false);
    add(leg, (y) => [['thigh' + side, 1 - smooth(0.47, 0.29, y)], ['shin' + side, smooth(0.47, 0.29, y)]], undefined, undefined,
      (x, y, z) => y < 0.42 ? legAt(x, y, z, 0, 0, 0) : [s * 0.1 + (x - s * 0.1) * 0.9, y, z * 0.9]);
    // boot shaft to mid-calf (sheet 0.11 wide at the ankle, 0.15 at the top with the buckles; ~0.13 deep in profile)
    const shaft = ringTube([[0.06, 0.062, 0.076, -0.004], [0.1, 0.057, 0.068, -0.01], [0.16, 0.056, 0.065, -0.012], [0.24, 0.06, 0.069, -0.01], [0.3, 0.066, 0.075, -0.006], [0.335, 0.07, 0.079, -0.004]].map(([y, rx, rz, cz]) => ({ y, cx: s * 0.1, rx, rz, cz })), 28, true, false);
    add(shaft, (y) => [['foot' + side, 1 - smooth(0.1, 0.22, y)], ['shin' + side, smooth(0.1, 0.22, y)]], undefined, undefined, legAt);
    // vamp + toe box + heel counter: elliptical sections lofted along the foot (built along y, laid down onto z);
    // each entry is [world z, half-width, half-height, centre height]; the section bottoms sit inside the sole.
    // Heel 10 cm behind the ankle, toe 20.5 cm in front (sheet side view, boot 0.31 long); wide rounded toe box.
    const FOOT: Array<[number, number, number, number]> = [[0.205, 0.014, 0.014, 0.05], [0.195, 0.04, 0.03, 0.052], [0.175, 0.056, 0.045, 0.058], [0.14, 0.066, 0.058, 0.066], [0.09, 0.07, 0.07, 0.076], [0.04, 0.07, 0.08, 0.086], [0.0, 0.068, 0.086, 0.09], [-0.04, 0.064, 0.085, 0.09], [-0.075, 0.055, 0.075, 0.085], [-0.095, 0.03, 0.045, 0.07], [-0.102, 0.01, 0.015, 0.06]];
    const vamp = ringTube(FOOT.map(([z, w, h, cy]) => ({ y: -z, cx: 0, rx: w, rz: h, cz: cy })), 28, true, true);
    vamp.rotateX(-Math.PI / 2); vamp.translate(s * 0.1, 0, 0);   // build-frame y → world -z, build-frame z → world y
    add(vamp, one('foot' + side), undefined, undefined, legAt);
    // sole + heel block on the boot's own footprint (the vamp sections plus a welt), so the outline follows toe and heel
    const sole = footprintSlab(FOOT, 0.007, 0.036); sole.translate(s * 0.1, 0, 0);
    add(sole, one('foot' + side), undefined, undefined, legAt);
    const heel = footprintSlab(FOOT.filter(([z]) => z <= -0.03), 0.006, 0.05, -0.028); heel.translate(s * 0.1, 0, 0);
    add(heel, one('foot' + side), undefined, undefined, legAt);
  }

  const hairC: [number, number, number] = [0, 1.62, -0.03];   // hair samples are pulled well inside the drawn hair mass so no clump reaches the gray background
  const { mesh, skeleton, group } = assembleCharacter({ name: 'Orbit', parts, bones, root, materials, sheet: SHEET,
    hairUV: (x, y, z, _view, pull = 0.42) => ['back', hairC[0] + (x - hairC[0]) * pull, hairC[1] + (y - hairC[1]) * pull, hairC[2] + (z - hairC[2]) * pull] });   // cap: default pull; clumps pass their own (hairPull)
  // seated: knees nearly together, shoulders dropped, upper arms hanging straight (the sheet's 20 deg outward lean cancelled),
  // elbows easy, and the wrists flexed so each palm lies flat on the upper thigh with the fingers pointing along it. Orbit's
  // arms are short by the sheet (the wrist hangs at hip height), so a bent elbow cannot reach the thigh top; the hand has to
  // turn at the wrist instead. Solved on the dev page against the posed skeleton: palm normal within 1 deg of the thigh top,
  // fingers within 1 deg of the thigh line, palm 2-3 cm above the surface (glove thickness), hand centred over the thigh.
  const clips = standardClips({ hipsY: 0.82, sitHipsY: 0.535 }, { thighZ: 0.03, upperArm: [-0.05, 0, -0.52], forearm: [0, 0, 0], hand: [-1.612, 0.331, -1.065], chest: [0.06, 0, 0] });   // hand euler is ZYX (see standardClips)
  return { root: group, mesh, skeleton, clips, atlas: null };
}

import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * A slab (h tall from y 0, soft top edge) whose footprint follows the boot's sections ([z, half-width, …], any order)
 * plus a welt margin: a smooth outline round the toe and heel instead of a rectangle. `frontZ` cuts the slab off
 * square at that z (the heel block's front edge).
 */
function footprintSlab(sections: Array<[number, number, number, number]>, margin: number, h: number, frontZ?: number): THREE.BufferGeometry {
  const secs = [...sections].sort((a, b) => b[0] - a[0]);                      // toe first
  const right = secs.map(([z, w]) => new THREE.Vector2(w + margin, -z));        // shape y = -world z
  const toe = secs[0], heel = secs[secs.length - 1];
  const shape = new THREE.Shape();
  if (frontZ !== undefined) {                                                   // heel block: straight front edge, curved back
    const back = right.filter(v => v.y >= -frontZ);
    shape.moveTo(-(toe[1] + margin), -frontZ); shape.lineTo(toe[1] + margin, -frontZ);
    shape.splineThru([...back, new THREE.Vector2(0, -(heel[0] - margin)), ...back.map(v => new THREE.Vector2(-v.x, v.y)).reverse()]);
  } else {
    shape.moveTo(0, -(toe[0] + margin));
    shape.splineThru([...right, new THREE.Vector2(0, -(heel[0] - margin)), ...right.map(v => new THREE.Vector2(-v.x, v.y)).reverse()]);
  }
  shape.closePath();
  const bev = Math.min(0.006, h * 0.2);
  const g = new THREE.ExtrudeGeometry(shape, { depth: h - bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 10 });
  g.rotateX(-Math.PI / 2);                                   // shape (x, y) → world (x, -z); extrude depth → world y
  g.computeBoundingBox(); g.translate(0, -g.boundingBox!.min.y, 0); g.computeVertexNormals();
  return g;
}
