// Zone3 Home: the window, its curtains and brass ornament, the record console and the turntable, built to
// Derrick's "Coastal mid-century window and hi-fi" sheet. Only HomeScene uses this. Every builder returns a
// group whose origin is documented beside it; materials come in from the room so the walnut, aged brass and
// ivory match the rest of the furniture.
import * as THREE from 'three';

export const box = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); return b; };

/** A box with rounded (bevelled) edges: upholstery, cushions, chamfered woodwork. */
export function roundedBox(w: number, h: number, d: number, r: number, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const shape = new THREE.Shape(); const hw = w / 2 - r, hh = h / 2 - r;
  shape.moveTo(-hw, -h / 2); shape.lineTo(hw, -h / 2); shape.absarc(hw, -hh, r, -Math.PI / 2, 0, false); shape.lineTo(w / 2, hh); shape.absarc(hw, hh, r, 0, Math.PI / 2, false); shape.lineTo(-hw, h / 2); shape.absarc(-hw, hh, r, Math.PI / 2, Math.PI, false); shape.lineTo(-w / 2, -hh); shape.absarc(-hw, -hh, r, Math.PI, Math.PI * 1.5, false);
  const g = new THREE.ExtrudeGeometry(shape, { depth: d - r * 2, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 5, curveSegments: 10 });
  g.center(); const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); return mesh;
}

const shadowed = (o: THREE.Object3D, cast = true, receive = true) => { o.traverse(c => { const m = c as THREE.Mesh; if (m.isMesh) { m.castShadow = cast; m.receiveShadow = receive; } }); return o; };

export interface WoodMats { walnut: THREE.Material; walnutDark: THREE.Material }

// ── the window ──────────────────────────────────────────────────────────────────────────────────
/**
 * A recessed walnut window: deep jambs through the wall, an outer casing proud of the plaster, lightly bevelled
 * mullions in a nine-pane layout, a sill that projects into the room, and clear glass with an angle-dependent
 * reflection. Origin: the centre of the opening on the wall plane; +z is into the room.
 */
export function buildWindowFrame(WW: number, WH: number, m: WoodMats & { brass: THREE.Material }, track: <T extends { dispose(): void }>(d: T) => T) {
  const g = new THREE.Group();
  const J = 0.09, DEPTH = 0.3;                                   // jamb width, jamb depth (wall is 0.1 thick; the rest is the reveal into the room)
  // jambs (the reveal): the wall's thickness plus a deep reveal into the room
  for (const [w, h, x, y] of [[WW + 2 * J, J, 0, WH / 2 + J / 2], [WW + 2 * J, J, 0, -WH / 2 - J / 2], [J, WH, -WW / 2 - J / 2, 0], [J, WH, WW / 2 + J / 2, 0]] as const)
    g.add(roundedBox(w, h, DEPTH, 0.012, m.walnut, x, y, DEPTH / 2 - 0.1));
  // outer casing, proud of the wall: top and sides (the sill takes the bottom)
  const C = 0.14;
  for (const [w, h, x, y] of [[WW + 2 * J + 2 * C, C, 0, WH / 2 + J + C / 2], [C, WH + 2 * J + C, -WW / 2 - J - C / 2, C / 2], [C, WH + 2 * J + C, WW / 2 + J + C / 2, C / 2]] as const)
    g.add(roundedBox(w, h, 0.05, 0.012, m.walnut, x, y, 0.2 + 0.025));
  // sill: a thick walnut board projecting into the room, with an apron under it
  g.add(roundedBox(WW + 2 * J + 2 * C + 0.1, 0.055, 0.34, 0.012, m.walnut, 0, -WH / 2 - J - 0.03, 0.2 + 0.17 - 0.17));
  g.add(box(WW + 2 * J + 2 * C, 0.09, 0.03, m.walnutDark, 0, -WH / 2 - J - 0.1, 0.2));
  // a thin inner lip where the glass meets the jambs (the recessed step)
  for (const [w, h, x, y] of [[WW + 0.04, 0.025, 0, WH / 2 - 0.0125], [WW + 0.04, 0.025, 0, -WH / 2 + 0.0125], [0.025, WH, -WW / 2 + 0.0125, 0], [0.025, WH, WW / 2 - 0.0125, 0]] as const)
    g.add(box(w, h, 0.05, m.walnutDark, x, y, 0.0));
  // mullions: nine panes, lightly bevelled bars
  for (const x of [-WW / 6, WW / 6]) g.add(roundedBox(0.045, WH, 0.06, 0.009, m.walnutDark, x, 0, 0.0));
  for (const y of [-WH / 6, WH / 6]) g.add(roundedBox(WW, 0.045, 0.06, 0.009, m.walnutDark, 0, y, 0.0));
  shadowed(g);
  // glass: faint tint, a reflection that grows at grazing angles (physical Fresnel), never hides the landscape
  const glassMat = track(new THREE.MeshPhysicalMaterial({ color: 0xd6e6f4, transparent: true, opacity: 0.14, roughness: 0.03, metalness: 0, reflectivity: 1, ior: 1.52, envMapIntensity: 1.8, depthWrite: false, side: THREE.FrontSide }));
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(WW, WH), glassMat); glass.position.z = -0.02; glass.renderOrder = 2; g.add(glass);
  return { group: g, glass };
}

