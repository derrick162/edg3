'use client';

/**
 * Zone3 Home — Milestones: the first-month path. Each step opens free once its day comes (the first one
 * with the first answered call), or early for ⚡. Opened steps that exist in the game get their action
 * here (travel); the rest say what they will add.
 */
import { useCallback, useEffect, useState } from 'react';

interface Row { id: string; emoji: string; day: number; title: string; opens: string; why: string; cost: number; built: boolean; go?: 'tree' | 'garden' | 'travel' | 'door'; status: 'locked' | 'available' | 'unlocked'; unlockedAt: string | null; via: string | null; freeIn: number }
interface View { days: number; energy: number; milestones: Row[] }

function Sheet({ children, onClose, title }: { children: React.ReactNode; onClose: () => void; title: string }) {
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

export function MilestonesPanel({ onClose, avatarName, onTravel, onGarden, onTree, onDoor, onEnergy }: { onClose: () => void; avatarName: string; onTravel: () => void; onGarden: () => void; onTree: () => void; onDoor: () => void; onEnergy: () => void }) {
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { const res = await fetch('/api/game/milestones', { cache: 'no-store' }); if (!res.ok) throw new Error('HTTP'); setView((await res.json()) as View); }
    catch { setError('Could not load your milestones.'); }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);
  const open = async (m: Row) => {
    setBusy(m.id); setError(null);
    try {
      const res = await fetch('/api/game/milestones', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: m.id }) });
      const j = (await res.json().catch(() => ({}))) as View & { error?: string };
      if (!res.ok) { setError(j.error ?? 'Could not open that.'); return; }
      setView({ days: j.days, energy: j.energy, milestones: j.milestones }); onEnergy();
    } finally { setBusy(null); }
  };
  const openedCount = view?.milestones.filter(m => m.status === 'unlocked').length ?? 0;
  return (
    <Sheet onClose={onClose} title="🗺️ Milestones">
      <p style={{ margin: '0 0 10px', color: 'var(--muted)', fontSize: 13 }}>What the town opens up over your first month with {avatarName}. Each step opens on its day, or earlier if you spend ⚡.{view ? ` Day ${view.days} · ${view.energy} ⚡ · ${openedCount} of ${view.milestones.length} open.` : ''}</p>
      {error && <p style={{ color: 'var(--warning)', fontSize: 13 }}>{error}</p>}
      {view?.milestones.map(m => (
        <div key={m.id} className="glass-card" style={{ padding: '12px 14px', marginBottom: 10, opacity: m.status === 'locked' ? 0.75 : 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 26, width: 34, textAlign: 'center' }}>{m.status === 'locked' ? '🔒' : m.emoji}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 1, color: 'var(--muted)' }}>Day {m.day}{m.status === 'unlocked' ? ` · open${m.via === 'energy' ? ' (with ⚡)' : ''}` : m.freeIn > 0 && m.cost > 0 ? ` · free in ${m.freeIn} ${m.freeIn === 1 ? 'day' : 'days'}` : ''}</div>
              <div style={{ fontWeight: 700, fontSize: 16 }}>{m.title}</div>
            </div>
            {m.status === 'unlocked' && m.go && (() => {
              const g = m.go; const label = g === 'travel' ? '⛵ Go' : g === 'garden' ? '🌱 Go' : g === 'door' ? '✉️ Invite a friend' : '🌳 Go';
              return <button type="button" className="btn-primary" style={{ padding: '8px 12px', fontSize: 13, whiteSpace: 'nowrap' }} onClick={g === 'travel' ? onTravel : g === 'garden' ? onGarden : g === 'door' ? onDoor : onTree}>{label}</button>;
            })()}
            {m.status === 'unlocked' && !m.go && <span style={{ width: 36, height: 36, borderRadius: 18, display: 'grid', placeItems: 'center', background: 'var(--edg-indigo, #6366f1)', color: '#fff', fontWeight: 800 }}>✓</span>}
            {m.status === 'available' && <button type="button" className="btn-primary" style={{ padding: '8px 12px', fontSize: 13, whiteSpace: 'nowrap' }} disabled={busy === m.id} onClick={() => void open(m)}>{m.freeIn === 0 || m.cost === 0 ? 'Open' : `Open for ${m.cost} ⚡`}</button>}
            {m.status === 'locked' && <span style={{ fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap' }}>{m.cost === 0 ? 'first call' : `${m.cost} ⚡`}</span>}
          </div>
          <p style={{ margin: '8px 0 4px', fontSize: 13 }}>{m.opens}</p>
          <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)', fontStyle: 'italic' }}>{m.why}</p>
          {m.status === 'unlocked' && !m.built && <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--muted)' }}>Open. This part of the town is still being built; it will appear here when it is ready.</p>}
        </div>
      ))}
    </Sheet>
  );
}
