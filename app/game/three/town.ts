/**
 * Edg3 Game — the 3D plaza. Geometry + materials for the town around the fountain, built from
 * lib/game/layout3d (same tile map as the 2D town). Materials follow the art pack brief: damp
 * graphite paving, painted teal metal roofs, brushed brass, warm window light, cyan water.
 * The pack's terrain textures are used as ground maps; its sprites stay 2D (icons / references).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TERRAIN_FILES, SPRITE_FILES } from '@/lib/game/art';
import { MAP_W, MAP_H, isWalkableTile } from '@/lib/game/town';
import { buildings3d, props3d, trees3d, tilesOf, PLAZA, type Building3D, type TownDef } from '@/lib/game/layout3d';
import { loadGlb, cloneGlb, meshesWithMaterial, disposeObject, MODEL_URLS, PAVING_MAPS, GRASS_MAPS, softDotTexture, flattenByMaterial, instanceOf, hash01 } from './assets';

export interface TownHandles {
  group: THREE.Group;
  /** Workshop windows + door light; ramps between dark and lit. */
  setWorkshopActive(on: boolean): void;
  /** The garden bed's growth frame (0 = not planted: turned soil only; 1…10 = garden-day-NN). */
  setGardenStage(stage: number): void;
  /** Whether the bed is shown at all (the milestone is open). */
  setGardenVisible(on: boolean): void;
  /** Gratitude Tree: how many brass leaves glow in the crown (one per call where the player said what they're thankful for). */
  setGratitudeLeaves(n: number): void;
  /** The mailbox by the front door (Milestones → a friend at your door): shown once the milestone is open; the flag stands up while a letter waits. */
  setMailbox(visible: boolean, flagUp: boolean): void;
  /** Per-frame animation (water, spray, lamp flicker). `real` = unclamped seconds since the last frame, for the unlock ramp. */
  update(t: number, dt: number, real?: number, cameraPos?: THREE.Vector3): void;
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