// ── the brass ornament ───────────────────────────────────────────────────────────────────────────
/**
 * The Art Deco fan: five satin-brass bars radiating down from an apex, a short crossbar under the apex, a wide
 * bottom rail on small feet, an eyelet at the top and a fine cord up to the frame. Origin: where the cord is
 * anchored (top of the opening); the piece hangs straight down from there, slightly in front of the glass.
 */
export function buildOrnament(brass: THREE.Material, cord: THREE.Material) {
  const g = new THREE.Group();
  const T = 0.007;                                                                        // thickness of the brass stock
  const line = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.12, 6), cord); line.position.y = -0.06; g.add(line);
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.0035, 8, 20), brass); eye.position.y = -0.135; g.add(eye);
  const apexY = -0.158;
  g.add(roundedBox(0.034, 0.03, T, 0.003, brass, 0, apexY, 0));                        // the hub the bars meet at
  for (const a of [-0.45, -0.22, 0, 0.22, 0.45]) {                                        // the fan, pivoting at the hub
    const bar = roundedBox(0.014, 0.4, T, 0.003, brass, 0, 0, 0); bar.rotation.z = a; bar.position.set(Math.sin(a) * 0.2, apexY - Math.cos(a) * 0.2, 0); g.add(bar);
  }
  g.add(roundedBox(0.3, 0.016, T, 0.003, brass, 0, apexY - 0.09, 0));                   // short crossbar under the apex
  g.add(roundedBox(0.5, 0.02, T, 0.003, brass, 0, apexY - 0.4, 0));                     // bottom rail
  for (const x of [-0.2, -0.067, 0.067, 0.2]) g.add(roundedBox(0.012, 0.03, T, 0.003, brass, x, apexY - 0.42, 0));   // feet
  shadowed(g, true, false);
  return g;
}

// ── curtains ────────────────────────────────────────────────────────────────────────────────────
/**
 * Two ivory linen panels on an aged-brass rod with rings: pinch pleats at the heading that loosen into
 * irregular folds, and an uneven, visible hem. Origin: the window centre on the wall plane. The panels hang
 * either side of the opening, clear of the glass.
 */
