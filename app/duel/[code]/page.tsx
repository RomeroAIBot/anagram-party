import type { Metadata } from 'next';
import Link from 'next/link';
import DuelAccept from '@/components/DuelAccept';
import CopyLink from '@/components/CopyLink';
import Game from '@/components/Game';
import { loadDuel } from '@/lib/duels';
import { getProfile } from '@/lib/data';
import { runPuzzle } from '@/lib/modes';
import { currentUser } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Duel' };

export default async function DuelCodePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const duel = await loadDuel(code).catch(() => null);
  if (!duel) {
    return (
      <div className="page">
        <h1>Duel not found</h1>
        <p>
          Check the link, or <Link href="/duel">start your own duel</Link>.
        </p>
      </div>
    );
  }
  const user = await currentUser();
  const profile = user ? await getProfile(user.id) : null;
  const myRun = user ? duel.runs.find((r) => r.user_id === user.id) : undefined;

  if (myRun && !myRun.finished) {
    const puzzle = await runPuzzle(myRun);
    if (puzzle) {
      return (
        <Game
          key={myRun.id}
          puzzle={puzzle}
          mode={{
            key: 'duel',
            title: `Duel ${duel.code}`,
            eyebrow: duel.stake ? `2-minute duel, ${duel.stake}-token stake` : '2-minute duel',
            guessUrl: '/api/run/guess',
            extra: { runId: myRun.id },
            hintUrl: null,
            initialFound: myRun.found,
            endsAt: myRun.ends_at,
            serverNow: new Date().toISOString(),
            finishUrl: '/api/run/finish',
            finishBody: { runId: myRun.id },
          }}
        />
      );
    }
  }

  const cRun = duel.runs.find((r) => r.user_id === duel.challenger.id);
  const oRun = duel.opponent ? duel.runs.find((r) => r.user_id === duel.opponent!.id) : undefined;
  const isChallenger = user?.id === duel.challenger.id;
  const stakeText = duel.stake ? `${duel.stake}-token stake` : 'no stake';

  return (
    <div className="page">
      <h1>Duel {duel.code}</h1>
      <p>
        {duel.challenger.username} vs {duel.opponent?.username ?? 'an open challenger'}, {stakeText}.
      </p>

      {duel.status === 'done' && (
        <section className="card" aria-labelledby="res-h">
          <h2 id="res-h">{duel.winner_id ? `${duel.winner_id === duel.challenger.id ? duel.challenger.username : duel.opponent?.username} wins!` : "It's a tie!"}</h2>
          <table className="board-table">
            <caption className="sr-only">Duel result</caption>
            <thead>
              <tr>
                <th scope="col">Player</th>
                <th scope="col" className="num">Words</th>
                <th scope="col" className="num">Points</th>
              </tr>
            </thead>
            <tbody>
              {[
                [duel.challenger.username, cRun],
                [duel.opponent?.username ?? '', oRun],
              ].map(([name, run]: any) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td className="num">{run?.words ?? 0}</td>
                  <td className="num">{run?.points ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            The word was <strong>{duel.word.toUpperCase()}</strong>, with {duel.total} answers. {duel.definition}
          </p>
          {duel.stake > 0 && <p>{duel.winner_id ? `The winner took ${duel.stake * 2} tokens.` : 'Both stakes were returned.'}</p>}
        </section>
      )}

      {duel.status === 'expired' && <p>Nobody accepted this duel within 48 hours{duel.stake ? ', so the stake went back' : ''}.</p>}

      {duel.status === 'open' && isChallenger && (
        <section className="card" aria-labelledby="send-h">
          <h2 id="send-h">Send this to a friend</h2>
          <p>
            You found {cRun?.words ?? 0} words for {cRun?.points ?? 0} points. Your friend has until{' '}
            {duel.expires_at ? new Date(duel.expires_at).toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' }) + ' Eastern' : '48 hours'} to play the same word.
          </p>
          <CopyLink path={`/duel/${duel.code}`} />
        </section>
      )}

      {duel.status === 'open' && !isChallenger && (
        <section className="card" aria-labelledby="acc-h">
          <h2 id="acc-h">You&apos;ve been challenged</h2>
          <p>
            {duel.challenger.username} set a score on a random word. You get 2 minutes on the same word{duel.stake ? `, and you put up ${duel.stake} tokens to match their stake` : ''}. Their score stays hidden until you finish.
          </p>
          {profile?.username ? (
            <DuelAccept code={duel.code} stake={duel.stake} tokens={profile.tokens} />
          ) : (
            <p>
              <Link href="/account">Sign in or make a free account</Link> to accept.
            </p>
          )}
        </section>
      )}

      {duel.status === 'pending' && !isChallenger && <p>{duel.challenger.username} is still playing. Check back in a couple of minutes.</p>}
      {duel.status === 'playing' && <p>{duel.opponent?.username} is playing now. The result shows here when the 2 minutes are up.</p>}

      <p>
        <Link href="/duel">All your duels</Link>
      </p>
    </div>
  );
}
