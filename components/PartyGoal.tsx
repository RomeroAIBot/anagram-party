import { supabaseAdmin } from '@/lib/supabase/admin';

// Today's community target. If everyone together hits it, every player gets 25 tokens at the reset.
export default async function PartyGoal({ puzzleId, total, date }: { puzzleId: number; total: number; date: string }) {
  const db = supabaseAdmin();
  const [{ data: plays }, { data: goal }] = await Promise.all([
    db.from('plays').select('words_found').eq('puzzle_id', puzzleId).eq('ranked', true),
    db.from('party_goals').select('target').eq('puzzle_date', date).maybeSingle(),
  ]);
  const target = goal?.target ?? Math.max(50, total * 2);
  const progress = (plays ?? []).reduce((s, p) => s + p.words_found, 0);
  const pct = Math.min(100, Math.round((progress / target) * 100));
  const hit = progress >= target;
  return (
    <section className="card party-goal" aria-labelledby="goal-h">
      <h2 id="goal-h">Party Goal</h2>
      <p>
        Find {target} words together today. So far, everyone has found {progress}.{' '}
        {hit ? 'Goal reached! Everyone who played gets 25 tokens at the 1:00 AM reset.' : 'If the party gets there, everyone who played gets 25 tokens at the reset.'}
      </p>
      <div className="bar" role="progressbar" aria-label="Party Goal" aria-valuemin={0} aria-valuemax={target} aria-valuenow={Math.min(progress, target)} aria-valuetext={`${progress} of ${target} words, ${pct} percent`}>
        <span style={{ width: `${pct}%` }} />
      </div>
    </section>
  );
}
