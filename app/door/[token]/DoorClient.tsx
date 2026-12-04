'use client';

/**
 * The friend's side of "A friend leaves something at your door" (Zone3). Phone-sized, one screen:
 *  1. the companion greets the friend by name: a video the player made for them when there is one, else the
 *     companion's portrait with the greeting spoken in its own voice (ElevenLabs when the key is set; the device's
 *     voice reads the same words otherwise), and the words always shown;
 *  2. plain consent copy: who calls, that the call is recorded and turned into a letter, what happens to the number;
 *  3. a phone field and "Call me now". The number goes to the server for this one call and nowhere else.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { FriendView } from '@/lib/game/door';
import { Label, ICON } from '@/app/game/GoalIcon';

type Phase = 'loading' | 'gone' | 'ready' | 'dialing' | 'ringing' | 'done';

export default function DoorClient({ token }: { token: string }) {
  const [view, setView] = useState<FriendView | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [videoOk, setVideoOk] = useState(true);
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [voiceOk, setVoiceOk] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/door/${encodeURIComponent(token)}`, { cache: 'no-store' });
      if (!res.ok) { setPhase('gone'); return null; }
      const v = (await res.json()) as FriendView; setView(v);
      setPhase(p => v.state === 'done' ? 'done' : v.state === 'calling' ? 'ringing' : v.state === 'open' ? (p === 'dialing' ? p : 'ready') : 'gone');
      return v;
    } catch { setError('Could not load this page. Check your connection and try again.'); return null; }
  }, [token]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);
  // while the companion is on the call, watch for it to finish (or to be missed and reopened)
  useEffect(() => { if (phase !== 'ringing') return; const id = window.setInterval(() => { void load(); }, 8000); return () => window.clearInterval(id); }, [phase, load]);

  const stop = () => { audioRef.current?.pause(); audioRef.current = null; try { window.speechSynthesis?.cancel(); } catch { /* none */ } setPlaying(false); };
  const hear = () => {
    if (!view) return;
    stop();
    if (view.voiceUrl && voiceOk) {
      const a = new Audio(view.voiceUrl); audioRef.current = a; setPlaying(true);
      a.onended = () => setPlaying(false);
      a.onerror = () => { setVoiceOk(false); speakDevice(view.greeting); };
      a.play().catch(() => { setVoiceOk(false); speakDevice(view.greeting); });
    } else speakDevice(view.greeting);
  };
  const speakDevice = (text: string) => {
    try { const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; u.onend = () => setPlaying(false); setPlaying(true); window.speechSynthesis?.speak(u); } catch { setPlaying(false); }
  };

  const call = async () => {
    if (!view) return;
    setError(null); setPhase('dialing'); stop();
    try {
      const res = await fetch(`/api/door/${encodeURIComponent(token)}/call`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }) });
      const j = (await res.json().catch(() => ({}))) as { ok?: boolean; dialed?: boolean; error?: string; code?: string };
      if (!res.ok) { setError(j.error ?? 'Could not place the call. Please try again.'); setPhase(j.code === 'not_open' || j.code === 'bad_token' ? 'gone' : 'ready'); if (j.code === 'busy') setPhase('ringing'); return; }
      if (!j.dialed) { setError('The call could not go out right now. Please try again in a minute.'); setPhase('ready'); return; }
      setPhone(''); setPhase('ringing');
    } catch { setError('Could not reach the server. Please try again.'); setPhase('ready'); }
  };

  const companion = view?.companionName ?? 'A companion';
  const player = view?.playerName ?? 'your friend';
  const portrait = view ? `/game/avatars/${view.companionId}.webp` : null;

  return (
    <main className="zone3" style={{ minHeight: '100dvh', display: 'grid', placeItems: 'start center', padding: '20px 14px 40px', background: 'radial-gradient(ellipse at 50% 0%, #1b1d33 0%, #0a0a0f 70%)', color: 'var(--foreground)' }}>
      <div className="glass-card" style={{ width: 'min(440px, 100%)', padding: 18, background: '#111118' }}>
        <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 1.5, color: 'var(--muted)', marginBottom: 10 }}>A small surprise for {player}</div>

        {phase === 'loading' && <p style={{ color: 'var(--muted)' }}>One moment…</p>}

        {phase === 'gone' && (
          <>
            <h1 style={{ fontSize: 22, margin: '0 0 8px' }}>This link is no longer live</h1>
            <p style={{ fontSize: 15, lineHeight: 1.5, color: 'var(--muted)' }}>{view?.state === 'done' ? `You already left something at ${player}'s door. Thank you.` : 'It may have expired or been used up. Ask your friend to send a new one.'}</p>
          </>
        )}

        {view && phase !== 'gone' && phase !== 'loading' && (
          <>
            <div style={{ borderRadius: 14, overflow: 'hidden', background: '#0b0b12', aspectRatio: '4 / 3', display: 'grid', placeItems: 'center', position: 'relative' }}>
              {view.videoUrl && videoOk
                ? <video src={view.videoUrl} poster={portrait ?? undefined} controls playsInline preload="metadata" onError={() => setVideoOk(false)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                : <>
                    {portrait && <img src={portrait} alt={companion} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top' }} />}
                    <button type="button" onClick={playing ? stop : hear} className="btn-primary" style={{ position: 'absolute', right: 12, bottom: 12, padding: '10px 14px', fontSize: 14, borderRadius: 999 }}>{playing ? '■ Stop' : `▶ Hear ${companion}`}</button>
                  </>}
            </div>
            <p style={{ fontSize: 17, lineHeight: 1.5, margin: '14px 0 4px' }}>{view.greeting}</p>
            <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 14 }}>{companion}, {player}&apos;s companion</div>

            {phase === 'done' && (
              <div className="glass-card" style={{ padding: 14 }}>
                <div style={{ fontWeight: 700, fontSize: 16 }}>Delivered. Thank you, {view.friendName}.</div>
                <p style={{ margin: '6px 0 0', fontSize: 14, color: 'var(--muted)', lineHeight: 1.5 }}>Your words are in {player}&apos;s mailbox now, in {companion}&apos;s voice. You can close this page.</p>
              </div>
            )}

            {phase === 'ringing' && (
              <div className="glass-card" style={{ padding: 14 }}>
                <div style={{ fontWeight: 700, fontSize: 16 }}><Label icon={ICON.calls} size={18}>{companion} is calling you now</Label></div>
                <p style={{ margin: '6px 0 0', fontSize: 14, color: 'var(--muted)', lineHeight: 1.5 }}>Pick up. It takes about two minutes. If you missed it, this page will offer to try again in a moment.</p>
              </div>
            )}

            {(phase === 'ready' || phase === 'dialing') && (
              <form onSubmit={e => { e.preventDefault(); if (phase === 'ready' && phone.trim()) void call(); }}>
                <div className="glass-card" style={{ padding: 14, marginBottom: 12 }}>
                  <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>How this works</div>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14, lineHeight: 1.55, color: 'var(--muted)' }}>
                    <li>{companion} calls the number you type, right now, from {player}&apos;s Zone 3 app.</li>
                    <li>The call takes about two minutes and is recorded, so your answer can be turned into a short letter for {player}.</li>
                    <li>Your number is used for this one call. It is not saved, and {player} never sees it.</li>
                    <li>Not a good time? Just close this page. {view.attemptsLeft < 3 ? `This link has ${view.attemptsLeft} ${view.attemptsLeft === 1 ? 'try' : 'tries'} left.` : 'The link stays good for a few days.'}</li>
                  </ul>
                </div>
                <label htmlFor="door-phone" style={{ display: 'block', fontSize: 13, color: 'var(--muted)', marginBottom: 6 }}>Your mobile number</label>
                <input id="door-phone" className="input" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="416 555 0100" style={{ width: '100%', fontSize: 18 }} />
                {error && <p style={{ color: 'var(--warning)', fontSize: 13, margin: '8px 0 0' }}>{error}</p>}
                <button type="submit" className="btn-primary" disabled={phase === 'dialing' || !phone.trim()} style={{ width: '100%', marginTop: 12, padding: '14px 16px', fontSize: 17 }}>{phase === 'dialing' ? 'Calling…' : <Label icon={ICON.calls} size={18}>Call me now</Label>}</button>
                <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 10, lineHeight: 1.5 }}>By tapping Call me now you agree to one recorded call from {companion}. Standard call rates may apply.</p>
              </form>
            )}
            {error && phase !== 'ready' && phase !== 'dialing' && <p style={{ color: 'var(--warning)', fontSize: 13, marginTop: 8 }}>{error}</p>}
          </>
        )}
      </div>
    </main>
  );
}
