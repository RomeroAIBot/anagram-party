import type { Metadata } from 'next';
import Link from 'next/link';
import BlitzStart from '@/components/BlitzStart';
import Game from '@/components/Game';
import ModeBoard from '@/components/ModeBoard';
import { requirePlayer } from '@/lib/api';
import { blitzBoard, currentWeekStart, getActiveRun, lastFinishedRun, runPuzzle } from '@/lib/modes';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { currentPuzzleDate } from '@/lib/time';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Blitz' };

export default async function BlitzPage() {
  const p = await requirePlayer();
  const week = currentWeekStart();
  const board = await blitzBoard(week);
  const boardEl = (
    <section className="card" aria-labelledby="bb-h">
      <h2 id="bb-h">This week&apos;s Blitz board</h2>
      <ModeBoard
        caption="Best Blitz of the week per player"
        columns={['Words', 'Points']}
        rows={board.map((r) => ({ ...r, cells: [r.words, r.points], me: r.username === p?.profile.username }))}
        empty="No Blitz scores yet this week."
      />
    </section>
  );

  if (!p) {
    return (
      <div className="page">
        <h1>Blitz</h1>
        <p>
          A fresh word on a 60 or 90 second clock. <Link href="/account">Sign in or make a free account</Link> to play.
        </p>
        {boardEl}
      </div>
    );
  }

  const run = await getActiveRun(p.user.id, ['blitz', 'bonus_blitz']);
  if (run) {
    const puzzle = await runPuzzle(run);
    if (puzzle) {
      return (
        <Game
          key={run.id}
          puzzle={puzzle}
          mode={{
            key: 'blitz',
            title: run.kind === 'bonus_blitz' ? 'Bonus Blitz' : 'Blitz',
            eyebrow: `${run.seconds}-second Blitz`,
            guessUrl: '/api/run/guess',
            extra: { runId: run.id },
            hintUrl: null,
            initialFound: run.found,
            endsAt: run.ends_at,
            serverNow: new Date().toISOString(),
            finishUrl: '/api/run/finish',
            finishBody: { runId: run.id },
          }}
        />
      );
    }
  }

  const [last, { count: usedToday }] = await Promise.all([
    lastFinishedRun(p.user.id, ['blitz', 'bonus_blitz']),
    supabaseAdmin().from('runs').select('id', { count: 'exact', head: true }).eq('user_id', p.user.id).eq('kind', 'blitz').eq('play_date', currentPuzzleDate()),
  ]);
  return (
    <div className="page">
      <h1>Blitz</h1>
      <p>Find as many words as you can before the clock runs out. 3-letter words count. You&apos;ll hear a warning at 30, 10 and 5 seconds, and Alt plus T reads the time left.</p>
      {last && (
        <section className="card" aria-labelledby="last-h">
          <h2 id="last-h">Your last Blitz</h2>
          <p>
            {last.words} words, {last.points} points
            {last.kind === 'bonus_blitz' ? `. Bonus Blitz paid back ${last.payout} tokens` : ''}. The word was <strong>{last.room_puzzles.word.toUpperCase()}</strong>, with {last.room_puzzles.total} answers. {last.room_puzzles.definition}
          </p>
        </section>
      )}
      <BlitzStart freeUsed={(usedToday ?? 0) > 0} tokens={p.profile.tokens} />
      {boardEl}
    </div>
  );
}
