import type { Metadata } from 'next';
import Link from 'next/link';
import PlayerName from '@/components/PlayerName';
import { getLeaderboard, getProfile, getTodayPuzzle } from '@/lib/data';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { currentUser } from '@/lib/supabase/server';
import { currentPuzzleDate, formatLongDate } from '@/lib/time';
import { weekStartOf } from '@/lib/modes';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Leaderboard' };

const VIEWS = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This week' },
  { key: 'season', label: 'This month' },
  { key: 'all', label: 'All time' },
  { key: 'friends', label: 'Friends' },
] as const;
type View = (typeof VIEWS)[number]['key'];

function timeOf(iso: string | null) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }) + ' ET';
}

const HOW =
  'Rank goes by words found, because that rewards playing the whole board. Points (5 for a 4-letter word up to 50 for 8 letters, plus bonuses) show vocabulary and add up to your level, but they only break ties.';

export default async function LeaderboardPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const sp = await searchParams;
  const view: View = (VIEWS.find((v) => v.key === sp.view)?.key ?? 'today') as View;
  const user = await currentUser();
  const me = user ? await getProfile(user.id) : null;

  const tabs = (
    <nav aria-label="Leaderboard views" className="tabs">
      <ul>
        {VIEWS.map((v) => (
          <li key={v.key}>
            <Link href={v.key === 'today' ? '/leaderboard' : `/leaderboard?view=${v.key}`} aria-current={v.key === view ? 'page' : undefined}>
              {v.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );

  if (view !== 'today') {
    const today = currentPuzzleDate();
    const ranges: Record<Exclude<View, 'today'>, [string, string, string]> = {
      week: [weekStartOf(today), today, `This week, Monday ${weekStartOf(today)} through today. The top 3 on Sunday night get 150, 100 and 75 tokens.`],
      season: [today.slice(0, 8) + '01', today, `This month's season. The top 3 when the month ends get 500, 300 and 200 tokens and keep a trophy.`],
      all: ['2000-01-01', today, 'Every daily puzzle ever played.'],
      friends: [weekStartOf(today), today, 'You and the players you follow, this week.'],
    };
    const [from, to, note] = ranges[view];
    if (view === 'friends' && !me?.username) {
      return (
        <div className="page">
          <h1>Leaderboard</h1>
          {tabs}
          <p>
            <Link href="/account">Sign in</Link> and follow players from your account page to see a Friends board.
          </p>
        </div>
      );
    }
    const { data } = await supabaseAdmin().rpc('period_board', {
      p_from: from,
      p_to: to,
      p_limit: 100,
      p_viewer: user?.id ?? null,
      p_friends: view === 'friends',
    });
    const rows = (data ?? []) as { username: string; words: number; points: number; days: number; clears: number; lifetime_points: number; flair: string | null; is_viewer: boolean }[];
    const label = VIEWS.find((v) => v.key === view)!.label;
    return (
      <div className="page">
        <h1>Leaderboard: {label}</h1>
        {tabs}
        <p className="muted">{note}</p>
        <div className="card">
          {rows.length ? (
            <table className="board-table">
              <caption>{label} ranking</caption>
              <thead>
                <tr>
                  <th scope="col" className="num">Rank</th>
                  <th scope="col">Player</th>
                  <th scope="col" className="num">Words</th>
                  <th scope="col" className="num">Points</th>
                  <th scope="col" className="num">Days played</th>
                  <th scope="col" className="num">Clears</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.username} className={r.is_viewer ? 'me' : undefined}>
                    <td className="num">{i + 1}</td>
                    <th scope="row">
                      <PlayerName name={r.username} flair={r.flair} lifetimePoints={r.lifetime_points} showLevel />
                      {r.is_viewer && <span className="sr-only"> (you)</span>}
                    </th>
                    <td className="num">{r.words}</td>
                    <td className="num">{r.points}</td>
                    <td className="num">{r.days}</td>
                    <td className="num">{r.clears}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>Nobody is on this board yet.</p>
          )}
        </div>
        <p className="muted">{HOW}</p>
      </div>
    );
  }

  const puzzle = await getTodayPuzzle().catch(() => null);
  if (!puzzle) {
    return (
      <div className="page">
        <h1>Leaderboard</h1>
        {tabs}
        <p>No puzzle is live right now.</p>
      </div>
    );
  }
  const rows = await getLeaderboard(puzzle.id);
  const clearedRows = rows.filter((r) => r.cleared).sort((a, b) => (a.clearedAt ?? '').localeCompare(b.clearedAt ?? ''));

  return (
    <div className="page">
      <h1>Daily Party Leaderboard</h1>
      {tabs}
      <p className="muted">
        Puzzle #{puzzle.number}, {formatLongDate(puzzle.date!)}. {puzzle.total} words to find. Ranked by words found; ties go to whoever got there first.
      </p>

      <div className="card">
        {rows.length ? (
          <table className="board-table">
            <caption>Today&apos;s ranking</caption>
            <thead>
              <tr>
                <th scope="col" className="num">Rank</th>
                <th scope="col">Player</th>
                <th scope="col" className="num">Words</th>
                <th scope="col" className="num">Points</th>
                <th scope="col">Reached at</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.username} className={me?.username === r.username ? 'me' : undefined}>
                  <td className="num">{r.rank}</td>
                  <th scope="row">
                    <PlayerName name={r.username} flair={r.flair} lifetimePoints={r.lifetimePoints} showLevel />
                    {r.listen && (
                      <span role="img" aria-label=", played in Listen Mode" title="Played in Listen Mode">
                        {' '}
                        👂
                      </span>
                    )}
                    {r.cleared && <span> (cleared)</span>}
                    {r.hints > 0 && <span> (used hints)</span>}
                    {me?.username === r.username && <span className="sr-only"> (you)</span>}
                  </th>
                  <td className="num">
                    {r.words} of {puzzle.total}
                  </td>
                  <td className="num">{r.points}</td>
                  <td>{timeOf(r.reachedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>
            Nobody is on the board yet. <Link href="/">Be the first.</Link>
          </p>
        )}
      </div>

      <div className="card">
        <h2>Cleared It</h2>
        {clearedRows.length ? (
          <table className="board-table">
            <caption className="sr-only">Players who found every word, in finishing order</caption>
            <thead>
              <tr>
                <th scope="col" className="num">Order</th>
                <th scope="col">Player</th>
                <th scope="col">Finished at</th>
              </tr>
            </thead>
            <tbody>
              {clearedRows.map((r, i) => (
                <tr key={r.username}>
                  <td className="num">{i + 1}</td>
                  <th scope="row">
                    <PlayerName name={r.username} flair={r.flair} lifetimePoints={r.lifetimePoints} />
                  </th>
                  <td>{timeOf(r.clearedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted">Nobody has found every word yet today.</p>
        )}
      </div>
      <p className="muted">
        {HOW} The ear means a player found every word of their run in Listen Mode. Yesterday&apos;s board is on the <Link href="/recap">recap</Link>.
      </p>
      {!me?.username && (
        <p>
          <Link href="/account">Sign in and pick a name</Link> to get on the board.
        </p>
      )}
    </div>
  );
}
