'use client';

/**
 * Edg3 Game — the chat with your avatar. Desktop: a right-hand panel beside the town. Phone: a
 * full-screen view opened from the 💬 button. the call events and the avatar's after-call notes
 * land in the same thread, and "Call me now" lives in the header, so the whole daily loop is
 * readable in one place.
 */
import { place } from '@/lib/game/mode';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Label, ICON } from './GoalIcon';

export interface ChatMessage { id: number; role: 'player' | 'avatar' | 'system'; kind: 'chat' | 'call_summary' | 'call_event'; text: string; at: string }

export interface ChatPanelProps {
  firstName: string;
  avatarId: string;
  avatarName: string;
  callTime: string;        // formatted, e.g. "7:00 AM"
  active: boolean;
  inFlight: boolean;
  nextQuestion: string | null;
  busy: boolean;
  onCallNow: () => void;
  /** Bumps whenever the world/calls change so the thread re-fetches (call notes arrive server-side). */
  refreshKey: string;
  /** Phone full-screen mode: shows a back button. */
  onClose?: () => void;
}

function fmtAt(iso: string): string {
  // SQLite datetime('now') is UTC without a zone marker.
  const d = new Date(/Z|[+-]\d\d:\d\d$/.test(iso) ? iso : iso.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  return sameDay ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export default function ChatPanel(props: ChatPanelProps) {
  const { firstName, avatarId, avatarName, callTime, active, inFlight, nextQuestion, busy, onCallNow, refreshKey, onClose } = props;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const head = `/game/avatars/h${avatarId.slice(1)}.webp`;

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/game/chat', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { messages: ChatMessage[] };
      setMessages(data.messages);
    } catch { /* keep what we have */ }
  }, []);

  // Fetch on mount, whenever the world changes, and every 30s while visible (call notes land server-side).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load, refreshKey]);
  useEffect(() => {
    const id = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 30_000);
    return () => window.clearInterval(id);
  }, [load]);
  useEffect(() => { const el = listRef.current; if (el) el.scrollTop = el.scrollHeight; }, [messages.length]);

  const send = async () => {
    const text = input.trim();
    if (!text || sending) return;
    setSending(true); setErr(null); setInput('');
    const optimistic: ChatMessage = { id: -Date.now(), role: 'player', kind: 'chat', text, at: new Date().toISOString() };
    setMessages(m => [...m, optimistic]);
    try {
      const res = await fetch('/api/game/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(data.error || 'Could not send.'); setMessages(m => m.filter(x => x.id !== optimistic.id)); setInput(text); return; }
      setMessages(m => [...m.filter(x => x.id !== optimistic.id), ...(data.messages as ChatMessage[])]);
    } catch {
      setErr('Could not send.'); setMessages(m => m.filter(x => x.id !== optimistic.id)); setInput(text);
    } finally { setSending(false); }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#0d0d16', borderLeft: '1px solid var(--card-border)', color: 'var(--foreground)' }}>
      {/* header */}
      <div style={{ padding: '10px 12px', borderBottom: '1px solid var(--card-border)', display: 'flex', alignItems: 'center', gap: 10 }}>
        {onClose && <button type="button" aria-label="Back" onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--foreground)', fontSize: 20, cursor: 'pointer', padding: '0 4px' }}>←</button>}
        <img src={head} alt="" width={36} height={36} style={{ borderRadius: 18, objectFit: 'cover' }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>{avatarName} <span style={{ width: 7, height: 7, borderRadius: 4, background: 'var(--edg-green)', display: 'inline-block' }} /></div>
          <div style={{ fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {inFlight ? `${avatarName} is calling you now…` : active ? `${avatarName} calls at ${callTime}` : 'Daily calls paused'}
          </div>
        </div>
        <button type="button" className="btn-primary" style={{ padding: '7px 10px', fontSize: 12, whiteSpace: 'nowrap' }} disabled={busy || inFlight} onClick={onCallNow}>{inFlight ? 'Calling…' : <Label icon={ICON.calls} size={15} gap={5}>Call me now</Label>}</button>
      </div>

      {/* thread */}
      <div ref={listRef} style={{ flex: 1, overflowY: 'auto', padding: '12px 12px 4px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {messages.length === 0 && (
          <div style={{ color: 'var(--muted)', fontSize: 13, textAlign: 'center', margin: 'auto 0', padding: 16 }}>
            This is where you and {avatarName} talk. Say hi, or ask what&apos;s new {place('in town', 'in the room')}. The calls show up here too.
          </div>
        )}
        {messages.map(m => {
          if (m.role === 'system') return (
            <div key={m.id} style={{ alignSelf: 'center', maxWidth: '92%', fontSize: 12, color: 'var(--edg-fg-soft)', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--card-border)', borderRadius: 12, padding: '6px 10px', textAlign: 'center' }}>
              {m.text}<div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 2 }}>{fmtAt(m.at)}</div>
            </div>
          );
          const mine = m.role === 'player';
          return (
            <div key={m.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexDirection: mine ? 'row-reverse' : 'row' }}>
              {!mine && <img src={head} alt="" width={26} height={26} style={{ borderRadius: 13, objectFit: 'cover', flexShrink: 0 }} />}
              <div style={{ maxWidth: '78%' }}>
                {m.kind === 'call_summary' && <div style={{ fontSize: 10, color: '#fbbf24', marginBottom: 2, letterSpacing: 0.5 }}>AFTER THE CALL</div>}
                <div style={{ padding: '8px 11px', borderRadius: 14, borderBottomRightRadius: mine ? 4 : 14, borderBottomLeftRadius: mine ? 14 : 4, background: mine ? 'var(--edg-indigo)' : 'rgba(255,255,255,0.08)', color: mine ? '#fff' : 'var(--foreground)', fontSize: 14, lineHeight: 1.35, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{m.text}</div>
                <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 2, textAlign: mine ? 'right' : 'left' }}>{fmtAt(m.at)}</div>
              </div>
            </div>
          );
        })}
        {sending && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <img src={head} alt="" width={26} height={26} style={{ borderRadius: 13, objectFit: 'cover' }} />
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>{avatarName} is typing…</div>
          </div>
        )}
      </div>

      {nextQuestion && (
        <div style={{ margin: '0 12px 6px', fontSize: 11, color: 'var(--muted)' }}>Next call: “{nextQuestion}”</div>
      )}
      {err && <div style={{ margin: '0 12px 6px', fontSize: 12, color: 'var(--danger)' }}>{err}</div>}

      {/* composer */}
      <form onSubmit={e => { e.preventDefault(); void send(); }} style={{ display: 'flex', gap: 8, padding: '8px 12px 12px', borderTop: '1px solid var(--card-border)' }}>
        <input value={input} onChange={e => setInput(e.target.value)} placeholder={`Talk to ${avatarName}…`} maxLength={600} className="input" style={{ flex: 1, minWidth: 0 }} aria-label={`Message ${avatarName}`} />
        <button type="submit" className="btn-primary" disabled={sending || !input.trim()} style={{ padding: '8px 14px' }} aria-label="Send">➤</button>
      </form>
      <div style={{ padding: '0 12px 10px', fontSize: 10, color: 'var(--muted)' }}>{firstName}, {avatarName} only knows what you&apos;ve shared on calls and here.</div>
    </div>
  );
}
