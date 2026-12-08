import type { Metadata } from 'next';
import Link from 'next/link';
import DuelCreate from '@/components/DuelCreate';
import { requirePlayer } from '@/lib/api';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Duels' };

const STATUS: Record<string, string> = {
  pending: 'you are still playing',
  open: 'waiting for someone to accept',
  playing: 'your opponent is playing',
  done: 'finished',
  expired: 'expired, stake returned',
};

export default async function DuelPage() {
  const p = await requirePlayer();
  if (!p) {
    return (
      <div className="page">
        <h1>Duels</h1>
        <p>
          Play a 2-minute word, then challenge a friend to beat your score on the same word. <Link href="/account">Sign in or make a free account</Link> to duel.
        </p>
      </div>
    );
  }
  const { data } = await supabaseAdmin()
    .from('duels')
    .select('code, stake, status, winner_id, created_at, challenger:profiles!duels_challenger_id_fkey(username), opponent:profiles!duels_opponent_id_fkey(username)')
    .or(`challenger_id.eq.${p.user.id},opponent_id.eq.${p.user.id}`)
    .order('created_at', { ascending: false })
    .limit(20);
  const mine = (data ?? []) as any[];
  return (
    <div className="page">
      <h1>Duels</h1>
      <ol>
        <li>You play a random word for 2 minutes.</li>
        <li>You get a link to send a friend. They have 48 hours to play the same word.</li>
        <li>Most words wins; points break a tie. With a stake, the winner takes both stakes and a tie gives them back.</li>
      </ol>
      <DuelCreate tokens={p.profile.tokens} />
      <section className="card" aria-labelledby="my-h">
        <h2 id="my-h">Your duels</h2>
        {mine.length ? (
          <ul>
            {mine.map((d) => {
              const vs = d.challenger?.username === p.profile.username ? d.opponent?.username : d.challenger?.username;
              return (
                <li key={d.code}>
                  <Link href={`/duel/${d.code}`}>Duel {d.code}</Link>
                  {vs ? ` against ${vs}` : ''}, {d.stake ? `${d.stake}-token stake` : 'no stake'}, {STATUS[d.status] ?? d.status}
                  {d.status === 'done' ? (d.winner_id ? (d.winner_id === p.user.id ? ', you won' : ', you lost') : ', a tie') : ''}.
                </li>
              );
            })}
          </ul>
        ) : (
          <p>No duels yet.</p>
        )}
      </section>
    </div>
  );
}
