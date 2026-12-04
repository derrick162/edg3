'use client';

/**
 * Zone3 room — the Insights tab (Derrick, 2026-12-03): what the guide noticed on each call (mood, energy, what was on
 * the player's mind, what went well, what lifted or drained them, how they sounded next to their usual), and once three
 * calls are read, the patterns: what gives them energy, what drains it, what keeps going well, what keeps coming up,
 * and one thing worth a look. A friend noticing, never a score. lib/game/insights.ts does the reading.
 */
import { useEffect, useState } from 'react';
import type { InsightsView, InsightCallView, PatternItem, Mention } from '@/lib/game/insights';

// the last view, kept while the app is open (in memory only: these are the player's own words), so going back to the
// tab shows it at once and only a new call is read (Derrick, 2026-12-03: "it should be cached")
let lastView: InsightsView | null = null;

const fmt = (d: string) => { const t = new Date(d + 'T12:00:00'); return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }); };
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const ENERGY_WORD = ['', 'Low energy', 'Medium energy', 'High energy'];
const head: React.CSSProperties = { fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', opacity: 0.65, fontWeight: 600 };

function Bars({ n, size = 1 }: { n: number; size?: number }) {
  return (
    <span aria-hidden style={{ display: 'inline-flex', alignItems: 'flex-end', gap: 2 * size }}>
      {[1, 2, 3].map(i => <span key={i} style={{ width: 4 * size, height: (4 + i * 3) * size, borderRadius: 2, background: i <= n ? 'var(--z3-energy)' : 'rgba(255,255,255,0.14)' }} />)}
    </span>
  );
}

function PatternList({ title, items, tone }: { title: string; items: PatternItem[]; tone: 'good' | 'heavy' }) {
  if (!items.length) return null;
  return (
    <div>
      <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>{title}</div>
      <div style={{ display: 'grid', gap: 4 }}>
        {items.map(p => (
          <div key={p.topic} style={{ fontSize: 13, lineHeight: 1.4 }}>
            <span style={{ fontWeight: 600, color: tone === 'good' ? 'var(--z3-energy)' : undefined }}>{cap(p.topic)}</span>
            <span style={{ opacity: 0.6 }}> · {p.calls} calls</span>
            {p.said && <div style={{ opacity: 0.7, fontSize: 12.5 }}>&ldquo;{p.said}&rdquo;</div>}
          </div>
        ))}
      </div>
    </div>
  );
}

function MentionRow({ label, items }: { label: string; items: Mention[] }) {
  if (!items.length) return null;
  return (
    <div style={{ fontSize: 13, lineHeight: 1.45 }}>
      <span style={{ fontWeight: 600 }}>{label}: </span>
      {items.map((m, i) => <span key={m.topic}>{i ? '; ' : ''}{cap(m.topic)}{m.said ? <span style={{ opacity: 0.7 }}> (&ldquo;{m.said}&rdquo;)</span> : null}</span>)}
    </div>
  );
}

function CallCard({ c, open, onToggle }: { c: InsightCallView; open: boolean; onToggle: () => void }) {
  const r = c.reading;
  if (r?.skip) {
    return (
      <div style={{ padding: '9px 12px', borderRadius: 14, background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.06)' }}>
        <span style={{ fontSize: 12.5, opacity: 0.6 }}>{fmt(c.date)}</span>
        <div style={{ fontSize: 13.5, opacity: 0.65, marginTop: 2 }}>{r.skip === 'voicemail' ? 'The call reached your voicemail, so it is not counted here.' : 'A short call, not enough to go on. It is not counted here.'}</div>
      </div>
    );
  }
  const more = !!r && (r.worries.length + r.wins.length + r.lifts.length + r.drains.length > 0 || !!c.voiceNote);
  return (
    <button type="button" aria-expanded={open} onClick={more ? onToggle : undefined}
      style={{ all: 'unset', boxSizing: 'border-box', cursor: more ? 'pointer' : 'default', display: 'block', padding: '10px 12px', borderRadius: 14, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 12.5, opacity: 0.65 }}>{fmt(c.date)}</span>
        {r && r.source === 'model' && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, opacity: 0.85 }} title={ENERGY_WORD[r.energy]}><Bars n={r.energy} />{ENERGY_WORD[r.energy]}</span>}
      </div>
      {r ? (
        <>
          {r.source === 'model' ? <div style={{ fontWeight: 700, fontSize: 16, marginTop: 2 }}>{c.moodLabel}</div> : <div style={{ fontWeight: 700, fontSize: 16, marginTop: 2 }}>Not read yet</div>}
          <div style={{ fontSize: 14, lineHeight: 1.45, opacity: 0.9, marginTop: 2 }}>{r.line}</div>
          {open && (
            <div style={{ display: 'grid', gap: 4, marginTop: 8 }}>
              <MentionRow label="On your mind" items={r.worries} />
              <MentionRow label="Went well" items={r.wins} />
              <MentionRow label="Gave you energy" items={r.lifts} />
              <MentionRow label="Took your energy" items={r.drains} />
              {c.voiceNote && <div style={{ fontSize: 13, opacity: 0.75 }}>{c.voiceNote}</div>}
            </div>
          )}
          {more && !open && <div style={{ fontSize: 12, opacity: 0.55, marginTop: 4 }}>Tap for what came up</div>}
        </>
      ) : (
        <div style={{ fontSize: 13.5, opacity: 0.7, marginTop: 2 }}>Reading this call…</div>
      )}
    </button>
  );
}

