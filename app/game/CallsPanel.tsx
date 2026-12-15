'use client';

/**
 * Zone3 Home — Calls: every call with your companion, newest first. Tap one for the transcript (spoken
 * lines, companion vs you) and, for calls recorded since recording was switched on, the audio.
 */
import { useCallback, useEffect, useState } from 'react';
import { callRowTitle } from '@/lib/game/callTitle';
import { Icon, Label, ICON } from './GoalIcon';

interface CallRow { id: number; date: string; createdAt: string; status: 'calling' | 'answered' | 'missed' | 'failed'; trigger: string; question: string; goal: string | null; hasTranscript: boolean; hasAudio: boolean }

function Sheet({ children, onClose, title }: { children: React.ReactNode; onClose: () => void; title: React.ReactNode }) {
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

/** Vapi transcripts come as "AI: …\nUser: …" lines; split them into labelled turns. */
export function transcriptTurns(t: string, companion: string): Array<{ who: 'companion' | 'you'; text: string }> {
  const out: Array<{ who: 'companion' | 'you'; text: string }> = [];
  for (const raw of t.split(/\r?\n/)) {
    const line = raw.trim(); if (!line) continue;
    const m = /^(AI|Assistant|Bot|User|Human|Customer|You)\s*:\s*(.*)$/i.exec(line);
    if (m) out.push({ who: /^(user|human|customer|you)$/i.test(m[1]) ? 'you' : 'companion', text: m[2] });
    else if (out.length) out[out.length - 1].text += ' ' + line;
    else out.push({ who: 'companion', text: line });
  }
  return out.map(x => ({ ...x, text: x.text.replace(/\s+/g, ' ').trim() }));
}
void 0; // `companion` is for callers that want to label turns


export function CallsPanel({ onClose, avatarName }: { onClose: () => void; avatarName: string }) {
  const [rows, setRows] = useState<CallRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [transcripts, setTranscripts] = useState<Record<number, string | null>>({});
  const load = useCallback(async () => {
    try { const res = await fetch('/api/game/calls', { cache: 'no-store' }); if (!res.ok) throw new Error('HTTP'); setRows(((await res.json()) as { calls: CallRow[] }).calls); }
    catch { setError('Could not load your calls.'); }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);
  const toggle = async (c: CallRow) => {
    if (open === c.id) { setOpen(null); return; }
    setOpen(c.id);
    if (!(c.id in transcripts) && c.hasTranscript) {
      try { const res = await fetch(`/api/game/calls/${c.id}`, { cache: 'no-store' }); const j = (await res.json()) as { transcript: string | null }; setTranscripts(t => ({ ...t, [c.id]: j.transcript })); }
      catch { setTranscripts(t => ({ ...t, [c.id]: null })); }
    }
  };
  const when = (iso: string) => { const d = new Date(iso.replace(' ', 'T') + (iso.endsWith('Z') ? '' : 'Z')); return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };
  const statusLabel = (s: CallRow['status']) => s === 'answered' ? 'Answered' : s === 'missed' ? 'Missed' : s === 'failed' ? 'Did not connect' : 'Calling…';
  return (
    <Sheet onClose={onClose} title={<Label icon={ICON.calls}>Calls with {avatarName}</Label>}>
      <p style={{ margin: '0 0 10px', color: 'var(--muted)', fontSize: 13 }}>Your recent calls, newest first. Tap one to read it back; calls from now on also keep the audio. Only you can see these.</p>
      {error && <p style={{ color: 'var(--warning)', fontSize: 13 }}>{error}</p>}
      {rows && rows.length === 0 && <p style={{ color: 'var(--muted)', fontSize: 13 }}>No calls yet.</p>}
      {rows?.map(c => (
        <div key={c.id} className="glass-card" style={{ padding: 10, marginBottom: 8 }}>
          <div role="button" tabIndex={0} onClick={() => void toggle(c)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') void toggle(c); }} style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
            <Icon src={c.status === 'answered' ? ICON.calls : c.status === 'missed' ? ICON.callMissed : c.status === 'failed' ? ICON.callFailed : ICON.waiting} size={26} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{callRowTitle(c, avatarName)}</div>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>{when(c.createdAt)} · {statusLabel(c.status)}{c.hasAudio ? ' · audio' : ''}{c.hasTranscript ? ' · transcript' : ''}</div>
            </div>
            <span style={{ color: 'var(--muted)' }}>{open === c.id ? '▲' : '▼'}</span>
          </div>
          {open === c.id && (
            <div style={{ marginTop: 10 }}>
              {c.hasAudio && <audio controls preload="none" src={`/api/game/calls/${c.id}/audio`} style={{ width: '100%', marginBottom: 10 }} />}
              {!c.hasTranscript && <p style={{ color: 'var(--muted)', fontSize: 13, margin: 0 }}>{c.status === 'answered' ? 'No transcript was saved for this call.' : c.status === 'calling' ? 'This call is still going.' : 'This call was not answered, so there is nothing to read back.'}</p>}
              {c.hasTranscript && !(c.id in transcripts) && <p style={{ color: 'var(--muted)', fontSize: 13, margin: 0 }}>Loading…</p>}
              {c.hasTranscript && c.id in transcripts && (transcripts[c.id]
                ? transcriptTurns(transcripts[c.id] ?? '', avatarName).map((t, i) => (
                  <div key={i} style={{ display: 'flex', justifyContent: t.who === 'you' ? 'flex-end' : 'flex-start', marginBottom: 6 }}>
                    <div style={{ maxWidth: '85%', padding: '8px 10px', borderRadius: 12, fontSize: 13, lineHeight: 1.4, background: t.who === 'you' ? 'var(--edg-indigo, #6366f1)' : 'rgba(255,255,255,0.08)', color: '#fff' }}>
                      <div style={{ fontSize: 11, opacity: 0.7, marginBottom: 2 }}>{t.who === 'you' ? 'You' : avatarName}</div>{t.text}
                    </div>
                  </div>))
                : <p style={{ color: 'var(--muted)', fontSize: 13, margin: 0 }}>Could not load the transcript.</p>)}
            </div>
          )}
        </div>
      ))}
    </Sheet>
  );
}
