'use client';

/**
 * Zone3 onboarding screens (after avatar + call-time setup, before the town): one question per screen
 * guided by the player's avatar, a four-section progress bar, emoji pill answers (single tap advances,
 * multi-select with + / ✓ and Next), a short "generating your plan" moment, then the pinned starter plan.
 * Structure after Finch's onboarding; content and palette are Zone3's.
 */
import { place } from '@/lib/game/mode';
import { useEffect, useMemo, useState } from 'react';
import { ONBOARDING_SECTIONS, ALL_QUESTIONS, buildStarterPlan, cleanAnswers, type Answers, type Goal } from '@/lib/game/onboarding';

type Phase = 'questions' | 'generating' | 'plan';

const ACCENT = 'var(--edg-indigo, #6366f1)';

export default function Onboarding({ avatarId, avatarName, firstName, onDone }: { avatarId: string; avatarName: string; firstName: string; onDone: () => void }) {
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Answers>({});
  const [phase, setPhase] = useState<Phase>('questions');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const q = ALL_QUESTIONS[idx];
  const sectionIdx = ONBOARDING_SECTIONS.findIndex(s => s.questions.some(x => x.id === q.id));
  const section = ONBOARDING_SECTIONS[sectionIdx];
  const headUrl = `/game/avatars/h${avatarId.slice(1)}.webp`;
  const plan: Goal[] = useMemo(() => buildStarterPlan(cleanAnswers(answers)), [answers]);

  const next = () => { if (idx + 1 < ALL_QUESTIONS.length) setIdx(idx + 1); else setPhase('generating'); };
  const back = () => { if (idx > 0) setIdx(idx - 1); };
  const pickSingle = (id: string) => { setAnswers(a => ({ ...a, [q.id]: id })); window.setTimeout(next, 180); };
  const toggleMulti = (id: string) => setAnswers(a => {
    const cur = Array.isArray(a[q.id]) ? (a[q.id] as string[]) : [];
    let nextIds = cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id];
    if (id === 'none') nextIds = cur.includes('none') ? [] : ['none']; else nextIds = nextIds.filter(x => x !== 'none');
    return { ...a, [q.id]: nextIds };
  });
  const skip = () => { setAnswers(a => { const { [q.id]: _gone, ...rest } = a; void _gone; return rest; }); next(); };
  const selected = answers[q.id];
  const multiCount = Array.isArray(selected) ? selected.length : 0;

  // generating: a short beat, then the plan
  useEffect(() => { if (phase !== 'generating') return; const t = window.setTimeout(() => setPhase('plan'), 2600); return () => window.clearTimeout(t); }, [phase]);

  const finish = async () => {
    setBusy(true); setError(null);
    try {
      const res = await fetch('/api/game/onboarding', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answers }) });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) { setError(j.error ?? `Could not save (HTTP ${res.status})`); return; }
      onDone();
    } catch { setError('Could not save. Check your connection and try again.'); }
    finally { setBusy(false); }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#0a0a0f', color: 'var(--foreground)', overflowY: 'auto' }}>
      <style>{`.zo-opt { width: 100%; display: flex; align-items: center; gap: 14px; text-align: left; padding: 16px 18px; border-radius: 22px; border: 1.5px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.04); color: var(--foreground); font-size: 17px; font-weight: 600; cursor: pointer; transition: border-color 120ms, background 120ms, transform 80ms; }
        .zo-opt:hover { border-color: rgba(255,255,255,0.3); } .zo-opt:active { transform: scale(0.99); }
        .zo-opt.on { border-color: ${ACCENT}; background: var(--edg-accent-15, rgba(99,102,241,0.14)); }
        .zo-opt .em { font-size: 26px; width: 34px; text-align: center; flex: none; }
        .zo-opt .plus { margin-left: auto; width: 32px; height: 32px; border-radius: 16px; display: grid; place-items: center; background: rgba(255,255,255,0.08); font-size: 18px; flex: none; }
        .zo-opt.on .plus { background: ${ACCENT}; color: #fff; }
        .zo-list { display: flex; flex-direction: column; gap: 10px; }
        .zo-wrap { max-width: 520px; margin: 0 auto; padding: 16px 16px 120px; min-height: 100%; }
        .zo-cta { position: fixed; left: 0; right: 0; bottom: 0; padding: 12px 16px 20px; background: linear-gradient(180deg, rgba(10,10,15,0), #0a0a0f 40%); }
        .zo-cta > div { max-width: 520px; margin: 0 auto; }
        .zo-btn { width: 100%; padding: 16px; border-radius: 18px; font-size: 18px; font-weight: 700; }
        @keyframes zo-spin { to { transform: rotate(360deg); } } @keyframes zo-bob { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-6px); } }`}</style>

      {phase === 'questions' && (
        <div className="zo-wrap">
          {/* back + progress */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button type="button" aria-label="Back" onClick={back} disabled={idx === 0} className="glass-card" style={{ width: 44, height: 44, borderRadius: 22, display: 'grid', placeItems: 'center', fontSize: 20, opacity: idx === 0 ? 0.35 : 1, cursor: 'pointer', color: 'var(--foreground)' }}>‹</button>
            <Progress sectionIdx={sectionIdx} questionIdx={section.questions.findIndex(x => x.id === q.id)} total={section.questions.length} />
          </div>
          <div style={{ textAlign: 'center', marginTop: 14, fontSize: 13, letterSpacing: 2, textTransform: 'uppercase', color: 'var(--muted)', fontWeight: 700 }}>{section.label}</div>

          {/* the guide */}
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 22, position: 'relative' }}>
            <div style={{ position: 'relative', animation: 'zo-bob 3s ease-in-out infinite' }}>
              <img src={headUrl} alt={avatarName} width={120} height={120} style={{ width: 120, height: 120, borderRadius: 60, objectFit: 'cover', border: '3px solid rgba(255,255,255,0.1)' }} />
              <div style={{ position: 'absolute', top: -14, right: -18, fontSize: 32, fontWeight: 800 }}>?</div>
            </div>
          </div>

          <h1 style={{ textAlign: 'center', fontSize: 24, lineHeight: 1.25, margin: '26px 0 6px' }}>{q.title}</h1>
          {q.subtitle && <p style={{ textAlign: 'center', color: 'var(--muted)', margin: '0 0 8px', fontSize: 15 }}>{q.subtitle}</p>}

          <div className="zo-list" style={{ marginTop: 22 }}>
            {q.options.map(o => {
              const on = q.kind === 'single' ? selected === o.id : Array.isArray(selected) && selected.includes(o.id);
              return (
                <button key={o.id} type="button" className={`zo-opt${on ? ' on' : ''}`} onClick={() => (q.kind === 'single' ? pickSingle(o.id) : toggleMulti(o.id))}
                  style={!o.emoji && q.kind === 'single' ? { justifyContent: 'center' } : undefined}>
                  {o.emoji && <span className="em">{o.emoji}</span>}
                  <span style={{ display: 'flex', flexDirection: 'column', alignItems: !o.emoji && q.kind === 'single' ? 'center' : 'flex-start', flex: q.kind === 'multi' ? 1 : undefined }}>
                    <span>{o.label}</span>
                    {o.sub && <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--muted)' }}>{o.sub}</span>}
                  </span>
                  {q.kind === 'multi' && <span className="plus">{on ? '✓' : '+'}</span>}
                </button>
              );
            })}
          </div>
          {q.skip && <button type="button" onClick={skip} style={{ display: 'block', margin: '22px auto 0', background: 'none', border: 'none', color: 'var(--muted)', fontSize: 17, fontWeight: 600, cursor: 'pointer' }}>{q.skip}</button>}
          {q.kind === 'multi' && (
            <div className="zo-cta"><div><button type="button" className="btn-primary zo-btn" disabled={multiCount === 0} onClick={next}>Next</button></div></div>
          )}
        </div>
      )}

      {phase === 'generating' && (
        <div className="zo-wrap" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', paddingBottom: 16 }}>
          <h1 style={{ textAlign: 'center', fontSize: 24, lineHeight: 1.3, margin: '0 0 36px' }}>Generating your starter plan with {avatarName}…</h1>
          <div style={{ position: 'relative', width: 240, height: 240 }}>
            <svg viewBox="0 0 120 120" width={240} height={240} style={{ position: 'absolute', inset: 0, animation: 'zo-spin 1.6s linear infinite' }}>
              <circle cx="60" cy="60" r="54" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="7" />
              <circle cx="60" cy="60" r="54" fill="none" stroke={ACCENT} strokeWidth="7" strokeLinecap="round" strokeDasharray="250 90" />
            </svg>
            <img src={headUrl} alt="" width={132} height={132} style={{ position: 'absolute', left: 54, top: 54, width: 132, height: 132, borderRadius: 66, objectFit: 'cover', animation: 'zo-bob 2s ease-in-out infinite' }} />
          </div>
          <div className="glass-card" style={{ marginTop: 44, padding: 16, width: '100%', textAlign: 'center' }}>
            <div style={{ fontWeight: 700, fontSize: 17 }}>How Zone3 works</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, marginTop: 12, fontSize: 13, color: 'var(--edg-fg-soft)' }}>
              <div><div style={{ fontSize: 24 }}>📞</div>{avatarName} calls you once a day with one question</div>
              <div><div style={{ fontSize: 24 }}>{place('🏘️', '🛋️')}</div>{place('Your answer builds something new in your town', `Your answer can bring ${avatarName} something new`)}</div>
              <div><div style={{ fontSize: 24 }}>🧠</div>{place(`${avatarName} remembers, so the town becomes yours`, `${avatarName} remembers your recent calls and talks about them`)}</div>
            </div>
          </div>
        </div>
      )}

      {phase === 'plan' && (
        <div className="zo-wrap">
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: 8 }}>
            <div className="glass-card" style={{ padding: '12px 18px', fontSize: 18, fontWeight: 700, borderRadius: 18, marginBottom: 10 }}>You got this, {firstName}!</div>
            <img src={headUrl} alt={avatarName} width={120} height={120} style={{ width: 120, height: 120, borderRadius: 60, objectFit: 'cover', border: '3px solid rgba(255,255,255,0.1)', animation: 'zo-bob 3s ease-in-out infinite' }} />
          </div>
          <div style={{ position: 'relative', marginTop: 34 }}>
            <div style={{ position: 'absolute', top: -14, left: 0, right: 0, display: 'flex', justifyContent: 'space-around', padding: '0 28px' }}>
              {[0, 1, 2, 3, 4].map(i => <div key={i} style={{ width: 14, height: 28, borderRadius: 7, background: '#d9b24a' }} />)}
            </div>
            <div className="glass-card" style={{ padding: '36px 18px 18px', borderRadius: 22, background: 'rgba(255,244,214,0.06)' }}>
              <h2 style={{ textAlign: 'center', margin: 0, fontSize: 22 }}>{firstName}&apos;s starter plan</h2>
              <p style={{ textAlign: 'center', color: 'var(--muted)', margin: '4px 0 14px', fontSize: 15 }}>Try these easy goals with {avatarName}!</p>
              {plan.map((g, i) => (
                <div key={g.id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 4px', borderTop: i ? '1px solid rgba(255,255,255,0.08)' : 'none', fontSize: 17, fontWeight: 600 }}>
                  <span style={{ fontSize: 26, width: 34, textAlign: 'center' }}>{g.emoji}</span><span>{g.text.replace('{avatar}', avatarName)}</span>
                </div>
              ))}
            </div>
          </div>
          {error && <p style={{ color: 'var(--warning)', textAlign: 'center', marginTop: 12 }}>{error}</p>}
          <div className="zo-cta"><div><button type="button" className="btn-primary zo-btn" disabled={busy} onClick={() => void finish()}>{busy ? 'Saving…' : "Let's do it!"}</button></div></div>
        </div>
      )}
    </div>
  );
}

