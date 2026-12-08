import type { Metadata } from 'next';
import Link from 'next/link';
import Game from '@/components/Game';
import ModeBoard from '@/components/ModeBoard';
import { requirePlayer } from '@/lib/api';
import { currentWeekStart, ensureMarathonWeek, marathonToPublic } from '@/lib/modes';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { addDays, formatLongDate } from '@/lib/time';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Weekly Marathon' };

export default async function MarathonPage() {
  const week = currentWeekStart();
  const row = await ensureMarathonWeek(week).catch(() => null);
  if (!row) {
    return (
      <div className="page">
        <h1>Weekly Marathon</h1>
        <p>This week&apos;s Marathon isn&apos;t ready yet. Check back in a few minutes.</p>
      </div>
    );
  }
  const p = await requirePlayer();
  const db = supabaseAdmin();
  const [{ data: plays }, mine] = await Promise.all([
    db.from('marathon_plays').select('words, points, found, last_found_at, profiles!inner(username, equipped_flair, lifetime_points)').eq('week_start', week).gt('words', 0).order('words', { ascending: false }).order('points', { ascending: false }).limit(200),
    p ? db.from('marathon_plays').select('found').eq('week_start', week).eq('user_id', p.user.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const all = (plays ?? []) as any[];
  const community = new Set(all.flatMap((r) => r.found as string[])).size;
  const board = all.slice(0, 25).map((r) => ({
    username: r.profiles.username,
    flair: r.profiles.equipped_flair,
    lifetime_points: r.profiles.lifetime_points,
    cells: [r.words, r.points],
    me: r.profiles.username === p?.profile.username,
  }));
  const info = (
    <>
      <section className="card" aria-labelledby="comm-h">
        <h2 id="comm-h">Community total</h2>
        <p>
          Everyone together has found {community} of the {row.total} words this week.
        </p>
        <div className="bar" role="progressbar" aria-label="Community total" aria-valuemin={0} aria-valuemax={row.total} aria-valuenow={community}>
          <span style={{ width: `${Math.round((community / row.total) * 100)}%` }} />
        </div>
      </section>
      <section className="card" aria-labelledby="mar-h">
        <h2 id="mar-h">This week&apos;s Marathon board</h2>
        <p className="muted">The top 3 when the week closes get 100, 60 and 40 tokens.</p>
        <ModeBoard caption="Weekly Marathon ranking by words found" columns={['Words', 'Points']} rows={board} empty="Nobody has started this week's Marathon yet." />
      </section>
    </>
  );
  if (!p) {
    return (
      <div className="page">
        <h1>Weekly Marathon</h1>
        <p>
          One long word, open from Monday {formatLongDate(week)} until the 1:00 AM reset after Sunday. <Link href="/account">Sign in or make a free account</Link> to play.
        </p>
        {info}
      </div>
    );
  }
  return (
    <>
      <Game
        key={`m-${week}`}
        puzzle={marathonToPublic(row)}
        mode={{
          key: 'marathon',
          title: 'Weekly Marathon',
          eyebrow: `Week of ${formatLongDate(week)}, open until the reset after Sunday ${addDays(week, 6)}`,
          guessUrl: '/api/marathon/guess',
          hintUrl: null,
          initialFound: (mine.data?.found as string[]) ?? [],
        }}
      />
      <div className="page">{info}</div>
    </>
  );
}
