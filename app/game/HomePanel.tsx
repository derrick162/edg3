'use client';

/**
 * Zone3 Home: the avatar's energy (⚡) and today's goals from the starter plan (up to 7). Each goal has
 * one action: 📞 a call from the avatar that asks that goal's question, 📷 a photo, or a simple Done.
 * Completing a goal earns energy once per day; the list resets at midnight in the player's timezone.
 */
import { useCallback, useEffect, useState } from 'react';

interface TodayGoal { id: string; emoji: string; text: string; kind: 'call' | 'photo' | 'check'; energy: number; done: boolean; doneAt: string | null; source: string | null }
interface CatalogGoal { id: string; emoji: string; text: string; kind: 'call' | 'photo' | 'check'; energy: number; inPlan: boolean }
interface GoalsView { energy: number; goals: TodayGoal[]; roomClean: boolean; callingGoalId: string | null; recommended: CatalogGoal[]; catalog: CatalogGoal[]; max: number }

function Sheet({ children, onClose, title, docked }: { children: React.ReactNode; onClose: () => void; title: React.ReactNode; docked?: boolean }) {
  // docked = over the 3D living room: a column on the right (desktop) or a bottom sheet (phones); no dark backdrop
  const outer: React.CSSProperties = docked
    ? { position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 12 }
    : { position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'grid', placeItems: 'center', padding: 12, zIndex: 12 };
  const inner: React.CSSProperties = docked
    ? { position: 'absolute', pointerEvents: 'auto', right: 12, top: 64, bottom: 12, width: 'min(380px, calc(100% - 24px))', overflowY: 'auto', padding: 14, color: 'var(--foreground)', background: 'rgba(17,17,24,0.82)', backdropFilter: 'blur(10px)' }
    : { width: 'min(560px, 100%)', maxHeight: '92vh', overflowY: 'auto', padding: 16, color: 'var(--foreground)', background: '#111118' };
  return (
    <div onClick={docked ? undefined : onClose} style={outer}>
      <div onClick={e => e.stopPropagation()} className="glass-card zo-home-sheet" style={inner}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 20, cursor: 'pointer' }}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export default function HomePanel({ avatarId, avatarName, firstName, inFlight, busy, onClose, onCall, onPhoto, onCaptures, onStorage, storedCount, onEnergy, docked, onRoom }: {
  avatarId: string; avatarName: string; firstName: string; inFlight: boolean; busy: boolean;
  onClose: () => void; onCall: (goalId: string) => void; onPhoto: (goal: { id: string; text: string }) => void; onCaptures: () => void; onStorage: () => void; storedCount: number; onEnergy: () => void;
  docked?: boolean; onRoom?: (clean: boolean) => void;
}) {
  const [goals, setGoals] = useState<TodayGoal[] | null>(null);
  const [energy, setEnergy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [callingGoal, setCallingGoal] = useState<string | null>(null); // the goal whose call is in flight (server truth, local until it answers)
  const [recommended, setRecommended] = useState<CatalogGoal[]>([]);
  const [catalog, setCatalog] = useState<CatalogGoal[]>([]);
  const [max, setMax] = useState(7);
  const [inventory, setInventory] = useState(false);   // the all-goals view
  const [saving, setSaving] = useState(false);
  const withAvatar = (t: string) => t.replace(/\{avatar\}/g, avatarName);

  const load = useCallback(async () => {
    try { const res = await fetch('/api/game/goals', { cache: 'no-store' }); if (!res.ok) throw new Error('HTTP'); const j = (await res.json()) as GoalsView; setGoals(j.goals); setEnergy(j.energy); setCallingGoal(j.callingGoalId); setRecommended(j.recommended ?? []); setCatalog(j.catalog ?? []); setMax(j.max ?? 7); onRoom?.(j.roomClean); }
    catch { setError('Could not load your goals.'); }
  }, [onRoom]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);
  // a call in flight may complete a goal: refresh while it is
  useEffect(() => { if (!inFlight) return; const id = window.setInterval(() => { void load(); }, 5000); return () => window.clearInterval(id); }, [inFlight, load]);

  const check = async (g: TodayGoal) => {
    setChecking(g.id);
    try {
      const res = await fetch('/api/game/goals', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ goalId: g.id, source: 'check' }) });
      const j = (await res.json().catch(() => ({}))) as { error?: string; gained?: number; energy?: number };
      if (!res.ok) { setError(j.error ?? 'Could not complete that.'); return; }
      setFlash(`+${j.gained ?? 0} ⚡`); window.setTimeout(() => setFlash(null), 1800);
      await load(); onEnergy();
    } finally { setChecking(null); }
  };

  /** Replace the goal list (catalog ids only). */
  const savePlan = async (ids: string[]) => {
    setSaving(true); setError(null);
    try {
      const res = await fetch('/api/game/goals', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) });
      const j = (await res.json().catch(() => ({}))) as GoalsView & { error?: string };
      if (!res.ok) { setError(j.error ?? 'Could not change your goals.'); return; }
      setGoals(j.goals); setEnergy(j.energy); setRecommended(j.recommended ?? []); setCatalog(j.catalog ?? []); setMax(j.max ?? 7); onRoom?.(j.roomClean);
    } finally { setSaving(false); }
  };
  const planIds = goals?.map(g => g.id) ?? [];
  const addGoal = (id: string) => { if (planIds.length >= max || planIds.includes(id)) return; void savePlan([...planIds, id]); };
  const removeGoal = (id: string) => { if (planIds.length <= 1) return; void savePlan(planIds.filter(x => x !== id)); };
  const kindLabel = (k: CatalogGoal['kind']) => k === 'call' ? `${avatarName} calls and asks` : k === 'photo' ? 'take a photo' : 'tap when done';

  const doneCount = goals?.filter(g => g.done).length ?? 0;
  const allDone = !!goals && goals.length > 0 && doneCount === goals.length;
  const bigBtn: React.CSSProperties = { width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', fontSize: 15, fontWeight: 600, marginTop: 8 };

  if (inventory) return (
    <Sheet onClose={onClose} title={<span>🗂️ All goals</span>} docked={docked}>
      <p style={{ margin: '0 0 10px', color: 'var(--muted)', fontSize: 13 }}>Pick up to {max} for your day. {planIds.length} of {max} on your list.</p>
      {error && <p style={{ color: 'var(--warning)', fontSize: 13 }}>{error}</p>}
      {(['check', 'photo', 'call'] as const).map(kind => (
        <div key={kind} style={{ marginBottom: 10 }}>
          <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, color: 'var(--muted)', marginBottom: 6 }}>{kind === 'check' ? 'Quick ones' : kind === 'photo' ? 'With a photo' : `${avatarName} calls`}</div>
          {catalog.filter(g => g.kind === kind).map(g => (
            <div key={g.id} className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', marginBottom: 8 }}>
              <span style={{ fontSize: 22, width: 30, textAlign: 'center' }}>{g.emoji}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{withAvatar(g.text)}</div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>+{g.energy} ⚡ · {kindLabel(g.kind)}</div>
              </div>
              {g.inPlan
                ? <button type="button" className="btn-secondary" style={{ padding: '8px 12px', fontSize: 13, whiteSpace: 'nowrap' }} disabled={saving || planIds.length <= 1} onClick={() => removeGoal(g.id)}>On my list ✓</button>
                : <button type="button" className="btn-primary" style={{ padding: '8px 12px', fontSize: 13, whiteSpace: 'nowrap' }} disabled={saving || planIds.length >= max} onClick={() => addGoal(g.id)}>Add</button>}
            </div>
          ))}
        </div>
      ))}
      <button type="button" className="btn-primary" style={bigBtn} onClick={() => setInventory(false)}><span>← Back to today</span></button>
    </Sheet>
  );

  return (
    <Sheet onClose={onClose} title={<span>🏠 Home</span>} docked={docked}>
      <div className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 12, marginBottom: 12 }}>
        <img src={`/game/avatars/h${avatarId.slice(1)}.webp`} alt="" width={56} height={56} style={{ width: 56, height: 56, borderRadius: 28, objectFit: 'cover' }} />
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 700, fontSize: 16 }}>{avatarName}</div>
          <div style={{ fontSize: 13, color: 'var(--muted)' }}>{firstName}&apos;s companion · {doneCount}/{goals?.length ?? 0} goals today</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 26, fontWeight: 800, lineHeight: 1 }}>⚡ {energy ?? '…'}</div>
          <div style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 1 }}>energy{flash ? ` · ${flash}` : ''}</div>
        </div>
      </div>

      <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, color: 'var(--muted)', marginBottom: 6 }}>Today&apos;s goals</div>
      {error && <p style={{ color: 'var(--warning)', fontSize: 13 }}>{error}</p>}
      {goals?.map(g => (
        <div key={g.id} className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', marginBottom: 8, opacity: g.done ? 0.6 : 1 }}>
          <span style={{ fontSize: 24, width: 32, textAlign: 'center' }}>{g.emoji}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 15, textDecoration: g.done ? 'line-through' : 'none' }}>{withAvatar(g.text)}</div>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>{g.done ? `Done · +${g.energy} ⚡` : `+${g.energy} ⚡ · ${g.kind === 'call' ? `${avatarName} calls and asks` : g.kind === 'photo' ? 'take a photo' : 'tap when done'}`}</div>
          </div>
          {g.done ? <span style={{ width: 36, height: 36, borderRadius: 18, display: 'grid', placeItems: 'center', background: 'var(--edg-indigo, #6366f1)', color: '#fff', fontWeight: 800 }}>✓</span>
            : g.kind === 'call' ? <button type="button" className={callingGoal === g.id ? 'btn-primary' : inFlight ? 'btn-secondary' : 'btn-primary'} style={{ padding: '8px 12px', fontSize: 13, whiteSpace: 'nowrap' }} disabled={busy || inFlight} title={inFlight && callingGoal !== g.id ? 'One call at a time' : undefined} onClick={() => { setCallingGoal(g.id); onCall(g.id); }}>{callingGoal === g.id && inFlight ? 'Calling…' : inFlight ? 'Line busy' : '📞 Call me'}</button>
            : g.kind === 'photo' ? <button type="button" className="btn-primary" style={{ padding: '8px 12px', fontSize: 13, whiteSpace: 'nowrap' }} onClick={() => onPhoto({ id: g.id, text: withAvatar(g.text) })}>📷 Photo</button>
            : <button type="button" className="btn-secondary" style={{ padding: '8px 12px', fontSize: 13, whiteSpace: 'nowrap' }} disabled={checking === g.id} onClick={() => void check(g)}>{checking === g.id ? '…' : 'Done'}</button>}
        </div>
      ))}
      {goals && goals.length === 0 && <p style={{ color: 'var(--muted)', fontSize: 13 }}>No goals yet.</p>}
      {allDone && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, color: 'var(--muted)', marginBottom: 6 }}>All done today. Up for one more?</div>
          {recommended.map(g => (
            <div key={g.id} className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', marginBottom: 8 }}>
              <span style={{ fontSize: 22, width: 30, textAlign: 'center' }}>{g.emoji}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{withAvatar(g.text)}</div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>+{g.energy} ⚡ · {kindLabel(g.kind)}</div>
              </div>
              <button type="button" className="btn-primary" style={{ padding: '8px 12px', fontSize: 13, whiteSpace: 'nowrap' }} disabled={saving || planIds.length >= max} title={planIds.length >= max ? `Your list is full (${max}). Remove one in All goals.` : undefined} onClick={() => addGoal(g.id)}>Add</button>
            </div>
          ))}
          {planIds.length >= max && <p style={{ color: 'var(--muted)', fontSize: 12, margin: '0 0 6px' }}>Your list is full ({max}). Swap one out in All goals.</p>}
        </div>
      )}
      <button type="button" className="btn-secondary" style={bigBtn} onClick={() => setInventory(true)}><span>🗂️ All goals</span><span style={{ color: 'var(--muted)', fontSize: 13 }}>{planIds.length} of {max} on your list ›</span></button>
      <p style={{ color: 'var(--muted)', fontSize: 12, margin: '12px 0 4px' }}>Goals reset every day. Energy stays with {avatarName}.</p>
      <button type="button" className="btn-secondary" style={bigBtn} onClick={onCaptures}><span>📸 Photo album</span><span style={{ color: 'var(--muted)', fontSize: 13 }}>›</span></button>
      <button type="button" className="btn-secondary" style={bigBtn} onClick={onStorage}><span>🗃️ Your storage</span><span style={{ color: 'var(--muted)', fontSize: 13 }}>{storedCount > 0 ? `${storedCount} ${storedCount === 1 ? 'thing' : 'things'} ›` : 'empty ›'}</span></button>
    </Sheet>
  );
}
