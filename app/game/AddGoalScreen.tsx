'use client';

/**
 * Zone3 (2026-12-03): "Add your own goal". Derrick, reading Finch reviews: people use it as a daily task list, so a
 * player can type a goal of their own and pick any icon from the set for it. A screen of its own over the room (like
 * the guide's card): the words, the icon grid, Save. The goal joins today's list when there is room, else it waits
 * in the Mine tab of All goals.
 */
import { useEffect, useRef, useState } from 'react';
import { CUSTOM_GOAL_ICONS, customGoalIconSrc } from '@/lib/game/customGoalIcons';
import { Icon } from './GoalIcon';

const TEXT_MAX = 60;

export function AddGoalScreen({ onClose, onSaved }: { onClose: () => void; /** saved: `added` says whether it made today's list */ onSaved: (added: boolean, text: string) => void }) {
  const [text, setText] = useState('');
  const [icon, setIcon] = useState<string>(CUSTOM_GOAL_ICONS[0].key);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { inputRef.current?.focus(); }, []);
  const ready = text.trim().length >= 2 && !saving;

  const save = async () => {
    if (!ready) return;
    setSaving(true); setError(null);
    try {
      const res = await fetch('/api/game/goals/custom', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: text.trim(), icon }) });
      const j = (await res.json().catch(() => ({}))) as { error?: string; added?: boolean; goal?: { text: string } };
      if (!res.ok) { setError(j.error ?? 'Could not save that goal.'); return; }
      onSaved(!!j.added, j.goal?.text ?? text.trim());
    } catch { setError('Could not save that goal.'); }
    finally { setSaving(false); }
  };

  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 20, background: '#05070f', color: '#fff', display: 'flex', flexDirection: 'column', paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 12px 10px 16px' }}>
        <div style={{ flex: 1, fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, color: 'rgba(255,255,255,0.65)' }}>Your own goal</div>
        <button type="button" aria-label="Back to the room" title="Back to the room" onClick={onClose} style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.14)', color: '#fff', width: 36, height: 36, borderRadius: 18, fontSize: 20, lineHeight: 1, cursor: 'pointer' }}>×</button>
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: '0 16px 16px', minHeight: 0 }}>
        <label htmlFor="custom-goal-text" style={{ display: 'block', fontSize: 14, color: 'rgba(255,255,255,0.78)', marginBottom: 8 }}>What do you want to do each day?</label>
        <div className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px' }}>
          <span aria-hidden="true" style={{ width: 32, display: 'grid', placeItems: 'center', flex: 'none' }}><Icon src={customGoalIconSrc(icon) ?? ''} size={24} /></span>
          <input id="custom-goal-text" ref={inputRef} value={text} maxLength={TEXT_MAX} placeholder="Read ten pages" autoComplete="off" enterKeyHint="done"
            onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void save(); }}
            style={{ flex: 1, minWidth: 0, background: 'transparent', border: 'none', outline: 'none', color: '#fff', fontSize: 16, fontWeight: 600, padding: '6px 0' }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--muted)', margin: '6px 2px 14px' }}><span>Tap when done, +1 energy</span><span>{text.length}/{TEXT_MAX}</span></div>
        <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, color: 'rgba(255,255,255,0.65)', marginBottom: 8 }}>Pick an icon</div>
        <div role="radiogroup" aria-label="Icon" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(56px, 1fr))', gap: 8 }}>
          {CUSTOM_GOAL_ICONS.map(i => {
            const on = i.key === icon;
            return (
              <button key={i.key} type="button" role="radio" aria-checked={on} aria-label={i.label} title={i.label} onClick={() => setIcon(i.key)}
                style={{ height: 56, borderRadius: 14, display: 'grid', placeItems: 'center', cursor: 'pointer', padding: 0,
                  background: on ? 'var(--z3-energy-tint)' : 'rgba(255,255,255,0.06)', border: `2px solid ${on ? 'var(--z3-energy)' : 'rgba(255,255,255,0.1)'}` }}>
                <Icon src={customGoalIconSrc(i.key) ?? ''} size={28} />
              </button>
            );
          })}
        </div>
        {error && <p style={{ color: 'var(--warning)', fontSize: 13, margin: '12px 0 0' }}>{error}</p>}
      </div>
      <div style={{ padding: '8px 16px 16px', display: 'flex', gap: 8 }}>
        <button type="button" className="btn-secondary" style={{ flex: 1, padding: '12px 14px', fontSize: 15, fontWeight: 600 }} onClick={onClose}>Cancel</button>
        <button type="button" className="btn-primary" style={{ flex: 2, padding: '12px 14px', fontSize: 15, fontWeight: 600 }} disabled={!ready} onClick={() => void save()}>{saving ? 'Saving…' : 'Save goal'}</button>
      </div>
    </div>
  );
}
