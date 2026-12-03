/**
 * Edg3 Game — catalog objects in the 3D town. The record player (the demo's hero prop) is real
 * geometry with a spinning platter; everything else reuses the existing procedural 2D art,
 * rendered once to a canvas and shown as a billboard, so all 28 objects work in 3D today.
 */
import * as THREE from 'three';
import { giftTag, type ObjectSprite } from '@/lib/game/catalog';
import { drawObject } from '../GameCanvas';
import { loadGlb, cloneGlb, nodeByName, disposeObject, MODEL_URLS } from './assets';

export interface ItemHandle {
  group: THREE.Group;
  update(t: number, dt: number, state: { isNew: boolean; near: boolean; playing: boolean }): void;
  dispose(): void;
}

function badgeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.roundRect(18, 6, 28, 36, 8); ctx.fill();
  ctx.beginPath(); ctx.moveTo(26, 42); ctx.lineTo(38, 42); ctx.lineTo(32, 52); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#111'; ctx.font = 'bold 30px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('!', 32, 36);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function artTexture(sprite: ObjectSprite): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.scale(3, 3); drawObject(ctx, sprite, 5, 4, 0.3, false, false);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const brass = () => new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.3, metalness: 0.9 });

/** Photo items encode their placement in the itemId: photo:<upright|flat>:<easel|table>:<size>:<assetUrl>. */
export function photoItemId(mode: 'upright' | 'flat', stand: 'easel' | 'table', size: number, assetUrl: string): string { return `photo:${mode}:${stand}:${size}:${assetUrl}`; }

function buildPhotoStand(group: THREE.Group, track: <T extends { dispose(): void }>(d: T) => T, spec: { mode: 'upright' | 'flat'; stand: 'easel' | 'table'; size: number; assetUrl: string }, isDisposed: () => boolean): number {
  const wood = track(new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.8 }));
  const plateMat = track(new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.35, metalness: 0.05 }));
  let top = 1.0, surfaceY = 0, surfaceZ = 0, tilt = 0;
  if (spec.stand === 'easel') {
    // two legs + a back leg + a ledge; the cutout leans back a touch, facing the plaza (south, +z)
    const leg = (x: number, z: number, rz: number, rx: number) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 1.3, 8), wood); m.position.set(x, 0.65, z); m.rotation.set(rx, 0, rz); group.add(m); };
    leg(-0.3, 0.05, 0.16, 0.0); leg(0.3, 0.05, -0.16, 0.0); leg(0, -0.25, 0, -0.35);
    const ledge = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.04, 0.08), wood); ledge.position.set(0, 0.5, 0.08); group.add(ledge);
    surfaceY = 0.52; surfaceZ = 0.06; tilt = -0.12; top = 1.45;
  } else {
    // a small round table and a plate
    const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 28), wood); tableTop.position.y = 0.7; group.add(tableTop);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.68, 10), wood); post.position.y = 0.35; group.add(post);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.04, 20), wood); foot.position.y = 0.02; group.add(foot);
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.3, 0.025, 36), plateMat); plate.position.y = 0.735; group.add(plate);
    surfaceY = 0.75; top = 1.05;
  }
  new THREE.TextureLoader().load(spec.assetUrl, (tex) => {
    if (isDisposed()) { tex.dispose(); return; }
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; track(tex);
    const img = tex.image as { width: number; height: number };
    const aspect = img.width / img.height, s = spec.size;
    const w = aspect >= 1 ? s : s * aspect, h = aspect >= 1 ? s / aspect : s; // fit inside size×size, never stretched
    const mat = track(new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.85, metalness: 0 }));
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    if (spec.mode === 'upright') { plane.position.set(0, surfaceY + h / 2, surfaceZ); plane.rotation.x = tilt; }
    else { plane.rotation.x = -Math.PI / 2; plane.position.set(0, surfaceY + 0.012, 0); }
    group.add(plane);
  }, undefined, () => { /* asset missing: the stand stays */ });
  return top;
}

