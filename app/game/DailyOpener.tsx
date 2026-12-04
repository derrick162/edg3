'use client';

/**
 * Zone3 — the daily opener: the first screen on the first open of each day (Derrick, 2026-12-03, after Finch's
 * day screen). "Day N", one introspective line, the day's picture with the daily inspiration on it, the energy ask,
 * and Start today. Shown over the room so the room is ready behind it. Content: lib/game/dailyOpener.ts.
 */
import { useEffect, useState } from 'react';
import { dailyOpener, energyAsk } from '@/lib/game/dailyOpener';
import { Icon, ICON } from './GoalIcon';

export default function DailyOpener({ day, avatarId, avatarName, onStart }: { day: number; avatarId: string; avatarName: string; onStart: () => void }) {
  const o = dailyOpener(day);
  const [leaving, setLeaving] = useState(false);
  const [picMissing, setPicMissing] = useState(false);
  useEffect(() => { if (!leaving) return; const t = window.setTimeout(onStart, 320); return () => window.clearTimeout(t); }, [leaving, onStart]);
  // the last word of the line in amber, the way the energy count is
  const words = o.line.split(' ');
  const last = words.pop() ?? '';

  return (
    <div role="dialog" aria-label={`Day ${day}`} style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'radial-gradient(120% 60% at 50% 100%, rgba(251,146,60,0.22), rgba(5,7,15,0) 60%), #05070f', color: '#f3ecdf', display: 'flex', justifyContent: 'center', opacity: leaving ? 0 : 1, transition: 'opacity .32s', animation: 'zo-opener-in .5s ease' }}>
      <style>{`@keyframes zo-opener-in { from { opacity: 0; } to { opacity: 1; } }
        .zo-opener { width: 100%; max-width: 480px; height: 100%; display: flex; flex-direction: column; align-items: center; text-align: center; padding: calc(28px + env(safe-area-inset-top)) 22px calc(20px + env(safe-area-inset-bottom)); box-sizing: border-box; overflow-y: auto; }
        .zo-opener-card { position: relative; width: min(100%, 340px); aspect-ratio: 1; border-radius: 22px; overflow: hidden; background: #0b1020; box-shadow: 0 18px 50px rgba(0,0,0,0.5); flex: none; }
        .zo-opener-card img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
        .zo-opener-text { position: absolute; left: 0; right: 0; top: 0; padding: 22px 20px 64px; background: linear-gradient(180deg, rgba(5,7,15,0.74) 0%, rgba(5,7,15,0.55) 50%, rgba(5,7,15,0) 100%); }
        .zo-opener-btn { width: 100%; max-width: 340px; padding: 16px; border-radius: 18px; border: none; font: inherit; font-size: 18px; font-weight: 700; background: #f3ecdf; color: #0b1020; cursor: pointer; box-shadow: 0 8px 24px rgba(0,0,0,0.35); }
        .zo-opener-btn:active { transform: scale(0.99); }`}</style>
      <div className="zo-opener">
        <div style={{ fontSize: 13, letterSpacing: '0.18em', textTransform: 'uppercase', opacity: 0.7, fontWeight: 600 }}>Day {day}</div>
        <h1 style={{ margin: '10px 0 0', fontSize: 26, lineHeight: 1.2, fontWeight: 800, maxWidth: 340 }}>{o.title}</h1>
        <div style={{ flex: 1, minHeight: 18 }} />
        <div className="zo-opener-card">
          {!picMissing && <img src={o.picture} alt="" onError={() => setPicMissing(true)} />}
          <div className="zo-opener-text">
            <div style={{ fontSize: 11, letterSpacing: '0.16em', textTransform: 'uppercase', opacity: 0.85, fontWeight: 600 }}>Daily inspiration</div>
            <div style={{ fontSize: 24, lineHeight: 1.22, fontWeight: 800, marginTop: 8, textShadow: '0 1px 3px rgba(0,0,0,0.55), 0 2px 14px rgba(0,0,0,0.55)' }}>
              {words.join(' ')} <span style={{ color: '#fbbf24' }}>{last}</span>
            </div>
          </div>
        </div>
        <div style={{ flex: 1, minHeight: 18 }} />
        <div style={{ display: 'grid', placeItems: 'center', filter: 'drop-shadow(0 4px 14px rgba(251,191,36,0.45))' }} aria-hidden><Icon src={ICON.energyBolt} size={52} /></div>
        <p style={{ margin: '12px 0 0', fontSize: 18, lineHeight: 1.4, maxWidth: 340, fontWeight: 600 }}>{energyAsk(avatarId, avatarName)}</p>
        <div style={{ flex: 1, minHeight: 18 }} />
        <button type="button" className="zo-opener-btn" onClick={() => setLeaving(true)} disabled={leaving}>Start today</button>
      </div>
    </div>
  );
}
