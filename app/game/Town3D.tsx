'use client';

/**
 * Edg3 Game — the 3D town (Three.js). Same props contract as the 2D GameCanvas plus a few 3D-only
 * ones (auto-walk target, screen anchor for the message panel, bench prompt). Gameplay and state
 * stay in page.tsx and the API; this component only renders the plaza, moves the character on the
 * shared tile rules (lib/game/layout3d) and reports what the player is near.
 *
 * Cameras: a raised follow camera for walking (fixed north-facing yaw so the cross walkway always
 * reads; W = north) and one authored waist-up shot for the reveal, framed so the fountain or the
 * workshop sits behind the character.
 */
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { daylight, localHour } from '../../lib/game/daylight';
import { applySkyMood, type SkyMood } from '../../lib/game/skyMood';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { ObjectSprite, ParticleKind } from '@/lib/game/catalog';
import { MAP_W, MAP_H } from '@/lib/game/town';
import { walkable, objectTileSet, findPath, standTileFor, benches3d, workshop3d, landmarks3d, buildings3d, doorTile, spawn3d, PLAZA, type TownDef } from '@/lib/game/layout3d';
import { avatarSpriteUrl } from '@/lib/game/avatarSprite';
import { isTypingTarget, MOVE_KEYS, ACT_KEYS, JUMP_KEYS } from '@/lib/game/input';
import { playFootstep } from '@/lib/game/sfx';
import { buildTown, type TownHandles } from './three/town';
import { buildCritters, type Critters } from './three/critters';
import { buildItem, type ItemHandle } from './three/objects';
import { softDotTexture } from './three/assets';
import { loadAvatarRig, type CharacterRig, type RigMode } from './three/vinyl';
import type { CanvasTownItem } from './GameCanvas';

export interface Town3DProps {
  avatarId: string;
  equipped: string[];
  townItems: CanvasTownItem[];
  particles: ParticleKind | null;
  night: boolean;
  paused: boolean;
  soundOn: boolean;
  workshopActive: boolean;
  /** the town to render (default: the player's plaza); a visitable town has residents */
  town?: TownDef;
  onKnock?: (avatarId: string) => void;
  /** days with the companion: animals arrive on their day (0 = none) */
  critterDay?: number;
  onDoorNear?: (avatarId: string | null) => void;
  /** The item whose card is open: switches to the reveal shot and makes the record player play. */
  activeItemId: number | null;
  /** "Take me there": auto-walk to a tile beside this item, then report done. */
  navTarget: { id: number } | { tile: { x: number; y: number } } | null;
  /** the garden bed: hidden until the milestone opens; 0 = planted? no: 0 = soil only, 1…10 = growth frame */
  garden?: { visible: boolean; stage: number };
  /** the mailbox by the front door: hidden until its milestone opens; the flag is up while a letter waits */
  mailbox?: { visible: boolean; flagUp: boolean };
  onNavDone: () => void;
  onInteract: (item: CanvasTownItem) => void;
  onNear: (item: CanvasTownItem | null) => void;
  onBenchNear?: (near: boolean) => void;
  /** The player is inside a landmark's zone (null when they leave). */
  onLandmarkNear?: (landmark: { id: string; name: string } | null) => void;
  /** The player pressed E / tapped ✦ inside a landmark's zone. */
  onLandmark?: (id: string) => void;
  /** Screen position (CSS px inside this element) of the character's head + the stage size, for docked panels. */
  onAnchor?: (pos: { x: number; y: number; w: number; h: number } | null) => void;
  anchorWanted?: boolean;
  /** today's sky after an answered call (lib/game/skyMood): tints the time-of-day lighting; null = an ordinary sky */
  skyMood?: SkyMood | null;
  /** brass leaves glowing on the Gratitude Tree (one per gratitude call) */
  gratitudeLeaves?: number;
  /** the player walked to the end of a road out of town (the hedge): the companion says a line about it */
  onRoadEnd?: () => void;
}

const PLAYER_RADIUS = 0.26;
const SPEED = 3.1;

