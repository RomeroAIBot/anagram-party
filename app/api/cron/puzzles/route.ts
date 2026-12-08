import { timingSafeEqual } from 'node:crypto';
import { json } from '@/lib/api';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { addDays, currentPuzzleDate } from '@/lib/time';
import { currentWeekStart, ensureMarathonWeek, getMystery } from '@/lib/modes';
import { readData } from '@/lib/datafile';

// Runs once a day after the 1:00 AM Eastern reset (Vercel Cron and the Linode cron job).
// 1. Loads generated puzzles. Future days nobody has played yet are updated to match
//    engine/out/puzzles.json (that's how Theme Saturdays and schedule edits go live);
//    today and past days are never changed.
// 2. Settles the day that just closed: rarest find bonus, Party Goal, weekly and monthly
//    top 3, expired duels. Safe to run more than once.
// 3. Gets today's Mystery Word and this week's Marathon word ready.

function authorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get('authorization') ?? '';
  const given = header.startsWith('Bearer ') ? header.slice(7) : new URL(req.url).searchParams.get('key') ?? '';
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(req: Request) {
  if (!authorized(req)) return json({ error: 'unauthorized' }, 401);
  const db = supabaseAdmin();

  const daily = readData<any[]>('puzzles.json');
  const rows = daily.map((p) => ({
    kind: 'daily',
    puzzle_date: p.puzzle_date,
    number: p.number,
    word: p.word,
    definition: p.definition,
    part_of_speech: p.part_of_speech,
    tier: p.tier,
    min_length: p.min_length ?? 4,
    theme: p.theme ?? null,
    total: p.total,
    answers: p.answers,
    full_anagrams: p.full_anagrams,
    dictionary_version: p.dictionary_version,
  }));
  let dailyInserted = 0;
  for (let i = 0; i < rows.length; i += 100) {
    const { data, error } = await db.from('puzzles').upsert(rows.slice(i, i + 100), { onConflict: 'puzzle_date', ignoreDuplicates: true }).select('id');
    if (error) return json({ error: error.message, step: 'daily', at: i }, 500);
    dailyInserted += data?.length ?? 0;
  }

  // Bring unplayed future days in line with the generated schedule.
  const today = currentPuzzleDate();
  let futureUpdated = 0;
  const byDate = new Map(rows.map((r) => [r.puzzle_date, r]));
  const { data: future } = await db.from('puzzles').select('id, puzzle_date, word, theme').eq('kind', 'daily').gt('puzzle_date', today);
  for (const f of future ?? []) {
    const want = byDate.get(f.puzzle_date);
    if (!want || (want.word === f.word && (want.theme ?? null) === (f.theme ?? null))) continue;
    const { count: played } = await db.from('plays').select('id', { count: 'exact', head: true }).eq('puzzle_id', f.id);
    if (played) continue;
    const { number: _n, kind: _k, ...fields } = want;
    const { error } = await db.from('puzzles').update(fields).eq('id', f.id);
    if (!error) futureUpdated++;
  }

  let bonusInserted = 0;
  const { count } = await db.from('puzzles').select('id', { count: 'exact', head: true }).eq('kind', 'bonus');
  if (!count) {
    const brows = readData<any[]>('bonus.json').map((p) => ({ ...p, kind: 'bonus' }));
    for (let i = 0; i < brows.length; i += 100) {
      const { data, error } = await db.from('puzzles').insert(brows.slice(i, i + 100)).select('id');
      if (error) return json({ error: error.message, step: 'bonus', at: i }, 500);
      bonusInserted += data?.length ?? 0;
    }
  }

  // Warn when the schedule is running low so a new batch gets generated in time.
  const { data: last } = await db.from('puzzles').select('puzzle_date').eq('kind', 'daily').order('puzzle_date', { ascending: false }).limit(1).maybeSingle();
  const lastDate = last?.puzzle_date ?? null;
  const runningLow = !lastDate || lastDate < addDays(currentPuzzleDate(), 45);

  const { data: settled, error: settleError } = await db.rpc('settle_day', { p_day: addDays(today, -1) });
  await getMystery(today).catch(() => null);
  await ensureMarathonWeek(currentWeekStart()).catch(() => null);

  return json({ ok: true, dailyInserted, futureUpdated, bonusInserted, lastScheduledDate: lastDate, runningLow, settled: settled ?? settleError?.message });
}
