/**
 * Edg3 Game — GLB loading for the 3D plaza (the 3D starter pack, public/game/models).
 * One cached load per URL; a failed or missing file resolves to null so the procedural
 * placeholder stays on screen. Callers clone the scene (`cloneGlb`) so two instances never
 * share a material they want to tint independently (e.g. WorkshopWindow).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const MODEL_URLS = {
  workshop: '/game/models/workshop.glb',
  fountain: '/game/models/fountain.glb',
  recordPlayer: '/game/models/record-player.glb',
  headphones: '/game/models/headphones.glb',
  vinyl: '/game/models/vinyl.glb',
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

export function disposeObject(root: THREE.Object3D): void {
  root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (Array.isArray(m.material) ? m.material : [m.material]).forEach(x => x.dispose()); } });
}
