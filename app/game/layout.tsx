import type { Metadata } from 'next';

// The town's browser-tab title (the root layout's is the v1 assistant's). Pages under /game keep their own metadata where set.
export const metadata: Metadata = { title: 'Zone 3' };

/** `zone3` scopes the game's copper palette (app/globals.css, bottom) without touching the v1 dashboard; display: contents keeps it out of the layout. */
export default function GameLayout({ children }: { children: React.ReactNode }) {
  return <div className="zone3" style={{ display: 'contents' }}>{children}</div>;
}
