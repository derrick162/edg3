'use client';

/**
 * Zone3 — the guide's card (Orbit's name chip in the room's top bar). Derrick, 2026-12-03: "when I click on the top
 * left, that should be its own navigation, like its own section. It should not open within the goals tab." So in the
 * room it is a screen of its own over the room (`GuideScreen`), not a view inside the Goals sheet; the parked town still
 * shows the same body inside its Home sheet. The body is one component so the "Your items" section (the thirty planet
 * items) has one place to land.
 */
import { useEffect, useState } from 'react';
import { Bolt } from './GoalIcon';

export interface Companion {
  id: string; name: string; tagline: string; age: number; traits: string[]; daysTogether: number;
  answeredCalls: number; goalsDone: number; energy: number; voice: { own: boolean; label: string }; renameable: boolean;
}

export async function fetchCompanion(): Promise<Companion> {
  const res = await fetch('/api/game/companion', { cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP');
  return (await res.json()) as Companion;
}

/** The card itself: who the guide is, how long they have been together, the counts. No frame, no buttons. */
export function GuideCardBody({ profile, firstName }: { profile: Companion; firstName: string }) {
  return (
    <>
      <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginBottom: 12 }}>
        <img src={`/game/avatars/${profile.id}.webp`} alt="" width={96} height={96} style={{ width: 96, height: 96, borderRadius: 16, objectFit: 'cover', objectPosition: 'top', background: '#0b0b12' }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 800, fontSize: 22, lineHeight: 1.1 }}>{profile.name}</div>
          <div style={{ color: 'rgba(255,255,255,0.78)', fontSize: 14, marginTop: 4 }}>{profile.tagline}</div>
          <div style={{ color: 'rgba(255,255,255,0.78)', fontSize: 14, marginTop: 6 }}>Age {profile.age} · {profile.daysTogether} {profile.daysTogether === 1 ? 'day' : 'days'} with {firstName}</div>
        </div>
      </div>
      <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, color: 'rgba(255,255,255,0.65)', marginBottom: 6 }}>Traits</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        {profile.traits.map(t => <span key={t} className="glass-card" style={{ padding: '6px 12px', fontSize: 13, borderRadius: 999, textTransform: 'capitalize' }}>{t}</span>)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 14 }}>
        {[[<Bolt key="b" size={18} />, `${profile.energy}`, 'energy'] as const, [null, `${profile.answeredCalls}`, profile.answeredCalls === 1 ? 'call answered' : 'calls answered'] as const, [null, `${profile.goalsDone}`, profile.goalsDone === 1 ? 'goal done' : 'goals done'] as const].map(([ic, v, l]) => (
          <div key={l} className="glass-card" style={{ padding: 10, textAlign: 'center' }}><div style={{ fontWeight: 800, fontSize: 20, lineHeight: 1 }}>{ic}{ic ? ' ' : ''}{v}</div><div style={{ fontSize: 11, color: 'rgba(255,255,255,0.7)', marginTop: 4, textTransform: 'uppercase', letterSpacing: 0.5 }}>{l}</div></div>
        ))}
      </div>
      {/* "Your items" (the thirty planet items, with their pictures) lands here with the items rewire */}
    </>
  );
}

/** The room: the guide's card as a screen of its own over the room, with the room's look (dark glass, a title bar, ×). */
export function GuideScreen({ firstName, avatarName, onClose }: { firstName: string; avatarName: string; onClose: () => void }) {
  const [profile, setProfile] = useState<Companion | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let on = true;
    fetchCompanion().then(p => { if (on) setProfile(p); }).catch(() => { if (on) setFailed(true); });
    return () => { on = false; };
  }, []);
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 20, background: '#05070f', color: '#fff', display: 'flex', flexDirection: 'column', paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 12px 10px 16px' }}>
        <div style={{ flex: 1, fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, color: 'rgba(255,255,255,0.65)' }}>Your guide</div>
        <button type="button" aria-label="Back to the room" title="Back to the room" onClick={onClose} style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.14)', color: '#fff', width: 36, height: 36, borderRadius: 18, fontSize: 20, lineHeight: 1, cursor: 'pointer' }}>×</button>
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: '0 16px 16px', minHeight: 0 }}>
        {failed ? <p style={{ margin: 0 }}>Could not load {avatarName}&apos;s card right now. Try again in a moment.</p>
          : !profile ? <p style={{ margin: 0, color: 'var(--muted)', fontSize: 13 }}>Loading…</p>
          : <GuideCardBody profile={profile} firstName={firstName} />}
      </div>
      <div style={{ padding: '8px 16px 16px' }}>
        <button type="button" className="btn-primary" style={{ width: '100%', padding: '12px 14px', fontSize: 15, fontWeight: 600 }} onClick={onClose}>Back to the room</button>
      </div>
    </div>
  );
}
