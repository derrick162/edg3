'use client';

/**
 * Zone3 — the room (Derrick, 2026-12-03). The whole experience on a phone: a looping portrait video of the companion in
 * their chair by the window over the sea, a small top bar, and a sheet over the lower half with two tabs, today's goals
 * and reflections. "Look outside the window" plays the getting-up clip once, then the at-the-window loop, with the
 * guide's line over it; "Back to the chair" returns to the chair loop. Things that arrive after a call show as one quiet
 * card above the sheet.
 * The town is parked behind NEXT_PUBLIC_ZONE3_TOWN=1 (lib/game/mode.ts); nothing here depends on it.
 */
import { useEffect, useRef, useState } from 'react';
import HomePanel from './HomePanel';
import { ReflectionsPanel } from './ReflectionsPanel';
import { RoomMilestones } from './RoomMilestones';
import { RoomInsights } from './RoomInsights';
import { Icon, Label, ICON, ALL_GOALS_ICON, Bolt } from './GoalIcon';
import { pronounsFor } from '@/lib/game/pronouns';
import { roomVideoFor, adventureClipFor, ROOM_MUSIC } from '@/lib/game/mode';
import { ensureAudio } from '@/lib/game/sfx';
import { WELCOME_GIFT } from '@/lib/game/catalog';
import type { WorldStateItem } from '@/lib/game/engine';
import type { AdventureView } from '@/lib/game/adventure';
import type { PetView } from '@/lib/game/petCatalog';
import { PetPicture } from './HatchScreen';

export interface RoomProps {
  avatarId: string; avatarName: string; firstName: string; inFlight: boolean; busy: boolean; active: boolean; callTime: string;
  /** things from calls not opened yet (the welcome gift included) */ pending: WorldStateItem[]; onOpenItem: (item: WorldStateItem) => void;
  view: 'room' | 'window'; windowLine: string | null; onToggleWindow: () => void;
  homeKey: number; onCall: (goalId: string) => void; onReflectionCall: (reflectionId: string) => void; onPhoto: (goal: { id: string; text: string }) => void; onEnergy: () => void;
  /** Add your own goal (Derrick, 2026-12-03): a screen of its own over the room */ onAddGoal: () => void;
  onCallNow: () => void; onHistory: () => void; /** the guide chip: her card as a screen of its own (Derrick, 2026-12-03) */ onGuide: () => void; soundOn: boolean; onSound: () => void; onSettings: () => void; /** the song that loops in the room (Settings → Music) */ musicSrc?: string;
  /** ⚡ in the top bar (Derrick, 2026-12-03: energy up top, the guide's row out of the Goals tab); tap for where it came from */ energy: number; onEnergyTap: () => void;
  /** the guide is speaking or a card is open: music goes quiet under it */ quiet?: boolean;
  /** each increment folds the sheet to its title bar (back from a call: the room, and what arrived, come first) */ foldKey?: number;
  /** Adventures (Derrick, 2026-12-03): where the guide is; Go sends her out, Story opens what she brought back */
  adventure?: AdventureView | null; onAdventure: () => void; onAdventureStory: () => void;
  /** the alien pet (Derrick, 2026-12-03): an egg card once it is ready, then "Check in on {name}" */ pet?: PetView | null; onHatch: () => void; onPet: () => void;
}

const glass: React.CSSProperties = { background: 'rgba(12,14,24,0.72)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)', border: '1px solid rgba(255,255,255,0.12)', color: '#f3ecdf' };
// the clips show their full width from the top of the screen (Derrick, 2026-12-03: cover cropped Orbit's arms); the strip
// below them, under the sheet, is a blurred still of the room so the screen stays full
const clipStyle: React.CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', objectPosition: '50% 0%' };
const backdropStyle: React.CSSProperties = { position: 'absolute', inset: -40, width: 'calc(100% + 80px)', height: 'calc(100% + 80px)', objectFit: 'cover', filter: 'blur(26px) brightness(0.65)', pointerEvents: 'none' };
const iconBtn: React.CSSProperties = { ...glass, width: 40, height: 40, borderRadius: 20, display: 'grid', placeItems: 'center', fontSize: 17, cursor: 'pointer', padding: 0 };

