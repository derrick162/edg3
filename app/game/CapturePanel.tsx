'use client';

/**
 * Edg3 Game — camera capture. A modal with a live camera preview, a Photo mode (canvas snapshot →
 * JPEG) and a Video mode (MediaRecorder, hard cap), a review step and an explicit Save. The camera is
 * only opened while this modal is up and is released the moment it closes; nothing leaves the device
 * until the player presses Save. `CapturesPanel` lists what they saved (owner-only routes).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { CAPTURE_LIMITS, type CaptureKind } from '@/lib/game/captures';
import { pickScreenRecordingMime, formatDuration } from '@/lib/screenRecording';
import { PHOTO_QUESTS } from '@/lib/game/quests';
import { Icon, Label, ICON } from './GoalIcon';

type Facing = 'environment' | 'user';

function Sheet({ children, onClose, title }: { children: React.ReactNode; onClose: () => void; title: React.ReactNode }) {
  return (
    <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'grid', placeItems: 'center', padding: 12, zIndex: 12 }}>
      <div onClick={e => e.stopPropagation()} className="glass-card" style={{ width: 'min(560px, 100%)', maxHeight: '92vh', overflowY: 'auto', padding: 16, color: 'var(--foreground)', background: '#111118' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 20, cursor: 'pointer' }}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Video capture is built but hidden for now (Derrick, 2026-12-01: keep the product simple). Flip to show the 🎥 tab. */
const VIDEO_ENABLED = false;
/** The photo → town item picker is built but hidden (Derrick, 2026-12-01: "I don't even know what that means"). Photos go to the album. */
const QUEST_PICKER_ENABLED = false;