export function buildCurtains(WW: number, WH: number, linen: THREE.Material, brassAged: THREE.Material, track: <T extends { dispose(): void }>(d: T) => T) {
  const g = new THREE.Group();
  const rodY = WH / 2 + 0.36, rodZ = 0.3, rodLen = WW + 1.5;
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, rodLen, 14), brassAged); rod.rotation.z = Math.PI / 2; rod.position.set(0, rodY, rodZ); g.add(rod);
  for (const sx of [-1, 1]) {
    const fin = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 12), brassAged); fin.position.set(sx * (rodLen / 2 + 0.02), rodY, rodZ); g.add(fin);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 12), brassAged); collar.rotation.z = Math.PI / 2; collar.position.set(sx * (rodLen / 2 - 0.02), rodY, rodZ); g.add(collar);
    // bracket back to the wall
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, rodZ - 0.05, 8), brassAged); br.rotation.x = Math.PI / 2; br.position.set(sx * (rodLen / 2 - 0.3), rodY, (rodZ - 0.05) / 2 + 0.05); g.add(br);
  }
  const PW = 0.62, PH = WH + 0.62, SEG_X = 56, SEG_Y = 18;
  const seed = (n: number) => { let s = n; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; };
  for (const sx of [-1, 1]) {
    const r = seed(sx > 0 ? 31 : 47);
    const geo = new THREE.PlaneGeometry(PW, PH, SEG_X, SEG_Y);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    // fold recipe for this panel: regular pinch pleats plus two slower irregular waves
    const f1 = 9 + r() * 2, f2 = 2.3 + r() * 1.2, p1 = r() * 6.28, p2 = r() * 6.28, f3 = 4.5 + r(), p3 = r() * 6.28;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i); const t = (y + PH / 2) / PH;          // t = 0 at the hem, 1 at the heading
      const u = x / PW;
      const pleat = Math.sin(u * f1 * 6.28 + p1) * (0.045 + 0.03 * t);               // sharp, regular at the top
      const wave = Math.sin(u * f2 * 6.28 + p2 + (1 - t) * 1.6) * 0.035 * (1 - 0.6 * t); // slow irregular swing toward the hem
      const wave2 = Math.sin(u * f3 * 6.28 + p3) * 0.018 * (1 - t);
      pos.setZ(i, pleat + wave + wave2);
      if (y < -PH / 2 + 0.001) pos.setY(i, y + Math.sin(u * f1 * 6.28 + p1) * 0.012 + Math.sin(u * 5.1 + p2) * 0.014);   // uneven hem
    }
    geo.computeVertexNormals();
    const panel = new THREE.Mesh(geo, linen); panel.position.set(sx * (WW / 2 + 0.36), rodY - 0.06 - PH / 2, rodZ - 0.03); panel.castShadow = true; panel.receiveShadow = true; g.add(panel);
    // heading: a stiff pleat-tape band across the top of the panel
    const head = new THREE.Mesh(new THREE.PlaneGeometry(PW, 0.075, SEG_X, 2), linen);
    const hp = head.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < hp.count; i++) { const u = hp.getX(i) / PW; hp.setZ(i, Math.sin(u * f1 * 6.28 + p1) * 0.075 + 0.004); }
    head.geometry.computeVertexNormals(); head.position.set(sx * (WW / 2 + 0.36), rodY - 0.06 - 0.0375, rodZ - 0.03); head.castShadow = true; g.add(head);
    // hem: a doubled band along the bottom, a little proud of the cloth
    const hem = new THREE.Mesh(new THREE.PlaneGeometry(PW, 0.06, SEG_X, 2), linen);
    const hmp = hem.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < hmp.count; i++) { const u = hmp.getX(i) / PW; const yy = hmp.getY(i); hmp.setZ(i, Math.sin(u * f1 * 6.28 + p1) * 0.045 + Math.sin(u * f2 * 6.28 + p2 + 1.6) * 0.035 + Math.sin(u * f3 * 6.28 + p3) * 0.018 + 0.006); if (yy < -0.029) hmp.setY(i, yy + Math.sin(u * f1 * 6.28 + p1) * 0.012 + Math.sin(u * 5.1 + p2) * 0.014); }
    hem.geometry.computeVertexNormals(); hem.position.set(sx * (WW / 2 + 0.36), rodY - 0.06 - PH + 0.03, rodZ - 0.03); hem.castShadow = true; g.add(hem);
    // rings and hooks: seven per panel, hanging on the rod above each pinch
    for (let k = 0; k < 7; k++) {
      const u = -0.5 + (k + 0.5) / 7; const x = sx * (WW / 2 + 0.36) + u * PW;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.005, 8, 18), brassAged); ring.rotation.y = Math.PI / 2; ring.position.set(x, rodY, rodZ); g.add(ring);
      const hook = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.035, 6), brassAged); hook.position.set(x, rodY - 0.045, rodZ - 0.02); g.add(hook);
    }
    track(geo); track(head.geometry); track(hem.geometry);
  }
  shadowed(g, true, false);
  return g;
}

