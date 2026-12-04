'use client';

/**
 * Zone3 alien pets (Derrick, 2026-12-03): the hatching. The guide found an egg on the shore; three taps crack it open,
 * then the player picks which of the ten pets came out and gives it a name (or one of the suggestions). One screen over
 * the room, in the after-call look. The egg is drawn in CSS until there is art for it.
 */
import { useState } from 'react';
import { PET_SPECIES, PET_NAME_MAX, petImage, cleanPetName, type PetSpecies, type PetView } from '@/lib/game/petCatalog';

export function PetPicture({ species, size, alt = '' }: { species: string; size: number | string; alt?: string }) {
  const [missing, setMissing] = useState(false);
  const sp = PET_SPECIES.find(s => s.id === species);
  if (missing) return <div aria-label={alt || sp?.name} style={{ width: size, height: size, borderRadius: '22%', background: 'radial-gradient(circle at 40% 35%, #4a4f63, #262a38)', display: 'grid', placeItems: 'center', color: '#f3ecdf', fontSize: 13, fontWeight: 700, textAlign: 'center' }}>{sp?.name}</div>;
  return <img src={petImage(species)} alt={alt} onError={() => setMissing(true)} style={{ width: size, height: size, objectFit: 'cover', borderRadius: '22%', display: 'block' }} />;
}

type Step = 'egg' | 'burst' | 'choose' | 'name' | 'hello';

