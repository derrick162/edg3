import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Zone 3: create your account', robots: { index: false, follow: false } };

export default function JoinLayout({ children }: { children: React.ReactNode }) {
  return children;
}