export function buildTown(scene: THREE.Scene, def: TownDef = PLAZA): TownHandles {
  const FOUNTAIN = def.fountain ?? { x: def.lookAt.x, z: def.lookAt.z, radius: 1.28 };
  const group = new THREE.Group(); group.name = 'town';
  const disposables: Array<{ dispose(): void }> = [];
  const track = <T extends { dispose(): void }>(d: T): T => { disposables.push(d); return d; };

  // ── ground ──
  // turf: the grass replacement pack at one metre per repeat (the plane is MAP_W+8 × MAP_H+8 metres), mild normal,
  // metallic 0, mipmapped. A broad, soft world-space brightness variation (2-3 m blobs) hides the repeat at
  // walking distance. Near-white tint: the blue-hour lights supply the cool cast, lamps bring it back to olive.
  const GRASS_W = MAP_W + 260, GRASS_H = MAP_H + 260;   // the land runs on past the fog (fogFar ≤ ~60 m), so its edge is never seen: it fades into the horizon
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
  void pathTex;
  const limestoneMat = track(new THREE.MeshStandardMaterial({ color: 0xd9ccb0, roughness: 0.95 }));   // curb + planters (the kit's textured limestone is defined with the buildings)
  // Derrick's coastal ground atlas (public/game/art/ground, mirror-tiled 1024²): cobble on the paths, flagstone on the plaza,
  // gravel edging where a path meets the lawn, earth patches on the grass
  const groundTex = (f: string, rep = 1) => { const t = track(loadTexture(`/game/art/ground/${f}.jpg`, rep)); t.anisotropy = 8; return t; };
  const cobbleMat = track(new THREE.MeshStandardMaterial({ map: groundTex('cobble'), roughness: 0.95, metalness: 0, color: 0xcfd3d8 }));
  const flagMat = track(new THREE.MeshStandardMaterial({ map: groundTex('flagstone'), roughness: 0.9, metalness: 0, color: 0xd8d4c8 }));
  const gravelMat = track(new THREE.MeshStandardMaterial({ map: groundTex('gravel'), roughness: 1, metalness: 0, color: 0xd6cfc2 }));
  const path = tileLayer(tilesOf('='), 0.02, cobbleMat); if (path) group.add(path);
  // roads out of town (Derrick, 2026-12-02: "this road should go to the edge of the screen, just to show that it
  // could lead somewhere"). Every path tile that meets the border hedge continues outward across the lawn to its edge
  // (the lawn runs 15 m past the map). Scenery only: the border still blocks walking. Hedge and outer trees leave a gap.
  const ROAD_OUT = 120; // well past the fog, so each road fades into the horizon instead of stopping
  const exits: Array<{ x: number; y: number; dx: number; dy: number }> = [];
  for (const t of tilesOf('=', def)) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    if (def.rows[t.y + dy]?.[t.x + dx] === '#') exits.push({ x: t.x, y: t.y, dx, dy });
  }
  const roadRects: Array<{ x0: number; x1: number; z0: number; z1: number }> = [];
  for (const e of exits) {
    // from the far side of the path tile (through the border tile) out to the lawn's edge
    const r = e.dx > 0 ? { x0: e.x + 1, x1: e.x + 1 + ROAD_OUT, z0: e.y, z1: e.y + 1 }
      : e.dx < 0 ? { x0: e.x - ROAD_OUT, x1: e.x, z0: e.y, z1: e.y + 1 }
      : e.dy > 0 ? { x0: e.x, x1: e.x + 1, z0: e.y + 1, z1: e.y + 1 + ROAD_OUT }
      : { x0: e.x, x1: e.x + 1, z0: e.y - ROAD_OUT, z1: e.y };
    roadRects.push(r);
    const w = r.x1 - r.x0, d = r.z1 - r.z0;
    const geo = new THREE.PlaneGeometry(w, d);
    const uv = geo.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * d); // one texture repeat per metre, like the tiles
    const m = new THREE.Mesh(geo, cobbleMat); m.rotation.x = -Math.PI / 2; m.position.set(r.x0 + w / 2, 0.02, r.z0 + d / 2); m.receiveShadow = true; group.add(m);
  }
  { // gravel edging along each road's outer sides (not between the two lanes of a two-tile road)
    const isRoadAt = (x: number, z: number) => roadRects.some(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
    for (const r of roadRects) {
      const w = r.x1 - r.x0, d = r.z1 - r.z0, horiz = w > d;
      const sides = horiz ? [[r.z0 - 0.11, r.z0 - 0.5], [r.z1 + 0.11, r.z1 + 0.5]] : [[r.x0 - 0.11, r.x0 - 0.5], [r.x1 + 0.11, r.x1 + 0.5]];
      for (const [pos, probe] of sides) {
        if (horiz ? isRoadAt(r.x0 + w / 2, probe) : isRoadAt(probe, r.z0 + d / 2)) continue;
        const e = new THREE.Mesh(new THREE.PlaneGeometry(horiz ? w : 0.22, horiz ? 0.22 : d), gravelMat);
        e.rotation.x = -Math.PI / 2; e.position.set(horiz ? r.x0 + w / 2 : pos, 0.012, horiz ? pos : r.z0 + d / 2); group.add(e);
      }
    }
  }
  { // something hazy far down each road: a small hamlet the fog half-hides, so the road clearly leads somewhere
    const hazeMat = track(new THREE.MeshStandardMaterial({ color: 0x8a96a8, roughness: 1, metalness: 0 }));
    const hazeRoof = track(new THREE.MeshStandardMaterial({ color: 0x5d6f80, roughness: 1, metalness: 0 }));
    const hazeTree = track(new THREE.MeshStandardMaterial({ color: 0x6f8478, roughness: 1, metalness: 0 }));
    const dirs = new Map<string, { dx: number; dy: number; x: number; y: number; n: number }>();
    for (const e of exits) { const k = `${e.dx},${e.dy}`; const d = dirs.get(k) ?? { dx: e.dx, dy: e.dy, x: 0, y: 0, n: 0 }; d.x += e.x + 0.5; d.y += e.y + 0.5; d.n++; dirs.set(k, d); }
    let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (const d of dirs.values()) {
      const cx = d.x / d.n, cz = d.y / d.n; // middle of the road
      const out = d.dx !== 0 ? (d.dx > 0 ? MAP_W : 0) + d.dx * 38 : cx;
      const outZ = d.dy !== 0 ? (d.dy > 0 ? MAP_H : 0) + d.dy * 38 : cz;
      const hx = d.dx !== 0 ? out : cx, hz = d.dy !== 0 ? outZ : cz;
      const side = (sx: number, sz: number) => d.dx !== 0 ? [hx + sx, hz + sz] : [hx + sz, hz + sx]; // along / across the road
      for (let i = 0; i < 7; i++) {
        const across = (i % 2 ? 1 : -1) * (2.2 + rnd() * 5), along = (rnd() - 0.5) * 8;
        const [x, z] = side(along, across);
        const w = 1.8 + rnd() * 1.6, h = 1.6 + rnd() * 1.4, dpt = 1.6 + rnd() * 1.2;
        const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, dpt), hazeMat); body.position.set(x, h / 2, z); group.add(body);
        const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, dpt) * 0.78, 1.2 + rnd() * 0.6, 4), hazeRoof); roof.rotation.y = Math.PI / 4; roof.position.set(x, h + 0.55, z); group.add(roof);
      }
      for (let i = 0; i < 9; i++) {
        const across = (i % 2 ? 1 : -1) * (6 + rnd() * 9), along = (rnd() - 0.5) * 16;
        const [x, z] = side(along, across); const th = 2.5 + rnd() * 2.5;
        const t = new THREE.Mesh(new THREE.ConeGeometry(0.9 + rnd() * 0.6, th, 7), hazeTree); t.position.set(x, th / 2, z); group.add(t);
      }
    }
  }
  /** keep trees off the roads out of town (with a little verge) */
  const onRoadOut = (x: number, z: number, verge = 1.4) => roadRects.some(r => x > r.x0 - verge && x < r.x1 + verge && z > r.z0 - verge && z < r.z1 + verge);
  { // gravel edging: a 22 cm strip on every path edge that touches grass
    const isGrass = (x: number, y: number) => def.rows[y]?.[x] === '.';
    for (const t of tilesOf('=', def)) {
      const x0 = t.x, z0 = t.y;
      if (isGrass(x0, z0 - 1)) { const e = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.22), gravelMat); e.rotation.x = -Math.PI / 2; e.position.set(x0 + 0.5, 0.012, z0 - 0.11); group.add(e); }
      if (isGrass(x0, z0 + 1)) { const e = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.22), gravelMat); e.rotation.x = -Math.PI / 2; e.position.set(x0 + 0.5, 0.012, z0 + 1.11); group.add(e); }
      if (isGrass(x0 - 1, z0)) { const e = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 1), gravelMat); e.rotation.x = -Math.PI / 2; e.position.set(x0 - 0.11, 0.012, z0 + 0.5); group.add(e); }
      if (isGrass(x0 + 1, z0)) { const e = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 1), gravelMat); e.rotation.x = -Math.PI / 2; e.position.set(x0 + 1.11, 0.012, z0 + 0.5); group.add(e); }
    }
  }
  // plaza: the realism pack's graphite paving (base sRGB, normal + roughness linear), one texture per tile = consistent world scale
  const pavingBase = track(loadTexture(PAVING_MAPS.base, 1));
  const pavingNormal = track(loadTexture(PAVING_MAPS.normal, 1)); pavingNormal.colorSpace = THREE.NoColorSpace;
  const pavingRough = track(loadTexture(PAVING_MAPS.roughness, 1)); pavingRough.colorSpace = THREE.NoColorSpace;
  const pavingMat = track(new THREE.MeshStandardMaterial({ map: pavingBase, normalMap: pavingNormal, normalScale: new THREE.Vector2(0.45, 0.45), roughnessMap: pavingRough, roughness: 1, metalness: 0.08, color: 0xd8dde6 }));
  void plazaTex;
  const plaza = tileLayer([...tilesOf('P'), ...tilesOf('F')], 0.03, cobbleMat); if (plaza) group.add(plaza);   // cobble across the plaza so it reads as one surface with the paths
  // kerb along the plaza edge
  const plazaTiles = tilesOf('P');
  const minX = Math.min(...plazaTiles.map(t => t.x)), maxX = Math.max(...plazaTiles.map(t => t.x)) + 1;
  const minY = Math.min(...plazaTiles.map(t => t.y)), maxY = Math.max(...plazaTiles.map(t => t.y)) + 1;
  const kerbMat = limestoneMat;   // low limestone curb where the plaza meets grass
  group.add(box(maxX - minX, 0.06, 0.08, kerbMat, (minX + maxX) / 2, 0.03, minY), box(maxX - minX, 0.06, 0.08, kerbMat, (minX + maxX) / 2, 0.03, maxY));
  group.add(box(0.08, 0.06, maxY - minY, kerbMat, minX, 0.03, (minY + maxY) / 2), box(0.08, 0.06, maxY - minY, kerbMat, maxX, 0.03, (minY + maxY) / 2));
  // pond
  const waterMat = track(MAT.water(waterTex));
  const fountainWaterMat = track(new THREE.MeshStandardMaterial({ map: waterTex, color: 0xaadfe3, emissive: 0x3a8a92, emissiveIntensity: 0.32, roughness: 0.28, metalness: 0.04, transparent: true, opacity: 0.72, depthWrite: false, envMapIntensity: 1.1 }));   // pale translucent aqua: the limestone basin floor shows through (Derrick's reference); the near-black dusk version read as black
  // pond ('~' tiles, bottom-right lawn): was a flat bright-cyan slab at lawn level ("a blue patch that glimmers").
  // Now dark, reflective water sunk 7 cm below the turf, a sloped earth bank all round, lily pads, reeds on the bank.
  const pondTiles = tilesOf('~', def);
  const isPond = (x: number, y: number) => def.rows[y]?.[x] === '~';
  if (def.water === 'pond') {
    // The pond is one rounded sheet of water sitting just above the turf (the lawn plane is at -0.01, so anything sunk
    // below it is hidden: the old sunken water + per-tile stone rims z-fought the grass and read as a grey slab from
    // overhead). Outline = the '~' tile union, smoothed (Chaikin x3); a sandy earth bank offset outward along the
    // curve's normals; a darker wet lip just inside it; lily pads on the water; reeds come with the foliage pass.
    const key = (x: number, z: number) => `${x},${z}`;
    const edges = new Map<string, [number, number]>();
    for (const t of pondTiles) {
      const x0 = t.x, x1 = t.x + 1, z0 = t.y, z1 = t.y + 1;
      if (!isPond(t.x, t.y - 1)) edges.set(key(x0, z0), [x1, z0]);
      if (!isPond(t.x + 1, t.y)) edges.set(key(x1, z0), [x1, z1]);
      if (!isPond(t.x, t.y + 1)) edges.set(key(x1, z1), [x0, z1]);
      if (!isPond(t.x - 1, t.y)) edges.set(key(x0, z1), [x0, z0]);
    }
    let loop: Array<[number, number]> = [];
    if (edges.size) {
      const first = edges.keys().next().value as string; let cur = first.split(',').map(Number) as [number, number];
      for (let i = 0; i < edges.size + 1; i++) { loop.push(cur); const nxt = edges.get(key(cur[0], cur[1])); if (!nxt) break; cur = nxt; if (key(cur[0], cur[1]) === first) break; }
    }
    for (let it = 0; it < 3; it++) {   // Chaikin corner cutting
      const out: Array<[number, number]> = [];
      for (let i = 0; i < loop.length; i++) { const a = loop[i], b = loop[(i + 1) % loop.length]; out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
      loop = out;
    }
    const area = loop.reduce((acc, a, i) => { const b = loop[(i + 1) % loop.length]; return acc + (a[0] * b[1] - b[0] * a[1]); }, 0);
    const sign = area > 0 ? 1 : -1;   // so the offset always points outward
    const offset = (d: number) => loop.map((pt, i) => {
      const p0 = loop[(i - 1 + loop.length) % loop.length], p1 = loop[(i + 1) % loop.length];
      const tx = p1[0] - p0[0], tz = p1[1] - p0[1], len = Math.hypot(tx, tz) || 1;
      return [pt[0] + sign * (tz / len) * d, pt[1] - sign * (tx / len) * d] as [number, number];
    });
    const shapeOf = (pts: Array<[number, number]>, hole?: Array<[number, number]>) => {
      const sh = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
      if (hole) sh.holes.push(new THREE.Path(hole.map(([x, z]) => new THREE.Vector2(x, -z))));
      const g = new THREE.ShapeGeometry(sh); g.rotateX(-Math.PI / 2);   // shape (x, -z) rotated -90° about x lands on the ground with its normal facing UP (the +90° version faced down and was culled)
      return g;
    };
    if (loop.length) {
      const bank = offset(0.42), lip = offset(0.12);
      const bankMat = track(new THREE.MeshStandardMaterial({ color: 0x8a7a5c, roughness: 1 }));          // sandy earth bank
      const lipMat = track(new THREE.MeshStandardMaterial({ color: 0x5a4c3a, roughness: 1 }));           // wet earth at the water's edge
      const bankMesh = new THREE.Mesh(shapeOf(bank, lip), bankMat); bankMesh.position.y = 0.012; group.add(bankMesh);
      const lipMesh = new THREE.Mesh(shapeOf(lip, loop), lipMat); lipMesh.position.y = 0.014; group.add(lipMesh);
      const pondMat = track(new THREE.MeshStandardMaterial({ map: waterTex, color: 0x8ec4d2, emissive: 0x2d6c7c, emissiveIntensity: 0.3, roughness: 0.28, metalness: 0.05, transparent: true, opacity: 0.95, envMapIntensity: 1.1 }));
      const waterMesh = new THREE.Mesh(shapeOf(loop), pondMat); waterMesh.position.y = 0.016; group.add(waterMesh);
    }
    const padMat = track(new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.8 }));
    pondTiles.forEach((t, i) => {
      if (hash01(t.x, t.y, 81) > 0.45) return;
      const r = 0.1 + hash01(t.x, t.y, 82) * 0.1;
      const pad = new THREE.Mesh(new THREE.CircleGeometry(r, 14, 0.4, Math.PI * 1.8), padMat);
      pad.rotation.x = -Math.PI / 2; pad.rotation.z = hash01(t.x, t.y, 83) * Math.PI * 2;
      pad.position.set(t.x + 0.25 + hash01(t.x, t.y, 84) * 0.5, 0.022, t.y + 0.25 + hash01(t.x, t.y, 85 + i) * 0.5);
      group.add(pad);
    });
  } else {
    const pondMat = track(new THREE.MeshStandardMaterial({ map: waterTex, color: 0x24506a, emissive: 0x06202c, emissiveIntensity: 0.35, roughness: 0.1, metalness: 0.5, transparent: true, opacity: 0.94, envMapIntensity: 1.6 }));
    const water = tileLayer(pondTiles, -0.07, pondMat); if (water) group.add(water);
  }

  // ── fountain ──
  const stone = track(MAT.stone()), brass = track(MAT.brass());
  const f = new THREE.Group(); f.position.set(FOUNTAIN.x, 0, FOUNTAIN.z);
  if (!def.fountain) f.visible = false;   // towns without a fountain keep the basin out of sight (benches face the water instead)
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
  const cascadeMat = track(new THREE.MeshStandardMaterial({ color: 0xdff4ff, emissive: 0x7fb8d0, emissiveIntensity: 0.25, map: cascadeTex, alphaMap: cascadeTex, transparent: true, opacity: 0.6, roughness: 0.2, metalness: 0.1, depthWrite: false }));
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
    for (const w of [...meshesWithMaterial(m, 'CyanWater'), ...meshesWithMaterial(m, 'Fountain water')]) w.material = fountainWaterMat;
    for (const st of meshesWithMaterial(m, 'GraphiteStone')) (st.material as THREE.MeshStandardMaterial).color.multiplyScalar(2.2);
    for (const st of meshesWithMaterial(m, 'Graphite masonry')) { const mat = st.material as THREE.MeshStandardMaterial; mat.map = limestoneTex; mat.color.set(0xe6dcc2); mat.roughness = 0.95; mat.metalness = 0; mat.needsUpdate = true; }   // limestone basins
    for (const st of meshesWithMaterial(m, 'Patinated bronze')) { const mat = st.material as THREE.MeshStandardMaterial; mat.color.set(0x7a6a3c); mat.roughness = 0.45; mat.metalness = 0.8; }   // weathered bronze stem
    for (const c of meshesWithMaterial(m, 'Rim cascades')) c.material = cascadeMat;
    f.remove(fountainPlaceholder); disposeObject(fountainPlaceholder);
    f.add(m);
    if (isPlaza) { fountainHasPlume = false; spray.visible = false; rippleGroup.visible = true; } else sprayTop = 1.8;
  });

  // ── buildings ──
  // House kit (home + café variants of one kit) in the plaza packs' language: graphite stone plinth with the paving
  // maps, plastered / brick walls from small procedural canvases, teal standing-seam roofs with brass ridge and
  // seams, brass-framed warm windows, a brass wall lantern by the door, a stone step and a paved apron.
  const wallCanvas = (base: [number, number, number], brick: boolean) => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256; const ctx = c.getContext('2d')!;
    ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`; ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) { const v = (hash01(i, 3, 91) - 0.5) * 22; ctx.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${Math.abs(v) / 255})`; ctx.fillRect(hash01(i, 5, 92) * 256, hash01(i, 7, 93) * 256, 3, 3); }
    if (brick) { ctx.strokeStyle = 'rgba(40,24,18,0.55)'; ctx.lineWidth = 2; for (let y = 0; y < 256; y += 16) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke(); for (let x = (y / 16) % 2 ? 0 : 24; x < 256; x += 48) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 16); ctx.stroke(); } } }
    else { ctx.strokeStyle = 'rgba(70,60,50,0.18)'; ctx.lineWidth = 1.5; for (let y = 40; y < 256; y += 72) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke(); } }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(1.6, 1.5); return t;
  };
  const plasterTex = track(wallCanvas([176, 160, 138], false)), brickTex = track(wallCanvas([128, 78, 62], true));
  void plasterTex; void brickTex;
  // limestone blocks (cottages, every foundation) and weathered dark timber boards (the shop), as on the architecture sheet
  const limestoneTex = track((() => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 512; const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#b9ae95'; ctx.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 8; row++) { let x = row % 2 ? -30 : 0; const y = row * 64; while (x < 512) { const w = 44 + hash01(x, row, 71) * 50; const sh = 0.86 + hash01(x, row, 72) * 0.28; ctx.fillStyle = `rgb(${Math.round(198 * sh)},${Math.round(188 * sh)},${Math.round(164 * sh)})`; ctx.fillRect(x + 3, y + 3, w - 6, 58); for (let k = 0; k < 40; k++) { const v = (hash01(x + k, row, 73) - 0.5) * 30; ctx.fillStyle = `rgba(${v > 0 ? 255 : 60},${v > 0 ? 245 : 40},${v > 0 ? 220 : 20},${Math.abs(v) / 255})`; ctx.fillRect(x + 3 + hash01(k, x, 74) * (w - 6), y + 3 + hash01(k, row, 75) * 58, 6, 4); } x += w; } }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(1.4, 1.4); return t;
  })());
  const boardTex = track((() => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 512; const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#4a4a46'; ctx.fillRect(0, 0, 512, 512);
    for (let x = 0; x < 512; x += 36) { const sh = 0.8 + hash01(x, 1, 81) * 0.4; ctx.fillStyle = `rgb(${Math.round(84 * sh)},${Math.round(82 * sh)},${Math.round(76 * sh)})`; ctx.fillRect(x + 2, 0, 32, 512); for (let y = 0; y < 512; y += 6) { ctx.fillStyle = `rgba(20,20,18,${0.05 + hash01(x, y, 82) * 0.15})`; ctx.fillRect(x + 2 + hash01(x, y, 83) * 28, y, 4, 5); } }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(1.6, 1.5); return t;
  })());
  const wallMats = {
    home: track(new THREE.MeshStandardMaterial({ map: limestoneTex, color: 0xe8ddc4, roughness: 0.95 })),
    cafe: track(new THREE.MeshStandardMaterial({ map: boardTex, color: 0xbdbdb6, roughness: 0.9 })),
    workshop: track(MAT.wallWorkshop()),
  };
  const seamRoof = track(new THREE.MeshStandardMaterial({ color: 0x5f8f86, roughness: 0.55, metalness: 0.45 })); // muted, weathered teal standing seam (architecture sheet)
  const seamRoofDark = track(new THREE.MeshStandardMaterial({ color: 0x4f7d76, roughness: 0.58, metalness: 0.45 }));
  limestoneMat.map = limestoneTex; limestoneMat.color.set(0xd8d0bf); limestoneMat.needsUpdate = true;
  // planters: plain dressed limestone (no block seams: at planter scale the blocks read as a plank floor lying over the shrub)
  const planterMat = track(new THREE.MeshStandardMaterial({ map: track((() => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256; const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#c6bca6'; ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5000; i++) { const v = (hash01(i, 11, 95) - 0.5) * 26; ctx.fillStyle = `rgba(${v > 0 ? 255 : 40},${v > 0 ? 250 : 30},${v > 0 ? 235 : 15},${Math.abs(v) / 255})`; ctx.fillRect(hash01(i, 13, 96) * 256, hash01(i, 17, 97) * 256, 3, 2); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
  })()), color: 0xd4cab4, roughness: 0.95 }));
  const flashingMat = track(new THREE.MeshStandardMaterial({ color: 0x3a3f42, roughness: 0.5, metalness: 0.6 }));
  const gutterMat = track(new THREE.MeshStandardMaterial({ color: 0x3f6b66, roughness: 0.5, metalness: 0.5 }));
  const brassTrim = track(MAT.brass());
  const stoneMat = track(MAT.stone());
  /** A hip or gable roof as sloped slabs with brass seams + ridge cap; w/d = footprint, rise = height, over = overhang. */
  const buildRoof = (g: THREE.Group, kind: 'hip' | 'gable', w: number, d: number, y0: number, rise: number, mat: THREE.Material) => {
    const over = 0.3, W = w + over * 2, D = d + over * 2;
    const slab = (len: number, span: number, rotX: number, rotY: number, cx: number, cz: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.09, span), mat); m.position.set(cx, y0 + rise / 2, cz); m.rotation.set(rotX, rotY, 0); g.add(m);
      for (let i = -Math.floor(len / 0.5) / 2; i <= Math.floor(len / 0.5) / 2; i++) { const seam = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, span * 0.98), brassTrim); seam.position.set(i * 0.5, 0.055, 0); m.add(seam); }
      return m;
    };
    const slopeZ = Math.hypot(rise, D / 2), angZ = Math.atan2(rise, D / 2);
    // rotation.x = +angZ drops the slab's outer (+z) edge; the -z slab mirrors it
    if (kind === 'gable') {
      slab(W, slopeZ, angZ, 0, 0, D / 4); slab(W, slopeZ, -angZ, 0, 0, -D / 4);
      for (const sz of [1, -1]) { // gable ends in the wall material
        const tri = new THREE.Shape(); tri.moveTo(-w / 2, 0); tri.lineTo(w / 2, 0); tri.lineTo(0, rise); tri.closePath();
        const end = new THREE.Mesh(new THREE.ShapeGeometry(tri), mat === seamRoofDark ? wallMats.cafe : wallMats.home); end.position.set(0, y0, sz * (d / 2 - 0.01)); if (sz < 0) end.rotation.y = Math.PI; g.add(end);
      }
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(W + 0.1, 0.08, 0.16), brassTrim); ridge.position.set(0, y0 + rise + 0.02, 0); g.add(ridge);
    } else {
      const slopeX = Math.hypot(rise, W / 2), angX = Math.atan2(rise, W / 2);
      slab(W, slopeZ, angZ, 0, 0, D / 4); slab(W, slopeZ, -angZ, 0, 0, -D / 4);
      for (const sx of [1, -1]) { // side slabs run along z and tilt about z so the outer (±x) edge drops
        const m = new THREE.Mesh(new THREE.BoxGeometry(slopeX, 0.09, D), mat); m.position.set(sx * W / 4, y0 + rise / 2, 0); m.rotation.z = -sx * angX; g.add(m);
        for (let i = -Math.floor(D / 0.5) / 2; i <= Math.floor(D / 0.5) / 2; i++) { const seam = new THREE.Mesh(new THREE.BoxGeometry(slopeX * 0.98, 0.03, 0.03), brassTrim); seam.position.set(0, 0.055, i * 0.5); m.add(seam); }
      }
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.12, 10), brassTrim); cap.position.set(0, y0 + rise - 0.02, 0); g.add(cap);
    }
  };
  const roofMat = track(MAT.teal()), roofDark = track(MAT.tealDark()), wood = track(MAT.wood()), woodWarm = track(MAT.woodWarm());
  const litMat = track(MAT.windowLit()), darkMat = track(MAT.windowDark());
  const workshopWindowMat = track(MAT.windowDark());
  let workshopLight: THREE.PointLight | null = null;
  let workshopDoorLight: THREE.PointLight | null = null;
  let spillDecal: THREE.Mesh | null = null;
  let spillSpot: THREE.SpotLight | null = null;
  const doors = new Map<Building3D, THREE.Vector3>();
  const flowerBoxes: Array<{ g: THREE.Group; x: number; y: number; z: number }> = [];
  /** Pack window materials (one per instance) that ramp to amber on the unlock. */
  const workshopWindowMats: THREE.MeshStandardMaterial[] = [];

  for (const b of buildings3d(def)) {
    const g = new THREE.Group(); g.position.set(b.cx, 0, b.cz);
    const dir = b.faces === 'south' ? 1 : -1; // door side on z
    if (b.faces === 'north') g.rotation.y = Math.PI;
    const h = b.kind === 'workshop' ? 2.4 : 2.7;
    // procedural shell; the workshop's is swapped for the pack GLB once it loads (lights stay)
    const shell = new THREE.Group(); g.add(shell);
    const gAdd = g.add.bind(g); g.add = (...objs: THREE.Object3D[]) => { shell.add(...objs); return g; };
    g.add(box(2.9, h, 2.9, wallMats[b.kind], 0, h / 2, 0));
    g.add(box(3.05, 0.12, 3.05, track(MAT.stoneDark()), 0, 0.06, 0)); // plinth
    if (b.kind !== 'workshop') g.add(box(2.96, 0.62, 2.96, limestoneMat, 0, 0.42, 0));   // limestone foundation course
    // contact shadow where the building meets the ground
    { const cs = new THREE.Mesh(new THREE.CircleGeometry(1, 32), track(new THREE.MeshBasicMaterial({ color: 0x000000, map: softDotTexture(), transparent: true, opacity: 0.32, depthWrite: false }))); cs.rotation.x = -Math.PI / 2; cs.position.y = 0.04; cs.scale.set(2.3, 2.3, 1); gAdd(cs); }
    // roof: hip (home), gable-ish teal (café), low shed roof (workshop)
    if (b.kind === 'workshop') {
      const roof = box(3.3, 0.14, 3.3, roofMat, 0, h + 0.07, 0); roof.rotation.x = 0.12; g.add(roof);
      g.add(box(3.3, 0.06, 0.12, brass, 0, h + 0.2, 1.62));
      g.add(cyl(0.18, 0.18, 0.7, track(MAT.stoneDark()), 0.9, h + 0.3, -0.8, 12)); // vent stack
    } else {
      // kit roof: home = hip with brass cap, café = gable with brick gable ends; both standing-seam teal
      buildRoof(g, b.kind === 'home' ? 'hip' : 'gable', 2.9, 2.9, h, b.kind === 'home' ? 1.15 : 1.0, b.kind === 'home' ? seamRoof : seamRoofDark);
      g.add(box(3.2, 0.1, 3.2, stoneMat, 0, h - 0.05, 0)); // stone cornice band under the eaves
      const chimney = box(0.4, 0.9, 0.4, limestoneMat, 0.85, h + 0.75, -0.7); g.add(chimney); g.add(box(0.48, 0.06, 0.48, flashingMat, 0.85, h + 1.22, -0.7)); // cap
      g.add(box(0.52, 0.1, 0.52, flashingMat, 0.85, h + 0.44, -0.7));   // flashing where the chimney meets the roof
      // gutters along both eaves + a downpipe at the front corner
      for (const sz of [-1, 1]) { const gut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.3, 10), gutterMat); gut.rotation.z = Math.PI / 2; gut.position.set(0, h - 0.04, sz * 1.62); g.add(gut); }
      { const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, h - 0.2, 8), gutterMat); pipe.position.set(1.52, (h - 0.2) / 2 + 0.1, 1.5 * dir); g.add(pipe); }
      // quoins at the corners + a paved apron and stone step at the door
      for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) g.add(box(0.18, 0.28, 0.18, stoneMat, sx * 1.42, 0.32 + i * 0.6, 1.42 * dir));
      const apron = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.3), flagMat); apron.rotation.x = -Math.PI / 2; apron.position.set(0, 0.035, 2.1 * dir); g.add(apron);
      g.add(box(1.2, 0.04, 0.5, stoneMat, 0, 0.055, 1.7 * dir)); // threshold slab: low enough that a visitor standing on the door tile keeps their shins
      // brass wall lantern beside the door (warm glass), matching the plaza lampposts
      const lantern = new THREE.Group(); lantern.position.set(0.72, 1.75, 1.5 * dir);
      lantern.add(box(0.06, 0.06, 0.18, brass, 0, 0, -0.05 * dir), box(0.16, 0.22, 0.16, track(MAT.lampGlass()), 0, -0.14, 0.08 * dir), box(0.2, 0.04, 0.2, brass, 0, -0.01, 0.08 * dir), box(0.2, 0.03, 0.2, brass, 0, -0.27, 0.08 * dir));
      g.add(lantern);
      const ll = new THREE.PointLight(0xffb347, 6, 5, 2); ll.position.set(0.72, 1.6, 1.9 * dir); g.add(ll);
    }
    // door
    const doorY = 0.72, doorZ = 1.46 * dir;
    // the shell is a solid box: anything behind its face is hidden inside it (a 12 cm recess made the door vanish). The door
    // sits on the face and the stone surround stands proud of it, which gives the recessed look from outside.
    g.add(box(0.8, 1.44, 0.08, b.kind === 'cafe' ? woodWarm : wood, 0, doorY, doorZ + 0.01 * dir));
    for (const [w, hh, x, y] of [[1.0, 0.08, 0, 1.46], [0.08, 1.5, -0.46, doorY], [0.08, 1.5, 0.46, doorY]] as const) g.add(box(w, hh, 0.22, limestoneMat, x, y, doorZ + 0.05 * dir));   // stone surround, proud by 16 cm
    g.add(box(0.05, 0.14, 0.04, brass, 0.26, doorY, doorZ + 0.05 * dir));
    g.add(box(0.95, 0.08, 0.26, brass, 0, 1.5, doorZ + 0.06 * dir)); // brass lintel
    // windows
    const winMat = b.kind === 'workshop' ? workshopWindowMat : b.kind === 'home' && !b.isPlayersHome ? darkMat : litMat;
    for (const wx of [-0.95, 0.95]) {
      const face = doorZ + 0.01 * dir;   // panes and frames sit on the wall face (inside the solid shell they were invisible: the frame showed bare wall)
      g.add(box(0.6, 0.7, 0.04, winMat, wx, 1.35, b.kind === 'workshop' ? doorZ : face));
      if (b.kind === 'workshop') { g.add(box(0.7, 0.05, 0.1, brass, wx, 1.72, doorZ)); continue; }
      for (const [w, hh, x, y] of [[0.84, 0.08, wx, 1.78], [0.08, 0.86, wx - 0.4, 1.35], [0.08, 0.86, wx + 0.4, 1.35]] as const) g.add(box(w, hh, 0.22, limestoneMat, x, y, doorZ + 0.05 * dir));   // stone surround, proud of the wall; the pane and frame sit 9 cm inside it
      if (b.kind === 'home') for (const sx of [-1, 1]) g.add(box(0.2, 0.8, 0.04, track(new THREE.MeshStandardMaterial({ color: 0x3f4a4a, roughness: 0.9 })), wx + sx * 0.56, 1.35, doorZ + 0.03 * dir));   // shutters
      // kit window: brass frame + mullions + a stone sill
      g.add(box(0.7, 0.05, 0.08, brass, wx, 1.72, face + 0.03 * dir), box(0.7, 0.05, 0.08, brass, wx, 0.98, face + 0.03 * dir));
      g.add(box(0.05, 0.75, 0.08, brass, wx - 0.33, 1.35, face + 0.03 * dir), box(0.05, 0.75, 0.08, brass, wx + 0.33, 1.35, face + 0.03 * dir));
      g.add(box(0.03, 0.7, 0.05, brass, wx, 1.35, face + 0.04 * dir), box(0.6, 0.03, 0.05, brass, wx, 1.35, face + 0.04 * dir));
      g.add(box(0.8, 0.06, 0.16, stoneMat, wx, 0.95, doorZ + 0.05 * dir));
      if (b.kind === 'cafe') { g.add(box(0.7, 0.16, 0.2, woodWarm, wx, 0.85, doorZ + 0.1 * dir)); flowerBoxes.push({ g, x: wx, y: 0.93, z: doorZ + 0.1 * dir }); }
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
      const awning = box(2.6, 0.04, 0.95, seamRoofDark, 0, 1.95, doorZ + 0.45 * dir); awning.rotation.x = -0.25 * dir; g.add(awning);
      // (g.add is overridden above and returns the GROUP, so chaining .rotation on it tilted the whole café 14° into the ground)
      for (let i = -2; i <= 2; i++) { const strip = box(0.3, 0.05, 0.95, brass, i * 0.5, 1.95, doorZ + 0.45 * dir); strip.rotation.x = -0.25 * dir; g.add(strip); }
      for (const sx of [-1.2, 1.2]) { const rod = box(0.03, 0.03, 0.9, brass, sx, 1.84, doorZ + 0.45 * dir); rod.rotation.x = -0.25 * dir; g.add(rod); }
      g.add(box(0.5, 0.3, 0.04, woodWarm, -1.2, 2.25, doorZ + 0.3 * dir), box(0.04, 0.3, 0.3, brass, -1.2, 2.45, doorZ + 0.15 * dir)); // hanging sign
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
  const planterPots: Array<{ g: THREE.Group; placeholder: THREE.Mesh; blue: boolean }> = [];
  let gratitudeSprite: THREE.Mesh | null = null;
  const _tmpV = new THREE.Vector3();
  // glowing brass leaves hung in the tree's crown: children of the cutout, so they lean with it
  let gratitudeLeafCount = 0; let gratitudeLeafGroup: THREE.Group | null = null; let gratitudeTreeW = 0; const GRAT_TREE_H = 4.2;
  let leafTex: THREE.CanvasTexture | null = null;
  const leafTexture = () => {
    if (leafTex) return leafTex;
    const c = document.createElement('canvas'); c.width = 64; c.height = 96; const x = c.getContext('2d')!;
    const glow = x.createRadialGradient(32, 50, 2, 32, 50, 40); glow.addColorStop(0, 'rgba(255,220,140,0.9)'); glow.addColorStop(1, 'rgba(255,200,90,0)');
    x.fillStyle = glow; x.fillRect(0, 0, 64, 96);
    x.beginPath(); x.moveTo(32, 10); x.bezierCurveTo(56, 30, 52, 70, 32, 86); x.bezierCurveTo(12, 70, 8, 30, 32, 10); x.closePath();
    const g = x.createLinearGradient(16, 10, 48, 86); g.addColorStop(0, '#fff1b8'); g.addColorStop(0.5, '#f2c14e'); g.addColorStop(1, '#b8862b');
    x.fillStyle = g; x.fill(); x.strokeStyle = 'rgba(120,80,20,0.8)'; x.lineWidth = 2; x.beginPath(); x.moveTo(32, 16); x.lineTo(32, 82); x.stroke();
    leafTex = track(new THREE.CanvasTexture(c)); leafTex.colorSpace = THREE.SRGBColorSpace; return leafTex;
  };
  const buildGratitudeLeaves = () => {
    if (!gratitudeSprite) return;
    if (gratitudeLeafGroup) { gratitudeSprite.remove(gratitudeLeafGroup); gratitudeLeafGroup.traverse(o => { if ((o as THREE.Mesh).geometry) (o as THREE.Mesh).geometry.dispose(); }); }
    const lg = new THREE.Group(); gratitudeLeafGroup = lg; gratitudeSprite.add(lg);
    const mat = track(new THREE.MeshBasicMaterial({ map: leafTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    let seed = 7; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < Math.min(24, gratitudeLeafCount); i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.39), mat);
      // spread across the crown (upper part of the cutout), each a little turned
      m.position.set((r() - 0.5) * gratitudeTreeW * 0.7, GRAT_TREE_H * (0.55 + r() * 0.36), 0.04 + r() * 0.03);
      m.rotation.z = (r() - 0.5) * 0.9; m.userData.phase = r() * Math.PI * 2;
      lg.add(m);
    }
  };
  let mailboxGroup: THREE.Group | null = null, mailboxFlag: THREE.Group | null = null, mailboxBadge: THREE.Sprite | null = null, mailboxFlagUp = false, mailboxFlagAngle = 0;
  let gardenGroup: THREE.Group | null = null, gardenBed: THREE.Mesh | null = null, gardenSoil: THREE.Object3D | null = null, gardenShadow: THREE.Mesh | null = null, gardenStage = -1;
  const gardenTex = new Map<number, THREE.Texture>();
  const lampPoolMat = track(new THREE.MeshBasicMaterial({ color: 0xffb060, map: softDotTexture(), transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }));
  const lampShells: Array<{ g: THREE.Group; shell: THREE.Group; light: THREE.PointLight }> = [];
  const benchShells: Array<{ g: THREE.Group; shell: THREE.Group }> = [];
  const leafGold = track(MAT.leafGold()), leafGoldDark = track(MAT.leafGoldDark()), leafTeal = track(MAT.leafTeal()), leafTealDark = track(MAT.leafTealDark()), trunk = track(MAT.trunk());
  const goldTree = (x: number, z: number, s = 1) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s);
    g.add(cyl(0.07, 0.1, 1.0, trunk, 0, 0.5, 0, 8));
    g.add(mesh(new THREE.SphereGeometry(0.55, 12, 10), leafGold, 0, 1.3, 0), mesh(new THREE.SphereGeometry(0.42, 12, 10), leafGoldDark, 0.3, 1.0, 0.2), mesh(new THREE.SphereGeometry(0.4, 12, 10), leafGold, -0.3, 1.05, -0.15));
    return g;
  };
  for (const p of props3d(def)) {
    switch (p.sprite) {
      case 'lamp': {
        const g = new THREE.Group(); g.position.set(p.x, 0, p.z);
        const shell = new THREE.Group(); g.add(shell);
        shell.add(cyl(0.05, 0.08, 1.9, track(MAT.stoneDark()), 0, 0.95, 0, 10), cyl(0.14, 0.18, 0.08, brass, 0, 0.04, 0, 12));
        shell.add(box(0.26, 0.3, 0.26, lampGlass, 0, 2.05, 0), box(0.34, 0.06, 0.34, brass, 0, 2.23, 0), mesh(new THREE.ConeGeometry(0.1, 0.12, 8), brass, 0, 2.32, 0));
        const light = new THREE.PointLight(0xffb347, 16, 9, 2); light.position.set(0, 2.0, 0); g.add(light); lampLights.push(light);
        // soft amber pool on the pavement under every lantern
        const pool = new THREE.Mesh(new THREE.CircleGeometry(1.5, 32), lampPoolMat); pool.rotation.x = -Math.PI / 2; pool.position.y = 0.05; g.add(pool);
        { const cs = new THREE.Mesh(new THREE.CircleGeometry(0.4, 20), track(new THREE.MeshBasicMaterial({ color: 0x000000, map: softDotTexture(), transparent: true, opacity: 0.3, depthWrite: false }))); cs.rotation.x = -Math.PI / 2; cs.position.y = 0.042; g.add(cs); }
        lampShells.push({ g, shell, light });
        group.add(g); break;
      }
      case 'bench': {
        const g = new THREE.Group(); g.position.set(p.x, 0, p.z);
        g.rotation.y = Math.atan2(FOUNTAIN.x - p.x, FOUNTAIN.z - p.z); // seat faces the fountain (+z), backrest away
        const shell = new THREE.Group(); g.add(shell);
        shell.add(box(1.5, 0.08, 0.5, woodWarm, 0, 0.45, 0), box(1.5, 0.45, 0.07, woodWarm, 0, 0.75, -0.24));
        for (const sx of [-0.62, 0.62]) shell.add(box(0.08, 0.45, 0.5, brass, sx, 0.22, 0), box(0.08, 0.5, 0.08, brass, sx, 0.75, -0.24));
        { const cs = new THREE.Mesh(new THREE.CircleGeometry(0.9, 24), track(new THREE.MeshBasicMaterial({ color: 0x000000, map: softDotTexture(), transparent: true, opacity: 0.28, depthWrite: false }))); cs.rotation.x = -Math.PI / 2; cs.position.y = 0.042; cs.scale.set(1.1, 0.6, 1); g.add(cs); }
        benchShells.push({ g, shell });
        group.add(g); break;
      }
      case 'planterGrass': case 'planterBlue': {
        const g = new THREE.Group(); g.position.set(p.x, 0, p.z);
        g.add(box(0.96, 0.5, 0.96, planterMat, 0, 0.25, 0));                                               // dressed limestone box
        // thick rim: four bars round an open top (a solid slab here shared its top face with the lip below and the two flashed)
        for (const sd of [-1, 1]) { g.add(box(1.06, 0.1, 0.1, planterMat, 0, 0.55, sd * 0.48)); g.add(box(0.1, 0.1, 0.86, planterMat, sd * 0.48, 0.55, 0)); }
        const lipMat = track(new THREE.MeshStandardMaterial({ color: 0x5a5244, roughness: 1 }));   // dark lining of the opening, a touch under the rim top
        for (const sd of [-1, 1]) { g.add(box(0.86, 0.085, 0.023, lipMat, 0, 0.5525, sd * 0.4165)); g.add(box(0.023, 0.085, 0.81, lipMat, sd * 0.4165, 0.5525, 0)); }
        const soil = box(0.84, 0.024, 0.84, track(new THREE.MeshStandardMaterial({ color: 0x3b2e22, roughness: 1 })), 0, 0.517, 0); g.add(soil);   // soil 7 cm below the rim, clear of the box top
        { const cs = new THREE.Mesh(new THREE.CircleGeometry(0.75, 20), track(new THREE.MeshBasicMaterial({ color: 0x000000, map: softDotTexture(), transparent: true, opacity: 0.3, depthWrite: false }))); cs.rotation.x = -Math.PI / 2; cs.position.y = 0.042; g.add(cs); }
        const ball = mesh(new THREE.SphereGeometry(0.34, 10, 8), p.sprite === 'planterBlue' ? track(MAT.flowersBlue()) : track(MAT.moss()), 0, 0.78, 0); g.add(ball);
        planterPots.push({ g, placeholder: ball, blue: p.sprite === 'planterBlue' });
        group.add(g); break;
      }
      case 'signpost': {
        const g = new THREE.Group(); g.position.set(p.x, 0, p.z);
        const oak = track(new THREE.MeshStandardMaterial({ color: 0x8a6a46, roughness: 0.9 })), teal = track(new THREE.MeshStandardMaterial({ color: 0x2f5f58, roughness: 0.85 }));
        g.add(cyl(0.05, 0.06, 1.9, oak, 0, 0.95, 0, 10));
        const targets = [FOUNTAIN, { x: buildings3d(def).find(b => b.isWorkshop)?.cx ?? FOUNTAIN.x, z: buildings3d(def).find(b => b.isWorkshop)?.cz ?? FOUNTAIN.z }, { x: buildings3d(def)[0]?.cx ?? FOUNTAIN.x, z: buildings3d(def)[0]?.cz ?? FOUNTAIN.z }];
        [1.45, 1.2, 0.95].forEach((y, i) => { const t = targets[i]; const ang = Math.atan2(t.x - p.x, t.z - p.z); const board = box(0.72, 0.16, 0.035, teal, 0, y, 0); board.rotation.y = ang; board.position.set(Math.sin(ang) * 0.3, y, Math.cos(ang) * 0.3); g.add(board); for (const bx of [-0.28, 0.28]) { const bolt = cyl(0.012, 0.012, 0.045, brass, 0, y, 0, 8); bolt.rotation.x = Math.PI / 2; bolt.position.set(Math.sin(ang) * 0.3 + Math.cos(ang) * bx, y, Math.cos(ang) * 0.3 - Math.sin(ang) * bx); bolt.rotation.y = ang; g.add(bolt); } });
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
      case 'mailbox': {
        // the player's mailbox in the house kit's language: a limestone post with a cap, a brass box with a rounded
        // top and a hinged door, a red flag on a brass pin that stands up while a letter waits, and the "!" bubble
        const g = new THREE.Group(); g.position.set(p.x, 0, p.z); group.add(g); mailboxGroup = g; g.visible = false;
        g.rotation.y = Math.PI;   // the door faces the path (south, +z)
        g.add(box(0.26, 0.1, 0.26, limestoneMat, 0, 0.05, 0));               // plinth
        g.add(box(0.14, 1.0, 0.14, limestoneMat, 0, 0.6, 0));                 // post
        g.add(box(0.2, 0.05, 0.2, limestoneMat, 0, 1.12, 0));                 // cap
        const body = new THREE.Group(); body.position.set(0, 1.3, 0); g.add(body);
        body.add(box(0.3, 0.26, 0.5, brass, 0, 0, 0));                          // the box
        { const top = cyl(0.15, 0.15, 0.5, brass, 0, 0.13, 0, 20); top.rotation.x = Math.PI / 2; body.add(top); }   // rounded top
        body.add(box(0.26, 0.22, 0.02, track(new THREE.MeshStandardMaterial({ color: 0x8d6b2a, roughness: 0.35, metalness: 0.9 })), 0, -0.02, 0.26));   // the door, a shade darker
        body.add(box(0.06, 0.02, 0.03, track(MAT.stoneDark()), 0, -0.09, 0.28));  // latch
        const flag = new THREE.Group(); flag.position.set(0.17, 0.02, 0.1); body.add(flag); mailboxFlag = flag;
        flag.add(cyl(0.012, 0.012, 0.3, brass, 0, 0.15, 0, 8));                // the pin, hinged at the box
        flag.add(box(0.02, 0.1, 0.16, track(new THREE.MeshStandardMaterial({ color: 0xc8442e, roughness: 0.6 })), 0, 0.3, 0.06));   // the flag itself
        flag.rotation.x = Math.PI / 2;                                           // down = lying along the box
        { const cs = new THREE.Mesh(new THREE.CircleGeometry(0.3, 20), track(new THREE.MeshBasicMaterial({ color: 0x000000, map: softDotTexture(), transparent: true, opacity: 0.3, depthWrite: false }))); cs.rotation.x = -Math.PI / 2; cs.position.y = 0.012; g.add(cs); }
        const zone = new THREE.Mesh(new THREE.RingGeometry(0.85, 0.93, 48), track(new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false })));
        zone.rotation.x = -Math.PI / 2; zone.position.y = 0.03; g.add(zone);
        { const c = document.createElement('canvas'); c.width = c.height = 64; const ctx = c.getContext('2d')!;
          ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.roundRect(18, 6, 28, 36, 8); ctx.fill();
          ctx.beginPath(); ctx.moveTo(26, 42); ctx.lineTo(38, 42); ctx.lineTo(32, 52); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#111'; ctx.font = 'bold 30px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('!', 32, 36);
          const tex = track(new THREE.CanvasTexture(c)); tex.colorSpace = THREE.SRGBColorSpace;
          const badge = new THREE.Sprite(track(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }))); badge.scale.set(0.42, 0.42, 1); badge.position.set(0, 2.0, 0); badge.visible = false; g.add(badge); mailboxBadge = badge; }
        break;
      }
      case 'garden': {
        // the raised bed: an upright cutout facing the camera (south), bottom-centre anchor at the sprite's (194, 377) of 388×410,
        // one texture slot swapped per growth day; before planting only a patch of turned soil and the zone ring show
        const g = new THREE.Group(); g.position.set(p.x, 0, p.z); group.add(g); gardenGroup = g; g.visible = false;
        // before planting: an empty timber raised bed in the frames' own language (two weathered board courses, corner
        // posts, nail heads, dark turned soil), not a flat brown disc on the grass
        const empty = new THREE.Group(); g.add(empty); gardenSoil = empty;
        { const plank = track(new THREE.MeshStandardMaterial({ map: boardTex, color: 0xe2cfae, roughness: 0.95 }));   // weathered pale oak like the frames
          const post = track(new THREE.MeshStandardMaterial({ map: boardTex, color: 0xcdb892, roughness: 0.95 }));
          const nail = track(new THREE.MeshStandardMaterial({ color: 0x3a3a3c, roughness: 0.5, metalness: 0.6 }));
          const soilTex = track((() => { const c = document.createElement('canvas'); c.width = c.height = 128; const ctx = c.getContext('2d')!; ctx.fillStyle = '#241a12'; ctx.fillRect(0, 0, 128, 128); for (let i = 0; i < 900; i++) { const v = 24 + Math.floor(hash01(i, 3, 91) * 36); ctx.fillStyle = `rgb(${v + 12},${v},${v - 10})`; const r = 1 + hash01(i, 5, 92) * 3; ctx.beginPath(); ctx.arc(hash01(i, 7, 93) * 128, hash01(i, 9, 94) * 128, r, 0, Math.PI * 2); ctx.fill(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); return t; })());   // sRGB, or the dark soil is read as linear and washes out to tan
          const soilMat = track(new THREE.MeshStandardMaterial({ map: soilTex, roughness: 1 }));
          const S = 0.62, H = 0.3;
          for (const course of [0.075, 0.225]) {
            for (const [x, z, w, d] of [[0, S, 2 * S, 0.05], [0, -S, 2 * S, 0.05], [S, 0, 0.05, 2 * S], [-S, 0, 0.05, 2 * S]] as const) empty.add(box(w, 0.14, d, plank, x, course, z));
          }
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) { empty.add(box(0.1, H + 0.06, 0.1, post, sx * S, (H + 0.06) / 2, sz * S)); for (const course of [0.075, 0.225]) { const n1 = box(0.014, 0.014, 0.012, nail, sx * S - sx * 0.07, course, sz * S + sz * 0.03); empty.add(n1); } }
          empty.add(box(2 * S - 0.06, H - 0.07, 2 * S - 0.06, soilMat, 0, (H - 0.07) / 2 + 0.005, 0));
          const cs = new THREE.Mesh(new THREE.CircleGeometry(1.0, 24), track(new THREE.MeshBasicMaterial({ color: 0x000000, map: softDotTexture(), transparent: true, opacity: 0.3, depthWrite: false })));
          cs.rotation.x = -Math.PI / 2; cs.position.y = 0.012; cs.scale.set(1.1, 1.0, 1); empty.add(cs);
        }
        const zone = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.05, 48), track(new THREE.MeshBasicMaterial({ color: 0xb8e986, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false })));
        zone.rotation.x = -Math.PI / 2; zone.position.y = 0.03; g.add(zone);
        const BED_W = 1.5, BED_H = BED_W * (410 / 388), ANCHOR = (410 - 377) / 410;   // anchor sits 8% above the image bottom
        const bedMat = track(new THREE.MeshStandardMaterial({ transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9, metalness: 0 }));
        // pivot = the sprite's foot anchor (8% above the image bottom: the bed's front-bottom edge), so the bed's base sits
        // on the lawn and the transparent margin below it goes under the turf (pivoting on the image edge left a gap that read as floating)
        const bedGeo = new THREE.PlaneGeometry(BED_W, BED_H); bedGeo.translate(0, BED_H / 2 - ANCHOR * BED_H, 0);
        const bed = new THREE.Mesh(bedGeo, bedMat); bed.position.set(0, 0.0, 0.2); bed.visible = false; g.add(bed); gardenBed = bed;
        const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.6, 32), track(new THREE.MeshBasicMaterial({ color: 0x000000, map: softDotTexture(), transparent: true, opacity: 0.35, depthWrite: false })));
        shadow.rotation.x = -Math.PI / 2; shadow.position.set(0, 0.015, -0.15); shadow.scale.set(1.6, 1.3, 1); (shadow.material as THREE.MeshBasicMaterial).opacity = 0.42; g.add(shadow); gardenShadow = shadow; shadow.visible = false;
        break;
      }
      case 'gratitudeTree': {
        // an upright 2D cutout (alpha-tested), fixed to face the plaza (south, +z), anchored at the bottom-centre of
        // the roots; a separate soft ground shadow and a faint ring marking the interaction zone at the trunk
        const g = new THREE.Group(); g.position.set(p.x, 0, p.z); group.add(g);
        const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 40), track(new THREE.MeshBasicMaterial({ color: 0x000000, map: softDotTexture(), transparent: true, opacity: 0.42, depthWrite: false })));
        shadow.rotation.x = -Math.PI / 2; shadow.position.set(0, 0.025, 0.25); shadow.scale.set(2.6, 1.3, 1); g.add(shadow);
        const zone = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.32, 48), track(new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false })));
        zone.rotation.x = -Math.PI / 2; zone.position.y = 0.035; g.add(zone);
        const TREE_H = GRAT_TREE_H; // metres; width follows the image's aspect ratio
        new THREE.TextureLoader().load(SPRITE_FILES.gratitudeTree, (tex) => {
          if (disposed) { tex.dispose(); return; }
          tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; track(tex);
          const img = tex.image as { width: number; height: number };
          const w = TREE_H * (img.width / img.height);
          const mat = track(new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9, metalness: 0 }));
          // pivot on the roots and lean toward the camera every frame (see update): a fixed upright cutout foreshortens
          // to a thin streak as the camera rises; a camera-facing one keeps its full crown from any height
          const geo = new THREE.PlaneGeometry(w, TREE_H); geo.translate(0, TREE_H / 2, 0);
          const plane = new THREE.Mesh(geo, mat); plane.position.y = 0.01; g.add(plane); gratitudeSprite = plane; gratitudeTreeW = w;
          buildGratitudeLeaves();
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
    for (const mm of tpl.children) { const mat = (mm as THREE.Mesh).material as THREE.MeshStandardMaterial; if (mat.name === 'Lantern diffuser') { mat.emissive.set(0xffc78a); mat.emissiveIntensity = 1.4; mat.color.set(0xf4ece0); mat.roughness = 0.9; } else if (mat.name === 'Graphite cast metal') { mat.color.set(0x2a2c30); mat.roughness = 0.6; mat.metalness = 0.5; } else if (mat.name === 'Weathered bronze') { mat.color.set(0xb0924a); mat.metalness = 0.85; mat.roughness = 0.4; } }
    for (const cap of tpl.children) { const mm = cap as THREE.Mesh; if (/cap|top/i.test(mm.name) && (mm.material as THREE.MeshStandardMaterial).name === 'Graphite cast metal') { const m2 = (mm.material as THREE.MeshStandardMaterial).clone(); m2.color.set(0x3f6b66); mm.material = m2; } }   // muted teal cap
    for (const l of lampShells) { l.g.remove(l.shell); disposeObject(l.shell); l.g.add(instanceOf(tpl, 0, 0, 0.85, 0)); l.light.position.y = 2.67 * 0.85 - 0.15; }
  });
  void loadGlb(MODEL_URLS.plazaBench).then(src => {
    if (!src || disposed) return;
    const tpl = flattenByMaterial(src); foliage.push(tpl);
    for (const mm of tpl.children) { const mat = (mm as THREE.Mesh).material as THREE.MeshStandardMaterial; if (mat.name.startsWith('Oiled walnut')) { mat.color.set(0xc9a470); mat.roughness = 0.75; mat.metalness = 0; } else if (mat.name === 'Graphite powder-coated iron') { mat.color.set(0x2b2d31); mat.roughness = 0.55; mat.metalness = 0.5; } else if (mat.name === 'Aged brass fasteners') { mat.color.set(0xb89a4a); mat.metalness = 0.9; mat.roughness = 0.35; } }   // beveled oak, charcoal cast iron, brass bolts
    for (const b of benchShells) { b.g.remove(b.shell); disposeObject(b.shell); b.g.add(instanceOf(tpl, 0, 0, 0.85, 0)); }
  });
  // map trees: teal hedge on the border, gold inside — procedural until the pack trees load
  const placeholderTrees = new THREE.Group(); group.add(placeholderTrees);
  const goldSpots: Array<{ x: number; z: number; s: number }> = [];
  for (const p of props3d(def)) if (p.sprite === 'treeGold') goldSpots.push({ x: p.x, z: p.z, s: 1.15 });
  // tree clusters outside the hedge (pack trees fill these once loaded; gold placeholders until then)
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + hash01(i, 9, 61) * 0.25, rr = 2.5 + hash01(i, 8, 62) * 4;
    const x = MAP_W / 2 + Math.cos(a) * (MAP_W / 2 + rr), z = MAP_H / 2 + Math.sin(a) * (MAP_H / 2 + rr);
    if (onRoadOut(x, z, 2.2)) continue;
    goldSpots.push({ x, z, s: 1.1 + hash01(i, 7, 63) * 0.5 }); placeholderTrees.add(goldTree(x, z, 1.2));
  }
  for (const t of trees3d(def)) {
    if (t.kind === 'teal' && onRoadOut(t.x, t.z)) continue; // a gap in the hedge where a road leaves town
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
    const hedge = trees3d(def).filter(t => t.kind === 'teal' && !onRoadOut(t.x, t.z));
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
    if (shrubT) {
      // a blue-flowering variant of the pack shrub for the blue planters
      const blueT = shrubT.clone(true); blueT.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { const mat = (m.material as THREE.MeshStandardMaterial).clone(); mat.color.set(0x5b6fd6); mat.emissive.set(0x1b2560); mat.emissiveIntensity = 0.35; m.material = mat; } });
      foliage.push(blueT);
      for (const pot of planterPots) { pot.g.remove(pot.placeholder); pot.placeholder.geometry.dispose(); const n = 1 + Math.floor(hash01(pot.g.position.x, pot.g.position.z, 18) * 3); for (let k = 0; k < n; k++) { const ox = (hash01(k, pot.g.position.x, 19) - 0.5) * 0.4, oz = (hash01(k, pot.g.position.z, 20) - 0.5) * 0.4; const inst = instanceOf(pot.blue && k === 0 ? blueT : shrubT, ox, oz, 0.42 + hash01(k, pot.g.position.x + pot.g.position.z, 21) * 0.3, hash01(pot.g.position.x, pot.g.position.z + k, 17) * Math.PI * 2); inst.position.y = 0.5; pot.g.add(inst); } }
      for (const fb of flowerBoxes) { const inst = instanceOf(shrubT, fb.x, fb.z, 0.28, 0.4); inst.position.y = fb.y; fb.g.add(inst); }
    }
    const clusters = new THREE.Group();
    const taken = new Set<string>([...props3d(def).map(p => `${Math.floor(p.x)},${Math.floor(p.z)}`), '24,5', '23,5', '24,6', '15,12']);
    const isPath = (x: number, y: number) => def.rows[y]?.[x] === '=' || def.rows[y]?.[x] === 'P';
    for (let y = 1; y < MAP_H - 1; y++) for (let x = 1; x < MAP_W - 1; x++) {
      if (def.rows[y][x] !== '.' || taken.has(`${x},${y}`)) continue;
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
      if (isWalkableTile(x, y, def.rows) && tpl === tuftT && hash01(x, y, 12) > 0.5) clusters.add(instanceOf(tpl, x + 0.5 - ox * 0.5, y + 0.5 - oz * 0.5, 0.6, hash01(x, y, 13) * Math.PI * 2));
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
    const isPaving = (x: number, y: number) => def.rows[y]?.[x] === '=' || def.rows[y]?.[x] === 'P';
    const put = (x: number, z: number, salt: number) => tufts.add(instanceOf(tpl, x, z, 1.0 + hash01(x, z, salt) * 0.7, hash01(x, z, salt + 1) * Math.PI * 2));
    for (let y = 1; y < MAP_H - 1; y++) for (let x = 1; x < MAP_W - 1; x++) {
      if (def.rows[y][x] !== '.') continue;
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
    for (const p of props3d(def)) {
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
    setGardenVisible(on) { if (gardenGroup) gardenGroup.visible = on; },
    setMailbox(visible, flagUp) { if (mailboxGroup) mailboxGroup.visible = visible; mailboxFlagUp = flagUp; if (mailboxBadge) mailboxBadge.visible = visible && flagUp; },
    setGratitudeLeaves(n) { const k = Math.max(0, Math.min(24, Math.floor(n))); if (k === gratitudeLeafCount) return; gratitudeLeafCount = k; buildGratitudeLeaves(); },
    setGardenStage(stage) {
      if (!gardenBed || !gardenSoil || !gardenShadow || stage === gardenStage) return;
      gardenStage = stage;
      if (stage <= 0) { gardenBed.visible = false; gardenShadow.visible = false; gardenSoil.visible = true; return; }
      gardenSoil.visible = false; gardenShadow.visible = true;
      const n = Math.min(10, Math.max(1, stage)); const mat = gardenBed.material as THREE.MeshStandardMaterial;
      const have = gardenTex.get(n);
      if (have) { mat.map = have; mat.needsUpdate = true; gardenBed.visible = true; return; }
      new THREE.TextureLoader().load(`/game/art/garden/garden-day-${String(n).padStart(2, '0')}.png`, (tex) => {
        if (disposed) { tex.dispose(); return; }
        tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; track(tex); gardenTex.set(n, tex);
        if (gardenStage === n && gardenBed) { mat.map = tex; mat.needsUpdate = true; gardenBed.visible = true; }
      });
    },
    doorOf(b) { return (doors.get(b) ?? new THREE.Vector3(b.cx, 0, b.cz + 2)).clone(); },
    update(t, dt, real = dt, cameraPos?: THREE.Vector3) {
      waterTex.offset.set(t * 0.015, t * 0.02);
      if (mailboxFlag) {   // the flag swings up when a letter arrives and lies back down once it is read
        const target = mailboxFlagUp ? 0 : Math.PI / 2;
        mailboxFlagAngle += (target - mailboxFlagAngle) * Math.min(1, real * 4); mailboxFlag.rotation.x = mailboxFlagAngle;
        if (mailboxBadge && mailboxBadge.visible) mailboxBadge.position.y = 2.0 + Math.sin(t * 2.2) * 0.05;
      }
      // the garden frame is a 3/4-view render: pivot on its bottom edge and lean it toward the camera, so it rests on the
      // lawn from the walking camera and lies down as the camera goes overhead (an upright plane floated from above)
      if (gardenBed && gardenBed.visible && cameraPos) gardenBed.lookAt(cameraPos.x, Math.max(cameraPos.y, 0.5), cameraPos.z);
      if (gratitudeSprite && cameraPos) {
        // keep facing the plaza (no sideways swing as the companion walks past: Derrick saw it tilt); only lean back
        // as the camera rises, so the crown still reads from the raised camera instead of thinning to a streak
        const wp = gratitudeSprite.getWorldPosition(_tmpV);
        const tilt = Math.atan2(Math.max(0, cameraPos.y - 1.6), Math.max(2, Math.hypot(cameraPos.x - wp.x, cameraPos.z - wp.z)));
        gratitudeSprite.rotation.set(-Math.min(0.75, tilt), 0, 0);
      }
      if (gratitudeLeafGroup) for (const m of gratitudeLeafGroup.children) { const ph = m.userData.phase as number; m.rotation.z += Math.sin(t * 1.3 + ph) * 0.002; const s2 = 1 + Math.sin(t * 2 + ph) * 0.06; m.scale.set(s2, s2, 1); }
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
