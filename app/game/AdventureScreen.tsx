'use client';

/**
 * Zone3 Adventures (Derrick, 2026-12-03): the guide is back, and this is her story. A full screen in the after-call look,
 * the walking clip quiet behind it. First the player picks how long a story (about a minute, or about three minutes),
 * then the story arrives in her own voice with the words on screen. Opening it the first time earns the adventure's
 * energy; the same story can be heard again later for nothing.
 */
import { useEffect, useRef, useState } from 'react';
import { Icon, ICON } from './GoalIcon';
import { adventureClipFor } from '@/lib/game/mode';

type Story = { id: number; title: string; label: string; length: 'short' | 'full'; text: string; insight: string; voiceUrl: string | null; gained: number; energy: number };

export default function AdventureScreen({ name, avatarId, typeId, title, soundOn, onEnergy, onClose, onArchived }: {
  name: string; avatarId?: string; typeId?: string; /** "Exploring a glowing forest" */ title: string; soundOn: boolean;
  /** called once with what the first opening earned (0 on a replay) */ onEnergy: (gained: number) => void; onClose: () => void;
  /** "Archive story": the story is put away (it stays on the guide's screen under Adventures) */ onArchived: () => void;
}) {
  const [length, setLength] = useState<'short' | 'full' | null>(null);
  const [story, setStory] = useState<Story | null>(null);
  const [error, setError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => () => { audioRef.current?.pause(); audioRef.current = null; }, []);
  useEffect(() => {
    if (!length) return;
    let gone = false;
    (async () => {
      try {
        const res = await fetch('/api/game/adventure/story', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ length }) });
        if (!res.ok) { const j = await res.json().catch(() => ({})) as { error?: string }; throw new Error(j.error || `HTTP ${res.status}`); }
        const j = await res.json() as Story;
        if (gone) return;
        setStory(j); onEnergy(j.gained);
        if (j.voiceUrl && soundOn) voice(j.voiceUrl).play().catch(() => { /* needs a tap: the button below */ });
      } catch (e) { if (!gone) setError(e instanceof Error ? e.message : 'Could not load the story'); }
    })();
    return () => { gone = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [length]);
  // the story's voice, made on first need: tapping "Hear it" always plays, even with the sound switch off (that tap asks for it)
  function voice(url: string): HTMLAudioElement {
    if (audioRef.current) return audioRef.current;
    const a = new Audio(url); audioRef.current = a;
    a.onplaying = () => setSpeaking(true); a.onended = () => setSpeaking(false); a.onpause = () => setSpeaking(false);
    return a;
  }
  const replay = () => {
    if (!story?.voiceUrl) return;
    const a = voice(story.voiceUrl);
    if (speaking) { a.pause(); a.currentTime = 0; return; }
    if (a.ended) a.currentTime = 0;
    a.play().catch(() => {});
  };
  // the walking clip behind the words stops once the story is up: a still frame is enough, and a blurred video playing
  // under three minutes of audio is heavy for a phone (Derrick's app closed when the full story ended, 2026-12-03)
  const bgRef = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (story) bgRef.current?.pause(); }, [story]);
  const paras = story ? story.text.split(/\n{2,}/) : [];
  const [archiving, setArchiving] = useState(false);
  const archive = async () => {
    if (!story || archiving) return;
    setArchiving(true); audioRef.current?.pause();
    try { await fetch('/api/game/adventure/archive', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: story.id }) }); } catch { /* the room refreshes anyway */ }
    onArchived();
  };

  return (
    <div role="dialog" aria-label={`${name} is back`} style={{ position: 'fixed', inset: 0, zIndex: 70, background: '#05070f', color: '#f3ecdf', display: 'flex', justifyContent: 'center', animation: 'zo-opener-in .4s ease' }}>
      <style>{`@keyframes zo-opener-in { from { opacity: 0; } to { opacity: 1; } }
        .zo-adv { position: relative; width: 100%; max-width: 480px; height: 100%; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 10px; padding: calc(28px + env(safe-area-inset-top)) 22px calc(20px + env(safe-area-inset-bottom)); box-sizing: border-box; }
        .zo-adv-btn { width: 100%; max-width: 340px; padding: 16px; border-radius: 18px; border: none; font: inherit; font-size: 18px; font-weight: 700; cursor: pointer; flex: none; }
        .zo-adv-btn.main { background: #f3ecdf; color: #0b1020; box-shadow: 0 8px 24px rgba(0,0,0,0.35); }
        .zo-adv-btn.quiet { background: rgba(255,255,255,0.08); color: #f3ecdf; border: 1px solid rgba(255,255,255,0.14); }
        .zo-adv-btn:active { transform: scale(0.99); }
        .zo-adv-btn small { display: block; font-size: 13px; font-weight: 500; opacity: 0.7; margin-top: 2px; }
        .zo-adv-story { flex: 1; min-height: 0; overflow-y: auto; width: 100%; text-align: left; font-size: 17px; line-height: 1.55; padding: 4px 2px; }
        .zo-adv-story p { margin: 0 0 14px; }`}</style>
      <video ref={bgRef} src={adventureClipFor(avatarId, typeId).src} poster={adventureClipFor(avatarId, typeId).poster} autoPlay muted loop playsInline preload="auto" aria-hidden
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: story ? 0.22 : 0.5, transition: 'opacity .6s' }} />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(5,7,15,0.75), rgba(5,7,15,0.35) 40%, rgba(5,7,15,0.9))', pointerEvents: 'none' }} />
      <div className="zo-adv">
        <div style={{ fontSize: 13, letterSpacing: '0.18em', textTransform: 'uppercase', opacity: 0.7, fontWeight: 600 }}>{name} is back</div>
        <div style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.2 }}>{title}</div>
        {!length && (<>
          <div style={{ flex: 1 }} />
          <p style={{ margin: '0 0 8px', fontSize: 17, lineHeight: 1.4, maxWidth: 340, opacity: 0.9 }}>{name} has a story from out there. How much time do you have?</p>
          <button type="button" className="zo-adv-btn main" onClick={() => setLength('short')}>The short version<small>about a minute</small></button>
          <button type="button" className="zo-adv-btn quiet" onClick={() => setLength('full')}>The whole story<small>about three minutes</small></button>
          <button type="button" className="zo-adv-btn quiet" style={{ background: 'none', border: 'none', fontSize: 15, fontWeight: 600, opacity: 0.7 }} onClick={onClose}>Not right now</button>
        </>)}
        {length && !story && !error && (<>
          <div style={{ flex: 1 }} />
          <p style={{ fontSize: 17, opacity: 0.85, margin: 0 }} aria-live="polite">{name} is settling into the chair...</p>
          <div style={{ flex: 1 }} />
        </>)}
        {error && (<>
          <div style={{ flex: 1 }} />
          <p style={{ fontSize: 16, opacity: 0.85, margin: 0 }}>{error}</p>
          <button type="button" className="zo-adv-btn quiet" onClick={() => { setError(null); setLength(null); }}>Try again</button>
          <button type="button" className="zo-adv-btn quiet" onClick={onClose}>Go back home</button>
        </>)}
        {story && (<>
          {story.gained > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--z3-energy)', fontWeight: 800, fontSize: 18 }}>
              <Icon src={ICON.energyBolt} size={22} />+{story.gained} energy
            </div>
          )}
          <div className="zo-adv-story" aria-live="polite">
            {paras.map((t, i) => <p key={i}>{t}</p>)}
          </div>
          {story.voiceUrl && <button type="button" className="zo-adv-btn quiet" style={{ padding: 12, fontSize: 15 }} onClick={replay}>{speaking ? 'Stop audio' : `Hear it in ${name}'s voice`}</button>}
          <button type="button" className="zo-adv-btn main" onClick={onClose}>Go back home</button>
          <button type="button" className="zo-adv-btn quiet" disabled={archiving} style={{ background: 'none', border: 'none', padding: '4px 12px', fontSize: 14, fontWeight: 600, opacity: 0.7 }} onClick={() => { void archive(); }}>{archiving ? 'Archiving...' : 'Archive story'}</button>
        </>)}
      </div>
    </div>
  );
}