export function RoomInsights({ avatarName, refreshKey }: { avatarName: string; refreshKey?: number }) {
  const [data, setData] = useState<InsightsView | null>(lastView);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    let on = true; let rounds = 0;
    const load = () => fetch('/api/game/insights', { cache: 'no-store' }).then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: InsightsView) => { lastView = j; if (!on) return; setData(j); if (j.pending > 0 && ++rounds < 40) setTimeout(() => { if (on) load(); }, 2000); })
      .catch(() => { if (on) setFailed(true); });
    load();
    return () => { on = false; };
  }, [refreshKey]);
  if (failed && !data) return <p style={{ opacity: 0.75, fontSize: 14 }}>Could not load your insights. Try again in a moment.</p>;
  if (!data) return <p style={{ opacity: 0.6, fontSize: 14 }}>{avatarName} is reading your recent calls…</p>;
  if (!data.calls.length) {
    return (
      <div style={{ display: 'grid', gap: 6, padding: '4px 2px' }}>
        <div style={head}>What {avatarName} noticed</div>
        <p style={{ fontSize: 14, lineHeight: 1.5, opacity: 0.85, margin: 0 }}>After your first call with {avatarName}, this is where you will see how each one went: your mood, your energy, and what was on your mind. After a few calls, the patterns show up too.</p>
      </div>
    );
  }
  const p = data.patterns;
  const strip = data.calls.filter(c => c.reading?.source === 'model' && !c.reading.skip).slice(0, 14).reverse();
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={{ ...head, padding: '2px 2px 0' }}>What {avatarName} noticed</div>

      {strip.length >= 2 && (
        <div style={{ padding: '10px 12px', borderRadius: 14, background: 'var(--z3-energy-tint)', border: '1px solid var(--z3-energy-border)' }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Your energy, call by call</div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 36 }} role="img" aria-label={`Energy on your last ${strip.length} calls`}>
            {strip.map(c => <span key={c.id} title={`${fmt(c.date)}: ${ENERGY_WORD[c.reading!.energy]}`} style={{ flex: 1, maxWidth: 18, height: `${c.reading!.energy * 33}%`, borderRadius: 4, background: 'var(--z3-energy)', opacity: 0.45 + c.reading!.energy * 0.18 }} />)}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, opacity: 0.6, marginTop: 4 }}><span>{fmt(strip[0].date)}</span><span>{fmt(strip[strip.length - 1].date)}</span></div>
        </div>
      )}

      {p ? (
        (p.lifts.length + p.drains.length + p.wins.length + p.worries.length > 0 || p.blindSpot) ? (
          <div style={{ display: 'grid', gap: 10, padding: '10px 12px', borderRadius: 14, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
            <div style={{ fontSize: 13, fontWeight: 700 }}>Across your calls</div>
            {data.pending > 0 && <div style={{ fontSize: 12.5, opacity: 0.7, marginTop: -6 }}>Updating with your newest {data.pending === 1 ? 'call' : `${data.pending} calls`}…</div>}
            <PatternList title="Gives you energy" items={p.lifts} tone="good" />
            <PatternList title="Takes your energy" items={p.drains} tone="heavy" />
            <PatternList title="Keeps going well" items={p.wins} tone="good" />
            <PatternList title="Keeps coming up" items={p.worries} tone="heavy" />
            {p.blindSpot && (
              <div style={{ fontSize: 13, lineHeight: 1.45 }}>
                <div style={{ fontWeight: 700, marginBottom: 2 }}>Worth a look</div>
                {cap(p.blindSpot.topic)} has come up on {p.blindSpot.calls} calls as something weighing on you, and not yet as something going well. It might be worth a closer look, or a goal of its own.
              </div>
            )}
          </div>
        ) : <div style={{ fontSize: 13, opacity: 0.7 }}>{data.pending > 0 ? `Updating with your newest ${data.pending === 1 ? 'call' : `${data.pending} calls`}…` : 'No patterns yet. They show up when the same things come up on more than one call.'}</div>
      ) : (
        <div style={{ fontSize: 13, opacity: 0.7 }}>Patterns show up after {data.patternsIn} more call{data.patternsIn === 1 ? '' : 's'}: what gives you energy, what takes it, and what keeps coming up.</div>
      )}

      {data.calls.map(c => <CallCard key={c.id} c={c} open={open === c.id} onToggle={() => setOpen(open === c.id ? null : c.id)} />)}
      <div style={{ fontSize: 11.5, opacity: 0.5, lineHeight: 1.4, padding: '2px 2px 0' }}>Read from what you said and how long and how fast you talked. A friend&apos;s guess, not a measurement.</div>
    </div>
  );
}
