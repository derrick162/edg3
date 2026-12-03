import type { Metadata } from 'next';
import DoorClient from './DoorClient';

// /door/<token> — the friend's page (public, no login). A player of Zone3 sends this link to a friend; the player's
// companion greets the friend by name and offers a two-minute call whose answer becomes a letter in the player's mailbox.
// Links are unguessable and short-lived; the page never indexes.
export const metadata: Metadata = { title: 'Something for a friend', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function DoorPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <DoorClient token={token} />;
}
