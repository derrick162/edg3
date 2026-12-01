'use client';

/**
 * Dev-only character builder: /game/dev/vinyl. Builds the textured, skinned Vinyl in the browser,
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

const W = 900, H = 640;

export default function VinylBuilderPage() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const api = useRef<{ render(): void; setClip(n: string): void; exportGlb(): Promise<Blob>; shot(view: string): Promise<Blob>; walkFrames(n: number): Promise<Blob[]>; reloadFromGlb(url: string): Promise<void> } | null>(null);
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

    let built = buildVinyl(); scene.add(built.root);
    let mixer = new THREE.AnimationMixer(built.root);
    let actions: Record<string, THREE.AnimationAction> = {};
    const setupActions = () => { actions = {}; for (const c of built.clips) { const a = mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); actions[c.name] = a; } actions.Idle?.setEffectiveWeight(1); };
    setupActions();
    const clock = new THREE.Clock();
    let raf = 0;
    const loop = () => { mixer.update(clock.getDelta()); controls.update(); renderer.render(scene, camera); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);

    const frame = (view: string) => {
      const h = VINYL_HEIGHT;
      const set = (x: number, y: number, z: number, ty: number, fov = 32) => { camera.position.set(x, y, z); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(0, ty, 0); controls.target.set(0, ty, 0); };
      if (view === 'front') set(0, 1.0, 4.4, 0.92);
      if (view === 'profile') set(4.4, 1.0, 0, 0.92);
      if (view === 'back') set(0, 1.0, -4.4, 0.92);
      if (view === 'closeup') set(0.3, h * 0.86, 1.6, h * 0.78, 30);
      if (view === 'three-quarter') set(2.8, 1.1, 3.4, 0.92);
    };
    const shotNow = (): Promise<Blob> => { renderer.render(scene, camera); return new Promise(res => renderer.domElement.toBlob(b => res(b!), 'image/png')); };

    api.current = {
      render() { renderer.render(scene, camera); },
      setClip(n) { for (const k of Object.keys(actions)) actions[k].setEffectiveWeight(k === n ? 1 : 0); },
      async exportGlb() {
        const exporter = new GLTFExporter();
        const buf = await exporter.parseAsync(built.root, { binary: true, animations: built.clips, onlyVisible: true }) as ArrayBuffer;
        return new Blob([buf], { type: 'model/gltf-binary' });
      },
      async shot(view) { frame(view); mixer.setTime(0); return shotNow(); },
      async walkFrames(n) {
        frame('three-quarter'); api.current!.setClip('Walk');
        const out: Blob[] = [];
        for (let i = 0; i < n; i++) { mixer.setTime((i / n) * 1.0 * 2); out.push(await shotNow()); }
        api.current!.setClip('Idle');
        return out;
      },
      async reloadFromGlb(url) {
        const gltf = await new GLTFLoader().loadAsync(url + '?t=' + Date.now());
        scene.remove(built.root);
        const root = new THREE.Group(); root.add(gltf.scene);
        built = { ...built, root, clips: gltf.animations };
        scene.add(root); mixer = new THREE.AnimationMixer(root); setupActions();
      },
    };
    return () => { cancelAnimationFrame(raf); renderer.dispose(); renderer.domElement.remove(); };
  }, []);

  const upload = async (name: string, blob: Blob) => {
    const res = await fetch(`/api/game/dev/asset?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob });
    const j = await res.json(); say(`${name}: ${res.ok ? `${j.bytes} bytes` : j.error}`); return res.ok;
  };

  const doExport = async () => {
    const blob = await api.current!.exportGlb(); say(`GLB exported: ${(blob.size / 1024).toFixed(0)} KB`);
    if (await upload('vinyl-v2.glb', blob)) { await api.current!.reloadFromGlb('/game/dev-out/vinyl-v2.glb'); say('reloaded the exported GLB into the viewer (what the game will load)'); }
  };
  const doRenders = async () => {
    for (const v of ['front', 'profile', 'back', 'closeup']) await upload(`vinyl-${v}.png`, await api.current!.shot(v));
    const frames = await api.current!.walkFrames(16);
    for (let i = 0; i < frames.length; i++) await upload(`walk-${String(i).padStart(2, '0')}.png`, frames[i]);
    say('renders done');
  };

  if (process.env.NODE_ENV === 'production') return <p>Not found</p>;
  return (
    <div style={{ padding: 16, color: '#eee', background: '#111', minHeight: '100vh', fontFamily: 'sans-serif' }}>
      <h1 style={{ fontSize: 18 }}>Vinyl builder (dev)</h1>
      <div ref={hostRef} style={{ width: W, height: H, border: '1px solid #333' }} />
      <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        <button type="button" onClick={() => api.current?.setClip('Idle')}>Idle</button>
        <button type="button" onClick={() => api.current?.setClip('Walk')}>Walk</button>
        {['front', 'profile', 'back', 'closeup', 'three-quarter'].map(v => <button key={v} type="button" onClick={() => void api.current?.shot(v)}>{v}</button>)}
        <button type="button" onClick={() => void doExport()} data-testid="export">Export GLB → dev-out</button>
        <button type="button" onClick={() => void doRenders()} data-testid="renders">Renders + walk frames</button>
      </div>
      <pre style={{ fontSize: 12, color: '#9ad', marginTop: 10, whiteSpace: 'pre-wrap' }}>{log.join('\n')}</pre>
    </div>
  );
}