// ── record console ───────────────────────────────────────────────────────────────────────────────
/**
 * A floor-standing walnut record console: recessed darker plinth, three drawers on the left with brass bar
 * pulls, a single door on the right with a vertical pull, and a slightly overhanging top. Origin: the floor
 * under the console's centre; the front faces +z. Returns the group and the height of the top surface.
 */
export function buildConsole(m: WoodMats & { brass: THREE.Material }) {
  const g = new THREE.Group();
  const W = 1.5, D = 0.5, BODY_H = 0.74, PLINTH_H = 0.08, TOP_T = 0.035;
  g.add(box(W - 0.07, PLINTH_H, D - 0.05, m.walnutDark, 0, PLINTH_H / 2, -0.01));                       // recessed plinth (a shallow step, so it never reads as floating)
  g.add(roundedBox(W, BODY_H, D, 0.008, m.walnut, 0, PLINTH_H + BODY_H / 2, 0));                       // carcass
  const topY = PLINTH_H + BODY_H + TOP_T / 2;
  g.add(roundedBox(W + 0.06, TOP_T, D + 0.05, 0.01, m.walnut, 0, topY, 0.01));                          // overhanging top
  const faceZ = D / 2 + 0.008;
  // drawers on the left: three fronts with a slim gap and a brass bar pull each
  const DW = 0.64, DH = (BODY_H - 0.08) / 3 - 0.012;
  for (let i = 0; i < 3; i++) {
    const y = PLINTH_H + 0.04 + DH / 2 + i * (DH + 0.012);
    g.add(roundedBox(DW, DH, 0.02, 0.005, m.walnut, -0.4, y, faceZ));
    g.add(roundedBox(0.22, 0.013, 0.013, 0.004, m.brass, -0.4, y, faceZ + 0.018));
  }
  // door on the right with a vertical pull near its hinge-side edge
  g.add(roundedBox(0.7, BODY_H - 0.08, 0.02, 0.005, m.walnut, 0.38, PLINTH_H + BODY_H / 2, faceZ));
  g.add(roundedBox(0.013, 0.2, 0.013, 0.004, m.brass, 0.06, PLINTH_H + BODY_H / 2, faceZ + 0.018));
  shadowed(g);
  return { group: g, top: topY + TOP_T / 2 };
}

// ── turntable ────────────────────────────────────────────────────────────────────────────────────
export interface TurntableMats { walnut: THREE.Material; metal: THREE.Material; black: THREE.Material; ivory: THREE.Material; rubber: THREE.Material; smoked: THREE.Material }
/**
 * A walnut-plinth turntable: rubber feet, a brushed-metal platter with a black record and an ivory label, a
 * tonearm on the right, a knob and a round switch at the front, and a smoked dust cover hinged at the back and
 * standing open. Origin: the bottom centre (the feet touch y 0). Returns the group and the platter pivot.
 */
