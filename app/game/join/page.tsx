'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';

// Zone 3 sign-up and sign-in, on one page. Friends-only beta (2026-12-02): a name, an email and a password make an
// account straight away, no email verification, and the player lands in the town, which asks for the companion,
// the call time and the phone number itself. Uses the v1 auth APIs as they are (/api/auth/signup, /api/auth/login).
export default function JoinPage() {
  return <Suspense><JoinInner /></Suspense>;
}

function JoinInner() {
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<'signup' | 'signin'>(params.get('mode') === 'signin' ? 'signin' : 'signup');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Only a plain same-origin path may be the landing spot (no //host or \\host tricks).
  const next = params.get('next') || '';
  const dest = /^\/(?![/\\])/.test(next) ? next : '/game';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    const url = mode === 'signup' ? '/api/auth/signup' : '/api/auth/login';
    const body = mode === 'signup' ? form : { email: form.email, password: form.password };
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = (data as { error?: string }).error || 'Something went wrong';
        setError(res.status === 409 ? 'There is already an account with that email. Sign in instead.' : msg);
        setBusy(false); return;
      }
      router.push(dest);
    } catch { setError('Something went wrong. Try again in a moment.'); setBusy(false); }
  }

  const field: React.CSSProperties = { width: '100%', height: 50, borderRadius: 14, border: '1px solid rgba(243,237,225,.14)', background: 'rgba(255,255,255,.06)', color: '#f3ede1', padding: '0 16px', fontSize: 16, outline: 'none' };
  const label: React.CSSProperties = { display: 'block', fontSize: 13, color: 'rgba(243,237,225,.72)', marginBottom: 6 };

  return (
    <main style={{ minHeight: '100vh', background: '#0b1220', color: '#f3ede1', display: 'grid', placeItems: 'center', padding: '32px 16px', fontFamily: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' }}>
      <div style={{ width: '100%', maxWidth: 420 }}>
        <div style={{ textAlign: 'center', marginBottom: 22 }}>
          <Link href="/zone3" aria-label="Zone 3 home" style={{ color: 'inherit', textDecoration: 'none', fontWeight: 900, fontSize: 24, letterSpacing: '.04em' }}>ZONE <span style={{ color: '#f2a52b' }}>3</span></Link>
          <p style={{ margin: '8px 0 0', color: 'rgba(243,237,225,.72)', fontSize: 15 }}>{mode === 'signup' ? 'Create your account to start your town.' : 'Welcome back.'}</p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', background: 'rgba(255,255,255,.06)', borderRadius: 999, padding: 4, marginBottom: 18 }}>
          {(['signup', 'signin'] as const).map(m => (
            <button key={m} type="button" onClick={() => { setMode(m); setError(''); }}
              style={{ height: 38, borderRadius: 999, border: 0, cursor: 'pointer', fontWeight: 700, fontSize: 14, background: mode === m ? '#f2a52b' : 'transparent', color: mode === m ? '#0b1220' : 'rgba(243,237,225,.8)' }}>
              {m === 'signup' ? 'Create account' : 'Sign in'}
            </button>
          ))}
        </div>

        <form onSubmit={submit} style={{ display: 'grid', gap: 14, background: '#121b2e', border: '1px solid rgba(243,237,225,.12)', borderRadius: 22, padding: 22 }}>
          {mode === 'signup' && (
            <div>
              <label htmlFor="join-name" style={label}>Your first name</label>
              <input id="join-name" style={field} type="text" autoComplete="given-name" placeholder="First name" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required maxLength={100} />
            </div>
          )}
          <div>
            <label htmlFor="join-email" style={label}>Email</label>
            <input id="join-email" style={field} type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} required maxLength={254} />
          </div>
          <div>
            <label htmlFor="join-password" style={label}>Password</label>
            <input id="join-password" style={field} type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'} value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))} required minLength={8} maxLength={128} />
          </div>
          {error && <p role="alert" style={{ margin: 0, fontSize: 14, color: '#ff9f8a' }}>{error}</p>}
          <button type="submit" disabled={busy} style={{ height: 50, borderRadius: 999, border: 0, background: '#f2a52b', color: '#0b1220', fontWeight: 800, fontSize: 16, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 }}>
            {busy ? (mode === 'signup' ? 'Creating your account…' : 'Signing in…') : (mode === 'signup' ? 'Create account' : 'Sign in')}
          </button>
          {mode === 'signup' && <p style={{ margin: 0, fontSize: 13, color: 'rgba(243,237,225,.6)', lineHeight: 1.5 }}>Next you pick a companion, a time for the daily call and the number to call. By creating an account you agree to the <Link href="/terms" style={{ color: '#f2a52b' }}>terms</Link> and <Link href="/privacy" style={{ color: '#f2a52b' }}>privacy policy</Link>.</p>}
        </form>
      </div>
    </main>
  );
}
