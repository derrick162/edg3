'use client';

/**
 * Edg3 Game — the message view. One translucent slate-blue panel over the live town: a short,
 * non-private update from the avatar and ONE action that takes the player to the relevant object.
 * Desktop: floats beside the character (anchored to the projected head position). Phone: a
 * bottom sheet. Private call content (what the player actually said) never appears here; it is
 * only on the reveal card after the player walks up to the thing.
 */
import type { WorldStateItem } from '@/lib/game/engine';

export interface MessagePanelProps {
  open: boolean;
  onClose: () => void;
  avatarName: string;
  headUrl: string;
  pending: WorldStateItem[];
  callTime: string;
  inFlight: boolean;
  /** Screen position of the character's head inside the stage, when docked beside them. */
  anchor: { x: number; y: number } | null;
  docked: boolean;
  onGoTo: (item: WorldStateItem) => void;
  onShow: (item: WorldStateItem) => void;
  onCallNow: () => void;
}

/** Non-private copy for the update: kinds and names only, never the echo of the call. */
export function updateCopy(avatarName: string, pending: WorldStateItem[], callTime: string, inFlight: boolean): { title: string; body: string; action: { label: string; kind: 'town' | 'avatar' | 'ambient' | 'call' } | null; target: WorldStateItem | null } {
  if (inFlight) return { title: 'Edge is calling', body: `Pick up: one question, up to three minutes. ${avatarName} will have something for you after.`, action: null, target: null };
  if (!pending.length) return { title: 'All quiet', body: `Nothing new since the last call. Edge calls at ${callTime}, or call now and see what changes.`, action: { label: '📞 Call me now', kind: 'call' }, target: null };
  const town = pending.find(i => i.kind === 'town');
  const avatar = pending.find(i => i.kind === 'avatar');
  const ambient = pending.find(i => i.kind === 'ambient');
  const parts: string[] = [];
  if (town) parts.push(`something new showed up near the ${town.x !== undefined && town.y !== undefined && town.y < 7 ? 'workshop' : 'plaza'}`);
  if (avatar) parts.push(`I came back with something to wear`);
  if (ambient) parts.push(`the air feels different tonight`);
  const body = `Back from the call. ${parts.join(', ').replace(/^./, c => c.toUpperCase())}.`;
  if (town) return { title: `${avatarName} · after the call`, body, action: { label: '➜ Take me there', kind: 'town' }, target: town };
  if (avatar) return { title: `${avatarName} · after the call`, body, action: { label: '✨ Show me', kind: 'avatar' }, target: avatar };
  return { title: `${avatarName} · after the call`, body, action: { label: '✨ Show me', kind: 'ambient' }, target: ambient! };
}

export default function MessagePanel(p: MessagePanelProps) {
  if (!p.open) return null;
  const c = updateCopy(p.avatarName, p.pending, p.callTime, p.inFlight);
  const act = () => {
    if (!c.action) return;
    if (c.action.kind === 'call') p.onCallNow();
    else if (c.action.kind === 'town' && c.target) p.onGoTo(c.target);
    else if (c.target) p.onShow(c.target);
    p.onClose();
  };
  const surface: React.CSSProperties = {
    background: 'rgba(48, 62, 104, 0.72)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)',
    border: '1px solid rgba(160, 176, 220, 0.38)', boxShadow: '0 12px 40px rgba(5, 8, 20, 0.45)', color: '#eef2ff',
  };
  const docked = p.docked && p.anchor;
  const style: React.CSSProperties = docked
    ? { position: 'absolute', left: Math.max(12, p.anchor!.x + 48), top: Math.max(12, p.anchor!.y - 20), width: 300, borderRadius: 16, padding: 14, zIndex: 8, transition: 'left 120ms linear, top 120ms linear' }
    : { position: 'absolute', left: 0, right: 0, bottom: 0, borderRadius: '18px 18px 0 0', padding: '14px 16px calc(16px + env(safe-area-inset-bottom))', zIndex: 8 };
  return (
    <div role="dialog" aria-label="Message" style={{ ...surface, ...style }} data-testid="message-panel">
      {docked && <div style={{ position: 'absolute', left: -9, top: 24, width: 0, height: 0, borderTop: '8px solid transparent', borderBottom: '8px solid transparent', borderRight: '9px solid rgba(160, 176, 220, 0.5)' }} />}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
        <img src={p.headUrl} alt="" width={30} height={30} style={{ borderRadius: 15, objectFit: 'cover', border: '1px solid rgba(255,255,255,0.25)' }} />
        <div style={{ fontWeight: 600, fontSize: 14, flex: 1 }}>{c.title}</div>
        <button type="button" aria-label="Close" onClick={p.onClose} style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', color: '#eef2ff', borderRadius: 9, width: 28, height: 28, cursor: 'pointer' }}>✕</button>
      </div>
      <p style={{ margin: '0 0 12px', fontSize: 14, lineHeight: 1.45, color: '#e3e9ff' }}>{c.body}</p>
      {c.action && (
        <button type="button" onClick={act} style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1px solid rgba(255, 214, 120, 0.55)', background: 'linear-gradient(180deg, rgba(255, 205, 100, 0.22), rgba(255, 180, 60, 0.12))', color: '#ffe3a3', fontWeight: 600, fontSize: 14, cursor: 'pointer' }}>
          {c.action.label}
        </button>
      )}
      {!docked && <div style={{ textAlign: 'center', fontSize: 11, color: 'rgba(227,233,255,0.6)', marginTop: 8 }}>Edge calls at {p.callTime}</div>}
    </div>
  );
}
