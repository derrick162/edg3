import type { Metadata } from 'next';
import Link from 'next/link';
import { existsSync } from 'node:fs';
import path from 'node:path';

// Zone 3 landing page. Served at the root of zone3.ai (proxy.ts rewrites "/" there to /zone3) and at /zone3 anywhere else.
// No waitlist (Derrick, 2026-12-02): anyone with the link creates an account at /game/join and goes straight to setup.
// Copy is Derrick's (2026-12-02). Everything it promises is something the beta does today: one call a day, a town that
// changes after it, keepsakes you find, the companions. Nothing about wearable items (paused) or a workshop timer (not built).
export const metadata: Metadata = {
  title: 'Zone 3',
  description: 'An interactive story world where your companion calls you once a day. Talk for a few minutes, then come back to see how your conversation changed your town.',
  openGraph: { title: 'Zone 3', description: 'A story shaped by the life you live.', images: ['/zone3/hero-split.jpg'] },
};
export const dynamic = 'force-dynamic';

/** The art Derrick made for the page. Each slot renders a quiet placeholder until its file is in public/zone3. */
const ART = {
  logo:     { file: 'logo.png',           alt: 'Zone 3' },
  hero:     { file: 'hero-split.jpg',     alt: 'A woman on a phone call by the waterfront, and Orbit in a lavender garden holding a golden leaf' },
  call:     { file: 'orbit-call.jpg',     alt: 'Orbit in a coastal living room, a phone on the table ringing with her name' },
  leaf:     { file: 'memory-leaf.jpg',    alt: 'Reaching for a glowing memory leaf' },
  workshop: { file: 'workshop-split.jpg', alt: 'A man working at his desk by the sea, and Vinyl lighting a lantern in the workshop' },
  cast:     { file: 'cast.jpg',           alt: 'Twenty Zone 3 companions on coastal stairs at dusk' },
} as const;
type ArtKey = keyof typeof ART;

function artSrc(key: ArtKey): string | null {
  const { file } = ART[key];
  return existsSync(path.join(process.cwd(), 'public', 'zone3', file)) ? `/zone3/${file}` : null;
}

function Art({ k, src, style }: { k: ArtKey; src: string | null; style?: React.CSSProperties }) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={ART[k].alt} style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover', ...style }} loading={k === 'hero' || k === 'logo' ? 'eager' : 'lazy'} />;
  }
  return (
    <div aria-label={ART[k].alt} role="img" style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', background: 'linear-gradient(135deg, #141c2e 0%, #1f2a44 55%, #3b2f5e 100%)', color: 'rgba(243,237,225,0.45)', fontSize: 13, letterSpacing: 0.3, padding: 16, textAlign: 'center', ...style }}>
      {ART[k].alt}
    </div>
  );
}

function Cta() {
  return (
    <div className="z3-cta">
      <Link href="/game/join" className="z3-btn">Create your account</Link>
      <Link href="/game/join?mode=signin" className="z3-btn-quiet">Sign in</Link>
      <p className="z3-form-note">Free. Takes a minute. Your companion calls the number you give.</p>
    </div>
  );
}

