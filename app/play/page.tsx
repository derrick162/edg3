import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import PlayApp from './PlayApp';

// Zone3 game. Signed-out visitors make an account (or sign in) on the shared Zone 3 join page, then come back here.
export default async function PlayPage() {
  const user = await getSession();
  if (!user) redirect('/game/join?next=/play');
  return <PlayApp playerName={(user.name || '').split(' ')[0]} />;
}