export function buildTurntable(m: TurntableMats) {
  const g = new THREE.Group();
  const PW = 0.44, PD = 0.34, PH = 0.06, FOOT = 0.015;
  for (const [x, z] of [[-0.19, -0.14], [0.19, -0.14], [-0.19, 0.14], [0.19, 0.14]]) { const f = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.012, FOOT, 10), m.rubber); f.position.set(x, FOOT / 2, z); g.add(f); }
  g.add(roundedBox(PW, PH, PD, 0.006, m.walnut, 0, FOOT + PH / 2, 0));
  const deck = FOOT + PH;
  const platter = new THREE.Group(); platter.position.set(-0.055, deck, 0.0); g.add(platter);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.014, 48), m.metal); disc.position.y = 0.007; platter.add(disc);
  const record = new THREE.Mesh(new THREE.CylinderGeometry(0.138, 0.138, 0.004, 48), m.black); record.position.y = 0.016; platter.add(record);
  const label = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.0045, 32), m.ivory); label.position.y = 0.0185; platter.add(label);
  const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.03, 8), m.metal); spindle.position.y = 0.025; platter.add(spindle);
  // tonearm: a pivot base at the back right, the arm reaching over the record to a headshell
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.028, 20), m.metal); base.position.set(0.155, deck + 0.014, -0.09); g.add(base);
  const pivot = new THREE.Vector3(0.155, deck + 0.05, -0.09), tip = new THREE.Vector3(0.01, deck + 0.03, 0.06);
  const dir = tip.clone().sub(pivot); const len = dir.length();
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, len, 8), m.metal); arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()); arm.position.copy(pivot).add(dir.multiplyScalar(0.5)); g.add(arm);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.024, 8), m.metal); post.position.set(0.155, deck + 0.04, -0.09); g.add(post);
  const weight = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.03, 12), m.black); weight.rotation.x = Math.PI / 2; weight.position.set(0.175, deck + 0.052, -0.125); g.add(weight);
  const head = roundedBox(0.022, 0.012, 0.03, 0.003, m.black, tip.x, tip.y, tip.z); head.rotation.y = -0.6; g.add(head);
  // knob and switch at the front
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.012, 20), m.metal); knob.position.set(0.17, deck + 0.006, 0.125); g.add(knob);
  const sw = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.006, 16), m.black); sw.position.set(-0.17, deck + 0.003, 0.13); g.add(sw);
  // dust cover: five thin smoked panels, hinged along the back edge of the plinth, standing open
  const cover = new THREE.Group(); cover.position.set(0, deck, -PD / 2); g.add(cover);
  const CH = 0.13, t = 0.006;
  cover.add(box(PW, t, PD, m.smoked, 0, CH, PD / 2));                 // top
  cover.add(box(PW, CH, t, m.smoked, 0, CH / 2, PD));                 // front
  cover.add(box(PW, CH, t, m.smoked, 0, CH / 2, 0));                  // back
  cover.add(box(t, CH, PD, m.smoked, -PW / 2, CH / 2, PD / 2));       // sides
  cover.add(box(t, CH, PD, m.smoked, PW / 2, CH / 2, PD / 2));
  cover.rotation.x = -1.2;
  for (const x of [-0.14, 0.14]) { const h = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 0.012), m.black); h.position.set(x, deck + 0.004, -PD / 2 - 0.004); g.add(h); }   // hinges
  shadowed(g, true, false);
  return { group: g, platter };
}

/** Two record sleeves lying beside the turntable; the top one carries a picture. Origin: the surface they lie on. */
export function buildSleeves(ivory: THREE.Material, picture: THREE.Material) {
  const g = new THREE.Group();
  const under = box(0.31, 0.008, 0.31, ivory, 0.02, 0.004, 0.01); under.rotation.y = 0.18; g.add(under);
  const top = box(0.31, 0.008, 0.31, ivory, 0, 0.012, 0); top.rotation.y = -0.1; g.add(top);
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.29, 0.29), picture); pic.rotation.x = -Math.PI / 2; pic.rotation.z = 0.1; pic.position.set(0, 0.0165, 0); top.add(pic);
  pic.rotation.set(-Math.PI / 2, 0, 0); pic.position.set(0, 0.0045, 0);
  shadowed(g, true, false);
  return g;
}
