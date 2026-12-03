'use client';

/**
 * Zone3 Home: the avatar's energy (⚡) and today's goals from the starter plan (up to 7). Each goal has
 * one action: 📞 a call from the avatar that asks that goal's question, 📷 a photo, or a simple Done.
 * Completing a goal earns energy once per day; the list resets at midnight in the player's timezone.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { playUi } from '@/lib/game/sfx';
import { GoalIcon, InlineIcon, ALL_GOALS_ICON, ChipLabel, DoneMark, Label, Bolt, ICON } from './GoalIcon';
import { ItemIcon } from './ItemIcon';
import { PLANET_GROUPS, PLANET_ITEMS } from '@/lib/game/catalog';
import type { WorldStateItem } from '@/lib/game/engine';

interface TodayGoal { id: string; emoji: string; text: string; kind: 'call' | 'photo' | 'check'; energy: number; done: boolean; doneAt: string | null; source: string | null; bonus?: boolean }
interface CatalogGoal { id: string; emoji: string; text: string; kind: 'call' | 'photo' | 'check'; energy: number; category: string; inPlan: boolean }
interface GoalCategory { id: string; label: string; emoji: string }
interface Companion { id: string; name: string; tagline: string; age: number; traits: string[]; daysTogether: number; answeredCalls: number; goalsDone: number; energy: number; voice: { own: boolean; label: string }; renameable: boolean }
interface GoalsView { energy: number; goals: TodayGoal[]; roomClean: boolean; callingGoalId: string | null; recommended: CatalogGoal[]; catalog: CatalogGoal[]; max: number; suggested: string[]; categories: GoalCategory[] }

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
      {have.length === 0 && <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13, margin: '0 0 12px' }}>Nothing here yet. Everything {avatarName} gathers for going outside comes from what you do and say in real life.</p>}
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

function Sheet({ children, onClose, title, docked, onInset, embedded }: { children: React.ReactNode; onClose: () => void; title: React.ReactNode; docked?: boolean; onInset?: (bottomPx: number, rightPx: number) => void; /** inside the room's own sheet: no frame, no close, a small heading only when given */ embedded?: boolean }) {
  // docked = over the 3D living room: a column on the right (desktop) or a bottom sheet (phones); no dark backdrop.
  // A docked sheet can be minimised to its title bar so the whole room and the companion are visible.
  const [min, setMin] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const insetRef = useRef(onInset); insetRef.current = onInset;
  useEffect(() => {
    // tell the room how much of the screen this covers: the bottom on phones (a sheet), the right on desktop (a column)
    const el = ref.current; if (!docked || !el) return;
    const report = () => { const phone = window.matchMedia('(max-width: 899px)').matches; insetRef.current?.(phone ? el.offsetHeight : 0, phone ? 0 : el.offsetWidth + 24); };
    report();
    const ro = new ResizeObserver(report); ro.observe(el); window.addEventListener('resize', report);
    return () => { ro.disconnect(); window.removeEventListener('resize', report); insetRef.current?.(0, 0); };
  }, [docked]);
  const outer: React.CSSProperties = docked
    ? { position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 12 }
    : { position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'grid', placeItems: 'center', padding: 12, zIndex: 12 };
  const inner: React.CSSProperties = docked
    ? { position: 'absolute', pointerEvents: 'auto', right: 12, top: 64, bottom: min ? 'auto' : 12, width: 'min(460px, calc(100% - 24px))', overflowY: min ? 'hidden' : 'auto', padding: min ? '10px 14px' : 14, color: 'var(--foreground)', background: 'rgba(17,17,24,0.82)', backdropFilter: 'blur(10px)' }
    : { width: 'min(560px, 100%)', maxHeight: '92vh', overflowY: 'auto', padding: 16, color: 'var(--foreground)', background: '#111118' };
  // big, light, round targets: easy to see on the dark glass and easy to hit on a phone
  if (embedded) return <div>{title && <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, color: 'var(--muted)', marginBottom: 8 }}>{title}</div>}{children}</div>;
  const iconBtn: React.CSSProperties = { background: 'rgba(255,255,255,0.14)', border: '1px solid rgba(255,255,255,0.22)', color: 'rgba(255,255,255,0.95)', fontSize: 26, fontWeight: 600, cursor: 'pointer', minWidth: 44, height: 44, borderRadius: 22, display: 'grid', placeItems: 'center', padding: '0 12px', lineHeight: 1 };
  return (
    <div onClick={docked ? undefined : onClose} style={outer}>
      <div ref={ref} onClick={e => e.stopPropagation()} className={`glass-card zo-home-sheet${min ? ' zo-home-sheet-min' : ''}`} style={inner}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: min ? 0 : 10, gap: 8 }}>
          <h2 onClick={min ? () => setMin(false) : undefined} style={{ margin: 0, fontSize: 18, flex: 1, cursor: min ? 'pointer' : 'default' }}>{title}</h2>
          {docked && (
            <button type="button" aria-label={min ? 'Show panel' : 'Minimize panel'} title={min ? 'Show' : 'Minimize'} onClick={() => setMin(m => !m)} style={{ ...iconBtn, fontSize: min ? 16 : 22 }}>
              {min ? '▴ Show' : '▾'}
            </button>
          )}
          <button type="button" aria-label="Close" onClick={onClose} style={iconBtn}>×</button>
        </div>
        {!min && children}
      </div>
    </div>
  );
}

