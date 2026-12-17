'use client';

/**
 * Zone3 — back from a call (Derrick, 2026-12-03): a full screen, not a card over a busy room. "After your call with
 * Orbit", the energy counting up, what it gained, and what arrived, with one button to open it and one back to the
 * room. Same look as the daily opener (DailyOpener.tsx). The page folds the sheet behind it so the room is calm.
 */
import { Icon, ICON } from './GoalIcon';
export default function AfterCallScreen({ name, shown, gained, line, hasNew, onOpen, onClose }: {
  name: string; /** the energy count as it climbs */ shown: number; gained: number; line: string;
  /** something from the call is waiting (the Open button) */ hasNew: boolean; onOpen: () => void; onClose: () => void;
}) {
  return (
    <div role="dialog" aria-label={`After your call with ${name}`} style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'radial-gradient(120% 60% at 50% 100%, rgba(251,191,36,0.22), rgba(5,7,15,0) 60%), rgba(5,7,15,0.96)', color: '#f3ecdf', display: 'flex', justifyContent: 'center', animation: 'zo-opener-in .4s ease' }}>
      <style>{`@keyframes zo-opener-in { from { opacity: 0; } to { opacity: 1; } }
        .zo-after { width: 100%; max-width: 480px; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: 10px; padding: calc(28px + env(safe-area-inset-top)) 22px calc(20px + env(safe-area-inset-bottom)); box-sizing: border-box; }
        .zo-after-btn { width: 100%; max-width: 340px; padding: 16px; border-radius: 18px; border: none; font: inherit; font-size: 18px; font-weight: 700; cursor: pointer; }
        .zo-after-btn.main { background: #f3ecdf; color: #0b1020; box-shadow: 0 8px 24px rgba(0,0,0,0.35); }
        .zo-after-btn.quiet { background: rgba(255,255,255,0.08); color: #f3ecdf; border: 1px solid rgba(255,255,255,0.14); }
        .zo-after-btn:active { transform: scale(0.99); }`}</style>
      <div className="zo-after">
        <div style={{ fontSize: 13, letterSpacing: '0.18em', textTransform: 'uppercase', opacity: 0.7, fontWeight: 600 }}>After your call with {name}</div>
        <div style={{ display: 'grid', placeItems: 'center', marginTop: 18, filter: 'drop-shadow(0 6px 18px rgba(251,191,36,0.45))' }} aria-hidden><Icon src={ICON.energyBolt} size={72} /></div>
        <div style={{ fontSize: 64, fontWeight: 800, lineHeight: 1 }}>{shown}</div>
        <div style={{ fontSize: 20, color: 'var(--z3-energy)', fontWeight: 700 }}>{gained > 0 ? `+${gained} energy` : 'Your energy so far'}</div>
        <p style={{ margin: '22px 0 0', fontSize: 18, lineHeight: 1.4, maxWidth: 340, fontWeight: 600 }}>{line}</p>
        <div style={{ height: 28 }} />
        {hasNew && <button type="button" className="zo-after-btn main" onClick={onOpen}>Open it</button>}
        <button type="button" className={`zo-after-btn ${hasNew ? 'quiet' : 'main'}`} onClick={onClose}>Go back home</button>
      </div>
    </div>
  );
}
