import type { Metadata } from 'next';
import Link from 'next/link';
import { existsSync } from 'node:fs';
import path from 'node:path';
import LazyVideo from './LazyVideo';

// Zone 3 landing page. Served at the root of zone3.ai (proxy.ts rewrites "/" there to /zone3) and at /zone3 anywhere else.
//
// 2026-12-03: redesigned to match the TikUpp site (tikupp.com): near-black page, white type, copper accent, mono
// eyebrows, a floating white pill nav, a full-bleed looping video hero with the headline over it, gradient showcase
// cards with video inside them, giant condensed headings, and a giant wordmark footer. Copy is for the new product
// (the room by the sea): Orbit, the guide, calls once a day with one question; today's goals and reflections; energy;
// "Look outside the window". Nothing paid, no waitlist, no companion of your own yet (not built, so not promised).
//
// Videos: each slot plays the clip at a fixed path under public/zone3/video once Derrick drops it there. Until then the
// poster still (same folder) stands in, and under that a gradient in the page's palette. See VIDEOS below.
export const metadata: Metadata = {
  title: 'Zone 3',
  description: 'A quiet room by the sea, on your phone. Orbit, your guide, calls you once a day with one question. Goals, reflections and energy, in one calm place.',
  openGraph: { title: 'Zone 3', description: 'One call a day. A quiet room by the sea.', images: ['/zone3/video/hero-poster.jpg'] },
};
export const dynamic = 'force-dynamic';

// Type: tikupp.com uses Space Grotesk / IBM Plex Mono / Anton from Google Fonts. This app's CSP allows only same-origin
// fonts and next/font/google does not resolve under this checkout's Turbopack root, so the page uses the nearest fonts
// the visitor's device already has (grotesque body, mono eyebrows, a condensed heavy face for the giant headings).
// To match TikUpp exactly, drop the three families as .woff2 files under public/zone3/fonts and add @font-face rules here.

/**
 * The video slots. `file` is the clip Derrick drops in; `poster` is the still shown until it loads (and instead of it
 * while the clip is missing). Both live in public/zone3/video. The posters today are crops of the Orbit room picture.
 */
const VIDEOS = {
  hero:   { file: 'hero.mp4',   poster: 'hero-poster.jpg',   alt: 'Orbit, in a leather chair by a wall of glass, the sea at sunset behind her and a phone on the table' },
  room:   { file: 'room.mp4',   poster: 'room-poster.jpg',   alt: 'The room in Zone 3: Orbit in her chair with today\u2019s goals below her' },
  window: { file: 'window.mp4', poster: 'window-poster.jpg', alt: 'The view from the window: a calm sea at sunset' },
  call:   { file: 'call.mp4',   poster: 'call-poster.jpg',   alt: 'A phone on the side table lighting up with Orbit\u2019s name' },
  rebuild: { file: 'rebuild.mp4', poster: 'rebuild-poster.jpg', alt: 'A single glowing sprout coming up through grey ash on the shore at dusk' },
} as const;
type VideoKey = keyof typeof VIDEOS;

function publicFile(rel: string): string | null {
  return existsSync(path.join(process.cwd(), 'public', 'zone3', ...rel.split('/'))) ? `/zone3/${rel}` : null;
}

function Clip({ k, eager, className }: { k: VideoKey; eager?: boolean; className: string }) {
  const v = VIDEOS[k];
  return <LazyVideo src={publicFile(`video/${v.file}`)} poster={publicFile(`video/${v.poster}`)} className={className} eager={eager} alt={v.alt} />;
}

function Logo({ dark }: { dark?: boolean }) {
  const src = publicFile('logo.png');
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="Zone 3" className={dark ? 'z3-logo-img z3-logo-dark' : 'z3-logo-img'} />;
  }
  return <span className="z3-wordmark-sm">Zone <b>3</b></span>;
}

