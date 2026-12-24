'use client';

/**
 * Edg3 Game — /game. One screen: set up once (avatar + call time), then your town.
 * The daily phone call is placed by the server; this page only shows what changed.
 */
import { pronounsFor } from '@/lib/game/pronouns';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { townObjectById, PLAYABLE_AVATARS, WELCOME_GIFT, WELCOME_GIFT_DELAY_MS } from '@/lib/game/catalog';
import type { WorldState, WorldStateItem } from '@/lib/game/engine';
import type { CanvasTownItem } from './GameCanvas';
import { drawObject } from './GameCanvas';
import { ensureAudio, setMuted, startBed, playLoop, playUi, type BedHandle } from '@/lib/game/sfx';
import type { AmbientBed, ObjectSprite, ParticleKind } from '@/lib/game/catalog';
import { hasFittedVariant } from '@/lib/game/avatarSprite';

const GameCanvas = dynamic(() => import('./GameCanvas'), { ssr: false });
const Town3D = dynamic(() => import('./Town3D'), { ssr: false });
import MessagePanel, { RevealPanel } from './MessagePanel';
import PondGame from './PondGame';
import { CaptureModal, CapturesPanel } from './CapturePanel';
import DailyOpener from './DailyOpener';
import AfterCallScreen from './AfterCallScreen';
import { localDayKey } from '@/lib/game/dailyOpener';
import Onboarding from './Onboarding';
import HomePanel from './HomePanel';
import { ItemIcon, itemPictureUrl } from './ItemIcon';
import { CallsPanel } from './CallsPanel';
import { ReflectionsPanel } from './ReflectionsPanel';
import { MilestonesPanel } from './MilestonesPanel';
import { DoorPanel } from './DoorPanel';
import { MAILBOX_ITEM_ID } from '@/lib/game/mailbox';
import { HARBOUR, doorGreeting } from '@/lib/game/harbour';
import type { TownDef } from '@/lib/game/layout3d';
import type { FrameHit } from './HomeScene';
import { stageFor } from '@/lib/game/gardenStage';
import { avatarById } from '@/lib/game/catalog';
import { skyMoodLine } from '@/lib/game/skyMood';
import { roadEndLine } from '@/lib/game/roadEnd';
import { signpostLine } from '@/lib/game/signpost';
import { audioReady } from '@/lib/game/sfx';
const HomeScene = dynamic(() => import('./HomeScene'), { ssr: false });
/** Days with the companion, 1 on the set-up day (the bunny and the birds arrive on day 2). */
function daysWith(createdAt: string): number { const d = new Date(createdAt.replace(' ', 'T') + (createdAt.endsWith('Z') ? '' : 'Z')); return Number.isNaN(d.getTime()) ? 1 : Math.max(1, Math.floor((Date.now() - d.getTime()) / 86_400_000) + 1); }
import { photoItemId } from './three/objects';

/** 3D unless the URL asks for 2D or the device has no WebGL. */
function pickRenderer(): '3d' | '2d' {
  try {
    if (/[?&]renderer=2d/.test(window.location.search)) return '2d';
    const c = document.createElement('canvas');
    return c.getContext('webgl2') || c.getContext('webgl') ? '3d' : '2d';
  } catch { return '2d'; }
}
import Room from './Room';
import { GuideScreen } from './GuideCard';
import { AddGoalScreen } from './AddGoalScreen';
import AdventureScreen from './AdventureScreen';
import type { AdventureView } from '@/lib/game/adventure';
import HatchScreen from './HatchScreen';
import PetScreen from './PetScreen';
import type { PetView } from '@/lib/game/petCatalog';
import { homeOnly, place, GUIDE_AVATAR_ID, ROOM_GUIDE_IDS, roleWord, ROOM_TRACKS, trackFor } from '@/lib/game/mode';
import { Bolt, Label, LedgerIcon, ICON, Icon } from './GoalIcon';
/** The room is the experience (Derrick, 2026-12-03); the town comes back with NEXT_PUBLIC_ZONE3_TOWN=1. */
const ROOM_MODE = homeOnly();

type State = WorldState & { hasPhone: boolean; firstName: string; timezone: string; /** Adventures (room only) */ adventure?: AdventureView | null; /** the alien pet (room only) */ pet?: PetView | null; /** day 3 or 15 energy: the second song can be picked in Settings */ musicUnlocked?: boolean };

function fmtTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${ampm}`;
}

export default function GamePage() {
  const router = useRouter();
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  // sound is on whenever the app opens (Derrick, 2026-12-03); browsers start it on the first tap (Room listens for it)
  const [soundOn, setSoundOn] = useState(true);
  // the room's song (Settings → Music), kept on this device
  const [trackId, setTrackId] = useState<string>(() => { try { return localStorage.getItem('z3-track') || 'waves'; } catch { return 'waves'; } });
  const pickTrack = (id: string) => { setTrackId(id); try { localStorage.setItem('z3-track', id); } catch { /* this visit only */ } };
  const [card, setCard] = useState<WorldStateItem | null>(null);
  const [near, setNear] = useState<CanvasTownItem | null>(null);
  const [panel, setPanel] = useState<'none' | 'new' | 'guide' | 'addGoal' | 'adventure' | 'hatch' | 'pet' | 'settings' | 'storage' | 'capture' | 'captures' | 'home' | 'calls' | 'reflections' | 'milestones' | 'door'>('none');
  const [doorMode, setDoorMode] = useState<'mailbox' | 'invite'>('invite');   // the ✉️ panel: opened at the mailbox (read the newest letter) or from Milestones / Home (invites)
  // visiting another town (Milestones → Visit another town): the plaza's items stay home; residents' doors can be knocked
  const [visiting, setVisiting] = useState<TownDef | null>(() => process.env.NODE_ENV !== 'production' && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('visit') === 'harbour' ? HARBOUR : null);   // dev: ?visit=harbour starts in the Harbour
  const [knock, setKnock] = useState<string | null>(null);
  const [frameHit, setFrameHit] = useState<FrameHit | null>(null);   // a wall frame tapped in Home
  const [doorNear, setDoorNear] = useState<string | null>(null);
  const [captureGoal, setCaptureGoal] = useState<{ id: string; text: string } | null>(null);
  const [homeKey, setHomeKey] = useState(0);
  const [phoneMenu, setPhoneMenu] = useState(false);   // the 📞 menu in the top bar: call me now, or call history
  const [homeInset, setHomeInset] = useState(0); // px of the screen bottom the Home sheet covers on phones (just its title bar when minimised; 0 on desktop)
  const [homeRight, setHomeRight] = useState(0); // px of the right of the screen the docked Home panel covers on desktop
  const [homeView, setHomeView] = useState<'room' | 'window'>('room'); // the companion in the chair, or at the window looking out
  const [windowLine, setWindowLine] = useState<string | null>(null); // what the companion says at the window (stays until Back to the chair)
  const windowLineTimer = useRef<ReturnType<typeof setTimeout> | null>(null); const windowLineSeq = useRef(0);
  const [treeOpen, setTreeOpen] = useState(false); // the Gratitude Tree's leaves
  const [pondOpen, setPondOpen] = useState(false); // the pond's lily-pad game
  const roadEndCount = useRef(0); // which road-end line comes next
  const signpostCount = useRef(0); // which signpost line comes next
  const giftArmed = useRef(false); const prevPanel = useRef<string>('none');   // the welcome gift drops once, a little after the first time Home is left
  // tap ⚡: every way the energy was earned (and spent)
  const [energyOpen, setEnergyOpen] = useState(false);
  const [openerDone, setOpenerDone] = useState<string | null>(null);   // the daily opener's key once Start today was tapped
  const [ledger, setLedger] = useState<{ balance: number; earned: number; spent: number; entries: Array<{ date: string; emoji: string; label: string; amount: number; kind?: string; goalId?: string; icon?: string }> } | { error: true } | null>(null);
  const [roomClean, setRoomClean] = useState(true);
  // the first photos the player took, framed on the living-room wall (oldest first, up to 3)
  const [homePhotos, setHomePhotos] = useState<string[]>([]);
  // what the game has learned: items that came from calls and were found, newest first (the memory wall in Home)
  const homeMementos = useMemo(() => (state?.items ?? []).filter(i => i.kind !== 'avatar' && i.discovered && i.id < 1_000_000).sort((a, b) => b.id - a.id).slice(0, 5).map(i => ({ itemId: i.itemId, name: i.name, note: i.note, picture: i.kind === 'town' ? itemPictureUrl(i.itemId) : null })), [state]);
  // today's sky: a call where the player talked about the weather or the sky tints the town for the rest of that day
  const todayLocal = new Date().toLocaleDateString('en-CA');
  const skyMood = state?.sky && state.sky.date === todayLocal ? state.sky.mood : null;
  // back from a call: a chime and the energy counting up, even when the call added no new item
  const [afterCall, setAfterCall] = useState<{ from: number; to: number; shown: number; line: string; name: string } | null>(null);
  const [foldKey, setFoldKey] = useState(0);   // the room folds its sheet when this changes (back from a call)
  useEffect(() => {
    const p = state?.player; if (!p) return;
    const newest = (state?.calls ?? []).filter(c => c.status === 'answered').sort((a, b) => b.id - a.id)[0];
    if (!newest) return;
    // "seen" lives on the server (game_players.seen_call_id), so a card watched on the phone is not shown again on the laptop
    const seenCall = p.seenCallId ?? null;
    const isNew = seenCall === null ? newest.date === todayLocal : newest.id > seenCall;
    if (!isNew) return;
    void fetch('/api/game/calls/seen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ callId: newest.id, energy: p.energy }) }).catch(() => null);
    const to = p.energy, from = Math.max(0, to - (newest.earned ?? 0));   // what this call earned, never goals ticked since the last one
    const hour = new Date().getHours(); const isNight = hour >= 20 || hour < 6;
    // say what changed: the sky (weather talk), else something new waiting in town
    const sky = state?.sky && state.sky.callId === newest.id ? state.sky.mood : null;
    const line = sky && !ROOM_MODE ? skyMoodLine(sky, isNight) : (state?.undiscovered ?? 0) > 0 ? place('Something is different in town. Go and have a look.', 'Something new arrived. Have a look.') : `${p.avatarName} is glad you picked up.`;
    setAfterCall({ from, to, shown: from, line, name: p.avatarName });
    if (ROOM_MODE) setFoldKey(k => k + 1);   // the room behind the after-call screen: sheet folded, what arrived in view
    // the chime needs the browser's audio; if it is still locked, play it on the first tap
    playUi('energy');
    window.setTimeout(() => { if (!audioReady()) window.addEventListener('pointerdown', () => playUi('energy'), { once: true }); }, 300);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.calls?.[0]?.id, state?.calls?.[0]?.status, state?.player?.energy]);
  useEffect(() => {
    if (!afterCall || afterCall.shown >= afterCall.to) return;
    const t = window.setTimeout(() => setAfterCall(a => a ? { ...a, shown: Math.min(a.to, a.shown + 1) } : a), afterCall.shown === afterCall.from ? 600 : 220);
    return () => window.clearTimeout(t);
  }, [afterCall]);
  // the town's card fades by itself; the room's full screen waits for a tap
  useEffect(() => { if (!afterCall || ROOM_MODE) return; const t = window.setTimeout(() => setAfterCall(null), 9000); return () => window.clearTimeout(t); }, [afterCall?.to, afterCall?.from]);
  useEffect(() => {
    if (panel !== 'home') return;
    let cancelled = false;
    fetch('/api/game/captures', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then((j: { captures?: Array<{ id: number; kind: string }> } | null) => {
      if (cancelled || !j?.captures) return;
      const photos = j.captures.filter(c => c.kind === 'photo').sort((a, b) => a.id - b.id).slice(0, 3).map(c => `/api/game/captures/${c.id}`);
      setHomePhotos(photos);
    }).catch(() => { /* no frames */ });
    return () => { cancelled = true; };
  }, [panel]);
  const onRoom = useCallback((clean: boolean) => setRoomClean(clean), []);
  // the avatar's spoken reflection for the open card
  const [reflection, setReflection] = useState<{ id: number; text: string; button: string | null; voiceUrl: string | null } | null>(null);
  // Storage → Look: the item comes back to its spot for the visit, the companion walks there, then the card opens
  const [visitItemId, setVisitItemId] = useState<number | null>(null);
  const visitPendingRef = useRef<WorldStateItem | null>(null);
  const [reflectionLoading, setReflectionLoading] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [renderer, setRenderer] = useState<'3d' | '2d' | null>(null);
  const [msgOpen, setMsgOpen] = useState(false);
  const [navTarget, setNavTarget] = useState<{ id: number } | { tile: { x: number; y: number } } | null>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [benchNear, setBenchNear] = useState(false);
  const [landmarkNear, setLandmarkNear] = useState<{ id: string; name: string } | null>(null);
  const [wide, setWide] = useState(true);
  // Phones: Safari zooms the page on a double tap or when a text box gets focus and keeps that zoom, which pushed the HUD off
  // the left edge and the D-pad under the toolbar on an iPhone. The town is a fixed full-screen scene, so lock the page scale
  // while the game is open (setting the meta also snaps an existing zoom back to 1) and restore the site default on leave.
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]'); if (!meta) return;
    const prev = meta.content; meta.content = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no';
    return () => { meta.content = prev; };
  }, []);
  // phones get the ✦ button; a mouse gets "click" (a left click on the town does what E does)
  const [touch, setTouch] = useState(false);
  useEffect(() => { try { setTouch(window.matchMedia('(pointer: coarse)').matches); } catch { /* no matchMedia */ } }, []);
  const prevPendingRef = useRef<number | null>(null);
  const bedRef = useRef<BedHandle | null>(null);
  const loopStopRef = useRef<(() => void) | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((msg: string, ms = 4500) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), ms);
  }, []);
  // the first time new music is open, say where to pick it (once per device)
  const musicOpen = !!state?.musicUnlocked;
  useEffect(() => {
    if (!ROOM_MODE || !musicOpen) return;
    try { if (localStorage.getItem('z3-music-hint') === '1') return; localStorage.setItem('z3-music-hint', '1'); } catch { return; }
    showToast('New music for your room. Pick a song in Settings (the gear, top right).', 7000);
  }, [musicOpen, showToast]);
  // the garden (Milestones → Your garden opens): planted once, grows a frame a day; dev ?gardenDays=N shows that day
  const [garden, setGarden] = useState<{ unlocked: boolean; plantedAt: string | null; stage: number; note: string | null; voiceUrl: string | null; tile: { x: number; y: number } } | null>(null);
  const [gardenCard, setGardenCard] = useState<'plant' | 'note' | null>(null);
  const [gardenBusy, setGardenBusy] = useState(false);
  const gardenNoticedRef = useRef(false);
  const loadGarden = useCallback(async () => {
    try { const res = await fetch('/api/game/garden', { cache: 'no-store' }); if (res.ok) setGarden(await res.json()); } catch { /* keep the last view */ }
  }, []);
  useEffect(() => { void loadGarden(); const id = window.setInterval(() => { void loadGarden(); }, 60_000); return () => window.clearInterval(id); }, [loadGarden]);
  const gardenDaysOverride = typeof window !== 'undefined' && process.env.NODE_ENV !== 'production' ? Number(new URLSearchParams(window.location.search).get('gardenDays') || 0) : 0;
  const gardenStage = garden ? (gardenDaysOverride > 0 && garden.plantedAt ? Math.min(10, gardenDaysOverride) : stageFor(garden.plantedAt)) : 0;
  useEffect(() => {   // the notice when it opens, once: like a new object, with a way there
    if (!garden?.unlocked || garden.plantedAt || gardenNoticedRef.current) return;
    let seen = false; try { seen = localStorage.getItem('zo-garden-noticed') === '1'; } catch { /* private mode */ }
    if (seen) return;
    gardenNoticedRef.current = true; try { localStorage.setItem('zo-garden-noticed', '1'); } catch { /* ignore */ }
    if (ROOM_MODE) return;   // the garden is part of the parked town
    showToast('Your garden is ready to plant, just left of your front door. Walk over and press E.', 9000);
  }, [garden, showToast]);
  const goToGarden = () => { setPanel('none'); if (garden) setNavTarget({ tile: garden.tile }); if (soundOn) playUi('blip'); };
  const openGarden = () => { if (!garden?.unlocked) return; if (!garden.plantedAt) setGardenCard('plant'); else { setGardenCard('note'); if (garden.note) speak(garden.note, garden.voiceUrl); } };
  const plant = async () => {
    setGardenBusy(true);
    try {
      const res = await fetch('/api/game/garden', { method: 'POST' }); const j = await res.json().catch(() => ({}));
      if (!res.ok) { showToast(j.error || 'Could not plant the garden.'); return; }
      setGarden(j.garden); setGardenCard('note'); if (soundOn) playUi('open'); if (j.garden?.note) speak(j.garden.note, j.garden.voiceUrl);
    } finally { setGardenBusy(false); }
  };

  const load = useCallback(async (visit: boolean) => {
    try {
      const res = await fetch(`/api/game/state${visit ? '?visit=1' : ''}`, { cache: 'no-store' });
      // Signed out: show the landing page (it carries Create account and Sign in). /zone3 rather than "/": browsers that saw
      // the first zone3.ai deploy cached a permanent "/" → /game redirect, and "/" would loop on them.
      if (res.status === 401) { router.push('/zone3'); return; }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as State;
      setState(data);
    } catch (e) {
      setError(place('Could not load your town. Check your connection and try again.', 'Could not load your room. Check your connection and try again.'));
      console.error(e);
    }
  }, [router]);

  // Initial fetch — an external-system sync (network), state lands asynchronously.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(true); }, [load]);

  // Poll while the tab is visible so a change that lands after a call shows up: every 5 s while Edge is
  // calling (so "Calling…" clears the moment the call ends), every 30 s otherwise. Coming back to the
  // tab (the player was on the phone) refreshes immediately.
  const inFlight = !!state?.inFlight || !!state?.wrappingUp;   // keep checking every 5 s until the call's result lands
  useEffect(() => {
    const id = window.setInterval(() => { if (document.visibilityState === 'visible') void load(false); }, inFlight ? 5_000 : 30_000);
    const onVis = () => { if (document.visibilityState === 'visible') void load(false); };
    document.addEventListener('visibilitychange', onVis); window.addEventListener('focus', onVis);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('focus', onVis); };
  }, [load, inFlight]);

  // ── derived world ──
  const townItems: CanvasTownItem[] = useMemo(() => (state?.items ?? [])
    .filter(i => i.kind === 'town' && (!i.stored || i.id === visitItemId) && typeof i.x === 'number' && typeof i.y === 'number')
    .map(i => ({ id: i.id, itemId: i.itemId, name: i.name, x: i.x as number, y: i.y as number, sprite: i.sprite as ObjectSprite, discovered: i.discovered, place: i.place })), [state, visitItemId]);
  // The player's own photo cutouts on their quest stands (latest ready per quest). Id space is separate.
  const photoTownItems: CanvasTownItem[] = useMemo(() => (state?.photoItems ?? [])
    .map(p => ({ id: p.id, itemId: photoItemId(p.mode, p.stand, p.size, p.assetUrl), name: p.name, x: p.x, y: p.y, sprite: 'snapshot' as ObjectSprite, discovered: true })), [state]);
  const allTownItems = useMemo(() => [...townItems, ...photoTownItems], [townItems, photoTownItems]);
  // the 2D town draws the mailbox as a town item (the 3D town builds it as a prop); the "!" shows while a letter waits
  const townItems2d = useMemo<CanvasTownItem[]>(() => state?.mailbox?.visible ? [...allTownItems, { id: MAILBOX_ITEM_ID, itemId: 'mailbox', name: 'Your mailbox', x: state.mailbox.tile.x, y: state.mailbox.tile.y, sprite: 'mailbox' as ObjectSprite, discovered: !state.mailbox.flagUp }] : allTownItems, [allTownItems, state?.mailbox]);
  // a letter arrived since the last look: say so once
  const flagRef = useRef<boolean | null>(null);
  const resetupRef = useRef(false);   // Settings, Change call time: an onboarded player going back through Setup (no questions follow)
  useEffect(() => {
    if (!state) return;
    const up = !!state.mailbox?.flagUp; const prev = flagRef.current; flagRef.current = up;
    if (prev === false && up && !ROOM_MODE) showToast('Something is waiting in the mailbox by your front door.', 8000);
  }, [state, showToast]);
  const openMailbox = useCallback(() => { if (!state?.mailbox?.visible) return; setDoorMode('mailbox'); setPanel('door'); if (soundOn) playUi('open'); }, [state?.mailbox?.visible, soundOn]);
  // Found town items leave the lawn in batches of three (server rule, `assignStorage`) and live here instead.
  const stored: WorldStateItem[] = useMemo(() => (state?.items ?? []).filter(i => i.kind === 'town' && i.stored), [state]);
  const storedCountRef = useRef<number | null>(null);
  useEffect(() => {
    if (!state) return; // first real state sets the baseline; only a later increase is news
    const prev = storedCountRef.current; storedCountRef.current = stored.length;
    if (prev !== null && stored.length > prev && !ROOM_MODE) showToast(`${stored.length - prev} things were tidied into storage. Find them in Home under Your storage.`);
  }, [state, stored.length, showToast]);
  // Earned accessories. The in-world sprite only changes when a fitted variant exists for the
  // avatar + item; otherwise the item lives in the inventory (top bar) and the reveal card.
  const carried: WorldStateItem[] = useMemo(() => (state?.items ?? []).filter(i => i.kind === 'avatar'), [state]);
  const equipped: string[] = useMemo(() => carried.map(i => i.itemId), [carried]);
  const ambient = useMemo(() => { const a = (state?.items ?? []).filter(i => i.kind === 'ambient'); return a.length ? a[a.length - 1] : null; }, [state]);
  const pending = useMemo(() => (state?.items ?? []).filter(i => !i.discovered), [state]);
  const night = ambient?.bed === 'crickets';

  // Renderer + layout are browser facts, read once on mount.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRenderer(pickRenderer());
    const mq = window.matchMedia('(min-width: 900px)');
    const apply = () => setWide(mq.matches);
    apply(); mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  // The post-call reveal opens the message view: whenever a load brings MORE pending changes than
  // we had (first load included), the avatar's update pops up with its one action.
  useEffect(() => {
    if (!state?.player) return;
    const prev = prevPendingRef.current;
    prevPendingRef.current = pending.length;
    if (pending.length > 0 && (prev === null || pending.length > prev)) setMsgOpen(true);
  }, [pending.length, state?.player]);

  // ── ambient sound bed ──
  useEffect(() => {
    bedRef.current?.stop(); bedRef.current = null;
    if (!soundOn || !state?.player || ROOM_MODE) return;   // the room has no ambient bed (the video is the scene)
    bedRef.current = startBed((ambient?.bed as AmbientBed | undefined) ?? 'birds');
    return () => { bedRef.current?.stop(); bedRef.current = null; };
  }, [soundOn, ambient?.bed, state?.player]);

  const toggleSound = () => {
    const next = !soundOn;
    ensureAudio(); setMuted(!next); setSoundOn(next);
    if (next) playUi('blip');
  };

  // ── the welcome gift: lands on the front lawn within half a minute of a new player first stepping out of Home (Derrick, 2026-12-02) ──
  useEffect(() => {
    const was = prevPanel.current; prevPanel.current = panel;
    const leftHome = was === 'home' && panel !== 'home';
    if (!(leftHome || ROOM_MODE) || giftArmed.current) return;
    if (!state?.player?.onboarded || state.items.some(i => i.itemId === WELCOME_GIFT.id)) return;
    giftArmed.current = true;
    const firstName = state.firstName;
    window.setTimeout(async () => {   // not cleared on a panel change: opening a panel in the meantime must not cancel the drop
      try {
        const res = await fetch('/api/game/welcome-gift', { method: 'POST' });
        const j = res.ok ? await res.json() as { created: boolean } : null;
        if (!j?.created) return;
        await load(false);
        if (soundOn) playUi('drop');
        showToast(place(`Something just landed on the lawn by your front door, ${firstName}. It has your name on it.`, `Something just arrived for you, ${firstName}. It has your name on it.`), 9000);
      } catch { /* the next visit tries again */ }
    }, WELCOME_GIFT_DELAY_MS);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel, state?.player?.onboarded]);

  // ── interactions ──
  const discover = useCallback(async (item: WorldStateItem) => {
    if (item.discovered) return;
    setState(s => s ? { ...s, items: s.items.map(i => i.id === item.id ? { ...i, discovered: true } : i), undiscovered: Math.max(0, s.undiscovered - 1) } : s);
    if (soundOn) playUi('discover');
    try {
      const res = await fetch('/api/game/discover', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id, kind: item.kind }) });
      const j = res.ok ? await res.json() as { discovered: boolean; gained?: number; energy?: number } : null;
      // the welcome gift carries the first ⚡: the same chime as a goal ticked off at Home, and a note
      if (j && (j.gained ?? 0) > 0) { if (soundOn) playUi('energy'); showToast(`+${j.gained} ⚡ from your welcome gift. You have ${j.energy} now.`, 7000); }
    } catch { /* best effort */ }
    if (item.kind === 'town') void load(false); // the server decides when a found batch moves into storage
  }, [soundOn, load, showToast]);

  const stopVoice = useCallback(() => { audioRef.current?.pause(); audioRef.current = null; try { window.speechSynthesis?.cancel(); } catch { /* no speech */ } }, []);
  const speak = useCallback((text: string, voiceUrl: string | null) => {
    stopVoice();
    // only the avatar's own voice (ElevenLabs, same as the calls); no device-voice stand-in, it reads as a different person
    void text;
    if (voiceUrl) { const a = new Audio(voiceUrl); audioRef.current = a; a.play().catch(() => { /* blocked: the replay button works after a tap */ }); }
  }, [stopVoice]);
  // The window line is prepared while the companion walks (text + voice fetched on "Look outside"), so it plays the
  // moment she reaches the glass (Derrick, 2026-12-02: the line came seconds late when it was requested on arrival).
  const windowPrep = useRef<{ seq: number; p: Promise<{ text: string; audio: HTMLAudioElement | null } | null> } | null>(null);
  const prepareWindowLine = useCallback(() => {
    const seq = ++windowLineSeq.current;
    const p = (async () => {
      try {
        const res = await fetch('/api/game/window-line', { method: 'POST' }); if (!res.ok) return null;
        const j = await res.json() as { text: string; voiceUrl: string | null };
        // preload the clip from our own URL (media from blob: is blocked by the page's security policy)
        let audio: HTMLAudioElement | null = null;
        if (j.voiceUrl) { audio = new Audio(j.voiceUrl); audio.preload = 'auto'; audio.load(); }
        return { text: j.text, audio };
      } catch { return null; }
    })();
    windowPrep.current = { seq, p };
  }, []);
  /** The companion has reached the window: play the prepared line in its voice and caption it until she goes back to the chair. */
  const onHomeArrive = useCallback((v: 'room' | 'window') => {
    if (windowLineTimer.current) { clearTimeout(windowLineTimer.current); windowLineTimer.current = null; }
    if (v === 'room') { stopVoice(); setWindowLine(null); return; }
    if (!windowPrep.current || windowPrep.current.seq !== windowLineSeq.current) prepareWindowLine(); // arrived without a tap (e.g. reload)
    const { seq, p } = windowPrep.current!;
    void p.then(line => {
      if (!line || seq !== windowLineSeq.current) return;   // they walked back before the line came
      setWindowLine(line.text);
      if (line.audio) { stopVoice(); audioRef.current = line.audio; line.audio.play().catch(() => { /* blocked until a tap */ }); }
      // the caption stays until "Back to the chair" (no fade timer)
    });
  }, [speak, stopVoice, prepareWindowLine]);
  // Adventures (Derrick, 2026-12-03): "Go on an adventure" sends the guide out for about eight hours; the room refreshes
  // itself the moment she is due back, so the card appears without a reload.
  const startAdventure = async () => {
    if (busy) return;
    if (homeView === 'window') { windowLineSeq.current++; windowPrep.current = null; stopVoice(); setWindowLine(null); setHomeView('room'); }
    try {
      const res = await fetch('/api/game/adventure', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const j = await res.json().catch(() => ({})) as AdventureView & { error?: string };
      if (!res.ok) { showToast(j.error || 'Could not start the adventure.'); return; }
      if (soundOn) playUi('blip');
      setState(s => (s ? { ...s, adventure: j } : s));
    } catch { showToast('Could not start the adventure. Check your connection.'); }
  };
  const adventureEndsAt = state?.adventure?.status === 'out' ? state.adventure.current?.endsAt ?? null : null;
  useEffect(() => {
    if (!adventureEndsAt) return;
    const ms = Math.min(Math.max(new Date(adventureEndsAt).getTime() - Date.now() + 1500, 1000), 2_000_000_000);
    const t = window.setTimeout(() => { void load(false); }, ms);
    return () => window.clearTimeout(t);
  }, [adventureEndsAt, load]);
  const toggleWindow = () => {
    if (homeView === 'room') { prepareWindowLine(); setHomeView('window'); onHomeArrive('window'); }
    else { windowLineSeq.current++; windowPrep.current = null; setHomeView('room'); onHomeArrive('room'); }
    if (soundOn) playUi('blip');
  };
  const openCardId = useRef<number | null>(null);
  const openCard = useCallback((item: WorldStateItem) => {
    openCardId.current = item.id;
    // the guide's screen stays open under a card opened from Your items (Derrick, 2026-12-03); anything else closes
    setCard(item); setPanel(p => (ROOM_MODE && p === 'guide' ? p : 'none'));
    setReflection(null);
    if (item.kind !== 'avatar' && item.id < 1_000_000) {
      setReflectionLoading(true);
      fetch(`/api/game/items/${item.id}/reflection`, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then((j: { text: string; button?: string | null; voiceUrl: string | null } | null) => {
        if (!j) return; setReflection({ id: item.id, text: j.text, button: j.button ?? null, voiceUrl: j.voiceUrl }); if (openCardId.current === item.id) speak(j.text, j.voiceUrl); /* never talk over a closed card */
      }).catch(() => null).finally(() => setReflectionLoading(false));
    }
    if (soundOn) { playUi('open'); loopStopRef.current?.(); if (item.loop) loopStopRef.current = playLoop(item.loop as Parameters<typeof playLoop>[0]); }
    void discover(item);
  }, [soundOn, discover]);

  // the first item closed (Derrick, 2026-12-03): show where items live, once per device
  const [itemsHint, setItemsHint] = useState(false);
  const dismissItemsHint = (open: boolean) => { setItemsHint(false); try { localStorage.setItem('z3-items-hint', '1'); } catch { /* shows again next time */ } if (open) setPanel('guide'); };
  const closeCard = () => {
    if (ROOM_MODE && card?.kind === 'item' && panel !== 'guide') { let seen = false; try { seen = localStorage.getItem('z3-items-hint') === '1'; } catch { /* private mode */ } if (!seen) setItemsHint(true); }
    openCardId.current = null; setCard(null); setVisitItemId(null); stopVoice(); loopStopRef.current?.(); loopStopRef.current = null; if (soundOn) playUi('close'); };
  /** Storage → Look: bring the item back to where it stood, walk the companion there, then open its card (with the voice). */
  const lookAtStored = (item: WorldStateItem) => {
    setPanel('none');
    if (typeof item.x !== 'number' || renderer !== '3d') { openCard(item); return; }
    setVisitItemId(item.id); visitPendingRef.current = item;
    window.setTimeout(() => setNavTarget({ id: item.id }), 50);   // after the item is back in the scene
    if (soundOn) playUi('blip');
    showToast(`${avatarName} is taking you back to the ${item.name.toLowerCase()}.`);
  };

  const onInteract = useCallback((it: CanvasTownItem) => {
    if (it.id === MAILBOX_ITEM_ID) { openMailbox(); return; }
    const item = state?.items.find(i => i.id === it.id);
    if (item) openCard(item);
  }, [state, openCard, openMailbox]);

  const callNow = async (goalId?: string, reflectionId?: string) => {
    setBusy(true);
    try {
      const res = await fetch('/api/game/call', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(reflectionId ? { reflectionId } : goalId ? { goalId } : {}) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { showToast(data.error || 'Could not start the call.'); return; }
      if (soundOn) playUi('ring');
      showToast(`${state?.player?.avatarName ?? 'Your companion'} is calling you now. You can close this page.`);
      void load(false);
    } finally { setBusy(false); }
  };

  const setActive = async (active: boolean) => {
    const res = await fetch('/api/game/pause', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ active }) });
    if (res.ok) { showToast(active ? 'Daily calls are back on.' : place('Daily calls paused. Your town stays as it is.', 'Daily calls paused. Your room stays as it is.')); void load(false); }
  };

  // ── render ──
  if (error) return <Shell><p style={{ color: 'var(--danger)' }}>{error}</p></Shell>;
  if (!state) return <Shell><p style={{ color: 'var(--muted)' }}>{place('Loading your town…', 'Loading your room…')}</p></Shell>;
  if (!state.player) return <Setup hasPhone={state.hasPhone} firstName={state.firstName} timezone={state.timezone} onDone={() => { showToast(place('Your town is ready. Walk around, then wait for the call.', resetupRef.current ? 'All set. Your guide and call time are saved.' : 'All set. A few quick questions next, then your room.')); void load(true); }} />;

  // after the welcome questions the player lands in Home (the room + today's goals + the first-steps note), not the open town
  if (!state.player.onboarded) return <Onboarding avatarId={state.player.avatarId} avatarName={state.player.avatarName} firstName={state.firstName} onDone={() => { setPanel('home'); void load(false); }} />;

  const avatarName = state.player.avatarName;
  // the daily opener: once per device per local day, the first time the room is opened (Derrick, 2026-12-03)
  const openerKey = ROOM_MODE ? `zone3-day-opener:${state.player.createdAt}:${localDayKey()}` : null;
  let openerSeen = true;
  if (openerKey && openerDone !== openerKey) { try { openerSeen = localStorage.getItem(openerKey) === '1'; } catch { openerSeen = false; } }
  const showOpener = !!openerKey && !openerSeen;
  const lastCall = state.calls[0];
  const workshopActive = (state.items ?? []).some(i => i.kind === 'town' && i.themeId === 'music');

  return (
    <div style={{ position: 'fixed', inset: 0, background: ROOM_MODE ? '#05070f' : '#0a0a0f', overflow: 'hidden', display: 'flex', justifyContent: ROOM_MODE ? 'center' : undefined, touchAction: 'manipulation' }}>
      <style>{`@media (hover: hover) and (pointer: fine) { .game-touch { display: none !important; } }
        .game-banner { top: 58px; } .game-near { bottom: 96px; }
        @keyframes zo-home-in { from { opacity: 0; } to { opacity: 1; } }
        .zo-home-scene { position: absolute; inset: 0; z-index: 11; animation: zo-home-in 520ms ease; background: #120d0a; }
        .zo-window-line { position: absolute; left: 12px; z-index: 13; min-width: min(340px, calc(100% - 24px)); max-width: min(520px, calc(100% - 24px)); width: max-content; padding: 10px 14px; border-radius: 14px; background: rgba(17,17,24,0.82); backdrop-filter: blur(10px); color: #f3ecdf; font-size: 15px; line-height: 1.4; animation: zo-window-line-in 420ms ease; pointer-events: none; }
        .zo-window-line-name { display: block; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.6; margin-bottom: 3px; }
        @keyframes zo-window-line-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
        @media (max-width: 899px) { .zo-home-sheet { top: auto !important; bottom: 0 !important; right: 0 !important; left: 0 !important; width: 100% !important; max-height: 50vh; border-radius: 18px 18px 0 0; } }
        @media (min-width: 900px) { .game-mobile-only { display: none !important; } }
        @media (max-width: 899px) { .game-desktop-only { display: none !important; } }
        @media (max-width: 640px) { .game-banner { top: 104px; } .game-near { bottom: 190px; } }`}</style>
      {showOpener && openerKey && (
        <DailyOpener day={daysWith(state.player.createdAt)} avatarId={state.player.avatarId} avatarName={avatarName}
          onStart={() => { try { localStorage.setItem(openerKey, '1'); } catch { /* private mode: shows again next open */ } setOpenerDone(openerKey); }} />
      )}
      <div style={{ position: 'relative', flex: ROOM_MODE ? '0 1 480px' : 1, minWidth: 0, width: '100%' }}>
      {ROOM_MODE ? (
        <Room avatarId={state.player.avatarId} avatarName={avatarName} firstName={state.firstName} inFlight={state.inFlight} busy={busy} active={state.player.active && !state.player.callsOff} callTime={fmtTime(state.player.callTime)}
          pending={pending} onOpenItem={(it) => openCard(it)}
          view={homeView} windowLine={windowLine} onToggleWindow={toggleWindow}
          homeKey={homeKey} onCall={(goalId) => { void callNow(goalId); }} onReflectionCall={(id) => { void callNow(undefined, id); }} onPhoto={(g) => { setCaptureGoal(g); setPanel('capture'); }} onEnergy={() => { void load(false); }}
          onCallNow={() => { if (state.inFlight) { showToast(`${avatarName} is already calling you.`); return; } if (busy) return; void callNow(); }} onHistory={() => setPanel('calls')} onGuide={() => setPanel(p => p === 'guide' ? 'none' : 'guide')} onAddGoal={() => setPanel('addGoal')}
          adventure={state.adventure ?? null} onAdventure={() => { void startAdventure(); }} onAdventureStory={() => { if (soundOn) playUi('open'); setPanel('adventure'); }}
          pet={state.pet ?? null} onHatch={() => { if (soundOn) playUi('open'); setPanel('hatch'); }} onPet={() => { if (soundOn) playUi('open'); setPanel('pet'); }}
          soundOn={soundOn} onSound={toggleSound} onSettings={() => setPanel(p => p === 'settings' ? 'none' : 'settings')}
          energy={state.player.energy} onEnergyTap={() => { setEnergyOpen(true); setLedger(null); fetch('/api/game/energy', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => setLedger(j ?? { error: true })).catch(() => setLedger({ error: true })); }}
          quiet={!!card || (homeView === 'window' && !!windowLine) || panel !== 'none' || !!afterCall} foldKey={foldKey}
          musicSrc={trackFor(trackId, !!state.musicUnlocked).src} />
      ) : renderer === '2d' ? (
        <GameCanvas avatarId={state.player.avatarId} equipped={equipped} townItems={townItems2d}
          particles={(ambient?.particles as ParticleKind | undefined) ?? null} night={night}
          paused={!!card || panel !== 'none' || pondOpen} soundOn={soundOn} onInteract={onInteract} onNear={setNear}
          workshopActive={workshopActive}
          activeItemId={card?.id ?? null} />
      ) : renderer === '3d' ? (
        <Town3D key={visiting?.id ?? 'plaza'} onRoadEnd={() => { const l = roadEndLine(roadEndCount.current++); showToast(`${avatarName}: "${l.text}"`, 5000); speak(l.text, `/api/game/road-end/voice?i=${l.index}`); }} skyMood={visiting ? null : skyMood} gratitudeLeaves={visiting ? 0 : (state.gratitude?.length ?? 0)} town={visiting ?? undefined} onKnock={setKnock} onDoorNear={setDoorNear} critterDay={visiting ? 0 : daysWith(state.player.createdAt)} avatarId={state.player.avatarId} equipped={equipped} townItems={visiting ? [] : allTownItems}
          particles={(ambient?.particles as ParticleKind | undefined) ?? null} night={night}
          paused={!!card || panel !== 'none' || pondOpen} soundOn={soundOn} onInteract={onInteract} onNear={setNear}
          workshopActive={workshopActive}
          activeItemId={card?.id ?? null}
          navTarget={navTarget} onNavDone={() => { setNavTarget(null); const p = visitPendingRef.current; if (p) { visitPendingRef.current = null; openCard(p); } }}
          onBenchNear={setBenchNear}
          onLandmarkNear={setLandmarkNear}
          onLandmark={(id) => { if (id === 'garden') openGarden(); else if (id === 'mailbox') openMailbox(); else if (id === 'pond') { setPondOpen(true); if (soundOn) playUi('open'); } else if (id === 'signpost') { const l = signpostLine(signpostCount.current++); showToast(`${avatarName}: "${l.text}"`, 6000); speak(l.text, `/api/game/signpost/voice?i=${l.index}`); } else { setTreeOpen(true); void load(false); if (soundOn) playUi('open'); } }}
          garden={{ visible: !!garden?.unlocked, stage: gardenStage }}
          mailbox={{ visible: !visiting && !!state.mailbox?.visible, flagUp: !!state.mailbox?.flagUp }}
          anchorWanted={wide && (msgOpen || !!card)} onAnchor={setAnchor} />
      ) : null}

      {renderer === '3d' && !ROOM_MODE && (
        <MessagePanel open={msgOpen && !card && panel === 'none'} onClose={() => { setMsgOpen(false); setAnchor(null); }}
          avatarName={avatarName} headUrl={`/game/avatars/h${state.player.avatarId.slice(1)}.webp`}
          pending={pending} callTime={fmtTime(state.player.callTime)} inFlight={state.inFlight}
          anchor={anchor} docked={wide}
          onGoTo={(item) => { setNavTarget({ id: item.id }); if (soundOn) playUi('blip'); }}
          onShow={(item) => openCard(item)}
          onCallNow={() => { void callNow(); }} />
      )}

      {/* top bar (the room draws its own) */}
      {!ROOM_MODE && <div style={{ position: 'absolute', top: 10, left: 10, right: 10, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', pointerEvents: 'none' }}>
        <Chip>
          <img src={`/game/avatars/h${state.player.avatarId.slice(1)}.webp`} alt="" width={26} height={26} style={{ borderRadius: 13, objectFit: 'cover' }} />
          <span style={{ fontWeight: 600 }}>{avatarName}</span>
          <span style={{ color: 'var(--muted)' }}>· {visiting ? visiting.name : `${state.firstName}'s town`}</span>
        </Chip>
        <button type="button" aria-label="Where your energy came from" onClick={() => { setEnergyOpen(true); setLedger(null); fetch('/api/game/energy', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => setLedger(j ?? { error: true })).catch(() => setLedger({ error: true })); }} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', pointerEvents: 'auto' }}>
          <Chip><span title="Energy">⚡ <b>{state.player.energy}</b></span></Chip>
        </button>
        <Chip>
          {state.inFlight ? <span style={{ color: 'var(--edg-green-light)' }}>● {avatarName} is calling you now…</span> : state.wrappingUp ? <span style={{ color: 'var(--edg-green-light)' }}>✦ {avatarName} is thinking about your call…</span>
            : state.player.active && !state.player.callsOff ? <span>📞 {avatarName} calls at <b>{fmtTime(state.player.callTime)}</b></span>
            : <span style={{ color: 'var(--warning)' }}>⏸ Daily calls paused</span>}
        </Chip>
        <div style={{ flex: 1 }} />
        <div style={{ display: 'flex', gap: 6, pointerEvents: 'auto' }}>
          {visiting && <button type="button" className="btn-primary" style={{ padding: '8px 12px', fontSize: 13, whiteSpace: 'nowrap' }} onClick={() => { setVisiting(null); setKnock(null); showToast('Back in your own town.'); }}>🏡 Back home</button>}
          <IconBtn label="Home" onClick={() => { setPanel(p => p === 'home' ? 'none' : 'home'); if (soundOn) playUi('blip'); }}>🏠</IconBtn>
          <IconBtn label="Milestones" onClick={() => { setPanel(p => p === 'milestones' ? 'none' : 'milestones'); if (soundOn) playUi('blip'); }}>🗺️</IconBtn>
          {pending.length > 0 && (
            <button type="button" className="btn-primary" style={{ padding: '8px 12px', fontSize: 13 }} onClick={() => { setPanel(p => p === 'new' ? 'none' : 'new'); if (soundOn) playUi('blip'); }}>
              ✨ {pending.length} new
            </button>
          )}
          <span style={{ position: 'relative' }}>
            <IconBtn label={`Calls with ${avatarName}`} onClick={() => { setPhoneMenu(m => !m); if (soundOn) playUi('blip'); }}>📞</IconBtn>
            {phoneMenu && (<>
              <div onClick={() => setPhoneMenu(false)} style={{ position: 'fixed', inset: 0, zIndex: 13 }} />
              <div className="glass-card" style={{ position: 'absolute', top: 44, left: 0, zIndex: 14, minWidth: 230, maxWidth: 'calc(100vw - 24px)', padding: 6, display: 'grid', gap: 4, background: 'rgba(17,17,24,0.94)', backdropFilter: 'blur(10px)' }}>
                <button type="button" className="btn-primary" style={{ padding: '10px 12px', fontSize: 14, textAlign: 'left', whiteSpace: 'nowrap' }}
                  onClick={() => { setPhoneMenu(false); if (state.inFlight) { showToast(`${avatarName} is already calling you.`); return; } if (busy) return; void callNow(); }}>
                  {state.inFlight ? `● ${avatarName} is calling you now…` : `📞 Call me now (${avatarName})`}
                </button>
                <button type="button" className="btn-secondary" style={{ padding: '10px 12px', fontSize: 14, textAlign: 'left', whiteSpace: 'nowrap' }} onClick={() => { setPhoneMenu(false); setPanel('calls'); }}>🕘 Call history</button>
              </div>
            </>)}
          </span>
          <IconBtn label={soundOn ? 'Mute' : 'Sound on'} onClick={toggleSound}>{soundOn ? '🔊' : '🔇'}</IconBtn>
          <IconBtn label="Settings" onClick={() => setPanel(p => p === 'settings' ? 'none' : 'settings')}>⚙️</IconBtn>
        </div>
      </div>}

      {/* reveal banner */}
      {renderer === '2d' && !ROOM_MODE && pending.length > 0 && panel === 'none' && !card && (
        <div className="game-banner" style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', pointerEvents: 'none', width: 'min(92vw, 520px)', display: 'flex', justifyContent: 'center' }}>
          <div className="glass-card" style={{ padding: '8px 14px', fontSize: 13, color: 'var(--edg-fg-soft)', border: '1px solid rgba(251,191,36,0.4)', textAlign: 'center' }}>
            Something changed since your call. Follow the <span style={{ color: '#fbbf24' }}>▲</span> and look for the <span style={{ color: '#fbbf24' }}>!</span>
          </div>
        </div>
      )}

      {/* near prompt */}
      {doorNear && !knock && !card && panel === 'none' && (
        <div style={{ position: 'absolute', left: '50%', bottom: 76, transform: 'translateX(-50%)', zIndex: 8, pointerEvents: 'none' }}>
          <div className="glass-card" style={{ padding: '8px 12px', fontSize: 13 }}><b>{avatarById(doorNear)?.name ?? 'Someone'}&apos;s door</b> <span style={{ color: 'var(--muted)' }}>· press <kbd>E</kbd> or {touch ? 'tap ✦' : 'click'} to knock</span></div>
        </div>
      )}
      {(near || benchNear || landmarkNear) && !card && panel === 'none' && (
        <div className="game-near" style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', pointerEvents: 'none' }}>
          <div className="glass-card" style={{ padding: '8px 14px', fontSize: 13 }}>
            <b>{near ? near.name : benchNear ? 'Fountain bench' : landmarkNear?.name}</b> <span style={{ color: 'var(--muted)' }}>· press <kbd>E</kbd> or {touch ? 'tap ✦' : 'click'}{near || landmarkNear ? '' : ' to sit'}</span>
          </div>
        </div>
      )}

      {/* hint for desktop */}
      {!ROOM_MODE && <div style={{ position: 'absolute', bottom: 12, left: '50%', transform: 'translateX(-50%)', color: 'var(--muted)', fontSize: 12, pointerEvents: 'none' }}>
        Move: arrows / WASD · Look: E · Jump: Space
      </div>}

      {/* item card */}
      {card && renderer === '3d' && !ROOM_MODE && (
        <RevealPanel open docked={wide} anchor={anchor} onClose={closeCard}
          kicker={card.kind === 'avatar' ? `New for ${avatarName}` : card.kind === 'ambient' ? 'New in the air' : 'New in town'}
          title={card.name} note={card.note}
          body={reflection?.id === card.id ? reflection.text : reflectionLoading ? `${avatarName} is thinking about this…` : (card.interact ?? card.desc) + (card.kind === 'avatar' && !hasFittedVariant(state.player.avatarId, card.itemId) ? ` ${avatarName} keeps it close.` : '')}
          icon={<ItemIcon item={card} size={44} />}
          extra={reflection?.id === card.id && reflection.voiceUrl ? <button type="button" onClick={() => speak(reflection.text, reflection.voiceUrl)} style={{ marginTop: 8, background: 'none', border: '1px solid rgba(255,255,255,0.2)', borderRadius: 10, color: '#e3e9ff', padding: '4px 10px', fontSize: 12, cursor: 'pointer' }}>🔊 Hear {avatarName} again</button> : null} />
      )}
      {card && (renderer !== '3d' || ROOM_MODE) && (
        // above the guide's screen (an item opened from Your items closes back to that screen, not the room)
        <div style={{ position: 'absolute', inset: 0, zIndex: 25 }}>
        <Modal onClose={closeCard} align="center">
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <div style={{ fontSize: 34, lineHeight: 1 }}><ItemIcon item={card} size={card.kind === 'item' ? 96 : 56} /></div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 1, color: 'var(--muted)' }}>{card.kind === 'avatar' ? `New for ${avatarName}` : card.kind === 'ambient' ? 'New in the air' : place('New in town', card.itemId === WELCOME_GIFT.id ? `For ${state.firstName}` : `For ${avatarName}`)}</div>
              <h2 style={{ margin: '2px 0 6px', fontSize: 20 }}>{card.name}</h2>
              {/* a planet item answers "why did I get this" in one line (its earning rule), then the player's own words when a call earned it */}
              {card.because && <p style={{ margin: '0 0 6px', color: 'var(--z3-energy)', fontWeight: 600 }}>{card.because}</p>}
              {card.note && <p style={{ margin: '0 0 8px', color: 'var(--z3-energy)', fontStyle: 'italic' }}>{card.because ? 'You said: ' : 'Because you said: '}“{card.note}”</p>}
              <p style={{ margin: 0, color: 'var(--edg-fg-soft)' }}>{reflection?.id === card.id ? reflection.text : reflectionLoading ? `${avatarName} is thinking about this…` : (card.interact ?? card.desc)}</p>
              {reflection?.id === card.id && reflection.voiceUrl && <button type="button" className="btn-secondary" style={{ marginTop: 8, padding: '4px 10px', fontSize: 12 }} onClick={() => speak(reflection.text, reflection.voiceUrl)}>🔊 Hear {avatarName} again</button>}
              {card.kind === 'avatar' && !hasFittedVariant(state.player.avatarId, card.itemId) && (
                <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--muted)' }}>{avatarName} keeps it close. Tap it next to {avatarName}&apos;s name any time.</p>
              )}
            </div>
          </div>
          {/* the reply button carries a whole sentence of the player's own words: it wraps and never runs off the card */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
            <button type="button" className="btn-primary" onClick={closeCard} style={{ maxWidth: '100%', whiteSpace: 'normal', textAlign: 'center', lineHeight: 1.3, overflowWrap: 'anywhere' }}>{reflection?.id === card.id && reflection.button ? reflection.button : 'Nice'}</button>
          </div>
        </Modal>
        </div>
      )}

      {/* what's new panel */}
      {panel === 'new' && !ROOM_MODE && (
        <Modal onClose={() => setPanel('none')} title="What changed">
          <p style={{ margin: '0 0 10px', color: 'var(--muted)', fontSize: 13 }}>{avatarName} built these from your last call. Tap an item in the air to see it; walk to anything in town.</p>
          {pending.map(i => (
            <div key={i.id} className="glass-card" style={{ padding: 10, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 20, display: 'inline-flex' }}><ItemIcon item={i} size={32} /></span>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600 }}>{i.name}</div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>{i.kind === 'town' ? 'Somewhere in town — follow the ▲' : i.kind === 'avatar' ? `For ${avatarName}` : 'In the air over the town'}</div>
              </div>
              {i.kind !== 'town' && <button type="button" className="btn-primary" style={{ padding: '6px 10px', fontSize: 12 }} onClick={() => openCard(i)}>See it</button>}
            </div>
          ))}
        </Modal>
      )}

      {/* camera: take a photo or a short video (quest proof later) */}
      {panel === 'capture' && (
        <CaptureModal onClose={() => { setPanel(captureGoal ? 'home' : 'none'); setCaptureGoal(null); }} onShowList={() => setPanel('captures')} goal={captureGoal}
          onSaved={(kind, questStarted, goalDone) => {
            if (goalDone) { playUi('energy'); showToast(`Goal done: +${goalDone.gained} ⚡ (${goalDone.energy} total)${questStarted && !ROOM_MODE ? '. Creating your town item…' : ''}`, 6000); setHomeKey(k => k + 1); void load(false); setCaptureGoal(null); setPanel('home'); }
            else { showToast(questStarted && !ROOM_MODE ? 'Creating your town item… you can keep playing.' : kind === 'photo' ? 'Photo saved to your album.' : 'Video saved to your album.', 6000); setPanel('captures'); }
            if (soundOn) playUi('discover');
          }} />
      )}
      {panel === 'calls' && <CallsPanel onClose={() => setPanel('none')} avatarName={avatarName} />}
      {panel === 'guide' && <GuideScreen firstName={state.firstName} avatarName={avatarName} items={state.items ?? []} onOpenItem={(it) => openCard(it)} onClose={() => setPanel('none')} />}
      {panel === 'adventure' && state.adventure?.current && (
        <AdventureScreen name={avatarName} avatarId={state.player.avatarId} typeId={state.adventure.current.typeId} title={state.adventure.current.title} soundOn={soundOn}
          onEnergy={(gained) => { if (gained > 0 && soundOn) playUi('energy'); }}
          onClose={() => { setPanel('none'); void load(false); if (soundOn) playUi('close'); }}
          onArchived={() => { setPanel('none'); void load(false); showToast(`Story archived. Tap ${avatarName}, then Adventures, to read it again.`); }} />
      )}
      {panel === 'hatch' && (
        <HatchScreen guideName={avatarName}
          onHatched={(v) => { setState(s => (s ? { ...s, pet: v } : s)); setHomeKey(k => k + 1); if (soundOn) playUi('discover'); }}
          onClose={() => { setPanel('none'); void load(false); if (soundOn) playUi('close'); }} />
      )}
      {panel === 'pet' && state.pet?.pet && (
        <PetScreen view={state.pet} soundOn={soundOn}
          onChange={(v) => setState(s => (s && s.player ? { ...s, pet: v, player: { ...s.player, energy: v.energy } } : s))}
          onFed={() => { if (soundOn) playUi('energy'); }}
          onClose={() => { setPanel('none'); void load(false); if (soundOn) playUi('close'); }} />
      )}
      {itemsHint && ROOM_MODE && panel === 'none' && !card && (
        <div role="dialog" aria-label="Where your items are" style={{ position: 'absolute', top: 58, left: 10, zIndex: 15, width: 'min(300px, calc(100% - 20px))' }}>
          <div style={{ marginLeft: 26, width: 0, height: 0, borderLeft: '9px solid transparent', borderRight: '9px solid transparent', borderBottom: '9px solid rgba(20,22,34,0.96)' }} />
          <div style={{ background: 'rgba(20,22,34,0.96)', border: '1px solid var(--z3-energy-border)', borderRadius: 14, padding: '12px 14px', color: '#f3ecdf', boxShadow: '0 10px 30px rgba(0,0,0,0.45)' }}>
            <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>{avatarName} keeps everything you give {pronounsFor(state.player.avatarId).him}.</div>
            <div style={{ fontSize: 14, opacity: 0.85, lineHeight: 1.4 }}>Tap {pronounsFor(state.player.avatarId).his} name up here any time to see your items, and what each one lets {pronounsFor(state.player.avatarId).him} do.</div>
            <div style={{ display: 'flex', gap: 8, marginTop: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="btn-secondary" style={{ padding: '7px 12px', fontSize: 13 }} onClick={() => dismissItemsHint(false)}>Got it</button>
              <button type="button" className="btn-primary" style={{ padding: '7px 12px', fontSize: 13 }} onClick={() => dismissItemsHint(true)}>Show me</button>
            </div>
          </div>
        </div>
      )}
      {panel === 'addGoal' && <AddGoalScreen onClose={() => setPanel('none')} onSaved={(added) => { setPanel('none'); setHomeKey(k => k + 1); if (soundOn) playUi('blip'); showToast(added ? 'Added to today\'s goals.' : 'Saved under All goals, Mine. Your list is full for today.'); }} />}
      {gardenCard === 'plant' && (
        <Modal onClose={() => setGardenCard(null)} title="🌱 Your garden">
          <p style={{ margin: '0 0 12px', fontSize: 15, lineHeight: 1.5 }}>A raised bed, right by your door. Plant it and it grows a little every day for ten days, whether you come by or not.</p>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn-secondary" onClick={() => setGardenCard(null)}>Not yet</button>
            <button type="button" className="btn-primary" disabled={gardenBusy} onClick={() => void plant()}>{gardenBusy ? 'Planting…' : '🌱 Plant garden'}</button>
          </div>
        </Modal>
      )}
      {gardenCard === 'note' && garden && (
        <Modal onClose={() => { setGardenCard(null); stopVoice(); }} title="🌱 Your garden">
          <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
            <img src={`/game/art/garden/garden-day-${String(Math.max(1, gardenStage)).padStart(2, '0')}.png`} alt="" width={96} height={101} style={{ width: 96, height: 101, objectFit: 'contain', flex: 'none' }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 1, color: 'var(--muted)' }}>Day {Math.max(1, gardenStage)} of 10{gardenStage >= 10 ? ' · in full bloom' : ''}</div>
              <p style={{ margin: '6px 0 0', fontSize: 15, lineHeight: 1.5 }}>{garden.note ?? 'Watch the garden grow every day.'}</p>
              {garden.voiceUrl && garden.note && <button type="button" className="btn-secondary" style={{ marginTop: 8, padding: '4px 10px', fontSize: 12 }} onClick={() => speak(garden.note!, garden.voiceUrl)}>🔊 Hear {avatarName} again</button>}
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}><button type="button" className="btn-primary" onClick={() => { setGardenCard(null); stopVoice(); }}>I&apos;ll be back</button></div>
        </Modal>
      )}
      {frameHit && (
        <div onClick={() => setFrameHit(null)} style={{ position: 'absolute', inset: 0, zIndex: 30, background: 'rgba(0,0,0,0.82)', display: 'grid', placeItems: 'center', padding: 16 }}>
          <div onClick={e => e.stopPropagation()} style={{ maxWidth: 'min(92vw, 900px)', maxHeight: '90vh', display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
            {frameHit.kind === 'photo'
              ? <img src={frameHit.url} alt="" style={{ maxWidth: '100%', maxHeight: '78vh', borderRadius: 10, boxShadow: '0 20px 60px rgba(0,0,0,0.6)', border: '10px solid #f2ead8' }} />
              : (() => {
                  const m = frameHit.memento; const pic = frameHit.artUrl ?? m.picture ?? null;
                  return (
                    <div style={{ background: '#f6efe2', color: '#3a2a1c', borderRadius: 10, padding: 14, maxWidth: 520, width: '100%', fontFamily: 'Georgia, serif', boxShadow: '0 20px 60px rgba(0,0,0,0.6)' }}>
                      {pic && <div style={{ background: 'radial-gradient(circle at 50% 45%, #fffaf0, #e6d9c2)', borderRadius: 6, display: 'grid', placeItems: 'center', padding: 10 }}><img src={pic} alt={m.name} style={{ maxWidth: '100%', maxHeight: '48vh', objectFit: 'contain', imageRendering: 'auto' }} /></div>}
                      <div style={{ fontWeight: 700, fontSize: 24, marginTop: 12 }}>{m.name}</div>
                      <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, color: '#8a7560', marginTop: 10 }}>Why it&apos;s here</div>
                      <p style={{ fontSize: 17, color: '#4f3d2c', margin: '4px 0 0', lineHeight: 1.45 }}>{m.itemId === WELCOME_GIFT.id ? <>I left it on the lawn by your door the day you moved in.</> : m.note ? <>From one of our calls, when you talked about {m.note}.</> : <>It arrived after one of our calls.</>}</p>
                    </div>
                  );
                })()}
            <button type="button" className="btn-secondary" style={{ padding: '8px 14px', fontSize: 13 }} onClick={() => setFrameHit(null)}>Close</button>
          </div>
        </div>
      )}
      {panel === 'door' && <DoorPanel onClose={() => setPanel('none')} avatarName={avatarName} firstName={state.firstName} mode={doorMode} speak={speak} stopVoice={stopVoice}
        onEnergy={(gained, total) => { showToast(`+${gained} ⚡ for a letter from a friend (${total} total)`, 6000); }} onChanged={() => { void load(false); }} />}
      {panel === 'milestones' && <MilestonesPanel onClose={() => setPanel('none')} avatarName={avatarName} onDoor={() => { setDoorMode('invite'); setPanel('door'); }} onGarden={() => { void loadGarden(); goToGarden(); }} onTree={() => { setPanel('none'); setTreeOpen(true); void load(false); }} onEnergy={() => { void load(false); void loadGarden(); }} onTravel={() => { setPanel('none'); setVisiting(HARBOUR); showToast(`${avatarName} walks you out along the shore road. Welcome to the Harbour.`, 6000); }} />}
      {knock && (() => { const av = avatarById(knock); return (
        <Modal onClose={() => setKnock(null)} title={av?.name ?? 'A neighbour'}>
          <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
            <img src={`/game/avatars/${knock}.webp`} alt="" width={96} height={96} style={{ width: 96, height: 96, borderRadius: 16, objectFit: 'cover', objectPosition: 'top', background: '#0b0b12', flex: 'none' }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 8 }}>{av?.tagline}</div>
              <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5 }}>{doorGreeting(av?.name ?? 'Someone', av?.traits ?? [], state.firstName)}</p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 14, justifyContent: 'flex-end' }}><button type="button" className="btn-primary" onClick={() => setKnock(null)}>Wave and walk on</button></div>
        </Modal>); })()}
      {panel === 'reflections' && state.player && <ReflectionsPanel onClose={() => setPanel('none')} avatarName={avatarName} inFlight={state.inFlight} busy={busy} onCall={(id) => { void callNow(undefined, id); }} />}
      {panel === 'captures' && <CapturesPanel onClose={() => setPanel('none')} onCapture={() => setPanel('capture')}
        onVisit={(townId) => { setPanel('none'); setNavTarget({ id: townId }); if (soundOn) playUi('blip'); }}
        onChanged={() => { void load(false); }} />}

      {/* home: today's goals + energy (the camera lives here) */}
      {panel === 'home' && renderer === '3d' && !ROOM_MODE && (
        <div className="zo-home-scene">
          <HomeScene avatarId={state.player.avatarId} bottomInset={homeInset} rightInset={homeRight} view={homeView} roomClean={roomClean} photos={homePhotos} mementos={homeMementos} onFrame={setFrameHit} onArrive={onHomeArrive} />
          {windowLine && homeView === 'window' && (
            <div className="zo-window-line" style={{ bottom: homeInset + 62, right: homeRight + 12 }} aria-live="polite">
              <span className="zo-window-line-name">{avatarName}</span>{windowLine}
            </div>
          )}
          <button type="button" className="btn-secondary" onClick={() => { if (homeView === 'room') prepareWindowLine(); setHomeView(v => { if (v === 'window') { windowLineSeq.current++; windowPrep.current = null; stopVoice(); setWindowLine(null); } return v === 'room' ? 'window' : 'room'; }); if (soundOn) playUi('blip'); }}
            style={{ position: 'absolute', left: 12, bottom: homeInset + 12, zIndex: 13, padding: '10px 14px', fontSize: 14, fontWeight: 600, background: 'rgba(17,17,24,0.82)', backdropFilter: 'blur(10px)' }}>
            {homeView === 'room' ? '🌅 Look outside' : '🛋️ Back to the chair'}
          </button>
        </div>
      )}
      {panel === 'home' && !ROOM_MODE && (
        <HomePanel key={homeKey} docked={renderer === '3d'} onRoom={onRoom} onInset={(b, r) => { setHomeInset(b); setHomeRight(r); }} avatarId={state.player.avatarId} avatarName={avatarName} firstName={state.firstName} inFlight={state.inFlight} busy={busy}
          onClose={() => setPanel('none')}
          onCall={(goalId) => { void callNow(goalId); }}
          onPhoto={(g) => { setCaptureGoal(g); setPanel('capture'); }}
          onCaptures={() => setPanel('captures')}
          onStorage={() => setPanel('storage')} storedCount={stored.length} onReflections={() => setPanel('reflections')}
          onMailbox={state.mailbox?.visible ? () => { setDoorMode('invite'); setPanel('door'); } : undefined} unopenedLetters={state.mailbox?.flagUp ? 1 : 0}
          onEnergy={() => { void load(false); }} />
      )}

      {/* storage: found town items, tidied off the lawn three at a time */}
      {panel === 'storage' && (
        <Modal onClose={() => setPanel('none')} title="Storage">
          <p style={{ margin: '0 0 10px', color: 'var(--muted)', fontSize: 13 }}>Things {avatarName} built that you have already found. Every three you find, they move in here so the lawn stays clear for what comes next.</p>
          {stored.map(i => (
            <div key={i.id} className="glass-card" style={{ padding: 10, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 20, display: 'inline-flex' }}><ItemIcon item={i} size={32} /></span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{i.name}</div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>{i.desc}</div>
              </div>
              <button type="button" className="btn-secondary" style={{ padding: '6px 10px', fontSize: 12 }} onClick={() => lookAtStored(i)}>Look</button>
            </div>
          ))}
        </Modal>
      )}

      {/* settings */}
      {panel === 'settings' && (
        <Modal onClose={() => setPanel('none')} title="Settings">
          <p style={{ color: 'var(--edg-fg-soft)', fontSize: 14 }}>{state.player.callsOff ? <>Daily calls are switched off for now. You can still tap Call me now.</> : state.player.active ? <>{avatarName} calls at <b>{fmtTime(state.player.callTime)}</b> ({state.timezone}).{state.player.callTime < '07:00' ? ' Calls before 7 AM are held back, so pick 7 AM or later to be sure it rings.' : ''}</> : <>Daily calls are paused. When you turn them back on, {avatarName} calls at <b>{fmtTime(state.player.callTime)}</b> ({state.timezone}).</>} One question, in your own words. {place('Your town changes after each answer.', `Some calls bring ${avatarName} something new.`)} Last call: {lastCall ? `${lastCall.date} (${lastCall.status})` : 'none yet'}.</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
            {state.player.callsOff ? null : state.player.active
              ? <button type="button" className="btn-secondary" onClick={() => setActive(false)}><Label icon={ICON.pause} size={16}>Pause daily calls</Label></button>
              : <button type="button" className="btn-primary" onClick={() => setActive(true)}><Label icon={ICON.play} size={16}>Resume daily calls</Label></button>}
            <button type="button" className="btn-secondary" onClick={() => { resetupRef.current = true; setState(s => s ? { ...s, player: null } : s); }}>{place('Change companion or time', 'Change guide or call time')}</button>
            <button type="button" className="btn-secondary" onClick={async () => { try { await fetch('/api/auth/logout', { method: 'POST' }); } catch { /* the cookie is cleared server-side; fall through */ } router.push('/game/join?mode=signin'); }}>Sign out</button>
          </div>
          {ROOM_MODE && (
            <div style={{ marginTop: 18 }}>
              <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, color: 'rgba(255,255,255,0.65)', marginBottom: 8 }}>Music</div>
              <div style={{ display: 'grid', gap: 8 }}>
                {ROOM_TRACKS.map(t => {
                  const open = !t.locked || !!state.musicUnlocked;
                  const on = trackFor(trackId, !!state.musicUnlocked).id === t.id;
                  return (
                    <button key={t.id} type="button" disabled={!open} aria-pressed={on} onClick={() => { pickTrack(t.id); if (!soundOn) toggleSound(); }}
                      className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', font: 'inherit', color: 'inherit', textAlign: 'left', cursor: open ? 'pointer' : 'default', opacity: open ? 1 : 0.6, border: on ? '1px solid var(--z3-energy-border)' : undefined }}>
                      <Icon src={on ? ICON.checkDone : ICON.soundOn} size={20} />
                      <span style={{ flex: 1 }}><span style={{ fontWeight: 600, fontSize: 14 }}>{t.title}</span>
                        {!open && <span style={{ display: 'block', fontSize: 12, opacity: 0.8 }}>Opens on day 3, or at 15 energy</span>}
                        {on && <span style={{ display: 'block', fontSize: 12, opacity: 0.8 }}>{soundOn ? 'Playing in your room' : 'Plays when sound is on'}</span>}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </Modal>
      )}

      {energyOpen && (
        <Modal onClose={() => setEnergyOpen(false)} title={<Label icon={ICON.energyBolt}>Your energy</Label>}>
          {!ledger ? <p style={{ margin: 0, color: 'var(--muted)' }}>Adding it up…</p>
            : 'error' in ledger ? <p style={{ margin: 0 }}>Couldn&apos;t load your energy right now. Try again in a moment.</p>
            : (() => {
                const byDay = new Map<string, typeof ledger.entries>();
                for (const e of ledger.entries) { const k = e.date; byDay.set(k, [...(byDay.get(k) ?? []), e]); }
                const dayLabel = (d: string) => !d ? 'Before the breakdown started' : d === todayLocal ? 'Today' : new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
                return (
                  <>
                    <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
                      {[['You have', ledger.balance], ['Earned', ledger.earned], ['Spent', ledger.spent]].map(([k, v]) => (
                        <div key={k as string} style={{ flex: 1, padding: '10px 12px', borderRadius: 12, background: 'var(--z3-energy-tint)', border: '1px solid var(--z3-energy-border)', textAlign: 'center' }}>
                          <div style={{ fontSize: 12, color: 'var(--muted)' }}>{k}</div><div style={{ fontSize: 22, fontWeight: 800 }}><Bolt size={20} /> {v}</div>
                        </div>
                      ))}
                    </div>
                    {ledger.entries.length === 0 && <p style={{ margin: 0, fontSize: 14 }}>{place(`Nothing yet. Take ${avatarName}'s call or finish a goal at Home to earn your first energy.`, `Nothing yet. Take ${avatarName}'s call or tick off a goal in the Goals tab to earn your first energy.`)}</p>}
                    {[...byDay.entries()].map(([d, list]) => (
                      <div key={d || 'earlier'} style={{ marginBottom: 12 }}>
                        <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 1, color: 'var(--muted)', margin: '4px 0 6px' }}>{dayLabel(d)}</div>
                        {list.map((e, i) => (
                          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                            <LedgerIcon kind={e.kind} goalId={e.goalId} icon={e.icon} emoji={e.emoji} size={24} />
                            <span style={{ flex: 1, fontSize: 14 }}>{e.label}</span>
                            <b style={{ color: e.amount >= 0 ? 'var(--z3-energy)' : '#f87171', fontSize: 14 }}>{e.amount >= 0 ? '+' : ''}{e.amount}<Bolt /></b>
                          </div>
                        ))}
                      </div>
                    ))}
                  </>
                );
              })()}
        </Modal>
      )}
      {treeOpen && (
        <Modal onClose={() => setTreeOpen(false)} title="🌳 Gratitude tree">
          {(state.gratitude?.length ?? 0) === 0 ? (
            <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5 }}>Tell {avatarName} on a call about something you are thankful for, and a brass leaf will light up on the tree.</p>
          ) : (
            <>
              <p style={{ margin: '0 0 12px', fontSize: 14, color: 'var(--muted)' }}>{state.gratitude!.length === 1 ? 'One leaf' : `${state.gratitude!.length} leaves`} so far, one for each time you told {avatarName} what you are thankful for.</p>
              <div style={{ display: 'grid', gap: 10 }}>
                {state.gratitude!.map(l => (
                  <div key={l.callId} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '10px 12px', borderRadius: 12, background: 'rgba(250,204,21,0.08)', border: '1px solid rgba(250,204,21,0.25)' }}>
                    <span style={{ fontSize: 22, lineHeight: 1 }}>🍂</span>
                    <div><div style={{ fontSize: 15, lineHeight: 1.45 }}>&ldquo;{l.text}&rdquo;</div><div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>{new Date(l.date + 'T12:00:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}</div></div>
                  </div>
                ))}
              </div>
            </>
          )}
        </Modal>
      )}
      {pondOpen && (
        <PondGame soundOn={soundOn} onClose={(banked) => { setPondOpen(false); if (banked) void load(false); if (soundOn) playUi('close'); }} />
      )}
      {afterCall && ROOM_MODE && (
        <AfterCallScreen name={afterCall.name} shown={afterCall.shown} gained={afterCall.to - afterCall.from} line={afterCall.line} hasNew={pending.length > 0}
          onOpen={() => { setAfterCall(null); const newest = [...pending].sort((a, b) => b.id - a.id)[0]; if (newest) openCard(newest); }} onClose={() => setAfterCall(null)} />
      )}
      {afterCall && !ROOM_MODE && (
        <div onClick={() => setAfterCall(null)} style={{ position: 'absolute', top: 70, left: '50%', transform: 'translateX(-50%)', zIndex: 40, width: 'min(360px, calc(100% - 24px))' }}>
          <div className="glass-card" style={{ padding: '16px 18px', textAlign: 'center', background: 'rgba(17,17,24,0.92)', border: '1px solid var(--z3-energy-border)', boxShadow: '0 10px 40px rgba(0,0,0,0.5)' }}>
            <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.75)' }}>After your call with {afterCall.name}</div>
            <div style={{ fontSize: 40, fontWeight: 800, lineHeight: 1.1, margin: '6px 0 2px' }}>⚡ {afterCall.shown}</div>
            <div style={{ fontSize: 15, color: 'var(--z3-energy)', fontWeight: 700 }}>{afterCall.to > afterCall.from ? `+${afterCall.to - afterCall.from} energy` : 'Your energy so far'}</div>
            <div style={{ fontSize: 14, color: 'rgba(255,255,255,0.9)', marginTop: 8 }}>{afterCall.line}</div>
          </div>
        </div>
      )}
      {toast && (
        <div style={{ position: 'absolute', bottom: 100, left: '50%', transform: 'translateX(-50%)', pointerEvents: 'none', width: 'max-content', maxWidth: 'calc(100% - 32px)' }}>
          <div className="glass-card" style={{ padding: '10px 16px', fontSize: 14, lineHeight: 1.4, border: '1px solid rgba(99,102,241,0.4)', whiteSpace: 'normal', textAlign: 'center', background: 'rgba(17,17,24,0.9)' }}>{toast}</div>
        </div>
      )}
      </div>
    </div>
  );
}

