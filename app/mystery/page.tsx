import type { Metadata } from 'next';
import ModeBoard from '@/components/ModeBoard';
import MysteryClient from '@/components/MysteryClient';
import { getProfile } from '@/lib/data';
import { getMystery, mysteryBoard } from '@/lib/modes';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { currentUser } from '@/lib/supabase/server';
import { currentPuzzleDate, formatLongDate } from '@/lib/time';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Mystery Word' };

export default async function MysteryPage() {
  const day = currentPuzzleDate();
  const m = await getMystery(day).catch(() => null);
  if (!m) {
    return (
      <div className="page">
        <h1>Mystery Word</h1>
        <p>Today&apos;s Mystery Word isn&apos;t ready yet. Check back in a few minutes.</p>
      </div>
    );
  }
  const user = await currentUser();
  const profile = user ? await getProfile(user.id) : null;
  let state = { reveals: [] as { position: number; letter: string }[], guesses: 0, solved: false };
  if (user && profile?.username) {
    const { data } = await supabaseAdmin().from('mystery_plays').select('reveals, guesses, solved_at').eq('user_id', user.id).eq('day', day).maybeSingle();
    if (data) {
      state = {
        reveals: (data.reveals as number[]).map((p) => ({ position: p, letter: m.row.word[p - 1].toUpperCase() })),
        guesses: data.guesses,
        solved: !!data.solved_at,
      };
    }
  }
  const board = await mysteryBoard(day);
  return (
    <div className="page">
      <h1>Mystery Word</h1>
      <p className="muted">{formatLongDate(day)}. A new one every day at 1:00 AM Eastern.</p>
      <p>
        Unscramble all {m.row.word.length} letters into the one word that fits the clue. Only a word that uses every letter counts. Wrong guesses are free.
      </p>
      <MysteryClient
        letters={m.puzzle.letters}
        length={m.row.word.length}
        clue={`${m.row.part_of_speech ? m.row.part_of_speech + '. ' : ''}${m.row.definition}`}
        signedIn={!!profile?.username}
        tokens={profile?.tokens ?? 0}
        initial={state}
        answer={state.solved ? m.row.word : null}
      />
      <section className="card" aria-labelledby="mb-h">
        <h2 id="mb-h">Today&apos;s Mystery board</h2>
        <ModeBoard
          caption="Solvers ranked by fewest letter reveals, then time"
          columns={['Reveals', 'Guesses', 'Seconds']}
          rows={board.map((r) => ({ ...r, cells: [r.reveals, r.guesses, r.seconds], me: r.username === profile?.username }))}
          empty="Nobody has solved today's Mystery Word yet."
        />
      </section>
    </div>
  );
}
