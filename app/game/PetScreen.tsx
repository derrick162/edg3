'use client';

/**
 * Zone3 alien pets (Derrick, 2026-12-03): "Check in on {name}". The pet's own screen over the room: its clip (or its
 * picture until Derrick's clip is in), its name (tap to rename), how full it is, and a meal for a little energy. Tap the
 * pet to pet it: it chirps (its own musical voice, lib/game/sfx.ts), the phone gives a soft buzz where the phone allows
 * it, and a heart floats up.
 * Never a punishment: hungry only means a little sleepy, and the pet never leaves.
 */
import { useRef, useState } from 'react';
import { playPetChirp } from '@/lib/game/sfx';
import { Bolt } from './GoalIcon';
import { PetPicture } from './HatchScreen';
import { PET_NAME_MAX, cleanPetName, petImage, type PetView } from '@/lib/game/petCatalog';

const fmtDay = (ts: string) => { const d = new Date(ts.includes('T') ? ts : ts.replace(' ', 'T') + 'Z'); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString([], { month: 'short', day: 'numeric' }); };
const fmtTime = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };

function PetClip({ species, src, name }: { species: string; src: string; name: string }) {
  const [noClip, setNoClip] = useState(false);
  if (noClip) return <PetPicture species={species} size="100%" alt={name} />;
  // poster: the pet's picture shows while the clip loads, never the phone's own grey video icon
  return <video src={src} poster={petImage(species)} autoPlay muted loop playsInline preload="auto" aria-label={name} onError={() => setNoClip(true)}
    style={{ width: '100%', aspectRatio: '1 / 1', objectFit: 'cover', borderRadius: '22%', display: 'block', background: '#262a38' }} />;
}