export default function Room(p: RoomProps) {
  const [tab, setTab] = useState<'goals' | 'reflections' | 'milestones' | 'insights'>('goals');
  const [min, setMin] = useState(false);          // the sheet folded to its title bar, to see the room
  useEffect(() => { if (p.foldKey) setMin(true); }, [p.foldKey]);
  const [sheetH, setSheetH] = useState(0);        // px the sheet covers, so the window button and cards sit above it
  const [phoneMenu, setPhoneMenu] = useState(false);
  const [advAsk, setAdvAsk] = useState(false);   // "Go on an adventure" tapped before it opens: call now, or wait until 10 AM
  // ⚡ pulses when it goes up (a goal ticked, a call answered)
  const prevEnergy = useRef(p.energy);
  const [pulse, setPulse] = useState(false);
  useEffect(() => {
    if (p.energy > prevEnergy.current) { setPulse(true); const t = window.setTimeout(() => setPulse(false), 500); prevEnergy.current = p.energy; return () => window.clearTimeout(t); }
    prevEnergy.current = p.energy;
  }, [p.energy]);
  // which clip is on: the chair loop, the getting-up clip (once), or the at-the-window loop
  const [phase, setPhase] = useState<'home' | 'walk' | 'window'>('home');
  const [missing, setMissing] = useState<{ walk: boolean; window: boolean }>({ walk: false, window: false });
  const [shown, setShown] = useState<{ walk: boolean; window: boolean }>({ walk: false, window: false }); // a clip is drawn once it plays
  const windowRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    setPhase(p.view === 'window' ? (missing.walk ? 'window' : 'walk') : 'home');
    if (p.view !== 'window') setShown({ walk: false, window: false });
  }, [p.view, missing.walk]);
  // the window loop is started by hand when the getting-up clip ends (Derrick, 2026-12-03: on his phone the loop never
  // started and she froze at the window). A clip mounted hidden during the walk is not trusted to autoplay on every
  // phone, so: play() it, and if it has still not reported playing after a moment, show it anyway and ask again.
  useEffect(() => {
    if (phase !== 'window' || missing.window) return;
    const v = windowRef.current;
    const kick = () => { if (v && v.paused) void v.play().catch(() => { /* shown on the timer below */ }); };
    kick();
    const t = window.setTimeout(() => { setShown(s => (s.window ? s : { ...s, window: true })); kick(); }, 1200);
    return () => window.clearTimeout(t);
  }, [phase, missing.window]);
  const sheetRef = useRef<HTMLDivElement>(null);
  // background music: loops while sound is on, fades in, sits low under the guide's voice; silently off when the file is missing
  const musicRef = useRef<HTMLAudioElement>(null);
  const [musicMissing, setMusicMissing] = useState(false);
  useEffect(() => {
    const a = musicRef.current; if (!a || musicMissing) return;
    const target = p.soundOn ? (p.quiet ? 0.08 : 0.3) : 0;
    if (p.soundOn && a.paused) { a.volume = 0; a.play().catch(() => { /* needs a tap first; the 🔊 button is one */ }); }
    let raf = 0; const step = () => { const d = target - a.volume; if (Math.abs(d) < 0.01) { a.volume = target; if (!p.soundOn) a.pause(); return; } a.volume += Math.sign(d) * Math.min(Math.abs(d), 0.02); raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [p.soundOn, p.quiet, musicMissing, p.musicSrc]);
  // sound starts on (2026-12-03), but a browser plays nothing before the first tap: that tap starts the music and the sound effects
  useEffect(() => {
    if (!p.soundOn) return;
    const kick = () => { ensureAudio(); const a = musicRef.current; if (a && a.paused && !musicMissing && p.soundOn) a.play().catch(() => {}); };
    window.addEventListener('pointerdown', kick, { once: true });
    return () => window.removeEventListener('pointerdown', kick);
  }, [p.soundOn, musicMissing]);
  useEffect(() => {
    const el = sheetRef.current; if (!el) return;
    const report = () => setSheetH(el.offsetHeight);
    report(); const ro = new ResizeObserver(report); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const first = p.pending[0] ?? null;
  const isGift = first?.itemId === WELCOME_GIFT.id;
  // a planet item earned by a goal, a reflection or a streak is not "from your call"
  const fromCall = !first || first.kind !== 'item' || first.fromCall !== false;
  const above = sheetH + 12;
  // "Your 36 (bolt) energy brings her home 6 hours sooner." Energy is never spent (Derrick, 2026-12-03): the more you have, the sooner she is back; the bolt ties it to the number up top
  const pn = pronounsFor(p.avatarId);
  const RV = roomVideoFor(p.avatarId);   // this guide's own clips (Orbit's where they have none yet)
  const soonerLine = (min: number, energy: number) => {
    if (min <= 0 || energy <= 0) return <>Every <Bolt size={12} /> energy point brings {pn.him} home 10 minutes sooner.</>;
    const h = Math.floor(min / 60), m = min % 60;
    const t = h && m ? `${h} hour${h === 1 ? '' : 's'} ${m} minutes` : h ? `${h} hour${h === 1 ? '' : 's'}` : `${m} minutes`;
    return <>Your {energy}<Bolt size={12} /> energy brings {pn.him} home {t} sooner.</>;
  };
  // Adventures: while she is out, the room shows her walking the shore instead of the chair, and the window stays shut
  const adv = p.adventure ?? null;
  const away = adv?.status === 'out';
  const advPutAway = adv?.status === 'done' && !!adv.current?.archived;   // today's story archived: it lives on the guide's screen now
  const opensLabel = adv ? `${adv.opensHour % 12 || 12} ${adv.opensHour >= 12 ? 'PM' : 'AM'}` : '10 AM';
  const advClip = adventureClipFor(p.avatarId, adv?.current?.typeId);   // the forest has its own walk; the rest walk the shore
  const backAt = adv?.current ? new Date(adv.current.endsAt) : null;
  const backLabel = backAt && !Number.isNaN(backAt.getTime())
    ? (backAt.getTime() - Date.now() > 20 * 3_600_000 ? backAt.toLocaleString([], { weekday: 'long', hour: 'numeric', minute: '2-digit' }) : backAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))
    : null;

  return (
    <div style={{ position: 'absolute', inset: 0, background: '#0b1020', overflow: 'hidden' }}>
      {/* the chair loop stays under the getting-up clip, and that clip stays (frozen on its last frame) under the window loop,
          so each next clip dissolves in once it is playing: no cut between poses (Derrick, 2026-12-03: the loop "readjusted her height") */}
      <img src={away ? advClip.poster : RV.poster} alt="" aria-hidden style={backdropStyle} />
      {away && (
        <video key={`away-${advClip.src}`} src={advClip.src} poster={advClip.poster} autoPlay muted loop playsInline preload="auto" style={clipStyle} />
      )}
      {!away && (phase === 'home' || phase === 'walk') && (
        <video key="home" src={RV.home} poster={RV.poster} autoPlay muted loop playsInline preload="auto" style={clipStyle} />
      )}
      {/* the window loop is mounted (buffering, paused on its first frame) as soon as the walk starts, under the walk clip, and is
          played by hand when the walk ends; the walk clip then fades out over it */}
      {!away && phase !== 'home' && !missing.window && (
        <video key="window" ref={windowRef} src={RV.window} muted loop playsInline preload="auto"
          onPlaying={() => setShown(v => ({ ...v, window: true }))}
          onTimeUpdate={() => setShown(v => (v.window ? v : { ...v, window: true }))}
          onError={() => setMissing(m => ({ ...m, window: true }))}
          style={{ ...clipStyle, visibility: phase === 'window' ? 'visible' : 'hidden' }} />
      )}
      {!away && phase !== 'home' && !missing.walk && (
        <video key="walk" src={RV.walk} autoPlay muted playsInline preload="auto"
          onPlaying={() => setShown(v => ({ ...v, walk: true }))}
          onEnded={() => setPhase('window')}
          onError={() => { setMissing(m => ({ ...m, walk: true })); setPhase('window'); }}
          style={{ ...clipStyle, opacity: shown.walk && !(phase === 'window' && shown.window && !missing.window) ? 1 : 0, transition: 'opacity .45s' }} />
      )}
      {/* warm the other clips so the tap is instant */}
      {!away && phase === 'home' && !missing.walk && <video src={RV.walk} muted playsInline preload="auto" style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }} />}
      {!away && phase === 'home' && !missing.window && <video src={RV.window} muted playsInline preload="auto" style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }} />}
      {!musicMissing && <audio key={p.musicSrc ?? ROOM_MUSIC} ref={musicRef} src={p.musicSrc ?? ROOM_MUSIC} loop preload="none" onError={() => setMusicMissing(true)} />}
      {/* soft shade at the top for the bar, and at the bottom behind the sheet */}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 120, background: 'linear-gradient(180deg, rgba(5,8,18,0.55), rgba(5,8,18,0))', pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: Math.max(160, sheetH + 80), background: 'linear-gradient(0deg, rgba(5,8,18,0.6), rgba(5,8,18,0))', pointerEvents: 'none' }} />

      {/* top bar */}
      <div style={{ position: 'absolute', top: 10, left: 10, right: 10, display: 'flex', gap: 8, alignItems: 'center' }}>
        <button type="button" title={`About ${p.avatarName}`} onClick={p.onGuide}
          style={{ ...glass, display: 'flex', alignItems: 'center', gap: 8, padding: '5px 10px 5px 5px', borderRadius: 999, fontSize: 13, minWidth: 0, cursor: 'pointer', font: 'inherit' }}>
          <img src={`/game/avatars/h${p.avatarId.slice(1)}.webp`} alt="" width={28} height={28} style={{ width: 28, height: 28, borderRadius: 14, objectFit: 'cover', flex: 'none' }} />
          <span style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{p.avatarName}</span>
          <span style={{ opacity: 0.75, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {p.inFlight ? '● calling you now' : p.active ? `· ${p.callTime}` : '· calls paused'}
          </span>
        </button>
        <button type="button" aria-label="Where your energy came from" title="Energy" onClick={p.onEnergyTap}
          style={{ ...glass, display: 'flex', alignItems: 'center', gap: 4, padding: '0 11px', height: 38, borderRadius: 999, fontSize: 14, fontWeight: 800, cursor: 'pointer', flex: 'none', transform: pulse ? 'scale(1.15)' : 'none', transition: 'transform .18s' }}>
          <Icon src={ICON.energyBolt} size={20} />{p.energy}
        </button>
        <div style={{ flex: 1 }} />
        <span style={{ position: 'relative' }}>
          <button type="button" aria-label={`Calls with ${p.avatarName}`} title="Calls" onClick={() => setPhoneMenu(m => !m)} style={iconBtn}><Icon src={ICON.calls} size={22} /></button>
          {phoneMenu && (<>
            <div onClick={() => setPhoneMenu(false)} style={{ position: 'fixed', inset: 0, zIndex: 13 }} />
            <div style={{ ...glass, position: 'absolute', top: 46, right: 0, zIndex: 14, minWidth: 220, padding: 6, display: 'grid', gap: 4, borderRadius: 14, background: 'rgba(12,14,24,0.94)' }}>
              <button type="button" className="btn-primary" style={{ padding: '10px 12px', fontSize: 14, textAlign: 'left', whiteSpace: 'nowrap' }} onClick={() => { setPhoneMenu(false); p.onCallNow(); }}>
                {p.inFlight ? `● ${p.avatarName} is calling you now` : <Label icon={ICON.calls} size={18}>Call me now</Label>}
              </button>
              <button type="button" className="btn-secondary" style={{ padding: '10px 12px', fontSize: 14, textAlign: 'left', whiteSpace: 'nowrap' }} onClick={() => { setPhoneMenu(false); p.onHistory(); }}><Label icon={ICON.callHistory} size={18}>Call history</Label></button>
            </div>
          </>)}
        </span>
        <button type="button" aria-label={p.soundOn ? 'Mute' : 'Sound on'} title={p.soundOn ? 'Mute' : 'Sound on'} onClick={p.onSound} style={iconBtn}><Icon src={p.soundOn ? ICON.soundOn : ICON.soundOff} size={22} /></button>
        <button type="button" aria-label="Settings" title="Settings" onClick={p.onSettings} style={iconBtn}><Icon src={ICON.settings} size={22} /></button>
      </div>

      {/* above the sheet: the window, what the companion says there, and anything that arrived */}
      <div style={{ position: 'absolute', left: 12, right: 12, bottom: above, display: 'grid', gap: 8, zIndex: 5 }}>
        {p.view === 'window' && p.windowLine && (
          <div style={{ ...glass, padding: '10px 14px', borderRadius: 14, fontSize: 15, lineHeight: 1.4 }} aria-live="polite">
            <span style={{ display: 'block', fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', opacity: 0.6, marginBottom: 3 }}>{p.avatarName}</span>{p.windowLine}
          </div>
        )}
        {away && (
          <div style={{ ...glass, padding: '10px 14px', borderRadius: 14, fontSize: 14, lineHeight: 1.4, display: 'flex', alignItems: 'center', gap: 10 }} aria-live="polite">
            <Icon src={ICON.adventure} size={28} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700 }}>{p.avatarName} is out exploring, {adv!.current!.away}.</div>
              {backLabel && <div style={{ fontSize: 12, opacity: 0.8 }}>Back around {backLabel}. {soonerLine(adv!.current!.soonerMinutes, p.energy)}</div>}
            </div>
          </div>
        )}
        {adv?.status === 'back' && p.view === 'room' && (
          <div style={{ ...glass, padding: '10px 12px', borderRadius: 14, display: 'flex', alignItems: 'center', gap: 10, borderColor: 'var(--z3-energy-border)' }}>
            <Icon src={ICON.adventure} size={30} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{p.avatarName} is back from {adv.current?.label ?? 'an adventure'}.</div>
              <div style={{ fontSize: 12, opacity: 0.75 }}>There is a story for you.</div>
            </div>
            <button type="button" className="btn-primary" style={{ padding: '8px 12px', fontSize: 13, whiteSpace: 'nowrap' }} onClick={p.onAdventureStory}>Hear it</button>
          </div>
        )}
        {first && p.view === 'room' && (
          <div style={{ ...glass, padding: '10px 12px', borderRadius: 14, display: 'flex', alignItems: 'center', gap: 10, borderColor: 'var(--z3-energy-border)' }}>
            <Icon src={isGift ? ICON.gift : ICON.newFromCall} size={30} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{isGift ? `Something arrived for you, ${p.firstName}.` : fromCall ? `Something new from your call.` : `Something new for ${p.avatarName}.`}</div>
              <div style={{ fontSize: 12, opacity: 0.75 }}>{isGift ? 'It has your name on it.' : fromCall ? `${p.avatarName} left it here for you.` : 'Open it to see what it is, and why.'}</div>
            </div>
            <button type="button" className="btn-primary" style={{ padding: '8px 12px', fontSize: 13, whiteSpace: 'nowrap' }} onClick={() => p.onOpenItem(first)}>Open</button>
          </div>
        )}
        {p.pet?.ready && !p.pet.pet && p.view === 'room' && (
          <div style={{ ...glass, padding: '10px 12px', borderRadius: 14, display: 'flex', alignItems: 'center', gap: 10, borderColor: 'var(--z3-energy-border)' }}>
            <span aria-hidden style={{ fontSize: 26, width: 30, textAlign: 'center' }}>🥚</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{p.avatarName} found an egg on the shore.</div>
              <div style={{ fontSize: 12, opacity: 0.75 }}>It is warm, and ready to hatch.</div>
            </div>
            <button type="button" className="btn-primary" style={{ padding: '8px 12px', fontSize: 13, whiteSpace: 'nowrap' }} onClick={p.onHatch}>Hatch it</button>
          </div>
        )}
        {advAsk && adv?.status === 'locked' && !away && p.view === 'room' && (
          <div style={{ ...glass, padding: '12px 14px', borderRadius: 14, display: 'grid', gap: 10 }} aria-live="polite">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Icon src={ICON.adventure} size={28} />
              <div style={{ flex: 1, minWidth: 0, fontSize: 14, lineHeight: 1.4 }}>
                <div style={{ fontWeight: 700 }}>{p.avatarName} can head out after your daily call, or at {opensLabel}.</div>
                <div style={{ fontSize: 12, opacity: 0.8 }}>Whichever comes first. Then tap Go on an adventure to send {pn.him}.</div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {p.inFlight
                ? <span style={{ fontSize: 13, opacity: 0.85, padding: '8px 0' }}>{p.avatarName} is calling you now.</span>
                : <button type="button" className="btn-primary" style={{ padding: '8px 12px', fontSize: 13, whiteSpace: 'nowrap' }} onClick={() => { setAdvAsk(false); p.onCallNow(); }}>Call me now</button>}
              <button type="button" onClick={() => setAdvAsk(false)} style={{ ...glass, padding: '8px 12px', borderRadius: 999, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>I'll wait until {opensLabel}</button>
            </div>
          </div>
        )}
        {(!away || p.pet?.pet) && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {!away && <button type="button" onClick={p.onToggleWindow} style={{ ...glass, padding: '10px 14px', borderRadius: 999, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
              {p.view === 'room' ? <Label icon={ICON.windowSea} size={20}>Look outside the window</Label> : <Label icon={ICON.armchair} size={20}>Back to the chair</Label>}
            </button>}
            {!away && adv && p.view === 'room' && adv.status !== 'back' && (
              <button type="button" disabled={advPutAway} onClick={adv.status === 'done' ? p.onAdventureStory : adv.status === 'locked' ? () => setAdvAsk(a => !a) : p.onAdventure}
                aria-expanded={adv.status === 'locked' ? advAsk : undefined}
                style={{ ...glass, padding: '10px 14px', borderRadius: 999, fontSize: 14, fontWeight: 600, cursor: advPutAway ? 'default' : 'pointer', opacity: advPutAway ? 0.55 : 1 }}>
                <Label icon={ICON.adventure} size={20}>{advPutAway ? 'Next adventure tomorrow' : adv.status === 'done' ? "Today's story again" : 'Go on an adventure'}</Label>
              </button>
            )}
            {p.pet?.pet && p.view === 'room' && (
              <button type="button" onClick={p.onPet} style={{ ...glass, padding: '7px 14px 7px 8px', borderRadius: 999, fontSize: 14, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <PetPicture species={p.pet.pet.species} size={26} />Check in on {p.pet.pet.name}
              </button>
            )}
          </div>
        )}
      </div>

      {/* the sheet: goals and reflections. A fixed height (Derrick, 2026-12-03): switching tabs must not shrink and regrow it while a tab loads */}
      <div ref={sheetRef} style={{ ...glass, position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 6, borderRadius: '20px 20px 0 0', borderBottom: 'none', background: 'rgba(12,14,24,0.86)', height: min ? 'auto' : 'min(54%, 560px)', display: 'flex', flexDirection: 'column', paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 10px 8px' }}>
          {/* four pills and the fold arrow on one row; on narrow phones the pills drop their icons so every label fits (Insights joined 2026-12-03) */}
          <style>{`@media (max-width: 439px) { .zo-tab img { display: none !important; } .zo-tab { font-size: 12.5px !important; padding: 8px 3px !important; } }`}</style>
          {([['goals', ALL_GOALS_ICON, 'Goals'], ['reflections', ICON.microphone, 'Reflections'], ['milestones', '/game/art/icons/goal-proud.png', 'Milestones'], ['insights', '/game/art/icons/cat-mind.png', 'Insights']] as const).map(([id, icon, label]) => (
            <button key={id} type="button" className={`zo-tab ${tab === id && !min ? 'btn-primary' : 'btn-secondary'}`} style={{ padding: '8px 6px', fontSize: 13, borderRadius: 999, flex: 1, minWidth: 0, whiteSpace: 'nowrap' }} onClick={() => { setTab(id); setMin(false); }}><Label icon={icon} size={17} gap={5}>{label}</Label></button>
          ))}
          <button type="button" aria-label={min ? 'Show' : 'Fold away'} title={min ? 'Show' : 'Fold away to see the room'} onClick={() => setMin(m => !m)} style={{ ...iconBtn, width: 38, height: 38, fontSize: 18 }}>{min ? '▴' : '▾'}</button>
        </div>
        {!min && (
          <div style={{ overflowY: 'auto', padding: '0 12px 14px', minHeight: 0 }}>
            {tab === 'goals' ? (
              <HomePanel key={p.homeKey} embedded room avatarId={p.avatarId} avatarName={p.avatarName} firstName={p.firstName} inFlight={p.inFlight} busy={p.busy}
                onClose={() => setMin(true)} onCall={p.onCall} onPhoto={p.onPhoto} onCaptures={() => {}} onStorage={() => {}} storedCount={0}
                onReflections={() => setTab('reflections')} onEnergy={p.onEnergy} onAddGoal={p.onAddGoal} />
            ) : tab === 'reflections' ? (
              <ReflectionsPanel embedded onClose={() => setTab('goals')} avatarName={p.avatarName} inFlight={p.inFlight} busy={p.busy} onCall={p.onReflectionCall} />
            ) : tab === 'milestones' ? (
              <RoomMilestones avatarName={p.avatarName} refreshKey={p.homeKey + p.energy} />
            ) : (
              <RoomInsights avatarName={p.avatarName} refreshKey={p.homeKey} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
