'use client';

/**
 * Zone3 game (/play). Four tabs: Camp (home: missions, stores, your people), Meet (swipe), Chats, Create.
 * All state lives on the server; this file only draws it and sends taps.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import s from './play.module.css';
import { ITEMS, CATEGORIES, itemById, type Focus } from '@/lib/play/items';

type Tab = 'camp' | 'meet' | 'chats' | 'create';
interface PubChar { id: string; name: string; age: number; gender: string; role: string; tagline: string; bio: string; tags: string[]; custom: boolean }
interface Msg { id: number; sender: 'me' | 'them'; body: string; photo: null | 'pending' | 'ready' | 'failed'; createdAt: string }
interface MatchRow { character: PubChar; trust: number; tier: string; last: { sender: string; text: string; at: string } | null }
interface Learned { itemId: string; kind: 'favorite' | 'like' | 'dislike' }
interface ThreadView { character: PubChar; trust: number; tier: string; learned: Learned[]; photosOpen: boolean; messages: Msg[] }
interface LootLine { itemId: string; qty: number; foundBy?: string }
interface MissionView { id: number; focus: string; companionNames: string[]; endsAt: string; ready: boolean; loot: LootLine[] | null }
interface CampView { focuses: Focus[]; inventory: Record<string, number>; mission: MissionView | null; people: Array<{ character: PubChar; trust: number; tier: string }> }

const portrait = (id: string) => `/api/play/portrait/${encodeURIComponent(id)}`;

async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((j as { error?: string }).error || 'Something went wrong');
  return j as T;
}

export default function PlayApp({ playerName }: { playerName: string }) {
  const [tab, setTab] = useState<Tab>('meet');
  const [openChat, setOpenChat] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [gateOk, setGateOk] = useState<boolean | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [settings, setSettings] = useState(false);

  const say = useCallback((t: string) => {
    setToast(t);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setGateOk(localStorage.getItem('z3play.gate') === '1'));
    return () => cancelAnimationFrame(raf);
  }, []);

  const goChat = (id: string) => { setTab('chats'); setOpenChat(id); };

  return (
    <div className={s.app}>
      <div className={s.column}>
        <div className={s.top}>
          <div className={s.brand}>Zone3</div>
          <button className={s.pill} onClick={() => setSettings(true)}>⚙ {playerName || 'Settings'}</button>
        </div>
        <div className={s.body}>
          {tab === 'camp' && <Camp say={say} goChat={goChat} />}
          {tab === 'meet' && <Meet say={say} goChat={goChat} />}
          {tab === 'chats' && <Chats open={openChat} setOpen={setOpenChat} say={say} />}
          {tab === 'create' && <Create goChat={goChat} />}
        </div>
        <nav className={s.tabs}>
          {([['camp', '🏕️', 'Camp'], ['meet', '✦', 'Meet'], ['chats', '💬', 'Chats'], ['create', '✚', 'Create']] as const).map(([id, icon, label]) => (
            <button key={id} className={`${s.tab} ${tab === id ? s.tabOn : ''}`} onClick={() => { setTab(id); if (id !== 'chats') setOpenChat(null); }}>
              <span>{icon}</span><span>{label}</span>
            </button>
          ))}
        </nav>
        {toast && <div className={s.toast}>{toast}</div>}
        {settings && <Settings onClose={() => setSettings(false)} say={say} />}
        {gateOk === false && (
          <div className={s.overlay}>
            <div className={s.matchTitle} style={{ fontSize: 30 }}>Before you meet anyone</div>
            <p style={{ color: '#d4d9e8', lineHeight: 1.5, maxWidth: 340 }}>
              Everyone you meet in Zone3 is an AI character and a work of fiction. They may flirt, remember your name and
              feel real, but they are not real people, and what they say is not real advice.
            </p>
            <p style={{ color: '#8a94ad', fontSize: 13, maxWidth: 340, marginBottom: 22 }}>Zone3 is for adults. By continuing you confirm you are 18 or older.</p>
            <button className={s.primary} onClick={() => { localStorage.setItem('z3play.gate', '1'); setGateOk(true); }}>I am 18+ and I understand</button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Settings ─────────────────────────────────────────────────────────────────────────────────
function Settings({ onClose, say }: { onClose: () => void; say: (t: string) => void }) {
  const [mature, setMature] = useState<boolean | null>(null);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => { api<{ mature: boolean }>('/api/play/state').then((r) => setMature(r.mature)).catch((e) => say(e.message)); }, [say]);
  const save = async (on: boolean) => {
    try {
      const r = await api<{ mature: boolean }>('/api/play/settings', { mature: on, confirmAdult: on ? confirm : undefined });
      setMature(r.mature);
      say(r.mature ? 'Mature chat is on.' : 'Mature chat is off.');
    } catch (e) { say((e as Error).message); }
  };
  return (
    <div className={s.sheet} style={{ zIndex: 45 }}>
      <div className={s.sheetTitle}>Settings</div>
      <div className={s.section} style={{ marginTop: 12 }}>
        <div style={{ fontWeight: 700 }}>Mature chat {mature ? '· on' : '· off'}</div>
        <div className={s.sub} style={{ marginTop: 4 }}>
          Characters get bolder: openly flirty, suggestive banter. Off by default. Adults only.
        </div>
        {mature === false && (
          <label className={s.sub} style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10 }}>
            <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /> I am 18 or older
          </label>
        )}
        {mature !== null && (
          <button className={s.ghost} style={{ maxWidth: 'none' }} disabled={!mature && !confirm} onClick={() => save(!mature)}>
            {mature ? 'Turn mature chat off' : 'Turn mature chat on'}
          </button>
        )}
      </div>
      <p className={s.fine}>Everyone in Zone3 is a fictional adult AI character. Photos they send are always safe for work.</p>
      <button className={s.primary} style={{ maxWidth: 'none' }} onClick={onClose}>Done</button>
    </div>
  );
}

// ── Meet ─────────────────────────────────────────────────────────────────────────────────────
function Meet({ say, goChat }: { say: (t: string) => void; goChat: (id: string) => void }) {
  const [cards, setCards] = useState<PubChar[] | null>(null);
  const [showMe, setShowMe] = useState('everyone');
  const [match, setMatch] = useState<PubChar | null>(null);
  const [drag, setDrag] = useState({ x: 0, y: 0, on: false });
  const [leaving, setLeaving] = useState<0 | 1 | -1>(0);
  const [expanded, setExpanded] = useState(false);
  const start = useRef({ x: 0, y: 0 });
  const busy = useRef(false);

  useEffect(() => {
    api<{ showMe: string; cards: PubChar[] }>('/api/play/deck')
      .then((d) => { setCards(d.cards); setShowMe(d.showMe); })
      .catch((e) => say(e.message));
  }, [say]);

  const top = cards?.[0];
  const decide = async (dir: 'left' | 'right') => {
    if (!top || busy.current) return;
    busy.current = true;
    setLeaving(dir === 'right' ? 1 : -1);
    try {
      const r = await api<{ matched: boolean }>('/api/play/swipe', { id: top.id, dir });
      await new Promise((res) => setTimeout(res, 260));
      if (r.matched) setMatch(top);
      else if (dir === 'right') say(`${top.name} passed this time. Plenty more settlers out there.`);
      setCards((c) => (c ? c.slice(1) : c));
    } catch (e) { say((e as Error).message); }
    setLeaving(0); setDrag({ x: 0, y: 0, on: false }); setExpanded(false); busy.current = false;
  };

  const onDown = (e: React.PointerEvent) => { start.current = { x: e.clientX, y: e.clientY }; setDrag({ x: 0, y: 0, on: true }); (e.target as HTMLElement).setPointerCapture?.(e.pointerId); };
  const onMove = (e: React.PointerEvent) => { if (drag.on) setDrag({ x: e.clientX - start.current.x, y: e.clientY - start.current.y, on: true }); };
  const onUp = () => {
    if (!drag.on) return;
    if (drag.x > 110) decide('right');
    else if (drag.x < -110) decide('left');
    else { if (Math.abs(drag.x) < 6 && Math.abs(drag.y) < 6) setExpanded((v) => !v); setDrag({ x: 0, y: 0, on: false }); }
  };

  const changeShowMe = async (v: string) => {
    const d = await api<{ showMe: string; cards: PubChar[] }>('/api/play/settings', { showMe: v });
    setCards(d.cards); setShowMe(d.showMe);
  };

  if (!cards) return <div className={s.empty}>Finding settlers near you…</div>;
  const x = leaving ? leaving * 600 : drag.x;
  const style = { transform: `translate(${x}px, ${leaving ? drag.y : drag.y * 0.3}px) rotate(${x / 18}deg)`, transition: drag.on && !leaving ? 'none' : 'transform 0.28s ease' };

  return (
    <>
      <div className={s.choices} style={{ marginBottom: 10 }}>
        {(['women', 'men', 'everyone'] as const).map((v) => (
          <button key={v} className={`${s.choice} ${showMe === v ? s.choiceOn : ''}`} style={{ padding: 6, fontSize: 13 }} onClick={() => changeShowMe(v)}>
            {v === 'everyone' ? 'Everyone' : v === 'women' ? 'Women' : 'Men'}
          </button>
        ))}
      </div>
      {top ? (
        <>
          <div className={s.deck}>
            {cards[1] && <div className={`${s.card} ${s.cardBack}`}><img src={portrait(cards[1].id)} alt="" /></div>}
            <div className={s.card} style={style} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
              <img src={portrait(top.id)} alt={top.name} draggable={false} />
              <div className={`${s.stamp} ${s.stampYes}`} style={{ opacity: Math.max(0, Math.min(1, x / 100)) }}>SPARK</div>
              <div className={`${s.stamp} ${s.stampNo}`} style={{ opacity: Math.max(0, Math.min(1, -x / 100)) }}>PASS</div>
              <div className={s.cardShade}>
                <div className={s.cardName}>{top.name}<small>{top.age}</small></div>
                <div className={s.cardRole}>{top.role}</div>
                <div className={s.tags}>{top.tags.map((t) => <span key={t} className={s.tag}>{t}</span>)}</div>
                <div className={s.cardText}>{expanded ? top.bio : top.tagline}</div>
                {!expanded && <div className={s.sub} style={{ marginTop: 6 }}>Tap for more</div>}
              </div>
            </div>
            {cards[2] && <link rel="preload" as="image" href={portrait(cards[2].id)} />}
          </div>
          <div className={s.actions}>
            <button className={`${s.round} ${s.roundNo}`} aria-label="Pass" onClick={() => decide('left')}>✕</button>
            <button className={`${s.round} ${s.roundYes}`} aria-label="Connect" onClick={() => decide('right')}>✦</button>
          </div>
        </>
      ) : (
        <div className={s.empty}>
          <p>You have seen everyone who landed so far.</p>
          <button className={s.ghost} onClick={async () => { const d = await api<{ cards: PubChar[] }>('/api/play/deck', {}); setCards(d.cards); }}>See the people you passed again</button>
        </div>
      )}
      {match && (
        <div className={s.overlay}>
          <div className={s.matchTitle}>It&apos;s a spark!</div>
          <div className={s.ring}><img src={portrait(match.id)} alt={match.name} /></div>
          <div style={{ fontSize: 24, fontWeight: 800, marginBottom: 6 }}>{match.name}</div>
          <p className={s.sub} style={{ marginBottom: 22 }}>{match.name} liked you back and already sent you a message.</p>
          <button className={s.primary} onClick={() => { const id = match.id; setMatch(null); goChat(id); }}>Say hi</button>
          <button className={s.ghost} onClick={() => setMatch(null)}>Keep swiping</button>
        </div>
      )}
    </>
  );
}

// ── Chats ────────────────────────────────────────────────────────────────────────────────────
function Chats({ open, setOpen, say }: { open: string | null; setOpen: (id: string | null) => void; say: (t: string) => void }) {
  const [rows, setRows] = useState<MatchRow[] | null>(null);
  const load = useCallback(() => api<{ matches: MatchRow[] }>('/api/play/matches').then((r) => setRows(r.matches)).catch((e) => say(e.message)), [say]);
  useEffect(() => { if (!open) load(); }, [open, load]);

  if (open) return <Thread id={open} onBack={() => setOpen(null)} say={say} />;
  if (!rows) return <div className={s.empty}>Loading…</div>;
  if (!rows.length) return <div className={s.empty}>No one yet. Swipe in Meet to connect with someone.</div>;
  return (
    <div>
      {rows.map((r) => (
        <button key={r.character.id} className={s.row} onClick={() => setOpen(r.character.id)}>
          <img className={s.avatar} src={portrait(r.character.id)} alt="" />
          <div className={s.rowMain}>
            <div className={s.rowName}>{r.character.name} <span className={s.trustChip}>{r.tier} · {r.trust}</span></div>
            <div className={s.rowLast}>{r.last ? `${r.last.sender === 'me' ? 'You: ' : ''}${r.last.text}` : 'Say hi'}</div>
          </div>
        </button>
      ))}
    </div>
  );
}

function Thread({ id, onBack, say }: { id: string; onBack: () => void; say: (t: string) => void }) {
  const [t, setT] = useState<ThreadView | null>(null);
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const [sheet, setSheet] = useState<null | 'gift' | 'profile'>(null);
  const [inv, setInv] = useState<Record<string, number>>({});
  const [zoom, setZoom] = useState<number | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { api<ThreadView>(`/api/play/chat/${encodeURIComponent(id)}`).then(setT).catch((e) => say(e.message)); }, [id, say]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [t?.messages.length, typing]);

  const learnedToast = (name: string, ids: string[]) => {
    if (!ids.length || !t) return;
    const it = itemById(ids[0]);
    if (it) say(`Noted: ${name} has feelings about ${it.icon} ${it.name}. Check their profile.`);
  };

  const send = async () => {
    const body = text.trim();
    if (!body || !t || typing) return;
    setText('');
    const temp: Msg = { id: -Date.now(), sender: 'me', body, photo: null, createdAt: new Date().toISOString() };
    setT({ ...t, messages: [...t.messages, temp] });
    setTyping(true);
    try {
      const r = await api<ThreadView & { sent: Msg; replies: Msg[]; trustGained: number; newlyLearned: string[] }>(`/api/play/chat/${encodeURIComponent(id)}`, { text: body });
      setT((cur) => cur && { ...cur, ...r, messages: [...cur.messages.filter((m) => m.id !== temp.id), r.sent, ...r.replies] });
      learnedToast(r.character.name, r.newlyLearned);
    } catch (e) { say((e as Error).message); }
    setTyping(false);
  };

  const openGift = async () => {
    const c = await api<CampView>('/api/play/camp');
    setInv(c.inventory); setSheet('gift');
  };
  const give = async (itemId: string) => {
    try {
      const r = await api<ThreadView & { trustDelta: number; reply: Msg; newlyLearned: string[] }>('/api/play/gift', { characterId: id, itemId });
      setSheet(null);
      const it = itemById(itemId)!;
      setT((cur) => cur && { ...cur, ...r, messages: [...cur.messages, { id: -Date.now(), sender: 'me', body: `🎁 Sent you ${it.icon} ${it.name}`, photo: null, createdAt: '' }, r.reply] });
      say(r.trustDelta > 0 ? `Trust +${r.trustDelta}` : r.trustDelta < 0 ? `Trust ${r.trustDelta}. Not their thing.` : 'They loved it, but gifts stop adding trust after three a day.');
    } catch (e) { say((e as Error).message); }
  };

  if (!t) return <div className={s.empty}>Loading…</div>;
  const ch = t.character;
  const have = ITEMS.filter((i) => (inv[i.id] ?? 0) > 0);
  return (
    <div className={s.thread}>
      <div className={s.threadTop}>
        <button className={s.back} onClick={onBack} aria-label="Back">‹</button>
        <img className={s.avatar} style={{ width: 40, height: 40 }} src={portrait(ch.id)} alt="" onClick={() => setSheet('profile')} />
        <div style={{ flex: 1, cursor: 'pointer' }} onClick={() => setSheet('profile')}>
          <div style={{ fontWeight: 700 }}>{ch.name} <span className={s.trustChip}>{t.tier}</span></div>
          <div className={s.trustBar}><div className={s.trustFill} style={{ width: `${t.trust}%` }} /></div>
        </div>
        <button className={s.iconBtn} onClick={openGift} aria-label="Give a gift">🎁</button>
      </div>
      <div className={s.msgs}>
        <div className={s.sub} style={{ textAlign: 'center', margin: '4px 0 10px' }}>You connected with {ch.name}</div>
        {t.messages.map((m) => m.photo ? (
          <div key={m.id} className={s.photo} onClick={() => setZoom(m.id)}>
            {m.body && <div className={s.bubble}>{m.body}</div>}
            <PhotoImg id={m.id} />
          </div>
        ) : (
          <div key={m.id} className={`${s.bubble} ${m.sender === 'me' ? s.me : s.them}`}>{m.body}</div>
        ))}
        {typing && <div className={s.typing}>{ch.name} is typing…</div>}
        <div ref={end} />
      </div>
      <div className={s.composer}>
        <input className={s.input} value={text} maxLength={1000} placeholder={`Message ${ch.name}`} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') send(); }} />
        <button className={s.send} onClick={send} aria-label="Send">➤</button>
      </div>

      {sheet === 'gift' && (
        <div className={s.sheet}>
          <div className={s.sheetTitle}>Give {ch.name} something</div>
          <div className={s.sub}>The better it fits them, the more they trust you. Chat to learn what they love.</div>
          {have.length ? (
            <div className={s.grid}>
              {have.map((i) => (
                <button key={i.id} className={s.itemBtn} onClick={() => give(i.id)}>
                  <span className={s.qty}>×{inv[i.id]}</span><b>{i.icon}</b>{i.name}
                </button>
              ))}
            </div>
          ) : <p className={s.sub} style={{ marginTop: 14 }}>Your stores are empty. Send a mission out from Camp to find things.</p>}
          <button className={s.ghost} style={{ maxWidth: 'none' }} onClick={() => setSheet(null)}>Close</button>
        </div>
      )}
      {sheet === 'profile' && (
        <div className={s.sheet}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <img className={s.avatar} style={{ width: 72, height: 72 }} src={portrait(ch.id)} alt="" />
            <div>
              <div className={s.sheetTitle}>{ch.name}, {ch.age}</div>
              <div className={s.sub}>{ch.role}</div>
              <div className={s.sub}>Trust {t.trust}/100 · {t.tier}</div>
            </div>
          </div>
          <p style={{ fontSize: 14, lineHeight: 1.45 }}>{ch.bio}</p>
          <div className={s.sheetTitle} style={{ fontSize: 15 }}>What you have learned</div>
          {t.learned.length ? t.learned.map((l) => {
            const it = itemById(l.itemId);
            return it && <div key={l.itemId} className={s.loot}><b>{it.icon}</b>{it.name}<span className={s.sub} style={{ marginLeft: 'auto' }}>{l.kind === 'favorite' ? '★ favourite' : l.kind === 'like' ? 'loves it' : 'not a fan'}</span></div>;
          }) : <p className={s.sub}>Nothing yet. Ask about their favourite food, what they miss, what they would love to be given.</p>}
          <p className={s.fine}>{t.photosOpen ? `${ch.name} trusts you enough to send photos. Ask for one.` : `${ch.name} will send photos once you are Friendly (trust 20).`}</p>
          <button className={s.ghost} style={{ maxWidth: 'none' }} onClick={() => setSheet(null)}>Close</button>
        </div>
      )}
      {zoom !== null && (
        <div className={s.overlay} onClick={() => setZoom(null)}>
          <img src={`/api/play/photo/${zoom}`} alt="" style={{ maxWidth: '100%', maxHeight: '85%', borderRadius: 16 }} />
        </div>
      )}
    </div>
  );
}

function PhotoImg({ id }: { id: number }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <>
      {!loaded && <div className={s.typing} style={{ padding: 16 }}>sending a photo…</div>}
      <img src={`/api/play/photo/${id}`} alt="" onLoad={() => setLoaded(true)} onError={() => setLoaded(true)} style={loaded ? undefined : { height: 0 }} />
    </>
  );
}

// ── Create ───────────────────────────────────────────────────────────────────────────────────
function Create({ goChat }: { goChat: (id: string) => void }) {
  const [f, setF] = useState({ name: '', age: '25', gender: 'woman', looks: '', personality: '' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async () => {
    setErr(null); setBusy(true);
    try {
      const r = await api<{ character: PubChar }>('/api/play/characters', { ...f, age: Number(f.age) });
      goChat(r.character.id);
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };

  return (
    <div className={s.section}>
      <div className={s.h}>Create someone</div>
      <div className={s.sub}>Describe a settler and they join the planet, already matched with you. Their tastes are a mystery until you chat.</div>
      <label className={s.label}>Name</label>
      <input className={s.field} value={f.name} maxLength={24} onChange={set('name')} placeholder="e.g. Aurora" />
      <label className={s.label}>Age (18 or older)</label>
      <input className={s.field} type="number" min={18} max={99} value={f.age} onChange={set('age')} />
      <label className={s.label}>They are…</label>
      <div className={s.choices}>
        {([['woman', 'Female'], ['man', 'Male'], ['nonbinary', 'Non-binary']] as const).map(([v, l]) => (
          <button key={v} className={`${s.choice} ${f.gender === v ? s.choiceOn : ''}`} onClick={() => setF({ ...f, gender: v })}>{l}</button>
        ))}
      </div>
      <label className={s.label}>What they look like</label>
      <textarea className={s.field} rows={3} maxLength={400} value={f.looks} onChange={set('looks')} placeholder="e.g. tall, warm brown skin, short curly hair, green eyes, always in a denim jacket" />
      <label className={s.label}>Personality (optional)</label>
      <textarea className={s.field} rows={2} maxLength={300} value={f.personality} onChange={set('personality')} placeholder="e.g. sarcastic, loyal, a hopeless romantic" />
      {err && <div className={s.error}>{err}</div>}
      <button className={s.primary} style={{ marginTop: 16, maxWidth: 'none' }} disabled={busy} onClick={submit}>{busy ? 'Bringing them to the planet…' : 'Create and match'}</button>
      <p className={s.fine}>Characters are always adults and always original: describe a look, not a real or famous person.</p>
    </div>
  );
}

// ── Camp (home) ──────────────────────────────────────────────────────────────────────────────
function Camp({ say, goChat }: { say: (t: string) => void; goChat: (id: string) => void }) {
  const [c, setC] = useState<CampView | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [crew, setCrew] = useState<string[]>([]);
  const [result, setResult] = useState<{ loot: LootLine[]; bonds: Array<{ name: string; trust: number }> } | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(() => api<CampView>('/api/play/camp').then(setC).catch((e) => say(e.message)), [say]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const go = async () => {
    if (!focus) return;
    setBusy(true);
    try {
      const r = await api<{ loot?: LootLine[]; bonds?: Array<{ name: string; trust: number }>; camp?: CampView }>('/api/play/mission', { focus, companions: crew });
      if (r.loot) { setResult({ loot: r.loot, bonds: r.bonds ?? [] }); if (r.camp) setC(r.camp); }
      else load();
      setCrew([]);
    } catch (e) { say((e as Error).message); }
    setBusy(false);
  };
  const claim = async (id: number) => {
    try {
      const r = await api<{ loot: LootLine[]; bonds: Array<{ name: string; trust: number }>; camp: CampView }>('/api/play/mission/claim', { id });
      setResult({ loot: r.loot, bonds: r.bonds }); setC(r.camp);
    } catch (e) { say((e as Error).message); }
  };

  if (!c) return <div className={s.empty}>Loading camp…</div>;
  const out = c.mission;
  const left = out ? Math.max(0, new Date(out.endsAt).getTime() - now) : 0;
  const owned = ITEMS.filter((i) => (c.inventory[i.id] ?? 0) > 0);

  return (
    <>
      <div className={s.section}>
        <div className={s.h}>Missions</div>
        {out ? (
          <>
            <div className={s.sub}>{c.focuses.find((f) => f.id === out.focus)?.name}{out.companionNames.length ? ` with ${out.companionNames.join(', ')}` : ''}</div>
            {left > 0
              ? <p style={{ fontSize: 15 }}>Back in {Math.floor(left / 3600000)}h {Math.floor((left % 3600000) / 60000)}m {Math.floor((left % 60000) / 1000)}s</p>
              : <button className={s.primary} style={{ marginTop: 12, maxWidth: 'none' }} onClick={() => claim(out.id)}>They are back. See what they found</button>}
          </>
        ) : (
          <>
            <div className={s.sub}>Pick where to go. Bring up to three people you have matched with: they find more the more they trust you, and grow closer for going.</div>
            {c.focuses.map((f) => (
              <button key={f.id} className={`${s.focus} ${focus === f.id ? s.focusOn : ''}`} onClick={() => setFocus(f.id)}>
                <b>{f.icon}</b><div><div style={{ fontWeight: 700 }}>{f.name}</div><div className={s.sub}>{f.blurb}</div></div>
              </button>
            ))}
            {c.people.length > 0 && (
              <>
                <div className={s.label}>Who comes along ({crew.length}/3)</div>
                <div className={s.people}>
                  {c.people.map((p) => {
                    const on = crew.includes(p.character.id);
                    return (
                      <button key={p.character.id} className={`${s.person} ${on ? s.personOn : ''}`}
                        onClick={() => setCrew(on ? crew.filter((x) => x !== p.character.id) : crew.length < 3 ? [...crew, p.character.id] : crew)}>
                        <img src={portrait(p.character.id)} alt="" /><div>{p.character.name}</div><div className={s.sub} style={{ fontSize: 10 }}>trust {p.trust}</div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            <button className={s.primary} style={{ marginTop: 14, maxWidth: 'none' }} disabled={!focus || busy} onClick={go}>{busy ? 'Heading out…' : 'Go on a mission'}</button>
          </>
        )}
      </div>

      <div className={s.section}>
        <div className={s.h}>Your stores</div>
        {owned.length ? CATEGORIES.map((cat) => {
          const items = owned.filter((i) => i.category === cat.id);
          return items.length ? (
            <div key={cat.id}>
              <div className={s.label}>{cat.icon} {cat.name}</div>
              <div className={s.grid} style={{ marginTop: 0 }}>
                {items.map((i) => <div key={i.id} className={s.itemBtn} style={{ cursor: 'default' }}><span className={s.qty}>×{c.inventory[i.id]}</span><b>{i.icon}</b>{i.name}</div>)}
              </div>
            </div>
          ) : null;
        }) : <p className={s.sub}>Nothing yet. Go on a mission to bring things home, then give them to the people you like.</p>}
      </div>

      <div className={s.section}>
        <div className={s.h}>Your people</div>
        {c.people.length ? c.people.map((p) => (
          <button key={p.character.id} className={s.row} onClick={() => goChat(p.character.id)}>
            <img className={s.avatar} src={portrait(p.character.id)} alt="" />
            <div className={s.rowMain}>
              <div className={s.rowName}>{p.character.name} <span className={s.trustChip}>{p.tier}</span></div>
              <div className={s.trustBar} style={{ width: '100%' }}><div className={s.trustFill} style={{ width: `${p.trust}%` }} /></div>
            </div>
          </button>
        )) : <p className={s.sub}>No matches yet. Head to Meet.</p>}
      </div>

      {result && (
        <div className={s.overlay}>
          <div className={s.matchTitle} style={{ fontSize: 30 }}>Back from the mission</div>
          <div style={{ width: '100%', maxWidth: 340, textAlign: 'left', maxHeight: '50vh', overflowY: 'auto' }}>
            {result.loot.map((l, k) => {
              const it = itemById(l.itemId);
              return it && <div key={k} className={s.loot}><b>{it.icon}</b><span>{it.name}{l.qty > 1 ? ` ×${l.qty}` : ''}</span>{it.rarity !== 'common' && <span className={s.trustChip}>{it.rarity}</span>}<span className={s.sub} style={{ marginLeft: 'auto' }}>{l.foundBy ? `found by ${l.foundBy}` : ''}</span></div>;
            })}
          </div>
          {result.bonds.length > 0 && <p className={s.sub} style={{ marginTop: 12 }}>{result.bonds.map((b) => b.name).join(', ')} grew closer to you (+3 trust).</p>}
          <button className={s.primary} style={{ marginTop: 18 }} onClick={() => { setResult(null); setFocus(null); }}>Nice</button>
        </div>
      )}
    </>
  );
}