export default function PetScreen({ view, soundOn, onChange, onClose, onFed }: {
  view: PetView; soundOn: boolean; onChange: (v: PetView) => void; onClose: () => void; /** a meal went down: the energy chime */ onFed?: () => void;
}) {
  const pet = view.pet!;
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(pet.name);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [hearts, setHearts] = useState<Array<{ id: number; x: number }>>([]);
  const streak = useRef({ n: 0, at: 0 });
  const heartId = useRef(0);
  // the squish replays on the wrapper; the clip itself stays mounted (remounting it on every tap reloaded the video,
  // and Android showed its grey video icon for a second: Derrick, 2026-12-03, petting Rusty)
  const bounce = useRef<HTMLDivElement>(null);
  const squish = () => {
    try { bounce.current?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08, 0.92)' }, { transform: 'scale(0.96, 1.05)' }, { transform: 'scale(1)' }], { duration: 500, easing: 'ease' }); } catch { /* no animation on this browser */ }
  };
  const petIt = () => {
    const now = Date.now();
    streak.current = { n: now - streak.current.at < 2500 ? streak.current.n + 1 : 1, at: now };
    const happy = streak.current.n % 4 === 0;
    if (soundOn) playPetChirp(pet.species, happy);
    try { navigator.vibrate?.(happy ? [18, 40, 18, 40, 30] : [16, 30, 22]); } catch { /* no vibration on this phone */ }
    squish();
    const id = ++heartId.current;
    setHearts(h => [...h.slice(-5), { id, x: 30 + Math.random() * 40 }]);
    setTimeout(() => setHearts(h => h.filter(x => x.id !== id)), 1300);
  };

  const post = async (url: string, body?: unknown) => {
    setBusy(true); setNote(null);
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
      const j = await res.json().catch(() => ({})) as PetView & { error?: string };
      if (!res.ok) { setNote(j.error || 'That did not work. Try again.'); return null; }
      onChange(j); return j;
    } catch { setNote('Check your connection and try again.'); return null; } finally { setBusy(false); }
  };
  const feed = async () => { const j = await post('/api/game/pet/feed'); if (j?.pet) { squish(); setNote(`${j.pet.name} ate every bite.`); onFed?.(); } };
  const rename = async () => {
    const clean = cleanPetName(draft);
    if (!clean) { setNote(`Up to ${PET_NAME_MAX} letters, please.`); return; }
    if (clean === pet.name) { setRenaming(false); return; }
    const j = await post('/api/game/pet/name', { name: clean }); if (j) setRenaming(false);
  };
  const bars = pet.fullness === 'full' ? 3 : pet.fullness === 'peckish' ? 2 : 1;
  const enough = view.energy >= view.mealEnergy;

  return (
    <div role="dialog" aria-label={pet.name} style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'radial-gradient(ellipse at 50% 30%, #1b2236, #05070f 70%)', color: '#f3ecdf', display: 'flex', justifyContent: 'center', animation: 'zo-opener-in .35s ease' }}>
      <style>{`@keyframes zo-opener-in { from { opacity: 0; } to { opacity: 1; } }
        @keyframes zo-heart { 0% { opacity: 0; transform: translate(-50%, 0) scale(0.6); } 20% { opacity: 1; } 100% { opacity: 0; transform: translate(-50%, -90px) scale(1.15); } }
        .zo-pet { position: relative; width: 100%; max-width: 480px; height: 100%; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 10px; padding: calc(22px + env(safe-area-inset-top)) 20px calc(18px + env(safe-area-inset-bottom)); box-sizing: border-box; overflow-y: auto; }
        .zo-pet-btn { width: 100%; max-width: 340px; padding: 15px; border-radius: 18px; border: none; font: inherit; font-size: 17px; font-weight: 700; cursor: pointer; flex: none; background: #f3ecdf; color: #0b1020; }
        .zo-pet-btn:disabled { opacity: 0.5; cursor: default; }
        .zo-pet-quiet { width: 100%; max-width: 340px; padding: 13px; border-radius: 18px; font: inherit; font-size: 16px; font-weight: 600; cursor: pointer; background: rgba(255,255,255,0.08); color: #f3ecdf; border: 1px solid rgba(255,255,255,0.14); flex: none; }`}</style>
      <div className="zo-pet">
        <div style={{ alignSelf: 'stretch', display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" aria-label="Close" onClick={onClose} style={{ all: 'unset', cursor: 'pointer', width: 36, height: 36, borderRadius: 18, display: 'grid', placeItems: 'center', background: 'rgba(255,255,255,0.08)', fontSize: 18 }}>×</button>
        </div>
        <button type="button" onClick={petIt} aria-label={`Pet ${pet.name}`} style={{ all: 'unset', cursor: 'pointer', position: 'relative', width: 'min(280px, 72vw)', WebkitTapHighlightColor: 'transparent', touchAction: 'manipulation' }}>
          <div ref={bounce}>
            <PetClip species={pet.species} src={pet.video} name={pet.name} />
          </div>
          {hearts.map(h => <span key={h.id} aria-hidden style={{ position: 'absolute', left: `${h.x}%`, top: '30%', fontSize: 26, color: 'var(--z3-energy)', pointerEvents: 'none', animation: 'zo-heart 1.3s ease-out forwards', textShadow: '0 2px 8px rgba(0,0,0,0.4)' }}>♥</span>)}
        </button>
        <div style={{ fontSize: 12.5, opacity: 0.6, marginTop: -4 }}>Tap {pet.name} to pet</div>
        {renaming ? (
          <div style={{ display: 'flex', gap: 8, width: '100%', maxWidth: 340 }}>
            <input className="input" value={draft} maxLength={PET_NAME_MAX} autoFocus aria-label="New name" onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void rename(); if (e.key === 'Escape') setRenaming(false); }} style={{ flex: 1, fontSize: 17, textAlign: 'center' }} />
            <button type="button" className="btn-primary" disabled={busy} onClick={() => { void rename(); }} style={{ padding: '8px 14px' }}>Save</button>
          </div>
        ) : (
          <button type="button" onClick={() => { setDraft(pet.name); setRenaming(true); setNote(null); }} aria-label={`Rename ${pet.name}`} style={{ all: 'unset', cursor: 'pointer', fontSize: 28, fontWeight: 800 }}>
            {pet.name} <span aria-hidden style={{ fontSize: 15, opacity: 0.55, fontWeight: 600 }}>✎</span>
          </button>
        )}
        <div style={{ fontSize: 14, opacity: 0.75 }}>{pet.speciesName}{fmtDay(pet.hatchedAt) ? `, hatched ${fmtDay(pet.hatchedAt)}` : ''}</div>
        <p style={{ margin: 0, fontSize: 15, opacity: 0.8, maxWidth: 340 }}>{pet.look}</p>
        <div style={{ marginTop: 6, display: 'grid', gap: 6, justifyItems: 'center' }}>
          <div style={{ display: 'flex', gap: 6 }} aria-label={`Fullness: ${pet.fullness}`}>
            {[0, 1, 2].map(i => <span key={i} style={{ width: 46, height: 10, borderRadius: 6, background: i < bars ? 'var(--z3-energy)' : 'rgba(255,255,255,0.12)' }} />)}
          </div>
          <div style={{ fontSize: 16, fontWeight: 600 }} aria-live="polite">{pet.mood}</div>
        </div>
        <div style={{ flex: 1 }} />
        {note && <p style={{ margin: 0, fontSize: 15, opacity: 0.9 }} role="status">{note}</p>}
        {pet.canFeed ? (
          <button type="button" className="zo-pet-btn" disabled={busy || !enough} onClick={() => { void feed(); }}>
            Feed {pet.name} <span style={{ fontWeight: 600, opacity: 0.75 }}>· {view.mealEnergy}<Bolt size={15} /></span>
          </button>
        ) : (
          <button type="button" className="zo-pet-btn" disabled>Full{pet.nextMealAt ? `. Next meal from ${fmtTime(pet.nextMealAt)}` : ' for now'}</button>
        )}
        {pet.canFeed && !enough && <p style={{ margin: 0, fontSize: 14, opacity: 0.75 }}>A meal takes {view.mealEnergy} energy. You have {view.energy}. Tick off a goal to earn some.</p>}
        <button type="button" className="zo-pet-quiet" onClick={onClose}>Go back home</button>
      </div>
    </div>
  );
}
