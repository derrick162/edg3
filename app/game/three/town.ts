/**
 * Edg3 Game — the 3D plaza. Geometry + materials for the town around the fountain, built from
 * lib/game/layout3d (same tile map as the 2D town). Materials follow the art pack brief: damp
 * graphite paving, painted teal metal roofs, brushed brass, warm window light, cyan water.
 * The pack's terrain textures are used as ground maps; its sprites stay 2D (icons / references).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TERRAIN_FILES, SPRITE_FILES } from '@/lib/game/art';
import { MAP_W, MAP_H, BASE_MAP, isWalkableTile } from '@/lib/game/town';
import { buildings3d, props3d, trees3d, tilesOf, FOUNTAIN, type Building3D } from '@/lib/game/layout3d';
import { loadGlb, cloneGlb, meshesWithMaterial, disposeObject, MODEL_URLS, PAVING_MAPS, GRASS_MAPS, softDotTexture, flattenByMaterial, instanceOf, hash01 } from './assets';

export interface TownHandles {
  group: THREE.Group;
  /** Workshop windows + door light; ramps between dark and lit. */
  setWorkshopActive(on: boolean): void;
  /** Per-frame animation (water, spray, lamp flicker). `real` = unclamped seconds since the last frame, for the unlock ramp. */
  update(t: number, dt: number, real?: number): void;
  /** World position just outside each building's door (for framing / navigation). */
  doorOf(b: Building3D): THREE.Vector3;
  dispose(): void;
  /** Dev-only introspection for the unlock ramp. */
  debug(): Record<string, unknown>;
}

// ── materials ────────────────────────────────────────────────────────────────────────────────
const MAT = {
  graphite: (map?: THREE.Texture) => new THREE.MeshStandardMaterial({ map, color: 0xc3c8d2, roughness: 0.42, metalness: 0.18 }),
  plaza: (map?: THREE.Texture) => new THREE.MeshStandardMaterial({ map, color: 0xd0d5e0, roughness: 0.4, metalness: 0.15 }),
  grass: (map?: THREE.Texture) => new THREE.MeshStandardMaterial({ map, color: 0xb6cfc2, roughness: 0.95 }),
  water: (map?: THREE.Texture) => new THREE.MeshStandardMaterial({ map, color: 0x35cfe6, emissive: 0x0b8ea3, emissiveIntensity: 0.55, roughness: 0.15, metalness: 0.4, transparent: true, opacity: 0.9 }),
  stone: () => new THREE.MeshStandardMaterial({ color: 0x4b515e, roughness: 0.6, metalness: 0.1 }),
  stoneDark: () => new THREE.MeshStandardMaterial({ color: 0x33373f, roughness: 0.7 }),
  brass: () => new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.3, metalness: 0.9 }),
  teal: () => new THREE.MeshStandardMaterial({ color: 0x1d8c88, roughness: 0.38, metalness: 0.55 }),
  tealDark: () => new THREE.MeshStandardMaterial({ color: 0x14605f, roughness: 0.45, metalness: 0.5 }),
  wallHome: () => new THREE.MeshStandardMaterial({ color: 0x3b4157, roughness: 0.85 }),
  wallCafe: () => new THREE.MeshStandardMaterial({ color: 0x5a4040, roughness: 0.85 }),
  wallWorkshop: () => new THREE.MeshStandardMaterial({ color: 0x343a44, roughness: 0.8, metalness: 0.1 }),
  wood: () => new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.8 }),
  woodWarm: () => new THREE.MeshStandardMaterial({ color: 0x8a5a3a, roughness: 0.75 }),
  windowLit: () => new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffa94d, emissiveIntensity: 1.8, roughness: 0.4 }),
  windowDark: () => new THREE.MeshStandardMaterial({ color: 0x1a2130, emissive: 0x0a0f1a, emissiveIntensity: 0.3, roughness: 0.2, metalness: 0.3 }),
  lampGlass: () => new THREE.MeshStandardMaterial({ color: 0xffe3b0, emissive: 0xffb347, emissiveIntensity: 2.4 }),
  leafTeal: () => new THREE.MeshStandardMaterial({ color: 0x1f6f73, roughness: 0.9 }),
  leafTealDark: () => new THREE.MeshStandardMaterial({ color: 0x175458, roughness: 0.9 }),
  leafGold: () => new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.85 }),
  leafGoldDark: () => new THREE.MeshStandardMaterial({ color: 0xb8842e, roughness: 0.85 }),
  trunk: () => new THREE.MeshStandardMaterial({ color: 0x4a3324, roughness: 0.9 }),
  flowersBlue: () => new THREE.MeshStandardMaterial({ color: 0x5b7cff, emissive: 0x2a3cae, emissiveIntensity: 0.25, roughness: 0.8 }),
  moss: () => new THREE.MeshStandardMaterial({ color: 0x4f8a5a, roughness: 0.9 }),
};

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m;
}
const box = (w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
const cyl = (rt: number, rb: number, h: number, mat: THREE.Material, x = 0, y = 0, z = 0, seg = 16) => mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z);

function loadTexture(url: string, repeat = 1): THREE.Texture {
  const t = new THREE.TextureLoader().load(url);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 4;
  return t;
}

/** One flat mesh covering a set of tiles, textured per tile. */
function tileLayer(tiles: Array<{ x: number; y: number }>, y: number, mat: THREE.Material): THREE.Mesh | null {
  if (!tiles.length) return null;
  const geos = tiles.map(t => { const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); g.translate(t.x + 0.5, y, t.y + 0.5); return g; });
  const merged = mergeGeometries(geos, false); geos.forEach(g => g.dispose());
  return merged ? new THREE.Mesh(merged, mat) : null;
}