export default function HatchScreen({ guideName, onHatched, onClose }: { guideName: string; onHatched: (v: PetView) => void; onClose: () => void }) {
  const [step, setStep] = useState<Step>('egg');
  const [taps, setTaps] = useState(0);
  const [wobble, setWobble] = useState(0);
  const [pick, setPick] = useState<PetSpecies | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tapEgg = () => {
    if (step !== 'egg') return;
    const n = taps + 1; setTaps(n); setWobble(w => w + 1);
    if (n >= 3) { setStep('burst'); setTimeout(() => setStep('choose'), 1100); }
  };
  const save = async () => {
    if (!pick) return;
    const clean = cleanPetName(name);
    if (!clean) { setError(`Give your pet a name, up to ${PET_NAME_MAX} letters.`); return; }
    setBusy(true); setError(null);
    try {
      const res = await fetch('/api/game/pet/hatch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ species: pick.id, name: clean }) });
      const j = await res.json().catch(() => ({})) as PetView & { error?: string };
      if (!res.ok) { setError(j.error || 'Could not hatch it. Try again.'); return; }
      setName(clean); setStep('hello'); onHatched(j);
    } catch { setError('Could not hatch it. Check your connection.'); } finally { setBusy(false); }
  };

  return (
    <div role="dialog" aria-label="Hatch your egg" style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'radial-gradient(ellipse at 50% 30%, #1b2236, #05070f 70%)', color: '#f3ecdf', display: 'flex', justifyContent: 'center', animation: 'zo-opener-in .4s ease' }}>
      <style>{`@keyframes zo-opener-in { from { opacity: 0; } to { opacity: 1; } }
        @keyframes zo-egg-wobble { 0%,100% { transform: rotate(0); } 20% { transform: rotate(-9deg); } 45% { transform: rotate(8deg); } 70% { transform: rotate(-5deg); } 85% { transform: rotate(3deg); } }
        @keyframes zo-egg-idle { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
        @keyframes zo-burst { 0% { opacity: 0; transform: scale(0.4); } 35% { opacity: 1; } 100% { opacity: 0; transform: scale(2.6); } }
        @keyframes zo-pop { 0% { transform: scale(0.6); opacity: 0; } 70% { transform: scale(1.06); opacity: 1; } 100% { transform: scale(1); } }
        .zo-hatch { position: relative; width: 100%; max-width: 480px; height: 100%; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 12px; padding: calc(26px + env(safe-area-inset-top)) 20px calc(18px + env(safe-area-inset-bottom)); box-sizing: border-box; overflow-y: auto; }
        .zo-hatch-btn { width: 100%; max-width: 340px; padding: 15px; border-radius: 18px; border: none; font: inherit; font-size: 17px; font-weight: 700; cursor: pointer; flex: none; background: #f3ecdf; color: #0b1020; }
        .zo-hatch-btn:disabled { opacity: 0.5; cursor: default; }
        .zo-hatch-quiet { background: none; border: none; color: #f3ecdf; font: inherit; font-size: 15px; font-weight: 600; opacity: 0.7; cursor: pointer; padding: 8px; }
        .zo-chip { padding: 8px 14px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.18); background: rgba(255,255,255,0.06); color: #f3ecdf; font: inherit; font-size: 15px; cursor: pointer; }
        .zo-chip[aria-pressed="true"] { background: var(--z3-energy-tint); border-color: var(--z3-energy-border); }`}</style>
      <div className="zo-hatch">
        {(step === 'egg' || step === 'burst') && (<>
          <div style={{ fontSize: 13, letterSpacing: '0.18em', textTransform: 'uppercase', opacity: 0.7, fontWeight: 600 }}>{guideName} found an egg</div>
          <div style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.25, maxWidth: 340 }}>It was on the shore, warm, and something inside is moving.</div>
          <div style={{ flex: 1 }} />
          <button type="button" onClick={tapEgg} aria-label="Tap the egg" style={{ all: 'unset', cursor: 'pointer', position: 'relative', width: 170, height: 220 }}>
            <div key={wobble} style={{ width: '100%', height: '100%', animation: step === 'burst' ? 'none' : wobble ? 'zo-egg-wobble .6s ease' : 'zo-egg-idle 2.4s ease-in-out infinite', opacity: step === 'burst' ? 0 : 1, transition: 'opacity .3s' }}>
              <svg viewBox="0 0 170 220" width="170" height="220" aria-hidden>
                <defs>
                  <radialGradient id="zo-egg-g" cx="38%" cy="32%" r="75%"><stop offset="0%" stopColor="#fbf3e4" /><stop offset="55%" stopColor="#e3cfae" /><stop offset="100%" stopColor="#a27a57" /></radialGradient>
                </defs>
                <ellipse cx="85" cy="210" rx="52" ry="8" fill="rgba(0,0,0,0.35)" />
                <path d="M85 8 C135 8 162 100 162 140 C162 185 128 210 85 210 C42 210 8 185 8 140 C8 100 35 8 85 8 Z" fill="url(#zo-egg-g)" />
                {[[52, 70, 6], [110, 58, 4], [128, 120, 7], [40, 140, 5], [95, 165, 6], [70, 105, 3], [120, 175, 4]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill="#b8775a" opacity="0.55" />)}
                {taps >= 1 && <path d="M60 92 L74 104 L66 116 L82 126" stroke="#3a2a20" strokeWidth="2.5" fill="none" strokeLinecap="round" />}
                {taps >= 2 && <path d="M82 126 L98 118 L106 132 L122 122" stroke="#3a2a20" strokeWidth="2.5" fill="none" strokeLinecap="round" />}
              </svg>
            </div>
            {step === 'burst' && <div aria-hidden style={{ position: 'absolute', left: '50%', top: '50%', width: 160, height: 160, marginLeft: -80, marginTop: -80, borderRadius: '50%', background: 'radial-gradient(circle, #fff7e6, rgba(240,190,120,0.6) 40%, rgba(240,190,120,0) 70%)', animation: 'zo-burst 1.1s ease-out forwards' }} />}
          </button>
          <p style={{ margin: 0, fontSize: 16, opacity: 0.85 }} aria-live="polite">{step === 'burst' ? 'Here it comes...' : taps === 0 ? 'Tap the egg to help it hatch.' : taps === 1 ? 'It wobbled. Keep going.' : 'Almost there. One more.'}</p>
          <div style={{ flex: 1 }} />
          {step === 'egg' && <button type="button" className="zo-hatch-quiet" onClick={onClose}>Not right now</button>}
        </>)}

        {step === 'choose' && (<>
          <div style={{ fontSize: 13, letterSpacing: '0.18em', textTransform: 'uppercase', opacity: 0.7, fontWeight: 600 }}>It hatched</div>
          <div style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.25 }}>Who came out?</div>
          <p style={{ margin: 0, fontSize: 15, opacity: 0.8 }}>Pick the one that feels like yours.</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, width: '100%' }}>
            {PET_SPECIES.map(sp => (
              <button key={sp.id} type="button" aria-pressed={pick?.id === sp.id} onClick={() => setPick(sp)}
                style={{ all: 'unset', cursor: 'pointer', borderRadius: 16, padding: 6, background: pick?.id === sp.id ? 'var(--z3-energy-tint)' : 'rgba(255,255,255,0.04)', border: `2px solid ${pick?.id === sp.id ? 'var(--z3-energy)' : 'transparent'}`, display: 'grid', gap: 4, justifyItems: 'center' }}>
                <PetPicture species={sp.id} size="100%" alt={sp.name} />
                <span style={{ fontSize: 13, fontWeight: 700 }}>{sp.name}</span>
              </button>
            ))}
          </div>
          <p style={{ margin: 0, minHeight: 22, fontSize: 15, opacity: 0.85 }}>{pick ? pick.look : ''}</p>
          <button type="button" className="zo-hatch-btn" disabled={!pick} onClick={() => { setName(''); setStep('name'); }}>{pick ? `This one, the ${pick.name}` : 'Pick one'}</button>
        </>)}

        {step === 'name' && pick && (<>
          <div style={{ fontSize: 13, letterSpacing: '0.18em', textTransform: 'uppercase', opacity: 0.7, fontWeight: 600 }}>Your {pick.name}</div>
          <div style={{ width: 'min(220px, 60vw)', animation: 'zo-pop .5s ease' }}><PetPicture species={pick.id} size="100%" alt={pick.name} /></div>
          <div style={{ fontSize: 22, fontWeight: 800 }}>What will you call it?</div>
          <input className="input" value={name} maxLength={PET_NAME_MAX} placeholder="A name" aria-label="Your pet's name" autoComplete="off"
            onChange={e => { setName(e.target.value); setError(null); }} onKeyDown={e => { if (e.key === 'Enter') void save(); }}
            style={{ width: '100%', maxWidth: 340, fontSize: 18, textAlign: 'center', padding: '12px 14px' }} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center', maxWidth: 360 }}>
            {pick.names.map(n => <button key={n} type="button" className="zo-chip" aria-pressed={name === n} onClick={() => { setName(n); setError(null); }}>{n}</button>)}
          </div>
          {error && <p style={{ margin: 0, fontSize: 14, color: '#f2b8a0' }} role="alert">{error}</p>}
          <div style={{ flex: 1 }} />
          <button type="button" className="zo-hatch-btn" disabled={busy || !name.trim()} onClick={() => { void save(); }}>{busy ? 'One moment...' : name.trim() ? `Call it ${name.trim()}` : 'Pick a name'}</button>
          <button type="button" className="zo-hatch-quiet" onClick={() => setStep('choose')}>Back to the pets</button>
        </>)}

        {step === 'hello' && pick && (<>
          <div style={{ flex: 1 }} />
          <div style={{ width: 'min(240px, 64vw)', animation: 'zo-pop .5s ease' }}><PetPicture species={pick.id} size="100%" alt={name} /></div>
          <div style={{ fontSize: 26, fontWeight: 800 }}>Say hello to {name}.</div>
          <p style={{ margin: 0, fontSize: 16, lineHeight: 1.45, opacity: 0.85, maxWidth: 340 }}>{name} is yours now, and {guideName} is so happy to have company. Check in on {name} any time from the room, and share a little energy for a meal.</p>
          <div style={{ flex: 1 }} />
          <button type="button" className="zo-hatch-btn" onClick={onClose}>Go back home</button>
        </>)}
      </div>
    </div>
  );
}
