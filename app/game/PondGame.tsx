'use client';

/**
 * Zone3 — Lily-pad hop, the pond game. A 2D canvas game in an overlay: hop a frog across moving
 * lily pads, one pond crossing per level, 10 levels, 3 lives a run. Rules and pad motion come from
 * lib/game/pond.ts (pure, tested); this file only draws them and talks to /api/game/pond.
 * One run a day (Derrick, 2026-12-02): the run earns 1 ⚡ per level crossed and is recorded even when it crosses nothing;
 * after it the pond says come back tomorrow. No replays, no practice runs.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { POND_COLS, POND_LIVES, POND_MAX_LEVEL, pondLevel, padCentres, padAt, type PondLevelDef } from '@/lib/game/pond';
import { playUi, buzzEnergy } from '@/lib/game/sfx';

interface Status { playedToday: boolean; todayLevel: number | null; best: number; energy: number }
interface BankResult { created: boolean; level: number; gained: number; energy: number }

const HOP_DUR = 0.18;      // s
const SPLASH_DUR = 0.8;    // s
const wrapX = (x: number) => ((x % POND_COLS) + POND_COLS) % POND_COLS;

interface Run {
  level: number;                 // current level, 1..10
  crossed: number;               // levels crossed this run
  lives: number;
  def: PondLevelDef;
  t: number;                     // level clock (s); pads move on this
  row: number;                   // 0 = far bank, 1..R = water, R+1 = start bank
  x: number;                     // tiles
  padIdx: number | null;         // riding this pad of the current row
  rel: number;                   // offset from the pad's centre
  hop: { fromRow: number; fromX: number; toRow: number; toX: number; u: number } | null;
  splash: { x: number; row: number; u: number } | null;
  over: boolean;
}

function freshRun(level = 1): Run {
  const def = pondLevel(level);
  return { level, crossed: 0, lives: POND_LIVES, def, t: 0, row: def.rows.length + 1, x: POND_COLS / 2, padIdx: null, rel: 0, hop: null, splash: null, over: false };
}

export default function PondGame({ soundOn, onClose }: { soundOn: boolean; onClose: (banked: boolean) => void }) {
  const [phase, setPhase] = useState<'intro' | 'playing' | 'summary'>('intro');
  const [status, setStatus] = useState<Status | null>(null);
  const [hud, setHud] = useState({ level: 1, lives: POND_LIVES, crossed: 0 });
  const [banner, setBanner] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ crossed: number; bank: BankResult | null; practice: boolean } | null>(null);
  const runRef = useRef<Run>(freshRun());
  const bankedRef = useRef(false);
  const endingRef = useRef(false);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statusRef = useRef<Status | null>(null);
  useEffect(() => { statusRef.current = status; }, [status]);

  useEffect(() => {
    let gone = false;
    fetch('/api/game/pond', { cache: 'no-store' }).then(r => r.ok ? r.json() : null)
      .then((j: Status | null) => { if (!gone && j) setStatus(j); })
      .catch(() => { if (!gone) setStatus({ playedToday: false, todayLevel: null, best: 0, energy: 0 }); /* play anyway; recording is idempotent on the server */ });
    return () => { gone = true; };
  }, []);

  useEffect(() => () => { if (bannerTimer.current) clearTimeout(bannerTimer.current); }, []);

  const say = useCallback((text: string, ms = 1600) => {
    setBanner(text);
    if (bannerTimer.current) clearTimeout(bannerTimer.current);
    bannerTimer.current = setTimeout(() => setBanner(null), ms);
  }, []);

  const endRun = useCallback(async (run: Run) => {
    if (endingRef.current) return;
    endingRef.current = true;
    run.over = true;
    const practice = !!statusRef.current?.playedToday;
    let bank: BankResult | null = null;
    if (!practice) {
      try {
        const r = await fetch('/api/game/pond', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ level: run.crossed }) });
        if (r.ok) bank = await r.json() as BankResult;
      } catch { bank = null; }
      if (bank?.created) { bankedRef.current = true; setStatus(s => s ? { ...s, playedToday: true, todayLevel: run.crossed, best: Math.max(s.best, run.crossed), energy: bank!.energy } : s); }
    }
    setSummary({ crossed: run.crossed, bank, practice: practice || (bank !== null && !bank.created) });
    setPhase('summary');
    endingRef.current = false;
  }, []);

  const start = useCallback(() => {
    runRef.current = freshRun();
    setHud({ level: 1, lives: POND_LIVES, crossed: 0 });
    setSummary(null);
    setPhase('playing');
    if (soundOn) playUi('open');
  }, [soundOn]);

  const close = useCallback(() => {
    const run = runRef.current;
    // leaving mid-run still banks the levels already crossed
    if (phase === 'playing' && !run.over && run.crossed >= 1) void endRun(run);
    else onClose(bankedRef.current);
  }, [phase, endRun, onClose]);

  /** Current standing x (riding pads included). */
  const standingX = (run: Run): number => {
    if (run.row >= 1 && run.row <= run.def.rows.length && run.padIdx !== null) {
      const c = padCentres(run.def.rows[run.row - 1], run.t);
      return wrapX(c[run.padIdx] + run.rel);
    }
    return run.x;
  };

  const hop = useCallback((dir: 'up' | 'down' | 'left' | 'right') => {
    const run = runRef.current;
    if (phase !== 'playing' || run.hop || run.splash || run.over) return;
    const bottom = run.def.rows.length + 1;
    const fromX = standingX(run);
    let toRow = run.row, toX = fromX;
    if (dir === 'up') toRow = run.row - 1;
    else if (dir === 'down') toRow = Math.min(bottom, run.row + 1);
    else if (dir === 'left') toX = wrapX(fromX - 1);
    else toX = wrapX(fromX + 1);
    if (toRow < 0 || (toRow === run.row && toX === fromX)) return;
    run.hop = { fromRow: run.row, fromX, toRow, toX, u: 0 };
    run.padIdx = null;
    if (soundOn) playUi('blip');
  }, [phase, soundOn]);

  // keyboard (capture, so the town behind never sees these keys)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const map: Record<string, 'up' | 'down' | 'left' | 'right'> = { arrowup: 'up', w: 'up', ' ': 'up', arrowdown: 'down', s: 'down', arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right' };
      if (k === 'escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
      if (!(k in map)) return;
      e.preventDefault(); e.stopPropagation();
      if (phase === 'intro') { if (statusRef.current && !statusRef.current.playedToday) start(); return; }
      if (phase === 'playing') hop(map[k]);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [phase, hop, start, close]);

  // the game loop
  useEffect(() => {
    if (phase !== 'playing') return;
    const canvas = canvasRef.current, host = hostRef.current;
    if (!canvas || !host) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0, last = performance.now(), wall = 0;

    const fit = () => {
      const rows = runRef.current.def.rows.length + 2;
      const maxW = Math.min(host.clientWidth, 460);
      const maxH = Math.max(220, Math.min(host.clientHeight, window.innerHeight * 0.58));
      const tile = Math.max(24, Math.min(maxW / POND_COLS, maxH / rows));
      const w = Math.round(tile * POND_COLS), h = Math.round(tile * rows);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      return { tile, w, h, dpr };
    };
    let dims = fit();
    let fittedRows = runRef.current.def.rows.length;
    const ro = new ResizeObserver(() => { dims = fit(); });
    ro.observe(host);

    const resetFrog = (run: Run) => { run.row = run.def.rows.length + 1; run.x = POND_COLS / 2; run.padIdx = null; run.rel = 0; run.hop = null; };

    const land = (run: Run) => {
      const h = run.hop!; run.hop = null;
      run.row = h.toRow; run.x = h.toX;
      if (run.row === 0) { // crossed!
        run.crossed += 1;
        if (soundOn) playUi('energy');
        if (!statusRef.current?.playedToday) buzzEnergy();   // a level crossed on the day's first run is +1 energy; practice runs earn nothing
        say(`Level ${run.level} crossed! +1 ⚡`);
        if (run.level >= POND_MAX_LEVEL) { void endRun(run); return; }
        run.level += 1; run.def = pondLevel(run.level); run.t = 0;
        resetFrog(run);
        setHud({ level: run.level, lives: run.lives, crossed: run.crossed });
        return;
      }
      if (run.row >= 1 && run.row <= run.def.rows.length) {
        const rowDef = run.def.rows[run.row - 1];
        const idx = padAt(rowDef, run.t, run.x);
        if (idx === null) { // splash
          run.splash = { x: run.x, row: run.row, u: 0 };
          run.padIdx = null;
          if (soundOn) playUi('close');
          return;
        }
        run.padIdx = idx;
        const c = padCentres(rowDef, run.t)[idx];
        let rel = run.x - c;
        if (rel > POND_COLS / 2) rel -= POND_COLS; if (rel < -POND_COLS / 2) rel += POND_COLS;
        run.rel = rel;
      }
    };

    const afterSplash = (run: Run) => {
      run.splash = null;
      run.lives -= 1;
      setHud({ level: run.level, lives: run.lives, crossed: run.crossed });
      if (run.lives <= 0) { void endRun(run); return; }
      say('Splash! Back to the bank.', 1200);
      resetFrog(run);
    };

    const draw = (run: Run) => {
      const { tile, w, h, dpr } = dims;
      const R = run.def.rows.length;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // water
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#0e2f3c'); g.addColorStop(1, '#0a2130');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      // ripples
      ctx.strokeStyle = 'rgba(146,206,222,0.10)'; ctx.lineWidth = 1;
      for (let r = 0; r < R; r++) {
        const y = (r + 1.5) * tile;
        ctx.beginPath();
        for (let px = 0; px <= w; px += 6) {
          const yy = y + Math.sin(px * 0.045 + wall * (0.6 + r * 0.13) + r * 2.1) * 2.2;
          if (px === 0) ctx.moveTo(px, yy); else ctx.lineTo(px, yy);
        }
        ctx.stroke();
      }
      // banks
      const bank = (gy: number, far: boolean) => {
        ctx.fillStyle = far ? '#315236' : '#2e4a2f';
        ctx.fillRect(0, gy * tile, w, tile);
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        for (let i = 0; i < 40; i++) { const sx = (i * 97.3) % w, sy = gy * tile + ((i * 53.7) % tile); ctx.fillRect(sx, sy, 2, 2); }
        ctx.fillStyle = far ? '#8fbf6a' : '#6ea054';
        for (let i = 0; i < 14; i++) { const sx = (i * 193.7 + 40) % w, sy = gy * tile + 4 + ((i * 71.3) % (tile - 10)); ctx.fillRect(sx, sy, 2, 5); }
      };
      bank(0, true); bank(R + 1, false);
      // a soft glow on the far bank: that's where to go
      ctx.fillStyle = 'rgba(250,204,21,0.10)'; ctx.fillRect(0, 0, w, tile);
      // pads
      for (let r = 0; r < R; r++) {
        const rowDef = run.def.rows[r];
        const y = (r + 1.5) * tile + Math.sin(wall * 1.4 + r) * 1.4;
        const centres = padCentres(rowDef, run.t);
        for (let i = 0; i < centres.length; i++) {
          for (const cx of [centres[i], centres[i] - POND_COLS, centres[i] + POND_COLS]) {
            const px = cx * tile;
            if (px < -tile * 2 || px > w + tile * 2) continue;
            const rx = (rowDef.padLen / 2) * tile * 0.92, ry = tile * 0.33;
            ctx.fillStyle = 'rgba(0,0,0,0.25)';
            ctx.beginPath(); ctx.ellipse(px, y + 3, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#39703f';
            ctx.beginPath(); ctx.ellipse(px, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#4b8a50';
            ctx.beginPath(); ctx.ellipse(px - rx * 0.12, y - ry * 0.18, rx * 0.74, ry * 0.68, 0, 0, Math.PI * 2); ctx.fill();
            // the notch
            ctx.fillStyle = '#0c2836';
            ctx.beginPath(); ctx.moveTo(px, y); ctx.lineTo(px + rx * 1.05, y - ry * 0.55); ctx.lineTo(px + rx * 1.05, y + ry * 0.1); ctx.closePath(); ctx.fill();
          }
        }
      }
      // splash
      if (run.splash) {
        const s = run.splash, y = (s.row + 0.5) * tile, px = s.x * tile;
        ctx.strokeStyle = `rgba(190,228,240,${Math.max(0, 0.7 - s.u)})`; ctx.lineWidth = 2;
        for (const k of [0.3, 0.6, 1]) { ctx.beginPath(); ctx.ellipse(px, y, s.u * tile * 1.3 * k, s.u * tile * 0.5 * k, 0, 0, Math.PI * 2); ctx.stroke(); }
      }
      // frog
      if (!run.splash) {
        let fx = standingX(run), frow = run.row, lift = 0, scale = 1;
        if (run.hop) {
          const u = Math.min(1, run.hop.u / HOP_DUR);
          let dx = run.hop.toX - run.hop.fromX;
          if (dx > POND_COLS / 2) dx -= POND_COLS; if (dx < -POND_COLS / 2) dx += POND_COLS;
          fx = wrapX(run.hop.fromX + dx * u);
          frow = run.hop.fromRow + (run.hop.toRow - run.hop.fromRow) * u;
          lift = Math.sin(Math.PI * u) * tile * 0.5;
          scale = 1 + Math.sin(Math.PI * u) * 0.18;
        }
        const px = fx * tile, py = (frow + 0.5) * tile;
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath(); ctx.ellipse(px, py + tile * 0.22, tile * 0.26 * (1 - lift / (tile * 1.4)), tile * 0.1, 0, 0, Math.PI * 2); ctx.fill();
        ctx.font = `${Math.round(tile * 0.74 * scale)}px serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('🐸', px, py - lift - tile * 0.05);
      }
    };

    const tick = (now: number) => {
      const run = runRef.current;
      const dt = Math.min(0.05, (now - last) / 1000); last = now; wall += dt;
      // later levels add rows of water; resize so the start bank (and the frog on it) stays on screen
      if (run.def.rows.length !== fittedRows) { fittedRows = run.def.rows.length; dims = fit(); }
      if (!run.over) {
        run.t += dt;
        if (run.hop) { run.hop.u += dt; if (run.hop.u >= HOP_DUR) land(run); }
        else if (run.splash) { run.splash.u += dt; if (run.splash.u >= SPLASH_DUR) afterSplash(run); }
      }
      draw(run);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const padBtn = (label: string, dir: 'up' | 'down' | 'left' | 'right', wide = false) => (
    <button type="button" aria-label={dir} className="glass-card"
      onPointerDown={(e) => { e.preventDefault(); hop(dir); }}
      style={{ width: wide ? 112 : 52, height: 44, display: 'grid', placeItems: 'center', fontSize: 18, color: 'var(--foreground)', cursor: 'pointer', touchAction: 'none', userSelect: 'none' }}>{label}</button>
  );

  const playedNote = status?.playedToday
    ? (status.todayLevel ? `Today's run is done: level ${status.todayLevel}, ${status.todayLevel} ⚡ banked. Come back tomorrow for another.` : 'Today\'s run is done. Come back tomorrow for another.')
    : 'One run a day. Every level you cross today is 1 ⚡.';

  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 30, background: 'rgba(5,10,14,0.9)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 12 }}>
      {phase === 'intro' && (
        <div className="glass-card" style={{ width: 'min(420px, 100%)', padding: 20, background: 'rgba(13,20,28,0.95)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <h2 style={{ margin: 0, fontSize: 20 }}>🐸 Lily-pad hop</h2>
            <button type="button" aria-label="Close" onClick={() => onClose(bankedRef.current)} className="glass-card" style={{ width: 34, height: 34, display: 'grid', placeItems: 'center', fontSize: 16, color: 'var(--foreground)', cursor: 'pointer' }}>×</button>
          </div>
          <p style={{ margin: '0 0 8px', fontSize: 14, lineHeight: 1.5 }}>Hop across the pond on the moving lily pads. Reach the far bank to cross a level. {POND_MAX_LEVEL} levels, each a little faster.</p>
          <p style={{ margin: '0 0 8px', fontSize: 14, lineHeight: 1.5 }}>You get {POND_LIVES} lives for the run. Every level you cross earns 1 ⚡, up to {POND_MAX_LEVEL} in a day.</p>
          <p style={{ margin: '0 0 10px', fontSize: 13, color: 'var(--muted)', lineHeight: 1.5 }}>Arrow keys or WASD to hop (Space hops forward). On a phone, use the buttons under the pond.</p>
          <p style={{ margin: '0 0 14px', fontSize: 13, color: status?.playedToday ? 'var(--muted)' : '#facc15', lineHeight: 1.5 }}>
            {status ? playedNote : "Checking today's run…"}
            {status && status.best > 0 ? ` Best so far: level ${status.best}.` : ''}
          </p>
          <div style={{ display: 'flex', gap: 8 }}>
            {status?.playedToday
              ? <button type="button" className="btn-primary" onClick={() => onClose(bankedRef.current)}>Back to town</button>
              : <><button type="button" className="btn-primary" disabled={!status} onClick={start}>Hop in</button>
                <button type="button" className="btn-secondary" onClick={() => onClose(bankedRef.current)}>Not now</button></>}
          </div>
        </div>
      )}

      {phase === 'playing' && (
        <div ref={hostRef} style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, minHeight: 0 }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', fontSize: 14 }}>
            <span className="glass-card" style={{ padding: '6px 10px' }}>Level <b>{hud.level}</b> of {POND_MAX_LEVEL}</span>
            <span className="glass-card" style={{ padding: '6px 10px' }}>{'🐸'.repeat(Math.max(0, hud.lives))}{'·'.repeat(Math.max(0, POND_LIVES - hud.lives))}</span>
            <span className="glass-card" style={{ padding: '6px 10px', color: '#facc15' }}>⚡ {hud.crossed}</span>
            <button type="button" aria-label="Close" onClick={close} className="glass-card" style={{ width: 34, height: 34, display: 'grid', placeItems: 'center', fontSize: 16, color: 'var(--foreground)', cursor: 'pointer' }}>×</button>
          </div>
          <div style={{ position: 'relative' }}>
            <canvas ref={canvasRef} style={{ borderRadius: 14, boxShadow: '0 12px 44px rgba(0,0,0,0.55)' }} />
            {banner && (
              <div style={{ position: 'absolute', top: '42%', left: '50%', transform: 'translate(-50%, -50%)', pointerEvents: 'none' }}>
                <div className="glass-card" style={{ padding: '10px 16px', fontSize: 16, fontWeight: 700, background: 'rgba(13,20,28,0.92)', whiteSpace: 'nowrap' }}>{banner}</div>
              </div>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}>
            {padBtn('▲', 'up', true)}
            <div style={{ display: 'flex', gap: 6 }}>{padBtn('◀', 'left')}{padBtn('▼', 'down')}{padBtn('▶', 'right')}</div>
          </div>
        </div>
      )}

      {phase === 'summary' && summary && (
        <div className="glass-card" style={{ width: 'min(420px, 100%)', padding: 20, background: 'rgba(13,20,28,0.95)', textAlign: 'center' }}>
          <div style={{ fontSize: 40, lineHeight: 1 }}>🐸</div>
          <h2 style={{ margin: '8px 0 6px', fontSize: 20 }}>
            {summary.crossed >= POND_MAX_LEVEL ? 'The whole pond!' : summary.crossed > 0 ? `${summary.crossed} ${summary.crossed === 1 ? 'level' : 'levels'} crossed` : 'The pond wins this one'}
          </h2>
          {summary.bank?.created ? (
            <>
              <div style={{ fontSize: 26, fontWeight: 800, color: '#facc15', margin: '4px 0' }}>+{summary.bank.gained} ⚡</div>
              <p style={{ margin: '0 0 6px', fontSize: 14, color: 'var(--muted)' }}>You now have ⚡ {summary.bank.energy}. Come back tomorrow for another run.</p>
            </>
          ) : (
            <p style={{ margin: '4px 0 6px', fontSize: 14, color: 'var(--muted)' }}>No levels crossed this time, so nothing banked. The pond is here again tomorrow.</p>
          )}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 12 }}>
            <button type="button" className="btn-primary" onClick={() => onClose(bankedRef.current)}>Back to town</button>
          </div>
        </div>
      )}
    </div>
  );
}
