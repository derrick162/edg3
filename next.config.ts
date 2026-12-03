import type { NextConfig } from "next";

// Applied to all responses. CSP omitted intentionally — Next.js requires nonce-based
// CSP for inline scripts; add that as a follow-up when the app is more stable.
const securityHeaders = [
  { key: 'X-Frame-Options',         value: 'DENY' },
  { key: 'X-Content-Type-Options',  value: 'nosniff' },
  { key: 'X-XSS-Protection',        value: '1; mode=block' },
  { key: 'Referrer-Policy',         value: 'strict-origin-when-cross-origin' },
  // camera + mic are allowed for our own origin only (Zone3 captures: used solely while the capture modal is open)
  { key: 'Permissions-Policy',      value: 'camera=(self), microphone=(self), geolocation=()' },
  // HSTS: only set in production (localhost doesn't have valid TLS, would break dev)
  ...(process.env.NODE_ENV === 'production'
    ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' }]
    : []),
];

const nextConfig: NextConfig = {
  serverExternalPackages: ['better-sqlite3'],
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
      // Zone3 static art/models (public/game/*): Next serves public files with max-age=0, so every town load re-validated
      // dozens of textures and GLBs against Railway. An hour in the browser cache (a day stale-while-revalidate) keeps
      // the plaza assets local between visits; the page routes under /game are not matched (only these asset folders).
      { source: '/game/art/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=3600, stale-while-revalidate=86400' }] },
      { source: '/game/avatars/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=3600, stale-while-revalidate=86400' }] },
      { source: '/game/models/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=3600, stale-while-revalidate=86400' }] },
      { source: '/game/room/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=3600, stale-while-revalidate=86400' }] },
    ];
  },
};

export default nextConfig;
