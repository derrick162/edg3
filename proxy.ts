import { NextRequest, NextResponse } from 'next/server';

// Set a Content-Security-Policy header.
//
// CSP DECISION (2026-06-16, closed):
//   Strict nonce + 'strict-dynamic' was tested locally with `next build &&
//   next start`. curl of the served HTML confirmed that Next.js 16 + Turbopack
//   outputs nonce="$undefined" in RSC JSON and emits NO nonce attribute on
//   the actual <script> tags. Under 'strict-dynamic', 'self' is ignored, so
//   every script was blocked → blank page in production.
//
//   ACCEPTED PRE-BETA BASELINE: `script-src 'self' 'unsafe-inline'`.
//   This is strictly better than no CSP: cross-origin script injection is
//   blocked; only same-origin scripts run. 'unsafe-inline' is necessary for
//   Next.js's inline bootstrap chunks until Turbopack gains nonce emission.
//
//   Revisit strict nonce only if Turbopack adds `experimental.nonce` support
//   (track: nextjs.org/docs) AND we can browser-verify enforcement end-to-end.
//   'unsafe-eval' is added in dev for Turbopack HMR only.
export function proxy(request: NextRequest) {
  const isDev = process.env.NODE_ENV === 'development';


  const cspHeader = `
    default-src 'self';
    script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''};
    style-src 'self' 'unsafe-inline';
    img-src 'self' blob: data:;
    font-src 'self';
    connect-src 'self' blob:;
    object-src 'none';
    base-uri 'self';
    form-action 'self';
    frame-ancestors 'none';
    upgrade-insecure-requests;
  `;
  const cspValue = cspHeader.replace(/\s{2,}/g, ' ').trim();

  // zone3.ai is the game's own domain (2026-12-02): its front door is the Zone 3 landing page (app/zone3), shown at "/"
  // by a rewrite so the address bar stays clean. Everything else on that host (/game, /game/join, /door/<token>, the
  // APIs) is served as is.
  const host = (request.headers.get('x-forwarded-host') || request.headers.get('host') || '').toLowerCase();
  if (/(^|\.)zone3\.ai$/.test(host) && request.nextUrl.pathname === '/') {
    const r = NextResponse.rewrite(new URL('/zone3', request.url));
    r.headers.set('Content-Security-Policy', cspValue);
    return r;
  }

  const response = NextResponse.next();
  response.headers.set('Content-Security-Policy', cspValue);
  return response;
}

export const config = {
  matcher: [
    {
      source: '/((?!_next/static|_next/image|favicon.ico).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