export function CaptureModal({ onClose, onSaved, onShowList, goal }: { onClose: () => void; onSaved: (kind: CaptureKind, questStarted: boolean, goalDone?: { id: string; gained: number; energy: number }) => void; onShowList: () => void; goal?: { id: string; text: string } | null }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const [mode, setMode] = useState<CaptureKind>('photo');
  const [facing, setFacing] = useState<Facing>('environment');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [result, setResult] = useState<{ blob: Blob; url: string; durationMs: number | null } | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  // photos can become a town item for a quest (default: the generic snapshot quest); '' = just keep the photo
  const [quest, setQuest] = useState<string>(QUEST_PICKER_ENABLED ? (PHOTO_QUESTS[0]?.id ?? '') : '');

  const stopStream = useCallback(() => {
    recorderRef.current?.state === 'recording' && recorderRef.current.stop();
    recorderRef.current = null;
    streamRef.current?.getTracks().forEach(t => t.stop()); streamRef.current = null;
    if (timerRef.current) { window.clearInterval(timerRef.current); timerRef.current = null; }
  }, []);

  // open the camera (and the mic only in video mode); re-opened when the mode or facing changes
  useEffect(() => {
    let cancelled = false;
    // the camera is an external device: state lands from its callbacks (never synchronously in the effect)
    const open = async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setError('This browser cannot open a camera. Try Chrome or Safari.'); return; }
      return navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: mode === 'video' });
    };
    Promise.resolve().then(() => { setReady(false); setError(null); return open(); })
      .then(stream => {
        if (!stream) return;
        if (cancelled) { stream.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = stream;
        const v = videoRef.current; if (v) { v.srcObject = stream; void v.play().catch(() => null); }
        setReady(true);
      })
      .catch((e: unknown) => {
        const name = e instanceof Error ? e.name : '';
        setError(name === 'NotAllowedError' ? 'Camera access was blocked. Tap the lock icon next to the address (or the browser site settings), allow Camera and Microphone for this site, then come back and try again.'
          : name === 'NotFoundError' ? 'No camera was found on this device.'
          : name === 'NotReadableError' ? 'Another app is using the camera. Close it and try again.'
          : 'Could not open the camera.');
      });
    return () => { cancelled = true; stopStream(); };
  }, [mode, facing, stopStream]);

  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);

  const takePhoto = () => {
    const v = videoRef.current; if (!v || !ready) return;
    const c = document.createElement('canvas'); c.width = v.videoWidth || 1280; c.height = v.videoHeight || 720;
    const ctx = c.getContext('2d'); if (!ctx) return;
    if (facing === 'user') { ctx.translate(c.width, 0); ctx.scale(-1, 1); } // un-mirror the selfie preview
    ctx.drawImage(v, 0, 0, c.width, c.height);
    c.toBlob(b => { if (b) setResult({ blob: b, url: URL.createObjectURL(b), durationMs: null }); }, 'image/jpeg', 0.9);
  };

  const startVideo = () => {
    const stream = streamRef.current; if (!stream || !ready) return;
    const mime = pickScreenRecordingMime();
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    chunksRef.current = [];
    rec.ondataavailable = e => { if (e.data.size > 0) chunksRef.current.push(e.data); };
    rec.onstop = () => {
      const type = rec.mimeType || mime || 'video/webm';
      const blob = new Blob(chunksRef.current, { type });
      setResult({ blob, url: URL.createObjectURL(blob), durationMs: Date.now() - startedAtRef.current });
      setRecording(false); setSeconds(0);
      if (timerRef.current) { window.clearInterval(timerRef.current); timerRef.current = null; }
    };
    recorderRef.current = rec; startedAtRef.current = Date.now();
    rec.start(250); setRecording(true); setSeconds(0);
    timerRef.current = window.setInterval(() => {
      const s = Math.floor((Date.now() - startedAtRef.current) / 1000); setSeconds(s);
      if (s >= CAPTURE_LIMITS.videoMaxSeconds && rec.state === 'recording') rec.stop();
    }, 250);
  };
  const stopVideo = () => { if (recorderRef.current?.state === 'recording') recorderRef.current.stop(); };

  const save = async () => {
    if (!result || saving) return;
    setSaving(true); setError(null);
    try {
      const q = new URLSearchParams({ kind: mode });
      if (result.durationMs != null) q.set('duration', String(result.durationMs));
      if (note.trim()) q.set('note', note.trim());
      const res = await fetch(`/api/game/captures?${q}`, { method: 'POST', headers: { 'Content-Type': result.blob.type || (mode === 'photo' ? 'image/jpeg' : 'video/webm') }, body: result.blob });
      const j = (await res.json().catch(() => ({}))) as { error?: string; id?: number };
      if (!res.ok) { setError(j.error ?? `Could not save (HTTP ${res.status})`); return; }
      let questStarted = false;
      let goalDone: { id: string; gained: number; energy: number } | undefined;
      if (goal && mode === 'photo' && typeof j.id === 'number') {
        const r = await fetch('/api/game/goals', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ goalId: goal.id, source: 'photo', captureId: j.id }) }).catch(() => null);
        const gj = r && r.ok ? ((await r.json()) as { gained: number; energy: number }) : null;
        if (gj) goalDone = { id: goal.id, gained: gj.gained, energy: gj.energy };
      }
      if (mode === 'photo' && quest && typeof j.id === 'number') {
        // idempotent on the capture id: a double-tap or a reconnect never makes a second item
        const sub = await fetch('/api/game/quests/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ captureId: j.id, questId: quest }) }).catch(() => null);
        questStarted = !!sub?.ok;
      }
      onSaved(mode, questStarted, goalDone);
    } catch { setError('Could not save. Check your connection and try again.'); }
    finally { setSaving(false); }
  };

  const retake = () => { setResult(null); setNote(''); };
  const sizeMb = result ? (result.blob.size / 1048576).toFixed(1) : null;

  return (
    <Sheet onClose={onClose} title={goal ? goal.text : result ? (mode === 'photo' ? 'Your photo' : 'Your video') : 'Camera'}>
      {goal && !result && <p style={{ margin: '0 0 10px', color: 'var(--muted)', fontSize: 13 }}>Snap it and press Save photo: that completes the goal and earns energy. It goes in your album.</p>}
      {!result && (
        <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
          {(VIDEO_ENABLED ? (['photo', 'video'] as const) : (['photo'] as const)).map(m => (
            <button key={m} type="button" className={mode === m ? 'btn-primary' : 'btn-secondary'} style={{ padding: '6px 12px', fontSize: 13 }} disabled={recording} onClick={() => setMode(m)}>
              {m === 'photo' ? <Label icon={ICON.camera} size={16}>Photo</Label> : <Label icon={ICON.video} size={16}>Video</Label>}
            </button>
          ))}
          <div style={{ flex: 1 }} />
          <button type="button" className="btn-secondary" style={{ padding: '6px 12px', fontSize: 13 }} disabled={recording} onClick={() => setFacing(f => f === 'user' ? 'environment' : 'user')} title="Switch camera" aria-label="Switch camera"><Icon src={ICON.cameraSwitch} size={18} /></button>
        </div>
      )}

      <div style={{ position: 'relative', background: '#000', borderRadius: 12, overflow: 'hidden', aspectRatio: '16 / 9' }}>
        {!result && <video ref={videoRef} autoPlay muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover', transform: facing === 'user' ? 'scaleX(-1)' : 'none' }} />}
        {result && mode === 'photo' && <img src={result.url} alt="Your photo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />}
        {result && mode === 'video' && <video src={result.url} controls playsInline style={{ width: '100%', height: '100%', objectFit: 'contain' }} />}
        {!result && !ready && !error && <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: 'var(--muted)', fontSize: 13 }}>Opening the camera…</div>}
        {recording && <div style={{ position: 'absolute', top: 8, left: 8, background: 'rgba(220,38,38,0.85)', color: '#fff', borderRadius: 999, padding: '3px 10px', fontSize: 12, fontWeight: 600 }}>● REC {formatDuration(seconds)} / {formatDuration(CAPTURE_LIMITS.videoMaxSeconds)}</div>}
      </div>

      {error && <p style={{ color: 'var(--warning)', fontSize: 13, margin: '10px 0 0' }}>{error}</p>}

      {!result ? (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
          {mode === 'photo'
            ? <button type="button" className="btn-primary" disabled={!ready} onClick={takePhoto}>Take photo</button>
            : recording
              ? <button type="button" className="btn-primary" onClick={stopVideo}>Stop</button>
              : <button type="button" className="btn-primary" disabled={!ready} onClick={startVideo}>Start recording</button>}
          <span style={{ color: 'var(--muted)', fontSize: 12 }}>{mode === 'video' ? `Up to ${CAPTURE_LIMITS.videoMaxSeconds} seconds, with sound.` : 'Nothing is saved until you press Save.'}</span>
          <div style={{ flex: 1 }} />
          <button type="button" className="btn-secondary" style={{ padding: '6px 10px', fontSize: 12 }} onClick={onShowList}>Photo album</button>
        </div>
      ) : (
        <div style={{ marginTop: 12 }}>
          <input value={note} onChange={e => setNote(e.target.value.slice(0, CAPTURE_LIMITS.noteMaxChars))} placeholder="What is this? (optional)" className="input" style={{ width: '100%', marginBottom: 10 }} />
          {mode === 'photo' && QUEST_PICKER_ENABLED && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginBottom: 10 }}>
              <span style={{ color: 'var(--muted)' }}>Put it in my town as</span>
              <select value={quest} onChange={e => setQuest(e.target.value)} className="input" style={{ flex: 1 }}>
                {PHOTO_QUESTS.map(q => <option key={q.id} value={q.id}>{q.title}</option>)}
                <option value="">Just keep the photo</option>
              </select>
            </label>
          )}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button type="button" className="btn-primary" disabled={saving} onClick={() => void save()}>{saving ? 'Saving…' : goal ? 'Save photo' : 'Save to album'}</button>
            <button type="button" className="btn-secondary" disabled={saving} onClick={retake}>Retake</button>
            <span style={{ color: 'var(--muted)', fontSize: 12 }}>{sizeMb} MB{result.durationMs != null ? ` · ${formatDuration(result.durationMs / 1000)}` : ''}</span>
          </div>
        </div>
      )}
    </Sheet>
  );
}

