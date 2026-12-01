'use client';

/**
 * Edg3 Game — the walkable town. A single <canvas> running its own requestAnimationFrame loop;
 * React only wires props in and events out. Terrain, buildings and dressing come from the plaza
 * art pack (lib/game/art.ts); the avatar is a chibi body with the chosen portrait as its head,
 * and catalog objects without pack art are drawn procedurally. Until the art has loaded, the
 * original procedural map renders, so the town is never blank. Keyboard (WASD / arrows, E / Enter /
 * Space to interact) and touch (on-screen d-pad + action button) both work.
 */
import { useEffect, useRef } from 'react';
import { BASE_MAP, MAP_W, MAP_H, TILE, SPAWN, isOpenGround, houseOrigins } from '@/lib/game/town';
import type { AccessoryDraw, ObjectSprite, ParticleKind } from '@/lib/game/catalog';
import { playFootstep } from '@/lib/game/sfx';
import { DECOR, buildings, loadArt, drawSprite, terrainFor, solidDecorTiles, type ArtImages } from '@/lib/game/art';

export interface CanvasTownItem { id: number; itemId: string; name: string; x: number; y: number; sprite: ObjectSprite; discovered: boolean }

export interface GameCanvasProps {
  avatarId: string;
  accessories: AccessoryDraw[];
  townItems: CanvasTownItem[];
  particles: ParticleKind | null;
  night: boolean;
  /** When true (a card is open), input is ignored and the avatar stands still. */
  paused: boolean;
  soundOn: boolean;
  /** The workshop (top-right building) lights up once the music unlock has landed. */
  workshopActive: boolean;
  /** The item whose card is open right now — the record player shows a "playing" indicator. */
  activeItemId: number | null;
  onInteract: (item: CanvasTownItem) => void;
  onNear: (item: CanvasTownItem | null) => void;
}

/** Body/clothing colours per portrait, roughly matched to the art. */
const PALETTE: Record<string, { body: string; trim: string; skin: string }> = {
  a01: { body: '#1f7a6d', trim: '#d4a017', skin: '#d9a173' }, a02: { body: '#c2410c', trim: '#7c3aed', skin: '#f1c8a8' },
  a03: { body: '#ead9c0', trim: '#b91c1c', skin: '#f3e2c9' }, a04: { body: '#6d28d9', trim: '#c4b5fd', skin: '#f1d2c2' },
  a05: { body: '#1d4ed8', trim: '#fbbf24', skin: '#8d5a3b' }, a06: { body: '#1e2a5a', trim: '#f0abfc', skin: '#e7bf9c' },
  a07: { body: '#d6b98c', trim: '#92400e', skin: '#f3e8d2' }, a08: { body: '#ea580c', trim: '#fde68a', skin: '#b5744a' },
  a09: { body: '#7c4a2d', trim: '#b45309', skin: '#c9a27e' }, a10: { body: '#14b8a6', trim: '#a5f3fc', skin: '#7fd3d0' },
  a11: { body: '#be185d', trim: '#fbcfe8', skin: '#a56a46' }, a12: { body: '#334155', trim: '#f8fafc', skin: '#f5f5f4' },
  a13: { body: '#1e1b4b', trim: '#fbbf24', skin: '#5b3a29' }, a14: { body: '#6b7280', trim: '#84cc16', skin: '#65a30d' },
  a15: { body: '#f9a8a0', trim: '#7c2d12', skin: '#e8b596' }, a16: { body: '#6b1f5a', trim: '#f5d0fe', skin: '#e9d5ff' },
  a17: { body: '#9ca3af', trim: '#a3e635', skin: '#ecd6c6' }, a18: { body: '#4d7c0f', trim: '#dc2626', skin: '#fef3c7' },
  a19: { body: '#1e40af', trim: '#fde68a', skin: '#c68a5c' }, a20: { body: '#6b7280', trim: '#65a30d', skin: '#9ca3af' },
};

const SOLID_OBJECT_PAD = 6;
const SOLID_DECOR = new Set(solidDecorTiles().map(t => `${t.x},${t.y}`));

