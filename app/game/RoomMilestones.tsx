'use client';

/**
 * Zone3 room — the Milestones tab (Derrick, 2026-12-03): the big firsts with the guide and a few longer ones, each ticked
 * automatically with the day it happened. Read only; lib/game/roomMilestones.ts decides what is done.
 */
import { useEffect, useState } from 'react';
import { Icon, DoneMark } from './GoalIcon';
import type { RoomMilestoneView } from '@/lib/game/roomMilestones';

const fmt = (d: string) => { const t = new Date(d + 'T12:00:00'); return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString([], { month: 'short', day: 'numeric' }); };

export function RoomMilestones({ avatarName, refreshKey }: { avatarName: string; refreshKey?: number }) {
  const [data, setData] = useState<{ done: number; total: number; milestones: RoomMilestoneView[] } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let on = true;
    fetch('/api/game/room-milestones', { cache: 'no-store' }).then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(j => { if (on) setData(j); }).catch(() => { if (on) setFailed(true); });
    return () => { on = false; };
  }, [refreshKey]);
  if (failed) return <p style={{ opacity: 0.75, fontSize: 14 }}>Could not load your milestones. Try again in a moment.</p>;
  if (!data) return <p style={{ opacity: 0.6, fontSize: 14 }}>Loading…</p>;
  const name = (t: string) => t.replace(/Orbit/g, avatarName);
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', padding: '2px 2px 4px' }}>
        <span style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', opacity: 0.65, fontWeight: 600 }}>Milestones with {avatarName}</span>
        <span style={{ fontSize: 13, color: 'var(--z3-energy)', fontWeight: 700 }}>{data.done} of {data.total}</span>
      </div>
      {data.milestones.map(m => (
        <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', borderRadius: 14, background: m.done ? 'var(--z3-energy-tint)' : 'rgba(255,255,255,0.04)', border: `1px solid ${m.done ? 'var(--z3-energy-border)' : 'rgba(255,255,255,0.08)'}` }}>
          <span style={{ opacity: m.done ? 1 : 0.45, flex: 'none', display: 'grid', placeItems: 'center' }}><Icon src={m.icon} size={30} /></span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 15, opacity: m.done ? 1 : 0.85 }}>{name(m.title)}</div>
            <div style={{ fontSize: 12.5, opacity: 0.7 }}>{m.done && m.on ? `Done ${fmt(m.on)}` : name(m.how)}</div>
          </div>
          {m.done && <DoneMark />}
        </div>
      ))}
    </div>
  );
}
