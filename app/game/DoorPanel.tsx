'use client';

/**
 * Zone3 → Milestones → "A friend leaves something at your door". Two faces of one panel:
 *  - the mailbox (opened at the box by the front door): letters newest first, the newest unread one read aloud by the
 *    companion (its ElevenLabs voice when the key is set, else the device's voice), ⚡ once per letter;
 *  - the invites (from Milestones or Home): type a friend's first name, get a link to send them, watch its state.
 * The friend's number is never shown here; the server never stores it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { InviteView, LetterView } from '@/lib/game/door';

interface View { unlocked: boolean; invites: InviteView[]; letters: LetterView[]; unopened: number; maxOpen: number; inviteDays: number }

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

/** Buttons on the cream letter paper (the glass buttons vanish on it). */
const paperBtn: React.CSSProperties = { padding: '6px 12px', fontSize: 13, fontFamily: 'inherit', borderRadius: 10, border: '1px solid #c9b79a', background: '#fffaf0', color: '#3a2a1c', cursor: 'pointer' };
const stateLabel: Record<InviteView['state'], string> = { open: 'link ready to send', calling: 'on the call now', done: 'letter delivered', expired: 'link expired', revoked: 'removed', spent: 'link used up' };

export function DoorPanel({ onClose, avatarName, firstName, mode, onEnergy, onChanged, speak, stopVoice }: {
  onClose: () => void; avatarName: string; firstName: string;
  /** 'mailbox' opens on the letters and reads the newest unread one; 'invite' opens on the share links */
  mode: 'mailbox' | 'invite';
  onEnergy: (gained: number, total: number) => void; onChanged: () => void;
  speak: (text: string, voiceUrl: string | null) => void; stopVoice: () => void;
}) {
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'letters' | 'invites'>(mode === 'mailbox' ? 'letters' : 'invites');
  const [name, setName] = useState('');
  const [video, setVideo] = useState('');
  const [advanced, setAdvanced] = useState(false);
  const [busy, setBusy] = useState(false);
  const [openLetter, setOpenLetter] = useState<LetterView | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const autoRead = useRef(mode === 'mailbox');

  const load = useCallback(async () => {
    try { const res = await fetch('/api/game/door', { cache: 'no-store' }); if (!res.ok) throw new Error('HTTP'); const j = (await res.json()) as View; setView(j); return j; }
    catch { setError('Could not load your mailbox.'); return null; }
  }, []);

  /** Read a letter: the companion speaks (its voice, else the device's), and the first opening earns ⚡. */
  const read = useCallback(async (l: LetterView) => {
    setOpenLetter(l);
    const speech = `${l.intro} Here it is. ${l.body.replace(/\s*\n+\s*/g, ' ')}`;
    if (l.voiceUrl) speak(speech, l.voiceUrl);
    else { stopVoice(); try { const u = new SpeechSynthesisUtterance(speech); u.rate = 0.95; window.speechSynthesis?.speak(u); } catch { /* no device voice */ } }
    if (!l.openedAt) {
      try {
        const res = await fetch(`/api/game/door/letters/${l.id}/open`, { method: 'POST' });
        const j = (await res.json().catch(() => ({}))) as { gained?: number; energy?: number; first?: boolean };
        if (res.ok) { if (j.first && (j.gained ?? 0) > 0) onEnergy(j.gained ?? 0, j.energy ?? 0); onChanged(); }
      } catch { /* the flag stays up; next open will try again */ }
      void load();
    }
  }, [speak, stopVoice, onEnergy, onChanged, load]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load().then(j => { if (j && autoRead.current) { autoRead.current = false; const l = j.letters.find(x => !x.openedAt) ?? j.letters[0]; if (l) void read(l); } }); }, [load, read]);

  const invite = async () => {
    setBusy(true); setError(null);
    try {
      const res = await fetch('/api/game/door', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ friendName: name, videoUrl: video || undefined }) });
      const j = (await res.json().catch(() => ({}))) as View & { error?: string; invite?: InviteView };
      if (!res.ok) { setError(j.error ?? 'Could not make the link.'); return; }
      setView({ unlocked: j.unlocked, invites: j.invites, letters: j.letters, unopened: j.unopened, maxOpen: j.maxOpen, inviteDays: j.inviteDays }); setName(''); setVideo('');
      if (j.invite?.token) void share(j.invite);
    } finally { setBusy(false); }
  };
  const remove = async (id: number) => {
    const res = await fetch(`/api/game/door?id=${id}`, { method: 'DELETE' });
    if (res.ok) setView((await res.json()) as View);
  };
  // On the game's own domain the link reads as www.zone3.ai whichever host the player opened; elsewhere (the Railway host, dev) it keeps the current origin.
  const linkBase = () => (/(^|\.)zone3\.ai$/.test(window.location.hostname) ? 'https://www.zone3.ai' : window.location.origin);
  const linkFor = (inv: InviteView) => `${linkBase()}/door/${inv.token}`;
  const share = async (inv: InviteView) => {
    if (!inv.token) return;
    const url = linkFor(inv);
    const text = `${firstName} has a small surprise for you. Open this and ${avatarName} will explain: ${url}`;
    try {
      if (navigator.share) { await navigator.share({ text }); return; }
      await navigator.clipboard.writeText(url); setCopied(inv.id); window.setTimeout(() => setCopied(null), 1800);
    } catch { /* cancelled */ }
  };
  const copy = async (inv: InviteView) => { try { await navigator.clipboard.writeText(linkFor(inv)); setCopied(inv.id); window.setTimeout(() => setCopied(null), 1800); } catch { /* no clipboard */ } };

  const tabBtn = (t: 'letters' | 'invites', label: string) => (
    <button type="button" onClick={() => setTab(t)} className={tab === t ? 'btn-primary' : 'btn-secondary'} style={{ padding: '6px 12px', fontSize: 13 }}>{label}</button>
  );
  const liveCount = view?.invites.filter(i => i.state === 'open' || i.state === 'calling').length ?? 0;

  return (
    <Sheet onClose={() => { stopVoice(); try { window.speechSynthesis?.cancel(); } catch { /* none */ } onClose(); }} title={tab === 'letters' ? '✉️ Your mailbox' : '✉️ Invite a friend'}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>{tabBtn('letters', `Letters${view?.unopened ? ` (${view.unopened} new)` : ''}`)}{tabBtn('invites', 'Invite a friend')}</div>
      {error && <p style={{ color: 'var(--warning)', fontSize: 13 }}>{error}</p>}
      {view && !view.unlocked && <p style={{ fontSize: 14, color: 'var(--muted)' }}>This opens under Milestones on day 10, or earlier for ⚡.</p>}

      {tab === 'letters' && view?.unlocked && (
        <>
          {openLetter && (
            <div style={{ background: '#f6efe2', color: '#3a2a1c', borderRadius: 10, padding: '18px 20px', fontFamily: 'Georgia, serif', boxShadow: '0 12px 40px rgba(0,0,0,0.45)', marginBottom: 14 }}>
              <div style={{ fontSize: 13, fontStyle: 'italic', color: '#8a7560', marginBottom: 10 }}>{avatarName}: {openLetter.intro}</div>
              <div style={{ whiteSpace: 'pre-wrap', fontSize: 17, lineHeight: 1.55 }}>{openLetter.body}</div>
              <div style={{ display: 'flex', gap: 8, marginTop: 14, justifyContent: 'flex-end' }}>
                <button type="button" style={paperBtn} onClick={() => void read(openLetter)}>🔊 Hear {avatarName} read it again</button>
                <button type="button" style={paperBtn} onClick={() => { setOpenLetter(null); stopVoice(); try { window.speechSynthesis?.cancel(); } catch { /* none */ } }}>Put it back</button>
              </div>
            </div>
          )}
          {view.letters.length === 0 && <p style={{ fontSize: 14, color: 'var(--muted)' }}>Nothing in the box yet. Invite a friend and {avatarName} will call them. Their words land here as a letter.</p>}
          {view.letters.filter(l => l.id !== openLetter?.id).map(l => (
            <button key={l.id} type="button" className="glass-card" onClick={() => void read(l)} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left', padding: '12px 14px', marginBottom: 8, cursor: 'pointer', color: 'var(--foreground)', border: 'none' }}>
              <span style={{ fontSize: 24, width: 32, textAlign: 'center' }}>{l.openedAt ? '📄' : '✉️'}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontWeight: 700, fontSize: 15 }}>From {l.friendName}{!l.openedAt && <span style={{ marginLeft: 8, fontSize: 11, padding: '2px 6px', borderRadius: 8, background: 'var(--edg-indigo, #6366f1)', color: '#fff', fontWeight: 700 }}>NEW</span>}</span>
                <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>{new Date(l.createdAt.replace(' ', 'T') + (l.createdAt.endsWith('Z') ? '' : 'Z')).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
              </span>
              <span style={{ color: 'var(--muted)' }}>›</span>
            </button>
          ))}
        </>
      )}

      {tab === 'invites' && view?.unlocked && (
        <>
          <p style={{ margin: '0 0 10px', fontSize: 14, lineHeight: 1.5 }}>Send a friend a link. {avatarName} greets them by name, calls them for two minutes and asks one question: what is a small thing about you they have always appreciated? Their answer arrives as a letter in the mailbox by your door.</p>
          <form onSubmit={e => { e.preventDefault(); if (name.trim() && !busy) void invite(); }} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input className="input" value={name} onChange={e => setName(e.target.value)} placeholder="Your friend's first name" maxLength={30} style={{ flex: 1, minWidth: 160 }} aria-label="Your friend's first name" />
            <button type="submit" className="btn-primary" disabled={busy || !name.trim() || liveCount >= (view.maxOpen ?? 3)} style={{ padding: '10px 14px', fontSize: 14, whiteSpace: 'nowrap' }}>{busy ? 'Making the link…' : 'Make the link'}</button>
          </form>
          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>
            {liveCount >= (view.maxOpen ?? 3) ? `You can have ${view.maxOpen} open links at a time. Remove one or wait for a call to finish.` : `Links work for ${view.inviteDays} days. Up to ${view.maxOpen} open at a time.`}
            {' '}<button type="button" onClick={() => setAdvanced(a => !a)} style={{ background: 'none', border: 'none', color: 'var(--muted)', textDecoration: 'underline', cursor: 'pointer', fontSize: 12, padding: 0 }}>{advanced ? 'Hide' : 'Add a video greeting'}</button>
          </div>
          {advanced && (
            <div style={{ marginTop: 8 }}>
              <input className="input" value={video} onChange={e => setVideo(e.target.value)} placeholder="/game/door/gabby.mp4" style={{ width: '100%' }} aria-label="Video file on this site" />
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>Optional. A short video of {avatarName} greeting your friend, as a file on this site. Without one they see {avatarName}&apos;s portrait and hear the greeting.</div>
            </div>
          )}
          {view.invites.length > 0 && <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, color: 'var(--muted)', margin: '16px 0 6px' }}>Your links</div>}
          {view.invites.map(inv => (
            <div key={inv.id} className="glass-card" style={{ padding: '10px 14px', marginBottom: 8, opacity: inv.state === 'open' || inv.state === 'calling' || inv.state === 'done' ? 1 : 0.7 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 22 }}>{inv.state === 'done' ? '💌' : inv.state === 'calling' ? '📞' : inv.state === 'open' ? '🔗' : '⌛'}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{inv.friendName}</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>{stateLabel[inv.state]}{inv.state === 'open' && inv.attempts > 0 ? ` · ${3 - inv.attempts} ${3 - inv.attempts === 1 ? 'try' : 'tries'} left` : ''}</div>
                </div>
                {inv.token && inv.state === 'open' && <button type="button" className="btn-primary" style={{ padding: '6px 10px', fontSize: 13 }} onClick={() => void share(inv)}>{copied === inv.id ? 'Copied' : 'Send'}</button>}
                {inv.token && inv.state === 'open' && <button type="button" className="btn-secondary" style={{ padding: '6px 10px', fontSize: 13 }} onClick={() => void copy(inv)}>Copy</button>}
                {inv.state !== 'done' && inv.state !== 'calling' && <button type="button" className="btn-secondary" style={{ padding: '6px 10px', fontSize: 13 }} onClick={() => void remove(inv.id)}>Remove</button>}
              </div>
            </div>
          ))}
        </>
      )}
    </Sheet>
  );
}
