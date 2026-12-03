import type { Metadata } from 'next';

// The town's browser-tab title (the root layout's is the v1 assistant's). Pages under /game keep their own metadata where set.
export const metadata: Metadata = { title: 'Zone 3' };

export default function GameLayout({ children }: { children: React.ReactNode }) {
  return children;
}
