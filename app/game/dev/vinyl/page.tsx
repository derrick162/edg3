'use client';

/**
 * Dev-only character builder: /game/dev/vinyl (?avatar=orbit for the Orbit pilot). Builds the textured, skinned character in the browser,
 * previews it (orbit), plays Idle / Walk, exports vinyl-v2.glb through GLTFExporter to
 * public/game/dev-out via the dev asset route, and renders a turnaround + close-up + walk frames.
 */
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildVinyl, VINYL_HEIGHT } from '../../three/vinylBuilder3';
import { buildOrbit, ORBIT_HEIGHT } from '../../three/orbitBuilder';

/** Which character this page builds + the file it exports (the game loads vinyl-head-fix.glb for a01, orbit-v4.glb for a04). */
function pickAvatar(): { key: string; build: () => ReturnType<typeof buildVinyl>; height: number; glb: string } {
  const key = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('avatar') : null;
  if (key === 'orbit') return { key, build: buildOrbit, height: ORBIT_HEIGHT, glb: 'orbit-v4.glb' };
  return { key: 'vinyl', build: buildVinyl, height: VINYL_HEIGHT, glb: 'vinyl-head-fix.glb' };
}

const W = 900, H = 640;

export default function VinylBuilderPage() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const api = useRef<{ render(): void; setClip(n: string): void; setGray(on: boolean): void; setWire(on: boolean): void; pose(p: Record<string, { rot?: [number, number, number]; order?: THREE.EulerOrder; pos?: [number, number, number] }> | null): void; shotAt(p: [number, number, number], t: [number, number, number], fov?: number, time?: number): Promise<Blob>; exportGlb(): Promise<Blob>; shot(view: string, time?: number): Promise<Blob>; walkFrames(n: number, view?: string): Promise<Blob[]>; reloadFromGlb(url: string): Promise<void> } | null>(null);
  const avatar = useRef(pickAvatar());
  const say = (m: string) => setLog(l => [...l.slice(-30), m]);

  useEffect(() => {
    if (process.env.NODE_ENV === 'production') return;
    const host = hostRef.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(W, H); renderer.setPixelRatio(1); renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
    host.appendChild(renderer.domElement);
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0x3a3f4a);
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.6;
    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a3030, 1.2));
    const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(2, 4, 3); scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fd3ff, 1.0); rim.position.set(-3, 3, -3); scene.add(rim);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.4, 48), new THREE.MeshStandardMaterial({ color: 0x2c303a, roughness: 0.9 })); floor.rotation.x = -Math.PI / 2; scene.add(floor);
    const camera = new THREE.PerspectiveCamera(35, W / H, 0.05, 50); camera.position.set(0, 1.1, 4.2);
    const controls = new OrbitControls(camera, renderer.domElement); controls.target.set(0, 0.95, 0); controls.update();

    avatar.current = pickAvatar();
    let built = avatar.current.build(); scene.add(built.root);
    (window as unknown as { __built?: unknown }).__built = built; // dev inspection of the built geometry
    let mixer = new THREE.AnimationMixer(built.root);
    let actions: Record<string, THREE.AnimationAction> = {};
    const setupActions = () => { actions = {}; for (const c of built.clips) { const a = mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); actions[c.name] = a; } actions.Idle?.setEffectiveWeight(1); };
    setupActions();
    const clock = new THREE.Clock();
    let raf = 0;
    // dev: a manual bone pose applied after the mixer each frame (Euler radians; 'hips' may also carry a position)
    let manualPose: Record<string, { rot?: [number, number, number]; order?: THREE.EulerOrder; pos?: [number, number, number] }> | null = null;
    const applyPose = () => { if (!manualPose) return; built.root.traverse(o => { const b = o as THREE.Bone; if (!b.isBone) return; const p = manualPose![b.name]; if (!p) return; if (p.rot) b.quaternion.setFromEuler(new THREE.Euler(...p.rot, p.order ?? 'XYZ')); if (p.pos) b.position.set(...p.pos); }); };
    const loop = () => { mixer.update(clock.getDelta()); applyPose(); controls.update(); renderer.render(scene, camera); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);

    const frame = (view: string) => {
      const h = avatar.current.height;
      const set = (x: number, y: number, z: number, ty: number, fov = 32) => { camera.position.set(x, y, z); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(0, ty, 0); controls.target.set(0, ty, 0); };
      if (view === 'front') set(0, 1.0, 4.4, 0.92);
      if (view === 'profile') set(4.4, 1.0, 0, 0.92);
      if (view === 'back') set(0, 1.0, -4.4, 0.92);
      if (view === 'closeup') set(0.3, h * 0.86, 1.6, h * 0.78, 30);
      if (view === 'three-quarter') set(2.8, 1.1, 3.4, 0.92);
      // waist-up diagnostics (rest pose): same framing for gray + textured, front / profile / three-quarter
      if (view === 'waist-front') set(0, 1.32, 2.3, 1.3, 28);
      if (view === 'waist-profile') set(2.3, 1.32, 0, 1.3, 28);
      if (view === 'waist-three-quarter') set(1.55, 1.32, 1.7, 1.3, 28);
      if (view === 'head-front') set(0, h * 0.89, 1.1, h * 0.878, 26);
      if (view === 'head-profile') set(1.1, h * 0.89, 0, h * 0.878, 26);
      if (view === 'head-three-quarter') set(0.8, h * 0.89, 0.8, h * 0.878, 26);
      if (view === 'body-front') set(0, h * 0.52, 3.6, h * 0.5, 30);
      if (view === 'body-profile') set(3.6, h * 0.52, 0, h * 0.5, 30);
      if (view === 'body-three-quarter') set(2.55, h * 0.52, 2.55, h * 0.5, 30);
      if (view === 'body-back') set(0, h * 0.52, -3.6, h * 0.5, 30);
      // feet close-ups (boot repair): knee down, from the front / profile / three-quarter
      if (view === 'feet-front') set(0, 0.42, 1.5, 0.19, 28);
      if (view === 'feet-profile') set(1.5, 0.42, 0, 0.19, 28);
      if (view === 'feet-three-quarter') set(1.1, 0.5, 1.1, 0.19, 28);
      if (view === 'feet-back') set(0, 0.42, -1.5, 0.19, 28);
      if (view === 'sit-profile') set(2.6, 0.9, 0.3, 0.55, 30);
      if (view === 'sit-three-quarter') set(2.0, 1.0, 2.0, 0.6, 30);
      if (view === 'sit-front') set(0, 0.95, 2.6, 0.62, 30);
      // off-axis close-ups (hand / face / boot repair): camera at p looking at t
      const at = (p: [number, number, number], t: [number, number, number], fov = 24) => { camera.position.set(...p); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(...t); controls.target.set(...t); };
      const HAND: [number, number, number] = [0.345, 0.85, 0.02], FACE: [number, number, number] = [0, 1.565, 0.02], BOOT: [number, number, number] = [0.1, 0.13, 0.02];
      if (view === 'hand-front') at([0.36, 0.87, 0.85], HAND);
      if (view === 'hand-three-quarter') at([0.95, 0.95, 0.62], HAND);
      if (view === 'hand-profile') at([1.15, 0.87, 0.02], HAND);
      if (view === 'hand-back') at([0.36, 0.87, -0.8], HAND);
      if (view === 'face-front') at([0, 1.575, 0.78], FACE, 22);
      if (view === 'face-three-quarter') at([0.55, 1.62, 0.55], FACE, 22);
      if (view === 'face-profile') at([0.78, 1.575, 0.02], FACE, 22);
      if (view === 'boot-profile') at([1.3, 0.2, 0.02], BOOT, 24);
      if (view === 'boot-low') at([1.25, 0.06, 0.45], [0.1, 0.1, 0.02], 24);          // from the side and slightly below: sole contact
      if (view === 'boot-three-quarter') at([0.9, 0.35, 0.95], BOOT, 24);
      if (view === 'boot-front') at([0.1, 0.25, 1.2], BOOT, 24);
    };
    // plain gray clay override (skinning follows the mesh), to judge geometry apart from the texture
    const grayMat = new THREE.MeshStandardMaterial({ color: 0x9a9a9a, roughness: 0.75, metalness: 0 });
    const saved = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    const setGray = (on: boolean) => {
      built.root.traverse(o => {
        const m = o as THREE.Mesh; if (!m.isMesh) return;
        if (on) { if (!saved.has(m)) saved.set(m, m.material); m.material = grayMat; }
        else if (saved.has(m)) { m.material = saved.get(m)!; saved.delete(m); }
      });
    };
    const setWire = (on: boolean) => { built.root.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; for (const mat of Array.isArray(m.material) ? m.material : [m.material]) (mat as THREE.MeshStandardMaterial).wireframe = on; }); grayMat.wireframe = on; };
    const shotNow = (): Promise<Blob> => { renderer.render(scene, camera); return new Promise(res => renderer.domElement.toBlob(b => res(b!), 'image/png')); };

    api.current = {
      render() { renderer.render(scene, camera); },
      setClip(n) { for (const k of Object.keys(actions)) actions[k].setEffectiveWeight(k === n ? 1 : 0); }, // n = 'Rest' → every weight 0 = the bind pose
      async exportGlb() {
        const exporter = new GLTFExporter();
        const buf = await exporter.parseAsync(built.root, { binary: true, animations: built.clips, onlyVisible: true }) as ArrayBuffer;
        return new Blob([buf], { type: 'model/gltf-binary' });
      },
      setGray(on) { setGray(on); },
      setWire(on) { setWire(on); },
      async shotAt(p, t, fov = 24, time = 0) { camera.position.set(...p); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(...t); controls.target.set(...t); mixer.setTime(time); applyPose(); return shotNow(); },
      async shot(view, time = 0) { frame(view); mixer.setTime(time); applyPose(); return shotNow(); },
      pose(p) { manualPose = p; },
      async walkFrames(n, view = 'three-quarter') {
        frame(view); api.current!.setClip('Walk');
        const out: Blob[] = [];
        for (let i = 0; i < n; i++) { mixer.setTime((i / n) * 1.0 * 2); out.push(await shotNow()); }
        api.current!.setClip('Idle');
        return out;
      },
      async reloadFromGlb(url) {
        const gltf = await new GLTFLoader().loadAsync(url + '?t=' + Date.now());
        saved.clear(); scene.remove(built.root);
        const root = new THREE.Group(); root.add(gltf.scene);
        built = { ...built, root, clips: gltf.animations };
        (window as unknown as { __built?: unknown }).__built = built;
        scene.add(root); mixer = new THREE.AnimationMixer(root); setupActions();
      },
    };
    (window as unknown as { __builder?: unknown }).__builder = api.current;   // dev: drive shots / export from the console
    return () => { cancelAnimationFrame(raf); renderer.dispose(); renderer.domElement.remove(); delete (window as unknown as { __builder?: unknown }).__builder; };
  }, []);

  const upload = async (name: string, blob: Blob) => {
    const res = await fetch(`/api/game/dev/asset?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob });
    const j = await res.json(); say(`${name}: ${res.ok ? `${j.bytes} bytes` : j.error}`); return res.ok;
  };

  const doExport = async () => {
    const blob = await api.current!.exportGlb(); say(`GLB exported: ${(blob.size / 1024).toFixed(0)} KB`);
    const glb = avatar.current.glb;
    if (await upload(glb, blob)) { await api.current!.reloadFromGlb(`/game/dev-out/${glb}`); say('reloaded the exported GLB into the viewer (what the game will load)'); }
  };
  /** Diagnostics on the ACTUAL exported GLB: rest pose, gray then textured, same framing; plus idle + walk frames. */
  const doDiagnostics = async (glb = `/game/dev-out/${avatar.current.glb}`) => {
    await api.current!.reloadFromGlb(glb); say(`loaded ${glb}`);
    api.current!.setClip('Idle');
    for (const gray of [true, false]) {
      api.current!.setGray(gray);
      for (const v of ['waist-front', 'waist-profile', 'waist-three-quarter', 'head-front', 'head-profile']) await upload(`diag-${avatar.current.key}-${gray ? 'gray' : 'tex'}-${v}.png`, await api.current!.shot(v));
    }
    api.current!.setGray(false);
    say('diagnostics done');
  };
  /** Approval sheet for a new avatar, on the ACTUAL exported GLB: head + body from front / three-quarter / profile in the
   *  rest (bind) pose and mid-Idle, gray and textured, so rig distortion shows up next to the texture. */
  const doApproval = async () => {
    const k = avatar.current.key; const glb = `/game/dev-out/${avatar.current.glb}`;
    await api.current!.reloadFromGlb(glb); say(`loaded ${glb}`);
    for (const pose of ['rest', 'idle'] as const) {
      api.current!.setClip(pose === 'rest' ? 'Rest' : 'Idle');
      for (const gray of [true, false]) {
        api.current!.setGray(gray);
        for (const v of ['head-front', 'head-three-quarter', 'head-profile', 'body-front', 'body-three-quarter', 'body-profile', 'body-back'])
          await upload(`appr-${k}-${pose}-${gray ? 'gray' : 'tex'}-${v}.png`, await api.current!.shot(v, pose === 'idle' ? 1.4 : 0));
      }
    }
    api.current!.setGray(false); api.current!.setClip('Idle');
    say('approval sheet done');
  };
  const doMotion = async () => {
    api.current!.setClip('Idle');
    for (let i = 0; i < 8; i++) await upload(`idle-${avatar.current.key}-${String(i).padStart(2, '0')}.png`, await api.current!.shot('waist-three-quarter', i * 0.5));
    const frames = await api.current!.walkFrames(12, 'waist-three-quarter');
    for (let i = 0; i < frames.length; i++) await upload(`walkw-${avatar.current.key}-${String(i).padStart(2, '0')}.png`, frames[i]);
    say('motion frames done');
  };
  const doRenders = async () => {
    for (const v of ['front', 'profile', 'back', 'closeup']) await upload(`${avatar.current.key}-${v}.png`, await api.current!.shot(v));
    const frames = await api.current!.walkFrames(16);
    for (let i = 0; i < frames.length; i++) await upload(`walk-${String(i).padStart(2, '0')}.png`, frames[i]);
    say('renders done');
  };

  if (process.env.NODE_ENV === 'production') return <p>Not found</p>;
  return (
    <div style={{ padding: 16, color: '#eee', background: '#111', minHeight: '100vh', fontFamily: 'sans-serif' }}>
      <h1 style={{ fontSize: 18 }} suppressHydrationWarning>Character builder (dev) — {avatar.current.key}</h1>
      <div ref={hostRef} style={{ width: W, height: H, border: '1px solid #333' }} />
      <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        <button type="button" onClick={() => api.current?.setClip('Idle')}>Idle</button>
        <button type="button" onClick={() => api.current?.setClip('Walk')}>Walk</button>
        {['front', 'profile', 'back', 'closeup', 'three-quarter'].map(v => <button key={v} type="button" onClick={() => void api.current?.shot(v)}>{v}</button>)}
        <button type="button" onClick={() => void doExport()} data-testid="export">Export GLB → dev-out</button>
        <button type="button" onClick={() => void doRenders()} data-testid="renders">Renders + walk frames</button>
        <button type="button" onClick={() => void doDiagnostics()} data-testid="diag">Diagnostics (exported GLB)</button>
        <button type="button" onClick={() => void doMotion()} data-testid="motion">Idle + walk frames (waist)</button>
        <button type="button" onClick={() => void doApproval()} data-testid="approval">Approval sheet (exported GLB)</button>
        <button type="button" onClick={() => api.current?.setClip('Rest')}>Rest</button>
        <button type="button" onClick={() => api.current?.setGray(true)}>gray</button>
        <button type="button" onClick={() => api.current?.setGray(false)}>textured</button>
      </div>
      <pre style={{ fontSize: 12, color: '#9ad', marginTop: 10, whiteSpace: 'pre-wrap' }}>{log.join('\n')}</pre>
    </div>
  );
}