export default function Zone3Landing() {
  const year = new Date().getFullYear();
  return (
    <main className="z3">
      <style>{CSS}</style>

      {/* Floating white pill nav, as on tikupp.com */}
      <div className="z3-navwrap">
        <nav className="z3-navbar" aria-label="Main">
          <Link href="/zone3" className="z3-logo" aria-label="Zone 3 home"><Logo dark /></Link>
          <div className="z3-navlinks">
            <a className="z3-hide-m" href="#how">How it works</a>
            <a className="z3-hide-m" href="#room">The room</a>
            <a className="z3-hide-m" href="#window">The window</a>
            <a className="z3-hide-m" href="#rebuild">Starting again</a>
            <Link href="/game/join?mode=signin" className="z3-pill z3-pill-ink">Sign in</Link>
          </div>
        </nav>
      </div>

      {/* 1. Hero: full-bleed looping clip under the headline */}
      <header className="z3-hero" id="top">
        <Clip k="hero" eager className="z3-hero-vid" />
        <div className="z3-inner z3-hero-inner">
          <span className="z3-kicker">A room you keep on your phone</span>
          <h1>One call a day.<br />A quiet room by the sea.</h1>
          <p className="z3-sub">Orbit is your guide. She calls you once a day with one question, and you answer in your own words. The rest of the room is yours: today&rsquo;s goals, a reflection when you want one, and a window you can look out of any time.</p>
          <div className="z3-ctas">
            <Link href="/game/join" className="z3-pill z3-pill-white">Create your account</Link>
            <a href="#how" className="z3-pill z3-pill-ghost">See how it works</a>
          </div>
          <div className="z3-chips" aria-hidden="true">
            <span className="z3-chip">Today&rsquo;s goals</span>
            <span className="z3-chip">Reflections</span>
            <span className="z3-chip">Energy <b>&#9889;</b></span>
            <span className="z3-chip">Look outside</span>
          </div>
          <div className="z3-status">
            <div className="z3-status-icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#14151C" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M6.5 3.5h3l1.6 4-2 1.3a11 11 0 0 0 6.1 6.1l1.3-2 4 1.6v3a2 2 0 0 1-2.1 2A16.5 16.5 0 0 1 4.5 5.6a2 2 0 0 1 2-2.1Z"/></svg>
            </div>
            <p className="z3-status-txt"><span className="z3-status-k">Right now, in the room</span><b>Orbit is in her chair &middot; the phone is on the table &middot; the sun is going down over the sea.</b> It&rsquo;s free, and it&rsquo;s waiting for you.</p>
          </div>
        </div>
      </header>

      {/* Ticker strip */}
      <div className="z3-ticker" aria-hidden="true">
        <div className="z3-ticker-track">
          {[0, 1].map(i => (
            <span key={i} className="z3-ticker-run">
              <span>One question a day</span><span>Today&rsquo;s goals</span><span>Reflections</span><span>Energy &#9889;</span><span>Look outside the window</span><span>Orbit, your guide</span><span>Free</span>
            </span>
          ))}
        </div>
      </div>

      {/* 2. How a day goes */}
      <section className="z3-band" id="how">
        <div className="z3-inner">
          <h2 className="z3-giant z3-center">A day in <span className="z3-accent">Zone 3</span></h2>
          <div className="z3-ways">
            <article className="z3-way">
              <span className="z3-k">01 / Pick up</span>
              <h3>Orbit calls</h3>
              <p>Once a day, at the time you pick, your phone rings. It&rsquo;s Orbit, with one question. Maybe it&rsquo;s about someone you miss, something you&rsquo;re looking forward to, or a small thing that made today better.</p>
            </article>
            <article className="z3-way">
              <span className="z3-k">02 / Talk</span>
              <h3>Answer in your own words</h3>
              <p>Talk for as long as you like. There&rsquo;s no script and no right answer. Say it the way you&rsquo;d say it to a friend. When you&rsquo;re done, you&rsquo;re done.</p>
            </article>
            <article className="z3-way">
              <span className="z3-k">03 / Come back</span>
              <h3>The room is yours</h3>
              <p>Open Zone 3 and Orbit is back in her chair. Tick off today&rsquo;s goals, pick a reflection to talk through with her, and watch your energy go up.</p>
            </article>
          </div>
          <aside className="z3-example">
            <span className="z3-eyebrow">For example</span>
            <p>Orbit asks what made today a little better. You tell her about a song that reminds you of your dad. That&rsquo;s the whole call.</p>
          </aside>
        </div>
      </section>

      {/* 3. The room: gradient showcase card with the room clip inside it */}
      <section className="z3-band" id="room">
        <div className="z3-inner">
          <div className="z3-showcase" role="img" aria-label={VIDEOS.room.alt}>
            <Clip k="room" className="z3-show-vid" />
            <div className="z3-mock" aria-hidden="true">
              <div className="z3-mock-head"><span className="z3-mock-k">Today</span><span className="z3-mock-energy">&#9889; 12</span></div>
              <div className="z3-mock-row done"><i /><span>Walk by the water</span></div>
              <div className="z3-mock-row done"><i /><span>Ten minutes of reading</span></div>
              <div className="z3-mock-row"><i /><span>Call Mum</span></div>
              <div className="z3-mock-row"><i /><span>Water the plants</span></div>
              <div className="z3-mock-foot">2 of 4 done &middot; each one adds energy</div>
            </div>
          </div>
          <div className="z3-show-after">
            <span className="z3-eyebrow">The room</span>
            <h2>Goals, reflections and energy, in one quiet place.</h2>
            <p className="z3-lead">Orbit sits in a leather chair by a wall of glass, with the sea behind her. Below her is today&rsquo;s list. Every goal you tick and every reflection you talk through adds to your energy. Nothing to buy and nothing to unlock with money.</p>
            <div className="z3-pillrow"><Link href="/game/join" className="z3-pill z3-pill-accent">Create your account</Link></div>
          </div>
          <div className="z3-steps">
            <div className="z3-step"><span className="z3-k">Goals</span><h3>A short list for today</h3><p>Built from what you tell Orbit when you join, and yours to change. Tick them off as you go.</p></div>
            <div className="z3-step"><span className="z3-k">Reflections</span><h3>Short calls on one theme</h3><p>Pick one and Orbit calls you to talk it through. Gratitude, people, work, rest. Your choice, your pace.</p></div>
            <div className="z3-step"><span className="z3-k">Energy</span><h3>Goes up when you do things</h3><p>Every goal and every reflection adds to it. Tap it to see where it came from.</p></div>
            <div className="z3-step"><span className="z3-k">The window</span><h3>Look outside any time</h3><p>Orbit gets up, walks to the glass and looks out over the sea with you.</p></div>
          </div>
        </div>
      </section>

      {/* 4. The window: second showcase, lighter gradient */}
      <section className="z3-band" id="window">
        <div className="z3-showcase z3-showcase-alt z3-bleed" role="img" aria-label={VIDEOS.window.alt}>
          <Clip k="window" className="z3-show-vid" />
          <div className="z3-look" aria-hidden="true"><span className="z3-look-btn">Look outside</span></div>
        </div>
        <div className="z3-inner">
          <div className="z3-show-after">
            <span className="z3-eyebrow">Look outside the window</span>
            <h2>Some days you just want to look at the sea.</h2>
            <p className="z3-lead">Tap <b>Look outside</b> and Orbit gets up from her chair, walks to the window and looks out over the water with you. She says a line about what you two have been talking about lately. Then she sits back down.</p>
          </div>
        </div>
      </section>

      {/* 5. What the call is like */}
      <section className="z3-band" id="call">
        <div className="z3-inner">
          <h2 className="z3-giant z3-center">One question.<br /><span className="z3-accent">Not a check-in.</span></h2>
          <p className="z3-lead z3-center z3-lead-mid">Orbit doesn&rsquo;t ask how your day was. She asks about one thing, and then she listens.</p>
          <div className="z3-steps">
            <div className="z3-step"><span className="z3-k">The question</span><h3>One, and it&rsquo;s specific</h3><p>A song, a person, a small win, a plan for the weekend. Something you can actually answer.</p></div>
            <div className="z3-step"><span className="z3-k">The answer</span><h3>Yours, out loud</h3><p>No typing, no forms. Say it the way it comes out. Nobody is grading it.</p></div>
            <div className="z3-step"><span className="z3-k">The time</span><h3>You pick it</h3><p>Morning coffee or the walk home. The call comes when you said it should.</p></div>
            <div className="z3-step"><span className="z3-k">Tomorrow</span><h3>A different question</h3><p>On a different thing. Orbit doesn&rsquo;t repeat herself.</p></div>
          </div>
        </div>
      </section>

      {/* 6. Starting again: the sprout clip fills the card, the copy sits in the sky above it (below the card on phones) */}
      <section className="z3-band" id="rebuild">
        <div className="z3-showcase z3-rebuild z3-bleed">
          <Clip k="rebuild" className="z3-show-vid" />
          <div className="z3-rebuild-copy">
            <span className="z3-eyebrow">Why another planet</span>
            <h2 className="z3-giant">A place to<br />start again.</h2>
            <p className="z3-lead z3-rebuild-lead">Zone 3 is a new settlement on a quiet planet. Everyone who lands here is rebuilding something: a habit, a skill, a routine, a whole life. Nothing grows fast here. It grows a little every day, and it keeps growing. That is what the daily call is for.</p>
          </div>
        </div>
        <div className="z3-inner">
          <p className="z3-lead z3-rebuild-lead-m">Zone 3 is a new settlement on a quiet planet. Everyone who lands here is rebuilding something: a habit, a skill, a routine, a whole life. Nothing grows fast here. It grows a little every day, and it keeps growing. That is what the daily call is for.</p>
          <div className="z3-steps">
            <div className="z3-step"><span className="z3-k">Rebuild</span><h3>One small thing at a time</h3><p>Pick the goals that matter and tick them off, one day at a time. The list is yours, and so is the pace.</p></div>
            <div className="z3-step"><span className="z3-k">Reskill</span><h3>Practise out loud</h3><p>Reflections are short guided calls on one subject. Talk it through with Orbit, then take it back into your day.</p></div>
            <div className="z3-step"><span className="z3-k">Relearn</span><h3>She remembers</h3><p>Orbit keeps what you told her on recent calls and brings it up when it fits, so a good thought from Tuesday is still around on Friday.</p></div>
            <div className="z3-step"><span className="z3-k">Reset</span><h3>A bad day is just a day</h3><p>Nothing goes back to zero. Tomorrow Orbit calls again, with a new question, and you pick up from where you are.</p></div>
          </div>
        </div>
      </section>

      {/* 7. Get started: light gradient card with the call clip inside it */}
      <div className="z3-band z3-cta-wrap" id="start">
        <div className="z3-inner">
          <div className="z3-cta">
            <Clip k="call" className="z3-cta-vid" />
            <span className="z3-eyebrow z3-eyebrow-dark">Get started</span>
            <p className="z3-giant z3-giant-dark">Give Orbit your number.</p>
            <p className="z3-lead z3-lead-dark">Create your account, pick a time, and pick up when she calls. It&rsquo;s free and it takes a minute.</p>
            <div className="z3-ctas z3-ctas-left">
              <Link href="/game/join" className="z3-pill z3-pill-ink">Create your account</Link>
              <Link href="/game/join?mode=signin" className="z3-pill z3-pill-ghost-dark">Sign in</Link>
            </div>
          </div>
        </div>
      </div>

      <footer className="z3-foot">
        <div className="z3-inner z3-foot-links">
          <span>&copy; {year} Zone 3</span>
          <span><Link href="/privacy">Privacy</Link> &middot; <Link href="/terms">Terms</Link> &middot; <Link href="/game/join?mode=signin">Sign in</Link></span>
        </div>
        <div className="z3-foot-mark" aria-hidden="true">Zone 3</div>
      </footer>
    </main>
  );
}

