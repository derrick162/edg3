'use client';

/**
 * Zone3 room — the Milestones tab (Derrick, 2026-12-03): the big firsts with the guide and a few longer ones, each ticked
 * automatically with the day it happened. Still to do comes first; finished ones sit under Done at the bottom
 * (Derrick, 2026-12-03). Tap one for what it is and how to get it. Read only; lib/game/roomMilestones.ts
 * decides what is done.
 */
import { Fragment, useEffect, useState } from 'react';
import { Icon, DoneMark } from './GoalIcon';
import type { RoomMilestoneView } from '@/lib/game/roomMilestones';

const fmt = (d: string) => { const t = new Date(d + 'T12:00:00'); return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString([], { month: 'short', day: 'numeric' }); };

export function RoomMilestones({ avatarName, refreshKey }: { avatarName: string; refreshKey?: number }) {
  const [data, setData] = useState<{ done: number; total: number; milestones: RoomMilestoneView[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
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
      {[...data.milestones.filter(m => !m.done), ...data.milestones.filter(m => m.done)].map((m, i, all) => {
        const isOpen = open === m.id;
        const lit = m.done || !!m.ready;
        const line = m.done && m.on ? `Done ${fmt(m.on)}${m.progress ? `. ${m.progress}` : ''}` : m.progress ? m.progress : name(m.how);
        const firstDone = m.done && (i === 0 || !all[i - 1].done);
        return (
          <Fragment key={m.id}>
          {firstDone && <div style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', opacity: 0.55, fontWeight: 600, padding: '10px 2px 0' }}>Done</div>}
          <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : m.id)}
            style={{ all: 'unset', boxSizing: 'border-box', cursor: 'pointer', display: 'block', padding: '9px 10px', borderRadius: 14, background: lit ? 'var(--z3-energy-tint)' : 'rgba(255,255,255,0.04)', border: `1px solid ${lit ? 'var(--z3-energy-border)' : 'rgba(255,255,255,0.08)'}` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ opacity: lit ? 1 : 0.45, flex: 'none', display: 'grid', placeItems: 'center' }}><Icon src={m.icon} size={30} /></span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 15, opacity: lit ? 1 : 0.85 }}>{name(m.title)}</div>
                <div style={{ fontSize: 12.5, opacity: 0.7 }}>{line}</div>
              </div>
              {m.done ? <DoneMark /> : <span aria-hidden style={{ opacity: 0.5, fontSize: 12, transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}>▾</span>}
            </div>
            {isOpen && (
              <div style={{ marginTop: 8, paddingLeft: 40, fontSize: 13, lineHeight: 1.45 }}>
                <div style={{ opacity: 0.9 }}>{name(m.about)}</div>
                <div style={{ marginTop: 4, opacity: 0.7 }}><span style={{ fontWeight: 600 }}>How: </span>{name(m.how)}</div>
              </div>
            )}
          </button>
          </Fragment>
        );
      })}
    </div>
  );
}