export default function GameCanvas(props: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef(props);
  useEffect(() => { propsRef.current = props; });
  const touchRef = useRef({ dx: 0, dy: 0 });
  const interactRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext('2d'); if (!ctx) return;

    // ── assets ──
    const head = new Image();
    head.src = `/game/avatars/h${props.avatarId.slice(1)}.webp`;
    let headReady = false; head.onload = () => { headReady = true; };
    let base = renderBaseMap(null);
    let art: ArtImages | null = null;
    let cancelled = false;
    loadArt().then(a => { if (cancelled) return; art = a; base = renderBaseMap(a); });
    const trees = treeSpots();
    const houses = buildings();

    // ── state ──
    const player = { x: (SPAWN.x + 0.5) * TILE, y: (SPAWN.y + 1) * TILE - 4, facing: 1, moving: false, phase: 0 };
    // Dev only: ?spawn=x,y drops the avatar on a tile so any part of town can be checked quickly.
    if (process.env.NODE_ENV !== 'production') {
      const m = /[?&]spawn=(\d+),(\d+)/.exec(window.location.search);
      if (m) { player.x = (Number(m[1]) + 0.5) * TILE; player.y = (Number(m[2]) + 1) * TILE - 4; }
    }
    const keys = new Set<string>();
    let nearId: number | null = null;
    let particles: Particle[] = [];
    let particleKind: ParticleKind | null = null;
    let raf = 0; let last = performance.now(); let t = 0;
    let dpr = 1, cssW = 0, cssH = 0, zoom = 2;

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      cssW = Math.max(1, r.width); cssH = Math.max(1, r.height);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(cssW * dpr); canvas.height = Math.round(cssH * dpr);
      // Pulled in (art pass) so the player and reveal props read on a phone: ~7.5 tiles wide at 375px.
      zoom = Math.max(1.5, Math.min(2.4, cssW / 340));
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(canvas);

    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', ' ', 'e', 'enter'].includes(k)) e.preventDefault();
      if (down) {
        if (k === 'e' || k === 'enter' || k === ' ') { interactRef.current++; return; }
        keys.add(k);
      } else keys.delete(k);
    };
    const kd = onKey(true), ku = onKey(false);
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
    const onBlur = () => keys.clear();
    window.addEventListener('blur', onBlur);

    const solidAt = (wx: number, wy: number): boolean => {
      const tx = Math.floor(wx / TILE), ty = Math.floor(wy / TILE);
      if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) return true;
      if (!isOpenGround(BASE_MAP[ty][tx])) return true;
      if (SOLID_DECOR.has(`${tx},${ty}`)) return true;
      for (const it of propsRef.current.townItems) {
        if (wx >= it.x * TILE + SOLID_OBJECT_PAD && wx <= (it.x + 1) * TILE - SOLID_OBJECT_PAD && wy >= it.y * TILE + 10 && wy <= (it.y + 1) * TILE) return true;
      }
      return false;
    };
    const canStand = (x: number, y: number) => !solidAt(x - 7, y - 2) && !solidAt(x + 7, y - 2) && !solidAt(x - 7, y - 10) && !solidAt(x + 7, y - 10);

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
      const p = propsRef.current;

      // input
      let dx = 0, dy = 0;
      if (!p.paused) {
        if (keys.has('arrowleft') || keys.has('a')) dx -= 1;
        if (keys.has('arrowright') || keys.has('d')) dx += 1;
        if (keys.has('arrowup') || keys.has('w')) dy -= 1;
        if (keys.has('arrowdown') || keys.has('s')) dy += 1;
        dx += touchRef.current.dx; dy += touchRef.current.dy;
      }
      const len = Math.hypot(dx, dy);
      player.moving = len > 0.01;
      if (player.moving) {
        dx /= len; dy /= len;
        const speed = 92;
        const nx = player.x + dx * speed * dt, ny = player.y + dy * speed * dt;
        if (canStand(nx, player.y)) player.x = nx;
        if (canStand(player.x, ny)) player.y = ny;
        if (dx !== 0) player.facing = dx > 0 ? 1 : -1;
        player.phase += dt * 10;
        if (p.soundOn && Math.sin(player.phase) > 0.95) playFootstep();
      }

      // nearest interactable
      let best: CanvasTownItem | null = null, bestD = 1e9;
      for (const it of p.townItems) {
        const cx = (it.x + 0.5) * TILE, cy = (it.y + 0.7) * TILE;
        const d = Math.hypot(cx - player.x, cy - (player.y - 8));
        if (d < 46 && d < bestD) { best = it; bestD = d; }
      }
      if ((best?.id ?? null) !== nearId) { nearId = best?.id ?? null; p.onNear(best); }
      if (interactRef.current > 0) {
        interactRef.current = 0;
        if (best && !p.paused) p.onInteract(best);
      }

      // particles
      if (p.particles !== particleKind) { particleKind = p.particles; particles = []; }
      const viewW = cssW / zoom, viewH = cssH / zoom;
      const camX = clamp(player.x - viewW / 2, 0, Math.max(0, MAP_W * TILE - viewW));
      const camY = clamp(player.y - viewH / 2, 0, Math.max(0, MAP_H * TILE - viewH));
      if (particleKind) {
        const want = Math.min(40, Math.round((viewW * viewH) / 9000));
        while (particles.length < want) particles.push(spawnParticle(particleKind, camX, camY, viewW, viewH, true));
        for (let i = particles.length - 1; i >= 0; i--) {
          const q = particles[i];
          q.x += q.vx * dt + Math.sin(t * 1.3 + q.seed) * 8 * dt; q.y += q.vy * dt; q.life -= dt;
          if (q.life <= 0 || q.x < camX - 20 || q.x > camX + viewW + 20 || q.y < camY - 30 || q.y > camY + viewH + 30) particles[i] = spawnParticle(particleKind, camX, camY, viewW, viewH, false);
        }
      }

      // ── draw ──
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#0a0a0f'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, -camX * dpr * zoom, -camY * dpr * zoom);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(base, 0, 0, base.width, base.height, 0, 0, MAP_W * TILE, MAP_H * TILE);
      drawWaterShimmer(ctx, t, !!art);
      if (!art) drawFountainWater(ctx, t);

      const inView = (x: number, y: number, pad = 120) => x > camX - pad && x < camX + viewW + pad && y > camY - pad && y < camY + viewH + pad;
      // painter's order: everything upright sorted by its ground contact point
      const drawables: Array<{ y: number; draw: () => void }> = [];
      const a = art;
      if (a) {
        for (const tr of trees) {
          const img = a.sprites[tr.sprite]; if (!img || !inView(tr.cx, tr.baseY)) continue;
          drawables.push({ y: tr.baseY, draw: () => { shadow(ctx, tr.cx, tr.baseY, tr.w * 0.35); drawSprite(ctx, img, tr.cx, tr.baseY, tr.w); } });
        }
        for (const d of DECOR) {
          if (d.decal) continue;
          const img = a.sprites[d.sprite]; if (!img) continue;
          const cx = (d.x + 0.5) * TILE, baseY = (d.y + 1) * TILE - 2;
          if (!inView(cx, baseY)) continue;
          drawables.push({ y: baseY, draw: () => { shadow(ctx, cx, baseY, d.w * TILE * 0.4); drawSprite(ctx, img, cx, baseY, d.w * TILE); } });
        }
        for (const h of houses) {
          const img = a.sprites[h.sprite]; if (!img) continue;
          const cx = (h.x + 1.5) * TILE, baseY = (h.y + 3) * TILE + 2;
          if (!inView(cx, baseY, 160)) continue;
          const lit = h.isWorkshop && p.workshopActive;
          drawables.push({ y: baseY, draw: () => { const hh = drawSprite(ctx, img, cx, baseY, 3.6 * TILE); if (lit) drawWorkshopLights(ctx, cx, baseY, 3.6 * TILE, hh, t); } });
        }
        const fountain = a.sprites.fountain;
        if (fountain) drawables.push({ y: 12 * TILE, draw: () => { drawSprite(ctx, fountain, 16 * TILE, 12 * TILE + 2, 2.9 * TILE); drawFountainRipples(ctx, t); } });
      }
      for (const it of p.townItems) {
        const cx = (it.x + 0.5) * TILE, baseY = (it.y + 1) * TILE;
        if (!inView(cx, baseY)) continue;
        const packImg = a ? (it.sprite === 'recordPlayer' ? a.sprites.recordPlayer : it.sprite === 'signpost' ? a.sprites.signpost : undefined) : undefined;
        drawables.push({
          y: baseY,
          draw: () => packImg
            ? drawPackObject(ctx, packImg, cx, baseY, it.sprite === 'recordPlayer' ? 1.15 * TILE : 1.1 * TILE, t, !it.discovered, it.id === nearId, it.id === p.activeItemId && it.sprite === 'recordPlayer')
            : drawObject(ctx, it.sprite, it.x * TILE, it.y * TILE, t, !it.discovered, it.id === nearId),
        });
      }
      drawables.push({ y: player.y, draw: () => drawAvatar(ctx, player.x, player.y, player.facing, player.moving ? player.phase : 0, headReady ? head : null, PALETTE[p.avatarId] ?? PALETTE.a01, p.accessories, t) });
      drawables.sort((x, y) => x.y - y.y).forEach(d => d.draw());

      // light pass: lamp glows (soft, additive) after everything upright
      if (a) {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        for (const d of DECOR) {
          if (!d.glow) continue;
          const img = a.sprites[d.sprite]; if (!img) continue;
          const cx = (d.x + 0.5) * TILE, baseY = (d.y + 1) * TILE - 2;
          if (!inView(cx, baseY)) continue;
          const hh = d.w * TILE * (img.naturalHeight / img.naturalWidth);
          const gy = baseY - hh * 0.82, r = 30 + Math.sin(t * 2 + d.x) * 1.5;
          const g = ctx.createRadialGradient(cx, gy, 2, cx, gy, r);
          g.addColorStop(0, 'rgba(255, 190, 90, 0.35)'); g.addColorStop(1, 'rgba(255, 160, 60, 0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, gy, r, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }

      if (particleKind) drawParticles(ctx, particles, particleKind, t);
      if (p.night) { ctx.fillStyle = a ? 'rgba(10, 12, 40, 0.16)' : 'rgba(10, 12, 40, 0.28)'; ctx.fillRect(camX, camY, viewW, viewH); }

      // off-screen hint: arrow toward the nearest undiscovered object
      const pending = p.townItems.filter(i => !i.discovered);
      if (pending.length) {
        let target = pending[0], td = 1e9;
        for (const it of pending) { const d = Math.hypot((it.x + 0.5) * TILE - player.x, (it.y + 0.5) * TILE - player.y); if (d < td) { td = d; target = it; } }
        const tx = (target.x + 0.5) * TILE, ty = (target.y + 0.5) * TILE;
        const onScreen = tx > camX + 16 && tx < camX + viewW - 16 && ty > camY + 16 && ty < camY + viewH - 16;
        if (!onScreen) {
          const ang = Math.atan2(ty - (camY + viewH / 2), tx - (camX + viewW / 2));
          const ex = clamp(camX + viewW / 2 + Math.cos(ang) * viewW * 0.45, camX + 18, camX + viewW - 18);
          const ey = clamp(camY + viewH / 2 + Math.sin(ang) * viewH * 0.45, camY + 18, camY + viewH - 18);
          ctx.save(); ctx.translate(ex, ey); ctx.rotate(ang);
          const pulse = 0.75 + 0.25 * Math.sin(t * 5);
          ctx.fillStyle = `rgba(251, 191, 36, ${pulse})`;
          ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-6, -7); ctx.lineTo(-3, 0); ctx.lineTo(-6, 7); ctx.closePath(); ctx.fill();
          ctx.restore();
        }
      }

      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf); ro.disconnect();
      window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', onBlur);
    };
    // The loop reads live props through propsRef; only the avatar identity needs a restart.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.avatarId]);

  // ── touch controls ──
  const press = (dx: number, dy: number) => (e: React.PointerEvent) => { e.preventDefault(); (e.target as Element).setPointerCapture?.(e.pointerId); touchRef.current = { dx, dy }; };
  const release = (e: React.PointerEvent) => { e.preventDefault(); touchRef.current = { dx: 0, dy: 0 }; };
  const dpadBtn = (label: string, dx: number, dy: number, style: React.CSSProperties) => (
    <button type="button" aria-label={label} onPointerDown={press(dx, dy)} onPointerUp={release} onPointerCancel={release} onPointerLeave={release}
      style={{ position: 'absolute', width: 48, height: 48, borderRadius: 12, border: '1px solid rgba(255,255,255,0.18)', background: 'rgba(17,17,24,0.72)', color: '#e8e8f0', fontSize: 18, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', ...style }}>{label}</button>
  );

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block', touchAction: 'none' }} tabIndex={0} aria-label="Your town" />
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

// ── helpers ───────────────────────────────────────────────────────────────────────────────────

function clamp(v: number, lo: number, hi: number): number { return v < lo ? lo : v > hi ? hi : v; }

function shadow(ctx: CanvasRenderingContext2D, cx: number, baseY: number, rx: number): void {
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(cx, baseY, rx, Math.max(3, rx * 0.3), 0, 0, Math.PI * 2); ctx.fill();
}

/** Trees on the map's '#' tiles: teal (big) along the outer edge, gold inside. Sorted by trunk base. */
function treeSpots(): Array<{ sprite: 'treeTeal' | 'treeGold'; cx: number; baseY: number; w: number }> {
  const out: Array<{ sprite: 'treeTeal' | 'treeGold'; cx: number; baseY: number; w: number }> = [];
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    if (BASE_MAP[y][x] !== '#') continue;
    const border = x === 0 || y === 0 || x === MAP_W - 1 || y === MAP_H - 1;
    if (border) {
      // every other border tile, so canopies overlap into a hedge without 100 draws
      if (((x === 0 || x === MAP_W - 1) ? y : x) % 2 === 1) continue;
      const cx = (x + 0.5) * TILE + (x === 0 ? -4 : x === MAP_W - 1 ? 4 : 0);
      out.push({ sprite: 'treeTeal', cx, baseY: (y + 1) * TILE + (y === 0 ? 10 : 0), w: 2.6 * TILE });
    } else {
      out.push({ sprite: 'treeGold', cx: (x + 0.5) * TILE, baseY: (y + 1) * TILE, w: 2.2 * TILE });
    }
  }
  return out;
}

interface Particle { x: number; y: number; vx: number; vy: number; life: number; seed: number }

function spawnParticle(kind: ParticleKind, camX: number, camY: number, w: number, h: number, anywhere: boolean): Particle {
  const rising = kind === 'steam' || kind === 'embers' || kind === 'bubbles' || kind === 'sparkles' || kind === 'notes' || kind === 'fireflies';
  const x = camX + Math.random() * w;
  const y = anywhere ? camY + Math.random() * h : rising ? camY + h + 10 : camY - 10;
  const base = kind === 'fireflies' ? 0 : rising ? -14 : 16;
  return { x, y, vx: (Math.random() - 0.5) * 10 + (kind === 'leaves' || kind === 'pages' ? 18 : 0), vy: base * (0.6 + Math.random() * 0.8), life: 4 + Math.random() * 6, seed: Math.random() * 10 };
}

function drawParticles(ctx: CanvasRenderingContext2D, ps: Particle[], kind: ParticleKind, t: number): void {
  for (const q of ps) {
    const a = clamp(q.life, 0, 1);
    ctx.save(); ctx.globalAlpha = 0.85 * a; ctx.translate(q.x, q.y);
    switch (kind) {
      case 'notes': ctx.fillStyle = '#c4b5fd'; ctx.font = '11px serif'; ctx.fillText(q.seed > 5 ? '♪' : '♫', 0, 0); break;
      case 'petals': ctx.fillStyle = q.seed > 5 ? '#f9a8d4' : '#fbcfe8'; ctx.rotate(t + q.seed); ctx.beginPath(); ctx.ellipse(0, 0, 3, 1.8, 0, 0, Math.PI * 2); ctx.fill(); break;
      case 'steam': ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.arc(0, 0, 3 + (1 - a) * 4, 0, Math.PI * 2); ctx.fill(); break;
      case 'paint': ctx.fillStyle = ['#f472b6', '#60a5fa', '#fbbf24', '#34d399'][Math.floor(q.seed) % 4]; ctx.beginPath(); ctx.arc(0, 0, 2.2, 0, Math.PI * 2); ctx.fill(); break;
      case 'pages': ctx.fillStyle = '#fef3c7'; ctx.rotate(Math.sin(t + q.seed)); ctx.fillRect(-3, -2, 6, 4); break;
      case 'sparkles': ctx.fillStyle = '#fde68a'; ctx.rotate(t * 2 + q.seed); ctx.fillRect(-2.5, -0.6, 5, 1.2); ctx.fillRect(-0.6, -2.5, 1.2, 5); break;
      case 'leaves': ctx.fillStyle = q.seed > 5 ? '#d97706' : '#84cc16'; ctx.rotate(t * 1.5 + q.seed); ctx.beginPath(); ctx.ellipse(0, 0, 3.5, 2, 0, 0, Math.PI * 2); ctx.fill(); break;
      case 'embers': ctx.fillStyle = q.seed > 5 ? '#fb923c' : '#fde047'; ctx.beginPath(); ctx.arc(0, 0, 1.6, 0, Math.PI * 2); ctx.fill(); break;
      case 'bubbles': ctx.strokeStyle = 'rgba(165,243,252,0.8)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, 2 + (q.seed % 3), 0, Math.PI * 2); ctx.stroke(); break;
      case 'confetti': ctx.fillStyle = ['#f472b6', '#60a5fa', '#fbbf24', '#34d399', '#c4b5fd'][Math.floor(q.seed) % 5]; ctx.rotate(t * 3 + q.seed); ctx.fillRect(-2.5, -1.2, 5, 2.4); break;
      case 'stars': ctx.fillStyle = '#fef9c3'; { const s = 1.2 + Math.sin(t * 4 + q.seed) * 0.6; ctx.beginPath(); ctx.arc(0, 0, s, 0, Math.PI * 2); ctx.fill(); } break;
      case 'fireflies': { const g = 0.4 + 0.6 * Math.max(0, Math.sin(t * 2.5 + q.seed * 3)); ctx.fillStyle = `rgba(190, 242, 100, ${g})`; ctx.beginPath(); ctx.arc(0, 0, 1.8, 0, Math.PI * 2); ctx.fill(); } break;
    }
    ctx.restore();
  }
}

// ── base map (rendered once, at 2× for crispness under zoom) ──────────────────────────────────

function renderBaseMap(art: ArtImages | null): HTMLCanvasElement {
  const S = 2;
  const c = document.createElement('canvas'); c.width = MAP_W * TILE * S; c.height = MAP_H * TILE * S;
  const g = c.getContext('2d')!; g.scale(S, S);
  if (art && art.terrain.grass && art.terrain.path && art.terrain.plaza && art.terrain.water) {
    // textures: one 512px texture covers a 4×4 tile block (128px of texture per tile)
    for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
      const tex = art.terrain[terrainFor(BASE_MAP[y][x])]!;
      const cell = tex.naturalWidth / 4;
      g.drawImage(tex, (x % 4) * cell, (y % 4) * cell, cell, cell, x * TILE, y * TILE, TILE, TILE);
    }
    // soft plaza edge + water shoreline
    for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
      const ch = BASE_MAP[y][x];
      if (ch === '~') {
        g.fillStyle = 'rgba(160, 230, 255, 0.45)';
        if (BASE_MAP[y - 1]?.[x] !== '~') g.fillRect(x * TILE, y * TILE, TILE, 2);
        if (BASE_MAP[y][x - 1] !== '~') g.fillRect(x * TILE, y * TILE, 2, TILE);
        if (BASE_MAP[y][x + 1] !== '~') g.fillRect(x * TILE + TILE - 2, y * TILE, 2, TILE);
        if (BASE_MAP[y + 1]?.[x] !== '~') g.fillRect(x * TILE, y * TILE + TILE - 2, TILE, 2);
      }
      if (ch === 'P' || ch === 'F') {
        g.fillStyle = 'rgba(255,255,255,0.05)';
        if (BASE_MAP[y - 1]?.[x] === '.') g.fillRect(x * TILE, y * TILE, TILE, 1.5);
        if (BASE_MAP[y + 1]?.[x] === '.') g.fillRect(x * TILE, y * TILE + TILE - 1.5, TILE, 1.5);
      }
    }
    // walkable decals (puddles) live in the base layer: under everything that moves
    for (const d of DECOR) {
      if (!d.decal) continue;
      const img = art.sprites[d.sprite]; if (!img) continue;
      const w = d.w * TILE, h = w * (img.naturalHeight / img.naturalWidth);
      g.globalAlpha = 0.85;
      g.drawImage(img, (d.x + 0.5) * TILE - w / 2, (d.y + 1) * TILE - h, w, h);
      g.globalAlpha = 1;
    }
    return c;
  }

  // ── procedural fallback (before the art pack has loaded) ──
  const rnd = seeded(7);
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    const ch = BASE_MAP[y][x]; const px = x * TILE, py = y * TILE;
    switch (ch) {
      case '.': case '#':
        g.fillStyle = (x + y) % 2 ? '#3f7d3a' : '#427f3d'; g.fillRect(px, py, TILE, TILE);
        for (let i = 0; i < 3; i++) { const tx = px + rnd() * 28 + 2, ty = py + rnd() * 28 + 2; g.strokeStyle = '#5a9a4a'; g.lineWidth = 1; g.beginPath(); g.moveTo(tx, ty + 3); g.lineTo(tx + 1.5, ty); g.lineTo(tx + 3, ty + 3); g.stroke(); }
        break;
      case '=':
        g.fillStyle = '#b89a6a'; g.fillRect(px, py, TILE, TILE);
        g.fillStyle = '#c9ad7e'; for (let i = 0; i < 4; i++) g.fillRect(px + rnd() * 26, py + rnd() * 26, 5, 3);
        break;
      case 'P':
        g.fillStyle = (x + y) % 2 ? '#8e8aa3' : '#9a96ae'; g.fillRect(px, py, TILE, TILE);
        g.strokeStyle = 'rgba(0,0,0,0.12)'; g.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
        break;
      case 'F': g.fillStyle = '#9a96ae'; g.fillRect(px, py, TILE, TILE); break;
      case '~': g.fillStyle = '#2d6fb5'; g.fillRect(px, py, TILE, TILE); break;
      case 'H': g.fillStyle = '#3f7d3a'; g.fillRect(px, py, TILE, TILE); break;
    }
  }
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) if (BASE_MAP[y][x] === '~') {
    g.fillStyle = '#5aa0dd';
    if (BASE_MAP[y - 1]?.[x] !== '~') g.fillRect(x * TILE, y * TILE, TILE, 3);
    if (BASE_MAP[y][x - 1] !== '~') g.fillRect(x * TILE, y * TILE, 3, TILE);
  }
  const fx = 15 * TILE, fy = 9 * TILE;
  g.fillStyle = '#6b6785'; g.beginPath(); g.ellipse(fx + TILE, fy + TILE * 1.5, 34, 26, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#3b82c4'; g.beginPath(); g.ellipse(fx + TILE, fy + TILE * 1.5, 27, 20, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#8f8ba8'; g.beginPath(); g.ellipse(fx + TILE, fy + TILE * 1.3, 9, 6, 0, 0, Math.PI * 2); g.fill();
  g.fillRect(fx + TILE - 3, fy + TILE * 0.7, 6, 20);
  const roofs = ['#b4452f', '#2f5fb4', '#8a5bb8', '#c2812a', '#3a8a6a', '#b43f72', '#4d6fb0', '#9c6b3c'];
  houseOrigins().forEach((h, i) => {
    const x = h.x * TILE, y = h.y * TILE, w = TILE * 3, hh = TILE * 3;
    g.fillStyle = '#e8dcc4'; g.fillRect(x + 4, y + 30, w - 8, hh - 32);
    g.fillStyle = roofs[i % roofs.length]; g.beginPath(); g.moveTo(x - 2, y + 34); g.lineTo(x + w / 2, y + 4); g.lineTo(x + w + 2, y + 34); g.closePath(); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(x + 4, y + 30, w - 8, 4);
    g.fillStyle = '#5b3a1e'; g.fillRect(x + w / 2 - 7, y + hh - 24, 14, 22);
    g.fillStyle = '#fde68a'; g.fillRect(x + 12, y + 44, 12, 12); g.fillRect(x + w - 24, y + 44, 12, 12);
  });
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) if (BASE_MAP[y][x] === '#') {
    const px = x * TILE + 16, py = y * TILE + 22;
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.beginPath(); g.ellipse(px, py + 8, 11, 4, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#5b3a1e'; g.fillRect(px - 2, py - 2, 4, 10);
    g.fillStyle = (x * 7 + y * 3) % 3 ? '#2f6b2a' : '#3a7f34'; g.beginPath(); g.arc(px, py - 8, 13, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#4c9a44'; g.beginPath(); g.arc(px - 4, py - 12, 7, 0, Math.PI * 2); g.fill();
  }
  return c;
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function drawWaterShimmer(ctx: CanvasRenderingContext2D, t: number, subtle: boolean): void {
  ctx.strokeStyle = subtle ? 'rgba(200,240,255,0.18)' : 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1;
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) if (BASE_MAP[y][x] === '~') {
    const ox = x * TILE + 6 + ((Math.sin(t * 1.2 + x * 1.7 + y) + 1) * 8);
    const oy = y * TILE + 10 + ((y * 5 + x * 3) % 12);
    ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ox + 8, oy); ctx.stroke();
  }
}

