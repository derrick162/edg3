/**
 * Edg3 Game — GLB loading for the 3D plaza (the 3D starter pack, public/game/models).
 * One cached load per URL; a failed or missing file resolves to null so the procedural
 * placeholder stays on screen. Callers clone the scene (`cloneGlb`) so two instances never
 * share a material they want to tint independently (e.g. WorkshopWindow).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const MODEL_URLS = {
  workshop: '/game/models/workshop.glb',
  fountain: '/game/models/fountain.glb',
  recordPlayer: '/game/models/record-player.glb',
  headphones: '/game/models/headphones.glb',
  vinyl: '/game/models/vinyl-head-fix.glb',
  // 3D avatar pilots: roster id → published GLB (see AVATAR_MODEL_URLS)
  orbit: '/game/models/orbit-v3.glb',   // v3: gloves with fingers, sculpted nose + sheet face outline, boots on their own footprint (v1/v2 kept for comparison)
  // workshop realism pack
  workshopDetail: '/game/models/workshop-detail.glb',
  treeGreen: '/game/models/tree-green.glb',
  treeGold: '/game/models/tree-gold.glb',
  shrub: '/game/models/shrub.glb',
  grassTuft: '/game/models/ornamental-grass.glb',
  // plaza prop replacements
  plazaBench: '/game/models/plaza-bench.glb',
  plazaFountain: '/game/models/plaza-fountain.glb',
  plazaLamp: '/game/models/plaza-lamppost.glb',
  // grass replacement pack: a fine 7–16 cm tuft for paving and planter edges
  grassTuftFine: '/game/models/grass-tuft.glb',
} as const;

/** Roster ids that have a rigged GLB (Idle / Walk / Sit, feet at the origin, facing +z). Others stay on their sprite. */
export const AVATAR_MODEL_URLS: Record<string, string> = {
  a04: MODEL_URLS.orbit,   // Orbit — the first non-Vinyl 3D pilot
};

/** Grass replacement pack (1024², ~1 m per repeat): sRGB base, linear normal + roughness. */
export const GRASS_MAPS = {
  base: '/game/art/materials/grass-basecolor.png',
  normal: '/game/art/materials/grass-normal.png',
  roughness: '/game/art/materials/grass-roughness.png',
} as const;

export const PAVING_MAPS = {
  base: '/game/art/materials/graphite-paving-basecolor.png',
  normal: '/game/art/materials/graphite-paving-normal.png',
  roughness: '/game/art/materials/graphite-paving-roughness.png',
} as const;

const cache = new Map<string, Promise<THREE.Group | null>>();
let loader: GLTFLoader | null = null;

export function loadGlb(url: string): Promise<THREE.Group | null> {
  let p = cache.get(url);
  if (!p) {
    loader ??= new GLTFLoader();
    p = loader.loadAsync(url).then(g => g.scene, err => { console.warn('[game] model unavailable, keeping placeholder:', url, err?.message ?? err); return null; });
    cache.set(url, p);
  }
  return p;
}

/** Deep clone with per-instance materials (so emissive tints don't leak between instances). */
export function cloneGlb(src: THREE.Group): THREE.Group {
  const out = src.clone(true);
  out.traverse(o => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.material = Array.isArray(m.material) ? m.material.map(x => x.clone()) : m.material.clone();
      m.castShadow = false; m.receiveShadow = false;
    }
  });
  return out;
}

/** Find every mesh whose material has the given glTF material name (after cloning). */
export function meshesWithMaterial(root: THREE.Object3D, name: string): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !Array.isArray(m.material) && m.material.name === name) out.push(m); });
  return out;
}

export function nodeByName(root: THREE.Object3D, name: string): THREE.Object3D | undefined {
  let found: THREE.Object3D | undefined;
  root.traverse(o => { if (!found && o.name === name) found = o; });
  return found;
}

/**
 * Collapse a multi-mesh model into one mesh per material (world transforms baked in), so a tree
 * costs two draw calls instead of forty. Foliage materials become double-sided cutouts
 * (alphaTest) so leaf cards never sort badly against the sky. Shared materials, so instances are
 * cheap clones.
 */
export function flattenByMaterial(src: THREE.Object3D): THREE.Group {
  src.updateMatrixWorld(true);
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  src.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material)) return;
    const g = m.geometry.clone(); g.applyMatrix4(m.matrixWorld);
    for (const key of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(key)) g.deleteAttribute(key);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((g.attributes.position.count) * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    const list = byMat.get(m.material) ?? []; list.push(g); byMat.set(m.material, list);
  });
  const out = new THREE.Group();
  for (const [mat, geos] of byMat) {
    // vertex colours survive only when every part has them; otherwise drop them AND the material flag
    // (a vertexColors material with no colour attribute samples black)
    const std = mat as THREE.MeshStandardMaterial;
    if (!geos.every(g => g.attributes.color)) { geos.forEach(g => g.deleteAttribute('color')); std.vertexColors = false; }
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    geos.forEach(g => { if (g !== merged) g.dispose(); });
    if (!merged) continue;
    if (std.transparent || std.alphaTest > 0) { std.transparent = false; std.alphaTest = 0.5; std.depthWrite = true; std.side = THREE.DoubleSide; }
    const mesh = new THREE.Mesh(merged, mat); mesh.castShadow = false; mesh.receiveShadow = false;
    out.add(mesh);
  }
  return out;
}

/** Instance a flattened model: shares geometry + material, so dispose only the template. */
export function instanceOf(template: THREE.Group, x: number, z: number, scale: number, yaw: number): THREE.Group {
  const g = template.clone(true); g.position.set(x, 0, z); g.scale.setScalar(scale); g.rotation.y = yaw; return g;
}

/** Deterministic 0..1 noise from a position (stable placement across reloads). */
export function hash01(x: number, z: number, salt = 0): number {
  const n = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

let softDot: THREE.CanvasTexture | null = null;
/** A soft round dot for point sprites (instead of hard bright squares). Shared, never disposed. */
export function softDotTexture(): THREE.CanvasTexture {
  if (softDot) return softDot;
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 32, 32);
  softDot = new THREE.CanvasTexture(c); softDot.colorSpace = THREE.SRGBColorSpace;
  return softDot;
}

export function disposeObject(root: THREE.Object3D): void {
  root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (Array.isArray(m.material) ? m.material : [m.material]).forEach(x => x.dispose()); } });
}
