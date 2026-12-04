'use client';

/**
 * Zone3 — the guide's Adventures (Derrick, 2026-12-03): tap "Adventures" on the guide's screen and every story the
 * player has heard is here, newest first. Tap one to read it again, and hear it in the guide's voice when that voice
 * was made the first time (nothing new is made here). "Archive story" on the story screen moves a story out of the room;
 * it is listed here either way.
 */
import { useEffect, useRef, useState } from 'react';
import type { ArchivedStory } from '@/lib/game/adventure';

const day = (iso: string) => { const t = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z'); return Number.isNaN(t.getTime()) ? '' : t.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }); };

function Reader({ s, name, onBack }: { s: ArchivedStory; name: string; onBack: () => void }) {
  // the version that was voiced (the whole story first); with no voice, the whole story as text
  const length: 'short' | 'full' = s.voice.full || !s.voice.short ? 'full' : 'short';
  const voiced = s.voice[length];
  const audio = useRef<HTMLAudioElement | null>(null);
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => () => { audio.current?.pause(); audio.current = null; }, []);
  const toggle = () => {
    if (!audio.current) {
      const a = new Audio(`/api/game/adventure/voice?id=${s.id}&length=${length}`); audio.current = a;
      a.onplaying = () => setSpeaking(true); a.onended = () => setSpeaking(false); a.onpause = () => setSpeaking(false);
    }
    const a = audio.current;
    if (speaking) { a.pause(); a.currentTime = 0; return; }
    if (a.ended) a.currentTime = 0;
    a.play().catch(() => {});
  };
  return (
    <div>
      <button type="button" onClick={onBack} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.75)', fontSize: 14, padding: '0 0 10px', cursor: 'pointer' }}>‹ All adventures</button>
      <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)' }}>{day(s.startedAt)}</div>
      <div style={{ fontWeight: 800, fontSize: 20, lineHeight: 1.2, margin: '2px 0 10px' }}>{s.title}</div>
      {voiced && <button type="button" className="glass-card" onClick={toggle} style={{ width: '100%', padding: 12, fontSize: 15, fontWeight: 700, color: '#fff', cursor: 'pointer', marginBottom: 12, borderRadius: 14 }}>{speaking ? 'Stop audio' : `Hear it in ${name}'s voice`}</button>}
      {s[length].split(/\n{2,}/).map((t, i) => <p key={i} style={{ fontSize: 16, lineHeight: 1.55, margin: '0 0 12px' }}>{t}</p>)}
    </div>
  );
}

export function AdventureArchive({ name, onBack }: { name: string; onBack: () => void }) {
  const [stories, setStories] = useState<ArchivedStory[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<ArchivedStory | null>(null);
  useEffect(() => {
    let on = true;
    fetch('/api/game/adventure/archive', { cache: 'no-store' }).then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: { stories: ArchivedStory[] }) => { if (on) setStories(j.stories); }).catch(() => { if (on) setFailed(true); });
    return () => { on = false; };
  }, []);
  if (open) return <Reader s={open} name={name} onBack={() => setOpen(null)} />;
  return (
    <div>
      <button type="button" onClick={onBack} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.75)', fontSize: 14, padding: '0 0 10px', cursor: 'pointer' }}>‹ {name}</button>
      <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, color: 'rgba(255,255,255,0.65)', marginBottom: 8 }}>Adventures</div>
      {failed ? <p style={{ margin: 0, fontSize: 14 }}>Could not load the stories right now. Try again in a moment.</p>
        : !stories ? <p style={{ margin: 0, color: 'var(--muted)', fontSize: 13 }}>Loading…</p>
        : !stories.length ? <p style={{ margin: 0, fontSize: 14, color: 'rgba(255,255,255,0.75)', lineHeight: 1.5 }}>No stories yet. When {name} comes back from an adventure and you hear the story, it is kept here.</p>
        : stories.map(s => (
          <div key={s.id} className="glass-card" role="button" tabIndex={0} onClick={() => setOpen(s)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(s); } }}
            style={{ padding: '10px 12px', marginBottom: 8, cursor: 'pointer' }}>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)' }}>{day(s.startedAt)}</div>
            <div style={{ fontWeight: 700, fontSize: 15, marginTop: 2 }}>{s.title}</div>
            <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.7)', marginTop: 3, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{s.short}</div>
          </div>
        ))}
    </div>
  );
}