export function buildTown(scene: THREE.Scene): TownHandles {
  const group = new THREE.Group(); group.name = 'town';
  const disposables: Array<{ dispose(): void }> = [];
  const track = <T extends { dispose(): void }>(d: T): T => { disposables.push(d); return d; };

  // ── ground ──
  // turf: the grass replacement pack at one metre per repeat (the plane is MAP_W+8 × MAP_H+8 metres), mild normal,
  // metallic 0, mipmapped. A broad, soft world-space brightness variation (2-3 m blobs) hides the repeat at
  // walking distance. Near-white tint: the blue-hour lights supply the cool cast, lamps bring it back to olive.
  const GRASS_W = MAP_W + 8, GRASS_H = MAP_H + 8;
  const grassBase = track(loadTexture(GRASS_MAPS.base, 1)); grassBase.repeat.set(GRASS_W, GRASS_H);
  const grassNormal = track(loadTexture(GRASS_MAPS.normal, 1)); grassNormal.colorSpace = THREE.NoColorSpace; grassNormal.repeat.set(GRASS_W, GRASS_H);
  const grassRough = track(loadTexture(GRASS_MAPS.roughness, 1)); grassRough.colorSpace = THREE.NoColorSpace; grassRough.repeat.set(GRASS_W, GRASS_H);
  const grassVar = track((() => {
    const small = document.createElement('canvas'); small.width = small.height = 16; const sc = small.getContext('2d')!;
    const img = sc.createImageData(16, 16);
    for (let i = 0; i < 256; i++) { const v = 96 + Math.floor(hash01(i % 16, Math.floor(i / 16), 21) * 128); img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
    sc.putImageData(img, 0, 0);
    const c = document.createElement('canvas'); c.width = c.height = 256; const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(small, 0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; return t;
  })());
  const grassMat = track(new THREE.MeshStandardMaterial({ map: grassBase, normalMap: grassNormal, normalScale: new THREE.Vector2(0.35, 0.35), roughnessMap: grassRough, roughness: 1, metalness: 0, color: 0xbccbc0 }));
  grassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uGrassVar = { value: grassVar }; shader.uniforms.uGrassRepeat = { value: new THREE.Vector2(GRASS_W, GRASS_H) };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uGrassVar; uniform vec2 uGrassRepeat;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n{ vec2 gv = vMapUv / uGrassRepeat * vec2(2.6, 1.9); float v = texture2D(uGrassVar, gv).g; diffuseColor.rgb *= mix(0.84, 1.12, v); }');
  };
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(GRASS_W, GRASS_H), grassMat);
  grass.rotation.x = -Math.PI / 2; grass.position.set(MAP_W / 2, -0.01, MAP_H / 2); group.add(grass);
  const pathTex = track(loadTexture(TERRAIN_FILES.path, 1));
  const plazaTex = track(loadTexture(TERRAIN_FILES.plaza, 1));
  const waterTex = track(loadTexture(TERRAIN_FILES.water, 1));
  const path = tileLayer(tilesOf('='), 0.02, track(MAT.graphite(pathTex))); if (path) group.add(path);
  // plaza: the realism pack's graphite paving (base sRGB, normal + roughness linear), one texture per tile = consistent world scale
  const pavingBase = track(loadTexture(PAVING_MAPS.base, 1));
  const pavingNormal = track(loadTexture(PAVING_MAPS.normal, 1)); pavingNormal.colorSpace = THREE.NoColorSpace;
  const pavingRough = track(loadTexture(PAVING_MAPS.roughness, 1)); pavingRough.colorSpace = THREE.NoColorSpace;
  const pavingMat = track(new THREE.MeshStandardMaterial({ map: pavingBase, normalMap: pavingNormal, normalScale: new THREE.Vector2(0.45, 0.45), roughnessMap: pavingRough, roughness: 1, metalness: 0.08, color: 0xd8dde6 }));
  void plazaTex;
  const plaza = tileLayer([...tilesOf('P'), ...tilesOf('F')], 0.03, pavingMat); if (plaza) group.add(plaza);
  // kerb along the plaza edge
  const plazaTiles = tilesOf('P');
  const minX = Math.min(...plazaTiles.map(t => t.x)), maxX = Math.max(...plazaTiles.map(t => t.x)) + 1;
  const minY = Math.min(...plazaTiles.map(t => t.y)), maxY = Math.max(...plazaTiles.map(t => t.y)) + 1;
  const kerbMat = track(MAT.stoneDark());
  group.add(box(maxX - minX, 0.06, 0.08, kerbMat, (minX + maxX) / 2, 0.03, minY), box(maxX - minX, 0.06, 0.08, kerbMat, (minX + maxX) / 2, 0.03, maxY));
  group.add(box(0.08, 0.06, maxY - minY, kerbMat, minX, 0.03, (minY + maxY) / 2), box(0.08, 0.06, maxY - minY, kerbMat, maxX, 0.03, (minY + maxY) / 2));
  // pond
  const waterMat = track(MAT.water(waterTex));
  // pond ('~' tiles, bottom-right lawn): was a flat bright-cyan slab at lawn level ("a blue patch that glimmers").
  // Now dark, reflective water sunk 7 cm below the turf, a sloped earth bank all round, lily pads, reeds on the bank.
  const pondTiles = tilesOf('~');
  const pondMat = track(new THREE.MeshStandardMaterial({ map: waterTex, color: 0x24506a, emissive: 0x06202c, emissiveIntensity: 0.35, roughness: 0.1, metalness: 0.5, transparent: true, opacity: 0.94, envMapIntensity: 1.6 }));
  const water = tileLayer(pondTiles, -0.07, pondMat); if (water) group.add(water);
  const isPond = (x: number, y: number) => BASE_MAP[y]?.[x] === '~';
  { const bankMat = track(new THREE.MeshStandardMaterial({ color: 0x3b3328, roughness: 1 }));
    const quads: THREE.BufferGeometry[] = [];
    const quad = (a: number[], b: number[], c: number[], d: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(12), 2)); g.computeVertexNormals(); return g; };
    const BW = 0.38, YT = 0.005, YB = -0.075; // bank width on the lawn, top (turf) and bottom (water) heights
    for (const t of pondTiles) {
      const x0 = t.x, x1 = t.x + 1, z0 = t.y, z1 = t.y + 1;
      // one sloped strip per open edge, running from the water level at the tile edge up to the turf BW outside it
      if (!isPond(t.x, t.y - 1)) quads.push(quad([x0, YB, z0], [x1, YB, z0], [x1, YT, z0 - BW], [x0, YT, z0 - BW]));
      if (!isPond(t.x, t.y + 1)) quads.push(quad([x1, YB, z1], [x0, YB, z1], [x0, YT, z1 + BW], [x1, YT, z1 + BW]));
      if (!isPond(t.x - 1, t.y)) quads.push(quad([x0, YB, z1], [x0, YB, z0], [x0 - BW, YT, z0], [x0 - BW, YT, z1]));
      if (!isPond(t.x + 1, t.y)) quads.push(quad([x1, YB, z0], [x1, YB, z1], [x1 + BW, YT, z1], [x1 + BW, YT, z0]));
      // outer corner wedges so the bank has no notches
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        if (isPond(t.x + sx, t.y) || isPond(t.x, t.y + sz)) continue;
        const cx = sx < 0 ? x0 : x1, cz = sz < 0 ? z0 : z1;
        const a = [cx, YB, cz], b = [cx + sx * BW, YT, cz], c = [cx + sx * BW, YT, cz + sz * BW], d = [cx, YT, cz + sz * BW];
        quads.push((sx * sz < 0) ? quad(a, b, c, d) : quad(a, d, c, b));
      }
    }
    const bankGeo = mergeGeometries(quads, false); quads.forEach(q => q.dispose());
    if (bankGeo) { const bank = new THREE.Mesh(bankGeo, bankMat); (bankMat as THREE.MeshStandardMaterial).side = THREE.DoubleSide; group.add(bank); }
    // lily pads
    const padMat = track(new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.8 }));
    pondTiles.forEach((t, i) => {
      if (hash01(t.x, t.y, 81) > 0.45) return;
      const r = 0.1 + hash01(t.x, t.y, 82) * 0.1;
      const pad = new THREE.Mesh(new THREE.CircleGeometry(r, 14, 0.4, Math.PI * 1.8), padMat);
      pad.rotation.x = -Math.PI / 2; pad.rotation.z = hash01(t.x, t.y, 83) * Math.PI * 2;
      pad.position.set(t.x + 0.25 + hash01(t.x, t.y, 84) * 0.5, -0.062, t.y + 0.25 + hash01(t.x, t.y, 85 + i) * 0.5);
      group.add(pad);
    });
  }
  for (const t of tilesOf('~')) { const rim = box(1.04, 0.1, 1.04, track(MAT.stone()), t.x + 0.5, -0.06, t.y + 0.5); group.add(rim); }

  // ── fountain ──
  const stone = track(MAT.stone()), brass = track(MAT.brass());
  const f = new THREE.Group(); f.position.set(FOUNTAIN.x, 0, FOUNTAIN.z);
  const glbs: THREE.Object3D[] = [];
  let disposed = false;
  const fountainPlaceholder = new THREE.Group(); f.add(fountainPlaceholder);
  const fAdd = f.add.bind(f); f.add = (...objs: THREE.Object3D[]) => { fountainPlaceholder.add(...objs); return f; };
  f.add(cyl(FOUNTAIN.radius, FOUNTAIN.radius + 0.1, 0.55, stone, 0, 0.27, 0, 32));
  const rim = mesh(new THREE.TorusGeometry(FOUNTAIN.radius + 0.02, 0.06, 10, 40), brass, 0, 0.55, 0); rim.rotation.x = Math.PI / 2; f.add(rim);
  const basinWater = mesh(new THREE.CircleGeometry(FOUNTAIN.radius - 0.1, 40), waterMat, 0, 0.5, 0); basinWater.rotation.x = -Math.PI / 2; f.add(basinWater);
  const collar = mesh(new THREE.TorusGeometry(0.3, 0.04, 8, 24), brass, 0, 1.55, 0); collar.rotation.x = Math.PI / 2;
  f.add(cyl(0.22, 0.3, 1.1, stone, 0, 1.0, 0), collar);
  f.add(cyl(0.75, 0.6, 0.18, stone, 0, 1.62, 0, 28));
  const bowlWater = mesh(new THREE.CircleGeometry(0.68, 28), waterMat, 0, 1.72, 0); bowlWater.rotation.x = -Math.PI / 2; f.add(bowlWater);
  f.add(cyl(0.1, 0.14, 0.5, brass, 0, 1.95, 0), mesh(new THREE.SphereGeometry(0.16, 14, 12), brass, 0, 2.25, 0));
  f.add = fAdd; // everything below (lamps, spray) survives the GLB swap
  // brass lamps on the basin
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    const lampBox = box(0.16, 0.12, 0.16, track(MAT.lampGlass()), Math.cos(a) * (FOUNTAIN.radius - 0.02), 0.42, Math.sin(a) * (FOUNTAIN.radius - 0.02));
    f.add(lampBox);
  }
  // spray particles
  const N = 220;
  let sprayTop = 2.3;
  const sprayPos = new Float32Array(N * 3), sprayLife = new Float32Array(N), sprayVel = new Float32Array(N * 3);
  const sprayGeo = track(new THREE.BufferGeometry());
  sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3));
  const sprayMat = track(new THREE.PointsMaterial({ color: 0x9df3ff, map: softDotTexture(), size: 0.07, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
  const spray = new THREE.Points(sprayGeo, sprayMat); f.add(spray);
  const resetDrop = (i: number) => {
    const a = Math.random() * Math.PI * 2, r = Math.random() * 0.12, up = 2.3 + Math.random() * 1.2;
    sprayPos[i * 3] = Math.cos(a) * r; sprayPos[i * 3 + 1] = sprayTop; sprayPos[i * 3 + 2] = Math.sin(a) * r;
    sprayVel[i * 3] = Math.cos(a) * (0.5 + Math.random() * 0.5); sprayVel[i * 3 + 1] = up; sprayVel[i * 3 + 2] = Math.sin(a) * (0.5 + Math.random() * 0.5);
    sprayLife[i] = Math.random() * 1.6;
  };
  for (let i = 0; i < N; i++) { resetDrop(i); sprayLife[i] = Math.random() * 1.6; }
  group.add(f);
  // the pack's fountain replaces the placeholder shell at the same centre; its water nodes take the animated cyan material
  // cascade streams: a scrolling highlight texture gives the static stream meshes a downward flow
  const cascadeTex = track((() => {
    const c = document.createElement('canvas'); c.width = 16; c.height = 128; const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, 'rgba(255,255,255,0.15)'); g.addColorStop(0.3, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,0.2)'); g.addColorStop(0.8, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0.15)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 16, 128);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 3); return t;
  })());
  const cascadeMat = track(new THREE.MeshStandardMaterial({ color: 0x8fe8ff, emissive: 0x2fb8d8, emissiveIntensity: 0.7, map: cascadeTex, alphaMap: cascadeTex, transparent: true, opacity: 0.85, roughness: 0.2, metalness: 0.1, depthWrite: false }));
  // ripples on the lower basin: a few expanding rings cycling at random spots
  const rippleGroup = new THREE.Group(); rippleGroup.visible = false; f.add(rippleGroup);
  const rippleMat = track(new THREE.MeshBasicMaterial({ color: 0xbff6ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
  const ripples: Array<{ m: THREE.Mesh; t: number; life: number }> = [];
  for (let i = 0; i < 7; i++) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 32), rippleMat.clone()); track(m.material as THREE.Material);
    m.rotation.x = -Math.PI / 2; rippleGroup.add(m); ripples.push({ m, t: Math.random() * 2.2, life: 2.2 });
  }
  const placeRipple = (r: { m: THREE.Mesh }) => { const a = Math.random() * Math.PI * 2, d = 0.25 + Math.random() * 0.8; r.m.position.set(Math.cos(a) * d, 0.455, Math.sin(a) * d); };
  ripples.forEach(placeRipple);
  let fountainHasPlume = true;
  void loadGlb(MODEL_URLS.plazaFountain).then(s => s ?? loadGlb(MODEL_URLS.fountain)).then(src => {
    if (!src || disposed) return;
    const m = cloneGlb(src); glbs.push(m);
    const isPlaza = !!(m.getObjectByName('Lower_basin') ?? m.getObjectByName('Lower basin')); // GLTFLoader turns spaces into underscores
    for (const w of [...meshesWithMaterial(m, 'CyanWater'), ...meshesWithMaterial(m, 'Fountain water')]) w.material = waterMat;
    for (const st of meshesWithMaterial(m, 'GraphiteStone')) (st.material as THREE.MeshStandardMaterial).color.multiplyScalar(2.2);
    for (const c of meshesWithMaterial(m, 'Rim cascades')) c.material = cascadeMat;
    f.remove(fountainPlaceholder); disposeObject(fountainPlaceholder);
    f.add(m);
    if (isPlaza) { fountainHasPlume = false; spray.visible = false; rippleGroup.visible = true; } else sprayTop = 1.8;
  });

  // ── buildings ──
  const wallMats = { home: track(MAT.wallHome()), cafe: track(MAT.wallCafe()), workshop: track(MAT.wallWorkshop()) };
  const roofMat = track(MAT.teal()), roofDark = track(MAT.tealDark()), wood = track(MAT.wood()), woodWarm = track(MAT.woodWarm());
  const litMat = track(MAT.windowLit()), darkMat = track(MAT.windowDark());
  const workshopWindowMat = track(MAT.windowDark());
  let workshopLight: THREE.PointLight | null = null;
  let workshopDoorLight: THREE.PointLight | null = null;
  let spillDecal: THREE.Mesh | null = null;
  let spillSpot: THREE.SpotLight | null = null;
  const doors = new Map<Building3D, THREE.Vector3>();
  /** Pack window materials (one per instance) that ramp to amber on the unlock. */
  const workshopWindowMats: THREE.MeshStandardMaterial[] = [];

  for (const b of buildings3d()) {
    const g = new THREE.Group(); g.position.set(b.cx, 0, b.cz);
    const dir = b.faces === 'south' ? 1 : -1; // door side on z
    if (b.faces === 'north') g.rotation.y = Math.PI;
    const h = b.kind === 'workshop' ? 2.4 : 2.7;
    // procedural shell; the workshop's is swapped for the pack GLB once it loads (lights stay)
    const shell = new THREE.Group(); g.add(shell);
    const gAdd = g.add.bind(g); g.add = (...objs: THREE.Object3D[]) => { shell.add(...objs); return g; };
    g.add(box(2.9, h, 2.9, wallMats[b.kind], 0, h / 2, 0));
    g.add(box(3.05, 0.12, 3.05, track(MAT.stoneDark()), 0, 0.06, 0)); // plinth
    // roof: hip (home), gable-ish teal (café), low shed roof (workshop)
    if (b.kind === 'workshop') {
      const roof = box(3.3, 0.14, 3.3, roofMat, 0, h + 0.07, 0); roof.rotation.x = 0.12; g.add(roof);
      g.add(box(3.3, 0.06, 0.12, brass, 0, h + 0.2, 1.62));
      g.add(cyl(0.18, 0.18, 0.7, track(MAT.stoneDark()), 0.9, h + 0.3, -0.8, 12)); // vent stack
    } else {
      const roof = mesh(new THREE.ConeGeometry(2.45, 1.25, 4), b.kind === 'cafe' ? roofDark : roofMat, 0, h + 0.62, 0); roof.rotation.y = Math.PI / 4; g.add(roof);
      g.add(box(3.25, 0.08, 3.25, brass, 0, h + 0.02, 0)); // eave trim
      g.add(box(0.36, 0.7, 0.36, track(MAT.stoneDark()), 0.8, h + 0.75, -0.6)); // chimney
    }
    // door
    const doorY = 0.72, doorZ = 1.46 * dir;
    g.add(box(0.8, 1.44, 0.08, b.kind === 'cafe' ? woodWarm : wood, 0, doorY, doorZ));
    g.add(box(0.05, 0.14, 0.04, brass, 0.26, doorY, doorZ + 0.05 * dir));
    g.add(box(0.95, 0.08, 0.26, brass, 0, 1.5, doorZ + 0.06 * dir)); // brass lintel
    // windows
    const winMat = b.kind === 'workshop' ? workshopWindowMat : b.kind === 'home' && !b.isPlayersHome ? darkMat : litMat;
    for (const wx of [-0.95, 0.95]) {
      g.add(box(0.6, 0.7, 0.04, winMat, wx, 1.35, doorZ));
      g.add(box(0.7, 0.05, 0.1, brass, wx, 1.72, doorZ));
    }
    if (b.kind === 'workshop') {
      // wide ribbed shutter beside the door + a high strip window
      g.add(box(1.1, 1.3, 0.06, track(MAT.stoneDark()), -0.85, 0.65, doorZ));
      for (let i = 0; i < 6; i++) g.add(box(1.0, 0.04, 0.03, brass, -0.85, 0.12 + i * 0.2, doorZ + 0.03 * dir));
      g.add(box(2.2, 0.3, 0.04, workshopWindowMat, 0, 2.05, doorZ));
      g.add = gAdd;
      workshopLight = new THREE.PointLight(0xffa94d, 0, 9, 2); workshopLight.position.set(0, 1.4, doorZ + 0.3 * dir); g.add(workshopLight);
      // window light on the stone: a soft amber pool at the threshold + a spot from the facade, both ramp with the unlock
      spillDecal = new THREE.Mesh(new THREE.CircleGeometry(2.6, 40), track(new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, map: softDotTexture() })));
      spillDecal.rotation.x = -Math.PI / 2; spillDecal.position.set(0, 0.045, doorZ + 1.9 * dir); g.add(spillDecal);
      spillSpot = new THREE.SpotLight(0xffb86b, 0, 9, 0.95, 0.7, 1.6); spillSpot.position.set(0, 2.3, doorZ + 0.2 * dir);
      spillSpot.target.position.set(0, 0, doorZ + 2.6 * dir); g.add(spillSpot, spillSpot.target);
      workshopDoorLight = new THREE.PointLight(0xffb86b, 0, 6, 2); workshopDoorLight.position.set(0, 0.6, doorZ + 1.2 * dir); g.add(workshopDoorLight);
      // pack workshop: front faces +Z in the file = this group's door side; scaled to sit on the 3x3 footprint
      void loadGlb(MODEL_URLS.workshopDetail).then(s => s ?? loadGlb(MODEL_URLS.workshop)).then(src => {
        if (!src || disposed) return;
        const m = cloneGlb(src); glbs.push(m);
        m.scale.setScalar(0.72);
        // the detail file's "Standing roof seams" strip extrudes ~4 m past the facade; keep the roof, drop the stray strip
        const stray = m.getObjectByName('Standing roof seams'); if (stray) { const bb = new THREE.Box3().setFromObject(stray); if (bb.max.z > 2.5) stray.parent?.remove(stray); }
        for (const w of meshesWithMaterial(m, 'WorkshopWindow')) workshopWindowMats.push(w.material as THREE.MeshStandardMaterial);
        for (const st of meshesWithMaterial(m, 'GraphiteStone')) (st.material as THREE.MeshStandardMaterial).color.multiplyScalar(2.0);
        g.remove(shell); disposeObject(shell);
        g.add(m);
        workshopOn = -1; // force the window ramp to re-apply to the new materials
      });
    }
    if (b.kind === 'cafe') {
      // striped awning + warm light
      const awning = box(2.6, 0.06, 0.9, roofMat, 0, 1.95, doorZ + 0.45 * dir); awning.rotation.x = -0.25 * dir; g.add(awning);
      for (let i = -2; i <= 2; i++) g.add(box(0.3, 0.07, 0.9, brass, i * 0.5, 1.95, doorZ + 0.45 * dir)).rotation.x = -0.25 * dir;
      const pl = new THREE.PointLight(0xffb06b, 14, 7, 2); pl.position.set(0, 1.6, doorZ + 0.6 * dir); g.add(pl);
    }
    if (b.isPlayersHome) {
      const pl = new THREE.PointLight(0xffc48a, 10, 6, 2); pl.position.set(0, 1.5, doorZ + 0.5 * dir); g.add(pl);
      g.add(box(0.5, 0.22, 0.04, brass, 0, 2.1, doorZ)); // name plate
    }
    group.add(g);
    doors.set(b, new THREE.Vector3(b.cx, 0, b.cz + 2.1 * dir));
  }

  // ── props: lamps, benches, planters, signpost, bollards, railings, gold trees ──
  const lampGlass = track(MAT.lampGlass());
  const lampLights: THREE.PointLight[] = [];
  const lampPoolMat = track(new THREE.MeshBasicMaterial({ color: 0xffb060, map: softDotTexture(), transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }));
  const lampShells: Array<{ g: THREE.Group; shell: THREE.Group; light: THREE.PointLight }> = [];
  const benchShells: Array<{ g: THREE.Group; shell: THREE.Group }> = [];
  const leafGold = track(MAT.leafGold()), leafGoldDark = track(MAT.leafGoldDark()), leafTeal = track(MAT.leafTeal()), leafTealDark = track(MAT.leafTealDark()), trunk = track(MAT.trunk());
  const goldTree = (x: number, z: number, s = 1) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s);
    g.add(cyl(0.07, 0.1, 1.0, trunk, 0, 0.5, 0, 8));
    g.add(mesh(new THREE.SphereGeometry(0.55, 12, 10), leafGold, 0, 1.3, 0), mesh(new THREE.SphereGeometry(0.42, 12, 10), leafGoldDark, 0.3, 1.0, 0.2), mesh(new THREE.SphereGeometry(0.4, 12, 10), leafGold, -0.3, 1.05, -0.15));
    return g;
  };
  for (const p of props3d()) {
    switch (p.sprite) {
      case 'lamp': {
        const g = new THREE.Group(); g.position.set(p.x, 0, p.z);
        const shell = new THREE.Group(); g.add(shell);
        shell.add(cyl(0.05, 0.08, 1.9, track(MAT.stoneDark()), 0, 0.95, 0, 10), cyl(0.14, 0.18, 0.08, brass, 0, 0.04, 0, 12));
        shell.add(box(0.26, 0.3, 0.26, lampGlass, 0, 2.05, 0), box(0.34, 0.06, 0.34, brass, 0, 2.23, 0), mesh(new THREE.ConeGeometry(0.1, 0.12, 8), brass, 0, 2.32, 0));
        const light = new THREE.PointLight(0xffb347, 16, 9, 2); light.position.set(0, 2.0, 0); g.add(light); lampLights.push(light);
        // soft amber pool on the pavement under every lantern
        const pool = new THREE.Mesh(new THREE.CircleGeometry(1.5, 32), lampPoolMat); pool.rotation.x = -Math.PI / 2; pool.position.y = 0.05; g.add(pool);
        lampShells.push({ g, shell, light });
        group.add(g); break;
      }
      case 'bench': {
        const g = new THREE.Group(); g.position.set(p.x, 0, p.z);
        g.rotation.y = Math.atan2(FOUNTAIN.x - p.x, FOUNTAIN.z - p.z); // seat faces the fountain (+z), backrest away
        const shell = new THREE.Group(); g.add(shell);
        shell.add(box(1.5, 0.08, 0.5, woodWarm, 0, 0.45, 0), box(1.5, 0.45, 0.07, woodWarm, 0, 0.75, -0.24));
        for (const sx of [-0.62, 0.62]) shell.add(box(0.08, 0.45, 0.5, brass, sx, 0.22, 0), box(0.08, 0.5, 0.08, brass, sx, 0.75, -0.24));
        benchShells.push({ g, shell });
        group.add(g); break;
      }
      case 'planterGrass': case 'planterBlue': {
        const g = new THREE.Group(); g.position.set(p.x, 0, p.z);
        g.add(box(0.9, 0.5, 0.9, track(MAT.stone()), 0, 0.25, 0), box(0.98, 0.06, 0.98, brass, 0, 0.52, 0));
        g.add(mesh(new THREE.SphereGeometry(0.42, 10, 8), p.sprite === 'planterBlue' ? track(MAT.flowersBlue()) : track(MAT.moss()), 0, 0.7, 0));
        group.add(g); break;
      }
      case 'signpost': {
        const g = new THREE.Group(); g.position.set(p.x, 0, p.z);
        g.add(cyl(0.04, 0.05, 1.8, wood, 0, 0.9, 0, 8));
        [[1.3, 0.3], [1.05, -0.3], [0.8, 0.3]].forEach(([y, d]) => g.add(box(0.7, 0.16, 0.04, roofDark, d * 0.5, y, 0)));
        group.add(g); break;
      }
      case 'bollard': group.add(cyl(0.07, 0.09, 0.7, brass, p.x, 0.35, p.z, 10)); break;
      case 'railing': {
        const g = new THREE.Group(); g.position.set(p.x, 0, p.z);
        g.add(box(1.0, 0.04, 0.04, brass, 0, 0.7, 0), box(1.0, 0.04, 0.04, brass, 0, 0.4, 0));
        for (const sx of [-0.45, 0, 0.45]) g.add(cyl(0.03, 0.03, 0.75, brass, sx, 0.37, 0, 8));
        group.add(g); break;
      }
      case 'treeGold': group.add(goldTree(p.x, p.z, 1.15)); break;
      case 'gratitudeTree': {
        // an upright 2D cutout (alpha-tested), fixed to face the plaza (south, +z), anchored at the bottom-centre of
        // the roots; a separate soft ground shadow and a faint ring marking the interaction zone at the trunk
        const g = new THREE.Group(); g.position.set(p.x, 0, p.z); group.add(g);
        const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 40), track(new THREE.MeshBasicMaterial({ color: 0x000000, map: softDotTexture(), transparent: true, opacity: 0.42, depthWrite: false })));
        shadow.rotation.x = -Math.PI / 2; shadow.position.set(0, 0.025, 0.25); shadow.scale.set(2.6, 1.3, 1); g.add(shadow);
        const zone = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.32, 48), track(new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })));
        zone.rotation.x = -Math.PI / 2; zone.position.y = 0.035; g.add(zone);
        const TREE_H = 4.6; // metres; width follows the image's aspect ratio
        new THREE.TextureLoader().load(SPRITE_FILES.gratitudeTree, (tex) => {
          if (disposed) { tex.dispose(); return; }
          tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; track(tex);
          const img = tex.image as { width: number; height: number };
          const w = TREE_H * (img.width / img.height);
          const mat = track(new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9, metalness: 0 }));
          const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, TREE_H), mat); plane.position.y = TREE_H / 2; g.add(plane);
        }, undefined, () => { /* no file yet: nothing is placed (the shadow and ring are harmless) */ shadow.visible = false; zone.visible = false; });
        break;
      }
      default: break;
    }
  }
  // plaza pack: lampposts (ground at 0, diffuser ≈ 2.67 authored; scaled 0.85) and benches (1.82 m authored; scaled 0.85, seat +z)
  void loadGlb(MODEL_URLS.plazaLamp).then(src => {
    if (!src || disposed) return;
    const tpl = flattenByMaterial(src); foliage.push(tpl);
    for (const mm of tpl.children) { const mat = (mm as THREE.Mesh).material as THREE.MeshStandardMaterial; if (mat.name === 'Lantern diffuser') { mat.emissive.set(0xffb060); mat.emissiveIntensity = 2.2; mat.color.set(0xffe0b0); } }
    for (const l of lampShells) { l.g.remove(l.shell); disposeObject(l.shell); l.g.add(instanceOf(tpl, 0, 0, 0.85, 0)); l.light.position.y = 2.67 * 0.85 - 0.15; }
  });
  void loadGlb(MODEL_URLS.plazaBench).then(src => {
    if (!src || disposed) return;
    const tpl = flattenByMaterial(src); foliage.push(tpl);
    for (const b of benchShells) { b.g.remove(b.shell); disposeObject(b.shell); b.g.add(instanceOf(tpl, 0, 0, 0.85, 0)); }
  });
  // map trees: teal hedge on the border, gold inside — procedural until the pack trees load
  const placeholderTrees = new THREE.Group(); group.add(placeholderTrees);
  const goldSpots: Array<{ x: number; z: number; s: number }> = [];
  for (const p of props3d()) if (p.sprite === 'treeGold') goldSpots.push({ x: p.x, z: p.z, s: 1.15 });
  for (const t of trees3d()) {
    if (t.kind === 'gold') { placeholderTrees.add(goldTree(t.x, t.z)); goldSpots.push({ x: t.x, z: t.z, s: 1 }); continue; }
    const g = new THREE.Group(); g.position.set(t.x, 0, t.z);
    g.add(cyl(0.08, 0.12, 0.9, trunk, 0, 0.45, 0, 8));
    g.add(mesh(new THREE.ConeGeometry(0.9, 1.6, 8), leafTeal, 0, 1.5, 0), mesh(new THREE.ConeGeometry(0.7, 1.3, 8), leafTealDark, 0, 2.2, 0), mesh(new THREE.ConeGeometry(0.45, 1.0, 8), leafTeal, 0, 2.8, 0));
    placeholderTrees.add(g);
  }
  // the decor gold trees were added above by the props loop; move them into the placeholder group too
  for (const child of [...group.children]) if (child !== placeholderTrees && (child as THREE.Group).children?.some(c => (c as THREE.Mesh).material === leafGold)) { group.remove(child); placeholderTrees.add(child); }
  const foliage: THREE.Object3D[] = [];
  void Promise.all([loadGlb(MODEL_URLS.treeGreen), loadGlb(MODEL_URLS.treeGold)]).then(([green, gold]) => {
    if (disposed || (!green && !gold)) return;
    const greenT = green ? flattenByMaterial(green) : null, goldT = gold ? flattenByMaterial(gold) : null;
    if (greenT) foliage.push(greenT); if (goldT) foliage.push(goldT);
    const packTrees = new THREE.Group();
    // border hedge: every other hedge spot, bigger, so the skyline stays closed with half the draw calls
    const hedge = trees3d().filter(t => t.kind === 'teal');
    hedge.forEach((t, i) => {
      if (i % 2 === 1 || !greenT) return;
      const s = 0.55 + hash01(t.x, t.z, 1) * 0.2;
      packTrees.add(instanceOf(greenT, t.x + (hash01(t.x, t.z, 2) - 0.5) * 0.6, t.z + (hash01(t.x, t.z, 3) - 0.5) * 0.6, s, hash01(t.x, t.z, 4) * Math.PI * 2));
    });
    for (const sp of goldSpots) {
      const tpl = goldT ?? greenT!; const s = (0.42 + hash01(sp.x, sp.z, 5) * 0.12) * sp.s;
      packTrees.add(instanceOf(tpl, sp.x, sp.z, s, hash01(sp.x, sp.z, 6) * Math.PI * 2));
    }
    group.remove(placeholderTrees); disposeObject(placeholderTrees);
    group.add(packTrees); foliage.push(packTrees);
  });
  // shrubs + ornamental grass: clusters on grass tiles that touch the route (path edges, plaza edge, beside the workshop); decorative, never on a walkable tile the player needs
  void Promise.all([loadGlb(MODEL_URLS.shrub), loadGlb(MODEL_URLS.grassTuft)]).then(([shrub, tuft]) => {
    if (disposed || (!shrub && !tuft)) return;
    const shrubT = shrub ? flattenByMaterial(shrub) : null, tuftT = tuft ? flattenByMaterial(tuft) : null;
    if (shrubT) foliage.push(shrubT); if (tuftT) foliage.push(tuftT);
    const clusters = new THREE.Group();
    const taken = new Set<string>([...props3d().map(p => `${Math.floor(p.x)},${Math.floor(p.z)}`), '24,5', '23,5', '24,6', '15,12']);
    const isPath = (x: number, y: number) => BASE_MAP[y]?.[x] === '=' || BASE_MAP[y]?.[x] === 'P';
    for (let y = 1; y < MAP_H - 1; y++) for (let x = 1; x < MAP_W - 1; x++) {
      if (BASE_MAP[y][x] !== '.' || taken.has(`${x},${y}`)) continue;
      const nearPath = isPath(x - 1, y) || isPath(x + 1, y) || isPath(x, y - 1) || isPath(x, y + 1);
      const nearWorkshop = y === 5 && (x === 21 || x === 25 || x === 20);
      const nearPond = isPond(x - 1, y) || isPond(x + 1, y) || isPond(x, y - 1) || isPond(x, y + 1);
      if (!nearPath && !nearWorkshop && !nearPond) continue;
      const r = hash01(x, y, 7);
      if (nearPond) {
        // reeds on the bank: taller tufts leaning over the water
        if (r > 0.7 || !tuftT) continue;
        const px = isPond(x - 1, y) ? -0.34 : isPond(x + 1, y) ? 0.34 : (hash01(x, y, 8) - 0.5) * 0.3;
        const pz = isPond(x, y - 1) ? -0.34 : isPond(x, y + 1) ? 0.34 : (hash01(x, y, 9) - 0.5) * 0.3;
        clusters.add(instanceOf(tuftT, x + 0.5 + px, y + 0.5 + pz, 1.0 + hash01(x, y, 14) * 0.5, hash01(x, y, 11) * Math.PI * 2));
        continue;
      }
      if (!nearWorkshop && r > 0.42) continue; // sparse, not a hedge
      const tpl = (nearWorkshop || r < 0.16) ? shrubT : tuftT; if (!tpl) continue;
      // hug the tile edge that faces the route, keep the walkable tiles clear
      const ox = isPath(x - 1, y) ? -0.3 : isPath(x + 1, y) ? 0.3 : (hash01(x, y, 8) - 0.5) * 0.4;
      const oz = isPath(x, y - 1) ? -0.3 : isPath(x, y + 1) ? 0.3 : (hash01(x, y, 9) - 0.5) * 0.4;
      clusters.add(instanceOf(tpl, x + 0.5 + ox, y + 0.5 + oz, 0.75 + hash01(x, y, 10) * 0.5, hash01(x, y, 11) * Math.PI * 2));
      if (isWalkableTile(x, y) && tpl === tuftT && hash01(x, y, 12) > 0.5) clusters.add(instanceOf(tpl, x + 0.5 - ox * 0.5, y + 0.5 - oz * 0.5, 0.6, hash01(x, y, 13) * Math.PI * 2));
    }
    group.add(clusters); foliage.push(clusters);
  });

  // fine grass tufts (grass pack): a narrow band where turf meets paving, and around the planter bases. Sparse,
  // varied angle/scale/spacing, never on paving or a walkable tile; roughly half as many on phones.
  void loadGlb(MODEL_URLS.grassTuftFine).then(src => {
    if (!src || disposed) return;
    const tpl = flattenByMaterial(src); foliage.push(tpl);
    for (const mm of tpl.children) { const mat = (mm as THREE.Mesh).material as THREE.MeshStandardMaterial; mat.side = THREE.DoubleSide; }
    const phone = typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 600;
    const keep = phone ? 0.5 : 1;
    const tufts = new THREE.Group();
    const isPaving = (x: number, y: number) => BASE_MAP[y]?.[x] === '=' || BASE_MAP[y]?.[x] === 'P';
    const put = (x: number, z: number, salt: number) => tufts.add(instanceOf(tpl, x, z, 1.0 + hash01(x, z, salt) * 0.7, hash01(x, z, salt + 1) * Math.PI * 2));
    for (let y = 1; y < MAP_H - 1; y++) for (let x = 1; x < MAP_W - 1; x++) {
      if (BASE_MAP[y][x] !== '.') continue;
      const edges: Array<[number, number]> = [];
      if (isPaving(x - 1, y)) edges.push([-1, 0]); if (isPaving(x + 1, y)) edges.push([1, 0]);
      if (isPaving(x, y - 1)) edges.push([0, -1]); if (isPaving(x, y + 1)) edges.push([0, 1]);
      for (const [ex, ez] of edges) {
        // two slots per tile edge, each kept with ~45 % chance (about half that on a phone)
        for (let k = 0; k < 2; k++) {
          if (hash01(x * 2 + k, y * 2 + ex + ez * 3, 31) > 0.45 * keep) continue;
          const along = (k === 0 ? 0.25 : 0.75) + (hash01(x, y, 32 + k) - 0.5) * 0.3;
          const inset = 0.12 + hash01(x, y, 34 + k) * 0.2;
          const px = x + (ex === 0 ? along : ex > 0 ? 1 - inset : inset), pz = y + (ez === 0 ? along : ez > 0 ? 1 - inset : inset);
          put(px, pz, 40 + k);
        }
      }
    }
    for (const p of props3d()) {
      if (p.sprite !== 'planterGrass' && p.sprite !== 'planterBlue') continue;
      const n = phone ? 3 : 5;
      for (let i = 0; i < n; i++) {
        const a = hash01(p.x, p.z, 50 + i) * Math.PI * 2, d = 0.58 + hash01(p.x, p.z, 60 + i) * 0.14;
        const px = p.x + Math.cos(a) * d, pz = p.z + Math.sin(a) * d;
        if (isPaving(Math.floor(px), Math.floor(pz))) continue;
        put(px, pz, 70 + i);
      }
    }
    group.add(tufts); foliage.push(tufts);
  });

  scene.add(group);

  let workshopOn = 0, workshopTarget = 0;
  return {
    group,
    setWorkshopActive(on) { workshopTarget = on ? 1 : 0; },
    doorOf(b) { return (doors.get(b) ?? new THREE.Vector3(b.cx, 0, b.cz + 2)).clone(); },
    update(t, dt, real = dt) {
      waterTex.offset.set(t * 0.015, t * 0.02);
      cascadeTex.offset.y = -t * 0.9;
      if (rippleGroup.visible) for (const r of ripples) {
        r.t += dt; if (r.t > r.life) { r.t = 0; placeRipple(r); }
        const k = r.t / r.life; const sc = 0.08 + k * 0.5; r.m.scale.set(sc, sc, sc); (r.m.material as THREE.MeshBasicMaterial).opacity = 0.32 * (1 - k) * Math.min(1, k * 6);
      }
      for (let i = 0; i < N; i++) {
        sprayLife[i] += dt;
        if (sprayLife[i] > 1.6) { resetDrop(i); continue; }
        sprayVel[i * 3 + 1] -= 6.5 * dt;
        sprayPos[i * 3] += sprayVel[i * 3] * dt; sprayPos[i * 3 + 1] += sprayVel[i * 3 + 1] * dt; sprayPos[i * 3 + 2] += sprayVel[i * 3 + 2] * dt;
        if (sprayPos[i * 3 + 1] < 0.55) resetDrop(i);
      }
      sprayGeo.attributes.position.needsUpdate = true;
      lampLights.forEach((l, i) => { l.intensity = 16 + Math.sin(t * 7 + i * 1.7) * 0.8; });
      void fountainHasPlume;
      if (workshopOn !== workshopTarget) {
        if (workshopOn < 0) workshopOn = 0;
        workshopOn += Math.sign(workshopTarget - workshopOn) * Math.min(Math.abs(workshopTarget - workshopOn), Math.max(Math.min(real, 3), 0.0001) * 0.8);
        workshopWindowMat.color.lerpColors(new THREE.Color(0x1a2130), new THREE.Color(0xffd9a0), workshopOn);
        workshopWindowMat.emissive.lerpColors(new THREE.Color(0x0a0f1a), new THREE.Color(0xffa94d), workshopOn);
        workshopWindowMat.emissiveIntensity = 0.3 + 1.7 * workshopOn;
        for (const wm of workshopWindowMats) {
          wm.color.lerpColors(new THREE.Color(0x0a1417), new THREE.Color(0xffd9a0), workshopOn);
          wm.emissive.lerpColors(new THREE.Color(0x000000), new THREE.Color(0xffa94d), workshopOn);
          wm.emissiveIntensity = 2.0 * workshopOn;
        }
        if (workshopLight) workshopLight.intensity = 22 * workshopOn;
        if (spillSpot) spillSpot.intensity = 60 * workshopOn;
        if (spillDecal) (spillDecal.material as THREE.MeshBasicMaterial).opacity = 0.42 * workshopOn;
        if (workshopDoorLight) workshopDoorLight.intensity = 12 * workshopOn;
      }
    },
    debug() { return { workshopOn, workshopTarget, packWindowMats: workshopWindowMats.length, light: workshopLight?.intensity ?? null, door: workshopDoorLight?.intensity ?? null, glbs: glbs.length, disposed }; },
    dispose() {
      disposed = true;
      scene.remove(group);
      glbs.forEach(disposeObject); foliage.forEach(disposeObject);
      group.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
      disposables.forEach(d => d.dispose());
    },
  };
}
