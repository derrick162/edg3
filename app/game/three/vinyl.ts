/**
 * Edg3 Game — Vinyl, the first playable 3D character (teal-bomber DJ, brass headphones).
 *
 * A rigged character: a bone hierarchy (hips → spine → chest → neck → head, shoulders → arms,
 * thighs → shins → feet) with the body parts parented to the bones, and three AnimationClips
 * authored on those bones: `idle` (breathing sway), `walk` (0.8 s cycle) and `sit` (bench pose).
 * Jacket, trim, pants, boots, skin and hair are distinct materials. The headphones are their own
 * mesh group fitted to the NECK bone, so an unlock equips them with one flag and they move with him.
 *
 * If an artist delivers `public/game/models/vinyl.glb` (clips named idle / walk / sit, a node whose
 * name contains "headphone"), `loadVinylRig` uses that instead; the procedural rig is the fallback.
 * Other avatars use their full-body sprite as a billboard until they get a model of their own.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadGlb, cloneGlb, MODEL_URLS, AVATAR_MODEL_URLS } from './assets';
import { softDotTexture } from './assets';
void softDotTexture;

export type RigMode = 'idle' | 'walk' | 'sit';

export interface CharacterRig {
  /** Place this at the character's feet; faces +z before yaw. */
  root: THREE.Group;
  /** World-space height of the head top, for camera framing. */
  height: number;
  /** Whether this rig has a seated pose (the bench prompt is hidden otherwise). */
  canSit: boolean;
  /** Added to the gameplay yaw so a model authored facing -z still faces where it walks. */
  yawOffset: number;
  setHeadphones(on: boolean): void;
  setMode(mode: RigMode): void;
  update(dt: number): void;
  dispose(): void;
}

// ── materials (distinct per part so unlocks / variants can retint one thing) ───────────────────
export const VINYL_MATERIALS = {
  jacket: () => new THREE.MeshStandardMaterial({ color: 0x178a80, roughness: 0.5, metalness: 0.12 }),
  jacketDark: () => new THREE.MeshStandardMaterial({ color: 0x0f5c58, roughness: 0.6, metalness: 0.08 }),
  trim: () => new THREE.MeshStandardMaterial({ color: 0xd4a84b, roughness: 0.28, metalness: 0.85 }),
  shirt: () => new THREE.MeshStandardMaterial({ color: 0x1c1c26, roughness: 0.9 }),
  pants: () => new THREE.MeshStandardMaterial({ color: 0x2a2a36, roughness: 0.92 }),
  boots: () => new THREE.MeshStandardMaterial({ color: 0x8a6646, roughness: 0.65, metalness: 0.05 }),
  skin: () => new THREE.MeshStandardMaterial({ color: 0xd9a173, roughness: 0.75 }),
  hair: () => new THREE.MeshStandardMaterial({ color: 0x1a1a22, roughness: 0.85 }),
  eye: () => new THREE.MeshStandardMaterial({ color: 0x1a1210, roughness: 0.4 }),
  cup: () => new THREE.MeshStandardMaterial({ color: 0x4a2a2a, roughness: 0.6, metalness: 0.1 }),
  amber: () => new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: 0xff9a2e, emissiveIntensity: 0.9, roughness: 0.3 }),
};

function capsule(r: number, len: number, mat: THREE.Material, y: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), mat);
  m.position.y = y; return m;
}
function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); return m;
}