/** `label` is the item's name; only the welcome gift uses it (the tag on the box reads "For <name>"). */
export function buildItem(sprite: ObjectSprite, tx: number, ty: number, itemId?: string, mode: 'ground' | 'wall' = 'ground', label?: string): ItemHandle {
  const group = new THREE.Group(); group.position.set(tx + 0.5, 0, ty + 0.5);
  const disposables: Array<{ dispose(): void }> = [];
  const track = <T extends { dispose(): void }>(d: T): T => { disposables.push(d); return d; };

  // ground ring (pulses when new / near)
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 32), track(new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0, side: THREE.DoubleSide })));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.045; group.add(ring);
  // "!" badge
  const badge = new THREE.Sprite(track(new THREE.SpriteMaterial({ map: track(badgeTexture()), transparent: true, depthTest: false })));
  badge.scale.set(0.45, 0.45, 1); badge.renderOrder = 10; group.add(badge);

  let platter: THREE.Object3D | null = null;
  let notes: THREE.Sprite[] = [];
  let top = 1.0;
  let disposed = false;
  let glb: THREE.Object3D | null = null;
  let ball: THREE.Mesh | null = null;
  if (sprite === 'hoop' && mode === 'wall') {
    // A real hoop on the wall (the 32 px billboard clipped into the wall and floated its ball beside it). Local +z faces
    // away from the wall; the group origin sits on the wall face at backboard height (mountItem places + turns it).
    const white = track(new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.6 }));
    const red = track(new THREE.MeshStandardMaterial({ color: 0xd8342c, roughness: 0.6 }));
    const orange = track(new THREE.MeshStandardMaterial({ color: 0xe8702a, roughness: 0.5, metalness: 0.2 }));
    const iron = track(new THREE.MeshStandardMaterial({ color: 0x2b2d31, roughness: 0.6, metalness: 0.4 }));
    const m = (g: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => { const mm = new THREE.Mesh(g, mat); mm.position.set(x, y, z); group.add(mm); return mm; };
    m(new THREE.BoxGeometry(0.1, 0.1, 0.16), iron, 0, 0.1, 0.08);                                   // wall bracket
    m(new THREE.BoxGeometry(0.9, 0.62, 0.04), white, 0, 0.12, 0.17);                                 // backboard
    for (const [w, h, x, y] of [[0.5, 0.03, 0, 0.3], [0.5, 0.03, 0, 0.0], [0.03, 0.33, -0.235, 0.15], [0.03, 0.33, 0.235, 0.15]] as const) m(new THREE.BoxGeometry(w, h, 0.012), red, x, y, 0.195); // target square
    m(new THREE.BoxGeometry(0.9, 0.03, 0.012), red, 0, -0.18, 0.195);                               // bottom edge stripe
    m(new THREE.BoxGeometry(0.12, 0.05, 0.1), orange, 0, -0.13, 0.24);                              // rim plate
    const rim = m(new THREE.TorusGeometry(0.23, 0.016, 10, 28), orange, 0, -0.13, 0.5); rim.rotation.x = Math.PI / 2;
    const netGeo = new THREE.CylinderGeometry(0.22, 0.13, 0.36, 12, 4, true);
    const net = m(netGeo, track(new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.75 })), 0, -0.32, 0.5);
    net.rotation.y = Math.PI / 12; net.name = 'keep';   // mountItem hides cylinder plinths; the net is one
    ball = m(new THREE.SphereGeometry(0.12, 16, 12), orange, 0.35, -1.35 + 0.12, 0.85);              // the ball on the ground, bounces
    for (const rz of [0, Math.PI / 2]) { const seam = new THREE.Mesh(new THREE.TorusGeometry(0.121, 0.006, 6, 24), iron); seam.rotation.set(rz, 0, rz ? 0 : 0); ball.add(seam); }
    top = 0.55;
  } else if (sprite === 'recordPlayer') {
    const placeholder = new THREE.Group(); group.add(placeholder);
    const wood = track(new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.75 }));
    const dark = track(new THREE.MeshStandardMaterial({ color: 0x2a2320, roughness: 0.6 }));
    const b = track(brass());
    const m = (g: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => { const mm = new THREE.Mesh(g, mat); mm.position.set(x, y, z); placeholder.add(mm); return mm; };
    m(new THREE.BoxGeometry(0.7, 0.5, 0.5), wood, 0, 0.25, 0);            // cabinet
    m(new THREE.BoxGeometry(0.74, 0.08, 0.54), dark, 0, 0.54, 0);          // deck
    for (const sx of [-0.3, 0.3]) m(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 8), b, sx, 0.25, 0.26);
    platter = m(new THREE.CylinderGeometry(0.2, 0.2, 0.025, 28), track(new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.35, metalness: 0.2 })), -0.08, 0.6, 0);
    const label = m(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 20), track(new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.6 })), 0, 0.005, 0); platter.add(label); label.position.set(0, 0.005, 0);
    const arm = m(new THREE.BoxGeometry(0.03, 0.02, 0.26), b, 0.17, 0.63, -0.08); arm.rotation.y = -0.5;
    m(new THREE.CylinderGeometry(0.035, 0.035, 0.06, 10), b, 0.24, 0.61, -0.18);
    const horn = m(new THREE.ConeGeometry(0.17, 0.4, 20, 1, true), track(new THREE.MeshStandardMaterial({ color: 0xd4a84b, roughness: 0.25, metalness: 0.9, side: THREE.DoubleSide })), 0.18, 0.95, 0.05);
    horn.rotation.set(-0.9, 0, -0.5);
    m(new THREE.CylinderGeometry(0.03, 0.05, 0.3, 10), b, 0.1, 0.72, 0.02).rotation.z = 0.5;
    top = 1.15;
    // floating notes when playing
    const noteTex = track((() => { const c = document.createElement('canvas'); c.width = c.height = 32; const ctx = c.getContext('2d')!; ctx.fillStyle = '#fde68a'; ctx.font = '26px serif'; ctx.textAlign = 'center'; ctx.fillText('♪', 16, 26); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })());
    for (let i = 0; i < 3; i++) { const s = new THREE.Sprite(track(new THREE.SpriteMaterial({ map: noteTex, transparent: true, opacity: 0, depthTest: false }))); s.scale.set(0.25, 0.25, 1); s.renderOrder = 9; group.add(s); notes.push(s); }
    // the pack's record player replaces the placeholder; Platter + RecordLabel spin together around their common centre
    void loadGlb(MODEL_URLS.recordPlayer).then(src => {
      if (!src || disposed) return;
      const model = cloneGlb(src); glb = model;
      const plat = nodeByName(model, 'Platter'), label = nodeByName(model, 'RecordLabel');
      if (plat) {
        const pivot = new THREE.Group(); pivot.position.copy(plat.position); model.add(pivot);
        for (const n of [plat, label]) { if (!n) continue; n.position.sub(pivot.position); pivot.add(n); }
        platter = pivot;
      }
      model.rotation.y = -Math.PI / 2; // tone arm toward the path
      group.remove(placeholder); disposeObject(placeholder);
      group.add(model);
      top = 0.95;
    });
  } else if (sprite === 'gift') {
    // the welcome gift: a wrapped box in the town's teal with a brass ribbon and bow, and a cream tag with the player's name
    const teal = track(new THREE.MeshStandardMaterial({ color: 0x1f6f78, roughness: 0.55 }));
    const tealLight = track(new THREE.MeshStandardMaterial({ color: 0x2a8f9a, roughness: 0.55 }));
    const ribbon = track(new THREE.MeshStandardMaterial({ color: 0xd4a84b, roughness: 0.35, metalness: 0.6 }));
    const m = (g: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => { const mm = new THREE.Mesh(g, mat); mm.position.set(x, y, z); mm.castShadow = true; group.add(mm); return mm; };
    m(new THREE.BoxGeometry(0.56, 0.4, 0.56), teal, 0, 0.2, 0);                                     // the box
    m(new THREE.BoxGeometry(0.6, 0.1, 0.6), tealLight, 0, 0.45, 0);                                  // the lid
    m(new THREE.BoxGeometry(0.08, 0.52, 0.61), ribbon, 0, 0.26, 0);                                  // ribbon both ways
    m(new THREE.BoxGeometry(0.61, 0.52, 0.08), ribbon, 0, 0.26, 0);
    for (const rz of [0.7, -0.7]) { const loop = m(new THREE.TorusGeometry(0.09, 0.025, 8, 18), ribbon, Math.sign(rz) * 0.1, 0.57, 0); loop.rotation.set(0, 0, rz); }   // the bow
    m(new THREE.SphereGeometry(0.045, 10, 8), ribbon, 0, 0.55, 0);
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fdf6e3'; ctx.fillRect(0, 0, 256, 128); ctx.strokeStyle = '#9a7b3a'; ctx.lineWidth = 6; ctx.strokeRect(6, 6, 244, 116);
    const text = label ? giftTag(label) : 'For you';
    ctx.fillStyle = '#0b1220'; ctx.font = `bold ${text.length > 12 ? 30 : 42}px Georgia, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 128, 66);
    const tagTex = track(new THREE.CanvasTexture(c)); tagTex.colorSpace = THREE.SRGBColorSpace;
    const tag = m(new THREE.PlaneGeometry(0.34, 0.17), track(new THREE.MeshStandardMaterial({ map: tagTex, roughness: 0.8, side: THREE.DoubleSide })), 0.14, 0.3, 0.33); tag.rotation.set(-0.12, 0.25, -0.08);
    top = 0.75;
  } else if (sprite === 'snapshot' && itemId?.startsWith('photo:')) {
    const [, mode, stand, size, ...rest] = itemId.split(':');
    top = buildPhotoStand(group, track, { mode: mode as 'upright' | 'flat', stand: stand as 'easel' | 'table', size: Number(size) || 1, assetUrl: rest.join(':') }, () => disposed);
  } else if (mode === 'wall') {
    // other wall items (the mural) hang flat against the wall as a plaque instead of a camera-facing sprite that cuts into it
    const tex = track(artTexture(sprite));
    const plaqueMat = track(new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.05, roughness: 0.8 }));
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), plaqueMat); plaque.position.z = 0.03; group.add(plaque);
    if (itemId) new THREE.TextureLoader().load(`/api/game/art/${encodeURIComponent(itemId)}`, (t) => {
      if (disposed) { t.dispose(); return; }
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; track(t); plaqueMat.map = t; plaqueMat.needsUpdate = true;
    }, undefined, () => { /* keep the drawing */ });
    top = 0.7;
  } else {
    const tex = track(artTexture(sprite));
    const billMat = track(new THREE.SpriteMaterial({ map: tex, transparent: true, alphaTest: 0.05 }));
    const bill = new THREE.Sprite(billMat);
    bill.center.set(0.5, 0.08); bill.scale.set(1.15, 1.15, 1); bill.position.y = 0.02; group.add(bill);
    // generated, style-matched art replaces the procedural drawing when the server has one (404 = keep the fallback)
    if (itemId) new THREE.TextureLoader().load(`/api/game/art/${encodeURIComponent(itemId)}`, (t) => {
      if (disposed) { t.dispose(); return; }
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; track(t);
      billMat.map = t; billMat.needsUpdate = true;
      bill.center.set(0.5, 0.04); bill.scale.set(1.3, 1.3, 1); // 1024² sprite, object ~1.2 m tall, foot at the plinth
    }, undefined, () => { /* no generated art: the procedural billboard stays */ });
    // a small plinth so billboards sit on something
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.06, 20), track(new THREE.MeshStandardMaterial({ color: 0x4b515e, roughness: 0.6 })));
    plinth.position.y = 0.03; group.add(plinth);
    top = 1.1;
  }

  return {
    group,
    update(t, dt, s) {
      badge.visible = s.isNew; badge.position.y = top + 0.25 + Math.sin(t * 3) * 0.06;
      const ringMat = ring.material as THREE.MeshBasicMaterial;
      const target = s.isNew ? 0.55 + 0.25 * Math.sin(t * 4) : s.near ? 0.35 + 0.2 * Math.sin(t * 4) : 0;
      ringMat.opacity += (target - ringMat.opacity) * Math.min(1, dt * 8);
      ringMat.color.set(s.isNew ? 0xfbbf24 : 0xffffff);
      if (platter) platter.rotation.y += (s.playing ? 2.6 : 0) * dt;
      if (ball) { const ph = (t * 1.6) % (Math.PI * 2); ball.position.y = -1.35 + 0.12 + Math.abs(Math.sin(ph)) * (s.near || s.isNew ? 0.45 : 0.12); ball.rotation.z -= dt * 1.5; }
      notes.forEach((n, i) => { const ph = ((t * 0.5) + i / 3) % 1; (n.material as THREE.SpriteMaterial).opacity = s.playing ? 1 - ph : 0; n.position.set(0.18 + Math.sin(t * 2 + i) * 0.12, 1.0 + ph * 0.9, 0.05); });
    },
    dispose() { disposed = true; group.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); }); if (glb) disposeObject(glb); disposables.forEach(d => d.dispose()); notes = []; },
  };
}
