import type { Metadata, Viewport } from 'next';

// Zone3 game (/play): swipe, chat, missions. Separate from the Orbit room at /game.
export const metadata: Metadata = { title: 'Zone3' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, maximumScale: 1, themeColor: '#090c16' };

export default function PlayLayout({ children }: { children: React.ReactNode }) {
  return children;
}