// ── small UI pieces ───────────────────────────────────────────────────────────────────────────

function Shell({ children }: { children: React.ReactNode }) {
  return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#0a0a0f', color: 'var(--foreground)', padding: 24 }}>{children}</div>;
}

function Chip({ children }: { children: React.ReactNode }) {
  return <div className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', fontSize: 13, color: 'var(--foreground)', pointerEvents: 'auto' }}>{children}</div>;
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" aria-label={label} title={label} onClick={onClick} className="glass-card" style={{ width: 38, height: 38, display: 'grid', placeItems: 'center', cursor: 'pointer', fontSize: 16, color: 'var(--foreground)' }}>{children}</button>;
}

function Modal({ children, onClose, title, align = 'center' }: { children: React.ReactNode; onClose: () => void; title?: React.ReactNode; align?: 'center' | 'bottom' }) {
  // close on a tap that STARTS on the dark background. The ✦ button opens cards on pointer-down, and on phones the
  // same finger's lift then lands on this backdrop as a click: that used to close the card straight away.
  const downOnBackdrop = useRef(false);
  const openedAt = useRef(Date.now());
  const backdropClick = () => { if (downOnBackdrop.current && Date.now() - openedAt.current > 350) onClose(); downOnBackdrop.current = false; };
  return (
    <div onPointerDown={e => { downOnBackdrop.current = e.target === e.currentTarget; }} onClick={backdropClick} style={{ position: 'absolute', inset: 0, background: align === 'bottom' ? 'linear-gradient(180deg, rgba(0,0,0,0) 30%, rgba(0,0,0,0.55))' : 'rgba(0,0,0,0.55)', display: 'grid', placeItems: align === 'bottom' ? 'end center' : 'center', padding: align === 'bottom' ? '16px 16px 28px' : 16, zIndex: 10 }}>
      <div onClick={e => e.stopPropagation()} className="glass-card" style={{ width: 'min(520px, 100%)', maxHeight: '85vh', overflowY: 'auto', padding: 18, color: 'var(--foreground)', background: '#111118' }}>
        {title && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}><h2 style={{ margin: 0, fontSize: 18 }}>{title}</h2><button type="button" aria-label="Close" onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 20, cursor: 'pointer' }}>×</button></div>}
        {children}
      </div>
    </div>
  );
}

