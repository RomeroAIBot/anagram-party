import { json, rateLimited, readJson, requirePlayer } from '@/lib/api';
import { currentWeekStart, ensureMarathonWeek } from '@/lib/modes';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { currentPuzzleDate } from '@/lib/time';

export async function POST(req: Request) {
  const p = await requirePlayer();
  if (!p) return json({ status: 'signin' }, 401);
  const word = String((await readJson(req)).word ?? '').toLowerCase().trim();
  if (!/^[a-z]{1,15}$/.test(word)) return json({ status: 'invalid' }, 400);
  if (rateLimited(p.user.id)) return json({ status: 'slow_down' }, 429);
  if (word.length < 4) return json({ status: 'short', word, min: 4 });
  const week = currentWeekStart();
  await ensureMarathonWeek(week);
  const { data, error } = await supabaseAdmin().rpc('marathon_submit', { p_user: p.user.id, p_week: week, p_today: currentPuzzleDate(), p_word: word });
  if (error) return json({ status: 'error' }, 500);
  return json({ ...data, saved: true });
}