export default function Town3D(props: Town3DProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef(props);
  useEffect(() => { propsRef.current = props; });
  const touchRef = useRef({ dx: 0, dy: 0 });
  const interactRef = useRef(0);

  useEffect(() => {
    const host = hostRef.current; if (!host) return;
    let cancelled = false;

    // ── renderer / scene / camera ──
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.2;
    renderer.domElement.style.display = 'block'; renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'; renderer.domElement.style.touchAction = 'none';
    renderer.domElement.tabIndex = 0; renderer.domElement.setAttribute('aria-label', 'Your town');
    host.prepend(renderer.domElement);

    const scene = new THREE.Scene();
    // time of day: the player's local clock (lib/game/daylight.ts); ?hour= overrides for checks
    const lit = () => applySkyMood(daylight(localHour()), propsRef.current.skyMood ?? null);
    let dl = lit(); let litMood = propsRef.current.skyMood ?? null;
    const sky = new THREE.Color(dl.sky);
    scene.background = sky; const fog = new THREE.Fog(sky, dl.fogNear, dl.fogFar); scene.fog = fog;
    // A soft studio environment so brushed brass and the pack's metals read instead of going black
    // (metallic PBR needs something to reflect). Kept dim so the blue-hour lighting still leads.
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; pmrem.dispose();
    scene.environment = envTex; scene.environmentIntensity = 0.16;
    const hemi = new THREE.HemisphereLight(dl.hemiSky, dl.hemiGround, dl.hemi); scene.add(hemi);
    const moon = new THREE.DirectionalLight(dl.sun, dl.sunIntensity); moon.position.set(-6, dl.sunHeight, -5); scene.add(moon);
    // a few stars
    const starGeo = new THREE.BufferGeometry();
    const starPos = new Float32Array(300 * 3);
    for (let i = 0; i < 300; i++) { const a = Math.random() * Math.PI * 2, e = Math.random() * 0.9 + 0.15, r = 60; starPos[i * 3] = MAP_W / 2 + Math.cos(a) * Math.cos(e) * r; starPos[i * 3 + 1] = Math.sin(e) * r; starPos[i * 3 + 2] = MAP_H / 2 + Math.sin(a) * Math.cos(e) * r; }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xcfd8ff, size: 0.35, transparent: true, opacity: dl.stars, fog: false })); scene.add(stars);
    const applyDaylight = (d: ReturnType<typeof daylight>) => {
      dl = d; sky.setHex(d.sky); fog.color.setHex(d.sky); fog.near = d.fogNear; fog.far = d.fogFar;
      hemi.color.setHex(d.hemiSky); hemi.groundColor.setHex(d.hemiGround); moon.color.setHex(d.sun); moon.intensity = d.sunIntensity; moon.position.y = d.sunHeight;
      (stars.material as THREE.PointsMaterial).opacity = d.stars;
    };
    let lastDaylightMinute = -1;

    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 90);
    const def = propsRef.current.town ?? PLAZA;
    const FOUNTAIN = def.fountain ?? { x: def.lookAt.x, z: def.lookAt.z, radius: 0 };
    const SPAWN_3D = spawn3d(def);
    const town: TownHandles = buildTown(scene, def);
    // where roads leave town: path tiles beside the border (same rule as town.ts); reaching one = "the end of the road"
    const roadEnds: Array<{ x: number; y: number; dx: number; dy: number }> = [];
    def.rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) if (row[x] === '=') for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (def.rows[y + dy]?.[x + dx] === '#') roadEnds.push({ x, y, dx, dy }); });
    let roadEndSaid = false;
    scene.traverse(o => { const l = o as THREE.PointLight; if (l.isPointLight && l.intensity > 0) l.intensity *= 0.3 + 0.7 * dl.lamps; });
    if (process.env.NODE_ENV !== 'production') {
      (window as unknown as { __town?: TownHandles }).__town = town;
      // dev capture hook: render one frame on demand and hand back the canvas (for frame-exact captures)
      (window as unknown as { __view?: unknown }).__view = { render: () => { renderer.render(scene, camera); return renderer.domElement; } };
    }

    // ── ambient particles (notes / petals / …) drift around the player ──
    const PN = 90;
    const pGeo = new THREE.BufferGeometry(); const pPos = new Float32Array(PN * 3); const pSeed = new Float32Array(PN);
    for (let i = 0; i < PN; i++) { pSeed[i] = Math.random(); pPos[i * 3] = SPAWN_3D.x + (Math.random() - 0.5) * 12; pPos[i * 3 + 1] = Math.random() * 4; pPos[i * 3 + 2] = SPAWN_3D.z + (Math.random() - 0.5) * 12; }
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pMat = new THREE.PointsMaterial({ color: 0xfde68a, map: softDotTexture(), size: 0.075, transparent: true, opacity: 0.0, depthWrite: false, blending: THREE.AdditiveBlending });
    const particles = new THREE.Points(pGeo, pMat); scene.add(particles);
    const PARTICLE_COLORS: Partial<Record<ParticleKind, number>> = { notes: 0xfde68a, petals: 0xf9a8d4, steam: 0xd1d5db, embers: 0xfb923c, sparkles: 0xfef3c7, fireflies: 0xbef264, bubbles: 0xa5f3fc, leaves: 0xfbbf24, pages: 0xf5f5f4 } as Partial<Record<ParticleKind, number>>;

    // ── character ──
    const player = { x: SPAWN_3D.x, z: SPAWN_3D.z, yaw: 0, moving: false, sitting: false, phase: 0 }; // yaw 0 = facing the camera (south)
    // sitting puts the player ON the bench tile (a solid): standing up must step off it or every direction is blocked
    let seat: { x: number; z: number; facing: number } | null = null;
    const standUp = () => { player.sitting = false; if (seat) { player.x = seat.x + Math.sin(seat.facing) * 0.85; player.z = seat.z + Math.cos(seat.facing) * 0.85; seat = null; } };
    if (process.env.NODE_ENV !== 'production') { // dev captures: ?spawn=x,z
      const sp = new URLSearchParams(window.location.search).get('spawn')?.split(',').map(Number);
      if (sp && sp.length === 2 && sp.every(Number.isFinite)) { player.x = sp[0]; player.z = sp[1]; }
    }
    // scroll-wheel zoom: 1 = the normal walking view (the closest it gets), up to ZOOM_MAX pulls the camera up and back
    // until most of the town is in frame. Scroll down = zoom out, scroll up = zoom in. The reveal shot ignores it.
    const ZOOM_MAX = 3.4;
    let zoom = 1, zoomTarget = 1;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); zoomTarget = THREE.MathUtils.clamp(zoomTarget * Math.exp(e.deltaY * 0.0012), 1, ZOOM_MAX); };
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    let fixedDt = 0;
    if (process.env.NODE_ENV !== 'production') {
      const m = /[?&]spawn=(\d+),(\d+)/.exec(window.location.search);
      if (m) { player.x = Number(m[1]) + 0.5; player.z = Number(m[2]) + 0.5; }
      // ?fixeddt=0.1 — deterministic frame step for capturing clips frame by frame.
      const fd = /[?&]fixeddt=([\d.]+)/.exec(window.location.search);
      if (fd) fixedDt = Number(fd[1]) || 0;
    }
    let critters: Critters | null = null;
    { const forced = /[?&]critters=(\d+)/.exec(window.location.search); const day = forced ? Number(forced[1]) : (propsRef.current.critterDay ?? 0); if (day >= 2) { critters = buildCritters({ x: SPAWN_3D.x, z: SPAWN_3D.z }, day); scene.add(critters.group); } }
    let rig: CharacterRig | null = null;
    let rigMode: RigMode = 'idle';
    const avatarId = props.avatarId;
    loadAvatarRig(avatarId, avatarSpriteUrl(avatarId) ?? '/game/avatars/body/vinyl.png')
      .then(r => { if (cancelled) { r.dispose(); return; } rig = r; scene.add(r.root); });
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.34, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.035; scene.add(shadow);

    // ── items ──
    const items = new Map<number, ItemHandle & { item: CanvasTownItem }>();
    // placement classes: a wall item hangs on the house wall next to its tile (hoop, mural); a water item floats on the
    // pond tile next to its tile (rowboat). Ground items keep their plinth. The tile itself stays where the player stands.
    const floating: Array<{ g: THREE.Group; phase: number }> = [];
    const mountItem = (g: THREE.Group, it: CanvasTownItem) => {
      if (!it.place) return;
      const hideBase = () => g.children.forEach(c => { const m = c as THREE.Mesh; if (m.isMesh && m.name !== 'keep' && (m.geometry.type === 'CylinderGeometry' || m.geometry.type === 'RingGeometry')) m.visible = false; });
      if (it.place === 'wall') {
        const b = buildings3d(def).find(b => (it.x === b.tx + 3 || it.x === b.tx - 1) && it.y >= b.ty && it.y <= b.ty + 2) ?? buildings3d(def).find(b => (it.y === b.ty + 3 || it.y === b.ty - 1) && it.x >= b.tx && it.x <= b.tx + 2);
        if (!b) return;
        hideBase();
        // sit on the wall face and turn so the item's local +z points away from the wall
        if (it.x === b.tx + 3) { g.position.set(b.tx + 3 + 0.02, 1.35, it.y + 0.5); g.rotation.y = Math.PI / 2; }
        else if (it.x === b.tx - 1) { g.position.set(b.tx - 0.02, 1.35, it.y + 0.5); g.rotation.y = -Math.PI / 2; }
        else if (it.y === b.ty + 3) { g.position.set(it.x + 0.5, 1.35, b.ty + 3 + 0.02); g.rotation.y = 0; }
        else { g.position.set(it.x + 0.5, 1.35, b.ty - 0.02); g.rotation.y = Math.PI; }
      } else if (it.place === 'water') {
        const n = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).map(([dx, dy]) => ({ x: it.x + dx, y: it.y + dy })).find(t => def.rows[t.y]?.[t.x] === '~');
        if (!n) return;
        hideBase();
        g.position.set(n.x + 0.5, 0.02, n.y + 0.5); floating.push({ g, phase: (it.x * 7 + it.y * 3) % 6 });
      }
    };
    const syncItems = (list: CanvasTownItem[]) => {
      const ids = new Set(list.map(i => i.id));
      for (const [id, h] of items) if (!ids.has(id)) { scene.remove(h.group); h.dispose(); items.delete(id); const fi = floating.findIndex(f => f.g === h.group); if (fi >= 0) floating.splice(fi, 1); }
      for (const it of list) {
        const existing = items.get(it.id);
        if (existing) { existing.item = it; continue; } // keep discovered/near state fresh (the "!" bubble goes away once seen)
        const h = buildItem(it.sprite as ObjectSprite, it.x, it.y, it.itemId, it.place === 'wall' ? 'wall' : 'ground', it.name); mountItem(h.group, it); scene.add(h.group); items.set(it.id, Object.assign(h, { item: it }));
      }
    };

    // ── input ──
    const keys = new Set<string>();
    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) { keys.clear(); return; }
      const k = e.key.toLowerCase();
      if ((MOVE_KEYS as readonly string[]).includes(k) || (ACT_KEYS as readonly string[]).includes(k) || (JUMP_KEYS as readonly string[]).includes(k)) e.preventDefault();
      if (down) { if ((JUMP_KEYS as readonly string[]).includes(k)) { if (!e.repeat) jump(); return; } if ((ACT_KEYS as readonly string[]).includes(k)) { interactRef.current++; return; } if ((MOVE_KEYS as readonly string[]).includes(k)) keys.add(k); }
      else keys.delete(k);
    };
    // jump: a short hop (space or the right mouse button); not while seated, no double jumps
    const JUMP_DUR = 0.55, JUMP_H = 0.55; let jumpT = -1;
    const jump = () => { if (player.sitting || jumpT >= 0) return; jumpT = 0; };
    const onCtx = (e: MouseEvent) => { e.preventDefault(); jump(); };
    renderer.domElement.addEventListener('contextmenu', onCtx);
    // left click on the town = E (look / sit / knock / plant); mouse only, so phone taps keep their own controls
    const onClick = (e: PointerEvent) => { if (e.button === 0 && e.pointerType === 'mouse') interactRef.current++; };
    renderer.domElement.addEventListener('pointerup', onClick as EventListener);
    const kd = onKey(true), ku = onKey(false);
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
    const onBlur = () => keys.clear(); window.addEventListener('blur', onBlur);

    // ── collision (same tile rules as the 2D town) ──
    let objectTiles = objectTileSet(propsRef.current.townItems);
    const blocked = (x: number, z: number) => !walkable(Math.floor(x), Math.floor(z), objectTiles, def);
    // Tiles decide (same as the pathfinder); the round basin only trims the corners of the F block.
    const canStand = (x: number, z: number) => {
      const r = PLAYER_RADIUS;
      if (Math.hypot(x - FOUNTAIN.x, z - FOUNTAIN.z) < FOUNTAIN.radius + 0.18) return false;
      return !blocked(x - r, z - r) && !blocked(x + r, z - r) && !blocked(x - r, z + r) && !blocked(x + r, z + r);
    };

    // ── auto-walk ──
    let navPath: Array<{ x: number; z: number }> = [];
    let navFor: number | null = null;
    let navStuck = 0, navLastD = -1;
    const benches = benches3d(def);
    const landmarks = landmarks3d(def);
    const workshop = workshop3d(def);
    // doors with a companion behind them (visitable towns): stand on the door tile and press E to knock
    const residentDoors = buildings3d(def).filter(b => b.resident).map(b => { const t = doorTile(b); return { x: t.x + 0.5, z: t.y + 0.5, avatarId: b.resident! }; });
    let doorNear: string | null = null;

    // ── camera state ──
    let reveal = 0; // 0 follow … 1 reveal shot
    const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
    const followPos = new THREE.Vector3(), followLook = new THREE.Vector3(), revealPos = new THREE.Vector3(), revealLook = new THREE.Vector3();
    let camInit = false;
    let portrait = false;

    const resize = () => {
      const r = host.getBoundingClientRect();
      const w = Math.max(1, r.width), h = Math.max(1, r.height);
      renderer.setSize(w, h, false);
      camera.aspect = w / h; portrait = h > w; camera.fov = portrait ? 60 : 50; camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(host);

    let nearId: number | null = null, benchNear = false, landmarkNear: string | null = null;
    let lastAnchorX = -1, lastAnchorY = -1, anchorTimer = 0;
    let raf = 0, last = performance.now(), t = 0;
    const tmp = new THREE.Vector3();

    let manualStep = false;   // dev: __view.step(dt, n) drives frames without the animation loop (hidden tabs throttle rAF)
    const step = (now: number) => {
      const real = fixedDt > 0 ? fixedDt : Math.min(2.5, (now - last) / 1000); last = now;
      const sub = Math.max(1, Math.min(50, Math.round(real / 0.033)));
      const dt = real / sub; t += real;
      const p = propsRef.current;
      syncItems(p.townItems); objectTiles = objectTileSet(p.townItems);
      town.setWorkshopActive(p.workshopActive);
      town.setGardenVisible(!!p.garden?.visible); town.setGardenStage(p.garden?.stage ?? 0);
      town.setGratitudeLeaves(p.gratitudeLeaves ?? 0);
      town.setMailbox(!!p.mailbox?.visible, !!p.mailbox?.flagUp);
      if (rig) rig.setHeadphones(p.equipped.includes('av_headphones'));

      // nav target → path
      const navKey = p.navTarget ? ('id' in p.navTarget ? p.navTarget.id : -(p.navTarget.tile.y * 1000 + p.navTarget.tile.x + 1)) : null;
      if (p.navTarget && navKey !== navFor) {
        navFor = navKey;
        const nt = p.navTarget; const target = 'id' in nt ? p.townItems.find(i => i.id === nt.id) : nt.tile;
        const from = { x: Math.floor(player.x), y: Math.floor(player.z) };
        const stand = target ? standTileFor(target, from, objectTiles, def) : null;
        const path = stand ? findPath(from, stand, objectTiles, undefined, def) : null;
        navPath = path ? path.map(s => ({ x: s.x + 0.5, z: s.y + 0.5 })) : [];
        if (!navPath.length) { navFor = null; p.onNavDone(); }
        if (player.sitting) standUp();
      }
      if (!p.navTarget) { navFor = null; navPath = []; }

      const revealing = p.activeItemId !== null;
      for (let si = 0; si < sub; si++) {
        // input
        let dx = 0, dz = 0;
        if (!p.paused) {
          if (keys.has('arrowleft') || keys.has('a')) dx -= 1;
          if (keys.has('arrowright') || keys.has('d')) dx += 1;
          if (keys.has('arrowup') || keys.has('w')) dz -= 1;
          if (keys.has('arrowdown') || keys.has('s')) dz += 1;
          dx += touchRef.current.dx; dz += touchRef.current.dy;
        }
        const manual = Math.hypot(dx, dz) > 0.01;
        if (manual && navPath.length) { navPath = []; navFor = null; p.onNavDone(); }
        if (manual && player.sitting) standUp();
        if (!manual && navPath.length && !p.paused) {
          const next = navPath[0];
          const vx = next.x - player.x, vz = next.z - player.z, d = Math.hypot(vx, vz);
          // give up (never freeze) if something blocks the way for a second
          if (Math.abs(d - navLastD) < 1e-4) { navStuck += dt; if (navStuck > 1) { navPath = []; navFor = null; navStuck = 0; p.onNavDone(); } } else navStuck = 0;
          navLastD = d;
          if (d < 0.08) { navPath.shift(); if (!navPath.length) { navFor = null; const nt = p.navTarget; const target = nt && 'id' in nt ? p.townItems.find(i => i.id === nt.id) : nt?.tile ?? null; if (target) player.yaw = Math.atan2(target.x + 0.5 - player.x, target.y + 0.5 - player.z); p.onNavDone(); } }
          else { dx = vx / d; dz = vz / d; }
        }
        const len = Math.hypot(dx, dz);
        player.moving = len > 0.01 && !player.sitting;
        if (player.moving) {
          dx /= len; dz /= len;
          const nx = player.x + dx * SPEED * dt, nz = player.z + dz * SPEED * dt;
          if (canStand(nx, player.z)) player.x = nx;
          if (canStand(player.x, nz)) player.z = nz;
          player.yaw = Math.atan2(dx, dz);
          player.phase += dt * 8;
          if (p.soundOn && Math.sin(player.phase) > 0.97) playFootstep();
        }
      }

      const fdt = Math.min(0.1, real);
      // near detection
      let best: CanvasTownItem | null = null, bd = 1.35;
      for (const it of p.townItems) { const d = Math.hypot(it.x + 0.5 - player.x, it.y + 0.5 - player.z); if (d < bd) { bd = d; best = it; } }
      if ((best?.id ?? null) !== nearId) { nearId = best?.id ?? null; p.onNear(best); }
      let bench = null as (typeof benches)[number] | null;
      if (!best && (rig?.canSit ?? true)) for (const b of benches) if (Math.hypot(b.x - player.x, b.z - player.z) < 1.1) bench = b;
      if (!!bench !== benchNear) { benchNear = !!bench; p.onBenchNear?.(benchNear); }
      let door: (typeof residentDoors)[number] | null = null;
      if (!best && !bench) for (const d of residentDoors) if (Math.hypot(d.x - player.x, d.z - player.z) < 1.2) door = d;
      if ((door?.avatarId ?? null) !== doorNear) { doorNear = door?.avatarId ?? null; p.onDoorNear?.(doorNear); }
      let landmark = null as (typeof landmarks)[number] | null;
      if (!best && !bench) { let ld = Infinity; for (const l of landmarks) { const d = Math.hypot(l.x - player.x, l.z - player.z); if (d < l.radius && d < ld) { landmark = l; ld = d; } } }   // the nearest zone wins where two touch (garden + mailbox)
      if ((landmark?.id ?? null) !== landmarkNear) { landmarkNear = landmark?.id ?? null; p.onLandmarkNear?.(landmark ? { id: landmark.id, name: landmark.name } : null); }
      { // the end of a road out of town: say it once per visit, again only after walking back into town a little
        const tx = Math.floor(player.x), tz = Math.floor(player.z);
        const atEnd = roadEnds.some(e => e.x === tx && e.y === tz && (e.dx > 0 ? player.x > tx + 0.6 : e.dx < 0 ? player.x < tx + 0.4 : e.dy > 0 ? player.z > tz + 0.6 : player.z < tz + 0.4));
        if (atEnd && !roadEndSaid) { roadEndSaid = true; p.onRoadEnd?.(); }
        else if (roadEndSaid && !roadEnds.some(e => Math.hypot(e.x + 0.5 - player.x, e.y + 0.5 - player.z) < 3)) roadEndSaid = false;
      }

      // interact
      if (interactRef.current > 0) {
        interactRef.current = 0;
        if (!p.paused) {
          if (best) p.onInteract(best);
          else if (bench && !player.sitting) { player.sitting = true; seat = bench; player.x = bench.x; player.z = bench.z; player.yaw = bench.facing; }
          else if (door) { player.yaw = Math.atan2(door.x - player.x, door.z - 2 - player.z); p.onKnock?.(door.avatarId); }
          else if (landmark) { player.yaw = Math.atan2(landmark.x - player.x, landmark.z - player.z); p.onLandmark?.(landmark.id); }
          else if (player.sitting) standUp();
        }
      }

      // character pose
      const wantMode: RigMode = player.sitting ? 'sit' : player.moving ? 'walk' : 'idle';
      if (wantMode !== rigMode) { rigMode = wantMode; rig?.setMode(rigMode); }
      if (rig) {
        let lift = 0, air = 0;
        if (jumpT >= 0) { jumpT += fdt; const u = jumpT / JUMP_DUR; if (u >= 1) { jumpT = -1; } else { air = 4 * u * (1 - u); lift = JUMP_H * air; } }
        rig.root.position.set(player.x, player.sitting ? 0.0 : lift, player.z);
        shadow.scale.setScalar(1 - 0.35 * air); (shadow.material as THREE.MeshBasicMaterial).opacity = 0.35 * (1 - 0.5 * air);
        const targetYaw = (revealing ? Math.atan2(camPos.x - player.x, camPos.z - player.z) : player.yaw) + rig.yawOffset;
        let dy = targetYaw - rig.root.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        rig.root.rotation.y += dy * Math.min(1, fdt * 12);
        rig.update(fdt);
      }
      shadow.position.set(player.x, 0.035, player.z);
      critters?.update(fdt, player.x, player.z, blocked);

      // items
      for (const h of items.values()) h.update(t, fdt, { isNew: !h.item.discovered, near: h.item.id === nearId, playing: h.item.id === p.activeItemId });
      for (const f of floating) { f.g.position.y = 0.02 + Math.sin(t * 1.3 + f.phase) * 0.025; f.g.rotation.z = Math.sin(t * 0.9 + f.phase) * 0.03; }

      // ambient particles
      const kind = p.particles;
      const targetOpacity = kind ? (revealing ? 0.22 : 0.6) : 0;
      pMat.opacity += (targetOpacity - pMat.opacity) * Math.min(1, fdt * 2);
      if (kind) pMat.color.set(PARTICLE_COLORS[kind] ?? 0xfde68a);
      const rising = kind === 'steam' || kind === 'embers' || kind === 'bubbles' || kind === 'sparkles' || kind === 'notes' || kind === 'fireflies';
      for (let i = 0; i < PN; i++) {
        pPos[i * 3 + 1] += (rising ? 0.35 : -0.45) * fdt * (0.6 + pSeed[i]);
        pPos[i * 3] += Math.sin(t * 0.8 + pSeed[i] * 9) * 0.15 * fdt;
        if (pPos[i * 3 + 1] > 4.5 || pPos[i * 3 + 1] < 0 || Math.hypot(pPos[i * 3] - player.x, pPos[i * 3 + 2] - player.z) > 9) {
          pPos[i * 3] = player.x + (Math.random() - 0.5) * 12; pPos[i * 3 + 2] = player.z + (Math.random() - 0.5) * 12; pPos[i * 3 + 1] = rising ? 0.1 : 4.4;
        }
      }
      pGeo.attributes.position.needsUpdate = true;

      // night tint
      renderer.toneMappingExposure += ((p.night ? 0.9 : 1.2) - renderer.toneMappingExposure) * Math.min(1, fdt * 2);

      // cameras
      const px = THREE.MathUtils.clamp(player.x, 3, MAP_W - 3), pz = THREE.MathUtils.clamp(player.z, 4, MAP_H - 2);
      zoom += (zoomTarget - zoom) * Math.min(1, fdt * 6);
      // zoomed out, the camera also drifts toward the town centre so the whole plaza stays in frame
      const zk = (zoom - 1) / (ZOOM_MAX - 1);
      const cx = THREE.MathUtils.lerp(px, MAP_W / 2, zk * 0.7), cz = THREE.MathUtils.lerp(pz, MAP_H / 2, zk * 0.7);
      // zooming out tilts the camera toward top-down (height grows faster than distance), pushes the fog back and lifts
      // the ambient a little, so the overview reads as the whole lit town rather than a dark horizon
      // walking view a few degrees lower than before (4.4/5.0 → 4.0/5.4) so faces are seen less from above
      followPos.set(cx, (portrait ? 5.3 : 4.0) * zoom * (1 + zk * 1.0), cz + (portrait ? 6.6 : 5.4) * zoom * (1 - zk * 0.5)); followLook.set(cx, 1.05 - zk, cz - 0.5 - zk * 1.5);
      const minuteNow = Math.floor(Date.now() / 60000); if (minuteNow !== lastDaylightMinute || litMood !== (p.skyMood ?? null)) { lastDaylightMinute = minuteNow; litMood = p.skyMood ?? null; applyDaylight(lit()); }
      fog.near = dl.fogNear + zk * 30; fog.far = dl.fogFar + zk * 50; hemi.intensity = dl.hemi + zk * 1.1;
      // reveal: waist-up, landmark behind him (workshop when it is lit and near, otherwise the fountain)
      const dWs = workshop ? Math.hypot(workshop.cx - player.x, workshop.cz - player.z) : Infinity;
      const lm = workshop && p.workshopActive && dWs < 7 ? { x: workshop.cx, z: workshop.cz } : { x: FOUNTAIN.x, z: FOUNTAIN.z };
      tmp.set(player.x - lm.x, 0, player.z - lm.z); if (tmp.lengthSq() < 0.01) tmp.set(0, 0, 1); tmp.normalize();
      const H = rig?.height ?? 1.76, hs = H / 1.76;
      // waist-up: camera a little below the eyes, looking at the sternum, so the workshop fills the frame behind him
      // near eye level, looking slightly down at the sternum, so the lit workshop fills the frame behind him
      revealPos.set(player.x + tmp.x * (portrait ? 2.0 : 1.5) * hs, H * 0.9, player.z + tmp.z * (portrait ? 2.0 : 1.5) * hs); revealLook.set(player.x, H * 0.76, player.z);
      reveal += ((revealing ? 1 : 0) - reveal) * Math.min(1, fdt * 3.2);
      const e = reveal * reveal * (3 - 2 * reveal);
      const wantPos = followPos.clone().lerp(revealPos, e), wantLook = followLook.clone().lerp(revealLook, e);
      if (!camInit) { camPos.copy(wantPos); camLook.copy(wantLook); camInit = true; }
      else { camPos.lerp(wantPos, Math.min(1, fdt * (revealing ? 6 : 4))); camLook.lerp(wantLook, Math.min(1, fdt * 6)); }
      camera.position.copy(camPos); camera.lookAt(camLook);

      town.update(t, fdt, real, camera.position);
      renderer.render(scene, camera);

      // screen anchor for the message panel (throttled)
      anchorTimer += real;
      if (p.anchorWanted && p.onAnchor && anchorTimer > 0.08) {
        anchorTimer = 0;
        tmp.set(player.x, 1.55, player.z).project(camera);
        const r = host.getBoundingClientRect();
        const ax = Math.round((tmp.x + 1) / 2 * r.width), ay = Math.round((1 - tmp.y) / 2 * r.height);
        if (Math.abs(ax - lastAnchorX) > 1 || Math.abs(ay - lastAnchorY) > 1) { lastAnchorX = ax; lastAnchorY = ay; p.onAnchor({ x: ax, y: ay, w: r.width, h: r.height }); }
      }
      if (!manualStep) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    const devView = (window as unknown as { __view?: { step?: unknown } }).__view;   // only exists outside production (set above); never assume it
    if (devView) devView.step = (dt: number, n = 1) => { const saved = fixedDt; fixedDt = dt; manualStep = true; for (let i = 0; i < n; i++) step(performance.now()); manualStep = false; fixedDt = saved; };

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf); ro.disconnect();
      if (critters) { scene.remove(critters.group); critters.dispose(); }
      window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', onBlur); renderer.domElement.removeEventListener('wheel', onWheel); renderer.domElement.removeEventListener('contextmenu', onCtx); renderer.domElement.removeEventListener('pointerup', onClick as EventListener);
      for (const h of items.values()) { scene.remove(h.group); h.dispose(); }
      rig?.dispose(); town.dispose();
      starGeo.dispose(); (stars.material as THREE.Material).dispose(); pGeo.dispose(); pMat.dispose(); shadow.geometry.dispose(); (shadow.material as THREE.Material).dispose();
      envTex.dispose(); renderer.dispose(); renderer.domElement.remove();
    };
    // The loop reads live props through propsRef; only the avatar identity needs a rebuild.
  }, [props.avatarId]);

  const press = (dx: number, dy: number) => (e: React.PointerEvent) => { e.preventDefault(); (e.target as Element).setPointerCapture?.(e.pointerId); touchRef.current = { dx, dy }; };
  const release = (e: React.PointerEvent) => { e.preventDefault(); touchRef.current = { dx: 0, dy: 0 }; };
  const dpadBtn = (label: string, dx: number, dy: number, style: React.CSSProperties) => (
    <button type="button" aria-label={label} onPointerDown={press(dx, dy)} onPointerUp={release} onPointerCancel={release} onPointerLeave={release}
      style={{ position: 'absolute', width: 48, height: 48, borderRadius: 12, border: '1px solid rgba(255,255,255,0.18)', background: 'rgba(17,17,24,0.72)', color: '#e8e8f0', fontSize: 18, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', ...style }}>{label}</button>
  );

  return (
    <div ref={hostRef} style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
      <div className="game-touch" style={{ position: 'absolute', left: 14, bottom: 14, width: 150, height: 150, pointerEvents: 'none' }}>
        <div style={{ pointerEvents: 'auto', position: 'absolute', inset: 0 }}>
          {dpadBtn('▲', 0, -1, { left: 51, top: 0 })}
          {dpadBtn('◀', -1, 0, { left: 0, top: 51 })}
          {dpadBtn('▶', 1, 0, { left: 102, top: 51 })}
          {dpadBtn('▼', 0, 1, { left: 51, top: 102 })}
        </div>
      </div>
      <button type="button" aria-label="Look" onPointerDown={(e) => { e.preventDefault(); interactRef.current++; }}
        className="game-touch"
        style={{ position: 'absolute', right: 18, bottom: 22, width: 66, height: 66, borderRadius: 33, border: '1px solid rgba(251,191,36,0.5)', background: 'rgba(17,17,24,0.78)', color: '#fbbf24', fontSize: 24, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none' }}>✦</button>
    </div>
  );
}
