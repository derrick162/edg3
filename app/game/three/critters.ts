/**
 * Edg3 Game — critters: a bunny that hops around near the companion and a few birds wheeling overhead.
 * They arrive on day 2 with a companion (the town starts to feel lived in). Procedural, no assets;
 * tiny per-frame cost. `update(dt, playerX, playerZ, blocked)` keeps the bunny on open ground.
 */
import * as THREE from 'three';

export interface Critters { group: THREE.Group; update(dt: number, px: number, pz: number, blocked: (x: number, z: number) => boolean): void; dispose(): void }

function bunny(): THREE.Group {
  const g = new THREE.Group();
  const fur = new THREE.MeshStandardMaterial({ color: 0xe9e2d6, roughness: 0.95 });
  const pink = new THREE.MeshStandardMaterial({ color: 0xe8a7a0, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2320, roughness: 0.6 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), fur); body.scale.set(1, 0.8, 1.25); body.position.y = 0.12; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 10), fur); head.position.set(0, 0.24, 0.13); g.add(head);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.11, 4, 8), fur); ear.position.set(s * 0.04, 0.37, 0.11); ear.rotation.z = -s * 0.18; ear.rotation.x = -0.15; g.add(ear);
    const inner = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.08, 4, 8), pink); inner.position.set(s * 0.04, 0.37, 0.125); inner.rotation.z = -s * 0.18; inner.rotation.x = -0.15; g.add(inner);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), dark); eye.position.set(s * 0.05, 0.26, 0.2); g.add(eye);
  }
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), fur); tail.position.set(0, 0.14, -0.16); g.add(tail);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), pink); nose.position.set(0, 0.235, 0.22); g.add(nose);
  g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.castShadow = true; });
  return g;
}

function bird(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x2b2b35, roughness: 0.8, side: THREE.DoubleSide });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), mat); body.scale.set(0.8, 0.7, 1.6); g.add(body);
  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.12), mat); wing.position.set(s * 0.18, 0.02, 0); wing.rotation.x = -Math.PI / 2; wing.name = s < 0 ? 'wingL' : 'wingR'; g.add(wing);
  }
  return g;
}

export function buildCritters(centre: { x: number; z: number }): Critters {
  const group = new THREE.Group(); group.name = 'critters';
  // bunny: hops between rest spots near the companion
  const b = bunny(); group.add(b);
  const bun = { x: centre.x + 2, z: centre.z + 1, tx: centre.x + 2, tz: centre.z + 1, rest: 1.5, hop: 0, yaw: 0 };
  b.position.set(bun.x, 0, bun.z);
  // birds: three on offset circles overhead
  const birds = [0, 1, 2].map(i => { const g = bird(); group.add(g); return { g, phase: i * 2.1, r: 5 + i * 1.3, h: 5.5 + i * 0.6, speed: 0.35 + i * 0.05 }; });
  let t = 0;
  return {
    group,
    update(dt, px, pz, blocked) {
      t += dt;
      // ── bunny ──
      if (bun.hop > 0) {
        bun.hop = Math.max(0, bun.hop - dt);
        const k = 1 - bun.hop / 0.45; // 0 → 1 over the hop
        const nx = THREE.MathUtils.lerp(bun.x, bun.tx, k), nz = THREE.MathUtils.lerp(bun.z, bun.tz, k);
        b.position.set(nx, Math.sin(k * Math.PI) * 0.22, nz);
        if (bun.hop === 0) { bun.x = bun.tx; bun.z = bun.tz; b.position.y = 0; bun.rest = 0.6 + Math.random() * 2.2; }
      } else {
        bun.rest -= dt;
        // sit up and twitch while resting
        b.children[1].position.y = 0.24 + Math.sin(t * 9) * 0.004;
        if (bun.rest <= 0) {
          // pick a hop: toward the companion when far, otherwise a random nibble around them
          const d = Math.hypot(px - bun.x, pz - bun.z);
          let ang = Math.random() * Math.PI * 2;
          if (d > 4.5) ang = Math.atan2(px - bun.x, pz - bun.z) + (Math.random() - 0.5) * 0.8;
          const len = 0.5 + Math.random() * 0.5;
          const tx = bun.x + Math.sin(ang) * len, tz = bun.z + Math.cos(ang) * len;
          const tooClose = Math.hypot(px - tx, pz - tz) < 0.9;
          if (!blocked(tx, tz) && !tooClose) { bun.tx = tx; bun.tz = tz; bun.hop = 0.45; bun.yaw = ang; b.rotation.y = ang; }
          else bun.rest = 0.3;
        }
      }
      // ── birds ──
      for (const bd of birds) {
        const a = t * bd.speed + bd.phase;
        bd.g.position.set(centre.x + Math.cos(a) * bd.r, bd.h + Math.sin(t * 0.7 + bd.phase) * 0.4, centre.z + Math.sin(a) * bd.r * 0.7);
        bd.g.rotation.y = -a + Math.PI / 2;
        const flap = Math.sin(t * 7 + bd.phase) * 0.6;
        const wl = bd.g.getObjectByName('wingL'), wr = bd.g.getObjectByName('wingR');
        if (wl) wl.rotation.z = -flap; if (wr) wr.rotation.z = flap;
      }
    },
    dispose() { group.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }); },
  };
}