const CSS = `
.z3{
  --page:#14151C;--ink:#fff;--muted:#A6AAB8;--card:#1C1F2A;--card2:#232734;--line:#2B2F3D;
  --accent:#E09B6A;--accent-deep:#C97F4D;--accent-soft:rgba(224,155,106,.14);--ink-lt:#14151C;
  --r:28px;
  --grad:linear-gradient(135deg,#9AA3B5 0%,#A8958B 46%,#C98F62 100%);
  --grad2:linear-gradient(150deg,#A9B2C2 0%,#B99E8B 50%,#D9A06C 100%);
  --font-body:"Space Grotesk",Inter,"Helvetica Neue",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
  --font-mono:"IBM Plex Mono","SF Mono",SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;
  --font-display:Anton,Impact,"Arial Narrow Bold","Arial Narrow","Helvetica Neue Condensed Bold",system-ui,sans-serif;
  background:var(--page);color:var(--ink);min-height:100vh;font-family:var(--font-body);font-size:16.5px;line-height:1.6;
  -webkit-font-smoothing:antialiased;overflow-x:hidden;color-scheme:dark}
.z3 *{box-sizing:border-box}
.z3 a{color:inherit;text-decoration:none}
.z3 p{margin:0}
.z3 h1,.z3 h2,.z3 h3{margin:0}
.z3 h1{font-family:var(--font-body);font-weight:600;letter-spacing:-.025em;line-height:1.1;font-size:clamp(2.5rem,5.6vw,4.4rem);max-width:21ch;text-wrap:balance;color:#fff}
.z3 h2{font-family:var(--font-body);font-weight:500;font-size:clamp(1.55rem,3.2vw,2.2rem);line-height:1.22;letter-spacing:-.01em;text-wrap:balance}
.z3 h3{font-family:var(--font-body);font-weight:600;font-size:1.1rem;line-height:1.3}
.z3 .z3-giant{font-family:var(--font-display);font-weight:800;font-stretch:condensed;text-transform:uppercase;line-height:.95;letter-spacing:.005em;text-wrap:balance;font-size:clamp(2.2rem,6vw,4.4rem);color:#fff}
.z3-accent{color:var(--accent)}
.z3-center{text-align:center;margin-inline:auto}
.z3-eyebrow{font-family:var(--font-mono);font-size:.74rem;letter-spacing:.2em;text-transform:uppercase;color:var(--accent);font-weight:500}
.z3-lead{font-size:1.08rem;color:var(--muted);max-width:58ch}
.z3-lead-mid{margin:1rem auto 0;max-width:46ch}
.z3-k{font-family:var(--font-mono);font-size:.72rem;letter-spacing:.18em;text-transform:uppercase;color:var(--accent)}

.z3-band{width:100%}
.z3-inner{max-width:1160px;margin:0 auto;padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px))}
.z3-band>.z3-inner{padding-block:clamp(3rem,6.5vw,5.5rem)}

/* pills */
.z3-pill{display:inline-flex;align-items:center;justify-content:center;gap:.5rem;font-family:var(--font-body);font-weight:600;font-size:.97rem;
  padding:.78rem 1.55rem;border-radius:999px;border:1.5px solid transparent;cursor:pointer;transition:transform .12s ease,opacity .12s ease;white-space:nowrap}
.z3-pill:hover{transform:translateY(-1px);opacity:.94}
.z3 a:focus-visible{outline:2.5px solid var(--accent);outline-offset:2px}
.z3 .z3-pill-white{background:#fff;color:var(--ink-lt)}
.z3 .z3-pill-ink{background:var(--ink-lt);color:#fff}
.z3 .z3-pill-accent{background:var(--accent);color:var(--ink-lt)}
.z3 .z3-pill-ghost{background:transparent;color:#fff;border-color:rgba(255,255,255,.28)}
.z3 .z3-pill-ghost-dark{background:transparent;color:var(--ink-lt);border-color:rgba(20,21,28,.35)}

/* nav: floating white pill */
.z3-navwrap{position:sticky;top:calc(env(safe-area-inset-top,0px) + 10px);z-index:50;padding-inline:max(14px,env(safe-area-inset-left,0px))}
.z3-navbar{max-width:1160px;margin:0 auto;background:#fff;color:var(--ink-lt);border-radius:18px;box-shadow:0 12px 34px rgba(0,0,0,.4);
  display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:.55rem .6rem .55rem .9rem}
.z3-logo{display:flex;align-items:center}
.z3-logo-img{display:block;height:30px;width:auto}
.z3-logo-dark{filter:invert(1) hue-rotate(180deg)} /* the cream-and-amber logo as dark ink with an amber sun, for the white bar */
.z3-wordmark-sm{font-family:var(--font-display);font-weight:800;font-size:1.3rem;letter-spacing:.02em;text-transform:uppercase}.z3-wordmark-sm b{color:var(--accent)}
.z3-navlinks{display:flex;gap:1.3rem;align-items:center}
.z3-navlinks a:not(.z3-pill){color:#4B4F5C;font-size:.93rem;font-weight:500}
.z3-navlinks a:not(.z3-pill):hover{color:var(--ink-lt)}
.z3-navlinks .z3-pill{padding:.62rem 1.3rem;font-size:.92rem}

/* hero: the clip under a dusk glow and a dark gradient, headline on top */
.z3-hero{position:relative;overflow:hidden;isolation:isolate;text-align:center;background:var(--page);margin-top:-58px}
.z3-hero-inner{padding-block:calc(clamp(4rem,9vw,7.5rem) + 58px) clamp(3rem,6vw,5rem);display:flex;flex-direction:column;align-items:center;gap:1.5rem}
.z3-hero-vid{position:absolute;inset:0;z-index:-3;width:100%;height:100%;object-fit:cover;opacity:.55}
.z3-hero::after{content:"";position:absolute;inset:0;z-index:-2;
  background:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix type='matrix' values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.06 0'/></filter><rect width='100%25' height='100%25' filter='url(%23n)'/></svg>") repeat,
  linear-gradient(180deg,rgba(20,21,28,.8) 0%,rgba(24,26,36,.3) 45%,rgba(20,21,28,.86) 100%)}
.z3-hero::before{content:"";position:absolute;z-index:-1;inset:-20% -10%;
  background:
    radial-gradient(55% 48% at 50% 102%,rgba(201,127,77,.55),transparent 72%),
    radial-gradient(62% 60% at 28% 18%,rgba(84,99,130,.6),transparent 75%),
    radial-gradient(46% 52% at 76% 34%,rgba(138,118,108,.42),transparent 70%),
    radial-gradient(70% 75% at 50% 6%,rgba(44,52,72,.65),transparent 78%);
  filter:blur(52px);animation:z3drift 16s ease-in-out infinite alternate}
@keyframes z3drift{from{transform:translate3d(-2%,0,0) scale(1)}to{transform:translate3d(2%,3%,0) scale(1.07)}}
.z3-kicker{display:inline-flex;align-items:center;gap:.5rem;font-family:var(--font-mono);font-size:.72rem;letter-spacing:.18em;text-transform:uppercase;
  color:rgba(255,255,255,.85);background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);border-radius:999px;padding:.45rem 1rem}
.z3-sub{color:rgba(255,255,255,.82);max-width:62ch;font-size:1.08rem}
.z3-ctas{display:flex;gap:.8rem;flex-wrap:wrap;justify-content:center;margin-top:.3rem}
.z3-ctas-left{justify-content:flex-start}
.z3-chips{display:flex;gap:.5rem;flex-wrap:wrap;justify-content:center;margin-top:.6rem}
.z3-chip{font-family:var(--font-mono);font-size:.72rem;letter-spacing:.06em;color:rgba(255,255,255,.85);background:rgba(20,21,28,.35);border:1px solid rgba(255,255,255,.22);border-radius:999px;padding:.4rem .85rem}
.z3-chip b{color:var(--accent);font-weight:500}
.z3-status{display:flex;gap:.9rem;align-items:center;background:#fff;color:var(--ink-lt);border-radius:18px;padding:.9rem 1.1rem;max-width:560px;text-align:left;box-shadow:0 18px 50px rgba(0,0,0,.35);margin-top:.4rem}
.z3-status-icon{width:44px;height:44px;border-radius:12px;background:var(--accent);display:flex;align-items:center;justify-content:center;flex:none}
.z3-status-txt{font-size:.95rem;line-height:1.45;color:#3A3D4A}
.z3-status-k{display:block;font-family:var(--font-mono);font-size:.68rem;letter-spacing:.18em;text-transform:uppercase;color:#9A5B2E;margin-bottom:.15rem}
.z3-status-txt b{color:var(--ink-lt);font-weight:600}

/* ticker strip */
.z3-ticker{overflow:hidden;border-block:1px solid var(--line);background:var(--card);padding:.75rem 0}
.z3-ticker-track{display:flex;width:max-content;animation:z3ticker 42s linear infinite}
.z3-ticker-run{display:flex;gap:2.6rem;padding-right:2.6rem;font-family:var(--font-mono);font-size:.74rem;letter-spacing:.2em;text-transform:uppercase;color:var(--muted);white-space:nowrap}
.z3-ticker-run span::after{content:"\\00B7";margin-left:2.6rem;color:var(--accent)}
@keyframes z3ticker{from{transform:translateX(0)}to{transform:translateX(-50%)}}

/* three cards */
.z3-ways{display:grid;grid-template-columns:repeat(3,1fr);gap:1rem;margin-top:2.4rem}
.z3-way{background:var(--card);border:1px solid var(--line);border-radius:22px;padding:clamp(1.4rem,2.6vw,2rem);display:flex;flex-direction:column;gap:.7rem}
.z3-way h3{font-size:1.25rem}
.z3-way p{color:var(--muted)}
.z3-example{margin:1.6rem auto 0;max-width:62ch;text-align:center;display:flex;flex-direction:column;gap:.5rem;padding:1.3rem 1.5rem;border:1px solid var(--line);border-radius:18px;background:var(--accent-soft)}
.z3-example p{font-size:1.15rem;color:#fff;line-height:1.45}

/* showcase: gradient card holding the clip (and a mock of the goals sheet) */
.z3-showcase{border-radius:var(--r);padding:clamp(1.6rem,4.5vw,3.2rem);background:var(--grad);position:relative;overflow:hidden;isolation:isolate;display:flex;justify-content:flex-end;align-items:flex-end;min-height:clamp(300px,44vw,520px)}
.z3-showcase-alt{background:var(--grad2);justify-content:flex-start;align-items:flex-end}
.z3-show-vid{position:absolute;inset:0;z-index:-1;width:100%;height:100%;object-fit:cover}
.z3-mock{background:#fff;color:var(--ink-lt);border-radius:18px;padding:1rem 1.1rem;width:min(100%,330px);box-shadow:0 18px 50px rgba(0,0,0,.35);display:flex;flex-direction:column;gap:.55rem}
.z3-mock-head{display:flex;justify-content:space-between;align-items:center}
.z3-mock-k{font-family:var(--font-mono);font-size:.7rem;letter-spacing:.18em;text-transform:uppercase;color:#9A5B2E}
.z3-mock-energy{font-weight:600;font-size:.95rem;background:#F5E3D3;color:#8A5B2E;border-radius:999px;padding:.15rem .6rem}
.z3-mock-row{display:flex;align-items:center;gap:.6rem;font-size:.95rem;font-weight:500}
.z3-mock-row i{width:18px;height:18px;border-radius:50%;border:1.5px solid rgba(20,21,28,.35);flex:none}
.z3-mock-row.done i{background:var(--accent);border-color:var(--accent)}
.z3-mock-row.done span{color:#5D6170;text-decoration:line-through}
.z3-mock-foot{font-size:.8rem;color:#5D6170;padding-top:.2rem}
.z3-look{display:flex}
.z3-look-btn{display:inline-flex;align-items:center;background:#fff;color:var(--ink-lt);font-weight:600;font-size:.95rem;border-radius:999px;padding:.7rem 1.3rem;box-shadow:0 12px 34px rgba(0,0,0,.35)}
.z3-show-after{display:flex;flex-direction:column;gap:.9rem;margin-top:2rem;max-width:62ch}
.z3-show-after h2{color:var(--ink)}
.z3-pillrow{margin-top:.5rem}
.z3-lead b{color:#fff;font-weight:600}

/* full-bleed showcases: edge to edge with no rounding; what sits on top keeps to the page column */
.z3-bleed{border-radius:0;min-height:clamp(380px,56vw,760px);padding-inline:max(16px,calc((100% - 1160px) / 2 + 16px))}
.z3-rebuild.z3-bleed{min-height:clamp(460px,64vw,820px)}

/* starting again: the sprout clip fills the card; the copy sits in the dark sky above the sprout */
.z3-rebuild{justify-content:flex-start;align-items:flex-start;min-height:clamp(440px,58vw,680px);background:#1A1D2B}
.z3-rebuild .z3-show-vid{z-index:-2}
.z3-rebuild::before{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(180deg,rgba(20,21,28,.82) 0%,rgba(20,21,28,.42) 40%,rgba(20,21,28,0) 60%)}
.z3-rebuild-copy{display:flex;flex-direction:column;gap:.9rem;max-width:min(100%,600px)}
.z3-rebuild-copy .z3-lead{color:rgba(255,255,255,.86);max-width:36ch}
.z3-rebuild-lead-m{display:none;margin-top:1.6rem;max-width:62ch}

/* steps row */
.z3-steps{display:grid;grid-template-columns:repeat(4,1fr);gap:1.4rem 1.6rem;margin-top:2.4rem}
.z3-step{border-top:3px solid var(--accent);padding-top:1rem;display:flex;flex-direction:column;gap:.4rem}
.z3-step p{color:var(--muted);font-size:.97rem}

/* get started: light gradient card, dark type, the call clip under a cream wash */
.z3-cta-wrap>.z3-inner{padding-block:1rem 0}
.z3-cta{background:var(--grad);color:var(--ink-lt);border-radius:var(--r);padding:clamp(2.2rem,5.5vw,4.2rem);display:flex;flex-direction:column;gap:1.3rem;align-items:flex-start;position:relative;overflow:hidden;isolation:isolate}
.z3-cta-vid{position:absolute;inset:0;z-index:-2;width:100%;height:100%;object-fit:cover}
.z3-cta::before{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(135deg,rgba(245,227,211,.94) 0%,rgba(245,227,211,.82) 45%,rgba(224,155,106,.55) 100%)}
.z3 .z3-giant-dark{color:var(--ink-lt);max-width:18ch}
.z3-lead-dark{color:#3A2A1C;max-width:56ch}
.z3-eyebrow-dark{color:#6E4120}

/* footer with the giant wordmark */
.z3-foot{overflow:hidden}
.z3-foot-links{padding-block:2.6rem 1rem;display:flex;justify-content:space-between;gap:1rem;flex-wrap:wrap;color:var(--muted);font-size:.88rem}
.z3 .z3-foot-links a{color:var(--muted)}
.z3 .z3-foot-links a:hover{color:#fff}
.z3-foot-mark{font-family:var(--font-display);font-weight:800;font-stretch:condensed;text-transform:uppercase;color:var(--accent);font-size:clamp(5rem,22vw,17rem);line-height:.8;text-align:center;letter-spacing:.01em;transform:translateY(18%);user-select:none}

@media (max-width:900px){.z3-ways{grid-template-columns:1fr}.z3-steps{grid-template-columns:repeat(2,1fr)}}
@media (max-width:760px){.z3-hide-m{display:none}.z3-showcase{min-height:0;aspect-ratio:4/5;padding:1.1rem}.z3-mock{width:100%}
  .z3-bleed,.z3-rebuild.z3-bleed{min-height:0;aspect-ratio:4/5;padding:1.3rem 16px}.z3-rebuild-lead{display:none}.z3-rebuild-lead-m{display:block}}
@media (max-width:560px){.z3-steps{grid-template-columns:1fr}.z3-status{align-items:flex-start}.z3-cta .z3-pill{width:100%}}
@media (prefers-reduced-motion:reduce){
  .z3-hero-vid,.z3-show-vid,.z3-cta-vid{display:none}
  .z3-hero::before,.z3-ticker-track{animation:none}
  .z3-pill:hover{transform:none}
}
`;