/** Build the procedural rig. Front is +z. Feet at y = 0, head top ≈ 1.76. */
export function buildVinylRig(): CharacterRig {
  const M = Object.fromEntries(Object.entries(VINYL_MATERIALS).map(([k, f]) => [k, f()])) as { [K in keyof typeof VINYL_MATERIALS]: THREE.MeshStandardMaterial };
  const root = new THREE.Group(); root.name = 'vinyl';

  const bone = (name: string, parent: THREE.Object3D, x: number, y: number, z: number) => {
    const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z); parent.add(b); return b;
  };
  const hips = bone('hips', root, 0, 0.92, 0);
  const spine = bone('spine', hips, 0, 0.12, 0);
  const chest = bone('chest', spine, 0, 0.22, 0);
  const neck = bone('neck', chest, 0, 0.26, 0);
  const head = bone('head', neck, 0, 0.1, 0);
  const shoulderL = bone('shoulderL', chest, -0.25, 0.2, 0);
  const shoulderR = bone('shoulderR', chest, 0.25, 0.2, 0);
  const upperArmL = bone('upperArmL', shoulderL, 0, 0, 0);
  const upperArmR = bone('upperArmR', shoulderR, 0, 0, 0);
  const forearmL = bone('forearmL', upperArmL, 0, -0.3, 0);
  const forearmR = bone('forearmR', upperArmR, 0, -0.3, 0);
  const thighL = bone('thighL', hips, -0.11, -0.02, 0);
  const thighR = bone('thighR', hips, 0.11, -0.02, 0);
  const shinL = bone('shinL', thighL, 0, -0.45, 0);
  const shinR = bone('shinR', thighR, 0, -0.45, 0);
  const footL = bone('footL', shinL, 0, -0.42, 0);
  const footR = bone('footR', shinR, 0, -0.42, 0);

  // torso: dark shirt under an open teal bomber with gold trim
  spine.add(box(0.4, 0.5, 0.22, M.shirt, 0, 0.2, 0));
  const jacketL = box(0.2, 0.52, 0.27, M.jacket, -0.14, 0.2, 0.0);
  const jacketR = box(0.2, 0.52, 0.27, M.jacket, 0.14, 0.2, 0.0);
  spine.add(jacketL, jacketR);
  spine.add(box(0.5, 0.52, 0.12, M.jacket, 0, 0.2, -0.09)); // back panel
  spine.add(box(0.5, 0.06, 0.29, M.trim, 0, -0.04, 0));      // hem band
  chest.add(box(0.34, 0.07, 0.2, M.jacketDark, 0, 0.2, 0.03)); // collar
  chest.add(box(0.36, 0.025, 0.21, M.trim, 0, 0.24, 0.03));    // collar trim
  // sleeves (jacket) + hands
  for (const [upper, fore, side] of [[upperArmL, forearmL, -1], [upperArmR, forearmR, 1]] as const) {
    upper.add(capsule(0.065, 0.2, M.jacket, -0.15));
    fore.add(capsule(0.058, 0.17, M.jacket, -0.13));
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.066, 0.04, 12), M.trim); cuff.position.y = -0.24; fore.add(cuff);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), M.skin); hand.position.y = -0.3; fore.add(hand);
    void side;
  }
  // legs: pants + boots
  for (const [thigh, shin, foot] of [[thighL, shinL, footL], [thighR, shinR, footR]] as const) {
    thigh.add(capsule(0.085, 0.3, M.pants, -0.22));
    shin.add(capsule(0.07, 0.26, M.pants, -0.2));
    const boot = box(0.15, 0.1, 0.26, M.boots, 0, -0.02, 0.05); foot.add(boot);
    foot.add(box(0.16, 0.03, 0.05, M.trim, 0, 0.02, 0.08)); // brass buckle strap
  }
  // head: face, hair, eyes, smile
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 16), M.skin); skull.position.y = 0.06; head.add(skull);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.158, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), M.hair); hair.position.set(0, 0.075, -0.015); head.add(hair);
  const fringe = box(0.22, 0.07, 0.1, M.hair, 0.03, 0.15, 0.08); fringe.rotation.z = -0.15; head.add(fringe);
  for (const sx of [-0.055, 0.055]) { const eye = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), M.eye); eye.position.set(sx, 0.07, 0.138); head.add(eye); }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.007, 6, 12, Math.PI), M.eye); smile.position.set(0, 0.015, 0.138); smile.rotation.z = Math.PI; head.add(smile);
  const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.12, 12), M.skin); neckMesh.position.y = 0.04; neck.add(neckMesh);

  // headphones: a separate group on the neck bone (resting around the neck, cups forward of the shoulders)
  const headphones = new THREE.Group(); headphones.name = 'headphones';
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.018, 8, 24, Math.PI * 1.25), M.trim);
  band.rotation.set(Math.PI / 2 + 0.25, 0, Math.PI * 0.875); band.position.set(0, 0.0, -0.01);
  headphones.add(band);
  for (const sx of [-1, 1]) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.045, 14), M.cup);
    cup.rotation.z = Math.PI / 2; cup.position.set(sx * 0.165, -0.01, 0.06); headphones.add(cup);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.007, 6, 16), M.amber);
    ring.rotation.y = Math.PI / 2; ring.position.set(sx * 0.19, -0.01, 0.06); headphones.add(ring);
  }
  headphones.position.set(0, 0.0, 0.01);
  headphones.visible = false;
  neck.add(headphones);
  // the pack's brass headphones, fitted around the neck (band behind, cups at the collarbones); the
  // procedural pair above stays until the file has loaded, and if it never does.
  const procedural = [...headphones.children];
  void loadGlb(MODEL_URLS.headphones).then(src => {
    if (!src) return;
    const m = cloneGlb(src);
    m.scale.setScalar(1.55);
    m.rotation.set(-Math.PI / 2 - 0.42, 0, 0);
    m.position.set(0, 0.0, 0.015);
    procedural.forEach(c => headphones.remove(c));
    headphones.add(m);
  });

  root.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.castShadow = false; o.receiveShadow = false; } });

  // ── animation clips on the bones ──
  const e = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
  const rot = (name: string, times: number[], eulers: Array<[number, number, number]>) =>
    new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, eulers.flatMap(([x, y, z]) => e(x, y, z).toArray()));
  const pos = (name: string, times: number[], vals: Array<[number, number, number]>) =>
    new THREE.VectorKeyframeTrack(`${name}.position`, times, vals.flat());

  const idle = new THREE.AnimationClip('idle', 2.8, [
    pos('hips', [0, 1.4, 2.8], [[0, 0.92, 0], [0, 0.935, 0], [0, 0.92, 0]]),
    rot('chest', [0, 1.4, 2.8], [[0.02, 0, 0], [0.05, 0, 0], [0.02, 0, 0]]),
    rot('head', [0, 1.4, 2.8], [[0, 0, 0.02], [-0.04, 0.06, -0.02], [0, 0, 0.02]]),
    rot('upperArmL', [0, 1.4, 2.8], [[0.05, 0, -0.12], [0.1, 0, -0.16], [0.05, 0, -0.12]]),
    rot('upperArmR', [0, 1.4, 2.8], [[0.05, 0, 0.12], [0.1, 0, 0.16], [0.05, 0, 0.12]]),
    rot('forearmL', [0, 2.8], [[-0.25, 0, 0], [-0.25, 0, 0]]),
    rot('forearmR', [0, 2.8], [[-0.25, 0, 0], [-0.25, 0, 0]]),
    rot('thighL', [0, 2.8], [[0, 0, 0.02], [0, 0, 0.02]]), rot('thighR', [0, 2.8], [[0, 0, -0.02], [0, 0, -0.02]]),
    rot('shinL', [0, 2.8], [[0, 0, 0], [0, 0, 0]]), rot('shinR', [0, 2.8], [[0, 0, 0], [0, 0, 0]]),
  ]);
  const T = [0, 0.2, 0.4, 0.6, 0.8];
  const swing = 0.6, arm = 0.5;
  const walk = new THREE.AnimationClip('walk', 0.8, [
    pos('hips', T, [[0, 0.92, 0], [0, 0.95, 0], [0, 0.92, 0], [0, 0.95, 0], [0, 0.92, 0]]),
    rot('thighL', T, [[-swing, 0, 0], [0, 0, 0], [swing, 0, 0], [0, 0, 0], [-swing, 0, 0]]),
    rot('thighR', T, [[swing, 0, 0], [0, 0, 0], [-swing, 0, 0], [0, 0, 0], [swing, 0, 0]]),
    rot('shinL', T, [[0.15, 0, 0], [0.1, 0, 0], [0.5, 0, 0], [0.9, 0, 0], [0.15, 0, 0]]),
    rot('shinR', T, [[0.5, 0, 0], [0.9, 0, 0], [0.15, 0, 0], [0.1, 0, 0], [0.5, 0, 0]]),
    rot('upperArmL', T, [[arm, 0, -0.1], [0, 0, -0.1], [-arm, 0, -0.1], [0, 0, -0.1], [arm, 0, -0.1]]),
    rot('upperArmR', T, [[-arm, 0, 0.1], [0, 0, 0.1], [arm, 0, 0.1], [0, 0, 0.1], [-arm, 0, 0.1]]),
    rot('forearmL', T, [[-0.35, 0, 0], [-0.3, 0, 0], [-0.35, 0, 0], [-0.3, 0, 0], [-0.35, 0, 0]]),
    rot('forearmR', T, [[-0.35, 0, 0], [-0.3, 0, 0], [-0.35, 0, 0], [-0.3, 0, 0], [-0.35, 0, 0]]),
    rot('chest', T, [[0.06, 0.08, 0], [0.06, 0, 0], [0.06, -0.08, 0], [0.06, 0, 0], [0.06, 0.08, 0]]),
    rot('head', T, [[0, -0.05, 0], [0, 0, 0], [0, 0.05, 0], [0, 0, 0], [0, -0.05, 0]]),
  ]);
  const sit = new THREE.AnimationClip('sit', 1, [
    pos('hips', [0, 1], [[0, 0.5, 0], [0, 0.5, 0]]),
    rot('thighL', [0, 1], [[-1.45, 0, 0.05], [-1.45, 0, 0.05]]), rot('thighR', [0, 1], [[-1.45, 0, -0.05], [-1.45, 0, -0.05]]),
    rot('shinL', [0, 1], [[1.5, 0, 0], [1.5, 0, 0]]), rot('shinR', [0, 1], [[1.5, 0, 0], [1.5, 0, 0]]),
    rot('chest', [0, 1], [[-0.1, 0, 0], [-0.1, 0, 0]]),
    rot('upperArmL', [0, 1], [[-0.55, 0, -0.15], [-0.55, 0, -0.15]]), rot('upperArmR', [0, 1], [[-0.55, 0, 0.15], [-0.55, 0, 0.15]]),
    rot('forearmL', [0, 1], [[-0.7, 0, 0], [-0.7, 0, 0]]), rot('forearmR', [0, 1], [[-0.7, 0, 0], [-0.7, 0, 0]]),
    rot('head', [0, 1], [[0.05, 0, 0], [0.05, 0, 0]]),
  ]);

  return wrapRig(root, 1.76, { idle, walk, sit }, headphones);
}

