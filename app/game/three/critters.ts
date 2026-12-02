/**
 * Edg3 Game — critters: small animals that move in over the first weeks (Derrick's cutouts in
 * public/game/art/animals, one PNG per animal). Each arrives on its day with the companion and stays.
 * Ground animals hop between rest spots near the companion (never onto blocked tiles or into the
 * player); birds hop about on the lawn and take short flights. Billboard sprites, so the cutouts read
 * as drawn; a missing file simply leaves that animal out.
 */
import * as THREE from 'three';

export interface AnimalDef { id: string; day: number; kind: 'ground' | 'bird'; /** height in metres */ h: number; /** sprite faces right in the file? */ facesRight: boolean }
export const ANIMALS: AnimalDef[] = [
  { id: 'rabbit', day: 2, kind: 'ground', h: 0.42, facesRight: true },
  { id: 'chickadee', day: 5, kind: 'bird', h: 0.16, facesRight: true },
  { id: 'squirrel', day: 8, kind: 'ground', h: 0.36, facesRight: true },
  { id: 'chipmunk', day: 12, kind: 'ground', h: 0.22, facesRight: true },
  { id: 'robin', day: 15, kind: 'bird', h: 0.2, facesRight: true },
  { id: 'bunny', day: 20, kind: 'ground', h: 0.3, facesRight: true },
];
export const animalsForDay = (day: number): AnimalDef[] => ANIMALS.filter(a => day >= a.day);

export interface Critters { group: THREE.Group; update(dt: number, px: number, pz: number, blocked: (x: number, z: number) => boolean): void; dispose(): void }

interface Mover { def: AnimalDef; sprite: THREE.Sprite; mat: THREE.SpriteMaterial; x: number; z: number; tx: number; tz: number; rest: number; hop: number; hopLen: number; flying: number; dir: 1 | -1; w: number }

export function buildCritters(centre: { x: number; z: number }, day: number): Critters {
  const group = new THREE.Group(); group.name = 'critters';
  const movers: Mover[] = [];
  const loader = new THREE.TextureLoader();
  animalsForDay(day).forEach((def, i) => {
    const mat = new THREE.SpriteMaterial({ transparent: true, alphaTest: 0.2, depthWrite: false });
    const sprite = new THREE.Sprite(mat); sprite.center.set(0.5, 0.02); sprite.visible = false;
    const a = i * 1.7 + 0.6; const x = centre.x + Math.cos(a) * (2.2 + i * 0.4), z = centre.z + Math.sin(a) * (1.6 + i * 0.3);
    sprite.position.set(x, 0, z); group.add(sprite);
    const m: Mover = { def, sprite, mat, x, z, tx: x, tz: z, rest: 1 + i, hop: 0, hopLen: 0.45, flying: 0, dir: 1, w: def.h };
    movers.push(m);
    loader.load(`/game/art/animals/${def.id}.png`, t => {
      t.colorSpace = THREE.SRGBColorSpace; mat.map = t; mat.needsUpdate = true;
      const img = t.image as { width: number; height: number }; m.w = def.h * (img.width / img.height);
      sprite.scale.set(m.w, def.h, 1); sprite.visible = true;
    }, undefined, () => { /* no cutout for this animal yet: leave it out */ });
    // soft shadow
    const sh = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.012; sh.scale.set(def.h * 0.9, def.h * 0.5, 1); sh.name = 'shadow'; sprite.add(sh);   // rides with the sprite
  });
  let t = 0;
  const face = (m: Mover, dx: number) => { const dir: 1 | -1 = dx >= 0 ? 1 : -1; if (dir !== m.dir) { m.dir = dir; m.sprite.scale.x = Math.abs(m.sprite.scale.x) * (m.def.facesRight ? dir : -dir); } };
  return {
    group,
    update(dt, px, pz, blocked) {
      t += dt;
      for (const m of movers) {
        if (!m.sprite.visible) continue;
        const s = m.sprite;
        if (m.hop > 0) {
          m.hop = Math.max(0, m.hop - dt);
          const k = 1 - m.hop / m.hopLen;
          const nx = THREE.MathUtils.lerp(m.x, m.tx, k), nz = THREE.MathUtils.lerp(m.z, m.tz, k);
          const lift = m.def.kind === 'bird' && m.flying > 0 ? 0.9 + Math.sin(k * Math.PI) * 0.6 : Math.sin(k * Math.PI) * (m.def.kind === 'bird' ? 0.08 : 0.2);
          s.position.set(nx, lift, nz);
          if (m.hop === 0) { m.x = m.tx; m.z = m.tz; s.position.y = 0; m.flying = 0; m.rest = 0.8 + Math.random() * 2.5; }
        } else {
          m.rest -= dt;
          s.position.y = Math.max(0, Math.sin(t * 6 + m.x) * 0.004);   // breathing twitch
          if (m.rest <= 0) {
            const d = Math.hypot(px - m.x, pz - m.z);
            let ang = Math.random() * Math.PI * 2;
            if (d > 5) ang = Math.atan2(px - m.x, pz - m.z) + (Math.random() - 0.5) * 0.8;
            const fly = m.def.kind === 'bird' && Math.random() < 0.3;
            const len = fly ? 2 + Math.random() * 2 : 0.4 + Math.random() * 0.5;
            const tx = m.x + Math.sin(ang) * len, tz = m.z + Math.cos(ang) * len;
            if (!blocked(tx, tz) && Math.hypot(px - tx, pz - tz) > 0.9) { m.tx = tx; m.tz = tz; m.hopLen = fly ? 1.4 : 0.45; m.hop = m.hopLen; m.flying = fly ? 1 : 0; face(m, tx - m.x); }
            else m.rest = 0.3;
          }
        }
      }
    },
    dispose() { for (const m of movers) { m.mat.map?.dispose(); m.mat.dispose(); m.sprite.traverse(o => { const mm = o as THREE.Mesh; if (mm.isMesh) { mm.geometry.dispose(); (mm.material as THREE.Material).dispose(); } }); } },
  };
}