// ── setup ─────────────────────────────────────────────────────────────────────────────────────

/** "America/New_York" → "New York time": the zone the call is really placed in (setup used to say it came from the phone number; it does not) */
function tzLabel(tz: string): string { const city = (tz || '').split('/').pop()?.replace(/_/g, ' '); return city ? `${city} time` : 'your account time'; }

function Setup({ hasPhone, firstName, timezone, onDone }: { hasPhone: boolean; firstName: string; timezone: string; onDone: () => void }) {
  const [avatarId, setAvatarId] = useState<string>(ROOM_MODE ? GUIDE_AVATAR_ID : PLAYABLE_AVATARS[0].id);   // the room: everyone starts with the guide
  const [callTime, setCallTime] = useState('09:00');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // the room offers the guides whose clips are all in (Orbit, and Vinyl once his land); the town offers its pick of two
  const choices = ROOM_MODE ? PLAYABLE_AVATARS.filter(a => ROOM_GUIDE_IDS.includes(a.id)).sort((x, y) => ROOM_GUIDE_IDS.indexOf(x.id) - ROOM_GUIDE_IDS.indexOf(y.id)) : PLAYABLE_AVATARS;
  const chosen = choices.find(a => a.id === avatarId) ?? choices[0] ?? PLAYABLE_AVATARS[0];

  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      const res = await fetch('/api/game/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ avatarId, callTime, phoneNumber: phone || undefined }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(data.error || 'Could not save.'); return; }
      ensureAudio(); onDone();
    } finally { setBusy(false); }
  };

  return (
    <div style={{ minHeight: '100vh', background: '#0a0a0f', color: 'var(--foreground)', padding: '24px 16px 48px' }}>
      <div style={{ maxWidth: 820, margin: '0 auto' }}>
        <div style={{ fontSize: 12, letterSpacing: 2, textTransform: 'uppercase', color: 'var(--accent)' }}>Zone 3</div>
        <h1 style={{ fontSize: 28, margin: '6px 0 4px' }}>{ROOM_MODE ? (choices.length > 1 ? `Pick your guide, ${firstName}.` : `Meet ${chosen.name}, your guide, ${firstName}.`) : `Pick your companion, ${firstName}.`}</h1>
        <p style={{ color: 'var(--muted)', margin: '0 0 18px' }}>{ROOM_MODE ? `${choices.length > 1 ? 'Your guide' : chosen.name} will call you once a day with one question. Answer in your own words. Some calls bring ${choices.length > 1 ? 'your guide' : chosen.name} something new.` : 'Your companion will call you once a day with one question. Answer in your own words. The next time you open this page, something will have changed.'}</p>

        {(!ROOM_MODE || choices.length > 1) && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 220px))', gap: 14 }}>
          {choices.map(a => (
            <button key={a.id} type="button" onClick={() => setAvatarId(a.id)} aria-pressed={a.id === avatarId}
              style={{ padding: 0, border: a.id === avatarId ? '2px solid var(--accent)' : '2px solid transparent', borderRadius: 14, background: 'var(--card)', cursor: 'pointer', overflow: 'hidden', boxShadow: a.id === avatarId ? '0 0 0 4px rgba(99,102,241,0.25)' : 'none' }}>
              <img src={`/game/avatars/${a.id}.webp`} alt={a.name} width={256} height={256} style={{ width: '100%', height: 'auto', display: 'block' }} loading="lazy" />
              <div style={{ padding: '8px 6px 2px', fontSize: 15, fontWeight: 700, color: 'var(--foreground)' }}>{a.name}</div>
              <div style={{ padding: '0 6px 8px', fontSize: 12, color: 'var(--muted)' }}>{a.tagline}</div>
            </button>
          ))}
        </div>}

        <div className="glass-card" style={{ marginTop: 18, padding: 16, display: 'grid', gap: 14 }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <img src={`/game/avatars/h${chosen.id.slice(1)}.webp`} alt="" width={48} height={48} style={{ borderRadius: 24, objectFit: 'cover' }} />
            <div><div style={{ fontWeight: 600 }}>{chosen.name}</div><div style={{ fontSize: 13, color: 'var(--muted)' }}>{chosen.tagline}</div></div>
          </div>
          <label style={{ display: 'grid', gap: 6, fontSize: 14 }}>
            <span>When should your {roleWord()} call you each day?</span>
            <input type="time" value={callTime} onChange={e => setCallTime(e.target.value)} className="input" style={{ maxWidth: 200 }} />
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>This is {tzLabel(timezone)}. Pick 7 AM or later. Earlier calls are held back, so they may not ring.</span>
          </label>
          {!hasPhone && (
            <label style={{ display: 'grid', gap: 6, fontSize: 14 }}>
              <span>Phone number for the call</span>
              <input type="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+1 416 555 0100" className="input" style={{ maxWidth: 260 }} />
            </label>
          )}
          {err && <div style={{ color: 'var(--danger)', fontSize: 13 }}>{err}</div>}
          <div>
            <button type="button" className="btn-primary" disabled={busy} onClick={submit}>{busy ? 'Saving…' : place('Enter town', 'Continue')}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
