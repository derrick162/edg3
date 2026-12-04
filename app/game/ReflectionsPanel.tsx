'use client';

/**
 * Zone3 Home — Reflections: guided calls with your companion, in six tabs. Tap Call me and the companion
 * phones with that reflection's opening question and leads the conversation from there.
 */
import { useCallback, useEffect, useState } from 'react';
import { ChipLabel, DoneMark, Bolt, Label, ICON, Icon, reflectionIconSrc } from './GoalIcon';

interface Category { id: string; label: string; emoji: string; blurb: string }
interface Row { id: string; emoji: string; title: string; opener: string; categories: string[]; energy: number; deep: boolean; /** not open yet: the day it opens, and today's day */ opensOnDay?: number; day?: number }

function Sheet({ children, onClose, title }: { children: React.ReactNode; onClose: () => void; title: React.ReactNode }) {
  return (
    <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'grid', placeItems: 'center', padding: 12, zIndex: 12 }}>
      <div onClick={e => e.stopPropagation()} className="glass-card" style={{ width: 'min(600px, 100%)', maxHeight: '92vh', overflowY: 'auto', padding: 16, color: 'var(--foreground)', background: '#111118' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 20, cursor: 'pointer' }}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ReflectionsPanel({ onClose, avatarName, inFlight, busy, onCall, embedded }: { onClose: () => void; avatarName: string; inFlight: boolean; busy: boolean; onCall: (reflectionId: string) => void; /** inside the room's sheet: no frame of its own */ embedded?: boolean }) {
  const [cats, setCats] = useState<Category[]>([]);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [done, setDone] = useState<string[]>([]);
  const [tab, setTab] = useState<string>('night');
  const [calling, setCalling] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { const res = await fetch('/api/game/reflections', { cache: 'no-store' }); if (!res.ok) throw new Error('HTTP'); const j = (await res.json()) as { categories: Category[]; reflections: Row[]; doneToday: string[] }; setCats(j.categories); setRows(j.reflections); setDone(j.doneToday); }
    catch { setError('Could not load reflections.'); }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!inFlight) setCalling(null); }, [inFlight]);
  const current = cats.find(c => c.id === tab);
  const body = (
    <>
      <p style={{ margin: '0 0 10px', color: 'var(--muted)', fontSize: 13 }}>Guided calls with {avatarName}. Pick one and {avatarName} phones you, opens with the question and takes it from there. A few minutes each.</p>
      {error && <p style={{ color: 'var(--warning)', fontSize: 13 }}>{error}</p>}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingBottom: 8, marginBottom: 4 }}>
        {cats.map(c => <button key={c.id} type="button" className={tab === c.id ? 'btn-primary' : 'btn-secondary'} style={{ padding: '7px 12px', fontSize: 13, whiteSpace: 'nowrap', borderRadius: 999 }} onClick={() => setTab(c.id)}><ChipLabel id={c.id} emoji={c.emoji}>{c.label}</ChipLabel></button>)}
      </div>
      {current && <p style={{ margin: '0 0 10px', color: 'var(--muted)', fontSize: 12 }}>{current.blurb}</p>}
      {rows?.filter(r => r.categories.includes(tab)).map(r => {
        const isDone = done.includes(r.id);
        return (
          <div key={r.id} className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', marginBottom: 8, opacity: isDone ? 0.7 : 1 }}>
            {(() => { const src = reflectionIconSrc(r.id, r.categories); return src
              ? <span aria-hidden="true" style={{ width: 32, display: 'grid', placeItems: 'center', flex: 'none' }}><Icon src={src} size={24} /></span>
              : <span aria-hidden="true" style={{ fontSize: 24, width: 32, textAlign: 'center' }}>{r.emoji}</span>; })()}
            <div style={{ flex: 1, minWidth: 0 }}>
              {r.deep && <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: 1, color: 'var(--muted)' }}>Deep dive</div>}
              <div style={{ fontWeight: 600, fontSize: 15 }}>{r.title}</div>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>{r.opener}</div>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>+{r.energy}<Bolt />{isDone ? ' · done today' : r.opensOnDay ? ` · day ${r.day ?? 1} of ${r.opensOnDay}` : ''}</div>
            </div>
            {isDone ? <DoneMark />
              : r.opensOnDay ? <span style={{ padding: '8px 10px', fontSize: 12, color: 'var(--muted)', textAlign: 'right', whiteSpace: 'nowrap' }}>Opens on<br />day {r.opensOnDay}</span>
              : <button type="button" className={calling === r.id && inFlight ? 'btn-primary' : 'btn-secondary'} style={{ padding: '8px 12px', fontSize: 13, whiteSpace: 'nowrap' }} disabled={busy || inFlight} title={inFlight && calling !== r.id ? 'One call at a time' : undefined} onClick={() => { setCalling(r.id); onCall(r.id); }}>{calling === r.id && inFlight ? 'Calling…' : inFlight ? 'Line busy' : 'Call me'}</button>}
          </div>
        );
      })}
    </>
  );
  return embedded ? <div>{body}</div> : <Sheet onClose={onClose} title={<Label icon={ICON.microphone}>Reflections</Label>}>{body}</Sheet>;
}