function drawFountainWater(ctx: CanvasRenderingContext2D, t: number): void {
  const cx = 16 * TILE, cy = 10 * TILE + 6;
  ctx.strokeStyle = 'rgba(190,230,255,0.9)'; ctx.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + t * 0.6;
    const r = 8 + ((t * 20 + i * 7) % 14);
    ctx.beginPath(); ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.6 + 8, 1.5, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.quadraticCurveTo(cx - 8, cy - 14, cx - 14, cy + 6); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.quadraticCurveTo(cx + 8, cy - 14, cx + 14, cy + 6); ctx.stroke();
}

/** Subtle expanding rings on the art fountain's lower basin. */
function drawFountainRipples(ctx: CanvasRenderingContext2D, t: number): void {
  const cx = 16 * TILE, cy = 11.45 * TILE;
  for (let i = 0; i < 3; i++) {
    const ph = ((t * 0.5) + i / 3) % 1;
    ctx.strokeStyle = `rgba(180, 240, 255, ${0.35 * (1 - ph)})`; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(cx, cy, 12 + ph * 26, 4 + ph * 8, 0, 0, Math.PI * 2); ctx.stroke();
  }
}

/** Workshop activation: amber glow in the dark upper windows + a warm pool at the entrance. */
function drawWorkshopLights(ctx: CanvasRenderingContext2D, cx: number, baseY: number, w: number, h: number, t: number): void {
  const flicker = 0.85 + 0.15 * Math.sin(t * 3.1) * Math.sin(t * 7.3);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const fx of [-0.33, 0.33]) {
    const wx = cx + fx * w, wy = baseY - h * 0.6;
    const g = ctx.createRadialGradient(wx, wy, 1, wx, wy, w * 0.14);
    g.addColorStop(0, `rgba(255, 180, 70, ${0.55 * flicker})`); g.addColorStop(1, 'rgba(255, 150, 40, 0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(wx, wy, w * 0.14, 0, Math.PI * 2); ctx.fill();
  }
  const pool = ctx.createRadialGradient(cx, baseY + 4, 2, cx, baseY + 4, w * 0.4);
  pool.addColorStop(0, `rgba(255, 190, 90, ${0.32 * flicker})`); pool.addColorStop(1, 'rgba(255, 160, 60, 0)');
  ctx.fillStyle = pool; ctx.beginPath(); ctx.ellipse(cx, baseY + 4, w * 0.4, w * 0.16, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** A catalog object drawn with a pack sprite (record player, signpost) + the shared new/near cues. */
function drawPackObject(ctx: CanvasRenderingContext2D, img: HTMLImageElement, cx: number, baseY: number, w: number, t: number, isNew: boolean, near: boolean, playing: boolean): void {
  shadow(ctx, cx, baseY - 2, w * 0.45);
  if (isNew || near) {
    const pulse = 0.35 + 0.25 * Math.sin(t * 4);
    ctx.strokeStyle = isNew ? `rgba(251,191,36,${pulse + 0.2})` : `rgba(255,255,255,${pulse})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(cx, baseY - 2, w * 0.55 + Math.sin(t * 4) * 1.5, 6, 0, 0, Math.PI * 2); ctx.stroke();
  }
  const h = drawSprite(ctx, img, cx, baseY, w);
  if (playing) {
    // a small animated "playing" indicator: pulsing amber dot + rising notes
    const g = 0.6 + 0.4 * Math.sin(t * 6);
    ctx.fillStyle = `rgba(255, 190, 90, ${g})`; ctx.beginPath(); ctx.arc(cx + w * 0.3, baseY - h * 0.55, 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fde68a'; ctx.font = '10px serif';
    for (let i = 0; i < 3; i++) { const ph = ((t * 0.6) + i / 3) % 1; ctx.globalAlpha = 1 - ph; ctx.fillText(i % 2 ? '♪' : '♫', cx - 6 + i * 6 + Math.sin(t * 2 + i) * 3, baseY - h - 4 - ph * 22); }
    ctx.globalAlpha = 1;
  }
  if (isNew) {
    const by = Math.sin(t * 3) * 2;
    ctx.fillStyle = '#fbbf24'; rr(ctx, cx - 5, baseY - h - 20 + by, 10, 12, 3); ctx.beginPath(); ctx.moveTo(cx - 2, baseY - h - 8 + by); ctx.lineTo(cx + 2, baseY - h - 8 + by); ctx.lineTo(cx, baseY - h - 4 + by); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#111'; ctx.font = 'bold 10px sans-serif'; ctx.fillText('!', cx - 1.7, baseY - h - 10.5 + by);
  }
}

// ── avatar ────────────────────────────────────────────────────────────────────────────────────

function drawAvatar(ctx: CanvasRenderingContext2D, x: number, y: number, facing: number, phase: number, head: HTMLImageElement | null, pal: { body: string; trim: string; skin: string }, acc: AccessoryDraw[], t: number): void {
  const has = (a: AccessoryDraw) => acc.includes(a);
  const bob = phase ? Math.abs(Math.sin(phase)) * 2 : Math.sin(t * 2) * 0.6;
  const leg = phase ? Math.sin(phase) * 4 : 0;
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(0, 1, 11, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.scale(facing, 1); ctx.translate(0, -bob);

  // behind-body accessories
  if (has('starCloak')) { ctx.fillStyle = '#1e1b4b'; ctx.beginPath(); ctx.moveTo(-9, -24); ctx.lineTo(9, -24); ctx.lineTo(13, 2); ctx.lineTo(-13, 2); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#fde68a'; [[-6, -14], [3, -8], [-2, -3], [7, -18]].forEach(([sx, sy]) => ctx.fillRect(sx, sy, 1.5, 1.5)); }
  if (has('backpack')) { ctx.fillStyle = '#7c3f1d'; rr(ctx, -13, -22, 9, 14, 3); ctx.fillStyle = '#fbbf24'; ctx.fillRect(-11, -18, 5, 2); }
  if (has('bookBag')) { ctx.fillStyle = '#92400e'; rr(ctx, -13, -16, 9, 11, 2); ctx.fillStyle = '#fde68a'; ctx.fillRect(-12, -13, 7, 1.5); }
  if (has('guitar')) { ctx.save(); ctx.rotate(-0.6); ctx.fillStyle = '#b45309'; ctx.beginPath(); ctx.ellipse(-10, -10, 6, 8, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#78350f'; ctx.fillRect(-11, -30, 2.5, 22); ctx.restore(); }
  if (has('surfboard')) { ctx.save(); ctx.rotate(0.9); ctx.fillStyle = '#f472b6'; ctx.beginPath(); ctx.ellipse(-4, -14, 4, 16, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillRect(-4.5, -26, 1, 24); ctx.restore(); }

  // legs
  ctx.fillStyle = has('sneakers') ? '#f43f5e' : '#2b2b36';
  ctx.fillRect(-6 + leg * 0.5, -8, 5, 8); ctx.fillRect(1 - leg * 0.5, -8, 5, 8);
  if (has('sneakers')) { ctx.fillStyle = '#fff'; ctx.fillRect(-6 + leg * 0.5, -2, 5, 2); ctx.fillRect(1 - leg * 0.5, -2, 5, 2); }
  // body
  ctx.fillStyle = pal.body; rr(ctx, -8, -24, 16, 17, 4);
  ctx.fillStyle = pal.trim; ctx.fillRect(-1, -22, 2, 13);
  if (has('apron')) { ctx.fillStyle = '#f5f5f4'; rr(ctx, -6, -18, 12, 11, 2); ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 1; for (let i = -5; i < 6; i += 3) { ctx.beginPath(); ctx.moveTo(i, -18); ctx.lineTo(i, -7); ctx.stroke(); } }
  if (has('toolbelt')) { ctx.fillStyle = '#7c4a1d'; ctx.fillRect(-9, -11, 18, 3); ctx.fillStyle = '#9ca3af'; ctx.fillRect(4, -13, 3, 5); ctx.fillRect(-6, -13, 2, 4); }
  if (has('paintSplash')) { ['#f472b6', '#60a5fa', '#fbbf24'].forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(-5 + i * 4, -14 + (i % 2) * 4, 2, 0, Math.PI * 2); ctx.fill(); }); }
  if (has('quill')) { ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.moveTo(5, -22); ctx.lineTo(8, -30); ctx.lineTo(7, -20); ctx.closePath(); ctx.fill(); }
  if (has('notebook')) { ctx.fillStyle = '#f59e0b'; ctx.fillRect(2, -15, 5, 6); ctx.fillStyle = '#fff'; ctx.fillRect(3, -14, 3, 1); }
  if (has('sparkPin')) { const g = 0.6 + 0.4 * Math.sin(t * 4); ctx.fillStyle = `rgba(253,224,71,${g})`; ctx.beginPath(); ctx.arc(-4, -19, 2.2, 0, Math.PI * 2); ctx.fill(); }
  if (has('gamepad')) { ctx.fillStyle = '#4b5563'; rr(ctx, -6, -20, 6, 3.5, 1.5); ctx.fillStyle = '#f43f5e'; ctx.fillRect(-2, -19.5, 1, 1); ctx.fillStyle = '#60a5fa'; ctx.fillRect(-5, -19.5, 1, 1); }
  if (has('compass')) { ctx.strokeStyle = '#78350f'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(0, -16); ctx.stroke(); ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.arc(0, -14, 3, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#b91c1c'; ctx.fillRect(-0.5, -16.5, 1, 2.5); }
  if (has('telescope')) { ctx.fillStyle = '#b45309'; ctx.fillRect(4, -14, 3, 7); ctx.fillStyle = '#fbbf24'; ctx.fillRect(4, -15, 3, 1.5); }
  if (has('bracelet')) { ['#f472b6', '#60a5fa', '#fbbf24'].forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(8, -14 + i, 3, 1); }); }
  if (has('lantern')) { ctx.fillStyle = '#374151'; ctx.fillRect(10, -18, 4, 6); const g = 0.7 + 0.3 * Math.sin(t * 6); ctx.fillStyle = `rgba(253,224,71,${g})`; ctx.fillRect(11, -17, 2, 4); }
  if (has('basket')) { ctx.fillStyle = '#b45309'; rr(ctx, 8, -14, 8, 6, 2); ctx.fillStyle = '#4ade80'; ctx.fillRect(10, -17, 2, 3); ctx.fillStyle = '#f472b6'; ctx.beginPath(); ctx.arc(13, -16, 1.5, 0, Math.PI * 2); ctx.fill(); }
  if (has('scarf')) { ctx.fillStyle = '#dc2626'; rr(ctx, -9, -25, 18, 4, 2); ctx.fillRect(4, -24, 4, 12); ctx.fillStyle = '#fbbf24'; ctx.fillRect(4, -16, 4, 1.5); }

  // head
  const hy = -34, hr = 11;
  ctx.save(); ctx.beginPath(); ctx.arc(0, hy, hr, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
  if (head) ctx.drawImage(head, -hr, hy - hr, hr * 2, hr * 2); else { ctx.fillStyle = pal.skin; ctx.fillRect(-hr, hy - hr, hr * 2, hr * 2); }
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, hy, hr, 0, Math.PI * 2); ctx.stroke();

  // head accessories (the brass headphones match the art pack's accessory: brown cups, brass band + amber ring)
  if (has('headphones')) {
    ctx.strokeStyle = '#d4a017'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(0, hy - 1, hr + 1.5, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    ctx.fillStyle = '#5b2e2e'; rr(ctx, -hr - 3.5, hy - 4.5, 5, 8, 2); rr(ctx, hr - 1.5, hy - 4.5, 5, 8, 2);
    ctx.strokeStyle = `rgba(255,190,90,${0.7 + 0.3 * Math.sin(t * 3)})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(-hr - 1, hy - 0.5, 1.6, 0, Math.PI * 2); ctx.moveTo(hr + 2.6, hy - 0.5); ctx.arc(hr + 1, hy - 0.5, 1.6, 0, Math.PI * 2); ctx.stroke();
  }
  if (has('chefHat')) { ctx.fillStyle = '#fff'; rr(ctx, -8, hy - hr - 3, 16, 5, 1); ctx.beginPath(); ctx.arc(-5, hy - hr - 7, 5, 0, Math.PI * 2); ctx.arc(1, hy - hr - 9, 6, 0, Math.PI * 2); ctx.arc(6, hy - hr - 6, 4.5, 0, Math.PI * 2); ctx.fill(); }
  if (has('flowerCrown')) { [-7, -3, 1, 5].forEach((fx, i) => { ctx.fillStyle = ['#f472b6', '#fde68a', '#a78bfa', '#f87171'][i]; ctx.beginPath(); ctx.arc(fx, hy - hr + 1, 2.2, 0, Math.PI * 2); ctx.fill(); }); ctx.strokeStyle = '#16a34a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, hy, hr - 1, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
  if (has('beret')) { ctx.fillStyle = '#7c2d12'; ctx.beginPath(); ctx.ellipse(-2, hy - hr + 1, 11, 4.5, -0.2, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#60a5fa'; ctx.fillRect(-6, hy - hr - 1, 2, 2); ctx.fillStyle = '#fbbf24'; ctx.fillRect(3, hy - hr, 2, 2); }
  if (has('sweatband')) { ctx.fillStyle = '#f43f5e'; ctx.fillRect(-hr + 1, hy - 6, hr * 2 - 2, 3); }
  if (has('glasses')) { ctx.strokeStyle = '#1f2937'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(-4, hy - 1, 3.2, 0, Math.PI * 2); ctx.moveTo(7.2, hy - 1); ctx.arc(4, hy - 1, 3.2, 0, Math.PI * 2); ctx.moveTo(-0.8, hy - 1); ctx.lineTo(0.8, hy - 1); ctx.stroke(); }
  if (has('goggles')) { ctx.fillStyle = '#374151'; rr(ctx, -9, hy - 10, 18, 5, 2); ctx.fillStyle = '#93c5fd'; ctx.fillRect(-7, hy - 9, 5, 3); ctx.fillRect(2, hy - 9, 5, 3); }
  if (has('snorkel')) { ctx.fillStyle = '#0ea5e9'; rr(ctx, -9, hy - 10, 18, 5, 2); ctx.fillStyle = '#e0f2fe'; ctx.fillRect(-7, hy - 9, 14, 3); ctx.strokeStyle = '#0ea5e9'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(9, hy - 8); ctx.lineTo(12, hy - 8); ctx.lineTo(12, hy - 18); ctx.stroke(); }
  if (has('crown')) { ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.moveTo(-8, hy - hr + 2); ctx.lineTo(-8, hy - hr - 5); ctx.lineTo(-4, hy - hr - 1); ctx.lineTo(0, hy - hr - 6); ctx.lineTo(4, hy - hr - 1); ctx.lineTo(8, hy - hr - 5); ctx.lineTo(8, hy - hr + 2); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r); ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath(); ctx.fill();
}

// ── town objects without pack art (procedural) ────────────────────────────────────────────────

function drawObject(ctx: CanvasRenderingContext2D, sprite: ObjectSprite, x: number, y: number, t: number, isNew: boolean, near: boolean): void {
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(16, 30, 13, 4, 0, 0, Math.PI * 2); ctx.fill();
  if (isNew || near) {
    const pulse = 0.35 + 0.25 * Math.sin(t * 4);
    ctx.strokeStyle = isNew ? `rgba(251,191,36,${pulse + 0.2})` : `rgba(255,255,255,${pulse})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(16, 30, 17 + Math.sin(t * 4) * 1.5, 6, 0, 0, Math.PI * 2); ctx.stroke();
  }
  const f = (c: string) => { ctx.fillStyle = c; };
  const s = (c: string, w = 1.5) => { ctx.strokeStyle = c; ctx.lineWidth = w; };
  switch (sprite) {
    case 'recordPlayer': f('#7c4a1d'); rr(ctx, 6, 18, 20, 12, 2); f('#4b2e12'); rr(ctx, 4, 12, 24, 8, 2); f('#111'); ctx.beginPath(); ctx.arc(14, 16, 6, 0, Math.PI * 2); ctx.fill(); f('#ef4444'); ctx.beginPath(); ctx.arc(14, 16, 2, 0, Math.PI * 2); ctx.fill(); s('#d1d5db'); ctx.beginPath(); ctx.moveTo(24, 10); ctx.lineTo(17, 15); ctx.stroke(); f('#d4a017'); ctx.beginPath(); ctx.moveTo(20, 4); ctx.lineTo(30, -2); ctx.lineTo(30, 10); ctx.closePath(); ctx.fill(); break;
    case 'bandstand': f('#9a6b3c'); rr(ctx, 2, 22, 28, 8, 2); f('#6b4423'); ctx.fillRect(4, 2, 3, 22); ctx.fillRect(25, 2, 3, 22); f('#b91c1c'); ctx.beginPath(); ctx.moveTo(0, 4); ctx.lineTo(16, -8); ctx.lineTo(32, 4); ctx.closePath(); ctx.fill(); f('#111'); ctx.beginPath(); ctx.arc(12, 18, 5, 0, Math.PI * 2); ctx.fill(); f('#374151'); rr(ctx, 19, 12, 8, 10, 1); f('#fbbf24'); ctx.fillRect(21, 15, 4, 1.5); break;
    case 'foodCart': f('#b91c1c'); rr(ctx, 0, 0, 32, 7, 2); f('#fff'); for (let i = 2; i < 32; i += 8) ctx.fillRect(i, 0, 4, 7); f('#fbbf24'); rr(ctx, 4, 12, 24, 14, 2); f('#374151'); ctx.beginPath(); ctx.arc(9, 29, 3, 0, Math.PI * 2); ctx.arc(23, 29, 3, 0, Math.PI * 2); ctx.fill(); f('#78350f'); ctx.fillRect(3, 7, 2, 6); ctx.fillRect(27, 7, 2, 6); f('#fff'); ctx.globalAlpha = 0.5 + 0.3 * Math.sin(t * 3); ctx.beginPath(); ctx.arc(16, 6 - (t * 10 % 8), 2.5, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; break;
    case 'bakery': f('#9a3412'); rr(ctx, 3, 8, 26, 22, 2); f('#c2410c'); for (let yy = 10; yy < 30; yy += 5) for (let xx = 4; xx < 28; xx += 7) ctx.fillRect(xx + (yy % 10 ? 3 : 0), yy, 5, 3); f('#111'); rr(ctx, 10, 14, 12, 9, 4); f('#f97316'); ctx.globalAlpha = 0.6 + 0.3 * Math.sin(t * 5); rr(ctx, 12, 17, 8, 5, 2); ctx.globalAlpha = 1; f('#fde68a'); rr(ctx, 6, 2, 20, 5, 2); break;
    case 'flowerBed': f('#7c4a1d'); rr(ctx, 1, 14, 30, 14, 3); f('#4ade80'); rr(ctx, 3, 16, 26, 10, 2); [[7, 18, '#f472b6'], [14, 16, '#fde68a'], [21, 19, '#a78bfa'], [26, 16, '#f87171'], [10, 23, '#fb923c']].forEach(([fx, fy, c]) => { f(c as string); ctx.beginPath(); ctx.arc(fx as number, (fy as number) + Math.sin(t * 2 + (fx as number)) * 0.7, 2.6, 0, Math.PI * 2); ctx.fill(); }); f('#8a7a66'); rr(ctx, 6, 4, 20, 5, 1); ctx.fillRect(8, 9, 2, 5); ctx.fillRect(22, 9, 2, 5); break;
    case 'greenhouse': f('rgba(165,243,252,0.55)'); ctx.beginPath(); ctx.moveTo(2, 12); ctx.lineTo(16, 0); ctx.lineTo(30, 12); ctx.lineTo(30, 30); ctx.lineTo(2, 30); ctx.closePath(); ctx.fill(); s('#e5e7eb', 1); ctx.stroke(); ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(16, 30); ctx.moveTo(2, 20); ctx.lineTo(30, 20); ctx.stroke(); f('#22c55e'); ctx.beginPath(); ctx.arc(9, 24, 4, 0, Math.PI * 2); ctx.arc(22, 23, 5, 0, Math.PI * 2); ctx.fill(); f('#f472b6'); ctx.beginPath(); ctx.arc(22, 20, 1.5, 0, Math.PI * 2); ctx.fill(); break;
    case 'easel': s('#7c4a1d', 2); ctx.beginPath(); ctx.moveTo(8, 30); ctx.lineTo(14, 2); ctx.moveTo(24, 30); ctx.lineTo(18, 2); ctx.moveTo(16, 10); ctx.lineTo(16, 30); ctx.stroke(); f('#fff'); ctx.fillRect(6, 6, 20, 16); f('#60a5fa'); ctx.fillRect(9, 9, 8, 5); f('#f472b6'); ctx.beginPath(); ctx.arc(20, 16, 3, 0, Math.PI * 2); ctx.fill(); f('#fbbf24'); ctx.fillRect(10, 16, 6, 3); break;
    case 'mural': f('#9ca3af'); ctx.fillRect(0, 4, 32, 26); f('#6b7280'); for (let yy = 6; yy < 30; yy += 6) for (let xx = 1; xx < 31; xx += 8) ctx.fillRect(xx + (yy % 12 ? 4 : 0), yy, 7, 5); ['#f472b6', '#60a5fa', '#fbbf24', '#34d399'].forEach((c, i) => { f(c); ctx.beginPath(); ctx.arc(7 + i * 6, 14 + Math.sin(i) * 4, 4, 0, Math.PI * 2); ctx.fill(); }); f('#fff'); ctx.fillRect(4, 22, 12, 2); break;
    case 'writingDesk': f('#374151'); ctx.fillRect(27, 0, 2, 30); f('#fde68a'); ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.arc(28, 1, 4, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 0.18; ctx.beginPath(); ctx.moveTo(28, 2); ctx.lineTo(12, 30); ctx.lineTo(32, 30); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1; f('#7c4a1d'); rr(ctx, 2, 16, 22, 5, 1); ctx.fillRect(4, 21, 3, 9); ctx.fillRect(19, 21, 3, 9); f('#111'); rr(ctx, 6, 9, 12, 7, 2); f('#fff'); ctx.fillRect(8, 6, 8, 4); break;
    case 'mailbox': f('#374151'); ctx.fillRect(14, 14, 4, 16); f('#dc2626'); rr(ctx, 7, 2, 18, 13, 5); f('#111'); ctx.fillRect(10, 7, 12, 2); f('#fff'); ctx.fillRect(12, 10, 8, 1.5); break;
    case 'stretchBars': s('#9ca3af', 3); ctx.beginPath(); ctx.moveTo(5, 30); ctx.lineTo(5, 4); ctx.lineTo(27, 4); ctx.lineTo(27, 30); ctx.moveTo(5, 16); ctx.lineTo(27, 16); ctx.stroke(); f('#2563eb'); rr(ctx, 2, 26, 28, 4, 1); f('#f43f5e'); ctx.fillRect(25, 8, 3, 5); break;
    case 'hoop': f('#374151'); ctx.fillRect(15, 6, 3, 24); f('#fff'); ctx.fillRect(8, -2, 17, 11); f('#ef4444'); ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 1.5; ctx.strokeRect(12, 1, 9, 6); s('#f97316', 2); ctx.beginPath(); ctx.ellipse(12, 9, 6, 2, 0, 0, Math.PI * 2); ctx.stroke(); s('#fff', 1); for (let i = -4; i <= 4; i += 2) { ctx.beginPath(); ctx.moveTo(12 + i, 10); ctx.lineTo(12 + i * 0.5, 16); ctx.stroke(); } f('#f97316'); ctx.beginPath(); ctx.arc(26, 26 - Math.abs(Math.sin(t * 4)) * 10, 3.5, 0, Math.PI * 2); ctx.fill(); break;
    case 'bookNook': f('#7c4a1d'); ctx.fillRect(14, 18, 4, 12); f('#1d4ed8'); rr(ctx, 5, 2, 22, 17, 2); f('#b91c1c'); ctx.beginPath(); ctx.moveTo(3, 4); ctx.lineTo(16, -4); ctx.lineTo(29, 4); ctx.closePath(); ctx.fill(); f('rgba(255,255,255,0.85)'); ctx.fillRect(8, 6, 16, 11); ['#f87171', '#fbbf24', '#34d399', '#a78bfa', '#60a5fa'].forEach((c, i) => { f(c); ctx.fillRect(9 + i * 3, 8 + (i % 2), 2.2, 8 - (i % 2)); }); break;
    case 'readingBench': f('#374151'); ctx.fillRect(27, 0, 2, 30); f('#fde68a'); ctx.beginPath(); ctx.arc(28, 1, 3.5, 0, Math.PI * 2); ctx.fill(); f('#7c4a1d'); rr(ctx, 2, 16, 22, 5, 1); rr(ctx, 2, 8, 22, 5, 1); ctx.fillRect(4, 21, 3, 9); ctx.fillRect(19, 21, 3, 9); ctx.fillRect(4, 10, 3, 8); ctx.fillRect(19, 10, 3, 8); f('#60a5fa'); ctx.fillRect(8, 12, 7, 4); f('#f9a8d4'); ctx.fillRect(14, 11, 6, 5); break;
    case 'picnicTable': f('#9a6b3c'); rr(ctx, 1, 12, 30, 6, 1); rr(ctx, 4, 24, 24, 4, 1); ctx.fillRect(8, 18, 3, 6); ctx.fillRect(21, 18, 3, 6); f('#fff'); ctx.fillRect(1, 12, 30, 2); f('#f87171'); for (let i = 3; i < 30; i += 6) ctx.fillRect(i, 12, 3, 2); f('#fbbf24'); ctx.beginPath(); ctx.arc(10, 9, 2.5, 0, Math.PI * 2); ctx.arc(22, 9, 2.5, 0, Math.PI * 2); ctx.fill(); f('#374151'); ctx.fillRect(9.5, 2, 1, 5); ctx.fillRect(21.5, 2, 1, 5); break;
    case 'campfire': f('#6b4423'); for (let i = 0; i < 4; i++) { ctx.save(); ctx.translate(16, 24); ctx.rotate((i / 4) * Math.PI); ctx.fillRect(-12, -2, 24, 4); ctx.restore(); } f('#78350f'); rr(ctx, 2, 26, 8, 4, 1); rr(ctx, 22, 26, 8, 4, 1); const fl = 1 + 0.25 * Math.sin(t * 9); f('#f97316'); ctx.beginPath(); ctx.moveTo(10, 24); ctx.quadraticCurveTo(16, 2 * fl, 22, 24); ctx.closePath(); ctx.fill(); f('#fde047'); ctx.beginPath(); ctx.moveTo(13, 24); ctx.quadraticCurveTo(16, 10 * fl, 19, 24); ctx.closePath(); ctx.fill(); break;
    case 'signpost': f('#7c4a1d'); ctx.fillRect(14, 2, 4, 28); [['#dc2626', 4, 1], ['#2563eb', 11, -1], ['#16a34a', 18, 1]].forEach(([c, yy, dir]) => { f(c as string); const d = dir as number; ctx.beginPath(); ctx.moveTo(16 - 12 * d, yy as number); ctx.lineTo(16 + 10 * d, yy as number); ctx.lineTo(16 + 14 * d, (yy as number) + 3); ctx.lineTo(16 + 10 * d, (yy as number) + 6); ctx.lineTo(16 - 12 * d, (yy as number) + 6); ctx.closePath(); ctx.fill(); }); break;
    case 'balloon': { const by = Math.sin(t * 1.5) * 2; s('#374151', 1); ctx.beginPath(); ctx.moveTo(11, 26); ctx.lineTo(8, 10 + by); ctx.moveTo(21, 26); ctx.lineTo(24, 10 + by); ctx.stroke(); f('#7c4a1d'); rr(ctx, 10, 24, 12, 6, 1); f('#dc2626'); ctx.beginPath(); ctx.ellipse(16, 2 + by, 14, 16, 0, 0, Math.PI * 2); ctx.fill(); f('#fde68a'); ctx.beginPath(); ctx.ellipse(16, 2 + by, 5, 16, 0, 0, Math.PI * 2); ctx.fill(); f('#f97316'); ctx.globalAlpha = 0.5 + 0.4 * Math.sin(t * 7); ctx.beginPath(); ctx.arc(16, 22, 2, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; break; }
    case 'workbench': f('#6b7280'); ctx.beginPath(); ctx.moveTo(-2, 8); ctx.lineTo(16, -2); ctx.lineTo(34, 8); ctx.closePath(); ctx.fill(); f('#7c4a1d'); rr(ctx, 2, 16, 28, 5, 1); ctx.fillRect(4, 21, 3, 9); ctx.fillRect(25, 21, 3, 9); f('#9ca3af'); ctx.fillRect(8, 11, 6, 5); f('#dc2626'); ctx.fillRect(20, 12, 7, 2.5); ctx.fillRect(26, 10, 2, 7); f('#fbbf24'); ctx.fillRect(16, 13, 3, 3); break;
    case 'windmill': f('#e8dcc4'); ctx.beginPath(); ctx.moveTo(8, 30); ctx.lineTo(12, 8); ctx.lineTo(20, 8); ctx.lineTo(24, 30); ctx.closePath(); ctx.fill(); f('#b4452f'); ctx.beginPath(); ctx.moveTo(10, 9); ctx.lineTo(16, 2); ctx.lineTo(22, 9); ctx.closePath(); ctx.fill(); ctx.save(); ctx.translate(16, 9); ctx.rotate(t * 1.2); s('#7c4a1d', 2); for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -13); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillRect(0, -13, 4, 9); } ctx.restore(); f('#5b3a1e'); ctx.fillRect(14, 22, 4, 8); break;
    case 'dock': f('#9a6b3c'); for (let i = 0; i < 6; i++) ctx.fillRect(2, 4 + i * 4.4, 28, 3.6); f('#6b4423'); ctx.fillRect(4, 2, 3, 30); ctx.fillRect(25, 2, 3, 30); f('#f59e0b'); ctx.beginPath(); ctx.arc(26, 4, 2.5, 0, Math.PI * 2); ctx.fill(); break;
    case 'rowboat': { const by = Math.sin(t * 1.8) * 1.2; ctx.translate(0, by); f('#7c4a1d'); ctx.beginPath(); ctx.moveTo(0, 14); ctx.quadraticCurveTo(16, 30, 32, 14); ctx.lineTo(28, 10); ctx.lineTo(4, 10); ctx.closePath(); ctx.fill(); f('#9a6b3c'); ctx.fillRect(10, 12, 12, 3); s('#5b3a1e', 2); ctx.beginPath(); ctx.moveTo(8, 12); ctx.lineTo(-2, 22); ctx.moveTo(24, 12); ctx.lineTo(34, 22); ctx.stroke(); break; }
    case 'arcade': f('#1e1b4b'); rr(ctx, 5, 0, 22, 30, 2); f('#312e81'); rr(ctx, 3, -4, 26, 6, 2); f('#000'); rr(ctx, 8, 5, 16, 11, 1); const col = ['#f472b6', '#60a5fa', '#fde047'][Math.floor(t * 3) % 3]; f(col); ctx.fillRect(11 + (Math.floor(t * 4) % 3) * 3, 8 + (Math.floor(t * 2) % 2) * 3, 3, 3); f('#ef4444'); ctx.beginPath(); ctx.arc(12, 21, 2, 0, Math.PI * 2); ctx.fill(); f('#22c55e'); ctx.beginPath(); ctx.arc(19, 21, 2, 0, Math.PI * 2); ctx.fill(); f('#9ca3af'); ctx.fillRect(15, 18, 1.5, 4); break;
    case 'chessTable': f('#9ca3af'); ctx.fillRect(13, 16, 6, 14); rr(ctx, 4, 8, 24, 10, 2); for (let yy = 0; yy < 4; yy++) for (let xx = 0; xx < 8; xx++) { f((xx + yy) % 2 ? '#111' : '#f5f5f4'); ctx.fillRect(6 + xx * 2.5, 9.5 + yy * 2, 2.5, 2); } f('#fff'); ctx.fillRect(8, 5, 2, 4); f('#111'); ctx.fillRect(22, 5, 2, 4); break;
    case 'telescope': s('#374151', 2); ctx.beginPath(); ctx.moveTo(16, 18); ctx.lineTo(8, 30); ctx.moveTo(16, 18); ctx.lineTo(24, 30); ctx.moveTo(16, 18); ctx.lineTo(16, 30); ctx.stroke(); ctx.save(); ctx.translate(16, 18); ctx.rotate(-0.8); f('#b45309'); rr(ctx, -4, -14, 8, 18, 2); f('#fbbf24'); rr(ctx, -5, -16, 10, 3, 1); ctx.restore(); f('#fef9c3'); ctx.globalAlpha = 0.6 + 0.4 * Math.sin(t * 3); ctx.beginPath(); ctx.arc(26, 2, 1.5, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; break;
    case 'observatory': f('#e8dcc4'); rr(ctx, 4, 14, 24, 16, 2); f('#6b7280'); ctx.beginPath(); ctx.arc(16, 14, 12, Math.PI, 0); ctx.closePath(); ctx.fill(); f('#1e1b4b'); ctx.beginPath(); ctx.moveTo(16, 2); ctx.lineTo(23, 6); ctx.lineTo(23, 14); ctx.lineTo(16, 14); ctx.closePath(); ctx.fill(); f('#5b3a1e'); ctx.fillRect(13, 20, 6, 10); f('#fde68a'); ctx.beginPath(); ctx.arc(20, 8, 1, 0, Math.PI * 2); ctx.fill(); break;
    case 'wishingWell': f('#6b7280'); rr(ctx, 4, 16, 24, 14, 3); f('#9ca3af'); for (let i = 0; i < 6; i++) ctx.fillRect(5 + i * 4, 18 + (i % 2) * 5, 3, 4); f('#1d4ed8'); ctx.beginPath(); ctx.ellipse(16, 16, 10, 3, 0, 0, Math.PI * 2); ctx.fill(); f('#7c4a1d'); ctx.fillRect(6, 2, 2, 16); ctx.fillRect(24, 2, 2, 16); f('#b4452f'); ctx.beginPath(); ctx.moveTo(2, 6); ctx.lineTo(16, -4); ctx.lineTo(30, 6); ctx.closePath(); ctx.fill(); f('#fbbf24'); ctx.beginPath(); ctx.arc(16, 10 + (t * 14 % 6), 1.5, 0, Math.PI * 2); ctx.fill(); break;
    case 'lanterns': f('#374151'); ctx.fillRect(2, 2, 2, 28); ctx.fillRect(28, 2, 2, 28); s('#374151', 1); ctx.beginPath(); ctx.moveTo(3, 4); ctx.quadraticCurveTo(16, 12, 29, 4); ctx.stroke(); [7, 13, 19, 25].forEach((lx, i) => { const ly = 6 + Math.sin((lx / 32) * Math.PI) * 4; const g = 0.6 + 0.4 * Math.sin(t * 3 + i); f(['#f87171', '#fbbf24', '#f472b6', '#60a5fa'][i]); ctx.globalAlpha = g; rr(ctx, lx - 3, ly, 6, 7, 2); ctx.globalAlpha = 1; }); break;
  }
  if (isNew) {
    const by = Math.sin(t * 3) * 2;
    ctx.fillStyle = '#fbbf24'; rr(ctx, 11, -18 + by, 10, 12, 3); ctx.beginPath(); ctx.moveTo(14, -6 + by); ctx.lineTo(18, -6 + by); ctx.lineTo(16, -2 + by); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#111'; ctx.font = 'bold 10px sans-serif'; ctx.fillText('!', 14.3, -8.5 + by);
  }
  ctx.restore();
}