/** Four nodes (one per section); the bar fills by questions answered within the current section. */
function Progress({ sectionIdx, questionIdx, total }: { sectionIdx: number; questionIdx: number; total: number }) {
  const n = ONBOARDING_SECTIONS.length;
  return (
    <div style={{ flex: 1, position: 'relative', height: 44, display: 'flex', alignItems: 'center' }}>
      <div style={{ position: 'absolute', left: 0, right: 0, height: 10, borderRadius: 5, background: 'rgba(255,255,255,0.1)' }} />
      {ONBOARDING_SECTIONS.map((s, i) => {
        const done = i < sectionIdx, cur = i === sectionIdx;
        const fill = done ? 1 : cur ? questionIdx / total : 0;
        const left = (i / n) * 100, width = 100 / n;
        return (
          <div key={s.id} style={{ position: 'absolute', left: `${left}%`, width: `${width}%`, height: 10 }}>
            <div style={{ position: 'absolute', left: 0, top: 0, height: 10, width: `${fill * 100}%`, borderRadius: 5, background: ACCENT, transition: 'width 300ms' }} />
            <div style={{ position: 'absolute', right: -14, top: -9, width: 28, height: 28, borderRadius: 14, display: 'grid', placeItems: 'center', fontSize: 15, fontWeight: 800, color: '#fff', background: done ? ACCENT : 'rgba(255,255,255,0.14)', border: '2px solid #0a0a0f' }}>{done ? '✓' : ''}</div>
          </div>
        );
      })}
    </div>
  );
}