export default function Zone3Landing() {
  const src = Object.fromEntries((Object.keys(ART) as ArtKey[]).map(k => [k, artSrc(k)])) as Record<ArtKey, string | null>;
  return (
    <main className="z3">
      <style>{CSS}</style>

      <header className="z3-top">
        <Link href="/zone3" className="z3-logo" aria-label="Zone 3 home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {src.logo ? <img src={src.logo} alt="Zone 3" style={{ height: 34, width: 'auto', display: 'block' }} /> : <span className="z3-wordmark">ZONE <b>3</b></span>}
        </Link>
        <nav className="z3-nav">
          <a href="#how">How it works</a>
          <a href="#companions">Companions</a>
          <Link href="/game/join?mode=signin" className="z3-signin">Already invited? Sign in</Link>
        </nav>
      </header>

      {/* 1. Hero */}
      <section className="z3-hero">
        <div className="z3-hero-copy">
          <p className="z3-eyebrow">A beta you can play in your browser</p>
          <h1>A story shaped by the life you live.</h1>
          <p className="z3-lede">Zone 3 is an interactive story world where your companion calls you once a day. Talk for a few minutes, then come back to see how your conversation changed your town.</p>
          <Cta />
        </div>
        <div className="z3-hero-art"><Art k="hero" src={src.hero} /></div>
      </section>

      {/* 2. How it works */}
      <section id="how" className="z3-section">
        <p className="z3-kicker">How it works</p>
        <h2>One call, one new chapter.</h2>
        <div className="z3-steps">
          <article className="z3-step z3-step-wide">
            <div className="z3-step-art"><Art k="call" src={src.call} /></div>
            <div className="z3-step-text">
              <div className="z3-step-block">
                <span className="z3-num">1</span>
                <h3>Pick up</h3>
                <p>Your companion calls and asks one question. Maybe it&rsquo;s about someone you miss, something you&rsquo;re looking forward to, or a small thing that made today better.</p>
              </div>
              <div className="z3-step-block">
                <span className="z3-num">2</span>
                <h3>Talk it through</h3>
                <p>Take a few minutes and answer in your own words.</p>
              </div>
            </div>
          </article>
          <article className="z3-step">
            <div className="z3-step-art"><Art k="leaf" src={src.leaf} /></div>
            <div className="z3-step-text">
              <div className="z3-step-block">
                <span className="z3-num">3</span>
                <h3>See what changed</h3>
                <p>When you return, you might find a new keepsake, or a familiar corner of town that feels different.</p>
              </div>
            </div>
          </article>
        </div>
        <aside className="z3-example">
          <p className="z3-example-label">For example</p>
          <p className="z3-example-text">You tell your companion about a song that reminds you of your dad. Later, you find a record player in town.</p>
        </aside>
      </section>

      {/* 3. Real-life value */}
      <section className="z3-section z3-split">
        <div className="z3-split-art"><Art k="workshop" src={src.workshop} /></div>
        <div className="z3-split-copy">
          <p className="z3-kicker">Make time for what matters to you</p>
          <h2>A little momentum for the rest of your day.</h2>
          <p>Some days, talking it through is enough. Other days, you want to take a small step, like making time to work on something you&rsquo;ve been putting off.</p>
        </div>
      </section>

      {/* 4. Companions */}
      <section id="companions" className="z3-section">
        <p className="z3-kicker">Who&rsquo;s on the other end of the call?</p>
        <h2>Meet the companions.</h2>
        <p className="z3-lede" style={{ maxWidth: 640 }}>There&rsquo;s Orbit in her iridescent flight suit. Vinyl in his embroidered teal bomber. Who would you want to hear from tomorrow?</p>
        <div className="z3-cast"><Art k="cast" src={src.cast} /></div>
        <div className="z3-duo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <figure><img src="/game/avatars/a04.webp" alt="Orbit" /><figcaption><b>Orbit</b><span>Iridescent flight suit, lavender curls.</span></figcaption></figure>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <figure><img src="/game/avatars/a01.webp" alt="Vinyl" /><figcaption><b>Vinyl</b><span>Embroidered teal bomber, a record in his pocket.</span></figcaption></figure>
        </div>
      </section>

      {/* 5. Close */}
      <section className="z3-section z3-close">
        <p className="z3-kicker">See what your first call sets in motion</p>
        <h2>Your town starts with a conversation.</h2>
        <p className="z3-lede">Create your account, pick who calls you, and answer the phone tomorrow.</p>
        <Cta />
      </section>

      <footer className="z3-foot">
        <span>&copy; {new Date().getFullYear()} Zone 3</span>
        <nav><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/game/join?mode=signin">Sign in</Link></nav>
      </footer>
    </main>
  );
}