/** Shared driver: mixer, crossfades, headphone flag. Used by both the procedural rig and a GLB. */
function wrapRig(root: THREE.Group, height: number, clips: { idle: THREE.AnimationClip; walk: THREE.AnimationClip; sit: THREE.AnimationClip | null }, headphones: THREE.Object3D | null, yawOffset = 0): CharacterRig {
  const mixer = new THREE.AnimationMixer(root);
  const idle = mixer.clipAction(clips.idle); idle.play();
  const walk = mixer.clipAction(clips.walk); walk.play(); walk.setEffectiveWeight(0);
  const sit = clips.sit ? mixer.clipAction(clips.sit) : null;
  if (sit) { sit.setLoop(THREE.LoopPingPong, Infinity); sit.play(); sit.setEffectiveWeight(0); } // a breathing seated loop
  let mode: RigMode = 'idle';
  const weights = { idle: 1, walk: 0, sit: 0 };
  return {
    root, height, canSit: !!sit, yawOffset,
    setHeadphones(on) { if (headphones) headphones.visible = on; },
    setMode(m) { if (m === 'sit' && !sit) m = 'idle'; if (m !== mode) { mode = m; if (m === 'sit' && sit) { sit.reset(); sit.play(); } } },
    update(dt) {
      const k = Math.min(1, dt * 9);
      for (const key of ['idle', 'walk', 'sit'] as const) weights[key] += ((mode === key ? 1 : 0) - weights[key]) * k;
      idle.setEffectiveWeight(weights.idle); walk.setEffectiveWeight(weights.walk); sit?.setEffectiveWeight(weights.sit);
      mixer.update(dt);
    },
    dispose() { mixer.stopAllAction(); root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (Array.isArray(m.material) ? m.material : [m.material]).forEach(x => x.dispose()); } }); },
  };
}