export default function HomePanel({ avatarId, avatarName, firstName, inFlight, busy, onClose, onCall, onPhoto, onCaptures, onStorage, storedCount, onReflections, onMailbox, unopenedLetters = 0, onEnergy, docked, onRoom, onInset, embedded, room, profileRequest, items, onOpenItem }: {
  avatarId: string; avatarName: string; firstName: string; inFlight: boolean; busy: boolean;
  onClose: () => void; onCall: (goalId: string) => void; onPhoto: (goal: { id: string; text: string }) => void; onCaptures: () => void; onStorage: () => void; storedCount: number; onReflections: () => void; /** the mailbox (letters from friends + invite links); absent until its milestone opens */ onMailbox?: () => void; unopenedLetters?: number; onEnergy: () => void;
  docked?: boolean; onRoom?: (clean: boolean) => void; /** px of the screen the panel covers (bottom on phones, right on desktop), so the room can frame around it */ onInset?: (bottomPx: number, rightPx: number) => void;
  /** rendered inside the room's sheet (no frame of its own) */ embedded?: boolean; /** the room (2026-12-03): goals only, the guide's row and ⚡ live in the room's top bar, no town activities, no town wording */ room?: boolean;
  /** the room's top bar asks for the guide's card: each increment opens it */ profileRequest?: number;
  /** the room (2026-12-03): everything the player has, for the "Your items" section of the guide's card; tapping one opens its card */ items?: WorldStateItem[]; onOpenItem?: (item: WorldStateItem) => void;
}) {
  const [goals, setGoals] = useState<TodayGoal[] | null>(null);
  const [energy, setEnergy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  // ⚡ counting up after a goal is ticked off here (calls and photos get the same treatment from the page)
  const [countUp, setCountUp] = useState<{ to: number; shown: number } | null>(null);
  useEffect(() => {
    if (!countUp) return;
    if (countUp.shown >= countUp.to) { const t = window.setTimeout(() => setCountUp(null), 1200); return () => window.clearTimeout(t); }
    const t = window.setTimeout(() => setCountUp(c => c ? { ...c, shown: Math.min(c.to, c.shown + 1) } : c), 220);
    return () => window.clearTimeout(t);
  }, [countUp]);
  const [callingGoal, setCallingGoal] = useState<string | null>(null); // the goal whose call is in flight (server truth, local until it answers)
  const [recommended, setRecommended] = useState<CatalogGoal[]>([]);
  const [catalog, setCatalog] = useState<CatalogGoal[]>([]);
  const [max, setMax] = useState(7);
  const [inventory, setInventory] = useState(false);   // the all-goals view
  const [tab, setTab] = useState<string>('suggested');  // inventory tab: 'suggested' or a category id
  const [suggested, setSuggested] = useState<string[]>([]);
  const [categories, setCategories] = useState<GoalCategory[]>([]);
  const [profile, setProfile] = useState<Companion | null | 'loading'>(null);   // the companion card (tap the header)
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);   // Today's goals: reorder / remove
  const withAvatar = (t: string) => t.replace(/\{avatar\}/g, avatarName);

  const load = useCallback(async () => {
    try { const res = await fetch('/api/game/goals', { cache: 'no-store' }); if (!res.ok) throw new Error('HTTP'); const j = (await res.json()) as GoalsView; setGoals(j.goals); setEnergy(j.energy); setCallingGoal(j.callingGoalId); setRecommended(j.recommended ?? []); setCatalog(j.catalog ?? []); setMax(j.max ?? 7); setSuggested(j.suggested ?? []); setCategories(j.categories ?? []); onRoom?.(j.roomClean); }
    catch { setError('Could not load your goals.'); }
  }, [onRoom]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);
  // a call in flight may complete a goal: refresh while it is
  useEffect(() => { if (!inFlight) return; const id = window.setInterval(() => { void load(); }, 5000); return () => window.clearInterval(id); }, [inFlight, load]);

  const check = async (g: TodayGoal) => {
    setChecking(g.id);
    try {
      const res = await fetch('/api/game/goals', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ goalId: g.id, source: 'check' }) });
      const j = (await res.json().catch(() => ({}))) as { error?: string; gained?: number; energy?: number };
      if (!res.ok) { setError(j.error ?? 'Could not complete that.'); return; }
      setFlash(`+${j.gained ?? 0} energy`); window.setTimeout(() => setFlash(null), 1800);
      if ((j.gained ?? 0) > 0 && typeof j.energy === 'number') { playUi('energy'); setCountUp({ to: j.energy, shown: Math.max(0, j.energy - (j.gained ?? 0)) }); }
      await load(); onEnergy();
    } finally { setChecking(null); }
  };

  /** Replace the goal list (catalog ids only). */
  const savePlan = async (ids: string[]) => {
    setSaving(true); setError(null);
    try {
      const res = await fetch('/api/game/goals', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) });
      const j = (await res.json().catch(() => ({}))) as GoalsView & { error?: string };
      if (!res.ok) { setError(j.error ?? 'Could not change your goals.'); return; }
      setGoals(j.goals); setEnergy(j.energy); setRecommended(j.recommended ?? []); setCatalog(j.catalog ?? []); setMax(j.max ?? 7); setSuggested(j.suggested ?? []); setCategories(j.categories ?? []); onRoom?.(j.roomClean);
    } finally { setSaving(false); }
  };
  const openProfile = async () => {
    setProfile('loading');
    try { const res = await fetch('/api/game/companion', { cache: 'no-store' }); if (!res.ok) throw new Error('HTTP'); setProfile((await res.json()) as Companion); }
    catch { setProfile(null); setError('Could not load the companion card.'); }
  };
  useEffect(() => { if (profileRequest) void openProfile(); }, [profileRequest]); // eslint-disable-line react-hooks/exhaustive-deps
  const planIds = goals?.filter(g => !g.bonus).map(g => g.id) ?? [];
  /** "Up for one more?": a today-only extra on top of the list (doesn't touch the saved list or its limit). */
  const addBonus = async (id: string) => {
    setSaving(true); setError(null);
    try {
      const res = await fetch('/api/game/goals', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bonusId: id }) });
      const j = (await res.json().catch(() => ({}))) as GoalsView & { error?: string };
      if (!res.ok) { setError(j.error ?? 'Could not add that goal.'); return; }
      setGoals(j.goals); setEnergy(j.energy); setRecommended(j.recommended ?? []);
    } finally { setSaving(false); }
  };
  const addGoal = (id: string) => { if (planIds.length >= max || planIds.includes(id)) return; void savePlan([...planIds, id]); };
  const removeGoal = (id: string) => { if (planIds.length <= 1) return; void savePlan(planIds.filter(x => x !== id)); };
  const kindLabel = (k: CatalogGoal['kind']) => k === 'call' ? `${avatarName} calls and asks` : k === 'photo' ? 'take a photo' : 'tap when done';

  const doneCount = goals?.filter(g => g.done).length ?? 0;
  const allDone = !!goals && goals.length > 0 && doneCount === goals.length;
  const bigBtn: React.CSSProperties = { width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', fontSize: 15, fontWeight: 600, marginTop: 8 };

  if (profile) return (
    <Sheet onClose={onClose} title={<span>{room ? 'Your guide' : 'Companion'}</span>} docked={docked} onInset={onInset} embedded={embedded}>
      {profile === 'loading' ? <p style={{ color: 'var(--muted)', fontSize: 13 }}>Loading…</p> : (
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
          {room && items && <YourItems items={items} onOpen={onOpenItem} avatarName={avatarName} />}
        </>
      )}
      <button type="button" className="btn-primary" style={bigBtn} onClick={() => setProfile(null)}><span>← Back to today</span></button>
    </Sheet>
  );

  if (inventory) return (
    <Sheet onClose={onClose} title={<span><InlineIcon src={ALL_GOALS_ICON} />All goals</span>} docked={docked} onInset={onInset} embedded={embedded}>
      <p style={{ margin: '0 0 10px', color: 'var(--muted)', fontSize: 13 }}>Pick up to {max} for your day. {planIds.length} of {max} on your list.</p>
      {error && <p style={{ color: 'var(--warning)', fontSize: 13 }}>{error}</p>}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingBottom: 8, marginBottom: 8 }}>
        {[{ id: 'suggested', label: 'Suggested', emoji: '💡' }, ...categories].map(c => (
          <button key={c.id} type="button" className={tab === c.id ? 'btn-primary' : 'btn-secondary'} style={{ padding: '7px 12px', fontSize: 13, whiteSpace: 'nowrap', borderRadius: 999 }} onClick={() => setTab(c.id)}><ChipLabel id={c.id} emoji={c.emoji}>{c.label}</ChipLabel></button>
        ))}
      </div>
      {(tab === 'suggested' ? suggested.map(id => catalog.find(g => g.id === id)).filter((g): g is CatalogGoal => !!g) : catalog.filter(g => g.category === tab)).map(g => (
        <div key={g.id} className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', marginBottom: 8 }}>
          <GoalIcon id={g.id} emoji={g.emoji} size={24} slot={30} emojiSize={22} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 14 }}>{withAvatar(g.text)}</div>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>+{g.energy}<Bolt /> · {kindLabel(g.kind)}</div>
          </div>
          {g.inPlan
            ? <button type="button" className="btn-secondary" style={{ padding: '8px 12px', fontSize: 13, whiteSpace: 'nowrap' }} disabled={saving || planIds.length <= 1} onClick={() => removeGoal(g.id)}>On my list ✓</button>
            : <button type="button" className="btn-primary" style={{ padding: '8px 12px', fontSize: 13, whiteSpace: 'nowrap' }} disabled={saving || planIds.length >= max} onClick={() => addGoal(g.id)}>Add</button>}
        </div>
      ))}
      {tab === 'suggested' && suggested.length === 0 && <p style={{ color: 'var(--muted)', fontSize: 13 }}>Finish the welcome questions and suggestions will show up here.</p>}
      <button type="button" className="btn-primary" style={bigBtn} onClick={() => setInventory(false)}><span>← Back to today</span></button>
    </Sheet>
  );

  return (
    <Sheet onClose={onClose} title={embedded ? null : <span>🏠 Home</span>} docked={docked} onInset={onInset} embedded={embedded}>
      {!room && <div className="glass-card" role="button" tabIndex={0} title={`About ${avatarName}`} onClick={() => void openProfile()} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') void openProfile(); }} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 12, marginBottom: 12, cursor: 'pointer' }}>
        <img src={`/game/avatars/h${avatarId.slice(1)}.webp`} alt="" width={56} height={56} style={{ width: 56, height: 56, borderRadius: 28, objectFit: 'cover' }} />
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 700, fontSize: 16 }}>{avatarName}</div>
          <div style={{ fontSize: 13, color: 'var(--muted)' }}>{firstName}&apos;s {room ? 'guide' : 'companion'} · {doneCount}/{goals?.length ?? 0} goals today</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 26, fontWeight: 800, lineHeight: 1, transform: countUp && countUp.shown < countUp.to ? 'scale(1.12)' : 'none', transition: 'transform .15s' }}><Bolt size={20} /> {countUp ? countUp.shown : (energy ?? '…')}</div>
          <div style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 1 }}>energy{flash ? ` · ${flash}` : ''}</div>
        </div>
        <span style={{ color: 'var(--muted)', fontSize: 18, marginLeft: 2 }}>›</span>
      </div>}

      {energy === 0 && goals && doneCount === 0 && (
        <div className="glass-card" style={{ padding: '12px 14px', marginBottom: 12, borderColor: 'var(--z3-energy-border)', background: 'var(--z3-energy-tint)' }}>
          <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>Welcome home, {firstName}.</div>
          <div style={{ fontSize: 14, lineHeight: 1.45, color: 'rgba(255,255,255,0.85)' }}>Your job right now is to earn energy. You have 0. Tick off the goals below as you do them, or do a reflection with {avatarName}, and watch the number climb.{room ? '' : ' Energy opens up more of the town.'}</div>
          <button type="button" className="btn-secondary" style={{ marginTop: 10, padding: '8px 12px', fontSize: 13 }} onClick={onReflections}><Label icon={ICON.microphone} size={16}>Try a reflection</Label></button>
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, color: 'var(--muted)' }}>Today&apos;s goals</div>
        {goals && goals.length > 0 && <button type="button" className="btn-secondary" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setEditing(e => !e)}>{editing ? 'Done editing' : 'Edit list'}</button>}
      </div>
      {error && <p style={{ color: 'var(--warning)', fontSize: 13 }}>{error}</p>}
      {goals?.map(g => (
        <div key={g.id} className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', marginBottom: 8, opacity: g.done ? 0.6 : 1 }}>
          <GoalIcon id={g.id} emoji={g.emoji} size={24} slot={32} emojiSize={24} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 15, textDecoration: g.done ? 'line-through' : 'none' }}>{withAvatar(g.text)}</div>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>{g.bonus ? 'Extra for today · ' : ''}{g.done ? <>Done · +{g.energy}<Bolt /></> : <>+{g.energy}<Bolt /> · {g.kind === 'call' ? `${avatarName} calls and asks` : g.kind === 'photo' ? 'take a photo' : 'tap when done'}</>}</div>
          </div>
          {editing && !g.bonus ? (() => { const i = planIds.indexOf(g.id); const sw = (j: number) => { const ids = [...planIds]; [ids[i], ids[j]] = [ids[j], ids[i]]; void savePlan(ids); }; return (
            <span style={{ display: 'flex', gap: 4 }}>
              <button type="button" className="btn-secondary" aria-label="Move up" style={{ padding: '6px 9px', fontSize: 13 }} disabled={saving || i <= 0} onClick={() => sw(i - 1)}>▲</button>
              <button type="button" className="btn-secondary" aria-label="Move down" style={{ padding: '6px 9px', fontSize: 13 }} disabled={saving || i >= planIds.length - 1} onClick={() => sw(i + 1)}>▼</button>
              <button type="button" className="btn-secondary" aria-label="Remove from today" title={planIds.length <= 1 ? 'Keep at least one goal' : 'Remove'} style={{ padding: '6px 10px', fontSize: 13, color: 'var(--warning)' }} disabled={saving || planIds.length <= 1} onClick={() => removeGoal(g.id)}>✕</button>
            </span>); })()
          : g.done ? <DoneMark />
            : g.kind === 'call' ? <button type="button" className={callingGoal === g.id && inFlight ? 'btn-primary' : 'btn-secondary'} style={{ padding: '8px 12px', fontSize: 13, whiteSpace: 'nowrap' }} disabled={busy || inFlight} title={inFlight && callingGoal !== g.id ? 'One call at a time' : undefined} onClick={() => { setCallingGoal(g.id); onCall(g.id); }}>{callingGoal === g.id && inFlight ? 'Calling…' : inFlight ? 'Line busy' : 'Call me'}</button>
            : g.kind === 'photo' ? <button type="button" className="btn-secondary" style={{ padding: '8px 12px', fontSize: 13, whiteSpace: 'nowrap' }} onClick={() => onPhoto({ id: g.id, text: withAvatar(g.text) })}>Photo</button>
            : <button type="button" className="btn-secondary" style={{ padding: '8px 12px', fontSize: 13, whiteSpace: 'nowrap' }} disabled={checking === g.id} onClick={() => void check(g)}>{checking === g.id ? '…' : 'Done'}</button>}
        </div>
      ))}
      {goals && goals.length === 0 && <p style={{ color: 'var(--muted)', fontSize: 13 }}>No goals yet.</p>}
      {allDone && recommended.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, color: 'var(--muted)', marginBottom: 6 }}>All done today. Up for one more?</div>
          {recommended.map(g => (
            <div key={g.id} className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', marginBottom: 8 }}>
              <GoalIcon id={g.id} emoji={g.emoji} size={24} slot={30} emojiSize={22} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{withAvatar(g.text)}</div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>+{g.energy} ⚡ · {kindLabel(g.kind)}</div>
              </div>
              <button type="button" className="btn-primary" style={{ padding: '8px 12px', fontSize: 13, whiteSpace: 'nowrap' }} disabled={saving} onClick={() => void addBonus(g.id)}>Add</button>
            </div>
          ))}
          <p style={{ color: 'var(--muted)', fontSize: 12, margin: '0 0 6px' }}>Extras are just for today. Your usual list stays the same.</p>
        </div>
      )}
      <button type="button" className="btn-secondary" style={bigBtn} onClick={() => setInventory(true)}><span style={{ display: 'inline-flex', alignItems: 'center' }}><InlineIcon src={ALL_GOALS_ICON} />All goals</span><span style={{ color: 'var(--muted)', fontSize: 13 }}>{planIds.length} of {max} on your list ›</span></button>
      <p style={{ color: 'var(--muted)', fontSize: 12, margin: '12px 0 4px' }}>Goals reset every day. Energy stays with {avatarName}.</p>
      {!room && (<>
      <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, color: 'var(--muted)', margin: '16px 0 2px' }}>Activities</div>
      <button type="button" className="btn-secondary" style={bigBtn} onClick={onReflections}><Label icon={ICON.microphone}>Reflections</Label><span style={{ color: 'var(--muted)', fontSize: 13 }}>guided calls with {avatarName} ›</span></button>
      {onMailbox && <button type="button" className="btn-secondary" style={bigBtn} onClick={onMailbox}><span>✉️ Mailbox</span><span style={{ color: 'var(--muted)', fontSize: 13 }}>{unopenedLetters > 0 ? 'a letter is waiting ›' : 'letters from friends ›'}</span></button>}
      <button type="button" className="btn-secondary" style={bigBtn} onClick={onCaptures}><Label icon={ICON.camera}>Photo album</Label><span style={{ color: 'var(--muted)', fontSize: 13 }}>›</span></button>
      <button type="button" className="btn-secondary" style={bigBtn} onClick={onStorage}><span>🗃️ Your storage</span><span style={{ color: 'var(--muted)', fontSize: 13 }}>{storedCount > 0 ? `${storedCount} ${storedCount === 1 ? 'thing' : 'things'} ›` : 'empty ›'}</span></button>
      </>)}

    </Sheet>
  );
}
