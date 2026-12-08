import type { Metadata } from 'next';
import Link from 'next/link';
import Game from '@/components/Game';
import { getRoomState } from '@/lib/room';
import { currentUser } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Practice' };

// Practice: random puzzles for account holders. 3-letter words count, nothing is ranked.
// 3 new puzzles a day are free, then 20 tokens each. Practice pays no tokens.
export default async function RoomPage() {
  const user = await currentUser();
  if (!user) {
    return (
      <div className="page">
        <h1>Practice</h1>
        <p>
          Practice is for players with an account. Play random puzzles just for fun, with 3-letter words counting. You get 3 new puzzles free each day; after that each one costs 20 Party Tokens.
        </p>
        <p>
          <Link href="/account">Sign in or create a free account</Link> to get in.
        </p>
      </div>
    );
  }

  const state = await getRoomState(user.id).catch(() => null);
  if (!state) {
    return (
      <div className="page">
        <h1>Practice</h1>
        <p>Practice couldn&apos;t load a puzzle right now. Try again in a minute.</p>
      </div>
    );
  }

  return (
    <Game
      key={state.puzzle.id}
      puzzle={state.puzzle}
      mode={{
        key: 'practice',
        title: 'Practice',
        eyebrow: 'Just for fun, unranked',
        guessUrl: '/api/room/guess',
        hintUrl: '/api/room/hint',
        initialFound: state.found,
        practice: { clearedTotal: state.clearedTotal, previous: state.previous, used: state.used },
      }}
    />
  );
}