/**
 * Prefer the artist's rigged GLB (public/game/models/vinyl.glb: humanoid rig, in-place Idle + Walk
 * clips, ground-level origin, front facing +z) when it is published; otherwise the procedural rig.
 * The GLB carries no headphones, so the pack's headphones.glb is fitted to its chest bone (so they
 * ride with the torso, not the head) and toggled by the same equip flag. Never throws.
 */
export async function loadVinylRig(): Promise<CharacterRig> {
  const url = MODEL_URLS.vinyl;
  try {
    const head = await fetch(url, { method: 'HEAD' });
    if (head.ok) {
      const gltf = await new GLTFLoader().loadAsync(url);
      const find = (re: RegExp) => gltf.animations.find(c => re.test(c.name));
      const idle = find(/idle/i), walk = find(/walk/i), sit = find(/sit/i) ?? null;
      if (idle && walk) {
        const root = new THREE.Group(); root.add(gltf.scene);
        gltf.scene.traverse(o => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh) m.frustumCulled = false; });
        const box = new THREE.Box3().setFromObject(gltf.scene);
        let headphones: THREE.Object3D | null = null;
        gltf.scene.traverse(o => { if (!headphones && /headphone/i.test(o.name)) headphones = o; });
        if (!headphones) {
          const chest = gltf.scene.getObjectByName('chest') ?? gltf.scene.getObjectByName('neck') ?? gltf.scene.getObjectByName('head');
          if (chest) {
            const hp = new THREE.Group(); hp.name = 'headphones';
            // fit to the neck base: the builder's chest bone sits at y 1.13, neck base ≈ 1.52, collarbones ≈ ±0.14
            const chestY = new THREE.Vector3(); chest.getWorldPosition(chestY);
            const neckBase = Math.max(1.4, Math.min(1.6, box.max.y * 0.81));
            hp.position.set(0, neckBase - chestY.y + 0.02, 0.07); chest.add(hp); headphones = hp;
            void loadGlb(MODEL_URLS.headphones).then(src => {
              if (!src) return;
              const m = cloneGlb(src); m.scale.setScalar(1.4); m.rotation.set(-Math.PI / 2 - 0.5, 0, 0); hp.add(m);
            });
          }
        }
        if (headphones) (headphones as THREE.Object3D).visible = false;
        return wrapRig(root, box.max.y, { idle, walk, sit }, headphones, 0);
      }
    }
  } catch { /* fall through to the procedural rig */ }
  return buildVinylRig();
}