const CSS = `
.z3{--ink:#0b1220;--ink2:#121b2e;--cream:#f3ede1;--cream2:rgba(243,237,225,.72);--amber:#f2a52b;--amber2:#ffbd4f;--line:rgba(243,237,225,.12);
  background:var(--ink);color:var(--cream);min-height:100vh;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;-webkit-font-smoothing:antialiased;overflow-x:hidden}
.z3 *{box-sizing:border-box}
.z3 a{color:inherit;text-decoration:none}
.z3 h1,.z3 h2,.z3 h3{margin:0;letter-spacing:-.02em;line-height:1.08}
.z3 h1{font-size:clamp(34px,5.2vw,64px);font-weight:800}
.z3 h2{font-size:clamp(28px,3.6vw,44px);font-weight:800;margin-bottom:14px}
.z3 h3{font-size:22px;font-weight:700;margin:8px 0 6px}
.z3 p{margin:0 0 14px;line-height:1.55;color:var(--cream2);font-size:17px}
.z3-top{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:18px clamp(16px,4vw,48px);border-bottom:1px solid var(--line);position:sticky;top:0;background:rgba(11,18,32,.85);backdrop-filter:blur(10px);z-index:5}
.z3-wordmark{font-weight:900;font-size:22px;letter-spacing:.04em}.z3-wordmark b{color:var(--amber)}
.z3-nav{display:flex;gap:22px;align-items:center;font-size:15px;color:var(--cream2)}
.z3-nav a:hover{color:var(--cream)}
.z3-signin{border:1px solid var(--line);padding:8px 14px;border-radius:999px;color:var(--cream)!important}
.z3-hero{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:clamp(20px,4vw,56px);align-items:center;padding:clamp(28px,6vw,80px) clamp(16px,4vw,48px) clamp(28px,5vw,64px);max-width:1280px;margin:0 auto}
.z3-eyebrow{color:var(--amber);font-weight:600;font-size:14px;letter-spacing:.08em;text-transform:uppercase;margin-bottom:14px}
.z3-lede{font-size:19px;max-width:560px}
.z3-hero-art{border-radius:22px;overflow:hidden;aspect-ratio:16/9;box-shadow:0 30px 80px rgba(0,0,0,.45);border:1px solid var(--line)}
.z3-section{max-width:1280px;margin:0 auto;padding:clamp(36px,6vw,88px) clamp(16px,4vw,48px)}
.z3-kicker{color:var(--amber);font-weight:600;font-size:14px;letter-spacing:.08em;text-transform:uppercase;margin-bottom:10px}
.z3-steps{display:grid;grid-template-columns:7fr 5fr;gap:20px;margin-top:28px}
.z3-step{background:var(--ink2);border:1px solid var(--line);border-radius:22px;overflow:hidden;display:flex;flex-direction:column}
.z3-step-art{aspect-ratio:16/9;width:100%}
.z3-step-text{padding:22px 24px 10px;display:grid;gap:10px}
.z3-step-wide .z3-step-text{grid-template-columns:1fr 1fr;gap:24px}
.z3-num{display:inline-grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--amber);color:var(--ink);font-weight:800;font-size:14px}
.z3-step p{font-size:16px}
.z3-example{margin-top:22px;border-left:3px solid var(--amber);padding:14px 20px;background:rgba(242,165,43,.07);border-radius:0 16px 16px 0;max-width:760px}
.z3-example-label{color:var(--amber);font-size:13px;letter-spacing:.08em;text-transform:uppercase;font-weight:600;margin-bottom:6px}
.z3-example-text{font-size:20px;color:var(--cream);margin:0;line-height:1.4}
.z3-split{display:grid;grid-template-columns:7fr 5fr;gap:clamp(20px,4vw,56px);align-items:center}
.z3-split-art{border-radius:22px;overflow:hidden;aspect-ratio:2/1;border:1px solid var(--line)}
.z3-cast{margin-top:26px;border-radius:22px;overflow:hidden;aspect-ratio:16/9;border:1px solid var(--line)}
.z3-duo{display:none;grid-template-columns:1fr 1fr;gap:14px;margin-top:14px}
.z3-duo figure{margin:0;background:var(--ink2);border:1px solid var(--line);border-radius:18px;overflow:hidden}
.z3-duo img{display:block;width:100%;aspect-ratio:1/1;object-fit:cover;object-position:top}
.z3-duo figcaption{padding:10px 12px;display:grid;gap:2px;font-size:14px;color:var(--cream2)}.z3-duo b{color:var(--cream)}
.z3-close{text-align:center;display:grid;justify-items:center}
.z3-close .z3-lede{max-width:520px}
.z3-cta{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:8px;max-width:520px;width:100%}
.z3-btn{display:inline-grid;place-items:center;height:50px;border-radius:999px;background:var(--amber);color:var(--ink)!important;font-weight:800;font-size:16px;padding:0 24px;white-space:nowrap}
.z3-btn:hover{background:var(--amber2)}
.z3-btn-quiet{display:inline-grid;place-items:center;height:50px;border-radius:999px;border:1px solid var(--line);color:var(--cream);font-weight:600;font-size:16px;padding:0 20px}
.z3-btn-quiet:hover{border-color:var(--cream2)}
.z3-form-note{font-size:14px;color:var(--cream2);margin:10px 0 0;width:100%}
.z3-close .z3-cta{justify-content:center}
.z3-foot{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:28px clamp(16px,4vw,48px);border-top:1px solid var(--line);color:var(--cream2);font-size:14px;max-width:1280px;margin:0 auto}
.z3-foot nav{display:flex;gap:18px}
@media (max-width:860px){
  .z3-nav a:not(.z3-signin){display:none}
  .z3-hero{grid-template-columns:1fr;padding-top:24px}
  .z3-hero-art{order:-1}
  .z3-steps,.z3-split{grid-template-columns:1fr}
  .z3-step-wide .z3-step-text{grid-template-columns:1fr}
  .z3-duo{display:grid}
  .z3 h3{font-size:20px}
}
`;
