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
import { ItemIcon } from './ItemIcon';
import { playUi } from '@/lib/game/sfx';
import { PLANET_GROUPS, PLANET_ITEMS } from '@/lib/game/catalog';
import type { WorldStateItem } from '@/lib/game/engine';
import { AdventureArchive } from './AdventureArchive';

export interface Companion {
  id: string; name: string; tagline: string; age: number; traits: string[]; daysTogether: number;
  answeredCalls: number; goalsDone: number; energy: number; /** adventures the guide has gone on (room) */ adventures?: number; voice: { own: boolean; label: string }; renameable: boolean;
}

export async function fetchCompanion(): Promise<Companion> {
  const res = await fetch('/api/game/companion', { cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP');
  return (await res.json()) as Companion;
}

const SECTION_LABEL: React.CSSProperties = { fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, color: 'rgba(255,255,255,0.65)', marginBottom: 6 };

/**
 * The guide's card, "Your items" (Derrick, 2026-12-03): everything the player has, newest first, each with its picture,
 * its name and the one line on why they got it; tapping one opens its card. Below, the rest of the set as quiet slots
 * by group (Explore / Strength / Connect), counted and never named: the thirty read as a set to collect, nothing is promised.
 */
function YourItems({ items, onOpen, avatarName }: { items: WorldStateItem[]; onOpen?: (item: WorldStateItem) => void; avatarName: string }) {
  const have = items.filter(i => i.id < 1_000_000).sort((a, b) => b.id - a.id); // photo stand-ins (ids from 1e6) are not things the guide has
  const owned = new Set(have.filter(i => i.kind === 'item').map(i => i.itemId));
  const open = (i: WorldStateItem) => { if (onOpen) { playUi('open'); onOpen(i); } };
  return (
    <>
      <div style={SECTION_LABEL}>Your items</div>
      {have.length === 0 && <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13, margin: '0 0 12px' }}>Nothing here yet. Everything {avatarName} gathers for life out there comes from what you do and say in real life.</p>}
      {have.map(i => (
        <div key={i.id} className="glass-card" role={onOpen ? 'button' : undefined} tabIndex={onOpen ? 0 : undefined} onClick={() => open(i)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(i); } }}
          style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 12px', marginBottom: 8, cursor: onOpen ? 'pointer' : 'default' }}>
          <div style={{ width: 52, height: 52, display: 'grid', placeItems: 'center', flex: 'none', borderRadius: 12, background: 'var(--edg-accent-08)', border: '1px solid var(--edg-accent-20)', fontSize: 26 }}><ItemIcon item={i} size={44} /></div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 14 }}>{i.name}</div>
            <div style={{ fontSize: 12, color: 'var(--z3-copper-bright)', marginTop: 2 }}>{i.because ?? (i.note ? `Because you said: “${i.note}”` : i.desc)}</div>
          </div>
          {!i.discovered && <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.5, textTransform: 'uppercase', color: 'var(--z3-cream)', background: 'var(--z3-copper)', borderRadius: 999, padding: '3px 8px', flex: 'none' }}>New</span>}
        </div>
      ))}
      <div style={{ ...SECTION_LABEL, marginTop: 12 }}>Still to find</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 14 }}>
        {PLANET_GROUPS.map(g => {
          const inGroup = PLANET_ITEMS.filter(i => i.group === g.id);
          const got = inGroup.filter(i => owned.has(i.id)).length;
          return (
            <div key={g.id} className="glass-card" style={{ padding: 10 }}>
              <div style={{ fontWeight: 700, fontSize: 13 }}>{g.label}</div>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.7)', marginTop: 2 }}>{got} of {inGroup.length}</div>
              <div aria-hidden="true" style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 8 }}>
                {inGroup.map((_, k) => <span key={k} style={{ width: 11, height: 11, borderRadius: 3, background: k < got ? 'var(--z3-copper)' : 'var(--edg-accent-08)', border: `1px solid ${k < got ? 'var(--z3-copper-bright)' : 'var(--edg-accent-25)'}` }} />)}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

/** The card itself: who the guide is, how long they have been together, the counts, and (the room) what the player has. No frame, no buttons. */
export function GuideCardBody({ profile, firstName, items, onOpenItem, onAdventures }: { profile: Companion; firstName: string; /** the room: everything the player has, for "Your items"; absent in the town's sheet */ items?: WorldStateItem[]; onOpenItem?: (item: WorldStateItem) => void; /** the room: the Adventures tile opens every story heard */ onAdventures?: () => void }) {
  const tile: React.CSSProperties = { padding: '10px 4px', textAlign: 'center' };
  const tileLabel: React.CSSProperties = { fontSize: 10.5, color: 'rgba(255,255,255,0.7)', marginTop: 4, textTransform: 'uppercase', letterSpacing: 0.4, lineHeight: 1.25 };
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
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${onAdventures ? 4 : 3}, 1fr)`, gap: 6, marginBottom: 14 }}>
        {[[<Bolt key="b" size={18} />, `${profile.energy}`, 'energy'] as const, [null, `${profile.answeredCalls}`, profile.answeredCalls === 1 ? 'call answered' : 'calls answered'] as const, [null, `${profile.goalsDone}`, profile.goalsDone === 1 ? 'goal done' : 'goals done'] as const].map(([ic, v, l]) => (
          <div key={l} className="glass-card" style={tile}><div style={{ fontWeight: 800, fontSize: 20, lineHeight: 1 }}>{ic}{ic ? ' ' : ''}{v}</div><div style={tileLabel}>{l}</div></div>
        ))}
        {onAdventures && (
          <button type="button" className="glass-card" onClick={() => { playUi('open'); onAdventures(); }} aria-label={`Adventures: ${profile.adventures ?? 0}. Open the stories`}
            style={{ ...tile, font: 'inherit', color: 'inherit', cursor: 'pointer', border: '1px solid var(--z3-energy-border)' }}>
            <div style={{ fontWeight: 800, fontSize: 20, lineHeight: 1 }}>{profile.adventures ?? 0}</div><div style={tileLabel}>{(profile.adventures ?? 0) === 1 ? 'adventure' : 'adventures'} ›</div>
          </button>
        )}
      </div>
      {items && <YourItems items={items} onOpen={onOpenItem} avatarName={profile.name} />}
    </>
  );
}

/** The room: the guide's card as a screen of its own over the room, with the room's look (dark glass, a title bar, ×). */
export function GuideScreen({ firstName, avatarName, items, onOpenItem, onClose }: { firstName: string; avatarName: string; items: WorldStateItem[]; onOpenItem: (item: WorldStateItem) => void; onClose: () => void }) {
  const [profile, setProfile] = useState<Companion | null>(null);
  const [failed, setFailed] = useState(false);
  const [adventures, setAdventures] = useState(false);
  useEffect(() => {
    let on = true;
    fetchCompanion().then(p => { if (on) setProfile(p); }).catch(() => { if (on) setFailed(true); });
    return () => { on = false; };
  }, []);
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 20, background: '#05070f', color: '#fff', display: 'flex', flexDirection: 'column', paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 12px 10px 16px' }}>
        <div style={{ flex: 1, fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, color: 'rgba(255,255,255,0.65)' }}>Your guide</div>
        <button type="button" aria-label="Go back home" title="Go back home" onClick={onClose} style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.14)', color: '#fff', width: 36, height: 36, borderRadius: 18, fontSize: 20, lineHeight: 1, cursor: 'pointer' }}>×</button>
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: '0 16px 16px', minHeight: 0 }}>
        {failed ? <p style={{ margin: 0 }}>Could not load {avatarName}&apos;s card right now. Try again in a moment.</p>
          : !profile ? <p style={{ margin: 0, color: 'var(--muted)', fontSize: 13 }}>Loading…</p>
          : adventures ? <AdventureArchive name={avatarName} onBack={() => setAdventures(false)} />
          : <GuideCardBody profile={profile} firstName={firstName} items={items} onOpenItem={onOpenItem} onAdventures={() => setAdventures(true)} />}
      </div>
      <div style={{ padding: '8px 16px 16px' }}>
        <button type="button" className="btn-primary" style={{ width: '100%', padding: '12px 14px', fontSize: 15, fontWeight: 600 }} onClick={onClose}>Go back home</button>
      </div>
    </div>
  );
}