/**
 * The rig for any roster avatar: Vinyl's GLB (procedural fallback) for a01; a published GLB for the ids in
 * AVATAR_MODEL_URLS (the id's full-body sprite stays the fallback when the file is missing or broken);
 * the sprite billboard for everyone else. Never throws.
 */
export async function loadAvatarRig(avatarId: string, spriteUrl: string): Promise<CharacterRig> {
  if (avatarId === 'a01') return loadVinylRig();
  const url = AVATAR_MODEL_URLS[avatarId];
  if (url) {
    try {
      const head = await fetch(url, { method: 'HEAD' });
      if (head.ok) {
        const gltf = await new GLTFLoader().loadAsync(url);
        const find = (re: RegExp) => gltf.animations.find(c => re.test(c.name));
        const idle = find(/idle/i), walk = find(/walk/i), sit = find(/sit/i) ?? null;
        if (idle && walk) {
          const root = new THREE.Group(); root.add(gltf.scene);
          gltf.scene.traverse(o => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh) m.frustumCulled = false; });
          const box = new THREE.Box3().setFromObject(gltf.scene);
          return wrapRig(root, box.max.y, { idle, walk, sit }, null, 0);
        }
      }
    } catch { /* fall through to the sprite */ }
  }
  return buildSpriteCharacter(spriteUrl);
}

/** Other avatars: their full-body sprite as a billboard, feet at the origin. */
export function buildSpriteCharacter(url: string): CharacterRig {
  const root = new THREE.Group();
  const tex = new THREE.TextureLoader().load(url); tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, alphaTest: 0.1 }));
  sprite.center.set(0.5, 0.03125); sprite.scale.set(1.9, 1.9, 1); root.add(sprite);
  let mode: RigMode = 'idle', t = 0;
  return {
    root, height: 1.76, canSit: false, yawOffset: 0,
    setHeadphones() { /* shown in the inventory until a fitted sprite exists */ },
    setMode(m) { mode = m; },
    update(dt) { t += dt; sprite.position.y = mode === 'walk' ? Math.abs(Math.sin(t * 9)) * 0.06 : Math.sin(t * 2) * 0.01; sprite.material.rotation = mode === 'walk' ? Math.sin(t * 9) * 0.04 : 0; },
    dispose() { sprite.material.map?.dispose(); sprite.material.dispose(); },
  };
}