interface CaptureRow { id: number; kind: CaptureKind; mime: string; size: number; durationMs: number | null; note: string | null; quest: string | null; status: 'saved' | 'reviewed' | 'completed'; createdAt: string }

interface PhotoItemRow { id: number; townId: number; questId: string; questTitle: string; captureId: number; status: 'pending' | 'ready' | 'failed'; error: string | null; assetUrl: string | null; createdAt: string }

export function CapturesPanel({ onClose, onCapture, onVisit, onChanged }: { onClose: () => void; onCapture: () => void; onVisit?: (townId: number) => void; onChanged?: () => void }) {
  const [rows, setRows] = useState<CaptureRow[] | null>(null);
  const [items, setItems] = useState<PhotoItemRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const readyCountRef = useRef<number | null>(null);
  const load = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([fetch('/api/game/captures', { cache: 'no-store' }), fetch('/api/game/quests/items', { cache: 'no-store' })]);
      if (!a.ok || !b.ok) throw new Error('HTTP');
      setRows(((await a.json()) as { captures: CaptureRow[] }).captures);
      const list = ((await b.json()) as { items: PhotoItemRow[] }).items; setItems(list);
      const ready = list.filter(i => i.status === 'ready').length;
      if (readyCountRef.current !== null && ready > readyCountRef.current) onChanged?.(); // a new cutout just landed in town
      readyCountRef.current = ready;
    } catch { setError('Could not load your captures.'); }
  }, [onChanged]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);
  // poll while something is still being made
  useEffect(() => {
    if (!items.some(i => i.status === 'pending')) return;
    const id = window.setInterval(() => { void load(); }, 5000);
    return () => window.clearInterval(id);
  }, [items, load]);
  const retry = async (id: number) => { await fetch(`/api/game/quests/items/${id}/retry`, { method: 'POST' }).catch(() => null); void load(); };
  const remove = async (id: number) => {
    if (!window.confirm('Delete this capture? This cannot be undone.')) return;
    await fetch(`/api/game/captures/${id}`, { method: 'DELETE' }).catch(() => null); void load();
  };
  const when = (iso: string) => { const d = new Date(iso.replace(' ', 'T') + (iso.endsWith('Z') ? '' : 'Z')); return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };
  const visibleItems = items.filter(it => !(it.status === 'failed' && /not set up/i.test(it.error ?? '')));   // nothing to retry when generation is off
  return (
    <Sheet onClose={onClose} title={<Label icon={ICON.camera}>Photo album</Label>}>
      <p style={{ margin: '0 0 10px', color: 'var(--muted)', fontSize: 13 }}>Every photo you take for a goal lands here. Only you can see them.</p>
      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}><button type="button" className="btn-primary" style={{ padding: '6px 12px', fontSize: 13 }} onClick={onCapture}><Label icon={ICON.camera} size={16}>New capture</Label></button></div>
      {error && <p style={{ color: 'var(--warning)', fontSize: 13 }}>{error}</p>}
      {visibleItems.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, color: 'var(--muted)', marginBottom: 6 }}>Town items from your photos</div>
          {visibleItems.map(it => (
            <div key={it.id} className="glass-card" style={{ padding: 10, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 44, height: 44, borderRadius: 8, background: '#0b0b12', display: 'grid', placeItems: 'center', overflow: 'hidden', flex: 'none' }}>
                {it.assetUrl ? <img src={it.assetUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : <Icon src={it.status === 'failed' ? ICON.callFailed : ICON.waiting} size={22} />}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{it.questTitle}</div>
                <div style={{ fontSize: 12, color: it.status === 'failed' ? 'var(--warning)' : 'var(--muted)' }}>
                  {it.status === 'pending' ? 'Creating your town item…' : it.status === 'ready' ? 'In your town' : `Could not make it${it.error ? `: ${it.error}` : ''}`}
                </div>
              </div>
              {it.status === 'ready' && onVisit && <button type="button" className="btn-primary" style={{ padding: '6px 10px', fontSize: 12 }} onClick={() => onVisit(it.townId)}>Visit item</button>}
              {it.status === 'failed' && <button type="button" className="btn-secondary" style={{ padding: '6px 10px', fontSize: 12 }} onClick={() => void retry(it.id)}>Try again</button>}
            </div>
          ))}
        </div>
      )}
      {rows && rows.length === 0 && <p style={{ color: 'var(--muted)', fontSize: 13 }}>Nothing yet.</p>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
        {rows?.map(r => (
          <div key={r.id} className="glass-card" style={{ padding: 8 }}>
            <div style={{ background: '#000', borderRadius: 8, overflow: 'hidden', aspectRatio: '4 / 3' }}>
              {r.kind === 'photo'
                ? <img src={`/api/game/captures/${r.id}`} alt={r.note ?? 'Photo'} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                : <video src={`/api/game/captures/${r.id}`} controls playsInline preload="metadata" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
            </div>
            <div style={{ fontSize: 12, marginTop: 6 }}>{r.kind === 'photo' ? <Icon src={ICON.camera} size={14} style={{ display: 'inline-block', verticalAlign: 'middle' }} /> : <Icon src={ICON.video} size={14} style={{ display: 'inline-block', verticalAlign: 'middle' }} />} {when(r.createdAt)}{r.durationMs != null ? ` · ${formatDuration(r.durationMs / 1000)}` : ''}</div>
            {r.note && <div style={{ fontSize: 12, color: 'var(--edg-fg-soft)', marginTop: 2 }}>{r.note}</div>}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
              <span style={{ fontSize: 11, color: 'var(--muted)' }}>{r.note ?? ''}</span>
              <button type="button" onClick={() => void remove(r.id)} style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 12 }}>Delete</button>
            </div>
          </div>
        ))}
      </div>
    </Sheet>
  );
}
